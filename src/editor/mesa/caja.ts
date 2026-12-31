// Nodo `caja-armada` (F19, D-177, `CajaArmada.md`): lo que se le hace a una caja de cambios en la mesa: fijar o soltar una pieza de su eje, correr el collarín a una marcha y arreglar de un
// toque lo que le falta. Cada función da el vehículo nuevo, para un solo paso de Deshacer. Puro: no cambia el que recibe.
import { Quaternion, Vector3 } from 'three';
import { dientesDeAcople } from '../../contratos/catalogo';
import type { Uid, Vec3 } from '../../contratos/comunes';
import { parejaDeConectores } from '../../contratos/conectores';
import { NEUTRO, puedeSerViva, type ArregloDeCaja } from '../../contratos/transmision';
import type { GrafoVehiculo, Union } from '../../contratos/vehiculo';
import { cajasArmadas, enEje, TIPO_COLLARIN, tramoDelCollarin, type DatosDeCaja } from '../../transmision/caja-armada';
import { cuaternionDe, type BuscarDef } from '../../vehiculo/geometria';
import { candidataEnConector, grafoConMano, piezaEnLaMano, recorridoM } from '../conectores/candidatas';
import { conectoresPuestos } from '../conectores/puestos';

const r4 = (x: number) => Math.round(x * 1e4) / 1e4 || 0;
const r6 = (x: number) => Math.round(x * 1e6) / 1e6 || 0;

/** La unión que tiene a esa pieza en su eje; null si no está en ninguno, o si está en varios (una viga). */
export function unionDeSuEje(g: Pick<GrafoVehiculo, 'uniones'>, pieza: Uid): Union | null {
  const suyas = g.uniones.filter((u) => enEje(u)?.pieza === pieza);
  return suyas.length === 1 ? suyas[0]! : null;
}

/** La misma unión, fija al eje o girando suelta en él. null si no es de una pieza en su eje. Pura. */
function conEje(g: GrafoVehiculo, def: BuscarDef, u: Union, fijo: boolean): Union | null {
  const e = enEje(u);
  const p = e && g.piezas.find((x) => x.uid === e.pieza);
  const d = p && def(p.tipo);
  if (!e || !d) return null;
  if (e.fijo === fijo) return u;
  const { fijoAlEje: _antes, ...conector } = u.conector!;
  const base: Union = { uid: u.uid, tipo: 'fija', a: u.a, b: u.b, conector: fijo ? { ...conector, fijoAlEje: true } : conector, ...(u.rota ? { rota: true as const } : {}) };
  if (fijo) return base;
  const lado = u.a.pieza === e.pieza ? conector.a : conector.b;
  const agujero = conectoresPuestos(d, p).pasantes.find((c) => c.id === lado.id);
  if (!agujero) return null;
  const suelta: Union = { ...base, tipo: 'bisagra', ancla: agujero.posicion.toArray().map(r4) as Vec3, eje: agujero.eje.toArray().map(r6) as Vec3 };
  return puedeSerViva(suelta) ? { ...suelta, viva: true } : suelta;
}

/** El vehículo con esa unión fija al eje o suelta; el mismo si ya estaba así o no se puede. Pura. */
export function fijarAlEje(g: GrafoVehiculo, def: BuscarDef, union: Uid, fijo: boolean): GrafoVehiculo {
  const u = g.uniones.find((x) => x.uid === union);
  const n = u && conEje(g, def, u, fijo);
  return !n || n === u ? g : { ...g, uniones: g.uniones.map((x) => (x === u ? n : x)) };
}

/** El vehículo con el collarín corrido `dz` m a lo largo de su eje. Pura. */
export function correrCollarin(g: GrafoVehiculo, collarin: Uid, hacia: Vec3, dz: number): GrafoVehiculo {
  if (Math.abs(dz) < 5e-5) return g;
  return { ...g, piezas: g.piezas.map((p) => (p.uid === collarin ? { ...p, posicion: p.posicion.map((x, i) => r4(x + hacia[i]! * dz)) as Vec3 } : p)) };
}

/** El vehículo con esa caja en la marcha pedida; 0 es el neutro. El mismo si ya estaba, o si no tiene esa marcha. Pura. */
export function ponerMarcha(g: GrafoVehiculo, def: BuscarDef, d: DatosDeCaja, marcha: number): GrafoVehiculo {
  const t = tramoDelCollarin(g, def, d);
  const s = t.sitios.find((x) => x.marcha === marcha);
  return s ? correrCollarin(g, d.caja.collarin, t.hacia, s.dz) : g;
}

/** En qué marcha está puesta; 0 si no agarra ninguna. Pura. */
export const marchaPuesta = (d: DatosDeCaja): number => d.caja.marchas.find((m) => m.puesta)?.marcha ?? NEUTRO;

/** La que sigue al tocar «Cambiar de marcha»: neutro, 1.ª, 2.ª, la reversa si la hay, y otra vez neutro. Pura. */
export function marchaQueSigue(d: DatosDeCaja): number {
  const van = [NEUTRO, ...d.caja.marchas.map((m) => m.marcha)];
  return van[(van.indexOf(marchaPuesta(d)) + 1) % van.length]!;
}

