// Nodo `interfaz-informacion` (F13, BL-T13-CIERRE-A, contrato visual `Clima.md` y `Agua.md` W1/W2): el botón «Clima y terreno» del HUD de la prueba y su hoja
// con tres pestañas (Clima · Oleaje · Terreno). Elige en marcha y no guarda nada (D-120): la sesión la lleva el arranque (`arranque/clima.ts`).
import './clima.css';
import type { Cifra } from '../contratos/stats';
import type { EstadoClima, Oleaje, SesionClima, TipoClima } from '../contratos/clima';
import { OLEAJE_ALTURA_MAX_M, OLEAJE_CALMA, OLEAJE_LONGITUD_MAX_M, OLEAJE_LONGITUD_MIN_M, OLEAJE_PERALTE_DIVISOR } from '../contratos/clima';
import { factorDelClima } from '../clima/factores';
import { EVENTO_ABRIR_CLIMA } from '../contratos/entrada';

export type PestanaClima = 'clima' | 'oleaje' | 'terreno';

/** Un terreno de la lista (`Clima.md`, pestaña Terreno). `agua`: null en los secos; «calmo» u «oleaje» en Lago y Mar. */
export interface TerrenoClima {
  id: string;
  nombre: string;
  agua: 'calmo' | 'oleaje' | null;
}

export interface OpcionesClimaUI {
  sesion(): SesionClima;
  /** El id del terreno de la prueba ahora. */
  terreno(): string;
  terrenos: readonly TerrenoClima[];
  alCambiarClima(s: SesionClima): void;
  alCambiarTerreno(id: string): void;
}

const ICONO: Record<TipoClima, string> = { seco: '☀', lluvia: '☂', nieve: '❄' };
const NOMBRE: Record<TipoClima, string> = { seco: 'Seco', lluvia: 'Lluvia', nieve: 'Nieve' };

/**
 * Los preparados del oleaje (`Clima.md`, pestaña Oleaje). Calma = 0 m. TODO(spec): Marejada y Temporal no tienen cifras en el diseño; Marejada sale de la fila K6
 * (1,2 m, 25 m, 45°) y Temporal es una propuesta (2,5 m, 40 m, 0°), dentro del tope altura ≤ largo ÷ 7.
 */
export const PREPARADOS_OLEAJE: readonly { id: string; nombre: string; oleaje: Oleaje }[] = [
  { id: 'calma', nombre: 'Calma', oleaje: OLEAJE_CALMA },
  { id: 'marejada', nombre: 'Marejada', oleaje: { alturaM: 1.2, longitudM: 25, direccionGrados: 45 } },
  { id: 'temporal', nombre: 'Temporal', oleaje: { alturaM: 2.5, longitudM: 40, direccionGrados: 0 } },
];

const coma = (x: number, d: number) => x.toFixed(d).replace('.', ',');

/** El multiplicador como sale en la pantalla: «×0,71», o «—» si la cifra falta. Pura. */
export function textoFactor(c: Cifra): string {
  return c.valor === null ? '—' : `×${coma(c.valor, c.valor === 1 ? 1 : 2)}`;
}

/** Lo que dice el botón del HUD: ícono, clima y factor de agarre («☂ Lluvia ×0,71»), y en el Mar con olas «· ola 0,8 m». Pura. */
export function textoBotonClima(s: SesionClima, conOleaje: boolean): string {
  const f = factorDelClima(s.clima);
  const ola = conOleaje && s.oleaje.alturaM > 0 ? ` · ola ${coma(s.oleaje.alturaM, 1)} m` : '';
  return `${ICONO[s.clima.tipo]} ${NOMBRE[s.clima.tipo]} ${textoFactor(f.agarre)}${ola}`;
}

/**
 * El oleaje dentro de sus topes (D-123): longitud 5–60 m, altura 0–3 m y nunca más del largo ÷ 7 (más alto, la ola rompe); dirección en 0–359°.
 * `recortada`: la altura que se pidió pasaba el tope del largo (la hoja lo dice con la línea `warn`). Pura.
 */
