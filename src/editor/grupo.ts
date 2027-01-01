// Nodo `editor-construccion` (BL-MOD parte 5): varias piezas como una. Elegir varias, moverlas, girarlas y duplicarlas juntas (group transform).
// Puro: calcula el grafo nuevo; no toca el modelo. Las uniones de adentro del grupo se quedan; las que lo unen con el resto se rehacen por
// contacto después de moverlo: donde una cara del grupo queda apoyada sobre una cara de afuera, se une fija. Si no toca nada, queda suelto y se avisa.
import { Quaternion, Vector3 } from 'three';
import type { Uid, Vec3 } from '../contratos/comunes';
import type { GrafoVehiculo, PiezaColocada, Union } from '../contratos/vehiculo';
import { PUNTO_LIBRE } from '../contratos/vehiculo';
import { sumarRelaciones } from '../vehiculo/copiar-relaciones';
import type { BuscarDef } from '../vehiculo/geometria';
import { gruposFijos } from '../fisica/puras';
import { cajaOrientada, cuaternionDe, gradosDe, normalizarGrados, puntosEnVehiculo, v3 } from '../vehiculo/geometria';
import { nuevoUid } from '../vehiculo/modelo';
import { ampliarConGrupos } from '../vehiculo/soldadura';
import { parametrosEfectivos, rangosDe } from '../catalogo/parametricas/forma';
import { esChica } from '../catalogo/chicas/comunes';
import { papelDeTipo, type PapelMotor } from '../contratos/motor-chico';
import { chocaConAlguna, tipoUnionPara } from './candidata';
import { PASO_CUADRICULA_FINO_M } from '../contratos/conectores';
import type { EjeGiro } from './giro';
import { unionesDeConectores } from './conectores/candidatas';
import { unirConAfuera } from './mesa/afuera';
import { conjuntoExacto } from './mesa/conjuntos';
import type { MallaPieza } from './encaje-superficie';
import { caraBajoPunto, contactoEntreMallas, CONTACTO_LIBRE_M, mallaDePieza } from './encaje-superficie';
import { contactoCercano } from './contacto-mallas';
import { COORDENADA_MAX_MM, validarMalla, type VerticeMm } from '../contratos/malla';
import { TOPE_TRIANGULOS_MALLA } from '../catalogo/malla/nucleo/topes';

export interface ResultadoGrupo {
  ok: boolean;
  grafo: GrafoVehiculo;
  motivo?: string;
  avisos: string[];
  /** Las piezas del grupo en el grafo nuevo (en un duplicado, las copias). */
  piezas: Uid[];
}

/** Los pasos de lo unido viven en el contrato (`src/contratos/seleccion.ts`, BL-T10-PASOS); aquí solo se reexportan para quien ya los importaba de aquí. */
export { FACTORES_ESCALA, PASOS_GIRO_GRUPO, PASOS_MOVER_GRUPO_M as PASOS_GRUPO_M } from '../contratos/seleccion';

/** Margen para decir que dos caras se tocan, en m. */
const CONTACTO_M = 0.02;

const redondear = (x: number) => Math.round(x * 10000) / 10000;

/** Las piezas que se mueven juntas: las elegidas y sus grupos soldados. */
export function grupoDe(grafo: GrafoVehiculo, uids: readonly Uid[]): Uid[] {
  return ampliarConGrupos(grafo, [...uids]).filter((u) => grafo.piezas.some((p) => p.uid === u));
}

/** Las piezas unidas (por cualquier unión, en cadena) con las elegidas: «elegir lo que cuelga». */
export function conectadas(grafo: GrafoVehiculo, uids: readonly Uid[]): Uid[] {
  const visto = new Set(uids);
  const cola = [...uids];
  while (cola.length) {
    const x = cola.pop()!;
    for (const u of grafo.uniones) {
      const o = u.a.pieza === x ? u.b.pieza : u.b.pieza === x ? u.a.pieza : null;
      if (o && !visto.has(o)) (visto.add(o), cola.push(o));
    }
  }
  return grupoDe(grafo, [...visto]);
}

/**
 * Uniones fijas por contacto entre las piezas de `grupo` y las de afuera: una cara del grupo apoyada sobre una cara de afuera (normales opuestas, en el
 * mismo plano y con el punto de una dentro de la otra). Solo piezas que se unen fijas (estructura, motores…), no ruedas ni actuadores.
 * F10 (D-90, BL-T10-ENCAJE): el contacto se mide sobre la malla real de cada pieza (`mallaDePieza`), no sobre su caja: una pieza esculpida, cortada o soldada
 * ya no recibe uniones donde su caja toca pero su forma no (uniones falsas, RD-57), y un punto del grupo apoyado en una cara de afuera que no tiene un
 * punto del catálogo en ese plano (una rampa esculpida) queda unido en ese punto libre (`PUNTO_LIBRE` con `ancla` y la `normal` de la cara).
 */
