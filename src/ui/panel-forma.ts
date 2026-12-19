// Nodo `interfaz-informacion`: panel de forma y herramientas del taller. Una sola tarjeta que cambia con la herramienta:
// - forma (F9: Modelar · Forma, `Herramientas.md`): medidas X, Y, Z en m y ahusado en %, campos que se tocan para escribir, con vista previa al escribir;
//   material ▾ si la pieza tiene para elegir; lo avanzado (densidad a mano, forma de fábrica) tras «Más (N) ▾». Girar lo hace el gizmo;
// - colocar (herramienta «pieza»): colocar libre y girar en pasos de 15° la candidata;
// - soldar (F9: Conectar · Soldar): elegir piezas y fundirlas (o separarlas).
// Todo se maneja con ratón, teclado y toque (zonas de `--touch-min` o más). Toda cifra lleva unidad y dice qué la sube o la baja.
import type { ClaveParametro, CambioForma, RangosForma } from '../catalogo/parametricas/forma';
import { TEXTOS_PARAMETROS } from '../catalogo/parametricas/forma';
import type { Vec3 } from '../contratos/comunes';
import type { Cifra } from '../contratos/stats';
import type { ParametrosForma } from '../contratos/vehiculo';
import type { EjeGiro } from '../editor/giro';
import { escapar, formatear, htmlCifra } from './cifras';
import './forma.css';
import { PASOS_LIBRE_M } from '../editor/libre';
import type { PestanaConectar, PestanaModelar, PestanaModelarF11 } from '../contratos/seleccion';
import { htmlBotonMaterial, htmlCifrasContacto, htmlConLoQueToca, htmlHojaMaterial, materialVecino, type MaterialForma } from './material-forma';
import { aplicarMas, contarControles, htmlAvanzado, htmlBotonMas, htmlCabezaHoja, instalarHoja, masAbierto, type HerramientaHoja } from './barra-contextual';

export interface EstadoPanel {
  herramienta: 'pieza' | 'forma' | 'soldar' | null;
  libre: boolean;
  /** BL-MOD parte 4: paso del imán al colocar libre, en m (0 = exacto). */
  pasoLibreM: number;
  eje: EjeGiro;
  /** Giro actual (de la candidata o de la pieza elegida): X, Y, Z en grados. null si no hay nada que girar. */
  giro: Vec3 | null;
  forma: null | {
    nombre: string;
    /** false si la pieza no tiene forma ajustable (`motivo` dice por qué). */
    ajustable: boolean;
    motivo?: string;
    parametros: ParametrosForma;
    rangos: RangosForma;
    medidas: Vec3;
    masaKg: number;
    volumenM3: number;
    /** F9: el material que se elige en Modelar · Forma (antes en Ajustar). Sin el dato, no sale (`tieneMaterial` del contrato). */
    material?: MaterialForma | null;
  };
  /** F9: las pestañas de Modelar que aplican a la pieza (`pestanasModelar`); sin el dato, solo Forma. F11: las de BL-P9 (`pestanasModelarF11`). */
  pestanasModelar?: (PestanaModelar | PestanaModelarF11)[];
  /** F9: las pestañas de Conectar que aplican a lo elegido (`pestanasConectar`), para la hoja de Soldar; sin el dato, Unir y Soldar. */
  pestanasConectar?: PestanaConectar[];
  soldar: null | { elegidas: number; piezas: number; puede: boolean; motivo?: string; yaSoldada: boolean; masaKg: number };
  /**
   * F10 (D-90, `EncajeSuperficie.md` ES1/ES2): cómo se apoya la pieza que se coloca, para el selector «Superficie | Grilla». null o sin el dato: no sale
   * (colocar libre lleva su propio botón).
   */
  encaje?: 'superficie' | 'grilla' | null;
  /**
   * BL-T10-CIERRE (BL-F10-VIVO 4, `Simetria.md` SM2/SM3): el espejo en X = 0 está encendido. Con el dato, la hoja de colocar lleva el botón «⇋ Espejo»
   * (así se enciende antes de la primera pieza, también con el dedo). Sin el dato, no sale.
   */
  espejo?: boolean;
  /** BL-T10-CIERRE (BL-F10-VIVO 7, `Seleccion.md` S16): lo que se coloca viene de Pegar (su nombre): la hoja dice «Pegar · Aleta · Toca dónde va». */
  pegando?: string | null;
}

