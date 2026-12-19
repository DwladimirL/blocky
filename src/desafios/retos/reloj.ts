// Reto «Reloj que no atrasa» (BL-MJ-8): en el banco, tras 1 minuto de prueba, lo que marca el reloj no se aparta más de 1 s del minuto.
// El reloj es el eje del escape: cada diente que cae avanza `metaVueltaS ÷ dientes` segundos (con 60 s de vuelta, el segundero).
// Lo que marca: mientras el escape anda, su ritmo sale del período del péndulo (`Telemetria.escapesBanco[].periodoS`), sin el salto de un diente;
// si se queda atrás (carga de más, parado), cuenta los dientes que de verdad cayeron. Adelantar también cuenta: el desvío es en valor absoluto.
import type { Desafio, ResultadoIntento } from '../../contratos/desafios';
import { BANCO } from '../../mundo/escenarios';
import { conUnidad, MedidorBase, resultado, type DatosCreacion, type MuestraDesafio } from '../medir';
import { formatear } from '../../ui/cifras';

/** Cuánto dura la medida, en s de prueba. */
export const MINUTO_S = 60;

export const RELOJ_1MIN: Desafio = {
  id: 'reloj-1min',
  nombre: 'Reloj que no atrasa',
  pide: 'Arma un reloj con un escape: en 1 minuto en el banco no debe atrasar ni adelantar más de 1 s.',
  terreno: BANCO.id,
  condicion: {
    magnitud: 'desvío en 1 minuto',
    comparacion: 'a-lo-sumo',
    meta: 1,
    unidad: 's',
    decimales: 2,
    queLaMueve: 'Sube si el péndulo no da el período justo para los dientes de la rueda (más largo: atrasa; más corto: adelanta) o si la carga lo frena.',
  },
  pista: 'Con 30 dientes, el péndulo de 0,994 m (2 s) da una vuelta por minuto; con 60 dientes, uno de 0,249 m (1 s). Prueba «Mi primer reloj» en Ejemplos.',
};

/** Lo que marca un escape a los `tiempoS` de prueba, en s. */
export function marcaEscapeS(tiempoS: number, periodoS: number, dientesAvanzados: number, segPorDiente: number): number {
  const esperados = Math.floor(tiempoS / periodoS);
  // Anda a su ritmo (cae un diente por período, salvo el que está por caer): la marca sale del período, sin el salto de un diente.
  if (Number.isFinite(periodoS) && periodoS > 0 && dientesAvanzados >= esperados - 1) return (tiempoS / periodoS) * segPorDiente;
  return dientesAvanzados * segPorDiente;
}

export class MedidorReloj extends MedidorBase {
  private desvioS: number | null = null;
  private marcaS: number | null = null;

  constructor(private readonly datos: DatosCreacion) {
    super(RELOJ_1MIN);
  }

  get decidido(): boolean {
    return this.datos.escapes.length === 0 || this.desvioS !== null;
  }

  protected reiniciar(): void {
    this.desvioS = null;
    this.marcaS = null;
  }

  protected medir(m: MuestraDesafio): void {
    if (this.desvioS !== null || m.tiempoS + 1e-9 < MINUTO_S) return;
    const e = this.datos.escapes[0];
    const t = e && m.escapes?.find((x) => x.uid === e.uid);
    if (!e || !t) return;
    this.marcaS = marcaEscapeS(MINUTO_S, t.periodoS, t.dientesAvanzados, e.metaVueltaS / e.dientes);
    this.desvioS = Math.abs(this.marcaS - MINUTO_S);
  }

  resultado(cortada: boolean): ResultadoIntento {
    const c = RELOJ_1MIN.condicion;
    if (this.datos.escapes.length === 0) {
      const motivo = 'Tu creación no tiene escape: sin él no hay reloj que medir.';
      return resultado(RELOJ_1MIN, c, null, this.duracionS, 'tu creación no tiene escape: sin él no hay reloj que medir.', motivo);
    }
    if (this.desvioS === null || this.marcaS === null) {
      const motivo =
        this.n === 0
          ? 'La prueba terminó antes de medir nada.'
          : `La prueba duró ${formatear(this.duracionS, 0)} s de ${MINUTO_S} s: hace falta 1 minuto para medir el desvío${cortada ? '' : ' (el escape solo se mide en el banco)'}.`;
      return resultado(RELOJ_1MIN, c, null, this.duracionS, motivo.charAt(0).toLowerCase() + motivo.slice(1), motivo);
    }
    const sentido = this.marcaS < MINUTO_S ? 'atrasó' : 'adelantó';
    const marca = `en 1 minuto marcó ${conUnidad(this.marcaS, 's', 2)}: ${sentido} ${conUnidad(this.desvioS, 's', 2)}`;
    const frase = this.desvioS <= c.meta ? `${marca}, dentro de ${conUnidad(c.meta, 's', 0)}.` : `${marca}; el reto pide ${conUnidad(c.meta, 's', 0)} o menos.`;
    return resultado(RELOJ_1MIN, c, this.desvioS, this.duracionS, frase);
  }
}
