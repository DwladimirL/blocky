// Nodo `interfaz-informacion` (F19, `Marchas.md` v2, D-179, D-180): las marchas al manejar. La placa con la marcha y las vueltas del motor, su lista, ▲ y ▼ en Manual, y el aviso de la
// transmisión (rota, por romperse, falta) bajo las cifras. Solo están si el vehículo lleva una caja de marchas. Los textos salen de funciones puras; la clase los pone en el DOM. La marcha
// la decide `MandoMarchas` (`src/manejo/marchas.ts`): aquí solo se muestra y se pide.
import {
  causaDeUso, MOTIVOS_FALTA, NEUTRO, nombreMarcha, piezaQueLimita, REVERSA, USO_AVISO, type CodigoFalta, type ModoMarcha, type PapelTransmision, type TelemetriaTransmision, type UsoPieza,
} from '../contratos/transmision';
import type { Uid } from '../contratos/comunes';
import type { Diagnostico } from '../contratos/diagnostico';
import { MOTIVO_RUEDA_SUELTA, type MotorSinRuedas } from '../transmision';
import { escapar } from './cifras';
import './marchas.css';

// — Los avisos —

export interface AvisoTransmision {
  tipo: 'rota' | 'cerca' | 'falta' | 'neutro';
  titulo: string;
  detalle: string;
  /** Lo que se le exige, en %: solo por romperse. */
  usoPct?: number;
}

const PIEZA: Record<PapelTransmision, { nombre: string; con: string }> = {
  acople: { nombre: 'Acople', con: 'el acople' },
  caja: { nombre: 'Caja de cambios', con: 'la caja de cambios' },
  cardan: { nombre: 'Cardán', con: 'el cardán' },
  diferencial: { nombre: 'Diferencial', con: 'el diferencial' },
};
const NO_LLEGA = 'Las ruedas ya no reciben fuerza.';
const seCorta = (donde: string) => `El motor gira, pero la fuerza se corta ${donde}.`;
const TEXTO_FALTA: Record<Exclude<CodigoFalta, 'rota'>, [titulo: string, detalle: string]> = {
  'falta-acople': ['Falta el acople.', seCorta('al salir del motor')],
  'falta-caja': ['Falta la caja de cambios.', seCorta('después del acople')],
  'falta-cardan': ['Falta el cardán.', seCorta('después de la caja')],
  'falta-diferencial': ['Falta el diferencial.', seCorta('después del cardán')],
  'falta-rueda': ['Faltan las ruedas.', `${seCorta('en el diferencial')} Ponlo en línea con dos.`],
  sigue: ['Una pieza no va ahí.', 'El orden es motor, acople, caja, cardán, diferencial y ruedas.'],
  ciclo: ['El giro da la vuelta.', 'Vuelve a una pieza por la que ya pasó: quita una en el taller.'],
  'no-finita': ['La transmisión se detuvo.', 'Una cifra se salió de cuenta. Reinicia la prueba.'],
};

const TEXTO_SIN_TRANSMISION: Record<MotorSinRuedas['falta'], [titulo: string, detalle: string]> = {
  transmision: ['Falta la transmisión.', 'El motor gira, pero nada lleva su fuerza a las ruedas.'],
  acople: TEXTO_FALTA['falta-acople'],
  suelto: ['El acople está suelto.', seCorta('al salir del motor')],
};
/** El aviso de un carro que no anda porque nada lleva la fuerza de su motor a las ruedas (BL-T19-ARREGLOS, H2). Pura. */
export function avisoSinTransmision(s: MotorSinRuedas | null): AvisoTransmision | null {
  if (!s) return null;
  const [titulo, detalle] = TEXTO_SIN_TRANSMISION[s.falta];
  return { tipo: 'falta', titulo, detalle };
}

/** Hay transmisión y nada que la mueva. */
export const AVISO_SIN_MOTOR: AvisoTransmision = { tipo: 'falta', titulo: 'Falta un motor.', detalle: 'De él sale la fuerza que la transmisión lleva a las ruedas.' };

/** Un aviso ya puesto se queda hasta que el uso baja de aquí: al borde de `USO_AVISO` no parpadea. */
const USO_YA_NO = USO_AVISO - 0.05;

