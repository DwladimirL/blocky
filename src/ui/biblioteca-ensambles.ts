// Nodo `interfaz-informacion`, parte de `ensambles` (D-48, contrato visual BibliotecaEnsambles.md de BL-P4): la hoja de guardar un ensamble,
// la pestaña «Ensambles» de la paleta, la hoja de montar y la biblioteca (pestaña «Ensambles» de Planos). Todo con ratón, teclado y toque;
// colores y medidas de src/estilo/tokens.css (vía biblioteca-ensambles.css). Los componentes no tocan el grafo: avisan con sus acciones
// y quien los usa (el taller, la pantalla de Planos) aplica el cambio por `ModeloVehiculo`.
import type { CambioStat } from '../contratos/stats';
import type { EnsambleGuardado, PuntoMontaje } from '../contratos/ensambles';
import { CATEGORIA_MIS_PIEZAS, ETIQUETA_CLASE_ENSAMBLE, miPiezaDesde } from '../contratos/ensambles';
import type { AlmacenEnsambles, FichaEnsamble } from '../ensambles/almacen';
import { exportarArchivoEnsamble } from '../ensambles/almacen';
import { GLIFO_MONTAJE, NOMBRE_MONTAJE } from '../ensambles/montar';
import { escapar, formatear } from './cifras';
import { EVENTO_MIS_PIEZAS, type MiaEnPaleta } from './paleta';
import './forma.css';
import './biblioteca-ensambles.css';
import './guardar-pieza.css';
import { EVENTO_PIEZA_GUARDADA, type DetallePiezaGuardada } from './guardar-pieza';

const el = <T extends HTMLElement>(raiz: ParentNode, sel: string): T => {
  const e = raiz.querySelector<T>(sel);
  if (!e) throw new Error(`falta ${sel}`);
  return e;
};

/** «6 piezas», «1 pieza». */
const piezasTexto = (n: number) => `${n} ${n === 1 ? 'pieza' : 'piezas'}`;

