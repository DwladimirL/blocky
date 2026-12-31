// Modelar de F11 (BL-T11-HOJAS): el controlador de las pestañas Malla · Pincel · Caja y de Combinar (BL-P9). Lleva su estado (no va al plano), calcula la
// vista previa una vez por cambio, aplica cada operación en un paso de deshacer y dibuja la previa, la caja y el cursor. El taller (`src/editor/taller/`,
// capa `modelar-conectar`) lo crea con un anfitrión y le pasa las pestañas, las teclas, Esc y el puntero. Vive aquí porque cada archivo del taller
// tiene menos de 700 líneas (`tests/unit/partir/`).
import { sinDibujosFundidos } from '../../editor/dibujo/cambio';
import type { Uid } from '../../contratos/comunes';
import type { AccionesEntrada } from '../../contratos/entrada';
import type { DefinicionPieza } from '../../contratos/catalogo';
import type { PiezaColocada } from '../../contratos/vehiculo';
import type { AccionSeleccion, ClaseSubelemento, EjeEnPantalla, EjeGizmo, EstadoGizmo, PestanaModelar, PestanaModelarF11, PestanaModelarF16, SeleccionSubelemento, SeleccionTaller } from '../../contratos/seleccion';
import { ACCIONES_F11, ETIQUETAS_F11, type IdAccionF11, MOTIVO_NO_MOLDEABLE, NOMBRE_SUBELEMENTO, PASO_SUBELEMENTO_M, esMoldeable, pestanasModelarF11, pestanasModelarF16, piezasDe } from '../../contratos/seleccion';
import type { AjustePincel, CifrasMalla, IdArista, IdCara, IdVertice, MallaPieza, VerticeMm } from '../../contratos/malla';
import { PUNTOS_CAJA_POR_DEFECTO, idArista, nombreDeCara, normalDeCara, triangulosDeMalla } from '../../contratos/malla';
import { aMalla } from '../../catalogo/malla/nucleo/convertir';
import { fusionarVertices, subdividir } from '../../catalogo/malla/operaciones/poligonal';
import { cargarFisica, fisicaSiEsta } from '../../fisica/cargar';
import { quitarConGemela } from '../../editor/simetria';
import { sinConvexos } from '../../editor/malla';
import { combinarPiezas, operarConEspejo, vistaPreviaMoldear, type VistaPreviaPieza } from '../../editor/malla/booleanas';
import { barrerPieza, extruirPieza, huecoEnPieza } from '../../editor/malla/extruir';
import { bucleDePieza, vistaPreviaPoligonal, type OperacionPoligonal } from '../../editor/malla/poligonal';
import {
  AYUDA_CAJA_FUNCIONA,
  PASO_TECLA_CAJA_MM,
  aplicarCaja,
  cambiarPuntosPorEje,
  cancelarCaja,
  cifrasCaja,
  crearCajaControl,
  desplazarPuntoCaja,
  elegirPuntoCaja,
  lecturaPuntoCaja,
  moverPuntoCaja,
  siguientePuntoCaja,
  vistaPreviaCaja,
  type CifrasCaja,
  type EstadoCaja,
  type VistaPreviaCaja,
} from '../../editor/malla/caja';
import { SUBDIVIDIR_PINCEL, afinarPieza, empezarTrazo, mallaCruzaPlanoCentral, mallasEnTrazo, moverTrazo, soltarTrazo, vehiculoALocalMm, type EstadoTrazo } from '../../editor/malla/pinceles';
import { type ResultadoAccion } from '../../editor/seleccion';
import {
  articuloDe,
  FUERZA_PINCEL,
  HojaModelarF11,
  NOMBRE_OPERACION,
  OPERACIONES_HOJA,
  RADIO_PINCEL_MM,
  type CampoHoja,
  type CifrasHoja,
  type EstadoHojaModelar,
  type IdOperacionHoja,
  type PestanaHojaF11,
} from './hoja-modelar';
import { DibujoModelar } from '../../render/caja-control';
import { vistaPorId } from '../../render/vistas-taller';
import { Vector3 } from 'three';
import type { PedidoCortePlano } from '../../catalogo/malla/operaciones/plano';
import { DIRECCIONES_VISTA_POR_DEFECTO, anclaAsa, avanceAsaMm, cursorInicial, moverCursorPincel, puntoEnSuperficie, type AnclaAsa, type CursorPincel } from './asas-operacion';
import { DISTANCIA_CARA_MM, NOMBRE_COMO_PLANO, cursorLineaInicial, dibujoDelPlano, moverPuntoLinea, planoInicial, type ComoPlano, type ModoCuchilla } from './corte-plano';
import { DibujoPlano } from './dibujo-plano';
import { localAVehiculoMm } from '../../editor/malla/pinceles';
import { DibujoPincel, reflejoEnX } from '../../render/pincel';
import type { TipoBooleana, TipoPincel } from '../../contratos/malla';
import { dibujosSinChoque, listaDe, textoSinChoque } from '../../editor/pasos';
import { huecoSinDetalle } from '../../catalogo/malla/pasos';
import { conPasoDeOp, juntaria, tienePaso } from './pasos-de-op';

import type { Vec3 } from '../../contratos/comunes';
import type { GrafoVehiculo } from '../../contratos/vehiculo';
import type { PestanaHerramienta } from '../../contratos/seleccion';
import { nombrePieza } from '../../contratos/nombres';
import { Operar } from './operar';
import { EVENTO_OPERAR, type DetalleOperar } from './puente-operar';
import { EVENTO_PESTANA_HOJA, type DetallePestanaHoja } from '../barra-contextual';
import type { BuscarDef } from '../../vehiculo/geometria';
import type { ModeloVehiculo } from '../../vehiculo/modelo';
import { conMedida } from '../../historial/nombres';
import type { Escena } from '../../render/escena';
import type { EditorSeleccion } from '../../editor/seleccion';
import {
  AVISO_UNA_VEZ_MALLA,
  VALORES_OPERACION,
  acotarCampo,
  ajustePincelAcotado,
  camposDe,
  camposMalos,
  cifrasHoja,
  lecturaDeOp,
  mallaGruesaParaCaja,
  nombreObjetivo,
  objetivoInicial,
  objetivosDe,
  previaDeOp,
  enModoPlano,
  yDeArrastreCaja,
  type OpEnCurso,
  motivoDeOp,
} from './operaciones';

// — BL-VR-18: nombres de los pasos de Modelar en el historial, con su medida —

/** El paso de «Afinar» (bajo el pincel o con el botón). */
export const NOMBRE_PASO_AFINAR = 'Afinar bajo el pincel';

const NOMBRE_PINCEL_PASO: Record<TipoPincel, string> = { empujar: 'Empujar', tirar: 'Tirar', suavizar: 'Suavizar', aplanar: 'Aplanar' };

/**
 * El nombre de una operación de Malla aplicada, con su medida: «Extruir 140 mm», «Hueco 100 mm», «Hueco de lado a lado», «Bisel 50 mm», «Redondeo 50 mm»,
 * «Barrer 500 mm», «Bucle al 50 %», «Bucle de 3 cortes», «Subdividir 2 veces», «Cuchilla», «Dibujar cara». Pura.
 */
export function nombrePasoOperacion(o: Pick<OpEnCurso, 'op' | 'valores' | 'atravesar'>): string {
  const v = (k: string) => o.valores[k] ?? VALORES_OPERACION[o.op][k] ?? 0;
  switch (o.op) {
    case 'hueco':
      return o.atravesar ? 'Hueco de lado a lado' : conMedida('Hueco', v('hondo'), 'mm');
    case 'extruir':
      return conMedida('Extruir', v('largo'), 'mm');
    case 'barrer':
      return conMedida('Barrer', v('largo'), 'mm');
    case 'bisel':
      return conMedida(v('tramos') > 1 ? 'Redondeo' : 'Bisel', v('ancho'), 'mm');
    case 'bucle':
      return v('cortes') > 1 ? `Bucle de ${v('cortes')} cortes` : conMedida('Bucle al', v('donde'), '%');
    case 'subdividir':
      return `Subdividir ${v('veces')} ${v('veces') === 1 ? 'vez' : 'veces'}`;
    default:
      return NOMBRE_OPERACION[o.op];
  }
}

/** El paso de un trazo del pincel: «Empujar 60 mm» (el radio del pincel). Pura. */
export function nombrePasoPincel(tipo: TipoPincel, radioMm: number): string {
  return conMedida(NOMBRE_PINCEL_PASO[tipo], Math.round(radioMm), 'mm');
}

/** El paso de la caja aplicada, desde su lectura: «Caja · X +10 mm» (lo que se movió el punto elegido) o «Caja de control». Pura. */
export function nombrePasoCaja(lectura: string): string {
  return lectura.startsWith('Punto de la caja · ') ? `Caja · ${lectura.slice('Punto de la caja · '.length)}` : lectura === 'Punto de la caja' ? 'Caja de control' : lectura;
}

/** Lo que el controlador lee y llama del taller. */
export interface AnfitrionModelarF11 {
  readonly sel: EditorSeleccion;
  readonly def: BuscarDef;
  readonly modelo: ModeloVehiculo;
  readonly escena: Escena;
  readonly espejo: boolean;
  sincronizarPanel(): void;
  avisarNo(motivo: string): ResultadoAccion;
  aviso(texto: string): void;
  elegirPestana(p: PestanaHerramienta): ResultadoAccion;
  abrirHerramienta(h: 'modelar'): ResultadoAccion;
}

/** Lo abierto de Combinar: la pieza que queda, la herramienta, el tipo y si la herramienta se guarda. */
export interface CombinarEnCurso {
  base: Uid;
  herramienta: Uid;
  tipo: TipoBooleana;
  guardar: boolean;
}

/** La vista previa de lo abierto (operación o Combinar), atada al grafo con que se calculó. */
interface PreviaF11 {
  grafo: GrafoVehiculo;
  piezas: PiezaColocada[];
  antes: CifrasMalla | null;
  despues: CifrasMalla | null;
  motivo: string | null;
  pasoAMalla: boolean;
  /** BL-VR-9: el plano de la Cuchilla en modo Plano, con el lado que se quita (para dibujarlo). */
  plano?: PedidoCortePlano | null;
}

/** El estado de las pestañas de Modelar de F11 en el taller (no va al plano). */
interface EstadoModelarF11 {
  pest: PestanaHojaF11 | null;
  clase: ClaseSubelemento;
  pasoM: number;
  op: OpEnCurso | null;
  combinar: CombinarEnCurso | null;
  caja: { estado: EstadoCaja; afinada: string | null; pasaAMalla: Uid[]; ayuda: string | null; previa: VistaPreviaCaja | undefined; cifras: CifrasCaja } | null;
  pincel: { tipo: TipoPincel; radioMm: number; fuerza: number };
  trazo: EstadoTrazo | null;
  numeroTrazo: number;
  /** Dónde tocó el pincel por última vez (mm, marco de la pieza): ahí afina «Afinar». */
  ultimoToque: { uid: Uid; puntoMm: Vec3 } | null;
  aviso: string | null;
  avisados: Set<Uid>;
  error: string | null;
  lectura: string | null;
  previa: PreviaF11 | null;
  arrastreCaja: { indice: number } | null;
  hoja: HojaModelarF11 | null;
  dibujo: DibujoModelar | null;
  cursor: DibujoPincel | null;
  clavePrevia: string;
  /** BL-VR-9: el cursor de la línea con teclado (mm, marco de la pieza) y el dibujo del plano. */
  cursorLinea: Vec3 | null;
  dibujoPlano: DibujoPlano | null;
  /**
   * BL-T11-ARREGLOS (BL-F11-VIVO 2): lo último que aplicó la hoja, con la malla que dejó. Si la pieza ya no tiene esa malla (Deshacer, Rehacer u otro
   * cambio), la lectura y el aviso caducan; si volvió a no tener malla, la hoja vuelve a Forma y dice que la pieza es de fábrica otra vez.
   */
  aplicado: { uid: Uid; firma: string; nombre: string } | null;
  /**
   * BL-T11-ASAS (`Gizmo.md` v4, asas N y B): el asa de la operación abierta tiene el foco del teclado (Tab), y el arrastre en curso con el valor del campo al
   * empezar (Esc o el dedo fuera del marco lo devuelven).
   */
  asa: { foco: boolean; arrastre: { base: number; ancla: AnclaAsa; mm: number } | null };
  /** BL-T11-ASAS (`Pinceles.md` PI7): el cursor del pincel con teclado, sobre la pieza (mm, marco de la pieza). */
  cursorPincel: { uid: Uid; cursor: CursorPincel } | null;
}

