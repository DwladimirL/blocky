// Nodo `interfaz-informacion` (F11 · BL-T11-HOJAS): la hoja de Modelar con las pestañas de BL-P9 (`Herramientas.md` v3, `Malla.md`, `CajaControl.md`,
// `Pinceles.md`): Forma · Malla · Pincel · Caja. Forma sigue en `panel-forma.ts`; esta hoja dibuja Malla (cifras, Vértice · Arista · Cara, paso y las
// operaciones con su hoja: Hueco, Extruir, Barrer, Bisel, Bucle, Subdividir, Cuchilla, Dibujar cara), Combinar (dos piezas), Caja y Pincel.
// La hoja no sabe del grafo: dibuja un `EstadoHojaModelar` y avisa por `AccionesHojaModelar`. Toda cifra lleva unidad y qué la mueve (`Cifra`); lo que no
// se puede calcular sale «—» con su motivo. Todo control es un botón o un campo: se maneja con el dedo, con el ratón y con el teclado (Tab, Intro, Espacio).
import type { ClaseSubelemento, PestanaModelarF11, PestanaModelarF16 } from '../../contratos/seleccion';
import type { Cifra } from '../../contratos/stats';
import type { TipoBooleana, TipoPincel } from '../../contratos/malla';
import { escapar, formatear, htmlCifra } from '../cifras';
import { aplicarMas, contarControles, htmlAvanzado, htmlBotonMas, htmlCabezaHoja, instalarHoja, masAbierto } from '../barra-contextual';
import '../forma.css';
import '../esculpir.css';
import './modelar.css';
import { FocoPincelTeclado, LECTURA_PINCEL_TECLADO } from './foco-pincel';

/** Las pestañas que dibuja esta hoja (Forma la dibuja `PanelForma`). */
export type PestanaHojaF11 = Exclude<PestanaModelarF11, 'forma'>;

/** Las operaciones de la pestaña Malla con hoja propia (`Malla.md` 9). */
export const OPERACIONES_HOJA = ['hueco', 'extruir', 'barrer', 'bisel', 'bucle', 'subdividir', 'cuchilla', 'dibujarCara'] as const;
export type IdOperacionHoja = (typeof OPERACIONES_HOJA)[number];

export const NOMBRE_OPERACION: Record<IdOperacionHoja, string> = {
  hueco: 'Hueco',
  extruir: 'Extruir',
  barrer: 'Barrer',
  bisel: 'Bisel',
  bucle: 'Bucle',
  subdividir: 'Subdividir',
  cuchilla: 'Cuchilla',
  dibujarCara: 'Dibujar cara',
};

/** Las cifras de una malla para la hoja: masa, volumen, triángulos y choque (`Malla.md` 10). null = «—» con `motivo`. */
export interface CifrasHoja {
  masaKg: number | null;
  volumenM3: number | null;
  triangulos: number | null;
  topeTriangulos: number | null;
  choque: 'exacto' | 'aproximado' | 'sin-dato';
  piezasChoque: number;
  /** Choca hueca, pero algún dibujo no entró en el tope: la frase que lo dice. */
  sinDetalle?: string;
  motivo?: string;
}

/** Un campo numérico de una hoja de operación (siempre con su unidad y qué lo mueve). */
export interface CampoHoja {
  id: string;
  nombre: string;
  valor: number;
  unidad: string;
  min: number;
  max: number;
  paso: number;
  queLoMueve: string;
  /** El valor no se puede usar (campo en `worse`, `Malla.md` MH2 y MO4). */
  malo?: boolean;
}

export interface EstadoOperacionHoja {
  op: IdOperacionHoja;
  /** Sobre qué actúa: «Cara de arriba», «4 aristas · la vuelta de arriba». */
  objetivo: string;
  /** Para elegir sobre qué actúa sin tocar la pieza (con teclado o si no hay nada elegido en ella). */
  objetivos?: { id: string; nombre: string }[];
  objetivoElegido?: string;
  campos: CampoHoja[];
  /** El interruptor «Atravesar» (Hueco y Cuchilla); undefined si no aplica. */
  atravesar?: boolean;
  /** Las cifras si se aplica; null si no se aplica (`motivo`). */
  despues: CifrasHoja | null;
  motivo: string | null;
  /** La lectura de la medida: «Hondo −100 mm», «Ancho 50 mm · chaflán». */
  lectura: string;
  /** Solo la Cuchilla (BL-VR-9): Libre · Plano y, en Plano, cómo se da el plano. */
  plano?: EstadoPlanoHoja;
}

/** El modo Plano de la Cuchilla en la hoja (BL-VR-9). */
export interface EstadoPlanoHoja {
  modo: 'libre' | 'plano';
  como: 'eje' | 'linea';
  invertir: boolean;
  /** Con una línea: cuántos puntos van (0–2), si hay vista exacta y la ayuda de qué hacer. */
  linea?: { puntos: number; enVista: boolean; ayuda: string };
}

export interface EstadoCombinarHoja {
  tipo: TipoBooleana;
  /** La pieza que queda y la herramienta. */
  base: string;
  herramienta: string;
  guardarHerramienta: boolean;
  despues: CifrasHoja | null;
  motivo: string | null;
}

export interface EstadoCajaHoja {
  n: number;
  total: number;
  elegido: number | null;
  /** «Punto de la caja · Y +250 mm». */
  lectura: string;
  plegada: boolean;
  /** Antes → después de lo que se deforma; null = «—». */
  masaAntesKg: number | null;
  masaDespuesKg: number | null;
  volumenAntesM3: number | null;
  volumenDespuesM3: number | null;
  motivo?: string;
  /** Algo de lo elegido funciona (se mueve sin deformarse). */
  ayuda?: string;
  /** Al abrir, la pieza se afinó una vez (`Subdividir`) para que la caja deforme suave. */
  afinada?: string;
  /** Los pasos que se juntan al aplicar, y de qué pieza; ausente si no hay ninguno. */
  junta?: { cuantos: number; de: string };
  movida: boolean;
}

