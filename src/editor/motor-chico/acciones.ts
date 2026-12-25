// Nodo `guia-motor` (F17, D-152, BL-T17-GUIA): lo que hacen los botones de la guía que cambian el vehículo: juntar dos piezas, ajustar una medida, poner el tanque con su cable
// y cablear el que ya está. Cada uno da un grafo nuevo para un solo paso de Deshacer, o dice por qué no se puede. Puro.
import { Vector3 } from 'three';
import type { Uid, Vec3 } from '../../contratos/comunes';
import { CONECTORES_MOTOR, NOMBRE_DE_PAPEL, papelDeTipo, TIPO_DE_PAPEL, type FaltaMotor, type PapelMotor } from '../../contratos/motor-chico';
import { PUNTO_LIBRE, unionesSinRomper, type GrafoVehiculo, type PiezaColocada, type Union } from '../../contratos/vehiculo';
import { defAjustada, puntosEnVehiculo, v3, type BuscarDef } from '../../vehiculo/geometria';
import { conectorEn, tramoConPieza, tramoDe } from '../../vehiculo/guia-motor';
import { nuevoUid } from '../../vehiculo/modelo';
import { conQueChoca, grafoConCable, type ExtrasPieza } from '../candidata';
import { grafoConMano } from '../conectores/candidatas';
import { ManoEncaje, type PunteroMano } from '../conectores/mano';
import { conArticulo, nombreCortoDe } from '../conectores/nombres';
import { candidataEnSuperficie } from '../encaje-superficie';
import { moverGrupo } from '../grupo';
import { llevarGiro, llevarPunto, rigidaEntre } from '../mesa/conjuntos';
import { arregloEnMano, lugarDePapel, type LugarDePieza } from './lugar';
import { cambiarMedida } from './medidas';

export type ResultadoAccion =
  | {
      ok: true;
      grafo: GrafoVehiculo;
      /** El nombre del paso en el historial. */
      nombre: string;
      /** La pieza que queda elegida. */
      pieza: Uid;
    }
  | { ok: false; motivo: string; choca: Uid | null };

const no = (motivo: string, choca: Uid | null = null): Extract<ResultadoAccion, { ok: false }> => ({ ok: false, motivo, choca });
export const TIPO_TANQUE = 'tanque-combustible';

/** Una mirada cualquiera al motor: el sitio lo dice la guía, y la mano solo la usa para elegir de qué lado sale una varilla. */
const mirada = (a: Vec3): PunteroMano => {
  const desde = new Vector3(...a).add(new Vector3(1, 0.6, 1.5));
  return { rayo: { origen: v3(desde), dir: v3(new Vector3(...a).sub(desde).normalize()) }, metrosPorPx: () => 1e-3 };
};

/** `grafo` sin esa pieza y sin sus uniones, dejando lo demás (sus cables y su nombre vuelven con ella). */
const sinPieza = (g: GrafoVehiculo, uid: Uid): GrafoVehiculo => ({ ...g, piezas: g.piezas.filter((p) => p.uid !== uid), uniones: g.uniones.filter((u) => u.a.pieza !== uid && u.b.pieza !== uid) });

/** Qué pieza no deja poner la que falta en su lugar: la que choca, o el pistón que quedó donde ninguna biela llega. null si entra, o si entra con otra medida (la barra de la mano la ofrece). Pura. */
export function estorboDeLaQueFalta(grafo: GrafoVehiculo, def: BuscarDef, papel: PapelMotor, bloque: Uid): Uid | null {
  const lugar = lugarDePapel(grafo, def, papel, bloque);
  if (!lugar) return null;
  const mano = new ManoEncaje(() => grafo, def);
  mano.tomar(TIPO_DE_PAPEL[papel], { medidas: lugar.medidas } as ExtrasPieza);
  const no = mano.ponerEn(lugar.sitio, mirada(lugar.punto)).encaje.noEncaja;
  if (no?.codigo === 'lazo' && papel === 'biela' && !arregloEnMano(grafo, def, TIPO_DE_PAPEL[papel], no, bloque)) return tramoDe(grafo, def, bloque)?.piston?.uid ?? null;
  return no?.codigo === 'choca' ? (no.con ?? null) : null;
}

