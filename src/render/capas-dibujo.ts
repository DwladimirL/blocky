// Nodo `render-escena` (F7, BL-T7-CAPAS, `CapasAnalisis.md` y `TunelViento.md`): dibuja sobre la creación las capas de aire y de flujo y el túnel de viento.
// Solo dibuja lo que le llega con las formas del contrato (`CapaAire`, `CapaFlujo`): no calcula fuerzas ni caudales. No toca el grafo (D-11).
// Todo cuelga de un grupo propio que sigue al marco del vehículo (`Escena.matrizVehiculo`); con las capas apagadas el grupo queda vacío y fuera de la escena (criterio 7: costo cero).
// La capa de esfuerzo no dibuja objetos: pinta las mallas de las piezas (`Escena.pintarCapa`).
import {
  ArrowHelper,
  BufferGeometry,
  CanvasTexture,
  Color,
  Float32BufferAttribute,
  Group,
  Line,
  LineDashedMaterial,
  Matrix4,
  Points,
  PointsMaterial,
  Sprite,
  SpriteMaterial,
  Vector3,
  type Material,
  type Object3D,
} from 'three';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import type { Vec3 } from '../contratos/comunes';
import type { CapaAire, CapaFlujo } from '../contratos/vistas';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { GROSOR_FLUJO_PX, maximosPorUnidad, tercioCaudal, tramoAire, VELOCIDAD_FLUJO_MS, velocidadRayasAire } from './capas-tramos';
import type { Escena } from './escena';

function leerToken(nombre: string, porDefecto: string): string {
  if (typeof document === 'undefined') return porDefecto;
  const v = getComputedStyle(document.documentElement).getPropertyValue(`--${nombre}`).trim();
  return v || porDefecto;
}

/** Los colores de las capas, leídos de `src/estilo/tokens.css` (con el valor de BL-P5 de respaldo). */
function coloresCapas() {
  const c = (n: string, d: string) => new Color(leerToken(n, d));
  return {
    contorno: c('world-outline', '#1a2026'),
    aire: { 'aire-0': c('aire-0', '#f4f8fb'), 'aire-1': c('aire-1', '#7cc7e8'), 'aire-2': c('aire-2', '#0f86b0') } as Record<string, Color>,
    sust: c('force-lift', '#19a3c4'),
    arrastre: c('force-drag', '#6a7684'),
    ala: c('piece-wing', '#eef0ee'),
    comA: c('com-a', '#1a2026'),
    comB: c('com-b', '#f2b705'),
    cable: c('piece-cable', '#2e6fe0'),
    electrico: c('flujo-electrico', '#9fdcff'),
    combustible: c('flujo-combustible', '#ffb04d'),
    quieto: c('flujo-quieto', '#7b8894'),
    tinta: c('hud-ink', '#f4f6f7'),
  };
}

/** La curva con que la escena dibuja un cable (de la fuente al consumidor, por arriba): la misma que `Escena.construirTaller`. 17 puntos, marco del vehículo. */
export function curvaCable(a: Vec3, b: Vec3, puntos = 16): Vec3[] {
  const pa = new Vector3(...a);
  const pb = new Vector3(...b);
  const medio = pa.clone().add(pb).multiplyScalar(0.5);
  medio.y += 0.35;
  const r: Vec3[] = [];
  for (let i = 0; i <= puntos; i++) {
    const t = i / puntos;
    const q = pa.clone().multiplyScalar((1 - t) ** 2).add(medio.clone().multiplyScalar(2 * t * (1 - t))).add(pb.clone().multiplyScalar(t * t));
    r.push([q.x, q.y, q.z]);
  }
  return r;
}

