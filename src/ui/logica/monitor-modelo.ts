// Nodo `interfaz-informacion` (F5, D-38): lo que dice el monitor de la lógica al probar (`MonitorLogica.md`). Puro: recibe la lógica y el `EstadoLogica` del paso y devuelve filas, avisos y las dos placas.
// No cambia nada. Toda cifra lleva su unidad; lo que no se puede leer sale «—» con su motivo.
import type { Uid } from '../../contratos/comunes';
import type { EstadoLogica, LogicaVehiculo, UnidadLogica } from '../../contratos/logica';
import { TOPE_BLOQUES_POR_PASO, UNIDAD_DE_SENSOR } from '../../contratos/logica';
import { nombreMarcha } from '../../contratos/transmision';
import type { ContextoFrase } from '../../editor/logica/frases';
import { fichasAvanzada, fichasRegla, textoLeido, textoValor } from '../../editor/logica/frases';
import { bloquesDeRegla, listarReglas, NOMBRE_SENSOR } from '../../editor/logica/regla';
import type { SensorNumerico } from '../../editor/logica/regla';

export interface ContextoMonitor extends ContextoFrase {
  /** La tecla de grupo (1 a 9) que mueve la pieza con la acción directa, si tiene. */
  grupo?(uid: Uid): number | null;
}

export interface FilaMonitor {
  /** El `id` de la salida de la regla. */
  id: string;
  numero: number;
  encendida: boolean;
  /** La regla en una frase corta: «Cuando velocidad > 200 km/h → aleta a 70°». */
  frase: string;
  /** Lo que leyeron los sensores que la decidieron, con su unidad: «velocidad 212 km/h». */
  lecturas: string[];
  /** «gana», «pierde con la 2» o '' si no disputa nada. */
  etiqueta: string;
  gana: boolean;
}

export interface ResumenMonitor {
  modo: string | null;
  encendidas: number;
  total: number;
  filas: FilaMonitor[];
  /** «La regla 2 manda en «aleta»: la tecla 2 no la mueve ahora.» o null. */
  avisoManda: string | null;
  /** «Lógica cortada en este paso…» o null. */
  avisoCorte: string | null;
  /** La pieza en disputa y quién manda; null si ninguna regla está encendida sobre una pieza. */
  pie: string | null;
}

const nombrePieza = (uid: Uid | undefined, c: ContextoFrase): string => (uid && c.nombre(uid)) || 'pieza';

function textoLectura(logica: LogicaVehiculo, id: string, estado: EstadoLogica, c: ContextoFrase): string | null {
  const b = logica.bloques.find((x) => x.id === id);
  const l = estado.lecturas.find((x) => x.bloque === id);
  if (!b || b.tipo !== 'sensor' || !l) return null;
  const s = b.parametros.sensor;
  const nombre = s === 'posicion' ? `posición de ${nombrePieza(b.parametros.pieza, c)}` : s === 'llego' ? `${nombrePieza(b.parametros.pieza, c)} llegó` : NOMBRE_SENSOR[s as SensorNumerico].toLowerCase();
  if (l.valor === null) return `${nombre} —${l.motivo ? ` (${l.motivo})` : ''}`;
  if (s === 'llego') return `${nombre}: ${l.valor >= 0.5 ? 'sí' : 'no'}`;
  const unidad: UnidadLogica = s === 'posicion' ? l.unidad : UNIDAD_DE_SENSOR[s as SensorNumerico];
  return `${nombre} ${textoLeido(s, l.valor, unidad)}`;
}

/** Lo que llevan dentro el temporizador y la rampa de una regla (`EstadoLogica.internos`): «esperando · faltan 0,4 s», «rampa 12 ° → 30 °». Un umbral no añade nada: ya se ve en encendida o apagada. */
function textosInternos(logica: LogicaVehiculo, idSalida: string, estado: EstadoLogica): string[] {
  if (!estado.internos?.length) return [];
  const mios = bloquesDeRegla(logica, idSalida);
  const out: string[] = [];
  for (const n of estado.internos) {
    if (!mios.has(n.bloque)) continue;
    if (n.tipo === 'temporizador' && n.faltaS !== undefined) out.push(`esperando · faltan ${textoValor(n.faltaS, 's', 1)}`);
    else if (n.tipo === 'rampa' && n.valor !== null && n.haciaValor !== undefined && Math.abs(n.haciaValor - n.valor) > 1e-6) {
      out.push(`rampa ${textoValor(n.valor, n.unidad)} → ${textoValor(n.haciaValor, n.unidad)}`);
    }
  }
  return out;
}

