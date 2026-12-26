// Taller de motores (F21): cada reto se puede lograr con las piezas que hay, y no viene logrado de entrada. Y las vueltas fijas del A/B.
import { describe, expect, it } from 'vitest';
import { calcular } from '../../../src/taller-motores/calculo';
import { Marcha } from '../../../src/taller-motores/marcha';
import { DE_FABRICA, motorBase, normalizar, type ConfigMotor } from '../../../src/taller-motores/modelo';
import { transmisionALaMedida } from '../../../src/taller-motores/modificaciones';
import { Juez, RETOS, type Reto } from '../../../src/taller-motores/retos';

const inicio = (r: Reto): ConfigMotor => normalizar({ ...DE_FABRICA.find((f) => f.id === r.empieza.fabrica)!.config, ...r.empieza.cambios });

type Como = 'gas' | 'ralenti' | 'salida' | 'suelta' | 'rueda';
function jugar(r: Reto, c: ConfigMotor, como: Como): boolean {
  const m = new Marcha(c);
  const j = new Juez();
  j.elegir(r);
  m.encender();
  for (let t = 0; t < (como === 'rueda' ? 90 : 60); t += 0.02) {
    // Agarra vuelo, suelta el gas y rueda sin tocar el freno.
    if (como === 'rueda') {
      if (t > 2.5 && !m.haciaMarcha) m.subir();
      m.gas = t > 2.5 && t < 28 ? 1 : 0;
    }
    if (t > 2.5 && como === 'gas') m.gas = 1;
    // A fondo dos segundos, y suelta; así una y otra vez.
    if (t > 2.5 && como === 'suelta') m.gas = (t - 2.5) % 6 < 2 ? 1 : 0;
    m.nitroso = t > 2.5 && como !== 'ralenti';
    if (como === 'salida' && t > 2.5 && !m.prueba) m.salidaAFondo();
    if (como === 'salida' && m.prueba && !m.prueba.activa) m.gas = 1;
    m.avanzar(0.02);
    if (j.mirar(0.02, { c, r: calcularUna(c), m })) return true;
  }
  return false;
}
const memo = new WeakMap<ConfigMotor, ReturnType<typeof calcular>>();
function calcularUna(c: ConfigMotor) {
  let r = memo.get(c);
  if (!r) memo.set(c, (r = calcular(c)));
  return r;
}

