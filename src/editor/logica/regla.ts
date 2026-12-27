// Nodo `editor-construccion` (F5, D-37, D-38): el modo sencillo del editor de lógica. Una REGLA es una salida con todo lo que la enciende:
// «cuando ‹condición› → ‹pieza› a ‹objetivo›». Este archivo es puro (sin DOM, sin Three): traduce entre la regla que el jugador arma con botones y
// los bloques canónicos de `src/contratos/logica.ts`, que son lo único que se guarda. Nada aquí nombra un objeto concreto: las piezas y los modos son datos.
//
// Lo que el modo sencillo sabe armar (todo lo demás se lee como «regla avanzada» y se conserva intacto):
//   cuando = términos unidos con «y» o con «o» (cada uno puede llevar «no») y, si se quiere, «después de N s»;
//   término = tecla · modo · sensor con comparación y umbral (con histéresis) · actuador que llegó o su posición;
//   entonces = mover un actuador a un objetivo (con rampa) · mandar una orden a una pieza con intensidad (con rampa) · cambiar de modo.
import type { Uid } from '../../contratos/comunes';
import type { BloqueLogica, LogicaVehiculo, ModoTecla, OperadorComparar, SensorLogica, UnidadLogica } from '../../contratos/logica';
import { esSalida, UNIDAD_DE_SENSOR } from '../../contratos/logica';
import type { TipoOrden } from '../../contratos/ordenes';
import { MAX_MARCHAS, REVERSA, type PedidoMarcha } from '../../contratos/transmision';

export type SensorNumerico = Exclude<SensorLogica, 'posicion' | 'llego'>;

/** Una condición simple. `apaga` es la histéresis: con `>` es el valor bajo el que se apaga; con `<`, el valor sobre el que se apaga (solo esas dos comparaciones). */
export type EntradaCuando =
  | { tipo: 'tecla'; grupo: number; modo: ModoTecla }
  | { tipo: 'modo'; modo: string }
  | { tipo: 'sensor'; sensor: SensorNumerico; op: OperadorComparar; valor: number; apaga?: number }
  | { tipo: 'pieza-llego'; pieza?: Uid }
  | { tipo: 'pieza-posicion'; pieza?: Uid; op: OperadorComparar; valor: number; apaga?: number };

export interface TerminoRegla {
  entrada: EntradaCuando;
  negado: boolean;
}

export interface CuandoRegla {
  terminos: TerminoRegla[];
  /** Cómo se unen los términos cuando hay más de uno. */
  union: 'y' | 'o';
  /** «Después de N s»: la condición tiene que durar N s encendida (0 = sin espera). */
  despuesS: number;
}

export type EntoncesRegla =
  | { tipo: 'mover'; pieza?: Uid; objetivo: number; rampaS: number }
  | { tipo: 'potencia'; pieza?: Uid; orden: TipoOrden; intensidad: number; rampaS: number }
  /** F19 (D-179): subir o bajar una marcha, o poner una. Sin `pieza`, la primera caja del vehículo. */
  | { tipo: 'marcha'; pieza?: Uid; marcha: PedidoMarcha }
  | { tipo: 'modo'; a: string | null };

export interface ReglaSencilla {
  cuando: CuandoRegla;
  entonces: EntoncesRegla;
  /** El comentario del jugador sobre la salida: el editor lo conserva (D-38). */
  nota?: string;
}

/** Una regla de la lista: su salida y, si cabe en el modo sencillo, su forma sencilla. `sencilla` null = «regla avanzada». */
export interface ItemRegla {
  /** El `id` de la salida: identifica la regla mientras exista. */
  id: string;
  sencilla: ReglaSencilla | null;
  /** Cuántos bloques lleva (la salida y todo lo que la alimenta). */
  bloques: number;
}

/** Los pasos y rangos de las barras de un sensor numérico (`TODO(spec)` en `EditorLogica.md`: los pasos los propuso BL-P3). */
export interface RangoBarra {
  min: number;
  max: number;
  paso: number;
  unidad: UnidadLogica;
  decimales: number;
}

