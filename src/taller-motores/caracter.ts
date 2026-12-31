// Taller de motores (F21) · el carácter del sonido: mezclas afinadas en un banco de sonido propio, y cómo las mueven las piezas de cada motor. Puro.
import { MATERIALES, TOMAS, deCarter, esGiratoria, esOpuesto, esRotativo, llevaCompresor, llevaTurbo, llevaValvulas, type ConfigMotor } from './modelo';
import { cilindradaCm3 } from './calculo';
import { golpesPorCiclo } from './encendido';
import type { Caracter } from './sintesis';

type Voz = 'vozGolpe' | 'vozTubo' | 'vozFilo';
export type IdMezcla = 'cavernoso' | 'clasico' | 'biturbo' | 'agudo' | 'rotor' | 'avispa';

/** Las cuatro primeras, afinadas a oído sobre motores de 8 cilindros. No son cálculos: no se redondean ni se «corrigen». Las de rotor y dos tiempos salen de medir el espectro. */
export const MEZCLAS: Record<IdMezcla, { nombre: string; nota: string; caracter: Omit<Caracter, Voz> }> = {
  cavernoso: {
    nombre: 'Cavernoso',
    nota: 'Murmullo hondo abajo, metal y petardos arriba.',
    caracter: {
      primarios: 0.42, cola: 3.05, resonancia: 0.82, apertura: 0.58, camara: 0.7, dual: 0.88, tuboH: 0.55, colector: 1, radiacion: 0.38, asimetria: 1.16, valvula: 0.6, turbinas: 0,
      rasgado: 0.58, restallido: 0.52, grave: 0.72, cajaHz: 84, cajaQ: 0.7, flujo: 0.26, barrido: 0.32, desequilibrio: 0.38, mutacion: 0.9, aspiracion: 0.09, etapas: 0, mecanico: 0.2, metal: 0.46, metalHz: 470,
      petardos: 1.9, petardoHz: 118, petardoSeco: 0.22, petardoDentro: 0.45, oscA: 2, oscANivel: 0.28, oscB: 6, oscBNivel: 0.2, ordenA: 0.5, ordenADb: 4, ordenB: 4, ordenBDb: 3.5,
      microfono: 0.46, ancho: 2, espacio: 0.6, difusion: 0.383, aireHz: 7500, opacidad: 0.34, corteGraves: 30, dbGrave: 4.5, dbGolpe: 1, dbMedio: -2.5, dbTrompeta: 6, dbRasgado: 3.5, rasgadoHz: 1900, dbFilo: 3.5, dbAgudo: 1.5, compensa: 0.836,
    },
  },
  clasico: {
    nombre: 'Clásico',
    nota: 'Borboteo oscuro, válvulas y engranes que se oyen.',
    caracter: {
      primarios: 1.45, cola: 3.821, resonancia: 0.845, apertura: 0.208, camara: 0.834, dual: 0.816, tuboH: 0, colector: 0.65, radiacion: 0.3, asimetria: 1.107, valvula: 0.25, turbinas: 0,
      rasgado: 0.066, restallido: 0.35, grave: 0.945, cajaHz: 78, cajaQ: 0.623, flujo: 0.32, barrido: 0.38, desequilibrio: 0.107, mutacion: 0.55, aspiracion: 0.217, etapas: 0, mecanico: 0.55, metal: 0.42, metalHz: 430,
      petardos: 1, petardoHz: 175, petardoSeco: 0.45, petardoDentro: 0.55, oscA: 4, oscANivel: 0.121, oscB: 12, oscBNivel: 0.067, ordenA: 0.5, ordenADb: 5, ordenB: 1.5, ordenBDb: 4,
      microfono: 0.378, ancho: 1.8, espacio: 0.6, difusion: 0.383, aireHz: 7500, opacidad: 0.18, corteGraves: 22.7, dbGrave: -5.98, dbGolpe: -5.966, dbMedio: -4.69, dbTrompeta: 0, dbRasgado: -1.161, rasgadoHz: 1500, dbFilo: 0, dbAgudo: 0.684, compensa: 2.428,
    },
  },
  biturbo: {
    nombre: 'Biturbo',
    nota: 'Denso y gutural: las turbinas se tragan el filo.',
    caracter: {
      primarios: 0.62, cola: 3.15, resonancia: 0.84, apertura: 0.48, camara: 0.42, dual: 0.8, tuboH: 0.3, colector: 1, radiacion: 0.45, asimetria: 1.24, valvula: 0.8, turbinas: 0.72,
      rasgado: 0.5, restallido: 0.55, grave: 0.66, cajaHz: 92, cajaQ: 0.9, flujo: 0.42, barrido: 0.35, desequilibrio: 0.42, mutacion: 0.72, aspiracion: 0.14, etapas: 0, mecanico: 0.26, metal: 0.34, metalHz: 505,
      petardos: 2.2, petardoHz: 260, petardoSeco: 0.9, petardoDentro: 0.9, oscA: 2, oscANivel: 0.26, oscB: 3.5, oscBNivel: 0.2, ordenA: 3, ordenADb: 7, ordenB: 3.5, ordenBDb: 6,
      microfono: 0.52, ancho: 1.6, espacio: 0.4, difusion: 0.55, aireHz: 7000, opacidad: 0.52, corteGraves: 36, dbGrave: 4, dbGolpe: 1.5, dbMedio: -3, dbTrompeta: 3, dbRasgado: 3, rasgadoHz: 2100, dbFilo: 4, dbAgudo: 2.5, compensa: 0.62,
    },
  },
  agudo: {
    nombre: 'De altas vueltas',
    nota: 'Educado abajo; arriba abre la admisión y grita.',
    caracter: {
      primarios: 0.46, cola: 0.85, resonancia: 0.76, apertura: 0.55, camara: 0.16, dual: 0.6, tuboH: 0.22, colector: 0.8, radiacion: 0.55, asimetria: 1.03, valvula: 0.85, turbinas: 0,
      rasgado: 0.76, restallido: 0.3, grave: 0.44, cajaHz: 118, cajaQ: 0.45, flujo: 0.3, barrido: 0.22, desequilibrio: 0.8, mutacion: 0.97, aspiracion: 0.22, etapas: 1, mecanico: 0.28, metal: 0.3, metalHz: 680,
      petardos: 0.45, petardoHz: 400, petardoSeco: 0.62, petardoDentro: 0.25, oscA: 4, oscANivel: 0.22, oscB: 8, oscBNivel: 0.18, ordenA: 4, ordenADb: 4, ordenB: 8, ordenBDb: 3,
      microfono: 0.34, ancho: 1.4, espacio: 0.12, difusion: 0.25, aireHz: 8500, opacidad: 0.46, corteGraves: 48, dbGrave: 1.5, dbGolpe: 4, dbMedio: -4, dbTrompeta: 4, dbRasgado: 5, rasgadoHz: 2400, dbFilo: 3.5, dbAgudo: 3, compensa: 1.08,
    },
  },
  rotor: {
    nombre: 'Rotativo',
    nota: 'Zumbido hueco y parejo; en ralentí, brap, brap. Escupe petardos.',
    caracter: {
      primarios: 0.5, cola: 1.7, resonancia: 0.8, apertura: 0.66, camara: 0.45, dual: 0.4, tuboH: 0.3, colector: 0.9, radiacion: 0.5, asimetria: 1.04, valvula: 0.75, turbinas: 0,
      rasgado: 0.8, restallido: 0.62, grave: 0.52, cajaHz: 108, cajaQ: 0.72, flujo: 0.3, barrido: 0.3, desequilibrio: 0.14, mutacion: 0.9, aspiracion: 0.24, etapas: 0, mecanico: 0.1, metal: 0.16, metalHz: 560,
      petardos: 1.8, petardoHz: 200, petardoSeco: 0.6, petardoDentro: 0.5, oscA: 4, oscANivel: 0.3, oscB: 8, oscBNivel: 0.2, ordenA: 4, ordenADb: 5, ordenB: 8, ordenBDb: 4,
      microfono: 0.5, ancho: 1.5, espacio: 0.3, difusion: 0.35, aireHz: 8200, opacidad: 0.34, corteGraves: 40, dbGrave: 1.5, dbGolpe: 3, dbMedio: 0, dbTrompeta: 6, dbRasgado: 4.5, rasgadoHz: 2200, dbFilo: 4, dbAgudo: 1.5, compensa: 0.84,
    },
  },
  avispa: {
    nombre: 'Dos tiempos',
    nota: 'Rin, din, din: seco y de lata. En su banda, un enjambre.',
    caracter: {
      primarios: 0.6, cola: 1.1, resonancia: 0.9, apertura: 0.6, camara: 0.85, dual: 0.3, tuboH: 0.2, colector: 0.45, radiacion: 0.6, asimetria: 1.02, valvula: 0.5, turbinas: 0,
      rasgado: 0.7, restallido: 0.6, grave: 0.3, cajaHz: 135, cajaQ: 0.8, flujo: 0.16, barrido: 0.34, desequilibrio: 0.22, mutacion: 0.75, aspiracion: 0.26, etapas: 0, mecanico: 0.34, metal: 0.5, metalHz: 620,
      petardos: 0.5, petardoHz: 420, petardoSeco: 0.7, petardoDentro: 0.3, oscA: 4, oscANivel: 0.2, oscB: 8, oscBNivel: 0.18, ordenA: 4, ordenADb: 3, ordenB: 8, ordenBDb: 4,
      microfono: 0.44, ancho: 1.3, espacio: 0.2, difusion: 0.3, aireHz: 8000, opacidad: 0.3, corteGraves: 60, dbGrave: -5, dbGolpe: 0, dbMedio: 2, dbTrompeta: 5.5, dbRasgado: 4.5, rasgadoHz: 2600, dbFilo: 3, dbAgudo: 0, compensa: 0.82,
    },
  },
};

