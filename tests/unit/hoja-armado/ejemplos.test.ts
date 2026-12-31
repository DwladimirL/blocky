// BL-T17-HOJA: los ejemplos sin motor armado dan la misma hoja y el mismo recorrido que antes de `D-154`. `fijos/antes.json` se generó con `retrato` en `develop` fd1cbca.
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { ejemplosDelTaller } from '../../../src/arranque/ejemplos';
import { iniciarRapier } from '../../../src/fisica/simulacion';
import { MOTIVO_POTENCIA_CILINDROS } from '../../../src/stats/calculo';
import { motoresArmados } from '../../../src/vehiculo/reconocer-mecanismos';
import { piezasSinUnir } from '../../../src/vehiculo/unido';
import { conMotorDeCatalogo, carroSinMotor, def, retrato } from './ayudas';

const ANTES = JSON.parse(readFileSync(new URL('./fijos/antes.json', import.meta.url), 'utf8')) as Record<string, ReturnType<typeof retrato>>;
const AHORA: Record<string, () => ReturnType<typeof carroSinMotor>> = { ...ejemplosDelTaller(def), 'carro-motor-de-catalogo': () => carroConTanque() };

function carroConTanque() {
  const g = carroSinMotor();
  g.piezas.push({ uid: 'tq', tipo: 'tanque-combustible', posicion: [0, 1.5, 0], rotacion: [0, 0, 0], enGrilla: true });
  g.uniones.push({ uid: 'utq', tipo: 'fija', a: { pieza: 'b3', punto: 'y+' }, b: { pieza: 'tq', punto: 'y-' } });
  return conMotorDeCatalogo(g, 'tq');
}

beforeAll(async () => {
  await iniciarRapier();
});

/** Los que traen piezas sin unir (el tanque y el motor de la red de flujo): desde D-165 lo suelto no cuenta, así que su hoja se compara con todo unido. */
const CON_SUELTAS = ['capas-red', 'capas-red-vacia'];
function todoUnido(g: ReturnType<typeof carroSinMotor>) {
  const sueltas = [...piezasSinUnir(g, def)];
  return { ...g, uniones: [...g.uniones, ...sueltas.map((uid) => ({ uid: `u-${uid}`, tipo: 'fija' as const, a: { pieza: 'b2', punto: 'y+' }, b: { pieza: uid, punto: 'base' } }))] };
}

describe('sin motor armado, nada cambia', () => {
  it('están todos los ejemplos menos los de motor armado', () => {
    // El chasis de escalera llegó con F19: no tiene un «antes».
    const sin = Object.keys(AHORA).filter((id) => id !== 'chasis-escalera' && motoresArmados(AHORA[id]!(), def).length === 0);
    expect(Object.keys(ANTES).sort()).toEqual(sin.sort());
  });
  it('los demás no traen piezas sueltas (`z1`, en los `capas-carro`, es de un tipo que el catálogo no tiene)', () => {
    expect(Object.keys(ANTES).filter((id) => [...piezasSinUnir(AHORA[id]!(), def)].some((uid) => uid !== 'z1'))).toEqual(CON_SUELTAS);
  });
  it.each(Object.keys(ANTES))('%s', (id) => {
    const [ahora, antes] = [retrato(AHORA[id]!()), ANTES[id]!];
    if (CON_SUELTAS.includes(id)) {
      // Suelto, su motor ya no gasta del tanque; unido, la hoja y el gasto son los de antes.
      expect(ahora.gastoL).toBe(0);
      const unido = retrato(todoUnido(AHORA[id]!()));
      ahora.hoja = unido.hoja;
      ahora.gastoL = unido.gastoL;
    }
    for (const [k, v] of Object.entries(antes.hoja)) {
      if (typeof v === 'number') expect(ahora.hoja[k], k).toBeCloseTo(v, 6);
      // Con un motor de cilindros ya no dice «no hay motor»: manda a la suya (BL-T19-ARREGLOS, H5).
      else expect(ahora.hoja[k], k).toBe(k === 'potencia' && antes.hoja.potenciaMotor !== undefined && typeof antes.hoja.potenciaMotor === 'number' ? MOTIVO_POTENCIA_CILINDROS : v);
    }
    // La física, con la tolerancia de los planos fijos de F16 (2 cm): puede cambiar en la última cifra de una máquina a otra.
    ahora.posicion.forEach((x, i) => expect(Math.abs(x - antes.posicion[i]!), `eje ${i}`).toBeLessThan(0.02));
    expect(Math.abs(ahora.kmh - antes.kmh)).toBeLessThan(0.1);
    expect(ahora.gastoL).toBeCloseTo(antes.gastoL, 6);
  });
});