/** Fecha y hora cortas en español: «4 dic 2026, 15:40». */
export function fechaCorta(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('es-ES', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/** Una cifra del ensamble con su unidad y su nombre corto (Par máx., Potencia…); «—» con motivo si no tiene. */
export interface CifraHoja {
  nombre: string;
  valor: number | null;
  unidad: string;
  decimales: number;
  motivo?: string;
}

const NOMBRE_CIFRA: Record<string, { nombre: string; decimales: number }> = {
  parMotor: { nombre: 'Par máx.', decimales: 0 },
  potenciaMotor: { nombre: 'Potencia', decimales: 0 },
  rpmMotor: { nombre: 'Giro máx.', decimales: 0 },
  cilindrada: { nombre: 'Cilindrada', decimales: 0 },
};

/** Las tres cifras de la hoja y la tarjeta: masa, par máximo y potencia, con «—» y el motivo si el ensamble no tiene motor. */
export function cifrasHoja(masaKg: number, cifras: EnsambleGuardado['cifras']): CifraHoja[] {
  const de = (clave: string): CifraHoja => {
    const c = cifras.find((x) => x.clave === clave);
    const n = NOMBRE_CIFRA[clave]!;
    return c ? { nombre: n.nombre, valor: c.valor, unidad: c.unidad, decimales: n.decimales } : { nombre: n.nombre, valor: null, unidad: clave === 'parMotor' ? 'N·m' : 'kW', decimales: 0, motivo: 'no tiene motor de cilindros' };
  };
  return [{ nombre: 'Masa', valor: masaKg, unidad: 'kg', decimales: masaKg < 10 ? 1 : 0 }, de('parMotor'), de('potenciaMotor')];
}

const htmlCifra = (c: CifraHoja) =>
  `<div class="bl-ens__cifra"${c.motivo ? ` title="${escapar(c.motivo)}"` : ''}><span class="bl-ens__cifra-nombre">${escapar(c.nombre)}</span><span class="bl-ens__cifra-valor">${formatear(c.valor, c.decimales)} <small>${escapar(c.unidad)}</small></span>${c.motivo ? `<small class="bl-ens__motivo">${escapar(c.motivo)}</small>` : ''}</div>`;

const htmlMiniatura = (src: string | null, clase = 'bl-ens__mini') => (src ? `<img class="${clase}" src="${escapar(src)}" alt="" />` : `<span class="${clase} ${clase}--sin" aria-hidden="true">▦</span>`);

// ——— 1. Hoja «Guardar como ensamble» (estados EG1–EG4) ———

/** Un punto de montaje como lo ve el jugador: su tipo, el nombre de su pieza y su lugar («abajo», «atrás», «entrada»). */
export interface PuntoHoja {
  tipo: PuntoMontaje['tipo'];
  pieza: string;
  lugar: string;
}

export interface EstadoHojaGuardar {
  /** Piezas elegidas (con las soldadas). Con menos de 2, la hoja pide elegir más (EG3). */
  piezas: number;
  miniatura: string | null;
  masaKg: number;
  cifras: EnsambleGuardado['cifras'];
  puntos: PuntoHoja[];
  nombre: string;
  /** El nombre ya lo usa otro ensamble de la biblioteca (EG2). */
  nombreUsado: boolean;
  /** «+ Punto»: se está eligiendo un punto en la escena (EG4). */
  eligiendoPunto: boolean;
  /** Si tiene lógica que viaja con él. */
  conLogica: boolean;
}

export interface AccionesHojaGuardar {
  cambiarNombre(nombre: string): void;
  guardar(nombre: string): void;
  reemplazar(nombre: string): void;
  cancelar(): void;
  quitarPunto(i: number): void;
  sumarPunto(): void;
  /** «Listo» de la franja de elegir punto. */
  terminarPunto(): void;
}

export class HojaGuardarEnsamble {
  readonly caja: HTMLElement;
  readonly franja: HTMLElement;
  private estado: EstadoHojaGuardar | null = null;

  constructor(
    raiz: HTMLElement,
    private readonly acciones: AccionesHojaGuardar,
  ) {
    this.caja = document.createElement('aside');
    this.caja.className = 'bl-forma bl-ens bl-ensamble-guardar';
    this.caja.setAttribute('role', 'dialog');
    this.caja.setAttribute('aria-label', 'Guardar como ensamble');
    this.caja.hidden = true;
    this.franja = document.createElement('div');
    this.franja.className = 'bl-franja';
    this.franja.hidden = true;
    this.franja.setAttribute('role', 'status');
    this.franja.innerHTML = `<span>Toca un punto de unión para sumarlo al ensamble</span><button type="button" class="bl-boton bl-boton--primario" data-ens="listo-punto">Listo</button>`;
    (raiz.querySelector('.bl-hojas') ?? raiz).appendChild(this.caja);
    raiz.appendChild(this.franja);
    this.franja.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('[data-ens="listo-punto"]')) this.acciones.terminarPunto();
    });
    this.caja.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
      if (!b || b.disabled) return;
      const nombre = this.nombre();
      switch (b.dataset.ens) {
        case 'guardar': return this.acciones.guardar(nombre);
        case 'reemplazar': return this.acciones.reemplazar(nombre);
        case 'cancelar': return this.acciones.cancelar();
        case 'sumar-punto': return this.acciones.sumarPunto();
        case 'quitar-punto': return this.acciones.quitarPunto(Number(b.dataset.i));
        default: return;
      }
    });
    this.caja.addEventListener('input', (e) => {
      if ((e.target as HTMLElement).matches('[data-ens="nombre"]')) this.acciones.cambiarNombre(this.nombre());
    });
    this.caja.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') (e.preventDefault(), this.acciones.cancelar());
      if (e.key === 'Enter' && (e.target as HTMLElement).matches('[data-ens="nombre"]')) {
        e.preventDefault();
        if (this.estado && this.puedeGuardar(this.estado)) this.acciones.guardar(this.nombre());
      }
    });
  }

  private nombre(): string {
    return this.caja.querySelector<HTMLInputElement>('[data-ens="nombre"]')?.value ?? '';
  }

  private puedeGuardar(e: EstadoHojaGuardar): boolean {
    return e.piezas >= 2 && e.nombre.trim().length > 0 && !e.nombreUsado && e.puntos.length > 0;
  }

  /** null cierra la hoja. */
  mostrar(e: EstadoHojaGuardar | null): void {
    const antes = this.estado;
    this.estado = e;
    this.caja.hidden = !e || e.eligiendoPunto;
    this.franja.hidden = !e || !e.eligiendoPunto;
    if (!e) return;
    const vacio = e.piezas < 2;
    const estado = vacio ? 'vacio' : e.nombreUsado ? 'error' : 'normal';
    this.caja.dataset.state = estado;
    // Mientras se escribe, solo se rehace lo que cambia: el campo no pierde el foco ni el cursor.
    const campo = this.caja.querySelector<HTMLInputElement>('[data-ens="nombre"]');
    if (antes && campo && antes.piezas === e.piezas && JSON.stringify(antes.puntos) === JSON.stringify(e.puntos) && (antes.piezas < 2) === vacio) {
      this.pintarAviso(e);
      return;
    }
    const titulo = `${piezasTexto(e.piezas)} ${e.piezas === 1 ? 'elegida' : 'elegidas'}${vacio ? '' : ` · con sus uniones${e.conLogica ? ' y su lógica' : ''}`}`;
    this.caja.innerHTML = `
      <h3 class="bl-forma__titulo">Guardar como ensamble</h3>
      <p class="bl-forma__ayuda" data-campo="titulo">${escapar(titulo)}</p>
      ${
        vacio
          ? `<p class="bl-ens__aviso bl-ens__aviso--warn" role="status"><strong>Elige 2 piezas o más</strong> · Con Mover, toca cada pieza que va en el ensamble (o «Lo unido»), y vuelve a tocar «Guardar como ensamble».</p>`
          : `<div class="bl-ens__cabeza">${htmlMiniatura(e.miniatura)}
              <label class="bl-ens__campo"><span>Nombre</span><input type="text" data-ens="nombre" maxlength="40" autocomplete="off" enterkeyhint="done" value="${escapar(e.nombre)}" aria-describedby="bl-ens-aviso" /></label></div>
            <p class="bl-ens__aviso bl-ens__aviso--worse" id="bl-ens-aviso" data-campo="aviso" role="alert" hidden></p>
            <div class="bl-ens__cifras">${cifrasHoja(e.masaKg, e.cifras).map(htmlCifra).join('')}</div>
            <section class="bl-forma__seccion">
              <div class="bl-forma__linea"><span class="bl-forma__nombre">Puntos de montaje · ${e.puntos.length}</span></div>
              <ul class="bl-ens__chips" aria-label="Puntos de montaje (toca uno para quitarlo)">
                ${e.puntos
                  .map(
                    (p, i) =>
                      `<li><button type="button" class="bl-ens__chip" data-ens="quitar-punto" data-i="${i}" data-tipo="${p.tipo}" aria-label="Quitar ${escapar(NOMBRE_MONTAJE[p.tipo])} · ${escapar(p.pieza)} · ${escapar(p.lugar)}"><span aria-hidden="true">${GLIFO_MONTAJE[p.tipo]}</span> ${escapar(NOMBRE_MONTAJE[p.tipo])} · ${escapar(p.pieza)} · ${escapar(p.lugar)} <span aria-hidden="true">✕</span></button></li>`,
                  )
                  .join('')}
                <li><button type="button" class="bl-ens__chip bl-ens__chip--mas" data-ens="sumar-punto">+ Punto</button></li>
              </ul>
              <small class="bl-ens__nota">Salen solos de las uniones con el resto y del eje de salida. Toca uno para quitarlo.</small>
            </section>
            <p class="bl-ens__nota">Se guarda aparte de los planos; lo que montes es una copia.</p>`
      }
      <div class="bl-forma__botones bl-ens__pie">
        <button type="button" class="bl-boton" data-ens="cancelar">Cancelar</button>
        <button type="button" class="bl-boton" data-ens="reemplazar" hidden>Reemplazar</button>
        <button type="button" class="bl-boton bl-boton--primario" data-ens="guardar">Guardar</button>
      </div>`;
    this.pintarAviso(e);
    if (!vacio && !antes) queueMicrotask(() => this.caja.querySelector<HTMLInputElement>('[data-ens="nombre"]')?.focus());
  }

  private pintarAviso(e: EstadoHojaGuardar): void {
    const aviso = this.caja.querySelector<HTMLElement>('[data-campo="aviso"]');
    const campo = this.caja.querySelector<HTMLInputElement>('[data-ens="nombre"]');
    if (aviso) {
      aviso.hidden = !e.nombreUsado;
      aviso.innerHTML = e.nombreUsado ? `<strong>Ya hay un ensamble «${escapar(e.nombre.trim())}»</strong> · Cambia el nombre o reemplaza el guardado (lo ya montado no cambia).` : '';
    }
    if (campo) campo.setAttribute('aria-invalid', String(e.nombreUsado));
    el<HTMLButtonElement>(this.caja, '[data-ens="guardar"]').disabled = !this.puedeGuardar(e);
    const r = el<HTMLButtonElement>(this.caja, '[data-ens="reemplazar"]');
    r.hidden = !e.nombreUsado;
    r.disabled = e.piezas < 2 || !e.puntos.length;
  }
}

