// Nodo `piezas-transmision` (F19, `Transmision.md`): la transmisión en pantalla. En el panel de los datos, las pestañas Vehículo · Camino · Marchas, solo si el vehículo tiene piezas de
// transmisión; y en la hoja Ajustar, la sección de cada pieza. Solo dibuja lo que calculan `camino.ts` y `ajustes-transmision.ts` y avisa de cada toque: no guarda nada del vehículo.
import type { Uid, Vec3 } from '../contratos/comunes';
import type { PiezaColocada } from '../contratos/vehiculo';
import type { CampoALaMedida } from '../contratos/transmision';
import { NUMEROS_TRANSMISION, OPCIONES_TRANSMISION, SALTO_MARCHA, type AjusteTransmision, type CambioTransmision, type CampoNumero, type CampoOpcion, type OpcionAjuste } from '../editor/conectores/ajustes-transmision';
import type { AhoraCamino, EstadoFila, FilaMarcha, VistaCamino } from '../editor/conectores/camino';
import { NOMBRE_PAPEL, numero } from '../editor/conectores/textos-transmision';
import { escapar, formatear } from './cifras';
import './panel-transmision.css';

export type PestanaDatos = 'vehiculo' | 'camino' | 'marchas';
const PESTANAS: readonly { id: PestanaDatos; nombre: string }[] = [
  { id: 'vehiculo', nombre: 'Vehículo' },
  { id: 'camino', nombre: 'Camino' },
  { id: 'marchas', nombre: 'Marchas' },
];

const MARCA: Record<EstadoFila, string> = { ok: '✓', falta: '+', sin: '—', avisa: '!', rota: '✕' };
/** Lo que dice cada marca a quien no la ve. */
const DICE: Record<EstadoFila, string> = { ok: 'puesta y con fuerza', falta: 'falta', sin: 'puesta, sin fuerza', avisa: 'por romperse', rota: 'rota' };

export const TEXTO_MARCHAS = 'La fuerza sube con una relación más alta; la velocidad baja. Las dos suben con un motor mejor.';
export const TEXTO_IRROMPIBLE = { si: 'Nada de la transmisión se rompe en este carro.', no: 'Si una pieza pasa de lo que aguanta, se rompe en la prueba.' } as const;

const boton = (hace: string, texto: string, tecla = '', primario = false) =>
  `<button type="button" class="bl-boton${primario ? ' bl-boton--primario' : ''}" data-camino="${hace}" data-prueba="camino-${hace}">${escapar(texto)}${tecla ? ` <kbd>${tecla}</kbd>` : ''}</button>`;

const interruptor = (texto: string, si: boolean, datos: string) =>
  `<button type="button" role="switch" class="bl-boton bl-interruptor" aria-checked="${si}" ${datos}><span>${texto}</span><span class="bl-interruptor__pista" aria-hidden="true"></span></button>`;

export interface ExtrasCamino {
  /** Con un kit abierto, Q es del kit: el camino no ofrece su botón. */
  conKit: boolean;
  /** Por qué no se puede poner la que falta donde está todo ahora («Falta 1,25 m…»), o null. */
  freno: string | null;
}

