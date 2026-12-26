// Nodo `interfaz-informacion` (F8, BL-T8-EDITOR-VIA): la pantalla del modo «Vía» (`BL/diseno/contratos/ModoVia.md`).
// No es una pantalla nueva: reutiliza la paleta (`.bl-paleta` + `.bl-herramienta`), la hoja de colocar (`.bl-vista` con su tabla antes → después),
// el panel de stats (`.bl-stats` con `htmlCifra`) y la columna de cámara del taller; cambia el contenido, no la distribución (pedido de F9).
// El HTML sale de funciones puras (`htmlHojaVia`, `htmlStatsVia`) que se prueban en Node; la clase solo lo pone en el DOM y avisa los toques.
import type { Cifra } from '../contratos/stats';
import { PENDIENTE_MAX_PCT, RADIO_MIN_M, type FalloVia } from '../contratos/rieles';
import {
  analizarTrazo,
  ANGULOS_CURVA_HOJA,
  cifrasTrazo,
  cifrasVia,
  fmtNum,
  NOMBRE_TRAMO,
  textoChipFallo,
  textoHueco,
  TRAMOS_FIJOS,
  type CifrasVia,
  type EditorVia,
  type EstadoModoVia,
  type Fantasma,
  type HerramientaVia,
  type AnalisisTrazo,
  type OpcionesTramo,
  type PuntoTrazo,
  type TipoTramoFijo,
  puntosDeLibre,
  textoMarca,
} from '../rieles/editor-via';
import { escapar, formatear, htmlCifra } from './cifras';
import { ordenarMenuMasArriba } from './barra-contextual';
import './via.css';
import './modo-escenario.css';

/** F12 (BL-T12-MODO, `ModoEscenario.md`): las pestañas del taller del mundo, «Vía» y «Objetos». Solo con la bandera `f12`. */
export type PestanaMundo = 'via' | 'objetos';

/** El HTML de las pestañas Vía · Objetos de la paleta de «Mundo» (las usan el modo Vía y el modo Escenario). Pura. */
export function htmlPestanasMundo(activa: PestanaMundo): string {
  const p = (id: PestanaMundo, texto: string) =>
    `<button type="button" class="bl-boton bl-pestana-mundo" role="tab" id="bl-pestana-${id}" data-pestana-mundo="${id}" data-prueba="pestana-${id}" aria-selected="${activa === id}" tabindex="${activa === id ? 0 : -1}">${texto}</button>`;
  return `<div class="bl-pestanas-mundo" role="tablist" aria-label="Mundo">${p('via', 'Vía')}${p('objetos', 'Objetos')}</div>`;
}

/** El botón de la barra del taller: «Vía» como hoy, o «Mundo» con la bandera `f12` (decisión de BL-P10, aprobada). Pura. */
export function htmlBotonMundo(f12: boolean): string {
  if (!f12)
    return `<button type="button" class="bl-boton bl-boton--planos bl-boton--via" data-via-barra="entrar" data-prueba="boton-via" data-modo-boton="via" aria-label="Vía: arma la vía del tren (V)" title="Vía: arma la vía del tren (V)"><span class="bl-boton__icono bl-via-icono" aria-hidden="true">☷</span><span class="bl-boton__texto">Vía</span></button>`;
  return `<button type="button" class="bl-boton bl-boton--planos bl-boton--via bl-boton--mundo" data-via-barra="entrar" data-prueba="boton-via" data-modo-boton="mundo" aria-label="Mundo: arma la vía y los objetos del mundo (V)" title="Mundo: arma la vía y los objetos del mundo (V)"><span class="bl-boton__icono bl-via-icono" aria-hidden="true">⛰</span><span class="bl-boton__texto">Mundo</span></button>`;
}

/** Lo que la pantalla muestra del editor en un momento (una foto: el HTML sale de aquí y de nada más). */
export interface VistaModoVia {
  estado: EstadoModoVia;
  herramienta: HerramientaVia;
  opciones: OpcionesTramo;
  giroGrados: number;
  fantasma: Fantasma | null;
  antes: CifrasVia;
  despues: CifrasVia | null;
  marcado: { id: string; nombre: string; libresDespues: number } | null;
  tramos: number;
  libres: number;
  fallos: FalloVia[];
  cerrada: boolean;
  puedeDeshacer: boolean;
  puedeRehacer: boolean;
  /** Con «Trazo» elegido: el trazo activo (F8 tanda 4, `ModoVia.md` V4 y V5). */
  trazo: VistaTrazo | null;
}

/** La hoja «Trazo libre · N puntos»: cifras del trazo activo, el punto elegido y dónde no guía. */
export interface VistaTrazo {
  puntos: number;
  /** El punto elegido (desde 1) y su altura en m, o null. */
  elegido: { numero: number; alturaM: number } | null;
  cifras: ReturnType<typeof cifrasTrazo>;
  analisis: AnalisisTrazo | null;
  /** Un punto pendiente o un trazo activo: hay algo que «Listo» cierra. */
  activo: boolean;
}

function vistaTrazo(ed: EditorVia): VistaTrazo | null {
  if (ed.herramienta !== 'trazo') return null;
  const t = ed.tramoTrazo;
  const puntos = t ? puntosDeLibre(t) : ed.pendiente ? [ed.pendiente] : [];
  const i = ed.puntoElegido;
  return {
    puntos: puntos.length,
    elegido: i !== null && puntos[i] ? { numero: i + 1, alturaM: puntos[i]![1] } : null,
    cifras: cifrasTrazo(t, !!ed.pendiente),
    analisis: t ? analizarTrazo(ed.via, t.id) : null,
    activo: !!t || !!ed.pendiente,
  };
}

