// Manejo del carro con física de paso fijo: velocidad máxima, freno, dirección y derrape, cada uno contra su cifra de la hoja de stats.
import { beforeAll, describe, expect, it } from 'vitest';
import { Quaternion, Vector3 } from 'three';
import { EstadoEntrada } from '../../../src/entrada/entrada';
import { accionesVacias } from '../../../src/contratos/entrada';
import { generarOrdenes } from '../../../src/manejo/ordenes';
import { calcularHojaCarro, radioGiroM } from '../../../src/stats/carro';
import { Banco, carroDeFilas, CARRO_EJEMPLO, def, ESCENARIO_PLANO, iniciarRapier } from './ayudas';

/** Mantiene una velocidad con un controlador proporcional sobre el acelerador. */
const mantener = (b: Banco, kmh: number, extra: { girar?: number; frenar?: boolean } = {}) => () => ({
  ...extra,
  acelerar: Math.max(-1, Math.min(1, (kmh / 3.6 - b.rapidez) * 3 + 0.15)),
});

const estable = (b: Banco, kmh: number) => {
  b.correr(60, {});
  b.correr(900, mantener(b, kmh));
};

function rumboGrados(b: Banco): number {
  const q = new Quaternion(...b.chasis.rotacion);
  const f = new Vector3(0, 0, 1).applyQuaternion(q);
  return (Math.atan2(f.x, f.z) * 180) / Math.PI;
}

describe('velocidad máxima', () => {
  beforeAll(async () => {
    await iniciarRapier();
  });

  it('la medida a fondo en plano queda a menos de 15 % de la estimada de la hoja (en F0: 76 estimada contra ~57 medida)', () => {
    const estimada = calcularHojaCarro(CARRO_EJEMPLO, def).velocidadMax.valor!;
    const b = new Banco(CARRO_EJEMPLO, ESCENARIO_PLANO);
    b.correr(60, {});
    b.correr(60 * 40, { acelerar: 1 });
    const medida = b.rapidez * 3.6;
    // eslint-disable-next-line no-console
    console.log(`velocidad máxima: estimada ${estimada.toFixed(1)} km/h, medida ${medida.toFixed(1)} km/h`);
    expect(Math.abs(medida - estimada) / estimada).toBeLessThan(0.15);
    b.liberar();
  });
});

describe('freno', () => {
  it('desde 60 km/h para en una distancia dentro de ±15 % de la cifra de la hoja, en línea recta y sin bloquear', () => {
    const cifra = calcularHojaCarro(CARRO_EJEMPLO, def).distanciaFrenado.valor!;
    const b = new Banco(CARRO_EJEMPLO, ESCENARIO_PLANO);
    estable(b, 60);
    const v0 = b.rapidez * 3.6;
    expect(Math.abs(v0 - 60)).toBeLessThan(1.5);
    const p0 = b.posicion.clone();
    const rumbo0 = rumboGrados(b);
    let maxYaw = 0;
    b.correr(300, { frenar: true }, () => {
      maxYaw = Math.max(maxYaw, Math.abs(b.chasis.velocidadAngular[1]));
    });
    const distancia = b.posicion.clone().sub(p0).length();
    // eslint-disable-next-line no-console
    console.log(`frenado desde ${v0.toFixed(1)} km/h: ${distancia.toFixed(2)} m, cifra ${cifra.toFixed(2)} m`);
    expect(b.rapidez * 3.6).toBeLessThan(1);
    expect(Math.abs(distancia - cifra) / cifra).toBeLessThan(0.15);
    // Sin bloqueo: el carro sigue derecho (no gira sobre sí mismo ni se va de lado).
    expect(Math.abs(rumboGrados(b) - rumbo0)).toBeLessThan(2);
    expect(Math.abs(b.posicion.x - p0.x)).toBeLessThan(0.3);
    expect(maxYaw).toBeLessThan(0.1);
    b.liberar();
  });

  it('frenar a fondo con el volante girado detiene al carro sin que gire sin control', () => {
    const b = new Banco(CARRO_EJEMPLO, ESCENARIO_PLANO);
    estable(b, 30);
    let maxYaw = 0;
    b.correr(300, { frenar: true, girar: 0.5 }, () => {
      maxYaw = Math.max(maxYaw, Math.abs(b.chasis.velocidadAngular[1]));
    });
    expect(b.rapidez * 3.6).toBeLessThan(1);
    // A 30 km/h con el volante a medias el giro del carro queda por debajo de lo que pediría la geometría pura (v/R ≈ 3 rad/s).
    expect(maxYaw).toBeLessThan(2);
    b.liberar();
  });

  it('en una subida, soltar el acelerador y frenar sostiene al carro (la rampa de F0)', () => {
    const b = new Banco(CARRO_EJEMPLO);
    b.correr(60, {});
    b.correr(600, mantener(b, 20)); // sube la rampa a 20 km/h
    expect(b.posicion.z).toBeGreaterThan(20);
    const p0 = b.posicion.clone();
    b.correr(240, { frenar: true });
    // Frenado en la cuesta: queda donde para, sin irse hacia atrás más de unos centímetros.
    expect(b.posicion.z - p0.z).toBeGreaterThan(-0.3);
    expect(b.rapidez * 3.6).toBeLessThan(1.5);
    b.liberar();
  });
});

