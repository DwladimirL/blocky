// Nodo `interfaz-informacion` (D-91, F10 · BL-T10-TECNICO): la hoja técnica, para quien quiere más detalle (`ModoTecnico.md` v1 de BL-P8). Apagada por defecto:
// se enciende con el interruptor «Modo técnico» de «Más» (la preferencia se recuerda entre sesiones) y, con lo elegido, muestra posición (mm), giro (0,1°) y
// tamaño (mm) o escala (%) en campos que se escriben. Con el dedo abre un teclado numérico propio (teclas de `--tecla-num`), no el del sistema; con teclado:
// Tab, Intro, ↑ ↓ (Mayús ±10) y Esc, que llegan como acciones de `src/entrada/` (`conectarTeclasTecnico`). Mientras se escribe, la pieza ya se ve en el valor
// nuevo (vista previa) y la placa dice «Z: 1 000 → 1 250 mm»; Intro aplica todo lo escrito como un solo paso de deshacer. El HTML sale de funciones puras.
import type { CampoTecnico, EditorTecnico, LecturaTecnica, ResultadoTecnico } from '../editor/modo-tecnico';
import { CAMPOS_GRUPO, CAMPOS_PIEZA, comprobarCampo, conCampo, leerCampo, partesCampo, placaCambio, textoDeCampo, textoNumero, unidadCampo, valorDeCampo } from '../editor/modo-tecnico';
import type { ValoresTecnicos } from '../contratos/seleccion';
import { PASO_MOVER_GRUPO_POR_DEFECTO_M } from '../contratos/seleccion';
import { conectarTeclasTecnico, type BotonTecnico } from '../entrada/entrada';
import { escapar } from './cifras';
import './modo-tecnico.css';

// — La preferencia (apagado por defecto, D-79) —

/** Dónde se recuerda si el modo técnico está encendido (`TODO(spec)` de `ModoTecnico.md`: el almacén local del navegador, como la vía). */
export const CLAVE_PREFERENCIA_TECNICO = 'blocky.modoTecnico';

type Almacen = Pick<Storage, 'getItem' | 'setItem'>;
const almacenLocal = (): Almacen | null => {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
};

/** ¿Estaba encendido? Sin almacén o sin dato: apagado. */
export function leerPreferenciaTecnico(almacen: Almacen | null = almacenLocal()): boolean {
  try {
    return almacen?.getItem(CLAVE_PREFERENCIA_TECNICO) === '1';
  } catch {
    return false;
  }
}

export function guardarPreferenciaTecnico(si: boolean, almacen: Almacen | null = almacenLocal()): void {
  try {
    almacen?.setItem(CLAVE_PREFERENCIA_TECNICO, si ? '1' : '0');
  } catch {
    /* sin almacén (modo privado): vale solo esta sesión */
  }
}

/** La nota del interruptor (`ModoTecnico.md` § Dónde se enciende). */
export const NOTA_INTERRUPTOR_TECNICO = 'Para quien quiere más detalle: posición y tamaño en milímetros y giro en décimas de grado, escritos con números';

/**
 * El interruptor «Modo técnico: apagado / encendido» (`role="switch"`, T1) para la hoja «Más» de la barra contextual (la pone allí el cierre: la barra no es de
 * este bloque). Al tocarlo, quien lo pone llama a `PanelTecnico.alternar()`.
 */
export function htmlInterruptorTecnico(encendido: boolean): string {
  return `<button type="button" class="bl-boton bl-interruptor" role="switch" aria-checked="${encendido}" data-prueba="modo-tecnico" data-tec="interruptor" title="${escapar(NOTA_INTERRUPTOR_TECNICO)}"><span class="bl-interruptor__texto">Modo técnico: ${encendido ? 'encendido' : 'apagado'}</span><span class="bl-interruptor__pista" aria-hidden="true"></span></button><p class="bl-interruptor__nota">${escapar(NOTA_INTERRUPTOR_TECNICO)}.</p>`;
}

// — El teclado numérico propio (solo con el dedo) —

