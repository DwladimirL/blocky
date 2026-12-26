// Cierre F3 tanda 1 (D-33, como D-27 con las del cohete): las siete cifras del motor son claves del contrato `stats`.
import { describe, expect, it } from 'vitest';
import { cargarCatalogo, CATALOGO_BASE } from '../../../src/catalogo';
import { calcularMotorCilindros, CONFIGURACION_MOTOR_BASE, PIEZA_MOTOR_CILINDROS } from '../../../src/catalogo/motor';
import type { ConfiguracionMotorCilindros } from '../../../src/contratos/catalogo';
import { HOJA_EJEMPLO } from '../../../src/contratos/ejemplos/stats';
import { CLAVES_STAT } from '../../../src/contratos/stats';
import type { GrafoVehiculo, PiezaColocada } from '../../../src/contratos/vehiculo';
import { calcularHoja, diferenciaGrafos } from '../../../src/stats/calculo';
import { CLAVES_MOTOR } from '../../../src/stats/motor';
import { CLAVES_DE_MOTOR, clavesDelPanel, CLAVES_SOLO_CON_VALOR } from '../../../src/ui/claves-panel';
import { carroDeFilas } from '../carro/ayudas';
import { def as defBase } from '../cohete/ayudas';

const def = cargarCatalogo(CATALOGO_BASE).obtener;
const pieza = (uid: string, tipo: string, x: number, extra: Partial<PiezaColocada> = {}): PiezaColocada => ({ uid, tipo, posicion: [x, 0, 0], rotacion: [0, 0, 0], enGrilla: true, ...extra });
const conMotor = (motor?: ConfiguracionMotorCilindros): GrafoVehiculo => ({
  nombre: 'motor',
  piezas: [pieza('m1', 'motor-cilindros', 0, motor ? { motor } : {}), pieza('t1', 'tanque-combustible', 3)],
  uniones: [{ uid: 'u1', tipo: 'fija', a: { pieza: 'm1', punto: 'base' }, b: { pieza: 't1', punto: 'x-' } }],
  cables: [{ uid: 'c1', desde: 't1', hasta: 'm1' }],
  controles: [],
});

describe('contrato stats con las siete cifras del motor', () => {
  it('CLAVES_STAT suma las siete claves de src/stats/motor.ts sin quitar ninguna, y el ejemplo las trae', () => {
    expect(CLAVES_STAT.slice(0, 13)).toEqual([
      'masa', 'centroMasaAltura', 'potencia', 'empuje', 'empujePeso', 'balanceEnergia', 'autonomia', 'velocidadMax', 'sustentacion', 'distanciaFrenado', 'radioGiro', 'tiempoEmpuje', 'altitudMax',
    ]);
    for (const k of CLAVES_MOTOR) expect(CLAVES_STAT).toContain(k);
    expect([...CLAVES_DE_MOTOR]).toEqual([...CLAVES_MOTOR]);
    expect(Object.keys(HOJA_EJEMPLO).sort()).toEqual([...CLAVES_STAT].sort());
    expect(HOJA_EJEMPLO.parMotor.unidad).toBe('N·m');
    expect(HOJA_EJEMPLO.consumoMotor.unidad).toBe('L/h');
  });

  it('con un motor y un tanque cableado, la hoja trae las siete con valor, unidad y qué las mueve', () => {
    const h = calcularHoja(conMotor(), def);
    expect(Object.keys(h).sort()).toEqual([...CLAVES_STAT].sort());
    const r = calcularMotorCilindros(CONFIGURACION_MOTOR_BASE);
    for (const k of CLAVES_MOTOR) {
      expect(h[k].clave).toBe(k);
      expect(h[k].valor, k).not.toBeNull();
      expect(h[k].unidad.trim()).not.toBe('');
      expect(h[k].queLaMueve.length).toBeGreaterThan(10);
    }
    expect(h.parMotor.valor).toBe(r.parMaxNm);
  });

  it('la hoja usa el motor que guarda la pieza (D-33), no el de la definición', () => {
    const ancho: ConfiguracionMotorCilindros = { cilindros: CONFIGURACION_MOTOR_BASE.cilindros.map((c, i) => ({ ...c, posicionMm: 60 + i * 120, diametroMm: 100 })) };
    const base = calcularHoja(conMotor(), def).parMotor.valor!;
    const guardado = calcularHoja(conMotor(ancho), def).parMotor.valor!;
    expect(guardado).toBeCloseTo(calcularMotorCilindros(ancho).parMaxNm, 9);
    expect(guardado).toBeGreaterThan(base);
  });

  it('sin motor de cilindros salen «—» con su motivo, nunca 0, y el panel no las lista', () => {
    const g = carroDeFilas(5);
    const h = calcularHoja(g, defBase);
    for (const k of CLAVES_MOTOR) {
      expect(h[k].valor, k).toBeNull();
      expect(h[k].motivo, k).toBeTruthy();
    }
    expect(clavesDelPanel(false, false).some((k) => CLAVES_MOTOR.includes(k as never))).toBe(false);
    expect(clavesDelPanel(true, true)).toEqual(CLAVES_STAT.filter((k) => !CLAVES_SOLO_CON_VALOR.includes(k)));
    expect(clavesDelPanel(true)).toEqual(CLAVES_STAT.filter((k) => !CLAVES_SOLO_CON_VALOR.includes(k)));
  });

  it('la vista previa compara las cifras del motor: al sumar el motor aparecen', () => {
    const d = diferenciaGrafos(carroDeFilas(3), conMotor(), def);
    expect(d.cambios.find((c) => c.clave === 'parMotor')!.sentido).toBe('aparece');
  });
});
