// Nodo `operaciones-cad` (D-198, F23 · BL-T23-OPERAR): repetir en círculo o en fila (*circular / linear pattern*), del lado del editor: lo que comparten repetir un dibujo
// de una cara y repetir piezas enteras (`src/editor/repetir-piezas.ts`), y repetir un dibujo. La geometría es de `src/catalogo/malla/operaciones/repetir.ts`. Puro.
import type { DefinicionPieza } from '../../contratos/catalogo';
import type { Vec3 } from '../../contratos/comunes';
import { pasosDePieza, type OperacionPaso, type PatronRepetir } from '../../contratos/pasos';
import type { PuntoCara, Rasgo } from '../../contratos/rasgos';
import type { PiezaColocada } from '../../contratos/vehiculo';
import { MAX_COPIAS, copiasDe, repetirRasgo, type Copia } from '../../catalogo/malla/operaciones/repetir';
import { carasPlanas, contornosDeRasgo, puntoDeCara, puntoEnCara } from '../../catalogo/malla/rasgos';
import { dibujosDe, piezaConDibujos } from '../dibujo/cambio';
import { caraDePlano, contornoEnPlano, dentroDeVueltas } from '../dibujo/cara';
import { mismoPlano } from '../dibujo/gestos';
import type { ResultadoPiezaOperada } from './girar';

export { MAX_COPIAS };
export const COPIAS_INICIALES = 6;
export const GRADOS_MIN_CIRCULO = 15;
/** Lo que queda de material entre dos copias de un dibujo, como poco, en mm. */
export const AIRE_ENTRE_COPIAS_MM = 1;

export interface EstadoRepetir {
  tipo: 'circulo' | 'fila';
  cantidad: number;
  /** En círculo: en cuántos grados se reparten (15 a 360). */
  grados: number;
  /** En fila: de una copia a la siguiente, en mm. */
  pasoMm: number;
  centroMm: Vec3;
  /** Los ejes entre los que se elige el del círculo, y cuál es. */
  ejes: Vec3[];
  eje: number;
  /** Las direcciones entre las que se elige la de la fila, y cuál es. */
  direcciones: Vec3[];
  direccion: number;
  /** Las copias que no se hacen, contadas desde la original, que es la 0. */
  saltadas: number[];
}

/** Cómo se reparten las copias, como lo pide el paso (`src/contratos/pasos.ts`). Pura. */
export function patronDe(e: EstadoRepetir): PatronRepetir {
  if (e.tipo === 'fila') return { clase: 'fila', direccion: [...e.direcciones[e.direccion]!] as Vec3, pasoMm: e.pasoMm, cantidad: e.cantidad };
  return { clase: 'circulo', centroMm: [...e.centroMm] as Vec3, eje: [...e.ejes[e.eje]!] as Vec3, cantidad: e.cantidad, ...(e.grados < 360 ? { grados: e.grados } : {}) };
}

/** Los parámetros del paso; `que`, el paso que se repite. Pura. */
export function pasoDeRepetir(e: EstadoRepetir, que?: string): Extract<OperacionPaso, { tipo: 'repetir' }> {
  return { tipo: 'repetir', ...(que ? { que } : {}), patron: patronDe(e), ...(e.saltadas.length ? { saltadas: [...e.saltadas].sort((a, b) => a - b) } : {}) };
}

/** Todas las copias, también las saltadas; la primera es la original. Pura. */
export function todasLasCopias(e: EstadoRepetir): Copia[] {
  const r = copiasDe(patronDe(e));
  return r.ok ? r.copias : [{ giro: [1, 0, 0, 0, 1, 0, 0, 0, 1], mover: [0, 0, 0] }];
}
/** Las que se hacen, con la original delante. Pura. */
export const copiasPuestas = (e: EstadoRepetir): Copia[] => todasLasCopias(e).filter((_, i) => !e.saltadas.includes(i));

/** Salta una copia, o la devuelve. La original (0) no se salta. Pura. */
export function saltar(e: EstadoRepetir, i: number): EstadoRepetir {
  if (i <= 0 || i >= e.cantidad) return e;
  return { ...e, saltadas: e.saltadas.includes(i) ? e.saltadas.filter((x) => x !== i) : [...e.saltadas, i].sort((a, b) => a - b) };
}

export interface CambioRepetir {
  tipo?: EstadoRepetir['tipo'];
  cantidad?: number;
  grados?: number;
  pasoMm?: number;
  eje?: number;
  direccion?: number;
}

/** ¿Caben sin tocarse las copias de este reparto? La da cada cosa que se repite. */
export type Caben = (e: EstadoRepetir) => boolean;

