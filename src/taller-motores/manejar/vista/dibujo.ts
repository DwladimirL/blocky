// Taller de motores (F21) · «Manejar»: cómo se dibuja cada cuadro. Primero el mundo, aparte y con su profundidad; luego pasa al lienzo corrido por el movimiento (motion blur), y encima va la
// cabina, que viaja con quien maneja. Al final, el ojo: nítido donde mira, y hacia las orillas se pierde detalle y tiembla más (`vistazo.ts`). La cabina se dibuja en su propio marco: ahí el que da vueltas es el sol, y las sombras no tiemblan lejos del origen.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import type { Prestamo } from '../../escena';
import type { Encuadre } from '../camaras';
import type { Vista } from '../desmayo';
import type { EnFantasma } from '../fantasma';
import { Persigue, type SitioM } from '../persigue';
import type { Pista } from '../pista';
import type { CarroVisto } from '../repite';
import { Pupila } from '../pupila';
import { Volante } from '../volante';
import { Afuera } from './afuera';
import { Cabeza } from './cabeza';
import { Cabina, EN_RELOJES, OJO, materiales, type Materiales } from './cabina';
import { Chasis } from './chasis';
import { compilar, destapar, mezclasDeSombra } from './ensayo';
import { CarroFantasma } from './fantasma';
import { CAPA_CERCA, GIRA_CIELO, HACIA_EL_SOL, type Mundo } from './mundo';
import { PARABRISAS, Parabrisas } from './parabrisas';
import { soltarGrupo } from './formas';
import { Parpados } from './parpados';
import { Rastro } from './rastro';
import type { Escala, Lectura } from './relojes';
import { CAPA_SENALES } from './senales';
import { ORILLA_M } from './terreno';
import { LEJOS_DEL_FOCO, Vistazo } from './vistazo';

export type Modo = 'completa' | 'desnuda' | 'motor';
/** Desde dónde se ve: el asiento, el cofre, o una cámara que lo persigue. */
export type Lado = 'adentro' | 'cofre' | 'atras';

interface Nivel {
  /** Puntos por cada punto de la pantalla, como mucho, y qué parte de ellos lleva el mundo. */
  puntos: number;
  mundo: number;
  /** Muestras por punto en los bordes, y copias del corrido por movimiento. */
  bordes: number;
  corrido: number;
  /** Copias con que se borran las orillas de la vista; 0: quedan nítidas. */
  orilla: number;
  /** Se dibuja un espejo cada tantos cuadros. */
  espejos: number;
  sombra: number;
  sombraCabina: number;
  matas: boolean;
  /** Nubes de humo y de tierra, como mucho. */
  nubes: number;
}
/** En una pantalla grande y fina, el lienzo con bordes suaves pasaría de lo que una tablet presta de memoria. */
const PUNTOS_MAX = 4.6e6;
/** De más a menos. Si la máquina no alcanza, se baja de uno en uno. */
export const NIVELES: readonly Nivel[] = [
  { puntos: 2, mundo: 1, bordes: 4, corrido: 10, orilla: 12, espejos: 2, sombra: 2048, sombraCabina: 2048, matas: true, nubes: 240 },
  { puntos: 1.5, mundo: 1, bordes: 4, corrido: 8, orilla: 10, espejos: 3, sombra: 2048, sombraCabina: 2048, matas: true, nubes: 200 },
  { puntos: 1.25, mundo: 0.85, bordes: 4, corrido: 6, orilla: 7, espejos: 4, sombra: 2048, sombraCabina: 1024, matas: true, nubes: 120 },
  { puntos: 1, mundo: 0.8, bordes: 2, corrido: 0, orilla: 0, espejos: 8, sombra: 1024, sombraCabina: 1024, matas: false, nubes: 60 },
];
export type Calidad = 'auto' | 'alta' | 'media' | 'baja';
const DE_CALIDAD: Record<Exclude<Calidad, 'auto'>, number> = { alta: 0, media: 2, baja: 3 };

/** Lo que gira el volante por cada vuelta de las ruedas de adelante. */
export const VUELTA_VOLANTE = 13;
/** Lo que la cámara tarda en cerrar: de ahí lo corrido que se ve todo. */
const OBTURADOR_S = 1 / 95;
/** Cuánto se mueve el sol o el volante, en radianes, para volver a dibujar las sombras de adentro; y cada cuántos turnos, aunque nada se mueva. */
const SOMBRA = { solRad: 0.0035, giroRad: 0.012, cada: 20 } as const;
const CAMPO = { quieto: 58, rapido: 69, porG: 1.6 };
/** En pantallas casi cuadradas, como un iPad, las orillas cortan los espejos: ahí se ve desde más atrás en el asiento, en metros, en vez de abrir el campo, que aleja la pista. */
const ATRAS_M = 0.12;
const atrasM = (aspecto: number): number => ATRAS_M * Math.min(1, Math.max(0, (1.58 - aspecto) / 0.13)) * Math.min(1, Math.max(0, (aspecto - 0.5) / 0.2));
/** Dónde queda el motor en el carro, y lo más que puede ocupar: los muy grandes se encogen para caber. */
const MOTOR = { z: 1.43, bajo: 0.2, ancho: 0.84, alto: 0.72, largo: 0.92, escala: 0.122 } as const;

