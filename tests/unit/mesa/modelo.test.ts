import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PiezaColocada } from '../../../src/contratos/vehiculo';
import { grafoVacio } from '../../../src/contratos/vehiculo';
import { fijarCerrarLazo } from '../../../src/editor/conectores/candidatas';
import { grafoSin } from '../../../src/editor/candidata';
import { duplicarGrupo, girarGrupo, moverGrupo } from '../../../src/editor/grupo';
import { unidoA } from '../../../src/editor/mesa/conjuntos';
import { cerrarLazoDeMotor } from '../../../src/editor/motor-chico/cerrar-lazo';
import { EditorSeleccion } from '../../../src/editor/seleccion';
import { leerGrafo, serializarGrafo } from '../../../src/vehiculo/serializacion';
import { ModeloVehiculo } from '../../../src/vehiculo/modelo';
import { motoresArmados } from '../../../src/vehiculo/reconocer-mecanismos';
import { conVolante } from '../motor-chico/ayudas';
import { conMotorMontado, conMotorSuelto, def, delMotor, ID } from './ayudas';

beforeAll(() => fijarCerrarLazo(cerrarLazoDeMotor));
afterAll(() => fijarCerrarLazo(null));

const viga = (uid: string, x = 3): PiezaColocada => ({ uid, tipo: 'viga-chica', posicion: [x, 0.1, 0], rotacion: [0, 0, 0], enGrilla: false });

describe('entrar y salir', () => {
  it('sin cambios, el vehículo queda igual byte por byte y sin pasos nuevos', () => {
    const m = new ModeloVehiculo(conMotorMontado());
    const antes = JSON.stringify(m.vista);
    const paso = m.historial.indice;
    m.abrirMesa({ id: ID, nombre: 'Motor' });
    m.cerrarMesa();
    expect(JSON.stringify(m.vista)).toBe(antes);
    expect(m.historial.indice).toBe(paso);
  });

  it('una mesa nueva no deja nada en el vehículo hasta su primera pieza', () => {
    const m = new ModeloVehiculo({ ...grafoVacio(), piezas: [{ uid: 'b1', tipo: 'bloque', posicion: [0, 0.25, 0], rotacion: [0, 0, 0], enGrilla: true }] });
    m.abrirMesa({ id: 'conjunto-1', nombre: 'Conjunto 1' });
    expect(m.nombrarConjunto('conjunto-1', 'Pata')).toBe(true);
    expect(m.vista.conjuntos).toBeUndefined();
    m.colocar(viga('v1'));
    expect(m.vista.conjuntos).toMatchObject([{ id: 'conjunto-1', nombre: 'Pata' }]);
    expect(m.vista.piezas.at(-1)!.conjunto).toBe('conjunto-1');
    expect(m.vista.piezas[0]!.conjunto).toBeUndefined();
  });
});

describe('un solo Deshacer', () => {
  const conPasos = () => {
    const m = new ModeloVehiculo(conMotorMontado());
    m.colocar({ uid: 'b2', tipo: 'bloque', posicion: [0, 0.25, 1], rotacion: [0, 0, 0], enGrilla: true });
    m.abrirMesa({ id: ID, nombre: 'Motor' });
    m.colocar(viga('v1'));
    m.colocar(viga('v2', 4));
    return m;
  };
  it('adentro se detiene en el paso con que se entró', () => {
    const m = conPasos();
    m.deshacer();
    m.deshacer();
    expect(m.puedeDeshacer()).toBe(false);
    m.deshacer();
    expect(m.vista.piezas.some((p) => p.uid === 'b2')).toBe(true);
    m.rehacer();
    expect(m.vista.piezas.some((p) => p.uid === 'v1')).toBe(true);
    // El salto del historial también.
    m.irA(0);
    expect(m.vista.piezas.some((p) => p.uid === 'b2')).toBe(true);
  });
  it('afuera pasa por los pasos de adentro y sigue con los de antes', () => {
    const m = conPasos();
    m.cerrarMesa();
    m.deshacer();
    m.deshacer();
    m.deshacer();
    expect(m.vista.piezas.map((p) => p.uid)).toEqual(conMotorMontado().piezas.map((p) => p.uid));
  });
  it('lo que se deshizo afuera no se rehace adentro', () => {
    const m = conPasos();
    m.cerrarMesa();
    m.deshacer();
    m.abrirMesa({ id: ID, nombre: 'Motor' });
    expect(m.puedeRehacer()).toBe(false);
    m.cerrarMesa();
    expect(m.puedeRehacer()).toBe(true);
  });
});

