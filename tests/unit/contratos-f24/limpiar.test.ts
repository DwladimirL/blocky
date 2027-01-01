// F24 · BL-T24-CONTRATOS (criterio 9): la limpieza de un motor copiado, con buenos, rotos y a mala fe, y el texto de «Copiar motor».
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CARRO_MOTOR_PROPIO_EJEMPLO, MOTORES_A_MALA_FE, MOTORES_PROPIOS_EJEMPLO, MOTOR_CON_TONO_EJEMPLO, TONOS_A_MALA_FE, TONO_EJEMPLO, UID_MOTOR_PROPIO_EJEMPLO } from '../../../src/contratos/ejemplos/motor-propio';
import { LADO_MOTOR_M, LARGO_MAX_CAUSA, LARGO_MAX_NOMBRE_MOTOR, LARGO_MAX_TEXTO_MOTOR, MASA_MOTOR_KG, MAX_MOTORES_PROPIOS, motivoDescartesF24, textoDeMotor, type MotorPropio } from '../../../src/contratos/motor-propio';
import { FORMATO_GRAFO, VERSION_GRAFO, type GrafoSerializado, type GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { cabenMotores, cambioDelGuardado, configPropia, huellaDeMotor, leerTextoDeMotor, limpiarMotorPropio, rotoLimpio, sinOrigenDeMotores } from '../../../src/motor-propio/limpiar';
import { crearEnlace, leerEnlace, planoDelFragmento } from '../../../src/planos/enlace';
import { DE_FABRICA, normalizar } from '../../../src/taller-motores/modelo';
import { aTexto, leerGrafo } from '../../../src/vehiculo/serializacion';
import { existe } from '../planos-f19/simular';

const B = MOTORES_PROPIOS_EJEMPLO.v8;
const CARRO = CARRO_MOTOR_PROPIO_EJEMPLO;
const M = UID_MOTOR_PROPIO_EJEMPLO;
const conMotor = (motorPropio: unknown, mas: object = {}): GrafoVehiculo => ({ ...CARRO, piezas: CARRO.piezas.map((p) => (p.uid === M ? { ...p, motorPropio, ...mas } : p)) }) as GrafoVehiculo;
const sinMotor = () => ({ ...CARRO, piezas: CARRO.piezas.map(({ motorPropio: _m, ...p }) => p) });
const leer = (grafo: unknown) => {
  const r = leerGrafo({ formato: FORMATO_GRAFO, version: VERSION_GRAFO, grafo } as unknown as GrafoSerializado, existe);
  if (!r.ok) throw new Error(r.motivo);
  return r;
};
const porEnlace = async (g: GrafoVehiculo) => {
  const e = await crearEnlace(g, 'https://ejemplo.test/juego/', existe);
  if (!e.ok) throw new Error(e.motivo);
  const r = await leerEnlace(planoDelFragmento(new URL(e.enlace).hash)!, existe);
  if (!r.ok) throw new Error(r.motivo);
  return r.lectura;
};

describe('una copia buena', () => {
  it.each(DE_FABRICA.map((m) => [m.id, m.config] as const))('%s va y vuelve igual, entero y sin nada del carro', (_id, config) => {
    const entero = normalizar(config);
    const motor: MotorPropio = { config: configPropia(entero), tono: TONO_EJEMPLO, cajaM: [0.7, 0.4, 0.6], ciguenalM: 0.15, masaKg: 200 };
    expect(Object.keys(motor.config)).toHaveLength(57);
    for (const k of ['masaCarroKg', 'irrompible', 'traccion', 'caja']) expect(motor.config).not.toHaveProperty(k);
    expect(limpiarMotorPropio(motor)).toEqual({ ok: true, motor });
    expect(leerTextoDeMotor(textoDeMotor(motor))).toEqual({ ok: true, motor });
    // Lo que hará quien la use: completarla con el taller de motores no cambia el motor.
    expect(configPropia(normalizar({ ...entero, ...motor.config }))).toEqual(motor.config);
  });
  it.each(Object.entries(MOTORES_PROPIOS_EJEMPLO))('el ejemplo %s', (_id, motor) => {
    expect(limpiarMotorPropio(motor)).toEqual({ ok: true, motor });
  });
  it('sale una copia nueva, sin campos desconocidos, y la entrada no cambia', () => {
    const x = { ...MOTOR_CON_TONO_EJEMPLO, truco: 1, config: { ...B.config, truco: 2 }, tono: { ...TONO_EJEMPLO, truco: 3 } };
    const antes = structuredClone(x);
    const r = limpiarMotorPropio(x);
    expect(r).toEqual({ ok: true, motor: MOTOR_CON_TONO_EJEMPLO });
    expect(x).toEqual(antes);
    if (!r.ok) return;
    r.motor.config.orden.push(3);
    r.motor.tono!.perillas.grave = 0;
    expect(x).toEqual(antes);
  });
  it('lo que mide y pesa se lleva a sus límites', () => {
    const r = limpiarMotorPropio({ ...B, cajaM: [0, 500, 1], ciguenalM: 400, masaKg: 0 });
    expect(r.ok && [r.motor.cajaM, r.motor.ciguenalM, r.motor.masaKg]).toEqual([[LADO_MOTOR_M.min, LADO_MOTOR_M.max, 1], LADO_MOTOR_M.max, MASA_MOTOR_KG.min]);
  });
  it('el nombre queda corto, sin caracteres raros y sin emojis partidos; sin nombre, «Motor»', () => {
    const nombre = (n: unknown) => {
      const r = limpiarMotorPropio({ ...B, config: { ...B.config, nombre: n } });
      return r.ok && r.motor.config.nombre;
    };
    expect(nombre('  Mi\u0000 V8\u202e \u200b<b> ')).toBe('Mi V8 <b>');
    expect(nombre('a'.repeat(1e6))).toHaveLength(LARGO_MAX_NOMBRE_MOTOR);
    expect(nombre(`${'a'.repeat(LARGO_MAX_NOMBRE_MOTOR - 1)}🔥`)).toBe('a'.repeat(LARGO_MAX_NOMBRE_MOTOR - 1));
    for (const n of ['', '\u200b', 7, null]) expect(nombre(n)).toBe('Motor');
  });
});

describe('una copia que no vale', () => {
  it.each(Object.entries(MOTORES_A_MALA_FE))('%s: la pieza queda sin motor y el vehículo abre, por archivo y por enlace', async (_que, malo) => {
    const r = limpiarMotorPropio(malo);
    expect(r.ok).toBe(false);
    const motivo = r.ok ? '' : r.motivo;
    expect(motivo).not.toMatch(/[<>]/);
    for (const lectura of [leer(conMotor(malo)), await porEnlace(conMotor(malo))]) {
      expect(lectura.ok && lectura.grafo).toEqual(sinMotor());
      expect(lectura.ok && lectura.descartesF24).toHaveLength(1);
      expect(motivoDescartesF24(lectura)).toMatch(/^Un motor de este carro no se pudo leer y se quitó\./);
    }
  });
  it.each(Object.entries(TONOS_A_MALA_FE))('un sonido con %s se quita y el motor queda', async (_que, tono) => {
    const r = limpiarMotorPropio({ ...B, tono });
    expect(r).toMatchObject({ ok: true, motor: B, sinTono: expect.any(String) });
    expect(r.ok && r.motor).not.toHaveProperty('tono');
    const l = await porEnlace(conMotor({ ...B, tono }));
    expect(l.ok && l.descartesF24?.map((d) => d.que)).toEqual(['tono']);
    expect(motivoDescartesF24(l)).toContain('suena con el suyo de fábrica');
  });
  it('un motor en una pieza que no lo lleva, o una marca de roto sin motor, se quitan', () => {
    const g = { ...CARRO, piezas: CARRO.piezas.map((p) => (p.uid === 'b1' ? { ...p, motorPropio: B } : p.uid === 'b2' ? { ...p, motorPropioRoto: { causa: 'x' } } : p)) };
    const r = leer(g);
    expect(r.grafo).toEqual(CARRO);
    expect(r.descartesF24?.map((d) => [d.que, d.pieza])).toEqual([['motor', 'b1'], ['roto', 'b2']]);
  });
  it('más de 8: los que sobran quedan sin motor', () => {
    const uno = CARRO.piezas.find((p) => p.uid === M)!;
    const g = { nombre: 'x', piezas: Array.from({ length: 10 }, (_, i) => ({ ...uno, uid: `m${i}`, posicion: [i * 2, 1, 0] })), uniones: [], cables: [], controles: [] };
    const r = leer(g);
    expect(r.grafo.piezas).toHaveLength(10);
    expect(r.grafo.piezas.filter((p) => p.motorPropio)).toHaveLength(MAX_MOTORES_PROPIOS);
    expect(motivoDescartesF24(r)).toBe('2 motores de este carro no se pudieron leer y se quitaron. Pon otros desde «Mis motores».');
    expect([cabenMotores(r.grafo), cabenMotores(CARRO, 7), cabenMotores(CARRO, 8)]).toEqual([false, true, false]);
  });
  it('la causa de una rotura queda corta y limpia; sin causa no hay marca', async () => {
    expect(rotoLimpio({ causa: ` ${'a\u0007'.repeat(400)}`, mas: 1 })).toEqual({ causa: 'a'.repeat(LARGO_MAX_CAUSA) });
    for (const x of [null, {}, { causa: 3 }, { causa: ' \u200b' }, 'x']) expect(rotoLimpio(x)).toBeNull();
    const l = await porEnlace(conMotor(B, { motorPropioRoto: { causa: 5 } }));
    expect(l.ok && l.descartesF24).toMatchObject([{ que: 'roto', pieza: M }]);
    expect(l.ok && l.grafo).toEqual(conMotor(B));
  });
  it('«Pegar motor» con otra cosa dice qué hacer y nunca lanza', () => {
    for (const t of ['', 'hola', 'null', '[]', '{"formato":"blocky-vehiculo"}', JSON.stringify(B)]) expect(leerTextoDeMotor(t)).toMatchObject({ ok: false, motivo: expect.stringContaining('Copiar motor') });
    expect(leerTextoDeMotor(textoDeMotor(B) + ' '.repeat(LARGO_MAX_TEXTO_MOTOR))).toMatchObject({ ok: false });
    expect(leerTextoDeMotor('{"formato":"blocky-motor","motor":{"__proto__":{"config":{}}}}').ok).toBe(false);
  });
});

describe('de qué guardado salió', () => {
  const origen = { nombre: 'El mío', huella: huellaDeMotor(B) };
  const MIO: MotorPropio = { ...B, origen };
  it('la huella cambia con el motor y con su sonido, no con el nombre, las medidas ni el orden de los campos', () => {
    const h = huellaDeMotor(B);
    expect(h).toMatch(/^[0-9a-f]{8}$/);
    const alReves = (x: object) => Object.fromEntries(Object.entries(x).reverse());
    expect(huellaDeMotor({ config: { ...(alReves(B.config) as typeof B.config), nombre: 'Otro' } })).toBe(h);
    expect(huellaDeMotor({ ...B, tono: alReves(TONO_EJEMPLO) as unknown as typeof TONO_EJEMPLO })).toBe(huellaDeMotor(MOTOR_CON_TONO_EJEMPLO));
    const todas = [h, huellaDeMotor(MOTOR_CON_TONO_EJEMPLO), ...DE_FABRICA.map((m) => huellaDeMotor({ config: configPropia(normalizar(m.config)) }))];
    expect(new Set(todas).size).toBe(DE_FABRICA.length + 1);
  });
  it('avisa si el guardado cambió, calla con «Dejarlo así» y vuelve a avisar si cambia otra vez', () => {
    const [cambiado, otraVez] = [{ config: { ...B.config, presionBar: 1 } }, { config: { ...B.config, presionBar: 1.5 } }];
    expect([cambioDelGuardado(MIO, B), cambioDelGuardado(MIO, cambiado), cambioDelGuardado(MIO, null), cambioDelGuardado(B, cambiado)]).toEqual([false, true, false, false]);
    const dejado = { ...MIO, origen: { ...origen, dejado: huellaDeMotor(cambiado) } };
    expect([cambioDelGuardado(dejado, cambiado), cambioDelGuardado(dejado, B), cambioDelGuardado(dejado, otraVez)]).toEqual([false, false, true]);
  });
  it('sigue en un plano guardado, y no sale ni entra por un enlace ni por «Copiar motor»', async () => {
    expect(leer(conMotor(MIO)).grafo).toEqual(conMotor(MIO));
    const e = await crearEnlace(conMotor(MIO), 'https://ejemplo.test/juego/', existe);
    const sin = await crearEnlace(conMotor(B), 'https://ejemplo.test/juego/', existe);
    expect(e).toEqual(sin);
    expect(textoDeMotor(MIO)).toBe(textoDeMotor(B));
    expect(leerTextoDeMotor(JSON.stringify({ formato: 'blocky-motor', motor: MIO }))).toEqual({ ok: true, motor: B });
    expect(sinOrigenDeMotores(conMotor(MIO))).toEqual(conMotor(B));
    const limpio = conMotor(B);
    expect(sinOrigenDeMotores(limpio)).toBe(limpio);
  });
  it('un enlace armado a mano que dice salir de un guardado tampoco lo consigue', async () => {
    const bytes = new Uint8Array(await new Response(new Blob([aTexto(conMotor(MIO))]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
    const datos = `1.${btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
    const r = await leerEnlace(datos, existe);
    expect(r.ok && r.lectura.ok && r.lectura.grafo).toEqual(conMotor(B));
  });
  it.each([null, 'x', {}, { nombre: 'a' }, { nombre: 'a', huella: '<b>' }, { nombre: '', huella: '0123abcd' }, { nombre: 3, huella: '0123abcd' }])('uno mal armado (%j) se quita y el motor queda', (o) => {
    expect(limpiarMotorPropio({ ...B, origen: o })).toEqual({ ok: true, motor: B });
  });
  it('se queda solo con lo conocido', () => {
    expect(limpiarMotorPropio({ ...B, origen: { ...origen, dejado: 7, truco: 1 } })).toEqual({ ok: true, motor: MIO });
  });
});

it('D-210: los archivos de la carga inicial no traen código del taller de motores, solo tipos', () => {
  const src = new URL('../../../src/', import.meta.url);
  const archivos = ['contratos/motor-propio.ts', 'catalogo/motor-propio.ts', 'arranque/motor-propio.ts', 'motor-propio/limpiar.ts'];
  for (const a of archivos) for (const linea of readFileSync(new URL(a, src), 'utf8').split('\n')) if (/^import .*taller-motores/.test(linea)) expect(linea, a).toMatch(/^import type /);
  expect(readFileSync(new URL('contratos/ejemplos/index.ts', src), 'utf8')).not.toContain('motor-propio');
});
