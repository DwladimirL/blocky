// BL-VR-31 (H10 de la revisión en vivo de F17): pegar un motor chico contra otro no pega el cigüeñal de uno al bloque del otro. Antes se trababan los dos.
import { beforeAll, expect, it } from 'vitest';
import type { Vec3 } from '../../../src/contratos/comunes';
import { fijarCerrarLazo } from '../../../src/editor/conectores/candidatas';
import { copiarGrupo, pegarGrupo } from '../../../src/editor/copiar';
import { cerrarLazoDeMotor } from '../../../src/editor/motor-chico/cerrar-lazo';
import { cajaPieza } from '../../../src/vehiculo/geometria';
import { motoresArmados } from '../../../src/vehiculo/reconocer-mecanismos';
import { conMotorMontado, conMotorSuelto } from '../mesa/ayudas';
import { def } from '../motor-chico/ayudas';

beforeAll(() => fijarCerrarLazo(cerrarLazoDeMotor));

const CARAS = [[0, 1], [0, -1], [1, 1], [2, 1], [2, -1]] as const;

it.each([['montado', conMotorMontado], ['suelto', conMotorSuelto]] as const)('motor %s: donde quepa la copia, los dos se reconocen', (_n, hacer) => {
  const g = hacer();
  const id = g.conjuntos![0]!.id;
  const c = copiarGrupo(g, def, g.piezas.filter((p) => p.conjunto === id).map((p) => p.uid));
  if (!c.ok) throw new Error(c.motivo);
  const antes = motoresArmados(g, def).length;
  let pegadas = 0;
  for (const p of g.piezas) {
    const caja = cajaPieza(def(p.tipo)!, p);
    for (const [e, s] of CARAS) {
      const punto = caja.min.clone().add(caja.max).multiplyScalar(0.5).toArray() as Vec3;
      punto[e] = (s > 0 ? caja.max : caja.min).getComponent(e);
      const normal: Vec3 = [0, 0, 0];
      normal[e] = s;
      const r = pegarGrupo(g, def, c.copia, { pieza: p.uid, punto, normal });
      if (!r.ok) continue;
      pegadas++;
      expect(motoresArmados(r.grafo, def).length, `${p.tipo} ${e} ${s}`).toBe(antes + 1);
    }
  }
  expect(pegadas).toBeGreaterThan(5);
});
