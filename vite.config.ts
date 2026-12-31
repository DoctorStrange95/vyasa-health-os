import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'
import { VitePWA } from 'vite-plugin-pwa'
import legacy from '@vitejs/plugin-legacy'
import cascadeLayers from '@csstools/postcss-cascade-layers'
import { oldPhoneCss } from './vite.old-phones'
import { readFileSync } from 'fs'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }
const buildDate = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BUILD_DATE__: JSON.stringify(buildDate),
  },
  plugins: [
    react(),
    tailwindcss(),
    // Older phones (Android 5+, iPhone iOS 11+): the app's code is rewritten so their older
    // browsers can run it. Newer phones keep loading the normal files; only very old browsers
    // download the extra "-legacy" copy.
    legacy({
      targets: ['chrome >= 61', 'android >= 61', 'safari >= 11', 'ios >= 11', 'samsung >= 8', 'firefox >= 60', 'edge >= 79'],
      // Newer phones get no add-ons: the app uses no feature they lack (checked Jan 2027), so
      // they keep downloading exactly what they did before. Old phones get theirs in the legacy copy.
      modernPolyfills: false,
    }),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeAssets: ['logo.svg', 'favicon.svg', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'push-sw.js'],
      manifest: {
        name: 'Vyasa Health OS',
        short_name: 'Vyasa',
        description: 'Digital clinic for doctors — prescriptions, bookings, OPD queue & patient records.',
        theme_color: '#0a1628',
        background_color: '#0a1628',
        display: 'standalone',
        orientation: 'portrait',
        scope: '/',
        start_url: '/app/dashboard',
        icons: [
          {
            src: '/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        skipWaiting: true,
        clientsClaim: true,
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//, /^\/auth\//],
        globPatterns: ['**/*.{js,css,html,svg,woff2}'],
        // The old-browser copy is not saved for offline use: newer phones never need it.
        globIgnores: ['**/*-legacy-*.js'],
        cleanupOutdatedCaches: true,
        // Bumped Dec 2026 and again 1 Jan 2027: phones whose saved copy held a wrongly-saved file get a clean copy.
        // (Since 1 Jan 2027 a missing /assets file answers 404 — public/assets/404.html — so it can't happen again.)
        cacheId: 'vyasa-v2.0',
        // Push alerts: show them and open the right page when tapped.
        importScripts: ['push-sw.js'],
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.startsWith('/api/') || url.hostname.includes('render.com'),
            handler: 'NetworkOnly',
          },
          {
            urlPattern: /^https:\/\/fonts\.(googleapis|gstatic)\.com/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts',
              expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
  // Older phones: the styles are written in a form their browsers understand — the legacy
  // plugin above turns colours and screen-size rules into the plain kind; these remove the
  // style layers and add what old browsers miss (vite.old-phones.ts). Same look on newer phones.
  css: {
    postcss: { plugins: [cascadeLayers(), oldPhoneCss] },
  },
  resolve: {
    alias: { '@': path.resolve(__dirname, './src') },
  },
})
