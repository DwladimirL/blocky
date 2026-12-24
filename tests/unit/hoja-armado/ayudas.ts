// Ayudas de BL-T17-HOJA (D-154): vehículos con motores armados a mano, para probar la hoja, el combustible y la marcha juntos.
import { cargarCatalogo, CATALOGO_F13 } from '../../../src/catalogo';
import type { Vec3 } from '../../../src/contratos/comunes';
import { accionesVacias } from '../../../src/contratos/entrada';
import { CARRO_EJEMPLO, primerMotor } from '../../../src/contratos/ejemplos';
import type { EscenarioMundo } from '../../../src/contratos/mundo';
import type { GrafoVehiculo, PiezaColocada, Union } from '../../../src/contratos/vehiculo';
import { SesionPrueba } from '../../../src/manejo/prueba';
import { BANCO, SUELO_CON_RAMPA } from '../../../src/mundo/escenarios';
import { calcularHoja } from '../../../src/stats/calculo';
import { escenaMuda } from '../repeticion/ayudas';

export const def = cargarCatalogo(CATALOGO_F13).obtener;
export const PASO_S = 1 / 60;

/** El carro de ejemplo sin su motor eléctrico ni su batería. */
export function carroSinMotor(): GrafoVehiculo {
  const c = structuredClone(CARRO_EJEMPLO);
  const fuera = new Set(['m1', 'e1']);
  return {
    ...c,
    piezas: c.piezas.filter((p) => !fuera.has(p.uid)),
    uniones: c.uniones.filter((u) => !fuera.has(u.a.pieza) && !fuera.has(u.b.pieza)),
    cables: c.cables.filter((k) => !fuera.has(k.desde) && !fuera.has(k.hasta)),
    controles: c.controles.filter((k) => !fuera.has(k.pieza)),
  };
}

/** `carro` con un motor armado encima, corrido `[x, y, z]` y con sus uid con `prefijo`, fijo al chasis (`b3`) por su bancada (`b1`). */
export function conMotor(carro: GrafoVehiculo, motor: GrafoVehiculo, prefijo = 'a', corrimiento: Vec3 = [0, 0.5, 0]): GrafoVehiculo {
  const uid = (u: string) => `${prefijo}${u}`;
  const mover = (v: Vec3): Vec3 => [v[0] + corrimiento[0], v[1] + corrimiento[1], v[2] + corrimiento[2]];
  const piezas = motor.piezas.map((p) => ({ ...structuredClone(p), uid: uid(p.uid), posicion: mover(p.posicion) }));
  const uniones = motor.uniones.map((u): Union => ({ ...structuredClone(u), uid: uid(u.uid), a: { ...u.a, pieza: uid(u.a.pieza) }, b: { ...u.b, pieza: uid(u.b.pieza) }, ...(u.ancla ? { ancla: mover(u.ancla) } : {}) }));
  return {
    ...carro,
    nombre: 'Carro con motor armado',
    piezas: [...carro.piezas, ...piezas],
    uniones: [...carro.uniones, ...uniones, { uid: uid('fijo'), tipo: 'fija', a: { pieza: 'b3', punto: 'y+' }, b: { pieza: uid('b1'), punto: 'y-' } }],
    cables: [...carro.cables, ...motor.cables.map((c) => ({ uid: uid(c.uid), desde: uid(c.desde), hasta: uid(c.hasta) }))],
    controles: [...carro.controles, ...motor.controles.map((c) => ({ ...c, pieza: uid(c.pieza) }))],
  };
}

/** El carro con «Mi primer motor»: `con` tanque con cable, `sin-tanque`, o con el tanque `sin-cable`. */
export function carroArmado(caso: 'con' | 'sin-tanque' | 'sin-cable' = 'con'): GrafoVehiculo {
  const g = conMotor(carroSinMotor(), primerMotor(caso === 'sin-tanque' ? { sinTanque: true } : {}));
  return caso === 'sin-cable' ? { ...g, cables: [] } : g;
}

/** Un motor armado de `n` cilindros en línea sobre un solo cigüeñal (cada uno con codo, biela y pistón), con bloques de bancada hasta `piezas` piezas. */
export function motorEnLinea(n: number, piezas: number): GrafoVehiculo {
  const g = primerMotor();
  const base = Object.fromEntries(g.piezas.map((p) => [p.uid, p])) as Record<string, PiezaColocada>;
  for (let i = 1; i < n; i++) {
    const dx = 0.16 * i;
    const nueva = (uid: string) => g.piezas.push({ ...structuredClone(base[uid]!), uid: `${uid}_${i}`, nombre: `${base[uid]!.nombre} ${i + 1}`, posicion: [base[uid]!.posicion[0] + dx, base[uid]!.posicion[1], base[uid]!.posicion[2]] });
    for (const uid of ['c1', 'd1', 'p1', 'k1']) nueva(uid);
    for (const u of g.uniones.filter((x) => ['u4', 'u5', 'u6'].includes(x.uid)))
      g.uniones.push({ ...structuredClone(u), uid: `${u.uid}_${i}`, a: { ...u.a, pieza: `${u.a.pieza}_${i}` }, b: { ...u.b, pieza: `${u.b.pieza}_${i}` }, ancla: [u.ancla![0] + dx, u.ancla![1], u.ancla![2]] });
    const previa = i === 1 ? '' : `_${i - 1}`;
    g.uniones.push({ uid: `cig_${i}`, tipo: 'fija', a: { pieza: `c1${previa}`, punto: 'x+' }, b: { pieza: `c1_${i}`, punto: 'x-' } }, { uid: `cul_${i}`, tipo: 'fija', a: { pieza: `k1${previa}`, punto: 'x+' }, b: { pieza: `k1_${i}`, punto: 'x-' } });
    g.cables.push({ uid: `cab_${i}`, desde: 't1', hasta: `k1_${i}` });
    g.controles.push({ pieza: `k1_${i}`, accion: 'acelerar', invertir: false });
  }
  return rellenar(g, 'b1', piezas);
}

