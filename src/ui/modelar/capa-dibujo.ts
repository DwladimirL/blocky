// Nodo `interfaz-informacion` · F16 (BL-T16-DIBUJAR, `DibujarEnCara.md`): lo que «Dibujar» pone encima de la escena: las cinco asas, la medida, la lupa del trazo
// a mano, la ✕ de lo que falló, la placa con el nombre, sus botones y los avisos con Deshacer. Las asas son botones: con el foco puesto, el teclado las usa.
import type { IdAsaRasgo } from '../../contratos/seleccion';
import { lugarDeMedida } from '../../editor/dibujo/asas';
import type { Dibujar, DibujoEnPantalla, EstadoDibujar } from '../../editor/dibujo/controlador';
import { NOMBRE_HERRAMIENTA_DIBUJO } from '../../editor/dibujo/gestos';
import { escapar } from '../cifras';
import './dibujar.css';

const ASAS: readonly [IdAsaRasgo, string, string][] = [
  ['mover', 'Mover el dibujo (flechas: 25 mm)', '<circle cx="12" cy="12" r="4.5" class="bl-asa-dib__punto"/>'],
  ['hondo', 'Hundir o levantar: jala, o escribe la medida', '<path d="M12 4v16M8 8l4-4 4 4M8 16l4 4 4-4"/>'],
  ['ancho', 'Agrandar o achicar (Alt + flechas)', '<path d="M4 12h16M8 8l-4 4 4 4M16 8l4 4-4 4"/>'],
  ['alto', 'Cambiar el alto (Alt + flechas)', '<path d="M12 4v16M8 8l4-4 4 4M8 16l4 4 4-4"/>'],
  ['giro', 'Girar (R: 15°)', '<path d="M18.5 9A7.5 7.5 0 1 0 19 14M19 4v5h-5"/>'],
];
const PLACA_AVISO_MS = 7000;

export interface AccionesCapaDibujo {
  dibujar: Dibujar;
  deFrente(): void;
  deshacer(): void;
  enfocarHondo(texto?: string): void;
}

/** La línea chica de la placa: «Ø 200 mm · su gemelo también cambia». Pura. */
export function textosPlaca(e: EstadoDibujar): { nombre: string; detalle: string } {
  const gemelo = e.conGemela ? ' · y en su gemelo' : '';
  if (e.nombre && e.dibujo) {
    const cual = e.orden ? `${e.nombre} de ${e.orden.de}` : e.nombre;
    return e.dibujo.hondoMm === 0
      ? { nombre: `${e.nombre} · solo contorno`, detalle: `${e.medida ?? ''} · jala el asa amarilla para hundir o levantar${gemelo}` }
      : { nombre: `${cual} · ${e.hondo ?? ''}`, detalle: `${e.medida ?? ''} · ${e.nombrePieza}${gemelo}` };
  }
  if (e.error?.motivo === 'funciona') return { nombre: e.nombrePieza, detalle: 'aquí no se dibuja' };
  const forma = NOMBRE_HERRAMIENTA_DIBUJO[e.herramienta];
  return e.etapa === 'dibujando' ? { nombre: `${forma}${e.medida ? ` · ${e.medida}` : ''}`, detalle: `suelta y queda el contorno${gemelo}` } : { nombre: `${forma} en ${e.nombrePieza}`, detalle: `arrastra en una cara; fuera de la pieza se mueve la vista${gemelo}` };
}

/** La línea de teclas (DC7), como la de la mano: solo donde no hay dedo. Pura. */
export function htmlTeclas(e: Pick<EstadoDibujar, 'dibujo' | 'error'>): string {
  if (e.error?.motivo === 'funciona') return '';
  const t = (tecla: string, que: string) => `<kbd>${tecla}</kbd> ${que}`;
  return (e.dibujo ? [t('[ ]', 'hondo'), t('I', 'hunde o levanta'), t('flechas', 'mueven'), t('Alt + flechas', 'tamaño'), t('R', 'gira'), t('Tab', 'asas y hoja: Girar, Repetir'), t('Supr', 'borra'), t('Esc', 'termina')] : [t('← →', 'forma'), t('C', 'otra cara'), t('Intro', 'la pone al centro'), t('Esc', 'cierra')]).join(' ');
}

