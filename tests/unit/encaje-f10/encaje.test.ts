// F10 · BL-T10-ENCAJE (D-90): la superficie real bajo el puntero, colocar con encaje en un punto libre y el contacto medido sobre la malla.
import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { cargarCatalogo } from '../../../src/catalogo';
import { ANCLA_RAMPA_F10, CARRO_EJEMPLO, CHASIS_CUNA_ESCULPIDO_F10, FOCO_EN_RAMPA_F10, NORMAL_RAMPA_F10 } from '../../../src/contratos/ejemplos';
import { superficieBienFormada } from '../../../src/contratos/seleccion';
import type { GrafoVehiculo, PiezaColocada } from '../../../src/contratos/vehiculo';
import { PUNTO_LIBRE, unionBienFormada } from '../../../src/contratos/vehiculo';
import { candidataEnSuperficie, caraBajoPunto, deslizarSobreCara, encajar, IMAN_PUNTO_FIJO_M, mallaDePieza, PASO_DESLIZAR_M, superficieBajoRayo } from '../../../src/editor/encaje-superficie';
import { moverGrupo, unionesPorContacto } from '../../../src/editor/grupo';
import { cuaternionDe } from '../../../src/vehiculo/geometria';
import { ModeloVehiculo } from '../../../src/vehiculo/modelo';

const def = cargarCatalogo().obtener;
const MM = 1e-3;
const cerca = (a: readonly number[], b: readonly number[], tol = MM) => a.every((x, i) => Math.abs(x - b[i]!) <= tol);
const abajo = (x: number, z: number) => ({ origen: [x, 3, z] as [number, number, number], dir: [0, -1, 0] as [number, number, number] });

/** Solo el chasis de 6 bloques del carro de ejemplo, con `b1` en cuña (la rampa del contrato). */
function chasis(extra: PiezaColocada[] = []): GrafoVehiculo {
  const piezas = CARRO_EJEMPLO.piezas.filter((p) => p.tipo === 'bloque').map((p) => (p.uid === 'b1' ? structuredClone(CHASIS_CUNA_ESCULPIDO_F10) : structuredClone(p)));
  const uids = new Set(piezas.map((p) => p.uid));
  return { nombre: 'Chasis', piezas: [...piezas, ...extra], uniones: CARRO_EJEMPLO.uniones.filter((u) => uids.has(u.a.pieza) && uids.has(u.b.pieza)), cables: [], controles: [] };
}

/** Un bloque con un corte inclinado 45° que le quita la esquina de arriba adelante (`corte`: lo que queda del lado de la normal se va). */
function bloqueCortado(): PiezaColocada {
  const n = [0, Math.SQRT1_2, Math.SQRT1_2] as [number, number, number];
  return {
    uid: 'c1',
    tipo: 'bloque',
    posicion: [0, 0.25, 0],
    rotacion: [0, 0, 0],
    enGrilla: true,
    esculpido: {
      puntos: [
        { id: 'v0', posicion: [-0.25, -0.25, -0.25] }, { id: 'v1', posicion: [-0.25, -0.25, 0.25] }, { id: 'v2', posicion: [0.25, -0.25, -0.25] }, { id: 'v3', posicion: [0.25, -0.25, 0.25] },
        { id: 'v4', posicion: [-0.25, 0.25, -0.25] }, { id: 'v5', posicion: [-0.25, 0.25, 0.25] }, { id: 'v6', posicion: [0.25, 0.25, -0.25] }, { id: 'v7', posicion: [0.25, 0.25, 0.25] },
      ],
      huecos: [{ id: 'h1', tipo: 'corte', posicion: [0, 0.1, 0.1], normal: n }],
    },
  };
}

