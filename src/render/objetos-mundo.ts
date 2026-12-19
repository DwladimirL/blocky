// Nodo `render-escena` (F12, BL-T12-MODO): el dibujo de los objetos que arma el jugador (`BL/diseno/contratos/ObjetosMundo.md`): los sueltos
// (`--objeto-suelto` con flejes cruzados y sombra de contacto), el empujador (`--piece-mechanism` con tres rayas `accent` y su recorrido discontinuo con
// discos A, B… `joint-free`) y la cinta del mundo (lona y chevrones del sentido). Sirve al modo «Escenario» (elementos quietos, el elegido con contorno
// `accent`, el fantasma `ghost-valid`) y a la prueba (`ponerPoses` con `ObjetosMundo.poses()` de `src/fisica/objetos.ts`). Los textos de los avisos de los
// objetos (A4, A5, A7 de `AvisosInteraccion.md`) y de la placa del objeto tocado salen de funciones puras de aquí, que se prueban en Node.
import {
  Box3,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  EdgesGeometry,
  Float32BufferAttribute,
  Group,
  LineBasicMaterial,
  LineDashedMaterial,
  LineSegments,
  Line,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  SphereGeometry,
  Vector3,
  type Material,
  type Object3D,
  type Scene,
  type Texture,
} from 'three';
import type { Vec3 } from '../contratos/comunes';
import type { ElementoMundo } from '../contratos/mundo';
import type { AvisoObjeto, EventoObjeto, PoseObjeto } from '../fisica/objetos';
import { fichaDe, letraPunto, medidasRecorrido, nombreElemento } from '../escenarios/editor-escenario';

/** Los tokens que usa el dibujo (`ObjetosMundo.md` § Tokens), con su valor de `tokens.css` por si no hay documento (Node). */
export const TOKENS_OBJETOS = {
  suelto: ['--objeto-suelto', '#c0884a'],
  contorno: ['--world-outline', '#1a2026'],
  mecanismo: ['--piece-mechanism', '#5b4fc4'],
  acento: ['--accent', '#f2b705'],
  punto: ['--joint-free', '#f2b705'],
  fantasma: ['--ghost-valid', '#1fa187'],
  rueda: ['--piece-wheel', '#3a4046'],
} as const;

function token([nombre, porDefecto]: readonly [string, string]): string {
  if (typeof document === 'undefined') return porDefecto;
  const v = getComputedStyle(document.documentElement).getPropertyValue(nombre).trim();
  return v || porDefecto;
}

/** Cómo se dibuja un elemento: su forma de malla, medidas y marca (flejes, rayas, chevrones). Pura. */
export interface FormaDibujo {
  malla: 'caja' | 'esfera' | 'cilindro';
  medidas: Vec3;
  marca: 'flejes' | 'rayas' | 'chevrones';
  /** Sombra de contacto en el suelo: solo lo que se puede mover suelto. */
  sombra: boolean;
}

export function formaDibujo(e: ElementoMundo): FormaDibujo {
  const malla = e.tipo === 'suelto' ? (e.forma ?? 'caja') : 'caja';
  const marca = e.tipo === 'suelto' ? 'flejes' : e.tipo === 'cinematico' ? 'rayas' : 'chevrones';
  return { malla, medidas: [...e.medidas] as Vec3, marca, sombra: e.tipo === 'suelto' };
}

// — Textos de la placa y de los avisos (puros) —

const fmt = (x: number, d = 1) => x.toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d });

/** El nombre corto con su número entre los de su ficha: «Caja 3», «Pelota 1», «Empujador 2». */
export function nombreConNumero(id: string, elementos: readonly ElementoMundo[]): string {
  const e = elementos.find((x) => x.id === id);
  if (!e) return 'Un objeto';
  const f = fichaDe(e);
  const n = elementos.filter((x) => fichaDe(x) === f).findIndex((x) => x.id === id) + 1;
  const corto = { caja: 'La caja', pelota: 'La pelota', cinta: 'La cinta', empujador: 'El empujador' }[f];
  return `${corto} ${n}`;
}

