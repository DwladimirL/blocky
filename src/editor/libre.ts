// Nodo `editor-construccion`: colocar libre (free placement), fuera de la grilla de 0,5 m. La pieza se apoya pegada
// a la superficie que apunta el cursor, en el punto exacto, con el giro que se elija; `enGrilla` queda en false.
// Es válida si no choca y si toca un punto de unión del vehículo (el fantasma sale rojo si no) o si se deja en el suelo, suelta (F18, D-165).
import { Vector3 } from 'three';
import type { Uid, Vec3 } from '../contratos/comunes';
import type { GrafoVehiculo, PiezaColocada, Union } from '../contratos/vehiculo';
import type { BuscarDef } from '../vehiculo/geometria';
import { cajaOrientada, puntosEnVehiculo, v3 } from '../vehiculo/geometria';
import { nuevoUid } from '../vehiculo/modelo';
import type { Candidata, ExtrasPieza } from './candidata';
import { alturaMinima, chocaConAlguna, controlesDe, puntosLibres, tipoUnionPara } from './candidata';

/** Distancia a la que un punto de unión del vehículo cuenta como «tocado» por la pieza libre, en m. */
export const TOLERANCIA_CONTACTO_M = 0.03;

export interface ImpactoLibre {
  pieza: Uid;
  punto: Vector3;
  normal: Vector3;
}

const redondear = (x: number) => Math.round(x * 1000) / 1000;

/** Cuánto sobresale la caja de la pieza, girada, en la dirección `n` (semiancho proyectado). */
function extension(def: BuscarDef, tipo: string, rot: Vec3, n: Vector3, extras?: ExtrasPieza): number {
  const d = def(tipo)!;
  const c = cajaOrientada(d, { ...structuredClone(extras ?? {}), uid: '', tipo, posicion: [0, 0, 0], rotacion: rot, enGrilla: false });
  return c.mitad[0] * Math.abs(c.ejes[0].dot(n)) + c.mitad[1] * Math.abs(c.ejes[1].dot(n)) + c.mitad[2] * Math.abs(c.ejes[2].dot(n));
}

/** Distancia del punto a la superficie de la caja orientada (0 si está sobre ella; negativa si está adentro). */
function distanciaASuperficie(p: Vector3, pieza: PiezaColocada, def: BuscarDef): number {
  const c = cajaOrientada(def(pieza.tipo)!, pieza);
  const rel = p.clone().sub(c.centro);
  const local = c.ejes.map((e) => rel.dot(e));
  const fuera = local.map((v, i) => Math.abs(v) - c.mitad[i]!);
  const maxFuera = Math.max(...fuera);
  if (maxFuera <= 0) return maxFuera;
  return Math.hypot(...fuera.map((f) => Math.max(0, f)));
}

/** BL-MOD parte 4: pasos del imán al colocar libre, en m (0 = exacto, al milímetro). */
export const PASOS_LIBRE_M = [0, 0.05, 0.1, 0.25, 0.5] as const;

export interface OpcionesLibre {
  /** Paso del imán sobre la cara apuntada, en m, medido desde el centro de la pieza apuntada (0 o ausente: exacto). */
  pasoM?: number;
}

/**
 * BL-MOD parte 4: lleva el punto apuntado a la sub-grilla de la cara: sus coordenadas a lo largo de la cara (en los ejes de la pieza
 * apuntada, desde su centro) saltan de `paso` en `paso`; la de la normal no cambia. Sin pieza apuntada, la grilla del suelo en X y Z.
 */
export function aSubgrilla(grafo: GrafoVehiculo, def: BuscarDef, impacto: ImpactoLibre | null, punto: Vector3, paso: number): Vector3 {
  if (!(paso > 0)) return punto.clone();
  const r = (v: number) => Math.round(v / paso) * paso;
  const p = impacto && grafo.piezas.find((x) => x.uid === impacto.pieza);
  const d = p && def(p.tipo);
  if (!p || !d) return new Vector3(r(punto.x), punto.y, r(punto.z));
  const c = cajaOrientada(d, p);
  const rel = punto.clone().sub(c.centro);
  const n = impacto!.normal.clone().normalize();
  const fuera = new Vector3();
  for (const e of c.ejes) {
    const k = rel.dot(e);
    fuera.addScaledVector(e, Math.abs(e.dot(n)) > 0.9 ? k : r(k));
  }
  return c.centro.clone().add(fuera);
}

/**
 * Candidata libre. `impacto` es la cara del vehículo que apunta el cursor; sin vehículo, `suelo` es el punto del suelo.
 * `rotacion` es el giro absoluto de la pieza (X, Y, Z en grados, pasos de 15°).
 */
