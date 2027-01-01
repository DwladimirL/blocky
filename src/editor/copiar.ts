// Nodo `editor-construccion` (BL-VR-4): copiar, pegar y duplicar una pieza; F10 (BL-T10-SELECCION): también varias. Puro: se prueba en Node.
// Pegar no suelta la pieza en cualquier lado: la copia queda como candidata (el fantasma), con su forma, escultura, material y ajustes,
// y se engancha a un punto de unión como cualquier pieza nueva. Así nunca queda una copia suelta ni metida dentro de otra.
import { Box3, Vector3 } from 'three';
import { copiarGiros, girosDeAdentro } from '../catalogo/transmision-armada/giros';
import type { Uid, Vec3 } from '../contratos/comunes';
import { papelDeTipo, type PapelMotor } from '../contratos/motor-chico';
import type { RelacionPosicion } from '../contratos/relaciones';
import type { Giro } from '../contratos/transmision';
import type { AsignacionControl, GrafoVehiculo, PiezaColocada, Union } from '../contratos/vehiculo';
import { PUNTO_LIBRE } from '../contratos/vehiculo';
import { relacionesDeAdentro, sumarRelaciones } from '../vehiculo/copiar-relaciones';
import type { BuscarDef } from '../vehiculo/geometria';
import { cajaPieza, puntosEnVehiculo, v3 } from '../vehiculo/geometria';
import { nuevoUid } from '../vehiculo/modelo';
import type { ExtrasPieza } from './candidata';
import { chocaConAlguna } from './candidata';
import { unionesMovilesQueSiguen, unionesPorContacto } from './grupo';

/** Lo que guarda el portapapeles del taller: el tipo, lo que la pieza lleva y su nombre en el catálogo para los avisos. */
export interface PiezaCopiada {
  tipo: string;
  extras: ExtrasPieza;
  /** «Bloque», «Rueda»… para «Bloque copiado». */
  nombre: string;
  /** El giro que tenía, en grados: la copia libre (fuera de la grilla) sale con este giro. */
  rotacion: [number, number, number];
}

/** `malla` y `rasgos` (F16): la copia de una pieza moldeada o con dibujos sale igual, y sus dibujos se siguen pudiendo cambiar. `medidas` (F17): sale con el largo elegido. `transmision` (F19): con sus ajustes a mano. `color`, `acabado` y `pasos` (F20, F23): sale pintada igual y sus pasos se siguen pudiendo cambiar. Van en `extras` aunque `ExtrasPieza` no los nombra. */
const CAMPOS: readonly (keyof PiezaColocada)[] = ['parametros', 'esculpido', 'malla', 'rasgos', 'material', 'motor', 'actuador', 'rueda', 'medidas', 'transmision', 'color', 'acabado', 'pasos', 'motorPropio'];

/** Lo que se lleva una copia de la pieza: solo los campos que tiene (sin uid, lugar, nombre ni soldadura). */
export function extrasDe(p: PiezaColocada): ExtrasPieza {
  const r: ExtrasPieza = {};
  for (const c of CAMPOS) {
    const v = p[c];
    if (v !== undefined) (r as Record<string, unknown>)[c] = structuredClone(v);
  }
  return r;
}

/** Copia la pieza `uid` del grafo, o da el motivo por el que no se puede. */
export function copiarPieza(grafo: GrafoVehiculo, def: BuscarDef, uid: string | null | undefined): { ok: true; copia: PiezaCopiada } | { ok: false; motivo: string } {
  if (!uid) return { ok: false, motivo: 'elige una pieza o pon el cursor sobre ella' };
  const p = grafo.piezas.find((x) => x.uid === uid);
  if (!p) return { ok: false, motivo: 'esa pieza ya no está' };
  const d = def(p.tipo);
  if (!d) return { ok: false, motivo: 'esa pieza no está en el catálogo' };
  return { ok: true, copia: { tipo: p.tipo, extras: extrasDe(p), nombre: d.nombre, rotacion: [...p.rotacion] } };
}

/** «Bloque copiado» o «Bloque copiado (escala 2 × 1 × 1, acero)»: qué se lleva la copia, para el aviso. */
export function textoCopia(c: PiezaCopiada): string {
  const partes: string[] = [];
  const e = c.extras.parametros?.escala;
  if (e && e.some((x) => x !== 1)) partes.push(`escala ${e.map((x) => String(Math.round(x * 100) / 100).replace('.', ',')).join(' × ')}`);
  if (c.extras.esculpido) partes.push('esculpida');
  if (c.extras.material) partes.push(c.extras.material);
  if (c.extras.motor) partes.push(`${c.extras.motor.cilindros.length} cilindro(s)`);
  if (c.extras.rueda) partes.push(`rueda de ${String(Math.round(c.extras.rueda.radioM * 200) / 2).replace('.', ',')} cm de radio`);
  return partes.length ? `${c.nombre} copiado (${partes.join(', ')})` : `${c.nombre} copiado`;
}

