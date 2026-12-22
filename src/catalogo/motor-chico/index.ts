// Nodo `piezas-motor` (F17, D-151): las seis piezas con que se arma un motor por tramos de un cilindro: bloque, cigüeñal, biela, pistón, culata y volante. Encajan por
// conectores (`CONECTORES_MOTOR`) y se ajustan con `MEDIDAS_MOTOR`; forma, puntos, conectores y peso salen de las mismas medidas (`segunMedidas`). Marco local: el
// cigüeñal gira sobre X y el pistón sube y baja a lo largo de Y. Puro.
import type { DefinicionPieza, FormaSegunMedidas, MedidasPieza, StatPieza } from '../../contratos/catalogo';
import type { Vec3 } from '../../contratos/comunes';
import type { Conector } from '../../contratos/conectores';
import { CONECTORES_MOTOR, MEDIDAS_MOTOR, PAPELES_MOTOR, TIPO_DE_PAPEL, type PapelMotor } from '../../contratos/motor-chico';
import { MATERIALES } from '../materiales';
import { RANGOS_MOTOR } from '../motor/rangos';

const K = CONECTORES_MOTOR;
const X: Vec3 = [1, 0, 0];
const Y: Vec3 = [0, 1, 0];
const ATRAS_X: Vec3 = [-1, 0, 0];
const ABAJO: Vec3 = [0, -1, 0];

// — Medidas que no se eligen, en m —

/** Del eje del cigüeñal al fondo del bloque: cabe la carrera más larga (60 + 15 mm) sin asomar por debajo, y el volante de fábrica (75 mm de radio) libra la base. */
export const BAJO_EJE_M = 0.08;
/** Del eje del cigüeñal a donde empieza el cilindro: con cada carrera hay una biela de 1,6 a 2,2 veces que no saca el pistón por abajo. */
export const INICIO_CILINDRO_M = 0.04;
export const ALTO_PISTON_M = 0.04;
const ALTO_CULATA_M = 0.04;
const GRUESO_VOLANTE_M = 0.025;
/** Eje y muñequilla del cigüeñal y bulón del pistón: 20 mm de diámetro, como los ejes chicos (D-149). */
const RADIO_EJE_M = 0.01;
/** Pared del bloque y de la culata a cada lado del cilindro. */
const PARED_M = 0.015;
/** Lo que el contrapeso del cigüeñal pasa de la muñequilla. */
const CONTRAPESO_M = 0.015;
const LARGO_MUNEQUILLA_M = 0.03;
const GRUESO_BIELA_M = 0.02;
const ANCHO_BIELA_M = 0.03;

// — Pesos: el volumen de metal de cada parte por la densidad de su material (`materiales.ts`) —

const densidad = (id: 'aluminio' | 'acero') => MATERIALES.find((m) => m.id === id)!.densidadKgM3;
const ACERO = densidad('acero');
const ALUMINIO = densidad('aluminio');
/** Qué parte del cárter y del pistón es metal; lo demás es hueco. */
const METAL_CARTER = 0.45;
const METAL_PISTON = 0.6;
const kg = (x: number): FormaSegunMedidas['masa'] => ({ modo: 'fija', kg: Math.round(x * 100) / 100 });
const circulo = (r: number) => Math.PI * r * r;

// — Conectores y puntos —

const boton = (id: string, posicion: Vec3, eje: Vec3, sexo: Conector['sexo'] = 'macho'): Conector => ({ id, clase: 'boton', sexo, posicion, eje, radioM: 0.007, largoM: 0.004, punto: id });
const pasante = (id: string, clase: 'agujero' | 'eje', posicion: Vec3, largoM: number): Conector => ({ id, clase, sexo: clase === 'eje' ? 'macho' : 'hembra', posicion, eje: X, radioM: RADIO_EJE_M, largoM, punto: id });
/** Un punto de unión por conector, en su mismo sitio y con la unión que da. */
const puntosDe = (conectores: Conector[]): DefinicionPieza['puntosUnion'] =>
  conectores.map((c) => ({ id: c.punto, posicion: c.posicion, normal: c.eje, tipos: [c.clase === 'boton' ? 'fija' : c.clase === 'embolo' || c.clase === 'camisa' ? 'corredera' : 'bisagra'] }));

const enM = (medidas: Readonly<MedidasPieza>, id: string) => medidas[id]! / 1000;
/** Las medidas de la pieza como stats, en su unidad. Hasta tres (`MAX_STATS_POR_PIEZA`). */
const statsDe = (papel: PapelMotor, medidas: Readonly<MedidasPieza>): StatPieza[] => MEDIDAS_MOTOR[papel].map((m) => ({ clave: m.id, nombre: m.nombre, valor: medidas[m.id]!, unidad: m.unidad }));