const FINAL_V = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }';
const FINAL_F = `
uniform sampler2D color; uniform sampler2D hondo; uniform mat4 antes; uniform float cuanto; uniform vec2 parte; varying vec2 vUv;
${LEJOS_DEL_FOCO}
#ifdef VIDRIO
${PARABRISAS}
#endif
vec3 saca( vec2 p ){ return min( texture2D( color, clamp( p, 0.001, 0.999 ) * parte ).rgb, vec3( 14.0 ) ); }
#ifdef AFUERA
// El carro va con la cámara: su alfa es cero, y ni se corre ni mancha lo de atrás.
vec4 sacaA( vec2 p ){ vec4 q = texture2D( color, clamp( p, 0.001, 0.999 ) * parte ); float a = smoothstep( 0.0, 0.9, q.a ); return vec4( min( q.rgb, vec3( 14.0 ) ) * a, a ); }
#endif
void main(){
  vec3 c = saca( vUv );
  #if CORRIDO > 0
  vec4 p = antes * vec4( vUv * 2.0 - 1.0, texture2D( hondo, vUv * parte ).r * 2.0 - 1.0, 1.0 );
  vec2 v = ( vUv - ( p.xy / p.w * 0.5 + 0.5 ) ) * cuanto;
  // Lo que se mira se sigue con los ojos y queda quieto; lo de las orillas pasa de largo (radial motion blur).
  float m = lejosDelFoco( vUv );
  v *= mix( 1.0, mix( 0.35, 1.8, m ), min( enfoque, 1.0 ) );
  v *= min( 1.0, mix( 0.045, mix( 0.02, 0.07, m ), min( enfoque, 1.0 ) ) / max( length( v ), 1e-5 ) );
  float az = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
  #ifdef AFUERA
  vec4 junto = vec4( 0.0 );
  for ( int i = 0; i < CORRIDO; i ++ ) junto += sacaA( vUv + v * ( ( float( i ) + az ) / float( CORRIDO ) - 0.5 ) );
  c = mix( c, junto.rgb / max( junto.a, 0.01 ), sacaA( vUv ).a * step( 0.01, junto.a ) );
  #else
  c = vec3( 0.0 );
  for ( int i = 0; i < CORRIDO; i ++ ) c += saca( vUv + v * ( ( float( i ) + az ) / float( CORRIDO ) - 0.5 ) );
  c /= float( CORRIDO );
  #endif
  #endif
  #ifdef VIDRIO
  c = c * 0.97 + parabrisas( vUv );
  #endif
  vec2 q = vUv - 0.5;
  gl_FragColor = vec4( ( c + vec3( 0.012, 0.014, 0.017 ) ) * ( 1.0 - 0.5 * dot( q, q ) ), 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Dónde va cada espejo, hacia dónde mira y cuánto abarca. */
const ESPEJOS = [
  { en: [0.95, 1, -0.1], giro: -0.02, w: 256, h: 148, campo: 30 },
  { en: [0, 1.25, -0.5], giro: 0, w: 512, h: 140, campo: 14 },
  { en: [-0.95, 1, -0.1], giro: 0.02, w: 256, h: 148, campo: 30 },
] as const;

export interface CuadroManejo {
  carro: CarroVisto;
  lectura: Lectura;
  modo: Modo;
  lado: Lado;
  /** Lo que se mueve la cabeza, de 0 a 1, y si se corre la imagen con la velocidad. */
  movimiento: number;
  corrido: boolean;
  /** Cuánto se pierden el detalle y la quietud hacia las orillas: 0 nada, 1 lo normal, 2 el doble. */
  enfoque: number;
  /** Si del espejo cuelga algo. */
  colgante: boolean;
  /** Las franjas antes de cada curva. */
  franjas: boolean;
  /** «Moriste»: lo que se le va la vista; `null` si está despierto. */
  desmayo?: Vista | null;
  /** Por dónde va el carro de la mejor vuelta, y a cuántos metros está la raya; `null`, no se ve. */
  fantasma?: (EnFantasma & { raya: number }) | null;
  /** En la repetición, quién filma: manda sobre `lado`. */
  encuadre?: Encuadre | null;
}

export class Dibujo {
  readonly cabina: Cabina;
  readonly cabeza: Cabeza;
  private readonly volante = new Volante();
  private readonly M: Materiales;
  private readonly chasis: Chasis;
  private readonly rastro: Rastro;
  private readonly fantasma: CarroFantasma;
  private readonly sitioMotor = new THREE.Group();
  private readonly escena = new THREE.Scene();
  private readonly sol = new THREE.DirectionalLight('#ffe6c2', 4.2);
  private readonly cielo = new THREE.HemisphereLight('#c9dcf0', '#3a3833', 0.5);
  private readonly foco = new THREE.PointLight('#fff0dd', 0, 2.2, 2);
  private readonly camara = new THREE.PerspectiveCamera(CAMPO.quieto, 1, 0.3, 1500);
  private readonly dentro = new THREE.PerspectiveCamera(CAMPO.quieto, 1, 0.05, 14);
  private readonly espejos = ESPEJOS.map((e) => {
    const t = new THREE.WebGLRenderTarget(e.w, e.h, { type: THREE.HalfFloatType, samples: 4 });
    const c = new THREE.PerspectiveCamera(e.campo, e.w / e.h, 0.3, 700);
    c.matrixAutoUpdate = false;
    const local = new THREE.Matrix4().compose(new THREE.Vector3(...e.en), new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.02, e.giro, 0, 'YXZ')), new THREE.Vector3(1, 1, 1));
    return { t, c, local };
  });
  private rt: THREE.WebGLRenderTarget | null = null;
  private readonly vistazo = new Vistazo();
  private readonly parpados = new Parpados();
  private readonly parabrisas = new Parabrisas();
  private readonly pupila = new Pupila();
  private readonly final = new THREE.ShaderMaterial({
    uniforms: { color: { value: null }, hondo: { value: null }, antes: { value: new THREE.Matrix4() }, cuanto: { value: 0 }, parte: { value: new THREE.Vector2(1, 1) }, ...this.vistazo.foco, ...this.parabrisas.uniforms },
    vertexShader: FINAL_V,
    fragmentShader: FINAL_F,
    defines: { CORRIDO: 0 },
    depthTest: false,
    depthWrite: false,
  });
  private readonly cuadroEntero = new FullScreenQuad(this.final);
  /** El marco del carro en la pista. */
  private readonly marco = new THREE.Matrix4();
  private readonly ojo = new THREE.Object3D();
  /** El mismo, sacudido: así se ve la cabina. */
  private readonly ojoCabina = new THREE.Object3D();
  private readonly previa = new THREE.Matrix4();
  private hayPrevia = false;
  private readonly medida = new THREE.Vector2(2, 2);
  nivel = 1;
  private parte = 1;
  private van = 0;
  private cualEspejo = 0;
  private escribe = 0;
  private tocaCentro = false;
  private luz = 1;
  private readonly solVe = new THREE.Vector3();
  private hayVidrio = false;
  private porFuera: Afuera | null = null;
  private readonly persigue = new Persigue();
  private lado: Lado | null = null;
  private fuera = false;
  /** El suelo bajo el carro: su marco sin lo que se ladea ni lo que se hunde. */
  private readonly piso = new THREE.Matrix4();
  private campo: number = CAMPO.quieto;
  private modo: Modo | null = null;

  constructor(private readonly p: Prestamo, private readonly mundo: Mundo, private readonly pista: Pista, public escala: Escala, radioRuedaM: number) {
    this.M = materiales(escala.estilo);
    this.cabina = new Cabina(escala, this.M, pista, this.espejos.map((e) => e.t.texture));
    this.chasis = new Chasis(radioRuedaM);
    this.cabeza = new Cabeza(pista);
    this.rastro = new Rastro(mundo);
    mundo.escena.add(this.rastro.grupo);
    this.fantasma = new CarroFantasma(mundo, pista, getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || 'gold');
    const { escena, sol, foco } = this;
    escena.environment = mundo.entorno;
    sol.castShadow = true;
    sol.shadow.bias = -0.0004;
    sol.shadow.normalBias = 0.004;
    sol.shadow.radius = 2.2;
    sol.target.position.set(0, 0.9, 0.9);
    foco.position.set(0, 1.15, 1.3);
    this.sitioMotor.position.z = MOTOR.z;
    escena.add(sol, sol.target, this.cielo, foco, this.cabina.grupo, this.chasis.grupo, this.sitioMotor);
    this.camara.matrixAutoUpdate = false;
    this.camara.layers.enable(CAPA_CERCA);
    this.camara.layers.enable(CAPA_SENALES);
    this.ojo.rotation.order = this.ojoCabina.rotation.order = 'YXZ';
    this.sitioMotor.add(p.motor);
    this.acomodarMotor();
  }

  /** La velocidad, en otra unidad: los relojes y los letreros de la orilla. */
  conEscala(e: Escala): void {
    if (e.unidad !== this.escala.unidad) this.cabina.conEscala(e);
    this.escala = e;
    this.mundo.senales?.enUnidad(e.unidad);
  }

  /** El motor, centrado entre los largueros y a su tamaño; si es enorme, encogido hasta que quepa. */
  acomodarMotor(): void {
    const caja = this.p.caja();
    const tam = caja.getSize(new THREE.Vector3());
    const e = Math.min(MOTOR.escala, MOTOR.ancho / tam.x, MOTOR.alto / tam.y, MOTOR.largo / tam.z);
    const c = caja.getCenter(new THREE.Vector3());
    this.sitioMotor.scale.setScalar(e);
    this.sitioMotor.position.set(-c.x * e, MOTOR.bajo - caja.min.y * e, MOTOR.z - c.z * e);
    this.p.motor.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && !(m.material as THREE.Material).transparent) m.castShadow = m.receiveShadow = true;
    });
  }

  // — Tamaño y calidad —
  medir(ancho: number, alto: number): void {
    if (ancho < 2 || alto < 2) return;
    this.medida.set(ancho, alto);
    this.armarLienzos();
  }

  ponerNivel(n: number): void {
    const k = Math.max(0, Math.min(NIVELES.length - 1, n));
    if (k === this.nivel && this.rt) return;
    this.nivel = k;
    this.armarLienzos();
  }

  /** Con qué parte de los puntos de cada lado se dibuja el mundo: en una esquina del mismo lienzo, así que cambiarla no cuesta nada. La cabina y sus relojes van siempre enteros. */
  ponerParte(x: number): void {
    this.parte = x;
  }

  private armarLienzos(): void {
    const { renderer: r } = this.p;
    const { x: w, y: h } = this.medida;
    const q = NIVELES[this.nivel]!;
    const puntos = Math.min(q.puntos, window.devicePixelRatio || 1, Math.sqrt(PUNTOS_MAX / Math.max(1, w * h)));
    r.setPixelRatio(puntos);
    r.setSize(w, h, false);
    const [a, b] = [w, h].map((v) => Math.max(2, Math.round(v * puntos * q.mundo))) as [number, number];
    this.rt?.depthTexture?.dispose();
    this.rt?.dispose();
    this.rt = new THREE.WebGLRenderTarget(a, b, { type: THREE.HalfFloatType, samples: q.bordes, depthTexture: new THREE.DepthTexture(a, b, THREE.UnsignedIntType) });
    this.final.uniforms.color!.value = this.rt.texture;
    this.final.uniforms.hondo!.value = this.rt.depthTexture;
    if (this.final.defines.CORRIDO !== q.corrido) {
      this.final.defines.CORRIDO = q.corrido;
      this.final.needsUpdate = true;
    }
    this.vistazo.medir(Math.floor(w * puntos), Math.floor(h * puntos), q.orilla);
    this.mundo.ponerSombra(q.sombra, q.sombra > 1024 ? 78 : 52);
    const s = this.sol.shadow;
    if (s.mapSize.x !== q.sombraCabina) {
      s.mapSize.set(q.sombraCabina, q.sombraCabina);
      s.map?.dispose();
      s.map = null;
    }
    this.rastro.caben = q.nubes;
    if (q.matas) this.camara.layers.enable(CAPA_CERCA);
    else this.camara.layers.disable(CAPA_CERCA);
    this.hayPrevia = false;
  }

  /** Dibuja una vez, en un punto, todo lo que puede salir en la vuelta: el camino entero con sus sombras, la cabina y el motor con sus llamas, y los acabados de cada calidad. Después nada se prepara a media recta. */
  async ensayar(dice: (v: number) => void, sigue: () => boolean): Promise<void> {
    const { mundo, camara, dentro, escena, final } = this;
    const { renderer: r } = this.p;
    const respira = async (v: number) => {
      dice(v);
      await new Promise((ya) => setTimeout(ya, 0));
      return sigue();
    };
    if (!this.rt) return;
    if (!this.porFuera) (this.porFuera = new Afuera(mundo, this.M.pintura.color)).ver(false);
    r.toneMapping = THREE.ACESFilmicToneMapping;
    await compilar(r, mundo.escena, camara, this.rt);
    if (!(await respira(0.3))) return;
    await compilar(r, escena, dentro, null);
    if (!(await respira(0.5))) return;
    // Compilar no alcanza: hasta que se dibuja, la tarjeta no termina de armar el programa ni recibe la geometría.
    const capas = camara.layers.mask;
    camara.layers.enableAll();
    const sombras = [mundo.escena, escena].map((e) => {
      const g = mezclasDeSombra(e);
      e.add(g);
      return g;
    });
    const tapar = [destapar(mundo.escena), destapar(escena)];
    const partes = mundo.porPartes();
    let va = true;
    for (let i = 0; i < partes && va; i++) {
      mundo.soloParte(i);
      r.shadowMap.needsUpdate = true;
      this.rt.viewport.set(0, 0, 1, 1);
      r.setRenderTarget(this.rt);
      r.render(mundo.escena, camara);
      va = await respira(0.5 + (0.3 * (i + 1)) / partes);
    }
    if (va) {
      r.setRenderTarget(null);
      r.setViewport(0, 0, 1, 1);
      r.shadowMap.needsUpdate = true;
      r.render(escena, dentro);
    }
    tapar.forEach((f) => f());
    for (const g of sombras) {
      g.removeFromParent();
      soltarGrupo(g);
    }
    camara.layers.mask = capas;
    const eran = { ...final.defines };
    for (const [i, { corrido, orilla }] of NIVELES.entries()) {
      if (!va || !(va = await respira(0.85 + 0.05 * i))) return;
      r.setViewport(0, 0, 1, 1);
      for (const mas of [{ VIDRIO: 1 }, {}, { AFUERA: 1 }]) {
        final.defines = { CORRIDO: corrido, ...mas };
        final.needsUpdate = true;
        this.cuadroEntero.render(r);
      }
      this.vistazo.ensayar(r, orilla);
      final.defines = { ...eran };
      final.needsUpdate = true;
      r.setViewport(0, 0, this.medida.x, this.medida.y);
    }
    this.hayPrevia = false;
  }

  // — Dónde va el carro —
  private readonly T = new THREE.Vector3();
  private readonly L = new THREE.Vector3();
  private readonly U = new THREE.Vector3();
  private readonly gira = new THREE.Matrix4();
  private ponerCarro(k: CarroVisto): void {
    const { T, L, U, marco } = this;
    const p = this.pista.punto(k.sM);
    const sube = Math.atan(p.cuesta);
    T.set(Math.sin(p.rumbo) * Math.cos(sube), Math.sin(sube), Math.cos(p.rumbo) * Math.cos(sube));
    L.set(Math.cos(p.rumbo) * Math.cos(p.peralte), -Math.sin(p.peralte), -Math.sin(p.rumbo) * Math.cos(p.peralte));
    U.crossVectors(T, L).normalize();
    L.crossVectors(U, T);
    const [x, y, z] = Math.abs(k.xM) > 4.45 && Math.abs(k.xM) < ORILLA_M ? this.mundo.terreno.orilla(k.sM, k.xM) : this.mundo.sobre(k.sM, k.xM);
    this.piso.makeBasis(L, U, T).setPosition(x, y, z).multiply(this.gira.makeRotationY(k.desvia));
    marco.makeBasis(L, U, T).setPosition(x, y + k.altoM, z);
    marco.multiply(this.gira.makeRotationFromEuler(E.set(-k.peso.cabeceo, k.desvia, k.peso.ladeo, 'YXZ')));
  }

  private ponerOjo(d: CuadroManejo): void {
    const { ojo, cabeza: c } = this;
    if (d.modo === 'motor') {
      ojo.position.set(0.3 + c.x, 1.13 + c.y, 0.56 + c.z);
      ojo.rotation.set(0, 0, 0);
      M1.lookAt(ojo.position, V.set(0, 0.68, 1.5), V2.set(0, 1, 0));
      ojo.quaternion.setFromRotationMatrix(M1);
    } else if (d.lado === 'cofre' && d.modo === 'completa') {
      ojo.position.set(c.x * 0.3, 1.16 + c.y * 0.4, 1.62);
      ojo.rotation.set(-0.06 - c.baja, Math.PI + c.mira * 0.5, c.ladea);
    } else {
      const sin = d.modo === 'desnuda';
      ojo.position.set(OJO.x + c.x, OJO.y + c.y + (sin ? 0.03 : 0), OJO.z + c.z - atrasM(this.medida.x / this.medida.y));
      ojo.rotation.set((sin ? -0.17 : -0.1) - c.baja, Math.PI + c.mira, c.ladea);
    }
    ojo.updateMatrix();
    // El que tiembla es el carro, no el camino: la cabina se sacude alrededor de unos ojos que siguen clavados en la pista.
    const { ojoCabina: o } = this;
    const s = c.tiembla;
    o.position.set(ojo.position.x + s.x, ojo.position.y + s.y, ojo.position.z);
    o.rotation.set(ojo.rotation.x - s.baja, ojo.rotation.y, ojo.rotation.z + s.ladea);
    o.updateMatrix();
  }

  /** Detrás del carro, en la pista: la cámara no cuelga de él, así que se le ve ladearse, hundirse y derrapar. */
  private ponerPersigue(dt: number, d: CuadroManejo): void {
    const { carro: k } = d;
    const { en, mira } = this.persigue.avanzar(dt, { sM: k.sM, xM: k.xM, desvia: k.desvia, ladoMs: k.ladoMs, vMs: k.vMs, ejeG: k.ejeG }, d.movimiento, this.pista.paredM(k.sM));
    const a = this.enElAire(V, en);
    const b = this.enElAire(V2, mira);
    // Se ladea con el peralte, pero menos: el horizonte manda.
    V3.set(0, 1, 0).lerp(this.U, 0.45).normalize();
    this.camara.matrix.lookAt(a, b, V3).setPosition(a);
  }
  /** Un petardo que sale ardiendo por el escape: solo se ve desde afuera. */
  llamarada(cuanto: number): void {
    if (this.fuera) this.porFuera?.llamarada(cuanto);
  }
  private enElAire(v: THREE.Vector3, q: SitioM): THREE.Vector3 {
    v.set(...(Math.abs(q.xM) > 4.45 && Math.abs(q.xM) < ORILLA_M ? this.mundo.terreno.orilla(q.sM, q.xM) : this.mundo.sobre(q.sM, q.xM)));
    v.y += q.altoM;
    return v;
  }
  /** El carro por fuera, y lo que hacen sus ruedas. */
  private ponerAfuera(dt: number, k: CarroVisto, cielo: number): void {
    const v = k.vMs;
    const traba = k.traba > 0.02;
    this.porFuera!.cuadro(dt, {
      marco: this.marco,
      piso: this.piso,
      bache: [1.38, 1.38, -1.38, -1.38].map((z, i) => this.pista.bacheM(k.sM + z, k.xM + (i % 2 ? -0.79 : 0.79))),
      dobla: k.ruedasRad,
rueda: [v, traba ? v * (1 - k.traba) : v + (k.marcha.atras ? -1 : 1) * k.marcha.tren.deslizaMs],
      frenaMs: v,
      freno: Math.max(k.marcha.freno, k.mano),
      luz: this.luz,
      cielo,
    });
  }

  /** A dónde mira: la pista de un segundo más adelante, o el motor si es lo que se ve. Y dónde caen los relojes, que se leen de reojo y no se borran. */
  private mirar(dt: number, d: CuadroManejo): void {
    const { vistazo, camara, dentro, cabeza: c } = this;
    const v = d.carro.vMs;
    if (d.modo === 'motor') V.set(0, -0.35, 0);
    else if (d.encuadre) V.set(0, 0, 0);
    else {
      V.set(...this.mundo.sobre(d.carro.sM + Math.min(60, Math.max(14, 1.1 * v)), d.carro.xM * 0.5, 0.3)).project(camara);
      if (v < -0.5 || V.z > 1) V.set(0, 0.12, 0);
    }
    V2.copy(EN_RELOJES).project(dentro);
    vistazo.mirar(dt, V, d.lado !== 'adentro' || d.modo === 'motor' ? null : V2);
    // Con la vista quieta, la secuencia es solo el fundido: nada de ver doble.
    vistazo.cuanto(d.enfoque * d.movimiento * (d.encuadre ? 0 : d.modo === 'motor' || this.fuera ? 0.5 : 1), Math.abs(v), this.fuera ? QUIETA : c.tiembla, d.movimiento > 0 ? (d.desmayo?.borra ?? 0) : 0);
  }

  cuadro(dt: number, d: CuadroManejo): void {
    const { p, mundo, camara, dentro, cabina, chasis, carroV, marco } = this;
    const { renderer: r } = p;
    const { carro: k } = d;
    const v = k.vMs;
    if (!this.rt) return;
    if (d.modo !== this.modo) {
      this.modo = d.modo;
      p.seVe = this.sitioMotor.visible = this.chasis.grupo.visible = d.modo !== 'completa';
      chasis.verMandos(d.modo === 'desnuda');
      this.foco.intensity = d.modo === 'completa' ? 0 : 0.9;
      const R = d.modo === 'completa' ? 1.9 : 2.3;
      Object.assign(this.sol.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: 1, far: R * 6 });
      this.sol.shadow.camera.updateProjectionMatrix();
      cabina.grupo.position.y = d.modo === 'desnuda' ? 0.05 : 0;
      this.hayPrevia = false;
    }
    if (d.lado !== this.lado) {
      // De una vista a otra no se corre la imagen.
      this.lado = d.lado;
      this.hayPrevia = false;
      this.persigue.saltar();
    }
    const filma = d.encuadre ?? null;
    if (filma?.corta) {
      this.hayPrevia = false;
      this.vistazo.saltar();
    }
    const fuera = (this.fuera = filma !== null || (d.lado === 'atras' && d.modo === 'completa'));
    if (fuera) this.porFuera ??= new Afuera(mundo, this.M.pintura.color);
    this.porFuera?.ver(fuera);
    cabina.ver(d.modo, d.lado === 'cofre');
    const { ejeG } = k;
    const arrastraMs = Math.max(k.resbalaDelante > 1 ? k.arrastraDelanteMs : 0, k.resbalaAtras > 1 ? k.arrastraAtrasMs : 0);
    const sucio = k.raspa ? 1 : k.piso === 'pasto' ? 0.9 : k.piso === 'piano' ? 0.5 : 0;
    this.cabeza.avanzar(dt, { ejeG, ladoG: k.ladoG, carga: k.carga, velMs: v, cabeceo: k.peso.cabeceo, ladeo: k.peso.ladeo, sM: k.sM, xM: k.xM, desvia: k.desvia, giraRadS: k.giraRadS, arrastraMs, abs: k.abs ? 1 : 0, sucio: sucio * Math.min(1, k.rapidezMs / 10), duro: k.carro.resorteHz / 2.1, gastado: k.punto.gastado, cuesta: k.punto.cuesta, choque: dt > 0 ? k.choque : null }, d.movimiento);
    this.ponerCarro(k);
    this.rastro.cuadro(dt, k);
    mundo.franjas?.cuadro(v, d.franjas);
    this.ponerOjo(d);

    // — Las piezas que se mueven —
    cabina.cuadro(dt, this.volante.avanzar(dt, { giro: k.ruedasRad * VUELTA_VOLANTE, flojo: k.flojo, velMs: v }, d.movimiento), d.lectura, { ladoG: k.ladoG, ejeG, brincoG: k.carga - 1, cuesta: this.pista.punto(k.sM).cuesta, giraRadS: k.giraRadS, cuanto: d.movimiento, cuelga: d.colgante });
    if (!fuera && (this.escribe -= dt) <= 0) {
      // Los relojes y la pantalla del centro, en cuadros distintos: mandar las dos imágenes juntas se nota.
      this.escribe = 0.045;
      if ((this.tocaCentro = !this.tocaCentro)) {
        const q = this.pista.punto(k.sM);
        cabina.ubicar({ x: q.x, z: q.z, ladoG: k.ladoG, ejeG });
      } else cabina.escribir(d.lectura);
    }
    if (d.modo !== 'completa') {
      const hunde = [1, -1].map((l) => this.pista.bacheM(k.sM + 1.35, k.xM + l * 0.79) - k.altoM - k.peso.cabeceo * 1.38 - l * k.peso.ladeo * 0.79) as [number, number];
      chasis.cuadro(dt, { velMs: v, dobla: k.ruedasRad, hunde, frena: k.marcha.freno, rpm: k.marcha.rpm });
    }

    // — Las cámaras: con la velocidad se abre el campo, y en pantallas paradas también —
    // Al frenar se cierra y al salir se abre: el empujón se ve, además de sentirse en la cabeza.
    const quiere = CAMPO.quieto + ((CAMPO.rapido - CAMPO.quieto) * Math.min(1, Math.abs(v) / 75) ** 1.3 + CAMPO.porG * Math.max(-1.5, Math.min(1.2, ejeG))) * d.movimiento;
    this.campo += (quiere - this.campo) * Math.min(1, dt * 4.5);
    const aspecto = this.medida.x / this.medida.y;
    // Con la pantalla parada, quien filma abre el lente para que el carro quepa a lo ancho.
    const campo = filma ? Math.min(88, (Math.atan(Math.tan((filma.campo * Math.PI) / 360) * Math.max(1, 1.3 / aspecto)) * 360) / Math.PI) : Math.max(this.campo, Math.min(88, (Math.atan(Math.tan((36 * Math.PI) / 180) / aspecto) * 360) / Math.PI));
    for (const c of [camara, dentro]) {
      if (c.fov === campo && c.aspect === aspecto) continue;
      c.fov = campo;
      c.aspect = aspecto;
      c.updateProjectionMatrix();
    }
    if (filma) this.camara.matrix.lookAt(this.enElAire(V, filma.en), this.enElAire(V2, filma.mira), ARRIBA).setPosition(V);
    else if (fuera) this.ponerPersigue(dt, d);
    else camara.matrix.multiplyMatrices(marco, this.ojo.matrix);
    camara.updateMatrixWorld(true);
    dentro.matrixAutoUpdate = false;
    dentro.matrix.copy(this.ojoCabina.matrix);
    dentro.updateMatrixWorld(true);
    carroV.setFromMatrixPosition(marco);
    this.mirar(dt, d);
    this.fantasma.cuadro(d.fantasma ?? null, d.fantasma?.raya ?? 0, carroV);

    // — El mundo —
    r.autoClear = true;
    const n = mundo.luz.length;
    const pega = mundo.luz[((Math.round((k.sM + 0.6) / this.pista.cadaM) % n) + n) % n]!;
    this.luz += (pega - this.luz) * Math.min(1, dt * Math.max(6, v * 1.1));
    r.toneMappingExposure = this.pupila.avanzar(dt, this.luz);
    if (d.movimiento > 0) mundo.hora.value += dt;
    // Las sombras del camino, un espejo y la sombra de la cabina son lo que más cuesta: nunca dos en el mismo cuadro, o ese cuadro llega tarde.
    let pesado = (r.shadowMap.needsUpdate = mundo.acercar(carroV, this.T));
    const cubierto = this.pista.en(k.sM).lugar === 'tunel' ? 0.3 : 1;
    this.escena.environmentIntensity += (cubierto - this.escena.environmentIntensity) * Math.min(1, dt * 5);
    if (fuera) this.ponerAfuera(dt, k, this.escena.environmentIntensity);
    const q = NIVELES[this.nivel]!;
    // Al empezar, los tres de una vez: un espejo negro se nota.
    for (let i = this.van ? 2 : 0; d.modo === 'completa' && !fuera && (!this.van || (!pesado && this.van % q.espejos === 0)) && i < 3; i++) {
      // Uno a la vez: en un espejo no se nota que va un poco atrasado. Desde el cofre no se ve el del centro.
      this.cualEspejo = (this.cualEspejo + (d.lado === 'cofre' ? 2 : 1)) % 3;
      if (d.lado === 'cofre' && this.cualEspejo === 1) this.cualEspejo = 0;
      const e = this.espejos[this.cualEspejo]!;
      e.c.matrix.multiplyMatrices(marco, e.local);
      e.c.updateMatrixWorld(true);
      r.setRenderTarget(e.t);
      r.render(mundo.escena, e.c);
      if (this.van) pesado = true;
    }
    const [w, h] = [this.rt.width, this.rt.height].map((n) => Math.max(2, Math.round(n * this.parte))) as [number, number];
    this.rt.viewport.set(0, 0, w, h);
    (this.final.uniforms.parte!.value as THREE.Vector2).set(w / this.rt.width, h / this.rt.height);
    r.setRenderTarget(this.rt);
    r.render(mundo.escena, camara);

    // — Al lienzo, corrido por lo que avanzó —
    r.toneMapping = THREE.ACESFilmicToneMapping;
    const ahora = M1.multiplyMatrices(camara.projectionMatrix, camara.matrixWorldInverse);
    // El sol, visto desde el carro.
    const solVe = this.solVe.copy(HACIA_EL_SOL).applyMatrix4(M2.extractRotation(marco).transpose());
    if (this.hayVidrio !== (d.modo === 'completa' && d.lado === 'adentro')) {
      this.hayVidrio = !this.hayVidrio;
      if (this.hayVidrio) this.final.defines.VIDRIO = 1;
      else delete this.final.defines.VIDRIO;
      this.final.needsUpdate = true;
    }
    if (this.final.defines.AFUERA !== (fuera ? 1 : undefined)) {
      if (fuera) this.final.defines.AFUERA = 1;
      else delete this.final.defines.AFUERA;
      this.final.needsUpdate = true;
    }
    if (this.hayVidrio) this.parabrisas.cuadro(dentro, solVe, this.luz);
    const u = this.final.uniforms;
    (u.antes!.value as THREE.Matrix4).copy(this.previa).multiply(M2.copy(ahora).invert());
    u.cuanto!.value = this.hayPrevia && d.corrido ? Math.min(1, OBTURADOR_S / Math.max(dt, 0.004)) : 0;
    this.previa.copy(ahora);
    this.hayPrevia = true;
    r.setRenderTarget(null);
    this.cuadroEntero.render(r);

    // — La cabina, encima, con el sol y el cielo vistos desde el carro; desde afuera, nada —
    this.sol.intensity = 4.2 * this.luz;
    this.cielo.intensity = 0.5 * this.escena.environmentIntensity;
    this.sol.position.copy(this.sol.target.position).addScaledVector(solVe, 6);
    this.escena.environmentRotation.setFromRotationMatrix(M2.extractRotation(marco).transpose().multiply(M3.makeRotationY(GIRA_CIELO)));
    r.autoClear = false;
    if (!fuera) {
      r.shadowMap.needsUpdate = (!this.van || (!pesado && this.van % (this.nivel > 1 ? 3 : 2) === 1)) && this.cambiaSombra(solVe, d.modo);
      r.clearDepth();
      r.render(this.escena, dentro);
    }
    this.vistazo.dibujar(r);
    this.parpados.dibujar(r, d.desmayo ?? null, aspecto);
    r.autoClear = true;
    this.van++;
  }
  private readonly carroV = new THREE.Vector3();

  private readonly sombraDe = { sol: new THREE.Vector3(), giro: 9, hace: 0 };
  /** La sombra de adentro solo se vuelve a dibujar si el sol se movió visto desde el carro, o el volante con las manos. En una recta, casi nunca; en el túnel no hay. */
  private cambiaSombra(sol: THREE.Vector3, modo: Modo): boolean {
    const q = this.sombraDe;
    // Recién cambiada la calidad no hay sombra guardada.
    if (!this.sol.shadow.map) q.giro = 9;
    // Sin carrocería, el motor no para quieto.
    if (modo === 'completa') {
      if (this.luz < 0.02) return false;
      const giro = this.cabina.giro;
      const quieta = q.sol.distanceTo(sol) < SOMBRA.solRad && Math.abs(q.giro - giro) < SOMBRA.giroRad && !this.cabina.jala;
      if (quieta && ++q.hace < SOMBRA.cada) return false;
      q.giro = giro;
    }
    q.hace = 0;
    q.sol.copy(sol);
    return true;
  }

  /** Lo que tarda un cuadro entero en la tarjeta, en milisegundos: dibuja unos cuantos y espera a que terminen. */
  tarda(d: CuadroManejo, cuantos = 4): number {
    const gl = this.p.renderer.getContext();
    const punto = new Uint8Array(4);
    const espera = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, punto);
    this.cuadro(1 / 60, d);
    espera();
    const t = performance.now();
    for (let i = 0; i < cuantos; i++) this.cuadro(1 / 60, d);
    espera();
    return (performance.now() - t) / cuantos;
  }

  /** Empieza de nuevo desde otro sitio: lo de antes no cuenta para el corrido. */
  saltar(): void {
    this.hayPrevia = false;
    this.persigue.saltar();
    this.vistazo.saltar();
    this.pupila.saltar();
    this.volante.quieto();
    this.cabeza.calmar();
    this.rastro.saltar();
  }

  soltar(): void {
    this.p.motor.removeFromParent();
    this.cabina.soltar();
    this.chasis.soltar();
    this.porFuera?.soltar();
    this.rastro.soltar();
    this.fantasma.soltar();
    this.final.dispose();
    this.vistazo.soltar();
    this.parpados.soltar();
    this.cuadroEntero.dispose();
    this.rt?.depthTexture?.dispose();
    this.rt?.dispose();
    for (const e of this.espejos) e.t.dispose();
    this.sol.shadow.map?.dispose();
    this.sol.dispose();
  }
}

const E = new THREE.Euler();
const V = new THREE.Vector3();
const V2 = new THREE.Vector3();
const V3 = new THREE.Vector3();
const ARRIBA = new THREE.Vector3(0, 1, 0);
const QUIETA = { y: 0, ladea: 0 } as const;
const M1 = new THREE.Matrix4();
const M2 = new THREE.Matrix4();
const M3 = new THREE.Matrix4();

export const nivelDe = (c: Calidad): number => (c === 'auto' ? 1 : DE_CALIDAD[c]);
