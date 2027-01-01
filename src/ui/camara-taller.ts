// Nodo `interfaz-informacion` (BL-VR-4): los botones de la cámara del taller, para toque y ratón (las teclas hacen lo mismo).
// Una columna en la esquina de arriba a la izquierda de la zona libre (F9, `Seleccion.md` § Cuenta de primer nivel): Encuadrar (junta Enfocar y Ver todo:
// lo elegido, o todo si no hay nada; teclas F e Inicio), Vistas y, al final, Capas (la pone `capas.ts`). Duplicar, Copiar y Pegar pasan a la barra contextual.
// «Vistas» abre una hoja (F20, `VerYCorte.md`): desde dónde mirar, cómo se ve todo, qué mirar por dentro y el frente del vehículo. Los botones de los dos grupos del medio los da de alta
// cada nodo en `ctx.entradasVista`.
// Cada botón pasa por las acciones abstractas de `entrada-controles` (`pulsar`): ningún botón mueve la cámara por su cuenta.
import './camara-taller.css';
import type { BotonEntrada } from '../contratos/entrada';
import { GRUPOS_VISTA, TITULO_GRUPO_VISTA, type EntradaVista, type Registro } from '../contratos/inspector';
import { EVENTO_VISTA_TALLER, VISTAS, type DetalleVistaTaller, type IdVista } from '../render/vistas-taller';
import { engancharAyuda, textoAyuda } from './barra-contextual';
import { escapar } from './cifras';
import { claseTamano, esTelefonoClase } from './clase-tamano';
import { EVENTO_ZONA_LIBRE, type Caja, type Reserva } from './zona-libre';

const BOTON_DE_VISTA: Record<IdVista, BotonEntrada> = {
  frente: 'vistaFrente',
  atras: 'vistaAtras',
  izquierda: 'vistaIzquierda',
  derecha: 'vistaDerecha',
  arriba: 'vistaArriba',
  abajo: 'vistaAbajo',
};

/** Dónde va cada vista en la cuadrícula de 3 × 3 (fila, columna), como un cubo de vistas desplegado: arriba y abajo en la columna del medio. */
const LUGAR: Record<IdVista, [number, number]> = { arriba: [1, 2], izquierda: [2, 1], frente: [2, 2], derecha: [2, 3], abajo: [3, 2], atras: [3, 3] };

/** El rótulo del botón «Vistas»: «3D» en la vista libre, el nombre de la vista exacta si hay una. */
export function rotuloVista(vista: IdVista | null): string {
  return vista ? VISTAS.find((v) => v.id === vista)!.nombre : '3D';
}

/** El botón de entrada que dispara «Encuadrar»: enfocar lo elegido, o ver todo si no hay nada elegido (o no se sabe). */
export function botonEncuadrar(haySeleccion: boolean | null): BotonEntrada {
  return haySeleccion ? 'enfocar' : 'verTodo';
}

/**
 * Dónde poner la columna: dentro de la zona libre, a `margen` px de su esquina de arriba a la izquierda. `tapa` (BL-VR-22) es el grupo de la izquierda
 * de la barra («◀ Taller», Blocky, el modo y los FPS): si la columna caería encima (en «A» con Lógica abierta la paleta se esconde y la zona libre
 * empieza en x = 0), baja hasta debajo de él.
 */
export function lugarColumna(r: Reserva, margen = 8, tapa: Caja | null = null): { izquierda: number; arriba: number } {
  const izquierda = Math.round(r.izquierda + margen);
  let arriba = Math.round(r.arriba + margen);
  if (tapa && izquierda < tapa.derecha && arriba < tapa.abajo) arriba = Math.round(tapa.abajo + margen);
  return { izquierda, arriba };
}

/** El grupo de la izquierda de la barra que la columna no debe tapar: la caja que junta lo que se ve de «◀ Taller», la marca, el modo y los FPS. */
function grupoIzquierdoBarra(): Caja | null {
  let caja: Caja | null = null;
  for (const el of document.querySelectorAll<HTMLElement>('.bl-barra > .bl-subir, .bl-barra > .bl-marca, .bl-barra > .bl-modo, .bl-barra > .bl-fps')) {
    if (el.hidden) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    caja = caja
      ? { izquierda: Math.min(caja.izquierda, r.left), arriba: Math.min(caja.arriba, r.top), derecha: Math.max(caja.derecha, r.right), abajo: Math.max(caja.abajo, r.bottom) }
      : { izquierda: r.left, arriba: r.top, derecha: r.right, abajo: r.bottom };
  }
  return caja;
}