export class CapaDibujo {
  private readonly caja: HTMLElement;
  private readonly asas = new Map<IdAsaRasgo, HTMLButtonElement>();
  private readonly medida: HTMLElement;
  private readonly lupa: HTMLElement;
  private readonly marca: HTMLElement;
  private readonly placa: HTMLElement;
  private readonly actos: HTMLElement;
  private readonly aviso: HTMLElement;
  private readonly teclas: HTMLElement;
  private arrastre: { id: number; asa: IdAsaRasgo; x: number; y: number; en: { x: number; y: number }; movida: boolean } | null = null;
  private dedo: { x: number; y: number; tactil: boolean } | null = null;
  private relojAviso = 0;
  private firma = '';

  constructor(
    raiz: HTMLElement,
    private readonly a: AccionesCapaDibujo,
  ) {
    this.caja = document.createElement('div');
    this.caja.className = 'bl-dibujar-capa';
    this.caja.innerHTML = `<div class="bl-lupa" aria-hidden="true" hidden><svg viewBox="-56 -56 112 112"></svg></div>
      <div class="bl-dibujar-marca" aria-hidden="true" hidden>✕</div>
      <div class="bl-medida" data-prueba="dib-medida" hidden></div>
      ${ASAS.map(([id, nombre, icono]) => `<button type="button" class="bl-asa-dib" data-asa="${id}" data-prueba="dib-asa-${id}" aria-label="${nombre}" title="${nombre}" hidden><svg viewBox="0 0 24 24" aria-hidden="true">${icono}</svg></button>`).join('')}
      <div class="bl-dibujar-pie">
        <div class="bl-dibujar-aviso" role="status" hidden></div>
        <div class="bl-dibujar-actos"></div>
        <p class="bl-dibujar-teclas" data-prueba="dib-teclas" hidden></p>
        <div class="bl-dibujar-placa" data-prueba="dib-placa" hidden></div>
      </div>`;
    raiz.appendChild(this.caja);
    const el = (s: string) => this.caja.querySelector<HTMLElement>(s)!;
    this.medida = el('.bl-medida');
    this.lupa = el('.bl-lupa');
    this.marca = el('.bl-dibujar-marca');
    this.placa = el('.bl-dibujar-placa');
    this.actos = el('.bl-dibujar-actos');
    this.aviso = el('.bl-dibujar-aviso');
    this.teclas = el('.bl-dibujar-teclas');
    for (const [id] of ASAS) this.conectarAsa(id, el(`[data-asa="${id}"]`) as HTMLButtonElement);
    el('.bl-dibujar-pie').addEventListener('click', (ev) => this.alClic(ev));
    window.addEventListener('pointermove', (ev) => ev.isPrimary && (this.dedo = { x: ev.clientX, y: ev.clientY, tactil: ev.pointerType !== 'mouse' }), true);
    window.addEventListener('pointerdown', (ev) => ev.isPrimary && (this.dedo = { x: ev.clientX, y: ev.clientY, tactil: ev.pointerType !== 'mouse' }), true);
    window.addEventListener('blur', () => this.cancelar());
  }

  private conectarAsa(asa: IdAsaRasgo, b: HTMLButtonElement): void {
    const d = this.a.dibujar;
    this.asas.set(asa, b);
    b.addEventListener('pointerdown', (ev) => {
      if (!ev.isPrimary || ev.button > 0) return this.cancelar();
      ev.stopPropagation();
      if (!d.empezarAsa(asa, ev.clientX, ev.clientY)) return;
      b.setPointerCapture(ev.pointerId);
      this.arrastre = { id: ev.pointerId, asa, x: ev.clientX, y: ev.clientY, en: { x: parseFloat(b.dataset.x ?? '0'), y: parseFloat(b.dataset.y ?? '0') }, movida: false };
    });
    b.addEventListener('pointermove', (ev) => {
      const t = this.arrastre;
      if (!t || t.id !== ev.pointerId) return;
      if (!t.movida && Math.hypot(ev.clientX - t.x, ev.clientY - t.y) < 3) return;
      t.movida = true;
      d.moverAsa(ev.clientX, ev.clientY);
    });
    b.addEventListener('pointerup', (ev) => {
      const t = this.arrastre;
      if (!t || t.id !== ev.pointerId) return;
      this.arrastre = null;
      if (t.movida) d.soltarAsa();
      else (d.cancelarAsa(), d.tocarAsa(asa));
    });
    b.addEventListener('pointercancel', () => this.cancelar());
    b.addEventListener('lostpointercapture', () => this.cancelar());
    b.addEventListener('keydown', (ev) => this.teclaEnAsa(asa, ev));
  }