describe('un conjunto desde afuera', () => {
  it('se elige entero al tocar una pieza suya; adentro, de a una', () => {
    const m = new ModeloVehiculo(conMotorMontado());
    const s = new EditorSeleccion(m, def, {});
    s.tocarPieza('m2');
    const suyo = delMotor(m.vista as ReturnType<typeof conMotorMontado>);
    expect([...s.piezas].sort()).toEqual([...suyo].sort());
    expect(s.conjunto).toBe(ID);
    expect(s.nombre()).toBe('Motor');
    s.fijarMesa(ID);
    s.tocarPieza(suyo[1]!);
    expect(s.piezas).toEqual([suyo[1]]);
    s.tocarPieza('b1');
    expect(s.piezas).toEqual([]);
  });

  it('copiado es otro conjunto, con su propio motor', () => {
    const m = new ModeloVehiculo(conMotorSuelto());
    const r = duplicarGrupo(m.grafo, def, delMotor(m.grafo));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    m.aplicarCambio(r.grafo);
    const ids = m.vista.conjuntos!.map((c) => c.id);
    expect(new Set(ids).size).toBe(2);
    for (const id of ids) expect(m.vista.piezas.filter((p) => p.conjunto === id)).toHaveLength(5);
    expect(new Set(m.vista.conjuntos!.map((c) => c.nombre)).size).toBe(2);
    expect(motoresArmados(m.grafo, def)).toHaveLength(2);
  });

  it('movido y girado lleva su marco, sus uniones de adentro y sigue siendo motor', () => {
    const m = new ModeloVehiculo(conMotorSuelto());
    const antes = m.vista.conjuntos![0]!.posicion;
    const r = moverGrupo(m.grafo, def, delMotor(m.grafo), [0, 0, 1]);
    if (!r.ok) throw new Error(r.motivo);
    m.aplicarCambio(r.grafo);
    expect(m.vista.conjuntos![0]!.posicion[2]).toBeCloseTo(antes[2] + 1, 4);
    const q = girarGrupo(m.grafo, def, delMotor(m.grafo), 'y', 90);
    if (!q.ok) throw new Error(q.motivo);
    m.aplicarCambio(q.grafo);
    expect(m.vista.uniones).toHaveLength(conMotorSuelto().uniones.length);
    expect(motoresArmados(m.grafo, def)).toHaveLength(1);
  });

  it('separado del chasis de a 0,5 m deja de estar unido, y de vuelta se une solo', () => {
    let g = conMotorMontado();
    for (const [dx, junto] of [[1, []], [-1, ['b1']]] as const) {
      const r = moverGrupo(g, def, delMotor(g), [dx, 0, 0]);
      if (!r.ok) throw new Error(r.motivo);
      g = r.grafo;
      expect(unidoA(g, ID)).toEqual(junto);
    }
  });

  it('un volante corrido y devuelto a la punta del cigüeñal queda fijo a él y no al bloque que roza', () => {
    let g = conVolante(conMotorMontado());
    for (const dx of [1, -1]) {
      const r = moverGrupo(g, def, ['v1'], [dx, 0, 0]);
      if (!r.ok) throw new Error(r.motivo);
      g = r.grafo;
    }
    const suyas = g.uniones.filter((u) => u.a.pieza === 'v1' || u.b.pieza === 'v1');
    expect(suyas.map((u) => [u.tipo, u.a.pieza === 'v1' ? u.b.pieza : u.a.pieza])).toEqual([['fija', 'm2']]);
  });

  it('quitado se va también de la lista', () => {
    const m = new ModeloVehiculo(conMotorMontado());
    m.aplicarCambio(delMotor(m.grafo).reduce(grafoSin, m.grafo));
    expect(m.vista.piezas.map((p) => p.uid)).toEqual(['b1']);
    expect(m.vista.conjuntos ?? []).toEqual([]);
  });
});

it('un plano con conjuntos va y vuelve igual', () => {
  const g = conMotorMontado();
  const r = leerGrafo(serializarGrafo(g), (t) => !!def(t));
  if (!r.ok) throw new Error(r.motivo);
  const leido = r.grafo;
  expect(leido.conjuntos).toEqual(g.conjuntos);
  expect(leido.piezas.map((p) => p.conjunto)).toEqual(g.piezas.map((p) => p.conjunto));
  const m = new ModeloVehiculo(g);
  m.reemplazar(grafoVacio());
  expect(m.vista.conjuntos).toBeUndefined();
});