/**
 * La malla con sus convexos (al soltar, D-95); sin Rapier (pruebas en Node) queda como está y la física los calcula al probar.
 * D-126 (BL-T14-CARGA): igual si la física aún no cargó (`fisicaSiEsta()` null).
 */
function conConvexosMalla(m: MallaPieza): MallaPieza {
  const fisica = fisicaSiEsta();
  if (!fisica) return m;
  try {
    return fisica.mallaConConvexos(m);
  } catch {
    return m;
  }
}

function conConvexos(p: PiezaColocada): PiezaColocada {
  return p.malla ? { ...p, malla: conConvexosMalla(p.malla) } : p;
}

/** Una firma barata de la malla de una pieza (o de su falta): ids, cuentas y posiciones; cambia con cada operación, trazo o caja. */
function firmaMalla(m: MallaPieza | undefined): string {
  if (!m) return '-';
  let h = 0;
  for (const v of m.vertices) h = (Math.imul(h, 31) + v.id * 7 + v.p[0] * 3 + v.p[1] * 5 + v.p[2] * 11) | 0;
  return `${m.siguienteId}:${m.vertices.length}:${m.caras.length}:${h}`;
}

/** Cuántos objetivos muestra la hoja como botones (con más, una malla subdividida llenaba la hoja con «Cara de atrás 1…59»). */
export const OBJETIVOS_MAX_HOJA = 8;

/**
 * BL-T11-ARREGLOS (BL-F11-VIVO 17): los objetivos que la hoja muestra como botones: con muchas caras, uno por nombre de cara (la primera de cada lado) más
 * «Todas las caras» y el elegido; las demás se eligen tocándolas en la pieza (lo elegido). Pura.
 */
export function objetivosCortos<T extends { id: string; nombre: string }>(lista: readonly T[], elegido: string): T[] {
  if (lista.length <= OBJETIVOS_MAX_HOJA) return [...lista];
  const vistos = new Set<string>();
  return lista.filter((x) => {
    const base = x.nombre.replace(/\s+\d+$/, '');
    if (x.id === elegido || x.id === 'todas') return true;
    if (vistos.has(base)) return false;
    vistos.add(base);
    return true;
  });
}

/** Cuánto mueven ↑ ↓ (Extruir, Hueco) y → ← (Bisel) el campo de la operación abierta, en mm (`Gizmo.md` v4: el gizmo de subelemento va de a 10 mm). */
export const PASO_TECLA_OPERACION_MM = 10;

/** La caja se movió desde que se creó. */
function cajaMovida(e: EstadoCaja): boolean {
  return e.caja.puntos.some((q, i) => q.some((v, k) => Math.abs(v - e.inicial.puntos[i]![k]!) > 1e-9));
}


export class ModelarF11 {
  constructor(private readonly h: AnfitrionModelarF11) {
    if (typeof document !== 'undefined') document.addEventListener(EVENTO_OPERAR, (e) => this.pedidoOperar((e as CustomEvent<DetalleOperar>).detail));
  }

  // — F23 (BL-T23-OPERAR): Girar, Repetir y Vaciar; la lógica vive en `operar.ts` —

  private operarF23?: Operar;
  /** Girar, Repetir y Vaciar (lo usan las pruebas y la lista de pasos). */
  get operar(): Operar {
    if (!this.operarF23) {
      const h = this.h;
      this.operarF23 = new Operar({
        sel: h.sel,
        def: h.def,
        modelo: h.modelo,
        escena: h.escena,
        get espejo() {
          return h.espejo;
        },
        sincronizarPanel: () => h.sincronizarPanel(),
        avisarNo: (m) => h.avisarNo(m),
        aviso: (t) => h.aviso(t),
        elegirPestana: (p) => h.elegirPestana(p),
        abrirHerramienta: (x) => h.abrirHerramienta(x),
        ponerOperada: (p, nombre, pasoAMalla) => this.ponerOperada(p, nombre, pasoAMalla),
        pestanasDe: (p) => pestanasModelarF16(p, h.def(p.tipo)),
        mallaAvisada: (uid) => this.m11.avisados.has(uid),
        puedeJuntar: (uid, seguir) => this.puedeJuntar([uid], seguir),
      });
    }
    return this.operarF23;
  }

  private cediendo = false;
  /** Lo que piden la hoja «Dibujar» y el botón de Forma. «Dibujar» se cierra solo si la operación abre. */
  private pedidoOperar(d: DetalleOperar): void {
    const o = this.operar;
    if (d.op === 'vaciar') return void (this.cerrarTransitoriosF11(), (this.m11.pest = null), o.abrirVaciar());
    const r = d.op === 'girar' ? o.abrirGirar(d.dibujo, d.destino) : o.abrirRepetirDibujo(d.dibujo);
    if (!r.ok) return;
    // Elegir Forma cierra «Dibujar»; no es dejar la operación.
    this.cediendo = true;
    document.dispatchEvent(new CustomEvent<DetallePestanaHoja>(EVENTO_PESTANA_HOJA, { detail: { herramienta: 'modelar', pestana: 'forma' } }));
  }

  /** La pieza operada, con su choque (el hueco ya viene puesto), y su gemela igual, en un solo paso. */
  private ponerOperada(p: PiezaColocada, nombre: string, pasoAMalla: boolean): void {
    const lista = p.malla && !p.malla.convexos?.length ? conConvexos(p) : p;
    const g: GrafoVehiculo = structuredClone(this.h.modelo.grafo);
    const poner = (q: PiezaColocada): PiezaColocada => {
      const { malla: _m, rasgos: _r, pasos: _p, ...resto } = q;
      return { ...resto, ...(lista.malla ? { malla: structuredClone(lista.malla) } : {}), ...(lista.rasgos ? { rasgos: structuredClone(lista.rasgos) } : {}), ...(lista.pasos ? { pasos: structuredClone(lista.pasos) } : {}) };
    };
    g.piezas = g.piezas.map((q) => (q.uid === p.uid ? lista : q.uid === p.gemela && q.gemela === p.uid ? poner(q) : q));
    if (pasoAMalla) this.m11.avisados.add(p.uid);
    this.h.modelo.aplicarConNombre(sinDibujosFundidos(g), nombre);
  }

  /** Las piezas en que la persona ya dijo «Juntar y esculpir». */
  private readonly permitidas = new Set<Uid>();
  /** Pregunta antes de juntar los pasos (lo pone `src/arranque/pasos.ts`); sin él, en las pruebas de Node, se juntan. */
  alJuntar: ((uids: readonly Uid[], seguir: () => void) => void) | null = null;

  /** ¿Se pueden juntar los pasos de esas piezas? Si alguna tiene y no se ha dicho que sí, sale la pregunta, y con el sí se llama a `seguir`. */
  puedeJuntar(uids: readonly Uid[], seguir: () => void): boolean {
    const conPasos = this.h.modelo.grafo.piezas.filter((p) => uids.includes(p.uid) && listaDe(p).length > 0).map((p) => p.uid);
    for (const u of [...this.permitidas]) if (!uids.includes(u)) this.permitidas.delete(u);
    if (!this.alJuntar || conPasos.every((u) => this.permitidas.has(u))) return true;
    this.alJuntar(conPasos, () => {
      for (const u of conPasos) this.permitidas.add(u);
      seguir();
      // En Pincel y Caja el sí vale mientras siga abierta la pestaña; lo demás es una sola vez.
      if (this.m11.pest !== 'pincel' && this.m11.pest !== 'caja') this.permitidas.clear();
    });
    return false;
  }

  /** Lo que dice la hoja de la Caja si al aplicar se juntan pasos: con ese aviso a la vista, «Juntar y aplicar» ya es el sí. */
  private avisoDeJuntar(uids: readonly Uid[]): { junta?: { cuantos: number; de: string } } {
    const conPasos = this.h.modelo.grafo.piezas.filter((p) => uids.includes(p.uid) && listaDe(p).length > 0);
    if (!conPasos.length) return {};
    const de = conPasos.length === 1 ? `«${nombrePieza(this.h.modelo.grafo, conPasos[0]!.uid, this.h.def)}»` : `${conPasos.length} piezas`;
    return { junta: { cuantos: conPasos.reduce((s, p) => s + listaDe(p).length, 0), de } };
  }

  private readonly m11: EstadoModelarF11 = {
    pest: null,
    clase: 'cara',
    pasoM: PASO_SUBELEMENTO_M,
    op: null,
    combinar: null,
    caja: null,
    pincel: { tipo: 'empujar', radioMm: RADIO_PINCEL_MM.porDefecto, fuerza: FUERZA_PINCEL.porDefecto },
    trazo: null,
    numeroTrazo: 0,
    ultimoToque: null,
    aviso: null,
    avisados: new Set(),
    error: null,
    lectura: null,
    previa: null,
    arrastreCaja: null,
    hoja: null,
    dibujo: null,
    cursor: null,
    clavePrevia: '',
    cursorLinea: null,
    dibujoPlano: null,
    aplicado: null,
    asa: { foco: false, arrastre: null },
    cursorPincel: null,
  };

  private get hojaF11(): HojaModelarF11 {
    const m = this.m11;
    if (!m.hoja)
      m.hoja = new HojaModelarF11(this.h.escena.lienzo.parentElement ?? document.body, {
        elegirClase: (c) => this.elegirClaseF11(c),
        elegirPaso: (pm) => ((m.pasoM = pm), this.h.sincronizarPanel()),
        abrirOperacion: (op) => void this.abrirOperacionF11(op),
        campoOperacion: (id, v) => this.campoOperacionF11(id, v),
        objetivoOperacion: (id) => this.objetivoOperacionF11(id),
        atravesar: (si) => this.cambiarOpF11((o) => (o.atravesar = si)),
        aplicarOperacion: () => void this.aplicarOperacionF11(),
        cancelarOperacion: () => this.cancelarOperacionF11(),
        tipoCombinar: (t) => this.cambiarCombinarF11((c) => (c.tipo = t)),
        cambiarOrden: () => this.cambiarCombinarF11((c) => ([c.base, c.herramienta] = [c.herramienta, c.base])),
        guardarHerramienta: (si) => this.cambiarCombinarF11((c) => (c.guardar = si)),
        aplicarCombinar: () => void this.aplicarCombinarF11(),
        cancelarCombinar: () => this.cancelarCombinarF11(),
        puntosCaja: (n) => this.puntosCajaF11(n),
        elegirPuntoCaja: (i) => this.elegirPuntoCajaF11(i),
        moverPuntoCaja: (eje, mmV) => this.moverPuntoCajaF11(eje, mmV),
        aplicarCaja: () => void this.aplicarCajaF11(),
        cancelarCaja: () => this.cancelarCajaF11(),
        tipoPincel: (t) => ((m.pincel.tipo = t), this.h.sincronizarPanel()),
        radioPincel: (r) => this.ajustarPincelF11(r, m.pincel.fuerza),
        fuerzaPincel: (fz) => this.ajustarPincelF11(m.pincel.radioMm, fz),
        afinar: () => void this.afinarF11(),
        modoCuchilla: (mo) => this.modoCuchillaF11(mo),
        comoPlano: (c) => this.comoPlanoF11(c),
        invertirPlano: (si) => this.cambiarOpF11((o) => o.plano && (o.plano.invertir = si)),
        borrarLinea: () => this.borrarLineaF11(),
      });
    return m.hoja;
  }

  private get dibujoF11(): DibujoModelar {
    return (this.m11.dibujo ??= new DibujoModelar(this.h.escena));
  }

  private get cursorF11(): DibujoPincel {
    return (this.m11.cursor ??= new DibujoPincel(this.h.escena));
  }

  /** La pestaña de Modelar de F11 abierta (Malla, Pincel o Caja), o null (Forma, otra herramienta o nada). */
  get pestanaF11(): PestanaHojaF11 | null {
    return this.h.sel.herramienta === 'modelar' && this.piezaF11() ? this.m11.pest : null;
  }

