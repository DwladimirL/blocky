// Taller de motores (F21, BL-T24-F21) · el motor sale de aquí y vuelve: «Copiar motor» y «Pegar motor», «Ponlo en un carro», y «Editar motor», que llega del juego con el motor de un vehículo.
// Contrato visual: MotorPropio.md, secciones 2 y 5. Lo que llega de afuera pasa por `src/motor-propio/limpiar.ts`; los nombres ajenos se pintan como texto.
import './ida-y-vuelta.css';
import { textoDeMotor, type MotorPropio } from '../contratos/motor-propio';
import { leerTextoDeMotor } from '../motor-propio/limpiar';
import { copiaDeGuardado, copiaDeMotor, mismoMotor, motorDeCopia, nombreLibre, probable, tonoDeCopia } from './copia';
import type { ConfigMotor } from './modelo';
import { ABRE_RECADO, dejarRecado, tomarRecado, verRecado, type Recado } from './recado';
import type { Tono } from './receta';

export interface CasaIda {
  readonly raiz: HTMLElement;
  c(): ConfigMotor;
  /** Con qué suena ahora. */
  tono(): Tono;
  /** Los guardados en este navegador, cada uno con su sonido si tiene uno suyo. */
  mios(): readonly { c: ConfigMotor; tono: Tono | null }[];
  /** Guarda el motor que está puesto; `false` si el navegador no deja. */
  guardar(): boolean;
  /** Suma uno a «Mis motores» y lo pone; `false` si no se pudo guardar. */
  traer(c: ConfigMotor, tono: Tono | null): boolean;
  /** Lo pone sin guardarlo. */
  poner(c: ConfigMotor, tono: Tono | null): void;
  decir(t: string): void;
}

const JUEGO = './index.html';
const sesion = (): Storage | null => {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
};

export const HTML_BANDA = '<p class="tm-banda" id="tm-banda" hidden></p>';
export const HTML_COPIAR = '<div class="tm-fila tm-mot-dos"><button class="tm-boton" data-a="copiar-motor">Copiar motor</button><button class="tm-boton" data-a="pegar-motor">Pegar motor</button></div>';

export class IdaYVuelta {
  /** El recado del juego, mientras se cambia el motor de un vehículo. */
  private edita: Recado | null = null;
  private saliendo = false;
  private hoja: HTMLDialogElement | null = null;

  constructor(private readonly casa: CasaIda) {
    // Recargar o irse con «atrás» no pierde lo cambiado: el recado queda como va.
    window.addEventListener('pagehide', () => {
      if (this.edita && !this.saliendo) dejarRecado(sesion(), { ...this.edita, motor: this.copia() });
    });
  }

  /** Mientras se cambia el motor de un vehículo, el de siempre del taller no se toca. */
  get editando(): boolean {
    return !!this.edita;
  }
  get abierta(): boolean {
    return !!this.hoja?.open;
  }

  /** Al abrir la página: si viene de «Editar motor», pone ese motor y la banda. */
  empezar(): void {
    if (window.location.hash !== ABRE_RECADO) return;
    const r = verRecado(sesion(), 'taller');
    if (!r) return;
    this.edita = r;
    const banda = this.casa.raiz.querySelector<HTMLElement>('#tm-banda')!;
    const b = (t: string) => Object.assign(document.createElement('b'), { textContent: t });
    banda.replaceChildren('Cambias ', b('solo'), ' el motor de ', b(`«${r.vehiculo || 'tu vehículo'}»`), '. El de Mis motores queda igual.');
    banda.hidden = false;
    const vuelve = this.casa.raiz.querySelector<HTMLAnchorElement>('#tm-blocky')!;
    vuelve.textContent = '← Volver';
    vuelve.setAttribute('aria-label', 'Volver a Blocky sin cambiar el motor');
    vuelve.addEventListener('click', () => {
      this.saliendo = true;
      tomarRecado(sesion(), 'taller');
    });
    const pon = this.casa.raiz.querySelector<HTMLElement>('.tm-cab [data-a="carro"]')!;
    pon.querySelector('.largo')!.textContent = 'Ponerlo en mi carro';
    pon.title = 'Cambia el motor de tu vehículo por este y vuelve a Blocky (V)';
    this.casa.poner(probable(motorDeCopia(r.motor, this.casa.c())), r.motor.tono ? tonoDeCopia(r.motor) : null);
  }

  /** Lo que se lleva el vehículo: con su `origen` si es igual a uno guardado, o si sigue siendo el que llegó, cambiado. */
  private copia(): MotorPropio {
    const [c, tono] = [this.casa.c(), this.casa.tono()];
    const m = copiaDeMotor(c, tono);
    const suyo = this.casa.mios().find((x) => x.c.nombre === c.nombre);
    if (suyo && mismoMotor(m, copiaDeMotor(suyo.c, suyo.tono))) return copiaDeGuardado(c, tono);
    const { origen } = this.edita?.motor ?? {};
    return origen && origen.nombre === c.nombre ? { ...m, origen } : m;
  }

