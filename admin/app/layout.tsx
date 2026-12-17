import type { Metadata, Viewport } from 'next';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/newsreader/400.css';
import '@fontsource/newsreader/500.css';
import '@/styles/stayhail.css';
import './globals.css';
import { Providers } from './providers';

export const metadata: Metadata = {
  title: 'StayHail Admin',
  description: 'StayHail operations: verification, video moderation, requests, bookings, payments and settings.',
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: '#F8F7F2' };

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