export function vistaDe(ed: EditorVia): VistaModoVia {
  const fantasma = ed.fantasma();
  const marcado = ed.marcadoQuitar ? ed.via.tramos.find((t) => t.id === ed.marcadoQuitar) : undefined;
  const nombreForma = (t: { forma: { tipo: string } }) => (t.forma.tipo === 'libre' ? 'Trazo' : NOMBRE_TRAMO[t.forma.tipo as TipoTramoFijo]);
  return {
    estado: ed.estado,
    herramienta: ed.herramienta,
    opciones: { ...ed.opciones },
    giroGrados: ed.giroGrados,
    fantasma,
    antes: cifrasVia(ed.via),
    despues: fantasma ? cifrasVia({ ...ed.via, tramos: [...ed.via.tramos, fantasma.tramo] }) : null,
    marcado: marcado ? { id: marcado.id, nombre: nombreForma(marcado), libresDespues: ed.libresSinTramo(marcado.id) } : null,
    tramos: ed.via.tramos.length,
    libres: ed.libres.length,
    fallos: ed.fallos,
    cerrada: ed.cerrada,
    puedeDeshacer: ed.puedeDeshacer || !!ed.pendiente,
    puedeRehacer: ed.puedeRehacer,
    trazo: vistaTrazo(ed),
  };
}

const ICONO_TRAMO: Record<TipoTramoFijo, string> = { recto: '┃', curva: '◜', pendiente: '◢' };

/** El HTML de la paleta del modo «Vía»: tres tramos fijos, Trazo (dibujar con puntos), Quitar, y deshacer/rehacer como en el taller. */
export function htmlPaletaVia(): string {
  const tramo = (t: TipoTramoFijo) =>
    `<button type="button" class="bl-herramienta bl-herramienta--tramo" data-tramo="${t}" data-prueba="tramo-${t}" aria-pressed="false" title="${NOMBRE_TRAMO[t]}: elígelo y tócalo en el suelo; encaja en el extremo libre más cercano (F cambia de forma)"><span class="bl-via-icono" aria-hidden="true">${ICONO_TRAMO[t]}</span>${NOMBRE_TRAMO[t]}</button>`;
  return `${TRAMOS_FIJOS.map(tramo).join('')}
    <span class="bl-paleta__sep"></span>
    <button type="button" class="bl-herramienta bl-herramienta--hundida bl-herramienta--trazo" data-tramo="trazo" data-prueba="tramo-trazo" aria-pressed="false" title="Trazo: toca el suelo para sumar puntos y arrastra uno para moverlo (N suma un punto)"><span class="bl-via-icono" aria-hidden="true">∿</span>Trazo</button>
    <button type="button" class="bl-herramienta bl-herramienta--hundida" data-tramo="quitar" data-prueba="via-quitar" aria-pressed="false" title="Toca un tramo para quitarlo (Supr)"><span aria-hidden="true">✕</span>Quitar</button>
    <span class="bl-paleta__sep"></span>
    <button type="button" class="bl-herramienta" data-via="deshacer" data-prueba="via-deshacer" title="Deshacer (Ctrl+Z) · mantén pulsado para ver el historial" aria-haspopup="listbox" aria-expanded="false"><span aria-hidden="true">↶</span>Deshacer</button>
    <button type="button" class="bl-herramienta" data-via="rehacer" data-prueba="via-rehacer" title="Rehacer (Ctrl+Y o Ctrl+Mayús+Z) · mantén pulsado para ver el historial" aria-haspopup="listbox" aria-expanded="false"><span aria-hidden="true">↷</span>Rehacer</button>`;
}

/** Verde si deja de pasar el límite, rojo si lo pasa ahora (radio bajo `RADIO_MIN_M`, pendiente sobre `PENDIENTE_MAX_PCT`); sin color en lo demás. */
export function colorFila(clave: keyof CifrasVia, antes: Cifra, despues: Cifra): '' | 'bl-mejor' | 'bl-peor' {
  const pasa = (c: Cifra) => (c.valor === null ? false : clave === 'radioMin' ? c.valor < RADIO_MIN_M - 1e-3 : clave === 'pendienteMax' ? c.valor > PENDIENTE_MAX_PCT + 1e-3 : false);
  if (pasa(despues) && !pasa(antes)) return 'bl-peor';
  if (pasa(antes) && !pasa(despues)) return 'bl-mejor';
  return '';
}

function filaCifra(clave: keyof CifrasVia, a: Cifra, d: Cifra): string {
  const igual = formatear(a.valor, a.decimales) === formatear(d.valor, d.decimales);
  const flecha = igual ? '＝' : (d.valor ?? 0) > (a.valor ?? 0) ? '▲' : '▼';
  const motivo = d.valor === null ? ` <span class="bl-vista__motivo-fila">(${escapar(d.motivo ?? 'no se puede calcular')})</span>` : '';
  return `<tr class="bl-vista__fila ${colorFila(clave, a, d)}" data-clave="${clave}" title="${escapar(d.queLaMueve)}">
      <th scope="row">${escapar(d.nombre)}</th>
      <td class="bl-vista__antes">${formatear(a.valor, a.decimales)}</td>
      <td class="bl-vista__flecha" aria-hidden="true">${flecha}</td>
      <td class="bl-vista__despues">${formatear(d.valor, d.decimales)} <span class="bl-cifra__unidad">${escapar(d.unidad)}</span>${motivo}</td>
    </tr>`;
}

