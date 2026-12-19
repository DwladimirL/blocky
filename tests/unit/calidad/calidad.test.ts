// BL-MJ-6: el controlador de calidad adaptativa con series de FPS (sin DOM ni WebGL).
import { describe, expect, it } from 'vitest';
import {
  ControlCalidad,
  ESCALONES_CALIDAD,
  FPS_BAJAR,
  PIXEL_RATIO_MIN,
  escalonDeNivel,
  mediana,
  pixelRatioDe,
  type CambioCalidad,
} from '../../../src/rendimiento/calidad';

/** Alimenta `segundos` de cuadros a `fps` constantes desde `t0`; devuelve la hora final y los cambios. */
function serie(c: ControlCalidad, t0: number, fps: number, segundos: number): { t: number; cambios: CambioCalidad[] } {
  const dt = 1000 / fps;
  const cambios: CambioCalidad[] = [];
  let t = t0;
  const fin = t0 + segundos * 1000;
  while (t < fin) {
    t += dt;
    const k = c.registrarCuadro(t);
    if (k) cambios.push(k);
  }
  return { t, cambios };
}

describe('escalera de calidad', () => {
  it('va de mejor a peor: la resolución nunca sube al bajar y cada nivel abre en su primer escalón', () => {
    for (let i = 1; i < ESCALONES_CALIDAD.length; i++) {
      expect(ESCALONES_CALIDAD[i]!.factorResolucion).toBeLessThan(ESCALONES_CALIDAD[i - 1]!.factorResolucion);
      expect(ESCALONES_CALIDAD[i]!.indice).toBe(i);
    }
    expect(escalonDeNivel('alta').indice).toBe(0);
    expect(escalonDeNivel('media')).toMatchObject({ sombras: false, antialias: true });
    expect(escalonDeNivel('baja')).toMatchObject({ sombras: false, antialias: false });
  });

  it('pixel ratio de 0,6 al del aparato (tope 2)', () => {
    expect(pixelRatioDe(ESCALONES_CALIDAD[0]!, 2)).toBe(2);
    expect(pixelRatioDe(ESCALONES_CALIDAD[0]!, 3)).toBe(2);
    expect(pixelRatioDe(ESCALONES_CALIDAD[2]!, 2)).toBe(1.5);
    expect(pixelRatioDe(ESCALONES_CALIDAD.at(-1)!, 2)).toBe(PIXEL_RATIO_MIN);
    expect(pixelRatioDe(ESCALONES_CALIDAD.at(-1)!, 1)).toBe(PIXEL_RATIO_MIN);
    expect(pixelRatioDe(ESCALONES_CALIDAD[0]!, Number.NaN)).toBe(1);
  });

  it('mediana', () => {
    expect(mediana([3, 1, 2])).toBe(2);
    expect(mediana([4, 1, 2, 3])).toBe(2.5);
    expect(mediana([])).toBeNaN();
  });
});

