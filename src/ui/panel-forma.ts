// Nodo `interfaz-informacion`: panel de forma y herramientas del taller. Una sola tarjeta que cambia con la herramienta:
// - forma: escala X, Y, Z, ahusado y densidad de la pieza de estructura elegida, con vista previa mientras se arrastra;
// - girar: pasos de 15° en los tres ejes, sobre la candidata o sobre la pieza elegida;
// - colocar libre: interruptor para salir de la grilla;
// - soldar: elegir piezas y fundirlas (o separarlas).
// Todo se maneja con ratón y con toque (zonas de `--touch-min` o más). Toda cifra lleva unidad y dice qué la sube o la baja.
import type { ClaveParametro, CambioForma, RangosForma } from '../catalogo/parametricas/forma';
import { TEXTOS_PARAMETROS } from '../catalogo/parametricas/forma';
import type { Vec3 } from '../contratos/comunes';
import type { Cifra } from '../contratos/stats';
import type { ParametrosForma } from '../contratos/vehiculo';
import type { EjeGiro } from '../editor/giro';
import { formatear, htmlCifra } from './cifras';
import './forma.css';
import { PASOS_LIBRE_M } from '../editor/libre';

export interface EstadoPanel {
  herramienta: 'pieza' | 'forma' | 'soldar' | null;
  libre: boolean;
  /** BL-MOD parte 4: paso del imán al colocar libre, en m (0 = exacto). */
  pasoLibreM: number;
  eje: EjeGiro;
  /** Giro actual (de la candidata o de la pieza elegida): X, Y, Z en grados. null si no hay nada que girar. */
  giro: Vec3 | null;
  forma: null | {
    nombre: string;
    /** false si la pieza no tiene forma ajustable (`motivo` dice por qué). */
    ajustable: boolean;
    motivo?: string;
    parametros: ParametrosForma;
    rangos: RangosForma;
    medidas: Vec3;
    masaKg: number;
    volumenM3: number;
  };
  soldar: null | { elegidas: number; piezas: number; puede: boolean; motivo?: string; yaSoldada: boolean; masaKg: number };
}

export interface AccionesPanel {
  elegirEje(e: EjeGiro): void;
  girar(sentido: 1 | -1): void;
  fijarLibre(si: boolean): void;
  elegirPasoLibre(m: number): void;
  previsualizarForma(c: CambioForma): void;
  aplicarForma(c: CambioForma): void;
  cancelarPrevia(): void;
  soldar(): void;
  separar(): void;
  restablecerForma(): void;
}

const CLAVES: ClaveParametro[] = ['escalaX', 'escalaY', 'escalaZ', 'ahusado', 'densidadKgM3'];
const PASOS: Record<ClaveParametro, number> = { escalaX: 0.25, escalaY: 0.25, escalaZ: 0.25, ahusado: 0.05, densidadKgM3: 50 };
/** Deslizador de densidad en escala logarítmica: de 50 a 8000 kg/m³ no se maneja bien en lineal. */
const PASOS_DESLIZADOR = 1000;

function el<T extends HTMLElement>(raiz: ParentNode, sel: string): T {
  const e = raiz.querySelector<T>(sel);
  if (!e) throw new Error(`falta ${sel}`);
  return e;
}

function num(v: number, d = 2): string {
  return formatear(v, d);
}

export class PanelForma {
  private readonly caja: HTMLElement;
  private estado: EstadoPanel | null = null;
  private arrastrando: ClaveParametro | null = null;

