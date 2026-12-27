// Del árbol al texto, en su forma normalizada: una regla por línea, comentarios encima de su regla, los modos al principio, la coma decimal y las unidades a la vista.
import { PALABRAS_MARCHA, type UnidadLogica } from '../../contratos/logica';
import { marchaValida, nombreMarcha } from '../../contratos/transmision';
import type { Accion, Cond, Nom, ReglaAst, Val } from './ast';
import { COMILLAS, PALABRA_DE_SENSOR, esReservada, sinAcentos } from './palabras';

/** Un número como se escribe en el texto: sin notación científica y con coma decimal. */
export function numeroATexto(n: number): string {
  let v = Object.is(n, -0) ? 0 : n;
  let s = String(v);
  if (/e/i.test(s)) {
    const [m, e] = s.toLowerCase().split('e') as [string, string];
    const neg = m.startsWith('-');
    const [ent = '', dec = ''] = m.replace('-', '').split('.');
    const digitos = ent + dec;
    const punto = ent.length + Number(e);
    const cuerpo = punto <= 0 ? `0.${'0'.repeat(-punto)}${digitos}` : punto >= digitos.length ? digitos + '0'.repeat(punto - digitos.length) : `${digitos.slice(0, punto)}.${digitos.slice(punto)}`;
    s = (neg ? '-' : '') + cuerpo;
    v = Number(s);
  }
  return s.replace('.', ',');
}

/** Un nombre de pieza o de modo: sin comillas si es una sola palabra que no choca con el lenguaje; si no, entre comillas con sus escapes. */
export function nombreATexto(nombre: string): string {
  if (/^[\p{L}_][\p{L}\p{N}_]*$/u.test(nombre) && !esReservada(sinAcentos(nombre))) return nombre;
  return `"${[...nombre].map((c) => (COMILLAS.includes(c) || c === '\\' ? `\\${c}` : c)).join('')}"`;
}

const nom = (n: Nom): string => (n.falta ? '???' : nombreATexto(n.texto));
const unidadATexto = (u: UnidadLogica | null): string => (u === null || u === '' ? '' : u === '°' ? '°' : ` ${u}`);

/** Un número con su unidad como se escribe: «45°», «0,3 m», «200 km/h». */
export const valorConUnidad = (n: number, u: UnidadLogica | null): string => numeroATexto(n) + unidadATexto(u);

function valor(v: Val, ctx: 'libre' | 'termino' | 'operando'): string {
  switch (v.k) {
    case 'num':
      return valorConUnidad(v.valor, v.unidad);
    case 'sensor':
      return v.sensor === 'posicion' ? `posición de ${nom(v.pieza as Nom)}` : PALABRA_DE_SENSOR[v.sensor];
    case 'rampa':
      return `${valor(v.item, 'termino')} en ${valor(v.dur, 'termino')}`;
    case 'elegir': {
      const s = `si ${cond(v.cuando, 'libre')} entonces ${valor(v.entonces, 'termino')} si no ${valor(v.siNo, 'termino')}`;
      return ctx === 'libre' ? s : `(${s})`;
    }
    case 'falta':
      return '???';
  }
}

/** La marcha que nombra un número fijo: «R», «N», «4». Lo demás, como cualquier valor. */
const marcha = (v: Val, ctx: 'libre' | 'operando'): string => (v.k === 'num' && marchaValida(v.valor) ? nombreMarcha(v.valor) : valor(v, ctx));
const esMarcha = (v: Val): boolean => v.k === 'sensor' && v.sensor === 'marcha';

type Contexto = 'libre' | 'o' | 'y' | 'no';

function cond(c: Cond, ctx: Contexto): string {
  switch (c.k) {
    case 'tecla':
      return c.modo === 'mantenida' ? `mientras tecla ${c.n}` : c.modo === 'pulsada' ? `tecla ${c.n} pulsada` : `tecla ${c.n}`;
    case 'modo':
      return `modo ${nom(c.nombre)}`;
    case 'llego':
      return `${nom(c.pieza)} llegó`;
    case 'cmp': {
      const lado = (v: Val, otro: Val) => (esMarcha(otro) ? marcha(v, 'operando') : valor(v, 'operando'));
      const base = `${lado(c.izq, c.der)} ${c.op} ${lado(c.der, c.izq)}`;
      return c.tol ? `${base} ± ${valor(c.tol, 'operando')}` : base;
    }
    case 'umbral': {
      const limite = (v: Val) => (esMarcha(c.val) ? marcha(v, 'operando') : valor(v, 'operando'));
      return `${valor(c.val, 'operando')} ${c.dir === 'bajar' ? '>' : '<'} ${limite(c.enciende)}, hasta ${c.dir} de ${limite(c.apaga)}`;
    }
    case 'y': {
      const s = c.items.map((i) => cond(i, 'y')).join(' y ');
      return ctx === 'no' || ctx === 'y' ? `(${s})` : s;
    }
    case 'o': {
      const s = c.items.map((i) => cond(i, 'o')).join(' o ');
      return ctx === 'libre' ? s : `(${s})`;
    }
    case 'no':
      return `no ${cond(c.item, 'no')}`;
    case 'tempo':
      return `(${condicionCompleta(c)})`;
    case 'falta':
      return '???';
  }
}

/** La condición de una regla, con las cláusulas de espera detrás de una coma. */
function condicionCompleta(c: Cond): string {
  if (c.k !== 'tempo') return cond(c, 'libre');
  const dentro = c.item.k === 'tempo' ? `(${condicionCompleta(c.item)})` : cond(c.item, 'libre');
  const partes = [dentro];
  const ap = c.ap && c.ap.k === 'num' ? c.ap.valor : 0;
  const enc = c.enc && c.enc.k === 'num' ? c.enc.valor : 0;
  if (enc > 0 || ap === 0) partes.push(`después de ${numeroATexto(enc)} s`);
  if (ap > 0) partes.push(`apagar tras ${numeroATexto(ap)} s`);
  return partes.join(', ');
}

function accion(a: Accion): string {
  if (a.k === 'modo') return a.a ? `modo ${nom(a.a)}` : 'modo siguiente';
  if (a.k === 'marcha') {
    const pide = a.pedido === 'subir' ? PALABRAS_MARCHA.subir : a.pedido === 'bajar' ? PALABRAS_MARCHA.bajar : `${PALABRAS_MARCHA.poner} ${marcha(a.pedido, 'libre')}`;
    return `${a.pieza ? `${nom(a.pieza)} ` : ''}${PALABRAS_MARCHA.nombre} ${pide}`;
  }
  return `${nom(a.pieza)}${a.orden ? ` ${a.orden}` : ''} a ${valor(a.valor, 'libre')}`;
}

export function reglaATexto(r: ReglaAst): string {
  const c = condicionCompleta(r.cond);
  return `${/^mientras tecla /.test(c) ? c : `cuando ${c}`}: ${accion(r.accion)}`;
}

/** El texto normalizado de una lógica: `modos:` al principio, y cada regla en su línea con sus comentarios encima (una línea en blanco antes de cada regla comentada). */
export function logicaATexto(modos: string[], reglas: ReglaAst[]): string {
  const lineas: string[] = [];
  if (modos.length) lineas.push(`modos: ${modos.map(nombreATexto).join(', ')}`);
  for (const r of reglas) {
    if (lineas.length && (lineas[lineas.length - 1] !== '') && (r.notas.length > 0 || lineas.length === 1 && modos.length > 0)) lineas.push('');
    for (const n of r.notas) lineas.push(n === '' ? '#' : `# ${n}`);
    lineas.push(reglaATexto(r));
  }
  return lineas.join('\n');
}