// — F10 (BL-T10-SELECCION, D-93): copiar y pegar cualquier selección (varias piezas, lo unido, todo el vehículo) —

/**
 * Lo que guarda el portapapeles cuando se copia más de una pieza: las piezas tal cual (forma, material, ajustes, soldadura), las uniones de adentro,
 * las uniones que giran o deslizan hacia afuera (la bisagra de una rueda: al pegar se rehace sobre la pieza que quede debajo) y los controles.
 * `centro` y `mitad`: la caja alineada del conjunto en el marco del vehículo (m), para apoyarlo en la superficie al pegar.
 */
export interface GrupoCopiado {
  piezas: PiezaColocada[];
  uniones: Union[];
  /** Uniones móviles con un extremo afuera; el extremo de afuera es la pieza de entonces (se cambia por la de debajo al pegar). */
  externas: Union[];
  controles: AsignacionControl[];
  /** F19 (D-173): los giros entre esas piezas: el cardán con su diferencial y los semiejes. */
  giros?: Giro[];
  /** F22 (D-193): las relaciones que quedan enteras dentro. La que va a una pieza de afuera no viaja. */
  relaciones?: RelacionPosicion[];
  centro: Vec3;
  mitad: Vec3;
  /** «Bloque» si son todas del mismo tipo, «Pieza» si no: para «3 Bloque copiadas»… lo arma `textoCopiaGrupo`. */
  nombre: string;
}

/** Lo que hay en el portapapeles del taller: una pieza (se pega como candidata, BL-VR-4) o un grupo (se pega con `pegarGrupo`). */
export type Portapapeles = { tipo: 'pieza'; copia: PiezaCopiada } | { tipo: 'grupo'; copia: GrupoCopiado };

const r4 = (x: number) => Math.round(x * 10000) / 10000 || 0;

/** La caja alineada (en el marco del vehículo) de esas piezas. Vacía si ninguna tiene tipo en el catálogo. */
function cajaDe(piezas: readonly PiezaColocada[], def: BuscarDef): Box3 {
  const caja = new Box3();
  for (const p of piezas) {
    const d = def(p.tipo);
    if (d) caja.union(cajaPieza(d, p));
  }
  return caja;
}

/**
 * Copia varias piezas (las de `uids` y las soldadas con ellas, que van juntas). Da el motivo si no se puede: nada elegido, una pieza que ya no está
 * o una cuyo tipo no está en el catálogo (como Duplicar).
 */
export function copiarGrupo(grafo: GrafoVehiculo, def: BuscarDef, uids: readonly Uid[]): { ok: true; copia: GrupoCopiado } | { ok: false; motivo: string } {
  const quiero = new Set(uids);
  const soldaduras = new Set(grafo.piezas.filter((p) => quiero.has(p.uid) && p.soldadura).map((p) => p.soldadura!));
  const piezas = grafo.piezas.filter((p) => quiero.has(p.uid) || (p.soldadura !== undefined && soldaduras.has(p.soldadura)));
  if (piezas.length === 0) return { ok: false, motivo: uids.length ? 'esas piezas ya no están' : 'elige las piezas que quieres copiar' };
  const faltante = piezas.find((p) => !def(p.tipo));
  if (faltante) return { ok: false, motivo: 'hay una pieza que no está en el catálogo: quítala o elige sin ella' };
  const dentro = new Set(piezas.map((p) => p.uid));
  const caja = cajaDe(piezas, def);
  const centro = v3(caja.getCenter(new Vector3())).map(r4) as Vec3;
  const mitad = v3(caja.getSize(new Vector3()).multiplyScalar(0.5)).map(r4) as Vec3;
  const tipos = new Set(piezas.map((p) => p.tipo));
  const nombre = tipos.size === 1 ? def(piezas[0]!.tipo)!.nombre : 'Pieza';
  const uniones = grafo.uniones.filter((u) => dentro.has(u.a.pieza) && dentro.has(u.b.pieza)).map((u) => structuredClone(u));
  return {
    ok: true,
    copia: {
      piezas: piezas.map((p) => structuredClone(p)),
      uniones,
      externas: grafo.uniones
        .filter((u) => (u.tipo === 'bisagra' || u.tipo === 'corredera' || u.tipo === 'rotula') && dentro.has(u.a.pieza) !== dentro.has(u.b.pieza))
        .map((u) => structuredClone(u)),
      controles: grafo.controles.filter((c) => dentro.has(c.pieza)).map((c) => ({ ...c })),
      ...girosDeAdentro(grafo.giros, dentro),
      ...relacionesDeAdentro(grafo.relaciones, dentro, new Set(uniones.map((u) => u.uid))),
      centro,
      mitad,
      nombre,
    },
  };
}

