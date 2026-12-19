// BL-VR-21: la franja del desafío tras «Intentar» cuando la física todavía carga (D-124) y cuando ya está cargada (igual que antes de F14).
import { describe, expect, it } from 'vitest';
import { pintarFranjaTrasEntrar } from '../../../src/arranque/desafios';
import { crearCargadorFisica, type ModuloFisica } from '../../../src/fisica/cargar';

/** Un cargador falso que resuelve cuando la prueba dice, y una «prueba» que entra en el `then` de la carga, como `arranque/prueba.ts`. */
function escena(conFisica: boolean) {
  let resolver: (m: ModuloFisica) => void = () => {};
  let rechazar: (e: unknown) => void = () => {};
  const cargador = crearCargadorFisica(
    () =>
      new Promise<ModuloFisica>((r, j) => {
        resolver = r;
        rechazar = j;
      }),
  );
  let prueba = false;
  let cancelada = false;
  const pintadas: boolean[] = [];
  const modulo = {} as ModuloFisica;
  if (conFisica) cargador.adelantar(modulo);
  // «Probar ▶» (ctx.entrarPrueba con la envoltura de D-124): con la física entra ya; sin ella pide la carga y entra al resolver.
  const entrarPrueba = (): void => {
    if (cargador.siEsta()) {
      prueba = true;
      return;
    }
    cargador.cargar().then(
      () => {
        if (!cancelada) prueba = true;
      },
      () => undefined,
    );
  };
  return {
    cargador,
    pintadas,
    entrarPrueba,
    hayPrueba: () => prueba,
    cancelar: () => (cancelada = true),
    resolver: () => resolver(modulo),
    rechazar: () => rechazar(new Error('sin red')),
    fisica: { estado: () => cargador.estado(), cargar: () => cargador.cargar() },
  };
}

describe('franja del desafío y carga de la física (BL-VR-21)', () => {
  it('con la física ya cargada, la franja queda «con prueba» en el acto y no espera nada', () => {
    const e = escena(true);
    e.entrarPrueba();
    const espera = pintarFranjaTrasEntrar((p) => e.pintadas.push(p), e.hayPrueba, () => true, e.fisica);
    expect(espera).toBeNull();
    expect(e.pintadas).toEqual([true]);
  });

  it('si la prueba no abrió y la física no carga, queda «sin prueba» como antes', () => {
    const e = escena(true);
    const espera = pintarFranjaTrasEntrar((p) => e.pintadas.push(p), e.hayPrueba, () => true, e.fisica);
    expect(espera).toBeNull();
    expect(e.pintadas).toEqual([false]);
  });

  it('con la física pendiente, pasa a «con prueba» cuando la carga resuelve y la prueba entra', async () => {
    const e = escena(false);
    e.entrarPrueba();
    const espera = pintarFranjaTrasEntrar((p) => e.pintadas.push(p), e.hayPrueba, () => true, e.fisica);
    expect(e.pintadas).toEqual([false]);
    expect(espera).not.toBeNull();
    e.resolver();
    await espera;
    expect(e.hayPrueba()).toBe(true);
    expect(e.pintadas).toEqual([false, true]);
  });

  it('carga cancelada: la franja se queda «sin prueba»', async () => {
    const e = escena(false);
    e.entrarPrueba();
    const espera = pintarFranjaTrasEntrar((p) => e.pintadas.push(p), e.hayPrueba, () => true, e.fisica);
    e.cancelar();
    e.resolver();
    await espera;
    expect(e.pintadas.at(-1)).toBe(false);
  });

  it('carga fallida: «sin prueba», sin promesa rechazada suelta', async () => {
    const e = escena(false);
    e.entrarPrueba();
    const espera = pintarFranjaTrasEntrar((p) => e.pintadas.push(p), e.hayPrueba, () => true, e.fisica);
    e.rechazar();
    await expect(espera).resolves.toBeUndefined();
    expect(e.pintadas).toEqual([false, false]);
  });

  it('si el reto ya no es el activo cuando la física carga, no vuelve a pintar', async () => {
    const e = escena(false);
    e.entrarPrueba();
    const espera = pintarFranjaTrasEntrar((p) => e.pintadas.push(p), e.hayPrueba, () => false, e.fisica);
    e.resolver();
    await espera;
    expect(e.pintadas).toEqual([false]);
  });
});
