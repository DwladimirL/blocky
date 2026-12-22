// Nodo `clima` · dibujo (F13, D-115, BL-T13-CLIMA, `Clima.md`): las partículas de lluvia (trazos `--clima-lluvia` inclinados que caen) y de nieve (copos
// `--clima-nieve` con contorno `world-outline`). Un solo `draw call` por tipo: geometría instanciada (`InstancedBufferGeometry`) cuya posición calcula el sombreador
// de vértices; la CPU solo cambia uniformes y `instanceCount` por cuadro (no recorre las gotas).
//
// Las gotas están fijas en el mundo y caen; se envuelven (módulo) en una caja que sigue a la cámara: al moverse la cámara no arrastra la lluvia, y nunca se queda
// fuera de ella. Cuántas se dibujan: proporcional a la intensidad y a `densidadEfectos` del escalón de calidad (BL-MJ-6); ninguna en el escalón más bajo.
// `posicionParticula` es la misma cuenta que el sombreador, en TypeScript, para probarla en Node.
import {
  Color,
  Float32BufferAttribute,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LineSegments,
  NormalBlending,
  Points,
  ShaderMaterial,
  Vector3,
} from 'three';
import type { Vec3 } from '../contratos/comunes';
import type { EstadoClima } from '../contratos/clima';
import { ESCALONES_CALIDAD, EVENTO_CALIDAD_CAMBIO, type DetalleCalidad, type EscalonCalidad } from '../rendimiento/calidad';

/** Medidas y cantidades del dibujo. No son física. */
export const DIBUJO_CLIMA = {
  /** Cuántas gotas caben como mucho (lluvia 1,0 en calidad alta). La medida de costo de D-118 se hace con esta cantidad. */
  maxGotas: 10000,
  /** Cuántos copos caben como mucho (nieve 1,0 en calidad alta): menos que gotas, porque cada copo es un punto con contorno y caen lento. */
  maxCopos: 6000,
  /** Caja que sigue a la cámara, en m (X, Y, Z): las partículas fuera de ella no se ven igual. */
  cajaM: [40, 24, 40] as Vec3,
  /** Caída de la lluvia, m/s (una gota de 2 mm cae a ≈ 6,5 m/s; se dibuja algo más rápida para que se lea). */
  caidaLluviaMs: 9,
  /** Inclinación de los trazos: viento lateral, m/s en +X. */
  vientoLluviaMs: 1.6,
  /** Largo de un trazo de lluvia, en m. */
  largoGotaM: 0.55,
  /** Caída de la nieve, m/s (un copo cae a ≈ 1 m/s). */
  caidaNieveMs: 1.1,
  /** Vaivén de los copos: amplitud en m y frecuencia en rad/s. */
  vaivenNieveM: 0.35,
  vaivenNieveRadS: 1.7,
  /** Tamaño de un copo en px a 10 m (se achica con la distancia). */
  tamanoCopoPx: 5,
  /** Opacidad de los trazos de lluvia. */
  opacidadLluvia: 0.55,
} as const;

/** Cuántas partículas se dibujan con este clima y este escalón (D-118, BL-MJ-6). Lluvia → gotas; nieve → copos; seco o escalón más bajo → 0. Pura. */
export function cantidadParticulas(clima: EstadoClima, escalon: Pick<EscalonCalidad, 'indice' | 'densidadEfectos'>): { gotas: number; copos: number } {
  const ultimo = ESCALONES_CALIDAD.length - 1;
  const i = Math.min(1, Math.max(0, Number.isFinite(clima.intensidad) ? clima.intensidad : 0));
  if (clima.tipo === 'seco' || escalon.indice >= ultimo || i === 0) return { gotas: 0, copos: 0 };
  const d = Math.min(1, Math.max(0, escalon.densidadEfectos));
  const n = (max: number) => Math.round(max * i * d);
  return clima.tipo === 'lluvia' ? { gotas: n(DIBUJO_CLIMA.maxGotas), copos: 0 } : { gotas: 0, copos: n(DIBUJO_CLIMA.maxCopos) };
}

