// Nodo `editor-construccion` (F5): cómo se dice una regla. La frase plegada («Cuando ‹tecla 2› o ‹modo sport› → ‹aleta› a ‹30°›»), «Se lee:» en lenguaje llano
// y el motivo de lo que falta. Puro: se prueba en Node. Toda cifra lleva su unidad.
import type { Uid } from '../../contratos/comunes';
import type { LogicaVehiculo, OperadorComparar, ProblemaLogica, SensorLogica, UnidadLogica } from '../../contratos/logica';
import { UNIDAD_DE_SENSOR } from '../../contratos/logica';
import { marchaValida, NEUTRO, nombreMarcha, REVERSA, type PedidoMarcha } from '../../contratos/transmision';
import type { ReglaSencilla, TerminoRegla } from './regla';
import { bloquesDeRegla, NOMBRE_SENSOR, SUJETO_SENSOR } from './regla';

/** Lo que las frases preguntan al vehículo. */
export interface ContextoFrase {
  /** El nombre de la pieza, o undefined si ya no está en el vehículo. */
  nombre(uid: Uid): string | undefined;
  /** La unidad en que se mueve el actuador (`°` o `m`), o `''`. */
  unidad(uid: Uid): UnidadLogica;
}

export type ClaseFicha = 'texto' | 'pieza' | 'cifra' | 'falta' | 'tecla' | 'modo';
export interface Ficha {
  clase: ClaseFicha;
  texto: string;
  /** Qué parte de la regla es (para marcar la que falla): `pieza`, `objetivo`, `cuando`, `intensidad`… */
  campo?: string;
}

/** Un número en español con su unidad: «200 km/h», «30°», «0,3 m», «60 %». Sin unidad, solo el número. */
export function textoValor(valor: number, unidad: UnidadLogica, decimales?: number): string {
  const d = decimales ?? (Number.isInteger(valor) ? 0 : Math.abs(valor) < 10 ? 2 : 1);
  const n = valor.toLocaleString('es-ES', { minimumFractionDigits: 0, maximumFractionDigits: d, useGrouping: false }).replace('-', '−');
  return unidad === '' ? n : unidad === '°' ? `${n}°` : `${n} ${unidad}`;
}

/** El valor de un sensor como se lee: una marcha, por su nombre (R, N, 4). */
export const textoLeido = (sensor: SensorLogica, valor: number, unidad: UnidadLogica): string => (sensor === 'marcha' && marchaValida(valor) ? nombreMarcha(valor) : textoValor(valor, unidad));

const OPERADOR_TEXTO: Record<OperadorComparar, string> = { '<': '<', '>': '>', '<=': '≤', '>=': '≥', '=': '=' };
export const textoOperador = (op: OperadorComparar): string => OPERADOR_TEXTO[op];

function unidadDeTermino(t: TerminoRegla, c: ContextoFrase): UnidadLogica {
  const e = t.entrada;
  if (e.tipo === 'sensor') return UNIDAD_DE_SENSOR[e.sensor];
  if (e.tipo === 'pieza-posicion') return e.pieza ? c.unidad(e.pieza) : '';
  return '';
}

const textoPedido = (p: PedidoMarcha): string => (p === 'subir' ? 'sube' : p === 'bajar' ? 'baja' : `a ${nombreMarcha(p)}`);

const faltaPieza = (campo: string): Ficha => ({ clase: 'falta', texto: '¿pieza?', campo });

function fichasTermino(t: TerminoRegla, c: ContextoFrase, i: number): Ficha[] {
  const e = t.entrada;
  const campo = `cuando${i}`;
  const no: Ficha[] = t.negado ? [{ clase: 'texto', texto: 'no', campo }] : [];
  const pieza = (uid: Uid | undefined): Ficha => (uid && c.nombre(uid) !== undefined ? { clase: 'pieza', texto: c.nombre(uid)!, campo } : faltaPieza(campo));
  switch (e.tipo) {
    case 'tecla':
      return [...no, { clase: 'tecla', texto: `tecla ${e.grupo}`, campo }];
    case 'modo':
      return [...no, { clase: 'modo', texto: `modo ${e.modo}`, campo }];
    case 'sensor':
      return [...no, { clase: 'texto', texto: NOMBRE_SENSOR[e.sensor].toLowerCase(), campo }, { clase: 'texto', texto: textoOperador(e.op), campo }, { clase: 'cifra', texto: textoLeido(e.sensor, e.valor, unidadDeTermino(t, c)), campo }];
    case 'pieza-llego':
      return [...no, pieza(e.pieza), { clase: 'texto', texto: 'llegó', campo }];
    case 'pieza-posicion':
      return [...no, pieza(e.pieza), { clase: 'texto', texto: textoOperador(e.op), campo }, { clase: 'cifra', texto: textoValor(e.valor, unidadDeTermino(t, c)), campo }];
  }
}

