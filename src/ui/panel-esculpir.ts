// Nodo `interfaz-informacion`: el panel de la herramienta de esculpir (`esculpido-piezas`, D-29). Una tarjeta con la masa y el volumen de la pieza
// (con ▲▼ respecto de antes del último cambio), los puntos de control (paso de la grilla o libre, sumar y quitar puntos, mover el elegido
// por ejes) y los huecos de caja o cilindro (con posición y medidas). Todo se maneja con ratón, con dedo y con teclado (botones de
// zona de `--touch-min`). Toda cifra lleva su unidad y dice qué la sube o la baja.
import type { Vec3 } from '../contratos/comunes';
import type { Cifra } from '../contratos/stats';
import type { Hueco } from '../contratos/vehiculo';
import { escapar, formatear, htmlCifra } from './cifras';
import type { PestanaModelar, PestanaModelarF11 } from '../contratos/seleccion';
import { aplicarMas, contarControles, htmlAvanzado, htmlBotonMas, htmlCabezaHoja, instalarHoja, masAbierto } from './barra-contextual';
import './forma.css';
import './esculpir.css';

export type Paso = 'grilla' | 'libre';

export interface EstadoEsculpir {
  nombre: string;
  /** false si la pieza no se puede esculpir (`motivo` dice por qué). */
  esculpible: boolean;
  motivo?: string;
  masaKg: number;
  volumenM3: number;
  /** Valores de antes del último cambio (para ▲▼); null si todavía no hubo cambio. */
  antes: { masaKg: number; volumenM3: number } | null;
  paso: Paso;
  /** Paso de los botones − y + de un punto, en m. */
  pasoM: number;
  puntos: { id: string; posicion: Vec3; sumado: boolean }[];
  puntoElegido: string | null;
  modoSumar: boolean;
  /** BL-MOD: qué hacen las piezas unidas al esculpir: se apoyan (suben o bajan por su eje) o se quedan quietas. */
  vecinas: 'apoyar' | 'quietas';
  /** true si la pieza tiene piezas unidas (si no, el selector de vecinas no hace falta). */
  conVecinas: boolean;
  /** BL-MOD parte 2: con cuántas piezas está soldada (0 si no): el grupo se esculpe en conjunto. */
  soldadaCon: number;
  huecos: Hueco[];
  huecoElegido: string | null;
  esculpida: boolean;
  /** La línea de «choque aproximado», o null si no hace falta. */
  choque: string | null;
  puedeSumarPunto: boolean;
  puedeSumarHueco: boolean;
  /** BL-MOD parte 3: ¿cabe otro corte plano? */
  puedeSumarCorte: boolean;
  /** BL-MOD parte 3: ¿está activo «Cortar con línea» (trazar sobre la pieza en una vista exacta)? */
  modoLinea: boolean;
  /** F9: las pestañas de Modelar que aplican (`pestanasModelar`); sin el dato, Forma · Puntos · Huecos. */
  pestanasModelar?: (PestanaModelar | PestanaModelarF11)[];
}

export type CampoHueco = 'pos0' | 'pos1' | 'pos2' | 'med0' | 'med1' | 'med2' | 'radio' | 'largo' | 'dist' | 'incl' | 'rumbo';

export interface AccionesEsculpir {
  elegirPaso(p: Paso): void;
  alternarSumar(): void;
  elegirVecinas(v: 'apoyar' | 'quietas'): void;
  elegirPunto(id: string): void;
  empujarPunto(eje: 0 | 1 | 2, sentido: 1 | -1): void;
  quitarPunto(): void;
  sumarHueco(tipo: 'caja' | 'cilindro' | 'corte'): void;
  alternarLinea(): void;
  invertirCorte(): void;
  elegirHueco(id: string): void;
  empujarHueco(campo: CampoHueco, sentido: 1 | -1): void;
  ejeHueco(eje: 'x' | 'y' | 'z'): void;
  quitarHueco(): void;
  restablecer(): void;
}

