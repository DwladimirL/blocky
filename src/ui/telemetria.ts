// Nodo `interfaz-informacion` (BL-MJ-9): el panel plegable de telemetría. Líneas por variable en un `<canvas>` (sin bibliotecas), eje de tiempo en s, cursor
// que lee los valores con su unidad (con el dedo o el ratón sobre la gráfica, o con el deslizador y las flechas), casillas para elegir qué variables se ven
// y «Exportar CSV». Colores de `tokens.css` (cada variable su token y sus rayas). Lo no medible sale «—» con su motivo.
// Las funciones de cálculo son puras y se prueban en Node; `PanelTelemetria` arma el DOM.
import './telemetria.css';
import { VARIABLES, type BuferTelemetria, type ClaveVariable, type VariableTelemetria } from '../telemetria/muestras';
import { SIN_DATO } from '../telemetria/csv';

/** Márgenes de la gráfica dentro del lienzo, en px CSS: a la izquierda la escala de la primera variable, abajo el eje de tiempo. */
export const MARGEN_GRAFICA = { izq: 44, der: 8, arr: 8, aba: 20 } as const;

/** Las marcas del eje de tiempo: un paso «bonito» (1, 2, 5, 10, 20, 30, 60 s…) que deja entre 3 y 7 marcas entre `desdeS` y `hastaS`. Pura. */
export function marcasTiempo(desdeS: number, hastaS: number): number[] {
  const largo = Math.max(0.1, hastaS - desdeS);
  const paso = [0.5, 1, 2, 5, 10, 15, 30, 60].find((p) => largo / p <= 6) ?? 60;
  const marcas: number[] = [];
  for (let t = Math.ceil(desdeS / paso - 1e-9) * paso; t <= hastaS + 1e-9; t += paso) marcas.push(Math.round(t * 10) / 10 || 0);
  return marcas;
}

/** La escala vertical de una variable: su rango con un poco de aire; si es plana, ±1 alrededor de su valor (que la línea no quede pegada a un borde). Pura. */
export function escalaY(rango: { min: number; max: number } | null): { min: number; max: number } | null {
  if (!rango) return null;
  const { min, max } = rango;
  if (max - min < 1e-9) return { min: min - 1, max: max + 1 };
  const aire = (max - min) * 0.05;
  return { min: min - aire, max: max + aire };
}

/** Un número con coma decimal, como el resto de la interfaz. Pura. */
export function cifraTexto(x: number, decimales: number): string {
  return x.toFixed(decimales).replace('.', ',');
}

/** La lectura de una variable en la muestra `k`: «42,1 km/h», o «—» con su motivo. Pura. */
export function lecturaDe(b: BuferTelemetria, v: VariableTelemetria, k: number): { texto: string; motivo?: string } {
  const x = k < 0 ? null : b.valor(v.clave, k);
  if (x === null) return { texto: SIN_DATO, motivo: b.motivos[v.clave] ?? 'Sin muestras todavía: empieza a manejar.' };
  return { texto: `${cifraTexto(x, v.decimales)} ${v.unidad}` };
}

/** Aire entre el panel y el borde de la zona libre, en px (`--space-2`). */
const AIRE_PX = 8;

/**
 * Dónde va el panel, en px desde los bordes de la ventana. En la prueba, arriba a la izquierda de la zona libre, bajo la barra, el HUD y la banda de avisos
 * (`bajoHudPx`), porque abajo están el joystick y el freno y arriba a la derecha el botón de sonido; en el taller (la última corrida), abajo a la derecha de la
 * zona libre, lejos del botón de sonido (abajo a la izquierda) y de la cámara (arriba a la derecha). Pura.
 */
export function lugarTelemetria(
  r: { arriba: number; abajo: number; izquierda: number; derecha: number },
  enPrueba: boolean,
  bajoHudPx = 0,
): { izquierda?: number; abajo?: number; derecha?: number; arriba?: number } {
  return enPrueba
    ? { izquierda: Math.round(r.izquierda + AIRE_PX), arriba: Math.round(Math.max(r.arriba, bajoHudPx) + AIRE_PX) }
    : { derecha: Math.round(r.derecha + AIRE_PX), abajo: Math.round(r.abajo + AIRE_PX) };
}

/** Un rectángulo en px de pantalla. */
export interface Rect {
  izquierda: number;
  arriba: number;
  derecha: number;
  abajo: number;
}

