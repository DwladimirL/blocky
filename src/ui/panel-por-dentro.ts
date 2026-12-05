// Nodo `interfaz-informacion` (F6, D-46, D-47; contrato visual `PanelMotor.md`): la pestaña «Por dentro» del panel Ajustar de un motor de cilindros.
// Aviso de detonación siempre escrito, curva de par y potencia (con la de antes en la vista previa), tres cifras con su «qué la sube o la baja» y cuatro barras
// (biela, compresión, mezcla, avance) con el tramo donde el motor detona rayado y «! baja esta» en la barra que más la baja. Cada barra: − y + de 44 px, deslizador
// (vista previa mientras se arrastra, se aplica al soltar) y teclado (flechas en el deslizador, Enter en − y +).
import type { CambioStat } from '../contratos/stats';
import type { BarraMecanica, CifraPorDentro, DatosPorDentro, RangoCampo } from '../editor/motor';
import { BARRAS_MECANICA, TEXTOS_BARRA } from '../editor/motor';
import { escapar, formatear } from './cifras';
import { htmlCurvaMotor } from './curva-motor';
import './banco.css';
import './por-dentro.css';

export interface EstadoPorDentro {
  datos: DatosPorDentro;
  rangos: Record<BarraMecanica, RangoCampo>;
  /** true mientras se arrastra una barra (la curva de antes está en `datos.curvaAntes`). */
  previa: boolean;
  /** La frase del recorte (PM7), o null. */
  recortado: string | null;
  /** Color del motor en la escena, en palabras (`D-35`): «en amarillo en la escena», etc. */
  colorEscena: string;
}

export interface AccionesPorDentro {
  previsualizar(barra: BarraMecanica, valor: number): void;
  aplicar(barra: BarraMecanica, valor: number): void;
}

const fmtBarra = (b: BarraMecanica, v: number) => formatear(v, TEXTOS_BARRA[b].decimales);

function htmlCifraPorDentro(c: CifraPorDentro, antes: CifraPorDentro | undefined): string {
  const valor = c.valor === null ? '—' : formatear(c.valor, c.decimales);
  let delta = '';
  let clase = '';
  if (antes && antes.valor !== null && c.valor !== null) {
    const d = c.valor - antes.valor;
    if (Math.abs(d) >= 10 ** -c.decimales / 2) {
      const sube = d > 0;
      const mejor = c.mejorSi === 'sube' ? sube : !sube;
      clase = mejor ? ' bl-pd__cifra--mejor' : ' bl-pd__cifra--peor';
      delta = ` <span class="bl-pd__delta">${sube ? '▲ +' : '▼ −'}${formatear(Math.abs(d), c.decimales)}</span>`;
    }
  }
  const detalle = c.valor === null ? (c.motivo ?? '') : c.queLaMueve;
  return `<div class="bl-pd__cifra${clase}" data-cifra="${c.clave}" tabindex="0" title="${escapar(c.queLaMueve)}" data-mueve="${escapar(c.queLaMueve)}">
    <span class="bl-banco6__nombre">${escapar(c.nombre)}</span>
    <span class="bl-banco6__valor"><span class="bl-banco6__numero">${valor}</span> <span class="bl-banco6__unidad">${escapar(c.unidad)}</span>${delta}</span>
    <small class="bl-pd__mueve">${escapar(detalle)}</small></div>`;
}

export class VistaPorDentro {
  readonly caja: HTMLElement;
  private estado: EstadoPorDentro | null = null;
  private arrastrando: BarraMecanica | null = null;

  constructor(
    host: HTMLElement,
    private readonly acciones: AccionesPorDentro,
  ) {
    this.caja = host;
    const filas = BARRAS_MECANICA.map((b) => {
      const t = TEXTOS_BARRA[b];
      return `<div class="bl-forma__fila bl-pd__barra" data-barra-mec="${b}" data-prueba="barra-${b}" title="${escapar(t.queLaMueve)}">
        <div class="bl-forma__linea"><span class="bl-forma__nombre">${t.nombre} <span class="bl-pd__baja" data-campo="baja">! baja esta</span></span><span class="bl-forma__valor"><span class="bl-forma__numero" data-campo="valor"></span> <span class="bl-forma__unidad" data-campo="unidad">${t.unidad}</span></span></div>
        <button type="button" class="bl-boton bl-forma__paso bl-forma__menos" data-paso-mec="-1" aria-label="Menos ${t.nombre.toLowerCase()}">−</button>
        <div class="bl-pd__riel"><span class="bl-pd__tramo bl-pd__tramo--leve" data-campo="leve"></span><span class="bl-pd__tramo bl-pd__tramo--fuerte" data-campo="fuerte"></span><input type="range" class="bl-forma__deslizador" aria-label="${t.nombre} (${t.unidad})" /></div>
        <button type="button" class="bl-boton bl-forma__paso bl-forma__mas" data-paso-mec="1" aria-label="Más ${t.nombre.toLowerCase()}">+</button>
        <small class="bl-pd__mueve bl-pd__que" data-campo="que">${escapar(t.queLaMueve)}</small>
      </div>`;
    }).join('');
    host.innerHTML = `
      <p class="bl-pd__color" data-campo="color"><span class="bl-pd__cuadro" aria-hidden="true"></span><span data-campo="color-texto"></span></p>
      <p class="bl-motor__det bl-pd__det" data-campo="det" role="status"></p>
      <p class="bl-pd__recorte" data-campo="recorte" role="alert" hidden></p>
      <div class="bl-pd__izq"><div data-campo="curva"></div><div class="bl-pd__cifras" data-campo="cifras"></div><p class="bl-pd__ayuda">ⓘ Toca una cifra: qué la sube o la baja</p></div>
      <div class="bl-pd__der" data-campo="barras">${filas}</div>`;
    for (const fila of host.querySelectorAll<HTMLElement>('[data-barra-mec]')) {
      const b = fila.dataset.barraMec as BarraMecanica;
      const r = fila.querySelector<HTMLInputElement>('input')!;
      r.addEventListener('input', () => {
        this.arrastrando = b;
        fila.querySelector('[data-campo="valor"]')!.textContent = fmtBarra(b, Number(r.value));
        this.acciones.previsualizar(b, Number(r.value));
      });
      r.addEventListener('change', () => {
        this.arrastrando = null;
        this.acciones.aplicar(b, Number(r.value));
      });
      for (const boton of fila.querySelectorAll<HTMLButtonElement>('[data-paso-mec]')) {
        boton.addEventListener('click', () => {
          const e = this.estado;
          if (!e) return;
          const rango = e.rangos[b];
          this.acciones.aplicar(b, e.datos.mecanica[b] + Number(boton.dataset.pasoMec) * rango.paso);
        });
      }
    }
    // En el teléfono, tocar una cifra abre su «qué la sube o la baja».
    host.addEventListener('click', (ev) => {
      const c = (ev.target as HTMLElement).closest<HTMLElement>('[data-cifra]');
      if (c) c.toggleAttribute('data-abierta');
    });
  }

