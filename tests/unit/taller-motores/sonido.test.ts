// Taller de motores (F21): lo que se puede medir del sonido sin oírlo (criterios 4 y 9 de la fase).
import { describe, expect, it } from 'vitest';
import { configSonido } from '../../../src/taller-motores/a-sonido';
import { calcular } from '../../../src/taller-motores/calculo';
import { Marcha } from '../../../src/taller-motores/marcha';
import { DE_FABRICA, motorBase, type ConfigMotor } from '../../../src/taller-motores/modelo';
import { PERILLAS_NORMALES } from '../../../src/taller-motores/caracter';
import { Limitador } from '../../../src/taller-motores/filtros';
import { Sensacion } from '../../../src/taller-motores/sensacion';
import { EN_SILENCIO, Sintetizador, type ConfigSonido, type EstadoSonido } from '../../../src/taller-motores/sintesis';

const FS = 48000;
const BLOQUE = 128;

const aFondo = (rpm: number): EstadoSonido => ({ ...EN_SILENCIO, rpm, gas: 1, carga: 1, encendido: true });
const deMotor = (c: ConfigMotor) => configSonido(c, calcular(c), PERILLAS_NORMALES);

/** El canal izquierdo a vueltas fijas y a fondo, ya asentado. */
function sostenido(cfg: ConfigSonido, rpm: number, segundos: number): Float32Array {
  const s = new Sintetizador(FS);
  s.configurar(cfg);
  const L = new Float32Array(BLOQUE);
  const R = new Float32Array(BLOQUE);
  const salta = Math.ceil(FS / BLOQUE);
  const n = Math.floor((segundos * FS) / BLOQUE);
  const out = new Float32Array(n * BLOQUE);
  for (let i = -salta; i < n; i++) {
    s.fijar(aFondo(rpm));
    s.procesar(L, R);
    if (i >= 0) out.set(L, i * BLOQUE);
  }
  return out;
}

/** Energía cerca de una frecuencia (Goertzel con ventana de Hann). */
function energia(x: Float32Array, hz: number): number {
  let re = 0;
  let im = 0;
  const w = (2 * Math.PI * hz) / FS;
  for (let i = 0; i < x.length; i++) {
    const v = x[i]! * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / x.length));
    re += v * Math.cos(w * i);
    im += v * Math.sin(w * i);
  }
  return (re * re + im * im) / x.length ** 2;
}