describe('superficie bajo el puntero (D-90)', () => {
  it('sobre un bloque: el punto exacto y la normal de su cara de arriba', () => {
    const s = superficieBajoRayo(CARRO_EJEMPLO, def, abajo(-0.1, 0.62))!;
    expect(superficieBienFormada(s)).toBe(true);
    expect(s.pieza).toBe('b2');
    expect(cerca(s.punto, [-0.1, 0.5, 0.62])).toBe(true);
    expect(cerca(s.normal, [0, 1, 0])).toBe(true);
    expect(s.aproximada).toBe(false);
  });

  it('sobre un bloque esculpido: la rampa real, no la caja (punto y normal ±1 mm)', () => {
    const s = superficieBajoRayo(chasis(), def, abajo(0.25, 0.5))!;
    expect(s.pieza).toBe('b1');
    expect(cerca(s.punto, ANCLA_RAMPA_F10)).toBe(true);
    expect(cerca(s.normal, NORMAL_RAMPA_F10)).toBe(true);
    // Su caja llegaría a y = 0,5: la superficie real está 0,1 m más abajo.
    expect(s.punto[1]).toBeLessThan(0.5 - 0.09);
  });

  it('sobre un bloque cortado: la cara del corte con su normal inclinada', () => {
    const g: GrafoVehiculo = { nombre: 'c', piezas: [bloqueCortado()], uniones: [], cables: [], controles: [] };
    const s = superficieBajoRayo(g, def, abajo(0, 0.2))!;
    expect(s.pieza).toBe('c1');
    // El plano del corte pasa por (0, 0,35, 0,1) con normal (0, √½, √½): en z = 0,2, y = 0,25.
    expect(cerca(s.punto, [0, 0.25, 0.2])).toBe(true);
    expect(cerca(s.normal, [0, Math.SQRT1_2, Math.SQRT1_2])).toBe(true);
    // Atrás del corte la cara de arriba sigue en y = 0,5.
    expect(cerca(superficieBajoRayo(g, def, abajo(0, -0.2))!.punto, [0, 0.5, -0.2])).toBe(true);
  });

  it('al aire no hay superficie; la pieza ignorada no cuenta', () => {
    expect(superficieBajoRayo(CARRO_EJEMPLO, def, abajo(5, 5))).toBeNull();
    const s = superficieBajoRayo(CARRO_EJEMPLO, def, abajo(-0.25, 0), new Set(['m1']))!;
    expect(s.pieza).toBe('b4');
  });

  it('las flechas deslizan el punto por la cara de a 0,125 m y no salen de la pieza', () => {
    const g = chasis();
    const s = superficieBajoRayo(g, def, abajo(-0.25, 0.5))!; // centro de b2
    const d = deslizarSobreCara(g, def, s, [-1, 0, 0])!;
    expect(d.pieza).toBe('b2');
    expect(cerca(d.punto, [-0.25 - PASO_DESLIZAR_M, 0.5, 0.5])).toBe(true);
    // Desde el borde de b2 (x = −0,5) no hay más cara.
    const borde = superficieBajoRayo(g, def, abajo(-0.45, 0.5))!;
    expect(deslizarSobreCara(g, def, borde, [-1, 0, 0])).toBeNull();
    // Por la rampa de b1 sigue la cara inclinada.
    const r = superficieBajoRayo(g, def, abajo(0.25, 0.5))!;
    const r2 = deslizarSobreCara(g, def, r, [0, 0, -1])!;
    expect(r2.pieza).toBe('b1');
    expect(r2.punto[1]).toBeGreaterThan(r.punto[1]);
  });
});

