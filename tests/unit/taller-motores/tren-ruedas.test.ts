// Taller de motores (F21): los ejes, el diferencial y las dos ruedas sin carro, como los usa un vehículo con su propia física. Solo depende de `tren-motriz.ts` y `transmision/`.
import { describe, expect, it } from 'vitest';
import { camino, parEmbragueNm, type ConfigTransmision } from '../../../src/taller-motores/transmision';
import { TRANSMISION_BASE } from '../../../src/taller-motores/transmision/cajas';
import { TrenDosRuedas, semiejesNmRad, type SueloRueda } from '../../../src/taller-motores/tren-motriz';

const DT = 0.001;
const G = 9.81;
const J_MOTOR = 0.25;

interface Opciones {
  masaKg?: number;
  radioM?: number;
  jRueda?: number;
  /** Agarre de cada rueda motriz: las dos cargan 0,34 del peso cada una. */
  agarre?: [number, number];
  /** Cuánto más rápido pasa el suelo bajo la segunda rueda que bajo la primera, en m/s. */
  curvaMs?: number;
  /** Pasos de 1 ms por cada paso de la física que mueve el vehículo. */
  pasos?: number;
}

/** Un vehículo de mentira con un motor de par fijo: lo mínimo que haría la física del juego. */
class Banco {
  readonly tren = new TrenDosRuedas();
  wMotor = 100;
  velMs = 0;
  relacion = 0;
  capacidadNm: number;
  convertidorMm: number | null = null;
  frenoNm = 0;
  quita = 0;
  private readonly o: Required<Opciones>;
  constructor(t: Partial<ConfigTransmision> = {}, o: Opciones = {}) {
    const c = { ...TRANSMISION_BASE, ...t };
    this.o = { masaKg: 1600, radioM: 0.33, jRueda: 1.5, agarre: [1, 1], curvaMs: 0, pasos: 17, ...o };
    const { jRueda: inerciaKgM2, radioM, masaKg } = this.o;
    this.tren.configurar(c, [{ radioM, inerciaKgM2 }, { radioM, inerciaKgM2 }], semiejesNmRad(masaKg, radioM));
    this.capacidadNm = parEmbragueNm(c);
  }
  avanzar(s: number, par: number | ((w: number) => number)): this {
    const { masaKg, agarre, curvaMs, pasos } = this.o;
    for (let i = 0; i < Math.round(s / DT / pasos); i++) {
      // La física del juego solo se entera de la fuerza una vez por paso: entre tanto, el suelo pasa a la misma velocidad.
      let empuja = 0;
      const suelo = [0, 1].map((k): SueloRueda => ({ velMs: this.velMs + (k ? curvaMs / 2 : -curvaMs / 2), topeN: 0.34 * masaKg * G * agarre[k]!, frenoNm: this.frenoNm })) as [SueloRueda, SueloRueda];
      for (let n = 0; n < pasos; n++) {
        const da = typeof par === 'number' ? par : par(this.wMotor);
        this.quita = this.tren.paso(DT, this.wMotor, da, J_MOTOR, { relacion: this.relacion, capacidadNm: this.capacidadNm, convertidorMm: this.convertidorMm }, suelo);
        this.wMotor = Math.max(0, this.wMotor + ((da - this.quita) / J_MOTOR) * DT);
        empuja += this.tren.ruedas[0].fuerzaN + this.tren.ruedas[1].fuerzaN;
      }
      this.velMs += (empuja / pasos / masaKg) * DT * pasos;
    }
    return this;
  }
  get giros(): [number, number] {
    return [this.tren.ruedas[0].giro, this.tren.ruedas[1].giro];
  }
}
const primera = TRANSMISION_BASE.marchas[0]! * TRANSMISION_BASE.relacionFinal;
const tercera = TRANSMISION_BASE.marchas[2]! * TRANSMISION_BASE.relacionFinal;

