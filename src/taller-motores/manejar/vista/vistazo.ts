// Taller de motores (F21) · «Manejar»: cómo mira el ojo. Nítido y quieto en el punto de la pista al que mira (gaze stabilization); de ahí a las orillas se va perdiendo detalle (foveated blur) y se
// nota más lo que tiembla el carro (peripheral shake mask). Se hace al final, sobre el cuadro ya dibujado, y solo fuera del centro: ahí no cuesta nada.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

const limita = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
/**
 * `claro`: hasta dónde se ve nítido, como parte de la media diagonal de la pantalla; de ahí hasta 1 crece parejo. `borra`: lo que se borra en la orilla, en altos de pantalla, de `desdeMs` a `hastaMs`.
 * `gira` y `acerca`: cuánto del temblor del carro llega a la orilla. Los relojes y sus luces se leen de reojo: en `relojes` altos de pantalla alrededor queda solo `lee` de todo eso.
 */
export const VISTAZO = { claro: 0.24, borra: 0.0075, desdeMs: 2, hastaMs: 62, gira: 1.1, acerca: 1.3, relojes: 0.3, lee: 0.2, tardaS: 0.28 } as const;

/** Qué tan lejos de donde se mira: 0 en el centro, 1 en la orilla. Lo usan los dos pasos. */
export const LEJOS_DEL_FOCO = `
uniform vec2 foco; uniform float ancho; uniform vec2 relojes; uniform float enfoque;
float lejosDelFoco( vec2 p ){
  float medio = 0.5 * length( vec2( ancho, 1.0 ) );
  return smoothstep( ${VISTAZO.claro.toFixed(2)}, 1.0, length( ( p - foco ) * vec2( ancho, 1.0 ) ) / medio );
}`;
const ORILLA_V = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }';
const ORILLA_F = `
uniform sampler2D foto; uniform float borra; uniform vec2 sacude; uniform float ido; varying vec2 vUv;
${LEJOS_DEL_FOCO}
void main(){
  vec2 k = vec2( ancho, 1.0 );
  float m = lejosDelFoco( vUv );
  m *= mix( ${VISTAZO.lee.toFixed(2)}, 1.0, smoothstep( 0.6, 1.2, length( ( vUv - relojes ) * k * vec2( 0.62, 1.0 ) ) / ${VISTAZO.relojes.toFixed(2)} ) );
  m = max( m, ido );
  if( m < 0.012 ) discard;
  vec2 d = ( vUv - foco ) * k;
  // Ladearse y cabecear: nada en el centro, todo en la orilla.
  vec2 va = ( vec2( - d.y, d.x ) * sacude.x + d * sacude.y ) * m;
  vec3 c = vec3( 0.0 );
  for( int i = 0; i < ORILLA; i ++ ){
    float r = sqrt( ( float( i ) + 0.5 ) / float( ORILLA ) );
    float a = float( i ) * 2.39996;
    // Al desmayarse se ve doble, además de borroso.
    float doble = ido * ( i % 2 == 0 ? 0.016 : - 0.016 );
    c += texture2D( foto, clamp( vUv + ( va + vec2( doble, 0.0 ) + vec2( cos( a ), sin( a ) ) * r * ( borra + 0.022 * ido ) * m ) / k, 0.001, 0.999 ) ).rgb;
  }
  gl_FragColor = vec4( c / float( ORILLA ), 1.0 );
}`;

export class Vistazo {
  /** Lo que comparten los dos pasos: dónde mira, el ancho de la pantalla por cada alto, dónde están los relojes (lejos, si no se ven) y cuánto se nota, de 0 a 2. */
  readonly foco = { foco: { value: new THREE.Vector2(0.5, 0.56) }, ancho: { value: 1.6 }, relojes: { value: new THREE.Vector2(9, 9) }, enfoque: { value: 0 } };
  private readonly paso = new THREE.ShaderMaterial({
    uniforms: { ...this.foco, foto: { value: null as THREE.Texture | null }, borra: { value: 0 }, sacude: { value: new THREE.Vector2() }, ido: { value: 0 } },
    vertexShader: ORILLA_V,
    fragmentShader: ORILLA_F,
    defines: { ORILLA: 8 },
    depthTest: false,
    depthWrite: false,
    blending: THREE.NoBlending,
  });
  private readonly cuadro = new FullScreenQuad(this.paso);
  private foto: THREE.FramebufferTexture | null = null;
  private salta = true;

  /** El lienzo, en puntos, y las copias por punto: 0 lo apaga. */
  medir(w: number, h: number, copias: number): void {
    this.foco.ancho.value = w / Math.max(1, h);
    this.foto?.dispose();
    this.foto = null;
    if (!copias || w < 2 || h < 2) return;
    this.foto = new THREE.FramebufferTexture(w, h);
    this.foto.minFilter = this.foto.magFilter = THREE.LinearFilter;
    this.paso.uniforms.foto!.value = this.foto;
    if (this.paso.defines.ORILLA === copias) return;
    this.paso.defines.ORILLA = copias;
    this.paso.needsUpdate = true;
  }

  /** Dónde cae en la pantalla lo que mira y los relojes, de −1 a 1. Los ojos llegan de a poco, sin irse a una esquina. */
  mirar(dt: number, a: THREE.Vector3, relojes: THREE.Vector3 | null): void {
    const { foco, relojes: r } = this.foco;
    const k = this.salta ? 1 : Math.min(1, dt / VISTAZO.tardaS);
    this.salta = false;
    foco.value.x += (limita(0.5 + a.x / 2, 0.3, 0.7) - foco.value.x) * k;
    foco.value.y += (limita(0.5 + a.y / 2, 0.3, 0.68) - foco.value.y) * k;
    if (relojes) r.value.set(0.5 + relojes.x / 2, 0.5 + relojes.y / 2);
    else r.value.set(9, 9);
  }

  /** `enfoque`, de 0 a 2; `tiembla`, lo que se sacude la cabina; `ido`, de 0 a 1, lo que se le nubla la vista entera a quien se desmaya. */
  cuanto(enfoque: number, velMs: number, tiembla: { y: number; ladea: number }, ido = 0): void {
    const u = this.paso.uniforms;
    u.ido!.value = ido;
    const corre = limita((velMs - VISTAZO.desdeMs) / (VISTAZO.hastaMs - VISTAZO.desdeMs), 0, 1) ** 0.8;
    this.foco.enfoque.value = enfoque;
    u.borra!.value = VISTAZO.borra * corre * enfoque;
    (u.sacude!.value as THREE.Vector2).set(tiembla.ladea * VISTAZO.gira, tiembla.y * VISTAZO.acerca).multiplyScalar(enfoque);
  }

  dibujar(r: THREE.WebGLRenderer): void {
    const { borra, sacude, ido } = this.paso.uniforms;
    if (!this.foto || (borra!.value < 2e-4 && ido!.value < 1e-3 && (sacude!.value as THREE.Vector2).lengthSq() < 1e-8)) return;
    r.copyFramebufferToTexture(this.foto);
    this.cuadro.render(r);
  }

  /** Deja compilado el paso de esa calidad y vuelve al suyo. */
  ensayar(r: THREE.WebGLRenderer, copias: number): void {
    const { paso } = this;
    const eran = paso.defines.ORILLA;
    if (!copias) return;
    for (const n of [copias, eran]) {
      paso.defines.ORILLA = n;
      paso.needsUpdate = true;
      this.cuadro.render(r);
    }
  }

  saltar(): void {
    this.salta = true;
  }

  soltar(): void {
    this.foto?.dispose();
    this.paso.dispose();
    this.cuadro.dispose();
  }
}