export function unionesPorContacto(grafo: GrafoVehiculo, def: BuscarDef, grupo: ReadonlySet<Uid>): Union[] {
  const r: Union[] = [];
  const g2 = structuredClone(grafo);
  const usados = new Set(grafo.uniones.flatMap((u) => [`${u.a.pieza}|${u.a.punto}`, `${u.b.pieza}|${u.b.punto}`]));
  const mallas = new Map<Uid, MallaPieza>();
  const malla = (p: PiezaColocada): MallaPieza => {
    let m = mallas.get(p.uid);
    if (!m) mallas.set(p.uid, (m = mallaDePieza(def(p.tipo)!, p)));
    return m;
  };
  for (const p of grafo.piezas) {
    if (!grupo.has(p.uid)) continue;
    const dp = def(p.tipo);
    if (!dp || tipoUnionPara(dp.categoria) !== 'fija') continue;
    for (const mio of puntosEnVehiculo(dp, p)) {
      if (usados.has(`${p.uid}|${mio.id}`) || !mio.tipos.includes('fija')) continue;
      for (const q of grafo.piezas) {
        if (grupo.has(q.uid)) continue;
        const dq = def(q.tipo);
        if (!dq || tipoUnionPara(dq.categoria) !== 'fija') continue;
        const caraSuya = caraBajoPunto(malla(q), mio.posicion, mio.normal, CONTACTO_M);
        const suyo = puntosEnVehiculo(dq, q).find(
          (x) =>
            x.tipos.includes('fija') &&
            x.normal.dot(mio.normal) < -0.9 &&
            Math.abs(mio.posicion.clone().sub(x.posicion).dot(x.normal)) <= CONTACTO_M &&
            (mio.posicion.distanceTo(x.posicion) <= CONTACTO_M || caraSuya !== null || caraBajoPunto(malla(p), x.posicion, x.normal, CONTACTO_M) !== null),
        );
        let u: Union | null = null;
        if (suyo) u = { uid: nuevoUid(g2, 'u'), tipo: 'fija', a: { pieza: q.uid, punto: suyo.id }, b: { pieza: p.uid, punto: mio.id } };
        else if (caraSuya) {
          u = {
            uid: nuevoUid(g2, 'u'),
            tipo: 'fija',
            a: { pieza: q.uid, punto: PUNTO_LIBRE, normal: v3(caraSuya).map((x) => Math.round(x * 1e6) / 1e6 || 0) as Vec3 },
            b: { pieza: p.uid, punto: mio.id },
            ancla: v3(mio.posicion).map(redondear) as Vec3,
          };
        }
        if (!u) continue;
        g2.uniones.push(u);
        r.push(u);
        usados.add(`${p.uid}|${mio.id}`);
        break;
      }
    }
  }
  // BL-VR-6: caras que se tocan sin que un punto del catálogo caiga en la otra (una cara esculpida torcida, una pieza corrida a medias, 3 cm de hueco o de
  // encimado). Si el par todavía no quedó unido, se une fijo en el centro del área común (`contactoEntreMallas`), con un punto libre en la pieza de afuera.
  const unidas = new Set([...grafo.uniones, ...r].map((u) => [u.a.pieza, u.b.pieza].sort().join('|')));
  for (const p of grafo.piezas) {
    if (!grupo.has(p.uid)) continue;
    const dp = def(p.tipo);
    if (!dp || tipoUnionPara(dp.categoria) !== 'fija') continue;
    for (const q of grafo.piezas) {
      if (grupo.has(q.uid) || unidas.has([p.uid, q.uid].sort().join('|'))) continue;
      const dq = def(q.tipo);
      if (!dq || tipoUnionPara(dq.categoria) !== 'fija' || !cajasCerca(dp, p, dq, q)) continue;
      const c = contactoEntreMallas(malla(p), malla(q));
      if (!c) continue;
      // El extremo de la pieza del grupo: su punto fijo libre que mira como la cara que toca; si no hay, también un punto libre.
      const mio = puntosEnVehiculo(dp, p)
        .filter((x) => x.tipos.includes('fija') && !usados.has(`${p.uid}|${x.id}`) && x.normal.dot(c.normalA) > 0.7)
        .sort((x, y) => y.normal.dot(c.normalA) - x.normal.dot(c.normalA))[0];
      const n = (v: Vector3) => v3(v).map((x) => Math.round(x * 1e6) / 1e6 || 0) as Vec3;
      const u: Union = {
        uid: nuevoUid(g2, 'u'),
        tipo: 'fija',
        a: { pieza: q.uid, punto: PUNTO_LIBRE, normal: n(c.normalB) },
        b: mio ? { pieza: p.uid, punto: mio.id } : { pieza: p.uid, punto: PUNTO_LIBRE, normal: n(c.normalA) },
        ancla: v3(c.centro).map(redondear) as Vec3,
      };
      g2.uniones.push(u);
      r.push(u);
      unidas.add([p.uid, q.uid].sort().join('|'));
      if (mio) usados.add(`${p.uid}|${mio.id}`);
    }
  }
  return r;
}

/**
 * BL-VR-6: el grafo con las uniones fijas por contacto que faltan entre las piezas elegidas (y sus grupos soldados): dos que se tocan pero nunca quedaron
 * unidas (se colocaron sueltas, se esculpió la cara después, se corrió a mano) quedan unidas como si se hubieran apoyado. Soldar lo usa para no pedir una
 * unión que la persona no ve. No toca nada fuera de lo elegido. Pura: devuelve el mismo grafo si no falta ninguna.
 */
export function conUnionesDeContacto(grafo: GrafoVehiculo, def: BuscarDef, uids: readonly Uid[]): GrafoVehiculo {
  const elegidas = grupoDe(grafo, uids);
  if (elegidas.length < 2) return grafo;
  const set = new Set(elegidas);
  const g = structuredClone(grafo);
  let cambio = false;
  for (let i = 0; i < elegidas.length; i++) {
    for (let j = i + 1; j < elegidas.length; j++) {
      const a = elegidas[i]!;
      const b = elegidas[j]!;
      if (g.uniones.some((u) => (u.a.pieza === a && u.b.pieza === b) || (u.a.pieza === b && u.b.pieza === a))) continue;
      const piezas = g.piezas.filter((p) => p.uid === a || p.uid === b);
      const uniones = g.uniones.filter((u) => set.has(u.a.pieza) || set.has(u.b.pieza) || u.a.pieza === a || u.b.pieza === a || u.a.pieza === b || u.b.pieza === b);
      let nuevas = unionesPorContacto({ ...g, piezas, uniones }, def, new Set([a]));
      if (!nuevas.length) nuevas = unionesPorContacto({ ...g, piezas, uniones }, def, new Set([b]));
      if (!nuevas.length) {
        // BL-VR-6b: se tocan por una arista, una punta, cruzadas o una dentro de la otra (lo que la persona eligió para soldar).
        const u = unionPorCercania({ ...g, piezas, uniones }, def, a, b);
        if (u) nuevas = [u];
      }
      for (const u of nuevas) {
        u.uid = nuevoUid(g, 'u');
        g.uniones.push(u);
        cambio = true;
      }
    }
  }
  return cambio ? g : grafo;
}

