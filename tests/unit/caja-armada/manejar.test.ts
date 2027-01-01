// F19 (BL-T19-CAJA, D-172, D-177): el carro con la caja armada en la prueba de verdad: cambia solo, no suma cuerpos ni con «Mecanismos en vivo», no va hacia atrás sin reversa, y reconocerla
// en un vehículo de 100 piezas cabe en un cuadro.
import { beforeAll, describe, expect, it } from 'vitest';
import { accionesVacias } from '../../../src/contratos/entrada';
import { NEUTRO } from '../../../src/contratos/transmision';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { iniciarRapier, SimulacionVehiculo } from '../../../src/fisica/simulacion';
import { MOTIVO_SIN_REVERSA } from '../../../src/manejo/marchas';
import { SesionPrueba } from '../../../src/manejo/prueba';
import { SUELO_CON_RAMPA } from '../../../src/mundo/escenarios';
import { arbolesDeGiro } from '../../../src/transmision';
import { leerCajaDe } from '../../../src/transmision/caja-armada';
import { escenaMuda } from '../repeticion/ayudas';
import { CAJA_ARMADA_EJEMPLO } from '../../../src/contratos/ejemplos/transmision';
import { carroConCaja, carroConComprada, def, U } from './ayudas';

const DT = 1 / 60;
beforeAll(iniciarRapier);

const pesado = (g: GrafoVehiculo): GrafoVehiculo => ({ ...g, piezas: g.piezas.map((p) => (p.tipo === 'bloque' ? { ...p, parametros: { ...p.parametros!, densidadKgM3: 2000 } } : p)) });
const probar = (g: GrafoVehiculo) => new SesionPrueba(pesado(g), def, SUELO_CON_RAMPA, escenaMuda, () => {}, { f12: true, f13: true });
function correr(s: SesionPrueba, segundos: number, acelerar: number): void {
  const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
  a.ejes.acelerar = acelerar;
  s.fijarAcciones(a);
  for (let i = 0; i < Math.round(segundos / DT); i++) s.avanzar(DT);
}

describe('manejar con la caja armada', () => {
  it('arranca y sube de 1.ª a 2.ª solo, como con la comprada', () => {
    const s = probar(carroConCaja());
    expect(s.marchas.hay).toBe(true);
    correr(s, 1, 1);
    expect(s.telemetria.transmisiones![0]).toMatchObject({ marchas: 2, puesta: 1, falta: null });
    correr(s, 9, 1);
    expect(s.telemetria.transmisiones![0]!.puesta).toBe(2);
    const comprada = probar(carroConComprada([2, 1]));
    correr(comprada, 10, 1);
    expect(s.telemetria.velocidadKmh).toBeGreaterThan(20);
    expect(Math.abs(s.telemetria.velocidadKmh / comprada.telemetria.velocidadKmh - 1)).toBeLessThan(0.08);
  });

  it('pedir R dice que no tiene reversa, y atrás no la mueve', () => {
    const s = probar(carroConCaja());
    expect(s.marchas.pedir('bajar')).toBe(MOTIVO_SIN_REVERSA);
    expect(s.marchas.pedidaDe(U.motor)!.pedida).toBe(NEUTRO);
    s.marchas.fijarModo('automatico');
    correr(s, 3, -1);
    expect(s.telemetria.transmisiones![0]!.puesta).toBe(NEUTRO);
    expect(Math.abs(s.telemetria.velocidadKmh)).toBeLessThan(1);
  });

  it('no suma cuerpos a la física, con y sin «Mecanismos en vivo»', () => {
    const cuerpos = (g: GrafoVehiculo, mecanismosEnVivo: boolean) => new SimulacionVehiculo(pesado(g), def, SUELO_CON_RAMPA, { mecanismosEnVivo }).cantidadCuerpos;
    for (const vivo of [false, true]) expect(cuerpos(carroConCaja(), vivo)).toBe(cuerpos(carroConComprada([2, 1]), vivo));
  });

  it('reconocerla en un vehículo de 100 piezas: 8 ms o menos (p90)', () => {
    const g = carroConCaja();
    const carga: GrafoVehiculo['piezas'] = Array.from({ length: 100 - g.piezas.length }, (_, i) => ({ uid: `x${i}`, tipo: 'bloque', posicion: [i * 0.5, 3, 0], rotacion: [0, 0, 0], enGrilla: true }));
    const ms: number[] = [];
    for (let i = 0; i < 200; i++) {
      // Un grafo nuevo cada vez, como en cada cambio del taller.
      const nuevo = { ...g, piezas: [...g.piezas, ...carga] };
      const antes = performance.now();
      expect(leerCajaDe(nuevo, def, 'conjunto-1')!.datos).toBeDefined();
      arbolesDeGiro(nuevo, def);
      ms.push(performance.now() - antes);
    }
    const p90 = ms.slice(20).sort((a, b) => a - b)[Math.floor(0.9 * 179)]!;
    console.log(`[caja-armada] reconocer y armar el árbol con 100 piezas: ${p90.toFixed(3)} ms, p90`);
    expect(p90).toBeLessThanOrEqual(8);
    expect(CAJA_ARMADA_EJEMPLO.piezas).toHaveLength(11);
  });
});
