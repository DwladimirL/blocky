// BL-T5-EDITOR: los comandos de `ModeloVehiculo` sobre la lógica y los nombres de pieza (un cambio, un paso de deshacer; D-11: la copia no se toca).
import { describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../../src/catalogo';
import { LOGICA_DOS_MODOS_EJEMPLO, VEHICULO_CON_ALETA_EJEMPLO } from '../../../src/contratos/ejemplos';
import { ModeloVehiculo } from '../../../src/vehiculo/modelo';

const def = cargarCatalogo().obtener;
const nuevo = () => new ModeloVehiculo(structuredClone(VEHICULO_CON_ALETA_EJEMPLO));
const conLogica = () => {
  const m = nuevo();
  m.fijarLogica(structuredClone(LOGICA_DOS_MODOS_EJEMPLO));
  return m;
};

describe('lógica en el modelo', () => {
  it('fijarLogica es un solo paso de deshacer y rehacer', () => {
    const m = nuevo();
    expect(m.logica).toBeNull();
    expect(m.fijarLogica(structuredClone(LOGICA_DOS_MODOS_EJEMPLO))).toBe(true);
    expect(m.logica?.bloques).toHaveLength(7);
    m.deshacer();
    expect(m.logica).toBeNull();
    expect('logica' in m.grafo).toBe(false);
    m.rehacer();
    expect(m.logica?.modos).toEqual(['normal', 'sport']);
  });

  it('rechaza una lógica mal armada o igual a la que ya hay, sin paso de deshacer', () => {
    const m = conLogica();
    expect(m.fijarLogica(structuredClone(LOGICA_DOS_MODOS_EJEMPLO))).toBe(false);
    expect(m.fijarLogica({ modos: [], bloques: [{ id: 'a', tipo: 'tecla', parametros: { grupo: 99, modo: 'x' }, entradas: [] }] } as never)).toBe(false);
    m.deshacer();
    expect(m.logica).toBeNull();
  });

  it('una lógica vacía quita el campo', () => {
    const m = conLogica();
    expect(m.fijarLogica(null)).toBe(true);
    expect('logica' in m.grafo).toBe(false);
  });

  it('anadirBloque, cambiarBloque y quitarBloque; quitar deja la ranura sin conectar', () => {
    const m = conLogica();
    expect(m.anadirBloque({ id: 'nuevo', tipo: 'tecla', parametros: { grupo: 5, modo: 'pulsada' }, entradas: [] })).toBe(true);
    expect(m.anadirBloque({ id: 'nuevo', tipo: 'tecla', parametros: { grupo: 6, modo: 'pulsada' }, entradas: [] })).toBe(false);
    expect(m.cambiarBloque('nuevo', { parametros: { grupo: 6 }, nota: 'mi nota' })).toBe(true);
    const b = m.logica!.bloques.find((x) => x.id === 'nuevo')!;
    expect(b.parametros).toEqual({ grupo: 6, modo: 'pulsada' });
    expect(b.nota).toBe('mi nota');
    expect(m.cambiarBloque('nuevo', { nota: null })).toBe(true);
    expect(m.logica!.bloques.find((x) => x.id === 'nuevo')!.nota).toBeUndefined();
    expect(m.cambiarBloque('no-existe', { nota: 'x' })).toBe(false);
    expect(m.quitarBloque('tecla2')).toBe(true);
    expect(m.logica!.bloques.find((x) => x.id === 'o1')!.entradas).toEqual(['', 'es-sport']);
  });

  it('reordenarSalida cambia la prioridad (la de más abajo gana)', () => {
    const m = conLogica();
    const salidas = () => m.logica!.bloques.filter((b) => b.tipo === 'mover-actuador').map((b) => b.id);
    expect(salidas()).toEqual(['abre', 'frena']);
    expect(m.reordenarSalida('frena', 0)).toBe(true);
    expect(salidas()).toEqual(['frena', 'abre']);
    expect(m.reordenarSalida('frena', 0)).toBe(false);
    m.deshacer();
    expect(salidas()).toEqual(['abre', 'frena']);
  });

  it('modos: crear, rechazar repetidos ignorando mayúsculas, vacíos y largos; renombrar sigue a las reglas', () => {
    const m = conLogica();
    expect(m.definirModos(['normal', 'sport', 'Eco'])).toBe(true);
    expect(m.definirModos(['normal', 'NORMAL'])).toBe(false);
    expect(m.definirModos(['normal', ''])).toBe(false);
    expect(m.definirModos(['x'.repeat(25)])).toBe(false);
    expect(m.definirModos(Array.from({ length: 9 }, (_, i) => `m${i}`))).toBe(false);
    expect(m.renombrarModo('sport', 'veloz')).toBe(true);
    expect(m.logica!.modos).toEqual(['normal', 'veloz', 'Eco']);
    expect(m.logica!.bloques.find((b) => b.id === 'es-sport')!.parametros).toEqual({ modo: 'veloz' });
    expect(m.renombrarModo('veloz', 'eco')).toBe(false);
    m.deshacer();
    expect(m.logica!.modos).toEqual(['normal', 'sport', 'Eco']);
  });

  it('nombrarPieza: único, sin vacío, y null vuelve al nombre por defecto', () => {
    const m = nuevo();
    const [a, b] = m.vista.piezas;
    expect(m.nombrarPieza(a!.uid, '  timón  ', def)).toBe(true);
    expect(m.vista.piezas.find((p) => p.uid === a!.uid)!.nombre).toBe('timón');
    expect(m.nombrarPieza(b!.uid, 'TIMÓN', def)).toBe(false);
    expect(m.nombrarPieza(b!.uid, '   ', def)).toBe(false);
    expect(m.nombrarPieza(a!.uid, null)).toBe(true);
    expect(m.vista.piezas.find((p) => p.uid === a!.uid)!.nombre).toBeUndefined();
    m.deshacer();
    expect(m.vista.piezas.find((p) => p.uid === a!.uid)!.nombre).toBe('timón');
  });

  it('con def, un nombre igual al nombre por defecto de otra pieza se rechaza', () => {
    const m = nuevo();
    const [a, b] = m.vista.piezas;
    expect(m.nombrarPieza(a!.uid, 'Rueda 1', def)).toBe(false);
    expect(b).toBeDefined();
  });
});