/** Las piezas con las que se afinó cada mezcla: con ellas, el carácter sale tal cual. */
const AFINADA = { escapeLargoM: 2.6, silenciador: 25, escapeDiametroMm: 70, petardeo: 60, cilindroCm3: 776, diametroCarrera: 1.084, compresion: 11.3, valvulas: 4, porTubo: 4 };

/** Las vueltas del motor con el que se afinó cada mezcla. */
const RPM_AFINADA: Record<IdMezcla, number> = { cavernoso: 7200, clasico: 6600, biturbo: 7000, agudo: 9000, rotor: 9000, avispa: 9000 };

/** Qué mezcla le toca a este motor si nadie elige otra. */
export function mezclaDe(c: ConfigMotor): IdMezcla {
  if (esRotativo(c)) return 'rotor';
  if (deCarter(c)) return 'avispa';
  if (llevaTurbo(c)) return 'biturbo';
  // El cigüeñal cruzado de un V8 da dos golpes seguidos por lado: por más que gire, ruge en vez de chillar.
  if (c.rpmCorte >= 8000 && !(c.ciguenal === 'cruzado' && c.cilindros === 8)) return 'agudo';
  if (c.combustible === 'diesel' || c.disposicion === 'radial' || c.levaDuracionGrados - 2 * c.levaSeparacionGrados > 60) return 'clasico';
  return 'cavernoso';
}