/** Las 16 teclas, en filas de cuatro (`ModoTecnico.md`): 7 8 9 ⌫ · 4 5 6 − · 1 2 3 , · 0 −1 +1 Aplicar. */
export const TECLAS_NUMERICAS = ['7', '8', '9', 'borrar', '4', '5', '6', 'signo', '1', '2', '3', 'coma', '0', 'menos1', 'mas1', 'aplicar'] as const;
export type TeclaNumerica = (typeof TECLAS_NUMERICAS)[number];
const ROTULO_TECLA: Record<TeclaNumerica, [string, string]> = {
  '7': ['7', '7'], '8': ['8', '8'], '9': ['9', '9'], '4': ['4', '4'], '5': ['5', '5'], '6': ['6', '6'], '1': ['1', '1'], '2': ['2', '2'], '3': ['3', '3'], '0': ['0', '0'],
  borrar: ['⌫', 'Borrar la última cifra'],
  signo: ['−', 'Cambiar el signo'],
  coma: [',', 'Coma decimal'],
  menos1: ['−1', 'Restar uno (1 mm o 0,1°)'],
  mas1: ['+1', 'Sumar uno (1 mm o 0,1°)'],
  aplicar: ['Aplicar ↵', 'Aplicar lo escrito (un paso de Deshacer)'],
};

/**
 * Lo que queda en el campo tras una tecla del teclado numérico (las de texto: dígitos, coma, ⌫ y −). `nuevo`: es la primera tecla desde que se tocó el
 * campo, así un dígito empieza de cero. Pura.
 */
export function teclearNumero(texto: string, tecla: TeclaNumerica, nuevo = false): string {
  const t = texto.replace(/[\s  ]/g, '');
  if (tecla === 'borrar') return nuevo ? '' : t.slice(0, -1);
  if (tecla === 'signo') return t.startsWith('−') || t.startsWith('-') ? t.slice(1) : `−${t}`;
  if (tecla === 'coma') return nuevo ? '0,' : t.includes(',') || t.includes('.') ? t : `${t === '' || t === '−' ? t + '0' : t},`;
  if (/^\d$/.test(tecla)) return nuevo ? tecla : t === '0' ? tecla : t === '−0' ? `−${tecla}` : t + tecla;
  return t;
}

/** Cuánto suma una vez ↑ (o +1) en un campo: 1 mm, 0,1° o 1 %; con Mayús, diez veces. */
export function pasoDeCampo(c: CampoTecnico, por10 = false): number {
  return (partesCampo(c).fila === 'giro' ? 0.1 : 1) * (por10 ? 10 : 1);
}

// — La hoja —

/** El estado de la hoja que se dibuja: lo leído, lo que se escribió y no se aplicó, el campo que se escribe y su error. */
export interface EstadoHojaTecnica {
  lectura: LecturaTecnica;
  /** Lo escrito por campo (texto tal cual), aún sin aplicar. */
  pendientes: Partial<Record<CampoTecnico, string>>;
  editando: CampoTecnico | null;
  /** El campo fuera de rango y su aviso (T5). */
  mal: { campo: CampoTecnico; texto: string } | null;
  /** Con el dedo: se ve el teclado numérico propio. */
  tactil: boolean;
}

const NOMBRE_FILA = { posicion: 'Posición', giro: 'Giro', tamano: 'Tamaño', escala: 'Escala' } as const;
/** Qué sube o baja cada cifra (regla de `CLAUDE.md`). */
const QUE_LA_MUEVE: Record<'posicion' | 'giro' | 'tamano' | 'escala', string> = {
  posicion: 'La cambias tú: escribe el número, ↑ ↓ suman 1 mm (Mayús 10) o mueve el gizmo. Sube hacia la izquierda (X), arriba (Y) o adelante (Z).',
  giro: 'La cambias tú: escribe los grados, ↑ ↓ suman 0,1° (Mayús 1°) o gira con el anillo del gizmo.',
  tamano: 'La cambias tú: escribe la medida, ↑ ↓ suman 1 mm (Mayús 10) o estira con los cubos del gizmo. Más tamaño, más masa.',
  escala: 'Escala de todo el conjunto alrededor de su centro: más de 100 % lo agranda, menos lo achica (de 50 a 200 %). Vuelve a 100 % al aplicar.',
};

