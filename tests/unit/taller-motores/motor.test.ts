// Taller de motores (F21): cifras, encendido, marcha y guardado.
import { describe, expect, it } from 'vitest';
import { calcular, cilindradaCm3, PS_POR_KW } from '../../../src/taller-motores/calculo';
import { encendidos, intervalos } from '../../../src/taller-motores/encendido';
import { conMotor, guardarMios, leerAjustes, leerMios, leerUltimo } from '../../../src/taller-motores/guardados';
import { Marcha, type Suceso } from '../../../src/taller-motores/marcha';
import { MARGEN } from '../../../src/taller-motores/valvulas';
import { cilindrosPosibles, DE_FABRICA, motorBase, normalizar, type ConfigMotor, type Disposicion } from '../../../src/taller-motores/modelo';

const con = (x: Partial<ConfigMotor>) => normalizar({ ...motorBase(), ...x });
const cerca = (v: number, meta: number, tanto: number) => {
  expect(v).toBeGreaterThan(meta * (1 - tanto));
  expect(v).toBeLessThan(meta * (1 + tanto));
};
function andar(m: Marcha, segundos: number): Suceso[] {
  const s: Suceso[] = [];
  for (let t = 0; t < segundos; t += 0.01) {
    m.avanzar(0.01);
    s.push(...m.sacarSucesos());
  }
  return s;
}

describe('cálculo', () => {
  it('el V8 de referencia da sus cifras publicadas (517 PS a 6800 rpm, 620 N·m a 5200 rpm)', () => {
    const r = calcular(motorBase());
    cerca(cilindradaCm3(motorBase()), 6208, 0.002);
    cerca(r.potenciaKW * PS_POR_KW, 517, 0.05);
    cerca(r.rpmPotencia, 6800, 0.1);
    cerca(r.parMaxNm, 620, 0.05);
    cerca(r.rpmParMax, 5200, 0.1);
  });

  it('las piezas mueven las cifras hacia donde deben', () => {
    const base = calcular(motorBase());
    const levas = calcular(con({ levaDuracionGrados: 300 }));
    expect(calcular(con({ diametroMm: 110 })).parMaxNm).toBeGreaterThan(base.parMaxNm);
    // Con turbo, el doble de aire; con gasolina corriente la detonación se come una parte y con la de carreras, no.
    const turbo = (combustible: ConfigMotor['combustible']) => calcular(con({ aspiracion: 'turbo', presionBar: 1, combustible })).parMaxNm;
    expect(turbo('carrera')).toBeGreaterThan(base.parMaxNm * 1.4);
    expect(turbo('regular')).toBeLessThan(turbo('carrera'));
    expect(levas.rpmPotencia).toBeGreaterThan(base.rpmPotencia);
    expect(levas.temblor).toBeGreaterThan(base.temblor);
  });

  it('todos los motores de fábrica encienden y ya vienen dentro de sus topes', () => {
    for (const m of DE_FABRICA) {
      expect(normalizar(m.config), m.id).toEqual(m.config);
      const r = calcular(m.config);
      expect(r.enciende, m.id).toBe(true);
      expect(r.potenciaKW, m.id).toBeGreaterThan(5);
    }
  });
});

describe('encendido', () => {
  it('cada cilindro enciende una vez en dos vueltas, en toda disposición', () => {
    for (const disposicion of ['linea', 'v', 'boxer', 'radial'] as Disposicion[])
      for (const cilindros of cilindrosPosibles(disposicion)) {
        const e = encendidos(con({ disposicion, cilindros, ciguenal: 'normal' }));
        expect(new Set(e.map((x) => x.numero)).size, `${disposicion} ${cilindros}`).toBe(cilindros);
        expect(intervalos(e).reduce((a, b) => a + b, 0)).toBeCloseTo(720, 6);
      }
  });

  it('el V8 cruzado es parejo en total y disparejo en cada bancada; el plano, parejo en las dos', () => {
    const porBancada = (c: ConfigMotor) => intervalos(encendidos(c).filter((x) => x.bancada === 0)).sort((a, b) => a - b);
    expect(intervalos(encendidos(motorBase()))).toEqual(Array(8).fill(90));
    expect(porBancada(motorBase())).toEqual([90, 180, 180, 270]);
    expect(porBancada(con({ ciguenal: 'normal' }))).toEqual([180, 180, 180, 180]);
  });
});

describe('normalizar', () => {
  it('aguanta basura y acota lo que se pasa', () => {
    expect(normalizar(null)).toEqual(motorBase());
    expect(normalizar('x')).toEqual(motorBase());
    const c = normalizar({ diametroMm: 1e9, carreraMm: NaN, cilindros: 7, marchas: ['a', 900], combustible: 'agua' });
    expect(c.diametroMm).toBeLessThan(1000);
    expect(c.carreraMm).toBe(motorBase().carreraMm);
    expect(cilindrosPosibles('v')).toContain(c.cilindros);
    expect(c.marchas).toEqual([8]);
    expect(c.combustible).toBe(motorBase().combustible);
  });
});

