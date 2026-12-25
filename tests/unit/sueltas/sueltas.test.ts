// BL-T18-SEPARAR (D-165): dejar una pieza en el suelo del taller o de la mesa, contarla como suelta y volver a unirla con el imán de siempre.
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../../src/contratos/comunes';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { grafoCon } from '../../../src/editor/candidata';
import { ManoEncaje, type PunteroMano } from '../../../src/editor/conectores/mano';
import { sueltasDe, textoAvisoSueltas, textoLineaSueltas, textoSueltasEnMesa } from '../../../src/editor/sueltas';
import { calcularHojaCarro } from '../../../src/stats/carro';
import { cargarCatalogo, CATALOGO_F13 } from '../../../src/catalogo';
import { fila } from '../taller-f9/ayuda';

const def = cargarCatalogo(CATALOGO_F13).obtener;
/** El dedo apuntando derecho hacia abajo sobre ese punto. */
const sobre = (x: number, z: number): PunteroMano => ({ rayo: { origen: [x, 6, z] as Vec3, dir: [0, -1, 0] as Vec3 }, metrosPorPx: () => 0.005 });

function poniendo(g: GrafoVehiculo, tipo: string, x: number, z: number, sueloM = 0, fino = false) {
  const mano = new ManoEncaje(() => g, def, () => sueloM, () => fino);
  mano.tomar(tipo);
  return mano.apuntar(sobre(x, z));
}

describe('dejar una pieza en el suelo', () => {
  it('un segundo bloque lejos se acepta, sin uniones; cerca, el imán lo une', () => {
    const g = fila().modelo.grafo;
    const r = poniendo(g, 'bloque', 4, 4);
    expect(r).toMatchObject({ enSuelo: true, candidata: { valida: true, uniones: [] } });
    expect(r.candidata!.pieza.posicion[1]).toBeCloseTo(0.25);
    const con = grafoCon(g, r.candidata!);
    expect(sueltasDe(con, def)).toMatchObject({ uids: [r.candidata!.pieza.uid], kg: 25 });
    const cerca = poniendo(g, 'bloque', 0.25, 0.25);
    expect(cerca.enSuelo).toBeFalsy();
    expect(cerca.candidata).toMatchObject({ valida: true });
    expect(cerca.candidata!.uniones.length).toBeGreaterThan(0);
    expect(sueltasDe(grafoCon(g, cerca.candidata!), def).uids).toEqual([]);
  });

  it('en la mesa queda en su piso, de a 25 mm', () => {
    const r = poniendo(fila().modelo.grafo, 'viga-chica', 3.03, 3.01, 1, true);
    expect(r).toMatchObject({ enSuelo: true, candidata: { valida: true, uniones: [] } });
    const [x, y, z] = r.candidata!.pieza.posicion;
    expect([x, z].map((v) => Math.abs(v / 0.025 - Math.round(v / 0.025)) < 1e-6)).toEqual([true, true]);
    expect(y).toBeGreaterThan(1);
    expect(y).toBeLessThan(1.1);
  });

  it('con una suelta, las cifras del carro son las mismas', () => {
    const g = fila().modelo.grafo;
    const [sin, con] = [g, grafoCon(g, poniendo(g, 'bloque', 4, 4).candidata!)].map((x) => calcularHojaCarro(x, def));
    const valores = (h: object) => Object.entries(h).map(([k, c]) => [k, (c as { valor?: unknown } | null)?.valor]);
    expect(valores(con!)).toEqual(valores(sin!));
  });
});

describe('lo que se dice de las sueltas', () => {
  const dos = { uids: ['a', 'b'], kg: 70, grupos: [] };
  const una = { uids: ['a'], kg: 0.8, grupos: [] };
  it('cuántas, cuánto pesan y que no cuentan', () => {
    expect(textoLineaSueltas(dos)).toBe('2 sueltas · 70 kg no cuentan aquí ni al probar');
    expect(textoLineaSueltas(una)).toBe('1 suelta · 0,8 kg no cuenta aquí ni al probar');
    expect(textoSueltasEnMesa(una)).toBe('1 suelta · 0,8 kg en la mesa. Vuelve al vehículo contigo, pero sin unir');
    expect(textoAvisoSueltas(dos)).toBe('2 piezas sueltas: 70 kg. Se quedan en el suelo al probar.');
  });

  it('una unión rota deja un grupo marcado por el daño, no por suelto', () => {
    const { modelo, b2 } = fila();
    const g = modelo.grafo;
    for (const u of g.uniones) if (u.a.pieza === b2 || u.b.pieza === b2) u.rota = true;
    expect(sueltasDe(g, def).grupos).toMatchObject([{ uids: [b2], porDano: true }]);
  });
});