function htmlCampo(e: EstadoHojaTecnica, c: CampoTecnico): string {
  const { fila, eje } = partesCampo(c);
  const pend = e.pendientes[c];
  const texto = pend ?? textoDeCampo(e.lectura.valores, c);
  const clases = ['bl-campo', 'bl-tecnico__campo'];
  if (e.editando === c) clases.push('is-editando');
  if (e.mal?.campo === c) clases.push('is-mal');
  if (pend !== undefined && e.mal?.campo !== c) clases.push('is-cambiado');
  const u = unidadCampo(c);
  const letra = eje ? eje.toUpperCase() : '%';
  const etiqueta = `${NOMBRE_FILA[fila]}${eje ? ' ' + eje.toUpperCase() : ''} en ${u === '°' ? 'grados' : u === '%' ? 'por ciento' : 'milímetros'}`;
  return `<label class="bl-tecnico__eje"${eje ? ` data-eje="${eje}"` : ''} title="${escapar(QUE_LA_MUEVE[fila])}"><span class="bl-tecnico__letra" aria-hidden="true">${letra}</span><input type="text" inputmode="${e.tactil ? 'none' : 'decimal'}" autocomplete="off" spellcheck="false" class="${clases.join(' ')}"${eje ? ` data-eje="${eje}"` : ''} data-campo="${c}" data-prueba="tecnico-${c}" value="${escapar(texto)}" aria-label="${escapar(etiqueta)}"${e.mal?.campo === c ? ' aria-invalid="true"' : ''} /></label>`;
}

function htmlFila(e: EstadoHojaTecnica, fila: 'posicion' | 'giro' | 'tamano', campos: CampoTecnico[]): string {
  const u = fila === 'giro' ? '°' : 'mm';
  return `<div class="bl-tecnico__fila" data-fila="${fila}"><span class="bl-tecnico__nombre">${NOMBRE_FILA[fila]} <span class="bl-tecnico__unidad">${u}</span></span><div class="bl-tecnico__campos">${campos.map((c) => htmlCampo(e, c)).join('')}</div></div>`;
}

/** El teclado numérico propio (`.bl-tecnum`), con zonas de `--tecla-num` (56 px). */
export function htmlTecladoNumerico(): string {
  return `<div class="bl-tecnum" role="group" aria-label="Teclado numérico">${TECLAS_NUMERICAS.map((t) => `<button type="button" class="bl-boton bl-tecnum__tecla${t === 'aplicar' ? ' bl-boton--primario' : ''}" data-tecla="${t}" data-prueba="tecnum-${t}" aria-label="${escapar(ROTULO_TECLA[t][1])}">${escapar(ROTULO_TECLA[t][0])}</button>`).join('')}</div>`;
}

/** La línea de ayuda con las teclas (laptop). */
export const AYUDA_TECLAS_TECNICO = 'Tab campo siguiente · Intro aplica · ↑ ↓ ±1 (Mayús ±10) · Esc deja el valor que estaba';
export const NOTA_ORIGEN_TECNICO = 'Origen: X = 0 en el centro del vehículo, Y = 0 en el suelo. Un cambio = un paso de Deshacer.';

/** La placa del cambio que se escribe (T4), o null. */
export function placaDeEstado(e: EstadoHojaTecnica): string | null {
  const c = e.editando;
  if (!c || e.pendientes[c] === undefined || e.mal?.campo === c) return null;
  const n = leerCampo(c, e.pendientes[c]!);
  const antes = valorDeCampo(e.lectura.valores, c);
  if (n === null || antes === null) return null;
  const k = comprobarCampo(e.lectura, c, n);
  return k.ok && k.valor !== antes ? placaCambio(c, antes, k.valor) : null;
}

