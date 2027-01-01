// Nodo `motor-propio` (F24, D-202, BL-T24-CONTRATOS): la limpieza de un motor copiado. Uno puede venir de un archivo, de un enlace, pegado o de otra pestaña: es un dato sin confianza y
// todos pasan por aquí. Puro, y sin el código del taller de motores: va en la carga inicial (D-210).
//
// Se reparte en dos. Aquí, sin ese código: que estén los 57 campos, cada uno de su tipo, los números finitos y por debajo de un tope grueso, el nombre corto y sin caracteres raros, y nada
// más que lo conocido. Después, cuando baja, `normalizar` y `tonoDe` de `src/taller-motores/` ponen los límites de cada medida, cambian un valor que no existe por el de siempre y quitan las
// combinaciones imposibles; quien los llama se queda con `configPropia` del resultado.
import type { Uid, Vec3 } from '../contratos/comunes';
import {
  FORMATO_TEXTO_MOTOR,
  ID_PIEZA_MOTOR_PROPIO,
  LADO_MOTOR_M,
  LARGO_MAX_CAUSA,
  LARGO_MAX_NOMBRE_MOTOR,
  LARGO_MAX_TEXTO_MOTOR,
  MASA_MOTOR_KG,
  MAX_MOTORES_PROPIOS,
  VERSION_MOTOR_PROPIO,
  type ConfigMotorPropio,
  type DescarteF24,
  type MotorPropio,
  type MotorPropioRoto,
  type OrigenMotor,
} from '../contratos/motor-propio';
import type { GrafoVehiculo, PiezaColocada, ResultadoLectura } from '../contratos/vehiculo';

/** n: número. t: una opción (`v`, `cuatro`…). b: sí o no. l: lista de números de cilindro. */
type Clase = 'n' | 't' | 'b' | 'l';
/** Los campos de la copia, en su orden. Uno nuevo en el taller de motores no compila hasta que se ponga aquí. */
const CAMPOS: Record<Exclude<keyof ConfigMotorPropio, 'nombre'>, Clase> = {
  disposicion: 't', ciclo: 't', cilindros: 'n', anguloV: 'n', ciguenal: 't', orden: 'l', duermen: 'l', giraEntera: 'b', descansa: 'b', munonesPartidos: 'b', adelantoGrados: 'n',
  diametroMm: 'n', carreraMm: 'n', compresion: 'n', valvulas: 'n', valvulaPct: 'n', valvulaMaterial: 't', resortes: 't', mando: 't', levaVariable: 't', material: 't', internos: 't',
  volanteKg: 'n', rpmCorte: 'n', limitador: 'b', levaDuracionGrados: 'n', levaAlzadaMm: 'n', levaSeparacionGrados: 'n', levaDoble: 'b', levaCambioRpm: 'n', levaAltaGrados: 'n',
  levaAltaMm: 'n', combustible: 't', mezcla: 'n', toma: 't', aspiracion: 't', compresorTipo: 't', presionBar: 'n', turbos: 'n', turboTamano: 'n', antilag: 'b', intercooler: 'b',
  nitrosoHp: 'n', botellaKg: 'n', electricoKw: 'n', electricoNm: 'n', bateriaKwh: 'n', ayuda: 't', recupera: 'n', escapeDiametroMm: 'n', escapeLargoM: 'n', silenciador: 'n',
  tubosParejos: 'b', cruce: 't', petardeo: 'n', llamas: 'b',
};
const CLAVES = Object.keys(CAMPOS) as (keyof typeof CAMPOS)[];
/** Ninguna medida del taller de motores pasa de 24 000 ni baja de 0. */
const TOPE = 100_000;
const MAX_LISTA = 24;
const NOMBRE_POR_DEFECTO = 'Motor';

