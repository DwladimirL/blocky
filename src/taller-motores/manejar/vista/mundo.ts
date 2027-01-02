// Taller de motores (F21) · «Manejar»: la pista en 3D. Asfalto, rayas, pianos, orillas, barandas, bosque, puente, túnel, losas, el sol y el cielo, todo sacado de `Pista`. Va por tramos: los que
// quedan lejos o a la espalda no se dibujan.
import * as THREE from 'three';
import { PIANO_M } from '../carro';
import { META_M } from '../cronometro';
import { ANCHO_M, type Pista, type PuntoPista } from '../pista';
import { franjas, marcas } from '../orilla';
import { Franjas } from './franjas';
import { Senales } from './senales';
import { BARRANCO_M, ORILLA_M, Terreno, enPista } from './terreno';
import * as X from './texturas';

const LARGO_TRAMO_M = 128;
/** Cada cuántos metros va una fila de puntos. */
const FILA_M = 2;
/** Lo que se dibuja y solo de cerca: las matas de pasto. La cámara principal las ve; los espejos, no. */
export const CAPA_CERCA = 1;
const VE_M = 760;
const VE_MATAS_M = 130;

const suave = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

interface Plantado {
  p: readonly [number, number, number];
  giro?: number;
  inclina?: number;
  tam?: readonly [number, number, number];
  tinte?: readonly [number, number, number];
}

interface Tramo {
  g: THREE.Group;
  matas: THREE.Object3D | null;
  centro: THREE.Vector3;
}

/**
 * Lo que el asfalto lleva pintado y pegado, y que pasa rápido debajo del carro: la raya del centro, cortada cada 6 m y gastada; los remiendos de otra mezcla; las juntas de brea de lado a lado; y las marcas de las frenadas, en pares, más y más
 * negras hacia la curva. De lejos cada una se desvanece en vez de titilar: cuenta lo que cubre del punto.
 */
const DE_CERCA = `
            { float l = ( 0.5 - vLargo.x ) * ${ANCHO_M.toFixed(1)}; float s = vLargo.y * ${X.MANCHAS_M.toFixed(1)};
              float wl = max( fwidth( l ), 1e-4 ); float ws = max( fwidth( s ), 1e-4 );
              float raya = clamp( ( 0.07 - abs( l ) ) / wl + 0.5, 0.0, 1.0 ) * min( 1.0, 0.14 / wl );
              float corte = fract( s / 6.0 ) * 6.0;
              raya *= smoothstep( 0.0, max( ws, 0.05 ), corte ) * ( 1.0 - smoothstep( 2.4, 2.4 + max( ws, 0.05 ), corte ) );
              { float p = floor( s / 21.0 ); float a = p * 21.0 + 2.0 + 9.0 * alAzar( vec2( p, 41.0 ) ); float b = a + 2.6 + 7.0 * alAzar( vec2( p, 47.0 ) );
                float q = alAzar( vec2( p, 53.0 ) ); float i = q < 0.5 ? 0.12 : -3.45 + 2.0 * q; float d = q < 0.5 ? 1.5 + 3.9 * q : -0.12;
                float dentro = clamp( ( s - a ) / ws + 0.5, 0.0, 1.0 ) * clamp( ( b - s ) / ws + 0.5, 0.0, 1.0 ) * clamp( ( l - i ) / wl + 0.5, 0.0, 1.0 ) * clamp( ( d - l ) / wl + 0.5, 0.0, 1.0 );
                float orla = dentro * ( 1.0 - clamp( ( min( min( s - a, b - s ), min( l - i, d - l ) ) - 0.05 ) / max( ws, wl ) + 0.5, 0.0, 1.0 ) ) * min( 1.0, 0.1 / max( ws, 1e-3 ) );
                diffuseColor.rgb *= mix( 1.0, mix( 0.66, 1.2, step( 0.45, alAzar( vec2( p, 59.0 ) ) ) ), dentro ) * ( 1.0 - 0.55 * orla ); }
              diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.74, 0.73, 0.69 ), raya * clamp( 0.3 + 0.75 * mancha, 0.0, 0.94 ) );
              float c = floor( s / 7.0 );
              float donde = ( c + 0.15 + 0.7 * alAzar( vec2( c, 3.0 ) ) ) * 7.0;
              float junta = clamp( ( 0.035 - abs( s - donde - 0.02 * sin( l * 2.3 + c ) ) ) / ws + 0.5, 0.0, 1.0 ) * min( 1.0, 0.07 / ws ) * step( 0.35, alAzar( vec2( c, 11.0 ) ) );
              mancha *= 1.0 - 0.6 * junta; diffuseColor.rgb *= 1.0 - 0.6 * junta;
              if ( vLargo.z > 0.01 ) {
                float negro = 0.0;
                for ( int i = 0; i < 3; i ++ ) {
                  float k = float( i ); float celda = floor( s / 17.0 + k * 0.37 ); float az = alAzar( vec2( celda, 31.0 + 17.0 * k ) );
                  float en = mix( -2.4, 2.4, alAzar( vec2( celda + 5.0, 7.0 + 13.0 * k ) ) ) + 0.01 * ( s - celda * 17.0 ) * ( az - 0.5 );
                  float f = fract( s / 17.0 + k * 0.37 );
                  float par = abs( abs( l - en ) - 0.79 );
                  negro += step( az, vLargo.z * 1.3 ) * ( 1.0 - smoothstep( 0.09, 0.125 + wl, par ) ) * smoothstep( 0.0, 0.25, f ) * ( 1.0 - smoothstep( 0.82, 0.86, f ) );
                }
                negro = min( negro, 1.3 ) * ( 0.35 + 0.65 * vLargo.z ) * 0.85;
                diffuseColor.rgb *= 1.0 - min( 0.72, negro ); mancha *= 1.0 - 0.5 * min( 1.0, negro );
              } }`;

/** Hacia dónde está el sol: la misma dirección que en la imagen del cielo. */
export const GIRA_CIELO = 1.99;
const SOL_RUMBO = 0.42;
export const HACIA_EL_SOL = new THREE.Vector3(Math.sin(SOL_RUMBO) * Math.cos(0.8), Math.sin(0.8), Math.cos(SOL_RUMBO) * Math.cos(0.8));

