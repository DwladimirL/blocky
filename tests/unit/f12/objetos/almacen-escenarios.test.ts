// F12 (BL-T12-OBJETOS, D-105/D-110): «Mis escenarios» en IndexedDB `blocky-escenarios`, con un IndexedDB falso como las pruebas de la vía.
import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { BASE_ESCENARIOS, escenarioArmadoVacio, NOMBRE_ESCENARIO_MAX, type EscenarioArmadoGuardado } from '../../../../src/contratos/escenario-armado';
import type { ElementoMundo } from '../../../../src/contratos/mundo';
import { AlmacenEscenarios, exportarEscenario, idEscenarioNuevo, nombreArchivoEscenario } from '../../../../src/escenarios';

const suelto: ElementoMundo = { id: 'c1', tipo: 'suelto', posicion: [0, 1, 0], medidas: [0.5, 0.5, 0.5], rotacion: [0, 0, 0], friccion: 0.6, masaKg: 10 };
const empujador: ElementoMundo = {
  id: 'e1', tipo: 'cinematico', posicion: [0, 0.5, -3], medidas: [2, 1, 0.4], rotacion: [0, 0, 0], friccion: 0.5,
  recorrido: { puntos: [[0, 0.5, -3], [0, 0.5, 3]], velocidadMs: 1, vaiven: true },
};

function nuevo(opciones: { horas?: string[]; ids?: string[] } = {}) {
  const fabrica = new IDBFactory();
  let h = 0, i = 0;
  const horas = opciones.horas ?? Array.from({ length: 50 }, (_, k) => `2026-12-18T10:${String(k).padStart(2, '0')}:00.000Z`);
  const ids = opciones.ids ?? Array.from({ length: 50 }, (_, k) => `nuevo-${k}`);
  return { fabrica, a: new AlmacenEscenarios(fabrica, { ahora: () => horas[h++]!, nuevoId: () => ids[i++]! }) };
}

const esc = (id: string, base: string, nombre: string, elementos: unknown[] = [suelto]): EscenarioArmadoGuardado =>
  ({ ...escenarioArmadoVacio(id, base, nombre, '2026-12-01T00:00:00.000Z'), elementos: elementos as ElementoMundo[] });

describe('guardar y leer', () => {
  it('ida y vuelta en su propia base: guarda, lee igual y pone la hora de actualizado', async () => {
    const { fabrica, a } = nuevo();
    const r = await a.guardar(esc('x', 'suelo', 'Rampa con cajas', [suelto, empujador]));
    expect(r.ok).toBe(true);
    const leido = await a.leer('x');
    expect(leido?.elementos).toEqual([suelto, empujador]);
    expect(leido?.creado).toBe('2026-12-01T00:00:00.000Z');
    expect(leido?.actualizado).toBe('2026-12-18T10:00:00.000Z');
    const bases = await fabrica.databases();
    expect(bases.map((b) => b.name)).toEqual([BASE_ESCENARIOS]);
  });

  it('volver a guardar con el mismo id reemplaza y conserva la fecha de creación', async () => {
    const { a } = nuevo();
    await a.guardar(esc('x', 'suelo', 'Uno'));
    await a.guardar({ ...esc('x', 'suelo', 'Uno', []), creado: '2030-01-01T00:00:00.000Z' });
    const l = await a.leer('x');
    expect(l?.elementos).toEqual([]);
    expect(l?.creado).toBe('2026-12-01T00:00:00.000Z');
    expect((await a.listar()).escenarios).toHaveLength(1);
  });

  it('lo mal armado no se guarda y sale con su motivo; lo que no es escenario no se guarda', async () => {
    const { a } = nuevo();
    const malo = { ...suelto, id: 'sinmasa', masaKg: -1 };
    const suelo = { ...suelto, id: 'piso', tipo: 'suelo' };
    const r = await a.guardar(esc('x', 'suelo', 'Con fallas', [suelto, malo, suelo, suelto]));
    expect(r.ok && r.descartados.map((d) => d.motivo)).toEqual(['masa no positiva', 'el tipo suelo es del terreno, no se arma', 'id repetido']);
    expect((await a.leer('x'))?.elementos).toEqual([suelto]);
    const r2 = await a.guardar({ ...esc('y', 'suelo', ''), nombre: '  ' });
    expect(r2).toEqual({ ok: false, motivo: 'el nombre está vacío' });
    expect(await a.leer('y')).toBeUndefined();
  });

  it('leer uno que no está da undefined', async () => {
    const { a } = nuevo();
    expect(await a.leer('nada')).toBeUndefined();
  });
});