  /** Con el foco en un asa: un número o Intro van a la medida del hondo, y Mayús + flechas mueven de a 125 mm; lo demás lo hace la entrada, como siempre. */
  private teclaEnAsa(asa: IdAsaRasgo, ev: KeyboardEvent): void {
    if (ev.ctrlKey || ev.metaKey) return;
    const usar = () => (ev.preventDefault(), ev.stopPropagation());
    if (/^\d$/.test(ev.key)) return usar(), this.a.enfocarHondo(ev.key);
    if (ev.key === 'Enter' || ev.key === ' ') return usar(), this.a.enfocarHondo();
    const flecha = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[ev.key];
    if (flecha && ev.shiftKey && !ev.altKey) return usar(), this.a.dibujar.flecha(flecha[0]!, flecha[1]!, true);
    if (ev.key === 'Tab') {
      // Recorre las asas a la vista; al pasar la última, sigue a la hoja (`foco-cadena.ts`).
      const vistas = ASAS.map(([id]) => this.asas.get(id)!).filter((x) => !x.hidden);
      const n = vistas[vistas.indexOf(this.asas.get(asa)!) + (ev.shiftKey ? -1 : 1)];
      if (n) usar(), n.focus({ preventScroll: true });
    }
  }

  private cancelar(): void {
    if (!this.arrastre) return;
    this.arrastre = null;
    this.a.dibujar.cancelarAsa();
  }

  enfocarAsa(asa: IdAsaRasgo = 'hondo'): void {
    const b = this.asas.get(asa)!;
    b.hidden = false;
    b.focus({ preventScroll: true });
  }

  /** «Borraste el Círculo 1» o «Tus 2 dibujos se unieron…», con Deshacer. */
  avisar(clase: 'bl-dibujar-borrado' | 'bl-aviso-fundir', texto: string): void {
    this.aviso.className = `bl-dibujar-aviso ${clase}`;
    this.aviso.innerHTML = `<span>${escapar(texto)}</span><button type="button" class="bl-boton" data-acto="deshacer" data-prueba="dib-deshacer">Deshacer</button>`;
    this.aviso.hidden = false;
    clearTimeout(this.relojAviso);
    this.relojAviso = window.setTimeout(() => (this.aviso.hidden = true), PLACA_AVISO_MS);
  }
  /** ¿Hay un aviso con Deshacer a la vista? Sigue unos segundos aunque «Dibujar» esté cerrado. */
  get conAviso(): boolean {
    return !this.aviso.hidden;
  }
  /** Lo que ocupan la placa, sus botones y el aviso, en px. */
  get altoPie(): number {
    return this.aviso.parentElement!.offsetHeight;
  }
  quitarAviso(): void {
    this.aviso.hidden = true;
  }

  private alClic(ev: Event): void {
    const t = (ev.target as HTMLElement).closest<HTMLElement>('[data-acto], [data-accion]');
    if (!t) return;
    const d = this.a.dibujar;
    if (t.dataset.accion === 'de-frente') return this.a.deFrente();
    switch (t.dataset.acto) {
      case 'cerrar':
        return d.terminar();
      case 'unir':
        return d.unirPuntas();
      case 'linea':
        return d.dejarComoLinea();
      case 'descartar':
        return d.descartar();
      case 'atravesar':
        return d.atravesar(true);
      case 'deshacer':
        this.quitarAviso();
        return this.a.deshacer();
    }
  }

  /** Una vez por cuadro. */
  cuadro(e: EstadoDibujar | null, p: DibujoEnPantalla | null, deLado: boolean): void {
    this.pintarPlaca(e, deLado);
    const b = document.activeElement;
    for (const [id, boton] of this.asas) {
      const en = p?.asas[id];
      if (!en) {
        if (!boton.hidden) {
          boton.hidden = true;
          if (b === boton) document.getElementById('bl-lienzo')?.focus({ preventScroll: true });
        }
        continue;
      }
      const t = this.arrastre;
      const suya = t?.asa === id && t.movida && this.dedo ? { x: t.en.x + this.dedo.x - t.x, y: t.en.y + this.dedo.y - t.y } : en;
      boton.hidden = false;
      boton.dataset.x = String(suya.x);
      boton.dataset.y = String(suya.y);
      boton.style.transform = `translate(${suya.x.toFixed(1)}px, ${suya.y.toFixed(1)}px) translate(-50%, -50%)`;
      if (e?.asa === id) boton.dataset.activa = '';
      else delete boton.dataset.activa;
    }
    if (e?.asa) this.caja.dataset.jalando = e.asa;
    else delete this.caja.dataset.jalando;

    const enGesto = e?.etapa === 'dibujando' || !!e?.asa;
    const texto = !e || !enGesto ? null : e.asa === 'hondo' ? (e.hondo ?? 'Hondo 0 mm') : e.asa === 'giro' ? `Giro ${e.vivo?.giroGrados ?? 0}°` : e.asa === 'mover' ? `${e.vivo?.centroMm.map((x) => Math.round(x)).join(' · ')} mm del centro` : e.medida;
    // A mano, la lupa va sobre el dedo y la medida queda en la placa.
    const conLupa = !!p?.trazo && !!this.dedo?.tactil;
    this.medida.hidden = !texto || !p?.caja || conLupa;
    if (texto && p?.caja && !conLupa) {
      const l = lugarDeMedida(p.caja, this.dedo, { ancho: window.innerWidth, alto: window.innerHeight });
      if (this.medida.textContent !== texto) this.medida.textContent = texto;
      this.medida.style.transform = `translate(${l.x.toFixed(1)}px, ${l.y.toFixed(1)}px) translate(-50%, -50%)`;
    }
    this.marca.hidden = !p?.marca;
    if (p?.marca) this.marca.style.transform = `translate(${p.marca.x}px, ${p.marca.y}px) translate(-50%, -50%)`;
    this.pintarLupa(p);
  }