// ——— 2. Pestaña «Mis piezas» de la paleta (EM3, EM5; F10: BibliotecaEnsambles.md v3, D-94) ———

/** La etiqueta de «Mis piezas» de una ficha: «Mía» si se guardó como pieza, «Ensamble» si no (BL-P8). Pura. */
export function etiquetaFicha(f: Pick<FichaEnsamble, 'clase'>): string {
  return ETIQUETA_CLASE_ENSAMBLE[f.clase ?? 'ensamble'];
}

/** La línea de datos de una entrada de «Mis piezas»: «3 piezas · 59 kg» (cuenta de piezas y masa con su unidad). Pura. */
export function datosFicha(f: Pick<FichaEnsamble, 'piezas' | 'masaKg'>): string {
  return `${piezasTexto(f.piezas)} · ${formatear(f.masaKg, f.masaKg < 10 ? 1 : 0)} kg`;
}

/** La lista con las recién guardadas primero (y sin repetir), en el orden de la biblioteca para las demás. Pura. */
export function conNuevasPrimero(fichas: readonly FichaEnsamble[], nuevas: readonly string[]): FichaEnsamble[] {
  const orden = new Map(nuevas.map((id, i) => [id, i]));
  return [...fichas].sort((a, b) => (orden.get(b.id) ?? -1) - (orden.get(a.id) ?? -1));
}

export interface AccionesPaletaEnsambles {
  /** Cambió la pestaña: con «ensambles», quien usa la paleta esconde sus piezas (este componente ya las tapa). */
  cambiarPestana(p: 'piezas' | 'ensambles'): void;
  elegir(id: string): void;
  abrirBiblioteca(): void;
}

/**
 * El botón «Mis piezas», junto al campo «Buscar» de la paleta, y la lista de lo guardado. Se pone dentro del elemento de la paleta (`.bl-paleta`):
 * con «Ensambles» elegida, la paleta lleva `data-pestana-paleta="ensambles"` y su CSS esconde las piezas.
 */
export class PaletaEnsambles {
  readonly pestanas: HTMLElement;
  readonly lista: HTMLElement;
  private pestana: 'piezas' | 'ensambles' = 'piezas';
  private elegido: string | null = null;

