// Nodo `render-escena` · gizmo de transformación unificado (F9, D-82, `Gizmo.md`).
// El editor escribe `EstadoGizmo` (src/contratos/seleccion.ts); aquí solo se lee y se dibuja como una capa SVG sobre el lienzo, de tamaño fijo en pantalla.
// Lo puro (disposición de las asas, qué asa hay bajo el puntero, de arrastre a metros o grados) se prueba en Node; `CapaGizmo` lo pone en el documento.
import { Euler, Quaternion, Vector3, type Camera } from 'three';
import type { Vec3 } from '../contratos/comunes';
import {
  ASAS_GIZMO,
  ASAS_OPERACION,
  RADIO_GIZMO_MIN_PX,
  type AsaGizmo,
  type EjeEnPantalla,
  type EjeGizmo,
  type EstadoGizmo,
  type IdAsa,
  type ObjetivoGizmo,
} from '../contratos/seleccion';

/** Lado de la zona de toque de cada asa (`--touch-min`, 44 px) y separación mínima entre los centros de dos asas (`Gizmo.md` § Forma). */
export const TOQUE_ASA_PX = 44;
/** Los anillos van a esta fracción del radio, en arcos de ±34° (`Gizmo.md` § Forma). */
export const FRACCION_ANILLO = 0.72;
export const MEDIO_ARCO_GRADOS = 34;
/** Un eje cuya punta en pantalla mide menos que esta fracción del eje más largo «mira a la cámara»: su flecha y su cubo se esconden (TODO(spec) de `Gizmo.md`, como en Blender y Unity). */
export const FRACCION_EJE_ESCONDIDO = 0.25;
/** Radios de los tokens cuando no hay documento (Node): los mismos de `src/estilo/tokens.css`. */
const RADIO_RATON_POR_DEFECTO = 112;
const RADIO_TACTIL_POR_DEFECTO = 128;

/** `operacion`: las asas N y B de Modelar (BL-T11-ASAS), una flecha por la dirección que da `EstadoGizmo.direccionAsa`, con su letra. */
export type FormaAsa = 'flecha' | 'cubo' | 'anillo' | 'disco' | 'operacion';

export interface Punto2 {
  x: number;
  y: number;
}

/** Un rectángulo de la pantalla en px (coordenadas del cliente, como `clientX`). */
export interface Marco {
  izquierda: number;
  arriba: number;
  derecha: number;
  abajo: number;
}

/** Un asa ya puesta en la pantalla: dónde va, si se ve, si está activa, apagada (al 30 % y sin toque) o con el foco del teclado. */
export interface AsaDibujada {
  id: IdAsa;
  forma: FormaAsa;
  eje: EjeGizmo | null;
  /** «+Z», «−Z», «⟲Y», «centro» (`data-k`). */
  clave: string;
  etiqueta: string;
  /** El color del eje como referencia a su token (`var(--eje-x)`); el disco usa `--accent`. */
  color: string;
  x: number;
  y: number;
  visible: boolean;
  /** Por qué no se ve un asa que lo elegido tiene: su eje mira a la cámara, chocaría con otra (menos de 44 px) o cae fuera del marco. */
  motivoOculta?: 'mira-camara' | 'muy-cerca' | 'fuera';
  activa: boolean;
  apagada: boolean;
  foco: boolean;
  /** Para un anillo: el arco (centro, radio y ángulos en grados de pantalla, 0 = derecha, + = sentido horario porque y crece hacia abajo). */
  arco?: { cx: number; cy: number; r: number; desdeGrados: number; hastaGrados: number };
}

/** Todo lo que hace falta para pintar el gizmo en un cuadro. */
export interface DibujoGizmo {
  objetivo: ObjetivoGizmo;
  centro: Punto2;
  radioPx: number;
  asas: AsaDibujada[];
  /** La clave del asa que se arrastra (`data-arrastra`), o null. */
  arrastra: string | null;
  choca: boolean;
  motivoChoque: string | null;
  lectura: string | null;
  /** Mientras se gira con un anillo: las marcas cada `pasoGrados` sobre su arco, en grados de pantalla. */
  marcasGiro: number[];
}