export const RANGO_SENSOR: Record<SensorNumerico, RangoBarra> = {
  velocidad: { min: 0, max: 400, paso: 5, unidad: 'km/h', decimales: 0 },
  altitud: { min: 0, max: 2000, paso: 10, unidad: 'm', decimales: 0 },
  inclinacion: { min: -90, max: 90, paso: 5, unidad: '°', decimales: 0 },
  aceleracion: { min: -5, max: 5, paso: 0.1, unidad: 'g', decimales: 1 },
  rpm: { min: 0, max: 10000, paso: 100, unidad: 'rpm', decimales: 0 },
  marcha: { min: REVERSA, max: MAX_MARCHAS, paso: 1, unidad: '', decimales: 0 },
  energia: { min: 0, max: 100, paso: 5, unidad: '%', decimales: 0 },
  tiempo: { min: 0, max: 600, paso: 0.1, unidad: 's', decimales: 1 },
};

export const SENSORES_NUMERICOS = Object.keys(RANGO_SENSOR) as SensorNumerico[];

export const NOMBRE_SENSOR: Record<SensorNumerico, string> = {
  velocidad: 'Velocidad',
  altitud: 'Altitud',
  inclinacion: 'Inclinación',
  aceleracion: 'Aceleración',
  rpm: 'rpm del motor',
  marcha: 'Marcha',
  energia: 'Energía',
  tiempo: 'Tiempo',
};

/** El sujeto de cada sensor en una frase: «la velocidad pasa de 200 km/h». */
export const SUJETO_SENSOR: Record<SensorNumerico, string> = {
  velocidad: 'la velocidad',
  altitud: 'la altitud',
  inclinacion: 'la inclinación',
  aceleracion: 'la aceleración',
  rpm: 'las rpm del motor',
  marcha: 'la marcha',
  energia: 'la energía',
  tiempo: 'el tiempo desde que empezó la prueba',
};

/** Las rampas que ofrece el editor, en s (0 = sin rampa). */
export const RAMPAS_S = [0, 0.5, 1, 2] as const;
/** «Después de» va de 0 a este tope, en pasos de 0,1 s. */
export const MAX_DESPUES_S = 10;

const redondear = (x: number, d = 4) => Math.round(x * 10 ** d) / 10 ** d;

// — Lectura: de los bloques a la regla —

/** Los `id` de los bloques de los que depende `id` (sin contarlo), sin repetir y sin colgarse con ciclos. */
function ancestros(porId: Map<string, BloqueLogica>, id: string): Set<string> {
  const vistos = new Set<string>();
  const pila = [...(porId.get(id)?.entradas ?? [])];
  while (pila.length) {
    const e = pila.pop()!;
    if (e === '' || vistos.has(e) || e === id) continue;
    const b = porId.get(e);
    if (!b) continue;
    vistos.add(e);
    pila.push(...b.entradas);
  }
  return vistos;
}

/** Los bloques de una regla: su salida y todo lo que la alimenta. */
export function bloquesDeRegla(logica: LogicaVehiculo, idSalida: string): Set<string> {
  const porId = new Map(logica.bloques.map((b) => [b.id, b]));
  if (!porId.has(idSalida)) return new Set();
  const s = ancestros(porId, idSalida);
  s.add(idSalida);
  return s;
}

/** Lo que solo esta salida usa: se va con ella; lo que otra salida también usa se queda. */
function exclusivos(logica: LogicaVehiculo, idSalida: string): Set<string> {
  const porId = new Map(logica.bloques.map((b) => [b.id, b]));
  const mios = bloquesDeRegla(logica, idSalida);
  const ajenos = new Set<string>();
  for (const b of logica.bloques) {
    if (b.id === idSalida || !esSalida(b)) continue;
    ajenos.add(b.id);
    for (const a of ancestros(porId, b.id)) ajenos.add(a);
  }
  return new Set([...mios].filter((x) => x === idSalida || !ajenos.has(x)));
}