  /** La punta del trazo, al doble, sobre el dedo: solo con el dedo. */
  private pintarLupa(p: DibujoEnPantalla | null): void {
    const t = p?.trazo;
    const punta = t?.at(-1);
    this.lupa.hidden = !punta || !this.dedo?.tactil;
    if (!punta || !t || this.lupa.hidden) return;
    const arriba = punta.y > 200;
    this.lupa.style.transform = `translate(${punta.x}px, ${arriba ? punta.y - 110 : punta.y + 110}px) translate(-50%, -50%)`;
    const rel = (q: { x: number; y: number }) => `${((q.x - punta.x) * 2).toFixed(1)},${((q.y - punta.y) * 2).toFixed(1)}`;
    const linea = t.filter((q) => Math.hypot(q.x - punta.x, q.y - punta.y) < 90).map(rel).join(' ');
    const ini = p?.inicio;
    this.lupa.firstElementChild!.innerHTML = `<polyline points="${linea}" class="bl-lupa__borde"/><polyline points="${linea}" class="bl-lupa__trazo"/>${ini ? `<circle cx="${rel(ini).split(',')[0]}" cy="${rel(ini).split(',')[1]}" r="8" class="bl-lupa__inicio"/>` : ''}<circle r="3" class="bl-lupa__punta"/>`;
  }

  private pintarPlaca(e: EstadoDibujar | null, deLado: boolean): void {
    if (!e) {
      if (!this.firma) return;
      this.firma = '';
      this.placa.hidden = true;
      this.teclas.hidden = true;
      this.actos.innerHTML = '';
      return;
    }
    const t = textosPlaca(e);
    const boton = (dato: string, texto: string) => `<button type="button" class="bl-boton" ${dato}>${texto}</button>`;
    const linea = boton('data-acto="linea" data-prueba="dib-dejar-linea"', 'Dejar como línea');
    const actos =
      e.error?.motivo === 'abierto'
        ? boton('data-acto="unir" data-prueba="dib-unir-puntas"', 'Unir puntas') + linea + boton('data-acto="descartar" data-prueba="dib-descartar"', 'Borrar')
        : e.error?.motivo === 'cruza'
          ? boton('data-acto="descartar" data-prueba="dib-de-nuevo"', 'Dibujar de nuevo') + linea
          : (e.nota?.motivo === 'pared' || e.error?.motivo === 'pared') && !e.asa && e.dibujo
            ? boton('data-acto="atravesar" data-prueba="dib-atravesar-placa"', 'Atravesar')
            : deLado
              ? boton('data-accion="de-frente" data-prueba="dib-de-frente"', 'Mirarla de frente')
              : '';
    const html = `<div><strong>${escapar(t.nombre)}</strong><small>${escapar(t.detalle)}</small></div><button type="button" class="bl-dibujar-placa__cerrar" data-acto="cerrar" data-prueba="dib-cerrar" aria-label="Cerrar Dibujar" title="Cerrar (Esc)">✕</button>`;
    const firma = `${html}${actos}${e.dibujo !== null}`;
    if (firma === this.firma) return;
    this.firma = firma;
    this.placa.hidden = false;
    this.placa.innerHTML = html;
    this.placa.dataset.espejo = String(e.conGemela);
    this.actos.innerHTML = actos;
    this.teclas.innerHTML = htmlTeclas(e);
    this.teclas.hidden = this.teclas.innerHTML === '';
  }
}
