// Nodo `tren-motriz` (D-30, D-31, D-17): lleva el par de los motores de cilindros a las ruedas, lo reparte y dice cuándo no alcanza.
// Funciones puras sobre el grafo: se prueban con números en `tests/unit/tren/`, sin Rapier.
//
// Mixto (D-30):
// - Sin piezas de transmisión y sin ningún motor unido a una rueda, el motor reparte por cable «como hoy»: su par entra al montón común
//   de los motores y lo comparten las ruedas con orden de acelerar (modo `implicito`, relación 1).
// - Con piezas de transmisión, o con un motor unido directo a una rueda, mandan las uniones: el par de cada motor sigue el camino de
//   uniones (motor → ejes y cajas → rueda), se multiplica por la relación de cada caja y se reparte en partes iguales entre las ruedas
//   que alcanza (un eje rígido, sin diferencial). Un motor que no alcanza ninguna rueda no mueve nada (`sin-camino`).
// Capacidad (D-31): cada pieza del camino aguanta un par por su material y su sección. Si el par que le toca pasa de eso, TODOS los motores
// que pasan por ella bajan en la misma proporción hasta lo que aguanta: el motor «se ahoga». Nada se rompe (D-17).
import { admiteMaterial, capacidadDePieza } from '../catalogo/materiales';
import { salidaMotor, calcularMotorCilindros } from '../catalogo/motor/calculo';
import { parACurvaNm } from '../catalogo/motor/mecanica';
import type { ConfiguracionMotorCilindros, ResultadoMotorCilindros } from '../contratos/catalogo';
import type { Uid } from '../contratos/comunes';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import type { BuscarDef } from '../vehiculo/geometria';
import { escalaDe } from '../vehiculo/geometria';
import { motoresArmados } from '../vehiculo/reconocer-mecanismos';
import { esCategoriaRueda } from './ruedas';

export type ModoMotor = 'implicito' | 'directo' | 'transmision' | 'sin-camino';

/** Un camino del motor a una rueda. */
export interface RamaTren {
  rueda: Uid;
  /** Las piezas del camino en orden: el motor, lo que haya en medio (ejes, cajas) y la rueda. */
  piezas: Uid[];
  /** Par en la rueda ÷ par del motor (la relación acumulada de las cajas del camino). */
  ganancia: number;
  /** Par que lleva cada pieza del camino por cada N·m del motor que pasa por esta rama: el mayor entre su entrada y su salida. */
  gananciaEnPieza: number[];
}

export interface MotorTren {
  uid: Uid;
  resultado: ResultadoMotorCilindros;
  modo: ModoMotor;
  ramas: RamaTren[];
  /** F6 (D-47, D-63): true si es un motor armado a mano (cilindro + biela-manivela); su uid es el del primer cilindro y su salida, el cigüeñal. */
  armado?: boolean;
}

export interface PlanTren {
  /** true si ningún motor tiene camino propio: todos reparten por cable. */
  implicito: boolean;
  motores: MotorTren[];
  /** Par máximo que aguanta cada pieza de los caminos, en N·m (Infinity si su material no se puede calcular). */
  capacidadNm: Map<Uid, number>;
}

export interface LimiteTren {
  uid: Uid;
  tipo: 'motor-ahogado';
  pedidoNm: number;
  capacidadNm: number;
}

export interface EntradaTren {
  /** Acelerador de cada motor de cilindros, de −1 a 1 (la intensidad de su orden `acelerar`). Si falta, 0. */
  acelerador: Record<Uid, number>;
  /** Fracción del combustible pedido que recibió cada motor (`repartirCombustible`). Si falta, 1. */
  combustible?: Record<Uid, number>;
  /** Giro hacia adelante de cada rueda, en rad/s. Si falta, 0 (arranque). */
  omegaRueda?: ReadonlyMap<Uid, number> | Record<Uid, number>;
}

export interface SalidaMotorTren {
  uid: Uid;
  modo: ModoMotor;
  /** Par que da el motor en su cigüeñal tras el acelerador, el combustible y su curva a las rpm que lleva, en N·m. */
  parMotorNm: number;
  /** De 0 a 1: cuánto del par se deja pasar por lo que aguantan las piezas del camino. */
  fraccionPermitida: number;
}

