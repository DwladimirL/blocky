// F24 · BL-T24-CONTRATOS: la pieza y sus medidas, poner y cambiar el motor con Deshacer y Rehacer, el daño y «Reparar», el botón del nitroso y el estado que leen el sonido y el dibujo.
import { describe, expect, expectTypeOf, it } from 'vitest';
import { cargarCatalogo, CATALOGO_F13, PIEZAS_SIN_PALETA } from '../../../src/catalogo';
import { cajaDeChoqueM, formaMotorPropio, PIEZA_MOTOR_PROPIO } from '../../../src/catalogo/motor-propio';
import { definicionConMedidas } from '../../../src/contratos/catalogo';
import { danoDePruebaBienFormado, DANO_VACIO, hayDano } from '../../../src/contratos/dano';
import { CARRO_MOTOR_PROPIO_EJEMPLO, ESTADO_EN_MARCHA_EJEMPLO, MOTORES_PROPIOS_EJEMPLO, MOTOR_CON_TONO_EJEMPLO, ROTURA_EJEMPLO, TONO_EJEMPLO, UID_MOTOR_PROPIO_EJEMPLO } from '../../../src/contratos/ejemplos/motor-propio';
import * as entrada from '../../../src/contratos/entrada';
import { ID_PIEZA_MOTOR_PROPIO, MAX_MOTORES_PROPIOS, type EstadoMotorPropio, type MotorPropio } from '../../../src/contratos/motor-propio';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import type { Marcha } from '../../../src/taller-motores/marcha';
import { huellaDeMotor } from '../../../src/motor-propio/limpiar';
import { danoEnGrafo, grafoConDano, textoReparado } from '../../../src/vehiculo/dano';
import { masaKg } from '../../../src/vehiculo/geometria';
import { ModeloVehiculo } from '../../../src/vehiculo/modelo';
import { def } from '../planos-f19/simular';

const M = UID_MOTOR_PROPIO_EJEMPLO;
const V8 = MOTOR_CON_TONO_EJEMPLO;
const OTRO = MOTORES_PROPIOS_EJEMPLO.rotativo;
const taller = (g: GrafoVehiculo = CARRO_MOTOR_PROPIO_EJEMPLO) => new ModeloVehiculo(structuredClone(g));
const pieza = (m: ModeloVehiculo) => m.grafo.piezas.find((p) => p.uid === M)!;

describe('la pieza', () => {
  it('se encuentra por su id y no sale en la paleta', () => {
    expect(PIEZAS_SIN_PALETA).toEqual([PIEZA_MOTOR_PROPIO]);
    const c = cargarCatalogo(CATALOGO_F13);
    expect(c.obtener(ID_PIEZA_MOTOR_PROPIO)).toBe(PIEZA_MOTOR_PROPIO);
    expect(CATALOGO_F13.piezas.some((d) => d.id === ID_PIEZA_MOTOR_PROPIO)).toBe(false);
  });
  it.each(Object.entries(MOTORES_PROPIOS_EJEMPLO))('%s: mide y pesa lo de su copia, con el giro atrás a la altura del cigüeñal', (_id, motor) => {
    const d = definicionConMedidas(PIEZA_MOTOR_PROPIO, { motorPropio: motor });
    const caja = cajaDeChoqueM(motor.cajaM);
    caja.forEach((x, i) => {
      expect(x).toBeGreaterThanOrEqual(motor.cajaM[i]!);
      expect(x - motor.cajaM[i]!).toBeLessThan(0.05);
    });
    expect(d.collider).toEqual({ tipo: 'caja', medidas: caja });
    expect(d.masa).toEqual({ modo: 'fija', kg: motor.masaKg });
    expect(d.conectores![0]).toMatchObject({ id: 'giro', clase: 'brida', eje: [0, 0, -1] });
    expect(d.conectores![0]!.posicion[1] + caja[1] / 2).toBeCloseTo(motor.ciguenalM, 3);
    expect(d.puntosUnion.map((p) => p.id)).toEqual(['giro', 'apoyo-1', 'apoyo-2', 'apoyo-3', 'apoyo-4']);
    for (const p of d.puntosUnion.slice(1)) expect(p.posicion[1]).toBe(-caja[1] / 2);
  });
  it('sin motor queda con su caja de siempre', () => {
    expect(definicionConMedidas(PIEZA_MOTOR_PROPIO, {})).toBe(PIEZA_MOTOR_PROPIO);
    expect(formaMotorPropio(V8).masa.modo).toBe('fija');
    expect(masaKg(def(ID_PIEZA_MOTOR_PROPIO)!, { ...CARRO_MOTOR_PROPIO_EJEMPLO.piezas.find((p) => p.uid === M)! })).toBe(V8.masaKg);
  });
});