export interface AccionesPanel {
  elegirEje(e: EjeGiro): void;
  girar(sentido: 1 | -1): void;
  fijarLibre(si: boolean): void;
  /** F10: «Superficie | Grilla» en la hoja de colocar (lo engancha el cierre de la tanda 5). */
  ponerEncaje?(modo: 'superficie' | 'grilla'): void;
  /** BL-T10-CIERRE: «⇋ Espejo» de la hoja de colocar (lo mismo que M o «Espejo» de la barra). */
  alternarEspejo?(): void;
  elegirPasoLibre(m: number): void;
  previsualizarForma(c: CambioForma): void;
  aplicarForma(c: CambioForma): void;
  /** BL-T9-CIERRE: un aviso de la hoja (un valor escrito que se recortó al rango). */
  avisar?(texto: string): void;
  cancelarPrevia(): void;
  soldar(): void;
  separar(): void;
  restablecerForma(): void;
  /** F9: elegir el material de la pieza desde Modelar · Forma (lo engancha el cierre). */
  elegirMaterial?(id: string): void;
}

/** Los campos de Modelar · Forma: medidas X, Y, Z (m) y ahusado (%) a la vista; la densidad (kg/m³) plegada en «Más». */
export type CampoForma = 'medidaX' | 'medidaY' | 'medidaZ' | 'ahusado' | 'densidadKgM3';
const EJE_DE: Record<'medidaX' | 'medidaY' | 'medidaZ', 0 | 1 | 2> = { medidaX: 0, medidaY: 1, medidaZ: 2 };
const CLAVE_DE: Record<CampoForma, ClaveParametro> = { medidaX: 'escalaX', medidaY: 'escalaY', medidaZ: 'escalaZ', ahusado: 'ahusado', densidadKgM3: 'densidadKgM3' };

function num(v: number, d = 2): string {
  return formatear(v, d);
}

/** Redondea para un campo (`input type=number` usa punto decimal). */
function valorCampo(v: number, d: number): string {
  return String(Math.round(v * 10 ** d) / 10 ** d);
}

/**
 * El cambio de forma que pide un campo: una medida en m pasa a escala (medida ÷ medida de la escala 1), el ahusado de % a fracción. Recorta al rango de la
 * pieza (el editor vuelve a recortar y avisa). null si el texto no es un número o la pieza no tiene forma.
 */
export function cambioDeCampo(f: NonNullable<EstadoPanel['forma']>, campo: CampoForma, texto: string): CambioForma | null {
  const v = Number(String(texto).replace(',', '.'));
  if (!Number.isFinite(v) || texto.trim() === '') return null;
  const recortar = (x: number, [a, b]: [number, number]) => Math.min(b, Math.max(a, x));
  if (campo === 'ahusado') return { ahusado: recortar(v / 100, f.rangos.ahusado) };
  if (campo === 'densidadKgM3') return { densidadKgM3: recortar(v, f.rangos.densidadKgM3) };
  const i = EJE_DE[campo];
  const escala = f.parametros.escala[i]!;
  const base = escala > 0 ? f.medidas[i]! / escala : 0;
  if (!(base > 0)) return null;
  const nueva: Vec3 = [...f.parametros.escala];
  nueva[i] = Math.round(recortar(v / base, f.rangos.escala) * 1000) / 1000;
  return { escala: nueva };
}

/**
 * BL-T9-CIERRE: si lo escrito en un campo sale del rango y `cambioDeCampo` lo recorta, el aviso que lo dice («… recortado a …»); null si cabe.
 * Regla de los paneles: un valor fuera de rango se recorta y se avisa, nunca en silencio.
 */
