// Contrato del nodo `seleccion-taller` (D-81) y del estado del gizmo (`gizmo-transformacion`, D-82): qué está elegido en el taller, qué se le puede hacer
// y cómo hablan el editor (que transforma) y la escena (que dibuja las asas) sin tocarse. F9, BL-T9-CONTRATOS; diseño en `Seleccion.md`, `Gizmo.md` y
// `Herramientas.md` (BL-P7). Solo tipos y funciones puras: la selección es de la sesión de edición, no va al plano (D-11) y `VERSION_GRAFO` no sube.
import type { DefinicionPieza } from './catalogo';
import type { Uid, Vec3 } from './comunes';
import type { BotonEntrada } from './entrada';
import { PASO_CUADRICULA_FINO_M } from './conectores';
import type { FormaRasgo } from './rasgos';
import type { IdArista, IdCara, IdVertice, MallaPieza } from './malla';
import { idArista, leerIdArista } from './malla';
import { camposAMano } from './transmision';
import type { GrafoVehiculo, PiezaColocada, Union } from './vehiculo';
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

/**
 * F11 (D-101): vértices, aristas o caras de la malla de una pieza (solo una pieza con `malla`), todos de la misma `clase`, uno o más, sin repetir, en el orden
 * en que se eligieron. Los ids son los de `src/contratos/malla.ts`: `IdVertice` e `IdCara` enteros, `IdArista` «a-b». El gizmo trabaja sobre su centro.
 * Es el sexto caso de la selección, pero va en `SeleccionTaller` y no dentro de `Seleccion` todavía (como `IdAccionTaller` en F10): `src/editor/modo-tecnico.ts`
 * recorre `Seleccion` entero y dejaría de compilar. El bloque de F11 que engancha la selección de subelementos en el editor (SUBSEL) pasa `Seleccion` a ser
 * `SeleccionTaller` en el mismo cambio.
 */
export interface SeleccionSubelemento {
  tipo: 'subelemento';
  pieza: Uid;
  clase: ClaseSubelemento;
  ids: IdSubelemento[];
}

/** La selección del taller con el caso de F11: los cinco de `Seleccion` (D-84) más `subelemento` (D-101). */
export type SeleccionTaller = Seleccion | SeleccionSubelemento;
export type TipoSeleccionTaller = SeleccionTaller['tipo'];

/** La clase de subelemento de una malla que se elige (D-101). */
export type ClaseSubelemento = 'vertice' | 'arista' | 'cara';
export const CLASES_SUBELEMENTO = ['vertice', 'arista', 'cara'] as const satisfies readonly ClaseSubelemento[];
/** Un id de vértice, de arista o de cara. */
export type IdSubelemento = IdVertice | IdCara | IdArista;

export type TipoSeleccion = Seleccion['tipo'];

export const NADA: Seleccion = Object.freeze({ tipo: 'nada' }) as Seleccion;