export const tamanoCilindro = (c: ConfigMotor): number => cilindradaCm3(c) / c.cilindros / AFINADA.cilindroCm3;

const entre = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/** Un orden de un V8 llevado a otro número de cilindros: misma nota respecto al encendido. Uno que no era el del encendido nunca cae sobre él: lo haría zumbar. */
function orden(o: number, cil: number): number {
  const x = Math.max(0.5, Math.round((o * cil) / 4) / 2);
  return o !== 4 && x === cil / 2 ? Math.max(0.5, x - 0.5) : x;
}

/** Un toque de otra mezcla sobre la que manda: 0, nada; 1, solo la otra. */
export interface Toque {
  voz: IdMezcla;
  cuanto: number;
}
/** Lo que se cuenta y no se puede partir en dos: va el de la mezcla que pesa más. */
const ENTEROS: readonly (keyof Caracter)[] = ['oscA', 'oscB', 'ordenA', 'ordenB', 'etapas'];
/** Un carácter entre otros dos (preset morphing): cada valor va de uno al otro, sin saltos. */
export function entreCaracteres(a: Caracter, b: Caracter, x: number): Caracter {
  const r = { ...(x < 0.5 ? a : b) };
  for (const k of Object.keys(r) as (keyof Caracter)[]) if (!ENTEROS.includes(k)) r[k] = a[k] + (b[k] - a[k]) * x;
  return r;
}
export const conToque = (c: ConfigMotor, id: IdMezcla, t: Toque | null): Caracter => (t && t.cuanto > 0 && t.voz !== id ? entreCaracteres(caracterDe(c, id), caracterDe(c, t.voz), t.cuanto) : caracterDe(c, id));

