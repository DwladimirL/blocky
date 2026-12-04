// Nodo `editor-construccion` (F5, D-37, D-38): lo puro del modo Texto del editor de lógica. Partir una línea en trozos para resaltarla, señalar un error
// (`ErrorTexto` con `largo`) y aplicar su reemplazo, la línea de estado, y los ejemplos de la ayuda armados con las piezas del vehículo actual.
// Nada de esto ejecuta el texto: solo lo parte con el analizador léxico del lenguaje (`src/logica/lenguaje/lexico.ts`). Puro: se prueba en Node.
import type { ErrorTexto, LogicaVehiculo, ResultadoTexto, UnidadLogica } from '../../contratos/logica';
import type { GrafoVehiculo } from '../../contratos/vehiculo';
import { bloquesATexto, nombreATexto, numeroATexto, textoABloques } from '../../logica/lenguaje';
import type { ModeloVehiculo } from '../../vehiculo/modelo';
import { lexLinea } from '../../logica/lenguaje/lexico';
import { esReservada, UNIDAD_POR_PALABRA } from '../../logica/lenguaje/palabras';
import type { BuscarDef } from '../../vehiculo/geometria';
import { acotar, contextoCambios } from './cambios';
import { listarReglas } from './regla';

// ——— Resaltado ———

/** La clase de un trozo de línea: palabra del lenguaje, cifra con su unidad, nombre de pieza o de modo, comentario, símbolo, hueco `???` o el resto. */
export type ClaseTrozo = 'palabra' | 'numero' | 'nombre' | 'comentario' | 'simbolo' | 'falta' | 'plano';

export interface Trozo {
  texto: string;
  clase: ClaseTrozo;
}

/**
 * La línea partida en trozos que, juntos, dan la línea exacta (espacios incluidos). El jugador ve su propio texto: quien pinta pone cada trozo con
 * `textContent`, nunca como HTML. Si la línea tiene un carácter que el lenguaje no lee, desde ahí todo va `plano` (el error lo dice aparte).
 */
export function trozosDeLinea(linea: string): Trozo[] {
  const lx = lexLinea(linea);
  const trozos: Trozo[] = [];
  let i = 0;
  const poner = (hasta: number, clase: ClaseTrozo) => {
    if (hasta <= i) return;
    const texto = linea.slice(i, hasta);
    const ultimo = trozos[trozos.length - 1];
    if (ultimo && ultimo.clase === clase) ultimo.texto += texto;
    else trozos.push({ texto, clase });
    i = hasta;
  };
  let anteriorNumero = false;
  for (const t of lx.toks) {
    if (t.tipo === 'fin') break;
    const desde = t.columna - 1;
    const hasta = t.fin - 1;
    poner(desde, 'plano');
    let clase: ClaseTrozo;
    if (t.tipo === 'num') clase = 'numero';
    else if (t.tipo === 'str') clase = 'nombre';
    else if (t.tipo === 'falta') clase = 'falta';
    else if (t.tipo === 'sim') clase = anteriorNumero && (t.n === '°' || t.n === '%') ? 'numero' : 'simbolo';
    else if (anteriorNumero && UNIDAD_POR_PALABRA[t.n] !== undefined) clase = 'numero';
    else clase = esReservada(t.n) ? 'palabra' : 'nombre';
    // El espacio entre el número y su unidad va con la cifra («200 km/h» es un solo trozo).
    const ultimo = trozos[trozos.length - 1];
    if (clase === 'numero' && anteriorNumero && ultimo?.clase === 'plano' && /^\s+$/.test(ultimo.texto) && trozos[trozos.length - 2]?.clase === 'numero') {
      trozos.pop();
      i -= ultimo.texto.length;
    }
    poner(hasta, clase);
    anteriorNumero = t.tipo === 'num';
  }
  if (lx.error) {
    poner(linea.length, 'plano');
    return trozos;
  }
  if (lx.comentario !== null) {
    const almohadilla = linea.indexOf('#', i);
    if (almohadilla >= 0) {
      poner(almohadilla, 'plano');
      poner(linea.length, 'comentario');
    }
  }
  poner(linea.length, 'plano');
  return trozos;
}

// ——— Errores ———

/** El tramo de la línea (índices desde 0, `hasta` exclusivo) que se subraya: el `largo` del error o, si señala un lugar (largo 0 o sin largo), la palabra de antes. */
export function tramoDeError(linea: string, e: Pick<ErrorTexto, 'columna' | 'largo'>): { desde: number; hasta: number } {
  const i = Math.max(0, Math.min(linea.length, e.columna - 1));
  if (e.largo && e.largo > 0) return { desde: i, hasta: Math.min(linea.length, i + e.largo) };
  let j = i;
  while (j > 0 && /\s/.test(linea[j - 1] as string)) j--;
  let k = j;
  while (k > 0 && !/\s/.test(linea[k - 1] as string)) k--;
  if (k < j) return { desde: k, hasta: j };
  return { desde: i, hasta: Math.min(linea.length, i + 1) };
}

