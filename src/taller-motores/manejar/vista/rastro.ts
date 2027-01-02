// Taller de motores (F21) · «Manejar»: lo que el carro deja atrás: la marca negra de la goma que se arrastra (skid-mark ribbon), el humo cuando se quema, la tierra que levantan las llantas en el pasto
// y las chispas al raspar la baranda (soft particles y velocity-aligned sparks, todas en un solo dibujo). Vive en el mundo, así que también sale en los espejos.
import * as THREE from 'three';
import type { CarroEnPista } from '../carro';
import type { CarroVisto } from '../repite';
import { COSTADO_M, PIANO_M } from '../carro';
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

/**
 * Las chispas de la lámina: por segundo raspando a 100 km/h y de un golpe de 20 m/s; lo que duran; lo anchas y lo largas que se ven, en metros y en segundos de lo que recorren; y dónde raspa el carro, de la
 * cola a la trompa y del piso para arriba. `brilla`: cuánto más que el cielo.
 */
const CHISPA = { porS: 300, golpe: 80, duraS: [0.22, 0.75], anchoM: 0.007, corridaS: 0.02, largo: [-1.9, 2], alto: [0.42, 0.95], brilla: 5, rebota: 0.35 } as const;

/** Qué deja una llanta ahora mismo, de 0 a 1 cada cosa. `arrastraMs`: lo rápido que la goma raspa el piso. */
export function queDeja(piso: CarroEnPista['piso'], resbala: number, arrastraMs: number, velMs: number): { marca: number; humo: number; tierra: number } {
  if (piso === 'pasto') return { marca: 0, humo: 0, tierra: limita(0.55 * suave(3, 22, velMs) + 0.5 * suave(1.5, 9, arrastraMs), 0, 1) };
  const raspa = resbala > 1 ? arrastraMs : 0;
  // La goma pinta en cuanto raspa; humo echa cuando ya se quema.
  return { marca: suave(1.2, 6, raspa), humo: suave(2.5, 8, raspa), tierra: 0 };
}