type Suelto = Record<string, unknown>;
const esObjeto = (x: unknown): x is Suelto => !!x && typeof x === 'object' && !Array.isArray(x);
const entre = (x: unknown, min: number, max: number): x is number => typeof x === 'number' && x >= min && x <= max;
/** El nombre de una opción: letras, sin signos ni nombres propios de los objetos («constructor»). */
const esOpcion = (x: unknown): x is string => typeof x === 'string' && /^[a-z]{1,16}$/i.test(x) && !(x in Object.prototype);
const VALE: Record<Clase, (x: unknown) => boolean> = {
  n: (x) => entre(x, 0, TOPE),
  t: esOpcion,
  b: (x) => typeof x === 'boolean',
  l: (x) => Array.isArray(x) && x.length <= MAX_LISTA && x.every((n) => Number.isInteger(n) && entre(n, 1, MAX_LISTA)),
};

/** De control, los que no se ven, los que dan vuelta la lectura y las mitades sueltas de un emoji. */
const RAROS = /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u200b\u200c\u200e\u200f\u2028-\u202e\u2060-\u206f\ufeff\p{Cs}]/gu;
/** Un texto ajeno sin caracteres raros y de hasta `largo`. Nunca corta un emoji por la mitad. */
function textoLimpio(x: unknown, largo: number): string {
  return typeof x === 'string' ? x.slice(0, 4 * largo).replace(RAROS, '').trim().slice(0, largo).replace(RAROS, '').trim() : '';
}

/** Solo lo que es del motor, de un motor entero del taller de motores: sin su transmisión ni su carro. Pura. */
export function configPropia(c: ConfigMotorPropio): ConfigMotorPropio {
  const r: Suelto = { nombre: c.nombre };
  for (const k of CLAVES) r[k] = CAMPOS[k] === 'l' ? [...(c[k] as number[])] : c[k];
  return r as unknown as ConfigMotorPropio;
}

/** Números de `min` a `max` o sí/no con su nombre, en una copia; null si algo no lo es. */
function tabla(x: unknown, vale: (v: unknown) => boolean): Suelto | null {
  if (!esObjeto(x)) return null;
  const pares = Object.entries(x);
  return pares.length <= MAX_LISTA && pares.every(([k, v]) => esOpcion(k) && vale(v)) ? Object.fromEntries(pares) : null;
}
const deCeroADos = (v: unknown) => entre(v, 0, 2);

/** El sonido, o null si está mal armado. */
function tonoLimpio(x: unknown): MotorPropio['tono'] | null {
  if (!esObjeto(x) || !esOpcion(x.mezcla)) return null;
  const t = x.toque;
  if (t !== null && !(esObjeto(t) && esOpcion(t.voz) && entre(t.cuanto, 0, 1))) return null;
  const [perillas, aires, capas] = [tabla(x.perillas, deCeroADos), tabla(x.aires, VALE.b), tabla(x.capas, deCeroADos)];
  const apagadas = x.apagadas;
  if (!perillas || !aires || !capas || !Array.isArray(apagadas) || apagadas.length > MAX_LISTA || !apagadas.every(esOpcion)) return null;
  return { mezcla: x.mezcla, toque: t && { voz: (t as Suelto).voz, cuanto: (t as Suelto).cuanto }, perillas, aires, capas, apagadas: [...apagadas] } as unknown as MotorPropio['tono'];
}

const esHuella = (x: unknown): x is string => typeof x === 'string' && /^[0-9a-f]{8}$/.test(x);
/** De qué guardado salió, o null si no lo dice bien: entonces no salió de ninguno. */
function origenLimpio(x: unknown): OrigenMotor | null {
  if (!esObjeto(x) || !esHuella(x.huella)) return null;
  const nombre = textoLimpio(x.nombre, LARGO_MAX_NOMBRE_MOTOR);
  return nombre ? { nombre, huella: x.huella, ...(esHuella(x.dejado) ? { dejado: x.dejado } : {}) } : null;
}

