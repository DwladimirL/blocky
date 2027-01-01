// Taller de motores (F21) · qué es un motor aquí: sus medidas, sus topes, los motores de fábrica y cómo se guarda. Puro: sin DOM ni Web Audio.

import { RANGOS_TRANSMISION, aLaMedida, type ConfigTransmision } from './transmision';
import { TRANSMISION_BASE } from './transmision/cajas';
import { parElectricoNm, type Ayuda } from './electrico';
import type { LevaVariable, Mando, MaterialValvula, Resortes } from './valvulas';

/** `x`: cuatro bancos en un cigüeñal. `h`: dos bóxer, uno sobre otro, con sus cigüeñales unidos por engranes. `opuestos`: dos pistones en cada cilindro, uno contra otro. */
export type Disposicion = 'linea' | 'v' | 'w' | 'x' | 'h' | 'boxer' | 'radial' | 'opuestos' | 'triangulo' | 'rotativo';
/** Vueltas que tarda cada cilindro en volver a encender: cuatro tiempos, dos vueltas; dos tiempos, una. */
export type Ciclo = 'cuatro' | 'dos';
export type Ciguenal = 'normal' | 'cruzado' | 'juntos';
export type Combustible = 'regular' | 'premium' | 'carrera' | 'e85' | 'metanol' | 'nitro' | 'diesel';
/** `doble`: compresor abajo y turbo arriba, en el mismo motor. */
export type Aspiracion = 'natural' | 'turbo' | 'compresor' | 'doble';
export type TipoCompresor = 'lobulos' | 'tornillo' | 'centrifugo';
export type Cruce = 'separados' | 'h' | 'x' | 'junto';
export type Internos = 'serie' | 'forjados' | 'competicion';
export type Toma = 'serie' | 'deportivo' | 'trompetas';
export type Traccion = 'atras' | 'cuatro';
export type Material = 'hierro' | 'aluminio' | 'titanio';

/** El motor más grande que caben el sonido y el dibujo. */
export const CILINDROS_MAX = 24;

/**
 * El motor con la transmisión y el carro que mueve. La transmisión es una pieza aparte: se guarda sola y se le pone a cualquier motor.
 *
 * Ojo: hay vehículos guardados que llevan una copia de esto. Añadir un campo no los rompe (`normalizar` pone el que falta), pero cambiar lo que significa uno, su unidad o sus límites sí cambia
 * vehículos que ya existen: antes de hacerlo hay que avisar a quien lleva `src/motor-propio/` y subir la versión de la copia.
 */
export interface ConfigMotor extends ConfigTransmision {
  nombre: string;
  disposicion: Disposicion;
  ciclo: Ciclo;
  /** Cilindros, o rotores en un rotativo. */
  cilindros: number;
  /** Ángulo entre las dos bancadas de un motor en V, o entre los dos bancos de arriba de uno en X, en grados. */
  anguloV: number;
  ciguenal: Ciguenal;
  /** Orden de encendido puesto a mano: los números de los cilindros, del primero al último que explota. Vacío: el de fábrica. */
  orden: number[];
  /** Cilindros desconectados: no queman, pero suben y bajan igual. */
  duermen: number[];
  /** Solo en estrella: el cigüeñal va atornillado y el que gira es el motor entero, con sus cilindros. */
  giraEntera: boolean;
  /** Con poco gas, la mitad cierra sus válvulas y descansa. */
  descansa: boolean;
  /** Muñones partidos: el encendido queda parejo aunque el ángulo de la V no sea el ideal. */
  munonesPartidos: boolean;
  /** En uno de pistones opuestos: cuánto se adelanta el cigüeñal que mueve los del escape. */
  adelantoGrados: number;
  /** En un rotativo: de lado a lado del rotor, de punta a punta por el centro. */
  diametroMm: number;
  /** En un rotativo: el ancho del rotor. */
  carreraMm: number;
  compresion: number;
  /** Válvulas por cilindro, de 2 a 5. */
  valvulas: number;
  /** Tamaño de las válvulas: 100 es el normal para este pistón. */
  valvulaPct: number;
  valvulaMaterial: MaterialValvula;
  resortes: Resortes;
  mando: Mando;
  levaVariable: LevaVariable;
  material: Material;
  internos: Internos;
  volanteKg: number;
  rpmCorte: number;
  /** Limitador de vueltas. Sin él, el motor gira hasta donde le dé la fuerza, o hasta romperse. */
  limitador: boolean;
  levaDuracionGrados: number;
  levaAlzadaMm: number;
  levaSeparacionGrados: number;
  /** Dos perfiles en el mismo árbol: pasadas estas vueltas, las válvulas siguen la leva grande. */
  levaDoble: boolean;
  levaCambioRpm: number;
  levaAltaGrados: number;
  levaAltaMm: number;
  combustible: Combustible;
  /** λ: 1 es la mezcla justa; menos es rica; más es pobre. */
  mezcla: number;
  toma: Toma;
  aspiracion: Aspiracion;
  compresorTipo: TipoCompresor;
  presionBar: number;
  turbos: number;
  /** De 0 (chico: responde pronto) a 100 (grande: respira arriba). */
  turboTamano: number;
  /** Al soltar el gas sigue quemando mezcla en el escape para que la turbina no se frene. */
  antilag: boolean;
  intercooler: boolean;
  /** Óxido nitroso: caballos que suma mientras se aprieta su botón. 0: no lleva. */
  nitrosoHp: number;
  botellaKg: number;
  /** Motor eléctrico pegado al cigüeñal: su potencia (0: no lleva), su par máximo y su batería. */
  electricoKw: number;
  electricoNm: number;
  bateriaKwh: number;
  ayuda: Ayuda;
  /** Con qué parte de su fuerza frena al soltar el gas, en %. Frenando, llega a toda. */
  recupera: number;
  escapeDiametroMm: number;
  escapeLargoM: number;
  silenciador: number;
  tubosParejos: boolean;
  cruce: Cruce;
  petardeo: number;
  /** Modo llamas: chispa tardía y gasolina de más al soltar y al cambiar. Lo que no se quemó en el motor arde en el escape. */
  llamas: boolean;
  masaCarroKg: number;
  radioRuedaM: number;
  /** Agarre de las llantas: 1,1 de calle, 1,6 de pista, 4 de dragster. */
  agarre: number;
  /** Qué ruedas empujan. Con las cuatro, todo el peso ayuda a agarrar al salir. */
  traccion: Traccion;
  /** En la salida a fondo: sostiene el motor alto, con el carro frenado, y lo suelta de golpe. */
  salidaLanzada: boolean;
  /** Con él, el motor nunca se rompe por más que se le pida. */
  irrompible: boolean;
}

export type ClaveNumero = {
  [K in keyof ConfigMotor]: ConfigMotor[K] extends number ? K : never;
}[keyof ConfigMotor];

export interface Rango {
  min: number;
  max: number;
  paso: number;
}

