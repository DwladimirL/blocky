// F12 (BL-T12-MODO, `ModoEscenario.md` ES13): «Mis escenarios» sin almacenamiento (memoria de la pestaña) y el último abierto por terreno.
import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { escenarioArmadoVacio } from '../../../../src/contratos/escenario-armado';
import { abrirAlmacenEscenarios, AlmacenEscenarios, escenarioAAbrir, fijarUltimoAbierto, leerUltimoAbierto, TiendaMemoria } from '../../../../src/escenarios/almacen';
import { elementoDeFicha } from '../../../../src/escenarios/editor-escenario';

const claves = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};

describe('sin almacenamiento (ES13)', () => {
  it('sin indexedDB abre en memoria y lo dice', async () => {
    const r = await abrirAlmacenEscenarios(null);
    expect(r.sinGuardar).toBe(true);
    expect(r.almacen.persistente).toBe(false);
    const e = { ...escenarioArmadoVacio('a', 'suelo', 'Uno', 'x'), elementos: [elementoDeFicha('caja', 'c', [0, 0, 0])] };
    expect((await r.almacen.guardar(e)).ok).toBe(true);
    expect(await r.almacen.listarDeTerreno('suelo')).toHaveLength(1);
    expect((await r.almacen.importar(JSON.stringify(e), 'suelo')).ok).toBe(true);
    expect((await r.almacen.listarDeTerreno('suelo')).map((x) => x.nombre).sort()).toEqual(['Uno', 'Uno (2)']);
  });
  it('si abrir IndexedDB falla (navegación privada), también cae a memoria', async () => {
    const rota = { open: () => { const req: { onerror?: () => void; error: Error } = { error: new Error('no') }; setTimeout(() => req.onerror?.(), 0); return req; } } as unknown as IDBFactory;
    const r = await abrirAlmacenEscenarios(rota);
    expect(r.sinGuardar).toBe(true);
  });
  it('con IndexedDB guarda de verdad', async () => {
    const r = await abrirAlmacenEscenarios(new IDBFactory());
    expect(r.sinGuardar).toBe(false);
    expect(r.almacen.persistente).toBe(true);
  });
  it('la memoria guarda copias: cambiar lo leído no cambia lo guardado', async () => {
    const a = new AlmacenEscenarios(new TiendaMemoria());
    await a.guardar({ ...escenarioArmadoVacio('a', 'suelo', 'Uno', 'x'), elementos: [elementoDeFicha('caja', 'c', [0, 0, 0])] });
    const l = await a.leer('a');
    l!.elementos[0]!.masaKg = 999;
    expect((await a.leer('a'))!.elementos[0]!.masaKg).toBe(20);
  });
});

describe('último abierto por terreno', () => {
  it('se anota y se lee por terreno; null lo borra', () => {
    const c = claves();
    fijarUltimoAbierto('suelo', 'x', c);
    fijarUltimoAbierto('banco', 'y', c);
    expect(leerUltimoAbierto('suelo', c)).toBe('x');
    expect(leerUltimoAbierto('banco', c)).toBe('y');
    fijarUltimoAbierto('suelo', null, c);
    expect(leerUltimoAbierto('suelo', c)).toBeNull();
    expect(leerUltimoAbierto('suelo', null)).toBeNull();
  });
  it('abre el último si sigue; si no, el más reciente; sin escenarios, ninguno', () => {
    expect(escenarioAAbrir([{ id: 'a' }, { id: 'b' }], 'b')).toBe('b');
    expect(escenarioAAbrir([{ id: 'a' }, { id: 'b' }], 'z')).toBe('a');
    expect(escenarioAAbrir([], 'z')).toBeNull();
  });
});
