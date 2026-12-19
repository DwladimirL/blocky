// BL-MJ-2: autoguardado del taller (una ranura, antirrebote de 2 s), hoja de recuperar (textos) y almacenes que caen a memoria sin IndexedDB.
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CARRO_EJEMPLO, PUERTA_EJEMPLO } from '../../../src/contratos/ejemplos';
import { OVALO_EJEMPLO } from '../../../src/contratos/ejemplos/rieles';
import { grafoVacio, type GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { AlmacenPlanos, crearPlano } from '../../../src/planos/almacen';
import {
  AlmacenAutoguardado,
  Autoguardador,
  BASE_AUTOGUARDADO,
  ESPERA_AUTOGUARDADO_MS,
  hayQueOfrecer,
  RANURA_AUTOGUARDADO,
} from '../../../src/planos/autoguardado';
import { fabricaDelNavegador, TiendaSegura } from '../../../src/planos/tienda';
import { AlmacenVias } from '../../../src/rieles/almacen';
import { resumenRecuperar, textoCuando, textoPiezasRecuperar } from '../../../src/ui/recuperar';
import { leerGrafo } from '../../../src/vehiculo/serializacion';

type Proceso = { on(e: string, f: (x: unknown) => void): void; off(e: string, f: (x: unknown) => void): void };
const proceso = (globalThis as unknown as { process: Proceso }).process;
const AHORA = '2026-12-18T20:00:00.000Z';

describe('AlmacenAutoguardado (IndexedDB falso)', () => {
  it('guarda, recupera el mismo vehículo y descarta, en su propia base', async () => {
    const fabrica = new IDBFactory();
    const a = new AlmacenAutoguardado(fabrica, () => AHORA);
    expect(await a.listo()).toBe(true);
    expect(a.persistente).toBe(true);
    expect(await a.leer()).toBeUndefined();
    await a.guardar(CARRO_EJEMPLO);
    // Otra instancia (como al volver a abrir la app) lee lo mismo.
    const b = new AlmacenAutoguardado(fabrica);
    const g = await b.leer();
    expect(g?.id).toBe(RANURA_AUTOGUARDADO);
    expect(g?.guardado).toBe(AHORA);
    expect(g?.piezas).toBe(CARRO_EJEMPLO.piezas.length);
    const r = leerGrafo(g!.vehiculo, () => true);
    expect(r.ok && r.grafo.piezas).toEqual(CARRO_EJEMPLO.piezas);
    // Una sola ranura: guardar otra vez reemplaza.
    await b.guardar(PUERTA_EJEMPLO);
    expect((await a.leer())?.piezas).toBe(PUERTA_EJEMPLO.piezas.length);
    await a.descartar();
    expect(await b.leer()).toBeUndefined();
  });

  it('no toca los planos del jugador (base aparte)', async () => {
    const fabrica = new IDBFactory();
    const planos = new AlmacenPlanos(fabrica);
    await planos.guardar(crearPlano(CARRO_EJEMPLO, 'Mi carro', null));
    const a = new AlmacenAutoguardado(fabrica);
    await a.guardar(PUERTA_EJEMPLO);
    await a.descartar();
    expect((await planos.listar()).map((p) => p.nombre)).toEqual(['Mi carro']);
    const bases = (await fabrica.databases()).map((d) => d.name);
    expect(bases).toContain(BASE_AUTOGUARDADO);
    expect(bases).toContain('blocky');
  });
});

describe('hayQueOfrecer', () => {
  it('solo ofrece un vehículo guardado con piezas y distinto del de inicio', async () => {
    const a = new AlmacenAutoguardado(new IDBFactory());
    expect(hayQueOfrecer(undefined, CARRO_EJEMPLO)).toBe(false);
    const mismo = await a.guardar(CARRO_EJEMPLO);
    expect(hayQueOfrecer(mismo, CARRO_EJEMPLO)).toBe(false);
    expect(hayQueOfrecer(mismo, grafoVacio())).toBe(true);
    const vacio = await a.guardar(grafoVacio());
    expect(hayQueOfrecer(vacio, CARRO_EJEMPLO)).toBe(false);
  });
});

describe('Autoguardador (antirrebote de 2 s)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function armar(): { guardador: Autoguardador; escrituras: GrafoVehiculo[]; poner: (g: GrafoVehiculo) => void } {
    let actual = grafoVacio();
    const escrituras: GrafoVehiculo[] = [];
    const almacen = { guardar: async (g: GrafoVehiculo) => void escrituras.push(g) } as unknown as AlmacenAutoguardado;
    const guardador = new Autoguardador(almacen, () => actual);
    return { guardador, escrituras, poner: (g) => (actual = g) };
  }

  it('varios cambios seguidos dan una escritura, 2 s después del último', async () => {
    const { guardador, escrituras, poner } = armar();
    expect(ESPERA_AUTOGUARDADO_MS).toBe(2000);
    poner(CARRO_EJEMPLO);
    guardador.cambio();
    await vi.advanceTimersByTimeAsync(1500);
    guardador.cambio();
    await vi.advanceTimersByTimeAsync(1999);
    expect(escrituras).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(escrituras).toHaveLength(1);
    expect(escrituras[0]!.piezas).toEqual(CARRO_EJEMPLO.piezas);
  });

  it('en pausa no escribe; al reanudar escribe lo pendiente', async () => {
    const { guardador, escrituras, poner } = armar();
    guardador.pausar();
    poner(CARRO_EJEMPLO);
    guardador.cambio();
    await vi.advanceTimersByTimeAsync(5000);
    expect(escrituras).toHaveLength(0);
    expect(guardador.sinEscribir).toBe(true);
    guardador.reanudar();
    await vi.advanceTimersByTimeAsync(2000);
    expect(escrituras).toHaveLength(1);
    expect(guardador.sinEscribir).toBe(false);
  });

  it('ya() escribe en el acto y no repite un grafo igual', async () => {
    const { guardador, escrituras, poner } = armar();
    poner(CARRO_EJEMPLO);
    guardador.cambio();
    await guardador.ya();
    expect(escrituras).toHaveLength(1);
    guardador.cambio();
    await vi.advanceTimersByTimeAsync(2000);
    expect(escrituras).toHaveLength(1);
    poner(PUERTA_EJEMPLO);
    guardador.cambio();
    await vi.advanceTimersByTimeAsync(2000);
    expect(escrituras).toHaveLength(2);
  });

  it('un fallo al escribir llega a alFallar, sin promesa suelta', async () => {
    const alFallar = vi.fn();
    const almacen = { guardar: async () => Promise.reject(new Error('lleno')) } as unknown as AlmacenAutoguardado;
    const g = new Autoguardador(almacen, () => CARRO_EJEMPLO, { alFallar });
    g.cambio();
    await vi.advanceTimersByTimeAsync(2000);
    expect(alFallar).toHaveBeenCalledOnce();
  });
});

