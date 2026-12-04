// BL-T5-EDITOR: la tecla M y el botón táctil pasan al modo siguiente una sola vez por pulsación; las teclas que cita una regla también son botones en pantalla.
import { describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../../src/catalogo';
import { VEHICULO_CON_LOGICA_EJEMPLO } from '../../../src/contratos/ejemplos';
import { EstadoEntrada } from '../../../src/entrada/entrada';
import { gruposUsados } from '../../../src/vehiculo/mecanismos';

const manejo = () => {
  const e = new EstadoEntrada();
  e.cambiarPerfil({ modo: 'manejo', vehiculo: 'tierra' });
  return e;
};

describe('modo siguiente', () => {
  it('M baja una sola vez y se suelta', () => {
    const e = manejo();
    expect(e.procesarTecla('KeyM', true)).toBe(true);
    expect(e.leer(1).pulsados.modoSiguiente).toBe(true);
    expect(e.leer(2).pulsados.modoSiguiente).toBe(false);
    e.procesarTecla('KeyM', false);
    expect(e.leer(3).botones.modoSiguiente).toBe(false);
  });
  it('en el taller M no hace nada', () => {
    const e = new EstadoEntrada();
    e.cambiarPerfil({ modo: 'taller', vehiculo: 'tierra' });
    e.procesarTecla('KeyM', true);
    expect(e.leer(1).pulsados.modoSiguiente).toBe(false);
  });
  it('el botón táctil cuenta un flanco y si el dedo sale vuelve a 0', () => {
    const e = manejo();
    e.botonTactil('modoSiguiente', true);
    expect(e.leer(1).pulsados.modoSiguiente).toBe(true);
    e.soltarTodo();
    expect(e.leer(2).botones.modoSiguiente).toBe(false);
  });
});

describe('botones de grupo con lógica', () => {
  it('la tecla 2 que cita una regla sale como grupo aunque ninguna pieza la tenga', () => {
    const def = cargarCatalogo().obtener;
    expect(gruposUsados(VEHICULO_CON_LOGICA_EJEMPLO, def)).toContain(2);
    const sin = { ...VEHICULO_CON_LOGICA_EJEMPLO, logica: undefined };
    expect(gruposUsados(sin, def)).not.toContain(2);
  });
});