export interface EstadoPincelHoja {
  tipo: TipoPincel;
  radioMm: number;
  /** 0–1 (la hoja la muestra en %). */
  fuerza: number;
  espejo: boolean;
  lectura: string | null;
  ofreceAfinar: boolean;
  motivoAfinar: string | null;
}

export interface EstadoHojaModelar {
  pest: PestanaHojaF11;
  pestanas: PestanaModelarF16[];
  nombre: string;
  /** false: pieza que funciona (MA6). */
  moldeable: boolean;
  motivo?: string;
  esMalla: boolean;
  /** Las cifras de la pieza ahora (la de antes de la operación). */
  cifras: CifrasHoja | null;
  /** El aviso de una vez (MA2), el error (MA5) y la lectura de lo último. */
  aviso: string | null;
  error: string | null;
  lectura: string | null;
  clase: ClaseSubelemento;
  /** 0,125 · 0,01 · 0,001 m. */
  pasoM: number;
  /** Lo elegido en la pieza: «Cara de arriba · 1 000 × 500 mm». */
  elegido: string | null;
  operaciones: { id: IdOperacionHoja; disponible: boolean; motivo?: string }[];
  op: EstadoOperacionHoja | null;
  combinar: EstadoCombinarHoja | null;
  caja: EstadoCajaHoja | null;
  pincel: EstadoPincelHoja | null;
}

export interface AccionesHojaModelar {
  elegirClase(c: ClaseSubelemento): void;
  elegirPaso(m: number): void;
  abrirOperacion(op: IdOperacionHoja): void;
  campoOperacion(id: string, valor: number): void;
  objetivoOperacion(id: string): void;
  atravesar(si: boolean): void;
  aplicarOperacion(): void;
  cancelarOperacion(): void;
  tipoCombinar(t: TipoBooleana): void;
  cambiarOrden(): void;
  guardarHerramienta(si: boolean): void;
  aplicarCombinar(): void;
  cancelarCombinar(): void;
  puntosCaja(n: number): void;
  elegirPuntoCaja(i: number | null): void;
  moverPuntoCaja(eje: 0 | 1 | 2, mm: number): void;
  aplicarCaja(): void;
  cancelarCaja(): void;
  tipoPincel(t: TipoPincel): void;
  radioPincel(mm: number): void;
  fuerzaPincel(f: number): void;
  afinar(): void;
  /** BL-VR-9: Cuchilla Libre o Plano, cómo se da el plano, Invertir y borrar la línea. */
  modoCuchilla(m: 'libre' | 'plano'): void;
  comoPlano(c: 'eje' | 'linea'): void;
  invertirPlano(si: boolean): void;
  borrarLinea(): void;
}

export const CLASES: { id: ClaseSubelemento; nombre: string; tecla: string }[] = [
  { id: 'vertice', nombre: 'Vértice', tecla: 'V' },
  { id: 'arista', nombre: 'Arista', tecla: 'A' },
  { id: 'cara', nombre: 'Cara', tecla: 'C' },
];
export const PASOS_HOJA_M = [0.125, 0.01, 0.001] as const;
export const PINCELES: { id: TipoPincel; nombre: string }[] = [
  { id: 'empujar', nombre: 'Empujar' },
  { id: 'tirar', nombre: 'Tirar' },
  { id: 'suavizar', nombre: 'Suavizar' },
  { id: 'aplanar', nombre: 'Aplanar' },
];
/** Radio y fuerza del pincel (`Pinceles.md` 2: paso 10 mm y 10 %; el rango es `TODO(spec)` del diseño, este es el del bloque). */
export const RADIO_PINCEL_MM = { min: 10, max: 500, paso: 10, porDefecto: 60 } as const;
export const FUERZA_PINCEL = { min: 0.1, max: 1, paso: 0.1, porDefecto: 0.4 } as const;

const QUE_MUEVE = {
  masa: 'Baja con huecos y booleanas que restan; sube al extruir, al sumar o al empujar hacia afuera. Masa = volumen × densidad del material.',
  volumen: 'Sube al extruir, sumar o tirar hacia afuera; baja con huecos, restas y biseles.',
  triangulos: 'Sube al subdividir, biselar con tramos, cortar con la cuchilla o afinar; pasar el tope hace que choque aproximado.',
  choque: 'Sube con huecos y formas cóncavas (más piezas de choque); pasar el tope de piezas de choque lo vuelve aproximado (algún hueco no cuenta).',
} as const;

const mm = (m: number) => Math.round(m * 1000);

/** «20,0 → 17,2 kg ▼» con su color (menos masa en verde, más en rojo; volumen y triángulos sin juicio salvo triángulos que suben). Pura. */
export function htmlDelta(antes: number | null, despues: number | null, decimales: number, unidad: string, subeEsPeor: boolean | null, prueba: string): string {
  if (antes === null || despues === null) return `<span class="bl-mod__delta" data-prueba="${prueba}">—</span>`;
  const a = formatear(antes, decimales);
  const d = formatear(despues, decimales);
  if (a === d) return `<span class="bl-mod__delta" data-prueba="${prueba}" aria-label="sin cambio">${a} ＝ igual ${unidad}</span>`;
  const sube = despues > antes;
  const clase = subeEsPeor === null ? '' : sube === subeEsPeor ? ' bl-peor' : ' bl-mejor';
  return `<span class="bl-mod__delta${clase}" data-prueba="${prueba}" aria-label="${sube ? 'sube' : 'baja'}">${a} → ${d} ${unidad} ${sube ? '▲' : '▼'}</span>`;
}

