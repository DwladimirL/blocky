// Nodo `interfaz-informacion` · F16 (BL-T16-DIBUJAR, `DibujarEnCara.md`): la hoja «Dibujar» de Modelar. De arriba abajo: las pestañas, las formas y los detalles,
// Hundir | Levantar con su medida, las medidas de la forma, la masa y el volumen, Atravesar, Centrar y Más, y al pie Borrar dibujo y Listo. No sabe del grafo:
// dibuja un `EstadoDibujar` y avisa por `AccionesHojaDibujar`. Cada campo lleva su unidad y qué lo mueve.
import type { FormaRasgo } from '../../contratos/rasgos';
import { MAX_BARRAS_REJILLA } from '../../contratos/rasgos';
import type { PestanaModelarF16 } from '../../contratos/seleccion';
import type { Dibujar, EstadoDibujar } from '../../editor/dibujo/controlador';
import { DETALLES_HOJA, FORMAS_HOJA, IMANES_MM, NOMBRE_HERRAMIENTA_DIBUJO, type HerramientaDibujo, type ImanMm } from '../../editor/dibujo/gestos';
import { medidasDeForma } from '../../catalogo/malla/rasgos';
import { aplicarMas, contarControles, htmlAvanzado, htmlBotonMas, htmlCabezaHoja, instalarHoja, masAbierto } from '../barra-contextual';
import { escapar } from '../cifras';
import { htmlListaMedidas } from './medidas';
import { htmlDelta } from './hoja-modelar';
import { pedirOperar } from './puente-operar';
import '../forma.css';
import '../esculpir.css';
import './modelar.css';
import './dibujar.css';

type IdCampo = Parameters<Dibujar['campo']>[0];
export type AccionesHojaDibujar = Pick<Dibujar, 'elegirHerramienta' | 'hundir' | 'levantar' | 'ponerHondo' | 'atravesar' | 'centrar' | 'ponerIman' | 'ponerDestino' | 'campo' | 'borrar' | 'terminar' | 'flecha'> & {
  /** «En una vista exacta»: el Boceto de siempre, para una pieza suelta. */
  bocetoEnVista(): void;
  /** La ✕ de un aviso. */
  quitarNota(): void;
  /** Tras escribir una medida con Intro, el foco vuelve al asa. */
  enfocarAsa(): void;
};

const LETRAS = [...'ABCDEFGHIJKLMNÑOPQRSTUVWXYZ0123456789'];

/** El dibujito de cada forma (24 × 24, con el color del texto). */
const ICONO: Record<HerramientaDibujo, string> = {
  circulo: '<circle cx="12" cy="12" r="7"/>',
  rectangulo: '<rect x="4" y="6" width="16" height="12"/>',
  esquinaRedonda: '<rect x="4" y="6" width="16" height="12" rx="4"/>',
  ranura: '<rect x="3" y="8.5" width="18" height="7" rx="3.5"/>',
  mano: '<path d="M7 17c-5-5 0-12 6-11s8 8 3 10-6-3-3-5"/>',
  linea: '<path d="M4 16c4 3 5-8 9-7s3 5 7 0" stroke-width="3.5"/>',
  rejilla: '<path d="M4 6h16M4 10h16M4 14h16M4 18h16"/>',
  tornillo: '<circle cx="12" cy="12" r="7"/><path d="M8.5 12h7M12 8.5v7"/>',
  letra: '<path d="M6 19 12 5l6 14M8.5 14h7"/>',
};

interface Campo {
  id: IdCampo;
  nombre: string;
  valor: number;
  unidad: string;
  min: number;
  max: number;
  paso: number;
  mueve: string;
}

const TAMANO = 'Más grande quita o suma más material; mueve la masa y el volumen.';
const GIRO = 'Gira el dibujo sobre la cara. No cambia la masa mientras quepa en ella.';
const giro = (g: number): Campo => ({ id: 'giro', nombre: 'Giro', valor: g, unidad: '°', min: -180, max: 180, paso: 15, mueve: GIRO });
const medida = (id: IdCampo, nombre: string, valor: number): Campo => ({ id, nombre, valor, unidad: 'mm', min: 1, max: 10_000, paso: 5, mueve: TAMANO });