function controlesForma(t: TipoTramoFijo, o: OpcionesTramo): string {
  const paso = (campo: string, texto: string, valor: string, unidad: string, titulo: string) =>
    `<div class="bl-via-paso" data-campo="${campo}"><span class="bl-via-paso__rotulo">${texto}</span>
      <button type="button" class="bl-boton bl-via-paso__menos" data-via="${campo}-menos" aria-label="Menos ${texto.toLowerCase()}" title="${titulo}">−</button>
      <span class="bl-via-paso__valor" data-prueba="via-${campo}">${valor} <span class="bl-cifra__unidad">${unidad}</span></span>
      <button type="button" class="bl-boton bl-via-paso__mas" data-via="${campo}-mas" aria-label="Más ${texto.toLowerCase()}" title="${titulo}">+</button></div>`;
  if (t === 'recto') return paso('largo', 'Largo', fmtNum(o.largoRectoM), 'm', 'Más largo suma vía; pasos de 0,5 m.');
  if (t === 'pendiente') {
    const pct = (o.desnivelM / o.avancePendienteM) * 100;
    return (
      paso('largo', 'Avance', fmtNum(o.avancePendienteM), 'm', 'Más avance suaviza la cuesta; pasos de 0,5 m.') +
      paso('desnivel', o.desnivelM >= 0 ? 'Sube' : 'Baja', `${fmtNum(Math.abs(o.desnivelM), 2)}`, `m · ${fmtNum(Math.abs(pct))} %`, `Más desnivel, más cuesta; sobre ${fmtNum(PENDIENTE_MAX_PCT)} % no guía.`)
    );
  }
  const segmento = ANGULOS_CURVA_HOJA.map(
    (a) => `<button type="button" class="bl-boton bl-via-seg" role="radio" aria-checked="${o.anguloGrados === a}" data-via="angulo-${a}" data-prueba="via-angulo-${a}">${a}°</button>`,
  ).join('');
  return `<div class="bl-via-segmentado" role="radiogroup" aria-label="Ángulo de la curva">${segmento}
      <button type="button" class="bl-boton bl-via-seg" data-via="lado" data-prueba="via-lado" title="Cambia hacia qué lado gira la curva">${o.ladoCurva === 1 ? '↰ Izquierda' : 'Derecha ↱'}</button></div>
    ${paso('radio', 'Radio', fmtNum(o.radioM), 'm', `Más radio, curva más suave; bajo ${fmtNum(RADIO_MIN_M)} m no guía.`)}`;
}

/** La línea de aviso de un tramo que no guía, en la hoja: el motivo, la cifra y qué hacer. Vacía si guía. */
export function lineaAvisoFantasma(f: Fantasma): string {
  if (f.fallos.length === 0) return '';
  const primero = f.fallos[0]!;
  if (primero.tipo === 'no-conecta') {
    const hueco = f.hueco ? textoHueco(f.hueco) : '';
    return `<strong>No conecta</strong>${hueco ? ` · ${hueco}` : ''}, así que <strong>este tramo no guía</strong>. Toca <strong>Encajar</strong> o gíralo ${f.hueco && f.hueco.giroGrados > 0 ? `${fmtNum(f.hueco.giroGrados, 0)}°` : '±15°'}.`;
  }
  if (primero.tipo === 'curva-cerrada') return `<strong>${escapar(textoChipFallo(primero))}</strong> (mínimo <strong>${fmtNum(RADIO_MIN_M)} m</strong>), así que <strong>este tramo no guía</strong>. Sube el radio.`;
  if (primero.tipo === 'pendiente-excesiva') {
    const lim = primero.cifra?.unidad === '°' ? `${fmtNum(primero.cifra.limite)}°` : `${fmtNum(PENDIENTE_MAX_PCT)} %`;
    return `<strong>${escapar(textoChipFallo(primero))}</strong> (máximo <strong>${lim}</strong>), así que <strong>este tramo no guía</strong>. Baja el desnivel o alarga el avance.`;
  }
  return `<strong>${escapar(primero.motivo)}</strong>: este tramo no guía.`;
}

