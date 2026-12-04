// Ayudas de las pruebas de actuadores: un banco de paso fijo que manda órdenes `actuador` y reparte la energía, y grafos pequeños (puerta, brazo, pistón, alerón).
import { Quaternion, Vector3 } from 'three';
import { cargarCatalogo } from '../../../src/catalogo';
import { accionesVacias, BOTONES_GRUPO } from '../../../src/contratos/entrada';
import { CARRO_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { EscenarioMundo } from '../../../src/contratos/mundo';
import type { OrdenesPiezas } from '../../../src/contratos/ordenes';
import type { GrafoVehiculo, PiezaColocada, Union } from '../../../src/contratos/vehiculo';
import { cargasIniciales, repartirEnergia } from '../../../src/energia/red';
import type { ResultadoPaso } from '../../../src/fisica/simulacion';
import { iniciarRapier, SimulacionVehiculo } from '../../../src/fisica/simulacion';
import { MandoActuadores } from '../../../src/manejo/actuadores';
import { generarOrdenes } from '../../../src/manejo/ordenes';
import { SUELO_CON_RAMPA } from '../../../src/mundo/escenarios';
import type { AvisoActuador, EstadoActuadorFisica } from '../../../src/fisica/actuadores';

export const catalogo = cargarCatalogo();
export const def = catalogo.obtener;
export { iniciarRapier, CARRO_EJEMPLO };
export const DT = 1 / 60;

/** Suelo plano enorme, con una caja de pared opcional. */
export function suelo(extra: EscenarioMundo['geometria'] = []): EscenarioMundo {
  return {
    id: 'plano-actuadores',
    nombre: 'Suelo plano de prueba',
    geometria: [{ id: 'suelo', tipo: 'suelo', posicion: [0, -0.5, 0], medidas: [6000, 1, 6000], rotacion: [0, 0, 0], friccion: 1 }, ...extra],
    apariciones: [{ id: 'inicio', posicion: [0, 0, 0], rumboGrados: 0 }],
    franjasAltitud: SUELO_CON_RAMPA.franjasAltitud,
    limites: { radioM: 2900, alturaMinM: -20 },
  };
}

export const fija = (uid: string, a: string, pa: string, b: string, pb: string): Union => ({ uid, tipo: 'fija', a: { pieza: a, punto: pa }, b: { pieza: b, punto: pb } });

export type Objetivos = Record<string, number | undefined>;

/** Un vehículo en la física con su energía: `paso` manda a cada actuador al objetivo dado (sin objetivo, lo sostiene). */
export class Mesa {
  readonly sim: SimulacionVehiculo;
  private carga: Record<string, number>;
  private n = 0;
  ultimo!: ResultadoPaso;
  avisos: string[] = [];
  avisosActuador: AvisoActuador[] = [];

  constructor(
    readonly grafo: GrafoVehiculo,
    readonly escenario: EscenarioMundo = suelo(),
    opciones: { mecanismosEnVivo?: boolean } = {},
  ) {
    this.sim = new SimulacionVehiculo(grafo, def, escenario, opciones);
    this.carga = cargasIniciales(grafo, def);
  }

  /** Órdenes de actuador (con `demandaW` = su consumo si se mueve) más las de manejo de siempre. */
  private ordenes(objetivos: Objetivos, acelerar: number): OrdenesPiezas {
    const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' }, this.n);
    a.ejes.acelerar = acelerar;
    const base = generarOrdenes(a, this.grafo, def, this.n++);
    for (const [uid, objetivo] of Object.entries(objetivos)) {
      if (objetivo === undefined) continue;
      const p = this.grafo.piezas.find((x) => x.uid === uid)!;
      const consumo = def(p.tipo)!.actuador!.consumoW;
      base.ordenes.push({ pieza: uid, tipo: 'actuador', intensidad: 1, demandaW: consumo, objetivo });
    }
    base.demandaTotalW = base.ordenes.reduce((s, o) => s + o.demandaW, 0);
    return base;
  }

  paso(objetivos: Objetivos = {}, acelerar = 0): ResultadoPaso {
    const o = this.ordenes(objetivos, acelerar);
    const r = repartirEnergia(this.grafo, def, o, this.carga, DT);
    this.carga = r.cargaWh;
    this.ultimo = this.sim.avanzar(o, r.reparto);
    this.avisos.push(...this.ultimo.avisos);
    this.avisosActuador.push(...this.ultimo.avisosActuador);
    return this.ultimo;
  }

  correr(pasos: number, objetivos: Objetivos = {}, acelerar = 0, alPaso?: (r: ResultadoPaso, i: number) => void): ResultadoPaso {
    for (let i = 0; i < pasos; i++) {
      this.paso(objetivos, acelerar);
      alPaso?.(this.ultimo, i);
    }
    return this.ultimo;
  }

  actuador(uid: string): EstadoActuadorFisica {
    return this.ultimo.telemetria.actuadores!.find((a) => a.uid === uid) as EstadoActuadorFisica;
  }

  cuerpoDe(pieza: string) {
    const id = this.sim.cuerpoDe(pieza)!;
    return this.ultimo.estado.cuerpos.find((c) => c.id === id)!;
  }

  get velAdelante(): number {
    const c = this.cuerpoDe(this.sim.idChasis === undefined ? 'b1' : 'b1');
    return new Vector3(...c.velocidadLineal).dot(new Vector3(0, 0, 1).applyQuaternion(new Quaternion(...c.rotacion)));
  }

  liberar(): void {
    this.sim.liberar();
  }
}

/** El carro de ejemplo con piezas de más (y sus uniones y cables). */
export function carroCon(piezas: PiezaColocada[], uniones: Union[], cables: GrafoVehiculo['cables'] = []): GrafoVehiculo {
  const g = structuredClone(CARRO_EJEMPLO);
  g.piezas.push(...piezas);
  g.uniones.push(...uniones);
  g.cables.push(...cables);
  return g;
}

/**
 * Un brazo sobre el carro: una bisagra con motor con su eje a lo largo de X (la gira hacia arriba con ángulos positivos la parte de atrás) y una carga
 * de `lado` m de arista, de `material`, a 0,5 m detrás del eje. Con la carga de madera de 0,5 m (75 kg) pide 368 N·m en horizontal; con la de 25 kg, 123 N·m.
 */
export function carroConBrazo(opciones: { material?: 'madera' | 'aluminio' | 'acero'; densidad?: number; conCable?: boolean; activo?: number } = {}): GrafoVehiculo {
  const carga: PiezaColocada = { uid: 'c1', tipo: 'bloque', posicion: [-0.25, 0.625, -1.0], rotacion: [0, 0, 0], enGrilla: true };
  if (opciones.material) carga.material = opciones.material;
  if (opciones.densidad !== undefined) carga.parametros = { escala: [1, 1, 1], densidadKgM3: opciones.densidad, ahusado: 0 };
  return carroCon(
    [
      { uid: 'a1', tipo: 'bisagra-motor', posicion: [-0.25, 0.625, -0.5], rotacion: [0, 0, -90], enGrilla: true, actuador: { grupo: 1, modo: 'alternar', reposo: 0, activo: opciones.activo ?? 60 } },
      carga,
    ],
    [fija('ua1', 'b6', 'y+', 'a1', 'base'), fija('ua2', 'a1', 'salida', 'c1', 'z+')],
    opciones.conCable === false ? [] : [{ uid: 'cb1', desde: 'e1', hasta: 'a1' }],
  );
}

/** Como la sesión de prueba, sin pantalla: botones de grupo → `MandoActuadores` → órdenes → energía → física. Un «cuadro» es una lectura de la entrada y varios pasos de física. */
export class Manejo {
  readonly sim: SimulacionVehiculo;
  readonly mando = new MandoActuadores();
  private carga: Record<string, number>;
  private n = 0;
  private cuadroN = 0;
  ultimo!: ResultadoPaso;
  avisos: string[] = [];
  avisosActuador: AvisoActuador[] = [];

  constructor(
    readonly grafo: GrafoVehiculo,
    readonly escenario: EscenarioMundo = suelo(),
    opciones: { mecanismosEnVivo?: boolean } = {},
  ) {
    this.sim = new SimulacionVehiculo(grafo, def, escenario, opciones);
    this.carga = cargasIniciales(grafo, def);
  }

  /** Carga de la batería `uid` en Wh. */
  cargaWh(uid: string): number {
    return this.carga[uid] ?? 0;
  }

  /** Un cuadro de entrada con `pulsar` (flanco: botones de grupo que bajan en este cuadro) y `mantener` (botones sostenidos), y `pasos` pasos de física. */
  cuadro(opciones: { pulsar?: number[]; mantener?: number[]; acelerar?: number } = {}, pasos = 1): ResultadoPaso {
    const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' }, this.cuadroN++);
    a.ejes.acelerar = opciones.acelerar ?? 0;
    for (const g of opciones.pulsar ?? []) {
      a.pulsados[BOTONES_GRUPO[g - 1]!] = true;
      a.botones[BOTONES_GRUPO[g - 1]!] = true;
    }
    for (const g of opciones.mantener ?? []) a.botones[BOTONES_GRUPO[g - 1]!] = true;
    this.mando.procesar(a, this.grafo, def);
    for (let i = 0; i < pasos; i++) {
      const o = generarOrdenes(a, this.grafo, def, this.n++, this.mando);
      const r = repartirEnergia(this.grafo, def, o, this.carga, DT);
      this.carga = r.cargaWh;
      this.ultimo = this.sim.avanzar(o, r.reparto);
      this.mando.registrarEstado(this.ultimo.telemetria.actuadores);
      this.avisos.push(...this.ultimo.avisos);
      this.avisosActuador.push(...this.ultimo.avisosActuador);
    }
    return this.ultimo;
  }

  /** `cuadros` cuadros sin tocar ningún botón (cada uno con 1 paso). */
  esperar(pasos: number, opciones: { mantener?: number[]; acelerar?: number } = {}): ResultadoPaso {
    return this.cuadro(opciones, pasos);
  }

  actuador(uid: string): EstadoActuadorFisica {
    return this.ultimo.telemetria.actuadores!.find((a) => a.uid === uid) as EstadoActuadorFisica;
  }

  cuerpoDe(pieza: string) {
    const id = this.sim.cuerpoDe(pieza)!;
    return this.ultimo.estado.cuerpos.find((c) => c.id === id)!;
  }

  liberar(): void {
    this.sim.liberar();
  }
}
