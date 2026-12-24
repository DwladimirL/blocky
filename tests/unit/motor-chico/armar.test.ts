// F17 (D-151): con el encaje solo, sin «Unir» y sin escribir medidas, las piezas de motor dan un motor que el juego reconoce.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { primerMotor } from '../../../src/contratos/ejemplos';
import type { PapelMotor } from '../../../src/contratos/motor-chico';
import { fijarCerrarLazo } from '../../../src/editor/conectores/candidatas';
import { cerrarLazoDeMotor } from '../../../src/editor/motor-chico/cerrar-lazo';
import { diagnosticarMotor } from '../../../src/vehiculo/guia-motor';
import { motoresArmados, reconocerMecanismos } from '../../../src/vehiculo/reconocer-mecanismos';
import { ARRIBA, armar, conTanque, COSTADO, def, junto, motorAMano, UIDS } from './ayudas';

beforeAll(() => fijarCerrarLazo(cerrarLazoDeMotor));
afterAll(() => fijarCerrarLazo(null));

const ORDENES: PapelMotor[][] = [
  ['bloque', 'ciguenal', 'biela', 'piston', 'culata'],
  ['bloque', 'ciguenal', 'piston', 'biela', 'culata'],
  ['bloque', 'piston', 'ciguenal', 'biela', 'culata'],
];

describe('armar solo con el encaje', () => {
  it.each(ORDENES.map((o) => [o.join(' → '), o] as const))('%s', (_n, orden) => {
    const g = armar(orden).grafo;
    const [motor, ...mas] = motoresArmados(g, def);
    expect(mas).toEqual([]);
    expect(motor!.cilindros).toHaveLength(1);
    expect(motor!.cilindros[0]!.carreraMm).toBeCloseTo(50, 0);
    expect(motor!.cilindros[0]!.largoBielaMm).toBeCloseTo(100, 0);
    expect(motor!.configuracion.cilindros[0]!.diametroMm).toBe(50);
    expect(diagnosticarMotor(g, def)!.faltas.map((f) => f.codigo)).toEqual(['sin-tanque']);
    expect(diagnosticarMotor(conTanque(g), def)).toMatchObject({ listo: true, faltas: [], aMedias: 0 });
    // Cada unión nueva del lazo salió del encaje, con sus conectores.
    expect(g.uniones.filter((u) => u.tipo !== 'fija').map((u) => u.tipo).sort()).toEqual(['bisagra', 'bisagra', 'bisagra', 'corredera']);
    for (const u of g.uniones.filter((x) => x.tipo !== 'fija')) expect(u.conector, u.uid).toBeDefined();
  });

  it.each([15, 90, 135, 180, 270, 345])('con el tramo a %i°, la biela inclinada llega igual al cilindro', (angulo) => {
    for (const orden of ORDENES.slice(0, 2)) {
      const g = armar(orden, { ciguenal: { angulo } }).grafo;
      expect(motoresArmados(g, def), orden.join()).toHaveLength(1);
      expect(diagnosticarMotor(conTanque(g), def)!.faltas, orden.join()).toEqual([]);
    }
  });

  it('con otras medidas: carrera de 80, biela de 150, 70 de diámetro y 230 de alto', () => {
    const medidas = { bloque: { alto: 230, diametro: 70 }, ciguenal: { carrera: 80 }, biela: { largo: 150 }, piston: { diametro: 70 }, culata: { diametro: 70 } };
    const g = armar(ORDENES[0]!, medidas).grafo;
    expect(motoresArmados(g, def)[0]!.cilindros[0]).toMatchObject({ carreraMm: 80, largoBielaMm: 150 });
    expect(motoresArmados(g, def)[0]!.configuracion.cilindros[0]!.diametroMm).toBe(70);
    expect(diagnosticarMotor(conTanque(g), def)!.listo).toBe(true);
  });

  it('si la biela no llega al pistón ya puesto, dice los milímetros y la medida que sirve; con esa, cierra', () => {
    const t = armar(['bloque', 'ciguenal', 'piston']);
    const r = t.apuntar('biela', t.donde('ciguenal', 'munequilla'), COSTADO, { largo: 75 });
    expect(r.candidata!.valida).toBe(false);
    expect(r.encaje.noEncaja).toEqual({ encaja: false, codigo: 'lazo', motivo: 'a la biela le faltan 25 mm para llegar al pistón: ponla de 100 mm' });
    const larga = t.apuntar('biela', t.donde('ciguenal', 'munequilla'), COSTADO, { largo: 150 });
    expect(larga.encaje.noEncaja!.motivo).toBe('a la biela le sobran 50 mm hasta el pistón: ponla de 100 mm');
    t.poner('biela', t.donde('ciguenal', 'munequilla'), COSTADO, { largo: 100 });
    t.poner('culata', t.donde('bloque', 'tapa'), ARRIBA);
    expect(motoresArmados(t.grafo, def)).toHaveLength(1);
  });

  it.each([100, 150])('el volante de %i mm, soltado en la punta del cigüeñal, se une a él y a nada más, centrado', (diametro) => {
    const t = armar(['bloque', 'ciguenal', 'volante', 'biela', 'piston', 'culata'], { volante: { diametro } });
    const [v, c] = [t.pieza('volante'), t.pieza('ciguenal')];
    expect(t.grafo.uniones.filter((u) => u.a.pieza === v.uid || u.b.pieza === v.uid)).toMatchObject([{ tipo: 'fija', a: { pieza: c.uid }, b: { pieza: v.uid } }]);
    expect([v.posicion[1], v.posicion[2]]).toEqual([c.posicion[1], c.posicion[2]]);
    expect(diagnosticarMotor(conTanque(t.grafo), def)!.listo).toBe(true);
  });

  it('dos tramos seguidos, armados solo con el encaje: un motor de dos cilindros', () => {
    const t = armar(['bloque', 'ciguenal', 'biela', 'piston', 'culata']);
    t.poner('bloque', t.donde('bloque', 'lado-2'), COSTADO);
    t.poner('ciguenal', t.donde('bloque', 'apoyo'), COSTADO, { angulo: 180 });
    t.poner('biela', t.donde('ciguenal', 'munequilla'), COSTADO);
    t.poner('piston', t.donde('bloque', 'tapa'), ARRIBA);
    t.poner('culata', t.donde('bloque', 'tapa'), ARRIBA);
    const motores = motoresArmados(t.grafo, def);
    expect(motores).toHaveLength(1);
    expect(motores[0]!.cilindros).toHaveLength(2);
    expect(motores[0]!.cilindros[1]!.anguloPasadorGrados).toBeCloseTo(180, 0);
  });

  it('un pistón más ancho que el cilindro no entra', () => {
    const t = armar(['bloque', 'ciguenal', 'biela']);
    const r = t.apuntar('piston', t.donde('bloque', 'tapa'), ARRIBA, { diametro: 60 });
    expect(r.candidata?.valida).toBe(false);
  });
});

