// Nodo `clima` · dibujo del agua (F13, D-119, D-123, BL-T13-CLIMA, `Agua.md`): la superficie de un `ElementoMundo` de tipo `agua`. En el «Mar» (`conOleaje`), los
// vértices suben y bajan en el sombreador con la MISMA suma de tres senos que usa la física (`alturaOla` / `componentesOla` de `src/contratos/clima.ts`): lo que se
// ve es lo que flota. Las tres componentes entran como uniformes, no se copian las constantes. En el «Lago», y en el Mar en calma, plana.
//
// Toon como el resto del mundo (`MeshToonMaterial`), `--agua` semitransparente, crestas `--agua-espuma` y el borde de la malla en `--agua-espuma`.
// «Menos movimiento» (`src/ui/vista.ts`) apaga solo el rizo de detalle (las normales finas que tiemblan); la altura de las olas no cambia, porque es la de la física.
// `alturaDibujada` es la cuenta del sombreador en TypeScript, para probar en Node que coincide con `alturaOla`.
import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Group, Line, LineBasicMaterial, Mesh, MeshToonMaterial, Vector2, Vector4 } from 'three';
import type { Vec3 } from '../contratos/comunes';
import { componentesOla, OLEAJE_CALMA, type Oleaje } from '../contratos/clima';
import type { ElementoMundo } from '../contratos/mundo';

/** Medidas del dibujo. No son física. */
export const DIBUJO_AGUA = {
  /** Vértices por largo de la onda más corta (la tercera, ×0,37): con menos, la cresta se dibuja recortada. */
  verticesPorOnda: 6,
  /** Tope de segmentos por lado de la malla (256 → 66 049 vértices): en el Mar de 400 m con olas de 20 m quedan ≈ 4,7 vértices por la onda más corta. */
  segmentosMax: 256,
  /** Opacidad de la superficie (se ve el fondo y lo sumergido a través). */
  opacidad: 0.82,
  /** Desde qué fracción de la cresta máxima se pinta espuma. */
  umbralEspuma: 0.7,
  /** Rizo de detalle: inclinación de las normales (sin unidad), número de onda (rad/m) y velocidad (rad/s). Solo luz: no mueve vértices. */
  rizoInclinacion: 0.06,
  rizoNumeroOndaRadM: 2.1,
  rizoRadS: 1.4,
} as const;

/** Los uniformes de las olas: por componente (amplitud m, k rad/m, ω rad/s, fase rad) y su dirección XZ. Calma → amplitudes 0. Pura. */
export interface UniformesOla {
  ondas: [number, number, number, number][];
  direcciones: [number, number][];
}

export function uniformesOla(oleaje: Oleaje, conOleaje: boolean): UniformesOla {
  const cs = componentesOla(oleaje);
  return {
    ondas: cs.map((c) => [conOleaje ? c.amplitudM : 0, c.numeroOndaRadM, c.omegaRadS, c.faseRad]),
    direcciones: cs.map((c) => [c.dirX, c.dirZ]),
  };
}

/** La altura que da el sombreador en (x, z) del mundo al tiempo t, respecto del nivel en calma, en m. Misma expresión que `ALTURA_GLSL`. Pura. */
export function alturaDibujada(x: number, z: number, t: number, u: UniformesOla): number {
  let h = 0;
  for (let i = 0; i < u.ondas.length; i++) {
    const [a, k, w, f] = u.ondas[i]!;
    const [dx, dz] = u.direcciones[i]!;
    h += a * Math.sin(k * (dx * x + dz * z) - w * t + f);
  }
  return h;
}

/** La misma cuenta en precisión simple (como la GPU, `highp float`): cada operación redondeada a float32. Para medir cuánto se aparta lo dibujado. Pura. */
export function alturaDibujadaFloat32(x: number, z: number, t: number, u: UniformesOla): number {
  const f = Math.fround;
  let h = 0;
  for (let i = 0; i < u.ondas.length; i++) {
    const [a, k, w, fa] = u.ondas[i]!.map(f) as [number, number, number, number];
    const [dx, dz] = u.direcciones[i]!.map(f) as [number, number];
    const arg = f(f(f(k * f(f(dx * f(x)) + f(dz * f(z)))) - f(w * f(t))) + fa);
    h = f(h + f(a * f(Math.sin(arg))));
  }
  return h;
}

