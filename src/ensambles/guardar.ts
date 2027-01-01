// Nodo `ensambles` (D-48): guardar varias piezas como ensamble. Puro: lee el grafo y no lo cambia; se prueba en Node.
// El ensamble lleva las piezas elegidas (con las soldadas a ellas), sus uniones de adentro, su soldadura, los cables entre ellas, sus controles
// y la lógica que solo las nombra, todo llevado al origen. Los puntos de montaje salen solos: por donde tocaba al resto, por donde sale el giro
// y por donde le entraba la energía o el combustible. Nada aquí trata un vehículo de ejemplo como caso aparte (criterio 10 de F6).
import { girosDeAdentro } from '../catalogo/transmision-armada/giros';
import { Vector3 } from 'three';
import type { ConfiguracionMotorCilindros, DefinicionPieza } from '../contratos/catalogo';
import type { Uid, Vec3 } from '../contratos/comunes';
import type { BuscarDefinicion, EnsambleGuardado, GuardarEnsamble, PuntoMontaje } from '../contratos/ensambles';
import { normalizarNombre } from '../contratos/nombres';
import { ensambleBienFormado, VERSION_ENSAMBLE } from '../contratos/ensambles';
import type { GrafoVehiculo, PiezaColocada } from '../contratos/vehiculo';
import { esMotorCilindros, esTanque } from '../energia/combustible';
import { cifrasMotor } from '../stats/motor';
import { masaKg, puntosEnVehiculo } from '../vehiculo/geometria';
import { relacionesDeAdentro } from '../vehiculo/copiar-relaciones';
import { serializarGrafo } from '../vehiculo/serializacion';
import { centroDe, grupoDe } from '../editor/grupo';
import { logicaDeEnsamble } from './logica';

const redondear = (x: number) => Math.round(x * 10000) / 10000 || 0;