const EJES = ['X', 'Y', 'Z'] as const;
const PASO_HUECO_M = 0.05;
const PASO_RADIO_M = 0.01;

const QUE_MUEVE: Record<string, string> = {
  punto: 'Mover un punto hacia afuera de la pieza sube el volumen y la masa; hacia adentro los baja. Las uniones de su cara se mueven con él.',
  posHueco: 'Mover el hueco no cambia la masa mientras quede dentro de la pieza; si sale por un lado, el volumen restado baja y la masa sube.',
  medHueco: 'Un hueco más grande resta más volumen: la masa baja. Si es tan grande que parte la pieza, se rechaza.',
  distCorte: 'Correr el plano hacia afuera quita menos: la masa sube; hacia adentro quita más y la masa baja.',
  angCorte: 'Inclinar o girar el plano cambia qué parte se quita: la masa sube o baja según cuánto quede del lado cortado.',
};

/** BL-MOD: la dirección de un corte como inclinación (0° = hacia arriba, 90° = de costado) y giro alrededor de Y (0° = hacia +Z), en grados. */
export function angulosCorte(n: Vec3): { inclinacion: number; rumbo: number } {
  const inclinacion = (Math.acos(Math.max(-1, Math.min(1, n[1]))) * 180) / Math.PI;
  const rumbo = Math.hypot(n[0], n[2]) < 1e-9 ? 0 : (Math.atan2(n[0], n[2]) * 180) / Math.PI;
  return { inclinacion: Math.round(inclinacion * 100) / 100, rumbo: Math.round(rumbo * 100) / 100 };
}

/** La dirección de un corte a partir de su inclinación y su giro (grados). */
export function normalCorte(inclinacion: number, rumbo: number): Vec3 {
  const i = (inclinacion * Math.PI) / 180;
  const r = (rumbo * Math.PI) / 180;
  const f = (x: number) => Math.round(x * 1e6) / 1e6;
  return [f(Math.sin(i) * Math.sin(r)), f(Math.cos(i)), f(Math.sin(i) * Math.cos(r))];
}

function paso(clave: string, nombre: string, valor: number | null, unidad: string, mueve: string, extra = ''): string {
  const off = valor === null ? 'disabled' : '';
  return `<div class="bl-esc__paso" data-clave="${clave}" title="${escapar(mueve)}" data-mueve="${escapar(mueve)}">
    <span class="bl-esc__nombre">${nombre}</span>
    <span class="bl-esc__valor"><span class="bl-esc__numero" data-prueba="valor-${clave}">${valor === null ? '—' : formatear(valor, unidad === '°' ? 0 : 3)}</span> <span class="bl-esc__unidad">${unidad}</span></span>
    <button type="button" class="bl-boton bl-esc__boton" data-accion-esc="paso" data-clave="${clave}" data-signo="-1" ${off} data-prueba="menos-${clave}" aria-label="Menos ${nombre}">−</button>
    <button type="button" class="bl-boton bl-esc__boton" data-accion-esc="paso" data-clave="${clave}" data-signo="1" ${off} data-prueba="mas-${clave}" aria-label="Más ${nombre}">+</button>${extra}
  </div>`;
}

function flecha(ahora: number, antes: number | undefined, decimales: number, unidad: string, subeEsMalo: boolean | null): string {
  if (antes === undefined) return '';
  const igual = formatear(ahora, decimales) === formatear(antes, decimales);
  if (igual) return `<span class="bl-esc__delta" aria-label="sin cambio">＝</span>`;
  const sube = ahora > antes;
  const clase = subeEsMalo === null ? '' : sube === subeEsMalo ? 'bl-peor' : 'bl-mejor';
  const d = ahora - antes;
  return `<span class="bl-esc__delta ${clase}" aria-label="${sube ? 'sube' : 'baja'}">${sube ? '▲' : '▼'} ${d > 0 ? '+' : '−'}${formatear(Math.abs(d), decimales)} ${unidad}</span>`;
}