export const RANGOS: Record<ClaveNumero, Rango> = {
  cilindros: { min: 1, max: CILINDROS_MAX, paso: 1 },
  anguloV: { min: 15, max: 170, paso: 1 },
  adelantoGrados: { min: 0, max: 30, paso: 1 },
  diametroMm: { min: 20, max: 250, paso: 0.2 },
  carreraMm: { min: 20, max: 250, paso: 0.2 },
  compresion: { min: 5, max: 22, paso: 0.1 },
  valvulas: { min: 2, max: 5, paso: 1 },
  valvulaPct: { min: 75, max: 112, paso: 1 },
  volanteKg: { min: 2, max: 120, paso: 0.5 },
  rpmCorte: { min: 1200, max: 24000, paso: 100 },
  levaDuracionGrados: { min: 200, max: 330, paso: 1 },
  levaAlzadaMm: { min: 2, max: 30, paso: 0.1 },
  levaSeparacionGrados: { min: 98, max: 120, paso: 1 },
  levaCambioRpm: { min: 1000, max: 20000, paso: 100 },
  levaAltaGrados: { min: 220, max: 330, paso: 1 },
  levaAltaMm: { min: 3, max: 30, paso: 0.1 },
  mezcla: { min: 0.7, max: 1.2, paso: 0.01 },
  presionBar: { min: 0.1, max: 4, paso: 0.1 },
  turbos: { min: 1, max: 8, paso: 1 },
  turboTamano: { min: 0, max: 100, paso: 5 },
  nitrosoHp: { min: 0, max: 1500, paso: 25 },
  botellaKg: { min: 1, max: 20, paso: 0.5 },
  electricoKw: { min: 0, max: 400, paso: 10 },
  electricoNm: { min: 50, max: 1000, paso: 10 },
  bateriaKwh: { min: 0.2, max: 10, paso: 0.1 },
  recupera: { min: 0, max: 100, paso: 5 },
  escapeDiametroMm: { min: 20, max: 300, paso: 1 },
  escapeLargoM: { min: 0.3, max: 6, paso: 0.1 },
  silenciador: { min: 0, max: 100, paso: 5 },
  petardeo: { min: 0, max: 100, paso: 5 },
  ...RANGOS_TRANSMISION,
  masaCarroKg: { min: 100, max: 10000, paso: 10 },
  radioRuedaM: { min: 0.2, max: 0.7, paso: 0.005 },
  agarre: { min: 0.3, max: 4.5, paso: 0.05 },
};

export const RANGO_MARCHA: Rango = { min: 0.4, max: 8, paso: 0.01 };
export const MARCHAS_MAX = 9;

export interface DatosCombustible {
  nombre: string;
  /** Octanaje de bomba en Estados Unidos (AKI). El diésel no detona así: null. */
  octanaje: number | null;
  /** Energía por kg de combustible, en MJ. */
  energiaMJkg: number;
  /** Kilos de aire por kilo de combustible en la mezcla justa. */
  aire: number;
  /** Aire de más que entra porque el combustible enfría la carga al evaporarse (fracción). */
  frio: number;
  densidadKgL: number;
  nota: string;
}

// Energía y mezcla justa: valores de manual redondeados; octanaje del nitro y del metanol, aproximado.
export const COMBUSTIBLES: Record<Combustible, DatosCombustible> = {
  regular: { nombre: 'Regular 87', octanaje: 87, energiaMJkg: 43.4, aire: 14.7, frio: 0, densidadKgL: 0.745, nota: 'Barata. Detona pronto si comprimes mucho.' },
  premium: { nombre: 'Premium 91', octanaje: 91, energiaMJkg: 43.4, aire: 14.7, frio: 0, densidadKgL: 0.75, nota: 'La de los deportivos: aguanta más compresión.' },
  carrera: { nombre: 'De carrera 110', octanaje: 110, energiaMJkg: 43.2, aire: 14.7, frio: 0.01, densidadKgL: 0.74, nota: 'Aguanta mucha compresión y mucho turbo.' },
  e85: { nombre: 'Etanol E85', octanaje: 102, energiaMJkg: 29.2, aire: 9.8, frio: 0.05, densidadKgL: 0.78, nota: 'Enfría el motor y aguanta turbo, pero gasta más.' },
  metanol: { nombre: 'Metanol', octanaje: 108, energiaMJkg: 19.9, aire: 6.45, frio: 0.1, densidadKgL: 0.79, nota: 'Muy frío y muy potente. Gasta más del doble.' },
  nitro: { nombre: 'Nitrometano', octanaje: 96, energiaMJkg: 11.3, aire: 1.7, frio: 0.12, densidadKgL: 1.13, nota: 'Lleva su propio oxígeno: el doble de energía. Rompe motores.' },
  diesel: { nombre: 'Diésel', octanaje: null, energiaMJkg: 42.6, aire: 14.5, frio: 0, densidadKgL: 0.84, nota: 'Sin bujía: enciende por compresión. Pide 14:1 o más y gira poco.' },
};

/** Cómo entra el aire: cuánto ayuda a llenar y cuánto se oye tragar. Factores del juego. */
export const TOMAS: Record<Toma, { nombre: string; llena: number; suena: number; nota: string }> = {
  serie: { nombre: 'De serie', llena: 1, suena: 1, nota: 'Filtro cerrado: callado.' },
  deportivo: { nombre: 'Filtro abierto', llena: 1.02, suena: 1.9, nota: 'Respira un poco mejor y se oye tragar aire.' },
  trompetas: { nombre: 'Trompetas', llena: 1.05, suena: 3.2, nota: 'Una boca abierta por cilindro: aúlla por la admisión.' },
};

/** De qué es el bloque: su peso y la nota que da el metal. Factores del juego. */
export const MATERIALES: Record<Material, { nombre: string; peso: number; tono: number; nota: string }> = {
  hierro: { nombre: 'Hierro', peso: 1.35, tono: 0.82, nota: 'Pesado: tiembla menos y golpea sordo.' },
  aluminio: { nombre: 'Aluminio', peso: 1, tono: 1, nota: 'Ligero, el de casi todos.' },
  titanio: { nombre: 'Titanio', peso: 0.78, tono: 1.22, nota: 'El más ligero: suena más agudo y tiembla más.' },
};

/** Los tres compresores. `rinde`: lo que no se va en calentar el aire. `come`: presión media que le quita al motor por cada bar que sopla. Órdenes de magnitud usuales de cada tipo. */
export const COMPRESORES: Record<TipoCompresor, { nombre: string; rinde: number; come: number; nota: string }> = {
  lobulos: { nombre: 'De lóbulos', rinde: 0.55, come: 1.5, nota: 'Dos rotores empujan bocanadas de aire: presión casi entera desde el ralentí. Calienta el aire y le pesa al motor. Ruge.' },
  tornillo: { nombre: 'De tornillo', rinde: 0.7, come: 1.25, nota: 'Dos tornillos aprietan el aire entre ellos: empuja desde abajo y calienta menos. Aúlla agudo.' },
  centrifugo: { nombre: 'Centrífugo', rinde: 0.76, come: 1.05, nota: 'Una rueda como la de un turbo, pero movida por la correa: abajo casi nada, y crece con las vueltas. Silba.' },
};

/** Cuánto aguantan las piezas de adentro: velocidad media del pistón y empuje medio (presión media efectiva). Topes del juego, no de un fabricante. */
export const INTERNOS: Record<Internos, { nombre: string; pistonMs: number; empujeBar: number; nota: string }> = {
  serie: { nombre: 'De serie', pistonMs: 24, empujeBar: 22, nota: 'Para la calle.' },
  forjados: { nombre: 'Forjados', pistonMs: 28, empujeBar: 40, nota: 'Aguantan turbo y más giro.' },
  competicion: { nombre: 'De competición', pistonMs: 34, empujeBar: 90, nota: 'Lo más fuerte que hay.' },
};

