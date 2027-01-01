// Nodo `editor-construccion`: la pieza candidata, con grid snapping y attachment points. Puro: se prueba en Node.
import { Quaternion, Vector3 } from 'three';
import type { DefinicionPieza, PuntoUnion, TipoUnion } from '../contratos/catalogo';
import type { Uid, Vec3 } from '../contratos/comunes';
import type { AsignacionControl, GrafoVehiculo, PiezaColocada, Union } from '../contratos/vehiculo';
import { girosConSusPiezas } from '../contratos/transmision';
import { CELDA_M } from '../contratos/vehiculo';
import { controlesPorDefecto } from '../manejo/ordenes';
import type { BuscarDef, CajaOrientada, PuntoEnVehiculo } from '../vehiculo/geometria';
import { cajaOrientada, cajasOrientadasSolapan, cuaternionDe, esculpidaDe, gradosDe, medidasLocales, normalizarGrados, colliderEscalado, puntosEnVehiculo, v3 } from '../vehiculo/geometria';
import { nuevoUid } from '../vehiculo/modelo';
import { agujeroCercano } from '../vehiculo/agujeros';
import { conectoresPuestos, parejasPasantes } from './conectores/puestos';

export interface Candidata {
  pieza: PiezaColocada;
  uniones: Union[];
  controles: AsignacionControl[];
  valida: boolean;
  motivo?: string;
  /** El punto de unión del vehículo al que se engancha (null si va al suelo). */
  objetivo: { pieza: Uid; punto: string } | null;
}

const redondear = (x: number) => Math.round(x * 10000) / 10000;

/**
 * Lo que una pieza copiada lleva consigo además de su tipo (BL-VR-4): forma, escultura, material, motor, mecanismo y rueda.
 * No lleva uid, lugar, giro, nombre ni soldadura: la copia es una pieza nueva que se coloca como cualquier otra.
 */
export type ExtrasPieza = Pick<PiezaColocada, 'parametros' | 'esculpido' | 'material' | 'motor' | 'actuador' | 'rueda' | 'medidas' | 'transmision' | 'motorPropio'>;

/** Los puntos de unión de una pieza con esos extras, en su propio marco (con su escala y su escultura). Sin extras, los del catálogo. */
export function puntosUnionCon(d: DefinicionPieza, tipo: string, extras?: ExtrasPieza): PuntoUnion[] {
  if (!extras) return d.puntosUnion;
  const enOrigen: PiezaColocada = { ...structuredClone(extras), uid: '', tipo, posicion: [0, 0, 0], rotacion: [0, 0, 0], enGrilla: true };
  return puntosEnVehiculo(d, enOrigen).map((p) => ({ id: p.id, posicion: v3(p.posicion), normal: v3(p.normal), tipos: p.tipos }));
}

/** Puntos de unión que no usa ninguna unión. */
export function puntosLibres(grafo: GrafoVehiculo, def: BuscarDef): PuntoEnVehiculo[] {
  const usados = new Set<string>();
  for (const u of grafo.uniones) {
    usados.add(`${u.a.pieza}/${u.a.punto}`);
    usados.add(`${u.b.pieza}/${u.b.punto}`);
  }
  const r: PuntoEnVehiculo[] = [];
  for (const p of grafo.piezas) {
    const d = def(p.tipo);
    if (!d) continue;
    for (const pt of puntosEnVehiculo(d, p)) if (!usados.has(`${p.uid}/${pt.id}`)) r.push(pt);
  }
  return r;
}

/** Tipo de unión que hace falta para enganchar una pieza de esta categoría. */
export function tipoUnionPara(categoria: string): TipoUnion {
  return categoria === 'rueda' || categoria === 'rueda-tren' ? 'bisagra' : 'fija';
}

/**
 * Caja orientada para ver choques en el taller. Una pieza esculpida usa la caja justa de sus puntos (de su mínimo a su máximo en
 * cada eje), no la envolvente centrada de la física, que crece para los dos lados: bajar una esquina de abajo no la hace chocar
 * con la pieza de arriba.
 */
