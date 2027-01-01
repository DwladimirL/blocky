// Nodo `red-energia`, combustible (D-32): tanques en litros que alimentan motores de cilindros por paso.
// Aparte del reparto eléctrico (D-7), que no cambia: los motores eléctricos siguen con baterías.
// Un tanque y un motor se conectan con un cable, igual que una batería y un motor eléctrico.
import { calcularMotorCilindros, consumoConCargaLh } from '../catalogo/motor/calculo';
import type { ConfiguracionMotorCilindros, ResultadoMotorCilindros } from '../contratos/catalogo';
import type { Uid } from '../contratos/comunes';
import type { BalanceCombustible } from '../contratos/energia';
import type { GrafoVehiculo, PiezaColocada } from '../contratos/vehiculo';
import type { BuscarDef } from '../vehiculo/geometria';
import { motoresArmados } from '../vehiculo/reconocer-mecanismos';
import { cifrasDePieza, motivoSinFuerza } from '../motor-propio/puerto';
import { gruposPorCable } from './red';

export function esTanque(tipo: string, def: BuscarDef): boolean {
  return (def(tipo)?.combustible?.capacidadL ?? 0) > 0;
}

export function esMotorCilindros(tipo: string, def: BuscarDef): boolean {
  return def(tipo)?.categoria === 'motor-cilindros';
}

/** Combustible de cada tanque al empezar: lleno, en L. */
export function litrosIniciales(grafo: GrafoVehiculo, def: BuscarDef): Record<Uid, number> {
  const l: Record<Uid, number> = {};
  for (const p of grafo.piezas) {
    const cap = def(p.tipo)?.combustible?.capacidadL ?? 0;
    if (cap > 0) l[p.uid] = cap;
  }
  return l;
}

/**
 * La configuración con la que se calcula cada motor de cilindros del grafo: la que se pasa por uid; si falta, la que guarda la pieza
 * colocada (`PiezaColocada.motor`, con su mecánica de F6) cuando se da el `grafo`; si tampoco, la de su definición.
 */
export function configuracionDeMotor(tipo: string, def: BuscarDef, configs: Record<Uid, ConfiguracionMotorCilindros> | undefined, uid: Uid, grafo?: GrafoVehiculo): ConfiguracionMotorCilindros {
  return configs?.[uid] ?? grafo?.piezas.find((p) => p.uid === uid)?.motor ?? def(tipo)?.motorCilindros ?? { cilindros: [] };
}

/** Un motor que quema combustible (D-154): una pieza `motor-cilindros`, un motor armado a mano (D-63) o uno del taller de motores (F24, D-208). */
export interface MotorQueQuema {
  /** El de la pieza; en un armado, el de su primer cilindro (el mismo de `planTren`). */
  uid: Uid;
  /** Las piezas por donde le entra el combustible: la pieza misma, o cada cilindro del armado (le basta un tanque cableado a cualquiera). */
  entradas: Uid[];
  resultado: ResultadoMotorCilindros;
  armado: boolean;
}

/** Las cifras de cada motor armado ya calculadas: su configuración vive lo que vive el reconocimiento de su grafo (`motoresArmados`). */
const CIFRAS_ARMADO = new WeakMap<ConfiguracionMotorCilindros, ResultadoMotorCilindros>();

/** F24 (D-208): las cifras de un motor propio en la forma de las demás. El que no da fuerza (roto, sin encender o con su código sin bajar) no lleva cilindros: así no gasta. */
function resultadoPropio(p: PiezaColocada): ResultadoMotorCilindros {
  const c = cifrasDePieza(p);
  const motivoSinPar = motivoSinFuerza(p);
  return {
    // Los demás solo miran si hay alguno: los suyos viven en el taller de motores.
    cilindros: motivoSinPar === null ? [{ volumenCm3: c?.cilindradaCm3 } as never] : [],
    avisos: [],
    cilindradaCm3: c?.cilindradaCm3 ?? 0,
    parMaxNm: c?.parMaxNm ?? 0,
    potenciaKW: c?.potenciaKW ?? 0,
    rpmMax: c?.rpmCorte ?? 0,
    consumoLh: c?.gastoLh ?? 0,
    consumoRalentiLh: c?.ralentiLh ?? 0,
    masaKg: p.motorPropio?.masaKg ?? 0,
    ...(motivoSinPar === null ? {} : { motivoSinPar }),
  };
}

/** Todos los motores del vehículo que queman combustible: los de catálogo, los armados a mano y los del taller de motores, en ese orden. La hoja, el diagnóstico, el reparto y la prueba preguntan aquí. */
export function motoresQueQueman(grafo: GrafoVehiculo, def: BuscarDef, configs?: Record<Uid, ConfiguracionMotorCilindros>): MotorQueQuema[] {
  const motores: MotorQueQuema[] = grafo.piezas
    .filter((p) => esMotorCilindros(p.tipo, def))
    .map((p) => ({ uid: p.uid, entradas: [p.uid], resultado: calcularMotorCilindros(configuracionDeMotor(p.tipo, def, configs, p.uid, grafo)), armado: false }));
  for (const m of motoresArmados(grafo, def)) {
    if (m.cilindros.length === 0) continue;
    let resultado = CIFRAS_ARMADO.get(m.configuracion);
    if (!resultado) CIFRAS_ARMADO.set(m.configuracion, (resultado = calcularMotorCilindros(m.configuracion)));
    motores.push({ uid: m.cilindros[0]!.cilindro, entradas: m.cilindros.map((c) => c.cilindro), resultado, armado: true });
  }
  for (const p of grafo.piezas) if (p.motorPropio && def(p.tipo)?.categoria === 'motor-propio') motores.push({ uid: p.uid, entradas: [p.uid], resultado: resultadoPropio(p), armado: false });
  return motores;
}

