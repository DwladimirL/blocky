// Nodo `interfaz-informacion`: el panel de la herramienta «Ajustar». Una sola tarjeta que cambia con la pieza elegida:
// - el motor de cilindros (D-32): cuántos cilindros y, por cilindro, posición, ángulo, diámetro y carrera;
// - el material (D-31) de las piezas que lo admiten, con lo que aguantan.
// Arriba, siempre a la vista, la vista previa ▲▼ de antes y después (cilindrada, par, potencia, rpm, consumo en L/h y masa; o masa y capacidad).
// Todo se maneja con ratón, con toque (zonas de `--touch-min` o más) y con teclado. Toda cifra lleva unidad y dice qué la sube o la baja.
import type { IdMaterial } from '../contratos/catalogo';
import type { CambioStat } from '../contratos/stats';
import type { CampoPosicion } from '../editor/actuador';
import type { AvisoPanelActuador } from '../editor/carga-actuador';
import type { CampoRueda, RangoMedida } from '../editor/rueda';
import type { GomaRueda } from '../contratos/vehiculo';
import { CAMPOS_RUEDA, GOMAS_RUEDA, TEXTOS_RUEDA } from '../editor/rueda';
import type { CampoCilindro, OpcionMaterial } from '../editor/motor';
import { CAMPOS_CILINDRO, rangoDeCampo, TEXTOS_CAMPO } from '../editor/motor';
import { escapar, formatear } from './cifras';
import './motor.css';
import './mecanismos.css';
import './rueda.css';
import { esTelefono } from './clase-tamano';
import { aplicarMas, instalarHoja } from './barra-contextual';
import { motivoFila, resumenFila } from './vista-previa';

/** El material de fábrica (el de la definición de la pieza, sin elegir uno) se llama «fabrica»; los otros, su id. */
export type MaterialElegido = IdMaterial | 'fabrica';
export const MAX_CILINDROS_PANEL = 12;

export interface EstadoPanelMotor {
  /** false si la herramienta «Ajustar» no está activa: el panel se cierra. */
  abierto: boolean;
  /** La pieza elegida; null si todavía no se tocó ninguna. */
  pieza: null | {
    nombre: string;
    tipo: 'motor' | 'material' | 'actuador' | 'rueda' | 'cilindro' | 'escape' | 'cinta' | 'ninguno';
    /** El nombre de la pieza en el vehículo (F5, `PanelActuador.md` v2): el título del panel. Ausente: el título es el de siempre («Mecanismo · Bisagra con motor»). */
    nombreDePieza?: { uid: string; actual: string; propio: boolean; sub: string };
    /** Para `ninguno`: por qué esta pieza no tiene nada que ajustar. */
    motivo?: string;
  };
  /** Las filas ▲▼ de la vista previa (la del cambio en curso, o la del último que se aplicó). */
  filas: CambioStat[];
  /** Título de la vista previa: «Vista previa», o «Último cambio» cuando ya se aplicó. */
  etiquetaVista: string;
  material: null | {
    /** El material guardado en la pieza: null = el de fábrica. */
    elegido: MaterialElegido;
    /** El que se está mirando (el cursor encima, o el primer toque en el teléfono) y todavía no se aplicó; null si ninguno. */
    pendiente: MaterialElegido | null;
    opciones: OpcionMaterial[];
    /** Nombre del material de fábrica de la pieza (para el chip «De fábrica»). */
    deFabrica: string;
    puedeElegir: boolean;
    nota?: string;
  };
  /** E3 y E4 del actuador (condición 4 de la puerta de F4): falta de fuerza (estimada sin simular) o sin energía. Ausente o null: sin aviso. */
  aviso?: AvisoPanelActuador | null;
  /** El mecanismo (bisagra con motor, pistón; D-39): grupo, modo, reposo y activo. Null si la pieza no es un actuador. */
  actuador: null | {
    unidad: '°' | 'm';
    recorrido: [number, number];
    paso: number;
    decimales: number;
    grupo: number | null;
    modo: 'alternar' | 'mantener';
    reposo: number;
    activo: number;
    /** Otros mecanismos que se mueven con el mismo grupo. */
    tambienMueve: string[];
    notas: string[];
    /** BL-MEC, solo la bisagra con motor: `rpm` del giro continuo (null = va de reposo a activo) y lo más rápido que gira. */
    giro?: { rpm: number | null; rpmMax: number };
  };
  /** El radio y el ancho de una rueda (D-43), en m, con su rango. Ausente si la pieza no es una rueda ajustable. */
  rueda?: {
    radioM: number;
    anchoM: number;
    /** La llanta, en % del radio (BL-MOD parte 7). */
    llantaPct: number;
    /** F24, H12: la goma elegida y cuántas otras ruedas del vehículo llevan la otra. */
    goma: GomaRueda;
    otrasConOtraGoma: number;
    radio: RangoMedida;
    ancho: RangoMedida;
    llanta: RangoMedida;
  };
  /** Anclar la pieza a la mesa del banco de pruebas (D-44). Null si no hay pieza elegida. */
  banco: null | {
    /** true si esta pieza es la anclada. */
    anclada: boolean;
    /** El nombre de otra pieza ya anclada (anclar esta la reemplaza), o null. */
    otra: string | null;
  };
  /** F6 (`PanelMotor.md`): la pestaña del motor que se ve («Cilindros» o «Por dentro») y lo que muestra «Por dentro». Ausente: sin pestañas, como antes. */
  pestanaMotor?: 'cilindros' | 'por-dentro';
  porDentro?: EstadoPorDentro | null;
  /** F6 (cierre de la tanda 3): las filas que se ajustan de un cilindro armado a mano o de un escape, y el aviso de un recorte. Ausente: la pieza no es ninguno. */
  ajustes?: { filas: FilaAjustePieza[]; aviso?: string | null; nota?: string; marcha?: MarchaEscape };
  motor: null | {
    cilindros: { posicionMm: number; anguloBancadaGrados: number; diametroMm: number; carreraMm: number }[];
    elegido: number;
    valida: boolean;
    motivo?: string;
    notas: string[];
  };
}

export interface AccionesPanelMotor {
  fijarCilindros(n: number): void;
  elegirCilindro(i: number): void;
  previsualizarCampo(i: number, campo: CampoCilindro, valor: number): void;
  aplicarCampo(i: number, campo: CampoCilindro, valor: number): void;
  cancelarPrevia(): void;
  /** Mirar un material (cursor encima o foco) o dejar de mirarlo (`null`). */
  verMaterial(m: MaterialElegido | null): void;
  /** Elegir un material: `confirmar` es false con un dedo (el primer toque solo muestra la vista previa). */
  elegirMaterial(m: MaterialElegido, confirmar: boolean): void;
  aplicarMaterial(): void;
  /** Mecanismo (D-39): elegir el grupo (1 a 9) o ninguno (`null`), y alternar o mantener. */
  fijarGrupo(grupo: number | null): void;
  fijarModo(modo: 'alternar' | 'mantener'): void;
  /** BL-MEC: rpm del giro continuo de la bisagra con motor (null: vuelve a ir de reposo a activo). */
  fijarGiro(rpm: number | null): void;
  /** Mover el deslizador de reposo o de activo (vista previa) y soltarlo o pulsar − y + (aplicar). */
  previsualizarPosicion(campo: CampoPosicion, valor: number): void;
  aplicarPosicion(campo: CampoPosicion, valor: number): void;
  /** Anclar la pieza a la mesa del banco (D-44), o soltarla. */
  anclarAlBanco(si: boolean): void;
  /** Rueda (D-43): mover el deslizador de radio o de ancho (vista previa) y soltarlo o pulsar − y + (aplicar). */
  previsualizarRueda(campo: CampoRueda, valor: number): void;
  aplicarRueda(campo: CampoRueda, valor: number): void;
  ponerGoma(goma: GomaRueda, todas: boolean): void;
  /** Nombre de la pieza (F5): por qué un texto no se puede usar (`null` si se puede), y guardarlo (`null` devuelve el nombre por defecto). */
  comprobarNombre?(texto: string): string | null;
  /** F6: pasar entre «Cilindros» y «Por dentro», y mover una barra de la mecánica (vista previa al arrastrar, aplicar al soltar o con − y +). */
  elegirPestanaMotor?(p: 'cilindros' | 'por-dentro'): void;
  previsualizarMecanica?(barra: BarraMecanica, valor: number): void;
  aplicarMecanica?(barra: BarraMecanica, valor: number): void;
  fijarNombre?(texto: string | null): void;
  /** F6 (cierre de la tanda 3): cilindro y escape. Mover el deslizador (vista previa) y soltarlo o pulsar − y + (aplicar). */
  previsualizarAjuste?(campo: CampoAjustePieza, valor: number): void;
  aplicarAjuste?(campo: CampoAjustePieza, valor: number): void;
  /** F9 (`PanelAjustar.md` v2, E9): «＋ Regla con esta pieza» abre Lógica con una regla nueva que ya mueve la pieza. */
  reglaConPieza?(): void;
}

