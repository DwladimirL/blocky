// Taller de motores (F21) · «Manejar»: cómo es cada lugar del camino y qué eco deja. El eco sale de sus medidas y de su material con la fórmula de Sabine, no de una grabación. Puro.

export const SONIDO_MS = 343;

export type ClaveLugar = 'abierto' | 'cerro' | 'tunel' | 'puente' | 'bosque' | 'losas';

export interface LugarCamino {
  nombre: string;
  /** Lo que se oye ahí, y qué lo cambia. */
  nota: string;
  /** Metros del eje del camino a la pared de cada lado, y del suelo al techo; `null` si por ahí está abierto. */
  izqM: number | null;
  derM: number | null;
  techoM: number | null;
  /** Parte del sonido que no vuelve de cada rebote, de 0 a 1: se la come el material o se escapa por los huecos. */
  absorbe: number;
  /** Hasta qué frecuencia rebota claro, en Hz: la piedra apaga los agudos y el metal los devuelve. */
  brilloHz: number;
  /** Con vigas en vez de pared: cada cuántos metros hay una. El rebote llega solo al pasar frente a ellas. */
  vigaCadaM: number | null;
  /** Juntas del piso: cada cuántos metros las pisan las ruedas. */
  juntaCadaM: number | null;
}

/**
 * Las medidas son las de la lámina de «Manejar». Las paredes de un túnel de verdad se comen del 2 al 9 % por rebote y dejan un eco de más de 4 s que tapa al motor: aquí se comen más, para que
 * el eco quede en unos 2 s. Los otros valores son supuestos.
 */
export const LUGARES_CAMINO: Record<ClaveLugar, LugarCamino> = {
  abierto: { nombre: 'Abierto', nota: 'Nada devuelve el sonido: solo se oye el carro.', izqM: null, derM: null, techoM: null, absorbe: 1, brilloHz: 4000, vigaCadaM: null, juntaCadaM: null },
  cerro: { nombre: 'Cerro', nota: 'La ladera devuelve el motor por un lado: más cerca de ella, más pronto y más fuerte.', izqM: 7.5, derM: null, techoM: null, absorbe: 0.35, brilloHz: 3200, vigaCadaM: null, juntaCadaM: null },
  tunel: { nombre: 'Túnel', nota: 'El sonido se queda dando vueltas: más largo y más ancho, más eco.', izqM: 6.2, derM: 6.2, techoM: 5, absorbe: 0.18, brilloHz: 3600, vigaCadaM: null, juntaCadaM: null },
  puente: { nombre: 'Puente', nota: 'Cada viga rebota al pasar: más velocidad, más seguidas. Las juntas del piso golpean las ruedas.', izqM: 5.8, derM: 5.8, techoM: 8.8, absorbe: 0.8, brilloHz: 9000, vigaCadaM: 13, juntaCadaM: 26 },
  bosque: { nombre: 'Bosque', nota: 'Los troncos devuelven un poco por los dos lados, corto y opaco.', izqM: 10, derM: 10, techoM: null, absorbe: 0.82, brilloHz: 2400, vigaCadaM: null, juntaCadaM: null },
  losas: { nombre: 'Losas', nota: 'Losas de concreto: cada junta golpea las ruedas, más seguidas cuanto más rápido.', izqM: 9, derM: null, techoM: null, absorbe: 0.5, brilloHz: 4200, vigaCadaM: null, juntaCadaM: 6 },
};

const PISO_ABSORBE = 0.04;
/** Desde qué distancia se mide lo fuerte que suena el carro directo. */
export const CERCA_M = 4;
/** Cuánto del eco calculado se deja oír, en energía: entero, en el túnel suena más fuerte que el propio motor. */
const DEJA_ECO = 0.1;
/** Más allá, lo que rebota en un túnel largo ya no refuerza lo que se oye junto al carro. */
const ALCANZA_M = 60;

export interface Eco {
  /** Lo que tarda en apagarse 60 dB. */
  segundos: number;
  /** Lo fuerte que suena contra el motor oído a `CERCA_M`: 1 es igual. */
  fuerza: number;
}

const SIN_ECO: Eco = { segundos: 0, fuerza: 0 };

