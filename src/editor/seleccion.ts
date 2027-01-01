// Nodo `seleccion-taller` (D-81, F9 · BL-T9-EDITOR): la selección única del taller y lo que se le hace. Una sola `Seleccion` (nada, pieza, punto, grupo,
// varias) la escriben solo estas funciones; la leen la barra contextual, el gizmo y las hojas de herramienta. Tras cada cambio del grafo (deshacer, quitar,
// cargar un plano) se valida con `seleccionValida`: nunca apunta a una pieza que no existe. Las acciones de la barra (`accionesPara`) se aplican por su `id`.
// Sin DOM ni escena: se prueba en Node. Lo que vive fuera del editor (encuadrar la cámara, la biblioteca de ensambles, la candidata de pegar) se pide por oyentes.
import { sinSitioParaMotores } from './motor-propio';
import { Box3, Vector3 } from 'three';
import type { Uid } from '../contratos/comunes';
import type { MallaPieza } from '../contratos/malla';
import { aristasDeMalla, leerIdArista, MM_POR_M, nombreDeCara, normalDeCara } from '../contratos/malla';
import type { IdAccionF18, AccionMoldear, AccionSeleccion, CajaSeleccion, ClaseSubelemento, IdSubelemento, ContextoAcciones, HerramientaTaller, IdAccionF10, IdAccionSeleccion, PestanaHerramienta, Seleccion, SeleccionSubelemento, SeleccionTaller } from '../contratos/seleccion';
import { accionesConjuntoPara, accionesDibujarPara, accionesF18Para, accionesSinSeleccion, accionesTallerPara, alternarEnSeleccion, esAccionF10, idSubelementoBienFormado, NADA, NOMBRE_SUBELEMENTO, nombreDeSeleccion, PESTANAS_HERRAMIENTA, pestanasConectar, pestanasModelar, piezasDe, seleccionLoUnido, seleccionPorCaja, seleccionTodo, seleccionValida } from '../contratos/seleccion';
import { LARGO_MAX_NOMBRE_PIEZA } from '../contratos/nombres';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { nombreConjuntoBienFormado, nombrePieza } from '../contratos/vehiculo';
import type { BuscarDef } from '../vehiculo/geometria';
import { cajaPieza, cuaternionDe } from '../vehiculo/geometria';
import type { ModeloVehiculo } from '../vehiculo/modelo';
import { comprobarNombrePieza } from '../vehiculo/nombres-pieza';
import { desoldar, estaSoldada, soldar } from '../vehiculo/soldadura';
import { grafoSin } from './candidata';
import { copiarGrupo, copiarPieza, textoCopia, textoCopiaGrupo, type GrupoCopiado, type PiezaCopiada } from './copiar';
import type { ModoVecinas } from './esculpir';
import { quitarPunto, sumarPunto, aristasConCentro, esculpidoActual } from './esculpir';
import { conUnionesDeContacto, unionPorCercania, duplicarGrupo, escalarGrupo, FACTORES_ESCALA, grupoDe, unionesPorContacto } from './grupo';
import { HerramientaUnir } from './herramienta-unir';
import { conConjuntosEnteros, conjuntoExacto } from './mesa/conjuntos';
import { SOLO_ESTA } from './separar';
import { motivoSinVolteado } from './simetria';
import { NOMBRE_UNION } from './unir';

/** Lo que devuelve aplicar una acción: hecho (con el aviso para la placa) o no hecho con su motivo, en una frase. */
export type ResultadoAccion = { ok: true; aviso?: string } | { ok: false; motivo: string };

/** Lo que el editor de la selección pide a quien tiene la cámara, la biblioteca y la candidata (el taller; lo engancha el cierre). Todo opcional. */
/** Las acciones de F18 que ya hacen algo. */
const LISTAS_F18: IdAccionF18[] = ['separar', 'unirSuelta', 'otraSuelta', 'convertirEnKit'];

export interface OyentesSeleccion {
  /** Cambió lo elegido, la herramienta abierta, su pestaña o «Elegir más». */
  alCambiar?(): void;
  /** Encuadrar lo elegido (F): la cámara es de la escena. */
  encuadrar?(piezas: Uid[]): void;
  /** «Guardar como ensamble» / «Guardar»: abre la hoja de guardar de la biblioteca con estas piezas. */
  guardarEnsamble?(piezas: Uid[]): void;
  /** Pegar: la copia queda como candidata (fantasma) y se engancha a un punto de unión, como hoy (BL-VR-4). */
  pegar?(copia: PiezaCopiada): void;
  /** F10 (BL-T10-SELECCION): pegar varias piezas: el fantasma del grupo sigue la superficie y un clic o un toque lo pone (`pegarGrupo` de `copiar.ts`). */
  pegarGrupo?(copia: GrupoCopiado): void;
  /**
   * F10 (cierre de la tanda 5): lo que las acciones de F10 necesitan saber (`ContextoAcciones.f10`: cuáles existen, espejo y modo técnico encendidos, qué
   * cruza X = 0). Sin él, las acciones de F10 no salen.
   */
  contextoF10?(): ContextoAcciones['f10'];
  /** F17 (D-148): abrir en la mesa ese conjunto. Sin él, «Abrir en la mesa» no sale. */
  abrirMesa?(conjunto: string): ResultadoAccion;
  /** F18 (D-164, D-165): qué está suelto, si se llegó con «Verlas» y «Solo esta» (null si con lo elegido no se iría nada más). Sin él, la barra queda como en F17. */
  contextoF18?(): { sueltas: readonly Uid[]; viendoSueltas: boolean; solo: boolean | null };
  /** F18: Separar, Unir y La otra de una suelta, y el interruptor «Solo esta». */
  accionF18?(id: IdAccionF18 | typeof SOLO_ESTA): ResultadoAccion;
  /** F18 (D-159): «Convertir en kit» con ese conjunto. Sin él, la acción no sale. */
  convertirEnKit?(conjunto: string): ResultadoAccion;
  /** F10: hacer una acción de F10 (espejo, Volteado, modo técnico…) con estas piezas; la hacen el taller y `src/main.ts`. */
  accionF10?(id: IdAccionF10, piezas: Uid[]): ResultadoAccion;
}

/** F17 (D-148): lo que no se le hace a un conjunto desde afuera (sus piezas se cambian en la mesa, y las chicas no se escalan). */
const DE_ADENTRO: ReadonlySet<string> = new Set(['ajustar', 'modelar', 'conectar', 'unir', 'soldar', 'reparar', 'tamano', 'anclarBanco']);
/** Lo que no actúa dentro de la mesa: el espejo es del vehículo, y se guarda el conjunto entero desde afuera. */
const FUERA_DE_LA_MESA: ReadonlySet<string> = new Set(['modelar', 'espejo', 'duplicarVolteado', 'guardar', 'guardarComoPieza', 'tamano', 'anclarBanco', 'pasoMover']);

/**
 * Dónde va cada acción de F10 (BL-P8 `Simetria.md`): «⇋ Espejo» es el primer botón de la barra y «Volteado» va junto a Duplicar; las demás, en «Más».
 * Pura: recibe lo que da `accionesTallerPara` y lo devuelve en el orden de la barra.
 */
export function ordenarAccionesF10(acciones: AccionSeleccion[], op: { eligiendoMas?: boolean; f10?: boolean } = {}): AccionSeleccion[] {
  // La barra de F10 (Copiar y Pegar a la vista) solo con el contexto de F10 que da el taller; sin él, la barra de F9 como estaba.
  return op.f10 === false ? ordenarEspejo(acciones) : ordenarSeleccionAmplia(ordenarEspejo(acciones), op);
}

/**
 * BL-T10-SELECCION (`Seleccion.md` v3): Copiar y Pegar van a la barra, antes de Duplicar (Pegar solo con algo copiado); Copiar vale para cualquier
 * selección (varias, lo unido, todo), con el mismo motivo que Duplicar si no se puede. Con «Elegir más» encendido (S6), Por caja, Todo y Lo unido pasan
 * a la barra junto a él. Elegir todo y Por caja llevan su tecla para la pista. Pura.
 */
export function ordenarSeleccionAmplia(acciones: AccionSeleccion[], op: { eligiendoMas?: boolean } = {}): AccionSeleccion[] {
  const duplicar = acciones.find((a) => a.id === 'duplicar');
  const r = acciones.map((a): AccionSeleccion => {
    if (a.id === 'copiar' && duplicar) {
      const { motivo: _m, ...resto } = a;
      return { ...resto, lugar: 'barra', disponible: duplicar.disponible, ...(duplicar.motivo ? { motivo: duplicar.motivo } : {}) };
    }
    if (a.id === 'pegar' && duplicar && a.disponible) return { ...a, lugar: 'barra' };
    if (a.id === 'elegirTodo' || a.id === 'elegirCaja') return { ...a, boton: a.id, ...(op.eligiendoMas ? { lugar: 'barra' as const } : {}) };
    if (a.id === 'elegirLoUnido' && op.eligiendoMas) return { ...a, lugar: 'barra' };
    return a;
  });
  // Copiar y Pegar justo antes de Duplicar; Por caja, Todo y Lo unido justo después de «Elegir más».
  const mover = (ids: readonly string[], ancla: string, despues: boolean) => {
    const sueltas = ids.map((id) => r.find((a) => a.id === id && a.lugar === 'barra')).filter((a): a is AccionSeleccion => !!a);
    if (!sueltas.length || !r.some((a) => a.id === ancla)) return;
    for (const a of sueltas) r.splice(r.indexOf(a), 1);
    const i = r.findIndex((a) => a.id === ancla);
    r.splice(despues ? i + 1 : i, 0, ...sueltas);
  };
  mover(['copiar', 'pegar'], 'duplicar', false);
  if (op.eligiendoMas) mover(['elegirCaja', 'elegirTodo', 'elegirLoUnido'], 'elegirMas', true);
  return r;
}

