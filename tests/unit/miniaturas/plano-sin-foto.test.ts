// BL-MJ-13: un plano sin foto (viejo, de rescate o importado sin ella) la gana al abrirse, sin cambiar de lugar en la lista.
import { describe, expect, it, vi } from 'vitest';
import { CARRO_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { PlanoGuardado } from '../../../src/contratos/planos';
import { AlmacenPlanos, completarMiniatura, crearPlano } from '../../../src/planos/almacen';
import { TiendaMemoriaObjetos } from '../../../src/planos/tienda';

const FOTO = 'data:image/png;base64,iVBORw0KGgo=';

describe('planos sin foto (BL-MJ-13)', () => {
  it('un plano sin miniatura la gana al abrirse, y conserva `actualizado` y lo demás', async () => {
    const a = new AlmacenPlanos(new TiendaMemoriaObjetos<PlanoGuardado>());
    const p = { ...crearPlano(CARRO_EJEMPLO, 'Importado', null), actualizado: '2026-01-01T00:00:00.000Z' };
    await a.guardar(p);
    expect((await a.listar())[0]!.miniatura).toBeNull();
    const dibujar = vi.fn(() => FOTO);
    expect(await completarMiniatura(a, p.id, dibujar)).toBe(FOTO);
    expect(dibujar).toHaveBeenCalledOnce();
    const leido = await a.cargar(p.id);
    expect(leido!.miniatura).toBe(FOTO);
    expect(leido!.actualizado).toBe(p.actualizado);
    expect(leido!.vehiculo).toEqual(p.vehiculo);
    expect((await a.listar())[0]!.miniatura).toBe(FOTO);
  });

  it('uno que ya tiene foto no se vuelve a dibujar', async () => {
    const a = new AlmacenPlanos(new TiendaMemoriaObjetos<PlanoGuardado>());
    const p = crearPlano(CARRO_EJEMPLO, 'Con foto', 'data:image/png;base64,AAAA');
    await a.guardar(p);
    const dibujar = vi.fn(() => FOTO);
    expect(await completarMiniatura(a, p.id, dibujar)).toBeNull();
    expect(dibujar).not.toHaveBeenCalled();
    expect((await a.cargar(p.id))!.miniatura).toBe('data:image/png;base64,AAAA');
  });

  it('si no se pudo dibujar, queda sin foto y no falla; un plano borrado tampoco falla', async () => {
    const a = new AlmacenPlanos(new TiendaMemoriaObjetos<PlanoGuardado>());
    const p = crearPlano(CARRO_EJEMPLO, 'Sin dibujo', null);
    await a.guardar(p);
    expect(await completarMiniatura(a, p.id, () => null)).toBeNull();
    expect((await a.cargar(p.id))!.miniatura).toBeNull();
    expect(await completarMiniatura(a, 'no-existe', () => FOTO)).toBeNull();
    expect(await a.ponerMiniatura('no-existe', FOTO)).toBe(false);
  });
});