/** Lo que mece el viento: rachas que cruzan el bosque como una ola, más arriba que abajo, y el temblor de las hojas en la orilla. */
const mece = (arbol: boolean): string => `#ifdef USE_INSTANCING
{ vec3 pie = instanceMatrix[ 3 ].xyz; float alto = length( instanceMatrix[ 1 ].xyz ); float fase = dot( pie.xz, vec2( 0.071, 0.053 ) );
  float va = ( 0.55 + 0.45 * sin( hora * 0.31 - fase * 0.6 ) ) * ( sin( hora * 1.15 + fase * 7.0 ) + 0.4 * sin( hora * 2.3 + fase * 13.0 ) );
  vec3 m = vec3( 0.83, 0.0, 0.55 ) * va * position.y * position.y * alto * ${arbol ? '0.0105' : '0.11'};
  ${arbol ? 'm += vec3( sin( hora * 4.3 + pie.x + position.y * 9.0 ), 0.6 * sin( hora * 3.7 + pie.z ), sin( hora * 4.9 + pie.z + position.y * 7.0 ) ) * 0.03 * position.y * abs( 2.0 * uv.x - 1.0 );' : ''}
  mvPosition.xyz += ( viewMatrix * vec4( m, 0.0 ) ).xyz; gl_Position = projectionMatrix * mvPosition; }
#endif`;

/** Del centro a la raya de la orilla. */
const CARRIL_M = 3.55;
/** Los tramos que se ensayan de una vez mientras carga. */
const TRAMOS_POR_PARTE = 6;

export class Mundo {
  readonly escena = new THREE.Scene();
  readonly sol = new THREE.DirectionalLight('#ffe6c2', 4.2);
  readonly terreno: Terreno;
  entorno: THREE.Texture | null = null;
  /** Cuánto sol llega a cada metro de la pista a la altura de los ojos: 1 a pleno sol, 0 bajo un árbol o en el túnel. */
  readonly luz: Float32Array;
  /** Lo que se frena en cada metro: de ahí salen las marcas de goma que crecen hacia la curva. */
  private readonly goma: Float32Array;
  /** Las franjas antes de cada curva, y los letreros, que también dicen velocidades. */
  franjas: Franjas | null = null;
  senales: Senales | null = null;
  private readonly tramos: Tramo[] = [];
  private readonly suelta: { dispose(): void }[] = [];
  private readonly q = {} as PuntoPista;
  private radioSol = 78;

  constructor(readonly pista: Pista) {
    this.terreno = new Terreno(pista);
    this.luz = new Float32Array(pista.puntos).fill(1);
    this.goma = marcas(pista);
  }

  private guarda<T extends { dispose(): void }>(x: T): T {
    this.suelta.push(x);
    return x;
  }

  /** Arma todo por partes, soltando el hilo entre una y otra para que la pantalla siga viva. `dice`: cuánto va, de 0 a 1. */
  async armar(r: THREE.WebGLRenderer, dice: (v: number) => void = () => {}): Promise<void> {
    const respira = async (v: number) => {
      dice(v);
      await new Promise((ya) => setTimeout(ya, 0));
    };
    const { escena, sol } = this;
    await respira(0.02);
    const cielo = this.guarda(X.cielo());
    await respira(0.14);
    const pm = new THREE.PMREMGenerator(r);
    this.entorno = this.guarda(pm.fromEquirectangular(cielo).texture);
    pm.dispose();
    escena.background = cielo;
    escena.backgroundIntensity = 1.05;
    escena.environment = this.entorno;
    escena.environmentIntensity = 0.9;
    escena.backgroundRotation.y = escena.environmentRotation.y = GIRA_CIELO;
    escena.fog = new THREE.FogExp2('#b9c6cc', 0.00165);
    sol.castShadow = true;
    sol.shadow.bias = -0.0006;
    sol.shadow.normalBias = 0.12;
    sol.shadow.radius = 1.4;
    this.ponerSombra(2048, this.radioSol);
    escena.add(sol, sol.target, new THREE.HemisphereLight('#bcd4ec', '#59603f', 0.55));
    const grano = X.grano();
    this.guarda(grano.mapa);
    this.guarda(grano.normal);
    await respira(0.24);
    const manchas = this.guarda(X.manchas());
    await respira(0.36);
    const losas = this.guarda(X.losas());
    const pasto = this.guarda(X.pasto());
    await respira(0.44);
    const m = this.materiales(grano, manchas, losas, pasto);
    await respira(0.5);
    const arboles = [];
    for (const [i, f] of [() => X.pino(11), () => X.pino(23), () => X.haya(31, 84), () => X.haya(47, 66), () => X.haya(77, 88), () => X.mata()].entries()) {
      const t = this.guarda(f());
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      arboles.push(this.hoja(t, i === 5 ? 0.42 : 0.38, i < 5));
      await respira(0.5 + 0.05 * (i + 1));
    }
    const n = Math.round(this.pista.largoM / LARGO_TRAMO_M);
    const largo = this.pista.largoM / n;
    for (let i = 0; i < n; i++) {
      const g = new THREE.Group();
      this.camino(g, m, i * largo, (i + 1) * largo);
      g.updateMatrixWorld(true);
      const c = this.pista.punto((i + 0.5) * largo);
      this.tramos.push({ g, matas: null, centro: new THREE.Vector3(c.x, c.y, c.z) });
      escena.add(g);
      if (i % 4 === 3) await respira(0.8 + 0.1 * (i / n));
    }
    this.suelo(m.pasto);
    await respira(0.92);
    this.puente(m);
    this.tunel(m);
    this.meta(m);
    const senales = new Senales(this.pista, this.terreno, (s, l) => this.sobre(s, l));
    this.suelta.push({ dispose: () => senales.soltar() });
    this.senales = senales;
    this.franjas = this.guarda(new Franjas(franjas(this.pista), (s, l, h) => this.sobre(s, l, h)));
    escena.add(senales.grupo, this.franjas.malla);
    this.bosque(arboles, largo);
    await respira(0.97);
    escena.traverse((o) => {
      o.matrixAutoUpdate = false;
      o.updateMatrix();
    });
    sol.matrixAutoUpdate = sol.target.matrixAutoUpdate = true;
  }

