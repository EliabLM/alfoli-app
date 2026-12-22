import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  const icon = { src: '/icon-512.png', sizes: '512x512', type: 'image/png' } as const;
  return {
    name: 'Alfolí App',
    short_name: 'Alfolí',
    lang: 'es-CO',
    start_url: '/',
    display: 'standalone',
    background_color: '#fafaf7',
    icons: [
      { ...icon, purpose: 'maskable' },
      { ...icon, purpose: 'any' },
    ],
  };
}