/** La placa del objeto tocado en la prueba (O2, O3): «Caja suelta · 20 kg · 1,2 m/s ▸» o «Empujador · 0,5 m/s ▸ · va y vuelve, A → B 4,0 m». */
export function textoPlacaObjeto(e: ElementoMundo, velocidadMs: number | null = null): string {
  if (e.tipo === 'cinematico' && e.recorrido) {
    const m = medidasRecorrido(e)!;
    const ultima = letraPunto(e.recorrido.puntos.length - 1);
    return `Empujador · ${fmt(e.recorrido.velocidadMs)} m/s ▸ · ${e.recorrido.vaiven ? 'va y vuelve' : 'da la vuelta'}, A → ${ultima} ${fmt(m.largoM)} m`;
  }
  if (e.tipo === 'cinta') return `Cinta · ${fmt(Math.abs(e.cinta?.velocidadMs ?? 0))} m/s ${(e.cinta?.velocidadMs ?? 0) < 0 ? '◂' : '▸'} · ${fmt(e.medidas[2])} m`;
  const v = velocidadMs === null ? '— m/s (sin probar)' : `${fmt(velocidadMs)} m/s ▸`;
  return `${nombreElemento(e)} · ${fmt(e.masaKg ?? 0, (e.masaKg ?? 0) >= 10 ? 0 : 1)} kg · ${v} · fricción ${fmt(e.friccion, 2)}`;
}

/** La leyenda de la primera prueba con objetos (`ObjetosMundo.md`). */
export const LEYENDA_OBJETOS = 'Café con flejes: se empuja · Morado con rayas: empujador';

/** Un aviso de F12 para la banda (`AvisosInteraccion.md`): tipo (el `data-tipo`), título, cifra y qué hacer. */
export interface AvisoBanda {
  tipo: 'cayo-fuera' | 'aparecia-dentro' | 'fps-sueltos' | 'cinta-no-arrastra' | 'rebota-de-mas' | 'cinta-quieta' | 'mal-armado';
  /** La clave para no repetirlo en la misma prueba (`un-aviso.ts`). */
  clave: string;
  titulo: string;
  cifra: string;
  queHacer: string;
  /** El objeto que lo causa (para la insignia «!»), si lo hay. */
  id?: string;
}

/**
 * El aviso de banda de un `AvisoObjeto` de la física (A5 cayó fuera, A7 aparecía dentro; «no aparece» y «mal armado» también).
 * La cifra de la subida se lee del texto del aviso (`subió 0,4 m`); con los eventos de BL-T12-AVISOS, mejor `avisoDeEvento`. Pura.
 */
export function avisoDeObjeto(a: AvisoObjeto, elementos: readonly ElementoMundo[]): AvisoBanda {
  const quien = nombreConNumero(a.id, elementos);
  const clave = `${a.motivo}:${a.id}`;
  switch (a.motivo) {
    case 'cayo-fuera':
      return {
        tipo: 'cayo-fuera',
        clave,
        id: a.id,
        titulo: `${quien} cayó fuera del mundo.`,
        cifra: 'Se quitó de esta prueba y vuelve al reiniciar.',
        queHacer: 'Reinicia la prueba, o aléjala del borde en el modo Escenario.',
      };
    case 'subido': {
      const m = /subi[óo]\s+([\d.,]+)\s*m/.exec(a.texto);
      const sube = m ? `${m[1]} m` : 'un poco';
      return {
        tipo: 'aparecia-dentro',
        clave,
        id: a.id,
        titulo: `${quien} aparecía dentro de otro.`,
        cifra: `Se subió ${sube} hasta quedar libre.`,
        queHacer: 'Muévela fuera de lo que la tapa en el modo Escenario.',
      };
    }
    case 'no-aparece':
      return {
        tipo: 'aparecia-dentro',
        clave,
        id: a.id,
        titulo: `${quien} no aparece: está dentro de otro.`,
        cifra: 'No hay sitio libre encima en 5 m.',
        queHacer: 'Muévela a un lugar libre en el modo Escenario.',
      };
    case 'mal-armado':
      return {
        tipo: 'mal-armado',
        clave,
        id: a.id,
        titulo: `${quien} no aparece: venía mal armada.`,
        cifra: a.texto.replace(/^[^:]*:\s*/, ''),
        queHacer: 'Ábrela en el modo Escenario y ajústala, o quítala.',
      };
  }
}

/** El aviso de banda de un `EventoObjeto` de la física (BL-T12-AVISOS: título, cifra y «Qué hacer» ya escritos). Pura. */
export function avisoDeEvento(ev: EventoObjeto): AvisoBanda {
  const id = 'id' in ev ? ev.id : undefined;
  return { tipo: ev.tipo, clave: `${ev.tipo}:${id ?? ''}`, titulo: ev.titulo, cifra: ev.cifra, queHacer: ev.queHacer, ...(id ? { id } : {}) };
}

/** A6 «La cinta está quieta en esta versión.» (`AvisosInteraccion.md`): la prueba sin `?f12` con una Cinta en el vehículo (D-108). Pura. */
export function avisoCintaQuieta(): AvisoBanda {
  return {
    tipo: 'cinta-quieta',
    clave: 'cinta-quieta',
    titulo: 'La cinta está quieta en esta versión.',
    cifra: 'La interacción (F12) está apagada: la cinta choca pero no mueve nada.',
    queHacer: 'Abre el juego con ?f12 para verla moverse (hasta que F12 salga para todos).',
  };
}

