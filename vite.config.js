import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

const IS_TEST = process.env.WAR_ENV === 'test';
const REPO_NAME = IS_TEST ? 'War-TCG-Test' : 'War-TCG';
const ICON_PREFIX = IS_TEST ? 'test-icons/' : '';

function fileHash(path) {
  try {
    return createHash('sha256').update(readFileSync(path)).digest('hex').slice(0, 8);
  } catch {
    return 'dev';
  }
}

function testHtmlBranding() {
  return {
    name: 'war-tcg-test-branding',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        if (!IS_TEST) return html;
        return html
          .replace('<title>War TCG</title>', '<title>War TCG Test</title>')
          .replace('content="War TCG"', 'content="War TCG Test"')
          .replace(/href="([^"]*\/)?favicon\.png"/, 'href="/test-icons/favicon.png"')
          .replace(/href="([^"]*\/)?apple-touch-icon\.png"/, 'href="/test-icons/apple-touch-icon.png"');
      }
    }
  };
}

export default defineConfig(({ command, isPreview }) => ({
  base: command === 'build' || isPreview ? `/${REPO_NAME}/` : '/',
  define: {
    'import.meta.env.VITE_IS_TEST': JSON.stringify(IS_TEST),
    'import.meta.env.VITE_LOGO_FILE': JSON.stringify(`${ICON_PREFIX}logo.webp`),
    'import.meta.env.VITE_CARDS_HASH': JSON.stringify(fileHash('public/data/cards.json')),
    'import.meta.env.VITE_PACKS_HASH': JSON.stringify(fileHash('public/data/packs.json')),
    'import.meta.env.VITE_SCAN_INDEX_HASH': JSON.stringify(fileHash('public/data/scan-index.bin'))
  },
  plugins: [
    testHtmlBranding(),
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: [
        `${ICON_PREFIX}favicon.png`,
        `${ICON_PREFIX}apple-touch-icon.png`,
        `${ICON_PREFIX}logo.webp`,
        'theme-icons/*.webp'
      ],
      manifest: {
        id: `/${REPO_NAME}/`,
        name: IS_TEST ? 'War TCG Test' : 'War TCG',
        short_name: IS_TEST ? 'War TCG Test' : 'War TCG',
        description: 'Mobile One Piece TCG database, deck builder, and tournament tracker',
        theme_color: '#0a0a0b',
        background_color: '#0a0a0b',
        display: 'standalone',
        orientation: 'portrait',
        icons: [
          { src: `${ICON_PREFIX}pwa-192x192.png`, sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: `${ICON_PREFIX}pwa-512x512.png`, sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: `${ICON_PREFIX}maskable-512x512.png`, sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      },
      workbox: {
        globIgnores: ['data/*.json', 'thumbs/**', 'test-icons/**'],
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
            urlPattern: /\/data\/.*\.json(\?.*)?$/,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'optcg-card-db-v2',
              networkTimeoutSeconds: 5,
              expiration: { maxEntries: 6, maxAgeSeconds: 60 * 60 * 24 * 14 }
            }
          },
          {
            urlPattern: /\/data\/scan-index\.bin(\?.*)?$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'optcg-scan-index',
              expiration: { maxEntries: 2, maxAgeSeconds: 60 * 60 * 24 * 30 }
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