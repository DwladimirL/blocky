// Nodo `ensambles` (D-48): montar un ensamble en otra creación como copia. Puro: calcula el grafo nuevo y no toca el modelo
// (quien llama lo aplica con `ModeloVehiculo.aplicarCambio`, un paso de deshacer). La copia lleva uids nuevos, sus uniones de adentro,
// su soldadura con un id nuevo, sus cables, sus controles y su lógica con los uids traducidos, y se une al destino por un punto de montaje.
// Si no encaja (choca, el punto no admite la unión, ya está ocupado), no se aplica nada y el fantasma se muestra en rojo con el motivo.
import { copiarGiros } from '../catalogo/transmision-armada/giros';
import { Quaternion, Vector3 } from 'three';
import type { Uid, Vec3 } from '../contratos/comunes';
import type { BuscarDefinicion, DondeMontar, EnsambleGuardado, MontarEnsamble, PuntoMontaje } from '../contratos/ensambles';
import { normalizarNombre } from '../contratos/nombres';
import { MAX_RELACIONES } from '../contratos/relaciones';
import type { SuperficieBajoPuntero } from '../contratos/seleccion';
import type { GrafoVehiculo, PiezaColocada, Union } from '../contratos/vehiculo';
import { PUNTO_LIBRE } from '../contratos/vehiculo';
import { chocaConAlguna, orientarEnPunto, puntosLibres, tipoUnionPara } from '../editor/candidata';
import { unionesDeConectores } from '../editor/conectores/candidatas';
import { puntoFijoCercano } from '../editor/encaje-superficie';
import { unionesPorContacto } from '../editor/grupo';
import { cajaOrientada, cuaternionDe, esculpidaDe, gradosDe, normalizarGrados, puntosEnVehiculo, v3 } from '../vehiculo/geometria';
import { llevarGiro, llevarPunto, nuevoIdConjunto } from '../editor/mesa/conjuntos';
import { sumarRelaciones } from '../vehiculo/copiar-relaciones';
import { nuevoUid } from '../vehiculo/modelo';
import { sumarLogica } from './logica';

const redondear = (x: number) => Math.round(x * 10000) / 10000 || 0;

/** Lo que dice el montaje para la hoja: el fantasma (puesto aunque no encaje), por qué no encaja y por qué puntos encaja. */
export interface CalculoMontaje {
  ok: boolean;
  /** El destino con la copia puesta (válida o no): es lo que se dibuja como fantasma. Sin él (no se pudo ni poner), null. */
  fantasma: GrafoVehiculo | null;
  /** Uids de las piezas de la copia en `fantasma`. */
  piezas: Uid[];
  motivo?: string;
  /** Los puntos de montaje del ensamble que quedan unidos al destino (el elegido y los que encajan por contacto), por índice en `montaje`. */
  encajan: number[];
  /** Uids (en la copia) de las piezas que ya no están en el catálogo: van como «pieza faltante». */
  faltantes: Uid[];
  /** Avisos que no impiden montar (un nombre repetido que se quitó, la lógica que no se pudo sumar). */
  avisos: string[];
}

/** Texto de un tipo de punto de montaje, con su glifo (como en la lámina): «◆ Montaje», «⊙ Eje de salida»… */
export const GLIFO_MONTAJE: Record<PuntoMontaje['tipo'], string> = { montaje: '◆', 'eje-salida': '⊙', energia: '⚡', combustible: '⛽' };
export const NOMBRE_MONTAJE: Record<PuntoMontaje['tipo'], string> = { montaje: 'Montaje', 'eje-salida': 'Eje de salida', energia: 'Energía', combustible: 'Combustible' };

/** El prefijo de uid que usa el editor para una pieza de este tipo (como `duplicarGrupo`). */
const prefijo = (tipo: string) => (tipo === 'bloque' ? 'b' : tipo.slice(0, 1) || 'p');

/**
 * Copia el contenido del ensamble en `destino` con la transformación `q` (giro) y `t` (traslado): uids nuevos, soldadura nueva, uniones, cables,
 * controles y lógica traducidos. No comprueba choques ni une al destino.
 */
