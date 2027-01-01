// BL-T24-SONIDO · el motor suena en el vehículo como en su taller: con los 37 motores de fábrica, el sintetizador recibe la misma configuración, los mismos estados y los mismos golpes.
import { describe, expect, it } from 'vitest';
import type { EstadoMotorPropio } from '../../../src/contratos/motor-propio';
import { CARRO_MOTOR_PROPIO_EJEMPLO, ESTADO_EN_MARCHA_EJEMPLO, MOTORES_PROPIOS_EJEMPLO, TONO_EJEMPLO } from '../../../src/contratos/ejemplos/motor-propio';
import { CATALOGO_CON_CINTA, cargarCatalogo } from '../../../src/catalogo';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { configPropia } from '../../../src/motor-propio/limpiar';
import { lecturaDe, MotorQueSuena, transmisionQueSuena } from '../../../src/perezoso/sonido-motor';
import { configSonido } from '../../../src/taller-motores/a-sonido';
import { calcular } from '../../../src/taller-motores/calculo';
import { MESA_NORMAL } from '../../../src/taller-motores/capas';
import { Marcha } from '../../../src/taller-motores/marcha';
import { DE_FABRICA, normalizar } from '../../../src/taller-motores/modelo';
import { Sensacion } from '../../../src/taller-motores/sensacion';
import { EN_SILENCIO, Sintetizador } from '../../../src/taller-motores/sintesis';
import { TONO_NORMAL, type Tono } from '../../../src/taller-motores/receta';
import { CLAVES_TRANSMISION } from '../../../src/taller-motores/transmision';

/** Lo que FUERZA publica en cada cuadro, sacado aquí de la marcha del taller: son los mismos nombres. */
function publica(m: Marcha, sucesos: EstadoMotorPropio['sucesos']): EstadoMotorPropio {
  const e: Record<string, unknown> = { ...ESTADO_EN_MARCHA_EJEMPLO };
  for (const k of Object.keys(e)) if (k in m) e[k] = (m as unknown as Record<string, unknown>)[k];
  return { ...e, pieza: 'm', sucesos } as EstadoMotorPropio;
}

describe('igual que en el taller de motores', () => {
  it('son 37', () => expect(DE_FABRICA).toHaveLength(37));

  for (const [i, f] of DE_FABRICA.entries()) {
    it(f.id, () => {
      const c = normalizar(f.config);
      const r = calcular(c);
      // Uno de cada dos, con su propio sonido.
      const tono: Tono = i % 2 ? TONO_EJEMPLO : TONO_NORMAL;
      const delVehiculo = { ...Object.fromEntries(CLAVES_TRANSMISION.map((k) => [k, c[k]])), radioRuedaM: c.radioRuedaM };
      const mio = new MotorQueSuena({ config: configPropia(c), cajaM: [1, 1, 1], ciguenalM: 0, masaKg: 1, ...(i % 2 ? { tono } : {}) }, delVehiculo);
      expect(mio.config).toEqual(configSonido(c, r, tono.perillas, tono.mezcla, tono.aires, { ...MESA_NORMAL, nivel: tono.capas, apagadas: tono.apagadas }, tono.toque));

      const m = new Marcha(c);
      const suya = new Sensacion();
      const dt = 1 / 60;
      let golpes = 0;
      let vueltas = 0;
      m.encender();
      for (let q = 0; q < 12 * 60; q++) {
        const s = q * dt;
        // Arranca, acelera, sube y baja marchas, suelta, corta arriba y se apaga.
        m.gas = s < 1.5 ? 0 : s < 7 ? 1 : s < 8 ? 0 : s < 10 ? 0.6 : 0;
        if (s > 2 && s < 7 && q % 45 === 0) m.subir();
        if (s > 8 && s < 10 && q % 50 === 0) m.bajar();
        if (q === 11 * 60) m.apagar();
        m.avanzar(dt);
        const sucesos = m.sacarSucesos();
        const esperados = suya.avanzar(dt, m, c, r, sucesos);
        const van = mio.avanzar(dt, publica(m, sucesos));
        expect(van).toEqual(esperados);
        expect(mio.estado).toEqual(suya.estado);
        golpes += van.length;
        vueltas = Math.max(vueltas, m.rpm);
      }
      // Que de verdad haya sonado algo que comparar.
      if (r.enciende) expect(golpes).toBeGreaterThan(3);
      expect(vueltas).toBeGreaterThan(100);
    });
  }
});

