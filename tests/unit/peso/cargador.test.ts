// BL-T20-PESO: el cargador común (`src/perezoso/cargador.ts`): una promesa por trozo, reintento, una sola acción pendiente y la placa que dice qué pasa.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlacaCarga } from '../../../src/perezoso/placa';

/** Un `import()` que contesta cuando se le dice. */
function porContestar() {
  const pedidos: { llega: (m: string) => void; falla: () => void }[] = [];
  const importar = vi.fn(() => new Promise<string>((ok, no) => pedidos.push({ llega: ok, falla: () => no(new Error('sin red')) })));
  return { importar, pedidos };
}
function placaFalsa() {
  let estado: PlacaCarga['estado'] = null;
  let reintentar = (): void => {};
  let cerrar = (): void => {};
  const dicho: string[] = [];
  const placa: PlacaCarga = {
    get estado() {
      return estado;
    },
    cargando: (n, c) => ((estado = 'cargando'), (cerrar = c), dicho.push(`cargando ${n}`)),
    fallo: (n, f, r, c) => ((estado = 'fallo'), (reintentar = r), (cerrar = c), dicho.push(`fallo ${f} ${n}`)),
    quitar: () => (estado = null),
  };
  return { placa, dicho, reintentar: () => reintentar(), cerrar: () => cerrar() };
}
const turno = () => vi.advanceTimersByTimeAsync(0);

