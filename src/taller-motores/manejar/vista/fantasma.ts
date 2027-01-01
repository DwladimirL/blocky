// Taller de motores (F21) · «Manejar»: el carro de tu mejor vuelta, transparente: se ve más en las orillas que de frente (fresnel rim), no da sombra y se borra al tenerlo encima, para no tapar la
// pista. Una sola malla de pocas caras.
import * as THREE from 'three';
import type { EnFantasma } from '../fantasma';
import type { Mundo } from './mundo';
import type { Pista } from '../pista';

/** Cortes del carro de atrás hacia adelante: z, medio ancho abajo y arriba, y la altura de la cintura, del techo y del piso. Medidas corrientes de un cupé. */
const CORTES = [
  [-2.15, 0.86, 0.76, 0.84, 0.9, 0.24],
  [-1.75, 0.93, 0.7, 0.9, 1.0, 0.18],
  [-0.95, 0.94, 0.6, 0.94, 1.3, 0.16],
  [-0.1, 0.93, 0.58, 0.93, 1.35, 0.16],
  [0.75, 0.93, 0.66, 0.92, 1.0, 0.16],
  [1.7, 0.92, 0.76, 0.8, 0.86, 0.2],
  [2.25, 0.78, 0.6, 0.56, 0.62, 0.3],
] as const;
const RUEDAS = { r: 0.34, ancho: 0.26, x: 0.8, z: [-1.3, 1.38], lados: 14 } as const;