const base: ConfigMotor = {
  nombre: 'Mi motor',
  disposicion: 'v',
  ciclo: 'cuatro',
  cilindros: 8,
  anguloV: 90,
  ciguenal: 'cruzado',
  orden: [],
  duermen: [],
  giraEntera: false,
  descansa: false,
  munonesPartidos: false,
  adelantoGrados: 11,
  diametroMm: 102.2,
  carreraMm: 94.6,
  compresion: 11.3,
  valvulas: 4,
  valvulaPct: 100,
  valvulaMaterial: 'acero',
  resortes: 'medida',
  mando: 'cabeza',
  levaVariable: 'fija',
  material: 'aluminio',
  internos: 'serie',
  volanteKg: 9,
  rpmCorte: 7200,
  limitador: true,
  levaDuracionGrados: 260,
  levaAlzadaMm: 11,
  levaSeparacionGrados: 112,
  levaDoble: false,
  levaCambioRpm: 5500,
  levaAltaGrados: 300,
  levaAltaMm: 14,
  combustible: 'premium',
  mezcla: 0.88,
  toma: 'serie',
  aspiracion: 'natural',
  compresorTipo: 'tornillo',
  presionBar: 0.8,
  turbos: 1,
  turboTamano: 40,
  antilag: false,
  intercooler: true,
  nitrosoHp: 0,
  botellaKg: 4.5,
  electricoKw: 0,
  electricoNm: 200,
  bateriaKwh: 1.5,
  ayuda: 'empuja',
  recupera: 40,
  escapeDiametroMm: 70,
  escapeLargoM: 2.6,
  silenciador: 25,
  tubosParejos: true,
  cruce: 'h',
  petardeo: 60,
  llamas: false,
  ...TRANSMISION_BASE,
  masaCarroKg: 1710,
  radioRuedaM: 0.327,
  agarre: 1.2,
  traccion: 'atras',
  salidaLanzada: false,
  irrompible: false,
};

export interface MotorDeFabrica {
  id: string;
  resumen: string;
  config: ConfigMotor;
}

/** Par que puede dar, a ojo (una cuenta corta: el de verdad sale de `calculo.ts`). Solo sirve para escoger una transmisión que lo aguante. */
function parAproximadoNm(c: ConfigMotor): number {
  const cabe = c.disposicion === 'rotativo' ? (2 * 3 * Math.sqrt(3) * (c.diametroMm / 20) ** 2) / 7 : Math.PI * (c.diametroMm / 20) ** 2 * (c.disposicion === 'opuestos' || c.disposicion === 'triangulo' ? 3 : c.ciclo === 'dos' ? 1.7 : 1);
  const litros = (c.cilindros * cabe * c.carreraMm) / 1e4;
  const bravo = { regular: 1, premium: 1, carrera: 1.02, e85: 1.08, metanol: 1.2, nitro: 2.4, diesel: 1 }[c.combustible];
  return litros * 102 * bravo * (1 + (c.aspiracion === 'natural' ? 0 : 0.95 * c.presionBar)) + (c.nitrosoHp * 7120) / Math.max(1500, c.rpmCorte * 0.5) + parElectricoNm(c, 0);
}
const conCajaALaMedida = (c: ConfigMotor): ConfigMotor => aLaMedida(c, parAproximadoNm(c), c.rpmCorte);

const de = (id: string, resumen: string, cambios: Partial<ConfigMotor>): MotorDeFabrica => ({ id, resumen, config: conCajaALaMedida({ ...base, marchas: [...base.marchas], ...(cambios.marchas ? { nombreCaja: 'La de este motor' } : {}), ...cambios }) });

/**
 * Los motores de fábrica. Se llaman por lo que son, sin marcas. El primero lleva las cifras publicadas del V8 atmosférico de 6 208 cm³ de referencia (diámetro, carrera,
 * compresión, marchas y relación final); lo demás (levas, escape, volante) es un supuesto que se afinó para dar su potencia.
 */
