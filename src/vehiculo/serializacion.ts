// Serialización JSON versionada del grafo (nodo `modelo-vehiculo`, D-10).
import { descartarF18MalArmado } from '../contratos/kit';
import { descartarF19MalArmado, type PapelTransmision } from '../contratos/transmision';
import type { CintaPieza, MedidaAjustable } from '../contratos/catalogo';
import type { GrafoSerializado, GrafoVehiculo, ResultadoLectura } from '../contratos/vehiculo';
import { actuadorBienFormado, camposUnionBienFormados, esUnionEnPuntoLibre, normalExtremoBienFormada, problemasGemelas, unionLibreBienFormada, escapeBienFormado, esculpidoBienFormado, FORMATO_GRAFO, materialBienFormado, mecanicaBienFormada, motorBienFormado, ruedaBienFormada, UID_LOGICA_DESCARTADA, VERSION_GRAFO, descartarCintasMalArmadas, descartarDanoMalArmado, descartarF16MalArmado, descartarF17MalArmado, descartarF20MalArmado } from '../contratos/vehiculo';
import { CATALOGO_F13, medidasDeTipo, PIEZAS_SIN_PALETA } from '../catalogo';
import { cintaDeTipo } from '../catalogo/cinta';
import { logicaBienFormada } from '../contratos/logica';
import { nombrePiezaBienFormado, normalizarNombre } from '../contratos/nombres';
import { descartarF24MalArmado } from '../motor-propio/limpiar';

export function serializarGrafo(grafo: GrafoVehiculo): GrafoSerializado {
  return { formato: FORMATO_GRAFO, version: VERSION_GRAFO, grafo: structuredClone(grafo) };
}

export function aTexto(grafo: GrafoVehiculo): string {
  return JSON.stringify(serializarGrafo(grafo));
}

/** Migraciones de versión en versión: `MIGRACIONES[n]` pasa de n a n+1. Vacío mientras solo exista la 1. */
const MIGRACIONES: Record<number, (g: unknown) => unknown> = {};

let papelPorTipo: Map<string, PapelTransmision | null> | null = null;
/** F19: el papel en la transmisión de un tipo de pieza; null si no es de ella, `undefined` si el tipo no está en el catálogo. */
function papelDeTipo(tipo: string): PapelTransmision | null | undefined {
  papelPorTipo ??= new Map([...CATALOGO_F13.piezas, ...PIEZAS_SIN_PALETA].map((d) => [d.id, d.piezaTransmision?.papel ?? null]));
  return papelPorTipo.get(tipo);
}

function esGrafo(x: unknown): x is GrafoVehiculo {
  if (!x || typeof x !== 'object') return false;
  const g = x as Record<string, unknown>;
  return Array.isArray(g.piezas) && Array.isArray(g.uniones) && Array.isArray(g.cables) && Array.isArray(g.controles);
}

/**
 * Lee un vehículo. Una pieza cuyo tipo ya no está en el catálogo se carga como «pieza faltante» (Fallos del nodo).
 * Una versión más nueva que la del juego se abre en solo lectura con el motivo.
 * F12 (D-106): la `cinta` de cada pieza se comprueba con `descartarCintasMalArmadas` y la definición de cinta de su tipo (`cintaDe`, por defecto la del catálogo,
 * `cintaDeTipo`): una velocidad que no es número, fuera del rango o en una pieza que no es cinta se quita y la pieza va a `cintasDescartadas` (se abre con la de su
 * definición). Un plano de F10 o F11 no trae cintas y se abre igual.
 * F17 (D-156): los conjuntos y las medidas de cada pieza se comprueban con `descartarF17MalArmado` y las medidas ajustables de su tipo (`medidasDe`, por defecto las del
 * catálogo, `medidasDeTipo`); lo que no vale va a `descartesF17`. Un plano de antes no los trae y se abre igual.
 * F19 (D-173, D-178): los giros, los ajustes de transmisión, `viva` e `irrompible` se comprueban con `descartarF19MalArmado` y el papel de cada tipo (`papelDe`, por defecto el
 * del catálogo); lo que no vale va a `descartesF19`.
 * F20, F22 y F23 (D-189, D-193, D-199, D-200): las relaciones, el color, el acabado, los pasos y las cotas, con `descartarF20MalArmado`; lo que no vale va a `descartesF20`.
 * F24 (D-202): los motores propios, con `descartarF24MalArmado`; lo que no vale va a `descartesF24`.
 */
