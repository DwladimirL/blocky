// Nodo `modelo-vehiculo` (BL-MEC parte 2, D-40): la relación de un acople (dos engranajes, una correa, un piñón con su cremallera) según cómo están armadas las piezas.
// Puro: lo usan la herramienta «Unir» (para decir si engranan y con qué relación), la física (que acopla los giros con esa relación) y las pruebas.
// La relación dice cuánto se mueve `b` por cada unidad que se mueve `a`, medidos sobre los ejes que devuelve (`ejeA`, `ejeB`):
// - engranaje y correa: rad de `b` por rad de `a` (con signo: negativo, giran al revés);
// - piñón → cremallera: m de la cremallera por rad del piñón; cremallera → piñón: rad por m.
import { Vector3 } from 'three';
import type { AcoplePieza, DefinicionPieza, EscapePieza, TipoAcople } from '../contratos/catalogo';
import { MODULO_ENGRANAJE_M, moduloDeAcopleM, periodoPenduloS, radioAcopleM, RANGOS_ESCAPE } from '../contratos/catalogo';
import type { Cifra } from '../contratos/stats';
import type { Uid } from '../contratos/comunes';
import type { GrafoVehiculo, PiezaColocada } from '../contratos/vehiculo';
import { medidasForma, parametrosEfectivos } from '../catalogo/parametricas/forma';
import { cuaternionDe, type BuscarDef } from './geometria';

/** Dos engranajes engranan si la distancia entre sus centros se aparta como mucho esto (m) de la suma de sus radios. */
export const TOLERANCIA_ENGRANE_M = 0.03;
/** F17 (D-153): en un módulo más chico, la tolerancia es esta parte del módulo: en el de 6,25 mm, 1,9 mm. Con los 30 mm de siempre engranarían sin tocarse. */
const TOLERANCIA_POR_MODULO = 0.3;
/** Cuánto se pueden apartar sobre el eje dos engranajes del módulo de siempre, en m; en uno más chico baja con él. */
const TOLERANCIA_PLANO_M = 0.06;
export const toleranciaEngraneM = (moduloM: number): number => (moduloM < MODULO_ENGRANAJE_M ? moduloM * TOLERANCIA_POR_MODULO : TOLERANCIA_ENGRANE_M);
export const toleranciaPlanoM = (moduloM: number): number => TOLERANCIA_PLANO_M * Math.min(1, moduloM / MODULO_ENGRANAJE_M);
/** Por qué no engranan dos de distinto módulo, con los dos en mm. */
export const motivoDeModulos = (aM: number, bM: number): string => `sus dientes son de distinto tamaño: ${Math.round(aM * 1000)} y ${Math.round(bM * 1000)} mm. Usa dos chicos`;
/** Un piñón toca su cremallera si su centro está a su radio (± esto, en m) de la cara dentada. */
export const TOLERANCIA_CREMALLERA_M = 0.08;
/** Dos ejes son paralelos si el coseno entre ellos pasa de esto. */
export const PARALELOS = 0.99;

export type ClaseAcople = 'engranaje' | 'correa' | 'cremallera' | 'leva';

export type RelacionAcople =
  | {
      ok: true;
      clase: ClaseAcople;
      relacion: number;
      /** El eje sobre el que se mide cada lado, en el marco del vehículo: el eje de giro (Z local) de un engranaje o polea, o el de avance (X local) de una cremallera. */
      ejeA: Vector3;
      ejeB: Vector3;
      deslizaA: boolean;
      deslizaB: boolean;
      /** El par que aguanta cada lado (N·m); Infinity en una cremallera (lo limita su piñón). */
      parMaxA: number;
      parMaxB: number;
      /** Una línea para el panel: la relación con su unidad y qué la cambia. */
      texto: string;
      /**
       * Solo leva (BL-MEC parte 3): la relación no es fija. El seguidor (b) va a `amplitud · (cos(θ + fase) − cos fase)` m sobre `ejeB` cuando la leva (a) giró θ rad
       * sobre `ejeA` desde como se armó. `relacion` es entonces la del primer instante.
       */
      perfil?: { amplitudM: number; fase: number };
    }
  | { ok: false; motivo: string };

interface Lado {
  p: PiezaColocada;
  d: DefinicionPieza;
  a: AcoplePieza;
  centro: Vector3;
  /** Eje de giro (engranaje, polea) o de avance (cremallera), unitario, en el marco del vehículo. */
  eje: Vector3;
  radio: number | null;
}

