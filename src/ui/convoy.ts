// Nodo `interfaz-informacion` (F8, BL-T8-ENGANCHE): la pantalla del convoy (opción 4b, BL-P6 `TrenEnVia.md`).
// - Elegir qué creaciones guardadas van en la vía y en qué orden («Poner en la vía»): una fila por plano con «masa · N ruedas de tren»; un plano sin ruedas de tren
//   sale desactivado con su motivo. La primera elegida va adelante y es la que se maneja.
// - En la prueba: la placa del tren («3 creaciones · 1,0 t») y un chip por enganche con su fuerza en N (una `Cifra`: unidad y qué la sube o la baja); desde el 80 %
//   de lo que aguanta en `--diag-cerca` y suelto en `--diag-pasado`. Tocar un chip abre su detalle («Fuerza ahora», «Aguanta», «Arrastra …»).
// Todo con teclado y con toque: son botones (Tab, Enter, Espacio) y Escape cierra el detalle. El HTML sale de funciones puras que se prueban en Node; la clase solo
// lo pone en el DOM y avisa los toques. El enganche a `src/main.ts` lo hace el cierre de la tanda.
import type { ConvoyEnVia, EstadoEnganche, PosicionEnVia, ViaPreparada } from '../contratos/rieles';
import type { PlanoGuardado } from '../contratos/planos';
import type { Cifra } from '../contratos/stats';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { masaPiezaKg } from '../fisica/ruedas';
import { convoyEnFila, type CreacionElegida } from '../rieles/convoy';
import { FRACCION_CERCA_ENGANCHE, usoEnganche } from '../rieles/enganche';
import { datosTrenVia } from '../stats/tren-via';
import { cajaVehiculo, type BuscarDef } from '../vehiculo/geometria';
import { escapar, formatear, htmlCifra } from './cifras';
import './convoy.css';

// — Elegir las creaciones —

/** Una creación guardada que se puede poner en la vía: su plano, su masa, sus ruedas de tren y lo que ocupa delante y detrás de su origen. */
export interface FilaCreacion {
  plano: string;
  nombre: string;
  masaKg: number;
  ruedasTren: number;
  atrasM: number;
  adelanteM: number;
  /** Por qué no se puede poner (sin ruedas de tren no sigue la vía), o null si se puede. */
  motivo: string | null;
}

/** La fila de un plano guardado: sale del grafo (masa, ruedas de tren, largo), no de un tren de ejemplo. */
export function filaDePlano(plano: PlanoGuardado, def: BuscarDef): FilaCreacion {
  const g = plano.vehiculo.grafo;
  const caja = cajaVehiculo(g, def);
  const ruedasTren = datosTrenVia(g, def).ruedasTren;
  return {
    plano: plano.id,
    nombre: plano.nombre || g.nombre,
    masaKg: masaDe(g, def),
    ruedasTren,
    atrasM: caja.isEmpty() ? 0 : Math.max(0, -caja.min.z),
    adelanteM: caja.isEmpty() ? 0 : Math.max(0, caja.max.z),
    motivo: ruedasTren > 0 ? null : 'sin ruedas de tren: no sigue la vía',
  };
}

function masaDe(g: GrafoVehiculo, def: BuscarDef): number {
  return g.piezas.reduce((s, p) => s + (def(p.tipo) ? masaPiezaKg(def(p.tipo)!, p) : 0), 0);
}

/** Masa en t con una cifra decimal (o en kg bajo 1 t): «1,0 t», «380 kg». */
export function textoMasa(kg: number): string {
  return kg >= 1000 ? `${formatear(kg / 1000, 1)} t` : `${formatear(kg, 0)} kg`;
}

/** Lo elegido, en orden (la primera va adelante): el plano de cada una y su id en el convoy (el mismo plano puede ir varias veces). */
export interface Elegida {
  id: string;
  plano: string;
}

/** Un id para la creación n.º `i` de un plano en el convoy: el id del plano y su número si se repite («plano-vagon-2»). */
export function idElegida(elegidas: readonly Elegida[], plano: string): string {
  let n = elegidas.filter((e) => e.plano === plano).length + 1;
  let id = n === 1 ? plano : `${plano}-${n}`;
  while (elegidas.some((e) => e.id === id)) id = `${plano}-${++n}`;
  return id;
}

