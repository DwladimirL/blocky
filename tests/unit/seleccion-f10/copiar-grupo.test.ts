// F10 · BL-T10-SELECCION: copiar y pegar varias piezas (`copiarGrupo`, `pegarGrupo` de `src/editor/copiar.ts`): uids nuevos, uniones de adentro,
// apoyado en la superficie (encaje de la tanda 5), choque con su motivo, la bisagra de una rueda rehecha sobre la pieza de debajo y un solo paso de deshacer.
import { describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../../src/catalogo';
import { CARRO_EJEMPLO } from '../../../src/contratos/ejemplos';
import { problemasGemelas, unionBienFormada } from '../../../src/contratos/vehiculo';
import { grafoSin } from '../../../src/editor/candidata';
import { copiarGrupo, pegarGrupo, textoCopiaGrupo } from '../../../src/editor/copiar';
import { ModeloVehiculo } from '../../../src/vehiculo/modelo';

const def = cargarCatalogo().obtener;
const carro = () => structuredClone(CARRO_EJEMPLO);

describe('copiar varias piezas', () => {
  it('lleva las piezas, sus uniones de adentro, las bisagras hacia afuera y sus controles; su caja', () => {
    const r = copiarGrupo(carro(), def, ['b1', 'r1']);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.copia.piezas.map((p) => p.uid)).toEqual(['b1', 'r1']);
    expect(r.copia.uniones.map((u) => u.uid)).toEqual(['u8']);
    expect(r.copia.externas).toEqual([]);
    expect(r.copia.controles.every((c) => c.pieza === 'r1')).toBe(true);
    expect(r.copia.nombre).toBe('Pieza');
    expect(textoCopiaGrupo(r.copia)).toBe('2 piezas copiadas');
    const ruedas = copiarGrupo(carro(), def, ['r1', 'r2']);
    expect(ruedas.ok && ruedas.copia.externas.map((u) => u.uid)).toEqual(['u8', 'u9']);
    expect(ruedas.ok && textoCopiaGrupo(ruedas.copia)).toBe('2 × Rueda copiadas');
  });

  it('dice por qué no: nada elegido, piezas que ya no están o fuera del catálogo', () => {
    expect(copiarGrupo(carro(), def, [])).toEqual({ ok: false, motivo: 'elige las piezas que quieres copiar' });
    expect(copiarGrupo(carro(), def, ['zz'])).toEqual({ ok: false, motivo: 'esas piezas ya no están' });
    const g = carro();
    g.piezas[0]!.tipo = 'no-existe';
    expect(copiarGrupo(g, def, ['b1', 'b2']).ok).toBe(false);
  });
});