/** La hoja técnica entera (T2–T6), como HTML. Pura. */
export function htmlTecnico(e: EstadoHojaTecnica): string {
  const l = e.lectura;
  const titulo = `${l.nombre} · técnico`;
  const filas = [htmlFila(e, 'posicion', ['posicionX', 'posicionY', 'posicionZ']), htmlFila(e, 'giro', ['giroX', 'giroY', 'giroZ'])];
  if (l.tipo === 'pieza') {
    if (l.valores.tamanoMm) filas.push(htmlFila(e, 'tamano', ['tamanoX', 'tamanoY', 'tamanoZ']));
  } else {
    const paso = `${textoNumero(PASO_MOVER_GRUPO_POR_DEFECTO_M, 1)} m`;
    filas.push(
      `<div class="bl-tecnico__fila" data-fila="escala"><span class="bl-tecnico__nombre">Escala <span class="bl-tecnico__unidad">%</span></span><div class="bl-tecnico__campos bl-tecnico__campos--uno">${htmlCampo(e, 'escala')}<span class="bl-tecnico__dato" title="Cuánto se mueve el conjunto con las flechas y el gizmo; se cambia en «Más» · Mover de a">Mover de a <b>${paso}</b></span></div></div>`,
    );
  }
  const placa = placaDeEstado(e);
  const aviso = e.mal ? `<p class="bl-tecnico__aviso" role="alert" data-prueba="tecnico-aviso">${escapar(e.mal.texto)}</p>` : '';
  const sinTamano = l.tipo === 'pieza' && l.sinTamano ? `<p class="bl-tecnico__nota" data-prueba="tecnico-sin-tamano">${escapar(l.sinTamano)}</p>` : '';
  return `<div class="bl-hoja__cabeza bl-tecnico__cabeza"><h2 class="bl-hoja__titulo bl-tecnico__titulo">${escapar(titulo)}</h2><button type="button" class="bl-boton bl-hoja__cerrar bl-tecnico__cerrar" data-tec="cerrar" data-prueba="tecnico-cerrar" aria-label="Cerrar la hoja técnica (el modo sigue encendido)">✕</button></div>
${filas.join('')}
${sinTamano}${aviso}<p class="bl-tecnico__placa" aria-live="polite" data-prueba="tecnico-placa"${placa ? '' : ' hidden'}>${placa ? escapar(placa) : ''}</p>
<p class="bl-tecnico__nota">${escapar(NOTA_ORIGEN_TECNICO)}</p>
${e.tactil ? htmlTecladoNumerico() : `<p class="bl-tecnico__teclas">${escapar(AYUDA_TECLAS_TECNICO)}</p>`}`;
}

/** Los valores que pide lo escrito: lo leído con cada campo pendiente que vale (los que no son número o salen de rango no cuentan). Pura. */
export function valoresPedidos(e: Pick<EstadoHojaTecnica, 'lectura' | 'pendientes'>): { valores: ValoresTecnicos; error: { campo: CampoTecnico; texto: string } | null; avisos: string[] } {
  let valores = e.lectura.valores;
  let error: { campo: CampoTecnico; texto: string } | null = null;
  const avisos: string[] = [];
  for (const c of e.lectura.tipo === 'pieza' ? CAMPOS_PIEZA : CAMPOS_GRUPO) {
    const t = e.pendientes[c];
    if (t === undefined) continue;
    const n = leerCampo(c, t);
    if (n === null) {
      error ??= { campo: c, texto: `${NOMBRE_FILA[partesCampo(c).fila]}${partesCampo(c).eje ? ' ' + partesCampo(c).eje!.toUpperCase() : ''}: «${t}» no es un número.` };
      continue;
    }
    const k = comprobarCampo(e.lectura, c, n);
    if (!k.ok) {
      error ??= { campo: c, texto: k.texto };
      continue;
    }
    if (k.aviso) avisos.push(k.aviso);
    valores = conCampo(valores, c, k.valor);
  }
  return { valores, error, avisos };
}

