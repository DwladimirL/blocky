// BL-T3-MOTOR · materiales y `capacidad-carga` (D-31, D-17).
import { describe, expect, it } from 'vitest';
import { CATALOGO_BASE } from '../../../src/catalogo';
import { admiteMaterial, capacidadDePieza, capacidadDeSeccion, erroresDeMateriales, limiteDeCamino, masaConMaterialKg, masaDeVolumen, MATERIALES, material, seccionDePieza, usoDeCapacidad, volumenDePiezaM3 } from '../../../src/catalogo/materiales';
import { IDS_MATERIAL, validarCatalogo } from '../../../src/contratos/catalogo';

const pieza = (id: string) => CATALOGO_BASE.piezas.find((p) => p.id === id)!;

describe('materiales (D-31)', () => {
  it('la tabla trae madera, aluminio, acero y fibra con densidad y resistencia positivas, y es válida', () => {
    expect(MATERIALES.map((m) => m.id).sort()).toEqual([...IDS_MATERIAL].sort());
    expect(erroresDeMateriales()).toEqual([]);
    for (const m of MATERIALES) {
      expect(m.densidadKgM3).toBeGreaterThan(0);
      expect(m.resistenciaMPa).toBeGreaterThan(0);
    }
    expect(material('acero')!.densidadKgM3).toBe(7850);
    expect(material('madera')!.densidadKgM3).toBeLessThan(material('aluminio')!.densidadKgM3);
  });

  it('detecta una tabla con un material repetido, con una densidad que no es positiva o a la que le falta uno', () => {
    const mala = [...MATERIALES.slice(0, 3), { ...MATERIALES[0]!, densidadKgM3: 0 }];
    const errores = erroresDeMateriales(mala);
    expect(errores.some((e) => e.includes('repetido'))).toBe(true);
    expect(errores.some((e) => e.includes('densidad'))).toBe(true);
    expect(errores.some((e) => e.includes('falta'))).toBe(true);
  });

  it('la masa sale de volumen × densidad del material: 0,125 m³ de acero son 981,25 kg y de madera 75 kg', () => {
    expect(masaDeVolumen(0.125, 'acero')).toBeCloseTo(981.25, 6);
    expect(masaDeVolumen(0.125, 'madera')).toBeCloseTo(75, 6);
    const bloque = pieza('bloque');
    expect(volumenDePiezaM3(bloque)).toBeCloseTo(0.125, 9);
    expect(masaConMaterialKg(bloque, 'aluminio')).toBeCloseTo(0.125 * 2700, 6);
    // Con la escala del bloque doble en cada eje, el volumen se multiplica por 8.
    expect(masaConMaterialKg(bloque, 'aluminio', [2, 2, 2])).toBeCloseTo(8 * 0.125 * 2700, 6);
  });

  it('elegir un material más denso sube la masa; una pieza sin material no se calcula (null)', () => {
    const cono = pieza('cono');
    expect(masaConMaterialKg(cono, 'acero')!).toBeGreaterThan(masaConMaterialKg(cono, 'fibra')!);
    expect(masaConMaterialKg(cono, 'fibra')!).toBeGreaterThan(masaConMaterialKg(cono, 'madera')!);
    expect(masaConMaterialKg({ ...cono, material: undefined }, undefined)).toBeNull();
  });

  it('las piezas de estructura admiten los cuatro materiales; el catálogo con materiales sigue siendo válido', () => {
    for (const id of IDS_MATERIAL) {
      expect(admiteMaterial(pieza('bloque'), id)).toBe(true);
      expect(admiteMaterial(pieza('cono'), id)).toBe(true);
    }
    expect(admiteMaterial(pieza('rueda'), 'madera')).toBe(false);
    expect(validarCatalogo(CATALOGO_BASE).ok).toBe(true);
  });

  it('un material desconocido o un material por defecto fuera de los permitidos se rechaza con el id de la pieza', () => {
    const bloque = pieza('bloque');
    const r = validarCatalogo({ version: 1, piezas: [{ ...bloque, material: 'oro' as never }] });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errores.some((e) => e.piezaId === 'bloque' && e.motivo.includes('oro'))).toBe(true);
    const r2 = validarCatalogo({ version: 1, piezas: [{ ...bloque, material: 'acero', materialesPermitidos: ['madera'] }] });
    expect(r2.ok).toBe(false);
  });
});

