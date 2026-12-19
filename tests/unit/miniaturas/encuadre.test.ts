// BL-MJ-13: la foto encuadra el vehículo entero (las 8 esquinas de su caja dentro del cuadro, con margen) desde tres cuartos fijos.
import { Box3, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { cargarCatalogo, CATALOGO_CON_CINTA } from '../../../src/catalogo';
import { CARRO_CHASIS_ESCULPIDO_F10 } from '../../../src/contratos/ejemplos/f10';
import { cajaVehiculo } from '../../../src/vehiculo/geometria';
import {
  ALTO_MINIATURA_PX,
  ANCHO_MINIATURA_PX,
  camaraMiniatura,
  direccionMiniatura,
  ELEVACION_MINIATURA_GRADOS,
  encuadreMiniatura,
  esquinasEnPantalla,
  MARGEN_MINIATURA,
} from '../../../src/render/captura';

const LIMITE = 1 - 2 * MARGEN_MINIATURA;
const caja = (min: [number, number, number], max: [number, number, number]) => new Box3(new Vector3(...min), new Vector3(...max));

const CASOS: [string, Box3][] = [
  ['chico (un bloque de 0,5 m)', caja([-0.25, 0, -0.25], [0.25, 0.5, 0.25])],
  ['largo (tren de 12 m)', caja([-0.75, 0, -6], [0.75, 1.5, 6])],
  ['alto (cohete de 8 m)', caja([-0.5, 0, -0.5], [0.5, 8, 0.5])],
  ['ancho (ala de 10 m)', caja([-5, 0.5, -1], [5, 1, 1])],
  ['corrido del origen', caja([3, 2, 7], [4.5, 3, 9])],
];

describe('encuadre de la foto (BL-MJ-13)', () => {
  for (const [nombre, c] of CASOS) {
    it(`${nombre}: las 8 esquinas caen dentro del cuadro con 10 % de margen, y justo (sin sobrar cuadro)`, () => {
      const cam = camaraMiniatura(c, ANCHO_MINIATURA_PX / ALTO_MINIATURA_PX);
      const ndc = esquinasEnPantalla(c, cam);
      for (const p of ndc) {
        expect(Math.abs(p.x)).toBeLessThanOrEqual(LIMITE + 1e-6);
        expect(Math.abs(p.y)).toBeLessThanOrEqual(LIMITE + 1e-6);
        // Delante de la cámara, entre el plano cercano y el lejano.
        expect(p.z).toBeGreaterThan(-1);
        expect(p.z).toBeLessThan(1);
      }
      // Justo: alguna esquina toca el margen (el vehículo no queda chiquito en el medio).
      const mayor = Math.max(...ndc.map((p) => Math.max(Math.abs(p.x), Math.abs(p.y))));
      expect(mayor).toBeGreaterThan(LIMITE - 1e-3);
    });
  }

  it('la vista es de tres cuartos: adelante (+Z) a la izquierda (+X), 30° arriba, mirando al centro de la caja', () => {
    const c = CASOS[1]![1];
    const e = encuadreMiniatura(c);
    const centro = c.getCenter(new Vector3());
    expect(e.objetivo.distanceTo(centro)).toBeLessThan(1e-9);
    const d = e.posicion.clone().sub(centro).normalize();
    expect(d.x).toBeGreaterThan(0);
    expect(d.z).toBeGreaterThan(0);
    expect(Math.abs(d.x - d.z)).toBeLessThan(1e-9);
    expect((Math.asin(d.y) * 180) / Math.PI).toBeCloseTo(ELEVACION_MINIATURA_GRADOS, 6);
    expect(d.distanceTo(direccionMiniatura())).toBeLessThan(1e-9);
  });

  it('sin piezas (caja vacía) se encuadra un metro en el origen, sin NaN', () => {
    const e = encuadreMiniatura(new Box3());
    expect(Number.isFinite(e.distanciaM)).toBe(true);
    expect(e.objetivo.y).toBeCloseTo(0.5);
  });

  it('el ejemplo chasis-esculpido cabe entero', () => {
    const c = cajaVehiculo(CARRO_CHASIS_ESCULPIDO_F10, cargarCatalogo(CATALOGO_CON_CINTA).obtener);
    expect(c.isEmpty()).toBe(false);
    for (const p of esquinasEnPantalla(c, camaraMiniatura(c))) {
      expect(Math.abs(p.x)).toBeLessThanOrEqual(LIMITE + 1e-6);
      expect(Math.abs(p.y)).toBeLessThanOrEqual(LIMITE + 1e-6);
    }
  });
});
