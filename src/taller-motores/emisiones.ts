// Taller de motores (F21) · lo que sale por el escape: vapor con el tubo frío, hollín cuando sobra combustible y aceite quemado cuando el motor sufre. Un motor de gasolina
// sano y caliente casi no echa nada. Puro. Las proporciones son reglas de taller llevadas a escala de 0 a 1, no una medida de gases.
import { deCarter, esGiratoria, esOpuesto, esRotativo, type ConfigMotor } from './modelo';

export interface EntradaHumo {
  encendido: boolean;
  /** Vueltas sobre el corte y par sobre el máximo. */
  giro: number;
  carga: number;
  gas: number;
  /** Presión que hay y la que pide el gas, en bar. */
  bar: number;
  barPide: number;
  dano: number;
  /** Temperatura de la punta del escape, en °C. */
  puntaC: number;
}

/** De 0 (nada) a 1 (una nube). */
export interface Humo {
  vapor: number;
  hollin: number;
  aceite: number;
  /** Con cuánta fuerza sale el gas. */
  empuje: number;
}

const tope = (x: number) => Math.min(1, Math.max(0, x));

/** El que cada motor quema aunque esté sano: el dos tiempos lo lleva mezclado en la gasolina, al rotativo se lo inyectan para los sellos y en los de estrella, y en los pistones de arriba de uno de pistones opuestos, se cuela. */
function aceitePropio(c: ConfigMotor, giro: number, carga: number): number {
  if (deCarter(c)) return 0.3 + 0.12 * carga * giro;
  if (esRotativo(c)) return 0.1 + 0.05 * (1 - giro);
  // El aceite de ricino entra con la mezcla, da una pasada y sale entero por el escape: no hay cárter donde juntarlo.
  if (esGiratoria(c)) return 0.34 + 0.1 * giro;
  return c.disposicion === 'radial' || esOpuesto(c) ? 0.1 * (1 - 0.5 * giro) : 0;
}

export function humoDe(c: ConfigMotor, gastoLh: number, e: EntradaHumo): Humo {
  if (!e.encendido) return { vapor: 0, hollin: 0, aceite: 0, empuje: 0 };
  const diesel = c.combustible === 'diesel';
  // Lo que quema ahora mismo: un motor que gasta 60 L/h a fondo echa la mitad que uno de 250.
  const quema = Math.min(1.6, Math.sqrt(gastoLh / 120)) * (0.08 + 0.92 * tope(e.giro) * tope(e.carga));
  // Al pisar, el combustible llega antes que el aire del turbo: esa es la bocanada negra.
  const faltaAire = e.barPide > 0.05 ? tope((e.barPide - e.bar) / e.barPide) * tope(e.gas * 1.3) : 0;
  const rica = Math.max(0, (diesel ? 1.02 : 0.84) - c.mezcla);
  const agua = diesel ? 0.5 : c.combustible === 'metanol' ? 1.5 : c.combustible === 'e85' || c.combustible === 'nitro' ? 1.35 : 1;
  return {
    // El agua de la combustión se condensa hasta que la punta pasa de unos 100 °C. El alcohol da más agua.
    vapor: tope(tope((130 - e.puntaC) / 80) * (0.28 + 0.3 * tope(e.giro)) * agua),
    hollin: tope(quema * (diesel ? 0.16 + 0.85 * faltaAire + 1.6 * rica : 0.02 + 0.1 * faltaAire + 2.6 * rica)),
    aceite: tope(e.dano * 0.95 - 0.08 + aceitePropio(c, tope(e.giro), tope(e.carga))),
    empuje: 0.12 + 0.88 * tope(e.giro) * (0.35 + 0.65 * tope(e.carga)),
  };
}
