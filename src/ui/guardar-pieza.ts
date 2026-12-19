// Nodo `interfaz-informacion`, parte de `ensambles` (F10, D-94, criterio 18; contrato visual `Seleccion.md` v3 S17–S19 y `BibliotecaEnsambles.md` v3):
// la hoja «Guardar como pieza». Escucha `bl:guardar-como-pieza` (lo emite el botón «Guardar» de la barra contextual con los uids de lo elegido),
// pide el nombre y guarda lo elegido en la biblioteca de ensambles con `clase: 'pieza'`. No importa nada de la barra ni de la selección:
// el puente entre los dos es solo ese evento. No toca el grafo (guardar no cambia la creación). Ratón, teclado y toque; colores de tokens.css.
import type { Uid } from '../contratos/comunes';
import type { BuscarDefinicion, EnsambleGuardado } from '../contratos/ensambles';
import { CATEGORIA_MIS_PIEZAS, resumenEnsamble } from '../contratos/ensambles';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import type { AlmacenEnsambles, FichaEnsamble } from '../ensambles/almacen';
import { fichaDe } from '../ensambles/almacen';
import { guardarComoPieza, nombrePropuestoPieza, nombreSinRepetir } from '../ensambles/guardar';
import { normalizarNombre } from '../contratos/nombres';
import { escapar, formatear } from './cifras';
import { envolvente } from './caja-seleccion';
import './forma.css';
import './biblioteca-ensambles.css';
import './guardar-pieza.css';

/** El evento que pide guardar lo elegido como pieza (puente fijado para la tanda 6 de F10). `detail.piezas`: los uids de lo elegido. */
export const EVENTO_GUARDAR_COMO_PIEZA = 'bl:guardar-como-pieza';
export interface DetalleGuardarComoPieza {
  piezas: Uid[];
}

/** El evento que avisa que se guardó una pieza: «Mis piezas» la pone primera con «Nueva» y se abre (S19). `detail.ficha`: lo que muestra la lista. */
export const EVENTO_PIEZA_GUARDADA = 'bl:pieza-guardada';
export interface DetallePiezaGuardada {
  ficha: FichaEnsamble;
}

/** El largo máximo del nombre (como el de un ensamble o un plano). */
export const LARGO_NOMBRE_PIEZA = 40;

/** «1 pieza», «3 piezas». */
export const textoPiezas = (n: number): string => `${n} ${n === 1 ? 'pieza' : 'piezas'}`;

/** Lo que muestra la hoja (S17, S18). */
export interface EstadoHojaPieza {
  /** Piezas que se guardan (lo elegido con lo soldado a ello). */
  piezas: number;
  masaKg: number;
  miniatura: string | null;
  /** BL-T11-DEUDA (S17): la silueta de lo elegido, 64 × 48, como SVG (`svgSiluetaPiezas`); si está, va en lugar de la miniatura. */
  silueta?: string | null;
  nombre: string;
  /** El nombre ya lo usa algo de «Mis piezas» (S18). */
  nombreUsado: boolean;
  /** El nombre que se propone para «Guardar como nueva» cuando el escrito está usado. */
  nombreLibre: string;
  /** Se está guardando (los botones se apagan). */
  guardando: boolean;
  /** No se pudo guardar (falló la biblioteca): el motivo. */
  error: string | null;
}

/** El texto de la línea de resumen: «3 piezas · 59 kg. Se guarda tal cual: forma, material y cómo están unidas por dentro» (S17). Pura. */
export function resumenHojaPieza(piezas: number, masaKg: number): string {
  return `${textoPiezas(piezas)} · ${formatear(masaKg, masaKg < 10 ? 1 : 0)} kg. Se guarda tal cual: forma, material y cómo están unidas por dentro`;
}

/** El tamaño de la silueta de la hoja (`Seleccion.md` S17), en px. */
export const SILUETA_GUARDAR_PX: readonly [number, number] = [64, 48];

