// Taller de motores (F21) · «Manejar»: el carro de quien maneja, visto de afuera: va en el mismo mundo que la pista, así que el humo lo tapa, los árboles le dan sombra y la baranda lo refleja. Las
// cuatro ruedas son una sola malla: los rayos del rin se pintan ya corridos por lo que giran (analytic motion blur), y la sombra del carro en el piso es una fórmula, no otra pasada.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { armarCarroceria, ESCAPES, geoRueda, RUEDAS, type MaterialesCarro } from './carroceria';
import { soltarGrupo } from './formas';
import { GIRA_CIELO, HACIA_EL_SOL, type Mundo } from './mundo';

/** Lo mismo que tarda en cerrar la cámara del mundo: de ahí lo borroso de los rayos. */
const OBTURADOR_S = 1 / 95;

/** Con qué parte del lienzo se marca lo que va junto con la cámara: alfa en cero, y el corrido por movimiento lo deja nítido. */
const nitido = (m: THREE.Material, mas?: (s: THREE.WebGLProgramParametersWithUniforms) => void): void => {
  m.onBeforeCompile = (s) => {
    mas?.(s);
    s.fragmentShader = s.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a = 0.0;');
  };
  m.customProgramCacheKey = () => (mas ? 'afuera-rueda' : 'afuera');
};

const RUEDA_V = `attribute vec4 rueda; varying vec4 vRueda; varying vec3 vL;`;
/** x: lo que va girada; y: lo que gira mientras la cámara está abierta; z: lo caliente del disco; w: 1 a la izquierda, −1 a la derecha. */
const RUEDA_F = `varying vec4 vRueda; varying vec3 vL;
const float PASO = 0.6283185;
float hasta( float x, float h ){ float n = floor( x / PASO + 0.5 ); return 2.0 * h * n + clamp( x - PASO * n, -h, h ); }`;
const RUEDA_COLOR = `
float rr = length( vL.yz ); float cara = ( 1.0 - smoothstep( 0.234, 0.237, rr ) ) * step( 0.0, vL.x );
float metal = 0.0; float arde = 0.0;
{ float an = atan( vL.z * vRueda.w, vL.y );
  float h = min( 0.3, mix( 0.014, 0.021, smoothstep( 0.1, 0.21, rr ) ) / max( rr, 0.02 ) );
  float ab = max( vRueda.y, 1.4 * length( fwidth( vL.yz ) ) / max( rr, 0.03 ) );
  float g = an - vRueda.x; float rayo = ( hasta( g + 0.5 * ab, h ) - hasta( g - 0.5 * ab, h ) ) / ab;
  float filo = 1.0 - 0.45 * smoothstep( 0.35, 1.0, abs( g - PASO * floor( g / PASO + 0.5 ) ) / h ) * ( 1.0 - min( 1.0, vRueda.y / PASO ) );
  rayo = max( rayo, max( smoothstep( 0.203, 0.209, rr ), 1.0 - smoothstep( 0.044, 0.05, rr ) ) );
  float disco = smoothstep( 0.078, 0.083, rr ) * ( 1.0 - smoothstep( 0.172, 0.177, rr ) );
  float pinza = smoothstep( 0.108, 0.113, rr ) * ( 1.0 - smoothstep( 0.184, 0.189, rr ) ) * ( 1.0 - smoothstep( 0.44, 0.5, abs( an + 1.75 ) ) );
  vec3 hondo = mix( mix( vec3( 0.006 ), vec3( 0.16 ), disco ), vec3( 0.34, 0.02, 0.012 ), pinza );
  vec3 rin = mix( hondo, vec3( 0.36, 0.37, 0.385 ) * filo, rayo );
  float surco = smoothstep( 0.327, 0.331, rr ) * smoothstep( 0.007, 0.003, min( abs( abs( vL.x ) - 0.03 ), abs( abs( vL.x ) - 0.075 ) ) );
  diffuseColor.rgb = mix( vec3( 0.021, 0.021, 0.023 ) * ( 1.0 - 0.75 * surco ), rin, cara );
  metal = cara * mix( 0.45 * disco * ( 1.0 - pinza ), 0.92, rayo ); arde = cara * disco * ( 1.0 - pinza ) * ( 1.0 - rayo ) * vRueda.z; }`;