  constructor(
    private readonly paleta: HTMLElement,
    private readonly acciones: AccionesPaletaEnsambles,
  ) {
    // F18 (D-166): el campo «Buscar» de la paleta ocupa el sitio de la pestaña «Piezas»; aquí queda «Mis piezas». De su lista se vuelve con «Todas las piezas» o yendo al campo.
    const boton = `<button type="button" class="bl-ens-pestana bl-paleta-mias" id="bl-pestana-ensambles" data-pestana-boton="ensambles" data-prueba="pestana-mis-piezas" aria-pressed="false" aria-controls="bl-lista-ensambles" title="Lo que guardaste: tus piezas y tus ensambles">${CATEGORIA_MIS_PIEZAS}</button>`;
    const cabeza = paleta.querySelector<HTMLElement>('.bl-paleta-cabeza');
    cabeza?.querySelector('.bl-paleta-mias')?.remove();
    this.pestanas = cabeza ?? document.createElement('div');
    if (cabeza) cabeza.querySelector('.bl-paleta-buscar')!.insertAdjacentHTML('afterend', boton);
    else {
      this.pestanas.className = 'bl-ens-pestanas';
      this.pestanas.innerHTML = boton;
      paleta.prepend(this.pestanas);
    }
    this.lista = document.createElement('div');
    this.lista.className = 'bl-ens-lista';
    this.lista.id = 'bl-lista-ensambles';
    this.lista.setAttribute('role', 'group');
    this.lista.setAttribute('aria-labelledby', 'bl-pestana-ensambles');
    this.lista.hidden = true;
    this.pestanas.after(this.lista);
    this.pestanas.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('[data-pestana-boton]')) this.elegirPestana('ensambles');
    });
    // Ir al campo «Buscar» vuelve a las piezas.
    this.pestanas.addEventListener('focusin', (e) => {
      if (e.target instanceof HTMLInputElement && this.pestana === 'ensambles') this.elegirPestana('piezas');
    });
    this.lista.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
      if (!b) return;
      if (b.dataset.ens === 'piezas') return this.volverAPiezas();
      if (b.dataset.ens === 'biblioteca') return this.acciones.abrirBiblioteca();
      if (b.dataset.ensamble) this.acciones.elegir(b.dataset.ensamble);
    });
    // F10 (S19): lo recién guardado con «Guardar como pieza» va primero, con «Nueva», y la paleta pasa a «Mis piezas».
    document.addEventListener(EVENTO_PIEZA_GUARDADA, (ev) => {
      const f = (ev as CustomEvent<DetallePiezaGuardada>).detail?.ficha;
      if (!f || !this.paleta.isConnected) return;
      this.nuevas = [...this.nuevas.filter((x) => x !== f.id), f.id];
      this.fichas = [f, ...this.fichas.filter((x) => x.id !== f.id)];
      this.elegirPestana('ensambles');
      this.mostrar(this.fichas);
    });
  }

  /** Lo guardado en esta sesión con «Guardar como pieza» (etiqueta «Nueva» y aro de acento hasta la próxima sesión). */
  private nuevas: string[] = [];
  private fichas: FichaEnsamble[] = [];

  /** Los ids de lo marcado «Nueva», el más reciente al final. */
  get recienGuardadas(): readonly string[] {
    return this.nuevas;
  }

  elegirPestana(p: 'piezas' | 'ensambles'): void {
    this.pestana = p;
    this.paleta.dataset.pestanaPaleta = p;
    this.pestanas.querySelector('[data-pestana-boton]')?.setAttribute('aria-pressed', String(p === 'ensambles'));
    this.lista.hidden = p !== 'ensambles';
    this.acciones.cambiarPestana(p);
  }

  private volverAPiezas(): void {
    this.elegirPestana('piezas');
    this.paleta.scrollTo(0, 0);
    // El foco no se pierde con el botón que se esconde.
    this.pestanas.querySelector<HTMLElement>('[data-pestana-boton="ensambles"]')?.focus({ preventScroll: true });
  }

  /** La lista de «Mis piezas» (vacía: EM5): silueta, nombre, cuenta de piezas, masa y etiqueta. `elegido` resalta la que se está poniendo. */
  mostrar(fichas: readonly FichaEnsamble[], elegido: string | null = this.elegido): void {
    this.elegido = elegido;
    this.fichas = conNuevasPrimero(fichas, this.nuevas);
    // F18: el buscador de la paleta también las encuentra.
    document.dispatchEvent(new CustomEvent<MiaEnPaleta[]>(EVENTO_MIS_PIEZAS, { detail: this.fichas.map((f) => ({ id: miPiezaDesde(f).idCatalogo, nombre: f.nombre, descripcion: datosFicha(f) })) }));
    const n = this.fichas.length;
    this.paleta.dataset.state = n ? 'normal' : 'vacio';
    const boton = this.pestanas.querySelector<HTMLElement>('[data-pestana-boton="ensambles"]');
    if (boton) boton.textContent = n ? `${CATEGORIA_MIS_PIEZAS} (${n})` : CATEGORIA_MIS_PIEZAS;
    const biblio = `<button type="button" class="bl-herramienta bl-ens-pieza bl-ens-pieza--biblio" data-ens="biblioteca">Biblioteca ›</button>`;
    const volver = `<button type="button" class="bl-herramienta bl-ens-pieza bl-ens-pieza--biblio" data-ens="piezas" data-prueba="mias-volver">‹ Todas las piezas</button>`;
    this.lista.innerHTML = n
      ? `${volver}${this.fichas
          .map((f) => {
            const m = miPiezaDesde(f);
            const nueva = this.nuevas.includes(f.id);
            const clases = `bl-herramienta bl-ens-pieza${m.clase === 'pieza' ? ' bl-ens-pieza--mia' : ''}${nueva ? ' bl-ens-pieza--nueva' : ''}${f.faltantes.length ? ' bl-ens-pieza--falta' : ''}`;
            const titulo = `${f.nombre} · ${m.etiqueta} · ${datosFicha(f)} · ${f.puntosMontaje} ${f.puntosMontaje === 1 ? 'punto' : 'puntos'} de montaje${f.faltantes.length ? ` · ${f.faltantes.length} pieza(s) faltante(s)` : ''}`;
            return `<button type="button" class="${clases}" data-ensamble="${escapar(f.id)}" data-id-catalogo="${escapar(m.idCatalogo)}" data-clase="${m.clase}" aria-pressed="${f.id === elegido}" title="${escapar(titulo)}">
                ${htmlMiniatura(f.miniatura, 'bl-ens-pieza__mini')}<span class="bl-ens-pieza__datos"><span class="bl-ens-pieza__nombre">${escapar(f.nombre)}</span><span class="bl-ens-pieza__linea"><small>${escapar(datosFicha(f))}</small>${nueva ? '<span class="bl-ens-etiqueta bl-ens-etiqueta--nueva">Nueva</span>' : `<span class="bl-ens-etiqueta bl-ens-etiqueta--${m.clase}">${escapar(m.etiqueta)}</span>`}</span></span></button>`;
          })
          .join('')}${biblio}`
      : `${volver}<p class="bl-ens-lista__vacio">Todavía no tienes piezas tuyas: elige lo que quieras guardar y toca «Guardar» en la barra. También salen aquí tus ensambles.</p>${biblio}`;
  }
}