function lado(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid): Lado | string {
  const p = grafo.piezas.find((x) => x.uid === uid);
  const d = p && def(p.tipo);
  if (!p || !d) return 'una de las dos piezas no está en el vehículo';
  if (!d.acople) return `${d.nombre} no es un engranaje, una polea ni una cremallera`;
  const q = cuaternionDe(p.rotacion);
  const local = d.acople.clase === 'cremallera' ? new Vector3(1, 0, 0) : new Vector3(0, 0, 1);
  return { p, d, a: d.acople, centro: new Vector3(...p.posicion), eje: local.applyQuaternion(q).normalize(), radio: radioAcopleM(d.acople, p) };
}

const fmt = (x: number, dec = 2) => (Math.round(x * 10 ** dec) / 10 ** dec).toLocaleString('es', { maximumFractionDigits: dec });

/** «1 : 3» con la relación en módulo (cuántas vueltas da b por vuelta de a). */
export function textoRelacion(r: number): string {
  const m = Math.abs(r);
  return m >= 1 ? `1 : ${fmt(m)}` : `${fmt(1 / m)} : 1`;
}

/** La relación del acople entre `a` y `b` (BL-MEC parte 2), o por qué no engranan. */
export function relacionAcople(grafo: GrafoVehiculo, def: BuscarDef, a: Uid, b: Uid, clase: TipoAcople): RelacionAcople {
  if (a === b) return { ok: false, motivo: 'elige dos piezas distintas' };
  if (clase === 'leva') return relacionLeva(grafo, def, a, b);
  const la = lado(grafo, def, a);
  if (typeof la === 'string') return { ok: false, motivo: la };
  if (la.a.clase === 'leva') return { ok: false, motivo: 'una leva empuja a un seguidor: únelas con «Leva»' };
  const lb = lado(grafo, def, b);
  if (typeof lb === 'string') return { ok: false, motivo: lb };
  if (lb.a.clase === 'leva') return { ok: false, motivo: 'una leva empuja a un seguidor: únelas con «Leva»' };
  const cremA = la.a.clase === 'cremallera';
  const cremB = lb.a.clase === 'cremallera';
  if (cremA && cremB) return { ok: false, motivo: 'dos cremalleras no se acoplan: una de las dos debe ser un engranaje' };
  const base = { ejeA: la.eje.clone(), ejeB: lb.eje.clone(), deslizaA: cremA, deslizaB: cremB, parMaxA: cremA ? Infinity : la.a.parMaxNm, parMaxB: cremB ? Infinity : lb.a.parMaxNm };

  if (cremA || cremB) {
    if (clase === 'correa') return { ok: false, motivo: 'una cremallera va con engranaje, no con correa' };
    const [pin, crem] = cremA ? [lb, la] : [la, lb];
    if (pin.a.clase !== 'engranaje') return { ok: false, motivo: `${pin.d.nombre} no tiene dientes: una cremallera necesita un engranaje` };
    // F17: los dientes de la cremallera son los de siempre.
    if (moduloDeAcopleM(pin.a) !== MODULO_ENGRANAJE_M) return { ok: false, motivo: `sus dientes son de distinto tamaño: ${Math.round(moduloDeAcopleM(pin.a) * 1000)} y ${Math.round(MODULO_ENGRANAJE_M * 1000)} mm. Usa un engranaje de los grandes` };
    if (Math.abs(pin.eje.dot(crem.eje)) > 0.1) return { ok: false, motivo: 'el engranaje debe girar de lado a la cremallera (su eje, de través a ella)' };
    // Del centro del piñón a la línea de la cremallera, de través: ahí se tocan.
    const d = crem.centro.clone().sub(pin.centro);
    d.addScaledVector(crem.eje, -d.dot(crem.eje)).addScaledVector(pin.eje, -d.dot(pin.eje));
    const dist = d.length();
    const medidas = medidasForma(crem.d, parametrosEfectivos(crem.d, crem.p.parametros));
    const r = pin.radio!;
    const esperada = r + medidas[1] / 2;
    if (Math.abs(dist - esperada) > TOLERANCIA_CREMALLERA_M) {
      return { ok: false, motivo: `no se tocan: el centro del engranaje está a ${fmt(dist)} m de la cremallera y debe estar a ${fmt(esperada)} m (su radio más medio alto de la cremallera)` };
    }
    // El punto del piñón que toca la cremallera avanza ω·r a lo largo de (eje × hacia la cremallera).
    const k = r * pin.eje.clone().cross(d.normalize()).dot(crem.eje); // m de cremallera por rad de piñón
    const porVuelta = Math.abs(k) * 2 * Math.PI;
    const texto = `${fmt(porVuelta)} m por vuelta: sube con un engranaje más grande, baja con uno más chico.`;
    return { ok: true, clase: 'cremallera', relacion: cremB ? k : 1 / k, ...base, texto };
  }

  if (Math.abs(la.eje.dot(lb.eje)) < PARALELOS) return { ok: false, motivo: 'sus ejes no son paralelos: gira uno para que miren igual' };
  const mismoSentido = Math.sign(la.eje.dot(lb.eje));
  const ra = la.radio!;
  const rb = lb.radio!;
  if (clase === 'engranaje') {
    if (la.a.clase !== 'engranaje' || lb.a.clase !== 'engranaje') return { ok: false, motivo: 'una polea no tiene dientes: únelas con correa' };
    const modulo = moduloDeAcopleM(la.a);
    if (modulo !== moduloDeAcopleM(lb.a)) return { ok: false, motivo: motivoDeModulos(modulo, moduloDeAcopleM(lb.a)) };
    // En los chicos las distancias se dicen en mm: en m, con dos decimales, saldrían iguales.
    const largo = (m: number) => (modulo < MODULO_ENGRANAJE_M ? `${fmt(m * 1000, 1)} mm` : `${fmt(m)} m`);
    const d = lb.centro.clone().sub(la.centro);
    const separacionEje = d.dot(la.eje);
    d.addScaledVector(la.eje, -separacionEje);
    if (Math.abs(separacionEje) > toleranciaPlanoM(modulo)) return { ok: false, motivo: `no están en el mismo plano: una está ${largo(Math.abs(separacionEje))} más adelante sobre el eje` };
    const dist = d.length();
    if (Math.abs(dist - (ra + rb)) > toleranciaEngraneM(modulo)) {
      return { ok: false, motivo: `no se tocan: sus centros están a ${largo(dist)} y deben estar a ${largo(ra + rb)} (la suma de sus radios)` };
    }
  }
  // Engranados giran al revés; con correa, igual. La velocidad del borde es la misma: ωb = ωa · ra / rb.
  const relacion = (clase === 'engranaje' ? -1 : 1) * mismoSentido * (ra / rb);
  const veces = Math.abs(relacion);
  const como = veces > 1.001 ? `${fmt(veces)} veces más rápido` : veces < 0.999 ? `${fmt(1 / veces)} veces más lento` : 'igual de rápido';
  const sentido = clase === 'engranaje' ? 'al revés' : 'en el mismo sentido';
  const texto = `Relación ${textoRelacion(relacion)}: la segunda gira ${como}, ${sentido}. Sube con una primera más grande o una segunda más chica.`;
  return { ok: true, clase, relacion, ...base, texto };
}

