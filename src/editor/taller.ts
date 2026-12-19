// Nodo `editor-construccion`: el taller. Coloca, quita, cablea y deshace sobre el grafo de `modelo-vehiculo`,
// con la pieza candidata bajo el cursor o el dedo. En táctil, un toque corto no se confunde con girar la cámara.
import { Box3, Quaternion, Vector3 } from 'three';
import { esTelefono } from '../ui/clase-tamano';
import type { CambioForma } from '../catalogo/parametricas/forma';
import { construirEsculpido, PASO_LIBRE_M, PASO_PUNTO_M, textoChoque } from '../catalogo/parametricas/esculpido';
import { esParametrica, parametrosEfectivos, parametrosPorDefecto, rangosDe } from '../catalogo/parametricas/forma';
import type { Uid, Vec3 } from '../contratos/comunes';
import type { AccionesEntrada, BotonEntrada } from '../contratos/entrada';
import type { CambioStat, DiferenciaStats } from '../contratos/stats';
import type { Esculpido, GrafoVehiculo, Hueco, PiezaColocada } from '../contratos/vehiculo';
import { MAX_CORTES, MAX_HUECOS, MAX_PUNTOS_CONTROL, PUNTO_LIBRE } from '../contratos/vehiculo';
import { consumidoresConFuente, esConsumidor, esFuente } from '../energia/red';
import type { Escena } from '../render/escena';
import { diferenciaGrafos } from '../stats/calculo';
import type { BuscarDef, PuntoEnVehiculo } from '../vehiculo/geometria';
import { colliderEscalado, cuaternionDe, esculpidaDe, medidasLocales, masaKg, volumenM3 } from '../vehiculo/geometria';
import type { ModeloVehiculo } from '../vehiculo/modelo';
import { nuevoUid } from '../vehiculo/modelo';
import { desoldar, estaSoldada, evaluarSoldadura, miembrosDe, resumenDe, soldar } from '../vehiculo/soldadura';
import { PanelEsculpir } from '../ui/panel-esculpir';
import type { CampoHueco, EstadoEsculpir, Paso } from '../ui/panel-esculpir';
import { angulosCorte, normalCorte } from '../ui/panel-esculpir';
import { PanelForma } from '../ui/panel-forma';
import type { EstadoPanel } from '../ui/panel-forma';
import { PanelMotor } from '../ui/panel-motor';
import type { EstadoPanelMotor, MaterialElegido } from '../ui/panel-motor';
import { material as materialDe } from '../catalogo/materiales';
import type { Candidata } from './candidata';
import { candidataEnPunto, candidataEnSuelo, grafoCon, grafoConCable, grafoSin, puntoBajo, puntosLibres, tipoUnionPara } from './candidata';
import type { CandidataEncaje, ModoEncaje } from './encaje-superficie';
import { deslizarSobreCara, encajar, superficieBajoRayo, superficieDePunto } from './encaje-superficie';
import { fantasmaGemelo } from './simetria';
import { aristasConCentro, cambiarHueco, cortarConLinea, esculpidoActual, lugarEnPieza, moverPuntoEnConjunto, motivoNoEsculpible, ponerHueco, quitarHueco, quitarPunto, restablecerEsculpido, segmentosHueco, sumarPunto, sumarPuntoEn } from './esculpir';
import type { LugarEnPieza, ModoVecinas, ResultadoEsculpir } from './esculpir';
import { cambiarForma } from './forma';
import type { BarraMecanica, CambioConfig, CambioMecanica, CampoCilindro } from './motor';
import { BARRAS_MECANICA, cambiarMecanica, datosPorDentro, detonacionesDeGrafo, rangoDeBarra, tieneTanqueCableado } from './motor';
import { cambiarRueda, esRuedaAjustable, filasDeRueda, medidaActualDeRueda, mismaMedida, rangoDeRueda, type CampoRueda } from './rueda';
import { cambiarAjustePieza, filasAjustePieza, filasDeAjustePieza, grafoConPieza, marchaDePieza, tipoDeAjustePieza, type CampoAjustePieza } from './ajuste-pieza';
import { ajusteDe, cambiarCilindro, configuracionDe, evaluarMotor, filasDeMaterial, filasDeMotor, fijarNumeroDeCilindros, grafoConMaterial, grafoConMotor, opcionesDeMaterial, puedeElegirMaterial, tipoDeAjuste } from './motor';
import type { EjeGiro } from './giro';
import { EJES_GIRO, girarPieza, sumarGiro } from './giro';
import { candidataLibre } from './libre';
import { cambiarActuador, configuracionInicial, decimalesDeActuador, filasDeActuador, grafoConActuador, mismaConfiguracion, pasoDeActuador, rpmMaxDeActuador, tambienMueve, unidadPosicion, type CambioActuador, type CampoPosicion } from './actuador';
import type { ConfiguracionActuador, ConfiguracionRueda } from '../contratos/vehiculo';
import { configuracionDeActuador } from '../stats/mecanismo';
import { nombrePieza } from '../contratos/nombres';
import { comprobarNombrePieza } from '../vehiculo/nombres-pieza';
import { avisoDeActuador } from './carga-actuador';
import { EditorLogica } from '../ui/logica/editor-logica';
import { fijarContextoLogica } from '../ui/logica/contexto-logica';
import { unidadLogicaDeActuador } from '../contratos/logica';
import { nombresDePiezas } from '../contratos/nombres';
import { HerramientaUnir } from './herramienta-unir';
import { NOMBRE_UNION } from './unir';
import { bielaManivela } from './ejemplos-mecanismos';
import { reconocerMecanismos } from '../vehiculo/reconocer-mecanismos';
import { PanelUnir } from '../ui/panel-unir';
import { PanelBoceto, type EstadoPanelBoceto } from '../ui/panel-boceto';
import { ALTO_EXTRUIR_M, ejeDeVista, extruirBoceto, problemaDeBoceto } from './boceto';
import { vistaPorId } from '../render/vistas-taller';
import { conUnionesDeContacto, escalarGrupo, girarGrupo, grupoDe, moverGrupo, type ResultadoGrupo } from './grupo';
import { fijarMecanismosEnVivo, mecanismosEnVivo } from '../rendimiento/ajustes';
import { copiarPieza, textoCopia, type PiezaCopiada } from './copiar';
import { girarFrente, textoFrente, type SentidoFrente } from './frente';
import { BOTONES_VISTA } from '../contratos/entrada';
import type { IdVista } from '../render/vistas-taller';
import { cajaPieza, cajaVehiculo, normalizarGrados, puntosEnVehiculo } from '../vehiculo/geometria';
import type { AlmacenEnsambles, CalculoMontaje } from '../ensambles';
import { calcularMontaje, calcularMontajeEnSuperficie, conPuntosMontaje, esSalidaDeGiro, guardarEnsamble, indicePunto, montarEnVacio } from '../ensambles';
import type { EnsambleGuardado, PuntoMontaje } from '../contratos/ensambles';
import { HojaGuardarEnsamble, HojaMontarEnsamble, PaletaEnsambles, type EstadoHojaGuardar, type PuntoHoja } from '../ui/biblioteca-ensambles';
import type { EjeEnPantalla, EjeGizmo, EstadoGizmo, SuperficieBajoPuntero, HerramientaTaller, Seleccion, IdAccionSeleccion, IdAsa, PestanaConectar, PestanaHerramienta, PestanaModelar } from '../contratos/seleccion';
import { BOTONES_TALLER_F9, GIRO_GRUPO_MAX_GRADOS, GIRO_GRUPO_MIN_GRADOS, PASO_MOVER_GRUPO_POR_DEFECTO_M, acotarPasoMoverM, asaPorId, piezasDe } from '../contratos/seleccion';
import { EditorSeleccion, seleccionDePiezas, type ResultadoAccion } from './seleccion';
import { EditorGizmo, cantidadDePuntero } from './gizmo';

/** Boceto deja de ser herramienta (F9, `Herramientas.md`): es la primera pieza del catálogo. Elegir esta «pieza» abre su hoja como la herramienta de antes. */
export const ID_PIEZA_BOCETO = 'boceto';

/** La hoja de antes (sus paneles) que abre cada herramienta y pestaña del taller unificado. */
export function herramientaViejaDe(h: HerramientaTaller | null, pestana: PestanaHerramienta | null): 'forma' | 'esculpir' | 'unir' | 'soldar' | 'cable' | 'ajustar' | null {
  if (h === 'ajustar') return 'ajustar';
  if (h === 'modelar') return pestana === 'puntos' || pestana === 'huecos' ? 'esculpir' : 'forma';
  if (h === 'conectar') return pestana === 'soldar' ? 'soldar' : pestana === 'cable' ? 'cable' : 'unir';
  return null;
}
const VIEJAS_DEL_TALLER_F9 = new Set(['forma', 'esculpir', 'unir', 'soldar', 'cable', 'ajustar']);

/**
 * La hoja de antes que está abierta (sus paneles y lo que hace el toque). Interna del taller desde el cierre de la tanda 3 de F9: fuera solo se ve
 * `HerramientaTaller` (selección, `src/contratos/seleccion.ts`) y la pieza en la mano (`PiezaEnMano`). Quitar y Mover dejaron de ser herramientas:
 * Quitar es una acción de la barra y Mover es el gizmo. `copia`: la pieza viene del portapapeles (BL-VR-4) con su forma, escultura, material y ajustes.
 */
type HojaDeAntes = { tipo: 'pieza'; id: string; copia?: PiezaCopiada } | { tipo: 'cable' } | { tipo: 'forma' } | { tipo: 'soldar' } | { tipo: 'esculpir' } | { tipo: 'ajustar' } | { tipo: 'unir' } | { tipo: 'boceto' } | null;

/** Lo que la paleta tiene en la mano: una pieza del catálogo (Boceto es la pieza `boceto`), o nada. Lo marca la interfaz. */
export type PiezaEnMano = { tipo: 'pieza'; id: string } | null;

export interface VistaPrevia {
  titulo: string;
  diferencia: DiferenciaStats;
  valida: boolean;
  motivo?: string;
  /** En táctil la candidata espera a que se confirme con el botón «Colocar». */
  pideConfirmar: boolean;
  /** Texto del botón de confirmar, si no es el de siempre («Colocar», «Quitar», «Cablear»). */
  etiquetaConfirmar?: string;
  /** Línea de ayuda que reemplaza a «Clic para aplicar». */
  ayuda?: string;
  /** Una nota que no impide aplicar (valor recortado, piezas que se corrieron…). */
  nota?: string;
}

export interface OyentesTaller {
  alCambiarGrafo(g: GrafoVehiculo): void;
  alVistaPrevia(v: VistaPrevia | null): void;
  alAviso(texto: string): void;
  /** Lo que la paleta tiene en la mano cambió (una pieza para colocar, Boceto, o nada): la interfaz marca su botón. */
  alCambiarPiezaEnMano(p: PiezaEnMano): void;
  /** Un botón de la interfaz que pasa por las acciones abstractas (`entrada-controles`): el giro con toque. */
  alPulsarAccion?(accion: BotonEntrada): void;
}

const ACCION_DE_EJE: Record<EjeGiro, BotonEntrada> = { x: 'rotarX', y: 'rotarY', z: 'rotarZ' };

/** El botón de cada vista exacta (BL-VR-4), en el orden de `BOTONES_VISTA`. */
const VISTA_DE_BOTON: readonly IdVista[] = ['frente', 'atras', 'izquierda', 'derecha', 'arriba', 'abajo'];

const MOVIMIENTO_TOQUE_PX = 8;
const DURACION_TOQUE_MS = 350;

/**
 * BL-T11-DEUDA (`EncajeSuperficie.md` ES3): qué queda elegido después de colocar: la pieza que se puso (no su gemela del espejo), si está en el grafo (un
 * filtro como el del espejo pudo no dejarla). Elegir no es un paso de deshacer. Pura.
 */
export function eleccionTrasColocar(grafo: GrafoVehiculo, uid: Uid): Seleccion | null {
  return grafo.piezas.some((p) => p.uid === uid) ? { tipo: 'pieza', pieza: uid } : null;
}

export class Taller {
  private herramienta: HojaDeAntes = null;
  private candidata: Candidata | null = null;
  private origenCable: Uid | null = null;
  private destinoCable: Uid | null = null;
  private indicePunto = -1;
  /** Giro extra de la candidata: X, Y, Z en grados (pasos de 15°). En libre es el giro absoluto de la pieza. */
  private giroCandidata: Vec3 = [0, 0, 0];
  private eje: EjeGiro = 'y';
  private libre = false;
  /**
   * F10 (D-90, `EncajeSuperficie.md`): cómo se apoya la pieza que se coloca o se pega. «superficie» (por defecto): en la cara real bajo el puntero, orientada
   * por su normal y unida en ese punto (o en el punto fijo de la cara si queda a menos de `IMAN_PUNTO_FIJO_M`); «grilla»: como F9 (puntos fijos y grilla).
   * Vive en la sesión. Mantener `sinGrilla` (Alt) lleva a la grilla mientras se mantiene.
   */
  private encaje: ModoEncaje = 'superficie';
  private altGrilla = false;
  /** F10 (D-92): el modo espejo está encendido (lo lleva `src/main.ts`): al colocar se ve el fantasma gemelo del otro lado. */
  private espejo = false;
  /** La superficie bajo el puntero de la última candidata con encaje (para girar sobre la normal y deslizar con las flechas). */
  private superficie: SuperficieBajoPuntero | null = null;
  /** Giro de la candidata sobre la normal de la cara, en grados (pasos de 15°, R y Mayús + R). */
  private giroNormal = 0;
  /** BL-MOD parte 4: paso del imán al colocar libre, en m (0 = exacto). */
  private pasoLibreM = 0;
  /** F9: la selección única del taller (nada, pieza, punto, grupo, varias), sus herramientas y sus acciones. La lee la barra; solo el editor la escribe. */
  readonly sel: EditorSeleccion;
  /** F9: el gizmo de transformación unificado (mover, girar, estirar). */
  readonly gizmo: EditorGizmo;
  /** Cómo se ven los ejes del mundo en la pantalla (lo da la escena; lo engancha el cierre): para que las flechas muevan por el eje que se ve. */
  private ejesPantalla: (() => Record<EjeGizmo, EjeEnPantalla>) | null = null;
  /** Mientras la selección abre o cierra una herramienta de antes: no se suelta lo elegido ni se reinicia Unir. */
  private desdeSeleccion = false;
  private sincronizandoSeleccion = false;
  private ultimoApunte: { impacto: { pieza: Uid; punto: Vector3; normal: Vector3 } | null; suelo: Vector3 | null } | null = null;
  private readonly panel: PanelForma;
  private readonly panelEsc: PanelEsculpir;
  // — unir (BL-MEC): bisagra, corredera o rótula entre dos piezas ya puestas —
  private get unirH(): HerramientaUnir {
    return this.sel.unir;
  }
  private readonly panelUnir: PanelUnir;
  /** BL-MOD parte 8: «Boceto», dibujar un contorno en una vista exacta y extruirlo. */
  private readonly panelBoceto: PanelBoceto;
  private puntosBoceto: Vec3[] = [];
  private vistaBoceto: IdVista | null = null;
  private pasoBocetoM = 0.05;
  private altoBocetoM: number = ALTO_EXTRUIR_M.porDefecto;
  /** Cuánto se mueve lo unido o varias con las flechas y con cada paso del asa, en m (BL-T10-PASOS: «Más» · Mover de a). En la sesión, no en el plano. */
  private pasoGrupoM: number = PASO_MOVER_GRUPO_POR_DEFECTO_M;
  private pasoGiroGrupo = 15;
  private readonly panelMotor: PanelMotor;
  private readonly editorLogica: EditorLogica;
  /** Quien espera el próximo toque sobre una pieza (el editor de lógica, al elegir la salida de una regla), o null. */
  private pedidoPieza: ((uid: Uid | null) => void) | null = null;
  // — ajustar (panel del motor y del material, D-31 a D-33) —
  /** El cilindro del motor que se está ajustando (0 es el primero). */
  private cilindroSel = 0;
  /** El motor que se está arrastrando (aún sin aplicar). */
  private previaMotor: CambioConfig | null = null;
  /** F6 (`PanelMotor.md`): la pestaña del motor que se ve, la barra que se arrastra (vista previa) y el último recorte avisado. */
  private pestanaMotor: 'cilindros' | 'por-dentro' = 'cilindros';
  private previaMecanica: CambioMecanica | null = null;
  private recorteMecanica: string | null = null;
  /** Lo recortado al abrir el último plano, por pieza (se olvida al mover una barra de esa pieza). */
  private recortesAlCargar = new Map<Uid, string>();
  /** El material que el cursor o el foco están mirando, y el que un dedo tocó una vez (espera confirmación). */
  private materialMirado: MaterialElegido | null = null;
  private materialPendiente: MaterialElegido | null = null;
  /** La configuración del mecanismo que el deslizador está moviendo (aún sin aplicar). */
  private previaActuador: ConfiguracionActuador | null = null;
  /** La medida de la rueda que el deslizador está moviendo (aún sin aplicar). */
  private previaRueda: ConfiguracionRueda | null = null;
  /** F6 (cierre de la tanda 3): la pieza cilindro o escape con el valor que se arrastra (vista previa), y el último recorte avisado. */
  private previaAjuste: PiezaColocada | null = null;
  private avisoAjuste: string | null = null;
  /** La pieza elegida tal como estaba en la última pintada del panel, y las filas ▲▼ de lo último que le cambió (aplicar, deshacer o rehacer). */
  private piezaVista: PiezaColocada | null = null;
  private filasUltimas: CambioStat[] | null = null;
  // — esculpir (`esculpido-piezas`) —
  private huecoSel: string | null = null;
  private modoSumar = false;
  /** BL-MOD: qué hacen las piezas unidas al esculpir. */
  private vecinas: ModoVecinas = 'apoyar';
  private paso: Paso = 'grilla';
  /** Masa y volumen de antes del último gesto, para los ▲▼ del panel. */
  private referencia: { masaKg: number; volumenM3: number } | null = null;
  /** El resultado de lo que se está arrastrando (aún sin aplicar). */
  private previaEsc: ResultadoEsculpir | null = null;
  private arrastre: { tipo: 'punto'; id: string; pointerId: number; x: number; y: number; movido: boolean; base: GrafoVehiculo; origenMundo: Vec3; desfase: Vec3 } | { tipo: 'marca'; arista: [string, string]; pointerId: number; x: number; y: number; movido: boolean } | { tipo: 'linea'; pointerId: number; x: number; y: number; movido: boolean; desde: Vec3; hasta: Vec3; vista: Vec3; base: GrafoVehiculo } | null = null;
  /** BL-MOD parte 3: «Cortar con línea» activo. */
  private modoLinea = false;
  private activo = true;
  private ultimoTipoPuntero: string = 'mouse';
  private abajo: { x: number; y: number; t: number; id: number } | null = null;
  private punteros = new Set<number>();
  private versionGrafo = 0;
  // ——— Ensambles (F6, D-48): la biblioteca, la pestaña de la paleta y las hojas de guardar y montar ———
  private ensambles: AlmacenEnsambles | null = null;
  private paletaEns: PaletaEnsambles | null = null;
  private hojaGuardar: HojaGuardarEnsamble | null = null;
  private hojaMontar: HojaMontarEnsamble | null = null;
  /** Montando un ensamble: cuál, por qué punto suyo, el giro (−15/+15) y lo calculado en el punto apuntado. */
  private montando: {
    ensamble: EnsambleGuardado;
    montaje: number;
    giro: number;
    previa: CalculoMontaje | null;
    donde: { pieza: Uid; punto: number } | null;
    /** F10 (cierre de la tanda 6, D-90/D-94): la cara real bajo el puntero, para una pieza de «Mis piezas» (se apoya como una pieza base). */
    sup?: SuperficieBajoPuntero | null;
  } | null = null;
  /** Guardando un ensamble: el borrador (sin guardar todavía), si se está eligiendo un punto en la escena, y el nombre escrito. */
  private guardando: { borrador: EnsambleGuardado; eligiendoPunto: boolean; nombre: string; usado: boolean; reemplaza: { id: string; creado: string } | null } | null = null;
  /** La pieza copiada con Ctrl+C o «Copiar» (BL-VR-4); se pega como candidata. F9: vive en la selección (Más · Copiar). */
  private get portapapeles(): PiezaCopiada | null {
    return this.sel.portapapeles;
  }
  private set portapapeles(c: PiezaCopiada | null) {
    this.sel.ponerCopia(c);
  }
  /** Lo elegido como lista de piezas (como antes de F9): se lee y se escribe sobre la selección única. Escribir la misma lista no cambia un punto ni un grupo. */
  private get seleccion(): Uid[] {
    return piezasDe(this.sel.seleccion);
  }
  private set seleccion(uids: Uid[]) {
    const ahora = this.seleccion;
    if (uids.length === ahora.length && uids.every((u, i) => u === ahora[i])) return;
    this.sel.elegir(seleccionDePiezas(uids));
  }
  /** El punto elegido vive solo en la selección (F9), no en Esculpir. */
  private get puntoSel(): string | null {
    const s = this.sel.seleccion;
    return s.tipo === 'punto' ? s.punto : null;
  }
  private set puntoSel(id: string | null) {
    const s = this.sel.seleccion;
    if (id) {
      const uid = this.seleccion[0];
      if (uid) this.sel.elegirPunto(uid, id);
    } else if (s.tipo === 'punto' && !this.desdeSeleccion) this.sel.elegir({ tipo: 'pieza', pieza: s.pieza });
  }
  /** Dónde estuvo el cursor del ratón la última vez, para copiar o enfocar la pieza que está debajo sin elegirla. */
  private ultimoCursor: { x: number; y: number } | null = null;
  private firmaEscena = '';
  private firmaPuntos = '';