export function oleajeAcotado(o: Oleaje): { oleaje: Oleaje; recortada: boolean } {
  const longitudM = Math.min(OLEAJE_LONGITUD_MAX_M, Math.max(OLEAJE_LONGITUD_MIN_M, o.longitudM));
  const tope = Math.min(OLEAJE_ALTURA_MAX_M, longitudM / OLEAJE_PERALTE_DIVISOR);
  const pedida = Math.max(0, o.alturaM);
  const alturaM = Math.min(tope, pedida);
  const direccionGrados = ((Math.round(o.direccionGrados) % 360) + 360) % 360;
  return { oleaje: { alturaM: Math.round(alturaM * 100) / 100, longitudM, direccionGrados }, recortada: pedida > tope + 1e-9 };
}

/** ¿Cuántas veces se alarga la frenada? 1 ÷ el agarre (μ·g frena; con menos μ, más metros). null sin cifra. Pura. */
export function vecesFrenada(c: Cifra): number | null {
  return c.valor === null || c.valor <= 0 ? null : 1 / c.valor;
}

/**
 * BL-T13-ARREGLOS (BL-F13-VIVO 6): el paso de una flecha en una lista: −1 o +1, o 0 si esa flecha no la mueve (↑ ↓ en una lista vertical; ← → en las pestañas).
 * Pura.
 */
export function pasoDeFlecha(tecla: string, orientacion: 'vertical' | 'horizontal' | null): -1 | 0 | 1 {
  if (orientacion === 'vertical') return tecla === 'ArrowDown' ? 1 : tecla === 'ArrowUp' ? -1 : 0;
  if (orientacion === 'horizontal') return tecla === 'ArrowRight' ? 1 : tecla === 'ArrowLeft' ? -1 : 0;
  return 0;
}

/** El índice siguiente en una lista de `n`, sin dar la vuelta (en el borde se queda). −1 (no está) va al primero. Pura. */
export function siguienteIndice(i: number, paso: number, n: number): number {
  if (n <= 0) return -1;
  if (i < 0) return 0;
  return Math.min(n - 1, Math.max(0, i + paso));
}

/** Sin tildes y en minúsculas, para comparar la primera letra («Ñ» queda «n»). */
const sinTilde = (x: string) => x.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/**
 * BL-T13-ARREGLOS: el índice del nombre siguiente a `desde` (dando la vuelta) que empieza con `letra`, sin contar tildes ni mayúsculas; −1 si ninguno. Pura.
 */
export function siguientePorLetra(nombres: readonly string[], desde: number, letra: string): number {
  const l = sinTilde(letra);
  for (let k = 1; k <= nombres.length; k++) {
    const i = (desde + k + nombres.length) % nombres.length;
    if (sinTilde(nombres[i] ?? '').startsWith(l)) return i;
  }
  return -1;
}

export class ClimaUI {
  readonly boton: HTMLButtonElement;
  readonly hoja: HTMLElement;
  private pestana: PestanaClima = 'clima';
  private recortada = false;
  private cargando = false;