/** La tecla de cada vista, para la ayuda de «Vistas» (de `VISTAS`: 1 a 6, y 0 la libre). */
const TECLAS_VISTAS = `${VISTAS.map((v) => v.tecla).sort()[0]}–${VISTAS.map((v) => v.tecla).sort().at(-1)}, 0 libre`;

/**
 * La columna de la cámara y su hoja de vistas (puro, para las pruebas). BL-MJ-10: cada botón lleva `aria-label` o nombre a la vista y una ayuda
 * (`data-ayuda` o `title`) con su tecla; en «A» se ve el nombre «Vistas» bajo el rótulo, como «Encuadrar».
 */
export function htmlCamaraTaller(): string {
  const vistas = VISTAS.map((v) => {
    const [f, c] = LUGAR[v.id];
    return `<button type="button" class="bl-boton bl-camara-taller__vista" style="grid-row:${f};grid-column:${c}" data-boton="${BOTON_DE_VISTA[v.id]}" data-vista="${v.id}" data-prueba="vista-${v.id}" aria-pressed="false" data-ayuda="${textoAyuda(`Vista ${v.nombre.toLowerCase()}`, v.tecla)}" title="Vista ${v.nombre.toLowerCase()}, exacta y sin perspectiva (tecla ${v.tecla})">${v.nombre} <kbd>${v.tecla}</kbd></button>`;
  }).join('');
  return `
      <div class="bl-camara-taller__columna">
        <button type="button" class="bl-boton bl-camara-taller__boton bl-camara-taller__encuadrar" data-encuadrar data-prueba="encuadrar" data-ayuda="${textoAyuda('Encuadrar', 'F, Inicio')}" title="Encuadrar: centra la cámara en lo elegido, o en todo el vehículo si no hay nada elegido (F, Inicio)" aria-label="Encuadrar"><span aria-hidden="true">⌖</span><span class="bl-camara-taller__nombre">Encuadrar</span></button>
        <button type="button" class="bl-boton bl-camara-taller__boton bl-camara-taller__vistas" data-abrir="vistas" data-prueba="vistas" aria-expanded="false" data-ayuda="${textoAyuda('Vistas exactas', TECLAS_VISTAS)}" title="Vistas exactas y frente del vehículo (${TECLAS_VISTAS})" aria-label="Vistas: 3D"><span class="bl-camara-taller__rotulo">3D</span><span class="bl-camara-taller__nombre bl-camara-taller__nombre--amplio" aria-hidden="true">Vistas</span></button>
      </div>
      <section class="bl-camara-taller__hoja bl-vistas" data-prueba="hoja-vistas" hidden aria-label="Vistas">
        <h3 class="bl-camara-taller__titulo">Mirar desde</h3>
        <div class="bl-camara-taller__cubo">${vistas}</div>
        <button type="button" class="bl-boton bl-camara-taller__ancho" data-boton="vistaLibre" data-prueba="vista-libre" data-vista="libre" aria-pressed="true" data-ayuda="${textoAyuda('Vista 3D libre', '0')}" title="Volver a la vista libre en perspectiva (tecla 0)">3D libre <kbd>0</kbd></button>
        <div class="bl-vistas-grupos"></div>
        <h3 class="bl-camara-taller__titulo">Frente del vehículo</h3>
        <p class="bl-camara-taller__nota">El frente es hacia donde apunta la flecha del suelo. Si armaste mirando a otro lado, gira el vehículo:</p>
        <div class="bl-camara-taller__fila">
          <button type="button" class="bl-boton" data-boton="frenteIzquierda" data-prueba="frente-izquierda" data-ayuda="Izquierda al frente: gira 90° (Ctrl+Z deshace)" title="Gira el vehículo 90°: su lado izquierdo pasa a ser el frente (se deshace con Ctrl+Z)"><span aria-hidden="true">⟲</span> Izquierda al frente</button>
          <button type="button" class="bl-boton" data-boton="frenteDerecha" data-prueba="frente-derecha" data-ayuda="Derecha al frente: gira 90° (Ctrl+Z deshace)" title="Gira el vehículo 90°: su lado derecho pasa a ser el frente (se deshace con Ctrl+Z)">Derecha al frente <span aria-hidden="true">⟳</span></button>
        </div>
      </section>`;
}

