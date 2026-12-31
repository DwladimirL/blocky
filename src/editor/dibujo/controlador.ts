// Nodo `dibujo-caras` (D-144, F16 · BL-T16-DIBUJAR): «Dibujar» en las caras. Tres gestos: elegir la forma, arrastrar en la cara y jalar el asa del hondo. Al
// soltar queda solo el contorno; con su primer hondo pasa a ser un dibujo de la pieza (`PiezaColocada.rasgos`). Cada cambio de un dibujo es UN paso de deshacer.
// Aquí está la lógica, sin DOM: el puntero llega de `src/arranque/gizmo.ts`, las teclas por la capa `seleccion` del taller, y la pantalla (`src/ui/modelar/`,
// `src/render/dibujo-cara.ts`) lee `estado()` y avisa por estos métodos. La malla la hace el núcleo (`src/catalogo/malla/rasgos/`).
import type { Uid, Vec3 } from '../../contratos/comunes';
import type { AccionesEntrada } from '../../contratos/entrada';
import { PASO_HONDO_MM } from '../../contratos/entrada';
import type { IdCara, MallaPieza } from '../../contratos/malla';
import { MM_POR_M, volumenMallaMm3 } from '../../contratos/malla';
import { pasosDePieza, type PasoPieza } from '../../contratos/pasos';
import type { ContornoPendiente, FormaRasgo, ParteDibujo, PlanoCara, PuntoCara, Rasgo } from '../../contratos/rasgos';
import { CIERRE_CONTORNO_PX, HONDO_INICIAL_MM, MAX_BARRAS_REJILLA, MAX_RASGOS_POR_PIEZA, MEDIDA_MIN_RASGO_MM, huellaDeMalla, mismoDibujo, nombreDeRasgo } from '../../contratos/rasgos';
import type { IdAsaRasgo } from '../../contratos/seleccion';
import { asasDeRasgo, esMoldeable } from '../../contratos/seleccion';
import type { DefinicionPieza } from '../../contratos/catalogo';
import type { GrafoVehiculo, PiezaColocada } from '../../contratos/vehiculo';
import {
  borrarRasgo,
  cambiarRasgo,
  caraTocada,
  carasPlanas,
  contornoDeTrazo,
  contornosDeRasgo,
  formaDePartida,
  hondoMaximo,
  lineaDeTrazo,
  mallaDelMolde,
  medidasDeForma,
  moldeDeHondo,
  puntoDeCara,
  puntoEnCara,
  rasgoEnPunto,
  type CambioRasgo,
  type CaraDePieza,
  type FallaRasgos,
  type MoldeHondo,
} from '../../catalogo/malla/rasgos';
import { conMedida } from '../../historial/nombres';
import type { BuscarDef } from '../../vehiculo/geometria';
import { masaKg, volumenM3 } from '../../vehiculo/geometria';
import type { ModeloVehiculo } from '../../vehiculo/modelo';
import type { Escena } from '../../render/escena';
import type { EditorSeleccion, ResultadoAccion } from '../seleccion';
import { carasDePasos, listaDe, mallaHasta } from '../pasos';
import { conHondo, dibujosALaVista, dibujosFundidos, grafoConDibujos, nombrePasoDibujo, pasosConDibujos, piezaConDibujos, textoHondo, textoMedida, type ClaseCambio } from './cambio';
import { caraDePlano, carasDeFrente, carasParaRecorrer, centroDeContorno, contornoEnPlano, dentroDeVueltas, ladoDeCara, seSaleDeCara } from './cara';
import {
  AJUSTES_INICIALES,
  conTamano,
  dibujoDeArrastre,
  dibujoDeTeclado,
  ejesDelDibujo,
  giroNormal,
  HERRAMIENTAS_DIBUJO,
  medidaConIman,
  PASO_GIRO_GRADOS,
  PASO_MOVER_LARGO_MM,
  PASO_MOVER_MM,
  puntoConIman,
  type AjustesDibujo,
  type HerramientaDibujo,
  type ImanMm,
  type Trazado,
} from './gestos';
import { lugarDeAsas, type Px } from './asas';
import { alturaDeRayo, caraBajoRayo, deLadoGrados, direccionEnVehiculo, enVehiculoM, rayoEnPieza, uvDeRayo, type Rayo } from './marco';
import { cambiarConCotas, cotaDeTamano, jalarConCotas, juntarDibujos, MedidasDibujo, repartirCotas, seJala, sinMedida, type EstadoMedidas, type DibujoDeCara } from './medidas';
import { ContornosPendientes, listaParaNombrar } from './pendientes';
import { piezaNuevaDeDibujo } from './pieza-nueva';
import type { MallaDibujada } from '../../render/malla-dibujada';
import type { CalculoPrevia, LlegadaPrevia } from './previa';
import { AVISO_A_MALLA, AVISO_BORDE, avisoPared, avisoSigno, errorDe, PARED_AL_JALAR_MM, textoFundidos, textoMedidaImposible, type ErrorDibujo } from './textos';

/** Lo que el taller le presta. */
export interface AnfitrionDibujar {
  readonly sel: EditorSeleccion;
  readonly def: BuscarDef;
  readonly modelo: ModeloVehiculo;
  readonly escena: Pick<Escena, 'rayoPantalla' | 'raycastPiezas' | 'aPantalla' | 'asaBajo' | 'lienzo'>;
  /** No hay ninguna herramienta ni pieza en la mano: tocar un dibujo lo abre. */
  readonly manosLibres: boolean;
  readonly esperandoChoque: boolean;
  sincronizarPanel(): void;
  aviso(texto: string): void;
  abrirModelar(): ResultadoAccion;
  /** Un paso de deshacer con su nombre; el choque de esas piezas se calcula después, fuera del cuadro. false si no se aplicó (el espejo no lo dejó). */
  aplicar(g: GrafoVehiculo, piezas: Uid[], nombre: string): boolean;
}

/** Un aviso que no frena: llegó a la pared, se sale de la cara, o el signo menos lo pasó al otro lado. */
export interface NotaDibujo {
  motivo: 'pared' | 'borde' | 'signo';
  texto: string;
}

/** Un dibujo a la vista: `hondoMm` 0 es solo el contorno. */
export type DibujoVivo = ContornoPendiente & { hondoMm: number; atravesar?: true };

export type EtapaDibujar = 'elegir' | 'dibujando' | 'contorno' | 'hecho';

interface GestoTrazo {
  tipo: 'trazo';
  puntero: number;
  x: number;
  y: number;
  cara: CaraDePieza;
  /** El punto tocado en la pieza (mm): para saber si hay un dibujo ahí. */
  puntoMm: Vec3;
  desde: PuntoCara;
  hasta: PuntoCara;
  puntos: PuntoCara[];
  px: [number, number];
  movido: boolean;
  dedo: boolean;
  /** La cara no sirve: por qué, con el lugar. */
  falla: FallaRasgos | null;
}
interface GestoAsa {
  tipo: 'asa';
  asa: IdAsaRasgo;
  antes: DibujoVivo;
  ahora: DibujoVivo;
  uv0: PuntoCara | null;
  alt0: number | null;
  x: number;
  y: number;
  limite: { hundirMm: number; levantarMm: number } | null;
  /** Píxeles por mm en la cara, para jalar el hondo con la cara de frente. */
  pxPorMm: number;
  /** Del asa del hondo al borde que mueve (px): se mide ahí, así el borde va con el dedo. */
  corre: [number, number];
  pared: string | null;
  /** La pieza sin este dibujo, para armar el molde del hondo (H4). */
  sin: MallaPieza | null;
  molde: MoldeHondo | null;
  /** La malla de ese molde, ya dibujada, si la trajo el worker. */
  dibujada: MallaDibujada | null;
  /** La forma de la que parten los dibujos de la pieza: lo que rehace el worker. */
  base: MallaPieza | null;
  /** Sube con cada cambio de medida, y la que ya se ve: un resultado de una más vieja no la pisa. */
  version: number;
  vista: number;
  /** Lo que se ve salió del molde de un dibujo tallado con el CSG: con el dedo quieto se rehace entera, por si ahí no cabe. */
  porRepasar: boolean;
  /** Con medidas en la cara (F23), todos sus dibujos como van quedando: jalar uno puede mover otros. */
  grupo: DibujoDeCara | null;
}
interface GestoToque {
  tipo: 'toque';
  x: number;
  y: number;
  t: number;
}

/** De qué posición del dedo es un cálculo de la vista previa. */
export interface MarcaPrevia {
  gesto: object;
  version: number;
  hondoMm: number;
  /** Cuándo llegó el dedo ahí. */
  movMs: number;
  /** Se pidió con el dedo quieto, para comprobar lo que ya se ve. */
  repaso: boolean;
}

/** Lo que se ve mientras se jala o se dibuja sobre algo con hondo: la malla como quedaría. */
export interface PreviaDibujo {
  pieza: PiezaColocada;
  volumenMm3: number;
  triangulos: number;
  /** De qué molde salió y a qué hondo: la escena corre los mismos vértices en la geometría que ya tiene. */
  molde: MoldeHondo | null;
  hondoMm: number;
  /** La malla (la del molde, si hay uno) lista para la escena; null si la tiene que armar ella. */
  dibujada: MallaDibujada | null;
}

const MOVIMIENTO_PX = 5;
const TOQUE_PX = 8;
/** A menos de esto de un borde, el toque es del borde. */
const LADO_RATON_PX = 10;
const LADO_DEDO_PX = 20;
const TOQUE_MS = 350;
/** Desde este ángulo la cara se ve tan de lado que se ofrece mirarla de frente (`DibujarEnCara.md`, 7). */
export const DE_LADO_GRADOS = 65;
/** Con la cara más chica que esto en pantalla, el dedo tapa lo que dibuja: también se ofrece. */
export const CARA_CHICA_PX = 160;
/** Con el dedo quieto este rato, lo que salió del molde de un dibujo tallado con el CSG se rehace entero: ahí el CSG puede no salir, y se ve antes de soltar. */
const REPASO_MS = 350;

const ahoraMs = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
/** Deja lo que tardó en las medidas del navegador (`performance.measure`): las lee la prueba de punta a punta y el panel de rendimiento. */
const medir = (nombre: 'bl:dibujar-previa' | 'bl:dibujar-rehacer' | 'bl:dibujar-alcance', ms: number, detail?: { molde: boolean }): number => {
  if (typeof performance !== 'undefined' && typeof performance.measure === 'function') {
    performance.clearMeasures(nombre);
    performance.measure(nombre, { start: Math.max(0, performance.now() - ms), duration: ms, detail });
  }
  return ms;
};
const conCotas = (r: Rasgo, cotas: Rasgo['cotas']): Rasgo => {
  const { cotas: _c, ...resto } = r;
  return cotas?.length ? { ...resto, cotas } : resto;
};
const igual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const sinHondo = (d: DibujoVivo): ContornoPendiente => {
  const { hondoMm: _h, atravesar: _a, ...c } = d;
  return c;
};