import { VistaPorDentro, type EstadoPorDentro } from './panel-por-dentro';
import type { BarraMecanica } from '../editor/motor';
import type { CampoAjustePieza, FilaAjustePieza, MarchaEscape } from '../editor/ajuste-pieza';

function el<T extends HTMLElement>(raiz: ParentNode, sel: string): T {
  const e = raiz.querySelector<T>(sel);
  if (!e) throw new Error(`falta ${sel}`);
  return e;
}

/** Una fila ▲▼ de la vista previa: antes, flecha y después con su unidad; «—» con su motivo si no se puede calcular. */
export function htmlFilaCambio(c: CambioStat): string {
  const { flecha, clase } = resumenFila(c);
  const motivo = motivoFila(c);
  const fila = `<tr class="bl-motor__fila ${clase}" data-clave="${c.clave}" data-mueve="${escapar(c.antes.queLaMueve)}" title="${escapar(c.antes.queLaMueve)}">
      <th scope="row">${escapar(c.antes.nombre)}</th>
      <td class="bl-vista__antes">${formatear(c.antes.valor, c.antes.decimales)}</td>
      <td class="bl-vista__flecha" aria-hidden="true">${flecha}</td>
      <td class="bl-vista__despues">${formatear(c.despues.valor, c.despues.decimales)} <span class="bl-cifra__unidad">${escapar(c.despues.unidad)}</span></td>
    </tr>`;
  return motivo ? `${fila}<tr class="bl-motor__sub"><td colspan="4">${escapar(motivo)}</td></tr>` : fila;
}

/** Los textos del panel de material: nombre y densidad de un chip. */
export function textoChipMaterial(o: OpcionMaterial): string {
  return `${o.nombre} · ${formatear(o.densidadKgM3, 0)} kg/m³ · ${formatear(o.resistenciaMPa, 0)} MPa`;
}

export class PanelMotor {
  private readonly caja: HTMLElement;
  private estado: EstadoPanelMotor | null = null;
  private arrastrando: CampoCilindro | null = null;
  private arrastrandoPosicion: CampoPosicion | null = null;
  private arrastrandoRueda: CampoRueda | null = null;
  private arrastrandoAjuste: CampoAjustePieza | null = null;
  /** En el teléfono el mecanismo empieza plegado: solo título y vista previa (el vehículo queda a la vista). */
  /** En el teléfono el cuerpo del mecanismo empieza plegado (deja ver el vehículo); el botón «Ajustar mecanismo» lo abre. */
  private mecanismoPlegado = true;
  private porDentro!: VistaPorDentro;