/** La pestaña Camino. Pura. */
export function htmlCamino(v: VistaCamino, x: ExtrasCamino): string {
  const filas = v.filas
    .map((f) => {
      const dentro = `<span class="bl-camino-marca" aria-hidden="true">${MARCA[f.e]}</span><span class="bl-camino-nombre">${escapar(f.nombre)}<span class="bl-solo-lector">: ${DICE[f.e]}.</span></span><small>${escapar(f.detalle)}</small>`;
      const datos = `class="bl-camino-fila" data-pieza="${f.papel}" data-e="${f.e}"${f.papel === 'caja' && v.propia ? ' data-armada' : ''}`;
      return `<li>${f.uid ? `<button type="button" ${datos} data-uid="${escapar(f.uid)}" title="Elegir esta pieza">${dentro}</button>` : `<div ${datos}>${dentro}</div>`}</li>`;
    })
    .join('');
  const a = v.ahora;
  let ahora: string;
  if (a) {
    const poner = a.boton?.hace === 'poner';
    const freno = poner ? x.freno : null;
    const conBoton = a.boton && !(poner && (x.conKit || freno));
    // Q hace lo que pide el camino, salvo reparar. Con un kit abierto, Q es del kit.
    const conQ = a.boton && a.boton.hace !== 'reparar' && !x.conKit;
    ahora = `<section class="bl-camino-ahora" data-tono="${freno ? 'mal' : a.tono}"${freno ? ' data-freno' : ''} aria-live="polite">
      <h3>${escapar(a.titulo)}</h3><p>${escapar(freno ? `No cabe todavía. ${freno}.` : a.texto)}</p>
      ${conBoton ? boton(a.boton!.hace, a.boton!.texto, conQ ? 'Q' : '', true) : ''}
      ${a.todas && !x.conKit && !freno ? boton('completar', 'Poner todo lo que falta', 'Mayús + Q') : ''}
      ${a.aLaMedida ? boton('a-la-medida', a.aLaMedida) : ''}
      ${poner && conBoton ? '<p class="bl-camino-teclas" data-camino-teclas>Q pone la pieza que falta · Mayús + Q las pone todas · P prueba</p>' : ''}
    </section>`;
  } else {
    ahora = `<section class="bl-irrompible" data-irrompible="${v.irrompible}">${interruptor('Irrompible', v.irrompible, 'data-camino="irrompible" data-prueba="irrompible"')}<p>${v.irrompible ? TEXTO_IRROMPIBLE.si : TEXTO_IRROMPIBLE.no}</p></section>`;
  }
  const otro = v.de > 1 ? boton('otro', `Motor ${v.cual} de ${v.de} · ver el ${v.cual === v.de ? 1 : v.cual + 1}`) : '';
  return `<div class="bl-camino"${v.falta ? ` data-falta="${v.falta}"` : ''}${v.completo ? ' data-completo' : ''}><ol class="bl-camino-lista" aria-label="El camino de la fuerza, del motor a las ruedas">${filas}</ol>${ahora}${otro}</div>`;
}

/** Por qué unas marchas no llegan a las vueltas de su motor: «En 4.ª y 5.ª, el aire no la deja llegar a las vueltas del motor». Pura. */
export function notasDeMarchas(marchas: readonly FilaMarcha[]): string[] {
  const cuales = (topa: FilaMarcha['topa']) => marchas.filter((m) => m.topa === topa).map((m) => (m.nombre === 'R' ? 'reversa' : m.nombre));
  const frase = (n: string[], porque: string) => (n.length ? [`En ${n.length > 1 ? `${n.slice(0, -1).join(', ')} y ${n.at(-1)}` : n[0]}, ${porque} antes de llegar a las vueltas del motor.`] : []);
  return [...frase(cuales('agarre'), 'las ruedas patinan'), ...frase(cuales('aire'), 'la frena el aire')];
}