/** Las medidas que lleva cada forma, en su orden (`DibujarEnCara.md`). Pura. */
export function camposDe(f: FormaRasgo, giroGrados: number, alisado: number | null): Campo[] {
  const m = medidasDeForma(f);
  const liso: Campo[] = alisado === null ? [] : [{ id: 'alisado', nombre: 'Alisado', valor: Math.round(alisado * 100), unidad: '%', min: 0, max: 100, paso: 10, mueve: 'Más alisado quita el temblor de la mano y usa menos triángulos; menos, sigue el trazo tal cual.' }];
  switch (f.tipo) {
    case 'circulo':
      return [medida('ancho', 'Diámetro', m.anchoMm), giro(giroGrados)];
    case 'rectangulo':
      return [medida('ancho', 'Ancho', f.anchoMm), medida('alto', 'Alto', f.altoMm), giro(giroGrados)];
    case 'esquinaRedonda':
      return [medida('ancho', 'Ancho', f.anchoMm), medida('alto', 'Alto', f.altoMm), { ...medida('esquina', 'Esquina', f.radioMm), mueve: 'Radio de las esquinas: más grande, más redondas y menos material tocado.' }, giro(giroGrados)];
    case 'ranura':
      return [medida('ancho', 'Largo', f.largoMm), medida('alto', 'Ancho', f.anchoMm), giro(giroGrados)];
    case 'contorno':
      return liso;
    case 'trazo':
      return [medida('grueso', 'Ancho', f.anchoMm), ...liso];
    case 'sello':
      if (f.sello === 'tornillo') return [medida('alto', 'Diámetro', f.altoMm), giro(giroGrados)];
      if (f.sello === 'letra') return [medida('alto', 'Alto', f.altoMm), giro(giroGrados)];
      return [medida('ancho', 'Ancho', f.anchoMm), medida('alto', 'Alto', f.altoMm), { id: 'barras', nombre: 'Barras', valor: f.barras, unidad: 'barras', min: 1, max: MAX_BARRAS_REJILLA, paso: 1, mueve: 'Más barras tallan más material y usan más triángulos.' }, giro(giroGrados)];
  }
}

const numero = (x: number) => String(Math.round(x * 10) / 10);

function htmlCampo(c: Campo, malo: boolean): string {
  return `<label class="bl-dib__campo${malo ? ' bl-dib__campo--malo' : ''}" title="${escapar(c.mueve)}">
    <span class="bl-dib__campo-nombre">${escapar(c.nombre)}</span>
    <span class="bl-dib__campo-valor"><input type="number" inputmode="decimal" min="${c.min}" max="${c.max}" step="${c.paso}" value="${numero(c.valor)}" data-dib-campo="${c.id}" data-prueba="dib-campo-${c.id}" aria-label="${escapar(c.nombre)} en ${escapar(c.unidad)}"${malo ? ' aria-invalid="true"' : ''}><span class="bl-forma__unidad">${escapar(c.unidad)}</span></span>
  </label>`;
}

function htmlFormas(titulo: string, lista: readonly HerramientaDibujo[], elegida: HerramientaDibujo, foco: boolean): string {
  return `<div class="bl-dib__grupo">${titulo}</div><div class="bl-dibujar-formas" role="radiogroup" aria-label="${titulo}">${lista
    .map(
      (h) =>
        `<button type="button" role="radio" class="bl-boton bl-dib__forma${h === elegida ? ' bl-herramienta--activa' : ''}" aria-checked="${h === elegida}" tabindex="${h === elegida || (foco && h === lista[0]) ? 0 : -1}" data-dib="forma" data-forma="${h === 'mano' ? 'a-mano' : h}" data-id="${h}" data-prueba="dib-forma-${h}"><svg viewBox="0 0 24 24" aria-hidden="true">${ICONO[h]}</svg><span>${NOMBRE_HERRAMIENTA_DIBUJO[h]}</span></button>`,
    )
    .join('')}</div>`;
}

const REPETIR_SIN_HONDO = 'Primero húndelo o levántalo: se repite lo que ya cambió la pieza.';
/** ¿Se puede girar? Una sola línea cerrada; un sello lleva varias. Pura. */
export const seGira = (f: FormaRasgo) => f.tipo !== 'sello';

/** Con qué herramienta se hace una forma ya dibujada. Pura. */
export function herramientaDe(f: FormaRasgo): HerramientaDibujo {
  if (f.tipo === 'sello') return f.sello;
  return f.tipo === 'contorno' ? 'mano' : f.tipo === 'trazo' ? 'linea' : f.tipo;
}