/** El HTML de la hoja: vacía (V1), colocando (V2), con aviso (V3) o quitar (V8). Vacío si no hay hoja que mostrar (vía armada sin herramienta). */
export function htmlHojaVia(v: VistaModoVia): string {
  if (v.estado === 'vacio') {
    return `<h3>Arma la vía de tu tren</h3>
      <p class="bl-vista__ayuda">Elige <strong>Recto</strong>, <strong>Curva</strong> o <strong>Pendiente</strong> y tócalo en el suelo; cada tramo encaja en el extremo libre del anterior. O dibújala con <strong>Trazo</strong>.</p>`;
  }
  if (v.herramienta === 'trazo' && v.trazo) return htmlHojaTrazo(v.trazo);
  if (v.herramienta === 'quitar') {
    const m = v.marcado;
    const texto = m ? `Quitar ${escapar(m.nombre)} · la vía queda ${m.libresDespues === 0 ? 'cerrada' : `abierta en ${m.libresDespues} extremo${m.libresDespues === 1 ? '' : 's'}`}` : 'Quitar un tramo';
    return `<h3 data-prueba="hoja-via-titulo">${texto}</h3>
      <p class="bl-vista__ayuda">${m ? 'Un toque más lo quita. Deshacer lo devuelve.' : 'Toca un tramo de la vía para marcarlo.'}</p>
      <div class="bl-vista__botones"><button type="button" class="bl-boton bl-boton--primario bl-via-quitar" data-via="quitar" data-prueba="via-quitar-confirmar" ${m ? '' : 'disabled'}>Quitar</button></div>`;
  }
  const f = v.fantasma;
  const t = v.herramienta;
  if (!f || !t || t === 'trazo') return '';
  const o = v.opciones;
  const detalle = t === 'curva' ? `${o.anguloGrados}° ${o.ladoCurva === 1 ? 'a la izquierda' : 'a la derecha'}` : t === 'recto' ? `${fmtNum(o.largoRectoM)} m` : `${o.desnivelM >= 0 ? 'sube' : 'baja'} ${fmtNum(Math.abs(o.desnivelM), 2)} m`;
  const aviso = lineaAvisoFantasma(f);
  const filas = v.despues ? (Object.keys(v.antes) as (keyof CifrasVia)[]).map((k) => filaCifra(k, v.antes[k], v.despues![k])).join('') : '';
  const giro = v.giroGrados ? ` · girado ${v.giroGrados > 0 ? '+' : '−'}${Math.abs(v.giroGrados)}°` : '';
  return `<h3 data-prueba="hoja-via-titulo">${NOMBRE_TRAMO[t]} · ${detalle}${giro} · <span class="bl-via-hoja__donde">${f.encaja ? 'Si la colocas aquí' : 'Suelto'}</span> <span class="bl-vista__etiqueta">vista previa ≈</span></h3>
    <div class="bl-via-forma" ${aviso && f.fallos[0]?.tipo === 'no-conecta' ? 'data-oculta="si"' : ''}>${controlesForma(t, o)}</div>
    ${aviso ? `<p class="bl-via-aviso" data-prueba="via-aviso">${aviso}</p>` : ''}
    <div class="bl-vista__cuerpo"><table><thead><tr><th></th><th>antes</th><th></th><th>después</th></tr></thead><tbody>${filas}</tbody></table></div>
    <div class="bl-vista__botones bl-via-pie">
      <button type="button" class="bl-boton" data-via="girar-menos" data-prueba="via-girar-menos" title="Girar −15°">−15°</button>
      <button type="button" class="bl-boton" data-via="girar-mas" data-prueba="via-girar-mas" title="Girar +15° (R)">+15°</button>
      ${aviso && v.libres > 0 ? '<button type="button" class="bl-boton" data-via="encajar" data-prueba="via-encajar" title="Lleva el tramo al extremo libre más cercano">Encajar</button>' : ''}
      <button type="button" class="bl-boton bl-boton--primario" data-via="colocar" data-prueba="via-colocar" title="Colocar (Intro)">Colocar</button>
    </div>`;
}

/** La línea de aviso de un trazo que no guía (V5): cuántos segmentos y qué punto mover en cada uno; los demás fallos del tramo con su cifra. */
export function lineaAvisoTrazo(a: AnalisisTrazo): string {
  if (a.fallos.length === 0) return '';
  const partes = a.marcas.map((m) => textoMarca(m));
  for (const f of a.fallos) {
    if ((f.tipo === 'curva-cerrada' || f.tipo === 'pendiente-excesiva') && f.cifra?.unidad !== '°' && a.marcas.some((m) => m.tipo === f.tipo)) continue;
    partes.push(`${escapar(textoChipFallo(f))}${f.tipo === 'no-conecta' ? ': lleva el primer o el último punto a un extremo libre' : f.tipo === 'forma-invalida' ? `: ${escapar(f.motivo.replace(/^forma no válida: /, ''))}` : ''}.`);
  }
  const n = new Set(a.marcas.flatMap((m) => Array.from({ length: m.hastaPunto - m.desdePunto }, (_, k) => m.desdePunto + k))).size;
  // F9 (BL-T9-VIA, guía por segmento): si los demás segmentos guían, se dice; el tren se para antes de los que no.
  if (a.guiaEnParte && n > 0) return `<strong>El trazo no guía</strong> en ${n} segmento${n === 1 ? '' : 's'} fuera de medida; el resto guía y el tren se para antes. ${partes.join(' ')}`;
  const cuantos = n > 0 ? ` (${n} segmento${n === 1 ? '' : 's'} fuera de medida)` : '';
  return `<strong>El trazo no guía</strong>${cuantos}. ${partes.join(' ')}`;
}