export function cajaParaChoque(d: DefinicionPieza, p: PiezaColocada): CajaOrientada {
  const caja = cajaOrientada(d, p);
  const esculpida = esculpidaDe(d, p);
  if (!esculpida) return caja;
  const min = [0, 1, 2].map((i) => Math.min(...esculpida.puntos.map((x) => x[i]!)));
  const max = [0, 1, 2].map((i) => Math.max(...esculpida.puntos.map((x) => x[i]!)));
  // Una pieza espejada se dibuja con X local invertida: su caja justa también se corre hacia el otro lado.
  const medioX = ((min[0]! + max[0]!) / 2) * (p.espejada ? -1 : 1);
  const medio = new Vector3(medioX, (min[1]! + max[1]!) / 2, (min[2]! + max[2]!) / 2).applyQuaternion(cuaternionDe(p.rotacion));
  return { centro: caja.centro.clone().add(medio), ejes: caja.ejes, mitad: [(max[0]! - min[0]!) / 2, (max[1]! - min[1]!) / 2, (max[2]! - min[2]!) / 2] };
}

/** Los giros de la caja de un cilindro que lo encierran sin sus esquinas falsas, en grados: si en alguno las dos piezas no se tocan, no chocan. */
const GIROS_CILINDRO = [22.5, 45, 67.5];

/** Las cajas que encierran a la pieza: la suya y, si es un cilindro sin tallar, la misma girada sobre su eje. */
function cajasQueEncierran(d: DefinicionPieza, p: PiezaColocada, caja: CajaOrientada): CajaOrientada[] {
  const c = colliderEscalado(d, p);
  if (c.tipo !== 'cilindro' || p.malla || esculpidaDe(d, p)) return [caja];
  const eje = caja.ejes[c.eje === 'x' ? 0 : c.eje === 'y' ? 1 : 2];
  return [caja, ...GIROS_CILINDRO.map((g) => ({ ...caja, ejes: caja.ejes.map((x) => x.clone().applyAxisAngle(eje, (g * Math.PI) / 180)) as CajaOrientada['ejes'] }))];
}

/**
 * F19 (D-174): una pieza de la transmisión atraviesa la estructura, como por el túnel de un chasis: el eje de las ruedas pasa por dentro de los bloques. Y el cardán, inclinado, roza las
 * cajas de choque de la caja y del diferencial a los que se une. Con todo lo demás, chocan.
 */
function pasaComoPorUnTunel(da: DefinicionPieza, db: DefinicionPieza): boolean {
  const [a, b] = [da.piezaTransmision, db.piezaTransmision];
  if (a && b) return a.papel === 'cardan' || b.papel === 'cardan';
  return !!(a && db.categoria === 'estructura') || !!(b && da.categoria === 'estructura');
}

/**
 * ¿Choca una pieza con otra? La cuenta que comparten colocar, mover, el espejo y los conjuntos. Con cajas orientadas: una pieza girada no choca por la esquina
 * de su caja alineada. F16 (D-138, RD-71): un cilindro choca por su redondo y no por las esquinas de su caja (un engranaje sobre una viga apoyada), y un eje
 * dentro de un agujero donde cabe no choca con la pieza del agujero, solo con las demás.
 */
export function chocanPiezas(da: DefinicionPieza, a: PiezaColocada, db: DefinicionPieza, b: PiezaColocada, cajaA: CajaOrientada = cajaParaChoque(da, a)): boolean {
  if (pasaComoPorUnTunel(da, db)) return false;
  const cajaB = cajaParaChoque(db, b);
  if (!cajasOrientadasSolapan(cajaA, cajaB)) return false;
  const deB = cajasQueEncierran(db, b, cajaB);
  if (cajasQueEncierran(da, a, cajaA).some((x) => deB.some((y) => !cajasOrientadasSolapan(x, y)))) return false;
  return parejasPasantes(conectoresPuestos(da, a), conectoresPuestos(db, b)).length === 0;
}

/** La primera pieza (fuera de `ignorar`) con la que choca `pieza`, o null. */
export function conQueChoca(grafo: Pick<GrafoVehiculo, 'piezas'>, def: BuscarDef, pieza: PiezaColocada, ignorar: ReadonlySet<Uid> = new Set()): Uid | null {
  const d = def(pieza.tipo);
  if (!d) return null;
  const caja = cajaParaChoque(d, pieza);
  for (const otra of grafo.piezas) {
    if (otra.uid === pieza.uid || ignorar.has(otra.uid)) continue;
    const od = def(otra.tipo);
    if (od && chocanPiezas(d, pieza, od, otra, caja)) return otra.uid;
  }
  return null;
}

/** ¿Choca la pieza con alguna otra? */
export function chocaConAlguna(grafo: GrafoVehiculo, def: BuscarDef, pieza: PiezaColocada, ignorar: ReadonlySet<Uid> = new Set()): boolean {
  return conQueChoca(grafo, def, pieza, ignorar) !== null;
}

