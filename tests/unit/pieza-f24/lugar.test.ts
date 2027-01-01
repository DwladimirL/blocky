// F24 (`MotorPropio.md`, M7, M9, M10, M25, M26): dónde va el motor, qué dice si no cabe y que con «Poner todo lo que falta» quede un carro completo.
import { beforeAll, describe, expect, it } from 'vitest';
import { chasisDeEscalera } from '../../../src/catalogo/transmision-armada/ejemplo';
import { CARRO_MOTOR_PROPIO_EJEMPLO, MOTORES_PROPIOS_EJEMPLO } from '../../../src/contratos/ejemplos/motor-propio';
import { MAX_MOTORES_PROPIOS } from '../../../src/contratos/motor-propio';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { vistaDelCamino } from '../../../src/editor/conectores/camino';
import { alPonerMotor } from '../../../src/editor/motor-al-poner';
import { sinSitioParaMotores } from '../../../src/editor/motor-propio';
import { ponerLoQueFalta } from '../../../src/editor/conectores/sitios-transmision';
import { trozoMotorPropio } from '../../../src/perezoso/motor-propio';
import { chasisConRuedas } from '../../../src/ui/motor-propio/chasis';
import { conQue, cuantoSubir, mejorLugar, salidaDe, subido, zDeEmpuje } from '../../../src/ui/motor-propio/lugar';
import { def } from '../planos-f19/simular';

const V8 = MOTORES_PROPIOS_EJEMPLO.v8;
const conSitio = (g: GrafoVehiculo, l: NonNullable<ReturnType<typeof mejorLugar>>): GrafoVehiculo => ({ ...g, piezas: [...g.piezas, l.sitio.colocada], uniones: [...g.uniones, ...l.sitio.uniones] });

beforeAll(async () => {
  await trozoMotorPropio.cargar();
});

describe('el chasis con ruedas', () => {
  it('mide 4 m, tiene cuatro ruedas y un tanque', () => {
    const g = chasisConRuedas();
    const z = g.piezas.filter((p) => p.tipo === 'bloque').map((p) => p.posicion[2]);
    expect(Math.max(...z) - Math.min(...z) + 1).toBe(4);
    expect(g.piezas.filter((p) => p.tipo === 'rueda')).toHaveLength(4);
    expect(g.piezas.some((p) => p.tipo === 'tanque-combustible')).toBe(true);
    expect(g.piezas.some((p) => p.motorPropio)).toBe(false);
    expect(chasisConRuedas()).not.toBe(g);
  });
});

describe('dónde va el motor', () => {
  it('en el chasis de 4 m cabe sin chocar, con la salida hacia las ruedas que empujan', () => {
    const g = chasisConRuedas();
    const l = mejorLugar(g, def, V8)!;
    expect(l.salida).toBe('atras');
    expect(salidaDe(l.sitio.colocada)).toBe('atras');
    expect(zDeEmpuje(g, def)!).toBeLessThan(l.sitio.colocada.posicion[2]);
    expect(l.sitio.uniones).toHaveLength(1);
  });

  it('puesto ahí, con su nombre y su cable, «Poner todo lo que falta» completa el camino', () => {
    const g = chasisConRuedas();
    const l = mejorLugar(g, def, V8)!;
    const uid = l.sitio.colocada.uid;
    const puesto = alPonerMotor(conSitio(g, l), uid, def);
    expect(puesto.piezas.find((p) => p.uid === uid)?.nombre).toBe(V8.config.nombre);
    expect(puesto.cables.some((c) => c.desde === 't1' && c.hasta === uid)).toBe(true);
    const solo = vistaDelCamino(puesto, def)!;
    expect(solo.filas[0]).toMatchObject({ uid, nombre: V8.config.nombre, e: 'ok' });
    expect(solo.filas[0]!.detalle).toMatch(/^\d+ hp · \d+ N·m$/);
    expect(solo.ahora?.titulo).toBe('Falta el acople');
    expect(solo.ahora?.texto).toContain('Enciende y suena, pero las ruedas no reciben fuerza.');
    const r = ponerLoQueFalta(puesto, def, uid, true);
    expect(r.freno).toBeNull();
    expect(vistaDelCamino(r.grafo, def)!.completo).toBe(true);
    // H7 de la revisión en vivo: la pieza que perdió su motor no lleva ✓.
    const sin = { ...r.grafo, piezas: r.grafo.piezas.map(({ motorPropio, ...p }) => p) };
    expect(vistaDelCamino(sin, def)!.filas.find((f) => f.papel === 'motor')).toMatchObject({ e: 'falta' });
  });

  it('otro igual lleva número, y el nombre largo se recorta', () => {
    const g = CARRO_MOTOR_PROPIO_EJEMPLO;
    const m = g.piezas.find((p) => p.motorPropio)!;
    const dos: GrafoVehiculo = { ...g, piezas: [...g.piezas.map((p) => (p === m ? { ...p, nombre: V8.config.nombre } : p)), { ...m, uid: 'otro', motorPropio: V8 }] };
    expect(alPonerMotor(dos, 'otro', def).piezas.find((p) => p.uid === 'otro')?.nombre).toBe(`${V8.config.nombre} 2`);
  });

  it('en el de 3 m con su motor no cabe: dice con qué choca, cuánto le falta, y subido cabe', () => {
    const g = chasisDeEscalera();
    const l = mejorLugar(g, def, V8)!;
    const p = l.sitio.colocada;
    const sube = cuantoSubir(g, def, p)!;
    expect(sube).toBeGreaterThan(0);
    expect(subido(g, def, p, null, sube)!.colocada.posicion[1]).toBeCloseTo(p.posicion[1] + sube, 3);
    expect(conQue(g, def, 'r1')).toBe('las ruedas de adelante');
  });

  it('sin nada donde ponerlo, lo lleva el jugador', () => {
    expect(mejorLugar({ ...chasisConRuedas(), piezas: [], uniones: [], controles: [] }, def, V8)).toBeNull();
  });
});

it('pasado el máximo de motores, dice cuántos lleva un carro', () => {
  const m = { motorPropio: V8 };
  const lleno = { piezas: Array.from({ length: MAX_MOTORES_PROPIOS }, () => m) } as unknown as GrafoVehiculo;
  expect(sinSitioParaMotores(lleno, [{}])).toBeNull();
  expect(sinSitioParaMotores(lleno, [m])).toBe(`Un carro lleva hasta ${MAX_MOTORES_PROPIOS} motores tuyos. Quita uno para poner otro.`);
});
