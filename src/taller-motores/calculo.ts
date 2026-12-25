// Taller de motores (F21) · de las medidas a las cifras: par y potencia en cada giro, turbo, detonación, gasto y lo que aguanta. Cuentas cortas y puras, afinadas para que el
// V8 de referencia dé sus cifras publicadas (criterio 3); el resto de los motores es una estimación.
import { COMBUSTIBLES, INTERNOS, MATERIALES, TOMAS, type ConfigMotor } from './modelo';
import { encendidos, intervalos } from './encendido';

const limitar = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
export const HP_POR_KW = 1.34102;
export const PS_POR_KW = 1.35962;

/** Densidad del aire de fuera, en kg/m³ (25 °C, nivel del mar). */
const AIRE_KGM3 = 1.18;
/** Fracción de la energía que un motor real saca del rendimiento ideal. Afinado con el V8 de referencia. */
const APROVECHA = 0.753;

export interface PuntoCurva {
  rpm: number;
  parNm: number;
  potenciaKW: number;
  presionBar: number;
}

export interface Aviso {
  nivel: 'aviso' | 'peligro';
  texto: string;
}

export interface ResultadoMotor {
  cilindradaCm3: number;
  curva: PuntoCurva[];
  parMaxNm: number;
  rpmParMax: number;
  potenciaKW: number;
  rpmPotencia: number;
  rpmRalenti: number;
  /** Cruce de las levas, en grados: cuánto tiempo están abiertas las dos válvulas. */
  cruceGrados: number;
  /** De 0 a 1: cuánto tiembla en ralentí. */
  temblor: number;
  masaKg: number;
  /** Velocidad media del pistón al corte, en m/s, y el giro que aguantan las piezas. */
  pistonMs: number;
  rpmAguanta: number;
  empujeMaxBar: number;
  /** Puntos de compresión por encima de lo que aguanta el combustible (0 o menos: no detona). */
  detona: number;
  gastoLh: number;
  enciende: boolean;
  parejo: boolean;
  avisos: Aviso[];
}

export const cilindradaCm3 = (c: Pick<ConfigMotor, 'cilindros' | 'diametroMm' | 'carreraMm'>) => (c.cilindros * Math.PI * (c.diametroMm / 20) ** 2 * c.carreraMm) / 10;
export const velocidadPistonMs = (carreraMm: number, rpm: number) => (2 * carreraMm * rpm) / 60000;

/** Con 2, 3, 4 y 5 válvulas por cilindro: más paso de aire arriba. */
const RESPIRA_VALVULAS = [0.84, 0.93, 1, 1.04];

/** Giro en que el motor respira mejor: más leva y más alzada lo suben; más carrera lo baja. */
export function rpmRespira(c: ConfigMotor): number {
  const piston = 18.6 * (1 + (c.levaDuracionGrados - 260) / 130) * (c.levaAlzadaMm / (c.diametroMm * 0.1076)) ** 0.3;
  return limitar((piston * RESPIRA_VALVULAS[c.valvulas - 2]! * 30000) / c.carreraMm, 700, 23000);
}

