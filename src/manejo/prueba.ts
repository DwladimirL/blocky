// Nodo `manejo-vehiculo`: la sesión de prueba. Arma la física desde una copia del grafo (D-11), traduce
// la entrada en órdenes, reparte energía y avanza la simulación. Al salir se descarta todo: el grafo queda intacto.
import type { Uid } from '../contratos/comunes';
import type { AccionesEntrada } from '../contratos/entrada';
import type { BalanceEnergia } from '../contratos/energia';
import type { AvisoFisica, Telemetria } from '../contratos/fisica';
import type { EscenarioMundo } from '../contratos/mundo';
import type { Cifra } from '../contratos/stats';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { cargasIniciales, repartirEnergia } from '../energia/red';
import { SimulacionVehiculo } from '../fisica/simulacion';
import { condicionesEn } from '../mundo/escenarios';
import type { Escena } from '../render/escena';
import type { BuscarDef } from '../vehiculo/geometria';
import { cifrasEstimadasHUD } from './cifras-hud';
import { generarOrdenes } from './ordenes';

const TEXTO_AVISO: Record<AvisoFisica, string> = {
  'reaparicion-explosion': 'La simulación se disparó: el vehículo volvió al inicio.',
  'reaparicion-borde': 'Saliste del mapa: el vehículo volvió al inicio.',
  'paso-lento': '',
};

export class SesionPrueba {
  readonly sim: SimulacionVehiculo;
  private carga: Record<Uid, number>;
  private paso = 0;
  private acciones: AccionesEntrada | null = null;
  telemetria: Telemetria = { velocidadKmh: 0, altitudM: 0, aceleracionG: 0, inclinacionGrados: 0, tiempoPasoMs: 0 };
  balance: BalanceEnergia;
  private primerCuadro = true;
  /** Distancia de frenado y radio de giro del grafo probado: no cambian mientras se maneja, se calculan una vez. */
  private readonly cifrasEstimadas: Cifra[];

  constructor(
    private readonly grafo: GrafoVehiculo,
    private readonly def: BuscarDef,
    private readonly escenario: EscenarioMundo,
    private readonly escena: Escena,
    private readonly avisar: (texto: string) => void,
  ) {
    this.grafo = structuredClone(grafo);
    this.sim = new SimulacionVehiculo(this.grafo, def, escenario);
    this.cifrasEstimadas = cifrasEstimadasHUD(this.grafo, def);
    this.carga = cargasIniciales(this.grafo, def);
    const total = Object.values(this.carga).reduce((s, x) => s + x, 0);
    this.balance = { produccionW: 0, consumoW: 0, faltanteW: 0, cargaWh: { ...this.carga }, cargaTotalWh: total, capacidadTotalWh: total };
    escena.entrarManejo(this.grafo, def, (uid) => this.sim.cuerpoDe(uid));
  }

  fijarAcciones(a: AccionesEntrada): void {
    this.acciones = a;
    if (a.pulsados.reiniciar) {
      this.sim.reaparecer();
      this.escena.entrarManejo(this.grafo, this.def, (uid) => this.sim.cuerpoDe(uid));
      this.primerCuadro = true;
    }
  }

  avanzar(dt: number): void {
    if (!this.acciones) return;
    const ordenes = generarOrdenes(this.acciones, this.grafo, this.def, this.paso++);
    const r = repartirEnergia(this.grafo, this.def, ordenes, this.carga, dt);
    this.carga = r.cargaWh;
    this.balance = r.balance;
    const res = this.sim.avanzar(ordenes, r.reparto);
    this.telemetria = res.telemetria;
    for (const a of res.avisos) {
      if (TEXTO_AVISO[a]) this.avisar(TEXTO_AVISO[a]);
      if (a !== 'paso-lento') {
        this.escena.entrarManejo(this.grafo, this.def, (uid) => this.sim.cuerpoDe(uid));
        this.primerCuadro = true;
      }
    }
  }

  dibujar(alfa: number, dt: number): void {
    const ids = new Set<number>();
    for (const p of this.grafo.piezas) {
      const id = this.sim.cuerpoDe(p.uid);
      if (id !== undefined) ids.add(id);
    }
    for (const id of ids) {
      const pose = this.sim.poseInterpolada(id, alfa);
      if (pose) this.escena.moverCuerpo(id, pose.posicion, pose.rotacion);
    }
    const chasis = this.sim.poseInterpolada(this.sim.idChasis, alfa);
    if (chasis) {
      this.escena.seguir(chasis.posicion, chasis.rotacion, dt, this.primerCuadro);
      this.primerCuadro = false;
    }
    this.escena.fijarCielo(condicionesEn(this.escenario, this.telemetria.altitudM).colorCielo);
  }

  /** Cifras del HUD, cada una con unidad y qué la mueve: velocidad, energía y fluidez se miden; frenado y giro son estimadas (≈). */
  cifrasHUD(fps: number): Cifra[] {
    return [
      { nombre: 'Velocidad', valor: this.telemetria.velocidadKmh, unidad: 'km/h', estimada: false, decimales: 0, queLaMueve: 'Sube al acelerar y con más potencia; baja con masa, arrastre, cuesta y freno.' },
      { nombre: 'Energía', valor: this.balance.cargaTotalWh, unidad: 'Wh', estimada: false, decimales: 1, queLaMueve: 'Baja al acelerar (el motor consume); sube con más capacidad de batería.' },
      { nombre: 'Fluidez', valor: fps, unidad: 'FPS', estimada: false, decimales: 0, queLaMueve: 'Baja con más piezas y efectos; sube en un equipo más rápido.' },
      ...this.cifrasEstimadas,
    ];
  }

  salir(): void {
    this.sim.liberar();
    this.escena.salirManejo();
  }
}