/** Lo que dice debajo del título, según lo que toca hacer. Pura. */
export function ayudaDibujar(e: EstadoDibujar): string {
  if (e.error?.motivo === 'funciona') return 'Esta pieza no se moldea';
  if (e.etapa === 'dibujando') return 'Suelta y queda el contorno';
  if (e.etapa === 'contorno') return 'Jala el asa amarilla para hundir o levantar';
  if (e.etapa === 'hecho') return 'Jala el asa amarilla o escribe el hondo';
  return e.herramienta === 'rejilla' || e.herramienta === 'tornillo' || e.herramienta === 'letra' ? 'Toca una cara para ponerlo' : 'Arrastra sobre una cara para dibujar';
}

/** La hoja entera. `malo`: el campo que se acaba de escribir y no cupo. Pura. */
export function htmlHojaDibujar(e: EstadoDibujar, pestanas: readonly PestanaModelarF16[], abierto: boolean, malo: string | null): string {
  const cabeza = htmlCabezaHoja({ herramienta: 'modelar', detalle: e.nombre ?? e.nombrePieza, pestanas, activa: 'dibujar' });
  const ayuda = `<p class="bl-forma__ayuda" data-prueba="dib-ayuda">${ayudaDibujar(e)}</p>`;
  const falla = e.error ? `<p class="bl-mod__alerta" role="alert" data-motivo="${e.error.motivo}" data-prueba="dib-motivo">${escapar(e.error.texto)}</p>` : '';
  if (e.error?.motivo === 'funciona') return cabeza + ayuda + falla;
  const d = e.dibujo;
  const elegida = d ? herramientaDe(d.forma) : e.herramienta;
  const formas = htmlFormas('Formas', FORMAS_HOJA, elegida, !(FORMAS_HOJA as readonly string[]).includes(elegida)) + htmlFormas('Detalles', DETALLES_HOJA, elegida, !(DETALLES_HOJA as readonly string[]).includes(elegida));
  const nota = !e.error && e.nota ? `<div class="bl-malla__aviso bl-dib__nota" role="status" data-motivo="${e.nota.motivo}" data-prueba="dib-nota"><span>${escapar(e.nota.texto)}</span>${e.asa ? '' : '<button type="button" data-dib="quitar-nota" data-prueba="dib-quitar-nota" aria-label="Quitar el aviso" title="Quitar el aviso">✕</button>'}</div>` : '';
  const malla = e.avisoMalla ? `<p class="bl-malla__aviso bl-dibujar-malla" role="status" data-prueba="dib-malla">${escapar(e.avisoMalla)}</p>` : '';

  const letraDe = d?.forma.tipo === 'sello' && d.forma.sello === 'letra' ? d.forma.letra : !d && e.herramienta === 'letra' ? e.ajustes.letra : null;
  const letra =
    letraDe === null
      ? ''
      : `<label class="bl-dib__campo" title="La letra o el número que se graba"><span class="bl-dib__campo-nombre">Letra</span><select data-dib-campo="letra" data-prueba="dib-campo-letra" aria-label="Letra">${LETRAS.map((l) => `<option${l === letraDe ? ' selected' : ''}>${l}</option>`).join('')}</select></label>`;
  // Sin dibujo elegido, lo que se puede dejar puesto antes de dibujar.
  const antes: Campo[] = d ? [] : e.herramienta === 'linea' ? [medida('grueso', 'Ancho', e.ajustes.anchoLineaMm)] : e.herramienta === 'rejilla' ? camposDe({ tipo: 'sello', sello: 'rejilla', anchoMm: 1, altoMm: 1, barras: e.ajustes.barras }, 0, null).filter((c) => c.id === 'barras') : [];
  const campos = [...(d ? camposDe(d.forma, d.giroGrados, e.alisable ? e.ajustes.alisado : null) : []), ...antes].map((c) => htmlCampo(c, malo === c.id && e.error !== null)).join('');
  const medidas = letra || campos ? `<div class="bl-dib__campos">${letra}${campos}</div>` : '';

  let hondo = '';
  let cifras = '';
  let botones = '';
  let pie = '';
  if (d) {
    const signo = Math.sign(d.hondoMm);
    const soloSube = d.hondoMm === 0 && e.destino === 'nueva';
    const nombre = signo < 0 || soloSube ? 'Alto' : 'Hondo';
    const lado = (id: 'hundir' | 'levantar', texto: string, si: boolean, icono: string) =>
      `<button type="button" role="radio" class="bl-boton bl-dib__lado${si ? ' bl-herramienta--activa' : ''}" aria-checked="${si}" data-dib="${id}" data-prueba="dib-${id}"><svg viewBox="0 0 24 24" aria-hidden="true">${icono}</svg>${texto}</button>`;
    hondo = `<div class="bl-dibujar-hondo"><div class="bl-dib__lados" role="radiogroup" aria-label="Hundir o levantar (tecla I)">${soloSube ? '' : lado('hundir', 'Hundir', signo > 0, '<path d="M3 7h5v9h8V7h5M12 4v8m-3-3 3 3 3-3"/>')}${lado('levantar', 'Levantar', signo < 0, '<path d="M3 18h5V9h8v9h5M12 15V3m-3 3 3-3 3 3"/>')}${seGira(d.forma) ? '<button type="button" class="bl-boton bl-dib__lado" data-dib="girar" data-prueba="dib-girar" title="Da la vuelta al dibujo alrededor de un borde: sale una forma redonda"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v18M16 6c3 1 5 3 5 6s-4 6-9 6-9-3-9-6 2-5 5-6M8 3v4H4"/></svg>Girar</button>' : ''}</div>
      <label class="bl-dib__campo${malo === 'hondo' && e.error ? ' bl-dib__campo--malo' : ''}" title="Más hondo quita más material y baja la masa; más alto la sube. Cada tecla ] suma 10 mm y [ los resta.">
        <span class="bl-dib__campo-nombre" data-prueba="dib-nombre-hondo">${nombre}</span>
        <span class="bl-dib__campo-valor"><input type="number" inputmode="numeric" step="5" value="${numero(Math.abs(d.hondoMm))}" data-dib-campo="hondo" data-prueba="dib-campo-hondo" aria-label="${nombre} en mm"${malo === 'hondo' && e.error ? ' aria-invalid="true"' : ''}><span class="bl-forma__unidad">mm</span></span></label></div>`;
    const c = e.cifras;
    const uno = (n: string, mueve: string, h: string) => `<span class="bl-dib__cifra" title="${escapar(mueve)}"><span class="bl-dib__campo-nombre">${n}</span> ${h}</span>`;
    if (c)
      cifras = `<div class="bl-dib__cifras" data-choque="${e.choque}">${uno('Masa', 'Baja al hundir y sube al levantar. Masa = volumen × densidad del material.', htmlDelta(c.antes?.masaKg ?? c.masaKg, c.masaKg, 1, 'kg', true, 'dib-masa'))}${uno('Volumen', 'Baja al hundir y sube al levantar.', htmlDelta(c.antes?.volumenM3 ?? c.volumenM3, c.volumenM3, 3, 'm³', null, 'dib-volumen'))}${e.choque === 'calculando' ? '<span class="bl-dib__cifra" role="status" data-prueba="dib-choque">Choque · calculando…</span>' : ''}</div>`;
    const atravesar = d.hondoMm > 0 ? `<button type="button" role="switch" class="bl-boton${d.atravesar ? ' bl-herramienta--activa' : ''}" aria-checked="${d.atravesar === true}" data-dib="atravesar" data-atraviesa="${d.atravesar === true}" data-prueba="dib-atravesar" title="Pasa la pieza de lado a lado">Atravesar${d.atravesar ? ' ✓' : ''}</button>` : '';
    botones = `${atravesar}<button type="button" class="bl-boton" data-dib="centrar" data-prueba="dib-centrar" title="Al centro de la cara">Centrar</button><button type="button" class="bl-boton" data-dib="repetir" data-prueba="dib-repetir"${d.hondoMm === 0 ? ` aria-disabled="true" title="${REPETIR_SIN_HONDO}"` : ' title="Lo mismo varias veces, en círculo o en fila"'}>Repetir</button>`;
    pie = `<div class="bl-dib__pie"><button type="button" class="bl-boton" data-dib="borrar" data-prueba="dib-borrar" title="Supr">Borrar dibujo</button><button type="button" class="bl-boton bl-boton--primario" data-dib="listo" data-prueba="dib-listo" title="Esc">Listo</button></div>`;
  }
  const radios = (nombre: string, mueve: string, id: string, ops: readonly (readonly [string, string])[], elegido: string) =>
    `<div class="bl-dib__opcion" title="${escapar(mueve)}"><span class="bl-dib__campo-nombre">${nombre}</span><div class="bl-dib__lados" role="radiogroup" aria-label="${nombre}">${ops.map(([v, t]) => `<button type="button" role="radio" class="bl-boton${v === elegido ? ' bl-herramienta--activa' : ''}" aria-checked="${v === elegido}" data-dib="${id}" data-id="${v}" data-prueba="dib-${id}-${v}">${t}</button>`).join('')}</div></div>`;
  const avanzado =
    (d && d.hondoMm !== 0 ? '' : radios('Hace', 'Un dibujo en esta pieza, o una pieza nueva unida a la cara', 'destino', [['esta', 'Esta pieza'], ['nueva', 'Pieza nueva']], e.destino)) +
    radios('Imán', 'A qué paso se pega lo que dibujas', 'iman', IMANES_MM.map((m) => [String(m), m ? `${m} mm` : 'No'] as const), String(e.iman));
  const nueva =
    e.destino === 'nueva'
      ? `<p class="bl-malla__aviso" data-destino="nueva" data-prueba="dib-nueva">Sale una pieza nueva: queda unida a la cara.${d ? '' : ' <button type="button" class="bl-boton" data-dib="vista" data-prueba="dib-vista-exacta">En una vista exacta</button>'}</p>`
      : '';
  return `${cabeza}${ayuda}${formas}${falla}${nota}${malla}${nueva}${hondo}${medidas}${cifras}<div class="bl-dib__botones">${botones}${htmlBotonMas(contarControles(avanzado), abierto)}</div>${htmlAvanzado(avanzado)}${e.medidas ? `<div class="bl-dib__medidas" data-prueba="dib-medidas"><div class="bl-dib__grupo">Medidas</div>${htmlListaMedidas(e.medidas)}</div>` : ''}${pie}`;
}

