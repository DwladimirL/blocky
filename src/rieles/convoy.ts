// Nodo `rieles` (D-76, F8 tanda 4, BL-T8-ENGANCHE): el convoy de la prueba. Varias creaciones guardadas aparte (una locomotora y sus vagones, opción 4b)
// van a la misma vía como **un solo grafo copia** (PA-18): cada creación es una copia de su plano (D-11: ningún plano cambia), con los uid de sus piezas
// con el prefijo de su creación para que no choquen. Entre creaciones no hay ninguna `Union`: el enganche lo crea la física como una unión propia de la prueba.
// Puro (sin Rapier ni DOM). General (criterio 13, RD-30): nada aquí sabe de un tren de ejemplo.
import type { Uid } from '../contratos/comunes';
import type { ConvoyEnVia, CreacionEnVia, EngancheCreaciones, PosicionEnVia, ViaPreparada } from '../contratos/rieles';
import { avanzarEnVia, FUERZA_ENGANCHE_DEFECTO_N } from '../contratos/rieles';
import type { GrafoVehiculo } from '../contratos/vehiculo';

/** Separador entre el id de la creación y el uid de la pieza en el grafo del convoy. */
export const SEPARADOR_CREACION = '/';

/**
 * El prefijo de los uid de una creación en el grafo del convoy. La primera (la que se maneja) no lleva prefijo: así su lógica (D-38), que cita sus piezas
 * por uid, su HUD y su diagnóstico siguen igual que con ella sola.
 */
export function prefijoCreacion(convoy: ConvoyEnVia, creacion: string): string {
  return convoy.creaciones[0]?.id === creacion ? '' : `${creacion}${SEPARADOR_CREACION}`;
}

/** El grafo del convoy y de qué creación es cada pieza. */
export interface GrafoConvoy {
  grafo: GrafoVehiculo;
  /** La creación (`CreacionEnVia.id`) de cada pieza del grafo. */
  creacionDe: Map<Uid, string>;
  /** Las piezas de cada creación, en el orden del convoy. */
  piezasDe: Map<string, Uid[]>;
}

/** Una copia del grafo con cada uid (piezas, uniones, cables, controles, soldaduras y nombres) con `prefijo`. Sin prefijo, una copia tal cual. */
export function grafoConPrefijo(grafo: GrafoVehiculo, prefijo: string): GrafoVehiculo {
  const g = structuredClone(grafo);
  if (!prefijo) return g;
  const p = (uid: Uid) => prefijo + uid;
  for (const x of g.piezas) {
    x.uid = p(x.uid);
    if (x.soldadura) x.soldadura = p(x.soldadura);
    if (x.nombre) x.nombre = `${prefijo}${x.nombre}`;
    // Una caja armada se reconoce por su conjunto (D-177): con el mismo id en dos creaciones, sus piezas se mezclarían.
    if (x.conjunto) x.conjunto = p(x.conjunto);
  }
  for (const c of g.conjuntos ?? []) c.id = p(c.id);
  for (const u of g.uniones) {
    u.uid = p(u.uid);
    u.a.pieza = p(u.a.pieza);
    u.b.pieza = p(u.b.pieza);
  }
  for (const x of g.giros ?? []) {
    x.uid = p(x.uid);
    x.a.pieza = p(x.a.pieza);
    x.b.pieza = p(x.b.pieza);
  }
  for (const c of g.cables) {
    c.uid = p(c.uid);
    c.desde = p(c.desde);
    c.hasta = p(c.hasta);
  }
  for (const c of g.controles) c.pieza = p(c.pieza);
  if (g.anclaBanco) g.anclaBanco = p(g.anclaBanco);
  // La lógica del jugador corre solo en la creación que se maneja (la primera, sin prefijo): las demás van sin ella.
  delete g.logica;
  // Las relaciones (F22) son de armar: la prueba no las usa.
  delete g.relaciones;
  return g;
}

/**
 * Arma el grafo de la prueba con todas las creaciones del convoy (PA-18). `taller`: el grafo que está en el taller (para la creación con `plano: null`);
 * `plano(id)`: el grafo de un plano guardado, o null si no existe (entonces el convoy no se arma: lo dice `erroresConvoy`). Cada creación es una copia: ni el
 * taller ni ningún plano cambian (D-11). El nombre es el de la primera.
 */
