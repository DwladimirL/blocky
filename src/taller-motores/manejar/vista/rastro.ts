// Taller de motores (F21) · «Manejar»: lo que las llantas dejan atrás: la marca negra de la goma que se arrastra (skid-mark ribbon), el humo cuando se quema y la tierra que levantan en el pasto
// (soft particles, todas en un solo dibujo). Vive en el mundo, así que también sale en los espejos.
import * as THREE from 'three';
import type { CarroEnPista } from '../carro';
import { PIANO_M } from '../carro';
import { ORILLA_M } from './terreno';
import type { Mundo } from './mundo';

const limita = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const suave = (a: number, b: number, x: number) => {
  const t = limita((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Las cuatro llantas desde el centro del carro: a la izquierda y hacia adelante, en metros. */
const RUEDAS = [[0.79, 1.38], [-0.79, 1.38], [0.79, -1.38], [-0.79, -1.38]] as const;
/** Pedazos de marca que se guardan: los más viejos se borran. Uno cada tantos metros, así de anchos, apenas sobre el piso. */
const MARCA = { caben: 1600, cadaM: 0.3, anchoM: 0.25, sobreM: 0.012, fuerza: 0.62 };
/** Lo más que se ven a la vez; cada nube dura `duraS`, nace de `naceM` y crece hasta `llegaM`. */
const NUBES = { caben: 240, humo: { duraS: 2.4, naceM: 0.5, llegaM: 3.4, tapa: 0.5 }, tierra: { duraS: 1.3, naceM: 0.45, llegaM: 2.6, tapa: 0.72 } } as const;
/** Nubes por segundo y por llanta, como mucho. */
const RITMO = { humo: 46, tierra: 38 };

/** Qué deja una llanta ahora mismo, de 0 a 1 cada cosa. `arrastraMs`: lo rápido que la goma raspa el piso. */
export function queDeja(piso: CarroEnPista['piso'], resbala: number, arrastraMs: number, velMs: number): { marca: number; humo: number; tierra: number } {
  if (piso === 'pasto') return { marca: 0, humo: 0, tierra: limita(0.55 * suave(3, 22, velMs) + 0.5 * suave(1.5, 9, arrastraMs), 0, 1) };
  const raspa = resbala > 1 ? arrastraMs : 0;
  // La goma pinta en cuanto raspa; humo echa cuando ya se quema.
  return { marca: suave(1.2, 6, raspa), humo: suave(2.5, 8, raspa), tierra: 0 };
}

const NUBE_V = `
attribute vec4 donde; attribute vec4 como; attribute vec3 tinte;
varying vec2 vP; varying vec4 vC; varying float vAlto; varying float vHondo; varying float vGira;
#include <fog_pars_vertex>
void main(){
  vP = position.xy; vGira = como.z; vC = vec4( tinte, como.x );
  float c = cos( como.z ), s = sin( como.z );
  vec4 w = modelMatrix * vec4( donde.xyz, 1.0 );
  vec4 mvPosition = viewMatrix * w;
  vec2 g = mat2( c, s, -s, c ) * position.xy * donde.w;
  mvPosition.xy += g;
  // Qué tan arriba del piso queda este borde: ahí abajo se desvanece en vez de cortarse.
  vAlto = w.y + ( vec4( g, 0.0, 0.0 ) * viewMatrix ).y - como.y;
  vHondo = - mvPosition.z;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const NUBE_F = `
varying vec2 vP; varying vec4 vC; varying float vAlto; varying float vHondo; varying float vGira;
#include <fog_pars_fragment>
float az( vec2 p ){ return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float ola( vec2 p ){ vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( az( i ), az( i + vec2( 1, 0 ) ), f.x ), mix( az( i + vec2( 0, 1 ) ), az( i + vec2( 1, 1 ) ), f.x ), f.y ); }
void main(){
  float r = length( vP ) * 2.0;
  float n = 0.62 * ola( vP * 3.4 + vGira * 7.0 ) + 0.38 * ola( vP * 8.0 - vGira * 5.0 );
  float a = smoothstep( 1.0, 0.1, r + 0.55 * ( n - 0.5 ) ) * vC.a;
  a *= smoothstep( -0.05, 0.4, vAlto ) * smoothstep( 0.9, 3.0, vHondo );
  if ( a < 0.004 ) discard;
  gl_FragColor = vec4( vC.rgb * ( 0.84 + 0.3 * n ), a );
  #include <fog_fragment>
}`;

interface Llanta {
  /** La última orilla que pintó: izquierda y derecha. */
  a: THREE.Vector3;
  b: THREE.Vector3;
  p: THREE.Vector3;
  fuerza: number;
  hay: boolean;
  debe: number;
}

export class Rastro {
  readonly grupo = new THREE.Group();
  private readonly marcas: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly nubes: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly llantas: Llanta[] = RUEDAS.map(() => ({ a: new THREE.Vector3(), b: new THREE.Vector3(), p: new THREE.Vector3(), fuerza: 0, hay: false, debe: 0 }));
  private van = 0;
  private sigue = 0;
  /** Cuántas nubes se permiten: baja con la calidad. */
  caben: number = NUBES.caben;
  /** De cada nube: velocidad, edad, lo que dura, si es tierra, lo que tapa y lo que gira. */
  private readonly vida = Array.from({ length: NUBES.caben }, () => ({ v: new THREE.Vector3(), edad: 1, dura: 0, tierra: false, tapa: 0, gira: 0 }));

  constructor(private readonly mundo: Pick<Mundo, 'sobre' | 'terreno' | 'luz' | 'pista'>) {
    const g = new THREE.BufferGeometry();
    const n = MARCA.caben;
    const indice = new Uint32Array(n * 6);
    for (let i = 0; i < n; i++) indice.set([0, 1, 2, 2, 1, 3].map((k) => i * 4 + k), i * 6);
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 12), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 16), 4).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(new THREE.BufferAttribute(indice, 1));
    this.marcas = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    const q = new THREE.InstancedBufferGeometry();
    q.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 0], 3));
    q.setIndex([0, 1, 2, 2, 1, 3]);
    for (const [k, t] of [['donde', 4], ['como', 4], ['tinte', 3]] as const) q.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(NUBES.caben * t), t).setUsage(THREE.DynamicDrawUsage));
    q.instanceCount = 0;
    this.nubes = new THREE.Mesh(q, new THREE.ShaderMaterial({ vertexShader: NUBE_V, fragmentShader: NUBE_F, uniforms: THREE.UniformsUtils.clone(THREE.UniformsLib.fog), fog: true, transparent: true, depthWrite: false }));
    for (const [o, orden] of [[this.marcas, 1], [this.nubes, 5]] as const) {
      o.frustumCulled = false;
      o.renderOrder = orden;
      o.visible = false;
      this.grupo.add(o);
    }
  }

  /** Nubes vivas y pedazos de marca pintados: para las pruebas. */
  get cuenta(): { nubes: number; marcas: number } {
    return { nubes: this.vida.filter((n) => n.edad < n.dura).length, marcas: this.van };
  }

  private readonly P = new THREE.Vector3();
  private readonly D = new THREE.Vector3();
  private readonly L = new THREE.Vector3();

  cuadro(dt: number, k: CarroEnPista): void {
    if (dt <= 0) return;
    const { P, D, L } = this;
    const [c, s] = [Math.cos(k.desvia), Math.sin(k.desvia)];
    const n = this.mundo.luz.length;
    const luz = 0.25 + 0.75 * this.mundo.luz[((Math.round(k.sM / this.mundo.pista.cadaM) % n) + n) % n]!;
    const v = k.vMs;
    RUEDAS.forEach(([x, z], i) => {
      const w = this.llantas[i]!;
      const [sM, xM] = [k.sM + z * c - x * s, k.xM + x * c + z * s];
      const orilla = this.mundo.pista.anchoM / 2;
      const [px, py, pz] = Math.abs(xM) > orilla && Math.abs(xM) < ORILLA_M ? this.mundo.terreno.orilla(sM, xM) : this.mundo.sobre(sM, xM);
      P.set(px, py, pz);
      const atras = i > 1;
      // Cada llanta pisa lo suyo: con dos en el pasto, solo esas levantan tierra.
      const piso = Math.abs(xM) - orilla > PIANO_M ? 'pasto' : 'asfalto';
      const echa = queDeja(piso, atras ? k.resbalaAtras : k.resbalaDelante, atras ? k.arrastraAtrasMs : k.arrastraDelanteMs, k.rapidezMs);
      this.pintar(w, echa.marca);
      // Hacia dónde se movió la llanta desde el cuadro de antes: las nubes se quedan con una parte.
      w.debe += dt * (RITMO.humo * echa.humo + RITMO.tierra * echa.tierra) * (this.caben / NUBES.caben);
      if (w.debe < 1) return;
      const p = this.mundo.pista.punto(sM);
      const hacia = p.rumbo + k.desvia;
      D.set(Math.sin(hacia), 0, Math.cos(hacia));
      L.set(Math.cos(hacia), 0, -Math.sin(hacia));
      for (; w.debe >= 1; w.debe--) this.echar(P, D, L, v, k.ladoMs, echa.tierra > 0, atras ? k.marcha.tren.deslizaMs : 0, limita(0.45 + 0.55 * (echa.humo + echa.tierra), 0, 1), luz);
    });
    this.llevar(dt);
  }

  // — La marca: una cinta que sigue a la llanta, tan ancha como lo que barre —
  private pintar(w: Llanta, fuerza: number): void {
    const { P, D, L } = this;
    if (!w.hay) {
      w.p.copy(P);
      w.hay = true;
      w.fuerza = 0;
      return;
    }
    D.copy(P).sub(w.p);
    const largo = D.length();
    if (largo < MARCA.cadaM) return;
    const pinta = (fuerza > 0.02 || w.fuerza > 0.02) && largo < 8;
    if (pinta) {
      L.set(D.z, 0, -D.x).normalize().multiplyScalar(MARCA.anchoM / 2);
      // Donde empieza, las orillas salen de donde estaba la llanta.
      if (w.fuerza <= 0.02) {
        w.a.copy(w.p).add(L);
        w.b.copy(w.p).sub(L);
      }
      const { position, color } = this.marcas.geometry.attributes as Record<string, THREE.BufferAttribute>;
      const i = (this.van % MARCA.caben) * 4;
      const y = MARCA.sobreM;
      position!.setXYZ(i, w.a.x, w.a.y + y, w.a.z);
      position!.setXYZ(i + 1, w.b.x, w.b.y + y, w.b.z);
      w.a.copy(P).add(L);
      w.b.copy(P).sub(L);
      position!.setXYZ(i + 2, w.a.x, w.a.y + y, w.a.z);
      position!.setXYZ(i + 3, w.b.x, w.b.y + y, w.b.z);
      for (let j = 0; j < 4; j++) color!.setXYZW(i + j, 0.012, 0.012, 0.014, MARCA.fuerza * (j < 2 ? w.fuerza : fuerza));
      position!.addUpdateRange(i * 3, 12);
      color!.addUpdateRange(i * 4, 16);
      position!.needsUpdate = color!.needsUpdate = true;
      this.van++;
      this.marcas.geometry.setDrawRange(0, 6 * Math.min(this.van, MARCA.caben));
      this.marcas.visible = true;
    }
    w.fuerza = pinta ? fuerza : 0;
    w.p.copy(P);
  }

  // — Las nubes —
  private echar(p: THREE.Vector3, adelante: THREE.Vector3, izquierda: THREE.Vector3, velMs: number, ladoMs: number, tierra: boolean, desliza: number, cuanto: number, luz: number): void {
    const i = this.sigue++ % this.caben;
    const q = this.vida[i]!;
    const N = NUBES[tierra ? 'tierra' : 'humo'];
    const az = () => Math.random() - 0.5;
    Object.assign(q, { edad: 0, dura: N.duraS * (0.75 + 0.5 * Math.random()), tierra, tapa: N.tapa * cuanto, gira: az() * 1.2 });
    // La goma que patina la tira para atrás; el aire que deja el carro la arrastra un poco.
    q.v.copy(adelante).multiplyScalar(0.16 * velMs - 0.22 * limita(desliza, 0, 12)).addScaledVector(izquierda, 0.16 * ladoMs + 1.4 * az());
    q.v.y = tierra ? 1.1 + 1.3 * Math.random() : 0.5 + 0.7 * Math.random();
    const { donde, como, tinte } = this.nubes.geometry.attributes as Record<string, THREE.BufferAttribute>;
    donde!.setXYZW(i, p.x + 0.3 * az(), p.y + 0.16, p.z + 0.3 * az(), N.naceM);
    como!.setXYZW(i, 0, p.y, Math.random() * 6.28, 0);
    const c = tierra ? [0.42, 0.33, 0.21] : [0.78, 0.79, 0.81];
    tinte!.setXYZ(i, c[0]! * luz, c[1]! * luz, c[2]! * luz);
    tinte!.needsUpdate = true;
  }

  private llevar(dt: number): void {
    const { donde, como } = this.nubes.geometry.attributes as Record<string, THREE.BufferAttribute>;
    let hasta = 0;
    this.vida.forEach((q, i) => {
      if (q.edad >= q.dura) return;
      q.edad += dt;
      const t = Math.min(1, q.edad / q.dura);
      const N = NUBES[q.tierra ? 'tierra' : 'humo'];
      // El aire la para enseguida; la tierra, además, cae.
      q.v.multiplyScalar(Math.exp(-dt * 1.7));
      if (q.tierra) q.v.y -= 2.4 * dt;
      donde!.setXYZW(i, donde!.getX(i) + q.v.x * dt, Math.max(como!.getY(i) + 0.1, donde!.getY(i) + q.v.y * dt), donde!.getZ(i) + q.v.z * dt, N.naceM + (N.llegaM - N.naceM) * Math.sqrt(t));
      como!.setX(i, q.tapa * suave(0, 0.08, t) * (1 - t) ** 1.4);
      como!.setZ(i, como!.getZ(i) + q.gira * dt);
      if (t < 1) hasta = i + 1;
      else como!.setX(i, 0);
    });
    this.nubes.geometry.instanceCount = hasta;
    if ((this.nubes.visible = hasta > 0)) donde!.needsUpdate = como!.needsUpdate = true;
  }

  /** El carro apareció en otro lado: la marca no sigue hasta allá y el humo se queda atrás. */
  saltar(): void {
    for (const w of this.llantas) w.hay = false;
    for (const q of this.vida) q.edad = q.dura;
    this.nubes.visible = false;
  }

  soltar(): void {
    this.grupo.removeFromParent();
    for (const o of [this.marcas, this.nubes]) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
  }
}