const SOMBRA_V = 'varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }';
/** El carro como dos cajas redondas: lo que le tapan al sol (soft shadow por pasos) y, pegado al piso, lo que le tapan al cielo. */
const SOMBRA_F = `uniform vec3 sol; uniform float luz; varying vec2 vP;
float caja( vec3 p, vec3 b, float r ){ vec3 q = abs( p ) - b + r; return length( max( q, 0.0 ) ) + min( max( q.x, max( q.y, q.z ) ), 0.0 ) - r; }
float carro( vec3 p ){ return min( caja( p - vec3( 0.0, 0.58, -0.08 ), vec3( 0.91, 0.4, 2.32 ), 0.2 ), caja( p - vec3( 0.0, 1.1, -0.36 ), vec3( 0.64, 0.25, 1.15 ), 0.24 ) ); }
void main(){
  vec3 o = vec3( vP.x, 0.0, vP.y ); float ve = 1.0; float t = 0.04;
  if ( luz > 0.02 ) for ( int i = 0; i < 12; i ++ ){ float h = carro( o + sol * t ); ve = min( ve, 11.0 * h / t ); if ( ve < 0.01 || o.y + sol.y * t > 1.5 ) break; t += clamp( h, 0.06, 0.5 ); }
  vec2 q = abs( vP - vec2( 0.0, -0.06 ) ) - vec2( 0.62, 2.0 ); float d = length( max( q, 0.0 ) ) + min( max( q.x, q.y ), 0.0 ) - 0.26;
  float pega = 0.86 * ( 1.0 - smoothstep( -0.28, 0.34, d ) );
  gl_FragColor = vec4( 0.004, 0.005, 0.007, 1.0 - ( 1.0 - 0.76 * luz * ( 1.0 - clamp( ve, 0.0, 1.0 ) ) ) * ( 1.0 - pega ) );
}`;

/** La llama de un petardo: nace azul en la boca del escape, se pone naranja y se deshace en medio metro. */
const LLAMA = { largoM: 0.75, anchoM: 0.15, duraS: 0.055 } as const;
const LLAMA_V = 'attribute float cual; uniform vec2 arde; uniform float azar; varying vec2 vU; varying float vA; void main(){ vU = uv; vA = cual > 0.0 ? arde.x : arde.y; vec3 p = position; p.z = mix( %Z, p.z, 0.35 + 0.65 * vA ); p.y += uv.x * uv.x * 0.06 * sin( azar * 9.0 + cual ); gl_Position = projectionMatrix * modelViewMatrix * vec4( p, 1.0 ); }'.replace('%Z', ESCAPES[0]![2].toFixed(3));
const LLAMA_F = `uniform float azar; varying vec2 vU; varying float vA;
void main(){
  float l = vU.x; float a = abs( vU.y * 2.0 - 1.0 );
  float borde = 0.28 + 0.55 * sin( min( 1.0, l * 1.7 ) * 2.6 ) * ( 0.8 + 0.2 * sin( l * 23.0 - azar * 40.0 ) );
  float f = ( 1.0 - smoothstep( 0.25 * borde, borde, a ) ) * ( 1.0 - smoothstep( 0.45, 1.0, l ) );
  vec3 c = mix( vec3( 0.35, 0.55, 1.6 ), mix( vec3( 3.2, 1.5, 0.45 ), vec3( 1.5, 0.28, 0.04 ), smoothstep( 0.3, 0.9, l ) ), smoothstep( 0.04, 0.3, l ) );
  gl_FragColor = vec4( c * f * f * vA * 5.0, 1.0 );
}`;
function geoLlamas(): THREE.BufferGeometry {
  const l = ESCAPES.flatMap(([x, y, z]) =>
    [0, Math.PI / 2].map((giro) => {
      const g = new THREE.PlaneGeometry(1, LLAMA.anchoM).translate(0.5, 0, 0).scale(LLAMA.largoM, 1, 1).rotateX(giro).rotateY(Math.PI / 2).translate(x, y, z);
      g.setAttribute('cual', new THREE.Float32BufferAttribute(new Array(4).fill(x), 1));
      return g;
    }),
  );
  const g = mergeGeometries(l);
  for (const q of l) q.dispose();
  return g;
}

