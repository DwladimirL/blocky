// Contrato del nodo `seleccion-taller` (D-81) y del estado del gizmo (`gizmo-transformacion`, D-82): qué está elegido en el taller, qué se le puede hacer
// y cómo hablan el editor (que transforma) y la escena (que dibuja las asas) sin tocarse. F9, BL-T9-CONTRATOS; diseño en `Seleccion.md`, `Gizmo.md` y
// `Herramientas.md` (BL-P7). Solo tipos y funciones puras: la selección es de la sesión de edición, no va al plano (D-11) y `VERSION_GRAFO` no sube.
import type { DefinicionPieza } from './catalogo';
import type { Uid, Vec3 } from './comunes';
import type { BotonEntrada } from './entrada';
import type { GrafoVehiculo, PiezaColocada } from './vehiculo';
import { CELDA_M, MAX_PUNTOS_CONTROL } from './vehiculo';

// — La selección —

/**
 * Lo elegido en el taller: un solo valor que leen la barra contextual, el gizmo y las hojas de herramienta. Lo escribe solo el editor.
 * Las uniones y los cables no se eligen: se llega a ellos desde la pieza (Conectar), como hoy.
 */
export type Seleccion =
  /** Nada elegido (S1): sin barra ni gizmo. */
  | { tipo: 'nada' }
  /** Una pieza (S2), por su uid. */
  | { tipo: 'pieza'; pieza: Uid }
  /**
   * Un punto de la escultura de una pieza (S3), con Modelar · Puntos abierto. `punto` es el id que usa `src/editor/esculpir.ts`: `v0`…`v7` las esquinas de la caja,
   * `p1`, `p2`… los sumados. Una pieza sin esculpir también tiene sus ocho esquinas.
   */
  | { tipo: 'punto'; pieza: Uid; punto: string }
  /**
   * Lo unido (S4, «Elegir lo unido»): la pieza tocada (`ancla`) y todas las que cuelgan de ella por uniones, en cadena, con sus grupos soldados (`loUnido`).
   * `piezas` incluye el ancla y tiene dos o más.
   */
  | { tipo: 'grupo'; ancla: Uid; piezas: Uid[] }
  /** Varias elegidas a mano (S5) con «Elegir más» o Mayús + clic, dos o más, en el orden en que se eligieron (la primera es la base de Unir). */
  | { tipo: 'varias'; piezas: Uid[] };

export type TipoSeleccion = Seleccion['tipo'];

export const NADA: Seleccion = Object.freeze({ tipo: 'nada' }) as Seleccion;

/** Las piezas que abarca la selección (la del punto, también), sin repetir. Vacío con «nada». */
export function piezasDe(s: Seleccion): Uid[] {
  switch (s.tipo) {
    case 'nada':
      return [];
    case 'pieza':
    case 'punto':
      return [s.pieza];
    case 'grupo':
    case 'varias':
      return [...new Set(s.piezas)];
  }
}

const ESQUINA = /^v[0-7]$/;

/** ¿Existe el punto `punto` en la pieza? Las ocho esquinas existen siempre en una pieza sin esculpir; con escultura, solo los de su lista. */
export function existePunto(p: PiezaColocada, punto: string): boolean {
  if (p.esculpido) return p.esculpido.puntos.some((x) => x.id === punto);
  return ESQUINA.test(punto);
}

/**
 * La selección que sigue valiendo con este grafo (tras deshacer, quitar o cargar): nunca apunta a una pieza que no existe.
 * Pieza que no está → «nada». Punto que no está, en una pieza que sí → la pieza (sube un nivel). Grupo o varias: quedan las piezas que existen;
 * con una sola, esa pieza; sin ninguna, «nada». Un grupo que perdió su ancla toma como ancla la primera que queda. Si nada cambió devuelve el mismo objeto.
 */
export function seleccionValida(s: Seleccion, grafo: GrafoVehiculo): Seleccion {
  const piezas = new Map(grafo.piezas.map((p) => [p.uid, p]));
  switch (s.tipo) {
    case 'nada':
      return s;
    case 'pieza':
      return piezas.has(s.pieza) ? s : NADA;
    case 'punto': {
      const p = piezas.get(s.pieza);
      if (!p) return NADA;
      return existePunto(p, s.punto) ? s : { tipo: 'pieza', pieza: s.pieza };
    }
    case 'grupo':
    case 'varias': {
      const quedan = [...new Set(s.piezas)].filter((u) => piezas.has(u));
      if (quedan.length === 0) return NADA;
      if (quedan.length === 1) return { tipo: 'pieza', pieza: quedan[0]! };
      if (s.tipo === 'varias') return quedan.length === s.piezas.length ? s : { tipo: 'varias', piezas: quedan };
      const ancla = piezas.has(s.ancla) ? s.ancla : quedan[0]!;
      return quedan.length === s.piezas.length && ancla === s.ancla ? s : { tipo: 'grupo', ancla, piezas: quedan };
    }
  }
}

const esTexto = (x: unknown): x is string => typeof x === 'string' && x.length > 0;
const esListaUids = (x: unknown, min: number): x is Uid[] => Array.isArray(x) && x.length >= min && x.every(esTexto) && new Set(x).size === x.length;

/** ¿Tiene `x` la forma de una `Seleccion`? Valida la forma, no que las piezas existan (eso es `seleccionValida`). */
export function seleccionBienFormada(x: unknown): x is Seleccion {
  if (!x || typeof x !== 'object') return false;
  const s = x as Record<string, unknown>;
  switch (s.tipo) {
    case 'nada':
      return true;
    case 'pieza':
      return esTexto(s.pieza);
    case 'punto':
      return esTexto(s.pieza) && esTexto(s.punto);
    case 'grupo':
      return esTexto(s.ancla) && esListaUids(s.piezas, 2) && (s.piezas as Uid[]).includes(s.ancla as string);
    case 'varias':
      return esListaUids(s.piezas, 2);
    default:
      return false;
  }
}

