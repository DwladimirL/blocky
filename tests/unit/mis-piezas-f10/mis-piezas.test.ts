// BL-T10-MISPIEZAS (F10, D-94, criterio 18): «Guardar como pieza» guarda lo elegido como un ensamble con `clase: 'pieza'` en la misma biblioteca,
// que persiste en IndexedDB y sale en «Mis piezas» para ponerla como cualquier otra (encaje a la superficie, D-90).
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../../src/catalogo';
import { ensambleBienFormado, ensambleDeIdCatalogo, idCatalogoMiPieza, misPiezas, resumenEnsamble } from '../../../src/contratos/ensambles';
import { PUNTO_LIBRE, type GrafoVehiculo, type PiezaColocada, type Union } from '../../../src/contratos/vehiculo';
import { AlmacenEnsambles, calcularMontajeEnSuperficie, guardarComoPieza, guardarEnsamble, montarEnsamble, nombrePropuestoPieza, nombreSinRepetir, NOMBRE_PIEZA_PROPUESTO } from '../../../src/ensambles';
import { ModeloVehiculo } from '../../../src/vehiculo/modelo';
import { nombreYaUsado, puedeGuardarPieza, resumenHojaPieza, textoPiezas } from '../../../src/ui/guardar-pieza';
import { conNuevasPrimero, datosFicha, etiquetaFicha } from '../../../src/ui/biblioteca-ensambles';
import { fichaDe } from '../../../src/ensambles/almacen';

const def = cargarCatalogo().obtener;
const existe = (t: string) => def(t) !== undefined;
const pieza = (uid: string, tipo: string, posicion: [number, number, number], extra: Partial<PiezaColocada> = {}): PiezaColocada => ({ uid, tipo, posicion, rotacion: [0, 0, 0], enGrilla: true, ...extra });
const fija = (uid: string, a: string, pa: string, b: string, pb: string): Union => ({ uid, tipo: 'fija', a: { pieza: a, punto: pa }, b: { pieza: b, punto: pb } });

/** Un alerón: dos bloques unidos y una aleta encima, sobre un bloque que no se guarda. */
const CARRO: GrafoVehiculo = {
  nombre: 'Carro',
  piezas: [pieza('b1', 'bloque', [0, 0.25, 0]), pieza('b2', 'bloque', [0, 0.75, 0]), pieza('b3', 'bloque', [0, 0.75, -0.5], { nombre: 'Soporte' })],
  uniones: [fija('u1', 'b1', 'y+', 'b2', 'y-'), fija('u2', 'b2', 'z-', 'b3', 'z+')],
  cables: [],
  controles: [],
};
/** Lo que recibe la pieza: un bloque solo. */
const DESTINO: GrafoVehiculo = { nombre: 'Destino', piezas: [pieza('d1', 'bloque', [0, 0.25, 0])], uniones: [], cables: [], controles: [] };

function alerón(nombre = 'Mi alerón') {
  const r = guardarComoPieza(CARRO, def, ['b2', 'b3'], nombre);
  if (!r.ok) throw new Error(r.motivo);
  return r.ensamble;
}

describe('guardarComoPieza', () => {
  it('guarda lo elegido como un ensamble bien armado con clase «pieza», sin cambiar el grafo', () => {
    const antes = structuredClone(CARRO);
    const e = alerón();
    expect(ensambleBienFormado(e)).toBe(true);
    expect(e.clase).toBe('pieza');
    expect(e.nombre).toBe('Mi alerón');
    expect(e.contenido.grafo.piezas.map((p) => p.tipo)).toEqual(['bloque', 'bloque']);
    expect(e.contenido.grafo.uniones).toHaveLength(1);
    expect(e.masaKg).toBeGreaterThan(0);
    expect(CARRO).toEqual(antes);
  });

  it('basta una pieza (a diferencia de «Guardar como ensamble», que pide 2)', () => {
    const r = guardarComoPieza(CARRO, def, ['b3'], 'Soporte');
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.ensamble.contenido.grafo.piezas).toHaveLength(1);
  });

  it('sin nombre o sin nada elegido, no guarda y dice por qué', () => {
    expect(guardarComoPieza(CARRO, def, ['b2'], '  ')).toEqual({ ok: false, motivo: 'ponle un nombre a la pieza' });
    expect(guardarComoPieza(CARRO, def, [], 'X')).toEqual({ ok: false, motivo: 'elige primero lo que quieres guardar' });
    expect(guardarComoPieza(CARRO, def, ['nada'], 'X')).toEqual({ ok: false, motivo: 'elige primero lo que quieres guardar' });
  });

  it('el nombre propuesto: el de la pieza si es una, «Mi pieza» si son varias, sin repetir uno usado', () => {
    expect(nombrePropuestoPieza(CARRO, def, ['b3'])).toBe('Soporte');
    expect(nombrePropuestoPieza(CARRO, def, ['b1'])).toBe(def('bloque')!.nombre);
    expect(nombrePropuestoPieza(CARRO, def, ['b1', 'b2'])).toBe(NOMBRE_PIEZA_PROPUESTO);
    expect(nombrePropuestoPieza(CARRO, def, ['b1', 'b2'], ['mi pieza', 'Mi pieza 2'])).toBe('Mi pieza 3');
    expect(nombreSinRepetir('  Cabina ', ['CABINA'])).toBe('Cabina 2');
  });
});

