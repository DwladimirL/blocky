// F19 · BL-T19-VIVOS, parte 2 (D-178, `MecanismosVivos.md`): lo nuevo nace vivo, qué dice y qué deja cambiar «Rígida al manejar», el plano de antes y los textos. Sin pantalla.
import { describe, expect, it } from 'vitest';
import type { AccionSeleccion } from '../../../src/contratos/seleccion';
import type { GrafoVehiculo, PiezaColocada, Union } from '../../../src/contratos/vehiculo';
import { MAX_VIVAS } from '../../../src/contratos/vivos';
import { cuantosQuedanRigidos } from '../../../src/arranque/prueba';
import { conVivasNuevas, datoMotivo, dondeSeMueve, esDeAntes, lineaRigidez, porSoltar, rigidezDe, textoPlanoDeAntes, textoQuedoRigida, textoRigida, textoSoltados } from '../../../src/editor/taller/vivos';
import { recorridoDe } from '../../../src/editor/taller/vivos-pantalla';
import { unir } from '../../../src/editor/unir';
import { htmlBarraContextual } from '../../../src/ui/barra-contextual';
import { ModeloVehiculo } from '../../../src/vehiculo/modelo';
import { Banco, pz } from '../encaje-f16/ayudas';
import { bloque, CAJON_Y_TAPA, carroCon, def, EJEMPLOS, pieza, todoVivo, une } from './ayudas';

const eje = [1, 0, 0] as [number, number, number];
const BRAZO: [PiezaColocada[], Union[]] = [
  [bloque('z1', [0.25, 0.25, -1.25], [0.5, 0.4, 1.8]), pieza('r5', 'rueda', [0.55, 0.25, -1.6], [0, 180, 0])],
  [une('v1', 'bisagra', 'b5', 'z1', { ancla: [0.25, 0.25, -0.75], eje }, ['z-', 'z+']), une('v2', 'bisagra', 'z1', 'r5', {}, ['x+', 'eje'])],
];
const decidido = (g: GrafoVehiculo): GrafoVehiculo => ({ ...g, vivasDecididas: true });
const tapaConBisagra = (g: GrafoVehiculo) => unir(g, def, 'b6', 'q2', { tipo: 'bisagra', ancla: [-0.25, 0.5, -0.25], eje: 'x' });

describe('lo que se une desde ahora', () => {
  it('«Unir» pone `viva` en una articulación, no en el eje de una rueda ni en una unión fija', () => {
    const suelto = { ...CAJON_Y_TAPA, uniones: CAJON_Y_TAPA.uniones.filter((u) => u.b.pieza !== 'q2') };
    const r = tapaConBisagra(suelto);
    expect(r.ok && r.union.viva).toBe(true);
    const sinRueda = { ...CAJON_Y_TAPA, uniones: CAJON_Y_TAPA.uniones.filter((u) => u.b.pieza !== 'r1') };
    const rueda = sinRueda.piezas.find((p) => p.uid === 'r1')!;
    const chasis = CAJON_Y_TAPA.uniones.find((u) => u.b.pieza === 'r1')!.a.pieza;
    const e = unir(sinRueda, def, chasis, 'r1', { tipo: 'bisagra', ancla: rueda.posicion, eje: 'x' });
    expect(e.ok && e.union.tipo).toBe('bisagra');
    expect(e.ok && e.union.viva).toBeUndefined();
  });
  it('cambiar una que el jugador puso rígida la deja rígida; en un plano de antes, la suelta', () => {
    const [elegida, deAntes] = [tapaConBisagra(decidido(CAJON_Y_TAPA)), tapaConBisagra(CAJON_Y_TAPA)];
    expect(elegida.ok && elegida.cambiada && elegida.union.viva).toBeUndefined();
    expect(deAntes.ok && deAntes.union.viva).toBe(true);
  });
  it('al encajar: la varilla en un agujero nace viva; un bloque en la cuadrícula, fijo', () => {
    const b = new Banco(pz('v', 'viga', [0, 1, 0]));
    b.apuntar('varilla', [0.43, 1.04, 0.05]);
    b.soltar();
    expect(b.grafo.uniones.map((u) => [u.tipo, u.viva])).toEqual([['bisagra', true]]);
    const c = new Banco(pz('b', 'bloque', [0, 0.25, 0]));
    c.apuntar('bloque', [0, 0.5, 0], [0, 1, 0.01]);
    c.soltar();
    expect(c.grafo.uniones.map((u) => [u.tipo, u.viva])).toEqual([['fija', undefined]]);
  });
  it('al volver a montar algo, viven las uniones nuevas con el vehículo; las de adentro llegan como se guardaron', () => {
    const antes = { ...CAJON_Y_TAPA, piezas: CAJON_Y_TAPA.piezas.filter((p) => p.uid !== 'q1' && p.uid !== 'q2'), uniones: CAJON_Y_TAPA.uniones.filter((u) => !['q1', 'q2'].includes(u.b.pieza)) };
    const adentro = une('dentro', 'bisagra', 'q1', 'q2', { ancla: [0, 1, 0], eje });
    const r = conVivasNuevas(antes, { ...CAJON_Y_TAPA, uniones: [...CAJON_Y_TAPA.uniones, adentro] }, def);
    expect(Object.fromEntries(r.uniones.filter((u) => ['u14', 'u15', 'dentro'].includes(u.uid)).map((u) => [u.uid, u.viva]))).toEqual({ u14: true, u15: true, dentro: undefined });
    expect(conVivasNuevas(r, r, def)).toBe(r);
  });
});