export interface CuadroAfuera {
  /** El marco del carro, y el del piso debajo de él: sin lo que se ladea ni lo que se hunde. */
  marco: THREE.Matrix4;
  piso: THREE.Matrix4;
  /** Lo que sube el asfalto bajo cada rueda, en metros: adelante izquierda y derecha, atrás izquierda y derecha. */
  bache: readonly number[];
  dobla: number;
  /** Lo rápido que ruedan las de adelante y las de atrás, en m/s. */
  rueda: readonly [number, number];
  frenaMs: number;
  freno: number;
  /** Cuánto sol le llega, y cuánto cielo: de 0 a 1. */
  luz: number;
  cielo: number;
}

export class Afuera {
  private readonly cuerpo: THREE.Group;
  private readonly ruedas: THREE.InstancedMesh;
  private readonly dato: THREE.InstancedBufferAttribute;
  private readonly sombra: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly llamas: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly M: MaterialesCarro;
  private readonly refleja: { m: THREE.MeshStandardMaterial; cuanto: number }[] = [];
  private readonly giro = [0, 0];
  private calor = 0;

  constructor(private readonly mundo: Mundo, pintura: THREE.ColorRepresentation) {
    const std = (cuanto: number, o: THREE.MeshPhysicalMaterialParameters, fino = false) => {
      const m = fino ? new THREE.MeshPhysicalMaterial(o) : new THREE.MeshStandardMaterial(o);
      // Con su propio cielo, no el de toda la escena: en el túnel se apaga sin apagar lo demás.
      m.envMap = mundo.entorno;
      m.envMapRotation.y = GIRA_CIELO;
      this.refleja.push({ m, cuanto });
      return m;
    };
    this.M = {
      pintura: std(1, { color: new THREE.Color(pintura).multiplyScalar(0.5), metalness: 0.72, roughness: 0.36, clearcoat: 1, clearcoatRoughness: 0.04 }, true),
      vidrio: std(1, { color: '#050607', metalness: 0, roughness: 0.04 }),
      negro: std(0.5, { color: '#0b0b0d', roughness: 0.62, side: THREE.DoubleSide }),
      carbono: std(0.8, { color: '#0e0f11', roughness: 0.3, side: THREE.DoubleSide }),
      metal: std(1, { color: '#b9bec2', metalness: 1, roughness: 0.24, side: THREE.DoubleSide }),
      rojo: std(0.4, { color: '#2a0202', roughness: 0.3, emissive: '#ff0602', emissiveIntensity: 1 }),
      faro: std(0.4, { color: '#f2f5ff', roughness: 0.3, emissive: '#dfe9ff', emissiveIntensity: 2.2 }),
    };
    for (const m of Object.values(this.M)) nitido(m as THREE.Material);
    this.cuerpo = armarCarroceria(this.M);
    this.cuerpo.matrixAutoUpdate = false;
    this.cuerpo.traverse((o) => {
      // La sombra del mundo se dibuja cada tantos metros: el carro, que se mueve, pone la suya aparte.
      o.castShadow = false;
    });
    const llanta = std(0.7, { color: '#fff', roughness: 0.85 });
    nitido(llanta, (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${RUEDA_V}`).replace('#include <begin_vertex>', '#include <begin_vertex>\nvRueda = rueda; vL = position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${RUEDA_F}`).replace('#include <color_fragment>', RUEDA_COLOR)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix( roughness, 0.3, metal );').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metal;')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vec3( 1.0, 0.13, 0.015 ) * arde;');
    });
    this.ruedas = new THREE.InstancedMesh(geoRueda(), llanta, 4);
    this.ruedas.receiveShadow = true;
    this.ruedas.frustumCulled = false;
    this.ruedas.matrixAutoUpdate = false;
    this.dato = new THREE.InstancedBufferAttribute(new Float32Array(16), 4);
    this.ruedas.geometry.setAttribute('rueda', this.dato);
    const [ancho, largo] = [6.4, 8.8];
    this.sombra = new THREE.Mesh(
      new THREE.PlaneGeometry(ancho, largo).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({ uniforms: { sol: { value: new THREE.Vector3(0, 1, 0) }, luz: { value: 1 } }, vertexShader: SOMBRA_V, fragmentShader: SOMBRA_F, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 }),
    );
    this.sombra.matrixAutoUpdate = false;
    this.sombra.renderOrder = 2;
    this.sombra.frustumCulled = false;
    this.llamas = new THREE.Mesh(
      geoLlamas(),
      // Suma luz y no toca el alfa: lo que va con la cámara sigue marcado.
      new THREE.ShaderMaterial({ uniforms: { arde: { value: new THREE.Vector2() }, azar: { value: 0 } }, vertexShader: LLAMA_V, fragmentShader: LLAMA_F, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }),
    );
    this.llamas.renderOrder = 6;
    this.llamas.frustumCulled = false;
    this.cuerpo.add(this.llamas);
    this.ver(false);
    mundo.escena.add(this.cuerpo, this.ruedas, this.sombra);
  }

  /** Un petardo en el escape: `cuanto`, de 0 a 1, es lo que sale ardiendo. Los chicos se turnan de lado; los grandes salen por los dos. */
  llamarada(cuanto: number): void {
    const a = this.arde;
    this.turno = !this.turno;
    if (cuanto > 0.6 || this.turno) a.x = Math.max(a.x, cuanto);
    if (cuanto > 0.6 || !this.turno) a.y = Math.max(a.y, cuanto);
  }
  private turno = false;
  /** Lo que arde cada lado, de 0 a 1. */
  private readonly arde = new THREE.Vector2();

  ver(si: boolean): void {
    this.cuerpo.visible = this.ruedas.visible = this.sombra.visible = si;
  }

  cuadro(dt: number, e: CuadroAfuera): void {
    const { M, dato, ruedas, sombra } = this;
    this.cuerpo.matrix.copy(e.marco);
    this.cuerpo.matrixWorldNeedsUpdate = true;
    ruedas.matrix.copy(e.piso);
    ruedas.matrixWorldNeedsUpdate = true;
    sombra.matrix.copy(e.piso).multiply(Q.makeTranslation(0, 0.025, 0));
    sombra.matrixWorldNeedsUpdate = true;
    sombra.material.uniforms.sol!.value.copy(HACIA_EL_SOL).applyMatrix4(Q.extractRotation(e.piso).transpose());
    sombra.material.uniforms.luz!.value = e.luz;
    // El disco se pone rojo al frenar fuerte y rápido, y tarda en enfriarse.
    const pide = Math.min(1, e.freno * (Math.abs(e.frenaMs) / 45) ** 1.5 * 1.6);
    this.calor += (pide - this.calor) * Math.min(1, dt / (pide > this.calor ? 1.4 : 5));
    for (let i = 0; i < 4; i++) {
      const eje = i >> 1;
      const s = i % 2 ? -1 : 1;
      const radS = e.rueda[eje]! / RUEDAS.r;
      if (!(i % 2)) this.giro[eje] = (this.giro[eje]! + radS * dt) % (2 * Math.PI);
      Q.makeRotationY((eje ? 0 : e.dobla) + (s < 0 ? Math.PI : 0)).setPosition(s * RUEDAS.x[eje]!, RUEDAS.r + (e.bache[i] ?? 0), RUEDAS.z[eje]!);
      ruedas.setMatrixAt(i, Q);
      dato.setXYZW(i, this.giro[eje]!, Math.abs(radS) * OBTURADOR_S, (eje ? 0.5 : 1) * 2.4 * this.calor ** 1.6, s);
    }
    // Se enseña entera al menos un cuadro, aunque la máquina vaya lenta; después se apaga.
    const fuego = this.llamas.material.uniforms;
    (fuego.arde!.value as THREE.Vector2).copy(this.arde);
    this.llamas.visible = this.arde.x + this.arde.y > 0.03;
    this.arde.multiplyScalar(Math.exp(-dt / LLAMA.duraS));
    fuego.azar!.value = (fuego.azar!.value + dt * 7.3) % 50;
    ruedas.instanceMatrix.needsUpdate = dato.needsUpdate = true;
    (M.rojo as THREE.MeshStandardMaterial).emissiveIntensity = e.freno > 0.04 ? 1.7 : 0.3;
    for (const { m, cuanto } of this.refleja) m.envMapIntensity = cuanto * e.cielo;
  }

  soltar(): void {
    for (const o of [this.cuerpo, this.ruedas, this.sombra]) {
      o.removeFromParent();
      soltarGrupo(o);
    }
    this.ruedas.dispose();
  }
}
const Q = new THREE.Matrix4();