export function candidataLibre(grafo: GrafoVehiculo, def: BuscarDef, tipo: string, rotacion: Vec3, impacto: ImpactoLibre | null, suelo: Vector3 | null, extras?: ExtrasPieza, opciones: OpcionesLibre = {}): Candidata | null {
  const d = def(tipo);
  if (!d) return null;
  const apuntado = impacto ? impacto.punto : suelo;
  if (!apuntado) return null;
  const punto = aSubgrilla(grafo, def, impacto, apuntado, opciones.pasoM ?? 0);
  const n = impacto ? impacto.normal.clone().normalize() : new Vector3(0, 1, 0);
  const centro = punto.clone().addScaledVector(n, extension(def, tipo, rotacion, n, extras));
  const pieza: PiezaColocada = {
    ...structuredClone(extras ?? {}),
    uid: nuevoUid(grafo, tipo === 'bloque' ? 'b' : tipo.slice(0, 1)),
    tipo,
    posicion: v3(centro).map(redondear) as Vec3,
    rotacion: [...rotacion],
    enGrilla: false,
  };
  const base = { pieza, uniones: [] as Union[], controles: [] as Candidata['controles'], objetivo: null as Candidata['objetivo'] };
  if (chocaConAlguna(grafo, def, pieza)) return { ...base, valida: false, motivo: 'choca con otra pieza' };
  if (alturaMinima(def, pieza) < -0.001) return { ...base, valida: false, motivo: 'queda bajo el suelo' };
  if (grafo.piezas.length === 0) return { ...base, controles: controlesDe(pieza, d.categoria), valida: true };

  // ¿Toca un punto de unión libre? Un punto del vehículo cuenta si coincide con uno de la pieza o, en una pieza de
  // estructura, si está sobre su superficie. Cada punto de la pieza sirve una sola vez.
  const tipoUnion = tipoUnionPara(d.categoria);
  const mios = puntosEnVehiculo(d, pieza).filter((p) => p.tipos.includes(tipoUnion));
  const usados = new Set<string>();
  const uniones: Union[] = [];
  const g2 = structuredClone(grafo);
  const libres = puntosLibres(grafo, def)
    .filter((p) => p.tipos.includes(tipoUnion))
    .sort((a, b) => a.posicion.distanceTo(punto) - b.posicion.distanceTo(punto));
  for (const otro of libres) {
    const coincide = mios.filter((m) => !usados.has(m.id) && m.posicion.distanceTo(otro.posicion) <= TOLERANCIA_CONTACTO_M);
    let mio = coincide.sort((a, b) => a.posicion.distanceTo(otro.posicion) - b.posicion.distanceTo(otro.posicion))[0];
    if (!mio && d.categoria === 'estructura' && Math.abs(distanciaASuperficie(otro.posicion, pieza, def)) <= TOLERANCIA_CONTACTO_M) {
      // Sobre la superficie: la cara de la pieza que mira de frente al punto.
      mio = mios.filter((m) => !usados.has(m.id)).sort((a, b) => a.normal.dot(otro.normal) - b.normal.dot(otro.normal))[0];
    }
    if (!mio) continue;
    usados.add(mio.id);
    const u: Union = { uid: nuevoUid(g2, 'u'), tipo: tipoUnion, a: { pieza: otro.pieza, punto: otro.id }, b: { pieza: pieza.uid, punto: mio.id } };
    g2.uniones.push(u);
    uniones.push(u);
  }
  // BL-MOD parte 4: apoyada en cualquier lugar de la cara de un bloque (no solo en su punto de unión): se une fija a esa cara. Así una pieza
  // chica va donde se quiera sobre una grande. Solo uniones fijas: una bisagra necesita su punto de giro.
  if (uniones.length === 0 && impacto && tipoUnion === 'fija') {
    const objetivo = grafo.piezas.find((x) => x.uid === impacto.pieza);
    const dObj = objetivo && def(objetivo.tipo);
    if (objetivo && dObj?.categoria === 'estructura') {
      const suya = puntosEnVehiculo(dObj, objetivo).filter((x) => x.normal.dot(n) > 0.9).sort((a, b) => a.posicion.distanceTo(punto) - b.posicion.distanceTo(punto))[0];
      const mia = mios.filter((x) => x.normal.dot(n) < -0.9).sort((a, b) => a.posicion.distanceTo(punto) - b.posicion.distanceTo(punto))[0];
      if (suya && mia && Math.abs(distanciaASuperficie(mia.posicion, objetivo, def)) <= TOLERANCIA_CONTACTO_M) {
        uniones.push({ uid: nuevoUid(g2, 'u'), tipo: 'fija', a: { pieza: objetivo.uid, punto: suya.id }, b: { pieza: pieza.uid, punto: mia.id } });
      }
    }
  }
  // F18 (D-165): apoyada en el suelo y sin tocar nada, vale: queda suelta hasta que se una.
  if (uniones.length === 0 && !impacto) return { ...base, controles: controlesDe(pieza, d.categoria), valida: true };
  if (uniones.length === 0) return { ...base, valida: false, motivo: 'no toca ningún punto de unión del vehículo' };
  const objetivo = { pieza: uniones[0]!.a.pieza, punto: uniones[0]!.a.punto };
  return { ...base, uniones, objetivo, controles: controlesDe(pieza, d.categoria), valida: true };
}