/**
 * El aviso de ahora, uno solo: gana una rota, luego una por romperse, luego lo que falta. El acople no se rompe, patina: eso lo dice la placa. `papelDe`: qué pieza es; `yaCerca`: el
 * aviso de por romperse ya está a la vista. `irrompible`: nada se rompe, así que tampoco va a romperse. Pura.
 */
export function avisoDeTransmision(transmisiones: readonly TelemetriaTransmision[], papelDe: (uid: Uid) => PapelTransmision | undefined, yaCerca = false, irrompible = false): AvisoTransmision | null {
  for (const t of transmisiones) {
    const r = t.rotas[0];
    if (r) {
      const porque = causaDeUso(r) === 'gira' ? 'Giró más rápido de lo que aguanta.' : 'Recibió más fuerza de la que aguanta.';
      return { tipo: 'rota', titulo: `Se partió ${PIEZA[r.papel].con}.`, detalle: `${porque} ${NO_LLEGA}` };
    }
    if (t.falta?.codigo === 'rota') {
      const papel = papelDe(t.falta.pieza);
      return { tipo: 'rota', titulo: `Se cortó en ${papel ? PIEZA[papel].con : 'la transmisión'}.`, detalle: `${NO_LLEGA} Repara en el taller.` };
    }
  }
  const usos = transmisiones.flatMap((t): UsoPieza[] => (t.falta ? [] : t.usos.filter((u) => u.papel !== 'acople')));
  const mas = piezaQueLimita(usos);
  if (mas && !irrompible && mas.uso >= (yaCerca ? USO_YA_NO : USO_AVISO)) {
    const usoPct = Math.round(mas.uso * 100);
    const haz = causaDeUso(mas) === 'gira' ? 'baja la velocidad' : 'pon una marcha más larga';
    return { tipo: 'cerca', titulo: `${PIEZA[mas.papel].nombre} al ${usoPct} %.`, detalle: `Suelta el acelerador o ${haz}: está por romperse.`, usoPct };
  }
  const falta = transmisiones.find((t) => t.falta)?.falta;
  if (falta && falta.codigo !== 'rota') {
    if (falta.motivo === MOTIVO_RUEDA_SUELTA) return { tipo: 'falta', titulo: `${MOTIVO_RUEDA_SUELTA}.`, detalle: 'El diferencial la gira, pero no está unida al carro.' };
    const [titulo, detalle] = TEXTO_FALTA[falta.codigo];
    // Con un motivo propio (una caja armada a la que le falta algo), se dice ese y no el de la pieza comprada.
    return { tipo: 'falta', titulo: falta.motivo === MOTIVOS_FALTA[falta.codigo] ? titulo : `${falta.motivo}.`, detalle };
  }
  if (transmisiones.some((t) => t.marchas > 0 && t.modo === 'manual' && t.puesta === NEUTRO && !t.cambio)) {
    return { tipo: 'neutro', titulo: 'En neutro.', detalle: 'El motor gira y las ruedas no reciben fuerza.' };
  }
  return null;
}

/** El diagnóstico sin lo de estas piezas: en la prueba, lo de la transmisión lo dice su aviso y no se repite en la banda. En la escena siguen pintadas. Pura. */
export function sinLoDeTransmision<T extends Diagnostico>(d: T, piezas: ReadonlySet<Uid>): T {
  const deEllas = (x: { uid?: string }) => x.uid !== undefined && piezas.has(x.uid);
  if (![...d.causantes, ...d.marcadas].some(deEllas)) return d;
  return { ...d, causantes: d.causantes.filter((c) => !deEllas(c)), marcadas: d.marcadas.filter((m) => !deEllas(m)) };
}

// — La placa —

/** Lo que la placa muestra. */
export interface EstadoMarchas {
  t: TelemetriaTransmision;
  /** Lo que se pide: va por delante de lo puesto mientras cambia. */
  pedida: number;
  /** Las vueltas del corte del motor. */
  rpmCorte: number;
  /** ¿Entraría la reversa ahora? (`MOTIVO_REVERSA`). */
  parado: boolean;
  /** La caja no tiene reversa: una armada en la mesa puede no llevarla. */
  sinReversa?: boolean;
}

export const MOTIVO_SIN_CAMINO = 'La fuerza no llega a las ruedas: la marcha no cambia nada.';
const miles = (n: number) => String(Math.round(n / 10) * 10).replace(/\B(?=(\d{3})+$)/g, ' ');
export const QUE_MUEVE_RPM = 'Suben al acelerar y con una marcha más corta; bajan con una más larga.';