export interface PedidoCombustible {
  /** Carga pedida a cada motor de cilindros, de 0 (ralentí) a 1 (a pleno). Si falta un motor, ralentí. */
  cargas?: Record<Uid, number>;
  /** F24: lo que gasta ahora un motor vivo, en L/h. Manda sobre su carga. */
  gastosLh?: Record<Uid, number>;
  configs?: Record<Uid, ConfiguracionMotorCilindros>;
}

export interface ResultadoCombustible {
  /** Fracción de 0 a 1 del combustible pedido que recibe cada motor de cilindros: 0 = se detiene. */
  fracciones: Record<Uid, number>;
  balance: BalanceCombustible;
  /** Combustible de cada tanque después del paso, en L. */
  litros: Record<Uid, number>;
}

/**
 * Reparte el combustible de un paso de `dtS` segundos. Por cada grupo de cables: si los tanques tienen menos de lo que los motores
 * gastan en el paso, cada motor recibe la misma fracción (reparto proporcional, como D-7); un motor sin tanque cableado, o con el tanque
 * vacío, recibe 0. Cada tanque baja en proporción a lo que tenía. Un motor armado a mano pide igual (D-154); si sus cilindros están en grupos de cables distintos,
 * toma de los tanques de todos ellos, después de los motores de un solo grupo.
 */
export function repartirCombustible(grafo: GrafoVehiculo, def: BuscarDef, litros: Record<Uid, number>, dtS: number, pedido: PedidoCombustible = {}): ResultadoCombustible {
  const grupo = gruposPorCable(grafo);
  const nuevos: Record<Uid, number> = { ...litros };
  const tanquesDe = new Map<number, Uid[]>();
  for (const p of grafo.piezas) if (esTanque(p.tipo, def)) tanquesDe.set(grupo.get(p.uid)!, [...(tanquesDe.get(grupo.get(p.uid)!) ?? []), p.uid]);
  // Los motores que toman de los mismos grupos de cables reparten juntos.
  const repartos = new Map<string, { grupos: number[]; motores: Array<{ uid: Uid; consumoLh: number }> }>();
  for (const m of motoresQueQueman(grafo, def, pedido.configs)) {
    const grupos = [...new Set(m.entradas.map((e) => grupo.get(e)!))].sort((a, b) => a - b);
    const consumoLh = pedido.gastosLh?.[m.uid] ?? (m.resultado.cilindros.length === 0 ? 0 : consumoConCargaLh(m.resultado, pedido.cargas?.[m.uid] ?? 0));
    const clave = grupos.join(',');
    const r = repartos.get(clave) ?? { grupos, motores: [] };
    r.motores.push({ uid: m.uid, consumoLh });
    repartos.set(clave, r);
  }

  const fracciones: Record<Uid, number> = {};
  const sinCombustible: Uid[] = [];
  let consumoLh = 0;
  let faltanteLh = 0;
  const horas = Math.max(0, dtS) / 3600;
  for (const { grupos, motores } of [...repartos.values()].sort((a, b) => a.grupos.length - b.grupos.length)) {
    const tanques = grupos.flatMap((g) => tanquesDe.get(g) ?? []);
    const disponibleL = tanques.reduce((s, t) => s + Math.max(0, nuevos[t] ?? 0), 0);
    const pedidoLh = motores.reduce((s, m) => s + m.consumoLh, 0);
    const pedidoL = pedidoLh * horas;
    // Con dt = 0 no hay paso que repartir: recibe todo el que tenga algo. Sin nada en los tanques, 0.
    const fraccion = disponibleL <= 0 ? 0 : pedidoL <= disponibleL ? 1 : disponibleL / pedidoL;
    for (const m of motores) {
      fracciones[m.uid] = fraccion;
      if (disponibleL <= 0) sinCombustible.push(m.uid);
    }
    const usadoL = Math.min(pedidoL, disponibleL);
    consumoLh += horas > 0 ? usadoL / horas : fraccion * pedidoLh;
    faltanteLh += Math.max(0, pedidoLh - (horas > 0 ? usadoL / horas : fraccion * pedidoLh));
    if (usadoL > 0 && disponibleL > 0) {
      for (const t of tanques) nuevos[t] = Math.max(0, (nuevos[t] ?? 0) - usadoL * (Math.max(0, nuevos[t] ?? 0) / disponibleL));
    }
  }

  let litrosTotal = 0;
  let capacidadTotalL = 0;
  for (const p of grafo.piezas) {
    const cap = def(p.tipo)?.combustible?.capacidadL ?? 0;
    if (cap <= 0) continue;
    capacidadTotalL += cap;
    litrosTotal += nuevos[p.uid] ?? 0;
  }
  return { fracciones, balance: { consumoLh, faltanteLh, litros: nuevos, litrosTotal, capacidadTotalL, sinCombustible }, litros: nuevos };
}
