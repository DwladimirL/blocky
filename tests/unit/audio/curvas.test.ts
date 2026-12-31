import { describe, expect, it } from 'vitest';
import {
  CLAVE_PREFERENCIA,
  IMPULSO_MAX_NS,
  IMPULSO_MIN_NS,
  RPM_RALENTI,
  RPM_TOPE,
  frecuenciaMotorHz,
  guardarPreferencia,
  impulsoDeFrenazo,
  leerPreferencia,
  ritmoCintaHz,
  ruidoPorCarga,
  tonoGolpeHz,
  tonoVientoHz,
  volumenCinta,
  volumenGolpe,
  volumenMotor,
  volumenViento,
} from '../../../src/audio/curvas';

describe('rpm → frecuencia del motor', () => {
  it('4 cilindros a 3 000 rpm encienden a 100 Hz (4 tiempos: rpm/60 × n/2)', () => {
    expect(frecuenciaMotorHz(3000, 4)).toBeCloseTo(100, 9);
  });
  it('sube lineal con las rpm y con los cilindros', () => {
    expect(frecuenciaMotorHz(6000, 4)).toBeCloseTo(2 * frecuenciaMotorHz(3000, 4), 9);
    expect(frecuenciaMotorHz(3000, 8)).toBeCloseTo(2 * frecuenciaMotorHz(3000, 4), 9);
    expect(frecuenciaMotorHz(3000, 1)).toBeCloseTo(25, 9);
  });
  it('no baja del ralentí ni pasa del tope; un no-número vale ralentí', () => {
    expect(frecuenciaMotorHz(0, 4)).toBeCloseTo((RPM_RALENTI / 60) * 2, 9);
    expect(frecuenciaMotorHz(-500, 4)).toBe(frecuenciaMotorHz(0, 4));
    expect(frecuenciaMotorHz(1e6, 4)).toBeCloseTo((RPM_TOPE / 60) * 2, 9);
    expect(frecuenciaMotorHz(Number.NaN, 4)).toBe(frecuenciaMotorHz(0, 4));
  });
  it('eléctrico (0 cilindros): zumbido de 4 pulsos por vuelta, parado callado en 0 Hz', () => {
    expect(frecuenciaMotorHz(3000, 0)).toBeCloseTo(200, 9);
    expect(frecuenciaMotorHz(0, 0)).toBe(0);
  });
  it('el ruido y el volumen suben con la carga', () => {
    expect(ruidoPorCarga(0, 800)).toBeCloseTo(0.08, 9);
    expect(ruidoPorCarga(1, 6000)).toBe(1);
    expect(ruidoPorCarga(0.5, 3000)).toBeGreaterThan(ruidoPorCarga(0.2, 3000));
    expect(ruidoPorCarga(-1, 3000)).toBe(ruidoPorCarga(1, 3000));
    expect(volumenMotor(6000, 1)).toBe(1);
    expect(volumenMotor(800, 0)).toBeLessThan(volumenMotor(3000, 0.5));
  });
});

describe('impulso → volumen del golpe', () => {
  it('callado por debajo del mínimo y al máximo desde el tope', () => {
    expect(volumenGolpe(0)).toBe(0);
    expect(volumenGolpe(IMPULSO_MIN_NS)).toBe(0);
    expect(volumenGolpe(Number.NaN)).toBe(0);
    expect(volumenGolpe(IMPULSO_MAX_NS)).toBe(1);
    expect(volumenGolpe(1e9)).toBe(1);
  });
  it('logarítmico: la media geométrica de los extremos suena a la mitad', () => {
    expect(volumenGolpe(Math.sqrt(IMPULSO_MIN_NS * IMPULSO_MAX_NS))).toBeCloseTo(0.5, 9);
    expect(volumenGolpe(1000)).toBeGreaterThan(volumenGolpe(500));
  });
  it('más fuerte suena más grave', () => {
    expect(tonoGolpeHz(IMPULSO_MAX_NS)).toBeCloseTo(140, 9);
    expect(tonoGolpeHz(0)).toBe(900);
  });
  it('el impulso del frenazo es masa × velocidad perdida, solo si es brusco (≥ 25 m/s²)', () => {
    // 1 000 kg que pasan de 10 a 5 m/s en 1/60 s (300 m/s²): 5 000 N·s.
    expect(impulsoDeFrenazo(1000, 10, 5, 1 / 60)).toBeCloseTo(5000, 6);
    // Un frenazo de 1 g (≈ 0,16 m/s por cuadro) no es golpe.
    expect(impulsoDeFrenazo(1000, 10, 10 - 9.8 / 60, 1 / 60)).toBe(0);
    // Acelerar no es golpe; sin masa o sin tiempo, tampoco.
    expect(impulsoDeFrenazo(1000, 5, 10, 1 / 60)).toBe(0);
    expect(impulsoDeFrenazo(0, 10, 0, 1 / 60)).toBe(0);
    expect(impulsoDeFrenazo(1000, 10, 0, 0)).toBe(0);
  });
});

describe('viento y cinta', () => {
  it('el viento empieza a 5 m/s, crece al cuadrado y topa a 40 m/s', () => {
    expect(volumenViento(4)).toBe(0);
    expect(volumenViento(40)).toBe(1);
    expect(volumenViento(22.5)).toBeCloseTo(0.25, 9);
    expect(volumenViento(-40)).toBe(1);
    expect(tonoVientoHz(0)).toBe(300);
    expect(tonoVientoHz(40)).toBe(2300);
  });
  it('la cinta suena con su lona y traquetea 4 veces por m/s', () => {
    expect(volumenCinta(0)).toBe(0);
    expect(volumenCinta(1.5)).toBeCloseTo(0.5, 9);
    expect(volumenCinta(9)).toBe(1);
    expect(ritmoCintaHz(2)).toBe(8);
    expect(ritmoCintaHz(0)).toBe(2);
  });
});

describe('preferencia guardada', () => {
  const almacen = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
  };
  it('por defecto: en silencio, volumen 70 %', () => {
    expect(leerPreferencia(null)).toEqual({ volumen: 0.7, silencio: true, viento: false });
    expect(leerPreferencia(almacen())).toEqual({ volumen: 0.7, silencio: true, viento: false });
  });
  it('guarda y lee volumen y silencio, acotando el volumen', () => {
    const a = almacen();
    guardarPreferencia(a, { volumen: 1.7, silencio: false, viento: true });
    expect(JSON.parse(a.m.get(CLAVE_PREFERENCIA)!)).toEqual({ volumen: 1, silencio: false, viento: true });
    expect(leerPreferencia(a)).toEqual({ volumen: 1, silencio: false, viento: true });
  });
  it('un valor mal escrito o un almacén que falla vuelven al defecto sin romper', () => {
    const a = almacen();
    a.m.set(CLAVE_PREFERENCIA, '{no es json');
    expect(leerPreferencia(a)).toEqual({ volumen: 0.7, silencio: true, viento: false });
    const roto = { getItem: () => { throw new Error('bloqueado'); }, setItem: () => { throw new Error('lleno'); } };
    expect(leerPreferencia(roto)).toEqual({ volumen: 0.7, silencio: true, viento: false });
    expect(() => guardarPreferencia(roto, { volumen: 0.5, silencio: false, viento: false })).not.toThrow();
  });
});