function copiarEn(destino: GrafoVehiculo, ensamble: EnsambleGuardado, q: Quaternion, t: Vector3, tipoExiste: (tipo: string) => boolean): { g: GrafoVehiculo; mapa: Map<Uid, Uid>; avisos: string[]; faltantes: Uid[] } {
  const g = structuredClone(destino);
  const c = ensamble.contenido.grafo;
  const mapa = new Map<Uid, Uid>();
  const soldaduras = new Map<string, string>();
  const avisos: string[] = [];
  const faltantes: Uid[] = [];
  // Los ids de soldadura son de su propio espacio: los nuevos no chocan con los del destino.
  const soldUsadas = new Set(destino.piezas.map((p) => p.soldadura).filter((x): x is string => !!x));
  const nombresDestino = new Set(destino.piezas.map((p) => p.nombre).filter((n): n is string => typeof n === 'string').map(normalizarNombre));
  // F17 (D-148): cada conjunto del ensamble entra como un conjunto nuevo, con su nombre.
  const conjuntos = new Map<string, string>();
  for (const k of c.conjuntos ?? []) {
    const id = nuevoIdConjunto(g);
    conjuntos.set(k.id, id);
    g.conjuntos = [...(g.conjuntos ?? []), { ...k, id, posicion: llevarPunto({ q, t }, k.posicion), rotacion: llevarGiro({ q, t }, k.rotacion) }];
  }
  const llevar = (v: Vec3) => v3(new Vector3(...v).applyQuaternion(q).add(t)).map(redondear) as Vec3;
  for (const p of c.piezas) {
    const nuevo = nuevoUid(g, prefijo(p.tipo));
    mapa.set(p.uid, nuevo);
    const copia: PiezaColocada = {
      ...structuredClone(p),
      uid: nuevo,
      posicion: llevar(p.posicion),
      rotacion: gradosDe(q.clone().multiply(cuaternionDe(p.rotacion)), 0.001).map((x) => normalizarGrados(Math.round(x * 1000) / 1000)) as Vec3,
      enGrilla: false,
    };
    if (p.soldadura) {
      if (!soldaduras.has(p.soldadura)) {
        let n = 1;
        while (soldUsadas.has(`s${n}`)) n++;
        soldUsadas.add(`s${n}`);
        soldaduras.set(p.soldadura, `s${n}`);
      }
      copia.soldadura = soldaduras.get(p.soldadura)!;
    }
    if (p.conjunto !== undefined) {
      const id = conjuntos.get(p.conjunto);
      if (id) copia.conjunto = id;
      else delete copia.conjunto;
    }
    if (copia.nombre !== undefined && nombresDestino.has(normalizarNombre(copia.nombre))) {
      avisos.push(`«${copia.nombre}» ya existe en esta creación: la copia queda con su nombre por defecto.`);
      delete copia.nombre;
    }
    if (!tipoExiste(p.tipo)) faltantes.push(nuevo);
    g.piezas.push(copia);
  }
  const unionesCopiadas = new Map<Uid, Uid>();
  for (const u of c.uniones) {
    const a = mapa.get(u.a.pieza);
    const b = mapa.get(u.b.pieza);
    if (!a || !b) continue;
    const nu: Union = { ...structuredClone(u), uid: nuevoUid(g, 'u'), a: { ...u.a, pieza: a }, b: { ...u.b, pieza: b } };
    if (u.ancla) nu.ancla = llevar(u.ancla);
    if (u.eje) nu.eje = v3(new Vector3(...u.eje).applyQuaternion(q).normalize()).map(redondear) as Vec3;
    g.uniones.push(nu);
    unionesCopiadas.set(u.uid, nu.uid);
  }
  const r = sumarRelaciones(g.relaciones, c.relaciones, mapa, unionesCopiadas);
  if (r.relaciones) g.relaciones = r.relaciones;
  if (r.sobran) avisos.push(`${r.sobran === 1 ? '1 relación no se copió' : `${r.sobran} relaciones no se copiaron`}: el vehículo ya tiene ${MAX_RELACIONES}.`);
  copiarGiros(g, c.giros, mapa, (x) => nuevoUid(x, 'g'));
  for (const k of c.cables) {
    const desde = mapa.get(k.desde);
    const hasta = mapa.get(k.hasta);
    if (desde && hasta) g.cables.push({ uid: nuevoUid(g, 'c'), desde, hasta });
  }
  for (const k of c.controles) {
    const pieza = mapa.get(k.pieza);
    if (pieza) g.controles.push({ ...k, pieza });
  }
  const l = sumarLogica(g.logica, c.logica, mapa);
  if (l.ok) {
    if (l.logica) g.logica = l.logica;
    else delete g.logica;
  } else avisos.push(`La lógica del ensamble no se copió: ${l.motivo}.`);
  return { g, mapa, avisos, faltantes };
}

