// Con un OfflineAudioContext de verdad (en un navegador o donde exista): el motor suena en su frecuencia y un golpe fuerte suena más que uno suave.
// En Node no hay Web Audio: se salta (la misma comprobación se corrió en Chromium para la entrega de BL-MJ-3).
import { describe, expect, it } from 'vitest';
import { MotorSonoro, golpe } from '../../../src/audio/voces';
import { frecuenciaMotorHz } from '../../../src/audio/curvas';

const hay = typeof (globalThis as { OfflineAudioContext?: unknown }).OfflineAudioContext !== 'undefined';

/** Frecuencia dominante por autocorrelación entre `minHz` y `maxHz`. */
function frecuenciaDominante(d: Float32Array, sr: number, minHz: number, maxHz: number): number {
  let mejor = 0;
  let lag = 0;
  for (let l = Math.floor(sr / maxHz); l <= Math.ceil(sr / minHz); l++) {
    let s = 0;
    for (let i = 0; i + l < d.length; i++) s += d[i]! * d[i + l]!;
    if (s > mejor) [mejor, lag] = [s, l];
  }
  return sr / lag;
}

function pico(d: Float32Array): number {
  let m = 0;
  for (const x of d) m = Math.max(m, Math.abs(x));
  return m;
}

describe.skipIf(!hay)('audio con OfflineAudioContext', () => {
  it('4 cilindros a 3 000 rpm suenan cerca de 100 Hz (o su subarmónico de 50 Hz)', async () => {
    const ac = new OfflineAudioContext(1, 22050, 22050);
    const m = new MotorSonoro(ac, ac.destination);
    m.fijar(3000, 0, 4);
    const d = (await ac.startRendering()).getChannelData(0).slice(11025);
    const f = frecuenciaDominante(d, 22050, 40, 400);
    const esperada = frecuenciaMotorHz(3000, 4);
    expect([esperada, esperada / 2].some((x) => Math.abs(f - x) / x < 0.05)).toBe(true);
  });
  it('un golpe de 5 000 N·s suena más fuerte que uno de 200 N·s; uno de 10 N·s no suena', async () => {
    const render = async (i: number) => {
      const ac = new OfflineAudioContext(1, 11025, 22050);
      golpe(ac, ac.destination, i);
      return pico((await ac.startRendering()).getChannelData(0));
    };
    const [fuerte, suave, nada] = [await render(5000), await render(200), await render(10)];
    expect(fuerte).toBeGreaterThan(suave);
    expect(suave).toBeGreaterThan(0);
    expect(nada).toBe(0);
  });
});