export interface SalidaTren {
  /** Par en cada rueda alcanzada por un camino, en N·m, con signo (positivo = hacia adelante). */
  parRuedaNm: Map<Uid, number>;
  /** El montón común de los motores en modo `implicito`: par en N·m, potencia en W y el giro máximo de rueda en rad/s. */
  implicito: { parNm: number; potenciaW: number; omegaMaxRadS: number };
  motores: SalidaMotorTren[];
  limites: LimiteTren[];
  /**
   * Cuánto de lo que aguanta usa cada pieza de los caminos en este paso (D-31, D-35): par que le toca ÷ par que aguanta. Pasa de 1 cuando el motor se
   * ahoga (la pieza limita al motor a lo que aguanta). No lleva las piezas cuya capacidad no se puede calcular (sin material) ni las que no cargan nada.
   */
  usoCapacidad: { uid: Uid; uso: number }[];
  sinCombustible: Uid[];
  sinCamino: Uid[];
}

const CATEGORIA_CAMINO = new Set(['transmision']);

/**
 * F13 (BL-T13-CIERRE-A, pedido de BL-T13-HELICE): una hélice recibe par por su bisagra como una rueda (es un extremo del camino del motor). Lo que el agua le pide
 * (`parPedidoNm` de `helice.ts`) es la carga: `simulacion.ts` lo resta al par del motor en el giro de la hélice, como el suelo frena una rueda.
 */
export function esExtremoDelTren(categoria: string | undefined): boolean {
  return esCategoriaRueda(categoria) || categoria === 'helice';
}

export function esMotorDeCilindros(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid): boolean {
  const p = grafo.piezas.find((x) => x.uid === uid);
  return def(p?.tipo ?? '')?.categoria === 'motor-cilindros';
}

/** Par máximo que aguanta una pieza colocada con su material (el elegido si la pieza lo admite, o el suyo) y su escala, en N·m. Infinity si no se puede calcular. */
export function capacidadParDePiezaNm(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid): number {
  const p = grafo.piezas.find((x) => x.uid === uid);
  const d = p && def(p.tipo);
  if (!p || !d) return Infinity;
  const material = p.material && admiteMaterial(d, p.material) ? p.material : d.material;
  const c = capacidadDePieza(d, material, escalaDe(p));
  return c ? c.parMaxNm : Infinity;
}

interface Vecino {
  otro: Uid;
  /** El punto de unión de la pieza vecina. */
  puntoOtro: string;
}

function adyacencia(grafo: GrafoVehiculo): Map<Uid, Vecino[]> {
  const ady = new Map<Uid, Vecino[]>();
  const sumar = (de: Uid, v: Vecino) => ady.set(de, [...(ady.get(de) ?? []), v]);
  for (const u of grafo.uniones) {
    sumar(u.a.pieza, { otro: u.b.pieza, puntoOtro: u.b.punto });
    sumar(u.b.pieza, { otro: u.a.pieza, puntoOtro: u.a.punto });
  }
  return ady;
}

/**
 * Arma los caminos de fuerza de todos los motores de cilindros del grafo (una vez; no cambian mientras se maneja).
 * `configs` da la configuración de cada motor por uid; si falta, la de la pieza (`motor`) y luego la de su definición.
 */
