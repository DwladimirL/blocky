// Nodo `interfaz-informacion` (F5, D-37, D-38): el editor de lógica en sus dos modos. «Botones»: una lista de reglas «cuando → entonces» armadas solo con botones,
// listas y barras (`EditorLogica.md`). «Texto»: el lenguaje propio, en `texto-logica.ts`. Los dos muestran la misma lógica. Lo que se guarda son los bloques canónicos: este panel es una vista y no cambia nada fuera de `ModeloVehiculo`.
// Todo se maneja con teclado, ratón y toque (zonas de `--touch-min` o más); cada cifra lleva su unidad.
import type { Uid } from '../../contratos/comunes';
import type { LogicaVehiculo, ProblemaLogica } from '../../contratos/logica';
import { MAX_MODOS } from '../../contratos/logica';
import { NEUTRO, nombreMarcha, REVERSA } from '../../contratos/transmision';
import { nombresDePiezas } from '../../contratos/nombres';
import type { GrafoVehiculo } from '../../contratos/vehiculo';
import type { ContextoCambios, TipoEntonces, TipoTermino } from '../../editor/logica/cambios';
import {
  barraDeObjetivo,
  barraDeTermino,
  cambiarTermino,
  cambiarTipoEntonces,
  cambiarTipoTermino,
  cambiarUnion,
  contextoCambios,
  elegirMarcha,
  elegirModoDeSalida,
  elegirOrden,
  elegirPiezaEntonces,
  fijarDespuesDe,
  fijarIntensidadPorciento,
  fijarObjetivo,
  fijarRampa,
  quitarTermino,
  sumarTermino,
  tipoDeTermino,
} from '../../editor/logica/cambios';
import { opcionesDeConstruir } from '../../editor/logica/contexto';
import { PLANTILLAS, reglasDePlantilla } from '../../editor/logica/ejemplos';
import type { ContextoFrase, Ficha } from '../../editor/logica/frases';
import { campoDeProblema, fichasAvanzada, fichasRegla, leerEnFrase, problemasDeRegla, textoOperador, textoValor } from '../../editor/logica/frases';
import type { ItemRegla, RangoBarra, ReglaSencilla, TerminoRegla } from '../../editor/logica/regla';
import { duplicarRegla, listarReglas, MAX_DESPUES_S, NOMBRE_SENSOR, quitarRegla, RAMPAS_S, reemplazarRegla, reglaNueva, SENSORES_NUMERICOS, RANGO_SENSOR } from '../../editor/logica/regla';
import type { BuscarDef } from '../../vehiculo/geometria';
import type { ModeloVehiculo } from '../../vehiculo/modelo';
import { unidadLogicaDeActuador } from '../../contratos/logica';
import { escapar } from '../cifras';
import { ModoTexto } from './texto-logica';
import { PanelPlantillas } from './plantillas-logica';
import { problemasDeLogica, SIN_CAJA } from '../../logica/lenguaje/marcha';
import type { IdPlantilla } from '../../logica/plantillas';
import { plantillaLogica, sumarALogica, textoDePlantilla } from '../../logica/plantillas';
import './logica.css';

// Los eventos viven en `eventos.ts` (F14, D-127: el arranque los usa sin cargar este trozo); se reexportan para quien ya los importaba de aquí.
import { EVENTO_LOGICA_ALTERNAR, EVENTO_LOGICA_ESTADO, type DetalleLogicaEstado } from './eventos';
export { EVENTO_LOGICA_ALTERNAR, EVENTO_LOGICA_ESTADO, type DetalleLogicaEstado };

export interface GanchosEditorLogica {
  /** Pide el próximo toque sobre una pieza de la escena (`null` cancela). Recibe el `uid` tocado, o `null` si tocó el vacío. */
  pedirPieza(cb: ((uid: Uid | null) => void) | null): void;
  /** Se llama justo antes de abrir: el taller cierra la herramienta que tuviera (una sola hoja a la vez). */
  alAbrir(): void;
  /** Dónde está una pieza en la pantalla (para su etiqueta), o null si no se ve. */
  aPantalla(uid: Uid): { x: number; y: number } | null;
}

const TIPOS_TERMINO: [TipoTermino, string][] = [['tecla', 'Tecla'], ['modo', 'Modo'], ['sensor', 'Sensor'], ['pieza', 'Pieza']];
const OPERADORES = ['<', '>', '<=', '>=', '='] as const;
const MODOS_TECLA: [string, string][] = [['pulsada', 'Pulsada'], ['mantenida', 'Mantenida'], ['alternada', 'Alternada']];
const TIPOS_ENTONCES: [TipoEntonces, string][] = [['mover', 'Mover pieza'], ['potencia', 'Potencia'], ['marcha', 'Marcha'], ['modo', 'Modo']];

/** Las marchas de una caja en chips: R, N, 1… Si la regla pide una que esta caja no tiene, también sale. */
const chipsMarcha = (nombre: string, a: string, cuantas: number, actual: number | null): string =>
  chips(nombre, a, Array.from({ length: Math.max(cuantas, actual ?? 0) + 2 }, (_, i) => ({ v: String(i + REVERSA), t: nombreMarcha(i + REVERSA) })), actual === null ? null : String(actual));
/** Las que se ofrecen cuando el vehículo aún no tiene caja. */
const MARCHAS_SIN_CAJA = 6;
const avisoSinCaja = `<p class="bl-motor__nota"><strong>Marcha: —</strong> ${SIN_CAJA}</p>`;

const segmento = (nombre: string, a: string, opciones: [string, string][], actual: string, extra = ''): string =>
  `<div class="bl-segmento" role="radiogroup" aria-label="${escapar(nombre)}">${opciones
    .map(([v, t]) => `<button type="button" class="bl-segmento__op" role="radio" aria-checked="${v === actual}" data-a="${a}" data-v="${escapar(v)}"${extra}>${escapar(t)}</button>`)
    .join('')}</div>`;

const chips = (nombre: string, a: string, opciones: { v: string; t: string; sub?: string; marcada?: boolean }[], actual: string | null, extra = ''): string =>
  `<div class="bl-chips" role="radiogroup" aria-label="${escapar(nombre)}">${opciones
    .map((o) => `<button type="button" class="bl-chip" role="radio" aria-checked="${o.v === actual}" data-a="${a}" data-v="${escapar(o.v)}"${extra}>${escapar(o.t)}${o.sub ? `<small>${escapar(o.sub)}</small>` : ''}</button>`)
    .join('')}</div>`;

/** Una barra con − y + y la cifra con su unidad (`EditorLogica.md` § Modo Botones). `campo` dice qué cambia: `t0.valor`, `t1.apaga`, `despues`, `objetivo`, `intensidad`. */
function barra(campo: string, nombre: string, valor: number, r: RangoBarra, nota = '', etiquetaValor?: string): string {
  const texto = etiquetaValor ?? textoValor(valor, r.unidad, r.decimales);
  return `<div class="bl-barra-valor" data-campo="${campo}">
    <div class="bl-barra-valor__linea"><span class="bl-barra-valor__nombre">${escapar(nombre)}</span><output class="bl-barra-valor__cifra" data-campo="cifra">${escapar(texto)}</output></div>
    <button type="button" class="bl-boton bl-forma__paso" data-a="paso" data-c="${campo}" data-v="-1" aria-label="Menos: ${escapar(nombre)}"${valor <= r.min + 1e-9 ? ' disabled' : ''}>−</button>
    <input type="range" class="bl-forma__deslizador" data-a="rango" data-c="${campo}" min="${r.min}" max="${r.max}" step="${r.paso}" value="${valor}" aria-label="${escapar(nombre)} (${r.unidad || 'sin unidad'})" aria-valuetext="${escapar(texto)}" />
    <button type="button" class="bl-boton bl-forma__paso" data-a="paso" data-c="${campo}" data-v="1" aria-label="Más: ${escapar(nombre)}"${valor >= r.max - 1e-9 ? ' disabled' : ''}>+</button>
    ${nota ? `<small class="bl-barra-valor__nota">${escapar(nota)}</small>` : ''}
  </div>`;
}

