// Nodo `modelo-vehiculo` (BL-MEC parte 2, D-40): la relación de un acople (dos engranajes, una correa, un piñón con su cremallera) según cómo están armadas las piezas.
// Puro: lo usan la herramienta «Unir» (para decir si engranan y con qué relación), la física (que acopla los giros con esa relación) y las pruebas.
// La relación dice cuánto se mueve `b` por cada unidad que se mueve `a`, medidos sobre los ejes que devuelve (`ejeA`, `ejeB`):
// - engranaje y correa: rad de `b` por rad de `a` (con signo: negativo, giran al revés);
// - piñón → cremallera: m de la cremallera por rad del piñón; cremallera → piñón: rad por m.
import { Vector3 } from 'three';
import type { AcoplePieza, DefinicionPieza } from '../contratos/catalogo';
import { radioAcopleM } from '../contratos/catalogo';
import type { Uid } from '../contratos/comunes';
import type { GrafoVehiculo, PiezaColocada } from '../contratos/vehiculo';
import { medidasForma, parametrosEfectivos } from '../catalogo/parametricas/forma';
import { cuaternionDe, type BuscarDef } from './geometria';

/** Dos engranajes engranan si la distancia entre sus centros se aparta como mucho esto (m) de la suma de sus radios. */
export const TOLERANCIA_ENGRANE_M = 0.03;
/** Un piñón toca su cremallera si su centro está a su radio (± esto, en m) de la cara dentada. */
export const TOLERANCIA_CREMALLERA_M = 0.08;
/** Dos ejes son paralelos si el coseno entre ellos pasa de esto. */
const PARALELOS = 0.99;

export type ClaseAcople = 'engranaje' | 'correa' | 'cremallera';

export type RelacionAcople =
  | {
      ok: true;
      clase: ClaseAcople;
      relacion: number;
      /** El eje sobre el que se mide cada lado, en el marco del vehículo: el eje de giro (Z local) de un engranaje o polea, o el de avance (X local) de una cremallera. */
      ejeA: Vector3;
      ejeB: Vector3;
      deslizaA: boolean;
      deslizaB: boolean;
      /** El par que aguanta cada lado (N·m); Infinity en una cremallera (lo limita su piñón). */
      parMaxA: number;
      parMaxB: number;
      /** Una línea para el panel: la relación con su unidad y qué la cambia. */
      texto: string;
    }
  | { ok: false; motivo: string };

interface Lado {
  p: PiezaColocada;
  d: DefinicionPieza;
  a: AcoplePieza;
  centro: Vector3;
  /** Eje de giro (engranaje, polea) o de avance (cremallera), unitario, en el marco del vehículo. */
  eje: Vector3;
  radio: number | null;
}

function lado(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid): Lado | string {
  const p = grafo.piezas.find((x) => x.uid === uid);
  const d = p && def(p.tipo);
  if (!p || !d) return 'una de las dos piezas no está en el vehículo';
  if (!d.acople) return `${d.nombre} no es un engranaje, una polea ni una cremallera`;
  const q = cuaternionDe(p.rotacion);
  const local = d.acople.clase === 'cremallera' ? new Vector3(1, 0, 0) : new Vector3(0, 0, 1);
  return { p, d, a: d.acople, centro: new Vector3(...p.posicion), eje: local.applyQuaternion(q).normalize(), radio: radioAcopleM(d.acople) };
}

const fmt = (x: number, dec = 2) => (Math.round(x * 10 ** dec) / 10 ** dec).toLocaleString('es', { maximumFractionDigits: dec });

/** «1 : 3» con la relación en módulo (cuántas vueltas da b por vuelta de a). */
function textoRelacion(r: number): string {
  const m = Math.abs(r);
  return m >= 1 ? `1 : ${fmt(m)}` : `${fmt(1 / m)} : 1`;
}

