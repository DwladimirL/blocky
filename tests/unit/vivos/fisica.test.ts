// F19 · BL-T19-VIVOS (D-178, criterios 8, 10 y 12): los mecanismos en la prueba. Se mueven y vuelven, nada se desarma, la que se abre queda rígida sin saltos, y el ritmo con 34 vivas.
import RAPIER from '@dimforge/rapier3d-compat';
import { Quaternion, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Vec3 } from '../../../src/contratos/comunes';
import type { GrafoVehiculo, PiezaColocada, Union } from '../../../src/contratos/vehiculo';
import { iniciarRapier, type SimulacionVehiculo } from '../../../src/fisica/simulacion';
import { BANCO, LOMAS_Y_TRAMO } from '../../../src/mundo/escenarios';
import { abiertaMm, bloque, CAJON_Y_TAPA, carroCon, EJEMPLOS, giroEntre, manejar, PASO_S, pieza, puntoDe, todoVivo, une } from './ayudas';

beforeAll(async () => {
  await iniciarRapier();
});

const viva = { viva: true } as const;
const x: Vec3 = [1, 0, 0];

/** Lo más que se abrió cada articulación viva, en mm. */
function peorApertura(g: GrafoVehiculo, escenario = undefined as typeof LOMAS_Y_TRAMO | undefined) {
  const vivas = g.uniones.filter((u) => u.viva && u.ancla);
  const peor = new Map<string, number>();
  const s = manejar(g, (sim) => vivas.forEach((u) => peor.set(u.uid, Math.max(peor.get(u.uid) ?? 0, abiertaMm(sim, u)))), escenario);
  const r = { peor: Math.max(0, ...peor.values()), rigidas: s.telemetria.articulacionesRigidas ?? [], cuerpos: s.sim.cantidadCuerpos };
  s.salir();
  return r;
}

/** Una carga que cuelga de una rótula en la punta de un mástil. */
const CARGA = carroCon(
  [bloque('m1a', [0, 1.25, 0], [0.3, 3, 0.3]), bloque('m1b', [0, 2.1, 0.5], [0.3, 0.3, 2.4]), bloque('c1', [0, 1.5, 1.05], [0.6, 0.6, 0.6])],
  [une('v1', 'fija', 'b3', 'm1a'), une('v2', 'fija', 'm1a', 'm1b', {}, ['y+', 'y-']), une('v3', 'rotula', 'm1b', 'c1', { ancla: [0, 2, 1.05], ...viva }, ['y-', 'y+'])],
);
/** Cuatro barras de pie sobre el carro: dos balancines y la barra que los une. */
const CUATRO_BARRAS = carroCon(
  [bloque('w1', [0, 0.9, 0.3], [0.2, 1.4, 0.2]), bloque('w2', [0, 0.9, -0.3], [0.2, 1.4, 0.2]), bloque('w3', [0.15, 1.2, 0], [0.2, 0.2, 1.6])],
  [
    une('v1', 'bisagra', 'b3', 'w1', { ancla: [0, 0.6, 0.3], eje: x, ...viva }),
    une('v2', 'bisagra', 'b3', 'w2', { ancla: [0, 0.6, -0.3], eje: x, ...viva }),
    une('v3', 'bisagra', 'w1', 'w3', { ancla: [0, 1.2, 0.3], eje: x, ...viva }, ['x+', 'x-']),
    une('v4', 'bisagra', 'w2', 'w3', { ancla: [0, 1.2, -0.3], eje: x, ...viva }, ['x+', 'x-']),
  ],
);

