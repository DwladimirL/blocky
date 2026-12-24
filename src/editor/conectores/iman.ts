// Nodo `encaje-conectores` (F16, D-140): el imán. Qué eje, pasador o agujero de una pieza puesta tiene cerca el dedo, cuál elige y cuándo lo suelta. Puro.
import { Vector3 } from 'three';
import type { Uid } from '../../contratos/comunes';
import type { Conector, NoEncaja, ResultadoPareja } from '../../contratos/conectores';
import { IMAN_AGARRA_M, IMAN_AGARRA_MAX_M, IMAN_SUELTA_M, parejaDeConectores, radiosIman } from '../../contratos/conectores';
import { CONECTORES_MOTOR } from '../../contratos/motor-chico';
import type { GrafoVehiculo } from '../../contratos/vehiculo';
import type { BuscarDef } from '../../vehiculo/geometria';
import type { RayoVehiculo } from '../encaje-superficie';
import { conectoresPuestos, DONDE_ENTRA, pasaPor, recibe, type PasantePuesto } from './puestos';

/** Lo menos que alcanza el imán en pantalla con una pieza chica en la mano, en px: la yema tapa más que la punta del ratón (F17, D-149 y BL-P14). */
export const IMAN_CHICO_PX = { dedo: 24, raton: 12 } as const;

export interface RadiosIman {
  agarraM: number;
  sueltaM: number;
}

/**
 * F17 (D-149): los radios del imán con una pieza chica en la mano: el menor entre 0,12 m y la mitad de su lado corto, sin bajar de `IMAN_CHICO_PX` en pantalla ni pasar
 * del tope de siempre. Con el de las grandes, de un agujero de la viga chica agarraría cinco. `ladoCortoM` null: pieza de siempre, imán de siempre. Pura.
 */
export function radiosParaMano(ladoCortoM: number | null, metrosPorPx: number, tactil: boolean): RadiosIman {
  if (ladoCortoM === null) return radiosIman(metrosPorPx);
  const enPantalla = Number.isFinite(metrosPorPx) ? metrosPorPx * (tactil ? IMAN_CHICO_PX.dedo : IMAN_CHICO_PX.raton) : 0;
  const agarraM = Math.min(IMAN_AGARRA_MAX_M, Math.max(Math.min(IMAN_AGARRA_M, ladoCortoM / 2), enPantalla));
  return { agarraM, sueltaM: agarraM * (IMAN_SUELTA_M / IMAN_AGARRA_M) };
}

/** Un sitio con conector para la pieza en la mano: qué conector suyo, cuál de la pieza puesta y qué darían. */
export interface SitioConector {
  mano: Conector;
  puesta: PasantePuesto;
  distanciaM: number;
  /** Dónde del eje puesto apunta el dedo, en m desde su mitad (0 en un agujero). */
  tramoM: number;
  /** A qué distancia de la cámara está, en m. */
  fondoM: number;
  resultado: ResultadoPareja | NoEncaja;
}

export const claveDeSitio = (s: Pick<SitioConector, 'mano' | 'puesta'>): string => `${s.mano.id}>${s.puesta.pieza}/${s.puesta.id}`;

/** Lo más cerca que pasa el rayo de un segmento: la distancia, el fondo sobre el rayo y dónde del segmento (de −1 a 1). */
function rayoYSegmento(o: Vector3, d: Vector3, centro: Vector3, eje: Vector3, mitad: number): { distanciaM: number; fondoM: number; t: number } {
  const w = o.clone().sub(centro);
  const b = d.dot(eje);
  const den = 1 - b * b;
  const e = eje.dot(w);
  const f = d.dot(w);
  let t = den < 1e-6 ? 0 : (e - b * f) / den;
  t = Math.min(mitad, Math.max(-mitad, t));
  const p = centro.clone().addScaledVector(eje, t);
  const fondoM = Math.max(0, p.clone().sub(o).dot(d));
  return { distanciaM: p.distanceTo(o.clone().addScaledVector(d, fondoM)), fondoM, t };
}