export function carro(): THREE.BufferGeometry {
  const p: number[] = [];
  const idx: number[] = [];
  // Cada corte, de la orilla de abajo a la izquierda a la de la derecha, por arriba.
  for (const [z, a, b, cintura, techo, piso] of CORTES) for (const [x, y] of [[a * 0.94, piso], [a, (piso + cintura) / 2], [a * 0.97, cintura], [b, techo], [-b, techo], [-a * 0.97, cintura], [-a, (piso + cintura) / 2], [-a * 0.94, piso]] as const) p.push(x, y, z);
  const N = 8;
  for (let i = 0; i + 1 < CORTES.length; i++)
    for (let j = 0; j + 1 < N; j++) {
      const [a, b, c, d] = [i * N + j, i * N + j + 1, (i + 1) * N + j, (i + 1) * N + j + 1];
      idx.push(a, b, c, b, d, c);
    }
  const u = (CORTES.length - 1) * N;
  for (let j = 1; j + 1 < N; j++) idx.push(0, j + 1, j, u, u + j, u + j + 1);
  // De cada rueda, lo que de verdad se ve: la cara de afuera, y la banda solo donde asoma por debajo.
  for (const l of [1, -1])
    for (const z of RUEDAS.z) {
      const en = (k: number, x: number) => {
        const g = (k / RUEDAS.lados) * 2 * Math.PI;
        p.push(x, RUEDAS.r + Math.sin(g) * RUEDAS.r, z + Math.cos(g) * RUEDAS.r);
        return p.length / 3 - 1;
      };
      const [fuera, dentro] = [l * (RUEDAS.x + RUEDAS.ancho / 2), l * (RUEDAS.x - RUEDAS.ancho / 2)];
      const disco = Array.from({ length: RUEDAS.lados }, (_, k) => en(k, fuera));
      for (let k = 2; k < RUEDAS.lados; k++) idx.push(disco[0]!, ...(l > 0 ? [disco[k]!, disco[k - 1]!] : [disco[k - 1]!, disco[k]!]));
      for (let k = 0; k < RUEDAS.lados; k++) {
        if (Math.sin(((k + 0.5) / RUEDAS.lados) * 2 * Math.PI) > -0.3) continue;
        const [a, b, c, d] = [en(k, fuera), en(k + 1, fuera), en(k, dentro), en(k + 1, dentro)];
        idx.push(...(l > 0 ? [a, b, c, b, d, c] : [a, c, b, b, c, d]));
      }
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setIndex(idx);
  // Cada cara con su propia luz: se lee como un carro facetado.
  const plano = g.toNonIndexed();
  g.dispose();
  plano.computeVertexNormals();
  return plano;
}

/** A cuántos metros empieza a borrarse, y a cuántos ya no está. */
const CERCA_M = { nada: 3.5, entero: 13 } as const;

export class CarroFantasma {
  readonly malla: THREE.Mesh;
  private readonly m: THREE.ShaderMaterial;
  private readonly giro = new THREE.Matrix4();

  /** `color`: el de tu mejor vuelta en toda la pantalla. */
  constructor(private readonly mundo: Mundo, private readonly pista: Pista, color: string) {
    this.m = new THREE.ShaderMaterial({
      uniforms: { color: { value: new THREE.Color(color) }, alfa: { value: 0 } },
      vertexShader: 'varying vec3 vN; varying vec3 vV; varying vec3 vP; void main(){ vec4 q = modelViewMatrix * vec4( position, 1.0 ); vP = position; vN = normalMatrix * normal; vV = - q.xyz; gl_Position = projectionMatrix * q; }',
      fragmentShader: `uniform vec3 color; uniform float alfa; varying vec3 vN; varying vec3 vV; varying vec3 vP;
void main(){
  float orilla = 1.0 - abs( dot( normalize( vN ), normalize( vV ) ) );
  // Los vidrios, más vacíos que la lámina; y hacia el piso se deshace.
  float vidrio = smoothstep( 0.92, 0.98, vP.y );
  float a = mix( 0.3, 0.14, vidrio ) + 0.5 * orilla * orilla;
  a *= smoothstep( 0.0, 0.5, vP.y ) * 0.8 + 0.2;
  // Las dos luces de atrás: por ellas se sabe que es un carro y para dónde va.
  vec2 d = abs( vec2( abs( vP.x ) - 0.56, vP.y - 0.66 ) ) - vec2( 0.17, 0.035 );
  float luz = step( vP.z, -1.9 ) * ( 1.0 - smoothstep( 0.0, 0.03, max( d.x, d.y ) ) );
  gl_FragColor = vec4( color * ( 0.75 + 0.9 * orilla + 1.6 * luz ), alfa * max( a, 0.95 * luz ) );
}`,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    });
    this.malla = new THREE.Mesh(carro(), this.m);
    this.malla.matrixAutoUpdate = false;
    this.malla.visible = false;
    this.malla.renderOrder = 3;
    mundo.escena.add(this.malla);
  }

  /** `raya`: a cuántos metros de la pista está la raya. `yo`: dónde está el carro de quien maneja. */
  cuadro(en: EnFantasma | null, raya: number, yo: THREE.Vector3): void {
    const { malla, m, mundo, pista } = this;
    malla.visible = en !== null;
    if (!en) return;
    const s = raya + en.sM;
    const a = mundo.sobre(s, en.xM);
    const b = mundo.sobre(s + 2, en.xM);
    Z.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    const p = pista.punto(s);
    X.set(Math.cos(p.rumbo) * Math.cos(p.peralte), -Math.sin(p.peralte), -Math.sin(p.rumbo) * Math.cos(p.peralte));
    Y.crossVectors(Z, X).normalize();
    X.crossVectors(Y, Z);
    malla.matrix.copy(this.giro.makeBasis(X, Y, Z).setPosition(a[0], a[1], a[2]));
    malla.matrixWorldNeedsUpdate = true;
    const lejos = Math.hypot(a[0] - yo.x, a[1] - yo.y, a[2] - yo.z);
    const q = Math.min(1, Math.max(0, (lejos - CERCA_M.nada) / (CERCA_M.entero - CERCA_M.nada)));
    m.uniforms.alfa!.value = q * q * (3 - 2 * q);
    malla.visible = q > 0;
  }
  esconder(): void {
    this.malla.visible = false;
  }
  soltar(): void {
    this.malla.removeFromParent();
    this.malla.geometry.dispose();
    this.m.dispose();
  }
}
const [X, Y, Z] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