/** Lo que dice cada parte de la placa. Pura. */
export function textoPlaca(e: EstadoMarchas): { arriba: string; de: string | null; marcha: string; rpmPct: number; ayuda: string } {
  const { t } = e;
  const patina = t.patina > 0;
  const arriba = t.cambio ? 'cambia' : patina ? '≈ patina' : t.modo === 'manual' ? 'Manual' : 'Auto';
  const marcha = nombreMarcha(t.cambio ? t.cambio.a : t.puesta);
  const rpmPct = e.rpmCorte > 0 ? Math.round(Math.min(1, Math.max(0, t.rpmMotor / e.rpmCorte)) * 100) : 0;
  return {
    arriba,
    de: t.cambio ? nombreMarcha(t.cambio.de) : null,
    marcha,
    rpmPct,
    ayuda: `Marcha ${marcha}, ${t.modo === 'manual' ? 'manual' : 'automático'}. Motor a ${miles(t.rpmMotor)} rpm de ${miles(e.rpmCorte)}. ${QUE_MUEVE_RPM}`,
  };
}

/** Las marchas de la lista: R, N, 1.ª… Pura. */
export const marchasDeLista = (marchas: number): number[] => [REVERSA, NEUTRO, ...Array.from({ length: marchas }, (_, i) => i + 1)];

export interface MandosMarchas {
  subir(): void;
  bajar(): void;
  /** Poner una de la lista. */
  poner(marcha: number): void;
  modo(modo: ModoMarcha): void;
  alTaller(): void;
  /** Dice por qué no se puede. */
  decir(motivo: string): void;
  motivoReversa: string;
  motivoSinReversa: string;
}

/**
 * Un toque, una vez, al bajar el dedo: con el otro en el joystick, el navegador del iPad no manda el `click` del segundo. Con el teclado o un lector de pantalla llega solo el `click`.
 */
function alTocar(b: HTMLElement, f: () => void): void {
  let tocado = false;
  b.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    tocado = true;
    f();
  });
  b.addEventListener('click', () => {
    if (!tocado) f();
    tocado = false;
  });
}

const FLECHA = { subir: 'M12 5l8 13H4z', bajar: 'M12 19L4 6h16z' };
const htmlFlecha = (que: 'subir' | 'bajar', tecla: string) =>
  `<button type="button" class="bl-marcha-boton" data-marcha-${que} aria-label="${que === 'subir' ? 'Subir' : 'Bajar'} marcha (${tecla})" title="${que === 'subir' ? 'Subir' : 'Bajar'} marcha (${tecla})"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${FLECHA[que]}"/></svg><kbd aria-hidden="true">${tecla}</kbd></button>`;

const ICONO_AVISO: Record<AvisoTransmision['tipo'], string> = { rota: '✕', cerca: '!', falta: '+', neutro: 'N' };

const poner = (e: HTMLElement, atributo: string, si: boolean, valor = '') => {
  if (si) e.setAttribute(atributo, valor);
  else e.removeAttribute(atributo);
};

export class MarchasUI {
  private readonly caja = document.createElement('div');
  private readonly placa: HTMLButtonElement;
  private readonly aviso = document.createElement('div');
  private lista: HTMLElement | null = null;
  private estado: EstadoMarchas | null = null;
  /** Por qué ▼ no pone la reversa ahora, o null. */
  private porQueNoBaja: string | null = null;
  private firma = '';
  private firmaAviso = '';
  private firmaLista = '';