/**
 * Lo unido a la pieza `uid`: ella y las que cuelgan por cualquier unión, en cadena, más los grupos soldados de todas (es lo que hoy da
 * `conectadas` en `src/editor/grupo.ts`). La primera es `uid`. Vacío si la pieza no existe.
 */
export function loUnido(grafo: GrafoVehiculo, uid: Uid): Uid[] {
  if (!grafo.piezas.some((p) => p.uid === uid)) return [];
  const visto = new Set<Uid>([uid]);
  const cola = [uid];
  const soldadura = new Map(grafo.piezas.map((p) => [p.uid, p.soldadura]));
  while (cola.length) {
    const x = cola.pop()!;
    const vecinos: Uid[] = [];
    for (const u of grafo.uniones) {
      if (u.a.pieza === x) vecinos.push(u.b.pieza);
      else if (u.b.pieza === x) vecinos.push(u.a.pieza);
    }
    const s = soldadura.get(x);
    if (s) for (const p of grafo.piezas) if (p.soldadura === s) vecinos.push(p.uid);
    for (const o of vecinos) if (!visto.has(o) && soldadura.has(o)) (visto.add(o), cola.push(o));
  }
  return [...visto];
}

/** La selección «lo unido» a partir de una pieza: un grupo si hay algo unido, la pieza sola si no, «nada» si no existe. */
export function seleccionLoUnido(grafo: GrafoVehiculo, uid: Uid): Seleccion {
  const piezas = loUnido(grafo, uid);
  if (piezas.length === 0) return NADA;
  if (piezas.length === 1) return { tipo: 'pieza', pieza: uid };
  return { tipo: 'grupo', ancla: uid, piezas };
}

/**
 * Sumar o quitar una pieza con «Elegir más» o Mayús + clic (S5, S6): nada → la pieza; la misma pieza → nada; otra → varias (la primera sigue primera);
 * en varias, la que ya estaba sale. Un punto o un grupo pasan a varias con sus piezas. Pura: el editor la llama con la pieza tocada.
 */
export function alternarEnSeleccion(s: Seleccion, uid: Uid): Seleccion {
  const actuales = s.tipo === 'grupo' ? s.piezas : piezasDe(s);
  const piezas = actuales.includes(uid) ? actuales.filter((u) => u !== uid) : [...actuales, uid];
  if (piezas.length === 0) return NADA;
  if (piezas.length === 1) return { tipo: 'pieza', pieza: piezas[0]! };
  return { tipo: 'varias', piezas };
}

// — Herramientas —

/**
 * Las tres herramientas del taller unificado (`Herramientas.md`): se abren desde la barra contextual con algo elegido, nunca desde la paleta.
 * Mover no es herramienta: lo hace el gizmo, que aparece al elegir (BL-P7). Quitar y Duplicar son acciones. Boceto es una pieza del catálogo.
 */
export type HerramientaTaller = 'modelar' | 'conectar' | 'ajustar';
export const HERRAMIENTAS_TALLER = ['modelar', 'conectar', 'ajustar'] as const satisfies readonly HerramientaTaller[];

export type PestanaModelar = 'forma' | 'puntos' | 'huecos';
export type PestanaConectar = 'unir' | 'soldar' | 'cable';
export type PestanaHerramienta = PestanaModelar | PestanaConectar;

/** Las pestañas de cada herramienta, en su orden. Ajustar no tiene pestañas (`PanelAjustar.md` v2). */
export const PESTANAS_HERRAMIENTA = {
  modelar: ['forma', 'puntos', 'huecos'],
  conectar: ['unir', 'soldar', 'cable'],
  ajustar: [],
} as const satisfies Record<HerramientaTaller, readonly PestanaHerramienta[]>;

/** Busca la definición de un tipo de pieza: la función del editor (`BuscarDef`) o el catálogo entero. */
export type FuenteCatalogo = ((tipo: string) => DefinicionPieza | undefined) | { piezas: readonly DefinicionPieza[] };

function buscador(c: FuenteCatalogo): (tipo: string) => DefinicionPieza | undefined {
  if (typeof c === 'function') return c;
  const m = new Map(c.piezas.map((d) => [d.id, d]));
  return (t) => m.get(t);
}

/** ¿Cambia su forma con medidas (Forma, y los cubos del gizmo)? Dato del catálogo: la masa paramétrica, con sus rangos de escala (`piezas-parametricas`, D-19). */
export function esEstirable(d: DefinicionPieza | undefined): boolean {
  return !!d && d.categoria === 'estructura' && d.masa.modo === 'parametrica';
}

/** ¿Se esculpe (Puntos y Huecos)? Las paramétricas de caja, como hoy (`motivoNoEsculpible` en `src/editor/esculpir.ts`). */
export function esEsculpible(d: DefinicionPieza | undefined): boolean {
  return esEstirable(d) && d!.collider.tipo === 'caja';
}

/**
 * ¿Tiene un material que elegir? Dos o más en `materialesPermitidos` (todas las piezas tienen uno por defecto; elegir pide otro). Material pasa de Ajustar a
 * Modelar · Forma (BL-P7).
 */
export function tieneMaterial(d: DefinicionPieza | undefined): boolean {
  return !!d && (d.materialesPermitidos?.length ?? 0) > 1;
}

/**
 * ¿Tiene algo que ajustar en Ajustar? Motor de cilindros, actuador, rueda con medida, cilindro de combustión o escape (lo de `tipoDeAjuste` en `src/editor/motor.ts`
 * menos el material, que pasa a Modelar). La batería no: hoy no tiene nada que ajustar (`PanelAjustar.md` v2 la nombra; diferencia anotada en la entrega).
 */
export function tieneAjuste(d: DefinicionPieza | undefined): boolean {
  if (!d) return false;
  if (d.categoria === 'motor-cilindros' || d.actuador || d.cilindro) return true;
  if ((d.categoria === 'rueda' || d.categoria === 'rueda-tren') && d.rangosRueda) return true;
  return d.acople?.clase === 'engranaje' && !!d.acople.escape;
}

