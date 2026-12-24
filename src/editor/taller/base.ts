// Taller (editor-construccion), capa `base`: el estado del taller (sus campos) y el constructor, que engancha paneles, selección, gizmo, punteros y modelo.
// El taller es una cadena de clases, una por archivo de `src/editor/taller/`; `src/editor/taller.ts` cierra la cadena con `Taller`.
import { Box3, Vector3 } from 'three';
import type { CambioForma } from '../../catalogo/parametricas/forma';
import { PASO_LIBRE_M, PASO_PUNTO_M } from '../../catalogo/parametricas/esculpido';
import type { Uid, Vec3 } from '../../contratos/comunes';
import type { CambioStat } from '../../contratos/stats';
import type { GrafoVehiculo, PiezaColocada } from '../../contratos/vehiculo';
import type { Escena } from '../../render/escena';
import type { BuscarDef } from '../../vehiculo/geometria';
import type { ModeloVehiculo } from '../../vehiculo/modelo';
import { PanelEsculpir } from '../../ui/panel-esculpir';
import type { CampoHueco, EstadoEsculpir, Paso } from '../../ui/panel-esculpir';
import { PanelForma } from '../../ui/panel-forma';
import { PanelMotor } from '../../ui/panel-motor';
import type { EstadoPanelMotor, MaterialElegido } from '../../ui/panel-motor';
import type { Candidata } from '../candidata';
import type { ModoEncaje } from '../encaje-superficie';
import { cambiarHueco } from '../esculpir';
import type { ModoVecinas, ResultadoEsculpir } from '../esculpir';
import type { BarraMecanica, CambioConfig, CambioMecanica, CampoCilindro } from '../motor';
import { type CampoRueda } from '../rueda';
import { type CampoAjustePieza } from '../ajuste-pieza';
import type { EjeGiro } from '../giro';
import { type CambioActuador, type CampoPosicion } from '../actuador';
import type { ConfiguracionActuador, ConfiguracionRueda } from '../../contratos/vehiculo';
import { comprobarNombrePieza } from '../../vehiculo/nombres-pieza';
import { EditorLogicaPerezoso } from '../../ui/logica/cargar-logica';
import { fijarContextoLogica } from '../../ui/logica/contexto-logica';
import { unidadLogicaDeActuador } from '../../contratos/logica';
import { nombresDePiezas } from '../../contratos/nombres';
import { HerramientaUnir } from '../herramienta-unir';
import { bielaManivela } from '../ejemplos-mecanismos';
import { PanelUnir } from '../../ui/panel-unir';
import { PanelBoceto } from '../../ui/panel-boceto';
import { ALTO_EXTRUIR_M } from '../boceto';
import { fijarMecanismosEnVivo } from '../../rendimiento/ajustes';
import { type PiezaCopiada } from '../copiar';
import { type SentidoFrente } from '../frente';
import type { IdVista } from '../../render/vistas-taller';
import type { AlmacenEnsambles, CalculoMontaje } from '../../ensambles';
import type { EnsambleGuardado } from '../../contratos/ensambles';
import { HojaGuardarEnsamble, HojaMontarEnsamble, PaletaEnsambles } from '../../ui/biblioteca-ensambles';
import type { EjeEnPantalla, EjeGizmo, SuperficieBajoPuntero, IdAccionSeleccion, MesaDeTaller } from '../../contratos/seleccion';
import { PASO_MOVER_GRUPO_POR_DEFECTO_M, piezasDe } from '../../contratos/seleccion';
import { EditorSeleccion, seleccionDePiezas, type ResultadoAccion } from '../seleccion';
import { EditorGizmo } from '../gizmo';
import { ACCION_DE_EJE } from './tipos';
import type { HojaDeAntes, OyentesTaller } from './tipos';

