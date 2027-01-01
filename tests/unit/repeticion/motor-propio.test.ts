// F24: la repetición guarda el ángulo, las vueltas y si está roto cada motor propio, y lo pone en cualquier instante, también hacia atrás.
import { describe, expect, it } from 'vitest';
import { ESCENARIO_EJEMPLO } from '../../../src/contratos/ejemplos';
import { GrabadoraPrueba, type FuenteFisica } from '../../../src/manejo/repeticion/grabadora';
import { ReproductorRepeticion } from '../../../src/manejo/repeticion/reproductor';
import type { MotorEnMarcha } from '../../../src/render/motor-propio/en-escena';
import { def, EscenaAnotada, TRINEO } from './ayudas';

const PASO_S = 1 / 60;

class ConMotores extends EscenaAnotada {
  motores: readonly MotorEnMarcha[] | null = null;
  moverMotoresPropios(e: readonly MotorEnMarcha[]): void {
    this.motores = e;
  }
}

/** Dos motores: `a` sube 10 rpm por paso y se rompe a los 2 s; `b` va fijo a 1000. */
function grabar(uids: string[]): GrabadoraPrueba {
  let n = 0;
  let grados = 0;
  const sim: FuenteFisica = {
    get tiempoS() {
      return n * PASO_S;
    },
    idChasis: 0,
    cantidadCuerpos: 1,
    cuerpoDe: () => 0,
    escribirPoses: (p, r, d) => {
      p.fill(0, d * 3, d * 3 + 3);
      r.set([0, 0, 0, 1], d * 4);
    },
    escribirRpmHelices: () => undefined,
    uidsHelices: [],
    escribirEnganches: () => undefined,
    estadosEnganches: () => [],
    motoresBanco: () => [],
    estadoDanoDe: () => null,
    objetos: null,
    uidsPropios: uids,
    escribirMotoresPropios: (s, d) => s.set([grados, n >= 120 ? 0 : 1000 + 10 * n, n >= 120 ? 1 : 0, n * 100, 1000, 0].slice(0, uids.length * 3), d),
  };
  const g = new GrabadoraPrueba(sim, { grafo: TRINEO, def, escenario: ESCENARIO_EJEMPLO });
  for (n = 1; n <= 240; n++) {
    if (n < 120) grados += (1000 + 10 * n) * 6 * PASO_S;
    g.paso({ velocidadKmh: 0, altitudM: 0 });
  }
  return g;
}

describe('la repetición de un motor propio', () => {
  it('sigue su ángulo y se rompe cuando se rompió; hacia atrás, vuelve a andar', () => {
    const escena = new ConMotores();
    const r = new ReproductorRepeticion(grabar(['a', 'b']).grabacion, { escena });
    expect(r.ordenar({ orden: 'abrir', desde: 'prueba' })).toBe(true);
    r.ordenar({ orden: 'ir-a', instanteS: 1 });
    const al1 = escena.motores!;
    expect(al1.map((m) => m.pieza)).toEqual(['a', 'b']);
    expect(al1[0]!.estado).toBe('encendido');
    expect(al1[0]!.rpm).toBeCloseTo(1600, 3);
    expect(al1[1]!.grados).toBeCloseTo(6000, 3);
    r.ordenar({ orden: 'ir-a', instanteS: 1 + PASO_S / 2 });
    expect(escena.motores![0]!.grados - al1[0]!.grados).toBeCloseTo((1610 * 6 * PASO_S) / 2, 3);
    r.ordenar({ orden: 'ir-a', instanteS: 3 });
    expect(escena.motores!.map((m) => m.estado)).toEqual(['roto', 'encendido']);
    r.ordenar({ orden: 'ir-a', instanteS: 1 });
    expect(escena.motores).toEqual(al1);
  });

  it('sin motores propios no graba un canal más ni le dice nada a la escena', () => {
    const escena = new ConMotores();
    const { grabacion } = grabar([]);
    expect(grabacion.anillo.nCanales).toBe(3);
    new ReproductorRepeticion(grabacion, { escena }).ordenar({ orden: 'abrir', desde: 'prueba' });
    expect(escena.motores).toBeNull();
  });
});