/** ¿Va con un cable? Una fuente (batería o generador) o un consumidor de energía. */
export function usaCable(d: DefinicionPieza | undefined): boolean {
  return !!d && (d.energia.produccionW > 0 || d.energia.consumoW > 0 || d.energia.capacidadWh > 0);
}

/** Las pestañas de Modelar que aplican a una pieza: Forma si se estira o tiene material; Puntos y Huecos si se esculpe. Vacío: Modelar no aparece. */
export function pestanasModelar(d: DefinicionPieza | undefined): PestanaModelar[] {
  const r: PestanaModelar[] = [];
  if (esEstirable(d) || tieneMaterial(d)) r.push('forma');
  if (esEsculpible(d)) r.push('puntos', 'huecos');
  return r;
}

/** Las pestañas de Conectar que aplican a las piezas: Unir siempre; Soldar si todas son de estructura; Cable si alguna va con cable. */
export function pestanasConectar(defs: readonly (DefinicionPieza | undefined)[]): PestanaConectar[] {
  if (defs.length === 0 || defs.some((d) => !d)) return [];
  const r: PestanaConectar[] = ['unir'];
  if (defs.every((d) => d!.categoria === 'estructura')) r.push('soldar');
  if (defs.some(usaCable)) r.push('cable');
  return r;
}

// — Acciones de la barra contextual —

/** Las acciones de la barra contextual y del menú «Más» (`Seleccion.md` S2–S8). El id es estable: la barra lo pone en `data-accion` y el editor lo aplica por él. */
export type IdAccionSeleccion =
  | 'ajustar'
  | 'modelar'
  | 'conectar'
  | 'unir'
  | 'soldar'
  | 'guardar'
  | 'duplicar'
  | 'quitar'
  | 'elegirMas'
  | 'quitarPunto'
  | 'sumarPunto'
  | 'mas'
  // Menú «Más» (S8)
  | 'copiar'
  | 'pegar'
  | 'elegirLoUnido'
  | 'encuadrar'
  | 'anclarBanco'
  // Menú «Más» de lo unido y de varias (`Gizmo.md` G2, BL-T10-PASOS): filas de pasos, no botones sueltos
  | 'tamano'
  | 'pasoGiro'
  | 'pasoMover';

/** Una acción que admite lo elegido. Una acción que aplica pero no se puede hacer ahora sale apagada con su motivo, no desaparece. */
export interface AccionSeleccion {
  id: IdAccionSeleccion;
  /** El nombre corto del botón, en español. */
  etiqueta: string;
  /** La herramienta que abre (con su hoja), o null si es una acción que se hace al tocarla. */
  herramienta: HerramientaTaller | null;
  disponible: boolean;
  /** Por qué no está disponible, en una frase. Solo con `disponible: false`. */
  motivo?: string;
  /** Dónde va: en la barra o dentro del menú «Más». */
  lugar: 'barra' | 'mas';
  /** El botón de entrada que hace lo mismo con teclado, si hay (para la pista del botón y para que el editor no duplique el camino). */
  boton?: BotonEntrada;
  /** Para un botón que alterna (Elegir más) o una herramienta abierta: true si está activo ahora (`aria-pressed`). */
  activa?: boolean;
}

/** Lo que `accionesPara` no puede saber del grafo: lo pone el editor. Todo es opcional. */
export interface ContextoAcciones {
  /**
   * ¿Se tocan estas dos piezas? Por defecto: una unión fija directa entre las dos o el mismo grupo soldado (en Blocky, dos piezas que se tocan quedan unidas
   * con una unión fija al colocarlas). El editor puede pasar la prueba de caras (`unionesPorContacto` de `src/editor/grupo.ts`).
   */
  seTocan?: (a: Uid, b: Uid) => boolean;
  /** Hay una pieza copiada para pegar. Sin el dato, Pegar sale apagado. */
  hayCopia?: boolean;
  /** La herramienta abierta ahora, para marcar su botón activo (S7). */
  herramientaAbierta?: HerramientaTaller | null;
  /** «Elegir más» está encendido (S6). */
  eligiendoMas?: boolean;
}

const MOTIVO_FALTANTE = 'Su tipo ya no está en el catálogo: solo se puede quitar.';

function seTocanPorDefecto(grafo: GrafoVehiculo): (a: Uid, b: Uid) => boolean {
  const soldadura = new Map(grafo.piezas.map((p) => [p.uid, p.soldadura]));
  return (a, b) => {
    const sa = soldadura.get(a);
    if (sa && sa === soldadura.get(b)) return true;
    return grafo.uniones.some((u) => u.tipo === 'fija' && ((u.a.pieza === a && u.b.pieza === b) || (u.a.pieza === b && u.b.pieza === a)));
  };
}

/**
 * ¿Se pueden soldar estas piezas? Mismas reglas y mismos motivos que `evaluarSoldadura` de `src/vehiculo/soldadura.ts` (dos o más con sus grupos soldados,
 * todas de estructura, unidas entre sí solo con uniones fijas), más «ya están soldadas» si todas son ya un solo grupo. null si se puede.
 */
export function motivoNoSoldar(grafo: GrafoVehiculo, buscar: (tipo: string) => DefinicionPieza | undefined, uids: readonly Uid[]): string | null {
  const porUid = new Map(grafo.piezas.map((p) => [p.uid, p]));
  const set = new Set(uids.filter((u) => porUid.has(u)));
  for (const u of [...set]) {
    const s = porUid.get(u)!.soldadura;
    if (s) for (const p of grafo.piezas) if (p.soldadura === s) set.add(p.uid);
  }
  const piezas = [...set];
  if (piezas.length < 2) return 'elige dos o más piezas de estructura';
  for (const uid of piezas) {
    const d = buscar(porUid.get(uid)!.tipo);
    if (!d || d.categoria !== 'estructura') return `${d?.nombre ?? 'esa pieza'} no es de estructura: solo se sueldan bloques de estructura`;
  }
  const internas = grafo.uniones.filter((u) => set.has(u.a.pieza) && set.has(u.b.pieza));
  if (internas.some((u) => u.tipo !== 'fija')) return 'una bisagra, corredera o rótula no se puede soldar: perdería su movimiento';
  const vecinos = new Map<Uid, Uid[]>(piezas.map((u) => [u, []]));
  for (const u of internas) (vecinos.get(u.a.pieza)!.push(u.b.pieza), vecinos.get(u.b.pieza)!.push(u.a.pieza));
  const vistos = new Set<Uid>([piezas[0]!]);
  const cola = [piezas[0]!];
  while (cola.length) for (const y of vecinos.get(cola.pop()!) ?? []) if (!vistos.has(y)) (vistos.add(y), cola.push(y));
  if (vistos.size !== piezas.length) return 'las piezas elegidas no están todas unidas con unión fija';
  const s0 = porUid.get(piezas[0]!)!.soldadura;
  if (s0 && piezas.every((u) => porUid.get(u)!.soldadura === s0)) return 'ya están soldadas: para separarlas, Conectar · Soldar · Separar';
  return null;
}