/** Una ficha en HTML; las del campo que falla llevan el borde discontinuo. */
function htmlFicha(f: Ficha, falla: boolean): string {
  const mal = falla && f.clase !== 'texto';
  return `<span class="bl-ficha bl-ficha--${f.clase}${mal ? ' bl-ficha--falta' : ''}">${escapar(f.texto)}</span>`;
}

export class EditorLogica {
  private readonly caja: HTMLElement;
  private readonly etiquetas: HTMLElement;
  private abierto = false;
  /** El `id` de la salida de la regla abierta (una a la vez). */
  private reglaAbierta: string | null = null;
  /** Elegir la pieza de la salida tocándola en la escena (`EditorLogica.md` § Elegir una pieza). */
  private eligiendo: { id: string } | null = null;
  private avisoElegir = '';
  /** El modo que se está editando (`nombre` null = uno nuevo), o null con el menú cerrado. */
  private modoSel: { nombre: string | null; error: string } | null = null;
  private verEjemplos = false;
  /** «Plantillas» (BL-MJ-17): crucero, ABS y aleta automática, listas para usar. */
  private verPlantillas = false;
  private readonly plantillas = new PanelPlantillas();
  private raf = 0;
  /** Cómo se edita: con botones o escribiendo (`EditorLogica.md` § Modo Texto). */
  private modoEdicion: 'botones' | 'texto' = 'botones';
  private readonly texto: ModoTexto;