  constructor(
    private readonly raiz: HTMLElement,
    private readonly op: OpcionesClimaUI,
  ) {
    this.boton = document.createElement('button');
    this.boton.type = 'button';
    this.boton.className = 'bl-boton bl-hud__boton bl-clima';
    this.boton.dataset.prueba = 'clima';
    this.boton.setAttribute('aria-expanded', 'false');
    this.boton.setAttribute('aria-haspopup', 'dialog');
    this.boton.title = 'Clima y terreno: lluvia, nieve, oleaje y Lago o Mar (en marcha, sin guardar)';
    this.boton.hidden = true;
    this.boton.addEventListener('click', () => this.abrir(!this.abierta));

    this.hoja = document.createElement('section');
    this.hoja.className = 'bl-hoja-clima';
    this.hoja.dataset.prueba = 'hoja-clima';
    this.hoja.setAttribute('role', 'dialog');
    this.hoja.setAttribute('aria-label', 'Clima y terreno');
    this.hoja.hidden = true;
    this.raiz.appendChild(this.hoja);
    this.hoja.addEventListener('click', (e) => this.alTocar(e));
    this.hoja.addEventListener('input', (e) => this.alDeslizar(e));
    // F13 (BL-T13-CIERRE-B, BL-P11): N en la prueba abre o cierra la hoja (la entrada lo avisa con `EVENTO_ABRIR_CLIMA`); en el taller el botón no está y no hace nada.
    document.addEventListener(EVENTO_ABRIR_CLIMA, () => {
      if (this.boton.hidden) return;
      const abrir = !this.abierta;
      this.abrir(abrir);
      if (!abrir) this.boton.focus();
    });
    this.hoja.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        this.abrir(false);
        this.boton.focus();
        return;
      }
      // BL-T13-ARREGLOS (BL-F13-VIVO 6): ↑ ↓ recorren la lista de terrenos; ← → pasan de pestaña (y la abren) en la fila de pestañas. Intro elige, como siempre.
      const t = e.target as HTMLElement;
      // Escribir una letra en la lista salta al terreno siguiente que empieza con ella («L» → Lago), como en una lista del sistema.
      if (t.dataset.terreno && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && /\p{L}/u.test(e.key)) {
        const lista = [...this.hoja.querySelectorAll<HTMLElement>('[data-terreno-lista] [data-terreno]')];
        const nombres = lista.map((b) => this.op.terrenos.find((x) => x.id === b.dataset.terreno)?.nombre ?? '');
        const i = siguientePorLetra(nombres, lista.indexOf(t), e.key);
        if (i >= 0) {
          e.preventDefault();
          e.stopPropagation();
          lista[i]?.focus();
        }
        return;
      }
      const paso = pasoDeFlecha(e.key, t.dataset.tab ? 'horizontal' : t.dataset.terreno ? 'vertical' : null);
      if (paso === 0) return;
      e.preventDefault();
      e.stopPropagation();
      if (t.dataset.terreno) {
        const lista = [...this.hoja.querySelectorAll<HTMLElement>('[data-terreno-lista] [data-terreno]')];
        lista[siguienteIndice(lista.indexOf(t), paso, lista.length)]?.focus();
        return;
      }
      const tabs = [...this.hoja.querySelectorAll<HTMLElement>('[role=tab]')].filter((x) => x.getAttribute('aria-disabled') !== 'true');
      const destino = tabs[siguienteIndice(tabs.indexOf(t), paso, tabs.length)];
      if (destino && destino !== t) destino.click();
    });
  }

  /** Muestra el botón (en la prueba) o lo esconde con la hoja (en el taller). Lo pone a la izquierda de Capas, o antes de ⟲ si Capas no está en el HUD. */
  mostrar(si: boolean): void {
    this.boton.hidden = !si;
    if (!si) {
      this.abrir(false);
      return;
    }
    const hud = this.raiz.querySelector<HTMLElement>('.bl-hud');
    const capas = hud?.querySelector<HTMLElement>('.bl-capas');
    const fila = hud?.querySelector<HTMLElement>('.bl-hud__fila');
    if (capas?.parentElement) capas.parentElement.insertBefore(this.boton, capas);
    else if (fila) fila.insertBefore(this.boton, fila.querySelector('[data-accion="reiniciar"]'));
    this.cargando = false;
    this.pintar();
  }

  abrir(si: boolean): void {
    this.hoja.hidden = !si;
    this.boton.setAttribute('aria-expanded', String(si));
    this.boton.classList.toggle('bl-clima--abierto', si);
    if (si) {
      this.pintar();
      this.colocar();
      this.hoja.querySelector<HTMLElement>('[role=tab][aria-selected=true]')?.focus();
    }
  }

  /**
   * BL-T13-ARREGLOS (BL-F13-VIVO 1): la hoja va bajo el HUD de la prueba (como la banda de avisos), para no tapar ◀ Taller ni sus cifras: en 1280 px el HUD
   * llega hasta la columna de la derecha. El alto del HUD cambia con la clase y sus avisos, así que se mide al abrir. Sin HUD a la vista, queda en su sitio del CSS.
   */
  colocar(): void {
    const hud = this.raiz.querySelector<HTMLElement>('[data-prueba="hud"]');
    const padre = this.hoja.offsetParent as HTMLElement | null;
    const r = hud && !hud.hidden ? hud.getBoundingClientRect() : null;
    if (!r || r.height <= 0 || !padre) {
      this.hoja.style.removeProperty('top');
      this.hoja.style.removeProperty('max-height');
      return;
    }
    const p = padre.getBoundingClientRect();
    const arriba = Math.round(r.bottom - p.top + 8);
    this.hoja.style.top = `${arriba}px`;
    this.hoja.style.maxHeight = `${Math.max(160, Math.round(p.height - arriba - 8))}px`;
  }

  get abierta(): boolean {
    return !this.hoja.hidden;
  }

  /** El terreno elegido tiene oleaje (el Mar): la pestaña Oleaje se puede usar. */
  private conOleaje(): boolean {
    return this.op.terrenos.find((t) => t.id === this.op.terreno())?.agua === 'oleaje';
  }

  /** Vuelve a dibujar el botón y la hoja con la sesión de ahora. */
  pintar(): void {
    const s = this.op.sesion();
    const mar = this.conOleaje();
    this.boton.textContent = textoBotonClima(s, mar);
    this.boton.dataset.clima = s.clima.tipo;
    this.boton.setAttribute('aria-label', `Clima y terreno: ${this.boton.textContent}`);
    this.hoja.dataset.clima = s.clima.tipo;
    this.hoja.dataset.terreno = this.op.terreno();
    if (this.hoja.hidden) return;
    if (this.pestana === 'oleaje' && !mar) this.pestana = 'clima';
    const terreno = this.op.terrenos.find((t) => t.id === this.op.terreno());
    const tab = (id: PestanaClima, nombre: string, deshabilitada = false) =>
      `<button type="button" role="tab" class="bl-hoja-clima__tab" data-tab="${id}" aria-selected="${this.pestana === id}" aria-disabled="${deshabilitada}">${nombre}</button>`;
    this.hoja.innerHTML = `
      <header class="bl-hoja-clima__cabeza">
        <h3 class="bl-hoja-clima__titulo">Clima y terreno</h3>
        <p class="bl-hoja-clima__sub">${terreno?.nombre ?? '—'} · en marcha, sin guardar</p>
        <button type="button" class="bl-boton bl-hoja-clima__cerrar" data-cerrar aria-label="Cerrar Clima y terreno">✕</button>
      </header>
      <div role="tablist" class="bl-hoja-clima__tabs" aria-label="Clima, oleaje o terreno">${tab('clima', 'Clima')}${tab('oleaje', 'Oleaje', !mar)}${tab('terreno', 'Terreno')}</div>
      <div class="bl-hoja-clima__cuerpo" role="tabpanel">${this.pestana === 'clima' ? this.htmlClima(s.clima) : this.pestana === 'oleaje' ? this.htmlOleaje(s.oleaje) : this.htmlTerreno()}</div>
      <p class="bl-hoja-clima__teclas">Tab recorre · ← → cambian el valor o la pestaña · ↑ ↓ o su letra eligen el terreno · Esc cierra</p>`;
  }

  private htmlClima(c: EstadoClima): string {
    const f = factorDelClima(c);
    const seg = (t: TipoClima) =>
      `<button type="button" role="radio" class="bl-hoja-clima__opcion" data-elegir-clima="${t}" aria-checked="${c.tipo === t}"><span aria-hidden="true">${ICONO[t]}</span> ${NOMBRE[t]}</button>`;
    const pct = Math.round(c.intensidad * 100);
    const cifra = (x: Cifra, nombre: string, que: string) =>
      x.valor === null
        ? `<p class="bl-cifra bl-cifra--sin"><span class="bl-cifra__nombre">${nombre}</span> <span class="bl-cifra__valor">—</span><span class="bl-cifra__que">Sin dato: ${x.motivo ?? 'sin cifra'}. Las ruedas agarran como en Seco.</span></p>`
        : `<p class="bl-cifra"><span class="bl-cifra__nombre">${nombre}</span> <span class="bl-cifra__valor" data-prueba="factor-${nombre === 'Agarre' ? 'agarre' : 'suelo'}">${textoFactor(x)}</span><span class="bl-cifra__que">${que}</span></p>`;
    const veces = vecesFrenada(f.agarre);
    return `
      <div role="radiogroup" class="bl-hoja-clima__segmentado" aria-label="Clima">${seg('seco')}${seg('lluvia')}${seg('nieve')}</div>
      <label class="bl-hoja-clima__barra${c.tipo === 'seco' ? ' bl-hoja-clima__barra--apagada' : ''}">Intensidad <output>${c.tipo === 'seco' ? '—' : `${pct} %`}</output>
        <input type="range" min="0" max="100" step="10" value="${pct}" data-deslizar="intensidad" ${c.tipo === 'seco' ? 'disabled' : ''} aria-label="Intensidad del clima, en %" /></label>
      ${c.tipo === 'seco' ? '<p class="bl-hoja-clima__ayuda">Seco no tiene intensidad: el agarre es el de siempre.</p>' : ''}
      ${cifra(f.agarre, 'Agarre', 'Multiplica el agarre de las ruedas. Baja con lluvia y más con nieve; sube con Seco. Con más intensidad, baja más.')}
      ${cifra(f.friccion, 'Con el suelo', 'Multiplica la fricción con el suelo y los objetos del mundo, igual que el agarre.')}
      <p class="bl-hoja-clima__ayuda">${c.tipo === 'seco' || veces === null ? '' : `Frena y gira con menos agarre: la frenada se alarga ≈ ${coma(veces, 1)} veces. `}No se guarda en el plano: dura mientras pruebas en esta pestaña.</p>`;
  }

  private htmlOleaje(o: Oleaje): string {
    const preparado = PREPARADOS_OLEAJE.find((p) => p.oleaje.alturaM === o.alturaM && p.oleaje.longitudM === o.longitudM && p.oleaje.direccionGrados === o.direccionGrados);
    const barra = (id: string, nombre: string, valor: string, min: number, max: number, paso: number, v: number) =>
      `<label class="bl-hoja-clima__barra">${nombre} <output>${valor}</output><input type="range" min="${min}" max="${max}" step="${paso}" value="${v}" data-deslizar="${id}" aria-label="${nombre}" /></label>`;
    return `
      <div class="bl-hoja-clima__segmentado" role="group" aria-label="Preparados">${PREPARADOS_OLEAJE.map(
        (p) => `<button type="button" class="bl-hoja-clima__opcion" data-preparado="${p.id}" aria-pressed="${!this.recortada && preparado?.id === p.id}">${p.nombre}</button>`,
      ).join('')}</div>
      ${barra('altura', 'Altura', `${coma(o.alturaM, 1)} m`, 0, OLEAJE_ALTURA_MAX_M, 0.1, o.alturaM)}
      ${
        this.recortada
          ? `<p class="bl-hoja-clima__ayuda bl-hoja-clima__ayuda--warn"><strong>Altura recortada a ${coma(o.alturaM, 1)} m.</strong> Con olas de ${coma(o.longitudM, 0)} m de largo, más alto la ola rompe: el tope es el largo ÷ 7. Alarga las olas para subirla.</p>`
          : ''
      }
      ${barra('longitud', 'Longitud', `${coma(o.longitudM, 0)} m`, OLEAJE_LONGITUD_MIN_M, OLEAJE_LONGITUD_MAX_M, 1, o.longitudM)}
      <div class="bl-hoja-clima__fila">${barra('direccion', 'Dirección', `${o.direccionGrados}°`, 0, 345, 15, o.direccionGrados)}
        <span class="bl-rosa" aria-hidden="true"><span class="bl-rosa__flecha" style="transform: rotate(${o.direccionGrados}deg)"></span></span></div>
      <p class="bl-hoja-clima__ayuda">Las olas mueven el barco: suben con la altura; con olas más largas se mece más lento. Calma = 0 m.</p>`;
  }

  private htmlTerreno(): string {
    const actual = this.op.terreno();
    return `
      <ul class="bl-hoja-clima__lista" data-terreno-lista>${this.op.terrenos
        .map(
          (t) =>
            `<li><button type="button" class="bl-hoja-clima__terreno" data-terreno="${t.id}" aria-pressed="${t.id === actual}">${t.nombre}${t.agua ? `<span class="bl-hoja-clima__nota">con agua · ${t.agua}</span>` : ''}</button></li>`,
        )
        .join('')}</ul>
      ${this.cargando ? '<p class="bl-placa--carga" data-terreno-estado="carga">Preparando el terreno… la prueba empieza en su salida.</p>' : ''}
      <p class="bl-hoja-clima__ayuda">Cambiar de terreno reinicia la prueba en su salida. El clima se queda. «Mis escenarios» no tiene Lago ni Mar.</p>`;
  }

  private alTocar(e: Event): void {
    const t = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!t) return;
    const s = this.op.sesion();
    if (t.hasAttribute('data-cerrar')) {
      this.abrir(false);
      this.boton.focus();
    } else if (t.dataset.tab) {
      if (t.getAttribute('aria-disabled') === 'true') {
        this.avisarSinOleaje();
        return;
      }
      this.pestana = t.dataset.tab as PestanaClima;
      this.pintar();
      this.hoja.querySelector<HTMLElement>(`[data-tab="${this.pestana}"]`)?.focus();
    } else if (t.dataset.elegirClima) {
      const tipo = t.dataset.elegirClima as TipoClima;
      // Al pasar de Seco a lluvia o nieve, empieza al 60 % (como la lámina); entre lluvia y nieve, la intensidad se queda.
      const intensidad = tipo === 'seco' ? 0 : s.clima.tipo === 'seco' ? 0.6 : s.clima.intensidad;
      this.cambiar({ ...s, clima: { tipo, intensidad } }, `[data-elegir-clima="${tipo}"]`);
    } else if (t.dataset.preparado) {
      const p = PREPARADOS_OLEAJE.find((x) => x.id === t.dataset.preparado);
      this.recortada = false;
      if (p) this.cambiar({ ...s, oleaje: { ...p.oleaje } }, `[data-preparado="${p.id}"]`);
    } else if (t.dataset.terreno && t.dataset.terreno !== this.op.terreno()) {
      this.cargando = true;
      this.pintar();
      this.op.alCambiarTerreno(t.dataset.terreno);
      this.cargando = false;
      this.pintar();
      this.hoja.querySelector<HTMLElement>(`[data-terreno="${t.dataset.terreno}"]`)?.focus();
    }
  }

  private alDeslizar(e: Event): void {
    const t = e.target as HTMLInputElement;
    const id = t.dataset.deslizar;
    if (!id) return;
    const v = Number(t.value);
    const s = this.op.sesion();
    if (id === 'intensidad') return this.cambiar({ ...s, clima: { ...s.clima, intensidad: Math.min(1, Math.max(0, v / 100)) } }, '[data-deslizar="intensidad"]');
    const pedido: Oleaje = { ...s.oleaje, ...(id === 'altura' ? { alturaM: v } : id === 'longitud' ? { longitudM: v } : { direccionGrados: v }) };
    const r = oleajeAcotado(pedido);
    this.recortada = r.recortada;
    this.cambiar({ ...s, oleaje: r.oleaje }, `[data-deslizar="${id}"]`);
  }

  private cambiar(s: SesionClima, foco: string): void {
    this.op.alCambiarClima(s);
    this.pintar();
    this.hoja.querySelector<HTMLElement>(foco)?.focus();
  }

  private avisarSinOleaje(): void {
    const cuerpo = this.hoja.querySelector('.bl-hoja-clima__cuerpo');
    if (!cuerpo || cuerpo.querySelector('[data-sin-oleaje]')) return;
    cuerpo.insertAdjacentHTML(
      'afterbegin',
      '<p class="bl-hoja-clima__ayuda bl-hoja-clima__ayuda--warn" data-sin-oleaje><strong>El oleaje es solo del Mar.</strong> El Lago está calmo y los terrenos secos no tienen agua. Elige «Mar» en Terreno.</p>',
    );
  }
}