export class Dibujar {
  private abiertaPedida = false;
  private herr: HerramientaDibujo = 'circulo';
  private iman: ImanMm = 25;
  private dest: 'esta' | 'nueva' = 'esta';
  private ajustes: AjustesDibujo = { ...AJUSTES_INICIALES };
  private uid: Uid | null = null;
  private cara: CaraDePieza | null = null;
  private elegidoId: string | null = null;
  private gesto: GestoTrazo | GestoAsa | GestoToque | null = null;
  private error: ErrorDibujo | null = null;
  /** El trazo a mano que no cerró o se cruzó: se puede unir, dejar como línea o borrar. */
  private trazoMalo: { cara: CaraDePieza; puntos: PuntoCara[]; cruce: PuntoCara | null } | null = null;
  /** Dónde se tocó una cara que no sirve (marco de la pieza, mm). */
  private lugarMalo: Vec3 | null = null;
  private nota: NotaDibujo | null = null;
  private avisoMalla: string | null = null;
  private readonly avisados = new Set<Uid>();
  /** El trazo crudo de lo hecho a mano, para poder cambiar su alisado. */
  private readonly crudos = new Map<string, PuntoCara[]>();
  private readonly pend = new ContornosPendientes();
  private previa: PreviaDibujo | null = null;
  private previaSucia = false;
  /** El último movimiento del dedo, aunque la medida no haya cambiado, y el último que la cambió. */
  private ultimoMovMs = 0;
  private ultimoCambioMs = 0;
  private costoMs = 0;
  /** Lo que ya costó en el hilo de la pantalla la malla que viene: pedirla y recibirla. */
  private porSumarMs = 0;
  /** Cuánto lleva el dedo en la posición de la malla que se va a poner, si salió del worker. */
  private alcanceDesdeMs: number | null = null;
  /** La malla que se va a poner sale del molde: su cuadro se mide aparte de los que ponen una rehecha. */
  private soloMolde = false;
  /** El último dibujo de la vista previa se salía de su cara. */
  private tallaConCsg = false;
  private referencia: { masaKg: number; volumenM3: number } | null = null;
  private aplicando = false;
  /** Lo que había a la vista antes de un cambio de la pieza, solo hasta que termine de correr el código de ahora (H3). */
  private guardado: { clave: string; dejar: () => void } | null = null;
  private anterior: Readonly<GrafoVehiculo>;
  private readonly oyentes: (() => void)[] = [];
  /** Avisos con su botón Deshacer: los pone la pantalla. */
  alBorrar: ((nombre: string) => void) | null = null;
  alFundir: ((texto: string) => void) | null = null;
  /** Pide el foco para un asa (tras poner o elegir un dibujo), o para el campo del hondo. */
  alEnfocar: ((donde: 'asa' | 'hondo') => void) | null = null;
  /** Rehace la vista previa fuera del cuadro. Sin él, al jalar se ve el contorno y la malla sale al soltar. */
  calculo: CalculoPrevia<MarcaPrevia> | null = null;
  /** Lo que tardó la última malla de la vista previa y el último rehacer al soltar, en ms (para medirlo). */
  ultimaPreviaMs: number | null = null;
  ultimoRehacerMs: number | null = null;
  /** Las medidas y relaciones de los dibujos de la cara (F23, `DibujoConMedidas.md`). */
  readonly medidas = new MedidasDibujo({
    dibujo: () => {
      const p = this.abierta ? this.piezaElegida() : null;
      return p && this.dibujoDeCara(p);
    },
    guardar: (rasgos, nombre) => {
      const p = this.piezaElegida();
      if (!p) return 'Esa pieza ya no está.';
      const ok = this.guardarTodos(p, rasgos, nombre);
      const falla = ok ? null : (this.error?.texto ?? 'No se aplicó.');
      this.error = null;
      this.h.sincronizarPanel();
      return falla;
    },
    enPantalla: (uv) => {
      const p = this.piezaElegida();
      const plano = p && this.planoDibujado(p);
      if (!p || !plano || (this.cara && this.deLado(p, this.cara) >= 90)) return null;
      return this.enPantalla(p, puntoDeCara(plano, uv, 0));
    },
    jalando: () => this.gesto?.tipo === 'asa',
    avisar: () => this.avisar(),
  });

  constructor(private readonly h: AnfitrionDibujar) {
    this.anterior = h.modelo.vista;
    h.modelo.alCambiar(() => this.alCambiarModelo());
  }

  escuchar(f: () => void): void {
    this.oyentes.push(f);
  }
  private avisar(): void {
    for (const f of this.oyentes) f();
  }

  // — Qué está abierto —

  /** ¿Está abierta la pestaña «Dibujar»? */
  get abierta(): boolean {
    return this.abiertaPedida && this.h.sel.herramienta === 'modelar' && this.piezaElegida() !== null;
  }
  get enGesto(): boolean {
    return this.gesto !== null && this.gesto.tipo !== 'toque';
  }
  get herramienta(): HerramientaDibujo {
    return this.herr;
  }

  private piezaElegida(): PiezaColocada | null {
    const s = this.h.sel.seleccion;
    const uid = s.tipo === 'pieza' || s.tipo === 'punto' ? s.pieza : null;
    return uid ? (((this.h.modelo.vista as GrafoVehiculo).piezas.find((p) => p.uid === uid) as PiezaColocada | undefined) ?? null) : null;
  }
  private defDe(p: PiezaColocada): DefinicionPieza | undefined {
    return this.h.def(p.tipo);
  }
  /** ¿Hay una pieza elegida? La tecla E lo pregunta: en una que no se moldea, `abrir` dice por qué (DC6). */
  get hayPieza(): boolean {
    return this.piezaElegida() !== null;
  }
  /** ¿Se puede dibujar en lo elegido? */
  get puedeAbrir(): boolean {
    const p = this.piezaElegida();
    return !!p && esMoldeable(p, this.defDe(p));
  }

  /** Abre «Dibujar» sobre la pieza elegida; con `id`, con ese dibujo elegido; con `destino`, para una pieza nueva. */
  abrir(o: { id?: string; destino?: 'esta' | 'nueva' } = {}): ResultadoAccion {
    const p = this.piezaElegida();
    if (!p) return { ok: false, motivo: 'Elige una pieza para dibujar en ella.' };
    if (!esMoldeable(p, this.defDe(p))) return { ok: false, motivo: this.noSeMoldea(p).texto };
    // La clave de la cara tocada en Malla: se dibuja en ella.
    const sub = this.h.sel.subelemento;
    const deMalla = sub?.clase === 'cara' && sub.ids.length === 1 && p.malla ? caraTocada(p.malla, sub.ids[0] as IdCara) : null;
    if (this.h.sel.herramienta !== 'modelar') {
      const r = this.h.abrirModelar();
      if (!r.ok) return r;
    }
    this.abiertaPedida = true;
    this.calculo?.preparar();
    if (o.destino) this.dest = o.destino;
    this.entrarEn(p);
    if (deMalla?.ok) this.cara = deMalla.cara;
    if (o.id) this.elegir(o.id);
    this.h.sel.dibujando = true;
    this.h.sincronizarPanel();
    this.avisar();
    return { ok: true };
  }

  /** Deja la pestaña (otra de Modelar, o la herramienta entera): los contornos se quedan en su cara. */
  cerrar(): void {
    if (!this.abiertaPedida) return;
    this.cancelarGesto();
    this.abiertaPedida = false;
    this.h.sel.dibujando = false;
    this.elegidoId = null;
    this.medidas.soltar();
    this.limpiarMensajes();
    this.avisoMalla = null;
    this.dest = 'esta';
    this.avisar();
  }

  /** Listo, ✕ o Esc: cierra la hoja de Modelar y deja elegida la pieza. */
  terminar(): void {
    this.cerrar();
    this.h.sel.cerrarHerramienta();
    this.h.sincronizarPanel();
  }

  private entrarEn(p: PiezaColocada): void {
    if (this.uid !== p.uid) (this.elegidoId = null), this.medidas.soltar();
    this.uid = p.uid;
    this.limpiarMensajes();
    this.referencia = null;
    const f = esMoldeable(p, this.defDe(p)) ? null : this.noSeMoldea(p);
    this.error = f;
    this.cara = f ? null : (this.carasParaElegir()[0] ?? null);
  }

  private noSeMoldea(p: PiezaColocada): ErrorDibujo {
    return errorDe({ motivo: '', rechazo: { codigo: 'no-moldeable' } }, p.nombre ?? this.defDe(p)?.nombre);
  }

  private limpiarMensajes(): void {
    this.error = null;
    this.trazoMalo = null;
    this.lugarMalo = null;
    this.nota = null;
  }

  /** La llama `sincronizarPanel` del taller. true si la hoja «Dibujar» es la que se ve. */
  sincronizar(): boolean {
    if (this.abiertaPedida && this.h.sel.herramienta !== 'modelar') this.cerrar();
    const p = this.piezaElegida();
    if (this.abierta && p && p.uid !== this.uid) (this.cancelarGesto(), this.entrarEn(p));
    this.avisar();
    return this.abierta;
  }

  alCargarPlano(): void {
    this.cancelarGesto();
    this.pend.vaciar();
    this.crudos.clear();
    this.avisados.clear();
    this.elegidoId = null;
    this.cara = null;
    this.uid = null;
    this.anterior = this.h.modelo.vista;
    this.avisar();
  }

  private alCambiarModelo(): void {
    const antes = this.anterior as GrafoVehiculo;
    const ahora = this.h.modelo.vista as GrafoVehiculo;
    this.anterior = ahora;
    if (this.aplicando) return;
    // D-143: esculpir encima funde los dibujos. Deshacer un dibujo también cambia la malla, pero deja un paso por rehacer.
    if (!this.h.modelo.historial.siguienteRehacer) {
      const f = dibujosFundidos(antes, ahora);
      for (const u of f.piezas) this.pend.quitar(u);
      if (f.cuantos) this.alFundir?.(textoFundidos(f.cuantos));
    }
    if (this.soloCambioElChoque(antes)) return void this.avisar();
    if (this.gesto?.tipo === 'asa') this.cancelarGesto();
    this.previa = null;
    if (!this.abierta) return void this.avisar();
    this.limpiarMensajes();
    const p = this.piezaElegida();
    if (p && this.elegidoId && !this.vivo(p, this.elegidoId)) this.elegidoId = null;
    if (p && this.cara && !this.elegidoId) this.refrescarCara(p);
    this.avisar();
  }

  /**
   * El choque se calcula después de aplicar y entra en el mismo paso: el taller deshace y vuelve a aplicar, seguido (`completarMallaAhora`). Para quien dibuja no
   * cambió nada: los avisos con su botón, el dibujo elegido y lo que se esté jalando siguen. true si este cambio es el segundo de esos dos.
   */
  private soloCambioElChoque(antes: GrafoVehiculo): boolean {
    const p = this.piezaElegida();
    if (!this.abierta || !p) return false;
    const clave = (g: GrafoVehiculo) => {
      const q = g.piezas.find((x) => x.uid === p.uid);
      return JSON.stringify(q ? [q.posicion, q.rotacion, q.parametros, q.rasgos?.huella, q.rasgos?.lista, q.pasos?.huella, q.pasos?.lista] : null);
    };
    if (this.guardado) {
      if (this.guardado.clave !== clave(this.h.modelo.vista as GrafoVehiculo)) return false;
      this.guardado.dejar();
      this.guardado = null;
      // Si se está jalando, la escena se rehízo: la vista previa va en la malla nueva.
      this.previaSucia = this.gesto?.tipo === 'asa' && !igual(this.gesto.ahora, this.gesto.antes);
      return true;
    }
    const { error, trazoMalo, lugarMalo, nota, avisoMalla, elegidoId, cara, gesto, referencia } = this;
    this.guardado = { clave: clave(antes), dejar: () => Object.assign(this, { error, trazoMalo, lugarMalo, nota, avisoMalla, elegidoId, cara, gesto, referencia }) };
    queueMicrotask(() => (this.guardado = null));
    return false;
  }

  /** Tras un cambio de la pieza, la misma cara con su borde nuevo (o la de frente, si ya no está). */
  private refrescarCara(p: PiezaColocada): void {
    const m = this.mallaDe(p);
    const c = this.cara && m ? caraDePlano(m, this.cara.plano, [0, 0]) : null;
    this.cara = c ?? this.carasParaElegir()[0] ?? null;
  }

  // — La pieza, su malla y sus dibujos —

  private mallaDe(p: PiezaColocada): MallaPieza | null {
    if (p.malla) return p.malla;
    const f = formaDePartida(p, this.defDe(p));
    return f.ok ? f.base : null;
  }
  private rayo(p: PiezaColocada, x: number, y: number): Rayo {
    return rayoEnPieza(p, this.h.escena.rayoPantalla(x, y));
  }
  private enPantalla(p: PiezaColocada, pMm: Vec3): { x: number; y: number } {
    return this.h.escena.aPantalla(enVehiculoM(p, pMm));
  }
  private carasParaElegir(): CaraDePieza[] {
    const p = this.piezaElegida();
    const m = p && this.mallaDe(p);
    if (!p || !m) return [];
    const c = this.enPantalla(p, [0, 0, 0]);
    return carasDeFrente(m, this.rayo(p, c.x, c.y));
  }