/** Masa, volumen y triángulos antes → después (`Malla.md` 10). Pura. */
export function htmlDeltasMalla(antes: CifrasHoja | null, despues: CifrasHoja): string {
  return `<div class="bl-mod__deltas">${htmlDelta(antes?.masaKg ?? null, despues.masaKg, 1, 'kg', true, 'mod-delta-masa')}${htmlDelta(antes?.volumenM3 ?? null, despues.volumenM3, 3, 'm³', null, 'mod-delta-volumen')}${htmlDelta(antes?.triangulos ?? null, despues.triangulos, 0, 'triángulos', true, 'mod-delta-tri')}</div>`;
}

/** Las cuatro cifras de la pestaña Malla (`Malla.md` 10, MC1–MC3). Pura. */
export function htmlCifrasMalla(c: CifrasHoja | null, despues: CifrasHoja | null = null): string {
  if (!c) return '';
  const motivo = c.motivo ?? 'sin dato';
  const masa: Cifra = { nombre: 'Masa', valor: c.masaKg, unidad: 'kg', estimada: true, queLaMueve: QUE_MUEVE.masa, decimales: 1, ...(c.masaKg === null ? { motivo } : {}) };
  const vol: Cifra = { nombre: 'Volumen', valor: c.volumenM3, unidad: 'm³', estimada: true, queLaMueve: QUE_MUEVE.volumen, decimales: 3, ...(c.volumenM3 === null ? { motivo } : {}) };
  const tri: Cifra = {
    nombre: 'Triángulos',
    valor: c.triangulos,
    unidad: c.topeTriangulos ? `de ${c.topeTriangulos}` : 'triángulos',
    estimada: false,
    queLaMueve: QUE_MUEVE.triangulos,
    decimales: 0,
    ...(c.triangulos === null ? { motivo } : {}),
  };
  const choqueTexto = c.choque === 'exacto' ? 'exacto' : c.choque === 'aproximado' ? 'aproximado' : '—';
  const choqueDetalle =
    c.choque === 'exacto'
      ? `${c.piezasChoque || '—'} ${c.piezasChoque === 1 ? 'pieza' : 'piezas'} de choque (convexos). ${QUE_MUEVE.choque}`
      : c.choque === 'aproximado'
        ? `${c.sinDetalle ?? 'Pasa el tope de piezas de choque: choca con su envoltura, como si fuera maciza.'} ${QUE_MUEVE.choque}`
        : `${c.motivo ?? 'Se calcula al soltar.'} ${QUE_MUEVE.choque}`;
  const choqueDato = c.choque === 'aproximado' ? 'aprox' : c.choque === 'exacto' ? 'exacto' : 'sin';
  const deltas = despues ? htmlDeltasMalla(c, despues) : '';
  return `<div class="bl-forma__cifras bl-mod__cifras">
    <div class="bl-cifra" data-prueba="mod-masa">${htmlCifra(masa, { clase: 'bl-forma__cifra', conDetalle: false })}</div>
    <div class="bl-cifra" data-prueba="mod-volumen">${htmlCifra(vol, { clase: 'bl-forma__cifra', conDetalle: false })}</div>
    <div class="bl-cifra bl-cifra--tri" data-prueba="mod-triangulos">${htmlCifra(tri, { clase: 'bl-forma__cifra', conDetalle: false })}</div>
    <div class="bl-cifra" data-choque="${choqueDato}" data-prueba="mod-choque" title="${escapar(choqueDetalle)}"><span class="bl-cifra__nombre">Choque</span> <span class="bl-forma__valor">${choqueTexto}</span><small class="bl-cifra__mueve">${escapar(choqueDetalle)}</small></div>
  </div>${deltas}`;
}

function htmlCampo(c: CampoHoja): string {
  const decimales = c.paso < 1 ? 1 : 0;
  return `<div class="bl-mod__campo${c.malo ? ' bl-mod__campo--malo' : ''}" data-campo="${c.id}" title="${escapar(c.queLoMueve)}">
    <label class="bl-forma__nombre" for="bl-mod-${c.id}">${escapar(c.nombre)}</label>
    <button type="button" class="bl-boton bl-forma__paso" data-mod="campo" data-id="${c.id}" data-valor="${Math.max(c.min, c.valor - c.paso)}" data-prueba="mod-menos-${c.id}" aria-label="Menos ${escapar(c.nombre)}">−</button>
    <input id="bl-mod-${c.id}" class="bl-mod__numero" type="number" inputmode="decimal" min="${c.min}" max="${c.max}" step="${c.paso}" value="${formatear(c.valor, decimales).replace(/\s/g, '').replace(',', '.')}" data-mod-campo="${c.id}" data-prueba="mod-campo-${c.id}"${c.malo ? ' aria-invalid="true"' : ''}>
    <span class="bl-forma__unidad">${escapar(c.unidad)}</span>
    <button type="button" class="bl-boton bl-forma__paso" data-mod="campo" data-id="${c.id}" data-valor="${Math.min(c.max, c.valor + c.paso)}" data-prueba="mod-mas-${c.id}" aria-label="Más ${escapar(c.nombre)}">+</button>
    <small class="bl-forma__mueve bl-mod__mueve">${escapar(c.queLoMueve)}</small>
  </div>`;
}

function htmlAlerta(texto: string | null | undefined, prueba: string): string {
  return texto ? `<p class="bl-mod__alerta" role="alert" data-prueba="${prueba}">${escapar(texto)}</p>` : '';
}