export function recorteDeCampo(f: NonNullable<EstadoPanel['forma']>, campo: CampoForma, texto: string): string | null {
  const v = Number(String(texto).replace(',', '.'));
  const c = cambioDeCampo(f, campo, texto);
  if (!c || !Number.isFinite(v)) return null;
  const coma = (x: number, d = 2) => String(Math.round(x * 10 ** d) / 10 ** d).replace('.', ',');
  if (campo === 'ahusado') return Math.abs(c.ahusado! * 100 - v) > 1e-6 ? `Ahusado recortado a ${coma(c.ahusado! * 100, 0)} % (va de ${coma(f.rangos.ahusado[0] * 100, 0)} a ${coma(f.rangos.ahusado[1] * 100, 0)} %).` : null;
  if (campo === 'densidadKgM3') return Math.abs(c.densidadKgM3! - v) > 1e-6 ? `Densidad recortada a ${coma(c.densidadKgM3!, 0)} kg/m³ (va de ${coma(f.rangos.densidadKgM3[0], 0)} a ${coma(f.rangos.densidadKgM3[1], 0)} kg/m³).` : null;
  const i = EJE_DE[campo];
  const base = f.medidas[i]! / f.parametros.escala[i]!;
  const medida = c.escala![i]! * base;
  return Math.abs(medida - v) > 0.0005 ? `Medida ${'XYZ'[i]} recortada a ${coma(medida, 3)} m (va de ${coma(base * f.rangos.escala[0], 3)} a ${coma(base * f.rangos.escala[1], 3)} m).` : null;
}

function campo(nombre: string, campoId: CampoForma, valor: string, unidad: string, que: string, min: number, max: number, paso: number): string {
  return `<label class="bl-campo-fila" data-prueba="forma-${campoId}" title="${escapar(que)}"><span class="bl-campo-fila__nombre">${nombre} <span class="bl-campo-fila__unidad">${unidad}</span></span><input type="number" inputmode="decimal" class="bl-campo" data-campo-forma="${campoId}" min="${min}" max="${max}" step="${paso}" value="${valor}" aria-label="${escapar(nombre)} en ${unidad}" /></label>`;
}

