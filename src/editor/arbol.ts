// Nodo `arbol-piezas` (F20, D-188, contrato visual `ArbolPiezas.md`): del vehículo a las filas del árbol. No guarda nada: qué está abierto y qué se busca lo trae quien lo dibuja
// (`src/ui/arbol.ts`), y lo elegido y lo oculto siguen siendo de `EditorSeleccion` y de `ctx.ver`. Puro.
import type { Uid } from '../contratos/comunes';
import { nombresDePiezas } from '../contratos/nombres';
import type { GrafoVehiculo, PiezaColocada } from '../contratos/vehiculo';
import type { BuscarDef } from '../vehiculo/geometria';
import { estadoDeRelaciones } from '../relaciones/resolver';
import { piezasSinUnir } from '../vehiculo/unido';
import { nombreCortoDeTipo } from './conectores/nombres';
import { libertadDe, medidaEnTexto, nombreDeRelacion, NOTA_DE_ESTADO } from './relacionar';

export type ClaseFila = 'raiz' | 'conjunto' | 'iguales' | 'pieza' | 'relaciones' | 'relacion';

export interface NodoArbol {
  /** Estable mientras exista: sirve para recordar qué está abierto. */
  clave: string;
  clase: ClaseFila;
  /** Lo puede haber escrito otra persona: se muestra como texto, nunca como HTML. */
  nombre: string;
  /** El tipo de la pieza (o de las iguales); null en lo demás. */
  tipo: string | null;
  /** Todas las piezas de dentro; en una relación, la que se movió para cumplirla. */
  uids: readonly Uid[];
  /** Cuántas piezas; en «Relaciones», cuántas relaciones. */
  cuantas: number;
  /** Lo que le pasa, en una palabra: «suelta» o «le falta» en una pieza, «apagada», «movida» o «perdida» en una relación. Sin nada, está bien. */
  nota?: string;
  hijos: readonly NodoArbol[];
  padre: NodoArbol | null;
}

export interface FilaArbol {
  nodo: NodoArbol;
  /** 0 es la raíz y «Relaciones». */
  nivel: number;
  abierta: boolean;
}

export const CLAVE_RAIZ = 'raiz';
export const CLAVE_RELACIONES = 'relaciones';

/** «Pistón» → «Pistones», «Rueda de tren» → «Ruedas de tren». Cambia las palabras de antes de la primera preposición. */
export function enPlural(nombre: string): string {
  const partes = nombre.split(' ');
  const corte = partes.findIndex((p) => /^(de|del|con|para|en|a|sin|por)$/i.test(p));
  const una = (p: string): string => {
    if (/^\d|^[A-Z0-9]+$|[sx]$/.test(p)) return p;
    if (/[aeiouáéó]$/i.test(p)) return `${p}s`;
    if (/z$/i.test(p)) return `${p.slice(0, -1)}ces`;
    return `${p.replace(/[áéíóú](?=n$)/, (v) => 'aeiou'['áéíóú'.indexOf(v)]!)}es`;
  };
  return partes.map((p, i) => (corte >= 0 && i >= corte ? p : una(p))).join(' ');
}

/** Lo que hace distinta a una pieza de otra de su tipo: todo menos quién es, dónde está y a qué está pegada. */
function firmaDe(p: PiezaColocada): string {
  let f = p.tipo;
  for (const k of Object.keys(p).sort() as (keyof PiezaColocada)[]) {
    if (k === 'uid' || k === 'tipo' || k === 'posicion' || k === 'rotacion' || k === 'enGrilla' || k === 'nombre' || k === 'conjunto' || k === 'soldadura' || k === 'gemela' || k === 'dano' || p[k] === undefined) continue;
    f += `|${k}:${JSON.stringify(p[k])}`;
  }
  return f;
}