const accion = (
  id: IdAccionSeleccion,
  etiqueta: string,
  lugar: 'barra' | 'mas',
  motivo: string | null,
  extra: Partial<Pick<AccionSeleccion, 'herramienta' | 'boton' | 'activa'>> = {},
): AccionSeleccion => ({
  id,
  etiqueta,
  herramienta: extra.herramienta ?? null,
  disponible: motivo === null,
  ...(motivo === null ? {} : { motivo }),
  lugar,
  ...(extra.boton ? { boton: extra.boton } : {}),
  ...(extra.activa !== undefined ? { activa: extra.activa } : {}),
});

const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/**
 * Las acciones de la barra contextual (y de su menú «Más») para lo elegido, en el orden de `Seleccion.md`. Pura.
 * - nada: ninguna (sin barra).
 * - pieza: [Ajustar] · [Modelar] · Conectar · Duplicar · Quitar · Elegir más · Más. Ajustar solo si la pieza tiene algo que ajustar, Modelar solo si tiene
 *   forma, escultura o material (una herramienta que no aplica al tipo de pieza no sale; una que aplica pero no se puede ahora sale apagada).
 * - punto: Quitar punto · Sumar punto · Más.
 * - grupo (lo unido): Soldar · Guardar · Duplicar · Quitar · Elegir más · Más.
 * - varias: con exactamente 2 que no se tocan, Unir; con 2 que se tocan, Soldar; con 3 o más, Unir apagado y Soldar. Después Guardar · Duplicar · Quitar · Elegir más · Más.
 * Menú «Más»: Copiar · Pegar · Elegir lo unido · Encuadrar · Guardar como ensamble · Anclar al banco (el punto, solo Encuadrar). Lo unido y varias suman
 *   las filas de pasos Tamaño · Giro de a · Mover de a (`Gizmo.md` G2); Tamaño sale apagado si hay una pieza faltante. Una pieza y un punto no las tienen:
 *   sus pasos son fijos (`PASO_GIZMO_M`, `PASO_GIRO_GRADOS`, `PASO_PUNTO_*`).
 * Una selección que ya no vale se trata como `seleccionValida` la deja.
 */
export function accionesPara(seleccionDada: Seleccion, grafo: GrafoVehiculo, catalogo: FuenteCatalogo, contexto: ContextoAcciones = {}): AccionSeleccion[] {
  const s = seleccionValida(seleccionDada, grafo);
  if (s.tipo === 'nada') return [];
  const buscar = buscador(catalogo);
  const porUid = new Map(grafo.piezas.map((p) => [p.uid, p]));
  const defDe = (u: Uid) => buscar(porUid.get(u)!.tipo);
  const abierta = contexto.herramientaAbierta ?? null;
  const mas = accion('mas', 'Más', 'barra', null);
  const encuadrar = accion('encuadrar', 'Encuadrar', 'mas', null, { boton: 'enfocar' });

  if (s.tipo === 'punto') {
    const esquina = ESQUINA.test(s.punto);
    const puntos = porUid.get(s.pieza)!.esculpido?.puntos.length ?? 8;
    const lleno = puntos >= MAX_PUNTOS_CONTROL ? `Ya tiene ${MAX_PUNTOS_CONTROL} puntos de control, el máximo.` : null;
    return [
      accion('quitarPunto', 'Quitar punto', 'barra', esquina ? 'Las ocho esquinas no se quitan: muévelas con el gizmo.' : null, { boton: 'quitar' }),
      accion('sumarPunto', 'Sumar punto', 'barra', lleno),
      mas,
      encuadrar,
    ];
  }

  const uids = piezasDe(s);
  const defs = uids.map(defDe);
  const faltante = defs.some((d) => !d);
  const motivoFaltante = faltante ? (uids.length === 1 ? MOTIVO_FALTANTE : 'Hay una pieza cuyo tipo ya no está en el catálogo: quítala o elige sin ella.') : null;
  const duplicar = accion('duplicar', 'Duplicar', 'barra', motivoFaltante, { boton: 'duplicar' });
  const quitar = accion('quitar', 'Quitar', 'barra', null, { boton: 'quitar' });
  const elegirMas = accion('elegirMas', 'Elegir más', 'barra', null, { activa: !!contexto.eligiendoMas });
  const pegar = accion('pegar', 'Pegar', 'mas', contexto.hayCopia ? null : 'No hay nada copiado: usa Copiar primero.', { boton: 'pegar' });
  const unidoA = loUnido(grafo, s.tipo === 'grupo' ? s.ancla : uids[0]!);
  const sinNadaMas = unidoA.every((u) => uids.includes(u));
  const elegirLoUnido = accion('elegirLoUnido', 'Elegir lo unido', 'mas', s.tipo === 'grupo' ? 'Ya está elegido todo lo unido.' : sinNadaMas ? 'No hay nada más unido a lo elegido.' : null);
  const guardarMotivo = motivoFaltante;

  if (s.tipo === 'pieza') {
    const d = defs[0];
    const r: AccionSeleccion[] = [];
    if (tieneAjuste(d)) r.push(accion('ajustar', 'Ajustar', 'barra', null, { herramienta: 'ajustar', activa: abierta === 'ajustar' }));
    if (pestanasModelar(d).length > 0) r.push(accion('modelar', 'Modelar', 'barra', null, { herramienta: 'modelar', activa: abierta === 'modelar' }));
    r.push(accion('conectar', 'Conectar', 'barra', motivoFaltante, { herramienta: 'conectar', activa: abierta === 'conectar' }));
    r.push(duplicar, quitar, elegirMas, mas);
    r.push(
      accion('copiar', 'Copiar', 'mas', motivoFaltante, { boton: 'copiar' }),
      pegar,
      elegirLoUnido,
      encuadrar,
      accion('guardar', 'Guardar como ensamble', 'mas', guardarMotivo),
      accion('anclarBanco', grafo.anclaBanco === s.pieza ? 'Soltar del banco' : 'Anclar al banco', 'mas', null),
    );
    return r;
  }

  // grupo y varias
  const tocan = contexto.seTocan ?? seTocanPorDefecto(grafo);
  const r: AccionSeleccion[] = [];
  const soldar = (lugar: 'barra' | 'mas') => {
    const m = motivoFaltante ?? motivoNoSoldar(grafo, buscar, uids);
    return accion('soldar', 'Soldar', lugar, m === null ? null : capital(m) + '.');
  };
  if (s.tipo === 'grupo') {
    r.push(soldar('barra'));
  } else if (uids.length === 2) {
    if (tocan(uids[0]!, uids[1]!)) r.push(soldar('barra'));
    else r.push(accion('unir', 'Unir', 'barra', motivoFaltante, { herramienta: 'conectar' }));
  } else {
    r.push(accion('unir', 'Unir', 'barra', `Unir junta exactamente 2 piezas: tienes ${uids.length}.`, { herramienta: 'conectar' }));
    r.push(soldar('barra'));
  }
  r.push(accion('guardar', 'Guardar', 'barra', guardarMotivo), duplicar, quitar, elegirMas, mas);
  r.push(
    accion('copiar', 'Copiar', 'mas', 'Copiar lleva una sola pieza: usa Duplicar o Guardar.', { boton: 'copiar' }),
    pegar,
    elegirLoUnido,
    encuadrar,
    accion('anclarBanco', 'Anclar al banco', 'mas', 'Se ancla una sola pieza: elige solo la que va fija a la mesa.'),
    // Las tres filas de pasos de `Gizmo.md` G2: la barra las dibuja como fila de botones (y campo, en mover), no como una fila de menú.
    accion('tamano', 'Tamaño', 'mas', motivoFaltante),
    accion('pasoGiro', 'Giro de a', 'mas', null),
    accion('pasoMover', 'Mover de a', 'mas', null),
  );
  return r;
}

