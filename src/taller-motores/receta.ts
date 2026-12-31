// Taller de motores (F21) · la receta de un sonido: el motor y lo que se le puso encima en la mesa. Mezclar dos (A/B y todo lo de en medio) da otra receta que se puede seguir afinando. Puro.
import { AIRES_NORMALES, PERILLAS_NORMALES, mezclaDe, type Aires, type ClavePerilla, type IdMezcla, type Perillas, type Toque } from './caracter';
import { CAPAS_NORMALES, CLAVES_CAPA, type ClaveCapa, type NivelCapas } from './capas';
import { RANGOS, copiar, normalizar, type ClaveNumero, type ConfigMotor } from './modelo';

/** Lo que se oye además de las piezas: el carácter, las perillas, el aire y las capas. */
export interface Tono {
  /** El carácter que manda: el que le toca al motor o uno elegido. */
  mezcla: IdMezcla | 'auto';
  toque: Toque | null;
  perillas: Perillas;
  aires: Aires;
  capas: NivelCapas;
  apagadas: readonly ClaveCapa[];
}
export const TONO_NORMAL: Tono = { mezcla: 'auto', toque: null, perillas: PERILLAS_NORMALES, aires: AIRES_NORMALES, capas: CAPAS_NORMALES, apagadas: [] };

/** Solo el tono, en su propia copia. */
export const copiarTono = (t: Tono): Tono => ({ mezcla: t.mezcla, toque: t.toque && { ...t.toque }, perillas: { ...t.perillas }, aires: { ...t.aires }, capas: { ...t.capas }, apagadas: [...t.apagadas] });
export const mismoTono = (a: Tono, b: Tono): boolean => JSON.stringify(copiarTono(a)) === JSON.stringify(copiarTono(b));
/** ¿Le movieron algo? */
export const esPropio = (t: Tono): boolean => !mismoTono(t, TONO_NORMAL);

export interface Receta {
  c: ConfigMotor;
  tono: Tono;
}
export const copiarReceta = (r: Receta): Receta => ({ c: copiar(r.c), tono: copiarTono(r.tono) });

/** Lo que se cuenta: no hay medio cilindro ni media válvula. */
const CONTADOS: readonly ClaveNumero[] = ['cilindros', 'valvulas', 'turbos', 'embragueDiscos'];
const va = (a: number, b: number, x: number) => a + (b - a) * x;

/** Cuánto pesa cada carácter en un tono. */
function voces(r: Receta): [IdMezcla, number][] {
  const base = r.tono.mezcla === 'auto' ? mezclaDe(r.c) : r.tono.mezcla;
  const t = r.tono.toque;
  return t && t.voz !== base ? [[base, 1 - t.cuanto], [t.voz, t.cuanto]] : [[base, 1]];
}

/**
 * De `a` (0) a `b` (1), pasando por todo lo de en medio (preset morphing). Lo que se mide va poco a poco; lo que se cuenta o se elige cambia a la mitad. El nombre es el de `b`.
 */
export function entreRecetas(a: Receta, b: Receta, x: number): Receta {
  if (x <= 0) return { c: { ...copiar(a.c), nombre: b.c.nombre }, tono: copiarTono(a.tono) };
  if (x >= 1) return copiarReceta(b);
  const cerca = x < 0.5 ? a : b;
  const c = copiar(cerca.c);
  for (const k of Object.keys(RANGOS) as ClaveNumero[]) if (!CONTADOS.includes(k)) c[k] = va(a.c[k], b.c[k], x);
  const [ta, tb] = [a.tono, b.tono];
  // Quedan las dos que más pesan. Con A y B normales y de la misma familia, es una sola.
  const pesos = new Map<IdMezcla, number>();
  for (const [r, p] of [[a, 1 - x], [b, x]] as const) for (const [id, v] of voces(r)) pesos.set(id, (pesos.get(id) ?? 0) + v * p);
  const [uno, dos] = [...pesos].filter((p) => p[1] > 0.001).sort((p, q) => q[1] - p[1]);
  const perillas = { ...ta.perillas };
  for (const k of Object.keys(perillas) as ClavePerilla[]) perillas[k] = va(ta.perillas[k], tb.perillas[k], x);
  // Una capa apagada es una que está en cero: así se va apagando, no se corta.
  const apagadas = CLAVES_CAPA.filter((k) => ta.apagadas.includes(k) && tb.apagadas.includes(k));
  const nivel = (t: Tono, k: ClaveCapa) => (t.apagadas.includes(k) && !apagadas.includes(k) ? 0 : t.capas[k]);
  const capas = { ...CAPAS_NORMALES };
  for (const k of CLAVES_CAPA) capas[k] = va(nivel(ta, k), nivel(tb, k), x);
  const tono: Tono = {
    mezcla: ta.mezcla === 'auto' && tb.mezcla === 'auto' && !dos ? 'auto' : uno![0],
    toque: dos ? { voz: dos[0], cuanto: dos[1] / (uno![1] + dos[1]) } : null,
    perillas,
    aires: { ...cerca.tono.aires },
    capas,
    apagadas,
  };
  return { c: { ...normalizar(c), nombre: b.c.nombre }, tono };
}

/** Cambia el tamaño de cada cilindro sin cambiar su forma: el pistón y la carrera crecen juntos, hasta donde den los dos. */
export function conTamano(c: ConfigMotor, veces: number): Pick<ConfigMotor, 'diametroMm' | 'carreraMm'> {
  const [d, s] = [RANGOS.diametroMm, RANGOS.carreraMm];
  const k = Math.min(d.max / c.diametroMm, s.max / c.carreraMm, Math.max(d.min / c.diametroMm, s.min / c.carreraMm, Math.cbrt(veces)));
  return { diametroMm: c.diametroMm * k, carreraMm: c.carreraMm * k };
}