/** El árbol entero: la raíz (el vehículo) con sus conjuntos y sus piezas sueltas, y «Relaciones» al final. Vacío sin piezas. */
export function arbolDe(grafo: Readonly<GrafoVehiculo>, def: BuscarDef): NodoArbol[] {
  if (!grafo.piezas.length) return [];
  const nombres = nombresDePiezas(grafo as GrafoVehiculo, def);
  const porTipo = new Map<string, number>();
  for (const p of grafo.piezas) porTipo.set(p.tipo, (porTipo.get(p.tipo) ?? 0) + 1);
  const deTipo = (tipo: string) => nombreCortoDeTipo(def(tipo)?.nombre ?? tipo);
  // Una sola de su tipo va sin número: «Cigüeñal», no «Cigüeñal 1».
  const nombreDe = (p: PiezaColocada) => (p.nombre ? nombres.get(p.uid)! : porTipo.get(p.tipo) === 1 ? deTipo(p.tipo) : nombreCortoDeTipo(nombres.get(p.uid)!));

  const nodo = (clave: string, clase: ClaseFila, nombre: string, tipo: string | null, piezas: readonly PiezaColocada[], padre: NodoArbol | null): NodoArbol => ({ clave, clase, nombre, tipo, uids: piezas.map((p) => p.uid), cuantas: piezas.length, hijos: [], padre });
  const notas = notasDePiezas(grafo, def);
  const hoja = (p: PiezaColocada, padre: NodoArbol): NodoArbol => {
    const n = nodo(`p:${p.uid}`, 'pieza', nombreDe(p), p.tipo, [p], padre);
    const nota = notas.get(p.uid);
    return nota ? { ...n, nota } : n;
  };
  const hojas = (piezas: readonly PiezaColocada[], padre: NodoArbol, donde: string): NodoArbol[] => {
    const grupos = new Map<string, PiezaColocada[]>();
    for (const p of piezas) {
      const f = firmaDe(p);
      const g = grupos.get(f);
      if (g) g.push(p);
      else grupos.set(f, [p]);
    }
    return [...grupos].map(([firma, de]) => {
      if (de.length === 1) return hoja(de[0]!, padre);
      const g = nodo(`i:${donde}:${firma}`, 'iguales', enPlural(deTipo(de[0]!.tipo)), de[0]!.tipo, de, padre);
      return { ...g, get hijos() {
        return hijosDe(this, de);
      } };
    });
  };
  // Las de dentro de «Pistones ×8» se arman una vez, al pedirlas.
  const armadas = new Map<string, NodoArbol[]>();
  const hijosDe = (g: NodoArbol, de: readonly PiezaColocada[]): NodoArbol[] => {
    let h = armadas.get(g.clave);
    if (!h) armadas.set(g.clave, (h = de.map((p) => hoja(p, g))));
    return h;
  };

  const porConjunto = new Map<string, PiezaColocada[]>((grafo.conjuntos ?? []).map((c) => [c.id, []]));
  const sueltas: PiezaColocada[] = [];
  for (const p of grafo.piezas) (p.conjunto !== undefined && porConjunto.get(p.conjunto) ? porConjunto.get(p.conjunto)! : sueltas).push(p);

  const raiz = nodo(CLAVE_RAIZ, 'raiz', grafo.nombre.trim() || 'Vehículo', null, grafo.piezas, null);
  const conjuntos = (grafo.conjuntos ?? []).filter((c) => porConjunto.get(c.id)!.length).map((c) => {
    const n = nodo(`c:${c.id}`, 'conjunto', c.nombre, null, porConjunto.get(c.id)!, raiz);
    n.hijos = hojas(porConjunto.get(c.id)!, n, c.id);
    return n;
  });
  raiz.hijos = [...conjuntos, ...hojas(sueltas, raiz, '')];
  return [raiz, nodoRelaciones(grafo, def)];
}

/** «Relaciones» y sus filas: tocar una elige la pieza que se movió para cumplirla. No va en `uids` del nodo: tocar «Relaciones» no elige nada. */
function nodoRelaciones(grafo: Readonly<GrafoVehiculo>, def: BuscarDef): NodoArbol {
  const relaciones = grafo.relaciones ?? [];
  const n: NodoArbol = { clave: CLAVE_RELACIONES, clase: 'relaciones', nombre: 'Relaciones', tipo: null, uids: [], cuantas: relaciones.length, hijos: [], padre: null };
  if (!relaciones.length) return n;
  const estados = estadoDeRelaciones(grafo, def, relaciones);
  n.hijos = relaciones.map((r): NodoArbol => {
    const medida = medidaEnTexto(r);
    const nota = NOTA_DE_ESTADO[estados.get(r.id)!];
    return { clave: `r:${r.id}`, clase: 'relacion', nombre: `${nombreDeRelacion(grafo, def, r)}${medida ? ` · ${medida}` : ''}`, tipo: null, uids: [r.a.pieza], cuantas: 1, hijos: [], padre: n, ...(nota ? { nota } : {}) };
  });
  return n;
}

/** «suelta» o «le falta», solo en un vehículo con relaciones: sin ellas el árbol es el de siempre. */
function notasDePiezas(grafo: Readonly<GrafoVehiculo>, def: BuscarDef): Map<Uid, string> {
  const notas = new Map<Uid, string>();
  if (!grafo.relaciones?.length) return notas;
  for (const u of piezasSinUnir(grafo, def)) {
    const { total } = libertadDe(grafo, def, u);
    if (total > 0) notas.set(u, total === 6 ? 'suelta' : 'le falta');
  }
  return notas;
}

