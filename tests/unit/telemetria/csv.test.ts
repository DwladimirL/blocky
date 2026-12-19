// BL-MJ-9: el CSV sale con encabezados con unidad, una fila por muestra, punto decimal, y «—» (con su motivo arriba) en lo no medible.
import { describe, expect, it } from 'vitest';
import { csvDeCorrida, nombreCsv, SIN_DATO } from '../../../src/telemetria/csv';
import { MOTIVOS, RegistroTelemetria } from '../../../src/telemetria/muestras';
import { PruebaFalsa } from './falsa';

function corrida(p: PruebaFalsa, s: number): RegistroTelemetria {
  const r = new RegistroTelemetria();
  r.cuadro(p);
  p.avanzar(s, (q) => {
    q.telemetria.velocidadKmh = q.tiempoS * 10;
    q.telemetria.altitudM = 0.5;
    r.cuadro(q);
  });
  return r;
}

const datos = (csv: string) => csv.trimEnd().split('\r\n').filter((l) => !l.startsWith('#'));

describe('csvDeCorrida', () => {
  it('encabezado con unidades en el nombre de cada columna', () => {
    const [enc] = datos(csvDeCorrida(corrida(PruebaFalsa.electrico(), 0.5).bufer));
    expect(enc).toBe('tiempo_s,velocidad_kmh,rpm,potencia_kw,energia_usada_wh,altura_m,combustible_usado_l');
  });

  it('una fila por muestra, con punto decimal y los decimales de cada variable', () => {
    const p = PruebaFalsa.electrico();
    p.telemetria.rpmMotor = 1234.4;
    const r = corrida(p, 1);
    const filas = datos(csvDeCorrida(r.bufer)).slice(1);
    expect(filas).toHaveLength(r.bufer.largo);
    expect(filas[0]).toBe(`0.0,0.0,1234,0.00,0.00,0.00,${SIN_DATO}`);
    const ult = filas[filas.length - 1]!.split(',');
    expect(ult[0]).toBe('1.0');
    expect(ult[1]).toBe('10.0');
    expect(ult[5]).toBe('0.50');
  });

  it('lo no medible va «—», nunca 0, y su motivo va en las líneas de arriba', () => {
    const r = corrida(new PruebaFalsa(), 0.3);
    const csv = csvDeCorrida(r.bufer);
    const fila = datos(csv)[1]!.split(',');
    expect(fila[2]).toBe(SIN_DATO);
    expect(fila[3]).toBe(SIN_DATO);
    expect(fila[4]).toBe(SIN_DATO);
    expect(fila[6]).toBe(SIN_DATO);
    expect(csv).toContain('# rpm: Giro del motor en rpm.');
    expect(csv).toContain(MOTIVOS.sinMotor);
    expect(csv).toContain(MOTIVOS.sinBateria);
  });

  it('cada columna dice su unidad y qué la mueve en las líneas `#`', () => {
    const csv = csvDeCorrida(corrida(PruebaFalsa.electrico(), 0.2).bufer);
    for (const c of ['velocidad_kmh: Velocidad en km/h', 'potencia_kw: Potencia en kW', 'energia_usada_wh: Energía usada en Wh', 'altura_m: Altura en m']) expect(csv).toContain(`# ${c}.`);
  });

  it('con `bom` empieza con la marca UTF-8 (las hojas de cálculo leen «—» y los acentos)', () => {
    const r = corrida(PruebaFalsa.electrico(), 0.1);
    expect(csvDeCorrida(r.bufer, { bom: true }).charCodeAt(0)).toBe(0xfeff);
    expect(csvDeCorrida(r.bufer).charCodeAt(0)).not.toBe(0xfeff);
  });

  it('sin muestras: solo las líneas de arriba y el encabezado', () => {
    expect(datos(csvDeCorrida(new RegistroTelemetria().bufer))).toEqual(['tiempo_s,velocidad_kmh,rpm,potencia_kw,energia_usada_wh,altura_m,combustible_usado_l']);
  });
});

describe('nombreCsv', () => {
  it('lleva la fecha y la hora local', () => {
    expect(nombreCsv(new Date(2026, 11, 18, 20, 5))).toBe('blocky-telemetria-2026-12-18-2005.csv');
  });
});
