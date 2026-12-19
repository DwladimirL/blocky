// BL-T13-BANDERA (A3 de la puerta de F13, criterio 13): cuando la prueba da «Se hunde», el diagnóstico lo dice con su cifra, como la banda A8 y la línea de
// «Se soltó»: «Se hunde: masa 6 018 kg contra 1 225 kg de empuje; le faltan 4 793 kg». El recorrido en Chromium (carro de acero en el Lago) está en
// `tests/e2e/f13.cjs`.
import { beforeAll, describe, expect, it } from 'vitest';
import { cargarCatalogo, CATALOGO_F13 } from '../../../src/catalogo';
import { accionesVacias } from '../../../src/contratos/entrada';
import { CARRO_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { EscenarioMundo } from '../../../src/contratos/mundo';
import type { Telemetria } from '../../../src/contratos/fisica';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { anotarSeHunde, diagnosticarPrueba, reiniciarDiagnosticoDePrueba, textoSeHundeDiagnostico } from '../../../src/diagnostico/diagnostico';
import { cargasIniciales, repartirEnergia } from '../../../src/energia/red';
import { iniciarRapier, SimulacionVehiculo } from '../../../src/fisica/simulacion';
import { avisoSeHunde } from '../../../src/manejo/prueba';
import { generarOrdenes } from '../../../src/manejo/ordenes';
import { LAGO } from '../../../src/mundo/escenarios';
import { masaVehiculoKg } from '../../../src/stats/agua';
import { calcularHojaCarro } from '../../../src/stats/carro';
import { htmlDiagnostico, nivelDeAviso } from '../../../src/ui/diagnostico-html';

const def = cargarCatalogo(CATALOGO_F13).obtener;
const quieto: Telemetria = { velocidadKmh: 0, altitudM: 0, aceleracionG: 0, inclinacionGrados: 0, tiempoPasoMs: 1 };
const carroDeAcero = (): GrafoVehiculo => {
  const g: GrafoVehiculo = structuredClone(CARRO_EJEMPLO);
  for (const p of g.piezas) if (def(p.tipo)?.materialesPermitidos?.includes('acero')) p.material = 'acero';
  return g;
};
const enElAgua = (e: EscenarioMundo, z = 30): EscenarioMundo => ({
  ...e,
  apariciones: [{ id: 'agua', posicion: [0, e.geometria.find((x) => x.tipo === 'agua')!.agua!.nivelM + 1, z], rumboGrados: 0 }],
});

describe('«Se hunde» en el diagnóstico (BL-T13-BANDERA, criterio 13 de F13)', () => {
  it('la línea dice masa contra empuje y cuánto le falta, en kg con espacio de miles desde 5 cifras (como la banda A8 y «Se soltó»)', () => {
    expect(textoSeHundeDiagnostico({ masaKg: 6018, faltanKg: 4793 })).toBe('Se hunde: masa 6018 kg contra 1225 kg de empuje; le faltan 4793 kg');
    expect(textoSeHundeDiagnostico({ masaKg: 16018, faltanKg: 14793 })).toBe('Se hunde: masa 16 018 kg contra 1225 kg de empuje; le faltan 14 793 kg');
  });

  it('con `seHunde` es el causante y el HTML del diagnóstico lo muestra (nivel «pasado»); sin hundirse, nada', () => {
    const g: GrafoVehiculo = structuredClone(CARRO_EJEMPLO);
    const hoja = calcularHojaCarro(g, def);
    reiniciarDiagnosticoDePrueba(g);
    const d = diagnosticarPrueba({ grafo: g, def, telemetria: quieto, hoja, acelerador: 0, tiempoMs: 0, seHunde: { masaKg: 6018, faltanKg: 4793 } });
    expect(d.causantes.map((c) => c.motivo)).toContain('Se hunde: masa 6018 kg contra 1225 kg de empuje; le faltan 4793 kg');
    expect(nivelDeAviso(d)).toBe('pasado');
    expect(htmlDiagnostico(d, false)).toContain('Se hunde: masa 6018 kg contra 1225 kg de empuje; le faltan 4793 kg');
    reiniciarDiagnosticoDePrueba(g);
    const sin = diagnosticarPrueba({ grafo: g, def, telemetria: quieto, hoja, acelerador: 0, tiempoMs: 0, seHunde: null });
    expect(sin.causantes.some((c) => c.motivo.startsWith('Se hunde'))).toBe(false);
  });

  it('lo que anota la prueba (`anotarSeHunde`) lo lee el diagnóstico hasta reiniciar; sin cifra o con 0 kg no anota', () => {
    const g: GrafoVehiculo = structuredClone(CARRO_EJEMPLO);
    const hoja = calcularHojaCarro(g, def);
    const diag = () => diagnosticarPrueba({ grafo: g, def, telemetria: quieto, hoja, acelerador: 0, tiempoMs: 0 });
    reiniciarDiagnosticoDePrueba(g);
    anotarSeHunde({ masaKg: 900, faltanKg: 300 });
    expect(diag().causantes[0]?.motivo).toBe('Se hunde: masa 900 kg contra 600 kg de empuje; le faltan 300 kg');
    reiniciarDiagnosticoDePrueba(g);
    expect(diag().causantes.some((c) => c.motivo.startsWith('Se hunde'))).toBe(false);
    anotarSeHunde({ masaKg: 900, faltanKg: 0 });
    expect(diag().causantes.some((c) => c.motivo.startsWith('Se hunde'))).toBe(false);
    anotarSeHunde({ masaKg: 900, faltanKg: 300 });
    anotarSeHunde(null);
    expect(diag().causantes.some((c) => c.motivo.startsWith('Se hunde'))).toBe(false);
  });

  describe('con la física: un carro de acero en el Lago', () => {
    beforeAll(async () => {
      await iniciarRapier();
    });

    it('da «se-hunde» y el diagnóstico dice las mismas cifras que la banda A8', () => {
      const g = carroDeAcero();
      const sim = new SimulacionVehiculo(g, def, enElAgua(LAGO), { f13: true });
      let carga = cargasIniciales(g, def);
      let hundio = false;
      for (let i = 0; i < 60 * 8 && !hundio; i++) {
        const o = generarOrdenes(accionesVacias({ modo: 'manejo', vehiculo: 'tierra' }), g, def, i);
        const r = repartirEnergia(g, def, o, carga, 1 / 60);
        carga = r.cargaWh;
        hundio = sim.avanzar(o, r.reparto).avisos.includes('se-hunde');
      }
      expect(hundio).toBe(true);
      const faltan = sim.faltaEmpujeKg!;
      const masa = masaVehiculoKg(g, def);
      sim.liberar();
      reiniciarDiagnosticoDePrueba(g);
      anotarSeHunde({ masaKg: masa, faltanKg: faltan });
      const d = diagnosticarPrueba({ grafo: g, def, telemetria: quieto, hoja: calcularHojaCarro(g, def), acelerador: 0, tiempoMs: 0 });
      const linea = d.causantes.find((c) => c.motivo.startsWith('Se hunde'))!.motivo;
      console.info(`[BL-T13-BANDERA] carro de acero en el Lago: ${linea}`);
      const banda = avisoSeHunde(faltan, masa);
      // Las mismas tres cifras que la banda A8 (masa, empuje y lo que falta).
      for (const n of linea.match(/\d[\d ]*\d|\d/g)!) expect(`${banda.titulo} ${banda.cifra}`).toContain(n);
      reiniciarDiagnosticoDePrueba(g);
    });
  });
});
