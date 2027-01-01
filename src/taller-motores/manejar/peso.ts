// Taller de motores (F21) · «Manejar»: el peso del carro. Al acelerar se sienta, al frenar se clava y en la curva se ladea; de cuánto carga cada eje sale lo cerca que está cada par de
// llantas de resbalar, y eso es lo que se oye. Puro.

/** Altura del centro de peso sobre la distancia entre ejes: cuánto peso pasa de un eje al otro por cada g. Lo corriente en un deportivo: 0,5 m sobre 2,7 m. */
const PASA_POR_G = 0.5 / 2.7;
export const BATALLA_M = 2.7;
/** Parado, la mitad del peso va en cada eje. Frenando, el eje de adelante hace esta parte del trabajo. */
const PESO_ATRAS = 0.5;
const FRENA_DELANTE = 0.64;
/** Lo que se inclina la carrocería por cada g, en grados, y lo rápido que se mece un carro de 1500 kg. Valores corrientes de un deportivo. */
const CABECEO_POR_G = 1.7;
const LADEO_POR_G = 3;
const MECE_HZ = { cabeceo: 1.5, ladeo: 1.7 };
const FRENO_MUELLE = 0.32;
/** De lado se mece menos que de arriba a abajo: las barras que unen las dos ruedas de cada eje y los amortiguadores lo paran antes. */
const LADEO_FRENA = 1.5;
const RAD = Math.PI / 180;

export interface Empuje {
  /** Lo que acelera el carro, en g: negativo al frenar. */
  ejeG: number;
  /** Lo que lo jala la curva, en g: positivo si dobla a la izquierda. */
  ladoG: number;
}

/** Lo que jala una curva de ese radio a esa velocidad, en g. */
export const curvaG = (velMs: number, radioM: number | null): number => (radioM === null ? 0 : velMs ** 2 / radioM / 9.81);

/** Parte del peso que lleva el eje de atrás. */
export const cargaAtras = (ejeG: number): number => Math.min(0.97, Math.max(0.03, PESO_ATRAS + ejeG * PASA_POR_G));

/** Cuánto de su agarre usa cada eje: 1 es el tope. `patinaMs`: lo que las llantas que empujan giran de más. */
export function usoLlantas(e: Empuje, agarre: number, patinaMs = 0): { delante: number; atras: number } {
  const atras = cargaAtras(e.ejeG);
  const frena = Math.min(0, e.ejeG);
  const uso = (largo: number, lado: number, carga: number) => Math.hypot(largo, lado) / (agarre * carga);
  const giraDeMas = patinaMs > 1 ? 1 + 0.04 * (patinaMs - 1) : 0;
  return {
    delante: uso(frena * FRENA_DELANTE, e.ladoG * (1 - PESO_ATRAS), 1 - atras),
    atras: Math.max(giraDeMas, uso(Math.max(0, e.ejeG) + frena * (1 - FRENA_DELANTE), e.ladoG * PESO_ATRAS, atras)),
  };
}

/** Algo que llega tarde a donde lo mandan, se pasa un poco y se asienta. */
export class Muelle {
  x = 0;
  private v = 0;
  quieto(): void {
    this.x = this.v = 0;
  }
  /** Un empujón de golpe: se va hasta ahí, más o menos, y vuelve (impulse response). */
  empuja(hasta: number, hz: number, freno = FRENO_MUELLE): void {
    const k = Math.sqrt(1 - freno * freno);
    this.v += 2 * Math.PI * hz * hasta * Math.exp((freno / k) * Math.acos(freno));
  }
  paso(dt: number, meta: number, hz: number, freno = FRENO_MUELLE): void {
    const w = 2 * Math.PI * hz;
    for (let q = Math.max(1, Math.ceil(dt / 0.005)), h = dt / q; q > 0; q--) {
      this.v += (w * w * (meta - this.x) - 2 * freno * w * this.v) * h;
      this.x += this.v * h;
    }
  }
}

/** Lo que hace falta saber de un carro para mecerlo. */
export interface Mece {
  cabeceo: number;
  ladeo: number;
  meceHz: { cabeceo: number; ladeo: number };
  amortigua: number;
}
/** Un deportivo corriente de 1500 kg: más peso, más lento se mece. */
const meceCorriente = (masaKg: number): Mece => {
  const k = Math.sqrt(1500 / Math.max(200, masaKg));
  return { cabeceo: CABECEO_POR_G, ladeo: LADEO_POR_G, meceHz: { cabeceo: MECE_HZ.cabeceo * k, ladeo: MECE_HZ.ladeo * k }, amortigua: FRENO_MUELLE };
};

/** Cómo se mece la carrocería sobre sus resortes: llega tarde, se pasa un poco y se asienta. */
export class PesoCarro {
  private readonly c = new Muelle();
  private readonly l = new Muelle();
  private readonly m: Mece;
  constructor(como: number | Mece = 1500) {
    this.m = typeof como === 'number' ? meceCorriente(como) : como;
  }
  avanzar(dt: number, e: Empuje): void {
    const { m } = this;
    this.c.paso(dt, e.ejeG * m.cabeceo * RAD, m.meceHz.cabeceo, m.amortigua);
    this.l.paso(dt, e.ladoG * m.ladeo * RAD, m.meceHz.ladeo, Math.min(0.75, LADEO_FRENA * m.amortigua));
  }
  /** En radianes: positivo levanta la nariz (se sienta), negativo la clava. */
  get cabeceo(): number {
    return this.c.x;
  }
  /** En radianes: positivo carga el lado derecho, como en una curva a la izquierda. */
  get ladeo(): number {
    return this.l.x;
  }
}