  private vivo(p: PiezaColocada, id: string): DibujoVivo | null {
    const r = dibujosALaVista(p).find((x) => x.id === id);
    if (r) return r;
    const c = this.pend.de(p).find((x) => x.id === id);
    return c ? { ...c, hondoMm: 0 } : null;
  }
  /** El dibujo elegido, como está guardado (sin lo que se esté jalando). */
  private elegido(): { p: PiezaColocada; d: DibujoVivo } | null {
    const p = this.abierta ? this.piezaElegida() : null;
    const d = p && this.elegidoId ? this.vivo(p, this.elegidoId) : null;
    return p && d ? { p, d } : null;
  }
  private nombreDe(p: PiezaColocada, id: string): string {
    return nombreDeRasgo(listaParaNombrar(dibujosALaVista(p), this.pend.de(p)), id);
  }
  /** La malla de la pieza sin ese dibujo: contra ella se mide hasta dónde llega. */
  private mallaSin(p: PiezaColocada, id: string): MallaPieza | null {
    const lista = dibujosALaVista(p);
    if (!lista.some((r) => r.id === id)) return this.mallaDe(p);
    // Con pasos, contra la forma que había al llegar a él: los de después no cuentan.
    if (p.pasos) return mallaHasta(p, this.defDe(p), id, true);
    const otros = borrarRasgo(lista, id);
    // Mover o cambiar este dibujo no la cambia: se guarda para no rehacerla al empezar cada gesto.
    const { malla: _m, rasgos, posicion: _p, rotacion: _r, ...forma } = p;
    const clave = JSON.stringify([forma, rasgos?.base && huellaDeMalla(rasgos.base), otros]);
    if (this.memoSin?.clave !== clave) {
      const r = piezaConDibujos(p, this.defDe(p), otros);
      this.memoSin = { clave, malla: r.ok ? this.mallaDe(r.pieza) : null };
    }
    return this.memoSin.malla;
  }
  /** La cara de la malla donde se tocó por última vez. */
  private ultimaCara: { puntoMm: Vec3; id: IdCara } | null = null;
  private memoSin: { clave: string; malla: MallaPieza | null } | null = null;

  private elegir(id: string | null, conMedidas = false): void {
    const p = this.piezaElegida();
    if (!conMedidas) this.medidas.soltar();
    this.limpiarMensajes();
    this.referencia = null;
    this.elegidoId = p && id && this.vivo(p, id) ? id : null;
    const e = this.elegido();
    if (e) {
      const m = this.mallaSin(e.p, e.d.id);
      const c = m && caraDePlano(m, e.d.plano, e.d.centroMm);
      if (c) this.cara = c;
      this.revisarBorde(e.d);
      this.alEnfocar?.('asa');
    }
  }

  private revisarBorde(d: DibujoVivo): void {
    if (this.cara && seSaleDeCara(contornoEnPlano(this.cara, d.plano), contornosDeRasgo(d))) this.nota = { motivo: 'borde', texto: AVISO_BORDE };
    else if (this.nota?.motivo === 'borde') this.nota = null;
  }

  // — Puntero —

  /**
   * Un evento del puntero sobre el lienzo. `si`: lo usó «Dibujar». `toque`: fue un toque corto que usó (quien llama suelta la cámara y el taller). `devolver`: llegó
   * un segundo dedo y el primero pasa a la cámara. `no`: es de la cámara o de la selección.
   */
  puntero(tipo: 'bajar' | 'mover' | 'subir' | 'cancelar', e: { x: number; y: number; id: number; principal: boolean; dedo: boolean }): 'no' | 'si' | 'toque' | 'devolver' {
    const g = this.gesto;
    if (g?.tipo === 'asa') return 'no';
    if (tipo === 'cancelar') {
      if (g?.tipo !== 'trazo' || g.puntero !== e.id) return 'no';
      this.cancelarGesto();
      this.avisar();
      return 'si';
    }
    if (tipo === 'bajar') {
      if (g?.tipo === 'trazo') {
        // Dos dedos mueven la vista: lo empezado se descarta.
        this.cancelarGesto();
        this.avisar();
        return 'devolver';
      }
      if (!e.principal) return ((this.gesto = null), 'no');
      const imp = this.h.escena.raycastPiezas(e.x, e.y);
      const p = this.piezaElegida();
      if (this.abierta && p && imp?.pieza === p.uid && this.error?.motivo !== 'funciona') {
        const t = this.empezarTrazo(p, e.x, e.y, e.id, e.dedo);
        if (t) return ((this.gesto = t), 'si');
      }
      this.gesto = { tipo: 'toque', x: e.x, y: e.y, t: ahoraMs() };
      return 'no';
    }
    if (g?.tipo === 'toque') {
      if (tipo === 'mover') return 'no';
      this.gesto = null;
      if (Math.hypot(e.x - g.x, e.y - g.y) > TOQUE_PX || ahoraMs() - g.t > TOQUE_MS) return 'no';
      return this.toqueSuelto(e.x, e.y, e.dedo) ? 'toque' : 'no';
    }
    if (g?.tipo !== 'trazo' || g.puntero !== e.id) return 'no';
    if (tipo === 'mover') {
      this.moverTrazo(g, e.x, e.y);
      return 'si';
    }
    this.gesto = null;
    if (g.movido) this.soltarTrazo(g);
    else this.tocarCara(g);
    this.h.sincronizarPanel();
    return 'si';
  }

  private empezarTrazo(p: PiezaColocada, x: number, y: number, puntero: number, dedo: boolean): GestoTrazo | null {
    const m = this.mallaDe(p);
    const r = this.rayo(p, x, y);
    const t = m && caraBajoRayo(m, r);
    if (!m || !t) return null;
    this.ultimaCara = t;
    const c = caraTocada(m, t.id);
    const base = { tipo: 'trazo' as const, puntero, x, y, puntoMm: t.puntoMm, px: [x, y] as [number, number], movido: false, dedo };
    if (!c.ok) return { ...base, cara: this.cara ?? ({ plano: { origenMm: [0, 0, 0], normal: [0, 1, 0], ejeU: [1, 0, 0] }, contornoMm: [], areaMm2: 0, caras: [] } as CaraDePieza), desde: [0, 0], hasta: [0, 0], puntos: [], falla: c };
    const uv = uvDeRayo(c.cara.plano, r) ?? puntoEnCara(c.cara.plano, t.puntoMm).uv;
    return { ...base, cara: c.cara, desde: uv, hasta: uv, puntos: [uv], falla: null };
  }

  private moverTrazo(g: GestoTrazo, x: number, y: number): void {
    if (!g.movido && Math.hypot(x - g.x, y - g.y) < MOVIMIENTO_PX) return;
    if (!g.movido) {
      g.movido = true;
      this.elegidoId = null;
      this.medidas.soltar();
      this.limpiarMensajes();
      this.referencia = null;
      this.avisoMalla = null;
      if (!g.falla) this.cara = g.cara;
    }
    const p = this.piezaElegida();
    if (!p || g.falla) return;
    const uv = uvDeRayo(g.cara.plano, this.rayo(p, x, y));
    if (!uv) return;
    g.hasta = uv;
    // Un punto cada 2 px: moviendo despacio, los pasos chicos se juntan.
    if (Math.hypot(x - g.px[0], y - g.px[1]) >= 2) (g.puntos.push(uv), (g.px = [x, y]));
    this.avisar();
  }

  private fallaDeCara(g: GestoTrazo): void {
    this.elegidoId = null;
    this.limpiarMensajes();
    const p = this.piezaElegida();
    this.error = errorDe(g.falla!, p?.nombre ?? (p ? this.defDe(p)?.nombre : undefined));
    this.lugarMalo = g.puntoMm;
  }

  /** Un toque corto en la pieza: elige el dibujo que hay ahí; con un sello, lo pone; si no, elige esa cara. */
  private tocarCara(g: GestoTrazo): void {
    const p = this.piezaElegida();
    if (!p) return;
    const id = this.dibujoEn(p, g.puntoMm);
    const sello = this.herr === 'rejilla' || this.herr === 'tornillo' || this.herr === 'letra';
    // Un lado de la forma tocada, o uno cualquiera si no se tocó ninguna; con un sello, tocar la cara lo pone.
    const lado = id || !sello ? this.medidas.ladoCerca(g.x, g.y, g.dedo ? LADO_DEDO_PX : LADO_RATON_PX) : null;
    if (lado && (id ? lado.rasgo === id : true)) return this.tocarLado(lado);
    if (id) {
      this.elegir(id, true);
      return this.medidas.tocar({ rasgo: id, parte: 'centro' });
    }
    if (g.falla) return this.fallaDeCara(g);
    this.elegir(null);
    this.cara = g.cara;
    if (sello) this.poner(p, g.cara, dibujoDeArrastre(this.herr, g.desde, g.desde, this.opcionesDe(g.cara)));
  }

  private tocarLado(lado: ParteDibujo): void {
    if (lado.rasgo !== undefined) this.elegir(lado.rasgo, true);
    else this.limpiarMensajes();
    this.medidas.tocar(lado);
  }
  /** Tocar el asa de un dibujo sin jalarla es tocar el dibujo: las asas lo tapan. */
  tocarAsa(asa: IdAsaRasgo): void {
    const e = this.elegido();
    if (e && asa !== 'hondo' && asa !== 'giro') this.medidas.tocar({ rasgo: e.d.id, parte: 'centro' });
  }

  /** El dibujo (con hondo o solo contorno) que hay en ese punto de la pieza, o null. */
  private dibujoEn(p: PiezaColocada, puntoMm: Vec3): string | null {
    for (const c of [...this.pend.de(p)].reverse()) {
      const { uv, alturaMm } = puntoEnCara(c.plano, puntoMm);
      if (Math.abs(alturaMm) <= 1.5 && dentroDeVueltas([contornosDeRasgo(c)[0]!], uv, 6)) return c.id;
    }
    const suyo = rasgoEnPunto(dibujosALaVista(p), puntoMm);
    return suyo ?? this.dibujoRepetidoEn(p, puntoMm);
  }

  /** Tocar una copia de «Repetir» elige el dibujo que repite: cambiarlo las cambia todas (F23). */
  private dibujoRepetidoEn(p: PiezaColocada, puntoMm: Vec3): string | null {
    const lista = p.pasos ? listaDe(p) : [];
    if (!p.malla || !lista.some((x) => x.tipo === 'repetir' && !x.apagado)) return null;
    const cara = this.ultimaCara?.puntoMm === puntoMm ? this.ultimaCara.id : null;
    const paso = lista.find((x) => cara !== null && x.id === carasDePasos(p, this.defDe(p)).get(cara));
    const que = paso?.tipo === 'repetir' ? paso.que : undefined;
    return que !== undefined && dibujosALaVista(p).some((r) => r.id === que) ? que : null;
  }

  /** Con «Dibujar» cerrado se tocó un dibujo hecho: false, todavía no se abre (F23: el primer toque elige su paso y el segundo lo abre). */
  alTocarHecho?: (id: string) => boolean;