/**
 * BL-T13-ARREGLOS: una cifra como la escribe la pantalla: coma decimal, espacio de miles (desde 5 cifras, como el resto del juego) y el signo menos tipográfico
 * («−4 793»). Pura.
 */
export function numeroConSigno(x: number, decimales = 0): string {
  const [ent, dec] = Math.abs(x).toFixed(decimales).split('.');
  const entero = ent!.length <= 4 ? ent! : ent!.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const negativo = x < 0 && Number((Math.abs(x)).toFixed(decimales)) !== 0;
  return `${negativo ? '−' : ''}${entero}${dec ? `,${dec}` : ''}`;
}

/** F13 (`Agua.md` W8–W10): la línea «En el agua ≈» de las stats del taller, con la palabra Flota / Se hunde y sus cifras. Vacío sin piezas (W12). */
export function htmlEnElAgua(flota: boolean | null, cifras: readonly Cifra[], motivo?: string): string {
  const palabra = flota === true ? '✓ Flota' : flota === false ? '✕ Se hunde' : '—';
  const estado = flota === true ? 'si' : flota === false ? 'no' : 'sin';
  const fila = (c: Cifra) =>
    `<p class="bl-cifra bl-stats__fila${c.valor === null ? ' bl-cifra--sin' : ''}" title="${c.queLaMueve}"><span class="bl-cifra__nombre">${c.nombre}</span> <span class="bl-cifra__valor">${
      c.valor === null ? '—' : `≈ ${numeroConSigno(c.valor, c.decimales)} ${c.unidad}`
    }</span>${c.valor === null && c.motivo ? `<span class="bl-cifra__que">${c.motivo}</span>` : `<span class="bl-cifra__que">${c.queLaMueve}</span>`}</p>`;
  return `<section class="bl-en-agua" data-prueba="en-el-agua" aria-label="En el agua">
    <p class="bl-en-agua__titulo">En el agua ≈ <span class="bl-flota" data-flota="${estado}">${palabra}</span></p>
    ${flota === null && motivo ? `<p class="bl-hoja-clima__ayuda">${motivo}</p>` : ''}${cifras.map(fila).join('')}</section>`;
}