  constructor(
    private readonly modelo: ModeloVehiculo,
    private readonly def: BuscarDef,
    private readonly escena: Escena,
    private readonly oyentes: OyentesTaller,
  ) {
    this.sel = new EditorSeleccion(modelo, def, {
      alCambiar: () => this.alCambiarSeleccion(),
      encuadrar: () => this.enfocar(),
      guardarEnsamble: () => void this.abrirGuardarEnsamble(),
      pegar: () => this.pegar(),
    });
    this.gizmo = new EditorGizmo(modelo, def, this.sel, {
      pasoGrupoM: () => this.pasoGrupoM,
      pasoGiroGrupoGrados: () => this.pasoGiroGrupo,
      pasoPuntoM: () => (this.paso === 'libre' ? PASO_LIBRE_M : PASO_PUNTO_M),
      vecinas: () => this.vecinas,
      colocando: () => (this.herramienta?.tipo === 'pieza' && this.candidata ? { pivote: [...this.candidata.pieza.posicion] as Vec3 } : null),
      girarColocar: (eje, grados) => {
        this.eje = eje;
        const pasos = Math.round(grados / 15);
        for (let i = 0; i < Math.abs(pasos); i++) this.girarPor(pasos > 0 ? 1 : -1);
      },
      alPrevia: (p) => this.previaGizmo(p),
    });
    const lienzo = escena.lienzo;
    lienzo.addEventListener('pointerdown', (e) => this.alBajar(e));
    lienzo.addEventListener('pointermove', (e) => this.alMover(e));
    lienzo.addEventListener('pointerup', (e) => this.alSubir(e));
    lienzo.addEventListener('pointercancel', (e) => {
      this.punteros.delete(e.pointerId);
      this.abajo = null;
    });
    lienzo.addEventListener('pointerleave', () => {
      if (this.ultimoTipoPuntero === 'mouse') this.limpiarCandidata();
    });
    // Los puntos de control se agarran antes que la cámara: en la fase de captura del contenedor, para que la órbita no gire con ellos.
    const contenedor = lienzo.parentElement ?? lienzo;
    contenedor.addEventListener('pointerdown', (e) => this.alBajarControl(e as PointerEvent), true);
    contenedor.addEventListener('pointermove', (e) => this.alMoverControl(e as PointerEvent), true);
    contenedor.addEventListener('pointerup', (e) => this.alSubirControl(e as PointerEvent), true);
    contenedor.addEventListener('pointercancel', (e) => this.alCancelarControl(e as PointerEvent), true);
    this.panelUnir = new PanelUnir(escena.lienzo.parentElement ?? document.body, {
      fijarTipo: (t) => (this.unirH.fijarTipo(t), this.sincronizarUnir()),
      fijarEje: (e) => (this.unirH.fijarEje(e), this.sincronizarUnir()),
      empujarRecorrido: (extremo, sentido) => (this.unirH.empujarRecorrido(extremo, sentido), this.sincronizarUnir()),
      unir: () => this.confirmarUnir(),
      quitar: () => this.quitarUnion(),
      deNuevo: () => (this.unirH.reiniciar(), this.sincronizarUnir()),
      cargarEjemplo: () => {
        // BL-MEC parte 3: «Mi primera biela» reemplaza el vehículo en un solo paso de deshacer.
        this.modelo.aplicarCambio(bielaManivela(this.def));
        this.unirH.reiniciar();
        this.oyentes.alAviso('Ejemplo «Mi primera biela» cargado. Deshacer vuelve a tu vehículo. Pruébalo en el banco y pulsa 1.');
        this.sincronizarUnir();
      },
      fijarEnVivo: (si) => {
        fijarMecanismosEnVivo(si);
        this.oyentes.alAviso(si ? 'Mecanismos en vivo: lo que unes también se mueve al probar el vehículo. Pide una computadora potente.' : 'Mecanismos solo en el banco: en el vehículo cuentan rígidos.');
        this.sincronizarUnir();
      },
    });
    this.panelBoceto = new PanelBoceto(escena.lienzo.parentElement ?? document.body, {
      ponerVista: (id) => this.ponerVista(id),
      elegirPaso: (m) => ((this.pasoBocetoM = m), this.sincronizarPanel()),
      empujarAlto: (s) => {
        const paso = Math.max(this.pasoBocetoM, ALTO_EXTRUIR_M.min);
        this.altoBocetoM = Math.min(ALTO_EXTRUIR_M.max, Math.max(ALTO_EXTRUIR_M.min, Math.round((this.altoBocetoM + s * paso) * 100) / 100));
        this.sincronizarPanel();
      },
      quitarUltimo: () => (this.puntosBoceto.pop(), this.sincronizarPanel()),
      borrar: () => ((this.puntosBoceto = []), this.sincronizarPanel()),
      extruir: () => this.extruir(),
    });
    this.panelEsc = new PanelEsculpir(escena.lienzo.parentElement ?? document.body, {
      elegirPaso: (p) => ((this.paso = p), this.sincronizarPanel()),
      alternarSumar: () => ((this.modoSumar = !this.modoSumar), this.sincronizarPanel()),
      elegirVecinas: (v) => ((this.vecinas = v), this.sincronizarPanel()),
      elegirPunto: (id) => ((this.puntoSel = id), (this.modoSumar = false), this.sincronizarPanel()),
      empujarPunto: (eje, sentido) => this.empujarPunto(eje, sentido),
      quitarPunto: () => this.quitarPuntoElegido(),
      sumarHueco: (tipo) => this.sumarHueco(tipo),
      elegirHueco: (id) => ((this.huecoSel = id), this.sincronizarPanel()),
      empujarHueco: (campo, sentido) => this.empujarHueco(campo, sentido),
      ejeHueco: (eje) => this.cambiarHuecoElegido({ eje }),
      quitarHueco: () => this.quitarHuecoElegido(),
      alternarLinea: () => ((this.modoLinea = !this.modoLinea), (this.modoSumar = false), this.sincronizarPanel()),
      invertirCorte: () => this.invertirCorte(),
      restablecer: () => this.restablecerEscultura(),
    });
    this.panel = new PanelForma(escena.lienzo.parentElement ?? document.body, {
      elegirEje: (e) => this.elegirEje(e),
      girar: (sentido) => (sentido === 1 && this.oyentes.alPulsarAccion ? this.oyentes.alPulsarAccion(ACCION_DE_EJE[this.eje]) : this.girarPor(sentido)),
      fijarLibre: (si) => this.fijarLibre(si),
      ponerEncaje: (m) => this.ponerEncaje(m),
      alternarEspejo: () => void this.aplicarAccion('espejo'),
      elegirPasoLibre: (m) => {
        this.pasoLibreM = m;
        const h = this.herramienta;
        if (h?.tipo === 'pieza' && this.libre) this.fijarCandidata(this.candidataLibreAhora(h.id));
        this.sincronizarPanel();
      },
      previsualizarForma: (c) => this.previsualizarForma(c),
      aplicarForma: (c) => this.aplicarForma(c),
      avisar: (t) => this.oyentes.alAviso(t),
      cancelarPrevia: () => this.cancelarPrevia(),
      soldar: () => this.soldarSeleccion(),
      separar: () => this.separarSeleccion(),
      restablecerForma: () => this.restablecerForma(),
      elegirMaterial: (id) => this.aplicarMaterial(id === this.piezaElegida()?.d?.material ? 'fabrica' : (id as MaterialElegido)),
    });
    this.panelMotor = new PanelMotor(escena.lienzo.parentElement ?? document.body, {
      fijarCilindros: (n) => this.fijarCilindros(n),
      elegirPestanaMotor: (pm) => ((this.pestanaMotor = pm), (this.previaMecanica = null), (this.recorteMecanica = null), this.sincronizarPanel()),
      previsualizarMecanica: (b, v) => this.previsualizarMecanica(b, v),
      aplicarMecanica: (b, v) => this.aplicarMecanica(b, v),
      elegirCilindro: (i) => ((this.cilindroSel = i), (this.previaMotor = null), this.sincronizarPanel()),
      previsualizarCampo: (i, campo, valor) => this.previsualizarCampoMotor(i, campo, valor),
      aplicarCampo: (i, campo, valor) => this.aplicarCampoMotor(i, campo, valor),
      cancelarPrevia: () => ((this.previaMotor = null), this.sincronizarPanel()),
      verMaterial: (m) => ((this.materialMirado = m), this.sincronizarPanel()),
      elegirMaterial: (m, confirmar) => this.elegirMaterial(m, confirmar),
      aplicarMaterial: () => this.materialPendiente && this.aplicarMaterial(this.materialPendiente),
      fijarGrupo: (grupo) => this.aplicarActuador({ grupo }),
      fijarModo: (modo) => this.aplicarActuador({ modo }),
      previsualizarPosicion: (campo, valor) => this.previsualizarPosicion(campo, valor),
      aplicarPosicion: (campo, valor) => this.aplicarActuador({ [campo]: valor }),
      fijarGiro: (rpm) => this.aplicarActuador({ giroRpm: rpm }),
      anclarAlBanco: (si) => this.anclarAlBanco(si),
      previsualizarRueda: (campo, valor) => this.previsualizarRueda(campo, valor),
      aplicarRueda: (campo, valor) => this.aplicarRueda(campo, valor),
      previsualizarAjuste: (campo, valor) => this.previsualizarAjuste(campo, valor),
      aplicarAjuste: (campo, valor) => this.aplicarAjuste(campo, valor),
      comprobarNombre: (texto) => {
        const e = this.piezaElegida();
        if (!e) return 'Elige una pieza.';
        const r = comprobarNombrePieza(this.modelo.vista as GrafoVehiculo, e.p.uid, texto, this.def);
        return r.ok ? null : r.motivo;
      },
      fijarNombre: (texto) => {
        const e = this.piezaElegida();
        if (e) this.modelo.nombrarPieza(e.p.uid, texto, this.def);
      },
      reglaConPieza: () => void this.reglaConPieza(),
    });
    this.editorLogica = new EditorLogica(escena.lienzo.parentElement ?? document.body, modelo, def, {
      pedirPieza: (cb) => (this.pedidoPieza = cb),
      alAbrir: () => {
        // Una sola hoja a la vez: se suelta la herramienta que hubiera.
        if (this.herramienta !== null) this.elegir(null);
      },
      aPantalla: (uid) => {
        const p = this.modelo.vista.piezas.find((x) => x.uid === uid);
        return p ? this.escena.aPantalla(p.posicion) : null;
      },
    });
    // El monitor de la prueba pregunta aquí la lógica del vehículo y cómo se llaman sus piezas (la lógica no cambia al probar: D-11).
    fijarContextoLogica(() => {
      const g = this.modelo.vista as GrafoVehiculo;
      const nombres = nombresDePiezas(g, this.def);
      return {
        logica: g.logica ?? null,
        contexto: {
          nombre: (uid) => nombres.get(uid),
          unidad: (uid) => {
            const a = this.def(g.piezas.find((p) => p.uid === uid)?.tipo ?? '')?.actuador;
            return a ? unidadLogicaDeActuador(a.tipo) : '';
          },
          grupo: (uid) => g.piezas.find((p) => p.uid === uid)?.actuador?.grupo ?? null,
        },
      };
    });
    modelo.alCambiar(() => {
      this.versionGrafo++;
      // Una pieza elegida que ya no existe (deshacer, quitar, cargar un plano) deja de estar elegida: lo hace la selección (`seleccionValida`).
      this.registrarCambioAjuste();
      this.refrescar();
      this.oyentes.alCambiarGrafo(this.modelo.grafo);
      this.sincronizarPanel();
    });
  }

  // ——— F9: selección única, barra contextual y gizmo ———

  /** La herramienta y la pestaña de la selección la última vez que se miraron (para abrir o cerrar la herramienta de antes solo cuando cambian). */
  private herrSel: string = '';

  /** Cambió lo elegido o la herramienta de la selección: abre o cierra la herramienta de antes que le corresponde, y repinta. */
  private alCambiarSeleccion(): void {
    if (this.sincronizandoSeleccion) return;
    this.sincronizandoSeleccion = true;
    try {
      const clave = `${this.sel.herramienta ?? ''}/${this.sel.pestana ?? ''}`;
      if (clave !== this.herrSel) {
        this.herrSel = clave;
        const vieja = herramientaViejaDe(this.sel.herramienta, this.sel.pestana);
        const actual = this.herramienta?.tipo ?? null;
        if (vieja !== actual && (vieja !== null || (actual !== null && VIEJAS_DEL_TALLER_F9.has(actual)))) {
          this.desdeSeleccion = true;
          try {
            this.elegir(vieja ? ({ tipo: vieja } as HojaDeAntes) : null);
          } finally {
            this.desdeSeleccion = false;
          }
          if (vieja === 'unir') this.panelUnir.actualizar(this.unirH.estado(this.modelo.grafo, this.def), mecanismosEnVivo(), reconocerMecanismos(this.modelo.grafo, this.def));
        }
      }
      this.refrescar();
      this.sincronizarPanel();
    } finally {
      this.sincronizandoSeleccion = false;
    }
  }

  /** Aplica una acción de la barra contextual o de su menú «Más» por su `id` (`data-accion`); avisa lo hecho o el motivo. */
  aplicarAccion(id: IdAccionSeleccion): ResultadoAccion {
    const r = this.sel.aplicarAccion(id);
    if (!r.ok) this.oyentes.alAviso(r.motivo);
    else if (r.aviso) this.oyentes.alAviso(r.aviso);
    return r;
  }

  /** BL-T9-CIERRE (`Gizmo.md` G2): «Tamaño ×f» de lo unido o de varias, alrededor de su centro; un paso de deshacer. */
  tamanoSeleccion(factor: number): ResultadoAccion {
    const r = this.sel.escalar(factor);
    if (!r.ok) this.oyentes.alAviso(r.motivo);
    else this.oyentes.alAviso(r.aviso ?? `Tamaño ×${factor.toLocaleString('es-ES')}.`);
    return r;
  }

  /** El paso con que los anillos y R giran lo unido o varias (1–90°, D-49). */
  get pasoGiroGrupoGrados(): number {
    return this.pasoGiroGrupo;
  }

  ponerPasoGiroGrupo(grados: number): void {
    this.pasoGiroGrupo = Math.min(GIRO_GRUPO_MAX_GRADOS, Math.max(GIRO_GRUPO_MIN_GRADOS, Math.round(grados)));
    this.oyentes.alAviso(`Lo elegido gira de a ${this.pasoGiroGrupo}°.`);
  }

  /** Cuánto se mueve lo unido o varias con las flechas y el asa del gizmo, en m (0,01–10, por defecto 0,5). */
  get pasoMoverGrupoM(): number {
    return this.pasoGrupoM;
  }

  /**
   * «Más» · Mover de a: cambia el paso de mover lo unido o varias. Acepta un número o el texto del campo («1,3»); lo acota y redondea con `acotarPasoMoverM`
   * y lo avisa con su unidad. Devuelve el paso que quedó, o null si el texto no es un número (el paso no cambia y dice por qué).
   */
  ponerPasoMoverGrupo(pedido: number | string): number | null {
    const m = acotarPasoMoverM(pedido);
    if (m === null) {
      this.oyentes.alAviso('El paso de mover es un número en metros, de 0,01 a 10.');
      return null;
    }
    this.pasoGrupoM = m;
    this.oyentes.alAviso(`Lo elegido se mueve de a ${m.toLocaleString('es-ES')} m.`);
    return m;
  }

  /** Abre una herramienta del taller unificado (Modelar, Conectar, Ajustar) con su pestaña. */
  abrirHerramienta(h: HerramientaTaller, pestana?: PestanaHerramienta): ResultadoAccion {
    const r = this.sel.abrirHerramienta(h, pestana);
    if (!r.ok) this.oyentes.alAviso(r.motivo);
    return r;
  }

  elegirPestana(p: PestanaHerramienta): ResultadoAccion {
    const r = this.sel.elegirPestana(p);
    if (!r.ok) this.oyentes.alAviso(r.motivo);
    return r;
  }

  /**
   * Esc o «◀ Taller» (`subirNivel`): suelta un nivel — arrastre del gizmo → foco del gizmo → «Elegir más» → herramienta (o la herramienta de antes, la pieza en la
   * mano, montar o guardar un ensamble) → lo elegido. Devuelve false si no había nada que soltar (para que la prueba y el modo Vía lo usen).
   */
  subirNivel(): boolean {
    if (this.gizmo.pulsar('subirNivel')) return true;
    // F9 (cierre de la tanda 3): Lógica es una hoja más: Esc o «◀ Taller» la cierran antes que soltar lo elegido.
    if (this.editorLogica.estaAbierto) return (this.editorLogica.cerrar(), true);
    if (this.montando) return (this.cancelarMontaje(false), true);
    if (this.guardando) return (this.cerrarGuardar(), true);
    if (this.sel.eligiendoMas || this.sel.herramienta || this.sel.seleccion.tipo === 'punto') return this.sel.subirNivel() !== null;
    if (this.herramienta) return (this.elegir(null), true);
    return this.sel.subirNivel() !== null;
  }

  /**
   * «＋ Regla con esta pieza» (`PanelAjustar.md` v2, E9): cierra Ajustar (la pieza sigue elegida) y abre Lógica con una regla nueva cuyo objetivo ya es
   * la pieza elegida. Ahorra «⌖» y tocarla en la escena (tarea F del criterio 14 de F9).
   */
  reglaConPieza(): ResultadoAccion {
    const uid = this.sel.seleccion.tipo === 'pieza' ? this.sel.seleccion.pieza : null;
    if (!uid) return this.avisarNo('Elige una sola pieza para hacerle una regla.');
    this.sel.cerrarHerramienta();
    if (!this.editorLogica.reglaConPieza(uid)) return this.avisarNo('Esa pieza no recibe órdenes: elige una bisagra, un pistón, un motor, una rueda o un propulsor.');
    return { ok: true };
  }

  private avisarNo(motivo: string): ResultadoAccion {
    this.oyentes.alAviso(motivo);
    return { ok: false, motivo };
  }

  /** Renombrar desde la placa de lo elegido (vacío vuelve al nombre del catálogo). */
  renombrarElegida(texto: string): ResultadoAccion {
    const r = this.sel.renombrar(texto);
    if (!r.ok) this.oyentes.alAviso(r.motivo);
    return r;
  }

  /** El estado del gizmo para la escena (null sin nada elegido ni pieza en la mano). */
  estadoGizmo(): EstadoGizmo | null {
    // Con Conectar (Unir, Soldar, Cable) o Boceto abiertos el toque es de la hoja (las piezas y el giro, el origen y el destino del cable, los puntos
    // del contorno): el gizmo no se dibuja ni se agarra, así tocar el centro de una pieza no la mueve.
    const t = this.herramienta?.tipo;
    if (t === 'unir' || t === 'soldar' || t === 'cable' || t === 'boceto') return null;
    // BL-T11-DEUDA (ES3): con una pieza en la mano el gizmo es el de su fantasma; sin fantasma no se dibuja el de lo elegido (la pieza recién puesta),
    // así un toque para poner otra no agarra un asa de la de antes.
    if (t === 'pieza' && !this.candidata) return null;
    return this.activo ? this.gizmo.estado() : null;
  }

  /** La escena da cómo se ven los tres ejes del mundo (px por m y profundidad): las flechas mueven por el eje que se ve. */
  ponerProyeccionEjes(f: (() => Record<EjeGizmo, EjeEnPantalla>) | null): void {
    this.ejesPantalla = f;
  }

  /** El arrastre de un asa del gizmo (la escena dice qué asa hay bajo el puntero). false si no empieza: entonces el puntero es de la cámara. */
  empezarArrastreGizmo(asa: IdAsa): boolean {
    if (!this.activo) return false;
    return this.gizmo.empezarArrastre(asa);
  }

  /**
   * El puntero se movió durante el arrastre: `dx`, `dy` en px desde que empezó; para un anillo, dónde empezó y el centro del gizmo en pantalla. Sin la
   * proyección de la escena no se puede llevar a metros y no hace nada.
   */
  arrastrarGizmo(dx: number, dy: number, anillo?: { desde: [number, number]; pivote: [number, number] }): void {
    const e = this.gizmo.estado();
    const ejes = this.ejesPantalla?.();
    if (!e || !e.activa || !ejes) return;
    this.gizmo.arrastrar(cantidadDePuntero(asaPorId(e.activa), ejes, dx, dy, anillo));
  }

