// Taller de motores (F21) · de las medidas a las cifras: par y potencia en cada giro, turbo, detonación, gasto y lo que aguanta. Cuentas cortas y puras, afinadas para que el
// V8 de referencia dé sus cifras publicadas (criterio 3); el resto de los motores es una estimación.
import { adelantoDe, COMBUSTIBLES, COMPRESORES, INTERNOS, MATERIALES, TOMAS, admiteDescanso, deCarter, despiertos, dosCiguenales, esDosTiempos, esGiratoria, esOpuesto, esRotativo, esTriangulo, llevaCompresor, llevaTurbo, llevaValvulas, type ConfigMotor } from './modelo';
import { cicloGrados, intervalos, pulsos } from './encendido';
import { eficienciaTren } from './transmision';
import { electricoKg, empujaNm, llevaElectrico } from './electrico';
import { aguantaPuntaMs, bateNm, puntaMs, rpmSuelta } from './giratoria';
import { resisteN } from './tren-motriz';
import { MATERIALES_VALVULA, VARIABLES, persigue, respiraValvulas, roceValvulasBar, rpmFlota, sigue, sinLevas } from './valvulas';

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

/** El motor y su ayuda eléctrica, juntos, con la batería cargada. */
export interface Juntos {
  /** Par de los dos en cada punto de la curva. */
  parNm: number[];
  parMaxNm: number;
  rpmParMax: number;
  potenciaKW: number;
  rpmPotencia: number;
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
  /** Con la ayuda eléctrica. `null`: no lleva. */
  juntos: Juntos | null;
  rpmRalenti: number;
  /** Cruce de las levas, en grados: cuánto tiempo están abiertas las dos válvulas. */
  cruceGrados: number;
  /** Vueltas en que las válvulas dejan de seguir a la leva. `null`: este motor no lleva. */
  rpmFlota: number | null;
  /** De 0 a 1: cuánto tiembla en ralentí. */
  temblor: number;
  masaKg: number;
  /** Velocidad media del pistón al corte, en m/s (en un rotativo, la de los sellos llevada a esa escala), y el giro que aguantan las piezas. */
  pistonMs: number;
  rpmAguanta: number;
  empujeMaxBar: number;
  /** Puntos de compresión por encima de lo que aguanta el combustible (0 o menos: no detona). */
  detona: number;
  gastoLh: number;
  /** En carretera a 100 km/h, con el motor como está y con todos los cilindros que puedan descansar despiertos, en L/100 km. `null` si no alcanza esa velocidad. */
  carretera: { litros: number; sinDescanso: number; marcha: number; rpm: number } | null;
  enciende: boolean;
  parejo: boolean;
  avisos: Aviso[];
}

/** Radio del rotor entre excentricidad del eje. Con 7, un rotor de 210 × 80 mm da los 654 cm³ por cámara de los rotativos de calle. */
export const ROTOR_K = 7;
/** Lo que barren los pistones, los dos de cada cilindro si van opuestos. En un rotativo, una cámara por rotor, como lo anuncian los fabricantes: 3√3 · excentricidad · radio · ancho. */
export const cilindradaCm3 = (c: Pick<ConfigMotor, 'disposicion' | 'cilindros' | 'diametroMm' | 'carreraMm'>) =>
  (c.cilindros * (esRotativo(c) ? (3 * Math.sqrt(3)) / ROTOR_K : esOpuesto(c) ? 2 * Math.PI : Math.PI) * (c.diametroMm / 20) ** 2 * c.carreraMm) / 10;
/** Golpes de un cilindro (o un rotor) en dos vueltas. */
const golpes = (c: ConfigMotor) => 720 / cicloGrados(c);
/** Parte de los cilindros que quema. */
const activos = (c: ConfigMotor) => despiertos(c) / c.cilindros;
/** Lo que le cuesta moverse a un cilindro desconectado, contra uno que trabaja: ya no bombea aire. Supuesto. */
const ROZA_DORMIDO = 0.6;
/** Las puntas de un rotor aguantan más velocidad que un pistón, con piezas del mismo nivel. */
export const SELLO_POR_PISTON = 1.33;
/** Lo que limita el giro. En un rotativo nada sube y baja: lo que sufre son los sellos de las puntas del rotor, que recorren la carcasa una vez cada tres vueltas del eje. */
export const velocidadPistonMs = (c: Pick<ConfigMotor, 'disposicion' | 'diametroMm' | 'carreraMm'>, rpm: number) => (esRotativo(c) ? (Math.PI * c.diametroMm * rpm) / 3 / 60000 / SELLO_POR_PISTON : (2 * c.carreraMm * rpm) / 60000);

