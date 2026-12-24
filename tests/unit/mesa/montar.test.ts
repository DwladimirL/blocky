import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fijarCerrarLazo } from '../../../src/editor/conectores/candidatas';
import { basesDeConjunto, conectoresLibres, lugarDeMesa, primeraEnMesa } from '../../../src/editor/mesa/montar';
import { duplicarGrupo } from '../../../src/editor/grupo';
import { unidoA } from '../../../src/editor/mesa/conjuntos';
import { cerrarLazoDeMotor } from '../../../src/editor/motor-chico/cerrar-lazo';
import { cajaPieza, cajaVehiculo } from '../../../src/vehiculo/geometria';
import { motoresArmados } from '../../../src/vehiculo/reconocer-mecanismos';
import { dedo } from '../encaje-f16/ayudas';
import { conMotorMontado, conMotorSuelto, def, delMotor, desdeArriba, ID, montarApuntando } from './ayudas';

beforeAll(() => fijarCerrarLazo(cerrarLazoDeMotor));
afterAll(() => fijarCerrarLazo(null));

describe('montar un conjunto entero', () => {
  it('suelto a un lado sigue siendo un motor, sin nada que lo una al vehículo', () => {
    const g = conMotorSuelto();
    expect(unidoA(g, ID)).toEqual([]);
    expect(motoresArmados(g, def)).toHaveLength(1);
  });

  it('va por la base del bloque y solo ofrece lo que otra pieza suya no tapa', () => {
    const g = conMotorSuelto();
    const [base] = basesDeConjunto(g, def, ID);
    const suyas = g.piezas.filter((p) => p.conjunto === ID).map((p) => ({ p, d: def(p.tipo)! }));
    const una = suyas.find((x) => x.p.uid === base)!;
    expect(una.p.tipo).toContain('bloque');
    const libres = conectoresLibres(una, suyas);
    // El apoyo lo ocupa el cigüeñal, el cilindro el pistón y la tapa la culata.
    expect(libres.pasantes.map((c) => c.id)).not.toContain('apoyo');
    expect(libres.pasantes.map((c) => c.id)).not.toContain('cilindro');
    expect(libres.caras.some((c) => c.normal.y > 0.9)).toBe(false);
    expect(libres.caras.some((c) => c.normal.y < -0.9)).toBe(true);
  });

  it('sobre el chasis entra entero, unido por su base y todavía motor', () => {
    const g = conMotorSuelto();
    const m = montarApuntando(g, dedo(...desdeArriba(0, 0.5, 0)))!;
    expect(m).toMatchObject({ ok: true, motivo: null });
    expect(unidoA(m.grafo, ID)).toEqual(['b1']);
    expect(motoresArmados(m.grafo, def)).toHaveLength(1);
    expect(m.grafo.uniones).toHaveLength(conMotorMontado().uniones.length);
    // Nada se movió entre ellas.
    const d = (x: typeof g, a: string, b: string) => {
      const [p, q] = [a, b].map((u) => x.piezas.find((y) => y.uid === u)!.posicion);
      return Math.hypot(...p!.map((v, i) => v - q![i]!));
    };
    const [a, ...otras] = delMotor(g);
    for (const o of otras) expect(d(m.grafo, a!, o)).toBeCloseTo(d(g, a!, o), 3);
  });

  it('acostado, la base no toca ningún botón: lo dice y no monta', () => {
    const m = montarApuntando(conMotorSuelto(), dedo(...desdeArriba(0, 0.5, 0)), { gira: 'z' })!;
    expect(m.ok).toBe(false);
  });

  it('si otra pieza suya choca con el vehículo, no entra', () => {
    const g = conMotorSuelto();
    const estorbo = { uid: 'x1', tipo: 'bloque', posicion: [0, 0.85, 0] as [number, number, number], rotacion: [0, 0, 0] as [number, number, number], enGrilla: true };
    const m = montarApuntando({ ...g, piezas: [...g.piezas, estorbo] }, dedo([0, 0.5, 0.2], [0, 0.6, 1]));
    expect(m === null || !m.ok).toBe(true);
  });

  it('la primera pieza cae apoyada en el centro de la mesa, lejos del vehículo', () => {
    const g = conMotorMontado();
    const lugar = lugarDeMesa(g, def);
    const p = primeraEnMesa(g, def, 'viga-chica', lugar)!;
    const caja = cajaPieza(def('viga-chica')!, p);
    expect(caja.min.y).toBeCloseTo(lugar[1], 4);
    expect(caja.min.x).toBeGreaterThan(cajaVehiculo(g, def).max.x + 0.5);
    expect(lugarDeMesa({ ...g, piezas: [] }, def)).toEqual([0, 0, 0]);
  });
});

it('dos motores montados lado a lado hacen uno de dos cilindros: bloque con bloque y cigüeñal con cigüeñal', () => {
  const g = conMotorSuelto();
  const m = montarApuntando(g, dedo(...desdeArriba(0, 0.5, 0)))!;
  const r = duplicarGrupo(m.grafo, def, delMotor(m.grafo), [2, 0, 0]);
  if (!r.ok) throw new Error(r.motivo);
  const segundo = { ...r.grafo, piezas: r.grafo.piezas.map((p) => (r.piezas.includes(p.uid) ? { ...p, conjunto: 'conjunto-2' } : p)), conjuntos: [...r.grafo.conjuntos!, { ...r.grafo.conjuntos![0]!, id: 'conjunto-2' }] };
  const n = montarApuntando(segundo, dedo(...desdeArriba(0.1, 0.5, 0)), {}, 'conjunto-2')!;
  expect(n.ok, `${n.motivo} ${n.con}`).toBe(true);
  const fijas = n.grafo.uniones.filter((u) => u.tipo === 'fija').map((u) => `${u.a.pieza}/${u.a.punto} ${u.b.pieza}/${u.b.punto}`);
  expect(motoresArmados(n.grafo, def), fijas.join('\n')).toHaveLength(1);
  expect(motoresArmados(n.grafo, def)[0]!.cilindros, fijas.join('\n')).toHaveLength(2);
});