const COLOR_EJE: Record<EjeGizmo, string> = { x: 'var(--eje-x)', y: 'var(--eje-y)', z: 'var(--eje-z)' };

function formaDe(a: AsaGizmo): FormaAsa {
  if (a.id === 'asaN' || a.id === 'asaB') return 'operacion';
  if (a.eje === null) return 'disco';
  if (a.modo === 'girar') return 'anillo';
  return a.signo > 0 ? 'flecha' : 'cubo';
}

/**
 * El radio del gizmo en px: el del token (`--gizmo-r` con ratón, `--gizmo-r-tactil` con el dedo), achicado si la zona libre alrededor del centro no alcanza,
 * con piso `RADIO_GIZMO_MIN_PX` (80 px). Deja medio toque (22 px) entre la punta de un asa y el borde de la zona libre.
 */
export function radioGizmoPx(tactil: boolean, centro: Punto2, libre: Marco | null, radios: { raton: number; tactil: number } = { raton: RADIO_RATON_POR_DEFECTO, tactil: RADIO_TACTIL_POR_DEFECTO }): number {
  const r = tactil ? radios.tactil : radios.raton;
  if (!libre) return r;
  const cabe = Math.min(centro.x - libre.izquierda, libre.derecha - centro.x, centro.y - libre.arriba, libre.abajo - centro.y) - TOQUE_ASA_PX / 2;
  return Math.max(RADIO_GIZMO_MIN_PX, Math.min(r, Number.isFinite(cabe) ? cabe : r));
}

const gradosDe = (dx: number, dy: number) => (Math.atan2(dy, dx) * 180) / Math.PI;
const normalizar = (g: number) => ((g % 360) + 360) % 360;

/**
 * Dónde va cada asa visible para lo elegido. `ejes` es cómo se ven los tres ejes del gizmo en pantalla (px por m, y hacia arriba: `EjeEnPantalla`).
 * Flechas en la punta + de cada eje y cubos en la −, a `R` del centro; anillos en los tres huecos más grandes entre las puntas, a 0,72 `R`; el disco en el centro.
 * Ninguna asa queda a menos de 44 px de otra: si chocan, se esconde la de menos prioridad (disco, flechas, anillos y por último cubos).
 */