/** La mayor cantidad que cabe hasta `hasta`, o 1 si no cabe ni una copia. Pura. */
export function cuantasCaben(e: EstadoRepetir, caben: Caben, hasta = MAX_COPIAS): number {
  // Con más copias quedan más juntas (en círculo) o llegan más lejos (en fila): lo que cabe es un tramo desde 2.
  let [si, no] = [1, Math.min(hasta, MAX_COPIAS) + 1];
  while (no - si > 1) {
    const m = (si + no) >> 1;
    if (caben({ ...e, cantidad: m })) si = m;
    else no = m;
  }
  return si;
}

/** De un valor que sirve a uno que no, el último que sirve, en enteros. Pura. */
function hastaDonde(si: number, no: number, sirve: (x: number) => boolean): number {
  while (Math.abs(no - si) > 1) {
    const m = Math.trunc((si + no) / 2);
    if (sirve(m)) si = m;
    else no = m;
  }
  return si;
}

/** Lo más lejos que se busca una distancia que sirva, en mm. */
const PASO_MAX_MM = 20000;

/** Con ese paso o ese arco no cabe ni una copia: qué valor sí sirve o, si no hay ninguno hacia ese lado, qué cambiar. Pura. */
function queSirve(pedido: EstadoRepetir, antes: EstadoRepetir, caben: Caben): string {
  const fila = pedido.tipo === 'fila';
  const x = fila ? pedido.pasoMm : pedido.grados;
  const sirve = (v: number) => caben({ ...pedido, cantidad: 2, ...(fila ? { pasoMm: v } : { grados: v }) });
  const deAntes = fila ? antes.pasoMm : antes.grados;
  let bueno = sirve(deAntes) ? deAntes : null;
  // Desde lo pedido hacia afuera: el primero que sirva.
  for (let d = 1; bueno === null && d < PASO_MAX_MM; d = Math.ceil(d * 1.1)) {
    if (x + d <= (fila ? PASO_MAX_MM : 360) && sirve(x + d)) bueno = x + d;
    else if (x - d >= (fila ? 1 : GRADOS_MIN_CIRCULO) && sirve(x - d)) bueno = x - d;
  }
  if (bueno === null) return fila ? 'Hacia ese lado no cabe ninguna copia: elige otro lado o haz más chico lo que repites.' : 'Alrededor de ese eje no cabe ninguna copia: elige otro eje o repite en fila.';
  const v = hastaDonde(bueno, x, sirve);
  const cual = `${v > x ? 'desde' : 'hasta'} ${v}${fila ? ' mm' : '°'}`;
  return `${fila ? `Cada ${x} mm` : `En ${x}°`} no cabe ninguna copia: sirve ${cual}. Quedó como estaba.`;
}

const deLado = (e: EstadoRepetir): EstadoRepetir => ({ ...e, saltadas: e.saltadas.filter((i) => i < e.cantidad) });

export interface ResultadoRepetir {
  estado: EstadoRepetir;
  /** Por qué no quedó como se pidió. */
  aviso?: { id: 'no-caben' | 'tope'; texto: string };
}

/**
 * Cambia el reparto. Si no caben tantas se queda en las que sí y lo dice; si se cambió el arco, el paso o el sitio, baja la cantidad. Si no cabe ninguna copia, el reparto
 * queda como estaba. Pura.
 */
export function cambiarRepetir(e: EstadoRepetir, c: CambioRepetir, caben: Caben): ResultadoRepetir {
  const pedida = c.cantidad === undefined ? e.cantidad : Math.round(c.cantidad);
  const n: EstadoRepetir = {
    ...e,
    ...c,
    cantidad: Math.min(MAX_COPIAS, Math.max(2, pedida)),
    grados: c.grados === undefined ? e.grados : Math.min(360, Math.max(GRADOS_MIN_CIRCULO, Math.round(c.grados))),
    pasoMm: c.pasoMm === undefined ? e.pasoMm : Math.max(1, Math.round(c.pasoMm)),
  };
  const tope: ResultadoRepetir['aviso'] = pedida > MAX_COPIAS ? { id: 'tope', texto: `Son ${MAX_COPIAS} copias como mucho.` } : pedida < 2 ? { id: 'tope', texto: 'Se repite de 2 en adelante.' } : undefined;
  if (caben(n)) return { estado: deLado(n), ...(tope ? { aviso: tope } : {}) };
  const max = cuantasCaben(n, caben, n.cantidad);
  if (max < 2) return { estado: e, aviso: { id: 'no-caben', texto: queSirve(n, e, caben) } };
  const texto = c.cantidad !== undefined ? `No caben ${pedida}: caben ${max}.` : n.tipo === 'circulo' ? `En ${n.grados}° caben ${max}: bajé la cantidad.` : `Cada ${n.pasoMm} mm caben ${max}: bajé la cantidad.`;
  return { estado: deLado({ ...n, cantidad: max }), aviso: { id: 'no-caben', texto } };
}