function leerTermino(porId: Map<string, BloqueLogica>, id: string): TerminoRegla | null {
  let b = porId.get(id);
  if (!b) return null;
  let negado = false;
  if (b.tipo === 'no') {
    negado = true;
    b = porId.get(b.entradas[0] ?? '');
    if (!b) return null;
  }
  const entrada = ((): EntradaCuando | null => {
    switch (b.tipo) {
      case 'tecla':
        return { tipo: 'tecla', grupo: b.parametros.grupo, modo: b.parametros.modo };
      case 'modo-es':
        return { tipo: 'modo', modo: b.parametros.modo };
      case 'sensor':
        return b.parametros.sensor === 'llego' ? { tipo: 'pieza-llego', ...(b.parametros.pieza ? { pieza: b.parametros.pieza } : {}) } : null;
      case 'umbral': {
        const s = porId.get(b.entradas[0] ?? '');
        if (s?.tipo !== 'sensor' || s.parametros.sensor === 'llego') return null;
        const subiendo = b.parametros.enciende >= b.parametros.apaga;
        const op: OperadorComparar = subiendo ? '>' : '<';
        const apaga = b.parametros.apaga === b.parametros.enciende ? undefined : b.parametros.apaga;
        return s.parametros.sensor === 'posicion'
          ? { tipo: 'pieza-posicion', ...(s.parametros.pieza ? { pieza: s.parametros.pieza } : {}), op, valor: b.parametros.enciende, ...(apaga !== undefined ? { apaga } : {}) }
          : { tipo: 'sensor', sensor: s.parametros.sensor, op, valor: b.parametros.enciende, ...(apaga !== undefined ? { apaga } : {}) };
      }
      case 'comparar': {
        const izq = porId.get(b.entradas[0] ?? '');
        const der = porId.get(b.entradas[1] ?? '');
        if (izq?.tipo !== 'sensor' || der?.tipo !== 'numero' || izq.parametros.sensor === 'llego' || b.parametros.tolerancia !== undefined) return null;
        const op = b.parametros.operador;
        return izq.parametros.sensor === 'posicion'
          ? { tipo: 'pieza-posicion', ...(izq.parametros.pieza ? { pieza: izq.parametros.pieza } : {}), op, valor: der.parametros.valor }
          : { tipo: 'sensor', sensor: izq.parametros.sensor, op, valor: der.parametros.valor };
      }
      default:
        return null;
    }
  })();
  return entrada ? { entrada, negado } : null;
}

function leerCuando(porId: Map<string, BloqueLogica>, id: string): CuandoRegla | null {
  let b = porId.get(id);
  if (!b) return null;
  let despuesS = 0;
  if (b.tipo === 'temporizador') {
    if (b.parametros.retardoApagadoS !== 0 || !(b.parametros.retardoEncendidoS > 0)) return null;
    despuesS = b.parametros.retardoEncendidoS;
    b = porId.get(b.entradas[0] ?? '');
    if (!b) return null;
  }
  const union: 'y' | 'o' = b.tipo === 'o' ? 'o' : 'y';
  const ids = b.tipo === 'y' || b.tipo === 'o' ? b.entradas : [b.id];
  if (ids.length === 0) return null;
  const terminos: TerminoRegla[] = [];
  for (const t of ids) {
    const r = leerTermino(porId, t);
    if (!r) return null;
    terminos.push(r);
  }
  return { terminos, union, despuesS };
}