/** Los grupos con los botones que dio de alta cada nodo. Uno impedido dice por qué. Pura. */
export function htmlEntradasVista(entradas: readonly EntradaVista[]): string {
  return GRUPOS_VISTA.map((grupo) => {
    const suyas = entradas.filter((e) => e.grupo === grupo);
    if (!suyas.length) return '';
    const botones = suyas.map((e) => {
      const no = e.impedida();
      return `<button type="button" class="bl-boton bl-vistas-entrada" data-entrada="${escapar(e.id)}" data-prueba="vista-${escapar(e.id)}" aria-pressed="${e.encendida()}"${no ? ' aria-disabled="true"' : ''}><span aria-hidden="true">${escapar(e.icono)}</span><span>${escapar(e.titulo)}${no ? `<small>${escapar(no)}</small>` : ''}</span></button>`;
    });
    // «Mirar desde» ya tiene su título, sobre las seis vistas.
    const titulo = grupo === 'mirar-desde' ? '' : `<h3 class="bl-camara-taller__titulo">${TITULO_GRUPO_VISTA[grupo]}</h3>`;
    return `${titulo}<div class="bl-vistas-grupo" role="group" aria-label="${TITULO_GRUPO_VISTA[grupo]}">${botones.join('')}</div>`;
  }).join('');
}

export class CamaraTallerUI {
  private readonly raiz: HTMLElement;
  private readonly hoja: HTMLElement;
  private readonly botonVistas: HTMLButtonElement;
  /** ¿Hay algo elegido? Lo dice el cierre (`fijarHaySeleccion`); null hasta entonces: Encuadrar ve todo. */
  private haySeleccion: boolean | null = null;