/** Punto a la mitad (por largo) de una polilínea. */
export function mitadDe(puntos: readonly Vec3[]): Vec3 {
  if (puntos.length === 0) return [0, 0, 0];
  const largos: number[] = [0];
  for (let i = 1; i < puntos.length; i++) {
    const a = puntos[i - 1]!;
    const b = puntos[i]!;
    largos.push(largos[i - 1]! + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
  }
  const meta = largos[largos.length - 1]! / 2;
  for (let i = 1; i < puntos.length; i++) {
    if (largos[i]! >= meta) {
      const a = puntos[i - 1]!;
      const b = puntos[i]!;
      const tramo = largos[i]! - largos[i - 1]!;
      const t = tramo > 0 ? (meta - largos[i - 1]!) / tramo : 0;
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    }
  }
  return puntos[puntos.length - 1]!;
}

/** Un punto con texto que la interfaz pone sobre la escena (etiqueta HTML), en el marco del vehículo. */
export interface AnclaCapa {
  id: string;
  capa: 'aire' | 'flujo' | 'tunel';
  punto: Vec3;
}

interface LineaAnimada {
  material: LineMaterial;
  velocidad: number;
}

interface GotasAnimadas {
  puntos: Points;
  curva: Vec3[];
  largo: number;
  separacion: number;
  velocidad: number;
  fase: number;
}

/** Opciones del dibujo de aire. */
export interface OpcionesAire {
  /** Velocidad del aire en km/h (la del túnel o la real): fija lo rápido que corren las rayas. */
  kmh: number;
  /** Centro de masa en el marco del vehículo, si llega (dato opcional): se dibuja junto al de presión para comparar. */
  centroMasa: Vec3 | null;
  /** El túnel (solo en el taller): la caja del vehículo para poner los rieles arriba y abajo. null en la prueba. */
  tunel: { min: Vec3; max: Vec3 } | null;
}

export class DibujoCapas {
  /** El grupo de todas las capas de objetos; está en la escena solo si tiene algo. */
  readonly raiz = new Group();
  private aire = new Group();
  private flujo = new Group();
  private tunel = new Group();
  private animadas: LineaAnimada[] = [];
  private gotas: GotasAnimadas[] = [];
  private colores = coloresCapas();
  private texturaCp: CanvasTexture | null = null;
  private texturaCm: CanvasTexture | null = null;
  private texturaGota: CanvasTexture | null = null;
  private readonly matriz = new Matrix4();
  /** Dónde poner las etiquetas de texto (las pone la interfaz). */
  anclas: AnclaCapa[] = [];

  constructor(private readonly escena: Escena) {
    this.raiz.name = 'bl-capas';
    this.raiz.matrixAutoUpdate = false;
    this.raiz.add(this.aire, this.flujo, this.tunel);
  }

  /** Relee los colores (al cambiar de tema claro u oscuro). */
  releerColores(): void {
    this.colores = coloresCapas();
  }

  /** Cuántos objetos de capa hay en la escena (0 con todo apagado: criterio 7). */
  get objetos(): number {
    let n = 0;
    if (!this.raiz.parent) return 0;
    this.raiz.traverse((o) => {
      if (o !== this.raiz && o !== this.aire && o !== this.flujo && o !== this.tunel) n++;
    });
    return n;
  }

  // ——— Aire ———

  /** Dibuja la capa de aire (null la quita). */
  dibujarAire(capa: CapaAire | null, op: OpcionesAire): void {
    this.vaciar(this.aire);
    this.vaciar(this.tunel);
    this.animadas = this.animadas.filter((a) => a.material.userData.capa !== 'aire');
    this.anclas = this.anclas.filter((a) => a.capa === 'flujo');
    if (capa) {
      const vel = velocidadRayasAire(op.kmh);
      for (const l of capa.lineas) {
        if (l.puntos.length < 2) continue;
        const pos = l.puntos.flat();
        // Contorno de 1 px a cada lado (`world-outline`), y encima la línea de 2 px con rayas que corren con el viento.
        const fondo = this.linea(pos, this.colores.contorno, 4, false);
        fondo.renderOrder = 30;
        const color = this.linea(pos, this.colores.aire[tramoAire(l.desvio)]!, 2, true);
        color.renderOrder = 31;
        (color.material as LineMaterial).userData.capa = 'aire';
        this.animadas.push({ material: color.material as LineMaterial, velocidad: vel });
        this.aire.add(fondo, color);
      }
      if (capa.centroPresion) {
        const cp = new Vector3(...capa.centroPresion);
        const disco = this.disco('cp');
        disco.position.copy(cp);
        this.aire.add(disco);
        // Flechas de sustentación (arriba o abajo) y arrastre (hacia atrás, −Z: el viento entra de frente), con largo según la fuerza.
        const largo = (n: number) => Math.min(1.6, 0.35 + Math.abs(n) / 120);
        if (Math.abs(capa.sustentacionN) >= 0.05) {
          const f = this.flecha(new Vector3(0, Math.sign(capa.sustentacionN), 0), cp, largo(capa.sustentacionN), this.colores.sust);
          this.aire.add(f);
          this.anclas.push({ id: 'sust', capa: 'aire', punto: [cp.x, cp.y + Math.sign(capa.sustentacionN) * (largo(capa.sustentacionN) + 0.12), cp.z] });
        }
        if (Math.abs(capa.arrastreN) >= 0.05) {
          const f = this.flecha(new Vector3(0, 0, -Math.sign(capa.arrastreN)), cp, largo(capa.arrastreN), this.colores.arrastre);
          this.aire.add(f);
          this.anclas.push({ id: 'arrastre', capa: 'aire', punto: [cp.x, cp.y, cp.z - Math.sign(capa.arrastreN) * (largo(capa.arrastreN) + 0.15)] });
        }
        this.anclas.push({ id: 'cp', capa: 'aire', punto: [cp.x, cp.y, cp.z] });
      }
      if (op.centroMasa) {
        const cm = this.disco('cm');
        cm.position.set(...op.centroMasa);
        this.aire.add(cm);
      }
    }
    if (capa && op.tunel) this.dibujarTunel(op.tunel);
    this.enEscena();
  }

  private dibujarTunel(caja: { min: Vec3; max: Vec3 }): void {
    const [x0, y0, z0] = caja.min;
    const [x1, y1, z1] = caja.max;
    const cx = (x0 + x1) / 2;
    const zEntrada = z1 + 1.2;
    const zSalida = z0 - 1.2;
    for (const y of [y1 + 0.5, Math.max(0.02, y0 - 0.15)]) {
      const geo = new BufferGeometry();
      geo.setAttribute('position', new Float32BufferAttribute([cx, y, zEntrada, cx, y, zSalida], 3));
      const l = new Line(geo, new LineDashedMaterial({ color: this.colores.contorno, dashSize: 0.18, gapSize: 0.12, transparent: true, opacity: 0.5 }));
      l.computeLineDistances();
      this.tunel.add(l);
    }
    this.anclas.push({ id: 'tunel', capa: 'tunel', punto: [cx, y1 + 0.5, zEntrada] });
  }

  // ——— Flujo ———

  /** Dibuja la capa de flujo sobre los cables del grafo (null la quita). Los tramos sin cable en el grafo no se dibujan. */
  dibujarFlujo(capa: CapaFlujo | null, grafo: GrafoVehiculo): void {
    this.vaciar(this.flujo);
    this.animadas = this.animadas.filter((a) => a.material.userData.capa !== 'flujo');
    this.gotas = [];
    this.anclas = this.anclas.filter((a) => a.capa !== 'flujo');
    if (capa) {
      const maximos = maximosPorUnidad(capa.tramos);
      const fuentes = new Set<string>();
      for (const t of capa.tramos) {
        const a = grafo.piezas.find((p) => p.uid === t.desde);
        const b = grafo.piezas.find((p) => p.uid === t.hasta);
        if (!a || !b) continue;
        const curva = curvaCable(a.posicion, b.posicion);
        const pos = curva.flat();
        const tercio = tercioCaudal(t.caudal, maximos[t.unidad]);
        if (tercio === 0) {
          // Quieto: el cable en gris con rayas fijas `hud-ink` (nunca solo el gris).
          this.flujo.add(this.linea(pos, this.colores.quieto, 4, false));
          const rayas = this.linea(pos, this.colores.tinta, 2, true);
          rayas.renderOrder = 32;
          this.flujo.add(rayas);
        } else if (t.unidad === 'W') {
          // Eléctrico: rayas sobre el cable `piece-cable`, más gruesas y más rápidas con más caudal.
          const base = this.linea(pos, this.colores.cable, GROSOR_FLUJO_PX[tercio] + 2, false);
          base.renderOrder = 30;
          const rayas = this.linea(pos, this.colores.electrico, GROSOR_FLUJO_PX[tercio], true, 0.12, 0.06);
          rayas.renderOrder = 31;
          (rayas.material as LineMaterial).userData.capa = 'flujo';
          this.animadas.push({ material: rayas.material as LineMaterial, velocidad: VELOCIDAD_FLUJO_MS[tercio] });
          this.flujo.add(base, rayas);
        } else {
          // Combustible: gotas redondas con borde que viajan por el cable.
          const base = this.linea(pos, this.colores.contorno, 2, false);
          base.renderOrder = 30;
          this.flujo.add(base);
          const largo = largoDe(curva);
          const separacion = 0.12;
          const n = Math.max(2, Math.floor(largo / separacion));
          const geo = new BufferGeometry();
          geo.setAttribute('position', new Float32BufferAttribute(new Array(n * 3).fill(0), 3));
          const mat = new PointsMaterial({ size: 6 + 2 * tercio, sizeAttenuation: false, map: this.gota(), transparent: true, depthTest: false, color: this.colores.combustible });
          const pts = new Points(geo, mat);
          pts.renderOrder = 32;
          const g: GotasAnimadas = { puntos: pts, curva, largo, separacion: largo / n, velocidad: VELOCIDAD_FLUJO_MS[tercio], fase: 0 };
          this.colocarGotas(g);
          this.gotas.push(g);
          this.flujo.add(pts);
        }
        this.anclas.push({ id: `cable:${t.cable}`, capa: 'flujo', punto: mitadDe(curva) });
        if (!fuentes.has(t.desde)) {
          fuentes.add(t.desde);
          this.anclas.push({ id: `fuente:${t.desde}`, capa: 'flujo', punto: [a.posicion[0], a.posicion[1] + 0.45, a.posicion[2]] });
        }
      }
    }
    this.enEscena();
  }

  // ——— Cada cuadro ———

  /** Sigue al vehículo y hace correr rayas y gotas `dtS` segundos (con `animar` false quedan quietas: movimiento reducido o fluidez baja). */
  avanzar(dtS: number, animar: { aire: boolean; flujo: boolean }): void {
    if (!this.raiz.parent) return;
    this.escena.matrizVehiculo(this.matriz);
    this.raiz.matrix.copy(this.matriz);
    this.raiz.matrixWorldNeedsUpdate = true;
    const dt = Math.min(0.1, Math.max(0, dtS));
    for (const a of this.animadas) {
      const capa = a.material.userData.capa as 'aire' | 'flujo';
      if (!animar[capa]) continue;
      // El dash avanza en la dirección del recorrido (del viento de frente hacia atrás; de la fuente al consumidor).
      a.material.dashOffset -= a.velocidad * dt;
    }
    if (animar.flujo) {
      for (const g of this.gotas) {
        g.fase = (g.fase + g.velocidad * dt) % g.separacion;
        this.colocarGotas(g);
      }
    }
  }

  /** Quita todo y saca el grupo de la escena. */
  vaciarTodo(): void {
    this.vaciar(this.aire);
    this.vaciar(this.flujo);
    this.vaciar(this.tunel);
    this.animadas = [];
    this.gotas = [];
    this.anclas = [];
    this.enEscena();
  }

  /** Pone el grupo en la escena solo si tiene algo (con todo apagado no queda nada que recorrer al dibujar). */
  private enEscena(): void {
    const hay = this.aire.children.length + this.flujo.children.length + this.tunel.children.length > 0;
    if (hay && !this.raiz.parent) this.escena.scene.add(this.raiz);
    if (!hay && this.raiz.parent) this.raiz.parent.remove(this.raiz);
    if (hay) {
      this.escena.matrizVehiculo(this.matriz);
      this.raiz.matrix.copy(this.matriz);
      this.raiz.matrixWorldNeedsUpdate = true;
    }
  }

  private colocarGotas(g: GotasAnimadas): void {
    const attr = g.puntos.geometry.getAttribute('position') as Float32BufferAttribute;
    for (let i = 0; i < attr.count; i++) {
      const d = (i * g.separacion + g.fase) % g.largo;
      const p = puntoA(g.curva, d);
      attr.setXYZ(i, p[0], p[1], p[2]);
    }
    attr.needsUpdate = true;
  }

  private linea(pos: number[], color: Color, anchoPx: number, rayada: boolean, raya = 0.35, hueco = 0.1): Line2 {
    const geo = new LineGeometry();
    geo.setPositions(pos);
    const mat = new LineMaterial({ color: color.getHex(), linewidth: anchoPx, worldUnits: false, dashed: rayada, dashSize: raya, gapSize: hueco, depthTest: false, transparent: true });
    const l = new Line2(geo, mat);
    if (rayada) l.computeLineDistances();
    return l;
  }

  private flecha(dir: Vector3, desde: Vector3, largo: number, color: Color): ArrowHelper {
    const f = new ArrowHelper(dir, desde, largo, color.getHex(), Math.min(0.2, largo * 0.3), 0.12);
    f.renderOrder = 33;
    f.traverse((o) => {
      const m = (o as unknown as { material?: Material }).material;
      if (m) {
        m.depthTest = false;
        m.transparent = true;
      }
    });
    return f;
  }

  /** El disco de un centro: de presión (cuartos `force-lift`/`piece-wing`) o de masa (cuartos `com-a`/`com-b`), con contorno. */
  private disco(tipo: 'cp' | 'cm'): Sprite {
    const existente = tipo === 'cp' ? this.texturaCp : this.texturaCm;
    let tex = existente;
    if (!tex) {
      const [a, b] = tipo === 'cp' ? [this.colores.sust, this.colores.ala] : [this.colores.comA, this.colores.comB];
      tex = texturaCuartos(a, b, this.colores.contorno);
      if (tipo === 'cp') this.texturaCp = tex;
      else this.texturaCm = tex;
    }
    const s = new Sprite(new SpriteMaterial({ map: tex, depthTest: false, transparent: true, sizeAttenuation: false }));
    // Unos 14 px de diámetro (más que el contorno): `sizeAttenuation` false mide en fracción del alto de la vista.
    s.scale.setScalar(0.045);
    s.renderOrder = 34;
    s.userData.centro = tipo;
    return s;
  }

  private gota(): CanvasTexture | null {
    if (this.texturaGota || typeof document === 'undefined') return this.texturaGota;
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    const g = c.getContext('2d');
    if (g) {
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.arc(16, 16, 12, 0, Math.PI * 2);
      g.fill();
      g.lineWidth = 3;
      g.strokeStyle = `#${this.colores.contorno.getHexString()}`;
      g.stroke();
    }
    this.texturaGota = new CanvasTexture(c);
    return this.texturaGota;
  }

  private vaciar(g: Group): void {
    g.traverse((o: Object3D) => {
      const m = o as unknown as { geometry?: BufferGeometry; material?: Material | Material[] };
      if (o === g) return;
      m.geometry?.dispose();
      const mat = m.material;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else mat?.dispose();
    });
    g.clear();
  }
}

function texturaCuartos(a: Color, b: Color, borde: Color): CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  if (g) {
    for (let i = 0; i < 4; i++) {
      g.fillStyle = `#${(i % 2 ? b : a).getHexString()}`;
      g.beginPath();
      g.moveTo(32, 32);
      g.arc(32, 32, 28, (i * Math.PI) / 2, ((i + 1) * Math.PI) / 2);
      g.closePath();
      g.fill();
    }
    g.lineWidth = 4;
    g.strokeStyle = `#${borde.getHexString()}`;
    g.beginPath();
    g.arc(32, 32, 28, 0, Math.PI * 2);
    g.stroke();
  }
  return new CanvasTexture(c);
}

function largoDe(p: readonly Vec3[]): number {
  let s = 0;
  for (let i = 1; i < p.length; i++) s += Math.hypot(p[i]![0] - p[i - 1]![0], p[i]![1] - p[i - 1]![1], p[i]![2] - p[i - 1]![2]);
  return s;
}

/** El punto a `d` metros del comienzo de una polilínea. */
export function puntoA(p: readonly Vec3[], d: number): Vec3 {
  let resto = Math.max(0, d);
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1]!;
    const b = p[i]!;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    if (resto <= l || i === p.length - 1) {
      const t = l > 0 ? Math.min(1, resto / l) : 0;
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    }
    resto -= l;
  }
  return p[0] ?? [0, 0, 0];
}