export class HojaDibujar {
  readonly caja: HTMLElement;
  private estado: EstadoDibujar | null = null;
  private pestanas: readonly PestanaModelarF16[] = [];
  private firma = '';
  /** El último campo escrito: si no cupo, se marca. */
  private escrito: string | null = null;
  private pintando = false;

  constructor(
    raiz: HTMLElement,
    private readonly acciones: AccionesHojaDibujar,
  ) {
    this.caja = document.createElement('aside');
    this.caja.className = 'bl-forma bl-modelar bl-dibujar';
    this.caja.dataset.prueba = 'hoja-dibujar';
    this.caja.hidden = true;
    this.caja.setAttribute('aria-label', 'Modelar: dibujar en una cara');
    (raiz.querySelector('.bl-hojas') ?? raiz).appendChild(this.caja);
    instalarHoja(this.caja, () => (this.estado ? 'modelar' : null), () => this.repintar());
    this.caja.addEventListener('click', (ev) => this.alClic(ev));
    this.caja.addEventListener('change', (ev) => this.alCambiar(ev.target as HTMLInputElement));
    this.caja.addEventListener('keydown', (ev) => this.alTeclear(ev));
    this.caja.addEventListener('focusin', (ev) => ev.target instanceof HTMLInputElement && ev.target.select());
    this.caja.addEventListener('pointerdown', (ev) => ev.stopPropagation());
  }