export const DE_FABRICA: readonly MotorDeFabrica[] = [
  de('v8-cruzado', 'V8 atmosférico de cigüeñal cruzado, 7 marchas de 100 ms. Ronco abajo, rabioso arriba.', { nombre: 'V8 6.2 atmosférico' }),
  de('v8-biturbo', 'V8 de cigüeñal cruzado con dos turbos: unos 1000 caballos. Con etanol y 1,8 bar pasa de 1300.', { nombre: 'V8 5.2 biturbo', diametroMm: 94, carreraMm: 93, compresion: 10.5, internos: 'forjados', rpmCorte: 7500, levaDuracionGrados: 254, levaAlzadaMm: 11.5, levaSeparacionGrados: 114, volanteKg: 9, aspiracion: 'turbo', presionBar: 1.3, turbos: 2, turboTamano: 60, combustible: 'carrera', toma: 'deportivo', escapeDiametroMm: 82, escapeLargoM: 2.2, silenciador: 10, cruce: 'x', petardeo: 75, masaCarroKg: 1900, radioRuedaM: 0.36, agarre: 1.5, nombreCaja: 'Doble embrague de siete', marchas: [3.14, 2.05, 1.43, 1.1, 0.86, 0.68, 0.56], cambioMs: 80, relacionFinal: 3.73 }),
  de('v8-chico', 'Un V8 chico y apretado que sube limpio hasta 8250. Empuja con las cuatro ruedas.', { nombre: 'V8 4.2 atmosférico', diametroMm: 84.5, carreraMm: 92.8, compresion: 12.5, rpmCorte: 8250, internos: 'forjados', levaDuracionGrados: 262, levaAlzadaMm: 11, levaSeparacionGrados: 112, levaVariable: 'admision', valvulaMaterial: 'sodio', volanteKg: 6, toma: 'deportivo', escapeDiametroMm: 63, escapeLargoM: 1.9, silenciador: 20, cruce: 'x', petardeo: 40, masaCarroKg: 1640, radioRuedaM: 0.33, agarre: 1.3, traccion: 'cuatro', nombreCaja: 'Robotizada de seis', marchas: [4.37, 2.71, 1.88, 1.41, 1.15, 0.97], cambioMs: 160, relacionFinal: 3.36 }),
  de('v8-plano', 'Las explosiones se turnan de lado a lado: chilla en vez de roncar.', { nombre: 'V8 de cigüeñal plano', ciguenal: 'normal', diametroMm: 94, carreraMm: 81, compresion: 12, rpmCorte: 9000, levaDuracionGrados: 285, levaAlzadaMm: 12, volanteKg: 5, silenciador: 15, escapeLargoM: 1.8, cruce: 'x', masaCarroKg: 1470, marchas: [3.08, 2.19, 1.63, 1.29, 1.03, 0.84, 0.69], relacionFinal: 4.4, internos: 'forjados', cambioMs: 60 }),
  de('l4-turbo', 'Cuatro en línea con un turbo grande. Silba y sopla.', { nombre: 'Cuatro turbo', disposicion: 'linea', cilindros: 4, ciguenal: 'normal', diametroMm: 86, carreraMm: 86, compresion: 9, rpmCorte: 7600, aspiracion: 'turbo', presionBar: 1.5, turboTamano: 55, internos: 'forjados', volanteKg: 6, escapeDiametroMm: 76, escapeLargoM: 3, silenciador: 20, cruce: 'junto', petardeo: 80, combustible: 'carrera', masaCarroKg: 1350, marchas: [3.6, 2.2, 1.5, 1.15, 0.92, 0.76], relacionFinal: 4.1, cambioMs: 180 }),
  de('boxer', 'Cuatro cilindros acostados con tubos disparejos: el borboteo de los rallies.', { nombre: 'Bóxer de rally', disposicion: 'boxer', cilindros: 4, ciguenal: 'normal', diametroMm: 99.5, carreraMm: 79, compresion: 8.4, rpmCorte: 7000, aspiracion: 'turbo', presionBar: 1.2, turboTamano: 35, internos: 'forjados', tubosParejos: false, cruce: 'junto', escapeDiametroMm: 74, escapeLargoM: 2.8, silenciador: 20, petardeo: 85, masaCarroKg: 1450, marchas: [3.64, 2.24, 1.59, 1.14, 0.89, 0.71], relacionFinal: 3.9, cambioMs: 200 }),
  de('v2-moto', 'Dos cilindros a 45° en el mismo muñón: patatas, patatas.', { nombre: 'V2 de moto', cilindros: 2, anguloV: 45, ciguenal: 'normal', diametroMm: 100, carreraMm: 111, compresion: 10, rpmCorte: 5600, levaDuracionGrados: 238, levaAlzadaMm: 11.5, volanteKg: 12, escapeDiametroMm: 45, escapeLargoM: 0.9, silenciador: 10, cruce: 'separados', petardeo: 40, masaCarroKg: 390, radioRuedaM: 0.32, marchas: [3.34, 2.3, 1.72, 1.39, 1.19, 1], relacionFinal: 2.9, cambioMs: 220 }),
  de('v10', 'Diez cilindros a 18 000 rpm: el grito de las carreras de antes.', { nombre: 'V10 de carreras', cilindros: 10, anguloV: 72, ciguenal: 'normal', diametroMm: 96, carreraMm: 41.4, compresion: 13.5, internos: 'competicion', rpmCorte: 18500, levaDuracionGrados: 315, levaAlzadaMm: 14, volanteKg: 2, combustible: 'carrera', escapeDiametroMm: 60, escapeLargoM: 0.8, silenciador: 0, cruce: 'separados', petardeo: 50, masaCarroKg: 680, agarre: 1.7, radioRuedaM: 0.33, marchas: [2.9, 2.2, 1.8, 1.52, 1.32, 1.17, 1.05], relacionFinal: 5.6, cambioMs: 40 }),
  de('v8-compresor', 'V8 americano con compresor y levas bravas: tiembla en ralentí y silba al pisarlo.', { nombre: 'V8 con compresor', acople: 'convertidor', diametroMm: 103.9, carreraMm: 90.9, compresion: 9.5, internos: 'forjados', rpmCorte: 6600, levaDuracionGrados: 284, levaAlzadaMm: 14, levaSeparacionGrados: 108, aspiracion: 'compresor', presionBar: 0.8, combustible: 'premium', escapeDiametroMm: 76, silenciador: 10, cruce: 'h', petardeo: 50, masaCarroKg: 1950, marchas: [4.71, 3.14, 2.1, 1.67, 1.29, 1, 0.84, 0.67], relacionFinal: 2.62, cambioMs: 160, radioRuedaM: 0.36 }),
  de('diesel', 'Seis cilindros enormes de camión: golpea, empuja y gira despacio.', { nombre: 'Diésel de camión', disposicion: 'linea', cilindros: 6, ciguenal: 'normal', diametroMm: 137, carreraMm: 169, compresion: 17, internos: 'forjados', rpmCorte: 2300, levaDuracionGrados: 215, levaAlzadaMm: 14, volanteKg: 40, combustible: 'diesel', mezcla: 1.2, aspiracion: 'turbo', presionBar: 2, turboTamano: 30, escapeDiametroMm: 125, escapeLargoM: 4, silenciador: 35, cruce: 'junto', petardeo: 0, masaCarroKg: 5000, radioRuedaM: 0.5, marchas: [8, 5.6, 3.9, 2.7, 1.9, 1.35, 1, 0.78], relacionFinal: 3.4, cambioMs: 500 }),
  de('uno', 'Un solo cilindro: cada explosión se oye.', { nombre: 'Monocilíndrico', disposicion: 'linea', cilindros: 1, ciguenal: 'normal', diametroMm: 97, carreraMm: 60.8, compresion: 12, internos: 'forjados', rpmCorte: 10500, levaDuracionGrados: 280, volanteKg: 2, escapeDiametroMm: 45, escapeLargoM: 1, silenciador: 10, cruce: 'junto', petardeo: 70, masaCarroKg: 190, radioRuedaM: 0.33, marchas: [2.6, 1.9, 1.5, 1.2, 1], relacionFinal: 7.5, cambioMs: 120 }),
  de('radial', 'Nueve cilindros en estrella, como los aviones viejos.', { nombre: 'Estrella de avión', diferencial: 'abierto', disposicion: 'radial', cilindros: 9, ciguenal: 'normal', diametroMm: 155, carreraMm: 174, compresion: 6.5, rpmCorte: 2600, levaDuracionGrados: 230, volanteKg: 40, escapeDiametroMm: 90, escapeLargoM: 0.6, silenciador: 0, cruce: 'junto', petardeo: 40, combustible: 'carrera', masaCarroKg: 3000, radioRuedaM: 0.5, marchas: [6, 3.6, 2.2, 1.4, 1], relacionFinal: 2.4, cambioMs: 400 }),
  de('v24', 'Veinticuatro cilindros: dos V12 pegados. Más que golpes, un solo zumbido.', { nombre: 'V24', cilindros: 24, anguloV: 60, ciguenal: 'normal', diametroMm: 95, carreraMm: 80, compresion: 11, internos: 'forjados', rpmCorte: 8500, levaDuracionGrados: 280, levaAlzadaMm: 12, volanteKg: 16, toma: 'trompetas', escapeDiametroMm: 110, escapeLargoM: 1.4, silenciador: 5, cruce: 'x', combustible: 'carrera', masaCarroKg: 1900, agarre: 1.6, marchas: [2.9, 2.05, 1.55, 1.25, 1.02, 0.85], relacionFinal: 2.9, cambioMs: 80 }),
  de('canon', 'Un solo pistón de 250 mm. Se cuentan las explosiones.', { nombre: 'El cañón', disposicion: 'linea', cilindros: 1, ciguenal: 'normal', diametroMm: 250, carreraMm: 250, compresion: 8, valvulas: 2, material: 'hierro', internos: 'forjados', rpmCorte: 1900, levaDuracionGrados: 235, levaAlzadaMm: 24, volanteKg: 120, escapeDiametroMm: 140, escapeLargoM: 1.2, silenciador: 0, cruce: 'junto', petardeo: 80, masaCarroKg: 2200, radioRuedaM: 0.55, marchas: [5.5, 3.4, 2.1, 1.4, 1], relacionFinal: 2.2, cambioMs: 450 }),
  de('doble-estrella', 'Dieciocho cilindros en dos estrellas, una detrás de la otra.', { nombre: 'Doble estrella', disposicion: 'radial', cilindros: 18, ciguenal: 'normal', diametroMm: 146, carreraMm: 152, compresion: 6.7, valvulas: 2, rpmCorte: 2900, levaDuracionGrados: 235, levaAlzadaMm: 15, volanteKg: 40, aspiracion: 'compresor', compresorTipo: 'centrifugo', presionBar: 0.6, internos: 'forjados', escapeDiametroMm: 120, escapeLargoM: 0.6, silenciador: 0, cruce: 'junto', petardeo: 50, combustible: 'carrera', masaCarroKg: 5000, radioRuedaM: 0.5, marchas: [6, 3.6, 2.2, 1.4, 1], relacionFinal: 2.4, cambioMs: 400 }),
  de('rotativo', 'Sin pistones: dos rotores de tres puntas dan vueltas dentro de una carcasa. Zumba parejo y en ralentí hace brap, brap.', { nombre: 'Rotativo de dos', disposicion: 'rotativo', cilindros: 2, ciguenal: 'normal', diametroMm: 210, carreraMm: 80, compresion: 10, rpmCorte: 9000, levaDuracionGrados: 288, levaSeparacionGrados: 110, internos: 'forjados', volanteKg: 5, escapeDiametroMm: 70, escapeLargoM: 2, silenciador: 10, cruce: 'junto', petardeo: 90, masaCarroKg: 1250, marchas: [3.48, 2.02, 1.39, 1, 0.76], relacionFinal: 4.3, cambioMs: 180 }),
  de('cuatro-rotores', 'Cuatro rotores con los puertos en la carcasa: aúlla como nada más.', { nombre: 'Cuatro rotores', disposicion: 'rotativo', cilindros: 4, ciguenal: 'normal', diametroMm: 210, carreraMm: 80, compresion: 10, rpmCorte: 9500, levaDuracionGrados: 318, levaSeparacionGrados: 108, internos: 'competicion', toma: 'trompetas', volanteKg: 4, combustible: 'carrera', escapeDiametroMm: 95, escapeLargoM: 1.2, silenciador: 0, cruce: 'junto', petardeo: 80, masaCarroKg: 830, agarre: 1.8, marchas: [2.75, 1.9, 1.45, 1.17, 0.98], relacionFinal: 3.6, cambioMs: 60 }),
  de('dos-tiempos', 'Un dos tiempos de 250: flojo abajo, y de pronto la patada.', { nombre: 'Dos tiempos', disposicion: 'linea', ciclo: 'dos', cilindros: 1, ciguenal: 'normal', diametroMm: 66.4, carreraMm: 72, compresion: 9, internos: 'forjados', rpmCorte: 9600, levaDuracionGrados: 285, volanteKg: 2, escapeDiametroMm: 40, escapeLargoM: 0.9, silenciador: 10, cruce: 'junto', petardeo: 40, masaCarroKg: 180, radioRuedaM: 0.33, marchas: [2.74, 2.24, 1.82, 1.47, 1.26], relacionFinal: 7.5, cambioMs: 120 }),
  de('tres-dos-tiempos', 'Tres cilindros de dos tiempos con humo azul: un enjambre.', { nombre: 'Tres de dos tiempos', disposicion: 'linea', ciclo: 'dos', cilindros: 3, ciguenal: 'normal', diametroMm: 71, carreraMm: 63, compresion: 8.5, rpmCorte: 8000, levaDuracionGrados: 240, volanteKg: 4, escapeDiametroMm: 52, escapeLargoM: 1.05, silenciador: 5, cruce: 'junto', petardeo: 40, masaCarroKg: 280, radioRuedaM: 0.32, marchas: [2.8, 1.85, 1.38, 1.1, 0.93], relacionFinal: 5.6, cambioMs: 160 }),
  de('w16', 'Dos V angostas en el mismo cigüeñal, y cuatro turbos.', { nombre: 'W16 de cuatro turbos', disposicion: 'w', cilindros: 16, anguloV: 90, ciguenal: 'normal', diametroMm: 86, carreraMm: 86, compresion: 9, internos: 'forjados', rpmCorte: 6800, levaDuracionGrados: 246, levaAlzadaMm: 10, volanteKg: 14, combustible: 'carrera', aspiracion: 'turbo', presionBar: 1.3, turbos: 4, turboTamano: 35, escapeDiametroMm: 95, escapeLargoM: 2.4, silenciador: 25, cruce: 'x', petardeo: 60, masaCarroKg: 1990, agarre: 1.8, marchas: [3.2, 2.1, 1.55, 1.18, 0.95, 0.78, 0.64], relacionFinal: 3.3, cambioMs: 90, radioRuedaM: 0.355 }),
  de('h16', 'Dos ocho planos, uno sobre otro, con sus cigüeñales unidos por engranes. Chilla y rechina.', { nombre: 'H16 de carreras', disposicion: 'h', cilindros: 16, ciguenal: 'normal', diametroMm: 69.8, carreraMm: 48.9, compresion: 11.5, valvulas: 2, internos: 'competicion', rpmCorte: 10500, levaDuracionGrados: 266, levaAlzadaMm: 5.8, volanteKg: 4, combustible: 'carrera', toma: 'trompetas', escapeDiametroMm: 62, escapeLargoM: 0.9, silenciador: 0, cruce: 'separados', petardeo: 50, masaCarroKg: 700, agarre: 1.6, radioRuedaM: 0.33, marchas: [2.9, 2.2, 1.8, 1.5, 1.28, 1.1], relacionFinal: 4.3, cambioMs: 60 }),
  de('x24', 'Cuatro bancos de seis alrededor de un solo cigüeñal, como un avión de guerra. Cada muñón carga cuatro bielas.', { nombre: 'X24 de avión', disposicion: 'x', cilindros: 24, anguloV: 90, ciguenal: 'normal', diametroMm: 135, carreraMm: 135, compresion: 7, valvulas: 4, internos: 'forjados', rpmCorte: 3300, levaDuracionGrados: 234, levaAlzadaMm: 14, volanteKg: 50, combustible: 'carrera', aspiracion: 'compresor', compresorTipo: 'centrifugo', presionBar: 0.6, escapeDiametroMm: 150, escapeLargoM: 0.9, silenciador: 0, cruce: 'separados', petardeo: 50, masaCarroKg: 5000, radioRuedaM: 0.5, marchas: [6, 3.6, 2.2, 1.4, 1], relacionFinal: 2.4, cambioMs: 400 }),
  de('opuestos', 'Doce pistones en seis cilindros, unos contra otros, sin culata ni válvulas. Un diésel que explota en cada vuelta.', { nombre: 'Pistones opuestos', disposicion: 'opuestos', ciclo: 'cuatro', cilindros: 6, ciguenal: 'normal', diametroMm: 105, carreraMm: 160, compresion: 17, internos: 'forjados', rpmCorte: 2500, levaDuracionGrados: 242, volanteKg: 40, combustible: 'diesel', mezcla: 1.2, escapeDiametroMm: 120, escapeLargoM: 1.6, silenciador: 10, cruce: 'junto', petardeo: 0, masaCarroKg: 3000, radioRuedaM: 0.5, marchas: [6, 3.6, 2.2, 1.4, 1], relacionFinal: 2.4, cambioMs: 400 }),
  de('triangulo', 'Treinta y seis pistones en dieciocho cilindros, y tres cigüeñales en las esquinas de un triángulo. De locomotoras y lanchas rápidas: no ruge, zumba.', { nombre: 'Triángulo de locomotora', disposicion: 'triangulo', cilindros: 18, ciguenal: 'normal', diametroMm: 130.2, carreraMm: 184.2, compresion: 17.5, internos: 'forjados', rpmCorte: 2000, levaDuracionGrados: 224, volanteKg: 80, combustible: 'diesel', mezcla: 1.2, escapeDiametroMm: 180, escapeLargoM: 1, silenciador: 0, cruce: 'junto', petardeo: 0, masaCarroKg: 5000, radioRuedaM: 0.5, marchas: [6, 3.6, 2.2, 1.4, 1], relacionFinal: 2.4, cambioMs: 400 }),
  de('triangulo-chico', 'El mismo triángulo, del tamaño de un carro: nueve cilindros que explotan en cada vuelta. A 9000 rpm son 1350 golpes por segundo.', { nombre: 'Triángulo de bolsillo', disposicion: 'triangulo', cilindros: 9, ciguenal: 'normal', diametroMm: 54, carreraMm: 46, compresion: 10.5, internos: 'competicion', rpmCorte: 9000, levaDuracionGrados: 262, volanteKg: 4, combustible: 'carrera', aspiracion: 'compresor', compresorTipo: 'centrifugo', presionBar: 0.6, escapeDiametroMm: 90, escapeLargoM: 0.9, silenciador: 0, cruce: 'junto', petardeo: 70, masaCarroKg: 950, agarre: 1.7, marchas: [2.9, 2.1, 1.65, 1.35, 1.14, 0.98], relacionFinal: 4.1, cambioMs: 60 }),
  de('giratoria', 'El motor de los primeros aviones: el cigüeñal va atornillado y lo que da vueltas es todo lo demás. Sin acelerador: va a fondo, o se le quita la chispa.', { nombre: 'Estrella giratoria', disposicion: 'radial', giraEntera: true, cilindros: 9, ciguenal: 'normal', diametroMm: 112, carreraMm: 170, compresion: 5, valvulas: 2, mando: 'varillas', resortes: 'simples', material: 'hierro', rpmCorte: 1400, levaDuracionGrados: 236, levaAlzadaMm: 9, combustible: 'regular', escapeDiametroMm: 100, escapeLargoM: 0.3, silenciador: 0, cruce: 'junto', petardeo: 20, masaCarroKg: 700, radioRuedaM: 0.38, agarre: 0.9, marchas: [3.2, 1.9, 1.3, 1], relacionFinal: 1.9, cambioMs: 350, diferencial: 'abierto' }),
  de('leva-doble', 'Un cuatro chico con dos levas en una: a 6200 despierta y grita hasta 9000.', { nombre: 'Cuatro de dos levas', disposicion: 'linea', cilindros: 4, ciguenal: 'normal', diametroMm: 87, carreraMm: 84, compresion: 11.7, internos: 'forjados', rpmCorte: 9000, levaDuracionGrados: 222, levaAlzadaMm: 7.4, levaDoble: true, levaCambioRpm: 6200, levaAltaGrados: 296, levaAltaMm: 13, volanteKg: 4, toma: 'deportivo', escapeDiametroMm: 76, escapeLargoM: 1.7, silenciador: 15, cruce: 'junto', petardeo: 50, masaCarroKg: 1270, marchas: [3.13, 2.05, 1.48, 1.16, 0.97, 0.81], relacionFinal: 4.1, cambioMs: 160 }),
  de('doble-soplo', 'Un cuatro de rally: el compresor empuja abajo, el turbo arriba, y al soltar el gas no se calla.', { nombre: 'Cuatro de doble soplado', disposicion: 'linea', cilindros: 4, ciguenal: 'normal', diametroMm: 88.5, carreraMm: 71.5, compresion: 7.5, internos: 'competicion', rpmCorte: 8400, levaDuracionGrados: 254, volanteKg: 4, combustible: 'carrera', aspiracion: 'doble', compresorTipo: 'lobulos', presionBar: 2.1, turboTamano: 70, antilag: true, salidaLanzada: true, escapeDiametroMm: 80, escapeLargoM: 1.6, silenciador: 5, cruce: 'junto', petardeo: 100, masaCarroKg: 960, agarre: 1.6, marchas: [3.5, 2.23, 1.6, 1.24, 1], relacionFinal: 4.4, cambioMs: 90 }),
  de('dormilon', 'Un V8 grande de camioneta: suelta el gas y la mitad se duerme. Písalo y despiertan los ocho.', { nombre: 'V8 dormilón', diametroMm: 103.3, carreraMm: 92, compresion: 10.8, valvulas: 2, orden: [1, 3, 7, 2, 6, 5, 4, 8], descansa: true, rpmCorte: 6200, levaDuracionGrados: 252, levaAlzadaMm: 13, levaSeparacionGrados: 114, volanteKg: 14, combustible: 'regular', acople: 'convertidor', escapeDiametroMm: 70, escapeLargoM: 3.2, silenciador: 25, cruce: 'h', petardeo: 25, masaCarroKg: 2300, radioRuedaM: 0.4, marchas: [4.7, 2.99, 2.15, 1.77, 1.52, 1.27, 1, 0.85, 0.69], relacionFinal: 3.23, cambioMs: 200 }),
  de('cuatro-electrico', 'Dos litros con un turbo enorme y un motor eléctrico pegado al cigüeñal: el eléctrico empuja mientras el turbo despierta.', { nombre: 'Cuatro turbo eléctrico', disposicion: 'linea', cilindros: 4, ciguenal: 'normal', diametroMm: 83, carreraMm: 92, compresion: 9, internos: 'forjados', rpmCorte: 7000, levaDuracionGrados: 248, levaAlzadaMm: 10.5, volanteKg: 6, combustible: 'carrera', aspiracion: 'turbo', presionBar: 2.3, turboTamano: 60, electricoKw: 150, electricoNm: 320, bateriaKwh: 4.8, ayuda: 'empuja', recupera: 45, escapeDiametroMm: 80, escapeLargoM: 2.6, silenciador: 20, cruce: 'junto', petardeo: 80, masaCarroKg: 2020, agarre: 1.35, radioRuedaM: 0.345, marchas: [5.35, 3.24, 2.25, 1.64, 1.21, 1, 0.86, 0.72, 0.6], relacionFinal: 3.06, cambioMs: 100 }),
  de('v6-hibrido', 'Un V6 de 1,6 litros a 12 000 rpm con turbo, y un motor eléctrico que se carga en cada frenada.', { nombre: 'V6 híbrido de carreras', cilindros: 6, anguloV: 90, ciguenal: 'normal', diametroMm: 80, carreraMm: 53, compresion: 9, internos: 'competicion', rpmCorte: 12500, levaDuracionGrados: 285, levaAlzadaMm: 11, volanteKg: 2, combustible: 'carrera', aspiracion: 'turbo', presionBar: 3.6, turboTamano: 50, electricoKw: 120, electricoNm: 200, bateriaKwh: 1.1, ayuda: 'empuja', recupera: 60, escapeDiametroMm: 75, escapeLargoM: 1, silenciador: 0, cruce: 'junto', petardeo: 70, masaCarroKg: 780, agarre: 2, radioRuedaM: 0.36, marchas: [3.2, 2.45, 1.98, 1.65, 1.4, 1.21, 1.06, 0.94], relacionFinal: 4.2, cambioMs: 40, engranes: 'rectos' }),
  de('disfrazado', 'Suena a cortadora de pasto y empuja como un V8: un solo cilindro de 125 y trescientos kilovatios escondidos.', { nombre: 'El disfrazado', disposicion: 'linea', cilindros: 1, ciguenal: 'normal', diametroMm: 54, carreraMm: 54, compresion: 11, internos: 'forjados', rpmCorte: 9000, levaDuracionGrados: 262, levaAlzadaMm: 8, volanteKg: 5, electricoKw: 300, electricoNm: 800, bateriaKwh: 5, ayuda: 'empuja', recupera: 70, escapeDiametroMm: 32, escapeLargoM: 0.8, silenciador: 10, cruce: 'junto', petardeo: 60, masaCarroKg: 1100, agarre: 1.8, marchas: [2.6, 1.7, 1.2, 0.9, 0.7], relacionFinal: 3.4, cambioMs: 100 }),
  de('v2-sin-resortes', 'Dos pistones enormes a 90° y válvulas que una segunda leva cierra a la fuerza. Truena y castañetea.', { nombre: 'V2 sin resortes', cilindros: 2, anguloV: 90, ciguenal: 'normal', diametroMm: 116, carreraMm: 60.8, compresion: 12.6, internos: 'forjados', rpmCorte: 11000, levaDuracionGrados: 262, levaAlzadaMm: 14.5, valvulaMaterial: 'titanio', resortes: 'sin', volanteKg: 2.5, combustible: 'carrera', toma: 'trompetas', escapeDiametroMm: 80, escapeLargoM: 1.2, silenciador: 10, cruce: 'junto', petardeo: 70, masaCarroKg: 270, agarre: 1.3, radioRuedaM: 0.32, marchas: [2.47, 1.88, 1.52, 1.27, 1.1, 0.98], relacionFinal: 4.6, cambioMs: 60 }),
  de('v8-ovalo', 'La receta de los abuelos llevada al límite: una sola leva en el bloque, varillas, dos válvulas por cilindro y 9500 rpm.', { nombre: 'V8 de óvalo', diametroMm: 106.3, carreraMm: 82.5, compresion: 12.5, valvulas: 2, valvulaPct: 106, internos: 'competicion', rpmCorte: 9500, toma: 'trompetas', levaDuracionGrados: 298, levaAlzadaMm: 18.5, levaSeparacionGrados: 108, valvulaMaterial: 'titanio', resortes: 'dobles', mando: 'varillas', volanteKg: 5, combustible: 'carrera', escapeDiametroMm: 125, escapeLargoM: 1.6, silenciador: 0, cruce: 'x', petardeo: 60, masaCarroKg: 1560, agarre: 1.5, radioRuedaM: 0.355, marchas: [2.2, 1.64, 1.28, 1], relacionFinal: 3.9, cambioMs: 120, salidaLanzada: true }),
  de('sin-levas', 'Un 1,6 turbo sin árbol de levas: la computadora abre cada válvula con aire, cuando quiere. Fuerza desde el ralentí.', { nombre: 'Cuatro sin levas', disposicion: 'linea', cilindros: 4, ciguenal: 'normal', diametroMm: 79.7, carreraMm: 80, compresion: 8.8, internos: 'forjados', rpmCorte: 6200, mando: 'sueltas', aspiracion: 'turbo', presionBar: 1.2, turboTamano: 25, volanteKg: 5, escapeDiametroMm: 60, escapeLargoM: 2.8, silenciador: 30, cruce: 'junto', petardeo: 40, masaCarroKg: 1350, marchas: [3.6, 2.1, 1.45, 1.1, 0.88, 0.72], relacionFinal: 3.9, cambioMs: 120 }),
  de('dragster', 'Un V8 de nitrometano con un compresor del tamaño de un motor. Salida a fondo y agárrate.', { nombre: 'V8 de arrancones', diametroMm: 106.4, carreraMm: 114.3, compresion: 6.5, valvulas: 2, internos: 'competicion', rpmCorte: 8000, levaDuracionGrados: 285, levaAlzadaMm: 18, combustible: 'nitro', aspiracion: 'compresor', compresorTipo: 'lobulos', presionBar: 3.5, intercooler: false, escapeDiametroMm: 115, escapeLargoM: 0.6, silenciador: 0, cruce: 'separados', petardeo: 100, llamas: true, volanteKg: 14, masaCarroKg: 1050, agarre: 4.5, radioRuedaM: 0.46, marchas: [2.2, 1.45, 1], relacionFinal: 3.2, cambioMs: 60, engranes: 'rectos', salidaLanzada: true }),
  de('locura', 'V16 con cuatro turbos y nitrometano. Algo va a pasar.', { nombre: 'Locura V16', cilindros: 16, anguloV: 45, ciguenal: 'normal', diametroMm: 110, carreraMm: 95, compresion: 7, internos: 'competicion', rpmCorte: 9000, levaDuracionGrados: 295, levaAlzadaMm: 15, combustible: 'nitro', aspiracion: 'turbo', presionBar: 3, turbos: 4, turboTamano: 70, escapeDiametroMm: 120, escapeLargoM: 0.7, silenciador: 0, cruce: 'separados', petardeo: 100, volanteKg: 14, masaCarroKg: 1100, agarre: 4, marchas: [3, 2, 1.5, 1.15, 0.9, 0.7], relacionFinal: 3 }),
];

