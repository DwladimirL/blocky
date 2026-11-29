// Cierre T1 (D-24): distancia de frenado y radio de giro salen en el panel de stats, en el HUD y en la vista previa
// del taller, con unidad y qué las mueve; sin dato salen «—» con su motivo, nunca 0.
import { describe, expect, it } from 'vitest';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { cifrasEstimadasHUD } from '../../../src/manejo/cifras-hud';
import { diferenciaGrafos } from '../../../src/stats/calculo';
import { calcularHojaCarro } from '../../../src/stats/carro';
import { htmlCifra } from '../../../src/ui/cifras';
import { carroDeFilas, def } from '../carro/ayudas';

const sinControl = (g: GrafoVehiculo, accion: 'frenar' | 'girar'): GrafoVehiculo => ({ ...g, controles: g.controles.filter((c) => c.accion !== accion) });

describe('cifras del carro en pantalla', () => {
  it('el panel las pinta con su valor, su unidad (m) y qué las mueve', () => {
    const h = calcularHojaCarro(carroDeFilas(5), def);
    for (const c of [h.distanciaFrenado, h.radioGiro]) {
      const html = htmlCifra(c, { clase: 'bl-stats__fila' });
      expect(html).toContain(c.nombre);
      expect(html).toContain('bl-cifra__unidad">m<');
      expect(html).toContain('bl-cifra__mueve');
      expect(html).toContain(c.queLaMueve);
    }
  });

  it('el HUD trae las dos cifras estimadas del grafo de la prueba, con unidad y qué las mueve', () => {
    const cifras = cifrasEstimadasHUD(carroDeFilas(5), def);
    expect(cifras.map((c) => c.nombre)).toEqual([expect.stringMatching(/Distancia de frenado/), expect.stringMatching(/Radio de giro/)]);
    for (const c of cifras) {
      expect(c.unidad).toBe('m');
      expect(c.estimada).toBe(true);
      expect(c.valor).toBeGreaterThan(0);
      expect(c.queLaMueve.length).toBeGreaterThan(15);
    }
  });

  it('sin freno o sin dirección, el HUD y el panel muestran «—» con su motivo, no 0', () => {
    const sinFreno = cifrasEstimadasHUD(sinControl(carroDeFilas(5), 'frenar'), def)[0]!;
    expect(sinFreno.valor).toBeNull();
    const html = htmlCifra(sinFreno, { conDetalle: false });
    expect(html).toContain('—');
    expect(html).toContain('freno');
    const sinGiro = cifrasEstimadasHUD(sinControl(carroDeFilas(5), 'girar'), def)[1]!;
    expect(sinGiro.valor).toBeNull();
    expect(htmlCifra(sinGiro)).toContain('—');
  });

  it('la vista previa del taller (diferencia de dos grafos) compara las dos cifras', () => {
    const d = diferenciaGrafos(carroDeFilas(5), sinControl(carroDeFilas(5), 'frenar'), def);
    const frenado = d.cambios.find((c) => c.clave === 'distanciaFrenado')!;
    expect(frenado.antes.valor).not.toBeNull();
    expect(frenado.despues.valor).toBeNull();
    expect(frenado.sentido).toBe('desaparece');
    expect(d.cambios.find((c) => c.clave === 'radioGiro')).toBeDefined();
  });
});

describe('colores de la vista previa con las cifras del carro', () => {
  it('quitar el freno (la distancia pasa a «—») sale en rojo; ponerlo, en verde; y la masa sigue como antes', () => {
    const con = carroDeFilas(5);
    const sin = sinControl(con, 'frenar');
    expect(diferenciaGrafos(con, sin, def).cambios.find((c) => c.clave === 'distanciaFrenado')!.esMejor).toBe(false);
    expect(diferenciaGrafos(sin, con, def).cambios.find((c) => c.clave === 'distanciaFrenado')!.esMejor).toBe(true);
    // Las demás cifras que bajan siguen en verde (masa: menos es mejor).
    const menos = { ...con, piezas: con.piezas.slice(0, -1) };
    expect(diferenciaGrafos(con, menos, def).cambios.find((c) => c.clave === 'masa')!.esMejor).toBe(true);
  });
});
