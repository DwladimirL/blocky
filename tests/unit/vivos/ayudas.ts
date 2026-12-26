// BL-T19-VIVOS: el carro de prueba, los mecanismos que se le montan y una prueba corta que mide cuánto se abre cada articulación.
import { Quaternion, Vector3 } from 'three';
import { readFileSync } from 'node:fs';
import { accionesVacias } from '../../../src/contratos/entrada';
import type { Uid, Vec3 } from '../../../src/contratos/comunes';
import type { EscenarioMundo } from '../../../src/contratos/mundo';
import type { GrafoVehiculo, PiezaColocada, Union } from '../../../src/contratos/vehiculo';
import { SimulacionVehiculo } from '../../../src/fisica/simulacion';
import { SesionPrueba } from '../../../src/manejo/prueba';
import { SUELO_CON_RAMPA } from '../../../src/mundo/escenarios';
import { def } from '../planos-f16/simular';
import { escenaMuda } from '../repeticion/ayudas';

export { def, existe } from '../planos-f16/simular';
export const PASO_S = 1 / 60;

const fijo = (nombre: string) => JSON.parse(readFileSync(new URL(`../planos-f19/fijos/${nombre}`, import.meta.url), 'utf8'));
export const EJEMPLOS = Object.fromEntries(Object.entries(fijo('ejemplos.json') as Record<string, { grafo: GrafoVehiculo }>).map(([id, s]) => [id, s.grafo]));
export const CAJON_Y_TAPA: GrafoVehiculo = fijo('cajon-y-tapa.blocky.json').grafo;

export const bloque = (uid: Uid, posicion: Vec3, escala: Vec3 = [1, 1, 1], densidadKgM3 = 400): PiezaColocada => ({ uid, tipo: 'bloque', posicion, rotacion: [0, 0, 0], enGrilla: false, parametros: { escala, ahusado: 0, densidadKgM3 } });
export const pieza = (uid: Uid, tipo: string, posicion: Vec3, rotacion: Vec3 = [0, 0, 0]): PiezaColocada => ({ uid, tipo, posicion, rotacion, enGrilla: false });
export const une = (uid: Uid, tipo: Union['tipo'], a: Uid, b: Uid, mas: Partial<Union> = {}, puntos: [string, string] = ['y+', 'y-']): Union => ({ uid, tipo, a: { pieza: a, punto: puntos[0] }, b: { pieza: b, punto: puntos[1] }, ...mas });

/** El carro del cajón y la tapa sin ellos (b1 a b6, cuatro ruedas, motor y batería), con lo que se le sume. */
export function carroCon(piezas: PiezaColocada[], uniones: Union[]): GrafoVehiculo {
  const g = structuredClone(CAJON_Y_TAPA);
  const quitar = new Set(['q1', 'q2']);
  return {
    ...g,
    piezas: [...g.piezas.filter((p) => !quitar.has(p.uid)), ...structuredClone(piezas)],
    uniones: [...g.uniones.filter((u) => !quitar.has(u.b.pieza)), ...structuredClone(uniones)],
  };
}

/** El mismo vehículo con todas sus articulaciones en `viva`. */
export const todoVivo = (g: GrafoVehiculo): GrafoVehiculo => ({ ...structuredClone(g), uniones: structuredClone(g.uniones).map((u) => (['bisagra', 'corredera', 'rotula'].includes(u.tipo) ? { ...u, viva: true as const } : u)) });

/** Dónde está un punto del vehículo armado, según el cuerpo de una pieza. */
export function puntoDe(s: SimulacionVehiculo, uid: Uid, local: Vec3): Vector3 {
  const p = s.poseInterpolada(s.cuerpoDe(uid)!, 1)!;
  return new Vector3(...local).applyQuaternion(p.rotacion).add(p.posicion);
}
/** Cuánto se separaron las dos piezas de una unión en su ancla, en mm; en una corredera, sin contar lo que corre por su guía. */
export function abiertaMm(s: SimulacionVehiculo, u: Union): number {
  const d = puntoDe(s, u.b.pieza, u.ancla!).sub(puntoDe(s, u.a.pieza, u.ancla!));
  if (u.tipo === 'corredera') {
    const eje = new Vector3(...u.eje!).applyQuaternion(s.poseInterpolada(s.cuerpoDe(u.a.pieza)!, 1)!.rotacion);
    d.addScaledVector(eje, -d.dot(eje));
  }
  return d.length() * 1000;
}
/** El giro de una pieza respecto de otra desde como se armaron, en grados. */
export function giroEntre(s: SimulacionVehiculo, a: Uid, b: Uid): number {
  const q = (uid: Uid): Quaternion => s.poseInterpolada(s.cuerpoDe(uid)!, 1)!.rotacion;
  return (q(a).angleTo(q(b)) * 180) / Math.PI;
}

/** 5 s como en la app: arranca, dobla y frena. `cadaPaso` mira la física tras cada uno. */
export function manejar(g: GrafoVehiculo, cadaPaso: (s: SimulacionVehiculo, i: number) => void = () => {}, escenario: EscenarioMundo = SUELO_CON_RAMPA, segundos = 5): SesionPrueba {
  const s = new SesionPrueba(g, def, escenario, escenaMuda, () => {}, { f12: true, f13: true });
  const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
  for (let i = 0; i < Math.round(segundos / PASO_S); i++) {
    const t = i * PASO_S;
    a.ejes.acelerar = t < 0.8 * segundos ? 1 : 0;
    a.ejes.girar = t > 0.4 * segundos && t < 0.8 * segundos ? 0.4 : 0;
    a.botones.frenar = t >= 0.8 * segundos;
    s.fijarAcciones(a);
    s.avanzar(PASO_S);
    cadaPaso(s.sim, i);
  }
  return s;
}