/** El eco de un lugar de ese largo. Sin paredes a los dos lados, el sonido se va y no hay eco: solo el rebote. */
export function ecoDe(l: LugarCamino, largoM: number): Eco {
  if (l.izqM === null || l.derM === null || !(largoM > 0)) return SIN_ECO;
  const ancho = l.izqM + l.derM;
  const alto = l.techoM ?? 6;
  const seccion = ancho * alto;
  const absorbePorM = ancho * PISO_ABSORBE + 2 * alto * l.absorbe + ancho * (l.techoM === null ? 1 : l.absorbe);
  const bocas = 2 * seccion;
  return {
    segundos: (0.161 * seccion * largoM) / (absorbePorM * largoM + bocas),
    fuerza: Math.sqrt((DEJA_ECO * 16 * Math.PI * CERCA_M ** 2) / (absorbePorM * Math.min(largoM, ALCANZA_M) + bocas)),
  };
}

export interface TramoCamino {
  lugar: ClaveLugar;
  largoM: number;
  /** Radio de la curva en metros: positivo a la izquierda, negativo a la derecha; `null` en recta. */
  radioM: number | null;
}

/** La vuelta de la lámina: 3,2 km. */
export const VUELTA: readonly TramoCamino[] = [
  { lugar: 'abierto', largoM: 420, radioM: null },
  { lugar: 'cerro', largoM: 260, radioM: 110 },
  { lugar: 'cerro', largoM: 180, radioM: null },
  { lugar: 'cerro', largoM: 160, radioM: -80 },
  { lugar: 'tunel', largoM: 120, radioM: null },
  { lugar: 'tunel', largoM: 180, radioM: 240 },
  { lugar: 'tunel', largoM: 120, radioM: null },
  { lugar: 'abierto', largoM: 240, radioM: 120 },
  { lugar: 'puente', largoM: 380, radioM: null },
  { lugar: 'cerro', largoM: 220, radioM: -140 },
  { lugar: 'cerro', largoM: 200, radioM: 90 },
  { lugar: 'abierto', largoM: 720, radioM: null },
];

export interface Sitio {
  lugar: ClaveLugar;
  radioM: number | null;
  /** Lo que mide el lugar entero, aunque lo formen varios tramos, y lo que falta hasta su orilla más cercana. */
  largoM: number;
  dentroM: number;
  /** Desde dónde se cuentan sus vigas y sus juntas, en metros recorridos. */
  desdeM: number;
  /** El lugar que sigue y a cuántos metros empieza. */
  sigue: ClaveLugar;
  faltaM: number;
}

/** Un camino que se repite. `sM` son los metros recorridos, que siguen creciendo vuelta tras vuelta. */
export class Camino {
  readonly largoM: number;
  private readonly tramos: { desde: number; t: TramoCamino }[] = [];
  private readonly lugares: { desde: number; hasta: number; lugar: ClaveLugar }[] = [];
  constructor(tramos: readonly TramoCamino[] = VUELTA) {
    let s = 0;
    for (const t of tramos) {
      this.tramos.push({ desde: s, t });
      const u = this.lugares.at(-1);
      if (u?.lugar === t.lugar) u.hasta += t.largoM;
      else this.lugares.push({ desde: s, hasta: s + t.largoM, lugar: t.lugar });
      s += t.largoM;
    }
    this.largoM = s;
    // La meta no parte un lugar en dos: el último sigue en el primero.
    const a = this.lugares[0]!;
    const z = this.lugares.at(-1)!;
    if (this.lugares.length > 1 && a.lugar === z.lugar) {
      a.desde = z.desde - s;
      this.lugares.pop();
    }
  }

  en(sM: number): Sitio {
    const vuelta = Math.floor(sM / this.largoM) * this.largoM;
    let s = sM - vuelta;
    const { t } = this.tramos.findLast((x) => x.desde <= s)!;
    let i = this.lugares.findIndex((x) => s >= x.desde && s < x.hasta);
    if (i < 0) {
      // Después del último lugar propio ya se está en el primero, el que cruza la meta.
      i = 0;
      s -= this.largoM;
    }
    const l = this.lugares[i]!;
    return {
      lugar: l.lugar,
      radioM: t.radioM,
      largoM: l.hasta - l.desde,
      dentroM: Math.min(s - l.desde, l.hasta - s),
      desdeM: sM - (s - l.desde),
      sigue: this.lugares[(i + 1) % this.lugares.length]!.lugar,
      faltaM: l.hasta - s,
    };
  }
}