/** Lo que la hoja avisa a quien la engancha (el cierre, en `src/main.ts`). Todo opcional. */
export interface OyentesTecnico {
  /** La vista previa (el grafo como quedaría, para el fantasma de la escena) o null al terminar. */
  alPrevia?(r: ResultadoTecnico | null): void;
  /** La placa del gizmo mientras se escribe («Z: 1 000 → 1 250 mm»), o null. */
  alPlaca?(texto: string | null): void;
  /** Lo aplicado (aviso) o por qué no se pudo (para la placa de avisos del taller). */
  alAviso?(texto: string, ok: boolean): void;
  /** Se encendió o se apagó el modo (para pintar el interruptor de «Más» y encender `f10.modoTecnico`). */
  alCambiarModo?(encendido: boolean): void;
}

/**
 * La hoja técnica en la página. `actualizar()` se llama cuando cambian lo elegido o el grafo (el cierre la engancha al oyente del modelo y de la selección).
 * Con el modo apagado, o sin nada elegido, no se ve (T1, T7).
 */
export class PanelTecnico {
  readonly raiz: HTMLElement;
  private encendidoAhora: boolean;
  private cerrada = false;
  private estado: EstadoHojaTecnica | null = null;
  /** La primera tecla del teclado numérico tras tocar un campo empieza de cero. */
  private nuevo = false;
  private firma = '';
  private soltarTeclas: () => void;
  private soltarPuntero: () => void;
  /** Con qué se tocó la página la última vez: la hoja abre con el teclado numérico si fue el dedo. */
  private ultimoTactil: boolean;

  constructor(
    contenedor: HTMLElement,
    private readonly editor: EditorTecnico,
    private readonly oyentes: OyentesTecnico = {},
    encendido = leerPreferenciaTecnico(),
  ) {
    this.encendidoAhora = encendido;
    this.raiz = document.createElement('section');
    this.raiz.className = 'bl-tecnico';
    this.raiz.setAttribute('aria-label', 'Modo técnico');
    this.raiz.dataset.prueba = 'tecnico';
    this.raiz.hidden = true;
    contenedor.appendChild(this.raiz);
    this.raiz.addEventListener('pointerdown', (ev) => this.alBajar(ev));
    this.raiz.addEventListener('click', (ev) => this.alClic(ev));
    this.raiz.addEventListener('input', (ev) => this.alEscribir(ev));
    this.raiz.addEventListener('focusin', (ev) => this.alEnfocar(ev));
    this.soltarTeclas = conectarTeclasTecnico(this.raiz, (b, campo) => this.pulsar(b, campo.dataset.campo as CampoTecnico));
    this.ultimoTactil = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
    const puntero = (ev: PointerEvent) => (this.ultimoTactil = ev.pointerType !== 'mouse');
    window.addEventListener('pointerdown', puntero, { capture: true });
    this.soltarPuntero = () => window.removeEventListener('pointerdown', puntero, { capture: true });
    this.actualizar();
  }

  get encendido(): boolean {
    return this.encendidoAhora;
  }

  get visible(): boolean {
    return !this.raiz.hidden;
  }

  /** Enciende o apaga el modo (el interruptor de «Más»); se recuerda. Encender vuelve a abrir la hoja. */
  fijarEncendido(si: boolean): void {
    this.encendidoAhora = si;
    this.cerrada = false;
    guardarPreferenciaTecnico(si);
    if (!si) this.descartar();
    this.oyentes.alCambiarModo?.(si);
    this.actualizar(true);
  }

  alternar(): void {
    this.fijarEncendido(!this.encendidoAhora);
  }