/** Cuántos segmentos por lado (X, Z) lleva la malla: 1 si es plana; si no, los que pide la onda más corta, con tope `segmentosMax`. Pura. */
export function segmentosAgua(medidas: Vec3, oleaje: Oleaje, conOleaje: boolean): [number, number] {
  if (!conOleaje) return [1, 1];
  const ondaCortaM = Math.min(...componentesOla({ ...oleaje, alturaM: Math.max(oleaje.alturaM, 1e-6) }).map((c) => (2 * Math.PI) / c.numeroOndaRadM));
  const celda = ondaCortaM / DIBUJO_AGUA.verticesPorOnda;
  const n = (largo: number) => Math.max(1, Math.min(DIBUJO_AGUA.segmentosMax, Math.ceil(largo / celda)));
  return [n(medidas[0]), n(medidas[2])];
}

const ALTURA_GLSL = /* glsl */ `
uniform vec4 blOndas[3];
uniform vec2 blDirOla[3];
uniform float blTiempo;
uniform float blDetalle;
float blAltura(vec2 xz) {
  float h = 0.0;
  for (int i = 0; i < 3; i++) h += blOndas[i].x * sin(blOndas[i].y * dot(blDirOla[i], xz) - blOndas[i].z * blTiempo + blOndas[i].w);
  return h;
}
vec2 blPendiente(vec2 xz) {
  vec2 g = vec2(0.0);
  for (int i = 0; i < 3; i++) g += blDirOla[i] * blOndas[i].x * blOndas[i].y * cos(blOndas[i].y * dot(blDirOla[i], xz) - blOndas[i].z * blTiempo + blOndas[i].w);
  return g;
}
`;

function leerToken(nombre: string, porDefecto: string): string {
  if (typeof document === 'undefined' || typeof getComputedStyle !== 'function') return porDefecto;
  const v = getComputedStyle(document.documentElement).getPropertyValue(`--${nombre}`).trim();
  return v || porDefecto;
}

/** Colores de `tokens.css` (los de BL-P11 de respaldo mientras los tokens no estén en el archivo). */
function coloresAgua() {
  return {
    agua: new Color(leerToken('agua', '#3a8cc4')),
    espuma: new Color(leerToken('agua-espuma', '#eaf5fb')),
  };
}

/** Una malla plana en XZ, centrada en el origen, `nx × nz` segmentos, normales hacia +Y. */
function geometriaSuperficie(anchoX: number, largoZ: number, nx: number, nz: number): BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= nz; j++) {
    for (let i = 0; i <= nx; i++) {
      pos.push(-anchoX / 2 + (anchoX * i) / nx, 0, -largoZ / 2 + (largoZ * j) / nz);
      nor.push(0, 1, 0);
    }
  }
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i;
      const b = a + 1;
      const c = a + nx + 1;
      const d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

/** El contorno de la superficie: `n` puntos por lado, en sentido horario visto desde arriba, cerrado. */
function geometriaBorde(anchoX: number, largoZ: number, nx: number, nz: number): BufferGeometry {
  const p: number[] = [];
  const x0 = -anchoX / 2;
  const z0 = -largoZ / 2;
  for (let i = 0; i <= nx; i++) p.push(x0 + (anchoX * i) / nx, 0, z0);
  for (let j = 1; j <= nz; j++) p.push(-x0, 0, z0 + (largoZ * j) / nz);
  for (let i = nx - 1; i >= 0; i--) p.push(x0 + (anchoX * i) / nx, 0, -z0);
  for (let j = nz - 1; j >= 0; j--) p.push(x0, 0, z0 + (largoZ * j) / nz);
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(p, 3));
  return g;
}

interface UniformesSombreador {
  blOndas: { value: Vector4[] };
  blDirOla: { value: Vector2[] };
  blTiempo: { value: number };
  blDetalle: { value: number };
}

/**
 * El dibujo de un elemento `agua`. Quien lo usa (la escena, al engancharlo BL-T13-CIERRE-A) pone `grupo` en la escena en lugar de la caja del elemento, llama
 * `fijarOleaje` cuando el jugador cambia el oleaje (D-120), `fijarMenosMovimiento` con la preferencia de la vista, y `actualizar` en cada cuadro con el MISMO tiempo
 * de la prueba que recibe la física.
 */