/** La línea de la placa de lo elegido (`.bl-ctx-nom`), sin el ✕: «Bloque», «Punto v3 · Bloque», «Lo unido · 3 piezas», «2 piezas · no se tocan». La masa la suma quien tiene los stats. */
export function nombreDeSeleccion(s: Seleccion, grafo: GrafoVehiculo, catalogo: FuenteCatalogo, contexto: Pick<ContextoAcciones, 'seTocan'> = {}): string {
  const v = seleccionValida(s, grafo);
  const buscar = buscador(catalogo);
  const nombre = (u: Uid) => {
    const p = grafo.piezas.find((x) => x.uid === u)!;
    return p.nombre ?? buscar(p.tipo)?.nombre ?? 'Pieza faltante';
  };
  switch (v.tipo) {
    case 'nada':
      return '';
    case 'pieza':
      return nombre(v.pieza);
    case 'punto':
      return `Punto ${v.punto} · ${nombre(v.pieza)}`;
    case 'grupo':
      return `Lo unido · ${v.piezas.length} piezas`;
    case 'varias': {
      if (v.piezas.length !== 2) return `${v.piezas.length} piezas`;
      const t = (contexto.seTocan ?? seTocanPorDefecto(grafo))(v.piezas[0]!, v.piezas[1]!);
      return `2 piezas · ${t ? 'se tocan' : 'no se tocan'}`;
    }
  }
}

// — El gizmo —

/** Lo que hace un asa: mover a lo largo de un eje, girar alrededor de él, estirar por una cara, o arrastrar sobre el suelo (X y Z a la vez). */
export type ModoGizmo = 'mover' | 'girar' | 'estirar';
export type EjeGizmo = 'x' | 'y' | 'z';

/** Las asas del gizmo (`Gizmo.md` § Forma). Flecha: lado + del eje; cubo: lado −; anillo: giro; disco: el centro. */
export type IdAsa = 'flechaX' | 'flechaY' | 'flechaZ' | 'cuboX' | 'cuboY' | 'cuboZ' | 'anilloX' | 'anilloY' | 'anilloZ' | 'disco';

export interface AsaGizmo {
  id: IdAsa;
  modo: ModoGizmo;
  /** null en el disco, que mueve en X y Z a la vez sobre el suelo. */
  eje: EjeGizmo | null;
  /** Lado del eje donde está el asa: +1 la flecha y el anillo, −1 el cubo (estira la cara −, la + queda quieta), +1 el disco. */
  signo: 1 | -1;
  /** El texto de `data-k` (`Gizmo.md` § Clase → componente): «+Z», «−Z», «⟲Y», «centro». */
  clave: string;
  /** La etiqueta accesible (`aria-label`), en español. */
  etiqueta: string;
}

const NOMBRE_EJE: Record<EjeGizmo, string> = { x: 'X', y: 'Y', z: 'Z' };
const asa = (id: IdAsa, modo: ModoGizmo, eje: EjeGizmo | null, signo: 1 | -1): AsaGizmo => {
  const E = eje ? NOMBRE_EJE[eje] : '';
  const clave = modo === 'girar' ? `⟲${E}` : eje === null ? 'centro' : `${signo > 0 ? '+' : '−'}${E}`;
  const etiqueta = eje === null ? 'Mover sobre el suelo' : modo === 'mover' ? `Mover en ${E}` : modo === 'girar' ? `Girar alrededor de ${E}` : `Estirar en ${E}`;
  return { id, modo, eje, signo, clave, etiqueta };
};

