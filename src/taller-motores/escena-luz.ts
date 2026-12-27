// Taller de motores (F21) · la luz del banco: un estudio de fotos que se refleja en el metal, el sol con su sombra y la sombra de contacto del piso.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { HorizontalBlurShader } from 'three/examples/jsm/shaders/HorizontalBlurShader.js';
import { VerticalBlurShader } from 'three/examples/jsm/shaders/VerticalBlurShader.js';

/** Los acabados. El color lo pone cada pieza; esto dice cuánto refleja y qué tan pulida está. */
export const ACERO = { metalness: 0.92, roughness: 0.26 } as const;
export const HIERRO = { metalness: 0.65, roughness: 0.42 } as const;
export const ALUMINIO = { metalness: 0.7, roughness: 0.36 } as const;
export const TUBO = { metalness: 0.9, roughness: 0.28, side: THREE.DoubleSide } as const;

/** El cuarto que se refleja: paredes grises y pantallas de luz blanca, como las que usan para fotografiar carros. Se dibuja una vez y se guarda ya borroso para cada pulido. */
function estudio(r: THREE.WebGLRenderer): THREE.Texture {
  const cuarto = new THREE.Scene();
  const pon = (g: THREE.BufferGeometry, luz: number, x: number, y: number, z: number, lado: THREE.Side = THREE.DoubleSide) => {
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: lado }));
    m.material.color.setScalar(luz);
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    cuarto.add(m);
  };
  pon(new THREE.SphereGeometry(20, 24, 12), 0.6, 0, 0, 0, THREE.BackSide);
  // El piso, más oscuro: abajo el metal se ve oscuro y arriba claro, y así se lee su forma.
  pon(new THREE.CircleGeometry(19, 24), 0.16, 0, -6, 0);
  pon(new THREE.PlaneGeometry(7, 15), 11, 3, 14, 2);
  pon(new THREE.PlaneGeometry(3, 13), 10, 15, 5, 5);
  pon(new THREE.PlaneGeometry(2.2, 12), 9, -14, 4, 8);
  pon(new THREE.PlaneGeometry(12, 2), 7, 0, 6, -15);
  const p = new THREE.PMREMGenerator(r);
  const t = p.fromScene(cuarto, 0.02).texture;
  p.dispose();
  for (const o of cuarto.children as THREE.Mesh<THREE.BufferGeometry, THREE.Material>[]) [o.geometry, o.material].forEach((x) => x.dispose());
  return t;
}

/** Lado de la sombra de contacto, en puntos. Va muy borrosa: con más no se ve mejor. */
const LADO = 256;