/** La regla en fichas, para la fila plegada: «Cuando ‹tecla 2› o ‹modo sport› → ‹aleta› a ‹30°›». */
export function fichasRegla(r: ReglaSencilla, c: ContextoFrase): Ficha[] {
  const f: Ficha[] = [{ clase: 'texto', texto: 'Cuando' }];
  r.cuando.terminos.forEach((t, i) => {
    if (i > 0) f.push({ clase: 'texto', texto: r.cuando.union });
    f.push(...fichasTermino(t, c, i));
  });
  if (r.cuando.despuesS > 0) f.push({ clase: 'texto', texto: 'después de' }, { clase: 'cifra', texto: textoValor(r.cuando.despuesS, 's') });
  f.push({ clase: 'texto', texto: '→' });
  const e = r.entonces;
  switch (e.tipo) {
    case 'mover': {
      const nombre = e.pieza ? c.nombre(e.pieza) : undefined;
      f.push(nombre !== undefined ? { clase: 'pieza', texto: nombre, campo: 'pieza' } : faltaPieza('pieza'), { clase: 'texto', texto: 'a' });
      f.push({ clase: 'cifra', texto: textoValor(e.objetivo, e.pieza ? c.unidad(e.pieza) : ''), campo: 'objetivo' });
      if (e.rampaS > 0) f.push({ clase: 'texto', texto: 'en' }, { clase: 'cifra', texto: textoValor(e.rampaS, 's') });
      return f;
    }
    case 'potencia': {
      const nombre = e.pieza ? c.nombre(e.pieza) : undefined;
      f.push(nombre !== undefined ? { clase: 'pieza', texto: nombre, campo: 'pieza' } : faltaPieza('pieza'), { clase: 'texto', texto: e.orden }, { clase: 'cifra', texto: textoValor(Math.round(e.intensidad * 100), '%'), campo: 'intensidad' });
      if (e.rampaS > 0) f.push({ clase: 'texto', texto: 'en' }, { clase: 'cifra', texto: textoValor(e.rampaS, 's') });
      return f;
    }
    case 'marcha':
      f.push({ clase: 'texto', texto: 'marcha', campo: 'pieza' }, { clase: typeof e.marcha === 'number' ? 'cifra' : 'texto', texto: textoPedido(e.marcha) });
      return f;
    case 'modo':
      f.push({ clase: 'texto', texto: 'pasa al' }, e.a === null ? { clase: 'texto', texto: 'modo siguiente' } : { clase: 'modo', texto: `modo ${e.a}`, campo: 'modo' });
      return f;
  }
}

/** Las fichas de una regla avanzada (la que el modo sencillo no arma): qué hace la salida, sin tocar su condición. */
export function fichasAvanzada(logica: LogicaVehiculo, id: string, c: ContextoFrase): Ficha[] {
  const b = logica.bloques.find((x) => x.id === id);
  const f: Ficha[] = [{ clase: 'texto', texto: 'Regla avanzada →' }];
  if (!b) return f;
  if (b.tipo === 'mover-actuador' || b.tipo === 'mandar-pieza') {
    const nombre = b.parametros.pieza ? c.nombre(b.parametros.pieza) : undefined;
    f.push(nombre !== undefined ? { clase: 'pieza', texto: nombre, campo: 'pieza' } : faltaPieza('pieza'));
    if (b.tipo === 'mover-actuador') f.push({ clase: 'texto', texto: 'se mueve' });
    else f.push({ clase: 'texto', texto: b.parametros.orden });
  } else f.push({ clase: 'texto', texto: 'cambia de modo' });
  return f;
}

function frasePieza(uid: Uid | undefined, c: ContextoFrase): string {
  const n = uid ? c.nombre(uid) : undefined;
  return n !== undefined ? `«${n}»` : 'la pieza (sin elegir)';
}

function fraseTermino(t: TerminoRegla, c: ContextoFrase): string {
  const e = t.entrada;
  const u = unidadDeTermino(t, c);
  const esMarcha = e.tipo === 'sensor' && e.sensor === 'marcha';
  const cuenta = (op: OperadorComparar, valor: number, apaga: number | undefined, sujeto: string): string => {
    const cifra = (x: number) => (e.tipo === 'sensor' ? textoLeido(e.sensor, x, u) : textoValor(x, u));
    const v = cifra(valor);
    switch (op) {
      case '>':
        return `${sujeto} pasa de ${v}${apaga !== undefined ? ` y vuelve a apagarse cuando baja de ${cifra(apaga)}` : ''}`;
      case '<':
        return `${sujeto} baja de ${v}${apaga !== undefined ? ` y vuelve a apagarse cuando sube de ${cifra(apaga)}` : ''}`;
      case '>=':
        return `${sujeto} es ${esMarcha ? '' : 'de '}${v} o más`;
      case '<=':
        return `${sujeto} es ${esMarcha ? '' : 'de '}${v} o menos`;
      case '=':
        return `${sujeto} es ${esMarcha ? '' : 'igual a '}${v}`;
    }
  };
  const base = ((): string => {
    switch (e.tipo) {
      case 'tecla':
        return e.modo === 'pulsada' ? `pulsas la tecla ${e.grupo}` : e.modo === 'mantenida' ? `mantienes la tecla ${e.grupo}` : `la tecla ${e.grupo} está encendida (cada pulsación la alterna)`;
      case 'modo':
        return `el modo es «${e.modo}»`;
      case 'sensor':
        return cuenta(e.op, e.valor, e.apaga, SUJETO_SENSOR[e.sensor]);
      case 'pieza-llego':
        return `${frasePieza(e.pieza, c)} llegó a su objetivo`;
      case 'pieza-posicion':
        return cuenta(e.op, e.valor, e.apaga, `la posición de ${frasePieza(e.pieza, c)}`);
    }
  })();
  return t.negado ? `no ocurre que ${base}` : base;
}