  /** Cambió lo elegido o el grafo: vuelve a leer. Lo escrito sin aplicar se descarta si cambió lo elegido. */
  actualizar(forzar = false): void {
    const l = this.encendidoAhora ? this.editor.lectura() : null;
    const firma = l ? JSON.stringify([l.tipo, l.piezas, l.valores]) : '';
    const misma = !!l && !!this.estado && JSON.stringify(this.estado.lectura.piezas) === JSON.stringify(l.piezas);
    if (!misma) this.cerrada = false;
    if (!l || this.cerrada) {
      if (this.estado) this.descartar();
      this.estado = null;
      this.firma = '';
      this.raiz.hidden = true;
      this.raiz.innerHTML = '';
      return;
    }
    if (!forzar && firma === this.firma) return;
    this.firma = firma;
    const tactil = this.estado?.tactil ?? this.ultimoTactil;
    const editando = misma ? (this.estado?.editando ?? null) : null;
    if (!misma && this.estado) this.descartar();
    this.estado = { lectura: l, pendientes: misma ? (this.estado?.pendientes ?? {}) : {}, editando, mal: null, tactil };
    this.dibujar();
  }

  /** ✕: cierra la hoja sin apagar el modo (vuelve al elegir otra cosa). */
  cerrar(): void {
    this.cerrada = true;
    this.actualizar(true);
  }

  destruir(): void {
    this.soltarTeclas();
    this.soltarPuntero();
    this.raiz.remove();
  }

  private campoEl(c: CampoTecnico): HTMLInputElement | null {
    return this.raiz.querySelector<HTMLInputElement>(`input[data-campo="${c}"]`);
  }

  private dibujar(): void {
    const e = this.estado;
    if (!e) return;
    const foco = e.editando;
    this.raiz.dataset.tipo = e.lectura.tipo;
    this.raiz.toggleAttribute('data-tactil', e.tactil);
    this.raiz.innerHTML = htmlTecnico(e);
    this.raiz.hidden = false;
    if (foco) {
      const el = this.campoEl(foco);
      if (el && document.activeElement !== el) el.focus({ preventScroll: true });
    }
  }

  /** Pone al día clases, aviso, placa y vista previa sin volver a dibujar (no se pierde el cursor). */
  private refrescar(): void {
    const e = this.estado;
    if (!e) return;
    const { valores, error, avisos } = valoresPedidos(e);
    e.mal = error;
    for (const el of this.raiz.querySelectorAll<HTMLInputElement>('input[data-campo]')) {
      const c = el.dataset.campo as CampoTecnico;
      el.classList.toggle('is-editando', e.editando === c);
      el.classList.toggle('is-mal', e.mal?.campo === c);
      el.classList.toggle('is-cambiado', e.pendientes[c] !== undefined && e.mal?.campo !== c);
      if (e.mal?.campo === c) el.setAttribute('aria-invalid', 'true');
      else el.removeAttribute('aria-invalid');
    }
    const viejo = this.raiz.querySelector('.bl-tecnico__aviso');
    viejo?.remove();
    const texto = e.mal?.texto ?? (avisos[0] || null);
    if (texto) {
      const p = document.createElement('p');
      p.className = `bl-tecnico__aviso${e.mal ? '' : ' bl-tecnico__aviso--leve'}`;
      p.setAttribute('role', e.mal ? 'alert' : 'status');
      p.dataset.prueba = 'tecnico-aviso';
      p.textContent = texto;
      this.raiz.querySelector('.bl-tecnico__placa')?.before(p);
    }
    const placa = placaDeEstado(e);
    const pl = this.raiz.querySelector<HTMLElement>('.bl-tecnico__placa');
    if (pl) {
      pl.hidden = !placa;
      pl.textContent = placa ?? '';
    }
    this.oyentes.alPlaca?.(placa);
    const hay = Object.keys(e.pendientes).length > 0;
    const r = hay && !error ? this.editor.previa(valores) : null;
    this.oyentes.alPrevia?.(r && r.ok && r.cambios.length ? r : null);
  }

  private descartar(): void {
    if (this.estado) this.estado.pendientes = {};
    this.oyentes.alPrevia?.(null);
    this.oyentes.alPlaca?.(null);
  }

