import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import { ThemeProvider } from '@/components/theme';
import './globals.css';

// The fonts live in ./fonts, so the build asks nobody for them. Each family has its two Latin
// subsets: the basic one is preloaded and the extended one is downloaded only if a character needs
// it. next/font only takes literals, hence the repeated ranges.
const inter = localFont({
  src: './fonts/inter/latin.woff2',
  weight: '100 900',
  variable: '--font-inter',
  display: 'swap',
  declarations: [{ prop: 'unicode-range', value: 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD' }],
});
const interExt = localFont({
  src: './fonts/inter/latin-ext.woff2',
  weight: '100 900',
  variable: '--font-inter-ext',
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
  declarations: [{ prop: 'unicode-range', value: 'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF' }],
});
const sourceSerif = localFont({
  src: [
    { path: './fonts/source-serif-4/latin.woff2', weight: '600' },
    { path: './fonts/source-serif-4/latin.woff2', weight: '700' },
  ],
  variable: '--font-source-serif',
  display: 'swap',
  adjustFontFallback: 'Times New Roman',
  declarations: [{ prop: 'unicode-range', value: 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD' }],
});
const sourceSerifExt = localFont({
  src: [
    { path: './fonts/source-serif-4/latin-ext.woff2', weight: '600' },
    { path: './fonts/source-serif-4/latin-ext.woff2', weight: '700' },
  ],
  variable: '--font-source-serif-ext',
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
  declarations: [{ prop: 'unicode-range', value: 'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF' }],
});
const fontVariables = [inter, interExt, sourceSerif, sourceSerifExt].map((font) => font.variable).join(' ');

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
    <html lang="es-CO" className={fontVariables} suppressHydrationWarning>
      <body className="min-h-dvh bg-background text-foreground antialiased">
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