/** Lo que se mide de un pasante: la boca de un agujero o de un cilindro que mira a la cámara, o el tramo más cercano de un eje. */
function medir(o: Vector3, d: Vector3, c: PasantePuesto): { distanciaM: number; fondoM: number; t: number } {
  if (!recibe(c)) return rayoYSegmento(o, d, c.posicion, c.eje, c.largoM / 2);
  const frente = c.eje.dot(d);
  if (Math.abs(frente) < 0.17) return { ...rayoYSegmento(o, d, c.posicion, c.eje, c.largoM / 2), t: 0 };
  const boca = c.posicion.clone().addScaledVector(c.eje, (frente < 0 ? 1 : -1) * (c.largoM / 2));
  const fondoM = Math.max(0, boca.clone().sub(o).dot(d));
  const alCentro = boca.distanceTo(o.clone().addScaledVector(d, fondoM));
  // F17: la boca de un cilindro es ancha: tocarla en cualquier parte es apuntarle. Si no, ganaría el apoyo del cigüeñal, que pasa por debajo.
  return { distanciaM: c.clase === 'camisa' ? Math.max(0, alCentro - c.radioM) : alCentro, fondoM, t: 0 };
}

/** Quién está dentro de un agujero: la pieza cuyo eje pasa por él, o la que gira en él con una bisagra puesta ahí a mano. null si está libre. */
export function quienOcupa(grafo: Pick<GrafoVehiculo, 'piezas' | 'uniones'>, def: BuscarDef, h: PasantePuesto): Uid | null {
  for (const p of grafo.piezas) {
    if (p.uid === h.pieza) continue;
    const d = def(p.tipo);
    if (d && conectoresPuestos(d, p).pasantes.some((x) => pasaPor(x, h))) return p.uid;
  }
  for (const u of grafo.uniones) {
    if (u.tipo !== 'bisagra' || !u.ancla || u.rota || (u.a.pieza !== h.pieza && u.b.pieza !== h.pieza)) continue;
    const dif = new Vector3(...u.ancla).sub(h.posicion);
    const largo = dif.dot(h.eje);
    if (Math.abs(largo) <= h.largoM / 2 + 1e-3 && dif.addScaledVector(h.eje, -largo).length() < 5e-3) return u.a.pieza === h.pieza ? u.b.pieza : u.a.pieza;
  }
  return null;
}

/**
 * ¿Tiene algo que decir esta pareja? Dos que entran no se buscan entre sí. Con un émbolo o una camisa (F17), la pareja que no encaja solo cuenta si la pieza en la mano no
 * tiene un conector que sí es para ese sitio: al llevar un pistón a una biela habla su bulón, no su costado. En el apoyo del bloque gira el muñón del cigüeñal: la muñequilla
 * cabe, pero es de la biela.
 */
function seBuscan(mio: Conector, c: PasantePuesto, mios: readonly Conector[]): boolean {
  if (!recibe(mio) && !recibe(c)) return false;
  const { bloque, ciguenal } = CONECTORES_MOTOR;
  if ((mio.id === ciguenal.munequilla && c.id === bloque.apoyo) || (mio.id === bloque.apoyo && c.id === ciguenal.munequilla)) return false;
  const pareja = (x: Conector) => DONDE_ENTRA[x.clase] === c.clase || DONDE_ENTRA[c.clase] === x.clase;
  if (pareja(mio) || ![mio.clase, c.clase].some((k) => k === 'embolo' || k === 'camisa')) return true;
  // Un pistón o un bloque ya puestos también tienen su bulón y su apoyo: por ellos se habla.
  return c.clase !== 'embolo' && !mios.some(pareja);
}

/** Cuánto puede quedar un conector detrás de lo que toca el dedo sin contar como tapado, en m; con una pieza chica en la mano, el grueso de dos. */
const DETRAS_M = 0.15;
const DETRAS_CHICA_M = 0.05;

/** Lo que cambia con una pieza chica en la mano. */
export interface OpcionesSitios {
  chica?: boolean;
  /** El radio por fuera de un tubo (el casquillo), en m: contra un agujero más angosto se dicen las dos medidas. */
  tuboM?: number | null;
  /** Piezas en las que no se busca. */
  ignorar?: ReadonlySet<Uid>;
}