describe('capacidad de par y de carga por material y sección (`capacidad-carga`)', () => {
  const redonda = { forma: 'redonda' as const, diametroM: 0.025 };

  it('acero de 25 mm de diámetro: ≈178 N·m de par y ≈5 t de carga', () => {
    const c = capacidadDeSeccion('acero', redonda);
    expect(c.parMaxNm).toBeCloseTo((0.58 * 400e6 * ((Math.PI * 0.025 ** 3) / 16)) / 4, 3);
    expect(c.parMaxNm).toBeGreaterThan(170);
    expect(c.parMaxNm).toBeLessThan(185);
    expect(c.cargaMaxKg).toBeCloseTo((400e6 * ((Math.PI * 0.025 ** 2) / 4)) / 4 / 9.80665, 2);
  });

  it('más resistencia o más sección, más capacidad: la fibra aguanta más que la madera y el doble de diámetro da 8 veces el par', () => {
    const m = capacidadDeSeccion('madera', redonda);
    const f = capacidadDeSeccion('fibra', redonda);
    expect(f.parMaxNm).toBeGreaterThan(m.parMaxNm);
    expect(f.cargaMaxKg / m.cargaMaxKg).toBeCloseTo(600 / 40, 6);
    const doble = capacidadDeSeccion('acero', { forma: 'redonda', diametroM: 0.05 });
    const simple = capacidadDeSeccion('acero', redonda);
    expect(doble.parMaxNm / simple.parMaxNm).toBeCloseTo(8, 6);
    expect(doble.cargaMaxKg / simple.cargaMaxKg).toBeCloseTo(4, 6);
  });

  it('una sección cuadrada de lado a da 0,208·a³ de módulo de torsión', () => {
    const a = 0.1;
    const c = capacidadDeSeccion('acero', { forma: 'rectangular', anchoM: a, altoM: a });
    expect(c.parMaxNm).toBeCloseTo((0.58 * 400e6 * (a ** 3 / 4.8)) / 4, 0);
  });

  it('una sección de 0 aguanta 0', () => {
    expect(capacidadDeSeccion('acero', { forma: 'redonda', diametroM: 0 })).toMatchObject({ parMaxNm: 0, cargaMaxKg: 0 });
  });

  it('cada pieza del catálogo con material tiene capacidad; una sin material sale null (—), no 0', () => {
    for (const p of CATALOGO_BASE.piezas) {
      const c = capacidadDePieza(p);
      expect(c, p.id).not.toBeNull();
      expect(c!.parMaxNm, p.id).toBeGreaterThan(0);
      expect(c!.cargaMaxKg, p.id).toBeGreaterThan(0);
    }
    expect(capacidadDePieza({ ...pieza('rueda'), material: undefined })).toBeNull();
  });

  it('la sección de una pieza es la cara perpendicular a su lado más largo, y crece con la escala', () => {
    const s = seccionDePieza(pieza('motor-electrico'));
    expect(s).toEqual({ forma: 'rectangular', anchoM: 0.4, altoM: 0.3 });
    const grande = capacidadDePieza(pieza('bloque'), 'acero', [2, 2, 2])!;
    const chico = capacidadDePieza(pieza('bloque'), 'acero')!;
    expect(grande.cargaMaxKg / chico.cargaMaxKg).toBeCloseTo(4, 6);
    expect(seccionDePieza(pieza('rueda'))).toEqual({ forma: 'redonda', diametroM: 0.7 });
  });

  it('una pieza de 100 N·m frente a un pedido de 500 N·m queda al 100 % y limita a 100', () => {
    const u = usoDeCapacidad(100, 500);
    expect(u.uso).toBe(1);
    expect(u.transmitido).toBe(100);
    expect(u.limitada).toBe(true);
    expect(u.exceso).toBe(5);
  });

  it('un pedido dentro del límite pasa entero y marca su fracción; con límite 0 no pasa nada', () => {
    const u = usoDeCapacidad(100, 25);
    expect(u).toMatchObject({ uso: 0.25, transmitido: 25, limitada: false, exceso: 0.25 });
    expect(usoDeCapacidad(100, -40).transmitido).toBe(40);
    expect(usoDeCapacidad(0, 10)).toMatchObject({ uso: 1, transmitido: 0, limitada: true, exceso: null });
    expect(usoDeCapacidad(0, 0)).toMatchObject({ uso: 0, limitada: false });
  });

  it('en un camino de piezas, limita la más débil: un eje de 100 N·m entre dos de 400 limita a 100', () => {
    expect(limiteDeCamino([400, 100, 400])).toBe(100);
    expect(usoDeCapacidad(limiteDeCamino([400, 100, 400]), 250).transmitido).toBe(100);
    expect(limiteDeCamino([])).toBe(Infinity);
  });

  it('el ejemplo del encargo: algo ligero de poca sección no mueve lo pesado, pero nada se rompe', () => {
    const delgada = capacidadDeSeccion('madera', { forma: 'redonda', diametroM: 0.01 });
    const uso = usoDeCapacidad(delgada.parMaxNm, 500);
    expect(delgada.parMaxNm).toBeLessThan(500);
    expect(uso.limitada).toBe(true);
    expect(uso.transmitido).toBeCloseTo(delgada.parMaxNm, 9);
  });
});