/** Todas las asas, en el orden en que Tab las recorre: flechas, cubos, anillos y el disco. */
export const ASAS_GIZMO: readonly AsaGizmo[] = [
  asa('flechaX', 'mover', 'x', 1),
  asa('flechaY', 'mover', 'y', 1),
  asa('flechaZ', 'mover', 'z', 1),
  asa('cuboX', 'estirar', 'x', -1),
  asa('cuboY', 'estirar', 'y', -1),
  asa('cuboZ', 'estirar', 'z', -1),
  asa('anilloX', 'girar', 'x', 1),
  asa('anilloY', 'girar', 'y', 1),
  asa('anilloZ', 'girar', 'z', 1),
  asa('disco', 'mover', null, 1),
];

export function asaPorId(id: IdAsa): AsaGizmo {
  return ASAS_GIZMO.find((a) => a.id === id)!;
}

/** Qué transforma el gizmo (`data-modo` de `.bl-gizmo`): G1 pieza, G2 grupo (lo unido o varias), G3 colocar una pieza nueva, G4 un punto. */
export type ObjetivoGizmo = 'pieza' | 'grupo' | 'colocar' | 'punto';

/** Paso de mover una pieza, un grupo y estirar con el gizmo y con las flechas, en m: la celda de la grilla (`CELDA_M`, D-49). */
export const PASO_GIZMO_M = CELDA_M;
/** Paso de girar al colocar y una pieza, en grados (D-49). */
export const PASO_GIRO_GRADOS = 15;
/** Giro de un grupo: libre de 1 a 90°, por defecto 15° (D-49, `PASOS_GIRO_GRUPO`). */
export const GIRO_GRUPO_MIN_GRADOS = 1;
export const GIRO_GRUPO_MAX_GRADOS = 90;
/** Los pasos de giro de lo unido y de varias que ofrece «Más» (D-49), en grados. El jugador elige uno; el valor queda en la sesión del taller. */
export const PASOS_GIRO_GRUPO = [1, 5, 15, 45, 90] as const;
/** «Tamaño ×½ … ×2» de lo unido y de varias (`Gizmo.md` G2): un grupo no se estira por una cara, se escala entero alrededor de su centro. */
export const FACTORES_ESCALA = [0.5, 0.9, 1.1, 2] as const;
/**
 * BL-T10-PASOS · Cuánto se mueve lo unido o varias con las flechas del teclado y con cada paso del asa del gizmo, en m. Botones de «Más» · Mover de a;
 * además un valor libre entre `PASO_MOVER_GRUPO_MIN_M` y `PASO_MOVER_GRUPO_MAX_M`. Vive en la sesión del taller, no en el plano (D-11).
 */
export const PASOS_MOVER_GRUPO_M = [0.1, 0.25, 0.5, 1] as const;
export const PASO_MOVER_GRUPO_MIN_M = 0.01;
export const PASO_MOVER_GRUPO_MAX_M = 10;
/** El paso de mover lo unido sin elegir otro: una celda de la grilla (`CELDA_M`, 0,5 m). */
export const PASO_MOVER_GRUPO_POR_DEFECTO_M = CELDA_M;

/**
 * El paso de mover lo unido que pide el jugador, acotado a 0,01–10 m y redondeado a 0,01 m. Acepta un número o un texto con coma o punto («0,25»).
 * Por debajo del mínimo (0, negativo, 0,004) da el mínimo; por encima, el máximo. null si no es un número (campo vacío, letras): no cambia nada. Pura.
 */
export function acotarPasoMoverM(pedido: number | string): number | null {
  const n = typeof pedido === 'number' ? pedido : pedido.trim() === '' ? NaN : Number(pedido.trim().replace(',', '.'));
  if (!Number.isFinite(n)) return null;
  const acotado = Math.min(PASO_MOVER_GRUPO_MAX_M, Math.max(PASO_MOVER_GRUPO_MIN_M, n));
  return Math.round(acotado * 100) / 100;
}
/** Paso de mover un punto: Grilla 0,125 m o Libre 0,01 m, el que diga la hoja de Modelar · Puntos (`src/editor/esculpir.ts`). */
export const PASO_PUNTO_GRILLA_M = 0.125;
export const PASO_PUNTO_LIBRE_M = 0.01;
/** El gizmo se achica hasta este radio, en px, si la zona libre no alcanza; los radios normales son los tokens `--gizmo-r` y `--gizmo-r-tactil`. */
export const RADIO_GIZMO_MIN_PX = 80;
/** Un toque corto elige (o suelta, en el suelo): menos de 8 px de recorrido y menos de 300 ms (`Gizmo.md`, TODO(spec) del diseño: sin medir en el iPad). */
export const TOQUE_CORTO_PX = 8;
export const TOQUE_CORTO_MS = 300;

/** Las asas que se ven para lo elegido (`Gizmo.md` G1–G4), y por qué no hay cubos si no los hay. null con «nada»: sin selección no hay gizmo. */
export interface AsasVisibles {
  objetivo: ObjetivoGizmo;
  asas: IdAsa[];
  /** Por qué no se puede estirar (sin cubos), si es una pieza sola. */
  motivoSinEstirar?: string;
}

/**
 * Las asas del gizmo para lo elegido. Una pieza: flechas, anillos y disco, y los cubos solo si se estira (`esEstirable`, dato del catálogo) y no está soldada.
 * Lo unido y varias: sin cubos (estirar un grupo es «Tamaño ×½ … ×2»). Colocar: solo los anillos. Un punto: flechas y disco.
 */
