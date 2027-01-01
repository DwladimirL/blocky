// F24 (`MotorPropio.md`, M9 y M10) · dónde va un motor recién tomado: sobre el chasis, con la salida hacia las ruedas que empujan y con sitio para su transmisión. Si no cabe, con qué choca y cuánto
// hay que subirlo. Puro.
import { cajaDeChoqueM } from '../../catalogo/motor-propio';
import { papelDeTransmision } from '../../catalogo/transmision-armada/piezas';
import type { Uid, Vec3 } from '../../contratos/comunes';
import { ID_PIEZA_MOTOR_PROPIO, type MotorPropio } from '../../contratos/motor-propio';
import { PUNTO_LIBRE, type GrafoVehiculo, type PiezaColocada, type Union } from '../../contratos/vehiculo';
import { conQueChoca } from '../../editor/candidata';
import type { SitioPose } from '../../editor/conectores/mano';
import { conArticulo, nombreCortoDe } from '../../editor/conectores/nombres';
import { ponerLoQueFalta } from '../../editor/conectores/sitios-transmision';
import { conTanque } from '../../editor/motor-al-poner';
import { esCategoriaRueda } from '../../fisica/ruedas';
import { cajaPieza, type BuscarDef } from '../../vehiculo/geometria';
import { nuevoUid } from '../../vehiculo/modelo';

/** De a cuánto se busca el sitio, a lo largo y hacia arriba. */
const PASO_Z_M = 0.25;
const PASO_ALTO_M = 0.05;
const SUBE_MAX_M = 1.5;
/** Probar la transmisión entera cuesta unos ms: no se prueba en más sitios que estos. */
const MAX_PRUEBAS = 90;
const r3 = (x: number) => Math.round(x * 1000) / 1000;

/** Los tableros donde se puede apoyar: la cara de arriba de cada pieza de estructura. */
interface Tablero {
  pieza: Uid;
  x: number;
  y: number;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}
function tablerosDe(g: GrafoVehiculo, def: BuscarDef): Tablero[] {
  return g.piezas.flatMap((p) => {
    const d = def(p.tipo);
    if (!d || d.categoria !== 'estructura') return [];
    const c = cajaPieza(d, p);
    return [{ pieza: p.uid, x: (c.min.x + c.max.x) / 2, y: c.max.y, x0: c.min.x, x1: c.max.x, z0: c.min.z, z1: c.max.z }];
  });
}

const ruedas = (g: GrafoVehiculo, def: BuscarDef) => g.piezas.filter((p) => esCategoriaRueda(def(p.tipo)?.categoria));
const media = (n: readonly number[]) => n.reduce((a, b) => a + b, 0) / n.length;

/** Dónde están, a lo largo, las ruedas que empujan: las que aceleran; si ninguna, las que no giran; si no, las de atrás. null sin ruedas. */
export function zDeEmpuje(g: GrafoVehiculo, def: BuscarDef): number | null {
  const todas = ruedas(g, def);
  if (!todas.length) return null;
  const con = (accion: string) => new Set(g.controles.filter((c) => c.accion === accion).map((c) => c.pieza));
  const [aceleran, giran] = [con('acelerar'), con('girar')];
  const de = [todas.filter((p) => aceleran.has(p.uid)), giran.size ? todas.filter((p) => !giran.has(p.uid)) : []].find((l) => l.length);
  return de ? media(de.map((p) => p.posicion[2])) : Math.min(...todas.map((p) => p.posicion[2]));
}

/** La pieza puesta ahí, sobre ese tablero. */
function sitio(g: GrafoVehiculo, base: PiezaColocada, pieza: Uid, apoyo: Vec3): SitioPose {
  const union: Union = { uid: nuevoUid(g, 'u'), tipo: 'fija', a: { pieza, punto: PUNTO_LIBRE, normal: [0, 1, 0] }, b: { pieza: base.uid, punto: 'apoyo-1' }, ancla: apoyo };
  return { tipo: 'pose', pieza, colocada: base, uniones: [union] };
}

export interface LugarDeMotor {
  sitio: SitioPose;
  /** Hacia dónde sale la fuerza. */
  salida: 'atras' | 'adelante';
}