  private alBajar(ev: PointerEvent): void {
    const t = ev.target as HTMLElement;
    const e = this.estado;
    if (!e) return;
    // Una tecla del teclado numérico no se lleva el foco del campo (así no se cierra lo que se escribe).
    if (t.closest('.bl-tecnum')) {
      ev.preventDefault();
      return;
    }
    const campo = t.closest<HTMLInputElement>('input[data-campo]');
    if (!campo) return;
    const tactil = ev.pointerType !== 'mouse';
    if (tactil !== e.tactil) {
      // Con el dedo, el campo no abre el teclado del sistema (tapaba media escena en el iPad vertical): sale el propio. El inputmode cambia ya (antes del foco);
      // el teclado numérico entra después del toque: si la hoja crece bajo el dedo, el clic caería en otra tecla.
      e.tactil = tactil;
      for (const el of this.raiz.querySelectorAll<HTMLInputElement>('input[data-campo]')) el.inputMode = tactil ? 'none' : 'decimal';
      setTimeout(() => this.ponerPie(), 60);
    }
  }

  /** El pie de la hoja según cómo se escribe: el teclado numérico (dedo) o la ayuda de las teclas. */
  private ponerPie(): void {
    const e = this.estado;
    if (!e) return;
    this.raiz.toggleAttribute('data-tactil', e.tactil);
    const pie = this.raiz.querySelector('.bl-tecnum, .bl-tecnico__teclas');
    const quiere = e.tactil ? 'bl-tecnum' : 'bl-tecnico__teclas';
    if (pie && !pie.classList.contains(quiere)) pie.outerHTML = e.tactil ? htmlTecladoNumerico() : `<p class="bl-tecnico__teclas">${escapar(AYUDA_TECLAS_TECNICO)}</p>`;
  }

  private alEnfocar(ev: FocusEvent): void {
    const el = (ev.target as HTMLElement).closest<HTMLInputElement>('input[data-campo]');
    if (!el || !this.estado) return;
    const c = el.dataset.campo as CampoTecnico;
    // Volver al mismo campo (tras una tecla del teclado numérico) no empieza de cero.
    if (this.estado.editando !== c) this.nuevo = true;
    this.estado.editando = c;
    if (!this.estado.tactil) el.select();
    this.refrescar();
  }

  private alEscribir(ev: Event): void {
    const el = (ev.target as HTMLElement).closest<HTMLInputElement>('input[data-campo]');
    if (!el || !this.estado) return;
    const c = el.dataset.campo as CampoTecnico;
    this.nuevo = false;
    this.ponerTexto(c, el.value, false);
  }

  private ponerTexto(c: CampoTecnico, texto: string, escribirEnCampo = true): void {
    const e = this.estado!;
    const original = textoDeCampo(e.lectura.valores, c);
    const n = leerCampo(c, texto);
    if (texto === original || (n !== null && n === valorDeCampo(e.lectura.valores, c) && texto.replace(/\s/g, '') === original.replace(/[\s ]/g, ''))) delete e.pendientes[c];
    else e.pendientes[c] = texto;
    e.editando = c;
    if (escribirEnCampo) {
      const el = this.campoEl(c);
      if (el) el.value = texto;
    }
    this.refrescar();
  }

  private alClic(ev: MouseEvent): void {
    const t = ev.target as HTMLElement;
    const b = t.closest<HTMLButtonElement>('button');
    if (!b) return;
    if (b.dataset.tec === 'cerrar') return this.cerrar();
    const tecla = b.dataset.tecla as TeclaNumerica | undefined;
    if (!tecla || !this.estado) return;
    const c = this.estado.editando ?? (this.estado.lectura.tipo === 'pieza' ? CAMPOS_PIEZA : CAMPOS_GRUPO)[0]!;
    if (tecla === 'aplicar') return void this.pulsar('tecnicoAplicar', c);
    if (tecla === 'mas1' || tecla === 'menos1') return void this.pulsar(tecla === 'mas1' ? 'tecnicoSubir' : 'tecnicoBajar', c);
    const el = this.campoEl(c);
    const texto = teclearNumero(el?.value ?? '', tecla, this.nuevo);
    this.nuevo = false;
    this.ponerTexto(c, texto);
    el?.focus({ preventScroll: true });
  }

