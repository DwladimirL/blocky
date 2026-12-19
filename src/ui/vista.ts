// Nodo `interfaz-informacion` · BL-MJ-11 (propuestas #11 y #12): la hoja «Vista». Tema (Claro · Oscuro · Como el sistema), alto contraste, tamaño del texto
// (100 · 125 · 150 %), menos movimiento y la calidad gráfica de BL-MJ-6. Los cuatro primeros son atributos de `<html>` que `src/estilo/tokens.css` lee
// (`data-tema`, `data-contraste`, `data-texto`, `data-movimiento`); ganan a la preferencia del sistema. Se guardan en este navegador y se aplican al importar
// este módulo, antes de que la interfaz se arme. La calidad no se guarda aquí: la escena la guarda al oír `bl:fijar-calidad` (`src/rendimiento/`).
import { calidadElegida, escalonAutoGuardado } from '../rendimiento/ajustes';
import {
  AJUSTES_CALIDAD,
  ESCALONES_CALIDAD,
  EVENTO_CALIDAD_CAMBIO,
  EVENTO_FIJAR_CALIDAD,
  NOMBRE_AJUSTE_CALIDAD,
  type AjusteCalidad,
  type DetalleCalidad,
  type NivelCalidad,
} from '../rendimiento/calidad';
import './vista.css';

export type TemaVista = 'sistema' | 'claro' | 'oscuro';
export type ContrasteVista = 'normal' | 'alto';
export type TamanoTexto = 100 | 125 | 150;

export interface PreferenciasVista {
  tema: TemaVista;
  contraste: ContrasteVista;
  tamanoTexto: TamanoTexto;
  /** true = menos movimiento; false = movimiento normal; null = como diga el sistema (`prefers-reduced-motion`). */
  movimientoReducido: boolean | null;
}

export const CLAVE_VISTA = 'blocky.vista';
export const TEMAS: readonly TemaVista[] = ['claro', 'oscuro', 'sistema'];
export const TAMANOS_TEXTO: readonly TamanoTexto[] = [100, 125, 150];
export const NOMBRE_TEMA: Record<TemaVista, string> = { claro: 'Claro', oscuro: 'Oscuro', sistema: 'Como el sistema' };
export const PREFERENCIAS_POR_DEFECTO: Readonly<PreferenciasVista> = { tema: 'sistema', contraste: 'normal', tamanoTexto: 100, movimientoReducido: null };

/** Avisa a quien anime (capas, cámara) que cambió la vista: `detail` es `DetalleVista`. */
export const EVENTO_VISTA_CAMBIO = 'bl:vista-cambio';
export interface DetalleVista {
  preferencias: PreferenciasVista;
  /** Lo que rige ahora (la preferencia, o la del sistema si es null). */
  movimientoReducido: boolean;
}

type Almacen = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function almacenDelNavegador(): Almacen | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** Lee lo guardado; cualquier dato roto o ausente vale lo de por defecto (campo por campo). */
export function leerPreferencias(almacen: Almacen | null = almacenDelNavegador()): PreferenciasVista {
  let crudo: unknown = null;
  try {
    crudo = JSON.parse(almacen?.getItem(CLAVE_VISTA) ?? 'null');
  } catch {
    crudo = null;
  }
  const g = (crudo && typeof crudo === 'object' ? crudo : {}) as Record<string, unknown>;
  return {
    tema: TEMAS.includes(g.tema as TemaVista) ? (g.tema as TemaVista) : PREFERENCIAS_POR_DEFECTO.tema,
    contraste: g.contraste === 'alto' ? 'alto' : 'normal',
    tamanoTexto: TAMANOS_TEXTO.includes(g.tamanoTexto as TamanoTexto) ? (g.tamanoTexto as TamanoTexto) : 100,
    movimientoReducido: typeof g.movimientoReducido === 'boolean' ? g.movimientoReducido : null,
  };
}

/** Guarda en este navegador (lo de por defecto borra la clave). Navegación privada o almacenamiento lleno: dura solo esta visita. */
export function guardarPreferencias(p: PreferenciasVista, almacen: Almacen | null = almacenDelNavegador()): void {
  if (!almacen) return;
  try {
    const d = PREFERENCIAS_POR_DEFECTO;
    if (p.tema === d.tema && p.contraste === d.contraste && p.tamanoTexto === d.tamanoTexto && p.movimientoReducido === d.movimientoReducido) almacen.removeItem(CLAVE_VISTA);
    else almacen.setItem(CLAVE_VISTA, JSON.stringify(p));
  } catch {
    // Igual que arriba.
  }
}