export function disponerGizmo(estado: EstadoGizmo, ejes: Record<EjeGizmo, EjeEnPantalla>, centro: Punto2, radioPx: number, marco: Marco | null = null): DibujoGizmo {
  const R = radioPx;
  const largo = (e: EjeGizmo) => Math.hypot(ejes[e].pantalla[0], ejes[e].pantalla[1]);
  const masLargo = Math.max(largo('x'), largo('y'), largo('z'), 1e-9);
  // Dirección de cada eje en la pantalla (y hacia abajo, como el documento).
  const dir = (e: EjeGizmo): Punto2 => {
    const l = largo(e);
    return l < 1e-9 ? { x: 0, y: 0 } : { x: ejes[e].pantalla[0] / l, y: -ejes[e].pantalla[1] / l };
  };
  const escondido = (e: EjeGizmo) => largo(e) < masLargo * FRACCION_EJE_ESCONDIDO;

  const enEstado = new Set(estado.asas);
  const base = (a: AsaGizmo, x: number, y: number): AsaDibujada => ({
    id: a.id,
    forma: formaDe(a),
    eje: a.eje,
    clave: a.clave,
    etiqueta: a.etiqueta,
    color: a.eje ? COLOR_EJE[a.eje] : 'var(--accent)',
    x,
    y,
    visible: true,
    activa: estado.activa === a.id,
    apagada: estado.activa !== null && estado.activa !== a.id,
    foco: estado.foco === a.id,
  });

  const asas: AsaDibujada[] = [];
  // Flechas y cubos.
  for (const a of ASAS_GIZMO) {
    if (!enEstado.has(a.id) || a.eje === null || a.modo === 'girar') continue;
    const d = dir(a.eje);
    const s = a.signo;
    const asaD = base(a, centro.x + d.x * R * s, centro.y + d.y * R * s);
    if (escondido(a.eje)) {
      asaD.visible = false;
      asaD.motivoOculta = 'mira-camara';
    }
    asas.push(asaD);
  }

  // Anillos: en los huecos más grandes entre las puntas de los ejes (las seis, se vean o no sus asas, para que el anillo no caiga encima de una flecha).
  const anillosPedidos = ASAS_GIZMO.filter((a) => enEstado.has(a.id) && a.modo === 'girar');
  if (anillosPedidos.length > 0) {
    const puntas: { g: number; eje: EjeGizmo }[] = [];
    for (const e of ['x', 'y', 'z'] as EjeGizmo[]) {
      if (escondido(e)) continue;
      const d = dir(e);
      puntas.push({ g: normalizar(gradosDe(d.x, d.y)), eje: e }, { g: normalizar(gradosDe(-d.x, -d.y)), eje: e });
    }
    puntas.sort((a, b) => a.g - b.g);
    let huecos: { medio: number; ancho: number; bordes: EjeGizmo[] }[] = [];
    if (puntas.length < 2) {
      // Sin puntas (o una): reparte los anillos a 120° empezando abajo a la derecha.
      huecos = [45, 165, 285].map((m) => ({ medio: m, ancho: 120, bordes: [] }));
    } else {
      for (let i = 0; i < puntas.length; i++) {
        const a = puntas[i]!;
        const b = puntas[(i + 1) % puntas.length]!;
        const ancho = normalizar(b.g - a.g) || 360;
        huecos.push({ medio: normalizar(a.g + ancho / 2), ancho, bordes: [a.eje, b.eje] });
      }
      huecos.sort((a, b) => b.ancho - a.ancho || a.medio - b.medio);
      huecos = huecos.slice(0, Math.max(3, anillosPedidos.length));
      while (huecos.length < anillosPedidos.length) huecos.push({ medio: normalizar(huecos[huecos.length - 1]!.medio + 120), ancho: 60, bordes: [] });
    }
    // Cada anillo prefiere un hueco cuyas puntas sean de los otros dos ejes (el anillo de X vive en el plano YZ). Se prueban todas las asignaciones.
    const mejor = mejorAsignacion(
      anillosPedidos.map((a) => a.eje!),
      huecos.slice(0, anillosPedidos.length),
    );
    anillosPedidos.forEach((a, i) => {
      const h = huecos[mejor[i]!]!;
      const medio = (h.medio * Math.PI) / 180;
      const r = R * FRACCION_ANILLO;
      const medioArco = Math.min(MEDIO_ARCO_GRADOS, Math.max(8, h.ancho / 2 - 6));
      const asaD = base(a, centro.x + Math.cos(medio) * r, centro.y + Math.sin(medio) * r);
      asaD.arco = { cx: centro.x, cy: centro.y, r, desdeGrados: h.medio - medioArco, hastaGrados: h.medio + medioArco };
      asas.push(asaD);
    });
  }

  if (enEstado.has('disco')) asas.push(base(ASAS_GIZMO.find((a) => a.id === 'disco')!, centro.x, centro.y));

  // BL-T11-ASAS: las asas N y B, a `R` del centro por la dirección del asa vista en pantalla (la suma de cómo se ven los tres ejes). Si esa dirección mira a la
  // cámara, se esconde como un eje (la hoja y las flechas siguen sirviendo).
  for (const a of ASAS_OPERACION) {
    if (!enEstado.has(a.id)) continue;
    const d = estado.direccionAsa ?? [0, 1, 0];
    const sx = d[0] * ejes.x.pantalla[0] + d[1] * ejes.y.pantalla[0] + d[2] * ejes.z.pantalla[0];
    const sy = -(d[0] * ejes.x.pantalla[1] + d[1] * ejes.y.pantalla[1] + d[2] * ejes.z.pantalla[1]);
    const l = Math.hypot(sx, sy);
    const asaD = l < 1e-9 ? base(a, centro.x, centro.y - R) : base(a, centro.x + (sx / l) * R, centro.y + (sy / l) * R);
    if (l < masLargo * FRACCION_EJE_ESCONDIDO) {
      asaD.visible = false;
      asaD.motivoOculta = 'mira-camara';
    }
    asas.push(asaD);
  }

  // Separación: ninguna asa a menos de 44 px de otra ya puesta; si choca, se esconde la de menos prioridad.
  const prioridad: Record<FormaAsa, number> = { operacion: -1, disco: 0, flecha: 1, anillo: 2, cubo: 3 };
  const orden = [...asas].sort((a, b) => prioridad[a.forma] - prioridad[b.forma]);
  const puestas: AsaDibujada[] = [];
  for (const a of orden) {
    if (!a.visible) continue;
    if (marco && (a.x < marco.izquierda + TOQUE_ASA_PX / 2 || a.x > marco.derecha - TOQUE_ASA_PX / 2 || a.y < marco.arriba + TOQUE_ASA_PX / 2 || a.y > marco.abajo - TOQUE_ASA_PX / 2)) {
      a.visible = false;
      a.motivoOculta = 'fuera';
      continue;
    }
    // El asa activa nunca se esconde mientras se arrastra.
    if (!a.activa && puestas.some((p) => Math.hypot(p.x - a.x, p.y - a.y) < TOQUE_ASA_PX)) {
      a.visible = false;
      a.motivoOculta = 'muy-cerca';
      continue;
    }
    puestas.push(a);
  }

  const activa = estado.activa ? asas.find((a) => a.id === estado.activa) : undefined;
  const marcasGiro: number[] = [];
  if (activa?.arco && estado.pasoGrados > 0) {
    const paso = Math.max(1, estado.pasoGrados);
    for (let g = activa.arco.desdeGrados; g <= activa.arco.hastaGrados + 1e-9; g += paso) marcasGiro.push(g);
  }
  return {
    objetivo: estado.objetivo,
    centro: { ...centro },
    radioPx: R,
    asas,
    arrastra: activa ? activa.clave : null,
    choca: estado.arrastre?.choca ?? false,
    motivoChoque: estado.arrastre?.choca ? (estado.arrastre.motivo ?? null) : null,
    lectura: estado.lectura,
    marcasGiro,
  };
}