/** a mod b que da siempre de 0 a b (como `mod` de GLSL). */
function modGlsl(a: number, b: number): number {
  return a - b * Math.floor(a / b);
}

/**
 * Dónde está una partícula (D-118): su semilla (0–1 por eje) la reparte en la caja, cae con `velocidad` (m/s) y se envuelve en la caja centrada en `camara`.
 * La misma cuenta que el sombreador de vértices (`VERTICE_COMUN`). Pura.
 */
export function posicionParticula(semilla: Vec3, tiempoS: number, camara: Vec3, caja: Vec3, velocidad: Vec3): Vec3 {
  const r: number[] = [];
  for (let k = 0; k < 3; k++) {
    const mundo = semilla[k]! * caja[k]! + velocidad[k]! * tiempoS;
    r.push(camara[k]! - caja[k]! / 2 + modGlsl(mundo - (camara[k]! - caja[k]! / 2), caja[k]!));
  }
  return r as Vec3;
}

const VERTICE_COMUN = /* glsl */ `
uniform float uTiempo;
uniform vec3 uCamara;
uniform vec3 uCaja;
uniform vec3 uVelocidad;
attribute vec3 aSemilla;
vec3 posicionParticula(vec3 semilla, float t) {
  vec3 esquina = uCamara - uCaja * 0.5;
  vec3 mundo = semilla * uCaja + uVelocidad * t;
  return esquina + mod(mundo - esquina, uCaja);
}
`;

const VERTICE_LLUVIA = /* glsl */ `
${VERTICE_COMUN}
uniform float uLargo;
varying float vPunta;
void main() {
  vec3 p = posicionParticula(aSemilla, uTiempo);
  // position.y: 0 = cabeza de la gota, 1 = cola (hacia atrás de por dónde viene).
  p -= normalize(uVelocidad) * uLargo * position.y;
  vPunta = position.y;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;

const FRAGMENTO_LLUVIA = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacidad;
varying float vPunta;
void main() {
  gl_FragColor = vec4(uColor, uOpacidad * (1.0 - 0.7 * vPunta));
}
`;

const VERTICE_NIEVE = /* glsl */ `
${VERTICE_COMUN}
uniform float uVaivenM;
uniform float uVaivenRadS;
uniform float uTamanoPx;
uniform float uPixelRatio;
void main() {
  vec3 p = posicionParticula(aSemilla, uTiempo);
  float fase = aSemilla.x * 37.0 + aSemilla.z * 11.0;
  p.x += sin(uTiempo * uVaivenRadS + fase) * uVaivenM;
  p.z += cos(uTiempo * uVaivenRadS * 0.8 + fase) * uVaivenM;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(uTamanoPx * uPixelRatio * 10.0 / max(1.0, -mv.z), 1.0, 12.0 * uPixelRatio);
}
`;

const FRAGMENTO_NIEVE = /* glsl */ `
uniform vec3 uColor;
uniform vec3 uContorno;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float r = length(d);
  if (r > 0.5) discard;
  // Contorno fino (≈ 0,6 px en un copo de 5 px): el último 12 % del radio.
  gl_FragColor = vec4(r > 0.38 ? uContorno : uColor, 1.0);
}
`;

function leerToken(nombre: string, porDefecto: string): string {
  if (typeof document === 'undefined' || typeof getComputedStyle !== 'function') return porDefecto;
  const v = getComputedStyle(document.documentElement).getPropertyValue(`--${nombre}`).trim();
  return v || porDefecto;
}

/** Colores de `tokens.css` (los de BL-P11 de respaldo mientras los tokens no estén en el archivo). */
function coloresClima() {
  return {
    lluvia: new Color(leerToken('clima-lluvia', '#4e6f8c')),
    nieve: new Color(leerToken('clima-nieve', '#f4f8fb')),
    contorno: new Color(leerToken('world-outline', '#1a2026')),
  };
}

