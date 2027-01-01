// Nodo `dibujo-caras` (F16 · BL-T16-RITMO): la vista previa que no sale del molde se calcula en un Web Worker, fuera del cuadro. Rehacer la pieza cuesta 3 a 40 ms
// (el CSG, cuando el dibujo toca el borde de su cara): el cuadro solo pide, recoge y pone el resultado. Va un cálculo a la vez y sin cola: mientras uno corre, lo
// que se mueva el dedo se pide junto al terminar. Lo que queda en la pieza al soltar no pasa por aquí. Sin DOM: el worker lo crea `src/arranque/dibujo.ts`.
import type { MallaPieza } from '../../contratos/malla';
import type { PasoPieza } from '../../contratos/pasos';
import type { Rasgo } from '../../contratos/rasgos';
import type { MallaDibujada } from '../../render/malla-dibujada';
import { CachePasos, rehacerPasos } from '../../catalogo/malla/pasos';
import { moldeDeHondo, rehacerRasgos, type MoldeHondo } from '../../catalogo/malla/rasgos';

export interface PedidoPrevia {
  /** La forma de la que parten los dibujos. */
  base: MallaPieza;
  /** La pieza sin el dibujo que se jala, para armar el molde de su hondo; null si no se cambia el hondo. */
  sin: MallaPieza | null;
  lista: Rasgo[];
  /** El dibujo que se jala. */
  id: string;
  /** F23: los pasos de la pieza como quedarían, si tiene más que dibujos. Entonces la rehacen ellos, y no hay molde. */
  pasos?: PasoPieza[];
}

/** La del worker: lo de antes del dibujo que se jala no se rehace en cada cuadro. */
const cache = new CachePasos();

export type RespuestaPrevia =
  | { ok: true; malla: MallaPieza; volumenMm3: number; triangulos: number; /** El dibujo que se jala se sale de su cara. */ seSale: boolean; molde: MoldeHondo | null; /** La malla lista para la escena: armarla cuesta más que un cuadro. */ dibujada: MallaDibujada | null }
  /** Ahí no cabe: se ve la pieza de antes, con el contorno. */
  | { ok: false };

/** La misma malla que queda al soltar (`aplicarRasgos` llama a lo mismo), y su molde. Pura. */
export function calcularPrevia({ base, sin, lista, id, pasos }: PedidoPrevia): RespuestaPrevia {
  if (pasos) {
    const r = rehacerPasos(base, pasos, { cache });
    return r.ok ? { ok: true, malla: r.malla, volumenMm3: r.volumenMm3, triangulos: r.triangulos, seSale: false, molde: null, dibujada: null } : { ok: false };
  }
  const r = rehacerRasgos(base, lista);
  if (!r.ok) return { ok: false };
  return { ok: true, malla: r.malla, volumenMm3: r.volumenMm3, triangulos: r.triangulos, seSale: r.porCsg.includes(id), molde: sin && moldeDeHondo(r.malla, sin, lista, id), dibujada: null };
}

/** Lo que va al worker: las mallas de un gesto viajan una sola vez, con su primer pedido. */
export interface MensajePrevia {
  n: number;
  mallas?: Pick<PedidoPrevia, 'base' | 'sin'>;
  lista: Rasgo[];
  id: string;
  pasos?: PasoPieza[];
}
/** Lo que vuelve: primero «listo», al cargar; después, una respuesta por pedido. */
export type AvisoPrevia = { listo: true } | { n: number; r: RespuestaPrevia };

/** El lado del worker: atiende un mensaje, recordando las mallas del último gesto. `dibujar` arma lo que la escena necesita (este archivo no usa three). */
export function atenderPrevia(dibujar?: (malla: MallaPieza, molde: MoldeHondo | null) => MallaDibujada): (m: MensajePrevia) => AvisoPrevia {
  let mallas: MensajePrevia['mallas'];
  return ({ n, mallas: nuevas, lista, id, pasos }) => {
    mallas = nuevas ?? mallas;
    let r: RespuestaPrevia = { ok: false };
    try {
      if (mallas) r = calcularPrevia({ ...mallas, lista, id, ...(pasos ? { pasos } : {}) });
      if (r.ok && dibujar) r = { ...r, dibujada: dibujar(r.malla, r.molde) };
    } catch {
      // Un dibujo que hace fallar el cálculo cuenta como uno que no cabe: al soltar, el camino de siempre dice por qué.
    }
    return { n, r };
  };
}