/** La hoja de una operación (`.bl-op[data-op]`, `Malla.md` MH1–MO9). Pura. */
export function htmlOperacion(o: EstadoOperacionHoja, antes: CifrasHoja | null): string {
  const objetivos =
    o.objetivos && o.objetivos.length > 1
      ? `<div class="bl-esc__chips" role="radiogroup" aria-label="Sobre qué">${o.objetivos
          .map(
            (x) =>
              `<button type="button" role="radio" class="bl-boton bl-esc__chip${x.id === o.objetivoElegido ? ' bl-herramienta--activa' : ''}" aria-checked="${x.id === o.objetivoElegido}" data-mod="objetivo" data-id="${escapar(x.id)}" data-prueba="mod-objetivo-${escapar(x.id)}">${escapar(x.nombre)}</button>`,
          )
          .join('')}</div>`
      : '';
  const atravesar =
    o.atravesar === undefined
      ? ''
      : `<button type="button" role="switch" class="bl-boton bl-esc__chico${o.atravesar ? ' bl-herramienta--activa' : ''}" aria-checked="${o.atravesar}" data-mod="atravesar" data-prueba="mod-atravesar" title="Corta de lado a lado (resta)">Atravesar</button>`;
  const puede = o.despues !== null && o.motivo === null;
  return `<section class="bl-op" data-op="${o.op}"${o.plano ? ` data-modo="${o.plano.modo}"` : ''} data-prueba="mod-op">
    <div class="bl-forma__linea"><span class="bl-forma__nombre">${NOMBRE_OPERACION[o.op]}</span><span class="bl-forma__valor" data-prueba="mod-objetivo">${escapar(o.objetivo)}</span></div>
    ${o.plano ? htmlPlano(o.plano) : ''}
    ${o.plano?.modo === 'plano' && o.plano.como === 'linea' ? '' : objetivos}
    ${o.campos.map(htmlCampo).join('')}
    ${atravesar}
    <p class="bl-mod__lectura" data-prueba="mod-lectura-op">${escapar(o.lectura)}</p>
    <div class="bl-mod__pie">
      ${htmlAlerta(o.motivo ? `No se puede: ${o.motivo}.` : null, 'mod-op-motivo')}
      ${puede && o.despues ? htmlDeltasMalla(antes, o.despues) : ''}
      <div class="bl-forma__botones">
        <button type="button" class="bl-boton" data-mod="cancelar-op" data-prueba="mod-cancelar">Cancelar</button>
        <button type="button" class="bl-boton bl-boton--primario" data-mod="aplicar-op" data-prueba="mod-aplicar" ${puede ? '' : 'aria-disabled="true"'} title="${puede ? 'Aplica (un paso de Deshacer)' : escapar(o.motivo ?? '')}">${NOMBRE_OPERACION[o.op]}</button>
      </div>
    </div>
  </section>`;
}

function htmlRadios(grupo: string, mod: string, opciones: readonly [string, string, string][], elegido: string): string {
  return `<div class="bl-esc__chips" role="radiogroup" aria-label="${escapar(grupo)}">${opciones
    .map(
      ([id, nombre, ayuda]) =>
        `<button type="button" role="radio" class="bl-boton bl-esc__chico${id === elegido ? ' bl-herramienta--activa' : ''}" aria-checked="${id === elegido}" data-mod="${mod}" data-id="${id}" data-prueba="mod-${mod}-${id}" title="${escapar(ayuda)}">${escapar(nombre)}</button>`,
    )
    .join('')}</div>`;
}

/** El modo de la Cuchilla (Libre · Plano) y, en Plano, «Por cara o eje · Con una línea», Invertir y la ayuda de la línea (BL-VR-9). Pura. */
export function htmlPlano(p: EstadoPlanoHoja): string {
  const modo = htmlRadios('Modo de la cuchilla', 'cuchilla-modo', [
    ['libre', 'Libre', 'Corta por las aristas o vértices que eliges en la pieza'],
    ['plano', 'Plano', 'Quita todo lo que queda de un lado de un plano'],
  ], p.modo);
  if (p.modo !== 'plano') return modo;
  const como = htmlRadios('Cómo se da el plano', 'plano-como', [
    ['eje', 'Por cara o eje', 'Un plano por un eje (X, Y, Z) o por una cara, con su distancia e inclinación'],
    ['linea', 'Con una línea', 'En una vista exacta, dos toques: el plano pasa por la línea y mira como la vista'],
  ], p.como);
  const invertir = `<button type="button" role="switch" class="bl-boton bl-esc__chico${p.invertir ? ' bl-herramienta--activa' : ''}" aria-checked="${p.invertir}" data-mod="plano-invertir" data-prueba="mod-plano-invertir" title="Quita el otro lado: la flecha da la vuelta">⇅ Invertir</button>`;
  const linea = p.como === 'linea' && p.linea
    ? `<p class="bl-esc__ayuda" data-prueba="mod-plano-ayuda" data-puntos="${p.linea.puntos}">${escapar(p.linea.ayuda)}</p>
       <button type="button" class="bl-boton bl-esc__chico" data-mod="plano-borrar" data-prueba="mod-plano-borrar" ${p.linea.puntos ? '' : 'aria-disabled="true"'}>Borrar la línea</button>`
    : '';
  return `${modo}${como}${linea}${invertir}`;
}

/**
 * BL-T11-ARREGLOS (BL-F11-VIVO 12): el artículo de una pieza por su nombre («la Varilla 1», «el Bloque 1»): femenino si la primera palabra acaba en «a».
 * Los nombres del catálogo siguen esa regla (Bloque, Pistón, Eje… · Varilla, Rueda, Batería, Aleta…). Pura.
 */