/** Con 2, 3, 4 y 5 válvulas por cilindro: más paso de aire arriba. */
const RESPIRA_VALVULAS = [0.84, 0.93, 1, 1.04];

/** Sin levas, la computadora escoge: abren poco y corto abajo, mucho y largo arriba. Estos son los dos extremos, en grados y contra el diámetro del pistón. */
const SUELTAS = { grados: [215, 310], alzada: [0.07, 0.13] } as const;
function aSuGusto(c: ConfigMotor, rpm: number): ConfigMotor {
  const con = (t: number): ConfigMotor => ({ ...c, levaSeparacionGrados: 112, levaDuracionGrados: SUELTAS.grados[0] + t * (SUELTAS.grados[1] - SUELTAS.grados[0]), levaAlzadaMm: c.diametroMm * (SUELTAS.alzada[0] + t * (SUELTAS.alzada[1] - SUELTAS.alzada[0])) });
  let [a, b] = [0, 1];
  for (let i = 0; i < 9; i++) {
    const t = (a + b) / 2;
    if (rpmRespira(con(t)) < rpm) a = t;
    else b = t;
  }
  return con(b === 1 ? 1 : a);
}
/** La leva que manda a estas vueltas: con dos perfiles, pasado el cambio, la grande; sin levas, la que mejor llene. */
export const levaEn = (c: ConfigMotor, rpm: number): ConfigMotor => (sinLevas(c) ? aSuGusto(c, rpm) : c.levaDoble && rpm >= c.levaCambioRpm ? { ...c, levaDuracionGrados: c.levaAltaGrados, levaAlzadaMm: c.levaAltaMm } : c);
/** Cuánto dura abierto el puerto de escape de un dos tiempos, en grados: la misma perilla que en las levas, en su escala real. */
export const puertoGrados = (duracion: number) => 150 + (duracion - 200) * 0.4;

/** Giro en que el motor respira mejor: más leva y más alzada lo suben; más carrera lo baja. */
export function rpmRespira(c: ConfigMotor): number {
  // Dos tiempos de cárter: manda el tubo. La onda tiene que ir y volver mientras el puerto está abierto (regla de taller del largo afinado, con 518 m/s en el gas).
  if (deCarter(c)) return limitar((puertoGrados(c.levaDuracionGrados) * 518) / 12 / c.escapeLargoM, 700, 23000);
  // Rotativo: mandan el tamaño y la duración de los puertos.
  if (esRotativo(c)) return limitar(((6900 * (1 + (c.levaDuracionGrados - 270) / 130)) * 210) / c.diametroMm, 700, 23000);
  // Pistones opuestos: ventanas en todo el contorno, y el aire pasa derecho de una punta a la otra. Mandan su tamaño y la velocidad del pistón.
  if (esOpuesto(c)) return limitar((15.5 * (1 + (c.levaDuracionGrados - 260) / 130) * 30000) / c.carreraMm, 700, 23000);
  const piston = 18.6 * (1 + (c.levaDuracionGrados - 260) / 130) * (c.levaAlzadaMm / (c.diametroMm * 0.1076)) ** 0.3;
  return limitar((piston * RESPIRA_VALVULAS[c.valvulas - 2]! * respiraValvulas(c) * 30000) / c.carreraMm, 700, 23000);
}

/** Pistones opuestos: con el del escape adelantado, su ventana se cierra primero y el soplador termina de llenar. Pasados unos 12°, los dos dejan de apretar juntos y se pierde. Supuesto. */
const cierra = (adelanto: number) => 1 - 0.0011 * (adelanto - 12) ** 2;