/** Semillas pseudoaleatorias fijas (mismo reparto en cada carga): `n` × 3 valores de 0 a 1. */
export function semillasParticulas(n: number, semilla = 1): Float32Array {
  const a = new Float32Array(n * 3);
  let s = semilla >>> 0 || 1;
  for (let i = 0; i < a.length; i++) {
    // xorshift32
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    a[i] = (s >>> 0) / 4294967296;
  }
  return a;
}

/**
 * Las partículas del clima. Quien dibuja (la escena, al engancharlo BL-T13-CIERRE-A) pone `grupo` en la escena, llama `fijarClima` cuando el jugador cambia el
 * clima, `fijarEscalon` con cada `bl:calidad-cambio` (o `escucharCalidad`), y `actualizar` en cada cuadro con el tiempo de la prueba y la posición de la cámara.
 */
export class ParticulasClima {
  readonly grupo = new Group();
  readonly lluvia: LineSegments<InstancedBufferGeometry, ShaderMaterial>;
  readonly nieve: Points<InstancedBufferGeometry, ShaderMaterial>;
  private clima: EstadoClima = { tipo: 'seco', intensidad: 0 };
  private escalon: Pick<EscalonCalidad, 'indice' | 'densidadEfectos'> = ESCALONES_CALIDAD[0]!;
  /** F15: el tiempo que manda la repetición (null: corre con el de cada cuadro), el último dibujado y lo que se atrasó el de cada cuadro mientras mandó ella. */
  private tiempoFijoS: number | null = null;
  private ultimoS = 0;
  private atrasoS: number | null = 0;