/** Las piezas que abarca la selección (la del punto y la del subelemento, también), sin repetir. Vacío con «nada». */
export function piezasDe(s: SeleccionTaller): Uid[] {
  switch (s.tipo) {
    case 'nada':
      return [];
    case 'pieza':
    case 'punto':
    case 'subelemento':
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
 * con una sola, esa pieza; sin ninguna, «nada». Un grupo que perdió su ancla toma como ancla la primera que queda. Subelemento (F11, D-101): quedan los ids que
 * siguen en la malla; sin ninguno, o si la pieza ya no tiene malla, la pieza. Si nada cambió devuelve el mismo objeto.
 */
export function seleccionValida(s: Seleccion, grafo: GrafoVehiculo): Seleccion;
export function seleccionValida(s: SeleccionTaller, grafo: GrafoVehiculo): SeleccionTaller;
export function seleccionValida(s: SeleccionTaller, grafo: GrafoVehiculo): SeleccionTaller {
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
    case 'subelemento': {
      const p = piezas.get(s.pieza);
      if (!p) return NADA;
      if (!p.malla) return { tipo: 'pieza', pieza: s.pieza };
      const quedan = s.ids.filter((id) => existeSubelemento(p.malla!, s.clase, id));
      if (quedan.length === 0) return { tipo: 'pieza', pieza: s.pieza };
      return quedan.length === s.ids.length ? s : { tipo: 'subelemento', pieza: s.pieza, clase: s.clase, ids: quedan };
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

/** ¿Existe el subelemento en la malla? Vértice y cara por su id; arista, si sus dos vértices son consecutivos en alguna cara. Pura. */
export function existeSubelemento(malla: Pick<MallaPieza, 'vertices' | 'caras'>, clase: ClaseSubelemento, id: IdSubelemento): boolean {
  switch (clase) {
    case 'vertice':
      return malla.vertices.some((v) => v.id === id);
    case 'cara':
      return malla.caras.some((c) => c.id === id);
    case 'arista': {
      if (typeof id !== 'string' || !leerIdArista(id)) return false;
      return malla.caras.some((c) => c.v.some((a, i) => idArista(a, c.v[(i + 1) % c.v.length]!) === id));
    }
  }
}

/** ¿Tiene `id` la forma de un id de esa clase (entero ≥ 0 para vértice y cara, «a-b» con a < b para arista)? Pura. */
export function idSubelementoBienFormado(clase: ClaseSubelemento, id: unknown): id is IdSubelemento {
  if (clase === 'arista') return typeof id === 'string' && leerIdArista(id) !== null;
  return typeof id === 'number' && Number.isSafeInteger(id) && id >= 0;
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

/** ¿Tiene `x` la forma de una `SeleccionTaller`: un caso de `Seleccion` o un subelemento con pieza, clase e ids de esa clase (uno o más, sin repetir)? Pura. */
export function seleccionTallerBienFormada(x: unknown): x is SeleccionTaller {
  if (seleccionBienFormada(x)) return true;
  if (!x || typeof x !== 'object') return false;
  const s = x as Record<string, unknown>;
  if (s.tipo !== 'subelemento' || !esTexto(s.pieza) || !(CLASES_SUBELEMENTO as readonly unknown[]).includes(s.clase) || !Array.isArray(s.ids) || s.ids.length === 0) return false;
  const clase = s.clase as ClaseSubelemento;
  return s.ids.every((id) => idSubelementoBienFormado(clase, id)) && new Set(s.ids).size === s.ids.length;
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
  // F12 (BL-T12-ARREGLOS, BL-F12-VIVO 7): la Cinta se ajusta (velocidad de la lona, `Cinta.md` C3).
  if (d.cinta) return true;
  // F13 (BL-VR-16, aditivo): la Hélice se ajusta (diámetro y paso, `Helice.md` HE3).
  if (d.helice) return true;
  // F19 (BL-T19-PIEZAS, aditivo): el acople, la caja, el cardán y el diferencial se ajustan (`Transmision.md`).
  if (d.piezaTransmision) return true;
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

/**
 * Las acciones de la barra contextual y del menú «Más» (`Seleccion.md` S2–S8). El id es estable: la barra lo pone en `data-accion` y el editor lo aplica por él.
 * Cierre de la tanda 5 de F10 (lo pedido por BL-T10-CONTRATOS): incluye las de F10 (`IdAccionF10`), así que es lo mismo que `IdAccionTaller`. Las de F9 solas
 * son `IdAccionF9`.
 */
export type IdAccionSeleccion = IdAccionF9 | IdAccionF10;

/** Las acciones de F9 (sin las de F10). */
export type IdAccionF9 =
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
  | 'pasoMover'
  // F13 (D-121, `Dano.md` DA3/DA4, BL-VR-19, aditivo): primera de la barra con una pieza dañada (abollada o con una unión rota) entre lo elegido.
  | 'reparar';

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
  /**
   * F10 (D-93): las seis acciones nuevas (`ACCIONES_F10`), que da `accionesTallerPara` (no `accionesPara`, que sigue como en F9). Sin este campo, tampoco
   * `accionesTallerPara` las da. Con él, salen al final de «Más», en el orden de `ACCIONES_F10`; las que no están en `listas` salen apagadas con
   * `MOTIVO_LLEGA_EN_F10`. Cada bloque de F10 suma su id a `listas` al cierre, en el sitio donde el taller arma el contexto.
   */
  f10?: {
    /** Los ids de F10 cuyo bloque ya existe. */
    listas?: readonly IdAccionF10[];
    /** El modo espejo está encendido (para `activa` de Espejo). */
    espejo?: boolean;
    /** El panel del modo técnico está abierto (para `activa` de Modo técnico). */
    modoTecnico?: boolean;
    /** ¿Cruza esta pieza el plano X = 0 (su forma real, no solo su centro)? Por defecto: su centro está en X = 0. Lo usa el motivo de Volteado. */
    cruzaX0?: (uid: Uid) => boolean;
  };
  /**
   * F11 (D-101): las acciones de moldear (`ACCIONES_F11`), que da `accionesTallerPara` como las de F10. Sin este campo no salen. Las que no están en `listas`
   * salen apagadas con `MOTIVO_LLEGA_EN_F11`; cada bloque de F11 suma su id al cierre, donde el taller arma el contexto.
   */
  f11?: {
    listas?: readonly IdAccionF11[];
  };
  /** F16 (D-144): «Dibujar», que da `accionesDibujarPara`. Sin este campo no sale; si no está en `listas`, sale apagada con `MOTIVO_LLEGA_EN_F16`. */
  f16?: {
    listas?: readonly IdAccionF16[];
  };
  /** F17 (D-148): «Abrir en la mesa», que da `accionesConjuntoPara`. Si no está en `listas`, sale apagada con `MOTIVO_LLEGA_EN_F17`. */
  f17?: {
    listas?: readonly IdAccionF17[];
  };
  /** F18 (D-164): las acciones que da `accionesF18Para`. La que no está en `listas` no sale. */
  f18?: {
    listas?: readonly IdAccionF18[];
    /** Las piezas que no están unidas al vehículo (D-165): las calcula el bloque SEPARAR. */
    sueltas?: readonly Uid[];
    /** Se llegó a la pieza elegida con «Verlas». */
    viendoSueltas?: boolean;
  };
  /** F19 (D-174, D-177, D-178): las acciones que da `accionesF19Para`. La que no está en `listas` no sale. */
  f19?: {
    listas?: readonly IdAccionF19[];
    /** Las uniones que son articulaciones hechas a mano (no el eje de una rueda): las calcula el bloque VIVOS. */
    articulaciones?: readonly Uid[];
    /** ¿Es esta pieza un acople, una caja, un cardán o un diferencial? */
    esDeTransmision?: (uid: Uid) => boolean;
  };
  /** F20 y F22 (D-192): las acciones que da `accionesF20Para`. La que no está en `listas` no sale. */
  f20?: {
    listas?: readonly IdAccionF20[];
  };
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
    if (!d || d.categoria !== 'estructura') return `${d?.nombre ?? 'esa pieza'} no es de estructura: solo se sueldan bloques de estructura (una rueda se une con «Unir» y bisagra)`;
  }
  const internas = grafo.uniones.filter((u) => set.has(u.a.pieza) && set.has(u.b.pieza));
  if (internas.some((u) => u.tipo !== 'fija')) return 'una bisagra, corredera o rótula no se puede soldar: perdería su movimiento';
  const vecinos = new Map<Uid, Uid[]>(piezas.map((u) => [u, []]));
  for (const u of internas) (vecinos.get(u.a.pieza)!.push(u.b.pieza), vecinos.get(u.b.pieza)!.push(u.a.pieza));
  const vistos = new Set<Uid>([piezas[0]!]);
  const cola = [piezas[0]!];
  while (cola.length) for (const y of vecinos.get(cola.pop()!) ?? []) if (!vistos.has(y)) (vistos.add(y), cola.push(y));
  if (vistos.size !== piezas.length) return 'las piezas elegidas no se tocan: acércalas hasta que sus caras se apoyen una en la otra (a 4 cm o menos), o júntalas con «Unir»';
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
 * F13 (D-121, BL-VR-19): ¿hay daño en lo elegido? Una pieza abollada (`dano`) o una unión rota (`rota: true`) que toca alguna de estas piezas: lo mismo que
 * quita «Reparar» (`reparar` de `src/vehiculo/dano.ts`). Pura.
 */
export function hayDanoEn(grafo: Pick<GrafoVehiculo, 'piezas' | 'uniones' | 'giros'>, uids: readonly Uid[]): boolean {
  const s = new Set(uids);
  // F19 (BL-T19-PIEZAS, aditivo): un giro roto (`Giro.rota`) cuenta como una unión rota.
  return grafo.piezas.some((p) => s.has(p.uid) && p.dano !== undefined) || [...grafo.uniones, ...(grafo.giros ?? [])].some((u) => u.rota === true && (s.has(u.a.pieza) || s.has(u.b.pieza)));
}

/**
 * Las acciones de la barra contextual (y de su menú «Más») para lo elegido, en el orden de `Seleccion.md`. Pura.
 * - nada: ninguna (sin barra).
 * - F13 (BL-VR-19): con daño en lo elegido (`hayDanoEn`), Reparar va antes que todo en pieza, grupo y varias.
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
  // F13 (`Dano.md` DA3/DA4): con daño en lo elegido, «Reparar» va primero en la barra (repara lo elegido como un paso del historial).
  const reparar: AccionSeleccion[] = hayDanoEn(grafo, uids) ? [accion('reparar', 'Reparar', 'barra', null)] : [];

  if (s.tipo === 'pieza') {
    const d = defs[0];
    const r: AccionSeleccion[] = [...reparar];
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
  const r: AccionSeleccion[] = [...reparar];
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

/**
 * La línea de la placa de lo elegido (`.bl-ctx-nom`), sin el ✕: «Bloque», «Punto v3 · Bloque», «Lo unido · 3 piezas», «2 piezas · no se tocan»; F11: «Cara · Bloque»,
 * «3 vértices · Bloque». La masa la suma quien tiene los stats.
 */
export function nombreDeSeleccion(s: SeleccionTaller, grafo: GrafoVehiculo, catalogo: FuenteCatalogo, contexto: Pick<ContextoAcciones, 'seTocan'> = {}): string {
  const v: SeleccionTaller = seleccionValida(s, grafo);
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
    case 'subelemento':
      return `${v.ids.length === 1 ? NOMBRE_SUBELEMENTO[v.clase][0] : `${v.ids.length} ${NOMBRE_SUBELEMENTO[v.clase][1]}`} · ${nombre(v.pieza)}`;
    case 'grupo':
      return `Lo unido · ${v.piezas.length} piezas`;
    case 'varias': {
      if (v.piezas.length !== 2) return `${v.piezas.length} piezas`;
      const t = (contexto.seTocan ?? seTocanPorDefecto(grafo))(v.piezas[0]!, v.piezas[1]!);
      return `2 piezas · ${t ? 'se tocan' : 'no se tocan'}`;
    }
  }
}

// — F10: selección amplia, simetría, modo técnico y «Mis piezas» (D-91 a D-94, BL-T10-CONTRATOS) —

/** Las seis acciones de F10 (D-93), en el orden en que salen al final de «Más». */
export const ACCIONES_F10 = ['elegirTodo', 'elegirCaja', 'duplicarVolteado', 'espejo', 'modoTecnico', 'guardarComoPieza'] as const;
export type IdAccionF10 = (typeof ACCIONES_F10)[number];

/**
 * Los ids de acción del taller con los de F10. `IdAccionSeleccion` no se amplía en sitio todavía: el `switch` de `EditorSeleccion.aplicarAccion`
 * (`src/editor/seleccion.ts`) y `ICONO_ACCION` (`src/ui/barra-contextual.ts`) lo recorren entero y dejarían de compilar. Al cierre de F10 (bloque SELECCION),
 * `IdAccionSeleccion` pasa a ser este tipo y `accionesPara` a dar lo de `accionesTallerPara`.
 */
export type IdAccionTaller = IdAccionSeleccion | IdAccionF10;

/** Una acción del taller con los ids de F10: igual que `AccionSeleccion`. */
export interface AccionTaller extends Omit<AccionSeleccion, 'id'> {
  id: IdAccionTaller;
}

/** ¿Es una acción de F10? */
export function esAccionF10(id: IdAccionTaller): id is IdAccionF10 {
  return (ACCIONES_F10 as readonly string[]).includes(id);
}

/** El motivo de una acción de F10 cuyo bloque aún no existe: sale apagada con él, para que la barra no cambie todavía. */
export const MOTIVO_LLEGA_EN_F10 = 'Llega en F10.';

/** El nombre corto de cada acción de F10, el de BL-P8 (`Seleccion.md` v3, `Simetria.md` v1, `ModoTecnico.md` v1). */
export const ETIQUETAS_F10: Record<IdAccionF10, string> = {
  elegirTodo: 'Elegir todo',
  elegirCaja: 'Por caja',
  duplicarVolteado: 'Volteado',
  espejo: 'Espejo',
  modoTecnico: 'Modo técnico',
  guardarComoPieza: 'Guardar como pieza',
};

/**
 * En qué casos de lo elegido sale cada acción de F10 (`nada` es `accionesSinSeleccion`, porque con nada no hay barra, S1):
 * elegir todo y por caja, con cualquier pieza, lo unido o varias elegidas o sin nada; duplicar volteado, modo técnico y guardar como pieza, con una pieza, lo unido
 * o varias (D-91: un punto no tiene modo técnico hasta F11); espejo (el modo en vivo, D-92), siempre, también con un punto (repite el esculpido del otro lado).
 */
export const CASOS_F10: Record<IdAccionF10, readonly TipoSeleccion[]> = {
  elegirTodo: ['nada', 'pieza', 'grupo', 'varias'],
  elegirCaja: ['nada', 'pieza', 'grupo', 'varias'],
  duplicarVolteado: ['pieza', 'grupo', 'varias'],
  espejo: ['nada', 'pieza', 'punto', 'grupo', 'varias'],
  modoTecnico: ['pieza', 'grupo', 'varias'],
  guardarComoPieza: ['pieza', 'grupo', 'varias'],
};

/**
 * Las acciones de F10 para lo elegido (ya validado), todas en «Más». Las que su bloque ya encendió (`contexto.f10.listas`) llevan su propio motivo:
 * elegir todo, apagado si no hay piezas o ya está todo elegido; duplicar volteado y guardar como pieza, apagados si hay una pieza faltante (como Duplicar y Guardar).
 */
function accionesF10(s: Seleccion, grafo: GrafoVehiculo, catalogo: FuenteCatalogo, contexto: ContextoAcciones): AccionTaller[] {
  const f10 = contexto.f10;
  if (!f10) return [];
  const listas = new Set<IdAccionTaller>(f10.listas ?? []);
  const uids = piezasDe(s);
  const buscar = buscador(catalogo);
  const porUid = new Map(grafo.piezas.map((p) => [p.uid, p]));
  const faltante = uids.some((u) => !buscar(porUid.get(u)!.tipo));
  const motivoFaltante = faltante ? (uids.length === 1 ? MOTIVO_FALTANTE : 'Hay una pieza cuyo tipo ya no está en el catálogo: quítala o elige sin ella.') : null;
  const elegidas = new Set(uids);
  const propio: Record<IdAccionF10, string | null> = {
    elegirTodo: grafo.piezas.length === 0 ? 'No hay piezas que elegir.' : grafo.piezas.every((p) => elegidas.has(p.uid)) ? 'Ya está todo elegido.' : null,
    elegirCaja: grafo.piezas.length === 0 ? 'No hay piezas que elegir.' : null,
    duplicarVolteado: motivoFaltante ?? motivoNoVolteado(grafo, uids, contexto.f10?.cruzaX0),
    espejo: null,
    modoTecnico: null,
    guardarComoPieza: motivoFaltante,
  };
  const activa: Partial<Record<IdAccionF10, boolean>> = { espejo: !!f10.espejo, modoTecnico: !!f10.modoTecnico };
  return ACCIONES_F10.filter((id) => CASOS_F10[id].includes(s.tipo)).map((id) => {
    const motivo = listas.has(id) ? propio[id] : MOTIVO_LLEGA_EN_F10;
    const a: AccionTaller = { id, etiqueta: ETIQUETAS_F10[id], herramienta: null, disponible: motivo === null, lugar: 'mas' };
    if (motivo !== null) a.motivo = motivo;
    if (activa[id] !== undefined) a.activa = activa[id]!;
    return a;
  });
}

/** Tolerancia para decir que un centro está sobre el plano X = 0, en m. */
const EN_X0_M = 1e-6;

/**
 * Por qué no se puede Volteado (BL-P8 `Simetria.md` v1): lo que cruza X = 0 no tiene otro lado y se salta; si todo lo elegido lo cruza, no se puede.
 * `cruzaX0` dice si una pieza cruza el plano por su forma real (por defecto, si su centro está en él). null si se puede (choques aparte: los mide SIMETRIA). Pura.
 */
export function motivoNoVolteado(grafo: GrafoVehiculo, uids: readonly Uid[], cruzaX0?: (uid: Uid) => boolean): string | null {
  const porUid = new Map(grafo.piezas.map((p) => [p.uid, p]));
  const cruza = cruzaX0 ?? ((u: Uid) => Math.abs(porUid.get(u)?.posicion[0] ?? 0) < EN_X0_M);
  const validas = uids.filter((u) => porUid.has(u));
  if (validas.length === 0) return 'Elige qué voltear.';
  return validas.every(cruza) ? 'Cruza el plano central (X = 0): no tiene otro lado.' : null;
}

/**
 * `accionesPara` más las acciones de F10 al final de «Más» (D-93). Sin `contexto.f10`, da lo mismo que `accionesPara`. Con «nada», [] como `accionesPara`
 * (lo que se ofrece sin nada elegido lo da `accionesSinSeleccion`). Las de F11 las da `accionesMoldearPara`. Pura.
 */
export function accionesTallerPara(seleccionDada: Seleccion, grafo: GrafoVehiculo, catalogo: FuenteCatalogo, contexto: ContextoAcciones = {}): AccionTaller[] {
  const base: AccionTaller[] = accionesPara(seleccionDada, grafo, catalogo, contexto);
  const s = seleccionValida(seleccionDada, grafo);
  if (s.tipo === 'nada') return base;
  return [...base, ...accionesF10(s, grafo, catalogo, contexto)];
}

/**
 * Las acciones de F10 que se ofrecen sin nada elegido (Elegir todo, Elegir con caja, Espejo). Dónde se muestran (barra superior, atajo) lo dice BL-P8.
 * Sin `contexto.f10`, vacío. Pura.
 */
export function accionesSinSeleccion(grafo: GrafoVehiculo, catalogo: FuenteCatalogo, contexto: ContextoAcciones = {}): AccionTaller[] {
  return accionesF10(NADA, grafo, catalogo, contexto);
}

/**
 * La selección de una lista de piezas, como la dan «Elegir todo» y la caja (D-93: sin casos nuevos): sin piezas, `nada`; con una, `pieza` (`varias` pide dos o más);
 * con dos o más, `varias` en el orden del grafo (la primera del grafo es la base de Unir). Uids repetidos o que no están en el grafo se ignoran. Pura.
 */
export function seleccionDeLista(grafo: GrafoVehiculo, uids: Iterable<Uid>): Seleccion {
  const quiero = new Set(uids);
  const piezas = grafo.piezas.filter((p) => quiero.has(p.uid)).map((p) => p.uid);
  if (piezas.length === 0) return NADA;
  if (piezas.length === 1) return { tipo: 'pieza', pieza: piezas[0]! };
  return { tipo: 'varias', piezas };
}

/** «Elegir todo» (D-93): todas las piezas del vehículo, también las faltantes y las sueltas. Pura. */
export function seleccionTodo(grafo: GrafoVehiculo): Seleccion {
  return seleccionDeLista(grafo, grafo.piezas.map((p) => p.uid));
}

/**
 * La caja de «Por caja» (D-93): en el mundo (marco del vehículo en el taller, m, dos esquinas opuestas cualesquiera) o en pantalla (px CSS, dos esquinas opuestas).
 * Elige lo que toca, no solo lo que encierra (BL-P8 `Seleccion.md` v3): en el mundo, si `medio` da la media medida de la caja alineada de la pieza (m), la pieza
 * entra si esa caja se cruza con la de selección; en pantalla, si `rectangulo` da el rectángulo de la pieza en pantalla ([x0, y0, x1, y1] o null si no se ve),
 * entra si se cruzan. Sin esos datos, cuenta solo su centro (`PiezaColocada.posicion`), con `proyectar` en pantalla (null si queda detrás de la cámara).
 */
export type CajaSeleccion =
  | { marco: 'mundo'; desde: Vec3; hasta: Vec3; medio?: (p: PiezaColocada) => Vec3 }
  | {
      marco: 'pantalla';
      desde: [number, number];
      hasta: [number, number];
      proyectar: (p: Vec3) => [number, number] | null;
      rectangulo?: (p: PiezaColocada) => [number, number, number, number] | null;
    };

/**
 * Lo que elige una caja (D-93): las piezas que toca (ver `CajaSeleccion`), bordes incluidos; una pieza soldada arrastra a su grupo soldado (se mueve y se quita junto).
 * Da `nada`, `pieza` o `varias` como `seleccionDeLista`. Con `sumarA` (modo sumar de «Elegir más», BL-P8), suma lo de la caja a esa selección. Pura.
 */
export function seleccionPorCaja(caja: CajaSeleccion, grafo: GrafoVehiculo, sumarA?: Seleccion): Seleccion {
  const cruzan = (a0: number, a1: number, b0: number, b1: number) => Math.max(Math.min(a0, a1), Math.min(b0, b1)) <= Math.min(Math.max(a0, a1), Math.max(b0, b1));
  const toca = (p: PiezaColocada): boolean => {
    if (caja.marco === 'mundo') {
      const m = caja.medio?.(p) ?? [0, 0, 0];
      return [0, 1, 2].every((i) => cruzan(p.posicion[i]! - Math.abs(m[i]!), p.posicion[i]! + Math.abs(m[i]!), caja.desde[i]!, caja.hasta[i]!));
    }
    if (caja.rectangulo) {
      const r = caja.rectangulo(p);
      return r !== null && cruzan(r[0], r[2], caja.desde[0], caja.hasta[0]) && cruzan(r[1], r[3], caja.desde[1], caja.hasta[1]);
    }
    const q = caja.proyectar(p.posicion);
    return q !== null && cruzan(q[0], q[0], caja.desde[0], caja.hasta[0]) && cruzan(q[1], q[1], caja.desde[1], caja.hasta[1]);
  };
  const elegidas = new Set<Uid>(sumarA ? piezasDe(seleccionValida(sumarA, grafo)) : []);
  const soldaduras = new Set<string>();
  for (const p of grafo.piezas) if (toca(p)) (elegidas.add(p.uid), p.soldadura && soldaduras.add(p.soldadura));
  for (const p of grafo.piezas) if (p.soldadura && soldaduras.has(p.soldadura)) elegidas.add(p.uid);
  return seleccionDeLista(grafo, elegidas);
}

/**
 * Teclas propuestas para los botones de F10 (`BOTONES_F10` de `entrada.ts`), en el formato de `TECLAS_TALLER_F9` (`Ctrl+`, `Shift+`, `Alt+` y el `code`).
 * Solo en el taller. Las del modo técnico valen solo con un campo del panel en foco (entonces Tab no recorre las asas ni las flechas mueven la pieza).
 * `menuVacio` es también clic derecho y toque largo de `TOQUE_LARGO_MS` en vacío; `elegirCaja` también Mayús + arrastrar con ratón o mantener y arrastrar con el dedo.
 * `sinGrilla` se mantiene (como Alt mantenido al colocar); los demás se pulsan. D-102: `sinGrilla` conserva su nombre, pero mantener: invierte el modo de
 * colocar (encaje libre ↔ grilla); con el encaje libre por defecto, lleva a la grilla mientras se mantiene.
 */
export const TECLAS_F10 = {
  espejo: ['KeyM'],
  elegirTodo: ['Ctrl+KeyA'],
  elegirCaja: ['KeyB'],
  duplicarVolteado: ['Ctrl+Shift+KeyD'],
  menuVacio: ['ContextMenu', 'Shift+F10'],
  sinGrilla: ['AltLeft', 'AltRight'],
  tecnicoCampoSiguiente: ['Tab'],
  tecnicoCampoAnterior: ['Shift+Tab'],
  tecnicoAplicar: ['Enter', 'NumpadEnter'],
  tecnicoSubir: ['ArrowUp'],
  tecnicoBajar: ['ArrowDown'],
  tecnicoSubir10: ['Shift+ArrowUp'],
  tecnicoBajar10: ['Shift+ArrowDown'],
} as const;

/** Cuánto hay que mantener el dedo en vacío para el menú del vacío o para empezar la caja (BL-P8, `TODO(spec)` de su contrato), en ms. */
export const TOQUE_LARGO_MS = 400;

// — F11: moldear (D-97 a D-101, BL-T11-CONTRATOS; barra por clase de BL-P9 `Seleccion.md` v4 y `Malla.md` v1) —

/**
 * Las acciones de F11 (D-101, BL-P9). No hay «Pasar a malla»: una pieza esculpible pasa a malla con la primera operación de F11 que se le aplica, con aviso
 * (`Malla.md` 1). El pincel y la caja de control no son acciones de la barra: son pestañas de Modelar (`PESTANAS_MODELAR_F11`). `combinar` abre la hoja
 * «Combinar · Restar | Sumar | Intersecar» con dos piezas; `quitarSubelemento` quita los vértices, aristas o caras elegidos (botón «Quitar» de la barra
 * con un subelemento, misma tecla que `quitar`).
 */
export const ACCIONES_F11 = [
  'combinar',
  'dibujarCara',
  'fusionar',
  'extruir',
  'hueco',
  'barrer',
  'bisel',
  'todaLaVuelta',
  'bucle',
  'subdividir',
  'cuchilla',
  'quitarSubelemento',
] as const;
export type IdAccionF11 = (typeof ACCIONES_F11)[number];

/**
 * Los ids de acción del taller con los de F11. Como en F10, `IdAccionTaller` no se amplía en sitio: `src/editor/seleccion.ts` y `ICONO_ACCION`
 * (`src/ui/barra-contextual.ts`) lo recorren entero. El bloque SUBSEL lo junta al enganchar las acciones de F11 en el editor y la barra.
 */
export type IdAccionMoldear = IdAccionTaller | IdAccionF11;

/** Una acción del taller con los ids de F11: igual que `AccionSeleccion`. */
export interface AccionMoldear extends Omit<AccionSeleccion, 'id'> {
  id: IdAccionMoldear;
}

/** ¿Es una acción de F11? */
export function esAccionF11(id: IdAccionMoldear): id is IdAccionF11 {
  return (ACCIONES_F11 as readonly string[]).includes(id);
}

/** El motivo de una acción de F11 cuyo bloque aún no existe. */
export const MOTIVO_LLEGA_EN_F11 = 'Llega en F11.';

/** El nombre de cada botón, el de BL-P9 (`Seleccion.md` v4). */
export const ETIQUETAS_F11: Record<IdAccionF11, string> = {
  combinar: 'Combinar',
  dibujarCara: 'Dibujar cara',
  fusionar: 'Fusionar',
  extruir: 'Extruir',
  hueco: 'Hueco',
  barrer: 'Barrer',
  bisel: 'Bisel',
  todaLaVuelta: 'Toda la vuelta',
  bucle: 'Bucle',
  subdividir: 'Subdividir',
  cuchilla: 'Cuchilla',
  quitarSubelemento: 'Quitar',
};

/** Las acciones de la barra de cada clase de subelemento, en el orden de BL-P9 (`Seleccion.md` v4), entre Espejo y Quitar. */
export const BARRA_SUBELEMENTO: Record<ClaseSubelemento, readonly IdAccionF11[]> = {
  vertice: ['dibujarCara', 'fusionar', 'bisel'],
  arista: ['bisel', 'todaLaVuelta', 'bucle', 'subdividir', 'cuchilla'],
  cara: ['extruir', 'hueco', 'barrer', 'bisel', 'subdividir'],
};

/**
 * Las pestañas de Modelar en F11 (BL-P9 `Herramientas.md` v3): Forma · Malla · Pincel · Caja. Puntos queda dentro de Malla (modo Vértice) y Huecos se reparte en
 * Hueco, Combinar y Cuchilla. `PESTANAS_HERRAMIENTA.modelar` sigue con las de F9 hasta que el bloque HOJAS las cambie (la hoja de hoy las recorre).
 */
export const PESTANAS_MODELAR_F11 = ['forma', 'malla', 'pincel', 'caja'] as const;
export type PestanaModelarF11 = (typeof PESTANAS_MODELAR_F11)[number];

/** El nombre de cada clase de subelemento, en singular y plural. */
export const NOMBRE_SUBELEMENTO: Record<ClaseSubelemento, [string, string]> = {
  vertice: ['Vértice', 'vértices'],
  arista: ['Arista', 'aristas'],
  cara: ['Cara', 'caras'],
};

/** El motivo para una pieza que funciona: no tiene subelementos ni se moldea (`Malla.md` MA6, D-99). */
export const MOTIVO_NO_MOLDEABLE = 'Es una pieza que funciona (rueda, motor, actuador, batería): su forma no se moldea.';

/** ¿Se puede moldear esta pieza (ya tiene malla, o es esculpible y pasa a malla con aviso)? Las que funcionan no (D-99). Pura. */
export function esMoldeable(p: PiezaColocada, d: DefinicionPieza | undefined): boolean {
  return !!p.malla || (!!d && esEsculpible(d));
}

/** Las pestañas de Modelar que aplican a una pieza en F11: sin Malla, Pincel ni Caja si funciona (MA6). Pura. */
export function pestanasModelarF11(p: PiezaColocada, d: DefinicionPieza | undefined): PestanaModelarF11[] {
  if (!esMoldeable(p, d)) return pestanasModelar(d).includes('forma') ? ['forma'] : [];
  return [...PESTANAS_MODELAR_F11];
}

/** Las acciones de un subelemento ya validado: Espejo (con `contexto.f10`), las de su clase, Quitar, Elegir más y Más en la barra; Encuadrar y Modo técnico en «Más». */
function accionesSubelemento(s: SeleccionSubelemento, contexto: ContextoAcciones): AccionMoldear[] {
  const listas = new Set<IdAccionMoldear>(contexto.f11?.listas ?? []);
  const f11 = (id: IdAccionF11, motivoPropio: string | null = null): AccionMoldear => {
    const motivo = contexto.f11 ? (listas.has(id) ? motivoPropio : MOTIVO_LLEGA_EN_F11) : MOTIVO_LLEGA_EN_F11;
    const a: AccionMoldear = { id, etiqueta: ETIQUETAS_F11[id], herramienta: null, disponible: motivo === null, lugar: 'barra' };
    if (motivo !== null) a.motivo = motivo;
    if (id === 'quitarSubelemento') a.boton = 'quitar';
    return a;
  };
  const f10 = contexto.f10;
  const listasF10 = new Set<IdAccionTaller>(f10?.listas ?? []);
  const deF10 = (id: 'espejo' | 'modoTecnico', lugar: 'barra' | 'mas'): AccionMoldear => {
    const motivo = listasF10.has(id) ? null : MOTIVO_LLEGA_EN_F10;
    const a: AccionMoldear = { id, etiqueta: ETIQUETAS_F10[id], herramienta: null, disponible: motivo === null, lugar, activa: id === 'espejo' ? !!f10?.espejo : !!f10?.modoTecnico };
    if (motivo !== null) a.motivo = motivo;
    return a;
  };
  const propio: Partial<Record<IdAccionF11, string | null>> = {
    dibujarCara: s.ids.length < 3 ? 'Elige 3 o 4 vértices que rodean un hueco abierto.' : s.ids.length > 4 ? 'Una cara nueva va entre 3 o 4 vértices.' : null,
    fusionar: s.ids.length < 2 ? 'Elige 2 o más vértices para fusionarlos.' : null,
  };
  const r: AccionMoldear[] = [];
  if (f10) r.push(deF10('espejo', 'barra'));
  for (const id of BARRA_SUBELEMENTO[s.clase]) r.push(f11(id, propio[id] ?? null));
  r.push(f11('quitarSubelemento'), accion('elegirMas', 'Elegir más', 'barra', null, { activa: !!contexto.eligiendoMas }), accion('mas', 'Más', 'barra', null));
  r.push(accion('encuadrar', 'Encuadrar', 'mas', null, { boton: 'enfocar' }));
  if (f10) r.push(deF10('modoTecnico', 'mas'));
  return r;
}

/** Combinar con dos piezas (criterio 13): en la barra, si `contexto.f11`; apagado si no son exactamente 2 piezas moldeables. */
function accionCombinar(s: Seleccion, grafo: GrafoVehiculo, catalogo: FuenteCatalogo, contexto: ContextoAcciones): AccionMoldear[] {
  if (!contexto.f11 || s.tipo !== 'varias') return [];
  const buscar = buscador(catalogo);
  const porUid = new Map(grafo.piezas.map((p) => [p.uid, p]));
  const uids = piezasDe(s);
  const defs = uids.map((u) => buscar(porUid.get(u)!.tipo));
  const propio =
    defs.some((d) => !d)
      ? 'Hay una pieza cuyo tipo ya no está en el catálogo: quítala o elige sin ella.'
      : uids.length !== 2
        ? `Combinar junta exactamente 2 piezas: tienes ${uids.length}.`
        : uids.some((u, i) => !esMoldeable(porUid.get(u)!, defs[i]))
          ? MOTIVO_NO_MOLDEABLE
          : null;
  const motivo = (contexto.f11.listas ?? []).includes('combinar') ? propio : MOTIVO_LLEGA_EN_F11;
  const a: AccionMoldear = { id: 'combinar', etiqueta: ETIQUETAS_F11.combinar, herramienta: null, disponible: motivo === null, lugar: 'barra' };
  if (motivo !== null) a.motivo = motivo;
  return [a];
}

/**
 * Las acciones del taller con las de F11 (D-101, BL-P9). Con un caso de `Seleccion`: `accionesTallerPara` y, con `contexto.f11` y varias piezas, Combinar en la
 * barra (el orden final de la barra de dos piezas, «Espejo · Unir · Combinar · Copiar · …», lo pone la barra). Con un subelemento: Espejo (con `contexto.f10`),
 * las de su clase (`BARRA_SUBELEMENTO`), Quitar, Elegir más y Más en la barra; Encuadrar y Modo técnico en «Más». Sin `contexto.f11`, las de F11 salen apagadas
 * con `MOTIVO_LLEGA_EN_F11` (con un subelemento) o no salen (con una pieza). Pura.
 */
export function accionesMoldearPara(seleccionDada: SeleccionTaller, grafo: GrafoVehiculo, catalogo: FuenteCatalogo, contexto: ContextoAcciones = {}): AccionMoldear[] {
  const s: SeleccionTaller = seleccionValida(seleccionDada, grafo);
  if (s.tipo === 'nada') return [];
  if (s.tipo === 'subelemento') return accionesSubelemento(s, contexto);
  return [...accionesTallerPara(s, grafo, catalogo, contexto), ...accionCombinar(s, grafo, catalogo, contexto)];
}

/**
 * Teclas propuestas para los botones de F11 (`BOTONES_F11` de `entrada.ts`, BL-P9 `Malla.md` MV6 y `Pinceles.md` PI7), en el formato de `TECLAS_F10`.
 * Son de contexto: valen solo con Modelar abierto sobre una pieza con malla (V, A, C eligen la clase: fuera de ahí V es Vía y A mueve la cámara) o con la
 * pestaña Pincel abierta ([ ] radio ±10 mm y Mayús + [ ] fuerza ±10 %: fuera de ahí [ ] recorren los puntos; Espacio da un toque; Alt mantenido invierte
 * Empujar ↔ Tirar; las flechas llevan el pincel por la superficie en vez de mover el gizmo). Alt + clic en una arista elige toda la vuelta (`Modificadores.alt`,
 * sin botón). Con un subelemento, las flechas mueven `PASO_SUBELEMENTO_M`.
 */
export const TECLAS_F11 = {
  subelementoVertice: ['KeyV'],
  subelementoArista: ['KeyA'],
  subelementoCara: ['KeyC'],
  pincelRadioMenos: ['BracketLeft'],
  pincelRadioMas: ['BracketRight'],
  pincelFuerzaMenos: ['Shift+BracketLeft'],
  pincelFuerzaMas: ['Shift+BracketRight'],
  pincelToque: ['Space'],
  pincelInvertir: ['AltLeft', 'AltRight'],
} as const satisfies Partial<Record<BotonEntrada, readonly string[]>>;

/** Teclas de F11 que ya tienen otro uso en el taller y solo cambian en su contexto (Modelar · Malla o Pincel abiertos). */
export const TECLAS_F11_DE_CONTEXTO = ['KeyV', 'KeyA', 'KeyC', 'BracketLeft', 'BracketRight', 'AltLeft', 'AltRight'] as const;

/** El paso de mover un subelemento con el gizmo y las flechas, en m (D-101: 10 mm; 1 mm en el modo técnico, D-91). */
export const PASO_SUBELEMENTO_M = 0.01;
export const PASO_SUBELEMENTO_TECNICO_M = 0.001;
/** Los pasos que ofrece la pestaña Malla (BL-P9 `Malla.md` MA3: 125 · 10 · 1 mm), en m; por defecto `PASO_SUBELEMENTO_M`. */
export const PASOS_SUBELEMENTO_M = [0.125, 0.01, 0.001] as const;
/** El radio y la fuerza del pincel cambian de a 10 mm y 10 % con [ ] y Mayús + [ ] (BL-P9 `Pinceles.md`; el rango lo fija el bloque del pincel). */
export const PASO_RADIO_PINCEL_MM = 10;
export const PASO_FUERZA_PINCEL = 0.1;

/**
 * BL-T11-ASAS (desvío 14 de BL-T11-ARREGLOS, BL-P9 `Pinceles.md` PI7): el Pincel entero con teclado. Con la pestaña Pincel abierta (contexto que la entrada
 * consulta, `EstadoEntrada.fijarConsultaPincel`): Espacio da un toque donde está el cursor del pincel (`pincelToque`); [ ] cambian el radio
 * (`pincelRadioMenos`/`Mas`) y Mayús + [ ] la fuerza (`pincelFuerzaMenos`/`Mas`), en vez de pasar de punto; las flechas llevan el cursor por la superficie
 * (son los botones de siempre `gizmoDerecha`… `gizmoAbajo`: no hay botón nuevo en `BOTONES`) y Tab sale de la escena (no recorre asas: el Pincel no tiene gizmo).
 * Ninguna tecla de antes cambia fuera de ese contexto.
 */
export const TECLAS_PINCEL_TECLADO = {
  pincelToque: ['Space'],
  pincelRadioMenos: ['BracketLeft'],
  pincelRadioMas: ['BracketRight'],
  pincelFuerzaMenos: ['Shift+BracketLeft'],
  pincelFuerzaMas: ['Shift+BracketRight'],
  gizmoDerecha: ['ArrowRight'],
  gizmoIzquierda: ['ArrowLeft'],
  gizmoArriba: ['ArrowUp'],
  gizmoAbajo: ['ArrowDown'],
} as const satisfies Partial<Record<BotonEntrada, readonly string[]>>;

/** Cuánto lleva cada flecha el cursor del pincel en el plano de la vista, en mm, si no hay un vértice más cerca en esa dirección. */
export const PASO_CURSOR_PINCEL_MM = 10;

// — F16: dibujar en las caras (D-144, BL-T16-CONTRATOS) —

/** Las acciones de F16. Las de encajar no están: son de la pieza en la mano, no de lo elegido (`BOTONES_F16` de `entrada.ts`). */
export const ACCIONES_F16 = ['dibujar'] as const;
export type IdAccionF16 = (typeof ACCIONES_F16)[number];

/** Los ids de acción del taller con los de F16. Como en F11, no se amplía en sitio: el bloque DIBUJAR lo junta al engancharla en el editor y la barra. */
export type IdAccionDibujar = IdAccionMoldear | IdAccionF16;
export interface AccionDibujar extends Omit<AccionSeleccion, 'id'> {
  id: IdAccionDibujar;
}

/**
 * Un dibujo elegido (`rasgo`: el id de un `Rasgo` de la pieza). Va aparte de `SeleccionTaller`, que el editor de hoy recorre entera: el bloque DIBUJAR lo junta al
 * engancharlo.
 */
export interface SeleccionRasgo {
  tipo: 'rasgo';
  pieza: Uid;
  rasgo: string;
}
export type SeleccionDibujar = SeleccionTaller | SeleccionRasgo;

/** ¿Sigue existiendo el dibujo elegido? Deja de existir al borrarlo, al fundirse o al quitar la pieza. Pura. */
export function rasgoSigueElegible(s: SeleccionRasgo, grafo: GrafoVehiculo): boolean {
  return !!grafo.piezas.find((p) => p.uid === s.pieza)?.rasgos?.lista.some((r) => r.id === s.rasgo);
}

/** Las asas de un dibujo: moverlo por la cara, su hondo sobre la normal, su tamaño a lo ancho y a lo alto, y su giro. */
export type IdAsaRasgo = 'mover' | 'hondo' | 'ancho' | 'alto' | 'giro';

/** Las asas que lleva una forma: el círculo, el tornillo y la letra tienen un solo tamaño. Pura. */
export function asasDeRasgo(f: FormaRasgo): IdAsaRasgo[] {
  const unTamano = f.tipo === 'circulo' || (f.tipo === 'sello' && f.sello !== 'rejilla');
  return unTamano ? ['mover', 'hondo', 'ancho', 'giro'] : ['mover', 'hondo', 'ancho', 'alto', 'giro'];
}

export const ETIQUETAS_F16: Record<IdAccionF16, string> = { dibujar: 'Dibujar' };
/** El motivo de «Dibujar» mientras su bloque no existe. */
export const MOTIVO_LLEGA_EN_F16 = 'Llega en F16.';

/** Las pestañas de Modelar en F16: Dibujar va primera (D-144). `PESTANAS_MODELAR_F11`, que recorre la hoja de hoy, no cambia: la hoja pasa a estas en DIBUJAR. */
export const PESTANAS_MODELAR_F16 = ['dibujar', ...PESTANAS_MODELAR_F11] as const;
export type PestanaModelarF16 = (typeof PESTANAS_MODELAR_F16)[number];

/** Las pestañas de Modelar que aplican a una pieza en F16: Dibujar, solo si admite malla. Pura. */
export function pestanasModelarF16(p: PiezaColocada, d: DefinicionPieza | undefined): PestanaModelarF16[] {
  return esMoldeable(p, d) ? [...PESTANAS_MODELAR_F16] : pestanasModelarF11(p, d);
}

/**
 * Las acciones del taller con la de F16: `accionesMoldearPara` y, con `contexto.f16`, «Dibujar» en la barra de una pieza que admite malla (antes de Modelar) o de una
 * o más caras elegidas (la primera de las de su clase; con más de una cara, apagada). Con un dibujo elegido no hay barra: sus mandos están en la hoja Dibujar. Sin `contexto.f16`, las mismas que `accionesMoldearPara`. Pura.
 */
export function accionesDibujarPara(seleccionDada: SeleccionDibujar, grafo: GrafoVehiculo, catalogo: FuenteCatalogo, contexto: ContextoAcciones = {}): AccionDibujar[] {
  if (seleccionDada.tipo === 'rasgo') return [];
  const acciones: AccionDibujar[] = accionesMoldearPara(seleccionDada, grafo, catalogo, contexto);
  if (!contexto.f16) return acciones;
  const s: SeleccionTaller = seleccionValida(seleccionDada, grafo);
  let propio: string | null = null;
  let en: number;
  if (s.tipo === 'subelemento' && s.clase === 'cara') {
    if (s.ids.length > 1) propio = 'Elige una sola cara para dibujar en ella.';
    en = acciones.findIndex((a) => a.id === BARRA_SUBELEMENTO.cara[0]);
  } else if (s.tipo === 'pieza') {
    const p = grafo.piezas.find((x) => x.uid === s.pieza)!;
    if (!esMoldeable(p, buscador(catalogo)(p.tipo))) return acciones;
    en = acciones.findIndex((a) => a.id === 'modelar');
    if (en < 0) en = acciones.length;
  } else return acciones;
  const motivo = contexto.f16.listas?.includes('dibujar') ? propio : MOTIVO_LLEGA_EN_F16;
  const a: AccionDibujar = { id: 'dibujar', etiqueta: ETIQUETAS_F16.dibujar, herramienta: 'modelar', disponible: motivo === null, lugar: 'barra', boton: 'dibujar' };
  if (motivo !== null) a.motivo = motivo;
  return [...acciones.slice(0, en), a, ...acciones.slice(en)];
}

// — F17: un conjunto y la mesa de detalle (D-148, BL-T17-CONTRATOS) —

/** La acción nueva de F17. Las demás de un conjunto son las de siempre. */
export const ACCIONES_F17 = ['mesa'] as const;
export type IdAccionF17 = (typeof ACCIONES_F17)[number];
export const ETIQUETAS_F17: Record<IdAccionF17, string> = { mesa: 'Abrir en la mesa' };
/** El motivo de «Abrir en la mesa» mientras su bloque no existe. */
export const MOTIVO_LLEGA_EN_F17 = 'Llega en F17.';

/**
 * Un conjunto elegido desde afuera de la mesa (`GrafoVehiculo.conjuntos`): se mueve, se copia y se quita como una sola pieza. Va aparte de `SeleccionTaller`, que el editor
 * de hoy recorre entera: el bloque MESA lo junta al engancharlo.
 */
export interface SeleccionConjunto {
  tipo: 'conjunto';
  /** El id del conjunto. */
  conjunto: string;
}
export type SeleccionMesa = SeleccionDibujar | SeleccionConjunto;

/** La mesa de detalle abierta, como la lee el taller (`TallerBase.fijarMesa`): es de la sesión, no va al plano. */
export interface MesaDeTaller {
  /** El id del conjunto abierto. */
  conjunto: string;
  /** El paso de mover dentro de ella, en m (`PASO_MOVER_MESA_M`). */
  pasoM: number;
  /** El paso del historial al entrar: dentro de la mesa no se deshace más atrás. */
  pasoDeEntrada: number;
}

/** ¿Sigue existiendo el conjunto elegido, con alguna pieza? Pura. */
export function conjuntoSigueElegible(s: SeleccionConjunto, grafo: GrafoVehiculo): boolean {
  return !!grafo.conjuntos?.some((c) => c.id === s.conjunto) && grafo.piezas.some((p) => p.conjunto === s.conjunto);
}

/**
 * Lo que se elige al tocar la pieza `uid`: afuera de la mesa, su conjunto entero si está en uno; con la mesa abierta en `mesa`, solo las piezas de ese conjunto, de a una
 * (tocar otra no elige nada). «nada» si la pieza no existe. Pura.
 */
export function seleccionAlTocar(grafo: GrafoVehiculo, uid: Uid, mesa: string | null = null): Seleccion | SeleccionConjunto {
  const p = grafo.piezas.find((x) => x.uid === uid);
  if (!p || (mesa !== null && p.conjunto !== mesa)) return NADA;
  if (mesa === null && p.conjunto !== undefined && conjuntoSigueElegible({ tipo: 'conjunto', conjunto: p.conjunto }, grafo)) return { tipo: 'conjunto', conjunto: p.conjunto };
  return { tipo: 'pieza', pieza: uid };
}

/** Las piezas que abarca un conjunto elegido. Pura. */
export function piezasDeSeleccionConjunto(s: SeleccionConjunto, grafo: GrafoVehiculo): Uid[] {
  return grafo.piezas.filter((p) => p.conjunto === s.conjunto).map((p) => p.uid);
}

/** Una acción de la barra de un conjunto. */
export interface AccionConjunto extends Omit<AccionSeleccion, 'id'> {
  id: IdAccionF17 | Extract<IdAccionSeleccion, 'duplicar' | 'quitar' | 'encuadrar'>;
}

/** Las acciones de un conjunto elegido desde afuera, en el orden de la barra. Vacío si ya no existe. Pura. */
export function accionesConjuntoPara(s: SeleccionConjunto, grafo: GrafoVehiculo, contexto: ContextoAcciones = {}): AccionConjunto[] {
  if (!conjuntoSigueElegible(s, grafo)) return [];
  const lista = !!contexto.f17?.listas?.includes('mesa');
  return [
    { id: 'mesa', etiqueta: ETIQUETAS_F17.mesa, herramienta: null, disponible: lista, ...(lista ? {} : { motivo: MOTIVO_LLEGA_EN_F17 }), lugar: 'barra', boton: 'mesaAbrir' },
    { id: 'duplicar', etiqueta: 'Duplicar', herramienta: null, disponible: true, lugar: 'barra', boton: 'duplicar' },
    { id: 'quitar', etiqueta: 'Quitar', herramienta: null, disponible: true, lugar: 'barra', boton: 'quitar' },
    { id: 'encuadrar', etiqueta: 'Encuadrar', herramienta: null, disponible: true, lugar: 'mas', boton: 'enfocar' },
  ];
}

// — F18: separar, y abrir la mesa con una pieza en la mano (D-164, D-166, BL-T18-CONTRATOS) —

/**
 * Las acciones nuevas de F18 en la barra contextual. Las demás del kit y las de la paleta van en su panel y en el buscador, no en la barra. `unirSuelta` es «Unir» de una pieza
 * suelta (la lleva al sitio libre más cercano donde encaja), distinta de `unir`, que abre Conectar.
 */
export const ACCIONES_F18 = ['separar', 'unirSuelta', 'otraSuelta', 'convertirEnKit'] as const;
export type IdAccionF18 = (typeof ACCIONES_F18)[number];
export const ETIQUETAS_F18: Record<IdAccionF18, string> = { separar: 'Separar', unirSuelta: 'Unir', otraSuelta: 'La otra', convertirEnKit: 'Convertir en kit' };

export interface AccionF18 extends Omit<AccionSeleccion, 'id'> {
  id: IdAccionF18;
}
export interface AccionSeparar extends AccionF18 {
  id: 'separar';
}

/** Lo elegido con lo que viaja con ello: su soldadura y, desde afuera de la mesa, su conjunto entero. En el orden del vehículo. Pura. */
export function conLoSoldado(piezas: readonly Uid[], grafo: Pick<GrafoVehiculo, 'piezas'>, mesa: string | null = null): Uid[] {
  const dentro = new Set(piezas);
  for (let antes = -1; antes !== dentro.size; ) {
    antes = dentro.size;
    const suyas = grafo.piezas.filter((p) => dentro.has(p.uid));
    const soldaduras = new Set(suyas.map((p) => p.soldadura));
    const conjuntos = new Set(mesa === null ? suyas.map((p) => p.conjunto) : []);
    for (const p of grafo.piezas) if ((p.soldadura !== undefined && soldaduras.has(p.soldadura)) || (p.conjunto !== undefined && conjuntos.has(p.conjunto))) dentro.add(p.uid);
  }
  return grafo.piezas.filter((p) => dentro.has(p.uid)).map((p) => p.uid);
}

/**
 * «Separar» para las piezas elegidas (`piezasDeSeleccion` o `piezasDeSeleccionConjunto`); `mesa` es el conjunto abierto. Null si no hay nada elegido o si el bloque SEPARAR
 * todavía no la puso en `contexto.f18.listas`: no sale ni apagada. Sin ninguna unión hacia afuera sale apagada con su motivo. Pura.
 */
export function accionSepararPara(piezas: readonly Uid[], grafo: GrafoVehiculo, contexto: ContextoAcciones = {}, mesa: string | null = null): AccionSeparar | null {
  const van = new Set(conLoSoldado(piezas, grafo, mesa));
  if (!van.size || !contexto.f18?.listas?.includes('separar')) return null;
  const unida = grafo.uniones.some((u) => van.has(u.a.pieza) !== van.has(u.b.pieza));
  return { id: 'separar', etiqueta: ETIQUETAS_F18.separar, herramienta: null, disponible: unida, ...(unida ? {} : { motivo: 'No está unida a nada más.' }), lugar: 'barra', boton: 'separar' };
}

/**
 * Todas las de F18 para lo elegido, en el orden de la barra. Solo salen las que están en `contexto.f18.listas`. Con todo lo elegido suelto (`f18.sueltas`), «Unir» va en el lugar de
 * «Separar», y «La otra» lo sigue si se llegó con «Verlas» y hay otra pieza suelta. «Convertir en kit» sale en «Más» con un conjunto entero elegido desde afuera de la mesa. Pura.
 */
export function accionesF18Para(piezas: readonly Uid[], grafo: GrafoVehiculo, contexto: ContextoAcciones = {}, mesa: string | null = null): AccionF18[] {
  const van = conLoSoldado(piezas, grafo, mesa);
  const f18 = contexto.f18;
  if (!van.length || !f18) return [];
  const lista = (id: IdAccionF18) => !!f18.listas?.includes(id);
  const accion = (id: IdAccionF18, lugar: AccionF18['lugar']): AccionF18 => ({ id, etiqueta: ETIQUETAS_F18[id], herramienta: null, disponible: true, lugar });
  const r: AccionF18[] = [];
  const sueltas = f18.sueltas ?? [];
  if (lista('unirSuelta') && van.every((u) => sueltas.includes(u))) {
    r.push(accion('unirSuelta', 'barra'));
    if (lista('otraSuelta') && f18.viendoSueltas && sueltas.some((u) => !van.includes(u))) r.push(accion('otraSuelta', 'barra'));
  } else {
    const separar = accionSepararPara(piezas, grafo, contexto, mesa);
    if (separar) r.push(separar);
  }
  const elegidas = grafo.piezas.filter((p) => piezas.includes(p.uid));
  const conjunto = elegidas[0]?.conjunto;
  const entero = conjunto !== undefined && elegidas.every((p) => p.conjunto === conjunto) && grafo.piezas.every((p) => p.conjunto !== conjunto || piezas.includes(p.uid));
  if (lista('convertirEnKit') && mesa === null && entero) r.push(accion('convertirEnKit', 'mas'));
  return r;
}

// — F19: el eje fijo, lo que queda rígido al manejar y las medidas que siguen al motor (D-174, D-177, D-178, BL-T19-CONTRATOS) —

/**
 * Las acciones nuevas de F19 en la barra contextual. `fijoAlEje` y `rigidaAlManejar` alternan (`AccionSeleccion.activa`); `aLaMedida` devuelve al motor las medidas cambiadas a mano.
 */
export const ACCIONES_F19 = ['fijoAlEje', 'rigidaAlManejar', 'aLaMedida'] as const;
export type IdAccionF19 = (typeof ACCIONES_F19)[number];
export const ETIQUETAS_F19: Record<IdAccionF19, string> = { fijoAlEje: 'Fijo al eje', rigidaAlManejar: 'Rígida al manejar', aLaMedida: 'A la medida' };
/** El nombre del botón cuando ya está fijo: lo que hace al tocarlo. */
export const ETIQUETA_GIRA_SUELTO = 'Gira suelto';

export interface AccionF19 extends Omit<AccionSeleccion, 'id'> {
  id: IdAccionF19;
}

/** Las uniones de una pieza por su agujero con el eje que la atraviesa, sueltas (`bisagra`) o fijas a él (`fija`). Pura. */
export function unionesConSuEje(pieza: Uid, grafo: Pick<GrafoVehiculo, 'uniones'>): Union[] {
  return grafo.uniones.filter((u) => {
    if (!u.conector || (u.tipo !== 'bisagra' && u.tipo !== 'fija')) return false;
    const [mia, otra] = u.a.pieza === pieza ? [u.conector.a, u.conector.b] : u.b.pieza === pieza ? [u.conector.b, u.conector.a] : [];
    return mia?.clase === 'agujero' && otra?.clase === 'eje';
  });
}

/**
 * Las de F19 para lo elegido, en el orden de la barra. Solo salen las que están en `contexto.f19.listas`: «Fijo al eje», con una pieza puesta en un eje; «Rígida al manejar», si algo de lo
 * elegido se une con una articulación hecha a mano; «A la medida», con una pieza de la transmisión, apagada si ya lo está. Pura.
 */
export function accionesF19Para(piezas: readonly Uid[], grafo: GrafoVehiculo, contexto: ContextoAcciones = {}): AccionF19[] {
  const f19 = contexto.f19;
  const elegidas = grafo.piezas.filter((p) => piezas.includes(p.uid));
  if (!elegidas.length || !f19) return [];
  const r: AccionF19[] = [];
  const poner = (id: IdAccionF19, mas: Partial<AccionF19> = {}) => {
    if (f19.listas?.includes(id)) r.push({ id, etiqueta: ETIQUETAS_F19[id], herramienta: null, disponible: true, lugar: 'barra', ...mas });
  };
  const sola = elegidas.length === 1 ? elegidas[0]! : null;
  const ejes = sola ? unionesConSuEje(sola.uid, grafo) : [];
  if (ejes.length) {
    const activa = ejes.every((u) => u.tipo === 'fija');
    poner('fijoAlEje', { activa, ...(activa ? { etiqueta: ETIQUETA_GIRA_SUELTO } : {}) });
  }
  const suyas = grafo.uniones.filter((u) => f19.articulaciones?.includes(u.uid) && (piezas.includes(u.a.pieza) || piezas.includes(u.b.pieza)));
  if (suyas.length) poner('rigidaAlManejar', { activa: suyas.every((u) => u.viva !== true) });
  if (sola && f19.esDeTransmision?.(sola.uid)) {
    const aMano = camposAMano(sola.transmision).length > 0;
    poner('aLaMedida', { disponible: aMano, ...(aMano ? {} : { motivo: 'Ya sigue a tu motor.' }) });
  }
  return r;
}

// — F20 y F22: ver por dentro y relacionar (D-192, BL-T20-CONTRATOS) —

/** Las acciones nuevas de la barra contextual: `ver` abre los modos de la pieza encima de ella; `relacionar` pide la otra cosa. */
export const ACCIONES_F20 = ['ver', 'relacionar'] as const;
export type IdAccionF20 = (typeof ACCIONES_F20)[number];
export const ETIQUETAS_F20: Record<IdAccionF20, string> = { ver: 'Ver', relacionar: 'Relacionar' };
export const MOTIVO_SIN_OTRA_PIEZA = 'Hace falta otra pieza con la que relacionarla.';

export interface AccionF20 extends Omit<AccionSeleccion, 'id'> {
  id: IdAccionF20;
}

/** Las de F20 y F22 para lo elegido, en el orden de la barra. Solo salen las que están en `contexto.f20.listas`. «Relacionar» sale apagada si no queda otra pieza en el vehículo. Pura. */
export function accionesF20Para(piezas: readonly Uid[], grafo: Pick<GrafoVehiculo, 'piezas'>, contexto: ContextoAcciones = {}): AccionF20[] {
  const elegidas = new Set(piezas);
  const van = grafo.piezas.filter((p) => elegidas.has(p.uid)).length;
  if (!van) return [];
  const sinOtra = van === grafo.piezas.length;
  return ACCIONES_F20.filter((id) => contexto.f20?.listas?.includes(id)).map((id) => ({
    id,
    etiqueta: ETIQUETAS_F20[id],
    herramienta: null,
    lugar: 'barra',
    ...(id === 'relacionar' && sinOtra ? { disponible: false, motivo: MOTIVO_SIN_OTRA_PIEZA } : { disponible: true }),
  }));
}

/** D-164: cuánto hay que jalar para que una pieza elegida se desprenda, en px de la pantalla. */
export const UMBRAL_SEPARAR_PX = { raton: 12, dedo: 24 } as const;

/** Qué asa del gizmo hay bajo ese punto de la pantalla (coordenadas del cliente), o null. La da `render-escena` (`Escena.asaBajo`); separar la recibe, no la busca en el gizmo. */
export type ConsultarAsa = (x: number, y: number) => IdAsa | null;

/** Dónde empezó un arrastre que quizá separa. */
export interface InicioDeJalar {
  /** La pieza bajo el puntero, o null. */
  pieza: Uid | null;
  /** Lo que dio `ConsultarAsa` en ese punto: con un asa, manda el gizmo. */
  asa: IdAsa | null;
  /** Lo elegido en ese momento, ya con lo que viaja con ello (`conLoSoldado`). */
  elegidas: readonly Uid[];
  /** Mayús apretada: el arrastre es de la caja de selección. */
  mayus: boolean;
}

/** ¿Puede ese arrastre separar algo? Solo si empieza sobre lo ya elegido y fuera de las asas; si no, sigue siendo de la cámara, del gizmo o de la caja. Pura. */
export function puedeJalar(i: InicioDeJalar): boolean {
  return i.pieza !== null && i.asa === null && !i.mayus && i.elegidas.includes(i.pieza);
}

/**
 * Abre la mesa con una pieza de ese tipo en la mano (D-166: una pieza chica elegida en el buscador). Con la mesa ya abierta, la toma ahí; cerrada, entra a un conjunto nuevo. Si no
 * se puede, no abre nada y dice por qué. La da `mesa-detalle` (`src/arranque/mesa.ts`) y la usa la paleta.
 */
export type AbrirMesaCon = (tipo: string) => { ok: true } | { ok: false; motivo: string };

// — Superficie bajo el puntero (D-90) —

/**
 * La superficie real bajo el dedo, el ratón o la posición de teclado (D-90, BL-P8): la pieza tocada, el punto y la normal de su cara (unitaria, hacia afuera),
 * en el marco del vehículo, medidos sobre la malla dibujada (también esculpida, cortada o soldada en conjunto). `aproximada`: la malla no estaba lista y se usó
 * su caja (la vista previa lo dice). La da `encaje-superficie` (`src/editor/encaje-superficie.ts`) con el raycast de `render-escena`; la leen colocar, pegar y la vista previa.
 */
export interface SuperficieBajoPuntero {
  pieza: Uid;
  punto: Vec3;
  normal: Vec3;
  aproximada: boolean;
}

/** Firma (solo tipo) de la consulta: null si bajo el puntero no hay ninguna pieza (al aire o el suelo del taller). */
export type ConsultarSuperficie = (x: number, y: number) => SuperficieBajoPuntero | null;

/** ¿Está bien armada una superficie (pieza no vacía, punto finito, normal unitaria)? Pura. */
export function superficieBienFormada(x: unknown): x is SuperficieBajoPuntero {
  if (!x || typeof x !== 'object') return false;
  const s = x as Partial<SuperficieBajoPuntero>;
  const vec = (v: unknown): v is Vec3 => Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === 'number' && Number.isFinite(n));
  return typeof s.pieza === 'string' && s.pieza !== '' && vec(s.punto) && vec(s.normal) && Math.abs(Math.hypot(...s.normal) - 1) < 1e-3 && typeof s.aproximada === 'boolean';
}

// — Modo técnico (D-91) —

/**
 * Los valores que edita el modo técnico (BL-P8 `ModoTecnico.md` v1), en el marco del vehículo (X izquierda, Y arriba, Z adelante; origen en el plano central y el
 * suelo), todos enteros: posición en mm, giro en décimas de grado (ángulos de Euler XYZ, como `PiezaColocada.rotacion`); para una pieza, tamaño en mm (las medidas
 * de su caja; ausente si no se estira); para lo unido o varias, escala en % (de ×½ a ×2, como `FACTORES_ESCALA`).
 */
export interface ValoresTecnicos {
  posicionMm: Vec3;
  giroDecimas: Vec3;
  tamanoMm?: Vec3;
  escalaPct?: number;
}

/** Hasta dónde llega la posición del modo técnico, en mm a cada lado del origen (BL-P8: ±10 000 mm, `TODO(spec)` de su contrato). */
export const POSICION_TECNICO_MAX_MM = 10_000;
/** Tamaño mínimo y máximo del modo técnico, en mm, cuando la pieza no da sus rangos (BL-P8: 10–10 000 mm). */
export const TAMANO_TECNICO_MIN_MM = 10;
export const TAMANO_TECNICO_MAX_MM = 10_000;
/** Escala de lo unido o varias en el modo técnico, en % (×½ a ×2, como el menú Tamaño). */
export const ESCALA_TECNICO_MIN_PCT = 50;
export const ESCALA_TECNICO_MAX_PCT = 200;

/** Un número del modo técnico tal como lo escribe el jugador: con coma o punto, redondeado a entero. null si no es un número (no cambia nada). Pura. */
export function leerNumeroTecnico(escrito: number | string): number | null {
  const n = typeof escrito === 'number' ? escrito : escrito.trim() === '' ? NaN : Number(escrito.trim().replace(',', '.'));
  if (!Number.isFinite(n)) return null;
  const r = Math.round(n);
  return r === 0 ? 0 : r;
}

/** Un giro en décimas de grado llevado a (−1800, 1800]. Pura. */
export function normalizarGiroDecimas(d: number): number {
  let r = Math.round(d) % 3600;
  if (r > 1800) r -= 3600;
  if (r <= -1800) r += 3600;
  return r === 0 ? 0 : r;
}

/**
 * Acota los valores del modo técnico: redondea a enteros, la posición a ±`POSICION_TECNICO_MAX_MM`, el giro a (−1800, 1800] décimas (±180,0°), la escala a
 * `ESCALA_TECNICO_MIN_PCT`–`ESCALA_TECNICO_MAX_PCT` y el tamaño a
 * `tamanoMm` [mín, máx] en mm (los rangos de la pieza; por defecto `TAMANO_TECNICO_MIN_MM`–`TAMANO_TECNICO_MAX_MM`). `cambiados` dice qué campos movió,
 * para que el panel diga por qué el número no quedó como se escribió. Pura.
 */
export function acotarValoresTecnicos(
  v: ValoresTecnicos,
  rangos: { tamanoMm?: [number, number] } = {},
): { valores: ValoresTecnicos; cambiados: ('posicionMm' | 'giroDecimas' | 'tamanoMm' | 'escalaPct')[] } {
  const ent = (x: number) => (Number.isFinite(x) ? Math.round(x) || 0 : 0);
  const [tMin, tMax] = rangos.tamanoMm ?? [TAMANO_TECNICO_MIN_MM, TAMANO_TECNICO_MAX_MM];
  const posicionMm = v.posicionMm.map((x) => Math.min(POSICION_TECNICO_MAX_MM, Math.max(-POSICION_TECNICO_MAX_MM, ent(x)))) as Vec3;
  const giroDecimas = v.giroDecimas.map((x) => normalizarGiroDecimas(ent(x))) as Vec3;
  const valores: ValoresTecnicos = { posicionMm, giroDecimas };
  if (v.tamanoMm) valores.tamanoMm = v.tamanoMm.map((x) => Math.min(Math.round(tMax), Math.max(Math.round(tMin), ent(x)))) as Vec3;
  if (v.escalaPct !== undefined) valores.escalaPct = Math.min(ESCALA_TECNICO_MAX_PCT, Math.max(ESCALA_TECNICO_MIN_PCT, ent(v.escalaPct)));
  const distinto = (a: readonly number[], b: readonly number[]) => a.some((x, i) => x !== b[i]);
  const cambiados: ('posicionMm' | 'giroDecimas' | 'tamanoMm' | 'escalaPct')[] = [];
  if (distinto(v.posicionMm, posicionMm)) cambiados.push('posicionMm');
  if (distinto(v.giroDecimas, giroDecimas)) cambiados.push('giroDecimas');
  if (v.tamanoMm && distinto(v.tamanoMm, valores.tamanoMm!)) cambiados.push('tamanoMm');
  if (v.escalaPct !== undefined && v.escalaPct !== valores.escalaPct) cambiados.push('escalaPct');
  return { valores, cambiados };
}

/** Los valores del modo técnico, ya acotados, en las unidades del grafo: posición y tamaño en m, giro en grados, escala como factor (1 = 100 %). Pura. */
export function tecnicoAGrafo(v: ValoresTecnicos, rangos: { tamanoMm?: [number, number] } = {}): { posicion: Vec3; rotacion: Vec3; tamanoM?: Vec3; factorEscala?: number } {
  const { valores } = acotarValoresTecnicos(v, rangos);
  const r: { posicion: Vec3; rotacion: Vec3; tamanoM?: Vec3; factorEscala?: number } = {
    posicion: valores.posicionMm.map((x) => x / 1000) as Vec3,
    rotacion: valores.giroDecimas.map((x) => x / 10) as Vec3,
  };
  if (valores.tamanoMm) r.tamanoM = valores.tamanoMm.map((x) => x / 1000) as Vec3;
  if (valores.escalaPct !== undefined) r.factorEscala = valores.escalaPct / 100;
  return r;
}

/** Lo que muestra el modo técnico para una pose del grafo (m y grados), redondeado a mm y décimas. Pura. */
export function grafoATecnico(pose: { posicion: Vec3; rotacion: Vec3; tamanoM?: Vec3 }): ValoresTecnicos {
  const r: ValoresTecnicos = {
    posicionMm: pose.posicion.map((x) => Math.round(x * 1000) || 0) as Vec3,
    giroDecimas: pose.rotacion.map((x) => normalizarGiroDecimas(x * 10)) as Vec3,
  };
  if (pose.tamanoM) r.tamanoMm = pose.tamanoM.map((x) => Math.round(x * 1000) || 0) as Vec3;
  return r;
}

// — El gizmo —

/** Lo que hace un asa: mover a lo largo de un eje, girar alrededor de él, estirar por una cara, o arrastrar sobre el suelo (X y Z a la vez). */
export type ModoGizmo = 'mover' | 'girar' | 'estirar';
export type EjeGizmo = 'x' | 'y' | 'z';

/**
 * Las asas del gizmo (`Gizmo.md` § Forma). Flecha: lado + del eje; cubo: lado −; anillo: giro; disco: el centro.
 * BL-T11-ASAS (`Gizmo.md` v4, desvío 6 de BL-T11-ARREGLOS, aditivo): `asaN` lleva la cara por su normal con Extruir o Hueco abiertos; `asaB` ensancha el
 * bisel desde su arista. No van en `ASAS_GIZMO` (el gizmo de siempre) sino en `ASAS_OPERACION`: solo salen con esa operación abierta en Modelar · Malla.
 */
export type IdAsa = 'flechaX' | 'flechaY' | 'flechaZ' | 'cuboX' | 'cuboY' | 'cuboZ' | 'anilloX' | 'anilloY' | 'anilloZ' | 'disco' | 'asaN' | 'asaB';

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

/**
 * BL-T11-ASAS: las asas de una operación de Modelar · Malla (`Gizmo.md` v4). Sin eje del vehículo (`eje` null): su dirección la da `EstadoGizmo.direccionAsa`
 * (la normal de la cara, o hacia afuera desde la arista del bisel). Se arrastran de a `PASO_ASA_OPERACION_MM` y mueven el mismo campo que la hoja y las
 * flechas (Extruir: Largo; Hueco: Hondo; Bisel: Ancho).
 */
export const ASAS_OPERACION: readonly AsaGizmo[] = [
  { id: 'asaN', modo: 'estirar', eje: null, signo: 1, clave: 'N', etiqueta: 'Llevar la cara por su normal' },
  { id: 'asaB', modo: 'estirar', eje: null, signo: 1, clave: 'B', etiqueta: 'Ensanchar el bisel' },
];

/** ¿Es un asa de operación (N o B) y no del gizmo de siempre? */
export function esAsaOperacion(id: IdAsa): id is 'asaN' | 'asaB' {
  return id === 'asaN' || id === 'asaB';
}

/** El paso de las asas N y B al arrastrar, en mm (las flechas siguen de a 10 mm, `PASO_TECLA_OPERACION_MM` de Modelar). */
export const PASO_ASA_OPERACION_MM = 1;

export function asaPorId(id: IdAsa): AsaGizmo {
  return ASAS_GIZMO.find((a) => a.id === id) ?? ASAS_OPERACION.find((a) => a.id === id)!;
}

/** Qué transforma el gizmo (`data-modo` de `.bl-gizmo`): G1 pieza, G2 grupo (lo unido o varias), G3 colocar una pieza nueva, G4 un punto. */
export type ObjetivoGizmo = 'pieza' | 'grupo' | 'colocar' | 'punto';

/** Paso de mover una pieza, un grupo y estirar con el gizmo y con las flechas, en m: la celda de la grilla (`CELDA_M`, D-49). */
export const PASO_GIZMO_M = CELDA_M;
/** F17 (D-148): el paso de mover dentro de la mesa de detalle, en m: el de la cuadrícula fina (`PASO_CUADRICULA_FINO_M`). */
export const PASO_MOVER_MESA_M = PASO_CUADRICULA_FINO_M;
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
  /**
   * BL-T11-ASAS (aditivo): con `asaN` o `asaB` en `asas`, hacia dónde apunta el asa desde el pivote: vector unitario en el marco del vehículo (la normal de la
   * cara, o hacia afuera desde la arista). Ausente en el gizmo de siempre.
   */
  direccionAsa?: Vec3;
}

/** El estado en reposo para lo elegido, con el pivote que da el editor. null con «nada». `pasoPiezaM` (F17): el paso de mover una pieza dentro de la mesa. */
export function gizmoEnReposo(
  seleccion: Seleccion,
  grafo: GrafoVehiculo,
  catalogo: FuenteCatalogo,
  pivote: EstadoGizmo['pivote'],
  op: { colocando?: boolean; pasoGrupoM?: number; pasoGiroGrupoGrados?: number; pasoPuntoM?: number; pasoPiezaM?: number } = {},
): EstadoGizmo | null {
  const v = asasDelGizmo(seleccion, grafo, catalogo, op.colocando);
  if (!v) return null;
  const pasoM = v.objetivo === 'grupo' ? (op.pasoGrupoM === undefined ? PASO_MOVER_GRUPO_POR_DEFECTO_M : (acotarPasoMoverM(op.pasoGrupoM) ?? PASO_MOVER_GRUPO_POR_DEFECTO_M)) : v.objetivo === 'punto' ? (op.pasoPuntoM ?? PASO_PUNTO_GRILLA_M) : (op.pasoPiezaM ?? PASO_GIZMO_M);
  const pasoGrados = v.objetivo === 'grupo' ? Math.min(GIRO_GRUPO_MAX_GRADOS, Math.max(GIRO_GRUPO_MIN_GRADOS, op.pasoGiroGrupoGrados ?? PASO_GIRO_GRADOS)) : PASO_GIRO_GRADOS;
  return { objetivo: v.objetivo, asas: v.asas, activa: null, modo: null, foco: null, pivote, pasoM, pasoGrados, arrastre: null, lectura: null };
}

/** El asa que sigue (o la anterior) al recorrer con Tab (o Mayús + Tab) entre las visibles; desde ninguna, la primera (o la última). */
export function asaVecina(asas: readonly IdAsa[], actual: IdAsa | null, sentido: 1 | -1): IdAsa | null {
  if (asas.length === 0) return null;
  const orden = [...ASAS_GIZMO, ...ASAS_OPERACION].map((a) => a.id).filter((id) => asas.includes(id));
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
