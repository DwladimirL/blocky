// Nodo `materiales-estudio` (F20, D-186, D-191, `AspectoEstudio.md`): la luz, el fondo y el piso del estudio. Se ponen al estar en el taller y se quitan al salir: el mundo queda con lo suyo, sin
// un pixel distinto. El entorno se genera al arrancar (*image-based lighting*); no se descarga nada.
import {
  BackSide,
  BoxGeometry,
  BufferGeometry,
  type Camera,
  Color,
  DataTexture,
  type DirectionalLight,
  Float32BufferAttribute,
  Group,
  LinearFilter,
  LineBasicMaterial,
  LineSegments,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshToonMaterial,
  NeutralToneMapping,
  NoToneMapping,
  type Object3D,
  PlaneGeometry,
  PMREMGenerator,
  type Scene,
  ShadowMaterial,
  SRGBColorSpace,
  Vector3,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { contornoGrueso } from './contorno';
import { bordeDeEstudio, muestrasDeEstudio } from './materiales';

/** Cuánto alumbra el entorno y cuánto la luz principal, y desde dónde (desde lo que se mira, en m). */
const ENTORNO = 0.75;
const SOL = 1.7;
const DESDE = new Vector3(2.5, 6, 3.5).normalize();
const SOMBRA_PISO = 0.26;
const PISO_M = 60;
/** La cuadrícula: cada 0,5 m, al 40 % junto a lo que se arma y sin borde a la vista. */
const PASO_M = 0.5;
const RADIO_CUADRICULA_M = 10;
const OPACIDAD_CUADRICULA = 0.4;
const PASOS_DEGRADADO = 256;

/** Los colores de una columna, de abajo arriba, en sRGB como los mezcla CSS. Pura. */
export function degradado(bajo: Color, alto: Color, pasos = PASOS_DEGRADADO): Uint8Array {
  const [a, b] = [bajo, alto].map((c) => {
    const n = c.getHex(SRGBColorSpace);
    return [n >> 16, (n >> 8) & 255, n & 255];
  }) as [number[], number[]];
  const r = new Uint8Array(pasos * 4);
  for (let i = 0; i < pasos; i++) {
    const t = i / (pasos - 1);
    for (let k = 0; k < 3; k++) r[i * 4 + k] = Math.round(a[k]! + (b[k]! - a[k]!) * t);
    r[i * 4 + 3] = 255;
  }
  return r;
}

/** Las rayas de la cuadrícula en trozos de un cuadro, más tenues hacia afuera. */
function cuadricula(): BufferGeometry {
  const n = RADIO_CUADRICULA_M / PASO_M;
  const [pos, alfa]: [number[], number[]] = [[], []];
  const de = (i: number, j: number) => Math.max(0, 1 - Math.hypot(i, j) / n) ** 1.5;
  for (let i = -n; i <= n; i++)
    for (let j = -n; j < n; j++) {
      const [a, b] = [de(i, j), de(i, j + 1)];
      if (!a && !b) continue;
      pos.push(i * PASO_M, 0, j * PASO_M, i * PASO_M, 0, (j + 1) * PASO_M, j * PASO_M, 0, i * PASO_M, (j + 1) * PASO_M, 0, i * PASO_M);
      for (const x of [a, b, a, b]) alfa.push(1, 1, 1, x);
    }
  return new BufferGeometry().setAttribute('position', new Float32BufferAttribute(pos, 3)).setAttribute('color', new Float32BufferAttribute(alfa, 4));
}

/** Lo que el estudio cambia de la escena. */
export interface EscenaDelAmbiente {
  renderer: WebGLRenderer;
  scene: Scene;
  sol: DirectionalLight;
  /** El color del cielo del mundo: el mismo objeto que va en `scene.background`. */
  cielo: Color;
}

export interface TokensDelEstudio {
  alto: Color;
  bajo: Color;
  cuadricula: Color;
}

/** `mundo`: todo como en la prueba. `fondo`: el fondo y el piso de estudio con la luz del mundo (materiales de siempre). `estudio`: todo. */
export type ClaseDeAmbiente = 'mundo' | 'fondo' | 'estudio';

export class AmbienteEstudio {
  /** El piso y su cuadrícula. */
  readonly grupo = new Group();
  private readonly fondo = new DataTexture(new Uint8Array(PASOS_DEGRADADO * 4), 1, PASOS_DEGRADADO);
  private readonly raya = new LineBasicMaterial({ vertexColors: true, transparent: true, opacity: OPACIDAD_CUADRICULA, depthWrite: false, toneMapped: false });
  private readonly piso: Mesh;
  private entorno: WebGLRenderTarget | null = null;
  private puesta: ClaseDeAmbiente = 'mundo';
  private muestras: { estudio: Group; comunes: Group } | null = null;

  constructor(private readonly e: EscenaDelAmbiente) {
    this.grupo.name = 'bl-estudio';
    this.grupo.visible = false;
    this.fondo.colorSpace = SRGBColorSpace;
    this.fondo.minFilter = this.fondo.magFilter = LinearFilter;
    this.piso = new Mesh(new PlaneGeometry(PISO_M, PISO_M).rotateX(-Math.PI / 2), new ShadowMaterial({ opacity: SOMBRA_PISO }));
    this.piso.name = 'bl-piso-estudio';
    this.piso.receiveShadow = true;
    this.piso.userData.recibeSombra = true;
    const lineas = new LineSegments(cuadricula(), this.raya);
    lineas.position.y = 0.002;
    this.grupo.add(this.piso, lineas);
    for (const o of this.grupo.children) o.raycast = () => {};
  }

  get clase(): ClaseDeAmbiente {
    return this.puesta;
  }

  /** Los colores, al arrancar y al cambiar de tema. El fondo es siempre la misma textura: quien la guardó para devolverla devuelve la de ahora. */
  pintar(t: TokensDelEstudio): void {
    (this.fondo.image.data as Uint8Array).set(degradado(t.bajo, t.alto));
    this.fondo.needsUpdate = true;
    this.raya.color.copy(t.cuadricula);
  }

  /** Pone el ambiente. Llamarlo en cada cuadro no cuesta: solo cambia lo que no está. El fondo que otro puso (la mesa de detalle) se respeta. */
  poner(clase: ClaseDeAmbiente): void {
    const { scene, cielo } = this.e;
    const [quiere, sobra] = clase === 'mundo' ? [cielo, this.fondo] : [this.fondo, cielo];
    if (scene.background === sobra) scene.background = quiere;
    if (clase === this.puesta) return;
    this.puesta = clase;
    this.alumbrar(clase === 'estudio');
    this.grupo.visible = clase !== 'mundo';
  }

  private alumbrar(estudio: boolean): void {
    const { renderer, scene, sol } = this.e;
    if (estudio) this.entorno ??= this.generar();
    renderer.toneMapping = estudio ? NeutralToneMapping : NoToneMapping;
    scene.environment = estudio ? (this.entorno?.texture ?? null) : null;
    scene.environmentIntensity = estudio ? ENTORNO : 1;
    sol.intensity = estudio ? SOL : 2.2;
    if (estudio) return;
    // El sol del mundo viene siempre del mismo lado; con sombras, además, sigue a lo que se mira.
    sol.position.set(6, 12, -4);
    sol.target.position.set(0, 0, 0);
    this.sombra(12, 1, 60, 1, -0.0005, 0.02);
  }

  /** El estudio dibujado: un cuarto con paneles de luz, ya desenfocado para cada aspereza. null sin placa de video (Node). */
  private generar(): WebGLRenderTarget | null {
    const { renderer } = this.e;
    if (typeof renderer.compile !== 'function') return null;
    const cuarto = new RoomEnvironment();
    const pmrem = new PMREMGenerator(renderer);
    try {
      return pmrem.fromScene(cuarto, 0.04);
    } finally {
      cuarto.dispose();
      pmrem.dispose();
    }
  }

  /** El sol y su sombra alrededor de `centro`: ajustada a lo que se arma (`radioM`), para que salga fina también en un motor de un palmo. */
  seguir(centro: Vector3, radioM: number): void {
    const { sol } = this.e;
    const r = Math.min(12, Math.max(0.4, radioM * 1.6));
    sol.target.position.copy(centro);
    sol.position.copy(centro).addScaledVector(DESDE, 4 * r + 4);
    this.sombra(r, 0.5, 8 * r + 8, 6, -0.0006, 0.01);
  }

  private sombra(medio: number, cerca: number, lejos: number, radio: number, sesgo: number, sesgoNormal: number): void {
    const s = this.e.sol.shadow;
    const c = s.camera;
    s.radius = radio;
    s.bias = sesgo;
    s.normalBias = sesgoNormal;
    if (c.right === medio && c.far === lejos && c.near === cerca) return;
    [c.left, c.right, c.top, c.bottom, c.near, c.far] = [-medio, medio, medio, -medio, cerca, lejos];
    c.updateProjectionMatrix();
  }

  /** Lo que esconde el piso: aislar unas piezas. */
  verPiso(si: boolean): void {
    this.grupo.visible = si && this.puesta !== 'mundo';
  }

  // ——— Sin tirones ———

  /**
   * Compila lo que hace falta en los dos ambientes, con uno de cada material guardado para que los programas no se suelten al rehacer el taller. Así empezar la prueba o volver no espera a la
   * placa de video. `mundo`: lo que se esconde en el taller y se verá al probar.
   */
  preparar(camara: Camera, mundo: Object3D): void {
    const { renderer, scene } = this.e;
    if (typeof renderer.compile !== 'function') return;
    this.muestras ??= this.muestrario();
    const estaba = this.puesta === 'estudio';
    if (estaba) renderer.compile(this.muestras.estudio, camara, scene);
    renderer.compile(this.muestras.comunes, camara, scene);
    if (!estaba) return;
    this.alumbrar(false);
    try {
      renderer.compile(this.muestras.comunes, camara, scene);
      renderer.compile(mundo, camara, scene);
    } finally {
      this.alumbrar(true);
    }
  }

  private muestrario(): { estudio: Group; comunes: Group } {
    const caja = new BoxGeometry(0.1, 0.1, 0.1);
    caja.setAttribute('color', new Float32BufferAttribute(new Float32Array(caja.getAttribute('position').count * 3), 3));
    const de = (ms: Material[]) => new Group().add(...ms.map((m) => new Mesh(caja, m)));
    const estudio = de(muestrasDeEstudio());
    estudio.add(new LineSegments(caja, bordeDeEstudio(new Color())), contornoGrueso(caja, new Color()));
    const comunes = de([new MeshToonMaterial(), new MeshToonMaterial({ vertexColors: true }), new MeshToonMaterial({ transparent: true }), new MeshBasicMaterial(), new MeshBasicMaterial({ side: BackSide }), new MeshBasicMaterial({ transparent: true })]);
    comunes.add(new LineSegments(caja, new LineBasicMaterial({ transparent: true })));
    return { estudio, comunes };
  }

  /** La placa de video perdió lo suyo: el entorno se vuelve a generar. */
  alRecuperar(): void {
    this.entorno = null;
    if (this.puesta === 'estudio') this.alumbrar(true);
  }
}
