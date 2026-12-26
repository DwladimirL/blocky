// Taller de motores (F21) · cómo se sacude el bloque: los pistones que frenan y arrancan en cada media vuelta, el tirón de cada explosión y el par que lo tuerce sobre sus
// soportes. Sale de los mismos grados y del mismo llenado que el sonido. Puro.
import { esGiratoria, esRotativo, type ConfigMotor } from './modelo';
import type { ResultadoMotor } from './calculo';
import { cojeraDe, giraHacia, llenaCiclo, pistones, pulsos, type Cojera, type Piston, type Pulso } from './encendido';
import type { EstadoSonido, GolpeSonido } from './sintesis';

const RAD = Math.PI / 180;
/** Radio del cigüeñal entre largo de biela, el mismo del dibujo. */
const LAMBDA = 1 / 3.3;
const PASO = 1 / 1000;

/** Un vector que gira: su parte real e imaginaria. */
type C2 = [number, number];
const suma = (z: C2, re: number, im: number) => {
  z[0] += re;
  z[1] += im;
};

/**
 * Lo que queda sin equilibrar, en veces la fuerza de un pistón. `uno` gira una vez por vuelta y `dos`, dos; van en los dos sentidos. El contrapeso del cigüeñal ya quitó lo que gira con él.
 * Los pares (`uno` y `dos` con el puesto de cada cilindro) cabecean el bloque.
 */
export interface Desbalance {
  unoAtras: C2;
  /** Lo mismo de un cigüeñal que gira al revés. */
  unoAdelante: C2;
  dosAdelante: C2;
  dosAtras: C2;
  parUno: number;
  parDos: number;
}

/** Con dos cigüeñales, los dos giran para el mismo lado (los une un eje en el medio): sus contrapesos se suman igual que en uno. `hacia`: para dónde gira el de cada pistón. */
export function desbalance<P extends Pick<Piston, 'puesto' | 'inclinacion' | 'enciende'>>(es: readonly P[], hacia: (e: P) => 1 | -1 = () => 1): Desbalance {
  const unoAtras: C2 = [0, 0];
  const unoAdelante: C2 = [0, 0];
  const dosAdelante: C2 = [0, 0];
  const dosAtras: C2 = [0, 0];
  const p1: C2 = [0, 0];
  const p2: C2 = [0, 0];
  const p3: C2 = [0, 0];
  const medio = Math.max(...es.map((e) => e.puesto)) / 2;
  for (const e of es) {
    const d = (90 - e.inclinacion) * RAD;
    const g = e.enciende * RAD;
    const z = e.puesto - medio;
    // cos θ sobre el eje del cilindro = medio giro para un lado y medio para el otro. El que gira con el cigüeñal lo anula el contrapeso.
    const s = hacia(e);
    suma(s > 0 ? unoAtras : unoAdelante, 0.5 * Math.cos(d - s * g), 0.5 * Math.sin(d - s * g));
    suma(dosAdelante, 0.5 * LAMBDA * Math.cos(d - 2 * g), 0.5 * LAMBDA * Math.sin(d - 2 * g));
    suma(dosAtras, 0.5 * LAMBDA * Math.cos(d + 2 * g), 0.5 * LAMBDA * Math.sin(d + 2 * g));
    suma(p1, z * 0.5 * Math.cos(d - s * g), z * 0.5 * Math.sin(d - s * g));
    suma(p2, z * 0.5 * LAMBDA * Math.cos(d - 2 * g), z * 0.5 * LAMBDA * Math.sin(d - 2 * g));
    suma(p3, z * 0.5 * LAMBDA * Math.cos(d + 2 * g), z * 0.5 * LAMBDA * Math.sin(d + 2 * g));
  }
  return { unoAtras, unoAdelante, dosAdelante, dosAtras, parUno: Math.hypot(...p1), parDos: Math.hypot(...p2) + Math.hypot(...p3) };
}

/** Un rotor gira en círculo y su contrapeso lo anula entero: no queda nada que sacuda. En una estrella giratoria nada sube y baja: vistos desde fuera, los pistones también dan vueltas en círculo, alrededor del muñón. */
const NADA: Desbalance = { unoAtras: [0, 0], unoAdelante: [0, 0], dosAdelante: [0, 0], dosAtras: [0, 0], parUno: 0, parDos: 0 };
const desbalanceDe = (c: ConfigMotor): Desbalance => (esRotativo(c) || esGiratoria(c) ? NADA : desbalance(pistones(c), (e) => giraHacia(c, e.eje)));