describe('biblioteca: guardar, listar, persistir y borrar una pieza mía', () => {
  it('se guarda en la misma biblioteca de ensambles y sale en «Mis piezas» con «Mía», la más reciente primero', async () => {
    const fabrica = new IDBFactory();
    const almacen = new AlmacenEnsambles(existe, fabrica);
    const ensamble = guardarEnsamble(CARRO, def, ['b1', 'b2'], 'Torre');
    if (!ensamble.ok) throw new Error(ensamble.motivo);
    await almacen.guardar({ ...ensamble.ensamble, actualizado: '2026-12-01T10:00:00.000Z' });
    const mia = { ...alerón(), actualizado: '2026-12-06T10:00:00.000Z' };
    await almacen.guardar(mia);
    const lista = await almacen.misPiezas();
    expect(lista.map((m) => [m.nombre, m.etiqueta])).toEqual([
      ['Mi alerón', 'Mía'],
      ['Torre', 'Ensamble'],
    ]);
    expect(lista[0]!.idCatalogo).toBe(idCatalogoMiPieza(mia.id));
    expect(ensambleDeIdCatalogo(lista[0]!.idCatalogo)).toBe(mia.id);
    expect(lista[0]!.cuentaPiezas).toBe(2);
    expect(lista[0]!.masaKg).toBe(mia.masaKg);
    expect(await almacen.nombres()).toEqual(expect.arrayContaining(['Mi alerón', 'Torre']));
  });

  it('persiste al «recargar» (otra biblioteca sobre la misma base) con su clase, y borrarla la quita', async () => {
    const fabrica = new IDBFactory();
    const mia = alerón();
    await new AlmacenEnsambles(existe, fabrica).guardar(mia);
    const otra = new AlmacenEnsambles(existe, fabrica);
    const leida = await otra.cargar(mia.id);
    expect(leida?.ensamble.clase).toBe('pieza');
    expect(leida?.ensamble.contenido).toEqual(mia.contenido);
    expect((await otra.misPiezas()).map((m) => m.etiqueta)).toEqual(['Mía']);
    await otra.borrar(mia.id);
    expect(await new AlmacenEnsambles(existe, fabrica).misPiezas()).toEqual([]);
  });

  it('reemplazar por nombre conserva el id y la fecha de creación', async () => {
    const almacen = new AlmacenEnsambles(existe, new IDBFactory());
    const a = alerón();
    await almacen.guardar(a);
    const previo = await almacen.porNombre('mi alerón ');
    expect(previo?.id).toBe(a.id);
    const b = alerón();
    await almacen.guardar({ ...b, id: previo!.id, creado: previo!.creado });
    const todos = await almacen.todos();
    expect(todos).toHaveLength(1);
    expect(todos[0]!.creado).toBe(a.creado);
  });
});