describe('los mecanismos se mueven al manejar', () => {
  it('el cajón corre dentro de su recorrido y la tapa gira y vuelve', () => {
    const g = todoVivo(CAJON_Y_TAPA);
    const [corre, gira] = [[] as number[], [] as number[]];
    const s = manejar(g, (sim) => {
      const eje = new Vector3(0, 0, 1).applyQuaternion(sim.poseInterpolada(sim.cuerpoDe('b5')!, 1)!.rotacion);
      corre.push(puntoDe(sim, 'q1', [0.25, 0.55, -0.55]).sub(puntoDe(sim, 'b5', [0.25, 0.55, -0.55])).dot(eje));
      gira.push(giroEntre(sim, 'b6', 'q2'));
    });
    s.salir();
    expect(Math.min(...corre)).toBeLessThan(-0.2);
    expect(Math.min(...corre)).toBeGreaterThan(-0.33);
    expect(Math.max(...corre)).toBeLessThan(0.03);
    // Al frenar vuelve hacia adelante.
    expect(corre.at(-1)!).toBeGreaterThan(-0.05);
    expect(Math.max(...gira)).toBeGreaterThan(1);
  });
  it('la carga de la rótula se atrasa al arrancar, y se queda en su punta', () => {
    const giros: number[] = [];
    const s = manejar(CARGA, (sim) => giros.push(giroEntre(sim, 'm1b', 'c1')));
    s.salir();
    expect(Math.max(...giros)).toBeGreaterThan(10);
  });
  it('las cuatro barras se mueven como un lazo cerrado', () => {
    const giros: number[] = [];
    const s = manejar(CUATRO_BARRAS, (sim) => giros.push(giroEntre(sim, 'b3', 'w1')));
    s.salir();
    expect(Math.max(...giros)).toBeGreaterThan(10);
  });
  it.each([
    ['cajón y tapa', todoVivo(CAJON_Y_TAPA)],
    ['carga', CARGA],
    ['cuatro barras', CUATRO_BARRAS],
  ])('%s: en llano y en lomas nada se desarma', (_que, g) => {
    for (const escenario of [undefined, LOMAS_Y_TRAMO]) {
      const r = peorApertura(g, escenario);
      expect(r.rigidas).toEqual([]);
      expect(r.peor).toBeLessThan(250);
    }
  });
  it('probar no escribe el grafo', () => {
    const g = todoVivo(CAJON_Y_TAPA);
    const antes = structuredClone(g);
    manejar(g).salir();
    expect(g).toEqual(antes);
  });
});

describe('lo que no aguantaría queda como hoy', () => {
  it.each(Object.keys(EJEMPLOS).filter((id) => id !== 'primera-biela'))('%s con todo en `viva` va igual que sin nada', (id) => {
    const g = EJEMPLOS[id]!;
    const poses = (y: GrafoVehiculo) => {
      const s = manejar(y);
      const r = Array.from({ length: s.sim.cantidadCuerpos }, (_, i) => s.sim.poseInterpolada(i, 1)!.posicion.toArray());
      s.salir();
      return r;
    };
    expect(poses(todoVivo(g))).toEqual(poses(g));
  });
  it('«Mi primera biela» se mueve y no se desarma', () => {
    const r = peorApertura(todoVivo(EJEMPLOS['primera-biela']!));
    expect(r.rigidas).toEqual([]);
    expect(r.peor).toBeLessThan(250);
  });
  it('la rueda en un brazo queda rígida, con su razón en la telemetría', () => {
    const g = carroCon(
      [bloque('z1', [0.25, 0.25, -1.25], [0.5, 0.4, 1.8]), pieza('r5', 'rueda', [0.55, 0.25, -1.6], [0, 180, 0])],
      [une('v1', 'bisagra', 'b5', 'z1', { ancla: [0.25, 0.25, -0.75], eje: x, ...viva }, ['z-', 'z+']), une('v2', 'bisagra', 'z1', 'r5', {}, ['x+', 'eje'])],
    );
    let mm = 0;
    const s = manejar(g, (sim) => (mm = Math.max(mm, abiertaMm(sim, g.uniones.at(-2)!))));
    expect(s.telemetria.articulacionesRigidas).toEqual([{ union: 'v1', pieza: 'z1', razon: 'rueda' }]);
    expect(s.sim.cuerpoDe('z1')).toBe(s.sim.cuerpoDe('b5'));
    s.salir();
    expect(mm).toBe(0);
  });
  it('en el banco todo se mueve como siempre, sin lista de rígidas', () => {
    const g = { ...structuredClone(CAJON_Y_TAPA), anclaBanco: 'b3' };
    const s = manejar(g, undefined, BANCO, 0.5);
    expect(s.telemetria).not.toHaveProperty('articulacionesRigidas');
    expect(s.sim.cuerpoDe('q1')).not.toBe(s.sim.cuerpoDe('b5'));
    s.salir();
  });
});