describe('la fuerza que llega', () => {
  it.each([0, 1, 2, 3])('en la marcha %i + 1 va a menos de 2 %% de `camino`', (k) => {
    const b = new Banco();
    b.relacion = TRANSMISION_BASE.marchas[k]! * TRANSMISION_BASE.relacionFinal;
    b.velMs = 8;
    b.tren.ruedas.forEach((x) => x.rodar(8));
    b.wMotor = (8 / 0.33) * b.relacion;
    b.avanzar(1.2, 200);
    // Parte del par se va en acelerar el motor: lo que entra a la caja es lo que el tren le quita.
    const pide = camino(TRANSMISION_BASE, b.quita, 3000, k + 1).parRuedasNm;
    expect(b.tren.parRuedasNm / pide).toBeGreaterThan(0.98);
    expect(b.tren.parRuedasNm / pide).toBeLessThan(1.02);
  });
  it('el vehículo acelera casi lo mismo si su física va cada milisegundo o cada 17', () => {
    const v = [1, 17].map((pasos) => {
      const b = new Banco({}, { pasos });
      b.relacion = primera;
      return b.avanzar(3, 250).velMs;
    });
    expect(v[1]! / v[0]!).toBeGreaterThan(0.99);
    expect(v[1]! / v[0]!).toBeLessThan(1.01);
  });
});

describe('punto muerto y reversa', () => {
  it('en punto muerto no llega nada: el motor sube libre y el vehículo rueda solo', () => {
    const b = new Banco();
    b.velMs = 10;
    b.tren.ruedas.forEach((x) => x.rodar(10));
    b.avanzar(1, 50);
    expect(b.quita).toBe(0);
    expect(b.tren.parRuedasNm).toBe(0);
    expect(b.wMotor).toBeGreaterThan(290);
    expect(b.tren.ejes.eje).toBeCloseTo(b.wMotor, 0);
    expect(b.velMs).toBeCloseTo(10, 3);
  });
  it('al meter marcha rodando, los ejes entran a la par de las ruedas y el embrague trae al motor, sin coletazo', () => {
    const b = new Banco();
    b.velMs = 10;
    b.tren.ruedas.forEach((x) => x.rodar(10));
    b.avanzar(0.2, 0);
    b.relacion = tercera;
    b.capacidadNm = 300;
    let mayor = 0;
    for (let i = 0; i < 60; i++) {
      b.avanzar(0.017, 0);
      mayor = Math.max(mayor, Math.abs(b.tren.ejes.parEjeNm));
    }
    expect(b.wMotor / ((b.velMs / 0.33) * tercera)).toBeCloseTo(1, 1);
    expect(mayor).toBeLessThan(300 * 1.8);
  });
  it('en reversa va hacia atrás tan rápido como iría hacia adelante, con el motor y los ejes girando en su sentido', () => {
    const [ida, vuelta] = [primera, -primera].map((rel) => {
      const b = new Banco();
      b.relacion = rel;
      return b.avanzar(2, 200);
    }) as [Banco, Banco];
    expect(ida.velMs).toBeGreaterThan(5);
    expect(vuelta.velMs).toBeCloseTo(-ida.velMs, 6);
    expect(vuelta.tren.ejes.eje).toBeCloseTo(ida.tren.ejes.eje, 6);
    expect(vuelta.tren.parRuedasNm).toBeLessThan(0);
    expect(vuelta.tren.ejes.parEjeNm).toBeGreaterThan(0);
  });
  it('en reversa también patina, y al soltar el gas el motor frena', () => {
    const b = new Banco({}, { agarre: [0.15, 0.15] });
    b.relacion = -primera;
    b.wMotor = 500;
    b.avanzar(0.5, 400);
    expect(b.tren.ruedas.every((x) => x.patina)).toBe(true);
    const c = new Banco();
    c.relacion = -primera;
    c.avanzar(2, 200);
    const antes = c.velMs;
    c.avanzar(1, -40);
    expect(c.velMs).toBeGreaterThan(antes);
    expect(c.tren.parRuedasNm).toBeGreaterThan(0);
  });
  it('de primera a reversa sin pasar por punto muerto, ni un número raro ni un choque', () => {
    const b = new Banco();
    b.relacion = primera;
    b.avanzar(1, 200);
    b.relacion = -primera;
    b.avanzar(2, 200);
    expect(Number.isFinite(b.velMs + b.wMotor + b.tren.ejes.torsion)).toBe(true);
    expect(b.velMs).toBeLessThan(0);
  });
  it('el convertidor empuja también hacia atrás, y en punto muerto no', () => {
    const b = new Banco({ acople: 'convertidor' });
    b.convertidorMm = 280;
    b.capacidadNm = 0;
    b.wMotor = 200;
    b.avanzar(0.5, 0);
    expect(b.velMs).toBe(0);
    b.relacion = -primera;
    b.avanzar(1, 200);
    expect(b.velMs).toBeLessThan(-1);
  });
});

