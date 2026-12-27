// Nodo `editor-construccion` (F5): lo que cada botón del editor de reglas le hace a una regla sencilla. Puro: devuelve una regla nueva y no toca la que recibe.
// Cada cambio deja la regla bien formada (un número dentro de su recorrido, una orden que la pieza acepta, un modo que existe) o la deja «sin completar»
// (una pieza sin elegir), que `validarLogica` dice y la regla muestra marcada.
import type { Uid } from '../../contratos/comunes';
import type { ActuadorPieza } from '../../contratos/catalogo';
import type { GrafoVehiculo } from '../../contratos/vehiculo';
import type { OperadorComparar, UnidadLogica } from '../../contratos/logica';
import type { TipoOrden } from '../../contratos/ordenes';
import { REVERSA, type PedidoMarcha } from '../../contratos/transmision';
import { cajasDeCambios } from '../../logica/lenguaje/marcha';
import type { BuscarDef } from '../../vehiculo/geometria';
import { configuracionDeActuador } from '../../stats/mecanismo';
import { decimalesDeActuador, pasoDeActuador, unidadPosicion } from '../actuador';
import type { PiezaCitable } from './contexto';
import { piezasCitables } from './contexto';
import type { EntradaCuando, RangoBarra, ReglaSencilla, SensorNumerico, TerminoRegla } from './regla';
import { MAX_DESPUES_S, RANGO_SENSOR } from './regla';

/** Lo que los cambios saben del vehículo. */
export interface ContextoCambios {
  piezas: PiezaCitable[];
  modos: string[];
  /** F19: las cajas de cambios del vehículo, con sus marchas. */
  cajas: { uid: Uid; marchas: number }[];
  /** La barra de un actuador (su recorrido, paso y unidad) y su configuración (reposo y activo), o null si no es un actuador. */
  actuador(uid: Uid): (RangoBarra & { reposo: number; activo: number }) | null;
}

export function contextoCambios(grafo: GrafoVehiculo, def: BuscarDef, modos: readonly string[]): ContextoCambios {
  return {
    piezas: piezasCitables(grafo, def),
    modos: [...modos],
    cajas: cajasDeCambios(grafo, def),
    actuador: (uid) => {
      const p = grafo.piezas.find((x) => x.uid === uid);
      const a = p && def(p.tipo)?.actuador;
      if (!p || !a) return null;
      const c = configuracionDeActuador(p, a);
      return { min: a.recorrido[0], max: a.recorrido[1], paso: pasoEnLogica(a), unidad: unidadPosicion(a) as UnidadLogica, decimales: decimalesDeActuador(a), reposo: c.reposo, activo: c.activo };
    },
  };
}

/**
 * Paso de la barra de un actuador en el editor de lógica (modo Botones): 5° en la bisagra (decidido el 2026-12-04: llega a 70° y se ajusta fino;
 * con 15° el 70° del ejemplo no se podía poner), el del panel del actuador en el pistón. El panel del actuador en el taller sigue con su paso de 1°.
 */
export const PASO_BISAGRA_LOGICA_GRADOS = 5;
function pasoEnLogica(a: ActuadorPieza): number {
  return a.tipo === 'bisagra-motor' ? PASO_BISAGRA_LOGICA_GRADOS : pasoDeActuador(a);
}

const redondear = (x: number, paso: number) => Math.round(Math.round(x / paso) * paso * 10000) / 10000;
/** El valor dentro de la barra y en su paso. */
export function acotar(r: Pick<RangoBarra, 'min' | 'max' | 'paso'>, v: number): number {
  const x = Number.isFinite(v) ? v : r.min;
  return Math.min(r.max, Math.max(r.min, redondear(x, r.paso)));
}

/** La barra de la condición `t`: la del sensor, o la del actuador de la pieza. Null si no tiene valor que mover (tecla, modo, «llegó») o la pieza no está. */
export function barraDeTermino(t: TerminoRegla, c: ContextoCambios): RangoBarra | null {
  const e = t.entrada;
  if (e.tipo === 'sensor') return RANGO_SENSOR[e.sensor];
  if (e.tipo === 'pieza-posicion' && e.pieza) {
    const a = c.actuador(e.pieza);
    return a ? { min: a.min, max: a.max, paso: a.paso, unidad: a.unidad, decimales: a.decimales } : null;
  }
  return null;
}

/** La barra del objetivo de «Mover pieza», o null si la pieza no está elegida o no es un actuador. */
export function barraDeObjetivo(r: ReglaSencilla, c: ContextoCambios): (RangoBarra & { reposo: number; activo: number }) | null {
  return r.entonces.tipo === 'mover' && r.entonces.pieza ? c.actuador(r.entonces.pieza) : null;
}