export function articuloDe(nombre: string): 'el' | 'la' {
  const w = (nombre.trim().split(/\s+/)[0] ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return w.endsWith('a') ? 'la' : 'el';
}

/** La hoja Combinar (`.bl-combinar[data-op]`, MB2–MB5). Pura. */
export function htmlCombinar(c: EstadoCombinarHoja, antes: CifrasHoja | null): string {
  const tipos: [TipoBooleana, string, string][] = [
    ['restar', 'Restar', 'restar'],
    ['unir', 'Sumar', 'sumar'],
    ['intersecar', 'Intersecar', 'intersecar'],
  ];
  const dato = tipos.find((t) => t[0] === c.tipo)?.[2] ?? 'restar';
  const puede = c.despues !== null && c.motivo === null;
  const ayuda = c.tipo === 'unir' ? 'Una sola pieza con el material de la primera: lo que se pisa cuenta una vez.' : c.tipo === 'intersecar' ? 'Queda solo lo que las dos tienen en común.' : `${articuloDe(c.herramienta) === 'la' ? 'La' : 'El'} ${escapar(c.herramienta)} hace el hueco en ${articuloDe(c.base)} ${escapar(c.base)}.`;
  return `<section class="bl-combinar" data-op="${dato}" data-prueba="mod-combinar">
    <div class="bl-forma__linea"><span class="bl-forma__nombre">Combinar</span><span class="bl-forma__valor">${escapar(c.base)} · ${escapar(c.herramienta)}</span></div>
    <div class="bl-esc__fila" role="tablist" aria-label="Cómo combinar">${tipos
      .map(([t, n, d]) => `<button type="button" role="tab" class="bl-boton bl-esc__chico${t === c.tipo ? ' bl-herramienta--activa' : ''}" aria-selected="${t === c.tipo}" data-mod="combinar-tipo" data-id="${t}" data-prueba="mod-combinar-${d}">${n}</button>`)
      .join('')}</div>
    <p class="bl-esc__ayuda">${ayuda}</p>
    <div class="bl-esc__fila">
      <button type="button" class="bl-boton bl-esc__chico" data-mod="orden" data-prueba="mod-orden" title="La herramienta pasa a ser la que queda">⇄ Cambiar el orden</button>
      <button type="button" role="switch" class="bl-boton bl-esc__chico${c.guardarHerramienta ? ' bl-herramienta--activa' : ''}" aria-checked="${c.guardarHerramienta}" data-mod="guardar-herr" data-prueba="mod-guardar-herr">Guardar ${articuloDe(c.herramienta)} ${escapar(c.herramienta)}</button>
    </div>
    <div class="bl-mod__pie">
      ${htmlAlerta(c.motivo ? `No se puede: ${c.motivo}.` : null, 'mod-combinar-motivo')}
      ${puede && c.despues ? htmlDeltasMalla(antes, c.despues) : ''}
      <div class="bl-forma__botones">
        <button type="button" class="bl-boton" data-mod="cancelar-combinar" data-prueba="mod-cancelar">Cancelar</button>
        <button type="button" class="bl-boton bl-boton--primario" data-mod="aplicar-combinar" data-prueba="mod-aplicar" ${puede ? '' : 'aria-disabled="true"'}>${tipos.find((t) => t[0] === c.tipo)?.[1] ?? 'Combinar'}</button>
      </div>
    </div>
  </section>`;
}

/** La pestaña Malla: segmento V · A · C, paso, lo elegido y las operaciones (`Malla.md` MA3, MV1–MV6). Pura. */
export function htmlMalla(e: EstadoHojaModelar, abierto: boolean): string {
  if (e.combinar) return htmlCombinar(e.combinar, e.cifras);
  if (e.op) return htmlCifrasMalla(e.cifras) + htmlOperacion(e.op, e.cifras);
  const clases = `<div class="bl-esc__fila bl-malla__modo" role="radiogroup" aria-label="Qué eliges en la pieza">${CLASES.map(
    (c) =>
      `<button type="button" role="radio" class="bl-boton bl-esc__chico${c.id === e.clase ? ' bl-herramienta--activa' : ''}" aria-checked="${c.id === e.clase}" data-mod="clase" data-id="${c.id}" data-prueba="mod-clase-${c.id}" title="Toca ${c.nombre.toLowerCase()} en la pieza (tecla ${c.tecla})">${c.nombre}</button>`,
  ).join('')}</div>`;
  const ops = `<div class="bl-mod__ops" role="group" aria-label="Operaciones">${e.operaciones
    .map(
      (o) =>
        `<button type="button" class="bl-boton bl-esc__chico" data-mod="op" data-id="${o.id}" data-prueba="mod-abrir-${o.id}" ${o.disponible ? '' : 'aria-disabled="true"'} title="${escapar(o.disponible ? NOMBRE_OPERACION[o.id] : (o.motivo ?? ''))}">${NOMBRE_OPERACION[o.id]}</button>`,
    )
    .join('')}</div>`;
  const pasos = `<div class="bl-esc__fila" role="radiogroup" aria-label="Paso de mover">${PASOS_HOJA_M.map(
    (p) =>
      `<button type="button" role="radio" class="bl-boton bl-esc__chico${Math.abs(p - e.pasoM) < 1e-9 ? ' bl-herramienta--activa' : ''}" aria-checked="${Math.abs(p - e.pasoM) < 1e-9}" data-mod="paso" data-m="${p}" data-prueba="mod-paso-${mm(p)}">${mm(p)} mm</button>`,
  ).join('')}</div>`;
  const ayuda = e.esMalla
    ? `<p class="bl-esc__ayuda" data-prueba="mod-elegido">${e.elegido ? escapar(e.elegido) : 'Toca una cara, una arista o un vértice para moldear al milímetro.'}</p>`
    : `<p class="bl-esc__ayuda" data-prueba="mod-elegido">${e.elegido ? escapar(e.elegido) : 'Toca una cara, una arista o un vértice para moldear al milímetro. Mientras no moldeas, la pieza sigue siendo de fábrica.'}</p>`;
  const avanzado = pasos;
  return `${htmlCifrasMalla(e.cifras)}${clases}${ayuda}${ops}${htmlBotonMas(contarControles(avanzado), abierto)}${htmlAvanzado(avanzado)}`;
}

/** «Al aplicar se juntan los 2 pasos de «Bloque 1»…»: lo que se pierde, antes de perderlo (`PasosPieza.md`, 7). Pura. */
const textoJuntar = (j: { cuantos: number; de: string }): string =>
  `Al aplicar ${j.cuantos === 1 ? 'se junta el paso' : `se juntan los ${j.cuantos} pasos`} de ${j.de}: las medidas de antes ya no se cambian. Puedes volver con Deshacer.`;

/** La pestaña Caja (`CajaControl.md` CC1–CC5). Pura. */
export function htmlCaja(c: EstadoCajaHoja | null, motivo?: string | null): string {
  if (!c) return `<section class="bl-caja" data-prueba="mod-caja">${htmlAlerta(motivo ?? 'Elige una pieza para usar la caja.', 'mod-caja-motivo')}</section>`;
  const ns = [2, 3, 4, 5]
    .map((n) => `<button type="button" role="radio" class="bl-boton bl-esc__chico${n === c.n ? ' bl-herramienta--activa' : ''}" aria-checked="${n === c.n}" data-mod="caja-n" data-id="${n}" data-prueba="mod-caja-n-${n}">${n}</button>`)
    .join('');
  const elegido = c.elegido === null ? 'Toca un punto de la caja (o elige uno con ◀ ▶) y muévelo.' : c.lectura;
  const ejes = (['X', 'Y', 'Z'] as const)
    .map(
      (eje, i) =>
        `<div class="bl-mod__campo" data-campo="punto-${i}"><span class="bl-forma__nombre">${eje}</span>
        <button type="button" class="bl-boton bl-forma__paso" data-mod="caja-mover" data-eje="${i}" data-mm="-10" data-prueba="mod-caja-menos-${eje.toLowerCase()}" ${c.elegido === null ? 'aria-disabled="true"' : ''} aria-label="${eje} −10 mm">−</button>
        <span class="bl-forma__unidad">10 mm</span>
        <button type="button" class="bl-boton bl-forma__paso" data-mod="caja-mover" data-eje="${i}" data-mm="10" data-prueba="mod-caja-mas-${eje.toLowerCase()}" ${c.elegido === null ? 'aria-disabled="true"' : ''} aria-label="${eje} +10 mm">+</button></div>`,
    )
    .join('');
  const puede = c.movida && !c.plegada && !c.motivo;
  return `<section class="bl-caja" data-n="${c.n}"${c.elegido !== null ? ' data-arrastre' : ''} data-prueba="mod-caja">
    <div class="bl-forma__linea"><span class="bl-forma__nombre">Puntos por lado</span><span class="bl-forma__valor" data-prueba="mod-caja-total">${c.total} puntos</span></div>
    <div class="bl-esc__fila" role="radiogroup" aria-label="Puntos por lado">${ns}</div>
    ${c.afinada ? `<p class="bl-esc__conjunto" data-prueba="mod-caja-afinada">${escapar(c.afinada)}</p>` : ''}
    ${c.ayuda ? `<p class="bl-esc__ayuda">${escapar(c.ayuda)}</p>` : ''}
    <div class="bl-esc__fila">
      <button type="button" class="bl-boton bl-esc__chico" data-mod="caja-punto" data-id="-1" data-prueba="mod-caja-anterior" aria-label="Punto anterior">◀</button>
      <span class="bl-mod__lectura" data-prueba="mod-caja-lectura">${escapar(elegido)}</span>
      <button type="button" class="bl-boton bl-esc__chico" data-mod="caja-punto" data-id="1" data-prueba="mod-caja-siguiente" aria-label="Punto siguiente">▶</button>
    </div>
    ${ejes}
    <p class="bl-esc__ayuda bl-mod__teclas">Tab recorre los puntos de la caja · flechas mueven 10 mm · Intro aplica · Esc cancela</p>
    <div class="bl-mod__pie">
      ${htmlAlerta(c.plegada ? 'No se puede: la forma se cruza consigo misma. El punto pasó al otro lado de su vecino. Vuelve el punto o usa más puntos.' : c.motivo ? `No se puede: ${c.motivo}.` : null, 'mod-caja-motivo')}
      <div class="bl-mod__deltas">${htmlDelta(c.masaAntesKg, c.masaDespuesKg, 1, 'kg', true, 'mod-delta-masa')}${htmlDelta(c.volumenAntesM3, c.volumenDespuesM3, 3, 'm³', null, 'mod-delta-volumen')}</div>
      ${c.junta ? `<p class="bl-malla__aviso" role="status" data-prueba="mod-caja-junta">${escapar(textoJuntar(c.junta))}</p>` : ''}
      <div class="bl-forma__botones">
        <button type="button" class="bl-boton" data-mod="caja-cancelar" data-prueba="mod-cancelar">Cancelar</button>
        <button type="button" class="bl-boton bl-boton--primario" data-mod="caja-aplicar" data-prueba="mod-aplicar" ${puede ? '' : 'aria-disabled="true"'}>${c.junta ? 'Juntar y aplicar' : 'Aplicar'}</button>
      </div>
    </div>
  </section>`;
}

/** La pestaña Pincel (`Pinceles.md` PI1–PI7). Pura. */
export function htmlPincel(p: EstadoPincelHoja | null, teclado = false): string {
  if (!p) return '';
  const tipos = PINCELES.map(
    (t) =>
      `<button type="button" role="radio" class="bl-boton bl-esc__chico${t.id === p.tipo ? ' bl-herramienta--activa' : ''}" aria-checked="${t.id === p.tipo}" data-mod="pincel" data-id="${t.id}" data-prueba="mod-pincel-${t.id}">${t.nombre}</button>`,
  ).join('');
  const radio: CampoHoja = { id: 'radio', nombre: 'Radio', valor: p.radioMm, unidad: 'mm', min: RADIO_PINCEL_MM.min, max: RADIO_PINCEL_MM.max, paso: RADIO_PINCEL_MM.paso, queLoMueve: 'Más radio toca más superficie en cada pasada.' };
  const fuerza: CampoHoja = { id: 'fuerza', nombre: 'Fuerza', valor: Math.round(p.fuerza * 100), unidad: '%', min: 10, max: 100, paso: 10, queLoMueve: 'Más fuerza hunde o levanta más en cada pasada; demasiada puede cruzar caras (el trazo se deshace).' };
  return `<section class="bl-pincel" data-herr="${p.tipo}"${p.espejo ? ' data-espejo' : ''} data-prueba="mod-pincel">
    <div class="bl-esc__fila" role="radiogroup" aria-label="Pincel">${tipos}</div>
    ${htmlCampo(radio).replace(/data-mod="campo"/g, 'data-mod="pincel-campo"').replace('data-mod-campo="radio"', 'data-mod-pincel="radio"')}
    ${htmlCampo(fuerza).replace(/data-mod="campo"/g, 'data-mod="pincel-campo"').replace('data-mod-campo="fuerza"', 'data-mod-pincel="fuerza"')}
    ${teclado ? `<p class="bl-mod__lectura bl-pincel__teclado" role="status" data-prueba="mod-pincel-teclado">${escapar(LECTURA_PINCEL_TECLADO)}</p>` : ''}
    <p class="bl-mod__lectura" data-prueba="mod-pincel-lectura">${escapar(p.lectura ?? `${PINCELES.find((t) => t.id === p.tipo)!.nombre} · Radio ${p.radioMm} mm · Fuerza ${Math.round(p.fuerza * 100)} %`)}</p>
    <button type="button" class="bl-boton bl-esc__chico" data-mod="afinar" data-prueba="mod-afinar" ${p.ofreceAfinar ? '' : 'aria-disabled="true"'} title="${escapar(p.motivoAfinar ?? 'Parte las caras bajo el pincel para que la huella salga suave (sube los triángulos)')}">Afinar</button>
    <p class="bl-esc__ayuda bl-mod__teclas">Pasa el dedo o el ratón sobre la pieza: cada trazo es un paso de Deshacer. Fuera de la pieza o con dos dedos, mueves la cámara. [ ] radio ±10 mm.${p.espejo ? ' Espejo en X = 0: pinta también del otro lado.' : ''}</p>
  </section>`;
}

/** La hoja entera (cabecera con las 4 pestañas y la pestaña activa). Pura: las pruebas la cuentan con `contarControles`. */
export function htmlHojaModelar(e: EstadoHojaModelar, abierto = false, pincelTeclado = false): string {
  const titulo = htmlCabezaHoja({ herramienta: 'modelar', detalle: e.nombre, pestanas: e.pestanas, activa: e.pest });
  if (!e.moldeable) return `${titulo}<p class="bl-forma__motivo" data-prueba="mod-no-moldea">${escapar(e.motivo ?? 'Esta pieza no se moldea.')}</p>`;
  const aviso = e.aviso ? `<p class="bl-malla__aviso" role="status" data-prueba="mod-aviso">${escapar(e.aviso)}</p>` : '';
  const error = htmlAlerta(e.error, 'mod-error');
  // El Pincel lleva su lectura en su sección (la del trazo).
  const lectura = e.lectura && e.pest !== 'pincel' ? `<p class="bl-mod__lectura" data-prueba="mod-lectura">${escapar(e.lectura)}</p>` : '';
  const cuerpo = e.pest === 'malla' ? `<div class="bl-malla">${htmlMalla(e, abierto)}</div>` : e.pest === 'caja' ? htmlCifrasMalla(e.cifras) + htmlCaja(e.caja, e.error) : htmlCifrasMalla(e.cifras) + htmlPincel(e.pincel, pincelTeclado);
  return `${titulo}${aviso}${e.pest === 'caja' ? '' : error}${lectura}${cuerpo}`;
}

/** La hoja de Modelar de F11 en la página (`.bl-modelar[data-pest]`). */
export class HojaModelarF11 {
  readonly caja: HTMLElement;
  private estado: EstadoHojaModelar | null = null;
  private firma = '';
  /** BL-VR-17 (D1): elegir el Pincel con teclado lleva el foco a la escena; Esc vuelve a la pestaña. */
  readonly focoPincel: FocoPincelTeclado;

  constructor(
    raiz: HTMLElement,
    private readonly acciones: AccionesHojaModelar,
  ) {
    this.caja = document.createElement('aside');
    this.caja.className = 'bl-forma bl-modelar';
    this.caja.dataset.prueba = 'hoja-modelar-f11';
    this.caja.hidden = true;
    this.caja.setAttribute('aria-label', 'Modelar');
    (raiz.querySelector('.bl-hojas') ?? raiz).appendChild(this.caja);
    instalarHoja(this.caja, () => (this.estado ? 'modelar' : null), () => this.repintar());
    this.caja.addEventListener('click', (ev) => this.alClic(ev));
    this.caja.addEventListener('change', (ev) => this.alCambiar(ev));
    // Tocar la hoja no gira la cámara ni elige la pieza de abajo.
    this.caja.addEventListener('pointerdown', (ev) => (this.focoPincel.punteroEnHoja(), ev.stopPropagation()));
    // BL-VR-17 (D1, `Pinceles.md` PI7): el foco del Pincel con teclado. Va después del clic de `instalarHoja` (que ya eligió la pestaña).
    const lienzo = () => document.getElementById('bl-lienzo');
    const esPestanaPincel = (d: unknown) => d instanceof Element && d.closest('[data-hoja-pestana="pincel"]') !== null;
    this.focoPincel = new FocoPincelTeclado({
      lienzo,
      pestana: () => this.caja.querySelector<HTMLElement>('[data-hoja-pestana="pincel"]'),
      primerControl: () => this.caja.querySelector<HTMLElement>('.bl-pincel [aria-checked="true"]') ?? this.caja.querySelector<HTMLElement>('.bl-pincel button'),
      esPestanaPincel,
      enPincel: () => this.estado?.pest === 'pincel' && !this.caja.hidden,
      alCambiar: (activo) => {
        if (activo) document.body.dataset.pincelTeclado = '';
        else delete document.body.dataset.pincelTeclado;
        this.repintar();
      },
    });
    this.caja.addEventListener('keydown', (ev) => this.focoPincel.teclaEnHoja(ev));
    this.caja.addEventListener('click', (ev) => this.focoPincel.clicEnHoja(ev.target));
    const l = lienzo();
    l?.addEventListener('keydown', (ev) => this.focoPincel.teclaEnLienzo(ev));
    l?.addEventListener('blur', () => this.focoPincel.focoFueraDelLienzo());
  }

  private repintar(): void {
    this.firma = '';
    if (this.estado) this.actualizar(this.estado);
  }

  get abierta(): boolean {
    return !this.caja.hidden;
  }

  /** Alto, en px, que la hoja tapa desde el borde de abajo (0 si está cerrada). */
  espacioAbajoPx(): number {
    if (this.caja.hidden) return 0;
    return Math.max(0, window.innerHeight - this.caja.getBoundingClientRect().top);
  }

  private alCambiar(ev: Event): void {
    const t = ev.target as HTMLInputElement;
    const v = Number(String(t.value).replace(',', '.'));
    if (!Number.isFinite(v)) return;
    if (t.dataset.modCampo) this.acciones.campoOperacion(t.dataset.modCampo, v);
    else if (t.dataset.modPincel === 'radio') this.acciones.radioPincel(v);
    else if (t.dataset.modPincel === 'fuerza') this.acciones.fuerzaPincel(v / 100);
  }

  private alClic(ev: Event): void {
    const t = (ev.target as HTMLElement).closest<HTMLElement>('[data-mod]');
    if (!t) return;
    const a = this.acciones;
    const id = t.dataset.id ?? '';
    const apagado = t.getAttribute('aria-disabled') === 'true';
    switch (t.dataset.mod) {
      case 'clase':
        return a.elegirClase(id as ClaseSubelemento);
      case 'paso':
        return a.elegirPaso(Number(t.dataset.m));
      case 'op':
        return apagado ? undefined : a.abrirOperacion(id as IdOperacionHoja);
      case 'campo':
        return a.campoOperacion(id, Number(t.dataset.valor));
      case 'objetivo':
        return a.objetivoOperacion(id);
      case 'atravesar':
        return a.atravesar(t.getAttribute('aria-checked') !== 'true');
      case 'aplicar-op':
        return apagado ? undefined : a.aplicarOperacion();
      case 'cancelar-op':
        return a.cancelarOperacion();
      case 'combinar-tipo':
        return a.tipoCombinar(id as TipoBooleana);
      case 'orden':
        return a.cambiarOrden();
      case 'guardar-herr':
        return a.guardarHerramienta(t.getAttribute('aria-checked') !== 'true');
      case 'aplicar-combinar':
        return apagado ? undefined : a.aplicarCombinar();
      case 'cancelar-combinar':
        return a.cancelarCombinar();
      case 'caja-n':
        return a.puntosCaja(Number(id));
      case 'caja-punto': {
        const c = this.estado?.caja;
        if (!c) return;
        const i = c.elegido === null ? (Number(id) > 0 ? 0 : c.total - 1) : (c.elegido + Number(id) + c.total) % c.total;
        return a.elegirPuntoCaja(i);
      }
      case 'caja-mover':
        return apagado ? undefined : a.moverPuntoCaja(Number(t.dataset.eje) as 0 | 1 | 2, Number(t.dataset.mm));
      case 'caja-aplicar':
        return apagado ? undefined : a.aplicarCaja();
      case 'caja-cancelar':
        return a.cancelarCaja();
      case 'pincel':
        return a.tipoPincel(id as TipoPincel);
      case 'pincel-campo':
        return id === 'radio' ? a.radioPincel(Number(t.dataset.valor)) : a.fuerzaPincel(Number(t.dataset.valor) / 100);
      case 'afinar':
        return apagado ? undefined : a.afinar();
      case 'cuchilla-modo':
        return a.modoCuchilla(id === 'libre' ? 'libre' : 'plano');
      case 'plano-como':
        return a.comoPlano(id === 'linea' ? 'linea' : 'eje');
      case 'plano-invertir':
        return a.invertirPlano(t.getAttribute('aria-checked') !== 'true');
      case 'plano-borrar':
        return apagado ? undefined : a.borrarLinea();
      default:
    }
  }

  actualizar(e: EstadoHojaModelar | null): void {
    this.estado = e;
    this.caja.hidden = e === null;
    if (!e) {
      this.firma = '';
      delete this.caja.dataset.pest;
      this.focoPincel.pestanaCambio();
      return;
    }
    this.caja.dataset.pest = e.pest;
    this.focoPincel.pestanaCambio();
    if (e.moldeable) delete this.caja.dataset.funciona;
    else this.caja.dataset.funciona = '';
    const abierto = masAbierto('modelar');
    const teclado = this.focoPincel.activo;
    const firma = JSON.stringify(e) + abierto + teclado;
    if (firma === this.firma) return;
    this.firma = firma;
    const enfocado = (document.activeElement as HTMLElement | null)?.dataset?.prueba;
    this.caja.innerHTML = htmlHojaModelar(e, abierto, teclado);
    aplicarMas(this.caja, 'modelar');
    if (enfocado && !this.caja.contains(document.activeElement)) this.caja.querySelector<HTMLElement>(`[data-prueba="${enfocado}"]`)?.focus({ preventScroll: true });
  }
}
