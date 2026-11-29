// Ayudas de las pruebas del cohete: un cohete de referencia, y un banco que lo vuela con pasos fijos y las acciones abstractas.
import { cargarCatalogo } from '../../../src/catalogo';
import { accionesVacias } from '../../../src/contratos/entrada';
import type { EscenarioMundo } from '../../../src/contratos/mundo';
import type { GrafoVehiculo, PiezaColocada, Union } from '../../../src/contratos/vehiculo';
import type { Uid } from '../../../src/contratos/comunes';
import type { EstadoFisico, Telemetria } from '../../../src/contratos/fisica';
import { cargasIniciales, repartirEnergia } from '../../../src/energia/red';
import type { ResultadoPaso } from '../../../src/fisica/simulacion';
import { iniciarRapier, SimulacionVehiculo } from '../../../src/fisica/simulacion';
import { generarOrdenes, generarOrdenesVuelo } from '../../../src/manejo/ordenes';
import { PLATAFORMA_LANZAMIENTO } from '../../../src/mundo/escenarios';
import type { BuscarDef } from '../../../src/vehiculo/geometria';
import { Quaternion, Vector3 } from 'three';

export const catalogo = cargarCatalogo();
export const def: BuscarDef = catalogo.obtener;
export { iniciarRapier, PLATAFORMA_LANZAMIENTO };

export interface OpcionesCohete {
  /** Baterías: 0, 1 o 2 (cada una en una columna lateral). Con 2, la energía y la salida bastan para el propulsor a pleno. */
  baterias?: 0 | 1 | 2;
  /** Aletas: 4 (las dos de cada eje), o ninguna. */
  aletas?: 0 | 4;
  cono?: boolean;
  /** Ahusado del cono, de 0 a 0,9. */
  ahusado?: number;
  /** Más propulsores en fila no: un solo propulsor central. Con `false`, sin propulsor. */
  propulsor?: boolean;
  /** Controles asignados al propulsor. */
  controles?: ('empujar' | 'cabeceo' | 'guinada')[];
  /** Bloques extra en la columna central (para subir la masa y bajar el empuje/peso). */
  bloquesExtra?: number;
}

/**
 * Un cohete de referencia, de pie (el eje de empuje es +Y): propulsor abajo, tres bloques, un cono; dos columnas laterales con una
 * batería cada una; cuatro aletas abajo (dos en X y dos en Z). Todo con uniones fijas: un solo cuerpo. Con dos baterías, pesa unos 250 kg
 * y empuja 4000 N: empuje/peso ≈ 1,6.
 */
