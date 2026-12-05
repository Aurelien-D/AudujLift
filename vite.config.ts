import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// BASE_PATH permet de publier sous un sous-dossier (ex. GitHub Pages : /audujlift/)
// NATIVE=1 : compilation embarquée dans l'appli Android (chemins relatifs, pas de service worker)
const native = process.env.NATIVE === '1'
const base = native ? './' : (process.env.BASE_PATH ?? '/')
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }

export default defineConfig({
  base,
  build: { outDir: native ? 'dist-native' : 'dist' },
  define: { __NATIVE__: JSON.stringify(native), __APP_VERSION__: JSON.stringify(pkg.version) },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      disable: native,
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'AudujLift',
        short_name: 'AudujLift',
        description: 'Musculation & nutrition',
        lang: 'fr',
        theme_color: '#000000',
        background_color: '#000000',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '.',
        scope: '.',
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        // Gros jeux de données : téléchargés au premier usage puis mis en cache (pas à l'installation)
        globIgnores: ['**/off-fr-*.js', '**/exercise-guides-*.js', '**/sdk-*.js'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        runtimeCaching: [
          {
            urlPattern: ({ url, sameOrigin }) => sameOrigin && /\/assets\/(off-fr|exercise-guides)-.*\.js$/.test(url.pathname),
            handler: 'CacheFirst',
            options: { cacheName: 'datasets', expiration: { maxEntries: 6 } },
          },
          {
            urlPattern: /^https:\/\/cdn\.jsdelivr\.net\/gh\/yuhonas\/free-exercise-db.*/,
            handler: 'CacheFirst',
            options: { cacheName: 'exercise-images', expiration: { maxEntries: 600, maxAgeSeconds: 60 * 60 * 24 * 180 } },
          },
          {
            urlPattern: /^https:\/\/images\.openfoodfacts\.org\/.*/,
            handler: 'CacheFirst',
            options: { cacheName: 'off-images', expiration: { maxEntries: 300, maxAgeSeconds: 60 * 60 * 24 * 60 } },
          },
        ],
      },
    }),
  ],
})