/** Llenado de los cilindros (1 = un cilindro entero de aire de fuera). */
export function llenado(c: ConfigMotor, rpm: number): number {
  const x = rpm / rpmRespira(c);
  const bajo = limitar(0.2 + (c.levaDuracionGrados - 230) / 180, 0.12, 0.85);
  const forma = x < 1 ? 1 - bajo * (1 - x) ** 2 : 1 - 0.9 * (x - 1) ** 2;
  // El tubo ideal crece con el aire que pasa por cada salida; corto de diámetro ahoga arriba, sobrado pierde algo abajo.
  const salidas = c.cruce === 'junto' ? 1 : 2;
  const flujo = ((cilindradaCm3(c) / 1000) * rpm * (1 + presionPedida(c) * 0.6)) / 2000 / salidas;
  const ideal = 21.5 * Math.sqrt(Math.max(flujo, 0.05));
  const falta = Math.max(0, ideal / c.escapeDiametroMm - 1);
  const sobra = Math.max(0, c.escapeDiametroMm / ideal - 1.6);
  const escape = (1 / (1 + 0.5 * falta ** 1.5)) * (1 - 0.03 * Math.min(sobra, 3)) * (1 - 0.07 * (c.silenciador / 100));
  // La onda que vuelve del tubo ayuda en un giro y estorba en otros.
  const onda = 1 + (c.tubosParejos ? 0.03 : 0.012) * Math.cos(2 * Math.PI * ((rpm * c.escapeLargoM) / 13500 - 1));
  return Math.max(0.15, 1.05 * TOMAS[c.toma].llena * Math.max(0.12, forma) * escape * onda);
}

const presionPedida = (c: ConfigMotor) => (c.aspiracion === 'natural' ? 0 : c.presionBar);

/** Presión de más en la admisión a fondo, en bar, ya con el turbo cargado. El compresor sopla desde abajo; el turbo, desde que el escape le da para girar. */
export function presionBar(c: ConfigMotor, rpm: number): number {
  if (c.aspiracion === 'natural') return 0;
  if (c.aspiracion === 'compresor') return c.presionBar * limitar(0.55 + (0.45 * rpm) / (0.6 * c.rpmCorte), 0, 1);
  const flujo = ((cilindradaCm3(c) / 1000) * rpm) / 1000;
  const pide = c.turbos * (1.6 + 7 * (c.turboTamano / 100)) * (0.7 + 0.3 * c.presionBar);
  const carga = 1 / (1 + Math.exp(-7 * (flujo / pide - 0.8)));
  // Un turbo chico se queda sin aire arriba.
  const topeFlujo = c.turbos * (13 + 45 * (c.turboTamano / 100));
  return c.presionBar * carga * Math.min(1, (topeFlujo / Math.max(flujo, 0.01)) ** 0.8);
}

/** Aire más denso por la presión, contando que comprimirlo lo calienta. */
function densidad(c: ConfigMotor, bar: number): { factor: number; calor: number } {
  const pr = 1 + bar;
  const sube = (pr ** 0.286 - 1) / 0.7;
  const calor = 1 + sube * (c.intercooler ? 0.35 : 1);
  return { factor: pr / calor, calor };
}

/** Puntos de compresión de más para el combustible: positivo, detona. */
export function detonacion(c: ConfigMotor, bar: number, nitrosoHp = 0): number {
  const f = COMBUSTIBLES[c.combustible];
  if (f.octanaje === null) return 0;
  const { calor } = densidad(c, bar);
  const efectiva = c.compresion * (1 + bar) ** 0.33 * calor ** 0.5;
  const aguanta = 10.6 + 0.24 * (f.octanaje - 87) + 40 * f.frio + 8 * Math.max(0, 0.95 - c.mezcla) - 10 * Math.max(0, c.mezcla - 1);
  // Más oxígeno, más calor: un punto por cada 45 hp de nitroso y litro.
  return efectiva - aguanta + nitrosoHp / (cilindradaCm3(c) / 1000) / 45;
}

const factorMezcla = (c: ConfigMotor) => (c.combustible === 'diesel' ? 0.74 / c.mezcla ** 0.5 : c.mezcla <= 1 ? 1 - 2.2 * (c.mezcla - 0.88) ** 2 : 0.97 - 1.4 * (c.mezcla - 1));

/** Roce y bombeo a todo gas, en bar de presión media: crece con la velocidad del pistón. */
export const roceBar = (c: ConfigMotor, rpm: number) => {
  const v = velocidadPistonMs(c.carreraMm, rpm);
  return 0.5 + 0.055 * v + 0.0022 * v * v;
};