export function cohete(o: OpcionesCohete = {}): GrafoVehiculo {
  const { baterias = 2, aletas = 4, cono = true, ahusado = 0.9, propulsor = true, controles = ['empujar', 'cabeceo', 'guinada'], bloquesExtra = 0 } = o;
  const piezas: PiezaColocada[] = [];
  const uniones: Union[] = [];
  const pieza = (uid: string, tipo: string, posicion: [number, number, number], rotacion: [number, number, number] = [0, 0, 0], parametros?: PiezaColocada['parametros']) =>
    piezas.push({ uid, tipo, posicion, rotacion, enGrilla: true, ...(parametros ? { parametros } : {}) });
  const fija = (uid: string, a: string, pa: string, b: string, pb: string) => uniones.push({ uid, tipo: 'fija', a: { pieza: a, punto: pa }, b: { pieza: b, punto: pb } });

  let alto = 0;
  if (propulsor) {
    pieza('p1', 'propulsor', [0, 0.25, 0]);
    alto = 0.5;
  }
  const columna = 3 + bloquesExtra;
  let anterior = propulsor ? 'p1' : '';
  for (let i = 0; i < columna; i++) {
    const uid = `b${i + 1}`;
    pieza(uid, 'bloque', [0, alto + 0.25, 0]);
    if (anterior) fija(`u-${uid}`, anterior, anterior.startsWith('p') ? 'y+' : 'y+', uid, 'y-');
    anterior = uid;
    alto += 0.5;
  }
  if (cono) {
    pieza('c1', 'cono', [0, alto + 0.25, 0], [0, 0, 0], { escala: [1, 1, 1], ahusado, densidadKgM3: 150 });
    fija('u-c1', anterior, 'y+', 'c1', 'y-');
  }
  // Columnas laterales: un bloque a cada lado del primero, con una batería encima.
  const lados: [string, number][] = [['l1', 0.5], ['r1', -0.5]];
  const yBloque = (propulsor ? 0.5 : 0) + 0.25;
  lados.forEach(([uid, x], i) => {
    pieza(uid, 'bloque', [x, yBloque, 0]);
    fija(`u-${uid}`, 'b1', x > 0 ? 'x+' : 'x-', uid, x > 0 ? 'x-' : 'x+');
    if (i < baterias) {
      const e = `e${i + 1}`;
      pieza(e, 'bateria', [x, yBloque + 0.25 + 0.125, 0]);
      fija(`u-${e}`, uid, 'y+', e, 'base');
    }
  });
  const cables: GrafoVehiculo['cables'] = [];
  for (let i = 0; i < baterias; i++) cables.push({ uid: `cab${i + 1}`, desde: `e${i + 1}`, hasta: 'p1' });
  if (aletas === 4 && propulsor) {
    // Cuatro aletas en la cola, pegadas a los lados del propulsor: dos con la cara fina en Z y dos con la cara fina en X.
    pieza('a1', 'aleta', [0.45, 0.25, 0]);
    fija('u-a1', 'p1', 'x+', 'a1', 'x-');
    pieza('a2', 'aleta', [-0.45, 0.25, 0], [0, 180, 0]);
    fija('u-a2', 'p1', 'x-', 'a2', 'x-');
    pieza('a3', 'aleta', [0, 0.25, 0.45], [0, -90, 0]);
    fija('u-a3', 'p1', 'z+', 'a3', 'x-');
    pieza('a4', 'aleta', [0, 0.25, -0.45], [0, 90, 0]);
    fija('u-a4', 'p1', 'z-', 'a4', 'x-');
  }
  return { nombre: 'Cohete de referencia', piezas, uniones, cables, controles: propulsor ? controles.map((accion) => ({ pieza: 'p1', accion, invertir: false })) : [] };
}

export interface Mando {
  /** 0 a 1 (la tecla W o el joystick arriba). */
  empuje?: number;
  cabeceo?: number;
  guinada?: number;
}

export interface ResultadoBanco extends ResultadoPaso {
  carga: Record<Uid, number>;
}

/** Vuela un grafo con pasos fijos: cada paso arma las acciones, las órdenes, el reparto de energía y avanza la física. */
export class Banco {
  readonly sim: SimulacionVehiculo;
  carga: Record<Uid, number>;
  paso = 0;
  altitudMaxM = -Infinity;
  /** Lo que tardó cada llamada a `avanzar`, en ms (todo el paso: empuje, aire, Rapier y telemetría). */
  tiemposMs: number[] = [];
  avisos: string[] = [];
  ultimo!: ResultadoBanco;

  constructor(
    readonly grafo: GrafoVehiculo,
    readonly escenario: EscenarioMundo = PLATAFORMA_LANZAMIENTO,
    readonly definicion: BuscarDef = def,
    /** Fracción de la carga inicial de las baterías (0 a 1). */
    carga = 1,
  ) {
    this.sim = new SimulacionVehiculo(grafo, definicion, escenario);
    this.carga = Object.fromEntries(Object.entries(cargasIniciales(grafo, definicion)).map(([k, x]) => [k, x * carga]));
  }

