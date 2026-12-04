// Cierre de la tanda 3 de F4 (BL-T4-T3-CIERRE): `masaKg` (la que muestran el panel, el editor y la soldadura) cuenta la medida elegida de una rueda,
// igual que la hoja y la física; y el aviso de «Falta fuerza» del actuador lee `esfuerzoPedido` antes que `pedido`.
import { describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../../src/catalogo';
import { masaPiezaKg } from '../../../src/fisica/ruedas';
import { textoAvisoActuador } from '../../../src/manejo/avisos-actuador';
import { masaKg } from '../../../src/vehiculo/geometria';
import type { PiezaColocada } from '../../../src/contratos/vehiculo';

const def = cargarCatalogo().obtener;
const rueda = (r?: { radioM: number; anchoM: number }): PiezaColocada => ({ uid: 'r1', tipo: 'rueda', posicion: { x: 0, y: 0, z: 0 }, rotacionGrados: { x: 0, y: 0, z: 0 }, ...(r ? { rueda: r } : {}) }) as unknown as PiezaColocada;

describe('masaKg de una rueda con medida', () => {
  it('sin medida elegida es la de siempre', () => {
    const d = def('rueda')!;
    expect(masaKg(d, rueda())).toBeCloseTo(15, 5);
  });
  it('crece con el radio y el ancho (15 kg × radio ÷ 0,35 × ancho ÷ 0,25)', () => {
    const d = def('rueda')!;
    expect(masaKg(d, rueda({ radioM: 0.6, anchoM: 0.25 }))).toBeCloseTo((15 * 0.6) / 0.35, 1);
    expect(masaKg(d, rueda({ radioM: 0.35, anchoM: 0.5 }))).toBeCloseTo(30, 1);
  });
  it('es la misma que usan la física y la hoja (`masaPiezaKg`)', () => {
    const d = def('rueda')!;
    for (const r of [{ radioM: 0.2, anchoM: 0.1 }, { radioM: 0.6, anchoM: 0.4 }, { radioM: 9, anchoM: 9 }]) expect(masaKg(d, rueda(r))).toBe(masaPiezaKg(d, rueda(r)));
  });
});

describe('aviso «Falta fuerza» del actuador', () => {
  const grafo = { piezas: [{ uid: 'a1', tipo: 'bisagra-motor' }] } as never;
  const buscar = () => ({ nombre: 'Bisagra' }) as never;
  const aviso = { uid: 'a1', aviso: 'actuador-sin-fuerza' } as never;
  it('dice el esfuerzo pedido por la carga, no el de la orden', () => {
    const t = textoAvisoActuador(aviso, grafo, buscar, [{ uid: 'a1', unidad: 'N·m', pedido: 90, esfuerzoPedido: 248, esfuerzoMax: 200 }] as never);
    expect(t).toContain('248');
    expect(t).not.toContain('90');
  });
  it('sin esfuerzoPedido cae a pedido', () => {
    const t = textoAvisoActuador(aviso, grafo, buscar, [{ uid: 'a1', unidad: 'N·m', pedido: 90, esfuerzoMax: 200 }] as never);
    expect(t).toContain('90');
  });
});
