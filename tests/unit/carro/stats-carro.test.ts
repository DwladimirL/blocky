// Cifras del carro en la hoja de stats: unidad, qué las mueve, «—» con motivo y sentido de los cambios.
import { describe, expect, it } from 'vitest';
import { MAX_STATS_POR_PIEZA, validarCatalogo } from '../../../src/contratos/catalogo';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { CATALOGO_BASE } from '../../../src/catalogo';
import { calcularHojaCarro, distanciaFrenadoM, radioGiroM } from '../../../src/stats/carro';
import { carroDeFilas, CARRO_EJEMPLO, def } from './ayudas';

const sinControl = (g: GrafoVehiculo, accion: 'frenar' | 'girar'): GrafoVehiculo => ({ ...g, controles: g.controles.filter((c) => c.accion !== accion) });
const sinRuedasTraseras = (g: GrafoVehiculo): GrafoVehiculo => {
  const quitar = new Set(['r3', 'r4']);
  return {
    ...g,
    piezas: g.piezas.filter((p) => !quitar.has(p.uid)),
    uniones: g.uniones.filter((u) => !quitar.has(u.a.pieza) && !quitar.has(u.b.pieza)),
    controles: g.controles.filter((c) => !quitar.has(c.pieza)),
  };
};
const conAgarre = (mu: number) => (t: string) => {
  const d = def(t);
  if (d?.categoria !== 'rueda') return d;
  return { ...d, stats: d.stats.map((s) => (s.clave === 'agarre' ? { ...s, valor: mu } : s)) };
};

describe('cifras del carro en la hoja de stats', () => {
  it('distancia de frenado y radio de giro llevan unidad, qué las sube o baja y se marcan como estimadas', () => {
    const h = calcularHojaCarro(carroDeFilas(5), def);
    for (const c of [h.distanciaFrenado, h.radioGiro]) {
      expect(c.unidad).toBe('m');
      expect(c.estimada).toBe(true);
      expect(c.queLaMueve.length).toBeGreaterThan(15);
      expect(c.mejorSi).toBe('baja');
      expect(c.valor).not.toBeNull();
      expect(c.valor!).toBeGreaterThan(0);
    }
    expect(h.distanciaFrenado.nombre).toMatch(/60 km\/h/);
    expect(h.radioGiro.nombre).toMatch(/10 km\/h/);
    // La hoja del contrato sigue completa.
    expect(h.velocidadMax.valor).not.toBeNull();
    expect(h.masa.unidad).toBe('kg');
  });

  it('sin freno, la distancia sale «—» con su motivo (nunca 0)', () => {
    const c = calcularHojaCarro(sinControl(carroDeFilas(5), 'frenar'), def).distanciaFrenado;
    expect(c.valor).toBeNull();
    expect(c.motivo).toMatch(/freno/);
  });

  it('sin ruedas delanteras que giren, el radio sale «—» con su motivo', () => {
    const c = calcularHojaCarro(sinControl(carroDeFilas(5), 'girar'), def).radioGiro;
    expect(c.valor).toBeNull();
    expect(c.motivo).toMatch(/delantera/);
  });

  it('sin ruedas traseras, el radio sale «—»: no hay distancia entre ejes', () => {
    const c = calcularHojaCarro(sinRuedasTraseras(carroDeFilas(5)), def).radioGiro;
    expect(c.valor).toBeNull();
    expect(c.motivo).toMatch(/traseras/);
  });

  it('menos agarre alarga la frenada; un carro más largo gira más abierto', () => {
    const normal = distanciaFrenadoM(carroDeFilas(5), def)!;
    const resbala = distanciaFrenadoM(carroDeFilas(5), conAgarre(0.5))!;
    expect(resbala).toBeGreaterThan(normal * 1.3);
    expect(radioGiroM(carroDeFilas(8), def).valor!).toBeGreaterThan(radioGiroM(carroDeFilas(5), def).valor!);
    expect(radioGiroM(carroDeFilas(5), def).valor!).toBeGreaterThan(radioGiroM(carroDeFilas(3), def).valor!);
  });

  it('el carro de ejemplo del contrato también da cifras finitas, o «—» con motivo', () => {
    const h = calcularHojaCarro(CARRO_EJEMPLO, def);
    for (const c of [h.distanciaFrenado, h.radioGiro]) {
      if (c.valor === null) expect(c.motivo).toBeTruthy();
      else expect(Number.isFinite(c.valor)).toBe(true);
    }
  });
});

describe('la rueda del catálogo', () => {
  const rueda = CATALOGO_BASE.piezas.find((p) => p.categoria === 'rueda')!;

  it('declara masa, puntos de unión y rigidez, recorrido y agarre con su unidad', () => {
    expect(rueda.masa).toBeDefined();
    expect(rueda.puntosUnion.length).toBeGreaterThan(0);
    const porClave = Object.fromEntries(rueda.stats.map((s) => [s.clave, s]));
    expect(porClave.rigidez?.unidad).toBe('N/m');
    expect(porClave.recorrido?.unidad).toBe('m');
    expect(porClave.agarre?.unidad).toBe('μ');
    expect(rueda.stats.length).toBeLessThanOrEqual(MAX_STATS_POR_PIEZA);
  });

  it('todas las piezas base declaran masa, puntos de unión y como mucho 3 stats, y el catálogo valida', () => {
    expect(validarCatalogo(CATALOGO_BASE).ok).toBe(true);
    for (const p of CATALOGO_BASE.piezas) {
      expect(p.masa, p.id).toBeDefined();
      expect(p.puntosUnion.length, p.id).toBeGreaterThan(0);
      expect(p.stats.length, p.id).toBeLessThanOrEqual(MAX_STATS_POR_PIEZA);
    }
  });
});
