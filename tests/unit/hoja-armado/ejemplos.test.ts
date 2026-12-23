// BL-T17-HOJA: los ejemplos sin motor armado dan la misma hoja y el mismo recorrido que antes de `D-154`. `fijos/antes.json` se generó con `retrato` en `develop` fd1cbca.
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { ejemplosDelTaller } from '../../../src/arranque/ejemplos';
import { iniciarRapier } from '../../../src/fisica/simulacion';
import { motoresArmados } from '../../../src/vehiculo/reconocer-mecanismos';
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

describe('sin motor armado, nada cambia', () => {
  it('están todos los ejemplos menos los de motor armado', () => {
    const sin = Object.keys(AHORA).filter((id) => motoresArmados(AHORA[id]!(), def).length === 0);
    expect(Object.keys(ANTES).sort()).toEqual(sin.sort());
  });
  it.each(Object.keys(ANTES))('%s', (id) => {
    const [ahora, antes] = [retrato(AHORA[id]!()), ANTES[id]!];
    for (const [k, v] of Object.entries(antes.hoja)) {
      if (typeof v === 'number') expect(ahora.hoja[k], k).toBeCloseTo(v, 6);
      else expect(ahora.hoja[k], k).toBe(v);
    }
    // La física, con la tolerancia de los planos fijos de F16 (2 cm): puede cambiar en la última cifra de una máquina a otra.
    ahora.posicion.forEach((x, i) => expect(Math.abs(x - antes.posicion[i]!), `eje ${i}`).toBeLessThan(0.02));
    expect(Math.abs(ahora.kmh - antes.kmh)).toBeLessThan(0.1);
    expect(ahora.gastoL).toBeCloseTo(antes.gastoL, 6);
  });
});