  constructor(
    private readonly raiz: HTMLElement,
    private readonly acciones: AccionesPanelMotor,
  ) {
    const chipsMaterial = (['fabrica', 'madera', 'aluminio', 'acero', 'fibra'] as MaterialElegido[])
      .map((m) => `<button type="button" class="bl-boton bl-motor__chip" role="radio" aria-checked="false" data-material="${m}" data-prueba="material-${m}"><span data-campo="nombre"></span><small data-campo="detalle"></small></button>`)
      .join('');
    const chipsCilindro = Array.from({ length: MAX_CILINDROS_PANEL }, (_, i) => `<button type="button" class="bl-boton bl-motor__chip bl-motor__chip--num" role="radio" aria-checked="false" data-cilindro="${i}" data-prueba="cilindro-${i}" aria-label="Cilindro ${i + 1}">${i + 1}</button>`).join('');
    const filas = CAMPOS_CILINDRO.map((k) => {
      const t = TEXTOS_CAMPO[k];
      return `<div class="bl-forma__fila" data-prueba="motor-${k}" data-clave="${k}" title="${escapar(t.queLaMueve)}">
        <div class="bl-forma__linea"><span class="bl-forma__nombre">${t.nombre}</span><span class="bl-forma__valor"><span class="bl-forma__numero" data-campo="valor"></span> <span class="bl-forma__unidad">${t.unidad}</span></span></div>
        <button type="button" class="bl-boton bl-forma__paso bl-forma__menos" data-paso="-1" aria-label="Menos ${t.nombre.toLowerCase()}">−</button>
        <input type="range" class="bl-forma__deslizador" aria-label="${t.nombre} (${t.unidad})" />
        <button type="button" class="bl-boton bl-forma__paso bl-forma__mas" data-paso="1" aria-label="Más ${t.nombre.toLowerCase()}">+</button>
      </div>`;
    }).join('');
    const chipsGrupo = [null, 1, 2, 3, 4, 5, 6, 7, 8, 9]
      .map((n) => `<button type="button" class="bl-boton bl-motor__chip bl-motor__chip--num" role="radio" aria-checked="false" data-grupo="${n ?? ''}" data-prueba="grupo-${n ?? 'ninguno'}" aria-label="${n === null ? 'Sin grupo' : `Grupo ${n}`}">${n ?? '—'}</button>`)
      .join('');
    const chipsModo = [['alternar', 'Alternar'], ['mantener', 'Mantener']]
      .map(([id, texto]) => `<button type="button" class="bl-boton bl-motor__chip" role="radio" aria-checked="false" data-modo="${id}" data-prueba="modo-${id}" title="${id === 'alternar' ? 'Cada pulsación lleva el mecanismo de reposo a activo y de vuelta.' : 'Va a activo mientras mantienes la tecla o el botón, y vuelve a reposo al soltar.'}">${texto}</button>`)
      .join('');
    const filasPosicion = (['reposo', 'activo'] as const)
      .map(
        (k) => `<div class="bl-forma__fila" data-prueba="posicion-${k}" data-posicion="${k}">
        <div class="bl-forma__linea"><span class="bl-forma__nombre">${k === 'reposo' ? 'Reposo' : 'Activo'}</span><span class="bl-forma__valor"><span class="bl-forma__numero" data-campo="valor"></span> <span class="bl-forma__unidad" data-campo="unidad"></span></span></div>
        <button type="button" class="bl-boton bl-forma__paso bl-forma__menos" data-pos-paso="-1" aria-label="Menos ${k}">−</button>
        <input type="range" class="bl-forma__deslizador" aria-label="${k === 'reposo' ? 'Reposo' : 'Activo'}" />
        <button type="button" class="bl-boton bl-forma__paso bl-forma__mas" data-pos-paso="1" aria-label="Más ${k}">+</button>
      </div>`,
      )
      .join('');
    const filasRueda = CAMPOS_RUEDA.map(
      (k) => `<div class="bl-forma__fila" data-prueba="rueda-${k}" data-rueda="${k}" title="${escapar(TEXTOS_RUEDA[k].queLaMueve)}">
        <div class="bl-forma__linea"><span class="bl-forma__nombre">${TEXTOS_RUEDA[k].nombre}</span><span class="bl-forma__valor"><span class="bl-forma__numero" data-campo="valor"></span> <span class="bl-forma__unidad">${TEXTOS_RUEDA[k].unidad}</span></span></div>
        <button type="button" class="bl-boton bl-forma__paso bl-forma__menos" data-rueda-paso="-1" aria-label="Menos ${TEXTOS_RUEDA[k].nombre.toLowerCase()}">−</button>
        <input type="range" class="bl-forma__deslizador" aria-label="${TEXTOS_RUEDA[k].nombre} (${TEXTOS_RUEDA[k].unidad})" />
        <button type="button" class="bl-boton bl-forma__paso bl-forma__mas" data-rueda-paso="1" aria-label="Más ${TEXTOS_RUEDA[k].nombre.toLowerCase()}">+</button>
      </div>`,
    ).join('');
    this.caja = document.createElement('aside');
    this.caja.className = 'bl-forma bl-motor';
    this.caja.dataset.prueba = 'panel-motor';
    this.caja.hidden = true;
    this.caja.setAttribute('aria-label', 'Motor y material');
    this.caja.innerHTML = `
      <header class="bl-hoja__cabeza">
        <h3 class="bl-forma__titulo bl-hoja__titulo" data-campo="titulo"></h3>
        <button type="button" class="bl-boton bl-hoja__cerrar" data-hoja="cerrar" data-prueba="hoja-cerrar" aria-label="Cerrar Ajustar" title="Cerrar (Esc): la selección queda">✕</button>
      </header>
      <p class="bl-motor__sub" data-campo="subtitulo" hidden></p>
      <form class="bl-actuador__nombre" data-prueba="nombre-pieza" hidden novalidate>
        <label class="bl-actuador__etiqueta">Nombre de la pieza <input type="text" class="bl-actuador__campo" data-prueba="nombre-campo" maxlength="24" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="done" /></label>
        <button type="submit" class="bl-boton bl-boton--primario" data-prueba="nombre-listo">Listo</button>
        <p class="bl-motor__nota bl-motor__nota--suave">Las reglas la citan por este nombre; si lo cambias, las reglas lo siguen.</p>
        <p class="bl-actuador__error" data-prueba="nombre-error" role="alert" hidden></p>
      </form>
      <div class="bl-actuador__aviso" data-prueba="aviso-actuador" role="alert" hidden><strong data-campo="aviso-titulo"></strong><small data-campo="aviso-detalle"></small></div>
      <p class="bl-forma__ayuda" data-campo="ayuda"></p>
      <section class="bl-motor__vista" data-seccion="vista" data-prueba="motor-vista" aria-live="polite">
        <div class="bl-motor__etiqueta" data-campo="etiqueta-vista"></div>
        <table class="bl-motor__tabla"><thead><tr><th></th><th>antes</th><th></th><th>después</th></tr></thead><tbody data-campo="filas-vista"></tbody></table>
        <p class="bl-forma__motivo" data-campo="motivo" data-prueba="motor-motivo"></p>
        <p class="bl-motor__nota" data-campo="notas" data-prueba="motor-notas"></p>
      </section>
      <section class="bl-forma__seccion" data-seccion="actuador" data-prueba="seccion-actuador">
        <button type="button" class="bl-boton bl-motor__plegar" data-prueba="plegar-mecanismo" aria-expanded="true">Ajustar mecanismo <span aria-hidden="true">▾</span></button>
        <div data-campo="cuerpo-actuador">
          <div class="bl-forma__linea"><span class="bl-forma__nombre">Tecla</span><span class="bl-forma__valor" data-campo="grupo-actual" data-prueba="grupo-actual" hidden></span>
            <button type="button" class="bl-boton bl-motor__tecla" data-prueba="tecla-mecanismo" aria-haspopup="true" aria-expanded="false" title="La tecla (1 a 9) que lo mueve; el mismo número en otra pieza la mueve a la vez"></button></div>
          <div class="bl-motor__chips bl-motor__teclas" role="radiogroup" aria-label="Grupo de acción (tecla 1 a 9)" data-campo="teclas" hidden>${chipsGrupo}</div>
          <p class="bl-motor__nota" data-campo="tambien-mueve" data-prueba="tambien-mueve"></p>
          <div class="bl-forma__linea"><span class="bl-forma__nombre">Modo</span></div>
          <div class="bl-motor__chips bl-motor__chips--modo" role="radiogroup" aria-label="Modo del grupo">${chipsModo}</div>
          <div data-campo="filas-posicion">${filasPosicion}</div>
          <small class="bl-forma__mueve-activo" data-campo="mueve-actuador" data-prueba="mecanismo-mueve"></small>
          <button type="button" class="bl-boton bl-boton--primario bl-motor__regla" data-prueba="regla-con-pieza" title="Abre Lógica con una regla nueva que ya mueve esta pieza">＋ Regla con esta pieza</button>
        </div>
      </section>
      <section class="bl-forma__seccion bl-rueda" data-seccion="rueda" data-prueba="seccion-rueda">
        <div class="bl-forma__linea"><span class="bl-forma__nombre" id="bl-goma-nombre">Goma</span></div>
        <div class="bl-motor__chips bl-motor__chips--modo" role="radiogroup" aria-labelledby="bl-goma-nombre">${GOMAS_RUEDA.map((g) => `<button type="button" class="bl-boton bl-motor__chip" role="radio" aria-checked="false" data-goma="${g.id}" data-prueba="goma-${g.id}" title="${escapar(g.queHace)}">${g.nombre}</button>`).join('')}</div>
        <small class="bl-forma__mueve-activo" data-campo="goma-hace" data-prueba="goma-hace"></small>
        <button type="button" class="bl-boton" data-prueba="goma-todas" hidden>Ponerla en todas las ruedas</button>
        ${filasRueda}
        <p class="bl-rueda__aviso bl-aviso-linea" data-campo="rueda-aviso" data-prueba="rueda-aviso" role="status" hidden></p>
        <small class="bl-forma__mueve-activo" data-campo="mueve-rueda" data-prueba="rueda-mueve"></small>
      </section>
      <section class="bl-forma__seccion" data-seccion="ajustes" data-prueba="seccion-ajustes" hidden>
        <div data-campo="filas-ajustes"></div>
        <p class="bl-motor__marcha" data-campo="ajustes-marcha" data-prueba="ajustes-marcha" role="status" hidden><b data-campo="marcha-texto"></b><small class="bl-forma__mueve-activo" data-campo="marcha-mueve"></small></p>
        <p class="bl-rueda__aviso bl-aviso-linea" data-campo="ajustes-aviso" data-prueba="ajustes-aviso" role="status" hidden></p>
        <p class="bl-motor__nota bl-motor__nota--suave" data-campo="ajustes-nota" data-prueba="ajustes-nota" hidden></p>
        <small class="bl-forma__mueve-activo" data-campo="mueve-ajustes" data-prueba="ajustes-mueve"></small>
      </section>
      <div class="bl-pd__pestanas" role="tablist" aria-label="Qué ajustar del motor" data-campo="pestanas-motor" hidden>
        <button type="button" class="bl-boton bl-pd__volver" data-prueba="volver-taller-motor" aria-label="Volver al taller">◀ Taller</button>
        <button type="button" class="bl-boton" role="tab" aria-selected="true" data-pestana-motor="cilindros" data-prueba="tab-cilindros">Cilindros</button>
        <button type="button" class="bl-boton" role="tab" aria-selected="false" data-pestana-motor="por-dentro" data-prueba="tab-por-dentro">Por dentro</button>
      </div>
      <section class="bl-forma__seccion bl-pd" data-seccion="por-dentro" data-prueba="por-dentro" hidden></section>
      <section class="bl-forma__seccion" data-seccion="motor">
        <div class="bl-forma__linea"><span class="bl-forma__nombre">Cilindros</span><span class="bl-forma__valor" data-campo="n-cilindros" data-prueba="n-cilindros"></span></div>
        <div class="bl-motor__cuenta">
          <button type="button" class="bl-boton bl-forma__paso" data-prueba="menos-cilindros" aria-label="Quitar un cilindro" title="Quitar el último cilindro">−</button>
          <div class="bl-motor__chips" role="radiogroup" aria-label="Cilindro que estás ajustando">${chipsCilindro}</div>
          <button type="button" class="bl-boton bl-forma__paso" data-prueba="mas-cilindros" aria-label="Sumar un cilindro" title="Sumar un cilindro: busca un hueco donde no choque">+</button>
        </div>
        <div data-campo="filas-cilindro">${filas}</div>
        <small class="bl-forma__mueve-activo" data-campo="mueve-activo" data-prueba="motor-mueve"></small>
      </section>
      <section class="bl-forma__seccion" data-seccion="material">
        <div class="bl-forma__linea"><span class="bl-forma__nombre">Material</span><span class="bl-forma__valor" data-campo="material-actual" data-prueba="material-actual"></span></div>
        <div class="bl-motor__chips bl-motor__chips--material" role="radiogroup" aria-label="Material">${chipsMaterial}</div>
        <p class="bl-motor__nota" data-campo="material-nota" data-prueba="material-nota"></p>
        <button type="button" class="bl-boton bl-boton--primario bl-motor__aplicar" data-prueba="aplicar-material" hidden></button>
      </section>
      <button type="button" class="bl-boton bl-hoja__mas" data-hoja="mas" data-prueba="hoja-mas" aria-expanded="false"></button>
      <div class="bl-hoja__avanzado" data-avanzado data-prueba="ajustar-avanzado">
        <section class="bl-forma__seccion" data-seccion="giro-mecanismo">
          <div data-campo="giro" data-prueba="giro-continuo" hidden>
            <div class="bl-forma__linea"><span class="bl-forma__nombre">Movimiento</span></div>
            <div class="bl-motor__chips" role="radiogroup" aria-label="Movimiento de la bisagra">
              <button type="button" class="bl-boton bl-motor__chip" role="radio" aria-checked="true" data-giro="no" data-prueba="giro-no" title="Va de reposo a activo y vuelve, entre sus topes.">Va y vuelve</button>
              <button type="button" class="bl-boton bl-motor__chip" role="radio" aria-checked="false" data-giro="si" data-prueba="giro-si" title="Gira sin tope mientras su tecla la enciende: para una manivela o un eje.">Gira sin tope</button>
            </div>
            <div class="bl-forma__linea" data-campo="giro-fila" title="Vueltas por minuto con la tecla encendida; el signo es el sentido. Más rpm = la manivela gira más rápido y el pistón va y viene más veces por segundo; no pasa de la velocidad de la pieza.">
              <span class="bl-forma__nombre">Velocidad de giro</span>
              <span class="bl-forma__valor"><span data-campo="giro-rpm" data-prueba="giro-rpm"></span> <span class="bl-forma__unidad">rpm</span></span>
            </div>
            <div class="bl-forma__botones" data-campo="giro-botones">
              <button type="button" class="bl-boton" data-giro-paso="-1" data-prueba="giro-menos" aria-label="Menos rpm">−</button>
              <button type="button" class="bl-boton" data-giro-paso="1" data-prueba="giro-mas" aria-label="Más rpm">+</button>
            </div>
          </div>
        </section>
        <div class="bl-forma__linea bl-motor__renombrar"><span class="bl-forma__nombre">Nombre</span>
          <button type="button" class="bl-boton bl-boton--renombrar" data-prueba="renombrar-pieza" aria-label="Ponerle nombre a la pieza" title="Ponerle nombre (también desde la placa de lo elegido)" hidden>✎ Nombre</button></div>
        <section class="bl-forma__seccion bl-motor__banco" data-seccion="banco" data-prueba="seccion-banco">
        <div class="bl-forma__linea"><span class="bl-forma__nombre">Banco de pruebas</span><span class="bl-forma__valor" data-campo="banco-estado" data-prueba="banco-estado"></span></div>
        <button type="button" class="bl-boton bl-motor__anclar" data-prueba="anclar-banco"></button>
        <p class="bl-motor__nota bl-motor__nota--suave" data-campo="banco-nota" data-prueba="banco-nota"></p>
      </section>
      </div>`;
    (raiz.querySelector('.bl-hojas') ?? raiz).appendChild(this.caja);
    // F9 (`PanelAjustar.md` v2): hoja de herramienta como Modelar y Conectar: cabecera con ✕, «Más (N)» con lo avanzado, mismo sitio.
    instalarHoja(this.caja, () => (this.estado?.abierto ? 'ajustar' : null));
    this.porDentro = new VistaPorDentro(el(this.caja, '[data-seccion="por-dentro"]'), {
      previsualizar: (b, v) => this.acciones.previsualizarMecanica?.(b, v),
      aplicar: (b, v) => this.acciones.aplicarMecanica?.(b, v),
    });
    for (const b of this.caja.querySelectorAll<HTMLElement>('[data-pestana-motor]')) b.addEventListener('click', () => this.acciones.elegirPestanaMotor?.(b.dataset.pestanaMotor as 'cilindros' | 'por-dentro'));
    el(this.caja, '[data-prueba="volver-taller-motor"]').addEventListener('click', () => this.acciones.elegirPestanaMotor?.('cilindros'));

    el(this.caja, '[data-campo="mueve-activo"]').textContent = TEXTOS_CAMPO.diametroMm.queLaMueve;
    for (const fila of this.caja.querySelectorAll<HTMLElement>('.bl-forma__fila[data-clave]')) {
      const campo = fila.dataset.clave as CampoCilindro;
      const decir = () => (el(this.caja, '[data-campo="mueve-activo"]').textContent = `${TEXTOS_CAMPO[campo].nombre}: ${TEXTOS_CAMPO[campo].queLaMueve}`);
      fila.addEventListener('pointerenter', decir);
      fila.addEventListener('focusin', decir);
      const r = el<HTMLInputElement>(fila, 'input');
      r.addEventListener('input', () => {
        this.arrastrando = campo;
        el(fila, '[data-campo="valor"]').textContent = formatear(Number(r.value), 0);
        this.acciones.previsualizarCampo(this.indice(), campo, Number(r.value));
      });
      r.addEventListener('change', () => {
        this.arrastrando = null;
        this.acciones.aplicarCampo(this.indice(), campo, Number(r.value));
      });
    }
    el(this.caja, '[data-campo="mueve-actuador"]').textContent = 'Reposo: donde queda el mecanismo al armarlo y al soltar. Activo: adonde va al pulsar su tecla. Tarda |activo − reposo| ÷ su velocidad máxima.';
    for (const fila of this.caja.querySelectorAll<HTMLElement>('[data-posicion]')) {
      const campo = fila.dataset.posicion as CampoPosicion;
      const r = el<HTMLInputElement>(fila, 'input');
      r.addEventListener('input', () => {
        this.arrastrandoPosicion = campo;
        this.mostrarValorPosicion(fila, Number(r.value));
        this.acciones.previsualizarPosicion(campo, Number(r.value));
      });
      r.addEventListener('change', () => {
        this.arrastrandoPosicion = null;
        this.acciones.aplicarPosicion(campo, Number(r.value));
      });
    }
    el(this.caja, '[data-campo="mueve-rueda"]').textContent = `${TEXTOS_RUEDA.radioM.nombre}: ${TEXTOS_RUEDA.radioM.queLaMueve}`;
    for (const fila of this.caja.querySelectorAll<HTMLElement>('[data-rueda]')) {
      const campo = fila.dataset.rueda as CampoRueda;
      const decir = () => (el(this.caja, '[data-campo="mueve-rueda"]').textContent = `${TEXTOS_RUEDA[campo].nombre}: ${TEXTOS_RUEDA[campo].queLaMueve}`);
      fila.addEventListener('pointerenter', decir);
      fila.addEventListener('focusin', decir);
      const r = el<HTMLInputElement>(fila, 'input');
      r.addEventListener('input', () => {
        this.arrastrandoRueda = campo;
        el(fila, '[data-campo="valor"]').textContent = formatear(Number(r.value), campo === 'llantaPct' ? 0 : 2);
        this.acciones.previsualizarRueda(campo, Number(r.value));
      });
      r.addEventListener('change', () => {
        this.arrastrandoRueda = null;
        this.acciones.aplicarRueda(campo, Number(r.value));
      });
    }
    this.caja.addEventListener('click', (e) => this.alClic(e));
    this.iniciarNombre();
    // Un material se mira antes de elegirlo: con el cursor encima o con el foco del teclado (con un dedo, el primer toque).
    for (const chip of this.caja.querySelectorAll<HTMLElement>('[data-material]')) {
      const m = chip.dataset.material as MaterialElegido;
      chip.addEventListener('pointerenter', (e) => (e as PointerEvent).pointerType === 'mouse' && this.acciones.verMaterial(m));
      chip.addEventListener('pointerleave', (e) => (e as PointerEvent).pointerType === 'mouse' && this.acciones.verMaterial(null));
      chip.addEventListener('focus', () => this.acciones.verMaterial(m));
      chip.addEventListener('blur', () => this.acciones.verMaterial(null));
    }
  }

