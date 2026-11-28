import type { Metadata } from 'next';
import { Geist } from 'next/font/google';
import Nav from '@/components/Nav';
import { RevealObserver } from '@/components/ui';
import './globals.css';

const geist = Geist({ subsets: ['latin'], variable: '--font-geist' });

export const metadata: Metadata = {
  title: 'Debrief — call intelligence',
  description: 'Private sales & communication coaching from your call recordings.',
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={geist.variable}>
      <body>
        <div className="canvas" aria-hidden>
          <div className="orb a" />
          <div className="orb b" />
          <div className="orb c" />
        </div>
        <div className="grain" aria-hidden />
        <div className="app">
          <Nav />
          {children}
        </div>
        <RevealObserver />
      </body>
    </html>
  );
}