/** La reversa, contra la primera: casi igual de corta. */
const REVERSA = 0.95;
/** Lo que reduce una marcha de la caja; −1 es la reversa, que llevan todas. */
export const relacionDe = (c: Pick<ConfigMotor, 'marchas'>, marcha: number): number => (marcha < 0 ? c.marchas[0]! * REVERSA : c.marchas[marcha - 1]!);
export const motorBase = (): ConfigMotor => copiar(DE_FABRICA[0]!.config);
export const copiar = (c: ConfigMotor): ConfigMotor => ({ ...c, marchas: [...c.marchas], orden: [...c.orden], duermen: [...c.duermen] });

const acotar = (v: number, r: Rango) => Math.min(r.max, Math.max(r.min, v));

/** ¿Cabe este cigüeñal en este motor? El cruzado solo cambia algo en un V8, y en un dos o un cuatro en línea. En una H son dos cigüeñales: con él, explotan a la par. */
export function admiteCruzado(c: Pick<ConfigMotor, 'disposicion' | 'cilindros'>): boolean {
  return c.disposicion === 'h' || (c.disposicion === 'v' && c.cilindros === 8) || (c.disposicion === 'linea' && (c.cilindros === 2 || c.cilindros === 4));
}

/** La estrella de los primeros aviones: da vueltas ella y el cigüeñal queda quieto. Traga por el cigüeñal hueco, no lleva volante (es el volante) y se maneja quitando y poniendo la chispa. */
export const esGiratoria = (c: Pick<ConfigMotor, 'disposicion'> & Partial<Pick<ConfigMotor, 'giraEntera'>>): boolean => c.disposicion === 'radial' && c.giraEntera === true;
export const esRotativo = (c: Pick<ConfigMotor, 'disposicion'>): boolean => c.disposicion === 'rotativo';
/** Tres filas de cilindros de pistones opuestos que cierran un triángulo, con un cigüeñal en cada esquina: cada uno mueve pistones de las dos filas que se juntan ahí. */
export const esTriangulo = (c: Pick<ConfigMotor, 'disposicion'>): boolean => c.disposicion === 'triangulo';
/** Dos pistones por cilindro, que se acercan y se alejan: no hay culata. Siempre es de dos tiempos y un soplador barre el cilindro de punta a punta. */
export const esOpuesto = (c: Pick<ConfigMotor, 'disposicion'>): boolean => c.disposicion === 'opuestos' || esTriangulo(c);
/** Lo que se adelanta el pistón que destapa el escape. En un triángulo no se escoge: para que las tres esquinas cierren con un cigüeñal girando al revés, salen 20° justos. */
export const adelantoDe = (c: Pick<ConfigMotor, 'disposicion' | 'adelantoGrados'>): number => (esTriangulo(c) ? 20 : c.adelantoGrados);
/** Dos cigüeñales, o tres, unidos por engranes a un eje de salida en el medio. */
export const dosCiguenales = (c: Pick<ConfigMotor, 'disposicion'>): boolean => c.disposicion === 'h' || esOpuesto(c);
export const esDosTiempos = (c: Pick<ConfigMotor, 'disposicion' | 'ciclo'>): boolean => esOpuesto(c) || deCarter(c);
/** El dos tiempos chico: la mezcla entra por el cárter, con su aceite, y el tubo de escape afinado la devuelve al cilindro. */
export const deCarter = (c: Pick<ConfigMotor, 'disposicion' | 'ciclo'>): boolean => c.ciclo === 'dos' && admiteDosTiempos(c.disposicion);
export const admiteDosTiempos = (d: Disposicion): boolean => d === 'linea' || d === 'v' || d === 'boxer';
/** Los rotativos y los de dos tiempos respiran por puertos que tapa el rotor o el pistón: no llevan válvulas ni levas. */
export const llevaValvulas = (c: Pick<ConfigMotor, 'disposicion' | 'ciclo'>): boolean => !esRotativo(c) && !esDosTiempos(c);