  soltarGizmo(): ResultadoAccion {
    const r = this.gizmo.soltar();
    if (!r.ok) this.oyentes.alAviso(r.motivo);
    else if (r.aviso) this.oyentes.alAviso(r.aviso);
    return r;
  }

  /** El dedo salió del marco o la pestaña perdió el foco: el arrastre se cancela (regla de los ejes a 0 de `CLAUDE.md`). */
  cancelarGizmo(): void {
    this.gizmo.cancelar();
  }

  /**
   * F10 (cierre de la tanda 5): la vista previa de otro editor (el modo técnico mientras se escribe): el fantasma de las piezas que cambian y la vista
   * previa ▲▼ con su título (la placa «Z: 1 000 → 1 250 mm»). null la quita.
   */
  previaExterna(p: { grafo: GrafoVehiculo; piezas: Uid[]; valida: boolean; titulo: string; motivo?: string } | null): void {
    if (!p) return this.previaGizmo(null);
    const piezas = p.grafo.piezas.filter((x) => p.piezas.includes(x.uid));
    this.escena.mostrarFantasmaGrupo(piezas, this.def, p.valida);
    const v: VistaPrevia = { titulo: p.titulo, diferencia: diferenciaGrafos(this.modelo.grafo, p.grafo, this.def), valida: p.valida, pideConfirmar: false, ayuda: 'Intro aplica · Esc deja el valor que estaba.' };
    if (p.motivo) v.motivo = p.motivo;
    this.oyentes.alVistaPrevia(v);
  }

  /** El grafo como quedaría con el arrastre del gizmo: fantasma de las piezas que se mueven y vista previa ▲▼. */
  private previaGizmo(p: { grafo: GrafoVehiculo; piezas: Uid[]; valida: boolean } | null): void {
    if (!p) {
      this.escena.mostrarFantasmaGrupo(null, this.def, true);
      this.oyentes.alVistaPrevia(null);
      return;
    }
    const piezas = p.grafo.piezas.filter((x) => p.piezas.includes(x.uid));
    this.escena.mostrarFantasmaGrupo(piezas, this.def, p.valida);
    const e = this.gizmo.estado();
    const v: VistaPrevia = { titulo: e?.lectura ?? 'Gizmo', diferencia: diferenciaGrafos(this.modelo.grafo, p.grafo, this.def), valida: p.valida, pideConfirmar: false, ayuda: p.valida ? 'Suelta para aplicar. Deshacer lo revierte.' : 'Al soltar vuelve a donde estaba.' };
    if (!p.valida && e?.arrastre?.motivo) v.motivo = e.arrastre.motivo;
    this.oyentes.alVistaPrevia(v);
  }

  /** Un botón de entrada del gizmo, de girar o de quitar con lo elegido y sin herramienta de antes abierta. true si lo usó. */
  private pulsarSeleccion(a: AccionesEntrada): boolean {
    if (this.sel.seleccion.tipo === 'nada' || this.montando || this.guardando) return false;
    const vieja = this.herramienta?.tipo ?? null;
    if (vieja === 'pieza' || vieja === 'boceto' || vieja === 'cable') return false;
    const ejes = this.ejesPantalla?.() ?? undefined;
    let uso = false;
    for (const b of BOTONES_TALLER_F9) {
      if (b === 'subirNivel' || !a.pulsados[b]) continue;
      const r = this.gizmo.pulsar(b, ejes);
      if (r) ((uso = true), r.ok ? r.aviso && this.oyentes.alAviso(r.aviso) : this.oyentes.alAviso(r.motivo));
    }
    // R, X, Y y Z giran lo elegido con el gizmo solo sin herramienta abierta (con Forma abierta siguen como antes).
    if (vieja === null) {
      for (const b of ['rotarX', 'rotarY', 'rotarZ', 'rotar'] as const) {
        if (!a.pulsados[b]) continue;
        const r = this.gizmo.pulsar(b, ejes);
        if (r) ((uso = true), r.ok ? r.aviso && this.oyentes.alAviso(r.aviso) : this.oyentes.alAviso(r.motivo));
        break;
      }
      if (a.pulsados.quitar) ((uso = true), this.aplicarAccion(this.sel.seleccion.tipo === 'punto' ? 'quitarPunto' : 'quitar'));
    }
    return uso;
  }

  /** Se cargó otro plano: el editor de lógica tira el borrador del vehículo anterior y vuelve a Botones. */
  /** `recortes`: por pieza, lo que se recortó de su mecánica al abrir el plano (criterio 4 de F6); «Por dentro» lo avisa al abrir esa pieza. */
  alCargarPlano(recortes: ReadonlyMap<Uid, string> = new Map()): void {
    this.editorLogica.alCargarPlano();
    this.recortesAlCargar = new Map(recortes);
  }

  activar(si: boolean): void {
    this.activo = si;
    if (!si) {
      this.editorLogica.cerrar();
      this.limpiarCandidata();
      // Al probar el vehículo los paneles de ajustes se cierran (no quedan encima de los controles); `refrescar` los reabre al volver.
      this.panelEsc.actualizar(null);
      this.panelUnir.actualizar(null);
      this.panelBoceto.actualizar(null);
      this.panelMotor.actualizar({ ...this.estadoAjustar(), abierto: false });
    }
  }

  /** La paleta toma una pieza para colocar (Boceto abre su hoja) o la suelta (null). */
  tomarPieza(id: string | null): void {
    this.elegir(id ? { tipo: 'pieza', id } : null);
  }

  /** «Cancelar» de la vista previa: la candidata se va y la hoja abierta sigue. */
  cancelarVistaPrevia(): void {
    this.elegir(this.herramienta);
  }

  /** Cierra la hoja de antes que esté abierta y suelta lo elegido (al entrar al modo Vía). */
  soltarTodo(): void {
    this.elegir(null);
    this.sel.elegir({ tipo: 'nada' });
  }

  /** ¿Hay una hoja abierta (colocar, Boceto, Forma, Puntos, Unir…)? Sin ella, tocar una pieza con una capa encendida abre su detalle. */
  get hayHojaAbierta(): boolean {
    return this.herramienta !== null;
  }

  private elegir(hPedida: HojaDeAntes): void {
    // F9: Boceto es la primera pieza del catálogo; elegirla abre su hoja (la herramienta de antes).
    const h: HojaDeAntes = hPedida?.tipo === 'pieza' && hPedida.id === ID_PIEZA_BOCETO && !hPedida.copia ? { tipo: 'boceto' } : hPedida;
    if (this.guardando) this.cerrarGuardar();
    if (this.montando) this.cancelarMontaje(false);
    this.herramienta = h;
    this.origenCable = null;
    this.indicePunto = -1;
    this.giroCandidata = [0, 0, 0];
    this.giroNormal = 0;
    this.superficie = null;
    if (!this.desdeSeleccion) {
      this.seleccion = [];
      this.unirH.reiniciar();
    }
    this.reiniciarEsculpir();
    this.reiniciarAjustar();
    this.ultimoApunte = null;
    this.limpiarCandidata();
    this.oyentes.alCambiarPiezaEnMano(h?.tipo === 'pieza' ? { tipo: 'pieza', id: h.id } : h?.tipo === 'boceto' ? { tipo: 'pieza', id: ID_PIEZA_BOCETO } : null);
    this.refrescar();
    this.sincronizarPanel();
  }

  refrescar(): void {
    const g = this.modelo.vista;
    // Solo se reconstruye lo que cambió: mover el cursor no debe rehacer todas las mallas.
    // El lado móvil de un actuador se ve en su posición de reposo salvo al colocar, cablear, quitar, soldar o esculpir: ahí todo se mide sobre la pieza como se armó.
    const tipoHerramienta = this.herramienta?.tipo;
    const verReposo = !tipoHerramienta || tipoHerramienta === 'ajustar' || tipoHerramienta === 'forma';
    const firma = [this.versionGrafo, this.origenCable, this.destinoCable, this.seleccion.join(','), verReposo, g.anclaBanco ?? ''].join('|');
    if (firma !== this.firmaEscena) {
      this.firmaEscena = firma;
      const conFuente = consumidoresConFuente(g, this.def);
      const sinEnergia = g.piezas.filter((p) => esConsumidor(p.tipo, this.def) && !conFuente.has(p.uid)).map((p) => p.uid);
      this.escena.construirTaller(this.modelo.grafo, this.def, {
        sueltas: this.modelo.sueltas(),
        sinEnergia,
        faltantes: g.piezas.filter((p) => !this.def(p.tipo)).map((p) => p.uid),
        aQuitar: null,
        origenCable: this.origenCable,
        resaltada: this.destinoCable,
        seleccion: this.seleccion,
        reposo: verReposo,
        ancla: g.anclaBanco ?? null,
      });
    }
    const obj = this.candidata?.objetivo ?? null;
    const firmaP = [this.versionGrafo, this.herramienta?.tipo ?? '', obj ? `${obj.pieza}/${obj.punto}` : '', this.montando ? 'montando' : ''].join('|');
    if (firmaP !== this.firmaPuntos) {
      this.firmaPuntos = firmaP;
      const libres = this.herramienta?.tipo === 'pieza' || this.montando ? puntosLibres(g as GrafoVehiculo, this.def) : [];
      this.escena.mostrarPuntos(libres, obj ? (libres.find((p) => p.pieza === obj.pieza && p.id === obj.punto)?.posicion ?? null) : null);
    }
  }

  private limpiarCandidata(): void {
    const habia = this.candidata || this.destinoCable;
    this.candidata = null;
    this.destinoCable = null;
    this.escena.mostrarFantasma(null, undefined, false);
    this.oyentes.alVistaPrevia(null);
    if (habia) this.refrescar();
  }

  // ——— Puntero ———

  private alBajar(e: PointerEvent): void {
    this.punteros.add(e.pointerId);
    // Un dedo que arrastra un asa del gizmo no es un toque (la escena empieza el arrastre antes).
    if (this.gizmo.arrastrando) return void (this.abajo = null);
    this.ultimoTipoPuntero = e.pointerType;
    this.abajo = this.punteros.size === 1 ? { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId } : null;
  }

  private alMover(e: PointerEvent): void {
    this.ultimoTipoPuntero = e.pointerType;
    if (e.pointerType === 'mouse') this.ultimoCursor = { x: e.clientX, y: e.clientY };
    if (!this.activo || e.pointerType !== 'mouse' || this.punteros.size > 0) return;
    if (this.montando) return this.apuntarMontaje(e.clientX, e.clientY);
    this.apuntar(e.clientX, e.clientY);
  }

  private alSubir(e: PointerEvent): void {
    this.punteros.delete(e.pointerId);
    const a = this.abajo;
    this.abajo = null;
    if (!this.activo || !a || a.id !== e.pointerId) return;
    const movido = Math.hypot(e.clientX - a.x, e.clientY - a.y);
    const duro = performance.now() - a.t;
    // Si fue arrastre (girar la cámara) o fue largo, es ambiguo: no se coloca nada.
    if (movido > MOVIMIENTO_TOQUE_PX || duro > DURACION_TOQUE_MS) return;
    // El editor de lógica pidió una pieza (la salida de una regla): este toque es suyo y no cambia el vehículo.
    if (this.pedidoPieza) {
      const imp = this.escena.raycastPiezas(e.clientX, e.clientY);
      this.pedidoPieza(imp?.pieza ?? null);
      return;
    }
    // F6: montar un ensamble (un clic monta si encaja; un toque muestra dónde y se monta con «Montar») y «+ Punto» al guardarlo.
    if (this.montando) {
      this.apuntarMontaje(e.clientX, e.clientY);
      if (e.pointerType === 'mouse') this.montarEnsambleAhora();
      return;
    }
    if (this.guardando?.eligiendoPunto) return this.tocarPuntoEnsamble(e.clientX, e.clientY);
    if (this.herramienta?.tipo === 'boceto') return this.tocarBoceto(e.clientX, e.clientY);
    if (this.herramienta?.tipo === 'unir') {
      // BL-MEC: elegir las piezas y el giro no cambia el vehículo; se aplica con «Unir» o Enter.
      const imp = this.escena.raycastPiezas(e.clientX, e.clientY);
      // F9: Conectar abierto desde una pieza elegida (sin base todavía): tocar otra pieza las une como en «Unir» de la barra, con la elegida de base.
      const s = this.sel.seleccion;
      if (imp && !this.unirH.tieneBase && s.tipo === 'pieza' && imp.pieza !== s.pieza) {
        // BL-T9-CIERRE (BL-F9-VIVO 5): con una B que ya está unida a la A no se suelta nada: se dice por qué y la A sigue elegida con Conectar abierto.
        const g = this.modelo.grafo;
        const ya = g.uniones.find((u) => (u.a.pieza === s.pieza && u.b.pieza === imp.pieza) || (u.a.pieza === imp.pieza && u.b.pieza === s.pieza));
        if (ya) {
          this.oyentes.alAviso(`${nombrePieza(g, s.pieza, this.def)} y ${nombrePieza(g, imp.pieza, this.def)} ya están unidas: toca otra pieza para unirla a ${nombrePieza(g, s.pieza, this.def)}.`);
          this.sincronizarUnir();
          return;
        }
        this.sel.elegir({ tipo: 'varias', piezas: [s.pieza, imp.pieza] });
        const r = this.aplicarAccion('unir');
        if (!r.ok) {
          // No se pudo preparar la unión (el motivo ya se avisó): vuelve la A sola con Conectar abierto.
          this.sel.elegir({ tipo: 'pieza', pieza: s.pieza });
          this.sel.abrirHerramienta('conectar', 'unir');
        }
        this.sincronizarUnir();
        return;
      }
      this.unirH.tocar(this.modelo.grafo, this.def, imp);
      this.sincronizarUnir();
      return;
    }
    if (this.herramienta?.tipo === 'forma' || this.herramienta?.tipo === 'soldar' || this.herramienta?.tipo === 'esculpir' || this.herramienta?.tipo === 'ajustar') {
      // Elegir piezas no cambia el vehículo: se aplica con el primer toque o clic, también en táctil.
      this.tocarSeleccion(e.clientX, e.clientY);
      return;
    }
    if (!this.herramienta) {
      // F9: sin herramienta, un toque corto elige la pieza (Mayús + clic o «Elegir más» la suman); en el suelo vacío suelta la selección.
      const imp = this.escena.raycastPiezas(e.clientX, e.clientY);
      this.sel.tocarPieza(imp?.pieza ?? null, { sumar: e.shiftKey });
      if (imp) this.escena.enfocar(this.cajaDe(this.seleccion), false);
      return;
    }
    if (e.pointerType === 'mouse') {
      this.apuntar(e.clientX, e.clientY);
      this.aplicar('raton');
      return;
    }
    // Táctil: un toque muestra la candidata y su vista previa; se confirma con «Colocar» o tocando lo mismo otra vez.
    // Elegir la fuente de un cable no cambia el vehículo: se aplica con el primer toque.
    const antes = this.claveCandidata();
    this.apuntar(e.clientX, e.clientY);
    if (this.herramienta?.tipo === 'cable' && !this.origenCable && this.destinoCable) return this.aplicar('toque');
    if (antes !== null && antes === this.claveCandidata()) this.aplicar('toque');
  }

  private claveCandidata(): string | null {
    if (this.candidata) return `${this.candidata.pieza.tipo}@${this.candidata.pieza.posicion.join(',')}`;
    if (this.destinoCable) return `cable@${this.destinoCable}`;
    return null;
  }

  /** Calcula la candidata en ese punto de la pantalla y su vista previa. */
  apuntar(x: number, y: number): void {
    const h = this.herramienta;
    if (!h) return;
    const g = this.modelo.grafo;
    const imp = this.escena.raycastPiezas(x, y);
    if (h.tipo === 'cable') {
      this.fijarDestinoCable(imp?.pieza ?? null);
      return;
    }
    if (h.tipo !== 'pieza') return;
    let c: Candidata | null = null;
    if (this.libre) {
      const suelo = g.piezas.length === 0 ? this.escena.raycastSuelo(x, y) : null;
      this.ultimoApunte = { impacto: imp ? { pieza: imp.pieza, punto: imp.punto, normal: imp.normal } : null, suelo };
      c = this.candidataLibreAhora(h.id);
    } else if (imp) {
      if (this.encajeActivo()) {
        // F10 (D-90): la cara real bajo el puntero (malla esculpida o cortada, no la caja).
        const sup = superficieBajoRayo(g, this.def, this.escena.rayoPantalla(x, y));
        this.superficie = sup;
        c = sup ? encajar(g, this.def, h.id, sup, this.giroNormal, h.copia?.extras) : null;
      }
      const p = c ? null : puntoBajo(g, this.def, imp.pieza, imp.punto, imp.normal);
      if (p) {
        const libres = puntosLibres(g, this.def);
        this.indicePunto = libres.findIndex((q) => q.pieza === p.pieza && q.id === p.id);
        c = candidataEnPunto(g, this.def, h.id, p, this.giroCandidata, h.copia?.extras);
      }
    } else if (g.piezas.length === 0) {
      const s = this.escena.raycastSuelo(x, y);
      this.ultimoApunte = { impacto: null, suelo: s };
      if (s) c = candidataEnSuelo(g, this.def, h.id, s, this.giroCandidata, h.copia?.extras);
    }
    this.fijarCandidata(c);
  }

  private candidataLibreAhora(tipo: string): Candidata | null {
    const a = this.ultimoApunte;
    if (!a) return null;
    return candidataLibre(this.modelo.grafo, this.def, tipo, this.giroCandidata, a.impacto, a.suelo, this.extrasCopia(), { pasoM: this.pasoLibreM });
  }

  private fijarCandidata(c: Candidata | null): void {
    this.candidata = c;
    this.destinoCable = null;
    if (!c) {
      this.escena.mostrarFantasma(null, undefined, false);
      this.escena.mostrarGemela(null, undefined, false);
      this.escena.mostrarApoyo(null);
      this.oyentes.alVistaPrevia(null);
      this.refrescar();
      return;
    }
    this.escena.mostrarFantasma(c.pieza, this.def(c.pieza.tipo), c.valida);
    const g = this.modelo.grafo;
    // F10 (D-92, `Simetria.md` SM3): con el espejo, el fantasma gemelo del otro lado (nada si la pieza cruza X = 0).
    this.escena.mostrarGemela(this.espejo ? fantasmaGemelo(g, this.def, c.pieza) : null, this.def(c.pieza.tipo), c.valida);
    // F10 (D-90, `EncajeSuperficie.md` ES2): el disco de apoyo y la normal de la cara donde se apoya.
    const apoyo = (c as CandidataEncaje).encaje?.superficie;
    this.escena.mostrarApoyo(apoyo ? { punto: apoyo.punto, normal: apoyo.normal } : null);
    const v: VistaPrevia = {
      titulo: `${this.herramienta?.tipo === 'pieza' && this.herramienta.copia ? 'Pegar' : 'Colocar'} ${this.def(c.pieza.tipo)?.nombre ?? c.pieza.tipo}`,
      diferencia: diferenciaGrafos(g, grafoCon(g, c), this.def),
      valida: c.valida,
      pideConfirmar: this.ultimoTipoPuntero !== 'mouse',
    };
    if (c.motivo) v.motivo = c.motivo;
    const enc = (c as CandidataEncaje).encaje;
    if (enc) {
      const sobre = g.piezas.find((x) => x.uid === enc.superficie.pieza);
      const nombre = sobre?.nombre ?? (sobre ? (this.def(sobre.tipo)?.nombre ?? sobre.tipo) : '');
      // BL-T10-CIERRE (BL-F10-VIVO 6): el ángulo es el de la cara con el suelo (el de su normal con la vertical), dicho así para que no se lea al revés.
      const inclinada = enc.inclinacionGrados > 0.5 && enc.inclinacionGrados < 179.5 ? ` · inclinada como la cara: ${String(enc.inclinacionGrados).replace('.', ',')}° sobre el suelo` : '';
      v.nota = `Sobre ${nombre}${enc.esculpida ? ' (esculpida)' : ''} · ${enc.libre ? 'unida en un punto libre' : 'en su punto fijo'}${inclinada}`;
      v.ayuda = 'Sigue la cara · Flechas: desliza 0,125 m · R gira 15° sobre la normal · Alt: grilla · Intro coloca · Esc cancela';
    }
    this.oyentes.alVistaPrevia(v);
    this.refrescar();
  }

  // ——— Encaje a la superficie (F10, D-90) ———

  private encajeActivo(): boolean {
    return this.encaje === 'superficie' && !this.altGrilla && !this.libre;
  }

  /** Cómo se apoya la pieza que se coloca: en la superficie real o en la grilla (el selector «Superficie | Grilla» de la hoja de colocar). */
  get modoEncaje(): ModoEncaje {
    return this.encajeActivo() ? 'superficie' : 'grilla';
  }

  /** Hay una pieza por colocar apoyada en una superficie: las flechas la deslizan por la cara (el cierre lo pasa a `entrada.fijarHaySeleccion`). */
  get hayCandidataEnSuperficie(): boolean {
    return this.herramienta?.tipo === 'pieza' && this.encajeActivo() && !!this.superficie && !!(this.candidata as CandidataEncaje | null)?.encaje;
  }

