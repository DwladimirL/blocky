// Taller de motores (F21) · «Manejar»: lo que hay a la orilla de la pista y hace sentir la velocidad al pasar (near-field optic flow): postes con reflejante en las rectas, letreros de 150, 100 y 50 m
// antes de cada frenada, flechas por fuera de las curvas y arcos bajos. Aquí solo se dice dónde va cada cosa; quien dibuja la pinta y quien suena la oye pasar. Puro.
import type { Pista } from './pista';

const G = 9.81;
/** El carro de referencia para saber dónde se frena: lo que agarra de lado, lo que frena y lo que empuja, en g, y su tope. */
const REFERENCIA = { lado: 0.95, frena: 0.95, empuja: 0.45, topeMs: 72 } as const;
/** Una frenada de las que merecen letreros: lo que hay que quitarle, en m/s. */
const FRENADA_MS = 13;
/** Cada cuántos metros va un poste en la recta y una flecha en la curva; y desde qué curva, en 1/m, cada cosa. Los postes van el doble de seguidos que en una carretera: en una pantalla la velocidad se siente menos
 * que en la calle, y lo que la cuenta son las cosas que pasan pegadas por segundo (edge rate). */
export const CADA_M = { poste: 12, flecha: 11 } as const;
const RECTA = 0.0022;
const CERRADA = 0.0082;

/** Lo que llevaría por ahí una persona, contra el buen piloto de referencia: en la frenada, y dentro de la curva para el letrero. */
const PERSONA = { frena: 0.86, curva: 0.86 } as const;
/** Las franjas antes de una curva: cada cuántos segundos se cruza una a buen paso, desde cuántos metros antes de frenar y cuántos antes de lo más cerrado terminan, y lo menos que se separan. */
const FRANJA = { cadaS: 0.24, antesM: 45, hastaM: 8, minimoM: 3.2 } as const;

export type ClaseOrilla = 'poste' | 'letrero' | 'flecha' | 'arco' | 'consejo';
export interface EnLaOrilla {
  clase: ClaseOrilla;
  /** Metros por la pista y a la izquierda del eje; un arco va de lado a lado, en 0. */
  sM: number;
  xM: number;
  /** Lo que dice un letrero, en metros a la curva; en uno de velocidad aconsejada, esa velocidad en m/s; en una flecha, hacia dónde dobla: 1 a la izquierda. */
  dice: number;
}
export interface Frenada {
  /** Donde se empieza a frenar, donde empieza la curva y donde ya se dejó de frenar. */
  desdeM: number;
  curvaM: number;
  finM: number;
  /** Lo que se le quita, en m/s, y hacia dónde dobla. */
  quitaMs: number;
  dobla: 1 | -1;
  /** Con lo que entra a la curva el buen piloto, en m/s. */
  quedaMs: number;
}
/** Una franja de lado a lado antes de una curva, y lo que se debe llevar al cruzarla, en m/s. */
export interface Franja {
  sM: number;
  debeMs: number;
}

/** Lo rápido que pasaría un buen piloto por cada metro de la vuelta, en m/s. Sin `empuja`, lo más que se puede llevar ahí y todavía frenar a tiempo, venga de donde venga. */
export function ritmo(pista: Pista, empuja = true): Float64Array {
  const n = Math.round(pista.largoM);
  const v = Float64Array.from({ length: n }, (_, s) => Math.min(REFERENCIA.topeMs, Math.sqrt((REFERENCIA.lado * G) / Math.max(1e-4, Math.abs(pista.punto(s).curva)))));
  // Dos vueltas en cada sentido: lo del final le llega al principio.
  for (let i = 2 * n; i > 0; i--) {
    const [a, b] = [(i - 1) % n, i % n];
    v[a] = Math.min(v[a]!, Math.sqrt(v[b]! ** 2 + 2 * REFERENCIA.frena * G));
  }
  for (let i = 1; empuja && i <= 2 * n; i++) {
    const [a, b] = [(i - 1) % n, i % n];
    v[b] = Math.min(v[b]!, Math.sqrt(v[a]! ** 2 + 2 * REFERENCIA.empuja * G * (1 - (v[a]! / 90) ** 2)));
  }
  return v;
}

/** Las frenadas de verdad, en orden. */
export function frenadas(pista: Pista, v = ritmo(pista)): Frenada[] {
  const n = v.length;
  const en = (s: number) => v[((s % n) + n) % n]!;
  const baja = (s: number) => en(s + 1) < en(s) - 0.02;
  const l: Frenada[] = [];
  // Empieza fuera de una frenada, para no partir la que cruza la raya.
  let s0 = 0;
  while (baja(s0)) s0++;
  for (let s = s0; s < s0 + n; s++) {
    if (!baja(s)) continue;
    const desde = s;
    while (baja(s)) s++;
    const quitaMs = en(desde) - en(s);
    if (quitaMs < FRENADA_MS) continue;
    // La curva empieza donde el volante ya se nota.
    let c = desde;
    while (c < s && Math.abs(pista.punto(c).curva) < 0.004) c++;
    l.push({ desdeM: desde % n, curvaM: c % n, finM: s % n, quitaMs, dobla: pista.punto(s).curva > 0 ? 1 : -1, quedaMs: en(s) });
  }
  return l;
}