/** La pestaña Marchas. Pura. */
export function htmlMarchas(v: VistaCamino): string {
  const filas = v.relaciones
    .map((r, i) => {
      const m = v.marchas?.[i];
      return `<tr><th scope="row">${r.nombre}</th><td>${m ? `${formatear(m.parRuedasNm, 0)} N·m` : '—'}</td><td>${m?.kmh ? `${formatear(m.kmh, 0)} km/h` : '—'}</td></tr>`;
    })
    .join('');
  const l = v.limita;
  const pct = l ? Math.round(l.uso * 100) : 0;
  const limita = l
    ? `<section class="bl-limita" data-e="${l.uso >= 0.85 && !v.irrompible ? 'avisa' : 'ok'}"><h3>Lo que limita: ${escapar(l.parte)}</h3>
      <div class="bl-limita-barra" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.min(100, pct)}" aria-label="Cuánto se le exige"><i style="width:${Math.min(100, pct)}%"></i><span>${pct} %</span></div>
      <p>Le llegan ${formatear(l.llega, 0)} de ${formatear(l.aguanta, 0)} ${l.unidad}. ${escapar(l.queSube)}</p></section>`
    : '';
  const sin = v.sinCifras ? `<p class="bl-marchas-sin" role="status">${escapar(v.sinCifras)}</p>` : '';
  const tabla = v.relaciones.length
    ? `<table class="bl-marchas-tabla"${v.marchas ? '' : ' data-sin'}><thead><tr><th scope="col">Marcha</th><th scope="col">En las ruedas</th><th scope="col">Hasta</th></tr></thead><tbody>${filas}</tbody></table>${notasDeMarchas(v.marchas?.filter((m) => m.kmh !== null) ?? []).map((t) => `<p class="bl-marchas-que" data-topa>${escapar(t)}</p>`).join('')}`
    : '';
  return `<div class="bl-marchas">${sin}${tabla}<p class="bl-marchas-que">${TEXTO_MARCHAS}</p>${limita}</div>`;
}

/** Lo que se suma a la pestaña Vehículo: lo que llega a las ruedas. Pura. */
export function htmlEnLasRuedas(v: VistaCamino): string {
  const m = v.marchas?.[0];
  return `<div class="bl-cifra bl-en-las-ruedas" title="${escapar(TEXTO_MARCHAS)}"><span class="bl-cifra__nombre">En las ruedas${m ? ', en 1.ª' : ''}</span><span class="bl-cifra__valor">${m ? `${formatear(m.parRuedasNm, 0)} <span class="bl-cifra__unidad">N·m</span>` : '—'}</span>${m ? '' : `<small class="bl-en-las-ruedas__motivo">${escapar(v.sinCifras ?? '')}</small>`}</div>`;
}

export interface AccionesCamino {
  elegir(uid: Uid): void;
  poner(todas: boolean): void;
  reparar(uid: Uid): void;
  /** «Hacerlo a la medida» en la pieza rota: la repara y le quita lo puesto a mano. */
  aLaMedida(uid: Uid): void;
  irrompible(si: boolean): void;
  /** Abrir en la mesa la caja propia a medias, volver a unir la rueda suelta o tomar un motor. */
  remediar(que: Exclude<NonNullable<AhoraCamino['boton']>['hace'], 'poner' | 'reparar'>): void;
  /** El camino del motor que sigue. */
  otro(): void;
}

/** Las pestañas y su cuerpo, dentro del panel de los datos (`.bl-stats`). Sin piezas de transmisión no hay nada en la página: el panel queda como siempre. */
export class PanelCamino {
  private readonly nav = document.createElement('div');
  private readonly cuerpo = document.createElement('div');
  private readonly enRuedas = document.createElement('div');
  private vista: VistaCamino | null = null;
  private x: ExtrasCamino = { conKit: false, freno: null };
  private firma = '';
  private _pestana: PestanaDatos = 'vehiculo';