/** La hoja de Modelar · Forma (o Conectar · Soldar, o colocar), como HTML. Pura: lo cuentan las pruebas (`contarControles`) igual que se dibuja. */
export function htmlForma(e: EstadoPanel, abierto = masAbierto(herramientaDe(e) ?? 'modelar'), materialElegido: string | null = null): string {
  const h = e.herramienta;
  if (h === null) return '';
  if (h === 'pieza') return htmlColocar(e);
  if (h === 'soldar') return htmlSoldar(e);
  const f = e.forma;
  const pestanas: (PestanaModelar | PestanaModelarF11)[] = e.pestanasModelar && e.pestanasModelar.length > 0 ? e.pestanasModelar : ['forma'];
  const cabeza = htmlCabezaHoja({ herramienta: 'modelar', detalle: f?.nombre ?? '', pestanas, activa: 'forma' });
  if (!f) return `${cabeza}<p class="bl-forma__ayuda" data-campo="ayuda">Elige una pieza para darle forma.</p>`;
  // F12 (BL-T12-ARREGLOS 1, `Materiales.md`): con `?f12` el material se elige en la hoja «Material · Bloque» (M2), que ocupa el sitio de Forma.
  const conContacto = !!f.material?.contacto && f.material.opciones.length > 1;
  if (conContacto && materialElegido !== null) return htmlHojaMaterial(f.material!, f.nombre, materialElegido, f.masaKg, f.volumenM3);
  const masa: Cifra = { nombre: 'Masa de la pieza', valor: f.masaKg, unidad: 'kg', estimada: true, queLaMueve: 'Sube con la escala y la densidad; baja al ahusar.', decimales: 1 };
  const vol: Cifra = { nombre: 'Volumen de la pieza', valor: f.volumenM3, unidad: 'm³', estimada: true, queLaMueve: 'Sube con la escala; baja al ahusar. Masa = volumen × densidad.', decimales: 3 };
  const material = conContacto
    ? htmlBotonMaterial(f.material!) + htmlCifrasContacto(f.material!)
    : f.material && f.material.opciones.length > 1
    ? `<label class="bl-campo-fila" data-prueba="forma-material" title="El material cambia la densidad: la masa sube o baja sin cambiar el tamaño."><span class="bl-campo-fila__nombre">Material</span><select class="bl-selector" data-campo-forma="material" aria-label="Material">${f.material.opciones.map((o) => `<option value="${escapar(o.id)}"${o.id === f.material!.actual ? ' selected' : ''}>${escapar(o.nombre)}</option>`).join('')}</select></label>`
    : '';
  if (!f.ajustable) {
    return `${cabeza}<div class="bl-forma__resumen" data-campo="resumen"><p class="bl-forma__motivo" data-prueba="forma-motivo">${escapar(f.motivo ?? 'Esta pieza no tiene forma ajustable.')}</p></div>${material}`;
  }
  const [eMin, eMax] = f.rangos.escala;
  const base = (i: 0 | 1 | 2) => (f.parametros.escala[i]! > 0 ? f.medidas[i]! / f.parametros.escala[i]! : 0);
  const medidas = (['medidaX', 'medidaY', 'medidaZ'] as const)
    .map((c, i) => {
      const eje = 'XYZ'[i]!;
      const t = TEXTOS_PARAMETROS[CLAVE_DE[c]];
      const b = base(i as 0 | 1 | 2);
      return `<label data-eje="${eje.toLowerCase()}" data-prueba="forma-${c}" title="${escapar(t.queLaMueve)}">${eje} (m)<input type="number" inputmode="decimal" class="bl-campo" data-campo-forma="${c}" min="${valorCampo(b * eMin, 3)}" max="${valorCampo(b * eMax, 3)}" step="0.05" value="${valorCampo(f.medidas[i]!, 3)}" aria-label="${escapar(t.nombre)}: medida en ${eje}, en m" /></label>`;
    })
    .join('');
  const [aMin, aMax] = f.rangos.ahusado;
  const [dMin, dMax] = f.rangos.densidadKgM3;
  const avanzado =
    campo('Densidad a mano', 'densidadKgM3', valorCampo(f.parametros.densidadKgM3, 0), 'kg/m³', TEXTOS_PARAMETROS.densidadKgM3.queLaMueve, dMin, dMax, 50) +
    `<button type="button" class="bl-boton bl-forma__fabrica" data-prueba="forma-restablecer">Restablecer forma</button>` +
    `<small class="bl-forma__mueve-activo">Las medidas cambian en pasos de 0,5 m con los cubos del gizmo; aquí se escriben a mano.</small>` +
    (conContacto ? htmlConLoQueToca(f.material!) : '');
  return `${cabeza}
    <div class="bl-forma__resumen" data-campo="resumen"><div class="bl-forma__cifras">${htmlCifra(masa, { clase: 'bl-forma__cifra', conDetalle: false })}${htmlCifra(vol, { clase: 'bl-forma__cifra', conDetalle: false })}</div></div>
    <div class="bl-forma__linea"><span class="bl-forma__nombre">Medidas</span></div>
    <div class="bl-campos-xyz" data-campo="filas">${medidas}</div>
    ${campo('Ahusado', 'ahusado', valorCampo(f.parametros.ahusado * 100, 0), '%', TEXTOS_PARAMETROS.ahusado.queLaMueve, Math.round(aMin * 100), Math.round(aMax * 100), 5)}
    ${material}
    <small class="bl-forma__mueve-activo" data-campo="mueve-activo" data-prueba="forma-mueve">${escapar(TEXTOS_PARAMETROS.escalaX.queLaMueve)}</small>
    ${htmlBotonMas(contarControles(avanzado), abierto)}
    ${htmlAvanzado(avanzado)}`;
}