export class AguaDibujo {
  readonly grupo = new Group();
  readonly superficie: Mesh<BufferGeometry, MeshToonMaterial>;
  readonly borde: Line<BufferGeometry, LineBasicMaterial>;
  private readonly elemento: Pick<ElementoMundo, 'id' | 'posicion' | 'medidas' | 'agua'>;
  private oleaje: Oleaje;
  private menosMovimiento: boolean;
  /** Segmentos por lado (X, Z) de la malla de ahora. */
  segmentos: [number, number];
  /** Uniformes compartidos por la superficie y el borde (los dos sombreadores leen los mismos objetos). */
  readonly uniformes: UniformesSombreador = {
    blOndas: { value: [new Vector4(), new Vector4(), new Vector4()] },
    blDirOla: { value: [new Vector2(), new Vector2(), new Vector2()] },
    blTiempo: { value: 0 },
    blDetalle: { value: 1 },
  };

  constructor(elemento: Pick<ElementoMundo, 'id' | 'posicion' | 'medidas' | 'agua'>, oleaje: Oleaje = OLEAJE_CALMA, opciones: { menosMovimiento?: boolean } = {}) {
    this.elemento = elemento;
    this.oleaje = { ...oleaje };
    this.menosMovimiento = opciones.menosMovimiento ?? false;
    const col = coloresAgua();
    const [nx, nz] = segmentosAgua(elemento.medidas, oleaje, this.conOleaje);
    this.segmentos = [nx, nz];
    const u = this.uniformes;
    const D = DIBUJO_AGUA;

    const mat = new MeshToonMaterial({ color: col.agua, transparent: true, opacity: D.opacidad, side: DoubleSide, depthWrite: false, forceSinglePass: true });
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, u, { blEspuma: { value: col.espuma } });
      shader.vertexShader = shader.vertexShader
        .replace('void main() {', `${ALTURA_GLSL}\nvarying float blH;\nvoid main() {`)
        .replace(
          '#include <beginnormal_vertex>',
          `vec2 blXZ = (modelMatrix * vec4(position, 1.0)).xz;
          vec2 blG = blPendiente(blXZ);
          // Rizo de detalle: solo inclina la normal (luz), nunca mueve el vértice. Con «Menos movimiento», blDetalle = 0.
          blG += blDetalle * ${D.rizoInclinacion.toFixed(3)} * vec2(sin(blXZ.x * ${D.rizoNumeroOndaRadM.toFixed(3)} + blTiempo * ${D.rizoRadS.toFixed(3)}), cos(blXZ.y * ${D.rizoNumeroOndaRadM.toFixed(3)} - blTiempo * ${D.rizoRadS.toFixed(3)}));
          vec3 objectNormal = normalize(vec3(-blG.x, 1.0, -blG.y));
          #ifdef USE_TANGENT
          vec3 objectTangent = vec3(1.0, 0.0, 0.0);
          #endif`,
        )
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n  blH = blAltura(blXZ);\n  transformed.y += blH;');
      shader.fragmentShader = shader.fragmentShader
        .replace('void main() {', `uniform vec4 blOndas[3];\nuniform vec3 blEspuma;\nvarying float blH;\nvoid main() {`)
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float blCresta = blOndas[0].x + blOndas[1].x + blOndas[2].x;
          if (blCresta > 0.0 && blH > ${D.umbralEspuma.toFixed(2)} * blCresta) diffuseColor.rgb = blEspuma;`,
        );
    };
    mat.customProgramCacheKey = () => 'bl-agua';
    this.superficie = new Mesh(geometriaSuperficie(elemento.medidas[0], elemento.medidas[2], nx, nz), mat);

    const matBorde = new LineBasicMaterial({ color: col.espuma });
    matBorde.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, u);
      shader.vertexShader = shader.vertexShader
        .replace('void main() {', `${ALTURA_GLSL}\nvoid main() {`)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed.y += blAltura((modelMatrix * vec4(position, 1.0)).xz);');
    };
    matBorde.customProgramCacheKey = () => 'bl-agua-borde';
    this.borde = new Line(geometriaBorde(elemento.medidas[0], elemento.medidas[2], nx, nz), matBorde);

    for (const o of [this.superficie, this.borde]) {
      // La malla sube y baja en el sombreador: la caja de three no la ve. Sin recorte por frustum (es una sola malla grande).
      o.frustumCulled = false;
      o.userData.agua = elemento.id;
    }
    this.superficie.renderOrder = 4;
    this.grupo.name = `agua:${elemento.id}`;
    this.grupo.position.set(elemento.posicion[0], elemento.agua?.nivelM ?? elemento.posicion[1], elemento.posicion[2]);
    this.grupo.add(this.superficie, this.borde);
    this.aplicarOleaje();
    this.aplicarDetalle();
  }

  get conOleaje(): boolean {
    return this.elemento.agua?.conOleaje === true;
  }

  /** Los uniformes de las olas como números (lo que lee el sombreador ahora). */
  get uniformesOla(): UniformesOla {
    return {
      ondas: this.uniformes.blOndas.value.map((v) => [v.x, v.y, v.z, v.w]),
      direcciones: this.uniformes.blDirOla.value.map((v) => [v.x, v.y]),
    };
  }

  /** El oleaje de la sesión (D-120). En el Lago no cambia nada (siempre plano). */
  fijarOleaje(oleaje: Oleaje): void {
    this.oleaje = { ...oleaje };
    // Con otra longitud de ola cambia cuántos vértices pide la onda más corta: se rehace la malla (solo al cambiar el oleaje, nunca por cuadro).
    const [nx, nz] = segmentosAgua(this.elemento.medidas, this.oleaje, this.conOleaje);
    if (nx !== this.segmentos[0] || nz !== this.segmentos[1]) {
      const [ax, , lz] = this.elemento.medidas;
      this.superficie.geometry.dispose();
      this.superficie.geometry = geometriaSuperficie(ax, lz, nx, nz);
      this.borde.geometry.dispose();
      this.borde.geometry = geometriaBorde(ax, lz, nx, nz);
      this.segmentos = [nx, nz];
    }
    this.aplicarOleaje();
  }

  /** «Menos movimiento»: sin rizo de detalle. La altura de las olas sigue igual (es la de la física). */
  fijarMenosMovimiento(si: boolean): void {
    this.menosMovimiento = si;
    this.aplicarDetalle();
  }

  /** Escucha `bl:vista-cambio` (detalle `{ movimientoReducido }`). Devuelve cómo dejar de escuchar. */
  escucharVista(destino: Pick<EventTarget, 'addEventListener' | 'removeEventListener'> | null = typeof document === 'undefined' ? null : document): () => void {
    if (!destino) return () => {};
    const f = (e: Event) => {
      const d = (e as CustomEvent<{ movimientoReducido?: boolean }>).detail;
      if (typeof d?.movimientoReducido === 'boolean') this.fijarMenosMovimiento(d.movimientoReducido);
    };
    destino.addEventListener('bl:vista-cambio', f);
    return () => destino.removeEventListener('bl:vista-cambio', f);
  }

  /** Una vez por cuadro, con el tiempo de la prueba en s (el mismo `t` que la física pasa a `alturaOla`). */
  actualizar(tiempoS: number): void {
    this.uniformes.blTiempo.value = tiempoS;
  }

  /** La altura Y del mundo que dibuja el vértice que cae en (x, z), en m: nivel + lo que suma el sombreador. Para pruebas y para la cámara. */
  alturaEn(x: number, z: number, tiempoS = this.uniformes.blTiempo.value): number {
    return this.grupo.position.y + alturaDibujada(x, z, tiempoS, this.uniformesOla);
  }

  /** Las posiciones (x, z) del mundo de los vértices de la superficie. */
  verticesMundoXZ(): [number, number][] {
    const p = this.superficie.geometry.getAttribute('position');
    const r: [number, number][] = [];
    for (let i = 0; i < p.count; i++) r.push([p.getX(i) + this.grupo.position.x, p.getZ(i) + this.grupo.position.z]);
    return r;
  }

  dispose(): void {
    for (const o of [this.superficie, this.borde]) {
      o.geometry.dispose();
      o.material.dispose();
    }
    this.grupo.removeFromParent();
  }

  private aplicarOleaje(): void {
    const u = uniformesOla(this.oleaje, this.conOleaje);
    u.ondas.forEach((o, i) => this.uniformes.blOndas.value[i]!.set(...o));
    u.direcciones.forEach((d, i) => this.uniformes.blDirOla.value[i]!.set(...d));
  }

  private aplicarDetalle(): void {
    this.uniformes.blDetalle.value = this.menosMovimiento ? 0 : 1;
  }
}