  constructor(
    private readonly panel: HTMLElement,
    private readonly hacer: AccionesCamino,
  ) {
    this.nav.className = 'bl-datos-pestanas';
    this.nav.setAttribute('role', 'tablist');
    this.nav.setAttribute('aria-label', 'Datos del vehículo');
    this.nav.innerHTML = PESTANAS.map((p) => `<button type="button" role="tab" class="bl-boton" id="bl-datos-tab-${p.id}" data-datos="${p.id}" data-prueba="datos-${p.id}">${p.nombre}</button>`).join('');
    this.cuerpo.className = 'bl-datos';
    this.cuerpo.setAttribute('role', 'tabpanel');
    this.enRuedas.className = 'bl-datos-ruedas';
    this.nav.addEventListener('click', (e) => {
      const t = (e.target as Element).closest<HTMLElement>('[data-datos]');
      if (!t) return;
      e.stopPropagation();
      this.ver(t.dataset.datos as PestanaDatos);
    });
    // Las flechas pasan de una pestaña a otra, como en toda lista de pestañas; no llegan a la escena.
    this.nav.addEventListener('keydown', (e) => {
      const paso = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!paso) return;
      e.preventDefault();
      e.stopPropagation();
      const i = PESTANAS.findIndex((p) => p.id === this._pestana);
      this.ver(PESTANAS[(i + paso + PESTANAS.length) % PESTANAS.length]!.id);
      this.nav.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
    });
    this.cuerpo.addEventListener('click', (e) => {
      // Las filas llevan `data-pieza` con su papel: no son fichas de la paleta.
      e.stopPropagation();
      const t = (e.target as Element).closest<HTMLElement>('button');
      if (!t || !this.vista) return;
      if (t.dataset.uid) return this.hacer.elegir(t.dataset.uid);
      const pieza = this.vista.ahora?.pieza;
      switch (t.dataset.camino) {
        case 'poner':
          return this.hacer.poner(false);
        case 'completar':
          return this.hacer.poner(true);
        case 'reparar':
          return pieza ? this.hacer.reparar(pieza) : undefined;
        case 'mesa':
        case 'rueda':
        case 'motor':
          return this.hacer.remediar(t.dataset.camino);
        case 'a-la-medida':
          return pieza ? this.hacer.aLaMedida(pieza) : undefined;
        case 'irrompible':
          return this.hacer.irrompible(!this.vista.irrompible);
        case 'otro':
          return this.hacer.otro();
      }
    });
  }

  get pestana(): PestanaDatos {
    return this._pestana;
  }

  ver(p: PestanaDatos): void {
    this._pestana = p;
    this.pintar();
  }

  mostrar(v: VistaCamino | null, x: ExtrasCamino): void {
    this.vista = v;
    this.x = x;
    this.pintar();
  }

  private pintar(): void {
    const v = this.vista;
    const firma = v ? JSON.stringify([v, this.x, this._pestana]) : '';
    if (firma === this.firma) return;
    this.firma = firma;
    if (!v) {
      this.nav.remove();
      this.cuerpo.remove();
      this.enRuedas.remove();
      delete this.panel.dataset.pestana;
      return;
    }
    this.panel.dataset.pestana = this._pestana;
    if (!this.nav.isConnected) {
      const cifras = this.panel.querySelector('.bl-stats__cuerpo')!;
      cifras.before(this.nav);
      cifras.after(this.enRuedas, this.cuerpo);
    }
    for (const t of this.nav.querySelectorAll<HTMLElement>('[data-datos]')) {
      const si = t.dataset.datos === this._pestana;
      t.setAttribute('aria-selected', String(si));
      t.tabIndex = si ? 0 : -1;
    }
    this.enRuedas.innerHTML = htmlEnLasRuedas(v);
    const foco = this.cuerpo.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
    const [camino, uid] = [foco?.dataset.camino, foco?.dataset.uid];
    this.cuerpo.setAttribute('aria-labelledby', `bl-datos-tab-${this._pestana}`);
    this.cuerpo.innerHTML = this._pestana === 'camino' ? htmlCamino(v, this.x) : this._pestana === 'marchas' ? htmlMarchas(v) : '';
    // Quien va con el teclado sigue en el botón que manda, aunque haya cambiado de pieza.
    if (camino) (this.cuerpo.querySelector<HTMLElement>(`[data-camino="${camino}"]`) ?? this.cuerpo.querySelector<HTMLElement>('[data-camino]'))?.focus({ preventScroll: true });
    else if (uid) this.cuerpo.querySelector<HTMLElement>(`[data-uid="${CSS.escape(uid)}"]`)?.focus({ preventScroll: true });
  }
}

