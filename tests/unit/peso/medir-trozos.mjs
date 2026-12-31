// BL-T20-PESO: construye el juego sin escribirlo y pesa el JS que `index.html` pide de entrada (el de sus <script> y todo lo que importan de forma estática), con gzip nivel 9 como `medir-carga.cjs`.
// Imprime { kB, trozos, modulos }; `modulos` reparte los kB de cada trozo según lo que ocupa cada archivo en él. Con `--base` escribe `base.json`, contra lo que se dice qué creció.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { build } from 'vite';

const RAIZ = fileURLToPath(new URL('../../../', import.meta.url));
const salida = await build({ root: RAIZ, logLevel: 'silent', build: { write: false } });
const trozos = new Map(salida.output.filter((o) => o.type === 'chunk').map((c) => [c.fileName, c]));

const deEntrada = new Set();
const cola = [...trozos.values()].filter((c) => c.isEntry && /[\\/]index\.html$/.test(c.facadeModuleId ?? '')).map((c) => c.fileName);
if (!cola.length) throw new Error('no encuentro la entrada de index.html');
for (const f of cola) {
  if (deEntrada.has(f)) continue;
  deEntrada.add(f);
  cola.push(...trozos.get(f).imports);
}

let bytes = 0;
const modulos = {};
for (const f of deEntrada) {
  const c = trozos.get(f);
  const gz = gzipSync(c.code, { level: 9 }).length;
  bytes += gz;
  const largo = Object.values(c.modules).reduce((s, m) => s + m.renderedLength, 0);
  for (const [id, m] of Object.entries(c.modules)) {
    const kB = Math.round((gz * m.renderedLength) / largo / 100) / 10;
    const nombre = id.replace(RAIZ, '').replace(/\?.*$/, '').replace(/^\0/, '');
    if (kB > 0) modulos[nombre] = Math.round(((modulos[nombre] ?? 0) + kB) * 10) / 10;
  }
}
const r = { kB: Math.round(bytes / 100) / 10, trozos: [...deEntrada], modulos };
if (process.argv.includes('--base')) {
  const orden = Object.fromEntries(Object.entries(modulos).sort(([a], [b]) => (a < b ? -1 : 1)));
  writeFileSync(new URL('./base.json', import.meta.url), `${JSON.stringify({ kB: r.kB, modulos: orden }, null, 1)}\n`);
}
console.log(JSON.stringify(r));