/** El texto con el reemplazo del error aplicado (solo ese trozo), y dónde queda el cursor (índice en el texto, desde 0). Sin `reemplazo`, el texto no cambia. */
export function aplicarReemplazo(texto: string, e: ErrorTexto): { texto: string; cursor: number } {
  const lineas = texto.split('\n');
  const l = lineas[e.linea - 1];
  const antes = lineas.slice(0, e.linea - 1).reduce((n, x) => n + x.length + 1, 0);
  if (e.reemplazo === undefined || l === undefined) return { texto, cursor: antes };
  const i = Math.max(0, Math.min(l.length, e.columna - 1));
  const f = Math.min(l.length, i + Math.max(0, e.largo ?? 0));
  lineas[e.linea - 1] = l.slice(0, i) + e.reemplazo + l.slice(f);
  return { texto: lineas.join('\n'), cursor: antes + i + e.reemplazo.length };
}

/** Cómo se lee el trozo ya cambiado, para el botón «Usar «…»»: el reemplazo y, si solo se inserta (una unidad tras un número), la palabra de antes. */
export function etiquetaReemplazo(texto: string, e: ErrorTexto): string | null {
  if (e.reemplazo === undefined) return null;
  if ((e.largo ?? 0) > 0) return e.reemplazo.trim();
  const l = texto.split('\n')[e.linea - 1] ?? '';
  const { desde, hasta } = tramoDeError(l, { columna: e.columna, largo: 0 });
  const previo = hasta === e.columna - 1 ? l.slice(desde, hasta) : '';
  return (previo + e.reemplazo).trim();
}

/** «Línea 5, columna 20.» y el mensaje, con la sugerencia si la hay. */
export function textoDeError(e: ErrorTexto): { donde: string; mensaje: string } {
  return { donde: `Línea ${e.linea}, columna ${e.columna}.`, mensaje: e.sugerencia ? `${e.mensaje} ${e.sugerencia}` : e.mensaje };
}

// ——— Estado ———

const plural = (n: number, s: string, p = `${s}s`) => `${n} ${n === 1 ? s : p}`;

/** Cuántas reglas tiene una lógica (cada salida es una regla). */
export const contarReglas = (l: LogicaVehiculo | null): number => listarReglas(l).length;

export interface EstadoTexto {
  /** Lo que dice la línea de estado. */
  texto: string;
  tono: 'bien' | 'aviso' | 'vacio';
  /** Si «Aplicar» guarda algo: el texto se traduce sin errores y es distinto de lo que corre. */
  aplicable: boolean;
  /** El texto tiene `???` (huecos del modo Botones). */
  conHuecos: boolean;
}

/**
 * La línea de estado del modo Texto (`EditorLogica.md` L6–L8): «✓ 2 reglas · corre esta versión», «! 1 error · corre la versión anterior (2 reglas)»,
 * «Sin aplicar · corre la versión anterior (2 reglas)» o «Sin reglas · nada corre». `cambiado`: el borrador ya no es el texto de la lógica que corre.
 */
export function estadoTexto(borrador: string, r: ResultadoTexto, corre: LogicaVehiculo | null, cambiado: boolean): EstadoTexto {
  const conHuecos = /\?\?\?/.test(borrador);
  const n = contarReglas(corre);
  const anterior = n === 0 ? 'nada corre todavía' : `corre la versión anterior (${plural(n, 'regla')})`;
  if (!r.ok) {
    const huecos = conHuecos ? ' · completa los ???' : '';
    return { texto: `! ${plural(r.errores.length, 'error', 'errores')}${huecos} · ${anterior}`, tono: 'aviso', aplicable: false, conHuecos };
  }
  const reglas = contarReglas(r.logica);
  if (!cambiado) {
    if (reglas === 0) return { texto: 'Sin reglas · nada corre', tono: 'vacio', aplicable: false, conHuecos };
    return { texto: `✓ ${plural(reglas, 'regla')} · corre esta versión`, tono: 'bien', aplicable: false, conHuecos };
  }
  return { texto: `Sin aplicar (${plural(reglas, 'regla')}) · ${anterior}`, tono: 'aviso', aplicable: true, conHuecos };
}

// ——— Ejemplos de la ayuda ———