/** Los puntos de montaje que quedaron unidos a una pieza del destino, por índice en `montaje`. */
function puntosQueEncajan(g: GrafoVehiculo, ensamble: EnsambleGuardado, mapa: ReadonlyMap<Uid, Uid>, def: BuscarDefinicion): number[] {
  const nuevas = new Set(mapa.values());
  const r: number[] = [];
  ensamble.montaje.forEach((m, i) => {
    const uid = mapa.get(m.pieza);
    const p = ensamble.contenido.grafo.piezas.find((x) => x.uid === m.pieza);
    const id = p && def(p.tipo)?.puntosUnion[m.punto]?.id;
    if (!uid || !id) return;
    const unido = g.uniones.some((u) => (u.a.pieza === uid && u.a.punto === id && !nuevas.has(u.b.pieza)) || (u.b.pieza === uid && u.b.punto === id && !nuevas.has(u.a.pieza)));
    if (unido) r.push(i);
  });
  return r;
}

/** F16 (D-138): las uniones por conector de la copia con lo que ya estaba: cada eje que pasa por un agujero y cada cara que comparte botones. */
function unionesPorConector(destino: GrafoVehiculo, g: GrafoVehiculo, def: BuscarDefinicion, piezas: readonly Uid[], principal: Uid): Union[] {
  const r: Union[] = [];
  for (const uid of piezas) {
    const p = g.piezas.find((x) => x.uid === uid)!;
    r.push(...unionesDeConectores({ ...g, piezas: destino.piezas, uniones: [...g.uniones, ...r] }, def, p, principal).uniones);
  }
  return r;
}

const parDe = (u: Union) => [u.a.pieza, u.b.pieza].sort().join('|');

/**
 * Calcula el montaje del ensamble en `destino` por `donde`, con `giroGrados` (múltiplo de 15) sobre la normal del punto. Devuelve también el fantasma
 * cuando no encaja, para dibujarlo en rojo. `tipoExiste` dice qué piezas siguen en el catálogo (por defecto, las que `def` conoce).
 */