const bruto: Partial<ConfigMotor> = { aspiracion: 'turbo', presionBar: 1.6, turbos: 2, turboTamano: 40, internos: 'competicion', combustible: 'metanol', compresion: 9.5 };
const SOLUCION: Record<string, [Partial<ConfigMotor>, Como]> = {
  grito: [{ ciguenal: 'normal' }, 'gas'],
  gigante: [{ diametroMm: 190 }, 'ralenti'],
  cojo: [{ levaDuracionGrados: 300, levaSeparacionGrados: 104 }, 'ralenti'],
  suave: [{ cilindros: 6 }, 'ralenti'],
  'sin-pistones': [{ disposicion: 'rotativo', cilindros: 2, diametroMm: 210, carreraMm: 80, aspiracion: 'natural', rpmCorte: 9600, levaDuracionGrados: 300, internos: 'competicion' }, 'gas'],
  patada: [{ compresion: 12, combustible: 'carrera' }, 'gas'],
  // Enfrente de cada uno, el que explota una vuelta después; los de abajo, en medio.
  domar: [{ orden: [1, 9, 7, 15, 4, 12, 6, 14, 5, 13, 3, 11, 8, 16, 2, 10] }, 'gas'],
  'x-pareja': [{ anguloV: 60 }, 'gas'],
  'sin-culata': [{ aspiracion: 'turbo', presionBar: 0.8 }, 'gas'],
  'a-compas': [{ cilindros: 9 }, 'gas'],
  'mil-golpes': [{ ...DE_FABRICA.find((f) => f.id === 'triangulo-chico')!.config }, 'gas'],
  giratoria: [{ diametroMm: 150, carreraMm: 130, compresion: 7, rpmCorte: 2000, levaDuracionGrados: 240, levaAlzadaMm: 13, combustible: 'premium' }, 'gas'],
  despierta: [{ levaDoble: true, levaAltaGrados: 296, levaAltaMm: 13, levaCambioRpm: 6300 }, 'gas'],
  'sin-espera': [{ aspiracion: 'doble', compresorTipo: 'lobulos', presionBar: 1.7 }, 'gas'],
  antilag: [{ antilag: true }, 'suelta'],
  bache: [{ electricoKw: 100, electricoNm: 350, bateriaKwh: 1 }, 'gas'],
  cobra: [{ recupera: 80 }, 'rueda'],
  cordero: [{ electricoKw: 250, electricoNm: 600, bateriaKwh: 2, agarre: 2.2 }, 'salida'],
  'sin-flotar': [{ valvulaMaterial: 'titanio', carreraMm: 80, levaAlzadaMm: 9, levaDuracionGrados: 290, internos: 'competicion', rpmCorte: 11000 }, 'gas'],
  mesa: [{ mando: 'sueltas' }, 'gas'],
  abuelo: [{ diametroMm: 107, carreraMm: 83, compresion: 12.5, valvulaPct: 106, internos: 'competicion', rpmCorte: 9500, toma: 'trompetas', levaDuracionGrados: 298, levaAlzadaMm: 18.5, levaSeparacionGrados: 108, valvulaMaterial: 'titanio', resortes: 'dobles', combustible: 'carrera', escapeDiametroMm: 125, escapeLargoM: 1.6, silenciador: 0 }, 'gas'],
  rafagas: [{ orden: [1, 4, 2, 3, 5, 6, 7, 8] }, 'ralenti'],
  'cinco-de-ocho': [{ ...bruto, presionBar: 0.9, agarre: 1.6 }, 'salida'],
  ahorro: [{ descansa: true, masaCarroKg: 1300, relacionFinal: 2.3 }, 'ralenti'],
  cascabel: [{ combustible: 'metanol' }, 'gas'],
  quincemil: [{ carreraMm: 45, internos: 'competicion', rpmCorte: 16500, levaDuracionGrados: 315 }, 'gas'],
  mil: [bruto, 'salida'],
  tres: [{ ...bruto, agarre: 2.5 }, 'salida'],
  velocidad: [bruto, 'salida'],
  veinticuatro: [{ disposicion: 'v', cilindros: 24, diametroMm: 70, carreraMm: 60, rpmCorte: 10500, internos: 'competicion' }, 'gas'],
  botella: [{ nitrosoHp: 300, internos: 'forjados', combustible: 'carrera' }, 'salida'],
  cardan: [{ cardanLargoM: 3, cardanDiametroMm: 100, cardanParedMm: 4 }, 'salida'],
  revienta: [{ rpmCorte: 12000 }, 'gas'],
};

describe('retos', () => {
  for (const r of RETOS)
    it(`«${r.nombre}» no viene logrado y se puede lograr`, () => {
      const [cambios, como] = SOLUCION[r.id]!;
      expect(jugar(r, inicio(r), como), 'de entrada').toBe(false);
      const c = normalizar({ ...inicio(r), ...cambios });
      expect(jugar(r, r.id === 'cardan' ? c : { ...c, ...transmisionALaMedida(c) }, como), 'con la solución').toBe(true);
    });
});

describe('vueltas fijas', () => {
  it('al cambiar de A a B el motor sigue a las mismas vueltas y a fondo', () => {
    const a = motorBase();
    const b = normalizar({ ...a, ciguenal: 'normal', silenciador: 0 });
    const m = new Marcha(a);
    m.encender();
    m.avanzar(0.1);
    for (let i = 0; i < 30; i++) m.avanzar(0.1);
    m.fijar(4300);
    for (let i = 0; i < 20; i++) m.avanzar(0.1);
    expect(m.rpm).toBeCloseTo(4300, 0);
    m.configurar(b);
    for (let i = 0; i < 20; i++) m.avanzar(0.1);
    expect(m.rpm).toBeCloseTo(4300, 0);
    expect(m.gasReal).toBe(1);
    expect(m.cortando).toBe(false);
    m.fijar(null);
    for (let i = 0; i < 40; i++) m.avanzar(0.1);
    expect(m.rpm).toBeLessThan(1000);
  });
});