/** «3 piezas copiadas» o «2 Rueda copiadas»: el aviso de Copiar con varias. */
export function textoCopiaGrupo(c: GrupoCopiado): string {
  const n = c.piezas.length;
  return c.nombre === 'Pieza' ? `${n} piezas copiadas` : `${n} × ${c.nombre} copiadas`;
}

/**
 * Dónde se pega: la superficie bajo el puntero (D-90, `SuperficieBajoPuntero`: pieza, punto y normal de la cara) o, con el taller vacío o al aire,
 * un punto del suelo (normal hacia arriba, sin pieza).
 */
export interface DestinoPegar {
  pieza: Uid | null;
  punto: Vec3;
  normal: Vec3;
}

/** Lo que da pegar: el grafo con la copia (o el de la vista previa, si no se puede), las piezas nuevas y avisos. */
export interface ResultadoPegar {
  ok: boolean;
  grafo: GrafoVehiculo;
  piezas: Uid[];
  motivo?: string;
  avisos: string[];
}

/** Las piezas de un motor chico que se mueven dentro del bloque. */
const GIRA_EN_EL_MOTOR: ReadonlySet<PapelMotor | null> = new Set<PapelMotor | null>(['ciguenal', 'biela', 'piston']);

/** Un id de soldadura que no usa ninguna pieza (ni las que ya se dieron): `nuevoUid` no mira las soldaduras. */
function soldaduraNueva(g: GrafoVehiculo, dadas: ReadonlyMap<string, string>): string {
  const usadas = new Set<string>([...g.piezas.flatMap((p) => (p.soldadura ? [p.soldadura] : [])), ...dadas.values()]);
  let n = 1;
  while (usadas.has(`s${n}`)) n++;
  return `s${n}`;
}

/**
 * Pega un grupo copiado apoyado en la superficie (encaje a la superficie de la tanda 5, `EncajeSuperficie.md` ES2): la caja del conjunto queda tocando
 * la cara por fuera, centrada en el punto tocado y empujada por la normal de la cara lo justo para no entrar; las piezas conservan su giro.
 * Uids nuevos (también las soldaduras y la pareja de espejo si viene con ellas); las uniones de adentro y los controles van con las copias.
 * Se une al vehículo como al mover un grupo: la bisagra de una rueda se rehace sobre la pieza que quede bajo su eje y las caras que se tocan se unen fijas.
 * Si alguna pieza chocaría, no se pega (`ok: false` con el motivo y el grafo de la vista previa). Pura: un solo `aplicarCambio` es un solo deshacer.
 */
