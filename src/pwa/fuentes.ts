// BL-VR-22 (desvío 5 de BL-F14-VIVO): sin red, una variante de fuente de Google que no se usó con red no estaba en la caché del service worker y daba
// un error de red en la consola. Con el service worker ya al mando, se cargan una vez todas las caras latinas que declara la hoja de fuentes de
// `index.html` (`document.fonts`): pasan por el `runtimeCaching` de `vite.config.ts` (CacheFirst en `blocky-fuentes`) y quedan guardadas. Si la hoja
// no cargó, no hay caras que pedir y no sale ningún error; con la caché llena no baja nada.

/** Las letras que dicen si una cara es latina: «á» (subconjunto `latin`, donde cabe el español) y «Ā» (`latin-ext`). */
const PUNTOS_LATINOS = [0x00e1, 0x0100];

/** ¿El `unicode-range` de una cara cubre el subconjunto latino o el latino extendido? Sin rango (`U+0-10FFFF`), sí. Pura. */
export function esCaraLatina(unicodeRange: string): boolean {
  for (const parte of unicodeRange.split(',')) {
    const m = /U\+([0-9a-f?]+)(?:-([0-9a-f]+))?/i.exec(parte.trim());
    if (!m) continue;
    const comodin = m[1]!.includes('?');
    const desde = parseInt(comodin ? m[1]!.replace(/\?/g, '0') : m[1]!, 16);
    const hasta = m[2] ? parseInt(m[2], 16) : comodin ? parseInt(m[1]!.replace(/\?/g, 'f'), 16) : desde;
    if (PUNTOS_LATINOS.some((p) => p >= desde && p <= hasta)) return true;
  }
  return false;
}

/** Carga las caras latinas de `document.fonts` que aún no cargaron. Callada: lo que falle se intenta en la próxima visita. Devuelve cuántas pidió. */
export async function guardarFuentes(doc: Document = document): Promise<number> {
  if (!doc.fonts || !navigator.serviceWorker?.controller) return 0;
  await doc.fonts.ready;
  const pedidas: Promise<unknown>[] = [];
  doc.fonts.forEach((cara) => {
    if (cara.status === 'unloaded' && esCaraLatina(cara.unicodeRange)) pedidas.push(cara.load().catch(() => undefined));
  });
  await Promise.all(pedidas);
  return pedidas.length;
}
