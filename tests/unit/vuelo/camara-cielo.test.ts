// BL-T2-VUELO · cámara de seguimiento del cohete y cielo: la cámara se aleja con la velocidad y la altitud, mira hacia arriba
// al subir sin perder el vehículo, y el carro sigue igual; el cielo va de claro a casi negro sin saltos.
import { Color, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { condicionesEn, FRANJAS_ESTANDAR, SUELO_CON_RAMPA } from '../../../src/mundo/escenarios';
import { CAMARA, CamaraSeguimiento, distanciaVuelo, poseCarro, poseVuelo, rumboDeChasis } from '../../../src/render/camara-seguimiento';
import { Cielo } from '../../../src/render/cielo';

const FOV_VERTICAL_GRADOS = 60; // la cámara de manejo (PerspectiveCamera(60, …) en escena.ts)
const grados = (r: number) => (r * 180) / Math.PI;

/** Ángulo entre hacia dónde mira la cámara y hacia dónde está el vehículo. */
function desvio(posicion: Vector3, mira: Vector3, vehiculo: Vector3): number {
  return grados(mira.clone().sub(posicion).normalize().angleTo(vehiculo.clone().sub(posicion).normalize()));
}

describe('cámara del carro (sin cambios)', () => {
  it('queda 6,5 m detrás y 2,6 m arriba del chasis, mirando 0,6 m sobre él', () => {
    const p = new Vector3(10, 0.4, 20);
    const pose = poseCarro(p, new Vector3(0, 0, 1));
    expect(pose.posicion.toArray()).toEqual([10, 0.4 + 2.6, 20 - 6.5]);
    expect(pose.mira.toArray()).toEqual([10, 1, 20]);
  });

  it('sin propulsor, el seguimiento carro da la misma posición que la fórmula de F1 (alinear: sin retraso)', () => {
    const cam = new CamaraSeguimiento();
    cam.reiniciar(false);
    const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2);
    cam.actualizar(new Vector3(5, 0.4, 5), q, 1 / 60, true);
    const rumbo = rumboDeChasis(q);
    const esperada = poseCarro(new Vector3(5, 0.4, 5), rumbo);
    expect(cam.posicion.distanceTo(esperada.posicion)).toBeLessThan(1e-9);
    expect(cam.mira.distanceTo(esperada.mira)).toBeLessThan(1e-9);
  });

  it('el carro quieto o en marcha no usa la velocidad: parado, tras varios cuadros, queda a la distancia de siempre', () => {
    const cam = new CamaraSeguimiento();
    cam.reiniciar(false);
    const q = new Quaternion();
    for (let i = 0; i < 300; i++) cam.actualizar(new Vector3(0, 0.4, 0), q, 1 / 60, i === 0);
    expect(cam.posicion.distanceTo(new Vector3(0, 0.4, 0))).toBeCloseTo(Math.hypot(6.5, 2.6), 5);
    expect(cam.vuelo).toBe(false);
  });
});

describe('cámara de vuelo: se aleja con la velocidad y la altitud', () => {
  it('la distancia crece con la velocidad y con la altitud, y tiene tope', () => {
    expect(distanciaVuelo(0, 0)).toBeCloseTo(CAMARA.vueloDistanciaM, 5);
    let previa = 0;
    for (const v of [0, 10, 50, 100, 300, 1000]) {
      const d = distanciaVuelo(v, 0);
      expect(d).toBeGreaterThanOrEqual(previa);
      previa = d;
    }
    previa = 0;
    for (const h of [0, 100, 1000, 5000, 30000, 60000]) {
      const d = distanciaVuelo(0, h);
      expect(d).toBeGreaterThanOrEqual(previa);
      previa = d;
    }
    const tope = CAMARA.vueloDistanciaM + CAMARA.vueloPorVelocidadM + CAMARA.vueloPorAltitudM;
    expect(distanciaVuelo(1e6, 1e6)).toBeLessThanOrEqual(tope);
    expect(distanciaVuelo(1e6, 1e6)).toBeGreaterThan(tope - 0.5);
  });

  it('a 200 m/s y 3 000 m la cámara está al menos el doble de lejos que parado en el suelo', () => {
    expect(distanciaVuelo(200, 3000)).toBeGreaterThan(2 * distanciaVuelo(0, 0));
  });
});