/** ¿El sistema pide menos movimiento? */
export function sistemaPideMenosMovimiento(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Lo que rige: la preferencia guardada o, sin ella, la del sistema. Otros nodos lo leen en vez de mirar `prefers-reduced-motion`. */
export function movimientoReducido(p: PreferenciasVista = leerPreferencias()): boolean {
  return p.movimientoReducido ?? sistemaPideMenosMovimiento();
}

/** Pone los atributos de `<html>` que lee `tokens.css`. Lo de por defecto quita el atributo (así manda el sistema). */
export function aplicarPreferencias(raiz: HTMLElement, p: PreferenciasVista): void {
  const poner = (nombre: string, valor: string | null) => (valor === null ? raiz.removeAttribute(nombre) : raiz.setAttribute(nombre, valor));
  poner('data-tema', p.tema === 'sistema' ? null : p.tema);
  poner('data-contraste', p.contraste === 'alto' ? 'alto' : null);
  poner('data-texto', p.tamanoTexto === 100 ? null : String(p.tamanoTexto));
  poner('data-movimiento', p.movimientoReducido === null ? null : p.movimientoReducido ? 'reducido' : 'normal');
}

/** El nivel que muestra un escalón por su índice (sin dato, alta). */
function nivelDeIndice(i: number): NivelCalidad {
  return (ESCALONES_CALIDAD[i] ?? ESCALONES_CALIDAD[0]!).nivel;
}

/** El texto de la calidad vigente: «Alta», o en automática «Automática · ahora media». */
export function textoCalidad(ajuste: AjusteCalidad, nivelAhora: NivelCalidad): string {
  if (ajuste !== 'automatica') return NOMBRE_AJUSTE_CALIDAD[ajuste];
  return `${NOMBRE_AJUSTE_CALIDAD.automatica} · ahora ${NOMBRE_AJUSTE_CALIDAD[nivelAhora].toLowerCase()}`;
}

// Al importar: los atributos quedan puestos antes de que la interfaz se arme y se dibuje.
if (typeof document !== 'undefined') aplicarPreferencias(document.documentElement, leerPreferencias());

const opciones = (nombre: string, items: readonly { valor: string; texto: string }[], ayuda: string) =>
  `<fieldset class="bl-vista-hoja__grupo" data-grupo="${nombre}">
    <legend>${ayuda}</legend>
    <div class="bl-vista-hoja__opciones">${items
      .map((o) => `<label class="bl-vista-hoja__opcion"><input type="radio" name="bl-vista-${nombre}" value="${o.valor}" data-prueba="vista-${nombre}-${o.valor}" /><span>${o.texto}</span></label>`)
      .join('')}</div>
  </fieldset>`;

/**
 * La hoja «Vista»: un diálogo sobre la escena, como la hoja «?». Botones de opción nativos (Tab entre grupos, flechas dentro, Espacio elige; con el dedo,
 * un toque). Cada cambio se aplica y se guarda al instante. Esc, ✕ o tocar fuera la cierran y devuelven el foco al botón que la abrió.
 */
export class HojaVista {
  private readonly fondo: HTMLDivElement;
  private prefs: PreferenciasVista = leerPreferencias();
  private ajusteCalidad: AjusteCalidad = calidadElegida();
  private nivelAhora: NivelCalidad = nivelDeIndice(this.ajusteCalidad === 'automatica' ? escalonAutoGuardado() : 0);
  private focoAntes: HTMLElement | null = null;

  constructor(raiz: HTMLElement) {
    if (this.ajusteCalidad !== 'automatica') this.nivelAhora = this.ajusteCalidad;
    raiz.insertAdjacentHTML(
      'beforeend',
      `<div class="bl-vista-fondo" data-prueba="hoja-vista" hidden>
        <section class="bl-vista-hoja" role="dialog" aria-modal="true" aria-labelledby="bl-vista-titulo">
          <header class="bl-vista-hoja__cabeza">
            <h2 id="bl-vista-titulo">Vista</h2>
            <button type="button" class="bl-boton bl-vista-hoja__cerrar" data-prueba="vista-cerrar" aria-label="Cerrar la hoja Vista">✕</button>
          </header>
          <div class="bl-vista-hoja__cuerpo">
            ${opciones('tema', TEMAS.map((t) => ({ valor: t, texto: NOMBRE_TEMA[t] })), 'Tema')}
            ${opciones('contraste', [{ valor: 'normal', texto: 'Normal' }, { valor: 'alto', texto: 'Alto' }], 'Contraste')}
            ${opciones('texto', TAMANOS_TEXTO.map((t) => ({ valor: String(t), texto: `${t} %` })), 'Tamaño del texto')}
            ${opciones('movimiento', [{ valor: 'normal', texto: 'Normal' }, { valor: 'reducido', texto: 'Menos movimiento' }], 'Movimiento de la interfaz')}
            ${opciones('calidad', AJUSTES_CALIDAD.map((a) => ({ valor: a, texto: NOMBRE_AJUSTE_CALIDAD[a] })), 'Calidad gráfica')}
            <p class="bl-vista-hoja__nota" data-prueba="vista-calidad-ahora" aria-live="polite"></p>
            <p class="bl-vista-hoja__nota">Se guarda en este navegador. La calidad automática baja la resolución, las sombras y los efectos si los cuadros por segundo caen, y los sube cuando sobran.</p>
          </div>
        </section>
      </div>`,
    );
    this.fondo = raiz.lastElementChild as HTMLDivElement;
    this.fondo.querySelector('.bl-vista-hoja__cerrar')!.addEventListener('click', () => this.cerrar());
    this.fondo.addEventListener('pointerdown', (e) => {
      if (e.target === this.fondo) this.cerrar();
    });
    this.fondo.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        this.cerrar();
        return;
      }
      // Lo que se teclea en la hoja es de la hoja: Intro (= «colocar»), Espacio y las flechas no llegan al juego.
      e.stopPropagation();
    });
    this.fondo.addEventListener('change', (e) => this.alCambiar(e.target as HTMLInputElement));
    document.addEventListener(EVENTO_CALIDAD_CAMBIO, (e) => {
      const d = (e as CustomEvent<DetalleCalidad>).detail;
      this.ajusteCalidad = d.ajuste;
      this.nivelAhora = d.escalon.nivel;
      this.pintar();
    });
    if (typeof matchMedia === 'function') matchMedia('(prefers-reduced-motion: reduce)').addEventListener?.('change', () => this.avisar());
    this.pintar();
  }

  get abierta(): boolean {
    return !this.fondo.hidden;
  }

  get preferencias(): PreferenciasVista {
    return { ...this.prefs };
  }

  abrir(): void {
    if (!this.abierta) this.focoAntes = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.pintar();
    this.fondo.hidden = false;
    this.fondo.querySelector<HTMLInputElement>('input:checked')?.focus();
  }

  cerrar(): void {
    if (!this.abierta) return;
    this.fondo.hidden = true;
    // BL-VR-15: si «Aa» quedó dentro del menú «Más» ya cerrado, el foco vuelve al botón «Más» que lo abrió (no al <body>).
    const antes = this.focoAntes;
    this.focoAntes = null;
    if (antes && antes.isConnected && antes.getClientRects().length > 0) return antes.focus();
    document.querySelector<HTMLElement>('[data-prueba="primeros-mas"]')?.focus();
  }

  alternar(): void {
    if (this.abierta) this.cerrar();
    else this.abrir();
  }

  /** Cambia una preferencia (la hoja y las pruebas): se aplica, se guarda y se avisa. */
  fijar(cambio: Partial<PreferenciasVista>): void {
    this.prefs = { ...this.prefs, ...cambio };
    aplicarPreferencias(document.documentElement, this.prefs);
    guardarPreferencias(this.prefs);
    this.pintar();
    this.avisar();
  }

  /** Pide a la escena otro ajuste de calidad (ella lo guarda y contesta con `bl:calidad-cambio`). */
  fijarCalidad(ajuste: AjusteCalidad): void {
    if (!AJUSTES_CALIDAD.includes(ajuste)) return;
    this.ajusteCalidad = ajuste;
    if (ajuste !== 'automatica') this.nivelAhora = ajuste;
    this.pintar();
    document.dispatchEvent(new CustomEvent<AjusteCalidad>(EVENTO_FIJAR_CALIDAD, { detail: ajuste }));
  }

  private alCambiar(t: HTMLInputElement): void {
    if (t.type !== 'radio' || !t.checked) return;
    const grupo = t.name.replace('bl-vista-', '');
    const v = t.value;
    if (grupo === 'tema') this.fijar({ tema: v as TemaVista });
    else if (grupo === 'contraste') this.fijar({ contraste: v as ContrasteVista });
    else if (grupo === 'texto') this.fijar({ tamanoTexto: Number(v) as TamanoTexto });
    else if (grupo === 'movimiento') this.fijar({ movimientoReducido: v === 'reducido' });
    else if (grupo === 'calidad') this.fijarCalidad(v as AjusteCalidad);
  }

  private avisar(): void {
    document.dispatchEvent(new CustomEvent<DetalleVista>(EVENTO_VISTA_CAMBIO, { detail: { preferencias: this.preferencias, movimientoReducido: movimientoReducido(this.prefs) } }));
  }

  private pintar(): void {
    const marcar = (grupo: string, valor: string) => {
      for (const i of this.fondo.querySelectorAll<HTMLInputElement>(`input[name="bl-vista-${grupo}"]`)) i.checked = i.value === valor;
    };
    marcar('tema', this.prefs.tema);
    marcar('contraste', this.prefs.contraste);
    marcar('texto', String(this.prefs.tamanoTexto));
    marcar('movimiento', movimientoReducido(this.prefs) ? 'reducido' : 'normal');
    marcar('calidad', this.ajusteCalidad);
    this.fondo.querySelector('[data-prueba="vista-calidad-ahora"]')!.textContent = `Calidad ahora: ${textoCalidad(this.ajusteCalidad, this.nivelAhora)}.`;
  }
}