export class LuzDeTaller {
  private readonly sol = new THREE.DirectionalLight(0xffffff, 1.55);
  private readonly haciaElSol = new THREE.Vector3(14, 22, 16).normalize();
  // — La sombra de contacto: el motor visto desde el piso, más oscuro cuanto más cerca, y borroso —
  private readonly ojo = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly pasos = [0, 1].map(() => new THREE.WebGLRenderTarget(LADO, LADO, { generateMipmaps: false }));
  private readonly fondo = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide, depthTest: false, depthWrite: false });
  private readonly borra = [HorizontalBlurShader, VerticalBlurShader].map((s) => new THREE.ShaderMaterial({ ...s, uniforms: THREE.UniformsUtils.clone(s.uniforms) as Record<string, THREE.IUniform>, depthTest: false }));
  private readonly lienzo = new FullScreenQuad();
  readonly mancha: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;

  constructor(private readonly r: THREE.WebGLRenderer, private readonly escena: THREE.Scene) {
    r.shadowMap.enabled = true;
    // Lo muy brillante se apaga sin cambiar el color de lo demás.
    r.toneMapping = THREE.NeutralToneMapping;
    escena.environment = estudio(r);
    escena.environmentIntensity = 0.85;
    escena.add(new THREE.HemisphereLight(0xffffff, 0x77808a, 0.15));
    const { sol } = this;
    sol.castShadow = true;
    sol.shadow.mapSize.set(1024, 1024);
    sol.shadow.radius = 2.5;
    escena.add(sol, sol.target);
    // Cerca es negro y lejos transparente.
    this.fondo.onBeforeCompile = (s) => {
      s.fragmentShader = s.fragmentShader.replace('gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );', 'gl_FragColor = vec4( vec3( 0.0 ), pow( 1.0 - fragCoordZ, 2.0 ) );');
    };
    this.mancha = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ map: this.pasos[0]!.texture, side: THREE.BackSide, transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false }));
    this.mancha.renderOrder = -1;
    this.mancha.name = 'piso';
    escena.add(this.mancha);
  }

  /** Ajusta el sol y la mancha del piso a lo que hay que ver. `caja`: dónde está; `quienes`: lo que hace sombra. */
  ajustar(caja: THREE.Box3, quienes: readonly THREE.Object3D[]): void {
    const centro = caja.getCenter(new THREE.Vector3());
    const tam = caja.getSize(new THREE.Vector3());
    // La sombra del sol aprovecha todos sus puntos en este motor: los chicos no salen con escalones.
    const R = tam.length() * 0.56;
    const { sol } = this;
    sol.target.position.copy(centro);
    sol.position.copy(centro).addScaledVector(this.haciaElSol, R * 2.4);
    Object.assign(sol.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: R * 0.2, far: R * 5.5 });
    sol.shadow.camera.updateProjectionMatrix();
    sol.shadow.normalBias = R * 0.004;
    sol.shadow.bias = -0.0004;
    this.contacto(centro, tam, quienes);
  }

  private contacto(centro: THREE.Vector3, tam: THREE.Vector3, quienes: readonly THREE.Object3D[]): void {
    const { r, ojo, escena, pasos, borra, lienzo, mancha } = this;
    const [x, z] = [tam.x * 1.5 + 0.6, tam.z * 1.35 + 0.6];
    Object.assign(ojo, { left: -x / 2, right: x / 2, top: z / 2, bottom: -z / 2, near: 0, far: Math.max(0.5, tam.y * 0.7) });
    ojo.position.set(centro.x, 0, centro.z);
    // Desde el piso hacia arriba.
    ojo.up.set(0, 0, 1);
    ojo.lookAt(centro.x, 1, centro.z);
    ojo.updateProjectionMatrix();
    mancha.position.set(centro.x, 0.004, centro.z);
    mancha.scale.set(x, 1, z);
    const ven = new Set(quienes);
    const eran = escena.children.map((o) => [o, o.visible] as const);
    for (const [o] of eran) o.visible = ven.has(o) && o.visible;
    const antes = { destino: r.getRenderTarget(), alfa: r.getClearAlpha(), entorno: escena.environment };
    escena.overrideMaterial = this.fondo;
    r.shadowMap.needsUpdate = false;
    r.setClearAlpha(0);
    r.setRenderTarget(pasos[0]!);
    r.clear();
    r.render(escena, ojo);
    escena.overrideMaterial = null;
    for (const [o, si] of eran) o.visible = si;
    // Dos vueltas: una ancha y otra más fina que quita las rayas de la primera.
    for (const fuerza of [2.6, 1.1])
      borra.forEach((m, i) => {
        m.uniforms.tDiffuse!.value = pasos[i]!.texture;
        m.uniforms[i ? 'v' : 'h']!.value = fuerza / LADO;
        lienzo.material = m;
        r.setRenderTarget(pasos[1 - i]!);
        lienzo.render(r);
      });
    r.setRenderTarget(antes.destino);
    r.setClearAlpha(antes.alfa);
  }

  /** Lo macizo también recibe la sombra de lo demás. */
  recibir(...grupos: THREE.Object3D[]): void {
    for (const g of grupos)
      g.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh && (m.material as THREE.MeshStandardMaterial).isMeshStandardMaterial) m.receiveShadow = true;
      });
  }
}