describe('listar por terreno', () => {
  it('«Mis escenarios» de un terreno: solo los suyos, del más reciente al más viejo', async () => {
    const { a } = nuevo();
    await a.guardar(esc('a', 'suelo', 'Primero'));
    await a.guardar(esc('b', 'pista', 'De la pista'));
    await a.guardar(esc('c', 'suelo', 'Segundo'));
    expect((await a.listarDeTerreno('suelo')).map((e) => e.id)).toEqual(['c', 'a']);
    expect((await a.listarDeTerreno('pista')).map((e) => e.id)).toEqual(['b']);
    expect(await a.listarDeTerreno('luna')).toEqual([]);
    expect((await a.listar()).escenarios.map((e) => e.id)).toEqual(['c', 'b', 'a']);
  });

  it('uno guardado que ya no se lee no tumba la lista: sale aparte con su motivo', async () => {
    const { fabrica, a } = nuevo();
    await a.guardar(esc('bueno', 'suelo', 'Bueno'));
    // Se escribe a mano un registro de una versión futura en la misma base.
    const db = await new Promise<IDBDatabase>((ok) => { const r = fabrica.open(BASE_ESCENARIOS, 1); r.onsuccess = () => ok(r.result); });
    await new Promise((ok) => {
      const t = db.transaction('escenarios', 'readwrite');
      t.objectStore('escenarios').put({ ...esc('futuro', 'suelo', 'Futuro'), version: 99 });
      t.oncomplete = ok;
    });
    const l = await a.listar();
    expect(l.escenarios.map((e) => e.id)).toEqual(['bueno']);
    expect(l.ilegibles).toEqual([{ id: 'futuro', motivo: expect.stringContaining('versión más nueva') }]);
    expect((await a.listarDeTerreno('suelo')).map((e) => e.id)).toEqual(['bueno']);
  });
});

describe('renombrar y borrar', () => {
  it('renombrar con un nombre usado en el mismo terreno lo deja libre con «(2)»; en otro terreno no choca', async () => {
    const { a } = nuevo();
    await a.guardar(esc('a', 'suelo', 'Carrera'));
    await a.guardar(esc('b', 'suelo', 'Otro'));
    await a.guardar(esc('c', 'pista', 'Otro'));
    const r = await a.renombrar('b', 'Carrera');
    expect(r.ok && r.escenario.nombre).toBe('Carrera (2)');
    expect((await a.leer('b'))?.nombre).toBe('Carrera (2)');
    const r2 = await a.renombrar('c', ' Carrera ');
    expect(r2.ok && r2.escenario.nombre).toBe('Carrera');
    // Su propio nombre no cuenta como usado.
    const r3 = await a.renombrar('a', 'Carrera');
    expect(r3.ok && r3.escenario.nombre).toBe('Carrera');
  });

  it('renombrar con un nombre vacío o largo no cambia nada y dice por qué', async () => {
    const { a } = nuevo();
    await a.guardar(esc('a', 'suelo', 'Carrera'));
    expect(await a.renombrar('a', '')).toEqual({ ok: false, motivo: 'el nombre está vacío' });
    expect(await a.renombrar('a', 'x'.repeat(NOMBRE_ESCENARIO_MAX + 1))).toEqual({ ok: false, motivo: `el nombre pasa de ${NOMBRE_ESCENARIO_MAX} caracteres` });
    expect(await a.renombrar('nada', 'Algo')).toEqual({ ok: false, motivo: 'el escenario no está guardado' });
    expect((await a.leer('a'))?.nombre).toBe('Carrera');
  });

  it('borrar quita solo ese', async () => {
    const { a } = nuevo();
    await a.guardar(esc('a', 'suelo', 'A'));
    await a.guardar(esc('b', 'suelo', 'B'));
    await a.borrar('a');
    expect(await a.leer('a')).toBeUndefined();
    expect((await a.listarDeTerreno('suelo')).map((e) => e.id)).toEqual(['b']);
  });
});