export const llevaTurbo = (c: Pick<ConfigMotor, 'aspiracion'>): boolean => c.aspiracion === 'turbo' || c.aspiracion === 'doble';
export const llevaCompresor = (c: Pick<ConfigMotor, 'aspiracion'>): boolean => c.aspiracion === 'compresor' || c.aspiracion === 'doble';
/** El anti-lag atrasa la chispa: un diésel no tiene. */
export const admiteAntilag = (c: Pick<ConfigMotor, 'aspiracion' | 'combustible'>): boolean => llevaTurbo(c) && c.combustible !== 'diesel';

/** Con dos cilindros no hay qué ordenar; en estrella todos cuelgan del mismo muñón y en triángulo cada muñón es de dos filas: el orden sale solo. */
export const admiteOrden = (c: Pick<ConfigMotor, 'disposicion' | 'cilindros' | 'ciguenal'>): boolean => c.cilindros >= 3 && c.disposicion !== 'radial' && !esTriangulo(c) && c.ciguenal !== 'juntos';
/** Para descansar, un cilindro tiene que cerrar sus válvulas; y con menos de cuatro no queda quien empuje. Una estrella giratoria va a fondo o sin chispa: no hay «poco gas» en que descansar. */
export const admiteDescanso = (c: Pick<ConfigMotor, 'disposicion' | 'ciclo' | 'cilindros'> & Partial<Pick<ConfigMotor, 'giraEntera'>>): boolean => llevaValvulas(c) && c.cilindros >= 4 && !esGiratoria(c);
/** Cilindros que sí queman. */
export const despiertos = (c: Pick<ConfigMotor, 'cilindros' | 'duermen'>): number => c.cilindros - c.duermen.length;

