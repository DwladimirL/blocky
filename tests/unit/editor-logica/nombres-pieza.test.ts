// BL-T5-EDITOR: las razones por las que un nombre de pieza se rechaza (vacío, largo, carácter raro, repetido) y el nombre recortado que se guarda.
import { describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../../src/catalogo';
import { CARRO_CON_NOMBRES_EJEMPLO } from '../../../src/contratos/ejemplos';
import { comprobarNombrePieza } from '../../../src/vehiculo/nombres-pieza';

const def = cargarCatalogo().obtener;
const g = CARRO_CON_NOMBRES_EJEMPLO;
const uid = g.piezas.find((p) => p.nombre === undefined)!.uid;

describe('comprobarNombrePieza', () => {
  it('acepta un nombre bueno y lo devuelve recortado', () => {
    expect(comprobarNombrePieza(g, uid, '  codo  ', def)).toEqual({ ok: true, nombre: 'codo' });
  });
  it('rechaza vacío, largo y repetido, cada uno con su motivo', () => {
    const vacio = comprobarNombrePieza(g, uid, '   ', def);
    expect(vacio.ok).toBe(false);
    const largo = comprobarNombrePieza(g, uid, 'x'.repeat(25), def);
    expect(largo.ok === false && /24/.test(largo.motivo)).toBe(true);
    const otra = g.piezas.find((p) => p.nombre !== undefined)!;
    const dup = comprobarNombrePieza(g, uid, otra.nombre!.toUpperCase(), def);
    expect(dup.ok === false && dup.motivo.includes(`Ya hay una pieza llamada «${otra.nombre}»`)).toBe(true);
  });
  it('la pieza puede conservar su propio nombre', () => {
    const p = g.piezas.find((x) => x.nombre !== undefined)!;
    expect(comprobarNombrePieza(g, p.uid, p.nombre!, def).ok).toBe(true);
  });
});