/** Un id nuevo para un ensamble (como el de un plano). */
export function nuevoIdEnsamble(): string {
  const c = globalThis.crypto;
  return c && 'randomUUID' in c ? `ens-${c.randomUUID()}` : `ens-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/** La configuración de cada motor de cilindros que la guarda en la pieza (`PiezaColocada.motor`): así las cifras son las del motor ajustado. */
export function configsDeMotores(grafo: GrafoVehiculo, def: BuscarDefinicion): Record<Uid, ConfiguracionMotorCilindros> {
  const r: Record<Uid, ConfiguracionMotorCilindros> = {};
  for (const p of grafo.piezas) if (p.motor && esMotorCilindros(p.tipo, def)) r[p.uid] = p.motor;
  return r;
}

/**
 * ¿Sale el giro por este punto? El `salida` de una pieza de transmisión (D-30) y, en un motor de cilindros, las dos puntas del cigüeñal
 * (`z+` y `z-`, como dice la pieza en `src/catalogo/motor/pieza.ts`).
 */
export function esSalidaDeGiro(d: DefinicionPieza, puntoId: string): boolean {
  if (d.transmision?.salida !== undefined) return d.transmision.salida === puntoId;
  return d.categoria === 'motor-cilindros' && (puntoId === 'z+' || puntoId === 'z-');
}

/** Índice del punto `id` en `puntosUnion` de su tipo (el que usa `PuntoMontaje.punto`), o −1 si no es un punto de fábrica (un agujero, por ejemplo). */
export function indicePunto(d: DefinicionPieza, id: string): number {
  return d.puntosUnion.findIndex((p) => p.id === id);
}

/**
 * Los puntos de montaje que propone el ensamble de las piezas `grupo` (ya ampliado con sus soldadas):
 * 1. cada punto por donde una pieza de adentro estaba unida a una de afuera (`montaje`, o `eje-salida` si por ahí sale el giro);
 * 2. el eje de salida que quedó libre (la salida de una caja de cambios, o el cigüeñal de un motor sin transmisión adentro);
 * 3. por cada cable que entraba desde afuera, un punto libre de la pieza que lo recibía (`combustible` en un motor de cilindros, `energia` en lo demás).
 * Si no sale ninguno, el punto que mira más hacia abajo (para apoyarlo). Sin repetidos.
 */
export function puntosMontajePropuestos(grafo: GrafoVehiculo, def: BuscarDefinicion, grupo: ReadonlySet<Uid>): PuntoMontaje[] {
  const r: PuntoMontaje[] = [];
  const ya = new Set<string>();
  const sumar = (pieza: Uid, punto: number, tipo: PuntoMontaje['tipo']) => {
    if (punto < 0 || ya.has(`${pieza}|${punto}`)) return;
    ya.add(`${pieza}|${punto}`);
    r.push({ pieza, punto, tipo });
  };
  const pieza = (uid: Uid) => grafo.piezas.find((p) => p.uid === uid);
  const usadoAdentro = new Set<string>();
  for (const u of grafo.uniones) if (grupo.has(u.a.pieza) && grupo.has(u.b.pieza)) (usadoAdentro.add(`${u.a.pieza}|${u.a.punto}`), usadoAdentro.add(`${u.b.pieza}|${u.b.punto}`));

  // 1. Por donde tocaba al resto.
  for (const u of grafo.uniones) {
    const adentro = grupo.has(u.a.pieza) ? (grupo.has(u.b.pieza) ? null : u.a) : grupo.has(u.b.pieza) ? u.b : null;
    if (!adentro) continue;
    const d = def(pieza(adentro.pieza)?.tipo ?? '');
    if (!d) continue;
    sumar(adentro.pieza, indicePunto(d, adentro.punto), esSalidaDeGiro(d, adentro.punto) ? 'eje-salida' : 'montaje');
  }
  // 2. El eje de salida libre.
  const hayTransmision = [...grupo].some((uid) => def(pieza(uid)?.tipo ?? '')?.transmision);
  for (const uid of grupo) {
    const p = pieza(uid);
    const d = p && def(p.tipo);
    if (!p || !d) continue;
    if (d.transmision?.salida !== undefined && d.transmision.salida !== d.transmision.entrada) {
      if (!usadoAdentro.has(`${uid}|${d.transmision.salida}`)) sumar(uid, indicePunto(d, d.transmision.salida), 'eje-salida');
    } else if (!hayTransmision && d.categoria === 'motor-cilindros') {
      const libre = d.puntosUnion.findIndex((pu) => esSalidaDeGiro(d, pu.id) && !usadoAdentro.has(`${uid}|${pu.id}`));
      const algunoUsado = d.puntosUnion.some((pu) => esSalidaDeGiro(d, pu.id) && usadoAdentro.has(`${uid}|${pu.id}`));
      if (!algunoUsado && !r.some((m) => m.pieza === uid && m.tipo === 'eje-salida')) sumar(uid, libre, 'eje-salida');
    }
  }
  // 3. Por donde entraba la energía o el combustible.
  for (const c of grafo.cables) {
    const adentro = grupo.has(c.desde) ? (grupo.has(c.hasta) ? null : c.desde) : grupo.has(c.hasta) ? c.hasta : null;
    if (!adentro) continue;
    const p = pieza(adentro);
    const d = p && def(p.tipo);
    if (!p || !d) continue;
    const tipo: PuntoMontaje['tipo'] = esMotorCilindros(p.tipo, def) || esTanque(p.tipo, def) ? 'combustible' : 'energia';
    if (r.some((m) => m.pieza === adentro && m.tipo === tipo)) continue;
    const libre = d.puntosUnion.findIndex((pu) => !usadoAdentro.has(`${adentro}|${pu.id}`) && !ya.has(`${adentro}|${d.puntosUnion.indexOf(pu)}`));
    sumar(adentro, libre >= 0 ? libre : 0, tipo);
  }
  // Sin ninguno: el punto libre que mira más hacia abajo, para apoyarlo.
  if (!r.length) {
    let mejor: { pieza: Uid; punto: number; y: number } | null = null;
    for (const uid of grupo) {
      const p = pieza(uid);
      const d = p && def(p.tipo);
      if (!p || !d) continue;
      for (const pv of puntosEnVehiculo(d, p)) {
        const i = indicePunto(d, pv.id);
        if (i < 0 || usadoAdentro.has(`${uid}|${pv.id}`)) continue;
        if (!mejor || pv.normal.y < mejor.y - 1e-9) mejor = { pieza: uid, punto: i, y: pv.normal.y };
      }
    }
    if (mejor) sumar(mejor.pieza, mejor.punto, 'montaje');
  }
  return r;
}

/** Masa de las piezas, en kg (las que ya no están en el catálogo no suman). */
export function masaDePiezasKg(piezas: readonly PiezaColocada[], def: BuscarDefinicion): number {
  let m = 0;
  for (const p of piezas) {
    const d = def(p.tipo);
    if (d) m += masaKg(d, p);
  }
  return Math.round(m * 10) / 10;
}

/** Las cifras principales del ensamble, con su unidad: par máximo, potencia y giro máximo de sus motores de cilindros (si tiene). */
export function cifrasDeEnsamble(grafo: GrafoVehiculo, def: BuscarDefinicion): EnsambleGuardado['cifras'] {
  const h = cifrasMotor(grafo, def, { configs: configsDeMotores(grafo, def) });
  const r: EnsambleGuardado['cifras'] = [];
  for (const c of [h.parMotor, h.potenciaMotor, h.rpmMotor, h.cilindrada]) if (c.valor !== null && Number.isFinite(c.valor)) r.push({ clave: c.clave, valor: c.valor, unidad: c.unidad });
  return r;
}

/** El subgrafo de las piezas `grupo`, movido para que el centro de su caja quede en el origen. */
export function subgrafoEnOrigen(grafo: GrafoVehiculo, def: BuscarDefinicion, grupo: ReadonlySet<Uid>, nombre: string): GrafoVehiculo {
  const c = centroDe(grafo, def, grupo);
  const centro = Number.isFinite(c.x) && Number.isFinite(c.y) && Number.isFinite(c.z) ? c : new Vector3();
  return subgrafoDe(grafo, grupo, nombre, (v) => [redondear(v[0] - centro.x), redondear(v[1] - centro.y), redondear(v[2] - centro.z)]);
}

/** Las piezas `grupo` con todo lo que hay entre ellas (uniones, cables, controles, reglas y conjuntos enteros), corridas con `mover`. */
export function subgrafoDe(grafo: GrafoVehiculo, grupo: ReadonlySet<Uid>, nombre: string, mover: (v: Vec3) => Vec3): GrafoVehiculo {
  const piezas = grafo.piezas.filter((p) => grupo.has(p.uid)).map((p) => ({ ...structuredClone(p), posicion: mover(p.posicion) }));
  // Una gemela que no viene no se puede nombrar.
  for (const p of piezas) if (p.gemela !== undefined && !grupo.has(p.gemela)) delete p.gemela;
  const uniones = grafo.uniones
    .filter((u) => grupo.has(u.a.pieza) && grupo.has(u.b.pieza))
    .map((u) => {
      const x = structuredClone(u);
      if (x.ancla) x.ancla = mover(x.ancla);
      return x;
    });
  const sub: GrafoVehiculo = {
    nombre,
    piezas,
    uniones,
    cables: grafo.cables.filter((k) => grupo.has(k.desde) && grupo.has(k.hasta)).map((k) => ({ ...k })),
    controles: grafo.controles.filter((k) => grupo.has(k.pieza)).map((k) => ({ ...k })),
    ...girosDeAdentro(grafo.giros, grupo),
    ...relacionesDeAdentro(grafo.relaciones, grupo, new Set(uniones.map((u) => u.uid))),
  };
  // F17 (D-148): un conjunto que va entero sigue siendo un conjunto; de uno a medias, sus piezas van sueltas de él.
  const enteros = new Set((grafo.conjuntos ?? []).filter((k) => grafo.piezas.every((p) => p.conjunto !== k.id || grupo.has(p.uid))).map((k) => k.id));
  const conjuntos = (grafo.conjuntos ?? []).filter((k) => enteros.has(k.id) && piezas.some((p) => p.conjunto === k.id));
  if (conjuntos.length) sub.conjuntos = conjuntos.map((k) => ({ ...k, posicion: mover(k.posicion), rotacion: [...k.rotacion] }));
  for (const p of piezas) if (p.conjunto !== undefined && !enteros.has(p.conjunto)) delete p.conjunto;
  const logica = logicaDeEnsamble(grafo.logica, grupo);
  if (logica) sub.logica = logica;
  return sub;
}

/** Guarda como ensamble las piezas `uids` del `grafo` (con sus soldadas). No cambia el grafo. Cumple `GuardarEnsamble`. */
export const guardarEnsamble: GuardarEnsamble = (grafo, def, uids, nombre) => {
  const limpio = nombre.trim();
  if (!limpio) return { ok: false, motivo: 'ponle un nombre al ensamble' };
  const grupo = new Set(grupoDe(grafo, uids));
  if (!grupo.size) return { ok: false, motivo: 'elige las piezas del ensamble con «Mover»' };
  const montaje = puntosMontajePropuestos(grafo, def, grupo);
  if (!montaje.length) return { ok: false, motivo: 'ninguna de esas piezas tiene un punto de unión por donde montarlo' };
  const sub = subgrafoEnOrigen(grafo, def, grupo, limpio);
  const ahora = new Date().toISOString();
  const ensamble: EnsambleGuardado = {
    id: nuevoIdEnsamble(),
    nombre: limpio,
    creado: ahora,
    actualizado: ahora,
    miniatura: null,
    masaKg: masaDePiezasKg(sub.piezas, def),
    cifras: cifrasDeEnsamble(sub, def),
    contenido: serializarGrafo(sub),
    montaje,
    version: VERSION_ENSAMBLE,
  };
  if (!ensambleBienFormado(ensamble)) return { ok: false, motivo: 'el ensamble no quedó bien armado' };
  return { ok: true, ensamble };
};

/** Cambia los puntos de montaje de un ensamble (quitar uno, sumar otro tocado en la escena). Falla si queda sin ninguno o el punto no existe. */
export function conPuntosMontaje(e: EnsambleGuardado, def: BuscarDefinicion, montaje: readonly PuntoMontaje[]): { ok: true; ensamble: EnsambleGuardado } | { ok: false; motivo: string } {
  if (!montaje.length) return { ok: false, motivo: 'el ensamble necesita al menos un punto de montaje' };
  for (const m of montaje) {
    const p = e.contenido.grafo.piezas.find((x) => x.uid === m.pieza);
    const d = p && def(p.tipo);
    if (!p || !d || !d.puntosUnion[m.punto]) return { ok: false, motivo: 'ese punto no es de una pieza del ensamble' };
  }
  const vistos = new Set<string>();
  const unicos = montaje.filter((m) => (vistos.has(`${m.pieza}|${m.punto}`) ? false : (vistos.add(`${m.pieza}|${m.punto}`), true)));
  return { ok: true, ensamble: { ...e, montaje: unicos.map((m) => ({ ...m })) } };
}

// — «Guardar como pieza» (F10, D-94, criterio 18) —

/** El nombre que se propone a una pieza propia hecha de varias piezas (con una sola, su nombre). */
export const NOMBRE_PIEZA_PROPUESTO = 'Mi pieza';

/**
 * Guarda lo elegido como pieza propia: es un ensamble más de la biblioteca (D-94) con `clase: 'pieza'`, que «Mis piezas» marca «Mía».
 * A diferencia de «Guardar como ensamble», basta una pieza (una pieza esculpida también se guarda). No cambia el grafo. Pura.
 */
export function guardarComoPieza(grafo: GrafoVehiculo, def: BuscarDefinicion, uids: readonly Uid[], nombre: string): { ok: true; ensamble: EnsambleGuardado } | { ok: false; motivo: string } {
  if (!nombre.trim()) return { ok: false, motivo: 'ponle un nombre a la pieza' };
  if (!grupoDe(grafo, uids).length) return { ok: false, motivo: 'elige primero lo que quieres guardar' };
  const r = guardarEnsamble(grafo, def, uids, nombre);
  if (!r.ok) return r;
  return { ok: true, ensamble: { ...r.ensamble, clase: 'pieza' } };
}

/**
 * El nombre que se propone al abrir la hoja: con una pieza, su nombre (el que le puso el jugador o el de su tipo); con varias, `NOMBRE_PIEZA_PROPUESTO`.
 * Sin repetir uno de `usados` (sin distinguir mayúsculas): «Mi pieza 2», «Mi pieza 3»… (BL-P8, `Seleccion.md` S18). Pura.
 */
export function nombrePropuestoPieza(grafo: GrafoVehiculo, def: BuscarDefinicion, uids: readonly Uid[], usados: readonly string[] = []): string {
  const grupo = grupoDe(grafo, uids);
  const una = grupo.length === 1 ? grafo.piezas.find((p) => p.uid === grupo[0]) : undefined;
  const base = (una && (una.nombre?.trim() || def(una.tipo)?.nombre)) || NOMBRE_PIEZA_PROPUESTO;
  return nombreSinRepetir(base, usados);
}

/** `base`, o `base 2`, `base 3`… el primero que no está en `usados` (sin distinguir mayúsculas ni espacios de los extremos). Pura. */
export function nombreSinRepetir(base: string, usados: readonly string[]): string {
  const ya = new Set(usados.map((n) => normalizarNombre(n)));
  const limpio = base.trim();
  if (!ya.has(normalizarNombre(limpio))) return limpio;
  for (let n = 2; ; n++) if (!ya.has(normalizarNombre(`${limpio} ${n}`))) return `${limpio} ${n}`;
}