/** Peso de lo que sube y baja en un cilindro (pistón, bulón y parte de la biela), en kg. Supuesto: 0,75 kg con 102 mm. */
const vaivenKg = (c: ConfigMotor) => 0.75 * (c.diametroMm / 102) ** 2.6;

/** Cuánto sacude al bloque suelto lo que no se equilibra, en g. */
export function sacudidaG(c: ConfigMotor, masaKg: number, rpm: number, d: Desbalance = desbalanceDe(c)): number {
  const w = (rpm * Math.PI) / 30;
  const f = Math.hypot(...d.unoAtras) + Math.hypot(...d.unoAdelante) + Math.hypot(...d.dosAdelante) + Math.hypot(...d.dosAtras) + 0.5 * (d.parUno + d.parDos);
  return (vaivenKg(c) * (c.carreraMm / 2000) * w * w * f) / masaKg / 9.81;
}

/** Dónde está el bloque: grados de ladeo y de cabeceo, y corrimiento en partes del tamaño del motor. Va cerca de lo real, apenas agrandado para que se vea; la proporción entre motores y vueltas se conserva. */
export interface Meneo {
  ladeo: number;
  cabeceo: number;
  x: number;
  y: number;
}

export class Vibracion {
  meneo: Meneo = { ladeo: 0, cabeceo: 0, x: 0, y: 0 };
  private es: Pulso[] = [];
  private d: Desbalance = desbalance([{ puesto: 0, inclinacion: 0, enciende: 0 }]);
  private c: ConfigMotor | null = null;
  private masa = 100;
  private temblor = 0;
  private cojera: Cojera | null = null;
  private tuerce = 1;
  private ladeo = 0;
  private vLadeo = 0;
  private pulso = 0;
  private media = 0;
  private salto = 0;
  private vSalto = 0;
  private inclina = 0;
  private vInclina = 0;
  private resto = 0;

  configurar(c: ConfigMotor, r: ResultadoMotor): void {
    this.c = c;
    this.es = pulsos(c);
    this.d = desbalanceDe(c);
    this.masa = r.masaKg;
    this.temblor = r.temblor;
    this.cojera = cojeraDe(c);
    // Más par lo tuerce más: hasta algo más de 1° a fondo, lo que ceden unos soportes de goma firmes.
    this.tuerce = (1.25 * r.parMaxNm) / (r.parMaxNm + 220);
  }