/** El número de cilindros más cercano que admite la disposición: par en V y bóxer, de cuatro en cuatro en X y en H, de tres en tres en triángulo, impar de 3 a 9 en estrella, y 14 o 18 con dos estrellas. */
export function cilindrosPosibles(d: Disposicion, ciclo: Ciclo = 'cuatro'): number[] {
  // En dos tiempos cada cilindro da el doble de golpes: caben la mitad.
  if (ciclo === 'dos' && admiteDosTiempos(d)) return cilindrosPosibles(d).filter((n) => n <= CILINDROS_MAX / 2);
  if (d === 'w') return [8, 12, 16];
  if (d === 'x' || d === 'h') return [8, 12, 16, 24];
  if (d === 'triangulo') return [3, 6, 9, 12, 18, 24];
  if (d === 'opuestos') return [1, 2, 3, 4, 5, 6, 8, 10, 12];
  if (d === 'rotativo') return [1, 2, 3, 4, 6];
  if (d === 'linea') return [1, 2, 3, 4, 5, 6, 8, 10, 12];
  if (d === 'v') return [2, 4, 6, 8, 10, 12, 16, 20, 24];
  if (d === 'boxer') return [2, 4, 6, 8, 12, 16];
  return [3, 5, 7, 9, 14, 18];
}

