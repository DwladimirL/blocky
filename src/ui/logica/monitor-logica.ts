// Nodo `interfaz-informacion` (F5, D-38): el monitor de la lógica y la placa del HUD al probar (`MonitorLogica.md`). Lee el `EstadoLogica` de cada paso y no cambia nada.
// Empieza plegado en cada prueba (abierto deja 35–41 % de escena en teléfono vertical). Los avisos salen una vez por suceso.
import type { EstadoLogica } from '../../contratos/logica';
import { claseTamano } from '../clase-tamano';
import { escapar } from '../cifras';
import { contextoLogica } from './contexto-logica';
import { resumenMonitor, textoPlacaLogica, type ResumenMonitor } from './monitor-modelo';
import './logica.css';

/** Cuánto sigue a la vista el aviso «la regla manda» después de que deja de pasar, en ms. */
export const MS_AVISO_MANDA = 2500;

export function htmlMonitor(r: ResumenMonitor, abierto: boolean, avisoManda: string | null): string {
  const filas = r.filas
    .map(
      (f) => `<div class="bl-monitor__regla bl-monitor__regla--${f.encendida ? 'on' : 'off'}" data-id="${escapar(f.id)}">
      <span class="bl-monitor__punto" aria-hidden="true">${f.encendida ? '●' : '○'}</span>
      <span class="bl-monitor__texto"><span><b>${f.numero}</b> ${escapar(f.frase)}</span>${f.lecturas.length ? `<small>${f.lecturas.map(escapar).join(' · ')}</small>` : ''}</span>
      <span class="bl-monitor__estado">${f.encendida ? 'encendida' : 'apagada'}${f.etiqueta ? ` <span class="${f.gana ? 'bl-monitor__gana' : 'bl-monitor__pierde'}">${escapar(f.etiqueta)}</span>` : ''}</span>
    </div>`,
    )
    .join('');
  return `<header class="bl-monitor__cab"><strong>Lógica</strong><span class="bl-monitor__modo-texto">${r.modo ? `Modo ${escapar(r.modo)} · M cambia` : 'sin modos'}</span>
      <button type="button" class="bl-boton bl-monitor__plegar" data-a="plegar" aria-label="Plegar el monitor de lógica" aria-expanded="${abierto}">▴</button></header>
    ${r.avisoCorte ? `<p class="bl-alerta bl-alerta--logica bl-alerta--rojo" role="alert">${escapar(r.avisoCorte)}</p>` : ''}
    ${avisoManda ? `<p class="bl-alerta bl-alerta--logica bl-alerta--amarillo" role="status">${escapar(avisoManda)}</p>` : ''}
    <div class="bl-monitor__reglas">${filas}</div>
    ${r.pie ? `<p class="bl-monitor__pie">${escapar(r.pie)}</p>` : ''}`;
}

export class MonitorLogica {
  private readonly fila: HTMLElement;
  private readonly placaModo: HTMLElement;
  private readonly placaLogica: HTMLButtonElement;
  private readonly avisoPlegado: HTMLElement;
  private readonly monitor: HTMLElement;
  private abierto = false;
  private firma = '';
  private ultimo: EstadoLogica | null = null;
  private mandaTexto: string | null = null;
  private mandaClave = '';
  private mandaHasta = 0;

