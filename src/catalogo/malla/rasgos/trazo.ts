// Nodo `rasgos-pieza` (D-142, F16 · BL-T16-RASGOS): el trazo a mano. Los puntos del dedo se alisan (*Laplacian smoothing* sobre puntos repartidos parejos), se
// simplifican por Visvalingam–Whyatt a `MAX_PUNTOS_TRAZO` o menos y salen como la forma de un rasgo, o dicen por qué no cierran. Puro.
import type { PuntoCara, RechazoDibujo } from '../../../contratos/rasgos';
import { MAX_PUNTOS_TRAZO, cruceDeContorno, problemaDeContornoCara } from '../../../contratos/rasgos';

const dist = (a: PuntoCara, b: PuntoCara) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Puntos en que se reparte un trazo para alisarlo. */
const PUNTOS_PAREJOS = 160;
/** Alisado por defecto, de 0 (tal cual) a 1. */
export const ALISADO_POR_DEFECTO = 0.5;
/** El triángulo más chico (mm²) que deja un punto al simplificar: menos que esto no se nota al redondear al mm. */
const AREA_SOBRANTE_MM2 = 0.5;

function parejos(p: readonly PuntoCara[], cerrado: boolean): PuntoCara[] {
  const q = cerrado ? [...p, p[0]!] : p;
  let total = 0;
  for (let i = 1; i < q.length; i++) total += dist(q[i - 1]!, q[i]!);
  if (!(total > 0)) return [...p];
  const n = PUNTOS_PAREJOS;
  const paso = total / (cerrado ? n : n - 1);
  const out: PuntoCara[] = [];
  let i = 1;
  let antes = 0;
  for (let k = 0; k < n; k++) {
    const s = Math.min(total, k * paso);
    while (i < q.length - 1 && antes + dist(q[i - 1]!, q[i]!) < s) antes += dist(q[i - 1]!, q[i++]!);
    const l = dist(q[i - 1]!, q[i]!);
    const f = l > 0 ? Math.min(1, (s - antes) / l) : 0;
    out.push([q[i - 1]![0] + (q[i]![0] - q[i - 1]![0]) * f, q[i - 1]![1] + (q[i]![1] - q[i - 1]![1]) * f]);
  }
  return out;
}

/** Alisa un trazo: `cuanto` de 0 a 1. Uno abierto conserva sus puntas. Pura. */
export function alisarTrazo(p: readonly PuntoCara[], cuanto: number, cerrado: boolean): PuntoCara[] {
  const veces = Math.round(Math.min(1, Math.max(0, cuanto)) * 12);
  if (veces === 0 || p.length < 3) return p.map((q): PuntoCara => [q[0], q[1]]);
  let q = parejos(p, cerrado);
  const n = q.length;
  // Un paso que encoge y uno que devuelve (Taubin): alisa sin achicar el dibujo.
  for (let v = 0; v < veces * 2; v++) {
    const k = v % 2 === 0 ? 0.5 : -0.52;
    q = q.map((c, i): PuntoCara => {
      if (!cerrado && (i === 0 || i === n - 1)) return c;
      const [a, b] = [q[(i + n - 1) % n]!, q[(i + 1) % n]!];
      return [c[0] + ((a[0] + b[0]) / 2 - c[0]) * k, c[1] + ((a[1] + b[1]) / 2 - c[1]) * k];
    });
  }
  return q;
}

/** Quita los puntos que menos cambian el dibujo hasta que quedan `max` o menos y ninguno sobra (Visvalingam–Whyatt). Pura. */
export function simplificarTrazo(p: readonly PuntoCara[], cerrado: boolean, max = MAX_PUNTOS_TRAZO): PuntoCara[] {
  const q = p.filter((c, i) => i === 0 || dist(c, p[i - 1]!) > 1e-6).map((c): PuntoCara => [c[0], c[1]]);
  if (cerrado && q.length > 1 && dist(q[0]!, q[q.length - 1]!) <= 1e-6) q.pop();
  const minimo = cerrado ? 3 : 2;
  while (q.length > minimo) {
    const n = q.length;
    let menor = Infinity;
    let cual = -1;
    for (let i = cerrado ? 0 : 1; i < (cerrado ? n : n - 1); i++) {
      const [a, b, c] = [q[(i + n - 1) % n]!, q[i]!, q[(i + 1) % n]!];
      const area = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
      if (area < menor) (menor = area), (cual = i);
    }
    if (n <= max && menor > AREA_SOBRANTE_MM2) break;
    q.splice(cual, 1);
  }
  return q;
}

