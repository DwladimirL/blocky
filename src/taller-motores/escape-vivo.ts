// Taller de motores (F21) · lo que se ve del escape: el metal que cambia de color con el calor, el humo y las llamas. Los colores salen de la temperatura, no de la interfaz:
// los del óxido del acero (paja, morado, azul) y los del metal al rojo (incandescencia).
import * as THREE from 'three';
import type { Humo } from './emisiones';
import type { Tubo } from './calor';

const NODOS_MAX = 16;

// Color del óxido según lo más caliente que estuvo el tubo, y del metal encendido según lo caliente que está. En luz lineal.
const COLOR_CALOR = /* glsl */ `
vec3 oxido(float t, vec3 base) {
  vec3 c = base;
  c = mix(c, vec3(.62, .44, .13), smoothstep(170., 235., t) * .8);
  c = mix(c, vec3(.30, .11, .09), smoothstep(240., 275., t) * .85);
  c = mix(c, vec3(.12, .06, .22), smoothstep(275., 305., t) * .85);
  c = mix(c, vec3(.05, .12, .33), smoothstep(305., 345., t) * .85);
  c = mix(c, vec3(.19, .33, .44), smoothstep(355., 430., t) * .85);
  return mix(c, vec3(.17, .13, .11), smoothstep(450., 640., t) * .9);
}
vec3 encendido(float t) {
  float a = clamp((t - 510.) / 520., 0., 1.);
  vec3 c = mix(vec3(.45, .008, 0.), vec3(1., .055, .004), smoothstep(0., .38, a));
  c = mix(c, vec3(1., .26, .02), smoothstep(.32, .68, a));
  c = mix(c, vec3(1., .66, .24), smoothstep(.66, 1., a));
  return c * (1.7 * a + .25 * smoothstep(0., .12, a));
}`;

/** Un material que lee la temperatura del tubo a lo largo. Todos comparten el mismo programa. */
export class MetalCaliente {
  readonly material: THREE.MeshStandardMaterial;
  private readonly uT = { value: new Float32Array(NODOS_MAX).fill(25) };
  private readonly uMax = { value: new Float32Array(NODOS_MAX).fill(25) };

  constructor(base: THREE.MeshStandardMaterial) {
    this.material = base;
    base.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uT: this.uT, uMax: this.uMax });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vLargo;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLargo = uv.x;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying float vLargo;\nuniform float uT[${NODOS_MAX}];\nuniform float uMax[${NODOS_MAX}];\n${COLOR_CALOR}`)
        .replace('#include <color_fragment>', `#include <color_fragment>\nfloat pT = clamp(vLargo, 0., 1.) * ${NODOS_MAX - 1}.;\nint iT = int(min(pT, ${NODOS_MAX - 2}.));\nfloat fT = pT - float(iT);\nfloat tT = mix(uT[iT], uT[iT + 1], fT);\n// Al rojo, manda su propia luz: refleja menos la de afuera y se ve hondo, no pintado.\ndiffuseColor.rgb = oxido(mix(uMax[iT], uMax[iT + 1], fT), diffuseColor.rgb) * (1. - .8 * smoothstep(530., 720., tT));`)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += encendido(tT);');
    };
    base.customProgramCacheKey = () => 'metal-caliente';
  }

  /** Todo el tubo. */
  poner(x: Tubo): void {
    const n = x.t.length - 1;
    for (let i = 0; i < NODOS_MAX; i++) {
      const p = (i / (NODOS_MAX - 1)) * n;
      const k = Math.min(n - 1, Math.floor(p));
      const f = p - k;
      this.uT.value[i] = x.t[k]! + (x.t[k + 1]! - x.t[k]!) * f;
      this.uMax.value[i] = x.max[k]! + (x.max[k + 1]! - x.max[k]!) * f;
    }
  }
  /** Lo que une dos tubos: empieza como la punta del primero y termina como la entrada del segundo. */
  ponerEntre(a: Tubo, b: Tubo): void {
    const f = a.t.length - 1;
    for (let i = 0; i < NODOS_MAX; i++) {
      const k = i / (NODOS_MAX - 1);
      this.uT.value[i] = a.t[f]! + (b.t[0]! - a.t[f]!) * k;
      this.uMax.value[i] = a.max[f]! + (b.max[0]! - a.max[f]!) * k;
    }
  }
  /** Una pieza que está toda igual, a la temperatura de un punto del tubo (0 a 1), más fría en `menos`. */
  ponerPunto(x: Tubo, donde: number, menos = 1): void {
    const k = Math.round(donde * (x.t.length - 1));
    this.uT.value.fill(25 + (x.t[k]! - 25) * menos);
    this.uMax.value.fill(25 + (x.max[k]! - 25) * menos);
  }
}