export class PanelEsculpir {
  private readonly caja: HTMLElement;
  private estado: EstadoEsculpir | null = null;
  private firma = '';
  /** F9 (Modelar · Puntos o Huecos, `Herramientas.md`): una pestaña a la vez, en todos los tamaños. */
  private pestana: 'puntos' | 'huecos' = 'puntos';

  constructor(
    private readonly raiz: HTMLElement,
    private readonly acciones: AccionesEsculpir,
  ) {
    this.caja = document.createElement('aside');
    this.caja.className = 'bl-forma bl-esculpir';
    this.caja.dataset.prueba = 'panel-esculpir';
    this.caja.hidden = true;
    this.caja.setAttribute('aria-label', 'Esculpir');
    (raiz.querySelector('.bl-hojas') ?? raiz).appendChild(this.caja);
    instalarHoja(this.caja, () => (this.estado ? 'modelar' : null), () => this.repintar());
    this.caja.addEventListener('click', (e) => this.alClic(e));
  }

  /** La pestaña de Modelar que se ve (Puntos o Huecos); la de Forma la abre el panel de forma (la cambia el cierre al oír `EVENTO_PESTANA_HOJA`). */
  fijarPestana(p: 'puntos' | 'huecos'): void {
    this.pestana = p;
    this.repintar();
  }

  private repintar(): void {
    this.firma = '';
    if (this.estado) this.actualizar(this.estado);
  }

  /** Alto, en px, que el panel tapa desde el borde de abajo de la pantalla (0 si está cerrado). */
  espacioAbajoPx(): number {
    if (this.caja.hidden) return 0;
    return Math.max(0, window.innerHeight - this.caja.getBoundingClientRect().top);
  }

  private alClic(e: Event): void {
    const tab = (e.target as HTMLElement).closest<HTMLElement>('[data-hoja-pestana]');
    if (tab && (tab.dataset.hojaPestana === 'puntos' || tab.dataset.hojaPestana === 'huecos')) return this.fijarPestana(tab.dataset.hojaPestana);
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-accion-esc]');
    if (!t || (t as HTMLButtonElement).disabled) return;
    const a = this.acciones;
    const clave = t.dataset.clave ?? '';
    const signo = Number(t.dataset.signo ?? 1) as 1 | -1;
    switch (t.dataset.accionEsc) {
      case 'paso':
        if (clave.startsWith('punto')) return a.empujarPunto(Number(clave.slice(5)) as 0 | 1 | 2, signo);
        return a.empujarHueco(clave as CampoHueco, signo);
      case 'paso-grilla':
        return a.elegirPaso('grilla');
      case 'paso-libre':
        return a.elegirPaso('libre');
      case 'sumar-punto':
        return a.alternarSumar();
      case 'vecinas-apoyar':
        return a.elegirVecinas('apoyar');
      case 'vecinas-quietas':
        return a.elegirVecinas('quietas');
      case 'quitar-punto':
        return a.quitarPunto();
      case 'elegir-punto':
        return a.elegirPunto(t.dataset.id!);
      case 'hueco-caja':
        return a.sumarHueco('caja');
      case 'hueco-cilindro':
        return a.sumarHueco('cilindro');
      case 'hueco-corte':
        return a.sumarHueco('corte');
      case 'cortar-linea':
        return a.alternarLinea();
      case 'invertir-corte':
        return a.invertirCorte();
      case 'elegir-hueco':
        return a.elegirHueco(t.dataset.id!);
      case 'eje-hueco':
        return a.ejeHueco(t.dataset.eje as 'x' | 'y' | 'z');
      case 'quitar-hueco':
        return a.quitarHueco();
      case 'restablecer':
        return a.restablecer();
      default:
    }
  }

  actualizar(e: EstadoEsculpir | null): void {
    this.estado = e;
    this.caja.hidden = e === null;
    // La clase `bl-con-forma` de la raíz la quita `PanelForma` cuando no hay ningún panel abierto; aquí solo se pone.
    if (e) this.raiz.classList.add('bl-con-forma');
    if (!e) {
      this.firma = '';
      return;
    }
    const abierto = masAbierto('modelar');
    const firma = JSON.stringify(e) + this.pestana + abierto;
    if (firma === this.firma) return;
    this.firma = firma;
    const enfocado = (document.activeElement as HTMLElement | null)?.dataset?.prueba;
    this.caja.innerHTML = htmlEsculpir(e, this.pestana, abierto);
    aplicarMas(this.caja, 'modelar');
    if (enfocado && this.caja.contains(document.activeElement) === false) this.caja.querySelector<HTMLElement>(`[data-prueba="${enfocado}"]`)?.focus({ preventScroll: true });
  }
}