describe('marcha', () => {
  it('enciende, se queda en ralentí y se apaga', () => {
    const m = new Marcha(motorBase());
    m.encender();
    expect(andar(m, 4)).toEqual(['arranque', 'enciende']);
    cerca(m.rpm, m.resultado.rpmRalenti, 0.1);
    m.apagar();
    andar(m, 8);
    expect(m.rpm).toBe(0);
  });

  it('en neutro y a fondo llega al final del rojo y rebota ahí, sin salirse ni romperse', () => {
    const c = motorBase();
    const m = new Marcha(c);
    m.encender();
    andar(m, 2);
    m.gas = 1;
    andar(m, 2);
    let [menos, mas] = [1e9, 0];
    for (let t = 0; t < 2; t += 0.005) {
      m.avanzar(0.005);
      menos = Math.min(menos, m.rpm);
      mas = Math.max(mas, m.rpm);
    }
    cerca(mas, c.rpmCorte, 0.015);
    // El rojo del cuentavueltas empieza en 0,93 del corte.
    expect(menos).toBeGreaterThan(c.rpmCorte * 0.94);
    expect(menos).toBeLessThan(c.rpmCorte * 0.97);
    expect(m.estado).toBe('encendido');
  });

  it('la salida a fondo del V8 de referencia ronda los 4,2 s publicados y cambia sola', () => {
    const m = new Marcha(motorBase());
    m.encender();
    andar(m, 2);
    m.salidaAFondo();
    const s = andar(m, 20);
    cerca(m.prueba!.a100!, 4.2, 0.1);
    expect(m.prueba!.a200).toBeGreaterThan(m.prueba!.a100!);
    expect(s.filter((x) => x === 'cambio-sube').length).toBeGreaterThanOrEqual(3);
  });

  it('pasado de vueltas con piezas de serie se rompe una sola vez y se repara; irrompible, no', () => {
    const loco = { rpmCorte: 12000, internos: 'serie', levaDuracionGrados: 310 } as const;
    const m = new Marcha(con(loco));
    m.encender();
    andar(m, 2);
    m.gas = 1;
    expect(andar(m, 10).filter((x) => x === 'revienta')).toHaveLength(1);
    expect(m.causa).not.toBe('');
    m.reparar();
    expect(m.estado).toBe('apagado');
    const f = new Marcha(con({ ...loco, irrompible: true }));
    f.encender();
    andar(f, 2);
    f.gas = 1;
    andar(f, 10);
    expect(f.estado).toBe('encendido');
  });

  it('sin limitador pasa del rojo hasta que las válvulas flotan, y si no lo sueltas se rompe', () => {
    const c = con({ limitador: false, internos: 'competicion' });
    const m = new Marcha(c);
    m.encender();
    andar(m, 2);
    m.gas = 1;
    andar(m, 1.5);
    expect(m.rpm).toBeGreaterThan(c.rpmCorte * MARGEN);
    expect(m.rpm).toBeLessThan(c.rpmCorte * 1.22);
    m.gas = 0;
    andar(m, 4);
    expect(m.estado).toBe('encendido');
    m.gas = 1;
    andar(m, 12);
    expect(m.estado).toBe('roto');
    expect(m.causa).toContain('válvulas');
  });

  it('cambiar un motor que va gritando por uno lento no lo rompe', () => {
    const m = new Marcha(DE_FABRICA.find((f) => f.id === 'v24')!.config);
    m.encender();
    andar(m, 2);
    m.gas = 1;
    andar(m, 2);
    m.configurar(DE_FABRICA.find((f) => f.id === 'canon')!.config);
    andar(m, 3);
    expect(m.estado).toBe('encendido');
    expect(m.dano).toBeLessThan(0.05);
  });

  it('no deja bajar a una marcha que pase el motor de vueltas', () => {
    const m = new Marcha(motorBase());
    m.encender();
    andar(m, 2);
    m.automatica = false;
    m.velMs = 60;
    m.pedirMarcha(5);
    andar(m, 0.5);
    expect(m.pedirMarcha(1)).toBe(false);
  });
});

describe('guardados', () => {
  const almacen = () => {
    const d = new Map<string, string>();
    return { getItem: (k: string) => d.get(k) ?? null, setItem: (k: string, v: string) => void d.set(k, v) };
  };
  it('guarda, reemplaza por nombre y vuelve igual', () => {
    const a = almacen();
    const uno = con({ nombre: 'Mío' });
    const otro = con({ nombre: 'Mío', diametroMm: 90 });
    expect(guardarMios(a, conMotor(conMotor([], uno), otro))).toBe(true);
    expect(leerMios(a)).toEqual([otro]);
  });
  it('sin almacén o con datos rotos no se cae', () => {
    expect(guardarMios(null, [])).toBe(false);
    expect(leerUltimo(null)).toEqual(motorBase());
    const a = almacen();
    a.setItem('blocky.motores', '{roto');
    a.setItem('blocky.motores.ajustes', '{"volumen":99,"mezcla":{"escape":-5},"perillas":{"grave":-5,"rasgado":"x"}}');
    expect(leerMios(a)).toEqual([]);
    expect(leerAjustes(a).volumen).toBe(1);
    expect(leerAjustes(a).mezcla).toBe('auto');
    expect(leerAjustes(a).perillas.grave).toBe(0);
    expect(leerAjustes(a).perillas.rasgado).toBe(1);
  });
});
