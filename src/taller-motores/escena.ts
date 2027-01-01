// Taller de motores (F21) · el motor en 3D: pistones, bielas, cigüeñal, levas, válvulas, turbos y escape, hechos con las medidas elegidas. Giran a la
// velocidad de verdad, con los mismos grados que se oyen; cuando dan más de un cuarto de vuelta por cuadro dejan estela (motion blur), como los vería el ojo. 1 unidad = 100 mm.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { ArmadoMotor, ESTELA, afueraTri } from './armado';
import { enH } from './trazo';
import { HIERRO } from './metales';
import { LuzDeTaller } from './escena-luz';
import { esOpuesto, llevaCompresor, type ConfigMotor } from './modelo';
import { cicloGrados, cojeraDe, llenaCiclo, type CilindroEncendido } from './encendido';
import type { EntradaCalor } from './calor';
import type { Humo } from './emisiones';
import { Numeros } from './numeros';
import { HumoEscape } from './escape-vivo';
import { juntar } from './escape-forma';
import { poseRotor } from './escena-rotor';
import { TrenEnEscena, type CuadroTren } from './escena-tren';
import type { Meneo } from './vibracion';

const RAD = Math.PI / 180;

export interface CuadroEscena {
  rpm: number;
  /** Los grados del cigüeñal, los mismos del sonido. */
  grados: number;
  temblor: number;
  meneo: Meneo;
  /** «Menos movimiento» del sistema: estela pareja, sin destellos. */
  calma: boolean;
  gas: number;
  chispa: boolean;
  /** ¿Descansa la mitad de los cilindros? */
  descanso: boolean;
  /** Presión del turbo, en bar, y cuánto agarra el embrague del compresor, de 0 a 1. */
  turbo: number;
  compresor: number;
  roto: boolean;
  calor: EntradaCalor;
  humo: Humo;
  /** Óxido nitroso saliendo encendido, de 0 a 1. */
  fuego: number;
  /** Fuerza del motor eléctrico, de −1 (recarga) a 1 (empuja), y lo que queda en la batería, de 0 a 1. */
  electrico: number;
  bateria: number;
  tren: Pick<CuadroTren, 'rpmEntra' | 'rpmSale' | 'marcha' | 'roto' | 'latigo'>;
}

export interface Prestamo {
  readonly renderer: THREE.WebGLRenderer;
  /** El motor con sus tubos, sobre sus soportes: 1 unidad son 100 mm. */
  readonly motor: THREE.Group;
  /** Quien lo usa dice si se ve: si no, solo sigue corriendo el calor. */
  seVe: boolean;
  /** Lo que ocupa el motor, sin las colas del escape. */
  caja(): THREE.Box3;
}