/** Llenado de los cilindros (1 = un cilindro entero de aire de fuera). */
export function llenado(de: ConfigMotor, rpm: number): number {
  const c = levaEn(de, rpm);
  const x = rpm / persigue(c, rpmRespira(c), rpm);
  const bajo = limitar(0.2 + (c.levaDuracionGrados - 230) / 180, 0.12, 0.85);
  let forma = x < 1 ? 1 - bajo * (1 - x) ** 2 : 1 - 0.9 * (x - 1) ** 2;
  if (deCarter(c)) {
    // Fuera de su banda, la mitad de la mezcla se escapa por el tubo; dentro, la onda la devuelve al cilindro. Puertos más bravos: banda más alta y más angosta.
    const ancho = (x < 1 ? 0.3 : 0.17) - 0.0009 * (c.levaDuracionGrados - 260);
    forma = 0.4 + 0.6 * Math.exp(-(((x - 1) / ancho) ** 2));
  } else if (esOpuesto(c)) forma = 0.92 * (x < 1 ? 1 - 0.3 * (1 - x) ** 2 : 1 - 1.1 * (x - 1) ** 2) * cierra(adelantoDe(c));
  else if (esRotativo(c)) forma = (x < 1 ? 1 - 0.75 * bajo * (1 - x) ** 2 : 1 - 1.3 * (x - 1) ** 2) * (1 + Math.max(0, c.levaDuracionGrados - 290) / 130);
  // El tubo ideal crece con el aire que pasa por cada salida; corto de diámetro ahoga arriba, sobrado pierde algo abajo.
  const salidas = c.cruce === 'junto' ? 1 : 2;
  const flujo = ((cilindradaCm3(c) / 1000) * activos(c) * rpm * (1 + presionPedida(c) * 0.6)) / 2000 / salidas;
  const ideal = 21.5 * Math.sqrt(Math.max(flujo, 0.05));
  const falta = Math.max(0, ideal / c.escapeDiametroMm - 1);
  const sobra = Math.max(0, c.escapeDiametroMm / ideal - 1.6);
  const escape = (1 / (1 + 0.5 * falta ** 1.5)) * (1 - 0.03 * Math.min(sobra, 3)) * (1 - 0.07 * (c.silenciador / 100));
  // La onda que vuelve del tubo ayuda en un giro y estorba en otros.
  const onda = 1 + (esDosTiempos(c) ? 0 : c.tubosParejos ? 0.03 : 0.012) * Math.cos(2 * Math.PI * ((rpm * c.escapeLargoM) / 13500 - 1));
  return Math.max(0.15, 1.05 * TOMAS[c.toma].llena * Math.max(0.12, forma) * escape * onda * (esGiratoria(c) ? PASEO : 1));
}

/** Lo que le llega a una estrella giratoria tras pasar por el cigüeñal hueco, el cárter caliente y un tubo largo. Afinado con la de 112 × 170 mm, que daba entre 113 y 135 hp a 1350 rpm. */
const PASEO = 0.7;

const presionPedida = (c: ConfigMotor) => (c.aspiracion === 'natural' ? 0 : c.presionBar);

/** Con los dos, el compresor pone esta parte de la presión y el turbo termina de subirla. */
const PARTE_COMPRESOR = 0.62;
/** Lo que sopla el compresor a fondo, en bar. Va atado al motor: su presión depende solo de las vueltas. */
export function compresorBar(c: ConfigMotor, rpm: number): number {
  if (!llevaCompresor(c)) return 0;
  const x = rpm / c.rpmCorte;
  // Los de lóbulos y de tornillo echan la misma bocanada en cada vuelta; en el centrífugo la presión va con el cuadrado del giro.
  const llega = { lobulos: 0.78 + 0.9 * x, tornillo: 0.55 + 0.75 * x, centrifugo: x * x }[c.compresorTipo];
  return c.presionBar * (c.aspiracion === 'doble' ? PARTE_COMPRESOR : 1) * limitar(llega, 0, 1);
}

/** Lo que sopla el turbo a fondo y ya cargado, en bar: nada hasta que el escape le da para girar. */
export function turboBar(c: ConfigMotor, rpm: number): number {
  if (!llevaTurbo(c)) return 0;
  // El aire que ya mete el compresor también sale por el escape y mueve la turbina antes.
  const flujo = ((cilindradaCm3(c) / 1000) * activos(c) * rpm * (1 + 0.5 * compresorBar(c, rpm))) / 1000;
  // Con las dos válvulas abiertas a la vez, el aire a presión barre el cilindro y empuja a la turbina.
  const pide = c.turbos * (1.6 + 7 * (c.turboTamano / 100)) * (0.7 + 0.3 * c.presionBar) * (sinLevas(c) ? VARIABLES.ambas : VARIABLES[c.levaVariable]).turbo;
  const carga = 1 / (1 + Math.exp(-7 * (flujo / pide - 0.8)));
  // Un turbo chico se queda sin aire arriba.
  const topeFlujo = c.turbos * (13 + 45 * (c.turboTamano / 100));
  return c.presionBar * carga * Math.min(1, (topeFlujo / Math.max(flujo, 0.01)) ** 0.8);
}