describe('«Rígida al manejar»', () => {
  it('lo elegido manda: se mueve, elegida y de antes se pueden cambiar', () => {
    expect(rigidezDe(todoVivo(CAJON_Y_TAPA), def, ['q1'])).toMatchObject({ rigida: false, razon: null, cambiables: ['u14'] });
    expect(rigidezDe(decidido(CAJON_Y_TAPA), def, ['q1'])).toMatchObject({ rigida: true, razon: 'elegida', cambiables: ['u14'] });
    expect(rigidezDe(CAJON_Y_TAPA, def, ['q1'])).toMatchObject({ rigida: true, razon: 'de-antes', cambiables: ['u14'] });
  });
  it('sin articulación no sale, ni con el vehículo entero elegido', () => {
    expect(rigidezDe(CAJON_Y_TAPA, def, ['r1'])).toBeNull();
    expect(rigidezDe(CAJON_Y_TAPA, def, CAJON_Y_TAPA.piezas.map((p) => p.uid))).toBeNull();
  });
  it('una rueda en brazo sin quién la sostenga: apagado y con su porqué, aunque el plano sea de antes', () => {
    for (const g of [carroCon(...BRAZO), decidido(carroCon(...BRAZO)), todoVivo(carroCon(...BRAZO))]) {
      const e = rigidezDe(g, def, ['z1'])!;
      expect(e).toMatchObject({ rigida: true, razon: 'rueda', cambiables: [] });
      expect(textoRigida(e.razon)).toBe('Va rígida al manejar: carga el carro sin resorte. Ponle un pistón o una bisagra con motor.');
      expect(datoMotivo(e.razon!)).toBe('carga-sin-resorte');
    }
  });
  it('los engranajes y el motor armado, con su motivo; soltar todo en el reloj no los suelta', () => {
    const reloj = Object.keys(EJEMPLOS).find((id) => id.includes('reloj'))!;
    const g = EJEMPLOS[reloj]!;
    const m = new ModeloVehiculo();
    m.reemplazar(structuredClone(g));
    m.fijarVivas(porSoltar(m.vista, def), true);
    const razones = new Set(g.piezas.map((p) => rigidezDe(m.vista, def, [p.uid])).filter((e) => e && !e.cambiables.length).map((e) => e!.razon));
    expect(razones.has('banco')).toBe(true);
    expect(textoRigida('formula')).toBe('Va rígida: el motor o la caja que armaste se mueve por cálculo.');
  });
  it('con 41, la de menos masa va rígida y lo dice', () => {
    const n = MAX_VIVAS + 1;
    const g = todoVivo(carroCon(
      Array.from({ length: n }, (_, i) => bloque(`t${i}`, [0, 2 + i, 0], [0.4, 0.4, 0.4], 100 + 10 * i)),
      Array.from({ length: n }, (_, i) => une(`w${i}`, 'bisagra', 'b1', `t${i}`, { ancla: [0, 1.8 + i, 0], eje })),
    ));
    expect(rigidezDe(g, def, ['t0'])).toMatchObject({ rigida: true, razon: 'tope', cambiables: [] });
    expect(rigidezDe(g, def, ['t40'])).toMatchObject({ rigida: false });
    expect(textoRigida('tope')).toBe('Va rígida: ya hay 40 que se mueven.');
  });
  it('un solo Deshacer, y el botón es un interruptor', () => {
    const m = new ModeloVehiculo();
    m.reemplazar(todoVivo(CAJON_Y_TAPA));
    m.fijarVivas(rigidezDe(m.vista, def, ['q1'])!.cambiables, false);
    expect(rigidezDe(m.vista, def, ['q1'])).toMatchObject({ rigida: true, razon: 'elegida' });
    m.deshacer();
    expect(rigidezDe(m.vista, def, ['q1'])).toMatchObject({ rigida: false });
    const html = htmlBarraContextual([{ id: 'rigidaAlManejar', etiqueta: 'Rígida al manejar', herramienta: null, disponible: true, lugar: 'barra', activa: true } as unknown as AccionSeleccion]);
    expect(html).toContain('role="switch" aria-checked="true" data-rigida="true"');
    expect(html).not.toContain('aria-pressed');
  });
});

