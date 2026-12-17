import nodemailer from 'nodemailer';

import { config } from './config.js';
import { HttpError } from './errors.js';

type Mail = { to: string; subject: string; text: string };

const transporter =
  config.MAIL_TRANSPORT === 'smtp'
    ? nodemailer.createTransport({
        host: config.SMTP_HOST,
        port: config.SMTP_PORT ?? 587,
        secure: config.SMTP_SECURE ?? (config.SMTP_PORT ?? 587) === 465,
        // STARTTLS is mandatory in production unless explicitly turned off (e.g. a local test relay).
        requireTLS: config.SMTP_REQUIRE_TLS ?? config.isProduction,
        auth: config.SMTP_USER ? { user: config.SMTP_USER, pass: config.SMTP_PASS } : undefined,
        // Nodemailer's defaults wait up to 2 minutes; a sign-in request should fail fast instead.
        connectionTimeout: config.SMTP_TIMEOUT_SECONDS * 1000,
        greetingTimeout: config.SMTP_TIMEOUT_SECONDS * 1000,
        socketTimeout: config.SMTP_TIMEOUT_SECONDS * 1000,
      })
    : null;

export async function sendMail(mail: Mail) {
  if (!transporter) {
    // Development fallback only (config.ts refuses this in production): the
    // message — including any code — is written to the API log instead of sent.
    console.log(`\n[mail:console] to=${mail.to} subject="${mail.subject}"\n${mail.text}\n`);
    return;
  }
  try {
    await transporter.sendMail({ from: config.MAIL_FROM, ...mail });
  } catch (err) {
    // Never surface SMTP details; the code is already stored, so the user can simply retry/resend.
    console.error('mail delivery failed:', (err as Error).message);
    throw new HttpError(503, 'email_unavailable', 'We could not send the email right now. Please try again in a few minutes.');
  }
}

export async function verifyMailTransport() {
  if (transporter) await transporter.verify();
}

const PURPOSE_COPY = {
  email_verification: {
    subject: 'Verify your StayHail email',
    intro: 'Use this code to verify your email address and finish creating your StayHail account:',
  },
  login_otp: {
    subject: 'Your StayHail sign-in code',
    intro: 'Use this code to sign in to StayHail:',
  },
  password_reset: {
    subject: 'Reset your StayHail password',
    intro: 'Use this code to choose a new StayHail password:',
  },
} as const;

export function codeEmail(purpose: keyof typeof PURPOSE_COPY, to: string, code: string, minutes: number): Mail {
  const copy = PURPOSE_COPY[purpose];
  return {
    to,
    subject: copy.subject,
    text: `${copy.intro}\n\n    ${code}\n\nThe code expires in ${minutes} minutes. If you didn't ask for it, you can ignore this email.\n\n— StayHail`,
  };
}
