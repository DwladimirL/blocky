// Lenguaje de texto de la lógica (D-37, D-38): `textoABloques` y `bloquesATexto`. Puro: sin pantalla, sin física y sin ejecutar nunca el texto (el analizador está escrito a mano).
// La guía para el jugador está en `README.md` de esta carpeta.
import type { BuscarDef, ErrorTexto, LogicaVehiculo, ResultadoTexto, TextoABloques, BloquesATexto } from '../../contratos/logica';
import { LARGO_MAX_MODO, logicaBienFormada, MAX_BLOQUES_ARCHIVO, MAX_MODOS } from '../../contratos/logica';
import { nombrePiezaBienFormado, normalizarNombre } from '../../contratos/nombres';
import type { GrafoVehiculo } from '../../contratos/vehiculo';
import { problemasDeLogica } from './marcha';
import type { ReglaAst } from './ast';
import { Bajador, ErrorBajar } from './bajar';
import { logicaATexto } from './imprimir';
import { lexLinea } from './lexico';
import { COMILLAS } from './palabras';
import { ErrorLinea, parsearLinea } from './parser';
import { lineasDeNota, subirLogica } from './subir';

export { nombreATexto, numeroATexto } from './imprimir';

interface ReglaLeida {
  linea: number;
  regla: ReglaAst;
}

/**
 * Del texto a los bloques. Un texto con errores devuelve `ok: false` con todos los que encuentra (línea y columna desde 1, mensaje en español) y no cambia nada;
 * un texto vacío es una lógica vacía. Un nombre de pieza o de modo que no existe es un error con su sugerencia por parecido y nunca se crea.
 * Los bloques salen con ids `b1`, `b2`… en el orden del texto; los comentarios (`#`) pasan a la nota de la salida de la regla de abajo.
 */
export const textoABloques: TextoABloques = (texto, grafo, def) => {
  const errores: ErrorTexto[] = [];
  const lineas = String(texto).split(/\r\n|\r|\n/);
  const falla = (linea: number, columna: number, mensaje: string, sugerencia?: string, cambio?: { largo?: number; reemplazo?: string }) => {
    const e: ErrorTexto = { linea, columna, mensaje };
    if (sugerencia) e.sugerencia = sugerencia;
    // Cuánto subrayar: lo que dice quien encontró el error o, si no lo dice, la palabra, el número o el nombre entre comillas que empieza en esa columna.
    const largo = cambio?.largo ?? largoEnColumna(lineas[linea - 1] ?? '', columna);
    if (largo !== undefined) e.largo = largo;
    if (cambio?.reemplazo !== undefined) e.reemplazo = cambio.reemplazo;
    errores.push(e);
  };

  const reglas: ReglaLeida[] = [];
  let modos: string[] = [];
  let lineaModos = 0;
  let pendientes: string[] = [];

  lineas.forEach((cruda, k) => {
    const linea = k + 1;
    const lx = lexLinea(cruda);
    if (lx.error) {
      falla(linea, lx.error.columna, lx.error.mensaje, lx.error.sugerencia, lx.error.mensaje.startsWith('Carácter') ? { largo: 1 } : undefined);
      pendientes = [];
      return;
    }
    if (lx.toks.length <= 1) {
      if (lx.comentario !== null) pendientes.push(lx.comentario);
      return;
    }
    try {
      const r = parsearLinea(lx.toks, linea);
      if (r.tipo === 'modos') {
        if (lineaModos) {
          falla(linea, r.columna, `Ya hay una línea «modos:» (la ${lineaModos}); los modos se escriben en una sola.`);
        } else {
          lineaModos = linea;
          const vistos = new Set<string>();
          for (const nombre of r.nombres) {
            const n = normalizarNombre(nombre.texto);
            if (!nombrePiezaBienFormado(nombre.texto) || nombre.texto.trim().length > LARGO_MAX_MODO) {
              falla(linea, nombre.pos?.columna ?? 1, `El nombre del modo «${nombre.texto}» no sirve: va de 1 a ${LARGO_MAX_MODO} caracteres.`);
            } else if (vistos.has(n)) {
              falla(linea, nombre.pos?.columna ?? 1, `El modo «${nombre.texto}» está repetido.`);
            } else {
              vistos.add(n);
              modos.push(nombre.texto.trim());
            }
          }
          if (modos.length > MAX_MODOS) {
            falla(linea, r.columna, `Hay demasiados modos (a lo más ${MAX_MODOS}).`);
            modos = modos.slice(0, MAX_MODOS);
          }
        }
        if (lx.comentario !== null) pendientes.push(lx.comentario);
        return;
      }
      const notas = [...pendientes];
      if (lx.comentario !== null) notas.push(lx.comentario);
      pendientes = [];
      reglas.push({ linea, regla: { ...r.regla, notas } });
    } catch (e) {
      if (!(e instanceof ErrorLinea)) throw e;
      falla(linea, e.columna, e.mensaje, e.sugerencia, e.cambio);
      pendientes = [];
    }
  });

  const bajador = new Bajador(grafo, def, modos);
  const ids: { id: string; linea: number }[] = [];
  for (const { linea, regla } of reglas) {
    try {
      ids.push({ id: bajador.regla(regla, linea), linea });
    } catch (e) {
      if (!(e instanceof ErrorBajar)) throw e;
      falla(e.pos.linea, e.pos.columna, e.mensaje, e.sugerencia, e.cambio);
    }
  }
  // Un comentario que quedó sin regla debajo se guarda con la última regla (si no hay ninguna, no se guarda).
  if (errores.length === 0 && pendientes.length > 0) {
    const ultimo = ids[ids.length - 1];
    const b = ultimo ? bajador.bloques.find((x) => x.id === ultimo.id) : undefined;
    if (b) {
      const extra = lineasDeNota(pendientes.join('\n'));
      b.nota = [...lineasDeNota(b.nota), ...extra].join('\n');
    }
  }

  if (errores.length === 0 && bajador.bloques.length > MAX_BLOQUES_ARCHIVO) {
    falla(1, 1, `Esta lógica es demasiado grande: ${bajador.bloques.length} bloques (a lo más ${MAX_BLOQUES_ARCHIVO}).`, 'Divide las reglas o quita las que no uses.');
  }
  const logica: LogicaVehiculo = { modos, bloques: bajador.bloques };
  if (errores.length === 0) {
    if (!logicaBienFormada(logica)) {
      falla(1, 1, 'El texto da una lógica con valores fuera de lo permitido.', 'Revisa los números y los nombres: ninguno puede ser enorme ni llevar caracteres raros.');
    } else {
      // Red de seguridad: lo que `validarLogica` encuentre se señala en la línea de la regla que creó ese bloque.
      for (const p of problemasDeLogica(logica, grafo, def)) {
        if (p.sinCaja) continue;
        const lugar = bajador.lugares.get(p.bloque);
        falla(lugar?.linea ?? 1, lugar?.columna ?? 1, p.motivo);
      }
    }
  }

  errores.sort((a, b) => a.linea - b.linea || a.columna - b.columna);
  const resultado: ResultadoTexto = errores.length ? { ok: false, errores } : { ok: true, logica };
  return resultado;
};

