'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { isAdmin, useAuth } from '@/lib/auth';
import { BrandMark } from '@/components/Icon';
import { Button, Notice } from '@/components/ui';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Admin sign-in: the same email + one-time code as the apps; only accounts with the admin role get in. */
export default function Login() {
  const { status, signIn } = useAuth();
  const router = useRouter();
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wait, setWait] = useState(0);
  const clean = email.trim().toLowerCase();

  useEffect(() => { if (status === 'signedIn') router.replace('/overview'); }, [status, router]);
  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const send = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!EMAIL.test(clean)) { setError('Enter a valid email address.'); return; }
    setBusy(true); setError(null);
    try { await api.requestCode(clean); setStep('code'); setWait(60); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not send the code.'); }
    finally { setBusy(false); }
  };

  const verify = async (e?: FormEvent) => {
    e?.preventDefault();
    if (code.length < 6) return;
    setBusy(true); setError(null);
    try {
      const user = await api.verifyCode(clean, code);
      if (!isAdmin(user)) {
        await api.logout();
        setError("This account doesn't have admin access. Ask an existing admin to add it.");
        return;
      }
      signIn(user);
      router.replace('/overview');
    } catch (err) { setError(err instanceof Error ? err.message : 'That code did not work.'); }
    finally { setBusy(false); }
  };

  return (
    <main className="login">
      <div className="login-art" style={{ background: 'linear-gradient(160deg, #2E453A 0%, #4F6B5B 55%, #8DA290 100%)' }} aria-hidden="true">
        <div className="quote">
          <p className="t-head" style={{ color: '#FFFFFF' }}>Keep StayHail honest and calm for every traveller and host.</p>
        </div>
      </div>
      <div className="login-form">
        <div className="brand"><BrandMark /><b>StayHail</b><span className="tag">Admin</span></div>
        {step === 'email' ? (
          <form onSubmit={send} className="stack" style={{ gap: 18 }}>
            <div>
              <h1 className="t-title">Sign in</h1>
              <p className="t-small t-muted" style={{ marginTop: 6 }}>Use the email on your admin account. We&apos;ll email you a 6-digit code.</p>
            </div>
            <label className="field">
              <span className="label">Email</span>
              <input className={`input${error ? ' is-error' : ''}`} type="email" inputMode="email" autoComplete="email" value={email}
                onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" aria-invalid={!!error} />
            </label>
            {error ? <Notice tone="error" icon="alert">{error}</Notice> : null}
            <Button type="submit" block busy={busy} disabled={!email}>Send code</Button>
          </form>
        ) : (
          <form onSubmit={verify} className="stack" style={{ gap: 18 }}>
            <div>
              <h1 className="t-title">Enter your code</h1>
              <p className="t-small t-muted" style={{ marginTop: 6 }}>We emailed a 6-digit code to {clean}.</p>
            </div>
            <label className="field">
              <span className="label">6-digit code</span>
              <input className="input otp-input" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} aria-invalid={!!error} />
            </label>
            {error ? <Notice tone="error" icon="alert">{error}</Notice> : null}
            <Button type="submit" block busy={busy} disabled={code.length < 6}>Sign in</Button>
            <div className="row between">
              <button type="button" className="row-link" onClick={() => { setStep('email'); setCode(''); setError(null); }}>Change email</button>
              <button type="button" className="row-link" disabled={wait > 0 || busy} onClick={() => send()}>{wait > 0 ? `New code in ${wait}s` : 'Send a new code'}</button>
            </div>
          </form>
        )}
      </div>
    </main>
  );
}