  /** La pieza sobre la que trabajan Malla y Pincel: la elegida, la del punto o la del subelemento. */
  piezaF11(): { p: PiezaColocada; d: DefinicionPieza | undefined } | null {
    const s = this.h.sel.seleccion as SeleccionTaller;
    const uid = s.tipo === 'pieza' || s.tipo === 'punto' || s.tipo === 'subelemento' ? s.pieza : null;
    const p = uid ? this.h.modelo.grafo.piezas.find((x) => x.uid === uid) : undefined;
    return p ? { p, d: this.h.def(p.tipo) } : null;
  }

  /** Lo elegido en la pieza (vértices, aristas o caras), si la selección lo trae (`SeleccionSubelemento`, D-101). */
  subelementoF11(): SeleccionSubelemento | null {
    return this.h.sel.subelemento;
  }

  /** Las pestañas de Modelar de la pieza elegida: las 4 de BL-P9 y «Dibujar» si se moldea; si no, las de F9 que apliquen (Forma). */
  pestanasHoja(): (PestanaModelar | PestanaModelarF16)[] {
    const e = this.piezaF11();
    if (!e) return this.h.sel.pestanas('modelar') as PestanaModelar[];
    return pestanasModelarF16(e.p, e.d);
  }

  /** F16: «Dibujar» toma la hoja: se suelta lo que haya abierto en Malla, Pincel o Caja. */
  dejarPestana(): void {
    this.permitidas.clear();
    this.operarF23?.dejar();
    this.cerrarTransitoriosF11();
    this.m11.pest = null;
  }

  /** Abre una pestaña de Modelar: Forma vuelve a la hoja de F9; Malla, Pincel y Caja abren la de F11 (con la Caja se crea la caja). */
  elegirPestanaF11(p: PestanaModelarF11): ResultadoAccion {
    const m = this.m11;
    if (this.cediendo) this.cediendo = false;
    else this.operarF23?.dejar();
    this.cerrarTransitoriosF11();
    if (p !== 'pincel' && p !== 'caja') this.permitidas.clear();
    if (p === 'forma') {
      m.pest = null;
      if (this.h.sel.herramienta === 'modelar' && this.h.sel.pestana !== 'forma') return this.h.elegirPestana('forma');
      this.h.sincronizarPanel();
      return { ok: true };
    }
    const e = this.piezaF11();
    if (this.h.sel.herramienta !== 'modelar' || !e) return this.h.avisarNo('Elige una pieza y abre Modelar.');
    if (!pestanasModelarF11(e.p, e.d).includes(p)) return this.h.avisarNo(`La ${e.d?.nombre ?? 'pieza'} no se moldea: ${MOTIVO_NO_MOLDEABLE}`);
    // El Pincel esculpe desde el primer trazo y juntaría los pasos: se pregunta antes de abrirlo. La Caja solo los junta al aplicar, y lo avisa en su hoja (`avisoDeJuntar`).
    if (p === 'pincel' && !this.puedeJuntar([e.p.uid], () => void this.elegirPestanaF11(p))) return { ok: true };
    m.pest = p;
    m.error = null;
    if (this.h.sel.pestana !== 'forma' && this.h.sel.pestanas('modelar').includes('forma')) this.h.sel.elegirPestana('forma');
    if (p === 'caja') this.abrirCajaF11();
    this.h.sincronizarPanel();
    return { ok: true };
  }

  /** Vértice, arista o cara (V, A, C): qué eligen el dedo y el clic en la pieza (`Malla.md` 4). */
  elegirClaseF11(c: ClaseSubelemento): void {
    this.m11.clase = c;
    // La selección de subelementos (BL-T11-SUBSEL) elige al tocar la clase del segmento (lo mismo que V, A, C).
    this.h.sel.elegirClaseSubelemento(c);
    this.h.sincronizarPanel();
  }

  /** La clase de subelemento elegida en la pestaña Malla (la lee la selección de vértices, aristas y caras). */
  get claseSubelementoF11(): ClaseSubelemento {
    return this.h.sel.claseSubelemento ?? this.m11.clase;
  }

  /** El paso de mover un subelemento elegido en la pestaña Malla (125 · 10 · 1 mm), en m. */
  get pasoSubelementoF11M(): number {
    return this.m11.pasoM;
  }

  private cerrarTransitoriosF11(): void {
    const m = this.m11;
    // MA2: el aviso «una vez» acompaña solo a la operación que pasó la pieza a malla; la siguiente que se abre ya no lo trae.
    m.aviso = null;
    m.op = null;
    m.caja = null;
    m.arrastreCaja = null;
    if (m.trazo) this.soltarTrazoF11();
    m.previa = null;
    m.clavePrevia = '';
    if (m.dibujo) m.dibujo.limpiar();
    if (m.cursor) m.cursor.mostrar(null);
    m.cursorLinea = null;
    m.dibujoPlano?.mostrar(null);
    m.asa = { foco: false, arrastre: null };
    m.cursorPincel = null;
  }

  // — Malla: operaciones —

  /** La malla de partida de la pieza: la suya, o la que tendrá al pasar a malla (mismos ids). */
  private mallaDe(p: PiezaColocada, d: DefinicionPieza | undefined): MallaPieza | null {
    if (p.malla) return p.malla;
    const r = aMalla(p, d);
    return r.ok ? r.malla : null;
  }

  /** Abre la hoja de una operación (Hueco, Extruir, Bisel…) sobre la pieza elegida, con su vista previa. */
  abrirOperacionF11(op: IdOperacionHoja): ResultadoAccion {
    const e = this.piezaF11();
    if (!e) return this.h.avisarNo('Elige una pieza para moldearla.');
    if (!esMoldeable(e.p, e.d)) return this.h.avisarNo(MOTIVO_NO_MOLDEABLE);
    const malla = this.mallaDe(e.p, e.d);
    if (!malla) return this.h.avisarNo('Esta pieza no pasa a malla.');
    const m = this.m11;
    if (this.h.sel.herramienta !== 'modelar') this.h.abrirHerramienta('modelar');
    this.cerrarTransitoriosF11();
    m.pest = 'malla';
    m.error = null;
    const sub = this.subelementoF11();
    m.op = { op, uid: e.p.uid, objetivo: objetivoInicial(op, malla, sub), valores: { ...VALORES_OPERACION[op] }, atravesar: false };
    if (op === 'cuchilla') {
      // BL-VR-9: con 2 o más aristas o vértices elegidos, la Cuchilla abre en Libre; si no, en Plano (por la cara elegida o el eje Y).
      const libre = (sub?.clase === 'arista' || sub?.clase === 'vertice') && sub.pieza === e.p.uid && sub.ids.length >= 2;
      m.op.plano = planoInicial(!!libre);
      if (libre) m.op.objetivo = 'sel';
      else if (m.op.objetivo.startsWith('cara:')) m.op.valores.distancia = DISTANCIA_CARA_MM;
      m.cursorLinea = null;
    }
    this.h.sincronizarPanel();
    return { ok: true };
  }

  private cambiarOpF11(f: (o: OpEnCurso) => void): void {
    if (!this.m11.op) return;
    f(this.m11.op);
    this.h.sincronizarPanel();
  }

  // — Cuchilla · Plano (BL-VR-9) —

  /** Sobre qué actúa la operación; en el Plano, pasar de un eje a una cara pone la tajada de 100 mm (y de una cara a un eje, por el centro). */
  objetivoOperacionF11(id: string): void {
    this.cambiarOpF11((o) => {
      if (enModoPlano(o) && o.objetivo.slice(0, 4) !== id.slice(0, 4)) o.valores.distancia = id.startsWith('cara:') ? DISTANCIA_CARA_MM : 0;
      o.objetivo = id;
    });
  }

  modoCuchillaF11(modo: ModoCuchilla): void {
    this.cambiarOpF11((o) => {
      if (o.op !== 'cuchilla') return;
      o.plano ??= planoInicial(modo === 'libre');
      o.plano.modo = modo;
      if (modo === 'libre') o.objetivo = 'sel';
      else if (o.objetivo === 'sel') (o.objetivo = 'eje:y'), (o.valores.distancia = 0);
    });
  }

  comoPlanoF11(como: ComoPlano): void {
    this.m11.cursorLinea = null;
    this.cambiarOpF11((o) => o.plano && (o.plano.como = como));
  }

  borrarLineaF11(): void {
    this.m11.cursorLinea = null;
    this.cambiarOpF11((o) => o.plano && (o.plano.linea = {}));
  }

  /** ¿Está abierta la Cuchilla en Plano «Con una línea» sobre la pieza elegida, en la pestaña Malla? */
  private lineaAbierta(): { o: OpEnCurso & { plano: NonNullable<OpEnCurso['plano']> }; p: PiezaColocada } | null {
    const o = this.m11.op;
    if (!o || !enModoPlano(o) || o.plano.como !== 'linea' || this.pestanaF11 !== 'malla') return null;
    const p = this.h.modelo.grafo.piezas.find((x) => x.uid === o.uid);
    return p ? { o: o as OpEnCurso & { plano: NonNullable<OpEnCurso['plano']> }, p } : null;
  }

  /** Fija un punto de la línea (mm, marco de la pieza) con la vista exacta puesta: el primero, el segundo, o uno nuevo (empieza otra línea). */
  private fijarPuntoLinea(pMm: Vec3): boolean {
    const l = this.lineaAbierta();
    const v = this.h.escena.vistaActual;
    if (!l) return false;
    if (!v) {
      this.m11.error = 'Para trazar la línea, pon una vista exacta: Frente, Izquierda o Arriba (teclas 1–6).';
      this.h.sincronizarPanel();
      return true;
    }
    const d = vistaPorId(v).direccion;
    const vista = vehiculoALocalMm(l.p, [d.x, d.y, d.z], true);
    const lin = l.o.plano.linea;
    const misma = lin.vista && Math.abs(lin.vista[0] - vista[0]) + Math.abs(lin.vista[1] - vista[1]) + Math.abs(lin.vista[2] - vista[2]) < 1e-6;
    const punto = pMm.map(Math.round) as Vec3;
    this.m11.error = null;
    this.cambiarOpF11((o) => {
      if (!o.plano) return;
      o.plano.linea = !lin.aMm || lin.bMm || !misma ? { aMm: punto, vista } : { ...lin, bMm: punto };
    });
    return true;
  }

  /** Las direcciones derecha y arriba de la pantalla, en el marco de la pieza (para mover el cursor de la línea con las flechas). */
  private ejesPantallaLocal(p: PiezaColocada): { derecha: Vec3; arriba: Vec3 } {
    const q = this.h.escena.camaraTaller.quaternion;
    const r = new Vector3(1, 0, 0).applyQuaternion(q);
    const u = new Vector3(0, 1, 0).applyQuaternion(q);
    return { derecha: vehiculoALocalMm(p, [r.x, r.y, r.z], true), arriba: vehiculoALocalMm(p, [u.x, u.y, u.z], true) };
  }

  /** Flechas e Intro con la línea abierta: mueven el cursor por el plano de la vista y lo fijan; con los dos puntos, Intro aplica. */
  private teclasLinea(a: AccionesEntrada): boolean | null {
    const l = this.lineaAbierta();
    if (!l) return null;
    const p = a.pulsados;
    const dx = (p.gizmoDerecha ? 1 : 0) - (p.gizmoIzquierda ? 1 : 0);
    const dy = (p.gizmoArriba ? 1 : 0) - (p.gizmoAbajo ? 1 : 0);
    const malla = this.mallaDe(l.p, this.h.def(l.p.tipo));
    if ((dx || dy) && malla) {
      const base = this.m11.cursorLinea ?? l.o.plano.linea.bMm ?? l.o.plano.linea.aMm ?? cursorLineaInicial(malla);
      const ejes = this.ejesPantallaLocal(l.p);
      this.m11.cursorLinea = moverPuntoLinea(base, ejes.derecha, ejes.arriba, dx, dy);
      this.h.sincronizarPanel();
      return true;
    }
    if (p.colocar) {
      const lin = l.o.plano.linea;
      if (lin.aMm && lin.bMm && !this.m11.cursorLinea) return (this.aplicarOperacionF11(), true);
      const c = this.m11.cursorLinea ?? (malla ? cursorLineaInicial(malla) : null);
      if (!c) return true;
      this.fijarPuntoLinea(c);
      // El cursor sigue donde quedó para el segundo punto; con los dos puestos se suelta (otro Intro aplica).
      const ahora = this.m11.op?.plano?.linea;
      this.m11.cursorLinea = ahora?.aMm && ahora.bMm ? null : c;
      this.h.sincronizarPanel();
      return true;
    }
    return null;
  }