/**
 * BL-VR-6b: la unión fija entre dos piezas que se tocan sin apoyarse cara con cara (`contactoCercano`: arista, punta, caras que se cruzan o una metida en
 * la otra, a `DISTANCIA_TOCAN_M` o menos). Va en el punto de contacto: punto libre en `b`; en `a`, su punto fijo libre más cercano si está a 5 cm o menos,
 * si no también un punto libre. null si no se tocan o alguna no se une fija (una rueda, un actuador). Pura.
 */
export function unionPorCercania(grafo: GrafoVehiculo, def: BuscarDef, a: Uid, b: Uid): Union | null {
  const pa = grafo.piezas.find((p) => p.uid === a);
  const pb = grafo.piezas.find((p) => p.uid === b);
  const da = pa && def(pa.tipo);
  const db = pb && def(pb.tipo);
  if (!pa || !pb || !da || !db || tipoUnionPara(da.categoria) !== 'fija' || tipoUnionPara(db.categoria) !== 'fija') return null;
  const c = contactoCercano(mallaDePieza(da, pa), mallaDePieza(db, pb));
  if (!c) return null;
  const usados = new Set(grafo.uniones.flatMap((u) => [`${u.a.pieza}|${u.a.punto}`, `${u.b.pieza}|${u.b.punto}`]));
  const mio = puntosEnVehiculo(da, pa)
    .filter((x) => x.tipos.includes('fija') && !usados.has(`${a}|${x.id}`) && x.posicion.distanceTo(c.centro) <= 0.05)
    .sort((x, y) => x.posicion.distanceTo(c.centro) - y.posicion.distanceTo(c.centro))[0];
  const n = (v: Vector3) => v3(v.clone().normalize()).map((x) => Math.round(x * 1e6) / 1e6 || 0) as Vec3;
  return {
    uid: nuevoUid(grafo, 'u'),
    tipo: 'fija',
    a: mio ? { pieza: a, punto: mio.id } : { pieza: a, punto: PUNTO_LIBRE, normal: n(c.normalA) },
    b: { pieza: b, punto: PUNTO_LIBRE, normal: n(c.normalB) },
    ancla: v3(c.centro).map(redondear) as Vec3,
  };
}

/** ¿Están las cajas de dos piezas a `CONTACTO_LIBRE_M` o menos? Descarte rápido antes de comparar sus mallas. */
function cajasCerca(da: NonNullable<ReturnType<BuscarDef>>, a: PiezaColocada, db: NonNullable<ReturnType<BuscarDef>>, b: PiezaColocada): boolean {
  const radio = (d: NonNullable<ReturnType<BuscarDef>>, p: PiezaColocada) => {
    const c = cajaOrientada(d, p);
    return { centro: c.centro, r: Math.hypot(...c.mitad) };
  };
  const x = radio(da, a);
  const y = radio(db, b);
  return x.centro.distanceTo(y.centro) <= x.r + y.r + CONTACTO_LIBRE_M;
}

/** Pone las piezas transformadas, quita las uniones hacia afuera, rehace las de contacto y comprueba choques. */
function cerrar(grafo: GrafoVehiculo, def: BuscarDef, g: GrafoVehiculo, grupo: Set<Uid>, titulo: string): ResultadoGrupo {
  const piezas = [...grupo];
  for (const uid of grupo) {
    const p = g.piezas.find((x) => x.uid === uid)!;
    if (chocaConAlguna(g, def, p, grupo)) return { ok: false, grafo: g, motivo: `${titulo}: choca con otra pieza`, avisos: [], piezas };
  }
  const externasAntes = grafo.uniones.filter((u) => grupo.has(u.a.pieza) !== grupo.has(u.b.pieza)).length;
  // Cierre de la tanda 5 de F10: una unión que gira o desliza hacia afuera (la bisagra de una rueda, una corredera, una rótula) no sale del contacto de caras:
  // si su punto sigue sobre la otra pieza, se conserva con su extremo de afuera en un punto libre (D-90). Antes se perdía y la rueda quedaba suelta.
  const moviles = unionesMovilesQueSiguen(grafo, g, def, grupo);
  g.uniones = g.uniones.filter((u) => grupo.has(u.a.pieza) === grupo.has(u.b.pieza));
  const nuevas = unionesHaciaAfuera(g, def, grupo, moviles);
  g.uniones.push(...nuevas);
  // El banco y los controles siguen igual; la lógica cita piezas por uid y no cambia.
  const avisos: string[] = [];
  const quedanFuera = g.piezas.length > grupo.size;
  if (quedanFuera && nuevas.length === 0) avisos.push('El grupo quedó suelto: no se apoya en ninguna cara del resto y no cuenta para el vehículo. Muévelo hasta que toque.');
  else if (externasAntes && nuevas.length !== externasAntes) avisos.push(`Uniones con el resto: ${externasAntes} antes, ${nuevas.length} ahora (por las caras que se tocan).`);
  return { ok: true, grafo: g, avisos, piezas };
}

/** Lo que gira o desliza dentro de un motor chico. Por contacto solo se une a otra igual: la punta de un cigüeñal queda a ras del bloque, y pegada al de al lado traba el motor. */
const GIRA_EN_EL_MOTOR: ReadonlySet<PapelMotor | null> = new Set<PapelMotor | null>(['ciguenal', 'biela', 'piston']);

const parDe = (u: Union) => [u.a.pieza, u.b.pieza].sort().join('|');

/**
 * Las uniones del grupo con lo de afuera, donde quedó: las que siguen (`moviles`), y las que salen de apoyar una cara en otra. F17 (D-149, D-153): una pieza chica se une por sus
 * conectores, como al encajarla con la mano, y sus dientes engranan; entre dos chicas el contacto solo no une (un volante roza el bloque y tiene que girar). En `g` ya no
 * están las uniones de antes con lo de afuera.
 */