  /** Un toque que no empezó en la pieza de ahora: fuera suelta el dibujo; con «Dibujar» cerrado, tocar un dibujo lo abre. true si lo usó. */
  private toqueSuelto(x: number, y: number, dedo = false): boolean {
    const imp = this.h.escena.raycastPiezas(x, y);
    if (this.abierta) {
      const lado = this.medidas.ladoCerca(x, y, dedo ? LADO_DEDO_PX : LADO_RATON_PX);
      if (lado) this.tocarLado(lado);
      else if (imp) return false;
      else this.elegir(null);
      this.h.sincronizarPanel();
      return true;
    }
    if (!imp || !this.h.manosLibres || this.h.escena.asaBajo(x, y)) return false;
    const p = (this.h.modelo.vista as GrafoVehiculo).piezas.find((q) => q.uid === imp.pieza) as PiezaColocada | undefined;
    const m = p && this.mallaDe(p);
    const t = m && (dibujosALaVista(p!).length || this.pend.de(p!).length) ? caraBajoRayo(m, this.rayo(p!, x, y)) : null;
    if (t) this.ultimaCara = t;
    const id = t && this.dibujoEn(p!, t.puntoMm);
    if (!id) return false;
    // En una pieza sin elegir, el primer toque la elige, como siempre; solo un contorno sin hondo se retoma de una vez.
    const yaElegida = this.piezaElegida()?.uid === p!.uid;
    if (!yaElegida && dibujosALaVista(p!).some((r) => r.id === id)) return false;
    if (this.alTocarHecho && dibujosALaVista(p!).some((r) => r.id === id) && !this.alTocarHecho(id)) return false;
    if (!yaElegida) this.h.sel.elegir({ tipo: 'pieza', pieza: p!.uid });
    return this.abrir({ id }).ok;
  }

  private opcionesDe(cara: CaraDePieza) {
    return { imanMm: this.iman, ladoCaraMm: ladoDeCara(cara), ajustes: this.ajustes };
  }

  /** Lo que se está dibujando ahora, sin soltar. */
  private trazando(): DibujoVivo | null {
    const g = this.gesto;
    if (g?.tipo !== 'trazo' || !g.movido || g.falla) return null;
    const base = { id: 'nuevo', plano: g.cara.plano, hondoMm: 0 };
    if (this.herr === 'mano' || this.herr === 'linea') {
      if (g.puntos.length < 2) return null;
      return { ...base, centroMm: [0, 0], giroGrados: 0, forma: { tipo: 'trazo', puntosMm: g.puntos, anchoMm: this.herr === 'linea' ? this.ajustes.anchoLineaMm : 1 } };
    }
    const t = dibujoDeArrastre(this.herr, g.desde, g.hasta, this.opcionesDe(g.cara));
    return t && { ...base, ...t };
  }

  private soltarTrazo(g: GestoTrazo): void {
    const p = this.piezaElegida();
    if (!p) return;
    if (g.falla) return this.fallaDeCara(g);
    if (g.puntos.at(-1) !== g.hasta) g.puntos.push(g.hasta);
    if (this.herr === 'mano') return this.soltarMano(p, g.cara, g.puntos, false);
    if (this.herr === 'linea') return this.ponerLinea(p, g.cara, g.puntos);
    const t = dibujoDeArrastre(this.herr, g.desde, g.hasta, this.opcionesDe(g.cara));
    if (t) this.poner(p, g.cara, t);
    else this.h.aviso('Muy chico: arrastra un poco más.');
  }

  private soltarMano(p: PiezaColocada, cara: CaraDePieza, puntos: PuntoCara[], unirPuntas: boolean): void {
    const pxPorMm = this.pxPorMm(p, cara.plano, puntos[0]!);
    const r = contornoDeTrazo(puntos, { cierreMm: CIERRE_CONTORNO_PX / Math.max(1e-6, pxPorMm), alisado: this.ajustes.alisado, unirPuntas });
    if (!r.ok) {
      if (!r.rechazo) return this.h.aviso('Muy chico: arrastra un poco más.');
      this.trazoMalo = { cara, puntos, cruce: r.rechazo.codigo === 'se-cruza' ? r.rechazo.en : null };
      this.error = errorDe(r);
      return;
    }
    const id = this.poner(p, cara, { centroMm: r.centroMm, giroGrados: 0, forma: { tipo: 'contorno', puntosMm: r.puntosMm } });
    if (id) this.crudos.set(`${p.uid}/${id}`, puntos);
  }

  private ponerLinea(p: PiezaColocada, cara: CaraDePieza, puntos: PuntoCara[]): void {
    const r = lineaDeTrazo(puntos, { alisado: this.ajustes.alisado });
    if (!r.ok) return this.h.aviso('Muy corta: arrastra un poco más.');
    const id = this.poner(p, cara, { centroMm: r.centroMm, giroGrados: 0, forma: { tipo: 'trazo', puntosMm: r.puntosMm, anchoMm: this.ajustes.anchoLineaMm } });
    if (id) this.crudos.set(`${p.uid}/${id}`, puntos);
  }

  /** Deja el contorno en la cara, elegido y con su asa lista. Todavía no cambia la pieza. */
  private poner(p: PiezaColocada, cara: CaraDePieza, t: Trazado | null): string | null {
    if (!t) return null;
    if (dibujosALaVista(p).length + this.pend.de(p).length >= MAX_RASGOS_POR_PIEZA) {
      this.h.aviso(`Una pieza lleva hasta ${MAX_RASGOS_POR_PIEZA} dibujos. Borra uno para hacer otro.`);
      return null;
    }
    const id = this.pend.idNuevo(p);
    this.pend.poner(p.uid, { id, plano: cara.plano, ...t }, this.h.modelo.historial.indice);
    this.elegir(id);
    return id;
  }

  /** Un cálculo a medias sigue en el worker, pero su marca ya no es la de ningún gesto: al llegar se tira. */
  private cancelarGesto(): void {
    this.gesto = null;
    this.previa = null;
    this.previaSucia = false;
  }

  /** La pestaña perdió el foco o el dedo salió: lo que se dibujaba o se jalaba se descarta. */
  soltarPunteros(): void {
    if (!this.gesto) return;
    this.cancelarGesto();
    this.avisar();
  }

  // — Asas —

  private pxPorMm(p: PiezaColocada, plano: PlanoCara, en: PuntoCara): number {
    const a = this.enPantalla(p, puntoDeCara(plano, en, 0));
    const largo = (q: PuntoCara) => {
      const b = this.enPantalla(p, puntoDeCara(plano, [en[0] + q[0], en[1] + q[1]], 0));
      return Math.hypot(b.x - a.x, b.y - a.y) / 100;
    };
    return Math.max(largo([100, 0]), largo([0, 100]));
  }

  empezarAsa(asa: IdAsaRasgo, x: number, y: number): boolean {
    const e = this.elegido();
    if (!e || this.gesto?.tipo === 'trazo') return false;
    const base = this.enPantalla(e.p, puntoDeCara(e.d.plano, e.d.centroMm, -e.d.hondoMm));
    const corre: [number, number] = asa === 'hondo' ? [base.x - x, base.y - y] : [0, 0];
    const r = this.rayo(e.p, x + corre[0], y + corre[1]);
    const sin = asa === 'hondo' ? this.mallaSin(e.p, e.d.id) : null;
    const grupo = asa === 'hondo' ? null : this.dibujoDeCara(e.p);
    this.limpiarMensajes();
    this.medidas.soltar();
    this.referencia = this.cifrasDe(e.p);
    this.calculo?.preparar();
    this.porSumarMs = 0;
    this.gesto = {
      tipo: 'asa',
      asa,
      antes: e.d,
      ahora: e.d,
      uv0: uvDeRayo(e.d.plano, r),
      alt0: alturaDeRayo(e.d.plano, e.d.centroMm, r),
      x,
      y,
      limite: sin && hondoMaximo(sin, sinHondo(e.d)),
      pxPorMm: this.pxPorMm(e.p, e.d.plano, e.d.centroMm),
      corre,
      pared: null,
      sin,
      // Un dibujo que ya tiene hondo trae su molde: la malla de la pieza.
      molde: sin && e.p.malla && !e.p.pasos && e.d.hondoMm !== 0 ? moldeDeHondo(e.p.malla, sin, dibujosALaVista(e.p), e.d.id) : null,
      dibujada: null,
      base: this.baseDe(e.p),
      version: 0,
      vista: 0,
      porRepasar: false,
      grupo: grupo?.rasgos.some((r) => r.cotas?.length) ? grupo : null,
    };
    this.avisar();
    return true;
  }

  /** La forma de partida sin sus convexos: la vista previa no los usa y así viaja menos al worker. */
  private baseDe(p: PiezaColocada): MallaPieza | null {
    const suyos = p.pasos && pasosDePieza(p);
    const { pasos: _p, ...sola } = p;
    const f = formaDePartida(suyos ? { ...sola, rasgos: { ...(suyos.base ? { base: suyos.base } : {}), lista: [], huella: suyos.huella } } : p, this.defDe(p));
    if (!f.ok) return null;
    const { convexos: _c, choqueAproximado: _a, ...base } = f.base;
    return base;
  }

  moverAsa(x: number, y: number): void {
    const g = this.gesto;
    const e = this.elegido();
    if (g?.tipo !== 'asa' || !e) return;
    this.ultimoMovMs = ahoraMs();
    const r = this.rayo(e.p, x + g.corre[0], y + g.corre[1]);
    const a = g.antes;
    g.pared = null;
    let n: DibujoVivo = a;
    if (g.asa === 'hondo') {
      const alt = g.alt0 === null ? null : alturaDeRayo(a.plano, a.centroMm, r);
      // Hacia afuera es positivo; de frente, la normal es un punto y manda subir o bajar el dedo.
      const afuera = alt === null || g.alt0 === null ? (g.y - y) / Math.max(1e-6, g.pxPorMm) : alt - g.alt0;
      n = this.conHondoJalado(g, (a.atravesar ? (g.limite?.hundirMm ?? a.hondoMm) : a.hondoMm) - afuera);
    } else {
      const uv = uvDeRayo(a.plano, r);
      if (!uv || !g.uv0) return;
      const [du, dv] = [uv[0] - g.uv0[0], uv[1] - g.uv0[1]];
      if (g.asa === 'mover') n = { ...a, centroMm: puntoConIman([a.centroMm[0] + du, a.centroMm[1] + dv], this.iman) };
      else if (g.asa === 'giro') {
        const ang = (q: PuntoCara) => (Math.atan2(q[1] - a.centroMm[1], q[0] - a.centroMm[0]) * 180) / Math.PI;
        const libre = Math.round(a.giroGrados + ang(uv) - ang(g.uv0));
        const cerca = Math.round(libre / PASO_GIRO_GRADOS) * PASO_GIRO_GRADOS;
        n = { ...a, giroGrados: giroNormal(this.iman && Math.abs(libre - cerca) <= 4 ? cerca : libre) };
      } else {
        const ejes = ejesDelDibujo(a.giroGrados);
        const eje = g.asa === 'ancho' ? ejes.u : ejes.v;
        const m = medidasDeForma(a.forma);
        const de = g.asa === 'ancho' ? m.anchoMm : m.altoMm;
        const paso: ImanMm | 5 = this.iman && de < this.iman * 4 ? 5 : this.iman;
        const crudo = de + 2 * (du * eje[0] + dv * eje[1]);
        const mm = paso === 5 ? Math.max(5, Math.round(crudo / 5) * 5) : medidaConIman(crudo, paso);
        n = mm === Math.round(de) ? a : { ...a, forma: conTamano(a.forma, g.asa, mm) };
      }
    }
    if (g.grupo && !igual(n, a)) n = this.jalarGrupo(g, g.grupo, n, r);
    if (igual(n, g.ahora)) return void this.avisar();
    g.ahora = n;
    g.version++;
    this.previaSucia = true;
    this.ultimoCambioMs = this.ultimoMovMs;
    this.revisarBorde(n);
    this.avisar();
  }

