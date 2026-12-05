// BL-T7-CONTRATOS: capa de aire (criterio 4 de F7): centro de presión, sustentación y arrastre del avión de ejemplo, hechos a mano y contra la física.
import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { cargarCatalogo } from '../../../src/catalogo';
import { datosDeAleta } from '../../../src/fisica/aletas';
import type { Vec3 } from '../../../src/contratos/comunes';
import {
  centroDePresion,
  descomponerAire,
  erroresCapaAire,
  esFuerzaAerodinamica,
  LINEAS_AIRE_MIN,
  LINEAS_AIRE_POR_DEFECTO,
} from '../../../src/contratos/vistas';
import {
  AVION_EJEMPLO,
  CAPA_AIRE_AVION_EJEMPLO,
  CAPA_AIRE_QUIETO_EJEMPLO,
  CAPA_AIRE_RECORTADA_EJEMPLO,
  FUERZAS_AIRE_AVION_EJEMPLO,
  VELOCIDAD_AVION_MS,
} from '../../../src/contratos/ejemplos';

const RHO = 1.225;
const cerca = (a: number, b: number, rel = 0.01) => expect(Math.abs(a - b)).toBeLessThanOrEqual(Math.max(rel * Math.abs(b), 1e-6));

describe('capa de aire: forma', () => {
  it('los ejemplos pasan su validador', () => {
    expect(erroresCapaAire(CAPA_AIRE_AVION_EJEMPLO)).toEqual([]);
    expect(erroresCapaAire(CAPA_AIRE_QUIETO_EJEMPLO)).toEqual([]);
    expect(erroresCapaAire(CAPA_AIRE_RECORTADA_EJEMPLO)).toEqual([]);
  });

  it('las líneas por defecto y el mínimo son enteros con mínimo < por defecto', () => {
    expect(Number.isInteger(LINEAS_AIRE_MIN) && Number.isInteger(LINEAS_AIRE_POR_DEFECTO)).toBe(true);
    expect(LINEAS_AIRE_MIN).toBeGreaterThan(0);
    expect(LINEAS_AIRE_MIN).toBeLessThan(LINEAS_AIRE_POR_DEFECTO);
  });

  it('el validador marca: sin centro y sin motivo, más líneas que las pedidas, menos líneas sin decirlo, desvío fuera de 0–1', () => {
    expect(erroresCapaAire({ ...CAPA_AIRE_QUIETO_EJEMPLO, motivo: undefined }).length).toBeGreaterThan(0);
    expect(erroresCapaAire({ ...CAPA_AIRE_RECORTADA_EJEMPLO, lineasPedidas: 3 }).length).toBeGreaterThan(0);
    expect(erroresCapaAire({ ...CAPA_AIRE_RECORTADA_EJEMPLO, motivoLineas: undefined }).length).toBeGreaterThan(0);
    const torcida = { ...CAPA_AIRE_RECORTADA_EJEMPLO, lineas: CAPA_AIRE_RECORTADA_EJEMPLO.lineas.map((l) => ({ ...l, desvio: 2 })) };
    expect(erroresCapaAire(torcida).length).toBeGreaterThan(0);
  });
});

describe('avión de dos alas y aleta a 100 km/h', () => {
  it('las fuerzas hechas a mano son las de la física de las aletas (±1 %)', () => {
    const cat = cargarCatalogo();
    const v = new Vector3(...VELOCIDAD_AVION_MS);
    const rapidez = v.length();
    for (const p of AVION_EJEMPLO.piezas.filter((p) => p.tipo === 'aleta')) {
      const a = datosDeAleta(cat.obtener(p.tipo)!, p)!;
      const n = a.normalLocal.clone().normalize();
      // La misma fórmula que `aplicarAletasTierra` (src/fisica/simulacion.ts): normal y de canto.
      const f = n.multiplyScalar(-0.5 * RHO * a.cn * a.areaM2 * rapidez * v.dot(a.normalLocal.clone().normalize())).add(v.clone().multiplyScalar(-0.5 * RHO * a.cdCanto * a.areaM2 * rapidez));
      const ejemplo = FUERZAS_AIRE_AVION_EJEMPLO.find((x) => x.pieza === p.uid)!;
      expect(ejemplo.punto).toEqual(p.posicion);
      for (let i = 0; i < 3; i++) cerca(ejemplo.fuerza[i]!, f.getComponent(i));
    }
  });

  it('el centro de presión es Σ|F|·p ÷ Σ|F| de las fuerzas de aire, a menos de 0,05 m del calculado a mano', () => {
    const aire = FUERZAS_AIRE_AVION_EJEMPLO.filter(esFuerzaAerodinamica);
    expect(aire).toHaveLength(FUERZAS_AIRE_AVION_EJEMPLO.length);
    const cp = centroDePresion(aire)!;
    const esperado = CAPA_AIRE_AVION_EJEMPLO.centroPresion!;
    expect(Math.hypot(cp[0] - esperado[0], cp[1] - esperado[1], cp[2] - esperado[2])).toBeLessThan(0.05);
    expect(Math.hypot(cp[0] - esperado[0], cp[1] - esperado[1], cp[2] - esperado[2])).toBeLessThan(0.002);
  });

  it('sustentación y arrastre salen de descomponer la suma según el viento (±1 %)', () => {
    const r = descomponerAire(FUERZAS_AIRE_AVION_EJEMPLO, VELOCIDAD_AVION_MS);
    cerca(r.sustentacionN, CAPA_AIRE_AVION_EJEMPLO.sustentacionN);
    cerca(r.arrastreN, CAPA_AIRE_AVION_EJEMPLO.arrastreN);
  });
});

describe('fórmulas del aire', () => {
  it('con fuerzas paralelas, el centro de presión es el punto de aplicación de la suma (mismo momento)', () => {
    const fuerzas: { fuerza: Vec3; punto: Vec3 }[] = [
      { fuerza: [0, 30, 0], punto: [0, 0, 1] },
      { fuerza: [0, 10, 0], punto: [0, 0, -1] },
    ];
    const cp = centroDePresion(fuerzas)!;
    expect(cp[2]).toBeCloseTo(0.5, 9);
    // Momento alrededor de X: Σ z·Fy = (ΣFy)·z_cp.
    expect(40 * cp[2]).toBeCloseTo(30 * 1 + 10 * -1, 9);
  });

  it('sin fuerza (o sin velocidad) no hay centro de presión y la descomposición da 0', () => {
    expect(centroDePresion([])).toBeNull();
    expect(centroDePresion([{ fuerza: [0, 0, 0], punto: [1, 2, 3] }])).toBeNull();
    expect(descomponerAire([{ fuerza: [0, 10, -5] }], [0, 0, 0])).toEqual({ sustentacionN: 0, arrastreN: 0 });
  });

  it('un alerón da sustentación negativa; un cohete subiendo usa Z como eje de sustentación', () => {
    expect(descomponerAire([{ fuerza: [0, -50, -10] }], [0, 0, 20]).sustentacionN).toBeCloseTo(-50, 9);
    const cohete = descomponerAire([{ fuerza: [0, -30, 4] }], [0, 100, 0]);
    expect(cohete.arrastreN).toBeCloseTo(30, 9);
    expect(cohete.sustentacionN).toBeCloseTo(4, 9);
  });
});
