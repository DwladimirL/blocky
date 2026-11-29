// Ayudas de las pruebas del carro: un banco que maneja la simulación de paso fijo con las acciones abstractas.
import { Quaternion, Vector3 } from 'three';
import { cargarCatalogo } from '../../../src/catalogo';
import { accionesVacias } from '../../../src/contratos/entrada';
import { CARRO_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { EscenarioMundo } from '../../../src/contratos/mundo';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { cargasIniciales, repartirEnergia } from '../../../src/energia/red';
import type { ResultadoPaso } from '../../../src/fisica/simulacion';
import { iniciarRapier, SimulacionVehiculo } from '../../../src/fisica/simulacion';
import { generarOrdenes } from '../../../src/manejo/ordenes';
import { SUELO_CON_RAMPA } from '../../../src/mundo/escenarios';

export const catalogo = cargarCatalogo();
export const def = catalogo.obtener;
export { CARRO_EJEMPLO };

/** Suelo plano enorme para medir velocidad, frenado y giro sin rampas ni bordes. */
export const ESCENARIO_PLANO: EscenarioMundo = {
  id: 'plano-prueba',
  nombre: 'Suelo plano de prueba',
  geometria: [{ id: 'suelo', tipo: 'suelo', posicion: [0, -0.5, 0], medidas: [6000, 1, 6000], rotacion: [0, 0, 0], friccion: 1 }],
  apariciones: [{ id: 'inicio', posicion: [0, 0, 0], rumboGrados: 0 }],
  franjasAltitud: SUELO_CON_RAMPA.franjasAltitud,
  limites: { radioM: 2900, alturaMinM: -20 },
};

/**
 * Un carro de `filas` filas de 2 bloques (chasis de 1 m de ancho y `filas × 0,5` m de largo), 4 ruedas en las
 * esquinas, un motor y una batería con cable: para probar con distancias entre ejes distintas a las del carro de ejemplo.
 */
export function carroDeFilas(filas: number): GrafoVehiculo {
  const piezas: GrafoVehiculo['piezas'] = [];
  const uniones: GrafoVehiculo['uniones'] = [];
  const zDe = (i: number) => ((filas - 1) / 2 - i) * 0.5; // fila 0 al frente (Z mayor)
  const fija = (uid: string, a: string, pa: string, b: string, pb: string) => uniones.push({ uid, tipo: 'fija', a: { pieza: a, punto: pa }, b: { pieza: b, punto: pb } });
  for (let i = 0; i < filas; i++) {
    for (const [lado, x] of [['i', 0.25], ['d', -0.25]] as const) {
      piezas.push({ uid: `b${i}${lado}`, tipo: 'bloque', posicion: [x, 0.25, zDe(i)], rotacion: [0, 0, 0], enGrilla: true });
    }
    fija(`ux${i}`, `b${i}i`, 'x-', `b${i}d`, 'x+');
    if (i > 0) {
      fija(`uzi${i}`, `b${i - 1}i`, 'z-', `b${i}i`, 'z+');
      fija(`uzd${i}`, `b${i - 1}d`, 'z-', `b${i}d`, 'z+');
    }
  }
  const rueda = (uid: string, x: number, z: number, giro: number, bloque: string, punto: string) => {
    piezas.push({ uid, tipo: 'rueda', posicion: [x, 0.25, z], rotacion: [0, giro, 0], enGrilla: true });
    uniones.push({ uid: `u-${uid}`, tipo: 'bisagra', a: { pieza: bloque, punto }, b: { pieza: uid, punto: 'eje' } });
  };
  rueda('r1', 0.625, zDe(0), 180, 'b0i', 'x+');
  rueda('r2', -0.625, zDe(0), 0, 'b0d', 'x-');
  rueda('r3', 0.625, zDe(filas - 1), 180, `b${filas - 1}i`, 'x+');
  rueda('r4', -0.625, zDe(filas - 1), 0, `b${filas - 1}d`, 'x-');
  const m = Math.floor(filas / 2);
  piezas.push({ uid: 'm1', tipo: 'motor-electrico', posicion: [-0.25, 0.65, zDe(m)], rotacion: [0, 0, 0], enGrilla: true });
  piezas.push({ uid: 'e1', tipo: 'bateria', posicion: [0.25, 0.625, zDe(m)], rotacion: [0, 0, 0], enGrilla: true });
  fija('um', `b${m}d`, 'y+', 'm1', 'base');
  fija('ue', `b${m}i`, 'y+', 'e1', 'base');
  const controles: GrafoVehiculo['controles'] = [{ pieza: 'm1', accion: 'acelerar', invertir: false }];
  for (const r of ['r1', 'r2', 'r3', 'r4']) for (const accion of ['acelerar', 'girar', 'frenar'] as const) controles.push({ pieza: r, accion, invertir: false });
  return { nombre: `Carro de ${filas} filas`, piezas, uniones, cables: [{ uid: 'c1', desde: 'e1', hasta: 'm1' }], controles };
}

export interface Mando {
  acelerar?: number;
  girar?: number;
  frenar?: boolean;
}

export class Banco {
  readonly sim: SimulacionVehiculo;
  private carga: Record<string, number>;
  private n = 0;
  ultimo!: ResultadoPaso;

  constructor(
    readonly grafo: GrafoVehiculo = CARRO_EJEMPLO,
    readonly escenario: EscenarioMundo = SUELO_CON_RAMPA,
  ) {
    this.sim = new SimulacionVehiculo(grafo, def, escenario);
    this.carga = cargasIniciales(grafo, def);
  }

  /** Avanza `pasos` pasos de 1/60 s con un mando fijo, o con una función que lo calcula en cada paso. */
  correr(pasos: number, mando: Mando | ((r: ResultadoPaso | undefined, i: number) => Mando), alPaso?: (r: ResultadoPaso, i: number) => void): ResultadoPaso {
    for (let i = 0; i < pasos; i++) {
      const m = typeof mando === 'function' ? mando(this.ultimo, i) : mando;
      const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' }, this.n);
      a.ejes.acelerar = m.acelerar ?? 0;
      a.ejes.girar = m.girar ?? 0;
      a.botones.frenar = m.frenar ?? false;
      const o = generarOrdenes(a, this.grafo, def, this.n++);
      const r = repartirEnergia(this.grafo, def, o, this.carga, 1 / 60);
      this.carga = r.cargaWh;
      this.ultimo = this.sim.avanzar(o, r.reparto);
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

  /** Velocidad hacia adelante del carro, en m/s (con su giro). */
  get velAdelante(): number {
    const q = new Quaternion(...this.chasis.rotacion);
    const adelante = new Vector3(0, 0, 1).applyQuaternion(q);
    return new Vector3(...this.chasis.velocidadLineal).dot(adelante);
  }

  get rapidez(): number {
    return new Vector3(...this.chasis.velocidadLineal).length();
  }

  liberar(): void {
    this.sim.liberar();
  }
}

export { iniciarRapier };
