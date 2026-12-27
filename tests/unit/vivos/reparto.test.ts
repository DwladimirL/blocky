// F19 · BL-T19-VIVOS (D-178, criterios 8 y 10): cuáles se mueven y cuáles van rígidas, con su razón, y el vigía. Sin Rapier.
import { describe, expect, it } from 'vitest';
import { CONVOY_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { GrafoVehiculo, PiezaColocada, Union } from '../../../src/contratos/vehiculo';
import { MAX_VIVAS } from '../../../src/contratos/vivos';
import { repartirVivas, vigilarVivas } from '../../../src/fisica/vivos';
import { unionesDelMotor } from '../../../src/manejo/motor-armado';
import { motoresArmados } from '../../../src/vehiculo/reconocer-mecanismos';
import { armarGrafoConvoy } from '../../../src/rieles/convoy';
import { bloque, CAJON_Y_TAPA, carroCon, def, EJEMPLOS, pieza, todoVivo, une } from './ayudas';

const formulas = (g: GrafoVehiculo) => new Set(motoresArmados(g, def).flatMap((m) => unionesDelMotor(g, m)));
/** Las razones de cada rígida, y las vivas con «viva». */
function reparto(g: GrafoVehiculo): Record<string, string> {
  const antes = structuredClone(g);
  const r = repartirVivas(g, def, formulas(g));
  expect(g).toEqual(antes);
  for (const x of r.rigidas) expect(g.piezas.some((p) => p.uid === x.pieza), x.union).toBe(true);
  expect(new Set(r.rigidas.map((x) => x.union)).size).toBe(r.rigidas.length);
  return Object.fromEntries([...[...r.vivas].map((u) => [u, 'viva']), ...r.rigidas.map((x) => [x.union, x.razon])]);
}
const viva = { viva: true } as const;
const x = [1, 0, 0] as [number, number, number];

/** Una quinta rueda en un brazo detrás del carro, a la altura de las otras. */
const BRAZO_CON_RUEDA: [PiezaColocada[], Union[]] = [
  [bloque('z1', [0.25, 0.25, -1.25], [0.5, 0.4, 1.8]), pieza('r5', 'rueda', [0.55, 0.25, -1.6], [0, 180, 0])],
  [une('v1', 'bisagra', 'b5', 'z1', { ancla: [0.25, 0.25, -0.75], eje: x, ...viva }, ['z-', 'z+']), une('v2', 'bisagra', 'z1', 'r5', {}, ['x+', 'eje'])],
];

describe('qué se mueve al manejar', () => {
  it('sin `viva`, todas rígidas: de un plano de antes, o porque se eligió', () => {
    expect(reparto(CAJON_Y_TAPA)).toEqual({ u14: 'de-antes', u15: 'de-antes' });
    expect(reparto({ ...CAJON_Y_TAPA, vivasDecididas: true })).toEqual({ u14: 'elegida', u15: 'elegida' });
  });
  it('con `viva`, el cajón y la tapa se mueven; las ruedas no salen, y se nombra lo que cuelga', () => {
    expect(reparto(todoVivo(CAJON_Y_TAPA))).toEqual({ u14: 'viva', u15: 'viva' });
    // Aunque la unión esté escrita al revés.
    const g = structuredClone(CAJON_Y_TAPA);
    const u = g.uniones.find((y) => y.uid === 'u15')!;
    [u.a, u.b] = [u.b, u.a];
    expect(repartirVivas(g, def, new Set()).rigidas.map((r) => r.pieza)).toEqual(['q1', 'q2']);
  });
  it('una rueda en el suelo colgada de un brazo sin nada que lo sostenga: rígida', () => {
    expect(reparto(carroCon(...BRAZO_CON_RUEDA))).toEqual({ v1: 'rueda' });
  });
  it('el mismo brazo con un pistón que lo sostiene, o con la rueda en alto: se mueve', () => {
    const [piezas, uniones] = structuredClone(BRAZO_CON_RUEDA);
    const conPiston = carroCon(
      [...piezas, pieza('p1', 'piston', [-0.25, 0.75, -0.75]), bloque('z2', [-0.25, 1.1, -0.75], [0.4, 0.4, 0.4])],
      [...uniones, une('v3', 'fija', 'b6', 'p1', {}, ['y+', 'base']), une('v4', 'fija', 'p1', 'z2', {}, ['punta', 'y-']), une('v5', 'bisagra', 'z2', 'z1', { ancla: [0, 1.1, -0.75], eje: x, ...viva }, ['x+', 'y+'])],
    );
    expect(reparto(conPiston)).toEqual({ v1: 'viva', v5: 'viva' });
    piezas[1]!.posicion = [0.55, 0.9, -1.6];
    expect(reparto(carroCon(piezas, uniones))).toEqual({ v1: 'viva' });
  });
  it('un actuador que no cierra lazo con la articulación no la sostiene', () => {
    const [piezas, uniones] = structuredClone(BRAZO_CON_RUEDA);
    const g = carroCon([...piezas, pieza('m2', 'bisagra-motor', [-0.25, 0.65, -0.5]), bloque('z3', [-0.25, 1, -0.5])], [...uniones, une('v3', 'fija', 'b6', 'm2', {}, ['y+', 'base']), une('v4', 'fija', 'm2', 'z3', {}, ['salida', 'y-'])]);
    expect(reparto(g)).toEqual({ v1: 'rueda' });
  });
  it('una torre pesada sobre un carro liviano se mueve: el carro es lo que lleva las ruedas', () => {
    const g = carroCon([bloque('t1', [0, 1.2, 0], [3, 3, 3], 7800)], [une('v1', 'bisagra', 't1', 'b3', { ancla: [0, 0.5, 0], eje: [0, 1, 0], ...viva }, ['y-', 'y+'])]);
    const r = repartirVivas(g, def, new Set());
    expect([...r.vivas]).toEqual(['v1']);
    expect(r.cuelga.get('v1')).toBe('t1');
  });
  it('los ejemplos del juego con todo en `viva`: el reloj es del banco, los motores van por fórmula y las rótulas de los vagones no salen', () => {
    const r = Object.fromEntries(Object.entries(EJEMPLOS).map(([id, g]) => [id, [...new Set(Object.values(reparto(todoVivo(g))))]]));
    const nada = Object.keys(EJEMPLOS).filter((id) => !['primera-biela', 'primer-reloj', 'primer-motor', 'kit:kit-motor'].includes(id));
    expect(r).toEqual({ ...Object.fromEntries(nada.map((id) => [id, []])), 'primera-biela': ['viva'], 'primer-reloj': ['banco'], 'primer-motor': ['formula'], 'kit:kit-motor': ['formula'] });
    expect(EJEMPLOS.tren!.uniones.filter((u) => u.tipo === 'rotula')).toHaveLength(2);
  });
  it('un reloj montado en el carro deja rígido lo suyo y no la tapa', () => {
    const g = todoVivo(CAJON_Y_TAPA);
    g.piezas.push(pieza('g1', 'engranaje-40', [0, 1, 1]), pieza('g2', 'engranaje-40', [0, 1.4, 1]));
    g.uniones.push(...['g1', 'g2'].map((uid, i) => une(`w${i}`, 'bisagra', 'b1', uid, { ancla: [0, 1 + 0.4 * i, 1], eje: [0, 0, 1], ...viva })), une('w9', 'engranaje', 'g1', 'g2'));
    expect(reparto(g)).toEqual({ u14: 'viva', u15: 'viva', w0: 'banco', w1: 'banco' });
  });
  it(`de más de ${MAX_VIVAS}, quedan rígidas las que menos masa mueven`, () => {
    const n = MAX_VIVAS + 5;
    const piezas = Array.from({ length: n }, (_, i) => bloque(`k${i}`, [0, 2 + i, 0], [1, 1, 1], 100 + ((i * 7) % n) * 10));
    const g = carroCon(piezas, piezas.map((p, i) => une(`v${i}`, 'bisagra', 'b3', p.uid, { ancla: [0, 0.5, 0], eje: x, ...viva })));
    const r = reparto(g);
    const tope = Object.keys(r).filter((u) => r[u] === 'tope');
    const livianas = [...piezas].sort((a, b) => a.parametros!.densidadKgM3 - b.parametros!.densidadKgM3).slice(0, 5).map((p) => `v${p.uid.slice(1)}`);
    expect(tope.sort()).toEqual(livianas.sort());
    expect(Object.values(r).filter((y) => y === 'viva')).toHaveLength(MAX_VIVAS);
  });
  it('una cadena de 60 eslabones: rígidos los de la punta, que son los que menos llevan', () => {
    const n = 60;
    const piezas = Array.from({ length: n }, (_, i) => bloque(`k${i}`, [0, 1 + i * 0.3, 0], [0.4, 0.4, 0.4]));
    const g = carroCon(piezas, piezas.map((p, i) => une(`v${i}`, 'rotula', i ? `k${i - 1}` : 'b3', p.uid, { ancla: [0, 0.85 + i * 0.3, 0], ...viva })));
    const r = reparto(g);
    for (let i = 0; i < n; i++) expect(r[`v${i}`], `v${i}`).toBe(i < MAX_VIVAS ? 'viva' : 'tope');
  });
  it('en un convoy cada articulación cuenta una vez y cada creación se mira desde su propio cuerpo', () => {
    const con = todoVivo(CAJON_Y_TAPA);
    const { grafo } = armarGrafoConvoy(CONVOY_EJEMPLO, con, () => con);
    const r = repartirVivas(grafo, def, new Set());
    expect(r.rigidas).toEqual([]);
    expect(r.vivas.size).toBe(2 * CONVOY_EJEMPLO.creaciones.length);
  });
});

describe('el vigía', () => {
  const vigia = () => vigilarVivas(new Set(['u1', 'u2']), new Map([['u1', 'p1'], ['u2', 'p2']]));
  const pasos = (v: ReturnType<typeof vigia>, mm: number, n: number, dt = 1 / 60) => Array.from({ length: n }, () => v.paso(new Map([['u1', mm], ['u2', 5]]), dt)).flat();

  it('250 mm seguidos durante medio segundo: sale una vez, con su pieza', () => {
    const v = vigia();
    expect(pasos(v, 251, 29)).toEqual([]);
    expect(pasos(v, 251, 1)).toEqual([{ union: 'u1', pieza: 'p1', razon: 'se-abrio' }]);
    expect(pasos(v, 9999, 600)).toEqual([]);
  });
  it('si vuelve antes, la cuenta empieza de cero; en el tope justo no cuenta', () => {
    const v = vigia();
    for (let i = 0; i < 10; i++) expect([...pasos(v, 400, 29), ...pasos(v, 100, 1)]).toEqual([]);
    expect(pasos(v, 250, 600)).toEqual([]);
  });
  it('sin tiempo (en pausa) no suma', () => {
    const v = vigia();
    expect(pasos(v, 400, 1000, 0)).toEqual([]);
    expect(pasos(v, 400, 29)).toEqual([]);
  });
  it('una que no está entre las vivas no cuenta', () => {
    expect(vigia().paso(new Map([['otra', 1e6]]), 10)).toEqual([]);
  });
});