/**
 * De los bloques al texto normalizado. Vale para cualquier lógica, también la armada con botones: los bloques que varias reglas comparten se repiten en cada regla.
 * `def` es opcional: con él, las piezas sin nombre propio se llaman «<tipo> <n>» y se omite el verbo de la orden por defecto; sin él, se nombran con el id de su tipo.
 * Lo que no se puede decir (una ranura vacía, una pieza que ya no está) sale como «???».
 */
export const bloquesATexto: BloquesATexto = (logica, grafo, def) => logicaATexto(logica.modos, subirLogica(logica, grafo, def));

/**
 * Cuántos caracteres ocupa lo que empieza en `columna` (desde 1): un nombre entre comillas (hasta la que cierra, o hasta el final si falta), un número, una palabra
 * o un símbolo. `undefined` si en esa columna no hay nada (el final de la línea o un espacio): ahí el error señala un lugar, no un trozo.
 */
export function largoEnColumna(linea: string, columna: number): number | undefined {
  const i = columna - 1;
  const c = linea[i];
  if (c === undefined || /\s/.test(c) || c === '#') return undefined;
  if (COMILLAS.includes(c)) {
    for (let j = i + 1; j < linea.length; j++) {
      if (linea[j] === '\\') {
        j++;
        continue;
      }
      if (COMILLAS.includes(linea[j] as string)) return j + 1 - i;
    }
    return linea.length - i;
  }
  const m = /^(?:[-−]?\d+(?:[.,]\d+)?|[\p{L}_][\p{L}\p{N}_]*(?:\/\p{L}+)?|\?+|>=|<=|==)/u.exec(linea.slice(i));
  return m ? m[0].length : 1;
}

/** El texto normalizado de un texto (texto → bloques → texto), o sus errores. */
export function normalizarTexto(texto: string, grafo: GrafoVehiculo, def: BuscarDef): { ok: true; texto: string } | { ok: false; errores: ErrorTexto[] } {
  const r = textoABloques(texto, grafo, def);
  return r.ok ? { ok: true, texto: bloquesATexto(r.logica, grafo, def) } : r;
}