  private materiales(grano: { mapa: THREE.Texture; normal: THREE.Texture }, manchas: THREE.Texture, losas: THREE.Texture, pasto: THREE.Texture) {
    const std = (o: THREE.MeshStandardMaterialParameters) => this.guarda(new THREE.MeshStandardMaterial(o));
    /** El asfalto lleva dos texturas: el grano, de cerca, y las manchas, a lo largo, leídas a dos pasos distintos para que no se repitan a la vista. */
    const conManchas = (mat: THREE.MeshStandardMaterial, fuerza: number) => {
      mat.onBeforeCompile = (s) => {
        s.uniforms.manchas = { value: manchas };
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 largo;\nvarying vec3 vLargo;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvLargo = largo;');
        s.fragmentShader = s.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform sampler2D manchas;\nvarying vec3 vLargo;\nfloat mancha;\nfloat alAzar( vec2 p ){ return fract( 52.9829189 * fract( dot( p, vec2( 0.06711056, 0.00583715 ) ) ) ); }')
          .replace(
            '#include <map_fragment>',
            `#include <map_fragment>
            { float a = texture2D( manchas, vLargo.xy ).r; float b = texture2D( manchas, vec2( 1.0 - vLargo.x, vLargo.y * 0.6137 + 0.37 ) ).r;
              mancha = mix( 1.0, ( a * 2.0 ) * mix( 1.0, b * 2.0, 0.55 ), ${fuerza.toFixed(2)} );
              diffuseColor.rgb *= mancha; }${fuerza < 1 ? '' : DE_CERCA}`,
          )
          // La brea y la goma son más lisas que la piedra: brillan un poco más.
          .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp( roughnessFactor - 0.34 * ( 1.0 - clamp( mancha, 0.3, 1.0 ) ), 0.3, 1.0 );');
      };
      mat.customProgramCacheKey = () => `asfalto${fuerza}`;
      return mat;
    };
    const as = conManchas(std({ color: '#b9b9b7', map: grano.mapa, normalMap: grano.normal, normalScale: new THREE.Vector2(0.55, 0.55), roughness: 0.9, vertexColors: true, envMapIntensity: 0.6 }), 1);
    const lo = conManchas(std({ map: losas, normalMap: grano.normal, normalScale: new THREE.Vector2(0.4, 0.4), roughness: 0.82, vertexColors: true, envMapIntensity: 0.55 }), 0.35);
    return {
      asfalto: as,
      losas: lo,
      raya: std({ map: this.guarda(X.pintura()), alphaTest: 0.5, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
      piano: std({ map: this.guarda(X.piano()), roughness: 0.62, vertexColors: true }),
      pasto: std({ map: pasto, roughness: 1, vertexColors: true, envMapIntensity: 0.35 }),
      baranda: std({ color: '#b4babd', metalness: 0.85, roughness: 0.42, side: THREE.DoubleSide }),
      fierro: std({ color: '#5d7267', metalness: 0.55, roughness: 0.55 }),
      concreto: std({ color: '#9b978e', roughness: 0.92, envMapIntensity: 0.5, side: THREE.DoubleSide, vertexColors: true }),
      lampara: this.guarda(new THREE.MeshBasicMaterial({ color: new THREE.Color(5.2, 4.5, 3.2) })),
      agua: std({ color: '#31443f', roughness: 0.12, metalness: 0.1, envMapIntensity: 1 }),
    };
  }

  /** La hora del viento, en segundos: mece árboles y matas. Parada, se quedan quietos. */
  readonly hora = { value: 0 };

  /** Hojas: planos cruzados que no se ven de canto y se alumbran como el bulto que son: el lado del sol, claro; el otro, con la luz que pasa por las hojas; adentro y abajo, oscuro. */
  private hoja(t: THREE.Texture, corta: number, arbol: boolean): THREE.MeshStandardMaterial {
    const m = this.guarda(new THREE.MeshStandardMaterial({ map: t, alphaTest: corta, side: THREE.DoubleSide, roughness: 1, envMapIntensity: arbol ? 0.55 : 0.4 }));
    m.customProgramCacheKey = () => (arbol ? 'arbol' : 'mata');
    m.onBeforeCompile = (h) => {
      h.uniforms.hora = this.hora;
      h.vertexShader = h.vertexShader.replace('#include <common>', '#include <common>\nuniform float hora;').replace('#include <project_vertex>', `#include <project_vertex>\n${mece(arbol)}`);
      // Un árbol es un bulto, no un plano: su propia sombra se aparta para que no lo raye.
      if (arbol) h.vertexShader = h.vertexShader.replace('#include <shadowmap_vertex>', '#include <shadowmap_vertex>\n#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0\n vDirectionalShadowCoord[ 0 ].z -= 0.013;\n#endif');
      h.fragmentShader = h.fragmentShader
        .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
          vec3 alOjo = normalize( vViewPosition );
          normal = normalize( vNormal${arbol ? ' + alOjo * 0.85 * sqrt( max( 0.0, 1.0 - deLado * deLado ) )' : ''} );
          { vec3 gn = normalize( cross( dFdx( vViewPosition ), dFdy( vViewPosition ) ) ); if ( abs( dot( gn, alOjo ) ) < 0.34 ) discard; }`)
        .replace('#include <map_fragment>', `#include <map_fragment>
          float deLado = 2.0 * vMapUv.x - 1.0;
          diffuseColor.rgb *= mix( 0.4, 1.0, smoothstep( 0.05, 0.75, vMapUv.y ) )${arbol ? ' * mix( 0.8, 1.08, smoothstep( 0.0, 0.75, abs( deLado ) ) )' : ''};`);
      if (arbol)
        h.fragmentShader = h.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          #if NUM_DIR_LIGHTS > 0
          { vec3 sol = directionalLights[ 0 ].direction; float pasa = 0.42 * max( 0.0, dot( normal, - sol ) ) + 0.8 * pow( max( 0.0, - dot( alOjo, sol ) ), 4.0 );
            reflectedLight.directDiffuse += directionalLights[ 0 ].color * diffuseColor.rgb * vec3( 1.1, 1.12, 0.55 ) * RECIPROCAL_PI * pasa; }
          #endif`);
    };
    return m;
  }

  /** La raya de salida y llegada, con su marco: se ve desde lejos dónde empieza a contar el tiempo. */
  private meta(m: ReturnType<Mundo['materiales']>): void {
    const g = new THREE.Group();
    const t = this.guarda(X.cuadros());
    const pinta = this.guarda(new THREE.MeshStandardMaterial({ map: t, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
    const medio = this.pista.anchoM / 2;
    const va = [-1, -0.5, 0, 0.5, 1];
    this.cinta(g, pinta, META_M - 0.5, META_M + 0.5, (s) => ({ p: va.map((l) => this.sobre(s, l * medio, 0.007)), uv: va.map((l) => [0.5 - l / 2, s - META_M + 0.5]) }));
    const { rumbo } = this.pista.punto(META_M, this.q);
    const fuera = this.pista.paredM(META_M) + 0.9;
    const alto = 5.6;
    const marco = new THREE.Group();
    marco.position.set(...this.sobre(META_M, 0));
    marco.rotation.y = rumbo;
    const caja = (w: number, h: number, d: number, x: number, y: number, mat: THREE.Material) => {
      const o = new THREE.Mesh(this.guarda(new THREE.BoxGeometry(w, h, d)), mat);
      o.position.set(x, y, 0);
      o.castShadow = o.receiveShadow = true;
      marco.add(o);
    };
    for (const l of [1, -1]) caja(0.28, alto + 2, 0.28, l * fuera, alto / 2 - 1, m.fierro);
    caja(2 * fuera + 0.28, 0.24, 0.24, 0, alto, m.fierro);
    caja(2 * medio, 1, 0.1, 0, alto + 0.62, this.guarda(new THREE.MeshStandardMaterial({ map: t, roughness: 0.7 })));
    g.add(marco);
    this.escena.add(g);
  }

  // — Lo que va pegado a la pista —
  /** Una cinta a lo largo: cada fila son los puntos que dé `fila`, de derecha a izquierda para que mire hacia arriba; `si` deja huecos. */
  private cinta(g: THREE.Group, m: THREE.Material, a: number, b: number, fila: (s: number) => { p: [number, number, number][]; uv: [number, number][]; c?: [number, number, number][]; largo?: [number, number, number][] }, si: (s: number) => boolean = () => true, sombra = false): THREE.Mesh | null {
    const [P, U, C, L, I]: number[][] = [[], [], [], [], []];
    const filas = Math.max(1, Math.round((b - a) / FILA_M));
    let antes = false;
    let n = 0;
    let van = 0;
    for (let f = 0; f <= filas; f++) {
      const s = a + ((b - a) * f) / filas;
      const hay = si(s);
      if (!hay && !antes) continue;
      const x = fila(s);
      n = x.p.length;
      for (const p of x.p) P!.push(...p);
      for (const u of x.uv) U!.push(...u);
      for (const c of x.c ?? []) C!.push(...c);
      for (const l of x.largo ?? []) L!.push(...l);
      if (antes) for (let j = 0; j < n - 1; j++) I!.push((van - 1) * n + j, van * n + j, (van - 1) * n + j + 1, (van - 1) * n + j + 1, van * n + j, van * n + j + 1);
      van++;
      antes = hay;
    }
    if (!I!.length) return null;
    const q = this.guarda(new THREE.BufferGeometry());
    q.setAttribute('position', new THREE.Float32BufferAttribute(P!, 3));
    q.setAttribute('uv', new THREE.Float32BufferAttribute(U!, 2));
    if (C!.length) q.setAttribute('color', new THREE.Float32BufferAttribute(C!, 3));
    if (L!.length) q.setAttribute('largo', new THREE.Float32BufferAttribute(L!, 3));
    q.setIndex(I!);
    q.computeVertexNormals();
    const o = new THREE.Mesh(q, m);
    o.receiveShadow = true;
    o.castShadow = sombra;
    g.add(o);
    return o;
  }

  /** Un punto sobre la pista: `l` metros a la izquierda y `h` sobre el asfalto. */
  sobre(s: number, l: number, h = 0): [number, number, number] {
    const q = this.pista.punto(s, this.q);
    return [q.x + Math.cos(q.rumbo) * l, enPista(q, l) + h, q.z - Math.sin(q.rumbo) * l];
  }

  /** Por dónde pasan todos: la goma que dejan pinta una franja más oscura. */
  private linea(s: number): number {
    const k = (d: number) => this.pista.punto(s + d, this.q).curva;
    let c = 0;
    for (let d = 30; d <= 90; d += 15) c += k(d);
    return Math.max(-2.3, Math.min(2.3, -(c / 5) * 420 + k(0) * 700));
  }

  private camino(g: THREE.Group, m: ReturnType<Mundo['materiales']>, a: number, b: number): void {
    const { pista } = this;
    const medio = pista.anchoM / 2;
    const en = (s: number) => pista.en(s).lugar;
    const curva = (s: number) => pista.punto(s, this.q).curva;
    const COLS = 24;
    const asfalto = (ancho: number, vM: number) => (s: number) => {
      const p: [number, number, number][] = [];
      const uv: [number, number][] = [];
      const c: [number, number, number][] = [];
      const largo: [number, number, number][] = [];
      const frena = this.goma[((Math.round(s) % this.goma.length) + this.goma.length) % this.goma.length]!;
      const sitio = pista.en(s);
      const bajoTecho = sitio.lugar === 'tunel';
      const oscuro = bajoTecho ? 0.62 + 0.18 * Math.cos((s * 2 * Math.PI) / 12) : 1;
      // Las lámparas del túnel son amarillas.
      const [rojo, azul] = bajoTecho ? [1.22, 0.72] : [1, 0.985];
      const eje = this.linea(s);
      for (let i = 0; i <= COLS; i++) {
        const l = (i / COLS) * pista.anchoM - medio;
        const d = l - eje;
        const goma = 0.34 * (Math.exp(-(((d - 0.78) / 0.36) ** 2)) + Math.exp(-(((d + 0.78) / 0.36) ** 2))) + 0.1 * Math.exp(-((d / 1.4) ** 2));
        const v = (1.02 - goma + 0.1 * suave(3.7, 4.5, Math.abs(l)) + 0.06 * Math.sin(s * 0.043) + 0.05 * Math.sin(s * 0.13 + l)) * oscuro;
        p.push(this.sobre(s, l));
        uv.push([(0.5 - l / pista.anchoM) * ancho, s / vM]);
        largo.push([0.5 - l / pista.anchoM, s / X.MANCHAS_M, frena]);
        c.push([v * rojo, v * 0.997, v * azul]);
      }
      return { p, uv, c, largo };
    };
    this.cinta(g, m.asfalto, a, b, asfalto(pista.anchoM / X.GRANO_M, X.GRANO_M), (s) => en(s) !== 'losas');
    this.cinta(g, m.losas, a, b, asfalto(1, X.LOSA_M), (s) => en(s) === 'losas');
    // Carriles de 3,5 m y un acotamiento afuera: un carril angosto se siente más rápido que uno ancho.
    for (const x of [CARRIL_M + 0.08, 0.08 - CARRIL_M])
      this.cinta(g, m.raya, a, b, (s) => ({ p: [this.sobre(s, x - 0.16, 0.006), this.sobre(s, x, 0.006)], uv: [[0, s / 2.2], [1, s / 2.2]] }));
    // Pianos: adentro de cada curva y por fuera a la salida.
    for (const l of [1, -1])
      this.cinta(
        g, m.piano, a, b,
        (s) => {
          const PERFIL: [number, number][] = [[0, 0.004], [0.25, 0.03], [PIANO_M - 0.06, 0.075], [PIANO_M, 0]];
          const e = l > 0 ? PERFIL : [...PERFIL].reverse();
          return { p: e.map(([d, h]) => this.sobre(s, l * (medio + d), h)), uv: e.map(([d]) => [d / PIANO_M, s / X.PIANO_LARGO_M]), c: e.map(([d]) => (d < 0.1 ? [0.75, 0.75, 0.75] : [1, 1, 1])) };
        },
        (s) => !['puente', 'tunel'].includes(en(s)) && (curva(s) * l > 0.0045 || (curva(s - 55) * -l > 0.006 && curva(s) * l > -0.002)),
      );
    // Pasto: de la orilla del asfalto hasta donde empieza el terreno.
    const LADOS = [4.46, 5.4, 6.6, 8.6, 11, ORILLA_M];
    for (const q of [1, -1])
      this.cinta(
        g, m.pasto, a, b,
        (s) => {
          const ls = (q > 0 ? LADOS : [...LADOS].reverse()).map((l) => l * q);
          const bosque = ['bosque', 'cerro'].includes(en(s)) ? 1 : 0;
          return {
            p: ls.map((l) => [...this.terreno.orilla(s, l)] as [number, number, number]),
            uv: ls.map((l) => [l / 5, s / 5]),
            c: ls.map((l) => {
              const d = Math.abs(l);
              const v = d < 5 ? 0.62 : d < 6 ? 0.9 : 1 - 0.34 * bosque * suave(8, 14, d);
              return [v * (d < 5 ? 1.12 : 1), v, v * 0.94];
            }),
          };
        },
        (s) => en(s) !== 'tunel',
      );
    this.barandas(g, m.baranda, a, b);
  }

  private barandas(g: THREE.Group, m: THREE.Material, a: number, b: number): void {
    const { pista } = this;
    const PERFIL = [[0, 0], [0.05, 0.04], [0.05, 0.1], [0, 0.155], [0.05, 0.21], [0.05, 0.27], [0, 0.31]] as const;
    const hay = (s: number) => !['tunel', 'puente'].includes(pista.en(s).lugar);
    for (const q of [1, -1])
      for (const h of [0.32, 0.72])
        this.cinta(g, m, a, b, (s) => {
          const D = pista.paredM(s);
          const abajo = this.terreno.orilla(s, D * q)[1];
          const [x, , z] = this.sobre(s, D * q);
          const { rumbo } = pista.punto(s, this.q);
          return { p: PERFIL.map(([d, y]) => [x - Math.cos(rumbo) * d * q, abajo + h + y, z + Math.sin(rumbo) * d * q]), uv: PERFIL.map(() => [0, s]) };
        }, hay, true);
    const postes: Plantado[] = [];
    for (let s = Math.ceil(a / 4) * 4; s < b; s += 4)
      if (hay(s)) for (const q of [1, -1]) {
        const l = (pista.paredM(s) + 0.08) * q;
        const [x, y, z] = this.terreno.orilla(s, l);
        postes.push({ p: [x, y + 0.5, z], giro: pista.punto(s, this.q).rumbo });
      }
    this.plantar(g, this.guarda(new THREE.BoxGeometry(0.09, 1.12, 0.13)), m, postes, true);
  }

  private plantar(g: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, l: readonly Plantado[], sombra: boolean): THREE.InstancedMesh | null {
    if (!l.length) return null;
    const o = this.guarda(new THREE.InstancedMesh(geo, m, l.length));
    const M = new THREE.Matrix4();
    const Q = new THREE.Quaternion();
    const E = new THREE.Euler();
    const [P, S, C] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Color()];
    l.forEach((x, i) => {
      M.compose(P.set(...x.p), Q.setFromEuler(E.set(0, x.giro ?? 0, x.inclina ?? 0, 'YXZ')), S.set(...(x.tam ?? [1, 1, 1])));
      o.setMatrixAt(i, M);
      if (x.tinte) o.setColorAt(i, C.setRGB(...x.tinte));
    });
    o.castShadow = sombra;
    o.receiveShadow = true;
    o.computeBoundingSphere();
    g.add(o);
    return o;
  }

  // — El terreno, en baldosas para no dibujar lo que queda a la espalda —
  private suelo(m: THREE.Material): void {
    const { terreno: t } = this;
    const n = t.nx * t.nz;
    const P = new Float32Array(n * 3);
    const U = new Float32Array(n * 2);
    const C = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) {
      const x = t.x0 + (k % t.nx) * t.celdaM;
      const z = t.z0 + Math.floor(k / t.nx) * t.celdaM;
      P.set([x, t.malla[k]!, z], k * 3);
      U.set([x / 7, z / 7], k * 2);
      // Entre los árboles hay hojas secas y sombra; lejos, el bosque cubre todo.
      const v = 0.92 - 0.3 * suave(9, 20, t.lejos[k]!) - 0.12 * suave(60, 160, t.lejos[k]!);
      C.set([v * 1.02, v, v * 0.9], k * 3);
    }
    const base = new THREE.BufferGeometry();
    base.setAttribute('position', new THREE.BufferAttribute(P, 3));
    const I: number[] = [];
    for (let j = 0; j < t.nz - 1; j++)
      for (let i = 0; i < t.nx - 1; i++) {
        const k = j * t.nx + i;
        I.push(k, k + t.nx, k + 1, k + 1, k + t.nx, k + t.nx + 1);
      }
    base.setIndex(I);
    base.computeVertexNormals();
    const LADO = 28;
    const pos = base.getAttribute('position');
    const nor = base.getAttribute('normal');
    const uv = new THREE.BufferAttribute(U, 2);
    const col = new THREE.BufferAttribute(C, 3);
    for (let j0 = 0; j0 < t.nz - 1; j0 += LADO)
      for (let i0 = 0; i0 < t.nx - 1; i0 += LADO) {
        const J: number[] = [];
        for (let j = j0; j < Math.min(t.nz - 1, j0 + LADO); j++) for (let i = i0; i < Math.min(t.nx - 1, i0 + LADO); i++) J.push(...I.slice((j * (t.nx - 1) + i) * 6, (j * (t.nx - 1) + i) * 6 + 6));
        const q = this.guarda(new THREE.BufferGeometry());
        q.setAttribute('position', pos);
        q.setAttribute('normal', nor);
        q.setAttribute('uv', uv);
        q.setAttribute('color', col);
        q.setIndex(J);
        const caja = new THREE.Box3();
        const v = new THREE.Vector3();
        for (const k of J) caja.expandByPoint(v.fromBufferAttribute(pos, k));
        q.boundingBox = caja;
        q.boundingSphere = caja.getBoundingSphere(new THREE.Sphere());
        const o = new THREE.Mesh(q, m);
        o.receiveShadow = true;
        this.escena.add(o);
      }
  }

  /** De dónde a dónde va un lugar. */
  private tramoDe(lugar: string): [number, number] | null {
    const n = Math.floor(this.pista.largoM);
    let a = -1;
    for (let s = 0; s < n; s++) {
      const si = this.pista.en(s).lugar === lugar;
      if (si && a < 0) a = s;
      if (!si && a >= 0) return [a, s];
    }
    return a < 0 ? null : [a, n];
  }

  // — Puente de fierro, con una viga arriba cada 13 m, que es lo que se oye pasar —
  private puente(m: ReturnType<Mundo['materiales']>): void {
    const t = this.tramoDe('puente');
    if (!t) return;
    const g = new THREE.Group();
    const [a, b] = t;
    const D = 5.8;
    const ALTO = 6.4;
    const CADA = 13;
    // El tablero: canto, guarnición y barandal.
    for (const q of [1, -1]) {
      const perfil = [[4.44, 0.0], [4.5, 0.2], [6.1, 0.2], [6.15, -1.1], [4.3, -1.15]] as const;
      const e = q > 0 ? [...perfil].reverse() : perfil;
      this.cinta(g, m.concreto, a - 1, b + 1, (s) => ({ p: e.map(([l, h]) => this.sobre(s, l * q, h)), uv: e.map(([l]) => [l / 3, s / 3]), c: e.map(([, h]) => (h < 0 ? [0.5, 0.5, 0.5] : [1, 1, 1])) }), undefined, true);
      for (const h of [0.55, 0.95]) this.cinta(g, m.baranda, a - 1, b + 1, (s) => ({ p: [[D - 0.26, h], [D - 0.3, h + 0.07], [D - 0.26, h + 0.14]].map(([l, y]) => this.sobre(s, l! * q, y!)), uv: [[0, 0], [0, 0], [0, 0]] }), undefined, true);
    }
    const barras: THREE.Matrix4[] = [];
    const entre = (p: readonly [number, number, number], q: readonly [number, number, number], ancho: number, canto = ancho) => {
      const [A, B] = [new THREE.Vector3(...p), new THREE.Vector3(...q)];
      const M = new THREE.Matrix4().lookAt(A, B, new THREE.Vector3(0, 1, 0)).scale(new THREE.Vector3(ancho, canto, A.distanceTo(B)));
      barras.push(M.setPosition(A.add(B).multiplyScalar(0.5)));
    };
    const veces = Math.floor((b - a) / CADA);
    for (const q of [1, -1])
      for (let i = 0; i < veces; i++) {
        const [s, z] = [a + i * CADA, a + (i + 1) * CADA];
        entre(this.sobre(s, D * q, ALTO), this.sobre(z, D * q, ALTO), 0.34, 0.42);
        entre(i % 2 ? this.sobre(s, D * q, ALTO) : this.sobre(s, D * q, 0.1), i % 2 ? this.sobre(z, D * q, 0.1) : this.sobre(z, D * q, ALTO), 0.2, 0.26);
      }
    for (let i = 0; i <= veces; i++) {
      const s = a + i * CADA;
      for (const q of [1, -1]) entre(this.sobre(s, D * q, -0.6), this.sobre(s, D * q, ALTO), 0.3);
      entre(this.sobre(s, D, ALTO), this.sobre(s, -D, ALTO), 0.26, 0.4);
      if (i < veces) entre(this.sobre(s, D, ALTO), this.sobre(s + CADA, -D, ALTO), 0.12);
    }
    const o = this.guarda(new THREE.InstancedMesh(this.guarda(new THREE.BoxGeometry(1, 1, 1)), m.fierro, barras.length));
    barras.forEach((M, i) => o.setMatrixAt(i, M));
    o.castShadow = o.receiveShadow = true;
    o.computeBoundingSphere();
    g.add(o);
    // Dos pilas de concreto, los estribos y el arroyo.
    const caja = (s: number, w: number, h: number, d: number, baja: number) => {
      const c = new THREE.Mesh(this.guarda(new THREE.BoxGeometry(w, h, d)), m.fierro);
      const q = this.pista.punto(s, this.q);
      c.material = this.guarda(new THREE.MeshStandardMaterial({ color: '#9b978e', roughness: 0.92 }));
      c.position.set(q.x, q.y - baja - h / 2, q.z);
      c.rotation.y = q.rumbo;
      c.castShadow = c.receiveShadow = true;
      g.add(c);
    };
    for (const k of [0.33, 0.67]) caja(a + (b - a) * k, 9, BARRANCO_M + 6, 1.6, 1.1);
    for (const s of [a - 1.5, b + 1.5]) caja(s, 12.6, BARRANCO_M, 4, 0.35);
    const medio = this.pista.punto((a + b) / 2, this.q);
    const agua = new THREE.Mesh(this.guarda(new THREE.PlaneGeometry(26, 150).rotateX(-Math.PI / 2)), m.agua);
    agua.position.set(medio.x, medio.y - BARRANCO_M + 0.9, medio.z);
    agua.rotation.y = medio.rumbo + Math.PI / 2;
    g.add(agua);
    this.escena.add(g);
    g.updateMatrixWorld(true);
  }

  // — Túnel corto, de concreto, con pasto encima —
  private tunel(m: ReturnType<Mundo['materiales']>): void {
    const t = this.tramoDe('tunel');
    if (!t) return;
    const g = new THREE.Group();
    const [a, b] = t;
    const R = 6.2;
    const PARED = 2.6;
    const ALTO = 5.6;
    const arco = (k: number) => {
      // Pared derecha, bóveda y pared izquierda.
      const A = Math.PI * k;
      const [c, s] = [Math.cos(A), Math.sin(A)];
      return [Math.sign(c) * Math.abs(c) ** 0.55 * R, PARED * Math.min(1, s * 3) + (ALTO - PARED) * s ** 0.9] as const;
    };
    const K = 22;
    const puntos = Array.from({ length: K + 1 }, (_, i) => arco(i / K));
    this.cinta(g, m.concreto, a, b, (s) => {
      const luz = 0.78 + 0.34 * Math.cos((s * 2 * Math.PI) / 12);
      const boca = 1 - suave(0, 16, Math.min(s - a, b - s));
      return { p: puntos.map(([l, h]) => this.sobre(s, -l, h - 0.02)), uv: puntos.map((_, i) => [i / 3, s / 3]), c: puntos.map(([, h]) => { const v = (h < 1.1 ? 0.62 : 1) * (0.5 * luz + 0.5 * luz * (h / ALTO) + 0.3 * boca); return [v * 1.2, v, v * 0.7] as [number, number, number]; }) };
    }, undefined, true);
    // Las banquetas.
    for (const q of [1, -1]) {
      const e = ([[4.44, 0], [4.5, 0.18], [R, 0.18]] as const).map(([l, h]) => [l * q, h] as const);
      if (q > 0) e.reverse();
      this.cinta(g, m.concreto, a, b, (s) => ({ p: e.map(([l, h]) => this.sobre(s, l, h)), uv: e.map(([l]) => [l, s / 3]), c: e.map(() => [0.62, 0.55, 0.42]) }));
    }
    // El monte de encima, hasta el terreno de los lados.
    const loma = [-ORILLA_M - 3, -11, -7.6, -3, 3, 7.6, 11, ORILLA_M + 3];
    this.cinta(g, m.pasto, a, b, (s) => ({
      p: loma.map((l) => {
        const orilla = Math.abs(l) > ORILLA_M;
        const [x, y, z] = this.sobre(s, l, ALTO + 0.9 - 0.5 * suave(7, 12, Math.abs(l)) * 5);
        return [x, orilla ? this.terreno.en(this.terreno.malla, x, z) - 0.3 : y, z];
      }),
      uv: loma.map((l) => [l / 5, s / 5]),
      c: loma.map(() => [0.85, 0.85, 0.78]),
    }), undefined, true);
    // Las dos bocas: un muro con el hueco del túnel.
    const muro = new THREE.Shape([[-19, -3], [19, -3], [14, 4.2], [8.6, 7.4], [-8.6, 7.4], [-14, 4.2]].map(([x, y]) => new THREE.Vector2(x, y)));
    const hueco = [...puntos.map(([l, h]) => new THREE.Vector2(l, h)), new THREE.Vector2(-R, -2.9), new THREE.Vector2(R, -2.9)];
    muro.holes.push(new THREE.Path(hueco));
    const gm = this.guarda(new THREE.ExtrudeGeometry(muro, { depth: 0.7, bevelEnabled: false }));
    gm.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(gm.getAttribute('position').count * 3).fill(0.95), 3));
    for (const [s, da] of [[a, 0], [b, Math.PI]] as const) {
      const q = this.pista.punto(s, this.q);
      const o = new THREE.Mesh(gm, m.concreto);
      o.position.set(q.x - Math.sin(q.rumbo) * 0.35 * (da ? -1 : 1), q.y, q.z - Math.cos(q.rumbo) * 0.35 * (da ? -1 : 1));
      o.rotation.y = q.rumbo + da;
      o.castShadow = o.receiveShadow = true;
      g.add(o);
    }
    const focos: Plantado[] = [];
    for (let s = Math.ceil(a / 12) * 12; s < b; s += 12) for (const q of [1, -1]) focos.push({ p: this.sobre(s, 2.6 * q, ALTO - 0.55), giro: this.pista.punto(s, this.q).rumbo });
    this.plantar(g, this.guarda(new THREE.BoxGeometry(0.3, 0.08, 1.5)), m.lampara, focos, false);
    this.escena.add(g);
    g.updateMatrixWorld(true);
    for (let s = a; s < b; s++) this.luz[s] = 0;
  }

