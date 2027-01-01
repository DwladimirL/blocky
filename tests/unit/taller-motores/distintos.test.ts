// Taller de motores (F21): que cada motor suene distinto de los demás y que cada pieza se oiga. Compara el timbre en bandas de un tercio de octava, sin contar el volumen.
import { describe, expect, it } from 'vitest';
import { configSonido } from '../../../src/taller-motores/a-sonido';
import { calcular } from '../../../src/taller-motores/calculo';
import { MEZCLAS, PERILLAS_NORMALES, caracterDe, mezclaDe } from '../../../src/taller-motores/caracter';
import { DE_FABRICA, normalizar, type ConfigMotor } from '../../../src/taller-motores/modelo';
import { EN_SILENCIO, Sintetizador } from '../../../src/taller-motores/sintesis';

const FS = 24000;
const N = 16384;
const de = (id: string) => normalizar(DE_FABRICA.find((f) => f.id === id)!.config);

/** Potencia por frecuencia (transformada rápida de Fourier, con ventana de Hann). */
function espectro(x: Float32Array): Float64Array {
  const re = new Float64Array(N);
  const im = new Float64Array(N);
  for (let i = 0, j = 0; i < N; i++) {
    re[j] = x[i]! * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
    let b = N >> 1;
    while (j & b) [j, b] = [j ^ b, b >> 1];
    j |= b;
  }
  for (let m = 2; m <= N; m *= 2)
    for (let k = 0; k < m / 2; k++) {
      const [c, s] = [Math.cos((2 * Math.PI * k) / m), -Math.sin((2 * Math.PI * k) / m)];
      for (let i = k; i < N; i += m) {
        const q = i + m / 2;
        const [a, b] = [re[q]! * c - im[q]! * s, re[q]! * s + im[q]! * c];
        [re[q], im[q]] = [re[i]! - a, im[i]! - b];
        [re[i], im[i]] = [re[i]! + a, im[i]! + b];
      }
    }
  return re.map((v, i) => v * v + im[i]! ** 2);
}

/** El timbre a una fracción del corte: 24 bandas de un tercio de octava, en dB contra el total. */
function timbre(c: ConfigMotor, parte: number): number[] {
  const s = new Sintetizador(FS);
  s.configurar(configSonido(c, calcular(c), PERILLAS_NORMALES));
  const rpm = c.rpmCorte * parte;
  const [x, y] = [new Float32Array(FS * 1.5), new Float32Array(128)];
  for (let i = 0; i + 128 <= x.length; i += 128) {
    s.fijar({ ...EN_SILENCIO, rpm, grados: ((i + 128) * rpm * 6) / FS, encendido: true, gas: 1, carga: 1 });
    s.procesar(x.subarray(i, i + 128), y);
  }
  const e = espectro(x.subarray(x.length - N - 128, x.length - 128));
  const bandas = Array.from({ length: 24 }, (_, k) => {
    const hz = 45 * 2 ** (k / 3);
    let suma = 1e-9;
    for (let i = Math.ceil((hz * N) / FS / 2 ** (1 / 6)); i < (hz * N * 2 ** (1 / 6)) / FS; i++) suma += e[i]!;
    return suma;
  });
  const total = bandas.reduce((a, b) => a + b, 0);
  return bandas.map((b) => Math.max(-45, 10 * Math.log10(b / total)));
}
const huella = (c: ConfigMotor) => [0.45, 0.9].map((p) => timbre(c, p));
const separa = (a: number[][], b: number[][]) => a.reduce((s, v, i) => s + Math.sqrt(v.reduce((q, x, k) => q + (x - b[i]![k]!) ** 2, 0) / v.length), 0) / a.length;

it('con las piezas con las que se afinó, el V8 queda como estaba', () => {
  const p = caracterDe(de('v8-cruzado'));
  for (const [k, v] of Object.entries(MEZCLAS.cavernoso.caracter)) if (k !== 'compensa') expect(Math.abs((p[k as keyof typeof p] as number) - v), k).toBeLessThan(0.02 * Math.max(1, Math.abs(v)));
  for (const k of ['vozGolpe', 'vozTubo', 'vozFilo'] as const) expect(p[k], k).toBeCloseTo(1, 2);
});

it('un V8 de cigüeñal cruzado ruge aunque pase de 8000; el plano chilla', () => {
  expect(mezclaDe(de('v8-ovalo'))).not.toBe('agudo');
  expect(mezclaDe(de('v8-plano'))).toBe('agudo');
});

describe('cada pieza se oye', () => {
  const base = de('v8-cruzado');
  const suya = huella(base);
  const cambios: Record<string, Partial<ConfigMotor>> = {
    'carrera larga': { diametroMm: base.diametroMm * 0.88, carreraMm: base.carreraMm * 1.29 },
    'carrera corta': { diametroMm: base.diametroMm * 1.12, carreraMm: base.carreraMm * 0.8 },
    'poca compresión': { compresion: 8 },
    'dos válvulas': { valvulas: 2 },
    'escape de boca ancha': { escapeDiametroMm: 120 },
    'escape de boca chica': { escapeDiametroMm: 45 },
    'escape corto': { escapeLargoM: 1 },
    'lados separados': { cruce: 'separados' },
    'tubos disparejos': { tubosParejos: false },
  };
  for (const [nombre, cambio] of Object.entries(cambios)) it(nombre, () => expect(separa(suya, huella(normalizar({ ...base, ...cambio })))).toBeGreaterThan(1));
});

it('los que más se confundían ya se distinguen', () => {
  const guardada = new Map<string, number[][]>();
  const h = (id: string) => guardada.get(id) ?? guardada.set(id, huella(de(id))).get(id)!;
  for (const [a, b] of [['opuestos', 'triangulo'], ['radial', 'doble-estrella'], ['boxer', 'cuatro-electrico'], ['v24', 'h16'], ['h16', 'triangulo-chico'], ['v8-plano', 'v8-ovalo'], ['v8-plano', 'dragster'], ['v8-plano', 'cuatro-rotores'], ['v8-cruzado', 'v8-biturbo'], ['v8-cruzado', 'v8-chico'], ['v8-biturbo', 'v8-chico']] as const)
    expect.soft(separa(h(a), h(b)), `${a} y ${b}`).toBeGreaterThan(4);
});