/** El mejor sitio, o null si no hay sobre qué ponerlo (entonces lo lleva el jugador). Si solo cabe subido, sale abajo, chocando, para que se vea qué estorba y «Subirlo» lo arregle. */
export function mejorLugar(g: GrafoVehiculo, def: BuscarDef, motor: MotorPropio): LugarDeMotor | null {
  const tableros = tablerosDe(g, def);
  if (!tableros.length) return null;
  const empuje = zDeEmpuje(g, def);
  const alto = cajaDeChoqueM(motor.cajaM)[1];
  const uid = nuevoUid(g, 'm');
  // El piso más grande primero: en un chasis con barras o cabina, el motor va en el chasis.
  const pisos = new Map<number, Tablero[]>();
  for (const t of tableros) pisos.set(r3(t.y), [...(pisos.get(r3(t.y)) ?? []), t]);
  const area = (l: readonly Tablero[]) => l.reduce((a, t) => a + (t.x1 - t.x0) * (t.z1 - t.z0), 0);
  const conTransmision = g.piezas.some((p) => papelDeTransmision(p.tipo));
  let pruebas = 0;
  let primero: LugarDeMotor | null = null;
  for (const [y, piso] of [...pisos].sort((a, b) => area(b[1]) - area(a[1])).slice(0, 2)) {
    const [z0, z1] = [Math.min(...piso.map((t) => t.z0)), Math.max(...piso.map((t) => t.z1))];
    const centro = (z0 + z1) / 2;
    const atras = empuje === null || empuje <= centro;
    // De la punta lejana a las ruedas que empujan hacia ellas: así queda largo para la caja y el cardán.
    const lugares: { z: number; t: Tablero }[] = [];
    for (let i = 0; i <= (z1 - z0) / PASO_Z_M; i++) {
      const z = r3(atras ? z1 - i * PASO_Z_M : z0 + i * PASO_Z_M);
      const t = piso.find((q) => z >= q.z0 - 1e-6 && z <= q.z1 + 1e-6);
      if (t) lugares.push({ z, t });
    }
    const en = ({ z, t }: (typeof lugares)[number], sube: number): LugarDeMotor => ({
      salida: atras ? 'atras' : 'adelante',
      sitio: sitio(g, { uid, tipo: ID_PIEZA_MOTOR_PROPIO, posicion: [r3(t.x), r3(y + alto / 2 + sube), z], rotacion: [0, atras ? 0 : 180, 0], enGrilla: false, motorPropio: motor }, t.pieza, [r3(t.x), y, z]),
    });
    const choca = (l: LugarDeMotor) => conQueChoca(g, def, l.sitio.colocada) !== null;
    const cabeTodo = (l: LugarDeMotor) => {
      if (empuje === null || conTransmision) return true;
      if (++pruebas > MAX_PRUEBAS) return false;
      const con = conTanque({ ...g, piezas: [...g.piezas, l.sitio.colocada], uniones: [...g.uniones, ...l.sitio.uniones] }, uid, def);
      return ponerLoQueFalta(con, def, uid, true).freno === null;
    };
    let libre: LugarDeMotor | null = null;
    for (let sube = 0; sube <= SUBE_MAX_M && pruebas <= MAX_PRUEBAS; sube = r3(sube + PASO_ALTO_M)) {
      for (const l of lugares) {
        const aqui = en(l, sube);
        if (choca(aqui)) continue;
        libre ??= aqui;
        if (!cabeTodo(aqui)) continue;
        if (sube === 0) return aqui;
        const abajo = en(l, 0);
        return choca(abajo) ? abajo : aqui;
      }
    }
    primero ??= libre ?? (lugares[0] ? en(lugares[Math.floor(lugares.length / 2)]!, 0) : null);
  }
  return primero;
}

/** Cuánto hay que subir una pieza que choca para que quepa, en m; null si ni así. */
export function cuantoSubir(g: GrafoVehiculo, def: BuscarDef, p: PiezaColocada): number | null {
  for (let sube = PASO_ALTO_M; sube <= SUBE_MAX_M; sube = r3(sube + PASO_ALTO_M)) if (conQueChoca(g, def, { ...p, posicion: [p.posicion[0], p.posicion[1] + sube, p.posicion[2]] }) === null) return sube;
  return null;
}

/** La misma pieza subida, unida a la misma base o, si no tenía, a la que queda debajo. null si no hay a qué. */
export function subido(g: GrafoVehiculo, def: BuscarDef, p: PiezaColocada, con: Uid | null, sube: number): SitioPose | null {
  const [x, y, z] = p.posicion;
  const debajo = tablerosDe(g, def).filter((t) => x >= t.x0 && x <= t.x1 && z >= t.z0 && z <= t.z1 && t.y <= y + 0.01);
  const t = debajo.find((q) => q.pieza === con) ?? debajo.sort((a, b) => b.y - a.y)[0];
  return t ? sitio(g, { ...p, posicion: [x, r3(y + sube), z] }, t.pieza, [x, r3(t.y), z]) : null;
}

/** «las ruedas de adelante», «el Tanque de combustible»: con qué choca, en palabras. */
export function conQue(g: GrafoVehiculo, def: BuscarDef, uid: Uid): string {
  const todas = ruedas(g, def);
  const r = todas.find((p) => p.uid === uid);
  if (!r) return conArticulo(nombreCortoDe(g, def, uid));
  const centro = media(todas.map((p) => p.posicion[2]));
  const suyas = todas.filter((p) => Math.abs(p.posicion[2] - r.posicion[2]) < 0.1);
  const donde = Math.abs(r.posicion[2] - centro) < 0.1 ? '' : r.posicion[2] > centro ? ' de adelante' : ' de atrás';
  return suyas.length > 1 ? `las ruedas${donde}` : `la rueda${donde}`;
}

/** Hacia dónde mira la salida: la brida de giro del motor va en su z−. */
export const salidaDe = (p: PiezaColocada): 'atras' | 'adelante' | 'otro' => {
  const z = -Math.cos((p.rotacion[1] * Math.PI) / 180) * Math.cos((p.rotacion[0] * Math.PI) / 180);
  return z < -0.5 ? 'atras' : z > 0.5 ? 'adelante' : 'otro';
};