function htmlColocar(e: EstadoPanel): string {
  const pasos = PASOS_LIBRE_M.map((m) => {
    const si = m === e.pasoLibreM;
    return `<button type="button" class="bl-boton bl-forma__paso-libre${si ? ' bl-herramienta--activa' : ''}" role="radio" aria-checked="${si}" data-paso-libre="${m}" data-prueba="paso-libre-${m}" title="${m ? `La pieza salta de ${formatear(m, 2)} m en ${formatear(m, 2)} m sobre la cara, desde el centro de la pieza apuntada` : 'Donde apuntas, al milímetro'}">${m ? `${formatear(m, 2)} m` : 'exacto'}</button>`;
  }).join('');
  const eje = (x: EjeGiro, t: string) => `<button type="button" class="bl-boton bl-forma__eje${e.eje === x ? ' bl-herramienta--activa' : ''}" data-eje="${x}" data-prueba="eje-${x}" role="radio" aria-checked="${e.eje === x}" title="${t}">${x.toUpperCase()}</button>`;
  const giro = e.giro
    ? `<section class="bl-forma__seccion" data-seccion="giro">
        <div class="bl-forma__linea"><span class="bl-forma__nombre">Girar en pasos de 15°</span><span class="bl-forma__valor" data-prueba="giro" data-campo="giro">X ${e.giro[0]}° · Y ${e.giro[1]}° · Z ${e.giro[2]}°</span></div>
        <div class="bl-forma__giro">
          <div class="bl-forma__ejes" role="radiogroup" aria-label="Eje de giro">${eje('x', 'Eje X: de izquierda a derecha del vehículo')}${eje('y', 'Eje Y: vertical')}${eje('z', 'Eje Z: hacia adelante')}</div>
          <button type="button" class="bl-boton" data-prueba="girar-menos" aria-label="Girar −15°" title="Girar −15°">↺ −15°</button>
          <button type="button" class="bl-boton" data-prueba="girar-mas" aria-label="Girar +15°" title="Girar +15° (R)">↻ +15°</button>
        </div>
        <small class="bl-forma__mueve" data-campo="giro-ayuda">Teclado: X, Y o Z giran +15° sobre ese eje; R gira sobre el eje elegido.</small>
      </section>`
    : '';
  const enc = e.encaje ?? null;
  const opcionEncaje = (m: 'superficie' | 'grilla', t: string, titulo: string) =>
    `<button type="button" class="bl-boton bl-colocar__encaje${enc === m ? ' bl-herramienta--activa' : ''}" role="radio" aria-checked="${enc === m}" data-encaje="${m}" data-prueba="encaje-${m}" title="${titulo}">${t}</button>`;
  const selector = enc
    ? `<div class="bl-colocar__selector" role="radiogroup" aria-label="Cómo se apoya la pieza" data-campo="encaje">${opcionEncaje('superficie', 'Superficie', 'La pieza sigue la cara real que apuntas, también inclinada o esculpida')}${opcionEncaje('grilla', 'Grilla', 'La grilla de 0,5 m y los puntos fijos, como antes (también manteniendo Alt)')}</div>`
    : '';
  const espejo =
    e.espejo === undefined
      ? ''
      : `<button type="button" class="bl-boton bl-colocar__espejo${e.espejo ? ' bl-herramienta--activa' : ''}" aria-pressed="${e.espejo}" data-prueba="colocar-espejo" title="Espejo en X = 0 (M): lo que pongas de un lado se repite del otro"><span aria-hidden="true">⇋</span> Espejo${e.espejo ? ' ✓' : ''}</button>`;
  const gemela = e.espejo ? ' Con el espejo, también su gemela del otro lado.' : '';
  const ayudaBase = e.libre
    ? 'Libre: la pieza se apoya donde apuntas, sin grilla. Rojo si choca o no toca un punto de unión.'
    : enc === 'superficie'
      ? 'Sigue la cara que apuntas: se une en su punto fijo o en un punto libre de la cara. Alt: grilla mientras lo mantienes.'
      : enc === 'grilla'
        ? 'Encaje apagado · se apoya en la grilla de 0,5 m y en los puntos fijos.'
        : 'En grilla: la pieza se engancha a un punto de unión.';
  const ayuda = e.pegando ? `Toca dónde va: sigue la cara que apuntas. Esc cancela.${gemela}` : `${ayudaBase}${gemela}`;
  const titulo = e.pegando ? `Pegar · ${escapar(e.pegando)}` : 'Colocar pieza';
  return `<div class="bl-colocar"${enc ? ` data-encaje="${enc}"` : ''}${e.pegando ? ' data-origen="pegar"' : ''}><div class="bl-colocar__cabeza"><h3 class="bl-forma__titulo" data-campo="titulo">${titulo}</h3>${espejo}</div>
    ${selector}
    <p class="bl-forma__ayuda" data-campo="ayuda">${ayuda}</p>
    <section class="bl-forma__seccion" data-seccion="libre">
      <button type="button" class="bl-boton bl-forma__libre${e.libre ? ' bl-herramienta--activa' : ''}" data-prueba="libre" aria-pressed="${e.libre}" title="Colocar fuera de la grilla de 0,5 m, pegado a la cara que apuntas"><span aria-hidden="true">⌖</span> <span class="bl-forma__libre-texto">Colocar libre</span> <span class="bl-forma__estado" data-campo="libre-estado">${e.libre ? (e.pasoLibreM ? `libre · ${formatear(e.pasoLibreM, 2)} m` : 'libre') : 'grilla'}</span></button>
      <div class="bl-forma__pasos" data-campo="pasos-libre" role="radiogroup" aria-label="Paso del imán al colocar libre"${e.libre ? '' : ' hidden'}>${pasos}</div>
    </section>
    ${giro}</div>`;
}