const copia = (r: ReglaSencilla): ReglaSencilla => structuredClone(r);

// — CUANDO —

export type TipoTermino = 'tecla' | 'modo' | 'sensor' | 'pieza';

export function tipoDeTermino(t: TerminoRegla): TipoTermino {
  return t.entrada.tipo === 'pieza-llego' || t.entrada.tipo === 'pieza-posicion' ? 'pieza' : t.entrada.tipo;
}

/** Un término nuevo de ese tipo, con lo que más sentido tiene (la primera pieza, el primer modo, 100 km/h). `modo` sin modos no se puede: devuelve null. */
export function terminoNuevo(tipo: TipoTermino, c: ContextoCambios, grupoLibre = 1): TerminoRegla | null {
  const entrada = ((): EntradaCuando | null => {
    switch (tipo) {
      case 'tecla':
        return { tipo: 'tecla', grupo: grupoLibre, modo: 'alternada' };
      case 'modo':
        return c.modos.length ? { tipo: 'modo', modo: c.modos[0]! } : null;
      case 'sensor':
        return { tipo: 'sensor', sensor: 'velocidad', op: '>', valor: 100, apaga: 90 };
      case 'pieza': {
        const a = c.piezas.find((p) => p.actuador);
        return { tipo: 'pieza-llego', ...(a ? { pieza: a.uid } : {}) };
      }
    }
  })();
  return entrada ? { entrada, negado: false } : null;
}

export function cambiarTipoTermino(r: ReglaSencilla, i: number, tipo: TipoTermino, c: ContextoCambios): ReglaSencilla {
  const n = copia(r);
  const t = n.cuando.terminos[i];
  if (!t || tipoDeTermino(t) === tipo) return n;
  const nuevo = terminoNuevo(tipo, c, t.entrada.tipo === 'tecla' ? t.entrada.grupo : 1);
  if (nuevo) n.cuando.terminos[i] = { ...nuevo, negado: t.negado };
  return n;
}

/** Cambia un campo del término `i`: `grupo`, `modoTecla`, `modo`, `sensor`, `op`, `pieza`, `forma` (llego o posicion), `valor`, `apaga`, `negado`. */
export function cambiarTermino(r: ReglaSencilla, i: number, campo: string, valor: string | number | boolean, c: ContextoCambios): ReglaSencilla {
  const n = copia(r);
  const t = n.cuando.terminos[i];
  if (!t) return n;
  const e = t.entrada;
  switch (campo) {
    case 'negado':
      t.negado = Boolean(valor);
      break;
    case 'grupo':
      if (e.tipo === 'tecla') e.grupo = Math.min(9, Math.max(1, Math.round(Number(valor))));
      break;
    case 'modoTecla':
      if (e.tipo === 'tecla' && (valor === 'pulsada' || valor === 'mantenida' || valor === 'alternada')) e.modo = valor;
      break;
    case 'modo':
      if (e.tipo === 'modo') e.modo = String(valor);
      break;
    case 'sensor':
      if (e.tipo === 'sensor' && typeof valor === 'string' && valor in RANGO_SENSOR) {
        const s = valor as SensorNumerico;
        const rango = RANGO_SENSOR[s];
        e.sensor = s;
        if (s === 'marcha') {
          // Un umbral en km/h no dice nada de una marcha: empieza en la reversa, que es lo que más se pregunta.
          [e.op, e.valor] = ['=', REVERSA];
          delete e.apaga;
          break;
        }
        e.valor = acotar(rango, e.valor);
        if (e.apaga !== undefined) e.apaga = acotar(rango, e.apaga);
      }
      break;
    case 'op':
      if ((e.tipo === 'sensor' || e.tipo === 'pieza-posicion') && ['<', '>', '<=', '>=', '='].includes(String(valor))) {
        e.op = valor as OperadorComparar;
        // La histéresis solo existe con `>` y `<`: con los demás se quita; al pasar a uno de los dos, queda como no tenía (sin histéresis).
        if (e.op !== '>' && e.op !== '<') delete e.apaga;
        else if (e.apaga !== undefined && (e.op === '>' ? e.apaga > e.valor : e.apaga < e.valor)) e.apaga = e.valor;
      }
      break;
    case 'pieza':
      if (e.tipo === 'pieza-llego' || e.tipo === 'pieza-posicion') {
        e.pieza = String(valor);
        if (e.tipo === 'pieza-posicion') {
          const a = c.actuador(e.pieza);
          if (a) {
            e.valor = acotar(a, e.valor);
            delete e.apaga;
          }
        }
      }
      break;
    case 'forma': {
      if (valor === 'llego' && e.tipo === 'pieza-posicion') n.cuando.terminos[i] = { entrada: { tipo: 'pieza-llego', ...(e.pieza ? { pieza: e.pieza } : {}) }, negado: t.negado };
      if (valor === 'posicion' && e.tipo === 'pieza-llego') {
        const a = e.pieza ? c.actuador(e.pieza) : null;
        n.cuando.terminos[i] = { entrada: { tipo: 'pieza-posicion', ...(e.pieza ? { pieza: e.pieza } : {}), op: '>', valor: a ? acotar(a, (a.min + a.max) / 2) : 0 }, negado: t.negado };
      }
      break;
    }
    case 'valor':
      if (e.tipo === 'sensor' || e.tipo === 'pieza-posicion') {
        const rango = barraDeTermino(t, c);
        e.valor = rango ? acotar(rango, Number(valor)) : Number(valor);
        // La histéresis no cruza el umbral: con `>` queda en o bajo él; con `<`, en o sobre él.
        if (e.apaga !== undefined) e.apaga = e.op === '>' ? Math.min(e.apaga, e.valor) : Math.max(e.apaga, e.valor);
      }
      break;
    case 'apaga':
      if ((e.tipo === 'sensor' || e.tipo === 'pieza-posicion') && (e.op === '>' || e.op === '<')) {
        const rango = barraDeTermino(t, c);
        const v = rango ? acotar(rango, Number(valor)) : Number(valor);
        const dentro = e.op === '>' ? Math.min(v, e.valor) : Math.max(v, e.valor);
        if (dentro === e.valor) delete e.apaga;
        else e.apaga = dentro;
      }
      break;
  }
  return n;
}

