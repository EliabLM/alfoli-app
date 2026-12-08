import type { MetadataRoute } from 'next';

/** What a phone uses when the page is saved to its home screen: the «A» and the name. */
export default function manifest(): MetadataRoute.Manifest {
  const icon = { src: '/icon-512.png', sizes: '512x512', type: 'image/png' } as const;
  return {
    name: 'Alfolí App',
    short_name: 'Alfolí',
    lang: 'es-CO',
    start_url: '/',
    display: 'browser',
    background_color: '#fafaf7',
    // A full square with the «A» inside the safe circle: it serves cropped or whole.
    icons: [
      { ...icon, purpose: 'maskable' },
      { ...icon, purpose: 'any' },
    ],
  };
}