  // — El bosque —
  private cruz(w: number, h: number, n: number): THREE.BufferGeometry {
    const [P, U, N, I]: number[][] = [[], [], [], []];
    for (let i = 0; i < n; i++) {
      const a = (i * Math.PI) / n;
      const [c, s] = [(Math.cos(a) * w) / 2, (Math.sin(a) * w) / 2];
      const q = P!.length / 3;
      P!.push(-c, 0, -s, c, 0, s, c, h, s, -c, h, -s);
      U!.push(0, 0, 1, 0, 1, 1, 0, 1);
      // Hacia afuera en las orillas y siempre algo hacia arriba; lo de en medio lo pone el dibujo, que sabe de dónde se mira.
      for (const [l, y] of [[-1, 0.45], [1, 0.45], [1, 0.95], [-1, 0.95]] as const) N!.push(l * 0.9 * Math.cos(a), y, l * 0.9 * Math.sin(a));
      I!.push(q, q + 1, q + 2, q, q + 2, q + 3);
    }
    const e = this.guarda(new THREE.BufferGeometry());
    e.setAttribute('position', new THREE.Float32BufferAttribute(P!, 3));
    e.setAttribute('uv', new THREE.Float32BufferAttribute(U!, 2));
    e.setAttribute('normal', new THREE.Float32BufferAttribute(N!, 3));
    e.setIndex(I!);
    return e;
  }

