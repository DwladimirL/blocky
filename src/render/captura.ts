// Render · la foto de un plano (BL-MJ-13): el vehículo entero, encuadrado, desde una vista de tres cuartos fija.
// Cámara propia (no la del taller), destino fuera de pantalla y solo el vehículo y las luces: sin gizmo, fantasma, marcadores, grilla ni mundo.
import { Box3, Color, type Light, type Object3D, PerspectiveCamera, type Scene, SRGBColorSpace, Vector3, type WebGLRenderer, WebGLRenderTarget } from 'three';

/** Medida de la foto en px CSS (la tarjeta de «Mis planos» la muestra a 96 × 60). */
export const ANCHO_MINIATURA_PX = 192;
export const ALTO_MINIATURA_PX = 120;
/** Se dibuja al doble para pantallas densas (iPad, teléfono): 384 × 240 px reales. */
export const DENSIDAD_MINIATURA = 2;
/** Margen de cada lado, como fracción del ancho o del alto de la foto: el vehículo cabe en el 80 % del medio. */
export const MARGEN_MINIATURA = 0.1;
/** La vista: adelante a la izquierda (a 45° entre +X y +Z), desde arriba a 30° sobre el horizonte. */
export const ELEVACION_MINIATURA_GRADOS = 30;
export const ACIMUT_MINIATURA_GRADOS = 45;
/** Campo de visión vertical de la cámara de la foto, en grados (cerrado: menos deformación de perspectiva). */
export const CAMPO_MINIATURA_GRADOS = 30;
/** Sin piezas: lo que se encuadra (1 × 1 × 1 m sobre el suelo, en el origen). */
const CAJA_VACIA = new Box3(new Vector3(-0.5, 0, -0.5), new Vector3(0.5, 1, 0.5));

/** Hacia dónde está la cámara, desde el centro del vehículo (unitario). Ejes del juego: X a la izquierda, Y arriba, Z adelante. */
export function direccionMiniatura(): Vector3 {
  const el = (ELEVACION_MINIATURA_GRADOS * Math.PI) / 180;
  const az = (ACIMUT_MINIATURA_GRADOS * Math.PI) / 180;
  return new Vector3(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az));
}

export interface EncuadreMiniatura {
  posicion: Vector3;
  objetivo: Vector3;
  /** Distancia de la cámara al centro de la caja, en m. */
  distanciaM: number;
  cercaM: number;
  lejosM: number;
}

/** Las 8 esquinas de una caja. Pura. */
export function esquinasCaja(c: Box3): Vector3[] {
  const r: Vector3[] = [];
  for (const x of [c.min.x, c.max.x]) for (const y of [c.min.y, c.max.y]) for (const z of [c.min.z, c.max.z]) r.push(new Vector3(x, y, z));
  return r;
}

/**
 * Dónde poner la cámara de la foto para que las 8 esquinas de `caja` caigan dentro del cuadro con `margen` de cada lado.
 * La orientación es fija (mira al centro de la caja desde `direccionMiniatura()`): solo cambia la distancia, y se despeja exacta esquina por esquina
 * (|x| ≤ lím · tan(½ campo horizontal) · profundidad, igual en y), así que cajas chicas, largas o altas se encuadran igual de justas. Pura.
 */
export function encuadreMiniatura(caja: Box3, aspecto = ANCHO_MINIATURA_PX / ALTO_MINIATURA_PX, campoGrados = CAMPO_MINIATURA_GRADOS, margen = MARGEN_MINIATURA): EncuadreMiniatura {
  const c = caja.isEmpty() ? CAJA_VACIA : caja;
  const centro = c.getCenter(new Vector3());
  const dir = direccionMiniatura();
  const adelante = dir.clone().negate();
  const derecha = new Vector3().crossVectors(adelante, new Vector3(0, 1, 0)).normalize();
  const arriba = new Vector3().crossVectors(derecha, adelante).normalize();
  const limite = 1 - 2 * margen;
  const tanV = Math.tan(((campoGrados * Math.PI) / 180) / 2) * limite;
  const tanH = tanV * aspecto;
  let distancia = 0;
  let radio = 0;
  for (const e of esquinasCaja(c)) {
    const v = e.clone().sub(centro);
    radio = Math.max(radio, v.length());
    // Profundidad de la esquina = distancia − v·dir; hace falta profundidad ≥ |x|/tanH y ≥ |y|/tanV.
    const haceFalta = Math.max(Math.abs(v.dot(derecha)) / tanH, Math.abs(v.dot(arriba)) / tanV) + v.dot(dir);
    distancia = Math.max(distancia, haceFalta);
  }
  distancia = Math.max(distancia, radio * 1.01 + 0.05);
  return {
    posicion: centro.clone().addScaledVector(dir, distancia),
    objetivo: centro,
    distanciaM: distancia,
    cercaM: Math.max(0.01, (distancia - radio) * 0.9),
    lejosM: distancia + radio * 1.1 + 0.1,
  };
}

