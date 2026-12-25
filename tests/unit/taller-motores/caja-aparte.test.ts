// Taller de motores (F21): la transmisión como pieza aparte y lo que le pasa manejando.
import { describe, expect, it } from 'vitest';
import { conCaja, guardarCajas, leerCajas, soloCaja } from '../../../src/taller-motores/guardados';
import { Marcha } from '../../../src/taller-motores/marcha';
import { DE_FABRICA, normalizar, type ConfigMotor } from '../../../src/taller-motores/modelo';
import { CAJAS } from '../../../src/taller-motores/transmision/cajas';

const memoria = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};
function aFondo(c: ConfigMotor, segundos: number): Marcha {
  const m = new Marcha(c);
  m.encender();
  for (let i = 0; i < 200; i++) m.avanzar(0.01);
  m.salidaAFondo();
  for (let i = 0; i < segundos * 100; i++) {
    m.avanzar(0.01);
    if (!m.prueba?.activa) m.gas = 1;
  }
  return m;
}

describe('la caja, pieza aparte', () => {
  it.each(DE_FABRICA.map((f) => [f.id, f.config] as const))('%s: a fondo 20 s, su transmisión aguanta', (_, c) => {
    const m = aFondo(c, 20);
    expect(m.trenRoto).toBeNull();
    expect(m.danoTren).toBe(0);
  });
  it('un embrague chico con mucho motor se rompe; con «Irrompible», no; y se repara', () => {
    const c = normalizar({ ...DE_FABRICA.find((f) => f.id === 'v24')!.config, acople: 'embrague', embragueDiametroMm: 150, embragueDiscos: 1 });
    const m = aFondo(c, 20);
    expect(m.trenRoto).toBe('embrague');
    expect(m.causa).not.toBe('');
    m.repararTren();
    expect(m.trenRoto).toBeNull();
    expect(aFondo({ ...c, irrompible: true }, 20).trenRoto).toBeNull();
  });
  it('se guarda sola y se le pone a otro motor sin tocar el motor', () => {
    const a = memoria();
    const caja = soloCaja(normalizar({ ...DE_FABRICA[0]!.config, ...CAJAS[1]!.config, nombreCaja: 'La mía' }));
    guardarCajas(a, conCaja([], caja));
    const leida = leerCajas(a);
    expect(leida).toEqual([caja]);
    const otro = DE_FABRICA[3]!.config;
    const puesto = normalizar({ ...otro, ...leida[0]! });
    expect(puesto.nombreCaja).toBe('La mía');
    expect(puesto.marchas).toEqual(caja.marchas);
    expect([puesto.nombre, puesto.cilindros]).toEqual([otro.nombre, otro.cilindros]);
    expect(conCaja(leida, { ...caja, cambioMs: 90 })).toHaveLength(1);
  });
});