  constructor(
    contenedor: HTMLElement,
    private readonly pulsar: (b: BotonEntrada) => void,
    reservaInicial: Reserva,
  ) {
    this.raiz = document.createElement('div');
    this.raiz.className = 'bl-camara-taller';
    this.raiz.dataset.prueba = 'camara-taller';
    this.raiz.setAttribute('role', 'toolbar');
    this.raiz.setAttribute('aria-label', 'Cámara del taller');
    this.raiz.innerHTML = htmlCamaraTaller();
    engancharAyuda(this.raiz);
    contenedor.appendChild(this.raiz);
    this.hoja = this.raiz.querySelector<HTMLElement>('.bl-camara-taller__hoja')!;
    this.botonVistas = this.raiz.querySelector<HTMLButtonElement>('[data-abrir="vistas"]')!;
    this.raiz.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
      if (!b) return;
      if (b.dataset.abrir) {
        this.abrirHoja(this.hoja.hidden !== false);
        return;
      }
      if (b.dataset.encuadrar !== undefined) {
        this.pulsar(botonEncuadrar(this.haySeleccion));
        return;
      }
      if (b.dataset.entrada) {
        const entrada = this.entradas?.lista.find((x) => x.id === b.dataset.entrada);
        if (!entrada || entrada.impedida()) return;
        entrada.tocar();
        return this.abrirHoja(false);
      }
      const accion = b.dataset.boton as BotonEntrada | undefined;
      if (accion) this.pulsar(accion);
      // BL-T11-ARREGLOS (BL-F11-VIVO 7): elegir una vista cierra la hoja en todos los tamaños (en laptop e iPad también tapaba la escena); girar el frente
      // la deja abierta para girar otra vez.
      if (accion && accion !== 'frenteIzquierda' && accion !== 'frenteDerecha') this.abrirHoja(false);
    });
    // Esc y un toque fuera de la hoja la cierran (como el menú de Capas). El Esc que la cierra queda usado: `subirNivel` no suelta además lo elegido.
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !this.hoja.hidden) (e.preventDefault(), this.abrirHoja(false));
    });
    document.addEventListener(
      'pointerdown',
      (e) => {
        if (this.hoja.hidden) return;
        const t = e.target as Node;
        if (!this.hoja.contains(t) && !this.botonVistas.contains(t)) this.abrirHoja(false);
      },
      true,
    );
    // Que tocar los botones no gire la cámara ni elija piezas debajo.
    this.raiz.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.colocar(reservaInicial);
    document.addEventListener(EVENTO_ZONA_LIBRE, (e) => this.colocar((e as CustomEvent<Reserva>).detail));
    // BL-VR-22: «◀ Taller» sale y se va sin cambiar la zona libre; al cambiar lo que se ve de la barra, la columna se recoloca.
    const barra = document.querySelector('.bl-barra');
    if (barra && typeof MutationObserver !== 'undefined') {
      new MutationObserver(() => this.colocar(this.reserva)).observe(barra, { subtree: true, attributes: true, attributeFilter: ['hidden'] });
    }
    document.addEventListener(EVENTO_VISTA_TALLER, (e) => this.marcar((e as CustomEvent<DetalleVistaTaller>).detail.vista));
  }

  private entradas: Registro<EntradaVista> | null = null;

  /** F20: de dónde salen los botones de «Cómo se ve todo» y «Mirar por dentro». */
  ponerEntradas(entradas: Registro<EntradaVista>): void {
    this.entradas = entradas;
    // Solo con la hoja abierta: mientras se arranca, un nodo da de alta lo suyo antes de que exista aquello por lo que `impedida` pregunta.
    entradas.alCambiar(() => !this.hoja.hidden && this.pintarEntradas());
  }

  private pintarEntradas(): void {
    const caja = this.raiz.querySelector<HTMLElement>('.bl-vistas-grupos')!;
    const foco = caja.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.entrada : undefined;
    caja.innerHTML = htmlEntradasVista(this.entradas?.lista ?? []);
    if (foco) [...caja.querySelectorAll<HTMLElement>('[data-entrada]')].find((b) => b.dataset.entrada === foco)?.focus({ preventScroll: true });
  }

  private abrirHoja(si: boolean): void {
    // Lo impedido pudo cambiar sin que nadie avisara.
    if (si) this.pintarEntradas();
    this.hoja.hidden = !si;
    this.botonVistas.setAttribute('aria-expanded', String(si));
  }

  private reserva: Reserva = { arriba: 0, abajo: 0, izquierda: 0, derecha: 0 };

  private colocar(r: Reserva): void {
    this.reserva = r;
    const l = lugarColumna(r, 8, grupoIzquierdoBarra());
    this.raiz.style.left = `${l.izquierda}px`;
    this.raiz.style.top = `${l.arriba}px`;
  }

  /** Marca la vista puesta en la hoja y en el rótulo del botón «Vistas». */
  marcar(vista: IdVista | null): void {
    for (const b of this.raiz.querySelectorAll<HTMLElement>('[data-vista]')) b.setAttribute('aria-pressed', String((b.dataset.vista === 'libre' && !vista) || b.dataset.vista === vista));
    this.raiz.querySelector('.bl-camara-taller__rotulo')!.textContent = rotuloVista(vista);
    this.botonVistas.setAttribute('aria-label', `Vistas: ${rotuloVista(vista)}`);
    this.raiz.dataset.vista = vista ?? 'libre';
  }

  /** F9: si hay algo elegido, Encuadrar enfoca lo elegido; si no, ve todo. Lo llama el cierre al cambiar la selección. */
  fijarHaySeleccion(si: boolean): void {
    this.haySeleccion = si;
    const b = this.raiz.querySelector('[data-encuadrar]');
    b?.setAttribute('title', si ? 'Encuadrar lo elegido (F)' : 'Encuadrar todo el vehículo (Inicio)');
    b?.setAttribute('data-ayuda', si ? textoAyuda('Encuadrar lo elegido', 'F') : textoAyuda('Encuadrar todo el vehículo', 'Inicio'));
  }

  /** Solo en el taller: al probar el vehículo se esconde. */
  mostrar(si: boolean): void {
    this.raiz.hidden = !si;
    if (!si) this.abrirHoja(false);
  }
}