  /** Elige «Superficie» o «Grilla» (en la sesión) y recalcula el fantasma donde está el puntero. */
  ponerEncaje(modo: ModoEncaje): void {
    if (this.encaje === modo) return;
    this.encaje = modo;
    this.reapuntar();
    this.sincronizarPanel();
  }

  /** F10 (D-92): el espejo se encendió o se apagó; el fantasma gemelo sigue al de la pieza que se coloca. */
  ponerEspejo(si: boolean): void {
    if (this.espejo === si) return;
    this.espejo = si;
    this.fijarCandidata(this.candidata);
    if (this.herramienta?.tipo === 'pieza') this.sincronizarPanel();
  }

  /** `sinGrilla` (Alt) mantenido: la grilla mientras se mantiene (BL-P8). */
  private mantenerGrilla(si: boolean): void {
    if (this.altGrilla === si) return;
    this.altGrilla = si;
    this.reapuntar();
    if (this.herramienta?.tipo === 'pieza') this.sincronizarPanel();
  }

  /** Vuelve a calcular la candidata con lo último que se apuntó (ratón) o con la superficie de teclado. */
  private reapuntar(): void {
    const h = this.herramienta;
    if (h?.tipo !== 'pieza') return;
    if (this.ultimoCursor && this.ultimoTipoPuntero === 'mouse') return this.apuntar(this.ultimoCursor.x, this.ultimoCursor.y);
    if (this.superficie && this.encajeActivo()) this.fijarCandidata(encajar(this.modelo.grafo, this.def, h.id, this.superficie, this.giroNormal, h.copia?.extras));
    else if (this.candidata?.objetivo && this.candidata.objetivo.punto !== PUNTO_LIBRE) this.recalcularEnPunto();
  }

  /** Flechas con una candidata en la superficie: desliza el punto por la cara `PASO_DESLIZAR_M`, hacia donde se ve la flecha en la pantalla. */
  private deslizarCandidata(a: AccionesEntrada): boolean {
    const h = this.herramienta;
    const sup = this.superficie;
    if (h?.tipo !== 'pieza' || !sup || !this.encajeActivo() || !this.candidata) return false;
    const ejes = this.ejesPantalla?.();
    // La dirección del mundo que se ve hacia la derecha y hacia arriba en la pantalla (sin la proyección de la escena: −X y +Z, vista de arriba).
    const derecha: Vec3 = ejes ? [ejes.x.pantalla[0], ejes.y.pantalla[0], ejes.z.pantalla[0]] : [-1, 0, 0];
    const arriba: Vec3 = ejes ? [-ejes.x.pantalla[1], -ejes.y.pantalla[1], -ejes.z.pantalla[1]] : [0, 0, 1];
    const mov: [boolean, Vec3][] = [
      [a.pulsados.gizmoDerecha, derecha],
      [a.pulsados.gizmoIzquierda, derecha.map((x) => -x) as Vec3],
      [a.pulsados.gizmoArriba, arriba],
      [a.pulsados.gizmoAbajo, arriba.map((x) => -x) as Vec3],
    ];
    let uso = false;
    for (const [pulsado, dir] of mov) {
      if (!pulsado) continue;
      uso = true;
      const nueva = deslizarSobreCara(this.modelo.grafo, this.def, this.superficie!, dir);
      if (!nueva) {
        this.oyentes.alAviso('Ahí se acaba la cara: gira la vista o usa [ y ] para pasar a otro punto.');
        continue;
      }
      this.superficie = nueva;
    }
    if (uso) {
      // El teclado manda: el ratón quieto no la devuelve a donde apunta.
      this.ultimoCursor = null;
      this.fijarCandidata(encajar(this.modelo.grafo, this.def, h.id, this.superficie!, this.giroNormal, h.copia?.extras));
    }
    return uso;
  }

  private fijarDestinoCable(uid: Uid | null): void {
    this.candidata = null;
    const g = this.modelo.grafo;
    const p = uid ? g.piezas.find((x) => x.uid === uid) : undefined;
    if (!this.origenCable) {
      // Primer toque: hay que elegir una fuente.
      this.destinoCable = p && esFuente(p.tipo, this.def) ? p.uid : null;
      this.oyentes.alVistaPrevia(null);
      this.refrescar();
      return;
    }
    this.destinoCable = p && p.uid !== this.origenCable ? p.uid : null;
    if (!this.destinoCable || !p) {
      this.oyentes.alVistaPrevia(null);
      this.refrescar();
      return;
    }
    const valida = esConsumidor(p.tipo, this.def);
    const v: VistaPrevia = {
      titulo: `Cable a ${this.def(p.tipo)?.nombre ?? 'pieza'}`,
      diferencia: diferenciaGrafos(g, grafoConCable(g, this.origenCable, p.uid), this.def),
      valida,
      pideConfirmar: this.ultimoTipoPuntero !== 'mouse',
    };
    if (!valida) v.motivo = 'esa pieza no consume energía';
    this.oyentes.alVistaPrevia(v);
    this.refrescar();
  }

  /** Aplica lo que muestra la vista previa. */
  aplicar(_fuente: 'raton' | 'toque' | 'teclado' = 'raton'): void {
    const h = this.herramienta;
    if (!h) return;
    if (h.tipo === 'pieza') {
      const c = this.candidata;
      if (!c) return;
      if (!c.valida) {
        this.oyentes.alAviso(`No se puede colocar: ${c.motivo ?? 'posición inválida'}.`);
        return;
      }
      this.candidata = null;
      this.escena.mostrarFantasma(null, undefined, false);
      this.oyentes.alVistaPrevia(null);
      // Un mecanismo nuevo llega con su configuración escrita (sin grupo, alternar, reposo en 0 y activo en el máximo): lo que se ve en el taller es lo que la física lee.
      const d = this.def(c.pieza.tipo);
      const inicial = d && !c.pieza.actuador ? configuracionInicial(d) : null;
      this.modelo.colocar(inicial ? { ...c.pieza, actuador: inicial } : c.pieza, c.uniones, c.controles);
      // BL-T11-DEUDA (`EncajeSuperficie.md` ES3): la pieza recién puesta queda elegida y la barra muestra sus acciones (en la grilla, con encaje y con
      // espejo: se elige la que se puso, no su gemela). La pieza sigue en la mano para poner otra; Esc la suelta y deja lo elegido. Elegir no es un paso
      // de deshacer: el único es el de colocar.
      const elegida = eleccionTrasColocar(this.modelo.grafo, c.pieza.uid);
      if (elegida) this.sel.elegir(elegida);
      return;
    }
    if (h.tipo === 'soldar') return this.soldarSeleccion();
    if (h.tipo === 'unir') return this.confirmarUnir();
    if (h.tipo === 'boceto') return this.extruir();
    if (h.tipo === 'forma' || h.tipo === 'esculpir' || h.tipo === 'ajustar') return;
    // Cable
    const g = this.modelo.vista;
    const dest = this.destinoCable;
    if (!this.origenCable) {
      if (!dest) return;
      this.origenCable = dest;
      this.destinoCable = null;
      this.oyentes.alAviso('Ahora toca el consumidor (por ejemplo, el motor).');
      this.refrescar();
      return;
    }
    if (!dest) return;
    const p = g.piezas.find((x) => x.uid === dest);
    if (!p || !esConsumidor(p.tipo, this.def)) {
      this.oyentes.alAviso('Esa pieza no consume energía.');
      return;
    }
    const origen = this.origenCable;
    this.origenCable = null;
    this.destinoCable = null;
    this.oyentes.alVistaPrevia(null);
    if (!this.modelo.cablear(origen, dest)) this.oyentes.alAviso('Ese cable ya existe.');
  }

  // ——— Teclado (acciones abstractas de `entrada-controles`) ———

  procesar(a: AccionesEntrada, dt: number): void {
    if (!this.activo) return;
    this.escena.girarOrbita(a.ejes.camaraX, a.ejes.camaraY, dt);
    // BL-VR-4: cámara, vistas exactas, copiar y pegar, y el frente del vehículo.
    if (a.pulsados.enfocar) this.enfocar();
    if (a.pulsados.verTodo) this.verTodo();
    const vista = BOTONES_VISTA.findIndex((b) => a.pulsados[b]);
    if (vista >= 0) this.ponerVista(VISTA_DE_BOTON[vista]!);
    if (a.pulsados.vistaLibre) this.escena.verVistaLibre();
    if ((vista >= 0 || a.pulsados.vistaLibre) && this.herramienta?.tipo === 'boceto') this.sincronizarPanel();
    if (a.pulsados.copiar) this.copiar();
    if (a.pulsados.pegar) this.pegar();
    if (a.pulsados.duplicar) this.duplicar();
    if (a.pulsados.frenteIzquierda) this.girarFrente(-90);
    if (a.pulsados.frenteDerecha) this.girarFrente(90);
    if (a.pulsados.deshacer) this.modelo.deshacer();
    if (a.pulsados.rehacer) this.modelo.rehacer();
    // F10 (`TECLAS_F10`): M enciende o apaga el espejo (también sin nada elegido); Ctrl + Mayús + D duplica volteado lo elegido.
    if (a.pulsados.espejo) this.aplicarAccion('espejo');
    if (a.pulsados.duplicarVolteado) this.aplicarAccion('duplicarVolteado');
    // F9: Esc suelta un nivel; las flechas, Tab, R y Supr van a lo elegido (sin nada elegido, las flechas siguen siendo la cámara).
    if (a.pulsados.subirNivel) this.subirNivel();
    if (this.pulsarSeleccion(a)) return;
    if (this.montando) {
      // Montar un ensamble: R gira +15° sobre la normal del punto; Enter (colocar) lo monta.
      if (a.pulsados.rotar) this.girarMontaje(15);
      if (a.pulsados.colocar) this.montarEnsambleAhora();
      return;
    }
    const tipo = this.herramienta?.tipo;
    // F10 (D-90): Alt mantenido lleva el encaje a la grilla; las flechas deslizan la candidata por la cara.
    this.mantenerGrilla(!!a.botones.sinGrilla);
    if (tipo === 'pieza') this.deslizarCandidata(a);
    if (tipo === 'pieza' || tipo === 'forma' || tipo === 'soldar') {
      // [ y ] cambian de punto de unión al colocar en la grilla.
      if ((a.pulsados.siguientePunto || a.pulsados.anteriorPunto) && tipo === 'pieza' && !this.libre) this.ciclarPunto(a.pulsados.siguientePunto ? 1 : -1);
      // X, Y y Z giran +15° sobre ese eje; R gira sobre el eje que está elegido en el panel.
      const eje = EJES_GIRO.find((e) => a.pulsados[ACCION_DE_EJE[e]]);
      if (eje) this.elegirEje(eje);
      if (eje || a.pulsados.rotar) this.girarPor(1);
      // BL-T11-DEUDA (ES5): Mayús + R gira −15° (sobre la normal con el encaje; sobre el eje elegido en la grilla).
      else if (a.pulsados.rotarInverso && tipo === 'pieza') this.girarPor(-1);
    }
    if (a.pulsados.colocar) this.aplicar('teclado');
  }

  private libresOrdenados(): PuntoEnVehiculo[] {
    return puntosLibres(this.modelo.grafo, this.def);
  }

  private ciclarPunto(paso: number): void {
    const h = this.herramienta;
    if (h?.tipo !== 'pieza') return;
    const libres = this.libresOrdenados();
    if (libres.length === 0) {
      if (this.modelo.vista.piezas.length === 0) {
        this.fijarCandidata(candidataEnSuelo(this.modelo.grafo, this.def, h.id, { x: 0, y: 0, z: 0 } as Vector3, [0, 0, 0], h.copia?.extras));
      }
      return;
    }
    this.indicePunto = (((this.indicePunto + paso) % libres.length) + libres.length) % libres.length;
    // BL-T11-DEUDA (ES5): con el encaje, [ y ] ponen el fantasma sobre la cara de ese punto (así se coloca solo con el teclado: [ , flechas, R, Intro).
    if (this.encajeActivo()) {
      const p = libres[this.indicePunto]!;
      this.superficie = superficieDePunto(p);
      this.ultimoCursor = null;
      const c = encajar(this.modelo.grafo, this.def, h.id, this.superficie, this.giroNormal, h.copia?.extras);
      if (c) return this.fijarCandidata(c);
      this.superficie = null;
    }
    this.recalcularEnPunto();
  }

  private recalcularEnPunto(): void {
    const h = this.herramienta;
    if (h?.tipo !== 'pieza') return;
    const libres = this.libresOrdenados();
    const p = libres[this.indicePunto];
    if (!p) return;
    this.fijarCandidata(candidataEnPunto(this.modelo.grafo, this.def, h.id, p, this.giroCandidata, h.copia?.extras));
  }

  // ——— Giro, colocar libre, forma y soldar ———

  elegirEje(e: EjeGiro): void {
    this.eje = e;
    this.sincronizarPanel();
  }

  fijarLibre(si: boolean): void {
    if (this.libre === si) return;
    this.libre = si;
    this.giroCandidata = [0, 0, 0];
    this.ultimoApunte = null;
    this.indicePunto = -1;
    this.limpiarCandidata();
    this.oyentes.alAviso(si ? 'Colocar libre: sin grilla, la pieza se apoya donde apuntas.' : 'Colocar en la grilla: la pieza se engancha a un punto de unión.');
    this.sincronizarPanel();
  }

  /** Gira 15° (sentido +1 o −1) sobre el eje elegido: la candidata, o la pieza elegida con la herramienta de forma. */
  girarPor(sentido: 1 | -1): void {
    const h = this.herramienta;
    const paso = sentido * 15;
    if (h?.tipo === 'pieza' && this.encajeActivo() && this.superficie && (this.candidata as CandidataEncaje | null)?.encaje) {
      // F10: un solo anillo «⟲N»: la pieza gira sobre la normal de la cara.
      this.giroNormal = normalizarGrados(this.giroNormal + paso);
      this.fijarCandidata(encajar(this.modelo.grafo, this.def, h.id, this.superficie, this.giroNormal, h.copia?.extras));
      this.sincronizarPanel();
      return;
    }
    if (h?.tipo === 'pieza') {
      this.giroCandidata = sumarGiro(this.giroCandidata, this.eje, paso);
      if (this.libre) this.fijarCandidata(this.candidataLibreAhora(h.id));
      else if (this.candidata?.objetivo) this.recalcularEnPunto();
      else if (this.ultimoApunte?.suelo && this.modelo.vista.piezas.length === 0) {
        this.fijarCandidata(candidataEnSuelo(this.modelo.grafo, this.def, h.id, this.ultimoApunte.suelo, this.giroCandidata, h.copia?.extras));
      }
      this.sincronizarPanel();
      return;
    }
    const uid = this.seleccion[0];
    if (h?.tipo !== 'forma' || !uid) return;
    const r = girarPieza(this.modelo.grafo, this.def, uid, this.eje, paso);
    if (!r.ok) {
      this.oyentes.alAviso(`No se puede girar: ${r.motivo}.`);
      return;
    }
    this.modelo.aplicarCambio(r.grafo);
    this.oyentes.alAviso(`Girada ${paso > 0 ? '+' : '−'}15° en ${this.eje.toUpperCase()}: ahora ${r.rotacion.map((g) => `${g}°`).join(' · ')}.`);
  }

  private tocarSeleccion(x: number, y: number): void {
    const imp = this.escena.raycastPiezas(x, y);
    if (this.herramienta?.tipo === 'forma' || this.herramienta?.tipo === 'esculpir' || this.herramienta?.tipo === 'ajustar') this.seleccion = imp ? [imp.pieza] : [];
    else if (imp) this.seleccion = this.seleccion.includes(imp.pieza) ? this.seleccion.filter((u) => u !== imp.pieza) : [...this.seleccion, imp.pieza];
    this.cancelarPrevia();
    if (this.herramienta?.tipo === 'esculpir') this.reiniciarEsculpir();
    if (this.herramienta?.tipo === 'ajustar') this.reiniciarAjustar();
    this.refrescar();
    this.sincronizarPanel();
    this.vistaPreviaSoldar();
    // BL-VR-4: el centro de la vista se corre a lo elegido (sin acercar): la cámara gira alrededor de la pieza con que se trabaja.
    if (imp) this.escena.enfocar(this.cajaDe(this.seleccion), false);
  }

  // ——— Cámara, vistas, copiar y frente (BL-VR-4) ———

  /** La caja de esas piezas en el marco del vehículo (vacía si no hay ninguna). */
  private cajaDe(uids: readonly Uid[]): Box3 {
    const caja = new Box3();
    for (const uid of uids) {
      const p = this.modelo.vista.piezas.find((x) => x.uid === uid);
      const d = p && this.def(p.tipo);
      if (p && d) caja.union(cajaPieza(d, p as PiezaColocada));
    }
    return caja;
  }

  /** La pieza con que se trabaja: la elegida, o la que está bajo el cursor del ratón. */
  private piezaEnFoco(): Uid | null {
    if (this.seleccion.length) return this.seleccion[0]!;
    if (this.ultimoCursor && this.ultimoTipoPuntero === 'mouse') return this.escena.raycastPiezas(this.ultimoCursor.x, this.ultimoCursor.y)?.pieza ?? null;
    return null;
  }

  /** Lo que se enfoca: la selección, la pieza bajo el cursor o, sin nada, el vehículo entero. */
  private cajaEnFoco(): Box3 {
    const uids = this.seleccion.length ? this.seleccion : [this.piezaEnFoco()].filter((u): u is Uid => !!u);
    const caja = this.cajaDe(uids);
    return caja.isEmpty() ? cajaVehiculo(this.modelo.vista as GrafoVehiculo, this.def) : caja;
  }

  /** F: acerca la cámara y la centra en lo que se trabaja (frame selected). */
  enfocar(): void {
    const caja = this.cajaEnFoco();
    if (caja.isEmpty()) return this.oyentes.alAviso('No hay nada que enfocar todavía.');
    this.escena.enfocar(caja, true);
  }

  /** Inicio: encuadra el vehículo entero. */
  verTodo(): void {
    const caja = cajaVehiculo(this.modelo.vista as GrafoVehiculo, this.def);
    if (caja.isEmpty()) return;
    this.escena.enfocar(caja, true);
  }

  /** Una vista exacta, centrada en las piezas elegidas o, sin elegir nada, en todo el vehículo (la pieza bajo el cursor no cuenta: la vista es para ver el conjunto). */
  ponerVista(id: IdVista): void {
    // BL-T11-DEUDA (ES3): con una pieza en la mano, lo elegido es la que se acaba de poner; la vista encuadra el vehículo entero para buscar dónde va la
    // siguiente (como antes de que quedara elegida).
    const elegidas = this.herramienta?.tipo === 'pieza' ? new Box3() : this.cajaDe(this.seleccion);
    this.escena.ponerVista(id, elegidas.isEmpty() ? cajaVehiculo(this.modelo.vista as GrafoVehiculo, this.def) : elegidas);
    if (this.herramienta?.tipo === 'boceto') this.sincronizarPanel();
  }

  /** Ctrl+C: copia la pieza elegida o la que está bajo el cursor. */
  copiar(): boolean {
    const r = copiarPieza(this.modelo.vista as GrafoVehiculo, this.def, this.piezaEnFoco());
    if (!r.ok) {
      this.oyentes.alAviso(`No se copió: ${r.motivo}.`);
      return false;
    }
    this.portapapeles = r.copia;
    this.oyentes.alAviso(`${textoCopia(r.copia)}. Ctrl+V la pega: engánchala a un punto de unión.`);
    return true;
  }

  /** Ctrl+V: la copia queda como candidata, con su forma y ajustes; se coloca como cualquier pieza (clic, o «Colocar» en táctil). */
  pegar(): void {
    const c = this.portapapeles;
    if (!c) return this.oyentes.alAviso('No hay nada copiado: elige una pieza y usa Ctrl+C (o «Copiar»).');
    if (!this.def(c.tipo)) return this.oyentes.alAviso('La pieza copiada ya no está en el catálogo.');
    this.elegir({ tipo: 'pieza', id: c.tipo, copia: c });
    if (this.libre) this.giroCandidata = [...c.rotacion];
    if (this.ultimoCursor && this.ultimoTipoPuntero === 'mouse') this.apuntar(this.ultimoCursor.x, this.ultimoCursor.y);
  }

  /** Ctrl+D: copiar y pegar de una vez. */
  duplicar(): void {
    // F9: con algo elegido y sin herramienta de antes, Duplicar es la acción de la barra (la copia queda al lado, elegida).
    if (!this.herramienta && this.sel.seleccion.tipo !== 'nada' && this.sel.seleccion.tipo !== 'punto') return void this.aplicarAccion('duplicar');
    if (this.copiar()) this.pegar();
  }

  // ——— Mover: varias piezas como una (BL-MOD parte 5) ———

  private elegirGrupo(uids: Uid[]): void {
    this.seleccion = uids;
    this.refrescar();
    this.sincronizarPanel();
  }

  private aplicarGrupo(r: ResultadoGrupo, hecho: string): void {
    if (!r.ok) return this.oyentes.alAviso(`No se puede: ${r.motivo}.`);
    this.modelo.aplicarCambio(r.grafo);
    this.seleccion = r.piezas;
    this.refrescar();
    this.sincronizarPanel();
    this.oyentes.alAviso(`${hecho} ${r.piezas.length} ${r.piezas.length === 1 ? 'pieza' : 'piezas'}.${r.avisos.length ? ` ${r.avisos.join(' ')}` : ''}`);
  }

