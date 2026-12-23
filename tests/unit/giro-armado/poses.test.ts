// D-150: la pose de cada parte a cualquier ángulo es la de la geometría: la biela no cambia de largo, el pistón no sale de su guía y todo sigue unido donde se armó.
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { posesMotor } from '../../../src/catalogo/motor/poses';
import type { Vec3 } from '../../../src/contratos/comunes';
import { primerMotor } from '../../../src/contratos/ejemplos';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { cinematicasDeMotores, posesDePartes, type PoseParte } from '../../../src/manejo/motor-armado';
import { cifrasBielaManivela, motoresArmados } from '../../../src/vehiculo/reconocer-mecanismos';
import { dosCilindros, transformado } from '../armado/ayudas';
import { motorEnLinea } from '../hoja-armado/ayudas';
import { conVolante, motorAMano } from '../motor-chico/ayudas';
import { chicoEnLinea, def } from './ayudas';

const TOL_M = 1e-4;
const llevar = (p: PoseParte, v: Vec3) => new Vector3(...v).applyQuaternion(p.giro).add(p.posicion);

/** «Mi primer motor» con el pistón, su guía y su bulón corridos 15 mm de través: una guía que no pasa por el eje. */
function conDesfase(): GrafoVehiculo {
  const g = primerMotor();
  const dz = 0.015;
  const [r, L] = [0.05, 0.2];
  const y = 0.75 + r + Math.sqrt(L * L - dz * dz);
  for (const u of g.uniones) if (u.uid === 'u5' || u.uid === 'u6') u.ancla = [0.32, y, dz];
  for (const p of g.piezas) if (['p1', 'k1'].includes(p.uid)) p.posicion = [p.posicion[0], p.posicion[1], dz];
  return g;
}

const CASOS: [string, GrafoVehiculo, number][] = [
  ['«Mi primer motor»', primerMotor(), 1],
  ['«Mi primer motor», girado 37° y corrido', transformado(primerMotor(), 37, [1.3, 0.2, -2], 'q'), 1],
  ['con la guía fuera del eje', conDesfase(), 1],
  ['dos cilindros enfrentados', dosCilindros(), 2],
  ['cuatro cilindros en línea', motorEnLinea(4, 40), 4],
  ['motor chico', motorAMano(), 1],
  ['motor chico con volante, armado a 65°', conVolante(motorAMano({ angulo: 65 })), 1],
  ['motor chico de dos, a 180°', chicoEnLinea(2, 180), 2],
  ['motor chico de cuatro, a 90°', chicoEnLinea(4, 90), 4],
];

describe('la pose por fórmula', () => {
  it.each(CASOS)('%s: a 360 ángulos, la biela conserva su largo y el pistón va por su guía', (_nombre, g, cilindros) => {
    const [c] = cinematicasDeMotores(g, def);
    const [m] = motoresArmados(g, def);
    expect(c!.cilindros).toHaveLength(cilindros);
    const bulones = m!.cilindros.map((k) => g.uniones.find((u) => u.tipo === 'bisagra' && [u.a.pieza, u.b.pieza].some((x) => k.biela.includes(x)) && [u.a.pieza, u.b.pieza].some((x) => k.piston.includes(x)))!.ancla!);
    let peor = 0;
    for (let i = 0; i < 360; i++) {
      const poses = posesDePartes(c!, i);
      m!.cilindros.forEach((k, j) => {
        const [cig, biela, piston] = [poses[0]!, poses[1 + 2 * j]!, poses[2 + 2 * j]!];
        // Los dos extremos de la biela, donde los tienen el cigüeñal y el pistón: no se separan.
        peor = Math.max(peor, llevar(biela, k.pasador).distanceTo(llevar(cig, k.pasador)), llevar(biela, bulones[j]!).distanceTo(llevar(piston, bulones[j]!)));
        const largo = llevar(cig, k.pasador).distanceTo(llevar(piston, bulones[j]!));
        peor = Math.max(peor, Math.abs(largo - new Vector3(...k.pasador).distanceTo(new Vector3(...bulones[j]!))));
        // El pistón, en la recta de su guía y sin girar.
        const guia = g.uniones.find((u) => u.tipo === 'corredera' && [u.a.pieza, u.b.pieza].some((x) => k.piston.includes(x)))!;
        peor = Math.max(peor, llevar(piston, guia.ancla!).sub(new Vector3(...guia.ancla!)).projectOnPlane(new Vector3(...guia.eje!).normalize()).length());
        expect(Math.abs(piston.giro.w)).toBeCloseTo(1, 12);
      });
    }
    expect(peor).toBeLessThanOrEqual(TOL_M);
  });

  it.each(CASOS)('%s: en el ángulo en que se armó, nada se mueve de su sitio', (_nombre, g) => {
    const [c] = cinematicasDeMotores(g, def);
    for (const p of posesDePartes(c!, c!.armadoGrados)) {
      expect(p.posicion.length()).toBeLessThan(1e-9);
      expect(Math.abs(p.giro.w)).toBeCloseTo(1, 12);
    }
  });

  it('con la guía por el eje, el pistón baja lo que dice `posesMotor`; y siempre, la carrera es la de `cifrasBielaManivela`', () => {
    for (const [, g] of CASOS) {
      const [c] = cinematicasDeMotores(g, def);
      const [m] = motoresArmados(g, def);
      const k = c!.cilindros[0]!;
      const altura = (grados: number) => posesDePartes(c!, grados)[2]!.posicion.dot(k.u);
      const alturas = Array.from({ length: 720 }, (_, i) => altura(i / 2));
      const cifras = cifrasBielaManivela(k.radioM, k.bielaM, k.desfaseM);
      expect(Math.max(...alturas) - Math.min(...alturas)).toBeCloseTo(cifras.carreraM, 6);
      if (Math.abs(k.desfaseM) > 1e-4) continue;
      for (let i = 0; i < 360; i += 7) expect(altura(0) - altura(i)).toBeCloseTo(posesMotor(m!.configuracion, i)[0]!.pistonM, 4);
    }
  });

  it('el volante gira con el cigüeñal', () => {
    const g = conVolante(motorAMano());
    const [c] = cinematicasDeMotores(g, def);
    expect(c!.partes[0]!.piezas).toEqual(expect.arrayContaining(['c1', 'v1']));
  });
});