/** Arma el resumen de un paso. Sin lógica o sin estado no hay nada que mostrar (`filas` vacío, 0 de 0). */
export function resumenMonitor(logica: LogicaVehiculo | null, estado: EstadoLogica | null, c: ContextoMonitor): ResumenMonitor {
  const modoInicial = estado ? estado.modo : (logica?.modos[0] ?? null);
  const vacio: ResumenMonitor = { modo: modoInicial, encendidas: 0, total: 0, filas: [], avisoManda: null, avisoCorte: null, pie: null };
  if (!logica) return vacio;
  const items = listarReglas(logica);
  const numeroDe = new Map(items.map((it, i) => [it.id, i + 1]));
  const filas: FilaMonitor[] = items.map((it, i) => {
    const s = estado?.salidas.find((x) => x.bloque === it.id);
    const fichas = it.sencilla ? fichasRegla(it.sencilla, c) : fichasAvanzada(logica, it.id, c);
    const mando = estado?.mandos.find((m) => m.gana === it.id || m.pierde === it.id);
    const gana = !!mando && mando.gana === it.id;
    const pierde = !!mando && mando.pierde === it.id;
    return {
      id: it.id,
      numero: i + 1,
      encendida: !!s?.activa,
      frase: fichas.map((f) => f.texto).join(' '),
      lecturas: estado && s ? [...s.decididaPor.map((id) => textoLectura(logica, id, estado, c)).filter((t): t is string => t !== null), ...textosInternos(logica, it.id, estado)] : [],
      etiqueta: gana ? 'gana' : pierde ? `pierde con la ${numeroDe.get(mando!.gana) ?? '?'}` : '',
      gana,
    };
  });
  const encendidas = filas.filter((f) => f.encendida).length;
  let avisoManda: string | null = null;
  const directa = estado?.mandos.find((m) => m.pierde === 'directa');
  if (directa) {
    const n = numeroDe.get(directa.gana);
    const g = c.grupo?.(directa.pieza);
    avisoManda = `La regla ${n ?? '?'} manda en «${nombrePieza(directa.pieza, c)}»: ${g ? `la tecla ${g}` : 'la acción directa'} no la mueve ahora.`;
  }
  let pie: string | null = null;
  const m0 = estado?.mandos[0];
  if (m0) {
    const salida = estado!.salidas.find((x) => x.bloque === m0.gana);
    const valor = salida?.valor;
    const u = c.unidad(m0.pieza);
    const b = logica.bloques.find((x) => x.id === m0.gana);
    const comoSeLee = (v: number) => (b?.tipo === 'mandar-pieza' && b.parametros.orden === 'marcha' ? `marcha ${nombreMarcha(v)}` : u ? textoValor(v, u) : textoValor(Math.round(v * 100), '%'));
    pie = `«${nombrePieza(m0.pieza, c)}»: manda la regla ${numeroDe.get(m0.gana) ?? '?'}${valor !== undefined ? ` (${comoSeLee(valor)})` : ''}.`;
  } else if (estado && filas.length > 0 && encendidas === 0) pie = 'Ninguna regla está encendida: manda la acción directa.';
  const avisoCorte = estado?.cortada
    ? `Lógica cortada en este paso: pasó el tope de ${TOPE_BLOQUES_POR_PASO} bloques (${Math.min(estado.bloquesEvaluados, TOPE_BLOQUES_POR_PASO)} de ${TOPE_BLOQUES_POR_PASO}). El vehículo sigue; simplifica las reglas.`
    : null;
  return { modo: modoInicial, encendidas, total: filas.length, filas, avisoManda, avisoCorte, pie };
}

/** El texto de la placa de lógica: «Lógica 2 de 3», o «Lógica — de 3» antes del primer paso (nunca 0). */
export function textoPlacaLogica(r: ResumenMonitor, hayEstado: boolean): string {
  return `Lógica ${hayEstado ? r.encendidas : '—'} de ${r.total}`;
}