/** Como se compara al buscar: sin acentos, en minúsculas y con los espacios juntos. */
export const paraBuscar = (t: string): string => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * Las filas que salen, de arriba abajo. Sin buscar, lo de dentro sale si está en `abiertas`. Buscando, sale lo que cuadra con el camino hasta ello abierto; de un conjunto o unas iguales
 * que cuadran por su nombre sale su fila, y se abre con la flecha. Vacío: nada cuadra.
 */
export function filasDe(arbol: readonly NodoArbol[], abiertas: ReadonlySet<string>, texto = ''): FilaArbol[] {
  const filas: FilaArbol[] = [];
  const busca = paraBuscar(texto);
  const poner = (n: NodoArbol, nivel: number): void => {
    const abierta = n.hijos.length > 0 && abiertas.has(n.clave);
    filas.push({ nodo: n, nivel, abierta });
    if (abierta) for (const h of n.hijos) poner(h, nivel + 1);
  };
  if (!busca) {
    for (const n of arbol) poner(n, 0);
    return filas;
  }
  const cuadra = (n: NodoArbol): boolean => paraBuscar(n.nombre).includes(busca);
  /** Pone lo que cuadra dentro de `n` y dice si algo salió. */
  const buscar = (n: NodoArbol, nivel: number): boolean => {
    if (n.clase !== 'raiz' && cuadra(n)) return poner(n, nivel), true;
    const lugar = filas.length;
    filas.push({ nodo: n, nivel, abierta: true });
    let algo = false;
    for (const h of n.hijos) algo = buscar(h, nivel + 1) || algo;
    if (!algo) filas.length = lugar;
    return algo;
  };
  for (const n of arbol) if (n.clase !== 'relaciones') buscar(n, 0);
  return filas;
}

/** `todo`: lo de esa fila está elegido entero; `parte`: algo de dentro. */
export type MarcaFila = 'todo' | 'parte' | null;
export function marcaDe(n: NodoArbol, elegidas: ReadonlySet<Uid>): MarcaFila {
  if (!elegidas.size || !n.uids.length) return null;
  let van = 0;
  for (const u of n.uids) if (elegidas.has(u)) van++;
  return van === 0 ? null : van === n.uids.length ? 'todo' : 'parte';
}

/** La fila que mejor dice lo elegido: la que lo tiene entero y nada más o, si no la hay, la de su primera pieza. null si no está en el árbol. */
export function nodoDe(arbol: readonly NodoArbol[], elegidas: readonly Uid[]): NodoArbol | null {
  if (!elegidas.length) return null;
  const son = new Set(elegidas);
  let mejor: NodoArbol | null = null;
  const bajar = (n: NodoArbol): boolean => {
    const m = marcaDe(n, son);
    if (!m) return false;
    if (n.uids.length === son.size && m === 'todo') return (mejor = n), true;
    if (n.clase === 'pieza') {
      if (!mejor && n.uids[0] === elegidas[0]) mejor = n;
      return false;
    }
    return n.hijos.some(bajar);
  };
  arbol.some(bajar);
  return mejor;
}

/** Las claves de lo que hay que abrir para ver esa fila. */
export function caminoHasta(n: NodoArbol): string[] {
  const claves: string[] = [];
  for (let p = n.padre; p; p = p.padre) claves.push(p.clave);
  return claves;
}

/** Dónde está lo elegido: el nombre de lo más chico que lo contiene entero sin ser ello mismo. null si es todo el vehículo. */
export function dondeEsta(arbol: readonly NodoArbol[], elegidas: readonly Uid[]): string | null {
  const son = new Set(elegidas);
  let donde: string | null = null;
  const bajar = (n: NodoArbol): void => {
    if (n.uids.length <= son.size || !elegidas.every((u) => n.uids.includes(u))) return;
    donde = n.nombre;
    n.hijos.forEach(bajar);
  };
  arbol.forEach(bajar);
  return donde;
}

/** Lo que queda elegido al tocar una fila: sola, la elige o, si ya era lo elegido, la suelta; sumando, la suma o la quita. */
export function alTocarFila(n: NodoArbol, elegidas: readonly Uid[], sumar: boolean): Uid[] {
  const son = new Set(elegidas);
  const entera = n.uids.length > 0 && n.uids.every((u) => son.has(u));
  if (!sumar) return entera && son.size === n.uids.length ? [] : [...n.uids];
  const suyas = new Set(n.uids);
  return entera ? elegidas.filter((u) => !suyas.has(u)) : [...elegidas, ...n.uids.filter((u) => !son.has(u))];
}
