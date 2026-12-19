// BL-VR-16: el aviso de daño descartado al abrir un plano (igual que el de cintas, `avisosDescartadosAlAbrir` de `src/arranque/planos.ts`) y el terreno «Pared»
// para chocar de frente y ver «Se soltó» sin ganchos de depuración.
import { beforeAll, describe, expect, it } from 'vitest';
import { avisosDescartadosAlAbrir } from '../../../src/arranque/planos';
import { cargarCatalogo, CATALOGO_F13 } from '../../../src/catalogo';
import { accionesVacias, type AccionesEntrada } from '../../../src/contratos/entrada';
import { CARRO_EJEMPLO } from '../../../src/contratos/ejemplos';
import { FORMATO_GRAFO, VERSION_GRAFO, type GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { cargasIniciales, repartirEnergia } from '../../../src/energia/red';
import { iniciarRapier, SimulacionVehiculo } from '../../../src/fisica/simulacion';
import { generarOrdenes } from '../../../src/manejo/ordenes';
import { ESCENARIOS, escenarioPorId, PARED, terrenosDeClima } from '../../../src/mundo/escenarios';
import { leerGrafo, motivoCintasDescartadas, motivoDanosDescartados } from '../../../src/vehiculo/serializacion';

const cat = cargarCatalogo(CATALOGO_F13);
const def = cat.obtener;
const plano = (g: GrafoVehiculo) => JSON.stringify({ formato: FORMATO_GRAFO, version: VERSION_GRAFO, grafo: g });
const leer = (g: GrafoVehiculo) => leerGrafo(plano(g), (t) => !!def(t));

describe('aviso de daño descartado al abrir un plano (pedido de BL-T13-CIERRE-B)', () => {
  it('un plano con daño mal armado da el aviso de `motivoDanosDescartados`, como el de cintas', () => {
    const g: GrafoVehiculo = structuredClone(CARRO_EJEMPLO);
    (g.piezas[0] as { dano?: unknown }).dano = { abolladura: 5, punto: [0, 0, 0] };
    const r = leer(g);
    expect(avisosDescartadosAlAbrir(r)).toEqual([motivoDanosDescartados(r)]);
    expect(avisosDescartadosAlAbrir(r)[0]).toBe('Una pieza o unión traía un daño que no se puede leer: se abre sin ese daño.');
  });

  it('con cintas y daño mal armados salen los dos, cintas primero; un plano limpio, ninguno', () => {
    const g: GrafoVehiculo = structuredClone(CARRO_EJEMPLO);
    (g.piezas[0] as { dano?: unknown }).dano = { abolladura: 0.5, punto: ['x', 0, 0] };
    (g.uniones[0] as { rota?: unknown }).rota = 'si';
    (g.piezas[1] as { cinta?: unknown }).cinta = { velocidadMs: 1 };
    const r = leer(g);
    const avisos = avisosDescartadosAlAbrir(r);
    expect(avisos).toHaveLength(2);
    expect(avisos[0]).toBe(motivoCintasDescartadas(r));
    expect(avisos[1]).toMatch(/^2 piezas o uniones traían un daño/);
    expect(avisosDescartadosAlAbrir(leer(structuredClone(CARRO_EJEMPLO)))).toEqual([]);
    expect(avisosDescartadosAlAbrir({ ok: false, motivo: 'x' } as ReturnType<typeof leerGrafo>)).toEqual([]);
  });
});

describe('terreno «Pared» (pedido de BL-T13-CIERRE-B)', () => {
  beforeAll(async () => {
    await iniciarRapier();
  });

  it('se abre con ?escenario=pared (con y sin ?f13) y no cambia la lista del carro ni la de «Clima y terreno»', () => {
    expect(escenarioPorId('pared')).toBe(PARED);
    expect(escenarioPorId('pared', { f13: true })).toBe(PARED);
    expect(ESCENARIOS).not.toContain(PARED);
    expect(terrenosDeClima()).not.toContain(PARED);
    const pared = PARED.geometria.find((g) => g.id === 'pared')!;
    expect(pared.medidas).toEqual([20, 3, 1]);
    // Cara de frente a 60 m de la aparición, dentro de los límites.
    expect(pared.posicion[2] - pared.medidas[2] / 2).toBe(60);
    expect(PARED.limites.radioM).toBeGreaterThan(61);
  });

  it('el carro de ejemplo acelera de frente contra la pared con ?f13: se para en ella y el golpe suelta piezas («Se soltó»)', () => {
    const g: GrafoVehiculo = structuredClone(CARRO_EJEMPLO);
    const sim = new SimulacionVehiculo(g, def, PARED, { f13: true });
    const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
    const acelerando: AccionesEntrada = { ...a, ejes: { ...a.ejes, acelerar: 1 } };
    let carga = cargasIniciales(g, def);
    const avisos: string[] = [];
    let vMax = 0;
    for (let i = 0; i < 60 * 15; i++) {
      const o = generarOrdenes(acelerando, g, def, i);
      const r = repartirEnergia(g, def, o, carga, 1 / 60);
      carga = r.cargaWh;
      const s = sim.avanzar(o, r.reparto);
      avisos.push(...s.avisos);
      vMax = Math.max(vMax, s.telemetria.velocidadKmh);
    }
    const z = sim.poseInterpolada(sim.idChasis, 1)!.posicion.z;
    console.info(`[BL-VR-16] Pared: ${(vMax / 3.6).toFixed(1)} m/s antes del golpe, chasis en z = ${z.toFixed(2)} m, ${sim.cortesDeLaPrueba.length} corte(s), avisos ${[...new Set(avisos)].join(', ')}`);
    expect(z).toBeLessThan(60);
    expect(z).toBeGreaterThan(55);
    expect(sim.cortesDeLaPrueba.length).toBeGreaterThan(0);
    expect(avisos).toContain('se-solto');
    sim.liberar();
  });
});