describe('sonido', () => {
  it('la nota de encendido sale en su frecuencia (±2 %)', () => {
    for (const id of ['v8-plano', 'v10', 'l4-turbo']) {
      const c = DE_FABRICA.find((m) => m.id === id)!.config;
      const rpm = c.rpmCorte * 0.5;
      const nota = (rpm / 60) * (c.cilindros / 2);
      const x = sostenido(deMotor(c), rpm, 2);
      let mejor = 0;
      let tope = -1;
      for (let f = nota * 0.8; f <= nota * 1.2; f += nota * 0.005) {
        const e = energia(x, f);
        if (e > tope) [tope, mejor] = [e, f];
      }
      expect(Math.abs(mejor / nota - 1), id).toBeLessThan(0.02);
    }
  });

  it('cada bancada del V8 cruzado borbotea: sus medios órdenes suman 10 dB más que con el plano', () => {
    const medios = (c: ConfigMotor) => {
      const cfg = deMotor(c);
      // Sin los tonos ni los realces enganchados a esos órdenes: tiene que salir solo del encendido.
      const caracter = { ...cfg.caracter, desequilibrio: 0, oscANivel: 0, oscBNivel: 0, ordenADb: 0, ordenBDb: 0 };
      const x = sostenido({ ...cfg, caracter, cilindros: cfg.cilindros.filter((p) => p.bancada === 0) }, 3000, 3);
      return 10 * Math.log10([0.5, 1.5, 2.5].reduce((a, o) => a + energia(x, o * 50), 0));
    };
    expect(medios(motorBase()) - medios({ ...motorBase(), ciguenal: 'normal' })).toBeGreaterThan(10);
  });

  it('un V8 a fondo sostenido no llega al limitador', () => {
    const c = motorBase();
    for (const rpm of [3000, 5200, 7000]) {
      const s = new Sintetizador(FS);
      s.configurar(deMotor(c));
      const L = new Float32Array(BLOQUE);
      const R = new Float32Array(BLOQUE);
      let baja = 1;
      const n = FS / BLOQUE;
      for (let i = 0; i < 2 * n; i++) {
        s.fijar(aFondo(rpm));
        s.procesar(L, R);
        if (i < n) continue;
        baja = Math.min(baja, s.tope.ganancia);
      }
      expect(baja, `${rpm} rpm`).toBeGreaterThan(0.999);
    }
  });

  it('el limitador no deja pasar un pico diez veces más alto y no toca lo que cabe', () => {
    const t = new Limitador(FS);
    const L = new Float32Array(FS);
    for (let i = 0; i < FS; i++) L[i] = 0.5 * Math.sin(i * 0.05) + (i > 20000 && i < 20400 ? 9 * Math.sin(i * 0.3) : 0);
    const R = L.slice();
    const x = L.slice();
    for (let i = 0; i < FS; i++) t.paso(L, R, i);
    const espera = Math.round(FS * 0.003);
    expect(L.reduce((a, v) => Math.max(a, Math.abs(v)), 0)).toBeLessThanOrEqual(0.891);
    expect(L[10000]).toBeCloseTo(x[10000 - espera]!, 5);
  });

  it('la marcha que entra suena a metal que timbra: grave y medio, no a clic de ruido', () => {
    const s = new Sintetizador(FS);
    s.configurar(deMotor(motorBase()));
    const n = 188;
    const x = new Float32Array(n * BLOQUE);
    const R = new Float32Array(BLOQUE);
    for (let i = 0; i < n; i++) {
      if (i === 20) s.golpe({ tipo: 'dientes', fuerza: 0.9 });
      s.fijar(EN_SILENCIO);
      s.procesar(x.subarray(i * BLOQUE, (i + 1) * BLOQUE), R);
    }
    const banda = (a: number, b: number) => {
      let e = 0;
      for (let f = a; f < b; f += 20) e += energia(x, f);
      return e;
    };
    expect(banda(120, 1500)).toBeGreaterThan(10 * banda(1700, 4200));
    const nivel = (ms: number) => Math.hypot(...x.subarray(20 * BLOQUE + ms * 48, 20 * BLOQUE + (ms + 15) * 48));
    // Queda timbrando, pero se apaga antes de un cuarto de segundo.
    expect(nivel(45)).toBeGreaterThan(0.1 * nivel(0));
    expect(nivel(220)).toBeLessThan(0.02 * nivel(0));
  });

  it('ningún motor de fábrica satura ni da números rotos, y con 16 o más cilindros cuesta menos de medio núcleo', () => {
    for (const m of DE_FABRICA) {
      const k = new Marcha(m.config);
      const s = new Sintetizador(FS);
      const sensacion = new Sensacion();
      s.configurar(deMotor(m.config));
      const L = new Float32Array(BLOQUE);
      const R = new Float32Array(BLOQUE);
      let pico = 0;
      let malos = 0;
      let ms = 0;
      k.encender();
      for (let i = 0; i < (6 * FS) / BLOQUE; i++) {
        const t = (i * BLOQUE) / FS;
        k.gas = t > 2 && t < 4.5 ? 1 : 0;
        k.avanzar(BLOQUE / FS);
        for (const g of sensacion.avanzar(BLOQUE / FS, k, m.config, k.resultado, k.sacarSucesos())) s.golpe(g);
        s.fijar(sensacion.estado);
        const a = performance.now();
        s.procesar(L, R);
        ms += performance.now() - a;
        for (const v of [...L, ...R]) {
          if (!Number.isFinite(v)) malos++;
          pico = Math.max(pico, Math.abs(v));
        }
      }
      expect(malos, m.id).toBe(0);
      expect(pico, m.id).toBeGreaterThan(0.1);
      expect(pico, m.id).toBeLessThan(0.99);
      // Medido: 15 a 20 % en una máquina libre y 31 % en la del CI, que corre otras pruebas a la vez. El sonido se corta al pasar de 100 %.
      if (m.config.cilindros >= 16) expect(ms / 6000, m.id).toBeLessThan(0.5);
    }
  }, 60000);
});
