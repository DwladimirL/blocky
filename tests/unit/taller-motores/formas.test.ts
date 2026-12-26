// Taller de motores (F21): motores en X, en H, de pistones opuestos y en triángulo. Cómo encienden, qué muñones comparten, qué los sacude y las cifras publicadas de uno de cada tipo.
import { describe, expect, it } from 'vitest';
import { calcular, cilindradaCm3, HP_POR_KW, llenado } from '../../../src/taller-motores/calculo';
import { mezclaDe, PERILLAS_NORMALES } from '../../../src/taller-motores/caracter';
import { anguloIdealX, bancoX, cojeraDe, encendidos, giraHacia, intervalos, ordenesPosibles, pistones, pulsos, seguidos, type Piston } from '../../../src/taller-motores/encendido';
import { DE_FABRICA, admiteOrden, cilindrosPosibles, dosCiguenales, llevaValvulas, motorBase, normalizar, type ConfigMotor, type Disposicion } from '../../../src/taller-motores/modelo';
import { MODIFICACIONES } from '../../../src/taller-motores/modificaciones';
import { desbalance, sacudidaG } from '../../../src/taller-motores/vibracion';
import { configSonido } from '../../../src/taller-motores/a-sonido';
import { EN_SILENCIO, Sintetizador, type ConfigSonido } from '../../../src/taller-motores/sintesis';

const con = (x: Partial<ConfigMotor>) => normalizar({ ...motorBase(), ciguenal: 'normal', ...x });
const de = (id: string) => normalizar(DE_FABRICA.find((f) => f.id === id)!.config);
/** Muñones distintos: el puesto y hacia dónde apunta. */
const munones = (l: readonly Piston[]) => new Set(l.map((e) => `${e.eje}:${e.puesto}:${Math.round(e.enciende - e.inclinacion + 720) % 360}`)).size;
const g = (c: ConfigMotor) => sacudidaG(c, calcular(c).masaKg, c.rpmCorte);
const hp = (c: ConfigMotor) => calcular(c).potenciaKW * HP_POR_KW;

describe('motor en X', () => {
  for (const cilindros of cilindrosPosibles('x'))
    it(`con ${cilindros} enciende parejo en su ángulo y cada muñón carga cuatro bielas`, () => {
      const c = con({ disposicion: 'x', cilindros, anguloV: anguloIdealX(cilindros, 90) });
      const es = encendidos(c);
      expect(new Set(es.map((e) => e.numero)).size).toBe(cilindros);
      for (const i of intervalos(es)) expect(i).toBeCloseTo(720 / cilindros, 6);
      expect(munones(es)).toBe(cilindros / 4);
      // Dos bancos por costado, y nunca más de dos golpes seguidos por el mismo.
      expect(es.filter((e) => e.bancada).length).toBe(cilindros / 2);
      expect(seguidos(es)).toBeLessThanOrEqual(2);
    });
  it('cada banco apunta a lo suyo: dos arriba y dos abajo', () => {
    const es = encendidos(con({ disposicion: 'x', cilindros: 8, anguloV: 90 }));
    const hacia = [0, 1, 2, 3].map((b) => es.find((e) => bancoX(8, e.numero) === b)!.inclinacion);
    expect(hacia).toEqual([-45, 45, 135, 225]);
  });
  it('doce a 90° cojean; a 60° y a 120°, no; y corregir el cigüeñal lo arregla con cualquiera', () => {
    const x = (anguloV: number, munonesPartidos = false) => calcular(con({ disposicion: 'x', cilindros: 12, anguloV, munonesPartidos })).parejo;
    expect([x(90), x(60), x(120), x(90, true), x(77, true)]).toEqual([false, true, true, true, true]);
    expect(calcular(con({ disposicion: 'x', cilindros: 16, anguloV: 70 })).parejo).toBe(false);
  });
  it('el de 24 no se sacude', () => expect(g(de('x24'))).toBeLessThan(0.01));
  it('se puede cambiar el orden y los golpes caen en los mismos huecos', () => {
    const c = con({ disposicion: 'x', cilindros: 16, anguloV: 90 });
    for (const o of ordenesPosibles(c).slice(1)) {
      const es = encendidos({ ...c, orden: o.orden });
      expect(es.map((e) => e.enciende)).toEqual(encendidos(c).map((e) => e.enciende));
    }
  });
});