  moverSeleccion(eje: EjeGiro, sentido: 1 | -1): void {
    if (!this.seleccion.length) return;
    const m = this.pasoGrupoM * sentido;
    const delta: Vec3 = [eje === 'x' ? m : 0, eje === 'y' ? m : 0, eje === 'z' ? m : 0];
    this.aplicarGrupo(moverGrupo(this.modelo.grafo, this.def, this.seleccion, delta), `Movidas ${sentido > 0 ? '+' : '−'}${this.pasoGrupoM.toLocaleString('es-ES')} m en ${eje.toUpperCase()}:`);
  }

  girarSeleccion(eje: EjeGiro, sentido: 1 | -1): void {
    if (!this.seleccion.length) return;
    const g = this.pasoGiroGrupo;
    this.aplicarGrupo(girarGrupo(this.modelo.grafo, this.def, this.seleccion, eje, g * sentido), `Giradas ${sentido > 0 ? '+' : '−'}${g}° en ${eje.toUpperCase()}:`);
  }

  escalarSeleccion(factor: number): void {
    if (!this.seleccion.length) return;
    this.aplicarGrupo(escalarGrupo(this.modelo.grafo, this.def, this.seleccion, factor), `Escaladas ×${factor.toLocaleString('es-ES')}:`);
  }

  // ——— Boceto y extruir (BL-MOD parte 8) ———

  /** La normal de la vista exacta puesta (hacia la cámara), o null en la vista libre. */
  private normalBoceto(): Vec3 | null {
    const v = this.escena.vistaActual;
    if (!v) return null;
    const d = vistaPorId(v).direccion;
    return ejeDeVista([d.x, d.y, d.z]);
  }

  /** Un toque en la escena con «Boceto»: suma un punto sobre el plano de la vista, con el imán. */
  private tocarBoceto(x: number, y: number): void {
    const n = this.normalBoceto();
    const v = this.escena.vistaActual;
    if (!n || !v) return this.oyentes.alAviso('Para dibujar, pon una vista exacta: Frente, Izquierda o Arriba en el panel (o teclas 1–6).');
    if (this.vistaBoceto !== v) {
      if (this.puntosBoceto.length) this.oyentes.alAviso('Cambiaste de vista: el boceto empieza de nuevo en este plano.');
      this.puntosBoceto = [];
      this.vistaBoceto = v;
    }
    const c = this.escena.centroOrbita;
    const por: Vec3 = this.puntosBoceto[0] ?? [c.x, c.y, c.z];
    const p = this.escena.puntoEnPlanoCamara(x, y, por);
    if (!p) return;
    const eje = n.findIndex((k) => k !== 0);
    const paso = this.pasoBocetoM;
    const q = p.map((v2, i) => (i === eje ? por[i]! : Math.round(Math.round(v2 / paso) * paso * 10000) / 10000)) as Vec3;
    const ultimo = this.puntosBoceto[this.puntosBoceto.length - 1];
    if (ultimo && ultimo.every((v2, i) => Math.abs(v2 - q[i]!) < 1e-6)) return;
    this.puntosBoceto.push(q);
    this.sincronizarPanel();
  }

  private puntos2dBoceto(): [number, number][] {
    const n = this.normalBoceto();
    if (!n) return [];
    const eje = n.findIndex((k) => k !== 0);
    const [a, b] = [0, 1, 2].filter((i) => i !== eje) as [number, number];
    return this.puntosBoceto.map((p) => [p[a]!, p[b]!]);
  }

  private estadoBoceto(): EstadoPanelBoceto {
    const v = this.escena.vistaActual;
    if (v && this.vistaBoceto && v !== this.vistaBoceto) {
      this.puntosBoceto = [];
      this.vistaBoceto = v;
    }
    const pts = this.puntos2dBoceto();
    let area = 0;
    for (let i = 0; i < pts.length; i++) area += pts[i]![0] * pts[(i + 1) % pts.length]![1] - pts[(i + 1) % pts.length]![0] * pts[i]![1];
    return {
      vista: v ? vistaPorId(v).nombre : null,
      puntos: this.puntosBoceto.length,
      pasoM: this.pasoBocetoM,
      altoM: this.altoBocetoM,
      areaM2: pts.length >= 3 ? Math.abs(area) / 2 : null,
      motivo: !v ? 'pon una vista exacta' : problemaDeBoceto(pts),
    };
  }

  /** Los puntos del boceto y sus líneas (cerrando en el primero), por encima de todo. */
  private dibujarBoceto(): void {
    const pts = this.puntosBoceto;
    if (!pts.length || !this.escena.vistaActual) return this.escena.mostrarControles(null);
    const seg: number[] = [];
    for (let i = 0; i < pts.length - 1 || (pts.length >= 3 && i === pts.length - 1); i++) seg.push(...pts[i]!, ...pts[(i + 1) % pts.length]!);
    this.escena.mostrarControles({ puntos: pts.map((posicion, i) => ({ posicion, elegido: i === pts.length - 1 })), marcas: [], hueco: seg });
  }

  extruir(): void {
    const n = this.normalBoceto();
    if (!n) return this.oyentes.alAviso('Para extruir, pon una vista exacta y dibuja el contorno.');
    const r = extruirBoceto(this.modelo.grafo, this.def, this.puntosBoceto, n, this.altoBocetoM);
    if (!r.ok) return this.oyentes.alAviso(`No se puede extruir: ${r.motivo}.`);
    this.modelo.aplicarCambio(r.grafo);
    this.puntosBoceto = [];
    this.sincronizarPanel();
    this.oyentes.alAviso(`Pieza nueva de ${r.piezas.length} ${r.piezas.length === 1 ? 'bloque' : 'bloques soldados'}, ${this.altoBocetoM.toLocaleString('es-ES')} m de alto.${r.avisos.length ? ` ${r.avisos.join(' ')}` : ''} Puedes esculpirla, moverla o unirla.`);
  }

  private extrasCopia() {
    const h = this.herramienta;
    return h?.tipo === 'pieza' ? h.copia?.extras : undefined;
  }

  /** Gira el vehículo 90° para que su lado izquierdo (−90) o derecho (+90) quede de frente (+Z). Se deshace con Ctrl+Z. */
  girarFrente(sentido: SentidoFrente): void {
    const r = girarFrente(this.modelo.grafo, this.def, sentido);
    if (!r.ok) return this.oyentes.alAviso(`No se giró: ${r.motivo}.`);
    this.limpiarCandidata();
    this.modelo.aplicarCambio(r.grafo);
    this.escena.centrarOrbita(r.grafo, this.def);
    this.oyentes.alAviso(textoFrente(sentido));
  }

  private piezaElegida() {
    const uid = this.seleccion[0];
    const p = uid ? this.modelo.vista.piezas.find((x) => x.uid === uid) : undefined;
    return p ? { p, d: this.def(p.tipo) } : null;
  }

  /** La vista previa de una forma (mientras se arrastra el deslizador): masa, stats y fantasma, antes de soltar. */
  previsualizarForma(cambio: CambioForma): void {
    const e = this.piezaElegida();
    if (!e?.d) return;
    const g = this.modelo.grafo;
    const r = cambiarForma(g, this.def, e.p.uid, cambio);
    const nueva = r.grafo.piezas.find((p) => p.uid === e.p.uid)!;
    this.escena.mostrarFantasma(nueva, e.d, r.ok);
    const notas = [...r.recortes.map((x) => x.texto)];
    if (r.desplazadas.length) notas.push(`${r.desplazadas.length} pieza(s) se corren para seguir pegadas.`);
    if (r.estiradas) notas.push(`${r.estiradas} unión(es) quedan estiradas: hay un anillo de uniones que no se puede acomodar entero.`);
    const v: VistaPrevia = {
      titulo: `Forma de ${e.d.nombre}`,
      diferencia: diferenciaGrafos(g, r.grafo, this.def),
      valida: r.ok,
      pideConfirmar: false,
      ayuda: r.ok ? 'Suelta para aplicar. Deshacer lo revierte.' : 'No se puede aplicar esta forma.',
    };
    if (r.motivo) v.motivo = r.motivo;
    if (notas.length) v.nota = notas.join(' ');
    this.oyentes.alVistaPrevia(v);
  }

  /** Aplica una forma. Un valor fuera de rango se recorta al límite y se avisa. */
  aplicarForma(cambio: CambioForma): void {
    const e = this.piezaElegida();
    this.cancelarPrevia();
    if (!e?.d) return;
    const r = cambiarForma(this.modelo.grafo, this.def, e.p.uid, cambio);
    for (const rec of r.recortes) this.oyentes.alAviso(rec.texto);
    if (!r.ok) {
      this.oyentes.alAviso(`No se puede aplicar: ${r.motivo}.`);
      this.sincronizarPanel();
      return;
    }
    const igual = JSON.stringify(r.grafo.piezas) === JSON.stringify(this.modelo.vista.piezas);
    if (!igual) this.modelo.aplicarCambio(r.grafo);
    if (r.estiradas) this.oyentes.alAviso(`${r.estiradas} unión(es) quedaron estiradas.`);
    this.sincronizarPanel();
  }

  restablecerForma(): void {
    const e = this.piezaElegida();
    if (!e?.d || !esParametrica(e.d)) return;
    const f = parametrosPorDefecto(e.d);
    this.aplicarForma({ escala: f.escala, ahusado: f.ahusado, densidadKgM3: f.densidadKgM3 });
  }

  /** Quita el fantasma y la vista previa de la forma o de la soldadura. */
  cancelarPrevia(): void {
    this.escena.mostrarFantasma(null, undefined, false);
    this.oyentes.alVistaPrevia(null);
  }

  private vistaPreviaSoldar(): void {
    if (this.herramienta?.tipo !== 'soldar' || this.seleccion.length < 2) return;
    // BL-VR-6: las que se tocan y nunca quedaron unidas cuentan como unidas (Soldar las une antes).
    const g = conUnionesDeContacto(this.modelo.grafo, this.def, this.seleccion);
    const ev = evaluarSoldadura(g, this.def, this.seleccion);
    const resumen = ev.ok ? resumenDe(g, this.def, ev.piezas) : null;
    const r = ev.ok ? soldar(g, this.def, this.seleccion) : null;
    const v: VistaPrevia = {
      titulo: ev.ok ? `Soldar ${ev.piezas.length} piezas` : 'Soldar',
      diferencia: diferenciaGrafos(this.modelo.grafo, r && r.ok ? r.grafo : g, this.def),
      valida: ev.ok,
      pideConfirmar: this.ultimoTipoPuntero !== 'mouse',
      etiquetaConfirmar: 'Soldar',
      ayuda: ev.ok ? 'Pulsa Soldar o Enter. La masa no cambia: es la suma de las piezas.' : 'No se pueden soldar estas piezas.',
    };
    if (!ev.ok) v.motivo = ev.motivo;
    else if (resumen) v.nota = `Se funden ${resumen.piezas} piezas en una: ${resumen.masaKg.toLocaleString('es-ES', { maximumFractionDigits: 1 })} kg, ${resumen.volumenM3.toLocaleString('es-ES', { maximumFractionDigits: 3 })} m³.`;
    this.oyentes.alVistaPrevia(v);
  }

  // ——— Unir (BL-MEC) ———

  /** Tiñe las piezas elegidas y pone el panel al día. */
  private sincronizarUnir(): void {
    this.seleccion = this.unirH.elegidas;
    this.refrescar();
    this.panelUnir.actualizar(this.herramienta?.tipo === 'unir' ? this.estadoUnir() : null, mecanismosEnVivo(), this.herramienta?.tipo === 'unir' ? reconocerMecanismos(this.modelo.grafo, this.def) : []);
  }

  /** El estado de la hoja Unir. BL-T9-CIERRE (BL-F9-VIVO 5): con Conectar abierto desde una pieza elegida, esa pieza ya es la base: la ayuda pide la segunda. */
  private estadoUnir(): ReturnType<HerramientaUnir['estado']> {
    const e = this.unirH.estado(this.modelo.grafo, this.def);
    const s = this.sel.seleccion;
    if (e.paso === 'elegir-a' && s.tipo === 'pieza') return { ...e, ayuda: `Base: ${nombrePieza(this.modelo.grafo, s.pieza, this.def)}. Toca la segunda pieza, la que va a girar o moverse.` };
    return e;
  }

  confirmarUnir(): void {
    const tipo = this.unirH.tipo;
    const r = this.unirH.confirmar(this.modelo.grafo, this.def);
    if (!r.ok) {
      this.oyentes.alAviso(`No se puede unir: ${r.motivo}.`);
      return;
    }
    this.modelo.aplicarCambio(r.grafo);
    const nombre = NOMBRE_UNION[tipo];
    this.oyentes.alAviso(`${r.cambiada ? 'Unión cambiada a' : 'Unidas con'} ${nombre}. Se mueve en el banco${mecanismosEnVivo() ? ' y en el vehículo (mecanismos en vivo)' : ''}.${r.notas.length ? ` ${r.notas.join(' ')}` : ''}`);
    this.sincronizarUnir();
  }

  quitarUnion(): void {
    const r = this.unirH.quitar(this.modelo.grafo);
    if (!r.ok) {
      this.oyentes.alAviso(`No se puede quitar: ${r.motivo}.`);
      return;
    }
    this.modelo.aplicarCambio(r.grafo);
    this.oyentes.alAviso('Unión quitada. Si una pieza quedó suelta, se ve transparente.');
    this.sincronizarUnir();
  }

  soldarSeleccion(): void {
    const r = soldar(conUnionesDeContacto(this.modelo.grafo, this.def, this.seleccion), this.def, this.seleccion);
    if (!r.ok) {
      this.oyentes.alAviso(`No se puede soldar: ${r.motivo}.`);
      return;
    }
    const resumen = resumenDe(r.grafo, this.def, r.piezas);
    this.seleccion = r.piezas;
    this.cancelarPrevia();
    this.modelo.aplicarCambio(r.grafo);
    this.oyentes.alAviso(`${r.piezas.length} piezas soldadas en una (${resumen.masaKg.toLocaleString('es-ES', { maximumFractionDigits: 1 })} kg).`);
  }

  separarSeleccion(): void {
    const uid = this.seleccion.find((u) => estaSoldada(this.modelo.vista as GrafoVehiculo, u));
    if (!uid) return;
    const r = desoldar(this.modelo.grafo, uid);
    if (!r.ok) {
      this.oyentes.alAviso(r.motivo);
      return;
    }
    this.cancelarPrevia();
    this.modelo.aplicarCambio(r.grafo);
    this.oyentes.alAviso(`${r.piezas.length} piezas separadas: siguen unidas, sin la soldadura.`);
  }

  /** Lleva al panel lo que hay que mostrar con la herramienta y la elección de ahora. */
  private sincronizarPanel(): void {
    const h = this.herramienta?.tipo;
    const estado: EstadoPanel = { herramienta: h === 'pieza' || h === 'forma' || h === 'soldar' ? h : null, libre: this.libre, pasoLibreM: this.pasoLibreM, eje: this.eje, giro: null, forma: null, soldar: null, encaje: this.libre ? null : this.modoEncaje };
    const g = this.modelo.vista as GrafoVehiculo;
    if (h === 'pieza') {
      estado.giro = [...this.giroCandidata];
      // BL-T10-CIERRE (BL-F10-VIVO 4 y 7): «⇋ Espejo» en la hoja de colocar; al pegar una pieza, la hoja dice «Pegar · Aleta · Toca dónde va».
      estado.espejo = this.espejo;
      const copia = this.herramienta?.tipo === 'pieza' ? this.herramienta.copia : undefined;
      if (copia) estado.pegando = copia.nombre;
    }
    if (h === 'forma') {
      const e = this.piezaElegida();
      if (e) {
        estado.giro = [...e.p.rotacion];
        const d = e.d;
        const soldada = estaSoldada(g, e.p.uid);
        const rangos = rangosDe(d);
        if (d && rangos && !soldada) {
          const par = parametrosEfectivos(d, e.p.parametros);
          estado.forma = {
            nombre: d.nombre,
            ajustable: true,
            parametros: par,
            rangos,
            medidas: medidasLocales(colliderEscalado(d, e.p)),
            masaKg: masaKg(d, e.p),
            volumenM3: volumenM3(d, e.p),
          };
        } else if (d) {
          estado.forma = {
            nombre: d.nombre,
            ajustable: false,
            motivo: soldada ? 'Está soldada: ajusta su forma antes de soldar, o sepárala.' : `${d.nombre} no tiene forma ajustable: solo las piezas de estructura.`,
            parametros: parametrosPorDefecto(d),
            rangos: rangos ?? { escala: [1, 1], densidadKgM3: [1, 1], ahusado: [0, 0] },
            medidas: [0, 0, 0],
            masaKg: masaKg(d, e.p),
            volumenM3: volumenM3(d, e.p),
          };
        }
      }
    }
    if (h === 'soldar') {
      const ev = evaluarSoldadura(g, this.def, this.seleccion);
      const todas = new Set(this.seleccion.flatMap((u) => miembrosDe(g, u)));
      const resumen = resumenDe(g, this.def, [...todas]);
      estado.soldar = {
        elegidas: this.seleccion.length,
        piezas: todas.size,
        puede: ev.ok,
        yaSoldada: this.seleccion.some((u) => estaSoldada(g, u)),
        masaKg: resumen.masaKg,
        ...(!ev.ok && this.seleccion.length >= 2 ? { motivo: ev.motivo } : {}),
      };
    }
    // F9 (cierre de la tanda 3): la hoja muestra solo las pestañas que aplican a lo elegido, y Material pasa de Ajustar a Modelar · Forma.
    estado.pestanasModelar = this.sel.pestanas('modelar') as PestanaModelar[];
    estado.pestanasConectar = this.sel.pestanas('conectar') as PestanaConectar[];
    if (estado.forma) {
      const e = this.piezaElegida();
      if (e?.d && puedeElegirMaterial(e.d)) {
        const opciones = opcionesDeMaterial(e.d).filter((o) => o.permitido).map((o) => ({ id: o.id as string, nombre: o.nombre }));
        estado.forma.material = { actual: e.p.material ?? e.d.material ?? opciones[0]?.id ?? '', opciones };
      }
    }
    this.panel.actualizar(estado);
    this.panelUnir.fijarPestanas(this.sel.pestanas('conectar') as PestanaConectar[]);
    this.panelEsc.actualizar(h === 'esculpir' ? { ...this.estadoEsculpir(), pestanasModelar: this.sel.pestanas('modelar') as PestanaModelar[] } : null);
    this.panelUnir.actualizar(h === 'unir' ? this.estadoUnir() : null, mecanismosEnVivo(), h === 'unir' ? reconocerMecanismos(this.modelo.grafo, this.def) : []);
    this.panelBoceto.actualizar(h === 'boceto' ? this.estadoBoceto() : null);
    this.panelMotor.actualizar(this.estadoAjustar());
    // F6 (D-35): los motores que detonan se ven en amarillo o en rojo en la escena, también mientras se arrastra una barra.
    const elegida = this.piezaElegida();
    const previaDet = this.previaMecanica && elegida ? { uid: elegida.p.uid, config: this.previaMecanica.config } : null;
    this.escena.marcarDetonacion(detonacionesDeGrafo(this.modelo.grafo, this.def, previaDet));
    const sel = this.piezaElegida();
    this.piezaVista = h === 'ajustar' && sel ? structuredClone(sel.p) : null;
    this.refrescarControles();
  }

  // ——— Ajustar: motor de cilindros y material (D-31, D-32, D-33) ———

  private reiniciarAjustar(): void {
    this.cilindroSel = 0;
    this.previaMotor = null;
    this.materialMirado = null;
    this.materialPendiente = null;
    this.previaActuador = null;
    this.previaRueda = null;
    this.previaAjuste = null;
    this.avisoAjuste = null;
    this.piezaVista = null;
    this.filasUltimas = null;
  }

  /** Guarda qué le cambió a la pieza elegida con lo último que pasó en el modelo (aplicar, deshacer o rehacer): son las filas ▲▼ de «Último cambio». */
  private registrarCambioAjuste(): void {
    if (this.herramienta?.tipo !== 'ajustar') return;
    const e = this.piezaElegida();
    const antes = this.piezaVista;
    if (!e?.d || !antes || antes.uid !== e.p.uid) {
      this.filasUltimas = null;
      return;
    }
    if (JSON.stringify(antes) === JSON.stringify(e.p)) return;
    this.previaMotor = null;
    this.previaActuador = null;
    this.previaRueda = null;
    this.previaAjuste = null;
    this.materialMirado = null;
    this.materialPendiente = null;
    const tipoCambio = tipoDeAjuste(e.d);
    this.filasUltimas =
      tipoCambio === 'motor'
        ? filasDeMotor(this.def, antes, e.p)
        : tipoCambio === 'actuador'
          ? filasDeActuador(e.d, antes, e.p)
          : tipoCambio === 'rueda'
            ? filasDeRueda(this.modelo.grafo, this.def, e.p.uid, medidaActualDeRueda(e.d, antes), medidaActualDeRueda(e.d, e.p))
            : tipoCambio === 'cilindro' || tipoCambio === 'escape'
              ? filasDeAjustePieza(this.modelo.grafo, this.def, antes, e.p)
              : filasDeMaterial(this.def, antes, e.p);
  }

