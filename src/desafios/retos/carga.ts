// Reto «Llevar 500 kg 100 m» (BL-MJ-8): una creación de 500 kg o más (con lo que carga) recorre 100 m.
// Primero la masa (requisito, de la creación); después la distancia horizontal más lejana desde donde apareció.
import type { Desafio, ResultadoIntento } from '../../contratos/desafios';
import { SUELO_CON_RAMPA } from '../../mundo/escenarios';
import { conUnidad, distanciaHorizontalM, MedidorBase, resultado, type DatosCreacion, type MuestraDesafio } from '../medir';

export const CARGA_500: Desafio = {
  id: 'carga-500',
  nombre: 'Llevar 500 kg 100 m',
  pide: 'Lleva una creación de 500 kg o más (sumando su carga) a 100 m de donde aparece.',
  terreno: SUELO_CON_RAMPA.id,
  requisito: {
    magnitud: 'masa de la creación',
    comparacion: 'al-menos',
    meta: 500,
    unidad: 'kg',
    decimales: 0,
    queLaMueve: 'Sube con más piezas y materiales más densos (acero); baja con piezas livianas (madera, aluminio).',
  },
  condicion: {
    magnitud: 'distancia recorrida',
    comparacion: 'al-menos',
    meta: 100,
    unidad: 'm',
    decimales: 0,
    queLaMueve: 'Sube con más par y energía para mover la masa; baja si el motor se ahoga, las ruedas patinan o la energía se acaba.',
  },
  pista: 'Suma bloques de acero como carga y mira «Falta fuerza» si no arranca: con más masa hace falta más par.',
};

export class MedidorCarga extends MedidorBase {
  private inicio: readonly [number, number, number] | null = null;
  private lejosM = 0;

  constructor(private readonly datos: DatosCreacion) {
    super(CARGA_500);
  }

  private get pesaLoQuePide(): boolean {
    return this.datos.masaKg >= CARGA_500.requisito!.meta;
  }

  get decidido(): boolean {
    return !this.pesaLoQuePide || this.lejosM >= CARGA_500.condicion.meta;
  }

  protected reiniciar(): void {
    this.inicio = null;
    this.lejosM = 0;
  }

  protected medir(m: MuestraDesafio): void {
    this.inicio ??= m.posicion;
    this.lejosM = Math.max(this.lejosM, distanciaHorizontalM(m.posicion, this.inicio));
  }

  resultado(cortada: boolean): ResultadoIntento {
    const r = CARGA_500.requisito!;
    if (!this.pesaLoQuePide) {
      return resultado(CARGA_500, r, this.datos.masaKg, this.duracionS, `tu creación pesa ${conUnidad(this.datos.masaKg, 'kg', 0)} de ${conUnidad(r.meta, 'kg', 0)}.`);
    }
    const c = CARGA_500.condicion;
    if (this.n === 0) return this.sinMuestras(c);
    if (this.lejosM >= c.meta) return resultado(CARGA_500, c, this.lejosM, this.duracionS, `llevaste ${conUnidad(this.datos.masaKg, 'kg', 0)} a ${conUnidad(this.lejosM, 'm', 0)}.`);
    const v = Math.min(this.lejosM, c.meta - 0.5);
    return resultado(CARGA_500, c, v, this.duracionS, `llegaste a ${conUnidad(v, 'm', 0)} de ${conUnidad(c.meta, 'm', 0)}${cortada ? ' antes de salir de la prueba' : ''}.`);
  }
}
