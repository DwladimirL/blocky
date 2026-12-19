/// <reference types="vite-plugin-pwa/client" />
// Registro del service worker (BL-MJ-1): Blocky abre sin internet y se instala en la pantalla de inicio.
// Lo carga index.html con su propio <script> (no pasa por src/main.ts). `vite-plugin-pwa` (Workbox) genera
// sw.js con el precache de todo dist/ (el WebAssembly de Rapier va dentro del JS de compat).
// registerType 'prompt': la versión nueva espera hasta que se pulsa «Recargar» en la placa de aviso-version.ts.
import { registerSW } from 'virtual:pwa-register';
import { mostrarAvisoVersion } from './aviso-version';
import './aviso-version.css';

/** Cada cuánto se pregunta a Pages si hay otra versión mientras la app está abierta. */
export const REVISAR_CADA_MS = 60 * 60 * 1000;

const actualizar = registerSW({
  onNeedRefresh() {
    mostrarAvisoVersion(document, () => void actualizar(true));
  },
  onRegisteredSW(_url, registro) {
    if (!registro) return;
    setInterval(() => {
      if (navigator.onLine) void registro.update();
    }, REVISAR_CADA_MS);
  },
});
