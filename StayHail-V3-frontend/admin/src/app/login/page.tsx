'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { isAdmin, useAuth } from '@/lib/auth';
import { normalisePhone, phone as fmtPhone } from '@/lib/format';
import { BrandMark } from '@/components/Icon';
import { Button, Notice } from '@/components/ui';

/** Admin sign-in: the same phone + one-time code as the apps; only accounts with the admin role get in. */
export default function Login() {
  const { status, signIn } = useAuth();
  const router = useRouter();
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [raw, setRaw] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wait, setWait] = useState(0);
  const e164 = normalisePhone(raw);

  useEffect(() => { if (status === 'signedIn') router.replace('/overview'); }, [status, router]);
  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const send = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!e164) { setError('Enter a Pakistani mobile number, e.g. 300 1234567.'); return; }
    setBusy(true); setError(null);
    try { await api.requestCode(e164); setStep('code'); setWait(60); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not send the code.'); }
    finally { setBusy(false); }
  };

  const verify = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!e164 || code.length < 4) return;
    setBusy(true); setError(null);
    try {
      const { token, user } = await api.verifyCode(e164, code);
      if (!isAdmin(user)) { setError("This number doesn't have admin access. Ask an existing admin to add it."); return; }
      signIn(token, user);
      router.replace('/overview');
    } catch (err) { setError(err instanceof Error ? err.message : 'That code did not work.'); }
    finally { setBusy(false); }
  };

  return (
    <main className="login">
      <div className="login-art" style={{ backgroundImage: 'url("/demo/valley.webp")' }} role="img" aria-label="Demo photo: mountain valley">
        <span className="tag tag-white" style={{ position: 'absolute', top: 20, left: 20 }}>Demo photo</span>
        <div className="quote">
          <p className="t-head" style={{ color: '#FFFFFF' }}>Keep StayHail honest and calm for every traveller and host.</p>
        </div>
      </div>
      <div className="login-form">
        <div className="brand"><BrandMark /><b>StayHail</b><span className="tag">Admin</span></div>
        {step === 'phone' ? (
          <form onSubmit={send} className="stack" style={{ gap: 18 }}>
            <div>
              <h1 className="t-title">Sign in</h1>
              <p className="t-small t-muted" style={{ marginTop: 6 }}>Use the mobile number on your admin account. We'll send a one-time code.</p>
            </div>
            <label className="field">
              <span className="label">Mobile number</span>
              <span className={`input${error ? ' is-error' : ''}`}>
                <span className="t-muted">+92</span>
                <input inputMode="tel" autoComplete="tel-national" value={raw} onChange={(e) => setRaw(e.target.value)} placeholder="300 1234567" aria-invalid={!!error} />
              </span>
            </label>
            {error ? <Notice tone="error" icon="alert">{error}</Notice> : null}
            <Button type="submit" block busy={busy} disabled={!raw}>Send code</Button>
          </form>
        ) : (
          <form onSubmit={verify} className="stack" style={{ gap: 18 }}>
            <div>
              <h1 className="t-title">Enter your code</h1>
              <p className="t-small t-muted" style={{ marginTop: 6 }}>Sent by SMS to {e164 ? fmtPhone(e164) : raw}.</p>
            </div>
            <label className="field">
              <span className="label">6-digit code</span>
              <input className="input otp-input" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} aria-invalid={!!error} />
            </label>
            {error ? <Notice tone="error" icon="alert">{error}</Notice> : null}
            <Button type="submit" block busy={busy} disabled={code.length < 6}>Sign in</Button>
            <div className="row between">
              <button type="button" className="row-link" onClick={() => { setStep('phone'); setCode(''); setError(null); }}>Change number</button>
              <button type="button" className="row-link" disabled={wait > 0 || busy} onClick={() => send()}>{wait > 0 ? `New code in ${wait}s` : 'Send a new code'}</button>
            </div>
          </form>
        )}
      </div>
    </main>
  );
}