/** Los puntos de un trazo alrededor del centro de su caja, a la décima de mm: lo que guarda la receta. */
function centrar(p: readonly PuntoCara[]): { centroMm: PuntoCara; puntosMm: PuntoCara[] } {
  const xs = p.map((q) => q[0]);
  const ys = p.map((q) => q[1]);
  const d = (x: number) => Math.round(x * 10) / 10 || 0;
  const c: PuntoCara = [d((Math.min(...xs) + Math.max(...xs)) / 2), d((Math.min(...ys) + Math.max(...ys)) / 2)];
  const puntosMm = p.map((q): PuntoCara => [d(q[0] - c[0]), d(q[1] - c[1])]);
  return { centroMm: c, puntosMm: puntosMm.filter((q, i) => i === 0 || q[0] !== puntosMm[i - 1]![0] || q[1] !== puntosMm[i - 1]![1]) };
}

/** Si el trazo se pasó y cruzó su propio comienzo, lo recorta en el cruce: las dos colas sobran. Solo mira la primera y la última quinta parte. */
function sinColas(p: readonly PuntoCara[]): PuntoCara[] {
  const n = p.length;
  const cola = Math.max(1, Math.floor(n / 5));
  for (let i = 0; i < cola; i++)
    for (let j = n - 2; j >= Math.max(i + 2, n - 1 - cola); j--) {
      const [a, b, c, d] = [p[i]!, p[i + 1]!, p[j]!, p[j + 1]!];
      const o = (r: PuntoCara, s: PuntoCara, t: PuntoCara) => (s[0] - r[0]) * (t[1] - r[1]) - (s[1] - r[1]) * (t[0] - r[0]);
      const [o1, o2, o3, o4] = [o(a, b, c), o(a, b, d), o(c, d, a), o(c, d, b)];
      if (o1 * o2 >= 0 || o3 * o4 >= 0) continue;
      const f = o3 / (o3 - o4);
      return [[a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f], ...p.slice(i + 1, j + 1).map((q): PuntoCara => [q[0], q[1]])];
    }
  return p.map((q): PuntoCara => [q[0], q[1]]);
}

export type ResultadoTrazo =
  | { ok: true; centroMm: PuntoCara; puntosMm: PuntoCara[] }
  | { ok: false; motivo: string; rechazo?: Extract<RechazoDibujo, { codigo: 'abierto' | 'se-cruza' }> };

/**
 * Un trazo a mano (puntos en mm sobre la cara) como contorno cerrado: si sus puntas quedan a `cierreMm` o menos se unen; si no, `abierto` con lo que falta; si
 * se cruza, `se-cruza` con el lugar. `unirPuntas` lo cierra igual. Los puntos salen alrededor de `centroMm`. Pura.
 */
export function contornoDeTrazo(p: readonly PuntoCara[], o: { cierreMm: number; alisado?: number; unirPuntas?: boolean }): ResultadoTrazo {
  if (p.length < 3) return { ok: false, motivo: 'el trazo es muy corto' };
  const recortado = sinColas(p);
  const separacionMm = recortado.length < p.length ? 0 : dist(p[0]!, p[p.length - 1]!);
  if (separacionMm > o.cierreMm && !o.unirPuntas) return { ok: false, motivo: `el trazo no cierra: las puntas quedaron a ${Math.round(separacionMm)} mm`, rechazo: { codigo: 'abierto', separacionMm } };
  const tal = simplificarTrazo(recortado, true, PUNTOS_PAREJOS);
  const en = cruceDeContorno(tal);
  if (en) return { ok: false, motivo: 'el trazo se cruza consigo mismo', rechazo: { codigo: 'se-cruza', en } };
  // Alisar o simplificar puede cruzar lo que no se cruzaba: entonces se alisa menos.
  for (let a = o.alisado ?? ALISADO_POR_DEFECTO; ; a = a > 0.1 ? a / 2 : 0) {
    const r = centrar(simplificarTrazo(alisarTrazo(recortado, a, true), true));
    const mal = problemaDeContornoCara(r.puntosMm);
    if (!mal) return { ok: true, ...r };
    if (a === 0) return { ok: false, motivo: `el trazo ${mal}` };
  }
}

/** Un trazo a mano abierto como línea, para grabar o realzar con ancho. Pura. */
export function lineaDeTrazo(p: readonly PuntoCara[], o: { alisado?: number } = {}): ResultadoTrazo {
  const r = centrar(simplificarTrazo(alisarTrazo(p, o.alisado ?? ALISADO_POR_DEFECTO, false), false));
  return r.puntosMm.length >= 2 ? { ok: true, ...r } : { ok: false, motivo: 'el trazo es muy corto' };
}