/** Los discos sobre la escena: + donde falta una, ! en la que va al límite y ✕ en la rota. Con forma propia cada uno, no solo color. */
export interface MarcaEscena {
  e: 'falta' | 'avisa' | 'rota';
  punto: Vec3;
  /** F24: la pieza que falta; su marca se corre si el motor la tapa (`seguir`). */
  falta?: PiezaColocada;
  /** Lo que se dice junto al disco: «22°» en el cardán que va en la mano. */
  cifra?: string;
}
const RADIO_MARCA_PX = 14;

export class MarcasCamino {
  private readonly capa = document.createElement('div');
  private marcas: readonly MarcaEscena[] = [];

  constructor(raiz: HTMLElement) {
    this.capa.className = 'bl-camino-marcas';
    this.capa.setAttribute('aria-hidden', 'true');
    // Justo encima de la escena y debajo de todo panel: una marca que queda detrás de uno no se ve (F24, N2).
    const lienzo = raiz.querySelector('canvas');
    if (lienzo) lienzo.after(this.capa);
    else raiz.append(this.capa);
  }

  poner(marcas: readonly MarcaEscena[]): void {
    this.marcas = marcas;
    this.capa.innerHTML = marcas.map((m) => `<span data-e="${m.e}"><i class="bl-camino-marca">${MARCA[m.e]}</i>${m.cifra ? `<b>${m.cifra}</b>` : ''}</span>`).join('');
  }

  /** `lugar`: dónde va la marca de una pieza que falta; null: no sale. `hasta`: dónde empieza el panel derecho, en px: una marca que cae debajo no se dibuja encima de él (F24). */
  seguir(aPantalla: (p: Vec3) => { x: number; y: number }, hasta = Infinity, lugar?: (p: PiezaColocada) => Vec3 | null): void {
    this.marcas.forEach((m, i) => {
      const punto = m.falta && lugar ? lugar(m.falta) : m.punto;
      const { x, y } = aPantalla(punto ?? m.punto);
      const e = this.capa.children[i] as HTMLElement;
      e.hidden = !punto || x > hasta - RADIO_MARCA_PX;
      e.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    });
  }
}

// — La sección de Ajustar —

const opciones = (campo: CampoOpcion, actual: string, nombre: string): string =>
  `<div class="bl-ajustar-opciones" role="radiogroup" aria-label="${nombre}">${(OPCIONES_TRANSMISION[campo] as readonly OpcionAjuste[])
    .map((o) => `<button type="button" role="radio" class="bl-boton bl-ajustar-opcion" aria-checked="${o.valor === actual}" data-campo-t="${campo}" data-valor="${o.valor}" data-prueba="t-${o.valor}"><b>${o.nombre}</b><small>${o.frase}</small></button>`)
    .join('')}</div>`;

const pasador = (clave: string, nombre: string, valor: string, ayuda = ''): string => `<div class="bl-ajustar-paso" data-paso="${clave}"${ayuda ? ` title="${escapar(ayuda)}"` : ''}>
    <span>${nombre}</span><button type="button" class="bl-boton" data-mas="-1" aria-label="Menos ${escapar(nombre.toLowerCase())}">−</button><output>${valor}</output><button type="button" class="bl-boton" data-mas="1" aria-label="Más ${escapar(nombre.toLowerCase())}">+</button>${ayuda ? `<small>${ayuda}</small>` : ''}</div>`;

const conNumero = (a: AjusteTransmision, campo: CampoNumero): string => {
  const n = NUMEROS_TRANSMISION[campo];
  return pasador(`numero:${campo}`, n.nombre, `${numero(a.config[campo])} ${n.unidad}`, n.queLaMueve);
};

