// Nodo `kit-etapas` (F18, `Instrucciones.md` v2): la pantalla donde lo propio se convierte en kit y se cambian sus etapas. Barra propia, el panel con las etapas (una sola abierta),
// los botones de la pieza elegida y los avisos. Solo dibuja y cuenta lo que se toca: el orden lo cambia `src/kits/orden.ts` y lo engancha `src/arranque/instrucciones.ts`.
// Los nombres de etapas, piezas y vehículos pueden venir de otra persona: salen escapados.
import type { Uid } from '../contratos/comunes';
import { LARGO_MAX_NOMBRE_ETAPA } from '../contratos/kit';
import { escapar } from './cifras';
import { teclasDeBotonPropias } from './primeros-pasos';
import './instrucciones.css';

export interface FilaInstr {
  uid: Uid;
  nombre: string;
  /** El dibujo de la paleta: HTML del juego (`IconoDePieza`), nunca de un plano. */
  icono: string;
}
export interface EtapaInstr {
  nombre: string;
  piezas: number;
  /** Se arma en la mesa: es de un conjunto. */
  mesa: boolean;
}

export type BotonPieza = 'anterior' | 'siguiente' | 'partir' | 'juntar';
export type AvisoInstr =
  | { tipo: 'aire'; titulo: string; texto: string }
  | { tipo: 'partida'; titulo: string; texto: string };

/** Lo que muestra la pantalla. Los índices van desde 0. */
export interface VistaInstr {
  nombre: string;
  piezas: number;
  etapas: EtapaInstr[];
  abierta: number;
  /** Las piezas de la etapa abierta. */
  filas: FilaInstr[];
  /** La pieza elegida, y por qué no se puede cada botón (null: se puede). */
  elegida: { uid: Uid; nombre: string; no: Record<BotonPieza, string | null> } | null;
  /** Son las que propone el juego: se explica de dónde salen. */
  propuestas: boolean;
  /** La etapa a la que se le cambia el nombre. */
  nombrando: number | null;
  aviso: AvisoInstr | null;
}

export interface AccionesInstr {
  volver(): void;
  deshacer(): void;
  rehacer(): void;
  armar(): void;
  compartir(): void;
  proponer(): void;
  abrirEtapa(i: number): void;
  elegir(uid: Uid | null): void;
  pieza(b: BotonPieza): void;
  empezarNombre(i: number): void;
  /** Con null se queda el de antes. */
  terminarNombre(i: number, texto: string | null): void;
  /** ↑ y ↓: la pieza de al lado en toda la lista. */
  recorrer(paso: 1 | -1): void;
  /** Por qué esa pieza no puede ir a esa etapa, o null si puede. */
  puedeIr(uid: Uid, etapa: number): string | null;
  soltarEn(uid: Uid, etapa: number): void;
}

const ARRASTRE_PX = 8;
/** La pieza va encima de la yema: 52 px de lado, con su borde de abajo 40 px más arriba (`Instrucciones.md`). */
const LADO_PX = 52;
const SOBRE_YEMA_PX = 40;
/** A cuánto del borde de la lista empieza a correrse sola mientras se arrastra, y cuánto por cuadro. */
const BORDE_PX = 40;
const CORRE_PX = 10;
const TECLAS = '↑ ↓ recorren · coma y punto la pasan de etapa · Tab llega a Partir, Juntar y al lápiz · Esc suelta';
const BOTONES: [BotonPieza, string, string, string][] = [
  ['anterior', '↑', 'Etapa anterior', 'Pasa la pieza a la etapa de antes. Tecla ,'],
  ['siguiente', '↓', 'Etapa siguiente', 'Pasa la pieza a la etapa que sigue. Tecla .'],
  ['partir', '⩶', 'Partir aquí', 'Lo que va después de esta pieza pasa a una etapa nueva'],
  ['juntar', '⇳', 'Juntar etapas', 'Une esta etapa con la de antes; la primera, con la que sigue'],
];
const cuantas = (n: number, una: string): string => `${n} ${una}${n === 1 ? '' : 's'}`;