/** La hoja «Trazo libre · N puntos» (`ModoVia.md` V4 y V5): ayuda, cifras con unidad, el punto elegido con sus pasos y el pie «+ Punto» · «Quitar punto» · «Listo». */
export function htmlHojaTrazo(t: VistaTrazo): string {
  const aviso = t.analisis ? lineaAvisoTrazo(t.analisis) : '';
  const peor = (c: Cifra, limite: number, menor: boolean) => (c.valor !== null && (menor ? c.valor < limite - 1e-3 : c.valor > limite + 1e-3) ? ' bl-peor' : '');
  const cifras = [
    htmlCifra(t.cifras.largo, { clase: 'bl-stats__fila' }),
    htmlCifra(t.cifras.puntos, { clase: 'bl-stats__fila' }),
    htmlCifra(t.cifras.radioMin, { clase: `bl-stats__fila${peor(t.cifras.radioMin, RADIO_MIN_M, true)}` }),
    htmlCifra(t.cifras.pendienteMax, { clase: `bl-stats__fila${peor(t.cifras.pendienteMax, PENDIENTE_MAX_PCT, false)}` }),
  ].join('');
  const paso = (campo: string, texto: string, valor: string, titulo: string) =>
    `<div class="bl-via-paso" data-campo="${campo}"><span class="bl-via-paso__rotulo">${texto}</span>
      <button type="button" class="bl-boton bl-via-paso__menos" data-via="punto-${campo}-menos" data-prueba="via-punto-${campo}-menos" aria-label="${texto}: menos" title="${titulo}">−</button>
      <span class="bl-via-paso__valor" data-prueba="via-punto-${campo}">${valor}</span>
      <button type="button" class="bl-boton bl-via-paso__mas" data-via="punto-${campo}-mas" data-prueba="via-punto-${campo}-mas" aria-label="${texto}: más" title="${titulo}">+</button></div>`;
  const e = t.elegido;
  const punto = e
    ? `<div class="bl-via-forma bl-via-punto-elegido" data-prueba="via-punto-elegido"><span class="bl-via-paso__rotulo"><strong>Punto ${e.numero}</strong></span>
      ${paso('altura', 'Altura', `${fmtNum(e.alturaM, 2)} <span class="bl-cifra__unidad">m</span>`, 'Sube o baja el punto 0,25 m')}
      ${paso('lado', 'Lado', '0,5 <span class="bl-cifra__unidad">m</span>', 'Lo mueve 0,5 m a la izquierda (+) o a la derecha (−) del trazo')}
      ${paso('avance', 'Avance', '0,5 <span class="bl-cifra__unidad">m</span>', 'Lo mueve 0,5 m hacia adelante (+) o hacia atrás (−) del trazo')}</div>`
    : '';
  const ayuda = t.puntos === 0 ? 'Toca el suelo para sumar un punto; arrastra uno para moverlo. Empieza en un extremo libre para unirlo a la vía.' : 'Toca el suelo para sumar un punto; arrastra uno para moverlo. Termina en un extremo libre para unirlo.';
  return `<h3 data-prueba="hoja-via-titulo">Trazo libre · ${t.puntos} punto${t.puntos === 1 ? '' : 's'}</h3>
    <p class="bl-vista__ayuda">${ayuda}</p>
    ${aviso ? `<p class="bl-via-aviso" data-prueba="via-aviso">${aviso}</p>` : ''}
    ${punto}
    <div class="bl-via-trazo-cifras" data-prueba="via-trazo-cifras">${cifras}</div>
    <div class="bl-vista__botones bl-via-pie">
      <button type="button" class="bl-boton" data-via="punto-mas" data-prueba="via-punto-mas" title="Suma un punto más allá del último (N)">+ Punto</button>
      <button type="button" class="bl-boton" data-via="punto-quitar" data-prueba="via-punto-quitar" title="Quita el punto elegido, o el último (Supr)" ${t.activo ? '' : 'disabled'}>Quitar punto</button>
      <button type="button" class="bl-boton bl-boton--primario" data-via="trazo-listo" data-prueba="via-trazo-listo" title="Deja el trazo como está; el siguiente punto empieza otro (Intro)" ${t.activo ? '' : 'disabled'}>Listo</button>
    </div>`;
}

/** El resumen de la vía en una línea (hoja asomada del teléfono): «Vía · 8 tramos · 37,1 m · cerrada ✓». */
export function resumenVia(v: Pick<VistaModoVia, 'tramos' | 'libres' | 'fallos' | 'cerrada' | 'antes'>): string {
  if (v.tramos === 0) return 'sin tramos';
  const largo = `${formatear(v.antes.largo.valor, 1)} m`;
  const estado = v.cerrada ? 'cerrada ✓' : v.fallos.length ? `${new Set(v.fallos.map((f) => f.tramo)).size} no guía${new Set(v.fallos.map((f) => f.tramo)).size === 1 ? '' : 'n'}` : `abierta · ${v.libres} extremos`;
  return `${v.tramos} tramo${v.tramos === 1 ? '' : 's'} · ${largo} · ${estado}`;
}

/** El cuerpo del panel de stats de la vía: Vía, Radio mín., Pendiente máx. y Tramos, cada una con qué la mueve. */
export function htmlStatsVia(v: VistaModoVia): string {
  return (Object.values(v.antes) as Cifra[]).map((c) => htmlCifra(c, { clase: 'bl-stats__fila', conInfo: true })).join('');
}

/** El texto del aviso de D-78 y D-178: cuántos mecanismos quedan rígidos en esta prueba y qué hacer. `porSoltar`: son de un plano de antes. Vacío si ninguno. */
export function textoAvisoRigidos(n: number, porSoltar = false): string {
  if (n <= 0) return '';
  const quedan = `${n} mecanismo${n === 1 ? '' : 's'} queda${n === 1 ? '' : 'n'} rígido${n === 1 ? '' : 's'} en esta prueba`;
  return porSoltar ? `${quedan}: el plano es de antes. En el taller, Más → Soltar los mecanismos.` : `${quedan}. En el taller, toca la pieza para ver por qué.`;
}

/** Un chip sobre la escena: texto, punto del mundo y clase (no guía, encaja, pendiente). */
export interface ChipVia {
  texto: string;
  punto: [number, number, number];
  clase: 'no-guia' | 'encaja' | 'pendiente';
}