const VALVULAS_DE_SERIE: Pick<ConfigMotor, 'valvulaPct' | 'valvulaMaterial' | 'resortes' | 'mando' | 'levaVariable'> = { valvulaPct: 100, valvulaMaterial: 'acero', resortes: 'medida', mando: 'cabeza', levaVariable: 'fija' };

const LISTAS = {
  disposicion: ['linea', 'v', 'w', 'x', 'h', 'boxer', 'radial', 'opuestos', 'triangulo', 'rotativo'],
  ciclo: ['cuatro', 'dos'],
  ciguenal: ['normal', 'cruzado', 'juntos'],
  combustible: Object.keys(COMBUSTIBLES),
  aspiracion: ['natural', 'turbo', 'compresor', 'doble'],
  compresorTipo: ['lobulos', 'tornillo', 'centrifugo'],
  cruce: ['separados', 'h', 'x', 'junto'],
  internos: Object.keys(INTERNOS),
  toma: ['serie', 'deportivo', 'trompetas'],
  ayuda: ['rellena', 'empuja'],
  valvulaMaterial: ['acero', 'sodio', 'titanio'],
  resortes: ['medida', 'simples', 'dobles', 'aire', 'sin'],
  mando: ['cabeza', 'varillas', 'sueltas'],
  levaVariable: ['fija', 'admision', 'ambas'],
  material: ['hierro', 'aluminio', 'titanio'],
  engranes: ['helicoidales', 'rectos'],
  acople: ['embrague', 'convertidor'],
  cardanMaterial: ['acero', 'aluminio', 'carbono'],
  diferencial: ['abierto', 'autoblocante', 'bloqueado'],
  traccion: ['atras', 'cuatro'],
} as const;

/** Deja un motor (o lo que venga de un archivo) dentro de sus topes; lo que falta o está mal escrito toma el valor del motor base. */
export function normalizar(entrada: unknown): ConfigMotor {
  const e = (entrada && typeof entrada === 'object' ? entrada : {}) as Record<string, unknown>;
  const s = motorBase();
  const r = s as unknown as Record<string, unknown>;
  for (const k of Object.keys(RANGOS) as ClaveNumero[]) {
    const v = e[k];
    if (typeof v === 'number' && Number.isFinite(v)) r[k] = acotar(v, RANGOS[k]);
  }
  for (const k of Object.keys(LISTAS) as (keyof typeof LISTAS)[]) {
    if ((LISTAS[k] as readonly unknown[]).includes(e[k])) r[k] = e[k];
  }
  for (const k of ['munonesPartidos', 'intercooler', 'tubosParejos', 'irrompible', 'convertidorBloqueo', 'llamas', 'limitador', 'levaDoble', 'antilag', 'salidaLanzada', 'descansa', 'giraEntera'] as const) if (typeof e[k] === 'boolean') r[k] = e[k];
  if (typeof e.nombre === 'string' && e.nombre.trim()) s.nombre = e.nombre.trim().slice(0, 40);
  if (typeof e.nombreCaja === 'string' && e.nombreCaja.trim()) s.nombreCaja = e.nombreCaja.trim().slice(0, 40);
  if (Array.isArray(e.marchas)) {
    const m = e.marchas.filter((x): x is number => typeof x === 'number' && Number.isFinite(x)).slice(0, MARCHAS_MAX);
    if (m.length) s.marchas = m.map((x) => acotar(x, RANGO_MARCHA));
  }
  if (!admiteDosTiempos(s.disposicion)) s.ciclo = 'cuatro';
  if (s.disposicion !== 'radial') s.giraEntera = false;
  // La mezcla le entra por el cigüeñal hueco: no hay dónde ponerle un turbo ni un compresor.
  // Ni un escape: cada cilindro sopla por su boca, dando vueltas.
  if (esGiratoria(s)) Object.assign(s, { aspiracion: 'natural', silenciador: 0, escapeLargoM: RANGOS.escapeLargoM.min, tubosParejos: true });
  if (!llevaValvulas(s)) {
    Object.assign(s, { levaDoble: false, ...VALVULAS_DE_SERIE });
    // Barrido con soplador y sin mezcla en el cárter, el de pistones opuestos sí puede ser diésel.
    if (s.combustible === 'diesel' && !esOpuesto(s)) s.combustible = 'regular';
    if (esRotativo(s) || esTriangulo(s) || s.ciguenal === 'cruzado') s.ciguenal = 'normal';
  }
  // Sin árbol de levas no hay nada que doblar, adelantar ni devolver con un resorte.
  if (s.mando === 'sueltas') Object.assign(s, { levaDoble: false, levaVariable: 'fija', resortes: 'medida' });
  if (!admiteAntilag(s)) s.antilag = false;
  const posibles = cilindrosPosibles(s.disposicion, s.ciclo);
  s.cilindros = posibles.reduce((a, b) => (Math.abs(b - s.cilindros) < Math.abs(a - s.cilindros) ? b : a));
  s.turbos = Math.round(s.turbos);
  s.valvulas = Math.round(s.valvulas);
  s.embragueDiscos = Math.round(s.embragueDiscos);
  if (s.ciguenal === 'cruzado' && !admiteCruzado(s)) s.ciguenal = 'normal';
  const enteros = (v: unknown) => [...new Set(Array.isArray(v) ? v.filter((x): x is number => Number.isInteger(x) && x >= 1 && x <= s.cilindros) : [])];
  const orden = enteros(e.orden);
  s.orden = admiteOrden(s) && orden.length === s.cilindros ? orden : [];
  // Uno, por lo menos, tiene que empujar.
  s.duermen = enteros(e.duermen).sort((a, b) => a - b).slice(0, s.cilindros - 1);
  if (!admiteDescanso(s)) s.descansa = false;
  // Una sola fila de cilindros tiene un solo colector: no hay nada que cruzar.
  if (s.disposicion === 'linea' || s.disposicion === 'radial' || esOpuesto(s) || esRotativo(s)) s.cruce = 'junto';
  // Un motor guardado antes de que la transmisión fuera una pieza: se le pone una que lo aguante.
  return 'nombre' in e && !('engraneTamanoMm' in e) ? { ...conCajaALaMedida(s), nombreCaja: 'La de este motor' } : s;
}