describe('motor en H', () => {
  for (const cilindros of cilindrosPosibles('h'))
    it(`con ${cilindros}: dos planos, un cigüeñal cada uno, y los golpes se turnan entre los dos`, () => {
      const c = con({ disposicion: 'h', cilindros });
      const es = encendidos(c);
      expect(new Set(es.map((e) => e.numero)).size).toBe(cilindros);
      for (const i of intervalos(es)) expect(i).toBeCloseTo(720 / cilindros, 6);
      es.forEach((e, k) => expect(e.eje).toBe(k % 2));
      expect(es.every((e) => Math.abs(e.inclinacion) === 90 && e.bancada === e.eje)).toBe(true);
      expect(dosCiguenales(c)).toBe(true);
    });
  it('a la par explotan de dos en dos, uno de cada cigüeñal, y cuenta como parejo', () => {
    const c = con({ disposicion: 'h', cilindros: 16, ciguenal: 'cruzado' });
    expect(c.ciguenal).toBe('cruzado');
    const es = encendidos(c);
    for (let k = 0; k < 16; k += 2) {
      expect(es[k + 1]!.enciende).toBe(es[k]!.enciende);
      expect(es[k + 1]!.eje).not.toBe(es[k]!.eje);
    }
    expect(calcular(c).parejo).toBe(true);
  });
  it('el H16 se sacude mucho; en espejo, nada', () => {
    const c = de('h16');
    expect(g(c)).toBeGreaterThan(8);
    const espejo = ordenesPosibles(c).find((o) => o.id === 'espejo')!;
    const m = { ...c, orden: espejo.orden };
    expect(g(m)).toBeLessThan(0.01);
    expect(intervalos(encendidos(m)).every((x) => Math.abs(x - 45) < 1e-6)).toBe(true);
    // Y vale igual para un bóxer de ocho.
    const b = con({ disposicion: 'boxer', cilindros: 8 });
    expect(g({ ...b, orden: ordenesPosibles(b).find((o) => o.id === 'espejo')!.orden })).toBeLessThan(0.01);
  });
});

describe('pistones opuestos', () => {
  const c = de('opuestos');
  it('dos pistones por cilindro, un golpe en cada vuelta, sin válvulas, y el soplador lo deja encender siempre', () => {
    expect(pistones(c)).toHaveLength(12);
    expect(pulsos(c)).toHaveLength(12);
    expect(new Set(intervalos(pulsos(c)))).toEqual(new Set([60]));
    expect(llevaValvulas(c)).toBe(false);
    expect(cojeraDe(c)).toBeNull();
  });
  it('105 × 160 mm × 6 con dos pistones son 16,6 L, los publicados', () => expect(cilindradaCm3(c)).toBeCloseTo(16625, -1));
  it('puede ser diésel; un dos tiempos de cárter, no', () => {
    expect(c.combustible).toBe('diesel');
    expect(con({ disposicion: 'linea', cilindros: 2, ciclo: 'dos', combustible: 'diesel', compresion: 17 }).combustible).toBe('regular');
  });
  it('los dos a la par se anulan; adelantar el del escape los descompensa un poco', () => {
    const l = [0, 11, 25].map((adelantoGrados) => g(con({ disposicion: 'opuestos', cilindros: 1, adelantoGrados })));
    expect(l[0]).toBeLessThan(1e-9);
    expect(l[1]).toBeGreaterThan(l[0]!);
    expect(l[2]).toBeGreaterThan(l[1]!);
    expect(l[1]).toBeLessThan(0.25 * g(con({ disposicion: 'linea', cilindros: 1 })));
  });
  it('un poco de adelanto llena mejor que nada y que mucho', () => {
    const l = [0, 12, 28].map((adelantoGrados) => llenado({ ...c, adelantoGrados }, 1800));
    expect(l[1]).toBeGreaterThan(l[0]!);
    expect(l[1]).toBeGreaterThan(l[2]!);
  });
  it('un motor guardado antes de esto abre con el adelanto normal', () => {
    const { adelantoGrados: _, ...viejo } = motorBase();
    expect(normalizar(viejo).adelantoGrados).toBe(11);
  });
});