export function leerGrafo(
  datos: unknown,
  tipoExiste: (tipo: string) => boolean,
  cintaDe: (tipo: string) => CintaPieza | undefined = cintaDeTipo,
  medidasDe: (tipo: string) => readonly MedidaAjustable[] | undefined = medidasDeTipo,
  papelDe: (tipo: string) => PapelTransmision | null | undefined = papelDeTipo,
): ResultadoLectura {
  let obj: unknown = datos;
  if (typeof datos === 'string') {
    try {
      obj = JSON.parse(datos);
    } catch {
      return { ok: false, motivo: 'el archivo no es JSON válido' };
    }
  }
  if (!obj || typeof obj !== 'object' || (obj as { formato?: unknown }).formato !== FORMATO_GRAFO) {
    return { ok: false, motivo: 'no es un vehículo de Blocky' };
  }
  const s = obj as GrafoSerializado;
  let version = Number(s.version);
  let grafo: unknown = s.grafo;
  let migrado = false;
  let soloLectura = false;
  let motivo: string | undefined;
  if (!Number.isInteger(version) || version < 1) return { ok: false, motivo: 'versión desconocida' };
  if (version > VERSION_GRAFO) {
    soloLectura = true;
    motivo = `el plano es de una versión más nueva (${version}) que la del juego (${VERSION_GRAFO})`;
  }
  while (version < VERSION_GRAFO) {
    const m = MIGRACIONES[version];
    if (!m) {
      soloLectura = true;
      motivo = `no hay migración de la versión ${version}`;
      break;
    }
    grafo = m(grafo);
    version++;
    migrado = true;
  }
  if (!esGrafo(grafo)) return { ok: false, motivo: 'al vehículo le faltan piezas, uniones, cables o controles' };
  const g = structuredClone(grafo);
  // `soldadura` es el id de un grupo (texto): cualquier otra cosa en ese campo se descarta y la pieza queda sin soldar.
  for (const p of g.piezas) if (p.soldadura !== undefined && (typeof p.soldadura !== 'string' || p.soldadura === '')) delete p.soldadura;
  // `esculpido` es opcional (D-29): un plano de antes no lo trae; si viene mal armado, la pieza se abre sin esculpir.
  const esculpidosDescartados: string[] = [];
  for (const p of g.piezas) {
    if (p.esculpido !== undefined && !esculpidoBienFormado(p.esculpido)) (delete p.esculpido, esculpidosDescartados.push(p.uid));
  }
  // `material` y `motor` son opcionales (D-33): un plano de antes no los trae y se abre igual; si vienen mal armados, la pieza se abre sin ellos.
  const camposDescartados: string[] = [];
  // `nombre` (F5, D-38) es opcional y único en el vehículo: uno mal armado, vacío o repetido (gana la primera pieza que lo lleva) se descarta en esa pieza.
  const nombresUsados = new Set<string>();
  for (const p of g.piezas) {
    let descartado = false;
    if (p.nombre !== undefined) {
      const norm = nombrePiezaBienFormado(p.nombre) ? normalizarNombre(p.nombre) : null;
      if (norm === null || nombresUsados.has(norm)) (delete p.nombre, (descartado = true));
      else nombresUsados.add(norm);
    }
    if (p.material !== undefined && !materialBienFormado(p.material)) (delete p.material, (descartado = true));
    // `motor.mecanica` (F6) es opcional: si viene mal armada, se descarta solo ella y el motor se abre con sus cilindros (calculado como antes de F6).
    if (p.motor && typeof p.motor === 'object' && p.motor.mecanica !== undefined && !mecanicaBienFormada(p.motor.mecanica)) (delete p.motor.mecanica, (descartado = true));
    if (p.motor !== undefined && !motorBienFormado(p.motor)) (delete p.motor, (descartado = true));
    // `escape` (F6, D-40) sigue el mismo patrón.
    if (p.escape !== undefined && !escapeBienFormado(p.escape)) (delete p.escape, (descartado = true));
    // `actuador` (D-39) y `rueda` (D-43) siguen el mismo patrón: opcionales, y si vienen mal armados la pieza se abre sin ellos.
    if (p.actuador !== undefined && !actuadorBienFormado(p.actuador)) (delete p.actuador, (descartado = true));
    if (p.rueda !== undefined && !ruedaBienFormada(p.rueda)) (delete p.rueda, (descartado = true));
    // `espejada` (F10, D-92) solo vale `true`: cualquier otra cosa se descarta y la pieza se abre sin reflejar.
    if (p.espejada !== undefined && (p.espejada as unknown) !== true) (delete p.espejada, (descartado = true));
    if (descartado) camposDescartados.push(p.uid);
  }
  // `gemela` (F10, D-92): una que no existe, apunta a sí misma o no es recíproca se descarta (se miran todas antes de quitar ninguna); el modo espejo sigue sin ella.
  const gemelasRotas = new Set(problemasGemelas(g).map((x) => x.pieza));
  for (const p of g.piezas) {
    if (!gemelasRotas.has(p.uid)) continue;
    delete p.gemela;
    if (!camposDescartados.includes(p.uid)) camposDescartados.push(p.uid);
  }
  // Uniones en un punto libre (F10, D-90): una `normal` mal armada se quita sola; si aun así la unión no está bien armada, se quita entera (sin ancla no dice dónde une).
  const unionesDescartadas: string[] = [];
  for (const u of g.uniones) {
    for (const e of [u.a, u.b]) if (e && !normalExtremoBienFormada(e)) delete e.normal;
  }
  g.uniones = g.uniones.filter((u) => {
    if (!u.a || !u.b || !esUnionEnPuntoLibre(u) || (unionLibreBienFormada(u) && camposUnionBienFormados(u))) return true;
    unionesDescartadas.push(u.uid);
    return false;
  });
  // Campos BL-MEC de una unión (`ancla`, `eje`, `recorrido`): opcionales; si vienen mal armados, la unión se abre sin ellos (con su punto y su normal).
  for (const u of g.uniones) {
    if (!camposUnionBienFormados(u)) (delete u.ancla, delete u.eje, delete u.recorrido);
  }
  // `logica` (F5, D-38) es opcional: un plano de F4 no la trae y se abre igual. Una lógica mal armada se descarta entera y el plano abre sin ella, avisándolo.
  let logicaDescartada = false;
  if (g.logica !== undefined && !logicaBienFormada(g.logica)) (delete g.logica, (logicaDescartada = true), camposDescartados.push(UID_LOGICA_DESCARTADA));
  // `anclaBanco` (D-44) es opcional: si no es el uid de una pieza del vehículo, se descarta y el vehículo queda suelto en la mesa.
  if (g.anclaBanco !== undefined && !(typeof g.anclaBanco === 'string' && g.piezas.some((p) => p.uid === g.anclaBanco))) delete g.anclaBanco;
  const faltantes = g.piezas.filter((p) => !tipoExiste(p.tipo)).map((p) => p.uid);
  const base = { ok: true as const, grafo: g, faltantes, migrado, soloLectura, ...(esculpidosDescartados.length ? { esculpidosDescartados } : {}), ...(camposDescartados.length ? { camposDescartados } : {}), ...(logicaDescartada ? { logicaDescartada } : {}), ...(unionesDescartadas.length ? { unionesDescartadas } : {}) };
  const leido: ResultadoLectura = motivo !== undefined ? { ...base, motivo } : base;
  const conCintas = descartarCintasMalArmadas(leido, (tipo) => cintaDe(tipo) !== undefined, (tipo) => cintaDe(tipo)?.velocidadMs);
  // F13 (D-121, pedido de BL-T13-CONTRATOS): el daño mal armado (abolladura fuera de 0–1, punto no numérico, `rota` que no es `true`) se quita y el plano abre
  // intacto en eso; los uids van a `danosDescartados` para el aviso (`motivoDanosDescartados`).
  // F16 (D-138, D-143, pedido de BL-T16-CONTRATOS): los dibujos que ya no son los de su malla y los conectores mal armados se quitan aquí, a la vista; repetirlo no
  // cambia nada (hoy `descartarDanoMalArmado` también lo llama).
  // F18 (D-159): el kit, al final: sus etapas nombran las piezas que quedaron.
  // F20, F22 y F23: las relaciones, al final también, porque nombran piezas y uniones; las cotas y los pasos, tras los dibujos de F16.
  return descartarF24MalArmado(descartarF20MalArmado(descartarF19MalArmado(descartarF18MalArmado(descartarF17MalArmado(descartarF16MalArmado(descartarDanoMalArmado(conCintas)), medidasDe)), papelDe)));
}

/** F13: por qué se quitó el daño de un plano, para el aviso al abrirlo: «» si no se quitó nada. Pura. */
export function motivoDanosDescartados(r: ResultadoLectura): string {
  if (!r.ok || !r.danosDescartados?.length) return '';
  const n = r.danosDescartados.length;
  return n === 1
    ? 'Una pieza o unión traía un daño que no se puede leer: se abre sin ese daño.'
    : `${n} piezas o uniones traían un daño que no se puede leer: se abren sin ese daño.`;
}

/** Por qué se quitó la velocidad de las cintas de un plano, para el aviso al abrirlo: «» si no se quitó ninguna. Pura. */
export function motivoCintasDescartadas(r: ResultadoLectura): string {
  if (!r.ok || !r.cintasDescartadas?.length) return '';
  const n = r.cintasDescartadas.length;
  return n === 1
    ? 'Una cinta traía una velocidad que no es un número, fuera de su rango o en una pieza que no es cinta: se abre con la velocidad de su pieza.'
    : `${n} cintas traían una velocidad que no es un número, fuera de su rango o en una pieza que no es cinta: se abren con la velocidad de su pieza.`;
}
