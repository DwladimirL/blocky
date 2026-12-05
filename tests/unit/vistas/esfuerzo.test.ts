// BL-T7-DATOS · capa de esfuerzo (criterio 3 de F7): el uso de cada pieza es el de la telemetría y el del diagnóstico (±1 %), en la prueba y en el taller;
// una pieza sin capacidad calculable sale null con su motivo, nunca 0.
import { beforeAll, describe, expect, it } from 'vitest';
import { nivelDeUso } from '../../../src/contratos/diagnostico';
import type { Telemetria } from '../../../src/contratos/fisica';
import { colorEsfuerzo, erroresEsfuerzo } from '../../../src/contratos/vistas';
import {
  CARRO_ESFUERZO_EJEMPLO,
  ESFUERZO_CARRO_EJEMPLO,
  ESFUERZO_EJE_PASADO_EJEMPLO,
  TELEMETRIA_ESFUERZO_EJEMPLO,
  TELEMETRIA_EJE_PASADO_EJEMPLO,
} from '../../../src/contratos/ejemplos/vistas';
import { TELEMETRIA_EJEMPLO } from '../../../src/contratos/ejemplos';
import { diagnosticarPrueba, diagnosticarTaller } from '../../../src/diagnostico/diagnostico';
import { camionDeReferencia } from '../../../src/mundo/camion-referencia';
import { calcularHoja } from '../../../src/stats/calculo';
import { calcularEsfuerzo, MOTIVO_SIN_CATALOGO, tramoEsfuerzo } from '../../../src/vistas';
import { Banco, iniciarRapier } from '../tren/ayudas';
import { cerca, def } from './ayudas';

beforeAll(async () => {
  await iniciarRapier();
});

describe('esfuerzo con los ejemplos del contrato', () => {
  it('el carro con el eje al 95 % da lo esperado por pieza, en el orden del grafo, y pasa su validador', () => {
    const e = calcularEsfuerzo(CARRO_ESFUERZO_EJEMPLO, def, TELEMETRIA_ESFUERZO_EJEMPLO);
    expect(erroresEsfuerzo(e)).toEqual([]);
    expect(e.map((x) => x.uid)).toEqual(CARRO_ESFUERZO_EJEMPLO.piezas.map((p) => p.uid));
    for (const esperado of ESFUERZO_CARRO_EJEMPLO) {
      const x = e.find((y) => y.uid === esperado.uid)!;
      if (esperado.uso === null) expect(x.uso).toBeNull();
      else expect(cerca(x.uso!, esperado.uso)).toBe(true);
    }
    expect(colorEsfuerzo(e.find((x) => x.uid === 'x1')!.uso).nivel).toBe('amarillo');
  });

  it('el eje pasado sale en rojo (112 %), con lo pedido y lo que aguanta en N·m', () => {
    const e = calcularEsfuerzo(CARRO_ESFUERZO_EJEMPLO, def, TELEMETRIA_EJE_PASADO_EJEMPLO);
    expect(erroresEsfuerzo(e)).toEqual([]);
    const x1 = e.find((x) => x.uid === 'x1')!;
    const esperado = ESFUERZO_EJE_PASADO_EJEMPLO.find((x) => x.uid === 'x1')!;
    expect(cerca(x1.uso!, esperado.uso!)).toBe(true);
    expect(x1.pedido).toBe(3918);
    expect(x1.capacidad).toBe(3498);
    expect(x1.unidad).toBe('N·m');
    expect(colorEsfuerzo(x1.uso).nivel).toBe('rojo');
    expect(tramoEsfuerzo(x1.uso)).toBe('diag-pasado');
  });

  it('una pieza sin capacidad calculable sale null con su motivo, nunca 0 (gris, «—»)', () => {
    for (const t of [TELEMETRIA_ESFUERZO_EJEMPLO, null]) {
      const z1 = calcularEsfuerzo(CARRO_ESFUERZO_EJEMPLO, def, t).find((x) => x.uid === 'z1')!;
      expect(z1.uso).toBeNull();
      expect(z1.motivo).toBe(MOTIVO_SIN_CATALOGO);
      expect(colorEsfuerzo(z1.uso).desde).toBe('esfuerzo-sin-dato');
      expect(tramoEsfuerzo(z1.uso)).toBe('esfuerzo-sin-dato');
    }
  });

  it('un actuador sale con lo que pide su carga contra lo que da (como el diagnóstico)', () => {
    const t: Telemetria = { ...TELEMETRIA_EJEMPLO, actuadores: [{ uid: 'b1', unidad: 'm', posicion: 0, objetivo: 0.1, velocidad: 0, esfuerzo: 900, esfuerzoMax: 1000, esfuerzoPedido: 900, llego: false }] };
    const b1 = calcularEsfuerzo(CARRO_ESFUERZO_EJEMPLO, def, t).find((x) => x.uid === 'b1')!;
    expect(b1).toMatchObject({ uso: 0.9, pedido: 900, capacidad: 1000, unidad: 'N' });
  });
});