describe('lo que reconoce el juego', () => {
  it.each([0, 45, 90, 180, 250])('dos cilindros con los tramos a 0° y %i°: un solo motor, con ese ángulo', (angulo) => {
    // El tramo de al lado, a 100 mm, con su cigüeñal y su bloque fijos a los del primero.
    const g = junto(motorAMano(), motorAMano({ angulo }), 'z', [0.1, 0, 0]);
    g.piezas = g.piezas.filter((p) => !['zb1', 'zt1'].includes(p.uid));
    g.uniones = g.uniones.filter((u) => !['zu1', 'zu7'].includes(u.uid));
    g.cables = g.cables.filter((c) => c.uid !== 'ze1');
    g.uniones.push({ uid: 'f1', tipo: 'fija', a: { pieza: UIDS.ciguenal, punto: 'punta-2' }, b: { pieza: `z${UIDS.ciguenal}`, punto: 'punta-1' } }, { uid: 'f2', tipo: 'fija', a: { pieza: UIDS.bloque, punto: 'lado-2' }, b: { pieza: `z${UIDS.bloque}`, punto: 'lado-1' } });
    const motores = motoresArmados(g, def);
    expect(motores).toHaveLength(1);
    expect(motores[0]!.cilindros).toHaveLength(2);
    const vuelta = motores[0]!.cilindros.map((c) => Math.round(c.anguloPasadorGrados) % 360).sort((a, b) => a - b);
    expect([angulo, (360 - angulo) % 360]).toContain(vuelta[1]);
    // Un solo tanque, cableado a un bloque, sirve a los dos.
    expect(diagnosticarMotor(g, def)).toMatchObject({ listo: true, aMedias: 0 });
  });

  it('el pistón y el bloque solos, unidos al revés (el pistón como primera pieza), son el mismo motor', () => {
    const g = motorAMano();
    const suelto = { ...g, piezas: g.piezas.filter((p) => !['b1', 't1'].includes(p.uid)), uniones: g.uniones.filter((u) => ['u2', 'u3', 'u4', 'u5', 'u6'].includes(u.uid)), cables: [], anclaBanco: undefined };
    const u = suelto.uniones.find((x) => x.uid === 'u5')!;
    const reves = { ...suelto, uniones: suelto.uniones.map((x) => (x === u ? { ...u, a: u.b, b: u.a, recorrido: [-u.recorrido![1], -u.recorrido![0]] as [number, number] } : x)) };
    expect(motoresArmados(suelto, def)).toHaveLength(1);
    expect(motoresArmados(reves, def)).toHaveLength(1);
    expect(diagnosticarMotor(reves, def)!.faltas.map((f) => f.codigo)).toEqual(['sin-tanque']);
  });

  it('«Mi primer motor» se reconoce como antes, y la guía no habla de él: no tiene bloque de motor', () => {
    const g = primerMotor();
    const [m] = motoresArmados(g, def);
    expect(m!.cilindros[0]).toMatchObject({ cilindro: 'k1', carreraMm: 100 });
    expect(m!.bancada).toContain('b1');
    expect(reconocerMecanismos(g, def).map((x) => x.tipo)).toContain('motor-armado');
    expect(diagnosticarMotor(g, def)).toBeNull();
  });
});