  campoOperacionF11(id: string, valor: number): void {
    const o = this.m11.op;
    if (!o) return;
    const v = acotarCampo(o.op, id, valor);
    if (v === null) return;
    this.cambiarOpF11((x) => (x.valores[id] = v));
  }

  /** La vista previa de lo abierto (operación o Combinar), calculada una vez por cambio (no en cada cuadro). */
  private previaF11(): PreviaF11 | null {
    const m = this.m11;
    const g = this.h.modelo.grafo;
    if (m.op) {
      const o = m.op;
      const clave = `op|${JSON.stringify(o)}|${this.h.espejo}|${JSON.stringify(this.subelementoF11())}`;
      if (m.previa && m.clavePrevia === clave && m.previa.grafo === g) return m.previa;
      const p = g.piezas.find((x) => x.uid === o.uid);
      if (!p) return null;
      const d = this.h.def(p.tipo);
      const malla = this.mallaDe(p, d);
      if (!malla) return null;
      const sub = this.subelementoF11();
      const enSi = this.h.espejo && !p.gemela && mallaCruzaPlanoCentral(malla, p);
      const r = operarConEspejo(g.piezas, o.uid, (q) => previaDeOp(q, this.h.def(q.tipo), o, q.uid === p.uid ? malla : (this.mallaDe(q, this.h.def(q.tipo)) ?? malla), sub, enSi), this.h.espejo);
      const vista = r.ok ? r.vista : (r.vista ?? null);
      const plano = vista && 'pedido' in vista ? (vista.pedido as PedidoCortePlano | null) : null;
      m.previa = { grafo: g, piezas: r.ok ? r.piezas : [], antes: vista?.antes ?? null, despues: r.ok ? (vista?.despues ?? null) : null, motivo: r.ok ? null : motivoDeOp(o.op, r.motivo), pasoAMalla: !!vista?.pasoAMalla, plano };
      m.clavePrevia = clave;
      return m.previa;
    }
    if (m.combinar) {
      const c = m.combinar;
      const clave = `comb|${JSON.stringify(c)}`;
      if (m.previa && m.clavePrevia === clave && m.previa.grafo === g) return m.previa;
      const base = g.piezas.find((x) => x.uid === c.base);
      const herr = g.piezas.find((x) => x.uid === c.herramienta);
      if (!base || !herr) return null;
      const v = combinarPiezas(base, this.h.def(base.tipo), herr, this.h.def(herr.tipo), c.tipo);
      m.previa = { grafo: g, piezas: v.pieza ? [v.pieza] : [], antes: v.antes, despues: v.despues ?? null, motivo: v.pieza ? null : (v.resultado as { motivo: string }).motivo, pasoAMalla: v.pasoAMalla };
      m.clavePrevia = clave;
      return m.previa;
    }
    return null;
  }

  /** Aplica las piezas nuevas en un paso de deshacer, con sus convexos calculados una vez (al soltar, D-95). */
  private aplicarPiezasF11(piezas: readonly PiezaColocada[], quitar: Uid | null, pasoAMalla: boolean, uidAviso: Uid, lectura: string, nombre: string = lectura): void {
    const m = this.m11;
    let g: GrafoVehiculo = structuredClone(this.h.modelo.grafo);
    // Una pieza hueca ya trae los suyos: calcularlos de nuevo la haría maciza.
    const nuevas = new Map(piezas.map((p) => [p.uid, p.pasos && p.malla?.convexos?.length ? p : conConvexos(p)]));
    g.piezas = g.piezas.map((p) => nuevas.get(p.uid) ?? p);
    if (quitar) g = quitarConGemela(g, quitar, false).grafo;
    // BL-VR-18: el paso dice la operación y su medida en el historial («Extruir 140 mm»), no «Moldear pieza».
    this.h.modelo.aplicarConNombre(sinDibujosFundidos(g), nombre);
    if (pasoAMalla && !m.avisados.has(uidAviso)) {
      m.avisados.add(uidAviso);
      m.aviso = AVISO_UNA_VEZ_MALLA;
    } else m.aviso = null;
    m.lectura = lectura;
    m.error = null;
    this.anotarAplicado(uidAviso, lectura);
    this.h.aviso(`${lectura}. Deshacer lo revierte.`);
  }

  aplicarOperacionF11(): ResultadoAccion {
    const m = this.m11;
    const o = m.op;
    const v = this.previaF11();
    if (!o || !v) return { ok: false, motivo: 'No hay ninguna operación abierta.' };
    if (v.motivo || v.piezas.length === 0) {
      m.error = `No se aplicó «${NOMBRE_OPERACION[o.op]}»: ${v.motivo ?? 'no cambió nada'}. La pieza quedó como estaba.`;
      this.h.sincronizarPanel();
      return { ok: false, motivo: v.motivo ?? 'no cambió nada' };
    }
    const antes = new Map(this.h.modelo.grafo.piezas.map((x) => [x.uid, x]));
    const sub = this.subelementoF11();
    const piezas = v.piezas.map((q) => {
      const p = antes.get(q.uid)!;
      const d = this.h.def(p.tipo);
      const enSi = this.h.espejo && !p.gemela && !!q.malla && mallaCruzaPlanoCentral(this.mallaDe(p, d)!, p);
      return (tienePaso(o) && conPasoDeOp(p, d, q, o, sub, v.plano ?? null, enSi)) || q;
    });
    const juntan = piezas.filter((q) => juntaria(antes.get(q.uid)!, q)).map((q) => q.uid);
    if (juntan.length && !this.puedeJuntar(juntan, () => void this.aplicarOperacionF11())) return { ok: false, motivo: 'Primero di si se juntan los pasos de la pieza.' };
    const lectura = `${NOMBRE_OPERACION[o.op]} · ${lecturaDeOp(o)}`;
    m.cursorLinea = null;
    m.op = null;
    m.previa = null;
    this.aplicarPiezasF11(piezas, null, v.pasoAMalla, o.uid, lectura, nombrePasoOperacion(o));
    this.h.sincronizarPanel();
    return { ok: true };
  }

  cancelarOperacionF11(): void {
    this.m11.op = null;
    this.m11.previa = null;
    this.m11.asa = { foco: false, arrastre: null };
    this.h.sincronizarPanel();
  }

  // — Combinar (dos piezas, criterio 13) —

  /** Las dos piezas de «varias» que se pueden combinar (la primera queda, la segunda es la herramienta), o el motivo. */
  private parCombinar(): { base: Uid; herramienta: Uid } | { motivo: string } {
    const s = this.h.sel.seleccion;
    if (s.tipo !== 'varias' || s.piezas.length !== 2) return { motivo: 'Combinar junta exactamente 2 piezas: elige dos con «Elegir más».' };
    const [a, b] = s.piezas as [Uid, Uid];
    const g = this.h.modelo.grafo;
    for (const u of [a, b]) {
      const p = g.piezas.find((x) => x.uid === u);
      if (!p || !esMoldeable(p, this.h.def(p.tipo))) return { motivo: MOTIVO_NO_MOLDEABLE };
    }
    return { base: a, herramienta: b };
  }

  /** Combinar en la barra (con dos piezas moldeables elegidas), para `BarraContextual.fijarAccionesF11`. */
  accionesBarraF11(): AccionSeleccion[] {
    const s = this.h.sel.seleccion;
    if (s.tipo === 'pieza') {
      // BL-T11-ARREGLOS (BL-F11-VIVO 11, `Malla.md` MA6): una pieza que funciona (rueda, motor…) no se moldea; Modelar sale apagado y dice por qué, en vez
      // de no salir.
      const p = this.h.modelo.grafo.piezas.find((x) => x.uid === s.pieza);
      const d = p ? this.h.def(p.tipo) : undefined;
      const repetir = this.operar.accionesBarra();
      if (!p || !d || esMoldeable(p, d) || pestanasModelarF11(p, d).length > 0) return repetir;
      const nombre = nombrePieza(this.h.modelo.grafo, p.uid, this.h.def);
      const a = { id: 'modelar', etiqueta: 'Modelar', herramienta: 'modelar', disponible: false, lugar: 'barra' } as unknown as AccionSeleccion;
      a.motivo = `${articuloDe(nombre) === 'la' ? 'La' : 'El'} ${nombre} no se moldea. ${MOTIVO_NO_MOLDEABLE}`;
      return [a, ...repetir];
    }
    if (s.tipo !== 'varias') return this.operar.accionesBarra();
    const par = this.parCombinar();
    const a = { id: 'combinar', etiqueta: ETIQUETAS_F11.combinar, herramienta: null, disponible: !('motivo' in par), lugar: 'barra' } as unknown as AccionSeleccion;
    if ('motivo' in par) a.motivo = par.motivo;
    return [a, ...this.operar.accionesBarra()];
  }

  abrirCombinarF11(): ResultadoAccion {
    const par = this.parCombinar();
    if ('motivo' in par) return this.h.avisarNo(par.motivo);
    this.cerrarTransitoriosF11();
    this.m11.combinar = { base: par.base, herramienta: par.herramienta, tipo: 'restar', guardar: false };
    this.m11.error = null;
    this.h.sincronizarPanel();
    return { ok: true };
  }

  private cambiarCombinarF11(f: (c: CombinarEnCurso) => void): void {
    if (!this.m11.combinar) return;
    f(this.m11.combinar);
    this.h.sincronizarPanel();
  }

  aplicarCombinarF11(): ResultadoAccion {
    const m = this.m11;
    const c = m.combinar;
    const v = this.previaF11();
    if (!c || !v) return { ok: false, motivo: 'No hay nada que combinar.' };
    if (v.motivo || !v.piezas.length) {
      m.error = `No se aplicó «Combinar»: ${v.motivo ?? 'no cambió nada'}.`;
      this.h.sincronizarPanel();
      return { ok: false, motivo: v.motivo ?? 'no cambió nada' };
    }
    if (!this.puedeJuntar([c.base], () => void this.aplicarCombinarF11())) return { ok: false, motivo: 'Primero di si se juntan los pasos de la pieza.' };
    const nombre = { restar: 'Restar', unir: 'Sumar', intersecar: 'Intersecar' }[c.tipo];
    m.combinar = null;
    m.previa = null;
    this.aplicarPiezasF11(v.piezas, c.guardar ? null : c.herramienta, v.pasoAMalla, c.base, `Combinar · ${nombre}`, `${nombre} piezas`);
    this.h.sel.elegir({ tipo: 'pieza', pieza: c.base });
    this.h.sincronizarPanel();
    return { ok: true };
  }

  cancelarCombinarF11(): void {
    this.m11.combinar = null;
    this.m11.previa = null;
    this.h.sincronizarPanel();
  }

  // — Caja de control (lattice / FFD, criterio 16) —

  /** Crea la caja alrededor de lo elegido; si es una sola pieza de malla gruesa (un Bloque de 8 esquinas), la afina una vez en la copia (Subdividir). */
  private abrirCajaF11(n: number = PUNTOS_CAJA_POR_DEFECTO): void {
    const m = this.m11;
    const uids = piezasDe(this.h.sel.seleccion as SeleccionTaller);
    const g = structuredClone(this.h.modelo.grafo);
    let afinada: string | null = null;
    const pasaAMalla = uids.filter((u) => {
      const p = g.piezas.find((x) => x.uid === u);
      return !!p && !p.malla && esMoldeable(p, this.h.def(p.tipo));
    });
    if (uids.length === 1) {
      const p = g.piezas.find((x) => x.uid === uids[0]);
      const d = p ? this.h.def(p.tipo) : undefined;
      const base = p && esMoldeable(p, d) ? this.mallaDe(p, d) : null;
      if (p && base && mallaGruesaParaCaja(base)) {
        const r = subdividir(structuredClone(base), { veces: 1 });
        if (r.ok) {
          p.malla = sinConvexos(r.malla);
          afinada = `La pieza se afinó una vez (${triangulosDeMalla(base)} → ${triangulosDeMalla(r.malla)} triángulos) para que la caja la deforme suave.`;
        }
      }
    }
    const r = crearCajaControl(g, uids, this.h.def, { puntosPorEje: n });
    if (!r.ok) {
      m.caja = null;
      m.error = `No hay caja: ${r.motivo}.`;
      return;
    }
    m.caja = { estado: r.estado, afinada, pasaAMalla, ayuda: r.avisos.find((a) => a === AYUDA_CAJA_FUNCIONA) ?? null, previa: undefined, cifras: cifrasCaja(r.estado) };
    m.error = null;
  }