  private indice(): number {
    return this.estado?.motor?.elegido ?? 0;
  }

  // ——— Nombre de la pieza (F5, `PanelActuador.md` v2: ✎, E6 a E8) ———

  /** true mientras el campo de nombre está abierto; se cierra al elegir otra pieza. */
  private renombrando = false;
  private uidRenombrando: string | null = null;

  private iniciarNombre(): void {
    const campo = el<HTMLInputElement>(this.caja, '[data-prueba="nombre-campo"]');
    const revisar = () => {
      const motivo = this.acciones.comprobarNombre?.(campo.value) ?? null;
      const error = el(this.caja, '[data-prueba="nombre-error"]');
      error.textContent = motivo ?? '';
      error.hidden = motivo === null;
      campo.classList.toggle('bl-actuador__campo--mal', motivo !== null);
      campo.setAttribute('aria-invalid', String(motivo !== null));
      el<HTMLButtonElement>(this.caja, '[data-prueba="nombre-listo"]').disabled = motivo !== null;
      return motivo === null;
    };
    const guardar = () => {
      if (!revisar()) return;
      this.acciones.fijarNombre?.(campo.value);
      this.cerrarNombre();
    };
    campo.addEventListener('input', revisar);
    // Enter y «Listo» envían el formulario (así no se leen teclas aquí: la entrada es de `src/entrada/`).
    el(this.caja, '[data-prueba="nombre-pieza"]').addEventListener('submit', (e) => {
      e.preventDefault();
      guardar();
    });
    el(this.caja, '[data-prueba="renombrar-pieza"]').addEventListener('click', () => {
      this.renombrando = !this.renombrando;
      this.uidRenombrando = this.estado?.pieza?.nombreDePieza?.uid ?? null;
      campo.value = this.estado?.pieza?.nombreDePieza?.propio ? this.estado.pieza.nombreDePieza.actual : '';
      this.pintarNombre();
      if (this.renombrando) {
        campo.focus();
        revisar();
        el<HTMLButtonElement>(this.caja, '[data-prueba="nombre-listo"]').disabled = campo.value === '';
        el(this.caja, '[data-prueba="nombre-error"]').hidden = true;
      }
    });
  }