export function calcularMontaje(destino: GrafoVehiculo, def: BuscarDefinicion, ensamble: EnsambleGuardado, donde: DondeMontar, giroGrados = 0): CalculoMontaje {
  const mal = (motivo: string, fantasma: GrafoVehiculo | null = null, piezas: Uid[] = [], faltantes: Uid[] = []): CalculoMontaje => ({ ok: false, fantasma, piezas, motivo, encajan: [], faltantes, avisos: [] });
  const tipoExiste = (tipo: string) => def(tipo) !== undefined;
  const m = ensamble.montaje[donde.montaje];
  if (!m) return mal('ese punto de montaje no está en el ensamble');
  const pe = ensamble.contenido.grafo.piezas.find((x) => x.uid === m.pieza);
  const de = pe && def(pe.tipo);
  if (!pe) return mal('el punto de montaje nombra una pieza que no está en el ensamble');
  if (!de) return mal(`la pieza del punto de montaje («${pe.tipo}») ya no existe en el juego: elige otro punto de montaje`);
  const idMio = de.puntosUnion[m.punto]?.id;
  const mio = idMio ? puntosEnVehiculo(de, pe).find((x) => x.id === idMio) : undefined;
  if (!mio) return mal('ese punto de montaje ya no existe en su pieza');

  const pd = destino.piezas.find((x) => x.uid === donde.pieza);
  const dd = pd && def(pd.tipo);
  if (!pd || !dd) return mal('elige una pieza de esta creación para montarlo');
  const idSuyo = dd.puntosUnion[donde.punto]?.id;
  const suyo = idSuyo ? puntosEnVehiculo(dd, pd).find((x) => x.id === idSuyo) : undefined;
  if (!suyo) return mal('ese punto de unión no existe en la pieza');
  if (destino.uniones.some((u) => (u.a.pieza === pd.uid && u.a.punto === suyo.id) || (u.b.pieza === pd.uid && u.b.punto === suyo.id))) {
    return mal('ese punto de unión ya está ocupado: llévalo a un punto amarillo (libre)');
  }

  // Giro: el punto de montaje mira de frente al punto del destino, alineado con los ejes de la pieza destino (snap to local axes, D-21), más `giroGrados`.
  const or = orientarEnPunto([{ id: mio.id, posicion: v3(mio.posicion), normal: v3(mio.normal), tipos: mio.tipos }], suyo.normal, cuaternionDe(pd.rotacion), giroGrados);
  if (!or) return mal('no se pudo orientar el ensamble en ese punto');
  const q = cuaternionDe(or.rotacion);
  const t = suyo.posicion.clone().sub(mio.posicion.clone().applyQuaternion(q));
  const { g, mapa, avisos, faltantes } = copiarEn(destino, ensamble, q, t, tipoExiste);
  const nuevas = new Set(mapa.values());
  const piezas = [...nuevas];
  const uidMio = mapa.get(m.pieza)!;

  const tipo = tipoUnionPara(de.categoria);
  const etiqueta = `${GLIFO_MONTAJE[m.tipo]} ${NOMBRE_MONTAJE[m.tipo].toLowerCase()}`;
  if (!mio.tipos.includes(tipo)) return mal(`el punto de montaje ${etiqueta} no admite una unión ${tipo}`, g, piezas, faltantes);
  if (!suyo.tipos.includes(tipo)) return mal(tipo === 'bisagra' ? 'ese punto del destino no admite bisagra' : 'ese punto del destino solo admite bisagra (rueda)', g, piezas, faltantes);

  for (const uid of piezas) {
    const p = g.piezas.find((x) => x.uid === uid)!;
    if (!def(p.tipo)) continue;
    if (chocaConAlguna(g, def, p, nuevas)) {
      const otra = g.piezas.find((x) => !nuevas.has(x.uid) && def(x.tipo) && chocaConAlguna({ ...g, piezas: [x] }, def, p));
      return mal(`choca con ${otra ? `«${otra.nombre ?? def(otra.tipo)!.nombre}»` : 'otra pieza'}: gíralo 15° o llévalo a otro punto`, g, piezas, faltantes);
    }
  }
  const principal: Union = { uid: nuevoUid(g, 'u'), tipo, a: { pieza: pd.uid, punto: suyo.id }, b: { pieza: uidMio, punto: mio.id } };
  g.uniones.push(principal);
  // F16: los ejes que quedaron dentro de un agujero (o los botones que coinciden con otra pieza) se unen por su conector.
  g.uniones.push(...unionesPorConector(destino, g, def, piezas, pd.uid).filter((u) => parDe(u) !== parDe(principal)));
  // Lo demás que quede apoyado cara con cara también se une fijo (como un grupo movido).
  g.uniones.push(...unionesPorContacto(g, def, nuevas));
  const conRuedas = unirRuedasEnSusPuntos(g, def, piezas);
  return { ok: true, fantasma: conRuedas, piezas, encajan: puntosQueEncajan(conRuedas, ensamble, mapa, def), faltantes, avisos };
}

/**
 * F10 (D-94, `encaje-superficie` D-90): el montaje de una pieza de «Mis piezas» (o un ensamble) sobre la superficie tocada `sup`, como cualquier pieza.
 * Cerca de un punto fijo libre de una cara de fábrica (`IMAN_PUNTO_FIJO_M`) usa ese punto (`calcularMontaje`, giros de 15° en los ejes de la pieza);
 * si no, el punto de montaje `montaje` del ensamble mira de frente a la cara, se apoya en el punto tocado y se une fijo en un punto libre (`PUNTO_LIBRE`, con `ancla`).
 * `giroGrados` gira la copia sobre la normal de la cara. Pura: no toca el modelo. Si no encaja, devuelve el fantasma con su motivo, como `calcularMontaje`.
 */