export abstract class TallerBase {
  protected herramienta: HojaDeAntes = null;
  protected candidata: Candidata | null = null;
  protected origenCable: Uid | null = null;
  protected destinoCable: Uid | null = null;
  protected indicePunto = -1;
  /** Giro extra de la candidata: X, Y, Z en grados (pasos de 15°). En libre es el giro absoluto de la pieza. */
  protected giroCandidata: Vec3 = [0, 0, 0];
  protected eje: EjeGiro = 'y';
  protected libre = false;
  /**
   * F10 (D-90, `EncajeSuperficie.md`): cómo se apoya la pieza que se coloca o se pega. «superficie» (por defecto): en la cara real bajo el puntero, orientada
   * por su normal y unida en ese punto (o en el punto fijo de la cara si queda a menos de `IMAN_PUNTO_FIJO_M`); «grilla»: como F9 (puntos fijos y grilla).
   * Vive en la sesión. Mantener `sinGrilla` (Alt) lleva a la grilla mientras se mantiene.
   */
  protected encaje: ModoEncaje = 'superficie';
  protected altGrilla = false;
  /** F10 (D-92): el modo espejo está encendido (lo lleva `src/main.ts`): al colocar se ve el fantasma gemelo del otro lado. */
  protected espejo = false;
  /**
   * F12 (BL-T12-ARREGLOS 1, `Materiales.md`): con `?f12`, Modelar · Forma muestra fricción y rebote y elige el material en la hoja «Material · Bloque».
   * Lo fija el arranque (`registrarTaller`) desde `ctx.f12`; sin la bandera, Forma queda como F11.
   */
  materialConContacto = false;
  /** La superficie bajo el puntero de la última candidata con encaje (para girar sobre la normal y deslizar con las flechas). */
  protected superficie: SuperficieBajoPuntero | null = null;
  /** Giro de la candidata sobre la normal de la cara, en grados (pasos de 15°, R y Mayús + R). */
  protected giroNormal = 0;
  /** BL-MOD parte 4: paso del imán al colocar libre, en m (0 = exacto). */
  protected pasoLibreM = 0;
  /** F9: la selección única del taller (nada, pieza, punto, grupo, varias), sus herramientas y sus acciones. La lee la barra; solo el editor la escribe. */
  readonly sel: EditorSeleccion;
  /** F9: el gizmo de transformación unificado (mover, girar, estirar). */
  readonly gizmo: EditorGizmo;
  /** Cómo se ven los ejes del mundo en la pantalla (lo da la escena; lo engancha el cierre): para que las flechas muevan por el eje que se ve. */
  protected ejesPantalla: (() => Record<EjeGizmo, EjeEnPantalla>) | null = null;
  /** Mientras la selección abre o cierra una herramienta de antes: no se suelta lo elegido ni se reinicia Unir. */
  protected desdeSeleccion = false;
  protected sincronizandoSeleccion = false;
  protected ultimoApunte: { impacto: { pieza: Uid; punto: Vector3; normal: Vector3 } | null; suelo: Vector3 | null } | null = null;
  protected readonly panel: PanelForma;
  protected readonly panelEsc: PanelEsculpir;
  // — unir (BL-MEC): bisagra, corredera o rótula entre dos piezas ya puestas —
  protected get unirH(): HerramientaUnir {
    return this.sel.unir;
  }
  protected readonly panelUnir: PanelUnir;
  /** BL-MOD parte 8: «Boceto», dibujar un contorno en una vista exacta y extruirlo. */
  protected readonly panelBoceto: PanelBoceto;
  protected puntosBoceto: Vec3[] = [];
  protected vistaBoceto: IdVista | null = null;
  protected pasoBocetoM = 0.05;
  protected altoBocetoM: number = ALTO_EXTRUIR_M.porDefecto;
  /** Cuánto se mueve lo unido o varias con las flechas y con cada paso del asa, en m (BL-T10-PASOS: «Más» · Mover de a). En la sesión, no en el plano. */
  protected pasoGrupoM: number = PASO_MOVER_GRUPO_POR_DEFECTO_M;
  protected pasoGiroGrupo = 15;
  /** F17 (D-148): la mesa de detalle abierta, o null. La pone el bloque MESA con `fijarMesa`; sin ella el taller es el de siempre. */
  protected mesa: MesaDeTaller | null = null;
  protected readonly panelMotor: PanelMotor;
  /** El editor de lógica, que llega en su propio trozo la primera vez que se abre (F14, D-127). */
  protected readonly editorLogica: EditorLogicaPerezoso;
  /** Quien espera el próximo toque sobre una pieza (el editor de lógica, al elegir la salida de una regla), o null. */
  protected pedidoPieza: ((uid: Uid | null) => void) | null = null;
  // — ajustar (panel del motor y del material, D-31 a D-33) —
  /** El cilindro del motor que se está ajustando (0 es el primero). */
  protected cilindroSel = 0;
  /** El motor que se está arrastrando (aún sin aplicar). */
  protected previaMotor: CambioConfig | null = null;
  /** F6 (`PanelMotor.md`): la pestaña del motor que se ve, la barra que se arrastra (vista previa) y el último recorte avisado. */
  protected pestanaMotor: 'cilindros' | 'por-dentro' = 'cilindros';
  protected previaMecanica: CambioMecanica | null = null;
  protected recorteMecanica: string | null = null;
  /** Lo recortado al abrir el último plano, por pieza (se olvida al mover una barra de esa pieza). */
  protected recortesAlCargar = new Map<Uid, string>();
  /** El material que el cursor o el foco están mirando, y el que un dedo tocó una vez (espera confirmación). */
  protected materialMirado: MaterialElegido | null = null;
  protected materialPendiente: MaterialElegido | null = null;
  /** La configuración del mecanismo que el deslizador está moviendo (aún sin aplicar). */
  protected previaActuador: ConfiguracionActuador | null = null;
  /** La medida de la rueda que el deslizador está moviendo (aún sin aplicar). */
  protected previaRueda: ConfiguracionRueda | null = null;
  /** F6 (cierre de la tanda 3): la pieza cilindro o escape con el valor que se arrastra (vista previa), y el último recorte avisado. */
  protected previaAjuste: PiezaColocada | null = null;
  protected avisoAjuste: string | null = null;
  /** La pieza elegida tal como estaba en la última pintada del panel, y las filas ▲▼ de lo último que le cambió (aplicar, deshacer o rehacer). */
  protected piezaVista: PiezaColocada | null = null;
  protected filasUltimas: CambioStat[] | null = null;
  // — esculpir (`esculpido-piezas`) —
  protected huecoSel: string | null = null;
  protected modoSumar = false;
  /** BL-MOD: qué hacen las piezas unidas al esculpir. */
  protected vecinas: ModoVecinas = 'apoyar';
  protected paso: Paso = 'grilla';
  /** Masa y volumen de antes del último gesto, para los ▲▼ del panel. */
  protected referencia: { masaKg: number; volumenM3: number } | null = null;
  /** El resultado de lo que se está arrastrando (aún sin aplicar). */
  protected previaEsc: ResultadoEsculpir | null = null;
  protected arrastre: { tipo: 'punto'; id: string; pointerId: number; x: number; y: number; movido: boolean; base: GrafoVehiculo; origenMundo: Vec3; desfase: Vec3 } | { tipo: 'marca'; arista: [string, string]; pointerId: number; x: number; y: number; movido: boolean } | { tipo: 'linea'; pointerId: number; x: number; y: number; movido: boolean; desde: Vec3; hasta: Vec3; vista: Vec3; base: GrafoVehiculo } | null = null;
  /** BL-MOD parte 3: «Cortar con línea» activo. */
  protected modoLinea = false;
  protected activo = true;
  protected ultimoTipoPuntero: string = 'mouse';
  protected abajo: { x: number; y: number; t: number; id: number } | null = null;
  protected punteros = new Set<number>();
  protected versionGrafo = 0;
  // ——— Ensambles (F6, D-48): la biblioteca, la pestaña de la paleta y las hojas de guardar y montar ———
  protected ensambles: AlmacenEnsambles | null = null;
  protected paletaEns: PaletaEnsambles | null = null;
  protected hojaGuardar: HojaGuardarEnsamble | null = null;
  protected hojaMontar: HojaMontarEnsamble | null = null;
  /** Montando un ensamble: cuál, por qué punto suyo, el giro (−15/+15) y lo calculado en el punto apuntado. */
  protected montando: {
    ensamble: EnsambleGuardado;
    montaje: number;
    giro: number;
    previa: CalculoMontaje | null;
    donde: { pieza: Uid; punto: number } | null;
    /** F10 (cierre de la tanda 6, D-90/D-94): la cara real bajo el puntero, para una pieza de «Mis piezas» (se apoya como una pieza base). */
    sup?: SuperficieBajoPuntero | null;
  } | null = null;
  /** Guardando un ensamble: el borrador (sin guardar todavía), si se está eligiendo un punto en la escena, y el nombre escrito. */
  protected guardando: { borrador: EnsambleGuardado; eligiendoPunto: boolean; nombre: string; usado: boolean; reemplaza: { id: string; creado: string } | null } | null = null;
  /** La pieza copiada con Ctrl+C o «Copiar» (BL-VR-4); se pega como candidata. F9: vive en la selección (Más · Copiar). */
  protected get portapapeles(): PiezaCopiada | null {
    return this.sel.portapapeles;
  }
  protected set portapapeles(c: PiezaCopiada | null) {
    this.sel.ponerCopia(c);
  }
  /** Lo elegido como lista de piezas (como antes de F9): se lee y se escribe sobre la selección única. Escribir la misma lista no cambia un punto ni un grupo. */
  protected get seleccion(): Uid[] {
    return piezasDe(this.sel.seleccion);
  }
  protected set seleccion(uids: Uid[]) {
    const ahora = this.seleccion;
    if (uids.length === ahora.length && uids.every((u, i) => u === ahora[i])) return;
    this.sel.elegir(seleccionDePiezas(uids));
  }
  /** El punto elegido vive solo en la selección (F9), no en Esculpir. */
  protected get puntoSel(): string | null {
    const s = this.sel.seleccion;
    return s.tipo === 'punto' ? s.punto : null;
  }
  protected set puntoSel(id: string | null) {
    const s = this.sel.seleccion;
    if (id) {
      const uid = this.seleccion[0];
      if (uid) this.sel.elegirPunto(uid, id);
    } else if (s.tipo === 'punto' && !this.desdeSeleccion) this.sel.elegir({ tipo: 'pieza', pieza: s.pieza });
  }
  /** Dónde estuvo el cursor del ratón la última vez, para copiar o enfocar la pieza que está debajo sin elegirla. */
  protected ultimoCursor: { x: number; y: number } | null = null;
  protected firmaEscena = '';
  protected firmaPuntos = '';
  /** La herramienta y la pestaña de la selección la última vez que se miraron (para abrir o cerrar la herramienta de antes solo cuando cambian). */
  protected herrSel: string = '';
  /** Huecos «?» que dejó el último montaje (piezas que ya no existen), para «Quitar el hueco». */
  protected huecos: Uid[] = [];