describe('cargador', () => {
  let c: typeof import('../../../src/perezoso/cargador');
  beforeEach(async () => {
    vi.resetModules();
    vi.useFakeTimers();
    c = await import('../../../src/perezoso/cargador');
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('una promesa por trozo: pedirlo muchas veces importa una', async () => {
    const { importar, pedidos } = porContestar();
    const t = c.crearTrozo('las capas', importar);
    expect(importar).not.toHaveBeenCalled();
    const [a, b] = [t.cargar(), t.cargar()];
    expect(a).toBe(b);
    expect(t.siEsta()).toBeNull();
    pedidos[0]!.llega('capas');
    await a;
    await t.cargar();
    expect(importar).toHaveBeenCalledTimes(1);
    expect(t.siEsta()).toBe('capas');
  });

  it('si falla, la siguiente vez lo vuelve a pedir', async () => {
    const { importar, pedidos } = porContestar();
    const t = c.crearTrozo('las capas', importar);
    const a = t.cargar();
    pedidos[0]!.falla();
    await expect(a).rejects.toThrow('sin red');
    const b = t.cargar();
    pedidos[1]!.llega('capas');
    expect(await b).toBe('capas');
    expect(importar).toHaveBeenCalledTimes(2);
  });

  it('tocar dos veces mientras carga abre una sola vez, y con el trozo presente abre en el acto', async () => {
    const { importar, pedidos } = porContestar();
    const t = c.crearTrozo('las capas', importar);
    const abrir = vi.fn();
    c.abrirTrozo(t, abrir);
    c.abrirTrozo(t, abrir);
    pedidos[0]!.llega('capas');
    await turno();
    expect(abrir).toHaveBeenCalledTimes(1);
    expect(abrir).toHaveBeenCalledWith('capas');
    c.abrirTrozo(t, abrir);
    expect(abrir).toHaveBeenCalledTimes(2);
    expect(importar).toHaveBeenCalledTimes(1);
  });

  it('«Cargando…» sale solo si tarda, y se va al llegar', async () => {
    const { importar, pedidos } = porContestar();
    const p = placaFalsa();
    c.usarPlaca(p.placa);
    c.abrirTrozo(c.crearTrozo('las capas', importar), () => {});
    await vi.advanceTimersByTimeAsync(c.ESPERA_PLACA_MS - 1);
    expect(p.dicho).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(p.dicho).toEqual(['cargando las capas']);
    pedidos[0]!.llega('capas');
    await turno();
    expect(p.placa.estado).toBeNull();
  });

  it('si la red falla lo dice; «Reintentar» lo abre, y tocar el botón otra vez también reintenta', async () => {
    const { importar, pedidos } = porContestar();
    const p = placaFalsa();
    c.usarPlaca(p.placa);
    const t = c.crearTrozo('las capas', importar);
    const abrir = vi.fn();
    c.abrirTrozo(t, abrir);
    pedidos[0]!.falla();
    await turno();
    expect(p.dicho).toEqual(['fallo 1 las capas']);
    p.reintentar();
    pedidos[1]!.falla();
    await turno();
    expect(p.dicho).toEqual(['fallo 1 las capas', 'fallo 2 las capas']);
    c.abrirTrozo(t, abrir);
    pedidos[2]!.llega('capas');
    await turno();
    expect(abrir).toHaveBeenCalledTimes(1);
    expect(p.placa.estado).toBeNull();
  });

  it('cerrar la placa, o tocar otra cosa, deja la acción sin hacer y lo avisa', async () => {
    const uno = porContestar();
    const dos = porContestar();
    const p = placaFalsa();
    c.usarPlaca(p.placa);
    const [a, b] = [c.crearTrozo('uno', uno.importar), c.crearTrozo('dos', dos.importar)];
    const [abrirA, abrirB, cancelo] = [vi.fn(), vi.fn(), vi.fn()];
    c.abrirTrozo(a, abrirA, cancelo);
    c.abrirTrozo(b, abrirB, cancelo);
    expect(cancelo).toHaveBeenCalledTimes(1);
    uno.pedidos[0]!.llega('uno');
    await vi.advanceTimersByTimeAsync(c.ESPERA_PLACA_MS);
    p.cerrar();
    expect(cancelo).toHaveBeenCalledTimes(2);
    dos.pedidos[0]!.llega('dos');
    await turno();
    expect(abrirA).not.toHaveBeenCalled();
    expect(abrirB).not.toHaveBeenCalled();
  });

  it('la precarga los trae de a uno y en orden; si uno falla, para', async () => {
    const [a, b, d] = [porContestar(), porContestar(), porContestar()];
    for (const x of [a, b, d]) c.crearTrozo('x', x.importar);
    void c.precargarTrozos();
    await vi.advanceTimersByTimeAsync(5000);
    expect(b.importar).not.toHaveBeenCalled();
    a.pedidos[0]!.llega('a');
    await vi.advanceTimersByTimeAsync(5000);
    expect(b.importar).toHaveBeenCalledTimes(1);
    b.pedidos[0]!.falla();
    await vi.advanceTimersByTimeAsync(5000);
    expect(d.importar).not.toHaveBeenCalled();
  });

  it('los que se abren con una tecla se piden enseguida y a la vez, sin hacer esperar a la física', () => {
    const [a, b, d] = [porContestar(), porContestar(), porContestar()];
    c.crearTrozo('x', a.importar, true);
    c.crearTrozo('y', b.importar);
    c.crearTrozo('z', d.importar, true);
    c.precargarProntos();
    expect([a, b, d].map((x) => x.importar.mock.calls.length)).toEqual([1, 0, 1]);
  });

  it('F24 (D-210): uno a pedido no baja por adelantado ni hace esperar a `todoCargado`; al pedirlo, abre como los demás', async () => {
    const [a, b] = [porContestar(), porContestar()];
    const motor = c.crearTrozoAPedido('el motor', a.importar);
    c.crearTrozo('x', b.importar);
    c.precargarProntos();
    void c.precargarTrozos();
    await vi.advanceTimersByTimeAsync(5000);
    expect(c.todoCargado()).toBe(false);
    b.pedidos[0]!.llega('x');
    await vi.advanceTimersByTimeAsync(5000);
    expect(a.importar).not.toHaveBeenCalled();
    expect(c.todoCargado()).toBe(true);
    const abrir = vi.fn();
    c.abrirTrozo(motor, abrir);
    a.pedidos[0]!.llega('motor');
    await turno();
    expect(abrir).toHaveBeenCalledWith('motor');
  });

  it('con el ahorro de datos puesto no precarga nada', async () => {
    vi.stubGlobal('navigator', { connection: { saveData: true } });
    const a = porContestar();
    c.crearTrozo('x', a.importar, true);
    c.precargarProntos();
    await c.precargarTrozos();
    await vi.advanceTimersByTimeAsync(5000);
    expect(a.importar).not.toHaveBeenCalled();
  });
});