  correr(pasos: number, mando: Mando | ((paso: number, e: EstadoFisico, t: Telemetria) => Mando) = {}, medir = false): ResultadoBanco {
    for (let i = 0; i < pasos; i++) {
      const m = typeof mando === 'function' ? mando(this.paso, this.ultimo?.estado ?? ({ cuerpos: [] } as unknown as EstadoFisico), this.ultimo?.telemetria ?? ({} as Telemetria)) : mando;
      const a = accionesVacias({ modo: 'manejo', vehiculo: 'cohete' });
      a.ejes.acelerar = m.empuje ?? 0;
      a.ejes.cabeceo = m.cabeceo ?? 0;
      a.ejes.guinada = m.guinada ?? 0;
      const ordenes = generarOrdenes(a, this.grafo, this.definicion, this.paso);
      const vuelo = generarOrdenesVuelo(a, this.grafo, this.definicion);
      const r = repartirEnergia(this.grafo, this.definicion, ordenes, this.carga, 1 / 60);
      this.carga = r.cargaWh;
      const t0 = performance.now();
      const res = this.sim.avanzar(ordenes, r.reparto, vuelo);
      if (medir) this.tiemposMs.push(performance.now() - t0);
      this.paso++;
      this.avisos.push(...res.avisos);
      this.altitudMaxM = Math.max(this.altitudMaxM, res.telemetria.altitudM);
      this.ultimo = { ...res, carga: this.carga };
    }
    return this.ultimo;
  }

  get chasis() {
    return this.ultimo.estado.cuerpos[this.sim.idChasis]!;
  }

  liberar(): void {
    this.sim.liberar();
  }
}

/**
 * Un piloto automático simple que mantiene el cohete derecho con el cabeceo y la guiñada (que piden velocidad de giro): corrige la
 * inclinación (la nariz fuera de la vertical) y, más despacio, la velocidad de lado. Es lo que haría un jugador atento; sirve para medir
 * el vuelo vertical sin que se tuerza.
 */
export function pilotoVertical(empuje = 1) {
  return (_paso: number, e: EstadoFisico): Mando => {
    const c = e.cuerpos?.find((x) => x.piezas.includes('p1'));
    if (!c) return { empuje };
    const q = new Quaternion(...c.rotacion);
    const n = new Vector3(0, 1, 0).applyQuaternion(q);
    const vl = c.velocidadLineal;
    const lim = (x: number, m = 1) => Math.max(-m, Math.min(m, x));
    const nzDeseada = lim(-0.06 * vl[2]!, 0.2);
    const nxDeseada = lim(-0.06 * vl[0]!, 0.2);
    return { empuje, cabeceo: lim(-4 * (n.z - nzDeseada)), guinada: lim(4 * (n.x - nxDeseada)) };
  };
}

/** Hacia dónde apunta la nariz del cohete (su +Y local) en el mundo. */
export function nariz(c: { rotacion: [number, number, number, number] }): Vector3 {
  return new Vector3(0, 1, 0).applyQuaternion(new Quaternion(...c.rotacion));
}

/** El mismo escenario con el vehículo apareciendo a `alturaM` y sin suelo cerca: para probar el aire y la gravedad a esa altitud. */
export function escenarioEnAltura(alturaM: number): EscenarioMundo {
  return {
    ...PLATAFORMA_LANZAMIENTO,
    id: `altura-${alturaM}`,
    apariciones: [{ id: 'inicio', posicion: [0, alturaM, 0], rumboGrados: 0 }],
  };
}

/** Pone al cohete inclinado `gradosX` sobre el eje X (la nariz hacia +Z si es positivo) y con esa velocidad, sin giro: para medir una fuerza en un estado conocido. */
export function ponerEstado(b: Banco, gradosX: number, velocidad: [number, number, number]): number {
  const q = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), (gradosX * Math.PI) / 180);
  let alturaCm = 0;
  b.sim.mundo.forEachRigidBody((r) => {
    if (!r.isDynamic()) return;
    r.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
    r.setLinvel({ x: velocidad[0], y: velocidad[1], z: velocidad[2] }, true);
    r.setAngvel({ x: 0, y: 0, z: 0 }, true);
    alturaCm = r.worldCom().y;
  });
  return alturaCm;
}