export interface AccionesModoVia {
  /** Un botón de la hoja o de la paleta, por su `data-via` o `data-tramo`. */
  boton(nombre: string): void;
  salir(): void;
  probar(): void;
  entrar(): void;
  /** F8 (cierre de la tanda 4): «Vagones» abre o cierra la hoja «Poner en la vía» del convoy (`src/ui/convoy.ts`). */
  tren?(): void;
  /** F12 (BL-T12-MODO): con la bandera `f12`, tocar la pestaña «Objetos» (o «Vía») del taller del mundo. Lo engancha el cierre de F12. */
  pestana?(p: PestanaMundo): void;
}

export interface OpcionesModoViaUI {
  /** F12 (BL-T12-MODO): la bandera `f12` (`f12Encendida`, la lee el arranque, no este módulo; encendida salvo con `?f12=0`). Apagada: todo como antes de F12. */
  f12?: boolean;
}

/** El modo «Vía» en el DOM. Se monta una vez; `mostrar` lo abre o lo cierra y `pintar` cambia el contenido. */
export class ModoViaUI {
  private paleta: HTMLElement;
  private hoja: HTMLElement;
  private stats: HTMLElement;
  private chips: HTMLElement;
  private barra: HTMLElement;
  private botonEntrar: HTMLButtonElement;
  private botonHud: HTMLButtonElement | null;
  private avisoRigidos: HTMLElement;
  private chipsActuales: ChipVia[] = [];
  private puntos: HTMLElement;
  private puntosActuales: { punto: [number, number, number] }[] = [];
  private firmaHoja = '';
  private cifrasTren: Cifra[] = [];
  private ultimaVista: VistaModoVia | null = null;
  abierto = false;