  /** La pieza elegida con la configuración de motor o el material que se está mirando, sin aplicar. */
  private piezaConPrevia(): PiezaColocada | null {
    const e = this.piezaElegida();
    if (!e?.d) return null;
    const mirado = this.materialPendiente ?? this.materialMirado;
    const g = this.modelo.grafo;
    if (this.previaRueda) return { ...structuredClone(e.p), rueda: { ...this.previaRueda } };
    if (this.previaAjuste && this.previaAjuste.uid === e.p.uid) return structuredClone(this.previaAjuste);
    if (this.previaActuador) {
      const r = grafoConActuador(g, this.def, e.p.uid, this.previaActuador);
      return r?.piezas.find((p) => p.uid === e.p.uid) ?? null;
    }
    if (this.previaMotor) {
      const r = grafoConMotor(g, this.def, e.p.uid, this.previaMotor.config);
      return r.grafo.piezas.find((p) => p.uid === e.p.uid) ?? null;
    }
    if (mirado) {
      const r = grafoConMaterial(g, this.def, e.p.uid, mirado === 'fabrica' ? null : mirado);
      return r.ok ? (r.grafo.piezas.find((p) => p.uid === e.p.uid) ?? null) : null;
    }
    return null;
  }

  private estadoAjustar(): EstadoPanelMotor {
    const vacio: EstadoPanelMotor = { abierto: this.herramienta?.tipo === 'ajustar', pieza: null, filas: [], etiquetaVista: 'Ahora', material: null, motor: null, actuador: null, banco: null };
    const e = this.piezaElegida();
    if (!vacio.abierto || !e?.d) return vacio;
    const d = e.d;
    const tipo = tipoDeAjuste(d);
    const previa = this.piezaConPrevia();
    const hayPrevia = previa !== null && JSON.stringify(previa) !== JSON.stringify(e.p);
    const filasDe = (a: PiezaColocada, b: PiezaColocada) =>
      tipo === 'motor'
        ? filasDeMotor(this.def, a, b)
        : tipo === 'actuador'
          ? filasDeActuador(d, a, b)
          : tipo === 'rueda'
            ? filasDeRueda(this.modelo.grafo, this.def, a.uid, medidaActualDeRueda(d, a), medidaActualDeRueda(d, b))
            : tipo === 'cilindro' || tipo === 'escape'
              ? filasDeAjustePieza(this.modelo.grafo, this.def, a, b)
              : filasDeMaterial(this.def, a, b);
    const g = this.modelo.vista;
    const ancla = g.anclaBanco ? g.piezas.find((x) => x.uid === g.anclaBanco) : undefined;
    const estado: EstadoPanelMotor = {
      ...vacio,
      pieza: {
        nombre: d.nombre,
        tipo,
        nombreDePieza: {
          uid: e.p.uid,
          actual: nombrePieza(this.modelo.vista as GrafoVehiculo, e.p.uid, this.def),
          propio: e.p.nombre !== undefined,
          sub: tipo === 'actuador' && d.actuador ? `${d.nombre} · ${configuracionDeActuador(e.p, d.actuador).grupo === null ? 'sin tecla' : `tecla ${configuracionDeActuador(e.p, d.actuador).grupo}`}` : d.nombre,
        },
        ...(tipo === 'ninguno' ? { motivo: `${d.nombre} no tiene material, motor ni mecanismo que ajustar.` } : {}),
      },
      aviso: tipo === 'actuador' ? avisoDeActuador(this.modelo.vista as GrafoVehiculo, this.def, e.p.uid) : null,
      banco: { anclada: g.anclaBanco === e.p.uid, otra: ancla && ancla.uid !== e.p.uid ? (this.def(ancla.tipo)?.nombre ?? null) : null },
      filas: tipo === 'ninguno' ? [] : hayPrevia ? filasDe(e.p, previa!) : (this.filasUltimas ?? filasDe(e.p, e.p)),
      etiquetaVista: hayPrevia ? 'Vista previa · antes de aplicar' : this.filasUltimas ? 'Último cambio' : 'Ahora',
    };
    if (tipo === 'motor') {
      const config = this.previaMotor?.config ?? configuracionDe(d, e.p);
      const ev = evaluarMotor(config);
      this.cilindroSel = Math.min(this.cilindroSel, Math.max(0, config.cilindros.length - 1));
      estado.motor = { cilindros: config.cilindros, elegido: this.cilindroSel, valida: ev.valida, ...(ev.motivo ? { motivo: ev.motivo } : {}), notas: [...(this.previaMotor?.notas ?? []), ...ev.notas] };
      // F6: «Por dentro» (curva, cifras, detonación y barras), con la de antes mientras se arrastra una barra.
      estado.pestanaMotor = this.pestanaMotor;
      if (this.pestanaMotor === 'por-dentro') {
        const aplicada = configuracionDe(d, e.p);
        const actual = this.previaMecanica?.config ?? aplicada;
        const datos = datosPorDentro(actual, { antes: this.previaMecanica ? aplicada : null, sinCombustible: !tieneTanqueCableado(this.modelo.grafo, this.def, e.p.uid) });
        const nivel = datos.detonacion.nivel;
        estado.porDentro = {
          datos,
          rangos: Object.fromEntries(BARRAS_MECANICA.map((b) => [b, rangoDeBarra(b, actual)])) as Record<BarraMecanica, ReturnType<typeof rangoDeBarra>>,
          previa: this.previaMecanica !== null,
          recortado: this.previaMecanica?.recortado ?? this.recorteMecanica ?? this.recortesAlCargar.get(e.p.uid) ?? null,
          colorEscena: nivel === 'fuerte' ? 'En rojo en la escena: detona fuerte.' : nivel === 'leve' ? 'En amarillo en la escena: detona un poco.' : 'Con su color de siempre en la escena.',
        };
      }
    }
    if (tipo === 'actuador' && d.actuador) {
      const config = this.previaActuador ?? configuracionDeActuador(e.p, d.actuador);
      estado.actuador = {
        unidad: unidadPosicion(d.actuador),
        recorrido: [...d.actuador.recorrido],
        paso: pasoDeActuador(d.actuador),
        decimales: decimalesDeActuador(d.actuador),
        grupo: config.grupo,
        modo: config.modo,
        reposo: config.reposo,
        activo: config.activo,
        tambienMueve: tambienMueve(this.modelo.vista as GrafoVehiculo, this.def, e.p, config),
        notas: [],
        // BL-MEC: la bisagra con motor puede girar sin tope (para una manivela).
        ...(rpmMaxDeActuador(d.actuador) > 0 ? { giro: { rpm: config.giro?.rpm ?? null, rpmMax: rpmMaxDeActuador(d.actuador) } } : {}),
      };
    }
    if (tipo === 'rueda' && esRuedaAjustable(d)) {
      const m = this.previaRueda ?? medidaActualDeRueda(d, e.p);
      const llantaPct = this.previaRueda?.llantaPct ?? medidaActualDeRueda(d, e.p).llantaPct;
      estado.rueda = { radioM: m.radioM, anchoM: m.anchoM, llantaPct, radio: rangoDeRueda(d, 'radioM'), ancho: rangoDeRueda(d, 'anchoM'), llanta: rangoDeRueda(d, 'llantaPct') };
    }
    if (tipo === 'cilindro' || tipo === 'escape') {
      const marcha = tipo === 'escape' ? marchaDePieza(d, this.previaAjuste?.uid === e.p.uid ? this.previaAjuste : e.p) : null;
      estado.ajustes = {
        ...(marcha ? { marcha } : {}),
        filas: filasAjustePieza(d, this.previaAjuste?.uid === e.p.uid ? this.previaAjuste : e.p),
        aviso: this.avisoAjuste,
        nota:
          tipo === 'cilindro'
            ? 'La carrera y la biela las da la manivela y la biela que uniste; aquí se ajusta el cilindro. Pruébalo en el banco.'
            : 'El escape avanza un diente por período del péndulo. Pruébalo en el banco: ahí se ve el período en s.',
      };
    }
    if (tipo === 'material' || tipo === 'motor' || tipo === 'rueda' || tipo === 'cilindro' || tipo === 'escape') {
      const opciones = opcionesDeMaterial(d);
      const puedeElegir = puedeElegirMaterial(d);
      const deFabrica = d.material ? (materialDe(d.material)?.nombre ?? d.material) : '—';
      const pendiente = this.materialPendiente ?? this.materialMirado;
      const nota = !puedeElegir
        ? `Esta pieza viene en ${deFabrica.toLowerCase()} y no admite otro material.`
        : esParametrica(d) && e.p.material
          ? 'Con material elegido, la masa usa la densidad del material: el deslizador de densidad de «Forma» no cuenta.'
          : undefined;
      estado.material = { elegido: e.p.material ?? 'fabrica', pendiente, opciones, deFabrica, puedeElegir, ...(nota ? { nota } : {}) };
    }
    return estado;
  }

  // ——— Ajustar: mecanismos (D-39) y banco (D-44) ———

  /** Mientras se arrastra un deslizador de reposo o activo: se ve el antes y después y el mecanismo, sin aplicar. */
  private previsualizarPosicion(campo: CampoPosicion, valor: number): void {
    const e = this.piezaElegida();
    if (!e?.d?.actuador) return;
    this.previaActuador = cambiarActuador(e.d, e.p, { [campo]: valor }).config;
    this.sincronizarPanel();
  }

  /** Aplica un cambio de grupo, modo, reposo o activo como UN paso de deshacer. Un valor fuera del recorrido se recorta y se avisa. */
  private aplicarActuador(cambio: CambioActuador): void {
    const e = this.piezaElegida();
    this.previaActuador = null;
    if (!e?.d?.actuador) return this.sincronizarPanel();
    const r = cambiarActuador(e.d, e.p, cambio);
    for (const n of r.notas) this.oyentes.alAviso(n);
    if (!mismaConfiguracion(configuracionDeActuador(e.p, e.d.actuador), r.config) || !e.p.actuador) {
      if (!this.modelo.fijarActuador(e.p.uid, r.config)) this.sincronizarPanel();
    } else this.sincronizarPanel();
  }

  // ——— Ajustar: radio y ancho de la rueda (D-43) ———

  /** Mientras se arrastra un deslizador de radio o de ancho: se ven las cifras de antes y después, sin aplicar. */
  private previsualizarRueda(campo: CampoRueda, valor: number): void {
    const e = this.piezaElegida();
    if (!e?.d || !esRuedaAjustable(e.d)) return;
    this.previaRueda = cambiarRueda(e.d, e.p, campo, valor).config;
    this.sincronizarPanel();
  }

  /** Aplica el radio o el ancho como UN paso de deshacer. Un valor fuera de rango se recorta y se avisa en el panel. */
  private aplicarRueda(campo: CampoRueda, valor: number): void {
    const e = this.piezaElegida();
    const base = this.previaRueda;
    this.previaRueda = null;
    if (!e?.d || !esRuedaAjustable(e.d)) return this.sincronizarPanel();
    // Si el deslizador ya movió el otro campo en la vista previa, se parte de ahí: no se pierde.
    const pieza = base ? { ...e.p, rueda: base } : e.p;
    const r = cambiarRueda(e.d, pieza, campo, valor);
    if (r.aviso) this.oyentes.alAviso(r.aviso);
    if (mismaMedida(r.config, medidaActualDeRueda(e.d, e.p))) return this.sincronizarPanel();
    if (!this.modelo.fijarRueda(e.p.uid, r.config)) this.sincronizarPanel();
  }

  /** F6: mientras se arrastra un deslizador del cilindro o del escape: las cifras de antes y después, sin aplicar. */
  private previsualizarAjuste(campo: CampoAjustePieza, valor: number): void {
    const e = this.piezaElegida();
    if (!e?.d || !tipoDeAjustePieza(e.d)) return;
    const base = this.previaAjuste?.uid === e.p.uid ? this.previaAjuste : e.p;
    this.previaAjuste = cambiarAjustePieza(e.d, base, campo, valor).pieza;
    this.sincronizarPanel();
  }

  /** F6: aplica un valor del cilindro (por `fijarMotor`) o del escape como UN paso de deshacer. Fuera de rango se recorta y se avisa. */
  private aplicarAjuste(campo: CampoAjustePieza, valor: number): void {
    const e = this.piezaElegida();
    const base = this.previaAjuste?.uid === e?.p.uid ? this.previaAjuste : null;
    this.previaAjuste = null;
    if (!e?.d) return this.sincronizarPanel();
    const tipo = tipoDeAjustePieza(e.d);
    if (!tipo) return this.sincronizarPanel();
    const r = cambiarAjustePieza(e.d, base ?? e.p, campo, valor);
    this.avisoAjuste = r.aviso ?? null;
    if (r.aviso) this.oyentes.alAviso(r.aviso);
    if (tipo === 'cilindro') {
      if (!r.pieza.motor || !this.modelo.fijarMotor(e.p.uid, r.pieza.motor)) this.sincronizarPanel();
      return;
    }
    if (JSON.stringify(r.pieza.escape) === JSON.stringify(e.p.escape)) return this.sincronizarPanel();
    this.modelo.aplicarCambio(grafoConPieza(this.modelo.grafo, r.pieza));
  }

  /** Ancla la pieza elegida a la mesa del banco de pruebas, o la suelta. Un solo paso de deshacer; reemplaza a la que estuviera anclada. */
  private anclarAlBanco(si: boolean): void {
    const e = this.piezaElegida();
    if (!e?.d) return;
    if (!this.modelo.fijarAnclaBanco(si ? e.p.uid : null)) return this.sincronizarPanel();
    this.oyentes.alAviso(si ? `${e.d.nombre} anclada a la mesa del banco.` : `${e.d.nombre} ya no está anclada al banco.`);
  }

  private previsualizarCampoMotor(i: number, campo: CampoCilindro, valor: number): void {
    const e = this.piezaElegida();
    if (!e?.d || tipoDeAjuste(e.d) !== 'motor') return;
    this.previaMotor = cambiarCilindro(configuracionDe(e.d, e.p), i, campo, valor);
    this.sincronizarPanel();
  }

  private aplicarConfigMotor(c: CambioConfig): void {
    const e = this.piezaElegida();
    this.previaMotor = null;
    if (!e?.d) return this.sincronizarPanel();
    const r = grafoConMotor(this.modelo.grafo, this.def, e.p.uid, c.config);
    for (const n of c.notas) this.oyentes.alAviso(n);
    if (!r.ok) {
      this.oyentes.alAviso(`No se puede aplicar: ${r.motivo}.`);
      return this.sincronizarPanel();
    }
    const a = ajusteDe(r.grafo, e.p.uid);
    if (!a || !this.modelo.fijarMotor(e.p.uid, a.motor)) this.sincronizarPanel();
  }

  /** F6: mientras se arrastra una barra de «Por dentro»: la curva de antes y la de ahora, sin aplicar. */
  private previsualizarMecanica(barra: BarraMecanica, valor: number): void {
    const e = this.piezaElegida();
    if (!e?.d || tipoDeAjuste(e.d) !== 'motor') return;
    this.previaMecanica = cambiarMecanica(configuracionDe(e.d, e.p), barra, valor);
    this.sincronizarPanel();
  }

  /** F6: aplica una barra de «Por dentro» como UN paso de deshacer (por `ModeloVehiculo.fijarMotor`). Un valor fuera de rango se recorta y se avisa. */
  private aplicarMecanica(barra: BarraMecanica, valor: number): void {
    const e = this.piezaElegida();
    this.previaMecanica = null;
    if (!e?.d || tipoDeAjuste(e.d) !== 'motor') return this.sincronizarPanel();
    const c = cambiarMecanica(configuracionDe(e.d, e.p), barra, valor);
    this.recorteMecanica = c.recortado ?? null;
    this.recortesAlCargar.delete(e.p.uid);
    if (JSON.stringify(c.config.mecanica) === JSON.stringify(configuracionDe(e.d, e.p).mecanica)) {
      if (c.recortado) this.oyentes.alAviso(c.recortado);
      return this.sincronizarPanel();
    }
    this.aplicarConfigMotor(c);
  }

  private aplicarCampoMotor(i: number, campo: CampoCilindro, valor: number): void {
    const e = this.piezaElegida();
    if (!e?.d || tipoDeAjuste(e.d) !== 'motor') return;
    this.aplicarConfigMotor(cambiarCilindro(configuracionDe(e.d, e.p), i, campo, valor));
  }

  private fijarCilindros(n: number): void {
    const e = this.piezaElegida();
    if (!e?.d || tipoDeAjuste(e.d) !== 'motor') return;
    const c = fijarNumeroDeCilindros(configuracionDe(e.d, e.p), n);
    if (c.config.cilindros.length === configuracionDe(e.d, e.p).cilindros.length) {
      for (const nota of c.notas) this.oyentes.alAviso(nota);
      return this.sincronizarPanel();
    }
    // El cilindro nuevo queda elegido; al quitar, el último que queda.
    this.cilindroSel = n > configuracionDe(e.d, e.p).cilindros.length ? c.config.cilindros.length - 1 : Math.min(this.cilindroSel, c.config.cilindros.length - 1);
    this.aplicarConfigMotor(c);
  }

  /** Con el ratón o el teclado se aplica de una vez; con un dedo, el primer toque muestra la vista previa y el segundo (o «Aplicar») la aplica. */
  private elegirMaterial(m: MaterialElegido, confirmar: boolean): void {
    if (!confirmar && this.materialPendiente !== m) {
      this.materialPendiente = m;
      return this.sincronizarPanel();
    }
    this.aplicarMaterial(m);
  }

  private aplicarMaterial(m: MaterialElegido): void {
    const e = this.piezaElegida();
    this.materialPendiente = null;
    this.materialMirado = null;
    if (!e?.d) return this.sincronizarPanel();
    const r = grafoConMaterial(this.modelo.grafo, this.def, e.p.uid, m === 'fabrica' ? null : m);
    if (!r.ok) {
      this.oyentes.alAviso(`No se puede aplicar: ${r.motivo}.`);
      return this.sincronizarPanel();
    }
    const a = ajusteDe(r.grafo, e.p.uid);
    if (!a) return this.sincronizarPanel();
    const cambio: { material: typeof a.material; motor?: typeof a.motor } = { material: a.material };
    if (a.motor || e.p.motor) cambio.motor = a.motor;
    if (this.modelo.ajustarPieza(e.p.uid, cambio)) this.oyentes.alAviso(`${e.d.nombre}: material ${m === 'fabrica' ? 'de fábrica' : (materialDe(m)?.nombre.toLowerCase() ?? m)}.`);
    else this.sincronizarPanel();
  }


  // ——— Esculpir (`esculpido-piezas`, D-29) ———

  private esTelefono(): boolean {
    return esTelefono();
  }

  private opEsc(): { vecinas: ModoVecinas } {
    return { vecinas: this.vecinas };
  }

  private reiniciarEsculpir(): void {
    this.puntoSel = null;
    this.huecoSel = null;
    this.modoSumar = false;
    this.modoLinea = false;
    this.referencia = null;
    this.previaEsc = null;
    this.arrastre = null;
  }

  private piezaParaEsculpir(): { p: PiezaColocada; nombre: string } | null {
    const e = this.piezaElegida();
    return e?.d ? { p: e.p, nombre: e.d.nombre } : null;
  }

  private estaEsculpiendo(): boolean {
    const e = this.piezaParaEsculpir();
    return this.herramienta?.tipo === 'esculpir' && !!e && motivoNoEsculpible(this.modelo.vista as GrafoVehiculo, this.def, e.p.uid) === null;
  }

  /** La forma que se muestra ahora: la que se está arrastrando, o la de la pieza. */
  private esculpidoMostrado(): Esculpido | null {
    if (this.previaEsc?.esculpido) return this.previaEsc.esculpido;
    const e = this.piezaParaEsculpir();
    return e ? esculpidoActual(this.modelo.vista as GrafoVehiculo, this.def, e.p.uid) : null;
  }

  private aMundo(p: PiezaColocada, local: Vec3): Vec3 {
    const v = new Vector3(...local).applyQuaternion(cuaternionDe(p.rotacion)).add(new Vector3(...p.posicion));
    return [v.x, v.y, v.z];
  }

  private aLocal(p: PiezaColocada, mundo: Vec3): Vec3 {
    const v = new Vector3(...mundo).sub(new Vector3(...p.posicion)).applyQuaternion(cuaternionDe(p.rotacion).invert());
    return [v.x, v.y, v.z];
  }

  private snap(v: number, libre = this.paso === 'libre'): number {
    const paso = libre ? PASO_LIBRE_M : PASO_PUNTO_M;
    return Math.round(Math.round(v / paso) * paso * 1e4) / 1e4;
  }