/** Pone en `lugar` una pieza que ya estaba y se quitó de `g`: la misma, con su uid, sus medidas y su nombre. */
function ponerDeNuevo(g: GrafoVehiculo, def: BuscarDef, p: PiezaColocada, lugar: LugarDePieza): { ok: true; grafo: GrafoVehiculo; puesta: PiezaColocada } | Extract<ResultadoAccion, { ok: false }> {
  const mano = new ManoEncaje(() => g, def);
  const { uid, tipo, posicion: _p, rotacion: _r, enGrilla: _g, nombre: _n, conjunto: _c, ...extras } = p;
  mano.tomar(tipo, extras as ExtrasPieza);
  const c = mano.ponerEn(lugar.sitio, mirada(lugar.punto)).candidata;
  if (!c?.valida) return no(c?.motivo ?? `no hay lugar para ${NOMBRE_DE_PAPEL[lugar.papel]}`, (c && 'noEncaja' in c && c.noEncaja && 'con' in c.noEncaja && (c.noEncaja.con as Uid)) || null);
  const puesta: PiezaColocada = { ...p, posicion: c.pieza.posicion, rotacion: c.pieza.rotacion };
  const conSuUid = (u: Union): Union => ({ ...u, a: u.a.pieza === c.pieza.uid ? { ...u.a, pieza: uid } : u.a, b: u.b.pieza === c.pieza.uid ? { ...u.b, pieza: uid } : u.b });
  return { ok: true, grafo: grafoConMano(g, { ...c, pieza: puesta, uniones: c.uniones.map(conSuUid), controles: [] }), puesta };
}

/** Une las dos piezas de la falta: la de afuera (y las del motor que cuelgan de ella) va a su lugar, con sus medidas y lo que lleve unido. */
function juntar(grafo: GrafoVehiculo, def: BuscarDef, falta: FaltaMotor): ResultadoAccion {
  const t = tramoConPieza(grafo, def, falta.pieza);
  const con = grafo.piezas.find((p) => p.uid === falta.con);
  const papel = con && papelDeTipo(con.tipo);
  if (!t || !con || !papel || papel === 'bloque' || papel === 'volante') return no('esas piezas ya no están');
  const van: [PapelMotor, PiezaColocada][] = [[papel, con]];
  if (papel === 'ciguenal' && t.biela && t.munequilla) van.push(['biela', t.biela]);
  if (van.at(-1)![0] === 'biela' && t.piston && t.bulon) van.push(['piston', t.piston]);

  // Lo que va unido a cada una y no es de este cilindro (un volante en el cigüeñal) va con ella.
  const delMotor = new Set([t.bloque, t.ciguenal, t.biela, t.piston, t.culata].flatMap((p) => (p ? [p.uid] : [])));
  const uniones = unionesSinRomper(grafo.uniones);
  const pasajeros = new Map<Uid, Uid[]>();
  const conjuntoDe = (uid: Uid) => grafo.piezas.find((p) => p.uid === uid)!.conjunto;
  const tomados = new Set<Uid>();
  for (const [, p] of van) {
    const suyos: Uid[] = [];
    for (let cola = [p.uid]; cola.length; ) {
      const x = cola.shift()!;
      for (const u of uniones) {
        const o = u.a.pieza === x ? u.b.pieza : u.b.pieza === x ? u.a.pieza : null;
        if (o === null || (x !== p.uid && o === p.uid) || suyos.includes(o)) continue;
        if (delMotor.has(o)) {
          if (x !== p.uid) return no(`${conArticulo(nombreCortoDe(grafo, def, x))} la sujeta: suéltala antes`, x);
          continue;
        }
        if (conjuntoDe(o) !== p.conjunto || tomados.has(o)) return no(`está unida a ${conArticulo(nombreCortoDe(grafo, def, o))}: suéltala antes`, o);
        suyos.push(o);
        cola.push(o);
      }
    }
    for (const x of suyos) tomados.add(x);
    pasajeros.set(p.uid, suyos);
  }

  let g = grafo;
  for (const [, p] of van) g = sinPieza(g, p.uid);
  for (const uid of tomados) g = sinPieza(g, uid);
  for (const [suPapel, p] of van) {
    const lugar = lugarDePapel(g, def, suPapel, t.bloque.uid);
    if (!lugar || lugar.bloque !== t.bloque.uid) return no(`no hay lugar para ${NOMBRE_DE_PAPEL[suPapel]} en este motor`);
    const r = ponerDeNuevo(g, def, p, lugar);
    if (!r.ok) return r;
    g = r.grafo;
    const { uid } = p;
    const { puesta } = r;
    // Lo que va con ella, como estaba respecto de ella.
    const m = rigidaEntre(p, puesta);
    const suyos = new Set([uid, ...pasajeros.get(uid)!]);
    for (const x of pasajeros.get(uid)!) {
      const era = grafo.piezas.find((y) => y.uid === x)!;
      const ahora = { ...era, posicion: llevarPunto(m, era.posicion), rotacion: llevarGiro(m, era.rotacion) };
      const choca = conQueChoca({ piezas: g.piezas.filter((y) => !suyos.has(y.uid)) }, def, ahora);
      if (choca && choca !== t.bloque.uid) return no(`${conArticulo(nombreCortoDe(grafo, def, x))} chocaría con ${conArticulo(nombreCortoDe(grafo, def, choca))}`, choca);
      g = { ...g, piezas: [...g.piezas, ahora] };
    }
    for (const u of grafo.uniones) {
      if (!suyos.has(u.a.pieza) || !suyos.has(u.b.pieza)) continue;
      const giro = u.eje && v3(new Vector3(...u.eje).applyQuaternion(m.q)).map((x) => Math.round(x * 1e6) / 1e6 || 0);
      g = { ...g, uniones: [...g.uniones, { ...u, ...(u.ancla ? { ancla: llevarPunto(m, u.ancla) } : {}), ...(giro ? { eje: giro as Vec3 } : {}) }] };
    }
  }
  // Las piezas y las uniones, en el orden en que estaban.
  const lugarDe = new Map(grafo.piezas.map((p, i) => [p.uid, i]));
  g = { ...g, piezas: [...g.piezas].sort((a, b) => lugarDe.get(a.uid)! - lugarDe.get(b.uid)!) };
  return { ok: true, grafo: g, nombre: `Unir ${NOMBRE_DE_PAPEL[papel]}`, pieza: con.uid };
}