const FORMAS: Record<PapelMotor, (medidas: Readonly<MedidasPieza>) => FormaSegunMedidas> = {
  bloque: (x) => {
    const [alto, tramo, diametro] = [enM(x, 'alto'), enM(x, 'tramo'), enM(x, 'diametro')];
    const medio = (alto + BAJO_EJE_M) / 2;
    const eje = BAJO_EJE_M - medio;
    const ancho = diametro + 2 * PARED_M;
    const largoCilindro = alto - INICIO_CILINDRO_M;
    const conectores: Conector[] = [
      pasante(K.bloque.apoyo, 'agujero', [0, eje, 0], tramo),
      { id: K.bloque.cilindro, clase: 'camisa', sexo: 'hembra', posicion: [0, eje + (alto + INICIO_CILINDRO_M) / 2, 0], eje: Y, radioM: diametro / 2, largoM: largoCilindro, punto: K.bloque.cilindro },
      boton(K.bloque.tapa, [0, medio, 0], Y),
      boton(K.bloque.lado1, [-tramo / 2, 0, 0], ATRAS_X, 'hembra'),
      boton(K.bloque.lado2, [tramo / 2, 0, 0], X),
    ];
    const cilindro = largoCilindro * Math.max(0, tramo * ancho - circulo(diametro / 2));
    const carter = tramo * ancho * (BAJO_EJE_M + INICIO_CILINDRO_M) * METAL_CARTER;
    return {
      masa: kg((cilindro + carter) * ALUMINIO),
      collider: { tipo: 'caja', medidas: [tramo, 2 * medio, ancho] },
      conectores,
      puntosUnion: [...puntosDe(conectores), { id: 'base', posicion: [0, -medio, 0], normal: ABAJO, tipos: ['fija'] }],
      cilindro: { diametroMm: x.diametro!, rangoDiametroMm: [...RANGOS_MOTOR.diametroMm], puntoPiston: K.bloque.cilindro, ejeLocal: 'y' },
    };
  },
  ciguenal: (x) => {
    const [r, tramo, giro] = [enM(x, 'carrera') / 2, enM(x, 'tramo'), (x.angulo! * Math.PI) / 180];
    const conectores = [
      pasante(K.ciguenal.munon, 'eje', [0, 0, 0], tramo),
      pasante(K.ciguenal.munequilla, 'eje', [0, r * Math.cos(giro), r * Math.sin(giro)], LARGO_MUNEQUILLA_M),
      boton(K.ciguenal.punta1, [-tramo / 2, 0, 0], ATRAS_X, 'hembra'),
      boton(K.ciguenal.punta2, [tramo / 2, 0, 0], X),
    ];
    // Eje a los dos lados de la muñequilla, la muñequilla y dos medias lunas de contrapeso de 20 mm.
    const metal = circulo(RADIO_EJE_M) * tramo + (circulo(r + CONTRAPESO_M) / 2) * 0.04;
    return { masa: kg(metal * ACERO), collider: { tipo: 'cilindro', radio: r + CONTRAPESO_M, alto: tramo, eje: 'x' }, conectores, puntosUnion: puntosDe(conectores) };
  },
  biela: (x) => {
    const largo = enM(x, 'largo');
    const conectores = [pasante(K.biela.pie, 'agujero', [0, -largo / 2, 0], GRUESO_BIELA_M), pasante(K.biela.cabeza, 'agujero', [0, largo / 2, 0], GRUESO_BIELA_M)];
    // Una barra de 20 × 12 mm y un anillo de 30 mm con su agujero de 20 en cada punta.
    const metal = largo * GRUESO_BIELA_M * 0.012 + 2 * GRUESO_BIELA_M * (circulo(ANCHO_BIELA_M / 2) - circulo(RADIO_EJE_M));
    return { masa: kg(metal * ACERO), collider: { tipo: 'caja', medidas: [GRUESO_BIELA_M, largo + ANCHO_BIELA_M, ANCHO_BIELA_M] }, conectores, puntosUnion: puntosDe(conectores) };
  },
  piston: (x) => {
    const radio = enM(x, 'diametro') / 2;
    const largoBulon = radio * 1.6;
    const conectores: Conector[] = [
      pasante(K.piston.bulon, 'eje', [0, 0, 0], largoBulon),
      { id: K.piston.costado, clase: 'embolo', sexo: 'macho', posicion: [0, 0, 0], eje: Y, radioM: radio, largoM: ALTO_PISTON_M, punto: K.piston.costado },
    ];
    return {
      masa: kg(circulo(radio) * ALTO_PISTON_M * METAL_PISTON * ALUMINIO + circulo(RADIO_EJE_M) * largoBulon * ACERO),
      collider: { tipo: 'cilindro', radio, alto: ALTO_PISTON_M, eje: 'y' },
      conectores,
      puntosUnion: puntosDe(conectores),
    };
  },
  culata: (x) => {
    const [ancho, tramo] = [enM(x, 'diametro') + 2 * PARED_M, enM(x, 'tramo')];
    const conectores = [boton(K.culata.base, [0, -ALTO_CULATA_M / 2, 0], ABAJO, 'hembra')];
    return { masa: kg(tramo * ALTO_CULATA_M * ancho * ALUMINIO), collider: { tipo: 'caja', medidas: [tramo, ALTO_CULATA_M, ancho] }, conectores, puntosUnion: puntosDe(conectores) };
  },
  volante: (x) => {
    const radio = enM(x, 'diametro') / 2;
    const conectores = [boton(K.volante.cubo, [-GRUESO_VOLANTE_M / 2, 0, 0], ATRAS_X, 'hembra')];
    return { masa: kg(circulo(radio) * GRUESO_VOLANTE_M * ACERO), collider: { tipo: 'cilindro', radio, alto: GRUESO_VOLANTE_M, eje: 'x' }, conectores, puntosUnion: puntosDe(conectores) };
  },
};

