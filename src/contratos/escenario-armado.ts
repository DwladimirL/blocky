// Contrato del nodo `escenario-armado` (F12, D-105): los escenarios que arma el jugador sobre un terreno, con cintas, objetos sueltos y cuerpos que empujan.
// Aditivo: va aparte de los planos (como la vía, RD-60), así que un plano no cambia y `VERSION_GRAFO` sigue en 1.
// PA-22 respondida con c: varios escenarios con nombre por terreno, en una lista «Mis escenarios», que además se exportan e importan en .json.
// Por eso el `id` de un escenario y su terreno (`base`) van separados: un terreno puede tener muchos escenarios, y uno importado de otro juego trae su propio id.
// Solo tipos, constantes y funciones puras. El almacén (IndexedDB `BASE_ESCENARIOS`) es de BL-T12-OBJETOS; el modo «Escenario», de BL-T12-MODO.
import type { ElementoMundo, ResultadoElemento } from './mundo';
import { elementoBienFormado, TIPOS_ELEMENTO_F12 } from './mundo';

export const FORMATO_ESCENARIO = 'blocky.escenario';
export const VERSION_ESCENARIO = 1;
/** La base de IndexedDB de los escenarios armados, aparte de planos, vías y ensambles. Solo `escenario-armado` la escribe. */
export const BASE_ESCENARIOS = 'blocky-escenarios';
/** Largo máximo del nombre de un escenario, en caracteres (como el de una pieza, F5). */
export const NOMBRE_ESCENARIO_MAX = 40;
/** Tope de elementos de un escenario armado (el iPad tiene que aguantar la prueba: los FPS con 0, 10 y 40 sueltos se miden en BL-F12-VIVO). */
export const ELEMENTOS_ESCENARIO_MAX = 200;

/** Los tipos de elemento que se arman en un escenario (D-105): los de F12. Los de fábrica (suelo, rampa…) son del terreno y no se guardan aquí. */
export const TIPOS_ARMABLES: readonly string[] = TIPOS_ELEMENTO_F12;

/**
 * Un escenario armado, guardado en el navegador o exportado a .json (el mismo objeto: exportar es `JSON.stringify`). Fechas en ISO 8601.
 * - `id`: único entre todos los escenarios guardados; no dice el terreno.
 * - `base`: el `EscenarioMundo.id` del terreno sobre el que se armó.
 * - `nombre`: el que ve el jugador en «Mis escenarios»; de 1 a `NOMBRE_ESCENARIO_MAX` caracteres.
 * - `elementos`: solo de `TIPOS_ARMABLES`, con ids únicos dentro del escenario. Al empezar la prueba se copian a la `geometria` del terreno (D-11).
 */
export interface EscenarioArmadoGuardado {
  formato: typeof FORMATO_ESCENARIO;
  version: number;
  id: string;
  nombre: string;
  base: string;
  creado: string;
  actualizado: string;
  elementos: ElementoMundo[];
}

/** Un elemento que no cargó, con su posición en la lista, su id si lo tenía y el motivo (para el aviso). */
export interface ElementoDescartado {
  indice: number;
  id?: string;
  motivo: string;
}

export type ResultadoLecturaEscenario =
  | { ok: true; escenario: EscenarioArmadoGuardado; descartados: ElementoDescartado[] }
  | { ok: false; motivo: string };

const esTexto = (x: unknown): x is string => typeof x === 'string' && x.length > 0;

/** El motivo por el que un nombre no sirve, o null si sirve (se recorta antes). Pura. */
export function motivoNombreEscenario(nombre: unknown): string | null {
  if (typeof nombre !== 'string' || !nombre.trim()) return 'el nombre está vacío';
  if (nombre.trim().length > NOMBRE_ESCENARIO_MAX) return `el nombre pasa de ${NOMBRE_ESCENARIO_MAX} caracteres`;
  return null;
}

/** ¿Está bien armado un elemento para un escenario? Además de `elementoBienFormado`, su tipo tiene que ser de `TIPOS_ARMABLES`. Pura. */
export function elementoArmableBienFormado(x: unknown): ResultadoElemento {
  const r = elementoBienFormado(x);
  if (!r.ok) return r;
  const tipo = (x as ElementoMundo).tipo;
  if (!TIPOS_ARMABLES.includes(tipo)) return { ok: false, motivo: `el tipo ${tipo} es del terreno, no se arma` };
  return r;
}

/**
 * Lee un escenario armado (texto JSON u objeto: lo guardado en IndexedDB o un .json importado). Pura.
 * - No carga (`ok: false`, con su motivo): no es JSON, no es un escenario de Blocky, una versión más nueva que la del juego, sin id, sin terreno (`base`),
 *   nombre vacío o largo, fechas que no son texto, o `elementos` que no es una lista. Una lista de escenarios salta este y sigue con el resto.
 * - Carga y descarta con su motivo (`descartados`): cada elemento mal armado (masa no positiva, recorrido de menos de dos puntos, velocidad no numérica…),
 *   de un tipo del terreno, con un id repetido (gana el primero) o más allá de `ELEMENTOS_ESCENARIO_MAX`. El resto carga.
 * - `baseEsperada` (opcional): si se da y no coincide, no carga («es de otro terreno»). Al importar un .json se da el terreno abierto.
 * El escenario que devuelve es una copia: cambiarlo no toca los datos de entrada.
 */