describe('pegar varias piezas apoyadas en la superficie', () => {
  it('sobre la cara de arriba del motor: uids nuevos, encima de la cara, sin choques y el grafo sigue bien formado', () => {
    const g = carro();
    const c = copiarGrupo(g, def, ['r1', 'r2']);
    if (!c.ok) throw new Error(c.motivo);
    const r = pegarGrupo(g, def, c.copia, { pieza: 'm1', punto: [0, 0.8, 0], normal: [0, 1, 0] });
    expect(r.ok).toBe(true);
    expect(r.piezas).toHaveLength(2);
    expect(r.piezas.some((u) => g.piezas.some((p) => p.uid === u))).toBe(false);
    const nuevas = r.grafo.piezas.filter((p) => r.piezas.includes(p.uid));
    // La caja del conjunto (media altura 0,35 m, el radio de la rueda) apoyada en Y = 0,8: su centro en 1,15 m.
    expect(nuevas.every((p) => Math.abs(p.posicion[1] - 1.15) < 0.01)).toBe(true);
    expect(nuevas.map((p) => p.posicion[0]).sort()).toEqual([-0.625, 0.625]);
    expect(r.grafo.uniones.every(unionBienFormada)).toBe(true);
    expect(problemasGemelas(r.grafo)).toEqual([]);
    expect(new Set(r.grafo.piezas.map((p) => p.uid)).size).toBe(r.grafo.piezas.length);
    // Al aire sobre el motor: no se apoya en ninguna cara que una a una rueda: lo dice.
    expect(r.avisos[0]).toMatch(/suelta/);
  });

  it('si chocaría, no pega y dice con qué (la vista previa lo muestra en rojo)', () => {
    const g = carro();
    const c = copiarGrupo(g, def, ['r1', 'r2']);
    if (!c.ok) throw new Error(c.motivo);
    const r = pegarGrupo(g, def, c.copia, { pieza: 'b5', punto: [0.25, 0.5, -0.5], normal: [0, 1, 0] });
    expect(r.ok).toBe(false);
    expect(r.motivo).toMatch(/^No cabe aquí: chocaría con /);
    expect(r.grafo.piezas.length).toBe(g.piezas.length + 2);
  });

  it('en una cara de costado la caja se corre por la normal lo justo para no entrar', () => {
    const g = carro();
    const c = copiarGrupo(g, def, ['m1', 'e1']);
    if (!c.ok) throw new Error(c.motivo);
    // El frente del chasis (Z = 0,75), mirando adelante.
    const r = pegarGrupo(g, def, c.copia, { pieza: 'b1', punto: [0, 0.25, 0.75], normal: [0, 0, 1] });
    const z = r.grafo.piezas.filter((p) => r.piezas.includes(p.uid)).map((p) => p.posicion[2]);
    expect(Math.min(...z)).toBeGreaterThan(0.75);
  });

  it('dos ruedas pegadas donde estaban las suyas rehacen su bisagra sobre el chasis (en punto libre)', () => {
    let g = carro();
    const c = copiarGrupo(g, def, ['r1', 'r3']);
    if (!c.ok) throw new Error(c.motivo);
    g = grafoSin(grafoSin(g, 'r1'), 'r3');
    // La cara de la izquierda del chasis (X = 0,5): el conjunto queda donde estaban las ruedas.
    const r = pegarGrupo(g, def, c.copia, { pieza: 'b1', punto: [0.5, c.copia.centro[1], c.copia.centro[2]], normal: [1, 0, 0] });
    expect(r.ok).toBe(true);
    const bisagras = r.grafo.uniones.filter((u) => u.tipo === 'bisagra' && (r.piezas.includes(u.a.pieza) || r.piezas.includes(u.b.pieza)));
    expect(bisagras).toHaveLength(2);
    expect(new Set(bisagras.flatMap((u) => [u.a.pieza, u.b.pieza]).filter((u) => !r.piezas.includes(u)))).toEqual(new Set(['b1', 'b5']));
    expect(new Set(r.grafo.uniones.map((u) => u.uid)).size).toBe(r.grafo.uniones.length);
    expect(r.avisos).toEqual([]);
  });

  it('con el taller vacío va al suelo; las soldaduras de la copia se renombran; un solo paso de deshacer', () => {
    const g = carro();
    for (const p of g.piezas) if (p.uid === 'b1' || p.uid === 'b2') p.soldadura = 's1';
    const c = copiarGrupo(g, def, ['b1']);
    if (!c.ok) throw new Error(c.motivo);
    // Elegir una pieza soldada copia su grupo soldado entero.
    expect(c.copia.piezas.map((p) => p.uid)).toEqual(['b1', 'b2']);
    const modelo = new ModeloVehiculo(g);
    const r = pegarGrupo(modelo.grafo, def, c.copia, { pieza: null, punto: [3, 0, 0], normal: [0, 1, 0] });
    expect(r.ok).toBe(true);
    const nuevas = r.grafo.piezas.filter((p) => r.piezas.includes(p.uid));
    expect(new Set(nuevas.map((p) => p.soldadura)).size).toBe(1);
    expect(nuevas[0]!.soldadura).not.toBe('s1');
    expect(nuevas.every((p) => Math.abs(p.posicion[1] - 0.25) < 0.01)).toBe(true);
    modelo.aplicarCambio(r.grafo);
    expect(modelo.grafo.piezas.length).toBe(14);
    modelo.deshacer();
    expect(modelo.grafo.piezas.length).toBe(12);
  });
});
