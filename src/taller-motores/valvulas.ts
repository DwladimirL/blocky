// Taller de motores (F21) · las válvulas: qué tan grandes son, cuánto pesan, qué las cierra y quién las abre. De ahí salen las vueltas en que flotan, lo que cuesta moverlas y
// dónde respira mejor el motor. Puro. Los datos son órdenes de magnitud usuales de cada tipo, no de un fabricante.
import { llevaValvulas, type ConfigMotor } from './modelo';

/** `medida`: de acero, escogidos para aguantar justo hasta el corte. `aire`: gas a presión en vez de resorte. `sin`: una segunda leva las cierra a la fuerza. */
export type Resortes = 'medida' | 'simples' | 'dobles' | 'aire' | 'sin';
export type MaterialValvula = 'acero' | 'sodio' | 'titanio';
/** Dónde va el árbol de levas: en la cabeza, sobre las válvulas; abajo, en el bloque, y empuja por varillas; o no hay, y a cada válvula la mueve su propio actuador de aire. */
export type Mando = 'cabeza' | 'varillas' | 'sueltas';
/** Qué árboles se adelantan y se atrasan solos según las vueltas. */
export type LevaVariable = 'fija' | 'admision' | 'ambas';

/** `aprieta`: fuerza que alcanza abierta, por mm² de válvula, en N. */
export const RESORTES: Record<Resortes, { nombre: string; aprieta: number; nota: string }> = {
  medida: { nombre: 'A la medida', aprieta: 0, nota: 'El taller escoge los que aguantan hasta el corte, con 10 % de margen.' },
  simples: { nombre: 'De calle', aprieta: 0.75, nota: 'Un resorte por válvula: suaves y casi no roban fuerza, pero se rinden pronto.' },
  dobles: { nombre: 'Dobles', aprieta: 2, nota: 'Uno dentro del otro, de carreras: aguantan muchas más vueltas y rozan más.' },
  aire: { nombre: 'De aire', aprieta: 3.4, nota: 'Gas a presión en vez de acero: ni se cansa ni rebota. Los de las carreras a 18 000 rpm.' },
  sin: { nombre: 'Sin resorte', aprieta: 4.2, nota: 'Una segunda leva las cierra a la fuerza: no flotan, y se oyen castañetear.' },
};

/** `pesa`: contra una de acero macizo. `enfria`: puntos de compresión que gana antes de cascabelear. */
export const MATERIALES_VALVULA: Record<MaterialValvula, { nombre: string; pesa: number; enfria: number; nota: string }> = {
  acero: { nombre: 'Acero', pesa: 1, enfria: 0, nota: 'Las de siempre.' },
  sodio: { nombre: 'Huecas con sodio', pesa: 0.9, enfria: 0.4, nota: 'El sodio se derrite adentro y se lleva el calor: cascabelea un poco menos.' },
  titanio: { nombre: 'Titanio', pesa: 0.6, enfria: 0, nota: 'Pesan 40 % menos: flotan más arriba.' },
};

/** `suma`: lo que se mueve con la válvula (taza, retén, balancín, varilla), en veces lo que pesa una de acero. */
export const MANDOS: Record<Mando, { nombre: string; suma: number; nota: string }> = {
  cabeza: { nombre: 'Arriba', suma: 0.9, nota: 'El árbol de levas va sobre las válvulas: casi no hay piezas entre los dos.' },
  varillas: { nombre: 'Abajo, con varillas', suma: 2.4, nota: 'Un árbol en el bloque empuja varillas y balancines: motor más bajo y ligero, pero mueve más peso y flota antes. Se oye el tic tic.' },
  sueltas: { nombre: 'Sin levas', suma: 0.9, nota: 'A cada válvula la abre un pistón de aire cuando la computadora quiere: escoge duración y alzada en cada vuelta. Gasta un poco de fuerza en comprimir el aire.' },
};

export const VARIABLES: Record<LevaVariable, { nombre: string; baja: number; sube: number; quita: number; turbo: number; nota: string }> = {
  fija: { nombre: 'Fijas', baja: 1, sube: 1, quita: 0, turbo: 1, nota: 'Abren siempre en el mismo punto: respira bien en unas vueltas y regular en las demás.' },
  admision: { nombre: 'Se adelanta la admisión', baja: 0.8, sube: 1.04, quita: 18, turbo: 0.94, nota: 'La leva de admisión se adelanta y se atrasa sola: más fuerza abajo y ralentí más parejo.' },
  ambas: { nombre: 'Se adelantan las dos', baja: 0.68, sube: 1.08, quita: 30, turbo: 0.88, nota: 'Admisión y escape, cada una por su cuenta: fuerza casi pareja, y al turbo lo despierta antes.' },
};

/** Diámetro de una válvula de admisión y una de escape contra el del pistón, con 2, 3, 4 y 5 por cilindro: lo que cabe en una cabeza real. */
const CABEN: readonly (readonly [number, number])[] = [
  [0.5, 0.425],
  [0.37, 0.43],
  [0.385, 0.33],
  [0.32, 0.345],
];
type Mide = Pick<ConfigMotor, 'valvulas' | 'diametroMm' | 'valvulaPct'>;
export const valvulaMm = (c: Mide): { admision: number; escape: number } => {
  const [a, e] = CABEN[c.valvulas - 2]!;
  return { admision: (a * c.diametroMm * c.valvulaPct) / 100, escape: (e * c.diametroMm * c.valvulaPct) / 100 };
};
const areaMm2 = (c: Mide) => (Math.PI / 4) * valvulaMm(c).admision ** 2;
/** Una de acero de 51 mm pesa unos 113 g; crece un poco menos que con el cubo porque el vástago no engorda igual. */
const deAceroG = (mm: number) => 113 * (mm / 51) ** 2.5;
/** Lo que pesa una válvula de admisión, sola, en gramos. */
export const valvulaG = (c: ConfigMotor) => deAceroG(valvulaMm(c).admision) * MATERIALES_VALVULA[c.valvulaMaterial].pesa;
const mueveKg = (c: ConfigMotor) => (valvulaG(c) + deAceroG(valvulaMm(c).admision) * MANDOS[c.mando].suma * (c.valvulaMaterial === 'titanio' ? 0.75 : 1)) / 1000;