/** Espejo y Volteado (cierre de la tanda 5). */
function ordenarEspejo(acciones: AccionSeleccion[]): AccionSeleccion[] {
  const enBarra = (a: AccionSeleccion) => a.id === 'espejo' || (a.id === 'duplicarVolteado' && acciones.some((x) => x.id === 'duplicar' && x.lugar === 'barra'));
  // Con su tecla (`TECLAS_F10`): M y Ctrl + Mayús + D, para la pista del botón.
  const r = acciones.map((a) => (a.id === 'espejo' || a.id === 'duplicarVolteado' ? { ...a, boton: a.id, ...(enBarra(a) ? { lugar: 'barra' as const } : {}) } : a));
  const espejo = r.find((a) => a.id === 'espejo');
  const volteado = r.find((a) => a.id === 'duplicarVolteado' && a.lugar === 'barra');
  const resto = r.filter((a) => a !== espejo && a !== volteado);
  if (volteado) {
    const i = resto.findIndex((a) => a.id === 'duplicar');
    resto.splice(i + 1, 0, volteado);
  }
  return espejo ? [espejo, ...resto] : resto;
}

/**
 * BL-T11-DEUDA (`Simetria.md` SM6): «Volteado» se apaga de antemano, con su motivo, si la comprobación de `duplicarVolteado` dice que no (cruza X = 0, ya
 * tiene gemela o la copia chocaría). Solo pregunta si el botón está y encendido. Pura (recibe el motivo como función).
 */
export function apagarVolteadoSiNoSe(acciones: AccionSeleccion[], motivo: () => string | null): AccionSeleccion[] {
  const i = acciones.findIndex((a) => a.id === 'duplicarVolteado' && a.disponible);
  if (i < 0) return acciones;
  const m = motivo();
  if (!m) return acciones;
  const r = [...acciones];
  r[i] = { ...r[i]!, disponible: false, motivo: m };
  return r;
}

const ok = (aviso?: string): ResultadoAccion => (aviso ? { ok: true, aviso } : { ok: true });
const no = (motivo: string): ResultadoAccion => ({ ok: false, motivo });

/** La selección que corresponde a una lista de piezas (como las guardaba el taller antes de F9): ninguna, una o varias. */
export function seleccionDePiezas(uids: readonly Uid[]): Seleccion {
  const u = [...new Set(uids)];
  if (u.length === 0) return NADA;
  if (u.length === 1) return { tipo: 'pieza', pieza: u[0]! };
  return { tipo: 'varias', piezas: u };
}

/** ¿Son la misma selección? (mismo tipo y mismas piezas en el mismo orden). */
export function mismaSeleccion(a: Seleccion, b: Seleccion): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * ¿Se tocan estas dos piezas? La prueba de caras del taller: una unión fija directa, la misma soldadura o una cara de una apoyada sobre una cara de la otra
 * (`unionesPorContacto`), que es lo que el contrato deja al editor (`ContextoAcciones.seTocan`).
 */
export function seTocan(grafo: GrafoVehiculo, def: BuscarDef, a: Uid, b: Uid): boolean {
  // BL-VR-6b: una pieza soldada (un boceto extruido, unas fusionadas) se toca con la otra si cualquiera de sus partes la toca, como lo ve Soldar.
  const ga = grupoDe(grafo, [a]);
  const gb = grupoDe(grafo, [b]);
  if (ga.length > 1 || gb.length > 1) {
    if (ga.some((x) => gb.includes(x))) return true;
    return ga.some((x) => gb.some((y) => seTocanSolas(grafo, def, x, y)));
  }
  return seTocanSolas(grafo, def, a, b);
}

function seTocanSolas(grafo: GrafoVehiculo, def: BuscarDef, a: Uid, b: Uid): boolean {
  const pa = grafo.piezas.find((p) => p.uid === a);
  const pb = grafo.piezas.find((p) => p.uid === b);
  if (!pa || !pb) return false;
  if (pa.soldadura && pa.soldadura === pb.soldadura) return true;
  if (grafo.uniones.some((u) => u.tipo === 'fija' && ((u.a.pieza === a && u.b.pieza === b) || (u.a.pieza === b && u.b.pieza === a)))) return true;
  const solo = { ...grafo, piezas: [pa, pb], uniones: [] };
  // BL-VR-6: en los dos sentidos (la prueba de los puntos del catálogo mira desde la pieza del grupo: una cara esculpida torcida solo se ve desde un lado).
  if (unionesPorContacto(solo, def, new Set([a])).length > 0 || unionesPorContacto(solo, def, new Set([b])).length > 0) return true;
  // BL-VR-6b: también por una arista, una punta, cruzadas o una dentro de la otra (lo mismo que acepta Soldar).
  return unionPorCercania(solo, def, a, b) !== null;
}

// — F11 (BL-T11-SUBSEL, D-101): la placa de un subelemento —