export function calcularMontajeEnSuperficie(destino: GrafoVehiculo, def: BuscarDefinicion, ensamble: EnsambleGuardado, sup: SuperficieBajoPuntero, montaje = 0, giroGrados = 0): CalculoMontaje {
  const mal = (motivo: string, fantasma: GrafoVehiculo | null = null, piezas: Uid[] = [], faltantes: Uid[] = []): CalculoMontaje => ({ ok: false, fantasma, piezas, motivo, encajan: [], faltantes, avisos: [] });
  const objetivo = destino.piezas.find((x) => x.uid === sup.pieza);
  const dObj = objetivo && def(objetivo.tipo);
  if (!objetivo || !dObj) return mal('elige una pieza de esta creación para ponerla encima');
  const esculpida = !!esculpidaDe(dObj, objetivo);
  // El imán de los puntos fijos (como `encajar`): en una cara de fábrica, cerca de un punto libre, va a ese punto.
  const fijo = esculpida ? null : puntoFijoCercano(destino, def, sup);
  if (fijo) {
    const indice = dObj.puntosUnion.findIndex((p) => p.id === fijo.id);
    if (indice >= 0) {
      const r = calcularMontaje(destino, def, ensamble, { pieza: sup.pieza, punto: indice, montaje }, giroGrados);
      if (r.ok) return r;
    }
  }
  if (dObj.categoria === 'rueda' || dObj.categoria === 'rueda-tren') return mal('no se apoya sobre una rueda: elige otra cara');
  const m = ensamble.montaje[montaje];
  if (!m) return mal('ese punto de montaje no está en el ensamble');
  const pe = ensamble.contenido.grafo.piezas.find((x) => x.uid === m.pieza);
  const de = pe && def(pe.tipo);
  if (!pe) return mal('el punto de montaje nombra una pieza que no está en el ensamble');
  if (!de) return mal(`la pieza del punto de montaje («${pe.tipo}») ya no existe en el juego: elige otro punto de montaje`);
  const idMio = de.puntosUnion[m.punto]?.id;
  const mio = idMio ? puntosEnVehiculo(de, pe).find((x) => x.id === idMio) : undefined;
  if (!mio) return mal('ese punto de montaje ya no existe en su pieza');
  const tipo = tipoUnionPara(de.categoria);
  if (tipo !== 'fija') return mal('ese punto de montaje es de una rueda: llévalo a un punto amarillo (libre)');

  const n = new Vector3(...sup.normal).normalize();
  const nMio = mio.normal.clone().normalize();
  const q = new Quaternion().setFromAxisAngle(n, (giroGrados * Math.PI) / 180).multiply(new Quaternion().setFromUnitVectors(nMio, n.clone().negate()));
  const ancla = new Vector3(...sup.punto);
  const t = ancla.clone().sub(mio.posicion.clone().applyQuaternion(q));
  const { g, mapa, avisos, faltantes } = copiarEn(destino, ensamble, q, t, (x) => def(x) !== undefined);
  const nuevas = new Set(mapa.values());
  const piezas = [...nuevas];
  // La pieza tocada no cuenta para el choque si está esculpida: su caja no es su forma y la copia se apoya en su cara real (como `candidataEnSuperficie`).
  const ignorar = new Set<Uid>(esculpida ? [...nuevas, sup.pieza] : nuevas);
  for (const uid of piezas) {
    const p = g.piezas.find((x) => x.uid === uid)!;
    if (!def(p.tipo)) continue;
    if (chocaConAlguna(g, def, p, ignorar)) {
      const otra = g.piezas.find((x) => !ignorar.has(x.uid) && def(x.tipo) && chocaConAlguna({ ...g, piezas: [x] }, def, p));
      return mal(`no cabe aquí: chocaría con ${otra ? `«${otra.nombre ?? def(otra.tipo)!.nombre}»` : 'otra pieza'}. Llévala por la cara o gírala`, g, piezas, faltantes);
    }
  }
  const principal: Union = {
    uid: nuevoUid(g, 'u'),
    tipo: 'fija',
    a: { pieza: sup.pieza, punto: PUNTO_LIBRE, normal: v3(n).map((x) => Math.round(x * 1e6) / 1e6 || 0) as Vec3 },
    b: { pieza: mapa.get(m.pieza)!, punto: mio.id },
    ancla: v3(ancla).map(redondear) as Vec3,
  };
  const conectadas = unionesPorConector(destino, g, def, piezas, sup.pieza);
  // Con botones que coinciden, la unión va entre los puntos con nombre de las dos caras; si no, en el punto libre tocado.
  if (!conectadas.some((u) => parDe(u) === parDe(principal))) g.uniones.push(principal);
  g.uniones.push(...conectadas);
  g.uniones.push(...unionesPorContacto(g, def, nuevas).filter((u) => !conectadas.some((c) => parDe(c) === parDe(u))));
  return { ok: true, fantasma: unirRuedasEnSusPuntos(g, def, piezas), piezas, encajan: [montaje], faltantes, avisos };
}

/** Cuánto pueden separarse el eje de una rueda montada y un punto amarillo para unirlos con su bisagra, en m. */
const EJE_EN_PUNTO_M = 0.02;