export function asasDelGizmo(seleccionDada: Seleccion, grafo: GrafoVehiculo, catalogo: FuenteCatalogo, colocando = false): AsasVisibles | null {
  const de = (ids: IdAsa[]) => ids;
  const FLECHAS: IdAsa[] = ['flechaX', 'flechaY', 'flechaZ'];
  const CUBOS: IdAsa[] = ['cuboX', 'cuboY', 'cuboZ'];
  const ANILLOS: IdAsa[] = ['anilloX', 'anilloY', 'anilloZ'];
  if (colocando) return { objetivo: 'colocar', asas: de(ANILLOS) };
  const s = seleccionValida(seleccionDada, grafo);
  switch (s.tipo) {
    case 'nada':
      return null;
    case 'punto':
      return { objetivo: 'punto', asas: [...FLECHAS, 'disco'] };
    case 'grupo':
    case 'varias':
      return { objetivo: 'grupo', asas: [...FLECHAS, ...ANILLOS, 'disco'] };
    case 'pieza': {
      const p = grafo.piezas.find((x) => x.uid === s.pieza)!;
      const d = buscador(catalogo)(p.tipo);
      const motivo = !d
        ? MOTIVO_FALTANTE
        : !esEstirable(d)
          ? `${d.nombre} no se estira: solo las piezas de estructura con forma ajustable.`
          : p.soldadura
            ? 'Está soldada: sepárala para cambiar su tamaño.'
            : null;
      return motivo === null
        ? { objetivo: 'pieza', asas: [...FLECHAS, ...CUBOS, ...ANILLOS, 'disco'] }
        : { objetivo: 'pieza', asas: [...FLECHAS, ...ANILLOS, 'disco'], motivoSinEstirar: motivo };
    }
  }
}

/**
 * El estado del gizmo que el editor (B1) escribe y la escena (B2) dibuja: así hablan sin tocarse. El editor lo recalcula al elegir, al arrastrar y al soltar;
 * la escena lo lee cada cuadro y devuelve qué asa hay bajo el puntero con `IdAsa`. Sin selección no hay estado (null).
 */
export interface EstadoGizmo {
  objetivo: ObjetivoGizmo;
  /** Las asas visibles (`asasDelGizmo`). */
  asas: IdAsa[];
  /** El asa que se arrastra (o que mueve el teclado en este cuadro); null en reposo. Mientras hay una activa, las demás se ven al 30 % y no se tocan. */
  activa: IdAsa | null;
  /** El modo del asa activa; null en reposo. */
  modo: ModoGizmo | null;
  /** El asa con el foco del teclado (Tab), con su anillo de foco; null si no hay foco. */
  foco: IdAsa | null;
  /** Dónde se dibuja: el centro de lo elegido (pieza, punto, centro de la caja del grupo), en m en el marco del vehículo; y los ejes del gizmo, en grados de Euler XYZ (hoy [0, 0, 0]: ejes del vehículo). */
  pivote: { posicion: Vec3; orientacionGrados: Vec3 };
  /** Paso de mover y estirar, en m: `PASO_GIZMO_M` en pieza y colocar, el elegido en «Más» · Mover de a (0,01–10 m, por defecto 0,5; `acotarPasoMoverM`) en grupo, `PASO_PUNTO_*` en punto. */
  pasoM: number;
  /** Paso de girar, en grados: `PASO_GIRO_GRADOS` en pieza y colocar, 1–90 en grupo. */
  pasoGrados: number;
  /**
   * El arrastre en curso, ya en pasos: cuánto se movió (m), giró (grados) o estiró (m) desde que empezó; si lo elegido choca (E6) y por qué.
   * Al soltar, el editor aplica (un paso de deshacer) o, si choca, vuelve todo a donde estaba. null sin arrastre.
   */
  arrastre: { cantidad: number; choca: boolean; motivo?: string } | null;
  /** El texto de la placa de lectura (`.bl-gizmo__lectura`) con su unidad, por ejemplo «Adelante (Z) +0,5 m · 1 celda»; null si no hay placa. */
  lectura: string | null;
}

/** El estado en reposo para lo elegido, con el pivote que da el editor. null con «nada». */
export function gizmoEnReposo(
  seleccion: Seleccion,
  grafo: GrafoVehiculo,
  catalogo: FuenteCatalogo,
  pivote: EstadoGizmo['pivote'],
  op: { colocando?: boolean; pasoGrupoM?: number; pasoGiroGrupoGrados?: number; pasoPuntoM?: number } = {},
): EstadoGizmo | null {
  const v = asasDelGizmo(seleccion, grafo, catalogo, op.colocando);
  if (!v) return null;
  const pasoM = v.objetivo === 'grupo' ? (op.pasoGrupoM === undefined ? PASO_MOVER_GRUPO_POR_DEFECTO_M : (acotarPasoMoverM(op.pasoGrupoM) ?? PASO_MOVER_GRUPO_POR_DEFECTO_M)) : v.objetivo === 'punto' ? (op.pasoPuntoM ?? PASO_PUNTO_GRILLA_M) : PASO_GIZMO_M;
  const pasoGrados = v.objetivo === 'grupo' ? Math.min(GIRO_GRUPO_MAX_GRADOS, Math.max(GIRO_GRUPO_MIN_GRADOS, op.pasoGiroGrupoGrados ?? PASO_GIRO_GRADOS)) : PASO_GIRO_GRADOS;
  return { objetivo: v.objetivo, asas: v.asas, activa: null, modo: null, foco: null, pivote, pasoM, pasoGrados, arrastre: null, lectura: null };
}

/** El asa que sigue (o la anterior) al recorrer con Tab (o Mayús + Tab) entre las visibles; desde ninguna, la primera (o la última). */
export function asaVecina(asas: readonly IdAsa[], actual: IdAsa | null, sentido: 1 | -1): IdAsa | null {
  if (asas.length === 0) return null;
  const orden = ASAS_GIZMO.map((a) => a.id).filter((id) => asas.includes(id));
  if (actual === null || !orden.includes(actual)) return sentido > 0 ? orden[0]! : orden[orden.length - 1]!;
  const i = orden.indexOf(actual);
  return orden[(i + sentido + orden.length) % orden.length]!;
}

// — Teclado del gizmo —

/** Un eje del mundo como se ve en la pantalla: su punta proyectada (x a la derecha, y hacia arriba, en px por m) y cuánto se aleja de la cámara (+ = hacia el fondo). */
export interface EjeEnPantalla {
  pantalla: [number, number];
  profundidad: number;
}