/** Par a todo gas en `rpm`, en N·m, con `bar` de presión de más (por defecto, la que da el turbo ya cargado). */
export function parNm(c: ConfigMotor, rpm: number, bar = presionBar(c, rpm)): number {
  const f = COMBUSTIBLES[c.combustible];
  if (f.octanaje === null && c.compresion < 13) return 0;
  const litros = cilindradaCm3(c) / 1000;
  const v = litros / 1000;
  const aireKg = llenado(c, rpm) * v * AIRE_KGM3 * densidad(c, bar).factor * (1 + f.frio);
  let trabajoJ = aireKg * (f.energiaMJkg / f.aire) * 1e6 * factorMezcla(c) * APROVECHA * (1 - c.compresion ** -0.3);
  const de = detonacion(c, bar);
  if (de > 0) trabajoJ *= 1 / (1 + 0.07 * de + 0.02 * de * de);
  if (f.octanaje === null) trabajoJ *= limitar(1.15 - rpm / 9000, 0.35, 1);
  // El compresor se come parte de lo que da; el turbo estorba un poco al escape.
  const come = c.aspiracion === 'compresor' ? 1.25 * bar : c.aspiracion === 'turbo' ? 0.25 * bar : 0;
  return Math.max(0, (trabajoJ - (roceBar(c, rpm) + come) * 1e5 * v) / (4 * Math.PI));
}

/** Par con que el motor frena al soltar el gas, en N·m (positivo). */
export const parFrenoNm = (c: ConfigMotor, rpm: number) => ((roceBar(c, rpm) + 0.7) * 1e5 * (cilindradaCm3(c) / 1e6)) / (4 * Math.PI);