/** Pone una pieza chica en ese eje, donde quepa y sirva: el collarín, entre dos engranajes sueltos; una brida, en la punta libre y mirando hacia afuera. null si no cabe. Pura. */
export function ponerEnElEje(g: GrafoVehiculo, def: BuscarDef, tipo: string, eje: Uid): GrafoVehiculo | null {
  const pe = g.piezas.find((p) => p.uid === eje);
  const mano = piezaEnLaMano(def, tipo);
  const puesta = pe && conectoresPuestos(def(pe.tipo)!, pe).pasantes.find((c) => c.clase === 'eje');
  const mio = mano?.pasantes.find((c) => c.clase === 'agujero');
  if (!mano || !puesta || !mio) return null;
  const s = { mano: mio, puesta, distanciaM: 0, tramoM: 0, fondoM: 0, resultado: parejaDeConectores(mio, puesta) };
  const tope = recorridoM(s);
  const enElEje = g.uniones.flatMap((u) => {
    const e = enEje(u);
    const p = e?.eje === eje && g.piezas.find((x) => x.uid === e.pieza);
    return p ? [{ fijo: e!.fijo, engranaje: def(p.tipo)?.acople?.clase === 'engranaje', tipo: p.tipo, t: new Vector3(...p.posicion).sub(puesta.posicion).dot(puesta.eje) }] : [];
  });
  let donde: number[];
  if (tipo === TIPO_COLLARIN) {
    const sueltos = enElEje.filter((x) => x.engranaje && !x.fijo).sort((a, b) => a.t - b.t);
    donde = sueltos.slice(1).map((x, i) => (x.t + sueltos[i]!.t) / 2);
  } else {
    // En la punta que tenga más lejos lo que ya está; después, la otra.
    const medio = enElEje.reduce((m, x) => m + x.t, 0) / Math.max(1, enElEje.length);
    donde = medio > 0 ? [-tope, tope] : [tope, -tope];
  }
  for (const t of donde) {
    const hacia = puesta.eje.clone().multiplyScalar(t < 0 ? -1 : 1);
    const c = candidataEnConector(g, def, mano, s, { base: new Quaternion().setFromUnitVectors(new Vector3(...mio.eje), hacia), giroGrados: 0, deslizM: t, haciaCamara: hacia });
    if (!c.valida) continue;
    const conjunto = pe!.conjunto;
    return grafoConMano(g, conjunto === undefined ? c : { ...c, pieza: { ...c.pieza, conjunto } });
  }
  return null;
}

/** El vehículo con el arreglo de «Casi una caja»; null si no se puede. Pura. */
export function arreglarCaja(g: GrafoVehiculo, def: BuscarDef, a: ArregloDeCaja): GrafoVehiculo | null {
  const r = a.que === 'poner' ? ponerEnElEje(g, def, a.tipo, a.eje) : fijarAlEje(g, def, a.union, a.que === 'fijar');
  return r === g ? null : r;
}

/** Cuánto ha girado cada pieza que gira de esas cajas, en grados, cuando la entrada lleva `entradaGrados`: para verlas moverse en la mesa. Un eje gira con lo que tiene fijo. Pura. */
export function girosDeCaja(g: GrafoVehiculo, def: BuscarDef, entradaGrados: number): Map<Uid, { grados: number; punto: Vec3; eje: Vec3 }> {
  const r = new Map<Uid, { grados: number; punto: Vec3; eje: Vec3 }>();
  for (const d of cajasArmadas(g, def)) {
    const suyas = new Set(d.piezas);
    const uniones = g.uniones.filter((u) => suyas.has(u.a.pieza) && suyas.has(u.b.pieza));
    const enEjes = uniones.flatMap((u) => enEje(u) ?? []);
    const puestos = new Map(g.piezas.filter((p) => suyas.has(p.uid)).map((p) => [p.uid, p]));
    const lleva = (uid: Uid, vueltas: number): void => {
      if (r.has(uid)) return;
      const p = puestos.get(uid)!;
      const eje = new Vector3(...(p.tipo === puestos.get(d.ejeSalida)!.tipo ? [1, 0, 0] : [0, 0, 1])).applyQuaternion(cuaternionDe(p.rotacion));
      // Todas miden su giro hacia el mismo lado que el eje de entrada.
      const base = new Vector3(1, 0, 0).applyQuaternion(cuaternionDe(puestos.get(d.ejeEntrada)!.rotacion));
      if (eje.dot(base) < 0) eje.negate();
      r.set(uid, { grados: vueltas * entradaGrados, punto: [...p.posicion], eje: eje.toArray() as Vec3 });
      for (const e of enEjes) if (e.fijo && (e.pieza === uid || e.eje === uid)) lleva(e.pieza === uid ? e.eje : e.pieza, vueltas);
      for (const u of uniones) {
        if (u.tipo !== 'engranaje' || (u.a.pieza !== uid && u.b.pieza !== uid)) continue;
        const otra = u.a.pieza === uid ? u.b.pieza : u.a.pieza;
        const [mios, suyos] = [uid, otra].map((x) => dientesDeAcople(def(puestos.get(x)!.tipo)!.acople!, puestos.get(x))) as [number, number];
        lleva(otra, (-vueltas * mios) / suyos);
      }
    };
    lleva(d.ejeEntrada, 1);
    const m = d.caja.marchas.find((x) => x.puesta);
    const engranaje = m && r.get(m.engranaje);
    if (engranaje && entradaGrados !== 0) lleva(d.ejeSalida, engranaje.grados / entradaGrados);
  }
  return r;
}