  /** Los puntos de control, las marcas de arista y el hueco elegido, en la escena. */
  private refrescarControles(): void {
    if (this.herramienta?.tipo === 'boceto') return this.dibujarBoceto();
    const e = this.piezaParaEsculpir();
    const esc = this.herramienta?.tipo === 'esculpir' && e && this.estaEsculpiendo() ? this.esculpidoMostrado() : null;
    if (!e || !esc) {
      this.escena.mostrarControles(null);
      return;
    }
    const h = esc.huecos.find((x) => x.id === this.huecoSel);
    const seg: number[] = [];
    if (h) {
      const l = segmentosHueco(h);
      for (let i = 0; i < l.length; i += 3) seg.push(...this.aMundo(e.p, [l[i]!, l[i + 1]!, l[i + 2]!]));
    }
    const a = this.arrastre;
    if (a?.tipo === 'linea' && a.movido) seg.push(...a.desde, ...a.hasta);
    this.escena.mostrarControles({
      puntos: esc.puntos.map((pt) => ({ posicion: this.aMundo(e.p, pt.posicion), elegido: pt.id === this.puntoSel })),
      marcas: this.modoSumar ? aristasConCentro(esc).map((a) => this.aMundo(e.p, a.centro)) : [],
      hueco: seg.length ? seg : null,
    });
  }

  private estadoEsculpir(): EstadoEsculpir {
    const e = this.piezaParaEsculpir();
    const g = this.modelo.vista as GrafoVehiculo;
    const base: EstadoEsculpir = {
      nombre: e?.nombre ?? '',
      esculpible: false,
      masaKg: 0,
      volumenM3: 0,
      antes: null,
      paso: this.paso,
      pasoM: this.paso === 'libre' ? PASO_LIBRE_M : PASO_PUNTO_M,
      puntos: [],
      puntoElegido: null,
      modoSumar: false,
      vecinas: this.vecinas,
      conVecinas: false,
      soldadaCon: 0,
      huecos: [],
      huecoElegido: null,
      esculpida: false,
      choque: null,
      puedeSumarPunto: false,
      puedeSumarHueco: false,
      puedeSumarCorte: false,
      modoLinea: false,
    };
    if (!e) return { ...base, nombre: '', motivo: 'Toca un bloque para esculparlo.' };
    const no = motivoNoEsculpible(g, this.def, e.p.uid);
    if (no) return { ...base, motivo: `${e.nombre}: ${no}.` };
    const d = this.def(e.p.tipo)!;
    const esc = this.esculpidoMostrado()!;
    const mostrada = this.previaEsc?.ok ? (this.previaEsc.grafo.piezas.find((x) => x.uid === e.p.uid) ?? e.p) : e.p;
    const hecha = esculpidaDe(d, mostrada);
    return {
      ...base,
      esculpible: true,
      masaKg: masaKg(d, mostrada),
      volumenM3: volumenM3(d, mostrada),
      antes: this.referencia ? { masaKg: this.referencia.masaKg, volumenM3: this.referencia.volumenM3 } : null,
      puntos: esc.puntos.map((p) => ({ id: p.id, posicion: p.posicion, sumado: !!p.arista })),
      puntoElegido: this.puntoSel && esc.puntos.some((p) => p.id === this.puntoSel) ? this.puntoSel : null,
      modoSumar: this.modoSumar,
      conVecinas: g.uniones.some((u) => u.a.pieza === e.p.uid || u.b.pieza === e.p.uid),
      soldadaCon: miembrosDe(g, e.p.uid).length - 1,
      huecos: esc.huecos,
      huecoElegido: this.huecoSel && esc.huecos.some((h) => h.id === this.huecoSel) ? this.huecoSel : null,
      esculpida: !!mostrada.esculpido,
      choque: hecha ? textoChoque(hecha.colliders()) : null,
      puedeSumarPunto: esc.puntos.length < MAX_PUNTOS_CONTROL,
      puedeSumarHueco: esc.huecos.filter((h) => h.tipo !== 'corte').length < MAX_HUECOS,
      puedeSumarCorte: esc.huecos.filter((h) => h.tipo === 'corte').length < MAX_CORTES,
      modoLinea: this.modoLinea,
    };
  }

  /** Qué hay bajo el dedo o el cursor: un punto de control (o, sumando, el medio de una arista). */
  private controlCerca(x: number, y: number, radio: number): { tipo: 'punto'; id: string } | { tipo: 'marca'; arista: [string, string] } | null {
    const e = this.piezaParaEsculpir();
    const esc = this.esculpidoMostrado();
    if (!e || !esc) return null;
    const cerca = (mundo: Vec3) => {
      const s = this.escena.aPantalla(mundo);
      return Math.hypot(s.x - x, s.y - y);
    };
    let mejor: { d: number; r: { tipo: 'punto'; id: string } | { tipo: 'marca'; arista: [string, string] } } | null = null;
    if (this.modoSumar) {
      // BL-MOD: un rombo tapado por la propia pieza (del otro lado) no se toca.
      const r = this.escena.rayoPantalla(x, y);
      const hasta = this.tocarSuperficie(x, y)?.distancia ?? Infinity;
      const visible = (m: Vec3) => Math.hypot(m[0] - r.origen[0], m[1] - r.origen[1], m[2] - r.origen[2]) <= hasta + 0.03;
      // BL-MOD: el rombo del medio de una arista gana solo si se toca casi encima; si no, el toque suma el punto donde cae (sumarDondeToca).
      for (const a of aristasConCentro(esc)) {
        const m = this.aMundo(e.p, a.centro);
        const d = cerca(m);
        if (d <= radio * 0.6 && visible(m) && (!mejor || d < mejor.d)) mejor = { d, r: { tipo: 'marca', arista: a.arista } };
      }
      // Sumando, un toque sobre la pieza suma ahí (o elige el punto que esté a menos de 4 cm): no se toman los puntos por cercanía en pantalla.
      return mejor?.r ?? null;
    }
    for (const pt of esc.puntos) {
      const d = cerca(this.aMundo(e.p, pt.posicion));
      if (d <= radio && (!mejor || d < mejor.d)) mejor = { d, r: { tipo: 'punto', id: pt.id } };
    }
    return mejor?.r ?? null;
  }

  private alBajarControl(e: PointerEvent): void {
    // BL-T10-CIERRE (tarea H, Wlady 1a): con Modelar abierto en «Forma», agarrar una esquina de la pieza elegida pasa a «Puntos» y la arrastra en el mismo
    // gesto (antes el toque soltaba la pieza y hacía falta tocar la pestaña «Puntos»: un paso más).
    if (this.activo && e.target === this.escena.lienzo && !this.arrastre && this.herramienta?.tipo === 'forma') {
      const pe = this.piezaParaEsculpir();
      const radio = e.pointerType === 'mouse' ? 16 : 30;
      if (pe && motivoNoEsculpible(this.modelo.vista as GrafoVehiculo, this.def, pe.p.uid) === null && this.controlCerca(e.clientX, e.clientY, radio)?.tipo === 'punto')
        this.elegirPestana('puntos');
    }
    if (!this.activo || e.target !== this.escena.lienzo || !this.estaEsculpiendo() || this.arrastre) return;
    this.ultimoTipoPuntero = e.pointerType;
    if (this.modoLinea) {
      // BL-MOD parte 3: la línea del corte se traza sobre el plano de la cámara que pasa por el centro de la pieza.
      const p = this.piezaParaEsculpir()!.p;
      const desde = this.escena.puntoEnPlanoCamara(e.clientX, e.clientY, p.posicion);
      if (!desde) return;
      e.stopPropagation();
      e.preventDefault();
      this.escena.congelarReserva(true);
      try {
        this.escena.lienzo.setPointerCapture(e.pointerId);
      } catch {
        /* sin captura */
      }
      this.arrastre = { tipo: 'linea', pointerId: e.pointerId, x: e.clientX, y: e.clientY, movido: false, desde, hasta: desde, vista: this.escena.rayoPantalla(e.clientX, e.clientY).dir, base: this.modelo.grafo };
      this.referencia = this.valoresDe(this.modelo.grafo, p.uid);
      return;
    }
    const c = this.controlCerca(e.clientX, e.clientY, e.pointerType === 'mouse' ? 16 : 30);
    if (!c) {
      if (this.modoSumar && this.sumarDondeToca(e.clientX, e.clientY)) (e.stopPropagation(), e.preventDefault());
      return;
    }
    e.stopPropagation();
    e.preventDefault();
    this.escena.congelarReserva(true);
    try {
      this.escena.lienzo.setPointerCapture(e.pointerId);
    } catch {
      /* sin captura, el arrastre sigue por los eventos del contenedor */
    }
    if (c.tipo === 'marca') {
      this.arrastre = { tipo: 'marca', arista: c.arista, pointerId: e.pointerId, x: e.clientX, y: e.clientY, movido: false };
      return;
    }
    const p = this.piezaParaEsculpir()!.p;
    const pt = this.esculpidoMostrado()!.puntos.find((x) => x.id === c.id)!;
    const mundo = this.aMundo(p, pt.posicion);
    this.puntoSel = c.id;
    this.modoSumar = false;
    // Los ▲▼ del panel comparan con lo que había antes de este gesto.
    this.referencia = this.valoresDe(this.modelo.vista as GrafoVehiculo, p.uid);
    const bajo = this.escena.puntoEnPlanoCamara(e.clientX, e.clientY, mundo) ?? mundo;
    this.arrastre = {
      tipo: 'punto',
      id: c.id,
      pointerId: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      movido: false,
      base: this.modelo.grafo,
      origenMundo: mundo,
      desfase: [mundo[0] - bajo[0], mundo[1] - bajo[1], mundo[2] - bajo[2]],
    };
    this.sincronizarPanel();
  }

  private alMoverControl(e: PointerEvent): void {
    const a = this.arrastre;
    if (!a || e.pointerId !== a.pointerId) return;
    e.stopPropagation();
    if (!a.movido && Math.hypot(e.clientX - a.x, e.clientY - a.y) < 5) return;
    a.movido = true;
    if (a.tipo === 'linea') {
      const pieza = this.piezaParaEsculpir();
      const hasta = pieza && this.escena.puntoEnPlanoCamara(e.clientX, e.clientY, pieza.p.posicion);
      if (!pieza || !hasta) return;
      a.hasta = hasta;
      this.previsualizarEscultura(cortarConLinea(a.base, this.def, pieza.p.uid, a.desde, a.hasta, a.vista, false, this.opEsc()), 'Cortar con línea');
      return;
    }
    if (a.tipo !== 'punto') return;
    const pieza = this.piezaParaEsculpir();
    if (!pieza) return;
    const bajo = this.escena.puntoEnPlanoCamara(e.clientX, e.clientY, a.origenMundo);
    if (!bajo) return;
    const mundo: Vec3 = [bajo[0] + a.desfase[0], bajo[1] + a.desfase[1], bajo[2] + a.desfase[2]];
    const local = this.aLocal(pieza.p, mundo).map((v) => this.snap(v)) as Vec3;
    this.previsualizarEscultura(moverPuntoEnConjunto(a.base, this.def, pieza.p.uid, a.id, local, this.opEsc()), `Mover el punto ${a.id}`);
  }

  private alSubirControl(e: PointerEvent): void {
    const a = this.arrastre;
    if (!a || e.pointerId !== a.pointerId) return;
    e.stopPropagation();
    this.arrastre = null;
    this.escena.congelarReserva(false);
    try {
      this.escena.lienzo.releasePointerCapture(e.pointerId);
    } catch {
      /* ya soltado */
    }
    const pieza = this.piezaParaEsculpir();
    if (!pieza) return;
    if (a.tipo === 'marca') {
      if (!a.movido) this.sumarEnArista(a.arista);
      return;
    }
    if (a.tipo === 'linea') {
      const previa = this.previaEsc;
      this.previaEsc = null;
      if (!a.movido || !previa) return this.refrescarControles();
      this.modoLinea = false;
      this.aplicarEscultura(previa, 'Cortar con línea', a.base);
      return;
    }
    const previa = this.previaEsc;
    this.previaEsc = null;
    if (!a.movido || !previa) {
      this.refrescarControles();
      return;
    }
    this.aplicarEscultura(previa, `Mover el punto ${a.id}`, a.base);
  }

  private alCancelarControl(e: PointerEvent): void {
    const a = this.arrastre;
    if (!a || e.pointerId !== a.pointerId) return;
    this.arrastre = null;
    this.escena.congelarReserva(false);
    this.previaEsc = null;
    this.cancelarPrevia();
    this.sincronizarPanel();
  }

  private valoresDe(g: GrafoVehiculo, uid: Uid): { masaKg: number; volumenM3: number } | null {
    const p = g.piezas.find((x) => x.uid === uid);
    const d = p && this.def(p.tipo);
    return p && d ? { masaKg: masaKg(d, p), volumenM3: volumenM3(d, p) } : null;
  }

  /** Mientras se arrastra: el fantasma de la forma que quedaría, la vista previa con ▲▼ y el panel con la masa y el volumen de antes y después. */
  private previsualizarEscultura(r: ResultadoEsculpir, titulo: string): void {
    this.previaEsc = r;
    const pieza = this.piezaParaEsculpir();
    if (!pieza) return;
    const d = this.def(pieza.p.tipo)!;
    const nueva = r.grafo.piezas.find((x) => x.uid === pieza.p.uid) ?? pieza.p;
    this.escena.mostrarFantasma(nueva, d, r.ok);
    const g = this.arrastre?.tipo === 'punto' ? this.arrastre.base : this.modelo.grafo;
    const v: VistaPrevia = {
      titulo: `${titulo} · ${pieza.nombre}`,
      diferencia: diferenciaGrafos(g, r.grafo, this.def),
      valida: r.ok,
      pideConfirmar: false,
      ayuda: r.ok ? 'Suelta para aplicar. Deshacer lo revierte.' : 'Así no se puede aplicar.',
    };
    if (r.motivo) v.motivo = r.motivo;
    if (r.avisos.length) v.nota = r.avisos.join(' ');
    // En el teléfono la tarjeta taparía el vehículo: el panel de esculpir ya muestra la masa y el volumen con ▲▼.
    if (!this.esTelefono()) this.oyentes.alVistaPrevia(v);
    this.panelEsc.actualizar(this.estadoEsculpir());
    this.refrescarControles();
  }

  /** Aplica un cambio de la forma esculpida como un solo paso de deshacer, y muestra lo que cambió (▲▼). */
  private aplicarEscultura(r: ResultadoEsculpir, titulo: string, antes: GrafoVehiculo = this.modelo.grafo): void {
    const pieza = this.piezaParaEsculpir();
    this.cancelarPrevia();
    this.previaEsc = null;
    for (const a of r.avisos) this.oyentes.alAviso(a);
    if (!r.ok) {
      this.oyentes.alAviso(`No se puede aplicar: ${r.motivo ?? 'esa forma no es válida'}.`);
      this.sincronizarPanel();
      return;
    }
    if (pieza && !this.referencia) this.referencia = this.valoresDe(antes, pieza.p.uid);
    if (r.id && r.esculpido?.huecos.some((h) => h.id === r.id)) this.huecoSel = r.id;
    this.modelo.aplicarCambio(r.grafo);
    // BL-T9-CIERRE (BL-F9-VIVO 6): el punto nuevo se elige después de aplicar el cambio: antes, la selección lo validaba contra el grafo viejo (donde no
    // existe) y se quedaba en el punto de antes.
    if (r.id && r.esculpido?.puntos.some((p) => p.id === r.id)) this.puntoSel = r.id;
    if (pieza && !this.esTelefono()) {
      this.oyentes.alVistaPrevia({
        titulo: `${titulo} · ${pieza.nombre}`,
        diferencia: diferenciaGrafos(antes, r.grafo, this.def),
        valida: true,
        pideConfirmar: false,
        ayuda: 'Hecho. Deshacer lo revierte.',
        ...(r.avisos.length ? { nota: r.avisos.join(' ') } : {}),
      });
    }
  }

  /** Un botón del panel: calcula, y si es válido aplica (cada pulsación es un paso de deshacer). */
  private gestoEscultura(titulo: string, hacer: (g: GrafoVehiculo, uid: Uid) => ResultadoEsculpir): void {
    const pieza = this.piezaParaEsculpir();
    if (!pieza || !this.estaEsculpiendo()) return;
    const g = this.modelo.grafo;
    this.referencia = this.valoresDe(g, pieza.p.uid);
    this.aplicarEscultura(hacer(g, pieza.p.uid), titulo, g);
  }

  private empujarPunto(eje: 0 | 1 | 2, sentido: 1 | -1): void {
    const id = this.puntoSel;
    const esc = this.esculpidoMostrado();
    const pt = esc?.puntos.find((x) => x.id === id);
    if (!id || !pt) return this.oyentes.alAviso('Elige un punto de control.');
    const paso = this.paso === 'libre' ? PASO_LIBRE_M : PASO_PUNTO_M;
    const v = pt.posicion[eje]!;
    // Siempre se mueve al menos un paso: de un valor fuera de la grilla, al siguiente punto de la grilla en ese sentido.
    const k = v / paso;
    const nuevo = (sentido > 0 ? Math.floor(k + 1e-9) + 1 : Math.ceil(k - 1e-9) - 1) * paso;
    const pos = [...pt.posicion] as Vec3;
    pos[eje] = Math.round(nuevo * 1e4) / 1e4;
    this.gestoEscultura(`Mover el punto ${id}`, (g, uid) => moverPuntoEnConjunto(g, this.def, uid, id, pos, this.opEsc()));
  }

  /** BL-MOD: dónde toca la pieza elegida el rayo de la pantalla (marco local) y a qué distancia de la cámara (m). */
  private tocarSuperficie(x: number, y: number): { lugar: LugarEnPieza; distancia: number } | null {
    const e = this.piezaParaEsculpir();
    const esc = this.esculpidoMostrado();
    const d = e && this.def(e.p.tipo);
    if (!e || !esc || !d) return null;
    const forma = construirEsculpido(d, esc);
    if (!forma.valido) return null;
    const r = this.escena.rayoPantalla(x, y);
    const origen = this.aLocal(e.p, r.origen);
    const dir = new Vector3(...r.dir).applyQuaternion(cuaternionDe(e.p.rotacion).invert());
    const lugar = lugarEnPieza(forma, esc, origen, [dir.x, dir.y, dir.z]);
    if (!lugar) return null;
    const golpe = lugar.posicion;
    // La distancia del golpe real (no la del punto o la arista a la que se imanta) es la del rayo hasta la cara; basta la del lugar.
    return { lugar, distancia: Math.hypot(golpe[0] - origen[0], golpe[1] - origen[1], golpe[2] - origen[2]) };
  }

  /** BL-MOD: con «Sumar punto», tocar la pieza suma un punto ahí (sobre la arista o libre en la cara). true si tocó la pieza. */
  private sumarDondeToca(x: number, y: number): boolean {
    const lugar = this.tocarSuperficie(x, y)?.lugar;
    if (!lugar) return false;
    if (lugar.tipo === 'punto') {
      this.puntoSel = lugar.id;
      this.modoSumar = false;
      this.sincronizarPanel();
      return true;
    }
    this.modoSumar = false;
    this.gestoEscultura(lugar.tipo === 'arista' ? 'Sumar un punto en la arista' : 'Sumar un punto libre', (g, uid) => sumarPuntoEn(g, this.def, uid, lugar, this.opEsc()));
    return true;
  }

  private sumarEnArista(arista: [string, string]): void {
    this.modoSumar = false;
    this.gestoEscultura('Sumar un punto', (g, uid) => sumarPunto(g, this.def, uid, arista, this.opEsc()));
  }

  private quitarPuntoElegido(): void {
    const id = this.puntoSel;
    if (!id) return;
    this.puntoSel = null;
    this.gestoEscultura('Quitar un punto', (g, uid) => quitarPunto(g, this.def, uid, id, this.opEsc()));
  }

  private invertirCorte(): void {
    const h = this.huecoActual();
    if (h?.tipo !== 'corte') return;
    // El mismo plano, mirando al otro lado: se quita la otra parte.
    this.cambiarHuecoElegido({ normal: h.normal.map((x) => -x) as Vec3 });
  }

  private sumarHueco(tipo: 'caja' | 'cilindro' | 'corte'): void {
    this.gestoEscultura(tipo === 'caja' ? 'Hueco de caja' : tipo === 'cilindro' ? 'Hueco de cilindro' : 'Corte plano', (g, uid) => ponerHueco(g, this.def, uid, tipo, 'z', this.opEsc()));
  }

  private huecoActual(): Hueco | null {
    return this.esculpidoMostrado()?.huecos.find((h) => h.id === this.huecoSel) ?? null;
  }