/** El convoy de lo elegido, en fila desde `inicio` y enganchado en orden. null si no cabe en la vía o no hay nada elegido. */
export function convoyDeElegidas(prep: ViaPreparada, inicio: PosicionEnVia, elegidas: readonly Elegida[], filas: readonly FilaCreacion[]): ConvoyEnVia | null {
  if (elegidas.length === 0) return null;
  const c: CreacionElegida[] = [];
  for (const e of elegidas) {
    const f = filas.find((x) => x.plano === e.plano);
    if (!f || f.motivo) return null;
    c.push({ id: e.id, plano: e.plano, atrasM: f.atrasM, adelanteM: f.adelanteM });
  }
  return convoyEnFila(prep, inicio, c);
}

/** La hoja «Poner en la vía»: una fila por creación guardada y la fila del tren armado (en orden, con «Quitar»). */
export function htmlHojaConvoy(filas: readonly FilaCreacion[], elegidas: readonly Elegida[]): string {
  const nombre = (plano: string) => filas.find((f) => f.plano === plano)?.nombre ?? plano;
  const lista = filas
    .map((f) => {
      const cuantas = elegidas.filter((e) => e.plano === f.plano).length;
      const datos = `${textoMasa(f.masaKg)} · ${f.ruedasTren} ${f.ruedasTren === 1 ? 'rueda' : 'ruedas'} de tren`;
      if (f.motivo) {
        return `<li class="bl-convoy-fila" aria-disabled="true"><span class="bl-convoy-fila__nombre">${escapar(f.nombre)}</span><span class="bl-convoy-fila__motivo">— ${escapar(f.motivo)}</span></li>`;
      }
      return `<li class="bl-convoy-fila"><span class="bl-convoy-fila__nombre">${escapar(f.nombre)}</span><span class="bl-convoy-fila__datos">${escapar(datos)}${cuantas > 0 ? ` · ${cuantas} en la vía` : ''}</span><button type="button" class="bl-boton bl-convoy-poner" data-poner="${escapar(f.plano)}" aria-label="Poner ${escapar(f.nombre)} en la vía">Poner</button></li>`;
    })
    .join('');
  const tren = elegidas.length
    ? elegidas
        .map(
          (e, i) =>
            `<li class="bl-convoy-tren__item"><span>${i === 0 ? 'Detrás de la tuya: ' : ''}${escapar(nombre(e.plano))}</span><button type="button" class="bl-boton bl-convoy-quitar" data-quitar="${escapar(e.id)}" aria-label="Quitar ${escapar(nombre(e.plano))} (${i + 1}.º)">Quitar</button></li>`,
        )
        .join('')
    : '<li class="bl-convoy-tren__vacio">Nada enganchado todavía: pon una creación con ruedas de tren. Van en fila detrás de la tuya, que es la que manejas.</li>';
  const masa = elegidas.reduce((s, e) => s + (filas.find((f) => f.plano === e.plano)?.masaKg ?? 0), 0);
  return `<h3 id="bl-convoy-titulo">Poner en la vía</h3>
  <p class="bl-convoy-sub">Tus creaciones guardadas en Planos</p>
  <ul class="bl-convoy-lista" aria-labelledby="bl-convoy-titulo">${lista || '<li class="bl-convoy-tren__vacio">No hay creaciones guardadas.</li>'}</ul>
  <h4>En la vía${elegidas.length ? ` · ${elegidas.length} ${elegidas.length === 1 ? 'creación' : 'creaciones'} · ${escapar(textoMasa(masa))}` : ''}</h4>
  <ol class="bl-convoy-tren">${tren}</ol>`;
}

// — La prueba: placa del tren y enganches —

/** La placa del tren: «1 creación · 380 kg» o «3 creaciones · 1,0 t» (con la masa de todas las creaciones del convoy). */
export function textoPlacaTren(creaciones: readonly { masaKg: number }[], cuerpos = 1): string {
  const n = creaciones.length;
  const masa = creaciones.reduce((s, c) => s + c.masaKg, 0);
  return `${n} ${n === 1 ? 'creación' : 'creaciones'}${cuerpos > 1 ? ` · ${cuerpos} cuerpos` : ''} · ${textoMasa(masa)}`;
}

/** La masa de un grafo, en kg (la suma de sus piezas). */
export function masaGrafoKg(g: GrafoVehiculo, def: BuscarDef): number {
  return masaDe(g, def);
}