/** El eje por el que desliza una pieza (su corredera, o el pistón del que cuelga), en el marco del vehículo; null si no desliza. */
export function ejeDeslizar(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid): Vector3 | null {
  for (const u of grafo.uniones) {
    if (u.a.pieza !== uid && u.b.pieza !== uid) continue;
    if (u.tipo === 'corredera' && u.eje) return new Vector3(...u.eje).normalize();
    if (u.tipo !== 'fija') continue;
    const [otro, punto] = u.a.pieza === uid ? [u.b.pieza, u.b.punto] : [u.a.pieza, u.a.punto];
    const p = grafo.piezas.find((x) => x.uid === otro);
    if (p && def(p.tipo)?.actuador?.tipo === 'piston' && punto !== 'base') return new Vector3(0, 1, 0).applyQuaternion(cuaternionDe(p.rotacion)).normalize();
  }
  return null;
}

/**
 * Leva excéntrica (BL-MEC parte 3): un disco corrido `e` de su eje empuja a un seguidor que desliza en su guía, de frente a la leva. El seguidor sube y baja 2·e
 * por vuelta (carrera), siguiendo cos θ. Es una leva de ranura: el seguidor la sigue al subir y al bajar, sin resorte.
 */
function relacionLeva(grafo: GrafoVehiculo, def: BuscarDef, a: Uid, b: Uid): RelacionAcople {
  const la = lado(grafo, def, a);
  if (typeof la === 'string') return { ok: false, motivo: la };
  if (la.a.clase !== 'leva') return { ok: false, motivo: `${la.d.nombre} no es una leva: elige primero la leva y después lo que empuja` };
  const pb = grafo.piezas.find((x) => x.uid === b);
  const db = pb && def(pb.tipo);
  if (!pb || !db) return { ok: false, motivo: 'una de las dos piezas no está en el vehículo' };
  const desliza = ejeDeslizar(grafo, def, b);
  if (!desliza) return { ok: false, motivo: `${db.nombre} no desliza: únela antes con corredera a su guía` };
  const n = la.eje;
  // De la leva hacia el seguidor, de través al eje de la leva: por ahí empuja.
  const d = new Vector3(...pb.posicion).sub(la.centro);
  d.addScaledVector(n, -d.dot(n));
  if (d.length() < 1e-3) return { ok: false, motivo: 'el seguidor está sobre el eje de la leva: ponlo a un lado de ella' };
  d.normalize();
  const alineado = d.dot(desliza);
  if (Math.abs(alineado) < 0.9) return { ok: false, motivo: 'la guía del seguidor debe apuntar a la leva (su corredera, hacia el centro de la leva)' };
  const e = la.a.excentricidadM!;
  // Hacia dónde está corrido el disco (+X local de la leva) y su ángulo desde `d`, medido alrededor del eje.
  const x = new Vector3(1, 0, 0).applyQuaternion(cuaternionDe(la.p.rotacion));
  const fase = Math.atan2(d.clone().cross(x).dot(n), d.dot(x));
  const amplitudM = e * Math.sign(alineado);
  const texto = `Carrera ${fmt(2 * e)} m por vuelta (el doble de lo que se corre el disco): sube con una leva más excéntrica, baja con una más centrada.`;
  return {
    ok: true,
    clase: 'leva',
    relacion: -amplitudM * Math.sin(fase),
    ejeA: n.clone(),
    ejeB: desliza.clone(),
    deslizaA: false,
    deslizaB: true,
    parMaxA: la.a.parMaxNm,
    parMaxB: Infinity,
    texto,
    perfil: { amplitudM, fase },
  };
}