/** De todas las formas de repartir los huecos entre los anillos, la que deja más anillos entre puntas de los otros dos ejes; empata la primera. */
function mejorAsignacion(ejesAnillo: EjeGizmo[], huecos: { bordes: EjeGizmo[] }[]): number[] {
  const n = ejesAnillo.length;
  const indices = huecos.map((_, i) => i);
  let mejor: number[] = indices.slice(0, n);
  let mejorPuntos = -1;
  const probar = (elegidos: number[]) => {
    if (elegidos.length === n) {
      const puntos = elegidos.reduce((s, h, i) => s + huecos[h]!.bordes.filter((b) => b !== ejesAnillo[i]).length, 0);
      if (puntos > mejorPuntos) {
        mejorPuntos = puntos;
        mejor = [...elegidos];
      }
      return;
    }
    for (const i of indices) if (!elegidos.includes(i)) probar([...elegidos, i]);
  };
  probar([]);
  return mejor;
}

/**
 * El asa bajo el puntero (dentro de su zona de toque de 44 px), o null. Las asas escondidas y las apagadas (mientras se arrastra otra) no cuentan.
 * Si dos zonas se pisan, gana la más cercana.
 */
export function asaEnPunto(dibujo: DibujoGizmo | null, x: number, y: number): IdAsa | null {
  if (!dibujo) return null;
  let mejor: IdAsa | null = null;
  let mejorD = TOQUE_ASA_PX / 2;
  for (const a of dibujo.asas) {
    if (!a.visible || a.apagada) continue;
    const d = Math.hypot(a.x - x, a.y - y);
    if (d <= mejorD) {
      mejorD = d;
      mejor = a.id;
    }
  }
  return mejor;
}

/**
 * Cuánto avanza un arrastre a lo largo de un eje, en m (sin redondear a pasos): la proyección del recorrido del puntero (px, y hacia abajo) sobre
 * la dirección del eje en pantalla, dividida por los px que mide un metro de ese eje. 0 si el eje mira a la cámara.
 */
export function avanceEnEje(eje: EjeEnPantalla, dxPx: number, dyPx: number): number {
  const [ex, eyArriba] = eje.pantalla;
  const ey = -eyArriba;
  const l2 = ex * ex + ey * ey;
  if (l2 < 1e-9) return 0;
  return (dxPx * ex + dyPx * ey) / l2;
}