  constructor(
    private readonly raiz: HTMLElement,
    private readonly acciones: AccionesModoVia,
    private readonly opciones: OpcionesModoViaUI = {},
  ) {
    const f12 = !!opciones.f12;
    const barra = raiz.querySelector<HTMLElement>('.bl-barra')!;
    this.barra = barra;
    // «Vía» en la barra del taller, junto a Planos (mismo botón; ícono de dos rieles con traviesas).
    // F12 (BL-T12-MODO): con `f12` el mismo botón se llama «Mundo» (sigue en 12 entradas) y abre el taller del mundo con las pestañas Vía · Objetos.
    barra.querySelector('[data-accion="planos"]')!.insertAdjacentHTML('beforebegin', htmlBotonMundo(f12));
    // BL-VR-11: el botón pasa al menú «Más» de arriba (primer nivel de vuelta a 12); con la tecla V sigue igual.
    if (typeof document !== 'undefined' && document.body) ordenarMenuMasArriba(document);
    barra.querySelector('.bl-marca')!.insertAdjacentHTML(
      'beforebegin',
      `<button type="button" class="bl-boton bl-via-volver" data-via-barra="salir" data-prueba="via-volver" hidden aria-label="Volver al taller" title="Volver al taller (V)">◀</button>`,
    );
    barra.querySelector('[data-accion="probar"]')!.insertAdjacentHTML(
      'afterend',
      `<button type="button" class="bl-boton bl-boton--primario bl-via-probar" data-via-barra="probar" data-prueba="via-probar" hidden title="Probar en la vía: el tren sale del principio de la vía">Probar<span class="bl-via-probar__largo"> en la vía</span> ▶</button>`,
    );
    barra.querySelector('[data-via-barra="probar"]')!.insertAdjacentHTML(
      'beforebegin',
      `<button type="button" class="bl-boton bl-via-vagones" data-via-barra="tren" data-prueba="via-vagones" hidden title="Vagones: engancha creaciones guardadas detrás de la tuya" aria-label="Vagones: engancha creaciones guardadas detrás de la tuya">Vagones</button>`,
    );
    this.botonEntrar = barra.querySelector('[data-via-barra="entrar"]')!;
    barra.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-via-barra]');
      if (!b) return;
      const a = b.dataset.viaBarra;
      if (a === 'entrar') this.acciones.entrar();
      else if (a === 'salir') this.acciones.salir();
      else if (a === 'probar') this.acciones.probar();
      else if (a === 'tren') this.acciones.tren?.();
    });
    // El botón Vía también en el HUD de la prueba (BL-P6: entrar desde la prueba).
    const filaHud = raiz.querySelector<HTMLElement>('.bl-hud__fila');
    filaHud?.querySelector('[data-accion="reiniciar"]')?.insertAdjacentHTML(
      'beforebegin',
      `<button type="button" class="bl-boton bl-hud__boton bl-via-hud" data-prueba="hud-via" title="Vía: vuelve a armar la vía (V)" aria-label="Vía"><span class="bl-via-icono" aria-hidden="true">☷</span></button>`,
    );
    this.botonHud = raiz.querySelector('[data-prueba="hud-via"]');
    this.botonHud?.addEventListener('click', () => this.acciones.entrar());
    // D-78: el aviso de mecanismos rígidos, bajo la fila del HUD.
    filaHud?.insertAdjacentHTML('afterend', `<p class="bl-aviso-rigidos" data-prueba="aviso-rigidos" role="status" hidden></p>`);
    this.avisoRigidos = raiz.querySelector('[data-prueba="aviso-rigidos"]')!;

    const paletaTaller = raiz.querySelector<HTMLElement>('.bl-paleta')!;
    paletaTaller.insertAdjacentHTML(
      'afterend',
      `<nav class="bl-paleta bl-paleta--via" data-prueba="paleta-via" aria-label="Tramos de vía" hidden>${f12 ? htmlPestanasMundo('via') : ''}${htmlPaletaVia()}</nav>`,
    );
    this.paleta = raiz.querySelector('.bl-paleta--via')!;
    this.paleta.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-pestana-mundo]');
      if (b && b.dataset.pestanaMundo !== 'via') this.acciones.pestana?.(b.dataset.pestanaMundo as PestanaMundo);
    });
    const hojas = raiz.querySelector<HTMLElement>('.bl-hojas')!;
    hojas.insertAdjacentHTML(
      'afterbegin',
      `<section class="bl-vista bl-hoja bl-hoja--via" data-prueba="hoja-via" hidden aria-live="polite"></section>
       <aside class="bl-stats bl-stats--via" data-prueba="stats-via" aria-label="Stats de la vía" hidden>
         <button type="button" class="bl-stats__titulo" aria-expanded="true"><span class="bl-stats__nombre">Vía y tren</span><span class="bl-stats__corto">Vía</span> <span class="bl-stats__resumen" data-prueba="resumen-via"></span> <span class="bl-stats__flecha">▾</span></button>
         <div class="bl-stats__cuerpo"></div>
       </aside>`,
    );
    this.hoja = raiz.querySelector('.bl-hoja--via')!;
    this.stats = raiz.querySelector('.bl-stats--via')!;
    this.stats.querySelector('.bl-stats__titulo')!.addEventListener('click', () => {
      const plegado = this.stats.classList.toggle('bl-stats--plegado');
      this.stats.querySelector('.bl-stats__titulo')!.setAttribute('aria-expanded', String(!plegado));
    });
    this.chips = document.createElement('div');
    this.chips.className = 'bl-via-chips';
    this.chips.dataset.prueba = 'via-chips';
    this.chips.hidden = true;
    raiz.appendChild(this.chips);
    // Los puntos del trazo (F8 tanda 4): discos numerados sobre la escena. No reciben el puntero: el toque y el arrastre los ve `ModoVia` por distancia en pantalla.
    this.puntos = document.createElement('div');
    this.puntos.className = 'bl-via-puntos';
    this.puntos.dataset.prueba = 'via-puntos';
    this.puntos.setAttribute('aria-hidden', 'true');
    this.chips.before(this.puntos);

    const alClic = (e: Event) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
      if (!b || b.disabled) return;
      const nombre = b.dataset.via ?? (b.dataset.tramo ? `elegir-${b.dataset.tramo}` : '');
      if (nombre) this.acciones.boton(nombre);
    };
    this.paleta.addEventListener('click', alClic);
    this.hoja.addEventListener('click', alClic);
    // Tocar la paleta o la hoja no gira la cámara ni coloca nada debajo.
    for (const e of [this.paleta, this.hoja, this.stats]) e.addEventListener('pointerdown', (ev) => ev.stopPropagation());
  }

  /** Abre o cierra el modo: esconde lo del taller (paleta, hoja, stats, Lógica, Planos, Probar) y muestra lo de la vía. */
  mostrar(si: boolean): void {
    this.abierto = si;
    if (si) {
      document.body.dataset.modo = 'via';
      if (this.opciones.f12) document.body.dataset.pestana = 'via';
    } else {
      delete document.body.dataset.modo;
      delete document.body.dataset.state;
      if (this.opciones.f12) delete document.body.dataset.pestana;
    }
    this.paleta.hidden = !si;
    this.hoja.hidden = !si;
    this.stats.hidden = !si;
    this.chips.hidden = !si;
    this.puntos.hidden = !si;
    const modo = this.barra.querySelector<HTMLElement>('.bl-modo')!;
    modo.classList.toggle('bl-modo--via', si);
    if (si) modo.textContent = this.opciones.f12 ? 'Mundo' : 'Vía';
    // F9 (cierre de la tanda 3): se sale del modo Vía con «◀ Taller» de la interfaz (o Esc), igual que de la prueba y de Lógica: el «◀» propio queda escondido.
    this.barra.querySelector<HTMLElement>('[data-via-barra="salir"]')!.hidden = true;
    this.barra.querySelector<HTMLElement>('[data-via-barra="probar"]')!.hidden = !si;
    this.barra.querySelector<HTMLElement>('[data-via-barra="tren"]')!.hidden = !si;
    this.botonEntrar.setAttribute('aria-pressed', String(si));
    // BL-T12-ARREGLOS (BL-F12-VIVO 3): la paleta y los stats del taller por su marca, no «el primero que no es de la vía»: con `?f12`, la tarjeta
    // «Escenario» va antes en el DOM y se volvía a mostrar al salir del mundo (quedaba abierta en la prueba, detrás del HUD).
    for (const sel of ['.bl-paleta:not(.bl-paleta--via):not(.bl-paleta--objetos)', '.bl-stats[data-prueba="panel-stats"]', '[data-accion="probar"]', '[data-accion="logica"]', '[data-accion="planos"]', '[data-via-barra="entrar"]']) {
      const e = this.raiz.querySelector<HTMLElement>(sel);
      if (e) e.hidden = si;
    }
    // La vista previa del taller se cierra (el taller queda quieto); la del modo Vía es la hoja de arriba.
    const vistaTaller = this.raiz.querySelector<HTMLElement>('.bl-vista:not(.bl-hoja--via)');
    if (vistaTaller && si) vistaTaller.hidden = true;
    if (!si) {
      this.chips.innerHTML = '';
      this.fijarPuntos([], null);
    }
  }

  /** El botón «Vía» (o «Mundo») vive en «Más», en el taller y en la prueba (F19). El del HUD queda para el teléfono, que en la prueba esconde la barra con «Más» (`marchas.css`). */
  fijarModoJuego(modo: 'taller' | 'manejo'): void {
    if (!this.abierto) this.botonEntrar.hidden = false;
    if (modo !== 'manejo') this.mostrarAvisoRigidos(0);
  }

  /** Pinta la hoja, la paleta y los stats a partir de la foto del editor. */
  pintar(v: VistaModoVia): void {
    if (!this.abierto) return;
    document.body.dataset.state = v.estado;
    for (const b of this.paleta.querySelectorAll<HTMLElement>('[data-tramo]')) {
      b.setAttribute('aria-pressed', String(b.dataset.tramo === v.herramienta));
      b.classList.toggle('bl-herramienta--activa', b.dataset.tramo === v.herramienta);
    }
    this.paleta.querySelector<HTMLButtonElement>('[data-via="deshacer"]')!.disabled = !v.puedeDeshacer;
    this.paleta.querySelector<HTMLButtonElement>('[data-via="rehacer"]')!.disabled = !v.puedeRehacer;
    const html = htmlHojaVia(v);
    // Rehacer el HTML solo si cambió: así un botón bajo el dedo no se reemplaza a mitad del toque.
    if (html !== this.firmaHoja) {
      this.firmaHoja = html;
      this.hoja.innerHTML = html;
    }
    this.hoja.hidden = !html;
    this.hoja.dataset.tramo = v.herramienta && v.herramienta !== 'quitar' ? v.herramienta : '';
    if (!this.hoja.dataset.tramo) delete this.hoja.dataset.tramo;
    this.hoja.dataset.herramienta = v.herramienta ?? '';
    this.hoja.classList.toggle('bl-hoja--aviso', v.estado === 'aviso');
    this.hoja.classList.toggle('bl-hoja--vacia', v.estado === 'vacio');
    this.hoja.classList.toggle('bl-vista--invalida', false);
    this.stats.hidden = v.tramos === 0;
    this.stats.querySelector<HTMLElement>('[data-prueba="resumen-via"]')!.textContent = resumenVia(v);
    this.ultimaVista = v;
    this.stats.querySelector<HTMLElement>('.bl-stats__cuerpo')!.innerHTML = htmlStatsVia(v) + this.cifrasTren.map((c) => htmlCifra(c, { clase: 'bl-stats__fila', conInfo: true })).join('');
  }

  /** BL-T8-CIERRE (`TrenEnVia.md` T8): «Masa del tren» y «Sube hasta» al final de las stats «Vía y tren» (vacío si la creación no es un tren). */
  fijarCifrasTren(cifras: Cifra[]): void {
    this.cifrasTren = cifras;
    if (this.ultimaVista) this.pintar(this.ultimaVista);
  }

  /** Los chips sobre la escena (tramos que no guían, «Encaja ✓», pendientes). */
  fijarChips(chips: ChipVia[]): void {
    this.chipsActuales = chips;
    this.chips.innerHTML = chips.map((c, i) => `<span class="bl-via-chip bl-via-chip--${c.clase}" data-chip="${i}" data-prueba="chip-${c.clase}">${escapar(c.texto)}</span>`).join('');
  }

  /** Los puntos del trazo (numerados; el elegido con anillo) y el fantasma del siguiente bajo el puntero (`ModoVia.md` V4). */
  fijarPuntos(puntos: readonly PuntoTrazo[], fantasma: [number, number, number] | null): void {
    this.puntosActuales = [...puntos.map((p) => ({ punto: p.posicion })), ...(fantasma ? [{ punto: fantasma }] : [])];
    this.puntos.innerHTML =
      puntos
        .map(
          (p) =>
            `<span class="bl-via-punto${p.elegido ? ' bl-via-punto--elegido' : ''}${p.activo ? '' : ' bl-via-punto--otro'}" data-prueba="via-punto" data-numero="${p.numero}" data-tramo="${escapar(p.tramo ?? '')}"${p.elegido ? ' data-elegido="si"' : ''}><span class="bl-via-punto__numero">${p.numero}</span></span>`,
        )
        .join('') + (fantasma ? '<span class="bl-via-punto bl-via-punto--fantasma" data-prueba="via-punto-fantasma"></span>' : '');
  }

  /** Mueve los chips a su lugar en pantalla (cada cuadro: la cámara se mueve). `aPantalla` da px del documento. */
  moverChips(aPantalla: (p: [number, number, number]) => { x: number; y: number }): void {
    if (!this.abierto) return;
    const r = this.raiz.getBoundingClientRect();
    const ps = this.puntos.children;
    this.puntosActuales.forEach((c, i) => {
      const e = ps[i] as HTMLElement | undefined;
      if (!e) return;
      const p = aPantalla(c.punto);
      e.style.transform = `translate(${Math.round(p.x - r.left)}px, ${Math.round(p.y - r.top)}px) translate(-50%, -50%)`;
    });
    const els = this.chips.children;
    this.chipsActuales.forEach((c, i) => {
      const e = els[i] as HTMLElement | undefined;
      if (!e) return;
      const p = aPantalla(c.punto);
      e.style.transform = `translate(${Math.round(p.x - r.left)}px, ${Math.round(p.y - r.top)}px) translate(-50%, -100%)`;
    });
  }

  /** El aviso de D-78 en el HUD de la prueba: `n` mecanismos rígidos (0 lo esconde). */
  mostrarAvisoRigidos(n: number, porSoltar = false): void {
    const t = textoAvisoRigidos(n, porSoltar);
    this.avisoRigidos.textContent = t;
    this.avisoRigidos.hidden = !t;
  }
}