  /** El dibujo jalado hasta donde dejan sus medidas; los demás van con él (F23). */
  private jalarGrupo(g: GestoAsa, grupo: DibujoDeCara, n: DibujoVivo, r: Rayo): DibujoVivo {
    const { asa, antes } = g;
    let rasgos: DibujoVivo[] | null;
    if (asa === 'mover') rasgos = jalarConCotas(grupo, n.id, 'mover', n.centroMm);
    else if ((asa === 'ancho' || asa === 'alto') && seJala(antes)) {
      const uv = uvDeRayo(antes.plano, r);
      // El borde va con el dedo, con el imán de siempre: lo que creció del lado del asa.
      const ejes = ejesDelDibujo(antes.giroGrados);
      const eje = asa === 'ancho' ? ejes.u : ejes.v;
      const k = asa === 'ancho' ? 'anchoMm' : 'altoMm';
      const [de, a] = [medidasDeForma(antes.forma)[k], medidasDeForma(n.forma)[k]];
      const lejos = antes.forma.tipo === 'circulo' ? a / 2 : de / 2 + (a - de) / 2;
      rasgos = uv && jalarConCotas(grupo, n.id, asa, [antes.centroMm[0] + eje[0] * lejos, antes.centroMm[1] + eje[1] * lejos]);
    } else {
      const c = cambiarConCotas(grupo, n, false);
      rasgos = c.ok ? c.rasgos : null;
    }
    if (rasgos) g.grupo = { ...grupo, rasgos };
    return g.grupo!.rasgos.find((x) => x.id === n.id)!;
  }

  private conHondoJalado(g: GestoAsa, crudo: number): DibujoVivo {
    const paso = this.iman ? 5 : 1;
    let hondo = Math.round(crudo / paso) * paso || 0;
    if (this.dest === 'nueva' && g.antes.hondoMm === 0) hondo = Math.min(0, hondo);
    const l = g.limite;
    if (l && hondo > 0) {
      // Con su pared mínima ya puesta, `hundirMm` deja 1 mm: se para antes, y pasar del todo es Atravesar.
      const tope = Math.max(1, l.hundirMm + 1 - PARED_AL_JALAR_MM);
      if (hondo > tope) (g.pared = avisoPared(l.hundirMm + 1 - tope)), (hondo = tope);
    } else if (l && -hondo > l.levantarMm) hondo = -Math.max(1, l.levantarMm);
    // Un dibujo hecho no se queda sin hondo al pasar por la cara: para quitarlo está Borrar.
    if (hondo === 0 && g.antes.hondoMm !== 0) hondo = Math.sign(g.antes.hondoMm) * paso;
    const { atravesar: _a, ...resto } = g.antes;
    return { ...resto, hondoMm: hondo };
  }

  soltarAsa(): void {
    const g = this.gesto;
    const e = this.elegido();
    if (g?.tipo !== 'asa') return;
    this.cancelarGesto();
    if (e && !igual(g.ahora, g.antes)) {
      this.cambiar(e.p, g.antes, g.ahora, g.asa === 'hondo' ? 'hondo' : g.asa === 'mover' ? 'mover' : g.asa === 'giro' ? 'giro' : 'tamano', g.grupo?.rasgos);
    }
    // También si ya estaba en el tope y se jaló otra vez.
    if (e && g.pared && !this.error) this.nota = { motivo: 'pared', texto: g.pared };
    this.h.sincronizarPanel();
  }

  cancelarAsa(): void {
    if (this.gesto?.tipo !== 'asa') return;
    this.cancelarGesto();
    this.limpiarMensajes();
    this.avisar();
  }

  /**
   * Una vez por cuadro del taller: la malla de lo que se jala. Al cambiar el hondo sale del molde (solo se corre el piso, H4); lo demás lo rehace el worker, y aquí
   * solo se pide y se recoge. Nunca se rehace dentro del cuadro. true si hay malla nueva.
   */
  cuadro(): boolean {
    const g = this.gesto;
    if (g?.tipo !== 'asa') return false;
    const t0 = ahoraMs();
    this.alcanceDesdeMs = null;
    this.soloMolde = true;
    const llego = this.calculo?.tomar() ?? null;
    // Sin nada que poner ni que pedir se sale antes de buscar el dibujo elegido, que recorre la malla entera para ver si su receta sigue vigente: con el dedo
    // quieto, o esperando la primera malla.
    const espera = this.calculo?.ocupado && !g.molde && g.ahora.hondoMm !== 0 && this.dest !== 'nueva';
    if (!llego && (espera || !(this.previaSucia || g.porRepasar))) {
      this.porSumarMs += ahoraMs() - t0;
      return false;
    }
    const e = this.elegido();
    let nueva = llego?.de.gesto === g && e !== null && this.ponerLlegada(g, e.p, llego);
    if (this.previaSucia && this.previaAlMomento(g, e?.p ?? null)) nueva = true;
    if (e) this.pedirPrevia(g, e.p);
    const ms = ahoraMs() - t0;
    if (!nueva) {
      this.porSumarMs += ms;
      return false;
    }
    this.costoMs = ms + this.porSumarMs;
    this.porSumarMs = 0;
    this.ultimaPreviaMs = this.costoMs;
    this.avisar();
    return true;
  }

  /** Lo que se sabe sin rehacer: sin hondo no hay malla que enseñar, y dentro del molde se corre el piso. true si cambió lo que se ve. */
  private previaAlMomento(g: GestoAsa, p: PiezaColocada | null): boolean {
    const hondoMm = g.ahora.hondoMm;
    if (!p || hondoMm === 0 || this.dest === 'nueva') this.previa = null;
    else {
      const jalada = g.molde && mallaDelMolde(g.molde, hondoMm);
      if (jalada && g.molde) this.previa = this.previaCon(p, jalada, volumenMallaMm3(jalada), g.molde.triangulos, g.molde, hondoMm, g.dibujada);
      // Sin quien la rehaga, una malla de otra medida se quedaría colgada: mejor solo el contorno.
      else if (this.previa && !this.calculo?.disponible) this.previa = null;
      else return false;
      g.porRepasar = jalada !== null && this.tallaConCsg;
    }
    this.previaSucia = false;
    g.vista = g.version;
    return true;
  }

  /** Pide la malla de ahora si hace falta y no hay otra en camino; si la hay, se pedirá la de ese momento cuando llegue. */
  private pedirPrevia(g: GestoAsa, p: PiezaColocada): void {
    const repaso = !this.previaSucia && g.porRepasar && ahoraMs() - this.ultimoMovMs >= REPASO_MS;
    if (!(this.previaSucia || repaso) || !g.base || !this.calculo?.disponible || this.calculo.ocupado) return;
    const marca: MarcaPrevia = { gesto: g, version: g.version, hondoMm: g.ahora.hondoMm, movMs: this.ultimoCambioMs, repaso };
    const lista = this.listaCon(p, g.ahora, g.grupo?.rasgos);
    if (!this.calculo.pedir({ base: g.base, sin: g.sin, lista, id: g.ahora.id, ...this.pasosPara(p, lista) }, marca)) return;
    this.previaSucia = false;
    g.porRepasar = false;
  }

  /** Con pasos (F23), la lista entera como quedaría: el worker rehace la pieza con todos. */
  private pasosPara(p: PiezaColocada, lista: readonly Rasgo[]): { pasos?: PasoPieza[] } {
    if (!p.pasos) return {};
    const l = pasosConDibujos(listaDe(p), lista);
    return l.ok ? { pasos: l.lista } : {};
  }

  /** Un resultado de este gesto. true si cambió lo que se ve. */
  private ponerLlegada(g: GestoAsa, p: PiezaColocada, { de, r, ms }: LlegadaPrevia<MarcaPrevia>): boolean {
    this.porSumarMs += ms;
    // Mientras se calculaba, el molde ya enseñó una medida más nueva.
    if (de.version < g.vista) return false;
    if (!r) {
      // El worker se cayó. Lo que salió del molde a esta medida sigue valiendo; lo demás se quita.
      if (de.repaso) return false;
      this.previa = null;
      return true;
    }
    g.vista = de.version;
    this.soloMolde = false;
    if (!de.repaso) this.alcanceDesdeMs = de.movMs;
    g.molde = r.ok ? r.molde : null;
    g.dibujada = r.ok ? r.dibujada : null;
    if (r.ok) this.tallaConCsg = r.seSale;
    this.previa = r.ok ? this.previaCon(p, r.malla, r.volumenMm3, r.triangulos, r.molde, de.hondoMm, r.dibujada) : null;
    return true;
  }

  private previaCon(p: PiezaColocada, malla: MallaPieza, volumenMm3: number, triangulos: number, molde: MoldeHondo | null, hondoMm: number, dibujada: MallaDibujada | null): PreviaDibujo {
    const { rasgos: _r, pasos: _p, ...resto } = p;
    return { pieza: { ...resto, malla }, volumenMm3, triangulos, molde, hondoMm, dibujada };
  }

  /** Lo que se ve al jalar, o null. Barato: se pregunta en cada cuadro. */
  get previaAhora(): PreviaDibujo | null {
    return this.previa;
  }
  /** La pantalla dice cuánto tardó en poner la malla: cuenta en el mismo presupuesto. */
  sumarCosto(ms: number): void {
    this.costoMs += ms;
    const desde = this.alcanceDesdeMs;
    this.ultimaPreviaMs = medir('bl:dibujar-previa', this.costoMs, { molde: this.soloMolde });
    if (desde !== null) medir('bl:dibujar-alcance', ahoraMs() - desde);
  }

  // — Cambiar —

  /** Los dibujos de la pieza con ese cambiado y, con medidas en la cara, los demás que se movieron con él. */
  private listaCon(p: PiezaColocada, d: DibujoVivo, grupo: readonly DibujoVivo[] = [d]): Rasgo[] {
    let lista = dibujosALaVista(p);
    const suya = lista.some((r) => r.id === d.id);
    for (const x of repartirCotas(grupo)) {
      const era = lista.find((r) => r.id === x.id);
      if (!era) continue;
      const c: CambioRasgo = { centroMm: x.centroMm, giroGrados: x.giroGrados, forma: x.forma, hondoMm: x.hondoMm, atravesar: x.atravesar === true };
      const otra = !igual([era.centroMm, era.giroGrados, era.forma, era.hondoMm, era.atravesar === true], [c.centroMm, c.giroGrados, c.forma, c.hondoMm, c.atravesar]);
      if (otra) lista = cambiarRasgo(lista, x.id, c);
      if (!igual(era.cotas, x.cotas)) lista = lista.map((r) => (r.id === x.id ? conCotas(r, x.cotas) : r));
    }
    const nuevo = suya || d.hondoMm === 0 ? undefined : repartirCotas(grupo).find((x) => x.id === d.id);
    return nuevo ? [...lista, conHondo(sinHondo(nuevo), d.hondoMm, d.atravesar)] : [...lista];
  }

  /** El plano donde se mide: el del dibujo elegido o el de la cara. */
  private planoDibujado(p: PiezaColocada): PlanoCara | null {
    if (this.gesto?.tipo === 'asa' && this.gesto.grupo) return this.gesto.grupo.plano;
    return (this.elegidoId ? this.vivo(p, this.elegidoId)?.plano : undefined) ?? this.cara?.plano ?? null;
  }
  /** Todo lo que está dibujado en la cara de ahora, con lo que se esté jalando, y la cara como estaba antes de ellos: es donde se miden (F23). */
  private dibujoDeCara(p: PiezaColocada): DibujoDeCara | null {
    const g = this.gesto?.tipo === 'asa' ? this.gesto : null;
    if (g?.grupo) return g.grupo;
    const hechos = dibujosALaVista(p);
    const plano = this.planoDibujado(p);
    if (!plano) return null;
    const sueltos = this.pend.de(p);
    if (!hechos.length && !sueltos.length) return null;
    const todos: DibujoVivo[] = [...hechos, ...sueltos.map((c) => ({ ...c, hondoMm: 0 }))].map((r) => (g && r.id === g.ahora.id ? g.ahora : r));
    const rasgos = juntarDibujos(todos.filter((r) => mismoDibujo(r, { plano })));
    const cara = this.caraSinDibujos(p, plano);
    return { plano, rasgos, todos: listaParaNombrar(hechos, sueltos), ...(cara ? { cara } : {}) };
  }