  constructor(
    private readonly raiz: HTMLElement,
    private readonly mandos: MandosMarchas,
  ) {
    const { caja, aviso } = this;
    caja.className = 'bl-cambio';
    caja.setAttribute('role', 'group');
    caja.setAttribute('aria-label', 'Marchas');
    caja.innerHTML = `${htmlFlecha('subir', '.')}<button type="button" class="bl-marcha" data-prueba="marcha" aria-haspopup="dialog" aria-expanded="false"><small></small><b></b><span class="bl-marcha__rpm" aria-hidden="true"><i></i></span></button>${htmlFlecha('bajar', ',')}`;
    this.placa = caja.querySelector('.bl-marcha')!;
    alTocar(this.placa, () => this.alternarLista());
    alTocar(this.boton('subir'), () => this.mandos.subir());
    alTocar(this.boton('bajar'), () => (this.porQueNoBaja ? this.mandos.decir(this.porQueNoBaja) : this.mandos.bajar()));
    // Un gesto que empieza aquí no mueve la cámara, e Intro o Espacio sobre un botón es suyo, no del vehículo.
    caja.addEventListener('pointerdown', (e) => e.stopPropagation());
    caja.addEventListener('keydown', (e) => this.tecla(e));
    document.addEventListener('pointerdown', (e) => {
      if (this.lista && !caja.contains(e.target as Node)) this.cerrarLista(false);
    }, { capture: true });

    aviso.className = 'bl-aviso-marchas';
    aviso.innerHTML = `<span class="bl-aviso-marchas__icono" aria-hidden="true"></span><p></p><span class="bl-uso" role="img" hidden><i></i><u></u></span><button type="button" class="bl-boton" data-prueba="aviso-marchas-taller" title="Volver al taller (Esc)">Taller</button>`;
    aviso.addEventListener('pointerdown', (e) => e.stopPropagation());
    aviso.querySelector('button')!.addEventListener('click', () => this.mandos.alTaller());
  }

  /** ¿La placa está a la vista? */
  get visible(): boolean {
    return this.estado !== null;
  }

  /** null: sin una caja de marchas, o fuera de la prueba. */
  mostrar(e: EstadoMarchas | null, aviso: AvisoTransmision | null): void {
    this.ponerAviso(aviso);
    const antes = this.estado;
    this.estado = e;
    if (!e) {
      if (antes) {
        this.cerrarLista(false);
        this.caja.remove();
      }
      return;
    }
    if (!antes) this.raiz.appendChild(this.caja);
    this.pintar(e);
    this.colocar();
  }

  private boton(que: 'subir' | 'bajar'): HTMLButtonElement {
    return this.caja.querySelector(`[data-marcha-${que}]`)!;
  }

  /** Por qué no entra la reversa: esta caja no la tiene, o el carro va andando. null si entra. */
  private porQueNoReversa(e: EstadoMarchas): string | null {
    return e.sinReversa ? this.mandos.motivoSinReversa : e.parado ? null : this.mandos.motivoReversa;
  }

  private pintar(e: EstadoMarchas): void {
    const { t } = e;
    const x = textoPlaca(e);
    const manual = t.modo === 'manual';
    this.porQueNoBaja = e.pedida === NEUTRO ? this.porQueNoReversa(e) : null;
    const sinReversa = this.porQueNoBaja;
    const firma = JSON.stringify([x, t.modo, t.marchas, e.pedida, sinReversa]);
    if (firma === this.firma) return;
    this.firma = firma;
    const p = this.placa;
    p.dataset.modo = manual ? 'manual' : 'auto';
    p.dataset.marcha = x.marcha;
    poner(p, 'data-cambia', x.de !== null);
    poner(p, 'data-patina', t.patina > 0 && x.de === null);
    p.title = x.ayuda;
    p.setAttribute('aria-label', `Marcha ${x.marcha}, ${manual ? 'manual' : 'automático'}${t.patina > 0 ? ', patina' : ''}. Abrir la lista`);
    p.querySelector('small')!.textContent = x.arriba;
    p.querySelector('b')!.innerHTML = x.de === null ? x.marcha : `<s>${x.de}</s><em>▸</em>${x.marcha}`;
    p.querySelector<HTMLElement>('i')!.style.width = `${x.rpmPct}%`;
    for (const [que, no, motivo] of [
      ['subir', e.pedida >= t.marchas, 'Ya está la última'],
      ['bajar', e.pedida <= REVERSA || sinReversa !== null, sinReversa ?? 'Ya está la reversa'],
    ] as const) {
      const b = this.boton(que);
      b.hidden = !manual;
      poner(b, 'aria-disabled', no, 'true');
      b.title = no ? motivo : b.getAttribute('aria-label')!;
    }
    if (this.lista) this.pintarLista();
  }