// — Humo —
const BOLAS = 220;

export class HumoEscape {
  readonly puntos: THREE.Points;
  private readonly mat: THREE.ShaderMaterial;
  private readonly pos = new Float32Array(BOLAS * 3);
  private readonly tinte = new Float32Array(BOLAS * 4);
  private readonly tam = new Float32Array(BOLAS);
  private readonly vel = new Float32Array(BOLAS * 3);
  private readonly edad = new Float32Array(BOLAS).fill(9);
  private readonly dura = new Float32Array(BOLAS).fill(1);
  private readonly fuerza = new Float32Array(BOLAS);
  private sigue = 0;
  private debe = 0;
  private vivas = 0;

  constructor() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('tinte', new THREE.BufferAttribute(this.tinte, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('tam', new THREE.BufferAttribute(this.tam, 1).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uAlto: { value: 800 } },
      vertexShader: `attribute vec4 tinte; attribute float tam; uniform float uAlto; varying vec4 vT; varying float vG;
void main() { vT = tinte; vG = position.x * 3.1 + position.z * 1.7; vec4 p = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * p; gl_PointSize = min(480., tam * uAlto * projectionMatrix[1][1] / max(.1, -p.z)); }`,
      fragmentShader: `varying vec4 vT; varying float vG;
void main() { vec2 q = gl_PointCoord * 2. - 1.; float r = length(q); float a = atan(q.y, q.x);
  float borde = 1. - .16 * sin(a * 3. + vG) - .1 * sin(a * 5. - vG * 2.);
  float d = smoothstep(borde, .05, r); gl_FragColor = vec4(vT.rgb * (.86 + .22 * -q.y), vT.a * d * d);
  #include <colorspace_fragment>
}`,
    });
    this.puntos = new THREE.Points(g, this.mat);
    this.puntos.frustumCulled = false;
    this.puntos.renderOrder = 5;
  }

  medir(altoPx: number): void {
    this.mat.uniforms.uAlto!.value = altoPx;
  }

  /** `bocas`: punta y hacia dónde sopla cada salida, en el mundo. `r`: radio del tubo. `pulso`: 0 a 1, el golpe de cada explosión, que a pocas vueltas se cuenta. */
  avanzar(dt: number, bocas: readonly { p: THREE.Vector3; v: THREE.Vector3 }[], h: Humo, r: number, pulso: number): void {
    const total = h.vapor + h.hollin + h.aceite;
    if (bocas.length && total > 0.012) this.debe += dt * (10 + 50 * Math.min(1, total)) * (0.3 + 1.4 * pulso);
    else this.debe = 0;
    while (this.debe >= 1) {
      this.debe -= 1;
      const b = bocas[this.sigue % bocas.length]!;
      this.echar(b, r, h.empuje, Math.min(1, total), [
        (h.vapor * 0.86 + h.hollin * 0.035 + h.aceite * 0.36) / total,
        (h.vapor * 0.88 + h.hollin * 0.033 + h.aceite * 0.42) / total,
        (h.vapor * 0.9 + h.hollin * 0.035 + h.aceite * 0.55) / total,
      ]);
    }
    this.vivas = 0;
    for (let i = 0; i < BOLAS; i++) {
      const e = (this.edad[i]! += dt);
      const u = e / this.dura[i]!;
      if (u >= 1) {
        this.tinte[i * 4 + 3] = 0;
        this.tam[i] = 0;
        continue;
      }
      this.vivas++;
      const freno = Math.exp(-dt * 2.6);
      const j = i * 3;
      this.vel[j] = this.vel[j]! * freno + Math.sin(e * 5 + i) * dt * 1.4;
      this.vel[j + 1] = this.vel[j + 1]! * freno + dt * 2.2;
      this.vel[j + 2] = this.vel[j + 2]! * freno + Math.cos(e * 4 + i * 1.7) * dt * 1.4;
      for (let k = 0; k < 3; k++) this.pos[j + k] = this.pos[j + k]! + this.vel[j + k]! * dt;
      this.tam[i] = r * (1.6 + 11 * Math.sqrt(u));
      this.tinte[i * 4 + 3] = this.fuerza[i]! * Math.min(1, u * 12) * (1 - u) ** 1.6;
    }
    this.puntos.visible = this.vivas > 0;
    if (!this.vivas) return;
    for (const n of ['position', 'tinte', 'tam']) (this.puntos.geometry.attributes[n] as THREE.BufferAttribute).needsUpdate = true;
  }

  /** Una bocanada suelta, como la que deja un petardo. */
  bocanada(b: { p: THREE.Vector3; v: THREE.Vector3 }, r: number, fuerza: number): void {
    for (let k = 0; k < 3; k++) this.echar(b, r, 0.5 + 0.4 * k, 0.16 * fuerza, [0.16, 0.16, 0.17]);
  }

  private echar(b: { p: THREE.Vector3; v: THREE.Vector3 }, r: number, empuje: number, cuanto: number, color: readonly [number, number, number]): void {
    const i = this.sigue;
    this.sigue = (this.sigue + 1) % BOLAS;
    const rapido = r * (7 + 48 * empuje) * (0.8 + 0.4 * Math.random());
    const j = i * 3;
    for (let k = 0; k < 3; k++) {
      this.pos[j + k] = b.p.getComponent(k) + (Math.random() - 0.5) * r * 0.8;
      this.vel[j + k] = b.v.getComponent(k) * rapido + (Math.random() - 0.5) * rapido * 0.16;
      this.tinte[i * 4 + k] = color[k]!;
    }
    this.edad[i] = 0;
    this.dura[i] = 0.9 + 1.1 * Math.random();
    this.fuerza[i] = Math.min(0.75, 0.08 + 0.62 * cuanto) * Math.min(1, cuanto * 12);
  }

  vaciar(): void {
    this.edad.fill(9);
    this.puntos.visible = false;
  }
}