  private repintar(): void {
    this.firma = '';
    this.actualizar(this.estado, this.pestanas);
  }

  /** Pone el foco en la medida del hondo; con `texto`, empezando a escribirla. */
  enfocarHondo(texto?: string): void {
    const c = this.caja.querySelector<HTMLInputElement>('[data-dib-campo="hondo"]');
    if (!c) return;
    c.focus({ preventScroll: true });
    if (texto !== undefined) c.value = texto;
  }

  private escribir(c: HTMLInputElement): boolean {
    const id = c.dataset.dibCampo!;
    this.escrito = id;
    if (id === 'letra') return this.acciones.campo('letra', c.value);
    const v = Number(c.value.replace(',', '.'));
    if (c.value.trim() === '' || !Number.isFinite(v)) return (this.repintar(), false);
    const ok = id === 'hondo' ? this.acciones.ponerHondo(v) : this.acciones.campo(id as IdCampo, v);
    if (!ok) this.firma = '';
    return ok;
  }

  private alCambiar(c: HTMLInputElement): void {
    if (this.pintando || !c.dataset.dibCampo || c.dataset.hecho) return;
    this.escribir(c);
  }

  private alTeclear(ev: KeyboardEvent): void {
    const t = ev.target as HTMLElement;
    if (t instanceof HTMLInputElement && (ev.key === 'Enter' || ev.key === 'Escape')) {
      ev.preventDefault();
      ev.stopPropagation();
      // El cambio ya se hizo aquí: al irse el foco, el campo no lo repite.
      t.dataset.hecho = '1';
      const bien = ev.key === 'Escape' || this.escribir(t);
      if (ev.key === 'Escape') this.repintar();
      if (bien) this.acciones.enfocarAsa();
      else delete t.dataset.hecho;
      return;
    }
    const forma = t.closest<HTMLElement>('[data-dib="forma"]');
    if (forma && /^Arrow/.test(ev.key) && !ev.altKey) {
      ev.preventDefault();
      ev.stopPropagation();
      const todas = [...this.caja.querySelectorAll<HTMLElement>('[data-dib="forma"]')];
      const paso = ev.key === 'ArrowRight' || ev.key === 'ArrowDown' ? 1 : -1;
      const n = todas[(todas.indexOf(forma) + paso + todas.length) % todas.length]!;
      const prueba = n.dataset.prueba!;
      this.acciones.elegirHerramienta(n.dataset.id as HerramientaDibujo);
      this.caja.querySelector<HTMLElement>(`[data-prueba="${prueba}"]`)?.focus({ preventScroll: true });
    }
  }

