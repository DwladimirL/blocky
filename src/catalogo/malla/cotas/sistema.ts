// Nodo `cotas-dibujo` (D-200, F23 · BL-T23-COTAS-LOGICA): de las formas de una cara a una lista de números (incógnitas), y dónde queda cada parte según ellos.
// Todas en mm y del mismo peso: medio ancho cuenta como un corrimiento, y un giro, como lo que corre el borde. Así «moverse lo menos posible» quiere decir lo
// mismo para todo: al jalar un lado de un rectángulo, el de enfrente se queda en su sitio. Puro.
import type { PlanoCara, PuntoCara } from '../../../contratos/rasgos';
import { hayParte } from '../../../contratos/rasgos';
import { ejeVDe, medidasDeForma, puntoEnCara } from '../rasgos/formas';
import type { Cota, DibujoConCotas, ParteDibujo } from './tipos';

/** La cara donde están los dibujos, como la da `caraTocada`: su plano y su contorno (el de afuera, primero). */
export interface CaraConContorno {
  plano: PlanoCara;
  contornoMm: readonly (readonly PuntoCara[])[];
}

/** Los dibujos de una pieza (los de otros planos no estorban). `cara`: la de las cotas que se tocan, tal como está antes de sus dibujos; hace falta solo si una la nombra. */
export interface Dibujo<R extends DibujoConCotas = DibujoConCotas> {
  rasgos: readonly R[];
  cara?: CaraConContorno;
}

export type ClaseIncognita = 'lugar' | 'giro' | 'tamano' | 'punto';

/** Un giro y un corrimiento en el plano. */
interface Marco {
  o: PuntoCara;
  /** Radianes. */
  giro: number;
}

export interface FormaSuelta {
  rasgo: DibujoConCotas;
  /** Del plano del rasgo al del sistema. */
  marco: Marco;
  /** Dónde empiezan sus incógnitas: lugar u y v, giro y después sus medidas. */
  desde: number;
  hasta: number;
  /** Lo que multiplica el giro en radianes para que cuente en mm. */
  brazo: number;
  caja: boolean;
  /** Los puntos de un contorno a mano o de una línea; null en las demás. */
  trazo: readonly PuntoCara[] | null;
  /** De esos, dónde está la incógnita de cada uno que se nombra; los demás van con el conjunto. */
  puntos: Map<number, number>;
}

const redondo = (x: number, k: number) => Math.round(x * k) / k || 0;
const girar = ([x, y]: readonly [number, number], g: number): PuntoCara => {
  if (g === 0) return [x, y];
  const [c, s] = [Math.cos(g), Math.sin(g)];
  return [x * c - y * s, x * s + y * c];
};

function marcoDe(p: PlanoCara, en: PlanoCara): Marco {
  if (p === en) return { o: [0, 0], giro: 0 };
  const v = ejeVDe(en);
  const e = (a: readonly number[]) => p.ejeU.reduce((s, x, i) => s + x * a[i]!, 0);
  const g = Math.atan2(e(v), e(en.ejeU));
  const [u, w] = puntoEnCara(en, p.origenMm).uv;
  // Los planos guardan sus ejes con redondeo: por debajo de esto son el mismo.
  return { o: [Math.abs(u) < 1e-7 ? 0 : u, Math.abs(w) < 1e-7 ? 0 : w], giro: Math.abs(g) < 1e-9 ? 0 : g };
}

const extremos = (p: readonly PuntoCara[], i: 0 | 1) => Math.max(...p.map((q) => q[i])) - Math.min(...p.map((q) => q[i]));

/** Todas las partes que se pueden nombrar en un dibujo. Pura. */
export function partesDe(r: DibujoConCotas): ParteDibujo[] {
  const f = r.forma;
  const n = f.tipo === 'contorno' || f.tipo === 'trazo' ? f.puntosMm.length : 4;
  const out: ParteDibujo[] = [{ rasgo: r.id, parte: 'centro' }];
  for (const parte of ['esquina', 'lado', 'borde'] as const) for (let indice = 0; indice < n; indice++) if (hayParte(f, parte, indice)) out.push({ rasgo: r.id, parte, indice });
  return out;
}