  /** Los dibujos de una pieza que llevan medidas, cara por cara: la sección «Medidas» del panel, con «Dibujar» cerrado. */
  dibujosConMedidas(p: PiezaColocada): DibujoDeCara[] {
    const hechos = dibujosALaVista(p);
    const sueltos = this.pend.de(p);
    const todos: DibujoVivo[] = juntarDibujos([...hechos, ...sueltos.map((c) => ({ ...c, hondoMm: 0 }))]);
    const nombres = listaParaNombrar(hechos, sueltos);
    const out: DibujoDeCara[] = [];
    for (const r of todos) {
      if (!r.cotas?.length || out.some((d) => mismoDibujo(r, d))) continue;
      const cara = this.caraSinDibujos(p, r.plano);
      out.push({ plano: r.plano, rasgos: todos.filter((x) => mismoDibujo(x, r)), todos: nombres, ...(cara ? { cara } : {}) });
    }
    return out;
  }
  /** Desde el panel: quita una medida de la pieza elegida, o abre su dibujo con ella elegida. */
  medidaDesdePanel(acto: 'elegir' | 'quitar', id: string): void {
    const p = this.piezaElegida();
    const d = p && this.dibujosConMedidas(p).find((x) => x.rasgos.some((r) => r.cotas?.some((c) => c.id === id)));
    if (!p || !d) return;
    if (acto === 'elegir') {
      if (this.abrir({ id: d.rasgos.find((r) => r.cotas?.some((c) => c.id === id))!.id }).ok) this.medidas.elegirCota(id);
    } else this.guardarTodos(p, sinMedida(d, id), 'Quitar medida');
    this.h.sincronizarPanel();
  }

  private memoCara: { clave: string; cara: CaraDePieza | null } | null = null;
  /** La cara de ese plano antes de lo que se dibujó en ella. */
  private caraSinDibujos(p: PiezaColocada, plano: PlanoCara): CaraDePieza | null {
    const clave = JSON.stringify([p.uid, p.rasgos?.huella ?? p.pasos?.huella ?? p.parametros ?? null, p.malla?.caras.length ?? 0, plano]);
    if (this.memoCara?.clave !== clave) {
      const primero = dibujosALaVista(p).find((r) => mismoDibujo(r, { plano }));
      const m = !primero ? this.mallaDe(p) : p.pasos ? mallaHasta(p, this.defDe(p), primero.id, true) : this.baseDe(p);
      this.memoCara = { clave, cara: m && caraDePlano(m, plano, primero?.centroMm ?? [0, 0]) };
    }
    return this.memoCara!.cara;
  }

  /** Guarda los dibujos de la cara tras poner, cambiar o quitar una medida: un paso de Deshacer si alguno ya tiene su hondo; los contornos sueltos son de la sesión. */
  private guardarTodos(p: PiezaColocada, rasgos: readonly DibujoVivo[], nombre: string): boolean {
    const todos = repartirCotas(rasgos);
    const antes = dibujosALaVista(p);
    const lista = this.listaCon(p, { ...todos[0]!, hondoMm: 0 }, todos);
    if (!igual(lista, antes)) {
      const r = grafoConDibujos(this.h.modelo.grafo, this.h.def, p.uid, lista);
      if (!r.ok) return this.rechazar(r, p, r.rasgo ?? '');
      if (!this.aplicarGrafo(r.grafo, [p.uid, ...(p.gemela ? [p.gemela] : [])], nombre)) return false;
    }
    this.dejarSueltos(p, todos);
    return true;
  }
  /** Los contornos sin hondo que cambiaron con los demás. */
  private dejarSueltos(p: PiezaColocada, rasgos: readonly DibujoVivo[]): void {
    const eran = this.pend.de(p);
    for (const x of rasgos) {
      const era = x.hondoMm === 0 ? eran.find((c) => c.id === x.id) : undefined;
      if (era && !igual(era, sinHondo(x))) this.pend.poner(p.uid, sinHondo(x), this.h.modelo.historial.indice);
    }
  }

  /** Aplica un cambio del dibujo: sin hondo es solo el contorno; con hondo, un paso de deshacer. Si no se puede, el motivo y todo queda igual. `grupo`: los de su cara, ya acomodados al jalar. */
  private cambiar(p: PiezaColocada, antes: DibujoVivo, pedido: DibujoVivo, clase: ClaseCambio, grupo?: readonly DibujoVivo[]): boolean {
    this.limpiarMensajes();
    this.medidas.soltar();
    if (igual(antes, pedido)) return true;
    let todos: readonly DibujoVivo[] = grupo ?? [pedido];
    const cara = grupo ? null : this.dibujoDeCara(p);
    if (cara?.rasgos.some((r) => r.cotas?.length)) {
      const c = clase === 'hondo' || clase === 'atravesar' ? { ok: true as const, rasgos: cara.rasgos.map((r) => (r.id === pedido.id ? { ...pedido, ...(r.cotas ? { cotas: r.cotas } : {}) } : r)) } : cambiarConCotas(cara, pedido, clase === 'mover');
      if (!c.ok) return (this.medidas.avisarDe(c.aviso), false);
      todos = c.rasgos;
    }
    const despues = todos.find((r) => r.id === pedido.id) ?? pedido;
    if (despues.hondoMm === 0 && todos.every((r) => r.hondoMm === 0)) {
      for (const r of todos) this.pend.poner(p.uid, sinHondo(r), this.h.modelo.historial.indice);
      this.elegidoId = despues.id;
      this.revisarBorde(despues);
      return true;
    }
    if (antes.hondoMm === 0 && despues.hondoMm !== 0 && this.dest === 'nueva') return this.hacerPiezaNueva(p, despues);
    const t0 = ahoraMs();
    const lista = this.listaCon(p, despues, todos);
    const g = this.h.modelo.grafo;
    const r = grafoConDibujos(g, this.h.def, p.uid, lista);
    if (!r.ok) return this.rechazar(r, p, despues.id);
    const nombres = listaParaNombrar(lista, this.pend.de(p).filter((c) => !lista.some((x) => x.id === c.id)));
    const hecho = nombres.find((x) => x.id === despues.id)!;
    this.referencia = this.cifrasDe(p);
    const nombre = nombrePasoDibujo(clase, nombres, antes.hondoMm === 0 && despues.hondoMm !== 0 ? null : (antes as Rasgo), despues.hondoMm === 0 ? { ...hecho, ...despues } : hecho, medidasDeForma);
    if (!this.aplicarGrafo(r.grafo, [p.uid, ...(p.gemela ? [p.gemela] : [])], nombre)) return false;
    this.dejarSueltos(p, repartirCotas(todos));
    this.ultimoRehacerMs = medir('bl:dibujar-rehacer', ahoraMs() - t0);
    this.elegidoId = despues.id;
    if (r.pasoAMalla && !this.avisados.has(p.uid)) (this.avisados.add(p.uid), (this.avisoMalla = AVISO_A_MALLA));
    else this.avisoMalla = null;
    if (r.seSalen.includes(despues.id)) this.nota = { motivo: 'borde', texto: AVISO_BORDE };
    else this.revisarBorde(despues);
    return true;
  }

  private aplicarGrafo(g: GrafoVehiculo, piezas: Uid[], nombre: string): boolean {
    this.aplicando = true;
    let ok = false;
    try {
      ok = this.h.aplicar(g, piezas, nombre);
    } finally {
      this.aplicando = false;
      this.anterior = this.h.modelo.vista;
    }
    if (!ok) this.error = { motivo: 'otro', texto: `No se aplicó: ${this.h.modelo.ultimoRechazo ?? 'la pieza no cambió'}. Todo quedó como estaba.` };
    return ok;
  }

  /** `cambiado`: el dibujo que se tocó. Si el que no cabe es otro, el motivo lo nombra (H8). */
  private rechazar(f: FallaRasgos, p: PiezaColocada, cambiado: string): false {
    const otro = f.rasgo && f.rasgo !== cambiado ? this.nombreDe(p, f.rasgo) : undefined;
    this.error = errorDe(f, p.nombre ?? this.defDe(p)?.nombre, otro);
    return false;
  }

  private hacerPiezaNueva(p: PiezaColocada, d: DibujoVivo): boolean {
    const alto = Math.abs(d.hondoMm);
    const { cotas: _deLaCara, ...solo } = sinHondo(d);
    const r = piezaNuevaDeDibujo(this.h.modelo.grafo, this.h.def, p, solo, alto);
    if (!r.ok) {
      this.error = { motivo: 'otro', texto: `No se hizo la pieza nueva: ${r.motivo}. El contorno sigue en la cara.` };
      return false;
    }
    if (!this.aplicarGrafo(r.grafo, [r.uid], conMedida('Dibujar pieza nueva', alto, 'mm'))) return false;
    this.pend.quitar(p.uid, d.id);
    this.dest = 'esta';
    this.elegidoId = null;
    this.h.sel.elegir({ tipo: 'pieza', pieza: r.uid });
    this.h.aviso(`Pieza nueva de ${alto} mm, unida a la cara. Deshacer la quita.`);
    return true;
  }

  /** Aplica a lo elegido el cambio que da `f` y pone al día la pantalla. */
  private conElegido(clase: ClaseCambio, f: (d: DibujoVivo, p: PiezaColocada) => DibujoVivo | null): boolean {
    const e = this.elegido();
    const n = e && f(e.d, e.p);
    if (!e || !n) return false;
    const r = this.cambiar(e.p, e.d, n, clase);
    this.h.sincronizarPanel();
    return r;
  }

  // — Lo que piden la hoja y las teclas —

  elegirHerramienta(h: HerramientaDibujo): void {
    this.herr = h;
    this.elegir(null);
    if (this.piezaElegida() && !this.puedeAbrir) this.entrarEn(this.piezaElegida()!);
    this.avisar();
  }
  hundir(): void {
    this.conElegido('hondo', (d) => ({ ...d, hondoMm: Math.abs(d.hondoMm) || HONDO_INICIAL_MM }));
  }
  levantar(): void {
    this.conElegido('hondo', ({ atravesar: _a, ...d }) => ({ ...d, hondoMm: -(Math.abs(d.hondoMm) || HONDO_INICIAL_MM) }));
  }
  /** La medida escrita: conserva si hundía o levantaba; con signo menos, al revés. */
  ponerHondo(mm: number): boolean {
    const n = Math.round(mm);
    if (!Number.isFinite(n) || n === 0) return ((this.error = { motivo: 'otro', texto: 'El hondo es de 1 mm o más. Para quitar el dibujo, usa Borrar dibujo.' }), this.avisar(), false);
    let lado = 1;
    const ok = this.conElegido('hondo', ({ atravesar: _a, ...d }) => ({ ...d, hondoMm: (lado = d.hondoMm < 0 || (d.hondoMm === 0 && this.dest === 'nueva') ? -1 : 1) * n }));
    if (ok && n < 0 && !this.nota) (this.nota = { motivo: 'signo', texto: avisoSigno(lado * n) }), this.avisar();
    return ok;
  }
  atravesar(si: boolean): void {
    this.conElegido('atravesar', ({ atravesar: _a, ...d }) => ({ ...d, hondoMm: Math.abs(d.hondoMm) || HONDO_INICIAL_MM, ...(si ? { atravesar: true as const } : {}) }));
  }
  centrar(): void {
    const c = this.cara;
    this.conElegido('mover', (d) => (c ? { ...d, centroMm: centroDeContorno(contornoEnPlano(c, d.plano)) } : null));
  }
  ponerIman(mm: ImanMm): void {
    this.iman = mm;
    this.avisar();
  }
  ponerDestino(d: 'esta' | 'nueva'): void {
    this.dest = d;
    this.avisar();
  }