/** Sueltos desde los que la fluidez baja se achaca a ellos (umbral propuesto; el tope lo mide BL-F12-VIVO, `TODO(spec)`). */
export const SUELTOS_AVISO_FPS = 10;

/** A4 «Fluidez baja: 42 FPS con 40 objetos sueltos.» si los FPS están bajo la meta y hay al menos `SUELTOS_AVISO_FPS` sueltos; null si no. Pura. */
export function avisoFpsSueltos(fps: number, sueltos: number, metaFps = 60): AvisoBanda | null {
  if (!(fps < metaFps) || sueltos < SUELTOS_AVISO_FPS) return null;
  return {
    tipo: 'fps-sueltos',
    clave: 'fps-sueltos',
    titulo: `Fluidez baja: ${Math.round(fps)} FPS con ${sueltos} objetos sueltos.`,
    cifra: 'Cada objeto suelto suma cálculo en cada paso.',
    queHacer: 'Quita sueltos en el modo Escenario o reinicia.',
  };
}

// — Texturas de marca (solo con documento) —

function texturaFlejes(fondo: string, linea: string): Texture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  if (!g) return null;
  g.fillStyle = fondo;
  g.fillRect(0, 0, 64, 64);
  g.strokeStyle = linea;
  g.lineWidth = 6;
  g.beginPath();
  g.moveTo(4, 4);
  g.lineTo(60, 60);
  g.moveTo(60, 4);
  g.lineTo(4, 60);
  g.stroke();
  g.lineWidth = 3;
  g.strokeRect(1.5, 1.5, 61, 61);
  return new CanvasTexture(c);
}

function texturaRayas(fondo: string, raya: string): Texture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  if (!g) return null;
  g.fillStyle = fondo;
  g.fillRect(0, 0, 64, 64);
  g.strokeStyle = raya;
  g.lineWidth = 7;
  for (const k of [-24, 8, 40]) {
    g.beginPath();
    g.moveTo(k, 64);
    g.lineTo(k + 40, 0);
    g.stroke();
  }
  return new CanvasTexture(c);
}

function texturaChevrones(fondo: string, chevron: string): Texture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d');
  if (!g) return null;
  g.fillStyle = fondo;
  g.fillRect(0, 0, 64, 64);
  g.strokeStyle = chevron;
  g.lineWidth = 6;
  g.beginPath();
  // Chevrón que apunta a +V de la textura (al +Z local de la cinta).
  g.moveTo(12, 44);
  g.lineTo(32, 20);
  g.lineTo(52, 44);
  g.stroke();
  return new CanvasTexture(c);
}

const RAD = Math.PI / 180;

/** Lo dibujado de un elemento: el grupo (se mueve con la pose) y su recorrido (quieto, en el mundo). */
interface Dibujado {
  grupo: Group;
  recorrido: Group | null;
  firma: string;
}

/**
 * El dibujo de los objetos del escenario. `dibujar` los arma desde los elementos (se llama al cambiar el escenario); `ponerPoses` los mueve en la prueba;
 * `marcar` pone el contorno `accent` del elegido. Un grupo por elemento con `userData.idElemento` y `name` `bl-suelto` / `bl-cinematico` / `bl-cinta`.
 */
export class DibujoObjetosMundo {
  readonly raiz = new Group();
  private readonly dibujados = new Map<string, Dibujado>();
  private fantasma: Group | null = null;
  private elegido: string | null = null;
  private readonly mats: Record<'suelto' | 'cinematico' | 'cinta' | 'sombra' | 'fantasma', Material>;
  private readonly matContorno: LineBasicMaterial;
  private readonly matElegido: LineBasicMaterial;
  private readonly matRecorrido: LineDashedMaterial;
  private readonly matPunto: MeshBasicMaterial;
  private readonly matPuntoElegido: MeshBasicMaterial;