// — Llamas —
const RUIDO = /* glsl */ `
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vr(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h21(i), h21(i + vec2(1., 0.)), f.x), mix(h21(i + vec2(0., 1.)), h21(i + vec2(1.)), f.x), f.y); }
float nube(vec2 p) { return vr(p) * .55 + vr(p * 2.1 + 7.) * .3 + vr(p * 4.3 + 3.) * .15; }`;

// El color sale de lo denso y caliente que está el gas: rojo hondo en el borde, naranja, amarillo y casi blanco en el corazón.
const FUEGO = /* glsl */ `
vec3 fuego(float t) {
  vec3 c = mix(vec3(.55, .02, .002), vec3(1., .16, .008), smoothstep(0., .3, t));
  c = mix(c, vec3(1., .45, .05), smoothstep(.25, .58, t));
  c = mix(c, vec3(1., .78, .34), smoothstep(.52, .85, t));
  return mix(c, vec3(1., .96, .82), smoothstep(.85, 1.25, t));
}`;

/** La lengua vista de lado: `x` a lo ancho (−1 a 1) y `y` a lo largo. Densidad de gas ardiendo en el camino del ojo, como si fuera redonda. */
const LENGUA = /* glsl */ `
float cuerpo(vec2 p, float t) {
  float n = nube(vec2(p.x * 1.5 + uSemilla, p.y * 2.3 - t * 9.));
  float m = nube(vec2(p.x * 3.4 - uSemilla + n * 1.3, p.y * 5.2 - t * 17. + n));
  // Más lejos de la boca, más se revuelve.
  float x = p.x + (n - .5) * 1.1 * p.y + (m - .5) * .62 * (p.y + .08);
  // Angosta al salir, se abre; una bola más gorda corre hacia la punta, y la punta se deshilacha.
  float w = .13 + .3 * smoothstep(0., .5, p.y) + .24 * exp(-pow((p.y - .25 - .55 * uEdad) / .2, 2.));
  w *= 1. - smoothstep(.45, .95, p.y + (n - .5) * .6);
  float q = x / max(w, .015);
  // Donde la punta ya es un hilo, se desvanece en vez de dibujar rayas.
  float g = max(0., 1. - q * q) * smoothstep(.01, .16, w);
  // Al apagarse se suelta del tubo: se vacía desde la boca.
  float suelta = smoothstep(.3, 1., uEdad);
  return g * sqrt(g) * (.12 + 2.6 * m * m) * smoothstep(suelta * 1.05 - .3, suelta * 1.05 + .02, p.y);
}`;