describe('triángulo de tres cigüeñales', () => {
  const tri = (cilindros: number) => con({ disposicion: 'triangulo', cilindros });
  for (const cilindros of cilindrosPosibles('triangulo'))
    it(`con ${cilindros}: cada muñón mueve un pistón de escape y uno de entrada, y los tres cigüeñales cierran`, () => {
      const c = tri(cilindros);
      const l = pistones(c);
      expect(l).toHaveLength(2 * cilindros);
      const pines = new Map<string, number[]>();
      for (const p of l) {
        // Hacia dónde apunta el muñón a los 0°: tiene que ser el mismo para los dos pistones que cuelgan de él.
        const a = Math.round(p.inclinacion - giraHacia(c, p.eje) * p.enciende + 1440) % 360;
        pines.set(`${p.eje}:${p.puesto}`, [...(pines.get(`${p.eje}:${p.puesto}`) ?? []), a]);
      }
      expect(pines.size).toBe(cilindros);
      for (const [cual, a] of pines) expect(a.length === 2 && a[0] === a[1], `${cual}: ${a}`).toBe(true);
      // Los dos de un cilindro se miran de frente, y el del escape va 20° antes.
      for (const e of encendidos(c)) {
        const [escape, entrada] = l.filter((p) => p.numero === e.numero);
        expect(entrada!.inclinacion - escape!.inclinacion).toBe(180);
        expect((entrada!.enciende - escape!.enciende + 360) % 360).toBeCloseTo(20, 6);
      }
    });
  it('solo el cigüeñal de abajo gira al revés', () => expect(([0, 1, 2] as const).map((eje) => giraHacia(tri(9), eje))).toEqual([1, 1, -1]));
  it('con nueve explota parejo cada 40° y con dieciocho cada 20°, como los de verdad; con tres, a tandas', () => {
    const cada = (n: number) => [...new Set(intervalos(pulsos(tri(n))).map((x) => Math.round(x)))].sort((a, b) => a - b);
    expect(cada(9)).toEqual([40]);
    expect(cada(18)).toEqual([20]);
    expect(cada(3)).toEqual([40, 280]);
    expect(calcular(tri(18)).parejo).toBe(true);
    expect(calcular(tri(12)).parejo).toBe(false);
  });
  it('el orden, el cigüeñal y el adelanto no se escogen', () => {
    const c = normalizar({ ...tri(9), ciguenal: 'juntos', orden: [9, 8, 7, 6, 5, 4, 3, 2, 1], adelantoGrados: 3 });
    expect([c.ciguenal, c.orden, admiteOrden(c)]).toEqual(['normal', [], false]);
    expect(llenado(c, 1800)).toBe(llenado({ ...c, adelantoGrados: 25 }, 1800));
  });
  it('se sacude mucho menos que un cilindro solo', () => {
    const uno = sacudidaG(con({ disposicion: 'linea', cilindros: 1 }), 100, 3000);
    for (const n of [9, 18]) expect(sacudidaG(tri(n), 100, 3000) / n, `${n}`).toBeLessThan(0.15 * uno);
  });
});