export const partesDeCota = (c: Cota): ParteDibujo[] => [c.a, ...(c.b ? [c.b] : []), ...(c.c ? [c.c] : [])];

export class Sistema {
  readonly formas: FormaSuelta[] = [];
  readonly porId = new Map<string, FormaSuelta>();
  readonly clases: ClaseIncognita[] = [];
  readonly inicio: number[] = [];
  private readonly plano: PlanoCara | null;
  private readonly borde: PuntoCara[] = [];
  private readonly centroCara: PuntoCara = [0, 0];

  /** Qué lado o qué esquina de la cara nombra cada parte. */
  private readonly deCara = new Map<ParteDibujo, number>();
  /** Dónde estaba al poner la cota. */
  private readonly anclas = new Map<ParteDibujo, PuntoCara>();

  /** De un contorno a mano o una línea solo son incógnitas los puntos que nombran las cotas o `tomada` (la parte que tiene el dedo). */
  constructor(rasgos: readonly DibujoConCotas[], cara: CaraConContorno | undefined, cotas: readonly Cota[], tomada?: ParteDibujo) {
    this.plano = rasgos[0]?.plano ?? cara?.plano ?? null;
    if (cara && this.plano) {
      const m = marcoDe(cara.plano, this.plano);
      this.borde = (cara.contornoMm[0] ?? []).map((p) => this.pasar(p, m));
      // El centro de la cara es el de su caja: así lo entiende el resto del juego (`centroDeContorno`).
      const c = cara.contornoMm[0] ?? [];
      if (c.length) {
        const medio = (i: 0 | 1) => (Math.min(...c.map((p) => p[i])) + Math.max(...c.map((p) => p[i]))) / 2;
        this.centroCara = this.pasar([medio(0), medio(1)], m);
      }
    }
    const indices = new Map<string, Set<number>>();
    for (const p of [...cotas.flatMap(partesDeCota), ...(tomada ? [tomada] : [])]) {
      if (p.rasgo === undefined || (p.parte !== 'esquina' && p.parte !== 'lado')) continue;
      const s = indices.get(p.rasgo) ?? new Set<number>();
      indices.set(p.rasgo, s.add(p.indice ?? 0));
      if (p.parte === 'lado') s.add((p.indice ?? 0) + 1);
    }
    for (const r of rasgos) this.sumarForma(r, indices.get(r.id) ?? new Set());
    for (const c of cotas) for (const p of partesDeCota(c)) this.anclar(p, c.a.rasgo!);
  }

  private anclar(p: ParteDibujo, guarda: string): void {
    if (!p.enMm) return;
    const q = this.alSistema(this.porId.get(guarda)!, p.enMm);
    this.anclas.set(p, q);
    this.deCara.set(p, this.masCercana(p, q));
  }

  /** El lado (por su mitad) o la esquina de la cara más cerca de un punto. */
  private masCercana(p: ParteDibujo, q: PuntoCara): number {
    let mejor = 0;
    let menos = Infinity;
    this.borde.forEach((a, i) => {
      const b = p.parte === 'lado' ? this.borde[(i + 1) % this.borde.length]! : a;
      const d = Math.hypot((a[0] + b[0]) / 2 - q[0], (a[1] + b[1]) / 2 - q[1]);
      if (d < menos) (menos = d), (mejor = i);
    });
    return mejor;
  }

  private pasar(p: PuntoCara, m: Marco): PuntoCara {
    const [x, y] = girar(p, m.giro);
    return [x + m.o[0], y + m.o[1]];
  }