/**
 * La hoja de Modelar · Puntos o Huecos (F9, `Herramientas.md`), como HTML. Pura: las pruebas la cuentan con `contarControles` igual que se dibuja.
 * Puntos a la vista: Grilla · Libre · ＋ Sumar punto · Quitar punto · Más; plegado: vecinas, elegir punto por nombre y X Y Z a mano (el punto se elige
 * tocándolo en la pieza y se mueve con el gizmo). Huecos a la vista: ＋ Hueco de caja · ＋ Hueco de cilindro · ✂ Cortar con línea · Más; plegado: ＋ Corte plano,
 * elegir y editar un hueco a mano (invertir, eje, medidas). «Forma de fábrica» va plegada en las dos.
 */
export function htmlEsculpir(e: EstadoEsculpir, pestana: 'puntos' | 'huecos', abierto = masAbierto('modelar')): string {
  const pestanas: (PestanaModelar | PestanaModelarF11)[] = e.pestanasModelar && e.pestanasModelar.length > 0 ? e.pestanasModelar : ['forma', 'puntos', 'huecos'];
  // F11 (BL-T11-HOJAS, `Herramientas.md` v3): con las pestañas de BL-P9, los puntos de fábrica viven en «Malla» (modo Vértice).
  const titulo = htmlCabezaHoja({ herramienta: 'modelar', detalle: e.nombre, pestanas, activa: pestanas.includes('malla') ? 'malla' : pestana });
  if (!e.esculpible) return `${titulo}<p class="bl-forma__motivo" data-prueba="esculpir-motivo">${escapar(e.motivo ?? 'Esta pieza no se puede esculpir.')}</p>`;
  const masa: Cifra = { nombre: 'Masa de la pieza', valor: e.masaKg, unidad: 'kg', estimada: true, queLaMueve: 'Sube si un punto sale de la pieza; baja con un hueco o con un punto hacia adentro. Masa = volumen × densidad.', decimales: 1 };
  const vol: Cifra = { nombre: 'Volumen de la pieza', valor: e.volumenM3, unidad: 'm³', estimada: true, queLaMueve: 'Sube al sacar puntos hacia afuera; baja al meterlos o al abrir huecos.', decimales: 3 };
  const cifras = `<div class="bl-forma__cifras bl-esc__cifras">
    <div class="bl-esc__cifra" data-prueba="esc-masa">${htmlCifra(masa, { clase: 'bl-forma__cifra', conDetalle: false })}${flecha(e.masaKg, e.antes?.masaKg, 1, 'kg', true).replace('class="bl-esc__delta', 'data-prueba="delta-masa" class="bl-esc__delta')}</div>
    <div class="bl-esc__cifra" data-prueba="esc-volumen">${htmlCifra(vol, { clase: 'bl-forma__cifra', conDetalle: false })}${flecha(e.volumenM3, e.antes?.volumenM3, 3, 'm³', null).replace('class="bl-esc__delta', 'data-prueba="delta-volumen" class="bl-esc__delta')}</div>
  </div>`;

  const sel = e.puntos.find((p) => p.id === e.puntoElegido);
  const pasoTxt = e.paso === 'grilla' ? 'grilla 0,125 m' : 'libre 0,01 m';
  const botonesPaso = `<div class="bl-esc__fila" role="group" aria-label="Paso de los puntos">
    <button type="button" class="bl-boton bl-esc__chico ${e.paso === 'grilla' ? 'bl-herramienta--activa' : ''}" data-accion-esc="paso-grilla" data-prueba="paso-grilla" aria-pressed="${e.paso === 'grilla'}" title="Los puntos saltan de 0,125 m en 0,125 m (un cuarto de la celda)">Grilla 0,125 m</button>
    <button type="button" class="bl-boton bl-esc__chico ${e.paso === 'libre' ? 'bl-herramienta--activa' : ''}" data-accion-esc="paso-libre" data-prueba="paso-libre" aria-pressed="${e.paso === 'libre'}" title="Los puntos se mueven de 0,01 m en 0,01 m">Libre 0,01 m</button>
  </div>`;
  const vecinas = e.conVecinas
    ? `<div class="bl-esc__fila" role="radiogroup" aria-label="Piezas unidas al esculpir">
      <button type="button" role="radio" class="bl-boton bl-esc__chico ${e.vecinas === 'apoyar' ? 'bl-herramienta--activa' : ''}" aria-checked="${e.vecinas === 'apoyar'}" data-accion-esc="vecinas-apoyar" data-prueba="vecinas-apoyar" title="Las piezas unidas se quedan en su lugar y solo suben o bajan por su unión para seguir apoyadas">Vecinas se apoyan</button>
      <button type="button" role="radio" class="bl-boton bl-esc__chico ${e.vecinas === 'quietas' ? 'bl-herramienta--activa' : ''}" aria-checked="${e.vecinas === 'quietas'}" data-accion-esc="vecinas-quietas" data-prueba="vecinas-quietas" title="Nadie se mueve: la pieza puede meterse en las unidas fijas (son un solo cuerpo y no chocan entre sí)">Vecinas quietas</button>
    </div>`
    : '';
  const fabrica = `<button type="button" class="bl-boton bl-forma__fabrica" data-accion-esc="restablecer" data-prueba="restablecer-esculpido" ${e.esculpida ? '' : 'disabled'} title="Vuelve a la caja de fábrica: sin puntos movidos ni huecos">Forma de fábrica</button>`;
  const avanzadoPuntos =
    vecinas +
    `<div class="bl-esc__chips" role="group" aria-label="Elegir punto">${e.puntos
      .map((p) => `<button type="button" class="bl-boton bl-esc__chip ${p.id === e.puntoElegido ? 'bl-herramienta--activa' : ''}" data-accion-esc="elegir-punto" data-id="${p.id}" data-prueba="punto-${p.id}" aria-pressed="${p.id === e.puntoElegido}">${p.id}</button>`)
      .join('')}</div>
    <div class="bl-esc__ejes" data-prueba="punto-elegido">${[0, 1, 2].map((i) => paso(`punto${i}`, `${EJES[i]} · ${sel ? sel.id : 'sin punto'}`, sel ? sel.posicion[i]! : null, 'm', QUE_MUEVE.punto!)).join('')}</div>` +
    fabrica;
  const puntos = `<section class="bl-forma__seccion" data-seccion="puntos" data-activa="${pestana === 'puntos'}"${pestana === 'puntos' ? '' : ' hidden'}>
    <div class="bl-forma__linea"><span class="bl-forma__nombre">Puntos de control</span><span class="bl-forma__valor" data-prueba="num-puntos">${e.puntos.length}</span></div>
    <p class="bl-esc__ayuda" data-prueba="punto-leido">${sel ? `Punto ${escapar(sel.id)} · X ${formatear(sel.posicion[0]!, 2)} · Y ${formatear(sel.posicion[1]!, 2)} · Z ${formatear(sel.posicion[2]!, 2)} m. Muévelo con el gizmo (${pasoTxt}).` : `Toca un punto de la pieza para moverlo con el gizmo (${pasoTxt}). Con «Sumar punto», toca la pieza donde lo quieras.`}</p>
    ${botonesPaso}
    ${e.soldadaCon ? `<p class="bl-esc__conjunto" data-prueba="esc-conjunto" title="Un punto que comparten (una esquina de la cara pegada) se mueve en todas a la vez, sin abrir grietas.">Soldada con ${e.soldadaCon} pieza(s): se esculpen en conjunto.</p>` : ''}
    <div class="bl-esc__fila">
      <button type="button" class="bl-boton bl-esc__chico ${e.modoSumar ? 'bl-herramienta--activa' : ''}" data-accion-esc="sumar-punto" data-prueba="sumar-punto" aria-pressed="${e.modoSumar}" ${e.puedeSumarPunto ? '' : 'disabled'} title="Toca la pieza donde quieras un punto nuevo: sobre una arista o libre dentro de una cara">＋ Sumar punto</button>
      <button type="button" class="bl-boton bl-esc__chico" data-accion-esc="quitar-punto" data-prueba="quitar-punto" ${sel?.sumado ? '' : 'disabled'} title="Quita el punto sumado que está elegido (las ocho esquinas no se quitan)">Quitar punto</button>
    </div>
    ${htmlBotonMas(contarControles(avanzadoPuntos), abierto)}
    ${htmlAvanzado(avanzadoPuntos)}
  </section>`;

  const h = e.huecos.find((x) => x.id === e.huecoElegido);
  let editor = '';
  if (h?.tipo === 'corte') {
    const { inclinacion, rumbo } = angulosCorte(h.normal);
    const dist = h.posicion[0] * h.normal[0] + h.posicion[1] * h.normal[1] + h.posicion[2] * h.normal[2];
    editor = `<div class="bl-esc__editor" data-prueba="hueco-elegido">
      <div class="bl-forma__linea"><span class="bl-forma__nombre">Corte plano · ${h.id}</span></div>
      <div class="bl-esc__ejes">${paso('dist', 'Distancia al centro', dist, 'm', QUE_MUEVE.distCorte!)}${paso('incl', 'Inclinación', inclinacion, '°', QUE_MUEVE.angCorte!)}${paso('rumbo', 'Giro', rumbo, '°', QUE_MUEVE.angCorte!)}</div>
      <div class="bl-esc__fila">
        <button type="button" class="bl-boton bl-esc__chico" data-accion-esc="invertir-corte" data-prueba="invertir-corte" title="Quita el otro lado del plano">Invertir lado</button>
        <button type="button" class="bl-boton bl-esc__chico" data-accion-esc="quitar-hueco" data-prueba="quitar-hueco">Quitar corte</button>
      </div>
    </div>`;
  } else if (h) {
    const filas =
      h.tipo === 'caja'
        ? [0, 1, 2].map((i) => paso(`med${i}`, `${['Ancho', 'Alto', 'Largo'][i]} (${EJES[i]})`, h.medidas[i]!, 'm', QUE_MUEVE.medHueco!)).join('')
        : paso('radio', 'Radio', h.radio, 'm', QUE_MUEVE.medHueco!) + paso('largo', 'Largo', h.largo, 'm', QUE_MUEVE.medHueco!);
    const ejes =
      h.tipo === 'cilindro'
        ? `<div class="bl-esc__fila" role="radiogroup" aria-label="Eje del hueco">${(['x', 'y', 'z'] as const).map((x) => `<button type="button" class="bl-boton bl-esc__chico ${h.eje === x ? 'bl-herramienta--activa' : ''}" role="radio" aria-checked="${h.eje === x}" data-accion-esc="eje-hueco" data-eje="${x}" data-prueba="hueco-eje-${x}" title="Eje a lo largo del que va el cilindro">Eje ${x.toUpperCase()}</button>`).join('')}</div>`
        : '';
    editor = `<div class="bl-esc__editor" data-prueba="hueco-elegido">
      <div class="bl-forma__linea"><span class="bl-forma__nombre">${h.tipo === 'caja' ? 'Hueco de caja' : 'Hueco de cilindro'} · ${h.id}</span></div>
      ${ejes}
      <div class="bl-esc__ejes">${[0, 1, 2].map((i) => paso(`pos${i}`, `Posición ${EJES[i]}`, h.posicion[i]!, 'm', QUE_MUEVE.posHueco!)).join('')}</div>
      <div class="bl-esc__ejes">${filas}</div>
      <button type="button" class="bl-boton bl-esc__chico" data-accion-esc="quitar-hueco" data-prueba="quitar-hueco">Quitar hueco</button>
    </div>`;
  }
  const avanzadoHuecos =
    `<div class="bl-esc__fila">
      <button type="button" class="bl-boton bl-esc__chico" data-accion-esc="hueco-corte" data-prueba="hueco-corte" ${e.puedeSumarCorte ? '' : 'disabled'} title="Corta la pieza con un plano (después lo inclinas, lo giras y lo corres)">＋ Corte plano</button>
    </div>
    ${e.huecos.length ? `<div class="bl-esc__chips" role="group" aria-label="Elegir hueco">${e.huecos.map((x) => `<button type="button" class="bl-boton bl-esc__chip ${x.id === e.huecoElegido ? 'bl-herramienta--activa' : ''}" data-accion-esc="elegir-hueco" data-id="${x.id}" data-prueba="hueco-${x.id}" aria-pressed="${x.id === e.huecoElegido}">${x.id} · ${x.tipo === 'caja' ? 'caja' : x.tipo === 'cilindro' ? 'cilindro' : 'corte'}</button>`).join('')}</div>` : ''}
    ${editor}` + fabrica;
  const huecos = `<section class="bl-forma__seccion" data-seccion="huecos" data-activa="${pestana === 'huecos'}"${pestana === 'huecos' ? '' : ' hidden'}>
    <div class="bl-forma__linea"><span class="bl-forma__nombre">Huecos</span><span class="bl-forma__valor" data-prueba="num-huecos">${e.huecos.length}</span></div>
    <p class="bl-esc__ayuda">Resta una caja o un cilindro de la pieza para hacer espacio (por ejemplo, para pasar un eje), o córtala con una línea. La masa baja.</p>
    <div class="bl-esc__fila">
      <button type="button" class="bl-boton bl-esc__chico" data-accion-esc="hueco-caja" data-prueba="hueco-caja" ${e.puedeSumarHueco ? '' : 'disabled'} title="Resta una caja que atraviesa la pieza">＋ Hueco de caja</button>
      <button type="button" class="bl-boton bl-esc__chico" data-accion-esc="hueco-cilindro" data-prueba="hueco-cilindro" ${e.puedeSumarHueco ? '' : 'disabled'} title="Resta un cilindro que atraviesa la pieza">＋ Hueco de cilindro</button>
      <button type="button" class="bl-boton bl-esc__chico ${e.modoLinea ? 'bl-herramienta--activa' : ''}" data-accion-esc="cortar-linea" data-prueba="cortar-linea" aria-pressed="${e.modoLinea}" ${e.puedeSumarCorte ? '' : 'disabled'} title="En una vista exacta (teclas 1 a 6 o el botón de vistas), traza una línea sobre la pieza: corta de lado a lado y quita el lado más chico">✂ Cortar con línea</button>
    </div>
    ${e.modoLinea ? `<p class="bl-esc__conjunto" data-prueba="ayuda-linea">Traza la línea sobre la pieza (mejor en una vista exacta: Frente, Arriba…). Se quita el lado más chico; «Invertir lado» quita el otro.</p>` : ''}
    ${htmlBotonMas(contarControles(avanzadoHuecos), abierto)}
    ${htmlAvanzado(avanzadoHuecos)}
  </section>`;

  const choque = e.choque ? `<p class="bl-esc__choque" data-prueba="aviso-choque">${escapar(e.choque)}</p>` : '';
  return `${titulo}${cifras}${puntos}${huecos}${choque}`;
}

export { PASO_HUECO_M, PASO_RADIO_M };