  /** Sobre Freno, con el dedo; sin él, en la esquina. En una pantalla baja no caben apiladas: van a su lado. */
  private colocar(): void {
    const r = this.raiz.getBoundingClientRect();
    const freno = this.raiz.querySelector<HTMLElement>('.bl-boton--freno')?.getBoundingClientRect();
    const lugar = !freno?.width ? 'esquina' : freno.top - r.top < 420 ? 'lado' : 'freno';
    const s = this.caja.style;
    let [derecha, abajo] = ['', ''];
    if (freno && lugar === 'freno') [derecha, abajo] = [`${Math.round(r.right - (freno.left + freno.right) / 2 - 48)}px`, `${Math.round(r.bottom - freno.top + 12)}px`];
    if (freno && lugar === 'lado') [derecha, abajo] = [`${Math.round(r.right - freno.left + 12)}px`, `${Math.round(r.bottom - freno.bottom)}px`];
    if (this.caja.dataset.lugar === lugar && s.right === derecha && s.bottom === abajo) return;
    this.caja.dataset.lugar = lugar;
    [s.right, s.bottom] = [derecha, abajo];
  }

  // — La lista —

  private alternarLista(): void {
    if (this.lista) return this.cerrarLista(true);
    const l = document.createElement('div');
    l.className = 'bl-marcha-lista';
    l.setAttribute('role', 'dialog');
    l.setAttribute('aria-label', 'Marchas');
    this.lista = l;
    this.firmaLista = '';
    this.caja.append(l);
    this.placa.setAttribute('aria-expanded', 'true');
    this.pintarLista();
    l.querySelector<HTMLElement>('[data-poner][aria-checked="true"]')?.focus({ preventScroll: true });
  }

  private cerrarLista(devolverFoco: boolean): void {
    if (!this.lista) return;
    this.lista.remove();
    this.lista = null;
    this.placa.setAttribute('aria-expanded', 'false');
    if (devolverFoco) this.placa.focus({ preventScroll: true });
  }

  /** Se rehace solo al cambiar el número de marchas: un botón bajo el dedo no se reemplaza. */
  private pintarLista(): void {
    const [l, e] = [this.lista!, this.estado!];
    const firma = `${e.t.marchas}${e.sinReversa ? ' sin R' : ''}`;
    if (this.firmaLista !== firma) {
      this.firmaLista = firma;
      const op = (atributo: string, texto: string) => `<button type="button" role="radio" class="bl-marcha-opcion" ${atributo} aria-checked="false">${texto}</button>`;
      l.innerHTML = `<div class="bl-marcha-lista__modos" role="radiogroup" aria-label="Modo">${op('data-modo-marcha="automatico"', 'Automático')}${op('data-modo-marcha="manual"', 'Manual')}</div>
        <div class="bl-marcha-lista__marchas" role="radiogroup" aria-label="Poner marcha">${marchasDeLista(e.t.marchas).map((n) => op(`data-poner="${n}"`, nombreMarcha(n))).join('')}</div>
        <p>Tocar una marcha pasa a Manual. ${escapar(e.sinReversa ? this.mandos.motivoSinReversa : this.mandos.motivoReversa)}.</p>`;
      for (const b of l.querySelectorAll<HTMLElement>('button')) alTocar(b, () => this.elegir(b));
    }
    for (const b of l.querySelectorAll<HTMLElement>('button')) {
      const n = b.dataset.poner;
      const si = n === undefined ? b.dataset.modoMarcha === e.t.modo : Number(n) === e.pedida;
      b.setAttribute('aria-checked', String(si));
      if (Number(n) !== REVERSA) continue;
      const no = si ? null : this.porQueNoReversa(e);
      poner(b, 'aria-disabled', no !== null, 'true');
      b.title = no ?? 'Reversa';
    }
  }

  private elegir(b: HTMLElement): void {
    if (b.getAttribute('aria-disabled')) return this.mandos.decir(b.title);
    const modo = b.dataset.modoMarcha as ModoMarcha | undefined;
    if (modo) this.mandos.modo(modo);
    else this.mandos.poner(Number(b.dataset.poner));
    // Tras elegir se sigue manejando: la lista no estorba.
    this.cerrarLista(this.lista!.contains(document.activeElement));
  }

