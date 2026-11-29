// Piezas esculpidas en la física (de BL-T3-FORMA): los colliders salen de `convexosDePieza`, la masa se reparte entre ellos
// y el centro de masa (física y stats) es el de la forma que queda, no el centro de la caja.
import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../../src/catalogo';
import { construirEsculpido, esculpidoInicial, FISICA_USA_CONVEXOS_ESCULPIDOS, textoChoque } from '../../../src/catalogo/parametricas/esculpido';
import type { Vec3 } from '../../../src/contratos/comunes';
import type { Esculpido } from '../../../src/contratos/vehiculo';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { centroDeMasa } from '../../../src/fisica/ruedas';
import { calcularHoja } from '../../../src/stats/calculo';
import { convexosDePieza } from '../../../src/vehiculo/colliders-esculpidos';
import { masaKg } from '../../../src/vehiculo/geometria';
import { Banco, iniciarRapier } from './ayudas';

const def = cargarCatalogo().obtener;
const bloque = def('bloque')!;

const conHuecos = (huecos: Esculpido['huecos']): Esculpido => ({ ...esculpidoInicial(bloque), huecos });
/** Quita la mitad de arriba (de 0,05 a 0,25 m): queda una losa de 0,3 m de alto cuyo centro está 0,10 m por debajo del centro de la caja. */
const SIN_TAPA: Esculpido['huecos'] = [{ id: 'h1', tipo: 'caja', posicion: [0, 0.15, 0], medidas: [0.6, 0.2, 0.6] }];
/** Un agujero vertical cuadrado por el centro: la pieza ya no es convexa y necesita varios colliders. */
const AGUJERO: Esculpido['huecos'] = [{ id: 'h1', tipo: 'caja', posicion: [0, 0, 0], medidas: [0.2, 0.6, 0.2] }];

const unaPieza = (esculpido?: Esculpido): GrafoVehiculo => ({
  nombre: 'Pieza sola',
  piezas: [{ uid: 'p', tipo: 'bloque', posicion: [0, 0.25, 0], rotacion: [0, 0, 0], enGrilla: true, ...(esculpido ? { esculpido } : {}) }],
  uniones: [],
  cables: [],
  controles: [],
});

beforeAll(async () => {
  await iniciarRapier();
});

describe('esculpido-piezas en la física', () => {
  it('la física ya usa los convexos: la bandera está en true y el panel deja de decir que choca como caja', () => {
    expect(FISICA_USA_CONVEXOS_ESCULPIDOS).toBe(true);
    const c = construirEsculpido(bloque, conHuecos(AGUJERO)).colliders();
    expect(textoChoque(c)).toBe(c.aviso);
    expect(textoChoque(c)).not.toMatch(/por ahora la física usa la caja/);
  });

  it('una pieza con un agujero arma un collider por cada convexo, no uno solo con la caja que la envuelve', () => {
    const g = unaPieza(conHuecos(AGUJERO));
    const convexos = convexosDePieza(bloque, g.piezas[0]!)!;
    expect(convexos.modo).toBe('convexos');
    expect(convexos.convexos.length).toBeGreaterThan(1);
    const b = new Banco(g);
    b.correr(1, {});
    // El suelo del banco es una caja; el resto son los convexos de la pieza.
    expect(b.sim.mundo.colliders.len()).toBe(1 + convexos.convexos.length);
    b.liberar();
    // Sin esculpir, un solo collider.
    const entera = new Banco(unaPieza());
    entera.correr(1, {});
    expect(entera.sim.mundo.colliders.len()).toBe(2);
    entera.liberar();
  });

  it('la masa de la pieza se reparte entre sus convexos: el cuerpo pesa lo mismo que dice masaKg (volumen real × densidad)', () => {
    const g = unaPieza(conHuecos(AGUJERO));
    const esperada = masaKg(bloque, g.piezas[0]!);
    // 0,125 − 0,2·0,2·0,5 = 0,105 m³ de cuerpo, a 200 kg/m³: 21 kg (no los 25 kg de la caja entera).
    expect(esperada).toBeCloseTo(21, 6);
    const b = new Banco(g);
    b.correr(2, {});
    let masa = 0;
    b.sim.mundo.forEachRigidBody((rb: RAPIER.RigidBody) => {
      masa += rb.mass();
    });
    expect(masa).toBeCloseTo(esperada, 3);
    b.liberar();
  });

  it('el centro de masa baja con la tapa quitada: 0,10 m por debajo del centro, en la física y en la hoja de stats', () => {
    const g = unaPieza(conHuecos(SIN_TAPA));
    const forma = construirEsculpido(bloque, conHuecos(SIN_TAPA));
    expect(forma.centroideM[1]).toBeCloseTo(-0.1, 6);
    expect(forma.centroideM[0]).toBeCloseTo(0, 6);
    expect(forma.centroideM[2]).toBeCloseTo(0, 6);
    // Stats: la altura del centro de masa sobre el fondo de la caja (−0,25 m) es 0,15 m; la pieza entera la tendría a 0,25 m.
    expect(calcularHoja(g, def).centroMasaAltura.valor).toBeCloseTo(0.15, 6);
    expect(calcularHoja(unaPieza(), def).centroMasaAltura.valor).toBeCloseTo(0.25, 6);
    expect(centroDeMasa(g, def).y).toBeCloseTo(0.15, 6);
    // Física: el centro de masa del cuerpo (calculado por Rapier con sus convexos) coincide: la pieza está a 0,25 m del origen del cuerpo y su centro de masa, 0,10 m más abajo.
    const b = new Banco(g);
    b.correr(1, {});
    let dy = NaN;
    b.sim.mundo.forEachRigidBody((rb: RAPIER.RigidBody) => {
      dy = rb.worldCom().y - rb.translation().y;
    });
    expect(dy).toBeCloseTo(0.15, 2);
    b.liberar();
  });

  it('el centro de masa sigue la rotación de la pieza: con la losa girada 90° sobre Z, el desplazamiento pasa a X', () => {
    const girada: GrafoVehiculo = { ...unaPieza(conHuecos(SIN_TAPA)) };
    girada.piezas = [{ ...girada.piezas[0]!, rotacion: [0, 0, 90] as Vec3 }];
    // Rotar 90° sobre Z lleva −Y local a +X del vehículo.
    expect(centroDeMasa(girada, def).x).toBeCloseTo(0.1, 6);
  });
});