describe('ControlCalidad automático', () => {
  it('a 60 FPS se queda en alta', () => {
    const c = new ControlCalidad();
    const { cambios } = serie(c, 0, 60, 30);
    expect(cambios).toEqual([]);
    expect(c.escalon.indice).toBe(0);
  });

  it('baja un escalón cuando la mediana de 2 s cae bajo 50 FPS, y no antes de 2 s', () => {
    const c = new ControlCalidad();
    let r = serie(c, 0, 40, 1.9);
    expect(r.cambios).toEqual([]);
    r = serie(c, r.t, 40, 0.2);
    expect(r.cambios).toHaveLength(1);
    expect(r.cambios[0]!.hacia.indice).toBe(1);
    expect(r.cambios[0]!.motivo).toMatch(/40 FPS/);
  });

  it('49 FPS baja; 51 FPS no baja (umbral 50)', () => {
    const baja = new ControlCalidad();
    expect(serie(baja, 0, FPS_BAJAR - 1, 2.5).cambios).toHaveLength(1);
    const queda = new ControlCalidad();
    expect(serie(queda, 0, FPS_BAJAR + 1, 20).cambios).toEqual([]);
  });

  it('con FPS bajos sostenidos (40) baja escalón por escalón, uno cada 2 s, hasta el último', () => {
    const c = new ControlCalidad();
    const { cambios } = serie(c, 0, 40, 30);
    expect(cambios.map((k) => k.hacia.indice)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(c.escalon.nivel).toBe('baja');
  });

  it('muy lejos de la meta (bajo 30 FPS) baja de a dos escalones', () => {
    const c = new ControlCalidad();
    const { cambios } = serie(c, 0, 8, 30);
    expect(cambios.map((k) => k.hacia.indice)).toEqual([2, 4, 6]);
  });

  it('sube un escalón tras 5 s sobre 58 FPS, no con 4 s', () => {
    const c = new ControlCalidad('automatica', 3);
    let r = serie(c, 0, 60, 4.5);
    expect(r.cambios).toEqual([]);
    r = serie(c, r.t, 60, 0.6);
    expect(r.cambios.map((k) => k.hacia.indice)).toEqual([2]);
  });

  it('entre 50 y 58 FPS no se mueve (banda muerta de la histéresis)', () => {
    const c = new ControlCalidad('automatica', 2);
    expect(serie(c, 0, 55, 60).cambios).toEqual([]);
  });

  it('un tirón aislado (un cuadro de 200 ms) no baja la calidad', () => {
    const c = new ControlCalidad();
    let r = serie(c, 0, 60, 3);
    expect(c.registrarCuadro(r.t + 200)).toBeNull();
    r = serie(c, r.t + 200, 60, 5);
    expect(r.cambios).toEqual([]);
  });

  it('una pausa (pestaña oculta) descarta las muestras en vez de contar FPS bajos', () => {
    const c = new ControlCalidad();
    let r = serie(c, 0, 60, 1.5);
    expect(c.registrarCuadro(r.t + 5000)).toBeNull();
    r = serie(c, r.t + 5000, 60, 3);
    expect(r.cambios).toEqual([]);
    expect(c.escalon.indice).toBe(0);
  });

  it('si sube y vuelve a bajar enseguida, la próxima subida espera el doble (no oscila)', () => {
    const c = new ControlCalidad('automatica', 2);
    // Sube a 1 tras 5 s buenos…
    let r = serie(c, 0, 60, 5.1);
    expect(c.escalon.indice).toBe(1);
    // …pero en el escalón 1 el aparato no llega: baja otra vez en 2 s.
    r = serie(c, r.t, 45, 2.1);
    expect(c.escalon.indice).toBe(2);
    expect(c.esperaParaSubirMs).toBe(10000);
    // Con 6 s buenos ya no sube; con 10 s sí.
    r = serie(c, r.t, 60, 6);
    expect(c.escalon.indice).toBe(2);
    r = serie(c, r.t, 60, 4.2);
    expect(c.escalon.indice).toBe(1);
  });

  it('en una serie que alterna 45 y 60 FPS cada 4 s sube a lo más una vez y termina abajo', () => {
    const c = new ControlCalidad();
    let t = 0;
    let subidas = 0;
    for (let i = 0; i < 15; i++) {
      const r = serie(c, t, i % 2 ? 60 : 45, 4);
      t = r.t;
      subidas += r.cambios.filter((k) => k.hacia.indice < k.desde.indice).length;
    }
    expect(subidas).toBeLessThanOrEqual(1);
    expect(c.escalon.nivel).toBe('baja');
  });

  it('con 120 Hz de pantalla también sube (más de 58)', () => {
    const c = new ControlCalidad('automatica', 1);
    expect(serie(c, 0, 120, 5.1).cambios.map((k) => k.hacia.indice)).toEqual([0]);
  });
});

describe('ControlCalidad con nivel fijo', () => {
  it('un nivel fijo no cambia aunque los FPS caigan', () => {
    const c = new ControlCalidad('alta');
    expect(serie(c, 0, 20, 20).cambios).toEqual([]);
    expect(c.escalon.indice).toBe(0);
  });

  it('fijar un nivel salta a su escalón; volver a automática recupera el escalón automático', () => {
    const c = new ControlCalidad();
    serie(c, 0, 40, 4.1); // baja a 2
    expect(c.escalon.indice).toBe(2);
    expect(c.fijarAjuste('baja')?.hacia.indice).toBe(4);
    expect(c.fijarAjuste('automatica')?.hacia.indice).toBe(2);
    expect(c.fijarAjuste('automatica')).toBeNull();
  });

  it('el escalón guardado fuera de rango se acota', () => {
    expect(new ControlCalidad('automatica', 99).escalon.indice).toBe(ESCALONES_CALIDAD.length - 1);
    expect(new ControlCalidad('automatica', -3).escalon.indice).toBe(0);
  });
});