/** «Se lee:» en lenguaje llano: «cuando la velocidad pasa de 200 km/h y vuelve a apagarse cuando baja de 190 km/h, «aleta» va a 70°.» */
export function leerEnFrase(r: ReglaSencilla, c: ContextoFrase): string {
  const union = r.cuando.union === 'y' ? ' y ' : ' o ';
  let cuando = r.cuando.terminos.map((t) => fraseTermino(t, c)).join(union);
  if (r.cuando.despuesS > 0) cuando += ` durante ${textoValor(r.cuando.despuesS, 's')} seguidos`;
  const e = r.entonces;
  const entonces = ((): string => {
    switch (e.tipo) {
      case 'mover':
        return `${frasePieza(e.pieza, c)} va a ${textoValor(e.objetivo, e.pieza ? c.unidad(e.pieza) : '')}${e.rampaS > 0 ? `, llegando poco a poco en ${textoValor(e.rampaS, 's')}` : ''}`;
      case 'potencia':
        return `${frasePieza(e.pieza, c)} recibe «${e.orden}» al ${textoValor(Math.round(Math.abs(e.intensidad) * 100), '%')}${e.intensidad < 0 ? ' en sentido contrario' : ''}${e.rampaS > 0 ? `, subiendo poco a poco en ${textoValor(e.rampaS, 's')}` : ''}`;
      case 'marcha':
        return `la caja ${e.marcha === 'subir' ? 'sube una marcha' : e.marcha === 'bajar' ? 'baja una marcha' : e.marcha === NEUTRO ? 'pasa a neutro' : e.marcha === REVERSA ? 'pone la reversa' : `pone la ${nombreMarcha(e.marcha)}.ª`} y queda en Manual`;
      case 'modo':
        return e.a === null ? 'pasa al modo siguiente' : `pasa al modo «${e.a}»`;
    }
  })();
  const salida = e.tipo === 'modo' ? `el vehículo ${entonces}` : entonces;
  const vuelve = e.tipo === 'mover' ? ' Si deja de cumplirse, vuelve a lo que diga su tecla.' : e.tipo === 'potencia' ? ' Si deja de cumplirse, vuelve a la acción directa.' : '';
  return `Cuando ${cuando}, ${salida}.${vuelve}`;
}

/** Los problemas de `validarLogica` que tocan a esta regla (su salida y todo lo que la alimenta). */
export function problemasDeRegla(logica: LogicaVehiculo, idSalida: string, problemas: readonly ProblemaLogica[]): ProblemaLogica[] {
  const mios = bloquesDeRegla(logica, idSalida);
  return problemas.filter((p) => mios.has(p.bloque));
}

/**
 * Qué ficha de la regla señala un problema. Sobre la salida, manda `ProblemaLogica.campo` (pieza, objetivo, intensidad o modo; la orden va con la pieza);
 * si un problema no lo trae, se deduce del motivo. Un bloque de la condición señala «cuándo». `'regla'` si no se puede saber.
 */
export function campoDeProblema(logica: LogicaVehiculo, idSalida: string, p: ProblemaLogica): string {
  const salida = logica.bloques.find((b) => b.id === idSalida);
  if (p.bloque === idSalida && p.campo !== undefined) {
    if (p.campo === 'pieza' || p.campo === 'orden') return 'pieza';
    if (p.campo === 'objetivo' || p.campo === 'intensidad' || p.campo === 'modo') return p.campo;
  }
  if (p.bloque === idSalida) {
    const m = p.motivo.toLowerCase();
    if (/pieza|actuador|recibe órdenes|ya no está|catálogo|no recibe/.test(m)) return 'pieza';
    if (/objetivo|recorrido/.test(m)) return 'objetivo';
    if (/intensidad|frenar/.test(m)) return 'intensidad';
    if (/modo/.test(m)) return 'modo';
    return 'regla';
  }
  const cond = salida?.entradas[0] ?? '';
  const dentro = [cond, ...[...bloquesDeRegla(logica, cond)]];
  return dentro.includes(p.bloque) ? 'cuando' : 'regla';
}