  constructor(
    protected readonly modelo: ModeloVehiculo,
    protected readonly def: BuscarDef,
    protected readonly escena: Escena,
    protected readonly oyentes: OyentesTaller,
  ) {
    this.sel = new EditorSeleccion(modelo, def, {
      alCambiar: () => this.alCambiarSeleccion(),
      encuadrar: () => this.enfocar(),
      guardarEnsamble: () => void this.abrirGuardarEnsamble(),
      pegar: () => this.pegar(),
    });
    this.gizmo = new EditorGizmo(modelo, def, this.sel, {
      pasoGrupoM: () => this.mesa?.pasoM ?? this.pasoGrupoM,
      pasoGiroGrupoGrados: () => this.pasoGiroGrupo,
      pasoPiezaM: () => this.mesa?.pasoM,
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
      if (this.ultimoTipoPuntero === 'mouse' && !this.quietaEnSuLugar) this.limpiarCandidata();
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
    this.editorLogica = new EditorLogicaPerezoso(escena.lienzo.parentElement ?? document.body, modelo, def, {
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

  /** F17 (D-148): abre o cierra la mesa para el taller. Solo cambia el paso de mover varias: elegir, deshacer y colocar dentro de ella los suma el bloque MESA. */
  fijarMesa(mesa: MesaDeTaller | null): void {
    this.mesa = mesa;
  }

  // — Lo que implementan las capas de después (la cadena se cierra en `Taller`, `src/editor/taller.ts`) —
  protected abstract abrirGuardarEnsamble(): Promise<void>;
  protected abstract alBajar(e: PointerEvent): void;
  protected abstract alBajarControl(e: PointerEvent): void;
  protected abstract alCambiarSeleccion(): void;
  protected abstract alCancelarControl(e: PointerEvent): void;
  protected abstract alMover(e: PointerEvent): void;
  protected abstract alMoverControl(e: PointerEvent): void;
  protected abstract alSubir(e: PointerEvent): void;
  protected abstract alSubirControl(e: PointerEvent): void;
  protected abstract anclarAlBanco(si: boolean): void;
  abstract aplicarAccion(id: IdAccionSeleccion): ResultadoAccion;
  protected abstract aplicarActuador(cambio: CambioActuador): void;
  protected abstract aplicarAjuste(campo: CampoAjustePieza, valor: number): void;
  protected abstract aplicarCampoMotor(i: number, campo: CampoCilindro, valor: number): void;
  abstract aplicarForma(cambio: CambioForma): void;
  protected abstract aplicarMaterial(m: MaterialElegido): void;
  protected abstract aplicarMecanica(barra: BarraMecanica, valor: number): void;
  protected abstract aplicarRueda(campo: CampoRueda, valor: number): void;
  protected abstract apuntarMontaje(x: number, y: number): void;
  protected abstract cajaDe(uids: readonly Uid[]): Box3;
  protected abstract cambiarHuecoElegido(c: Parameters<typeof cambiarHueco>[4]): void;
  abstract cancelarMontaje(aviso: boolean): void;
  abstract cancelarPrevia(): void;
  protected abstract candidataLibreAhora(tipo: string): Candidata | null;
  protected abstract cerrarGuardar(): void;
  abstract confirmarUnir(): void;
  abstract copiar(): boolean;
  abstract duplicar(): void;
  protected abstract elegir(hPedida: HojaDeAntes): void;
  abstract elegirEje(e: EjeGiro): void;
  protected abstract elegirMaterial(m: MaterialElegido, confirmar: boolean): void;
  protected abstract empujarHueco(campo: CampoHueco, sentido: 1 | -1): void;
  protected abstract empujarPunto(eje: 0 | 1 | 2, sentido: 1 | -1): void;
  abstract enfocar(): void;
  protected abstract estadoAjustar(): EstadoPanelMotor;
  protected abstract estadoEsculpir(): EstadoEsculpir;
  protected abstract extrasCopia(): PiezaCopiada['extras'] | undefined;
  abstract extruir(): void;
  protected abstract fijarCandidata(c: Candidata | null): void;
  protected abstract fijarCilindros(n: number): void;
  abstract fijarLibre(si: boolean): void;
  abstract girarFrente(sentido: SentidoFrente): void;
  protected abstract girarMontaje(grados: number): void;
  abstract girarPor(sentido: 1 | -1): void;
  protected abstract invertirCorte(): void;
  protected abstract limpiarCandidata(): void;
  protected abstract montarEnsambleAhora(): void;
  abstract pegar(): void;
  protected abstract piezaElegida(): { p: PiezaColocada; d: ReturnType<BuscarDef> } | null;
  abstract ponerEncaje(modo: ModoEncaje): void;
  abstract ponerVista(id: IdVista): void;
  protected abstract previaGizmo(p: { grafo: GrafoVehiculo; piezas: Uid[]; valida: boolean } | null): void;
  protected abstract previsualizarAjuste(campo: CampoAjustePieza, valor: number): void;
  protected abstract previsualizarCampoMotor(i: number, campo: CampoCilindro, valor: number): void;
  abstract previsualizarForma(cambio: CambioForma): void;
  protected abstract previsualizarMecanica(barra: BarraMecanica, valor: number): void;
  protected abstract previsualizarPosicion(campo: CampoPosicion, valor: number): void;
  protected abstract previsualizarRueda(campo: CampoRueda, valor: number): void;
  protected abstract quitarHuecoElegido(): void;
  protected abstract quitarPuntoElegido(): void;
  abstract quitarUnion(): void;
  abstract refrescar(): void;
  protected abstract refrescarControles(): void;
  protected abstract registrarCambioAjuste(): void;
  abstract reglaConPieza(): ResultadoAccion;
  protected abstract reiniciarAjustar(): void;
  /** F17: la pieza de la mano espera donde la puso la guía, aunque el ratón se vaya a los paneles. */
  protected get quietaEnSuLugar(): boolean {
    return false;
  }
  protected abstract reiniciarEsculpir(): void;
  protected abstract restablecerEscultura(): void;
  abstract restablecerForma(): void;
  abstract separarSeleccion(): void;
  protected abstract sincronizarPanel(): void;
  protected abstract sincronizarUnir(): void;
  abstract soldarSeleccion(): void;
  protected abstract sumarHueco(tipo: 'caja' | 'cilindro' | 'corte'): void;
  protected abstract tocarBoceto(x: number, y: number): void;
  protected abstract tocarPuntoEnsamble(x: number, y: number): void;
  protected abstract tocarSeleccion(x: number, y: number): void;
  abstract verTodo(): void;
  protected abstract vistaPreviaSoldar(): void;
}