/** Presión de más en la admisión a fondo, en bar, ya con el turbo cargado. Con los dos manda el que más sopla: una compuerta deja pasar de largo al otro. */
export const presionBar = (c: ConfigMotor, rpm: number): number => Math.max(compresorBar(c, rpm), turboBar(c, rpm));

/** Cuánto agarra el embrague del compresor, de 0 a 1: cuando el turbo ya sopla más que él, se suelta y deja de quitar fuerza. */
export const compresorPuesto = (compresor: number, turbo: number): number => (compresor < 0.01 ? 0 : limitar((1.35 * compresor - turbo) / (0.35 * compresor), 0, 1));

/** Lo que el aire a presión le quita al empuje, en bar: la correa del compresor o el tapón del turbo en el escape. */
function comeBar(c: ConfigMotor, rpm: number, bar: number): number {
  const turbo = llevaTurbo(c) ? 0.25 * bar : 0;
  if (!llevaCompresor(c)) return turbo;
  const sopla = Math.min(bar, compresorBar(c, rpm));
  return turbo + COMPRESORES[c.compresorTipo].come * sopla * compresorPuesto(sopla, turboBar(c, rpm));
}

/** Aire más denso por la presión, contando que comprimirlo lo calienta. */
function densidad(c: ConfigMotor, bar: number): { factor: number; calor: number } {
  const pr = 1 + bar;
  const sube = (pr ** 0.286 - 1) / (c.aspiracion === 'compresor' ? COMPRESORES[c.compresorTipo].rinde : 0.7);
  const calor = 1 + sube * (c.intercooler ? 0.35 : 1);
  return { factor: pr / calor, calor };
}

/** Puntos de compresión de más para el combustible: positivo, detona. */
export function detonacion(c: ConfigMotor, bar: number, nitrosoHp = 0): number {
  const f = COMBUSTIBLES[c.combustible];
  if (f.octanaje === null) return 0;
  const { calor } = densidad(c, bar);
  const efectiva = c.compresion * (1 + bar) ** 0.33 * calor ** 0.5;
  const aguanta = 10.6 + 0.24 * (f.octanaje - 87) + 40 * f.frio + MATERIALES_VALVULA[c.valvulaMaterial].enfria + 8 * Math.max(0, 0.95 - c.mezcla) - 10 * Math.max(0, c.mezcla - 1);
  // Más oxígeno, más calor: un punto por cada 45 hp de nitroso y litro.
  return efectiva - aguanta + nitrosoHp / ((cilindradaCm3(c) * activos(c)) / 1000) / 45;
}

const factorMezcla = (c: ConfigMotor) => (c.combustible === 'diesel' ? 0.74 / c.mezcla ** 0.5 : c.mezcla <= 1 ? 1 - 2.2 * (c.mezcla - 0.88) ** 2 : 0.97 - 1.4 * (c.mezcla - 1));

/** Lo que cuesta mover el soplador que barre un motor de pistones opuestos, en bar. Supuesto. */
const SOPLADOR_BAR = 0.3;
/** Parte de la fuerza que llega a la salida: los engranes que unen dos cigüeñales se quedan con un poco, y los nueve de un triángulo, con más. Supuesto. */
const pasa = (c: ConfigMotor) => (esTriangulo(c) ? 0.95 : dosCiguenales(c) ? 0.975 : 1);

/** Un par, llevado a presión media en los cilindros. */
const enBar = (c: ConfigMotor, par: number) => (par * 4 * Math.PI) / golpes(c) / (cilindradaCm3(c) / 1e6) / 1e5;

/** Roce y bombeo a todo gas, en bar de presión media: crece con la velocidad del pistón. */
export const roceBar = (c: ConfigMotor, rpm: number) => {
  const v = velocidadPistonMs(c, rpm);
  // Sin válvulas que mover ni aire que bombear en vueltas vacías, el dos tiempos roza la mitad.
  return (0.5 + 0.055 * v + 0.0022 * v * v) * (esDosTiempos(c) ? 0.5 : 1) + (esOpuesto(c) ? SOPLADOR_BAR : 0) + roceValvulasBar(c, cilindradaCm3(c) / c.cilindros) + (esGiratoria(c) ? enBar(c, bateNm(c, rpm, AIRE_KGM3)) : 0);
};

