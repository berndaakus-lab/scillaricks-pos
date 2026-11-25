import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Scillarick's Perfumery POS",
    short_name: "Scillarick's",
    description: "Point of sale for Scillarick's Perfumery",
    id: '/',
    start_url: '/sell',
    scope: '/',
    display: 'standalone',
    orientation: 'any',
    background_color: '#0A0907',
    theme_color: '#0A0907',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: 'New sale', url: '/sell' },
      { name: 'Stock', url: '/inventory' },
    ],
  }
}