function unionesHaciaAfuera(g: GrafoVehiculo, def: BuscarDef, grupo: ReadonlySet<Uid>, moviles: Union[]): Union[] {
  const chica = (p: PiezaColocada) => {
    const d = def(p.tipo);
    return !!d && esChica(d);
  };
  if (!g.piezas.some(chica)) {
    const ya = new Set(moviles.map(parDe));
    return [...moviles, ...unionesPorContacto(g, def, grupo).filter((u) => !ya.has(parDe(u)))];
  }
  const suyas = g.piezas.filter((p) => grupo.has(p.uid) && def(p.tipo));
  const fuera = g.piezas.filter((p) => !grupo.has(p.uid) && def(p.tipo));
  const cercanas = new Set<PiezaColocada>();
  const aLaPar = suyas.map((p) => {
    const cerca = fuera.filter((q) => cajasCerca(def(p.tipo)!, p, def(q.tipo)!, q));
    for (const q of cerca) cercanas.add(q);
    return [p, chica(p) ? cerca : cerca.filter(chica)] as const;
  });
  const cercaDe = new Map(aLaPar.filter(([, cerca]) => cerca.length));
  const nuevas = unirConAfuera(g, def, [...cercaDe.keys()], (p) => cercaDe.get(p)!, { engranan: chica }).uniones;
  const ya = new Set(nuevas.map(parDe));
  // Un eje en su agujero ya salió de sus conectores; lo que gira o desliza sin ellos (una rueda) sigue como estaba.
  for (const u of moviles) if (!ya.has(parDe(u)) && !(u.conector && chicaDe(g, u, chica))) nuevas.push(u);
  for (const u of nuevas) ya.add(parDe(u));
  const giraAdentro = new Set(g.piezas.filter((p) => GIRA_EN_EL_MOTOR.has(papelDeTipo(p.tipo))).map((p) => p.uid));
  const contacto = (mias: PiezaColocada[], otras: PiezaColocada[]) => {
    if (!mias.length || !otras.length) return;
    const quedan = new Set([...mias, ...otras]);
    const vista: GrafoVehiculo = { ...g, piezas: g.piezas.filter((p) => quedan.has(p)), uniones: [...g.uniones, ...nuevas] };
    for (const u of unionesPorContacto(vista, def, new Set(mias.map((p) => p.uid)))) if (!ya.has(parDe(u)) && giraAdentro.has(u.a.pieza) === giraAdentro.has(u.b.pieza)) (ya.add(parDe(u)), nuevas.push(u));
  };
  const cerca = [...cercanas];
  contacto(suyas.filter(chica), cerca.filter((q) => !chica(q)));
  contacto(suyas.filter((p) => !chica(p)), cerca);
  return nuevas;
}
const chicaDe = (g: GrafoVehiculo, u: Union, chica: (p: PiezaColocada) => boolean) => g.piezas.some((p) => (p.uid === u.a.pieza || p.uid === u.b.pieza) && chica(p));

/** F17: las uniones de unas piezas chicas con el resto, otra vez, después de girarlas en su sitio. Pura; el mismo grafo si ninguna es chica. */
export function conUnionesRehechas(antes: GrafoVehiculo, g: GrafoVehiculo, def: BuscarDef, uids: readonly Uid[]): GrafoVehiculo {
  const grupo = new Set(uids);
  if (!g.piezas.some((p) => grupo.has(p.uid) && def(p.tipo) && esChica(def(p.tipo)!))) return g;
  const adentro = { ...g, uniones: g.uniones.filter((u) => grupo.has(u.a.pieza) === grupo.has(u.b.pieza)) };
  return { ...adentro, uniones: [...adentro.uniones, ...unionesHaciaAfuera(adentro, def, grupo, unionesMovilesQueSiguen(antes, g, def, grupo))] };
}

/**
 * F22 (D-193, «Unir aquí»): une lo que se elige con el resto justo donde está, sin moverlo. Un eje en su agujero o un pistón en su cilindro, por sus conectores; dos caras que se tocan,
 * fijas; y si solo se rozan, en el punto de contacto (`junto`: con quiénes probar eso, las piezas con las que se relacionó). `nuevas` vacío: no toca nada. Pura.
 */
export function unirDondeEsta(grafo: GrafoVehiculo, def: BuscarDef, uids: readonly Uid[], junto: readonly Uid[] = []): { grafo: GrafoVehiculo; nuevas: Union[] } {
  const grupo = new Set(conectadas(grafo, uids));
  const g: GrafoVehiculo = { ...grafo, uniones: [...grafo.uniones] };
  const nuevas = unionesHaciaAfuera(g, def, grupo, []);
  if (!nuevas.length) {
    for (const a of uids) {
      for (const b of junto) {
        if (grupo.has(b)) continue;
        const vista = { ...g, uniones: [...g.uniones, ...nuevas] };
        const u = unionPorCercania(vista, def, a, b) ?? bisagraDondeEsta(vista, def, a, b) ?? bisagraDondeEsta(vista, def, b, a);
        if (u) nuevas.push(u);
      }
    }
  }
  const unidas = enLaSalida(g, def, nuevas);
  return { grafo: { ...g, uniones: [...g.uniones, ...unidas] }, nuevas: unidas };
}

/**
 * BL-VR-53: la unión propia de dos piezas que ya van juntas por otro camino (la biela y el cigüeñal, con el pistón en medio): la que cierra el lazo. Solo por sus conectores y solo si gira o
 * desliza: una fija ahí trabaría el mecanismo. `null`: van fijas por ahí y no hace falta; vacío: sus conectores no coinciden donde están. Pura.
 */
export function unionQueCierra(grafo: GrafoVehiculo, def: BuscarDef, a: Uid, b: Uid): Union[] | null {
  const [pa, pb] = [a, b].map((u) => grafo.piezas.find((p) => p.uid === u));
  if (!pa || !pb) return [];
  const { uniones } = unionesDeConectores({ ...grafo, piezas: [pb] }, def, pa, b);
  const moviles = uniones.filter((u) => u.tipo !== 'fija');
  return uniones.length && !moviles.length ? null : moviles;
}

/**
 * Lo que toca una bisagra con motor o un pistón se une a su lado que se mueve (`salida`, `punta`) o a su base, según qué cara toca: en cualquier otro punto la física no sabe de cuál de los
 * dos cuelga. Una sola unión por pareja, y lo que cuelga de la salida no se ata además a lo que sostiene la base, salvo que la persona las haya relacionado.
 */
