// Lo que suma la transmisión armada a un paso de la física, y el paso entero de un vehículo de 100 piezas que la lleva (F19, D-172).
import { beforeAll, describe, expect, it } from 'vitest';
import { accionesVacias } from '../../../src/contratos/entrada';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { iniciarRapier } from '../../../src/fisica/simulacion';
import { SesionPrueba } from '../../../src/manejo/prueba';
import { SUELO_CON_RAMPA } from '../../../src/mundo/escenarios';
import { escenaMuda } from '../repeticion/ayudas';
import { carroPesado, def, DT, manejar, MOTOR_GASOLINA, transmisionDe, U } from './ayudas';

/** Los topes son del encargo; ×3 en el CI, como en `giro-armado/ritmo.test.ts`: ahí la máquina no es la nuestra. */
const MARGEN = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.CI ? 3 : 1;
const p90 = (ms: number[]) => ms.sort((a, b) => a - b)[Math.floor(0.9 * (ms.length - 1))]!;

beforeAll(iniciarRapier);

describe('ritmo de la transmisión armada', () => {
  it('suma 0,2 ms o menos por paso (p90)', () => {
    const t = transmisionDe(carroPesado({ acople: { acople: 'convertidor' }, diferencial: { diferencial: 'autoblocante' } }), MOTOR_GASOLINA);
    const paso = t.paso.bind(t);
    const ms: number[] = [];
    t.paso = (e) => {
      const antes = performance.now();
      const r = paso(e);
      ms.push(performance.now() - antes);
      return r;
    };
    manejar(t, 40, { mando: (s) => (s % 20 > 15 ? -1 : 1) });
    const x = p90(ms.slice(120));
    console.log(`[transmision] suma ${x.toFixed(4)} ms por paso, p90`);
    expect(x).toBeLessThanOrEqual(0.2 * MARGEN);
  });

  it('el paso entero con 100 piezas, 4 ms o menos (p90)', () => {
    const g = carroPesado();
    const faltan = 100 - g.piezas.length;
    // Cuatro torres de bloques livianos sobre el chasis de en medio y el de atrás.
    const carga: GrafoVehiculo['piezas'] = Array.from({ length: faltan }, (_, i) => ({ uid: `x${i}`, tipo: 'bloque', posicion: [(i % 2) * 0.4 - 0.2, 0.9 + 0.1 * Math.floor(i / 4), -0.9 + 0.4 * (Math.floor(i / 2) % 2)], rotacion: [0, 0, 0], enGrilla: false, parametros: { escala: [0.7, 0.2, 0.7], ahusado: 0, densidadKgM3: 50 } }));
    const uniones: GrafoVehiculo['uniones'] = carga.map((p, i) => ({ uid: `ux${i}`, tipo: 'fija', a: { pieza: i < 4 ? U.chasisMedio : `x${i - 4}`, punto: 'y+' }, b: { pieza: p.uid, punto: 'y-' } }));
    const grafo = { ...g, piezas: [...g.piezas, ...carga], uniones: [...g.uniones, ...uniones] };
    expect(grafo.piezas).toHaveLength(100);
    const s = new SesionPrueba(grafo, def, SUELO_CON_RAMPA, escenaMuda, () => {}, { f12: true, f13: true });
    const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
    a.ejes.acelerar = 1;
    a.ejes.girar = 0.3;
    s.fijarAcciones(a);
    const ms: number[] = [];
    for (let i = 0; i < 600; i++) {
      s.avanzar(DT);
      if (i >= 60) ms.push(s.telemetria.tiempoPasoMs);
    }
    expect(s.telemetria.transmisiones).toHaveLength(1);
    const x = p90(ms);
    console.log(`[transmision] paso entero con 100 piezas: p90 ${x.toFixed(3)} ms`);
    expect(x).toBeLessThanOrEqual(4 * MARGEN);
    s.salir();
  });
});