/**
 * Cuánto gira un arrastre sobre un anillo, en grados (sin redondear): el ángulo barrido alrededor del centro del gizmo, con el signo de la regla de la mano
 * derecha. Si el eje apunta hacia la cámara (`profundidad` < 0), un giro antihorario en pantalla es positivo; si se aleja, es negativo.
 */
export function giroEnAnillo(eje: EjeEnPantalla, centro: Punto2, desde: Punto2, hasta: Punto2): number {
  const a0 = Math.atan2(desde.y - centro.y, desde.x - centro.x);
  const a1 = Math.atan2(hasta.y - centro.y, hasta.x - centro.x);
  let d = ((a1 - a0) * 180) / Math.PI;
  while (d > 180) d -= 360;
  while (d < -180) d += 360;
  // En pantalla la y crece hacia abajo: d > 0 es sentido horario. Antihorario visto desde la punta del eje es el giro positivo.
  const haciaCamara = eje.profundidad <= 0;
  return haciaCamara ? -d : d;
}

/** Dónde está el lienzo en la pantalla (coordenadas del cliente). */
export interface Visor {
  izquierda: number;
  arriba: number;
  ancho: number;
  alto: number;
}

/** Un punto del mundo en px del cliente con una cámara y un visor (como `Escena.aPantalla`). */
export function proyectarPx(cam: Camera, visor: Visor, p: Vector3): Punto2 {
  const v = p.clone().project(cam);
  return { x: visor.izquierda + ((v.x + 1) / 2) * visor.ancho, y: visor.arriba + ((1 - v.y) / 2) * visor.alto };
}

/**
 * Cómo se ven los tres ejes del gizmo con una cámara (`EjeEnPantalla`: px por m con y hacia arriba; profundidad = coseno con la dirección de la cámara,
 * + hacia el fondo). Usa un paso corto (0,1 m) desde el pivote para que la perspectiva no tuerza la dirección. Es lo que va a `ejesDeTeclado`.
 */
export function ejesDeCamara(cam: Camera, visor: Visor, pivote: Vec3, orientacionGrados: Vec3 = [0, 0, 0]): Record<EjeGizmo, EjeEnPantalla> {
  cam.updateMatrixWorld();
  const centro = new Vector3(...pivote);
  const c = proyectarPx(cam, visor, centro);
  const [ax, ay, az] = orientacionGrados.map((g) => (g * Math.PI) / 180) as [number, number, number];
  const q = new Quaternion().setFromEuler(new Euler(ax, ay, az, 'XYZ'));
  const adelante = cam.getWorldDirection(new Vector3());
  const PASO = 0.1;
  const uno = (base: Vector3): EjeEnPantalla => {
    const eje = base.applyQuaternion(q);
    const p = proyectarPx(cam, visor, centro.clone().addScaledVector(eje, PASO));
    return { pantalla: [(p.x - c.x) / PASO, -(p.y - c.y) / PASO], profundidad: eje.dot(adelante) };
  };
  return { x: uno(new Vector3(1, 0, 0)), y: uno(new Vector3(0, 1, 0)), z: uno(new Vector3(0, 0, 1)) };
}

/** Una cantidad continua llevada a pasos enteros (0,5 m, 15°…): redondea al paso más cercano. */
export function enPasos(cantidad: number, paso: number): number {
  if (!(paso > 0)) return cantidad;
  const n = Math.round(cantidad / paso);
  return (n === 0 ? 0 : n) * paso;
}

/** La firma de un dibujo (coordenadas al px): la capa solo toca el documento cuando cambia. */
export function firmaDibujo(d: DibujoGizmo | null): string {
  if (!d) return '';
  const r = Math.round;
  return [
    d.objetivo,
    r(d.centro.x),
    r(d.centro.y),
    r(d.radioPx),
    d.arrastra ?? '',
    d.choca ? 1 : 0,
    d.motivoChoque ?? '',
    d.lectura ?? '',
    d.marcasGiro.map(r).join(','),
    ...d.asas.map((a) => `${a.id}:${r(a.x)},${r(a.y)}:${a.visible ? 1 : 0}${a.activa ? 'a' : ''}${a.apagada ? 'p' : ''}${a.foco ? 'f' : ''}`),
  ].join('|');
}