function enLaSalida(g: GrafoVehiculo, def: BuscarDef, nuevas: readonly Union[]): Union[] {
  const pieza = (uid: Uid) => g.piezas.find((p) => p.uid === uid)!;
  const parejas = new Map<string, { mecanismo: Uid; otra: Uid; punto: string; u: Union }>();
  const quedan: Union[] = [];
  for (const u of nuevas) {
    const lado = u.tipo !== 'fija' ? undefined : ([['a', 'b'], ['b', 'a']] as const).find(([e]) => def(pieza(u[e].pieza).tipo)?.actuador);
    if (!lado) {
      quedan.push(u);
      continue;
    }
    const [suyo, ajeno] = [u[lado[0]], u[lado[1]]];
    const p = pieza(suyo.pieza);
    const puntos = puntosEnVehiculo(def(p.tipo)!, p);
    const mueve = puntos.find((x) => x.id !== 'base')!;
    const normal = puntos.find((x) => x.id === suyo.punto)?.normal ?? (suyo.normal && new Vector3(...suyo.normal));
    const punto = normal && normal.dot(mueve.normal) > 0.7 ? mueve.id : 'base';
    const previa = parejas.get(parDe(u));
    if (previa && (previa.punto !== 'base' || punto === 'base')) continue;
    const { ancla, ...resto } = u;
    // El ancla solo hace falta si el otro extremo es un punto cualquiera de su cara.
    parejas.set(parDe(u), { mecanismo: suyo.pieza, otra: ajeno.pieza, punto, u: { ...resto, [lado[0]]: { pieza: suyo.pieza, punto }, ...(ajeno.punto === PUNTO_LIBRE && ancla ? { ancla } : {}) } });
  }
  if (!parejas.size) return quedan;
  const relacionadas = (x: Uid, y: Uid) => !!g.relaciones?.some((r) => !r.apagada && ((r.a.pieza === x && r.b.pieza === y) || (r.a.pieza === y && r.b.pieza === x)));
  const cuerpo = (uid: Uid) => gruposFijos(g, def).find((l) => l.includes(uid)) ?? [uid];
  const trabas = [...parejas.values()].filter((x) => x.punto !== 'base').map((x) => ({ ...x, base: cuerpo(x.mecanismo), cuelga: cuerpo(x.otra) }));
  const traba = (u: Union) => u.tipo === 'fija' && !relacionadas(u.a.pieza, u.b.pieza) && trabas.some((t) => [[u.a.pieza, u.b.pieza], [u.b.pieza, u.a.pieza]].some(([x, y]) => x !== t.mecanismo && t.base.includes(x!) && t.cuelga.includes(y!)));
  return [...quedan.filter((u) => !traba(u)), ...[...parejas.values()].map((x) => x.u)];
}

/** La bisagra de una rueda con lo que tiene al lado de su eje, como al colocarla. null si no es de las que se unen girando o no toca. */
function bisagraDondeEsta(g: GrafoVehiculo, def: BuscarDef, uid: Uid, otra: Uid): Union | null {
  const [p, q] = [g.piezas.find((x) => x.uid === uid), g.piezas.find((x) => x.uid === otra)];
  const [d, dq] = [p && def(p.tipo), q && def(q.tipo)];
  if (!p || !q || !d || !dq || tipoUnionPara(d.categoria) !== 'bisagra') return null;
  const caja = cajaOrientada(dq, q);
  const punto = puntosEnVehiculo(d, p).find((x) => x.tipos.includes('bisagra') && distanciaACaja(caja, x.posicion) <= TOLERANCIA_UNION_MOVIL_M);
  if (!punto) return null;
  const normal = v3(punto.normal.clone().negate()).map((x) => Math.round(x * 1e6) / 1e6 || 0) as Vec3;
  return { uid: nuevoUid(g, 'u'), tipo: 'bisagra', a: { pieza: otra, punto: PUNTO_LIBRE, normal }, b: { pieza: uid, punto: punto.id }, ancla: v3(punto.posicion).map(redondear) as Vec3 };
}

/** Lleva con el grupo el ancla, el eje y la normal de sus uniones de adentro: están en el marco del vehículo. */
export function llevarUniones(g: GrafoVehiculo, grupo: ReadonlySet<Uid>, punto: (v: Vec3) => Vec3, q: Quaternion | null = null): void {
  const girar = (v: Vec3) => (q ? (v3(new Vector3(...v).applyQuaternion(q)).map((x) => Math.round(x * 1e6) / 1e6 || 0) as Vec3) : v);
  g.uniones = g.uniones.map((u) => {
    if (!grupo.has(u.a.pieza) || !grupo.has(u.b.pieza) || !(u.ancla || u.eje || u.a.normal || u.b.normal)) return u;
    const n: Union = { ...u, a: { ...u.a }, b: { ...u.b } };
    if (n.ancla) n.ancla = punto(n.ancla);
    if (n.eje) n.eje = girar(n.eje);
    for (const e of [n.a, n.b]) if (e.normal) e.normal = girar(e.normal);
    return n;
  });
}

/** Cuánto puede separarse de la otra pieza el punto de una unión que gira o desliza y seguir unido, en m. */
export const TOLERANCIA_UNION_MOVIL_M = 0.03;

/** Distancia de un punto a una caja orientada (0 si está dentro o en su borde), en m. */
function distanciaACaja(c: ReturnType<typeof cajaOrientada>, q: Vector3): number {
  const d = q.clone().sub(c.centro);
  let s = 0;
  for (let i = 0; i < 3; i++) {
    const x = Math.abs(d.dot(c.ejes[i]!)) - c.mitad[i]!;
    if (x > 0) s += x * x;
  }
  return Math.sqrt(s);
}

