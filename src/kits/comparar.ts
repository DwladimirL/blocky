// Nodo `kit-etapas` (F18, D-160, D-161): compara lo armado con la referencia de un kit. La firma de la pieza dice quién puede ser quién; el lugar, cuál es; y sus uniones, si
// está hecha. Todo se recalcula con cada cambio: no se guarda qué va hecho. Puro.
import { Quaternion, Vector3 } from 'three';
import { medidasAjustablesDe, medidaDe, medidasDe, type DefinicionPieza } from '../contratos/catalogo';
import type { Uid, Vec3 } from '../contratos/comunes';
import { etapaActual, etapasDe, TOLERANCIA_KIT, type ComparacionKit, type DetallePiezaKit, type EtapaComparada, type PiezaKit } from '../contratos/kit';
import type { MallaPieza } from '../contratos/malla';
import type { GrafoVehiculo, PiezaColocada, Union } from '../contratos/vehiculo';
import { esParametrica, parametrosEfectivos } from '../catalogo/parametricas/forma';
import { chocanPiezas } from '../editor/candidata';
import { conArticulo, nombreCortoDeTipo } from '../editor/conectores/nombres';
import { conectoresPuestos } from '../editor/conectores/puestos';
import { llevarGiro, llevarPunto, rigidaEntre, type Rigida } from '../editor/mesa/conjuntos';
import { colliderEscalado, configuracionDeMotorPieza, cuaternionDe, medidaDeRueda, medidasLocales, puntosEnVehiculo, type BuscarDef } from '../vehiculo/geometria';

// — La firma —

const r4 = (x: number) => Math.round(x * 1e4) / 1e4 || 0;

/** Un valor como texto, con sus campos siempre en el mismo orden: dos configuraciones iguales dan el mismo. */
function canonico(x: unknown): string {
  if (Array.isArray(x)) return `[${x.map(canonico).join()}]`;
  if (x && typeof x === 'object') {
    const campos = Object.entries(x).filter(([, v]) => v !== undefined);
    return `{${campos.sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${k}:${canonico(v)}`).join()}}`;
  }
  return JSON.stringify(x) ?? '';
}

/** Un resumen corto de una malla, que trae miles de números (FNV-1a): los vértices y las caras, sin mirar sus ids. */
function resumen(m: MallaPieza): string {
  let h = 0x811c9dc5;
  const sumar = (x: number) => (h = Math.imul(h ^ x, 0x01000193));
  const lugar = new Map(m.vertices.map((v, i) => [v.id, i]));
  for (const v of m.vertices) v.p.forEach(sumar);
  for (const c of m.caras) {
    sumar(-1);
    for (const v of c.v) sumar(lugar.get(v) ?? -2);
  }
  return `${m.vertices.length}/${m.caras.length}#${h >>> 0}`;
}

/**
 * Lo que hace que dos piezas sean intercambiables (D-161): tipo, medidas, parámetros, malla o esculpido, y ajustes de motor, rueda, hélice o escape. Ni nombre, ni color, ni
 * material (tampoco la densidad, que sale de él). Es el único sitio que lo decide: lo que se sume a una pieza entra o queda fuera aquí. Pura.
 */
export function firmaDePieza(d: DefinicionPieza | undefined, p: PiezaColocada): string {
  if (!d) return canonico([p.tipo]);
  const { densidadKgM3: _densidad, ...forma } = esParametrica(d) ? parametrosEfectivos(d, p.parametros) : { ...p.parametros, densidadKgM3: 0 };
  const rueda = d.categoria === 'rueda' ? medidaDeRueda(d, p) : null;
  const motor = d.motorCilindros ? { ...configuracionDeMotorPieza(d, p), material: undefined } : null;
  return canonico([
    p.tipo,
    medidasDe(d, p),
    forma,
    p.malla ? resumen(p.malla) : null,
    p.esculpido ?? null,
    rueda && [r4(rueda.radioM), r4(rueda.anchoM), p.rueda?.llantaPct ?? null, ...(p.rueda?.goma === 'deportiva' ? ['deportiva'] : [])],
    motor,
    p.helice ?? null,
    p.escape ?? null,
  ]);
}

// — El lugar —

/** El lado más corto de una pieza, en m. */
const ladoCorto = (d: DefinicionPieza, p: PiezaColocada): number => Math.min(...medidasLocales(colliderEscalado(d, p)));
const ladoLargo = (d: DefinicionPieza, p: PiezaColocada): number => Math.max(...medidasLocales(colliderEscalado(d, p)));

