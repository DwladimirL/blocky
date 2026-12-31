// Nodo `interfaz-informacion` (D-3, D-20): paneles HTML sobre el lienzo 3D. Panel fijo de stats, vista previa
// del cambio en verde o rojo, HUD de manejo, avisos y la pantalla de planos. Se adapta a teléfono, tablet y laptop.
import type { DefinicionPieza } from '../contratos/catalogo';
import type { ResumenPlano } from '../contratos/planos';
import type { Cifra, HojaStats } from '../contratos/stats';
import type { PiezaEnMano, VistaPrevia } from '../editor/taller';
import { htmlCifra, htmlMotivoComun, motivosComunes } from './cifras';
import { type FuenteInspector, HTML_CABECERA, HTML_CARGA, Inspector } from './inspector/panel';
import { claseTamano, esTelefonoClase, iniciarClaseTamano } from './clase-tamano';
import { dibujoDeChica, EVENTO_ABRIR_MESA, htmlPiezasChicas, ID_PIEZAS_CHICAS, nuevoHueco } from './mesa';
import { almacenDelNavegador, EVENTO_MIS_PIEZAS, GustosPaleta, htmlPaleta, type IconoDePieza, type MiaEnPaleta, PaletaConBuscador, PREFIJO_MIA } from './paleta';
import { type EntradaPaleta, entradasDePaleta, ID_BOCETO } from '../catalogo/paleta';
import { EVENTO_ZONA_LIBRE, vigilarZonaLibre, type Reserva } from './zona-libre';
import { BarraContextual, type DatosBarra } from './barra-contextual';
import type { BotonEntrada } from '../contratos/entrada';
import type { Uid } from '../contratos/comunes';
import { type AbrirMesaCon, type IdAccionSeleccion, piezasDe } from '../contratos/seleccion';
import { ayudaDeResumen, resumenDeHoja } from './resumen-hoja';
import { EVENTO_CAMARA_ACTIVA, EVENTO_MODO_LOGICA, EVENTO_RESALTAR_PIEZAS, type DetalleCamaraActiva, type DetalleModoLogica, type DetalleResaltar } from '../vehiculo/mecanismos';
import { MedidorFps } from '../rendimiento/medidor';
import { hayDatosMecanismos } from './hud-mecanismos';
import { htmlHudVuelo, sinCifrasMuertas, sinRepetirVuelo, type DatosVuelo } from './hud-vuelo';
import { htmlVistaPrevia } from './vista-previa';
import type { Diagnostico } from '../contratos/diagnostico';
import { EVENTO_DIAGNOSTICO, htmlDiagnostico, sinAvisosDeActuador, type DetalleDiagnostico, type DiagnosticoConSinCifra } from './diagnostico-html';
import { sinLoDeTransmision } from './marchas';
import { diagnosticoDiceFaltaFuerza, SELECTOR_FALTA_FUERZA_HUD, sinFaltaFuerzaRepetida } from './un-aviso';
import { EVENTO_LOGICA_ALTERNAR, EVENTO_LOGICA_ESTADO, type DetalleLogicaEstado } from './logica/eventos';
import { MonitorLogicaPerezoso } from './logica/cargar-logica';
import type { EstadoLogica } from '../contratos/logica';
import { HojaVista } from './vista';
import { conectarTeclasTecnico } from '../entrada/entrada';
import { HistorialVisible } from './historial';
import './estilos.css';
import './diagnostico.css';
import './distribucion.css';


/** Cuánto espera un aviso emergente de la prueba antes de salir, para ver si el HUD ya dice lo mismo (el HUD se pinta cada 100 ms). */
export const ESPERA_AVISO_REPETIDO_MS = 220;

/** La clave con que se compara un aviso emergente con uno del HUD: el mismo texto sin sus números (el HUD lleva la cifra de ahora; el emergente, la del instante en que empezó). */
export function claveDeAviso(texto: string): string {
  return texto.replace(/\d+(?:[.,]\d+)?/g, '#');
}

export interface AccionesInterfaz {
  /** La paleta toma una pieza para colocar (`boceto` abre la hoja de Boceto) o la suelta (null). */
  tomarPieza(id: string | null): void;
  /** F18 (D-166): la paleta toma una de «Mis piezas», por el id de su ensamble. */
  tomarMia?(id: string): void;
  /** F18 (D-166): una pieza chica elegida en el taller abre la mesa con ella en la mano. */
  abrirMesaCon?: AbrirMesaCon;
  probar(): void;
  volver(): void;
  reiniciar(): void;
  deshacer(): void;
  rehacer(): void;
  confirmarVistaPrevia(): void;
  cancelarVistaPrevia(): void;
  abrirPlanos(): void;
  guardarPlano(nombre: string): void;
  cargarPlano(id: string): void;
  exportarPlano(id: string): void;
  importarArchivo(archivo: File): void;
  borrarPlano(id: string): void;
  /**
   * F9: «◀ Taller» y las acciones abstractas que la interfaz dispara (hoy `subirNivel`). Sin ella, «◀ Taller» vuelve de la prueba con `volver()`.
   * La engancha el cierre en `main.ts` con `entrada.pulsarUnaVez(b, fuente)`.
   */
  pulsar?(b: BotonEntrada): void;
  /** F9: una acción de la barra contextual o de su menú «Más», por su id. También sale como `EVENTO_ACCION_SELECCION`. */
  accionSeleccion?(id: IdAccionSeleccion): void;
  /** Lo unido o varias: «Tamaño ×f» del menú «Más» (`Gizmo.md` G2). */
  tamanoSeleccion?(factor: number): void;
  /** Lo unido o varias: el paso de giro de los anillos y R (1–90°, D-49). */
  pasoGiroSeleccion?(grados: number): void;
  /** F9: el nombre nuevo de una pieza, escrito en la placa (vacío = el del catálogo). También sale como `EVENTO_RENOMBRAR_PIEZA`. */
  /** Devuelve false si el nombre no se guardó (repetido): la placa vuelve al nombre de antes. */
  renombrar?(pieza: Uid, nombre: string): boolean | void;
  /** F9: el ✕ de la placa (soltar la selección). También sale como `EVENTO_SOLTAR_SELECCION`. */
  soltarSeleccion?(): void;
}

