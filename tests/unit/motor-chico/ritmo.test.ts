// F17 (D-155): lo que tardan la guía y el encaje con lazo, medidos por separado. Los topes son del encargo; en el CI, con la máquina cargada, se dan con margen.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { fijarCerrarLazo } from '../../../src/editor/conectores/candidatas';
import { cerrarLazoDeMotor } from '../../../src/editor/motor-chico/cerrar-lazo';
import { diagnosticarConCompletar } from '../../../src/vehiculo/completar-motor';
import { motoresArmados } from '../../../src/vehiculo/reconocer-mecanismos';
import { armar, COSTADO, def, junto, motorAMano, sin, Taller } from './ayudas';
import { dedo } from '../encaje-f16/ayudas';
import { rellenar } from '../hoja-armado/ayudas';

/** Los topes del encargo, ×3 en el CI (`CI=true`): ahí la máquina no es la nuestra. */
const MARGEN = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.CI ? 3 : 1;
const DIAGNOSTICO_MS = 4;
const GESTO_P90_MS = 8;
const cuantil = (xs: number[], q: number) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * q))]!;

/** 100 piezas, 40 de ellas de motor: ocho tramos de cinco piezas en línea. `aMedias` le quita la biela a uno. */
function vehiculo(aMedias: boolean): GrafoVehiculo {
  let g = motorAMano();
  for (let i = 1; i < 8; i++) {
    const tramo = sin(motorAMano({ angulo: (i * 90) % 360 }), 'b1', 't1');
    g = junto(g, tramo, `z${i}`, [0.1 * i, 0, 0]);
    const antes = i === 1 ? '' : `z${i - 1}`;
    g.uniones.push({ uid: `fc${i}`, tipo: 'fija', a: { pieza: `${antes}c1`, punto: 'punta-2' }, b: { pieza: `z${i}c1`, punto: 'punta-1' } }, { uid: `fm${i}`, tipo: 'fija', a: { pieza: `${antes}m1`, punto: 'lado-2' }, b: { pieza: `z${i}m1`, punto: 'lado-1' } });
  }
  rellenar(g, 'b1', 100);
  return aMedias ? sin(g, 'z7d1') : g;
}

beforeAll(() => fijarCerrarLazo(cerrarLazoDeMotor));
afterAll(() => fijarCerrarLazo(null));

describe('ritmo', () => {
  it.each([['listo', false], ['a medias, con «Completar»', true]] as const)('el diagnóstico de 100 piezas con un motor de 40, %s', (nombre, aMedias) => {
    const g = vehiculo(aMedias);
    expect(g.piezas.length).toBeGreaterThanOrEqual(99);
    expect(motoresArmados(g, def)).toHaveLength(1);
    expect(diagnosticarConCompletar(g, def)!.listo).toBe(!aMedias);
    const ms = Array.from({ length: 60 }, () => {
      // Un grafo nuevo cada vez, como lo da el modelo tras cada cambio: el reconocimiento no llega guardado.
      const otro = structuredClone(g);
      const t = performance.now();
      diagnosticarConCompletar(otro, def);
      return performance.now() - t;
    }).slice(10);
    console.log(`[motor-chico] diagnóstico de ${g.piezas.length} piezas, ${nombre}: mediana ${cuantil(ms, 0.5).toFixed(2)} ms · p90 ${cuantil(ms, 0.9).toFixed(2)} ms`);
    expect(cuantil(ms, 0.5)).toBeLessThanOrEqual(DIAGNOSTICO_MS * MARGEN);
  });

  it.each([['biela', ['bloque', 'ciguenal', 'piston']], ['piston', ['bloque', 'ciguenal', 'biela']]] as const)('un gesto con %s en la mano, en un vehículo de 100 piezas', (papel, orden) => {
    const t = new Taller(rellenar(armar(orden).grafo, 'b1', 100));
    const punto = papel === 'biela' ? armar(orden).donde('ciguenal', 'munequilla') : armar(orden).donde('bloque', 'tapa');
    t.apuntar(papel, punto, papel === 'biela' ? COSTADO : [0.15, 1, 0.25]);
    expect(t.mano.resultado!.candidata!.valida).toBe(true);
    const ms = Array.from({ length: 220 }, (_, i) => {
      const p = dedo([punto[0], punto[1] + 0.004 * Math.sin(i), punto[2] + 0.004 * Math.cos(i)], papel === 'biela' ? COSTADO : [0.15, 1, 0.25]);
      const a = performance.now();
      t.mano.apuntar(p);
      return performance.now() - a;
    }).slice(20);
    console.log(`[motor-chico] gesto con ${papel}: mediana ${cuantil(ms, 0.5).toFixed(2)} ms · p90 ${cuantil(ms, 0.9).toFixed(2)} ms`);
    expect(cuantil(ms, 0.9)).toBeLessThanOrEqual(GESTO_P90_MS * MARGEN);
  });
});