/** El punto más bajo de la pieza, en m (el suelo es y = 0). */
export function alturaMinima(def: BuscarDef, pieza: PiezaColocada): number {
  const d = def(pieza.tipo)!;
  const c = cajaOrientada(d, pieza);
  return c.centro.y - (c.mitad[0] * Math.abs(c.ejes[0].y) + c.mitad[1] * Math.abs(c.ejes[1].y) + c.mitad[2] * Math.abs(c.ejes[2].y));
}

function validar(grafo: GrafoVehiculo, def: BuscarDef, pieza: PiezaColocada): { valida: boolean; motivo?: string } {
  if (chocaConAlguna(grafo, def, pieza)) return { valida: false, motivo: 'choca con otra pieza' };
  if (alturaMinima(def, pieza) < -0.001 && grafo.piezas.length === 0) return { valida: false, motivo: 'queda bajo el suelo' };
  return { valida: true };
}

export function controlesDe(pieza: PiezaColocada, categoria: string): AsignacionControl[] {
  return controlesPorDefecto(categoria).map((accion) => ({ pieza: pieza.uid, accion, invertir: false }));
}

/** Uniones extra con puntos de otras piezas que quedan en el mismo sitio y de frente. */
function unionesVecinas(grafo: GrafoVehiculo, def: BuscarDef, pieza: PiezaColocada, yaUsado: string | null, objetivo: string | null): Union[] {
  const d = def(pieza.tipo)!;
  const libres = puntosLibres(grafo, def);
  const tipo = tipoUnionPara(d.categoria);
  const r: Union[] = [];
  const g = structuredClone(grafo);
  for (const mio of puntosEnVehiculo(d, pieza)) {
    if (mio.id === yaUsado || !mio.tipos.includes(tipo)) continue;
    for (const otro of libres) {
      if (`${otro.pieza}/${otro.id}` === objetivo) continue;
      if (otro.posicion.distanceTo(mio.posicion) < 0.01 && otro.normal.dot(mio.normal) < -0.99 && otro.tipos.includes(tipo)) {
        const u: Union = { uid: nuevoUid(g, 'u'), tipo, a: { pieza: otro.pieza, punto: otro.id }, b: { pieza: pieza.uid, punto: mio.id } };
        g.uniones.push(u);
        r.push(u);
        break;
      }
    }
  }
  return r;
}

/** Ángulo entre dos giros, en grados. */
const anguloEntre = (a: Quaternion, b: Quaternion) => (2 * Math.acos(Math.min(1, Math.abs(a.dot(b)))) * 180) / Math.PI;

/**
 * Giro de una pieza nueva que se engancha a un punto (snap to local axes). Se alinea en los ejes de la pieza objetivo, no en los
 * del vehículo: así un bloque sobre una pieza inclinada queda inclinado igual, cara con cara. Su punto de unión mira de frente al
 * objetivo (normales opuestas) y `giroGrados` lo gira sobre esa normal. Como la rotación se guarda en ángulos XYZ de a 15° (D-21),
 * se busca el giro sobre la normal más cercano al pedido que se puede escribir así sin error; si ninguno sirve, el que menos se
 * aparta. `puntos` va ordenado como en la definición; se prueba primero el que pide menos giro.
 */
export function orientarEnPunto(puntos: readonly PuntoUnion[], normalObjetivo: Vector3, qPadre: Quaternion, giroGrados = 0): { mio: PuntoUnion; rotacion: Vec3; errorGrados: number } | null {
  if (!puntos.length) return null;
  const inv = qPadre.clone().invert();
  // La normal del objetivo en el marco de su pieza: en un bloque girado sigue siendo un eje (±X, ±Y, ±Z).
  const local = normalObjetivo.clone().applyQuaternion(inv).normalize();
  const hacia = local.clone().negate();
  const orden = [...puntos].sort((a, b) => new Vector3(...b.normal).dot(hacia) - new Vector3(...a.normal).dot(hacia));
  let mejor: { mio: PuntoUnion; rotacion: Vec3; errorGrados: number } | null = null;
  for (const mio of orden) {
    const alinear = new Quaternion().setFromUnitVectors(new Vector3(...mio.normal).normalize(), hacia);
    for (let k = 0; k <= 12; k++) {
      for (const signo of k === 0 || k === 12 ? [1] : [1, -1]) {
        const giro = giroGrados + signo * k * 15;
        const q = qPadre.clone().multiply(new Quaternion().setFromAxisAngle(local, (giro * Math.PI) / 180).multiply(alinear));
        const rotacion = gradosDe(q);
        const errorGrados = anguloEntre(cuaternionDe(rotacion), q);
        if (errorGrados < 0.01) return { mio, rotacion, errorGrados: 0 };
        if (!mejor || errorGrados < mejor.errorGrados - 1e-9) mejor = { mio, rotacion, errorGrados };
      }
    }
  }
  return mejor;
}