describe('cifras de fábrica', () => {
  // Publicadas de un motor de cada tipo: potencia, y peso. El nuestro es una estimación: se le pide andar cerca.
  it.each([
    ['h16', 400, 200, 2996],
    ['x24', 2660, 1080, 46400],
    ['opuestos', 690, 570, 16620],
    ['triangulo', 2730, 4018, 88200],
  ])('%s anda cerca de las publicadas', (id, potencia, peso, cm3) => {
    const c = de(id);
    const r = calcular(c);
    expect(Math.abs(hp(c) / potencia - 1), 'potencia').toBeLessThan(0.1);
    expect(Math.abs(r.masaKg / peso - 1), 'peso').toBeLessThan(0.1);
    expect(Math.abs(r.cilindradaCm3 / cm3 - 1), 'cilindrada').toBeLessThan(0.01);
    expect(r.avisos.filter((a) => a.nivel === 'peligro')).toEqual([]);
  });
});

describe('se oyen y se arman', () => {
  const corre = (k: ConfigSonido, rpm: number) => {
    const s = new Sintetizador(24000);
    s.configurar(k);
    const [a, b] = [new Float32Array(128), new Float32Array(128)];
    const todo: number[] = [];
    for (let i = 0; i < 120; i++) {
      s.fijar({ ...EN_SILENCIO, rpm, grados: (i * rpm * 6 * 128) / 24000, gas: 1, carga: 0.9, encendido: true });
      s.procesar(a, b);
      if (i > 60) todo.push(...a);
    }
    return todo;
  };
  it('los engranes que unen dos cigüeñales se oyen; en los demás no hay', () => {
    const k = configSonido(de('h16'), calcular(de('h16')), PERILLAS_NORMALES);
    const [con1, sin] = [corre(k, 6000), corre({ ...k, cadena: null }, 6000)];
    const rms = (x: number[]) => Math.sqrt(x.reduce((q, v) => q + v * v, 0) / x.length);
    const suma = rms(con1.map((v, i) => v - sin[i]!)) / rms(sin);
    expect(suma).toBeGreaterThan(0.03);
    expect(suma).toBeLessThan(0.6);
    expect(configSonido(de('x24'), calcular(de('x24')), PERILLAS_NORMALES).cadena).toBeNull();
  });
  it('el de pistones opuestos no suena a dos tiempos de moto', () => expect(mezclaDe(de('opuestos'))).toBe('clasico'));
  it('«Ponerle un gemelo»: V a X, bóxer a H, en línea a pistones opuestos y esos a triángulo; los demás no', () => {
    const { hace } = MODIFICACIONES.find((m) => m.id === 'gemelo')!;
    const queda = (c: ConfigMotor) => {
      const cambio = hace(c);
      return cambio && (({ disposicion, cilindros }) => `${disposicion} ${cilindros}`)(normalizar({ ...c, ...cambio }));
    };
    const pasa: [Disposicion, number, string | null][] = [['v', 6, 'x 12'], ['v', 8, 'x 16'], ['v', 12, 'x 24'], ['v', 10, null], ['boxer', 4, 'h 8'], ['boxer', 12, 'h 24'], ['linea', 4, 'opuestos 4'], ['opuestos', 6, 'triangulo 18'], ['opuestos', 5, null], ['radial', 9, null], ['h', 16, null]];
    for (const [disposicion, cilindros, sale] of pasa) expect(queda(con({ disposicion, cilindros, anguloV: 60 })), `${disposicion} ${cilindros}`).toBe(sale);
    // El doble de motor empuja casi el doble, y la X queda pareja.
    const v = de('v8-plano');
    const x = normalizar({ ...v, ...hace(v) });
    expect(calcular(x).parejo).toBe(true);
    expect(hp(x) / hp(v)).toBeGreaterThan(1.6);
  });
  it('con un cigüeñal, los pistones son los cilindros de siempre', () => {
    const c = motorBase();
    expect(pistones(c)).toEqual(encendidos(c));
    expect(desbalance(pistones(c)).parUno).toBeLessThan(1e-9);
  });
});