export function leerEscenarioArmado(datos: unknown, baseEsperada?: string): ResultadoLecturaEscenario {
  let obj: unknown = datos;
  if (typeof datos === 'string') {
    try {
      obj = JSON.parse(datos);
    } catch {
      return { ok: false, motivo: 'el archivo no es JSON' };
    }
  }
  const s = obj as Partial<EscenarioArmadoGuardado> | null;
  if (!s || typeof s !== 'object' || s.formato !== FORMATO_ESCENARIO) return { ok: false, motivo: 'el archivo no es un escenario de Blocky' };
  if (typeof s.version !== 'number' || !Number.isInteger(s.version) || s.version < 1) return { ok: false, motivo: 'el escenario no dice su versión' };
  if (s.version > VERSION_ESCENARIO) return { ok: false, motivo: `el escenario es de una versión más nueva (${s.version}) que la del juego (${VERSION_ESCENARIO})` };
  if (!esTexto(s.id)) return { ok: false, motivo: 'el escenario no tiene id' };
  if (!esTexto(s.base)) return { ok: false, motivo: 'el escenario no dice su terreno' };
  if (baseEsperada !== undefined && s.base !== baseEsperada) return { ok: false, motivo: `el escenario es de otro terreno (${s.base})` };
  const motivoNombre = motivoNombreEscenario(s.nombre);
  if (motivoNombre) return { ok: false, motivo: motivoNombre };
  if (typeof s.creado !== 'string' || typeof s.actualizado !== 'string') return { ok: false, motivo: 'las fechas del escenario no son texto' };
  if (!Array.isArray(s.elementos)) return { ok: false, motivo: 'el escenario no trae su lista de elementos' };

  const elementos: ElementoMundo[] = [];
  const descartados: ElementoDescartado[] = [];
  const ids = new Set<string>();
  s.elementos.forEach((x: unknown, indice) => {
    const id = x && typeof x === 'object' && typeof (x as { id?: unknown }).id === 'string' ? (x as { id: string }).id : undefined;
    const r = elementoArmableBienFormado(x);
    let motivo: string | null = r.ok ? null : r.motivo;
    if (!motivo && ids.has(id!)) motivo = 'id repetido';
    if (!motivo && elementos.length >= ELEMENTOS_ESCENARIO_MAX) motivo = `pasa del tope de ${ELEMENTOS_ESCENARIO_MAX} elementos`;
    if (motivo) {
      descartados.push(id === undefined ? { indice, motivo } : { indice, id, motivo });
      return;
    }
    ids.add(id!);
    elementos.push(structuredClone(x as ElementoMundo));
  });
  return {
    ok: true,
    escenario: {
      formato: FORMATO_ESCENARIO,
      version: VERSION_ESCENARIO,
      id: s.id,
      nombre: s.nombre!.trim(),
      base: s.base,
      creado: s.creado,
      actualizado: s.actualizado,
      elementos,
    },
    descartados,
  };
}

/** Un escenario sin elementos sobre un terreno, listo para guardar. El `id` lo da quien lo crea (único: p. ej. `crypto.randomUUID()`). Pura. */
export function escenarioArmadoVacio(id: string, base: string, nombre: string, ahoraIso: string): EscenarioArmadoGuardado {
  return { formato: FORMATO_ESCENARIO, version: VERSION_ESCENARIO, id, nombre: nombre.trim(), base, creado: ahoraIso, actualizado: ahoraIso, elementos: [] };
}

/** Los escenarios de un terreno, para «Mis escenarios»: del más reciente al más viejo por `actualizado`, y por nombre si empatan. Pura. */
export function escenariosDeTerreno(lista: readonly EscenarioArmadoGuardado[], base: string): EscenarioArmadoGuardado[] {
  return lista
    .filter((e) => e.base === base)
    .sort((a, b) => (a.actualizado === b.actualizado ? a.nombre.localeCompare(b.nombre) : a.actualizado < b.actualizado ? 1 : -1));
}

/**
 * Un nombre que no se repite en el terreno: el pedido si está libre; si no, «<nombre> (2)», «(3)»… (al importar un .json o al duplicar). Recorta al largo máximo. Pura.
 */
export function nombreEscenarioLibre(lista: readonly Pick<EscenarioArmadoGuardado, 'base' | 'nombre'>[], base: string, nombre: string): string {
  const usados = new Set(lista.filter((e) => e.base === base).map((e) => e.nombre));
  const limpio = nombre.trim().slice(0, NOMBRE_ESCENARIO_MAX);
  if (!usados.has(limpio)) return limpio;
  for (let n = 2; ; n++) {
    const sufijo = ` (${n})`;
    const candidato = limpio.slice(0, NOMBRE_ESCENARIO_MAX - sufijo.length) + sufijo;
    if (!usados.has(candidato)) return candidato;
  }
}