export function armarGrafoConvoy(convoy: ConvoyEnVia, taller: GrafoVehiculo, plano: (id: string) => GrafoVehiculo | null): GrafoConvoy {
  const creacionDe = new Map<Uid, string>();
  const piezasDe = new Map<string, Uid[]>();
  const partes: GrafoVehiculo[] = [];
  for (const c of convoy.creaciones) {
    const base = c.plano === null ? taller : plano(c.plano);
    if (!base) throw new Error(`el plano «${c.plano}» de «${c.id}» no existe`);
    const g = grafoConPrefijo(base, prefijoCreacion(convoy, c.id));
    for (const x of g.piezas) {
      if (creacionDe.has(x.uid)) throw new Error(`la pieza «${x.uid}» de «${c.id}» choca con otra del convoy`);
      creacionDe.set(x.uid, c.id);
    }
    piezasDe.set(
      c.id,
      g.piezas.map((x) => x.uid),
    );
    partes.push(g);
  }
  const primera = partes[0]!;
  const grafo: GrafoVehiculo = {
    nombre: primera.nombre,
    piezas: partes.flatMap((g) => g.piezas),
    uniones: partes.flatMap((g) => g.uniones),
    cables: partes.flatMap((g) => g.cables),
    controles: partes.flatMap((g) => g.controles),
  };
  const giros = partes.flatMap((g) => g.giros ?? []);
  if (giros.length) grafo.giros = giros;
  const conjuntos = partes.flatMap((g) => g.conjuntos ?? []);
  if (conjuntos.length) grafo.conjuntos = conjuntos;
  if (primera.irrompible) grafo.irrompible = true;
  if (primera.logica) grafo.logica = primera.logica;
  return { grafo, creacionDe, piezasDe };
}

/** Lo que el armado en fila necesita de cada creación elegida: su plano y lo que ocupa delante y detrás de su origen a lo largo de su +Z, en m. */
export interface CreacionElegida {
  id: string;
  plano: string | null;
  atrasM: number;
  adelanteM: number;
}

/** Espacio entre dos creaciones puestas en fila, en m: menos que `DISTANCIA_ENGANCHE_M`, así quedan enganchadas al empezar. */
export const HUECO_FILA_M = 0.15;

/**
 * Pone las creaciones elegidas en fila sobre la vía, una detrás de otra desde `inicio` (la primera, la que se maneja, va adelante), y las engancha en orden
 * (`atras` de una con `delante` de la siguiente, con `fuerzaMaxN`). Lo usa la pantalla del convoy para armar `EscenarioMundo.convoy`. null si alguna cae
 * fuera de la vía (la vía es más corta que el tren).
 */
export function convoyEnFila(prep: ViaPreparada, inicio: PosicionEnVia, elegidas: CreacionElegida[], fuerzaMaxN = FUERZA_ENGANCHE_DEFECTO_N): ConvoyEnVia | null {
  // En una vía cerrada no hay final: un tren más largo que la vía se encimaría consigo mismo.
  const largoTren = elegidas.reduce((s, e) => s + e.atrasM + e.adelanteM + HUECO_FILA_M, 0);
  const largoVia = [...prep.largos.values()].reduce((s, x) => s + x, 0);
  if (largoTren > largoVia) return null;
  const creaciones: CreacionEnVia[] = [];
  let pos = inicio;
  for (let i = 0; i < elegidas.length; i++) {
    const e = elegidas[i]!;
    if (i > 0) {
      const ant = elegidas[i - 1]!;
      const r = avanzarEnVia(prep, pos, -(ant.atrasM + HUECO_FILA_M + e.adelanteM));
      if (r.finDeVia) return null;
      pos = r.posicion;
    }
    creaciones.push({ id: e.id, plano: e.plano, inicio: { ...pos } });
  }
  const enganches: EngancheCreaciones[] = [];
  for (let i = 1; i < creaciones.length; i++) {
    enganches.push({ id: `g${i}`, a: { creacion: creaciones[i - 1]!.id, lado: 'atras' }, b: { creacion: creaciones[i]!.id, lado: 'delante' }, fuerzaMaxN });
  }
  return { creaciones, enganches };
}

/**
 * Las creaciones unidas a `desde` por enganches enganchados (la cadena entera, por los dos lados), con ella incluida. `enganchado(id)`: si ese enganche está
 * enganchado en este paso.
 */
export function cadenaEnganchada(convoy: ConvoyEnVia, desde: string, enganchado: (id: string) => boolean): Set<string> {
  const vistas = new Set<string>([desde]);
  for (let cambio = true; cambio; ) {
    cambio = false;
    for (const g of convoy.enganches) {
      if (!enganchado(g.id)) continue;
      const [a, b] = [g.a.creacion, g.b.creacion];
      if (vistas.has(a) !== vistas.has(b)) {
        vistas.add(vistas.has(a) ? b : a);
        cambio = true;
      }
    }
  }
  return vistas;
}

/** El nombre de un enganche para la pantalla: «Locomotora → Vagón». `nombre(creacion)`: el nombre de cada creación (el de su plano). */
export function nombreEnganche(g: EngancheCreaciones, nombre: (creacion: string) => string): string {
  return `${nombre(g.a.creacion)} → ${nombre(g.b.creacion)}`;
}
