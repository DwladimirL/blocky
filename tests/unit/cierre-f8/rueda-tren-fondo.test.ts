// BL-T8-CIERRE (BL-F8-VIVO hallazgo 2): la rueda de tren a fondo sobre el óvalo de ejemplo. Antes del cierre, en la curva el tren de 3 cuerpos pasaba el 100 % en
// 164 de ~600 pasos (máx. 129 %) y en las uniones de tramo los picos de un paso llegaban a 200–9000 %; la locomotora sola marcaba 102–104 % en cualquier tramo
// (400 N·m ÷ 0,3 m = 1333 N contra ~1300 N de agarre). Arreglo: el piso bajo el motor del ejemplo va lastrado (+50 kg) y el uso que se publica de una rueda de tren
// guiada es el sostenido (`TAU_USO_RIEL_S`), no el rebote de un paso. Fuera de la vía (descarrilado a más de ~50 km/h en la curva de 4 m) el uso sigue siendo el crudo.
import { beforeAll, describe, expect, it } from 'vitest';
import { LOCOMOTORA_EJEMPLO, OVALO_EJEMPLO, TREN_ROTULA_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { escenarioCon, iniciarRapier, Tren } from '../enganche-f8/ayudas';

beforeAll(async () => {
  await iniciarRapier();
});

const CURVAS = new Set(OVALO_EJEMPLO.tramos.filter((t) => t.forma.tipo === 'curva').map((t) => t.id));

/** El uso más alto de las motrices en cada paso, separado en curva (todas en una curva), resto de la vía y fuera de la vía. A fondo hasta `topeKmh`. */
function usos(g: GrafoVehiculo, topeKmh: number, segundos: number) {
  const mot = g.controles.filter((c) => c.accion === 'acelerar').map((c) => c.pieza);
  const t = new Tren(g, escenarioCon(OVALO_EJEMPLO));
  const s = { curva: [] as number[], via: [] as number[], fuera: 0 };
  t.correr(60 * segundos, (r) => ({ acelerar: !r || r.telemetria.velocidadKmh < topeKmh ? 1 : 0 }), (r) => {
    const rt = r.telemetria.ruedasTren!.filter((x) => mot.includes(x.uid));
    const u = Math.max(0, ...(r.telemetria.usoCapacidad ?? []).filter((x) => mot.includes(x.uid)).map((x) => x.uso));
    if (!rt.every((x) => x.enVia)) s.fuera++;
    else if (rt.every((x) => x.tramo !== null && CURVAS.has(x.tramo))) s.curva.push(u);
    else s.via.push(u);
  });
  t.liberar();
  return s;
}

describe('la rueda de tren a fondo en el óvalo (BL-F8-VIVO 2)', () => {
  it('la locomotora sola, a fondo hasta 35 km/h: no pasa el 100 % en ningún paso sobre la vía', () => {
    const s = usos(LOCOMOTORA_EJEMPLO, 35, 30);
    expect(s.fuera).toBe(0);
    expect(s.curva.length).toBeGreaterThan(60);
    expect(Math.max(...s.curva, ...s.via)).toBeLessThan(1);
  });

  it('el tren de 3 cuerpos, a fondo hasta 30 km/h: 0 pasos sobre 100 % en la curva y en el resto de la vía a lo sumo 3 % de los pasos y bajo 105 %', () => {
    const s = usos(TREN_ROTULA_EJEMPLO, 30, 30);
    expect(s.fuera).toBe(0);
    expect(s.curva.length).toBeGreaterThan(300);
    expect(Math.max(...s.curva)).toBeLessThan(1);
    const sobre = s.via.filter((u) => u > 1);
    expect(sobre.length / s.via.length).toBeLessThan(0.03);
    expect(Math.max(...s.via)).toBeLessThan(1.05);
  });
});