/** Hasta cuánto se puede apartar una pieza y seguir «en su lugar», en m. */
export const toleranciaM = (d: DefinicionPieza, p: PiezaColocada): number => Math.min(TOLERANCIA_KIT.posicionM, TOLERANCIA_KIT.fraccionLadoCorto * ladoCorto(d, p));

const distancia = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** La pieza puesta, sin lo que se corrió a lo largo del eje de su silueta, si no pasa de su carrera. */
function sinCarrera(carreraM: number, silueta: PiezaColocada, puesta: PiezaColocada): PiezaColocada {
  const eje = new Vector3(0, 0, 1).applyQuaternion(cuaternionDe(silueta.rotacion));
  const corrida = new Vector3(...puesta.posicion).sub(new Vector3(...silueta.posicion)).dot(eje);
  return Math.abs(corrida) > carreraM + 1e-3 ? puesta : { ...puesta, posicion: puesta.posicion.map((x, i) => x - eje.getComponent(i) * corrida) as Vec3 };
}
/** Cuánto hay que girar una para tener el giro de la otra, en grados. */
const giroEntre = (a: Vec3, b: Vec3): number => (cuaternionDe(a).angleTo(cuaternionDe(b)) * 180) / Math.PI;

/** Con cuánto se perdona el giro, dos direcciones son la misma. */
const COS_GIRO = Math.cos((TOLERANCIA_KIT.giroGrados * Math.PI) / 180);

/** ¿Ocupan las dos el mismo sitio, aunque su giro sea otro? Un cubo girado un cuarto de vuelta, una rueda en su eje, un pasador del revés. Las talladas a mano, nunca. */
function mismoSitio(d: DefinicionPieza, a: PiezaColocada, b: PiezaColocada, tolM: number): boolean {
  if (a.malla || b.malla || a.esculpido || b.esculpido || a.parametros?.ahusado) return false;
  const c = colliderEscalado(d, a);
  if (c.tipo !== 'esfera') {
    const ejes = (p: PiezaColocada) => {
      const q = cuaternionDe(p.rotacion);
      return ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as Vec3[]).map((e) => new Vector3(...e).applyQuaternion(q));
    };
    const [ea, eb] = [ejes(a), ejes(b)];
    const paralelos = (x: Vector3, y: Vector3) => Math.abs(x.dot(y)) >= COS_GIRO;
    if (c.tipo === 'cilindro') {
      const i = { x: 0, y: 1, z: 2 }[c.eje];
      if (!paralelos(ea[i]!, eb[i]!)) return false;
    } else if (!ea.every((x, i) => eb.some((y, j) => paralelos(x, y) && Math.abs(c.medidas[i]! - c.medidas[j]!) < tolM))) return false;
  }
  // Todos sus conectores, uno a uno, en los mismos sitios y mirando a lo mismo.
  const conectores = (p: PiezaColocada) => [
    ...puntosEnVehiculo(d, p).map((x) => ({ clase: [...x.tipos].sort().join(), posicion: x.posicion, eje: x.normal, doble: false })),
    ...conectoresPuestos(d, p).pasantes.map((x) => ({ clase: `${x.clase}:${r4(x.radioM)}:${r4(x.largoM)}`, posicion: x.posicion, eje: x.eje, doble: true })),
  ];
  const [ca, cb] = [conectores(a), conectores(b)];
  if (!ca.length || ca.length !== cb.length) return false;
  const libres = new Set(cb);
  return ca.every((x) => {
    for (const y of libres) {
      const cos = x.eje.dot(y.eje);
      if (x.clase === y.clase && x.posicion.distanceTo(y.posicion) <= 2 * tolM && (x.doble ? Math.abs(cos) : cos) >= COS_GIRO) return libres.delete(y);
    }
    return false;
  });
}

/** ¿Está `puesta` en el lugar de `silueta` (ya en el marco de lo armado)? Las dos con la misma firma. Pura. */
export function enSuLugar(d: DefinicionPieza, silueta: PiezaColocada, puesta: PiezaColocada): boolean {
  const tolM = toleranciaM(d, silueta);
  if (distancia(silueta.posicion, puesta.posicion) > tolM) return false;
  if (!silueta.espejada === !puesta.espejada && giroEntre(silueta.rotacion, puesta.rotacion) <= TOLERANCIA_KIT.giroGrados) return true;
  return mismoSitio(d, silueta, puesta, tolM);
}

// — El marco: a dónde se llevó el kit —