export function planTren(grafo: GrafoVehiculo, def: BuscarDef, configs: Record<Uid, ConfiguracionMotorCilindros> = {}): PlanTren {
  // Cada fuente de par: un motor de cilindros (pieza) o un motor armado a mano (D-47: el vehículo cuenta con sus cifras, las de `calcularMotorCilindros`).
  interface Fuente {
    uid: Uid;
    /** Las piezas por donde sale el par (el motor mismo, o el cigüeñal del armado). */
    salidas: Uid[];
    resultado: ResultadoMotorCilindros;
    armado: boolean;
  }
  const fuentes: Fuente[] = grafo.piezas
    .filter((p) => def(p.tipo)?.categoria === 'motor-cilindros')
    .map((p) => ({ uid: p.uid, salidas: [p.uid], resultado: calcularMotorCilindros(configs[p.uid] ?? p.motor ?? def(p.tipo)?.motorCilindros ?? { cilindros: [] }), armado: false }));
  for (const m of motoresArmados(grafo, def)) {
    const uid = m.cilindros[0]?.cilindro;
    if (!uid || m.ciguenal.length === 0) continue;
    fuentes.push({ uid, salidas: [...m.ciguenal], resultado: calcularMotorCilindros(m.configuracion), armado: true });
  }
  const categoria = (uid: Uid) => def(grafo.piezas.find((x) => x.uid === uid)?.tipo ?? '')?.categoria;
  const ady = adyacencia(grafo);

  // ¿Mandan las uniones? Si hay una pieza de transmisión o un motor unido a una rueda, sí (D-30).
  const hayTransmision = grafo.piezas.some((p) => def(p.tipo)?.categoria === 'transmision');
  const motorUnidoARueda = fuentes.some((m) => m.salidas.some((s) => (ady.get(s) ?? []).some((v) => esExtremoDelTren(categoria(v.otro)))));
  const explicito = hayTransmision || motorUnidoARueda;

  const capacidadNm = new Map<Uid, number>();
  const motores: MotorTren[] = fuentes.map((m) => {
    const { resultado } = m;
    const extra = m.armado ? { armado: true } : {};
    if (!explicito) return { uid: m.uid, resultado, modo: 'implicito' as const, ramas: [], ...extra };

    const ramas: RamaTren[] = [];
    const visitados = new Set<Uid>(m.salidas);
    interface Nodo {
      uid: Uid;
      camino: Uid[];
      mayor: number[];
      ganancia: number;
    }
    const cola: Nodo[] = m.salidas.map((s) => ({ uid: s, camino: [s], mayor: [1], ganancia: 1 }));
    while (cola.length) {
      const n = cola.shift()!;
      for (const v of ady.get(n.uid) ?? []) {
        if (visitados.has(v.otro)) continue;
        const cat = categoria(v.otro);
        // F8: también una rueda de tren: el tren usa el tren motriz de siempre. F13: y una hélice (`esExtremoDelTren`).
        if (esExtremoDelTren(cat)) {
          visitados.add(v.otro);
          ramas.push({ rueda: v.otro, piezas: [...n.camino, v.otro], ganancia: n.ganancia, gananciaEnPieza: [...n.mayor, n.ganancia] });
        } else if (cat && CATEGORIA_CAMINO.has(cat)) {
          visitados.add(v.otro);
          const t = def(grafo.piezas.find((x) => x.uid === v.otro)!.tipo)!.transmision!;
          const g = t.salida !== undefined && v.puntoOtro === t.salida ? n.ganancia / t.relacion : n.ganancia * t.relacion;
          cola.push({ uid: v.otro, camino: [...n.camino, v.otro], mayor: [...n.mayor, Math.max(n.ganancia, g)], ganancia: g });
        }
      }
    }
    // Un motor armado sin camino desde su cigüeñal va al montón común (su cigüeñal es rígido con la bancada fuera del banco).
    if (m.armado && ramas.length === 0) return { uid: m.uid, resultado, modo: 'implicito' as const, ramas: [], ...extra };
    for (const r of ramas) for (const uid of r.piezas) if (!capacidadNm.has(uid)) capacidadNm.set(uid, capacidadParDePiezaNm(grafo, def, uid));
    const modo: ModoMotor = ramas.length === 0 ? 'sin-camino' : ramas.some((r) => r.piezas.length > 2) ? 'transmision' : 'directo';
    return { uid: m.uid, resultado, modo, ramas, ...extra };
  });
  return { implicito: !explicito, motores, capacidadNm };
}

const signo = (x: number) => (x > 0 ? 1 : x < 0 ? -1 : 0);
const omegaDe = (o: EntradaTren['omegaRueda'], uid: Uid): number => {
  if (!o) return 0;
  return ('get' in o && typeof o.get === 'function' ? (o as ReadonlyMap<Uid, number>).get(uid) : (o as Record<Uid, number>)[uid]) ?? 0;
};

/**
 * El tren motriz de un paso: de lo que pide el acelerador y lo que dio el combustible, el par que llega a cada rueda y lo que limita.
 * El par de un motor a las rpm que lleva es el de su curva a esas rpm (`parACurvaNm`, F6 criterio 3) por el acelerador y por el combustible que recibió.
 * Sin `mecanica` la curva es la de antes de F6 (el par máximo, sin pasar de P ÷ ω), así que da lo mismo que antes; desde las rpm máximas, 0.
 */