/** La mezcla movida por las piezas: el largo y el diámetro del escape, el silenciador, la unión, el tamaño de los cilindros y el petardeo. */
export function caracterDe(c: ConfigMotor, id: IdMezcla = mezclaDe(c)): Caracter {
  const p: Caracter = { ...MEZCLAS[id].caracter, vozGolpe: 1, vozTubo: 1, vozFilo: 1 };
  const t = tamanoCilindro(c);
  const abre = (AFINADA.silenciador - c.silenciador) / 100;
  p.cola = entre(p.cola * (c.escapeLargoM / AFINADA.escapeLargoM), 0.25, 8);
  p.primarios = entre(p.primarios * t ** 0.2, 0.15, 1.8);
  p.apertura = entre(p.apertura + abre * (abre > 0 ? 1.2 : 0.75), 0.02, 0.95);
  p.valvula = entre(p.valvula * (1 - Math.max(0, -abre) * 1.2), 0, 1);
  p.camara = entre(p.camara * (1 - abre * 1.3), 0, 1);
  p.rasgado = entre(p.rasgado + abre * 0.35, 0.03, 1);
  p.restallido = entre(p.restallido + abre * 0.4 + (c.escapeDiametroMm / AFINADA.escapeDiametroMm - 1) * 0.15, 0, 1);
  p.grave = entre(p.grave * (c.escapeDiametroMm / AFINADA.escapeDiametroMm) ** 0.35, 0.1, 1.3);
  p.cajaHz = entre(p.cajaHz / t ** 0.22, 55, 260);
  p.metalHz = entre((p.metalHz * MATERIALES[c.material].tono) / t ** 0.25, 220, 1500);
  p.petardoHz = entre(p.petardoHz / t ** 0.2, 70, 700);
  p.petardos *= c.combustible === 'diesel' ? 0 : c.petardeo / AFINADA.petardeo;
  p.aspiracion = entre(p.aspiracion * TOMAS[c.toma].suena, 0, 0.8);
  // El punto afinado es la unión en H; las otras se mueven desde ahí.
  if (c.cruce === 'separados') [p.tuboH, p.dual] = [0, Math.min(1, p.dual * 1.1)];
  else if (c.cruce === 'x') [p.tuboH, p.dual] = [entre(p.tuboH + 0.35, 0, 0.95), p.dual * 0.8];
  else if (c.cruce === 'junto') [p.tuboH, p.dual] = [1, 0.1];
  const n = golpesPorCiclo(c);
  for (const k of ['oscA', 'oscB', 'ordenA', 'ordenB'] as const) if (p[k] > 1.5 || n > 8) p[k] = orden(p[k], n);
  p.turbinas = llevaTurbo(c) ? Math.max(0.35, p.turbinas) : 0;
  distingue(p, c, id, t);
  p.compensa *= parejo(c, id);
  return p;
}

/** Cuántos golpes seguidos le tocan a cada tubo del escape. */
function porTubo(c: ConfigMotor): number {
  const n = golpesPorCiclo(c);
  return c.disposicion === 'linea' || c.disposicion === 'radial' || esOpuesto(c) || esRotativo(c) ? n : n / 2;
}

