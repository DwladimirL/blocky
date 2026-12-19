// Reto «Volar 200 m» (BL-MJ-8): recorrer 200 m por el aire (el camino del chasis mientras está a más de 1 m de donde apareció).
import type { Desafio, ResultadoIntento } from '../../contratos/desafios';
import { PLATAFORMA_LANZAMIENTO } from '../../mundo/escenarios';
import { conUnidad, distanciaM, MedidorBase, resultado, type MuestraDesafio } from '../medir';

/** Desde qué altura sobre la aparición cuenta como «por el aire», en m. */
export const ALTURA_EN_EL_AIRE_M = 1;

export const VOLAR_200: Desafio = {
  id: 'volar-200',
  nombre: 'Volar 200 m',
  pide: `Recorre 200 m por el aire, a más de ${ALTURA_EN_EL_AIRE_M} m del suelo (hacia arriba o hacia adelante, cuenta igual).`,
  terreno: PLATAFORMA_LANZAMIENTO.id,
  condicion: {
    magnitud: 'distancia por el aire',
    comparacion: 'al-menos',
    meta: 200,
    unidad: 'm',
    decimales: 0,
    queLaMueve: 'Sube con más empuje (propulsores) o sustentación (alas) y más energía; baja con más masa y si el vuelo se tuerce y cae.',
  },
  pista: 'Un cohete necesita empuje mayor que su peso (Empuje/peso > 1 en la hoja); más baterías dan más tiempo de empuje.',
};

export class MedidorVolar extends MedidorBase {
  private inicio: readonly [number, number, number] | null = null;
  private previa: readonly [number, number, number] | null = null;
  private aireM = 0;

  constructor() {
    super(VOLAR_200);
  }

  get decidido(): boolean {
    return this.aireM >= VOLAR_200.condicion.meta;
  }

  protected reiniciar(): void {
    this.inicio = null;
    this.previa = null;
    this.aireM = 0;
  }

  protected medir(m: MuestraDesafio): void {
    this.inicio ??= m.posicion;
    const enElAire = m.posicion[1] - this.inicio[1] > ALTURA_EN_EL_AIRE_M;
    if (enElAire && this.previa && !this.decidido) this.aireM += distanciaM(m.posicion, this.previa);
    this.previa = enElAire ? m.posicion : null;
  }

  resultado(cortada: boolean): ResultadoIntento {
    const c = VOLAR_200.condicion;
    if (this.n === 0) return this.sinMuestras(c);
    if (this.decidido) return resultado(VOLAR_200, c, this.aireM, this.duracionS, `recorriste ${conUnidad(this.aireM, 'm', 0)} por el aire.`);
    const v = Math.min(this.aireM, c.meta - 0.5);
    const frase =
      v > 0
        ? `llegaste a ${conUnidad(v, 'm', 0)} de ${conUnidad(c.meta, 'm', 0)}${cortada ? ' antes de salir de la prueba' : ''}.`
        : `no despegó: nunca pasó de ${ALTURA_EN_EL_AIRE_M} m de altura (0 m de ${conUnidad(c.meta, 'm', 0)}).`;
    return resultado(VOLAR_200, c, v, this.duracionS, frase);
  }
}