/** La cámara de la foto, ya puesta (una nueva cada vez: la del taller no se toca). Pura. */
export function camaraMiniatura(caja: Box3, aspecto = ANCHO_MINIATURA_PX / ALTO_MINIATURA_PX): PerspectiveCamera {
  const e = encuadreMiniatura(caja, aspecto);
  const cam = new PerspectiveCamera(CAMPO_MINIATURA_GRADOS, aspecto, e.cercaM, e.lejosM);
  cam.position.copy(e.posicion);
  cam.up.set(0, 1, 0);
  cam.lookAt(e.objetivo);
  cam.updateMatrixWorld(true);
  cam.updateProjectionMatrix();
  return cam;
}

/** Las 8 esquinas de la caja en coordenadas normalizadas de la cámara (x, y en −1…1 si se ven). Para las pruebas. Pura. */
export function esquinasEnPantalla(caja: Box3, cam: PerspectiveCamera): Vector3[] {
  return esquinasCaja(caja).map((e) => e.project(cam));
}

/** Lo mínimo del renderizador que usa la foto (el de three, o uno de prueba). */
export type RenderizadorCaptura = Pick<WebGLRenderer, 'render' | 'getRenderTarget' | 'setRenderTarget' | 'readRenderTargetPixels'>;

export interface OpcionesCaptura {
  /** Lo que sale en la foto (el grupo del vehículo); de lo demás, solo quedan las luces. */
  mostrar: readonly Object3D[];
  /** Color de fondo (el token de superficie). */
  fondo: Color;
  anchoPx?: number;
  altoPx?: number;
  densidad?: number;
}

/**
 * Dibuja la foto fuera de pantalla y devuelve sus píxeles RGBA (fila de arriba primero) o null si no se pudo.
 * Esconde lo que no es el vehículo ni una luz, cambia el fondo y los deja como estaban al terminar (también si falla).
 * No toca la cámara del taller, el lienzo visible ni el escalón de calidad (no pasa por `dibujar()`).
 */
export function capturarPixeles(renderer: RenderizadorCaptura, scene: Scene, caja: Box3, o: OpcionesCaptura): { pixeles: Uint8Array; ancho: number; alto: number } | null {
  const densidad = o.densidad ?? DENSIDAD_MINIATURA;
  const ancho = Math.round((o.anchoPx ?? ANCHO_MINIATURA_PX) * densidad);
  const alto = Math.round((o.altoPx ?? ALTO_MINIATURA_PX) * densidad);
  const cam = camaraMiniatura(caja, ancho / alto);
  const mostrar = new Set(o.mostrar);
  const escondidos: Object3D[] = [];
  for (const h of scene.children) {
    if (mostrar.has(h) || (h as Light).isLight || !h.visible) continue;
    h.visible = false;
    escondidos.push(h);
  }
  const fondoAntes = scene.background;
  const destinoAntes = renderer.getRenderTarget();
  // Sin multimuestreo: con la marca «XR» de abajo, three no resuelve el destino multimuestreado (la foto sale negra). Se dibuja al doble y la
  // tarjeta la achica: el borde queda suave igual.
  const destino = new WebGLRenderTarget(ancho, alto);
  // Que los bytes salgan ya en sRGB (como en el lienzo visible) y el programa de cada material sea el mismo que en pantalla: three solo lo hace
  // con un destino «XR», que toma el espacio de color de su textura. Sin esto, la foto sale en lineal (oscura) y cada material compila una
  // variante de su programa la primera vez. El formato interno va fijo en RGBA8: con SRGB8_ALPHA8 la placa volvería a codificar (foto lavada).
  destino.texture.colorSpace = SRGBColorSpace;
  destino.texture.internalFormat = 'RGBA8';
  (destino as unknown as { isXRRenderTarget: boolean }).isXRRenderTarget = true;
  try {
    scene.background = o.fondo;
    renderer.setRenderTarget(destino);
    renderer.render(scene, cam);
    const crudo = new Uint8Array(ancho * alto * 4);
    renderer.readRenderTargetPixels(destino, 0, 0, ancho, alto, crudo);
    // WebGL lee de abajo arriba: se da vuelta para que la fila 0 sea la de arriba.
    const pixeles = new Uint8Array(crudo.length);
    const fila = ancho * 4;
    for (let y = 0; y < alto; y++) pixeles.set(crudo.subarray((alto - 1 - y) * fila, (alto - y) * fila), y * fila);
    return { pixeles, ancho, alto };
  } catch {
    return null;
  } finally {
    renderer.setRenderTarget(destinoAntes);
    scene.background = fondoAntes;
    for (const h of escondidos) h.visible = true;
    destino.dispose();
  }
}

/** Píxeles RGBA (fila de arriba primero) → data URL PNG. Necesita `document`; sin él, null. */
export function pixelesADataUrl(f: { pixeles: Uint8Array; ancho: number; alto: number }): string | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = f.ancho;
  c.height = f.alto;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const datos = ctx.createImageData(f.ancho, f.alto);
  datos.data.set(f.pixeles);
  ctx.putImageData(datos, 0, 0);
  return c.toDataURL('image/png');
}