/** Cuánto arrastra un enganche: las creaciones detrás de él (las del lado `b` en adelante, en el orden del convoy) y su masa. */
export function arrastra(convoy: ConvoyEnVia, idEnganche: string, masaDe: (creacion: string) => number): { creaciones: number; masaKg: number } {
  const g = convoy.enganches.find((x) => x.id === idEnganche);
  if (!g) return { creaciones: 0, masaKg: 0 };
  const orden = convoy.creaciones.map((c) => c.id);
  const desde = Math.max(orden.indexOf(g.a.creacion), orden.indexOf(g.b.creacion));
  const detras = orden.slice(desde);
  return { creaciones: detras.length, masaKg: detras.reduce((s, c) => s + masaDe(c), 0) };
}

/** La fuerza de un enganche como cifra (en N, medida). Suelto, «—» con su motivo; esperando (aún no se tocan), «—» con el suyo. */
export function cifraEnganche(nombre: string, e: EstadoEnganche): Cifra {
  const c: Cifra = {
    nombre: `Enganche ${nombre}`,
    valor: e.estado === 'enganchado' ? Math.abs(e.fuerzaN) : null,
    unidad: 'N',
    estimada: false,
    decimales: 0,
    queLaMueve: `Sube con la masa de lo que arrastra, al acelerar, al frenar y en la cuesta; baja yendo parejo en llano. Aguanta ${formatear(e.fuerzaMaxN, 0)} N: si lo pasa, se suelta.`,
  };
  if (e.estado === 'suelto') c.motivo = 'suelto: pasó lo que aguanta; se vuelve a enganchar al tocarse';
  if (e.estado === 'esperando') c.motivo = `sin enganchar: los extremos están a ${formatear(e.separacionM, 2)} m`;
  return c;
}

/** Tono del chip: normal, cerca (≥ 80 % de lo que aguanta) o pasado (suelto). */
export function tonoChip(e: EstadoEnganche): 'normal' | 'cerca' | 'pasado' {
  if (e.estado === 'suelto') return 'pasado';
  return usoEnganche(e) >= FRACCION_CERCA_ENGANCHE ? 'cerca' : 'normal';
}

/** Los chips de los enganches (uno por enganche, en el orden del convoy): botones con su fuerza en N; `abierto` marca el del detalle. */
export function htmlChipsEnganches(enganches: readonly { id: string; nombre: string }[], estados: readonly EstadoEnganche[], abierto: string | null = null): string {
  return enganches
    .map((g) => {
      const e = estados.find((x) => x.id === g.id);
      if (!e) return '';
      const c = cifraEnganche(g.nombre, e);
      const valor = c.valor === null ? '—' : `${formatear(c.valor, 0)} N`;
      const sentido = e.estado === 'enganchado' ? (e.fuerzaN < 0 ? ' (empuja)' : ' (tira)') : e.estado === 'suelto' ? ' (suelto)' : '';
      return `<button type="button" class="bl-chip-enganche bl-chip-enganche--${tonoChip(e)}" data-enganche="${escapar(g.id)}" data-estado="${e.estado}" aria-expanded="${abierto === g.id}" aria-label="${escapar(`${c.nombre}: ${valor}${sentido}. ${c.motivo ?? ''}`)}" title="${escapar(c.queLaMueve)}"><span class="bl-chip-enganche__nombre">${escapar(g.nombre)}</span> <span class="bl-chip-enganche__valor">${escapar(valor)}</span></button>`;
    })
    .join('');
}

/** El detalle de un enganche (BL-P6 T6): título, cuánto arrastra, «Fuerza ahora» y «Aguanta» (cifras con unidad y qué las mueve) y su uso en %. */
export function htmlDetalleEnganche(nombre: string, e: EstadoEnganche, arrastrado: { creaciones: number; masaKg: number }): string {
  const ahora = cifraEnganche(nombre, e);
  ahora.nombre = 'Fuerza ahora';
  const aguanta: Cifra = {
    nombre: 'Aguanta',
    valor: e.fuerzaMaxN,
    unidad: 'N',
    estimada: false,
    decimales: 0,
    queLaMueve: 'La fuerza máxima del enganche: pasado esto se suelta (no se rompe) y se vuelve a enganchar al tocarse.',
  };
  const pct = Math.round(usoEnganche(e) * 100);
  const uso =
    e.estado === 'suelto'
      ? 'Se soltó: pasó lo que aguanta. Acerca las creaciones despacio para volver a engancharlas.'
      : `Al ${pct} % de lo que aguanta. Desde el 80 % se pinta amarillo y al pasar el 100 % rojo y se suelta, como cualquier pieza del diagnóstico.`;
  return `<h3>Enganche · ${escapar(nombre)}</h3>
  <p class="bl-convoy-sub">Arrastra ${arrastrado.creaciones} ${arrastrado.creaciones === 1 ? 'creación' : 'creaciones'} · ${escapar(textoMasa(arrastrado.masaKg))}</p>
  <div class="bl-convoy-cifras">${htmlCifra(ahora)}${htmlCifra(aguanta)}</div>
  <p class="bl-convoy-uso">${escapar(uso)}</p>
  <div class="bl-via-pie"><button type="button" class="bl-boton" data-cerrar>Cerrar</button></div>`;
}