/**
 * Las uniones que giran o deslizan (bisagra, corredera, rótula; no los acoples ni las fijas, que vuelven por contacto) entre el grupo movido y el resto que
 * siguen valiendo después de mover o girar el grupo: su punto, llevado con la pieza del grupo, queda sobre la otra pieza (`TOLERANCIA_UNION_MOVIL_M`).
 * El extremo de afuera pasa a un punto libre (D-90) con `ancla` en el punto nuevo, salvo que caiga justo en su punto del catálogo. Pura.
 */
export function unionesMovilesQueSiguen(antes: GrafoVehiculo, despues: GrafoVehiculo, def: BuscarDef, grupo: ReadonlySet<Uid>): Union[] {
  const r: Union[] = [];
  for (const u of antes.uniones) {
    if (u.tipo === 'fija' || (u.tipo !== 'bisagra' && u.tipo !== 'corredera' && u.tipo !== 'rotula')) continue;
    const aDentro = grupo.has(u.a.pieza);
    if (aDentro === grupo.has(u.b.pieza)) continue;
    const dentro = aDentro ? u.a : u.b;
    const fuera = aDentro ? u.b : u.a;
    const p0 = antes.piezas.find((x) => x.uid === dentro.pieza);
    const p1 = despues.piezas.find((x) => x.uid === dentro.pieza);
    const pf = despues.piezas.find((x) => x.uid === fuera.pieza);
    const d = p0 && def(p0.tipo);
    const df = pf && def(pf.tipo);
    if (!p0 || !p1 || !pf || !d || !df) continue;
    const antesPunto = dentro.punto === PUNTO_LIBRE ? (u.ancla ? new Vector3(...u.ancla) : null) : (puntosEnVehiculo(d, p0).find((x) => x.id === dentro.punto)?.posicion ?? null);
    if (!antesPunto) continue;
    // El punto llevado con la pieza: al marco de la pieza de antes y de vuelta con la pose de ahora.
    const q0 = cuaternionDe(p0.rotacion);
    const q1 = cuaternionDe(p1.rotacion);
    const giro = q1.clone().multiply(q0.clone().invert());
    const ahora = antesPunto.clone().sub(new Vector3(...p0.posicion)).applyQuaternion(giro).add(new Vector3(...p1.posicion));
    const nueva: Union = structuredClone(u);
    const exFuera = aDentro ? nueva.b : nueva.a;
    let suyo: ReturnType<typeof puntosEnVehiculo>[number] | null | undefined = null;
    if (distanciaACaja(cajaOrientada(df, pf), ahora) <= TOLERANCIA_UNION_MOVIL_M) {
      suyo = fuera.punto === PUNTO_LIBRE ? null : puntosEnVehiculo(df, pf).find((x) => x.id === fuera.punto);
    } else {
      // Ya no está sobre su pieza: se pasa a la pieza de afuera sobre la que quedó (una rueda corrida a lo largo de un chasis de varios bloques).
      const otra = despues.piezas.find((x) => !grupo.has(x.uid) && x.uid !== pf.uid && def(x.tipo) && distanciaACaja(cajaOrientada(def(x.tipo)!, x), ahora) <= TOLERANCIA_UNION_MOVIL_M);
      if (!otra) continue;
      exFuera.pieza = otra.uid;
      const pd = dentro.punto === PUNTO_LIBRE ? null : puntosEnVehiculo(d, p1).find((x) => x.id === dentro.punto);
      exFuera.punto = PUNTO_LIBRE;
      if (pd) exFuera.normal = v3(pd.normal.clone().negate()).map(redondear) as Vec3;
      else delete exFuera.normal;
    }
    const ancla = v3(ahora).map(redondear) as Vec3;
    if (suyo && suyo.posicion.distanceTo(ahora) < 1e-3) {
      if (nueva.ancla) nueva.ancla = ancla;
    } else {
      if (exFuera.pieza === fuera.pieza) {
        const normal = suyo ? v3(suyo.normal) : (fuera.normal ?? null);
        exFuera.punto = PUNTO_LIBRE;
        if (normal) exFuera.normal = normal.map(redondear) as Vec3;
      }
      nueva.ancla = ancla;
    }
    if (nueva.eje) nueva.eje = v3(new Vector3(...nueva.eje).applyQuaternion(giro)).map(redondear) as Vec3;
    r.push(nueva);
  }
  return r;
}

/** Mueve las piezas (y sus grupos soldados) `delta` m en el marco del vehículo. */
export function moverGrupo(grafo: GrafoVehiculo, def: BuscarDef, uids: readonly Uid[], delta: Vec3): ResultadoGrupo {
  const grupo = new Set(grupoDe(grafo, uids));
  if (!grupo.size) return { ok: false, grafo, motivo: 'elige una o más piezas', avisos: [], piezas: [] };
  const mover = (v: Vec3) => v.map((x, i) => redondear(x + delta[i]!)) as Vec3;
  // Se llama en cada movimiento del dedo: solo se copia lo que cambia (las piezas de afuera conservan sus conectores ya calculados).
  const g: GrafoVehiculo = { ...grafo, piezas: grafo.piezas.map((p) => (grupo.has(p.uid) ? { ...p, posicion: mover(p.posicion), enGrilla: false } : p)) };
  llevarUniones(g, grupo, mover);
  return cerrar(grafo, def, g, grupo, 'al moverlo');
}

/** El centro de la caja que envuelve a las piezas, en el marco del vehículo. */
export function centroDe(grafo: GrafoVehiculo, def: BuscarDef, uids: Iterable<Uid>): Vector3 {
  const min = new Vector3(Infinity, Infinity, Infinity);
  const max = new Vector3(-Infinity, -Infinity, -Infinity);
  for (const uid of uids) {
    const p = grafo.piezas.find((x) => x.uid === uid);
    const d = p && def(p.tipo);
    if (!p || !d) continue;
    const c = cajaOrientada(d, p);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
      const v = c.centro.clone().addScaledVector(c.ejes[0], sx * c.mitad[0]).addScaledVector(c.ejes[1], sy * c.mitad[1]).addScaledVector(c.ejes[2], sz * c.mitad[2]);
      min.min(v);
      max.max(v);
    }
  }
  return min.add(max).multiplyScalar(0.5);
}

