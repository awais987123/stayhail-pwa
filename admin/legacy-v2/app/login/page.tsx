'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { auth } from '@/lib/api';

export default function LoginPage() {
  const router = useRouter();
  const { session, isAdmin } = useAdminAuth();
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (session && isAdmin) router.replace('/');
  }, [session, isAdmin, router]);

  const sendCode = async () => {
    setError(null);
    setSending(true);
    try {
      await auth.sendEmailOtp(email.trim());
      setStep('code');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send the code');
    } finally {
      setSending(false);
    }
  };

  const verifyCode = async () => {
    setError(null);
    setSending(true);
    try {
      await auth.verifyEmailOtp(email.trim(), code.trim());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That code did not work');
    } finally {
      setSending(false);
    }
    // AdminAuthProvider's auth.onChange picks up the new session and
    // checks is_admin(); the effect above redirects once that resolves.
  };

  const notAdmin = session === null && isAdmin === false;

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-sm rounded-xl border border-border bg-surface p-6">
        <h1 className="text-lg font-bold text-primary">StayHail Admin</h1>
        <p className="mt-1 text-sm text-secondary-text">Sign in with an email address that has the admin role.</p>

        {notAdmin ? <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-error">This account is not an admin.</p> : null}
        {error ? <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-error">{error}</p> : null}

        <div className="mt-5 space-y-3">
          {step === 'email' ? (
            <>
              <Input
                label="Email address"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@stayhail.app"
              />
              <Button className="w-full" onClick={sendCode} loading={sending} disabled={!/\S+@\S+\.\S+/.test(email)}>
                Send me a code
              </Button>
            </>
          ) : (
            <>
              <Input
                label="Sign-in code"
                inputMode="numeric"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 10))}
                placeholder="123456"
              />
              <Button className="w-full" onClick={verifyCode} loading={sending} disabled={code.length < 6}>
                Verify and continue
              </Button>
              <button className="w-full text-center text-sm text-secondary-text underline" onClick={() => setStep('email')}>
                Use a different email
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