describe('cámara de vuelo: mira hacia arriba al subir y no pierde el vehículo', () => {
  const rumbo = new Vector3(0, 0, 1);

  it('parado en el suelo: como la del carro (detrás y arriba, mira un poco por encima)', () => {
    const p = new Vector3(0, 1, 0);
    const pose = poseVuelo({ posicion: p, velocidad: new Vector3(), rumbo });
    expect(pose.posicion.z).toBeLessThan(-7);
    expect(pose.posicion.y).toBeGreaterThan(p.y);
    expect(pose.mira.y).toBeCloseTo(p.y + 0.6, 5);
  });

  it('subiendo en vertical a 100 m/s a 500 m: la cámara queda por debajo del cohete y mira hacia arriba', () => {
    const p = new Vector3(0, 500, 0);
    const pose = poseVuelo({ posicion: p, velocidad: new Vector3(0, 100, 0), rumbo });
    expect(pose.posicion.y).toBeLessThan(p.y);
    const miraY = pose.mira.clone().sub(pose.posicion).normalize().y;
    expect(miraY).toBeGreaterThan(0.4); // inclinación de más de 23° hacia arriba
  });

  it('en descenso la cámara queda por encima, mirando hacia abajo, pero menos que al subir', () => {
    const p = new Vector3(0, 500, 0);
    const cae = poseVuelo({ posicion: p, velocidad: new Vector3(0, -100, 0), rumbo });
    expect(cae.posicion.y).toBeGreaterThan(p.y);
    const sube = poseVuelo({ posicion: p, velocidad: new Vector3(0, 100, 0), rumbo });
    const inclin = (pose: { posicion: Vector3; mira: Vector3 }) => pose.mira.clone().sub(pose.posicion).normalize().y;
    expect(inclin(cae)).toBeLessThan(0);
    expect(Math.abs(inclin(cae))).toBeLessThan(Math.abs(inclin(sube)));
  });

  it('el vehículo queda siempre dentro del cuadro (desvío ≤ 12°, la mitad del campo vertical es 30°) en subida, caída, arco y suelo', () => {
    const casos: Array<[string, Vector3, Vector3]> = [
      ['despegue vertical', new Vector3(0, 3, 0), new Vector3(0, 40, 0)],
      ['ascenso rápido', new Vector3(0, 800, 0), new Vector3(0, 300, 0)],
      ['arco a 30 km', new Vector3(0, 30000, 4000), new Vector3(120, 250, 400)],
      ['caída', new Vector3(0, 900, 0), new Vector3(0, -150, 20)],
      ['crucero horizontal', new Vector3(0, 200, 0), new Vector3(0, 0, 90)],
      ['parado en la plataforma', new Vector3(0, 1, 0), new Vector3(0, 0, 0)],
      ['espacio', new Vector3(0, 70000, 0), new Vector3(0, 900, 0)],
    ];
    for (const [nombre, p, v] of casos) {
      const horiz = Math.hypot(v.x, v.z);
      const r = horiz > 1 ? new Vector3(v.x / horiz, 0, v.z / horiz) : rumbo;
      const pose = poseVuelo({ posicion: p, velocidad: v, rumbo: r });
      expect(desvio(pose.posicion, pose.mira, p), nombre).toBeLessThanOrEqual(12);
      expect(desvio(pose.posicion, pose.mira, p), nombre).toBeLessThan(FOV_VERTICAL_GRADOS / 2);
      expect(pose.posicion.y, nombre).toBeGreaterThanOrEqual(CAMARA.alturaMinimaM);
      expect(pose.posicion.distanceTo(p), nombre).toBeGreaterThan(5);
    }
  });

  it('mientras sube de verdad (con el suavizado cuadro a cuadro), el desvío nunca pasa de 12° y la cámara no cruza al cohete', () => {
    const cam = new CamaraSeguimiento();
    cam.reiniciar(true);
    const q = new Quaternion();
    let y = 2;
    let v = 0;
    let peor = 0;
    let masCerca = Infinity;
    for (let i = 0; i < 60 * 40; i++) {
      v = Math.min(400, v + 6); // arranca y acelera hasta 400 m/s
      y += v / 60;
      const p = new Vector3(0, y, 0);
      cam.actualizar(p, q, 1 / 60, i === 0);
      if (i > 5) {
        peor = Math.max(peor, desvio(cam.posicion, cam.mira, p));
        masCerca = Math.min(masCerca, cam.posicion.distanceTo(p));
      }
    }
    expect(peor).toBeLessThanOrEqual(12);
    expect(masCerca).toBeGreaterThan(5);
  });

  it('al reaparecer (salto de altitud en un cuadro) la cámara no tarda en volver: la velocidad estimada se descarta', () => {
    const cam = new CamaraSeguimiento();
    cam.reiniciar(true);
    const q = new Quaternion();
    for (let i = 0; i < 60; i++) cam.actualizar(new Vector3(0, 5000 + i * 3, 0), q, 1 / 60, i === 0);
    cam.actualizar(new Vector3(0, 0.4, 0), q, 1 / 60, true);
    expect(desvio(cam.posicion, cam.mira, new Vector3(0, 0.4, 0))).toBeLessThan(12);
    expect(cam.posicion.distanceTo(new Vector3(0, 0.4, 0))).toBeLessThan(40);
  });
});

