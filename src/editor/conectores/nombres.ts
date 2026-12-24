// Nodo `encaje-conectores` (F16): cómo se llama en palabras cada sitio del encaje («agujero 4 de la Viga»). Puro.
import type { Uid } from '../../contratos/comunes';
import { nombrePieza } from '../../contratos/nombres';
import type { GrafoVehiculo } from '../../contratos/vehiculo';
import type { BuscarDef } from '../../vehiculo/geometria';
import type { CaraPuesta, PasantePuesto } from './puestos';

/** Las que no siguen la regla de la «a» final. */
const FEMENINAS = /^(hélice|suspensión|transmisión|base|parte|nave|torre)\b/i;
const MASCULINAS = /^(mapa|sistema|día|tranvía)\b/i;

/** ¿El nombre va con «la»? Por la última letra de su primera palabra; un nombre propio del jugador también. */
export function esFemenino(nombre: string): boolean {
  const n = nombre.trim();
  if (MASCULINAS.test(n)) return false;
  return FEMENINAS.test(n) || /^\p{L}+(a|ión|dad)(\s|$)/iu.test(n);
}

/** «la Viga», «el Bloque»; con `de`: «de la Viga», «del Bloque». */
export function conArticulo(nombre: string, de = false): string {
  if (esFemenino(nombre)) return `${de ? 'de la' : 'la'} ${nombre}`;
  return `${de ? 'del' : 'el'} ${nombre}`;
}

export const nombreCortoDeTipo = (nombre: string): string => nombre.replace(/ con agujeros/i, '');

/** El nombre corto de una pieza puesta: el suyo si lo tiene; si no, el del catálogo sin su apellido («Viga con agujeros» es «Viga»), con número solo si hay varias. */
export function nombreCortoDe(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid): string {
  const p = grafo.piezas.find((x) => x.uid === uid);
  if (p?.nombre) return p.nombre;
  const unica = !!p && grafo.piezas.every((x) => x.uid === uid || x.tipo !== p.tipo);
  return nombreCortoDeTipo(unica ? (def(p.tipo)?.nombre ?? p.tipo) : nombrePieza(grafo, uid, def));
}

const CON_NOMBRE: Record<string, string> = { apoyo: 'apoyo', pie: 'agujero de abajo', cabeza: 'agujero de arriba' };

export function nombreDeConector(grafo: GrafoVehiculo, def: BuscarDef, c: PasantePuesto): string {
  const de = conArticulo(nombreCortoDe(grafo, def, c.pieza), true);
  // F17: en palabras del jugador, la camisa es el cilindro y el émbolo, el pistón.
  if (c.clase === 'camisa') return `cilindro ${de}`;
  if (c.clase === 'embolo') return `costado ${de}`;
  if (c.clase !== 'agujero') return `${c.clase} ${de}`;
  // F17: los agujeros con nombre propio del motor (el apoyo del bloque, el pie y la cabeza de la biela).
  if (!c.id.startsWith('agujero-')) return `${CON_NOMBRE[c.id] ?? 'agujero'} ${de}`;
  const n = Number(c.id.slice('agujero-'.length));
  const d = def(grafo.piezas.find((x) => x.uid === c.pieza)?.tipo ?? '');
  // Una pieza con un solo agujero (un engranaje) no lo numera.
  return d?.agujeros && d.acople ? `agujero ${de}` : `agujero ${n + 1} ${de}`;
}

const LADOS: [number, string][] = [
  [0, 'izquierda'],
  [1, 'arriba'],
  [2, 'adelante'],
];
const CONTRARIO: Record<string, string> = { izquierda: 'derecha', arriba: 'abajo', adelante: 'atrás' };

/** «cara de arriba del Bloque», por hacia dónde mira en el vehículo. */
export function nombreDeCara(grafo: GrafoVehiculo, def: BuscarDef, c: CaraPuesta): string {
  const n = c.normal;
  const [i, lado] = LADOS.reduce((a, b) => (Math.abs(n.getComponent(b[0])) > Math.abs(n.getComponent(a[0])) + 1e-6 ? b : a));
  return `cara de ${n.getComponent(i) > 0 ? lado : CONTRARIO[lado]} ${conArticulo(nombreCortoDe(grafo, def, c.pieza), true)}`;
}