/**
 * BL-T11-DEUDA (S17): la silueta de lo elegido para la hoja: la envolvente en pantalla de cada pieza (como la ve la cámara), escalada para caber en
 * 64 × 48 con 4 px de margen y centrada. Devuelve el contenido de un `<svg viewBox="0 0 64 48">` (polígonos), o null si no hay nada que dibujar. Pura.
 */
export function svgSiluetaPiezas(poligonos: readonly (readonly [number, number][])[], tam: readonly [number, number] = SILUETA_GUARDAR_PX): string | null {
  const ps = poligonos.filter((p) => p.length >= 3 && p.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y)));
  if (!ps.length) return null;
  const xs = ps.flatMap((p) => p.map((q) => q[0]));
  const ys = ps.flatMap((p) => p.map((q) => q[1]));
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const margen = 4;
  const k = Math.min((tam[0] - 2 * margen) / Math.max(x1 - x0, 1e-6), (tam[1] - 2 * margen) / Math.max(y1 - y0, 1e-6));
  const dx = (tam[0] - (x1 - x0) * k) / 2;
  const dy = (tam[1] - (y1 - y0) * k) / 2;
  const r1 = (v: number) => Math.round(v * 10) / 10;
  return ps
    .map((p) => `<polygon points="${p.map(([x, y]) => `${r1(dx + (x - x0) * k)},${r1(dy + (y - y0) * k)}`).join(' ')}" />`)
    .join('');
}

/**
 * La silueta como imagen (data URL de un SVG de 64 × 48): una `<img>` como la miniatura de antes. Sus colores se leen de los tokens (`--ink-muted` el
 * relleno, `--ink` el borde) en el elemento donde va, así sigue el tema claro u oscuro.
 */
function urlSilueta(poligonos: string, donde: HTMLElement): string {
  const css = getComputedStyle(donde);
  const relleno = css.getPropertyValue('--ink-muted').trim() || 'gray';
  const borde = css.getPropertyValue('--ink').trim() || 'black';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SILUETA_GUARDAR_PX[0]} ${SILUETA_GUARDAR_PX[1]}" width="${SILUETA_GUARDAR_PX[0]}" height="${SILUETA_GUARDAR_PX[1]}"><g fill="${relleno}" fill-opacity="0.55" stroke="${borde}" stroke-width="0.75" stroke-linejoin="round">${poligonos}</g></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** ¿Se puede tocar «Guardar»? Con un nombre no vacío que nadie use y sin estar guardando. Pura. */
export function puedeGuardarPieza(e: Pick<EstadoHojaPieza, 'nombre' | 'nombreUsado' | 'guardando'>): boolean {
  return e.nombre.trim().length > 0 && !e.nombreUsado && !e.guardando;
}

/** ¿Lo usa ya alguno de `nombres`? Sin distinguir mayúsculas ni espacios de los extremos. Pura. */
export function nombreYaUsado(nombre: string, nombres: readonly string[]): boolean {
  const n = normalizarNombre(nombre);
  return !!n && nombres.some((x) => normalizarNombre(x) === n);
}

export interface AccionesHojaPieza {
  cambiarNombre(nombre: string): void;
  guardar(nombre: string): void;
  reemplazar(nombre: string): void;
  guardarComoNueva(): void;
  cancelar(): void;
}

/** La hoja «Guardar como pieza · Para tenerla siempre a mano» (S17) con el caso del nombre repetido (S18). */
export class HojaGuardarPieza {
  readonly caja: HTMLElement;
  private estado: EstadoHojaPieza | null = null;

