// Ayudas de las pruebas del tren motriz: un banco de paso fijo con combustible, y grafos pequeños para probar el reparto con números.
import { Quaternion, Vector3 } from 'three';
import { CATALOGO_BASE, cargarCatalogo } from '../../../src/catalogo';
import type { CatalogoPiezas, DefinicionPieza } from '../../../src/contratos/catalogo';
import { VERSION_CATALOGO } from '../../../src/contratos/catalogo';
import { accionesVacias } from '../../../src/contratos/entrada';
import type { EscenarioMundo } from '../../../src/contratos/mundo';
import type { GrafoVehiculo, PiezaColocada, Union } from '../../../src/contratos/vehiculo';
import { litrosIniciales, repartirCombustible } from '../../../src/energia/combustible';
import { cargasIniciales, repartirEnergia } from '../../../src/energia/red';
import type { ResultadoPaso } from '../../../src/fisica/simulacion';
import { iniciarRapier, SimulacionVehiculo } from '../../../src/fisica/simulacion';
import { generarOrdenes } from '../../../src/manejo/ordenes';
import { SUELO_CON_RAMPA } from '../../../src/mundo/escenarios';
import type { BuscarDef } from '../../../src/vehiculo/geometria';

export { iniciarRapier };

/** Catálogo del juego con piezas de prueba extra (por ejemplo un eje que aguanta justo 100 N·m). */
export function catalogoCon(extra: DefinicionPieza[] = []): BuscarDef {
  const datos: CatalogoPiezas = { version: VERSION_CATALOGO, piezas: [...CATALOGO_BASE.piezas, ...extra] };
  return cargarCatalogo(datos).obtener;
}

export const def: BuscarDef = cargarCatalogo().obtener;

/** Suelo plano enorme para medir aceleración sin rampas ni bordes. */
export const ESCENARIO_PLANO: EscenarioMundo = {
  id: 'plano-prueba',
  nombre: 'Suelo plano de prueba',
  geometria: [{ id: 'suelo', tipo: 'suelo', posicion: [0, -0.5, 0], medidas: [6000, 1, 6000], rotacion: [0, 0, 0], friccion: 1 }],
  apariciones: [{ id: 'inicio', posicion: [0, 0, 0], rumboGrados: 0 }],
  franjasAltitud: SUELO_CON_RAMPA.franjasAltitud,
  limites: { radioM: 2900, alturaMinM: -20 },
};

export interface Mando {
  acelerar?: number;
  girar?: number;
  frenar?: boolean;
}

/** Maneja la simulación con las acciones abstractas, repartiendo energía y combustible cada paso, como la sesión de prueba. */
export class Banco {
  readonly sim: SimulacionVehiculo;
  private carga: Record<string, number>;
  private litros: Record<string, number>;
  private n = 0;
  ultimo!: ResultadoPaso;
  /** Los avisos de todos los pasos, en orden. */
  avisos: string[] = [];
  /** Combustible total de los tanques, en L. */
  get litrosTotal(): number {
    return Object.values(this.litros).reduce((s, x) => s + x, 0);
  }

  constructor(
    readonly grafo: GrafoVehiculo,
    readonly escenario: EscenarioMundo = ESCENARIO_PLANO,
    readonly buscar: BuscarDef = def,
    opciones: { litros?: Record<string, number> } = {},
  ) {
    this.sim = new SimulacionVehiculo(grafo, buscar, escenario);
    this.carga = cargasIniciales(grafo, buscar);
    this.litros = { ...litrosIniciales(grafo, buscar), ...opciones.litros };
  }

  correr(pasos: number, mando: Mando | ((r: ResultadoPaso | undefined, i: number) => Mando), alPaso?: (r: ResultadoPaso, i: number) => void): ResultadoPaso {
    for (let i = 0; i < pasos; i++) {
      const m = typeof mando === 'function' ? mando(this.ultimo, i) : mando;
      const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' }, this.n);
      a.ejes.acelerar = m.acelerar ?? 0;
      a.ejes.girar = m.girar ?? 0;
      a.botones.frenar = m.frenar ?? false;
      const o = generarOrdenes(a, this.grafo, this.buscar, this.n++);
      const r = repartirEnergia(this.grafo, this.buscar, o, this.carga, 1 / 60);
      this.carga = r.cargaWh;
      const cargas: Record<string, number> = {};
      for (const p of this.grafo.piezas) if (this.buscar(p.tipo)?.categoria === 'motor-cilindros') cargas[p.uid] = Math.abs(o.ordenes.find((x) => x.pieza === p.uid && x.tipo === 'acelerar')?.intensidad ?? 0);
      const c = repartirCombustible(this.grafo, this.buscar, this.litros, 1 / 60, { cargas });
      this.litros = c.litros;
      this.ultimo = this.sim.avanzar(o, { ...r.reparto, fraccionesCombustible: c.fracciones });
      this.avisos.push(...this.ultimo.avisos);
      alPaso?.(this.ultimo, i);
    }
    return this.ultimo;
  }

  get chasis() {
    const id = this.sim.idChasis;
    return this.ultimo.estado.cuerpos.find((c) => c.id === id)!;
  }

  get posicion(): Vector3 {
    return new Vector3(...this.chasis.posicion);
  }

  get velAdelante(): number {
    const q = new Quaternion(...this.chasis.rotacion);
    return new Vector3(...this.chasis.velocidadLineal).dot(new Vector3(0, 0, 1).applyQuaternion(q));
  }

  get rapidez(): number {
    return new Vector3(...this.chasis.velocidadLineal).length();
  }

  liberar(): void {
    this.sim.liberar();
  }
}

/** Los pasos que tarda un banco en llegar a `kmh` a fondo, o Infinity si no llega en `maxPasos`. Primero asienta la suspensión. */
export function pasosHasta(b: Banco, kmh: number, maxPasos = 60 * 40): number {
  b.correr(60, {});
  const objetivo = kmh / 3.6;
  for (let i = 0; i < maxPasos; i++) {
    b.correr(1, { acelerar: 1 });
    if (b.rapidez >= objetivo) return i + 1;
  }
  return Infinity;
}

// — Grafos pequeños para probar el reparto del par con números (sin Rapier) —

export interface Esbozo {
  piezas: Array<{ uid: string; tipo: string; material?: PiezaColocada['material'] }>;
  /** Pares [a, b] unidos; el punto es el que cada pieza declara (pasa `a.punto` y `b.punto` si importa la entrada de una caja). */
  uniones: Array<[string, string] | [string, string, string, string]>;
  cables?: Array<[string, string]>;
}

export function grafoDe(e: Esbozo): GrafoVehiculo {
  const uniones: Union[] = e.uniones.map((u, i) => ({ uid: `u${i}`, tipo: 'fija', a: { pieza: u[0], punto: u[2] ?? 'x+' }, b: { pieza: u[1], punto: u[3] ?? 'x-' } }));
  return {
    nombre: 'Esbozo',
    piezas: e.piezas.map((p, i) => ({ uid: p.uid, tipo: p.tipo, posicion: [i, 0, 0], rotacion: [0, 0, 0], enGrilla: false, ...(p.material ? { material: p.material } : {}) })),
    uniones,
    cables: (e.cables ?? []).map(([desde, hasta], i) => ({ uid: `c${i}`, desde, hasta })),
    controles: [],
  };
}
