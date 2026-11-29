// BL-T2-VUELO · hallazgos 1 y 4 de la revisión en vivo: la vista previa dice por qué una cifra sale «—»
// y pone «＝» (sin color) cuando antes y después se leen igual una vez redondeados.
import { describe, expect, it } from 'vitest';
import { HOJA_EJEMPLO } from '../../../src/contratos/ejemplos';
import { grafoVacio } from '../../../src/contratos/vehiculo';
import type { CambioStat, CifraStat, ClaveStat } from '../../../src/contratos/stats';
import type { VistaPrevia } from '../../../src/editor/taller';
import { diferenciaGrafos, diferenciaStats } from '../../../src/stats/calculo';
import { htmlFilaVista, htmlVistaPrevia, motivoFila, resumenFila } from '../../../src/ui/vista-previa';
import { carroDeFilas, def } from '../carro/ayudas';

const cambio = (clave: ClaveStat, antes: Partial<CifraStat>, despues: Partial<CifraStat>, extra: Partial<CambioStat> = {}): CambioStat => ({
  clave,
  antes: { ...HOJA_EJEMPLO[clave], ...antes },
  despues: { ...HOJA_EJEMPLO[clave], ...despues },
  delta: null,
  sentido: 'igual',
  esMejor: null,
  ...extra,
});

const vista = (cambios: CambioStat[]): VistaPrevia => ({
  titulo: 'Colocar Bloque',
  diferencia: { antes: HOJA_EJEMPLO, despues: HOJA_EJEMPLO, cambios },
  valida: true,
  pideConfirmar: false,
});

describe('la vista previa escribe el motivo cuando el valor es «—» (hallazgo 1)', () => {
  it('primer bloque con el modelo real: Potencia, Balance y Velocidad máxima dicen por qué no hay valor', () => {
    const unBloque = { ...grafoVacio(), piezas: [carroDeFilas(1).piezas.find((p) => p.tipo === 'bloque')!] };
    const d = diferenciaGrafos(grafoVacio(), unBloque, def);
    const html = htmlVistaPrevia({ ...vista([]), diferencia: d });
    for (const clave of ['potencia', 'balanceEnergia', 'velocidadMax'] as const) {
      const c = d.cambios.find((x) => x.clave === clave)!;
      expect(c.despues.valor).toBeNull();
      expect(c.despues.motivo).toBeTruthy();
      expect(htmlFilaVista(c)).toContain(`data-motivo-de="${clave}"`);
      expect(html).toContain(c.despues.motivo!);
    }
    // El texto del motivo es el que ya muestra el panel de stats («no hay motor»).
    expect(html).toContain('no hay motor');
  });

  it('un valor «—» sin motivo en la cifra igual dice algo; nunca queda «—» mudo', () => {
    const c = cambio('potencia', { valor: 8000 }, { valor: null, motivo: undefined });
    expect(motivoFila(c)).toBe('después: no se puede calcular');
    expect(htmlFilaVista(c)).toContain('no se puede calcular');
  });

  it('si el «—» está solo antes o solo después, la fila lo dice; si es el mismo en los dos, una vez', () => {
    expect(motivoFila(cambio('potencia', { valor: null, motivo: 'no hay motor' }, { valor: 8000 }))).toBe('antes: no hay motor');
    expect(motivoFila(cambio('potencia', { valor: 8000 }, { valor: null, motivo: 'no hay motor' }))).toBe('después: no hay motor');
    expect(motivoFila(cambio('potencia', { valor: null, motivo: 'no hay motor' }, { valor: null, motivo: 'no hay motor' }))).toBe('no hay motor');
    expect(motivoFila(cambio('potencia', { valor: null, motivo: 'a' }, { valor: null, motivo: 'b' }))).toBe('antes: a · después: b');
  });

  it('con valores presentes no sobra ninguna fila de motivo', () => {
    const c = cambio('masa', { valor: 280 }, { valor: 310 }, { sentido: 'sube', esMejor: false });
    expect(motivoFila(c)).toBe('');
    expect(htmlFilaVista(c)).not.toContain('bl-vista__sub');
  });

  it('el motivo se escapa: un texto con < no rompe la tabla', () => {
    expect(htmlFilaVista(cambio('potencia', { valor: 1 }, { valor: null, motivo: 'a <b> c' }))).toContain('a &lt;b&gt; c');
  });
});

describe('«＝» sin color cuando antes y después se ven iguales al redondear (hallazgo 4)', () => {
  it('76 → 76 (la velocidad baja una fracción): sale «＝», sin ▼ ni rojo', () => {
    const c = cambio('velocidadMax', { valor: 76.4, decimales: 0 }, { valor: 75.8, decimales: 0 }, { sentido: 'baja', esMejor: false, delta: -0.6 });
    expect(resumenFila(c)).toEqual({ flecha: '＝', clase: '', igualEnPantalla: true });
    const html = htmlFilaVista(c);
    expect(html).toContain('＝');
    expect(html).not.toContain('▼');
    expect(html).not.toContain('bl-peor');
    expect(html).not.toContain('bl-mejor');
  });

  it('12,3 ▲ 12,3 con la distancia de frenado: también «＝»', () => {
    const c = cambio('distanciaFrenado', { valor: 12.31, decimales: 1 }, { valor: 12.33, decimales: 1 }, { sentido: 'sube', esMejor: false, delta: 0.02 });
    expect(resumenFila(c).flecha).toBe('＝');
  });

  it('con un decimal más la diferencia sí se ve: la flecha y el color vuelven', () => {
    const c = cambio('distanciaFrenado', { valor: 12.31, decimales: 2 }, { valor: 12.33, decimales: 2 }, { sentido: 'sube', esMejor: false, delta: 0.02 });
    expect(resumenFila(c)).toEqual({ flecha: '▲', clase: 'bl-peor', igualEnPantalla: false });
  });

  it('un cambio real conserva flecha y color (mejora en verde, empeora en rojo)', () => {
    expect(resumenFila(cambio('autonomia', { valor: 3.8, decimales: 1 }, { valor: 7.5, decimales: 1 }, { sentido: 'sube', esMejor: true }))).toMatchObject({ flecha: '▲', clase: 'bl-mejor' });
    expect(resumenFila(cambio('masa', { valor: 280, decimales: 0 }, { valor: 310, decimales: 0 }, { sentido: 'sube', esMejor: false }))).toMatchObject({ flecha: '▲', clase: 'bl-peor' });
  });

  it('un cambio de masa por debajo de lo que se ve (280,000 → 280,004 kg) sale «＝», aunque el sentido sea «sube»', () => {
    const d = diferenciaStats(
      { ...HOJA_EJEMPLO, masa: { ...HOJA_EJEMPLO.masa, valor: 280.0 } },
      { ...HOJA_EJEMPLO, masa: { ...HOJA_EJEMPLO.masa, valor: 280.004 } },
    );
    const masa = d.cambios.find((c) => c.clave === 'masa')!;
    expect(masa.sentido).toBe('sube');
    expect(resumenFila(masa).flecha).toBe('＝');
  });

  it('en la tarjeta, la fila «＝» sin motivo se marca para esconderla en el teléfono; una con motivo no', () => {
    const igual = cambio('potencia', { valor: 8000 }, { valor: 8000 });
    expect(htmlFilaVista(igual)).toContain('bl-vista__fila--igual');
    const nula = cambio('potencia', { valor: null, motivo: 'no hay motor' }, { valor: null, motivo: 'no hay motor' });
    expect(htmlFilaVista(nula)).not.toContain('bl-vista__fila--igual');
  });
});