export function calcular(c: ConfigMotor): ResultadoMotor {
  const f = COMBUSTIBLES[c.combustible];
  const cm3 = cilindradaCm3(c);
  const cruceGrados = c.levaDuracionGrados - 2 * c.levaSeparacionGrados;
  const temblor = limitar((cruceGrados - 38) / 45, 0, 1);
  const rpmRalenti = Math.round(limitar(620 * (95 / c.carreraMm) ** 0.8 + 4 * Math.max(0, cruceGrados - 20) + (c.cilindros < 4 ? 150 : 0), 300, Math.max(500, c.rpmCorte * 0.35)) / 10) * 10;
  const curva: PuntoCurva[] = [];
  const pasos = 60;
  let detonaMax = -99;
  let empujeMaxBar = 0;
  for (let i = 0; i <= pasos; i++) {
    const rpm = rpmRalenti + ((c.rpmCorte - rpmRalenti) * i) / pasos;
    const bar = presionBar(c, rpm);
    const par = parNm(c, rpm, bar);
    curva.push({ rpm, parNm: par, potenciaKW: (par * rpm * Math.PI) / 30000, presionBar: bar });
    detonaMax = Math.max(detonaMax, detonacion(c, bar));
    empujeMaxBar = Math.max(empujeMaxBar, (par * 4 * Math.PI) / (cm3 / 1e6) / 1e5);
  }
  const pPar = curva.reduce((a, b) => (b.parNm > a.parNm ? b : a));
  const pPot = curva.reduce((a, b) => (b.potenciaKW > a.potenciaKW ? b : a));
  const piezas = INTERNOS[c.internos];
  const rpmAguanta = (piezas.pistonMs * 30000) / c.carreraMm;
  const pistonMs = velocidadPistonMs(c.carreraMm, c.rpmCorte);
  const enciende = pPar.parNm > 0;
  const its = intervalos(encendidos(c));
  const parejo = Math.max(...its) - Math.min(...its) < 1;
  const aireKgH = llenado(c, pPot.rpm) * (cm3 / 1e6) * AIRE_KGM3 * densidad(c, pPot.presionBar).factor * (pPot.rpm / 2) * 60;
  const avisos: Aviso[] = [];
  if (!enciende) avisos.push({ nivel: 'peligro', texto: f.octanaje === null ? 'No enciende: el diésel necesita 13:1 o más de compresión. Súbela.' : 'No tiene fuerza ni para girar solo.' });
  if (detonaMax > 0.3)
    avisos.push({ nivel: detonaMax > 2.5 ? 'peligro' : 'aviso', texto: `Cascabelea: ${fmt(detonaMax, 1)} puntos de compresión de más para ${f.nombre}. Baja la compresión o la presión, o ponle mejor combustible.` });
  if (pistonMs > piezas.pistonMs) avisos.push({ nivel: 'peligro', texto: `Se rompe por encima de ${fmt(rpmAguanta, 0)} rpm: los pistones irían a ${fmt(pistonMs, 1)} m/s y aguantan ${piezas.pistonMs}. Baja el corte o la carrera, o pon piezas más fuertes.` });
  if (empujeMaxBar > piezas.empujeBar) avisos.push({ nivel: 'peligro', texto: `Demasiado empuje: ${fmt(empujeMaxBar, 0)} bar y las piezas aguantan ${piezas.empujeBar}. Baja la presión o pon piezas más fuertes.` });
  if (c.nitrosoHp > 0 && enciende) {
    const con = detonacion(c, pPot.presionBar, c.nitrosoHp);
    const empuje = ((pPot.parNm + (c.nitrosoHp / HP_POR_KW) * 1000 / ((pPar.rpm * Math.PI) / 30)) * 4 * Math.PI) / (cm3 / 1e6) / 1e5;
    if (con > 2.5 || empuje > piezas.empujeBar) avisos.push({ nivel: 'aviso', texto: 'Con ese golpe de óxido nitroso las piezas no aguantan mucho: apriétalo poco a poco, o pon piezas y combustible más fuertes.' });
  }
  if (temblor > 0.35 && enciende) avisos.push({ nivel: 'aviso', texto: 'Levas bravas: tiembla en ralentí y flojea abajo.' });
  if (c.aspiracion === 'turbo' && enciende) {
    const t = curva.find((p) => p.presionBar > 0.9 * c.presionBar);
    if (!t) avisos.push({ nivel: 'aviso', texto: 'El turbo es muy grande para este motor: nunca llega a su presión. Ponlo más chico.' });
    else if (t.rpm > 0.65 * c.rpmCorte) avisos.push({ nivel: 'aviso', texto: `El turbo despierta tarde: a ${fmt(t.rpm, 0)} rpm. Más chico responde antes.` });
  }
  return {
    cilindradaCm3: cm3,
    curva,
    parMaxNm: pPar.parNm,
    rpmParMax: pPar.rpm,
    potenciaKW: pPot.potenciaKW,
    rpmPotencia: pPot.rpm,
    rpmRalenti,
    cruceGrados,
    temblor,
    masaKg: MATERIALES[c.material].peso * (38 + (cm3 / 1000) * 21 + c.cilindros * 4) + (c.nitrosoHp > 0 ? c.botellaKg * 2.4 : 0) + (c.aspiracion === 'turbo' ? 12 * c.turbos : c.aspiracion === 'compresor' ? 25 : 0),
    pistonMs,
    rpmAguanta,
    empujeMaxBar,
    detona: detonaMax,
    gastoLh: enciende ? aireKgH / (f.aire * c.mezcla) / f.densidadKgL : 0,
    enciende,
    parejo,
    avisos,
  };
}

/** Un número como se escribe en español: miles con espacio y decimales con coma. */
export function fmt(x: number, decimales = 0): string {
  const s = Math.abs(x).toFixed(decimales);
  const [e, d] = s.split('.') as [string, string | undefined];
  const miles = e.length > 4 ? e.replace(/\B(?=(\d{3})+$)/g, '\u00a0') : e;
  return (x < 0 && Number(s) !== 0 ? '−' : '') + miles + (d ? `,${d}` : '');
}
