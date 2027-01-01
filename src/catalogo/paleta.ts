// Nodo `paleta-piezas` (F18, D-166, contrato visual `Paleta.md`): en qué grupo de la paleta va cada pieza y con qué otras palabras la busca la gente. `categoria` es de la física y no
// sirve para esto (los engranajes son «estructura»). Una pieza nueva del catálogo entra aquí con una línea: sin ella, `tests/unit/paleta/` falla. Puro.
import type { DefinicionPieza } from '../contratos/catalogo';

/** Los grupos de la paleta, en su orden. `corto` es el nombre en los filtros. */
export const GRUPOS_PALETA = {
  bloques: { nombre: 'Bloques y formas', corto: 'Bloques' },
  ruedas: { nombre: 'Ruedas', corto: 'Ruedas' },
  motores: { nombre: 'Motores y energía', corto: 'Motores' },
  transmision: { nombre: 'Transmisión', corto: 'Transmisión' },
  mecanismos: { nombre: 'Mecanismos', corto: 'Mecanismos' },
  ejes: { nombre: 'Ejes y engranajes', corto: 'Ejes' },
  aire: { nombre: 'Aire y agua', corto: 'Aire' },
  trenes: { nombre: 'Trenes', corto: 'Trenes' },
  chicas: { nombre: 'Piezas chicas', corto: 'Chicas' },
  mias: { nombre: 'Mis piezas', corto: 'Mías' },
  /** F24: los motores guardados en el taller de motores. Sus filas las pone `src/ui/motor-propio/paleta.ts`. */
  'mis-motores': { nombre: 'Mis motores', corto: 'Mis motores' },
} as const;
export type GrupoPaleta = keyof typeof GRUPOS_PALETA;

/** Los dos grupos de la paleta de la mesa, en su orden. */
export const GRUPOS_MESA = { motor: 'Motor', armar: 'Para armar' } as const;
export type GrupoMesa = keyof typeof GRUPOS_MESA;

export interface FilaPaleta {
  grupo: GrupoPaleta;
  /** Solo las chicas: su grupo en la mesa. */
  mesa?: GrupoMesa;
  /** Cómo más la llama la gente. */
  palabras: readonly string[];
}

/** La «pieza» que abre la hoja de Boceto: no es del catálogo, pero está en la paleta y se busca. */
export const ID_BOCETO = 'boceto';

const fila = (grupo: GrupoPaleta, ...palabras: string[]): FilaPaleta => ({ grupo, palabras });
const chica = (mesa: GrupoMesa, ...palabras: string[]): FilaPaleta => ({ grupo: 'chicas', mesa, palabras });
const engranaje = fila('ejes', 'piñón', 'dientes', 'rueda dentada', 'engrane');

/** Pieza → grupo y palabras, en el orden en que salen. */
export const TABLA_PALETA: Readonly<Record<string, FilaPaleta>> = {
  [ID_BOCETO]: fila('bloques', 'dibujar', 'forma'),
  bloque: fila('bloques', 'cubo', 'caja', 'ladrillo', 'pared', 'piso'),
  cono: fila('bloques', 'punta', 'cohete'),
  viga: fila('bloques', 'barra', 'soporte'),
  rueda: fila('ruedas', 'llanta', 'neumático', 'goma'),
  'motor-electrico': fila('motores', 'corriente'),
  bateria: fila('motores', 'pila', 'energía', 'corriente'),
  'motor-cilindros': fila('motores', 'gasolina', 'combustión', 'V8'),
  'tanque-combustible': fila('motores', 'gasolina', 'depósito'),
  propulsor: fila('motores', 'cohete', 'turbina', 'empuje'),
  'cilindro-combustion': fila('motores', 'gasolina', 'explosión'),
  acople: fila('transmision', 'embrague', 'convertidor', 'clutch'),
  'caja-marchas': fila('transmision', 'cambios', 'marchas', 'velocidades'),
  cardan: fila('transmision', 'eje', 'flecha'),
  diferencial: fila('transmision', 'reparto'),
  'bisagra-motor': fila('mecanismos', 'articulación', 'servo', 'brazo', 'puerta'),
  piston: fila('mecanismos', 'cilindro', 'empujar', 'levantar'),
  cinta: fila('mecanismos', 'banda', 'transportadora'),
  leva: fila('mecanismos', 'excéntrica'),
  escape: fila('mecanismos', 'reloj', 'áncora'),
  camara: fila('mecanismos', 'sensor', 'ver', 'vista'),
  'eje-transmision': fila('ejes', 'transmisión'),
  'caja-cambios': fila('ejes', 'caja', 'relación'),
  varilla: fila('ejes', 'eje', 'barra', 'palo'),
  'engranaje-8': engranaje,
  'engranaje-16': engranaje,
  'engranaje-24': engranaje,
  'engranaje-40': engranaje,
  polea: fila('ejes', 'correa', 'cuerda'),
  cremallera: fila('ejes', 'engranaje', 'dientes', 'riel'),
  aleta: fila('aire', 'ala', 'timón'),
  helice: fila('aire', 'ventilador', 'barco', 'avión'),
  'rueda-tren': fila('trenes', 'llanta', 'riel', 'vía', 'vagón'),
  'motor-bloque': chica('motor', 'cilindro', 'monoblock'),
  'motor-ciguenal': chica('motor', 'manivela', 'eje'),
  'motor-biela': chica('motor', 'brazo'),
  'motor-piston': chica('motor', 'émbolo'),
  'motor-culata': chica('motor', 'tapa', 'cabeza'),
  'motor-volante': chica('motor', 'inercia', 'disco'),
  'viga-chica': chica('armar', 'barra'),
  'eje-chico': chica('armar', 'varilla'),
  pasador: chica('armar', 'perno', 'clavija'),
  casquillo: chica('armar', 'buje', 'separador'),
  'engranaje-chico': chica('armar', 'piñón', 'dientes', 'engrane'),
  collarin: chica('armar', 'sincronizador', 'cambio', 'marcha', 'anillo'),
  'brida-chica': chica('armar', 'plato', 'tornillos', 'punta', 'salida'),
};

