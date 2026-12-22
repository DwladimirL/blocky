// BL-VR-25: al bajar por la rampa del Lago acelerando, «Falta fuerza» tapaba «Se hunde» en el diagnóstico unos 10 s (de 8,9 a 19,6 s en esta misma corrida).
// Su cuenta pone todo el peso sobre las ruedas y no descuenta lo que sostiene el agua: hundido no aplica. En seco sigue igual.
import { beforeAll, describe, expect, it } from 'vitest';
import { cargarCatalogo, CATALOGO_F13 } from '../../../src/catalogo';
import { accionesVacias } from '../../../src/contratos/entrada';
import { CARRO_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { Telemetria } from '../../../src/contratos/fisica';
import type { GrafoVehiculo, PiezaColocada, Union } from '../../../src/contratos/vehiculo';
import { anotarSeHunde, anotarSumergida, diagnosticarPrueba, reiniciarDiagnosticoDePrueba } from '../../../src/diagnostico/diagnostico';
import type { SeHundeDiagnostico } from '../../../src/diagnostico/diagnostico';
import { cargasIniciales, repartirEnergia } from '../../../src/energia/red';
import { iniciarRapier, SimulacionVehiculo } from '../../../src/fisica/simulacion';
import { generarOrdenes } from '../../../src/manejo/ordenes';
import { LAGO } from '../../../src/mundo/escenarios';
import { masaVehiculoKg } from '../../../src/stats/agua';
import { calcularHojaCarro } from '../../../src/stats/carro';

const def = cargarCatalogo(CATALOGO_F13).obtener;

/** El carro de acero de `tests/e2e/f13.cjs`: baja por la rampa con sus ruedas y, con dos bloques de acero, se hunde. */
function carroDeAcero(): GrafoVehiculo {
  const pieza = (uid: string, tipo: string, x: number, y: number, z: number, extra: Partial<PiezaColocada> = {}): PiezaColocada => ({ uid, tipo, posicion: [x, y, z], rotacion: [0, 0, 0], enGrilla: false, ...extra });
  const union = (uid: string, tipo: 'fija' | 'bisagra', a: string, pa: string, b: string, pb: string): Union => ({ uid, tipo, a: { pieza: a, punto: pa }, b: { pieza: b, punto: pb } });
  const controles = (p: string, acciones: ('acelerar' | 'girar' | 'frenar')[]) => acciones.map((accion) => ({ pieza: p, accion, invertir: false }));
  const acero = { enGrilla: true, material: 'acero' as const };
  return {
    ...structuredClone(CARRO_EJEMPLO),
    nombre: 'Carro de acero',
    piezas: [
      pieza('b1', 'bloque', 0.25, 0.25, 0.5, { enGrilla: true }),
      pieza('b2', 'bloque', -0.25, 0.25, 0.5, { enGrilla: true }),
      pieza('b3', 'bloque', 0.25, 0.25, 0, acero),
      pieza('b4', 'bloque', -0.25, 0.25, 0, acero),
      pieza('b5', 'bloque', 0.25, 0.25, -0.5, { enGrilla: true }),
      pieza('b6', 'bloque', -0.25, 0.25, -0.5, { enGrilla: true }),
      pieza('r1', 'rueda', 0.625, 0.25, 0.5, { rotacion: [0, 180, 0] }),
      pieza('r2', 'rueda', -0.625, 0.25, 0.5),
      pieza('r3', 'rueda', 0.625, 0.25, -0.5, { rotacion: [0, 180, 0] }),
      pieza('r4', 'rueda', -0.625, 0.25, -0.5),
      pieza('m1', 'motor-electrico', -0.25, 0.65, 0),
      pieza('e1', 'bateria', 0.25, 0.625, 0),
      pieza('h1', 'helice', 0, -0.05, -0.9),
    ],
    uniones: [
      union('u1', 'fija', 'b1', 'x-', 'b2', 'x+'),
      union('u2', 'fija', 'b3', 'x-', 'b4', 'x+'),
      union('u3', 'fija', 'b5', 'x-', 'b6', 'x+'),
      union('u4', 'fija', 'b1', 'z-', 'b3', 'z+'),
      union('u5', 'fija', 'b3', 'z-', 'b5', 'z+'),
      union('u6', 'fija', 'b2', 'z-', 'b4', 'z+'),
      union('u7', 'fija', 'b4', 'z-', 'b6', 'z+'),
      union('u8', 'bisagra', 'b1', 'x+', 'r1', 'eje'),
      union('u9', 'bisagra', 'b2', 'x-', 'r2', 'eje'),
      union('u10', 'bisagra', 'b5', 'x+', 'r3', 'eje'),
      union('u11', 'bisagra', 'b6', 'x-', 'r4', 'eje'),
      union('u12', 'fija', 'b4', 'y+', 'm1', 'base'),
      union('u13', 'fija', 'b3', 'y+', 'e1', 'base'),
      union('u14', 'bisagra', 'h1', 'eje', 'm1', 'base'),
    ],
    cables: [{ uid: 'c1', desde: 'e1', hasta: 'm1' }],
    controles: [...controles('m1', ['acelerar']), ...['r1', 'r2', 'r3', 'r4'].flatMap((r) => controles(r, ['acelerar', 'girar', 'frenar']))],
  };
}

describe('hundido, el diagnóstico dice «Se hunde» y no «Falta fuerza» (BL-VR-25)', () => {
  const enCuesta: Telemetria = { velocidadKmh: 0, altitudM: 0, aceleracionG: 0, inclinacionGrados: 30, tiempoPasoMs: 1 };
  const seHunde: SeHundeDiagnostico = { masaKg: 2195, faltanKg: 961 };
  /** Lo que dice tras 2 s a fondo en la cuesta (la espera de «Falta fuerza» es de 1 s). */
  const tras2s = (extra: { seHunde?: SeHundeDiagnostico | null; sumergida?: number }): string => {
    const g = carroDeAcero();
    const hoja = calcularHojaCarro(g, def);
    let texto = '';
    for (const tiempoMs of [0, 1000, 2000]) texto = diagnosticarPrueba({ grafo: g, def, telemetria: enCuesta, hoja, acelerador: 1, tiempoMs, ...extra }).causantes.map((c) => c.motivo).join(' | ');
    return texto;
  };

  it('en la misma cuesta: bajo el agua sale «Se hunde»; en seco, «Falta fuerza», aunque antes se haya hundido', () => {
    expect(tras2s({ seHunde, sumergida: 1 })).toMatch(/^Se hunde: masa 2195 kg contra 1234 kg de empuje; le faltan 961 kg$/);
    expect(tras2s({ seHunde: null, sumergida: 0 })).toMatch(/^Falta fuerza/);
    expect(tras2s({ seHunde, sumergida: 0.1 })).toMatch(/^Falta fuerza/);
    // Un anfibio que flota y no sube la rampa sí tiene «Falta fuerza».
    expect(tras2s({ seHunde: null, sumergida: 0.8 })).toMatch(/^Falta fuerza/);
  });

  it('sin el campo, usa lo que anotó la prueba en curso, y reiniciar lo borra', () => {
    anotarSeHunde(seHunde);
    anotarSumergida(1);
    expect(tras2s({})).toMatch(/^Se hunde/);
    anotarSumergida(Number.NaN);
    expect(tras2s({})).toMatch(/^Falta fuerza/);
    anotarSumergida(1);
    reiniciarDiagnosticoDePrueba(carroDeAcero());
    expect(tras2s({ seHunde })).toMatch(/^Falta fuerza/);
    reiniciarDiagnosticoDePrueba(carroDeAcero());
  });

  describe('con la física: el carro de acero baja al Lago a fondo', () => {
    beforeAll(async () => {
      await iniciarRapier();
    });

    it('desde el aviso «se-hunde», «Falta fuerza» no vuelve a salir y «Se hunde» ya está a los 0,1 s', () => {
      const g = carroDeAcero();
      const hoja = calcularHojaCarro(g, def);
      const sim = new SimulacionVehiculo(g, def, LAGO, { f13: true });
      reiniciarDiagnosticoDePrueba(g);
      let carga = cargasIniciales(g, def);
      let cifra: SeHundeDiagnostico | null = null;
      let avisoS: number | null = null;
      let diagnosticoS: number | null = null;
      let tapado = 0;
      for (let i = 0; i < 60 * 22; i++) {
        const acciones = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
        acciones.ejes.acelerar = 1;
        const o = generarOrdenes(acciones, g, def, i);
        const r = repartirEnergia(g, def, o, carga, 1 / 60);
        carga = r.cargaWh;
        const paso = sim.avanzar(o, r.reparto);
        if (paso.avisos.includes('se-hunde')) {
          cifra = { masaKg: masaVehiculoKg(g, def), faltanKg: sim.faltaEmpujeKg! };
          avisoS = i / 60;
        }
        const d = diagnosticarPrueba({ grafo: g, def, telemetria: paso.telemetria, hoja, acelerador: 1, tiempoMs: (i * 1000) / 60, seHunde: cifra, sumergida: sim.fraccionSumergida });
        if (avisoS === null) continue;
        if (diagnosticoS === null && d.causantes.some((c) => c.motivo.startsWith('Se hunde'))) diagnosticoS = i / 60;
        if (d.causantes.some((c) => c.motivo.startsWith('Falta fuerza'))) tapado++;
      }
      sim.liberar();
      expect(avisoS).not.toBeNull();
      expect(diagnosticoS).not.toBeNull();
      expect(diagnosticoS! - avisoS!).toBeLessThanOrEqual(0.1);
      expect(tapado).toBe(0);
    });
  });
});