/**
 * Los sitios con conector alrededor del dedo, del más cercano al más lejano. `alcanceM`: hasta dónde se buscan (`Infinity`: todos, para el teclado); recibe el
 * fondo porque el radio del imán crece con la cámara lejos. `fondoTocadoM`: lo que toca el rayo; lo que queda detrás no cuenta. Solo clases que tienen algo
 * que decir: dos ejes no se buscan entre sí.
 */
export function sitiosCerca(grafo: GrafoVehiculo, def: BuscarDef, mano: readonly Conector[], rayo: RayoVehiculo, alcanceM: (fondoM: number) => number, fondoTocadoM: number | null, op: OpcionesSitios = {}): SitioConector[] {
  const o = new Vector3(...rayo.origen);
  const d = new Vector3(...rayo.dir).normalize();
  const mios = mano.filter((c) => c.clase !== 'boton');
  if (!mios.length) return [];
  const r: SitioConector[] = [];
  for (const p of grafo.piezas) {
    const dp = op.ignorar?.has(p.uid) ? undefined : def(p.tipo);
    if (!dp) continue;
    for (const c of conectoresPuestos(dp, p).pasantes) {
      const m = medir(o, d, c);
      if (m.distanciaM > alcanceM(m.fondoM)) continue;
      if (fondoTocadoM !== null && m.fondoM > fondoTocadoM + (op.chica ? DETRAS_CHICA_M : DETRAS_M)) continue;
      let ocupa: Uid | null | undefined;
      for (const mio of mios) {
        if (!seBuscan(mio, c, mios)) continue;
        let resultado: SitioConector['resultado'] = parejaDeConectores(mio, c);
        if (!resultado.encaja && resultado.codigo === 'dos-agujeros' && op.tuboM && op.tuboM > c.radioM) {
          resultado = { encaja: false, codigo: 'muy-grueso', motivo: 'el casquillo es más grueso que el agujero', medidasMm: [Math.round(op.tuboM * 2000), Math.round(c.radioM * 2000)] };
        }
        if (resultado.encaja && recibe(c)) {
          if (ocupa === undefined) ocupa = quienOcupa(grafo, def, c);
          if (ocupa) resultado = { encaja: false, codigo: 'ocupado', motivo: c.clase === 'camisa' ? 'el cilindro ya lo usa otra pieza' : 'el agujero ya lo usa otra pieza', con: ocupa };
        }
        r.push({ mano: mio, puesta: c, distanciaM: m.distanciaM, tramoM: m.t, fondoM: m.fondoM, resultado });
      }
    }
  }
  // A igual distancia gana el que está más cerca de la cámara; y en el mismo sitio (los agujeros de una viga sobre el mismo eje), el del medio de la pieza en la mano.
  const alMedio = (s: SitioConector) => Math.hypot(...s.mano.posicion);
  const distinto = (x: number, y: number) => Math.abs(x - y) > 1e-6;
  return r.sort((a, b) => (distinto(a.distanciaM, b.distanciaM) ? a.distanciaM - b.distanciaM : distinto(a.fondoM, b.fondoM) ? a.fondoM - b.fondoM : alMedio(a) - alMedio(b)));
}

/** Un vecino tiene que estar a menos de esta parte de la distancia del agarrado para quitárselo. */
const VENTAJA = 0.5;

/**
 * Qué sitio agarra el imán. Sin nada agarrado, el más cercano a `agarraM` o menos. Con uno agarrado (`previo`), sigue hasta que el dedo pase de `sueltaM` o
 * hasta que otro quede a menos de la mitad de lejos: entre los dos radios la pieza no parpadea (D-140).
 */
export function elegirSitio(sitios: readonly SitioConector[], previo: string | null, radios: (fondoM: number) => RadiosIman): SitioConector | null {
  const cerca = sitios.find((s) => s.distanciaM <= radios(s.fondoM).agarraM) ?? null;
  const agarrado = previo ? sitios.find((s) => claveDeSitio(s) === previo) : undefined;
  if (!agarrado || agarrado.distanciaM > radios(agarrado.fondoM).sueltaM) return cerca;
  if (cerca && cerca.puesta.id + cerca.puesta.pieza !== agarrado.puesta.id + agarrado.puesta.pieza && cerca.distanciaM < agarrado.distanciaM * VENTAJA) return cerca;
  return agarrado;
}