  puntosCajaF11(n: number): void {
    const c = this.m11.caja;
    if (!c) return;
    c.estado = cambiarPuntosPorEje(c.estado, n);
    c.cifras = cifrasCaja(c.estado);
    this.h.sincronizarPanel();
  }

  elegirPuntoCajaF11(i: number | null): void {
    const c = this.m11.caja;
    if (!c) return;
    c.estado = elegirPuntoCaja(c.estado, i);
    this.h.sincronizarPanel();
  }

  /** Mueve el punto elegido `mmV` milímetros por un eje del vehículo (los botones − y + de la hoja y las flechas). */
  moverPuntoCajaF11(eje: 0 | 1 | 2, mmV: number): void {
    const c = this.m11.caja;
    if (!c || c.estado.elegido === null) return;
    const d: Vec3 = [0, 0, 0];
    d[eje] = mmV / 1000;
    c.estado = desplazarPuntoCaja(c.estado, c.estado.elegido, d);
    c.cifras = cifrasCaja(c.estado);
    this.h.sincronizarPanel();
  }

  aplicarCajaF11(): ResultadoAccion {
    const m = this.m11;
    const c = m.caja;
    if (!c) return { ok: false, motivo: 'No hay caja.' };
    const r = aplicarCaja(c.estado, this.h.modelo.grafo, { convexos: conConvexosMalla });
    if (!r.ok) {
      m.error = `No se aplicó la caja: ${r.motivo}.`;
      this.h.sincronizarPanel();
      return { ok: false, motivo: r.motivo };
    }
    const lectura = c.estado.elegido !== null ? lecturaPuntoCaja(c.estado, c.estado.elegido) : 'Caja de control';
    this.h.modelo.aplicarConNombre(sinDibujosFundidos(r.grafo), nombrePasoCaja(lectura));
    const nuevo = c.pasaAMalla.find((u) => !m.avisados.has(u));
    if (nuevo) {
      for (const u of c.pasaAMalla) m.avisados.add(u);
      m.aviso = AVISO_UNA_VEZ_MALLA;
    } else m.aviso = null;
    m.lectura = `${lectura} · aplicada`;
    const uidCaja = piezasDe(this.h.sel.seleccion as SeleccionTaller)[0];
    if (uidCaja) this.anotarAplicado(uidCaja, 'Caja');
    this.h.aviso('Caja aplicada. Deshacer lo revierte.');
    // La caja vuelve a armarse sobre la forma nueva, para seguir moldeando.
    this.abrirCajaF11(c.estado.caja.puntosPorEje[0]);
    this.h.sincronizarPanel();
    return { ok: true };
  }

  cancelarCajaF11(): void {
    const c = this.m11.caja;
    if (!c) return;
    c.estado = cancelarCaja(c.estado);
    c.cifras = cifrasCaja(c.estado);
    this.m11.arrastreCaja = null;
    this.h.sincronizarPanel();
  }

  // — Pincel (criterio 17) —

  ajustarPincelF11(radioMm: number, fuerza: number): void {
    const a = ajustePincelAcotado(radioMm, fuerza);
    this.m11.pincel.radioMm = a.radioMm;
    this.m11.pincel.fuerza = a.fuerza;
    this.h.sincronizarPanel();
  }

  private ajusteF11(): AjustePincel {
    const p = this.m11.pincel;
    return { tipo: p.tipo, radioMm: p.radioMm, fuerza: p.fuerza, espejo: this.h.espejo };
  }

  /** Lo que el pincel toca bajo el puntero: sobre la huella del trazo (vista previa) si la hay, si no sobre la escena. */
  private superficiePincel(x: number, y: number): { pieza: Uid; punto: Vec3; normal: Vec3 } | null {
    const h = this.dibujoF11.raycastPrevia(x, y);
    if (h) return h;
    const i = this.h.escena.raycastPiezas(x, y);
    return i ? { pieza: i.pieza, punto: [i.punto.x, i.punto.y, i.punto.z], normal: [i.normal.x, i.normal.y, i.normal.z] } : null;
  }

  private mostrarCursorF11(s: { punto: Vec3; normal: Vec3 } | null): void {
    if (!s) return this.cursorF11.mostrar(null);
    this.cursorF11.mostrar({ punto: s.punto, normal: s.normal, radioM: this.m11.pincel.radioMm / 1000, gemelo: this.h.espejo ? reflejoEnX(s) : null });
  }

  private pasoTrazoF11(s: { pieza: Uid; punto: Vec3; normal: Vec3 }): void {
    const m = this.m11;
    const t = m.trazo;
    if (!t) return;
    const o = t.objetivos[0]!;
    if (s.pieza !== o.uid) return;
    const pMm: Vec3 = [s.punto[0] * 1000, s.punto[1] * 1000, s.punto[2] * 1000];
    const puntoMm = vehiculoALocalMm(o.pose, pMm);
    m.ultimoToque = { uid: o.uid, puntoMm };
    const normal = vehiculoALocalMm(o.pose, s.normal, true);
    // BL-T11-ASAS: el cursor del teclado sigue al último toque del dedo o del ratón (las flechas siguen desde ahí).
    m.cursorPincel = { uid: o.uid, cursor: { puntoMm, normal } };
    m.trazo = moverTrazo(t, { puntoMm, normal });
    const mallas = mallasEnTrazo(m.trazo);
    this.dibujoF11.mostrarPrevia(
      m.trazo.objetivos.map((x) => ({ pieza: { uid: x.uid, posicion: x.pose.posicion, rotacion: x.pose.rotacion, ...(x.pose.espejada ? { espejada: true as const } : {}) }, malla: mallas.get(x.uid)! })),
    );
  }

  private empezarTrazoF11(x: number, y: number): boolean {
    const m = this.m11;
    const s = this.superficiePincel(x, y);
    const e = this.piezaF11();
    if (!s || !e || s.pieza !== e.p.uid) return false;
    if (!this.puedeJuntar([s.pieza], () => this.h.sincronizarPanel())) return true;
    const r = empezarTrazo(this.h.modelo.grafo, this.h.def, s.pieza, this.ajusteF11(), m.numeroTrazo + 1);
    if (!r.ok) {
      m.error = `El pincel no pinta aquí: ${r.motivo}.`;
      this.h.sincronizarPanel();
      return true;
    }
    m.numeroTrazo++;
    m.trazo = r.estado;
    m.error = null;
    this.pasoTrazoF11(s);
    this.mostrarCursorF11(s);
    return true;
  }

  /** Suelta el trazo (al levantar el dedo, si sale del área o si la pestaña pierde el foco): un paso de deshacer, o se deshace solo con su aviso. */
  soltarTrazoF11(): void {
    const m = this.m11;
    const t = m.trazo;
    if (!t) return;
    m.trazo = null;
    const r = soltarTrazo(this.h.modelo.grafo, this.h.def, t, { conConvexos: conConvexosMalla });
    this.dibujoF11.mostrarPrevia(null);
    if (!r.ok) {
      m.error = r.aviso;
      m.lectura = r.lectura;
    } else if (r.cambio) {
      const pasa = t.objetivos.some((o) => o.pasoAMalla);
      this.h.modelo.aplicarConNombre(sinDibujosFundidos(r.grafo), nombrePasoPincel(t.ajuste.tipo, t.ajuste.radioMm));
      m.lectura = r.lectura;
      m.error = null;
      const uid = t.objetivos[0]!.uid;
      if (pasa && !m.avisados.has(uid)) (m.avisados.add(uid), (m.aviso = AVISO_UNA_VEZ_MALLA));
      else m.aviso = null;
      this.anotarAplicado(uid, r.lectura ?? 'Pincel');
    } else this.trazoVacioF11(t);
    this.h.sincronizarPanel();
  }

  /**
   * BL-T11-ARREGLOS (BL-F11-VIVO 3, PI1–PI4): un trazo que no movió ningún vértice (pieza de fábrica o sin afinar: con 12 triángulos ningún vértice cae en el
   * radio) no deja paso de deshacer; la pieza se afina bajo el pincel (un paso, «Deshacer» lo quita) y la hoja dice que se pinte otra vez. Si no se puede
   * afinar, dice por qué.
   */
  private trazoVacioF11(t: EstadoTrazo): void {
    const m = this.m11;
    const o = t.objetivos[0]!;
    const toque = m.ultimoToque?.uid === o.uid ? m.ultimoToque.puntoMm : null;
    const antes = triangulosDeMalla(o.malla);
    const r = toque ? this.afinarCabe(o.uid, toque) : null;
    if (!r || !r.ok) {
      m.error = `El trazo no movió nada: no hay vértices bajo el pincel${r && !r.ok ? ` y no se pudo afinar (${r.motivo})` : ''}. Agranda el radio o toca «Afinar».`;
      return;
    }
    const pasa = !this.h.modelo.grafo.piezas.find((x) => x.uid === o.uid)?.malla;
    this.h.modelo.aplicarConNombre(sinDibujosFundidos(r.grafo), NOMBRE_PASO_AFINAR);
    const despues = this.h.modelo.grafo.piezas.find((x) => x.uid === o.uid)?.malla;
    m.error = null;
    m.lectura = `Afinar · ${antes} → ${despues ? triangulosDeMalla(despues) : antes} triángulos bajo el pincel: pinta otra vez`;
    if (pasa && !m.avisados.has(o.uid)) (m.avisados.add(o.uid), (m.aviso = AVISO_UNA_VEZ_MALLA));
    this.anotarAplicado(o.uid, 'Afinar');
    this.h.aviso('No había vértices bajo el pincel: la pieza se afinó ahí. Pinta otra vez; Deshacer lo revierte.');
  }

  /**
   * Afina bajo el pincel: aristas de hasta el radio del pincel; si eso pasa el tope de triángulos (una cara grande de fábrica), con aristas 2, 4, 8 y 16 veces
   * más largas, hasta que quepa (BL-T11-ARREGLOS: una cara de 1 000 mm con radio 60 mm daba 12 288 triángulos y no afinaba nada).
   */
  private afinarCabe(uid: Uid, puntoMm: Vec3): ReturnType<typeof afinarPieza> {
    let r: ReturnType<typeof afinarPieza> = { ok: false, motivo: 'no se pudo afinar' };
    for (const f of [1, 2, 4, 8, 16]) {
      r = afinarPieza(this.h.modelo.grafo, this.h.def, uid, { radioMm: this.m11.pincel.radioMm * f, puntoMm, espejo: this.h.espejo });
      if (r.ok) return r;
    }
    return r;
  }

  afinarF11(): ResultadoAccion {
    const e = this.piezaF11();
    if (!e) return { ok: false, motivo: 'Elige una pieza.' };
    const toque = this.m11.ultimoToque?.uid === e.p.uid ? this.m11.ultimoToque.puntoMm : null;
    if (!toque) {
      this.m11.error = 'Pinta una vez donde quieres más detalle: «Afinar» parte los triángulos bajo el pincel.';
      this.h.sincronizarPanel();
      return { ok: false, motivo: this.m11.error };
    }
    const r = this.afinarCabe(e.p.uid, toque);
    if (!r.ok) {
      this.m11.error = `No se afinó: ${r.motivo}.`;
      this.h.sincronizarPanel();
      return { ok: false, motivo: r.motivo };
    }
    const pasa = !e.p.malla;
    this.h.modelo.aplicarConNombre(sinDibujosFundidos(r.grafo), NOMBRE_PASO_AFINAR);
    this.m11.lectura = 'Afinar · más triángulos bajo el pincel';
    this.anotarAplicado(e.p.uid, 'Afinar');
    if (pasa && !this.m11.avisados.has(e.p.uid)) (this.m11.avisados.add(e.p.uid), (this.m11.aviso = AVISO_UNA_VEZ_MALLA));
    this.h.sincronizarPanel();
    return { ok: true };
  }

  // — Puntero (los enlaza `src/arranque/gizmo.ts` en captura, antes que la selección y la cámara) —