function htmlSoldar(e: EstadoPanel): string {
  const pestanas = e.pestanasConectar && e.pestanasConectar.length > 0 ? e.pestanasConectar : (['unir', 'soldar'] as PestanaConectar[]);
  const cabeza = htmlCabezaHoja({ herramienta: 'conectar', pestanas, activa: 'soldar' });
  const s = e.soldar;
  let resumen = '<p class="bl-forma__ayuda" data-campo="ayuda">Toca las piezas que quieres fundir en una sola.</p>';
  if (s) {
    const masa: Cifra = { nombre: 'Masa del conjunto', valor: s.elegidas >= 1 ? s.masaKg : null, unidad: 'kg', estimada: true, queLaMueve: 'Soldar no cambia la masa: es la suma de las piezas.', decimales: 1, ...(s.elegidas === 0 ? { motivo: 'no hay piezas elegidas' } : {}) };
    resumen = `<div class="bl-forma__resumen" data-campo="soldar-resumen" data-prueba="soldar-resumen"><p class="bl-forma__linea-texto" data-prueba="soldar-estado">${s.elegidas === 0 ? 'Ninguna pieza elegida.' : `${s.piezas} pieza(s) elegidas${s.yaSoldada ? ' (incluye una soldadura)' : ''}.`}</p>${htmlCifra(masa, { clase: 'bl-forma__cifra' })}${s.motivo ? `<p class="bl-forma__motivo">${escapar(s.motivo)}</p>` : ''}</div>`;
  }
  return `${cabeza}
    <section class="bl-forma__seccion" data-seccion="soldar">${resumen}
      <div class="bl-forma__botones">
        <button type="button" class="bl-boton bl-boton--primario" data-prueba="soldar" data-accion-panel="soldar"${s?.puede ? '' : ' disabled'}>Soldar</button>
        <button type="button" class="bl-boton" data-prueba="separar" data-accion-panel="separar"${s?.yaSoldada ? '' : ' disabled'}>Separar</button>
      </div>
    </section>`;
}

/** La herramienta de la hoja para la revelación progresiva: Forma es Modelar, Soldar es Conectar, colocar no pliega nada. */
function herramientaDe(e: EstadoPanel | null): HerramientaHoja | null {
  return e?.herramienta === 'forma' ? 'modelar' : e?.herramienta === 'soldar' ? 'conectar' : null;
}

export class PanelForma {
  private readonly caja: HTMLElement;
  private estado: EstadoPanel | null = null;
  private firma = '';
  /** F12: la fila marcada en la hoja «Material · Bloque» mientras está abierta (null = cerrada, se ve Forma). */
  private materialElegido: string | null = null;

