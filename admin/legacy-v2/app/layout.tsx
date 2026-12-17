import type { Metadata } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';

import { AdminAuthProvider } from '@/context/AdminAuthContext';

import './globals.css';

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

export const metadata: Metadata = {
  title: 'StayHail Admin',
  description: 'Support and operations dashboard for the StayHail marketplace.',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full">
        <AdminAuthProvider>{children}</AdminAuthProvider>
      </body>
    </html>
  );
}