  constructor(
    private readonly raiz: HTMLElement,
    private readonly modelo: ModeloVehiculo,
    private readonly def: BuscarDef,
    private readonly ganchos: GanchosEditorLogica,
  ) {
    this.caja = document.createElement('section');
    this.caja.className = 'bl-logica';
    this.caja.dataset.prueba = 'editor-logica';
    this.caja.dataset.modo = 'botones';
    this.caja.hidden = true;
    this.caja.setAttribute('aria-label', 'Editor de lógica');
    this.etiquetas = document.createElement('div');
    this.etiquetas.className = 'bl-etiquetas';
    this.etiquetas.hidden = true;
    this.etiquetas.setAttribute('aria-hidden', 'true');
    raiz.append(this.caja, this.etiquetas);
    this.texto = new ModoTexto(modelo, def, { aBotones: () => this.ponerModoEdicion('botones'), probar: () => this.probar() }, this.caja);

    this.caja.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-a]');
      // Los botones del modo Texto los atiende `ModoTexto`.
      if (b && !(b instanceof HTMLInputElement) && !this.texto.elemento.contains(b)) this.alAccion(b);
    });
    // Mientras se arrastra una barra solo cambia la cifra; al soltar (`change`) se guarda.
    this.caja.addEventListener('input', (e) => {
      const t = e.target as HTMLInputElement;
      if (t.dataset.a === 'rango') this.verValor(t);
      if (t.dataset.a === 'pl-rango') this.verValorPlantilla(t);
      if (t.dataset.a === 'nombre-modo' && this.modoSel) this.modoSel.error = '';
    });
    this.caja.addEventListener('change', (e) => {
      const t = e.target as HTMLInputElement;
      if (t.dataset.a === 'rango') this.fijarCampo(t.dataset.c!, Number(t.value));
      if (t.dataset.a === 'pl-rango') {
        this.plantillas.fijar(t.dataset.c!, Number(t.value));
        this.renderizar();
      }
    });
    // El nombre de un modo se guarda con Enter o con «Agregar»/«Renombrar»: es un formulario (las teclas son de `src/entrada/`, que ya ignora los campos de texto).
    this.caja.addEventListener('submit', (e) => {
      e.preventDefault();
      if ((e.target as HTMLElement).dataset.a === 'modo-form') this.guardarModo();
    });
    document.addEventListener(EVENTO_LOGICA_ALTERNAR, () => (this.abierto ? this.cerrar() : this.abrir()));
    modelo.alCambiar(() => this.alCambiarModelo());
  }

  get estaAbierto(): boolean {
    return this.abierto;
  }

  // ——— Abrir y cerrar ———

  abrir(): void {
    if (this.abierto) return;
    this.ganchos.alAbrir();
    this.abierto = true;
    this.caja.hidden = false;
    this.raiz.dataset.logica = 'abierta';
    this.renderizar();
    this.avisarEstado();
    this.iniciarEtiquetas();
  }

  cerrar(): void {
    if (!this.abierto) return;
    this.cancelarElegir();
    this.texto.salir();
    this.abierto = false;
    this.caja.hidden = true;
    this.etiquetas.hidden = true;
    delete this.raiz.dataset.logica;
    cancelAnimationFrame(this.raf);
    this.avisarEstado();
  }

  private avisarEstado(): void {
    document.dispatchEvent(new CustomEvent<DetalleLogicaEstado>(EVENTO_LOGICA_ESTADO, { detail: { abierto: this.abierto, conProblemas: this.hayProblemas() } }));
  }

  private hayProblemas(): boolean {
    const l = this.modelo.logica;
    return !!l && problemasDeLogica(l, this.modelo.vista as GrafoVehiculo, this.def).length > 0;
  }

  private alCambiarModelo(): void {
    const l = this.modelo.vista.logica;
    if (this.reglaAbierta && !l?.bloques.some((b) => b.id === this.reglaAbierta)) this.reglaAbierta = null;
    if (this.eligiendo && !l?.bloques.some((b) => b.id === this.eligiendo!.id)) this.cancelarElegir();
    if (this.abierto) this.renderizar();
    this.avisarEstado();
  }

  // ——— Contexto ———

  private grafo(): GrafoVehiculo {
    return this.modelo.vista as GrafoVehiculo;
  }

  private contextoFrase(): ContextoFrase {
    const g = this.grafo();
    const nombres = nombresDePiezas(g, this.def);
    return {
      nombre: (uid) => nombres.get(uid),
      unidad: (uid) => {
        const a = this.def(g.piezas.find((p) => p.uid === uid)?.tipo ?? '')?.actuador;
        return a ? unidadLogicaDeActuador(a.tipo) : '';
      },
    };
  }

  private contextoCambios(): ContextoCambios {
    return contextoCambios(this.grafo(), this.def, this.modelo.vista.logica?.modos ?? []);
  }

  // ——— Acciones ———

  private alAccion(b: HTMLElement): void {
    const a = b.dataset.a!;
    const v = b.dataset.v ?? '';
    const id = b.dataset.id ?? this.reglaAbierta ?? '';
    const t = Number(b.closest<HTMLElement>('[data-t]')?.dataset.t ?? -1);
    switch (a) {
      case 'cerrar':
        return this.cerrar();
      case 'deshacer':
        return this.modelo.deshacer();
      case 'rehacer':
        return this.modelo.rehacer();
      case 'probar':
        return this.probar();
      case 'modo-edicion':
        if (v === this.modoEdicion) return;
        if (v === 'botones') return this.texto.pedirBotones();
        return this.ponerModoEdicion('texto');
      case 'abrir':
        this.reglaAbierta = this.reglaAbierta === id ? null : id;
        this.verEjemplos = false;
        this.verPlantillas = false;
        return this.renderizar();
      case 'listo':
        this.reglaAbierta = null;
        return this.renderizar();
      case 'regla-nueva':
        return this.reglaNueva();
      case 'ejemplos':
        this.verEjemplos = !this.verEjemplos;
        this.verPlantillas = false;
        this.modoSel = null;
        return this.renderizar();
      case 'plantillas':
        this.verPlantillas = !this.verPlantillas;
        this.verEjemplos = false;
        this.plantillas.elegida = null;
        this.modoSel = null;
        return this.renderizar();
      case 'pl-elegir':
        this.plantillas.elegida = v as IdPlantilla;
        return this.renderizar('pl-lista');
      case 'pl-lista':
        this.plantillas.elegida = null;
        return this.renderizar();
      case 'pl-paso':
        this.plantillas.pasar(b.dataset.c!, Number(v));
        return this.renderizar();
      case 'pl-usar':
        return this.usarPlantilla(v === 'texto');
      case 'ejemplo':
        return this.agregarEjemplo(v as 'tecla');
      case 'subir':
        return this.moverRegla(id, -1);
      case 'bajar':
        return this.moverRegla(id, 1);
      case 'duplicar':
        return this.duplicar(id);
      case 'borrar':
        return this.borrar(id);
      case 'ir-piezas':
        return this.cerrar();
      // Modos
      case 'modo-menu':
        this.modoSel = { nombre: v, error: '' };
        return this.renderizar('nombre-modo');
      case 'modo-nuevo':
        this.modoSel = { nombre: null, error: '' };
        return this.renderizar('nombre-modo');
      case 'modo-guardar':
        return this.guardarModo();
      case 'modo-primero':
        return this.modoPrimero();
      case 'modo-borrar':
        return this.borrarModo();
      case 'modo-cerrar':
        this.modoSel = null;
        return this.renderizar();
      case 'cancelar-elegir':
        this.cancelarElegir();
        return this.renderizar();
      case 'tocar-pieza':
        return this.empezarElegir();
      // Cambios de la regla abierta
      case 'tipo-term':
        return this.cambiar((r, c) => cambiarTipoTermino(r, t, v as TipoTermino, c));
      case 'quitar-term':
        return this.cambiar((r) => quitarTermino(r, t));
      case 'no-term':
        return this.cambiar((r, c) => cambiarTermino(r, t, 'negado', !r.cuando.terminos[t]!.negado, c));
      case 'union':
        return this.cambiar((r) => cambiarUnion(r));
      case 'mas':
        return this.cambiar((r, c) => sumarTermino(r, v as 'y' | 'o', c));
      case 'despues-encender':
        return this.cambiar((r) => fijarDespuesDe(r, 1));
      case 'despues-quitar':
        return this.cambiar((r) => fijarDespuesDe(r, 0));
      case 'grupo':
      case 'modoTecla':
      case 'modo-term':
      case 'sensor':
      case 'op':
      case 'forma': {
        const campo = a === 'modo-term' ? 'modo' : a;
        return this.cambiar((r, c) => cambiarTermino(r, t, campo, a === 'grupo' ? Number(v) : v, c));
      }
      case 'pieza-term':
        return this.cambiar((r, c) => cambiarTermino(r, t, 'pieza', v, c));
      case 'tipo-ent':
        return this.cambiar((r, c) => cambiarTipoEntonces(r, v as TipoEntonces, c));
      case 'pieza-ent':
        return this.cambiar((r, c) => elegirPiezaEntonces(r, v, c));
      case 'marcha-term':
        return this.cambiar((r, c) => cambiarTermino(r, t, 'valor', Number(v), c));
      case 'marcha-ent':
        return this.cambiar((r) => elegirMarcha(r, v === 'subir' || v === 'bajar' ? v : Number(v)));
      case 'orden':
        return this.cambiar((r) => elegirOrden(r, v as 'acelerar'));
      case 'rampa':
        return this.cambiar((r) => fijarRampa(r, Number(v)));
      case 'modo-ent':
        return this.cambiar((r) => elegirModoDeSalida(r, v === '' ? null : v));
      case 'paso': {
        const campo = b.dataset.c!;
        const input = b.closest<HTMLElement>('.bl-barra-valor')!.querySelector<HTMLInputElement>('input')!;
        const paso = Number(input.step);
        const nuevo = Math.min(Number(input.max), Math.max(Number(input.min), Math.round((Number(input.value) + Number(v) * paso) / paso) * paso));
        return this.fijarCampo(campo, Math.round(nuevo * 10000) / 10000);
      }
      default:
        return;
    }
  }

  private probar(): void {
    this.cerrar();
    this.raiz.querySelector<HTMLElement>('[data-accion="probar"]')?.click();
  }

  /** Pasa a Botones o a Texto. Al entrar a Texto, el área muestra la lógica que corre como texto (`bloquesATexto`). */
  private ponerModoEdicion(m: 'botones' | 'texto'): void {
    if (m === this.modoEdicion) return;
    this.modoEdicion = m;
    this.caja.dataset.modo = m;
    if (m === 'texto') {
      this.cancelarElegir();
      this.reglaAbierta = null;
      this.modoSel = null;
      this.verEjemplos = false;
      this.verPlantillas = false;
      this.texto.entrar();
    } else {
      this.texto.salir();
    }
    this.renderizar(m === 'texto' ? undefined : 'modo-edicion');
    if (m === 'texto') this.caja.querySelector<HTMLElement>('[data-a="modo-edicion"][data-v="texto"]')?.focus({ preventScroll: true });
  }

  /**
   * Se cargó otro plano: lo que se estaba editando era del vehículo anterior. El borrador de Texto se descarta sin aplicar
   * y el editor vuelve a Botones, con ninguna regla abierta (defecto 1 de la revisión en vivo de F5).
   */
  alCargarPlano(): void {
    this.cancelarElegir();
    this.reglaAbierta = null;
    this.modoSel = null;
    this.verEjemplos = false;
    this.verPlantillas = false;
    this.texto.descartar();
    if (this.modoEdicion === 'texto') {
      this.texto.salir();
      this.modoEdicion = 'botones';
      this.caja.dataset.modo = 'botones';
    }
    if (this.abierto) this.renderizar();
  }

  /** Qué modo de edición está a la vista. */
  get modoDeEdicion(): 'botones' | 'texto' {
    return this.modoEdicion;
  }

  /** La regla abierta cambiada por `f`; se guarda como un solo paso de deshacer. */
  private cambiar(f: (r: ReglaSencilla, c: ContextoCambios) => ReglaSencilla): void {
    const id = this.reglaAbierta;
    const l = this.modelo.logica;
    if (!id || !l) return;
    const actual = listarReglas(l).find((i) => i.id === id)?.sencilla;
    if (!actual) return;
    const nueva = f(actual, this.contextoCambios());
    this.guardarRegla(id, nueva);
  }

  private guardarRegla(id: string, regla: ReglaSencilla): void {
    const { logica } = reemplazarRegla(this.modelo.logica, id, regla, opcionesDeConstruir(this.grafo(), this.def));
    this.modelo.fijarLogica(logica);
    this.renderizar();
  }

  /** Un campo de barra: `t0.valor`, `t0.apaga`, `despues`, `objetivo` o `intensidad`. */
  private fijarCampo(campo: string, valor: number): void {
    this.cambiar((r, c) => {
      const m = /^t(\d+)\.(valor|apaga)$/.exec(campo);
      if (m) return cambiarTermino(r, Number(m[1]), m[2]!, valor, c);
      if (campo === 'despues') return fijarDespuesDe(r, valor);
      if (campo === 'objetivo') return fijarObjetivo(r, valor, c);
      if (campo === 'intensidad') return fijarIntensidadPorciento(r, valor);
      return r;
    });
  }

  /** La cifra de la barra mientras se arrastra, sin guardar. */
  private verValor(t: HTMLInputElement): void {
    const barraEl = t.closest<HTMLElement>('.bl-barra-valor');
    const campo = t.dataset.c ?? '';
    const cifra = barraEl?.querySelector<HTMLElement>('[data-campo="cifra"]');
    if (!cifra) return;
    const unidad = campo === 'despues' ? 's' : campo === 'intensidad' ? '%' : (t.getAttribute('aria-label')?.match(/\(([^)]+)\)$/)?.[1] ?? '');
    const u = unidad === 'sin unidad' ? '' : unidad;
    const d = Number(t.step) < 1 ? (Number(t.step) < 0.1 ? 2 : 1) : 0;
    const texto = campo === 'despues' && Number(t.value) === 0 ? 'sin espera' : textoValor(Number(t.value), u as '°', d);
    cifra.textContent = texto;
    t.setAttribute('aria-valuetext', texto);
  }

  // ——— Reglas ———

  private reglaNueva(): void {
    const { logica, id } = reemplazarRegla(this.modelo.logica, null, reglaNueva(), opcionesDeConstruir(this.grafo(), this.def));
    this.reglaAbierta = id;
    this.verEjemplos = false;
    this.verPlantillas = false;
    this.modelo.fijarLogica(logica);
    this.renderizar();
  }

  /**
   * «＋ Regla con esta pieza» de Ajustar (`PanelAjustar.md` v2, E9): abre el editor con una regla nueva cuyo «entonces» ya apunta a `uid`. Un solo paso
   * de deshacer. Devuelve false (sin abrir) si la pieza no recibe órdenes.
   */
  reglaConPieza(uid: Uid): boolean {
    const c = this.contextoCambios();
    if (!c.piezas.some((x) => x.uid === uid)) return false;
    this.abrir();
    const regla = elegirPiezaEntonces(reglaNueva(), uid, c);
    const { logica, id } = reemplazarRegla(this.modelo.logica, null, regla, opcionesDeConstruir(this.grafo(), this.def));
    this.reglaAbierta = id;
    this.verEjemplos = false;
    this.verPlantillas = false;
    this.modoSel = null;
    this.modelo.fijarLogica(logica);
    this.renderizar();
    // La regla nueva arriba del cuerpo: la tecla, el objetivo y «Listo» (pie fijo) quedan a la vista sin desplazar en 1280 × 800 y en el iPad.
    const cuerpo = this.caja.querySelector<HTMLElement>('.bl-logica__cuerpo');
    // Se desplaza hasta «CUANDO» (la fila de resumen y la cabecera «Regla N» quedan arriba, fuera de la vista): así entra también el objetivo.
    const abierta = this.caja.querySelector<HTMLElement>('.bl-regla--abierta [data-bloque="cuando"]') ?? this.caja.querySelector<HTMLElement>('.bl-regla--abierta');
    if (cuerpo && abierta) cuerpo.scrollTop += abierta.getBoundingClientRect().top - cuerpo.getBoundingClientRect().top;
    this.caja.querySelector<HTMLElement>('[data-a="grupo"][aria-checked="true"], [data-a="grupo"]')?.focus({ preventScroll: true });
    return true;
  }

  private agregarEjemplo(id: 'tecla' | 'cifra' | 'secuencia' | 'modo'): void {
    const c = this.contextoCambios();
    const { reglas, modos } = reglasDePlantilla(id, c);
    const o = opcionesDeConstruir(this.grafo(), this.def);
    let l: LogicaVehiculo | null = this.modelo.logica;
    let ultimo = '';
    for (const r of reglas) {
      const x = reemplazarRegla(l, null, r, o);
      l = x.logica;
      ultimo = x.id;
    }
    if (l && modos.length) l.modos = [...modos];
    this.verEjemplos = false;
    this.verPlantillas = false;
    this.reglaAbierta = ultimo;
    this.modelo.fijarLogica(l);
    this.renderizar();
  }

  /**
   * Suma la plantilla abierta, con los valores elegidos, al final de la lógica del vehículo (un solo paso de deshacer). Sus reglas quedan debajo de las que ya había:
   * si piden lo mismo a la misma pieza, mandan ellas. Con `verTexto`, pasa al modo Texto para verlas escritas.
   */
  private usarPlantilla(verTexto: boolean): void {
    const id = this.plantillas.elegida;
    if (!id) return;
    const t = textoDePlantilla(plantillaLogica(id), this.grafo(), this.def, this.plantillas.valoresDe(id));
    if (!t.ok) return this.renderizar();
    this.verPlantillas = false;
    this.plantillas.elegida = null;
    this.reglaAbierta = null;
    this.modelo.fijarLogica(sumarALogica(this.modelo.logica, t.logica));
    if (verTexto) return this.ponerModoEdicion('texto');
    this.renderizar();
  }

  /** La cifra de una barra de plantilla mientras se arrastra, sin guardar. */
  private verValorPlantilla(t: HTMLInputElement): void {
    const cifra = t.closest<HTMLElement>('.bl-barra-valor')?.querySelector<HTMLElement>('[data-campo="cifra"]');
    if (!cifra) return;
    const texto = this.plantillas.cifraDe(t.dataset.c ?? '', Number(t.value));
    cifra.textContent = texto;
    t.setAttribute('aria-valuetext', texto);
  }

  private moverRegla(id: string, d: number): void {
    const salidas = (this.modelo.logica?.bloques ?? []).filter((b) => ['mover-actuador', 'mandar-pieza', 'cambiar-modo'].includes(b.tipo));
    const i = salidas.findIndex((b) => b.id === id);
    if (i >= 0) this.modelo.reordenarSalida(id, i + d);
  }

  private duplicar(id: string): void {
    const l = this.modelo.logica;
    const r = l && duplicarRegla(l, id, opcionesDeConstruir(this.grafo(), this.def));
    if (!r) return;
    this.reglaAbierta = r.id;
    this.modelo.fijarLogica(r.logica);
  }

  private borrar(id: string): void {
    const l = this.modelo.logica;
    if (!l) return;
    this.reglaAbierta = null;
    this.modelo.fijarLogica(quitarRegla(l, id));
  }

  // ——— Modos ———

  private guardarModo(): void {
    if (!this.modoSel) return;
    const campo = this.caja.querySelector<HTMLInputElement>('[data-a="nombre-modo"]');
    const texto = (campo?.value ?? '').trim().replace(/\s+/g, ' ');
    const l = this.modelo.logica;
    const modos = l?.modos ?? [];
    const dup = modos.some((m) => m.trim().toLowerCase() === texto.toLowerCase() && m !== this.modoSel!.nombre);
    const motivo = texto === '' ? 'El modo necesita un nombre.' : texto.length > 24 ? 'El nombre pasa de 24 caracteres: acórtalo.' : dup ? `Ya hay un modo llamado «${texto}». Elige otro nombre.` : this.modoSel.nombre === null && modos.length >= MAX_MODOS ? `Hay ${MAX_MODOS} modos, que es el tope. Borra uno primero.` : '';
    if (motivo) {
      this.modoSel.error = motivo;
      return this.renderizar('nombre-modo');
    }
    const ok = this.modoSel.nombre === null ? this.modelo.definirModos([...modos, texto]) : this.modelo.renombrarModo(this.modoSel.nombre, texto);
    this.modoSel = ok || this.modoSel.nombre === texto ? null : this.modoSel;
    this.renderizar();
  }

  private modoPrimero(): void {
    const n = this.modoSel?.nombre;
    const modos = this.modelo.logica?.modos ?? [];
    if (n) this.modelo.definirModos([n, ...modos.filter((m) => m !== n)]);
    this.modoSel = null;
    this.renderizar();
  }

  private borrarModo(): void {
    const n = this.modoSel?.nombre;
    const modos = this.modelo.logica?.modos ?? [];
    if (n) this.modelo.definirModos(modos.filter((m) => m !== n));
    this.modoSel = null;
    this.renderizar();
  }

  // ——— Elegir una pieza tocando la escena ———

  private empezarElegir(): void {
    if (!this.reglaAbierta) return;
    this.eligiendo = { id: this.reglaAbierta };
    this.avisoElegir = '';
    this.caja.dataset.elegir = '';
    this.ganchos.pedirPieza((uid) => this.alTocarPieza(uid));
    this.renderizar();
    // La franja «Toca la pieza…» va arriba del cuerpo: se desplaza hasta ella para que no quede escondida (y no tape nada al desplazarse).
    this.caja.querySelector('.bl-logica__cuerpo')?.scrollTo({ top: 0 });
  }

  private cancelarElegir(): void {
    if (!this.eligiendo) return;
    this.eligiendo = null;
    delete this.caja.dataset.elegir;
    this.ganchos.pedirPieza(null);
  }

  private alTocarPieza(uid: Uid | null): void {
    if (!this.eligiendo || uid === null) return;
    const c = this.contextoCambios();
    const p = c.piezas.find((x) => x.uid === uid);
    if (!p) {
      this.avisoElegir = 'Esa pieza no recibe órdenes: elige una bisagra, un pistón, un motor, una rueda o un propulsor.';
      return this.renderizar();
    }
    const id = this.eligiendo.id;
    this.cancelarElegir();
    this.reglaAbierta = id;
    this.cambiar((r, cc) => elegirPiezaEntonces(r, uid, cc));
  }

  // ——— Etiquetas de las piezas sobre la escena ———

  private iniciarEtiquetas(): void {
    this.etiquetas.hidden = false;
    const cuadro = () => {
      if (!this.abierto) return;
      this.pintarEtiquetas();
      this.raf = requestAnimationFrame(cuadro);
    };
    cancelAnimationFrame(this.raf);
    cuadro();
  }

  private pintarEtiquetas(): void {
    const g = this.grafo();
    const piezas = this.contextoCambios().piezas;
    const firma = piezas.map((p) => `${p.uid}:${p.nombre}`).join('|');
    if (this.etiquetas.dataset.firma !== firma) {
      this.etiquetas.dataset.firma = firma;
      this.etiquetas.innerHTML = piezas.map((p) => `<span class="bl-etiqueta-pieza" data-uid="${escapar(p.uid)}">${escapar(p.nombre)}</span>`).join('');
    }
    const elegir = this.eligiendo !== null;
    this.etiquetas.classList.toggle('bl-etiquetas--elegir', elegir);
    for (const e of this.etiquetas.querySelectorAll<HTMLElement>('.bl-etiqueta-pieza')) {
      const uid = e.dataset.uid!;
      const p = g.piezas.find((x) => x.uid === uid);
      const xy = p ? this.ganchos.aPantalla(uid) : null;
      e.hidden = !xy;
      if (xy) e.style.transform = `translate(${Math.round(xy.x)}px, ${Math.round(xy.y)}px) translate(-50%, -140%)`;
    }
  }

  // ——— Pintar ———

  /** Vuelve a pintar todo y devuelve el foco al mismo control (por su acción y valor) o a `foco`. */
  private renderizar(foco?: string): void {
    if (!this.abierto) return;
    if (this.modoEdicion === 'texto') {
      // El área de texto no se vuelve a crear (perdería el cursor y el foco): solo la cabecera la primera vez, y el resto se pone al día.
      if (!this.caja.contains(this.texto.elemento)) {
        this.caja.innerHTML = this.htmlCab();
        this.caja.append(this.texto.elemento);
      }
      this.texto.refrescar();
      return;
    }
    const activo = document.activeElement as HTMLElement | null;
    const clave = activo && this.caja.contains(activo) ? `${activo.dataset.a ?? ''}|${activo.dataset.c ?? ''}|${activo.dataset.v ?? ''}|${activo.dataset.id ?? ''}|${activo.closest<HTMLElement>('[data-t]')?.dataset.t ?? ''}` : null;
    const cuerpoAntes = this.caja.querySelector<HTMLElement>('.bl-logica__cuerpo');
    const desplazamiento = cuerpoAntes?.scrollTop ?? 0;
    this.caja.innerHTML = this.html();
    this.caja.toggleAttribute('data-eligiendo', this.eligiendo !== null);
    const cuerpo = this.caja.querySelector<HTMLElement>('.bl-logica__cuerpo');
    if (cuerpo) cuerpo.scrollTop = desplazamiento;
    let destino: HTMLElement | null = null;
    if (foco) destino = this.caja.querySelector<HTMLElement>(`[data-a="${foco}"]`);
    else if (clave) {
      destino = [...this.caja.querySelectorAll<HTMLElement>('[data-a]')].find((e) => `${e.dataset.a ?? ''}|${e.dataset.c ?? ''}|${e.dataset.v ?? ''}|${e.dataset.id ?? ''}|${e.closest<HTMLElement>('[data-t]')?.dataset.t ?? ''}` === clave) ?? null;
    }
    destino?.focus({ preventScroll: true });
  }

  private html(): string {
    const g = this.grafo();
    const l = this.modelo.logica;
    const c = this.contextoCambios();
    const items = listarReglas(l);
    const problemas = l ? problemasDeLogica(l, g, this.def) : [];
    const frase = this.contextoFrase();
    const malas = items.filter((i) => problemasDeRegla(l!, i.id, problemas).length > 0).length;
    const modos = l?.modos ?? [];
    const sinPiezas = c.piezas.length === 0;
    const estado =
      items.length === 0
        ? 'Sin reglas · nada corre'
        : malas > 0
          ? `! ${malas} regla${malas === 1 ? '' : 's'} no corre${malas === 1 ? '' : 'n'} · las demás sí`
          : `✓ ${items.length} regla${items.length === 1 ? '' : 's'} · ${modos.length} modo${modos.length === 1 ? '' : 's'} · ${items.length === 1 ? 'corre' : 'todas corren'}`;
    const cab = this.htmlCab();
    const fila = `<div class="bl-logica__modos" data-prueba="logica-modos">
      <span class="bl-logica__rotulo">MODOS</span>
      ${modos.map((m, i) => `<button type="button" class="bl-chip bl-chip--modo" data-a="modo-menu" data-v="${escapar(m)}" aria-expanded="${this.modoSel?.nombre === m}">${escapar(m)}${i === 0 ? '<small>al empezar</small>' : ''}</button>`).join('')}
      <button type="button" class="bl-chip bl-chip--nuevo" data-a="modo-nuevo" ${modos.length >= MAX_MODOS ? 'disabled' : ''}>+ Modo</button>
      ${modos.length === 0 ? '<span class="bl-logica__aviso">sin modos: la tecla M no hace nada</span>' : ''}
    </div>${this.htmlModoMenu(modos)}`;

    let cuerpo: string;
    if (this.eligiendo) cuerpo = this.htmlElegir(items);
    else cuerpo = '';
    if (this.verEjemplos) cuerpo += this.htmlEjemplos();
    if (this.verPlantillas) cuerpo += this.plantillas.html(this.grafo(), this.def);
    if (items.length === 0 && !this.verEjemplos && !this.verPlantillas) {
      cuerpo += `<div class="bl-logica__vacio" data-state="vacio">${
        sinPiezas
          ? `<p><strong>Tu vehículo no tiene piezas que mover.</strong> Coloca una bisagra con motor, un pistón o un motor, y vuelve.</p><button type="button" class="bl-boton bl-boton--primario" data-a="ir-piezas">Ir a piezas</button>`
          : `<p><strong>Sin reglas todavía.</strong></p><p>Una regla dice «cuando pasa esto, esta pieza hace aquello»: por ejemplo, cuando pulsas la tecla 2, la aleta se levanta.</p><button type="button" class="bl-boton bl-boton--primario" data-a="regla-nueva">+ Primera regla</button> <button type="button" class="bl-boton" data-a="ejemplos">Ver ejemplos</button> <button type="button" class="bl-boton" data-a="plantillas">Ver plantillas</button>`
      }</div>`;
    }
    cuerpo += items.map((it, i) => this.htmlRegla(it, i, items, l!, problemas, frase, c)).join('');
    return `${cab}${fila}<div class="bl-logica__cuerpo">${cuerpo}</div>
      <div class="bl-logica__estado ${malas > 0 ? 'bl-logica__estado--aviso' : ''}">
        <p role="status" data-prueba="logica-estado">${escapar(estado)}</p>
        <button type="button" class="bl-boton bl-boton--icono" data-a="deshacer" aria-label="Deshacer (Ctrl+Z)" title="Deshacer" ${this.modelo.puedeDeshacer() ? '' : 'disabled'}>↶</button>
        <button type="button" class="bl-boton bl-boton--icono" data-a="rehacer" aria-label="Rehacer (Ctrl+Y)" title="Rehacer" ${this.modelo.puedeRehacer() ? '' : 'disabled'}>↷</button>
      </div>
      <footer class="bl-logica__pie">
        <button type="button" class="bl-boton" data-a="regla-nueva" data-prueba="regla-nueva" ${sinPiezas ? 'disabled' : ''}>+ Regla</button>
        <button type="button" class="bl-boton" data-a="ejemplos" aria-pressed="${this.verEjemplos}">Ejemplos</button>
        <button type="button" class="bl-boton" data-a="plantillas" data-prueba="logica-plantillas-boton" aria-pressed="${this.verPlantillas}">Plantillas</button>
        <button type="button" class="bl-boton bl-boton--primario" data-a="probar" data-prueba="logica-probar">Probar ▶</button>
      </footer>`;
  }

  private htmlCab(): string {
    const t = this.modoEdicion === 'texto';
    return `<header class="bl-logica__cab">
      <button type="button" class="bl-boton bl-logica__volver" data-a="cerrar" data-prueba="logica-cerrar" title="Volver al taller">◀ Taller</button>
      <h2 class="bl-logica__titulo">Lógica</h2>
      <div class="bl-segmento bl-logica__modo" role="group" aria-label="Cómo editar">
        <button type="button" class="bl-segmento__op" aria-pressed="${!t}" data-a="modo-edicion" data-v="botones" data-prueba="logica-botones">Botones</button>
        <button type="button" class="bl-segmento__op" aria-pressed="${t}" data-a="modo-edicion" data-v="texto" data-prueba="logica-texto">Texto</button>
      </div>
    </header>`;
  }

  private htmlModoMenu(modos: string[]): string {
    const m = this.modoSel;
    if (!m) return '';
    const nuevo = m.nombre === null;
    return `<form class="bl-logica__modo-menu" data-prueba="modo-menu" data-a="modo-form" novalidate>
      <label>${nuevo ? 'Nombre del modo nuevo' : 'Nombre del modo'}
        <input type="text" class="bl-actuador__campo${m.error ? ' bl-actuador__campo--mal' : ''}" data-a="nombre-modo" maxlength="24" value="${escapar(m.nombre ?? '')}" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="done" ${m.error ? 'aria-invalid="true"' : ''} />
      </label>
      <div class="bl-logica__modo-botones">
        <button type="button" class="bl-boton bl-boton--primario" data-a="modo-guardar">${nuevo ? 'Agregar' : 'Renombrar'}</button>
        ${!nuevo && modos[0] !== m.nombre ? '<button type="button" class="bl-boton" data-a="modo-primero">Poner primero</button>' : ''}
        ${!nuevo ? '<button type="button" class="bl-boton" data-a="modo-borrar">Borrar</button>' : ''}
        <button type="button" class="bl-boton" data-a="modo-cerrar">Cerrar</button>
      </div>
      <p class="bl-actuador__error" role="alert" ${m.error ? '' : 'hidden'}>${escapar(m.error)}</p>
      ${nuevo ? '' : '<p class="bl-motor__nota bl-motor__nota--suave">Las reglas que citan este modo lo siguen si lo renombras. El primero es el modo con el que arranca la prueba.</p>'}
    </form>`;
  }

  private htmlElegir(items: ItemRegla[]): string {
    const n = items.findIndex((i) => i.id === this.eligiendo!.id) + 1;
    return `<div class="bl-elegir" data-prueba="logica-elegir" role="status">
      <span>Toca la pieza para la salida de la regla ${n}${this.avisoElegir ? `. <strong>${escapar(this.avisoElegir)}</strong>` : ''}</span>
      <button type="button" class="bl-boton" data-a="cancelar-elegir">Cancelar</button>
    </div>`;
  }

  private htmlEjemplos(): string {
    return `<div class="bl-ejemplos" data-prueba="logica-ejemplos"><h3>Ejemplos</h3><p class="bl-motor__nota bl-motor__nota--suave">Cada uno agrega reglas con las piezas de tu vehículo; después las cambias como quieras.</p>
      ${PLANTILLAS.map((p) => `<div class="bl-ejemplo"><div><strong>${escapar(p.titulo)}</strong><small>${escapar(p.texto)}</small></div><button type="button" class="bl-boton" data-a="ejemplo" data-v="${p.id}" aria-label="Agregar: ${escapar(p.titulo)}">Agregar</button></div>`).join('')}</div>`;
  }

  /** La nota bajo la frase de una regla: lo que no corre, o a quién le gana en la misma pieza. */
  private notaDeRegla(it: ItemRegla, i: number, items: ItemRegla[], problemas: ProblemaLogica[], l: LogicaVehiculo, frase: ContextoFrase): { texto: string; mal: boolean } {
    const mios = problemasDeRegla(l, it.id, problemas);
    if (mios.length) return { texto: `No corre: ${mios[0]!.motivo}`, mal: true };
    const e = it.sencilla?.entonces;
    const pieza = e && e.tipo !== 'modo' ? e.pieza : undefined;
    if (!pieza) return { texto: '', mal: false };
    const antes = items.slice(0, i).map((x, k) => ({ k, e: x.sencilla?.entonces })).filter((x) => x.e && x.e.tipo !== 'modo' && x.e.pieza === pieza);
    if (!antes.length) return { texto: '', mal: false };
    const nombre = frase.nombre(pieza) ?? pieza;
    return { texto: `Gana a la ${antes[antes.length - 1]!.k + 1} en «${nombre}»: va más abajo en la lista.`, mal: false };
  }

  private htmlRegla(it: ItemRegla, i: number, items: ItemRegla[], l: LogicaVehiculo, problemas: ProblemaLogica[], frase: ContextoFrase, c: ContextoCambios): string {
    const mios = problemasDeRegla(l, it.id, problemas);
    const campos = new Set(mios.map((p) => campoDeProblema(l, it.id, p)));
    const fichas = it.sencilla ? fichasRegla(it.sencilla, frase) : fichasAvanzada(l, it.id, frase);
    const fallaFicha = (f: Ficha) => campos.has('regla') || (!!f.campo && (campos.has(f.campo) || (campos.has('cuando') && f.campo.startsWith('cuando'))));
    const nota = this.notaDeRegla(it, i, items, problemas, l, frase);
    const abierta = this.reglaAbierta === it.id;
    const cuerpo = abierta ? this.htmlAbierta(it, i, items, mios, frase, c) : '';
    return `<article class="bl-regla${mios.length ? ' bl-regla--mal' : ''}${abierta ? ' bl-regla--abierta' : ''}${it.sencilla ? '' : ' bl-regla--avanzada'}" data-id="${escapar(it.id)}" data-prueba="regla">
      <button type="button" class="bl-regla__fila" data-a="abrir" data-id="${escapar(it.id)}" aria-expanded="${abierta}" aria-label="Regla ${i + 1}: ${escapar(fichas.map((f) => f.texto).join(' '))}">
        <span class="bl-regla__num">${i + 1}</span>
        <span class="bl-regla__frase">${fichas.map((f) => htmlFicha(f, fallaFicha(f))).join(' ')}</span>
        <span class="bl-regla__flecha" aria-hidden="true">▾</span>
      </button>
      ${nota.texto ? `<p class="bl-regla__nota${nota.mal ? ' bl-regla__nota--mal' : ''}" ${nota.mal ? 'role="alert"' : ''}>${escapar(nota.texto)}</p>` : ''}
      ${cuerpo}
    </article>`;
  }

  private htmlAbierta(it: ItemRegla, i: number, items: ItemRegla[], mios: ProblemaLogica[], frase: ContextoFrase, c: ContextoCambios): string {
    const cab = `<div class="bl-regla__cab"><strong>Regla ${i + 1}</strong><span class="bl-regla__acciones">
      <button type="button" class="bl-boton bl-boton--icono" data-a="subir" data-id="${escapar(it.id)}" aria-label="Subir la regla ${i + 1}" title="Subir" ${i === 0 ? 'disabled' : ''}>▲</button>
      <button type="button" class="bl-boton bl-boton--icono" data-a="bajar" data-id="${escapar(it.id)}" aria-label="Bajar la regla ${i + 1}" title="Bajar" ${i === items.length - 1 ? 'disabled' : ''}>▼</button>
      <button type="button" class="bl-boton bl-boton--icono" data-a="duplicar" data-id="${escapar(it.id)}" aria-label="Duplicar la regla ${i + 1}" title="Duplicar" ${it.sencilla ? '' : 'disabled'}>⧉</button>
      <button type="button" class="bl-boton bl-boton--icono" data-a="borrar" data-id="${escapar(it.id)}" aria-label="Borrar la regla ${i + 1}" title="Borrar">✕</button>
    </span></div>`;
    if (!it.sencilla) {
      return `<div class="bl-regla__cuerpo">${cab}<p class="bl-motor__nota bl-motor__nota--suave">Esta regla usa ${it.bloques} bloques que el modo Botones no arma (por ejemplo, una intensidad que cambia con el modo). Se conserva tal cual; puedes subirla, bajarla o borrarla.</p><button type="button" class="bl-boton bl-boton--primario" data-a="listo">Listo</button></div>`;
    }
    const r = it.sencilla;
    const terminos = r.cuando.terminos.map((t, k) => `${k > 0 ? `<button type="button" class="bl-union" data-a="union" aria-label="Unir con «${r.cuando.union === 'y' ? 'o' : 'y'}» en lugar de «${r.cuando.union}»" title="Tocar para cambiar entre y / o">${r.cuando.union}</button>` : ''}${this.htmlTermino(t, k, r, c, frase)}`).join('');
    const despues = r.cuando.despuesS > 0
      ? `<div class="bl-term bl-term--despues">${barra('despues', 'Después de', r.cuando.despuesS, { min: 0, max: MAX_DESPUES_S, paso: 0.1, unidad: 's', decimales: 1 }, 'La condición tiene que durar este tiempo encendida.')}<button type="button" class="bl-boton" data-a="despues-quitar">Sin espera</button></div>`
      : '';
    const cuando = `<section class="bl-bloque" data-bloque="cuando"><h4>CUANDO</h4>${terminos}
      <div class="bl-regla__mas">
        <button type="button" class="bl-boton" data-a="mas" data-v="y" ${r.cuando.terminos.length >= 8 ? 'disabled' : ''}>+ y</button>
        <button type="button" class="bl-boton" data-a="mas" data-v="o" ${r.cuando.terminos.length >= 8 ? 'disabled' : ''}>+ o</button>
        ${r.cuando.despuesS > 0 ? '' : '<button type="button" class="bl-boton" data-a="despues-encender">Después de… s</button>'}
      </div>${despues}</section>`;
    const entonces = `<section class="bl-bloque" data-bloque="entonces"><h4>ENTONCES</h4>${this.htmlEntonces(r, c, frase)}</section>`;
    const problemaTexto = mios.length ? `<p class="bl-regla__nota bl-regla__nota--mal" role="alert">No corre: ${escapar(mios[0]!.motivo)}</p>` : '';
    return `<div class="bl-regla__cuerpo">${cab}${cuando}${entonces}${problemaTexto}<p class="bl-regla__lee" data-prueba="regla-lee"><strong>Se lee:</strong> ${escapar(leerEnFrase(r, frase))}</p><button type="button" class="bl-boton bl-boton--primario" data-a="listo" data-prueba="regla-listo">Listo</button></div>`;
  }

  private htmlTermino(t: TerminoRegla, k: number, r: ReglaSencilla, c: ContextoCambios, frase: ContextoFrase): string {
    const e = t.entrada;
    const tipo = tipoDeTermino(t);
    const modosOpciones = TIPOS_TERMINO.map(([v, n]) => [v, n] as [string, string]);
    let cuerpo = '';
    const deMarcha = e.tipo === 'sensor' && e.sensor === 'marcha';
    const op = (actual: string) => segmento('Comparación', 'op', OPERADORES.filter((o) => !deMarcha || !o.endsWith('=') || o === '=' || o === actual).map((o) => [o, textoOperador(o)] as [string, string]), actual);
    switch (e.tipo) {
      case 'tecla':
        cuerpo = `<div class="bl-teclas" role="radiogroup" aria-label="Tecla">${Array.from({ length: 9 }, (_, n) => `<button type="button" class="bl-chip bl-chip--tecla" role="radio" aria-checked="${e.grupo === n + 1}" data-a="grupo" data-v="${n + 1}" aria-label="Tecla ${n + 1}">${n + 1}</button>`).join('')}</div>
          ${segmento('Cómo cuenta', 'modoTecla', MODOS_TECLA, e.modo)}`;
        break;
      case 'modo':
        cuerpo = c.modos.length
          ? chips('Modo', 'modo-term', c.modos.map((m) => ({ v: m, t: m })), e.modo)
          : '<p class="bl-motor__nota">Esta lógica no tiene modos: crea uno arriba con «+ Modo».</p>';
        break;
      case 'sensor':
        cuerpo = `${chips('Sensor', 'sensor', SENSORES_NUMERICOS.map((s) => ({ v: s, t: NOMBRE_SENSOR[s], sub: RANGO_SENSOR[s].unidad })), e.sensor)}${op(e.op)}`;
        if (deMarcha) cuerpo += `${chipsMarcha('Marcha', 'marcha-term', c.cajas[0]?.marchas ?? MARCHAS_SIN_CAJA, e.valor)}${c.cajas.length ? '' : avisoSinCaja}`;
        break;
      case 'pieza-llego':
      case 'pieza-posicion':
        cuerpo = c.piezas.some((p) => p.actuador)
          ? `${chips('Actuador', 'pieza-term', c.piezas.filter((p) => p.actuador).map((p) => ({ v: p.uid, t: p.nombre, sub: p.tipo })), e.pieza ?? null)}
             ${segmento('Qué mira', 'forma', [['llego', 'Llegó'], ['posicion', 'Posición']], e.tipo === 'pieza-llego' ? 'llego' : 'posicion')}${e.tipo === 'pieza-posicion' ? op(e.op) : ''}`
          : '<p class="bl-motor__nota">El vehículo no tiene actuadores: coloca una bisagra con motor o un pistón.</p>';
        break;
    }
    const rango = barraDeTermino(t, c);
    let barras = '';
    if (rango && !deMarcha && (e.tipo === 'sensor' || e.tipo === 'pieza-posicion')) {
      barras = barra(`t${k}.valor`, 'Umbral', e.valor, rango);
      if (e.op === '>' || e.op === '<') {
        const apaga = e.apaga ?? e.valor;
        barras += barra(`t${k}.apaga`, e.op === '>' ? 'Hasta bajar de' : 'Hasta subir de', apaga, rango, 'Más separación: cambia menos veces.');
      }
    }
    void frase;
    return `<div class="bl-term" data-t="${k}"${e.tipo === 'sensor' ? ` data-sensor="${e.sensor}"${deMarcha && !c.cajas.length ? ' data-sin' : ''}` : ''}>
      <div class="bl-term__cab">
        <button type="button" class="bl-chip bl-chip--no" data-a="no-term" role="switch" aria-checked="${t.negado}" title="«No»: la condición se cumple cuando esto NO pasa">no</button>
        ${segmento('Qué condición', 'tipo-term', modosOpciones, tipo)}
        ${r.cuando.terminos.length > 1 ? `<button type="button" class="bl-boton bl-boton--icono" data-a="quitar-term" aria-label="Quitar esta condición" title="Quitar">✕</button>` : ''}
      </div>${cuerpo}${barras}</div>`;
  }

  private htmlEntonces(r: ReglaSencilla, c: ContextoCambios, frase: ContextoFrase): string {
    const e = r.entonces;
    const tipos = segmento('Qué hace', 'tipo-ent', TIPOS_ENTONCES, e.tipo);
    const rampas = (actual: number) => `<div class="bl-rampa"><span class="bl-barra-valor__nombre">Rampa</span>${chips('Rampa', 'rampa', RAMPAS_S.map((s) => ({ v: String(s), t: s === 0 ? 'No' : textoValor(s, 's') })), String(actual))}</div>`;
    const tocar = '<button type="button" class="bl-boton bl-boton--tocar" data-a="tocar-pieza" data-prueba="tocar-pieza" aria-label="Elegir la pieza tocándola en la escena" title="Tocarla en la escena">⌖ Tocar</button>';
    if (e.tipo === 'modo') {
      return `${tipos}${chips('Modo', 'modo-ent', [{ v: '', t: 'Siguiente' }, ...c.modos.map((m) => ({ v: m, t: m }))], e.a ?? '')}${c.modos.length ? '' : '<p class="bl-motor__nota">No hay modos: crea al menos uno arriba con «+ Modo».</p>'}`;
    }
    if (e.tipo === 'mover') {
      const a = e.pieza ? c.actuador(e.pieza) : null;
      const actuadores = c.piezas.filter((p) => p.actuador);
      const piezas = actuadores.length
        ? `<div class="bl-fila-pieza">${chips('Pieza', 'pieza-ent', actuadores.map((p) => ({ v: p.uid, t: p.nombre, sub: `${p.tipo}${p.grupo ? ` · tecla ${p.grupo}` : ''}` })), e.pieza ?? null)}${tocar}</div>`
        : '<p class="bl-motor__nota">El vehículo no tiene actuadores: coloca una bisagra con motor o un pistón.</p>';
      const objetivo = a
        ? barra('objetivo', 'Objetivo', e.objetivo, a, `Recorrido de «${frase.nombre(e.pieza!) ?? ''}»: ${textoValor(a.min, a.unidad, a.decimales)} a ${textoValor(a.max, a.unidad, a.decimales)}`)
        : '<p class="bl-motor__nota bl-motor__nota--suave">Elige la pieza para ver su recorrido y poner el objetivo.</p>';
      void barraDeObjetivo;
      return `${tipos}${piezas}${objetivo}${rampas(e.rampaS)}`;
    }
    if (e.tipo === 'marcha') {
      const caja = c.cajas.find((x) => x.uid === e.pieza) ?? c.cajas[0];
      const cual = typeof e.marcha === 'number' ? e.marcha : null;
      const cajas = c.cajas.length > 1 ? `<div class="bl-fila-pieza">${chips('Caja', 'pieza-ent', c.cajas.map((x) => ({ v: x.uid, t: frase.nombre(x.uid) ?? x.uid })), caja!.uid)}${tocar}</div>` : '';
      const poner = chips('Marcha', 'marcha-ent', [{ v: 'subir', t: 'Subir una' }, { v: 'bajar', t: 'Bajar una' }, { v: String(cual ?? NEUTRO), t: 'Poner…' }], cual === null ? String(e.marcha) : String(cual));
      return `${tipos}<div data-orden="marcha"${caja ? '' : ' data-sin'}>${cajas}${poner}${cual === null ? '' : chipsMarcha('Cuál poner', 'marcha-ent', caja?.marchas ?? MARCHAS_SIN_CAJA, cual)}${caja ? '<p class="bl-motor__nota bl-motor__nota--suave">La caja queda en Manual, como al tocar la placa de la marcha.</p>' : avisoSinCaja}</div>`;
    }
    const citable = c.piezas.find((p) => p.uid === e.pieza);
    const conOrdenes = c.piezas.filter((p) => p.ordenes.some((o) => o !== 'marcha'));
    const piezas = conOrdenes.length
      ? `<div class="bl-fila-pieza">${chips('Pieza', 'pieza-ent', conOrdenes.map((p) => ({ v: p.uid, t: p.nombre, sub: p.tipo })), e.pieza ?? null)}${tocar}</div>`
      : '<p class="bl-motor__nota">El vehículo no tiene piezas que reciban órdenes: coloca un motor, una rueda o un propulsor.</p>';
    const ordenes = citable ? chips('Orden', 'orden', citable.ordenes.map((o) => ({ v: o, t: o })), e.orden) : '';
    const rango: RangoBarra = { min: e.orden === 'frenar' ? 0 : -100, max: 100, paso: 5, unidad: '%', decimales: 0 };
    return `${tipos}${piezas}${ordenes}${barra('intensidad', 'Intensidad', Math.round(e.intensidad * 100), rango, e.orden === 'frenar' ? 'Frenar va de 0 a 100 %.' : 'De −100 % (al revés) a 100 % (a tope).')}${rampas(e.rampaS)}`;
  }
}