/** Cambia la junta de una unión por una cuerda de 100 m: lo que cuelga se va solo, como cuando la carga puede más que la junta. */
function aflojar(sim: SimulacionVehiculo, union: string): void {
  const dentro = sim as unknown as { juntaDeUnion: Map<string, { a: string; b: string; junta: RAPIER.ImpulseJoint }>; cuerpos: { cuerpo: RAPIER.RigidBody }[] };
  const j = dentro.juntaDeUnion.get(union)!;
  sim.mundo.removeImpulseJoint(j.junta, true);
  const cero = { x: 0, y: 0, z: 0 };
  j.junta = sim.mundo.createImpulseJoint(RAPIER.JointData.rope(100, cero, cero), dentro.cuerpos[sim.cuerpoDe(j.a)!]!.cuerpo, dentro.cuerpos[sim.cuerpoDe(j.b)!]!.cuerpo, true);
}

describe('la que se abre de más', () => {
  /** La pose de una pieza vista desde otra. */
  const vista = (sim: SimulacionVehiculo, uid: string, desde: string) => {
    const [p, b] = [sim.poseInterpolada(sim.cuerpoDe(uid)!, 1)!, sim.poseInterpolada(sim.cuerpoDe(desde)!, 1)!];
    const inv = b.rotacion.clone().invert();
    return { posicion: p.posicion.clone().sub(b.posicion).applyQuaternion(inv), rotacion: inv.multiply(p.rotacion) };
  };

  it.each([
    ['una corredera', todoVivo(CAJON_Y_TAPA), 'u14', 'q1', 'b5'],
    ['una bisagra', todoVivo(CAJON_Y_TAPA), 'u15', 'q2', 'b6'],
    ['una rótula', CARGA, 'v3', 'c1', 'm1b'],
  ])('%s queda rígida donde está, una sola vez, sin saltos ni energía nueva', (_que, g, union, uid, base) => {
    const u = g.uniones.find((y) => y.uid === union)!;
    let en = -1;
    let desde = -1;
    let antes = { posicion: new Vector3(), rotacion: new Quaternion() };
    let energiaJ = 0;
    let siguienteJ = NaN;
    const saltos: number[] = [];
    const s = manejar(g, (sim, i) => {
      if (i === 60) aflojar(sim, union);
      if (en < 0) {
        const mm = abiertaMm(sim, u);
        if (mm <= 250) desde = i;
        // El vigía avisa en el paso 30 con más de 250 mm: lo deja rígido con la pose de ese paso.
        if (i - desde === 30) {
          en = i;
          antes = vista(sim, uid, base);
          energiaJ = sim.energiaCineticaJ();
        }
        return;
      }
      if (i === en + 1) siguienteJ = sim.energiaCineticaJ();
      const v = vista(sim, uid, base);
      saltos.push(v.posicion.distanceTo(antes.posicion), v.rotacion.angleTo(antes.rotacion));
    });
    expect(en).toBeGreaterThan(60);
    expect(s.telemetria.articulacionesRigidas).toEqual([{ union, pieza: uid, razon: 'se-abrio' }]);
    s.salir();
    // Ni el paso siguiente ni el resto de la prueba la mueven más de 5 mm (o 0,005 rad).
    expect(Math.max(...saltos)).toBeLessThan(0.005);
    // El motor sigue empujando: en un paso suma poco.
    expect(siguienteJ).toBeLessThan(energiaJ * 1.02 + 5);
  });

  it('ya rígida, un golpe la corta como a cualquier unión', () => {
    const s = manejar(todoVivo(CAJON_Y_TAPA), (sim, i) => i === 1 && aflojar(sim, 'u15'), undefined, 2.5);
    expect(s.telemetria.articulacionesRigidas).toHaveLength(1);
    (s.sim as unknown as { partir: (corte: object) => void }).partir({ pieza: 'q2', uniones: ['u15'], cuelga: ['q2'], fuerzaN: 1, capacidadN: 1 });
    const lejos = () => puntoDe(s.sim, 'q2', [0, 0, 0]).distanceTo(puntoDe(s.sim, 'b6', [0, 0, 0]));
    const antes = lejos();
    s.sim.fijarVelocidad([0, 0, 5]);
    for (let i = 0; i < 90; i++) s.avanzar(PASO_S);
    expect(Math.abs(lejos() - antes)).toBeGreaterThan(0.05);
    s.salir();
  });
  it('al reaparecer vuelve a moverse', () => {
    const s = manejar(todoVivo(CAJON_Y_TAPA), (sim, i) => i === 1 && aflojar(sim, 'u15'), undefined, 2.5);
    expect(s.telemetria.articulacionesRigidas).toHaveLength(1);
    s.sim.reaparecer();
    s.avanzar(PASO_S);
    expect(s.telemetria.articulacionesRigidas).toBeUndefined();
    expect(s.sim.cuerpoDe('q2')).not.toBe(s.sim.cuerpoDe('b6'));
    s.salir();
  });
});

