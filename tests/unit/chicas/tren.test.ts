// F17 (BL-T17-KIT, D-153): un tren de dos engranajes chicos, armado con la mano, gira en el banco con la relación y el sentido que dijo la placa.
import { Quaternion, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { PIEZAS_F17 } from '../../../src/catalogo';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { BANCO } from '../../../src/mundo/escenarios';
import type { Engrane } from '../../../src/vehiculo/engranar';
import { catalogo, fija, iniciarRapier, Mesa } from '../actuadores/ayudas';
import { Banco, pz } from './ayudas';

beforeAll(async () => {
  // El banco de las pruebas de actuadores usa el catálogo base: se le suman las chicas.
  for (const d of PIEZAS_F17) catalogo.porId.set(d.id, d);
  await iniciarRapier();
});

/** El motor `m1` lleva el de `a` dientes en su salida; el de `b` va en un Eje chico que pasa por una Viga chica, a 125 mm. */
function tren(a: number, b: number): { grafo: GrafoVehiculo; engrane: Engrane; uid: string } {
  const x = ((a + b) * 0.00625) / 2;
  const banco = new Banco(
    pz('b1', 'bloque', [0, 0.25, 0]),
    pz('b2', 'bloque', [0.5, 0.25, 0]),
    pz('b3', 'bloque', [0.5, 0.25, 0.5]),
    pz('e1', 'bateria', [0, 0.25, -0.375]),
    pz('m1', 'bisagra-motor', [0, 0.25, 0.375], [90, 0, 0], { actuador: { grupo: 1, modo: 'alternar', reposo: 0, activo: 90, giro: { rpm: 15 } } }),
    pz('g1', 'engranaje-chico', [0, 0.25, 0.5125], [0, 0, 0], { medidas: { dientes: a } }),
    pz('v1', 'viga-chica', [0.15, 0.25, 0.5375], [0, 0, 0], { medidas: { largo: 200 } }),
  );
  banco.grafo = {
    ...banco.grafo,
    anclaBanco: 'b1',
    uniones: [fija('u1', 'b1', 'x+', 'b2', 'x-'), fija('u2', 'b2', 'z+', 'b3', 'z-'), fija('u3', 'b1', 'z-', 'e1', 'base'), fija('u4', 'b1', 'z+', 'm1', 'base'), fija('u5', 'm1', 'salida', 'g1', 'z-'), fija('u6', 'b3', 'x-', 'v1', 'x+')],
    cables: [{ uid: 'k1', desde: 'e1', hasta: 'm1' }],
  };
  banco.tomar('eje-chico', { largo: 75 }).apuntar([x, 0.25, 0.55]);
  banco.soltar();
  const r = banco.tomar('engranaje-chico', { dientes: b }).apuntar([x, 0.26, 0.5125], [0, 1, 0.3]);
  const uid = banco.soltar().uid;
  return { grafo: banco.grafo, engrane: r.engrane!, uid };
}

/** Cuánto giró la pieza sobre Z respecto del mundo, en vueltas, sumando paso a paso. */
class Giro {
  vueltas = 0;
  private antes: Quaternion;
  constructor(private readonly m: Mesa, private readonly uid: string) {
    this.antes = this.leer();
  }
  private leer = () => this.m.sim.poseInterpolada(this.m.sim.cuerpoDe(this.uid)!, 1)!.rotacion.clone();
  seguir(): void {
    const q = this.leer();
    const v = new Vector3(1, 0, 0).applyQuaternion(q.clone().multiply(this.antes.clone().invert()));
    this.vueltas += Math.atan2(v.y, v.x) / (2 * Math.PI);
    this.antes = q;
  }
}

describe('un tren de dos engranajes chicos en el banco', () => {
  it.each([[8, 32], [16, 24], [20, 20], [24, 16]])('%i con %i: el segundo gira lo que dice la placa, y al revés', (a, b) => {
    const { grafo, engrane, uid } = tren(a, b);
    expect(engrane).toMatchObject({ caso: 'engranan', con: 'g1', sentido: 'al revés' });
    if (engrane.caso !== 'engranan') return;
    expect(engrane.relacion).toBeCloseTo(-a / b, 9);
    const m = new Mesa(grafo, BANCO);
    m.correr(30);
    const [g1, g2] = [new Giro(m, 'g1'), new Giro(m, uid)];
    for (let i = 0; i < 8 * 60; i++) {
      m.paso({ m1: 0 });
      g1.seguir();
      g2.seguir();
    }
    expect(Math.abs(g1.vueltas)).toBeGreaterThan(1.5);
    expect(g2.vueltas / g1.vueltas).toBeCloseTo(engrane.relacion, 2);
    m.liberar();
  });

  it('un casquillo en el mismo eje no lo confunde', () => {
    const { grafo, uid } = tren(8, 32);
    const banco = new Banco();
    banco.grafo = grafo;
    banco.tomar('casquillo').apuntar([0.125, 0.26, 0.5625], [0, 1, 0]);
    banco.soltar();
    // El casquillo va primero en la lista: su bisagra con el Eje se encuentra antes que la de la viga.
    banco.grafo.uniones.unshift(banco.grafo.uniones.pop()!);
    const m = new Mesa(banco.grafo, BANCO);
    m.correr(30);
    const [g1, g2] = [new Giro(m, 'g1'), new Giro(m, uid)];
    for (let i = 0; i < 8 * 60; i++) {
      m.paso({ m1: 0 });
      g1.seguir();
      g2.seguir();
    }
    expect(g2.vueltas / g1.vueltas).toBeCloseTo(-1 / 4, 2);
    m.liberar();
  });
});