/** Suma bloques fijos en columna detrás de la pieza `a` hasta que el grafo tenga `piezas` piezas. */
export function rellenar(g: GrafoVehiculo, a: string, piezas: number): GrafoVehiculo {
  let previa = a;
  const [x, y, z] = g.piezas.find((p) => p.uid === a)!.posicion;
  for (let i = 1; g.piezas.length < piezas; i++) {
    const uid = `relleno${i}`;
    g.piezas.push({ uid, tipo: 'bloque', posicion: [x, y + 0.5 * Math.floor(i / 8), z - 0.5 * (1 + (i % 8))], rotacion: [0, 0, 0], enGrilla: true });
    g.uniones.push({ uid: `urelleno${i}`, tipo: 'fija', a: { pieza: previa, punto: 'z-' }, b: { pieza: uid, punto: 'z+' } });
    previa = uid;
  }
  return g;
}

/** El vehículo de la medida de ritmo (`D-155`): 100 piezas en total, con un motor armado de 4 cilindros y 40 piezas (o sin él, con 60). */
export const vehiculoGrande = (conMotorArmado = true): GrafoVehiculo => {
  const carro = rellenar(structuredClone(CARRO_EJEMPLO), 'b3', 60);
  return conMotorArmado ? conMotor(carro, motorEnLinea(4, 40)) : carro;
};

export interface Corrida {
  sesion: SesionPrueba;
  /** Velocidad al terminar, en km/h. */
  kmh: number;
  /** Lo que gastó, en L. */
  gastoL: number;
  avisos: string[];
}

/** Una prueba de `segundos` con `SesionPrueba`, a `acelerar` (0 a 1). `cadaPaso` corre tras cada paso. */
export function correr(g: GrafoVehiculo, segundos: number, o: { acelerar?: number; buscar?: typeof def; escenario?: EscenarioMundo; cadaPaso?: (s: SesionPrueba, i: number) => void } = {}): Corrida {
  const avisos: string[] = [];
  const sesion = new SesionPrueba(g, o.buscar ?? def, o.escenario ?? SUELO_CON_RAMPA, escenaMuda, (t) => avisos.push(t), {});
  const inicial = sesion.balanceCombustible.litrosTotal;
  const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
  a.ejes.acelerar = o.acelerar ?? 1;
  sesion.fijarAcciones(a);
  for (let i = 0; i < Math.round(segundos / PASO_S); i++) {
    sesion.avanzar(PASO_S);
    o.cadaPaso?.(sesion, i);
  }
  return { sesion, kmh: sesion.telemetria.velocidadKmh, gastoL: inicial - sesion.balanceCombustible.litrosTotal, avisos };
}

/** El catálogo con el tanque de combustible de `litros` L, para que se vacíe en segundos. */
export const conTanqueDe = (litros: number): typeof def => (tipo) => {
  const d = def(tipo);
  return d?.combustible ? { ...d, combustible: { ...d.combustible, capacidadL: litros } } : d;
};

/** `g` con un motor de cilindros de catálogo (`uid`) fijo al chasis, con control de acelerar y con cable al tanque `tanque` (null: sin cable). */
export function conMotorDeCatalogo(g: GrafoVehiculo, tanque: string | null, uid = 'mc'): GrafoVehiculo {
  const [x, y, z] = g.piezas.find((p) => p.uid === 'b3')!.posicion;
  return {
    ...g,
    piezas: [...g.piezas, { uid, tipo: 'motor-cilindros', posicion: [x, y + 0.5, z + 1], rotacion: [0, 0, 0], enGrilla: true }],
    uniones: [...g.uniones, { uid: `u${uid}`, tipo: 'fija', a: { pieza: 'b3', punto: 'z+' }, b: { pieza: uid, punto: 'z-' } }],
    cables: tanque ? [...g.cables, { uid: `c${uid}`, desde: tanque, hasta: uid }] : g.cables,
    controles: [...g.controles, { pieza: uid, accion: 'acelerar', invertir: false }],
  };
}

/** Lo que se compara de un vehículo entre versiones: su hoja (valor o motivo) y su recorrido de `segundos` a fondo. `fijos/antes.json` salió de esta función en fd1cbca. */
export function retrato(g: GrafoVehiculo, segundos = 3): { hoja: Record<string, number | string>; kmh: number; posicion: number[]; gastoL: number } {
  const { sesion, kmh, gastoL } = correr(g, segundos, { escenario: g.anclaBanco ? BANCO : SUELO_CON_RAMPA });
  const p = sesion.sim.poseInterpolada(sesion.sim.idChasis, 1)!.posicion;
  const hoja = Object.fromEntries(Object.entries(calcularHoja(g, def)).map(([k, c]) => [k, c.valor ?? c.motivo ?? '—']));
  sesion.salir();
  return { hoja, kmh, posicion: [p.x, p.y, p.z], gastoL };
}