/**
 * Cierre de la tanda 6 de F10 (movido aquí desde taller.ts en BL-T10-CIERRE, para que el MCP y cualquiera que monte reciban el mismo grafo): una pieza
 * de «Mis piezas» (o un ensamble) con varias ruedas se monta por un solo punto de montaje; las otras ruedas caían justo sobre un punto amarillo del
 * vehículo pero quedaban sueltas (sin su bisagra), y al probar se soltaban. Une cada rueda nueva sin ninguna unión a un punto libre de una pieza de
 * afuera que esté en su eje (a menos de 2 cm, normales opuestas), con una bisagra como al colocar una rueda. Pura: devuelve una copia.
 */
export function unirRuedasEnSusPuntos(g: GrafoVehiculo, def: BuscarDefinicion, nuevas: readonly Uid[]): GrafoVehiculo {
  const nuevasSet = new Set(nuevas);
  const r = structuredClone(g);
  for (const uid of nuevas) {
    const p = r.piezas.find((x) => x.uid === uid);
    const d = p && def(p.tipo);
    if (!p || !d || tipoUnionPara(d.categoria) !== 'bisagra') continue;
    if (r.uniones.some((u) => u.a.pieza === uid || u.b.pieza === uid)) continue;
    const ejes = puntosEnVehiculo(d, p).filter((x) => x.tipos.includes('bisagra'));
    const libres = puntosLibres(r, def).filter((x) => !nuevasSet.has(x.pieza) && x.tipos.includes('bisagra'));
    for (const eje of ejes) {
      const suyo = libres.find((x) => x.posicion.distanceTo(eje.posicion) <= EJE_EN_PUNTO_M && x.normal.dot(eje.normal) < -0.9);
      if (!suyo) continue;
      r.uniones.push({ uid: nuevoUid(r, 'u'), tipo: 'bisagra', a: { pieza: suyo.pieza, punto: suyo.id }, b: { pieza: uid, punto: eje.id } });
      break;
    }
  }
  return r;
}

/** Monta una copia del ensamble en `destino`, unida por `donde`. Cumple `MontarEnsamble` (`giroGrados` es opcional y extra: −15°/+15° de la hoja). */
export function montarEnsamble(destino: GrafoVehiculo, def: BuscarDefinicion, ensamble: EnsambleGuardado, donde: DondeMontar, giroGrados = 0): ReturnType<MontarEnsamble> {
  const r = calcularMontaje(destino, def, ensamble, donde, giroGrados);
  if (!r.ok || !r.fantasma) return { ok: false, motivo: r.motivo ?? 'no encaja', fantasma: true };
  return { ok: true, grafo: r.fantasma, piezas: r.piezas };
}
/** Comprobación de tipo: `montarEnsamble` cumple la firma del contrato. */
export const MONTAR_ENSAMBLE: MontarEnsamble = montarEnsamble;

/**
 * Monta el ensamble en una creación vacía (el banco de pruebas o un vehículo nuevo): sin girar, centrado en X y Z y apoyado en el suelo.
 * Con piezas en el destino no se usa: hay que elegir un punto (`montarEnsamble`).
 */
export function montarEnVacio(destino: GrafoVehiculo, def: BuscarDefinicion, ensamble: EnsambleGuardado): { ok: true; grafo: GrafoVehiculo; piezas: Uid[] } | { ok: false; motivo: string } {
  if (destino.piezas.length) return { ok: false, motivo: 'esta creación ya tiene piezas: elige un punto de unión para montarlo' };
  let minY = Infinity;
  for (const p of ensamble.contenido.grafo.piezas) {
    const d = def(p.tipo);
    if (!d) continue;
    const c = cajaOrientada(d, p);
    minY = Math.min(minY, c.centro.y - (c.mitad[0] * Math.abs(c.ejes[0].y) + c.mitad[1] * Math.abs(c.ejes[1].y) + c.mitad[2] * Math.abs(c.ejes[2].y)));
  }
  if (!Number.isFinite(minY)) return { ok: false, motivo: 'ninguna pieza del ensamble existe en el juego' };
  const { g, mapa } = copiarEn(destino, ensamble, new Quaternion(), new Vector3(0, -minY, 0), (t) => def(t) !== undefined);
  return { ok: true, grafo: g, piezas: [...mapa.values()] };
}