describe('ritmo', () => {
  it('100 piezas con 34 vivas: el paso no pasa de 4 ms (p90)', () => {
    const piezas: PiezaColocada[] = [];
    const uniones: Union[] = [];
    // 17 postes de dos eslabones cada uno, y piso hasta 100 piezas.
    for (let i = 0; i < 17; i++) {
      const [px, pz] = [((i % 5) - 2) * 0.5, (Math.floor(i / 5) - 1.5) * 0.6];
      piezas.push(bloque(`p${i}`, [px, 1, pz], [0.2, 0.8, 0.2]), bloque(`q${i}`, [px, 1.45, pz], [0.2, 0.8, 0.2]));
      uniones.push(une(`v${i}`, 'bisagra', 'b3', `p${i}`, { ancla: [px, 0.8, pz], eje: x, ...viva }), une(`w${i}`, i % 2 ? 'rotula' : 'bisagra', `p${i}`, `q${i}`, { ancla: [px, 1.22, pz], ...(i % 2 ? {} : { eje: x }), ...viva }));
    }
    for (let i = 0; piezas.length < 88; i++) {
      piezas.push(bloque(`s${i}`, [((i % 9) - 4) * 0.25, 0.55, (Math.floor(i / 9) - 2.5) * 0.25], [0.5, 0.2, 0.5]));
      uniones.push(une(`f${i}`, 'fija', 'b3', `s${i}`));
    }
    const g = carroCon(piezas, uniones);
    expect(g.piezas).toHaveLength(100);
    const p90 = (y: GrafoVehiculo) => {
      const ms: number[] = [];
      let antes = 0;
      const s = manejar(y, () => {
        const ahora = performance.now();
        if (antes) ms.push(ahora - antes);
        antes = performance.now();
      });
      expect(s.telemetria.articulacionesRigidas?.length ?? 0).toBe(y === g ? 0 : 34);
      s.salir();
      return ms.sort((a, b) => a - b)[Math.floor(ms.length * 0.9)]!;
    };
    const rigido = p90({ ...g, uniones: g.uniones.map(({ viva: _v, ...u }) => u) });
    const vivo = p90(g);
    console.info(`[BL-T19-VIVOS] paso entero, 100 piezas y 34 articulaciones, p90: rígidas ${rigido.toFixed(2)} ms · vivas ${vivo.toFixed(2)} ms`);
    expect(vivo).toBeLessThanOrEqual(4);
  });
});