/** Algo que se puede tomar de la paleta: una pieza del catálogo, Boceto o una de «Mis piezas». */
export interface EntradaPaleta extends FilaPaleta {
  id: string;
  nombre: string;
  descripcion: string;
  /** F24: un motor guardado trae su dibujo y su segunda línea («512 hp · 200 kg»). */
  icono?: string;
  detalle?: string;
}

const BOCETO: Pick<DefinicionPieza, 'id' | 'nombre' | 'descripcion'> = {
  id: ID_BOCETO,
  nombre: 'Boceto',
  descripcion: 'Boceto: dibuja un contorno en una vista exacta (Frente, Izquierda, Arriba) y extrúyelo: una pieza nueva a tu medida',
};

/** Boceto y las piezas del catálogo, en el orden de la tabla. Una que no esté en la tabla va al final de «Bloques y formas»: se ve igual. */
export function entradasDePaleta(piezas: readonly Pick<DefinicionPieza, 'id' | 'nombre' | 'descripcion'>[]): EntradaPaleta[] {
  const orden = Object.keys(TABLA_PALETA);
  const lugar = (id: string) => (id in TABLA_PALETA ? orden.indexOf(id) : orden.length);
  return [BOCETO, ...piezas]
    .map(({ id, nombre, descripcion }) => ({ id, nombre, descripcion, ...(TABLA_PALETA[id] ?? fila('bloques')) }))
    .sort((a, b) => lugar(a.id) - lugar(b.id));
}

// — Buscar —

/** Sin acentos ni mayúsculas. */
export const sinAcentos = (t: string): string => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

const enPalabras = (t: string): string[] => sinAcentos(t).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** Largo desde el que una palabra admite una letra de error. */
const LARGO_CON_ERROR = 4;

const DOS_VOCALES = /^[aeiou]{2}$/;

/** ¿`palabra` empieza por `escrito` con una letra de más, de menos, cambiada o dos vecinas al revés? Un diptongo equivocado («riuda» por «rueda») cuenta como una. */
export function empiezaCasiPor(palabra: string, escrito: string): boolean {
  if (escrito.length < LARGO_CON_ERROR || palabra.length < LARGO_CON_ERROR) return false;
  let i = 0;
  while (i < escrito.length && escrito[i] === palabra[i]) i++;
  if (i === escrito.length) return true;
  const sigue = (deLaPalabra: number, deLoEscrito: number) => palabra.slice(deLaPalabra).startsWith(escrito.slice(deLoEscrito));
  const diptongo = DOS_VOCALES.test(palabra.slice(i, i + 2)) && DOS_VOCALES.test(escrito.slice(i, i + 2)) && sigue(i + 2, i + 2);
  return diptongo || sigue(i + 1, i + 1) || sigue(i, i + 1) || sigue(i + 1, i) || (escrito[i] === palabra[i + 1] && escrito[i + 1] === palabra[i] && sigue(i + 2, i + 2));
}

export interface ResultadoPaleta {
  entrada: EntradaPaleta;
  /** La palabra por la que salió, si no fue por su nombre. */
  por: string | null;
}

interface PalabraIndice {
  palabra: string;
  /** null: es del nombre. */
  de: string | null;
  /** Es la primera del nombre. */
  primera: boolean;
}
export interface IndicePaleta {
  filas: { entrada: EntradaPaleta; palabras: PalabraIndice[] }[];
}