// ——— 3. Hoja de montar (EM1, EM2, EM4) ———

export interface EstadoHojaMontar {
  nombre: string;
  ok: boolean;
  /** Por qué no encaja (EM2). */
  motivo?: string;
  /** El tipo del punto de montaje elegido. */
  por: PuntoMontaje['tipo'];
  /** Los tipos de los puntos que encajan, y cuántos puntos tiene el ensamble. */
  encajan: PuntoMontaje['tipo'][];
  total: number;
  /** Las cifras que cambian al montarlo (▲▼). */
  cambios: readonly CambioStat[];
  /** Nombres de los tipos de pieza que ya no existen (EM4). */
  faltantes: string[];
}

export interface AccionesHojaMontar {
  girar(grados: -15 | 15): void;
  montar(): void;
  cancelar(): void;
  quitarHueco(): void;
}

export class HojaMontarEnsamble {
  readonly caja: HTMLElement;

  constructor(
    raiz: HTMLElement,
    private readonly acciones: AccionesHojaMontar,
  ) {
    this.caja = document.createElement('aside');
    this.caja.className = 'bl-forma bl-ens bl-hoja';
    this.caja.setAttribute('aria-label', 'Montar ensamble');
    this.caja.setAttribute('aria-live', 'polite');
    this.caja.hidden = true;
    (raiz.querySelector('.bl-hojas') ?? raiz).appendChild(this.caja);
    this.caja.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
      if (!b || b.disabled) return;
      switch (b.dataset.ens) {
        case 'menos': return this.acciones.girar(-15);
        case 'mas': return this.acciones.girar(15);
        case 'montar': return this.acciones.montar();
        case 'cancelar': return this.acciones.cancelar();
        case 'quitar-hueco': return this.acciones.quitarHueco();
        default: return;
      }
    });
  }

  mostrar(e: EstadoHojaMontar | null): void {
    this.caja.hidden = !e;
    if (!e) return;
    this.caja.classList.toggle('bl-hoja--ok', e.ok);
    this.caja.classList.toggle('bl-hoja--mal', !e.ok);
    if (e.faltantes.length) this.caja.dataset.faltantes = String(e.faltantes.length);
    else delete this.caja.dataset.faltantes;
    const por = `${NOMBRE_MONTAJE[e.por].toLowerCase()} ${GLIFO_MONTAJE[e.por]}`;
    const encajan = [...new Set(e.encajan)].map((t) => `${NOMBRE_MONTAJE[t]} ${GLIFO_MONTAJE[t]}`);
    const filas = e.cambios
      .filter((c) => c.sentido !== 'igual')
      .slice(0, 4)
      .map((c) => {
        const flecha = c.sentido === 'sube' || c.sentido === 'aparece' ? '▲' : '▼';
        const clase = c.esMejor === null ? '' : c.esMejor ? ' bl-ens__cambio--mejor' : ' bl-ens__cambio--peor';
        return `<li class="bl-ens__cambio${clase}"><span>${escapar(c.despues.nombre)}</span><span class="bl-ens__cifra-valor">${formatear(c.antes.valor, c.antes.decimales ?? 0)} → ${formatear(c.despues.valor, c.despues.decimales ?? 0)} <small>${escapar(c.despues.unidad)}</small> <span aria-label="${flecha === '▲' ? 'sube' : 'baja'}">${flecha}</span></span></li>`;
      })
      .join('');
    const faltan = e.faltantes.length
      ? `<p class="bl-ens__aviso bl-ens__aviso--warn" role="status"><strong>! ${piezasTexto(e.faltantes.length)} ${e.faltantes.length === 1 ? 'faltante' : 'faltantes'}</strong> · ${e.faltantes.map((f) => `«${escapar(f)}»`).join(', ')} ya no ${e.faltantes.length === 1 ? 'existe' : 'existen'} en el juego: quedó un hueco marcado con «?» del mismo tamaño. Quítalo o pon otra pieza.</p>
         <div class="bl-forma__botones"><button type="button" class="bl-boton" data-ens="quitar-hueco">Quitar el hueco</button></div>`
      : '';
    this.caja.innerHTML = e.ok
      ? `<h3 class="bl-forma__titulo">Montar · ${escapar(e.nombre)}</h3>
         <p class="bl-forma__ayuda">Si montas aquí · por el ${escapar(por)}</p>
         ${filas ? `<ul class="bl-ens__cambios">${filas}</ul>` : ''}
         <p class="bl-ens__nota">Encaja en ${encajan.length ? `${e.encajan.length} de ${e.total} puntos: ${encajan.join(' y ')}` : `1 de ${e.total} puntos`}. Es una copia: cambiar el guardado no cambia lo montado.</p>
         ${faltan}`
      : `<h3 class="bl-forma__titulo">No encaja · ${escapar(e.nombre)}</h3>
         <p class="bl-ens__aviso bl-ens__aviso--worse" role="alert">${escapar(mayuscula(e.motivo ?? 'no encaja aquí'))}.</p>
         <p class="bl-ens__nota">Llévalo a un punto amarillo o gíralo 15°.</p>`;
    this.caja.innerHTML += `
      <div class="bl-forma__botones bl-ens__pie">
        <button type="button" class="bl-boton" data-ens="menos" aria-label="Girar −15°">−15°</button>
        <button type="button" class="bl-boton" data-ens="mas" aria-label="Girar +15°">+15°</button>
        <button type="button" class="bl-boton" data-ens="cancelar">${e.faltantes.length && e.ok ? 'Listo' : 'Cancelar'}</button>
        <button type="button" class="bl-boton bl-boton--primario" data-ens="montar"${e.ok ? '' : ' disabled'}>Montar</button>
      </div>`;
  }
}