/** Lo que se usa de un `Worker`. */
export interface Obrero {
  postMessage(m: MensajePrevia): void;
  terminate(): void;
  onmessage: ((e: { data: AvisoPrevia }) => void) | null;
  onerror: ((e: never) => void) | null;
  onmessageerror: ((e: never) => void) | null;
}

/** Un cálculo que no vuelve en este rato se da por perdido. */
export const ESPERA_MAX_MS = 3000;

/** Un resultado, con la marca del pedido; `r` null si el worker se cayó. */
export interface LlegadaPrevia<T> {
  de: T;
  r: RespuestaPrevia | null;
  /** Lo que costó recibirlo en el hilo de la pantalla. */
  ms: number;
}

const ahoraMs = () => performance.now();

export class CalculoPrevia<T> {
  private obrero: Obrero | null = null;
  private listo = false;
  private n = 0;
  private enCurso: { n: number; de: T; desdeMs: number } | null = null;
  private llegada: LlegadaPrevia<T> | null = null;
  private enviadas: Pick<PedidoPrevia, 'base' | 'sin'> | null = null;

  constructor(
    private readonly crear: () => Obrero,
    private readonly reloj: () => number = ahoraMs,
  ) {}

  /** Arranca el worker si no hay uno: al abrir «Dibujar», y al empezar un gesto por si el anterior se cayó. */
  preparar(): void {
    if (this.obrero) return;
    try {
      const o = this.crear();
      this.obrero = o;
      o.onmessage = (e) => o === this.obrero && this.recibir(e);
      o.onerror = o.onmessageerror = () => o === this.obrero && this.caer();
    } catch {
      this.caer();
    }
  }

  /** ¿Hay un worker que responde? Mientras carga, o si se cayó, no: se ve solo el contorno. */
  get disponible(): boolean {
    return this.listo;
  }
  get ocupado(): boolean {
    return this.enCurso !== null || this.llegada !== null;
  }

  /** Pide una malla. false si no se puede ahora. */
  pedir(p: PedidoPrevia, de: T): boolean {
    if (!this.obrero || !this.listo || this.ocupado) return false;
    const nuevas = this.enviadas?.base !== p.base || this.enviadas.sin !== p.sin;
    const n = ++this.n;
    this.enCurso = { n, de, desdeMs: this.reloj() };
    try {
      this.obrero.postMessage({ n, ...(nuevas ? { mallas: { base: p.base, sin: p.sin } } : {}), lista: p.lista, id: p.id, ...(p.pasos ? { pasos: p.pasos } : {}) });
    } catch {
      this.caer();
      return false;
    }
    this.enviadas = { base: p.base, sin: p.sin };
    return true;
  }

  /** El resultado que haya llegado, una sola vez. Se pregunta en cada cuadro: también es donde se nota que uno no va a volver. */
  tomar(): LlegadaPrevia<T> | null {
    if (this.enCurso && this.reloj() - this.enCurso.desdeMs > ESPERA_MAX_MS) this.caer();
    const l = this.llegada;
    this.llegada = null;
    return l;
  }

  private recibir(e: { data: AvisoPrevia }): void {
    // Leer `data` es lo que arma la malla en este hilo.
    const t0 = this.reloj();
    const m = e.data;
    if ('listo' in m) return void (this.listo = true);
    if (this.enCurso?.n !== m.n) return;
    this.llegada = { de: this.enCurso.de, r: m.r, ms: this.reloj() - t0 };
    this.enCurso = null;
  }

  private caer(): void {
    this.obrero?.terminate();
    this.obrero = null;
    this.listo = false;
    this.enviadas = null;
    if (this.enCurso) this.llegada = { de: this.enCurso.de, r: null, ms: 0 };
    this.enCurso = null;
  }
}