/** Los resortes hechos a la medida llegan al corte con este margen. */
export const MARGEN = 1.1;
export const sinLevas = (c: Pick<ConfigMotor, 'mando'>) => c.mando === 'sueltas';
/** La leva más brava que lleva: la que manda para flotar. */
const masBrava = (c: ConfigMotor): [number, number] => (sinLevas(c) ? [300, c.diametroMm * 0.12] : c.levaDoble ? [c.levaAltaGrados, c.levaAltaMm] : [c.levaDuracionGrados, c.levaAlzadaMm]);
/** Fuerza que hace falta para que la válvula siga a la leva a estas vueltas, en N: su masa por lo que hay que frenarla en la punta. */
function pideN(c: ConfigMotor, rpm: number): number {
  const [grados, mm] = masBrava(c);
  const w = (rpm * Math.PI) / 30;
  return mueveKg(c) * 2 * (180 / grados) ** 2 * (mm / 1000) * w * w;
}
const conResortePropio = (c: ConfigMotor) => c.resortes !== 'medida' || sinLevas(c);
const puedeN = (c: ConfigMotor) => (sinLevas(c) ? 1.7 : RESORTES[c.resortes].aprieta) * areaMm2(c);

/** Vueltas desde las que las válvulas dejan de seguir a la leva. En uno sin válvulas, las que aguantan sus sellos o su aceite. */
export function rpmFlota(c: ConfigMotor): number {
  if (!llevaValvulas(c) || !conResortePropio(c)) return c.rpmCorte * MARGEN;
  return 1000 * Math.sqrt(puedeN(c) / pideN(c, 1000));
}

/** Presión media que se va en mover las válvulas con una fuerza dada, en bar: lo que roza la leva al empujar, repartido en el cilindro. */
const cuestaBar = (c: ConfigMotor, n: number, cilindroCm3: number) => (c.valvulas * 0.7 * n * 0.0048 * (valvulaMm(c).admision / 39)) / (cilindroCm3 / 1e6) / 1e5;
/** Lo que cuesta de más (o de menos) mover estas válvulas, contra unas de acero de tamaño normal, con levas arriba y resortes a la medida. 0 en ese caso. */
export function roceValvulasBar(c: ConfigMotor, cilindroCm3: number): number {
  if (!llevaValvulas(c)) return 0;
  const deSerie: ConfigMotor = { ...c, valvulaPct: 100, valvulaMaterial: 'acero', mando: 'cabeza', resortes: 'medida' };
  const justo = pideN(c, c.rpmCorte * MARGEN);
  // El de aire se carga a la presión que haga falta. Sin resorte, la leva solo empuja el peso de la válvula. El actuador comprime aire en cada apertura.
  const n = sinLevas(c) ? 1.6 * justo : { medida: justo, simples: puedeN(c), dobles: puedeN(c), aire: Math.min(puedeN(c), justo * 1.05), sin: 0.45 * justo }[c.resortes];
  return cuestaBar(c, n, cilindroCm3) - cuestaBar(deSerie, pideN(deSerie, c.rpmCorte * MARGEN), cilindroCm3) + (c.resortes === 'aire' ? 0.03 : 0);
}

/** Cuánto sube las vueltas en que respira mejor: válvulas más grandes dejan pasar más arriba, y abajo el aire va lento. */
export const respiraValvulas = (c: ConfigMotor) => (c.valvulaPct / 100) ** 1.3 * (c.mando === 'varillas' ? 0.97 : 1);

/** Con levas variables, el punto en que respira mejor persigue a las vueltas dentro de lo que se pueden mover. */
export function persigue(c: ConfigMotor, respira: number, rpm: number): number {
  const v = VARIABLES[c.levaVariable];
  return Math.min(respira * v.sube, Math.max(respira * v.baja, rpm));
}

/** Cuánto adelantan (positivo) la admisión y el escape a estas vueltas, en grados del cigüeñal: nada en ralentí, lo más a media, y de vuelta arriba. */
export function adelantos(c: ConfigMotor, rpm: number): { admision: number; escape: number } {
  if (c.levaVariable === 'fija') return { admision: 0, escape: 0 };
  const x = rpm / c.rpmCorte;
  const sube = Math.min(1, Math.max(0, (x - 0.16) / 0.12)) * Math.min(1, Math.max(0, (0.95 - x) / 0.4));
  return { admision: -8 + 40 * sube, escape: c.levaVariable === 'ambas' ? 8 - 32 * sube : 0 };
}

/** Lo que queda de la fuerza con las válvulas flotando, de 1 a casi nada. */
export const sigue = (c: ConfigMotor, rpm: number): number => 1 - 0.97 * Math.min(1, Math.max(0, (rpm / rpmFlota(c) - 1) * MARGEN / 0.09));