  constructor(scene: Scene | Object3D) {
    this.raiz.name = 'bl-objetos-mundo';
    scene.add(this.raiz);
    const suelto = token(TOKENS_OBJETOS.suelto);
    const contorno = token(TOKENS_OBJETOS.contorno);
    const mec = token(TOKENS_OBJETOS.mecanismo);
    const acento = token(TOKENS_OBJETOS.acento);
    const lona = token(TOKENS_OBJETOS.rueda);
    const tex = (t: Texture | null, color: string) => (t ? new MeshLambertMaterial({ map: t }) : new MeshLambertMaterial({ color: new Color(color) }));
    this.mats = {
      suelto: tex(texturaFlejes(suelto, contorno), suelto),
      cinematico: tex(texturaRayas(mec, acento), mec),
      cinta: tex(texturaChevrones(lona, acento), lona),
      sombra: new MeshBasicMaterial({ color: new Color(contorno), transparent: true, opacity: 0.28, depthWrite: false }),
      fantasma: new MeshBasicMaterial({ color: new Color(token(TOKENS_OBJETOS.fantasma)), transparent: true, opacity: 0.45, depthWrite: false }),
    };
    this.matContorno = new LineBasicMaterial({ color: new Color(contorno) });
    this.matElegido = new LineBasicMaterial({ color: new Color(acento), linewidth: 2, depthTest: false });
    this.matRecorrido = new LineDashedMaterial({ color: new Color(acento), dashSize: 0.3, gapSize: 0.2 });
    this.matPunto = new MeshBasicMaterial({ color: new Color(token(TOKENS_OBJETOS.punto)), side: DoubleSide });
    this.matPuntoElegido = new MeshBasicMaterial({ color: new Color(contorno), side: DoubleSide });
  }

  /** Cuántos objetos hay dibujados (para las pruebas). */
  get cuantos(): number {
    return this.dibujados.size;
  }

  mostrar(si: boolean): void {
    this.raiz.visible = si;
  }

  private mallaDe(e: ElementoMundo): Mesh {
    const f = formaDibujo(e);
    const [x, y, z] = f.medidas;
    const geo = f.malla === 'esfera' ? new SphereGeometry(x / 2, 20, 14) : f.malla === 'cilindro' ? new CylinderGeometry(x / 2, x / 2, y, 20) : new BoxGeometry(x, y, z);
    const mat = e.tipo === 'suelto' ? this.mats.suelto : e.tipo === 'cinematico' ? this.mats.cinematico : this.mats.cinta;
    const m = new Mesh(geo, mat);
    m.add(new LineSegments(new EdgesGeometry(geo, 30), this.matContorno));
    return m;
  }

  private armar(e: ElementoMundo): Dibujado {
    const grupo = new Group();
    grupo.name = e.tipo === 'suelto' ? 'bl-suelto' : e.tipo === 'cinematico' ? 'bl-cinematico' : 'bl-cinta';
    grupo.userData.idElemento = e.id;
    grupo.userData.forma = formaDibujo(e).malla;
    grupo.add(this.mallaDe(e));
    grupo.position.set(...e.posicion);
    grupo.rotation.set(e.rotacion[0] * RAD, e.rotacion[1] * RAD, e.rotacion[2] * RAD);
    let recorrido: Group | null = null;
    if (formaDibujo(e).sombra) {
      // Sombra de contacto: un disco oscuro en el suelo bajo el objeto (sigue la pose en X y Z, no gira).
      const s = new Mesh(new CircleGeometry(Math.max(e.medidas[0], e.medidas[2]) * 0.62, 24), this.mats.sombra);
      s.rotation.x = -Math.PI / 2;
      s.name = 'bl-sombra';
      s.renderOrder = -1;
      grupo.userData.sombra = s;
      this.raiz.add(s);
    }
    if (e.tipo === 'cinematico' && e.recorrido) recorrido = this.armarRecorrido(e, null);
    return { grupo, recorrido, firma: JSON.stringify(e) };
  }

  private armarRecorrido(e: ElementoMundo, puntoElegido: number | null): Group {
    const g = new Group();
    g.name = 'bl-recorrido';
    const ps = e.recorrido!.puntos;
    const pos: number[] = [];
    for (const p of ps) pos.push(p[0], 0.03, p[2]);
    if (!e.recorrido!.vaiven && ps.length > 2) pos.push(ps[0]![0], 0.03, ps[0]![2]);
    const geo = new BufferGeometry();
    geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
    const linea = new Line(geo, this.matRecorrido);
    linea.computeLineDistances();
    g.add(linea);
    ps.forEach((p, i) => {
      const disco = new Mesh(new CircleGeometry(0.22, 20), i === puntoElegido ? this.matPuntoElegido : this.matPunto);
      disco.rotation.x = -Math.PI / 2;
      disco.position.set(p[0], 0.04, p[2]);
      disco.userData.letra = letraPunto(i);
      g.add(disco);
    });
    this.raiz.add(g);
    return g;
  }