/** Gira el grupo `grados` (múltiplo de 15) sobre un eje del vehículo que pasa por su centro. */
export function girarGrupo(grafo: GrafoVehiculo, def: BuscarDef, uids: readonly Uid[], eje: EjeGiro, grados: number): ResultadoGrupo {
  const grupo = new Set(grupoDe(grafo, uids));
  if (!grupo.size) return { ok: false, grafo, motivo: 'elige una o más piezas', avisos: [], piezas: [] };
  const pivote = centroDe(grafo, def, grupo);
  const ejeV = new Vector3(eje === 'x' ? 1 : 0, eje === 'y' ? 1 : 0, eje === 'z' ? 1 : 0);
  const q = new Quaternion().setFromAxisAngle(ejeV, (grados * Math.PI) / 180);
  const llevar = (v: Vec3) => v3(new Vector3(...v).sub(pivote).applyQuaternion(q).add(pivote)).map(redondear) as Vec3;
  const rotar = (v: Vec3) => gradosDe(q.clone().multiply(cuaternionDe(v)), 0.001).map((x) => normalizarGrados(Math.round(x * 1000) / 1000)) as Vec3;
  const g: GrafoVehiculo = { ...grafo, piezas: grafo.piezas.map((p) => (grupo.has(p.uid) ? { ...p, posicion: llevar(p.posicion), rotacion: rotar(p.rotacion), enGrilla: false } : p)) };
  llevarUniones(g, grupo, llevar, q);
  return cerrar(grafo, def, g, grupo, 'al girarlo');
}

/**
 * Un id de soldadura que no usa ninguna pieza ni las copias ya dadas (como `soldaduraNueva` de `copiar.ts`): `nuevoUid` mira los uids de piezas y uniones,
 * no las soldaduras, y daba 's1' a cada copia (dos grupos soldados distintos quedaban soldados entre sí). Cierre de la tanda 6 de F10.
 */
function idSoldaduraNuevo(g: GrafoVehiculo, dadas: ReadonlyMap<string, string>): string {
  const usadas = new Set<string>([...g.piezas.flatMap((p) => (p.soldadura ? [p.soldadura] : [])), ...dadas.values()]);
  let n = 1;
  while (usadas.has(`s${n}`)) n++;
  return `s${n}`;
}

/** El hueco entre un conjunto y su copia, en m. */
const AIRE_CONJUNTO_M = 0.1;

/**
 * Duplica el grupo `delta` m más allá (por defecto, justo al lado en +X): copias con uids nuevos, con sus uniones de adentro, su soldadura
 * (con un id nuevo) y todo lo que llevan; sin nombre (se les da uno nuevo). Se apoyan por contacto como un grupo movido.
 */
export function duplicarGrupo(grafo: GrafoVehiculo, def: BuscarDef, uids: readonly Uid[], delta?: Vec3): ResultadoGrupo {
  const grupo = grupoDe(grafo, uids);
  if (!grupo.length) return { ok: false, grafo, motivo: 'elige una o más piezas', avisos: [], piezas: [] };
  let d = delta;
  if (!d) {
    // Justo al lado en +X: el ancho del grupo.
    let min = Infinity;
    let max = -Infinity;
    for (const uid of grupo) {
      const p = grafo.piezas.find((x) => x.uid === uid)!;
      const c = cajaOrientada(def(p.tipo)!, p);
      const ext = c.mitad[0] * Math.abs(c.ejes[0].x) + c.mitad[1] * Math.abs(c.ejes[1].x) + c.mitad[2] * Math.abs(c.ejes[2].x);
      min = Math.min(min, c.centro.x - ext);
      max = Math.max(max, c.centro.x + ext);
    }
    // F17 (D-148): la copia de un conjunto es otro, suelto: va con aire de por medio, y en pasos de 25 mm.
    const aire = conjuntoExacto(grafo, grupo) ? Math.ceil((max - min + AIRE_CONJUNTO_M) / PASO_CUADRICULA_FINO_M) * PASO_CUADRICULA_FINO_M : max - min;
    d = [redondear(aire), 0, 0];
  }
  const g = structuredClone(grafo);
  const mapa = new Map<Uid, Uid>();
  const soldaduras = new Map<string, string>();
  for (const uid of grupo) {
    const p = grafo.piezas.find((x) => x.uid === uid)!;
    const nuevo = nuevoUid(g, p.tipo === 'bloque' ? 'b' : p.tipo.slice(0, 1));
    mapa.set(uid, nuevo);
    const copia: PiezaColocada = { ...structuredClone(p), uid: nuevo, posicion: p.posicion.map((x, i) => redondear(x + d![i]!)) as Vec3, enGrilla: false };
    delete copia.nombre;
    if (p.soldadura) {
      if (!soldaduras.has(p.soldadura)) soldaduras.set(p.soldadura, idSoldaduraNuevo(g, soldaduras));
      copia.soldadura = soldaduras.get(p.soldadura)!;
    }
    g.piezas.push(copia);
  }
  const unionesNuevas = new Map<Uid, Uid>();
  for (const u of grafo.uniones) {
    const a = mapa.get(u.a.pieza);
    const b = mapa.get(u.b.pieza);
    if (!a || !b) continue;
    const nu: Union = { ...structuredClone(u), uid: nuevoUid(g, 'u'), a: { ...u.a, pieza: a }, b: { ...u.b, pieza: b } };
    if (u.ancla) nu.ancla = u.ancla.map((x, i) => redondear(x + d![i]!)) as Vec3;
    g.uniones.push(nu);
    unionesNuevas.set(u.uid, nu.uid);
  }
  // F22 (D-193): las relaciones enteras dentro del grupo; las que van a una pieza de afuera se quedan con la original.
  const relaciones = sumarRelaciones(g.relaciones, grafo.relaciones, mapa, unionesNuevas);
  if (relaciones.relaciones) g.relaciones = relaciones.relaciones;
  // Los controles de cada pieza copiada (acelerar, girar…) van con ella.
  for (const c of grafo.controles) {
    const n = mapa.get(c.pieza);
    if (n) g.controles.push({ ...c, pieza: n });
  }
  const r = cerrar(grafo, def, g, new Set(mapa.values()), 'al duplicarlo');
  if (relaciones.sobran) r.avisos.push(`${relaciones.sobran} relación(es) no caben en el vehículo: la copia va sin ellas.`);
  return { ...r, piezas: [...mapa.values()] };
}