/** La regla sencilla de la salida `idSalida`, o null si usa algo que el modo sencillo no arma (bloques sueltos, mezclas de «y» con «o», sensores como valor…). */
export function leerRegla(logica: LogicaVehiculo, idSalida: string): ReglaSencilla | null {
  const porId = new Map(logica.bloques.map((b) => [b.id, b]));
  const s = porId.get(idSalida);
  if (!s || !esSalida(s)) return null;
  const nota = s.nota !== undefined ? { nota: s.nota } : {};
  const cuando = leerCuando(porId, s.entradas[0] ?? '');
  if (!cuando) return null;
  /** La entrada de valor con rampa: `rampa(elegir(cuándo, objetivo, reposo))`, la forma con que el editor hace que un objetivo llegue poco a poco. */
  const conRampa = (): { valor: number; rampaS: number } | null => {
    const r = porId.get(s.entradas[1] ?? '');
    if (r?.tipo !== 'rampa' || !(r.parametros.duracionS > 0)) return null;
    const e = porId.get(r.entradas[0] ?? '');
    if (e?.tipo !== 'elegir' || e.entradas[0] !== s.entradas[0]) return null;
    const obj = porId.get(e.entradas[1] ?? '');
    const rep = porId.get(e.entradas[2] ?? '');
    if (obj?.tipo !== 'numero' || rep?.tipo !== 'numero') return null;
    return { valor: obj.parametros.valor, rampaS: r.parametros.duracionS };
  };
  switch (s.tipo) {
    case 'mover-actuador': {
      if (s.entradas.length === 1 && s.parametros.objetivo !== undefined) {
        return { cuando, entonces: { tipo: 'mover', ...(s.parametros.pieza ? { pieza: s.parametros.pieza } : {}), objetivo: s.parametros.objetivo, rampaS: 0 }, ...nota };
      }
      const r = s.entradas.length === 2 && s.parametros.objetivo === undefined ? conRampa() : null;
      return r ? { cuando, entonces: { tipo: 'mover', ...(s.parametros.pieza ? { pieza: s.parametros.pieza } : {}), objetivo: r.valor, rampaS: r.rampaS }, ...nota } : null;
    }
    case 'mandar-pieza': {
      if (s.parametros.orden === 'marcha') {
        const { pieza, marcha } = s.parametros;
        return s.entradas.length === 1 && marcha !== undefined ? { cuando, entonces: { tipo: 'marcha', ...(pieza ? { pieza } : {}), marcha }, ...nota } : null;
      }
      if (s.entradas.length === 1 && s.parametros.intensidad !== undefined) {
        return { cuando, entonces: { tipo: 'potencia', ...(s.parametros.pieza ? { pieza: s.parametros.pieza } : {}), orden: s.parametros.orden, intensidad: s.parametros.intensidad, rampaS: 0 }, ...nota };
      }
      const r = s.entradas.length === 2 && s.parametros.intensidad === undefined ? conRampa() : null;
      return r ? { cuando, entonces: { tipo: 'potencia', ...(s.parametros.pieza ? { pieza: s.parametros.pieza } : {}), orden: s.parametros.orden, intensidad: r.valor, rampaS: r.rampaS }, ...nota } : null;
    }
    case 'cambiar-modo':
      return s.entradas.length === 1 ? { cuando, entonces: { tipo: 'modo', a: s.parametros.a ?? null }, ...nota } : null;
    default:
      return null;
  }
}

/** Las reglas de la lógica en el orden de la lista (el de abajo gana). */
export function listarReglas(logica: LogicaVehiculo | null): ItemRegla[] {
  if (!logica) return [];
  return logica.bloques.filter(esSalida).map((s) => ({ id: s.id, sencilla: leerRegla(logica, s.id), bloques: bloquesDeRegla(logica, s.id).size }));
}

// — Escritura: de la regla a los bloques —

export interface OpcionesConstruir {
  /** La unidad en que se mueve un actuador (° o m); `''` si no es un actuador o no se sabe. */
  unidadDe?: (pieza: Uid) => UnidadLogica;
  /** A dónde vuelve un actuador sin la regla (su reposo): es el valor de la rampa cuando la condición se apaga. */
  reposoDe?: (pieza: Uid) => number;
}

/** La llave con que dos bloques iguales (mismo tipo, parámetros y entradas) se reconocen como uno solo. */
function llaveDe(tipo: string, parametros: object, entradas: string[]): string {
  const p = parametros as Record<string, unknown>;
  const ord = Object.keys(p)
    .filter((k) => p[k] !== undefined)
    .sort()
    .map((k) => `${k}=${JSON.stringify(p[k])}`)
    .join(',');
  return `${tipo}{${ord}}[${entradas.join(',')}]`;
}