/** Suma un término («y» u «o»): el mismo que el último pero sin «no», salvo que sea una tecla (la siguiente libre). */
export function sumarTermino(r: ReglaSencilla, union: 'y' | 'o', c: ContextoCambios): ReglaSencilla {
  const n = copia(r);
  if (n.cuando.terminos.length >= 8) return n;
  const ultimo = n.cuando.terminos[n.cuando.terminos.length - 1];
  const usadas = new Set(n.cuando.terminos.flatMap((t) => (t.entrada.tipo === 'tecla' ? [t.entrada.grupo] : [])));
  let g = 1;
  while (usadas.has(g) && g < 9) g++;
  const nuevo = (ultimo && tipoDeTermino(ultimo) !== 'tecla' && terminoNuevo(tipoDeTermino(ultimo), c)) || terminoNuevo('tecla', c, g)!;
  n.cuando.terminos.push(nuevo);
  n.cuando.union = union;
  return n;
}

export function quitarTermino(r: ReglaSencilla, i: number): ReglaSencilla {
  const n = copia(r);
  if (n.cuando.terminos.length > 1) n.cuando.terminos.splice(i, 1);
  return n;
}

export function cambiarUnion(r: ReglaSencilla): ReglaSencilla {
  const n = copia(r);
  n.cuando.union = n.cuando.union === 'y' ? 'o' : 'y';
  return n;
}

export function fijarDespuesDe(r: ReglaSencilla, s: number): ReglaSencilla {
  const n = copia(r);
  n.cuando.despuesS = Math.min(MAX_DESPUES_S, Math.max(0, Math.round(s * 10) / 10));
  return n;
}

// — ENTONCES —

export type TipoEntonces = 'mover' | 'potencia' | 'marcha' | 'modo';

const esCaja = (p: PiezaCitable): boolean => p.ordenes.includes('marcha');
const ORDEN_POR_DEFECTO: TipoOrden = 'acelerar';

export function cambiarTipoEntonces(r: ReglaSencilla, tipo: TipoEntonces, c: ContextoCambios): ReglaSencilla {
  const n = copia(r);
  if (n.entonces.tipo === tipo) return n;
  const pieza = 'pieza' in n.entonces ? n.entonces.pieza : undefined;
  const citada = c.piezas.find((p) => p.uid === pieza);
  switch (tipo) {
    case 'mover': {
      const uid = citada?.actuador ? citada.uid : undefined;
      const a = uid ? c.actuador(uid) : null;
      n.entonces = { tipo: 'mover', ...(uid ? { pieza: uid } : {}), objetivo: a ? a.activo : 0, rampaS: 0 };
      break;
    }
    case 'potencia': {
      const uid = citada && citada.ordenes.length && !esCaja(citada) ? citada.uid : undefined;
      n.entonces = { tipo: 'potencia', ...(uid ? { pieza: uid } : {}), orden: (uid && citada?.ordenes[0]) || ORDEN_POR_DEFECTO, intensidad: 1, rampaS: 0 };
      break;
    }
    case 'marcha': {
      const uid = citada && esCaja(citada) ? citada.uid : c.cajas[0]?.uid;
      n.entonces = { tipo: 'marcha', ...(uid ? { pieza: uid } : {}), marcha: 'subir' };
      break;
    }
    case 'modo':
      n.entonces = { tipo: 'modo', a: null };
      break;
  }
  return n;
}