export interface EjemploTexto {
  id: 'aleron' | 'secuencia' | 'modos';
  titulo: string;
  /** Qué hace, en una frase. */
  descripcion: string;
  /** Los modos que el ejemplo necesita (se suman a la línea «modos:» que ya haya). */
  modos: string[];
  /** Las reglas, una por línea, con los nombres de las piezas de este vehículo (o `???` donde falta una). */
  lineas: string[];
  /** Qué pieza le falta a este vehículo para que el ejemplo corra, o null. */
  falta: string | null;
}

const conUnidad = (v: number, u: UnidadLogica): string => `${numeroATexto(v)}${u === '°' ? '°' : u ? ` ${u}` : ''}`;

/**
 * Los tres ejemplos de la ayuda (`F5-criterios` 6: alerón, secuencia del brazo y uno con modos), escritos con las piezas del vehículo actual: el primer
 * actuador hace de alerón, los tres primeros de brazo y la primera pieza que recibe órdenes de motor. Ninguna pieza se trata como caso especial.
 */
export function ejemplosTexto(grafo: GrafoVehiculo, def: BuscarDef): EjemploTexto[] {
  const c = contextoCambios(grafo, def, []);
  const actuadores = c.piezas.filter((p) => p.actuador);
  const bisagras = actuadores.filter((p) => c.actuador(p.uid)?.unidad === '°');
  // La pieza de «potencia»: la que acelera y recibe menos órdenes distintas (un motor antes que una rueda, que además frena y gira).
  const conOrdenes = c.piezas.filter((p) => p.ordenes.includes('acelerar')).sort((a, b) => a.ordenes.length - b.ordenes.length);
  const nombre = (p: { nombre: string } | undefined) => (p ? nombreATexto(p.nombre) : '???');
  /** Un objetivo dentro del recorrido: en grados, `grados` acotado; en metros, la fracción `f` del recorrido. */
  const objetivo = (p: { uid: string } | undefined, grados: number, f: number): string => {
    const a = p ? c.actuador(p.uid) : null;
    if (!a) return conUnidad(grados, '°');
    const v = a.unidad === '°' ? acotar(a, grados) : acotar(a, a.min + (a.max - a.min) * f);
    return conUnidad(v, a.unidad);
  };

  const aleta = bisagras[0] ?? actuadores[0];
  const aleron: EjemploTexto = {
    id: 'aleron',
    titulo: 'Alerón con tecla, modo y velocidad',
    descripcion: 'La tecla 2 o el modo sport lo llevan a 30°; a más de 200 km/h sube solo a 70° y no baja hasta 190 km/h.',
    modos: ['normal', 'sport'],
    lineas: [`cuando tecla 2 o modo sport: ${nombre(aleta)} a ${objetivo(aleta, 30, 0.5)}`, `cuando velocidad > 200 km/h, hasta bajar de 190 km/h: ${nombre(aleta)} a ${objetivo(aleta, 70, 1)}`],
    falta: aleta ? null : 'una bisagra con motor (o un pistón)',
  };

  const [a1, a2, a3] = actuadores;
  const brazo: string[] = [`cuando tecla 5: ${nombre(a1)} a ${objetivo(a1, 45, 1)}`, `cuando tecla 5 y ${nombre(a1)} llegó: ${nombre(a2)} a ${objetivo(a2, -30, 0.5)}`];
  if (actuadores.length >= 3) brazo.push(`cuando tecla 5 y ${nombre(a2)} llegó, después de 1 s: ${nombre(a3)} a ${objetivo(a3, 30, 1)}`);
  const secuencia: EjemploTexto = {
    id: 'secuencia',
    titulo: 'Una cosa después de otra',
    descripcion: 'La tecla 5 mueve el primer actuador; cuando llegó, se mueve el segundo y, un segundo después, el tercero.',
    modos: [],
    lineas: brazo,
    falta: actuadores.length >= 2 ? null : actuadores.length === 1 ? 'un segundo actuador' : 'dos actuadores (bisagras con motor o pistones)',
  };

  const motor = conOrdenes[0];
  const modos: EjemploTexto = {
    id: 'modos',
    titulo: 'Modos eco y turbo',
    descripcion: 'La tecla 3 cambia de modo; con la tecla 4 mantenida la pieza va a tope en turbo y al 40 % en eco, con una rampa de medio segundo.',
    modos: ['eco', 'turbo'],
    lineas: ['cuando tecla 3 pulsada: modo siguiente', `mientras tecla 4: ${nombre(motor)} a (si modo turbo entonces 1 si no 0,4) en 0,5 s`, 'cuando energía < 15 %, hasta subir de 25 %: modo eco'],
    falta: motor ? null : 'una pieza que reciba órdenes (un motor o un propulsor)',
  };
  return [aleron, secuencia, modos];
}