  constructor(
    private readonly raiz: HTMLElement,
    private readonly acciones: AccionesPanel,
  ) {
    this.caja = document.createElement('aside');
    this.caja.className = 'bl-forma';
    this.caja.dataset.prueba = 'panel-forma';
    this.caja.hidden = true;
    this.caja.setAttribute('aria-label', 'Forma y herramientas');
    (raiz.querySelector('.bl-hojas') ?? raiz).appendChild(this.caja);
    instalarHoja(this.caja, () => herramientaDe(this.estado));

    // Un toque sobre la escena que abre el panel termina en un «clic» fantasma sobre lo que quedó bajo el dedo: se ignora.
    // Solo cuenta un toque sobre la escena (el lienzo): uno en la paleta o en los botones de cámara no se come el primer toque del panel.
    document.addEventListener('pointerup', (e) => { if (e.target instanceof HTMLCanvasElement) this.ultimoToqueEscenaMs = performance.now(); }, true);
    this.caja.addEventListener('click', (e) => this.alClic(e));
    // Escribir en un campo: vista previa; Intro o salir del campo: se aplica (un paso de deshacer). Esc deja el valor de antes.
    this.caja.addEventListener('input', (e) => {
      const c = this.campoDe(e.target);
      if (!c || c.campo === 'material') return;
      const cambio = this.estado?.forma ? cambioDeCampo(this.estado.forma, c.campo, c.input.value) : null;
      if (cambio) this.acciones.previsualizarForma(cambio);
    });
    this.caja.addEventListener('change', (e) => {
      const c = this.campoDe(e.target);
      if (!c) return;
      if (c.campo === 'material') return this.acciones.elegirMaterial?.(c.input.value);
      const cambio = this.estado?.forma ? cambioDeCampo(this.estado.forma, c.campo, c.input.value) : null;
      const recorte = this.estado?.forma ? recorteDeCampo(this.estado.forma, c.campo, c.input.value) : null;
      if (cambio) this.acciones.aplicarForma(cambio);
      else this.acciones.cancelarPrevia();
      if (recorte) this.acciones.avisar?.(recorte);
    });
    this.caja.addEventListener('keydown', (e) => {
      if (this.teclaMaterial(e)) return;
      const c = this.campoDe(e.target);
      if (!c) return;
      // Las teclas del campo no llegan al taller (Supr no quita la pieza, X no gira).
      e.stopPropagation();
      if (e.key === 'Escape') {
        this.acciones.cancelarPrevia();
        this.firma = '';
        (c.input as HTMLInputElement).blur();
        if (this.estado) this.actualizar(this.estado);
      }
    });
    this.caja.addEventListener('focusin', (e) => {
      const c = this.campoDe(e.target);
      const linea = this.caja.querySelector<HTMLElement>('[data-campo="mueve-activo"]');
      if (!c || !linea || c.campo === 'material') return;
      const t = TEXTOS_PARAMETROS[CLAVE_DE[c.campo]];
      linea.textContent = `${t.nombre}: ${t.queLaMueve}`;
    });
  }

  private campoDe(t: EventTarget | null): { campo: CampoForma | 'material'; input: HTMLInputElement | HTMLSelectElement } | null {
    const x = t as HTMLInputElement | HTMLSelectElement | null;
    const campo = x?.dataset?.campoForma as CampoForma | 'material' | undefined;
    return x && campo ? { campo, input: x } : null;
  }

  /** Alto, en px, que el panel tapa desde el borde de abajo de la pantalla (0 si está cerrado). */
  espacioAbajoPx(): number {
    if (this.caja.hidden) return 0;
    return Math.max(0, window.innerHeight - this.caja.getBoundingClientRect().top);
  }

  // ——— Eventos ———

  private ultimoToqueEscenaMs = -1e9;