/** Una bola de bordes suaves para el humo. */
function bolaDeHumo(): THREE.DataTexture {
  const n = 32;
  const d = new Uint8Array(n * n * 4).fill(255);
  for (let i = 0; i < n * n; i++) {
    const r = Math.hypot((i % n) - n / 2 + 0.5, Math.floor(i / n) - n / 2 + 0.5) / (n / 2);
    d[i * 4 + 3] = 255 * Math.max(0, 1 - r) ** 0.8;
  }
  const t = new THREE.DataTexture(d, n, n);
  t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

export class EscenaMotor extends ArmadoMotor {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly escena = new THREE.Scene();
  private readonly camara = new THREE.PerspectiveCamera(36, 1, 0.1, 200);
  private readonly orbita: OrbitControls;
  private readonly luz: LuzDeTaller;
  /** Lo que se sacude: gira alrededor del cigüeñal sobre sus soportes de goma. */
  private readonly soporte = new THREE.Group();
  private readonly tren = new TrenEnEscena();
  private conTren = false;
  private sitioLlama = false;
  private gomas: { o: THREE.Mesh; x: number; alto: number }[] = [];
  private readonly humoEscape = new HumoEscape();
  private readonly numeros = new Numeros();
  private conNumeros = false;
  private tocaLado = 0;
  private cuadroN = 0;
  private lentos = 0;
  private humo: THREE.Points;
  private humoEdad = 9;
  /** Grados del dibujo sin el salto de la estela. */
  private lenta = 0;
  private tam = 0;
  /** La parte de la vista que los botones no tapan. */
  private libre = 1;
  /** Cámara lenta: el dibujo gira como mucho a algo más de una vuelta por segundo. */
  lento = false;
  /** Por cuánto se está frenando el dibujo ahora mismo (1 = velocidad real). */
  factor = 1;

  constructor(lienzo: HTMLCanvasElement) {
    super();
    this.renderer = new THREE.WebGLRenderer({ canvas: lienzo, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.luz = new LuzDeTaller(this.renderer, this.escena);
    const piso = new THREE.Mesh(new THREE.CircleGeometry(60, 48), new THREE.ShadowMaterial({ opacity: 0.18 }));
    piso.rotation.x = -Math.PI / 2;
    piso.name = 'piso';
    piso.receiveShadow = true;
    this.soporte.add(this.motor, this.numeros.grupo);
    this.escena.add(piso, this.patas, this.soporte, this.humoEscape.puntos);
    // Las sombras van un cuadro sí y uno no: cuestan casi como dibujar el motor otra vez.
    this.renderer.shadowMap.autoUpdate = false;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(120 * 3), 3));
    this.humo = new THREE.Points(g, new THREE.PointsMaterial({ color: 0x5a626b, map: bolaDeHumo(), size: 1.6, transparent: true, opacity: 0, depthWrite: false }));
    this.humo.frustumCulled = false;
    this.escena.add(this.humo);
    this.orbita = new OrbitControls(this.camara, lienzo);
    this.orbita.enableDamping = true;
    this.orbita.enablePan = false;
    this.orbita.maxPolarAngle = Math.PI * 0.52;
  }

  /** `barra`: lo que tapan arriba los botones, en puntos. El motor se centra en lo que queda libre. */
  medir(ancho: number, alto: number, barra = 0): void {
    if (ancho < 2 || alto < 2 || this.prestada) return;
    this.libre = 1 - Math.min(0.4, barra / alto);
    this.humoEscape.medir(alto * this.renderer.getPixelRatio() * 0.5);
    this.renderer.setSize(ancho, alto, false);
    this.camara.setViewOffset(1, 1, 0, (this.libre - 1) / 2, 1, 1);
    this.camara.aspect = ancho / alto;
    this.camara.updateProjectionMatrix();
    if (this.tam) this.encuadrar(false);
  }

  /** Los números de los cilindros, sobre el motor. */
  verNumeros(si: boolean): void {
    this.conNumeros = si;
  }

  /** `nuevo`: es otro motor, con el escape frío y sin colores del calor. */
  construir(c: ConfigMotor, nuevo = false): void {
    // Prestado, se arma en su banco y se devuelve a donde estaba: aquí se mide contra el piso.
    const casa = this.prestada && this.soporte.parent;
    if (casa) this.escena.add(this.soporte);
    const antes = this.c;
    this.tren.grupo.position.set(0, 0, 0);
    this.motor.position.set(0, 0, 0);
    this.motor.rotation.z = this.numeros.grupo.rotation.z = 0;
    this.soporte.position.set(0, 0, 0);
    this.soporte.rotation.set(0, 0, 0);
    this.soporte.updateMatrixWorld(true);
    this.humoEdad = 9;
    this.gomas = [];
    const { es, rotor, d, r, h, arriba, altoP, radioPin, paso, largo, z, enEje, baja, esRadial, esX, dosT, opuesto, tri, entera, suelto, sitio, electrico, zElectrico, giros, zTren } = this.armar(c, nuevo);
    const caja = new THREE.Box3().setFromObject(this.motor);
    // Sobre un banco: el cárter queda en alto aunque el escape no lo levante.
    const bajoCarter = rotor ? -arriba * 0.8 : sitio ? -sitio.punta - d * 0.3 : esRadial ? -arriba : -baja - (r + radioPin) * (tri ? 1.28 : 1.15);
    this.motor.position.y = Math.max(-caja.min.y + d * 0.06, d * 0.5 - bajoCarter);
    const centro = caja.getCenter(new THREE.Vector3());
    this.motor.position.z = -centro.z;
    // La que gira se centra en su eje.
    this.motor.position.x = entera ? 0 : -centro.x;
    if (suelto) for (const b of this.bocas) b.p.add(this.motor.position);
    // Los números van aparte, con el motor pero fuera de él: no cuentan para encuadrarlo.
    const altoN = rotor ? arriba + d * 0.45 : opuesto ? h + r + radioPin + d * 0.7 : arriba + altoP * 0.5 + d * (dosT ? 1.25 : enH(c) && c.toma === 'trompetas' ? 1.9 : 1.35);
    this.numeros.grupo.position.copy(this.motor.position);
    this.numeros.armar(es.map((e) => ({ numero: e.numero, p: tri ? afueraTri(e).multiplyScalar(h / Math.sqrt(3) + d * 1.05).setZ(z(e)) : new THREE.Vector3(altoN * Math.sin(e.inclinacion * RAD), altoN * Math.cos(e.inclinacion * RAD) + (enH(c) ? enEje(e.eje).y : 0), z(e)) })), Math.min(d * 0.95, paso * 0.92));
    const tam = caja.getSize(new THREE.Vector3());
    const mide = Math.hypot(tam.x, tam.y, tam.z) / 2;
    const cambio = !antes || Math.abs(mide / this.tam - 1) > 0.12 || antes.disposicion !== c.disposicion || antes.giraEntera !== c.giraEntera || antes.nitrosoHp > 0 !== c.nitrosoHp > 0 || antes.electricoKw > 0 !== c.electricoKw > 0;
    this.tam = mide;
    if (sitio) this.ponerPoste(this.giratoria.agarrar(c, sitio, giros[0]!.g, radioPin, (t, x) => this.mat(t, x)), d, radioPin);
    else this.ponerPatas(esRadial, bajoCarter, rotor ? rotor.R * 0.68 : esX ? 0 : (r + radioPin) * 0.95, largo * 0.38, d, paso);
    this.tren.construir(c, zTren, (t, x) => this.mat(t, x));
    // La caja sigue el eje del motor. Las ruedas llegan más abajo que el banco: el piso baja con ellas.
    this.tren.grupo.position.copy(this.motor.position);
    this.escena.add(this.tren.grupo);
    this.ponerBotella(c, tam.x / 2, tam.z / 2);
    if (electrico) this.electrico.ponerBateria(c, tam.x / 2, tam.z / 2, new THREE.Vector3(electrico.radio * 0.96, -0.1, zElectrico).add(this.motor.position), this.patas, (t, x) => this.mat(t, x));
    this.verTren(this.conTren, cambio, !antes);
    this.posar();
    this.humoEscape.vaciar();
    // Todo compilado antes de que haga falta, también lo que aún no se ve: la primera llama ya no traba el dibujo.
    this.renderer.compile(this.escena, this.camara);
    this.ensayar();
    this.renderer.shadowMap.needsUpdate = true;
    for (const x of this.viejos) x.dispose();
    this.viejos = [];
    this.lentos = -120;
    casa?.add(this.soporte);
  }

  /** Con qué se dibuja, para el que mide los cortes. */
  equipo(): string {
    const gl = this.renderer.getContext();
    const x = gl.getExtension('WEBGL_debug_renderer_info');
    const l = this.renderer.domElement;
    return `${l.width} × ${l.height} puntos · ${x ? String(gl.getParameter(x.UNMASKED_RENDERER_WEBGL)) : 'tarjeta sin decir'}`;
  }

  private ensayados = '';
  /**
   * Compilar no basta: muchas tarjetas de video terminan de armar cada material la primera vez que lo dibujan. Aquí se dibuja todo una vez, también lo escondido, en una esquina de
   * 2 × 2 puntos que el cuadro de verdad tapa enseguida. Así la primera llama, el primer humo y la primera estela no traban nada.
   */
  private ensayar(): void {
    const { renderer: r, escena } = this;
    const lista = (r.info.programs ?? []).map((p) => (p as { id?: number }).id).join();
    if (lista === this.ensayados) return;
    this.ensayados = lista;
    const eran: [THREE.Object3D, boolean, boolean][] = [];
    escena.traverse((o) => {
      eran.push([o, o.visible, o.frustumCulled]);
      o.visible = true;
      o.frustumCulled = false;
    });
    const mide = r.getSize(new THREE.Vector2());
    r.setViewport(0, 0, 2, 2);
    r.shadowMap.needsUpdate = true;
    r.render(escena, this.camara);
    r.setViewport(0, 0, mide.x, mide.y);
    for (const [o, visible, recorta] of eran) [o.visible, o.frustumCulled] = [visible, recorta];
  }

  /** La botella de óxido nitroso, parada junto al motor, con su tamaño de verdad (unos 0,75 kg por litro). */
  private ponerBotella(c: ConfigMotor, lado: number, frente: number): void {
    if (c.nitrosoHp <= 0) return;
    const r = 0.92 * Math.cbrt(c.botellaKg / 4.5);
    const alto = r * 4.4;
    const g = new THREE.Group();
    const cuerpo = new THREE.Mesh(new THREE.CylinderGeometry(r, r, alto, 28));
    const hombro = new THREE.Mesh(new THREE.SphereGeometry(r, 28, 10, 0, 2 * Math.PI, 0, Math.PI / 2));
    hombro.position.y = alto / 2;
    const llave = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.22, r * 0.22, r * 0.9, 12));
    llave.position.y = alto / 2 + r * 1.2;
    g.add(cuerpo, hombro, llave);
    const o = this.unaSola(g, this.mat('--aire-1', { metalness: 0.3, roughness: 0.35 }));
    o.castShadow = true;
    o.position.set(-(lado + r * 1.4), alto / 2, frente - r);
    this.patas.add(o);
  }

  /** El banco: patas fijas con tacos de goma. Contra ellas se ve cuánto se mueve el bloque. */
  private ponerPoste(z: number, d: number, pin: number): void {
    const m = this.motor.position;
    const alto = m.y - pin * 1.5;
    const pie = this.malla(juntar([new THREE.BoxGeometry(d * 0.3, alto, d * 0.24).translate(0, alto / 2, 0), new THREE.BoxGeometry(d * 1.7, d * 0.14, d * 0.7).translate(0, d * 0.07, 0)]), this.mat('--piece-wheel', HIERRO));
    pie.position.set(m.x, 0, m.z + z);
    this.patas.add(pie);
  }

  private ponerPatas(esRadial: boolean, bajo: number, x: number, z: number, d: number, paso: number): void {
    const pata = this.mat('--piece-wheel', HIERRO);
    const goma = this.mat('--accent');
    const m = this.motor.position;
    const pone = (px: number, pz: number, tope: number) => {
      const alto = tope - d * 0.16;
      const p = this.malla(new THREE.BoxGeometry(d * 0.26, alto, d * 0.26), pata);
      p.position.set(px, alto / 2, pz);
      const g = this.malla(new THREE.CylinderGeometry(d * 0.17, d * 0.17, d * 0.16, 20).translate(0, d * 0.08, 0), goma);
      g.position.set(px, tope - d * 0.16, pz);
      this.gomas.push({ o: g, x: px - m.x, alto: d * 0.16 });
      this.patas.add(p, g);
    };
    if (esRadial) pone(m.x, m.z - paso * 0.95, m.y + d * 0.1);
    else for (const sx of x ? [-1, 1] : [0]) for (const sz of [-1, 1]) pone(m.x + sx * x, m.z + sz * z, m.y + bajo);
  }

  /** Lo que se está usando en «Manejar»: el lienzo y el motor armado. Mientras tanto se mueve, pero no se dibuja aquí. */
  private prestada: Prestamo | null = null;
  private nitidezPropia = 1;
  /** Presta el lienzo y el motor. Las patas del banco y la transmisión se quedan. */
  prestar(): Prestamo {
    if (this.prestada) return this.prestada;
    this.nitidezPropia = this.renderer.getPixelRatio();
    this.soporte.removeFromParent();
    this.prestada = { renderer: this.renderer, motor: this.soporte, seVe: false, caja: () => this.cajaMotor() };
    return this.prestada;
  }

  /** Todo vuelve a su banco. Después hay que llamar a `medir`. */
  devolver(): void {
    if (!this.prestada) return;
    this.prestada = null;
    const r = this.renderer;
    r.setRenderTarget(null);
    r.setPixelRatio(this.nitidezPropia);
    r.toneMapping = THREE.NeutralToneMapping;
    r.toneMappingExposure = 1;
    r.autoClear = true;
    this.escena.add(this.soporte);
    this.lentos = -120;
  }

  /** Lo que ocupa el motor, sin las colas del escape, medido en su soporte. */
  private cajaMotor(): THREE.Box3 {
    const { soporte } = this;
    const casa = soporte.parent;
    soporte.removeFromParent();
    soporte.updateMatrixWorld(true);
    const caja = new THREE.Box3();
    for (const o of this.motor.children) if (!this.colas.some((k) => k.g === o)) caja.expandByObject(o);
    caja.applyMatrix4(soporte.matrixWorld.clone().invert());
    casa?.add(soporte);
    return caja;
  }

  /** Mirar la transmisión o el motor. Al cambiar, la cámara se acomoda sola. */
  verTren(si: boolean, acomoda = si !== this.conTren, primera = false): void {
    this.conTren = si;
    this.tren.grupo.visible = si;
    for (const o of this.colas) o.g.visible = !si;
    if (!this.tam) return;
    const caja = this.cajaVista();
    const centro = caja.getCenter(new THREE.Vector3());
    this.luz.recibir(this.motor, this.patas, this.tren.grupo);
    this.luz.ajustar(caja, [this.patas, this.soporte, this.tren.grupo]);
    this.orbita.target.set(si ? centro.x : 0, centro.y, si || this.sitioLlama ? centro.z : 0);
    if (acomoda) this.encuadrar(primera);
  }

  /** Con el modo llamas se mira desde atrás, con sitio para el fuego. */
  verLlamas(si: boolean): void {
    this.sitioLlama = si;
    if (this.conTren || !this.bocas.length) return;
    if (si && this.camara.position.z > this.orbita.target.z) this.camara.position.set(this.orbita.target.x + this.tam * 1.7, this.orbita.target.y + this.tam * 0.95, this.orbita.target.z - this.tam * 1.5);
    this.verTren(false, true);
  }

  private cajaVista(): THREE.Box3 {
    this.soporte.updateMatrixWorld(true);
    this.tren.grupo.updateMatrixWorld(true);
    if (this.conTren) return new THREE.Box3().setFromObject(this.tren.grupo);
    const caja = new THREE.Box3().setFromObject(this.patas);
    if (this.alcance) {
      // Lo que barre al girar, esté donde esté ahora.
      const { x, y, z } = this.motor.position;
      const R = this.alcance;
      caja.union(new THREE.Box3(new THREE.Vector3(x - R, y - R, z - R * 0.4), new THREE.Vector3(x + R, y + R, z + R * 0.4)));
    } else caja.union(new THREE.Box3().setFromObject(this.motor));
    if (this.sitioLlama) caja.min.z -= this.radioBoca * 12;
    return caja;
  }

  /** Acerca la cámara hasta que el motor entero llena la vista, sin cambiar desde dónde se mira. */
  private encuadrar(primera: boolean): void {
    const dir = (primera ? new THREE.Vector3(0.85, 0.5, 1) : this.camara.position.clone().sub(this.orbita.target)).normalize();
    const caja = this.cajaVista();
    let lejos = this.tam * 3;
    const p = new THREE.Vector3();
    for (let vuelta = 0; vuelta < 5; vuelta++) {
      this.camara.position.copy(this.orbita.target).addScaledVector(dir, lejos);
      this.camara.near = lejos / 60;
      this.camara.far = lejos * 6;
      this.camara.lookAt(this.orbita.target);
      this.camara.updateProjectionMatrix();
      this.camara.updateMatrixWorld(true);
      let borde = 0;
      for (let i = 0; i < 8; i++) {
        p.set(i & 1 ? caja.max.x : caja.min.x, i & 2 ? caja.max.y : caja.min.y, i & 4 ? caja.max.z : caja.min.z).project(this.camara);
        // La mitad de arriba termina donde empiezan los botones: el centro va más abajo.
        borde = Math.max(borde, Math.abs(p.x) / 0.96, Math.abs(p.y + 1 - this.libre) / (0.9 * this.libre));
      }
      lejos *= Math.max(0.4, borde);
    }
    this.camara.position.copy(this.orbita.target).addScaledVector(dir, lejos);
    this.orbita.minDistance = lejos * 0.25;
    this.orbita.maxDistance = lejos * 2.2;
  }

  /** Una explosión en el escape: `llama`, de 0 a 1, dice cuánta sale ardiendo; el resto es humo. Los lados se turnan y las grandes salen por los dos. */
  petardo(fuerza: number, llama: number): void {
    if (this.conTren || this.trozos) return;
    const n = this.bocas.length;
    if (!n) return;
    this.tocaLado = (this.tocaLado + 1) % n;
    this.bocas.forEach((b, k) => {
      if (k !== this.tocaLado && fuerza < 0.85) return;
      if (llama > 0.03) this.colas[k]?.llama.soltar(Math.min(1, llama));
      this.humoEscape.bocanada(b, this.radioBoca, Math.min(1, fuerza));
    });
  }

  /** Arranca el cilindro que iba subiendo, con lo suyo, y lo deja colgado de su propio centro para que dé vueltas sobre sí mismo. */
  private soltar(): THREE.Object3D {
    const lejos = (q: { e: CilindroEncendido }) => Math.abs(((q.e.inclinacion % 360) + 360) % 360 - 280);
    const p = this.partes.reduce((a, b) => (lejos(b) < lejos(a) ? b : a));
    const va = new THREE.Group();
    new THREE.Box3().setFromObject(p.grupo).getCenter(va.position);
    this.motor.worldToLocal(va.position);
    this.motor.add(va);
    va.updateWorldMatrix(true, false);
    for (const o of [p.grupo, ...p.embolos.flatMap((q) => (q.biela ? [q.piston, q.biela] : [q.piston])), ...(p.valvulas ?? [])]) va.attach(o);
    this.valvulas.quitar(p.e);
    return va;
  }

  /** Vuela en pedazos: los pistones y las bielas salen disparados y sale humo. `suelto`: a una estrella giratoria se le va un cilindro entero, y los demás se quedan. */
  reventar(suelto = false): void {
    if (this.trozos) return;
    this.velar(0, 0, true);
    if (this.alcance) {
      // Los pedazos caen derecho: la estrella se para donde empezó.
      this.grados = 0;
      this.posar();
      this.motor.updateWorldMatrix(true, true);
    }
    const cosas: THREE.Object3D[] = [];
    const uno = suelto && this.alcance ? this.soltar() : null;
    for (const p of uno ? [] : this.partes) {
      cosas.push(...(p.rotor?.sellos ?? []), ...p.embolos.flatMap((q) => (q.biela ? [q.piston, q.biela] : [q.piston])), ...(p.valvulas ?? []));
      if (p.rotor) p.rotor.camaras.malla.visible = false;
    }
    this.trozos = cosas.map((o, i) => {
      this.motor.attach(o);
      const a = i * 2.4;
      const f = this.tam * (0.9 + 0.5 * Math.sin(i * 7.3));
      return { o, v: new THREE.Vector3(Math.cos(a) * f * 0.7, f * (1.3 + 0.4 * Math.sin(i * 3.1)), Math.sin(a) * f * 0.7), w: new THREE.Vector3(Math.sin(i) * 7, Math.cos(i * 2) * 7, Math.sin(i * 3) * 7) };
    });
    // Sale por donde iba: a la izquierda, que es por donde subía.
    if (uno) this.trozos.push({ o: uno, v: new THREE.Vector3(-this.tam * 0.22, this.tam * 1.9, this.tam * 0.12), w: new THREE.Vector3(1.5, 0.8, -6), alto: (this.c?.diametroMm ?? 0) / 170 });
    this.humoEdad = 0;
    const p = this.humo.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, Math.sin(i * 12.9) * this.tam * 0.25, this.tam * 0.4 + Math.sin(i * 4.1) * this.tam * 0.2, Math.sin(i * 7.7) * this.tam * 0.3);
    p.needsUpdate = true;
    (this.humo.material as THREE.PointsMaterial).size = this.tam * 0.42;
  }

  protected override posar(): void {
    super.posar();
    if (this.alcance) this.numeros.grupo.rotation.z = this.motor.rotation.z;
  }

  private readonly m1 = new THREE.Matrix4();
  private readonly m2 = new THREE.Matrix4();
  private readonly m3 = new THREE.Matrix4();

  /** Las copias de la estela, repartidas por lo que se movió cada pieza en el cuadro. */
  private velar(estela: number, barre: number, calma: boolean): void {
    const v = this.estelas;
    if (!v) return;
    const se = estela > 0.01;
    const entera = this.alcance > 0;
    if (entera) {
      this.giratoria.velar(estela, this.grados, this.lenta, barre, calma);
      for (const m of this.bloque.slice(0, 2)) m.opacity = (this.cerrado ? 1 : 0.16) * (1 - 0.82 * estela);
    }
    for (const m of this.moviles) m.opacity = 1 - estela * (calma ? 1 : 0.62);
    const lista = [v.piston, ...(v.biela ? [v.biela] : []), ...v.giros];
    for (const o of lista) {
      o.visible = se;
      (o.material as THREE.Material).opacity = estela * 0.3;
    }
    if (!se) return;
    const { m1, m2 } = this;
    let i = 0;
    for (let k = 0; k < ESTELA; k++) {
      const g = (this.lenta - ((k + (calma ? 0.5 : Math.random())) / ESTELA) * Math.min(360, barre)) * RAD;
      v.giros.forEach((o, j) => {
        const x = this.giros[j]!;
        o.setMatrixAt(k, m1.makeRotationZ(-x.s * g).setPosition(x.g.position.x, x.g.position.y, 0));
      });
      // Con la estrella girando, cada copia va en el lugar por donde pasó su cilindro.
      const base = entera ? this.m3.makeRotationZ(this.grados * RAD - g) : null;
      for (const p of this.embolos) {
        if (!p.biela) {
          const q = poseRotor(g / RAD - p.enciende, this.radio);
          v.piston.setMatrixAt(i++, m2.multiplyMatrices(p.grupo.matrix, m1.makeRotationZ(q.giro).setPosition(q.x, q.y, 0)));
          continue;
        }
        const b = this.brazo(g - p.enciende * RAD, p.s);
        m2.multiplyMatrices(p.grupo.matrix, m1.makeTranslation(0, b.y, 0));
        v.piston.setMatrixAt(i, base ? m2.premultiply(base) : m2);
        m2.multiplyMatrices(p.grupo.matrix, m1.makeRotationZ(b.giro).setPosition(b.x, b.m, 0));
        v.biela?.setMatrixAt(i, base ? m2.premultiply(base) : m2);
        i++;
      }
    }
    for (const o of lista) o.instanceMatrix.needsUpdate = true;
  }

  /** Mueve el bloque entero alrededor del cigüeñal. */
  private menear(m: Meneo, dt: number): void {
    const { x, y } = this.motor.position;
    const a = m.ladeo * RAD;
    const s = Math.sin(a);
    const c = Math.cos(a);
    this.soporte.rotation.set(m.cabeceo * RAD, 0, a);
    const mx = m.x * this.tam;
    const my = m.y * this.tam;
    this.soporte.position.set(x - (x * c - y * s) + mx, y - (x * s + y * c) + my, 0);
    // Lo colgado: la boca de cada cola se mueve con el bloque y la punta, en sus gomas, tiende a quedarse donde estaba.
    for (const k of this.colas) {
      const p = k.g.position;
      k.g.rotation.x = k.y.paso(dt, (a * p.x + my) * -0.09);
      k.g.rotation.y = k.x.paso(dt, (-a * p.y + mx) * -0.09);
    }
    // Los turbos van en voladizo en su soporte: tiemblan más rápido y más corto que el bloque.
    for (const t of this.turbos) t.g.rotation.z = t.r.paso(dt, a * 0.35) - a * 0.35;
    // Los tacos de goma se aplastan y se estiran: es lo que aguanta al motor.
    for (const g of this.gomas) {
      g.o.scale.y = Math.min(1.6, Math.max(0.5, 1 + (a * g.x + my) / g.alto));
      g.o.rotation.z = -Math.max(-0.3, Math.min(0.3, mx / g.alto));
    }
    this.tren.mecer(a, mx, my);
  }

  cuadro(dtS: number, e: CuadroEscena): void {
    const rps = e.rpm / 60;
    this.rpm = e.rpm;
    if (this.prestada?.seVe === false && !this.trozos) {
      this.lenta = e.grados;
      this.calor.avanzar(dtS, e.calor, (i) => this.partes[i] !== undefined && this.duerme(this.partes[i].e));
      return;
    }
    const lenta = rps > 0 ? Math.min(1, (0.35 + 0.95 * Math.min(1, e.rpm / Math.max(1, this.c?.rpmCorte ?? 7000))) / rps) : 1;
    this.factor = this.lento ? lenta : 1;
    // Grados que da en este cuadro. Pasado un cuarto de vuelta, la pieza ya no se ve: se ve su recorrido.
    const avance = rps * 360 * this.factor * dtS;
    const estela = this.lento || this.trozos ? 0 : this.alcance ? this.giratoria.estela(avance) : THREE.MathUtils.smoothstep(avance, 45, 170);
    if (this.lento) this.lenta += avance;
    else this.lenta = e.grados;
    const barre = Math.min(720, avance);
    // Un punto al azar del recorrido: si fuera siempre el mismo, a 3 600 rpm y 60 cuadros por segundo los pistones se verían quietos (efecto rueda de carreta).
    this.descanso = e.descanso;
    this.numeros.grupo.visible = this.conNumeros && !this.trozos && !(this.alcance && estela > 0.3);
    if (!e.roto) this.grados = this.lenta - (e.calma ? 0.5 : Math.random()) * barre * estela ** 2;
    this.posar();
    this.velar(estela, barre, e.calma);
    this.menear(e.meneo, dtS);
    if (!this.trozos) {
      const seguido = 0.22 * (0.35 + 0.65 * e.gas);
      const dura = cicloGrados(this.c!);
      const cojera = cojeraDe(this.c!);
      const son = this.partes.length;
      this.partes.forEach((p, i) => {
        const g = this.lenta - p.e.enciende;
        const vuelta = Math.floor(g / dura);
        const ciclo = g - vuelta * dura;
        // El mismo golpe que se oye: con un encendido por vuelta, la segunda del par es otro golpe de la lista.
        const llena = dura === 720 ? llenaCiclo(vuelta, i, e.temblor, e.gas) : llenaCiclo(vuelta >> 1, vuelta & 1 ? i + son : i, e.temblor, e.gas, cojera);
        const destello = ciclo < 110 && llena > 0.3 ? (1 - ciclo / 110) * (0.35 + 0.65 * e.gas) : 0;
        const quieto = this.duerme(p.e);
        // Con la estrella girando, cada explosión se ve donde pasa: siempre arriba.
        const arriba = this.alcance ? (((this.grados - p.e.enciende) % 720) + 720) % 720 : 0;
        const o = this.alcance ? (!quieto && e.chispa && e.rpm > 60 && arriba < 90 && llena > 0.3 ? (1 - arriba / 90) * (0.35 + 0.65 * e.gas) : 0) : !quieto && e.chispa && e.rpm > 300 ? destello * (1 - estela) + seguido * estela * (e.calma ? 1 : 0.7 + 0.6 * Math.random()) : 0;
        p.fuego.material.opacity = o;
        p.fuego.visible = o > 0.01;
        this.numeros.pintar(i, quieto || e.calma || !e.chispa || llena < 0.3 || ciclo > 150 ? 0 : Math.min(1, 2.4 * (1 - ciclo / 150)) * (1 - estela), quieto);
        p.rotor?.camaras.pintar(this.grados - p.e.enciende, !quieto && e.chispa && e.rpm > 300, 1 - 0.72 * estela);
      });
    } else {
      for (const t of this.trozos) {
        const piso = (t.alto ?? 0) - this.motor.position.y;
        t.v.y -= this.tam * 3.2 * dtS;
        t.o.position.addScaledVector(t.v, dtS);
        if (t.o.position.y < piso) {
          t.o.position.y = piso;
          t.v.multiplyScalar(0.35);
          t.v.y = Math.abs(t.v.y);
          t.w.multiplyScalar(0.4);
        }
        t.o.rotation.x += t.w.x * dtS;
        t.o.rotation.y += t.w.y * dtS;
        t.o.rotation.z += t.w.z * dtS;
      }
      for (const p of this.partes) p.fuego.visible = false;
    }
    this.humoEdad += dtS;
    const mh = this.humo.material as THREE.PointsMaterial;
    mh.opacity = this.humoEdad < 5 ? 0.35 * (1 - this.humoEdad / 5) : 0;
    this.humo.visible = mh.opacity > 0;
    if (this.humo.visible) {
      const p = this.humo.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * (1 + dtS * 0.3), p.getY(i) + dtS * this.tam * 0.35, p.getZ(i) * (1 + dtS * 0.3));
      p.needsUpdate = true;
    }
    this.escapar(dtS, e);
    for (const t of this.turbinas) t.rotation.z -= dtS * (1 + 26 * Math.min(1, e.turbo)) * (e.rpm > 50 ? 1 : 0);
    // Si el turbo ya hace el trabajo, el embrague del compresor lo suelta: la polea sigue y los rotores se paran.
    const giran = dtS * rps * this.factor * 2 * Math.PI * this.sentido;
    // El soplador que barre un motor de pistones opuestos no se suelta nunca.
    const sopla = this.c && esOpuesto(this.c) && !llevaCompresor(this.c) ? 1 : e.compresor;
    for (const t of this.rotores) t.rotation.z += giran * sopla * t.userData.vueltas;
    for (const t of this.poleas) t.rotation.z += giran * t.userData.vueltas;
    this.electrico.cuadro(e.electrico, e.bateria);
    if (this.prestada) return;
    this.tren.cuadro({ dtS, rpmMotor: e.rpm, factor: this.factor, calma: e.calma, ...e.tren });
    this.orbita.update();
    this.afinarNitidez(dtS, e.gas < 0.05);
    this.renderer.shadowMap.needsUpdate = this.cuadroN++ % 2 === 0;
    this.renderer.render(this.escena, this.camara);
  }

  /** El calor corre por los tubos, y por la punta salen el humo y las llamas. */
  private escapar(dtS: number, e: CuadroEscena): void {
    const { calor } = this;
    calor.avanzar(dtS, e.calor, (i) => this.partes[i] !== undefined && this.duerme(this.partes[i].e));
    this.metalTubos.forEach((m, i) => m.poner(calor.tubos[i]!));
    for (const k of this.colectores) k.m.ponerEntre(calor.tubos[k.tubo]!, calor.colas[k.lado]!);
    this.colas.forEach((k, i) => {
      k.tubo.poner(calor.colas[i]!);
      k.lata?.ponerPunto(calor.colas[i]!, 0.74, 0.4);
    });
    for (const x of this.calientes) {
      const cola = calor.colas[x.lado];
      if (cola) x.m.ponerPunto(cola, x.donde);
      else if (calor.tubos[0]) x.m.ponerPunto(calor.tubos[0], 1);
    }
    // En cámara lenta, el fuego y el humo también van despacio.
    const dt = dtS * Math.max(0.12, this.factor);
    this.colas.forEach((k, i) => {
      k.llama.sostener(e.fuego);
      k.llama.cuadro(dt, this.camara, !this.conTren && !this.trozos);
      k.llama.grupo.updateWorldMatrix(true, false);
      const b = this.bocas[i]!;
      b.p.setFromMatrixPosition(k.llama.grupo.matrixWorld);
      b.v.set(0, 0, -1).transformDirection(k.llama.grupo.matrixWorld);
    });
    const giro = this.c ? cicloGrados(this.c) : 720;
    const porSeg = ((e.rpm * 6) / giro) * this.partes.length;
    const pulso = porSeg > 14 || e.calma ? 0.5 : Math.sin((this.lenta * this.partes.length * Math.PI) / giro) ** 6 * 1.6;
    this.humoEscape.avanzar(dt, this.conTren || this.trozos ? [] : this.bocas, e.humo, this.radioBoca, pulso);
  }

  /** Si la máquina no alcanza, se baja un poco la nitidez antes que la fluidez. Nunca por debajo de un punto por punto. Rehacer el lienzo también traba: se espera a que sueltes el gas, salvo que ya vaya muy lento. */
  private afinarNitidez(dtS: number, tranquilo: boolean): void {
    this.lentos = dtS > 0.022 ? this.lentos + 1 : Math.max(this.lentos < 0 ? this.lentos + 1 : 0, this.lentos - 2);
    const ahora = this.renderer.getPixelRatio();
    if (this.lentos < (tranquilo ? 40 : 240) || ahora <= 1) return;
    this.lentos = -60;
    this.renderer.setPixelRatio(Math.max(1, ahora * 0.8));
  }
}