describe('cielo: de claro a casi negro sin saltos', () => {
  const luminancia = (hex: string) => {
    const c = new Color(hex);
    return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  };
  const alturas = Array.from({ length: 7001 }, (_, i) => i * 10); // de 0 a 70 000 m cada 10 m

  it('empieza claro y termina casi negro', () => {
    expect(luminancia(condicionesEn(SUELO_CON_RAMPA, 0).colorCielo)).toBeGreaterThan(0.5);
    expect(luminancia(condicionesEn(SUELO_CON_RAMPA, 70000).colorCielo)).toBeLessThan(0.01);
  });

  it('la luminancia nunca sube con la altitud (solo oscurece)', () => {
    let previa = Infinity;
    for (const h of alturas) {
      const l = luminancia(condicionesEn(SUELO_CON_RAMPA, h).colorCielo);
      expect(l).toBeLessThanOrEqual(previa + 1e-9);
      previa = l;
    }
  });

  it('entre dos alturas a 10 m una de otra el cielo no cambia a saltos (máx. 3 % de luminancia)', () => {
    let previo = new Color(condicionesEn(SUELO_CON_RAMPA, 0).colorCielo);
    let maximo = 0;
    for (const h of alturas) {
      const c = new Color(condicionesEn(SUELO_CON_RAMPA, h).colorCielo);
      maximo = Math.max(maximo, Math.abs(c.r - previo.r), Math.abs(c.g - previo.g), Math.abs(c.b - previo.b));
      previo = c;
    }
    expect(maximo).toBeLessThan(0.03);
  });

  it('pasa por el color de cada franja en su altitud', () => {
    for (const f of FRANJAS_ESTANDAR) expect(condicionesEn(SUELO_CON_RAMPA, f.desdeM).colorCielo).toBe(f.colorCielo);
  });

  it('el fondo de la escena llega al color pedido y se acerca poco a poco', () => {
    const fondo = new Color('#a9cde6');
    const cielo = new Cielo(fondo);
    cielo.fijar('#05070f');
    const antes = fondo.clone();
    cielo.avanzar(1 / 60);
    // Un cuadro mueve el fondo solo una parte pequeña del camino: sin salto.
    const total = new Color('#05070f');
    const recorrido = Math.abs(fondo.r - antes.r) / Math.abs(total.r - antes.r);
    expect(recorrido).toBeGreaterThan(0);
    expect(recorrido).toBeLessThan(0.1);
    for (let i = 0; i < 60 * 4; i++) cielo.avanzar(1 / 60);
    expect(fondo.getHexString()).toBe('05070f');
  });

  it('con «inmediato» (arranque) el fondo cambia de golpe; con dt ≤ 0 no cambia', () => {
    const fondo = new Color('#a9cde6');
    const cielo = new Cielo(fondo);
    cielo.fijar('#3f6fa8', true);
    expect(fondo.getHexString()).toBe('3f6fa8');
    cielo.fijar('#05070f');
    cielo.avanzar(0);
    expect(fondo.getHexString()).toBe('3f6fa8');
  });

  it('reaparecer de 30 km a 0 m: el cielo vuelve a claro en ≈ 1 s, no en un cuadro', () => {
    const fondo = new Color(condicionesEn(SUELO_CON_RAMPA, 30000).colorCielo);
    const cielo = new Cielo(fondo);
    cielo.fijar(condicionesEn(SUELO_CON_RAMPA, 0).colorCielo);
    cielo.avanzar(1 / 60);
    expect(luminancia('#' + fondo.getHexString())).toBeLessThan(0.3);
    for (let i = 0; i < 90; i++) cielo.avanzar(1 / 60);
    expect(luminancia('#' + fondo.getHexString())).toBeGreaterThan(0.5);
  });
});