/**
 * Escala el grupo entero `factor` veces alrededor de su centro (BL-MOD parte 6): las distancias entre piezas y el tamaño de las piezas de
 * estructura (su escala, o sus puntos y huecos si están esculpidas) y de las ruedas (radio y ancho). Las piezas de tamaño fijo (motor,
 * batería…) solo se corren y se avisa. Si una pieza pasaría su escala mínima o máxima, no se escala nada.
 */
export function escalarGrupo(grafo: GrafoVehiculo, def: BuscarDef, uids: readonly Uid[], factor: number): ResultadoGrupo {
  const grupo = new Set(grupoDe(grafo, uids));
  if (!grupo.size) return { ok: false, grafo, motivo: 'elige una o más piezas', avisos: [], piezas: [] };
  if (!(factor > 0) || !Number.isFinite(factor)) return { ok: false, grafo, motivo: 'el factor debe ser mayor que 0', avisos: [], piezas: [...grupo] };
  const c = centroDe(grafo, def, grupo);
  const g = structuredClone(grafo);
  const fijas: string[] = [];
  const f = (x: number) => redondear(x * factor);
  for (const p of g.piezas) {
    if (!grupo.has(p.uid)) continue;
    const d = def(p.tipo)!;
    p.posicion = v3(new Vector3(...p.posicion).sub(c).multiplyScalar(factor).add(c)).map(redondear) as Vec3;
    p.enGrilla = false;
    const rangos = rangosDe(d);
    if (p.malla) {
      // BL-VR-9: una pieza moldeada escala sus vértices (mm enteros, marco de la pieza; con la posición ya escalada, el conjunto escala respecto del centro
      // del grupo). Masa y volumen salen de la malla, así que la siguen. Si la malla escalada no sirve (se aplasta al redondear, pasa los límites), nada cambia.
      const mm = (x: number) => Math.round(x * factor) || 0;
      const malla = { ...p.malla, vertices: p.malla.vertices.map((v) => ({ id: v.id, p: v.p.map(mm) as VerticeMm })) };
      if (p.malla.convexos) malla.convexos = p.malla.convexos.map((c) => c.map((q) => q.map(mm) as VerticeMm));
      const fuera = malla.vertices.some((v) => v.p.some((x) => Math.abs(x) > COORDENADA_MAX_MM));
      const v = fuera ? null : validarMalla(malla, { topeTriangulos: TOPE_TRIANGULOS_MALLA });
      if (!v || !v.ok) {
        const por = !v ? `pasaría el límite de ${COORDENADA_MAX_MM / 1000} m de la malla` : v.motivo;
        return { ok: false, grafo, motivo: `la malla de ${d.nombre} no se puede ${factor < 1 ? 'achicar' : 'agrandar'} así: ${por}`, avisos: [], piezas: [...grupo] };
      }
      p.malla = malla;
      // F16 (D-143): la receta de los dibujos (y la de los pasos, F23) es de la malla de antes: con otro tamaño ya son parte de la forma.
      delete p.rasgos;
      delete p.pasos;
    } else if (p.esculpido) {
      for (const q of p.esculpido.puntos) q.posicion = q.posicion.map(f) as Vec3;
      for (const h of p.esculpido.huecos) {
        h.posicion = h.posicion.map(f) as Vec3;
        if (h.tipo === 'caja') h.medidas = h.medidas.map(f) as Vec3;
        if (h.tipo === 'cilindro') (h.radio = f(h.radio), (h.largo = f(h.largo)));
      }
    } else if (rangos) {
      const par = parametrosEfectivos(d, p.parametros);
      const escala = par.escala.map((x) => redondear(x * factor)) as Vec3;
      if (escala.some((x) => x < rangos.escala[0] - 1e-9 || x > rangos.escala[1] + 1e-9)) {
        return { ok: false, grafo, motivo: `${d.nombre} llegaría a su escala ${factor < 1 ? 'mínima' : 'máxima'} (de ${rangos.escala[0]}× a ${rangos.escala[1]}×)`, avisos: [], piezas: [...grupo] };
      }
      p.parametros = { ...par, escala };
    } else if (d.rangosRueda) {
      const r = p.rueda ?? { radioM: d.collider.tipo === 'cilindro' ? d.collider.radio : d.rangosRueda.radioM[0], anchoM: d.collider.tipo === 'cilindro' ? d.collider.alto : d.rangosRueda.anchoM[0] };
      const radioM = f(r.radioM);
      const anchoM = f(r.anchoM);
      const [rmin, rmax] = d.rangosRueda.radioM;
      const [amin, amax] = d.rangosRueda.anchoM;
      if (radioM < rmin - 1e-9 || radioM > rmax + 1e-9 || anchoM < amin - 1e-9 || anchoM > amax + 1e-9) {
        return { ok: false, grafo, motivo: `la rueda llegaría a su medida ${factor < 1 ? 'mínima' : 'máxima'} (radio de ${rmin} a ${rmax} m, ancho de ${amin} a ${amax} m)`, avisos: [], piezas: [...grupo] };
      }
      p.rueda = { ...r, radioM, anchoM };
    } else fijas.push(d.nombre);
  }
  for (const u of g.uniones) if (u.ancla && grupo.has(u.a.pieza) && grupo.has(u.b.pieza)) u.ancla = v3(new Vector3(...u.ancla).sub(c).multiplyScalar(factor).add(c)).map(redondear) as Vec3;
  const r = cerrar(grafo, def, g, grupo, 'al escalarlo');
  if (r.ok && fijas.length) r.avisos.unshift(`${[...new Set(fijas)].join(', ')} no cambia${fijas.length > 1 ? 'n' : ''} de tamaño: solo se corre${fijas.length > 1 ? 'n' : ''} con el grupo.`);
  return r;
}