  private bosque(m: readonly THREE.MeshStandardMaterial[], largo: number): void {
    const { terreno: t, pista } = this;
    const r = X.semilla(5);
    const c3 = this.cruz(1, 1, 3);
    const c2 = this.cruz(1, 1, 2);
    const claro = (s: number, l: number) => Math.sin(s * 0.045 + (l > 0 ? 0 : 2.1)) + 0.6 * Math.sin(s * 0.017 + 1) > 0.35;
    /** De qué hay cada vez: dibujo, cuántos por tramo en el bosque, de dónde a dónde crecen, altura, ancho y tinte. */
    const ESPECIES = [
      { m: 0, n: 52, d: [11.5, 78], pot: 1.5, h: [13, 25], ancho: 0.42, tinte: [1.12, 1.08, 0.98] },
      { m: 1, n: 52, d: [11.5, 78], pot: 1.5, h: [13, 25], ancho: 0.42, tinte: [1.12, 1.08, 0.98] },
      { m: 2, n: 32, d: [10, 60], pot: 1.5, h: [8, 17], ancho: 0.72, tinte: [1.12, 1.12, 0.92] },
      { m: 3, n: 32, d: [10, 60], pot: 1.5, h: [8, 17], ancho: 0.72, tinte: [1.3, 1.12, 0.8] },
      { m: 4, n: 84, d: [8.8, 26], pot: 1.2, h: [1.6, 3.6], ancho: 1.3, tinte: [0.9, 0.95, 0.76] },
    ] as const;
    /** Cuánto bosque hay en cada lugar. */
    const DENSO: Record<string, number> = { bosque: 1, cerro: 0.75, losas: 0.55, abierto: 0.16, puente: 0.3, tunel: 0.45 };
    const sombras: { x: number; y: number; z: number; h: number; w: number; s: number }[] = [];
    this.tramos.forEach((tramo, i) => {
      for (const e of ESPECIES) {
        const l: Plantado[] = [];
        for (let k = 0; k < e.n; k++) {
          const s = (i + r()) * largo;
          const sitio = pista.en(s).lugar;
          let lado = (r() > 0.5 ? 1 : -1) * (e.d[0] + (e.d[1] - e.d[0]) * r() ** e.pot);
          const queda = r();
          const h = e.h[0] + (e.h[1] - e.h[0]) * r();
          const v = 0.78 + r() * 0.5;
          const [g, a, b, x3] = [r() * 6, r(), r(), r()];
          if (queda > DENSO[sitio]!) {
            // En lo abierto los árboles quedan lejos, como fondo.
            if (Math.abs(lado) < 30) continue;
          }
          if (e.pot > 1.3 && claro(s, lado) && Math.abs(lado) < 30) lado *= 2.4;
          const q = pista.punto(s, this.q);
          const x = q.x + Math.cos(q.rumbo) * lado;
          const z = q.z - Math.sin(q.rumbo) * lado;
          if (t.en(t.lejos, x, z) < e.d[0] - 1.5) continue;
          if (sitio === 'puente' && Math.abs(lado) < 16) continue;
          const y = t.en(t.alto, x, z) - 0.3;
          l.push({ p: [x, y, z], giro: g, inclina: (a - 0.5) * 0.05, tam: [h * e.ancho * (0.85 + b * 0.3), h, h * e.ancho * (0.85 + x3 * 0.3)], tinte: [v * e.tinte[0], v * e.tinte[1], v * e.tinte[2]] });
          if (h > 7 && Math.abs(lado) < 34) sombras.push({ x, y, z, h, w: h * e.ancho * 0.34, s });
        }
        this.plantar(tramo.g, e.m === 4 ? c2 : c3, m[e.m]!, l, true);
      }
      const matas: Plantado[] = [];
      for (let k = 0; k < 950; k++) {
        const s = (i + r()) * largo;
        const lado = (r() > 0.5 ? 1 : -1) * (4.8 + r() ** 1.5 * 6.5);
        const [a, b, c, d, e] = [r(), r(), r(), r(), r()];
        const sitio = pista.en(s).lugar;
        if (sitio === 'tunel' || sitio === 'puente') continue;
        if (Math.abs(lado) < 5.6 && Math.abs(pista.punto(s, this.q).curva) > 0.003) continue;
        const q = 0.16 + a * 0.3 * (Math.abs(lado) > 6.3 ? 1.6 : 0.8);
        const p = [...t.orilla(s, lado)] as [number, number, number];
        matas.push({ p, giro: b * 6, tam: [q * 1.5, q, q * 1.5], tinte: [0.8 + c * 0.5, 0.8 + d * 0.4, 0.7 + e * 0.3] });
      }
      tramo.matas = this.plantar(tramo.g, c2, m[5]!, matas, false);
      tramo.matas?.layers.set(CAPA_CERCA);
    });
    // Las lomas del fondo, cubiertas: pocos árboles grandes, sin sombra.
    const fondo: Plantado[][] = [[], [], [], []];
    for (let k = 0; k < t.nx * t.nz; k++) {
      const d = t.lejos[k]!;
      if (d < 62 || r() > (d < 200 ? 0.17 : 0.1)) continue;
      const x = t.x0 + ((k % t.nx) + r() - 0.5) * t.celdaM;
      const z = t.z0 + (Math.floor(k / t.nx) + r() - 0.5) * t.celdaM;
      const cual = Math.floor(r() * 4);
      const e = ESPECIES[cual]!;
      const h = (e.h[0] + (e.h[1] - e.h[0]) * r()) * 1.15;
      const v = 0.7 + r() * 0.4;
      fondo[cual]!.push({ p: [x, t.en(t.alto, x, z) - 0.5, z], giro: r() * 6, tam: [h * e.ancho * 1.15, h, h * e.ancho * 1.15], tinte: [v * e.tinte[0], v * e.tinte[1], v * e.tinte[2]] });
    }
    // Por cuadros de 300 m, para no mandar los de la espalda.
    fondo.forEach((l, cual) => {
      const por = new Map<string, Plantado[]>();
      for (const x of l) {
        const k = `${Math.floor(x.p[0] / 300)} ${Math.floor(x.p[2] / 300)}`;
        (por.get(k) ?? por.set(k, []).get(k)!).push(x);
      }
      for (const x of por.values()) this.plantar(this.escena, c2, m[cual]!, x, false);
    });
    this.sombrear(sombras);
  }