/** El volante que ya está en el conjunto de ese bloque sin girar con ningún cigüeñal (se puso antes que el motor): suelto, o pegado al bloque. null si no hay. Pura. */
export function volanteSuelto(grafo: GrafoVehiculo, bloque: Uid): Uid | null {
  const suyo = grafo.piezas.find((p) => p.uid === bloque)?.conjunto;
  const uniones = unionesSinRomper(grafo.uniones);
  const libre = (uid: Uid) => uniones.every((u) => (u.a.pieza !== uid && u.b.pieza !== uid) || u.a.pieza === bloque || u.b.pieza === bloque);
  return grafo.piezas.find((p) => papelDeTipo(p.tipo) === 'volante' && p.conjunto === suyo && libre(p.uid))?.uid ?? null;
}

/** Lleva ese volante a la punta libre del cigüeñal, con sus medidas y su nombre, en un paso. Pura. */
export function unirVolante(grafo: GrafoVehiculo, def: BuscarDef, bloque: Uid): ResultadoAccion {
  const p = grafo.piezas.find((x) => x.uid === volanteSuelto(grafo, bloque));
  if (!p) return no('ese volante ya no está suelto');
  const g = sinPieza(grafo, p.uid);
  const lugar = lugarDePapel(g, def, 'volante', bloque);
  if (!lugar) return no('el cigüeñal no tiene una punta libre para el volante');
  const puesta = ponerDeNuevo(g, def, p, lugar);
  if (!puesta.ok) return puesta;
  const lugarDe = new Map(grafo.piezas.map((x, i) => [x.uid, i]));
  return { ok: true, grafo: { ...puesta.grafo, piezas: [...puesta.grafo.piezas].sort((a, b) => lugarDe.get(a.uid)! - lugarDe.get(b.uid)!) }, nombre: 'Unir el volante', pieza: p.uid };
}