/** La relación del acople entre `a` y `b` (BL-MEC parte 2), o por qué no engranan. */
export function relacionAcople(grafo: GrafoVehiculo, def: BuscarDef, a: Uid, b: Uid, clase: 'engranaje' | 'correa'): RelacionAcople {
  if (a === b) return { ok: false, motivo: 'elige dos piezas distintas' };
  const la = lado(grafo, def, a);
  if (typeof la === 'string') return { ok: false, motivo: la };
  const lb = lado(grafo, def, b);
  if (typeof lb === 'string') return { ok: false, motivo: lb };
  const cremA = la.a.clase === 'cremallera';
  const cremB = lb.a.clase === 'cremallera';
  if (cremA && cremB) return { ok: false, motivo: 'dos cremalleras no se acoplan: una de las dos debe ser un engranaje' };
  const base = { ejeA: la.eje.clone(), ejeB: lb.eje.clone(), deslizaA: cremA, deslizaB: cremB, parMaxA: cremA ? Infinity : la.a.parMaxNm, parMaxB: cremB ? Infinity : lb.a.parMaxNm };

  if (cremA || cremB) {
    if (clase === 'correa') return { ok: false, motivo: 'una cremallera va con engranaje, no con correa' };
    const [pin, crem] = cremA ? [lb, la] : [la, lb];
    if (pin.a.clase !== 'engranaje') return { ok: false, motivo: `${pin.d.nombre} no tiene dientes: una cremallera necesita un engranaje` };
    if (Math.abs(pin.eje.dot(crem.eje)) > 0.1) return { ok: false, motivo: 'el engranaje debe girar de lado a la cremallera (su eje, de través a ella)' };
    // Del centro del piñón a la línea de la cremallera, de través: ahí se tocan.
    const d = crem.centro.clone().sub(pin.centro);
    d.addScaledVector(crem.eje, -d.dot(crem.eje)).addScaledVector(pin.eje, -d.dot(pin.eje));
    const dist = d.length();
    const medidas = medidasForma(crem.d, parametrosEfectivos(crem.d, crem.p.parametros));
    const r = pin.radio!;
    const esperada = r + medidas[1] / 2;
    if (Math.abs(dist - esperada) > TOLERANCIA_CREMALLERA_M) {
      return { ok: false, motivo: `no se tocan: el centro del engranaje está a ${fmt(dist)} m de la cremallera y debe estar a ${fmt(esperada)} m (su radio más medio alto de la cremallera)` };
    }
    // El punto del piñón que toca la cremallera avanza ω·r a lo largo de (eje × hacia la cremallera).
    const k = r * pin.eje.clone().cross(d.normalize()).dot(crem.eje); // m de cremallera por rad de piñón
    const porVuelta = Math.abs(k) * 2 * Math.PI;
    const texto = `${fmt(porVuelta)} m por vuelta: sube con un engranaje más grande, baja con uno más chico.`;
    return { ok: true, clase: 'cremallera', relacion: cremB ? k : 1 / k, ...base, texto };
  }

  if (Math.abs(la.eje.dot(lb.eje)) < PARALELOS) return { ok: false, motivo: 'sus ejes no son paralelos: gira uno para que miren igual' };
  const mismoSentido = Math.sign(la.eje.dot(lb.eje));
  const ra = la.radio!;
  const rb = lb.radio!;
  if (clase === 'engranaje') {
    if (la.a.clase !== 'engranaje' || lb.a.clase !== 'engranaje') return { ok: false, motivo: 'una polea no tiene dientes: únelas con correa' };
    const d = lb.centro.clone().sub(la.centro);
    const separacionEje = d.dot(la.eje);
    d.addScaledVector(la.eje, -separacionEje);
    if (Math.abs(separacionEje) > 0.06) return { ok: false, motivo: `no están en el mismo plano: una está ${fmt(Math.abs(separacionEje))} m más adelante sobre el eje` };
    const dist = d.length();
    if (Math.abs(dist - (ra + rb)) > TOLERANCIA_ENGRANE_M) {
      return { ok: false, motivo: `no se tocan: sus centros están a ${fmt(dist)} m y deben estar a ${fmt(ra + rb)} m (la suma de sus radios)` };
    }
  }
  // Engranados giran al revés; con correa, igual. La velocidad del borde es la misma: ωb = ωa · ra / rb.
  const relacion = (clase === 'engranaje' ? -1 : 1) * mismoSentido * (ra / rb);
  const veces = Math.abs(relacion);
  const como = veces > 1.001 ? `${fmt(veces)} veces más rápido` : veces < 0.999 ? `${fmt(1 / veces)} veces más lento` : 'igual de rápido';
  const sentido = clase === 'engranaje' ? 'al revés' : 'en el mismo sentido';
  const texto = `Relación ${textoRelacion(relacion)}: la segunda gira ${como}, ${sentido}. Sube con una primera más grande o una segunda más chica.`;
  return { ok: true, clase, relacion, ...base, texto };
}