class Constructor {
  readonly bloques: BloqueLogica[];
  private readonly llaves = new Map<string, string>();
  private readonly ids: Set<string>;
  constructor(existentes: BloqueLogica[]) {
    this.bloques = [...existentes];
    this.ids = new Set(existentes.map((b) => b.id));
    for (const b of existentes) if (!esSalida(b) && !this.llaves.has(llaveDe(b.tipo, b.parametros, b.entradas))) this.llaves.set(llaveDe(b.tipo, b.parametros, b.entradas), b.id);
  }
  libre(base: string): string {
    const limpio = base.replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 26) || 'b';
    if (!this.ids.has(limpio)) return limpio;
    let n = 2;
    while (this.ids.has(`${limpio}${n}`)) n++;
    return `${limpio}${n}`;
  }
  /** Un bloque que no es salida: si ya hay uno igual, se reutiliza (así la tecla 5 de dos reglas es una sola tecla). */
  poner(tipo: BloqueLogica['tipo'], parametros: object, entradas: string[], base: string): string {
    const llave = llaveDe(tipo, parametros, entradas);
    const previo = this.llaves.get(llave);
    if (previo) return previo;
    const id = this.libre(base);
    this.ids.add(id);
    this.llaves.set(llave, id);
    this.bloques.push({ id, tipo, parametros, entradas } as BloqueLogica);
    return id;
  }
}

const slug = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase();

function ponerTermino(c: Constructor, t: TerminoRegla, o: OpcionesConstruir): string {
  const e = t.entrada;
  const numerico = (sensorId: string, op: OperadorComparar, valor: number, apaga: number | undefined, unidad: UnidadLogica): string => {
    // Una marcha es un número entero: sin otro valor donde apagarse, compara y ya («más de 3» se apaga en 3).
    const conHisteresis = (op === '>' && (t.entrada.tipo !== 'sensor' || t.entrada.sensor !== 'marcha' || (apaga !== undefined && apaga !== valor))) || (op === '<' && apaga !== undefined && apaga !== valor);
    if (conHisteresis) {
      const otro = apaga ?? valor;
      // Con `>` se apaga bajo el umbral o en él; con `<`, sobre él: `validar` de la forma (enciende >= apaga sube, enciende < apaga baja) hace el resto.
      const apagaFinal = op === '>' ? Math.min(otro, valor) : Math.max(otro, valor);
      return c.poner('umbral', { enciende: valor, apaga: apagaFinal }, [sensorId], 'umbral');
    }
    const n = c.poner('numero', { valor, unidad }, [], `cifra-${slug(String(valor))}`);
    return c.poner('comparar', { operador: op }, [sensorId, n], 'compara');
  };
  const id = ((): string => {
    switch (e.tipo) {
      case 'tecla':
        return c.poner('tecla', { grupo: e.grupo, modo: e.modo }, [], `tecla${e.grupo}`);
      case 'modo':
        return c.poner('modo-es', { modo: e.modo }, [], `modo-${slug(e.modo) || 'x'}`);
      case 'sensor': {
        const s = c.poner('sensor', { sensor: e.sensor }, [], e.sensor);
        return numerico(s, e.op, e.valor, e.apaga, UNIDAD_DE_SENSOR[e.sensor]);
      }
      case 'pieza-llego':
        return c.poner('sensor', { sensor: 'llego', ...(e.pieza ? { pieza: e.pieza } : {}) }, [], `llego${e.pieza ? `-${slug(e.pieza)}` : ''}`);
      case 'pieza-posicion': {
        const s = c.poner('sensor', { sensor: 'posicion', ...(e.pieza ? { pieza: e.pieza } : {}) }, [], `posicion${e.pieza ? `-${slug(e.pieza)}` : ''}`);
        return numerico(s, e.op, e.valor, e.apaga, e.pieza ? (o.unidadDe?.(e.pieza) ?? '') : '');
      }
    }
  })();
  return t.negado ? c.poner('no', {}, [id], 'no') : id;
}