  /**
   * Un evento del puntero sobre el lienzo con una pestaña de F11 abierta: el pincel pinta sobre la pieza (fuera de ella, la cámara); en la Caja, tocar un
   * punto lo elige y arrastrarlo lo mueve en el plano de la pantalla. true si lo usó (quien llama lo para ahí).
   */
  punteroF11(tipo: 'bajar' | 'mover' | 'subir' | 'cancelar', x: number, y: number, principal = true): boolean {
    if (this.operarF23?.abierta) return this.operarF23.puntero(tipo, x, y, principal);
    const pest = this.pestanaF11;
    const m = this.m11;
    if (tipo === 'subir' || tipo === 'cancelar') {
      if (m.trazo) return (this.soltarTrazoF11(), true);
      if (m.arrastreCaja) {
        m.arrastreCaja = null;
        if (m.caja) m.caja.cifras = cifrasCaja(m.caja.estado);
        this.h.sincronizarPanel();
        return true;
      }
      return false;
    }
    if (pest === 'malla' && tipo === 'bajar' && principal) {
      // BL-VR-9: con la Cuchilla en Plano «Con una línea», cada toque o clic en la vista exacta pone un punto (sobre el plano de la vista por la pieza).
      const l = this.lineaAbierta();
      if (l) {
        // Sin vista exacta el toque sigue siendo de la cámara; la hoja dice que ponga una.
        if (!this.h.escena.vistaActual) return false;
        const w = this.h.escena.puntoEnPlanoCamara(x, y, l.p.posicion);
        if (!w) return false;
        m.cursorLinea = null;
        return this.fijarPuntoLinea(vehiculoALocalMm(l.p, [w[0] * 1000, w[1] * 1000, w[2] * 1000]));
      }
    }
    if (pest === 'pincel') {
      if (tipo === 'bajar') return principal && this.empezarTrazoF11(x, y);
      const s = this.superficiePincel(x, y);
      this.mostrarCursorF11(s);
      if (m.trazo && s) this.pasoTrazoF11(s);
      return !!m.trazo;
    }
    if (pest === 'caja' && m.caja) {
      if (tipo === 'bajar') {
        const i = this.dibujoF11.puntoCajaBajo(x, y);
        if (i === null) return false;
        m.caja.estado = elegirPuntoCaja(m.caja.estado, i);
        m.arrastreCaja = { indice: i };
        this.h.sincronizarPanel();
        return true;
      }
      if (m.arrastreCaja) {
        const c = m.caja;
        const por = c.estado.caja.puntos[m.arrastreCaja.indice]!;
        const yM = yDeArrastreCaja(this.h.escena.rayoPantalla(x, y), por);
        if (yM !== null) {
          c.estado = moverPuntoCaja(c.estado, m.arrastreCaja.indice, [por[0], Math.round(yM * 1000) / 1000, por[2]]);
          this.dibujarF11();
        }
        return true;
      }
    }
    return false;
  }

  /** La pestaña pierde el foco o el dedo sale del área: el trazo se suelta y el arrastre de la caja termina (reglas de `src/entrada/`). */
  soltarPunterosF11(): void {
    this.punteroF11('cancelar', 0, 0);
  }

  // — Teclado y Esc (los llama la capa `seleccion`) —

  teclas(a: AccionesEntrada): boolean {
    if (this.operarF23?.abierta) return this.operarF23.teclas(a);
    const m = this.m11;
    const pest = this.pestanaF11;
    if (pest === 'caja' && m.caja) {
      const p = a.pulsados;
      if (p.asaSiguiente || p.asaAnterior) return (this.elegirPuntoCajaF11(siguientePuntoCaja(m.caja.estado, p.asaAnterior ? -1 : 1).elegido), true);
      const mov: [boolean | undefined, 0 | 1 | 2, number][] = [
        [p.gizmoDerecha, 0, -PASO_TECLA_CAJA_MM],
        [p.gizmoIzquierda, 0, PASO_TECLA_CAJA_MM],
        [p.gizmoArriba, 1, PASO_TECLA_CAJA_MM],
        [p.gizmoAbajo, 1, -PASO_TECLA_CAJA_MM],
        [p.gizmoLejos, 2, -PASO_TECLA_CAJA_MM],
        [p.gizmoCerca, 2, PASO_TECLA_CAJA_MM],
      ];
      let uso = false;
      for (const [si, eje, mmV] of mov) if (si) ((uso = true), this.moverPuntoCajaF11(eje, mmV));
      if (p.colocar) return (this.aplicarCajaF11(), true);
      return uso;
    }
    if (pest === 'pincel') {
      const p = a.pulsados;
      let uso = false;
      if (p.siguientePunto || p.pincelRadioMas) (uso = true), this.ajustarPincelF11(m.pincel.radioMm + RADIO_PINCEL_MM.paso, m.pincel.fuerza);
      if (p.anteriorPunto || p.pincelRadioMenos) (uso = true), this.ajustarPincelF11(m.pincel.radioMm - RADIO_PINCEL_MM.paso, m.pincel.fuerza);
      // BL-T11-ASAS (`TECLAS_PINCEL_TECLADO`): Mayús + [ ] la fuerza, las flechas llevan el cursor, Espacio da un toque.
      if (p.pincelFuerzaMas) (uso = true), this.ajustarPincelF11(m.pincel.radioMm, m.pincel.fuerza + FUERZA_PINCEL.paso);
      if (p.pincelFuerzaMenos) (uso = true), this.ajustarPincelF11(m.pincel.radioMm, m.pincel.fuerza - FUERZA_PINCEL.paso);
      const dx = (p.gizmoDerecha ? 1 : 0) - (p.gizmoIzquierda ? 1 : 0);
      const dy = (p.gizmoArriba ? 1 : 0) - (p.gizmoAbajo ? 1 : 0);
      if (dx || dy) (uso = true), this.moverCursorPincelF11(dx, dy);
      if (p.pincelToque) (uso = true), this.toquePincelF11();
      if (uso) return true;
    }
    // BL-T11-ASAS: Tab y Mayús + Tab dan el foco al asa N o B de la operación abierta (y lo quitan: es la única asa).
    if (m.op && pest === 'malla' && (a.pulsados.asaSiguiente || a.pulsados.asaAnterior) && this.anclaAsaF11()) {
      m.asa.foco = !m.asa.foco;
      this.h.sincronizarPanel();
      return true;
    }
    // BL-T11-ARREGLOS (BL-F11-VIVO 6, `Gizmo.md` v4 asas N y B, camino del teclado): con Extruir u Hueco abiertos, ↑ ↓ llevan la cara por su normal de a
    // 10 mm (↑ afuera: más largo o menos hondo); con Bisel, → ← ensanchan o angostan el chaflán. Las asas que se arrastran piden un cambio de `IdAsa`.
    if (m.op && pest === 'malla') {
      const p = a.pulsados;
      const o = m.op;
      const paso = PASO_TECLA_OPERACION_MM;
      const d = o.op === 'extruir' ? (p.gizmoArriba ? paso : p.gizmoAbajo ? -paso : 0) : o.op === 'hueco' ? (p.gizmoAbajo ? paso : p.gizmoArriba ? -paso : 0) : o.op === 'bisel' ? (p.gizmoDerecha ? paso : p.gizmoIzquierda ? -paso : 0) : 0;
      const campo = o.op === 'extruir' ? 'largo' : o.op === 'hueco' ? 'hondo' : o.op === 'bisel' ? 'ancho' : null;
      if (campo && d !== 0) return (this.campoOperacionF11(campo, Math.max(1, (o.valores[campo] ?? 0) + d)), true);
    }
    const linea = this.teclasLinea(a);
    if (linea !== null) return linea;
    if ((m.op || m.combinar) && a.pulsados.colocar) return (m.op ? this.aplicarOperacionF11() : this.aplicarCombinarF11(), true);
    return false;
  }

  subirNivel(): boolean {
    if (this.operarF23?.subirNivel()) return true;
    const m = this.m11;
    if (m.trazo) return (this.soltarTrazoF11(), true);
    // BL-T11-ASAS: Esc suelta un nivel: el arrastre del asa (vuelve al valor de antes), después su foco, después la operación.
    if (m.asa.arrastre) return (this.cancelarAsaF11(), true);
    if (m.asa.foco) return ((m.asa.foco = false), this.h.sincronizarPanel(), true);
    if (m.op) return (this.cancelarOperacionF11(), true);
    if (m.combinar) return (this.cancelarCombinarF11(), true);
    if (m.caja && this.pestanaF11 === 'caja' && cajaMovida(m.caja.estado)) return (this.cancelarCajaF11(), true);
    return false;
  }

  accion(id: string): ResultadoAccion | null {
    if (id === 'combinar') return this.abrirCombinarF11();
    if (id === 'repetir') return this.operar.abrirRepetirPiezas();
    const op = id === 'quitarSubelemento' ? null : (OPERACIONES_HOJA as readonly string[]).includes(id) ? (id as IdOperacionHoja) : null;
    if (op) return this.abrirOperacionF11(op);
    if (id === 'quitarSubelemento') {
      this.h.sel.soltarSubelemento();
      this.h.sincronizarPanel();
      return { ok: true };
    }
    if (id === 'fusionar') return this.fusionarF11();
    if (id === 'todaLaVuelta') {
      // Con una arista elegida, toda su vuelta (`bucleDePieza`, como Alt + clic); sin ella, el Bisel abre con la vuelta de arriba.
      const sub = this.subelementoF11();
      const p = sub?.clase === 'arista' ? this.h.modelo.grafo.piezas.find((x) => x.uid === sub.pieza) : undefined;
      if (sub && p) {
        const vuelta = bucleDePieza(p, sub.ids[0] as IdArista, { espejo: this.h.espejo });
        if (vuelta.length) this.h.sel.elegirSubelemento(p.uid, 'arista', vuelta);
      }
      this.m11.clase = 'arista';
      this.h.sel.elegirClaseSubelemento('arista');
      return this.abrirOperacionF11('bisel');
    }
    return null;
  }

  /**
   * BL-T11-ARREGLOS (BL-F11-VIVO 1): las acciones de subelemento que este controlador atiende, para el contexto `f11` de `accionesMoldearPara` (sin él, la barra
   * de vértice, arista y cara sale apagada con «Llega en F11»).
   */
  listasF11(): readonly IdAccionF11[] {
    return ACCIONES_F11;
  }

  /** Fusionar: los vértices elegidos pasan a uno, en su punto medio (un paso de deshacer). */
  private fusionarF11(): ResultadoAccion {
    const sub = this.subelementoF11();
    const p = sub ? this.h.modelo.grafo.piezas.find((x) => x.uid === sub.pieza) : undefined;
    if (!sub || sub.clase !== 'vertice' || !p?.malla) return this.h.avisarNo('Elige 2 o más vértices para fusionarlos.');
    if (!this.puedeJuntar([p.uid], () => void this.fusionarF11())) return { ok: false, motivo: 'Primero di si se juntan los pasos de la pieza.' };
    const ids = sub.ids as IdVertice[];
    const r = fusionarVertices(p.malla, { vertices: ids });
    if (!r.ok) return this.h.avisarNo(`No se fusionaron: ${r.motivo}.`);
    this.cerrarTransitoriosF11();
    this.aplicarPiezasF11([{ ...p, malla: r.malla }], null, false, p.uid, `Fusionar · ${ids.length} vértices en uno`, `Fusionar ${ids.length} vértices`);
    this.h.sel.elegirSubelemento(p.uid, 'vertice', [ids[0]!]);
    this.h.sincronizarPanel();
    return { ok: true };
  }

  // — Asas N y B (BL-T11-ASAS, `Gizmo.md` v4) —

  /** El asa de la operación abierta (Extruir y Hueco: N; Bisel: B) sobre la pieza de ahora, o null (otra operación, otra pestaña, sin objetivo). */
  private anclaAsaF11(): AnclaAsa | null {
    const m = this.m11;
    const o = m.op;
    if (!o || this.pestanaF11 !== 'malla' || enModoPlano(o)) return null;
    if (o.op !== 'extruir' && o.op !== 'hueco' && o.op !== 'bisel') return null;
    if (m.asa.arrastre) return m.asa.arrastre.ancla;
    const p = this.h.modelo.grafo.piezas.find((x) => x.uid === o.uid);
    if (!p) return null;
    const malla = this.mallaDe(p, this.h.def(p.tipo));
    return malla ? anclaAsa(o, p, malla, this.subelementoF11()) : null;
  }

  /** ¿Se está arrastrando el asa N o B? (el taller le pasa entonces el puntero en vez de al gizmo de siempre). */
  get arrastrandoAsa(): boolean {
    return this.m11.asa.arrastre !== null;
  }