  constructor(
    raiz: HTMLElement,
    private readonly acciones: AccionesHojaPieza,
  ) {
    this.caja = document.createElement('aside');
    // `bl-ensamble-guardar`: la distribución (distribucion.css) ya le hace sitio a la hoja de guardar en cada clase de tamaño.
    this.caja.className = 'bl-forma bl-ens bl-ensamble-guardar bl-guardar';
    this.caja.dataset.prueba = 'guardar-pieza';
    this.caja.setAttribute('role', 'dialog');
    this.caja.setAttribute('aria-label', 'Guardar como pieza');
    this.caja.hidden = true;
    (raiz.querySelector('.bl-hojas') ?? raiz).appendChild(this.caja);
    this.caja.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
      if (!b || b.disabled) return;
      switch (b.dataset.mia) {
        case 'guardar': return this.acciones.guardar(this.nombre());
        case 'reemplazar': return this.acciones.reemplazar(this.nombre());
        case 'nueva': return this.acciones.guardarComoNueva();
        case 'cancelar': return this.acciones.cancelar();
        default: return;
      }
    });
    this.caja.addEventListener('input', (e) => {
      if ((e.target as HTMLElement).matches('[data-mia="nombre"]')) this.acciones.cambiarNombre(this.nombre());
    });
    this.caja.addEventListener('submit', (e) => e.preventDefault());
    // El teclado del juego no se come lo que se escribe aquí: Enter guarda, Esc cierra, y nada sale de la hoja (ni Espacio, ni R, ni las flechas).
    const deLaHoja = (e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.type !== 'keydown') return;
      if (e.key === 'Escape') {
        e.preventDefault();
        this.acciones.cancelar();
      } else if (e.key === 'Enter' && (e.target as HTMLElement).matches('[data-mia="nombre"]')) {
        e.preventDefault();
        if (this.estado && puedeGuardarPieza({ ...this.estado, nombre: this.nombre() })) this.acciones.guardar(this.nombre());
      }
    };
    this.caja.addEventListener('keydown', deLaHoja);
    this.caja.addEventListener('keyup', deLaHoja);
  }

  get abierta(): boolean {
    return !this.caja.hidden;
  }

  private nombre(): string {
    return this.caja.querySelector<HTMLInputElement>('[data-mia="nombre"]')?.value ?? '';
  }

  /** null cierra la hoja. Mientras se escribe solo se rehace el aviso y los botones: el campo no pierde el foco ni el cursor. */
  mostrar(e: EstadoHojaPieza | null): void {
    const antes = this.estado;
    this.estado = e;
    this.caja.hidden = !e;
    if (!e) return;
    this.caja.dataset.state = e.error ? 'error' : e.nombreUsado ? 'error' : 'normal';
    const campo = this.caja.querySelector<HTMLInputElement>('[data-mia="nombre"]');
    if (!antes || !campo || antes.piezas !== e.piezas || antes.miniatura !== e.miniatura || antes.silueta !== e.silueta) {
      const mini = e.silueta
        ? `<img class="bl-guardar__silueta bl-guardar__silueta--svg" data-prueba="guardar-silueta" src="${escapar(urlSilueta(e.silueta, this.caja))}" alt="Silueta de lo que se guarda" width="${SILUETA_GUARDAR_PX[0]}" height="${SILUETA_GUARDAR_PX[1]}" />`
        : e.miniatura
        ? `<img class="bl-guardar__silueta" src="${escapar(e.miniatura)}" alt="" width="64" height="48" />`
        : `<span class="bl-guardar__silueta bl-guardar__silueta--sin" aria-hidden="true">▦</span>`;
      this.caja.innerHTML = `
        <h3 class="bl-forma__titulo">Guardar como pieza</h3>
        <p class="bl-forma__ayuda">Para tenerla siempre a mano</p>
        <div class="bl-ens__cabeza">${mini}
          <label class="bl-ens__campo"><span>Nombre</span><input type="text" data-mia="nombre" maxlength="${LARGO_NOMBRE_PIEZA}" autocomplete="off" enterkeyhint="done" value="${escapar(e.nombre)}" aria-describedby="bl-guardar-aviso" /></label></div>
        <p class="bl-ens__aviso bl-ens__aviso--worse" id="bl-guardar-aviso" data-campo="aviso" role="alert" hidden></p>
        <p class="bl-ens__nota" data-campo="resumen">${escapar(resumenHojaPieza(e.piezas, e.masaKg))}.</p>
        <p class="bl-ens__nota">Va a <strong>${escapar(CATEGORIA_MIS_PIEZAS)}</strong>, en el catálogo, junto a tus ensambles. Lo que pongas es una copia: cambiar la guardada no lo cambia.</p>
        <div class="bl-forma__botones bl-ens__pie">
          <button type="button" class="bl-boton" data-mia="cancelar">Cancelar</button>
          <button type="button" class="bl-boton" data-mia="reemplazar" hidden>Reemplazar</button>
          <button type="button" class="bl-boton" data-mia="nueva" hidden>Guardar como nueva</button>
          <button type="button" class="bl-boton bl-boton--primario" data-mia="guardar">Guardar</button>
        </div>`;
      if (!antes) queueMicrotask(() => {
        const c = this.caja.querySelector<HTMLInputElement>('[data-mia="nombre"]');
        c?.focus();
        c?.select();
      });
    }
    this.pintarAviso(e);
  }

  private pintarAviso(e: EstadoHojaPieza): void {
    const aviso = this.caja.querySelector<HTMLElement>('[data-campo="aviso"]')!;
    const campo = this.caja.querySelector<HTMLInputElement>('[data-mia="nombre"]')!;
    const texto = e.error
      ? `<strong>No se pudo guardar</strong> · ${escapar(e.error)}. Nada cambió en ${escapar(CATEGORIA_MIS_PIEZAS)}.`
      : e.nombreUsado
        ? `<strong>Ya tienes una «${escapar(e.nombre.trim())}»</strong> · Cámbiale el nombre, reemplázala o guárdala como nueva («${escapar(e.nombreLibre)}»).`
        : '';
    aviso.hidden = !texto;
    aviso.innerHTML = texto;
    campo.setAttribute('aria-invalid', String(e.nombreUsado));
    campo.classList.toggle('is-mal', e.nombreUsado);
    const boton = (q: string) => this.caja.querySelector<HTMLButtonElement>(`[data-mia="${q}"]`)!;
    boton('guardar').disabled = !puedeGuardarPieza(e);
    boton('guardar').hidden = e.nombreUsado;
    boton('reemplazar').hidden = !e.nombreUsado;
    boton('nueva').hidden = !e.nombreUsado;
    boton('reemplazar').disabled = boton('nueva').disabled = e.guardando;
    boton('nueva').textContent = e.nombreUsado ? `Guardar como «${e.nombreLibre}»` : 'Guardar como nueva';
  }
}