/**
 * Candidata enganchada a un punto de unión del vehículo. La pieza nueva gira para que su punto mire al punto
 * objetivo (normales opuestas) y se desplaza para que los dos coincidan. `giroExtra` (grados) la gira sobre esa normal.
 */
export function candidataEnPunto(grafo: GrafoVehiculo, def: BuscarDef, tipo: string, objetivo: PuntoEnVehiculo, giroExtra: number | Vec3 = 0, extras?: ExtrasPieza): Candidata | null {
  const d = def(tipo);
  if (!d) return null;
  const tipoUnion = tipoUnionPara(d.categoria);
  const uid = nuevoUid(grafo, tipo === 'bloque' ? 'b' : tipo.slice(0, 1));
  const base: Omit<Candidata, 'valida' | 'pieza'> = { uniones: [], controles: [], objetivo: { pieza: objetivo.pieza, punto: objetivo.id } };
  const padre = grafo.piezas.find((x) => x.uid === objetivo.pieza);
  const orientado = orientarEnPunto(puntosUnionCon(d, tipo, extras).filter((p) => p.tipos.includes(tipoUnion)), objetivo.normal, padre ? cuaternionDe(padre.rotacion) : new Quaternion(), typeof giroExtra === 'number' ? giroExtra : 0);
  if (!orientado) return null;
  const { mio } = orientado;
  // Giro extra como vector: suma grados a los ángulos X, Y, Z de la pieza
  // (la pieza pivota sobre su punto de unión, que sigue coincidiendo con el del vehículo).
  let rot = orientado.rotacion;
  if (Array.isArray(giroExtra)) rot = rot.map((r, i) => normalizarGrados(r + giroExtra[i]!)) as Vec3;
  const qs = cuaternionDe(rot);
  const desplaz = new Vector3(...mio.posicion).applyQuaternion(qs);
  const pos = objetivo.posicion.clone().sub(desplaz);
  const pieza: PiezaColocada = { ...structuredClone(extras ?? {}), uid, tipo, posicion: v3(pos).map(redondear) as Vec3, rotacion: rot, enGrilla: true };

  if (!objetivo.tipos.includes(tipoUnion)) {
    return { ...base, pieza, valida: false, motivo: tipoUnion === 'bisagra' ? 'ese punto no admite bisagra' : 'ese punto solo admite bisagra (rueda)' };
  }
  const v = validar(grafo, def, pieza);
  const principal: Union = { uid: nuevoUid(grafo, 'u'), tipo: tipoUnion, a: { pieza: objetivo.pieza, punto: objetivo.id }, b: { pieza: uid, punto: mio.id } };
  // BL-MEC parte 2: un engranaje o una polea puesto en un agujero gira en él (bisagra con su giro en el agujero), como en un juego de armar.
  const enAgujero = d.acople && d.acople.clase !== 'cremallera' && padre ? agujeroDebajo(def, padre, objetivo) : null;
  if (enAgujero) {
    principal.tipo = 'bisagra';
    principal.ancla = v3(enAgujero.posicion).map(redondear) as Vec3;
    principal.eje = v3(enAgujero.eje).map(redondear) as Vec3;
  }
  const g2 = structuredClone(grafo);
  g2.uniones.push(principal);
  const extra = unionesVecinas(g2, def, pieza, mio.id, `${objetivo.pieza}/${objetivo.id}`);
  const c: Candidata = { ...base, pieza, uniones: [principal, ...extra], controles: controlesDe(pieza, d.categoria), valida: v.valida };
  if (v.motivo) c.motivo = v.motivo;
  return c;
}

/** El agujero de la pieza `padre` donde cae el punto objetivo (con su eje), o null si el punto no está en un agujero. */
function agujeroDebajo(def: BuscarDef, padre: PiezaColocada, objetivo: PuntoEnVehiculo): { posicion: Vector3; eje: Vector3 } | null {
  const dp = def(padre.tipo);
  if (!dp?.agujeros) return null;
  const h = agujeroCercano(dp, padre, objetivo.posicion);
  if (!h) return null;
  const fuera = objetivo.posicion.clone().sub(h.posicion);
  fuera.addScaledVector(h.eje, -fuera.dot(h.eje));
  if (fuera.length() > 1e-3) return null;
  const eje = h.eje.clone();
  if (eje.dot(objetivo.normal) < 0) eje.negate();
  return { posicion: h.posicion, eje };
}