describe('Hoja «Seguir con lo de la última vez» (textos)', () => {
  const ahora = new Date('2026-12-18T20:03:00.000Z');
  it('dice cuántas piezas y cuándo, con unidad', () => {
    expect(textoPiezasRecuperar(1)).toBe('1 pieza');
    expect(textoPiezasRecuperar(12)).toBe('12 piezas');
    expect(textoCuando('2026-12-18T20:02:55.000Z', ahora)).toBe('hace 5 s');
    expect(textoCuando('2026-12-18T20:00:00.000Z', ahora)).toBe('hace 3 min');
    expect(textoCuando('2026-12-18T18:03:00.000Z', ahora)).toBe('hace 2 h');
    expect(textoCuando('no es fecha', ahora)).toBe('sin fecha');
    expect(resumenRecuperar({ piezas: 12, guardado: AHORA }, ahora)).toBe('12 piezas · guardado hace 3 min');
  });
});

describe('Sin IndexedDB: memoria de la pestaña, sin errores de consola', () => {
  let errores: ReturnType<typeof vi.spyOn>;
  const sueltas: unknown[] = [];
  const alSuelta = (e: unknown) => sueltas.push(e);
  beforeEach(() => {
    errores = vi.spyOn(console, 'error');
    sueltas.length = 0;
    proceso.on('unhandledRejection', alSuelta);
  });
  afterEach(() => {
    proceso.off('unhandledRejection', alSuelta);
    errores.mockRestore();
  });

  it('planos, vías y autoguardado sin fábrica guardan en memoria y dicen que no persisten', async () => {
    const planos = new AlmacenPlanos(null);
    const vias = new AlmacenVias(null);
    const auto = new AlmacenAutoguardado(null);
    expect(await planos.listo()).toBe(false);
    expect(await vias.listo()).toBe(false);
    expect(await auto.listo()).toBe(false);
    expect(planos.persistente || vias.persistente || auto.persistente).toBe(false);
    const p = crearPlano(CARRO_EJEMPLO, 'Mi carro', null);
    await planos.guardar(p);
    expect((await planos.listar()).map((x) => x.nombre)).toEqual(['Mi carro']);
    expect((await planos.porNombre('Mi carro'))?.id).toBe(p.id);
    expect((await planos.cargar(p.id))?.vehiculo.grafo.piezas).toEqual(CARRO_EJEMPLO.piezas);
    await vias.guardar('v', OVALO_EJEMPLO);
    expect((await vias.cargar('v'))?.tramos.length).toBe(OVALO_EJEMPLO.tramos.length);
    await auto.guardar(CARRO_EJEMPLO);
    expect((await auto.leer())?.piezas).toBe(CARRO_EJEMPLO.piezas.length);
    await planos.borrar(p.id);
    expect(await planos.listar()).toEqual([]);
    await new Promise((r) => setTimeout(r, 0));
    expect(errores).not.toHaveBeenCalled();
    expect(sueltas).toEqual([]);
  });

  it('una fábrica que tira al abrir o que da error cae a memoria (el caso de navegación privada)', async () => {
    const tira = { open: () => { throw new DOMException('no', 'SecurityError'); } } as unknown as IDBFactory;
    const falla = {
      open: () => {
        const r = {} as IDBOpenDBRequest & { onerror: (() => void) | null };
        setTimeout(() => r.onerror?.(), 0);
        return r;
      },
    } as unknown as IDBFactory;
    for (const f of [tira, falla]) {
      const a = new AlmacenPlanos(f);
      expect(await a.listo()).toBe(false);
      await a.guardar(crearPlano(CARRO_EJEMPLO, 'X', null));
      expect(await a.listar()).toHaveLength(1);
      const v = new AlmacenVias(f);
      expect(await v.listo()).toBe(false);
    }
    await new Promise((r) => setTimeout(r, 0));
    expect(errores).not.toHaveBeenCalled();
    expect(sueltas).toEqual([]);
  });

  it('sin `indexedDB` en el navegador, los constructores por defecto no tiran (antes: «reading \'open\'»)', async () => {
    const previo = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
    Object.defineProperty(globalThis, 'indexedDB', { value: undefined, configurable: true, writable: true });
    try {
      expect(fabricaDelNavegador()).toBeNull();
      const a = new AlmacenPlanos();
      const v = new AlmacenVias();
      const auto = new AlmacenAutoguardado();
      expect(await a.listo()).toBe(false);
      expect(await v.listo()).toBe(false);
      expect(await auto.listo()).toBe(false);
      expect(await auto.leer()).toBeUndefined();
    } finally {
      if (previo) Object.defineProperty(globalThis, 'indexedDB', previo);
      else delete (globalThis as { indexedDB?: unknown }).indexedDB;
    }
    await new Promise((r) => setTimeout(r, 0));
    expect(errores).not.toHaveBeenCalled();
    expect(sueltas).toEqual([]);
  });

  it('TiendaSegura con IndexedDB guarda de verdad', async () => {
    const t = new TiendaSegura<{ id: string; n: number }>(new IDBFactory(), 'prueba-mj2', 'cosas');
    expect(await t.listo()).toBe(true);
    await t.poner({ id: 'a', n: 1 });
    expect(await t.obtener('a')).toEqual({ id: 'a', n: 1 });
    await t.quitar('a');
    expect(await t.todos()).toEqual([]);
  });
});