describe('poner y cambiar el motor', () => {
  const vacio: GrafoVehiculo = { ...CARRO_MOTOR_PROPIO_EJEMPLO, piezas: CARRO_MOTOR_PROPIO_EJEMPLO.piezas.map(({ motorPropio: _m, ...p }) => p) };
  it('cada uno es un paso que se deshace y se rehace', () => {
    const m = taller(vacio);
    const antes = structuredClone(m.grafo);
    expect(m.fijarMotorPropio(M, V8)).toEqual({ ok: true, cambio: true });
    expect(pieza(m).motorPropio).toEqual(V8);
    expect(m.fijarMotorPropio(M, OTRO)).toEqual({ ok: true, cambio: true });
    expect(pieza(m).motorPropio).toEqual(OTRO);
    m.deshacer();
    expect(pieza(m).motorPropio).toEqual(V8);
    m.deshacer();
    expect(m.grafo).toEqual(antes);
    m.rehacer();
    m.rehacer();
    expect(pieza(m).motorPropio).toEqual(OTRO);
  });
  it('es una copia: cambiar el original no cambia el vehículo', () => {
    const m = taller(vacio);
    const mio = structuredClone(V8);
    m.fijarMotorPropio(M, mio);
    mio.config.cilindros = 3;
    mio.tono!.perillas.grave = 0;
    expect(pieza(m).motorPropio).toEqual(V8);
  });
  it('el mismo no deja paso; uno que no vale, o donde no va, no cambia nada y dice por qué', () => {
    const m = taller();
    const antes = structuredClone(m.grafo);
    expect(m.fijarMotorPropio(M, structuredClone(V8))).toEqual({ ok: true, cambio: false });
    expect(m.fijarMotorPropio(M, { ...V8, config: {} } as MotorPropio)).toEqual({ ok: false, motivo: 'le faltan datos' });
    for (const uid of ['b1', 'zz']) expect(m.fijarMotorPropio(uid, V8)).toMatchObject({ ok: false, motivo: expect.any(String) });
    expect(m.grafo).toEqual(antes);
    expect(m.puedeDeshacer()).toBe(false);
  });
  it('«Dejarlo así» es un paso, no cambia el motor ni lo repara, y sin guardado no hace nada', () => {
    const m = taller();
    expect(m.dejarMotorAsi(M, '0123abcd')).toBe(false);
    const origen = { nombre: 'El mío', huella: huellaDeMotor(V8) };
    m.fijarMotorPropio(M, { ...V8, origen });
    m.aplicarDanoDePrueba({ ...DANO_VACIO, motoresRotos: [ROTURA_EJEMPLO] });
    expect(m.dejarMotorAsi(M, '0123abcd')).toBe(true);
    expect(pieza(m)).toMatchObject({ motorPropio: { ...V8, origen: { ...origen, dejado: '0123abcd' } }, motorPropioRoto: { causa: ROTURA_EJEMPLO.causa } });
    expect(m.dejarMotorAsi(M, '0123abcd')).toBe(false);
    m.deshacer();
    expect(pieza(m).motorPropio!.origen).toEqual(origen);
  });
  it('avisa si llegó sin su sonido', () => {
    expect(taller().fijarMotorPropio(M, { ...OTRO, tono: { ...TONO_EJEMPLO, perillas: null } } as never)).toMatchObject({ ok: true, cambio: true, sinTono: expect.any(String) });
  });
  it('el noveno no entra, y cambiar uno de los ocho sí', () => {
    const uno = { ...CARRO_MOTOR_PROPIO_EJEMPLO.piezas.find((p) => p.uid === M)! };
    const piezas = Array.from({ length: MAX_MOTORES_PROPIOS + 1 }, (_, i) => ({ ...structuredClone(uno), uid: `m${i}`, posicion: [i * 2, 1, 0] as [number, number, number] }));
    delete piezas[MAX_MOTORES_PROPIOS]!.motorPropio;
    const m = taller({ nombre: 'x', piezas, uniones: [], cables: [], controles: [] });
    expect(m.fijarMotorPropio(`m${MAX_MOTORES_PROPIOS}`, V8)).toMatchObject({ ok: false, motivo: expect.stringContaining('8') });
    expect(m.fijarMotorPropio('m0', OTRO)).toEqual({ ok: true, cambio: true });
  });
});