/**
 * Cuánto puede crecer el panel abierto en la prueba sin tapar los controles (joystick, freno) ni el botón de sonido: el alto llega hasta el primer control que
 * queda debajo en su franja, y el ancho hasta el primer botón que queda a su derecha a la altura del panel. `esquina` es la esquina de arriba a la izquierda del
 * panel; `vista`, el ancho y alto de la ventana. Lo que no cabe se desplaza dentro del panel. Pura.
 */
export function limitesPanel(esquina: { izquierda: number; arriba: number }, obstaculos: readonly Rect[], vista: { ancho: number; alto: number }, anchoIdeal = 440): { anchoMax: number; altoMax: number } {
  let anchoMax = Math.min(anchoIdeal, vista.ancho - esquina.izquierda - AIRE_PX);
  // Primero el ancho: un botón a la derecha que empieza a la altura del panel (o más abajo, dentro de los primeros 200 px) lo recorta.
  for (const o of obstaculos) {
    if (o.izquierda > esquina.izquierda + 160 && o.abajo > esquina.arriba && o.arriba < esquina.arriba + 200) anchoMax = Math.min(anchoMax, o.izquierda - esquina.izquierda - AIRE_PX);
  }
  let altoMax = vista.alto - esquina.arriba - AIRE_PX;
  // Después el alto: un control debajo, dentro de la franja del panel ya recortada.
  for (const o of obstaculos) {
    const enFranja = o.izquierda < esquina.izquierda + anchoMax && o.derecha > esquina.izquierda;
    if (enFranja && o.arriba > esquina.arriba) altoMax = Math.min(altoMax, o.arriba - esquina.arriba - AIRE_PX);
  }
  return { anchoMax: Math.max(200, Math.round(anchoMax)), altoMax: Math.max(140, Math.round(altoMax)) };
}

/** Las muestras que se dibujan en una gráfica de `anchoPx`: todas si caben, si no una de cada `paso` (y siempre la última). Pura. */
export function muestrasADibujar(n: number, anchoPx: number): number[] {
  if (n <= 0) return [];
  const paso = Math.max(1, Math.ceil(n / Math.max(1, anchoPx)));
  const r: number[] = [];
  for (let k = 0; k < n; k += paso) r.push(k);
  if (r[r.length - 1] !== n - 1) r.push(n - 1);
  return r;
}

const px = (n: number | undefined) => (n === undefined ? 'auto' : `${n}px`);

/** Lo que el panel necesita de afuera: el búfer y cuándo hay que exportar. */
export interface OpcionesPanel {
  bufer: BuferTelemetria;
  /** Descarga la corrida en CSV. */
  exportar: () => void;
}

export class PanelTelemetria {
  readonly caja: HTMLElement;
  private readonly boton: HTMLButtonElement;
  private readonly cuerpo: HTMLElement;
  private readonly titulo: HTMLElement;
  private readonly lienzo: HTMLCanvasElement;
  private readonly cursor: HTMLInputElement;
  private readonly lectura: HTMLElement;
  private readonly casillas = new Map<ClaveVariable, HTMLInputElement>();
  private readonly elegidas = new Set<ClaveVariable>(['velocidad', 'potencia', 'altura']);
  /** Muestra bajo el cursor, o null = sigue a la última (en vivo). */
  private fijo: number | null = null;
  private abierto = false;
  /** true si lo último fue el dedo o el ratón (no el teclado): entonces los controles sueltan el foco al usarlos. */
  private conPuntero = false;
  private version = -1;
  private readonly bufer: BuferTelemetria;