/** Una pieza en el suelo, en la grilla. Con el vehículo ya empezado queda suelta (F18, D-165). `rot` la gira antes de apoyarla. */
export function candidataEnSuelo(grafo: GrafoVehiculo, def: BuscarDef, tipo: string, punto: Vector3, rot: Vec3 = [0, 0, 0], extras?: ExtrasPieza, op: { /** La altura del suelo (el piso de la mesa), en m. */ alturaM?: number; /** De a cuánto se corre por él, en m, en vez de la grilla. */ pasoM?: number } = {}): Candidata | null {
  const d = def(tipo);
  if (!d) return null;
  const base: PiezaColocada = { ...structuredClone(extras ?? {}), uid: '', tipo, posicion: [0, 0, 0], rotacion: rot, enGrilla: true };
  // Con giro, la pieza ocupa la caja alineada que la envuelve: de ella salen su medida en cada eje y la altura a la que se apoya.
  const c = cajaOrientada(d, base);
  const extension = (i: number) => c.mitad[0] * Math.abs(c.ejes[0].getComponent(i)) + c.mitad[1] * Math.abs(c.ejes[1].getComponent(i)) + c.mitad[2] * Math.abs(c.ejes[2].getComponent(i));
  const ajustar = (x: number, medida: number) => {
    if (op.pasoM) return Math.round(Math.round(x / op.pasoM) * op.pasoM * 1e4) / 1e4;
    const n = Math.max(1, Math.round(medida / CELDA_M));
    const off = n % 2 === 1 ? CELDA_M / 2 : 0;
    return redondear(Math.round((x - off) / CELDA_M) * CELDA_M + off);
  };
  const pieza: PiezaColocada = {
    ...structuredClone(extras ?? {}),
    uid: nuevoUid(grafo, tipo === 'bloque' ? 'b' : tipo.slice(0, 1)),
    tipo,
    posicion: [ajustar(punto.x, 2 * extension(0)), redondear(extension(1) + (op.alturaM ?? 0)), ajustar(punto.z, 2 * extension(2))],
    rotacion: [...rot],
    enGrilla: !op.pasoM,
  };
  // F18 (D-165): con piezas ya puestas también vale; queda suelta hasta que se una.
  if (chocaConAlguna(grafo, def, pieza)) return { pieza, uniones: [], controles: [], valida: false, motivo: 'choca con otra pieza', objetivo: null };
  return { pieza, uniones: [], controles: controlesDe(pieza, d.categoria), valida: true, objetivo: null };
}

/** El punto libre de una pieza más cercano al punto tocado, en la cara tocada. */
export function puntoBajo(grafo: GrafoVehiculo, def: BuscarDef, pieza: Uid, punto: Vector3, normal: Vector3): PuntoEnVehiculo | null {
  const libres = puntosLibres(grafo, def).filter((p) => p.pieza === pieza);
  let mejor: PuntoEnVehiculo | null = null;
  let dist = Infinity;
  for (const p of libres) {
    if (p.normal.dot(normal) < 0.7) continue;
    const dd = p.posicion.distanceTo(punto);
    if (dd < dist) {
      dist = dd;
      mejor = p;
    }
  }
  return mejor;
}

/** Aplica la candidata a una copia del grafo (para la vista previa). */
export function grafoCon(grafo: GrafoVehiculo, c: Candidata): GrafoVehiculo {
  const g = structuredClone(grafo);
  g.piezas.push(structuredClone(c.pieza));
  g.uniones.push(...structuredClone(c.uniones));
  g.controles.push(...structuredClone(c.controles));
  return g;
}

export function grafoSin(grafo: GrafoVehiculo, uid: Uid): GrafoVehiculo {
  const g = structuredClone(grafo);
  g.piezas = g.piezas.filter((p) => p.uid !== uid);
  g.uniones = g.uniones.filter((u) => u.a.pieza !== uid && u.b.pieza !== uid);
  g.cables = g.cables.filter((c) => c.desde !== uid && c.hasta !== uid);
  g.controles = g.controles.filter((c) => c.pieza !== uid);
  if (g.giros) {
    g.giros = girosConSusPiezas(g.giros, g.piezas);
    if (!g.giros.length) delete g.giros;
  }
  return g;
}

export function grafoConCable(grafo: GrafoVehiculo, desde: Uid, hasta: Uid): GrafoVehiculo {
  const g = structuredClone(grafo);
  g.cables.push({ uid: nuevoUid(g, 'c'), desde, hasta });
  return g;
}
