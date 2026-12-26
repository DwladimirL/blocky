// Taller de motores (F21) · el calor del escape: el gas entra ardiendo por la culata, calienta el tubo y llega cada vez más frío a la punta. Cada tubo es una fila de
// pedazos de metal que toman calor del gas, se lo pasan al vecino (conducción) y lo sueltan al aire (convección y radiación). Puro.
// El tiempo va unas cinco veces más rápido que en un carro de verdad, para verlo pasar; las temperaturas son las usuales de un escape de acero, no las de un motor medido.

export const AMBIENTE_C = 25;
export const NODOS_TUBO = 10;
export const NODOS_COLA = 16;
/** Desde aquí el acero empieza a verse encendido a oscuras (punto de Draper, 525 °C). */
export const ENCIENDE_C = 525;

/** Metal de un tubo, de la culata a la punta. `max` recuerda lo más caliente que estuvo: el color que deja el óxido no se va al enfriarse. */
export interface Tubo {
  t: Float32Array;
  max: Float32Array;
}
const tubo = (n: number): Tubo => ({ t: new Float32Array(n).fill(AMBIENTE_C), max: new Float32Array(n).fill(AMBIENTE_C) });

export interface EntradaCalor {
  encendido: boolean;
  /** Vueltas sobre el corte. */
  giro: number;
  carga: number;
  /** Cilindros sin chispa, de 0 a 1: su gasolina se quema en el tubo. */
  corte: number;
  /** Gasolina que arde en el escape al soltar, de 0 a 1. */
  petardeo: number;
  nitroso: number;
  diesel: boolean;
  /** λ de la mezcla: rica sale más fría. */
  mezcla: number;
}

/** Temperatura del gas al salir de la culata, en °C: unos 400 en ralentí y 900 a fondo. */
export function gasC(e: EntradaCalor): number {
  if (!e.encendido) return AMBIENTE_C;
  const fondo = 400 + 520 * Math.max(0, e.carga) ** 0.7 * (0.55 + 0.45 * Math.min(1, e.giro));
  return fondo * (e.diesel ? 0.74 : 1) - 330 * Math.max(0, 0.9 - e.mezcla) + 90 * e.nitroso + 160 * e.petardeo + 60 * e.corte;
}

/** Cuánto gas pasa, de 0 a 1. */
export const flujoDe = (e: EntradaCalor): number => (e.encendido ? Math.min(1, Math.max(0, e.giro)) * (0.25 + 0.75 * Math.max(0, e.carga)) : 0);

export class CalorEscape {
  tubos: Tubo[] = [];
  colas: Tubo[] = [];
  private lado: number[] = [];

  /** `lados`: a qué cola va cada cilindro. Con la misma cantidad de tubos conserva el calor que ya había. */
  configurar(lados: readonly number[], colas: number, nuevos = false): void {
    if (nuevos || this.tubos.length !== lados.length) this.tubos = lados.map(() => tubo(NODOS_TUBO));
    if (nuevos || this.colas.length !== colas) this.colas = Array.from({ length: colas }, () => tubo(NODOS_COLA));
    this.lado = [...lados];
  }

  /** En pasos cortos: con pocos cuadros por segundo calienta igual de rápido que con muchos. `duerme` dice qué cilindros no queman: su tubo se enfría. */
  avanzar(dtS: number, e: EntradaCalor, duerme: (tubo: number) => boolean = () => false): void {
    const pasos = Math.max(1, Math.ceil(dtS / 0.05 - 1e-9));
    for (let i = 0; i < pasos; i++) this.paso(dtS / pasos, e, duerme);
  }

  private paso(dt: number, e: EntradaCalor, duerme: (tubo: number) => boolean): void {
    const gas = gasC(e);
    const flujo = flujoDe(e);
    const llega = this.colas.map(() => 0);
    const cuantos = this.colas.map(() => 0);
    const queman = this.colas.map(() => 0);
    this.tubos.forEach((x, i) => {
      // Ningún cilindro calienta igual que otro: unos pocos grados que se notan en el color.
      const quema = !duerme(i);
      const sale = this.pasa(x, dt, quema ? gas * (1 + 0.035 * Math.sin(i * 2.4 + 1)) : AMBIENTE_C, flujo, 0.36, 0.075);
      const k = this.lado[i]!;
      if (k < llega.length) {
        cuantos[k]!++;
        if (!quema) return;
        llega[k]! += sale;
        queman[k]!++;
      }
    });
    // Lo que arde en el escape calienta sobre todo la cola.
    this.colas.forEach((x, k) => this.pasa(x, dt, queman[k] ? llega[k]! / queman[k]! + (e.encendido ? 140 * e.petardeo : 0) : AMBIENTE_C, flujo, 0.32, 0.25));
    // Los tubos y la cola se tocan: en la unión, el calor pasa de metal a metal.
    this.tubos.forEach((x, i) => {
      const cola = this.colas[this.lado[i]!];
      if (!cola) return;
      const u = NODOS_TUBO - 1;
      const d = (x.t[u]! - cola.t[0]!) * Math.min(0.4, 2.2 * dt);
      x.t[u]! -= d * 0.5;
      cola.t[0]! += (d * 1.5) / cuantos[this.lado[i]!]!;
    });
  }

  /** Pasa el gas por un tubo y devuelve a cuánto sale. */
  private pasa(x: Tubo, dt: number, entra: number, flujo: number, rapidez: number, suelta: number): number {
    const { t, max } = x;
    const n = t.length;
    let g = entra;
    const recibe = entra > AMBIENTE_C ? 0.16 + 0.95 * flujo ** 0.8 : 0;
    let antes = t[0]!;
    for (let i = 0; i < n; i++) {
      const T = t[i]!;
      const sigue = i < n - 1 ? t[i + 1]! : T;
      const aire = 0.08 * (T - AMBIENTE_C) + 60 * (((T + 273) / 1000) ** 4 - 0.0079);
      t[i] = T + dt * (rapidez * (recibe * (g - T) - aire) + 1.1 * (antes + sigue - 2 * T));
      antes = T;
      if (t[i]! > max[i]!) max[i] = t[i]!;
      g += (T - g) * Math.min(0.5, suelta / (0.3 + flujo));
    }
    return g;
  }

  /** Lo más caliente de los tubos y la punta de la cola más caliente, en °C. */
  get peorC(): number {
    return Math.max(AMBIENTE_C, ...this.tubos.map((x) => Math.max(...x.t)));
  }
  puntaC(k = 0): number {
    const c = this.colas[k] ?? this.tubos[0];
    return c ? c.t[c.t.length - 1]! : AMBIENTE_C;
  }
}