/** El HTML de cada etapa de la lista. Pura. */
export function htmlEtapas(v: VistaInstr): string[] {
  const fila = (f: FilaInstr) =>
    `<li><button type="button" class="bl-instr-fila" data-instr-pieza="${escapar(f.uid)}" data-foco="pieza-${escapar(f.uid)}" aria-pressed="false"><span class="bl-instr-fila__icono" aria-hidden="true">${f.icono}</span><span class="bl-instr-fila__nombre">${escapar(f.nombre)}</span><span class="bl-instr-asa" data-instr-asa aria-hidden="true" title="Arrástrala a otra etapa">≡</span></button></li>`;
  const cabeza = (e: EtapaInstr, i: number) =>
    v.nombrando === i
      ? `<form class="bl-instr-nombrar"><input type="text" value="${escapar(e.nombre)}" maxlength="${LARGO_MAX_NOMBRE_ETAPA}" aria-label="Nombre de la etapa ${i + 1}" enterkeyhint="done" autocomplete="off" data-prueba="instr-nombre"/><button type="submit" class="bl-boton" data-prueba="instr-listo">Listo</button></form>`
      : `<div class="bl-instr-cabeza"><button type="button" class="bl-instr-titulo" data-instr-abrir="${i}" data-foco="etapa-${i}" aria-expanded="${i === v.abierta}"><span class="bl-instr-numero">${i + 1}</span><span class="bl-instr-textos"><b>${escapar(e.nombre)}</b><small>${cuantas(e.piezas, 'pieza')}${e.mesa ? ' · en la mesa' : ''}</small></span></button><button type="button" class="bl-instr-lapiz" data-instr-nombrar="${i}" data-foco="lapiz-${i}" title="Cambiar el nombre" aria-label="Cambiar el nombre de la etapa ${i + 1}"><span aria-hidden="true">✎</span></button></div>`;
  return v.etapas.map((e, i) => `<li class="bl-instr-etapa" data-instr-etapa="${i}"${i === v.abierta ? ' data-abierta' : ''}>${cabeza(e, i)}${i === v.abierta ? `<ul class="bl-instr-filas" aria-label="Las piezas de la etapa ${i + 1}">${v.filas.map(fila).join('')}</ul>` : ''}</li>`);
}

/** Lo que va al pie de la escena: el aviso, las teclas o la pista, y los botones de la pieza elegida. Pura. */
export function htmlPie(v: VistaInstr, conTeclado: boolean): string {
  const a = v.aviso;
  const aviso = a
    ? `<div class="bl-instr-aviso" data-instr-aviso="${a.tipo}" role="status"><span class="bl-mesa-aviso__icono" aria-hidden="true">${a.tipo === 'aire' ? '!' : '✓'}</span><span class="bl-mesa-aviso__texto"><b>${escapar(a.titulo)}</b> <small>${escapar(a.texto)}</small></span><button type="button" class="bl-boton" data-instr="${a.tipo === 'aire' ? 'proponer' : 'deshacer'}" data-foco="aviso">${a.tipo === 'aire' ? 'Volver al orden propuesto' : 'Deshacer'}</button></div>`
    : '';
  const p = v.elegida;
  const linea =
    v.nombrando !== null
      ? `Intro guarda · Esc deja el de antes · hasta ${LARGO_MAX_NOMBRE_ETAPA} letras`
      : conTeclado
        ? TECLAS
        : p || a
          ? ''
          : `Ves la etapa ${v.abierta + 1} como la verá quien arme tu kit`;
  const pista = linea ? `<p class="bl-instr-pista"${linea === TECLAS ? ' data-instr-teclas' : ''}>${linea}</p>` : '';
  if (!p || v.nombrando !== null) return aviso + pista;
  const boton = ([id, icono, texto, ayuda]: (typeof BOTONES)[number]) =>
    `<button type="button" class="bl-ctx__accion" data-instr-boton="${id}" data-foco="boton-${id}" title="${escapar(p.no[id] ?? ayuda)}"${p.no[id] ? ' aria-disabled="true"' : ''}><span class="bl-ctx__accion-icono" aria-hidden="true">${icono}</span><span class="bl-ctx__accion-nombre">${texto}</span></button>`;
  return `${aviso}${pista}<div class="bl-instr-barra"><div class="bl-instr-placa"><span class="bl-instr-placa__texto"><b>${escapar(p.nombre)}</b><small data-instr-detalle>etapa ${v.abierta + 1} de ${v.etapas.length} · toca una pieza en la escena o en la lista</small></span><button type="button" class="bl-mesa-aviso__cerrar" data-instr="soltar" data-foco="soltar" aria-label="Soltar la pieza" title="Soltar la pieza (Esc)">✕</button></div><div class="bl-ctx" role="toolbar" aria-label="Pieza elegida">${BOTONES.map(boton).join('')}</div></div>`;
}