const VERTICE = 'varying vec2 vU; varying float vY; void main() { vU = uv; vY = (modelMatrix * vec4(position, 1.)).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }';
/** Suma su luz a lo de atrás y a la vez lo tapa un poco: lo que hace el fuego sobre un fondo claro. */
const SALE = /* glsl */ `
  #include <colorspace_fragment>
  gl_FragColor.rgb *= gl_FragColor.a * uLuz;
  gl_FragColor.a *= uTapa;`;

/** Una lengua de fuego en la punta de un escape. Nace de golpe, se estira, se suelta del tubo y se apaga. Cada punto promedia cinco instantes del cuadro (motion blur) y el borde se desvanece. */
export class Llama {
  readonly grupo = new THREE.Group();
  /** El resplandor que deja en el piso; va suelto en la escena. */
  readonly suelo: THREE.Mesh;
  private readonly u = { uT: { value: 0 }, uEdad: { value: 1 }, uFuerza: { value: 0 }, uSemilla: { value: 0 }, uBarre: { value: 0 }, uLado: { value: 1 }, uBrillo: { value: 0 }, uPiso: { value: 0.1 } };
  private readonly lengua: THREE.Mesh;
  private readonly boca: THREE.Mesh;
  private readonly halo: THREE.Mesh;
  private edad = 9;
  private fuerza = 0;
  private dura = 0.12;
  private sostenida = 0;
  private readonly m = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();