  actualizar(e: EstadoPorDentro): void {
    this.estado = e;
    const d = e.datos;
    const h = this.caja;
    const nivel = d.aviso.nivel;
    h.dataset.vista = e.previa ? 'previa' : 'aplicado';
    const det = h.querySelector<HTMLElement>('[data-campo="det"]')!;
    det.dataset.detonacion = nivel === 'vacia' ? 'vacia' : nivel;
    det.innerHTML = `<strong>${nivel === 'ninguna' ? '✓' : '!'} ${escapar(d.aviso.titulo)}</strong> · ${escapar(d.aviso.detalle)}`;
    h.querySelector<HTMLElement>('[data-campo="color-texto"]')!.textContent = e.colorEscena;
    h.dataset.nivel = nivel;
    const rec = h.querySelector<HTMLElement>('[data-campo="recorte"]')!;
    rec.hidden = !e.recortado;
    rec.textContent = e.recortado ?? '';
    if (e.recortado) h.setAttribute('data-recortado', '');
    else h.removeAttribute('data-recortado');
    h.querySelector('[data-campo="curva"]')!.innerHTML = htmlCurvaMotor({
      curva: d.curva,
      antes: e.previa ? d.curvaAntes : null,
      rpmMax: d.resultado.rpmMax,
      etiqueta: e.previa ? 'Vista previa · antes de soltar' : 'Par y potencia a fondo',
      ...(d.sinCombustible ? { motivoVacia: 'Sin combustible: curva vacía' } : {}),
    });
    h.querySelector('[data-campo="cifras"]')!.innerHTML = d.cifras.map((c, i) => htmlCifraPorDentro(c, e.previa ? d.cifrasAntes?.[i] : undefined)).join('');
    for (const fila of h.querySelectorAll<HTMLElement>('[data-barra-mec]')) {
      const b = fila.dataset.barraMec as BarraMecanica;
      const rango = e.rangos[b];
      const v = d.mecanica[b];
      const r = fila.querySelector<HTMLInputElement>('input')!;
      r.min = String(rango.min);
      r.max = String(rango.max);
      r.step = String(rango.paso);
      if (this.arrastrando !== b) r.value = String(v);
      fila.querySelector('[data-campo="valor"]')!.textContent = b === 'largoBielaMm' ? `${fmtBarra(b, v)}` : fmtBarra(b, v);
      if (b === 'largoBielaMm') {
        const c = d.resultado.cilindros[0];
        fila.querySelector('[data-campo="unidad"]')!.textContent = c ? `mm · λ = r/L ${formatear(c.carreraMm / 2 / v, 2)}` : 'mm';
      }
      const tramo = d.tramos.find((t) => t.barra === b);
      const pos = (x: number | null) => (x === null ? null : Math.max(0, Math.min(100, ((x - rango.min) / (rango.max - rango.min)) * 100)));
      const leve = pos(tramo?.leveDesde ?? null);
      const fuerte = pos(tramo?.fuerteDesde ?? null);
      const sLeve = fila.querySelector<HTMLElement>('[data-campo="leve"]')!;
      const sFuerte = fila.querySelector<HTMLElement>('[data-campo="fuerte"]')!;
      sLeve.hidden = leve === null;
      sFuerte.hidden = fuerte === null;
      if (leve !== null) sLeve.style.left = `${leve}%`;
      if (fuerte !== null) sFuerte.style.left = `${fuerte}%`;
      const baja = d.bajaEsta === b;
      fila.toggleAttribute('data-baja-esta', baja);
      fila.toggleAttribute('data-detona', tramo !== undefined && tramo.leveDesde !== null && v >= tramo.leveDesde);
    }
  }
}

/** La fila ▲▼ no se usa aquí: las cifras de la vista previa llevan su delta. Se exporta para el tipo de la vista previa del taller. */
export type FilaCambio = CambioStat;
