// Cierre F3 tanda 2 (D-34, como D-27 y D-33): `parRueda` y `aceleracion` son claves del contrato `stats` y la hoja las trae.
import { describe, expect, it } from 'vitest';
import { HOJA_EJEMPLO } from '../../../src/contratos/ejemplos/stats';
import { CLAVES_STAT } from '../../../src/contratos/stats';
import { camionDeReferencia } from '../../../src/mundo/camion-referencia';
import { calcularHoja, diferenciaGrafos } from '../../../src/stats/calculo';
import { CLAVES_TREN, cifrasTren } from '../../../src/stats/tren';
import { CLAVES_DE_TREN, clavesDelPanel, CLAVES_SOLO_CON_VALOR } from '../../../src/ui/claves-panel';
import { carroDeFilas } from '../carro/ayudas';
import { def } from '../tren/ayudas';

describe('contrato stats con las dos cifras del tren motriz', () => {
  it('CLAVES_STAT suma las claves de src/stats/tren.ts al final, sin quitar ninguna, y el ejemplo las trae', () => {
    for (const k of CLAVES_TREN) expect(CLAVES_STAT).toContain(k);
    expect(CLAVES_STAT.slice(0, 20)).toEqual([
      'masa', 'centroMasaAltura', 'potencia', 'empuje', 'empujePeso', 'balanceEnergia', 'autonomia', 'velocidadMax', 'sustentacion', 'distanciaFrenado', 'radioGiro', 'tiempoEmpuje', 'altitudMax',
      'cilindrada', 'parMotor', 'potenciaMotor', 'rpmMotor', 'consumoMotor', 'combustibleRestante', 'autonomiaCombustible',
    ]);
    expect([...CLAVES_DE_TREN]).toEqual([...CLAVES_TREN]);
    expect(Object.keys(HOJA_EJEMPLO).sort()).toEqual([...CLAVES_STAT].sort());
    expect(HOJA_EJEMPLO.parRueda.unidad).toBe('N·m');
    expect(HOJA_EJEMPLO.aceleracion.unidad).toBe('s');
  });

  it('con el camión de dos motores la hoja trae las dos con valor, unidad y qué las mueve, iguales a las de `cifrasTren`', () => {
    const g = camionDeReferencia({ motores: 2 });
    const h = calcularHoja(g, def);
    const t = cifrasTren(g, def);
    for (const k of CLAVES_TREN) {
      expect(h[k].clave).toBe(k);
      expect(h[k].valor, k).not.toBeNull();
      expect(h[k].valor).toBe(t[k].valor);
      expect(h[k].unidad.trim()).not.toBe('');
      expect(h[k].queLaMueve.length).toBeGreaterThan(10);
    }
    expect(Object.keys(h).sort()).toEqual([...CLAVES_STAT].sort());
  });

  it('sin motor de cilindros salen «—» con su motivo, nunca 0, y el panel no las lista', () => {
    const h = calcularHoja(carroDeFilas(5), def);
    for (const k of CLAVES_TREN) {
      expect(h[k].valor, k).toBeNull();
      expect(h[k].motivo, k).toBeTruthy();
    }
    expect(clavesDelPanel(false, false).some((k) => CLAVES_TREN.includes(k as never))).toBe(false);
    expect(clavesDelPanel(true, true)).toEqual(CLAVES_STAT.filter((k) => !CLAVES_SOLO_CON_VALOR.includes(k)));
  });

  it('la vista previa compara las cifras del tren: al pasar de uno a dos motores el par en rueda sube y el tiempo de 0 a 30 km/h baja', () => {
    const d = diferenciaGrafos(camionDeReferencia({ motores: 1 }), camionDeReferencia({ motores: 2 }), def);
    const par = d.cambios.find((c) => c.clave === 'parRueda')!;
    const acel = d.cambios.find((c) => c.clave === 'aceleracion')!;
    expect(par.sentido).toBe('sube');
    expect(par.esMejor).toBe(true);
    expect(acel.sentido).toBe('baja');
    expect(acel.esMejor).toBe(true);
  });
});