  /** Dónde le da la sombra de un árbol a quien maneja. */
  private sombrear(arboles: readonly { x: number; y: number; z: number; h: number; w: number; s: number }[]): void {
    const { pista, luz } = this;
    const n = luz.length;
    const S = HACIA_EL_SOL;
    const q = {} as PuntoPista;
    for (const a of arboles)
      for (let d = -50; d <= 50; d++) {
        const k = (Math.round(a.s / pista.cadaM) + d + 2 * n) % n;
        pista.punto(k * pista.cadaM, q);
        // Del ojo hacia el sol: qué tan alto pasa junto al tronco y qué tan cerca.
        const [dx, dz] = [a.x - q.x, a.z - q.z];
        const por = (dx * S.x + dz * S.z) / (S.x ** 2 + S.z ** 2);
        if (por <= 0) continue;
        const alto = q.y + 1.2 + por * S.y - a.y;
        if (alto < 1 || alto > a.h) continue;
        const cerca = Math.hypot(dx - por * S.x, dz - por * S.z);
        const ancho = a.w * (1.25 - alto / a.h);
        luz[k] = Math.min(luz[k]!, 0.28 + 0.72 * suave(ancho * 0.6, ancho + 0.8, cerca));
      }
  }

  // — En marcha —
  ponerSombra(lado: number, radioM: number): void {
    const { shadow } = this.sol;
    this.radioSol = radioM;
    Object.assign(shadow.camera, { left: -radioM, right: radioM, top: radioM, bottom: -radioM, near: 1, far: radioM * 6 });
    shadow.camera.updateProjectionMatrix();
    if (shadow.mapSize.x !== lado) {
      shadow.mapSize.set(lado, lado);
      shadow.map?.dispose();
      shadow.map = null;
    }
    this.solEn.set(1e9, 0, 0);
  }

