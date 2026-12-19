// BL-INF-PARTIR: `src/main.ts` y `src/editor/taller.ts` se partieron en `src/arranque/` y `src/editor/taller/`. Las pruebas que leen el texto de esos
// archivos leen ahora el archivo y su carpeta juntos, para seguir pidiendo lo mismo donde sea que viva. Rutas desde la raíz del repo (donde corre Vitest).
import { readdirSync, readFileSync } from 'node:fs';

/** Las carpetas que salieron de cada archivo partido. */
export const PARTES = {
  'src/main.ts': 'src/arranque',
  'src/editor/taller.ts': 'src/editor/taller',
} as const;

/** Los `.ts` de una carpeta, en orden alfabético. */
export function archivosTs(carpeta: string): string[] {
  return readdirSync(carpeta, { withFileTypes: true })
    .filter((e) => !e.isDirectory() && e.name.endsWith('.ts'))
    .map((e) => e.name)
    .sort();
}

/** El texto de `ruta` seguido del de cada `.ts` de su carpeta partida. */
export function fuenteDe(ruta: keyof typeof PARTES): string {
  const carpeta = PARTES[ruta];
  return [readFileSync(ruta, 'utf8'), ...archivosTs(carpeta).map((f) => readFileSync(`${carpeta}/${f}`, 'utf8'))].join('\n');
}
