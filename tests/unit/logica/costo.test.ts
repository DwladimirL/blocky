// BL-T5-LOGICA: lo que cuesta la lógica por paso (criterio 17 de F5: menos de 0,5 ms por paso con 50 reglas). Mide en Node con muchas repeticiones.
import { cpus } from 'node:os';
import { describe, expect, it } from 'vitest';
import { VEHICULO_CON_ALETA_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { BloqueLogica } from '../../../src/contratos/logica';
import { InterpreteLogica } from '../../../src/logica/interprete';
import { accionesVacias } from '../../../src/contratos/entrada';
import { def, DT, telemetria } from './ayudas';

const bl = (id: string, tipo: BloqueLogica['tipo'], parametros: Record<string, unknown>, entradas: string[] = []): BloqueLogica => ({ id, tipo, parametros, entradas }) as BloqueLogica;

/** `n` reglas «velocidad con umbral → temporizador → salida» (4 bloques cada una), con umbrales repartidos para que unas estén encendidas y otras no. */
function reglas(n: number): BloqueLogica[] {
  const b: BloqueLogica[] = [bl('v', 'sensor', { sensor: 'velocidad' })];
  for (let k = 0; k < n; k++) {
    b.push(
      bl(`u${k}`, 'umbral', { enciende: 20 + k * 3, apaga: 15 + k * 3 }, ['v']),
      bl(`t${k}`, 'temporizador', { retardoEncendidoS: 0.1, retardoApagadoS: 0.2 }, [`u${k}`]),
      bl(`o${k}`, k % 2 === 0 ? 'mover-actuador' : 'mandar-pieza', k % 2 === 0 ? { pieza: 'a1', objetivo: (k % 80) + 1 } : { pieza: 'm1', orden: 'acelerar', intensidad: 0.5 }, [`t${k}`]),
    );
  }
  return b;
}

describe('costo de la lógica por paso', () => {
  it('50 reglas (umbral + temporizador + salida) cuestan menos de 0,5 ms por paso', () => {
    const interprete = new InterpreteLogica({ modos: [], bloques: reglas(50) }, VEHICULO_CON_ALETA_EJEMPLO, def);
    expect(interprete.problemas).toEqual([]);
    interprete.fijarAcciones(accionesVacias({ modo: 'manejo', vehiculo: 'tierra' }));
    const directas = [{ pieza: 'a1', tipo: 'actuador' as const, intensidad: 0, demandaW: 0, objetivo: 0 }];
    const tel = telemetria();
    const una = (i: number) => {
      tel.velocidadKmh = 100 + 90 * Math.sin(i / 300); // sube y baja: las reglas encienden y apagan
      return interprete.avanzar(tel, directas, DT);
    };
    for (let i = 0; i < 3000; i++) una(i); // calentar el compilador
    const REPETICIONES = 30000;
    const mejores: number[] = [];
    for (let vuelta = 0; vuelta < 5; vuelta++) {
      const t0 = performance.now();
      for (let i = 0; i < REPETICIONES; i++) una(i);
      mejores.push(((performance.now() - t0) / REPETICIONES) * 1000);
    }
    const mediana = [...mejores].sort((a, b) => a - b)[2]!;
    const evaluados = interprete.estado.bloquesEvaluados;
    console.log(`logica · costo de 50 reglas (${evaluados} bloques): ${mediana.toFixed(2)} µs por paso (mediana de 5 tandas de ${REPETICIONES} pasos) · ${cpus()[0]?.model ?? 'CPU sin dato'} · ${cpus().length} núcleos · Node ${process.version}`);
    expect(evaluados).toBe(151);
    expect(mediana).toBeLessThan(500);
  });
});