  /** Un campo de la hoja: la medida de la forma, su giro, el alisado o la letra. */
  campo(id: 'ancho' | 'alto' | 'esquina' | 'giro' | 'grueso' | 'barras' | 'letra' | 'alisado', v: number | string): boolean {
    const n = Number(v);
    if (id === 'letra') {
      const letra = String(v).toUpperCase().slice(0, 1);
      this.ajustes.letra = letra || this.ajustes.letra;
      return this.conElegido('forma', (d) => (d.forma.tipo === 'sello' && d.forma.sello === 'letra' ? { ...d, forma: { ...d.forma, letra } } : null));
    }
    if (!Number.isFinite(n)) return false;
    if (id === 'giro') return this.conElegido('giro', (d) => ({ ...d, giroGrados: giroNormal(n) }));
    if (id === 'alisado') return this.alisar(Math.min(1, Math.max(0, n / 100)));
    if (id === 'grueso') {
      if (n < MEDIDA_MIN_RASGO_MM) return this.imposible(textoMedidaImposible(n, MEDIDA_MIN_RASGO_MM));
      this.ajustes.anchoLineaMm = Math.max(1, Math.round(n));
      return this.conElegido('tamano', (d) => (d.forma.tipo === 'trazo' ? { ...d, forma: { ...d.forma, anchoMm: this.ajustes.anchoLineaMm } } : null));
    }
    if (id === 'barras') {
      if (n < 1 || n > MAX_BARRAS_REJILLA) return this.imposible(`La rejilla lleva de 1 a ${MAX_BARRAS_REJILLA} barras. El dibujo quedó como estaba.`);
      this.ajustes.barras = Math.max(1, Math.round(n));
      return this.conElegido('forma', (d) => (d.forma.tipo === 'sello' && d.forma.sello === 'rejilla' ? { ...d, forma: { ...d.forma, barras: this.ajustes.barras } } : null));
    }
    if (id === 'esquina' && n < 1) return this.imposible(textoMedidaImposible(n, 1));
    if (id === 'esquina') return this.conElegido('tamano', (d) => (d.forma.tipo === 'esquinaRedonda' ? { ...d, forma: { ...d.forma, radioMm: Math.min(Math.max(1, n), Math.min(d.forma.anchoMm, d.forma.altoMm) / 2) } } : null));
    const d = this.elegido()?.d;
    if (!d) return false;
    // Si ya tiene su medida, escribir aquí es cambiarla (F23).
    const cota = id === 'ancho' || id === 'alto' ? cotaDeTamano(d, id) : null;
    if (cota) {
      const ok = this.medidas.escribir(n, cota.id);
      this.h.sincronizarPanel();
      return ok;
    }
    // `conTamano` acerca lo que no se puede (un diámetro de 0 a 2 mm): al jalar está bien; lo escrito se rechaza y se dice.
    const forma = conTamano(d.forma, id, n);
    const queda = d.forma.tipo === 'sello' && 'altoMm' in forma && id === 'alto' ? forma.altoMm : medidasDeForma(forma)[id === 'ancho' ? 'anchoMm' : 'altoMm'];
    if (Math.abs(queda - n) > 0.6) return this.imposible(textoMedidaImposible(n, queda));
    return this.conElegido('tamano', (x) => ({ ...x, forma }));
  }

  /** Una medida que no se puede: el motivo, y todo queda como estaba. */
  private imposible(texto: string): false {
    this.limpiarMensajes();
    this.error = { motivo: 'otro', texto };
    this.avisar();
    return false;
  }

  private alisar(a: number): boolean {
    this.ajustes.alisado = a;
    return this.conElegido('forma', (d, p) => {
      const crudo = this.crudos.get(`${p.uid}/${d.id}`);
      if (!crudo) return null;
      const r = d.forma.tipo === 'trazo' ? lineaDeTrazo(crudo, { alisado: a }) : contornoDeTrazo(crudo, { cierreMm: Infinity, alisado: a });
      return r.ok ? { ...d, forma: { ...(d.forma as Extract<FormaRasgo, { tipo: 'trazo' | 'contorno' }>), puntosMm: r.puntosMm } } : null;
    });
  }

  borrar(): void {
    const e = this.elegido();
    if (!e) return;
    const nombre = this.nombreDe(e.p, e.d.id);
    this.limpiarMensajes();
    if (e.d.hondoMm === 0) this.pend.quitar(e.p.uid, e.d.id);
    else {
      const lista = dibujosALaVista(e.p);
      const r = grafoConDibujos(this.h.modelo.grafo, this.h.def, e.p.uid, borrarRasgo(lista, e.d.id));
      if (!r.ok) return void (this.rechazar(r, e.p, e.d.id), this.avisar());
      this.referencia = this.cifrasDe(e.p);
      if (!this.aplicarGrafo(r.grafo, [e.p.uid, ...(e.p.gemela ? [e.p.gemela] : [])], `Borrar ${nombre}`)) return void this.avisar();
      this.pend.quitar(e.p.uid, e.d.id);
      this.alBorrar?.(nombre);
    }
    this.elegidoId = null;
    const p = this.piezaElegida();
    if (p) this.refrescarCara(p);
    this.h.sincronizarPanel();
  }

  /** Pone piezas ya hechas en un paso de Deshacer; el choque de las que no lo traen se calcula después, fuera del cuadro. */
  aplicarPiezas(g: GrafoVehiculo, piezas: Uid[], nombre: string): void {
    this.h.aplicar(g, piezas, nombre);
  }

  /** Un contorno que ya se usó en otra cosa (girarlo) deja de esperar su hondo. */
  quitarContorno(pieza: Uid, id: string): void {
    this.pend.quitar(pieza, id);
    if (this.elegidoId === id) this.elegidoId = null;
    this.avisar();
  }

  unirPuntas(): void {
    const t = this.trazoMalo;
    const p = this.piezaElegida();
    this.limpiarMensajes();
    if (t && p) this.soltarMano(p, t.cara, t.puntos, true);
    this.h.sincronizarPanel();
  }
  dejarComoLinea(): void {
    const t = this.trazoMalo;
    const p = this.piezaElegida();
    this.limpiarMensajes();
    if (t && p) this.ponerLinea(p, t.cara, t.puntos);
    this.h.sincronizarPanel();
  }
  /** Borra el trazo que no sirvió (o el aviso que haya). */
  descartar(): void {
    this.limpiarMensajes();
    this.avisar();
  }

  /** Deshacer con un contorno dibujado después del último paso: lo quita, sin tocar el historial. true si había uno. */
  deshacerContorno(): boolean {
    const x = this.pend.paraDeshacer(this.h.modelo.vista, this.h.modelo.historial.indice);
    if (!x) return false;
    this.cancelarGesto();
    this.pend.quitar(x.pieza, x.contorno.id);
    if (this.elegidoId === x.contorno.id) this.elegidoId = null;
    this.limpiarMensajes();
    this.h.sincronizarPanel();
    this.avisar();
    return true;
  }
  get hayContornoParaDeshacer(): boolean {
    return this.pend.paraDeshacer(this.h.modelo.vista, this.h.modelo.historial.indice) !== null;
  }

  // — Teclado —

  /** Las teclas del taller con algo elegido. true si las usó. */
  teclas(a: AccionesEntrada): boolean {
    const p = a.pulsados;
    if (p.dibujar && !this.abierta) {
      const r = this.abrir();
      if (!r.ok) this.h.aviso(r.motivo);
      return true;
    }
    if (!this.abierta || this.enGesto) return this.abierta;
    const signo = (mas: boolean | undefined, menos: boolean | undefined) => (mas ? 1 : 0) - (menos ? 1 : 0);
    if (p.dibujarCaraSiguiente) this.caraSiguiente();
    const hondo = signo(p.dibujarHondoMas, p.dibujarHondoMenos);
    if (hondo)
      this.conElegido('hondo', ({ atravesar: _a, ...d }) => {
        const s = d.hondoMm < 0 || (d.hondoMm === 0 && this.dest === 'nueva') ? -1 : 1;
        const n = Math.abs(d.hondoMm) + hondo * PASO_HONDO_MM;
        return n < 1 ? null : { ...d, hondoMm: s * n };
      });
    if (p.dibujarInvertir) this.elegido()?.d.hondoMm ? (this.elegido()!.d.hondoMm > 0 ? this.levantar() : this.hundir()) : this.dest === 'nueva' ? this.levantar() : this.hundir();
    if (p.quitar) this.medidas.cota !== null ? this.medidas.quitar() : this.borrar();
    const giro = signo(p.rotar, p.rotarInverso);
    if (giro) this.conElegido('giro', (d) => ({ ...d, giroGrados: giroNormal(d.giroGrados + giro * PASO_GIRO_GRADOS) }));
    if (p.asaSiguiente || p.asaAnterior) this.alEnfocar?.('asa');
    const ancho = signo(p.gizmoEstirarAncho, p.gizmoEncogerAncho);
    const alto = signo(p.gizmoEstirarAlto, p.gizmoEncogerAlto);
    if (ancho || alto) this.agrandar(ancho ? 'ancho' : 'alto', ancho || alto);
    const largo = signo(p.gizmoLejos, p.gizmoCerca);
    const [dx, dy] = [signo(p.gizmoDerecha, p.gizmoIzquierda), signo(p.gizmoArriba, p.gizmoAbajo) || largo];
    if (dx || dy) this.flecha(dx, dy, largo !== 0);
    if (p.colocar) this.ponerConTeclado();
    return true;
  }

  private agrandar(eje: 'ancho' | 'alto', signo: number): void {
    this.conElegido('tamano', (d) => {
      const m = medidasDeForma(d.forma);
      const de = eje === 'ancho' ? m.anchoMm : m.altoMm;
      const paso = de < PASO_MOVER_MM * 4 ? 5 : PASO_MOVER_MM;
      const n = Math.round(de) + signo * paso;
      return n < 1 ? null : { ...d, forma: conTamano(d.forma, eje, n) };
    });
  }

  /** Las flechas: mueven el dibujo hacia donde apuntan en la pantalla (de a 25 mm; largo, 125 mm); sin dibujo, pasan de forma. */
  flecha(dx: number, dy: number, largo: boolean): void {
    const e = this.elegido();
    if (!e) {
      const i = HERRAMIENTAS_DIBUJO.indexOf(this.herr) + (dx || -dy);
      return this.elegirHerramienta(HERRAMIENTAS_DIBUJO[(i + HERRAMIENTAS_DIBUJO.length) % HERRAMIENTAS_DIBUJO.length]!);
    }
    const o = this.enPantalla(e.p, puntoDeCara(e.d.plano, e.d.centroMm, 0));
    let mejor: { eje: PuntoCara; v: number } | null = null;
    for (const eje of [[1, 0], [-1, 0], [0, 1], [0, -1]] as PuntoCara[]) {
      const q = this.enPantalla(e.p, puntoDeCara(e.d.plano, [e.d.centroMm[0] + eje[0] * 100, e.d.centroMm[1] + eje[1] * 100], 0));
      const n = Math.hypot(q.x - o.x, q.y - o.y) || 1;
      const v = ((q.x - o.x) * dx - (q.y - o.y) * dy) / n;
      if (!mejor || v > mejor.v + 1e-6) mejor = { eje, v };
    }
    const paso = largo ? PASO_MOVER_LARGO_MM : PASO_MOVER_MM;
    this.conElegido('mover', (d) => ({ ...d, centroMm: [d.centroMm[0] + mejor!.eje[0] * paso, d.centroMm[1] + mejor!.eje[1] * paso] }));
  }

  caraSiguiente(): void {
    const p = this.piezaElegida();
    const m = p && this.mallaDe(p);
    const todas = m ? carasParaRecorrer(m) : [];
    if (!todas.length) return;
    const i = this.cara ? todas.findIndex((c) => igual(c.plano, this.cara!.plano)) : -1;
    this.elegir(null);
    this.cara = todas[(i + 1) % todas.length]!;
    this.avisar();
  }

  /** Intro: pone la forma en el centro de la cara; con un dibujo elegido, pasa a escribir su hondo. */
  private ponerConTeclado(): void {
    if (this.elegido()) return void this.alEnfocar?.('hondo');
    const p = this.piezaElegida();
    if (!p || !this.cara) return;
    const lado = ladoDeCara(this.cara);
    this.limpiarMensajes();
    if (this.herr === 'linea') {
      const w = dibujoDeTeclado('rectangulo', lado, this.ajustes)!.forma as Extract<FormaRasgo, { tipo: 'rectangulo' }>;
      this.ponerLinea(p, this.cara, [[-w.anchoMm / 2, 0], [0, 0], [w.anchoMm / 2, 0]]);
    } else if (this.herr === 'mano') this.h.aviso('A mano se dibuja arrastrando en la cara. Con el teclado, elige otra forma con ← →.');
    else this.poner(p, this.cara, dibujoDeTeclado(this.herr, lado, this.ajustes));
    this.h.sincronizarPanel();
  }