describe('dirección', () => {
  it('girar +1 lleva el carro hacia la derecha (−X) con las ruedas delanteras, y el ángulo baja con la velocidad', () => {
    const lento = new Banco(CARRO_EJEMPLO, ESCENARIO_PLANO);
    estable(lento, 10);
    const rl = lento.correr(60, { ...mantener(lento, 10)(), girar: 1 });
    const rapido = new Banco(CARRO_EJEMPLO, ESCENARIO_PLANO);
    estable(rapido, 60);
    const rr = rapido.correr(90, () => ({ ...mantener(rapido, 60)(), girar: 1 }));
    expect(Math.abs(rl.ruedas[0]!.anguloGiroGrados)).toBeGreaterThan(2 * Math.abs(rr.ruedas[0]!.anguloGiroGrados));
    expect(lento.posicion.x).toBeLessThan(-0.2);
    expect(rapido.posicion.x).toBeLessThan(-0.2);
    lento.liberar();
    rapido.liberar();
  });

  it.each([
    [3, 10],
    [4, 10],
    [5, 10],
    [5, 20],
    [8, 10],
    [8, 20],
  ])('el radio de giro del carro de %i filas con el volante a tope a %i km/h queda dentro de ±15 por ciento de la cifra', (filas, kmh) => {
    const grafo = carroDeFilas(filas);
    const b = new Banco(grafo, ESCENARIO_PLANO);
    estable(b, kmh);
    let sv = 0;
    let sw = 0;
    let n = 0;
    b.correr(360, () => ({ ...mantener(b, kmh)(), girar: 1 }), (_r, i) => {
      if (i >= 180) {
        sv += b.rapidez;
        sw += Math.abs(b.chasis.velocidadAngular[1]);
        n++;
      }
    });
    const vMedia = (sv / n) * 3.6;
    const medido = sv / sw;
    // La cifra se evalúa a la velocidad en que el carro sostuvo la curva.
    const estimado = radioGiroM(grafo, def, vMedia).valor!;
    // La cifra de la hoja (a 10 km/h) es la misma función a la velocidad de referencia.
    expect(calcularHojaCarro(grafo, def).radioGiro.valor).toBeCloseTo(radioGiroM(grafo, def, 10).valor!, 9);
    // eslint-disable-next-line no-console
    console.log(`radio ${filas} filas a ${vMedia.toFixed(1)} km/h: medido ${medido.toFixed(2)} m, estimado ${estimado.toFixed(2)} m`);
    expect(Math.abs(vMedia - kmh) / kmh).toBeLessThan(0.1);
    expect(Math.abs(medido - estimado) / estimado).toBeLessThan(0.15);
    b.liberar();
  });

  it('con un carro sin ruedas delanteras que giren, gira como un tanque (par distinto a cada lado)', () => {
    const grafo = structuredClone(CARRO_EJEMPLO);
    grafo.controles = grafo.controles.filter((c) => !(c.accion === 'girar' && ['r1', 'r2'].includes(c.pieza)));
    const b = new Banco(grafo, ESCENARIO_PLANO);
    b.correr(60, {});
    b.correr(240, { acelerar: 0.6, girar: 1 });
    expect(b.posicion.x).toBeLessThan(-0.5);
    expect(b.posicion.z).toBeGreaterThan(1);
    b.liberar();
  });
});