/** Lo que necesita «Guardar como pieza» de la app: el enganche lo pone `src/main.ts`. */
export interface DependenciasGuardarPieza {
  /** El contenedor de la interfaz (la hoja va en su `.bl-hojas`). */
  raiz: HTMLElement;
  almacen: AlmacenEnsambles;
  /** El grafo de ahora (se lee al tocar «Guardar»; guardar no lo cambia). */
  grafo: () => GrafoVehiculo;
  def: BuscarDefinicion;
  /** La silueta de lo que se ve (data URL) o null. */
  miniatura: () => string | null;
  /** BL-T11-DEUDA (S17): las siluetas en pantalla (esquinas proyectadas) de estas piezas, para dibujar la silueta de 64 × 48 de la hoja. */
  siluetas?: (piezas: readonly Uid[]) => [number, number][][];
  aviso: (texto: string) => void;
  /** Tras guardar (para volver a leer la paleta, soltar la selección…). */
  alGuardar?: (e: EnsambleGuardado) => void;
}

/**
 * Engancha «Guardar como pieza»: escucha `bl:guardar-como-pieza` en `document`, abre la hoja y guarda en la biblioteca con `clase: 'pieza'`.
 * Al guardar emite `bl:pieza-guardada` (con la ficha) para que «Mis piezas» la ponga primera, y da el aviso con el resultado o el motivo.
 * Devuelve la hoja y una función para soltar el oyente.
 */
