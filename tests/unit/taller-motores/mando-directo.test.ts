// «Manejar» (F21): el mando hablado directo por WebHID. No hay mando de verdad aquí: se comprueba byte por byte lo que se le mandaría, lo que se entiende de lo que dice, y que sin permiso, sin navegador
// o si se va a medio camino, nada se rompa.
import { describe, expect, it } from 'vitest';
import { SUELTO, duro, tiembla } from '../../../src/entrada/manejar-gatillos';
import { MandoHid, crc32, informe, leerInforme, type AparatoHid, type Hid } from '../../../src/entrada/manejar-hid';
import { EntradaManejar, type AccionManejar } from '../../../src/entrada/manejar';
import { mandoDe, marcasDe, type Apretado } from '../../../src/entrada/manejar-mando';

const ya = () => new Promise((f) => setTimeout(f, 0));
const suelto = { freno: SUELTO, gas: SUELTO, fuerte: 0, suave: 0 };
/** Un mando que apunta lo que le mandan y dice lo que le pidan. */
function aparato(o: { sinCable?: boolean; producto?: number; manda?: () => Promise<void> } = {}) {
  const mandado: [number, Uint8Array][] = [];
  const oidos: ((e: { reportId: number; data: DataView }) => void)[] = [];
  const d = {
    opened: false, vendorId: 0x054c, productId: o.producto ?? 0x0ce6,
    collections: [{ outputReports: [{ reportId: o.sinCable ? 0x31 : 2 }] }],
    open: async () => void (d.opened = true),
    sendReport: async (id: number, x: Uint8Array<ArrayBuffer>) => (mandado.push([id, x]), o.manda?.()),
    addEventListener: (_: 'inputreport', f: (typeof oidos)[number]) => void oidos.push(f),
  };
  const dice = (id: number, b: number[], largo = id === 0x31 ? 77 : 63) => {
    const x = new Uint8Array(largo);
    x.set(b);
    for (const f of oidos) f({ reportId: id, data: new DataView(x.buffer) });
  };
  return { d: d as AparatoHid, mandado, dice, oidos };
}
function hid(l: AparatoHid[], pide: () => Promise<AparatoHid[]> = async () => l) {
  const oidos: Record<string, (e: { device: AparatoHid }) => void> = {};
  const h: Hid = { getDevices: async () => l, requestDevice: pide, addEventListener: (q, f) => void (oidos[q] = f) };
  return Object.assign(h, { pasa: (q: 'connect' | 'disconnect', device: AparatoHid) => oidos[q]?.({ device }) });
}
/** Quieto, con la cruceta suelta. */
const QUIETO = [128, 128, 128, 128, 0, 0, 1, 8, 0, 0];

