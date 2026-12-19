// Reto «Frenar desde 50 km/h» (BL-MJ-8): detenerse en menos de 15 m desde que la velocidad baja de 50 km/h.
// Sin leer el freno: la frenada empieza en el último paso a 50 km/h o más y termina cuando la creación queda casi quieta (< 1 km/h).
// Se cuenta el camino del chasis entre esos dos puntos. Vale el mejor intento de la prueba (se puede acelerar y frenar varias veces).
import type { Desafio, ResultadoIntento } from '../../contratos/desafios';
import { SUELO_CON_RAMPA } from '../../mundo/escenarios';
import { conUnidad, distanciaM, MedidorBase, resultado, type MuestraDesafio } from '../medir';

export const VELOCIDAD_FRENADA_KMH = 50;
/** Por debajo de esto la creación está detenida, en km/h. */
export const QUIETA_KMH = 1;

export const FRENAR_50: Desafio = {
  id: 'frenar-50',
  nombre: 'Frenar desde 50 km/h',
  pide: `Llega a ${VELOCIDAD_FRENADA_KMH} km/h o más y detente en menos de 15 m.`,
  terreno: SUELO_CON_RAMPA.id,
  condicion: {
    magnitud: 'distancia de frenado',
    comparacion: 'menos-de',
    meta: 15,
    unidad: 'm',
    decimales: 1,
    queLaMueve: 'Baja con más ruedas que frenan y más agarre; sube con más masa y más velocidad al empezar a frenar.',
  },
  pista: 'Asigna «Frenar» a todas las ruedas; la hoja da la distancia de frenado estimada desde 60 km/h.',
};

export class MedidorFrenar extends MedidorBase {
  private maxKmh = 0;
  /** La frenada en curso: el camino recorrido desde que bajó de 50 km/h. */
  private frenada: { previa: readonly [number, number, number]; m: number } | null = null;
  private mejorM: number | null = null;

  constructor() {
    super(FRENAR_50);
  }

  get decidido(): boolean {
    return this.mejorM !== null && this.mejorM < FRENAR_50.condicion.meta;
  }

  protected reiniciar(): void {
    this.maxKmh = 0;
    this.frenada = null;
    this.mejorM = null;
  }

  protected medir(m: MuestraDesafio): void {
    this.maxKmh = Math.max(this.maxKmh, m.velocidadKmh);
    if (m.velocidadKmh >= VELOCIDAD_FRENADA_KMH) {
      // Todavía rápido: la frenada (si llega) empieza aquí.
      this.frenada = { previa: m.posicion, m: 0 };
      return;
    }
    if (!this.frenada) return;
    this.frenada.m += distanciaM(m.posicion, this.frenada.previa);
    this.frenada.previa = m.posicion;
    if (m.velocidadKmh < QUIETA_KMH) {
      if (this.mejorM === null || this.frenada.m < this.mejorM) this.mejorM = this.frenada.m;
      this.frenada = null;
    }
  }

  resultado(cortada: boolean): ResultadoIntento {
    const c = FRENAR_50.condicion;
    if (this.n === 0) return this.sinMuestras(c);
    if (this.mejorM !== null) {
      const frase =
        this.mejorM < c.meta
          ? `te detuviste en ${conUnidad(this.mejorM, 'm', 1)}, menos de ${conUnidad(c.meta, 'm', 0)}.`
          : `frenaste en ${conUnidad(this.mejorM, 'm', 1)}; el reto pide menos de ${conUnidad(c.meta, 'm', 0)}.`;
      return resultado(FRENAR_50, c, this.mejorM, this.duracionS, frase);
    }
    // Sin frenada completa: la distancia no se puede medir. La cifra dice por qué («—» con su motivo).
    const motivo =
      this.maxKmh < VELOCIDAD_FRENADA_KMH
        ? `Llegaste a ${conUnidad(this.maxKmh, 'km/h', 0)} de ${VELOCIDAD_FRENADA_KMH} km/h: sin esa velocidad no hay frenada que medir.`
        : `La prueba terminó antes de que te detuvieras${cortada ? '' : ' del todo'}.`;
    return resultado(FRENAR_50, c, null, this.duracionS, motivo.charAt(0).toLowerCase() + motivo.slice(1), motivo);
  }
}