/** Parte de la energía que saca del rendimiento ideal. La cámara larga y angosta del rotativo pierde más calor; el dos tiempos expulsa antes de terminar de empujar. Sin culata, a los pistones opuestos se les va menos calor. */
const aprovecha = (c: ConfigMotor) => APROVECHA * (esRotativo(c) ? 0.87 : esOpuesto(c) ? 1.08 : deCarter(c) ? 0.82 : 1);
const rozan = (c: ConfigMotor) => activos(c) + (1 - activos(c)) * ROZA_DORMIDO;

/** Par a todo gas en `rpm`, en N·m, con `bar` de presión de más (por defecto, la que da el turbo ya cargado). */
export function parNm(c: ConfigMotor, rpm: number, bar = presionBar(c, rpm)): number {
  const f = COMBUSTIBLES[c.combustible];
  if (f.octanaje === null && c.compresion < 13) return 0;
  const litros = cilindradaCm3(c) / 1000;
  const v = litros / 1000;
  const aireKg = llenado(c, rpm) * v * AIRE_KGM3 * densidad(c, bar).factor * (1 + f.frio);
  const saca = aprovecha(c);
  let trabajoJ = aireKg * (f.energiaMJkg / f.aire) * 1e6 * factorMezcla(c) * saca * (1 - c.compresion ** -0.3) * activos(c);
  const de = detonacion(c, bar);
  if (de > 0) trabajoJ *= 1 / (1 + 0.07 * de + 0.02 * de * de);
  if (f.octanaje === null) trabajoJ *= limitar(1.15 - rpm / 9000, 0.35, 1);
  return Math.max(0, ((trabajoJ - (roceBar(c, rpm) * rozan(c) + comeBar(c, rpm, bar)) * 1e5 * v) * golpes(c) * pasa(c)) / (4 * Math.PI));
}

/** Lo que cuesta tragar aire con la mariposa cerrada, en bar. */
const BOMBEO_BAR = 0.7;
/** Par con que el motor frena al soltar el gas, en N·m (positivo). */
export const parFrenoNm = (c: ConfigMotor, rpm: number) => ((roceBar(c, rpm) * rozan(c) + (esDosTiempos(c) ? 0.15 : BOMBEO_BAR) * activos(c)) * 1e5 * (cilindradaCm3(c) / 1e6) * golpes(c)) / (4 * Math.PI);
/** Empuje medio sobre el pistón (o la cara del rotor) con este par, en bar. Solo empujan los que queman. */
export const empujeBar = (c: ConfigMotor, par: number, cm3 = cilindradaCm3(c)) => (par * 4 * Math.PI) / golpes(c) / ((cm3 * activos(c)) / 1e6) / 1e5;

const CARRETERA_KMH = 100;
/**
 * Lo que gasta para sostener 100 km/h en llano. Con poco gas, casi todo se va en rozar y en tragar aire por una mariposa casi cerrada; los que trabajan de más la abren y bombean menos:
 * por eso ahorra dejar descansar a la mitad.
 */
function carretera(c: ConfigMotor, rpmRalenti: number): ResultadoMotor['carretera'] {
  const v = CARRETERA_KMH / 3.6;
  const giro = (relacion: number) => ((v / c.radioRuedaM) * relacion * c.relacionFinal * 30) / Math.PI;
  const fuerzaN = resisteN(c.masaCarroKg, v);
  // La marcha más larga que la sostiene sin ahogar el motor.
  let marcha = c.marchas.length;
  const alcanza = (m: number) => giro(c.marchas[m - 1]!) > rpmRalenti * 1.2 && parNm(c, giro(c.marchas[m - 1]!)) * 0.9 > (fuerzaN * c.radioRuedaM) / (c.marchas[m - 1]! * c.relacionFinal * eficienciaTren(c));
  while (marcha > 0 && !alcanza(marcha)) marcha--;
  if (!marcha) return null;
  const rpm = giro(c.marchas[marcha - 1]!);
  if (rpm > c.rpmCorte) return null;
  const f = COMBUSTIBLES[c.combustible];
  const cm3 = cilindradaCm3(c);
  const pide = (((fuerzaN * v) / eficienciaTren(c) / ((rpm * Math.PI) / 30)) * 4 * Math.PI) / golpes(c) / (cm3 / 1e6) / 1e5;
  // En crucero la mezcla va justa.
  const lambda = Math.max(1, c.mezcla);
  const rinde = aprovecha(c) * (1 - c.compresion ** -0.3) * factorMezcla({ ...c, mezcla: lambda }) * lambda;
  const fondo = empujeBar(c, parNm(c, rpm)) + roceBar(c, rpm);
  const roce = (trabajan: number) => roceBar(c, rpm) * (trabajan + (1 - trabajan) * ROZA_DORMIDO);
  /** Cuánto de todo lo que pueden dar hace falta, de 0 a 1. */
  const esfuerzo = (trabajan: number) => (pide + roce(trabajan)) / trabajan / fondo;
  const litros = (trabajan: number) => {
    const roza = roce(trabajan);
    const abierta = limitar(esfuerzo(trabajan), 0, 1);
    // Un diésel no lleva mariposa.
    const bombea = f.octanaje === null ? 0 : (esDosTiempos(c) ? 0.15 : BOMBEO_BAR) * (1 - abierta) * trabajan;
    const porCiclo = ((pide + roza + bombea) * 1e5 * (cm3 / 1e6)) / (f.energiaMJkg * 1e6 * rinde);
    const kgS = (porCiclo * golpes(c) * rpm) / 120;
    return ((kgS * (deCarter(c) ? 1.35 : 1)) / f.densidadKgL / v) * 1e5;
  };
  const a = activos(c);
  const sinDescanso = litros(a);
  const mitad = Math.ceil(despiertos(c) / 2) / c.cilindros;
  // Si la mitad no puede sola con el carro, no descansa nadie.
  const descansan = c.descansa && admiteDescanso(c) && despiertos(c) > 1 && esfuerzo(mitad) < 0.9;
  return { litros: descansan ? litros(mitad) : sinDescanso, sinDescanso, marcha, rpm };
}

