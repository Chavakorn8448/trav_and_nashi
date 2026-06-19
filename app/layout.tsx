import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'creature',
  description: 'a small light we share',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-[#050505] text-neutral-200 antialiased">{children}</body>
    </html>
  );
}