/** Lleva de la referencia al vehículo armado. */
export type MarcoKit = Rigida;
export const marcoQuieto = (): MarcoKit => ({ q: new Quaternion(), t: new Vector3() });
const estaQuieto = (m: MarcoKit): boolean => m.t.length() < 1e-6 && Math.abs(m.q.w) > 1 - 1e-12;

/** Una pieza de la referencia, donde va en el vehículo armado. Con el kit sin mover, exactamente como en la referencia. Pura. */
export function llevarPieza(m: MarcoKit, p: PiezaColocada): PiezaColocada {
  return estaQuieto(m) ? p : { ...p, posicion: llevarPunto(m, p.posicion), rotacion: llevarGiro(m, p.rotacion), enGrilla: false };
}

/** Una unión de la referencia, con su ancla y su eje donde van en el vehículo armado. Pura. */
export function llevarUnion(m: MarcoKit, u: Union): Union {
  if (estaQuieto(m)) return u;
  const giro = (v: Vec3): Vec3 => new Vector3(...v).applyQuaternion(m.q).toArray().map((x) => Math.round(x * 1e6) / 1e6 || 0) as Vec3;
  const extremo = (e: Union['a']): Union['a'] => (e.normal ? { ...e, normal: giro(e.normal) } : e);
  return { ...u, a: extremo(u.a), b: extremo(u.b), ...(u.ancla ? { ancla: llevarPunto(m, u.ancla) } : {}), ...(u.eje ? { eje: giro(u.eje) } : {}) };
}

/** Cuántas piezas de la referencia se prueban para adivinar a dónde se llevó el kit. */
const BASES_A_PROBAR = 6;
const CANDIDATAS_POR_BASE = 24;

// — La referencia, leída una vez —

interface DeReferencia {
  pieza: PiezaColocada;
  def: DefinicionPieza;
  firma: string;
  /** Con qué se nombra en los mensajes: «la culata». */
  nombre: string;
  /** Las uniones y los cables que tiene que traer: los que la llevan a una pieza de antes en el orden del kit. */
  uniones: Union[];
  cables: { con: Uid; desde: Uid; hasta: Uid }[];
}

/** Un kit abierto: compara lo armado con su referencia las veces que haga falta. */
export interface Comparador {
  readonly referencia: GrafoVehiculo;
  /** `previo`: el marco de la última vez. Con él la silueta no salta si se quita la pieza base. */
  comparar(armado: GrafoVehiculo, previo?: MarcoKit): { comparacion: ComparacionKit; marco: MarcoKit };
}

/** «la Culata» → «la culata»: el nombre del catálogo dentro de una frase. */
const enFrase = (nombre: string): string => (/^\p{Lu}\p{Ll}/u.test(nombre) ? nombre[0]!.toLowerCase() + nombre.slice(1) : nombre);
export const nombreEnFrase = (d: DefinicionPieza | undefined, p: Pick<PiezaColocada, 'tipo'>, de = false): string => conArticulo(enFrase(nombreCortoDeTipo(d?.nombre ?? p.tipo)), de);

/** Los grupos de piezas que se mueven juntas: las unidas por algo que no gira ni desliza. */
function rigidas(g: GrafoVehiculo): (a: Uid, b: Uid) => boolean {
  const padre = new Map<Uid, Uid>(g.piezas.map((p) => [p.uid, p.uid]));
  const raiz = (u: Uid): Uid => {
    let x = u;
    while (padre.get(x) !== undefined && padre.get(x) !== x) x = padre.get(x)!;
    return x;
  };
  for (const u of g.uniones) if (u.tipo === 'fija') padre.set(raiz(u.a.pieza), raiz(u.b.pieza));
  return (a, b) => raiz(a) === raiz(b);
}

const parejaDe = (a: Uid, b: Uid): string => (a < b ? `${a}|${b}` : `${b}|${a}`);
const NOMBRE_DE_LADO = ['ancho', 'alto', 'largo'] as const;