const mayuscula = (t: string) => (t ? t[0]!.toLocaleUpperCase('es') + t.slice(1) : t);

// ——— 4. Biblioteca (Planos, pestaña «Ensambles»: EB1–EB5) ———

export interface AccionesBiblioteca {
  montar(id: string): void;
  /** Un aviso corto para la barra de avisos (exportado, importado, borrado). */
  avisar(texto: string): void;
  /** Para «Borrar…»: confirmar antes de borrar (por defecto, un diálogo propio dentro de la tarjeta). */
}

/**
 * La biblioteca de ensambles: «Importar archivo», cuántos hay, una tarjeta por ensamble (miniatura, nombre, fecha, cifras, puntos de montaje;
 * Montar, Exportar y ⋯ con Renombrar, Duplicar y Borrar…) y la nota de Safari y la app. Se pinta dentro de `contenedor`
 * (la pestaña «Ensambles» de Planos: `[data-pestana="ensambles"]`).
 */
export class BibliotecaEnsambles {
  readonly raiz: HTMLElement;
  private fichas: FichaEnsamble[] = [];
  private menuAbierto: string | null = null;
  private renombrando: string | null = null;
  private borrando: string | null = null;
  private error: string | null = null;

  constructor(
    contenedor: HTMLElement,
    private readonly almacen: AlmacenEnsambles,
    private readonly acciones: AccionesBiblioteca,
  ) {
    this.raiz = document.createElement('section');
    this.raiz.className = 'bl-ens-biblio';
    this.raiz.dataset.pestana = 'ensambles';
    this.raiz.setAttribute('aria-label', `${CATEGORIA_MIS_PIEZAS}: piezas tuyas y ensambles`);
    contenedor.appendChild(this.raiz);
    this.raiz.addEventListener('click', (e) => void this.alTocar(e));
    this.raiz.addEventListener('change', (e) => void this.alElegirArchivo(e));
    this.raiz.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && (this.menuAbierto || this.renombrando || this.borrando)) {
        e.preventDefault();
        this.menuAbierto = this.renombrando = this.borrando = null;
        this.pintar();
      }
      if (e.key === 'Enter' && (e.target as HTMLElement).matches('[data-ens="nombre-nuevo"]')) {
        e.preventDefault();
        void this.confirmarRenombre();
      }
    });
  }

  /** Lee la biblioteca y la pinta (con el esqueleto de carga mientras lee: EB5). */
  async cargar(): Promise<void> {
    this.raiz.setAttribute('aria-busy', 'true');
    this.raiz.dataset.state = 'carga';
    this.raiz.innerHTML = `<p class="bl-ens-biblio__leyendo">Leyendo…</p><div class="bl-ens-biblio__tarjetas">${'<div class="bl-ens-tarjeta bl-ens-tarjeta--esqueleto" aria-hidden="true"></div>'.repeat(3)}</div>`;
    try {
      this.fichas = await this.almacen.listar();
    } catch (err) {
      this.fichas = [];
      this.error = `No se pudo leer la biblioteca · ${err instanceof Error ? err.message : String(err)}`;
    }
    this.raiz.removeAttribute('aria-busy');
    this.pintar();
  }

  private pintar(): void {
    const n = this.fichas.length;
    this.raiz.dataset.state = this.error ? 'error' : n ? 'normal' : 'vacio';
    const importar = `<label class="bl-boton bl-ens-biblio__importar">Importar archivo <input type="file" accept=".json,application/json" data-ens="archivo" /></label>`;
    const error = this.error ? `<p class="bl-ens__aviso bl-ens__aviso--worse" role="alert">${this.error}</p>` : '';
    const nota = `<p class="bl-ens__nota">Lo guardado en Safari no aparece en la app de inicio ni al revés: pásalo con <strong>Exportar</strong> e <strong>Importar</strong>.</p>`;
    if (!n) {
      this.raiz.innerHTML = `<div class="bl-ens-biblio__cabeza">${importar}</div>${error}
        <div class="bl-ens-biblio__vacio"><h3>Todavía no hay nada en ${CATEGORIA_MIS_PIEZAS}</h3><p>En el taller, elige lo que quieras guardar y toca <strong>Guardar</strong> en la barra. Aparece aquí y en la pestaña «${CATEGORIA_MIS_PIEZAS}» de la paleta, para ponerlo en otra creación.</p></div>${nota}`;
      return;
    }
    this.raiz.innerHTML = `<div class="bl-ens-biblio__cabeza">${importar}<span class="bl-ens-biblio__cuenta">${n} en ${CATEGORIA_MIS_PIEZAS} · aparte de los planos</span></div>${error}
      <ul class="bl-ens-biblio__tarjetas">${this.fichas.map((f) => this.tarjeta(f)).join('')}</ul>${nota}`;
    if (this.renombrando) this.raiz.querySelector<HTMLInputElement>('[data-ens="nombre-nuevo"]')?.focus();
    else if (this.menuAbierto) this.raiz.querySelector<HTMLButtonElement>('[role=menu] button')?.focus();
  }

  private tarjeta(f: FichaEnsamble): string {
    const id = escapar(f.id);
    const falta = f.faltantes.length ? `<p class="bl-ens__falta">! ${piezasTexto(f.faltantes.length)} ${f.faltantes.length === 1 ? 'faltante' : 'faltantes'}: ${f.faltantes.map((t) => `«${escapar(t)}»`).join(', ')}</p>` : '';
    const nombre =
      this.renombrando === f.id
        ? `<label class="bl-ens__campo"><span>Nombre nuevo</span><input type="text" data-ens="nombre-nuevo" maxlength="40" value="${escapar(f.nombre)}" /></label>
           <div class="bl-forma__botones"><button type="button" class="bl-boton" data-ens="cancelar-renombre">Cancelar</button><button type="button" class="bl-boton bl-boton--primario" data-ens="confirmar-renombre">Renombrar</button></div>`
        : `<h3 class="bl-ens-tarjeta__nombre">${escapar(f.nombre)} <span class="bl-ens-etiqueta bl-ens-etiqueta--${f.clase ?? 'ensamble'}">${escapar(etiquetaFicha(f))}</span></h3>`;
    const borrar =
      this.borrando === f.id
        ? `<div class="bl-ens__aviso bl-ens__aviso--worse" role="alertdialog" aria-label="Confirmar borrar"><span>¿Borrar «${escapar(f.nombre)}» de la biblioteca? Lo ya montado en tus creaciones no cambia.</span>
             <div class="bl-forma__botones"><button type="button" class="bl-boton" data-ens="cancelar-borrar">Cancelar</button><button type="button" class="bl-boton bl-ens__boton-peor" data-ens="confirmar-borrar">Borrar</button></div></div>`
        : '';
    const menu =
      this.menuAbierto === f.id
        ? `<div class="bl-ens-menu" role="menu" aria-label="Más acciones de ${escapar(f.nombre)}">
             <button type="button" role="menuitem" data-ens="renombrar" data-id="${id}">Renombrar</button>
             <button type="button" role="menuitem" data-ens="duplicar" data-id="${id}">Duplicar</button>
             <button type="button" role="menuitem" class="bl-ens-menu__peor" data-ens="borrar" data-id="${id}">Borrar…</button></div>`
        : '';
    return `<li class="bl-ens-tarjeta${f.faltantes.length ? ' bl-ens-tarjeta--falta' : ''}" data-ensamble="${id}">
      ${htmlMiniatura(f.miniatura, 'bl-ens-tarjeta__mini')}
      <div class="bl-ens-tarjeta__datos">${nombre}
        <small>${escapar(fechaCorta(f.actualizado))} · ${piezasTexto(f.piezas)} · ${f.puntosMontaje} ${f.puntosMontaje === 1 ? 'punto' : 'puntos'} de montaje</small>
        <div class="bl-ens__cifras">${cifrasHoja(f.masaKg, f.cifras).map(htmlCifra).join('')}</div>${falta}</div>
      ${borrar}
      <div class="bl-ens-tarjeta__botones">
        <button type="button" class="bl-boton bl-boton--primario" data-ens="montar" data-id="${id}">Montar</button>
        <button type="button" class="bl-boton" data-ens="exportar" data-id="${id}">Exportar</button>
        <button type="button" class="bl-boton bl-ens-tarjeta__mas" data-ens="menu" data-id="${id}" aria-haspopup="menu" aria-expanded="${this.menuAbierto === f.id}" aria-label="Más acciones de ${escapar(f.nombre)}">⋯</button>
        ${menu}
      </div></li>`;
  }

  private async alTocar(e: Event): Promise<void> {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!b || b.disabled) return;
    const id = b.dataset.id ?? b.closest<HTMLElement>('[data-ensamble]')?.dataset.ensamble ?? '';
    switch (b.dataset.ens) {
      case 'montar':
        return this.acciones.montar(id);
      case 'exportar': {
        const c = await this.almacen.cargar(id);
        if (c) (exportarArchivoEnsamble(c.ensamble), this.acciones.avisar(`Exportado «${c.ensamble.nombre}».`));
        return;
      }
      case 'menu':
        this.menuAbierto = this.menuAbierto === id ? null : id;
        return this.pintar();
      case 'renombrar':
        (this.menuAbierto = null), (this.renombrando = id);
        return this.pintar();
      case 'cancelar-renombre':
        this.renombrando = null;
        return this.pintar();
      case 'confirmar-renombre':
        return this.confirmarRenombre();
      case 'duplicar': {
        this.menuAbierto = null;
        const d = await this.almacen.duplicar(id);
        if (d) this.acciones.avisar(`Duplicado como «${d.nombre}».`);
        return this.cargar();
      }
      case 'borrar':
        (this.menuAbierto = null), (this.borrando = id);
        return this.pintar();
      case 'cancelar-borrar':
        this.borrando = null;
        return this.pintar();
      case 'confirmar-borrar': {
        const f = this.fichas.find((x) => x.id === id);
        this.borrando = null;
        await this.almacen.borrar(id);
        if (f) this.acciones.avisar(`Borrado «${f.nombre}» de la biblioteca.`);
        return this.cargar();
      }
      default:
        return;
    }
  }

  private async confirmarRenombre(): Promise<void> {
    const id = this.renombrando;
    const input = this.raiz.querySelector<HTMLInputElement>('[data-ens="nombre-nuevo"]');
    if (!id || !input) return;
    const r = await this.almacen.renombrar(id, input.value);
    if (!r.ok) {
      this.error = `<strong>No se pudo renombrar</strong> · ${escapar(mayuscula(r.motivo))}.`;
      return this.pintar();
    }
    this.renombrando = null;
    this.error = null;
    return this.cargar();
  }

  private async alElegirArchivo(e: Event): Promise<void> {
    const input = e.target as HTMLInputElement;
    if (input.dataset.ens !== 'archivo' || !input.files?.length) return;
    const archivo = input.files[0]!;
    await this.importarTexto(archivo.name, await archivo.text());
    input.value = '';
  }

  /** Importa el texto de un archivo (EB3 si no es un ensamble: nada cambia en la biblioteca). */
  async importarTexto(nombreArchivo: string, texto: string): Promise<void> {
    const r = await this.almacen.importar(texto);
    if (!r.ok) {
      this.error = `<strong>! No se pudo importar «${escapar(nombreArchivo)}»</strong> · ${escapar(mayuscula(r.motivo))}. Nada cambió en tu biblioteca.`;
      return this.pintar();
    }
    this.error = null;
    this.acciones.avisar(`Importado «${r.ensamble.nombre}»${r.faltantes.length ? ` (con ${piezasTexto(r.faltantes.length)} que ya no existe${r.faltantes.length === 1 ? '' : 'n'})` : ''}.`);
    return this.cargar();
  }
}