const NUBE_V = `
attribute vec4 donde; attribute vec4 como; attribute vec3 tinte;
varying vec2 vP; varying vec4 vC; varying float vAlto; varying float vHondo; varying float vGira; varying float vArde;
#include <fog_pars_vertex>
void main(){
  vArde = como.w;
  if ( como.w > 0.5 ) {
    // Una chispa: una raya fina, tendida por donde corre. El tinte es su velocidad, en metros por segundo.
    vec4 mvPosition = viewMatrix * modelMatrix * vec4( donde.xyz, 1.0 );
    vec3 cola = ( viewMatrix * vec4( tinte * ${CHISPA.corridaS.toFixed(3)}, 0.0 ) ).xyz;
    vec2 t = cola.xy - mvPosition.xy * ( cola.z / min( mvPosition.z, - 0.1 ) );
    vec2 n = length( t ) > 1e-4 ? normalize( vec2( - t.y, t.x ) ) : vec2( 1.0, 0.0 );
    // De lejos no se adelgaza del todo: se perdería entre los puntos de la pantalla.
    float ancho = max( donde.w, - mvPosition.z * 0.0022 );
    mvPosition.xyz -= cola * ( position.y + 0.5 );
    mvPosition.xy += n * position.x * ancho;
    vP = position.xy; vC = vec4( 1.0, 1.0, 1.0, como.x ); vAlto = 1.0; vGira = 0.0; vHondo = - mvPosition.z;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
    return;
  }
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
varying vec2 vP; varying vec4 vC; varying float vAlto; varying float vHondo; varying float vGira; varying float vArde;
#include <fog_pars_fragment>
float az( vec2 p ){ return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float ola( vec2 p ){ vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( az( i ), az( i + vec2( 1, 0 ) ), f.x ), mix( az( i + vec2( 0, 1 ) ), az( i + vec2( 1, 1 ) ), f.x ), f.y ); }
void main(){
  if ( vArde > 0.5 ) {
    // Al rojo blanco al nacer, y se enfría a naranja. Suma luz: por eso no tapa nada (alfa 0).
    float queda = vC.a;
    float luz = ( 1.0 - smoothstep( 0.55, 1.0, abs( vP.x ) * 2.0 ) ) * ( 0.25 + 0.75 * smoothstep( 0.5, - 0.5, vP.y ) );
    vec3 fuego = mix( vec3( 1.0, 0.17, 0.03 ), vec3( 1.0, 0.82, 0.5 ), smoothstep( 0.4, 1.0, queda ) );
    gl_FragColor = vec4( fuego * luz * ${CHISPA.brilla.toFixed(1)} * smoothstep( 0.0, 0.35, queda ), 0.0 );
    return;
  }
  float r = length( vP ) * 2.0;
  float n = 0.62 * ola( vP * 3.4 + vGira * 7.0 ) + 0.38 * ola( vP * 8.0 - vGira * 5.0 );
  float a = smoothstep( 1.0, 0.1, r + 0.55 * ( n - 0.5 ) ) * vC.a;
  a *= smoothstep( -0.05, 0.4, vAlto ) * smoothstep( 0.9, 3.0, vHondo );
  if ( a < 0.004 ) discard;
  gl_FragColor = vec4( vC.rgb * ( 0.84 + 0.3 * n ), a );
  #include <fog_fragment>
  gl_FragColor.rgb *= a;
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
  private readonly vida = Array.from({ length: NUBES.caben }, () => ({ v: new THREE.Vector3(), edad: 1, dura: 0, tierra: false, arde: false, tapa: 0, gira: 0 }));
  private debeChispas = 0;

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
    this.nubes = new THREE.Mesh(q, new THREE.ShaderMaterial({ vertexShader: NUBE_V, fragmentShader: NUBE_F, uniforms: THREE.UniformsUtils.clone(THREE.UniformsLib.fog), fog: true, transparent: true, depthWrite: false, premultipliedAlpha: true }));
    for (const [o, orden] of [[this.marcas, 1], [this.nubes, 5]] as const) {
      o.frustumCulled = false;
      o.renderOrder = orden;
      o.visible = false;
      this.grupo.add(o);
    }
  }

  /** Nubes y chispas vivas, y pedazos de marca pintados: para las pruebas. */
  get cuenta(): { nubes: number; marcas: number; chispas: number } {
    const vivas = this.vida.filter((n) => n.edad < n.dura);
    return { nubes: vivas.filter((n) => !n.arde).length, marcas: this.van, chispas: vivas.filter((n) => n.arde).length };
  }

  private readonly P = new THREE.Vector3();
  private readonly D = new THREE.Vector3();
  private readonly L = new THREE.Vector3();

  cuadro(dt: number, k: CarroVisto): void {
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
    this.raspar(dt, k);
    this.llevar(dt);
  }

  // — La lámina contra la baranda —
  private raspar(dt: number, k: CarroVisto): void {
    const lado = k.raspa || k.choque?.lado || 0;
    if (!lado) return void (this.debeChispas = 0);
    const v = k.vMs;
    this.debeChispas += (dt * CHISPA.porS * (k.raspa ? Math.min(1.4, (Math.abs(v) / 28) ** 1.4) : 0) + (k.choque ? CHISPA.golpe * Math.min(1.5, k.choque.deltaMs / 20) : 0)) * (this.caben / NUBES.caben);
    if (this.debeChispas < 1) return;
    const { P, D, L } = this;
    const [x, y, z] = Math.abs(k.xM) < ORILLA_M ? this.mundo.terreno.orilla(k.sM, k.xM) : this.mundo.sobre(k.sM, k.xM);
    const hacia = this.mundo.pista.punto(k.sM).rumbo + k.desvia;
    D.set(Math.sin(hacia), 0, Math.cos(hacia));
    L.set(Math.cos(hacia), 0, -Math.sin(hacia));
    const az = Math.random;
    for (let falta = Math.min(this.caben * 0.6, this.debeChispas); falta >= 1; falta--) {
      const i = this.sigue++ % this.caben;
      const q = this.vida[i]!;
      const [l0, l1] = CHISPA.largo;
      const [a0, a1] = CHISPA.alto;
      // Más cerca de la trompa, que es la que va apoyada.
      P.set(x, y, z).addScaledVector(D, l0 + (l1 - l0) * az() ** 0.35).addScaledVector(L, lado * COSTADO_M);
      const piso = P.y;
      P.y += a0 + (a1 - a0) * az();
      const [d0, d1] = CHISPA.duraS;
      Object.assign(q, { edad: 0, dura: d0 + (d1 - d0) * az() ** 2, tierra: false, arde: true, tapa: 1, gira: 0 });
      // La baranda está quieta y el carro no: salen con algo de la velocidad de él, abiertas en abanico hacia adentro y para arriba.
      q.v.copy(D).multiplyScalar(v * (0.35 + 0.55 * az())).addScaledVector(L, -lado * (0.5 + 4.5 * az() ** 2));
      q.v.y = -1 + 7 * az() ** 1.5;
      const { donde, como, tinte } = this.nubes.geometry.attributes as Record<string, THREE.BufferAttribute>;
      donde!.setXYZW(i, P.x, P.y, P.z, CHISPA.anchoM * (0.7 + 0.6 * az()));
      como!.setXYZW(i, 1, piso, 0, 1);
      tinte!.setXYZ(i, q.v.x, q.v.y, q.v.z);
    }
    this.debeChispas %= 1;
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
    Object.assign(q, { edad: 0, dura: N.duraS * (0.75 + 0.5 * Math.random()), tierra, arde: false, tapa: N.tapa * cuanto, gira: az() * 1.2 });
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
    const { donde, como, tinte } = this.nubes.geometry.attributes as Record<string, THREE.BufferAttribute>;
    let hasta = 0;
    let arden = false;
    this.vida.forEach((q, i) => {
      if (q.edad >= q.dura) return;
      q.edad += dt;
      const t = Math.min(1, q.edad / q.dura);
      if (q.arde) {
        arden = true;
        q.v.multiplyScalar(Math.exp(-dt * 1.1));
        q.v.y -= 9.8 * dt;
        const piso = como!.getY(i) + 0.02;
        let y = donde!.getY(i) + q.v.y * dt;
        if (y < piso) {
          y = piso;
          q.v.y *= -CHISPA.rebota;
        }
        donde!.setXYZ(i, donde!.getX(i) + q.v.x * dt, y, donde!.getZ(i) + q.v.z * dt);
        como!.setX(i, 1 - t);
        tinte!.setXYZ(i, q.v.x, q.v.y, q.v.z);
        if (t < 1) hasta = i + 1;
        return;
      }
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
    if (arden) tinte!.needsUpdate = true;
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