describe('la transmisión que suena es la del vehículo', () => {
  const def = cargarCatalogo(CATALOGO_CON_CINTA).obtener;
  const ID_PIEZA_MOTOR = CATALOGO_CON_CINTA.piezas.find((p) => p.categoria === 'motor-cilindros')!.id;
  // El árbol de giro conoce el motor propio cuando llega FUERZA; el camino es el mismo con un motor de catálogo en su lugar.
  const g: GrafoVehiculo = { ...CARRO_MOTOR_PROPIO_EJEMPLO, piezas: CARRO_MOTOR_PROPIO_EJEMPLO.piezas.map((p) => (p.uid === 'm1' ? { ...p, tipo: ID_PIEZA_MOTOR, motorPropio: undefined } : p.uid === 'c2' ? { ...p, transmision: { marchas: [4, 2, 1.1], engranes: 'rectos', cambioMs: 80 } } : p)) };

  it('trae las marchas de la caja, la relación del diferencial, el cardán y el radio de la llanta', () => {
    const t = transmisionQueSuena(g, def, 'm1');
    expect(t).toMatchObject({ marchas: [4, 2, 1.1], engranes: 'rectos', cambioMs: 80 });
    expect(t.relacionFinal).toBeGreaterThan(1);
    expect(t.cardanLargoM).toBeGreaterThan(0.2);
    expect(t.radioRuedaM).toBeGreaterThan(0.1);
    expect(t).not.toHaveProperty('reversa');
    const suena = new MotorQueSuena(MOTORES_PROPIOS_EJEMPLO.v8, t);
    expect(suena.config.rectos).toBe(true);
    expect(suena.config.cambioLento).toBeLessThan(0.1);
  });

  it('sin transmisión no hay nada que oír de ella', () => {
    expect(transmisionQueSuena({ ...g, giros: [], uniones: [] }, def, 'm1')).toEqual({});
  });
});

describe('lo que el taller de motores no tiene', () => {
  const nuevo = () => new MotorQueSuena(MOTORES_PROPIOS_EJEMPLO.v8);
  const numeros = (x: object) => Object.values(x).every((v) => typeof v !== 'number' || Number.isFinite(v));

  it('reversa, de una marcha a neutro y marchas que su caja no conoce: todo son números', () => {
    for (const cambio of [
      { marcha: -1, haciaMarcha: -1, velMs: -4, rpmCardan: -500 },
      { marcha: 1, haciaMarcha: 0, cambiando: 0.1 },
      { marcha: 1, haciaMarcha: -1, cambiando: 0.1 },
      { marcha: 9, haciaMarcha: 9 },
    ]) {
      const m = nuevo();
      m.avanzar(1 / 60, { ...ESTADO_EN_MARCHA_EJEMPLO, ...cambio });
      expect(numeros(m.estado)).toBe(true);
      expect(m.estado.cardanHz).toBeGreaterThan(0);
      expect(m.estado.pinionHz).toBeGreaterThan(0);
    }
  });

  it('hacia adelante la lectura pasa tal cual', () => expect(lecturaDe(ESTADO_EN_MARCHA_EJEMPLO)).toBe(ESTADO_EN_MARCHA_EJEMPLO));
  it('EN_SILENCIO no suena', () => {
    const s = new Sintetizador(24000);
    s.configurar(nuevo().config);
    s.fijar(EN_SILENCIO);
    const [l, r] = [new Float32Array(2400), new Float32Array(2400)];
    s.procesar(l, r);
    expect(Math.max(...l.map(Math.abs))).toBeLessThan(1e-3);
  });
});