describe('exportar e importar .json', () => {
  it('exportar da el mismo objeto guardado en JSON y un nombre de archivo limpio', async () => {
    const { a } = nuevo();
    await a.guardar(esc('a', 'suelo', 'Rampa ñandú #1', [suelto, empujador]));
    const x = await a.exportar('a');
    expect(x?.archivo).toBe('rampa-nandu-1.blocky-escenario.json');
    expect(JSON.parse(x!.texto)).toEqual(await a.leer('a'));
    expect(x!.texto).toBe(exportarEscenario((await a.leer('a'))!));
    expect(await a.exportar('nada')).toBeUndefined();
    expect(nombreArchivoEscenario({ nombre: '¡¡!!' })).toBe('escenario.blocky-escenario.json');
  });

  it('importar en el mismo terreno: id nuevo, nombre libre, nada pisado', async () => {
    const { a } = nuevo();
    await a.guardar(esc('a', 'suelo', 'Rampa', [suelto, empujador]));
    const texto = (await a.exportar('a'))!.texto;
    const r = await a.importar(texto, 'suelo');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.escenario.id).toBe('nuevo-0');
    expect(r.escenario.nombre).toBe('Rampa (2)');
    expect(r.escenario.elementos).toEqual([suelto, empujador]);
    expect(r.descartados).toEqual([]);
    expect((await a.listarDeTerreno('suelo')).map((e) => e.nombre).sort()).toEqual(['Rampa', 'Rampa (2)']);
  });

  it('importar descarta lo mal armado con motivo y carga el resto', async () => {
    const { a } = nuevo();
    const texto = JSON.stringify(esc('ajeno', 'suelo', 'De otro juego', [suelto, { ...empujador, recorrido: { puntos: [[0, 0, 0]], velocidadMs: 1, vaiven: true } }]));
    const r = await a.importar(texto, 'suelo');
    expect(r.ok && r.descartados).toEqual([{ indice: 1, id: 'e1', motivo: 'recorrido de menos de dos puntos' }]);
    expect(r.ok && (await a.leer(r.escenario.id))?.elementos).toEqual([suelto]);
  });

  it('importar lo que no sirve no guarda nada y dice por qué', async () => {
    const { a } = nuevo();
    expect(await a.importar('{roto', 'suelo')).toEqual({ ok: false, motivo: 'el archivo no es JSON' });
    expect(await a.importar(JSON.stringify({ hola: 1 }), 'suelo')).toEqual({ ok: false, motivo: 'el archivo no es un escenario de Blocky' });
    expect(await a.importar(JSON.stringify(esc('p', 'pista', 'Pista')), 'suelo')).toEqual({ ok: false, motivo: 'el escenario es de otro terreno (pista)' });
    expect((await a.listar()).escenarios).toEqual([]);
  });

  it('el id por defecto es único y sirve también sin crypto.randomUUID', () => {
    const ids = new Set(Array.from({ length: 100 }, () => idEscenarioNuevo()));
    expect(ids.size).toBe(100);
    const g = globalThis as { crypto?: Crypto };
    const original = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
    Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true });
    try {
      expect(idEscenarioNuevo()).toMatch(/^esc-/);
    } finally {
      if (original) Object.defineProperty(globalThis, 'crypto', original);
    }
    expect(g.crypto).toBeDefined();
  });
});