describe('el mando, directo', () => {
  it('con cable va el informe 0x02 y sin cable el 0x31 con su suma; tocan los gatillos y los motores, nada más', () => {
    expect(crc32([...'123456789'].map((x) => x.charCodeAt(0)))).toBe(0xcbf43926);
    const [freno, gas] = [duro([0, 0, 0, 0, 0, 0, 0, 0, 0, 8]), tiembla(0, 3, 38)];
    const o = { freno, gas, fuerte: 1, suave: 0.5 };
    const con = informe(false, 5, o);
    expect([con.id, con.datos.length, ...con.datos.subarray(0, 4)]).toEqual([2, 47, 0x0f, 0, 128, 255]);
    expect([...con.datos.subarray(10, 21)]).toEqual(gas);
    expect([...con.datos.subarray(21, 32)]).toEqual(freno);
    expect([...con.datos.subarray(4, 10), ...con.datos.subarray(32)].every((b) => b === 0)).toBe(true);
    const sin = informe(true, 21, o);
    expect([sin.id, sin.datos.length, sin.datos[0], sin.datos[1]]).toEqual([0x31, 77, 0x50, 0x10]);
    expect([...sin.datos.subarray(2, 49)]).toEqual([...con.datos]);
    expect(new DataView(sin.datos.buffer).getUint32(73, true)).toBe(crc32([0xa2, 0x31, ...sin.datos.subarray(0, 73)]));
    // El modelo caro pide la vibración en otro sitio.
    expect([informe(false, 0, o, true).datos[0], informe(false, 0, o, true).datos[38]]).toEqual([0x0e, 4]);
  });

  it('entiende lo que dice, con cable, sin cable recién prendido y sin cable después de hablarle: lo mismo en los tres', () => {
    // A la izquierda a fondo, gas a la mitad, freno al tope, △ y ○, arriba a la derecha en la cruceta, R1 y Opciones.
    const [cara, hombro] = [1 | (1 << 6) | (1 << 7), (1 << 1) | (1 << 5) | (1 << 2) | (1 << 3)];
    const largo = [0, 128, 255, 128, 255, 128, 9, cara, hombro, 1];
    const d = (b: number[], n: number) => {
      const x = new Uint8Array(n);
      x.set(b);
      return new DataView(x.buffer);
    };
    const l = [
      leerInforme(false, 0x01, d(largo, 63)),
      leerInforme(true, 0x31, d([0x41, ...largo], 77)),
      leerInforme(true, 0x01, d([0, 128, 255, 128, cara, hombro, 1, 255, 128], 9)),
      // Hay sistemas que lo rellenan con ceros.
      leerInforme(true, 0x01, d([0, 128, 255, 128, cara, hombro, 1, 255, 128], 77)),
    ];
    for (const q of l) expect(q).toEqual(l[0]);
    expect(l[0]!.axes).toEqual([-1, 0, 1, 0]);
    expect(l[0]!.buttons).toHaveLength(17);
    expect(l[0]!.buttons.flatMap((b, i) => (b.pressed ? [i] : []))).toEqual([1, 3, 5, 6, 7, 9, 12, 15, 16]);
    expect([l[0]!.buttons[6]!.value, l[0]!.buttons[7]!.value]).toEqual([1, 128 / 255]);
    expect(leerInforme(false, 0x05, d([], 40))).toBeNull();
    expect(leerInforme(true, 0x31, d([], 3))).toBeNull();
  });

  it('sin cable, el navegador se queda con lo último que entendió; leyéndolo directo el carro sigue respondiendo con los gatillos y la vibración puestos', async () => {
    const { d, dice, mandado } = aparato({ sinCable: true });
    const m = new MandoHid(hid([d]), () => true);
    const congelado: Apretado = { id: 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
    const acciones: AccionManejar[] = [];
    const e = new EntradaManejar((a) => acciones.push(a), () => {}, 'teclas', () => [m.lee, congelado]);
    expect(await m.conectar(true)).toBe('puesto');
    expect(mandoDe([m.lee, congelado])).toBe(congelado);
    m.gatillos(1, { freno: duro([0, 0, 0, 0, 0, 0, 0, 0, 0, 8]), gas: SUELTO });
    m.temblar(0.6, 0, 100);
    await ya();
    expect(mandado.map(([id]) => id)).toEqual([0x31, 0x31]);
    dice(0x31, [0, 128, 128, 128, 128, 0, 255, 1, 8, 0, 0]);
    e.leer(1 / 60);
    expect([e.medio, e.gas]).toEqual(['mando', 1]);
    dice(0x31, [0, 128, 128, 128, 128, 0, 0, 2, 8, 2, 0]);
    e.leer(1 / 60);
    expect([e.gas, acciones]).toEqual([0, ['subir']]);
    expect(marcasDe(m.lee!.id)).toBe('figuras-nuevo');
  });

  it('dice cuándo no se puede: navegador sin WebHID, página dentro de otra, o quien juega no escogió ninguno', async () => {
    expect(new MandoHid(null).estado).toBe('no-hay');
    expect(new MandoHid(hid([]), () => false).estado).toBe('bloqueado');
    expect(await new MandoHid(hid([]), () => true).conectar(true)).toBe('falta');
    const no = (nombre: string) => new MandoHid(hid([], () => Promise.reject(Object.assign(new Error('no'), { name: nombre }))), () => true).conectar(true);
    expect([await no('SecurityError'), await no('NotAllowedError')]).toEqual(['bloqueado', 'falta']);
    expect(await new MandoHid(hid([aparato({ producto: 0x09cc }).d]), () => true).conectar(false)).toBe('falta');
  });

  it('le manda solo lo que cambia y de uno en uno: lo que se pide mientras va uno sale junto en el siguiente', async () => {
    const llegan: (() => void)[] = [];
    const { d, mandado } = aparato({ manda: () => new Promise((f) => llegan.push(f)) });
    const m = new MandoHid(hid([d]), () => true);
    await m.conectar(false);
    // Nada que pedirle: ni se le habla.
    m.gatillos(1, null);
    m.aflojar();
    expect(mandado).toHaveLength(0);
    for (let i = 0; i < 30; i++) m.temblar(0.1 + i / 50, 0, 80);
    expect(mandado).toHaveLength(1);
    llegan.shift()!();
    await ya();
    expect(mandado).toHaveLength(2);
    expect(mandado[1]![1][3]).toBe(Math.round(255 * 0.68));
    llegan.shift()!();
    await ya();
    expect(mandado).toHaveLength(2);
  });
  it('cada temblor se calla a su hora aunque nadie lo pida, y al aflojar todo queda suelto', async () => {
    const { d, mandado } = aparato();
    const m = new MandoHid(hid([d]), () => true);
    await m.conectar(false);
    const motores = () => [...mandado.at(-1)![1].subarray(2, 4)];
    m.temblar(1, 0.2, 100);
    await ya();
    m.avanzar(0.06);
    await ya();
    expect(motores()).toEqual([51, 255]);
    m.avanzar(0.06);
    await ya();
    expect(motores()).toEqual([0, 0]);
    m.gatillos(1, { freno: duro(Array(10).fill(8)), gas: duro(Array(10).fill(2)) });
    m.temblar(1, 1, 1000);
    await ya();
    m.aflojar();
    await ya();
    expect([...mandado.at(-1)![1]]).toEqual([...informe(false, 0, suelto).datos]);
  });
  it('si se va a medio camino deja de contar, y cuando vuelve se toma solo', async () => {
    const { d, dice, oidos } = aparato({ manda: () => Promise.reject(new Error('se fue')) });
    const h = hid([d]);
    const m = new MandoHid(h, () => true);
    await m.conectar(true);
    m.temblar(1, 1, 100);
    await ya();
    dice(0x01, QUIETO);
    expect(m.lee).not.toBeNull();
    h.pasa('disconnect', d);
    expect([m.estado, m.lee]).toEqual(['falta', null]);
    dice(0x01, QUIETO);
    expect(m.lee).toBeNull();
    h.pasa('connect', d);
    await ya();
    dice(0x01, QUIETO);
    expect([m.estado, m.lee?.axes, oidos.length]).toEqual(['puesto', [0, 0, 0, 0], 1]);
  });
});