  /** Esc: suelta lo que se jala o el aviso de un trazo; si no hay nada a medias, cierra «Dibujar». true si hizo algo. */
  subirNivel(): boolean {
    if (this.enGesto) return (this.soltarPunteros(), true);
    if (!this.abierta) return false;
    if (this.trazoMalo) return (this.descartar(), true);
    if (this.medidas.subirNivel()) return true;
    this.terminar();
    return true;
  }

  // — Lo que se ve —

  private cifrasDe(p: PiezaColocada): { masaKg: number; volumenM3: number } | null {
    const d = this.defDe(p);
    return d && esMoldeable(p, d) ? { masaKg: masaKg(d, p), volumenM3: volumenM3(d, p) } : null;
  }

  estado(): EstadoDibujar | null {
    const p = this.piezaElegida();
    const d = p && this.defDe(p);
    if (!this.abierta || !p) return null;
    const g = this.gesto;
    const e = this.elegido();
    const vivo = g?.tipo === 'asa' ? g.ahora : (this.trazando() ?? e?.d ?? null);
    const lista = listaParaNombrar(dibujosALaVista(p), this.pend.de(p));
    const i = e ? lista.findIndex((r) => r.id === e.d.id) : -1;
    const ahora = this.cifrasDe(this.previa?.pieza ?? p);
    const base = g?.tipo === 'asa' ? this.cifrasDe(p) : this.referencia;
    const nombre = p.nombre ?? d?.nombre ?? 'Pieza';
    const forma = vivo?.forma ?? null;
    const medida = forma ? medidasDeForma(forma) : null;
    return {
      etapa: g?.tipo === 'trazo' && g.movido ? 'dibujando' : !vivo ? 'elegir' : vivo.hondoMm === 0 ? 'contorno' : 'hecho',
      nombrePieza: nombre,
      herramienta: this.herr,
      dibujo: e ? { ...(vivo ?? e.d), id: e.d.id } : null,
      vivo,
      antes: g?.tipo === 'asa' ? g.antes : null,
      asa: g?.tipo === 'asa' ? g.asa : null,
      asas: e ? asasDeRasgo(e.d.forma) : [],
      nombre: e ? this.nombreDe(p, e.d.id) : null,
      orden: e && lista.length > 1 ? { n: i + 1, de: lista.length } : null,
      medida: forma && medida ? textoMedida(forma, medida) : null,
      hondo: vivo && vivo.hondoMm !== 0 ? textoHondo(vivo) : null,
      alisable: e ? this.crudos.has(`${p.uid}/${e.d.id}`) : false,
      ajustes: { ...this.ajustes },
      iman: this.iman,
      destino: this.dest,
      cara: this.cara,
      deLado: this.cara ? this.deLado(p, this.cara) : 0,
      cifras: ahora ? { ...ahora, antes: base } : null,
      triangulos: this.previa?.triangulos ?? null,
      error: this.error,
      nota: g?.tipo === 'asa' && g.pared ? { motivo: 'pared', texto: g.pared } : this.nota,
      avisoMalla: this.avisoMalla,
      choque: this.h.esperandoChoque ? 'calculando' : 'listo',
      conGemela: !!p.gemela,
      medidas: this.medidas.estado(),
    };
  }

  private deLado(p: PiezaColocada, cara: CaraDePieza): number {
    const c = this.enPantalla(p, puntoDeCara(cara.plano, [0, 0], 0));
    return deLadoGrados(cara.plano, this.rayo(p, c.x, c.y));
  }
  /** ¿Se ve la cara tan de lado, o tan chica, que conviene mirarla de frente? Se pregunta en cada cuadro. */
  get convieneDeFrente(): boolean {
    const p = this.abierta && !this.enGesto && this.cara ? this.piezaElegida() : null;
    return !!p && (this.deLado(p, this.cara!) >= DE_LADO_GRADOS || this.pxPorMm(p, this.cara!.plano, [0, 0]) * ladoDeCara(this.cara!) < CARA_CHICA_PX);
  }

  /** Lo que va encima de la escena, en px: las asas, la caja del contorno, el trazo a mano y la ✕. Se pregunta en cada cuadro. */
  enPantallaAhora(): DibujoEnPantalla | null {
    const p = this.abierta ? this.piezaElegida() : null;
    if (!p) return null;
    const g = this.gesto;
    const e = this.elegido();
    const vivo = g?.tipo === 'asa' ? g.ahora : (this.trazando() ?? e?.d ?? null);
    const px = (plano: PlanoCara) => (uv: PuntoCara, alturaMm: number) => this.enPantalla(p, puntoDeCara(plano, uv, alturaMm));
    const caja = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    if (vivo)
      for (const v of contornosDeRasgo(vivo))
        for (const uv of v)
          for (const h of vivo.hondoMm ? [0, -vivo.hondoMm] : [0]) {
            const q = px(vivo.plano)(uv, h);
            (caja.x0 = Math.min(caja.x0, q.x)), (caja.x1 = Math.max(caja.x1, q.x)), (caja.y0 = Math.min(caja.y0, q.y)), (caja.y1 = Math.max(caja.y1, q.y));
          }
    const aTrazo = g?.tipo === 'trazo' && g.movido && !g.falla && (this.herr === 'mano' || this.herr === 'linea') ? g : null;
    const marca = this.trazoMalo?.cruce ? puntoDeCara(this.trazoMalo.cara.plano, this.trazoMalo.cruce, 0) : this.lugarMalo;
    return {
      asas: e && vivo && g?.tipo !== 'trazo' ? lugarDeAsas(vivo, asasDeRasgo(vivo.forma), px(vivo.plano)) : {},
      caja: caja.x0 <= caja.x1 ? caja : null,
      trazo: aTrazo ? aTrazo.puntos.slice(-400).map((uv) => px(aTrazo.cara.plano)(uv, 0)) : null,
      inicio: aTrazo ? px(aTrazo.cara.plano)(aTrazo.puntos[0]!, 0) : null,
      marca: marca ? this.enPantalla(p, marca) : null,
    };
  }

  /** Hacia dónde mirar para ver la cara de frente: su centro (m) y su normal, en el marco del vehículo. */
  frenteDeCara(): { centro: Vec3; normal: Vec3; ladoM: number } | null {
    const p = this.piezaElegida();
    if (!p || !this.cara) return null;
    return { centro: enVehiculoM(p, puntoDeCara(this.cara.plano, [0, 0], 0)), normal: direccionEnVehiculo(p, this.cara.plano.normal), ladoM: Math.sqrt(this.cara.areaMm2) / MM_POR_M };
  }

  private memoFondo: { clave: string; mm: number | null } | null = null;
  /** Lo que mide la pieza debajo del dibujo: por ahí sale si la atraviesa. */
  private fondoDe(p: PiezaColocada, d: DibujoVivo): number | null {
    const clave = JSON.stringify([p.uid, p.rasgos?.huella ?? p.pasos?.huella, sinHondo(d)]);
    if (this.memoFondo?.clave !== clave) {
      const m = this.mallaSin(p, d.id);
      const h = m && hondoMaximo(m, sinHondo(d));
      this.memoFondo = { clave, mm: h ? h.hundirMm + 1 : null };
    }
    return this.memoFondo!.mm;
  }

  /** Lo que la escena dibuja: la cara, lo que se está dibujando y los contornos que esperan su hondo, también con «Dibujar» cerrado. */
  escenaDibujo(): EscenaDibujar {
    const g = this.h.modelo.vista as GrafoVehiculo;
    const st = this.estado();
    const p = st ? this.piezaElegida() : null;
    const gemela = p?.gemela ? (g.piezas.find((x) => x.uid === p.gemela) as PiezaColocada | undefined) : undefined;
    const trazo = this.gesto?.tipo === 'trazo' && this.gesto.movido && this.herr === 'mano' && !this.gesto.falla ? { plano: this.gesto.cara.plano, puntos: this.gesto.puntos } : this.trazoMalo ? { plano: this.trazoMalo.cara.plano, puntos: this.trazoMalo.puntos } : null;
    const jalados = this.gesto?.tipo === 'asa' ? this.gesto.grupo?.rasgos : undefined;
    const m = p && st?.error?.motivo === 'curva' ? this.mallaDe(p) : null;
    return {
      pieza: p,
      gemela: gemela ?? null,
      cara: st && st.error?.motivo !== 'curva' ? this.cara : null,
      carasPlanas: m ? carasPlanas(m) : [],
      vivo: st?.vivo && !(trazo && this.gesto) ? st.vivo : null,
      antes: st?.antes ?? null,
      jalando: st?.asa ?? null,
      nueva: this.dest === 'nueva',
      trazo,
      trazoMalo: this.trazoMalo !== null,
      marca: this.trazoMalo?.cruce ? puntoDeCara(this.trazoMalo.cara.plano, this.trazoMalo.cruce, 0) : this.lugarMalo,
      fondoMm: p && st?.vivo?.atravesar && st.dibujo ? this.fondoDe(p, st.vivo) : null,
      contornos: this.pend.piezas(g).map((x) => ({ pieza: x.pieza, contornos: x.contornos.filter((c) => x.pieza.uid !== p?.uid || c.id !== this.elegidoId).map((c) => (x.pieza.uid === p?.uid && jalados?.find((r) => r.id === c.id)) || c) })),
    };
  }
}

/** Lo que la pantalla pone encima de la escena (px). */
export interface DibujoEnPantalla {
  asas: Partial<Record<IdAsaRasgo, Px>>;
  caja: { x0: number; y0: number; x1: number; y1: number } | null;
  trazo: Px[] | null;
  /** Dónde empezó el trazo a mano: al volver a él, se cierra. */
  inicio: Px | null;
  marca: Px | null;
}

export interface EscenaDibujar {
  pieza: PiezaColocada | null;
  gemela: PiezaColocada | null;
  cara: CaraDePieza | null;
  /** Las caras que sí sirven, cuando se tocó una curva. */
  carasPlanas: CaraDePieza[];
  vivo: DibujoVivo | null;
  antes: DibujoVivo | null;
  jalando: IdAsaRasgo | null;
  nueva: boolean;
  trazo: { plano: PlanoCara; puntos: PuntoCara[] } | null;
  trazoMalo: boolean;
  /** La ✕ (mm, marco de la pieza). */
  marca: Vec3 | null;
  /** Hasta dónde llega el dibujo si atraviesa (mm). */
  fondoMm: number | null;
  contornos: { pieza: PiezaColocada; contornos: ContornoPendiente[] }[];
}

export interface EstadoDibujar {
  etapa: EtapaDibujar;
  nombrePieza: string;
  herramienta: HerramientaDibujo;
  /** El dibujo elegido (con lo que se esté jalando), o null. */
  dibujo: DibujoVivo | null;
  vivo: DibujoVivo | null;
  antes: DibujoVivo | null;
  asa: IdAsaRasgo | null;
  asas: IdAsaRasgo[];
  nombre: string | null;
  orden: { n: number; de: number } | null;
  medida: string | null;
  hondo: string | null;
  /** Se guarda su trazo crudo: su alisado se puede cambiar. */
  alisable: boolean;
  ajustes: AjustesDibujo;
  iman: ImanMm;
  destino: 'esta' | 'nueva';
  cara: CaraDePieza | null;
  deLado: number;
  cifras: { masaKg: number; volumenM3: number; antes: { masaKg: number; volumenM3: number } | null } | null;
  triangulos: number | null;
  error: ErrorDibujo | null;
  nota: NotaDibujo | null;
  avisoMalla: string | null;
  choque: 'calculando' | 'listo';
  conGemela: boolean;
  /** Las medidas de los dibujos de la cara (F23); null si no hay ninguno. */
  medidas: EstadoMedidas | null;
}