  private alClic(ev: Event): void {
    const t = (ev.target as HTMLElement).closest<HTMLElement>('[data-dib]');
    if (!t) return;
    const a = this.acciones;
    this.escrito = null;
    const id = t.dataset.id ?? '';
    switch (t.dataset.dib) {
      case 'forma':
        return a.elegirHerramienta(id as HerramientaDibujo);
      case 'hundir':
        return a.hundir();
      case 'levantar':
        return a.levantar();
      case 'atravesar':
        return a.atravesar(t.getAttribute('aria-checked') !== 'true');
      case 'girar': {
        const e = this.estado;
        return e?.dibujo ? pedirOperar({ op: 'girar', dibujo: e.dibujo, destino: e.destino }) : undefined;
      }
      case 'repetir':
        return this.estado?.dibujo ? pedirOperar({ op: 'repetir', dibujo: this.estado.dibujo }) : undefined;
      case 'centrar':
        return a.centrar();
      case 'borrar':
        return a.borrar();
      case 'listo':
        return a.terminar();
      case 'destino':
        return a.ponerDestino(id as 'esta' | 'nueva');
      case 'iman':
        return a.ponerIman(Number(id) as ImanMm);
      case 'quitar-nota':
        return a.quitarNota();
      case 'vista':
        return a.bocetoEnVista();
      default:
    }
  }

  actualizar(e: EstadoDibujar | null, pestanas: readonly PestanaModelarF16[]): void {
    this.estado = e;
    this.pestanas = pestanas;
    this.caja.hidden = e === null;
    if (!e) {
      this.firma = '';
      this.escrito = null;
      return;
    }
    if (!e.error) this.escrito = null;
    const html = htmlHojaDibujar(e, pestanas, masAbierto('modelar'), this.escrito);
    const d = this.caja.dataset;
    d.estado = e.etapa;
    d.choque = e.choque;
    d.destino = e.destino;
    if (e.dibujo) d.rasgo = e.dibujo.id;
    else delete d.rasgo;
    if (html === this.firma) return;
    this.firma = html;
    const enfocado = (document.activeElement as HTMLElement | null)?.closest('.bl-dibujar') ? (document.activeElement as HTMLElement).dataset.prueba : undefined;
    this.pintando = true;
    this.caja.innerHTML = html;
    this.pintando = false;
    aplicarMas(this.caja, 'modelar');
    if (enfocado) this.caja.querySelector<HTMLElement>(`[data-prueba="${enfocado}"]`)?.focus({ preventScroll: true });
  }
}