  /**
   * El gizmo de la operación abierta (`EstadoGizmo` con `asaN` o `asaB` y su `direccionAsa`), o null si no hay asa: la escena lo dibuja y dice qué asa hay
   * bajo el puntero como con el gizmo de siempre.
   */
  estadoGizmoAsaF11(): EstadoGizmo | null {
    const m = this.m11;
    const an = this.anclaAsaF11();
    const o = m.op;
    if (!an || !o) return null;
    const arr = m.asa.arrastre;
    const valor = o.valores[an.campo] ?? 0;
    const nombre = an.campo === 'largo' ? 'Largo' : an.campo === 'hondo' ? 'Hondo' : 'Ancho';
    const lectura = arr
      ? `${nombre} ${valor} mm (${valor - arr.base >= 0 ? '+' : '−'}${Math.abs(valor - arr.base)} mm)`
      : m.asa.foco
        ? `Asa ${an.id === 'asaN' ? 'N' : 'B'} · ${nombre} ${valor} mm · ${an.campo === 'ancho' ? '→ ←' : '↑ ↓'} de a ${PASO_TECLA_OPERACION_MM} mm`
        : null;
    const previa = arr ? this.previaF11() : null;
    return {
      objetivo: 'punto',
      asas: [an.id],
      activa: arr ? an.id : null,
      modo: arr ? 'estirar' : null,
      foco: m.asa.foco ? an.id : null,
      pivote: { posicion: an.puntoM, orientacionGrados: [0, 0, 0] },
      pasoM: 0.001,
      pasoGrados: 15,
      arrastre: arr ? { cantidad: arr.mm / 1000, choca: !!previa?.motivo, ...(previa?.motivo ? { motivo: previa.motivo } : {}) } : null,
      lectura,
      direccionAsa: an.direccion,
    };
  }

  /** El dedo o el ratón bajaron sobre el asa N o B: empieza el arrastre desde el valor del campo. false si esa asa no está. */
  empezarAsaF11(id: 'asaN' | 'asaB'): boolean {
    const m = this.m11;
    const an = this.anclaAsaF11();
    if (!an || an.id !== id || !m.op || m.asa.arrastre) return false;
    m.asa.arrastre = { base: m.op.valores[an.campo] ?? 0, ancla: an, mm: 0 };
    this.h.sincronizarPanel();
    return true;
  }

  /**
   * El puntero se movió `dx`, `dy` px desde que bajó: el campo pasa a su valor de partida más lo que avanzó el asa por su dirección, de a 1 mm (`ejes`: cómo se
   * ven los ejes del vehículo; los da la escena). La hoja y la vista previa siguen al campo.
   */
  arrastrarAsaF11(dx: number, dy: number, ejes: Record<EjeGizmo, EjeEnPantalla>): void {
    const m = this.m11;
    const arr = m.asa.arrastre;
    if (!arr || !m.op) return;
    const mm = avanceAsaMm(arr.ancla.direccion, ejes, dx, dy);
    if (mm === arr.mm) return;
    arr.mm = mm;
    this.campoOperacionF11(arr.ancla.campo, Math.max(1, arr.base + arr.ancla.signo * mm));
  }

  /** Soltar el asa: el campo queda en su valor nuevo (Intro o «Aplicar» lo aplican, como al escribirlo). */
  soltarAsaF11(): ResultadoAccion {
    const m = this.m11;
    const arr = m.asa.arrastre;
    if (!arr) return { ok: false, motivo: 'No hay nada que soltar.' };
    m.asa.arrastre = null;
    this.h.sincronizarPanel();
    const v = m.op?.valores[arr.ancla.campo];
    return { ok: true, aviso: `${arr.ancla.campo === 'largo' ? 'Largo' : arr.ancla.campo === 'hondo' ? 'Hondo' : 'Ancho'} ${v ?? arr.base} mm: Intro aplica` };
  }

  /** El dedo salió del marco, la pestaña perdió el foco o Esc: el campo vuelve al valor que tenía al empezar. */
  cancelarAsaF11(): boolean {
    const m = this.m11;
    const arr = m.asa.arrastre;
    if (!arr) return false;
    m.asa.arrastre = null;
    if (m.op) this.campoOperacionF11(arr.ancla.campo, arr.base);
    else this.h.sincronizarPanel();
    return true;
  }

  // — Pincel con teclado (BL-T11-ASAS, `Pinceles.md` PI7) —

  /** Derecha y arriba de la pantalla y hacia la cámara, en el marco de la pieza (sin cámara, la vista de ¾ del taller). */
  private direccionesVistaLocal(p: PiezaColocada): { derecha: Vec3; arriba: Vec3; haciaCamara: Vec3 } {
    const q = (this.h.escena as Partial<Escena>).camaraTaller?.quaternion;
    const veh = q
      ? (() => {
          const r = new Vector3(1, 0, 0).applyQuaternion(q);
          const u = new Vector3(0, 1, 0).applyQuaternion(q);
          const b = new Vector3(0, 0, 1).applyQuaternion(q);
          return { derecha: [r.x, r.y, r.z] as Vec3, arriba: [u.x, u.y, u.z] as Vec3, haciaCamara: [b.x, b.y, b.z] as Vec3 };
        })()
      : { ...DIRECCIONES_VISTA_POR_DEFECTO, haciaCamara: [0, 1, 0] as Vec3 };
    return { derecha: vehiculoALocalMm(p, veh.derecha, true), arriba: vehiculoALocalMm(p, veh.arriba, true), haciaCamara: vehiculoALocalMm(p, veh.haciaCamara, true) };
  }

  /** El cursor del pincel sobre la pieza elegida (lo crea en la cara que mira a la cámara la primera vez), o null si la pieza no pasa a malla. */
  cursorPincelF11(): CursorPincel | null {
    const m = this.m11;
    const e = this.piezaF11();
    if (!e) return null;
    if (m.cursorPincel?.uid === e.p.uid) return m.cursorPincel.cursor;
    const malla = this.mallaDe(e.p, e.d);
    const c = malla ? cursorInicial(malla, this.direccionesVistaLocal(e.p).haciaCamara) : null;
    m.cursorPincel = c ? { uid: e.p.uid, cursor: c } : null;
    return c;
  }

  /** Pone el cursor del pincel en un punto de la pieza (mm, marco de la pieza), pegado a su superficie. */
  ponerCursorPincelF11(puntoMm: Vec3): CursorPincel | null {
    const e = this.piezaF11();
    const malla = e ? this.mallaDe(e.p, e.d) : null;
    const c = e && malla ? puntoEnSuperficie(malla, puntoMm) : null;
    this.m11.cursorPincel = c && e ? { uid: e.p.uid, cursor: c } : null;
    this.mostrarCursorPincelTeclado();
    return c;
  }

  /** Las flechas llevan el cursor (→ ← ↑ ↓ de la pantalla): al vértice cercano en esa dirección o 10 mm por el plano de la vista. */
  moverCursorPincelF11(dx: number, dy: number): CursorPincel | null {
    const e = this.piezaF11();
    const c = this.cursorPincelF11();
    const malla = e ? this.mallaDe(e.p, e.d) : null;
    if (!e || !c || !malla) return null;
    const v = this.direccionesVistaLocal(e.p);
    const dir: Vec3 = [0, 1, 2].map((i) => v.derecha[i]! * dx + v.arriba[i]! * dy) as Vec3;
    // Sobre la malla de ahora (un toque la cambió): primero se pega a la superficie.
    const base = puntoEnSuperficie(malla, c.puntoMm) ?? c;
    const n = moverCursorPincel(malla, base, dir);
    this.m11.cursorPincel = { uid: e.p.uid, cursor: n };
    this.mostrarCursorPincelTeclado();
    this.h.sincronizarPanel();
    return n;
  }

  private mostrarCursorPincelTeclado(): void {
    const e = this.piezaF11();
    const c = this.m11.cursorPincel;
    if (!e || !c || c.uid !== e.p.uid || !(this.h.escena as Partial<Escena>).scene) return;
    const p = localAVehiculoMm(e.p, c.cursor.puntoMm);
    this.mostrarCursorF11({ punto: [p[0] / 1000, p[1] / 1000, p[2] / 1000], normal: localAVehiculoMm(e.p, c.cursor.normal, true) });
  }

  /**
   * Espacio: un toque del pincel donde está el cursor, con el pincel y la fuerza elegidos (y su reflejo con el espejo). Es un trazo de un paso: lo mismo que un
   * toque con el dedo en ese punto, y un solo paso de deshacer.
   */
  toquePincelF11(): ResultadoAccion {
    const m = this.m11;
    const e = this.piezaF11();
    if (!e) return this.h.avisarNo('Elige una pieza para pintarla.');
    if (m.trazo) this.soltarTrazoF11();
    if (!this.puedeJuntar([e.p.uid], () => void this.toquePincelF11())) return { ok: true };
    const c = this.cursorPincelF11();
    if (!c) return this.h.avisarNo('Esta pieza no pasa a malla: el pincel no la pinta.');
    const r = empezarTrazo(this.h.modelo.grafo, this.h.def, e.p.uid, this.ajusteF11(), m.numeroTrazo + 1);
    if (!r.ok) {
      m.error = `El pincel no pinta aquí: ${r.motivo}.`;
      this.h.sincronizarPanel();
      return { ok: false, motivo: m.error };
    }
    m.numeroTrazo++;
    m.ultimoToque = { uid: e.p.uid, puntoMm: c.puntoMm };
    m.trazo = moverTrazo(r.estado, { puntoMm: c.puntoMm, normal: c.normal });
    this.soltarTrazoF11();
    this.mostrarCursorPincelTeclado();
    return m.error ? { ok: false, motivo: m.error } : { ok: true };
  }

  gizmoTapado(): boolean {
    const m = this.m11;
    // BL-VR-9: con la Cuchilla en Plano, el gizmo no tapa el plano y su flecha, ni los toques de la línea.
    return !!(this.operarF23?.abierta || m.trazo || m.combinar || this.pestanaF11 === 'pincel' || this.pestanaF11 === 'caja' || (m.op && enModoPlano(m.op) && this.pestanaF11 === 'malla'));
  }

  // — Lo que se ve —

  /** Anota lo que acaba de aplicar la hoja (para saber después si Deshacer lo quitó). */
  private anotarAplicado(uid: Uid, lectura: string): void {
    const p = this.h.modelo.grafo.piezas.find((x) => x.uid === uid);
    this.m11.aplicado = p ? { uid, firma: firmaMalla(p.malla), nombre: lectura.split(' · ')[0]! } : null;
  }

  /**
   * MA4: si la malla que dejó lo último aplicado ya no está (Deshacer), la lectura y el aviso caducan; si la pieza volvió a ser de fábrica, la hoja vuelve a
   * Forma y lo dice: «Deshacer: Hueco · el Bloque vuelve a ser de fábrica».
   */
  private revisarDeshacerF11(): void {
    const m = this.m11;
    const a = m.aplicado;
    if (!a) return;
    const p = this.h.modelo.grafo.piezas.find((x) => x.uid === a.uid);
    if (p && firmaMalla(p.malla) === a.firma) return;
    m.aplicado = null;
    m.aviso = null;
    m.lectura = null;
    m.error = null;
    if (!p || p.malla) return;
    // Volvió a ser de fábrica: el aviso «una vez» saldrá otra vez si vuelve a pasar a malla.
    m.avisados.delete(a.uid);
    this.cerrarTransitoriosF11();
    m.pest = null;
    const nombre = nombrePieza(this.h.modelo.grafo, a.uid, this.h.def);
    this.h.aviso(`Deshacer: ${a.nombre} · ${articuloDe(nombre)} ${nombre} vuelve a ser de fábrica.`);
  }

