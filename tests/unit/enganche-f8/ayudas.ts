// Ayudas de las pruebas del enganche (F8, BL-T8-ENGANCHE): un convoy de creaciones aparte sobre una vía, armado como en la prueba (un solo grafo copia, PA-18)
// y manejado con las acciones abstractas, con la red de energía de verdad.
import { accionesVacias } from '../../../src/contratos/entrada';
import type { EscenarioMundo } from '../../../src/contratos/mundo';
import type { ConvoyEnVia } from '../../../src/contratos/rieles';
import type { PlanoGuardado } from '../../../src/contratos/planos';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { cargasIniciales, repartirEnergia } from '../../../src/energia/red';
import type { ResultadoPaso } from '../../../src/fisica/simulacion';
import { SimulacionVehiculo } from '../../../src/fisica/simulacion';
import { generarOrdenes } from '../../../src/manejo/ordenes';
import { armarGrafoConvoy, type GrafoConvoy } from '../../../src/rieles/convoy';
import { def, type MandoTren } from '../via-f8/ayudas';

export { catalogo, def, iniciarRapier, escenarioCon, encadenar, lazo, pendienteExacta, crucero, Tren } from '../via-f8/ayudas';

/** Un buscador de planos para `armarGrafoConvoy`. */
export const buscarPlano = (planos: PlanoGuardado[]) => (id: string) => planos.find((p) => p.id === id)?.vehiculo.grafo ?? null;

/** Un convoy en una prueba: corre pasos de 1/60 s con el mando dado. */
export class Convoy {
  readonly sim: SimulacionVehiculo;
  readonly armado: GrafoConvoy;
  private carga: Record<string, number>;
  private n = 0;
  ultimo!: ResultadoPaso;
  readonly avisos: string[] = [];

  constructor(
    escenario: EscenarioMundo & { convoy: ConvoyEnVia },
    planos: PlanoGuardado[],
    taller: GrafoVehiculo = { nombre: 'vacío', piezas: [], uniones: [], cables: [], controles: [] },
  ) {
    this.armado = armarGrafoConvoy(escenario.convoy, taller, buscarPlano(planos));
    this.sim = new SimulacionVehiculo(this.armado.grafo, def, escenario, { creacionDe: this.armado.creacionDe });
    this.carga = cargasIniciales(this.armado.grafo, def);
  }

  get grafo(): GrafoVehiculo {
    return this.armado.grafo;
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

  /** El cuerpo con más masa de una creación del convoy (el que la representa). */
  cuerpoDe(creacion: string) {
    const uids = this.armado.piezasDe.get(creacion)!;
    const ids = new Set(uids.map((u) => this.sim.cuerpoDe(u)));
    return this.ultimo.estado.cuerpos.filter((c) => ids.has(c.id)).sort((a, b) => b.piezas.length - a.piezas.length)[0]!;
  }

  /** La velocidad de una creación a lo largo de su marcha, en m/s (la de su cuerpo principal). */
  rapidez(creacion: string): number {
    const c = this.cuerpoDe(creacion);
    return Math.hypot(...c.velocidadLineal);
  }

  get enganches() {
    return this.ultimo.telemetria.enganches ?? [];
  }

  liberar(): void {
    this.sim.liberar();
  }
}