describe('dos ruedas y su diferencial', () => {
  const hielo = (diferencial: ConfigTransmision['diferencial']) => {
    const b = new Banco({ diferencial }, { agarre: [0.05, 1] });
    b.relacion = primera;
    return b.avanzar(2, 250);
  };
  it('con una rueda en hielo, el abierto se queda patinando, el autoblocante sale mejor y el bloqueado empuja con la otra', () => {
    const [a, l, q] = [hielo('abierto'), hielo('autoblocante'), hielo('bloqueado')];
    expect(a.velMs).toBeGreaterThan(0);
    expect(l.velMs).toBeGreaterThan(a.velMs * 1.5);
    expect(q.velMs).toBeGreaterThan(l.velMs);
    // Bloqueado aprovecha lo que agarran las dos juntas, menos el 13 % que pierde una llanta al correr.
    const lasDos = (0.05 + 1) * 0.34 * G * 2;
    expect(q.velMs).toBeGreaterThan(0.86 * lasDos);
    expect(q.velMs).toBeLessThan(lasDos);
    expect(a.tren.ruedas[0].patina).toBe(true);
    expect(a.tren.ruedas[1].patina).toBe(false);
    // El abierto da a la buena lo mismo que a la mala: lo que agarra el hielo más lo que se lleva esa rueda en ganar vueltas.
    const [mala, buena] = a.giros;
    const porAgarre = a.velMs - (1.5 * (mala - buena)) / 0.33 / 1600;
    const delHielo = 2 * 0.05 * 0.34 * G * 2;
    expect(porAgarre).toBeGreaterThan(0.86 * delHielo);
    expect(porAgarre).toBeLessThan(1.02 * delHielo);
  });
  it('el bloqueado las hace girar iguales aunque una esté en hielo; el abierto, no', () => {
    const [i, d] = hielo('bloqueado').giros;
    expect(i).toBeCloseTo(d, 9);
    const [x, y] = hielo('abierto').giros;
    expect(x).toBeGreaterThan(y * 2);
  });
  it('en curva, el abierto y el autoblocante sin gas las dejan girar distinto; el bloqueado arrastra la de afuera y empuja la de adentro', () => {
    const curva = (diferencial: ConfigTransmision['diferencial']) => {
      const b = new Banco({ diferencial }, { curvaMs: 1 });
      b.velMs = 8;
      b.tren.ruedas[0].rodar(7.5);
      b.tren.ruedas[1].rodar(8.5);
      return b.avanzar(1, 0).tren.ruedas.map((x) => x.fuerzaN);
    };
    const [ai, ad] = curva('abierto') as [number, number];
    expect(Math.abs(ai - ad)).toBeLessThan(1);
    const [li, ld] = curva('autoblocante') as [number, number];
    const [bi, bd] = curva('bloqueado') as [number, number];
    expect(bi).toBeGreaterThan(500);
    expect(bd).toBeLessThan(-500);
    // El autoblocante también estorba un poco, por lo que aprietan sus discos.
    expect(li).toBeGreaterThan(0);
    expect(li - ld).toBeLessThan((bi - bd) * 0.6);
  });
  it('el autoblocante no da a la lenta más de dos veces y media lo de la rápida, fuera de lo que ya aprieta', () => {
    const { tren } = hielo('autoblocante');
    const mitad = tren.parRuedasNm / 2;
    const aprieta = 0.015 * 1e-3 * TRANSMISION_BASE.coronaMm ** 3;
    expect(tren.traspasoNm).toBeGreaterThan(0);
    expect((mitad + tren.traspasoNm - aprieta) / (mitad - tren.traspasoNm + aprieta)).toBeCloseTo(2.5, 3);
  });
  it('si una rueda se suelta, con el abierto toda la fuerza se va por ese lado y con el bloqueado sigue andando', () => {
    const suelta = (diferencial: ConfigTransmision['diferencial']) => {
      const b = new Banco({ diferencial }, { agarre: [0, 1] });
      b.relacion = primera;
      return b.avanzar(1.5, (w) => (w > 600 ? -50 : 250));
    };
    const a = suelta('abierto');
    expect(a.tren.ruedas[0].fuerzaN).toBe(0);
    expect(Math.abs(a.tren.ruedas[1].fuerzaN)).toBeLessThan(400);
    expect(suelta('bloqueado').velMs).toBeGreaterThan(a.velMs * 5);
  });
  it('las dos con el mismo agarre andan igual con cualquier diferencial', () => {
    const v = (['abierto', 'autoblocante', 'bloqueado'] as const).map((diferencial) => {
      const b = new Banco({ diferencial });
      b.relacion = tercera;
      return b.avanzar(2, 200).velMs;
    });
    expect(v[1]).toBe(v[0]);
    expect(v[2]).toBe(v[0]);
  });
});

