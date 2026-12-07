import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

const REPO_NAME = 'War-TCG';

export default defineConfig(({ command, isPreview }) => ({
  base: command === 'build' || isPreview ? `/${REPO_NAME}/` : '/',
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.png', 'apple-touch-icon.png', 'logo.webp'],
      manifest: {
        name: 'War TCG',
        short_name: 'War TCG',
        description: 'Mobile One Piece TCG database, deck builder, and tournament tracker',
        theme_color: '#0a0a0b',
        background_color: '#0a0a0b',
        display: 'standalone',
        orientation: 'portrait',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      },
      workbox: {
        globIgnores: ['data/*.json', 'thumbs/**'],
        runtimeCaching: [
          {
            urlPattern: /\/thumbs\/.*\.webp$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'war-tcg-thumbs',
              expiration: { maxEntries: 6000, maxAgeSeconds: 60 * 60 * 24 * 60 }
            }
          },
          {
            urlPattern: /\/data\/prices\.json(\?.*)?$/,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'optcg-prices',
              networkTimeoutSeconds: 4,
              expiration: { maxEntries: 4, maxAgeSeconds: 60 * 60 * 24 * 7 }
            }
          },
          {
            urlPattern: /\/data\/.*\.json$/,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'optcg-card-db',
              expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 14 }
            }
          },
          {
            urlPattern: /^https:\/\/(wsrv\.nl|.*onepiece-cardgame\.com)\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'optcg-card-art',
              expiration: { maxEntries: 1500, maxAgeSeconds: 60 * 60 * 24 * 30 },
              cacheableResponse: { statuses: [0, 200] }
            }
          }
        ]
      }
    })
  ]
}));