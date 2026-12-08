import type { Metadata, Viewport } from 'next';
import { Inter, Source_Serif_4 } from 'next/font/google';
import { ThemeProvider } from '@/components/theme';
import './globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });
const sourceSerif = Source_Serif_4({ subsets: ['latin'], weight: ['600', '700'], variable: '--font-source-serif', display: 'swap' });

export const metadata: Metadata = {
  // A page declares only its name; login and home keep the default.
  title: { default: 'Alfolí App - Contabilidad para su iglesia', template: '%s | Alfolí App' },
  description: 'Contabilidad simple para iglesias',
  // The name under the icon on an iPhone's home screen; it stays a page of the browser.
  appleWebApp: { title: 'Alfolí', capable: false },
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    // next-themes sets the theme's class on <html> before React hydrates.
    <html lang="es-CO" className={`${inter.variable} ${sourceSerif.variable}`} suppressHydrationWarning>
      <body className="min-h-dvh bg-background text-foreground antialiased">
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