describe('el freno y los vehículos ligeros', () => {
  it('el freno para la rueda y no la hace girar al revés', () => {
    const b = new Banco();
    b.velMs = 15;
    b.tren.ruedas.forEach((x) => x.rodar(15));
    b.frenoNm = 6000;
    b.avanzar(0.3, 0);
    expect(b.giros).toEqual([0, 0]);
    // Bloqueadas, patinan: 0,68 del peso × agarre, menos lo que pierde al correr.
    expect(b.velMs).toBeLessThan(15 - 0.3 * 0.68 * G * 0.8);
    b.avanzar(4, 0);
    expect(Math.abs(b.velMs)).toBeLessThan(0.05);
  });
  it.each([
    ['kart de 90 kg', 90, 0.14, 0.02, 12],
    ['carrito de 40 kg', 40, 0.1, 0.004, 3],
    ['camión de 9 t', 9000, 0.5, 40, 900],
  ])('%s: arranca, patina, cambia y frena sin números raros', (_, masaKg, radioM, jRueda, par) => {
    for (const diferencial of ['abierto', 'autoblocante', 'bloqueado'] as const) {
      const b = new Banco({ diferencial }, { masaKg, radioM, jRueda, agarre: [0.7, 1] });
      const gas = (w: number) => (w > 600 ? -0.2 * par : par);
      let mayor = 0;
      for (const rel of [22, 9, 0, 4, -18, 0, 22]) {
        b.relacion = rel;
        b.avanzar(0.8, gas);
        mayor = Math.max(mayor, Math.abs(b.velMs));
      }
      b.relacion = 0;
      b.frenoNm = masaKg * G * radioM;
      b.avanzar(6, 0);
      expect(Number.isFinite(b.velMs + b.wMotor + b.tren.ejes.torsion)).toBe(true);
      expect(mayor).toBeGreaterThan(1);
      // Ni más rápido de lo que dan las vueltas del motor en la marcha más larga que se puso.
      expect(mayor).toBeLessThan((700 / 4) * radioM * 1.2);
      expect(Math.abs(b.velMs)).toBeLessThan(0.1);
    }
  });
});