/** Lo que cambia de medida entre la del kit y la puesta, si se puede decir con una cifra. */
function cualMedida(d: DefinicionPieza, pide: PiezaColocada, tiene: PiezaColocada): Extract<DetallePiezaKit, { tipo: 'medida' }> | undefined {
  for (const m of medidasAjustablesDe(d)) {
    const [a, b] = [medidaDe(m, pide), medidaDe(m, tiene)];
    if (a !== b) return { tipo: 'medida', medida: m.id, nombre: m.nombre, unidad: m.unidad, pide: a, tiene: b };
  }
  if (tiene.malla || tiene.esculpido || pide.malla || pide.esculpido) return undefined;
  const lados = (p: PiezaColocada): Vec3 => {
    if (d.categoria !== 'rueda') return medidasLocales(colliderEscalado(d, p));
    const r = medidaDeRueda(d, p);
    return [r.anchoM, 2 * r.radioM, 2 * r.radioM];
  };
  const [a, b] = [lados(pide), lados(tiene)];
  const i = a.findIndex((x, k) => Math.abs(x - b[k]!) > 5e-4);
  if (i < 0) return undefined;
  const id = d.categoria === 'rueda' && i > 0 ? 'diametro' : NOMBRE_DE_LADO[i]!;
  return { tipo: 'medida', medida: id, nombre: id === 'diametro' ? 'Diámetro' : id[0]!.toUpperCase() + id.slice(1), unidad: 'mm', pide: Math.round(a[i]! * 1000), tiene: Math.round(b[i]! * 1000) };
}

const conUnidad = (x: number, unidad: string): string => `${x.toLocaleString('es')}${unidad === '°' ? '' : ' '}${unidad}`;

