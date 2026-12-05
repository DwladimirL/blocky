// Nodo `red-energia`, combustible (D-32): tanques en litros que alimentan motores de cilindros por paso.
// Aparte del reparto eléctrico (D-7), que no cambia: los motores eléctricos siguen con baterías.
// Un tanque y un motor se conectan con un cable, igual que una batería y un motor eléctrico.
import { calcularMotorCilindros, consumoConCargaLh } from '../catalogo/motor/calculo';
import type { ConfiguracionMotorCilindros } from '../contratos/catalogo';
import type { Uid } from '../contratos/comunes';
import type { BalanceCombustible } from '../contratos/energia';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import type { BuscarDef } from '../vehiculo/geometria';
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

export interface PedidoCombustible {
  /** Carga pedida a cada motor de cilindros, de 0 (ralentí) a 1 (a pleno). Si falta un motor, ralentí. */
  cargas?: Record<Uid, number>;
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
 * vacío, recibe 0. Cada tanque baja en proporción a lo que tenía.
 */
export function repartirCombustible(grafo: GrafoVehiculo, def: BuscarDef, litros: Record<Uid, number>, dtS: number, pedido: PedidoCombustible = {}): ResultadoCombustible {
  const grupo = gruposPorCable(grafo);
  const nuevos: Record<Uid, number> = { ...litros };
  const tanquesDe = new Map<number, Uid[]>();
  const motoresDe = new Map<number, Array<{ uid: Uid; consumoLh: number }>>();

  for (const p of grafo.piezas) {
    const g = grupo.get(p.uid)!;
    if (esTanque(p.tipo, def)) tanquesDe.set(g, [...(tanquesDe.get(g) ?? []), p.uid]);
    if (esMotorCilindros(p.tipo, def)) {
      const r = calcularMotorCilindros(configuracionDeMotor(p.tipo, def, pedido.configs, p.uid, grafo));
      const consumoLh = r.cilindros.length === 0 ? 0 : consumoConCargaLh(r, pedido.cargas?.[p.uid] ?? 0);
      motoresDe.set(g, [...(motoresDe.get(g) ?? []), { uid: p.uid, consumoLh }]);
    }
  }

  const fracciones: Record<Uid, number> = {};
  const sinCombustible: Uid[] = [];
  let consumoLh = 0;
  let faltanteLh = 0;
  const horas = Math.max(0, dtS) / 3600;
  for (const [g, motores] of motoresDe) {
    const tanques = tanquesDe.get(g) ?? [];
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
