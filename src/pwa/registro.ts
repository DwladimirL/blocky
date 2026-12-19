/// <reference types="vite-plugin-pwa/client" />
// Registro del service worker (BL-MJ-1): Blocky abre sin internet y se instala en la pantalla de inicio.
// Lo carga index.html con su propio <script> (no pasa por src/main.ts). `vite-plugin-pwa` (Workbox) genera
// sw.js con el precache de todo dist/ (el WebAssembly de Rapier va dentro del JS de compat).
// registerType 'prompt': la versión nueva espera hasta que se pulsa «Recargar» en la placa de aviso-version.ts.
// D-124 (BL-T14-CARGA): el registro espera a que la precarga de la física termine (o falle): si el precache empezara antes, la primera visita bajaría
// el trozo de Rapier dos veces (una por el `import()`, otra por el precache). Si la precarga no llega nunca (el arranque falló), registra igual tras
// `ESPERA_MAX_FISICA_MS`.
import { registerSW } from 'virtual:pwa-register';
import { primeraCargaFisicaTerminada } from '../fisica/cargar';
import { mostrarAvisoVersion } from './aviso-version';
import { guardarFuentes } from './fuentes';
import './aviso-version.css';

/** Lo más que el registro espera a la precarga de la física, en ms (a 1,6 Mbps el trozo baja en unos 9 s, sin medir). */
export const ESPERA_MAX_FISICA_MS = 60_000;

/** Cada cuánto se pregunta a Pages si hay otra versión mientras la app está abierta. */
export const REVISAR_CADA_MS = 60 * 60 * 1000;

function registrar(): void {
  const actualizar = registerSW({
    onNeedRefresh() {
      mostrarAvisoVersion(document, () => void actualizar(true));
    },
    onRegisteredSW(_url, registro) {
      if (!registro) return;
      // BL-VR-22: con el service worker al mando (desde la segunda visita), guarda todas las variantes latinas de las fuentes, no solo las que se vieron.
      if (navigator.onLine) void guardarFuentes();
      setInterval(() => {
        if (navigator.onLine) void registro.update();
      }, REVISAR_CADA_MS);
    },
  });
}

void Promise.race([primeraCargaFisicaTerminada(), new Promise<void>((r) => setTimeout(r, ESPERA_MAX_FISICA_MS))]).then(registrar);
