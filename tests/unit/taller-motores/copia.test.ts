// BL-T24-F21 · el motor que se copia: va y vuelve igual, cabe en los límites del contrato y no se lleva lo que es del carro. Y el recado entre las dos páginas.
import { describe, expect, it } from 'vitest';
import { LADO_MOTOR_M, LARGO_MAX_TEXTO_MOTOR, MASA_MOTOR_KG, textoDeMotor, type MotorPropio } from '../../../src/contratos/motor-propio';
import { cambioDelGuardado, leerTextoDeMotor } from '../../../src/motor-propio/limpiar';
import { HP_POR_KW, calcular, hpDe } from '../../../src/taller-motores/calculo';
import { copiaAlDia, copiaDeGuardado, copiaDeMotor, mismoMotor, motorDeCopia, nombreLibre, probable, tonoDeCopia } from '../../../src/taller-motores/copia';
import { medidasMotorM } from '../../../src/taller-motores/medidas';
import { DE_FABRICA, normalizar, type ConfigMotor } from '../../../src/taller-motores/modelo';
import { CLAVE_RECADO, dejarRecado, tomarRecado, verRecado, type Recado } from '../../../src/taller-motores/recado';
import { TONO_NORMAL, copiarTono } from '../../../src/taller-motores/receta';
import { CLAVES_TRANSMISION } from '../../../src/taller-motores/transmision';

const pegar = (m: MotorPropio): MotorPropio => {
  const r = leerTextoDeMotor(textoDeMotor(m));
  if (!r.ok) throw new Error(r.motivo);
  expect(r.sinTono).toBeUndefined();
  return r.motor;
};
const fabrica = (id: string) => normalizar(DE_FABRICA.find((f) => f.id === id)!.config);

describe('copiar un motor', () => {
  it.each(DE_FABRICA.map((f) => f.id))('%s: copiado, pegado y abierto es el mismo motor', (id) => {
    const c = fabrica(id);
    const m = copiaDeMotor(c);
    expect(textoDeMotor(m).length).toBeLessThan(LARGO_MAX_TEXTO_MOTOR / 2);
    for (const lado of m.cajaM) expect(lado > LADO_MOTOR_M.min && lado < LADO_MOTOR_M.max).toBe(true);
    expect(m.masaKg > MASA_MOTOR_KG.min && m.masaKg < MASA_MOTOR_KG.max).toBe(true);
    const llega = pegar(m);
    expect(llega).toEqual(m);
    // Con la transmisión y el carro de otro, da lo mismo.
    const otro = { ...fabrica('uno'), masaCarroKg: 3000, radioRuedaM: 0.5 };
    const abierto = motorDeCopia(llega, otro);
    expect(abierto.masaCarroKg).toBe(3000);
    expect(abierto.marchas).toEqual(otro.marchas);
    // Todo igual, menos lo que gasta en carretera: eso es del carro.
    const suyo = (x: ConfigMotor) => ({ ...calcular(x), carretera: null, avisos: null });
    expect(suyo(abierto)).toEqual(suyo(c));
    expect(calcular(c).curva.length).toBeGreaterThan(5);
    expect(medidasMotorM(abierto)).toEqual(medidasMotorM(c));
    expect(copiaDeMotor(abierto)).toEqual(m);
  });

  it('no lleva la transmisión ni el carro', () => {
    const { config } = copiaDeMotor(fabrica('v8-cruzado'));
    for (const k of [...CLAVES_TRANSMISION, 'masaCarroKg', 'radioRuedaM', 'agarre', 'traccion', 'salidaLanzada', 'irrompible']) expect(config).not.toHaveProperty(k);
  });

  it('el sonido va solo si es suyo', () => {
    const c = fabrica('v8-cruzado');
    expect(copiaDeMotor(c, copiarTono(TONO_NORMAL))).not.toHaveProperty('tono');
    const clave = Object.keys(TONO_NORMAL.perillas)[0] as keyof typeof TONO_NORMAL.perillas;
    const tono = { ...copiarTono(TONO_NORMAL), perillas: { ...TONO_NORMAL.perillas, [clave]: 0.3 } };
    const llega = pegar(copiaDeMotor(c, tono));
    expect(tonoDeCopia(llega)).toEqual(tono);
    expect(tonoDeCopia(pegar(copiaDeMotor(c)))).toEqual(copiarTono(TONO_NORMAL));
  });

  it('una copia ajena con medidas imposibles queda como la daría el taller', () => {
    const m = copiaDeMotor(fabrica('v8-cruzado'));
    const rara = pegar({ ...m, masaKg: 1, cajaM: [0.1, 0.1, 0.1], ciguenalM: 0, config: { ...m.config, diametroMm: 90_000, combustible: 'agua' as never } });
    const sana = copiaAlDia(rara);
    expect(sana.config.diametroMm).toBeLessThan(1000);
    expect(sana.config.combustible).not.toBe('agua');
    expect(sana.masaKg).toBeGreaterThan(50);
    expect(Math.min(...sana.cajaM)).toBeGreaterThan(0.2);
    expect(copiaAlDia(sana)).toEqual(sana);
  });

  it('la copia de un guardado dice de cuál salió y se entera si cambia; la que se pega en otro lado, no', () => {
    const c = fabrica('v8-cruzado');
    const m = copiaDeGuardado(c);
    expect(m.origen?.nombre).toBe(c.nombre);
    expect(cambioDelGuardado(m, copiaDeMotor(c))).toBe(false);
    expect(cambioDelGuardado(m, copiaDeMotor({ ...c, compresion: 9 }))).toBe(true);
    expect(mismoMotor(m, copiaDeMotor({ ...c, nombre: 'Otro' }))).toBe(true);
    expect(pegar(m)).not.toHaveProperty('origen');
  });

  it('uno que llega nunca pisa a otro con su nombre, y el nombre sigue cabiendo', () => {
    expect(nombreLibre('Rayo', ['Otro'])).toBe('Rayo');
    expect(nombreLibre('Rayo', ['Rayo', 'Rayo 2'])).toBe('Rayo 3');
    const largo = 'M'.repeat(40);
    expect(nombreLibre(largo, [largo])).toHaveLength(40);
  });

  it.each(['uno', 'v8-biturbo', 'cañon', 'barco'].filter((id) => DE_FABRICA.some((f) => f.id === id)))('%s: se prueba con una transmisión que aguanta, y el motor no cambia', (id) => {
    const c = probable(motorDeCopia(copiaDeMotor(fabrica(id))));
    expect(mismoMotor(copiaDeMotor(c), copiaDeMotor(fabrica(id)))).toBe(true);
    expect(probable(c)).toEqual(c);
  });
});

