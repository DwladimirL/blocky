// BL-T4-T2-CIERRE: el taller dibuja la bisagra con motor girada donde la física la deja (mismo eje y mismo signo).
// posesDeReposo (src/vehiculo/mecanismos.ts) contra la unión revoluta de src/fisica/actuadores.ts, con la puerta de dos bloques de las pruebas de ACTUADORES.
import { Quaternion, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { posesDeReposo } from '../../../src/vehiculo/mecanismos';
import { carroCon, def, fija, iniciarRapier, Mesa } from '../actuadores/ayudas';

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
  g.anclaBanco = undefined;
  return g;
}

/** Dónde está el centro de la pieza `uid` en el marco del vehículo (el del cuerpo de la base del actuador), según la física. */
function enMarcoDelVehiculo(m: Mesa, g: GrafoVehiculo, uid: string, base: string): Vector3 {
  const c = m.cuerpoDe(uid);
  const b = m.cuerpoDe(base);
  const local = new Vector3(...g.piezas.find((p) => p.uid === uid)!.posicion);
  const mundo = local.applyQuaternion(new Quaternion(...c.rotacion)).add(new Vector3(...c.posicion));
  return mundo.sub(new Vector3(...b.posicion)).applyQuaternion(new Quaternion(...b.rotacion).invert());
}

describe('bisagra con motor: taller y física giran igual', () => {
  beforeAll(async () => {
    await iniciarRapier();
  });

  for (const angulo of [45, -60, 90]) {
    it(`a ${angulo}° la hoja de la puerta queda en el mismo sitio en el dibujo del taller y en la física`, () => {
      const g = carroConPuerta();
      const m = new Mesa(g);
      m.correr(240, { a1: angulo });
      const fisica = enMarcoDelVehiculo(m, g, 'b8', 'a1');
      m.liberar();
      const conReposo = structuredClone(g);
      conReposo.piezas.find((p) => p.uid === 'a1')!.actuador = { grupo: 1, modo: 'alternar', reposo: angulo, activo: 90 };
      const pose = posesDeReposo(conReposo, def).get('b8')!;
      const taller = new Vector3(0.25, 1, -0.5).applyMatrix4(pose);
      expect(fisica.distanceTo(taller)).toBeLessThan(0.05);
    });
  }
});