function juntar(c: ConfigMotor, curva: readonly PuntoCurva[], parMaxNm: number): Juntos | null {
  if (!llevaElectrico(c)) return null;
  const parNm = curva.map((p) => p.parNm + empujaNm(c, p.rpm, 1, p.parNm, parMaxNm));
  const potencia = curva.map((p, i) => (parNm[i]! * p.rpm * Math.PI) / 30000);
  const [iPar, iPot] = [parNm, potencia].map((v) => v.indexOf(Math.max(...v))) as [number, number];
  return { parNm, parMaxNm: parNm[iPar]!, rpmParMax: curva[iPar]!.rpm, potenciaKW: potencia[iPot]!, rpmPotencia: curva[iPot]!.rpm };
}

/** El par que queda si las válvulas ya flotan a estas vueltas: casi no entra aire, y el motor frena. */
export function conFlote(c: ConfigMotor, rpm: number, par: number): number {
  const f = sigue(c, rpm);
  if (f === 1) return par;
  const freno = parFrenoNm(c, rpm);
  return (par + freno) * f - freno;
}

export function calcular(c: ConfigMotor): ResultadoMotor {
  const f = COMBUSTIBLES[c.combustible];
  const cm3 = cilindradaCm3(c);
  const quieta = sinLevas(c) ? levaEn(c, 700) : c;
  // Las variables se separan en ralentí para que no se crucen tanto.
  const cruceGrados = quieta.levaDuracionGrados - 2 * quieta.levaSeparacionGrados - VARIABLES[c.levaVariable].quita;
  // Con poco gas, al dos tiempos le queda tanto gas quemado adentro que solo enciende una vez de cada dos o tres: rin, din, din.
  const temblor = esOpuesto(c) ? limitar((c.levaDuracionGrados - 275) / 90, 0, 0.6) : esDosTiempos(c) ? limitar(0.62 + (c.levaDuracionGrados - 260) / 200, 0.45, 1) : limitar((cruceGrados - 38) / 45, 0, 1);
  const rpmRalenti = Math.round(limitar((esRotativo(c) ? 780 : 620 * (95 / c.carreraMm) ** 0.8) + 4 * Math.max(0, cruceGrados - 20) + (despiertos(c) < 4 ? 150 : 0), 300, Math.max(500, c.rpmCorte * 0.35)) / 10) * 10;
  const curva: PuntoCurva[] = [];
  const pasos = 60;
  let detonaMax = -99;
  let empujeMaxBar = 0;
  for (let i = 0; i <= pasos; i++) {
    const rpm = rpmRalenti + ((c.rpmCorte - rpmRalenti) * i) / pasos;
    const bar = presionBar(c, rpm);
    const par = Math.max(0, conFlote(c, rpm, parNm(c, rpm, bar)));
    curva.push({ rpm, parNm: par, potenciaKW: (par * rpm * Math.PI) / 30000, presionBar: bar });
    detonaMax = Math.max(detonaMax, detonacion(c, bar));
    empujeMaxBar = Math.max(empujeMaxBar, empujeBar(c, par, cm3));
  }
  const pPar = curva.reduce((a, b) => (b.parNm > a.parNm ? b : a));
  const pPot = curva.reduce((a, b) => (b.potenciaKW > a.potenciaKW ? b : a));
  const piezas = INTERNOS[c.internos];
  const pistonMs = velocidadPistonMs(c, c.rpmCorte);
  const gira = esGiratoria(c);
  const rpmAguanta = Math.min((piezas.pistonMs * c.rpmCorte) / pistonMs, gira ? rpmSuelta(c) : Infinity);
  const enciende = pPar.parNm > 0;
  // Los que explotan a la par, dos a dos, cuentan como un solo golpe.
  const its = intervalos(pulsos(c).filter((p) => p.duerme !== 'siempre')).filter((x) => x > 0.01);
  const parejo = Math.max(...its) - Math.min(...its) < 1;
  const aireKgH = llenado(c, pPot.rpm) * ((cm3 * activos(c)) / 1e6) * AIRE_KGM3 * densidad(c, pPot.presionBar).factor * (pPot.rpm / 2) * golpes(c) * 60;
  const avisos: Aviso[] = [];
  if (!enciende) avisos.push({ nivel: 'peligro', texto: f.octanaje === null ? 'No enciende: el diésel necesita 13:1 o más de compresión. Súbela.' : 'No tiene fuerza ni para girar solo.' });
  if (detonaMax > 0.3)
    avisos.push({ nivel: detonaMax > 2.5 ? 'peligro' : 'aviso', texto: `Cascabelea: ${fmt(detonaMax, 1)} puntos de compresión de más para ${f.nombre}. Baja la compresión o la presión, o ponle mejor combustible.` });
  if (pistonMs > piezas.pistonMs) avisos.push({ nivel: 'peligro', texto: esRotativo(c) ? `Se rompe por encima de ${fmt(rpmAguanta, 0)} rpm: los sellos del rotor no aguantan más. Baja el corte o el tamaño del rotor, o pon piezas más fuertes.` : `Se rompe por encima de ${fmt(rpmAguanta, 0)} rpm: los pistones irían a ${fmt(pistonMs, 1)} m/s y aguantan ${piezas.pistonMs}. Baja el corte o la carrera, o pon piezas más fuertes.` });
  if (gira && puntaMs(c, c.rpmCorte) > aguantaPuntaMs(c)) avisos.push({ nivel: 'peligro', texto: `Los cilindros salen volando desde ${fmt(rpmSuelta(c))} rpm: sus puntas irían a ${fmt(puntaMs(c, c.rpmCorte))} m/s y aguantan ${fmt(aguantaPuntaMs(c))}. Baja el corte o la carrera, o pon piezas más fuertes.` });
  if (empujeMaxBar > piezas.empujeBar) avisos.push({ nivel: 'peligro', texto: `Demasiado empuje: ${fmt(empujeMaxBar, 0)} bar y las piezas aguantan ${piezas.empujeBar}. Baja la presión o pon piezas más fuertes.` });
  if (c.nitrosoHp > 0 && enciende) {
    const con = detonacion(c, pPot.presionBar, c.nitrosoHp);
    const empuje = empujeBar(c, pPot.parNm + ((c.nitrosoHp / HP_POR_KW) * 1000) / ((pPar.rpm * Math.PI) / 30), cm3);
    if (con > 2.5 || empuje > piezas.empujeBar) avisos.push({ nivel: 'aviso', texto: 'Con ese golpe de óxido nitroso las piezas no aguantan mucho: apriétalo poco a poco, o pon piezas y combustible más fuertes.' });
  }
  if (c.duermen.length) avisos.push({ nivel: 'aviso', texto: `${c.duermen.length === 1 ? (esRotativo(c) ? 'Un rotor no quema' : 'Un cilindro no quema') : `${c.duermen.length} ${esRotativo(c) ? 'rotores' : 'cilindros'} no queman`}: solo pesan y rozan. Empujan ${despiertos(c)} de ${c.cilindros}.` });
  const flota = llevaValvulas(c) ? rpmFlota(c) : null;
  if (flota && flota < c.rpmCorte) avisos.push({ nivel: 'peligro', texto: `Las válvulas flotan desde ${fmt(Math.round(flota / 50) * 50)} rpm, antes del corte: ${sinLevas(c) ? 'los actuadores no alcanzan. Válvulas de titanio o más chicas, o baja el corte.' : 'el resorte no alcanza a cerrarlas. Resortes más fuertes, válvulas de titanio, menos alzada, o baja el corte.'}` });
  if (c.levaDoble && c.levaCambioRpm >= c.rpmCorte) avisos.push({ nivel: 'aviso', texto: 'La leva grande nunca entra: su cambio está por encima del corte. Bájalo.' });
  if (deCarter(c) && enciende) {
    const banda = rpmRespira(c);
    if (banda > c.rpmCorte * 1.03 || banda < c.rpmCorte * 0.6) avisos.push({ nivel: 'aviso', texto: `El tubo está afinado para ${fmt(Math.round(banda / 100) * 100)} rpm y el corte está en ${fmt(c.rpmCorte)}. ${banda > c.rpmCorte ? 'Alárgalo' : 'Acórtalo'} para que la patada caiga dentro.` });
  } else if (temblor > 0.35 && enciende) avisos.push({ nivel: 'aviso', texto: `${!llevaValvulas(c) ? 'Puertos bravos' : 'Levas bravas'}: tiembla en ralentí y flojea abajo.` });
  if (llevaTurbo(c) && enciende) {
    const t = curva.find((p) => p.presionBar > 0.9 * c.presionBar);
    if (!t) avisos.push({ nivel: 'aviso', texto: 'El turbo es muy grande para este motor: nunca llega a su presión. Ponlo más chico.' });
    else if (c.aspiracion === 'turbo' && t.rpm > 0.65 * c.rpmCorte) avisos.push({ nivel: 'aviso', texto: `El turbo despierta tarde: a ${fmt(t.rpm, 0)} rpm. Más chico responde antes.` });
  }
  return {
    cilindradaCm3: cm3,
    curva,
    parMaxNm: pPar.parNm,
    rpmParMax: pPar.rpm,
    potenciaKW: pPot.potenciaKW,
    rpmPotencia: pPot.rpm,
    juntos: enciende ? juntar(c, curva, pPar.parNm) : null,
    rpmRalenti,
    cruceGrados,
    rpmFlota: flota,
    temblor,
    masaKg: MATERIALES[c.material].peso * (c.mando === 'varillas' ? 0.93 : 1) * (esRotativo(c) ? 40 + (cm3 / 1000) * 52 : gira ? 12 + (cm3 / 1000) * 5.2 + c.cilindros * 2.9 : esTriangulo(c) ? 60 + (cm3 / 1000) * 41 + c.cilindros * 15 : esOpuesto(c) ? 45 + (cm3 / 1000) * 28 + c.cilindros * 10 : esDosTiempos(c) ? 14 + (cm3 / 1000) * 24 + c.cilindros * 3 : 38 + (cm3 / 1000) * 21 + c.cilindros * 4 + (c.disposicion === 'h' ? 24 + (cm3 / 1000) * 4 : 0)) + (c.nitrosoHp > 0 ? c.botellaKg * 2.4 : 0) + (llevaTurbo(c) ? 12 * c.turbos : 0) + (llevaCompresor(c) ? 25 : 0) + electricoKg(c),
    pistonMs,
    rpmAguanta,
    empujeMaxBar,
    detona: detonaMax,
    // El dos tiempos de cárter deja ir mezcla sin quemar por el escape.
    gastoLh: enciende ? (aireKgH * (deCarter(c) ? 1.35 : 1)) / (f.aire * c.mezcla) / f.densidadKgL : 0,
    carretera: enciende ? carretera(c, rpmRalenti) : null,
    enciende,
    parejo,
    avisos,
  };
}

/** Los caballos del motor con todo lo que lleva: el eléctrico también empuja. Es la cifra de las listas. */
export const hpDe = (r: Pick<ResultadoMotor, 'potenciaKW' | 'juntos'>): number => (r.juntos ?? r).potenciaKW * HP_POR_KW;

/** Un número como se escribe en español: miles con espacio y decimales con coma. */
export function fmt(x: number, decimales = 0): string {
  const s = Math.abs(x).toFixed(decimales);
  const [e, d] = s.split('.') as [string, string | undefined];
  const miles = e.length > 4 ? e.replace(/\B(?=(\d{3})+$)/g, '\u00a0') : e;
  return (x < 0 && Number(s) !== 0 ? '−' : '') + miles + (d ? `,${d}` : '');
}