/** La sección de Ajustar de una pieza de la transmisión. `marcha`: la elegida en la caja. Pura. */
export function htmlAjusteTransmision(a: AjusteTransmision, marcha: number): string {
  const c = a.config;
  let elige = '';
  if (a.papel === 'acople') {
    elige = opciones('acople', c.acople, 'Tipo de acople');
    if (c.acople === 'convertidor')
      elige += `<p class="bl-ajustar-cifra" data-al-arrancar title="La sube arrancar desde parado; baja sola al ganar velocidad.">Al arrancar <b>× ${numero(a.alArrancar ?? 1, 1)}</b><small>Baja solo al ganar velocidad.</small></p>${interruptor('Bloqueo', c.convertidorBloqueo, 'data-bloqueo data-prueba="t-bloqueo"')}<p class="bl-ajustar-nota">Con bloqueo, rodando deja de patinar y no pierde fuerza.</p>`;
  } else if (a.papel === 'caja') {
    const n = c.marchas.length;
    const filas = a.marchas
      .map((m, i) => {
        const cifras = `<b>${m.nombre}</b><span>${numero(m.relacion)} ×</span><span>${m.kmh === null ? '—' : `${formatear(m.kmh, 0)} km/h`}</span>`;
        return i === marcha
          ? `<li data-elegida><div class="bl-marcha-fila">${cifras}</div><button type="button" class="bl-boton" data-marcha-mas="-1" aria-label="Bajar la relación de ${m.nombre}">−</button><button type="button" class="bl-boton" data-marcha-mas="1" aria-label="Subir la relación de ${m.nombre}">+</button></li>`
          : `<li><button type="button" class="bl-boton bl-marcha-fila" data-marcha="${i}">${cifras}</button></li>`;
      })
      .join('');
    elige = `${pasador('marchas', 'Marchas', String(n))}<ul class="bl-marchas-lista" aria-label="Relación de cada marcha">${filas}</ul><p class="bl-ajustar-nota">Más relación empuja más y corre menos.</p>${opciones('engranes', c.engranes, 'Dientes')}${conNumero(a, 'cambioMs')}`;
  } else if (a.papel === 'cardan') elige = opciones('cardanMaterial', c.cardanMaterial, 'Material');
  else elige = `${opciones('diferencial', c.diferencial, 'Tipo de diferencial')}${conNumero(a, 'relacionFinal')}`;

  const medidas = a.aMano
    ? `<h4>Cambiada a mano · Ya no sigue al motor</h4>${a.medidas.map((m) => pasador(`medida:${m.campo}`, m.nombre, `${numero(m.valor, 1)} ${m.campo === 'embragueDiscos' && m.valor === 1 ? 'disco' : m.unidad}`)).join('')}${a.avisos
        .map((t) => `<p class="bl-medida-aviso" role="status"><span aria-hidden="true">!</span> ${escapar(t)}</p>`)
        .join('')}<button type="button" class="bl-boton" data-medida="a-la-medida" data-prueba="t-a-la-medida">A la medida</button>`
    : `<h4><span aria-hidden="true">✓</span> A la medida</h4><p>${a.medidas.map((m) => `${m.nombre}: <b>${numero(m.valor, 1)} ${m.campo === 'embragueDiscos' && m.valor === 1 ? 'disco' : m.unidad}</b>`).join(' · ')}</p><p class="bl-ajustar-nota">${a.conMotor ? 'Sale sola del motor, y lo sigue si cambia.' : 'De fábrica: unida a un motor, toma la suya.'}</p><button type="button" class="bl-boton" data-medida="a-mano" data-prueba="t-a-mano">Cambiar a mano</button>`;
  return `<div class="bl-ajustar" data-pieza="${a.papel}">${elige}<section class="bl-medida"${a.aMano ? ' data-mano' : ''} aria-label="Medidas de ${NOMBRE_PAPEL[a.papel].toLowerCase()}">${medidas}${a.siempreSolas ? `<p class="bl-ajustar-nota">${a.siempreSolas}</p>` : ''}</section></div>`;
}