  constructor(opciones: { pixelRatio?: number } = {}) {
    const col = coloresClima();
    const D = DIBUJO_CLIMA;
    const caja = new Vector3(...D.cajaM);

    const gLluvia = new InstancedBufferGeometry();
    gLluvia.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 0, 1, 0], 3));
    gLluvia.setAttribute('aSemilla', new InstancedBufferAttribute(semillasParticulas(D.maxGotas, 7), 3));
    gLluvia.instanceCount = 0;
    const mLluvia = new ShaderMaterial({
      vertexShader: VERTICE_LLUVIA,
      fragmentShader: FRAGMENTO_LLUVIA,
      uniforms: {
        uTiempo: { value: 0 },
        uCamara: { value: new Vector3() },
        uCaja: { value: caja.clone() },
        uVelocidad: { value: new Vector3(D.vientoLluviaMs, -D.caidaLluviaMs, 0) },
        uLargo: { value: D.largoGotaM },
        uColor: { value: col.lluvia },
        uOpacidad: { value: D.opacidadLluvia },
      },
      transparent: true,
      depthWrite: false,
      blending: NormalBlending,
    });
    this.lluvia = new LineSegments(gLluvia, mLluvia);

    const gNieve = new InstancedBufferGeometry();
    gNieve.setAttribute('position', new Float32BufferAttribute([0, 0, 0], 3));
    gNieve.setAttribute('aSemilla', new InstancedBufferAttribute(semillasParticulas(D.maxCopos, 13), 3));
    gNieve.instanceCount = 0;
    const mNieve = new ShaderMaterial({
      vertexShader: VERTICE_NIEVE,
      fragmentShader: FRAGMENTO_NIEVE,
      uniforms: {
        uTiempo: { value: 0 },
        uCamara: { value: new Vector3() },
        uCaja: { value: caja.clone() },
        uVelocidad: { value: new Vector3(0, -D.caidaNieveMs, 0) },
        uVaivenM: { value: D.vaivenNieveM },
        uVaivenRadS: { value: D.vaivenNieveRadS },
        uTamanoPx: { value: D.tamanoCopoPx },
        uPixelRatio: { value: opciones.pixelRatio ?? 1 },
        uColor: { value: col.nieve },
        uContorno: { value: col.contorno },
      },
      depthWrite: true,
      blending: NormalBlending,
    });
    this.nieve = new Points(gNieve, mNieve);

    // La caja sigue a la cámara: three no sabe dónde quedan las partículas (las pone el sombreador), así que no se recortan por el frustum.
    for (const o of [this.lluvia, this.nieve]) {
      o.frustumCulled = false;
      o.renderOrder = 5;
      o.visible = false;
      o.userData.clima = true;
    }
    this.lluvia.name = 'clima-lluvia';
    this.nieve.name = 'clima-nieve';
    this.grupo.name = 'clima';
    this.grupo.add(this.lluvia, this.nieve);
  }

  /** El clima de la sesión (D-120): cambia cuántas partículas se ven y de qué tipo. */
  fijarClima(clima: EstadoClima): void {
    this.clima = { ...clima };
    this.aplicarCantidad();
  }

  /** El escalón de calidad (BL-MJ-6): baja la cantidad con `densidadEfectos`; ninguna en el más bajo. */
  fijarEscalon(escalon: Pick<EscalonCalidad, 'indice' | 'densidadEfectos'>): void {
    this.escalon = { indice: escalon.indice, densidadEfectos: escalon.densidadEfectos };
    this.aplicarCantidad();
  }

  /** El pixel ratio del lienzo, para que los copos midan lo mismo en CSS en cualquier escalón. */
  fijarPixelRatio(pr: number): void {
    this.nieve.material.uniforms.uPixelRatio!.value = pr > 0 ? pr : 1;
  }

  /** Escucha `bl:calidad-cambio` en `destino` (por defecto `document`). Devuelve cómo dejar de escuchar. */
  escucharCalidad(destino: Pick<EventTarget, 'addEventListener' | 'removeEventListener'> | null = typeof document === 'undefined' ? null : document): () => void {
    if (!destino) return () => {};
    const f = (e: Event) => {
      const d = (e as CustomEvent<DetalleCalidad>).detail;
      if (!d?.escalon) return;
      this.fijarEscalon(d.escalon);
      this.fijarPixelRatio(d.pixelRatio);
    };
    destino.addEventListener(EVENTO_CALIDAD_CAMBIO, f);
    return () => destino.removeEventListener(EVENTO_CALIDAD_CAMBIO, f);
  }

  /** Cuántas se dibujan ahora. */
  get cantidad(): { gotas: number; copos: number } {
    return { gotas: this.lluvia.geometry.instanceCount, copos: this.nieve.geometry.instanceCount };
  }

  /** El tiempo con que se dibujaron las partículas la última vez, en s. */
  get tiempoDibujadoS(): number {
    return this.ultimoS;
  }

  /** F15 (D-131): con un número, las gotas y los copos se quedan en ese instante (la repetición lo mueve a su ritmo, también hacia atrás). Con null vuelven a caer solos desde donde están. */
  fijarTiempo(tiempoS: number | null): void {
    if (tiempoS === null && this.tiempoFijoS !== null) this.atrasoS = null;
    if (tiempoS !== null) this.ultimoS = tiempoS;
    this.tiempoFijoS = tiempoS;
  }

  /** Una vez por cuadro: el tiempo (s) y dónde está la cámara (m). Solo uniformes: O(1) en CPU con cualquier cantidad. */
  actualizar(tiempoS: number, camara: Vector3 | Vec3): void {
    const c = Array.isArray(camara) ? camara : [camara.x, camara.y, camara.z];
    this.atrasoS ??= tiempoS - this.ultimoS;
    this.ultimoS = this.tiempoFijoS ?? tiempoS - this.atrasoS;
    for (const o of [this.lluvia, this.nieve]) {
      if (!o.visible) continue;
      const u = o.material.uniforms;
      u.uTiempo!.value = this.ultimoS;
      (u.uCamara!.value as Vector3).set(c[0]!, c[1]!, c[2]!);
    }
  }

  dispose(): void {
    for (const o of [this.lluvia, this.nieve]) {
      o.geometry.dispose();
      o.material.dispose();
    }
    this.grupo.removeFromParent();
  }

  private aplicarCantidad(): void {
    const n = cantidadParticulas(this.clima, this.escalon);
    this.lluvia.geometry.instanceCount = n.gotas;
    this.nieve.geometry.instanceCount = n.copos;
    this.lluvia.visible = n.gotas > 0;
    this.nieve.visible = n.copos > 0;
  }
}