  constructor(private readonly r: number) {
    this.u.uPiso.value = r * 2.2;
    const mat = (fragmento: string, luz: number, tapa: number) =>
      new THREE.ShaderMaterial({
        transparent: true,
        premultipliedAlpha: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        forceSinglePass: true,
        uniforms: { ...this.u, uLuz: { value: luz }, uTapa: { value: tapa } },
        vertexShader: VERTICE,
        fragmentShader: `varying vec2 vU; varying float vY; uniform float uT, uEdad, uFuerza, uSemilla, uBarre, uLado, uBrillo, uPiso, uLuz, uTapa;\n${fragmento}`,
      });
    const lengua = mat(
      `${RUIDO}${FUEGO}${LENGUA}
void main() {
  vec2 p = vec2(vU.x * 2. - 1., vU.y);
  float d = 0.;
  for (int k = 0; k < 5; k++) { float a = float(k) * .25; d += cuerpo(vec2(p.x, p.y + a * uBarre), uT - a * .016); }
  // Cerca del piso se desvanece, para que no se vea cortada (soft particles).
  d *= .2 * uBrillo * uLado * smoothstep(0., uPiso, vY);
  float a = 1. - exp(-d * (2.6 + 1.8 * uFuerza));
  if (a < .004) discard;
  vec3 c = fuego(d * (1.45 - .75 * p.y) - .28 * uEdad);
  // Junto al tubo arde lo mejor mezclado: azul.
  c = mix(c, vec3(.13, .3, 1.), (1. - smoothstep(.02, .24, p.y)) * .8 * (1. - smoothstep(.55, 1., d)));
  gl_FragColor = vec4(c, a);${SALE}
}`,
      1.18,
      0.86,
    );
    // Mirándola de punta se ve redonda.
    const boca = mat(
      `${RUIDO}${FUEGO}
void main() {
  vec2 q = vU * 2. - 1.;
  float n = nube(q * 2.4 + vec2(uSemilla, -uT * 8.)), m = nube(q * 4.6 - vec2(uT * 5., uSemilla) + n);
  float g = max(0., 1. - length(q) * (1.25 + (n - .5) * .9));
  float d = g * sqrt(g) * (.5 + 1.3 * m) * uBrillo * (1. - .85 * uLado) * (1. - smoothstep(.55, 1., uEdad)) * smoothstep(0., uPiso, vY);
  float a = 1. - exp(-d * 3.4);
  if (a < .004) discard;
  gl_FragColor = vec4(fuego(d * 1.35 - .25 * uEdad), a);${SALE}
}`,
      1.18,
      0.86,
    );
    const luz = (tapa: number) => mat(`void main() { float r = length(vU * 2. - 1.); float a = max(0., 1. - r); a = a * a * a * .62 * uBrillo * uFuerza; if (a < .002) discard; gl_FragColor = vec4(1., .34, .07, a);${SALE}\n}`, 1, tapa);
    // La lengua va hacia −Z, que es hacia donde sopla; `cuadro` la gira sobre su eje para que mire a la cámara.
    this.lengua = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 1, 1).translate(0, 0.5, 0).rotateX(-Math.PI / 2), lengua);
    this.boca = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), boca);
    this.halo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), luz(0.5));
    this.suelo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), luz(0.55));
    // El resplandor pasa en el lente, no en el aire: no lo corta ni el piso ni el motor (bloom).
    (this.halo.material as THREE.ShaderMaterial).depthTest = false;
    this.halo.renderOrder = 5.5;
    this.lengua.renderOrder = this.boca.renderOrder = 6;
    this.grupo.add(this.halo, this.lengua, this.boca);
    for (const o of [this.lengua, this.boca, this.halo, this.suelo]) o.scale.setScalar(0.01);
    this.grupo.visible = this.suelo.visible = false;
  }

  soltar(fuerza: number): void {
    if (this.edad < this.dura * 0.35 && fuerza < this.fuerza) return;
    this.fuerza = fuerza;
    this.edad = 0;
    this.dura = 0.11 + 0.17 * fuerza + 0.05 * Math.random();
    this.u.uSemilla.value = Math.random() * 40;
  }
  /** Fuego seguido, de 0 a 1: el óxido nitroso a fondo. */
  sostener(cuanto: number): void {
    this.sostenida = cuanto;
  }

  cuadro(dt: number, camara: THREE.Camera, se: boolean): void {
    this.edad += dt;
    const { u } = this;
    u.uT.value = (u.uT.value + dt) % 100;
    const u1 = this.edad / this.dura;
    const viva = u1 < 1;
    this.grupo.visible = this.suelo.visible = se && (viva || this.sostenida > 0.05);
    if (!this.grupo.visible) return;
    const f = viva ? Math.max(this.fuerza, this.sostenida * 0.6) : this.sostenida * (0.55 + 0.2 * Math.random());
    const seguida = this.sostenida > 0.05;
    u.uFuerza.value = f;
    u.uEdad.value = seguida ? 0.25 : u1;
    // Prende en unos 20 ms, sigue estirándose y se apaga sin escalón.
    const nace = viva && !seguida ? Math.min(1, (this.edad + 0.006) / 0.022) : 1;
    u.uBrillo.value = nace * (seguida ? 0.8 + 0.2 * Math.random() : 1.12 * (1 - u1) ** 0.5);
    const largo = this.r * (7 + 22 * f) * (viva ? nace * (0.72 + 0.42 * u1) : 1);
    // Lo que avanza el gas en este cuadro, en partes de la lengua.
    u.uBarre.value = Math.min(0.16, 0.05 + dt * 4);
    this.lengua.scale.set(this.r * (6.5 + 8 * f), 1, largo);
    this.boca.scale.setScalar(this.r * (4 + 4.5 * f));
    this.boca.position.z = -largo * 0.22;
    this.halo.position.z = -largo * 0.4;
    this.halo.scale.setScalar(largo * 1.5 + this.r * 8);
    // De lado se ve la lengua; de punta, la bola.
    this.grupo.updateWorldMatrix(true, false);
    this.m.setFromMatrixPosition(camara.matrixWorld);
    this.grupo.worldToLocal(this.m);
    this.lengua.rotation.z = Math.atan2(this.m.y, this.m.x) - Math.PI / 2;
    this.m.z += largo * 0.35;
    u.uLado.value = THREE.MathUtils.smoothstep(Math.hypot(this.m.x, this.m.y) / this.m.length(), 0.12, 0.62);
    this.grupo.getWorldQuaternion(this.q).invert().multiply(camara.quaternion);
    this.boca.quaternion.copy(this.q);
    this.halo.quaternion.copy(this.q);
    this.m.set(0, 0, -largo * 0.4);
    this.grupo.localToWorld(this.m);
    this.suelo.position.set(this.m.x, 0.03, this.m.z);
    this.suelo.scale.set(this.r * 12 + largo * 0.7, 1, this.r * 10 + largo * 1.6);
  }
}
