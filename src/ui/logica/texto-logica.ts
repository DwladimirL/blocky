// Nodo `interfaz-informacion` (F5, D-37, D-38): el modo Texto del editor de lógica (`EditorLogica.md` § Modo Texto, L6–L11). El jugador escribe sus reglas
// en el lenguaje propio; el texto se traduce a bloques con `textoABloques` y solo se guarda (por `ModeloVehiculo`, con deshacer) cuando no tiene errores.
// El texto nunca se ejecuta ni se pone como HTML: el resaltado es un espejo detrás del área de texto armado con `textContent`.
// Las teclas que se escriben aquí no llegan a `src/entrada/` (ignora los campos de texto): ninguna tecla de juego se dispara mientras se escribe.
import type { ErrorTexto, LogicaVehiculo, ResultadoTexto } from '../../contratos/logica';
import type { GrafoVehiculo } from '../../contratos/vehiculo';
import type { EjemploTexto, EstadoTexto } from '../../editor/logica/texto';
import { aplicarReemplazo, aplicarTexto, ejemplosTexto, estadoTexto, etiquetaReemplazo, insertarEjemplo, insertarEnCursor, teclasAccesorio, textoDeError, tramoDeError, trozosDeLinea } from '../../editor/logica/texto';
import { bloquesATexto, textoABloques } from '../../logica/lenguaje';
import type { BuscarDef } from '../../vehiculo/geometria';
import type { ModeloVehiculo } from '../../vehiculo/modelo';

export const COMENTARIO_VACIO = '# escribe una regla por línea, o toca Ejemplos';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, clase = '', texto?: string, attrs: Record<string, string> = {}): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (clase) e.className = clase;
  if (texto !== undefined) e.textContent = texto;
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
}

/** Un botón con su acción (`data-a`) y su texto; nunca HTML. */
function boton(texto: string, a: string, clase = 'bl-boton', attrs: Record<string, string> = {}): HTMLButtonElement {
  return el('button', clase, texto, { type: 'button', 'data-a': a, ...attrs });
}

export interface GanchosModoTexto {
  /** Cambia a Botones (después de aplicar o descartar). */
  aBotones(): void;
  /** Abre la prueba (el editor se cierra). */
  probar(): void;
}

/**
 * El modo Texto: área con su espejo resaltado, la lista de errores, la ayuda con ejemplos, la fila de símbolos del teclado, la línea de estado y el pie.
 * Vive mientras el editor está en Texto; `refrescar()` lo pone al día cuando cambia el vehículo o la lógica (deshacer, otro panel).
 */
export class ModoTexto {
  readonly elemento: HTMLElement;
  private readonly area: HTMLTextAreaElement;
  private readonly espejo: HTMLElement;
  private readonly caja: HTMLElement;
  private readonly listaErrores: HTMLElement;
  private readonly ayuda: HTMLElement;
  private readonly accesorio: HTMLElement;
  private readonly estadoP: HTMLParagraphElement;
  private readonly estadoFila: HTMLElement;
  private readonly aplicarPie: HTMLButtonElement;
  private readonly aplicarAcc: HTMLButtonElement;
  private readonly deshacerB: HTMLButtonElement;
  private readonly rehacerB: HTMLButtonElement;
  private readonly ejemplosB: HTMLButtonElement;
  private dialogo: HTMLElement | null = null;
  /** El texto de la lógica que corre (lo que da `bloquesATexto`): si el borrador es igual, no hay nada que aplicar. */
  private textoCorre = '';
  private resultado: ResultadoTexto = { ok: true, logica: { modos: [], bloques: [] } };
  private estado: EstadoTexto = { texto: '', tono: 'vacio', aplicable: false, conHuecos: false };
  private verAyuda = false;
  private quitarVista: (() => void) | null = null;

