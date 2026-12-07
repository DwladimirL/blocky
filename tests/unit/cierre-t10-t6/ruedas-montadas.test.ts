// Cierre de la tanda 6 de F10: «Mis ruedas» (dos ruedas guardadas como pieza) montadas por el punto de una rueda: la otra cae sobre el punto amarillo
// del otro costado y, con `unirRuedasEnSusPuntos`, también queda con su bisagra (antes quedaba suelta).
import { describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../../src/catalogo';
import { CARRO_CHASIS_ESCULPIDO_F10, CARRO_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { calcularMontaje, guardarComoPieza, indicePunto } from '../../../src/ensambles';
import { unirRuedasEnSusPuntos } from '../../../src/editor/taller';

const def = cargarCatalogo().obtener;
const sinTraseras = (): GrafoVehiculo => {
  const g = structuredClone(CARRO_CHASIS_ESCULPIDO_F10);
  const atras = g.piezas.filter((p) => p.tipo === 'rueda' && p.posicion[2] < 0).map((p) => p.uid);
  g.piezas = g.piezas.filter((p) => !atras.includes(p.uid));
  g.uniones = g.uniones.filter((u) => !atras.includes(u.a.pieza) && !atras.includes(u.b.pieza));
  g.controles = g.controles.filter((c) => !atras.includes(c.pieza));
  return g;
};
const bisagra = (g: GrafoVehiculo, uid: string) => g.uniones.find((u) => (u.a.pieza === uid || u.b.pieza === uid) && u.tipo === 'bisagra');

describe('montar «Mis ruedas»: las dos ruedas con su bisagra', () => {
  const r = guardarComoPieza(CARRO_EJEMPLO, def, ['r1', 'r2'], 'Mis ruedas');
  if (!r.ok) throw new Error(r.motivo);
  const destino = sinTraseras();
  const c = calcularMontaje(destino, def, r.ensamble, { pieza: 'b5', punto: indicePunto(def('bloque')!, 'x+'), montaje: 0 }, 0);

  it('el montaje encaja y solo une la rueda del punto de montaje', () => {
    expect(c.ok, c.motivo).toBe(true);
    const sueltas = c.piezas.filter((u) => !bisagra(c.fantasma!, u));
    expect(sueltas).toHaveLength(1);
  });

  it('con unirRuedasEnSusPuntos la otra rueda se une al punto amarillo del otro costado', () => {
    const g = unirRuedasEnSusPuntos(c.fantasma!, def, c.piezas);
    for (const u of c.piezas) expect(bisagra(g, u), u).toBeTruthy();
    const otra = c.piezas.find((u) => !bisagra(c.fantasma!, u))!;
    const b = bisagra(g, otra)!;
    expect([b.a, b.b]).toContainEqual({ pieza: 'b6', punto: 'x-' });
    expect(g.uniones.length).toBe(c.fantasma!.uniones.length + 1);
    expect(new Set(g.uniones.map((u) => u.uid)).size).toBe(g.uniones.length);
  });

  it('una rueda lejos de todo punto amarillo sigue suelta, y lo que ya estaba unido no cambia', () => {
    const g = structuredClone(c.fantasma!);
    const otra = c.piezas.find((u) => !bisagra(g, u))!;
    g.piezas.find((p) => p.uid === otra)!.posicion[1] += 0.3;
    const h = unirRuedasEnSusPuntos(g, def, c.piezas);
    expect(bisagra(h, otra)).toBeUndefined();
    expect(h.uniones).toEqual(g.uniones);
  });
});