export function escucharGuardarComoPieza(d: DependenciasGuardarPieza): { hoja: HojaGuardarPieza; soltar: () => void; abrir: (piezas: readonly Uid[]) => Promise<void> } {
  let borrador: EnsambleGuardado | null = null;
  let nombres: string[] = [];
  let estado: EstadoHojaPieza | null = null;

  const pintar = (cambio: Partial<EstadoHojaPieza>) => {
    if (!estado) return;
    estado = { ...estado, ...cambio };
    estado.nombreUsado = nombreYaUsado(estado.nombre, nombres);
    estado.nombreLibre = nombreSinRepetir(estado.nombre.trim() || 'Mi pieza', nombres);
    hoja.mostrar(estado);
  };
  const cerrar = () => {
    borrador = null;
    estado = null;
    hoja.mostrar(null);
  };

  const guardarCon = async (nombre: string, reemplazar: boolean) => {
    const b = borrador;
    const limpio = nombre.trim().slice(0, LARGO_NOMBRE_PIEZA);
    if (!b || !estado) return;
    if (!limpio) return d.aviso('Ponle un nombre a la pieza.');
    pintar({ guardando: true, error: null });
    const ahora = new Date().toISOString();
    let base: Partial<EnsambleGuardado> = {};
    try {
      if (reemplazar) {
        const previo = await d.almacen.porNombre(limpio);
        if (previo) base = { id: previo.id, creado: previo.creado };
      }
      const e: EnsambleGuardado = { ...b, ...base, nombre: limpio, contenido: { ...b.contenido, grafo: { ...b.contenido.grafo, nombre: limpio } }, actualizado: ahora, clase: 'pieza' };
      await d.almacen.guardar(e);
      cerrar();
      const ficha = fichaDe(e, (t) => d.def(t) !== undefined);
      document.dispatchEvent(new CustomEvent<DetallePiezaGuardada>(EVENTO_PIEZA_GUARDADA, { detail: { ficha } }));
      d.aviso(`Guardada en ${CATEGORIA_MIS_PIEZAS}: ${limpio}${reemplazar && base.id ? ' (reemplazó a la de antes; lo ya puesto no cambia)' : ''}.`);
      d.alGuardar?.(e);
    } catch (err) {
      pintar({ guardando: false, error: err instanceof Error ? err.message : String(err) });
    }
  };

  const hoja = new HojaGuardarPieza(d.raiz, {
    cambiarNombre: (n) => pintar({ nombre: n, error: null }),
    guardar: (n) => void guardarCon(n, false),
    reemplazar: (n) => void guardarCon(n, true),
    guardarComoNueva: () => estado && void guardarCon(estado.nombreLibre, false),
    cancelar: () => {
      if (estado) d.aviso('No se guardó nada.');
      cerrar();
    },
  });

  const abrir = async (piezas: readonly Uid[]) => {
    const g = d.grafo();
    try {
      nombres = await d.almacen.nombres();
    } catch (err) {
      return d.aviso(`Este navegador no deja guardar piezas (IndexedDB): ${err instanceof Error ? err.message : String(err)}.`);
    }
    const nombre = nombrePropuestoPieza(g, d.def, piezas, nombres);
    const r = guardarComoPieza(g, d.def, piezas, nombre);
    if (!r.ok) {
      cerrar();
      return d.aviso(`No se puede guardar como pieza: ${r.motivo}.`);
    }
    borrador = { ...r.ensamble, miniatura: d.miniatura() };
    const res = resumenEnsamble(borrador);
    const silueta = d.siluetas ? svgSiluetaPiezas(d.siluetas(piezas).map((p) => envolvente(p))) : null;
    estado = { piezas: res.piezas, masaKg: res.masaKg, miniatura: borrador.miniatura, silueta, nombre, nombreUsado: false, nombreLibre: nombre, guardando: false, error: null };
    hoja.mostrar(null);
    pintar({});
  };

  const oyente = (ev: Event) => {
    const detalle = (ev as CustomEvent<Partial<DetalleGuardarComoPieza> | null>).detail;
    const piezas = Array.isArray(detalle?.piezas) ? detalle.piezas.filter((u): u is Uid => typeof u === 'string') : [];
    void abrir(piezas);
  };
  document.addEventListener(EVENTO_GUARDAR_COMO_PIEZA, oyente);
  return { hoja, abrir, soltar: () => document.removeEventListener(EVENTO_GUARDAR_COMO_PIEZA, oyente) };
}