/** Elige la pieza de la salida. Una pieza que no sirve para esta salida (un motor en «Mover pieza») cambia la salida a la que sí le sirve. */
export function elegirPiezaEntonces(r: ReglaSencilla, uid: Uid, c: ContextoCambios): ReglaSencilla {
  const p = c.piezas.find((x) => x.uid === uid);
  let n = copia(r);
  if (!p) return n;
  if (esCaja(p)) n = cambiarTipoEntonces(n, 'marcha', c);
  else if (n.entonces.tipo === 'modo' || n.entonces.tipo === 'marcha') n = cambiarTipoEntonces(n, p.actuador ? 'mover' : 'potencia', c);
  else if (n.entonces.tipo === 'mover' && !p.actuador) n = cambiarTipoEntonces(n, 'potencia', c);
  else if (n.entonces.tipo === 'potencia' && p.ordenes.length === 0) n = cambiarTipoEntonces(n, 'mover', c);
  const e = n.entonces;
  if (e.tipo === 'mover') {
    const a = c.actuador(uid);
    e.pieza = uid;
    if (a) e.objetivo = e.objetivo >= a.min && e.objetivo <= a.max ? acotar(a, e.objetivo) : a.activo;
  } else if (e.tipo === 'marcha') {
    e.pieza = uid;
  } else if (e.tipo === 'potencia') {
    e.pieza = uid;
    if (!p.ordenes.includes(e.orden)) e.orden = p.ordenes[0] ?? ORDEN_POR_DEFECTO;
    if (e.orden === 'frenar') e.intensidad = Math.max(0, e.intensidad);
  }
  return n;
}

/** Subir una, bajar una o poner esa. */
export function elegirMarcha(r: ReglaSencilla, marcha: PedidoMarcha): ReglaSencilla {
  const n = copia(r);
  if (n.entonces.tipo === 'marcha') n.entonces.marcha = marcha;
  return n;
}

export function elegirOrden(r: ReglaSencilla, orden: TipoOrden): ReglaSencilla {
  const n = copia(r);
  if (n.entonces.tipo === 'potencia') {
    n.entonces.orden = orden;
    if (orden === 'frenar') n.entonces.intensidad = Math.max(0, n.entonces.intensidad);
  }
  return n;
}

export function fijarObjetivo(r: ReglaSencilla, v: number, c: ContextoCambios): ReglaSencilla {
  const n = copia(r);
  if (n.entonces.tipo !== 'mover') return n;
  const a = n.entonces.pieza ? c.actuador(n.entonces.pieza) : null;
  n.entonces.objetivo = a ? acotar(a, v) : v;
  return n;
}

/** La intensidad entra de −100 a 100 % (de 5 en 5) y se guarda de −1 a 1; `frenar` va de 0 a 100 %. */
export function fijarIntensidadPorciento(r: ReglaSencilla, porciento: number): ReglaSencilla {
  const n = copia(r);
  if (n.entonces.tipo !== 'potencia') return n;
  const min = n.entonces.orden === 'frenar' ? 0 : -100;
  n.entonces.intensidad = Math.round(Math.min(100, Math.max(min, Math.round(porciento / 5) * 5))) / 100;
  return n;
}

export function fijarRampa(r: ReglaSencilla, s: number): ReglaSencilla {
  const n = copia(r);
  if (n.entonces.tipo === 'mover' || n.entonces.tipo === 'potencia') n.entonces.rampaS = Math.max(0, s);
  return n;
}

/** «Siguiente» (null) o un modo nombrado. */
export function elegirModoDeSalida(r: ReglaSencilla, a: string | null): ReglaSencilla {
  const n = copia(r);
  if (n.entonces.tipo === 'modo') n.entonces.a = a;
  return n;
}

/** Los pasos de las barras, para que − y + y las flechas muevan lo mismo que el deslizador. */
export function pasoDeBarra(r: RangoBarra): number {
  return r.paso;
}