describe('colocar con encaje en un punto libre (D-90)', () => {
  it('un bloque chico sobre la rampa esculpida queda como el foco del contrato, unido en ese punto', () => {
    const g = chasis();
    const sup = superficieBajoRayo(g, def, abajo(0.25, 0.5))!;
    const c = candidataEnSuperficie(g, def, 'bloque', sup, 0, { parametros: FOCO_EN_RAMPA_F10.parametros! })!;
    expect(c.valida).toBe(true);
    expect(cerca(c.pieza.posicion, FOCO_EN_RAMPA_F10.posicion)).toBe(true);
    // Mismo giro (comparado como cuaternión, ±0,1°).
    expect(Math.abs(cuaternionDe(c.pieza.rotacion).dot(cuaternionDe(FOCO_EN_RAMPA_F10.rotacion)))).toBeGreaterThan(Math.cos((0.1 * Math.PI) / 360));
    expect(c.pieza.enGrilla).toBe(false);
    const u = c.uniones[0]!;
    expect(u.tipo).toBe('fija');
    expect(u.a).toMatchObject({ pieza: 'b1', punto: PUNTO_LIBRE });
    expect(cerca(u.a.normal!, NORMAL_RAMPA_F10)).toBe(true);
    expect(u.b).toEqual({ pieza: c.pieza.uid, punto: 'y-' });
    expect(cerca(u.ancla!, ANCLA_RAMPA_F10)).toBe(true);
    expect(unionBienFormada(u)).toBe(true);
    expect(c.encaje?.libre).toBe(true);
    expect(c.encaje?.esculpida).toBe(true);
    expect(c.encaje?.inclinacionGrados).toBeCloseTo(21.8, 1);
  });

  it('R gira sobre la normal: el punto de apoyo no se mueve', () => {
    const g = chasis();
    const sup = superficieBajoRayo(g, def, abajo(0.25, 0.5))!;
    const c0 = candidataEnSuperficie(g, def, 'bloque', sup, 0, { parametros: FOCO_EN_RAMPA_F10.parametros! })!;
    const c1 = candidataEnSuperficie(g, def, 'bloque', sup, 15, { parametros: FOCO_EN_RAMPA_F10.parametros! })!;
    expect(cerca(c1.uniones[0]!.ancla!, c0.uniones[0]!.ancla!)).toBe(true);
    expect(cerca(c1.pieza.posicion, c0.pieza.posicion)).toBe(true); // el centro está sobre la normal
    expect(Math.abs(cuaternionDe(c1.pieza.rotacion).angleTo(cuaternionDe(c0.pieza.rotacion)) * 180 / Math.PI - 15)).toBeLessThan(0.01);
  });

  it(`cerca de un punto fijo (a menos de ${IMAN_PUNTO_FIJO_M} m) usa ese punto, como F9`, () => {
    const g = chasis();
    const c = encajar(g, def, 'bloque', superficieBajoRayo(g, def, abajo(-0.22, 0.47))!)!;
    expect(c.valida).toBe(true);
    expect(c.uniones[0]!.a).toEqual({ pieza: 'b2', punto: 'y+' });
    expect(c.encaje?.libre).toBe(false);
    expect(c.pieza.posicion).toEqual([-0.25, 0.75, 0.5]);
    const lejos = encajar(g, def, 'bloque', superficieBajoRayo(g, def, abajo(-0.1, 0.62))!)!;
    expect(lejos.uniones[0]!.a.punto).toBe(PUNTO_LIBRE);
    expect(cerca(lejos.pieza.posicion, [-0.1, 0.75, 0.62])).toBe(true);
  });

  it('en una cara esculpida, cerca de su punto fijo: ese punto, orientada por la normal (no a 15°)', () => {
    const g = chasis();
    const c = encajar(g, def, 'bloque', superficieBajoRayo(g, def, abajo(0.27, 0.5))!, 15, { parametros: FOCO_EN_RAMPA_F10.parametros! })!;
    expect(c.valida).toBe(true);
    expect(c.uniones[0]!.a).toEqual({ pieza: 'b1', punto: 'y+' });
    expect(c.uniones[0]!.ancla).toBeUndefined();
    expect(c.encaje?.libre).toBe(false);
    expect(c.encaje?.inclinacionGrados).toBeCloseTo(21.8, 1);
  });

  it('una rueda en un punto libre del costado de la cuña: bisagra con ancla y eje por la normal', () => {
    const g = chasis();
    const sup = superficieBajoRayo(g, def, { origen: [3, 0.25, 0.4], dir: [-1, 0, 0] })!;
    expect(sup.pieza).toBe('b1');
    const c = candidataEnSuperficie(g, def, 'rueda', sup)!;
    expect(c.valida).toBe(true);
    expect(cerca(c.pieza.posicion, [0.625, 0.25, 0.4])).toBe(true);
    const u = c.uniones[0]!;
    expect(u).toMatchObject({ tipo: 'bisagra', b: { punto: 'eje' } });
    expect(u.a.punto).toBe(PUNTO_LIBRE);
    expect(cerca(u.eje!, [1, 0, 0])).toBe(true);
    expect(unionBienFormada(u)).toBe(true);
    expect(c.controles.map((x) => x.accion).sort()).toEqual(['acelerar', 'frenar', 'girar']);
  });

  it('choca: inválida con el motivo y el nombre de la otra pieza; sobre una rueda, no', () => {
    const g = structuredClone(CARRO_EJEMPLO);
    // Sobre b3 junto a la batería e1: un bloque entero choca con ella.
    const s = superficieBajoRayo({ ...g, piezas: g.piezas.filter((p) => p.uid !== 'e1') }, def, abajo(0.3, -0.1))!;
    const c = candidataEnSuperficie(g, def, 'bloque', s)!;
    expect(c.valida).toBe(false);
    expect(c.motivo).toMatch(/^no cabe aquí: chocaría con (Batería|Motor eléctrico|Rueda). Muévela por la cara o gírala$/);
    const sr = superficieBajoRayo(g, def, { origen: [3, 0.3, 0.5], dir: [-1, 0, 0] })!;
    expect(sr.pieza).toBe('r1');
    expect(candidataEnSuperficie(g, def, 'bloque', sr)!.valida).toBe(false);
  });

  it('deshacer quita lo colocado en un paso', () => {
    const g = chasis();
    const m = new ModeloVehiculo(g);
    const c = candidataEnSuperficie(g, def, 'bloque', superficieBajoRayo(g, def, abajo(0.25, 0.5))!)!;
    m.colocar(c.pieza, c.uniones, c.controles);
    expect(m.vista.piezas.length).toBe(g.piezas.length + 1);
    m.deshacer();
    expect(m.vista).toEqual(g);
  });
});