  /** Un botón del modo técnico (de `src/entrada/` o del teclado numérico) sobre el campo `c`. */
  pulsar(b: BotonTecnico, c: CampoTecnico): void {
    const e = this.estado;
    if (!e) return;
    const campos = [...this.raiz.querySelectorAll<HTMLInputElement>('input[data-campo]')].map((x) => x.dataset.campo as CampoTecnico);
    if (b === 'tecnicoCampoSiguiente' || b === 'tecnicoCampoAnterior') {
      const i = campos.indexOf(c);
      const sig = campos[(i + (b === 'tecnicoCampoSiguiente' ? 1 : -1) + campos.length) % campos.length]!;
      this.campoEl(sig)?.focus({ preventScroll: true });
      return;
    }
    if (b === 'subirNivel') {
      // Esc: deja el valor que estaba en este campo; si no había nada escrito, suelta el campo.
      if (e.pendientes[c] !== undefined) {
        delete e.pendientes[c];
        const el = this.campoEl(c);
        if (el) el.value = textoDeCampo(e.lectura.valores, c);
        this.refrescar();
      } else {
        e.editando = null;
        this.campoEl(c)?.blur();
        this.refrescar();
      }
      return;
    }
    if (b === 'tecnicoAplicar') return this.aplicar();
    const signo = b === 'tecnicoSubir' || b === 'tecnicoSubir10' ? 1 : -1;
    const actual = leerCampo(c, e.pendientes[c] ?? textoDeCampo(e.lectura.valores, c)) ?? valorDeCampo(e.lectura.valores, c) ?? 0;
    const giro = partesCampo(c).fila === 'giro';
    const nuevo = Math.round((actual + signo * pasoDeCampo(c, b === 'tecnicoSubir10' || b === 'tecnicoBajar10')) * 10) / 10;
    this.nuevo = false;
    this.ponerTexto(c, textoNumero(nuevo, giro ? 1 : 0));
  }

  /** Intro o «Aplicar»: todo lo escrito, como un solo paso de deshacer. Lo que no vale no se aplica y lo dice. */
  aplicar(): void {
    const e = this.estado;
    if (!e) return;
    const { valores, error } = valoresPedidos(e);
    if (error) {
      e.mal = error;
      this.refrescar();
      this.oyentes.alAviso?.(error.texto, false);
      return;
    }
    if (!Object.keys(e.pendientes).length) return;
    const r = this.editor.aplicar(valores);
    if (!r.ok) {
      this.oyentes.alAviso?.(r.motivo, false);
      e.mal = { campo: e.editando ?? (Object.keys(e.pendientes)[0] as CampoTecnico), texto: r.motivo };
      this.dibujarConError(e.mal);
      return;
    }
    // El oyente del modelo pudo volver a dibujar durante `aplicar` (otro objeto de estado): se limpia el de ahora.
    e.pendientes = {};
    if (this.estado) this.estado.pendientes = {};
    this.nuevo = true;
    this.oyentes.alPrevia?.(null);
    this.oyentes.alPlaca?.(null);
    if (r.aviso) this.oyentes.alAviso?.(r.aviso, true);
    this.actualizar(true);
  }

  private dibujarConError(mal: { campo: CampoTecnico; texto: string }): void {
    this.refrescar();
    const e = this.estado!;
    e.mal = mal;
    const el = this.campoEl(mal.campo);
    el?.classList.add('is-mal');
    el?.setAttribute('aria-invalid', 'true');
    this.raiz.querySelector('.bl-tecnico__aviso')?.remove();
    const p = document.createElement('p');
    p.className = 'bl-tecnico__aviso';
    p.setAttribute('role', 'alert');
    p.dataset.prueba = 'tecnico-aviso';
    p.textContent = mal.texto;
    this.raiz.querySelector('.bl-tecnico__placa')?.before(p);
  }
}
