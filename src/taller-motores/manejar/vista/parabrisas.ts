// Taller de motores (F21) · «Manejar»: el vidrio de adelante, que también se ve: el reflejo del tablero (veiling glare), el polvo que se enciende cuando el sol viene de frente (forward scattering) y
// el arco que dejan limpio las plumillas. Va en el mismo paso que lleva el mundo a la pantalla, pegado a la cabina: por eso, al mover la cabeza, el camino corre detrás de él.
import * as THREE from 'three';

/** Lo fuerte de cada cosa, contra la luz de un asfalto al sol, que anda por 0,3. */
const LUCE = { vela: 0.12, mota: 0.5, tablero: 0.05 } as const;
/** El punto del vidrio del que cuelga todo, en el marco del carro, y dónde giran las dos plumillas, medido desde ahí a un metro de los ojos. */
const CENTRO = new THREE.Vector3(0, 1.17, 0.98);
const n = (x: number) => x.toFixed(3);

export const PARABRISAS = `
uniform vec4 vidrio; uniform vec4 solVe; uniform float alumbra;
float azar( vec2 p ){ return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
vec3 parabrisas( vec2 uv ){
  vec2 t = ( uv * 2.0 - 1.0 ) * vidrio.zw;
  // El velo: la luz del sol que el vidrio reparte, más cuanto más cerca de él se mira.
  float haciaSol = max( 0.0, dot( normalize( vec3( t, - 1.0 ) ), solVe.xyz ) );
  float vela = solVe.w * ( 0.18 * haciaSol + pow( haciaSol, 7.0 ) );
  vec2 q = t - vidrio.xy;
  // Motas: una por casilla, de tamaños distintos, y las plumillas dejan pocas en su arco.
  vec2 g = q * 52.0; vec2 k = floor( g ); float a = azar( k );
  vec2 sitio = 0.25 + 0.5 * vec2( azar( k + 3.7 ), azar( k + 9.1 ) );
  float ra = length( q - vec2( - 0.52, - 0.5 ) ); float rb = length( q - vec2( 0.16, - 0.5 ) );
  float barre = max( smoothstep( 0.72, 0.7, ra ) * step( 0.16, ra ), smoothstep( 0.68, 0.66, rb ) * step( 0.16, rb ) );
  float mota = step( mix( 0.55, 0.9, barre ), a ) * smoothstep( 0.05 + 0.13 * fract( a * 17.0 ), 0.0, length( g - k - sitio ) );
  float raya = barre * ( 0.5 + 0.5 * sin( 210.0 * min( ra, rb ) ) ) * 0.1;
  float polvo = ( 1.0 - 0.72 * barre ) * 0.55 + raya;
  // El tablero, abajo: una mancha pálida con la ranura del aire.
  float abajo = smoothstep( 0.1, - 0.34, q.y );
  float ranura = smoothstep( 0.035, 0.0, abs( q.y + 0.2 + 0.05 * q.x * q.x ) ) * smoothstep( 0.62, 0.5, abs( q.x ) );
  return vec3( 1.0, 0.95, 0.87 ) * vela * ( ${n(LUCE.vela)} * ( 0.6 + polvo ) + ${n(LUCE.mota)} * mota )
    + vec3( 0.9, 0.95, 1.0 ) * alumbra * ${n(LUCE.tablero)} * abajo * ( 1.0 - 0.45 * ranura );
}`;

const V = new THREE.Vector3();

export class Parabrisas {
  readonly uniforms = { vidrio: { value: new THREE.Vector4(0, 0, 1, 1) }, solVe: { value: new THREE.Vector4(0, 1, 0, 0) }, alumbra: { value: 0 } };

  /** `sol`: hacia dónde queda, en el marco del carro; `luz`: lo que le da al carro, de 0 a 1. */
  cuadro(dentro: THREE.PerspectiveCamera, sol: THREE.Vector3, luz: number): void {
    const { vidrio, solVe, alumbra } = this.uniforms;
    const alto = Math.tan((dentro.fov * Math.PI) / 360);
    V.copy(CENTRO).applyMatrix4(dentro.matrixWorldInverse);
    vidrio.value.set(V.x / -V.z, V.y / -V.z, alto * dentro.aspect, alto);
    V.copy(sol).transformDirection(dentro.matrixWorldInverse);
    solVe.value.set(V.x, V.y, V.z, luz);
    alumbra.value = luz;
  }
}