  constructor(private readonly opciones: OpcionesPanel) {
    this.bufer = opciones.bufer;
    const caja = document.createElement('section');
    caja.className = 'bl-telemetria';
    caja.dataset.blTelemetria = '';
    caja.setAttribute('aria-label', 'Telemetría de la prueba');
    caja.hidden = true;

    const boton = document.createElement('button');
    boton.type = 'button';
    boton.className = 'bl-telemetria__boton';
    boton.textContent = '📈 Gráficas';
    boton.setAttribute('aria-expanded', 'false');
    boton.title = 'Ver en gráficas cómo se portó el vehículo en el tiempo';
    boton.addEventListener('click', () => this.alternar());

    const cuerpo = document.createElement('div');
    cuerpo.className = 'bl-telemetria__cuerpo';
    cuerpo.hidden = true;
    cuerpo.id = 'bl-telemetria-cuerpo';
    boton.setAttribute('aria-controls', cuerpo.id);

    const titulo = document.createElement('p');
    titulo.className = 'bl-telemetria__titulo';

    const elegir = document.createElement('fieldset');
    elegir.className = 'bl-telemetria__variables';
    const leyenda = document.createElement('legend');
    leyenda.textContent = 'Qué se ve';
    elegir.append(leyenda);
    for (const v of VARIABLES) {
      const etiqueta = document.createElement('label');
      etiqueta.className = 'bl-telemetria__variable';
      etiqueta.style.setProperty('--bl-telemetria-color', `var(${v.token})`);
      const casilla = document.createElement('input');
      casilla.type = 'checkbox';
      casilla.checked = this.elegidas.has(v.clave);
      casilla.addEventListener('change', () => {
        if (casilla.checked) this.elegidas.add(v.clave);
        else this.elegidas.delete(v.clave);
        this.refrescar(true);
      });
      const muestra = document.createElement('span');
      muestra.className = 'bl-telemetria__muestra';
      muestra.setAttribute('aria-hidden', 'true');
      etiqueta.append(casilla, muestra, document.createTextNode(`${v.nombre} (${v.unidad})`));
      this.casillas.set(v.clave, casilla);
      elegir.append(etiqueta);
    }

    const lienzo = document.createElement('canvas');
    lienzo.className = 'bl-telemetria__lienzo';
    lienzo.setAttribute('role', 'img');
    // Con el dedo o el ratón sobre la gráfica, el cursor va a ese instante.
    const apuntar = (e: PointerEvent) => {
      const r = lienzo.getBoundingClientRect();
      this.fijarCursorEnX(e.clientX - r.left, r.width);
    };
    lienzo.addEventListener('pointerdown', (e) => {
      lienzo.setPointerCapture?.(e.pointerId);
      apuntar(e);
    });
    lienzo.addEventListener('pointermove', (e) => {
      if (e.buttons || e.pointerType === 'mouse') apuntar(e);
    });

    const filaCursor = document.createElement('label');
    filaCursor.className = 'bl-telemetria__fila-cursor';
    filaCursor.append(document.createTextNode('Cursor'));
    const cursor = document.createElement('input');
    cursor.type = 'range';
    cursor.min = '0';
    cursor.max = '0';
    cursor.step = '1';
    cursor.className = 'bl-telemetria__cursor';
    cursor.addEventListener('input', () => {
      const k = Number(cursor.value);
      this.fijo = k >= this.bufer.largo - 1 ? null : k;
      this.refrescar(true);
    });
    filaCursor.append(cursor);

    const lectura = document.createElement('dl');
    lectura.className = 'bl-telemetria__lectura';
    lectura.setAttribute('aria-live', 'off');

    const acciones = document.createElement('div');
    acciones.className = 'bl-telemetria__acciones';
    const vivo = document.createElement('button');
    vivo.type = 'button';
    vivo.textContent = 'Al final';
    vivo.title = 'El cursor vuelve a la última muestra y la sigue';
    vivo.addEventListener('click', () => {
      this.fijo = null;
      this.refrescar(true);
    });
    const exportar = document.createElement('button');
    exportar.type = 'button';
    exportar.className = 'bl-telemetria__exportar';
    exportar.textContent = 'Exportar CSV';
    exportar.title = 'Descarga la corrida (hasta 5 min, una muestra cada 0,1 s) con sus unidades, para compararla en una hoja de cálculo';
    exportar.addEventListener('click', () => this.opciones.exportar());
    acciones.append(vivo, exportar);

    cuerpo.append(titulo, elegir, lienzo, filaCursor, lectura, acciones);
    caja.append(boton, cuerpo);
    // Que tocarlo no gire la cámara ni elija piezas debajo; que soltar el dedo no le deje el foco a un botón (las teclas del juego siguen).
    caja.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.conPuntero = true;
    });
    caja.addEventListener('keydown', () => {
      this.conPuntero = false;
    });
    for (const b of [boton, vivo, exportar, cursor]) b.addEventListener('pointerup', () => b.blur());
    // Una casilla marcada con el dedo o el ratón suelta el foco (si no, las teclas del juego quedarían en ella: `src/entrada` no lee teclas en un INPUT).
    for (const c of this.casillas.values()) c.addEventListener('change', () => this.conPuntero && c.blur());

    this.caja = caja;
    this.boton = boton;
    this.cuerpo = cuerpo;
    this.titulo = titulo;
    this.lienzo = lienzo;
    this.cursor = cursor;
    this.lectura = lectura;
  }

  get estaAbierto(): boolean {
    return this.abierto;
  }

  alternar(abrir = !this.abierto): void {
    this.abierto = abrir;
    this.cuerpo.hidden = !abrir;
    this.boton.setAttribute('aria-expanded', String(abrir));
    this.caja.classList.toggle('bl-telemetria--abierto', abrir);
    this.refrescar(true);
  }

  /** Muestra u oculta el panel entero; `enPrueba` cambia el rótulo (en vivo o la última prueba). */
  mostrar(visible: boolean, enPrueba: boolean): void {
    this.caja.hidden = !visible;
    this.caja.classList.toggle('bl-telemetria--prueba', enPrueba);
    this.boton.textContent = enPrueba ? '📈 Gráficas' : '📈 Última prueba';
  }

  colocar(lugar: { izquierda?: number; abajo?: number; derecha?: number; arriba?: number }, limites?: { anchoMax: number; altoMax: number }): void {
    // El cuerpo (sin el botón de arriba ni su aire) cabe en `limites`; sin límites, lo del CSS.
    this.cuerpo.style.width = limites ? `${Math.min(440, limites.anchoMax)}px` : '';
    this.cuerpo.style.maxHeight = limites ? `${Math.max(96, limites.altoMax - 44 - 4)}px` : '';
    const s = this.caja.style;
    s.left = px(lugar.izquierda);
    s.right = px(lugar.derecha);
    s.top = px(lugar.arriba);
    s.bottom = px(lugar.abajo);
  }

  /** Una corrida nueva: el cursor vuelve a seguir la última muestra. */
  corridaNueva(): void {
    this.fijo = null;
  }

  private fijarCursorEnX(x: number, ancho: number): void {
    const b = this.bufer;
    if (b.largo === 0) return;
    const { izq, der } = MARGEN_GRAFICA;
    const t0 = b.tiempo(0);
    const t1 = b.tiempo(b.largo - 1);
    const f = Math.min(1, Math.max(0, (x - izq) / Math.max(1, ancho - izq - der)));
    const k = b.cercana(t0 + f * (t1 - t0));
    this.fijo = k >= b.largo - 1 ? null : k;
    this.refrescar(true);
  }

  /** Pone al día títulos, casillas, lectura y dibujo si hubo muestras nuevas (o `forzar`). Barato si está cerrado. */
  refrescar(forzar = false, version = this.version): void {
    if (!this.abierto) return;
    if (!forzar && version === this.version) return;
    this.version = version;
    const b = this.bufer;
    const n = b.largo;
    const k = n === 0 ? -1 : this.fijo === null ? n - 1 : Math.min(this.fijo, n - 1);
    const durS = n > 0 ? b.tiempo(n - 1) - b.tiempo(0) : 0;
    this.titulo.textContent = n === 0 ? 'Sin muestras todavía: empieza a manejar.' : `${cifraTexto(durS, 1)} s · ${n} muestras · una cada 0,1 s (guarda hasta 5 min)`;
    this.cursor.max = String(Math.max(0, n - 1));
    this.cursor.value = String(Math.max(0, k));
    this.cursor.disabled = n === 0;
    const tCursor = k >= 0 ? `${cifraTexto(b.tiempo(k), 1)} s` : SIN_DATO;
    this.cursor.setAttribute('aria-valuetext', tCursor);
    // Casillas: una variable que nunca se midió se ve apagada y dice por qué.
    for (const v of VARIABLES) {
      const c = this.casillas.get(v.clave)!;
      const medible = n === 0 || b.medible(v.clave);
      const etiqueta = c.parentElement!;
      etiqueta.classList.toggle('bl-telemetria__variable--sin', !medible);
      etiqueta.title = medible ? v.queLaMueve : `${SIN_DATO}: ${b.motivos[v.clave] ?? ''}`;
    }
    // Lectura: el tiempo del cursor y cada variable elegida con su unidad, o «—» con el motivo.
    const filas: string[] = [`<div class="bl-telemetria__dato"><dt>Tiempo</dt><dd>${tCursor}</dd></div>`];
    for (const v of VARIABLES) {
      if (!this.elegidas.has(v.clave)) continue;
      const l = lecturaDe(b, v, k);
      const motivo = l.motivo ? `<span class="bl-telemetria__motivo">${escaparHtml(l.motivo)}</span>` : '';
      filas.push(
        `<div class="bl-telemetria__dato" style="--bl-telemetria-color: var(${v.token})" title="${escaparHtml(v.queLaMueve)}"><dt>${v.nombre}</dt><dd>${l.texto}${motivo}</dd></div>`,
      );
    }
    this.lectura.innerHTML = filas.join('');
    this.lienzo.setAttribute('aria-label', `Gráfica de ${[...this.elegidas].map((c) => VARIABLES.find((v) => v.clave === c)!.nombre).join(', ') || 'nada elegido'} en el tiempo; cursor en ${tCursor}`);
    this.dibujar(k);
  }

  private dibujar(k: number): void {
    const lienzo = this.lienzo;
    const anchoCss = lienzo.clientWidth || 320;
    const altoCss = lienzo.clientHeight || 160;
    const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    if (lienzo.width !== Math.round(anchoCss * dpr) || lienzo.height !== Math.round(altoCss * dpr)) {
      lienzo.width = Math.round(anchoCss * dpr);
      lienzo.height = Math.round(altoCss * dpr);
    }
    const g = lienzo.getContext('2d');
    if (!g) return;
    const estilo = getComputedStyle(this.caja);
    const color = (token: string) => estilo.getPropertyValue(token).trim() || '#888';
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, anchoCss, altoCss);
    const { izq, der, arr, aba } = MARGEN_GRAFICA;
    const w = anchoCss - izq - der;
    const h = altoCss - arr - aba;
    const b = this.bufer;
    const n = b.largo;
    g.font = `11px ${estilo.getPropertyValue('--font-data').trim() || 'monospace'}`;
    g.lineWidth = 1;
    g.strokeStyle = color('--line');
    g.strokeRect(izq + 0.5, arr + 0.5, w, h);
    if (n === 0) return;
    const t0 = b.tiempo(0);
    const t1 = Math.max(t0 + 0.1, b.tiempo(n - 1));
    const xDe = (t: number) => izq + ((t - t0) / (t1 - t0)) * w;
    // Eje de tiempo.
    g.fillStyle = color('--ink-muted');
    g.textAlign = 'center';
    g.textBaseline = 'top';
    for (const t of marcasTiempo(t0, t1)) {
      const x = xDe(t);
      g.strokeStyle = color('--line');
      g.beginPath();
      g.moveTo(x, arr + h);
      g.lineTo(x, arr + h + 3);
      g.stroke();
      g.fillText(`${cifraTexto(t, t % 1 === 0 ? 0 : 1)} s`, x, arr + h + 5);
    }
    // Una línea por variable elegida, cada una en su propia escala (unidades distintas); la escala de la primera va a la izquierda.
    const indices = muestrasADibujar(n, w);
    let primera = true;
    for (const v of VARIABLES) {
      if (!this.elegidas.has(v.clave)) continue;
      const esc = escalaY(b.rango(v.clave));
      if (!esc) continue;
      const yDe = (x: number) => arr + h - ((x - esc.min) / (esc.max - esc.min)) * h;
      g.strokeStyle = color(v.token);
      g.lineWidth = 2;
      g.setLineDash(v.rayas);
      g.beginPath();
      let enTrazo = false;
      for (const i of indices) {
        const y = b.valor(v.clave, i);
        if (y === null) {
          enTrazo = false;
          continue;
        }
        const px = xDe(b.tiempo(i));
        if (enTrazo) g.lineTo(px, yDe(y));
        else g.moveTo(px, yDe(y));
        enTrazo = true;
      }
      g.stroke();
      g.setLineDash([]);
      if (primera) {
        primera = false;
        g.fillStyle = color(v.token);
        g.textAlign = 'right';
        g.textBaseline = 'top';
        g.fillText(cifraTexto(esc.max, v.decimales > 1 ? 1 : 0), izq - 4, arr);
        g.textBaseline = 'bottom';
        g.fillText(cifraTexto(esc.min, v.decimales > 1 ? 1 : 0), izq - 4, arr + h);
        g.textBaseline = 'middle';
        g.fillText(v.unidad, izq - 4, arr + h / 2);
      }
    }
    // Cursor.
    if (k >= 0) {
      const x = Math.round(xDe(b.tiempo(k))) + 0.5;
      g.strokeStyle = color('--accent-edge');
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(x, arr);
      g.lineTo(x, arr + h);
      g.stroke();
    }
  }
}

function escaparHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