  /** `parRel`: par de ahora sobre el máximo (negativo al frenar). `mueve`: 1 normal, 0 con «menos movimiento». `empujeG`: lo que acelera el carro; echa el motor para atrás sobre sus soportes. */
  avanzar(dt: number, s: EstadoSonido, parRel: number, golpes: readonly GolpeSonido[], mueve = 1, empujeG = 0): Meneo {
    const { c, es } = this;
    if (!c) return this.meneo;
    for (const g of golpes) {
      if (g.tipo === 'acople') this.vLadeo += 11 * g.fuerza;
      else if (g.tipo === 'ladrido') this.vSalto += 0.05 * g.fuerza;
      else if (g.tipo === 'petardo') this.vSalto += 0.02 * g.fuerza;
      else if (g.tipo === 'revienta') {
        this.vLadeo += 160;
        this.vSalto += 1.2;
      }
    }
    const w0 = 2 * Math.PI * 7.5;
    const porSeg = s.rpm * 6;
    const cil = es.length;
    this.resto = Math.min(0.1, this.resto + dt);
    let g = s.grados - porSeg * this.resto;
    while (this.resto >= PASO) {
      this.resto -= PASO;
      g += porSeg * PASO;
      let golpe = 0;
      if (s.rpm > 1) {
        const ciclo = Math.floor(g / 720);
        for (let i = 0; i < cil; i++) {
          let a = g - 720 * ciclo - es[i]!.enciende;
          let k = ciclo;
          if (a < 0) {
            a += 720;
            k--;
          }
          const { duerme } = es[i]!;
          // Un cilindro dormido es un resorte de aire: devuelve al bajar lo que costó apretarlo.
          if (duerme === 'siempre' || (duerme === 'a-ratos' && s.descanso > 0.5)) {
            if (a < 120) golpe += Math.sin(((a + 120) * Math.PI) / 120) ** 2 * 0.3;
            else if (a > 600) golpe -= Math.sin(((a - 600) * Math.PI) / 120) ** 2 * 0.3;
            continue;
          }
          // Empuja media vuelta; antes, la compresión lo frena.
          if (a < 180) golpe += Math.sin((a * Math.PI) / 180) ** 2 * (s.encendido ? (0.28 + 0.72 * Math.max(s.gas * 0.6, s.carga)) * (1 - s.corte) * (1 + 0.6 * s.descanso) * llenaCiclo(k, i, this.temblor, s.gas, this.cojera) : 0);
          else if (a > 600) golpe -= Math.sin(((a - 600) * Math.PI) / 120) ** 2 * 0.3;
        }
      }
      // Muchos cilindros se tapan los huecos: queda la diferencia con el promedio.
      this.media += (golpe - this.media) * PASO * 4;
      this.pulso += (golpe - this.media - this.pulso) * PASO * 90;
      const empuja = this.tuerce * parRel + this.pulso * 0.55;
      this.vLadeo += (w0 * w0 * (empuja - this.ladeo) - 0.3 * w0 * this.vLadeo) * PASO;
      this.ladeo += this.vLadeo * PASO;
      this.vSalto += (-55 * 55 * this.salto - 22 * this.vSalto) * PASO;
      this.salto += this.vSalto * PASO;
      this.vInclina += (34 * 34 * (0.55 * empujeG - this.inclina) - 16 * this.vInclina) * PASO;
      this.inclina += this.vInclina * PASO;
    }
    // — Lo que vibra a la velocidad del cigüeñal. A muchas vueltas da varias por cuadro: se mira en un punto al azar del último, como lo vería el ojo. —
    const w = s.grados * RAD - Math.random() * Math.min(2 * Math.PI, porSeg * RAD * dt);
    const alto = Math.min(1.15, s.rpm / c.rpmCorte);
    const gs = (vaivenKg(c) * (c.carreraMm / 2000) * ((s.rpm * Math.PI) / 30) ** 2) / this.masa / 9.81;
    const { unoAtras: a, unoAdelante: f, dosAdelante: b, dosAtras: e } = this.d;
    const [c1, s1, c2, s2] = [Math.cos(w), Math.sin(w), Math.cos(2 * w), Math.sin(2 * w)];
    const fx = a[0] * c1 - a[1] * s1 + (f[0] * c1 + f[1] * s1) + (b[0] * c2 - b[1] * s2) + (e[0] * c2 + e[1] * s2);
    const fy = a[0] * s1 + a[1] * c1 + (f[1] * c1 - f[0] * s1) + (b[0] * s2 + b[1] * c2) + (e[1] * c2 - e[0] * s2);
    const total = gs * (Math.hypot(...a) + Math.hypot(...f) + Math.hypot(...b) + Math.hypot(...e)) || 1e-9;
    // De g a lo que se ve: crece rápido al principio y se frena, para que nada salga volando.
    const ve = (0.0075 * total) / (total + 5) / total;
    // Ningún motor es perfecto: todos zumban, y más con vueltas y con carga.
    const zumba = 0.0005 * Math.min(1, s.rpm / 400) + 0.0022 * alto ** 1.4 * (0.45 + 0.55 * Math.max(s.gas, s.carga)) + (s.corte > 0.02 ? 0.0018 * s.corte * alto : 0);
    const azar = () => Math.random() * 2 - 1;
    const parG = gs * (this.d.parUno + this.d.parDos);
    this.meneo = {
      // Cada explosión da su tirón: en ralentí, con pocos cilindros o levas bravas, se cuentan una por una.
      ladeo: (this.ladeo + this.pulso * 1.5 + azar() * zumba * 22) * mueve,
      cabeceo: (((0.24 * parG) / (parG + 5)) * Math.sin(w) + this.inclina) * mueve,
      x: (fx * gs * ve + azar() * zumba) * mueve,
      y: (fy * gs * ve + azar() * zumba + this.salto * 0.12) * mueve,
    };
    return this.meneo;
  }

  quieto(): void {
    this.ladeo = this.vLadeo = this.pulso = this.media = this.salto = this.vSalto = this.inclina = this.vInclina = 0;
  }
}