// — La clase: pone el HTML en el DOM y avisa —

/** Lo que la pantalla del convoy avisa: lo elegido cambió, o se abrió o cerró el detalle de un enganche (mientras está abierto, los ejes vuelven a 0). */
export interface AvisosConvoy {
  alCambiar?: (elegidas: Elegida[]) => void;
  alDetalle?: (abierto: boolean) => void;
}

/**
 * La pantalla del convoy: la hoja para elegir creaciones y, en la prueba, la placa del tren y los chips de los enganches. Solo DOM; las cifras y el texto salen de
 * las funciones de arriba.
 */
export class PantallaConvoy {
  readonly hoja: HTMLElement;
  readonly chips: HTMLElement;
  readonly placa: HTMLElement;
  readonly detalle: HTMLElement;
  /** La fila del HUD con la placa y los chips. */
  readonly fila: HTMLElement;
  private filas: FilaCreacion[] = [];
  private elegidas: Elegida[] = [];
  private enganches: { id: string; nombre: string }[] = [];
  private estados: EstadoEnganche[] = [];
  private convoy: ConvoyEnVia | null = null;
  private masas = new Map<string, number>();
  private abierto: string | null = null;

  constructor(
    raiz: HTMLElement,
    private readonly avisos: AvisosConvoy = {},
  ) {
    // BL-T8-CIERRE (BL-F8-VIVO 3–5): la hoja va en el contenedor de hojas (el lugar de la hoja de la vía, que se esconde mientras está abierta), así no tapa las
    // stats (CH) ni la paleta (M); la placa y los chips van en una fila dentro del HUD, bajo su aviso: no se cruzan con el aviso, el HUD ni el joystick.
    const hojas = raiz.querySelector<HTMLElement>('.bl-hojas');
    this.hoja = crear('section', hojas ? 'bl-vista bl-hoja bl-hoja--convoy' : 'bl-hoja bl-hoja--convoy bl-hoja--convoy-suelta', hojas ?? raiz);
    this.hoja.setAttribute('aria-label', 'Poner en la vía');
    this.hoja.hidden = true;
    const hud = raiz.querySelector<HTMLElement>('.bl-hud');
    this.fila = crear('div', 'bl-tren-fila', hud ?? raiz);
    this.fila.hidden = true;
    this.placa = crear('div', 'bl-placa-tren', this.fila);
    this.placa.hidden = true;
    this.chips = crear('div', 'bl-chips-enganche', this.fila);
    this.chips.setAttribute('role', 'group');
    this.chips.setAttribute('aria-label', 'Enganches');
    this.chips.hidden = true;
    this.detalle = crear('section', 'bl-hoja bl-hoja--capa bl-hoja--enganche', raiz);
    this.detalle.setAttribute('role', 'dialog');
    this.detalle.hidden = true;
    this.hoja.addEventListener('click', (ev) => {
      const b = (ev.target as HTMLElement).closest('button');
      if (!b) return;
      if (b.dataset.poner) this.poner(b.dataset.poner);
      else if (b.dataset.quitar) this.quitar(b.dataset.quitar);
    });
    this.chips.addEventListener('click', (ev) => {
      const b = (ev.target as HTMLElement).closest<HTMLButtonElement>('button[data-enganche]');
      if (b) this.abrir(this.abierto === b.dataset.enganche ? null : b.dataset.enganche!);
    });
    this.detalle.addEventListener('click', (ev) => {
      if ((ev.target as HTMLElement).closest('[data-cerrar]')) this.abrir(null);
    });
    this.detalle.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') (ev.preventDefault(), this.abrir(null));
    });
    for (const el of [this.hoja, this.chips, this.detalle]) {
      // Enter y Espacio sobre un botón de estas hojas son de la hoja: no deben llegar al teclado del juego (Enter = «colocar», que cancela el clic del botón).
      el.addEventListener('keydown', (ev) => {
        if ((ev.key === 'Enter' || ev.key === ' ') && (ev.target as HTMLElement).closest('button')) ev.stopPropagation();
      });
      el.addEventListener('pointerdown', (ev) => ev.stopPropagation());
    }
  }

  // Elegir

  mostrarHoja(planos: readonly PlanoGuardado[], def: BuscarDef, elegidas: readonly Elegida[] = this.elegidas): void {
    this.cargarFilas(planos, def, elegidas);
    this.hoja.hidden = false;
    this.pintarHoja();
  }

  /** Las filas y lo elegido, sin abrir la hoja (`?convoy=N` y las stats del tren). */
  cargarFilas(planos: readonly PlanoGuardado[], def: BuscarDef, elegidas: readonly Elegida[] = this.elegidas): void {
    this.filas = planos.map((p) => filaDePlano(p, def));
    this.elegidas = elegidas.filter((e) => this.filas.some((f) => f.plano === e.plano && !f.motivo));
  }

  /** La masa de lo elegido, en kg (lo que va detrás de la creación del taller). */
  get masaElegidasKg(): number {
    return this.elegidas.reduce((s, e) => s + (this.filas.find((f) => f.plano === e.plano)?.masaKg ?? 0), 0);
  }

  esconderHoja(): void {
    if (this.hoja.hidden) return;
    this.hoja.hidden = true;
  }

  get elegidasAhora(): Elegida[] {
    return [...this.elegidas];
  }

  /** El convoy de lo elegido sobre esta vía, desde `inicio` (null si no cabe o no hay nada). */
  convoySobre(prep: ViaPreparada, inicio: PosicionEnVia): ConvoyEnVia | null {
    return convoyDeElegidas(prep, inicio, this.elegidas, this.filas);
  }

  private poner(plano: string): void {
    this.elegidas.push({ id: idElegida(this.elegidas, plano), plano });
    this.pintarHoja(`[data-poner="${cssEscapar(plano)}"]`);
    this.avisos.alCambiar?.(this.elegidasAhora);
  }

  private quitar(id: string): void {
    const i = this.elegidas.findIndex((e) => e.id === id);
    if (i < 0) return;
    this.elegidas.splice(i, 1);
    this.pintarHoja(this.elegidas[i] ? `[data-quitar="${cssEscapar(this.elegidas[i]!.id)}"]` : '.bl-convoy-poner');
    this.avisos.alCambiar?.(this.elegidasAhora);
  }

  private pintarHoja(foco?: string): void {
    this.hoja.innerHTML = htmlHojaConvoy(this.filas, this.elegidas);
    // El foco sigue en un botón de la hoja (con teclado no se pierde al repintar).
    if (foco) this.hoja.querySelector<HTMLElement>(foco)?.focus();
  }

  // La prueba

  /** Empieza la prueba con este convoy: los nombres de sus enganches y la masa de cada creación (de `SesionPrueba.convoy`). */
  empezarPrueba(convoy: ConvoyEnVia, info: { creaciones: { id: string; masaKg: number }[]; enganches: { id: string; nombre: string }[] }): void {
    this.convoy = convoy;
    this.enganches = info.enganches.map((g) => ({ id: g.id, nombre: g.nombre }));
    this.masas = new Map(info.creaciones.map((c) => [c.id, c.masaKg]));
    this.placa.textContent = textoPlacaTren(info.creaciones);
    this.placa.hidden = false;
    this.fila.hidden = false;
    this.chips.hidden = this.enganches.length === 0;
    this.estados = [];
    this.pintarChips();
  }

  /** Cada cuadro: el estado de los enganches (`Telemetria.enganches`). */
  actualizar(estados: readonly EstadoEnganche[]): void {
    this.estados = [...estados];
    this.pintarChips();
    if (this.abierto) this.pintarDetalle();
  }

  /** BL-T8-CIERRE (BL-F8-VIVO 3): la placa de una prueba en la vía sin convoy (la creación sola, con sus cuerpos si lleva rótulas): «1 creación · 3 cuerpos · 1,1 t». */
  mostrarPlaca(texto: string): void {
    this.convoy = null;
    this.enganches = [];
    this.estados = [];
    this.placa.textContent = texto;
    this.placa.hidden = false;
    this.chips.hidden = true;
    this.fila.hidden = false;
    this.pintarChips();
  }

  salirPrueba(): void {
    this.abrir(null);
    this.placa.hidden = true;
    this.chips.hidden = true;
    this.fila.hidden = true;
    this.convoy = null;
  }

  private pintarChips(): void {
    // BL-T8-CIERRE (BL-F8-VIVO 1): los chips se repintaban con `innerHTML` en cada telemetría (~15 veces/s) y un clic de ratón de 120 ms no los abría: el botón
    // que recibía el `pointerdown` ya no existía al `pointerup`. Ahora, si los mismos enganches siguen en el mismo orden, se cambian solo sus atributos y su texto.
    const plantilla = document.createElement('template');
    plantilla.innerHTML = htmlChipsEnganches(this.enganches, this.estados, this.abierto);
    const nuevos = [...plantilla.content.children] as HTMLElement[];
    const viejos = [...this.chips.children] as HTMLElement[];
    const mismos = nuevos.length === viejos.length && nuevos.every((n, i) => n.dataset.enganche === viejos[i]!.dataset.enganche);
    if (!mismos) {
      // Repintar entero no debe robar el foco del teclado: se recuerda cuál lo tenía.
      const foco = (document.activeElement as HTMLElement | null)?.dataset?.enganche;
      this.chips.replaceChildren(...nuevos);
      if (foco) this.chips.querySelector<HTMLElement>(`[data-enganche="${cssEscapar(foco)}"]`)?.focus();
    } else nuevos.forEach((n, i) => copiarEnSitio(n, viejos[i]!));
    this.chips.dataset.cuantos = String(nuevos.length);
  }

  private abrir(id: string | null): void {
    const antes = this.abierto;
    this.abierto = id;
    this.detalle.hidden = id === null;
    this.placa.classList.toggle('bl-placa-tren--escondida', id !== null);
    if (id) this.pintarDetalle();
    this.pintarChips();
    if (id) this.detalle.querySelector<HTMLElement>('[data-cerrar]')?.focus();
    else if (antes) this.chips.querySelector<HTMLElement>(`[data-enganche="${cssEscapar(antes)}"]`)?.focus();
    if ((antes === null) !== (id === null)) this.avisos.alDetalle?.(id !== null);
  }

  private pintarDetalle(): void {
    const g = this.enganches.find((x) => x.id === this.abierto);
    const e = this.estados.find((x) => x.id === this.abierto);
    if (!g || !e || !this.convoy) return;
    const tenia = document.activeElement && this.detalle.contains(document.activeElement);
    this.detalle.innerHTML = htmlDetalleEnganche(g.nombre, e, arrastra(this.convoy, g.id, (c) => this.masas.get(c) ?? 0));
    if (tenia) this.detalle.querySelector<HTMLElement>('[data-cerrar]')?.focus();
  }
}