/**
 * BL-T13-ARREGLOS (BL-F13-VIVO 7, `Agua.md` W3–W5, `Helice.md` HE5): la placa del agua en la prueba, dentro del HUD bajo sus cifras (así la banda de avisos,
 * que se mide bajo el HUD, nunca la tapa). Dos líneas: el agua («A flote · calado ≈ 0,32 m · escora 2°») y la hélice («Hélice · 1 200 rpm · empuje 380 N»).
 * Cada una con qué mueve sus cifras en su `title`. `mostrar(null, null)` la esconde.
 */
export class PlacaAgua {
  readonly el: HTMLElement;
  private readonly agua: HTMLElement;
  private readonly helice: HTMLElement;

  constructor(
    private readonly raiz: HTMLElement,
    queMueveAgua: string,
    queMueveHelice: string,
  ) {
    this.el = document.createElement('div');
    this.el.className = 'bl-placa-agua';
    this.el.dataset.prueba = 'placa-agua';
    this.el.setAttribute('role', 'status');
    this.el.hidden = true;
    this.agua = document.createElement('p');
    this.agua.className = 'bl-placa-agua__linea';
    this.agua.dataset.prueba = 'placa-agua-texto';
    this.agua.title = queMueveAgua;
    this.helice = document.createElement('p');
    this.helice.className = 'bl-placa-agua__linea';
    this.helice.dataset.prueba = 'placa-helice-prueba';
    this.helice.title = queMueveHelice;
    this.el.append(this.agua, this.helice);
  }

  mostrar(agua: string | null, helice: string | null): void {
    if (!agua && !helice) {
      this.el.hidden = true;
      return;
    }
    const hud = this.raiz.querySelector<HTMLElement>('.bl-hud');
    if (hud && this.el.parentElement !== hud) hud.appendChild(this.el);
    if (this.agua.textContent !== (agua ?? '')) this.agua.textContent = agua ?? '';
    if (this.helice.textContent !== (helice ?? '')) this.helice.textContent = helice ?? '';
    this.agua.hidden = !agua;
    this.helice.hidden = !helice;
    this.el.hidden = false;
  }
}
