// Geometría del grafo (nodo `modelo-vehiculo`): poses, puntos de unión en el marco del vehículo,
// cajas envolventes, volumen y masa. Puro: sin WebGL, se prueba en Node.
import { masaHeliceKg } from '../catalogo/helice';
import { Box3, Euler, MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import type { ConfiguracionMotorCilindros, DefinicionPieza, FormaCollider, TipoUnion } from '../contratos/catalogo';
import { acotarMedida, definicionConMedidas, medidasAjustablesDe, medidasDe } from '../contratos/catalogo';
import type { Vec3 } from '../contratos/comunes';
import type { ConfiguracionRueda, GrafoVehiculo, PiezaColocada } from '../contratos/vehiculo';
import { esChica } from '../catalogo/chicas/comunes';
import type { PiezaEsculpida } from '../catalogo/parametricas/esculpido';
import { admiteMaterial, masaDeVolumen } from '../catalogo/materiales';
import { calcularMotorCilindros } from '../catalogo/motor/calculo';
import { masaRuedaPorMedidaKg } from '../fisica/constantes';
import { construirEsculpido } from '../catalogo/parametricas/esculpido';
import { esParametrica, masaForma, medidasForma, parametrosEfectivos, puntosUnionForma, volumenForma } from '../catalogo/parametricas/forma';
import { densidadDeMallaKgM3 } from '../catalogo/malla/nucleo/cifras';
import { cajaDeMalla, MM_POR_M, volumenMallaM3 } from '../contratos/malla';

export const GRAVEDAD_REF = 9.81;

/** Cuántas combinaciones de medidas se recuerdan por definición: más que las que un vehículo usa a la vez. */
const MAX_AJUSTADAS = 256;
const AJUSTADAS = new WeakMap<DefinicionPieza, Map<string, DefinicionPieza>>();

/**
 * F17 (D-149): la definición de una pieza colocada con sus medidas elegidas. Una pieza que no se ajusta (todas las de antes) recibe la suya, la misma. Con memoria:
 * las mismas medidas dan siempre el mismo objeto, y el encaje la pide en cada movimiento del dedo. Todo lo que mide una pieza pasa por aquí.
 */
export function defAjustada(def: DefinicionPieza, p: Pick<PiezaColocada, 'medidas' | 'motorPropio'>): DefinicionPieza {
  // F24 (D-209): un motor propio mide y pesa lo que dice su copia.
  const motor = def.segunMotor && p.motorPropio;
  if (!motor && !def.segunMedidas) return def;
  let deEsta = AJUSTADAS.get(def);
  if (!deEsta) AJUSTADAS.set(def, (deEsta = new Map()));
  const clave = motor ? [...motor.cajaM, motor.ciguenalM, motor.masaKg].join() : Object.values(medidasDe(def, p)).join();
  let r = deEsta.get(clave);
  if (!r) {
    if (deEsta.size >= MAX_AJUSTADAS) deEsta.clear();
    deEsta.set(clave, (r = definicionConMedidas(def, p)));
    // Pedir la ajustada de una ya ajustada, con las mismas medidas, da ella misma.
    AJUSTADAS.set(r, new Map([[clave, r]]));
  }
  return r;
}

export function cuaternionDe(rotGrados: Vec3): Quaternion {
  return new Quaternion().setFromEuler(
    new Euler(MathUtils.degToRad(rotGrados[0]), MathUtils.degToRad(rotGrados[1]), MathUtils.degToRad(rotGrados[2]), 'XYZ'),
  );
}

/** Pasa un cuaternión a grados XYZ redondeados a pasos de 15° (angle snapping, D-21). */
export function gradosDe(q: Quaternion, paso = 15): Vec3 {
  const e = new Euler().setFromQuaternion(q, 'XYZ');
  const r = (v: number) => {
    const g = Math.round(MathUtils.radToDeg(v) / paso) * paso;
    return Object.is(g, -0) ? 0 : g;
  };
  return [r(e.x), r(e.y), r(e.z)];
}

/** Lleva un ángulo a (−180, 180]. */
export function normalizarGrados(a: number): number {
  let r = ((((a + 180) % 360) + 360) % 360) - 180;
  if (r === -180) r = 180;
  return Object.is(r, -0) ? 0 : r;
}

/**
 * La forma esculpida de una pieza (`esculpido-piezas`, D-29), o null si no está esculpida o su forma no es válida
 * (un archivo con una cara invertida se dibuja y se simula como la caja de sus parámetros, nunca rota).
 */
export function esculpidaDe(def: DefinicionPieza, p: PiezaColocada): PiezaEsculpida | null {
  if (!p.esculpido || !esParametrica(def) || def.collider.tipo !== 'caja') return null;
  const r = construirEsculpido(def, p.esculpido);
  return r.valido ? r : null;
}

/**
 * F11 (D-95, criterio 18): la caja de la malla de una pieza en su marco local, en m, con su centro (una malla extruida hacia un lado no queda centrada en el
 * origen de la pieza) y sus medidas. Una pieza `espejada` (D-92) refleja su X local, como el dibujo. null si la pieza no tiene malla o no tiene vértices. Pura.
 */
export function envolventeDeMalla(p: Pick<PiezaColocada, 'malla' | 'espejada'>): { centro: Vec3; medidas: Vec3 } | null {
  const c = p.malla ? cajaDeMalla(p.malla) : null;
  if (!c) return null;
  const sx = p.espejada ? -1 : 1;
  const centro: Vec3 = [(sx * (c.min[0] + c.max[0])) / 2 / MM_POR_M, (c.min[1] + c.max[1]) / 2 / MM_POR_M, (c.min[2] + c.max[2]) / 2 / MM_POR_M];
  const medidas: Vec3 = [(c.max[0] - c.min[0]) / MM_POR_M, (c.max[1] - c.min[1]) / MM_POR_M, (c.max[2] - c.min[2]) / MM_POR_M];
  return { centro, medidas };
}

/** El centro de la envolvente de una pieza en su marco local, en m: el de su malla, o el origen (las demás envolventes van centradas). */
export function centroEnvolventeLocal(p: PiezaColocada): Vec3 {
  return envolventeDeMalla(p)?.centro ?? [0, 0, 0];
}

export function escalaDe(p: PiezaColocada): Vec3 {
  return p.parametros?.escala ?? [1, 1, 1];
}

export function matrizPieza(p: PiezaColocada): Matrix4 {
  return new Matrix4().compose(new Vector3(...p.posicion), cuaternionDe(p.rotacion), new Vector3(1, 1, 1));
}

/** El collider con la escala de los parámetros aplicada (la envolvente: con ahusado, la caja completa). */
export function colliderEscalado(deFabrica: DefinicionPieza, p: PiezaColocada): FormaCollider {
  const def = defAjustada(deFabrica, p);
  const c = def.collider;
  // F11: pieza con malla: la caja que envuelve su malla (los convexos exactos están en `convexosDeMalla`; el centro, en `centroEnvolventeLocal`).
  const deMalla = envolventeDeMalla(p);
  if (deMalla) return { tipo: 'caja', medidas: deMalla.medidas };
  // Pieza esculpida: la caja que la envuelve (la física y la colocación usan esta; los convexos exactos están en `convexosDePieza`).
  const esculpida = esculpidaDe(def, p);
  if (esculpida) return { tipo: 'caja', medidas: esculpida.envolvente };
  if (esParametrica(def)) {
    // Parámetros ya recortados al rango: un archivo con valores fuera de rango no da una forma degenerada.
    const m = medidasForma(def, parametrosEfectivos(def, p.parametros));
    if (c.tipo === 'caja') return { tipo: 'caja', medidas: m };
    if (c.tipo === 'esfera') return { tipo: 'esfera', radio: m[0] / 2 };
  }
  // BL-T13-ARREGLOS (resto de BL-VR-16): una Hélice con su diámetro elegido (`PiezaColocada.helice`) tiene el disco de ese diámetro (dibujo y collider).
  if (c.tipo === 'cilindro' && def.helice && p.helice && p.helice.diametroM > 0) return { ...c, radio: p.helice.diametroM / 2 };
  const [sx, sy, sz] = escalaDe(p);
  if (c.tipo === 'caja') return { tipo: 'caja', medidas: [c.medidas[0] * sx, c.medidas[1] * sy, c.medidas[2] * sz] };
  if (c.tipo === 'esfera') return { tipo: 'esfera', radio: c.radio * Math.max(sx, sy, sz) };
  return { ...c };
}

/** Medidas de la caja que envuelve al collider en el marco local de la pieza. */
export function medidasLocales(c: FormaCollider): Vec3 {
  if (c.tipo === 'caja') return c.medidas;
  if (c.tipo === 'esfera') return [c.radio * 2, c.radio * 2, c.radio * 2];
  const d = c.radio * 2;
  if (c.eje === 'x') return [c.alto, d, d];
  if (c.eje === 'y') return [d, c.alto, d];
  return [d, d, c.alto];
}

export function volumenM3(deFabrica: DefinicionPieza, p: PiezaColocada): number {
  const def = defAjustada(deFabrica, p);
  // F11 (criterio 18): una pieza con malla tiene el volumen de su malla (huecos, extrusiones y deformaciones incluidos).
  if (p.malla && p.malla.vertices.length > 0) return Math.abs(volumenMallaM3(p.malla));
  const esculpida = esculpidaDe(def, p);
  if (esculpida) return esculpida.volumenM3;
  if (esParametrica(def)) return volumenForma(def, parametrosEfectivos(def, p.parametros));
  const c = colliderEscalado(def, p);
  const ahusado = p.parametros?.ahusado ?? 0;
  if (c.tipo === 'caja') {
    const [x, y, z] = c.medidas;
    // Ahusado: la cara de arriba se reduce a (1 − ahusado); volumen de tronco de pirámide.
    const a1 = x * z;
    const a2 = a1 * (1 - ahusado) ** 2;
    return (y / 3) * (a1 + a2 + Math.sqrt(a1 * a2));
  }
  if (c.tipo === 'esfera') return (4 / 3) * Math.PI * c.radio ** 3;
  return Math.PI * c.radio ** 2 * c.alto;
}

/**
 * Masa en kg: fija, o volumen × densidad (D-19). Si la pieza trae `material` (D-31, D-33) y su definición lo admite,
 * la densidad es la del material: volumen × densidad, sea la caja, la forma ahusada o la forma esculpida.
 * Sin `material` nada cambia: sigue la densidad de los parámetros, como antes.
 */
/** El radio y el ancho de referencia de la definición de una rueda, en m: los de su collider (cilindro de eje X: radio y alto). */
export function medidaBaseDeRueda(d: DefinicionPieza, p: PiezaColocada): { radioM: number; anchoM: number } {
  const c = colliderEscalado(d, p);
  if (c.tipo === 'cilindro') return { radioM: c.radio, anchoM: c.alto };
  if (c.tipo === 'esfera') return { radioM: c.radio, anchoM: c.radio * 2 };
  return { radioM: 0.3, anchoM: 0.25 };
}

const recortarA = (x: number, [a, b]: [number, number]) => Math.min(b, Math.max(a, x));

/**
 * La medida con que se usa una rueda (D-43): la elegida (`PiezaColocada.rueda`) recortada a `rangosRueda`, o la de su collider si no trae medida
 * elegida o su definición no tiene rangos. Un valor que no es número también cae a la medida del collider.
 */
export function medidaDeRueda(d: DefinicionPieza, p: PiezaColocada): { radioM: number; anchoM: number } {
  const base = medidaBaseDeRueda(d, p);
  const r = d.rangosRueda;
  const cfg: Partial<ConfiguracionRueda> | undefined = p.rueda;
  if (!r || !cfg) return base;
  const bien = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
  return {
    radioM: bien(cfg.radioM) ? recortarA(cfg.radioM, r.radioM) : base.radioM,
    anchoM: bien(cfg.anchoM) ? recortarA(cfg.anchoM, r.anchoM) : base.anchoM,
  };
}

/**
 * Masa de una pieza colocada, en kg. En una rueda con medida elegida crece con el radio y el ancho (D-43, `masaRuedaPorMedidaKg`): es la misma masa
 * que usan la física y las cifras de stats, así el panel, el editor y la soldadura muestran lo que pesa de verdad.
 */
export function masaKg(deFabrica: DefinicionPieza, p: PiezaColocada): number {
  const def = defAjustada(deFabrica, p);
  const m = masaSinMedidaKg(def, p);
  if (def.categoria !== 'rueda' || !p.rueda || !def.rangosRueda) return m;
  const base = medidaBaseDeRueda(def, p);
  const medida = medidaDeRueda(def, p);
  return masaRuedaPorMedidaKg(m, medida.radioM, medida.anchoM, base.radioM, base.anchoM);
}

/**
 * F17: lo que pesa una pieza hoy y lo que pesaría con una de sus medidas en `valor` (llevado a su paso y a sus límites; `recortada` si se salía). null si la pieza no
 * tiene esa medida. No cambia la pieza: es para decir el peso de antes y el de después en la pantalla de las medidas. Pura.
 */
export function pesoConMedida(def: DefinicionPieza, p: PiezaColocada, id: string, valor: number): { antesKg: number; despuesKg: number; valor: number; recortada: boolean } | null {
  const m = medidasAjustablesDe(def).find((x) => x.id === id);
  if (!m) return null;
  const nueva = acotarMedida(m, valor);
  return { antesKg: masaKg(def, p), despuesKg: masaKg(def, { ...p, medidas: { ...p.medidas, [id]: nueva.valor } }), ...nueva };
}

function masaSinMedidaKg(def: DefinicionPieza, p: PiezaColocada): number {
  if (def.categoria === 'motor-cilindros') return masaDeMotorKg(def, p);
  // BL-T13-ARREGLOS (resto de BL-VR-16): la Hélice pesa según su diámetro elegido (`masaHeliceKg`, palas semejantes).
  if (def.helice && p.helice && p.helice.diametroM > 0) return masaHeliceKg(p.helice.diametroM);
  if (def.masa.modo === 'fija') return def.masa.kg;
  if (p.material && admiteMaterial(def, p.material)) return masaDeVolumen(volumenM3(def, p), p.material);
  // F11 (criterio 18): una pieza con malla pesa su volumen por la densidad de sus parámetros (la misma regla que `cifrasDeMallaPieza`).
  if (p.malla && p.malla.vertices.length > 0) {
    const densidad = densidadDeMallaKgM3(def, p);
    if (densidad !== null) return volumenM3(def, p) * densidad;
  }
  const esculpida = esculpidaDe(def, p);
  if (esculpida) return esculpida.volumenM3 * parametrosEfectivos(def, p.parametros).densidadKgM3;
  if (esParametrica(def)) return masaForma(def, parametrosEfectivos(def, p.parametros));
  const densidad = p.parametros?.densidadKgM3 ?? def.masa.densidadKgM3;
  return volumenM3(def, p) * densidad;
}

/**
 * La configuración con la que se arma el motor de una pieza colocada (D-32, D-33): la suya (`p.motor`) o la de su definición,
 * y el material del bloque es el que se eligió para la pieza si su definición lo admite.
 */
export function configuracionDeMotorPieza(def: DefinicionPieza, p: PiezaColocada): ConfiguracionMotorCilindros {
  const base = p.motor ?? def.motorCilindros ?? { cilindros: [] };
  const material = p.material && admiteMaterial(def, p.material) ? p.material : base.material;
  return material ? { ...base, material } : base;
}

/**
 * Masa de un motor de cilindros en kg. Sin motor ni material elegidos, la masa fija de su definición (la del motor base);
 * con ellos, la del motor armado (más cilindrada, más metal) con su material, redondeada a 0,1 kg como la de la definición.
 */
export function masaDeMotorKg(def: DefinicionPieza, p: PiezaColocada): number {
  if (!p.motor && !p.material) return def.masa.modo === 'fija' ? def.masa.kg : calcularMotorCilindros(configuracionDeMotorPieza(def, p)).masaKg;
  return Math.round(calcularMotorCilindros(configuracionDeMotorPieza(def, p)).masaKg * 10) / 10;
}

export interface PuntoEnVehiculo {
  pieza: string;
  id: string;
  posicion: Vector3;
  normal: Vector3;
  tipos: TipoUnion[];
}

const INDICE_EJE = { x: 0, y: 1, z: 2 } as const;

/**
 * Los puntos de unión de los agujeros de una pieza (BL-MEC parte 2), en su marco y ya escalados: `agujero-<n>+` y `agujero-<n>-` en las dos caras que atraviesa
 * cada agujero, con la normal a lo largo del agujero. Se saltan los que caen donde ya hay un punto de fábrica (el agujero del centro de una viga es su `z+`/`z-`).
 */
export function puntosDeAgujeros(sinAjustar: DefinicionPieza, p: PiezaColocada, deFabrica: readonly { posicion: Vec3 }[] = []): { id: string; posicion: Vec3; normal: Vec3; tipos: TipoUnion[] }[] {
  const def = defAjustada(sinAjustar, p);
  const a = def.agujeros;
  if (!a) return [];
  const medidas = esParametrica(def) ? medidasForma(def, parametrosEfectivos(def, p.parametros)) : medidasLocales(colliderEscalado(def, p));
  const largo = medidas[INDICE_EJE[a.aLoLargo]];
  const mitad = medidas[INDICE_EJE[a.eje]] / 2;
  const n = Math.max(1, Math.floor(largo / a.pasoM + 1e-6));
  const r: { id: string; posicion: Vec3; normal: Vec3; tipos: TipoUnion[] }[] = [];
  for (let i = 0; i < n; i++) {
    for (const lado of [1, -1] as const) {
      const pos: Vec3 = [0, 0, 0];
      pos[INDICE_EJE[a.aLoLargo]] = Math.round((i - (n - 1) / 2) * a.pasoM * 10000) / 10000;
      pos[INDICE_EJE[a.eje]] = lado * mitad;
      const normal: Vec3 = [0, 0, 0];
      normal[INDICE_EJE[a.eje]] = lado;
      if (deFabrica.some((f) => Math.hypot(f.posicion[0] - pos[0], f.posicion[1] - pos[1], f.posicion[2] - pos[2]) < 1e-3)) continue;
      r.push({ id: `agujero-${i}${lado > 0 ? '+' : '-'}`, posicion: pos, normal, tipos: ['fija', 'bisagra'] });
    }
  }
  return r;
}

/** Puntos de unión de una pieza colocada, en el marco del vehículo. */
export function puntosEnVehiculo(deFabrica: DefinicionPieza, p: PiezaColocada): PuntoEnVehiculo[] {
  const def = defAjustada(deFabrica, p);
  const q = cuaternionDe(p.rotacion);
  const s = escalaDe(p);
  const origen = new Vector3(...p.posicion);
  // Pieza paramétrica: los puntos se recalculan con su escala y su ahusado (`piezas-parametricas`).
  const esculpida = esculpidaDe(def, p);
  let puntos = esculpida ? esculpida.puntosUnion : esParametrica(def) ? puntosUnionForma(def, parametrosEfectivos(def, p.parametros)) : def.puntosUnion;
  const e: Vec3 = esParametrica(def) ? [1, 1, 1] : s;
  // BL-MEC parte 2: cada agujero es también un punto de unión, en las dos caras que atraviesa (para poner un engranaje o una pieza en él).
  if (def.agujeros && !esculpida) puntos = [...puntos, ...puntosDeAgujeros(def, p, puntos)];
  // F10 (D-92): una pieza `espejada` tiene su X local con el signo cambiado (`aplicarEspejadaLocal` del contrato), en el punto y en su normal.
  const sx = p.espejada ? -1 : 1;
  return puntos.map((pu) => ({
    pieza: p.uid,
    id: pu.id,
    posicion: new Vector3(sx * pu.posicion[0] * e[0], pu.posicion[1] * e[1], pu.posicion[2] * e[2]).applyQuaternion(q).add(origen),
    normal: new Vector3(sx * pu.normal[0], pu.normal[1], pu.normal[2]).applyQuaternion(q).normalize(),
    tipos: pu.tipos,
  }));
}

/** Caja envolvente alineada a los ejes del vehículo. */
export function cajaPieza(def: DefinicionPieza, p: PiezaColocada): Box3 {
  const m = medidasLocales(colliderEscalado(def, p));
  const [cx, cy, cz] = centroEnvolventeLocal(p);
  const local = new Box3(new Vector3(cx - m[0] / 2, cy - m[1] / 2, cz - m[2] / 2), new Vector3(cx + m[0] / 2, cy + m[1] / 2, cz + m[2] / 2));
  return local.applyMatrix4(matrizPieza(p));
}

export type BuscarDef = (tipo: string) => DefinicionPieza | undefined;

export function cajaVehiculo(grafo: GrafoVehiculo, def: BuscarDef): Box3 {
  const caja = new Box3();
  for (const p of grafo.piezas) {
    const d = def(p.tipo);
    if (d) caja.union(cajaPieza(d, p));
  }
  return caja;
}

/** true si dos cajas se meten una en la otra más que `margen` m en los tres ejes (tocarse por una cara no cuenta). */
export function seSolapan(a: Box3, b: Box3, margen = 0.01): boolean {
  return (
    a.min.x < b.max.x - margen &&
    a.max.x > b.min.x + margen &&
    a.min.y < b.max.y - margen &&
    a.max.y > b.min.y + margen &&
    a.min.z < b.max.z - margen &&
    a.max.z > b.min.z + margen
  );
}

/** Caja orientada: centro, ejes locales (unitarios) y semimedidas. Sirve para chocar piezas giradas sin falsos choques. */
export interface CajaOrientada {
  centro: Vector3;
  ejes: [Vector3, Vector3, Vector3];
  mitad: Vec3;
  /** F17: cuánto se puede meter en otra sin contar como choque, en m; ausente, `MARGEN_CHOQUE_M`. */
  margenM?: number;
}

/** Lo que dos piezas se pueden meter una en la otra sin chocar, en m. */
export const MARGEN_CHOQUE_M = 0.01;
/** En una pieza chica, esta parte de su lado corto: con 10 mm, dos vigas de 25 mm se montarían casi hasta la mitad. */
const PARTE_MARGEN_CHICA = 0.2;

export function cajaOrientada(def: DefinicionPieza, p: PiezaColocada): CajaOrientada {
  const m = medidasLocales(colliderEscalado(def, p));
  const q = cuaternionDe(p.rotacion);
  return {
    centro: new Vector3(...centroEnvolventeLocal(p)).applyQuaternion(q).add(new Vector3(...p.posicion)),
    ejes: [new Vector3(1, 0, 0).applyQuaternion(q), new Vector3(0, 1, 0).applyQuaternion(q), new Vector3(0, 0, 1).applyQuaternion(q)],
    mitad: [m[0] / 2, m[1] / 2, m[2] / 2],
    ...(esChica(def) ? { margenM: Math.min(MARGEN_CHOQUE_M, Math.min(...m) * PARTE_MARGEN_CHICA) } : {}),
  };
}

/**
 * true si dos cajas orientadas se meten una en la otra más que `margen` m (teorema del eje separador, 15 ejes).
 * Tocarse por una cara o una arista no cuenta.
 */
export function cajasOrientadasSolapan(a: CajaOrientada, b: CajaOrientada, margen = Math.min(a.margenM ?? MARGEN_CHOQUE_M, b.margenM ?? MARGEN_CHOQUE_M)): boolean {
  const t = b.centro.clone().sub(a.centro);
  const ejes: Vector3[] = [...a.ejes, ...b.ejes];
  for (const x of a.ejes) for (const y of b.ejes) {
    const c = new Vector3().crossVectors(x, y);
    if (c.lengthSq() > 1e-8) ejes.push(c.normalize());
  }
  const radio = (c: CajaOrientada, eje: Vector3) => c.mitad[0] * Math.abs(c.ejes[0].dot(eje)) + c.mitad[1] * Math.abs(c.ejes[1].dot(eje)) + c.mitad[2] * Math.abs(c.ejes[2].dot(eje));
  for (const eje of ejes) {
    // Separadas si la distancia entre centros sobre el eje supera la suma de radios menos el margen.
    if (Math.abs(t.dot(eje)) >= radio(a, eje) + radio(b, eje) - margen) return false;
  }
  return true;
}

export function v3(v: Vector3): Vec3 {
  return [v.x, v.y, v.z];
}