/** Una pregunta de una línea, con dos salidas, al pie de la escena. */
export interface OfertaInstr {
  id: 'armar' | 'volver';
  titulo: string;
  texto: string;
  principal: string;
  otra: string;
  alAceptar(): void;
}

export class PantallaInstrucciones {
  private readonly deAfuera: HTMLElement[];
  private readonly barra = document.createElement('div');
  private readonly armar = document.createElement('div');
  private readonly panel = document.createElement('aside');
  private readonly lista: HTMLElement;
  private readonly pie = document.createElement('div');
  private readonly oferta = document.createElement('div');
  private readonly llevada = document.createElement('div');
  private readonly menu: HTMLElement;
  private vista: VistaInstr | null = null;
  private firmaLista = '';
  private firmaPie = '';
  private conTeclado = false;
  private porVer = false;
  private dibujadas: string[] = [];
  private lleva: { uid: Uid; nombre: string; icono: string; id: number; x: number; y: number; dedo: boolean; en: number | null; no: string | null; reloj: number } | null = null;

  constructor(
    private readonly raiz: HTMLElement,
    private readonly acciones: AccionesInstr,
  ) {
    const barraTaller = raiz.querySelector('.bl-barra')!;
    this.barra.className = 'bl-instr-arriba';
    this.barra.hidden = true;
    this.barra.innerHTML = `<button type="button" class="bl-boton" data-instr="volver" data-prueba="instr-volver" title="Volver al taller; el kit queda guardado (Esc)"><span aria-hidden="true">◀</span> Taller</button><p class="bl-instr-que"><span>Instrucciones</span> <b data-prueba="instr-de"></b></p>`;
    barraTaller.prepend(this.barra);
    this.armar.className = 'bl-instr-arriba';
    this.armar.hidden = true;
    this.armar.innerHTML = `<div class="bl-pp-mas bl-instr-mas"><button type="button" class="bl-boton" data-instr="mas" data-prueba="instr-mas" aria-haspopup="menu" aria-expanded="false">Más</button><div class="bl-pp-mas__menu" role="menu" hidden><button type="button" role="menuitem" class="bl-pp-mas__item" data-instr="compartir" data-prueba="instr-compartir">Compartir</button><button type="button" role="menuitem" class="bl-pp-mas__item" data-instr="proponer" data-prueba="instr-proponer">Volver al orden propuesto</button></div></div><button type="button" class="bl-boton bl-boton--primario" data-instr="armar" data-prueba="instr-armar" title="Lo abre como lo verá quien lo arme">Armar el kit <span aria-hidden="true">▶</span></button>`;
    barraTaller.append(this.armar);
    this.menu = this.armar.querySelector('[role="menu"]')!;

    const [paleta, stats] = [raiz.querySelector<HTMLElement>('.bl-paleta')!, raiz.querySelector<HTMLElement>('.bl-hojas .bl-stats')!];
    this.deAfuera = [paleta, stats];
    this.panel.className = 'bl-stats bl-instr';
    this.panel.dataset.prueba = 'instrucciones';
    this.panel.setAttribute('aria-label', 'Etapas del kit');
    this.panel.hidden = true;
    this.panel.innerHTML = `<header class="bl-instr-encabezado"><h2>Etapas</h2><span class="bl-guia-cuenta" data-prueba="instr-cuenta"></span></header><p class="bl-instr-intro">El juego las propone, de abajo hacia arriba y de 6 en 6. Toca una pieza para cambiarla de etapa.</p><ol class="bl-instr-lista"></ol>`;
    this.lista = this.panel.querySelector('.bl-instr-lista')!;
    stats.after(this.panel);

    this.pie.className = 'bl-instr-pie';
    this.pie.hidden = true;
    this.oferta.className = 'bl-mesa-aviso bl-instr-oferta';
    this.oferta.setAttribute('role', 'status');
    this.oferta.hidden = true;
    this.llevada.className = 'bl-instr-llevada';
    this.llevada.setAttribute('aria-hidden', 'true');
    this.llevada.hidden = true;
    raiz.append(this.pie, this.oferta, this.llevada);

    for (const e of [this.barra, this.armar, this.panel, this.pie, this.oferta]) {
      teclasDeBotonPropias(e);
      e.addEventListener('pointerdown', (ev) => ev.stopPropagation());
    }
    for (const e of [this.barra, this.armar, this.pie]) e.addEventListener('click', (ev) => this.alClic(ev));
    this.armar.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || this.menu.hidden) return;
      e.preventDefault();
      e.stopPropagation();
      this.abrirMenu(false);
      this.armar.querySelector<HTMLElement>('[data-instr="mas"]')!.focus();
    });
    window.addEventListener('pointerdown', (e) => void (!this.menu.hidden && !(e.target as Element).closest('.bl-instr-mas') && this.abrirMenu(false)), true);
    this.oirLista();
    this.oirArrastre();
    for (const c of ['focusin', 'focusout']) raiz.addEventListener(c, () => queueMicrotask(() => this.mirarFoco()));
  }

  get abierta(): boolean {
    return this.vista !== null;
  }
  get arrastrando(): boolean {
    return !!this.lleva;
  }
  get nombrando(): boolean {
    return this.vista?.nombrando != null;
  }

  // — Lo que se toca —

  private abrirMenu(si: boolean): void {
    this.menu.hidden = !si;
    this.armar.querySelector('[data-instr="mas"]')!.setAttribute('aria-expanded', String(si));
    if (si) this.menu.querySelector<HTMLElement>('button')!.focus({ preventScroll: true });
  }

  private alClic(e: Event): void {
    const t = e.target as Element;
    const b = t.closest<HTMLElement>('[data-instr-boton]')?.dataset.instrBoton as BotonPieza | undefined;
    if (b) return this.acciones.pieza(b);
    const que = t.closest<HTMLElement>('[data-instr]')?.dataset.instr;
    if (que === 'mas') return this.abrirMenu(this.menu.hidden === true);
    this.abrirMenu(false);
    if (que === 'volver') this.acciones.volver();
    else if (que === 'armar') this.acciones.armar();
    else if (que === 'compartir') this.acciones.compartir();
    else if (que === 'proponer') this.acciones.proponer();
    else if (que === 'deshacer') this.acciones.deshacer();
    else if (que === 'soltar') this.acciones.elegir(null);
  }

  private oirLista(): void {
    const { lista, acciones } = this;
    const campo = (): HTMLInputElement | null => lista.querySelector('input');
    lista.addEventListener('click', (e) => {
      const t = e.target as Element;
      const lapiz = t.closest<HTMLElement>('[data-instr-nombrar]')?.dataset.instrNombrar;
      if (lapiz !== undefined) return acciones.empezarNombre(Number(lapiz));
      const etapa = t.closest<HTMLElement>('[data-instr-abrir]')?.dataset.instrAbrir;
      if (etapa !== undefined) return acciones.abrirEtapa(Number(etapa));
      const uid = t.closest<HTMLElement>('[data-instr-pieza]')?.dataset.instrPieza;
      if (uid !== undefined) acciones.elegir(uid === this.vista?.elegida?.uid ? null : uid);
    });
    const terminar = (guardar: boolean) => {
      const c = campo();
      const i = this.vista?.nombrando;
      if (c && i != null) acciones.terminarNombre(i, guardar ? c.value : null);
    };
    lista.addEventListener('submit', (e) => (e.preventDefault(), terminar(true)));
    lista.addEventListener('focusout', (e) => {
      if (e.target instanceof HTMLInputElement && e.target.isConnected && !lista.querySelector('form')!.contains(e.relatedTarget as Node | null)) terminar(true);
    });
    lista.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement) {
        // Mientras se escribe el nombre, las teclas no llegan al taller.
        e.stopPropagation();
        if (e.key === 'Escape') (e.preventDefault(), terminar(false));
        return;
      }
      const paso = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
      if (!paso || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
      // Con el foco en la lista, ↑ y ↓ la recorren; en la escena siguen girando la cámara.
      e.preventDefault();
      e.stopPropagation();
      acciones.recorrer(paso);
    });
  }

  // — Arrastrar a otra etapa —

  private oirArrastre(): void {
    let a: { uid: Uid; nombre: string; icono: string; id: number; x: number; y: number; dedo: boolean } | null = null;
    let callar = false;
    this.lista.addEventListener('click', (e) => void (callar && ((callar = false), e.stopImmediatePropagation())), true);
    this.lista.addEventListener('pointerdown', (e) => {
      callar = false;
      const fila = (e.target as Element).closest<HTMLElement>('[data-instr-pieza]');
      const dedo = e.pointerType !== 'mouse';
      // Con el dedo, del asa: lo demás desplaza la lista.
      if (!fila || !e.isPrimary || e.button !== 0 || (dedo && !(e.target as Element).closest('[data-instr-asa]'))) return;
      const f = this.vista!.filas.find((x) => x.uid === fila.dataset.instrPieza)!;
      a = { ...f, id: e.pointerId, x: e.clientX, y: e.clientY, dedo };
    });
    // En la ventana: el puntero se va de la fila enseguida.
    window.addEventListener('pointermove', (e) => {
      if (!a || e.pointerId !== a.id) return;
      if (!this.lleva) {
        if (Math.hypot(e.clientX - a.x, e.clientY - a.y) < ARRASTRE_PX) return;
        this.empezarArrastre(a);
      }
      this.mover(e.clientX, e.clientY);
    });
    const fin = (e: PointerEvent, corte: boolean) => {
      if (!a || e.pointerId !== a.id) return;
      a = null;
      const l = this.lleva;
      if (!l) return;
      callar = !corte && this.lista.contains(e.target as Node);
      this.cortarArrastre();
      if (!corte && l.en !== null) this.acciones.soltarEn(l.uid, l.en);
    };
    window.addEventListener('pointerup', (e) => fin(e, false));
    window.addEventListener('pointercancel', (e) => fin(e, true));
  }

  private empezarArrastre(a: Omit<NonNullable<PantallaInstrucciones['lleva']>, 'en' | 'no' | 'reloj'>): void {
    if (this.vista!.elegida?.uid !== a.uid) this.acciones.elegir(a.uid);
    this.lleva = { ...a, en: null, no: null, reloj: requestAnimationFrame(() => this.correr()) };
    this.llevada.innerHTML = `<span>${a.icono}</span>`;
    this.llevada.hidden = false;
    this.raiz.dataset.instrLleva = 'si';
    this.lista.querySelector(`[data-instr-pieza="${CSS.escape(a.uid)}"]`)?.setAttribute('data-llevada', '');
  }

  /** Quita lo que se arrastra, sin soltarlo en ningún lado. */
  cortarArrastre(): void {
    if (!this.lleva) return;
    cancelAnimationFrame(this.lleva.reloj);
    this.lleva = null;
    this.llevada.hidden = true;
    delete this.raiz.dataset.instrLleva;
    this.lista.querySelectorAll('[data-instr-cae], [data-llevada]').forEach((e) => (e.removeAttribute('data-instr-cae'), e.removeAttribute('data-llevada')));
    this.firmaPie = '';
    this.pintarPie();
  }

  private mover(x: number, y: number): void {
    const l = this.lleva!;
    [l.x, l.y] = [x, y];
    const arriba = l.dedo ? y - SOBRE_YEMA_PX - LADO_PX : y - LADO_PX / 2;
    this.llevada.style.transform = `translate(${(x - LADO_PX / 2).toFixed(1)}px, ${arriba.toFixed(1)}px)`;
    // Cuenta donde está la pieza, que es lo que se ve; no la yema, que la tapa.
    const bajo = document.elementFromPoint(x, arriba + LADO_PX / 2)?.closest<HTMLElement>('[data-instr-etapa]');
    const etapa = bajo && this.lista.contains(bajo) ? Number(bajo.dataset.instrEtapa) : null;
    const sobre = etapa === this.vista!.abierta ? null : etapa;
    if (sobre === l.en) return;
    this.lista.querySelector('[data-instr-cae]')?.removeAttribute('data-instr-cae');
    l.en = sobre;
    l.no = sobre === null ? null : this.acciones.puedeIr(l.uid, sobre);
    if (sobre !== null && !l.no) bajo!.setAttribute('data-instr-cae', '');
    const detalle = this.pie.querySelector('[data-instr-detalle]');
    if (detalle) detalle.textContent = sobre === null ? 'llévala sobre otra etapa' : (l.no ?? `suéltala sobre «${this.vista!.etapas[sobre]!.nombre}» y pasa a la etapa ${sobre + 1}`);
  }

  /** Cerca del borde la lista se corre sola. */
  private correr(): void {
    const l = this.lleva;
    if (!l) return;
    l.reloj = requestAnimationFrame(() => this.correr());
    const r = this.lista.getBoundingClientRect();
    const y = l.dedo ? l.y - SOBRE_YEMA_PX - LADO_PX / 2 : l.y;
    if (l.x < r.left || l.x > r.right) return;
    const paso = y < r.top + BORDE_PX ? -CORRE_PX : y > r.bottom - BORDE_PX ? CORRE_PX : 0;
    const antes = this.lista.scrollTop;
    if (paso) this.lista.scrollTop += paso;
    if (this.lista.scrollTop !== antes) this.mover(l.x, l.y);
  }

  // — Lo que se ve —

  mostrar(v: VistaInstr | null): void {
    const [era, es] = [this.abierta, v !== null];
    if (!v && this.lleva) this.cortarArrastre();
    this.vista = v;
    if (era !== es) {
      this.barra.hidden = this.armar.hidden = this.panel.hidden = this.pie.hidden = !es;
      for (const otro of this.deAfuera) otro.hidden = es;
      this.abrirMenu(false);
      if (es) this.raiz.dataset.instr = 'si';
      else delete this.raiz.dataset.instr;
      this.firmaLista = this.firmaPie = '';
    }
    if (!v) return void (this.lista.replaceChildren(), (this.dibujadas = []));
    const firma = JSON.stringify([v.nombre, v.piezas, v.etapas, v.abierta, v.filas, v.propuestas, v.nombrando]);
    if (firma !== this.firmaLista) {
      this.firmaLista = firma;
      this.barra.querySelector('[data-prueba="instr-de"]')!.textContent = v.nombre;
      this.panel.querySelector('[data-prueba="instr-cuenta"]')!.textContent = `${cuantas(v.piezas, 'pieza')} · ${cuantas(v.etapas.length, 'etapa')}`;
      this.panel.querySelector<HTMLElement>('.bl-instr-intro')!.hidden = !v.propuestas;
      this.menu.querySelector<HTMLButtonElement>('[data-instr="proponer"]')!.disabled = v.propuestas;
      this.conFoco(this.lista, () => this.dibujarLista(htmlEtapas(v)));
      if (v.nombrando !== null) {
        const campo = this.lista.querySelector('input')!;
        campo.focus({ preventScroll: true });
        campo.select();
      }
      this.porVer = true;
    }
    this.marcarElegida(v.elegida?.uid ?? null);
    this.pintarPie();
  }

  /** Vuelve a armar solo las etapas que cambiaron. */
  private dibujarLista(etapas: string[]): void {
    const antes = this.dibujadas;
    this.dibujadas = etapas;
    if (antes.length !== etapas.length || this.lista.childElementCount !== etapas.length) return void (this.lista.innerHTML = etapas.join(''));
    etapas.forEach((html, i) => html !== antes[i] && (this.lista.children[i]!.outerHTML = html));
  }

  /** Elegir otra pieza no vuelve a armar la lista: cambia dos filas. */
  private marcarElegida(uid: Uid | null): void {
    for (const f of this.lista.querySelectorAll<HTMLElement>('[data-instr-pieza]')) {
      const si = String(f.dataset.instrPieza === uid);
      if (f.getAttribute('aria-pressed') === si) continue;
      f.setAttribute('aria-pressed', si);
      this.porVer = true;
    }
  }

  private pintarPie(): void {
    const v = this.vista;
    if (!v || this.lleva) return;
    const html = htmlPie(v, this.conTeclado);
    if (html === this.firmaPie) return;
    this.firmaPie = html;
    this.conFoco(this.pie, () => (this.pie.innerHTML = html));
  }

  /** Vuelve a dibujar sin que quien va con el teclado pierda su sitio. */
  private conFoco(caja: HTMLElement, dibujar: () => void): void {
    const activo = document.activeElement instanceof HTMLElement && caja.contains(document.activeElement) ? document.activeElement : null;
    const foco = activo?.dataset.foco;
    dibujar();
    if (!activo) return;
    const igual = foco && caja.querySelector<HTMLElement>(`[data-foco="${CSS.escape(foco)}"]`);
    (igual || this.filaElegida() || this.lista.querySelector<HTMLElement>('[data-abierta] [data-instr-abrir]'))?.focus({ preventScroll: true });
  }

  private filaElegida(): HTMLElement | null {
    const uid = this.vista?.elegida?.uid;
    return uid === undefined ? null : this.lista.querySelector<HTMLElement>(`[data-instr-pieza="${CSS.escape(uid)}"]`);
  }

  /** Lleva el foco a la fila de la elegida (al recorrer con ↑ y ↓) o al lápiz de una etapa (al terminar su nombre). */
  enfocar(foco: string): void {
    this.lista.querySelector<HTMLElement>(`[data-foco="${CSS.escape(foco)}"]`)?.focus({ preventScroll: true });
  }

  /**
   * La etapa abierta y la pieza elegida quedan a la vista: la lista se corre lo justo. Se llama en cada cuadro, antes de dibujarlo, y hace algo solo si la lista cambió: así el
   * navegador la mide una vez, la misma que va a pintar.
   */
  aLaVista(): void {
    if (!this.porVer) return;
    this.porVer = false;
    const { lista } = this;
    const ver = (e: Element | null) => {
      if (!e) return;
      const [r, caja] = [e.getBoundingClientRect(), lista.getBoundingClientRect()];
      if (r.top < caja.top) lista.scrollTop += r.top - caja.top;
      else if (r.bottom > caja.bottom) lista.scrollTop += Math.min(r.bottom - caja.bottom, r.top - caja.top);
    };
    ver(this.filaElegida() ?? lista.querySelector('[data-abierta]'));
  }

  /** Con el foco del teclado en la lista o en los botones de la pieza, se dicen las teclas. */
  private mirarFoco(): void {
    const e = document.activeElement;
    const si: boolean = this.abierta && !!e && (this.lista.contains(e) || this.pie.contains(e)) && !(e instanceof HTMLInputElement) && e.matches(':focus-visible');
    if (si === this.conTeclado) return;
    this.conTeclado = si;
    this.pintarPie();
  }

  // — Fuera de la pantalla: qué hacer con el kit que llegó, o volver a sus etapas —

  ofrecer(o: OfertaInstr | null): void {
    this.oferta.hidden = !o;
    this.raiz.toggleAttribute('data-instr-oferta-abierta', !!o);
    this.oferta.replaceChildren();
    if (!o) return;
    this.oferta.innerHTML = `<div class="bl-mesa-aviso__placa" data-instr-oferta="${o.id}"><span class="bl-mesa-aviso__texto"><b>${escapar(o.titulo)}</b> <small>${escapar(o.texto)}</small></span><button type="button" class="bl-boton bl-boton--primario" data-prueba="instr-oferta-si">${escapar(o.principal)}</button><button type="button" class="bl-boton" data-prueba="instr-oferta-no">${escapar(o.otra)}</button></div>`;
    const [si, no] = this.oferta.querySelectorAll('button');
    si!.addEventListener('click', () => (this.ofrecer(null), o.alAceptar()));
    no!.addEventListener('click', () => this.ofrecer(null));
  }
}