/** Milímetros enteros con los miles separados por un espacio que no corta la línea, como en `Seleccion.md` v4 («1 000 mm»). */
export const fmtMm = (x: number) => String(Math.round(x)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0');
const conSignoMm = (x: number) => `${Math.round(x) < 0 ? '−' : ''}${fmtMm(Math.abs(x))}`;

/**
 * La medida de la placa de un subelemento (`Seleccion.md` v4), sin el nombre de la pieza: «X −250 · Y 500 · Z 500 mm» (un vértice, en el marco del vehículo),
 * «1 000 mm» (el largo de una arista, o la suma de varias), «1 000 × 500 mm» (una cara: su largo y su ancho en su plano). Vacía si no hay nada que medir. Pura.
 */
export function medidaDeSubelemento(malla: Pick<MallaPieza, 'vertices' | 'caras'>, s: Pick<SeleccionSubelemento, 'clase' | 'ids'>, aVehiculoMm?: (p: readonly number[]) => readonly number[]): string {
  const pos = new Map(malla.vertices.map((v) => [v.id, v.p]));
  if (s.clase === 'vertice') {
    if (s.ids.length !== 1) return '';
    const p = pos.get(s.ids[0] as number);
    if (!p) return '';
    const q = aVehiculoMm ? aVehiculoMm(p) : p;
    return `X ${conSignoMm(q[0]!)} · Y ${conSignoMm(q[1]!)} · Z ${conSignoMm(q[2]!)} mm`;
  }
  if (s.clase === 'arista') {
    let total = 0;
    for (const id of s.ids) {
      const ab = leerIdArista(String(id));
      const a = ab && pos.get(ab[0]);
      const b = ab && pos.get(ab[1]);
      if (a && b) total += Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    }
    return total > 0 ? `${fmtMm(total)} mm` : '';
  }
  if (s.ids.length !== 1) return '';
  const c = malla.caras.find((x) => x.id === s.ids[0]);
  const n = normalDeCara(malla, s.ids[0] as number);
  if (!c || !n) return '';
  // El largo va por la arista más larga de la cara; el ancho, por la dirección de la cara que la cruza (n × u).
  const ps = c.v.map((i) => pos.get(i)!);
  let u: [number, number, number] = [1, 0, 0];
  let mejor = -1;
  for (let i = 0; i < ps.length; i++) {
    const a = ps[i]!;
    const b = ps[(i + 1) % ps.length]!;
    const d: [number, number, number] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const l = Math.hypot(...d);
    if (l > mejor) ((mejor = l), (u = [d[0] / l, d[1] / l, d[2] / l]));
  }
  const w: [number, number, number] = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
  const ext = (e: readonly number[]) => {
    const t = ps.map((p) => p[0] * e[0]! + p[1] * e[1]! + p[2] * e[2]!);
    return Math.max(...t) - Math.min(...t);
  };
  return `${fmtMm(ext(u))} × ${fmtMm(ext(w))} mm`;
}

/**
 * La placa de un subelemento (`Seleccion.md` v4): «Vértice · Bloque · X −250 · Y 500 · Z 500 mm», «Arista · Bloque · 1 000 mm», «Cara de arriba · Bloque ·
 * 1 000 × 500 mm», «4 aristas · Bloque · 3 000 mm», «3 vértices · Bloque». Pura.
 */
export function placaDeSubelemento(malla: Pick<MallaPieza, 'vertices' | 'caras'>, s: Pick<SeleccionSubelemento, 'clase' | 'ids'>, nombrePieza: string, aVehiculoMm?: (p: readonly number[]) => readonly number[]): string {
  const cuantos = s.ids.length === 1 ? (s.clase === 'cara' ? nombreDeCara(malla, s.ids[0] as number) : NOMBRE_SUBELEMENTO[s.clase][0]) : `${s.ids.length} ${NOMBRE_SUBELEMENTO[s.clase][1]}`;
  const medida = medidaDeSubelemento(malla, s, aVehiculoMm);
  return [cuantos, nombrePieza, medida].filter(Boolean).join(' · ');
}

/** ¿Están todas las aristas en la malla? Sirve para la vuelta (Alt + clic). */
function aristasExisten(malla: Pick<MallaPieza, 'caras'>, ids: readonly string[]): boolean {
  const todas = new Set(aristasDeMalla(malla).map((a) => a.id as string));
  return ids.every((id) => todas.has(id));
}

/**
 * La selección única del taller y su barra. La guarda el editor: nadie más la escribe. Herramienta abierta y pestaña van con ella porque la barra marca la
 * herramienta abierta (S7) y una herramienta que ya no aplica a lo elegido se cierra sola.
 */
export class EditorSeleccion {
  private s: Seleccion = NADA;
  /**
   * F11 (BL-T11-SUBSEL, D-101): el subelemento elegido (vértice, arista o cara de la malla de la pieza `s`). Mientras hay uno, `s` es su pieza: así lo que
   * recorre `Seleccion` (la barra de F10, el modo técnico) sigue igual, y quien sabe de F11 lee `seleccionTaller`.
   */
  private sub: SeleccionSubelemento | null = null;
  /** La clase que se elige al tocar (segmento «Vértice · Arista · Cara», V/A/C). null: la que esté más cerca del toque (sin segmento todavía). */
  private claseSub: ClaseSubelemento | null = null;
  private herr: HerramientaTaller | null = null;
  private pest: PestanaHerramienta | null = null;
  private mas = false;
  /**
   * BL-T20-ARREGLOS (H1): piezas de un conjunto cerrado elegidas en el árbol sin el conjunto entero. Son para mirarlas y pintarlas: mientras haya alguna, `s` es NADA, así que el gizmo, las
   * teclas, el modo técnico y todo lo que mueve, copia o quita lo elegido no encuentran nada. Se leen con `miradas`.
   */
  private partes: readonly Uid[] = [];
  private copia: PiezaCopiada | null = null;
  /** F10: el portapapeles con varias piezas (Copiar con varias, lo unido o todo elegido). Uno u otro: copiar una pieza lo vacía. */
  private copiaGrupo: GrupoCopiado | null = null;
  /** Conectar · Unir: la base y el brazo, el tipo, el eje y el recorrido (la misma herramienta de BL-MEC). */
  readonly unir = new HerramientaUnir();
  /** Modelar · Puntos: qué hacen las vecinas y si el próximo toque en la superficie suma un punto. */
  vecinas: ModoVecinas = 'apoyar';
  sumandoPunto = false;
  private oyentes: OyentesSeleccion;
  /** F17 (D-148): el conjunto abierto en la mesa, o null. */
  private mesa: string | null = null;
  private escuchas: (() => void)[] = [];

  constructor(
    private readonly modelo: ModeloVehiculo,
    private readonly def: BuscarDef,
    oyentes: OyentesSeleccion = {},
  ) {
    this.oyentes = oyentes;
    // Deshacer, quitar y cargar un plano: lo elegido sigue valiendo o sube de nivel, nunca apunta a una pieza que no existe.
    modelo.alCambiar(() => this.validar());
  }

  /** Cambia los oyentes (el cierre los engancha después de crear el taller). */
  ponerOyentes(o: OyentesSeleccion): void {
    this.oyentes = { ...this.oyentes, ...o };
  }

  get seleccion(): Seleccion {
    return this.s;
  }
  /** F17 (D-148): el conjunto elegido desde afuera de la mesa, si lo elegido es él entero y nada más; si no, null. */
  get conjunto(): string | null {
    return this.mesa === null && this.s.tipo !== 'punto' ? conjuntoExacto(this.grafo, this.piezas) : null;
  }
  /** Con la mesa abierta solo se eligen piezas de su conjunto, de a una; cerrada, un conjunto se elige entero. Suelta lo elegido. */
  fijarMesa(conjunto: string | null): void {
    const nada = this.miradas.length === 0;
    this.mesa = conjunto;
    this.elegir(NADA);
    // Aunque no hubiera nada elegido: lo que se ve ya es otra cosa.
    if (nada) this.avisar();
  }
  /** Lo que de verdad se elige al pedir `s`, según la mesa. */
  private segunMesa(s: Seleccion): Seleccion {
    if (s.tipo === 'nada') return s;
    const g = this.grafo;
    if (this.mesa === null) {
      if (!g.conjuntos?.length) return s;
      const uids = piezasDe(s);
      const todas = conConjuntosEnteros(g, uids);
      return todas.length === uids.length ? s : seleccionDePiezas(todas);
    }
    const suyas = new Set(g.piezas.filter((p) => p.conjunto === this.mesa).map((p) => p.uid));
    const uids = piezasDe(s);
    const quedan = uids.filter((u) => suyas.has(u));
    return quedan.length === uids.length ? s : seleccionDePiezas(quedan);
  }
  /** F11: lo elegido con el caso `subelemento` (D-101): el subelemento si lo hay; si no, lo mismo que `seleccion`. */
  get seleccionTaller(): SeleccionTaller {
    // La lee el gizmo: de algo que no se ve no se tira.
    if (this.todoOculto) return NADA;
    return this.sub ?? this.s;
  }
  /** F11: el subelemento elegido, o null. */
  get subelemento(): SeleccionSubelemento | null {
    return this.sub;
  }
  /** F11: la clase que se elige al tocar la malla (null: la más cercana al toque). */
  get claseSubelemento(): ClaseSubelemento | null {
    return this.claseSub;
  }
  /**
   * F11 (`Seleccion.md` v4): ¿se eligen vértices, aristas o caras al tocar? Con Modelar abierto sobre una sola pieza con malla (una pieza que funciona no
   * tiene malla: D-99).
   */
  get eligeSubelementos(): boolean {
    if (this.dibujandoCaras) return false;
    if (this.herr !== 'modelar' || (this.s.tipo !== 'pieza' && this.s.tipo !== 'punto')) return false;
    const uid = this.s.pieza;
    return !!this.grafo.piezas.find((p) => p.uid === uid)?.malla;
  }
  private dibujandoCaras = false;
  /** F16 (D-144): «Dibujar» está abierto: el toque en la pieza dibuja, no elige vértices, aristas ni caras. */
  set dibujando(si: boolean) {
    if (si === this.dibujandoCaras) return;
    this.dibujandoCaras = si;
    if (si) this.sub = null;
    this.avisar();
  }
  get dibujando(): boolean {
    return this.dibujandoCaras;
  }
  get herramienta(): HerramientaTaller | null {
    return this.herr;
  }
  get pestana(): PestanaHerramienta | null {
    return this.pest;
  }
  get eligiendoMas(): boolean {
    return this.mas;
  }
  get hayCopia(): boolean {
    return this.copia !== null || this.copiaGrupo !== null;
  }
  /** F10: lo copiado cuando son varias piezas (null si es una sola o nada). */
  get portapapelesGrupo(): GrupoCopiado | null {
    return this.copiaGrupo;
  }
  /** F10: ¿está elegido todo el vehículo (dos piezas o más, como «varias»: D-93)? La placa dice «Todo el vehículo» y la barra lleva `data-todo` (S13). */
  get esTodo(): boolean {
    const g = this.grafo;
    const elegidas = new Set(this.piezas);
    return this.mesa === null && !this.conjunto && this.s.tipo === 'varias' && g.piezas.length > 1 && g.piezas.every((p) => elegidas.has(p.uid));
  }
  get portapapeles(): PiezaCopiada | null {
    return this.copia;
  }
  /** Las piezas que abarca lo elegido (la del punto también): a las que se les hace algo. */
  get piezas(): Uid[] {
    return piezasDe(this.s);
  }
  /** Las piezas que se ven elegidas (contorno, árbol, panel, «Ver» y corte): las de `piezas` o, si se eligió parte de un conjunto en el árbol, esas. */
  get miradas(): Uid[] {
    return this.partes.length ? [...this.partes] : this.piezas;
  }
  /** Lo elegido es parte de un conjunto cerrado: solo se mira y se pinta. `conjunto`: de cuál, o null si son de varios o van con piezas sueltas. null: no es el caso. */
  get parteDe(): { conjunto: string | null; texto: string } | null {
    if (!this.partes.length) return null;
    const g = this.grafo;
    const son = new Set(this.partes);
    const de = new Set(g.piezas.filter((p) => son.has(p.uid)).map((p) => p.conjunto));
    const suyos = (g.conjuntos ?? []).filter((c) => de.has(c.id));
    if (de.size === 1 && suyos.length === 1) return { conjunto: suyos[0]!.id, texto: `${son.size === 1 ? 'Es' : 'Son'} parte de ${suyos[0]!.nombre}` };
    return { conjunto: null, texto: `Hay piezas de ${suyos.map((c) => c.nombre).join(' y ')}` };
  }
  /** Por qué no se le hace nada a una parte de un conjunto. */
  private motivoParte(): string {
    return `${this.parteDe!.texto}: para cambiarla, ábrelo en la mesa.`;
  }
  /** ¿Está escondida esa pieza? Lo dice quien lleva la vista (`src/arranque/ver.ts`); sin él, nada lo está. */
  estaOculta: (uid: Uid) => boolean = () => false;
  /** Todo lo elegido está escondido: no hay de dónde agarrarlo. */
  get todoOculto(): boolean {
    const uids = this.piezas;
    return uids.length > 0 && uids.every(this.estaOculta);
  }

  private get grafo(): GrafoVehiculo {
    return this.modelo.vista as GrafoVehiculo;
  }

  private avisar(): void {
    this.oyentes.alCambiar?.();
    for (const f of this.escuchas) f();
  }

  /** Lo elegido no cambió, pero sí lo que se dice de ello: la barra y la placa se pintan otra vez. */
  repintar(): void {
    this.avisar();
  }

  /** Suma quien quiere saber cuándo cambia lo elegido (la barra contextual, la placa), sin quitar al taller. Devuelve cómo dejar de escuchar. */
  escuchar(f: () => void): () => void {
    this.escuchas.push(f);
    return () => void (this.escuchas = this.escuchas.filter((x) => x !== f));
  }

  /** Revalida contra el grafo de ahora; cierra la herramienta si ya no aplica. Devuelve si algo cambió. */
  validar(): boolean {
    if (this.partes.length) return this.validarPartes();
    const v = this.segunMesa(seleccionValida(this.s, this.grafo));
    let cambio = v !== this.s;
    this.s = v;
    if (this.sub) {
      // Tras deshacer u otra operación: quedan los ids que siguen en la malla (D-101); si no queda ninguno, o la pieza ya no es la elegida, se limpia.
      const w = this.s.tipo === 'pieza' && this.s.pieza === this.sub.pieza ? seleccionValida(this.sub, this.grafo) : this.s;
      const nuevo = w.tipo === 'subelemento' ? w : null;
      if (nuevo !== this.sub) ((this.sub = nuevo), (cambio = true));
    }
    const herrAntes = this.herr;
    const pestAntes = this.pest;
    this.ajustarHerramienta();
    if (this.sub && !this.eligeSubelementos) ((this.sub = null), (cambio = true));
    if (this.s.tipo === 'nada') this.mas = false;
    const algo = cambio || herrAntes !== this.herr || pestAntes !== this.pest;
    if (algo) this.avisar();
    return algo;
  }

  /** Tras deshacer o cambiar el vehículo: las que ya no están se sueltan, y si dejaron de ser parte de un conjunto se eligen como siempre. */
  private validarPartes(): boolean {
    const hay = new Set(this.grafo.piezas.map((p) => p.uid));
    const quedan = this.partes.filter((u) => hay.has(u));
    if (this.sonPartes(quedan) && quedan.length === this.partes.length) return false;
    this.elegirDelArbol(quedan);
    return true;
  }
  /** ¿Dejan a medias algún conjunto cerrado? */
  private sonPartes(uids: readonly Uid[]): boolean {
    return this.mesa === null && !!this.grafo.conjuntos?.length && conConjuntosEnteros(this.grafo, uids).length > uids.length;
  }

  /** BL-T20-ARREGLOS (H1): lo que se toca en el árbol. Una pieza de un conjunto cerrado se elige sola, para mirarla y pintarla; el conjunto entero y las piezas sueltas, como siempre. */
  elegirDelArbol(pedidas: readonly Uid[]): void {
    const hay = new Set(this.grafo.piezas.map((p) => p.uid));
    const uids = [...new Set(pedidas)].filter((u) => hay.has(u));
    if (!this.sonPartes(uids)) return this.elegir(seleccionDePiezas(uids));
    if (uids.length === this.partes.length && uids.every((u, i) => u === this.partes[i])) return;
    this.s = NADA;
    this.sub = null;
    this.partes = uids;
    this.ajustarHerramienta();
    this.avisar();
  }

  /** Pone lo elegido (validado contra el grafo). Un punto abre Modelar · Puntos; dejar el punto vuelve a la pestaña Forma si la hay. */
  elegir(s: Seleccion): void {
    const v = this.segunMesa(seleccionValida(s, this.grafo));
    const habiaPartes = this.partes.length > 0;
    this.partes = [];
    if (!habiaPartes && mismaSeleccion(v, this.s)) {
      // Elegir la pieza del subelemento suelta el subelemento (sube un nivel).
      if (this.sub) ((this.sub = null), this.avisar());
      return;
    }
    this.s = v;
    this.sub = null;
    if (v.tipo === 'nada') this.mas = false;
    if (v.tipo === 'punto') {
      this.herr = 'modelar';
      this.pest = 'puntos';
    }
    this.ajustarHerramienta();
    this.sumandoPunto = false;
    this.avisar();
  }

  // — F11 (BL-T11-SUBSEL, D-101): vértices, aristas y caras —

  /**
   * La clase que se elige al tocar (segmento «Vértice · Arista · Cara» de la pestaña Malla, o V, A, C). Con un subelemento de otra clase elegido, se suelta
   * (vuelve a la pieza). null: la más cercana al toque.
   */
  elegirClaseSubelemento(c: ClaseSubelemento | null): void {
    if (c === this.claseSub && (!this.sub || this.sub.clase === c)) return;
    this.claseSub = c;
    if (this.sub && c !== null && this.sub.clase !== c) this.sub = null;
    this.avisar();
  }

  /**
   * Elige vértices, aristas o caras de la malla de una pieza (D-101): solo con Modelar abierto sobre esa pieza, que tiene malla. `sumar` (Mayús + clic o
   * «Elegir más»): suma o quita los ids de la misma clase; con otra clase o en otra pieza, empieza de nuevo. Los ids que no están en la malla no se toman.
   * Devuelve por qué no, si no se pudo.
   */
  elegirSubelemento(pieza: Uid, clase: ClaseSubelemento, ids: readonly IdSubelemento[], op: { sumar?: boolean } = {}): ResultadoAccion {
    const p = this.grafo.piezas.find((x) => x.uid === pieza);
    if (!p) return no('Esa pieza ya no está.');
    if (!p.malla) return no('Esa pieza aún no es malla: la primera operación de Modelar la pasa.');
    if (this.herr !== 'modelar') return no('Abre Modelar para elegir vértices, aristas o caras.');
    const validos = [...new Set(ids)].filter((id) => idSubelementoBienFormado(clase, id));
    if (clase === 'arista' && !aristasExisten(p.malla, validos as string[])) return no('Esa arista no está en la malla.');
    if (validos.length === 0) return no(`Elige un ${NOMBRE_SUBELEMENTO[clase][0].toLowerCase()} de la malla.`);
    const nuevo = seleccionValida({ tipo: 'subelemento', pieza, clase, ids: validos }, this.grafo);
    if (nuevo.tipo !== 'subelemento') return no(`Ese ${NOMBRE_SUBELEMENTO[clase][0].toLowerCase()} no está en la malla.`);
    let ids2 = nuevo.ids;
    if ((op.sumar || this.mas) && this.sub && this.sub.pieza === pieza && this.sub.clase === clase) {
      const antes = this.sub.ids;
      const quitar = ids2.every((id) => antes.includes(id));
      ids2 = quitar ? antes.filter((id) => !ids2.includes(id)) : [...antes, ...ids2.filter((id) => !antes.includes(id))];
    }
    if (this.s.tipo !== 'pieza' || this.s.pieza !== pieza) this.s = { tipo: 'pieza', pieza };
    this.sub = ids2.length ? { tipo: 'subelemento', pieza, clase, ids: ids2 } : null;
    this.avisar();
    return ok();
  }

  /** Suelta el subelemento (vuelve a la pieza). */
  soltarSubelemento(): void {
    if (!this.sub) return;
    this.sub = null;
    this.avisar();
  }

  /** F11: las acciones de la barra con un subelemento (`accionesDibujarPara`: Espejo · las de su clase · Quitar · Elegir más · Más), o las de siempre. */
  accionesMoldear(contextoF11?: ContextoAcciones['f11']): AccionMoldear[] {
    if (!this.sub) return this.acciones();
    return accionesDibujarPara(this.sub, this.grafo, this.def, { ...this.contexto(), ...(contextoF11 ? { f11: contextoF11 } : {}), f16: { listas: ['dibujar'] } }) as AccionMoldear[];
  }

  /** Elige un punto de la escultura de la pieza (S3). */
  elegirPunto(pieza: Uid, punto: string): void {
    this.elegir({ tipo: 'punto', pieza, punto });
  }

  /**
   * Un toque corto (o un clic) en la escena: en una pieza la elige; con «Elegir más» encendido o Mayús, la suma o la quita (S5, S6); en el suelo vacío suelta
   * la selección (salvo con «Elegir más», que no suelta por un toque perdido).
   */
  tocarPieza(uid: Uid | null, op: { sumar?: boolean } = {}): void {
    const sumar = op.sumar || this.mas;
    if (uid === null) {
      if (!sumar) this.elegir(NADA);
      return;
    }
    if (sumar && this.partes.length) return this.elegirDelArbol(this.partes.includes(uid) ? this.partes.filter((u) => u !== uid) : [...this.partes, ...conConjuntosEnteros(this.grafo, [uid]).filter((u) => !this.partes.includes(u))]);
    if (sumar) {
      const enteras = this.mesa === null ? conConjuntosEnteros(this.grafo, [uid]) : [uid];
      if (enteras.length === 1) return this.elegir(alternarEnSeleccion(this.s, uid));
      const antes = this.piezas;
      return this.elegir(seleccionDePiezas(antes.includes(uid) ? antes.filter((u) => !enteras.includes(u)) : [...antes, ...enteras]));
    }
    // Tocar otra vez la pieza del punto no suelta el punto; tocar otra pieza la elige sola.
    if (this.s.tipo === 'punto' && this.s.pieza === uid) return;
    this.elegir({ tipo: 'pieza', pieza: uid });
  }

  /** «Elegir lo unido» (S4): la pieza tocada y todo lo que cuelga de ella por uniones y soldaduras. */
  elegirLoUnido(desde?: Uid): ResultadoAccion {
    const base = desde ?? (this.s.tipo === 'grupo' ? this.s.ancla : this.piezas[0]);
    if (!base) return no('Elige una pieza primero.');
    const g = seleccionLoUnido(this.grafo, base);
    if (g.tipo !== 'grupo') return no('No hay nada más unido a esa pieza.');
    this.elegir(g);
    return ok(`Lo unido: ${g.piezas.length} piezas.`);
  }

  /**
   * Esc (`subirNivel`): suelta un nivel. «Elegir más» encendido → se apaga; una herramienta abierta → se cierra (con un punto elegido, el punto sube a su pieza);
   * algo elegido → nada. Devuelve qué soltó, o null si no había nada que soltar (para que la prueba o el modo Vía lo usen).
   */
  subirNivel(): 'elegirMas' | 'herramienta' | 'punto' | 'subelemento' | 'seleccion' | null {
    if (this.mas) {
      this.mas = false;
      this.avisar();
      return 'elegirMas';
    }
    // F11 (`Seleccion.md` v4): Esc suelta el subelemento y vuelve a la pieza, con Modelar abierto.
    if (this.sub) {
      this.sub = null;
      this.avisar();
      return 'subelemento';
    }
    if (this.s.tipo === 'punto') {
      this.s = { tipo: 'pieza', pieza: this.s.pieza };
      this.pest = pestanasModelar(this.defDe(this.s.pieza))[0] ?? null;
      if (this.pest === null) this.herr = null;
      this.avisar();
      return 'punto';
    }
    if (this.herr) {
      this.cerrarHerramienta();
      return 'herramienta';
    }
    if (this.s.tipo !== 'nada' || this.partes.length) {
      this.elegir(NADA);
      return 'seleccion';
    }
    return null;
  }

  private defDe(uid: Uid) {
    const p = this.grafo.piezas.find((x) => x.uid === uid);
    return p ? this.def(p.tipo) : undefined;
  }

  /** Las pestañas que aplican a la herramienta abierta con lo elegido de ahora (vacío con Ajustar o sin herramienta). */
  pestanas(h: HerramientaTaller | null = this.herr): PestanaHerramienta[] {
    if (!h) return [];
    const uids = this.piezas;
    if (h === 'modelar') return uids.length === 1 ? pestanasModelar(this.defDe(uids[0]!)) : [];
    if (h === 'conectar') return pestanasConectar(uids.map((u) => this.defDe(u)));
    return [...PESTANAS_HERRAMIENTA.ajustar];
  }

  /** Cierra la herramienta si ya no aplica a lo elegido y corrige la pestaña si la de ahora ya no aplica. */
  private ajustarHerramienta(): void {
    if (!this.herr) return;
    if (this.s.tipo === 'nada') return void ((this.herr = null), (this.pest = null), (this.sumandoPunto = false));
    if (this.s.tipo === 'punto') {
      if (this.herr !== 'modelar') this.herr = 'modelar';
      this.pest = 'puntos';
      return;
    }
    const id: IdAccionSeleccion = this.herr;
    const acciones = this.acciones();
    // «Unir» abre Conectar desde varias: la herramienta sigue aplicando si Conectar o Unir están en la barra.
    const sigue = acciones.some((a) => a.herramienta === this.herr && (a.id === id || a.id === 'unir'));
    if (!sigue && !(this.herr === 'conectar' && this.pestanas('conectar').length > 0)) {
      this.herr = null;
      this.pest = null;
      return;
    }
    const ps = this.pestanas();
    if (ps.length === 0) this.pest = null;
    else if (!this.pest || !ps.includes(this.pest)) this.pest = ps[0]!;
  }

  /** Abre una herramienta (con su pestaña). Si no aplica a lo elegido, no se abre y dice por qué. */
  abrirHerramienta(h: HerramientaTaller, pestana?: PestanaHerramienta): ResultadoAccion {
    if (this.s.tipo === 'nada') return no('Elige una pieza primero: las herramientas se abren desde lo elegido.');
    const ps = this.pestanas(h);
    const desdeBarra = this.acciones().find((a) => a.herramienta === h && (a.id === h || a.id === 'unir'));
    if (h !== 'conectar' || ps.length === 0) {
      if (!desdeBarra) return no(h === 'ajustar' ? 'Esta pieza no tiene nada que ajustar.' : h === 'modelar' ? 'Esta pieza no se modela: no tiene forma, puntos ni material.' : 'Conectar necesita una o dos piezas.');
      if (!desdeBarra.disponible) return no(desdeBarra.motivo ?? 'No se puede ahora.');
    }
    if (pestana && !ps.includes(pestana)) return no(`La pestaña ${pestana} no aplica a lo elegido.`);
    if (h !== 'modelar') this.sub = null;
    this.herr = h;
    this.pest = pestana ?? (h === 'modelar' && this.s.tipo === 'punto' ? 'puntos' : (ps[0] ?? null));
    if (this.s.tipo === 'punto' && h === 'modelar' && this.pest !== 'puntos') this.s = { tipo: 'pieza', pieza: this.s.pieza };
    this.sumandoPunto = false;
    this.avisar();
    return ok();
  }

  /** Cambia de pestaña dentro de la herramienta abierta. Dejar Puntos sube el punto elegido a su pieza. */
  elegirPestana(p: PestanaHerramienta): ResultadoAccion {
    if (!this.herr) return no('No hay ninguna herramienta abierta.');
    if (!this.pestanas().includes(p)) return no(`La pestaña ${p} no aplica a lo elegido.`);
    this.pest = p;
    if (p !== 'puntos' && this.s.tipo === 'punto') this.s = { tipo: 'pieza', pieza: this.s.pieza };
    this.sumandoPunto = false;
    this.avisar();
    return ok();
  }

  cerrarHerramienta(): void {
    if (!this.herr) return;
    this.herr = null;
    this.sub = null;
    this.pest = null;
    this.sumandoPunto = false;
    if (this.s.tipo === 'punto') this.s = { tipo: 'pieza', pieza: this.s.pieza };
    this.unir.reiniciar();
    this.avisar();
  }

  /** Lo que `accionesPara` no sabe del grafo: la prueba de caras, el portapapeles, la herramienta abierta y «Elegir más». */
  contexto(): ContextoAcciones {
    const g = this.grafo;
    const f10 = this.oyentes.contextoF10?.();
    return { seTocan: (a, b) => seTocan(g, this.def, a, b), hayCopia: this.hayCopia, herramientaAbierta: this.herr, eligiendoMas: this.mas, ...(f10 ? { f10 } : {}) };
  }

  /** Las acciones de la barra contextual y de su menú «Más» para lo elegido (con las de F10 si el taller da su contexto). */
  acciones(): AccionSeleccion[] {
    if (this.partes.length) return this.accionesParte();
    return apagarVolteadoSiNoSe(this.accionesSinPrevia(), () => this.motivoVolteado());
  }

  /**
   * Las acciones sin la comprobación previa de Volteado: las usa `aplicarAccion`, porque «Duplicar volteado» hace esa misma comprobación al aplicarse y
   * devuelve el mismo motivo (no se pregunta dos veces).
   */
  private accionesSinPrevia(): AccionSeleccion[] {
    return this.conF18(this.accionesDeAntes());
  }

  /** F18: «Solo esta» y Separar (o Unir y La otra, si está suelto) van primero; Espejo y Volteado pasan a «Más» para dejarles lugar. */
  private conF18(acciones: AccionSeleccion[]): AccionSeleccion[] {
    const f18 = this.oyentes.contextoF18?.();
    if (!f18 || this.s.tipo === 'nada' || this.s.tipo === 'punto') return acciones;
    const suyas = accionesF18Para(this.piezas, this.grafo, { f18: { listas: LISTAS_F18.filter((id) => id !== 'convertirEnKit' || this.oyentes.convertirEnKit), sueltas: [...f18.sueltas], viendoSueltas: f18.viendoSueltas } }, this.mesa) as unknown as AccionSeleccion[];
    const solo = f18.solo === null || !suyas.some((a) => (a.id as string) === 'separar') ? [] : [{ id: SOLO_ESTA as unknown as IdAccionSeleccion, etiqueta: 'Solo esta', herramienta: null, disponible: true, lugar: 'barra' as const, activa: f18.solo }];
    // Lo suelto ya está unido entre sí y «Unir» lo lleva al vehículo: el otro «Unir», el de las elegidas entre ellas, sobra.
    const quedan = suyas.some((a) => (a.id as string) === 'unirSuelta') ? acciones.filter((a) => a.id !== 'unir') : [...acciones];
    // De un conjunto, lo primero sigue siendo abrirlo en la mesa.
    const primero = quedan[0]?.id === ('mesa' as IdAccionSeleccion) ? quedan.splice(0, 1) : [];
    return [...primero, ...solo, ...suyas, ...quedan.map((a) => (a.id === 'espejo' || a.id === 'duplicarVolteado' ? { ...a, lugar: 'mas' as const } : a))];
  }

  private accionesDeAntes(): AccionSeleccion[] {
    const c = this.contexto();
    if (this.conjunto) return this.accionesConjunto(c);
    if (this.mesa !== null) return ordenarAccionesF10(accionesTallerPara(this.s, this.grafoParaSoldar(), this.def, c), { eligiendoMas: this.mas, f10: c.f10 !== undefined }).filter((a) => !FUERA_DE_LA_MESA.has(a.id));
    return this.conDibujar(ordenarAccionesF10(accionesTallerPara(this.s, this.grafoParaSoldar(), this.def, c), { eligiendoMas: this.mas, f10: c.f10 !== undefined }), c);
  }

  /** De una parte de un conjunto, solo abrirlo en la mesa: ahí se mueve, se copia y se quita. «Ver» lo suma la barra. */
  private accionesParte(): AccionSeleccion[] {
    const conjunto = this.parteDe!.conjunto;
    if (!conjunto || !this.oyentes.abrirMesa) return [];
    return accionesConjuntoPara({ tipo: 'conjunto', conjunto }, this.grafo, { f17: { listas: ['mesa'] } }).filter((a) => a.id === 'mesa') as unknown as AccionSeleccion[];
  }

  /** F17 (D-148): las de un conjunto elegido desde afuera: «Abrir en la mesa» primero, y las que se le hacen a una pieza entera. Lo de adentro se cambia en la mesa. */
  private accionesConjunto(c: ContextoAcciones): AccionSeleccion[] {
    const suyas = accionesTallerPara({ tipo: 'varias', piezas: this.piezas }, this.grafo, this.def, c);
    const otras = ordenarAccionesF10(suyas, { eligiendoMas: this.mas, f10: c.f10 !== undefined }).filter((a) => !DE_ADENTRO.has(a.id)).map((a) => (a.id === 'espejo' ? { ...a, lugar: 'mas' as const } : a));
    if (!this.oyentes.abrirMesa) return otras;
    const mesa = accionesConjuntoPara({ tipo: 'conjunto', conjunto: this.conjunto! }, this.grafo, { ...c, f17: { listas: ['mesa'] } }).find((a) => a.id === 'mesa');
    return mesa ? [mesa as unknown as AccionSeleccion, ...otras] : otras;
  }

  /** F16 (D-144): «Dibujar» en la barra de una pieza que se moldea, después de Espejo (antes de lo demás si no está). El id es de `IdAccionF16`, que la barra pinta igual. */
  private conDibujar(acciones: AccionSeleccion[], c: ContextoAcciones): AccionSeleccion[] {
    if (this.s.tipo !== 'pieza') return acciones;
    const a = accionesDibujarPara(this.s, this.grafo, this.def, { ...c, f16: { listas: ['dibujar'] } }).find((x) => x.id === 'dibujar');
    if (!a) return acciones;
    const i = acciones.findIndex((x) => (x.id as string) === 'espejo') + 1;
    return [...acciones.slice(0, i), a as AccionSeleccion, ...acciones.slice(i)];
  }

  private memoVolteado: { grafo: GrafoVehiculo; clave: string; motivo: string | null } | null = null;
  /**
   * BL-T11-DEUDA (`Simetria.md` SM6): por qué «Duplicar volteado» no se puede con lo elegido de ahora (null si se puede), con la misma comprobación que lo
   * hace (`motivoSinVolteado` de `simetria.ts`). Se recuerda mientras no cambien el grafo ni lo elegido: la barra se repinta seguido.
   */
  private motivoVolteado(): string | null {
    const g = this.grafo;
    const clave = JSON.stringify(this.s);
    if (this.memoVolteado && this.memoVolteado.grafo === g && this.memoVolteado.clave === clave) return this.memoVolteado.motivo;
    const motivo = motivoSinVolteado(g, this.def, this.piezas);
    this.memoVolteado = { grafo: g, clave, motivo };
    return motivo;
  }

  private memoSoldar: { grafo: GrafoVehiculo; clave: string; r: GrafoVehiculo } | null = null;
  /** BL-VR-6: el grafo con las uniones de contacto que faltan entre lo elegido, para que Soldar se ofrezca (y su motivo) como lo hará `soldar()`. */
  private grafoParaSoldar(): GrafoVehiculo {
    const g = this.grafo;
    if (this.s.tipo !== 'varias' && this.s.tipo !== 'grupo') return g;
    const clave = JSON.stringify(this.s);
    if (this.memoSoldar && this.memoSoldar.grafo === g && this.memoSoldar.clave === clave) return this.memoSoldar.r;
    const r = conUnionesDeContacto(g, this.def, this.piezas);
    this.memoSoldar = { grafo: g, clave, r };
    return r;
  }

  /** F10: lo que se ofrece sin nada elegido (Espejo; Elegir todo y Por caja llegan en la tanda 6). */
  accionesSinNada(): AccionSeleccion[] {
    return accionesSinSeleccion(this.grafo, this.def, this.contexto());
  }

  /** La línea de la placa (sin la masa, que suma la hoja de stats). */
  nombre(): string {
    const conjunto = this.conjunto;
    if (conjunto) return this.grafo.conjuntos!.find((c) => c.id === conjunto)!.nombre;
    if (this.esTodo) return `Todo el vehículo · ${this.piezas.length} piezas`;
    if (this.sub) {
      const sub = this.sub;
      const p = this.grafo.piezas.find((x) => x.uid === sub.pieza);
      if (p?.malla) {
        const pose = { q: cuaternionDe(p.rotacion), pos: new Vector3(...p.posicion), sx: p.espejada ? -1 : 1 };
        const aVehiculoMm = (mm: readonly number[]) => new Vector3((pose.sx * mm[0]!) / MM_POR_M, mm[1]! / MM_POR_M, mm[2]! / MM_POR_M).applyQuaternion(pose.q).add(pose.pos).multiplyScalar(MM_POR_M).toArray();
        return placaDeSubelemento(p.malla, sub, p.nombre ?? this.def(p.tipo)?.nombre ?? 'Pieza faltante', aVehiculoMm);
      }
    }
    return nombreDeSeleccion(this.partes.length ? seleccionDePiezas(this.partes) : this.s, this.grafo, this.def, { seTocan: (a, b) => seTocan(this.grafo, this.def, a, b) });
  }

  /**
   * Hace lo que dice la acción `id` de la barra o del menú «Más» con lo elegido de ahora. Una acción que no aplica, o que aplica pero está apagada, no hace
   * nada y devuelve su motivo (el mismo que muestra el botón). Cada cambio del grafo es un solo paso de deshacer.
   */
  aplicarAccion(id: IdAccionSeleccion): ResultadoAccion {
    const parte = this.parteDe;
    if (parte) {
      if ((id as string) === 'mesa' && this.accionesParte().length) return this.oyentes.abrirMesa!(parte.conjunto!);
      // Lo que no toca lo elegido (el espejo, elegir todo, pegar) sigue como sin nada elegido.
      if (!this.accionesSinNada().some((x) => x.id === id)) return no(this.motivoParte());
    }
    const a = (this.s.tipo === 'nada' ? this.accionesSinNada() : this.accionesSinPrevia()).find((x) => x.id === id);
    if (!a) return no(this.s.tipo === 'nada' ? 'No hay nada elegido.' : 'Esa acción no aplica a lo elegido.');
    if (!a.disponible) return no(a.motivo ?? 'No se puede ahora.');
    const uids = this.piezas;
    if ((id as string) === 'mesa') return this.oyentes.abrirMesa!(this.conjunto!);
    if ((id as string) === 'convertirEnKit') return this.oyentes.convertirEnKit!(this.conjunto!);
    if ((id as string) === SOLO_ESTA || (LISTAS_F18 as readonly string[]).includes(id)) return this.oyentes.accionF18!(id as unknown as IdAccionF18);
    switch (id) {
      case 'ajustar':
      case 'modelar':
      case 'conectar':
        // Tocar la herramienta abierta la cierra (alternar, S7).
        if (this.herr === id) return (this.cerrarHerramienta(), ok());
        return this.abrirHerramienta(id);
      case 'unir':
        return this.prepararUnir();
      case 'soldar':
        return this.soldar();
      case 'guardar':
        if (!this.oyentes.guardarEnsamble) return no('La biblioteca de ensambles no está disponible aquí.');
        this.oyentes.guardarEnsamble(uids);
        return ok();
      case 'duplicar':
        return this.duplicar();
      case 'quitar':
        return this.quitar();
      case 'elegirMas':
        this.mas = !this.mas;
        this.avisar();
        return ok(this.mas ? 'Toca otras piezas para sumarlas o quitarlas. Esc termina.' : undefined);
      case 'quitarPunto':
        return this.quitarPuntoElegido();
      case 'sumarPunto':
        this.sumandoPunto = !this.sumandoPunto;
        this.avisar();
        return ok(this.sumandoPunto ? 'Toca la superficie de la pieza donde va el punto nuevo.' : undefined);
      case 'mas':
        return ok();
      case 'copiar':
        return this.copiar();
      case 'pegar':
        return this.pegarCopia();
      case 'elegirLoUnido':
        return this.elegirLoUnido();
      case 'encuadrar':
        this.oyentes.encuadrar?.(uids);
        return ok();
      case 'anclarBanco':
        return this.anclarBanco();
      case 'tamano':
      case 'pasoGiro':
      case 'pasoMover':
        // Filas de pasos de «Más» (`Gizmo.md` G2): llevan un valor (factor, grados, metros); las aplica el taller con `escalar` o sus `ponerPaso*`.
        return ok();
      case 'reparar':
        // F13 (BL-VR-19): la barra pide `bl:reparar` con lo elegido; lo aplica el taller (`src/editor/taller/ajustar.ts`) como un paso del historial.
        return ok();
      case 'elegirTodo':
        return this.elegirTodo();
      case 'espejo':
      case 'duplicarVolteado':
      case 'modoTecnico':
      case 'elegirCaja':
      case 'guardarComoPieza':
        // F10: las hacen el taller y `src/main.ts` (estado de la sesión, escena, hoja técnica).
        if (!esAccionF10(id) || !this.oyentes.accionF10) return no('Llega en F10.');
        return this.oyentes.accionF10(id, uids);
    }
  }

  // ——— Acciones que cambian el grafo ———

  /** Unir (S5, dos piezas que no se tocan): abre Conectar · Unir con la primera como base y la segunda como brazo, listas para elegir el tipo y confirmar. */
  private prepararUnir(): ResultadoAccion {
    const [a, b] = this.piezas;
    if (!a || !b) return no('Unir junta exactamente 2 piezas.');
    const g = this.modelo.grafo;
    const pa = g.piezas.find((p) => p.uid === a)!;
    const pb = g.piezas.find((p) => p.uid === b)!;
    const da = this.def(pa.tipo);
    const db = this.def(pb.tipo);
    if (!da || !db) return no('Hay una pieza cuyo tipo ya no está en el catálogo.');
    // El giro va en la cara de la base que mira al brazo: el punto de su caja más cercano al centro del brazo.
    const cb = new Vector3(...pb.posicion);
    const punto = cajaPieza(da, pa).clampPoint(cb, new Vector3());
    const normal = cb.clone().sub(punto);
    if (normal.lengthSq() < 1e-9) normal.set(0, 1, 0);
    normal.normalize();
    this.unir.reiniciar();
    this.unir.tocar(g, this.def, { pieza: a, punto, normal });
    this.unir.tocar(g, this.def, { pieza: b, punto: cb, normal: normal.clone().negate() });
    this.herr = 'conectar';
    this.pest = 'unir';
    this.avisar();
    return ok(`${nombrePieza(g, a, this.def)} es la base y ${nombrePieza(g, b, this.def)} el brazo: elige el tipo y toca «Unir».`);
  }

  /** «Unir» de la hoja Conectar · Unir: aplica la unión elegida (un paso de deshacer). */
  confirmarUnir(): ResultadoAccion {
    const tipo = this.unir.tipo;
    const r = this.unir.confirmar(this.modelo.grafo, this.def);
    if (!r.ok) return no(`No se puede unir: ${r.motivo}.`);
    this.modelo.aplicarCambio(r.grafo);
    return ok(`${r.cambiada ? 'Unión cambiada a' : 'Unidas con'} ${NOMBRE_UNION[tipo]}.${r.notas.length ? ` ${r.notas.join(' ')}` : ''}`);
  }

  /** Soldar: la autoridad es `soldar()` de `src/vehiculo/soldadura.ts`; lo elegido pasa a ser el grupo soldado. */
  soldar(): ResultadoAccion {
    // BL-VR-6: las que se tocan y nunca quedaron unidas se unen antes (Soldar no pide una unión que no se ve).
    const r = soldar(conUnionesDeContacto(this.modelo.grafo, this.def, this.piezas), this.def, this.piezas);
    if (!r.ok) return no(`No se puede soldar: ${r.motivo}.`);
    this.modelo.aplicarCambio(r.grafo);
    this.elegir(seleccionDePiezas(r.piezas));
    return ok(`${r.piezas.length} piezas soldadas en una.`);
  }

  /** Conectar · Soldar · Separar: quita la soldadura de lo elegido (las piezas siguen unidas). */
  separar(): ResultadoAccion {
    const uid = this.piezas.find((u) => estaSoldada(this.grafo, u));
    if (!uid) return no('Lo elegido no está soldado.');
    const r = desoldar(this.modelo.grafo, uid);
    if (!r.ok) return no(r.motivo);
    this.modelo.aplicarCambio(r.grafo);
    return ok(`${r.piezas.length} piezas separadas: siguen unidas, sin la soldadura.`);
  }

  /**
   * Duplicar: copia lo elegido (con sus uniones de adentro y su soldadura) justo al lado, en el primer lado libre: +X, −X, +Z, −Z o arriba; lo elegido pasa a
   * ser la copia.
   */
  private duplicar(): ResultadoAccion {
    const g = this.modelo.grafo;
    const lleno = this.sinSitioParaOtra();
    if (lleno) return no(lleno);
    const caja = new Box3();
    for (const u of grupoDe(g, this.piezas)) {
      const p = g.piezas.find((x) => x.uid === u)!;
      const d = this.def(p.tipo);
      if (d) caja.union(cajaPieza(d, p));
    }
    const t = caja.getSize(new Vector3());
    const r3 = (x: number) => Math.round(x * 10000) / 10000;
    const lados: [number, number, number][] = [[r3(t.x), 0, 0], [-r3(t.x), 0, 0], [0, 0, r3(t.z)], [0, 0, -r3(t.z)], [0, r3(t.y), 0]];
    let r = duplicarGrupo(g, this.def, this.piezas, lados[0]);
    for (const lado of lados.slice(1)) {
      if (r.ok) break;
      const otro = duplicarGrupo(g, this.def, this.piezas, lado);
      if (otro.ok) r = otro;
    }
    if (!r.ok) return no(`No se puede duplicar: no hay lugar libre al lado (${r.motivo}).`);
    this.modelo.aplicarCambio(r.grafo);
    this.elegir(seleccionDePiezas(r.piezas));
    return ok(`Duplicada${r.piezas.length > 1 ? 's' : ''} ${r.piezas.length} pieza${r.piezas.length > 1 ? 's' : ''}.${r.avisos.length ? ` ${r.avisos.join(' ')}` : ''}`);
  }

  /** F24: la copia de lo elegido pasaría del máximo de motores propios. */
  private sinSitioParaOtra(): string | null {
    const g = this.grafo;
    const van = new Set(grupoDe(g, this.piezas));
    return sinSitioParaMotores(g, g.piezas.filter((p) => van.has(p.uid)));
  }

  /** Quitar: lo elegido sale del vehículo en un solo paso de deshacer (sin pedir confirmar: Deshacer está a la vista, S10). */
  private quitar(): ResultadoAccion {
    let g = this.modelo.grafo;
    const uids = this.piezas;
    // Lo que no se ve no se borra: quien pulsa Supr no sabría qué se fue.
    const ocultas = uids.filter(this.estaOculta).length;
    if (ocultas) return no(`${ocultas === uids.length ? 'Lo elegido está oculto' : `${ocultas} de las ${uids.length} elegidas ${ocultas === 1 ? 'está oculta' : 'están ocultas'}`}: muéstralo antes de quitarlo.`);
    const conjunto = this.conjunto && this.nombre();
    for (const u of uids) g = grafoSin(g, u);
    this.modelo.aplicarCambio(g);
    this.elegir(NADA);
    if (conjunto) return ok(`«${conjunto}» quitado. Deshacer lo devuelve.`);
    return ok(`Quitada${uids.length > 1 ? 's' : ''} ${uids.length} pieza${uids.length > 1 ? 's' : ''}. Deshacer la${uids.length > 1 ? 's' : ''} devuelve.`);
  }

  private quitarPuntoElegido(): ResultadoAccion {
    if (this.s.tipo !== 'punto') return no('Elige un punto primero.');
    const { pieza, punto } = this.s;
    const r = quitarPunto(this.modelo.grafo, this.def, pieza, punto, { vecinas: this.vecinas });
    if (!r.ok) return no(`No se puede quitar el punto: ${r.motivo}.`);
    this.modelo.aplicarCambio(r.grafo);
    this.elegir({ tipo: 'pieza', pieza });
    this.herr = 'modelar';
    this.pest = 'puntos';
    this.avisar();
    return ok(`Punto ${punto} quitado.`);
  }

  /** Suma un punto en el medio de la arista más cercana al punto elegido (o la primera arista) y lo elige: «Sumar punto» sin tocar la superficie. */
  sumarPuntoJunto(): ResultadoAccion {
    const uid = this.piezas[0];
    if (!uid) return no('Elige una pieza primero.');
    const e = esculpidoActual(this.modelo.grafo, this.def, uid);
    if (!e) return no('Esta pieza no se esculpe.');
    const desde = this.s.tipo === 'punto' ? this.s.punto : null;
    const aristas = aristasConCentro(e);
    const arista = (desde ? aristas.find((x) => x.arista.includes(desde)) : undefined) ?? aristas[0];
    if (!arista) return no('La pieza no tiene aristas donde sumar.');
    const r = sumarPunto(this.modelo.grafo, this.def, uid, arista.arista, { vecinas: this.vecinas });
    if (!r.ok || !r.id) return no(`No se puede sumar el punto: ${r.motivo ?? 'esa forma no es válida'}.`);
    this.modelo.aplicarCambio(r.grafo);
    this.sumandoPunto = false;
    this.elegirPunto(uid, r.id);
    return ok(`Punto ${r.id} sumado.`);
  }

  private copiar(): ResultadoAccion {
    if (this.piezas.length > 1) return this.copiarVarias();
    const r = copiarPieza(this.grafo, this.def, this.piezas[0]);
    if (!r.ok) return no(`No se copió: ${r.motivo}.`);
    this.copia = r.copia;
    this.copiaGrupo = null;
    this.avisar();
    return ok(`${textoCopia(r.copia)}. Pegar la engancha a un punto de unión.`);
  }

  /** F10: copia todo lo elegido (varias, lo unido o todo el vehículo) con sus uniones de adentro. Ctrl + C con varias piezas llega aquí. */
  copiarVarias(): ResultadoAccion {
    const r = copiarGrupo(this.grafo, this.def, this.piezas);
    if (!r.ok) return no(`No se copió: ${r.motivo}.`);
    this.copiaGrupo = r.copia;
    this.copia = null;
    this.avisar();
    return ok(`${textoCopiaGrupo(r.copia)}. Pegar (Ctrl + V) las pone donde toques.`);
  }

  /** Pegar lo copiado, haya algo elegido o no (Ctrl + V, la barra, el menú del vacío): una pieza como candidata (BL-VR-4), varias con `pegarGrupo`. */
  pegarCopia(): ResultadoAccion {
    const lleno = sinSitioParaMotores(this.grafo, this.copiaGrupo?.piezas ?? (this.copia ? [this.copia.extras] : []));
    if (lleno) return no(lleno);
    if (this.copiaGrupo) {
      const faltante = this.copiaGrupo.piezas.find((p) => !this.def(p.tipo));
      if (faltante) return no('Una de las piezas copiadas ya no está en el catálogo.');
      if (!this.oyentes.pegarGrupo) return no('Pegar necesita la escena: no está disponible aquí.');
      this.oyentes.pegarGrupo(this.copiaGrupo);
      return ok(`Pegar · ${this.copiaGrupo.piezas.length} piezas: toca dónde van.`);
    }
    if (!this.copia) return no('No hay nada copiado: usa Copiar primero.');
    if (!this.def(this.copia.tipo)) return no('La pieza copiada ya no está en el catálogo.');
    if (!this.oyentes.pegar) return no('Pegar necesita la escena: no está disponible aquí.');
    this.oyentes.pegar(this.copia);
    return ok('Engancha la copia a un punto de unión.');
  }

  /** F10 (D-93, S13): elige todas las piezas del vehículo (Ctrl + A, «Todo»). */
  elegirTodo(): ResultadoAccion {
    const g = this.grafo;
    if (g.piezas.length === 0) return no('No hay piezas que elegir.');
    // Lo oculto se queda fuera; de un conjunto con algo a la vista va entero, como al tocarlo.
    const visibles = g.piezas.filter((p) => (this.mesa === null || p.conjunto === this.mesa) && !this.estaOculta(p.uid)).map((p) => p.uid);
    if (!visibles.length) return no('Todo está oculto: toca «Mostrar todo».');
    const enteras = this.mesa === null ? conConjuntosEnteros(g, visibles) : visibles;
    const quedanFuera = g.piezas.filter((p) => (this.mesa === null || p.conjunto === this.mesa) && !enteras.includes(p.uid)).length;
    this.elegir(quedanFuera ? seleccionDePiezas(enteras) : seleccionTodo(g));
    if (quedanFuera) return ok(`Lo que se ve · ${this.piezas.length} pieza${this.piezas.length === 1 ? '' : 's'}. ${quedanFuera === 1 ? 'La oculta queda' : `Las ${quedanFuera} ocultas quedan`} fuera.`);
    if (this.mesa !== null) return ok(`Todo el conjunto · ${this.piezas.length} pieza${this.piezas.length === 1 ? '' : 's'}.`);
    return ok(`Todo el vehículo · ${g.piezas.length} pieza${g.piezas.length > 1 ? 's' : ''}.`);
  }

  /**
   * F10 (D-93, S12): elige lo que toca la caja (`seleccionPorCaja`). Con `sumar` (Mayús, o «Elegir más» encendido) lo suma a lo elegido.
   * Una caja que no toca nada sin sumar suelta la selección, como tocar el vacío.
   */
  elegirPorCaja(caja: CajaSeleccion, sumar = false): ResultadoAccion {
    const antes = this.piezas.length;
    const s = seleccionPorCaja(caja, this.grafo, sumar || this.mas ? this.s : undefined);
    this.elegir(s);
    const n = this.piezas.length;
    if (n === 0) return ok('La caja no tocó ninguna pieza.');
    return ok(sumar || this.mas ? `Caja · ${n - antes > 0 ? `+${n - antes}` : 'ninguna nueva'} · ${n} elegidas.` : `Caja · ${n} pieza${n > 1 ? 's' : ''}.`);
  }

  /** El portapapeles de Copiar y Pegar (lo escriben también Ctrl+C con el cursor encima y el taller). Una pieza copiada vacía la copia de varias. */
  ponerCopia(c: PiezaCopiada | null): void {
    this.copia = c;
    if (c) this.copiaGrupo = null;
  }

  /** Copia una pieza sin elegirla (Ctrl+C con el cursor encima). */
  copiarPieza(uid: Uid): ResultadoAccion {
    const r = copiarPieza(this.grafo, this.def, uid);
    if (!r.ok) return no(`No se copió: ${r.motivo}.`);
    this.copia = r.copia;
    this.copiaGrupo = null;
    this.avisar();
    return ok(`${textoCopia(r.copia)}.`);
  }

  private anclarBanco(): ResultadoAccion {
    const uid = this.piezas[0]!;
    const soltar = this.grafo.anclaBanco === uid;
    this.modelo.fijarAnclaBanco(soltar ? null : uid);
    return ok(soltar ? 'Suelta del banco.' : 'Anclada al banco: queda fija a la mesa al probar en el banco.');
  }

  /** «Tamaño ×½ … ×2» del menú del grupo (`FACTORES_ESCALA`): escala lo elegido alrededor de su centro. */
  escalar(factor: number): ResultadoAccion {
    if (!(FACTORES_ESCALA as readonly number[]).includes(factor)) return no(`El tamaño cambia en ${FACTORES_ESCALA.join(', ')} veces.`);
    if (this.piezas.length === 0) return no('Elige una o más piezas.');
    const r = escalarGrupo(this.modelo.grafo, this.def, this.piezas, factor);
    if (!r.ok) return no(`No se puede: ${r.motivo}.`);
    this.modelo.aplicarCambio(r.grafo);
    return ok(r.avisos.join(' ') || undefined);
  }

  /** La pieza que se renombra: la elegida o la mirada, si es una sola. */
  private get unaSola(): Uid | null {
    if (this.partes.length) return this.partes.length === 1 ? this.partes[0]! : null;
    return this.s.tipo === 'pieza' ? this.s.pieza : null;
  }

  /** Renombrar desde la placa de lo elegido (decisión del central, F9): B3 dibuja el campo y manda el texto; vacío vuelve al nombre del catálogo. Un conjunto (H13) siempre tiene nombre. */
  comprobarNombre(texto: string): string | null {
    if (this.conjunto) return nombreConjuntoBienFormado(texto.replace(/\s+/g, ' ').trim()) ? null : `El nombre de un conjunto lleva de 1 a ${LARGO_MAX_NOMBRE_PIEZA} letras.`;
    const pieza = this.unaSola;
    if (!pieza) return 'Se renombra una pieza a la vez.';
    const r = comprobarNombrePieza(this.grafo, pieza, texto, this.def);
    return r.ok ? null : r.motivo;
  }

  renombrar(texto: string): ResultadoAccion {
    const conjunto = this.conjunto;
    const pieza = this.unaSola;
    if (!conjunto && !pieza) return no('Se renombra una pieza a la vez.');
    if (!conjunto && texto.trim() === '') return (this.modelo.nombrarPieza(pieza!, null, this.def), ok());
    const motivo = this.comprobarNombre(texto);
    if (motivo) return no(motivo);
    if (conjunto) this.modelo.nombrarConjunto(conjunto, texto);
    else this.modelo.nombrarPieza(pieza!, texto, this.def);
    return ok();
  }
}