// — Escape (F6, D-50, D-64): una pieza engranaje que además regula su eje, un diente de su rueda de escape por período del péndulo. —

export interface EscapeDePieza {
  /** El escape con el que corre: el de la pieza (`PiezaColocada.escape`) o el de su definición, recortado a `RANGOS_ESCAPE`. */
  escape: EscapePieza;
  /** Período del péndulo con la gravedad de la Tierra, en s. */
  periodoS: number;
  /** Cuánto gira su eje por segundo, en grados/s (360° ÷ dientes ÷ período). */
  gradosPorS: number;
  /** El eje de giro de la pieza (su Z local), en el marco del vehículo. */
  ejePieza: Vector3;
  /** Si hubo que recortar el escape de la pieza: qué se recortó. */
  aviso?: string;
  /** Las cifras para el panel: período en s y tiempo por vuelta de su eje en s, con qué las sube o las baja. */
  cifras: Cifra[];
}

const recortar = (x: number, [a, b]: [number, number]) => Math.min(b, Math.max(a, x));

/** El escape de una pieza colocada, o null si su pieza no es un escape. Puro. */
export function escapeDePieza(p: PiezaColocada, d: DefinicionPieza): EscapeDePieza | null {
  const base = d.acople?.clase === 'engranaje' ? d.acople.escape : undefined;
  if (!base) return null;
  const pedido = p.escape ?? base;
  const escape: EscapePieza = {
    largoPenduloM: recortar(Number.isFinite(pedido.largoPenduloM) ? pedido.largoPenduloM : base.largoPenduloM, RANGOS_ESCAPE.largoPenduloM),
    dientes: Math.round(recortar(Number.isFinite(pedido.dientes) ? pedido.dientes : base.dientes, RANGOS_ESCAPE.dientes)),
  };
  // F7 (BL-T7-PULIR): la meta de la vuelta viaja con el escape; sin ella (un plano de F6), la de fábrica o la de por defecto al leerla.
  const meta = pedido.metaVueltaS ?? base.metaVueltaS;
  if (meta !== undefined && Number.isFinite(meta) && meta > 0) escape.metaVueltaS = meta;
  const recortes: string[] = [];
  if (escape.largoPenduloM !== pedido.largoPenduloM) recortes.push(`péndulo de ${fmt(pedido.largoPenduloM)} m → ${fmt(escape.largoPenduloM)} m`);
  if (escape.dientes !== pedido.dientes) recortes.push(`${fmt(pedido.dientes)} dientes → ${escape.dientes}`);
  const periodoS = periodoPenduloS(escape.largoPenduloM);
  const vueltaS = periodoS * escape.dientes;
  const cifras: Cifra[] = [
    { nombre: 'Período del péndulo', valor: periodoS, unidad: 's', estimada: true, decimales: 3, queLaMueve: 'Sube con un péndulo más largo, baja con uno más corto (T = 2π·√(largo ÷ g)).' },
    { nombre: 'Vuelta de su eje', valor: vueltaS, unidad: 's', estimada: true, decimales: 1, queLaMueve: 'Sube con más dientes en la rueda de escape o un péndulo más largo; avanza un diente por período.' },
  ];
  return {
    escape,
    periodoS,
    gradosPorS: 360 / vueltaS,
    ejePieza: new Vector3(0, 0, 1).applyQuaternion(cuaternionDe(p.rotacion)).normalize(),
    ...(recortes.length > 0 ? { aviso: `${d.nombre}: escape fuera de rango, se usa ${recortes.join(' y ')}.` } : {}),
    cifras,
  };
}