/** Pasa a `viejo` los atributos y el texto de `nuevo` (el mismo chip, otro cuadro) sin reemplazar el elemento: el clic en curso no se pierde. */
export function copiarEnSitio(nuevo: Element, viejo: Element): void {
  for (const a of [...viejo.attributes]) if (!nuevo.hasAttribute(a.name)) viejo.removeAttribute(a.name);
  for (const a of [...nuevo.attributes]) if (viejo.getAttribute(a.name) !== a.value) viejo.setAttribute(a.name, a.value);
  const hn = [...nuevo.children];
  const hv = [...viejo.children];
  if (hn.length !== hv.length || hn.some((h, i) => h.tagName !== hv[i]!.tagName)) {
    if (viejo.innerHTML !== nuevo.innerHTML) viejo.innerHTML = nuevo.innerHTML;
    return;
  }
  if (hn.length === 0) {
    if (viejo.textContent !== nuevo.textContent) viejo.textContent = nuevo.textContent;
    return;
  }
  hn.forEach((h, i) => copiarEnSitio(h, hv[i]!));
}

function crear(tag: string, clase: string, padre: HTMLElement): HTMLElement {
  const el = document.createElement(tag);
  el.className = clase;
  padre.appendChild(el);
  return el;
}

function cssEscapar(t: string): string {
  return typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(t) : t.replace(/["\\]/g, '\\$&');
}