  /** El estado de la hoja de F11, o null si no se ve (otra herramienta, Forma, o nada elegido). */
  estadoHojaF11(): EstadoHojaModelar | null {
    this.revisarDeshacerF11();
    const m = this.m11;
    const g = this.h.modelo.grafo;
    if (m.combinar) {
      const c = m.combinar;
      const s = this.h.sel.seleccion;
      const base = g.piezas.find((x) => x.uid === c.base);
      const herr = g.piezas.find((x) => x.uid === c.herramienta);
      if (s.tipo !== 'varias' || !base || !herr || !s.piezas.includes(c.base) || !s.piezas.includes(c.herramienta)) {
        m.combinar = null;
        m.previa = null;
      } else {
        const v = this.previaF11();
        const nb = nombrePieza(g, base.uid, this.h.def);
        const nh = nombrePieza(g, herr.uid, this.h.def);
        return {
          ...this.estadoHojaBase(nb, true, cifrasHoja(v?.antes)),
          pest: 'malla',
          pestanas: [],
          combinar: { tipo: c.tipo, base: nb, herramienta: nh, guardarHerramienta: c.guardar, despues: cifrasHoja(v?.despues), motivo: v?.motivo ?? null },
        };
      }
    }
    const pest = this.pestanaF11;
    const e = this.piezaF11();
    if (!pest || !e) {
      if (m.pest !== null && this.h.sel.herramienta !== 'modelar') this.cerrarTransitoriosF11();
      if (this.h.sel.herramienta !== 'modelar') m.pest = null;
      return null;
    }
    if (m.op && m.op.uid !== e.p.uid) (m.op = null), (m.previa = null);
    if (m.caja && pest === 'caja' && !m.caja.estado.piezas.some((x) => x.pieza.uid === e.p.uid)) this.abrirCajaF11();
    const d = e.d;
    const nombre = nombrePieza(g, e.p.uid, this.h.def);
    const moldeable = esMoldeable(e.p, d);
    const base = this.estadoHojaBase(nombre, moldeable, cifrasHoja(this.cifrasPieza(e.p, d)));
    if (base.cifras && huecoSinDetalle(e.p.malla ?? {})) base.cifras.sinDetalle = textoSinChoque(nombre, dibujosSinChoque(e.p, d));
    base.pest = pest;
    base.pestanas = pestanasModelarF16(e.p, d);
    if (!moldeable) return { ...base, motivo: `La ${d?.nombre ?? 'pieza'} no se moldea: ${MOTIVO_NO_MOLDEABLE}` };
    base.esMalla = !!e.p.malla;
    const malla = this.mallaDe(e.p, d);
    const sub = this.subelementoF11();
    if (sub && sub.pieza === e.p.uid && malla) {
      const [uno, varios] = NOMBRE_SUBELEMENTO[sub.clase];
      base.elegido = sub.ids.length === 1 ? (sub.clase === 'cara' ? `${nombreDeCara(malla, sub.ids[0] as IdCara)} · ${nombre}` : `${uno} · ${nombre}`) : `${sub.ids.length} ${varios} · ${nombre}`;
    }
    base.operaciones = OPERACIONES_HOJA.map((id) => {
      // BL-VR-9: la Cuchilla siempre está disponible (sin aristas o vértices elegidos abre en modo Plano).
      const motivo =
        id === 'dibujarCara' && !(sub?.clase === 'vertice' && sub.ids.length >= 3 && sub.ids.length <= 4)
            ? 'Elige en la pieza 3 o 4 vértices que rodean un hueco abierto.'
            : null;
      return motivo ? { id, disponible: false, motivo } : { id, disponible: true };
    });
    if (pest === 'malla' && m.op && malla) {
      const v = this.previaF11();
      const o = m.op;
      const motivo = v?.motivo ?? null;
      const plano = enModoPlano(o);
      base.op = {
        op: o.op,
        objetivo: nombreObjetivo(o, malla, sub),
        objetivos: o.op === 'cuchilla' && !plano ? [] : objetivosCortos(objetivosDe(o.op, malla), o.objetivo),
        objetivoElegido: o.objetivo,
        campos: camposDe(o, camposMalos(o, motivo)),
        ...(o.op === 'hueco' ? { atravesar: o.atravesar } : {}),
        despues: cifrasHoja(v?.despues),
        motivo,
        lectura: lecturaDeOp(o),
      };
      if (o.op === 'cuchilla' && o.plano) {
        const lin = o.plano.linea;
        const puntos = (lin.aMm ? 1 : 0) + (lin.bMm ? 1 : 0);
        const enVista = !!this.h.escena.vistaActual;
        const ayuda = !enVista
          ? 'Pon una vista exacta (Frente, Izquierda, Arriba… teclas 1–6) y traza la línea con dos toques o clics.'
          : puntos === 0
            ? 'Toca o haz clic en dos puntos. Con teclado: flechas mueven el punto e Intro lo fija.'
            : puntos === 1
              ? 'Falta el segundo punto: toca o haz clic, o muévelo con las flechas y fíjalo con Intro.'
              : 'Listo: la flecha muestra lo que se quita. Intro corta; Invertir quita el otro lado; otro toque empieza otra línea.';
        base.op.plano = { modo: o.plano.modo, como: o.plano.como, invertir: o.plano.invertir, ...(o.plano.como === 'linea' ? { linea: { puntos, enVista, ayuda } } : {}) };
        if (plano && o.plano.como === 'linea') base.op.objetivo = `${NOMBRE_COMO_PLANO.linea} · ${puntos} de 2 puntos`;
      }
      if (v?.antes) base.cifras = cifrasHoja(v.antes);
    }
    if (pest === 'caja') {
      const c = m.caja;
      if (c) {
        const el = c.estado.elegido;
        base.caja = {
          n: c.estado.caja.puntosPorEje[0],
          total: c.estado.caja.puntos.length,
          elegido: el,
          lectura: el === null ? '' : lecturaPuntoCaja(c.estado, el),
          plegada: vistaPreviaCaja(c.estado).plegada,
          masaAntesKg: c.cifras.antes.masaKg,
          masaDespuesKg: c.cifras.despues.masaKg,
          volumenAntesM3: c.cifras.antes.volumenM3,
          volumenDespuesM3: c.cifras.despues.volumenM3,
          movida: cajaMovida(c.estado),
          ...(c.cifras.motivoSinDato && cajaMovida(c.estado) ? { motivo: c.cifras.motivoSinDato } : {}),
          ...(c.ayuda ? { ayuda: c.ayuda } : {}),
          ...(c.afinada ? { afinada: c.afinada } : {}),
          ...this.avisoDeJuntar(c.estado.piezas.map((x) => x.pieza.uid)),
        };
        // BL-T11-ARREGLOS (BL-F11-VIVO 16): con la pieza afinada para la caja, Triángulos dice los de la malla afinada (12 → 48), no los de antes.
        const enCaja = c.estado.piezas.find((x) => x.pieza.uid === e.p.uid)?.enCaja.malla;
        if (c.afinada && enCaja && base.cifras) base.cifras = { ...base.cifras, triangulos: triangulosDeMalla(enCaja) };
      }
    }
    if (pest === 'pincel') {
      const p = m.pincel;
      base.pincel = { tipo: p.tipo, radioMm: p.radioMm, fuerza: p.fuerza, espejo: this.h.espejo, lectura: m.lectura, ofreceAfinar: SUBDIVIDIR_PINCEL !== null, motivoAfinar: SUBDIVIDIR_PINCEL ? null : 'Afinar llega con Subdividir.' };
    }
    return base;
  }

  private estadoHojaBase(nombre: string, moldeable: boolean, cifras: CifrasHoja | null): EstadoHojaModelar {
    const m = this.m11;
    return {
      pest: m.pest ?? 'malla',
      pestanas: [],
      nombre,
      moldeable,
      esMalla: false,
      cifras,
      aviso: m.aviso,
      error: m.error,
      lectura: m.lectura,
      clase: this.claseSubelementoF11,
      pasoM: m.pasoM,
      elegido: null,
      operaciones: [],
      op: null,
      combinar: null,
      caja: null,
      pincel: null,
    };
  }

  /** Las cifras de la pieza (su malla, o la que tendría al pasar a malla). */
  private cifrasPieza(p: PiezaColocada, d: DefinicionPieza | undefined): CifrasMalla | null {
    if (!d || !esMoldeable(p, d)) return null;
    return vistaPreviaMoldear(p, d, (mm) => ({ ok: true, malla: mm })).antes;
  }

  /** Dibuja en la escena lo de F11: la vista previa de la operación o de Combinar, o la caja y su deformación. */
  dibujarF11(): void {
    const m = this.m11;
    if (!m.dibujo && !m.op && !m.combinar && !m.caja) return void m.dibujoPlano?.mostrar(null);
    const pest = this.pestanaF11;
    if (pest === 'caja' && m.caja) {
      const c = m.caja;
      const vp = vistaPreviaCaja(c.estado, c.previa);
      c.previa = vp;
      this.dibujoF11.mostrarCaja(c.estado.caja, c.estado.elegido, vp.plegada);
      const previas = cajaMovida(c.estado)
        ? vp.piezas.flatMap((x, i) => {
            const pz = c.estado.piezas[i]!;
            const malla = pz.enCaja.malla;
            return malla && x.verticesMm ? [{ pieza: { uid: x.uid, posicion: x.posicion, rotacion: pz.pieza.rotacion, ...(pz.pieza.espejada ? { espejada: true as const } : {}) }, malla, verticesMm: x.verticesMm }] : [];
          })
        : [];
      this.dibujoF11.mostrarPrevia(previas.length ? previas : null, !vp.plegada);
      return;
    }
    this.dibujoF11.mostrarCaja(null);
    if (m.trazo) return;
    const v = m.op || m.combinar ? this.previaF11() : null;
    // BL-T11-ARREGLOS (BL-F11-VIVO 12): con Combinar, la herramienta se ve traslúcida encima (deja ver la resta); si no se puede (parte en dos), la pieza que
    // queda y la herramienta salen en `ghost-invalid`.
    const herr = m.combinar ? this.previaHerramientaF11(m.combinar) : [];
    if (m.combinar && v?.motivo) {
      const base = this.h.modelo.grafo.piezas.find((x) => x.uid === m.combinar!.base);
      const mb = base ? this.mallaDe(base, this.h.def(base.tipo)) : null;
      this.dibujoF11.mostrarPrevia(base && mb ? [{ pieza: base, malla: mb }] : null, false, herr);
    } else this.dibujoF11.mostrarPrevia(v && !v.motivo ? v.piezas.map((p) => ({ pieza: p, malla: p.malla! })) : null, true, herr);
    this.dibujarPlanoF11(v);
  }

  /** La herramienta de Combinar para dibujarla traslúcida (su malla, o la que tendría al pasar a malla). Vacío si ya no está. */
  private previaHerramientaF11(c: CombinarEnCurso): { pieza: PiezaColocada; malla: MallaPieza }[] {
    const p = this.h.modelo.grafo.piezas.find((x) => x.uid === c.herramienta);
    const mh = p ? this.mallaDe(p, this.h.def(p.tipo)) : null;
    return p && mh ? [{ pieza: p, malla: mh }] : [];
  }

  /** BL-VR-9: el plano de corte con su flecha y los puntos de la línea (o nada si la Cuchilla no está en Plano). */
  private dibujarPlanoF11(v: PreviaF11 | null): void {
    const m = this.m11;
    const o = m.op;
    if (!o || !enModoPlano(o) || this.pestanaF11 !== 'malla') {
      m.dibujoPlano?.mostrar(null);
      return;
    }
    const p = this.h.modelo.grafo.piezas.find((x) => x.uid === o.uid);
    const malla = p ? this.mallaDe(p, this.h.def(p.tipo)) : null;
    if (!p || !malla) return void m.dibujoPlano?.mostrar(null);
    const aM = (q: Vec3) => localAVehiculoMm(p, q).map((x) => x / 1000) as Vec3;
    const lin = o.plano.linea;
    const puntos = o.plano.como === 'linea' ? [lin.aMm, lin.bMm].filter((x): x is Vec3 => !!x).map(aM) : [];
    (m.dibujoPlano ??= new DibujoPlano(this.h.escena)).mostrar({
      plano: dibujoDelPlano(malla, p, v?.plano ?? null),
      puntos,
      cursor: o.plano.como === 'linea' && m.cursorLinea ? aM(m.cursorLinea) : null,
    });
  }

  /** Pone al día la hoja de F11 y lo que se dibuja; la llama `sincronizarPanel`. true si la hoja de F11 está abierta (tapa a Forma y a Puntos). */
  sincronizar(): boolean {
    const m = this.m11;
    this.operar.sincronizar();
    if (this.operar.enModelar) {
      m.hoja?.actualizar(null);
      m.cursor?.mostrar(null);
      return true;
    }
    const e = this.estadoHojaF11();
    // D-126 (BL-T14-CARGA): con la hoja de Modelar de F11 abierta se pide la física, para que los convexos al soltar ya la tengan (una sola carga).
    if (e && !fisicaSiEsta()) void cargarFisica().catch(() => {});
    if (e || m.hoja) this.hojaF11.actualizar(e);
    this.dibujarF11();
    if (!e && m.cursor) m.cursor.mostrar(null);
    return e !== null;
  }

}