// — Repetir un dibujo de una cara —

const cruzan = (a: PuntoCara, b: PuntoCara, c: PuntoCara, d: PuntoCara) => {
  const o = (p: PuntoCara, q: PuntoCara, r: PuntoCara) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return o(a, b, c) > 0 !== o(a, b, d) > 0 && o(c, d, a) > 0 !== o(c, d, b) > 0;
};
/** ¿Se tocan dos contornos, o quedan a menos del aire que hace falta? Pura. */
export function seTocan(a: readonly PuntoCara[], b: readonly PuntoCara[], aireMm = AIRE_ENTRE_COPIAS_MM): boolean {
  if (a.some((p) => dentroDeVueltas([b], p, aireMm)) || b.some((p) => dentroDeVueltas([a], p, aireMm))) return true;
  return a.some((p, i) => b.some((q, j) => cruzan(p, a[(i + 1) % a.length]!, q, b[(j + 1) % b.length]!)));
}

const cruz = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const punto = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const resta = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/** Dónde corta el eje con que se giró la pieza al plano de la cara, si le sale derecho. Pura. */
function centroDelGiro(p: PiezaColocada, r: Rasgo): Vec3 | null {
  const giro = pasosDePieza(p)?.lista.filter((x) => x.tipo === 'girar' && !x.apagado).at(-1);
  if (giro?.tipo !== 'girar') return null;
  const o = puntoDeCara(giro.plano, giro.eje.puntoMm, 0);
  const d = resta(puntoDeCara(giro.plano, [giro.eje.puntoMm[0] + giro.eje.direccion[0], giro.eje.puntoMm[1] + giro.eje.direccion[1]], 0), o);
  const k = punto(d, r.plano.normal);
  if (Math.abs(k) < 0.999 * Math.hypot(...d)) return null;
  const t = punto(resta(r.plano.origenMm, o), r.plano.normal) / k;
  return [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
}

export interface DatosRasgo {
  rasgo: Rasgo;
  /** El contorno de afuera del dibujo, en su plano. */
  contorno: PuntoCara[];
  /** El de su cara, en el mismo plano. */
  cara: PuntoCara[][];
}

/** El contorno de cada copia en el plano del dibujo original (vale para las que siguen en su cara). Pura. */
export function contornosRepetidos(d: DatosRasgo, copias: readonly Copia[]): PuntoCara[][] {
  const enPieza = d.contorno.map((q) => puntoDeCara(d.rasgo.plano, q, 0));
  return copias.map((c) =>
    enPieza.map((q) => {
      const [g, m] = [c.giro, c.mover];
      const x = [0, 1, 2].map((f) => g[3 * f]! * q[0] + g[3 * f + 1]! * q[1] + g[3 * f + 2]! * q[2] + m[f]!) as Vec3;
      return puntoEnCara(d.rasgo.plano, x).uv;
    }),
  );
}

/** Caben si ninguna toca a otra y ninguna copia de una fila se sale de la cara. Pura. */
export function cabenRasgos(d: DatosRasgo): Caben {
  return (e) => {
    const cs = contornosRepetidos(d, todasLasCopias(e));
    // La original ya puede asomarse fuera de su cara: solo cuentan las copias.
    if (e.tipo === 'fila' && d.cara.length && cs.slice(1).some((c) => c.some((q) => !dentroDeVueltas(d.cara, q, 1)))) return false;
    // Repartidas parejo, si la original no toca a ninguna, ninguna toca a otra.
    return cs.slice(1).every((c) => !seTocan(cs[0]!, c));
  };
}

/** Empieza a repetir un dibujo, en círculo con 6 (o las que quepan), o en fila si está en el centro. Pura. */
export function empezarRepetirRasgo(p: PiezaColocada, id: string): { ok: true; estado: EstadoRepetir; datos: DatosRasgo } | { ok: false; motivo: string } {
  const rasgo = dibujosDe(p).find((r) => r.id === id);
  if (!rasgo || !p.malla) return { ok: false, motivo: 'Primero húndelo o levántalo: se repite un dibujo que ya cambió la pieza.' };
  const vueltas = contornosDeRasgo(rasgo);
  // El de afuera es el más ancho: en una letra puede venir antes el agujero de en medio.
  const anchoDe = (c: readonly PuntoCara[]) => Math.max(...c.map((q) => q[0])) - Math.min(...c.map((q) => q[0]));
  const contorno = vueltas.reduce((a, b) => (anchoDe(b) > anchoDe(a) ? b : a));
  // La que rodea al dibujo entero: en el centro de una A o una O hay una isla suelta de esa misma cara, y ahí no cabría ninguna copia.
  const rodea = carasPlanas(p.malla).find((c) => mismoPlano(c.plano, rasgo.plano) && contorno.every((q) => dentroDeVueltas(contornoEnPlano(c, rasgo.plano).slice(0, 1), q, 1)));
  const suya = rodea ?? caraDePlano(p.malla, rasgo.plano, rasgo.centroMm);
  const cara = suya ? contornoEnPlano(suya, rasgo.plano) : [];
  const datos: DatosRasgo = { rasgo, contorno, cara: cara.length ? [cara[0]!] : [] };
  const xs = contorno.map((q) => q[0]);
  const ys = contorno.map((q) => q[1]);
  const ancho = Math.max(...xs) - Math.min(...xs);
  const alto = Math.max(...ys) - Math.min(...ys);
  const { ejeU, normal } = rasgo.plano;
  const v = cruz(normal, ejeU);
  const menos = (q: Vec3) => q.map((x) => -x || 0) as Vec3;
  const direcciones: Vec3[] = [[...ejeU] as Vec3, v, menos(ejeU), menos(v)];
  const centroMm = centroDelGiro(p, rasgo) ?? (suya ? puntoDeCara(suya.plano, [0, 0], 0) : rasgo.plano.origenMm);
  // La fila va hacia donde hay más sitio.
  const caja = datos.cara[0] ?? [];
  const [cx, cy] = [(Math.max(...xs) + Math.min(...xs)) / 2, (Math.max(...ys) + Math.min(...ys)) / 2];
  const sitio = caja.length ? [Math.max(...caja.map((q) => q[0])) - cx, Math.max(...caja.map((q) => q[1])) - cy, cx - Math.min(...caja.map((q) => q[0])), cy - Math.min(...caja.map((q) => q[1]))] : [1, 0, 0, 0];
  const direccion = sitio.indexOf(Math.max(...sitio));
  const lado = direccion % 2 ? alto : ancho;
  const libre = sitio[direccion]! - lado / 2;
  const pasoMm = Math.max(Math.ceil(lado + AIRE_ENTRE_COPIAS_MM + 1), Math.min(Math.round(lado * 1.5), Math.floor(libre / (COPIAS_INICIALES - 1))));
  const base: EstadoRepetir = { tipo: 'circulo', cantidad: COPIAS_INICIALES, grados: 360, pasoMm, centroMm, ejes: [[...normal] as Vec3], eje: 0, direcciones, direccion, saltadas: [] };
  const caben = cabenRasgos(datos);
  for (const tipo of ['circulo', 'fila'] as const) {
    const cantidad = cuantasCaben({ ...base, tipo }, caben, COPIAS_INICIALES);
    if (cantidad >= 2) return { ok: true, datos, estado: { ...base, tipo, cantidad } };
  }
  // Con menos sitio a un lado que su propio ancho, moverlo no lo arregla.
  const alBorde = caja.length > 0 && Math.min(sitio[0]! - ancho / 2, sitio[1]! - alto / 2, sitio[2]! - ancho / 2, sitio[3]! - alto / 2) < Math.min(ancho, alto) / 2;
  return { ok: false, motivo: `No cabe ninguna copia en esa cara: ${alBorde ? 'haz más chico el dibujo' : 'haz más chico el dibujo o llévalo hacia un borde'}.` };
}

/** La pieza con el dibujo repetido en cada copia que no se salta. `probar`: para verla o saber si sale, sin su choque ni qué copia lo impide. Pura. */
export function piezaConRasgoRepetido(p: PiezaColocada, def: DefinicionPieza | undefined, id: string, e: EstadoRepetir, probar = false): ResultadoPiezaOperada {
  const copias = copiasPuestas(e);
  if (copias.length < 2) return { ok: false, motivo: 'Todas las copias están saltadas: devuelve al menos una.' };
  const r = repetirRasgo(dibujosDe(p), id, copias);
  if (!r.ok) return { ok: false, motivo: `${r.motivo[0]!.toUpperCase()}${r.motivo.slice(1)}.` };
  const q = piezaConDibujos(p, def, r.lista, { probar });
  if (!q.ok) return { ok: false, motivo: `${q.motivo[0]!.toUpperCase()}${q.motivo.slice(1)}.` };
  return { ok: true, pieza: q.pieza, pasoAMalla: false, avisos: [] };
}

/** «Repetir 6 en círculo», «Repetir 5 en fila»: el nombre del paso, con las que quedaron puestas. Pura. */
export const nombrePasoRepetir = (e: Pick<EstadoRepetir, 'tipo'>, puestas: number) => `Repetir ${puestas} en ${e.tipo === 'circulo' ? 'círculo' : 'fila'}`;
