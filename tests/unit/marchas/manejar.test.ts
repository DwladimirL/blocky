// Las marchas en la prueba de verdad (F19, D-179): el automático en llano, en una cuesta y con carga no va y viene; la reversa solo entra parado; en manual, atrás solo frena.
import { beforeAll, describe, expect, it } from 'vitest';
import { CARRO_EJEMPLO } from '../../../src/contratos/ejemplos';
import { accionesVacias } from '../../../src/contratos/entrada';
import type { EscenarioMundo } from '../../../src/contratos/mundo';
import { ENTRE_CAMBIOS_S, NEUTRO, REVERSA } from '../../../src/contratos/transmision';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { iniciarRapier } from '../../../src/fisica/simulacion';
import { MOTIVO_REVERSA } from '../../../src/manejo/marchas';
import { SesionPrueba } from '../../../src/manejo/prueba';
import { SUELO_CON_RAMPA } from '../../../src/mundo/escenarios';
import { escenaMuda } from '../repeticion/ayudas';
import { carroPesado, def, DT } from '../transmision/ayudas';

beforeAll(iniciarRapier);

/** Un suelo largo; con `pct`, ocho metros de llano y después una cuesta de esa pendiente que no se acaba. */
function camino(pct: number): EscenarioMundo {
  const a = Math.atan(pct / 100);
  const largo = 1500;
  const suelo = { ...SUELO_CON_RAMPA.geometria[0]!, medidas: [60, SUELO_CON_RAMPA.geometria[0]!.medidas[1]!, 6000] as [number, number, number] };
  const cuesta = {
    id: 'cuesta', tipo: 'rampa' as const, posicion: [0, (largo / 2) * Math.sin(a) - 0.2 * Math.cos(a), 8 + (largo / 2) * Math.cos(a) + 0.2 * Math.sin(a)] as [number, number, number],
    medidas: [40, 0.4, largo] as [number, number, number], rotacion: [(-a * 180) / Math.PI, 0, 0] as [number, number, number], friccion: 1,
  };
  return { ...SUELO_CON_RAMPA, geometria: pct ? [suelo, cuesta] : [suelo] };
}

it('al salirse del mapa vuelve al inicio sin pasar de Manual a Automático (H11 de F24)', () => {
  const corto = camino(0);
  corto.geometria = [{ ...corto.geometria[0]!, medidas: [60, corto.geometria[0]!.medidas[1]!, 60] }];
  const p = new Prueba(carroPesado(), corto);
  p.s.marchas.pedir(1);
  p.s.marchas.fijarModo('manual');
  p.correr(1, 1);
  const lejos = p.kmh;
  expect(lejos).toBeGreaterThan(1);
  let volvio = false;
  for (let i = 0; i < 60 && !volvio; i++) {
    const antes = p.kmh;
    p.correr(0.5, 1);
    volvio = p.kmh < antes - 10;
  }
  expect(volvio).toBe(true);
  p.correr(0.5, 1);
  expect(p.t).toMatchObject({ modo: 'manual', puesta: 1 });
});

class Prueba {
  readonly s: SesionPrueba;
  readonly cambios: { s: number; de: number; a: number; kmh: number }[] = [];
  private reloj = 0;
  constructor(grafo: GrafoVehiculo, escenario = camino(0)) {
    this.s = new SesionPrueba(grafo, def, escenario, escenaMuda, () => {}, { f12: true, f13: true });
  }
  correr(segundos: number, acelerar: number): this {
    const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
    a.ejes.acelerar = acelerar;
    this.s.fijarAcciones(a);
    for (let i = 0; i < Math.round(segundos / DT); i++) {
      const antes = this.s.telemetria.transmisiones?.[0]?.cambio;
      this.s.avanzar(DT);
      this.reloj += DT;
      const { cambio } = this.t;
      if (cambio && !antes) this.cambios.push({ s: this.reloj, kmh: this.kmh, ...cambio });
    }
    return this;
  }
  get t() {
    return this.s.telemetria.transmisiones![0]!;
  }
  get kmh() {
    return this.s.telemetria.velocidadKmh;
  }
  /** Cuántas veces cambió de subir a bajar o al revés. */
  get vaYViene(): number {
    const sube = this.cambios.map((c) => c.a > c.de);
    return sube.filter((x, i) => i > 0 && x !== sube[i - 1]).length;
  }
}

const conCarga = (densidadKgM3: number): GrafoVehiculo => {
  const g = carroPesado();
  return { ...g, piezas: g.piezas.map((p) => (p.tipo === 'bloque' ? { ...p, parametros: { ...p.parametros!, densidadKgM3 } } : p)) };
};