describe('contacto medido sobre la malla (unionesPorContacto)', () => {
  it('la malla de una pieza esculpida es su forma, no su caja', () => {
    const m = mallaDePieza(def('bloque')!, CHASIS_CUNA_ESCULPIDO_F10);
    expect(m.aproximada).toBe(false);
    const arriba = caraBajoPunto(m, new Vector3(...ANCLA_RAMPA_F10), new Vector3(0, -1, 0));
    expect(arriba && cerca(arriba.toArray(), NORMAL_RAMPA_F10)).toBe(true);
    // Donde estaría la tapa de la caja (y = 0,5) no hay cara.
    expect(caraBajoPunto(m, new Vector3(0.25, 0.5, 0.6), new Vector3(0, -1, 0))).toBeNull();
  });

  it('un bloque apoyado en la rampa por un grupo movido queda unido a ella (su punto de la cara esculpida)', () => {
    const foco = { ...structuredClone(FOCO_EN_RAMPA_F10), uid: 'f1' };
    const g = chasis([foco]);
    const nuevas = unionesPorContacto(g, def, new Set(['f1']));
    expect(nuevas).toHaveLength(1);
    expect(nuevas[0]!.a.pieza).toBe('b1');
    expect(nuevas[0]!.b).toEqual({ pieza: 'f1', punto: 'y-' });
  });

  it('apoyado en la cara de un corte (sin punto del catálogo) queda unido en un punto libre', () => {
    const g: GrafoVehiculo = { nombre: 'c', piezas: [bloqueCortado()], uniones: [], cables: [], controles: [] };
    const sup = superficieBajoRayo(g, def, abajo(0, 0.2))!;
    const c = candidataEnSuperficie(g, def, 'bloque', sup, 0, { parametros: { escala: [0.5, 0.5, 0.5], ahusado: 0, densidadKgM3: 200 } })!;
    expect(c.valida).toBe(true);
    const g2: GrafoVehiculo = { ...g, piezas: [...g.piezas, c.pieza] };
    const nuevas = unionesPorContacto(g2, def, new Set([c.pieza.uid]));
    expect(nuevas).toHaveLength(1);
    expect(nuevas[0]!.a).toMatchObject({ pieza: 'c1', punto: PUNTO_LIBRE });
    expect(cerca(nuevas[0]!.ancla!, sup.punto)).toBe(true);
    expect(cerca(nuevas[0]!.a.normal!, [0, Math.SQRT1_2, Math.SQRT1_2])).toBe(true);
    expect(unionBienFormada(nuevas[0]!)).toBe(true);
  });

  it('sin unión falsa: un bloque apoyado sobre la caja de la cuña pero en el aire sobre la rampa no se une a ella', () => {
    const g = chasis([{ uid: 'f2', tipo: 'bloque', posicion: [0.25, 0.75, 0.5], rotacion: [0, 0, 0], enGrilla: false }]);
    const nuevas = unionesPorContacto(g, def, new Set(['f2']));
    expect(nuevas.filter((u) => u.a.pieza === 'b1' || u.b.pieza === 'b1')).toEqual([]);
  });

  it('entre bloques sin esculpir las uniones son las de siempre (puntos del catálogo)', () => {
    const r = moverGrupo(CARRO_EJEMPLO, def, ['m1'], [0, 0, 0]);
    expect(r.ok).toBe(true);
    const u = r.grafo.uniones.filter((x) => x.a.pieza === 'm1' || x.b.pieza === 'm1');
    expect(u.every((x) => x.a.punto !== PUNTO_LIBRE && x.b.punto !== PUNTO_LIBRE)).toBe(true);
    expect(u.length).toBeGreaterThan(0);
  });
});