describe('el motor roto (D-207)', () => {
  const DANO = { ...DANO_VACIO, motoresRotos: [ROTURA_EJEMPLO] };
  it('entra al taller como el daño de la prueba, se deshace y «Reparar» lo quita sin tocar la copia', () => {
    const m = taller();
    const sano = structuredClone(m.grafo);
    expect(danoDePruebaBienFormado(DANO)).toEqual({ ok: true });
    expect(hayDano(DANO)).toBe(true);
    m.aplicarDanoDePrueba(DANO);
    expect(pieza(m)).toMatchObject({ motorPropio: V8, motorPropioRoto: { causa: ROTURA_EJEMPLO.causa } });
    expect(danoEnGrafo(m.grafo)).toEqual({ abolladas: [], rotas: [], motores: [M] });
    m.deshacer();
    expect(m.grafo).toEqual(sano);
    m.rehacer();
    const r = m.reparar([M]);
    expect(r).toEqual({ uniones: 0, piezas: 0, motores: 1 });
    expect(textoReparado(r!)).toBe('Reparado: 1 motor');
    expect(m.grafo).toEqual(sano);
    expect(grafoConDano(m.grafo)).toBe(false);
  });
  it('un motor nuevo llega entero, aunque sea el mismo', () => {
    const m = taller();
    m.aplicarDanoDePrueba(DANO);
    expect(m.fijarMotorPropio(M, V8)).toEqual({ ok: true, cambio: true });
    expect(pieza(m).motorPropioRoto).toBeUndefined();
  });
  it('el aviso junta uniones, piezas y motores; sin motores dice lo de antes', () => {
    expect(textoReparado({ uniones: 1, piezas: 2, motores: 3 })).toBe('Reparado: 1 unión, 2 piezas y 3 motores');
    expect(textoReparado({ uniones: 1, piezas: 2 })).toBe('Reparado: 1 unión y 2 piezas');
    expect(danoEnGrafo(CARRO_MOTOR_PROPIO_EJEMPLO)).toEqual({ abolladas: [], rotas: [] });
  });
  it('un daño mal armado se rechaza, y el de una pieza que no está se ignora', () => {
    for (const motoresRotos of [{}, [null], [{ pieza: M }], [ROTURA_EJEMPLO, ROTURA_EJEMPLO]]) expect(danoDePruebaBienFormado({ ...DANO_VACIO, motoresRotos })).toMatchObject({ ok: false });
    const m = taller();
    m.aplicarDanoDePrueba({ ...DANO_VACIO, motoresRotos: [{ pieza: 'zz', causa: 'x' }, { pieza: 'b1', causa: 'x' }] });
    expect(m.puedeDeshacer()).toBe(false);
  });
});

it('D-211: el óxido nitroso tiene su botón y una tecla que nada más usa al manejar', () => {
  expect(entrada.BOTONES_F24).toEqual(['nitroso']);
  expect(entrada.BOTONES).toContain('nitroso');
  const teclas: readonly string[] = entrada.TECLAS_F24.nitroso;
  expect(teclas).toEqual(['KeyF']);
  // Ninguna otra tecla de manejar o de la prueba es la misma.
  for (const [nombre, mapa] of Object.entries(entrada)) {
    if (!nombre.startsWith('TECLAS') || nombre === 'TECLAS_F24' || /TALLER|EDITOR|VIA/.test(nombre)) continue;
    expect(JSON.stringify(mapa), nombre).not.toContain('"KeyF"');
  }
});

it('el estado de un motor usa los nombres y los tipos del motor vivo del taller de motores', () => {
  type Propios = 'pieza' | 'carga' | 'parMaxNm' | 'gastoLh' | 'sucesos' | 'velMs' | 'nitrosoS' | 'esfuerzo';
  type Comunes = Exclude<keyof EstadoMotorPropio, Propios>;
  // Lo que `Marcha` tiene con el mismo nombre, sirve tal cual.
  expectTypeOf<Pick<Marcha, Comunes & keyof Marcha>>().toMatchTypeOf<Pick<EstadoMotorPropio, Comunes & keyof Marcha>>();
  expectTypeOf<Exclude<Comunes, keyof Marcha>>().toEqualTypeOf<never>();
  expect(JSON.parse(JSON.stringify(ESTADO_EN_MARCHA_EJEMPLO))).toEqual(ESTADO_EN_MARCHA_EJEMPLO);
});
