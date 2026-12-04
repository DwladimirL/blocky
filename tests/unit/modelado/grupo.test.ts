// BL-MOD parte 5: varias piezas como una. Mover, girar y duplicar un grupo; las uniones con el resto se rehacen por contacto.
import { describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../../src/catalogo';
import { esculpidoInicial } from '../../../src/catalogo/parametricas/esculpido';
import type { Vec3 } from '../../../src/contratos/comunes';
import type { GrafoVehiculo, PiezaColocada } from '../../../src/contratos/vehiculo';
import { grafoVacio } from '../../../src/contratos/vehiculo';
import { leerGrafo, serializarGrafo } from '../../../src/vehiculo/serializacion';
import { conectadas, duplicarGrupo, escalarGrupo, girarGrupo, grupoDe, moverGrupo } from '../../../src/editor/grupo';

const def = cargarCatalogo().obtener;
const bloque = (uid: string, posicion: Vec3, extra: Partial<PiezaColocada> = {}): PiezaColocada => ({ uid, tipo: 'bloque', posicion, rotacion: [0, 0, 0], enGrilla: true, ...extra });
/** Una torre: a en el suelo, b encima, c encima de b; d al lado de a, suelto. */
const torre = (): GrafoVehiculo => ({
  ...grafoVacio('torre'),
  piezas: [bloque('a', [0, 0.25, 0]), bloque('b', [0, 0.75, 0]), bloque('c', [0, 1.25, 0]), bloque('d', [2, 0.25, 0])],
  uniones: [
    { uid: 'u1', tipo: 'fija', a: { pieza: 'a', punto: 'y+' }, b: { pieza: 'b', punto: 'y-' } },
    { uid: 'u2', tipo: 'fija', a: { pieza: 'b', punto: 'y+' }, b: { pieza: 'c', punto: 'y-' } },
  ],
});
const pos = (g: GrafoVehiculo, uid: string) => g.piezas.find((p) => p.uid === uid)!.posicion;

describe('modelado · varias piezas como una', () => {
  it('«lo unido» elige toda la cadena, no la pieza suelta', () => {
    expect(conectadas(torre(), ['c']).sort()).toEqual(['a', 'b', 'c']);
  });
  it('el grupo suma las piezas soldadas con las elegidas', () => {
    const g = torre();
    g.piezas[1]!.soldadura = 's1';
    g.piezas[2]!.soldadura = 's1';
    expect(grupoDe(g, ['b']).sort()).toEqual(['b', 'c']);
  });
  it('mover b y c un poco: siguen unidas entre sí y b se vuelve a unir a a por contacto', () => {
    const r = moverGrupo(torre(), def, ['b', 'c'], [0.1, 0, 0]);
    expect(r.ok, r.motivo).toBe(true);
    expect(pos(r.grafo, 'b')).toEqual([0.1, 0.75, 0]);
    expect(pos(r.grafo, 'c')).toEqual([0.1, 1.25, 0]);
    expect(pos(r.grafo, 'a')).toEqual([0, 0.25, 0]);
    expect(r.grafo.uniones.some((u) => u.uid === 'u2')).toBe(true);
    expect(r.grafo.uniones.filter((u) => [u.a.pieza, u.b.pieza].sort().join() === 'a,b')).toHaveLength(1);
    expect(leerGrafo(serializarGrafo(r.grafo), (t) => !!def(t)).ok).toBe(true);
  });
  it('mover el grupo fuera de todo apoyo: queda suelto y se avisa', () => {
    const r = moverGrupo(torre(), def, ['b', 'c'], [0, 0, 1]);
    expect(r.ok).toBe(true);
    expect(r.grafo.uniones.some((u) => u.a.pieza === 'a' || u.b.pieza === 'a')).toBe(false);
    expect(r.avisos.join()).toMatch(/suelto/);
  });
  it('no deja meter el grupo dentro de otra pieza', () => {
    const r = moverGrupo(torre(), def, ['b', 'c'], [0, -0.5, 0]);
    expect(r.ok).toBe(false);
    expect(r.motivo).toMatch(/choca/);
  });
  it('girar b y c 90° sobre Z alrededor de su centro: las dos giran juntas y no se separan', () => {
    const r = girarGrupo(torre(), def, ['b', 'c'], 'z', 90);
    expect(r.ok, r.motivo).toBe(true);
    const b = pos(r.grafo, 'b');
    const c = pos(r.grafo, 'c');
    expect(b[1]).toBeCloseTo(1, 4);
    expect(c[1]).toBeCloseTo(1, 4);
    expect(Math.abs(b[0] - c[0])).toBeCloseTo(0.5, 4);
    expect(r.grafo.piezas.find((p) => p.uid === 'b')!.rotacion[2]).toBeCloseTo(90, 3);
  });
  it('duplicar b y c: copias al lado con uids nuevos, su unión de adentro y apoyo propio si tocan', () => {
    const r = duplicarGrupo(torre(), def, ['b', 'c']);
    expect(r.ok, r.motivo).toBe(true);
    expect(r.piezas).toHaveLength(2);
    expect(r.grafo.piezas).toHaveLength(6);
    for (const u of r.piezas) expect(['a', 'b', 'c', 'd']).not.toContain(u);
    const [nb, nc] = r.piezas;
    expect(pos(r.grafo, nb!)).toEqual([0.5, 0.75, 0]);
    expect(r.grafo.uniones.some((u) => [u.a.pieza, u.b.pieza].sort().join() === [nb, nc].sort().join())).toBe(true);
    expect(leerGrafo(serializarGrafo(r.grafo), (t) => !!def(t)).ok).toBe(true);
  });
  it('sin piezas elegidas no hace nada', () => {
    expect(moverGrupo(torre(), def, [], [1, 0, 0]).ok).toBe(false);
  });

  it('girar libre: 5° en Y queda en 5°, no se redondea a 15°', () => {
    const r = girarGrupo(torre(), def, ['b', 'c'], 'y', 5);
    expect(r.ok, r.motivo).toBe(true);
    expect(r.grafo.piezas.find((p) => p.uid === 'b')!.rotacion[1]).toBeCloseTo(5, 3);
  });
  it('escalar b y c ×½ alrededor de su centro: medio tamaño, siguen una sobre otra', () => {
    const r = escalarGrupo(torre(), def, ['b', 'c'], 0.5);
    expect(r.ok, r.motivo).toBe(true);
    const b = r.grafo.piezas.find((p) => p.uid === 'b')!;
    const c = r.grafo.piezas.find((p) => p.uid === 'c')!;
    expect(b.parametros!.escala).toEqual([0.5, 0.5, 0.5]);
    expect(b.posicion[1]).toBeCloseTo(0.875, 6);
    expect(c.posicion[1]).toBeCloseTo(1.125, 6);
    expect(r.grafo.uniones.some((u) => u.uid === 'u2')).toBe(true);
  });
  it('escalar una pieza esculpida escala sus puntos', () => {
    const g = torre();
    g.piezas[3]!.esculpido = { ...esculpidoInicial(def('bloque')!), huecos: [{ id: 'h1', tipo: 'cilindro', posicion: [0, 0, 0], radio: 0.1, largo: 0.5, eje: 'y' }] };
    const r = escalarGrupo(g, def, ['d'], 2);
    expect(r.ok, r.motivo).toBe(true);
    const d = r.grafo.piezas.find((p) => p.uid === 'd')!;
    expect(d.esculpido!.puntos[0]!.posicion).toEqual([-0.5, -0.5, -0.5]);
    expect(d.esculpido!.huecos[0]).toMatchObject({ radio: 0.2, largo: 1 });
  });
  it('no escala por debajo de la escala mínima del bloque', () => {
    const g = torre();
    g.piezas[3]!.parametros = { escala: [0.1, 0.1, 0.1], ahusado: 0, densidadKgM3: 200 };
    const r = escalarGrupo(g, def, ['d'], 0.5);
    expect(r.ok).toBe(false);
    expect(r.motivo).toMatch(/mínima/);
  });
});
