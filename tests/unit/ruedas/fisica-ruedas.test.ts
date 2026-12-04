// BL-T4-RUEDAS: la medida de la rueda en la física (D-43): el radio cambia el rayo de la suspensión, la fuerza en el suelo y la velocidad;
// el ancho, el agarre; `Telemetria.usoCapacidad` y `EstadoActuador.esfuerzoPedido`.
import { beforeAll, describe, expect, it } from 'vitest';
import { camionDeReferencia } from '../../../src/mundo/camion-referencia';
import { calcularHoja } from '../../../src/stats/calculo';
import { Banco as BancoTren } from '../tren/ayudas';
import { carroConBrazo, Mesa } from '../actuadores/ayudas';
import { BancoRuedas, CARRO_EJEMPLO, conRuedas, def, defPotente, iniciarRapier } from './ayudas';

beforeAll(async () => {
  await iniciarRapier();
});

/** Segundos desde el arranque hasta pasar de `kmh` a fondo (máximo `limiteS`). */
function tiempoHasta(grafo: typeof CARRO_EJEMPLO, kmh: number, limiteS = 30): number {
  const b = new BancoRuedas(grafo);
  b.correr(90, {});
  let paso = 0;
  b.correr(60 * limiteS, { acelerar: 1 }, (_r, i) => {
    paso = b.velAdelante * 3.6 >= kmh ? paso : i + 1;
  });
  b.liberar();
  return paso / 60;
}

describe('radio y ancho en la física', () => {
  it('el radio cambia el rayo de la suspensión: con ruedas de 0,6 m el chasis queda unos 25 cm más alto que con ruedas de 0,35 m', () => {
    const altura = (r: number) => {
      const b = new BancoRuedas(conRuedas(CARRO_EJEMPLO, r));
      const t = b.correr(180, {}).telemetria.altitudM;
      b.liberar();
      return t;
    };
    const dif = altura(0.6) - altura(0.35);
    expect(dif).toBeGreaterThan(0.2);
    expect(dif).toBeLessThan(0.3);
  });

  it('con la potencia de serie, la rueda grande empuja menos en el suelo (par ÷ radio): tarda más en llegar a 20 km/h', () => {
    const chica = tiempoHasta(conRuedas(CARRO_EJEMPLO, 0.35), 20);
    const grande = tiempoHasta(conRuedas(CARRO_EJEMPLO, 0.6), 20);
    expect(grande).toBeGreaterThan(chica * 1.3);
  });

  it('con un motor que no se queda sin potencia, el carro de ruedas de 0,6 m llega más rápido en la recta que el de 0,35 m (el motor gira como mucho a 400 rpm: v = ω·r)', () => {
    const vFinal = (r: number) => {
      const b = new BancoRuedas(conRuedas(CARRO_EJEMPLO, r), defPotente);
      b.correr(90, {});
      b.correr(60 * 40, { acelerar: 1 });
      const v = b.velAdelante;
      b.liberar();
      return v;
    };
    const chica = vFinal(0.35);
    const grande = vFinal(0.6);
    // eslint-disable-next-line no-console
    console.log(`velocidad tras 40 s a fondo: 0,35 m → ${(chica * 3.6).toFixed(0)} km/h, 0,6 m → ${(grande * 3.6).toFixed(0)} km/h`);
    expect(grande).toBeGreaterThan(chica * 1.15);
    // El tope es el del motor: ω·r = 41,9 rad/s × el radio.
    expect(chica).toBeLessThan(((400 * 2 * Math.PI) / 60) * 0.35 * 1.02);
    expect(chica).toBeGreaterThan(((400 * 2 * Math.PI) / 60) * 0.35 * 0.85);
    expect(grande).toBeLessThan(((400 * 2 * Math.PI) / 60) * 0.6 * 1.02);
    // La hoja lo dice igual: sube con el radio.
    const h = (r: number) => calcularHoja(conRuedas(CARRO_EJEMPLO, r), defPotente).velocidadMax.valor!;
    expect(h(0.6)).toBeGreaterThan(h(0.35));
  });

  it('el ancho es agarre: con ruedas de 0,6 m de ancho frena en menos distancia que con ruedas de 0,1 m, desde 15 m/s', () => {
    const distancia = (ancho: number) => {
      const b = new BancoRuedas(conRuedas(CARRO_EJEMPLO, 0.35, ancho));
      b.correr(90, {});
      b.sim.fijarVelocidad([0, 0, 15]);
      const z0 = b.posicion.z;
      b.correr(60 * 8, { frenar: true });
      const d = b.posicion.z - z0;
      b.liberar();
      return d;
    };
    const fino = distancia(0.1);
    const ancho = distancia(0.6);
    // eslint-disable-next-line no-console
    console.log(`distancia de frenado desde 15 m/s: ancho 0,1 m → ${fino.toFixed(1)} m, ancho 0,6 m → ${ancho.toFixed(1)} m`);
    expect(ancho).toBeLessThan(fino * 0.85);
    // La hoja lo dice igual.
    const h = (a: number) => calcularHoja(conRuedas(CARRO_EJEMPLO, 0.35, a), def).distanciaFrenado.valor!;
    expect(h(0.6)).toBeLessThan(h(0.1));
  });

  it('una pieza sin `rueda` se comporta como siempre: el mismo resultado paso a paso que con la medida del catálogo puesta a mano', () => {
    const a = new BancoRuedas(conRuedas(CARRO_EJEMPLO));
    const b = new BancoRuedas(conRuedas(CARRO_EJEMPLO, 0.35, 0.25));
    a.correr(200, { acelerar: 1 });
    b.correr(200, { acelerar: 1 });
    expect(a.velAdelante).toBeCloseTo(b.velAdelante, 6);
    expect(a.posicion.z).toBeCloseTo(b.posicion.z, 6);
    a.liberar();
    b.liberar();
  });
});

