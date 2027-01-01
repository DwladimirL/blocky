// BL-T20-VER (D-189): los modos de cada pieza, aislar, volver y olvidar lo que se quitó.
import { describe, expect, it } from 'vitest';
import { modoComun, modoDePieza, ocultasDe } from '../../../src/contratos/vista-piezas';
import { EstadoVer, restoTransparente } from '../../../src/render/ver/estado';

const PIEZAS = ['a', 'b', 'c', 'd'].map((uid) => ({ uid }));
function ver(): EstadoVer {
  const v = new EstadoVer();
  v.alDia(PIEZAS.map((p) => p.uid));
  return v;
}
const modos = (v: EstadoVer) => PIEZAS.map((p) => modoDePieza(v.vista, p.uid)[0]).join('');

describe('EstadoVer', () => {
  it('pone un modo a unas piezas, avisa una vez y vuelve a ser la de siempre', () => {
    const v = ver();
    let avisos = 0;
    v.alCambiar(() => avisos++);
    v.fijarModo(['a', 'b'], 'transparente');
    expect(modos(v)).toBe('ttnn');
    expect(modoComun(v.vista, ['a', 'c'])).toBeNull();
    expect(avisos).toBe(1);
    v.fijarModo(['a', 'b'], 'normal');
    expect(v.deSiempre).toBe(true);
  });

  it('«Solo esto» esconde lo demás y al soltarlo vuelven los modos de antes', () => {
    const v = ver();
    v.fijarModo(['a'], 'transparente');
    v.fijarModo(['c'], 'oculta');
    v.soloEsto(['c', 'a']);
    expect(modos(v)).toBe('tono');
    expect(v.soltarAislado()).toBe(true);
    expect(modos(v)).toBe('tnnn');
    expect(v.soltarAislado()).toBe(false);
  });

  it('mostrar una de las escondidas la suma a lo aislado; «Mostrar todo» quita todo menos el corte', () => {
    const v = ver();
    v.soloEsto(['a']);
    v.fijarModo(['b'], 'normal');
    expect(ocultasDe(v.vista, PIEZAS)).toEqual(['c', 'd']);
    v.fijarCorte({ eje: 'x', sitioM: 0, lado: 1, tapa: true, elegidoEntero: false });
    v.mostrarTodo();
    expect(modos(v)).toBe('nnnn');
    expect(v.vista.corte).not.toBeNull();
  });

  it('«Resto transparente» deja lo elegido macizo y no trae lo oculto', () => {
    const v = ver();
    v.fijarModo(['d'], 'oculta');
    v.fijarModo(['b'], 'lineas');
    restoTransparente(v, ['b'], PIEZAS);
    expect(modos(v)).toBe('tnto');
  });

  it('la pieza que se quitó se olvida: si vuelve con Deshacer, vuelve maciza', () => {
    const v = ver();
    v.fijarModo(['a', 'b'], 'oculta');
    v.alDia(['b', 'c', 'd']);
    v.alDia(['a', 'b', 'c', 'd']);
    expect(modos(v)).toBe('nonn');
  });

  it('una pieza nueva se ve aunque haya algo aislado, y sin lo aislado vuelve todo', () => {
    const v = ver();
    v.soloEsto(['a']);
    v.alDia(['a', 'b', 'c', 'd', 'e']);
    expect(modoDePieza(v.vista, 'e')).toBe('normal');
    v.alDia(['b', 'c', 'd']);
    expect(v.vista.modos.size).toBe(0);
  });

  it('con otro vehículo no queda nada de lo anterior', () => {
    const v = ver();
    v.fijarTodo('lineas');
    v.fijarModo(['a'], 'oculta');
    v.fijarCorte({ eje: 'y', sitioM: 1, lado: 1, tapa: true, elegidoEntero: false });
    v.alDia(['x', 'y']);
    expect(v.deSiempre).toBe(true);
    // Los números de pieza se repiten: eso no lo ve `alDia`, lo dice quien abre.
    v.fijarModo(['x'], 'oculta');
    v.reiniciar();
    expect(v.deSiempre).toBe(true);
  });

  it('el modo de una pieza manda sobre el de todas', () => {
    const v = ver();
    v.fijarTodo('transparente');
    v.fijarModo(['b'], 'normal');
    expect(modos(v)).toBe('tntt');
    v.fijarTodo('normal', false);
    expect(modos(v)).toBe('nnnn');
    expect(v.deSiempre).toBe(false);
  });
});
