// Reto «Subir la cuesta» (BL-MJ-8): en la cuesta de carga (14°, 30 m), llegar con el chasis a la meseta de arriba.
// Mide la altura que subió el chasis desde donde apareció; se logra al pisar la meseta (por delante del fin de la cuesta y a su altura).
import type { Desafio, ResultadoIntento } from '../../contratos/desafios';
import { CARGA } from '../../mundo/escenarios';
import { conUnidad, MedidorBase, resultado, type MuestraDesafio } from '../medir';

const meseta = CARGA.geometria.find((e) => e.id === 'meseta')!;
/** Altura de la cara de arriba de la meseta sobre el suelo, en m (≈ 7,3 m: 30 m de cuesta a 14°). */
export const ALTURA_MESETA_M = meseta.medidas[1];
/** Dónde empieza la meseta, en m hacia adelante desde la aparición. */
export const Z_MESETA_M = meseta.posicion[2] - meseta.medidas[2] / 2;
/** Cuánto por debajo de la cara de la meseta puede quedar el chasis y contar como arriba (una creación baja apoya su chasis cerca del suelo). */
const HOLGURA_M = 0.5;

export const CUESTA: Desafio = {
  id: 'cuesta',
  nombre: 'Subir la cuesta',
  pide: `Sube la cuesta de 14° y llega a la meseta de arriba (${conUnidad(ALTURA_MESETA_M, 'm', 1)} sobre el suelo).`,
  terreno: CARGA.id,
  condicion: {
    magnitud: 'altura subida',
    comparacion: 'al-menos',
    meta: Math.round(ALTURA_MESETA_M * 10) / 10,
    unidad: 'm',
    decimales: 1,
    queLaMueve: 'Sube con más par en las ruedas y más agarre; baja con más masa y si las ruedas patinan o el motor se ahoga.',
  },
  pista: 'Si se queda a mitad de la cuesta, mira el aviso «Falta fuerza»: más par (otro motor o una caja de cambios) o menos masa.',
};

export class MedidorCuesta extends MedidorBase {
  private inicio: readonly [number, number, number] | null = null;
  private maxAlturaM = 0;
  private arriba = false;

  constructor() {
    super(CUESTA);
  }

  get decidido(): boolean {
    return this.arriba;
  }

  protected reiniciar(): void {
    this.inicio = null;
    this.maxAlturaM = 0;
    this.arriba = false;
  }

  protected medir(m: MuestraDesafio): void {
    this.inicio ??= m.posicion;
    if (this.arriba) return;
    const alturaM = Math.max(0, m.posicion[1] - this.inicio[1]);
    this.maxAlturaM = Math.max(this.maxAlturaM, alturaM);
    if (m.posicion[2] - this.inicio[2] >= Z_MESETA_M && alturaM >= ALTURA_MESETA_M - HOLGURA_M) this.arriba = true;
  }

  resultado(cortada: boolean): ResultadoIntento {
    const c = CUESTA.condicion;
    if (this.n === 0) return this.sinMuestras(c);
    if (this.arriba) return resultado(CUESTA, c, Math.max(c.meta, this.maxAlturaM), this.duracionS, `llegaste a la meseta, ${conUnidad(c.meta, 'm', 1)} arriba.`);
    const v = Math.min(this.maxAlturaM, c.meta - 0.1);
    const frase = `subiste ${conUnidad(v, 'm', 1)} de ${conUnidad(c.meta, 'm', 1)}${cortada ? ' antes de salir de la prueba' : ''}.`;
    return resultado(CUESTA, c, v, this.duracionS, frase);
  }
}