describe('Telemetria.usoCapacidad', () => {
  it('con el eje trasero de madera, el camión de dos motores lo usa al 180 %: va en la telemetría con su uid y pasa de 1', () => {
    const b = new BancoTren(camionDeReferencia({ materialEje: 'madera' }));
    b.correr(60, {});
    const t = b.correr(30, { acelerar: 1 }).telemetria;
    const eje = t.usoCapacidad?.find((u) => u.uid === 'eje-tras');
    expect(eje).toBeDefined();
    const lim = t.limites!.find((l) => l.uid === 'eje-tras')!;
    expect(eje!.uso).toBeCloseTo(lim.pedidoNm / lim.capacidadNm, 6);
    expect(eje!.uso).toBeGreaterThan(1.5);
    b.liberar();
  });

  it('con el eje de aluminio la misma pieza va por debajo de 1 y sin límites; las ruedas motrices traen su uso de agarre', () => {
    const b = new BancoTren(camionDeReferencia());
    b.correr(60, {});
    const t = b.correr(30, { acelerar: 1 }).telemetria;
    const eje = t.usoCapacidad!.find((u) => u.uid === 'eje-tras')!;
    expect(eje.uso).toBeGreaterThan(0.3);
    expect(eje.uso).toBeLessThan(1);
    expect(t.limites?.filter((l) => l.tipo === 'motor-ahogado')).toBeUndefined();
    for (const u of t.usoCapacidad!) expect(Number.isFinite(u.uso) && u.uso > 0).toBe(true);
    b.liberar();
  });

  it('el carro eléctrico acelerando a fondo trae el uso de agarre de sus ruedas; parado, no trae nada', () => {
    const b = new BancoRuedas(CARRO_EJEMPLO);
    expect(b.correr(120, {}).telemetria.usoCapacidad).toBeUndefined();
    const t = b.correr(30, { acelerar: 1 }).telemetria;
    expect(t.usoCapacidad!.length).toBeGreaterThanOrEqual(2);
    for (const u of t.usoCapacidad!) {
      expect(u.uid).toMatch(/^r\d$/);
      expect(u.uso).toBeGreaterThan(0.05);
      expect(u.uso).toBeLessThan(1);
    }
    b.liberar();
  });
});

describe('EstadoActuador.esfuerzoPedido', () => {
  it('trae lo que pide la carga en N·m, igual que `pedido`: unos 123 N·m para el brazo de 25 kg', () => {
    const m = new Mesa(carroConBrazo({ densidad: 200 }));
    m.correr(60, {});
    const a = m.ultimo.telemetria.actuadores![0]!;
    expect(a.esfuerzoPedido).toBeDefined();
    expect(a.esfuerzoPedido!).toBeCloseTo(m.actuador('a1').pedido, 9);
    expect(a.esfuerzoPedido!).toBeGreaterThan(110);
    expect(a.esfuerzoPedido!).toBeLessThan(135);
    expect(a.esfuerzoPedido!).toBeLessThan(a.esfuerzoMax);
    m.liberar();
  });

  it('con la carga de madera de 75 kg pide más de lo que da el actuador (368 N·m contra 200)', () => {
    const m = new Mesa(carroConBrazo({ material: 'madera' }));
    m.correr(60, {});
    const a = m.ultimo.telemetria.actuadores![0]!;
    expect(a.esfuerzoPedido!).toBeGreaterThan(a.esfuerzoMax);
    m.liberar();
  });
});