/** Lee un token de largo en px del documento (`--gizmo-r`), o el valor por defecto sin documento. */
export function tokenPx(nombre: string, porDefecto: number): number {
  if (typeof document === 'undefined' || typeof getComputedStyle === 'undefined') return porDefecto;
  const v = parseFloat(getComputedStyle(document.documentElement).getPropertyValue(nombre));
  return Number.isFinite(v) && v > 0 ? v : porDefecto;
}

export function radiosDeTokens(): { raton: number; tactil: number } {
  return { raton: tokenPx('--gizmo-r', RADIO_RATON_POR_DEFECTO), tactil: tokenPx('--gizmo-r-tactil', RADIO_TACTIL_POR_DEFECTO) };
}

// — La capa en el documento —

const SVG = 'http://www.w3.org/2000/svg';

/**
 * El gizmo dibujado: una capa `.bl-gizmo` (SVG) encima del lienzo, que no recibe punteros (la entrada decide con `asaEnPunto`).
 * Clases y atributos de `Gizmo.md` § Clase → componente: `.bl-gizmo[data-modo]`, `[data-arrastra]`, `[data-choca]`, `.bl-gizmo__asa[data-k]` (role slider,
 * `aria-label`, `aria-disabled`, `.is-activa`, `.is-foco`) y la placa `.bl-gizmo__lectura`. Colores y medidas salen de los tokens.
 */
export class CapaGizmo {
  readonly raiz: HTMLDivElement;
  private readonly svg: SVGSVGElement;
  private readonly lectura: HTMLDivElement;
  private firma = '';

