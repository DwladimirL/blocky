// Ayudas de las pruebas de la vía (F8, BL-T8-VIA): un tren sobre una vía, manejado con las acciones abstractas como en la prueba.
import { cargarCatalogo } from '../../../src/catalogo';
import { accionesVacias } from '../../../src/contratos/entrada';
import type { EscenarioMundo } from '../../../src/contratos/mundo';
import type { TramoVia, Via } from '../../../src/contratos/rieles';
import { PASO_DESNIVEL_M, RANGO_LARGO_TRAMO_M, unirTramo } from '../../../src/contratos/rieles';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { ESCENARIO_EJEMPLO } from '../../../src/contratos/ejemplos';
import { cargasIniciales, repartirEnergia } from '../../../src/energia/red';
import type { ResultadoPaso } from '../../../src/fisica/simulacion';
import { iniciarRapier, SimulacionVehiculo } from '../../../src/fisica/simulacion';
import { generarOrdenes } from '../../../src/manejo/ordenes';

export const catalogo = cargarCatalogo();
export const def = catalogo.obtener;
export { iniciarRapier };

/** Un escenario de suelo plano grande con esta vía y la aparición en `aparicion` (por defecto, el origen mirando a +Z). */
export function escenarioCon(via: Via, aparicion: [number, number, number] = [0, 0, 0], rumboGrados = 0): EscenarioMundo {
  return {
    ...ESCENARIO_EJEMPLO,
    id: 'via-prueba',
    nombre: 'Vía de prueba',
    geometria: [{ id: 'suelo', tipo: 'suelo', posicion: [0, -0.5, 0], medidas: [600, 1, 600], rotacion: [0, 0, 0], friccion: 1 }],
    apariciones: [{ id: 'inicio', posicion: aparicion, rumboGrados }],
    limites: { radioM: 290, alturaMinM: -20 },
    via,
  };
}

export const tramo = (id: string, forma: TramoVia['forma'], posicion: [number, number, number], rumboGrados: number): TramoVia => ({ id, forma, posicion, rumboGrados });

export interface MandoTren {
  acelerar?: number;
  frenar?: boolean;
}

/** Un tren en una prueba: corre pasos de 1/60 s con el mando dado, con la red de energía de verdad. */
export class Tren {
  readonly sim: SimulacionVehiculo;
  private carga: Record<string, number>;
  private n = 0;
  ultimo!: ResultadoPaso;
  readonly avisos: string[] = [];

  constructor(
    readonly grafo: GrafoVehiculo,
    readonly escenario: EscenarioMundo,
    opciones: { mecanismosEnVivo?: boolean } = {},
  ) {
    this.sim = new SimulacionVehiculo(grafo, def, escenario, opciones);
    this.carga = cargasIniciales(grafo, def);
  }

  correr(pasos: number, mando: MandoTren | ((r: ResultadoPaso | undefined, i: number) => MandoTren), alPaso?: (r: ResultadoPaso, i: number) => void): ResultadoPaso {
    for (let i = 0; i < pasos; i++) {
      const m = typeof mando === 'function' ? mando(this.ultimo, i) : mando;
      const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' }, this.n);
      a.ejes.acelerar = m.acelerar ?? 0;
      a.botones.frenar = m.frenar ?? false;
      const o = generarOrdenes(a, this.grafo, def, this.n++);
      const r = repartirEnergia(this.grafo, def, o, this.carga, 1 / 60);
      this.carga = r.cargaWh;
      this.ultimo = this.sim.avanzar(o, r.reparto);
      this.avisos.push(...this.ultimo.avisos);
      alPaso?.(this.ultimo, i);
    }
    return this.ultimo;
  }

  get guias() {
    return this.ultimo.telemetria.ruedasTren ?? [];
  }

  get estadoTren() {
    return this.ultimo.telemetria.tren;
  }

  /** El desvío lateral más grande de las ruedas de tren en este paso, en m. */
  get desvioMax(): number {
    return Math.max(0, ...this.guias.map((g) => Math.abs(g.desvioLateralM)));
  }

  get chasis() {
    const id = this.sim.idChasis;
    return this.ultimo.estado.cuerpos.find((c) => c.id === id)!;
  }

  liberar(): void {
    this.sim.liberar();
  }
}

// — Vías de prueba hechas con las constantes del contrato (si cambian, las vías cambian con ellas) —

/** Una vía hecha tramo a tramo, cada uno pegado al fin del anterior (`unirTramo`), empezando en el origen hacia +Z. */
export function encadenar(id: string, formas: TramoVia['forma'][]): Via {
  let via: Via = { id, nombre: id, tramos: [] };
  formas.forEach((forma, i) => {
    const t = tramo(`t${i}`, forma, [0, 0, 0], 0);
    via = unirTramo(via, t, i === 0 ? undefined : { tramo: `t${i - 1}`, lado: 'fin' });
  });
  return via;
}

/** Un lazo cerrado con cuatro curvas de 90° del radio dado y rectos de `rectoM` entre ellas. */
export function lazo(radioM: number, rectoM: number): Via {
  const f: TramoVia['forma'][] = [];
  for (let i = 0; i < 4; i++) f.push({ tipo: 'recto', largoM: rectoM }, { tipo: 'curva', radioM, anguloGrados: 90 });
  return encadenar(`lazo-${radioM}`, f);
}

/** El avance y el desnivel de una pendiente de `pct` % exacta con los pasos del contrato (avance en pasos de media celda, desnivel en pasos de `PASO_DESNIVEL_M`). */
export function pendienteExacta(pct: number): { largoM: number; desnivelM: number } {
  for (let largo = RANGO_LARGO_TRAMO_M[0]; largo <= RANGO_LARGO_TRAMO_M[1] + 1e-9; largo += RANGO_LARGO_TRAMO_M[0]) {
    const desnivel = (largo * pct) / 100;
    const pasos = desnivel / PASO_DESNIVEL_M;
    if (desnivel > 0 && Math.abs(pasos - Math.round(pasos)) < 1e-9) return { largoM: largo, desnivelM: desnivel };
  }
  throw new Error(`no hay pendiente de ${pct} % con los pasos del contrato`);
}

/** Mantiene una velocidad: acelera a fondo por debajo de `kmh` y suelta por encima. */
export const crucero = (kmh: number) => (r: ResultadoPaso | undefined): MandoTren => ({ acelerar: !r || r.telemetria.velocidadKmh < kmh ? 1 : 0 });