  private empujarHueco(campo: CampoHueco, sentido: 1 | -1): void {
    const h = this.huecoActual();
    if (!h) return this.oyentes.alAviso('Elige un hueco.');
    const paso = 0.05 * sentido;
    if (h.tipo === 'corte') {
      // BL-MOD parte 3: el corte se corre por su normal (0,025 m) y se inclina o se gira de 15° en 15°.
      if (campo === 'dist') return this.cambiarHuecoElegido({ posicion: h.posicion.map((x, i) => Math.round((x + 0.025 * sentido * h.normal[i]!) * 1e4) / 1e4) as Vec3 });
      const { inclinacion, rumbo } = angulosCorte(h.normal);
      const pasoAng = (v: number) => (sentido > 0 ? Math.floor(v / 15 + 1e-6) + 1 : Math.ceil(v / 15 - 1e-6) - 1) * 15;
      if (campo === 'incl') return this.cambiarHuecoElegido({ normal: normalCorte(Math.min(180, Math.max(0, pasoAng(inclinacion))), rumbo) });
      if (campo === 'rumbo') return this.cambiarHuecoElegido({ normal: normalCorte(inclinacion, pasoAng(rumbo)) });
      return;
    }
    if (campo.startsWith('pos')) {
      const pos = [...h.posicion] as Vec3;
      pos[Number(campo[3])] = Math.round((pos[Number(campo[3])]! + paso) * 1e3) / 1e3;
      return this.cambiarHuecoElegido({ posicion: pos });
    }
    if (campo.startsWith('med') && h.tipo === 'caja') {
      const m = [...h.medidas] as Vec3;
      m[Number(campo[3])] = Math.round((m[Number(campo[3])]! + paso) * 1e3) / 1e3;
      return this.cambiarHuecoElegido({ medidas: m });
    }
    if (h.tipo === 'cilindro') {
      if (campo === 'radio') return this.cambiarHuecoElegido({ radio: Math.round((h.radio + 0.01 * sentido) * 1e3) / 1e3 });
      if (campo === 'largo') return this.cambiarHuecoElegido({ largo: Math.round((h.largo + paso) * 1e3) / 1e3 });
    }
  }

  private cambiarHuecoElegido(c: Parameters<typeof cambiarHueco>[4]): void {
    const id = this.huecoSel;
    if (!id) return;
    this.gestoEscultura('Mover o medir el hueco', (g, uid) => cambiarHueco(g, this.def, uid, id, c, this.opEsc()));
  }

  private quitarHuecoElegido(): void {
    const id = this.huecoSel;
    if (!id) return;
    this.huecoSel = null;
    this.gestoEscultura('Quitar el hueco', (g, uid) => quitarHueco(g, this.def, uid, id, this.opEsc()));
  }

  private restablecerEscultura(): void {
    this.puntoSel = null;
    this.huecoSel = null;
    this.gestoEscultura('Forma de fábrica', (g, uid) => restablecerEsculpido(g, this.def, uid));
  }

  /** Para las pruebas automáticas. */
  // ——— Ensambles (F6, D-48) ———

  /**
   * Engancha la biblioteca de ensambles: la pestaña «Ensambles» de la paleta (`paleta`, el elemento `.bl-paleta`) y las hojas de guardar y montar.
   * `abrirBiblioteca` abre Planos en la pestaña «Ensambles».
   */
  usarEnsambles(almacen: AlmacenEnsambles, paleta: HTMLElement, abrirBiblioteca: () => void): void {
    this.ensambles = almacen;
    const raiz = this.escena.lienzo.parentElement ?? document.body;
    this.paletaEns = new PaletaEnsambles(paleta, {
      cambiarPestana: (p) => p === 'piezas' && this.cancelarMontaje(false),
      elegir: (id) => void this.elegirEnsamble(id),
      abrirBiblioteca,
    });
    this.hojaGuardar = new HojaGuardarEnsamble(raiz, {
      cambiarNombre: (n) => void this.cambiarNombreEnsamble(n),
      guardar: (n) => void this.guardarEnsambleAhora(n, false),
      reemplazar: (n) => void this.guardarEnsambleAhora(n, true),
      cancelar: () => this.cerrarGuardar(),
      quitarPunto: (i) => this.quitarPuntoEnsamble(i),
      sumarPunto: () => this.guardando && ((this.guardando.eligiendoPunto = true), this.mostrarGuardar()),
      terminarPunto: () => this.guardando && ((this.guardando.eligiendoPunto = false), this.mostrarGuardar()),
    });
    this.hojaMontar = new HojaMontarEnsamble(raiz, {
      girar: (g) => this.girarMontaje(g),
      montar: () => this.montarEnsambleAhora(),
      cancelar: () => this.cancelarMontaje(true),
      quitarHueco: () => this.quitarHuecos(),
    });
    void this.refrescarPaletaEnsambles();
  }

  /** Vuelve a leer la lista de la pestaña «Ensambles» (tras guardar, importar o borrar en la biblioteca). */
  async refrescarPaletaEnsambles(): Promise<void> {
    if (!this.ensambles || !this.paletaEns) return;
    try {
      this.paletaEns.mostrar(await this.ensambles.listar(), this.montando?.ensamble.id ?? null);
    } catch {
      this.paletaEns.mostrar([]);
    }
  }

  /** «Guardar como ensamble» de Mover: arma el borrador con lo elegido (con 1 pieza o ninguna, la hoja pide 2 o más: EG3). */
  private async abrirGuardarEnsamble(): Promise<void> {
    if (!this.ensambles || !this.hojaGuardar) return this.oyentes.alAviso('Este navegador no deja guardar ensambles (IndexedDB).');
    const g = this.modelo.grafo;
    const piezas = grupoDe(g, this.seleccion);
    const nombre = this.guardando?.nombre ?? this.nombrePropuesto();
    if (piezas.length < 2) {
      this.guardando = null;
      this.hojaGuardar.mostrar({ piezas: piezas.length, miniatura: null, masaKg: 0, cifras: [], puntos: [], nombre, nombreUsado: false, eligiendoPunto: false, conLogica: false });
      return;
    }
    const r = guardarEnsamble(g, this.def, this.seleccion, nombre);
    if (!r.ok) return this.oyentes.alAviso(`No se puede guardar como ensamble: ${r.motivo}.`);
    this.guardando = { borrador: { ...r.ensamble, miniatura: this.escena.miniatura() }, eligiendoPunto: false, nombre, usado: false, reemplaza: null };
    await this.cambiarNombreEnsamble(nombre);
  }

  private nombrePropuesto(): string {
    const g = this.modelo.grafo;
    const motor = this.seleccion.map((u) => g.piezas.find((p) => p.uid === u)).find((p) => p && this.def(p.tipo)?.categoria === 'motor');
    return motor ? `${nombrePieza(g, motor.uid, this.def)} y lo suyo` : 'Mi ensamble';
  }

  private async cambiarNombreEnsamble(nombre: string): Promise<void> {
    const e = this.guardando;
    if (!e || !this.ensambles) return;
    e.nombre = nombre;
    const previo = nombre.trim() ? await this.ensambles.porNombre(nombre.trim()) : undefined;
    if (this.guardando !== e) return;
    e.usado = !!previo;
    e.reemplaza = previo ? { id: previo.id, creado: previo.creado } : null;
    this.mostrarGuardar();
  }

  private mostrarGuardar(): void {
    const e = this.guardando;
    if (!this.hojaGuardar) return;
    this.sincronizarPanel();
    if (!e) return this.hojaGuardar.mostrar(null);
    const b = e.borrador;
    const estado: EstadoHojaGuardar = {
      piezas: b.contenido.grafo.piezas.length,
      miniatura: b.miniatura,
      masaKg: b.masaKg,
      cifras: b.cifras,
      puntos: b.montaje.map((m) => this.puntoHoja(b, m)),
      nombre: e.nombre,
      nombreUsado: e.usado,
      eligiendoPunto: e.eligiendoPunto,
      conLogica: !!b.contenido.grafo.logica,
    };
    this.hojaGuardar.mostrar(estado);
  }

  /** Un punto de montaje como lo lee el jugador: tipo, nombre de su pieza y lugar («abajo», «atrás», «entrada»). */
  private puntoHoja(b: EnsambleGuardado, m: PuntoMontaje): PuntoHoja {
    const sub = b.contenido.grafo;
    const p = sub.piezas.find((x) => x.uid === m.pieza);
    const d = p && this.def(p.tipo);
    const pieza = p ? nombrePieza(sub, p.uid, this.def) : m.pieza;
    if (m.tipo === 'energia' || m.tipo === 'combustible') return { tipo: m.tipo, pieza, lugar: 'entrada' };
    const id = d?.puntosUnion[m.punto]?.id;
    const pt = d && p && id ? puntosEnVehiculo(d, p).find((x) => x.id === id) : undefined;
    return { tipo: m.tipo, pieza, lugar: pt ? lugarDeNormal(pt.normal) : '—' };
  }

  private async guardarEnsambleAhora(nombre: string, reemplazar: boolean): Promise<void> {
    const e = this.guardando;
    if (!e || !this.ensambles) return;
    const limpio = nombre.trim();
    if (!limpio) return this.oyentes.alAviso('Ponle un nombre al ensamble.');
    const ahora = new Date().toISOString();
    const base = reemplazar && e.reemplaza ? { id: e.reemplaza.id, creado: e.reemplaza.creado } : {};
    try {
      await this.ensambles.guardar({ ...e.borrador, ...base, nombre: limpio, actualizado: ahora });
    } catch (err) {
      return this.oyentes.alAviso(`No se pudo guardar el ensamble: ${err instanceof Error ? err.message : String(err)}.`);
    }
    this.cerrarGuardar();
    this.oyentes.alAviso(`Ensamble «${limpio}» guardado: está en la pestaña «Ensambles» de la paleta y en Planos.`);
    await this.refrescarPaletaEnsambles();
  }

  private cerrarGuardar(): void {
    const habia = !!this.guardando;
    this.guardando = null;
    this.hojaGuardar?.mostrar(null);
    if (habia) this.sincronizarPanel();
  }

  private quitarPuntoEnsamble(i: number): void {
    const e = this.guardando;
    if (!e) return;
    const r = conPuntosMontaje(e.borrador, this.def, e.borrador.montaje.filter((_, j) => j !== i));
    if (!r.ok) return this.oyentes.alAviso(`No se quitó: ${r.motivo}.`);
    e.borrador = r.ensamble;
    this.mostrarGuardar();
  }

  /** «+ Punto»: el toque elige un punto libre de una pieza elegida; se suma al ensamble (en el marco del ensamble, por su uid). */
  private tocarPuntoEnsamble(x: number, y: number): void {
    const e = this.guardando;
    if (!e) return;
    const imp = this.escena.raycastPiezas(x, y);
    const g = this.modelo.grafo;
    const grupo = new Set(grupoDe(g, this.seleccion));
    if (!imp || !grupo.has(imp.pieza)) return this.oyentes.alAviso('Toca un punto de unión de una de las piezas elegidas.');
    const pt = puntoBajo(g, this.def, imp.pieza, imp.punto, imp.normal);
    const pieza = g.piezas.find((p) => p.uid === imp.pieza);
    const d = pieza && this.def(pieza.tipo);
    const indice = pt && d ? indicePunto(d, pt.id) : -1;
    if (!pt || !d || indice < 0) return this.oyentes.alAviso('Ahí no hay un punto de unión de fábrica libre.');
    const r = conPuntosMontaje(e.borrador, this.def, [...e.borrador.montaje, { pieza: imp.pieza, punto: indice, tipo: esSalidaDeGiro(d, pt.id) ? 'eje-salida' : 'montaje' }]);
    if (!r.ok) return this.oyentes.alAviso(`No se sumó: ${r.motivo}.`);
    e.borrador = r.ensamble;
    e.eligiendoPunto = false;
    this.mostrarGuardar();
  }

  /** Elegir un ensamble de la paleta o «Montar» de la biblioteca: entra en modo montar (con la creación vacía, lo monta en el centro). */
  async elegirEnsamble(id: string): Promise<void> {
    if (!this.ensambles) return;
    const c = await this.ensambles.cargar(id);
    if (!c) return this.oyentes.alAviso('No encontré ese ensamble.');
    if (this.herramienta !== null) this.elegir(null);
    this.cerrarGuardar();
    this.cancelarMontaje(false);
    this.paletaEns?.elegirPestana('ensambles');
    const i = c.ensamble.montaje.findIndex((m) => m.tipo === 'montaje');
    this.montando = { ensamble: c.ensamble, montaje: Math.max(0, i), giro: 0, previa: null, donde: null };
    void this.refrescarPaletaEnsambles();
    this.refrescar();
    if (this.modelo.grafo.piezas.length === 0) {
      // Creación vacía (el banco o un vehículo nuevo): va centrado y apoyado en el suelo.
      const r = montarEnVacio(this.modelo.grafo, this.def, c.ensamble);
      if (!r.ok) return this.oyentes.alAviso(`No se pudo montar: ${r.motivo}.`);
      const nuevas = new Set(r.piezas);
      this.montando.previa = { ok: true, fantasma: r.grafo, piezas: r.piezas, encajan: [], faltantes: r.grafo.piezas.filter((p) => nuevas.has(p.uid) && !this.def(p.tipo)).map((p) => p.uid), avisos: [] };
      this.mostrarMontaje();
      return;
    }
    this.oyentes.alAviso(
      c.ensamble.clase === 'pieza' && this.encajeActivo()
        ? `Poner «${c.ensamble.nombre}»: lleva el cursor o toca la cara donde va. R gira 15°.`
        : `Montar «${c.ensamble.nombre}»: lleva el cursor o toca un punto amarillo (libre). R gira 15°.`,
    );
    this.mostrarMontaje();
  }

  /** El ensamble que se monta en ese punto de la pantalla: fantasma verde si encaja, rojo con el motivo si no. */
  private apuntarMontaje(x: number, y: number): void {
    const m = this.montando;
    if (!m || this.modelo.grafo.piezas.length === 0) return;
    const g = this.modelo.grafo;
    const imp = this.escena.raycastPiezas(x, y);
    const pt = imp ? puntoBajo(g, this.def, imp.pieza, imp.punto, imp.normal) : null;
    const pd = pt && g.piezas.find((p) => p.uid === pt.pieza);
    const dd = pd && this.def(pd.tipo);
    const indice = pt && dd ? indicePunto(dd, pt.id) : -1;
    m.donde = pt && indice >= 0 ? { pieza: pt.pieza, punto: indice } : null;
    // F10 (cierre de la tanda 6): una pieza de «Mis piezas» se apoya en la cara tocada (malla esculpida o cortada), como el encaje de una pieza base;
    // un ensamble sigue yendo por los puntos amarillos. Con «Grilla» (o Alt), también por los puntos.
    m.sup = imp && this.esMiPiezaMontando() && this.encajeActivo() ? superficieBajoRayo(g, this.def, this.escena.rayoPantalla(x, y)) : null;
    this.recalcularMontaje();
    this.escena.mostrarPuntos(puntosLibres(g, this.def), pt?.posicion ?? null);
  }

  private recalcularMontaje(): void {
    const m = this.montando;
    if (!m) return;
    const enPunto = () => (m.donde ? calcularMontaje(this.modelo.grafo, this.def, m.ensamble, { ...m.donde, montaje: m.montaje }, m.giro) : null);
    if (m.sup) {
      // En la superficie; si ahí no encaja (por ejemplo, el montaje es de una rueda) y hay un punto amarillo bajo el puntero, por el punto.
      const r = calcularMontajeEnSuperficie(this.modelo.grafo, this.def, m.ensamble, m.sup, m.montaje, m.giro);
      m.previa = r.ok ? r : (enPunto() ?? r);
    } else m.previa = enPunto();
    // Las otras ruedas de lo montado que caen en un punto amarillo ya vienen unidas con su bisagra (`unirRuedasEnSusPuntos`, en montar.ts desde BL-T10-CIERRE).
    this.mostrarMontaje();
  }

  /** ¿Lo que se monta es una pieza de «Mis piezas» (D-94, `clase: 'pieza'`) y no un ensamble? */
  private esMiPiezaMontando(): boolean {
    return this.montando?.ensamble.clase === 'pieza';
  }

  private mostrarMontaje(): void {
    const m = this.montando;
    if (!this.hojaMontar) return;
    if (!m) {
      this.escena.mostrarFantasmaGrupo(null, this.def, false);
      this.hojaMontar.mostrar(null);
      return;
    }
    const p = m.previa;
    const nuevas = new Set(p?.piezas ?? []);
    this.escena.mostrarFantasmaGrupo(p?.fantasma ? p.fantasma.piezas.filter((x) => nuevas.has(x.uid)) : null, this.def, !!p?.ok);
    const sub = m.ensamble.contenido.grafo;
    const faltantes = [...new Set(sub.piezas.filter((x) => !this.def(x.tipo)).map((x) => x.tipo))];
    this.hojaMontar.mostrar({
      nombre: m.ensamble.nombre,
      ok: !!p?.ok,
      motivo: p ? p.motivo : this.esMiPiezaMontando() && this.encajeActivo() ? 'lleva tu pieza a una cara de tu creación' : 'lleva el ensamble a un punto amarillo (libre) de tu creación',
      por: m.ensamble.montaje[m.montaje]?.tipo ?? 'montaje',
      encajan: (p?.encajan ?? []).map((i) => m.ensamble.montaje[i]!.tipo),
      total: m.ensamble.montaje.length,
      cambios: p?.ok && p.fantasma ? diferenciaGrafos(this.modelo.grafo, p.fantasma, this.def).cambios : [],
      faltantes,
    });
  }

  private girarMontaje(grados: number): void {
    const m = this.montando;
    if (!m) return;
    m.giro = (((m.giro + grados) % 360) + 360) % 360;
    if (this.modelo.grafo.piezas.length === 0) return this.oyentes.alAviso('En una creación vacía se monta sin girar: gíralo después con Mover.');
    this.recalcularMontaje();
  }

  /** «Montar» (o clic, o Enter): aplica lo calculado como un solo paso de deshacer y deja elegidas las piezas montadas. */
  private montarEnsambleAhora(): void {
    const m = this.montando;
    const p = m?.previa;
    if (!m || !p) return;
    if (!p.ok || !p.fantasma) return this.oyentes.alAviso(`No encaja: ${p.motivo ?? 'elige otro punto'}.`);
    const conHuecos = p.faltantes.length > 0;
    this.montando = null;
    this.mostrarMontaje();
    // BL-T6-CIERRE (BL-F6-VIVO hallazgo 12): montado el ensamble, la paleta vuelve a «Piezas» (seguir armando); «Ensambles» está a un toque para montar otro.
    this.paletaEns?.elegirPestana('piezas');
    this.modelo.aplicarCambio(p.fantasma);
    this.seleccion = p.piezas.filter((u) => this.modelo.vista.piezas.some((x) => x.uid === u));
    void this.refrescarPaletaEnsambles();
    this.refrescar();
    this.oyentes.alAviso(`Montado «${m.ensamble.nombre}» (${p.piezas.length} piezas). Deshacer lo quita.${p.avisos.length ? ` ${p.avisos.join(' ')}` : ''}`);
    if (conHuecos) {
      // EM4: la hoja se queda abierta para «Quitar el hueco».
      this.huecos = p.faltantes.filter((u) => this.modelo.vista.piezas.some((x) => x.uid === u));
      this.hojaMontar?.mostrar({ nombre: m.ensamble.nombre, ok: true, por: m.ensamble.montaje[m.montaje]?.tipo ?? 'montaje', encajan: p.encajan.map((i) => m.ensamble.montaje[i]!.tipo), total: m.ensamble.montaje.length, cambios: [], faltantes: [...new Set(this.huecos.map((u) => this.modelo.vista.piezas.find((x) => x.uid === u)!.tipo))] });
    }
  }

  /** Huecos «?» que dejó el último montaje (piezas que ya no existen), para «Quitar el hueco». */
  private huecos: Uid[] = [];

  private quitarHuecos(): void {
    let g = this.modelo.grafo;
    const quedan = this.huecos.filter((u) => g.piezas.some((p) => p.uid === u));
    if (!quedan.length) {
      this.hojaMontar?.mostrar(null);
      return;
    }
    for (const u of quedan) g = grafoSin(g, u);
    this.huecos = [];
    this.montando = null;
    this.hojaMontar?.mostrar(null);
    this.modelo.aplicarCambio(g);
    this.oyentes.alAviso(`${quedan.length === 1 ? 'Hueco quitado' : `${quedan.length} huecos quitados`}. Deshacer lo vuelve a poner.`);
  }

  /** Sale de montar sin cambiar nada. `aviso`: dice que se canceló. */
  cancelarMontaje(aviso: boolean): void {
    const habia = !!this.montando || this.huecos.length > 0;
    this.montando = null;
    this.huecos = [];
    this.escena.mostrarFantasmaGrupo(null, this.def, false);
    this.hojaMontar?.mostrar(null);
    if (habia) {
      this.refrescar();
      void this.refrescarPaletaEnsambles();
      if (aviso) this.oyentes.alAviso('Montaje cancelado: nada cambió.');
    }
  }

  get estadoCandidata(): Candidata | null {
    return this.candidata;
  }
}

/** El lugar de un punto de montaje por su normal en el marco del ensamble (X a la izquierda, Y arriba, Z adelante). */
export function lugarDeNormal(n: { x: number; y: number; z: number }): string {
  const ax = Math.abs(n.x);
  const ay = Math.abs(n.y);
  const az = Math.abs(n.z);
  if (ay >= ax && ay >= az) return n.y < 0 ? 'abajo' : 'arriba';
  if (az >= ax) return n.z > 0 ? 'adelante' : 'atrás';
  return n.x > 0 ? 'izquierda' : 'derecha';
}