describe('rampa por tramos de 20 % (CapasAnalisis.md)', () => {
  it('cada tramo bajo el amarillo y, desde ahí, el mismo nivel que el diagnóstico', () => {
    expect(tramoEsfuerzo(0)).toBe('esfuerzo-bajo');
    expect(tramoEsfuerzo(0.19)).toBe('esfuerzo-bajo');
    expect(tramoEsfuerzo(0.2)).toBe('esfuerzo-1');
    expect(tramoEsfuerzo(0.4)).toBe('esfuerzo-2');
    expect(tramoEsfuerzo(0.6)).toBe('esfuerzo-3');
    expect(tramoEsfuerzo(0.79)).toBe('esfuerzo-3');
    for (const u of [0.8, 0.95, 0.999, 1, 1.12, 3]) {
      const nivel = nivelDeUso(u);
      expect(tramoEsfuerzo(u)).toBe(nivel === 'rojo' ? 'diag-pasado' : 'diag-cerca');
      expect(colorEsfuerzo(u).nivel).toBe(nivel);
    }
  });
});

describe('criterio 3: el mismo uso que el diagnóstico (±1 %) en un vehículo simulado', () => {
  for (const [nombre, materialEje] of [['con el eje de aluminio', undefined], ['con el eje trasero de madera (rojo)', 'madera']] as const) {
    it(`el camión de dos motores, ${nombre}, durante 2 s a fondo`, () => {
      const grafo = camionDeReferencia(materialEje ? { materialEje } : {});
      const hoja = calcularHoja(grafo, def);
      const b = new Banco(grafo);
      b.correr(60, {});
      let comparadas = 0;
      let rojas = 0;
      b.correr(120, { acelerar: 1 }, (r, i) => {
        const t = r.telemetria;
        const e = calcularEsfuerzo(grafo, def, t);
        expect(erroresEsfuerzo(e)).toEqual([]);
        // Cada pieza de la telemetría lleva su cifra tal cual.
        for (const u of t.usoCapacidad ?? []) expect(cerca(e.find((x) => x.uid === u.uid)!.uso!, u.uso)).toBe(true);
        // Y cada pieza que marca el diagnóstico, la misma cifra y el mismo nivel.
        const d = diagnosticarPrueba({ grafo, def, telemetria: t, hoja, acelerador: 1, tiempoMs: (60 + i) * (1000 / 60) });
        for (const m of d.marcadas) {
          const x = e.find((y) => y.uid === m.uid)!;
          expect(cerca(x.uso!, m.uso)).toBe(true);
          expect(colorEsfuerzo(x.uso).nivel).toBe(m.nivel);
          comparadas++;
          if (m.nivel === 'rojo') rojas++;
        }
      });
      b.liberar();
      if (materialEje) {
        expect(comparadas).toBeGreaterThan(0);
        expect(rojas).toBeGreaterThan(0);
      }
    });
  }

  it('en el taller, las piezas del camino de fuerza dan el uso que estima el diagnóstico sin simular (±1 %)', () => {
    const grafo = camionDeReferencia({ materialEje: 'madera' });
    const e = calcularEsfuerzo(grafo, def, null);
    expect(erroresEsfuerzo(e)).toEqual([]);
    const d = diagnosticarTaller(grafo, def, calcularHoja(grafo, def));
    const motores = new Set(grafo.piezas.filter((p) => def(p.tipo)?.categoria === 'motor-cilindros').map((p) => p.uid));
    // Los motores pueden ir marcados por la cuesta de referencia (par que falta, no capacidad): esa marca no es de la capa de esfuerzo.
    const marcadas = d.marcadas.filter((m) => !motores.has(m.uid));
    expect(marcadas.length).toBeGreaterThan(0);
    for (const m of marcadas) {
      const x = e.find((y) => y.uid === m.uid)!;
      expect(cerca(x.uso!, m.uso)).toBe(true);
      expect(colorEsfuerzo(x.uso).nivel).toBe(m.nivel);
    }
    const eje = e.find((x) => x.uid === 'eje-tras')!;
    expect(eje.uso).toBeGreaterThan(1);
    expect(eje.unidad).toBe('N·m');
    expect(cerca(eje.pedido! / eje.capacidad!, eje.uso!)).toBe(true);
  });

  it('en el taller, sin motor de cilindros, las piezas con capacidad van en 0 (azul) y no inventan uso', () => {
    const e = calcularEsfuerzo(CARRO_ESFUERZO_EJEMPLO, def, null);
    for (const x of e) if (x.uid !== 'z1') expect(x.uso).toBe(0);
  });
});