function ponerCuando(c: Constructor, cuando: CuandoRegla, o: OpcionesConstruir): string {
  const ids = cuando.terminos.map((t) => ponerTermino(c, t, o));
  const cond = ids.length === 1 ? ids[0]! : c.poner(cuando.union, {}, ids, cuando.union);
  return cuando.despuesS > 0 ? c.poner('temporizador', { retardoEncendidoS: redondear(cuando.despuesS, 2), retardoApagadoS: 0 }, [cond], 'espera') : cond;
}

/** Los bloques de una regla (sin la salida si `soloCondicion`), sobre los que ya hay: devuelve la lista nueva y el bloque de salida listo para ponerse. */
function ponerRegla(c: Constructor, regla: ReglaSencilla, idSalida: string, o: OpcionesConstruir): BloqueLogica {
  const cond = ponerCuando(c, regla.cuando, o);
  const nota = regla.nota !== undefined && regla.nota !== '' ? { nota: regla.nota } : {};
  const e = regla.entonces;
  /** Con rampa, el valor entra como `rampa(elegir(cuándo, objetivo, reposo))`: al encenderse la regla llega poco a poco; al apagarse, la salida deja de mandar. */
  const valorConRampa = (valor: number, reposo: number, unidad: UnidadLogica, rampaS: number): string => {
    const obj = c.poner('numero', { valor, unidad }, [], 'objetivo');
    const rep = c.poner('numero', { valor: reposo, unidad }, [], 'reposo');
    const el = c.poner('elegir', {}, [cond, obj, rep], 'segun');
    return c.poner('rampa', { duracionS: rampaS }, [el], 'rampa');
  };
  switch (e.tipo) {
    case 'mover': {
      const base = { ...(e.pieza ? { pieza: e.pieza } : {}) };
      if (e.rampaS > 0) {
        const unidad = e.pieza ? (o.unidadDe?.(e.pieza) ?? '') : '';
        const v = valorConRampa(e.objetivo, e.pieza ? (o.reposoDe?.(e.pieza) ?? 0) : 0, unidad, e.rampaS);
        return { id: idSalida, tipo: 'mover-actuador', parametros: base, entradas: [cond, v], ...nota };
      }
      return { id: idSalida, tipo: 'mover-actuador', parametros: { ...base, objetivo: e.objetivo }, entradas: [cond], ...nota };
    }
    case 'potencia': {
      const base = { ...(e.pieza ? { pieza: e.pieza } : {}), orden: e.orden };
      if (e.rampaS > 0) {
        const v = valorConRampa(e.intensidad, 0, '', e.rampaS);
        return { id: idSalida, tipo: 'mandar-pieza', parametros: base, entradas: [cond, v], ...nota };
      }
      return { id: idSalida, tipo: 'mandar-pieza', parametros: { ...base, intensidad: e.intensidad }, entradas: [cond], ...nota };
    }
    case 'marcha':
      return { id: idSalida, tipo: 'mandar-pieza', parametros: { ...(e.pieza ? { pieza: e.pieza } : {}), orden: 'marcha', marcha: e.marcha }, entradas: [cond], ...nota };
    case 'modo':
      return { id: idSalida, tipo: 'cambiar-modo', parametros: e.a !== null ? { a: e.a } : {}, entradas: [cond], ...nota };
  }
}

/**
 * La lógica con la regla `idSalida` cambiada por `regla` (o, sin `idSalida`, con la regla puesta al final, o en `lugar` si se da). Lo que solo usaba la regla vieja
 * se va; lo que otra regla también usa se queda; los bloques iguales a los que ya hay se reutilizan. La salida conserva su `id` y su lugar en la lista (su prioridad).
 * No cambia `logica`: devuelve una nueva.
 */