/** Lo que se frena en cada metro de la vuelta, de 0 a 1: de ahí salen las marcas de goma, que crecen hacia la curva. */
export function marcas(pista: Pista, l = frenadas(pista)): Float32Array {
  const n = Math.round(pista.largoM);
  const m = new Float32Array(n);
  for (const f of l) {
    const largo = (((f.curvaM - f.desdeM) % n) + n) % n + 22;
    for (let d = 0; d < largo; d++) {
      const k = (f.desdeM + d) % n;
      m[k] = Math.max(m[k]!, Math.min(1, f.quitaMs / 26) * Math.min(1, d / (0.75 * largo)) * Math.min(1, (largo - d) / 16));
    }
  }
  return m;
}

/**
 * Franjas pintadas antes de cada frenada, cada vez más juntas (optical speed bars): a buen paso se cruzan parejas, y si se amontonan es que vienes rápido. En la calle bajan la velocidad sin que nadie lea nada.
 */
export function franjas(pista: Pista, v = ritmo(pista, false), l = frenadas(pista)): Franja[] {
  const n = v.length;
  const r: Franja[] = [];
  for (const f of l) {
    const largo = largoFranjas(f, n);
    for (let d: number = FRANJA.hastaM; d <= largo; ) {
      const sM = (((f.finM - d) % n) + n) % n;
      const debeMs = PERSONA.frena * v[Math.floor(sM)]!;
      r.push({ sM, debeMs });
      d += Math.max(FRANJA.minimoM, debeMs * FRANJA.cadaS);
    }
  }
  return r.sort((a, b) => a.sM - b.sM);
}
const largoFranjas = (f: Frenada, n: number): number => ((((f.finM - f.desdeM) % n) + n) % n) + FRANJA.antesM;

const HECHAS = new WeakMap<Pista, readonly EnLaOrilla[]>();
/** Todo lo que va en la orilla, en el orden en que se pasa. Se arma una vez por pista: la usan quien dibuja y quien suena. */
export function orilla(pista: Pista): readonly EnLaOrilla[] {
  let l = HECHAS.get(pista);
  if (!l) HECHAS.set(pista, (l = arma(pista)));
  return l;
}
function arma(pista: Pista): EnLaOrilla[] {
  const n = Math.round(pista.largoM);
  const l: EnLaOrilla[] = [];
  const abierto = (s: number) => !['tunel', 'puente'].includes(pista.en(((s % n) + n) % n).lugar);
  const curva = (s: number) => pista.punto(s).curva;
  const zonas = frenadas(pista);
  const letrero = (s: number) => l.some((x) => (x.clase === 'letrero' || x.clase === 'consejo') && Math.abs(x.sM - s) < 9);
  for (const f of zonas)
    for (const dice of [150, 100, 50]) {
      const s = (((f.curvaM - dice) % n) + n) % n;
      // Por fuera de la curva, que es hacia donde va la vista al frenar; y nunca encima de otra curva.
      if (abierto(s) && Math.abs(curva(s)) < CERRADA) l.push({ clase: 'letrero', sM: s, xM: -f.dobla * (pista.paredM(s) + 0.55), dice });
    }
  // La velocidad aconsejada, donde empiezan las franjas: se lee antes de tener que frenar.
  for (const f of zonas)
    for (let d = largoFranjas(f, n) + 14; d < largoFranjas(f, n) + 90; d += 12) {
      const s = (((f.finM - d) % n) + n) % n;
      if (!abierto(s) || Math.abs(curva(s)) > CERRADA || letrero(s)) continue;
      l.push({ clase: 'consejo', sM: s, xM: -f.dobla * (pista.paredM(s) + 0.6), dice: PERSONA.curva * f.quedaMs });
      break;
    }
  for (let s = 0; s + CADA_M.poste / 2 < n; s += CADA_M.poste) {
    if (!abierto(s) || Math.abs(curva(s)) > RECTA || letrero(s)) continue;
    for (const q of [1, -1]) l.push({ clase: 'poste', sM: s, xM: q * (pista.paredM(s) + 0.16), dice: 0 });
  }
  for (let s = 0; s < n; s += CADA_M.flecha) {
    const c = curva(s);
    if (abierto(s) && Math.abs(c) > CERRADA && !letrero(s)) l.push({ clase: 'flecha', sM: s, xM: -Math.sign(c) * (pista.paredM(s) + 0.5), dice: Math.sign(c) });
  }
  // Un arco bajo a la mitad de las rectas más largas, lejos de la raya de salida, del puente y del túnel.
  const rectas: [number, number][] = [];
  for (let s = 0; s < n; s++) {
    if (Math.abs(curva(s)) > RECTA || !abierto(s)) continue;
    const a = s;
    while (s < n && Math.abs(curva(s)) <= RECTA && abierto(s)) s++;
    rectas.push([a, s]);
  }
  rectas.sort((a, b) => b[1] - b[0] - (a[1] - a[0]));
  for (const [a, b] of rectas.slice(0, 4)) {
    const s = Math.round(a + 0.55 * (b - a));
    if (s > 220 && n - s > 120) l.push({ clase: 'arco', sM: s, xM: 0, dice: 0 });
  }
  return l.sort((a, b) => a.sM - b.sM);
}