  private sumarForma(r: DibujoConCotas, nombrados: ReadonlySet<number>): void {
    const f = r.forma;
    const marco = marcoDe(r.plano, this.plano!);
    const c = this.pasar(r.centroMm, marco);
    const medidas: number[] = [];
    let caja = false;
    const trazo = f.tipo === 'contorno' || f.tipo === 'trazo' ? f.puntosMm : null;
    if (f.tipo === 'circulo') medidas.push(f.radioMm);
    else if (f.tipo === 'rectangulo') (caja = true), medidas.push(f.anchoMm / 2, f.altoMm / 2);
    else if (f.tipo === 'esquinaRedonda') (caja = true), medidas.push(f.anchoMm / 2, f.altoMm / 2, f.radioMm);
    else if (f.tipo === 'ranura') (caja = true), medidas.push(f.largoMm / 2, f.anchoMm / 2);
    const brazo = Math.max(10, ...medidas, ...(trazo ?? []).map((p) => Math.hypot(...p)));
    const desde = this.inicio.length;
    const giro = ((r.giroGrados * Math.PI) / 180 + marco.giro) * brazo;
    this.inicio.push(c[0], c[1], giro, ...medidas);
    this.clases.push('lugar', 'lugar', 'giro', ...medidas.map((): ClaseIncognita => 'tamano'));
    const puntos = new Map<number, number>();
    if (trazo)
      for (const i of [...new Set([...nombrados].map((k) => k % trazo.length))].sort((a, b) => a - b)) {
        puntos.set(i, this.inicio.length);
        // Lo que se corre ese punto respecto del conjunto.
        this.inicio.push(0, 0);
        this.clases.push('punto', 'punto');
      }
    const s: FormaSuelta = { rasgo: r, marco, desde, hasta: this.inicio.length, brazo, caja, trazo, puntos };
    this.formas.push(s);
    this.porId.set(r.id, s);
  }

  // — Dónde está cada parte —

  /** Un punto: el centro, una esquina o el centro de un arco. */
  lugar(p: ParteDibujo, x: readonly number[]): PuntoCara {
    const i = p.indice ?? 0;
    if (p.rasgo === undefined) return p.parte === 'centro' ? this.centroCara : this.borde[this.deCara.get(p)!]!;
    const s = this.porId.get(p.rasgo)!;
    const f = s.rasgo.forma;
    if (p.parte === 'centro' || f.tipo === 'circulo') return this.centro(s, x);
    if (s.trazo) return this.vertice(s, i, x);
    const m = s.desde + 3;
    const [w, h] = [x[m]!, x[m + 1]!];
    if (p.parte === 'esquina') return this.enCaja(s, x, i === 1 || i === 2 ? w : -w, i >= 2 ? h : -h);
    if (f.tipo === 'ranura') return this.enCaja(s, x, i === 1 ? w - h : h - w, 0);
    const r = x[m + 2]!;
    return this.enCaja(s, x, i === 1 || i === 2 ? w - r : r - w, i >= 2 ? h - r : r - h);
  }

  private centro(s: FormaSuelta, x: readonly number[]): PuntoCara {
    let [u, v] = [x[s.desde]!, x[s.desde + 1]!];
    // El centro de un contorno a mano va con sus puntos: si se corren todos, se corre con ellos.
    if (s.puntos.size) {
      const n = s.trazo!.length;
      for (const k of s.puntos.values()) (u += x[k]! / n), (v += x[k + 1]! / n);
    }
    return [u, v];
  }

  private enCaja(s: FormaSuelta, x: readonly number[], a: number, b: number): PuntoCara {
    const g = x[s.desde + 2]! / s.brazo;
    const [c, n] = [Math.cos(g), Math.sin(g)];
    return [x[s.desde]! + a * c - b * n, x[s.desde + 1]! + a * n + b * c];
  }

  private vertice(s: FormaSuelta, i: number, x: readonly number[]): PuntoCara {
    const p = s.trazo!;
    const j = i % p.length;
    const q = this.enCaja(s, x, p[j]![0], p[j]![1]);
    const k = s.puntos.get(j);
    return k === undefined ? q : [q[0] + x[k]!, q[1] + x[k + 1]!];
  }