  constructor(
    private readonly raiz: HTMLElement,
    private readonly acciones: AccionesPanel,
  ) {
    const filas = CLAVES.map((k) => {
      const t = TEXTOS_PARAMETROS[k];
      return `<div class="bl-forma__fila" data-prueba="forma-${k}" data-clave="${k}" title="${t.queLaMueve}">
        <div class="bl-forma__linea"><span class="bl-forma__nombre">${t.nombre}</span><span class="bl-forma__valor"><span class="bl-forma__numero" data-campo="valor"></span> <span class="bl-forma__unidad">${t.unidad}</span><small class="bl-forma__medida" data-campo="medida"></small></span></div>
        <button type="button" class="bl-boton bl-forma__paso bl-forma__menos" data-paso="-1" aria-label="Menos ${t.nombre}">−</button>
        <input type="range" class="bl-forma__deslizador" aria-label="${t.nombre}" />
        <button type="button" class="bl-boton bl-forma__paso bl-forma__mas" data-paso="1" aria-label="Más ${t.nombre}">+</button>
      </div>`;
    }).join('');
    this.caja = document.createElement('aside');
    this.caja.className = 'bl-forma';
    this.caja.dataset.prueba = 'panel-forma';
    this.caja.hidden = true;
    this.caja.setAttribute('aria-label', 'Forma y herramientas');
    this.caja.innerHTML = `
      <h3 class="bl-forma__titulo" data-campo="titulo"></h3>
      <p class="bl-forma__ayuda" data-campo="ayuda"></p>
      <section class="bl-forma__seccion" data-seccion="libre">
        <button type="button" class="bl-boton bl-forma__libre" data-prueba="libre" aria-pressed="false" title="Colocar fuera de la grilla de 0,5 m, pegado a la cara que apuntas"><span aria-hidden="true">⌖</span> <span class="bl-forma__libre-texto">Colocar libre</span> <span class="bl-forma__estado" data-campo="libre-estado">grilla</span></button>
        <div class="bl-forma__pasos" data-campo="pasos-libre" role="radiogroup" aria-label="Paso del imán al colocar libre" hidden>${PASOS_LIBRE_M.map((m) => `<button type="button" class="bl-boton bl-forma__paso-libre" role="radio" data-paso-libre="${m}" data-prueba="paso-libre-${m}" title="${m ? `La pieza salta de ${formatear(m, 2)} m en ${formatear(m, 2)} m sobre la cara, desde el centro de la pieza apuntada` : 'Donde apuntas, al milímetro'}">${m ? `${formatear(m, 2)} m` : 'exacto'}</button>`).join('')}</div>
      </section>
      <section class="bl-forma__seccion" data-seccion="forma">
        <div class="bl-forma__resumen" data-campo="resumen"></div>
        <div data-campo="filas">${filas}</div>
        <small class="bl-forma__mueve-activo" data-campo="mueve-activo" data-prueba="forma-mueve"></small>
        <button type="button" class="bl-boton bl-forma__fabrica" data-prueba="forma-restablecer">Forma de fábrica</button>
      </section>
      <section class="bl-forma__seccion" data-seccion="giro">
        <div class="bl-forma__linea"><span class="bl-forma__nombre">Girar en pasos de 15°</span><span class="bl-forma__valor" data-prueba="giro" data-campo="giro"></span></div>
        <div class="bl-forma__giro">
          <div class="bl-forma__ejes" role="radiogroup" aria-label="Eje de giro">
            <button type="button" class="bl-boton bl-forma__eje" data-eje="x" data-prueba="eje-x" role="radio" aria-checked="false" title="Eje X: de izquierda a derecha del vehículo">X</button>
            <button type="button" class="bl-boton bl-forma__eje" data-eje="y" data-prueba="eje-y" role="radio" aria-checked="true" title="Eje Y: vertical">Y</button>
            <button type="button" class="bl-boton bl-forma__eje" data-eje="z" data-prueba="eje-z" role="radio" aria-checked="false" title="Eje Z: hacia adelante">Z</button>
          </div>
          <button type="button" class="bl-boton" data-prueba="girar-menos" aria-label="Girar −15°" title="Girar −15°">↺ −15°</button>
          <button type="button" class="bl-boton" data-prueba="girar-mas" aria-label="Girar +15°" title="Girar +15° (R)">↻ +15°</button>
        </div>
        <small class="bl-forma__mueve" data-campo="giro-ayuda">Teclado: X, Y o Z giran +15° sobre ese eje; R gira sobre el eje elegido.</small>
      </section>
      <section class="bl-forma__seccion" data-seccion="soldar">
        <div class="bl-forma__resumen" data-campo="soldar-resumen" data-prueba="soldar-resumen"></div>
        <div class="bl-forma__botones">
          <button type="button" class="bl-boton bl-boton--primario" data-prueba="soldar" data-accion-panel="soldar">Soldar</button>
          <button type="button" class="bl-boton" data-prueba="separar" data-accion-panel="separar">Separar</button>
        </div>
      </section>`;
    (raiz.querySelector('.bl-hojas') ?? raiz).appendChild(this.caja);

    // Un toque sobre la escena que abre el panel termina en un «clic» fantasma sobre lo que quedó bajo el dedo: se ignora.
    // Solo cuenta un toque sobre la escena (el lienzo): uno en la paleta o en los botones de cámara no se come el primer toque del panel.
    document.addEventListener('pointerup', (e) => { if (e.target instanceof HTMLCanvasElement) this.ultimoToqueEscenaMs = performance.now(); }, true);
    this.caja.addEventListener('click', (e) => this.alClic(e));
    const mueve = el(this.caja, '[data-campo="mueve-activo"]');
    mueve.textContent = TEXTOS_PARAMETROS.escalaX.queLaMueve;
    for (const fila of this.caja.querySelectorAll<HTMLElement>('.bl-forma__fila')) {
      const clave = fila.dataset.clave as ClaveParametro;
      const decir = () => (mueve.textContent = `${TEXTOS_PARAMETROS[clave].nombre}: ${TEXTOS_PARAMETROS[clave].queLaMueve}`);
      fila.addEventListener('pointerenter', decir);
      fila.addEventListener('focusin', decir);
      const r = el<HTMLInputElement>(fila, 'input');
      r.addEventListener('input', () => {
        this.arrastrando = clave;
        this.mostrarValor(clave, this.valorDe(clave, r));
        this.acciones.previsualizarForma(this.cambioDe(clave, this.valorDe(clave, r)));
      });
      r.addEventListener('change', () => {
        this.arrastrando = null;
        this.acciones.aplicarForma(this.cambioDe(clave, this.valorDe(clave, r)));
      });
    }
  }

