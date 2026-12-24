// BL-VR-31 (N1 de la puerta de F17): el volante que se puso antes que el motor no queda suelto: la guía ofrece unirlo al cigüeñal en vez de otro.
import { describe, expect, it } from 'vitest';
import { papelDeTipo } from '../../../src/contratos/motor-chico';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { unirVolante, volanteSuelto } from '../../../src/editor/motor-chico/acciones';
import { ModeloVehiculo } from '../../../src/vehiculo/modelo';
import { conVolante, def, motorAMano, UIDS as U } from '../motor-chico/ayudas';
import { verGuia } from './ayudas';

/** El motor listo con un volante de 120 mm a un lado, sin unir. */
const suelto = (): GrafoVehiculo => {
  const g = conVolante(motorAMano(), 120);
  return { ...g, piezas: g.piezas.map((p) => (p.uid === U.volante ? { ...p, posicion: [p.posicion[0] + 0.5, p.posicion[1], p.posicion[2]], nombre: 'Rueda pesada' } : p)), uniones: g.uniones.filter((u) => u.uid !== 'uv') };
};
const botones = (g: GrafoVehiculo) => verGuia({ grafo: g }).vista.secundarias.map((s) => s.id);

describe('el volante puesto antes que el motor', () => {
  it('se une al cigüeñal en un paso, con sus medidas y su nombre, y se deshace', () => {
    const g = suelto();
    expect(botones(g)).toEqual(['unir-volante']);
    const r = unirVolante(g, def, U.bloque);
    if (!r.ok) throw new Error(r.motivo);
    expect(r.grafo.piezas.map((p) => p.uid)).toEqual(g.piezas.map((p) => p.uid));
    expect(r.grafo.piezas.find((p) => p.uid === U.volante)).toMatchObject({ medidas: { diametro: 120 }, nombre: 'Rueda pesada' });
    const suyas = r.grafo.uniones.filter((u) => [u.a.pieza, u.b.pieza].includes(U.volante));
    expect(suyas).toHaveLength(1);
    expect([suyas[0]!.a.pieza, suyas[0]!.b.pieza]).toContain(U.ciguenal);
    expect(verGuia({ grafo: r.grafo }).vista).toMatchObject({ codigo: 'listo', secundarias: [] });
    const m = new ModeloVehiculo(structuredClone(g));
    const antes = structuredClone(m.grafo);
    expect(m.aplicarConNombre(r.grafo, r.nombre)).toBe(true);
    m.deshacer();
    expect(m.grafo).toEqual(antes);
  });

  it('también si quedó pegado al bloque', () => {
    const g = suelto();
    const pegado: GrafoVehiculo = { ...g, uniones: [...g.uniones, { uid: 'ux', tipo: 'fija', a: { pieza: U.bloque, punto: 'base' }, b: { pieza: U.volante, punto: 'cubo' } }] };
    const r = unirVolante(pegado, def, U.bloque);
    expect(r.ok && r.grafo.uniones.some((u) => u.uid === 'ux')).toBe(false);
    expect(r.ok).toBe(true);
  });

  it('no toca el que ya gira, el que sujeta otra pieza ni el de otro conjunto', () => {
    expect(volanteSuelto(conVolante(motorAMano()), U.bloque)).toBeNull();
    const g = suelto();
    expect(volanteSuelto({ ...g, uniones: [...g.uniones, { uid: 'ux', tipo: 'fija', a: { pieza: U.chasis, punto: 'arriba' }, b: { pieza: U.volante, punto: 'cubo' } }] }, U.bloque)).toBeNull();
    expect(volanteSuelto({ ...g, piezas: g.piezas.map((p) => (papelDeTipo(p.tipo) === 'volante' ? { ...p, conjunto: 'otro' } : p)) }, U.bloque)).toBeNull();
    expect(botones(motorAMano())).toEqual(['volante']);
  });
});
