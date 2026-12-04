// Nodo `render-escena` (BL-VR-4): las vistas exactas del taller (frente, atrás, izquierda, derecha, arriba, abajo) y el encuadre de lo elegido.
// Puro (solo vectores de Three.js): se prueba en Node. Ejes del vehículo: X a la izquierda, Y arriba, Z adelante.
import { Box3, Vector3 } from 'three';

export type IdVista = 'frente' | 'atras' | 'izquierda' | 'derecha' | 'arriba' | 'abajo';

export interface DefVista {
  id: IdVista;
  /** «Frente», «Atrás»… como se lee en el botón y en el rótulo. */
  nombre: string;
  /** La tecla que la pone (fila de arriba o teclado numérico). */
  tecla: string;
  /** Hacia dónde está la cámara mirada desde el centro (de ahí mira hacia el centro). Arriba y abajo llevan una pizca de Z para que el frente quede arriba en pantalla. */
  direccion: Vector3;
  /** El plano de la rejilla que se dibuja detrás de lo que se ve: el de la vista, con la normal en este eje. */
  ejeRejilla: 'x' | 'y' | 'z';
}

/** Lo que se inclina la cámara de arriba y de abajo para que el frente del vehículo (+Z) quede arriba en la pantalla, en m por m (≈ 0,06°). */
const PIZCA = 1e-3;

export const VISTAS: readonly DefVista[] = [
  { id: 'frente', nombre: 'Frente', tecla: '1', direccion: new Vector3(0, 0, 1), ejeRejilla: 'z' },
  { id: 'atras', nombre: 'Atrás', tecla: '2', direccion: new Vector3(0, 0, -1), ejeRejilla: 'z' },
  // La izquierda del vehículo es +X: la vista izquierda mira su lado izquierdo, desde +X.
  { id: 'izquierda', nombre: 'Izquierda', tecla: '3', direccion: new Vector3(1, 0, 0), ejeRejilla: 'x' },
  { id: 'derecha', nombre: 'Derecha', tecla: '4', direccion: new Vector3(-1, 0, 0), ejeRejilla: 'x' },
  { id: 'arriba', nombre: 'Arriba', tecla: '5', direccion: new Vector3(0, 1, -PIZCA).normalize(), ejeRejilla: 'y' },
  { id: 'abajo', nombre: 'Abajo', tecla: '6', direccion: new Vector3(0, -1, PIZCA).normalize(), ejeRejilla: 'y' },
];

export function vistaPorId(id: IdVista): DefVista {
  return VISTAS.find((v) => v.id === id)!;
}

/** El radio de la esfera que envuelve la caja, en m (al menos 0,25 m: una pieza chica no queda pegada a la lente). */
export function radioDe(caja: Box3): number {
  if (caja.isEmpty()) return 0.25;
  return Math.max(0.25, caja.getSize(new Vector3()).length() / 2);
}

/**
 * A qué distancia poner una cámara en perspectiva para que una esfera de ese radio entre entera en la pantalla, con un margen (1,25 = un 25 % de aire).
 * `campoVerticalGrados` es el de la cámara y `aspecto` el ancho entre el alto: manda el lado más angosto.
 */
export function distanciaParaEncuadrar(radioM: number, campoVerticalGrados: number, aspecto: number, margen = 1.25): number {
  const v = (campoVerticalGrados * Math.PI) / 360;
  const h = Math.atan(Math.tan(v) * Math.max(aspecto, 1e-3));
  return (radioM * margen) / Math.sin(Math.min(v, h));
}

/** El medio alto de la cámara ortográfica para que la caja entre entera vista desde esa dirección, en m, con el mismo margen. */
export function medioAltoOrtografico(caja: Box3, vista: DefVista, aspecto: number, margen = 1.25): number {
  if (caja.isEmpty()) return 2;
  const t = caja.getSize(new Vector3());
  // En pantalla: lo ancho y lo alto de la caja según desde dónde se mira.
  const [ancho, alto] = vista.ejeRejilla === 'z' ? [t.x, t.y] : vista.ejeRejilla === 'x' ? [t.z, t.y] : [t.x, t.z];
  return Math.max(0.3, (Math.max(alto, ancho / Math.max(aspecto, 1e-3)) / 2) * margen);
}

/** Dónde va la rejilla de la vista: pegada a la caja por detrás (del lado opuesto a la cámara), en el eje de la vista. Arriba y abajo usan la del suelo. */
export function posicionRejilla(caja: Box3, vista: DefVista): Vector3 | null {
  if (vista.ejeRejilla === 'y' || caja.isEmpty()) return null;
  const c = caja.getCenter(new Vector3());
  const lejos = 0.02;
  if (vista.ejeRejilla === 'z') return new Vector3(Math.round(c.x * 2) / 2, 0, vista.direccion.z > 0 ? caja.min.z - lejos : caja.max.z + lejos);
  return new Vector3(vista.direccion.x > 0 ? caja.min.x - lejos : caja.max.x + lejos, 0, Math.round(c.z * 2) / 2);
}

/** El paso de una transición de cámara: de 0 a 1 en `duracionMs`, suave al empezar y al llegar (ease in-out). */
export function pasoTransicion(transcurridoMs: number, duracionMs: number): number {
  const t = Math.min(1, Math.max(0, transcurridoMs / Math.max(1, duracionMs)));
  return t * t * (3 - 2 * t);
}

/** Evento del documento con que el dibujo avisa qué vista del taller está puesta (`detail.vista`: el id, o null en la vista libre). Lo oye `ui/camara-taller`. */
export const EVENTO_VISTA_TALLER = 'bl:vista-taller';
export interface DetalleVistaTaller {
  vista: IdVista | null;
}