  /** Alto, en px, que el panel tapa desde el borde de abajo de la pantalla (0 si está cerrado). */
  espacioAbajoPx(): number {
    if (this.caja.hidden) return 0;
    return Math.max(0, window.innerHeight - this.caja.getBoundingClientRect().top);
  }

  // ——— Valores ———

  private rango(clave: ClaveParametro): [number, number] {
    const r = this.estado!.forma!.rangos;
    return clave === 'ahusado' ? r.ahusado : clave === 'densidadKgM3' ? r.densidadKgM3 : r.escala;
  }

  private actual(clave: ClaveParametro): number {
    const p = this.estado!.forma!.parametros;
    return clave === 'escalaX' ? p.escala[0] : clave === 'escalaY' ? p.escala[1] : clave === 'escalaZ' ? p.escala[2] : clave === 'ahusado' ? p.ahusado : p.densidadKgM3;
  }

  /** Del deslizador al valor del parámetro (el ahusado se muestra en %, el deslizador va de 0 a 1 en fracción). */
  private valorDe(clave: ClaveParametro, r: HTMLInputElement): number {
    const [min, max] = this.rango(clave);
    if (clave === 'densidadKgM3') {
      const t = Number(r.value) / PASOS_DESLIZADOR;
      return Math.round((min * (max / min) ** t) / 5) * 5;
    }
    return Number(r.value);
  }

  private aDeslizador(clave: ClaveParametro, v: number): number {
    if (clave !== 'densidadKgM3') return v;
    const [min, max] = this.rango(clave);
    return (Math.log(Math.max(v, min) / min) / Math.log(max / min)) * PASOS_DESLIZADOR;
  }

  private cambioDe(clave: ClaveParametro, v: number): CambioForma {
    const p = this.estado!.forma!.parametros;
    if (clave === 'ahusado') return { ahusado: v };
    if (clave === 'densidadKgM3') return { densidadKgM3: v };
    const escala: Vec3 = [...p.escala];
    escala[clave === 'escalaX' ? 0 : clave === 'escalaY' ? 1 : 2] = v;
    return { escala };
  }