export function calcularTren(plan: PlanTren, entrada: EntradaTren): SalidaTren {
  const parRuedaNm = new Map<Uid, number>();
  const sinCombustible: Uid[] = [];
  const sinCamino: Uid[] = [];
  const implicito = { parNm: 0, potenciaW: 0, omegaMaxRadS: Infinity };

  // 1. Par de cada motor en su cigüeñal.
  const parMotor = new Map<Uid, number>();
  for (const m of plan.motores) {
    const a = Math.max(-1, Math.min(1, entrada.acelerador[m.uid] ?? 0));
    const f = entrada.combustible?.[m.uid] ?? 1;
    if (m.resultado.cilindros.length > 0 && f <= 0) sinCombustible.push(m.uid);
    if (m.modo === 'sin-camino') sinCamino.push(m.uid);
    if (m.modo === 'implicito') {
      if (a !== 0 && f > 0 && m.resultado.cilindros.length > 0) {
        const s = salidaMotor(m.resultado, 1, f);
        implicito.parNm += s.parNm;
        implicito.potenciaW += s.potenciaKW * 1000;
        implicito.omegaMaxRadS = Math.min(implicito.omegaMaxRadS, (m.resultado.rpmMax * 2 * Math.PI) / 60);
      }
      continue;
    }
    if (m.ramas.length === 0 || a === 0) {
      parMotor.set(m.uid, 0);
      continue;
    }
    // Giro del motor: el de cada rueda por lo que multiplica el par en su camino.
    const omegaMotor = m.ramas.reduce((s, r) => s + Math.abs(omegaDe(entrada.omegaRueda, r.rueda)) * r.ganancia, 0) / m.ramas.length;
    const fraccion = Math.min(1, Math.max(0, f));
    const rpmMotor = (omegaMotor * 60) / (2 * Math.PI);
    parMotor.set(m.uid, Math.abs(a) * fraccion * parACurvaNm(m.resultado, rpmMotor));
  }

  // 2. Lo que lleva cada pieza del camino, sumando los motores que pasan por ella.
  const carga = new Map<Uid, number>();
  for (const m of plan.motores) {
    const t = parMotor.get(m.uid) ?? 0;
    if (t <= 0 || m.ramas.length === 0) continue;
    for (const r of m.ramas) r.piezas.forEach((uid, i) => carga.set(uid, (carga.get(uid) ?? 0) + (t / m.ramas.length) * r.gananciaEnPieza[i]!));
  }

  // 3. Cada motor baja a lo que aguanta la pieza más débil de sus caminos (D-17: limita, no rompe).
  const limites = new Map<Uid, LimiteTren>();
  const motores: SalidaMotorTren[] = [];
  const usoCapacidad: { uid: Uid; uso: number }[] = [];
  for (const [uid, c] of carga) {
    const cap = plan.capacidadNm.get(uid) ?? Infinity;
    if (c > 0 && Number.isFinite(cap) && cap > 0) usoCapacidad.push({ uid, uso: c / cap });
  }
  for (const m of plan.motores) {
    const t = parMotor.get(m.uid) ?? 0;
    let permitido = 1;
    for (const r of m.ramas) {
      for (const uid of r.piezas) {
        const cap = plan.capacidadNm.get(uid) ?? Infinity;
        const c = carga.get(uid) ?? 0;
        if (c > cap && c > 0) {
          permitido = Math.min(permitido, cap / c);
          limites.set(uid, { uid, tipo: 'motor-ahogado', pedidoNm: c, capacidadNm: cap });
        }
      }
    }
    motores.push({ uid: m.uid, modo: m.modo, parMotorNm: t, fraccionPermitida: permitido });
    if (t <= 0) continue;
    const dir = signo(entrada.acelerador[m.uid] ?? 0);
    for (const r of m.ramas) parRuedaNm.set(r.rueda, (parRuedaNm.get(r.rueda) ?? 0) + (dir * t * permitido * r.ganancia) / m.ramas.length);
  }
  return { parRuedaNm, implicito, motores, limites: [...limites.values()], usoCapacidad, sinCombustible, sinCamino };
}