describe('derrape a alta velocidad', () => {
  it.each([3, 5])('en el carro de %i filas, a 70 km/h con el volante a tope desliza y abre el giro: no gira sobre su eje ni vuelca', (filas) => {
    const b = new Banco(carroDeFilas(filas), ESCENARIO_PLANO);
    estable(b, 70);
    let maxYaw = 0;
    let maxInc = 0;
    let derrapo = false;
    b.correr(120, () => ({ ...mantener(b, 70)(), girar: 1 }), (r) => {
      maxYaw = Math.max(maxYaw, Math.abs(b.chasis.velocidadAngular[1]));
      maxInc = Math.max(maxInc, r.telemetria.inclinacionGrados);
      derrapo ||= r.ruedas.some((x) => x.derrapa);
    });
    // La geometría pura pediría a 70 km/h varios rad/s; con el agarre como tope el giro queda en ~1 rad/s o menos.
    expect(maxYaw).toBeLessThan(1.1);
    expect(maxInc).toBeLessThan(5);
    expect(derrapo).toBe(true);
    // Sigue avanzando (no se queda girando en el sitio): ≥ 40 km/h tras 2 s de curva.
    expect(b.rapidez * 3.6).toBeGreaterThan(40);
    b.liberar();
  });
});

describe('teclado y toque dan las mismas órdenes (D-8)', () => {
  it('girar a la derecha con la tecla D y con el joystick virtual produce las mismas órdenes por pieza', () => {
    const teclado = new EstadoEntrada();
    teclado.cambiarPerfil({ modo: 'manejo', vehiculo: 'tierra' });
    teclado.procesarTecla('KeyW', true);
    teclado.procesarTecla('KeyD', true);
    teclado.procesarTecla('Space', true);
    const toque = new EstadoEntrada();
    toque.cambiarPerfil({ modo: 'manejo', vehiculo: 'tierra' });
    toque.fijarEje('acelerar', 1);
    toque.fijarEje('girar', 1);
    toque.botonTactil('frenar', true);
    const a = teclado.leer(1);
    const b = toque.leer(1);
    expect(b.ejes.acelerar).toBe(a.ejes.acelerar);
    expect(b.ejes.girar).toBe(a.ejes.girar);
    expect(b.botones.frenar).toBe(a.botones.frenar);
    expect(generarOrdenes(b, CARRO_EJEMPLO, def, 0)).toEqual(generarOrdenes(a, CARRO_EJEMPLO, def, 0));
    // Soltar (dedo fuera del área o pérdida de foco) devuelve los ejes a 0.
    toque.soltarTodo();
    teclado.soltarTodo();
    expect(toque.leer(2).ejes.girar).toBe(0);
    expect(teclado.leer(2).ejes.girar).toBe(0);
  });

  it('con dirección, girar no pide energía extra al motor (solo el tanque la pide)', () => {
    const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
    a.ejes.girar = 1;
    const con = generarOrdenes(a, CARRO_EJEMPLO, def, 0);
    expect(con.demandaTotalW).toBe(0);
    const tanque = structuredClone(CARRO_EJEMPLO);
    tanque.controles = tanque.controles.filter((c) => !(c.accion === 'girar' && ['r1', 'r2'].includes(c.pieza)));
    expect(generarOrdenes(a, tanque, def, 0).demandaTotalW).toBeGreaterThan(0);
  });
});