export function reemplazarRegla(logica: LogicaVehiculo | null, idSalida: string | null, regla: ReglaSencilla, o: OpcionesConstruir = {}, lugar?: number): { logica: LogicaVehiculo; id: string } {
  const base: LogicaVehiculo = logica ? structuredClone(logica) : { modos: [], bloques: [] };
  let indice = base.bloques.length;
  if (idSalida && base.bloques.some((b) => b.id === idSalida)) {
    const fuera = exclusivos(base, idSalida);
    const posicion = base.bloques.findIndex((b) => b.id === idSalida);
    // El lugar de la salida entre las demás salidas: se calcula antes de quitar nada.
    indice = base.bloques.slice(0, posicion).filter((b) => !fuera.has(b.id)).length;
    base.bloques = base.bloques.filter((b) => !fuera.has(b.id));
  } else idSalida = null;
  const c = new Constructor(base.bloques);
  const id = idSalida ?? c.libre('regla');
  const salida = ponerRegla(c, regla, id, o);
  const lista = c.bloques;
  if (lugar !== undefined && !idSalida) indice = Math.max(0, Math.min(lista.length, lugar));
  // Los bloques nuevos se agregaron al final; la salida va donde estaba la vieja, detrás de lo que la alimenta.
  const nuevos = lista.slice(base.bloques.length);
  const previos = lista.slice(0, base.bloques.length);
  previos.splice(Math.min(indice, previos.length), 0, ...nuevos, salida);
  base.bloques = previos;
  return { logica: base, id };
}

/** La lógica sin la regla `idSalida` (su salida y lo que solo ella usaba). */
export function quitarRegla(logica: LogicaVehiculo, idSalida: string): LogicaVehiculo {
  const base = structuredClone(logica);
  const fuera = exclusivos(base, idSalida);
  base.bloques = base.bloques.filter((b) => !fuera.has(b.id));
  return base;
}

/** La regla duplicada justo debajo de la original (gana a la original si mandan a la misma pieza). Null si la regla no es sencilla. */
export function duplicarRegla(logica: LogicaVehiculo, idSalida: string, o: OpcionesConstruir = {}): { logica: LogicaVehiculo; id: string } | null {
  const r = leerRegla(logica, idSalida);
  if (!r) return null;
  const salidas = logica.bloques.filter(esSalida);
  const lugarEntreSalidas = salidas.findIndex((s) => s.id === idSalida) + 1;
  const { logica: l, id } = reemplazarRegla(logica, null, r, o);
  // La salida nueva quedó al final: se sube a justo debajo de la original.
  const todas = l.bloques.filter(esSalida);
  const nueva = todas.find((b) => b.id === id)!;
  const sin = todas.filter((b) => b.id !== id);
  sin.splice(lugarEntreSalidas, 0, nueva);
  let k = 0;
  l.bloques = l.bloques.map((b) => (esSalida(b) ? sin[k++]! : b));
  return { logica: l, id };
}

/** Una regla recién agregada: tecla 1 alternada y una salida sin pieza, que el jugador completa. */
export function reglaNueva(): ReglaSencilla {
  return { cuando: { terminos: [{ entrada: { tipo: 'tecla', grupo: 1, modo: 'alternada' }, negado: false }], union: 'y', despuesS: 0 }, entonces: { tipo: 'mover', objetivo: 0, rampaS: 0 } };
}

/** La forma de una lógica sin ids ni notas, salida por salida y en orden: dos lógicas con la misma firma hacen lo mismo. Para pruebas. */
export function firmaLogica(logica: LogicaVehiculo): string[] {
  const porId = new Map(logica.bloques.map((b) => [b.id, b]));
  const f = (id: string, vistos: string[]): string => {
    const b = porId.get(id);
    if (!b) return id === '' ? '∅' : '?';
    if (vistos.includes(id)) return '↺';
    const p = b.parametros as Record<string, unknown>;
    const ord = Object.keys(p)
      .filter((k) => p[k] !== undefined)
      .sort()
      .map((k) => `${k}=${JSON.stringify(p[k])}`)
      .join(',');
    return `${b.tipo}{${ord}}(${b.entradas.map((e) => f(e, [...vistos, id])).join(',')})`;
  };
  return logica.bloques.filter(esSalida).map((s) => f(s.id, []));
}
