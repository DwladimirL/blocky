// F16 · BL-T16-ARREGLOS, restos: el espejo refleja los conectores que recuerda una unión, y lo de F16 mal armado se sigue quitando al leer un plano aunque
// `descartarDanoMalArmado` ya no lo haga por dentro.
import { describe, expect, it } from 'vitest';
import type { GrafoVehiculo, Union } from '../../../src/contratos/vehiculo';
import { descartarDanoMalArmado } from '../../../src/contratos/vehiculo';
import { leerVehiculoDePlano } from '../../../src/contratos/planos';
import { duplicarVolteado } from '../../../src/editor/simetria';
import { leerGrafo, serializarGrafo } from '../../../src/vehiculo/serializacion';
import { Banco, con, def, pz } from '../encaje-f16/ayudas';

describe('el espejo refleja los ids de `conector`', () => {
  it('una varilla en el agujero 4 de una viga que cruza el plano: su gemela queda en el agujero 0', () => {
    const b = new Banco(pz('v', 'viga', [0, 1, 0]));
    b.apuntar('varilla', [0.4, 1, 0]);
    const varilla = b.soltar();
    const u = b.grafo.uniones[0]!;
    const deLaViga = (x: Union) => (x.a.pieza === 'v' ? x.conector!.a : x.conector!.b);
    expect(deLaViga(u).id).toBe('agujero-4');
    const r = duplicarVolteado(b.grafo, def, [varilla.uid]);
    expect(r.motivo).toBeUndefined();
    const nueva = r.grafo.uniones.find((x) => x.uid !== u.uid)!;
    expect(deLaViga(nueva)).toEqual({ id: 'agujero-0', clase: 'agujero' });
    expect(nueva.conector!.a.id === 'eje' || nueva.conector!.b.id === 'eje').toBe(true);
  });
  it('un bloque sobre otro que cruza el plano: el botón que agarra es el del otro lado', () => {
    const boton = (id: string) => ({ id, clase: 'boton' as const });
    const u: Union = { uid: 'u1', tipo: 'fija', a: { pieza: 'a', punto: 'y+' }, b: { pieza: 'b', punto: 'y-' }, conector: { a: boton('boton-y+4'), b: boton('base-y-1') } };
    const g: GrafoVehiculo = { ...con(pz('a', 'bloque', [0, 0.25, 0]), pz('b', 'bloque', [0.375, 0.75, 0])), uniones: [u] };
    const r = duplicarVolteado(g, def, ['b']);
    const nueva = r.grafo.uniones.find((x) => x.uid !== 'u1');
    if (!r.ok || !nueva) throw new Error(r.motivo ?? 'sin unión');
    expect(nueva.conector).toEqual({ a: boton('boton-y+1'), b: boton('base-y-1') });
  });
});

describe('leer un plano con lo de F16 mal armado', () => {
  const malo = () => {
    const u = { uid: 'u1', tipo: 'fija', a: { pieza: 'a', punto: 'y+' }, b: { pieza: 'b', punto: 'y-' }, conector: { a: { id: 'eje', clase: 'eje' }, b: { id: 'x', clase: 'boton' } } } as unknown as Union;
    return { ...con(pz('a', 'bloque', [0, 0.25, 0], [0, 0, 0], { rasgos: { lista: 'nada' } as never }), pz('b', 'bloque', [0, 0.75, 0])), uniones: [u] } as GrafoVehiculo;
  };
  it('por `leerGrafo` y por `leerVehiculoDePlano` se quita; `descartarDanoMalArmado` solo mira el daño', () => {
    for (const r of [leerGrafo(serializarGrafo(malo()), (t) => !!def(t)), leerVehiculoDePlano({ vehiculo: serializarGrafo(malo()) }, (t) => !!def(t))]) {
      if (!r.ok) throw new Error('no abrió');
      expect(r.grafo.piezas[0]!.rasgos).toBeUndefined();
      expect(r.grafo.uniones[0]!.conector).toBeUndefined();
      expect(r.conectoresDescartados).toEqual(['u1']);
    }
    const lectura = { ok: true, grafo: malo() } as Parameters<typeof descartarDanoMalArmado>[0];
    expect(descartarDanoMalArmado(lectura)).toBe(lectura);
  });
});