/** Lo mismo con las claves siempre en el mismo orden. */
const enOrden = (_k: string, v: unknown): unknown => (esObjeto(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v);
/**
 * Ocho letras que cambian si cambia algo del motor o de su sonido; ni el nombre ni lo que mide y pesa cuentan. De un motor guardado: `{ config: configPropia(c), tono }`, con `tono` solo si es
 * propio. No es una firma: solo sirve para saber si algo cambió. Pura.
 */
export function huellaDeMotor(m: Pick<MotorPropio, 'config' | 'tono'>): string {
  const texto = JSON.stringify([{ ...m.config, nombre: '' }, m.tono ?? null], enOrden);
  let h = 0x811c9dc5;
  for (let i = 0; i < texto.length; i++) h = Math.imul(h ^ texto.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** ¿Cambió el guardado desde que se copió, sin que el jugador haya dicho «Dejarlo así» a ese cambio? `guardado`: el que hoy se llama como `origen.nombre`, o null si ya no está. Pura. */
export function cambioDelGuardado(motor: MotorPropio, guardado: Pick<MotorPropio, 'config' | 'tono'> | null): boolean {
  if (!motor.origen || !guardado) return false;
  const h = huellaDeMotor(guardado);
  return h !== motor.origen.huella && h !== motor.origen.dejado;
}

/** El vehículo con sus motores sin `origen`: para el que llega de otra persona o sale hacia ella. El mismo si ninguno lo lleva. Pura. */
export function sinOrigenDeMotores<G extends Pick<GrafoVehiculo, 'piezas'>>(g: G): G {
  if (!g.piezas.some((p) => p.motorPropio?.origen)) return g;
  return { ...g, piezas: g.piezas.map((p) => (p.motorPropio?.origen ? { ...p, motorPropio: sinOrigen(p.motorPropio) } : p)) };
}
function sinOrigen(m: MotorPropio): MotorPropio {
  const { origen: _aqui, ...copia } = m;
  return copia;
}

export type MotorLimpio =
  | { ok: true; motor: MotorPropio; /** Por qué se le quitó el sonido propio, si se le quitó. */ sinTono?: string }
  | { ok: false; motivo: string };

/**
 * La copia de un motor con solo lo conocido, o el motivo por el que no vale. Un sonido mal armado se quita y el motor sigue. Lo que mide y pesa se lleva a sus límites: manda lo que se
 * recalcule después. Da siempre un objeto nuevo; no cambia la entrada. Pura.
 */
export function limpiarMotorPropio(x: unknown): MotorLimpio {
  const no = (motivo: string): MotorLimpio => ({ ok: false, motivo });
  if (!esObjeto(x) || !esObjeto(x.config)) return no('no es un motor del taller de motores');
  if (x.version !== undefined && x.version !== VERSION_MOTOR_PROPIO) return no('es de una versión más nueva del juego: recarga la página');
  const c = x.config;
  for (const k of CLAVES) {
    if (!Object.hasOwn(c, k)) return no('le faltan datos');
    if (!VALE[CAMPOS[k]](c[k])) return no('trae datos que no valen');
  }
  const caja = x.cajaM;
  if (!Array.isArray(caja) || caja.length !== 3 || ![...caja, x.ciguenalM, x.masaKg].every((n) => entre(n, 0, TOPE))) return no('no dice bien cuánto mide o cuánto pesa');
  const acotar = (n: number, t: { min: number; max: number }) => Math.min(t.max, Math.max(t.min, n));
  const cajaM = caja.map((n: number) => acotar(n, LADO_MOTOR_M)) as Vec3;
  const motor: MotorPropio = {
    config: configPropia({ ...c, nombre: textoLimpio(c.nombre, LARGO_MAX_NOMBRE_MOTOR) || NOMBRE_POR_DEFECTO } as unknown as ConfigMotorPropio),
    cajaM,
    ciguenalM: acotar(x.ciguenalM as number, { min: 0, max: cajaM[1] }),
    masaKg: acotar(x.masaKg as number, MASA_MOTOR_KG),
  };
  const origen = origenLimpio(x.origen);
  if (origen) motor.origen = origen;
  if (x.tono === undefined) return { ok: true, motor };
  const tono = tonoLimpio(x.tono);
  return tono ? { ok: true, motor: { ...motor, tono } } : { ok: true, motor, sinTono: 'su sonido trae datos que no valen' };
}

/** «Pegar motor» (D-203): lee el texto que da `textoDeMotor`. Nunca lanza: lo que no es un motor devuelve el motivo. Pura. */
export function leerTextoDeMotor(texto: string): MotorLimpio {
  if (texto.length > LARGO_MAX_TEXTO_MOTOR) return { ok: false, motivo: 'el texto es más largo que el de un motor' };
  try {
    const x: unknown = JSON.parse(texto);
    if (esObjeto(x) && x.formato === FORMATO_TEXTO_MOTOR) {
      const r = limpiarMotorPropio(x.motor);
      return r.ok ? { ...r, motor: sinOrigen(r.motor) } : r;
    }
  } catch {
    // Cualquier otro texto del portapapeles: se dice abajo.
  }
  return { ok: false, motivo: 'lo copiado no es un motor: en el taller de motores, toca «Copiar motor»' };
}

/** La marca de un motor roto, con su causa limpia y corta; null si no es una. Pura. */
export function rotoLimpio(x: unknown): MotorPropioRoto | null {
  const causa = esObjeto(x) ? textoLimpio(x.causa, LARGO_MAX_CAUSA) : '';
  return causa ? { causa } : null;
}

/**
 * Las piezas con sus motores limpios. El motor que no vale, el que va en una pieza de otro tipo y los que pasan de `MAX_MOTORES_PROPIOS` se quitan con su motivo; la pieza queda. Devuelve la
 * misma lista si ninguna lleva motor. No cambia la entrada. Pura.
 */
export function motoresQueValen(piezas: readonly unknown[], descarta: (d: DescarteF24) => void): unknown[] {
  let van = 0;
  return piezas.map((p) => {
    if (!esObjeto(p) || (p.motorPropio === undefined && p.motorPropioRoto === undefined)) return p;
    const de = typeof p.uid === 'string' ? { pieza: p.uid as Uid } : {};
    const { motorPropio, motorPropioRoto, ...pieza } = p;
    if (motorPropio === undefined) {
      descarta({ que: 'roto', ...de, motivo: 'la pieza no lleva motor' });
      return pieza;
    }
    const r: MotorLimpio =
      p.tipo !== ID_PIEZA_MOTOR_PROPIO ? { ok: false, motivo: 'esa pieza no lleva un motor propio' } : van >= MAX_MOTORES_PROPIOS ? { ok: false, motivo: `un vehículo lleva hasta ${MAX_MOTORES_PROPIOS}` } : limpiarMotorPropio(motorPropio);
    if (!r.ok) {
      descarta({ que: 'motor', ...de, motivo: r.motivo });
      return pieza;
    }
    van++;
    if (r.sinTono) descarta({ que: 'tono', ...de, motivo: r.sinTono });
    const roto = motorPropioRoto === undefined ? null : rotoLimpio(motorPropioRoto);
    if (motorPropioRoto !== undefined && !roto) descarta({ que: 'roto', ...de, motivo: 'no dice qué se rompió' });
    return { ...pieza, motorPropio: r.motor, ...(roto ? { motorPropioRoto: roto } : {}) };
  });
}

/** Comprueba los motores propios de un vehículo ya leído: lo que no vale se quita, con su motivo en `descartesF24`, y el vehículo abre. Sin motores, devuelve el mismo resultado. Pura. */
export function descartarF24MalArmado(r: ResultadoLectura): ResultadoLectura {
  if (!r.ok || !r.grafo.piezas.some((p) => p.motorPropio !== undefined || p.motorPropioRoto !== undefined)) return r;
  const descartesF24: DescarteF24[] = [];
  const piezas = motoresQueValen(r.grafo.piezas, (d) => descartesF24.push(d)) as PiezaColocada[];
  return { ...r, grafo: { ...r.grafo, piezas }, ...(descartesF24.length ? { descartesF24 } : {}) };
}

/** ¿Caben `mas` motores propios en el vehículo? Lo pregunta quien los pone, los pega o los duplica. Pura. */
export function cabenMotores(g: Pick<GrafoVehiculo, 'piezas'>, mas = 1): boolean {
  return g.piezas.filter((p) => p.motorPropio !== undefined).length + mas <= MAX_MOTORES_PROPIOS;
}