it('los caballos de la lista son los del motor con todo lo que lleva', () => {
  for (const f of DE_FABRICA) {
    const r = calcular(normalizar(f.config));
    expect(hpDe(r)).toBeCloseTo((r.juntos ? r.juntos.potenciaKW : r.potenciaKW) * HP_POR_KW, 6);
  }
  const hibrido = DE_FABRICA.map((f) => calcular(normalizar(f.config))).filter((r) => r.juntos);
  expect(hibrido.length).toBeGreaterThan(0);
  for (const r of hibrido) expect(hpDe(r)).toBeGreaterThan(r.potenciaKW * HP_POR_KW + 20);
});

describe('el recado entre el juego y el taller de motores', () => {
  const almacen = () => {
    const d = new Map<string, string>();
    return { getItem: (k: string) => d.get(k) ?? null, setItem: (k: string, v: string) => void d.set(k, v), removeItem: (k: string) => void d.delete(k) };
  };
  const ida: Recado = { para: 'taller', motor: copiaDeGuardado(fabrica('v10')), pieza: 'p7', vehiculo: 'Mi carro' };

  it('va, aguanta una recarga, y vuelve a la misma pieza una sola vez', () => {
    const a = almacen();
    expect(dejarRecado(a, ida)).toBe(true);
    expect(verRecado(a, 'carro')).toBeNull();
    expect(verRecado(a, 'taller')).toEqual(ida);
    expect(verRecado(a, 'taller')).toEqual(ida);
    dejarRecado(a, { ...ida, para: 'carro' });
    expect(verRecado(a, 'taller')).toBeNull();
    expect(tomarRecado(a, 'carro')?.pieza).toBe('p7');
    expect(tomarRecado(a, 'carro')).toBeNull();
  });

  it('el motor llega limpio y con su origen, aunque el recado traiga de más', () => {
    const a = almacen();
    dejarRecado(a, { ...ida, motor: { ...ida.motor, config: { ...ida.motor.config, nombre: 'Rayo\u202e<b>', raro: 1 } as never } });
    const m = verRecado(a, 'taller')!.motor;
    expect(m.origen).toEqual(ida.motor.origen);
    expect(m.config.nombre).toBe('Rayo<b>');
    expect(m.config).not.toHaveProperty('raro');
  });

  it('sin donde guardar lo dice, y uno mal armado no llega', () => {
    expect(dejarRecado(null, ida)).toBe(false);
    const lleno = { ...almacen(), setItem: () => { throw new Error('lleno'); } };
    expect(dejarRecado(lleno, ida)).toBe(false);
    expect(dejarRecado(almacen(), { ...ida, pieza: 'x'.repeat(20_000) })).toBe(false);
    for (const malo of ['{', 'null', '[]', '{"para":"taller"}', JSON.stringify({ ...ida, pieza: 3 }), JSON.stringify({ ...ida, motor: { config: {} } }), JSON.stringify({ ...ida, motor: textoDeMotor(ida.motor) })]) {
      const a = almacen();
      a.setItem(CLAVE_RECADO, malo);
      expect(verRecado(a, 'taller')).toBeNull();
      expect(tomarRecado(a, 'taller')).toBeNull();
    }
  });
});