  private alClic(e: Event): void {
    const fila = (e.target as HTMLElement).closest<HTMLElement>('[data-material]');
    if (fila && this.materialElegido !== null) return this.marcarMaterial(fila.dataset.material!);
    const t = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!t || (t as HTMLButtonElement).disabled) return;
    if (performance.now() - this.ultimoToqueEscenaMs < 450) return;
    if (t.dataset.materialAbrir !== undefined) return this.abrirMaterial();
    if (t.dataset.materialCancelar !== undefined) return this.cerrarMaterial();
    if (t.dataset.materialUsar !== undefined) return this.usarMaterial(t.dataset.materialUsar);
    if (t.dataset.eje) return this.acciones.elegirEje(t.dataset.eje as EjeGiro);
    if (t.dataset.pasoLibre !== undefined) return this.acciones.elegirPasoLibre(Number(t.dataset.pasoLibre));
    if (t.dataset.prueba === 'colocar-espejo') return this.acciones.alternarEspejo?.();
    if (t.classList.contains('bl-colocar__encaje') && (t.dataset.encaje === 'superficie' || t.dataset.encaje === 'grilla')) return this.acciones.ponerEncaje?.(t.dataset.encaje);
    switch (t.dataset.prueba) {
      case 'girar-menos':
        return this.acciones.girar(-1);
      case 'girar-mas':
        return this.acciones.girar(1);
      case 'libre':
        return this.acciones.fijarLibre(t.getAttribute('aria-pressed') !== 'true');
      case 'soldar':
        return this.acciones.soldar();
      case 'separar':
        return this.acciones.separar();
      case 'forma-restablecer':
        return this.acciones.restablecerForma();
      default:
        return;
    }
  }

  // ——— F12: hoja «Material · Bloque» (M2, M5) ———

  private get materialF12(): MaterialForma | null {
    const m = this.estado?.herramienta === 'forma' ? this.estado.forma?.material : null;
    return m?.contacto ? m : null;
  }

  private abrirMaterial(): void {
    const m = this.materialF12;
    if (!m) return;
    this.materialElegido = m.actual;
    this.repintar('[role=listbox]');
  }

  private cerrarMaterial(): void {
    if (this.materialElegido === null) return;
    this.materialElegido = null;
    this.repintar('[data-material-abrir]');
  }

  private marcarMaterial(id: string): void {
    this.materialElegido = id;
    this.repintar('[role=listbox]');
  }

  private usarMaterial(id: string | undefined): void {
    const m = this.materialF12;
    this.materialElegido = null;
    if (m && id && id !== m.actual) this.acciones.elegirMaterial?.(id);
    this.repintar('[data-material-abrir]');
  }

  /** ↑ ↓ recorren la lista, Intro usa la marcada, Esc vuelve a Forma (M5). Las teclas no llegan al taller (las flechas no mueven la pieza). */
  private teclaMaterial(e: KeyboardEvent): boolean {
    // Intro o espacio sobre los botones de la hoja: los activa aquí (el taller usa Intro como acción y su preventDefault comería el clic).
    const boton = (e.target as HTMLElement).closest?.<HTMLElement>('[data-material-abrir], [data-material-cancelar], [data-material-usar]');
    if (boton && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      e.stopPropagation();
      if (boton.dataset.materialAbrir !== undefined) this.abrirMaterial();
      else if (boton.dataset.materialCancelar !== undefined) this.cerrarMaterial();
      else this.usarMaterial(boton.dataset.materialUsar);
      return true;
    }
    const m = this.materialF12;
    if (!m || this.materialElegido === null) return false;
    const enLista = (e.target as HTMLElement).closest?.('[role=listbox]');
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') this.marcarMaterial(materialVecino(m, this.materialElegido, e.key === 'ArrowDown' ? 1 : -1));
    else if (e.key === 'Escape') this.cerrarMaterial();
    else if (e.key === 'Enter' && enLista) this.usarMaterial(this.materialElegido);
    else return false;
    e.preventDefault();
    e.stopPropagation();
    return true;
  }

  /** Repinta ya (sin esperar al taller) y deja el foco en `foco` si el foco estaba en la hoja. */
  private repintar(foco: string): void {
    const teniaFoco = this.caja.contains(document.activeElement);
    this.firma = '';
    if (this.estado) this.actualizar(this.estado);
    if (teniaFoco || foco === '[role=listbox]') this.caja.querySelector<HTMLElement>(foco)?.focus({ preventScroll: true });
  }

  // ——— Pintar ———

  actualizar(e: EstadoPanel): void {
    this.estado = e;
    const h = e.herramienta;
    this.caja.hidden = h === null;
    this.raiz.classList.toggle('bl-con-forma', h !== null);
    if (h === null) {
      this.firma = '';
      return;
    }
    const herr = herramientaDe(e);
    const abierto = herr ? masAbierto(herr) : false;
    // La hoja de material se cierra sola si cambia la pieza, la herramienta o el material (deshacer, otra pieza).
    if (this.materialElegido !== null && !this.materialF12?.opciones.some((o) => o.id === this.materialElegido)) this.materialElegido = null;
    const firma = JSON.stringify(e) + abierto + (this.materialElegido ?? '');
    if (firma === this.firma) return;
    this.firma = firma;
    // Si se está escribiendo en un campo, queda el foco y lo escrito (la vista previa repinta las cifras sin pisar el texto).
    const activo = document.activeElement as HTMLInputElement | null;
    const escribiendo = activo && this.caja.contains(activo) && activo.dataset.campoForma ? { campo: activo.dataset.campoForma, valor: activo.value } : null;
    this.caja.innerHTML = htmlForma(e, abierto, this.materialElegido);
    aplicarMas(this.caja, herr);
    if (escribiendo) {
      const nuevo = this.caja.querySelector<HTMLInputElement>(`[data-campo-forma="${escribiendo.campo}"]`);
      if (nuevo) {
        nuevo.value = escribiendo.valor;
        nuevo.focus({ preventScroll: true });
      }
    }
  }
}
