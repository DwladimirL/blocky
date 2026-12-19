// BL-MJ-22: el modelo del vehículo sobre el historial común: cada operación deja un paso con nombre, ida y vuelta, irA y `aplicarConNombre`.
import { describe, expect, it } from 'vitest';
import { CARRO_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { NOMBRE_INICIO } from '../../../src/historial/historial';
import { nombreCambioGrafo } from '../../../src/historial/nombres';
import { historialDe } from '../../../src/historial/registro';
import { clonarGrafo, ModeloVehiculo } from '../../../src/vehiculo/modelo';

const nombres = (m: ModeloVehiculo) => m.historial.pasos().map((p) => p.nombre);
const ultimo = (m: ModeloVehiculo) => m.historial.pasos().at(-1)!.nombre;

/** Cada operación, su nombre, y que deshacer vuelve exactamente al grafo de antes y rehacer al de después. */
function idaYVuelta(m: ModeloVehiculo, op: () => void, nombre: string | RegExp): void {
  const antes = JSON.stringify(m.vista);
  op();
  const despues = JSON.stringify(m.vista);
  expect(despues).not.toBe(antes);
  if (typeof nombre === 'string') expect(ultimo(m)).toBe(nombre);
  else expect(ultimo(m)).toMatch(nombre);
  m.deshacer();
  expect(JSON.stringify(m.vista)).toBe(antes);
  m.rehacer();
  expect(JSON.stringify(m.vista)).toBe(despues);
}

describe('ModeloVehiculo con el historial común', () => {
  it('cada tipo de paso tiene nombre y hace ida y vuelta', () => {
    const m = new ModeloVehiculo(CARRO_EJEMPLO);
    idaYVuelta(m, () => m.colocar({ uid: 'n1', tipo: 'bloque', posicion: [0, 1, 0], rotacion: [0, 0, 0], enGrilla: true }), 'Colocar pieza');
    idaYVuelta(m, () => m.rotar('n1', [0, 90, 0]), 'Girar pieza');
    idaYVuelta(m, () => m.unir({ uid: 'u-n1', tipo: 'fija', a: { pieza: 'n1', punto: 0 }, b: { pieza: CARRO_EJEMPLO.piezas[0]!.uid, punto: 0 } } as never), 'Unir');
    idaYVuelta(m, () => m.cablear(CARRO_EJEMPLO.piezas[0]!.uid, 'n1'), 'Cablear');
    idaYVuelta(m, () => m.renombrar('Otro'), 'Renombrar vehículo');
    idaYVuelta(m, () => m.fijarMaterial('n1', 'acero' as never), /material/);
    idaYVuelta(m, () => m.fijarAnclaBanco('n1'), 'Anclar al banco');
    idaYVuelta(m, () => m.nombrarPieza('n1', 'Techo'), 'Nombrar pieza');
    idaYVuelta(m, () => m.definirModos(['Normal', 'Turbo']), 'Cambiar modos');
    idaYVuelta(m, () => m.renombrarModo('Turbo', 'Rápido'), 'Renombrar modo');
    idaYVuelta(m, () => m.quitar('n1'), 'Borrar pieza');
    idaYVuelta(m, () => m.reemplazar(CARRO_EJEMPLO), 'Abrir plano');
    for (const n of nombres(m)) expect(n.trim().length).toBeGreaterThan(0);
  });

  it('aplicarCambio recibe un nombre por lo que cambió', () => {
    const m = new ModeloVehiculo(CARRO_EJEMPLO);
    const g = clonarGrafo(m.vista as GrafoVehiculo);
    g.piezas[0]!.posicion = [g.piezas[0]!.posicion[0] + 0.5, g.piezas[0]!.posicion[1], g.piezas[0]!.posicion[2]];
    g.piezas[1]!.posicion = [g.piezas[1]!.posicion[0] + 0.5, g.piezas[1]!.posicion[1], g.piezas[1]!.posicion[2]];
    m.aplicarCambio(g);
    expect(ultimo(m)).toBe('Mover 2 piezas');
  });

  it('aplicarConNombre deja el nombre pedido (para «Reparar» y el daño) y agrupa con grupo', () => {
    const m = new ModeloVehiculo(CARRO_EJEMPLO);
    const g = clonarGrafo(m.vista as GrafoVehiculo);
    g.nombre = 'x';
    expect(m.aplicarConNombre(g, 'Extruir 100 mm')).toBe(true);
    expect(ultimo(m)).toBe('Extruir 100 mm');
    const g2 = clonarGrafo(m.vista as GrafoVehiculo);
    g2.nombre = 'y';
    m.aplicarConNombre(g2, 'Pincel', { grupo: 'pincel' });
    const g3 = clonarGrafo(m.vista as GrafoVehiculo);
    g3.nombre = 'z';
    m.aplicarConNombre(g3, 'Pincel', { grupo: 'pincel' });
    expect(nombres(m)).toEqual([NOMBRE_INICIO, 'Extruir 100 mm', 'Pincel']);
    m.deshacer();
    expect(m.vista.nombre).toBe('x');
  });

  it('el filtro (espejo) que rechaza no deja paso', () => {
    const m = new ModeloVehiculo(CARRO_EJEMPLO);
    m.ponerFiltro(() => ({ ok: false, motivo: 'chocaría' }));
    expect(m.aplicarConNombre(clonarGrafo(m.vista as GrafoVehiculo), 'Mover')).toBe(false);
    expect(m.puedeDeshacer()).toBe(false);
  });

  it('irA vuelve a un paso y avisa; deshacer + aplicar (convexos al soltar) sigue siendo un paso', () => {
    const m = new ModeloVehiculo(CARRO_EJEMPLO);
    let avisos = 0;
    m.alCambiar(() => avisos++);
    m.renombrar('a');
    m.renombrar('b');
    m.renombrar('c');
    expect(m.irA(1)).toBe(true);
    expect(m.vista.nombre).toBe('a');
    expect(m.puedeRehacer()).toBe(true);
    expect(m.irA(1)).toBe(false);
    expect(avisos).toBe(4);
    m.irA(3);
    m.deshacer();
    m.renombrar('c2');
    expect(nombres(m)).toEqual([NOMBRE_INICIO, 'Renombrar vehículo', 'Renombrar vehículo', 'Renombrar vehículo']);
  });

  it('un plano cargado queda como hoy: un paso «Abrir plano» que se puede deshacer', () => {
    const m = new ModeloVehiculo();
    m.reemplazar(CARRO_EJEMPLO);
    expect(nombres(m)).toEqual([NOMBRE_INICIO, 'Abrir plano']);
    m.deshacer();
    expect(m.vista.piezas).toHaveLength(0);
  });

  it('se registra como el historial del vehículo; irA desde el registro mueve el modelo', () => {
    const m = new ModeloVehiculo(CARRO_EJEMPLO);
    m.renombrar('a');
    const f = historialDe('vehiculo')!;
    expect(f.documento).toBe('vehiculo');
    expect(f.irA(0)).toBe(true);
    expect(m.vista.nombre).toBe(CARRO_EJEMPLO.nombre);
  });

  it('tope de 200 pasos', () => {
    const m = new ModeloVehiculo();
    for (let i = 0; i < 230; i++) m.renombrar(`n${i}`);
    expect(m.historial.largo).toBe(201);
    let k = 0;
    while (m.puedeDeshacer()) (m.deshacer(), k++);
    expect(k).toBe(200);
    expect(m.vista.nombre).toBe('n29');
  });
});

describe('nombreCambioGrafo', () => {
  const base = clonarGrafo(CARRO_EJEMPLO);
  const con = (f: (g: GrafoVehiculo) => void) => {
    const g = clonarGrafo(base);
    f(g);
    return nombreCambioGrafo(base, g);
  };
  it('lee qué cambió', () => {
    expect(con((g) => g.piezas.push({ ...g.piezas[0]!, uid: 'z1' }, { ...g.piezas[0]!, uid: 'z2' }))).toBe('Añadir 2 piezas');
    expect(con((g) => g.piezas.splice(0, 1))).toBe('Borrar pieza');
    expect(con((g) => (g.piezas[0]!.rotacion = [0, 15, 0]))).toBe('Girar pieza');
    expect(con((g) => (g.piezas[0]!.soldadura = 's1'))).toBe('Soldar pieza');
    expect(con((g) => (g.piezas[0]!.parametros = { escala: [2, 1, 1] } as never))).toBe('Moldear pieza');
    expect(con((g) => g.uniones.pop())).toBe('Separar');
    expect(con(() => undefined)).toBe('Cambiar vehículo');
  });
});