  private tecla(e: KeyboardEvent): void {
    if (e.key === 'Enter' || e.key === ' ') return e.stopPropagation();
    if (!this.lista) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      return this.cerrarLista(true);
    }
    const enLista = this.lista.contains(document.activeElement);
    const paso = ({ ArrowRight: 1, ArrowDown: 4, ArrowLeft: -1, ArrowUp: -4 } as Record<string, number>)[e.key];
    if (!paso || !enLista) return;
    e.preventDefault();
    e.stopPropagation();
    // Dos modos en una fila y las marchas de a cuatro: con arriba y abajo se cambia de fila.
    const todos = [...this.lista.querySelectorAll<HTMLElement>('button')];
    const i = todos.indexOf(document.activeElement as HTMLElement);
    let j = i + paso;
    if (paso === 4 && i < 2) j = i * 2 + 2;
    if (paso === -4 && i >= 2 && j < 2) j = i - 2 < 2 ? 0 : 1;
    todos[Math.min(todos.length - 1, Math.max(0, j))]!.focus();
  }

  // — El aviso —

  private ponerAviso(a: AvisoTransmision | null): void {
    const { aviso } = this;
    const firma = a ? `${a.tipo}|${a.titulo}|${a.detalle}` : '';
    if (firma !== this.firmaAviso) {
      const nuevo = a?.tipo !== aviso.dataset.avisoTransmision;
      this.firmaAviso = firma;
      if (!a) {
        delete aviso.dataset.avisoTransmision;
        return aviso.remove();
      }
      aviso.dataset.avisoTransmision = a.tipo;
      aviso.setAttribute('role', a.tipo === 'rota' ? 'alert' : 'status');
      // La cifra cambia muchas veces por segundo: un lector de pantalla dice el aviso al salir, no en cada una.
      aviso.setAttribute('aria-live', nuevo ? 'polite' : 'off');
      aviso.querySelector('.bl-aviso-marchas__icono')!.textContent = ICONO_AVISO[a.tipo];
      aviso.querySelector('p')!.innerHTML = `<strong>${escapar(a.titulo)}</strong> ${escapar(a.detalle)}`;
      const uso = aviso.querySelector<HTMLElement>('.bl-uso')!;
      uso.hidden = a.usoPct === undefined;
      uso.setAttribute('aria-label', `Al ${a.usoPct ?? 0} % de lo que aguanta`);
      uso.querySelector('i')!.style.width = `${Math.min(100, a.usoPct ?? 0)}%`;
      aviso.querySelector('button')!.hidden = a.tipo !== 'rota' && a.tipo !== 'falta';
    }
    if (a) this.colocarAviso();
  }

  /** Bajo las cifras y los demás avisos. En el teléfono, dentro del HUD, como el del motor (`motor-prueba.ts`). */
  private colocarAviso(): void {
    const hud = this.raiz.querySelector<HTMLElement>('.bl-hud');
    const dentro = !!hud && !!document.body.dataset.clase?.startsWith('C');
    const padre = dentro ? hud! : this.raiz;
    if (this.aviso.parentElement !== padre) padre.appendChild(this.aviso);
    let top = '';
    if (!dentro) {
      let abajo = 0;
      for (const e of this.raiz.querySelectorAll<HTMLElement>('.bl-hud, .bl-aviso12, .bl-aviso-motor')) {
        const r = e.getBoundingClientRect();
        if (r.height > 0) abajo = Math.max(abajo, r.bottom);
      }
      top = `${Math.round(abajo - this.raiz.getBoundingClientRect().top + 8)}px`;
    }
    if (this.aviso.style.top !== top) this.aviso.style.top = top;
  }

  // — La repetición —

  /** F15: la marcha que iba puesta en el instante que se ve, junto a la velocidad y la altitud. null: sin caja, no sale. */
  enRepeticion(marcha: number | null): void {
    const cifras = this.raiz.querySelector('.bl-repeticion-cifras');
    let e = cifras?.querySelector<HTMLElement>('[data-prueba="repeticion-marcha"]');
    if (marcha === null) return e?.parentElement?.remove();
    if (!cifras) return;
    if (!e) {
      cifras.insertAdjacentHTML('beforeend', '<span class="bl-repeticion-cifra" title="La marcha puesta. Sube con las vueltas del motor y baja en las cuestas."><small>Marcha</small><b data-prueba="repeticion-marcha"></b></span>');
      e = cifras.querySelector<HTMLElement>('[data-prueba="repeticion-marcha"]')!;
    }
    const texto = nombreMarcha(marcha);
    if (e.textContent !== texto) e.textContent = texto;
  }
}