  private soltarDibujado(d: Dibujado): void {
    this.raiz.remove(d.grupo);
    const s = d.grupo.userData.sombra as Object3D | undefined;
    if (s) this.raiz.remove(s);
    if (d.recorrido) this.raiz.remove(d.recorrido);
    for (const o of [d.grupo, d.recorrido, s]) o?.traverse((x) => (x as Mesh).geometry?.dispose());
  }

  /** Arma (o rearma lo que cambió) desde los elementos del escenario, en su lugar de salida. `puntoElegido` resalta un punto del empujador elegido. */
  dibujar(elementos: readonly ElementoMundo[], elegido: string | null = this.elegido, puntoElegido: number | null = null): void {
    const vivos = new Set(elementos.map((e) => e.id));
    for (const [id, d] of this.dibujados) {
      if (!vivos.has(id)) {
        this.soltarDibujado(d);
        this.dibujados.delete(id);
      }
    }
    for (const e of elementos) {
      const firma = JSON.stringify(e);
      const d = this.dibujados.get(e.id);
      if (d && d.firma === firma && !(e.id === elegido && e.tipo === 'cinematico')) {
        this.posarSombra(d.grupo);
        continue;
      }
      if (d) this.soltarDibujado(d);
      const nuevo = this.armar(e);
      if (e.id === elegido && nuevo.recorrido) {
        this.raiz.remove(nuevo.recorrido);
        nuevo.recorrido = this.armarRecorrido(e, puntoElegido);
      }
      this.raiz.add(nuevo.grupo);
      this.posarSombra(nuevo.grupo);
      this.dibujados.set(e.id, nuevo);
    }
    this.marcar(elegido);
  }

  private posarSombra(g: Group): void {
    const s = g.userData.sombra as Object3D | undefined;
    if (s) s.position.set(g.position.x, 0.015, g.position.z);
  }

  /** El contorno `accent` del elegido (null quita el contorno). */
  marcar(id: string | null): void {
    this.elegido = id;
    for (const [k, d] of this.dibujados) {
      const malla = d.grupo.children[0] as Mesh;
      const borde = malla.children[0] as LineSegments;
      borde.material = k === id ? this.matElegido : this.matContorno;
      borde.renderOrder = k === id ? 10 : 0;
    }
  }

  /** El fantasma de la ficha elegida (`ghost-valid`), o null para quitarlo. */
  mostrarFantasma(e: ElementoMundo | null): void {
    if (this.fantasma) {
      this.raiz.remove(this.fantasma);
      this.fantasma.traverse((x) => (x as Mesh).geometry?.dispose());
      this.fantasma = null;
    }
    if (!e) return;
    const m = this.mallaDe(e);
    m.material = this.mats.fantasma;
    const g = new Group();
    g.name = 'bl-fantasma-objeto';
    g.add(m);
    g.position.set(...e.posicion);
    g.rotation.set(e.rotacion[0] * RAD, e.rotacion[1] * RAD, e.rotacion[2] * RAD);
    this.fantasma = g;
    this.raiz.add(g);
  }

  /** En la prueba: mueve cada objeto a su pose (la física da posición y cuaternión). Uno que ya no viene (cayó fuera) se esconde hasta reiniciar. */
  ponerPoses(poses: readonly PoseObjeto[]): void {
    const vistos = new Set<string>();
    for (const p of poses) {
      const d = this.dibujados.get(p.id);
      if (!d) continue;
      vistos.add(p.id);
      d.grupo.visible = true;
      d.grupo.position.set(...p.posicion);
      d.grupo.quaternion.set(p.cuaternion.x, p.cuaternion.y, p.cuaternion.z, p.cuaternion.w);
      const s = d.grupo.userData.sombra as Object3D | undefined;
      if (s) {
        s.visible = true;
        this.posarSombra(d.grupo);
      }
    }
    for (const [id, d] of this.dibujados) {
      if (vistos.has(id) || d.grupo.name === 'bl-cinta') continue;
      d.grupo.visible = false;
      const s = d.grupo.userData.sombra as Object3D | undefined;
      if (s) s.visible = false;
    }
  }

  /** La caja de todo lo dibujado (para encuadrar la cámara); vacía sin objetos. */
  caja(): Box3 {
    const b = new Box3();
    for (const d of this.dibujados.values()) b.expandByObject(d.grupo);
    return b;
  }

  /** El centro en el mundo de un objeto dibujado (para la placa y los chips). */
  centro(id: string): Vector3 | null {
    const d = this.dibujados.get(id);
    return d ? d.grupo.getWorldPosition(new Vector3()) : null;
  }

  quitarTodo(): void {
    for (const d of this.dibujados.values()) this.soltarDibujado(d);
    this.dibujados.clear();
    this.mostrarFantasma(null);
  }
}
