// F24 (`MotorPropio.md`, M11 a M17 y las teclas): lo que el taller dice y hace con un motor propio: el panel, el daño, lo que se abre de un archivo y F y Mayús + T.
import 'fake-indexeddb/auto';
import { beforeAll, describe, expect, it } from 'vitest';
import { avisosDescartadosAlAbrir } from '../../../src/arranque/planos';
import { CARRO_MOTOR_PROPIO_EJEMPLO, MOTORES_PROPIOS_EJEMPLO, UID_MOTOR_PROPIO_EJEMPLO as M1 } from '../../../src/contratos/ejemplos/motor-propio';
import type { MotorPropio } from '../../../src/contratos/motor-propio';
import { leerVehiculoDePlano } from '../../../src/contratos/planos';
import { atajosDelModo } from '../../../src/entrada/atajos';
import { EstadoEntrada } from '../../../src/entrada/entrada';
import { codigoMotorPropio } from '../../../src/motor-propio/puerto';
import { trozoMotorPropio } from '../../../src/perezoso/motor-propio';
import { cifrasDe, copiaDe } from '../../../src/ui/motor-propio/datos';
import { htmlCifrasDeMotor } from '../../../src/ui/motor-propio/panel';
import { textoDanoQueQueda, textoPlacaDano } from '../../../src/ui/resumen-dano';
import { serializarGrafo } from '../../../src/vehiculo/serializacion';
import { guardarMios } from '../../../src/taller-motores/guardados';
import { DE_FABRICA, normalizar } from '../../../src/taller-motores/modelo';
import { existe } from '../planos-f19/simular';

/** Como lo toma la lista: guardado y copiado. */
const de = (id: string, ajustes = {}): MotorPropio => {
  const m = new Map<string, string>();
  const a = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
  guardarMios(a, [normalizar({ ...structuredClone(DE_FABRICA.find((d) => d.id === id)!.config), nombre: 'Uno', ...ajustes })]);
  return copiaDe(a, 'mio:Uno')!;
};
const panel = (m: MotorPropio) => htmlCifrasDeMotor(m, codigoMotorPropio()!.cifras(m), cifrasDe(m)).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

beforeAll(async () => {
  await trozoMotorPropio.cargar();
});

describe('las cifras del panel', () => {
  it('las seis, cada una con su unidad', () => {
    const t = panel(de('v8-cruzado'));
    for (const r of [/Potencia.* 512 hp/, /Par.* 611 N·m/, /Corte.* 7200 rpm/, /Aguanta.* 7611 rpm/, /Cilindrada.* 6,2 L/, /Gasto a fondo.* \d+ L\/h/]) expect(t).toMatch(r);
    expect(t).not.toContain('Válvulas');
  });
  it('sin válvulas y sin encender sale «—» con su porqué, nunca 0', () => {
    expect(panel(de('rotativo'))).toMatch(/Válvulas.*—.*No lleva válvulas: el rotor abre y cierra las ventanas\./);
    const t = panel(de('v8-cruzado', { combustible: 'diesel', compresion: 7 }));
    expect(t).toMatch(/Potencia.*—.*el diésel necesita/);
    expect(t).not.toMatch(/ 0 (hp|N·m|L\/h)/);
  });
  it('mientras baja su código, también «—» con su motivo', () => {
    const t = htmlCifrasDeMotor(MOTORES_PROPIOS_EJEMPLO.v8, null, null);
    expect(t).toContain('—');
    expect(t).toContain('se está calculando');
  });
});

describe('el daño de la prueba cuenta el motor', () => {
  const roto = { pieza: M1, causa: 'una biela se partió' };
  it('solo el motor roto ya saca la placa', () => {
    expect(textoPlacaDano({ abolladuras: [], unionesRotas: [], motoresRotos: [roto] }, { lineas: [] })).toBe('Daño de la prueba · 1 motor roto');
    expect(textoPlacaDano({ abolladuras: [], unionesRotas: [], motoresRotos: [] }, { lineas: [] })).toBeNull();
  });
  it('y lo que queda por reparar también lo cuenta', () => {
    expect(textoDanoQueQueda({ rotas: 0, abolladas: 1, motores: 1 }, 3, 'todo')).toContain('1 motor roto');
    expect(textoDanoQueQueda({ rotas: 0, abolladas: 0, motores: 0 }, 1, 'todo')).toBeNull();
  });
});

it('un motor que no se pudo leer se quita de su pieza, el resto abre igual y se dice', () => {
  const s = serializarGrafo(structuredClone(CARRO_MOTOR_PROPIO_EJEMPLO));
  const g = s.grafo as { piezas: { motorPropio?: unknown }[] };
  const antes = g.piezas.length;
  g.piezas.find((p) => p.motorPropio)!.motorPropio = { config: 'esto no es un motor' };
  const r = leerVehiculoDePlano({ vehiculo: s }, existe);
  if (!r.ok) throw new Error(r.motivo);
  expect(r.grafo.piezas.length).toBe(antes);
  expect(avisosDescartadosAlAbrir(r)).toEqual([expect.stringMatching(/^Un motor de este carro no se pudo leer/)]);
});

describe('las teclas', () => {
  it('F es el nitroso mientras se mantiene, solo al manejar', () => {
    const e = new EstadoEntrada();
    e.cambiarPerfil({ modo: 'manejo' } as never);
    e.procesarTecla('KeyF', true);
    expect(e.leer(1).botones.nitroso).toBe(true);
    e.procesarTecla('KeyF', false);
    expect(e.leer(2).botones.nitroso).toBe(false);
    e.procesarTecla('KeyF', true);
    e.soltarTodo();
    expect(e.leer(3).botones.nitroso).toBe(false);
    expect(atajosDelModo('prueba').some((a) => /nitroso/i.test(JSON.stringify(a)))).toBe(true);
  });
  it('Mayús + T pregunta si hay un motor elegido; si no, la tecla sigue su camino', () => {
    const e = new EstadoEntrada();
    let veces = 0;
    let hay = true;
    e.oirEditarMotor(() => (veces++, hay));
    const mod = { ctrl: false, shift: true };
    expect(e.procesarTecla('KeyT', true, mod)).toBe(true);
    e.procesarTecla('KeyT', true, mod, true);
    e.procesarTecla('KeyT', true, { ctrl: false, shift: false });
    expect(veces).toBe(1);
    hay = false;
    e.procesarTecla('KeyT', true, mod);
    expect(veces).toBe(2);
  });
});
