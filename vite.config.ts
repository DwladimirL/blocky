import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// Sitio estático (D-2): `npm run build` deja todo en dist/.
// `npm run dev -- --host` abre el servidor a la red de casa para la tablet y el teléfono.

/** Tope de un archivo en el precache: el trozo de la física (`modulo-fisica-*.js`, D-124) lleva dentro el WebAssembly de Rapier (~4,5 MB sin comprimir). */
export const PRECACHE_TOPE_BYTES = 16 * 1024 * 1024;

export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    target: 'es2022',
    // Rapier compat lleva su WebAssembly dentro del JS: desde F14 (D-124) va en su propio trozo, `modulo-fisica-*.js` (~1,7 MB con gzip), que se
    // carga con `import()` tras mostrar el taller (`src/fisica/cargar.ts`). El precache de abajo lo incluye por `globPatterns` (js).
    chunkSizeWarningLimit: 6000,
    // F21: el taller de motores es una segunda página, con su propio trozo: el taller de vehículos no lo carga.
    rollupOptions: { input: ['index.html', 'motores.html'] },
  },
  plugins: [
    // BL-MJ-1: jugar sin conexión e instalar como app. El registro lo hace src/pwa/registro.ts (placa «Hay una versión nueva»).
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['icons/icon-180.png'],
      manifest: {
        name: 'Blocky',
        short_name: 'Blocky',
        description: 'Arma vehículos con bloques y piezas y manéjalos en el navegador.',
        lang: 'es',
        id: './',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'any',
        background_color: '#e9ecef',
        theme_color: '#e9ecef',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg,webmanifest,wasm,json}'],
        maximumFileSizeToCacheInBytes: PRECACHE_TOPE_BYTES,
        cleanupOutdatedCaches: true,
        navigateFallback: 'index.html',
        runtimeCaching: [
          // Fuentes de Google: la hoja cambia poco y los archivos nunca; quedan guardados tras la primera visita con red. BL-VR-22: `src/pwa/fuentes.ts`
          // carga todas las caras latinas con el service worker al mando (no solo las que se vieron), de ahí el tope de 60.
          {
            urlPattern: ({ url }) => url.origin === 'https://fonts.googleapis.com',
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'blocky-fuentes-hoja', cacheableResponse: { statuses: [0, 200] } },
          },
          {
            urlPattern: ({ url }) => url.origin === 'https://fonts.gstatic.com',
            handler: 'CacheFirst',
            options: {
              cacheName: 'blocky-fuentes',
              cacheableResponse: { statuses: [0, 200] },
              expiration: { maxEntries: 60, maxAgeSeconds: 365 * 24 * 60 * 60 },
            },
          },
        ],
      },
    }),
  ],
  server: { port: 5173 },
  preview: { port: 4173 },
});
