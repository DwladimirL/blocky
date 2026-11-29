// BL-T2-VUELO · HUD de vuelo: altitud en m, velocidad vertical en m/s, empuje/peso y energía restante, solo con propulsor.
// Cada cifra lleva su unidad y dice qué la sube o la baja; lo que no se puede calcular sale «—» con su motivo.
import { describe, expect, it } from 'vitest';
import { BALANCE_EJEMPLO, CARRO_EJEMPLO, HOJA_EJEMPLO, TELEMETRIA_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { CifraStat } from '../../../src/contratos/stats';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { cifrasEstimadasHUD } from '../../../src/manejo/cifras-hud';
import { calcularHojaCarro } from '../../../src/stats/carro';
import { htmlCifra, nombreCorto } from '../../../src/ui/cifras';
import { crearSeguidorVuelo, datosVuelo, htmlHudVuelo, SeguidorVertical, tienePropulsor, UMBRAL_ENERGIA_BAJA } from '../../../src/ui/hud-vuelo';
import { def as defCarro } from '../carro/ayudas';

const empujePeso = (valor: number | null): CifraStat => ({ ...HOJA_EJEMPLO.empujePeso, valor, ...(valor === null ? {} : { motivo: undefined }) });
const hojaConEmpuje = { empujePeso: { ...empujePeso(1.8), decimales: 2, queLaMueve: 'Sube con más empuje; baja con más masa. Más de 1 despega en vertical.' } };

describe('el HUD de vuelo solo sale con propulsor', () => {
  it('el carro de ejemplo (motor + ruedas) no tiene propulsor: no hay seguidor de vuelo', () => {
    expect(tienePropulsor(CARRO_EJEMPLO, defCarro)).toBe(false);
    expect(crearSeguidorVuelo(CARRO_EJEMPLO, defCarro)).toBeNull();
  });

  it('con un propulsor en el grafo, sí; el seguidor guarda el empuje/peso de la hoja', () => {
    const conPropulsor: GrafoVehiculo = { ...CARRO_EJEMPLO, piezas: [...CARRO_EJEMPLO.piezas, { uid: 'p1', tipo: 'propulsor', posicion: [0, 1, 0], rotacion: [0, 0, 0], enGrilla: true }] };
    const def = (tipo: string) => (tipo === 'propulsor' ? { ...defCarro('bloque')!, id: 'propulsor', categoria: 'propulsor' as const } : defCarro(tipo));
    expect(tienePropulsor(conPropulsor, def)).toBe(true);
    const seguidor = crearSeguidorVuelo(conPropulsor, def)!;
    expect(seguidor).not.toBeNull();
    const d = seguidor.leer({ altitudM: 120 }, BALANCE_EJEMPLO, 1000);
    expect(d.altitud.valor).toBe(120);
    // Sin empuje cableado la hoja da «—»: sale con motivo, no 0.
    expect(d.empujePeso.valor).toBe(calcularHojaCarro(conPropulsor, def).empujePeso.valor);
  });

  it('el HUD del carro sigue igual: las mismas dos cifras estimadas, con unidad y qué las mueve', () => {
    const cifras = cifrasEstimadasHUD(CARRO_EJEMPLO, defCarro);
    expect(cifras).toHaveLength(2);
    for (const c of cifras) expect(c.unidad).toBe('m');
  });
});

describe('las cifras del HUD de vuelo', () => {
  const d = datosVuelo({ telemetria: { ...TELEMETRIA_EJEMPLO, altitudM: 1234.4 }, velocidadVerticalMs: 48.26, balance: { cargaTotalWh: 380, capacidadTotalWh: 500 }, hoja: hojaConEmpuje });

  it('altitud en m, velocidad vertical en m/s, empuje/peso en ×; cada una con unidad y qué la mueve', () => {
    expect(d.altitud).toMatchObject({ nombre: 'Altitud', unidad: 'm', valor: 1234.4 });
    expect(d.velocidadVertical).toMatchObject({ nombre: 'Velocidad vertical', unidad: 'm/s', valor: 48.26 });
    expect(d.empujePeso).toMatchObject({ nombre: 'Empuje / peso', unidad: '×', valor: 1.8, estimada: true });
    for (const c of [d.altitud, d.velocidadVertical, d.empujePeso, d.energia.cifra]) {
      expect(c.unidad.length).toBeGreaterThan(0);
      expect(c.queLaMueve.length).toBeGreaterThan(20);
    }
  });

  it('el HTML trae las cuatro cifras con su unidad y su «qué la mueve» (en el title)', () => {
    const html = htmlHudVuelo(d);
    expect(html).toContain('Altitud');
    expect(html).toContain('1.234');
    expect(html).toMatch(/bl-cifra__unidad">m</);
    expect(html).toContain('48,3');
    expect(html).toMatch(/bl-cifra__unidad">m\/s</);
    expect(html).toContain('1,80');
    expect(html).toMatch(/bl-cifra__unidad">×</);
    expect(html).toContain(d.altitud.queLaMueve);
    expect(html).toContain(d.energia.cifra.queLaMueve);
  });

  it('la barra de energía: 380 de 500 Wh es 76 %, en Wh y en %, con role=meter', () => {
    expect(d.energia.fraccion).toBeCloseTo(0.76, 5);
    expect(d.energia.baja).toBe(false);
    const html = htmlHudVuelo(d);
    expect(html).toContain('380');
    expect(html).toMatch(/bl-cifra__unidad">Wh</);
    expect(html).toContain('76');
    expect(html).toMatch(/bl-cifra__unidad">%</);
    expect(html).toContain('role="meter"');
    expect(html).toContain('aria-valuenow="76"');
    expect(html).toContain('style="width:76%"');
  });

  it('energía baja (10 % o menos) cambia de clase; vacía es 0 %', () => {
    const baja = datosVuelo({ telemetria: { altitudM: 10 }, velocidadVerticalMs: 0, balance: { cargaTotalWh: 500 * UMBRAL_ENERGIA_BAJA, capacidadTotalWh: 500 }, hoja: hojaConEmpuje });
    expect(baja.energia.baja).toBe(true);
    expect(htmlHudVuelo(baja)).toContain('bl-vuelo__energia--baja');
    const vacia = datosVuelo({ telemetria: { altitudM: 10 }, velocidadVerticalMs: 0, balance: { cargaTotalWh: 0, capacidadTotalWh: 500 }, hoja: hojaConEmpuje });
    expect(vacia.energia.fraccion).toBe(0);
    expect(htmlHudVuelo(vacia)).toContain('aria-valuenow="0"');
  });

  it('sin baterías la energía sale «—» con su motivo, nunca 0 %', () => {
    const sin = datosVuelo({ telemetria: { altitudM: 0 }, velocidadVerticalMs: 0, balance: { cargaTotalWh: 0, capacidadTotalWh: 0 }, hoja: hojaConEmpuje });
    expect(sin.energia.cifra.valor).toBeNull();
    expect(sin.energia.fraccion).toBeNull();
    const html = htmlHudVuelo(sin);
    expect(html).toContain('—');
    expect(html).toContain('no hay baterías');
    expect(html).not.toContain(' 0 <span class="bl-cifra__unidad">%');
  });

  it('empuje/peso sin empuje sale «—» con motivo, no 0', () => {
    const sin = datosVuelo({ telemetria: { altitudM: 0 }, velocidadVerticalMs: 0, balance: BALANCE_EJEMPLO, hoja: { empujePeso: HOJA_EJEMPLO.empujePeso } });
    expect(sin.empujePeso.valor).toBeNull();
    expect(sin.empujePeso.motivo).toBe('no hay empuje');
    expect(htmlCifra(sin.empujePeso)).toContain('no hay empuje');
  });

  it('un temblor de velocidad vertical de menos de 0,05 m/s es 0, no «-0,0»', () => {
    const cero = datosVuelo({ telemetria: { altitudM: 5 }, velocidadVerticalMs: -0.03, balance: BALANCE_EJEMPLO, hoja: hojaConEmpuje });
    expect(cero.velocidadVertical.valor).toBe(0);
  });

  it('en el teléfono el HUD usa nombres cortos y deja el largo en el title', () => {
    const html = htmlHudVuelo(d);
    expect(html).toContain('bl-cifra__nombre--corto');
    expect(html).toContain('Vel. vertical');
    expect(html).toContain('title="Velocidad vertical. ');
    expect(nombreCorto('Empuje / peso')).toBe('Empuje/peso');
  });
});

describe('velocidad vertical a partir de la altitud de la telemetría', () => {
  it('subiendo a 50 m/s la cifra converge a +50; cayendo, a −30', () => {
    const s = new SeguidorVertical();
    let alt = 0;
    let t = 0;
    s.actualizar(alt, t);
    for (let i = 0; i < 60; i++) {
      t += 100;
      alt += 5;
      s.actualizar(alt, t);
    }
    expect(s.velocidadMs).toBeCloseTo(50, 0);
    for (let i = 0; i < 60; i++) {
      t += 100;
      alt -= 3;
      s.actualizar(alt, t);
    }
    expect(s.velocidadMs).toBeCloseTo(-30, 0);
  });

  it('parado, 0; y un salto imposible (reaparecer en el inicio) la reinicia en 0 en vez de mostrar −20 000 m/s', () => {
    const s = new SeguidorVertical();
    s.actualizar(5000, 0);
    s.actualizar(5000, 100);
    expect(s.velocidadMs).toBe(0);
    expect(s.actualizar(0, 200)).toBe(0);
  });

  it('con relojes iguales o hacia atrás no divide por cero', () => {
    const s = new SeguidorVertical();
    s.actualizar(10, 100);
    expect(Number.isFinite(s.actualizar(20, 100))).toBe(true);
    expect(Number.isFinite(s.actualizar(20, 50))).toBe(true);
  });
});