/** La pieza «Boceto» de la paleta (F9: Boceto deja de ser herramienta y es la primera pieza del catálogo; abre su hoja como hasta ahora). */
export const ID_PIEZA_BOCETO = ID_BOCETO;

/** El ícono de cada categoría de la paleta. El tanque y la transmisión (ejes y cajas) llevan su ícono en forma de texto (`\uFE0E`): sin ella algunos sistemas lo pintan como emoji de color. */
export const ICONOS: Record<string, string> = { estructura: '▣', rueda: '◎', motor: '⚙', bateria: '▮', tanque: '⛽\uFE0E', 'motor-cilindros': '⛭', transmision: '⛓\uFE0E', 'transmision-armada': '⛓\uFE0E', mecanismo: '⇅', camara: '◉', helice: '✢' };

/** Un texto del jugador dentro de un atributo HTML. */
function escaparAtributo(t: string): string {
  return t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Medida de la foto de cada tarjeta de «Mis planos» en las clases M y A (BL-VR-12): la mitad de la captura de `src/render/captura.ts` (384 × 240), 16:10. En CH y CV ocupa el ancho de la tarjeta con la misma proporción (`estilos.css`). */
export const FOTO_PLANO_ANCHO_PX = 192;
export const FOTO_PLANO_ALTO_PX = 120;

/** El HTML de una tarjeta de «Mis planos»: foto con el nombre del plano como `alt`, o «sin imagen» del mismo tamaño para que la lista no salte. */
export function htmlTarjetaPlano(p: ResumenPlano): string {
  const nombre = escaparAtributo(p.nombre);
  const foto = p.miniatura
    ? `<img class="bl-plano__foto" src="${escaparAtributo(p.miniatura)}" alt="${nombre}" width="${FOTO_PLANO_ANCHO_PX}" height="${FOTO_PLANO_ALTO_PX}" />`
    : `<span class="bl-plano__foto bl-plano__sin" role="img" aria-label="${nombre}: sin imagen">sin imagen</span>`;
  return `<li class="bl-plano" data-prueba="plano">
          ${foto}
          <div class="bl-plano__datos"><strong>${p.nombre.replace(/</g, '&lt;')}</strong><small>${new Date(p.actualizado).toLocaleString('es-ES')} · ${p.piezas} pieza(s)</small></div>
          <div class="bl-plano__botones">
            <button type="button" class="bl-boton" data-accion="cargar" data-id="${p.id}" data-prueba="cargar-plano" aria-label="Cargar ${nombre}">Cargar</button>${p.piezas ? `
            <button type="button" class="bl-boton" data-accion="convertirEnKit" data-id="${p.id}" data-prueba="convertir-plano" title="Repartir sus piezas en etapas, para armarlo paso a paso" aria-label="Convertir en kit ${nombre}">Convertir en kit</button>` : ''}
            <button type="button" class="bl-boton" data-accion="exportar" data-id="${p.id}" aria-label="Exportar ${nombre}">Exportar</button>
            <button type="button" class="bl-boton" data-accion="enlace" data-id="${p.id}" data-prueba="enlace-plano" aria-label="Copiar enlace de ${nombre}">Copiar enlace</button>
            <button type="button" class="bl-boton" data-accion="borrar" data-id="${p.id}" aria-label="Borrar ${nombre}">Borrar</button>
          </div></li>`;
}

function el<T extends HTMLElement>(raiz: ParentNode, sel: string): T {
  const e = raiz.querySelector<T>(sel);
  if (!e) throw new Error(`falta ${sel}`);
  return e;
}

export class Interfaz {
  private barraModo: HTMLElement;
  private botonProbar: HTMLButtonElement;
  private paleta: HTMLElement;
  /** F18: las favoritas y recientes, también de la mesa. */
  readonly gustos = new GustosPaleta(almacenDelNavegador());
  /** F18: Boceto y todo el catálogo a la vista, con su grupo y sus palabras. */
  readonly entradasPaleta: readonly EntradaPaleta[];
  readonly iconoDePieza: IconoDePieza;
  /** F18: el buscador, las favoritas y las recientes de la paleta del taller. */
  readonly buscador: PaletaConBuscador;
  private piezaEnMano: string | null = null;
  private readonly oyentesMano: ((id: string | null) => void)[] = [];
  private stats: HTMLElement;
  private cuerpoStats: HTMLElement;
  /** F20 (D-192): el panel derecho: las cifras del vehículo o lo de lo elegido. */
  readonly inspector: Inspector;
  private vista: HTMLElement;
  private hud: HTMLElement;
  /** El monitor de la prueba, que llega con el trozo del editor de lógica al probar con reglas (F14, D-127). */
  private monitorLogica: MonitorLogicaPerezoso;
  private ultimoModoLogica: string | null | undefined = undefined;
  /** Un estado de la lógica puesto con `__blockyLogica.mostrar` (pruebas de punta a punta): el intérprete no lo pisa. */
  private logicaFijada = false;
  private avisos: HTMLElement;
  private modal: HTMLElement;
  private listaPlanos: HTMLElement;
  private nombrePlano: HTMLInputElement;
  private borrando: string | null = null;
  private vuelo: HTMLElement;
  /** true si el HUD de vuelo completo está a la vista (con propulsor): entonces el de manejo no repite altitud ni energía. */
  private vueloCompleto = false;
  private firmaResaltadas = '';
  /** El aviso de diagnóstico (D-35): vive bajo el HUD en la prueba y arriba del panel de stats en el taller. */
  private diag: HTMLElement;
  private ultimoDiag: DiagnosticoConSinCifra | null = null;
  private diagAbierto = false;
  private firmaDiag = '';
  /** Lo que sube o baja «Falta fuerza» (lo dice el seguidor del HUD): va en la banda del diagnóstico cuando el HUD ya no repite el aviso. */
  private queMueveFaltaFuerza = '';
  /** Los textos de los avisos de mecanismo que el HUD muestra ahora: un aviso emergente con el mismo texto no se repite (una sola vez). */
  private textosHud = new Set<string>();
  /** F9: la barra contextual, su menú «Más», la placa y la pista sin nada elegido (`barra-contextual.ts`). */
  readonly barraCtx: BarraContextual;
  /** BL-MJ-11: la hoja «Vista» (tema, contraste, texto, movimiento y calidad), desde el botón «Aa» de la barra. */
  readonly hojaVista: HojaVista;
  private readonly subir: HTMLButtonElement;
  /** Lógica abierta (lo avisa su editor): «◀ Taller» a la vista y la barra contextual escondida. */
  private logicaAbierta = false;
  /** «◀ Taller» pedido desde afuera (el modo Vía, en el cierre). */
  private subirPedido = false;
  /** BL-MJ-22: la lista de pasos que abre mantener pulsado ↶ ↷ (también los de la Vía y el Escenario). */
  readonly historial: HistorialVisible;

  constructor(
    readonly raiz: HTMLElement,
    catalogo: DefinicionPieza[],
    private readonly acciones: AccionesInterfaz,
  ) {
    iniciarClaseTamano();
    const porId = new Map(catalogo.map((p) => [p.id, p]));
    const icono: IconoDePieza = (id) => (id === ID_PIEZA_BOCETO ? '✎' : (dibujoDeChica(id) ?? ICONOS[porId.get(id)?.categoria ?? ''] ?? '◆'));
    const entradas = entradasDePaleta(catalogo);
    this.entradasPaleta = entradas;
    this.iconoDePieza = icono;
    raiz.insertAdjacentHTML(
      'beforeend',
      `
      <header class="bl-barra">
        <button type="button" class="bl-boton bl-subir" data-accion="subirNivel" data-prueba="subir-nivel" hidden title="Volver al taller (Esc)" aria-label="Volver al taller">◀ Taller</button>
        <span class="bl-marca">Blocky</span>
        <span class="bl-modo" data-prueba="modo" aria-label="Modo">Taller</span>
        <span class="bl-fps" data-prueba="fps" title="Cuadros por segundo. Sube en un equipo más rápido o con menos piezas; baja con más piezas y efectos.">— <span class="bl-fps__unidad">FPS</span></span>
        <span class="bl-separador"></span>
        <button type="button" class="bl-boton bl-boton--historial" data-accion="deshacer" data-prueba="deshacer" title="Deshacer (Ctrl+Z) · mantén pulsado para ver el historial" aria-label="Deshacer" aria-haspopup="listbox" aria-expanded="false"><span aria-hidden="true">↶</span></button>
        <button type="button" class="bl-boton bl-boton--historial" data-accion="rehacer" data-prueba="rehacer" title="Rehacer (Ctrl+Y o Ctrl+Mayús+Z) · mantén pulsado para ver el historial" aria-label="Rehacer" aria-haspopup="listbox" aria-expanded="false"><span aria-hidden="true">↷</span></button>
        <button type="button" class="bl-boton bl-boton--planos bl-boton--logica" data-accion="logica" data-prueba="logica" aria-pressed="false" aria-label="Lógica: reglas del vehículo" title="Lógica: reglas del vehículo (qué hace cada pieza y cuándo)"><span class="bl-boton__icono" aria-hidden="true">⑂</span><span class="bl-boton__texto">Lógica</span></button>
        <button type="button" class="bl-boton bl-boton--planos" data-accion="planos" data-prueba="planos" aria-label="Planos"><span class="bl-boton__icono" aria-hidden="true">▤</span><span class="bl-boton__texto">Planos</span></button>
        <button type="button" class="bl-boton bl-boton--primario" data-accion="probar" data-prueba="probar" aria-label="Probar el vehículo">Probar <span aria-hidden="true">▶</span></button>
      </header>
      <nav class="bl-paleta" aria-label="Piezas">${htmlPaleta(entradas, { enMesa: false, icono, alFinal: htmlPiezasChicas() })}</nav>
      <div class="bl-hojas" data-prueba="hojas">
        <section class="bl-vista" data-prueba="vista-previa" hidden aria-live="polite" aria-label="Vista previa del cambio"></section>
        <aside class="bl-stats bl-insp" data-prueba="panel-stats" aria-label="Datos del vehículo o de lo elegido" aria-busy="true">
          ${HTML_CABECERA}
          <div class="bl-stats__cuerpo"></div>
          ${HTML_CARGA}
        </aside>
      </div>
      <section class="bl-hud" data-prueba="hud" hidden aria-label="Prueba del vehículo">
        <div class="bl-hud__fila">
          <div class="bl-hud__cifras" role="group" aria-label="Cifras de la prueba"></div>
          <button type="button" class="bl-boton bl-hud__boton" data-accion="reiniciar" data-prueba="reiniciar" title="Volver al punto de inicio (R)" aria-label="Volver al punto de inicio">⟲</button>
          <button type="button" class="bl-boton bl-hud__boton" data-accion="volver" data-prueba="volver" title="Volver al taller" aria-label="Volver al taller">◀ Taller</button>
        </div>
        <p class="bl-camara-activa" data-prueba="camara-activa" hidden aria-live="polite"></p>
        <div class="bl-vuelo" data-prueba="hud-vuelo" hidden role="group" aria-label="Vuelo"></div>
      </section>
      <div class="bl-avisos" role="status" aria-live="polite" aria-label="Avisos"></div>
      <div class="bl-modal" data-prueba="modal-planos" hidden>
        <div class="bl-modal__caja bl-modal__caja--planos" role="dialog" aria-modal="true" aria-label="Planos">
          <header class="bl-modal__cabeza"><h2>Planos</h2><button type="button" class="bl-boton" data-accion="cerrar-planos" aria-label="Cerrar Planos">✕</button></header>
          <form class="bl-planos__guardar">
            <label>Nombre <input type="text" name="nombre" maxlength="40" data-prueba="nombre-plano" /></label>
            <button type="submit" class="bl-boton bl-boton--primario" data-prueba="guardar-plano">Guardar</button>
          </form>
          <button type="button" class="bl-boton bl-planos__dibujo" data-prueba="abrir-dibujo" title="Vistas de frente, lado y arriba con medidas en mm, en una hoja A4 para imprimir o descargar en SVG">Plano con cotas (imprimir)…</button>
          <button type="button" class="bl-boton bl-planos__dibujo" data-accion="enlace" data-prueba="enlace-abierto" title="Una dirección con el vehículo del taller dentro: quien la abra lo ve en su taller">Copiar enlace del vehículo abierto</button>
          <p class="bl-planos__nota">Se guardan en este navegador. El navegador puede borrarlos: <strong>Exportar</strong> deja una copia en un archivo.</p>
          <p class="bl-planos__nota" data-prueba="nota-app">Si abres Blocky desde «Agregar a inicio», los planos se guardan aparte de los de Safari: pásalos con <strong>Exportar</strong> e <strong>Importar</strong>.</p>
          <ul class="bl-planos__lista" data-prueba="lista-planos" aria-label="Planos guardados"></ul>
          <label class="bl-boton bl-planos__importar">Importar archivo… <input type="file" accept=".json,application/json" hidden /></label>
        </div>
      </div>`,
    );
    this.barraModo = el(raiz, '.bl-modo');
    this.historial = new HistorialVisible(raiz);
    this.botonProbar = el(raiz, '[data-accion="probar"]');
    this.paleta = el(raiz, '.bl-paleta');
    this.stats = el(raiz, '.bl-stats');
    this.cuerpoStats = el(raiz, '.bl-stats__cuerpo');
    this.inspector = new Inspector(this.stats);
    // F17: el sitio de la guía del motor en el panel del vehículo (el de la mesa trae el suyo).
    this.cuerpoStats.before(nuevoHueco('guia'));
    this.vista = el(raiz, '.bl-vista');
    this.hud = el(raiz, '.bl-hud');
    this.monitorLogica = new MonitorLogicaPerezoso(this.hud);
    // Para las pruebas de punta a punta: un estado puesto desde la consola (`__blockyLogica.mostrar(estado)`) queda fijo y el del intérprete (que `main.ts` manda cada 100 ms)
    // no lo pisa hasta `__blockyLogica.mostrar(null)` o hasta que la prueba empieza o termina. Sin efecto en el juego.
    (window as unknown as Record<string, unknown>).__blockyLogica = {
      mostrar: (e: EstadoLogica | null) => {
        this.logicaFijada = e !== null;
        this.pintarEstadoLogica(e);
      },
    };
    this.vuelo = el(raiz, '.bl-vuelo');
    this.avisos = el(raiz, '.bl-avisos');
    this.diag = document.createElement('div');
    this.diag.className = 'bl-diag-caja';
    this.diag.hidden = true;
    this.colocarDiagnostico('taller');
    this.modal = el(raiz, '.bl-modal');
    this.listaPlanos = el(raiz, '.bl-planos__lista');
    this.nombrePlano = el(raiz, '[name="nombre"]');
    this.subir = el<HTMLButtonElement>(raiz, '[data-accion="subirNivel"]');
    this.hojaVista = new HojaVista(raiz);
    // BL-MJ-11: la barra se nombra para los lectores de pantalla, y «Aa» (la hoja «Vista») va antes de «Probar». Se suma aquí y no en la plantilla, como
    // el «?» de BL-MJ-5: la plantilla es la cuenta de primer nivel de F9 (12); con «?» y «Aa» la barra real suma 2 (lo dice la entrega de BL-MJ-11).
    el(raiz, '.bl-barra').setAttribute('aria-label', 'Barra del juego');
    this.botonProbar.insertAdjacentHTML(
      'beforebegin',
      '<button type="button" class="bl-boton bl-boton--vista" data-accion="vista" data-prueba="vista" aria-haspopup="dialog" aria-label="Vista: tema, contraste, tamaño del texto, movimiento y calidad" title="Vista: tema, contraste, tamaño del texto, movimiento y calidad"><span aria-hidden="true">Aa</span></button>',
    );
    this.barraCtx = new BarraContextual(raiz, {
      accion: (id) => this.acciones.accionSeleccion?.(id),
      renombrar: (u, n) => this.acciones.renombrar?.(u, n),
      soltar: () => this.acciones.soltarSeleccion?.(),
      tamano: (f) => this.acciones.tamanoSeleccion?.(f),
      pasoGiro: (g) => this.acciones.pasoGiroSeleccion?.(g),
    });
    document.addEventListener(EVENTO_ZONA_LIBRE, (e) => {
      this.zona = (e as CustomEvent<Reserva>).detail;
      this.apartarBarra();
    });
    document.addEventListener('bl:clase-tamano', () => this.apartarBarra());

    // El editor de lógica avisa si se abrió o cerró y si alguna regla no corre: el botón de la barra lo marca (`aria-pressed` y la insignia «!»).
    document.addEventListener(EVENTO_LOGICA_ESTADO, (e) => {
      const d = (e as CustomEvent<DetalleLogicaEstado>).detail;
      const b = el<HTMLElement>(raiz, '[data-accion="logica"]');
      b.setAttribute('aria-pressed', String(d.abierto));
      this.logicaAbierta = d.abierto;
      this.ponerSubirNivel();
      if (d.conProblemas) b.dataset.insignia = '!';
      else delete b.dataset.insignia;
    });
    document.addEventListener(EVENTO_DIAGNOSTICO, (e) => this.mostrarDiagnostico((e as CustomEvent<DetalleDiagnostico>).detail.diagnostico));
    this.iniciarFps();
    document.addEventListener('bl:clase-tamano', () => this.colocarFps());
    // La cámara activa (D-42): el dibujo avisa con un evento del documento cuando cambia de cámara.
    const rotulo = el<HTMLElement>(raiz, '.bl-camara-activa');
    document.addEventListener(EVENTO_CAMARA_ACTIVA, (e) => {
      const d = (e as CustomEvent<DetalleCamaraActiva>).detail;
      rotulo.hidden = d.texto === null;
      rotulo.textContent = d.texto ?? '';
      rotulo.dataset.indice = String(d.indice);
    });

    // En pantallas chicas, el panel de stats empieza plegado para no tapar el vehículo.
    if (esTelefonoClase(claseTamano())) this.plegarPanel(true);
    this.buscador = new PaletaConBuscador(this.paleta, { entradas, enMesa: false, icono, gustos: this.gustos, tomar: (id) => this.tomarDePaleta(id), aviso: (t) => this.aviso(t) });
    document.addEventListener(EVENTO_MIS_PIEZAS, (e) => this.buscador.fijarMias((e as CustomEvent<MiaEnPaleta[]>).detail));
    vigilarZonaLibre(raiz);

    raiz.addEventListener('click', (e) => this.alClic(e));
    // BL-MJ-11: Intro y Espacio sobre un botón de estos paneles son del botón (lo activan), no del juego: sin esto Intro = «colocar» cancelaba el clic
    // y con teclado no se abría Lógica, Planos, «?» ni «Vista». Lo corta la entrada (`conectarTeclasTecnico`, la misma trampa de F8); estos paneles no tienen campos.
    for (const panel of [el(raiz, '.bl-barra'), this.paleta, this.stats, this.hud]) conectarTeclasTecnico(panel, () => {});
    el<HTMLButtonElement>(raiz, '.bl-stats__titulo').addEventListener('click', () => {
      this.plegarPanel(!this.panelPlegado);
      for (const f of this.oyentesPanel) f(this.panelPlegado);
    });
    el<HTMLFormElement>(raiz, '.bl-planos__guardar').addEventListener('submit', (e) => {
      e.preventDefault();
      this.acciones.guardarPlano(this.nombrePlano.value.trim() || 'Vehículo sin nombre');
    });
    el<HTMLInputElement>(raiz, '.bl-planos__importar input').addEventListener('change', (e) => {
      const f = (e.target as HTMLInputElement).files?.[0];
      if (f) this.acciones.importarArchivo(f);
      (e.target as HTMLInputElement).value = '';
    });
  }

  private zona: Reserva | null = null;
  /** F20: en el iPad vertical el árbol va sobre la escena, a la izquierda, y la zona libre (`zona-libre.ts`) no lo cuenta: la barra de lo elegido se pone a su derecha. */
  apartarBarra(): void {
    const arbol = claseTamano() === 'M' ? this.raiz.querySelector('.bl-paleta[data-ve="arbol"] .bl-izq-arbol') : null;
    const z = this.zona;
    this.barraCtx.colocar(z && arbol ? { ...z, izquierda: Math.max(z.izquierda, arbol.getBoundingClientRect().right) } : (z ?? undefined));
  }

  private readonly oyentesPanel: ((plegado: boolean) => void)[] = [];
  /** F20: avisa cuando alguien pliega o abre el panel derecho con su botón. */
  oirPanel(f: (plegado: boolean) => void): void {
    this.oyentesPanel.push(f);
  }
  get panelPlegado(): boolean {
    return this.stats.classList.contains('bl-stats--plegado');
  }

  plegarPanel(plegar: boolean): void {
    this.stats.classList.toggle('bl-stats--plegado', plegar);
    el(this.stats, '.bl-stats__titulo').setAttribute('aria-expanded', String(!plegar));
  }

  private alClic(e: Event): void {
    const t = (e.target as HTMLElement).closest<HTMLElement>('button, [data-accion]');
    // La barra contextual atiende sus propios botones (sus `data-accion` son ids de `accionesPara`).
    if (!t || t.closest('.bl-ctx-caja')) return;
    // El ⓘ de una cifra abre su «qué la mueve» (una a la vez): se cierra la que estaba abierta.
    if (t.dataset.info !== undefined) {
      const cifra = t.closest<HTMLElement>('.bl-cifra');
      const abrir = !cifra?.classList.contains('bl-cifra--abierta');
      for (const c of this.stats.querySelectorAll('.bl-cifra--abierta')) {
        c.classList.remove('bl-cifra--abierta');
        c.querySelector('[data-info]')?.setAttribute('aria-expanded', 'false');
      }
      if (cifra && abrir) {
        cifra.classList.add('bl-cifra--abierta');
        t.setAttribute('aria-expanded', 'true');
      }
      return;
    }
    // Tocar el aviso de diagnóstico lo abre entero (en el teléfono se ve en una línea) o lo cierra.
    if (t.classList.contains('bl-diag__cabeza')) {
      this.diagAbierto = !this.diagAbierto;
      this.firmaDiag = '';
      this.mostrarDiagnostico(this.ultimoDiag);
      return;
    }
    const pieza = t.dataset.pieza;
    if (pieza) return this.alternar(pieza, t);
    switch (t.dataset.accion) {
      case 'subirNivel':
        return this.subirNivel();
      case 'probar':
        return this.acciones.probar();
      case 'volver':
        return this.acciones.volver();
      case 'reiniciar':
        return this.acciones.reiniciar();
      case 'deshacer':
        return this.acciones.deshacer();
      case 'rehacer':
        return this.acciones.rehacer();
      case 'confirmar':
        return this.acciones.confirmarVistaPrevia();
      case 'cancelar':
        return this.acciones.cancelarVistaPrevia();
      case 'logica':
        document.dispatchEvent(new CustomEvent(EVENTO_LOGICA_ALTERNAR));
        return;
      case 'planos':
        return this.acciones.abrirPlanos();
      case 'vista':
        return this.hojaVista.alternar();
      case 'cerrar-planos':
        this.modal.hidden = true;
        return;
      case 'cargar':
        this.modal.hidden = true;
        return this.acciones.cargarPlano(t.dataset.id!);
      case 'exportar':
        return this.acciones.exportarPlano(t.dataset.id!);
      case 'borrar': {
        const id = t.dataset.id!;
        if (this.borrando !== id) {
          this.borrando = id;
          t.textContent = '¿Seguro?';
          return;
        }
        this.borrando = null;
        return this.acciones.borrarPlano(id);
      }
      default:
        return;
    }
  }

  private alternar(pieza: string, boton: HTMLElement): void {
    // F17 (D-148): «Piezas chicas» no se toma: abre la mesa.
    if (pieza === ID_PIEZAS_CHICAS) return void document.dispatchEvent(new CustomEvent(EVENTO_ABRIR_MESA));
    const activa = boton.classList.contains('bl-herramienta--activa');
    if (activa) return this.acciones.tomarPieza(null);
    // Tocar una ficha no la cambia de sitio bajo el dedo.
    this.tomarDePaleta(pieza, { recordar: !boton.classList.contains('bl-paleta-ficha') });
  }

  /** F18 (D-166): pone en la mano lo elegido en una paleta. Una de «Mis piezas» se monta; una chica, desde el taller, abre la mesa con ella. */
  tomarDePaleta(id: string, op: { recordar: boolean } = { recordar: true }): void {
    if (op.recordar) this.gustos.usar(id);
    if (id.startsWith(PREFIJO_MIA)) return this.acciones.tomarMia?.(id.slice(PREFIJO_MIA.length));
    const chica = this.entradasPaleta.some((e) => e.id === id && e.mesa);
    if (!chica || this.raiz.classList.contains('bl-mesa')) return this.acciones.tomarPieza(id);
    const r = this.acciones.abrirMesaCon?.(id);
    if (r && !r.ok) this.aviso(r.motivo, 'mal');
  }

  /** F18: avisa cada vez que cambia la pieza en la mano (null: vacía). */
  oirPiezaEnMano(f: (id: string | null) => void): void {
    this.oyentesMano.push(f);
    f(this.piezaEnMano);
  }

  marcarHerramienta(h: PiezaEnMano): void {
    // El CSS del teléfono vertical junta la vista previa y el panel de colocar en una sola hoja cuando se está colocando una pieza.
    this.raiz.dataset.herramienta = h === null ? '' : h.id === ID_PIEZA_BOCETO ? 'boceto' : 'pieza';
    // La paleta del taller y la de la mesa.
    for (const b of this.raiz.querySelectorAll<HTMLElement>('.bl-paleta .bl-herramienta')) {
      const activa = h !== null && b.dataset.pieza === h.id;
      b.classList.toggle('bl-herramienta--activa', activa);
      b.setAttribute('aria-pressed', String(activa));
    }
    this.piezaEnMano = h?.id ?? null;
    this.mirar();
    this.buscador.marcarEnMano(this.piezaEnMano);
    for (const f of this.oyentesMano) f(this.piezaEnMano);
  }

  fijarModo(modo: 'taller' | 'manejo'): void {
    this.raiz.dataset.modo = modo;
    this.barraModo.textContent = modo === 'taller' ? 'Taller' : 'Prueba';
    this.botonProbar.hidden = modo !== 'taller';
    el<HTMLElement>(this.raiz, '[data-accion="logica"]').hidden = modo !== 'taller';
    this.monitorLogica.reiniciar(modo === 'manejo');
    this.ultimoModoLogica = undefined;
    this.paleta.hidden = modo !== 'taller';
    if (modo !== 'taller') this.buscador.cerrar();
    this.stats.hidden = modo !== 'taller';
    this.ponerSubirNivel();
    this.hud.hidden = modo !== 'manejo';
    this.colocarDiagnostico(modo);
    this.colocarFps();
    if (modo !== 'manejo') this.mostrarHUDVuelo(null);
    if (modo !== 'taller') this.mostrarVistaPrevia(null);
  }

  /**
   * El medidor de FPS siempre está a la vista (F4, criterio 12c): en la barra del taller; en la prueba, en el teléfono, la barra se esconde y el medidor
   * pasa a la fila del HUD (junto a «◀ Taller»). Se reubica al cambiar de modo y al girar el teléfono.
   */
  private colocarFps(): void {
    const chip = el<HTMLElement>(this.raiz, '.bl-fps');
    const enHud = this.raiz.dataset.modo === 'manejo' && esTelefonoClase(claseTamano());
    if (enHud) el(this.hud, '.bl-hud__fila').insertBefore(chip, el(this.hud, '.bl-hud__fila').firstChild);
    else el(this.raiz, '.bl-barra').insertBefore(chip, el(this.raiz, '.bl-separador'));
  }

  /** El aviso de diagnóstico va bajo el HUD en la prueba y arriba de las stats en el taller. */
  private colocarDiagnostico(modo: 'taller' | 'manejo'): void {
    if (modo === 'manejo') this.hud.appendChild(this.diag);
    else this.stats.insertBefore(this.diag, this.cuerpoStats);
    this.firmaDiag = '';
    this.diag.dataset.modo = modo;
  }

  /**
   * El aviso de diagnóstico (D-35, D-45): las piezas que limitan y el causante principal, con su cifra y unidad. `null` (o nada que decir) lo oculta.
   * En el taller es un estimado sin simular («≈»); en la prueba, en vivo. Puro de cálculo: recibe el diagnóstico ya hecho, y solo repinta si cambió.
   */
  mostrarDiagnostico(d: Diagnostico | null): void {
    this.ultimoDiag = d;
    const estimado = this.raiz.dataset.modo !== 'manejo';
    // F19: lo de la transmisión lo dice su aviso (`marchas.ts`), una sola vez.
    if (d && !estimado) d = sinLoDeTransmision(d, this.piezasTransmision);
    // En la prueba, el actuador sin fuerza ya sale en el HUD de mecanismos: no se repite aquí (una sola vez).
    const html = htmlDiagnostico(d && !estimado ? sinAvisosDeActuador(d) : d, estimado, this.diagAbierto, !estimado && diagnosticoDiceFaltaFuerza(d) ? this.queMueveFaltaFuerza : '');
    const firma = `${estimado}|${this.diagAbierto}|${html}`;
    if (firma === this.firmaDiag) return;
    this.firmaDiag = firma;
    this.diag.hidden = html === '';
    this.diag.innerHTML = html;
    // La banda acaba de decir «Falta fuerza»: el aviso del HUD (el mismo déficit) sale sin esperar al próximo cuadro del HUD.
    if (!estimado && diagnosticoDiceFaltaFuerza(d)) for (const a of this.vuelo.querySelectorAll(SELECTOR_FALTA_FUERZA_HUD)) a.remove();
  }

  private piezasTransmision: ReadonlySet<string> = new Set();
  /** F19: las piezas de las que habla el aviso de la transmisión en esta prueba: la banda del diagnóstico no las repite. */
  fijarPiezasTransmision(uids: ReadonlySet<string>): void {
    this.piezasTransmision = uids;
  }

  /** Un medidor de cuadros por segundo propio (cuenta los cuadros del navegador, también en el taller): se ve siempre en la barra (F4, criterio 12c). */
  private iniciarFps(): void {
    const chip = el<HTMLElement>(this.raiz, '.bl-fps');
    const medidor = new MedidorFps();
    let ultimoTexto = 0;
    const cuadro = (ahora: number) => {
      medidor.marcar(ahora);
      if (ahora - ultimoTexto > 500) {
        ultimoTexto = ahora;
        const n = Math.round(medidor.fps);
        chip.dataset.fps = String(n);
        chip.innerHTML = `${n > 0 ? n : '—'} <span class="bl-fps__unidad">FPS</span>`;
      }
      requestAnimationFrame(cuadro);
    };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(cuadro);
  }

  habilitarDeshacer(deshacer: boolean, rehacer: boolean): void {
    el<HTMLButtonElement>(this.raiz, '.bl-barra [data-accion="deshacer"]').disabled = !deshacer;
    el<HTMLButtonElement>(this.raiz, '.bl-barra [data-accion="rehacer"]').disabled = !rehacer;
  }

  // ——— F9: taller unificado ———

  /**
   * Lo elegido en el taller (`Seleccion.md`): dibuja la barra contextual, su menú y la placa, o la pista si no hay nada. `datos` sale de `datosDeBarra`
   * (contrato `seleccion.ts`); null o «nada» = S1. Lo llama el cierre en `main.ts` cada vez que cambia la selección, el grafo o la herramienta abierta.
   */
  mostrarSeleccion(datos: DatosBarra | null): void {
    const conjunto = datos ? this.detalleConjunto?.() : null;
    this.barraCtx.mostrar(datos && conjunto ? { ...datos, detalle: conjunto } : datos);
    if (conjunto) this.barraCtx.caja.dataset.seleccion = 'conjunto';
    else delete this.barraCtx.caja.dataset.seleccion;
    this.elegido = datos;
    this.mirar();
    this.ponerSubirNivel();
  }

  private elegido: DatosBarra | null = null;
  /** F20 (D-192): el panel mira lo elegido; con una pieza en la mano, el vehículo, para ver cómo cambian sus cifras. */
  private mirar(): void {
    const d = this.piezaEnMano === null ? this.elegido : null;
    this.inspector.mirar(d ? piezasDe(d.seleccion) : [], d?.nombre);
  }
  /** F20: de dónde salen el vehículo, las secciones y los nombres del panel derecho. */
  usarInspector(fuente: FuenteInspector): void {
    this.inspector.usar(fuente);
  }
  /** F20: F2 y tocar el nombre en la cabecera del panel. */
  get puedeRenombrar(): boolean {
    return this.inspector.puedeRenombrar;
  }
  renombrarElegida(): void {
    this.inspector.renombrar();
  }

  private detalleConjunto: (() => string | null) | null = null;
  /** F17 (D-148): quién dice cuántas piezas, qué masa y a qué está unido el conjunto elegido; null si lo elegido no es un conjunto. */
  fijarDetalleConjunto(f: () => string | null): void {
    this.detalleConjunto = f;
  }

  /** Recoloca la barra contextual junto a lo elegido (cuando la cámara se mueve o el gizmo cambia de sitio): centro en pantalla y radio del gizmo, en px. */
  colocarBarra(ancla: DatosBarra['ancla']): void {
    this.barraCtx.colocar(undefined, ancla);
  }

  /** «◀ Taller» a la vista aunque el modo sea el taller (el modo Vía lo pide en el cierre). En la prueba y en Lógica sale solo. */
  mostrarSubirNivel(si: boolean): void {
    this.subirPedido = si;
    this.ponerSubirNivel();
  }

  private ponerSubirNivel(): void {
    const enPrueba = this.raiz.dataset.modo === 'manejo';
    // F19 (`Marchas.md`): en la prueba está el del HUD; dos «◀ Taller» sobraban.
    this.subir.hidden = enPrueba || !(this.logicaAbierta || this.subirPedido);
    this.barraCtx.mostrarEnTaller(!enPrueba && !this.logicaAbierta && !this.subirPedido);
  }

  /** «◀ Taller» (y Esc, por la entrada): sube un nivel. Pasa por la acción abstracta `subirNivel`; sin quien la oiga, vuelve de la prueba. */
  private subirNivel(): void {
    if (this.acciones.pulsar) return this.acciones.pulsar('subirNivel');
    if (this.raiz.dataset.modo === 'manejo') return this.acciones.volver();
    if (this.logicaAbierta) document.dispatchEvent(new CustomEvent(EVENTO_LOGICA_ALTERNAR));
  }

  /** Las cifras del vehículo en el panel derecho. `sueltas` ya no se dice aquí: lo suelto tiene su línea (`src/ui/sueltas.ts`). */
  mostrarHoja(hoja: HojaStats, extra: { piezas: number; sinEnergia: number; sueltas?: number; conPropulsor?: boolean; conMotor?: boolean }): void {
    const resumen = el<HTMLElement>(this.stats, '.bl-stats__resumen');
    resumen.textContent = resumenDeHoja(hoja);
    resumen.title = ayudaDeResumen(hoja);
    this.inspector.mostrarHoja(hoja, extra);
  }

  /** F20 (`PanelStats.md` E4): las filas grises mientras se abre un plano. */
  cargandoHoja(si: boolean): void {
    this.inspector.cargando(si);
  }

  /**
   * F13 (BL-T13-CIERRE-A, `Agua.md` W8–W12): «En el agua ≈» al pie de las stats del taller (solo con `?f13`; lo llama `arranque/clima.ts` tras cada `mostrarHoja`).
   * null la quita (sin piezas no hay vehículo que flote).
   */
  mostrarEnElAgua(a: { flota: boolean | null; cifras: readonly Cifra[]; motivo?: string } | null): void {
    this.inspector.mostrarEnElAgua(a);
  }

  /** Vista previa del cambio: antes y después, en verde si mejora y en rojo si empeora (sin color si se ven iguales). */
  mostrarVistaPrevia(v: VistaPrevia | null): void {
    if (!v) {
      this.vista.hidden = true;
      this.vista.innerHTML = '';
      return;
    }
    this.vista.hidden = false;
    this.vista.classList.toggle('bl-vista--invalida', !v.valida);
    this.vista.innerHTML = htmlVistaPrevia(v);
  }

  /** El monitor de la lógica al probar (D-38): recibe el `EstadoLogica` de cada paso (lo engancha el cierre en `main.ts`); `null` lo deja en «—». Solo lee. */
  mostrarEstadoLogica(estado: EstadoLogica | null): void {
    // `null` (empezar o terminar la prueba) suelta un estado fijado desde la consola; uno del intérprete no lo pisa.
    if (estado === null) this.logicaFijada = false;
    else if (this.logicaFijada) return;
    this.pintarEstadoLogica(estado);
  }

  private pintarEstadoLogica(estado: EstadoLogica | null): void {
    this.monitorLogica.mostrar(estado);
    // El botón táctil de modo escribe el modo activo; solo avisa cuando cambia.
    const modo = estado?.modo ?? null;
    if (modo !== this.ultimoModoLogica) {
      this.ultimoModoLogica = modo;
      document.dispatchEvent(new CustomEvent<DetalleModoLogica>(EVENTO_MODO_LOGICA, { detail: { modo } }));
    }
  }

  /**
   * HUD de manejo. En el teléfono los nombres largos se acortan («Frenado», «Giro»); el nombre completo queda en el `title`.
   * Con el HUD de vuelo a la vista, Altitud y Energía salen solo en él (con su barra), sin repetirse aquí; con la batería en 0 Wh se esconden
   * el tiempo de empuje y el empuje/peso, que ya no dicen nada.
   */
  mostrarHUD(cifras: Cifra[]): void {
    const { cifras: sinRepetir, lineas } = motivosComunes(sinRepetirVuelo(sinCifrasMuertas(cifras), this.vueloCompleto));
    el(this.hud, '.bl-hud__cifras').innerHTML = sinRepetir.map((c) => htmlCifra(c, { conDetalle: false, clase: 'bl-hud__cifra', nombreCorto: true })).join('') + lineas.map(htmlMotivoComun).join('');
  }

  /**
   * HUD de vuelo, debajo del HUD de manejo: altitud, velocidad vertical, inclinación, empuje/peso, altitud alcanzada y estimada, energía, y los avisos
   * de capacidad. `null` lo oculta (vehículo sin propulsor ni motor de cilindros). Un vehículo sin propulsor solo lo muestra si hay un aviso de capacidad o del tren motriz.
   */
  mostrarHUDVuelo(datosHud: DatosVuelo | null): void {
    // «Falta fuerza» sale una vez: si la banda del diagnóstico ya dice el mismo déficit, el HUD no lo repite.
    const ff = (datosHud as { faltaFuerza?: { queLoMueve?: string } | null } | null)?.faltaFuerza;
    if (ff?.queLoMueve && ff.queLoMueve !== this.queMueveFaltaFuerza) {
      this.queMueveFaltaFuerza = ff.queLoMueve;
      this.firmaDiag = '';
    }
    const datos = datosHud && this.raiz.dataset.modo === 'manejo' ? sinFaltaFuerzaRepetida(datosHud, this.ultimoDiag) : datosHud;
    this.vueloCompleto = !!datos?.conVuelo;
    if (!datos || (!datos.conVuelo && datos.capacidad.length === 0 && datos.tren.length === 0 && !datos.faltaFuerza && !hayDatosMecanismos(datos.mecanismos))) {
      this.textosHud.clear();
      this.vuelo.hidden = true;
      this.vuelo.innerHTML = '';
      this.resaltar([]);
      return;
    }
    this.vuelo.hidden = false;
    this.vuelo.innerHTML = htmlHudVuelo(datos);
    this.quitarEmergentesRepetidos(datos.mecanismos?.avisos.map((a) => a.texto) ?? []);
    this.resaltar(datos.mecanismos?.resaltadas ?? []);
  }

  /** Pide al dibujo resaltar las piezas de los avisos de mecanismo; solo avisa cuando la lista cambia. */
  private resaltar(piezas: { uid: string; nivel: 'rojo' | 'amarillo' }[]): void {
    const firma = piezas.map((p) => `${p.uid}:${p.nivel}`).sort().join(',');
    if (firma === this.firmaResaltadas) return;
    this.firmaResaltadas = firma;
    document.dispatchEvent(new CustomEvent<DetalleResaltar>(EVENTO_RESALTAR_PIEZAS, { detail: { piezas: piezas.map((p) => ({ uid: p.uid, nivel: p.nivel === 'rojo' ? 'rojo' : 'amarillo' })) } }));
  }

  /** Una vez que el HUD muestra un aviso de mecanismo, el aviso emergente con su mismo texto (el que da la física al empezar) sobra: se quita. */
  private quitarEmergentesRepetidos(textos: string[]): void {
    this.textosHud = new Set(textos.map(claveDeAviso));
    for (const p of [...this.avisos.children]) if (this.textosHud.has(claveDeAviso(p.textContent ?? ''))) p.remove();
  }

  /**
   * Un aviso emergente. En la prueba espera `ESPERA_AVISO_REPETIDO_MS` (un poco más que el cuadro del HUD, 100 ms): si en ese tiempo el HUD ya muestra un aviso de
   * mecanismo con el mismo texto, no se saca de nuevo (los avisos de mecanismos salen una sola vez: en el HUD, con su cifra, de la física).
   */
  aviso(texto: string, tipo: 'info' | 'mal' = 'info'): void {
    if (this.raiz.dataset.modo === 'manejo') {
      setTimeout(() => {
        if (!this.textosHud.has(claveDeAviso(texto))) this.sacarAviso(texto, tipo);
      }, ESPERA_AVISO_REPETIDO_MS);
      return;
    }
    this.sacarAviso(texto, tipo);
  }

  private sacarAviso(texto: string, tipo: 'info' | 'mal'): void {
    const p = document.createElement('p');
    p.className = `bl-aviso bl-aviso--${tipo}`;
    p.textContent = texto;
    this.avisos.appendChild(p);
    setTimeout(() => p.remove(), 3500);
    while (this.avisos.children.length > 3) this.avisos.firstElementChild?.remove();
  }

  abrirPlanos(nombre: string, lista: ResumenPlano[]): void {
    this.nombrePlano.value = nombre;
    this.mostrarPlanos(lista);
    this.modal.hidden = false;
  }

  mostrarPlanos(lista: ResumenPlano[]): void {
    this.borrando = null;
    this.listaPlanos.innerHTML = lista.length
      ? lista
          .map(
            (p) => htmlTarjetaPlano(p),
          )
          .join('')
      : '<li class="bl-planos__vacio">Todavía no hay planos guardados.</li>';
  }

  cerrarPlanos(): void {
    this.modal.hidden = true;
  }
}