describe('un plano de antes', () => {
  it('pregunta si algo se puede soltar y nadie decidió', () => {
    expect(esDeAntes(CAJON_Y_TAPA, def)).toBe(true);
    expect(esDeAntes(decidido(CAJON_Y_TAPA), def)).toBe(false);
    expect(porSoltar(decidido(CAJON_Y_TAPA), def)).toEqual(['u14', 'u15']);
    expect(esDeAntes(todoVivo(CAJON_Y_TAPA), def)).toBe(false);
    // Soltar no cambiaría nada: no se pregunta en vano.
    expect(esDeAntes(carroCon(...BRAZO), def)).toBe(false);
  });
  it('uno nuevo con su única bisagra puesta rígida no es de antes', () => {
    const m = new ModeloVehiculo();
    m.reemplazar(todoVivo(CAJON_Y_TAPA));
    m.fijarVivas(['u14', 'u15'], false);
    expect(esDeAntes(m.vista, def)).toBe(false);
  });
  it('soltar es un solo Deshacer, y «Dejar igual» se recuerda', () => {
    const m = new ModeloVehiculo();
    m.reemplazar(structuredClone(CAJON_Y_TAPA));
    m.fijarVivas(porSoltar(m.vista, def), true);
    expect(porSoltar(m.vista, def)).toEqual([]);
    m.deshacer();
    expect(esDeAntes(m.vista, def)).toBe(true);
    m.dejarVivasIgual();
    expect(esDeAntes(m.vista, def)).toBe(false);
  });
});

describe('los textos', () => {
  it('cuántas y de qué tipo', () => {
    expect(textoPlanoDeAntes(CAJON_Y_TAPA, ['u15'])).toBe('Su bisagra va rígida al manejar. ¿La soltamos? El carro puede andar distinto.');
    expect(textoPlanoDeAntes(CAJON_Y_TAPA, ['u14', 'u15'])).toMatch(/^Sus 2 uniones móviles van rígidas al manejar\. ¿Las soltamos\?/);
    expect(textoSoltados(CAJON_Y_TAPA, ['u15'])).toBe('1 bisagra se mueve ya al manejar · se puede deshacer');
    expect(textoQuedoRigida(CAJON_Y_TAPA, def, 'u15', 'q2').texto).toMatch(/^Su bisagra se abrió más de 25 cm\. Sigue unid[oa], pero ya no se mueve en esta prueba\.$/);
    expect(lineaRigidez(CAJON_Y_TAPA, def, ['q2'], rigidezDe(CAJON_Y_TAPA, def, ['q2'])!)).toMatch(/^con bisagra (al|a la) .+ · rígida al manejar$/);
    expect(dondeSeMueve(todoVivo(CAJON_Y_TAPA), def, 'u14')).toBe('Se mueve en el banco y al manejar.');
  });
  it('los nombres en plural de las tres', () => {
    const g = carroCon([bloque('t1', [0, 2, 0]), bloque('t2', [0, 4, 0])], [une('w1', 'rotula', 'b1', 't1'), une('w2', 'rotula', 'b1', 't2')]);
    expect(textoSoltados(g, ['w1', 'w2'])).toBe('2 rótulas se mueven ya al manejar · se puede deshacer');
  });
  it('al empezar la prueba cuentan las que nadie eligió', () => {
    expect(cuantosQuedanRigidos(CAJON_Y_TAPA, def)).toBe(2);
    expect(cuantosQuedanRigidos(decidido(CAJON_Y_TAPA), def)).toBe(0);
    expect(cuantosQuedanRigidos(todoVivo(CAJON_Y_TAPA), def)).toBe(0);
  });
  it('el recorrido: un arco que pasa por la pieza, o la línea de la corredera', () => {
    const p = CAJON_Y_TAPA.piezas.find((x) => x.uid === 'q2')!;
    const arco = recorridoDe(CAJON_Y_TAPA, CAJON_Y_TAPA.uniones.find((u) => u.uid === 'u15')!, 'q2');
    expect(arco).toHaveLength(17);
    p.posicion.forEach((v, i) => expect(arco[8]!.toArray()[i]).toBeCloseTo(v, 6));
    const linea = recorridoDe(CAJON_Y_TAPA, une('c', 'corredera', 'b1', 'q1', { ancla: [0, 0, 0], eje, recorrido: [-0.2, 0.3] }), 'q1');
    expect(linea[1]!.x - linea[0]!.x).toBeCloseTo(0.5, 6);
  });
});
