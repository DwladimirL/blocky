// F10 · BL-T10-SELECCION (D-93, `Seleccion.md` v3 S6, S12–S16): elegir todo, por caja (lo que toca, no solo lo que encierra), sumar, copiar y pegar
// cualquier selección desde el editor (`src/editor/seleccion.ts`), la barra con Copiar y Pegar a la vista, y las teclas de la entrada.
import { describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../../src/catalogo';
import { CARRO_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { CajaSeleccion } from '../../../src/contratos/seleccion';
import type { GrupoCopiado, PiezaCopiada } from '../../../src/editor/copiar';
import { EditorSeleccion, ordenarSeleccionAmplia } from '../../../src/editor/seleccion';
import { EstadoEntrada } from '../../../src/entrada/entrada';
import { barraCorta } from '../../../src/ui/barra-contextual';
import { ModeloVehiculo } from '../../../src/vehiculo/modelo';

const def = cargarCatalogo().obtener;
const MEDIO: Record<string, [number, number, number]> = { bloque: [0.25, 0.25, 0.25], rueda: [0.125, 0.35, 0.35], 'motor-electrico': [0.2, 0.15, 0.25], bateria: [0.2, 0.125, 0.15] };

/** El carro de ejemplo con su editor y el contexto de F10 que da el taller (todas las acciones de la tanda 6 listas). */
function carro(oyentes: { pegar?: (c: PiezaCopiada) => void; pegarGrupo?: (c: GrupoCopiado) => void } = {}) {
  const modelo = new ModeloVehiculo(structuredClone(CARRO_EJEMPLO));
  const sel = new EditorSeleccion(modelo, def, { ...oyentes, contextoF10: () => ({ listas: ['espejo', 'duplicarVolteado', 'modoTecnico', 'elegirTodo', 'elegirCaja', 'guardarComoPieza'] }) });
  return { modelo, sel };
}
/** Una caja en el mundo, con la media medida de cada pieza (su caja alineada). */
const caja = (desde: [number, number, number], hasta: [number, number, number]): CajaSeleccion => ({ marco: 'mundo', desde, hasta, medio: (p) => MEDIO[p.tipo] ?? [0, 0, 0] });

describe('elegir todo y por caja', () => {
  it('Elegir todo da «varias» con todas las piezas; la placa dice «Todo el vehículo»; otra vez sale apagado con su motivo', () => {
    const { sel } = carro();
    expect(sel.aplicarAccion('elegirTodo')).toEqual({ ok: true, aviso: 'Todo el vehículo · 12 piezas.' });
    expect(sel.seleccion.tipo).toBe('varias');
    expect(sel.piezas).toHaveLength(12);
    expect(sel.esTodo).toBe(true);
    expect(sel.nombre()).toBe('Todo el vehículo · 12 piezas');
    expect(sel.acciones().find((a) => a.id === 'elegirTodo')).toMatchObject({ disponible: false, motivo: 'Ya está todo elegido.' });
  });

  it('la caja elige lo que toca, aunque no lo encierre; una caja en vacío suelta', () => {
    const { sel } = carro();
    // Una caja que llega solo hasta el borde de afuera de la rueda r1 (X 0,75): la toca, no la encierra.
    expect(sel.elegirPorCaja(caja([0.74, 0.1, 0.4], [1.5, 0.3, 0.6])).ok).toBe(true);
    expect(sel.seleccion).toEqual({ tipo: 'pieza', pieza: 'r1' });
    sel.elegirPorCaja(caja([3, 3, 3], [4, 4, 4]));
    expect(sel.seleccion).toEqual({ tipo: 'nada' });
  });

  it('sumar (Mayús o «Elegir más» encendido) agrega lo de la caja a lo elegido', () => {
    const { sel } = carro();
    sel.elegirPorCaja(caja([0.74, 0.1, 0.4], [1.5, 0.3, 0.6]));
    expect(sel.elegirPorCaja(caja([-1.5, 0.1, 0.4], [-0.74, 0.3, 0.6]), true)).toEqual({ ok: true, aviso: 'Caja · +1 · 2 elegidas.' });
    expect(sel.seleccion).toEqual({ tipo: 'varias', piezas: ['r1', 'r2'] });
    sel.elegir({ tipo: 'pieza', pieza: 'r3' });
    sel.aplicarAccion('elegirMas');
    sel.elegirPorCaja(caja([-1.5, 0.1, -0.6], [-0.74, 0.3, -0.4]));
    expect(sel.seleccion).toEqual({ tipo: 'varias', piezas: ['r3', 'r4'] });
  });
});

describe('Copiar y Pegar a la vista, para cualquier selección', () => {
  it('Copiar y Duplicar en la barra; Pegar aparece al copiar; con varias Copiar ya no sale apagado', () => {
    const { sel } = carro();
    sel.elegir({ tipo: 'varias', piezas: ['r1', 'r2'] });
    const barra = () => sel.acciones().filter((a) => a.lugar === 'barra').map((a) => a.id);
    expect(barra()).toEqual(['espejo', 'unir', 'guardar', 'copiar', 'duplicar', 'duplicarVolteado', 'quitar', 'elegirMas', 'mas']);
    expect(sel.acciones().find((a) => a.id === 'copiar')).toMatchObject({ disponible: true });
    expect(sel.aplicarAccion('copiar')).toEqual({ ok: true, aviso: '2 × Rueda copiadas. Pegar (Ctrl + V) las pone donde toques.' });
    expect(sel.hayCopia).toBe(true);
    expect(barra()).toEqual(['espejo', 'unir', 'guardar', 'copiar', 'pegar', 'duplicar', 'duplicarVolteado', 'quitar', 'elegirMas', 'mas']);
  });

  it('Pegar varias pide el fantasma del grupo; una sola pieza sigue por la candidata de siempre; copiar una vacía la de varias', () => {
    const grupos: GrupoCopiado[] = [];
    const piezas: PiezaCopiada[] = [];
    const { sel } = carro({ pegarGrupo: (c) => grupos.push(c), pegar: (c) => piezas.push(c) });
    sel.elegir({ tipo: 'varias', piezas: ['b1', 'r1'] });
    sel.aplicarAccion('copiar');
    sel.elegir({ tipo: 'nada' });
    expect(sel.pegarCopia()).toEqual({ ok: true, aviso: 'Pegar · 2 piezas: toca dónde van.' });
    expect(grupos).toHaveLength(1);
    sel.elegir({ tipo: 'pieza', pieza: 'm1' });
    sel.aplicarAccion('copiar');
    expect(sel.portapapelesGrupo).toBeNull();
    expect(sel.aplicarAccion('pegar').ok).toBe(true);
    expect(piezas.map((p) => p.tipo)).toEqual(['motor-electrico']);
  });

  it('«Elegir más» encendido pone Por caja, Todo y Lo unido en la barra, junto a él (S6)', () => {
    const { sel } = carro();
    sel.elegir({ tipo: 'pieza', pieza: 'b1' });
    sel.aplicarAccion('elegirMas');
    const ids = sel.acciones().filter((a) => a.lugar === 'barra').map((a) => a.id);
    const i = ids.indexOf('elegirMas');
    expect(ids.slice(i, i + 4)).toEqual(['elegirMas', 'elegirCaja', 'elegirTodo', 'elegirLoUnido']);
  });

  it('sin el contexto de F10 la barra queda como en F9', () => {
    const lista = [
      { id: 'duplicar', etiqueta: 'Duplicar', herramienta: null, disponible: true, lugar: 'barra' },
      { id: 'copiar', etiqueta: 'Copiar', herramienta: null, disponible: false, motivo: 'x', lugar: 'mas' },
    ] as const;
    expect(ordenarSeleccionAmplia(lista.map((a) => ({ ...a }))).map((a) => `${a.id}:${a.lugar}:${a.disponible}`)).toEqual(['copiar:barra:true', 'duplicar:barra:true']);
  });

  it('barra corta (teléfono o M con hoja): Copiar, Pegar, Volteado y Elegir más (apagado) pasan a «Más»', () => {
    const { sel } = carro();
    sel.elegir({ tipo: 'varias', piezas: ['r1', 'r2'] });
    sel.aplicarAccion('copiar');
    const corta = barraCorta(sel.acciones(), true).filter((a) => a.lugar === 'barra').map((a) => a.id);
    expect(corta).toEqual(['espejo', 'unir', 'guardar', 'duplicar', 'quitar', 'mas']);
    expect(barraCorta(sel.acciones(), false)).toEqual(sel.acciones());
  });
});

describe('teclas de la selección amplia (entrada)', () => {
  const pulsados = (codigo: string, mod = { ctrl: false, shift: false }) => {
    const e = new EstadoEntrada();
    e.alPulsarBoton = null;
    const usada = e.procesarTecla(codigo, true, mod);
    return { usada, b: Object.entries(e.leer(1).pulsados).filter(([, v]) => v).map(([k]) => k) };
  };
  it('Ctrl + A elige todo, B arma la caja, la tecla Menú y Mayús + F10 abren el menú del vacío', () => {
    expect(pulsados('KeyA', { ctrl: true, shift: false }).b).toEqual(['elegirTodo']);
    expect(pulsados('KeyB').b).toEqual(['elegirCaja']);
    expect(pulsados('ContextMenu').b).toEqual(['menuVacio']);
    expect(pulsados('F10', { ctrl: false, shift: true })).toEqual({ usada: true, b: ['menuVacio'] });
    expect(pulsados('F10').usada).toBe(false);
  });
});