/** Lee la referencia una sola vez; lo que devuelve la compara con lo armado en cada cambio. */
export function crearComparador(referencia: GrafoVehiculo, def: BuscarDef): Comparador {
  const huecos = referencia.piezas.filter((p) => !def(p.tipo)).map((p) => p.uid);
  const sinHueco = new Set(huecos);
  const etapas = etapasDe(referencia)
    .map((e) => ({ ...e, piezas: e.piezas.filter((u) => !sinHueco.has(u)) }))
    .filter((e) => e.piezas.length);
  const enOrden = etapas.flatMap((e) => e.piezas);
  const orden = new Map(enOrden.map((u, i) => [u, i]));
  const porUid = new Map(referencia.piezas.map((p) => [p.uid, p]));
  const datos = new Map<Uid, DeReferencia>();
  for (const uid of enOrden) {
    const pieza = porUid.get(uid)!;
    const d = def(pieza.tipo)!;
    datos.set(uid, { pieza, def: d, firma: firmaDePieza(d, pieza), nombre: nombreEnFrase(d, pieza), uniones: [], cables: [] });
  }
  // Una unión es de la que entra después: si falta, es a esa a la que le falta unirse.
  const laDeDespues = (a: Uid, b: Uid): Uid | null => (orden.has(a) && orden.has(b) ? (orden.get(a)! > orden.get(b)! ? a : b) : null);
  const unidas = new Set<string>();
  for (const u of referencia.uniones) {
    unidas.add(parejaDe(u.a.pieza, u.b.pieza));
    const de = laDeDespues(u.a.pieza, u.b.pieza);
    if (de && !u.rota) datos.get(de)!.uniones.push(u);
  }
  for (const c of referencia.cables) {
    const de = laDeDespues(c.desde, c.hasta);
    if (de) datos.get(de)!.cables.push({ con: c.desde === de ? c.hasta : c.desde, desde: c.desde, hasta: c.hasta });
  }
  const juntas = rigidas(referencia);
  const firmas = new Map<string, Uid[]>();
  for (const uid of enOrden) firmas.set(datos.get(uid)!.firma, [...(firmas.get(datos.get(uid)!.firma) ?? []), uid]);
  const tipos = new Set(enOrden.map((u) => porUid.get(u)!.tipo));

  const comparar = (armado: GrafoVehiculo, previo?: MarcoKit): { comparacion: ComparacionKit; marco: MarcoKit } => {
    const armadas = armado.piezas.flatMap((p) => {
      const d = tipos.has(p.tipo) ? def(p.tipo) : undefined;
      return d ? [{ p, d, firma: firmaDePieza(d, p) }] : [];
    });
    const conFirma = new Map<string, (typeof armadas)[number][]>();
    for (const a of armadas) if (firmas.has(a.firma)) conFirma.set(a.firma, [...(conFirma.get(a.firma) ?? []), a]);

    /** Con el kit llevado por `m`, qué pieza armada está en el lugar de cada una: la más cercana sin usar. */
    const parear = (m: MarcoKit): Map<Uid, Uid> => {
      const pares: { uid: Uid; puesta: Uid; d: number }[] = [];
      for (const [firma, suyas] of conFirma) {
        for (const uid of firmas.get(firma)!) {
          const { pieza, def: d } = datos.get(uid)!;
          let silueta: PiezaColocada | null = null;
          const donde = llevarPunto(m, pieza.posicion);
          for (const a of suyas) {
            // Un collarín se corre para cambiar de marcha: en cualquiera de sus sitios está en su lugar (F19).
            const p = d.collarin ? sinCarrera(d.collarin.carreraM, (silueta ??= llevarPieza(m, pieza)), a.p) : a.p;
            const lejos = distancia(donde, p.posicion);
            if (lejos <= TOLERANCIA_KIT.posicionM && enSuLugar(d, (silueta ??= llevarPieza(m, pieza)), p)) pares.push({ uid, puesta: a.p.uid, d: lejos });
          }
        }
      }
      pares.sort((a, b) => a.d - b.d);
      const r = new Map<Uid, Uid>();
      const usadas = new Set<Uid>();
      for (const x of pares) {
        if (r.has(x.uid) || usadas.has(x.puesta)) continue;
        r.set(x.uid, x.puesta);
        usadas.add(x.puesta);
      }
      return r;
    };

    // A dónde se llevó el kit: donde estaba, si explica más de la mitad de lo que hay; si no, donde más piezas quedan en su lugar.
    let cuantas = 0;
    for (const [firma, suyas] of conFirma) cuantas += Math.min(suyas.length, firmas.get(firma)!.length);
    let marco = previo ?? marcoQuieto();
    let enLugar = parear(marco);
    const probar = (m: MarcoKit): boolean => {
      const r = parear(m);
      if (r.size > enLugar.size) [marco, enLugar] = [m, r];
      return enLugar.size * 2 > cuantas;
    };
    if (cuantas && enLugar.size * 2 <= cuantas && !(previo && probar(marcoQuieto()))) {
      busca: for (const uid of enOrden.filter((u) => conFirma.has(datos.get(u)!.firma)).slice(0, BASES_A_PROBAR)) {
        const { pieza, firma } = datos.get(uid)!;
        const suyas = [...conFirma.get(firma)!].sort((a, b) => Number(b.p.uid === uid) - Number(a.p.uid === uid)).slice(0, CANDIDATAS_POR_BASE);
        for (const a of suyas) if (probar(rigidaEntre(pieza, a.p))) break busca;
      }
    }

    // Lo puesto que no está en su lugar: cada silueta vacía toma la del mismo tipo más cercana, si está a menos de un largo suyo.
    const usadas = new Set(enLugar.values());
    const cerca: { uid: Uid; a: (typeof armadas)[number]; d: number }[] = [];
    const siluetas = new Map<Uid, PiezaColocada>();
    const libres = armadas.filter((a) => !usadas.has(a.p.uid));
    for (const uid of enOrden) {
      if (enLugar.has(uid)) continue;
      const { pieza, def: d } = datos.get(uid)!;
      const s = llevarPieza(marco, pieza);
      siluetas.set(uid, s);
      for (const a of libres) {
        const lejos = a.p.tipo === pieza.tipo ? distancia(s.posicion, a.p.posicion) : Infinity;
        if (lejos < Math.max(ladoLargo(d, pieza), ladoLargo(a.d, a.p)) - 1e-6) cerca.push({ uid, a, d: lejos });
      }
    }
    cerca.sort((x, y) => x.d - y.d);
    const corridas = new Map<Uid, (typeof armadas)[number]>();
    for (const x of cerca) {
      if (corridas.has(x.uid) || usadas.has(x.a.p.uid)) continue;
      corridas.set(x.uid, x.a);
      usadas.add(x.a.p.uid);
    }
    const deMas = armado.piezas.filter((p) => !usadas.has(p.uid));

    // Las uniones de lo armado, entre las piezas que se tomaron por las del kit.
    const puestaDe = (uid: Uid): Uid | undefined => enLugar.get(uid) ?? corridas.get(uid)?.p.uid;
    const esLa = new Map<Uid, Uid>(enOrden.flatMap((uid) => (puestaDe(uid) === undefined ? [] : [[puestaDe(uid)!, uid] as const])));
    const movimientos = new Map<string, Set<string>>();
    const deSobra = new Map<Uid, Uid>();
    for (const u of armado.uniones) {
      if (u.rota) continue;
      const clave = parejaDe(u.a.pieza, u.b.pieza);
      movimientos.set(clave, (movimientos.get(clave) ?? new Set()).add(u.tipo));
      const [a, b] = [esLa.get(u.a.pieza), esLa.get(u.b.pieza)];
      // Pegadas de más, y una traba a la otra: en el kit se mueven por separado.
      if (a && b && !unidas.has(parejaDe(a, b)) && !juntas(a, b)) {
        const de = laDeDespues(a, b)!;
        deSobra.set(de, de === a ? b : a);
      }
    }
    const conectadas = new Set(armado.cables.map((c) => parejaDe(c.desde, c.hasta)));
    /** Por qué una pieza que ya está en su lugar no cuenta: a qué le falta unirse. */
    const sinUnir = (uid: Uid, puesta: Uid): string | null => {
      const { nombre, uniones, cables } = datos.get(uid)!;
      const n = nombre[0]!.toUpperCase() + nombre.slice(1);
      const f = /^la /.test(nombre) ? 'a' : 'o';
      for (const u of uniones) {
        const otra = u.a.pieza === uid ? u.b.pieza : u.a.pieza;
        const vecina = puestaDe(otra);
        if (vecina === undefined) continue;
        const hay = movimientos.get(parejaDe(puesta, vecina));
        if (!hay) return `${n} no está unid${f} ${aLa(datos.get(otra)!.nombre)}.`;
        if (!hay.has(u.tipo) || hay.size > 1) return `${n} está unid${f} ${aLa(datos.get(otra)!.nombre)} de otra manera: así no se mueve como en el kit.`;
      }
      const sobra = deSobra.get(uid);
      if (sobra) return `${n} está pegad${f} también ${aLa(datos.get(sobra)!.nombre)}, y así no se mueve.`;
      for (const c of cables) {
        const otra = puestaDe(c.con);
        if (otra !== undefined && !conectadas.has(parejaDe(puesta, otra))) return `Falta el cable de ${datos.get(c.desde)!.nombre} ${aLa(datos.get(c.hasta)!.nombre)}.`;
      }
      return null;
    };

    const como = (uid: Uid): PiezaKit => {
      const { pieza, def: d, firma, nombre } = datos.get(uid)!;
      const base = { pieza: uid, firma };
      const suya = enLugar.get(uid);
      if (suya !== undefined) {
        const motivo = sinUnir(uid, suya);
        return { ...base, estado: motivo ? 'sin-unir' : 'hecha', puesta: suya, motivo };
      }
      const s = siluetas.get(uid)!;
      const a = corridas.get(uid);
      if (a) {
        if (a.firma !== firma) {
          const detalle = cualMedida(d, pieza, a.p);
          const motivo = detalle ? `${detalle.nombre}: tiene ${conUnidad(detalle.tiene, detalle.unidad)} y ${nombre} del kit, ${conUnidad(detalle.pide, detalle.unidad)}.` : `No tiene la forma de ${nombre} del kit.`;
          return { ...base, estado: 'otra-medida', puesta: a.p.uid, motivo, ...(detalle ? { detalle } : {}) };
        }
        const lejosMm = Math.round(distancia(s.posicion, a.p.posicion) * 1000);
        const giroGrados = Math.round(giroEntre(s.rotacion, a.p.rotacion));
        const motivo = lejosMm > toleranciaM(d, pieza) * 1000 ? `Está a ${conUnidad(lejosMm, 'mm')} de su lugar.` : `Está girad${/^la /.test(nombre) ? 'a' : 'o'} ${conUnidad(giroGrados, '°')}.`;
        return { ...base, estado: 'fuera-de-lugar', puesta: a.p.uid, motivo, detalle: { tipo: 'lugar', distanciaMm: lejosMm, giroGrados } };
      }
      const estorba = deMas.find((p) => {
        const od = def(p.tipo);
        return !!od && distancia(s.posicion, p.posicion) < (ladoLargo(d, pieza) + ladoLargo(od, p)) / 4 && chocanPiezas(d, s, od, p);
      });
      const motivo = estorba ? `Aquí va ${nombre}, y está ${nombreEnFrase(def(estorba.tipo), estorba)}.` : `Falta ${nombre}.`;
      return { ...base, estado: 'falta', puesta: null, motivo, ...(estorba ? { detalle: { tipo: 'ocupado', pieza: estorba.uid } } : {}) };
    };
    const comparadas: EtapaComparada[] = etapas.map((e) => ({ ...e, piezas: e.piezas.map(como) }));
    return { comparacion: { etapas: comparadas, actual: etapaActual(comparadas), huecos, deMas: deMas.map((p) => p.uid) }, marco };
  };
  return { referencia, comparar };
}

/** «al bloque», «a la biela». */
export const aLa = (conSuArticulo: string): string => (conSuArticulo.startsWith('el ') ? `al ${conSuArticulo.slice(3)}` : `a ${conSuArticulo}`);