/** La sección de la transmisión en la hoja Ajustar. `actualizar(null)` la esconde. */
export class PanelAjusteTransmision {
  private readonly seccion = document.createElement('section');
  private a: AjusteTransmision | null = null;
  private marcha = 0;
  private firma = '';

  constructor(
    private readonly raiz: HTMLElement,
    private readonly cambiar: (c: CambioTransmision) => void,
  ) {
    this.seccion.className = 'bl-forma__seccion';
    this.seccion.dataset.seccion = 'transmision';
    this.seccion.dataset.prueba = 'seccion-transmision';
    this.seccion.setAttribute('aria-label', 'Ajustar la transmisión');
    this.seccion.hidden = true;
    this.seccion.addEventListener('click', (e) => {
      e.stopPropagation();
      const b = (e.target as Element).closest<HTMLElement>('button');
      if (b && this.a) this.alTocar(b, this.a);
    });
  }

  private alTocar(b: HTMLElement, a: AjusteTransmision): void {
    const d = b.dataset;
    if (d.campoT) return this.cambiar({ que: 'opcion', campo: d.campoT as CampoOpcion, valor: d.valor! });
    if (d.bloqueo !== undefined) return this.cambiar({ que: 'bloqueo', si: b.getAttribute('aria-checked') !== 'true' });
    if (d.medida) return this.cambiar({ que: d.medida as 'a-mano' | 'a-la-medida' });
    if (d.marcha !== undefined) {
      this.marcha = Number(d.marcha);
      this.pintar();
      this.seccion.querySelector<HTMLElement>('[data-marcha-mas="1"]')?.focus({ preventScroll: true });
      return;
    }
    if (d.marchaMas) return this.cambiar({ que: 'marcha', marcha: this.marcha, relacion: a.marchas[this.marcha]!.relacion + Number(d.marchaMas) * SALTO_MARCHA });
    const paso = b.closest<HTMLElement>('[data-paso]')?.dataset.paso;
    if (!paso || !d.mas) return;
    const lado = Number(d.mas);
    const [que, campo] = paso.split(':');
    if (que === 'marchas') return this.cambiar({ que: 'marchas', cuantas: a.config.marchas.length + lado });
    if (que === 'numero') return this.cambiar({ que: 'numero', campo: campo as CampoNumero, valor: a.config[campo as CampoNumero] + lado * NUMEROS_TRANSMISION[campo as CampoNumero].salto });
    const m = a.medidas.find((x) => x.campo === campo)!;
    this.cambiar({ que: 'medida', campo: campo as CampoALaMedida, valor: m.valor + lado * m.rango.paso });
  }

  actualizar(a: AjusteTransmision | null): void {
    if (a && a.uid !== this.a?.uid) this.marcha = 0;
    this.a = a;
    this.seccion.hidden = !a;
    if (!a) return void (this.firma = '');
    this.marcha = Math.min(this.marcha, Math.max(0, a.marchas.length - 1));
    const antes = this.raiz.querySelector<HTMLElement>('[data-prueba="panel-motor"] [data-seccion="material"]');
    if (antes && this.seccion.nextElementSibling !== antes) antes.before(this.seccion);
    this.pintar();
  }

  private pintar(): void {
    const html = htmlAjusteTransmision(this.a!, this.marcha);
    if (html === this.firma) return;
    this.firma = html;
    // El foco vuelve al mismo botón: con el teclado se puede seguir pulsando.
    const botones = () => [...this.seccion.querySelectorAll<HTMLElement>('button')];
    const foco = document.activeElement as HTMLElement | null;
    const clave = (b: HTMLElement) => JSON.stringify([b.closest<HTMLElement>('[data-paso]')?.dataset.paso, { ...b.dataset }]);
    const antes = foco && this.seccion.contains(foco) ? clave(foco) : null;
    this.seccion.innerHTML = html;
    if (antes) botones().find((b) => clave(b) === antes)?.focus({ preventScroll: true });
  }
}