describe('en automático', () => {
  it.each([
    // Más de 18 s en llano se sale del mapa y la prueba vuelve a empezar.
    ['en llano', camino(0), carroPesado(), 1],
    ['en llano, con medio acelerador', camino(0), carroPesado(), 0.5],
    ['en una cuesta del 20 %', camino(20), carroPesado(), 1],
    ['en la cuesta, con medio acelerador', camino(20), carroPesado(), 0.5],
    ['cargado, en llano', camino(0), conCarga(6000), 1],
    ['cargado, en la cuesta', camino(20), conCarga(6000), 1],
  ])('%s sube sin ir y venir', (_, escenario, grafo, gas) => {
    const p = new Prueba(grafo, escenario).correr(0.5, 0).correr(_.includes('cuesta') ? 40 : 18, gas);
    expect(p.t.modo).toBe('automatico');
    expect(p.t.puesta).toBeGreaterThanOrEqual(1);
    expect(p.kmh).toBeGreaterThan(3);
    expect(p.vaYViene).toBeLessThanOrEqual(1);
    for (const [i, c] of p.cambios.entries()) if (i) expect(c.s - p.cambios[i - 1]!.s).toBeGreaterThanOrEqual(ENTRE_CAMBIOS_S - DT / 2);
    p.s.salir();
  });

  it('en la cuesta se queda en una marcha que puede: no sube a la siguiente aunque el motor vaya cerca del corte', () => {
    const p = new Prueba(conCarga(6000), camino(20)).correr(30, 1);
    const cambios = p.cambios.length;
    p.correr(10, 1);
    expect(p.cambios).toHaveLength(cambios);
    expect(p.t.puesta).toBeLessThan(p.t.marchas);
    p.s.salir();
  });

  it('seguir pidiendo atrás tras parar pone la reversa, y nunca antes', () => {
    const p = new Prueba(carroPesado()).correr(4, 1);
    expect(p.kmh).toBeGreaterThan(15);
    p.correr(4, -1);
    const reversa = p.cambios.find((c) => c.a === REVERSA)!;
    expect(reversa.kmh).toBeLessThan(3);
    const z = p.s.sim.poseInterpolada(0, 1)!.posicion.z;
    p.correr(3, -1);
    expect(p.s.sim.poseInterpolada(0, 1)!.posicion.z).toBeLessThan(z);
    p.s.salir();
  });
});

describe('en Manual', () => {
  it('va por R, N, 1, 2… sin pasarse de los extremos, y pedir una marcha deja el automático', () => {
    const p = new Prueba(carroPesado()).correr(0.5, 0);
    const pide = (x: 'subir' | 'bajar' | number) => {
      p.s.marchas.pedir(x);
      p.correr(0.6, 0);
      return p.t.puesta;
    };
    expect([p.t.modo, p.t.puesta]).toEqual(['automatico', 1]);
    expect([pide('bajar'), pide('bajar'), pide('bajar')]).toEqual([NEUTRO, REVERSA, REVERSA]);
    expect(p.t.modo).toBe('manual');
    expect([pide('subir'), pide('subir')]).toEqual([NEUTRO, 1]);
    p.s.marchas.pedir(p.t.marchas);
    expect(p.s.marchas.pedidaDe(p.t.motor)!.pedida).toBe(p.t.marchas);
    p.s.marchas.pedir('subir');
    expect(p.s.marchas.pedidaDe(p.t.motor)!.pedida).toBe(p.t.marchas);
    p.s.salir();
  });

  it('andando no entra la reversa y dice por qué; parado, sí', () => {
    const p = new Prueba(carroPesado()).correr(3, 1);
    const { pedida } = p.s.marchas.pedidaDe(p.t.motor)!;
    expect(p.s.marchas.pedir(REVERSA)).toBe(MOTIVO_REVERSA);
    expect(p.s.marchas.pedidaDe(p.t.motor)).toEqual({ modo: 'automatico', pedida });
    p.s.marchas.fijarModo('manual');
    p.correr(6, -1);
    expect(p.kmh).toBeLessThan(1);
    expect(p.s.marchas.pedir(REVERSA)).toBeNull();
    p.correr(1, 0);
    expect(p.t.puesta).toBe(REVERSA);
    p.s.salir();
  });

  it('pasar a Manual deja la marcha que va, y atrás solo frena: ni cambia ni anda para atrás', () => {
    const p = new Prueba(carroPesado()).correr(5, 1);
    const { pedida } = p.s.marchas.pedidaDe(p.t.motor)!;
    p.s.marchas.fijarModo('manual');
    const cambios = p.cambios.length;
    p.correr(8, -1);
    expect(p.t).toMatchObject({ modo: 'manual', puesta: pedida });
    expect(p.cambios.length - cambios).toBeLessThanOrEqual(1);
    expect(p.kmh).toBeLessThan(0.5);
    p.s.salir();
  });

  it('en R, adelante es el gas y anda para atrás; atrás frena', () => {
    const p = new Prueba(carroPesado()).correr(0.5, 0);
    p.s.marchas.pedir(REVERSA);
    p.correr(4, 1);
    expect(p.s.sim.poseInterpolada(0, 1)!.posicion.z).toBeLessThan(-1);
    p.correr(4, -1);
    expect(p.kmh).toBeLessThan(0.5);
    p.s.salir();
  });

  it('reiniciar vuelve al automático', () => {
    const p = new Prueba(carroPesado()).correr(0.5, 0);
    p.s.marchas.pedir(2);
    p.correr(1, 1);
    const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
    a.pulsados.reiniciar = true;
    p.s.fijarAcciones(a);
    p.correr(1, 1);
    expect(p.t).toMatchObject({ modo: 'automatico', puesta: 1 });
    p.s.salir();
  });
});

describe('sin caja', () => {
  it('el carro de ejemplo no tiene marchas y anda igual que antes de F19', () => {
    const p = new Prueba(CARRO_EJEMPLO, SUELO_CON_RAMPA);
    const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
    a.ejes.acelerar = 1;
    a.ejes.girar = 0.3;
    p.s.fijarAcciones(a);
    for (let i = 0; i < 180; i++) p.s.avanzar(DT);
    expect(p.s.marchas.hay).toBe(false);
    expect(p.s.marchas.pedir('subir')).toBeNull();
    expect(p.s.telemetria.transmisiones).toBeUndefined();
    const { x, y, z } = p.s.sim.poseInterpolada(0, 1)!.posicion;
    // Medido en `develop` antes de este cambio (aad4c3c).
    expect([x, y, z].map((n) => Number(n.toFixed(5)))).toEqual([-11.98971, 0.1, 8.15922]);
    p.s.salir();
  });
});