  /** Las dos puntas de un lado, en el orden del contorno. */
  lado(p: ParteDibujo, x: readonly number[]): [PuntoCara, PuntoCara] {
    const i = p.rasgo === undefined ? this.deCara.get(p)! : (p.indice ?? 0);
    if (p.rasgo === undefined) return [this.borde[i]!, this.borde[(i + 1) % this.borde.length]!];
    const s = this.porId.get(p.rasgo)!;
    if (s.trazo) return [this.vertice(s, i, x), this.vertice(s, i + 1, x)];
    // El redondeado y la ranura: los lados de su caja, sin descontar las esquinas.
    const [w, h] = [x[s.desde + 3]!, x[s.desde + 4]!];
    const e = (k: number) => this.enCaja(s, x, k === 1 || k === 2 ? w : -w, k >= 2 ? h : -h);
    return [e(i), e((i + 1) % 4)];
  }

  /** El mismo, pero uno de la cara donde estaba al poner la cota: si la cara se achicó y pasó por encima de la forma, sigue contando de qué lado estaba. */
  ladoAlPoner(p: ParteDibujo, x: readonly number[]): [PuntoCara, PuntoCara] {
    const [a, b] = this.lado(p, x);
    const q = this.anclas.get(p);
    if (!q) return [a, b];
    const d: PuntoCara = [q[0] - (a[0] + b[0]) / 2, q[1] - (a[1] + b[1]) / 2];
    return [[a[0] + d[0], a[1] + d[1]], [b[0] + d[0], b[1] + d[1]]];
  }

  /** Lo que mide un lado. */
  largo(p: ParteDibujo, x: readonly number[]): number {
    const [a, b] = this.lado(p, x);
    return Math.hypot(b[0] - a[0], b[1] - a[1]);
  }

  /** El radio de un arco. */
  radio(p: ParteDibujo, x: readonly number[]): number {
    return x[this.incognitaDeRadio(p)]!;
  }

  incognitaDeRadio(p: ParteDibujo): number {
    const s = this.porId.get(p.rasgo!)!;
    const t = s.rasgo.forma.tipo;
    return s.desde + (t === 'circulo' ? 3 : t === 'ranura' ? 4 : 5);
  }

  /** Un punto del plano de un dibujo, en el del sistema. */
  alSistema(s: FormaSuelta, p: PuntoCara): PuntoCara {
    return this.pasar(p, s.marco);
  }

  /** Hacia dónde apunta un eje del plano donde se hizo ese dibujo. */
  eje(p: ParteDibujo, cual: 'u' | 'v'): PuntoCara {
    return girar(cual === 'u' ? [1, 0] : [0, 1], this.porId.get(p.rasgo!)!.marco.giro);
  }

  /** Dónde está hoy una parte de la cara, en el plano del dibujo que guarda la cota. */
  enPlanoDe(p: ParteDibujo, guarda: string): PuntoCara {
    const { o, giro } = this.porId.get(guarda)!.marco;
    const r = p.parte === 'lado' ? this.lado(p, this.inicio) : [this.lugar(p, this.inicio)];
    const q: PuntoCara = [r.reduce((a, b) => a + b[0], 0) / r.length, r.reduce((a, b) => a + b[1], 0) / r.length];
    const [u, v] = girar([q[0] - o[0], q[1] - o[1]], -giro);
    return [redondo(u, 1e5), redondo(v, 1e5)];
  }

  /** Lo que mide una forma en su lado más largo. */
  tamano(s: FormaSuelta, x: readonly number[] = this.inicio): number {
    const f = s.rasgo.forma;
    if (s.trazo) return Math.max(extremos(s.trazo, 0), extremos(s.trazo, 1));
    if (f.tipo === 'sello') return Math.max(...Object.values(medidasDeForma(f)));
    return 2 * Math.max(...x.slice(s.desde + 3, s.hasta));
  }

  /** Los puntos que dicen dónde está una forma (que no sea un círculo) y de qué tamaño es: para saber cuánto se movió. */
  private testigos(s: FormaSuelta, x: readonly number[]): PuntoCara[] {
    const f = s.rasgo.forma;
    if (s.trazo) return s.trazo.map((_, i) => this.vertice(s, i, x));
    const out = [this.centro(s, x)];
    if (f.tipo === 'sello') return out;
    const m = s.desde + 3;
    const [w, h] = [x[m]!, x[m + 1]!];
    for (const [a, b] of [[-w, -h], [w, -h], [w, h], [-w, h]] as const) out.push(this.enCaja(s, x, a, b));
    return out;
  }