/** Lo que hace distinto a un motor de otro con la misma mezcla. Con las piezas con las que se afinó no mueve nada. */
function distingue(p: Caracter, c: ConfigMotor, id: IdMezcla, t: number): void {
  const log = (v: number, tope: number) => entre(Math.log2(v), -tope, tope);
  const largo = AFINADA.escapeLargoM / c.escapeLargoM;
  const boca = AFINADA.escapeDiametroMm / c.escapeDiametroMm;
  // Todo lo que resuena baja de nota cuanto más grande es: el cilindro manda en el golpe, el largo del tubo en la garganta y la boca en el filo.
  p.vozGolpe = entre(t ** -0.33 * boca ** 0.35, 0.45, 1.9);
  p.vozTubo = entre(t ** -0.12 * largo ** 0.5, 0.45, 2);
  p.vozFilo = entre(boca ** 0.7 * t ** -0.1, 0.55, 1.7);
  const ancha = -log(boca, 1);
  p.dbGrave += 3 * ancha;
  p.dbAgudo -= 2.5 * ancha;
  // Los tubos de cada cilindro se cortan a la medida de las vueltas: un motor lento los lleva largos.
  p.primarios = entre(p.primarios * (RPM_AFINADA[id] / c.rpmCorte) ** 0.6, 0.15, 1.8);
  // El aire que sopla por la punta: litros por segundo repartidos en la boca del tubo.
  p.flujo = entre(p.flujo * ((t * c.cilindros * c.rpmCorte) / (8 * 7200)) ** 0.5 * boca, 0.05, 0.9);
  if (!esRotativo(c)) {
    // Pistón ancho y carrera corta: el gas sale de golpe y rasga. Carrera larga: empuja despacio y retumba.
    const corta = log(c.diametroMm / c.carreraMm / AFINADA.diametroCarrera, 1);
    // Más compresión: el golpe sale más seco.
    const aprieta = entre((c.compresion - AFINADA.compresion) / 5, -1, 1);
    const antes = p.rasgado;
    p.rasgado = entre(p.rasgado * 2 ** (0.7 * corta + 0.6 * aprieta), 0.03, 1);
    // Lo que rasga también suena más fuerte: se empareja.
    p.compensa *= (antes / p.rasgado) ** 0.15;
    p.dbFilo += 2.5 * corta;
    p.dbGolpe -= 3 * corta;
    p.dbMedio -= 1.5 * corta;
    p.restallido = entre(p.restallido + 0.18 * aprieta, 0, 1);
    p.dbAgudo += 3 * aprieta;
    p.dbGrave -= 2.5 * aprieta;
    // Con dos válvulas grandes el gas sale por una sola boca: garganta. Con cinco, silba.
    const bocas = llevaValvulas(c) ? log(c.valvulas / AFINADA.valvulas, 1) : -1;
    p.dbTrompeta += 5 * bocas;
    p.dbGolpe -= 3 * bocas;
    // Tubos disparejos: los golpes de un lado llegan tarde y laten a media vuelta, el borboteo.
    if (!c.tubosParejos) {
      p.desequilibrio = entre(p.desequilibrio * 1.9, 0, 1.1);
      [p.oscA, p.ordenA] = [1, 1];
      p.ordenADb += 3;
    }
  } else {
    // La lumbrera se destapa de golpe y sin válvula de por medio: hueco abajo, trompeta arriba.
    p.vozTubo *= 1.2;
    p.dbGolpe -= 2;
    p.dbMedio -= 5;
    p.dbTrompeta += 3;
  }
  // Pocos golpes por tubo se cuentan uno a uno; muchos se vuelven una nota sostenida.
  const muchos = log(porTubo(c) / AFINADA.porTubo, 2.5);
  p.ordenBDb += 2 * muchos;
  p.desequilibrio *= 2 ** (-0.4 * muchos);
  const cuerpo = 2 ** (muchos * (muchos > 0 ? 0.4 : 0.6));
  p.oscANivel *= cuerpo;
  p.oscBNivel *= cuerpo;
  p.dbGolpe -= 2 * muchos;
  p.dbTrompeta += muchos;
  // Lados separados: cada uno va por su cuenta y se pelean, ronco y a golpes. En X se emparejan y cantan juntos, más arriba.
  if (c.cruce === 'separados' || c.cruce === 'x') {
    const x = c.cruce === 'x' ? 1 : -1;
    p.desequilibrio *= 2 ** (-0.7 * x);
    p.dbTrompeta += 2 * x;
    p.dbGolpe -= 2 * x;
    p.ordenBDb += 1.5 * x;
  }
  // Una turbina grande tapa más el escape que una chica.
  if (llevaTurbo(c)) p.turbinas = entre(p.turbinas + (c.turboTamano - 50) / 120, 0.3, 0.95);
}

/** Deja todos los motores más o menos al mismo volumen. Medido, no a oído: pocos cilindros por tubo dan picos altos y muchos se reparten. */
function parejo(c: ConfigMotor, id: IdMezcla): number {
  const n = porTubo(c);
  // Los lentos cantan tan grave que se oyen menos; antes los rellenaba el viento del escape.
  const lento = entre((5500 / c.rpmCorte) ** 0.6, 1, 1.35);
  return lento * ((n + 1) / 5) ** (n < 4 ? 0.85 : 0.6) * (id === 'agudo' ? 0.75 : 1);
}

