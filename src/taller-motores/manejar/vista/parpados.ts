// Taller de motores (F21) · «Manejar»: la vista que se cierra al desmayarse y se abre al despertar. Se pinta encima de todo, cabina incluida, y solo mientras dura; lo borroso lo pone `vistazo.ts`.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import type { Vista } from '../desmayo';

const V = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }';
const F = `
uniform float cierra; uniform float blanco; uniform float parpado; uniform float ancho; varying vec2 vUv;
void main(){
  vec2 p = ( vUv - vec2( 0.5, 0.52 ) ) * 2.0;
  float medio = length( vec2( ancho, 1.0 ) );
  // Un túnel redondo que se cierra, o el hueco entre dos párpados que se abre.
  float tunel = length( p * vec2( ancho, 1.12 ) ) / medio;
  float ojo = abs( p.y ) * 0.82 + 0.2 * p.x * p.x;
  float d = mix( tunel, ojo, parpado );
  float suave = mix( 0.62, 0.4, parpado );
  float abierto = mix( 1.25, - suave, cierra );
  float oscuro = smoothstep( abierto, abierto + suave, d );
  // Lo que aún se ve se sobreexpone desde el centro.
  float claro = blanco * ( 1.0 - 0.45 * smoothstep( 0.0, 0.9, d ) );
  float deja = 1.0 - oscuro;
  gl_FragColor = vec4( vec3( 1.0, 0.985, 0.955 ) * claro * deja, 1.0 - ( 1.0 - claro ) * deja );
}`;

export class Parpados {
  private readonly m = new THREE.ShaderMaterial({
    uniforms: { cierra: { value: 0 }, blanco: { value: 0 }, parpado: { value: 0 }, ancho: { value: 1.6 } },
    vertexShader: V,
    fragmentShader: F,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
  });
  private readonly cuadro = new FullScreenQuad(this.m);
  private listo = false;

  /** La primera vez se pinta transparente: así el programa ya está hecho cuando haga falta y el golpe no se traba. */
  dibujar(r: THREE.WebGLRenderer, v: Vista | null, ancho: number): void {
    if (!v && this.listo) return;
    this.listo = true;
    const u = this.m.uniforms;
    u.cierra!.value = v?.cierra ?? 0;
    u.blanco!.value = v?.blanco ?? 0;
    u.parpado!.value = v?.parpado ?? 0;
    u.ancho!.value = ancho;
    this.cuadro.render(r);
  }

  soltar(): void {
    this.m.dispose();
    this.cuadro.dispose();
  }
}
