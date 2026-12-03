// Nodo `render-escena`: dibuja el mundo y el vehículo, con la cámara orbital del taller y la de persecución.
// El aspecto final lo fija `estilo-visual` (D-22); aquí, formas simples con toon shading y contorno de aristas.
import {
  AmbientLight,
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  EdgesGeometry,
  Float32BufferAttribute,
  GridHelper,
  Group,
  HemisphereLight,
  Line,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  OctahedronGeometry,
  MeshToonMaterial,
  PerspectiveCamera,
  Plane,
  Quaternion,
  Raycaster,
  Scene,
  SphereGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
  type BufferGeometry as Geo,
  type Material,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { esParametrica, geometriaForma, parametrosEfectivos } from '../catalogo/parametricas/forma';
import { contornoSoldadura } from './contorno';
import { CamaraSeguimiento } from './camara-seguimiento';
import { Cielo } from './cielo';
import { EVENTO_ESPACIO_VISTA } from '../ui/espacio-vista';
import { tienePropulsor } from '../ui/hud-vuelo';
import type { DefinicionPieza, FormaCollider } from '../contratos/catalogo';
import type { Uid, Vec3 } from '../contratos/comunes';
import type { EscenarioMundo } from '../contratos/mundo';
import type { GrafoVehiculo, PiezaColocada } from '../contratos/vehiculo';
import type { BuscarDef } from '../vehiculo/geometria';
import { cajaVehiculo, colliderEscalado, cuaternionDe, esculpidaDe } from '../vehiculo/geometria';
import { gruposSoldados } from '../vehiculo/soldadura';

function token(nombre: string, porDefecto: string): string {
  if (typeof document === 'undefined') return porDefecto;
  const v = getComputedStyle(document.documentElement).getPropertyValue(nombre).trim();
  return v || porDefecto;
}

export interface Marcas {
  sueltas?: Uid[];
  sinEnergia?: Uid[];
  faltantes?: Uid[];
  resaltada?: Uid | null;
  aQuitar?: Uid | null;
  origenCable?: Uid | null;
  /** Piezas elegidas con la herramienta de forma o de soldar: se tiñen con el acento. */
  seleccion?: Uid[];
}

export interface Impacto {
  pieza: Uid;
  /** Punto en el marco del vehículo. */
  punto: Vector3;
  /** Normal de la cara tocada, en el marco del vehículo. */
  normal: Vector3;
}

function geometriaDe(c: FormaCollider): Geo {
  if (c.tipo === 'caja') return new BoxGeometry(...c.medidas);
  if (c.tipo === 'esfera') return new SphereGeometry(c.radio, 20, 14);
  const g = new CylinderGeometry(c.radio, c.radio, c.alto, 24);
  if (c.eje === 'x') g.rotateZ(Math.PI / 2);
  if (c.eje === 'z') g.rotateX(Math.PI / 2);
  return g;
}

/** La malla de una pieza: toda forma nueva sale de una forma base con parámetros (`piezas-parametricas`). */
function geometriaPieza(def: DefinicionPieza | undefined, p: PiezaColocada): Geo {
  const esculpida = def ? esculpidaDe(def, p) : null;
  if (esculpida) return esculpida.malla();
  if (def && esParametrica(def)) return geometriaForma(def, parametrosEfectivos(def, p.parametros));
  return geometriaDe(def ? colliderEscalado(def, p) : { tipo: 'caja', medidas: [0.5, 0.5, 0.5] });
}

export class Escena {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camaraTaller: PerspectiveCamera;
  readonly camaraManejo: PerspectiveCamera;
  readonly orbita: OrbitControls;
  private modo: 'taller' | 'manejo' = 'taller';
  private grupoTaller = new Group();
  private grupoManejo = new Group();
  private gruposCuerpo = new Map<number, Group>();
  private mallas = new Map<Uid, Mesh>();
  private fantasma = new Group();
  private marcadores = new Group();
  private cables = new Group();
  /** Puntos de control, marcas de arista y el hueco elegido de la herramienta de esculpir. */
  private controles = new Group();
  private mundo = new Group();
  private rejilla: GridHelper;
  private raycaster = new Raycaster();
  private planoSuelo = new Plane(new Vector3(0, 1, 0), 0);
  private colores: Record<string, Color>;
  private ultimoGrafo: { grafo: GrafoVehiculo; def: BuscarDef; marcas: Marcas } | null = null;
  private readonly seguimiento = new CamaraSeguimiento();
  private cielo!: Cielo;
  private ultimoDibujoMs = 0;
  /** Espacio que tapa la vista previa abajo en el teléfono (lo avisa `ui/espacio-vista`). */
  private reservaVistaPx = 0;
  tiempoCuadroMs = 0;
  /** Se llama cuando el contexto WebGL vuelve tras perderse: hay que reconstruir desde el grafo. */
  alRecuperarContexto: (() => void) | null = null;

  constructor(readonly lienzo: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas: lienzo, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.colores = {
      estructura: new Color(token('--bl-pieza-estructura', '#d9d4c7')),
      rueda: new Color(token('--bl-pieza-rueda', '#3b3f45')),
      motor: new Color(token('--bl-pieza-motor', '#e07a3f')),
      bateria: new Color(token('--bl-pieza-bateria', '#3f9bd9')),
      otro: new Color(token('--bl-pieza-otro', '#9aa5b1')),
      contorno: new Color(token('--bl-pieza-contorno', '#22262b')),
      valido: new Color(token('--bl-fantasma-valido', '#36c275')),
      invalido: new Color(token('--bl-fantasma-invalido', '#e5483d')),
      cable: new Color(token('--bl-cable', '#f2c230')),
      suelo: new Color(token('--bl-suelo', '#c8cfc4')),
      sueloLinea: new Color(token('--bl-suelo-linea', '#aab3a6')),
      rampa: new Color(token('--bl-rampa', '#b9a98c')),
      seleccion: new Color(token('--bl-color-acento', '#f2b705')),
    };
    this.scene.background = new Color('#a9cde6');
    this.cielo = new Cielo(this.scene.background);
    if (typeof document !== 'undefined') {
      document.addEventListener(EVENTO_ESPACIO_VISTA, (e) => {
        this.reservaVistaPx = Math.max(0, (e as CustomEvent<{ abajoPx: number }>).detail.abajoPx);
        this.aplicarReserva();
      });
    }

    this.camaraTaller = new PerspectiveCamera(50, 1, 0.05, 500);
    this.camaraTaller.position.set(3.2, 2.6, -3.6);
    this.camaraManejo = new PerspectiveCamera(60, 1, 0.1, 800);
    this.orbita = new OrbitControls(this.camaraTaller, lienzo);
    this.orbita.target.set(0, 0.4, 0);
    this.orbita.enableDamping = true;
    this.orbita.minDistance = 1.2;
    this.orbita.maxDistance = 25;
    this.orbita.maxPolarAngle = Math.PI * 0.49;
    this.orbita.update();

    const hemi = new HemisphereLight('#ffffff', '#8a8f84', 1.6);
    const sol = new DirectionalLight('#ffffff', 2.2);
    sol.position.set(6, 12, -4);
    this.scene.add(hemi, sol, new AmbientLight('#ffffff', 0.25));

    this.rejilla = new GridHelper(20, 40, this.colores.sueloLinea!, this.colores.sueloLinea!);
    this.rejilla.position.y = 0.002;
    this.scene.add(this.mundo, this.rejilla, this.grupoTaller, this.grupoManejo, this.fantasma, this.marcadores, this.cables, this.controles);

    lienzo.addEventListener('webglcontextlost', (e) => e.preventDefault());
    lienzo.addEventListener('webglcontextrestored', () => {
      if (this.ultimoGrafo) this.construirTaller(this.ultimoGrafo.grafo, this.ultimoGrafo.def, this.ultimoGrafo.marcas);
      this.alRecuperarContexto?.();
    });
  }

  private reserva = { arriba: 0, abajo: 0 };

  ajustarTamano(): void {
    const w = this.lienzo.clientWidth || window.innerWidth;
    const h = this.lienzo.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    for (const c of [this.camaraTaller, this.camaraManejo]) {
      c.aspect = w / Math.max(1, h);
      c.updateProjectionMatrix();
    }
    this.aplicarReserva();
  }

  /**
   * Deja libre una franja arriba y otra abajo del lienzo (paneles que tapan): el centro de la vista del taller se corre
   * al centro de lo que queda visible, así el vehículo no queda detrás de un panel. Solo mueve la proyección: el raycast sigue exacto.
   */
  reservarEspacio(arribaPx: number, abajoPx: number): void {
    this.reserva = { arriba: Math.max(0, arribaPx), abajo: Math.max(0, abajoPx) };
    this.aplicarReserva();
  }

  private reservaCongelada = false;

  /**
   * Mientras se arrastra un punto de control, la vista no se corre aunque aparezca la vista previa o cambie el panel: el punto que el
   * dedo lleva no debe saltar de lugar. Al soltar (`false`) se aplica lo que se acumuló.
   */
  congelarReserva(si: boolean): void {
    this.reservaCongelada = si;
    if (!si) this.aplicarReserva();
  }

  private aplicarReserva(): void {
    if (this.reservaCongelada) return;
    const w = this.lienzo.clientWidth || window.innerWidth;
    const h = this.lienzo.clientHeight || window.innerHeight;
    // La vista previa ya no va arriba (va abajo, sobre el panel): arriba solo se reserva la barra. Abajo, lo que tape más.
    const arriba = Math.min(this.reserva.arriba, 64);
    const abajo = Math.max(this.reserva.abajo, this.reservaVistaPx);
    if (arriba === 0 && abajo === 0) this.camaraTaller.clearViewOffset();
    else this.camaraTaller.setViewOffset(w, h, 0, (abajo - arriba) / 2, w, h);
    this.camaraTaller.updateProjectionMatrix();
  }

  construirMundo(esc: EscenarioMundo): void {
    this.mundo.clear();
    for (const e of esc.geometria) {
      const color = e.tipo === 'suelo' ? this.colores.suelo! : this.colores.rampa!;
      const m = new Mesh(new BoxGeometry(...e.medidas), new MeshToonMaterial({ color }));
      m.position.set(...e.posicion);
      m.quaternion.copy(cuaternionDe(e.rotacion));
      this.mundo.add(m);
      if (e.tipo !== 'suelo') this.mundo.add(this.contorno(m));
    }
    // Marcas cada 10 m para que se note la velocidad.
    const lineas = new GridHelper(400, 40, this.colores.sueloLinea!, this.colores.sueloLinea!);
    lineas.position.y = 0.001;
    this.mundo.add(lineas);
  }

  private colorDe(def: DefinicionPieza | undefined): Color {
    if (!def) return this.colores.otro!;
    return this.colores[def.categoria] ?? this.colores.otro!;
  }

  private contorno(m: Mesh): LineSegments {
    const l = new LineSegments(new EdgesGeometry(m.geometry, 30), new LineBasicMaterial({ color: this.colores.contorno!, transparent: true, opacity: 0.55 }));
    l.position.copy(m.position);
    l.quaternion.copy(m.quaternion);
    return l;
  }

  private contornoSoldado(segmentos: number[]): LineSegments {
    const geo = new BufferGeometry();
    geo.setAttribute('position', new Float32BufferAttribute(segmentos, 3));
    return new LineSegments(geo, new LineBasicMaterial({ color: this.colores.contorno!, transparent: true, opacity: 0.55 }));
  }

  private mallaPieza(p: PiezaColocada, def: DefinicionPieza | undefined, marcas: Marcas): Mesh {
    let color = this.colorDe(def).clone();
    if (!def || marcas.faltantes?.includes(p.uid)) color = new Color('#ff00aa');
    if (marcas.sinEnergia?.includes(p.uid)) color.lerp(new Color('#7a7a7a'), 0.45);
    if (marcas.resaltada === p.uid) color.lerp(new Color('#ffffff'), 0.35);
    if (marcas.origenCable === p.uid) color.lerp(this.colores.cable!, 0.6);
    if (marcas.seleccion?.includes(p.uid)) color.lerp(this.colores.seleccion!, 0.65);
    if (marcas.aQuitar === p.uid) color = this.colores.invalido!.clone();
    const mat = new MeshToonMaterial({ color, transparent: marcas.sueltas?.includes(p.uid) ?? false, opacity: marcas.sueltas?.includes(p.uid) ? 0.6 : 1 });
    const m = new Mesh(geometriaPieza(def, p), mat);
    m.position.set(...p.posicion);
    m.quaternion.copy(cuaternionDe(p.rotacion));
    m.userData.uid = p.uid;
    return m;
  }

  private vaciar(g: Group): void {
    g.traverse((o) => {
      const m = o as Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = m.material as Material | Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else mat?.dispose();
    });
    g.clear();
  }

  /** Reconstruye el vehículo del taller desde el grafo. */
  construirTaller(grafo: GrafoVehiculo, def: BuscarDef, marcas: Marcas = {}): void {
    this.ultimoGrafo = { grafo, def, marcas };
    this.vaciar(this.grupoTaller);
    this.vaciar(this.cables);
    this.mallas.clear();
    const soldadas = gruposSoldados(grafo);
    const enSoldadura = new Set([...soldadas.values()].flat());
    for (const p of grafo.piezas) {
      const m = this.mallaPieza(p, def(p.tipo), marcas);
      this.mallas.set(p.uid, m);
      // Las piezas soldadas se dibujan como una sola: su contorno es uno para todo el grupo.
      if (enSoldadura.has(p.uid)) this.grupoTaller.add(m);
      else this.grupoTaller.add(m, this.contorno(m));
    }
    for (const uids of soldadas.values()) {
      const partes = uids.flatMap((uid) => {
        const pieza = grafo.piezas.find((x) => x.uid === uid)!;
        const d = def(pieza.tipo);
        return d ? [{ def: d, pieza }] : [];
      });
      const segmentos = contornoSoldadura(partes);
      // Una pieza esculpida dentro de una soldadura aporta sus propias aristas (no tiene las caras de la caja base).
      for (const { def: d, pieza } of partes) {
        const esculpida = esculpidaDe(d, pieza);
        if (!esculpida) continue;
        const aristas = new EdgesGeometry(esculpida.malla(), 30);
        const pos = aristas.getAttribute('position');
        const q = cuaternionDe(pieza.rotacion);
        for (let i = 0; i < pos.count; i++) {
          const v = new Vector3(pos.getX(i), pos.getY(i), pos.getZ(i)).applyQuaternion(q).add(new Vector3(...pieza.posicion));
          segmentos.push(v.x, v.y, v.z);
        }
        aristas.dispose();
      }
      this.grupoTaller.add(this.contornoSoldado(segmentos));
    }
    // Cables: una línea de la fuente al consumidor, por arriba.
    for (const c of grafo.cables) {
      const a = grafo.piezas.find((p) => p.uid === c.desde);
      const b = grafo.piezas.find((p) => p.uid === c.hasta);
      if (!a || !b) continue;
      const pa = new Vector3(...a.posicion);
      const pb = new Vector3(...b.posicion);
      const medio = pa.clone().add(pb).multiplyScalar(0.5);
      medio.y += 0.35;
      const puntos: number[] = [];
      for (let i = 0; i <= 16; i++) {
        const t = i / 16;
        const q = pa.clone().multiplyScalar((1 - t) ** 2).add(medio.clone().multiplyScalar(2 * t * (1 - t))).add(pb.clone().multiplyScalar(t * t));
        puntos.push(q.x, q.y, q.z);
      }
      const geo = new BufferGeometry();
      geo.setAttribute('position', new Float32BufferAttribute(puntos, 3));
      const linea = new Line(geo, new LineBasicMaterial({ color: this.colores.cable! }));
      this.cables.add(linea);
    }
  }

  /** Muestra la pieza candidata como fantasma verde (válida) o rojo (inválida). */
  mostrarFantasma(p: PiezaColocada | null, def: DefinicionPieza | undefined, valida: boolean): void {
    this.vaciar(this.fantasma);
    if (!p || !def) return;
    const color = valida ? this.colores.valido! : this.colores.invalido!;
    const m = new Mesh(geometriaPieza(def, p), new MeshBasicMaterial({ color, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    m.position.set(...p.posicion);
    m.quaternion.copy(cuaternionDe(p.rotacion));
    this.fantasma.add(m, this.contorno(m));
  }

  /** Puntitos en los puntos de unión libres; el elegido, más grande. */
  mostrarPuntos(puntos: { posicion: Vector3 }[], elegido: Vector3 | null): void {
    this.vaciar(this.marcadores);
    for (const p of puntos) {
      const m = new Mesh(new SphereGeometry(0.035, 8, 6), new MeshBasicMaterial({ color: this.colores.cable! }));
      m.position.copy(p.posicion);
      this.marcadores.add(m);
    }
    if (elegido) {
      const m = new Mesh(new SphereGeometry(0.07, 12, 8), new MeshBasicMaterial({ color: this.colores.valido! }));
      m.position.copy(elegido);
      this.marcadores.add(m);
    }
  }

  /**
   * Los puntos de control de la pieza que se esculpe (esferas; el elegido, más grande y blanco), las marcas del medio de cada arista
   * (cuando se está sumando un punto) y el hueco elegido como cuadrícula de alambre. Todo en el marco del vehículo; `null` lo quita.
   * Se dibujan por encima de la malla para que se puedan tocar desde cualquier lado.
   */
  mostrarControles(c: { puntos: { posicion: Vec3; elegido: boolean }[]; marcas: Vec3[]; hueco: number[] | null } | null): void {
    this.vaciar(this.controles);
    if (!c) return;
    const poner = (m: Mesh | LineSegments) => {
      m.renderOrder = 10;
      this.controles.add(m);
    };
    for (const p of c.puntos) {
      const m = new Mesh(new SphereGeometry(p.elegido ? 0.07 : 0.045, 14, 10), new MeshBasicMaterial({ color: p.elegido ? new Color('#ffffff') : this.colores.contorno!, depthTest: false }));
      m.position.set(...p.posicion);
      m.userData.control = true;
      poner(m);
    }
    for (const q of c.marcas) {
      const m = new Mesh(new OctahedronGeometry(0.05), new MeshBasicMaterial({ color: this.colores.bateria!, depthTest: false }));
      m.position.set(...q);
      poner(m);
    }
    if (c.hueco && c.hueco.length) {
      const geo = new BufferGeometry();
      geo.setAttribute('position', new Float32BufferAttribute(c.hueco, 3));
      poner(new LineSegments(geo, new LineBasicMaterial({ color: this.colores.bateria!, depthTest: false })));
    }
  }

  /** Dónde cae, en el marco del vehículo, el punto de la pantalla (x, y) sobre el plano que mira a la cámara y pasa por `por`. Para arrastrar un punto. */
  puntoEnPlanoCamara(x: number, y: number, por: Vec3): Vec3 | null {
    this.raycaster.setFromCamera(this.ndc(x, y), this.camaraTaller);
    const normal = this.camaraTaller.getWorldDirection(new Vector3());
    const plano = new Plane().setFromNormalAndCoplanarPoint(normal, new Vector3(...por));
    const p = this.raycaster.ray.intersectPlane(plano, new Vector3());
    return p ? [p.x, p.y, p.z] : null;
  }

  centrarOrbita(grafo: GrafoVehiculo, def: BuscarDef): void {
    const caja = cajaVehiculo(grafo, def);
    if (caja.isEmpty()) return;
    const c = caja.getCenter(new Vector3());
    const delta = c.clone().sub(this.orbita.target);
    this.orbita.target.copy(c);
    this.camaraTaller.position.add(delta);
    this.orbita.update();
  }

  /** Gira la cámara del taller con el teclado (ejes de -1 a 1). */
  girarOrbita(dx: number, dy: number, dt: number): void {
    if (dx === 0 && dy === 0) return;
    const off = this.camaraTaller.position.clone().sub(this.orbita.target);
    off.applyAxisAngle(new Vector3(0, 1, 0), -dx * dt * 1.8);
    const lado = new Vector3().crossVectors(off, new Vector3(0, 1, 0)).normalize();
    const nuevo = off.clone().applyAxisAngle(lado, dy * dt * 1.2);
    const polar = nuevo.angleTo(new Vector3(0, 1, 0));
    if (polar > 0.15 && polar < Math.PI * 0.49) off.copy(nuevo);
    this.camaraTaller.position.copy(this.orbita.target).add(off);
    this.orbita.update();
  }

  private ndc(x: number, y: number): Vector2 {
    const r = this.lienzo.getBoundingClientRect();
    return new Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
  }

  /** Qué pieza hay bajo el cursor o el dedo (raycast de selección). */
  raycastPiezas(x: number, y: number): Impacto | null {
    this.raycaster.setFromCamera(this.ndc(x, y), this.camaraTaller);
    const hits = this.raycaster.intersectObjects([...this.mallas.values()], false);
    const h = hits[0];
    if (!h || !h.face) return null;
    const m = h.object as Mesh;
    const normal = h.face.normal.clone().applyQuaternion(m.quaternion).normalize();
    return { pieza: m.userData.uid as Uid, punto: h.point.clone(), normal };
  }

  raycastSuelo(x: number, y: number): Vector3 | null {
    this.raycaster.setFromCamera(this.ndc(x, y), this.camaraTaller);
    return this.raycaster.ray.intersectPlane(this.planoSuelo, new Vector3());
  }

  /** Posición en pantalla (px del documento) de un punto del vehículo en el taller. */
  aPantalla(p: Vec3 | Vector3): { x: number; y: number } {
    const v = Array.isArray(p) ? new Vector3(...p) : p.clone();
    v.project(this.camaraTaller);
    const r = this.lienzo.getBoundingClientRect();
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
  }

  // ——— Manejo ———

  /** Pasa al modo manejo: una malla por pieza, colgada del grupo de su cuerpo físico. */
  entrarManejo(grafo: GrafoVehiculo, def: BuscarDef, cuerpoDe: (uid: Uid) => number | undefined): void {
    this.modo = 'manejo';
    this.grupoTaller.visible = false;
    this.cables.visible = false;
    this.rejilla.visible = false;
    this.vaciar(this.fantasma);
    this.vaciar(this.marcadores);
    this.vaciar(this.controles);
    this.vaciar(this.grupoManejo);
    this.gruposCuerpo.clear();
    for (const p of grafo.piezas) {
      const id = cuerpoDe(p.uid);
      if (id === undefined) continue;
      let g = this.gruposCuerpo.get(id);
      if (!g) {
        g = new Group();
        this.gruposCuerpo.set(id, g);
        this.grupoManejo.add(g);
      }
      const m = this.mallaPieza(p, def(p.tipo), {});
      g.add(m, this.contorno(m));
    }
    this.seguimiento.reiniciar(tienePropulsor(grafo, def));
    this.camaraManejo.position.copy(this.seguimiento.posicion);
  }

  moverCuerpo(id: number, posicion: Vector3, rotacion: Quaternion): void {
    const g = this.gruposCuerpo.get(id);
    if (!g) return;
    g.position.copy(posicion);
    g.quaternion.copy(rotacion);
  }

  /**
   * Cámara de persecución. Carro: detrás y arriba del chasis, siguiendo su rumbo. Con propulsor: se aleja con la velocidad y la
   * altitud y mira hacia arriba al subir, sin perder el vehículo (`camara-seguimiento.ts`).
   */
  seguir(posicion: Vector3, rotacion: Quaternion, dt: number, alinear = false): void {
    this.seguimiento.actualizar(posicion, rotacion, dt, alinear);
    this.camaraManejo.position.copy(this.seguimiento.posicion);
    this.camaraManejo.lookAt(this.seguimiento.mira);
  }

  salirManejo(): void {
    this.modo = 'taller';
    this.vaciar(this.grupoManejo);
    this.gruposCuerpo.clear();
    this.grupoTaller.visible = true;
    this.cables.visible = true;
    this.rejilla.visible = true;
  }

  /** El color del cielo a la altitud de ahora. Llega con suavidad (`cielo.ts`); `inmediato` lo pone de golpe (arranque). */
  fijarCielo(color: string, inmediato = false): void {
    this.cielo.fijar(color, inmediato);
  }

  dibujar(): void {
    const t0 = performance.now();
    this.cielo.avanzar(this.ultimoDibujoMs === 0 ? 0 : Math.min(0.25, (t0 - this.ultimoDibujoMs) / 1000));
    this.ultimoDibujoMs = t0;
    if (this.modo === 'taller') this.orbita.update();
    this.renderer.render(this.scene, this.modo === 'taller' ? this.camaraTaller : this.camaraManejo);
    this.tiempoCuadroMs = performance.now() - t0;
  }

  /** Miniatura del taller como data URL, para la lista de planos. */
  miniatura(ancho = 192, alto = 120): string | null {
    try {
      this.vaciar(this.fantasma);
      this.vaciar(this.marcadores);
      this.vaciar(this.controles);
      this.renderer.render(this.scene, this.camaraTaller);
      const c = document.createElement('canvas');
      c.width = ancho;
      c.height = alto;
      const ctx = c.getContext('2d');
      if (!ctx) return null;
      const src = this.renderer.domElement;
      const escala = Math.max(ancho / src.width, alto / src.height);
      const w = src.width * escala;
      const h = src.height * escala;
      ctx.drawImage(src, (ancho - w) / 2, (alto - h) / 2, w, h);
      return c.toDataURL('image/png');
    } catch {
      return null;
    }
  }
}