describe('colocar una pieza mía', () => {
  it('por un punto amarillo, como un ensamble: una copia con uids nuevos, en un paso de deshacer', () => {
    const mia = alerón();
    const idx = def('bloque')!.puntosUnion.findIndex((p) => p.id === 'y+');
    const r = montarEnsamble(DESTINO, def, mia, { pieza: 'd1', punto: idx, montaje: 0 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.grafo.piezas).toHaveLength(3);
    const modelo = new ModeloVehiculo(DESTINO);
    modelo.aplicarCambio(r.grafo);
    expect(modelo.grafo.piezas).toHaveLength(3);
    modelo.deshacer();
    expect(modelo.grafo.piezas).toHaveLength(1);
  });

  it('sobre la superficie tocada (encaje, D-90): se apoya en el punto y se une fijo en un punto libre con su ancla', () => {
    const mia = alerón();
    const sup = { pieza: 'd1', punto: [0.15, 0.5, 0.15] as [number, number, number], normal: [0, 1, 0] as [number, number, number], aproximada: false };
    const r = calcularMontajeEnSuperficie(DESTINO, def, mia, sup);
    expect(r.ok, r.motivo).toBe(true);
    const g = r.fantasma!;
    const libre = g.uniones.find((u) => u.a.punto === PUNTO_LIBRE);
    expect(libre).toBeDefined();
    expect(libre!.ancla).toEqual([0.15, 0.5, 0.15]);
    expect(libre!.a.normal).toEqual([0, 1, 0]);
    expect(r.piezas).toHaveLength(2);
    // Todo lo puesto queda por encima de la cara tocada.
    for (const uid of r.piezas) expect(g.piezas.find((p) => p.uid === uid)!.posicion[1]).toBeGreaterThan(0.5);
    expect(DESTINO.piezas).toHaveLength(1);
  });

  it('cerca del punto fijo de una cara de fábrica usa ese punto (imán), y sobre una rueda no se apoya', () => {
    const mia = alerón();
    const centro = calcularMontajeEnSuperficie(DESTINO, def, mia, { pieza: 'd1', punto: [0.01, 0.5, 0], normal: [0, 1, 0], aproximada: false });
    expect(centro.ok).toBe(true);
    expect(centro.fantasma!.uniones.some((u) => u.a.pieza === 'd1' && u.a.punto === 'y+')).toBe(true);
    const conRueda: GrafoVehiculo = { ...DESTINO, piezas: [pieza('r1', 'rueda', [0, 0.4, 0])] };
    const r = calcularMontajeEnSuperficie(conRueda, def, mia, { pieza: 'r1', punto: [0, 0.8, 0], normal: [0, 1, 0], aproximada: false });
    expect(r.ok).toBe(false);
    expect(r.motivo).toContain('rueda');
  });

  it('si choca con otra pieza, no encaja y dice con cuál', () => {
    const mia = alerón();
    const lleno: GrafoVehiculo = { ...DESTINO, piezas: [...DESTINO.piezas, pieza('d2', 'bloque', [0.15, 0.75, 0.15], { nombre: 'Tapón' })] };
    const r = calcularMontajeEnSuperficie(lleno, def, mia, { pieza: 'd1', punto: [0.15, 0.5, 0.15], normal: [0, 1, 0], aproximada: false });
    expect(r.ok).toBe(false);
    expect(r.motivo).toMatch(/chocaría con/);
  });
});

describe('textos de la hoja y de «Mis piezas»', () => {
  it('la hoja dice cuántas piezas y su masa con unidad, y guarda solo con un nombre libre', () => {
    expect(textoPiezas(1)).toBe('1 pieza');
    expect(resumenHojaPieza(3, 59)).toBe('3 piezas · 59 kg. Se guarda tal cual: forma, material y cómo están unidas por dentro');
    expect(resumenHojaPieza(1, 2.5)).toContain('2,5 kg');
    expect(puedeGuardarPieza({ nombre: 'A', nombreUsado: false, guardando: false })).toBe(true);
    expect(puedeGuardarPieza({ nombre: ' ', nombreUsado: false, guardando: false })).toBe(false);
    expect(puedeGuardarPieza({ nombre: 'A', nombreUsado: true, guardando: false })).toBe(false);
    expect(nombreYaUsado(' mi ALERÓN', ['Mi alerón'])).toBe(true);
    expect(nombreYaUsado('', ['Mi alerón'])).toBe(false);
  });

  it('cada entrada lleva cuenta, masa con unidad y la etiqueta «Mía» o «Ensamble»; lo nuevo va primero', () => {
    const mia = fichaDe(alerón(), existe);
    const viejo = { ...mia, id: 'viejo', clase: undefined };
    expect(datosFicha(mia)).toMatch(/^2 piezas · [\d,]+ kg$/);
    expect(etiquetaFicha(mia)).toBe('Mía');
    expect(etiquetaFicha(viejo)).toBe('Ensamble');
    expect(conNuevasPrimero([viejo, mia], [mia.id]).map((f) => f.id)).toEqual([mia.id, 'viejo']);
    expect(misPiezas([resumenEnsamble(alerón())])[0]!.clase).toBe('pieza');
  });
});
