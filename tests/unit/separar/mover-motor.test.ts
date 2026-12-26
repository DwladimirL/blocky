// BL-T18-SEPARAR: mover o girar un motor chico hasta tocar un bloque o a otro motor no pega lo que gira adentro (cigüeñal, biela, pistón) a lo de al lado.
import { beforeAll, expect, it } from 'vitest';
import type { Uid } from '../../../src/contratos/comunes';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { fijarCerrarLazo } from '../../../src/editor/conectores/candidatas';
import { moverGrupo } from '../../../src/editor/grupo';
import { cerrarLazoDeMotor } from '../../../src/editor/motor-chico/cerrar-lazo';
import { cajaPieza } from '../../../src/vehiculo/geometria';
import { motoresArmados } from '../../../src/vehiculo/reconocer-mecanismos';
import { conMotorSuelto, def, delMotor } from '../mesa/ayudas';

beforeAll(() => fijarCerrarLazo(cerrarLazoDeMotor));

/** Los pares de piezas unidas entre lo que gira en el motor y lo de afuera. */
function pegadasAdentro(g: GrafoVehiculo, motor: readonly Uid[]): string[] {
  const gira = new Set(g.piezas.filter((p) => motor.includes(p.uid) && /ciguenal|biela|piston/.test(p.tipo)).map((p) => p.uid));
  return g.uniones.filter((u) => u.tipo === 'fija' && (gira.has(u.a.pieza) ? !motor.includes(u.b.pieza) : gira.has(u.b.pieza) && !motor.includes(u.a.pieza))).map((u) => `${u.a.pieza}-${u.b.pieza}`);
}

it.each([0, 1, 2] as const)('contra un bloque grande por el eje %s, el motor queda libre de girar', (eje) => {
  const g = conMotorSuelto();
  const motor = delMotor(g);
  const caja = motor.map((u) => g.piezas.find((p) => p.uid === u)!).reduce((c, p) => c.union(cajaPieza(def(p.tipo)!, p)), cajaPieza(def(g.piezas.find((p) => p.uid === motor[0])!.tipo)!, g.piezas.find((p) => p.uid === motor[0])!));
  let tocan = 0;
  for (const p of g.piezas.filter((x) => motor.includes(x.uid) && /motor/.test(x.tipo))) {
    const suya = cajaPieza(def(p.tipo)!, p);
    const otra = cajaPieza(def('bloque')!, g.piezas.find((x) => x.uid === 'b1')!);
    for (const lado of [1, -1]) {
      const d = [0, 1, 2].map((i) => (i === eje ? (lado > 0 ? otra.max.getComponent(i) - caja.min.getComponent(i) : otra.min.getComponent(i) - caja.max.getComponent(i)) : (otra.min.getComponent(i) + otra.max.getComponent(i)) / 2 - (suya.min.getComponent(i) + suya.max.getComponent(i)) / 2)) as [number, number, number];
      const r = moverGrupo(g, def, motor, d);
      if (!r.ok) continue;
      tocan++;
      expect(pegadasAdentro(r.grafo, motor)).toEqual([]);
      expect(motoresArmados(r.grafo, def)).toHaveLength(1);
    }
  }
  expect(tocan).toBeGreaterThan(0);
});
