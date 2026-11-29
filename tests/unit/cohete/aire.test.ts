// F2 · cohete: contrato `fuerzas-de-piezas` (arrastre y torque que estabiliza). Cada fuerza se compara con su fórmula.
import { beforeAll, describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { cdAAxialM2, datosCohete } from '../../../src/fisica/cohete';
import { condicionesEn } from '../../../src/mundo/escenarios';
import { Banco, cohete, def, escenarioEnAltura, iniciarRapier, ponerEstado } from './ayudas';

const ALTURA_M = 3000;
const esc = escenarioEnAltura(ALTURA_M);
const fuerzasDe = (b: Banco, pieza: string) => b.ultimo.estado.fuerzas.filter((f) => f.pieza === pieza && f.tipo === 'arrastre');

describe('arrastre del aire sobre el cohete', () => {
  beforeAll(async () => {
    await iniciarRapier();
  });

  it('subiendo derecho a velocidad v, el arrastre total a lo largo del eje es ½·ρ·CdA·v² con la densidad de esa altitud', () => {
    const g = cohete();
    const b = new Banco(g, esc);
    const alturaCm = ponerEstado(b, 0, [0, 100, 0]);
    b.correr(1, {});
    const rho = condicionesEn(esc, alturaCm).densidadAireKgM3;
    const cdA = cdAAxialM2(datosCohete(g, def)!);
    const arrastre = b.ultimo.estado.fuerzas.filter((f) => f.tipo === 'arrastre');
    const total = arrastre.reduce((s, f) => s + f.fuerza[1], 0);
    // La velocidad de ese paso es la de ahora; el modelo usa la del inicio del paso (100 m/s).
    expect(total).toBeCloseTo(-0.5 * rho * cdA * 100 * 100, -1);
    // Todo es arrastre «contra la velocidad»: ninguna fuerza de arrastre empuja hacia arriba.
    for (const f of arrastre) expect(f.fuerza[1]).toBeLessThanOrEqual(1e-9);
    b.liberar();
  });

  it('con menos aire, menos arrastre: a 30 km (0,02 kg/m³) es una fracción del de 3 km a la misma velocidad', () => {
    const bajo = new Banco(cohete(), esc);
    ponerEstado(bajo, 0, [0, 100, 0]);
    bajo.correr(1, {});
    const alto = new Banco(cohete(), escenarioEnAltura(30000));
    ponerEstado(alto, 0, [0, 100, 0]);
    alto.correr(1, {});
    const f = (b: Banco) => -b.ultimo.estado.fuerzas.filter((x) => x.tipo === 'arrastre').reduce((s, x) => s + x.fuerza[1], 0);
    const rhoBajo = condicionesEn(esc, ALTURA_M).densidadAireKgM3;
    expect(f(alto) / f(bajo)).toBeCloseTo(0.02 / rhoBajo, 2);
    bajo.liberar();
    alto.liberar();
  });

  it('por encima de los 60 km no hay aire: ninguna fuerza de arrastre', () => {
    const b = new Banco(cohete(), escenarioEnAltura(70000));
    ponerEstado(b, 20, [0, 300, 0]);
    b.correr(1, {});
    expect(b.ultimo.estado.fuerzas.filter((f) => f.tipo === 'arrastre')).toHaveLength(0);
    b.liberar();
  });

  it('el cono baja el arrastre: la misma subida con un cono ahusado a tope tiene menos arrastre que con un cono sin ahusar', () => {
    const f = (ahusado: number) => {
      const b = new Banco(cohete({ ahusado }), esc);
      ponerEstado(b, 0, [0, 100, 0]);
      b.correr(1, {});
      const r = -b.ultimo.estado.fuerzas.filter((x) => x.tipo === 'arrastre').reduce((s, x) => s + x.fuerza[1], 0);
      b.liberar();
      return r;
    };
    const con = f(0.9);
    const sin = f(0);
    const sinCono = (() => {
      const b = new Banco(cohete({ cono: false }), esc);
      ponerEstado(b, 0, [0, 100, 0]);
      b.correr(1, {});
      const r = -b.ultimo.estado.fuerzas.filter((x) => x.tipo === 'arrastre').reduce((s, x) => s + x.fuerza[1], 0);
      b.liberar();
      return r;
    })();
    console.log(`arrastre a 100 m/s y 3 km: sin cono ${sinCono.toFixed(0)} N · cono sin ahusar ${sin.toFixed(0)} N · cono ahusado a tope ${con.toFixed(0)} N`);
    expect(con).toBeLessThan(sin);
    expect(sin).toBeLessThan(sinCono + 1); // un cono sin ahusar no ayuda (es un bloque)
    expect(con).toBeLessThan(sinCono * 0.9);
  });

  it('un cono puesto al revés (la punta hacia abajo) no baja el arrastre', () => {
    const g = cohete();
    const cono = g.piezas.find((p) => p.uid === 'c1')!;
    cono.rotacion = [180, 0, 0];
    expect(datosCohete(g, def)!.conos).toHaveLength(0);
    expect(datosCohete(cohete(), def)!.conos).toHaveLength(1);
  });

  it('cada cono y cada aleta trae su fuerza de arrastre con tipo «arrastre» y su torque respecto del centro de masa', () => {
    const b = new Banco(cohete(), esc);
    ponerEstado(b, 10, [0, 100, 0]);
    b.correr(1, {});
    for (const uid of ['c1', 'a1', 'a2', 'a3', 'a4']) {
      const fs = fuerzasDe(b, uid);
      expect(fs.length, uid).toBeGreaterThan(0);
      for (const f of fs) {
        expect(f.torque.every(Number.isFinite)).toBe(true);
        expect(Math.hypot(...f.fuerza)).toBeGreaterThan(0);
      }
    }
    b.liberar();
  });
});

describe('aletas: el torque que estabiliza', () => {
  beforeAll(async () => {
    await iniciarRapier();
  });

  it('una aleta empuja contra la parte de la velocidad que cruza su cara: F = ½·ρ·CN·A·|v|·v⊥, y su torque devuelve la nariz hacia donde va', () => {
    const b = new Banco(cohete(), esc);
    // Nariz 10° hacia +Z y velocidad vertical: el aire llega desde un lado de la nariz.
    const alturaCm = ponerEstado(b, 10, [0, 80, 0]);
    b.correr(1, {});
    const rho = condicionesEn(esc, alturaCm).densidadAireKgM3;
    // Las aletas a1 y a2 tienen su cara fina en Z (girada 10° con el cohete): normal = (0, −sin 10°, cos 10°).
    const n = new Vector3(0, -Math.sin((10 * Math.PI) / 180), Math.cos((10 * Math.PI) / 180));
    const vn = new Vector3(0, 80, 0).dot(n);
    const esperado = 0.5 * rho * 2 * 0.25 * 80 * Math.abs(vn);
    const f = fuerzasDe(b, 'a1')[0]!;
    const lateral = new Vector3(...f.fuerza).dot(n);
    expect(Math.abs(lateral)).toBeCloseTo(esperado, 0);
    expect(Math.sign(lateral)).toBe(-Math.sign(vn)); // contra la velocidad que cruza
    b.liberar();
  });

  it('con las aletas, un cohete inclinado recibe un torque que lo endereza (nariz hacia −Z si está hacia +Z); sin aletas, el aire lo tumba más', () => {
    const torqueX = (op: Parameters<typeof cohete>[0]) => {
      const b = new Banco(cohete(op), esc);
      ponerEstado(b, 10, [0, 80, 0]);
      b.correr(1, {});
      const t = b.ultimo.estado.fuerzas.filter((f) => f.tipo === 'arrastre').reduce((s, f) => s + f.torque[0], 0);
      b.liberar();
      return t;
    };
    const con = torqueX({});
    const sin = torqueX({ aletas: 0 });
    console.log(`torque en X con la nariz 10° hacia +Z: con aletas ${con.toFixed(1)} N·m · sin aletas ${sin.toFixed(1)} N·m`);
    expect(con).toBeLessThan(0); // endereza
    expect(con).toBeLessThan(sin); // las aletas siempre aportan un torque que endereza
  });

  it('la inclinación que el aire devuelve crece con la velocidad al cuadrado: al doble de velocidad, cuatro veces el torque', () => {
    const torqueEn = (v: number) => {
      const b = new Banco(cohete(), esc);
      ponerEstado(b, 5, [0, v, 0]);
      b.correr(1, {});
      const t = b.ultimo.estado.fuerzas.filter((f) => f.tipo === 'arrastre' && f.pieza.startsWith('a')).reduce((s, f) => s + f.torque[0], 0);
      b.liberar();
      return t;
    };
    expect(torqueEn(160) / torqueEn(80)).toBeCloseTo(4, 0);
  });
});
