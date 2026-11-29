// Cierre F2 (D-27): teclas propias de cabeceo y guiñada en el perfil de manejo; el respaldo de siempre sigue.
import { describe, expect, it } from 'vitest';
import { EstadoEntrada } from '../../../src/entrada/entrada';
import { generarOrdenes, mandoDeVuelo } from '../../../src/manejo/ordenes';
import { cohete, def } from '../cohete/ayudas';

const manejo = () => {
  const e = new EstadoEntrada();
  e.cambiarPerfil({ modo: 'manejo', vehiculo: 'cohete' });
  return e;
};

describe('teclas de vuelo', () => {
  it('I y K dan cabeceo +1 y −1; E y Q dan guiñada +1 y −1', () => {
    for (const [tecla, eje, valor] of [['KeyI', 'cabeceo', 1], ['KeyK', 'cabeceo', -1], ['KeyE', 'guinada', 1], ['KeyQ', 'guinada', -1]] as const) {
      const e = manejo();
      expect(e.procesarTecla(tecla, true), tecla).toBe(true);
      expect(e.leer(1).ejes[eje], tecla).toBe(valor);
      e.procesarTecla(tecla, false);
      expect(e.leer(2).ejes[eje], tecla).toBe(0);
    }
  });

  it('el respaldo sigue igual: A/D no tocan los ejes propios y S o Espacio siguen siendo cabeceo en el mando del cohete', () => {
    const e = manejo();
    e.procesarTecla('KeyD', true);
    const a = e.leer(1);
    expect(a.ejes.girar).toBe(1);
    expect(a.ejes.guinada).toBe(0);
    expect(mandoDeVuelo(a, cohete(), def)).toEqual({ cabeceo: 0, guinada: 1 });
    e.procesarTecla('KeyD', false);
    e.procesarTecla('KeyS', true);
    expect(mandoDeVuelo(e.leer(2), cohete(), def).cabeceo).toBe(-1);
  });

  it('la tecla propia y el respaldo no se suman por encima de 1, y las órdenes salen con la intensidad pedida', () => {
    const e = manejo();
    e.procesarTecla('KeyE', true);
    e.procesarTecla('KeyD', true);
    const a = e.leer(1);
    expect(mandoDeVuelo(a, cohete(), def).guinada).toBe(1);
    const o = generarOrdenes(a, cohete(), def, 0).ordenes.find((x) => x.tipo === 'guinada')!;
    expect(o.intensidad).toBe(1);
  });

  it('en el taller no hacen nada (ahí Q, E, I y K no están mapeadas)', () => {
    const e = new EstadoEntrada();
    for (const t of ['KeyI', 'KeyK', 'KeyE', 'KeyQ']) expect(e.procesarTecla(t, true), t).toBe(false);
  });

  it('perder el foco devuelve los ejes de vuelo a 0', () => {
    const e = manejo();
    e.procesarTecla('KeyI', true);
    e.procesarTecla('KeyQ', true);
    e.soltarTodo();
    const a = e.leer(1);
    expect(a.ejes.cabeceo).toBe(0);
    expect(a.ejes.guinada).toBe(0);
  });
});