  /** `lugar` (F14): un nodo del HUD antes del cual se pone el monitor, para que llegar en su propio trozo no cambie el orden del HUD; sin él, al final. */
  constructor(
    private readonly hud: HTMLElement,
    lugar: Node | null = null,
  ) {
    this.fila = document.createElement('div');
    this.fila.className = 'bl-hud__logica';
    this.fila.dataset.prueba = 'hud-logica';
    this.fila.hidden = true;
    this.fila.innerHTML = `<span class="bl-logica-placa bl-hud__modo" role="status" data-prueba="hud-modo" hidden></span>
      <button type="button" class="bl-logica-placa bl-hud__monitor" data-prueba="hud-monitor" aria-expanded="false" aria-controls="bl-monitor"></button>`;
    this.placaModo = this.fila.querySelector('.bl-hud__modo')!;
    this.placaLogica = this.fila.querySelector('.bl-hud__monitor')!;
    this.avisoPlegado = document.createElement('p');
    this.avisoPlegado.className = 'bl-alerta bl-alerta--logica bl-alerta--amarillo bl-hud__aviso-logica';
    this.avisoPlegado.setAttribute('role', 'status');
    this.avisoPlegado.hidden = true;
    this.monitor = document.createElement('section');
    this.monitor.className = 'bl-monitor';
    this.monitor.id = 'bl-monitor';
    this.monitor.dataset.prueba = 'monitor-logica';
    this.monitor.setAttribute('aria-label', 'Monitor de la lógica');
    this.monitor.hidden = true;
    if (lugar && lugar.parentNode === hud) for (const n of [this.fila, this.avisoPlegado, this.monitor]) hud.insertBefore(n, lugar);
    else hud.append(this.fila, this.avisoPlegado, this.monitor);
    document.addEventListener('bl:clase-tamano', () => this.colocar());
    this.placaLogica.addEventListener('click', () => this.alternar(!this.abierto));
    this.monitor.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('[data-a="plegar"]')) this.alternar(false);
    });
    this.avisoPlegado.addEventListener('click', () => this.avisoPlegado.classList.toggle('bl-hud__aviso-logica--entero'));
  }

  /** Cada prueba empieza plegada y sin avisos. */
  reiniciar(): void {
    this.abierto = false;
    this.ultimo = null;
    this.firma = '';
    this.mandaTexto = null;
    this.mandaClave = '';
    this.mandaHasta = 0;
    this.pintar();
  }

  /** El estado del último paso (o `null` si no hay: la placa dice «—»). Solo repinta si algo cambió. */
  mostrar(estado: EstadoLogica | null): void {
    this.ultimo = estado;
    this.pintar();
  }

  /**
   * El monitor es una tarjeta propia fuera del HUD (el HUD tiene `transform` y desplazamiento: la atraparía o la cortaría). En CV, M y A va justo bajo el HUD, que mide lo que
   * miden sus avisos: nunca encima de sus botones. En CH el CSS la pone en el panel lateral de la derecha.
   */
  private colocar(): void {
    const destino = this.hud.parentElement ?? this.hud;
    if (this.monitor.parentElement !== destino) destino.append(this.monitor);
    const c = claseTamano();
    if (c !== 'CH' && !this.hud.hidden) {
      const abajo = Math.round(this.hud.getBoundingClientRect().bottom + 8);
      if (this.monitor.style.top !== `${abajo}px`) this.monitor.style.top = `${abajo}px`;
    } else if (this.monitor.style.top) this.monitor.style.top = '';
  }

  private alternar(abrir: boolean): void {
    this.abierto = abrir;
    this.firma = '';
    this.pintar();
  }

  private pintar(): void {
    this.colocar();
    const viva = contextoLogica();
    const logica = viva?.logica ?? null;
    const hay = !!logica && logica.bloques.length > 0;
    this.fila.hidden = !hay;
    if (!hay || !viva) {
      this.monitor.hidden = true;
      this.avisoPlegado.hidden = true;
      this.firma = '';
      return;
    }
    const r = resumenMonitor(logica, this.ultimo, viva.contexto);
    // «La regla manda»: una vez por suceso; sigue a la vista un rato después de que deja de pasar.
    const ahora = Date.now();
    const clave = r.avisoManda ?? '';
    if (r.avisoManda) {
      if (clave !== this.mandaClave) this.mandaClave = clave;
      this.mandaTexto = r.avisoManda;
      this.mandaHasta = ahora + MS_AVISO_MANDA;
    } else if (ahora >= this.mandaHasta) {
      this.mandaTexto = null;
      this.mandaClave = '';
    }
    const manda = this.mandaTexto;
    const placaLogica = `${textoPlacaLogica(r, this.ultimo !== null)} ${this.abierto ? '▴' : '▾'}`;
    const modoTexto = r.modo ? `Modo ${r.modo}` : '';
    const html = this.abierto ? htmlMonitor(r, true, manda) : '';
    const firma = [modoTexto, placaLogica, this.abierto, manda ?? '', r.avisoCorte ?? '', html].join('¦');
    if (firma === this.firma) return;
    this.firma = firma;
    this.fila.dataset.abierto = this.abierto ? 'si' : 'no';
    this.placaModo.hidden = modoTexto === '';
    this.placaModo.textContent = modoTexto;
    this.placaLogica.textContent = placaLogica;
    this.placaLogica.setAttribute('aria-expanded', String(this.abierto));
    this.placaLogica.classList.toggle('bl-logica-placa--aviso', !!r.avisoCorte);
    this.monitor.hidden = !this.abierto || this.hud.hidden;
    this.monitor.innerHTML = html;
    // Plegado, el aviso va en una línea bajo la placa (el corte también: no se esconde).
    const plegado = !this.abierto ? r.avisoCorte ?? manda : null;
    this.avisoPlegado.hidden = !plegado;
    this.avisoPlegado.textContent = plegado ?? '';
    this.avisoPlegado.setAttribute('role', r.avisoCorte && !this.abierto ? 'alert' : 'status');
    this.avisoPlegado.classList.toggle('bl-alerta--rojo', !!r.avisoCorte && !this.abierto);
    this.avisoPlegado.classList.toggle('bl-alerta--amarillo', !(r.avisoCorte && !this.abierto));
  }
}
