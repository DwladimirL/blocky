// BL-T22-ARREGLOS: la puerta unida en la salida de su bisagra (H3) y la rueda en un punto cualquiera (H4) giran al jalarlas y también al manejar; la etiqueta dice grados o milímetros (H5, H20).
import { Quaternion, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { ejemplosDelTaller } from '../../../src/arranque/ejemplos';
import type { Uid, Vec3 } from '../../../src/contratos/comunes';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { unirDondeEsta } from '../../../src/editor/grupo';
import { queHaceAlJalar, sesionPara } from '../../../src/editor/mover-mecanismo';
import { motorAMano, UIDS } from '../motor-chico/ayudas';
import { carroCon, fija, iniciarRapier, Manejo, Mesa } from '../actuadores/ayudas';
import { def, grafo, pieza, puertaSinUnir } from './ayudas';

const hace = (g: GrafoVehiculo, uid: Uid) => queHaceAlJalar(sesionPara(g, def, uid, null), g, def, uid);
const ejemplo = (id: string) => (ejemplosDelTaller(def) as unknown as Record<string, () => GrafoVehiculo>)[id]!();
const chasisEsculpido = () => ejemplo('chasis-esculpido');
beforeAll(async () => {
  await iniciarRapier();
});

describe('H3 · la puerta va en el lado que gira', () => {
  it('encima de la salida, centrada o corrida: una sola unión, en «salida», y al jalarla se mueve', () => {
    for (const x of [0, 0.02, 0.3]) {
      const r = unirDondeEsta(puertaSinUnir([x, 0.85, 0]), def, ['p'], ['h']);
      expect(r.nuevas.map((u) => (u.a.pieza === 'h' ? u.a : u.b).punto)).toEqual(['salida']);
      expect(hace(r.grafo, 'p')).toBe('mueve');
    }
  });
  it('contra un costado: va a la base, fija', () => {
    const r = unirDondeEsta(puertaSinUnir([0.75, 0.65, 0]), def, ['p'], ['h']);
    expect(r.nuevas.every((u) => (u.a.pieza === 'h' ? u.a : u.b).punto === 'base')).toBe(true);
  });
  it('lo mismo con un pistón: en la punta', () => {
    const g: GrafoVehiculo = { ...grafo([pieza('b', 'bloque', [0, 0.25, 0]), pieza('h', 'piston', [0, 0.75, 0]), pieza('p', 'bloque', [0.05, 1.25, 0])]), uniones: [fija('u1', 'b', 'y+', 'h', 'base')] };
    const r = unirDondeEsta(g, def, ['p'], ['h']);
    expect(r.nuevas.map((u) => (u.a.pieza === 'h' ? u.a : u.b).punto)).toEqual(['punta']);
    expect(hace(r.grafo, 'p')).toBe('mueve');
  });
  it('al manejar, la puerta unida así abre 90° y sigue en su bisagra', () => {
    const g = carroCon(
      [
        { uid: 'a1', tipo: 'bisagra-motor', posicion: [-0.25, 0.625, -0.5], rotacion: [0, 0, 0], enGrilla: true, actuador: { grupo: 1, modo: 'alternar', reposo: 0, activo: 90 } },
        { uid: 'p', tipo: 'viga', posicion: [0.05, 0.85, -0.5], rotacion: [0, 0, 0], enGrilla: false },
      ],
      [fija('ua1', 'b6', 'y+', 'a1', 'base')],
      [{ uid: 'cb1', desde: 'e1', hasta: 'a1' }],
    );
    const m = new Manejo(unirDondeEsta(g, def, ['p'], ['a1']).grafo);
    m.esperar(30);
    m.cuadro({ pulsar: [1] }, 1);
    m.esperar(150);
    expect(m.actuador('a1').posicion).toBeGreaterThan(89);
    const mira = (uid: Uid) => new Vector3(1, 0, 0).applyQuaternion(new Quaternion(...m.cuerpoDe(uid).rotacion));
    expect(Math.abs(mira('p').dot(mira('b6')))).toBeLessThan(0.05);
    m.sim.liberar();
  });
});

describe('H4 · la rueda en un punto cualquiera de una cara', () => {
  it('en el chasis esculpido gira al jalarla', () => {
    const g = chasisEsculpido();
    expect(g.uniones.some((u) => u.tipo === 'bisagra' && u.a.punto === 'libre' && u.b.pieza === 'r1')).toBe(true);
    expect(hace(g, 'r1')).toBe('mueve');
  });
  const enVarilla = (): GrafoVehiculo => {
    const g = grafo([pieza('b', 'bloque', [0, 0.25, 0]), pieza('r', 'rueda', [0.6, 0.25, 0])]);
    return { ...g, uniones: [{ uid: 'u', tipo: 'bisagra', a: { pieza: 'r', punto: 'libre', normal: [-1, 0, 0] }, b: { pieza: 'b', punto: 'libre', normal: [1, 0, 0] }, ancla: [0.25, 0.25, 0] }] };
  };
  it('sin eje guardado, gira en el de la rueda', () => expect(hace(enVarilla(), 'r')).toBe('mueve'));
  it('al manejar el chasis esculpido, esa rueda da vueltas', () => {
    const m = new Mesa(chasisEsculpido());
    let vueltas = 0;
    let antes: Quaternion | null = null;
    m.correr(180, {}, 1, () => {
      const q = new Quaternion(...m.cuerpoDe('r1').rotacion);
      vueltas += antes ? antes.angleTo(q) / (2 * Math.PI) : 0;
      antes = q;
    });
    expect(vueltas).toBeGreaterThan(2);
    m.liberar();
  });
});

describe('H5 y H20 · la etiqueta', () => {
  const haciaPunto = (p: Vec3, ojo: Vec3 = [2.2, 3, 2.6]) => ({ origen: ojo, dir: new Vector3(...p).sub(new Vector3(...ojo)).normalize().toArray() as Vec3 });
  const jalar = (g: GrafoVehiculo, uid: Uid, de: Vec3, a: Vec3, ojo?: Vec3) => {
    const s = sesionPara(g, def, uid, null);
    s.agarrar(uid, de);
    for (let i = 1; i <= 10; i++) {
      s.llevar(haciaPunto(de.map((v, k) => v + ((a[k]! - v) * i) / 10) as Vec3, ojo));
      for (let k = 0; k < 40 && !s.medirMas(100); k++);
    }
    return s;
  };
  it('con más de un movimiento libre: lo que giró, en grados', () => {
    const g = ejemplo('brazo');
    const q = g.piezas.find((p) => p.uid === 'b7')!.posicion;
    const dicho = jalar(g, 'b7', [q[0] + 0.25, q[1], q[2] + 0.25], [q[0] - 0.3, q[1], q[2] + 0.4], [2, 2.5, 4]).texto('b7');
    expect(dicho).toMatch(/ · −?[1-9]\d*°$/);
  });
  it('hacia atrás dice −34°, no 326°', () => {
    const g = motorAMano({ angulo: 40 });
    const s = sesionPara(g, def, UIDS.ciguenal, null);
    s.agarrar(UIDS.ciguenal, g.piezas.find((p) => p.uid === UIDS.ciguenal)!.posicion);
    for (let i = 0; i < 40 && !s.medirMas(100); i++);
    expect(s.paso(UIDS.ciguenal, -1)).toBe(true);
    expect(s.texto(UIDS.ciguenal)).toBe('Cigüeñal · −5°');
  });
});