/**
 * Las pestañas «Planos · Ensambles» de la pantalla de Planos: pone la barra de pestañas al principio de `cuerpo` y alterna entre lo que ya había
 * (los planos) y `biblioteca`. Devuelve la función para elegir una pestaña.
 */
export function pestanasPlanos(cuerpo: HTMLElement, biblioteca: BibliotecaEnsambles, alElegir?: (p: 'planos' | 'ensambles') => void): (p: 'planos' | 'ensambles') => void {
  const barra = document.createElement('div');
  barra.className = 'bl-ens-pestanas bl-ens-pestanas--planos';
  barra.setAttribute('role', 'tablist');
  barra.setAttribute('aria-label', `Planos o ${CATEGORIA_MIS_PIEZAS}`);
  barra.innerHTML = `<button type="button" role="tab" class="bl-ens-pestana" data-pestana-boton="planos" aria-selected="true">Planos</button><button type="button" role="tab" class="bl-ens-pestana" data-pestana-boton="ensambles" aria-selected="false" tabindex="-1">${CATEGORIA_MIS_PIEZAS}</button>`;
  const deLosPlanos = [...cuerpo.children].filter((c): c is HTMLElement => c instanceof HTMLElement && c !== biblioteca.raiz && !c.matches('.bl-modal__cabeza'));
  const cabeza = cuerpo.querySelector('.bl-modal__cabeza');
  if (cabeza) cabeza.after(barra);
  else cuerpo.prepend(barra);
  const elegir = (p: 'planos' | 'ensambles') => {
    for (const b of barra.querySelectorAll<HTMLButtonElement>('[data-pestana-boton]')) {
      const si = b.dataset.pestanaBoton === p;
      b.setAttribute('aria-selected', String(si));
      b.tabIndex = si ? 0 : -1;
    }
    for (const c of deLosPlanos) c.hidden = p !== 'planos';
    biblioteca.raiz.hidden = p !== 'ensambles';
    if (p === 'ensambles') void biblioteca.cargar();
    alElegir?.(p);
  };
  barra.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-pestana-boton]');
    if (b) elegir(b.dataset.pestanaBoton as 'planos' | 'ensambles');
  });
  barra.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const ahora = barra.querySelector<HTMLButtonElement>('[aria-selected="true"]')?.dataset.pestanaBoton;
    const otra = ahora === 'planos' ? 'ensambles' : 'planos';
    elegir(otra);
    barra.querySelector<HTMLButtonElement>(`[data-pestana-boton="${otra}"]`)?.focus();
  });
  biblioteca.raiz.hidden = true;
  return elegir;
}