const TEXTOS: Record<PapelMotor, { nombre: string; descripcion: string }> = {
  bloque: {
    nombre: 'Bloque de motor',
    descripcion:
      'El cuerpo del motor: un cilindro y, debajo, el apoyo donde gira el cigüeñal. Empieza por aquí. Más diámetro da más cilindrada, más par y más consumo; más alto deja sitio a una biela más larga. Pega otro al lado para sumar un cilindro. Gasta combustible de un tanque cableado.',
  },
  ciguenal: {
    nombre: 'Cigüeñal',
    descripcion: 'El eje que convierte el sube y baja del pistón en giro. Entra en el apoyo del bloque. Más carrera da más cilindrada y más par, y pide una biela más larga. Con varios cilindros, el ángulo de cada tramo reparte sus empujes.',
  },
  biela: {
    nombre: 'Biela',
    descripcion: 'Une la muñequilla del cigüeñal con el pistón. Más larga sube el pistón y lo mueve más suave; para dar la vuelta mide de 1,6 a 2,2 veces la carrera.',
  },
  piston: {
    nombre: 'Pistón de motor',
    descripcion: 'Sube y baja dentro del cilindro y empuja la biela. Lleva el mismo diámetro que el cilindro: más ancho no entra.',
  },
  culata: { nombre: 'Culata', descripcion: 'La tapa de arriba del cilindro: sin ella el gas se escapa y no empuja. Va encima del bloque, con su mismo diámetro y tramo.' },
  volante: { nombre: 'Volante', descripcion: 'Un disco pesado en la punta del cigüeñal. Es opcional. Más ancho pesa más: el motor gira más parejo y tarda más en subir de vueltas.' },
};
const MATERIAL: Record<PapelMotor, 'aluminio' | 'acero'> = { bloque: 'aluminio', ciguenal: 'acero', biela: 'acero', piston: 'aluminio', culata: 'aluminio', volante: 'acero' };

const formaDe = (papel: PapelMotor) => (medidas: Readonly<MedidasPieza>): FormaSegunMedidas => ({ ...FORMAS[papel](medidas), stats: statsDe(papel, medidas) });

function definir(papel: PapelMotor): DefinicionPieza {
  const segunMedidas = formaDe(papel);
  const { masa, collider, puntosUnion, stats, ...resto } = segunMedidas(Object.fromEntries(MEDIDAS_MOTOR[papel].map((m) => [m.id, m.porDefecto])));
  return {
    id: TIPO_DE_PAPEL[papel],
    ...TEXTOS[papel],
    // El bloque es el cilindro de combustión de un motor armado (D-63): recibe el acelerador y el combustible.
    categoria: papel === 'bloque' ? 'cilindro' : 'estructura',
    masa: masa!,
    collider: collider!,
    puntosUnion: puntosUnion!,
    stats: stats!,
    energia: { produccionW: 0, consumoW: 0, capacidadWh: 0 },
    accion: 'ninguna',
    material: MATERIAL[papel],
    ...resto,
    medidas: MEDIDAS_MOTOR[papel].map((m) => ({ ...m })),
    segunMedidas,
  };
}

/** Las seis piezas de motor, en el orden en que se arma. */
export const PIEZAS_F17: DefinicionPieza[] = PAPELES_MOTOR.map(definir);