  private readonly solEn = new THREE.Vector3(1e9, 0, 0);
  private readonly quiere = new THREE.Vector3();
  /** Deja listo lo que hay cerca de ahí. Devuelve si hay que volver a dibujar las sombras: los árboles y el sol no se mueven, así que solo cada tantos metros. */
  acercar(donde: THREE.Vector3, hacia: THREE.Vector3): boolean {
    for (const t of this.tramos) {
      const d = t.centro.distanceTo(donde);
      t.g.visible = d < VE_M;
      if (t.matas) t.matas.visible = d < VE_MATAS_M;
    }
    const q = this.quiere.copy(donde).addScaledVector(hacia, this.radioSol * 0.72);
    if (q.distanceTo(this.solEn) < this.radioSol * 0.13) return false;
    this.solEn.copy(q);
    this.sol.target.position.copy(q);
    this.sol.position.copy(q).addScaledVector(HACIA_EL_SOL, this.radioSol * 3);
    return true;
  }

  /** En cuántas partes se ensaya el camino, y solo una a la vista: así la página no se queda trabada mientras carga. */
  porPartes(): number {
    return Math.ceil(this.tramos.length / TRAMOS_POR_PARTE);
  }
  soloParte(i: number): void {
    this.tramos.forEach((t, k) => (t.g.visible = Math.floor(k / TRAMOS_POR_PARTE) === i));
  }

  soltar(): void {
    for (const x of this.suelta) x.dispose();
    this.sol.shadow.map?.dispose();
    this.sol.dispose();
    this.suelta.length = 0;
  }
}