/** Qué eje del mundo, y con qué signo, mueven las flechas: el más parecido a «derecha», a «arriba» y el que queda para «lejos». */
export interface EjesDeTeclado {
  derecha: { eje: EjeGizmo; signo: 1 | -1 };
  arriba: { eje: EjeGizmo; signo: 1 | -1 };
  lejos: { eje: EjeGizmo; signo: 1 | -1 };
}

/**
 * Los ejes de las flechas (`Gizmo.md` § Teclado) desde cómo se ven los tres ejes del mundo con la cámara de ahora. Derecha: el eje de mayor |x| en pantalla;
 * arriba: de los otros dos, el de mayor |y|; lejos: el que queda, con el signo de su profundidad (si es 0, +). Pura: la escena da la proyección y el editor mueve.
 */
export function ejesDeTeclado(ejes: Record<EjeGizmo, EjeEnPantalla>): EjesDeTeclado {
  const todos: EjeGizmo[] = ['x', 'y', 'z'];
  const signo = (v: number): 1 | -1 => (v < 0 ? -1 : 1);
  const derecha = todos.reduce((m, e) => (Math.abs(ejes[e].pantalla[0]) > Math.abs(ejes[m].pantalla[0]) ? e : m));
  const resto = todos.filter((e) => e !== derecha);
  const arriba = resto.reduce((m, e) => (Math.abs(ejes[e].pantalla[1]) > Math.abs(ejes[m].pantalla[1]) ? e : m));
  const lejos = resto.find((e) => e !== arriba)!;
  return {
    derecha: { eje: derecha, signo: signo(ejes[derecha].pantalla[0]) },
    arriba: { eje: arriba, signo: signo(ejes[arriba].pantalla[1]) },
    lejos: { eje: lejos, signo: signo(ejes[lejos].profundidad) },
  };
}

/** Los botones de entrada del gizmo y del taller unificado (F9), en el orden de `BOTONES`. */
export const BOTONES_TALLER_F9 = [
  'subirNivel',
  'asaSiguiente',
  'asaAnterior',
  'gizmoDerecha',
  'gizmoIzquierda',
  'gizmoArriba',
  'gizmoAbajo',
  'gizmoLejos',
  'gizmoCerca',
  'gizmoEstirarAncho',
  'gizmoEncogerAncho',
  'gizmoEstirarAlto',
  'gizmoEncogerAlto',
  'gizmoEstirarFondo',
  'gizmoEncogerFondo',
  'rotarInverso',
] as const satisfies readonly BotonEntrada[];

export type BotonTallerF9 = (typeof BOTONES_TALLER_F9)[number];
export type BotonMovimientoGizmo = Exclude<BotonTallerF9, 'subirNivel' | 'asaSiguiente' | 'asaAnterior' | 'rotarInverso'>;

/** Qué hace cada botón de mover o estirar: el modo, la dirección de la pantalla (que `ejesDeTeclado` lleva a un eje del mundo) y el signo; un paso de `pasoM`. */
export const MOVIMIENTO_DE_BOTON: Record<BotonMovimientoGizmo, { modo: 'mover' | 'estirar'; direccion: keyof EjesDeTeclado; signo: 1 | -1 }> = {
  gizmoDerecha: { modo: 'mover', direccion: 'derecha', signo: 1 },
  gizmoIzquierda: { modo: 'mover', direccion: 'derecha', signo: -1 },
  gizmoArriba: { modo: 'mover', direccion: 'arriba', signo: 1 },
  gizmoAbajo: { modo: 'mover', direccion: 'arriba', signo: -1 },
  gizmoLejos: { modo: 'mover', direccion: 'lejos', signo: 1 },
  gizmoCerca: { modo: 'mover', direccion: 'lejos', signo: -1 },
  gizmoEstirarAncho: { modo: 'estirar', direccion: 'derecha', signo: 1 },
  gizmoEncogerAncho: { modo: 'estirar', direccion: 'derecha', signo: -1 },
  gizmoEstirarAlto: { modo: 'estirar', direccion: 'arriba', signo: 1 },
  gizmoEncogerAlto: { modo: 'estirar', direccion: 'arriba', signo: -1 },
  gizmoEstirarFondo: { modo: 'estirar', direccion: 'lejos', signo: 1 },
  gizmoEncogerFondo: { modo: 'estirar', direccion: 'lejos', signo: -1 },
};

/**
 * Teclas propuestas (`KeyboardEvent.code`, con `Shift+` y `Alt+` delante cuando van con modificador) para el taller unificado; las pone el bloque de la escena
 * y la entrada en `src/entrada/entrada.ts`. Las flechas mueven lo elegido solo con algo elegido; sin nada, siguen siendo la cámara (como hoy). WASD queda siempre
 * para la cámara. Esc (`subirNivel`) vale también en la prueba y en el modo «Vía». Ninguna choca con las teclas del taller de hoy salvo las flechas, que es el
 * cambio de sentido que el diseño acepta y que la placa E7 dice.
 */
export const TECLAS_TALLER_F9 = {
  subirNivel: ['Escape'],
  asaSiguiente: ['Tab'],
  asaAnterior: ['Shift+Tab'],
  gizmoDerecha: ['ArrowRight'],
  gizmoIzquierda: ['ArrowLeft'],
  gizmoArriba: ['ArrowUp'],
  gizmoAbajo: ['ArrowDown'],
  gizmoLejos: ['Shift+ArrowUp'],
  gizmoCerca: ['Shift+ArrowDown'],
  gizmoEstirarAncho: ['Alt+ArrowRight'],
  gizmoEncogerAncho: ['Alt+ArrowLeft'],
  gizmoEstirarAlto: ['Alt+ArrowUp'],
  gizmoEncogerAlto: ['Alt+ArrowDown'],
  gizmoEstirarFondo: ['Alt+Shift+ArrowUp'],
  gizmoEncogerFondo: ['Alt+Shift+ArrowDown'],
  rotarInverso: ['Shift+KeyR'],
} as const satisfies Record<BotonTallerF9, readonly string[]>;