  constructor(
    private readonly modelo: ModeloVehiculo,
    private readonly def: BuscarDef,
    private readonly ganchos: GanchosModoTexto,
    private readonly panel: HTMLElement,
  ) {
    this.elemento = el('div', 'bl-texto-modo bl-logica-texto');
    const cuerpo = el('div', 'bl-logica__cuerpo bl-texto-modo__cuerpo');
    this.caja = el('div', 'bl-texto code', undefined, { 'data-prueba': 'texto' });
    this.espejo = el('div', 'bl-texto__espejo', undefined, { 'aria-hidden': 'true' });
    this.area = el('textarea', 'bl-texto__area', undefined, {
      'aria-label': 'Reglas en texto: una regla por línea',
      'aria-describedby': 'bl-texto-errores',
      spellcheck: 'false',
      autocapitalize: 'off',
      autocomplete: 'off',
      autocorrect: 'off',
      wrap: 'soft',
      enterkeyhint: 'enter',
      placeholder: COMENTARIO_VACIO,
      'data-prueba': 'texto-area',
    });
    this.caja.append(this.espejo, this.area);
    this.listaErrores = el('div', 'bl-texto__errores', undefined, { id: 'bl-texto-errores', 'data-prueba': 'texto-errores' });
    this.ayuda = el('section', 'bl-ayuda-logica', undefined, { 'data-prueba': 'texto-ayuda', 'aria-label': 'Ayuda y ejemplos' });
    this.ayuda.hidden = true;
    cuerpo.append(this.caja, this.listaErrores, this.ayuda);

    this.accesorio = el('div', 'bl-texto__accesorio', undefined, { role: 'toolbar', 'aria-label': 'Símbolos', 'data-prueba': 'texto-accesorio' });
    this.accesorio.hidden = true;
    this.aplicarAcc = boton('Aplicar', 'aplicar', 'bl-boton bl-boton--primario bl-texto__tecla', { 'data-prueba': 'texto-aplicar-acc' });

    this.estadoFila = el('div', 'bl-logica__estado');
    this.estadoP = el('p', '', '', { role: 'status', 'data-prueba': 'logica-estado' });
    this.deshacerB = boton('↶', 'deshacer', 'bl-boton bl-boton--icono', { 'aria-label': 'Deshacer el último cambio aplicado', title: 'Deshacer' });
    this.rehacerB = boton('↷', 'rehacer', 'bl-boton bl-boton--icono', { 'aria-label': 'Rehacer', title: 'Rehacer' });
    this.estadoFila.append(this.estadoP, this.deshacerB, this.rehacerB);

    const pie = el('footer', 'bl-logica__pie');
    this.ejemplosB = boton('Ejemplos', 'ayuda', 'bl-boton', { 'aria-pressed': 'false', 'aria-controls': 'bl-ayuda-logica', 'data-prueba': 'texto-ejemplos' });
    this.ayuda.id = 'bl-ayuda-logica';
    this.aplicarPie = boton('Aplicar', 'aplicar', 'bl-boton bl-boton--primario', { 'data-prueba': 'texto-aplicar' });
    pie.append(this.ejemplosB, this.aplicarPie, boton('Probar ▶', 'probar', 'bl-boton', { 'data-prueba': 'logica-probar' }));
    this.elemento.append(cuerpo, this.estadoFila, pie, this.accesorio);

    this.area.addEventListener('input', () => this.analizar());
    this.area.addEventListener('scroll', () => (this.area.scrollTop = 0));
    this.area.addEventListener('focus', () => this.alEnfocar());
    this.area.addEventListener('blur', () => this.alDesenfocar());
    this.area.addEventListener('keydown', (e) => {
      // Ctrl/⌘ + Enter aplica (el Enter solo es una línea nueva). Las demás teclas son del área de texto.
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        this.aplicar();
      }
    });
    this.elemento.addEventListener('pointerdown', (e) => {
      // Tocar la fila de símbolos no le quita el foco al área (el teclado del teléfono no se cierra).
      if ((e.target as HTMLElement).closest('.bl-texto__accesorio')) e.preventDefault();
    });
    this.elemento.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-a]');
      if (b) this.alAccion(b);
    });
  }

  // ——— Contexto ———

  private grafo(): GrafoVehiculo {
    return this.modelo.vista as GrafoVehiculo;
  }

  private textoDeLogica(l: LogicaVehiculo | null): string {
    return l ? bloquesATexto(l, this.grafo(), this.def) : '';
  }

  /** El borrador es distinto del texto de lo que corre. */
  get cambiado(): boolean {
    return this.area.value.trim() !== this.textoCorre.trim();
  }

  get texto(): string {
    return this.area.value;
  }

  get errores(): ErrorTexto[] {
    return this.resultado.ok ? [] : this.resultado.errores;
  }

  // ——— Entrar, salir y refrescar ———

  /** Entra a Texto: el área muestra `bloquesATexto` de la lógica que corre. */
  entrar(): void {
    this.textoCorre = this.textoDeLogica(this.modelo.logica);
    this.area.value = this.textoCorre;
    this.cerrarDialogo();
    this.analizar();
    this.pintarAyuda();
  }

  salir(): void {
    this.alDesenfocar();
    this.cerrarDialogo();
  }

  /** La lógica o el vehículo cambiaron fuera del área (deshacer, rehacer, un nombre nuevo): si el borrador no tenía cambios, sigue a lo que corre. */
  refrescar(): void {
    const antes = this.textoCorre;
    this.textoCorre = this.textoDeLogica(this.modelo.logica);
    if (this.area.value.trim() === antes.trim() && this.area.value !== this.textoCorre) this.area.value = this.textoCorre;
    this.analizar();
    this.pintarAyuda();
  }

  /** Se cargó otro vehículo (un plano): el borrador y sus errores eran del anterior y se tiran sin aplicar; el área vuelve a la lógica que corre. */
  descartar(): void {
    this.textoCorre = this.textoDeLogica(this.modelo.logica);
    this.area.value = this.textoCorre;
    this.cerrarDialogo();
    this.analizar();
  }

  /** Pedir pasar a Botones: sin cambios o sin errores, aplica y pasa; con errores, el diálogo de L11. */
  pedirBotones(): void {
    if (!this.cambiado) return this.ganchos.aBotones();
    if (this.resultado.ok && !this.estado.conHuecos) {
      this.aplicar();
      return this.ganchos.aBotones();
    }
    this.abrirDialogo();
  }

  // ——— Analizar y pintar ———

  private analizar(): void {
    const texto = this.area.value;
    this.resultado = textoABloques(texto, this.grafo(), this.def);
    this.estado = estadoTexto(texto, this.resultado, this.modelo.logica, this.cambiado);
    this.pintarEspejo();
    this.pintarErrores();
    this.pintarEstado();
  }

  /** El espejo: una fila por línea con su número (o «!» si tiene error) y los trozos resaltados; el error, subrayado ondulado. */
  private pintarEspejo(): void {
    const lineas = this.area.value.split('\n');
    const porLinea = new Map<number, ErrorTexto[]>();
    for (const e of this.errores) porLinea.set(e.linea, [...(porLinea.get(e.linea) ?? []), e]);
    const frag = document.createDocumentFragment();
    lineas.forEach((linea, k) => {
      const errs = porLinea.get(k + 1) ?? [];
      const fila = el('div', `bl-texto__linea${errs.length ? ' bl-texto__linea--mal' : ''}`);
      fila.append(el('span', 'bl-texto__num code-sm', errs.length ? '!' : String(k + 1)));
      const tramos = errs.map((e) => tramoDeError(linea, e));
      let i = 0;
      for (const t of trozosDeLinea(linea)) {
        const fin = i + t.texto.length;
        // Partir el trozo donde empieza o acaba un tramo con error.
        const cortes = new Set<number>([i, fin]);
        for (const r of tramos) for (const x of [r.desde, r.hasta]) if (x > i && x < fin) cortes.add(x);
        const orden = [...cortes].sort((a, b) => a - b);
        for (let c = 0; c < orden.length - 1; c++) {
          const a = orden[c]!;
          const b = orden[c + 1]!;
          const mal = tramos.some((r) => a >= r.desde && b <= r.hasta && r.hasta > r.desde);
          fila.append(el('span', `bl-c bl-c--${t.clase}${mal ? ' bl-c--mal' : ''}`, linea.slice(a, b)));
        }
        i = fin;
      }
      // Un error al final de la línea (falta algo): una marca donde iría.
      for (const r of tramos) if (r.desde >= linea.length) fila.append(el('span', 'bl-c bl-c--mal bl-c--hueco', ' '));
      frag.append(fila);
    });
    this.espejo.replaceChildren(frag);
    this.caja.toggleAttribute('data-vacio', this.area.value.trim() === '');
  }

  private pintarErrores(): void {
    const errs = this.errores;
    this.listaErrores.replaceChildren();
    this.listaErrores.toggleAttribute('hidden', errs.length === 0);
    errs.forEach((e, k) => {
      const caja = el('div', 'bl-texto__error', undefined, { role: 'alert', 'data-prueba': 'texto-error', 'data-linea': String(e.linea) });
      const { donde, mensaje } = textoDeError(e);
      const p = el('p');
      p.append(el('strong', '', donde), document.createTextNode(` ${mensaje}`));
      caja.append(p);
      const etiqueta = etiquetaReemplazo(this.area.value, e);
      if (etiqueta) caja.append(boton(`Usar «${etiqueta}»`, 'usar', 'bl-boton', { 'data-v': String(k), 'data-prueba': 'texto-usar' }));
      caja.append(boton('Ir a la línea', 'ir', 'bl-boton', { 'data-v': String(k) }));
      this.listaErrores.append(caja);
    });
  }

  private pintarEstado(): void {
    this.estadoP.textContent = this.estado.texto;
    this.estadoFila.classList.toggle('bl-logica__estado--aviso', this.estado.tono === 'aviso');
    const aplicable = this.estado.aplicable;
    for (const b of [this.aplicarPie, this.aplicarAcc]) {
      b.disabled = !aplicable;
      b.title = aplicable ? 'Guardar el texto como la lógica que corre (Ctrl+Enter)' : this.estado.conHuecos ? 'Completa los ??? para aplicar' : this.errores.length ? 'Corrige los errores para aplicar' : 'No hay cambios que aplicar';
    }
    this.deshacerB.disabled = !this.modelo.puedeDeshacer();
    this.rehacerB.disabled = !this.modelo.puedeRehacer();
  }

  private pintarAyuda(): void {
    this.ejemplosB.setAttribute('aria-pressed', String(this.verAyuda));
    this.ayuda.hidden = !this.verAyuda;
    if (!this.verAyuda) return;
    const ejemplos = ejemplosTexto(this.grafo(), this.def);
    this.ayuda.replaceChildren();
    const cab = el('div', 'bl-ayuda-logica__cab');
    cab.append(el('h3', '', 'Ejemplos'), boton('Cerrar ayuda', 'ayuda', 'bl-boton'));
    this.ayuda.append(cab, el('p', 'bl-ayuda-logica__nota', 'Se escriben con las piezas de tu vehículo. «Insertar» los agrega al final del texto; no corren hasta que tocas Aplicar.'));
    for (const ej of ejemplos) this.ayuda.append(this.htmlEjemplo(ej));
    const palabras = el('details', 'bl-ayuda-logica__palabras');
    palabras.append(el('summary', '', 'Palabras y sensores'));
    for (const [a, b] of [
      ['cuando … : …', 'una regla; el orden es la prioridad (gana la de abajo)'],
      ['tecla 2 · mientras tecla 2 · tecla 2 pulsada', 'alternada, mantenida o solo al pulsar'],
      ['modo sport · modos: normal, sport', 'el modo activo; la lista de modos (el primero arranca)'],
      ['base llegó · posición de base', 'un actuador llegó a su objetivo; dónde está'],
      ['velocidad (km/h) · altitud (m) · inclinación (°) · aceleración (g) · rpm · marcha (R, N, 1…) · energía (%) · tiempo (s)', 'sensores, siempre con su unidad'],
      ['> 200 km/h, hasta bajar de 190 km/h', 'umbral que no parpadea'],
      ['…, después de 1 s · …, apagar tras 2 s', 'esperas'],
      ['aleta a 30° · motor a 0,5 · "Rueda 1" frenar a 1 · modo siguiente', 'acciones'],
      ['marcha sube · marcha baja · marcha a 4', 'la caja de cambios, que queda en Manual; con varias, primero su nombre'],
    ]) {
      const p = el('p');
      p.append(el('code', 'bl-ayuda-logica__codigo', a), document.createTextNode(` — ${b}`));
      palabras.append(p);
    }
    this.ayuda.append(palabras);
  }

  private htmlEjemplo(ej: EjemploTexto): HTMLElement {
    const fila = el('div', 'bl-ejemplo bl-ejemplo--texto', undefined, { 'data-prueba': `texto-ejemplo-${ej.id}` });
    const info = el('div');
    info.append(el('strong', '', ej.titulo), el('small', '', ej.descripcion));
    const pre = el('pre', 'bl-ayuda-logica__codigo code-sm', [...(ej.modos.length ? [`modos: ${ej.modos.join(', ')}`] : []), ...ej.lineas].join('\n'));
    info.append(pre);
    if (ej.falta) info.append(el('small', 'bl-ejemplo__falta', `A tu vehículo le falta ${ej.falta}: el ejemplo queda con ??? hasta que la pongas.`));
    fila.append(info, boton('Insertar', 'insertar', 'bl-boton', { 'data-v': ej.id, 'aria-label': `Insertar: ${ej.titulo}` }));
    return fila;
  }

  // ——— Acciones ———

  private alAccion(b: HTMLElement): void {
    const a = b.dataset.a!;
    const v = b.dataset.v ?? '';
    switch (a) {
      case 'aplicar':
        return void this.aplicar();
      case 'deshacer':
        return this.modelo.deshacer();
      case 'rehacer':
        return this.modelo.rehacer();
      case 'probar':
        if (this.estado.aplicable) this.aplicar();
        return this.ganchos.probar();
      case 'ayuda':
        this.verAyuda = !this.verAyuda;
        return this.pintarAyuda();
      case 'insertar': {
        const ej = ejemplosTexto(this.grafo(), this.def).find((x) => x.id === v);
        if (!ej) return;
        this.ponerTexto(insertarEjemplo(this.area.value, ej), null);
        return;
      }
      case 'usar': {
        const e = this.errores[Number(v)];
        if (!e) return;
        const r = aplicarReemplazo(this.area.value, e);
        this.ponerTexto(r.texto, r.cursor);
        return;
      }
      case 'ir': {
        const e = this.errores[Number(v)];
        if (!e) return;
        const lineas = this.area.value.split('\n');
        const pos = lineas.slice(0, e.linea - 1).reduce((n, x) => n + x.length + 1, 0) + e.columna - 1;
        this.area.focus();
        this.area.setSelectionRange(pos, pos + (e.largo ?? 0));
        return;
      }
      case 'tecla': {
        const t = b.dataset.inserta ?? '';
        const r = insertarEnCursor(this.area.value, this.area.selectionStart, this.area.selectionEnd, t);
        this.ponerTexto(r.texto, r.cursor);
        return;
      }
      case 'seguir':
        this.cerrarDialogo();
        return this.area.focus();
      case 'descartar':
        this.cerrarDialogo();
        this.area.value = this.textoCorre;
        this.analizar();
        return this.ganchos.aBotones();
      default:
        return;
    }
  }

  /** Cambia el texto como si lo hubiera escrito el jugador (con su deshacer nativo cuando el navegador lo permite) y lo vuelve a analizar. */
  private ponerTexto(texto: string, cursor: number | null): void {
    const activo = document.activeElement === this.area;
    this.area.value = texto;
    if (cursor !== null) {
      if (!activo) this.area.focus({ preventScroll: true });
      this.area.setSelectionRange(cursor, cursor);
    }
    this.analizar();
  }

  /** Guarda el texto como la lógica que corre, si no tiene errores; con errores no cambia nada y lo dice el estado. Devuelve si se guardó algo. */
  aplicar(): boolean {
    this.analizar();
    if (!this.resultado.ok || this.estado.conHuecos) return false;
    if (!this.cambiado) return false;
    const r = aplicarTexto(this.modelo, this.area.value, this.def);
    if (!r.ok) return false;
    // El texto queda normalizado (comas, tildes, comillas): es el de la lógica que ahora corre.
    this.textoCorre = r.texto;
    const enfocado = document.activeElement === this.area;
    const fila = this.area.value.slice(0, this.area.selectionStart).split('\n').length;
    this.area.value = this.textoCorre;
    if (enfocado) {
      const lineas = this.textoCorre.split('\n');
      const pos = lineas.slice(0, Math.min(fila, lineas.length)).reduce((n, x) => n + x.length + 1, 0) - 1;
      this.area.setSelectionRange(Math.max(0, pos), Math.max(0, pos));
    }
    this.analizar();
    return true;
  }

  // ——— Diálogo de cambiar con errores (L11) ———

  private abrirDialogo(): void {
    if (this.dialogo) return;
    const n = this.errores.length;
    const d = el('div', 'bl-texto__dialogo', undefined, { role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': 'bl-texto-dialogo-t', 'data-prueba': 'texto-dialogo' });
    const motivo = n ? `El texto tiene ${n} error${n === 1 ? '' : 'es'}.` : 'El texto tiene huecos ??? sin completar.';
    d.append(
      el('p', '', `${motivo} Los botones muestran la lógica que corre, la de antes del error. Si cambias, se pierde lo que escribiste desde entonces.`, { id: 'bl-texto-dialogo-t' }),
    );
    const fila = el('div', 'bl-texto__dialogo-botones');
    const seguir = boton('Seguir en Texto', 'seguir', 'bl-boton bl-boton--primario', { 'data-prueba': 'texto-seguir' });
    fila.append(seguir, boton('Descartar y cambiar', 'descartar', 'bl-boton', { 'data-prueba': 'texto-descartar' }));
    d.append(fila);
    this.elemento.append(d);
    this.dialogo = d;
    seguir.focus();
  }

  private cerrarDialogo(): void {
    this.dialogo?.remove();
    this.dialogo = null;
  }

  // ——— Teclado en pantalla (L10) ———

  private alEnfocar(): void {
    // Una tecla de juego que estaba pulsada al entrar al área no queda pegada: `src/entrada/` suelta todo al perder la ventana el foco.
    window.dispatchEvent(new Event('blur'));
    if (!matchMedia('(pointer: coarse)').matches) return;
    this.pintarAccesorio();
    this.accesorio.hidden = false;
    this.panel.setAttribute('data-teclado', '');
    const vv = window.visualViewport;
    const ajustar = () => this.ajustarTeclado();
    vv?.addEventListener('resize', ajustar);
    vv?.addEventListener('scroll', ajustar);
    window.addEventListener('resize', ajustar);
    this.quitarVista = () => {
      vv?.removeEventListener('resize', ajustar);
      vv?.removeEventListener('scroll', ajustar);
      window.removeEventListener('resize', ajustar);
    };
    this.ajustarTeclado();
  }

  private alDesenfocar(): void {
    this.quitarVista?.();
    this.quitarVista = null;
    this.accesorio.hidden = true;
    this.panel.removeAttribute('data-teclado');
    this.panel.style.removeProperty('--bl-teclado-alto');
  }

  /** El alto del teclado del sistema (lo que `visualViewport` no muestra abajo): la fila va encima y el editor termina donde empieza la fila. */
  private ajustarTeclado(): void {
    const vv = window.visualViewport;
    const alto = vv ? Math.max(0, window.innerHeight - vv.height - vv.offsetTop) : 0;
    this.panel.style.setProperty('--bl-teclado-alto', `${Math.round(alto)}px`);
    // Que la línea del cursor siga a la vista sobre la fila.
    const cuerpo = this.elemento.querySelector<HTMLElement>('.bl-texto-modo__cuerpo');
    if (cuerpo) {
      const linea = this.area.value.slice(0, this.area.selectionStart).split('\n').length;
      const fila = this.espejo.children[linea - 1] as HTMLElement | undefined;
      fila?.scrollIntoView({ block: 'nearest' });
    }
  }

  private pintarAccesorio(): void {
    this.accesorio.replaceChildren();
    for (const t of teclasAccesorio(this.grafo(), this.def)) {
      this.accesorio.append(boton(t.texto, 'tecla', `bl-boton bl-texto__tecla${t.nombre ? ' bl-texto__tecla--nombre' : ''}`, { 'data-inserta': t.inserta, 'aria-label': `Escribir ${t.texto}` }));
    }
    this.accesorio.append(this.aplicarAcc);
  }
}