/** Las perillas de «Sonido»: cada una multiplica lo que dan las piezas (1 = tal cual). */
export type ClavePerilla = 'rasgado' | 'grave' | 'resonancia' | 'restallido' | 'metal' | 'mutacion' | 'mecanico' | 'aspiracion' | 'petardos' | 'espacio' | 'soplador' | 'microfono';
export type Perillas = Record<ClavePerilla, number>;
export const PERILLAS_NORMALES: Perillas = { rasgado: 1, grave: 1, resonancia: 1, restallido: 1, metal: 1, mutacion: 1, mecanico: 1, aspiracion: 1, petardos: 1, espacio: 1, soplador: 1, microfono: 1 };

export const PERILLAS: readonly { clave: ClavePerilla; nombre: string; nota: string }[] = [
  { clave: 'grave', nombre: 'Grave', nota: 'El cuerpo: cuánto retumba la caja del escape.' },
  { clave: 'rasgado', nombre: 'Rasgado', nota: 'La rabia. Más: golpes más bruscos y ásperos.' },
  { clave: 'restallido', nombre: 'Restallido', nota: 'Más: a fondo, cada golpe sale con un latigazo.' },
  { clave: 'resonancia', nombre: 'Resonancia', nota: 'Menos: seco y corto. Más: hueco, de tubo.' },
  { clave: 'mutacion', nombre: 'Mutación', nota: 'Cuánto pasa de ronco a metálico al subir de vueltas.' },
  { clave: 'metal', nombre: 'Metal del bloque', nota: 'El hierro que timbra con cada explosión.' },
  { clave: 'petardos', nombre: 'Petardos', nota: 'Más y más fuertes al soltar el gas, en el corte y al cambiar.' },
  { clave: 'aspiracion', nombre: 'Aspiración', nota: 'Cuánto se oye el motor tomando aire.' },
  { clave: 'mecanico', nombre: 'Mecánica', nota: 'Válvulas, correa y engranes de la caja.' },
  { clave: 'soplador', nombre: 'Turbo o compresor', nota: 'El silbido y el soplido.' },
  { clave: 'microfono', nombre: 'Micrófono', nota: 'Menos: desde adentro, oscuro. Más: pegado al tubo, brillante.' },
  { clave: 'espacio', nombre: 'Espacio', nota: 'El aire alrededor del carro.' },
];

/** Las capas de aire: cada una se prende y se apaga sola, sin mover las demás. */
export type ClaveAire = 'admision' | 'escape' | 'soplador' | 'soplo' | 'helice';
export type Aires = Record<ClaveAire, boolean>;
/** El viento del escape viene apagado: a fondo tapaba la voz del motor y se oía como ir a gran velocidad. */
export const AIRES_NORMALES: Aires = { admision: true, escape: false, soplador: true, soplo: true, helice: true };

export const AIRES: readonly { clave: ClaveAire; nombre: string; nota: string; lleva(c: ConfigMotor): boolean }[] = [
  { clave: 'admision', nombre: 'Aspiración', nota: 'Cada cilindro tomando su trago de aire.', lleva: () => true },
  { clave: 'escape', nombre: 'Viento del escape', nota: 'El soplido parejo del gas por el tubo. A fondo parece viento de carretera: por eso viene apagado.', lleva: () => true },
  { clave: 'soplador', nombre: 'Siseo del turbo o compresor', nota: 'El aire que se escapa entre las aspas. El silbido no se apaga.', lleva: (c) => llevaTurbo(c) || llevaCompresor(c) },
  { clave: 'soplo', nombre: 'Soplo al soltar', nota: 'El «pssh» de la válvula del turbo.', lleva: llevaTurbo },
  { clave: 'helice', nombre: 'Aire de la estrella', nota: 'Los cilindros batiendo el aire al girar.', lleva: esGiratoria },
];

/** Quita del carácter las capas de aire apagadas. */
export const conAires = (p: Caracter, a: Aires): Caracter => ({ ...p, flujo: a.escape ? p.flujo : 0, aspiracion: a.admision ? p.aspiracion : 0 });

const TOPES: Partial<Record<ClavePerilla, number>> = { rasgado: 1, resonancia: 0.98, restallido: 1, mutacion: 1.4, grave: 1.6, metal: 1.2, mecanico: 1.5, aspiracion: 1, espacio: 1, microfono: 1, petardos: 5 };

export function conPerillas(p: Caracter, q: Perillas): Caracter {
  const r = { ...p };
  for (const k of Object.keys(q) as ClavePerilla[]) if (k !== 'soplador') r[k] = Math.min(TOPES[k]!, r[k] * q[k]);
  return r;
}
