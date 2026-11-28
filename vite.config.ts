import { defineConfig } from 'vite';

// Sitio estático (D-2): `npm run build` deja todo en dist/.
// `npm run dev -- --host` abre el servidor a la red de casa para la tablet y el teléfono.
export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    target: 'es2022',
    // Rapier compat lleva su WebAssembly dentro del JS (~1,8 MB con gzip en total): se sabe y se acepta en F0.
    chunkSizeWarningLimit: 6000,
  },
  server: { port: 5173 },
  preview: { port: 4173 },
});
