// BL-T4-ACTUADORES · criterio 2 de F4: una puerta en bisagra con motor se abre y se cierra con su grupo, choca con una caja del mundo y se detiene sin atravesarla;
// al terminar la prueba el grafo no cambió (D-11).
import { Quaternion, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import type { EscenarioMundo } from '../../../src/contratos/mundo';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { BANCO } from '../../../src/mundo/escenarios';
import { carroCon, fija, iniciarRapier, Manejo, Mesa, suelo } from './ayudas';

/** Una puerta de dos bloques sobre una bisagra con motor de eje vertical: a 90° la hoja pasa de apuntar a +X a apuntar a −Z (hacia atrás del carro). */
function carroConPuerta(): GrafoVehiculo {
  const g = carroCon(
    [
      { uid: 'a1', tipo: 'bisagra-motor', posicion: [-0.25, 0.625, -0.5], rotacion: [0, 0, 0], enGrilla: true, actuador: { grupo: 1, modo: 'alternar', reposo: 0, activo: 90 } },
      { uid: 'b7', tipo: 'bloque', posicion: [-0.25, 1, -0.5], rotacion: [0, 0, 0], enGrilla: true },
      { uid: 'b8', tipo: 'bloque', posicion: [0.25, 1, -0.5], rotacion: [0, 0, 0], enGrilla: true },
    ],
    [fija('ua1', 'b6', 'y+', 'a1', 'base'), fija('ua2', 'a1', 'salida', 'b7', 'y-'), fija('ua3', 'b7', 'x+', 'b8', 'x-')],
    [{ uid: 'cb1', desde: 'e1', hasta: 'a1' }],
  );
  return g;
}

const LADO = 0.5;
const POS_BANCO: [number, number, number] = [-0.25, 1.9, -1.4];
const POS_SUELTO: [number, number, number] = [0.25, 1.1, -1.0];
/** Un escenario con una caja del mundo de 0,5 m en (x, y, z) del mundo, sobre el suelo plano o sobre la mesa del banco. */
const conCaja = (base: EscenarioMundo, centro: [number, number, number]): EscenarioMundo => ({
  ...base,
  geometria: [...base.geometria.filter((o) => o.id !== 'caja'), { id: 'caja', tipo: 'caja', posicion: centro, medidas: [LADO, LADO, LADO], rotacion: [0, 0, 0], friccion: 1 }],
});

/** El centro del bloque de la puerta `uid` en el mundo, a partir de su cuerpo (la pieza lleva su posición local del vehículo en el origen del cuerpo). */
function centroDe(m: Mesa, uid: string, g: GrafoVehiculo): Vector3 {
  const c = m.cuerpoDe(uid);
  const local = new Vector3(...g.piezas.find((p) => p.uid === uid)!.posicion);
  return local.applyQuaternion(new Quaternion(...c.rotacion)).add(new Vector3(...c.posicion));
}

/** Cuánto se mete la hoja en la caja del mundo (m): el punto de la hoja más adentro de la caja, medido hasta la cara más cercana; 0 si no la toca. */
function penetracion(m: Mesa, g: GrafoVehiculo, caja: [number, number, number]): number {
  const c = m.cuerpoDe('b8');
  const q = new Quaternion(...c.rotacion);
  const centro = centroDe(m, 'b8', g);
  let peor = 0;
  const pasos = [-1, -0.5, 0, 0.5, 1];
  for (const sx of pasos) for (const sy of pasos) for (const sz of pasos) {
    const p = new Vector3(sx * LADO * 0.5, sy * LADO * 0.5, sz * LADO * 0.5).applyQuaternion(q).add(centro);
    const dentro = [0, 1, 2].map((i) => LADO / 2 - Math.abs(p.getComponent(i) - caja[i]!));
    if (dentro.every((d) => d > 0)) peor = Math.max(peor, Math.min(...dentro));
  }
  return peor;
}

describe('puerta en bisagra con motor', () => {
  beforeAll(async () => {
    await iniciarRapier();
  });

  it('se abre y se cierra con su grupo (alternar): pulsar abre a 90°, pulsar de nuevo cierra, y el grafo no cambia', () => {
    const g = carroConPuerta();
    g.anclaBanco = undefined;
    const antes = JSON.stringify(g);
    const m = new Manejo(g);
    m.esperar(30);
    expect(Math.abs(m.actuador('a1').posicion)).toBeLessThan(1);
    m.cuadro({ pulsar: [1] }, 1);
    m.esperar(150);
    expect(m.actuador('a1').posicion).toBeGreaterThan(89);
    expect(m.actuador('a1').llego).toBe(true);
    m.cuadro({ pulsar: [1] }, 1);
    m.esperar(150);
    expect(Math.abs(m.actuador('a1').posicion)).toBeLessThan(1);
    expect(m.actuador('a1').llego).toBe(true);
    expect(JSON.stringify(g)).toBe(antes);
    m.liberar();
  });

  it('en el banco anclado choca con una caja del mundo y se detiene sin atravesarla; al cerrarse vuelve', () => {
    const g = carroConPuerta();
    g.anclaBanco = 'b3';
    // A 90° la hoja llegaría a z = −1 (el vehículo nace en z = 0) con su bloque de −1,25 a −0,75; la caja ocupa de −1,65 a −1,15: la puerta se atora hacia los 48°.
    const caja = conCaja(BANCO, POS_BANCO);
    const m = new Mesa(g, caja);
    m.correr(60);
    const rotacionAntes = m.actuador('a1').posicion;
    expect(Math.abs(rotacionAntes)).toBeLessThan(1);
    let hundido = 0;
    m.correr(240, { a1: 90 }, 0, () => (hundido = Math.max(hundido, penetracion(m, g, POS_BANCO))));
    const a = m.actuador('a1');
    expect(a.posicion).toBeGreaterThan(30);
    expect(a.posicion).toBeLessThan(70);
    expect(a.llego).toBe(false);
    expect(Math.abs(a.velocidad)).toBeLessThan(5); // se detuvo contra la caja
    expect(hundido).toBeLessThan(0.03); // no la atraviesa: a lo más unos milímetros de contacto blando
    const quieta = a.posicion;
    m.correr(60, { a1: 90 });
    expect(Math.abs(m.actuador('a1').posicion - quieta)).toBeLessThan(2); // sigue ahí empujando, no la cruza
    m.correr(240, { a1: 0 });
    expect(Math.abs(m.actuador('a1').posicion)).toBeLessThan(1);
    expect(m.actuador('a1').llego).toBe(true);
    m.liberar();
  });

  it('con el vehículo suelto la puerta empuja la caja del mundo sin atravesarla (el carro cede)', () => {
    const g = carroConPuerta();
    const m = new Mesa(g, conCaja(suelo(), POS_SUELTO));
    m.correr(60);
    let hundido = 0;
    m.correr(300, { a1: 90 }, 0, () => (hundido = Math.max(hundido, penetracion(m, g, POS_SUELTO))));
    expect(hundido).toBeLessThan(0.04);
    expect(m.cuerpoDe('b1').posicion[2]).toBeGreaterThan(0.2); // empujó la caja y el carro cedió hacia adelante: hubo choque de verdad
    expect(Number.isFinite(m.actuador('a1').posicion)).toBe(true);
    m.liberar();
  });
});