  private cerrarNombre(): void {
    this.renombrando = false;
    this.uidRenombrando = null;
    this.pintarNombre();
  }

  private pintarNombre(): void {
    const n = this.estado?.pieza?.nombreDePieza;
    if (this.renombrando && this.uidRenombrando !== (n?.uid ?? null)) {
      this.renombrando = false;
      this.uidRenombrando = null;
    }
    el(this.caja, '[data-prueba="nombre-pieza"]').hidden = !(this.renombrando && n);
    el(this.caja, '[data-prueba="renombrar-pieza"]').hidden = !n;
    el(this.caja, '.bl-motor__renombrar').hidden = !n;
    el(this.caja, '[data-prueba="renombrar-pieza"]').setAttribute('aria-expanded', String(this.renombrando));
    // Mientras se escribe el nombre, las cifras se esconden (E7): queda el campo y lo que escribes.
    this.caja.classList.toggle('bl-motor--nombrando', this.renombrando && !!n);
  }

  /** Alto, en px, que el panel tapa desde el borde de abajo de la pantalla (0 si está cerrado). */
  espacioAbajoPx(): number {
    if (this.caja.hidden) return 0;
    return Math.max(0, window.innerHeight - this.caja.getBoundingClientRect().top);
  }

  private alClic(e: Event): void {
    const t = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!t || !this.estado) return;
    if (t.dataset.cilindro !== undefined) return this.acciones.elegirCilindro(Number(t.dataset.cilindro));
    if (t.dataset.prueba === 'tecla-mecanismo') return this.abrirTeclas(el(this.caja, '[data-campo="teclas"]').hidden === true);
    if (t.dataset.prueba === 'regla-con-pieza') return this.acciones.reglaConPieza?.();
    if (t.dataset.grupo !== undefined) {
      this.abrirTeclas(false);
      return this.acciones.fijarGrupo(t.dataset.grupo === '' ? null : Number(t.dataset.grupo));
    }
    if (t.dataset.modo) return this.acciones.fijarModo(t.dataset.modo as 'alternar' | 'mantener');
    if (t.dataset.giro && this.estado.actuador?.giro) return this.acciones.fijarGiro(t.dataset.giro === 'si' ? (this.estado.actuador.giro.rpm ?? this.estado.actuador.giro.rpmMax) : null);
    if (t.dataset.giroPaso && this.estado.actuador?.giro?.rpm != null) {
      // Al cruzar el 0 se salta al otro sentido (0 rpm no gira: se para soltando la tecla).
      const g = this.estado.actuador.giro;
      const rpm = g.rpm! + Number(t.dataset.giroPaso);
      return this.acciones.fijarGiro(rpm === 0 ? Number(t.dataset.giroPaso) : rpm);
    }
    if (t.dataset.posPaso && this.estado.actuador) {
      const campo = t.closest<HTMLElement>('[data-posicion]')!.dataset.posicion as CampoPosicion;
      const a = this.estado.actuador;
      return this.acciones.aplicarPosicion(campo, a[campo] + Number(t.dataset.posPaso) * a.paso);
    }
    if (t.dataset.ajustePaso && this.estado.ajustes) {
      const campo = t.closest<HTMLElement>('[data-ajuste]')!.dataset.ajuste as CampoAjustePieza;
      const f = this.estado.ajustes.filas.find((x) => x.campo === campo);
      if (f) return this.acciones.aplicarAjuste?.(campo, f.valor + Number(t.dataset.ajustePaso) * f.paso);
    }
    if (t.dataset.goma) return this.acciones.ponerGoma(t.dataset.goma as GomaRueda, false);
    if (t.dataset.prueba === 'goma-todas' && this.estado.rueda) return this.acciones.ponerGoma(this.estado.rueda.goma, true);
    if (t.dataset.ruedaPaso && this.estado.rueda) {
      const campo = t.closest<HTMLElement>('[data-rueda]')!.dataset.rueda as CampoRueda;
      const w = this.estado.rueda;
      const rango = campo === 'radioM' ? w.radio : campo === 'anchoM' ? w.ancho : w.llanta;
      return this.acciones.aplicarRueda(campo, w[campo] + Number(t.dataset.ruedaPaso) * rango.paso);
    }
    if (t.dataset.prueba === 'plegar-mecanismo') {
      this.mecanismoPlegado = !this.mecanismoPlegado;
      return this.pintarActuador(this.estado.actuador);
    }
    if (t.dataset.prueba === 'anclar-banco') return this.acciones.anclarAlBanco(!this.estado.banco?.anclada);
    if (t.dataset.material) {
      const tipo = (e as PointerEvent).pointerType;
      // Un clic con teclado no trae tipo de puntero: se aplica. Un dedo o un lápiz primero miran, y el segundo toque aplica.
      return this.acciones.elegirMaterial(t.dataset.material as MaterialElegido, tipo !== 'touch' && tipo !== 'pen');
    }
    switch (t.dataset.prueba) {
      case 'aplicar-material':
        return this.acciones.aplicarMaterial();
      case 'mas-cilindros':
        return this.acciones.fijarCilindros((this.estado.motor?.cilindros.length ?? 0) + 1);
      case 'menos-cilindros':
        return this.acciones.fijarCilindros((this.estado.motor?.cilindros.length ?? 0) - 1);
      default:
        break;
    }
    if (t.dataset.paso && this.estado.motor) {
      const fila = t.closest<HTMLElement>('.bl-forma__fila');
      if (!fila) return;
      const campo = fila.dataset.clave as CampoCilindro;
      const c = this.estado.motor.cilindros[this.indice()];
      if (!c) return;
      const r = rangoDeCampo(campo, c);
      this.acciones.aplicarCampo(this.indice(), campo, c[campo] + Number(t.dataset.paso) * r.paso);
    }
  }

  /** «Tecla: 1 ▾»: abre o cierra el menú de teclas (Ninguna, 1…9). */
  private abrirTeclas(si: boolean): void {
    el(this.caja, '[data-campo="teclas"]').hidden = !si;
    el(this.caja, '[data-prueba="tecla-mecanismo"]').setAttribute('aria-expanded', String(si));
    if (si) this.caja.querySelector<HTMLElement>('[data-grupo][aria-checked="true"]')?.focus({ preventScroll: true });
  }

  // ——— Pintar ———

  actualizar(e: EstadoPanelMotor): void {
    const otraPieza = this.estado?.pieza?.nombreDePieza?.uid !== e.pieza?.nombreDePieza?.uid || this.estado?.pieza?.nombre !== e.pieza?.nombre;
    this.estado = e;
    this.caja.hidden = !e.abierto;
    this.raiz.classList.toggle('bl-con-motor', e.abierto);
    if (!e.abierto || otraPieza) this.abrirTeclas(false);
    if (!e.abierto) return;
    const campo = (c: string) => el(this.caja, `[data-campo="${c}"]`);
    const seccion = (s: string, ver: boolean) => (el(this.caja, `[data-seccion="${s}"]`).hidden = !ver);
    const p = e.pieza;

    const np = p?.nombreDePieza;
    this.caja.classList.toggle('bl-actuador', p?.tipo === 'actuador');
    campo('titulo').textContent = np ? np.actual : !p ? 'Ajustar' : p.tipo === 'motor' ? `Motor · ${p.nombre}` : p.tipo === 'material' ? `Material · ${p.nombre}` : p.tipo === 'actuador' ? `Mecanismo · ${p.nombre}` : p.tipo === 'rueda' ? `Rueda · ${p.nombre}` : p.tipo === 'cilindro' ? `Cilindro · ${p.nombre}` : p.tipo === 'escape' ? `Escape · ${p.nombre}` : p.tipo === 'cinta' ? `Ajustar · Cinta` : `Ajustar · ${p.nombre}`;
    const sub = campo('subtitulo');
    sub.textContent = np ? `${np.sub}${np.propio ? '' : ' · nombre por defecto'}` : '';
    sub.hidden = !np;
    if (np) this.caja.dataset.nombreDefecto = np.propio ? 'no' : 'si';
    else delete this.caja.dataset.nombreDefecto;
    const aviso = e.aviso ?? null;
    const cajaAviso = el(this.caja, '[data-prueba="aviso-actuador"]');
    cajaAviso.hidden = aviso === null;
    cajaAviso.dataset.clase = aviso?.clase ?? '';
    campo('aviso-titulo').textContent = aviso ? `! ${aviso.titulo}` : '';
    campo('aviso-detalle').textContent = aviso?.detalle ?? '';
    this.caja.classList.toggle('bl-motor--sin-energia', aviso?.clase === 'sin-energia');
    this.pintarNombre();
    campo('ayuda').textContent = !p
      ? 'Toca un motor de cilindros, un cilindro, un escape, un mecanismo (bisagra con motor, pistón), una rueda o una pieza para ver y elegir su material.'
      : p.tipo === 'ninguno'
        ? (p.motivo ?? 'Esta pieza no tiene nada que ajustar.')
        : 'Mueve un deslizador: ves el cambio antes de soltar. Deshacer lo revierte.';

    seccion('vista', !!p && p.tipo !== 'ninguno' && e.filas.length > 0);
    campo('etiqueta-vista').textContent = e.etiquetaVista;
    campo('filas-vista').innerHTML = e.filas.map(htmlFilaCambio).join('');
    const motivo = e.motor && !e.motor.valida ? `✕ ${e.motor.motivo ?? 'no se puede aplicar'}` : '';
    campo('motivo').textContent = motivo;
    campo('motivo').hidden = motivo === '';
    const notas = e.motor?.notas ?? [];
    campo('notas').textContent = notas.join(' ');
    campo('notas').hidden = notas.length === 0;

    seccion('actuador', !!e.actuador);
    this.pintarActuador(e.actuador);
    seccion('rueda', !!e.rueda);
    if (e.rueda) this.pintarRueda(e.rueda);
    seccion('ajustes', !!e.ajustes);
    if (e.ajustes) this.pintarAjustes(e.ajustes);
    seccion('banco', !!e.banco);
    if (e.banco) this.pintarBanco(e.banco);
    seccion('giro-mecanismo', !!e.actuador?.giro);
    // F6: con «Por dentro» elegido se esconden los cilindros, el material y la vista previa de siempre (las cifras ▲▼ van en la pestaña).
    const conPestanas = !!e.motor && e.pestanaMotor !== undefined && !!this.acciones.elegirPestanaMotor;
    const dentro = conPestanas && e.pestanaMotor === 'por-dentro' && !!e.porDentro;
    el(this.caja, '[data-campo="pestanas-motor"]').hidden = !conPestanas;
    for (const b of this.caja.querySelectorAll<HTMLElement>('[data-pestana-motor]')) b.setAttribute('aria-selected', String((b.dataset.pestanaMotor === 'por-dentro') === dentro));
    this.caja.classList.toggle('bl-motor--por-dentro', dentro);
    seccion('por-dentro', dentro);
    if (dentro) this.porDentro.actualizar(e.porDentro!);
    if (dentro) seccion('vista', false);
    seccion('motor', !!e.motor && !dentro);
    if (e.motor) this.pintarMotor(e.motor);
    seccion('material', !!e.material && !dentro);
    if (e.material) this.pintarMaterial(e.material);
    aplicarMas(this.caja, 'ajustar');
  }

  private mostrarValorPosicion(fila: HTMLElement, valor: number): void {
    const a = this.estado?.actuador;
    if (a) el(fila, '[data-campo="valor"]').textContent = formatear(valor, a.decimales);
  }

  private pintarActuador(a: EstadoPanelMotor['actuador']): void {
    if (!a) return;
    const grupo = el(this.caja, '[data-campo="grupo-actual"]');
    grupo.textContent = a.grupo === null ? 'ninguno' : `tecla ${a.grupo}`;
    el(this.caja, '[data-prueba="tecla-mecanismo"]').textContent = `Tecla: ${a.grupo ?? '—'} ▾`;
    for (const chip of this.caja.querySelectorAll<HTMLElement>('[data-grupo]')) {
      const n = chip.dataset.grupo === '' ? null : Number(chip.dataset.grupo);
      chip.setAttribute('aria-checked', String(n === a.grupo));
      chip.classList.toggle('bl-herramienta--activa', n === a.grupo);
    }
    for (const chip of this.caja.querySelectorAll<HTMLElement>('[data-modo]')) {
      const activo = chip.dataset.modo === a.modo;
      chip.setAttribute('aria-checked', String(activo));
      chip.classList.toggle('bl-herramienta--activa', activo);
    }
    // BL-MEC: giro continuo de la bisagra con motor. Con él, reposo y activo no cuentan y se esconden.
    const giro = el(this.caja, '[data-campo="giro"]');
    giro.hidden = !a.giro;
    const girando = !!a.giro && a.giro.rpm !== null;
    for (const chip of this.caja.querySelectorAll<HTMLElement>('[data-giro]')) {
      const activo = (chip.dataset.giro === 'si') === girando;
      chip.setAttribute('aria-checked', String(activo));
      chip.classList.toggle('bl-herramienta--activa', activo);
    }
    el(this.caja, '[data-campo="giro-fila"]').hidden = !girando;
    el(this.caja, '[data-campo="giro-botones"]').hidden = !girando;
    if (girando) {
      el(this.caja, '[data-campo="giro-rpm"]').textContent = formatear(a.giro!.rpm!, 0);
      el<HTMLButtonElement>(this.caja, '[data-prueba="giro-menos"]').disabled = a.giro!.rpm! <= -a.giro!.rpmMax;
      el<HTMLButtonElement>(this.caja, '[data-prueba="giro-mas"]').disabled = a.giro!.rpm! >= a.giro!.rpmMax;
    }
    el(this.caja, '[data-campo="filas-posicion"]').hidden = girando;
    const tambien = el(this.caja, '[data-campo="tambien-mueve"]');
    tambien.textContent = a.tambienMueve.length ? `También mueve: ${a.tambienMueve.join(', ')}.` : '';
    tambien.hidden = a.tambienMueve.length === 0;
    for (const fila of this.caja.querySelectorAll<HTMLElement>('[data-posicion]')) {
      const campo = fila.dataset.posicion as CampoPosicion;
      const r = el<HTMLInputElement>(fila, 'input');
      el(fila, '[data-campo="unidad"]').textContent = a.unidad;
      if (this.arrastrandoPosicion !== campo) {
        r.min = String(a.recorrido[0]);
        r.max = String(a.recorrido[1]);
        r.step = String(a.paso);
        r.value = String(a[campo]);
        this.mostrarValorPosicion(fila, a[campo]);
      }
      const rango = a.recorrido;
      el<HTMLButtonElement>(fila, '.bl-forma__menos').disabled = a[campo] <= rango[0] + 1e-9;
      el<HTMLButtonElement>(fila, '.bl-forma__mas').disabled = a[campo] >= rango[1] - 1e-9;
    }
    // En el teléfono el cuerpo del mecanismo empieza plegado; el botón lo abre. Fuera del teléfono el botón no se ve y todo está abierto.
    const telefono = esTelefono();
    const plegar = el<HTMLButtonElement>(this.caja, '[data-prueba="plegar-mecanismo"]');
    plegar.hidden = !telefono;
    plegar.setAttribute('aria-expanded', String(!this.mecanismoPlegado));
    el(this.caja, '[data-campo="cuerpo-actuador"]').hidden = telefono && this.mecanismoPlegado;
  }

  /** F6: las filas del cilindro o del escape. Se arman de nuevo solo si cambian los campos (otra pieza); si no, se pinta encima (no corta un arrastre). */
  private pintarAjustes(a: NonNullable<EstadoPanelMotor['ajustes']>): void {
    const caja = el(this.caja, '[data-campo="filas-ajustes"]');
    const firma = a.filas.map((f) => f.campo).join(',');
    if (caja.dataset.firma !== firma) {
      caja.dataset.firma = firma;
      caja.innerHTML = a.filas
        .map(
          (f) => `<div class="bl-forma__fila" data-prueba="ajuste-${f.campo}" data-ajuste="${f.campo}" title="${escapar(f.queLaMueve)}">
        <div class="bl-forma__linea"><span class="bl-forma__nombre">${escapar(f.nombre)}</span><span class="bl-forma__valor"><span class="bl-forma__numero" data-campo="valor"></span> <span class="bl-forma__unidad">${escapar(f.unidad)}</span></span></div>
        <button type="button" class="bl-boton bl-forma__paso bl-forma__menos" data-ajuste-paso="-1" aria-label="Menos ${escapar(f.nombre.toLowerCase())}">−</button>
        <input type="range" class="bl-forma__deslizador" aria-label="${escapar(f.nombre)} (${escapar(f.unidad)})" />
        <button type="button" class="bl-boton bl-forma__paso bl-forma__mas" data-ajuste-paso="1" aria-label="Más ${escapar(f.nombre.toLowerCase())}">+</button>
      </div>`,
        )
        .join('');
      const mueve = el(this.caja, '[data-campo="mueve-ajustes"]');
      mueve.textContent = a.filas[0] ? `${a.filas[0].nombre}: ${a.filas[0].queLaMueve}` : '';
      for (const fila of caja.querySelectorAll<HTMLElement>('[data-ajuste]')) {
        const campo = fila.dataset.ajuste as CampoAjustePieza;
        const decir = () => {
          const f = this.estado?.ajustes?.filas.find((x) => x.campo === campo);
          if (f) mueve.textContent = `${f.nombre}: ${f.queLaMueve}`;
        };
        fila.addEventListener('pointerenter', decir);
        fila.addEventListener('focusin', decir);
        const r = el<HTMLInputElement>(fila, 'input');
        r.addEventListener('input', () => {
          this.arrastrandoAjuste = campo;
          const f = this.estado?.ajustes?.filas.find((x) => x.campo === campo);
          el(fila, '[data-campo="valor"]').textContent = formatear(Number(r.value), f?.decimales ?? 0);
          this.acciones.previsualizarAjuste?.(campo, Number(r.value));
        });
        r.addEventListener('change', () => {
          this.arrastrandoAjuste = null;
          this.acciones.aplicarAjuste?.(campo, Number(r.value));
        });
      }
    }
    for (const fila of caja.querySelectorAll<HTMLElement>('[data-ajuste]')) {
      const f = a.filas.find((x) => x.campo === fila.dataset.ajuste);
      if (!f) continue;
      const r = el<HTMLInputElement>(fila, 'input');
      if (this.arrastrandoAjuste !== f.campo) {
        r.min = String(f.min);
        r.max = String(f.max);
        r.step = String(f.paso);
        r.value = String(f.valor);
        el(fila, '[data-campo="valor"]').textContent = formatear(f.valor, f.decimales);
      }
      el<HTMLButtonElement>(fila, '.bl-forma__menos').disabled = f.valor <= f.min + 1e-9;
      el<HTMLButtonElement>(fila, '.bl-forma__mas').disabled = f.valor >= f.max - 1e-9;
    }
    const aviso = el(this.caja, '[data-campo="ajustes-aviso"]');
    aviso.textContent = a.aviso ?? '';
    aviso.hidden = !a.aviso;
    const marcha = el(this.caja, '[data-campo="ajustes-marcha"]');
    marcha.hidden = !a.marcha;
    marcha.dataset.marcha = a.marcha ? (a.marcha.texto === 'En hora' ? 'en-hora' : a.marcha.segundosPorMinuto > 0 ? 'atrasa' : 'adelanta') : '';
    el(marcha, '[data-campo="marcha-texto"]').textContent = a.marcha?.texto ?? '';
    el(marcha, '[data-campo="marcha-mueve"]').textContent = a.marcha ? `${a.marcha.queLaMueve}. ${a.marcha.pista}.` : '';
    const nota = el(this.caja, '[data-campo="ajustes-nota"]');
    nota.textContent = a.nota ?? '';
    nota.hidden = !a.nota;
  }

  private pintarRueda(w: NonNullable<EstadoPanelMotor['rueda']>): void {
    for (const b of this.caja.querySelectorAll<HTMLElement>('[data-goma]')) {
      b.setAttribute('aria-checked', String(b.dataset.goma === w.goma));
      b.classList.toggle('bl-herramienta--activa', b.dataset.goma === w.goma);
    }
    el(this.caja, '[data-campo="goma-hace"]').textContent = GOMAS_RUEDA.find((g) => g.id === w.goma)!.queHace;
    el(this.caja, '[data-prueba="goma-todas"]').hidden = w.otrasConOtraGoma === 0;
    let aviso = '';
    for (const fila of this.caja.querySelectorAll<HTMLElement>('[data-rueda]')) {
      const campo = fila.dataset.rueda as CampoRueda;
      const rango = campo === 'radioM' ? w.radio : campo === 'anchoM' ? w.ancho : w.llanta;
      const r = el<HTMLInputElement>(fila, 'input');
      if (this.arrastrandoRueda !== campo) {
        r.min = String(rango.min);
        r.max = String(rango.max);
        r.step = String(rango.paso);
        r.value = String(w[campo]);
        el(fila, '[data-campo="valor"]').textContent = formatear(w[campo], campo === 'llantaPct' ? 0 : 2);
      }
      const enMin = w[campo] <= rango.min + 1e-9;
      const enMax = w[campo] >= rango.max - 1e-9;
      el<HTMLButtonElement>(fila, '.bl-forma__menos').disabled = enMin;
      el<HTMLButtonElement>(fila, '.bl-forma__mas').disabled = enMax;
      if ((enMin || enMax) && !aviso) aviso = campo === 'llantaPct' ? `La llanta va de 0 a ${rango.max} % del radio.` : `${campo === 'radioM' ? 'El radio va' : 'El ancho va'} de ${formatear(rango.min, 2)} a ${formatear(rango.max, 2)} m.`;
    }
    const nota = el(this.caja, '[data-campo="rueda-aviso"]');
    nota.textContent = aviso;
    nota.hidden = aviso === '';
  }

  private pintarBanco(b: NonNullable<EstadoPanelMotor['banco']>): void {
    el(this.caja, '[data-campo="banco-estado"]').textContent = b.anclada ? 'anclada a la mesa' : 'sin anclar';
    const boton = el<HTMLButtonElement>(this.caja, '[data-prueba="anclar-banco"]');
    boton.textContent = b.anclada ? 'Quitar del banco' : 'Anclar al banco';
    boton.classList.toggle('bl-boton--primario', !b.anclada);
    boton.setAttribute('aria-pressed', String(b.anclada));
    el(this.caja, '[data-campo="banco-nota"]').textContent = b.anclada
      ? 'Esta pieza queda fija a la mesa en «?escenario=banco»; lo demás gira o se mueve a su alrededor.'
      : b.otra
        ? `Ahora está anclada «${b.otra}»; anclar esta la reemplaza. Solo se usa en «?escenario=banco».`
        : 'En «?escenario=banco» la creación queda fija a la mesa por la pieza que elijas.';
  }

  private pintarMotor(m: NonNullable<EstadoPanelMotor['motor']>): void {
    const n = m.cilindros.length;
    el(this.caja, '[data-campo="n-cilindros"]').textContent = `${n} de ${MAX_CILINDROS_PANEL}`;
    el<HTMLButtonElement>(this.caja, '[data-prueba="menos-cilindros"]').disabled = n <= 1;
    el<HTMLButtonElement>(this.caja, '[data-prueba="mas-cilindros"]').disabled = n >= MAX_CILINDROS_PANEL;
    for (const chip of this.caja.querySelectorAll<HTMLElement>('[data-cilindro]')) {
      const i = Number(chip.dataset.cilindro);
      chip.hidden = i >= n;
      chip.setAttribute('aria-checked', String(i === m.elegido));
      chip.classList.toggle('bl-herramienta--activa', i === m.elegido);
    }
    const c = m.cilindros[m.elegido];
    el(this.caja, '[data-campo="filas-cilindro"]').hidden = !c;
    if (!c) return;
    for (const k of CAMPOS_CILINDRO) {
      const fila = el(this.caja, `[data-clave="${k}"]`);
      const r = el<HTMLInputElement>(fila, 'input');
      if (this.arrastrando !== k) {
        const rango = rangoDeCampo(k, c);
        r.min = String(rango.min);
        r.max = String(rango.max);
        r.step = String(rango.paso);
        r.value = String(c[k]);
        el(fila, '[data-campo="valor"]').textContent = formatear(c[k], 0);
      }
    }
  }

  private pintarMaterial(m: NonNullable<EstadoPanelMotor['material']>): void {
    const mirado = m.pendiente ?? m.elegido;
    const nombreDe = (id: MaterialElegido) => (id === 'fabrica' ? `De fábrica (${m.deFabrica})` : (m.opciones.find((o) => o.id === id)?.nombre ?? id));
    el(this.caja, '[data-campo="material-actual"]').textContent = nombreDe(m.elegido);
    const grupo = el(this.caja, '.bl-motor__chips--material');
    grupo.hidden = !m.puedeElegir;
    for (const chip of this.caja.querySelectorAll<HTMLButtonElement>('[data-material]')) {
      const id = chip.dataset.material as MaterialElegido;
      const op = id === 'fabrica' ? null : m.opciones.find((o) => o.id === id);
      const permitido = id === 'fabrica' || !!op?.permitido;
      chip.disabled = !permitido;
      chip.setAttribute('aria-checked', String(id === mirado));
      chip.classList.toggle('bl-herramienta--activa', id === mirado);
      chip.classList.toggle('bl-motor__chip--pendiente', id === m.pendiente && id !== m.elegido);
      el(chip, '[data-campo="nombre"]').textContent = id === 'fabrica' ? 'De fábrica' : (op?.nombre ?? id);
      el(chip, '[data-campo="detalle"]').textContent = id === 'fabrica' ? m.deFabrica : op ? `${formatear(op.densidadKgM3, 0)} kg/m³` : '';
      chip.title = id === 'fabrica' ? `El material con el que viene la pieza (${m.deFabrica}) y la densidad de su forma.` : op ? (permitido ? `${textoChipMaterial(op)}. Más denso pesa más; más resistencia aguanta más par y carga.` : `${op.nombre}: esta pieza no lo admite.`) : '';
    }
    const nota = el(this.caja, '[data-campo="material-nota"]');
    nota.textContent = m.nota ?? '';
    nota.hidden = !m.nota;
    const aplicar = el<HTMLButtonElement>(this.caja, '[data-prueba="aplicar-material"]');
    const hayPendiente = m.pendiente !== null && m.pendiente !== m.elegido;
    aplicar.hidden = !hayPendiente;
    if (hayPendiente) aplicar.textContent = `Aplicar ${nombreDe(m.pendiente!).toLowerCase()}`;
  }
}