  /** Lo más que se corrió un punto de cualquier forma entre dos estados. */
  corrio(a: readonly number[], b: readonly number[]): number {
    let max = 0;
    for (const s of this.formas) {
      if (!this.cambio(s, a, b, 0)) continue;
      if (s.rasgo.forma.tipo === 'circulo') {
        // El punto de su borde que más se corre: lo que se movió más lo que creció.
        const k = s.desde;
        max = Math.max(max, Math.hypot(a[k]! - b[k]!, a[k + 1]! - b[k + 1]!) + Math.abs(a[k + 3]! - b[k + 3]!));
        continue;
      }
      const [p, q] = [this.testigos(s, a), this.testigos(s, b)];
      p.forEach((c, i) => (max = Math.max(max, Math.hypot(c[0] - q[i]![0], c[1] - q[i]![1]))));
    }
    return max;
  }

  private cambio(s: FormaSuelta, a: readonly number[], b: readonly number[], holgura: number): boolean {
    for (let k = s.desde; k < s.hasta; k++) if (Math.abs(a[k]! - b[k]!) > holgura) return true;
    return false;
  }

  /** La forma que dicen las incógnitas. La que no cambió sale tal cual, la misma. */
  rasgo<R extends DibujoConCotas>(original: R, x: readonly number[]): R {
    const s = this.porId.get(original.id)!;
    if (!this.cambio(s, this.inicio, x, 1e-7)) return original;
    const mm = (n: number) => redondo(n, 1e5);
    const m = s.desde + 3;
    const cambia = (k: number) => Math.abs(x[k]! - this.inicio[k]!) > 1e-7;
    const f = original.forma;
    const c = this.centro(s, x);
    const giroCambia = cambia(s.desde + 2);
    const giro = x[s.desde + 2]! / s.brazo;
    const movido = Math.hypot(...([0, 1].map((i) => c[i]! - this.centro(s, this.inicio)[i]!) as [number, number])) > 1e-7;
    const local = girar([c[0] - s.marco.o[0], c[1] - s.marco.o[1]], -s.marco.giro);
    let grados = original.giroGrados;
    if (giroCambia) {
      grados = redondo(((giro - s.marco.giro) * 180) / Math.PI, 1e7);
      grados -= 360 * Math.round(grados / 360);
    }
    let forma = f;
    const doble = (k: number, antes: number) => (cambia(k) ? mm(2 * x[k]!) : antes);
    if (f.tipo === 'circulo' && cambia(m)) forma = { ...f, radioMm: mm(x[m]!) };
    else if (f.tipo === 'rectangulo') forma = { ...f, anchoMm: doble(m, f.anchoMm), altoMm: doble(m + 1, f.altoMm) };
    else if (f.tipo === 'esquinaRedonda') {
      const [anchoMm, altoMm] = [doble(m, f.anchoMm), doble(m + 1, f.altoMm)];
      forma = { ...f, anchoMm, altoMm, radioMm: Math.min(cambia(m + 2) ? mm(x[m + 2]!) : f.radioMm, Math.min(anchoMm, altoMm) / 2) };
    } else if (f.tipo === 'ranura') forma = { ...f, largoMm: doble(m, f.largoMm), anchoMm: doble(m + 1, f.anchoMm) };
    else if ((f.tipo === 'contorno' || f.tipo === 'trazo') && [...s.puntos.values()].some((k) => cambia(k) || cambia(k + 1)))
      forma = {
        ...f,
        puntosMm: f.puntosMm.map((_, i): PuntoCara => {
          const p = this.vertice(s, i, x);
          const [a, b] = girar([p[0] - c[0], p[1] - c[1]], -giro);
          return [mm(a), mm(b)];
        }),
      };
    return { ...original, centroMm: movido ? [mm(local[0]), mm(local[1])] : original.centroMm, giroGrados: grados, forma };
  }
}
