import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Bucle } from '../../src/bucle';
import { cargarCatalogo } from '../../src/catalogo';
import { grafoVacio } from '../../src/contratos/vehiculo';
import { candidataEnPunto, candidataEnSuelo, grafoCon, puntosLibres } from '../../src/editor/candidata';

const def = cargarCatalogo().obtener;

describe('editor: candidata con grilla y puntos de unión', () => {
  it('arma un chasis con uniones automáticas y pone una rueda con bisagra', () => {
    let g = grafoVacio();
    g = grafoCon(g, candidataEnSuelo(g, def, 'bloque', new Vector3(-0.2, 0, 0.6))!);
    expect(g.piezas[0]!.posicion).toEqual([-0.25, 0.25, 0.75]);
    const en = (uid: string, p: string) => puntosLibres(g, def).find((x) => x.pieza === uid && x.id === p)!;
    for (const [u, p] of [['b1', 'x+'], ['b1', 'z-'], ['b2', 'z-']] as const) g = grafoCon(g, candidataEnPunto(g, def, 'bloque', en(u, p))!);
    expect(g.uniones).toHaveLength(4); // b3–b4 se une sola
    expect(g.piezas.every((p) => p.rotacion.every((r) => r === 0))).toBe(true);
    const r = candidataEnPunto(g, def, 'rueda', en('b2', 'x+'))!;
    expect(r.valida).toBe(true);
    expect(r.uniones[0]!.tipo).toBe('bisagra');
    expect(r.controles.map((c) => c.accion)).toEqual(['acelerar', 'girar', 'frenar']);
    const choca = candidataEnPunto(grafoCon(g, r), def, 'bloque', en('b4', 'x+'));
    expect(choca!.valida).toBe(false); // la rueda ocupa parte de ese lugar
    expect(choca!.motivo).toBe("choca con otra pieza");
  });

  it('una pieza que choca con otra es inválida (fantasma rojo)', () => {
    let g = grafoVacio();
    g = grafoCon(g, candidataEnSuelo(g, def, 'bloque', new Vector3(0, 0, 0))!);
    const pt = puntosLibres(g, def).find((x) => x.id === 'x+')!;
    g = grafoCon(g, candidataEnPunto(g, def, 'motor-electrico', puntosLibres(g, def).find((x) => x.id === 'y+')!)!);
    const c = candidataEnPunto(g, def, 'bloque', pt)!;
    expect(c.valida).toBe(true);
    const encima = candidataEnPunto(g, def, 'bateria', puntosLibres(g, def).find((x) => x.pieza === 'b1' && x.id === 'z+')!)!;
    expect(encima.valida).toBe(true);
    // F18 (D-165): lejos, en el suelo, ya se acepta; encima de otra pieza, no.
    expect(candidataEnSuelo(g, def, 'bloque', new Vector3(3, 0, 3))).toMatchObject({ valida: true, uniones: [] });
    expect(candidataEnSuelo(g, def, 'bloque', new Vector3(0, 0, 0))).toMatchObject({ valida: false, motivo: 'choca con otra pieza' });
  });
});

describe('bucle: paso fijo con acumulador', () => {
  it('da pasos fijos, interpola el resto y no se ahoga si el cuadro tarda', () => {
    const pasos: number[] = [];
    let alfa = -1;
    const b = new Bucle({ alCuadro: () => {}, alPaso: (dt) => pasos.push(dt), alDibujar: (a) => (alfa = a) }, 1 / 60);
    expect(b.cuadro(1 / 120)).toBe(0);
    expect(alfa).toBeCloseTo(0.5, 5);
    expect(b.cuadro(1 / 120)).toBe(1);
    expect(b.cuadro(1)).toBe(4);
    expect(b.pasosDescartados).toBeGreaterThan(0);
    expect(pasos.every((d) => d === 1 / 60)).toBe(true);
  });
});
