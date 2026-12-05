// Nodo `render-escena` (F6, BibliotecaEnsambles.md EM4): el hueco «?» de una pieza que ya no existe en el catálogo.
// Se dibuja del tamaño que ocupa (sin definición, una celda), relleno `warn-tint`, con un borde `warn` discontinuo y un «?» en `warn` encima.
import { BoxGeometry, CanvasTexture, Color, EdgesGeometry, LineDashedMaterial, LineSegments, Sprite, SpriteMaterial, type BufferGeometry } from 'three';

/** Largo del trazo y del hueco del borde discontinuo, en m. */
export const TRAZO_HUECO_M = 0.06;

/** Los colores del hueco: relleno y borde (tokens `--warn-tint` y `--warn`). */
export interface ColoresHueco {
  relleno: Color;
  borde: Color;
}

/** El borde discontinuo de la malla del hueco (sus aristas), en `warn`. */
export function bordeHueco(geo: BufferGeometry, borde: Color): LineSegments {
  const l = new LineSegments(new EdgesGeometry(geo, 30), new LineDashedMaterial({ color: borde, dashSize: TRAZO_HUECO_M, gapSize: TRAZO_HUECO_M * 0.75, transparent: true, opacity: 0.95 }));
  l.computeLineDistances();
  l.userData.hueco = 'borde';
  return l;
}

/** El «?» sobre el hueco: un letrero que siempre mira a la cámara, en `warn`. Sin `document` (Node), null. */
export function signoHueco(borde: Color, alturaM: number): Sprite | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.font = '800 52px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = `#${borde.getHexString()}`;
  ctx.fillText('?', 32, 35);
  const s = new Sprite(new SpriteMaterial({ map: new CanvasTexture(c), transparent: true, depthTest: false }));
  const lado = Math.max(0.18, Math.min(0.4, alturaM * 0.6));
  s.scale.set(lado, lado, 1);
  s.renderOrder = 3;
  s.userData.hueco = 'signo';
  return s;
}

/** La geometría del hueco cuando no se sabe la forma de la pieza: una celda. */
export function geometriaHueco(): BufferGeometry {
  return new BoxGeometry(0.5, 0.5, 0.5);
}