export function pegarGrupo(grafo: GrafoVehiculo, def: BuscarDef, copia: GrupoCopiado, destino: DestinoPegar): ResultadoPegar {
  const n = new Vector3(...destino.normal);
  if (n.lengthSq() < 1e-12) n.set(0, 1, 0);
  n.normalize();
  const [mx, my, mz] = copia.mitad;
  const empuje = Math.abs(mx * n.x) + Math.abs(my * n.y) + Math.abs(mz * n.z);
  const centro = new Vector3(...destino.punto).addScaledVector(n, empuje + 1e-4);
  const delta = v3(centro.sub(new Vector3(...copia.centro))).map(r4) as Vec3;
  const mover = (v: Vec3) => v.map((x, i) => r4(x + delta[i]!)) as Vec3;

  const g = structuredClone(grafo);
  // Para rehacer las uniones móviles de afuera: el mismo grafo con las copias donde estaban (antes) y la pieza de afuera cambiada por la de debajo.
  const antes = structuredClone(grafo);
  const mapa = new Map<Uid, Uid>();
  const soldaduras = new Map<string, string>();
  for (const p of copia.piezas) {
    const uid = nuevoUid(g, p.tipo === 'bloque' ? 'b' : p.tipo.slice(0, 1));
    mapa.set(p.uid, uid);
    const nueva: PiezaColocada = { ...structuredClone(p), uid, posicion: mover(p.posicion), enGrilla: false };
    delete nueva.nombre;
    if (p.soldadura) {
      if (!soldaduras.has(p.soldadura)) soldaduras.set(p.soldadura, soldaduraNueva(g, soldaduras));
      nueva.soldadura = soldaduras.get(p.soldadura)!;
    }
    g.piezas.push(nueva);
    antes.piezas.push({ ...nueva, posicion: [...p.posicion] as Vec3 });
  }
  // La pareja de espejo: se conserva si las dos vienen en la copia; si no, la copia queda sin pareja.
  for (const p of [...g.piezas, ...antes.piezas]) {
    if (![...mapa.values()].includes(p.uid) || !p.gemela) continue;
    const otra = mapa.get(p.gemela);
    if (otra) p.gemela = otra;
    else delete p.gemela;
  }
  const grupo = new Set(mapa.values());
  const unionesNuevas = new Map<Uid, Uid>();
  for (const u of copia.uniones) {
    const a = mapa.get(u.a.pieza);
    const b = mapa.get(u.b.pieza);
    if (!a || !b) continue;
    const nu: Union = { ...structuredClone(u), uid: nuevoUid(g, 'u'), a: { ...u.a, pieza: a }, b: { ...u.b, pieza: b } };
    if (u.ancla) nu.ancla = mover(u.ancla);
    g.uniones.push(nu);
    unionesNuevas.set(u.uid, nu.uid);
  }
  const relaciones = sumarRelaciones(g.relaciones, copia.relaciones, mapa, unionesNuevas);
  if (relaciones.relaciones) g.relaciones = relaciones.relaciones;
  copiarGiros(g, copia.giros, mapa, (x) => nuevoUid(x, 'g'));
  for (const c of copia.controles) {
    const pieza = mapa.get(c.pieza);
    if (pieza) g.controles.push({ ...c, pieza });
  }
  const nuevas = [...grupo];
  // Choques: con el resto del vehículo (entre ellas ya estaban bien).
  for (const uid of nuevas) {
    const p = g.piezas.find((x) => x.uid === uid)!;
    if (chocaConAlguna(g, def, p, grupo)) {
      const otra = g.piezas.find((x) => !grupo.has(x.uid) && def(x.tipo) && chocaConAlguna({ ...g, piezas: [x] }, def, p));
      const nombre = otra ? (otra.nombre ?? def(otra.tipo)?.nombre ?? otra.tipo) : 'otra pieza';
      return { ok: false, grafo: g, piezas: nuevas, motivo: `No cabe aquí: chocaría con ${nombre}. Prueba en otra cara.`, avisos: [] };
    }
  }
  // Uniones hacia afuera: las móviles que vienen con la copia (su extremo de afuera pasa a la pieza tocada) y las caras que se tocan.
  const objetivo = destino.pieza ?? g.piezas.find((x) => !grupo.has(x.uid))?.uid ?? null;
  if (objetivo) {
    for (const u of copia.externas) {
      const nu: Union = structuredClone(u);
      const aDentro = mapa.has(u.a.pieza);
      const dentro = aDentro ? nu.a : nu.b;
      const fuera = aDentro ? nu.b : nu.a;
      dentro.pieza = mapa.get(dentro.pieza)!;
      fuera.pieza = objetivo;
      fuera.punto = PUNTO_LIBRE;
      nu.uid = nuevoUid(antes, 'u');
      if (!nu.ancla) {
        const p = copia.piezas.find((x) => x.uid === (aDentro ? u.a.pieza : u.b.pieza))!;
        const pt = puntosEnVehiculo(def(p.tipo)!, p).find((x) => x.id === (aDentro ? u.a.punto : u.b.punto));
        if (pt) nu.ancla = v3(pt.posicion).map(r4) as Vec3;
      }
      if (nu.ancla) antes.uniones.push(nu);
    }
  }
  const moviles: Union[] = [];
  for (const u of unionesMovilesQueSiguen(antes, g, def, grupo)) {
    const nu = { ...u, uid: nuevoUid(g, 'u') };
    g.uniones.push(nu);
    moviles.push(nu);
  }
  const par = (u: Union) => [u.a.pieza, u.b.pieza].sort().join('|');
  const paresMoviles = new Set(moviles.map(par));
  // BL-VR-31 (H10): lo que gira en un motor chico no se pega por contacto a lo de al lado: la punta de un cigüeñal queda a ras del bloque, y pegada a otro motor los trababa a los dos.
  const deAdentro = (uid: Uid) => GIRA_EN_EL_MOTOR.has(papelDeTipo(g.piezas.find((p) => p.uid === uid)!.tipo));
  const contacto = unionesPorContacto(g, def, grupo).filter((u) => !paresMoviles.has(par(u)) && deAdentro(u.a.pieza) === deAdentro(u.b.pieza));
  g.uniones.push(...contacto);
  const avisos: string[] = relaciones.sobran ? [`${relaciones.sobran} relación(es) no caben en el vehículo: la copia va sin ellas.`] : [];
  const hayResto = g.piezas.length > grupo.size;
  if (hayResto && moviles.length + contacto.length === 0) avisos.push('La copia quedó suelta: no se apoya en ninguna cara del resto. Al probar, cae por su cuenta.');
  return { ok: true, grafo: g, piezas: nuevas, avisos };
}