  constructor(lienzo: HTMLCanvasElement) {
    this.raiz = document.createElement('div');
    this.raiz.className = 'bl-gizmo';
    this.raiz.hidden = true;
    // Fija sobre la ventana (las coordenadas son las del cliente, como `clientX`), sin recibir punteros. Va justo después del lienzo: los paneles quedan encima.
    Object.assign(this.raiz.style, { position: 'fixed', inset: '0', pointerEvents: 'none', overflow: 'hidden' });
    this.svg = document.createElementNS(SVG, 'svg');
    this.svg.setAttribute('aria-hidden', 'false');
    Object.assign(this.svg.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', overflow: 'visible' });
    this.lectura = document.createElement('div');
    this.lectura.className = 'bl-gizmo__lectura';
    this.lectura.setAttribute('role', 'status');
    Object.assign(this.lectura.style, {
      position: 'absolute',
      transform: 'translate(-50%, -100%)',
      background: 'var(--hud-bg)',
      color: 'var(--hud-ink)',
      padding: 'var(--space-1) var(--space-2)',
      borderRadius: 'var(--radius-s)',
      font: '600 14px/1.3 var(--font-body)',
      whiteSpace: 'nowrap',
    });
    this.raiz.append(this.svg, this.lectura);
    const padre = lienzo.parentElement ?? document.body;
    padre.insertBefore(this.raiz, lienzo.nextSibling);
  }

  /** Pinta un dibujo (o esconde el gizmo con null). No toca el documento si nada cambió. */
  pintar(d: DibujoGizmo | null): void {
    const f = firmaDibujo(d);
    if (f === this.firma) return;
    this.firma = f;
    if (!d) {
      this.raiz.hidden = true;
      this.svg.replaceChildren();
      // BL-T9-CIERRE (BL-F9-VIVO 9): la lectura del arrastre anterior no queda guardada para el próximo dibujo.
      this.lectura.hidden = true;
      this.lectura.textContent = '';
      return;
    }
    this.raiz.hidden = false;
    this.raiz.dataset.modo = d.objetivo;
    if (d.arrastra) this.raiz.dataset.arrastra = d.arrastra;
    else delete this.raiz.dataset.arrastra;
    if (d.choca) this.raiz.dataset.choca = '';
    else delete this.raiz.dataset.choca;

    const hijos: SVGElement[] = [];
    // Primero las líneas de los ejes (debajo de las asas), después los arcos, las marcas de giro y las asas.
    for (const a of d.asas) {
      if (!a.visible || (a.forma !== 'flecha' && a.forma !== 'operacion')) continue;
      hijos.push(linea(d.centro.x, d.centro.y, a.x, a.y, a.color, a.apagada));
    }
    for (const a of d.asas) {
      if (!a.visible || !a.arco) continue;
      hijos.push(arco(a.arco, a.color, a.apagada));
    }
    const activa = d.asas.find((a) => a.activa && a.arco);
    for (const g of d.marcasGiro) {
      if (!activa?.arco) break;
      const rad = (g * Math.PI) / 180;
      const r0 = activa.arco.r - 6;
      const r1 = activa.arco.r + 6;
      const m = linea(activa.arco.cx + Math.cos(rad) * r0, activa.arco.cy + Math.sin(rad) * r0, activa.arco.cx + Math.cos(rad) * r1, activa.arco.cy + Math.sin(rad) * r1, 'var(--world-outline)', false, 1.5);
      m.classList.add('bl-gizmo__marca');
      hijos.push(m);
    }
    for (const a of d.asas) if (a.visible) hijos.push(asa(a, d.choca && a.activa));
    this.svg.replaceChildren(...hijos);

    this.lectura.hidden = !d.lectura;
    if (d.lectura) {
      this.lectura.textContent = d.lectura;
      this.lectura.style.left = `${d.centro.x}px`;
      this.lectura.style.top = `${d.centro.y - d.radioPx - TOQUE_ASA_PX / 2 - 4}px`;
      this.lectura.style.color = d.choca ? 'var(--worse)' : 'var(--hud-ink)';
    }
  }

  quitar(): void {
    this.raiz.remove();
  }
}

function linea(x1: number, y1: number, x2: number, y2: number, color: string, apagada: boolean, grosor = 2.5): SVGGElement {
  const g = document.createElementNS(SVG, 'g');
  g.setAttribute('class', 'bl-gizmo__eje');
  g.style.opacity = apagada ? '0.3' : '1';
  for (const [c, w] of [['var(--world-outline)', grosor + 2.5], [color, grosor]] as const) {
    const l = document.createElementNS(SVG, 'line');
    l.setAttribute('x1', String(x1));
    l.setAttribute('y1', String(y1));
    l.setAttribute('x2', String(x2));
    l.setAttribute('y2', String(y2));
    l.style.stroke = c;
    l.style.strokeWidth = `${w}px`;
    l.style.strokeLinecap = 'round';
    g.appendChild(l);
  }
  return g;
}

function arco(a: NonNullable<AsaDibujada['arco']>, color: string, apagada: boolean): SVGGElement {
  const p = (g: number) => [a.cx + Math.cos((g * Math.PI) / 180) * a.r, a.cy + Math.sin((g * Math.PI) / 180) * a.r] as const;
  const [x0, y0] = p(a.desdeGrados);
  const [x1, y1] = p(a.hastaGrados);
  const grande = a.hastaGrados - a.desdeGrados > 180 ? 1 : 0;
  const d = `M ${x0} ${y0} A ${a.r} ${a.r} 0 ${grande} 1 ${x1} ${y1}`;
  const g = document.createElementNS(SVG, 'g');
  g.setAttribute('class', 'bl-gizmo__arco');
  g.style.opacity = apagada ? '0.3' : '1';
  for (const [c, w] of [['var(--world-outline)', 6], [color, 3.5]] as const) {
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('d', d);
    path.style.fill = 'none';
    path.style.stroke = c;
    path.style.strokeWidth = `${w}px`;
    path.style.strokeLinecap = 'round';
    g.appendChild(path);
  }
  return g;
}

function asa(a: AsaDibujada, choca: boolean): SVGGElement {
  const g = document.createElementNS(SVG, 'g');
  g.setAttribute('class', `bl-gizmo__asa${a.activa ? ' is-activa' : ''}${a.foco ? ' is-foco' : ''}`);
  g.setAttribute('data-k', a.clave);
  g.setAttribute('role', 'slider');
  g.setAttribute('aria-label', a.etiqueta);
  if (a.apagada) g.setAttribute('aria-disabled', 'true');
  g.style.opacity = a.apagada ? '0.3' : '1';
  g.setAttribute('transform', `translate(${a.x} ${a.y})`);
  const nuevo = <K extends keyof SVGElementTagNameMap>(t: K) => document.createElementNS(SVG, t);
  // Zona de toque de 44 px (transparente): la que mide la revisión en vivo.
  const zona = nuevo('circle');
  zona.setAttribute('r', String(TOQUE_ASA_PX / 2));
  zona.setAttribute('class', 'bl-gizmo__toque');
  zona.style.fill = 'transparent';
  g.appendChild(zona);
  // Anillo de foco (`--focus`, 2 px a 2 px) y aro de asa activa (`--accent`).
  if (a.foco || a.activa) {
    const aro = nuevo('circle');
    aro.setAttribute('r', String(a.forma === 'anillo' ? 21 : 19));
    aro.style.fill = 'none';
    aro.style.stroke = a.activa ? (choca ? 'var(--ghost-invalid)' : 'var(--accent)') : 'var(--focus)';
    aro.style.strokeWidth = a.activa ? '3px' : '2px';
    g.appendChild(aro);
  }
  const letra = a.eje ? a.eje.toUpperCase() : a.forma === 'operacion' ? a.clave : '';
  const texto = (t: string, color: string) => {
    const s = nuevo('text');
    s.textContent = t;
    s.setAttribute('text-anchor', 'middle');
    s.setAttribute('dominant-baseline', 'central');
    s.style.font = '700 14px var(--font-body)';
    s.style.fill = color;
    return s;
  };
  // `eje-y` es claro: su letra va en `world-outline`; `eje-x` y `eje-z`, oscuros, con `hud-ink` (`Gizmo.md` § Contraste).
  const tinta = a.eje === 'y' ? 'var(--world-outline)' : 'var(--hud-ink)';
  if (a.forma === 'operacion') {
    // BL-T11-ASAS: N y B en el acento (`--accent`), con su letra en `--on-accent` (el par de contraste del acento); la zona de toque es la de todas (44 px).
    const c = nuevo('circle');
    c.setAttribute('r', '15');
    c.style.fill = 'var(--accent)';
    c.style.stroke = 'var(--world-outline)';
    c.style.strokeWidth = '2px';
    g.append(c, texto(letra, 'var(--on-accent)'));
  } else if (a.forma === 'flecha') {
    const c = nuevo('circle');
    c.setAttribute('r', '15');
    c.style.fill = a.color;
    c.style.stroke = 'var(--world-outline)';
    c.style.strokeWidth = '2px';
    g.append(c, texto(letra, tinta));
  } else if (a.forma === 'cubo') {
    const r = nuevo('rect');
    for (const [k, v] of [['x', -13], ['y', -13], ['width', 26], ['height', 26], ['rx', 5]] as const) r.setAttribute(k, String(v));
    r.style.fill = a.color;
    r.style.stroke = 'var(--world-outline)';
    r.style.strokeWidth = '2px';
    g.append(r, texto(letra, tinta));
  } else if (a.forma === 'anillo') {
    const c = nuevo('circle');
    c.setAttribute('r', '17');
    c.style.fill = 'var(--surface-raised)';
    c.style.stroke = a.color;
    c.style.strokeWidth = '3.5px';
    const t = texto(`⟲${letra}`, 'var(--ink)');
    t.style.font = '700 12px var(--font-body)';
    g.append(c, t);
  } else {
    const c = nuevo('circle');
    c.setAttribute('r', '14');
    c.style.fill = 'var(--surface-raised)';
    c.style.stroke = 'var(--world-outline)';
    c.style.strokeWidth = '2px';
    const p = nuevo('circle');
    p.setAttribute('r', '5');
    p.style.fill = 'var(--accent)';
    g.append(c, p);
  }
  if (choca && a.activa) {
    // E6: ✕ sobre el asa que lleva lo que choca.
    const x = texto('✕', 'var(--ghost-invalid)');
    x.setAttribute('y', '-26');
    g.appendChild(x);
  }
  return g;
}