  private mostrarValor(clave: ClaveParametro, v: number): void {
    const fila = el(this.caja, `[data-clave="${clave}"]`);
    const texto = clave === 'ahusado' ? String(Math.round(v * 100)) : clave === 'densidadKgM3' ? num(v, 0) : num(v, 2);
    el(fila, '[data-campo="valor"]').textContent = texto;
  }

  // ——— Eventos ———

  private ultimoToqueEscenaMs = -1e9;

  private alClic(e: Event): void {
    const t = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!t) return;
    if (performance.now() - this.ultimoToqueEscenaMs < 450) return;
    if (t.dataset.eje) return this.acciones.elegirEje(t.dataset.eje as EjeGiro);
    if (t.dataset.pasoLibre !== undefined) return this.acciones.elegirPasoLibre(Number(t.dataset.pasoLibre));
    switch (t.dataset.prueba) {
      case 'girar-menos':
        return this.acciones.girar(-1);
      case 'girar-mas':
        return this.acciones.girar(1);
      case 'libre':
        return this.acciones.fijarLibre(t.getAttribute('aria-pressed') !== 'true');
      case 'soldar':
        return this.acciones.soldar();
      case 'separar':
        return this.acciones.separar();
      case 'forma-restablecer':
        return this.acciones.restablecerForma();
      default:
        break;
    }
    if (t.dataset.paso) {
      const clave = t.closest<HTMLElement>('.bl-forma__fila')!.dataset.clave as ClaveParametro;
      const nuevo = this.actual(clave) + Number(t.dataset.paso) * PASOS[clave];
      this.acciones.aplicarForma(this.cambioDe(clave, Math.round(nuevo * 1000) / 1000));
    }
  }

  // ——— Pintar ———

  actualizar(e: EstadoPanel): void {
    this.estado = e;
    const h = e.herramienta;
    this.caja.hidden = h === null;
    this.raiz.classList.toggle('bl-con-forma', h !== null);
    if (h === null) return;
    const campo = (c: string) => el(this.caja, `[data-campo="${c}"]`);
    const seccion = (s: string, ver: boolean) => (el(this.caja, `[data-seccion="${s}"]`).hidden = !ver);

    campo('titulo').textContent = h === 'pieza' ? 'Colocar pieza' : h === 'forma' ? (e.forma ? `Forma · ${e.forma.nombre}` : 'Forma') : 'Soldar';
    campo('ayuda').textContent =
      h === 'pieza'
        ? e.libre
          ? 'Libre: la pieza se apoya donde apuntas, sin grilla. Rojo si choca o no toca un punto de unión.'
          : 'En grilla: la pieza se engancha a un punto de unión.'
        : h === 'forma'
          ? e.forma || e.giro
            ? 'Mueve un deslizador: ves el cambio antes de soltar.'
            : 'Toca una pieza para darle forma o girarla.'
          : 'Toca las piezas que quieres fundir en una sola.';

    seccion('libre', h === 'pieza');
    const libre = el<HTMLButtonElement>(this.caja, '[data-prueba="libre"]');
    libre.setAttribute('aria-pressed', String(e.libre));
    libre.classList.toggle('bl-herramienta--activa', e.libre);
    campo('libre-estado').textContent = e.libre ? (e.pasoLibreM ? `libre · ${formatear(e.pasoLibreM, 2)} m` : 'libre') : 'grilla';
    campo('pasos-libre').hidden = !e.libre;
    for (const b of this.caja.querySelectorAll<HTMLElement>('[data-paso-libre]')) {
      const si = Number(b.dataset.pasoLibre) === e.pasoLibreM;
      b.setAttribute('aria-checked', String(si));
      b.classList.toggle('bl-herramienta--activa', si);
    }

    seccion('giro', e.giro !== null);
    if (e.giro) campo('giro').textContent = `X ${e.giro[0]}° · Y ${e.giro[1]}° · Z ${e.giro[2]}°`;
    for (const b of this.caja.querySelectorAll<HTMLElement>('.bl-forma__eje')) b.setAttribute('aria-checked', String(b.dataset.eje === e.eje));
    for (const b of this.caja.querySelectorAll<HTMLElement>('.bl-forma__eje')) b.classList.toggle('bl-herramienta--activa', b.dataset.eje === e.eje);

    seccion('forma', h === 'forma' && e.forma !== null);
    if (e.forma) this.pintarForma(e.forma);

    seccion('soldar', h === 'soldar');
    if (e.soldar) {
      const s = e.soldar;
      const masa: Cifra = { nombre: 'Masa del conjunto', valor: s.elegidas >= 1 ? s.masaKg : null, unidad: 'kg', estimada: true, queLaMueve: 'Soldar no cambia la masa: es la suma de las piezas.', decimales: 1, ...(s.elegidas === 0 ? { motivo: 'no hay piezas elegidas' } : {}) };
      campo('soldar-resumen').innerHTML = `<p class="bl-forma__linea-texto" data-prueba="soldar-estado">${s.elegidas === 0 ? 'Ninguna pieza elegida.' : `${s.piezas} pieza(s) elegidas${s.yaSoldada ? ' (incluye una soldadura)' : ''}.`}</p>${htmlCifra(masa, { clase: 'bl-forma__cifra' })}${s.motivo ? `<p class="bl-forma__motivo">${s.motivo}</p>` : ''}`;
      el<HTMLButtonElement>(this.caja, '[data-prueba="soldar"]').disabled = !s.puede;
      el<HTMLButtonElement>(this.caja, '[data-prueba="separar"]').disabled = !s.yaSoldada;
    }
  }

  private pintarForma(f: NonNullable<EstadoPanel['forma']>): void {
    const campo = (c: string) => el(this.caja, `[data-campo="${c}"]`);
    const filas = campo('filas');
    filas.hidden = !f.ajustable;
    el(this.caja, '[data-prueba="forma-restablecer"]').hidden = !f.ajustable;
    const masa: Cifra = { nombre: 'Masa de la pieza', valor: f.masaKg, unidad: 'kg', estimada: true, queLaMueve: 'Sube con la escala y la densidad; baja al ahusar.', decimales: 1 };
    const vol: Cifra = { nombre: 'Volumen de la pieza', valor: f.volumenM3, unidad: 'm³', estimada: true, queLaMueve: 'Sube con la escala; baja al ahusar. Masa = volumen × densidad.', decimales: 3 };
    campo('resumen').innerHTML = f.ajustable
      ? `<div class="bl-forma__cifras">${htmlCifra(masa, { clase: 'bl-forma__cifra', conDetalle: false })}${htmlCifra(vol, { clase: 'bl-forma__cifra', conDetalle: false })}</div>`
      : `<p class="bl-forma__motivo" data-prueba="forma-motivo">${f.motivo ?? 'Esta pieza no tiene forma ajustable.'}</p>`;
    if (!f.ajustable) return;
    this.estado!.forma = f;
    const medidas: [ClaveParametro, number | null][] = [['escalaX', f.medidas[0]], ['escalaY', f.medidas[1]], ['escalaZ', f.medidas[2]], ['ahusado', null], ['densidadKgM3', null]];
    for (const [k, medida] of medidas) {
      const fila = el(this.caja, `[data-clave="${k}"]`);
      const r = el<HTMLInputElement>(fila, 'input');
      if (this.arrastrando !== k) {
        const [min, max] = this.rango(k);
        if (k === 'densidadKgM3') {
          r.min = '0';
          r.max = String(PASOS_DESLIZADOR);
          r.step = '1';
        } else {
          r.min = String(min);
          r.max = String(max);
          r.step = k === 'ahusado' ? '0.01' : '0.05';
        }
        r.value = String(this.aDeslizador(k, this.actual(k)));
        this.mostrarValor(k, this.actual(k));
      }
      el(fila, '[data-campo="medida"]').textContent = medida === null ? '' : ` = ${num(medida, 2)} m`;
    }
  }
}
