import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// En GitHub Pages la app vive en /<repo>/. El workflow pasa VITE_BASE.
const base = process.env.VITE_BASE ?? '/';

export default defineConfig({
  base,
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Anime Tracker',
        short_name: 'Anime',
        description: 'En qué capítulo vas de cada anime, sincronizado con AniList.',
        lang: 'es',
        theme_color: '#0b0d17',
        background_color: '#0b0d17',
        display: 'standalone',
        start_url: base,
        scope: base,
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // No cacheamos las respuestas de AniList: siempre queremos el progreso real.
        globPatterns: ['**/*.{js,wasm,css,html,ico,png,svg,webmanifest,woff2}'],
        navigateFallbackDenylist: [/^\/api/],
      },
    }),
  ],
});