  /** «Ponlo en un carro» y «Ponerlo en mi carro». */
  alCarro(): void {
    const guardado = !this.edita && this.casa.guardar();
    const { pieza = null, vehiculo = '' } = this.edita ?? {};
    const motor = this.edita || guardado ? this.copia() : copiaDeMotor(this.casa.c(), this.casa.tono());
    if (!dejarRecado(sesion(), { para: 'carro', motor, pieza, vehiculo })) return this.casa.decir('Este navegador no deja pasar el motor. Toca «Copiar motor» y pégalo en Blocky.');
    this.saliendo = true;
    window.location.assign(JUEGO);
  }

  async copiar(): Promise<void> {
    const texto = textoDeMotor(copiaDeMotor(this.casa.c(), this.casa.tono()));
    try {
      await navigator.clipboard.writeText(texto);
      this.casa.decir(`«${this.casa.c().nombre}» copiado. Pégalo en otro taller de motores, en Blocky o en un mensaje.`);
    } catch {
      // Dentro de un marco el navegador puede no dejar: se enseña marcado para copiarlo a mano.
      this.abrir('Copiar motor', 'Este navegador no deja copiarlo solo. Ya está marcado: cópialo.', texto);
    }
  }

  /** Abre la hoja de pegar; con `texto`, ya puesto. */
  pegar(texto = ''): void {
    this.abrir('Pegar motor', 'En el otro taller de motores toca «Copiar motor» y pega aquí el texto.', null, texto);
  }
  /** Pegado directo, con Ctrl + V: si es un motor, entra; si no, la hoja dice por qué. */
  pegado(texto: string): void {
    if (!this.traer(texto)) this.pegar(texto);
  }

  private traer(texto: string): boolean {
    const r = leerTextoDeMotor(texto);
    if (!r.ok) return false;
    const tono = r.motor.tono ? tonoDeCopia(r.motor) : null;
    const c = probable(motorDeCopia(r.motor));
    const mios = this.casa.mios();
    const ya = mios.find((x) => mismoMotor(copiaDeMotor(x.c, x.tono), copiaDeMotor(c, tono)));
    if (ya) {
      this.casa.poner(ya.c, ya.tono);
      this.casa.decir(`Ese ya lo tienes: «${ya.c.nombre}».`);
      return true;
    }
    c.nombre = nombreLibre(c.nombre, mios.map((x) => x.c.nombre));
    const listo = this.casa.traer(c, tono);
    this.casa.decir(!listo ? `«${c.nombre}» está puesto, pero este navegador no deja guardarlo.` : r.sinTono ? `«${c.nombre}» ya está en Mis motores. Su sonido no se pudo leer: suena con el de siempre.` : `«${c.nombre}» ya está en Mis motores. Enciéndelo.`);
    return true;
  }

  /** `copia`: el texto a copiar, solo para leer; `null`, la hoja de pegar. */
  private abrir(titulo: string, que: string, copia: string | null, texto = ''): void {
    const h = (this.hoja ??= this.casa.raiz.appendChild(Object.assign(document.createElement('dialog'), { className: 'tm-hoja' })));
    h.innerHTML = `<form method="dialog"><h2 id="tm-hoja-t">${titulo}</h2><p id="tm-hoja-q">${que}</p>
      <textarea id="tm-hoja-x" rows="4" spellcheck="false" autocapitalize="off" autocomplete="off" aria-labelledby="tm-hoja-t" aria-describedby="tm-hoja-q tm-hoja-e" ${copia === null ? '' : 'readonly'}></textarea>
      <p class="tm-mal" id="tm-hoja-e" role="alert"></p>
      <div class="tm-fila"><button class="tm-boton" value="no">${copia === null ? 'Cancelar' : 'Listo'}</button>${copia === null ? '<button class="tm-boton tm-fuerte" id="tm-hoja-si" type="button">Traerlo a Mis motores</button>' : ''}</div></form>`;
    h.setAttribute('aria-labelledby', 'tm-hoja-t');
    const t = h.querySelector('textarea')!;
    t.value = copia ?? texto;
    h.showModal();
    t.focus();
    if (copia !== null) return t.select();
    const si = h.querySelector<HTMLButtonElement>('#tm-hoja-si')!;
    const revisar = () => {
      const x = t.value.trim();
      const r = x ? leerTextoDeMotor(x) : null;
      const mal = r && !r.ok ? (/^\{.*"blocky-motor"/s.test(x) ? `Ese motor no se puede leer: ${r.motivo}.` : 'Eso no es un motor. Cópialo con «Copiar motor».') : '';
      h.querySelector('#tm-hoja-e')!.textContent = mal && `✕ ${mal}`;
      t.classList.toggle('mal', !!mal);
      t.setAttribute('aria-invalid', String(!!mal));
      si.disabled = !r?.ok;
    };
    t.addEventListener('input', revisar);
    si.addEventListener('click', () => {
      if (this.traer(t.value.trim())) h.close();
    });
    revisar();
  }

  cerrar(): void {
    this.hoja?.close();
  }
}
