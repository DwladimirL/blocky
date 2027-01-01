// «Manejar» (F21): los gatillos con resistencia, por WebHID. No hay mando de verdad aquí: se comprueba byte por byte lo que se le mandaría, y que sin permiso o sin navegador nada se rompa.
import { describe, expect, it } from 'vitest';
import { Gatillos, SUELTO, crc32, duro, efectos, informe, tiembla, type AparatoHid, type Hid } from '../../../src/entrada/manejar-gatillos';

describe('los gatillos con resistencia', () => {
  it('los efectos van en once números: el tipo, qué tramos, su fuerza de tres en tres bits y cuántas veces por segundo', () => {
    // Del tramo 8 al fondo, con la fuerza mayor: tramos 8 y 9, y siete en cada uno.
    expect(duro([0, 0, 0, 0, 0, 0, 0, 0, 8, 8])).toEqual([0x21, 0, 3, 0, 0, 0, 0x3f, 0, 0, 0, 0]);
    expect(duro([1, 2, 0, 0, 0, 0, 0, 0, 0, 0])).toEqual([0x21, 3, 0, 0b001000, 0, 0, 0, 0, 0, 0, 0]);
    expect(tiembla(9, 1, 11)).toEqual([0x26, 0, 2, 0, 0, 0, 0, 0, 0, 11, 0]);
    expect([duro(Array(10).fill(0)), tiembla(0, 0, 20), tiembla(0, 5, 0)]).toEqual([SUELTO, SUELTO, SUELTO]);
    for (const e of [duro(Array(10).fill(8)), tiembla(0, 8, 40)]) {
      expect(e).toHaveLength(11);
      expect(e.every((b) => Number.isInteger(b) && b >= 0 && b < 256)).toBe(true);
    }
  });
  it('el freno es duro, más al fondo, y pulsa con el antibloqueo; el gas tiembla solo si las ruedas patinan y va pisado', () => {
    const parejo = efectos({ abs: false, patinaMs: 0, gas: 1 });
    expect([parejo.freno[0], parejo.gas[0]]).toEqual([0x21, 0x21]);
    const frena = efectos({ abs: true, patinaMs: 0, gas: 0 });
    expect([frena.freno[0], frena.freno[9], frena.gas]).toEqual([0x26, 11, parejo.gas]);
    expect(efectos({ abs: false, patinaMs: 6, gas: 1 }).gas[0]).toBe(0x26);
    expect(efectos({ abs: false, patinaMs: 6, gas: 0 }).gas).toEqual(parejo.gas);
  });

  it('con cable va el informe 0x02 y sin cable el 0x31 con su suma; los dos tocan nada más los gatillos', () => {
    expect(crc32([...'123456789'].map((x) => x.charCodeAt(0)))).toBe(0xcbf43926);
    const [freno, gas] = [duro([0, 0, 0, 0, 0, 0, 0, 0, 0, 8]), tiembla(0, 3, 38)];
    const con = informe(false, 5, freno, gas);
    expect([con.id, con.datos.length, con.datos[0], con.datos[1]]).toEqual([2, 47, 0x0c, 0]);
    expect([...con.datos.subarray(10, 21)]).toEqual(gas);
    expect([...con.datos.subarray(21, 32)]).toEqual(freno);
    expect(con.datos.subarray(32).every((b) => b === 0)).toBe(true);
    const sin = informe(true, 21, freno, gas);
    expect([sin.id, sin.datos.length, sin.datos[0], sin.datos[1]]).toEqual([0x31, 77, 0x50, 0x10]);
    expect([...sin.datos.subarray(2, 49)]).toEqual([...con.datos]);
    expect(new DataView(sin.datos.buffer).getUint32(73, true)).toBe(crc32([0xa2, 0x31, ...sin.datos.subarray(0, 73)]));
  });

  const aparato = (mas: Partial<AparatoHid> = {}) => {
    const mandado: [number, Uint8Array][] = [];
    const d: AparatoHid = { opened: true, vendorId: 0x054c, productId: 0x0ce6, collections: [{ outputReports: [{ reportId: 2 }] }], open: async () => {}, close: async () => {}, sendReport: async (id, x) => void mandado.push([id, x]), ...mas };
    return { d, mandado };
  };
  const hid = (l: AparatoHid[], pide: () => Promise<AparatoHid[]> = async () => l): Hid => ({ getDevices: async () => l, requestDevice: pide });

  it('dice cuándo no se puede: navegador sin WebHID, página dentro de otra, o quien juega no escogió ninguno', async () => {
    expect(new Gatillos(null).estado).toBe('no-hay');
    expect(new Gatillos(hid([]), () => false).estado).toBe('bloqueado');
    expect(await new Gatillos(hid([]), () => true).conectar(true)).toBe('falta');
    const no = (nombre: string) => new Gatillos(hid([], () => Promise.reject(Object.assign(new Error('no'), { name: nombre }))), () => true).conectar(true);
    expect([await no('SecurityError'), await no('NotAllowedError')]).toEqual(['bloqueado', 'falta']);
    expect(await new Gatillos(hid([aparato({ productId: 0x09cc }).d]), () => true).conectar(false)).toBe('falta');
  });
  it('le manda solo lo que cambia, como mucho veinte veces por segundo, y al aflojar los deja sueltos', async () => {
    const { d, mandado } = aparato();
    const g = new Gatillos(hid([d]), () => true);
    expect(await g.conectar(false)).toBe('puesto');
    for (let i = 0; i < 60; i++) g.avanzar(1 / 60, { abs: false, patinaMs: 0, gas: 1 });
    expect(mandado).toHaveLength(1);
    for (let i = 0; i < 60; i++) g.avanzar(1 / 60, { abs: i > 30, patinaMs: 0, gas: 0 });
    expect(mandado).toHaveLength(2);
    g.aflojar();
    g.aflojar();
    expect([...mandado.at(-1)![1].subarray(10, 32)]).toEqual([...SUELTO, ...SUELTO]);
  });
  it('un aviso ya ido aguanta un momento: el antibloqueo que entra y sale en cada cuadro no lo hace saltar', async () => {
    const { d, mandado } = aparato();
    const g = new Gatillos(hid([d]), () => true);
    await g.conectar(false);
    for (let i = 0; i < 60; i++) g.avanzar(1 / 60, { abs: i % 3 === 0, patinaMs: i % 4 ? 0 : 5, gas: 1 });
    expect(mandado).toHaveLength(1);
    expect([mandado[0]![1][10], mandado[0]![1][21]]).toEqual([0x26, 0x26]);
    for (let i = 0; i < 20; i++) g.avanzar(1 / 60, { abs: false, patinaMs: 0, gas: 1 });
    expect([mandado.at(-1)![1][10], mandado.at(-1)![1][21]]).toEqual([0x21, 0x21]);
  });
  it('si el mando se va a medio camino, vuelve a pedir permiso en vez de tronar', async () => {
    const { d } = aparato({ sendReport: () => Promise.reject(new Error('se fue')) });
    const g = new Gatillos(hid([d]), () => true);
    await g.conectar(true);
    g.avanzar(1, { abs: false, patinaMs: 0, gas: 0 });
    await Promise.resolve();
    await Promise.resolve();
    expect(g.estado).toBe('falta');
  });
});
