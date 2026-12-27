// Lo que se rompe en una transmisión armada, y cómo entra y sale del taller (F19, D-121, D-180).
import { beforeAll, describe, expect, it } from 'vitest';
import { accionesVacias } from '../../../src/contratos/entrada';
import { ROMPE_TRAS_S, type UsoPieza } from '../../../src/contratos/transmision';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { diagnosticarTaller } from '../../../src/diagnostico/diagnostico';
import { iniciarRapier } from '../../../src/fisica/simulacion';
import { SesionPrueba } from '../../../src/manejo/prueba';
import { SUELO_CON_RAMPA } from '../../../src/mundo/escenarios';
import { calcularHoja } from '../../../src/stats/calculo';
import { arbolesDeGiro } from '../../../src/transmision';
import { aplicarDano, danoEnGrafo, grafoConDano, reparar } from '../../../src/vehiculo/dano';
import { escenaMuda } from '../repeticion/ayudas';
import { carro, carroPesado, def, DT, manejar, MOTOR_GASOLINA, transmisionDe, U, type Ajustes } from './ayudas';

beforeAll(iniciarRapier);

/** Un cardán de fábrica que no da la talla. */
const CARDAN_DEBIL: Ajustes = { cardan: { cardanDiametroMm: 25, cardanParedMm: 1 } };

describe('a la medida del motor', () => {
  for (const [nombre, motor] of [['eléctrico', undefined], ['de gasolina', MOTOR_GASOLINA]] as const)
    for (const acople of ['embrague', 'convertidor'] as const)
      for (const cuesta of [0, 14])
        it(`motor ${nombre}, ${acople}, ${cuesta}°: 60 s a fondo con cambios y reversas, y no se rompe`, () => {
          const t = transmisionDe(carro({ acople: { acople } }), motor);
          const marchas = new Set<number>();
          let mas = 0;
          // Cada 20 s frena hasta parar, sale en reversa y vuelve a salir hacia adelante, siempre a fondo.
          const { paso } = manejar(t, 60, {
            cuesta,
            mu: 1.2,
            mando: (s) => (s % 20 > 15 ? -1 : 1),
            cada: (p) => {
              marchas.add(p.telemetria.puesta);
              mas = Math.max(mas, ...p.telemetria.usos.filter((u) => u.papel !== 'acople').map((u) => u.uso));
            },
          });
          expect(paso.telemetria.falta).toBeNull();
          expect(paso.telemetria.rotas).toEqual([]);
          expect(marchas.size).toBeGreaterThan(3);
          expect(mas).toBeGreaterThan(0.05);
        });
});

describe('una pieza débil', () => {
  it('se rompe tras 0,25 s seguidos por encima de lo que aguanta, la que marcaba el uso, y corta la fuerza', () => {
    const t = transmisionDe(carro(CARDAN_DEBIL));
    let pasada = 0;
    let masLarga = 0;
    let avisoAntes = false;
    let ultimo: UsoPieza | undefined;
    const { paso } = manejar(t, 4, {
      mu: 3,
      cada: (p) => {
        if (p.telemetria.falta) return;
        const u = p.telemetria.usos.find((x) => x.pieza === U.cardan)!;
        if (u.uso >= 0.85) avisoAntes = true;
        pasada = u.uso > 1 ? pasada + DT : 0;
        masLarga = Math.max(masLarga, pasada);
        ultimo = u;
      },
    });
    expect(avisoAntes).toBe(true);
    // El paso en que se rompe ya sale con la falta: hasta el anterior llevaba uno menos.
    expect(masLarga).toBeCloseTo(ROMPE_TRAS_S - DT, 5);
    expect(paso.telemetria.rotas).toHaveLength(1);
    expect(paso.telemetria.rotas[0]).toMatchObject({ pieza: U.cardan, papel: 'cardan', unidad: 'N·m', tramo: { por: 'union', uid: 'u6' } });
    expect(paso.telemetria.rotas[0]!.uso).toBeGreaterThan(1);
    expect(ultimo!.pieza).toBe(U.cardan);
    expect(paso.telemetria.falta).toMatchObject({ codigo: 'rota', pieza: U.cardan });
    for (const r of paso.ruedas) expect(r.parNm).toBeLessThan(5);
  });

  it('con «Irrompible» el uso pasa de 1 y no se rompe', () => {
    const t = transmisionDe({ ...carro(CARDAN_DEBIL), irrompible: true });
    let mas = 0;
    const { velMs, paso } = manejar(t, 4, { mu: 3, cada: (p) => (mas = Math.max(mas, ...p.telemetria.usos.map((u) => u.uso))) });
    expect(mas).toBeGreaterThan(1.5);
    expect(paso.telemetria.falta).toBeNull();
    expect(velMs).toBeGreaterThan(5);
  });

  it('el embrague que no alcanza patina y no se parte', () => {
    const t = transmisionDe(carro({ acople: { embragueDiametroMm: 120, embragueDiscos: 1 } }));
    let patina = 0;
    const { paso } = manejar(t, 6, { mu: 3, masaKg: 2500, cada: (p) => (patina += p.telemetria.patina > 0.1 ? DT : 0) });
    expect(patina).toBeGreaterThan(0.5);
    expect(paso.telemetria.falta).toBeNull();
  });
});

describe('de la prueba al taller', () => {
  function romper(a: Ajustes): { grafo: GrafoVehiculo; roto: GrafoVehiculo; causa: string } {
    const grafo = { ...carroPesado(a) };
    const copia = JSON.stringify(grafo);
    const s = new SesionPrueba(grafo, def, SUELO_CON_RAMPA, escenaMuda, () => {}, { f12: true, f13: true });
    const m = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
    for (let i = 0; i < 300; i++) {
      m.ejes.acelerar = i > 30 ? 1 : 0;
      s.fijarAcciones(m);
      s.avanzar(DT);
    }
    const t = s.telemetria.transmisiones![0]!;
    const dano = s.sim.danoDePrueba();
    s.salir();
    expect(JSON.stringify(grafo)).toBe(copia);
    return { grafo, roto: aplicarDano(grafo, dano), causa: t.rotas[0]!.pieza };
  }

  it('entra con `rota` en su unión, el taller dice qué pasó y «Reparar» lo deja como estaba', () => {
    const { grafo, roto, causa } = romper(CARDAN_DEBIL);
    expect(causa).toBe(U.cardan);
    expect(danoEnGrafo(roto).rotas).toEqual(['u6']);
    const hoja = calcularHoja(roto, def);
    expect(hoja.parRueda).toMatchObject({ valor: null, motivo: expect.stringContaining('rota') });
    expect(diagnosticarTaller(roto, def, hoja).causantes[0]!.uid).toBe(U.cardan);
    expect(reparar(roto, null)).toMatchObject({ grafo, uniones: 1 });
  });

  it('si llega por un giro, el daño va en el giro', () => {
    const { grafo, roto, causa } = romper({ diferencial: { coronaMm: 80 } });
    expect(causa).toBe(U.diferencial);
    expect(danoEnGrafo(roto).rotas).toEqual(['g1']);
    expect(grafoConDano(roto)).toBe(true);
    expect(arbolesDeGiro(roto, def)[0]!.falta).toMatchObject({ codigo: 'rota', pieza: U.diferencial });
    expect(diagnosticarTaller(roto, def, calcularHoja(roto, def)).causantes[0]!.uid).toBe(U.diferencial);
    expect(reparar(roto, [U.diferencial])).toMatchObject({ grafo, uniones: 1 });
  });
});