/** Deja listas las palabras de cada entrada, para no repetirlo en cada letra. */
export function indiceDePaleta(entradas: readonly EntradaPaleta[]): IndicePaleta {
  return {
    filas: entradas.map((entrada) => ({
      entrada,
      palabras: [
        ...enPalabras(entrada.nombre).map((palabra, i) => ({ palabra, de: null, primera: i === 0 })),
        ...entrada.palabras.flatMap((de) => enPalabras(de).map((palabra) => ({ palabra, de, primera: false }))),
      ],
    })),
  };
}

const DE_RELLENO = new Set(['de', 'del', 'con', 'la', 'el', 'las', 'los', 'un', 'una', 'para', 'y']);

/** Cuánto se aparta una palabra de lo escrito: 0 es lo mejor; null, nada que ver. */
function distancia(p: PalabraIndice, escrito: string, conError: boolean): number | null {
  if (!(conError ? empiezaCasiPor(p.palabra, escrito) : p.palabra.startsWith(escrito))) return null;
  return (p.de !== null ? 4 : p.primera ? 0 : 2) + (p.palabra === escrito ? 0 : 1);
}

/**
 * Las entradas que responden a lo escrito, de mejor a peor: primero por el nombre, luego por sus otras palabras; a igual parecido, el orden de la paleta. Tienen que cuadrar todas las
 * palabras escritas. La letra de error solo cuenta si nada cuadra tal cual: así «rueda» no trae piezas que apenas se le parecen.
 */
export function buscarEnPaleta(indice: IndicePaleta, texto: string): ResultadoPaleta[] {
  const todas = enPalabras(texto);
  const utiles = todas.filter((t) => !DE_RELLENO.has(t));
  const escritas = utiles.length ? utiles : todas;
  if (!escritas.length) return [];
  const con = (conError: boolean) => {
    const salen: (ResultadoPaleta & { lejos: number })[] = [];
    for (const { entrada, palabras } of indice.filas) {
      let lejos = 0;
      let por: string | null = null;
      const cuadran = escritas.every((escrito) => {
        let mejor: { d: number; de: string | null } | null = null;
        for (const p of palabras) {
          const d = distancia(p, escrito, false) ?? (conError ? distancia(p, escrito, true) : null);
          if (d !== null && (!mejor || d < mejor.d)) mejor = { d, de: p.de };
        }
        if (!mejor) return false;
        lejos += mejor.d;
        por ??= mejor.de;
        return true;
      });
      if (cuadran) salen.push({ entrada, por, lejos });
    }
    return salen.sort((a, b) => a.lejos - b.lejos).map(({ entrada, por }) => ({ entrada, por }));
  };
  const justas = con(false);
  return justas.length ? justas : con(true);
}

// — Favoritas y recientes (`localStorage` `blocky-paleta`, nunca en el grafo) —

export const CLAVE_GUSTOS = 'blocky-paleta';
export const MAX_FAVORITAS = 12;
export const MAX_RECIENTES = 6;

export interface Gustos {
  favoritas: readonly string[];
  recientes: readonly string[];
}

/** Lee lo guardado; lo que no se entienda cuenta como vacío. */
export function leerGustos(texto: string | null): Gustos {
  const ids = (x: unknown, max: number) => (Array.isArray(x) ? [...new Set(x.filter((i): i is string => typeof i === 'string' && i.length > 0))].slice(0, max) : []);
  try {
    const o = JSON.parse(texto ?? 'null') as { favoritas?: unknown; recientes?: unknown } | null;
    const favoritas = ids(o?.favoritas, MAX_FAVORITAS);
    return { favoritas, recientes: ids(o?.recientes, MAX_RECIENTES).filter((i) => !favoritas.includes(i)) };
  } catch {
    return { favoritas: [], recientes: [] };
  }
}

/** Suma o quita una favorita; null si ya hay `MAX_FAVORITAS`. Las que `existe` ya no conoce se van y no ocupan sitio. */
export function alternarFavorita(g: Gustos, id: string, existe: (id: string) => boolean): Gustos | null {
  if (g.favoritas.includes(id)) return { ...g, favoritas: g.favoritas.filter((f) => f !== id) };
  const vivas = g.favoritas.filter(existe);
  return vivas.length >= MAX_FAVORITAS ? null : { favoritas: [...vivas, id], recientes: g.recientes.filter((r) => r !== id) };
}

/** Pone la pieza recién usada al principio. Una favorita no se repite aquí. */
export function conReciente(g: Gustos, id: string, existe: (id: string) => boolean): Gustos {
  if (g.favoritas.includes(id)) return g;
  return { ...g, recientes: [id, ...g.recientes.filter((r) => r !== id && existe(r))].slice(0, MAX_RECIENTES) };
}