/**
 * El texto con un ejemplo añadido al final. Sus modos se suman a la línea «modos:» que ya haya (o se escribe una al principio), sin repetir ninguno:
 * el ejemplo nunca deja dos líneas «modos:».
 */
export function insertarEjemplo(texto: string, ej: Pick<EjemploTexto, 'modos' | 'lineas' | 'titulo'>): string {
  const lineas = texto.replace(/\s+$/, '').split('\n');
  if (lineas.length === 1 && lineas[0] === '') lineas.pop();
  if (ej.modos.length) {
    const k = lineas.findIndex((l) => /^\s*modos\s*:/i.test(l));
    if (k >= 0) {
      const l = lineas[k]!;
      const dosPuntos = l.indexOf(':');
      const [cabeza, comentario = ''] = splitComentario(l.slice(dosPuntos + 1));
      const ya = cabeza.split(',').map((x) => x.trim()).filter(Boolean);
      const nuevos = ej.modos.filter((m) => !ya.some((y) => y.toLowerCase() === m.toLowerCase()));
      lineas[k] = `${l.slice(0, dosPuntos + 1)} ${[...ya, ...nuevos].join(', ')}${comentario ? ` ${comentario}` : ''}`;
    } else {
      lineas.unshift(`modos: ${ej.modos.join(', ')}`, '');
    }
  }
  if (lineas.length && lineas[lineas.length - 1] !== '') lineas.push('');
  lineas.push(`# ${ej.titulo}`, ...ej.lineas);
  return lineas.join('\n');
}

function splitComentario(s: string): [string, string] {
  const i = s.indexOf('#');
  return i < 0 ? [s, ''] : [s.slice(0, i), s.slice(i)];
}

// ——— Teclado del teléfono ———

/** Lo que pone la fila de símbolos sobre el teclado (`EditorLogica.md` § Modo Texto): primero los nombres de las piezas, después símbolos y palabras. */
export function teclasAccesorio(grafo: GrafoVehiculo, def: BuscarDef): { texto: string; inserta: string; nombre: boolean }[] {
  const c = contextoCambios(grafo, def, []);
  const piezas = c.piezas.filter((p) => p.actuador || p.ordenes.length > 0).map((p) => ({ texto: p.nombre, inserta: nombreATexto(p.nombre), nombre: true }));
  const fijas: [string, string][] = [['°', '°'], ['km/h', ' km/h'], ['m', ' m'], ['s', ' s'], ['%', ' %'], [':', ': '], ['>', ' > '], ['<', ' < '], ['"', '"'], ['y', ' y '], ['llegó', ' llegó']];
  return [...piezas.map((p) => ({ ...p, inserta: ` ${p.inserta} ` })), ...fijas.map(([texto, inserta]) => ({ texto, inserta, nombre: false }))];
}

/** Inserta `trozo` en el cursor (o en lugar de la selección) sin dejar dos espacios seguidos; devuelve el texto y la nueva posición del cursor. */
export function insertarEnCursor(texto: string, desde: number, hasta: number, trozo: string): { texto: string; cursor: number } {
  const antes = texto.slice(0, desde);
  const despues = texto.slice(hasta);
  let t = trozo;
  if (t.startsWith(' ') && (antes === '' || /\s$/.test(antes))) t = t.slice(1);
  if (t.endsWith(' ') && /^\s/.test(despues)) t = t.slice(0, -1);
  return { texto: antes + t + despues, cursor: antes.length + t.length };
}

// ——— Aplicar ———

export type ResultadoAplicar =
  | { ok: true; cambio: boolean; texto: string }
  | { ok: false; errores: ErrorTexto[]; huecos: boolean };

/**
 * Guarda el texto como la lógica del vehículo, por `ModeloVehiculo.fijarLogica` (un paso de deshacer), solo si se traduce sin errores ni `???`.
 * Con errores no toca nada: la lógica que corre sigue siendo la anterior. Devuelve el texto normalizado de lo que ahora corre.
 */
export function aplicarTexto(modelo: ModeloVehiculo, texto: string, def: BuscarDef): ResultadoAplicar {
  const grafo = modelo.vista as GrafoVehiculo;
  const r = textoABloques(texto, grafo, def);
  const huecos = /\?\?\?/.test(texto);
  if (!r.ok) return { ok: false, errores: r.errores, huecos };
  const l = r.logica;
  const vacia = l.modos.length === 0 && l.bloques.length === 0;
  const cambio = modelo.fijarLogica(vacia ? null : l);
  const ahora = modelo.logica;
  return { ok: true, cambio, texto: ahora ? bloquesATexto(ahora, modelo.vista as GrafoVehiculo, def) : '' };
}