/** Un tanque con su cable, pegado al bloque: debajo, y el conjunto entero sube para que apoye en la mesa; o, si ahí no cabe, a un costado. */
function ponerTanque(grafo: GrafoVehiculo, def: BuscarDef, bloque: PiezaColocada): ResultadoAccion {
  const d = def(TIPO_TANQUE);
  const base = puntosEnVehiculo(def(bloque.tipo)!, bloque).find((p) => p.id === 'base');
  const apoyo = conectorEn(def(bloque.tipo), bloque, CONECTORES_MOTOR.bloque.apoyo);
  if (!d || !base || !apoyo || d.collider.tipo !== 'caja') return no('no hay un tanque en el catálogo');
  const alto = d.collider.medidas[1];
  const suyo = bloque.conjunto ? { conjunto: bloque.conjunto } : {};
  const uid = nuevoUid(grafo, 't');
  const con = (g: GrafoVehiculo, pieza: PiezaColocada, u: Union): ResultadoAccion => ({ ok: true, grafo: grafoConCable({ ...g, piezas: [...g.piezas, pieza], uniones: [...g.uniones, u] }, uid, bloque.uid), nombre: 'Poner tanque con cable', pieza: uid });

  const derecho = base.normal.y < -0.999;
  const libre = !grafo.uniones.some((u) => (u.a.pieza === bloque.uid && u.a.punto === 'base') || (u.b.pieza === bloque.uid && u.b.punto === 'base'));
  if (derecho && libre) {
    const suyas = bloque.conjunto ? grafo.piezas.filter((p) => p.conjunto === bloque.conjunto).map((p) => p.uid) : grafo.piezas.map((p) => p.uid);
    const unidas = new Set(suyas);
    const sube = !grafo.uniones.some((u) => unidas.has(u.a.pieza) !== unidas.has(u.b.pieza));
    const r = sube ? moverGrupo(grafo, def, suyas, [0, alto, 0]) : { ok: true as const, grafo };
    if (r.ok) {
      const donde = v3(base.posicion.clone().add(new Vector3(0, sube ? alto : 0, 0))).map((x) => Math.round(x * 1e4) / 1e4 || 0) as Vec3;
      const pieza: PiezaColocada = { uid, tipo: TIPO_TANQUE, posicion: [donde[0], Math.round((donde[1] - alto / 2) * 1e4) / 1e4, donde[2]], rotacion: [0, 0, 0], enGrilla: false, ...suyo };
      if (!conQueChoca(r.grafo, def, pieza) && pieza.posicion[1] - alto / 2 > -1e-3)
        return con(r.grafo, pieza, { uid: nuevoUid(grafo, 'u'), tipo: 'fija', a: { pieza: uid, punto: PUNTO_LIBRE, normal: [0, 1, 0] }, b: { pieza: bloque.uid, punto: 'base' }, ancla: donde });
    }
  }
  // A un costado, contra las caras por las que no sale el cigüeñal.
  const costado = new Vector3().crossVectors(apoyo.eje, base.normal).normalize();
  const c = puntosEnVehiculo(def(bloque.tipo)!, bloque).find((p) => p.id === CONECTORES_MOTOR.bloque.tapa);
  const caja = defAjustada(def(bloque.tipo)!, bloque).collider;
  const ancho = caja.tipo === 'caja' ? caja.medidas[2] / 2 : 0;
  for (const s of [-1, 1]) {
    const n = costado.clone().multiplyScalar(s);
    const punto = (c ? c.posicion.clone().add(base.posicion).multiplyScalar(0.5) : apoyo.posicion.clone()).addScaledVector(n, ancho);
    const k = candidataEnSuperficie(grafo, def, TIPO_TANQUE, { pieza: bloque.uid, punto: v3(punto), normal: v3(n), aproximada: false });
    if (k?.valida && k.uniones[0]) return con(grafo, { ...k.pieza, uid, ...suyo }, { ...k.uniones[0], b: { ...k.uniones[0].b, pieza: uid } });
  }
  return no('no cabe un tanque pegado al bloque: ponlo en el vehículo y cabléalo', null);
}

/** Hace la acción de una falta que cambia el vehículo. `tomar`, `elegir` y `llenar` no lo cambian: las hace quien tiene la mano, la selección o la prueba. Pura. */
export function hacerAccion(grafo: GrafoVehiculo, def: BuscarDef, falta: FaltaMotor): ResultadoAccion {
  const a = falta.accion;
  const bloque = grafo.piezas.find((p) => p.uid === falta.pieza);
  switch (a?.tipo) {
    case 'juntar':
      return juntar(grafo, def, falta);
    case 'ajustar': {
      const r = cambiarMedida(grafo, def, a.pieza, a.medida, a.valor);
      if (r.ok && r.grafo === grafo) return no('ya tiene esa medida');
      return r.ok ? { ok: true, grafo: r.grafo, nombre: r.nombre, pieza: a.pieza } : r;
    }
    case 'poner-tanque':
      return bloque && tramoDe(grafo, def, bloque.uid) ? ponerTanque(grafo, def, bloque) : no('ese motor ya no está');
    case 'cablear':
      if (!bloque || falta.con === null) return no('ese tanque ya no está');
      return { ok: true, grafo: grafoConCable(grafo, falta.con, falta.pieza), nombre: 'Cablear al tanque', pieza: falta.pieza };
    default:
      return no('eso no cambia el vehículo');
  }
}
