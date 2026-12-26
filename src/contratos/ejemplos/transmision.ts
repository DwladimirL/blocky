// Ejemplo de F19 (D-172 a D-179, BL-T19-CONTRATOS): un carro con la transmisión armada entera, el mismo con convertidor, uno por cada pieza que le puede faltar, uno con el giro
// en ciclo, uno roto y la caja de dos marchas de 11 piezas para la mesa. Cada caso trae el árbol que tiene que salir. Las piezas cumplen el contrato, pero su forma, su peso y sus
// ajustes de fábrica son de prueba: las del juego las pone `src/catalogo/transmision-armada/`. Marco del vehículo: el motor va adelante y el giro va hacia atrás.
import type { DefinicionPieza } from '../catalogo';
import type { Uid, Vec3 } from '../comunes';
import type { Conector } from '../conectores';
import type { ArbolGiro, CajaArmada, CasiCaja, ConfigTransmision, FaltaGiro, Giro, NodoGiro, PapelGiro, PiezaTransmision } from '../transmision';
import { faltaGiro, nodosDeGiro } from '../transmision';
import type { GrafoVehiculo, PiezaColocada, Union } from '../vehiculo';

// — Las piezas de prueba, en m —

const RADIO_BRIDA_M = 0.05;
/** Medidas a lo largo del giro. El cardán no tiene una propia: va de una brida a la otra. */
const LARGO_M = { acople: 0.2, caja: 0.4, cardan: 1, diferencial: 0.3 } as const;

const brida = (id: string, posicion: Vec3, eje: Vec3): Conector => ({ id, clase: 'brida', sexo: 'macho', posicion, eje, radioM: RADIO_BRIDA_M, largoM: 0.02, punto: id });
const ADELANTE: Vec3 = [0, 0, 1];
const ATRAS: Vec3 = [0, 0, -1];

function definicion(id: string, nombre: string, kg: number, collider: DefinicionPieza['collider'], conectores: Conector[], mas: Partial<DefinicionPieza>): DefinicionPieza {
  return {
    id,
    nombre,
    descripcion: 'Pieza de transmisión de prueba.',
    categoria: 'transmision-armada',
    masa: { modo: 'fija', kg },
    collider,
    conectores,
    puntosUnion: conectores.map((c) => ({ id: c.punto, posicion: c.posicion, normal: c.eje, tipos: ['fija'] })),
    stats: [],
    energia: { produccionW: 0, consumoW: 0, capacidadWh: 0 },
    accion: 'ninguna',
    material: 'acero',
    ...mas,
  };
}
const base = (y: number): DefinicionPieza['puntosUnion'][number] => ({ id: 'base', posicion: [0, y, 0], normal: [0, -1, 0], tipos: ['fija'] });
const conBase = (d: DefinicionPieza, y: number): DefinicionPieza => ({ ...d, puntosUnion: [...d.puntosUnion, base(y)] });
const deUnaSalida = (largoM: number): Conector[] => [brida('z+', [0, 0, largoM / 2], ADELANTE), brida('z-', [0, 0, -largoM / 2], ATRAS)];

const ACOPLE: PiezaTransmision = { papel: 'acople', entrada: 'z+', salidas: ['z-'], fabrica: { acople: 'embrague', embragueDiametroMm: 240, embragueDiscos: 1, convertidorDiametroMm: 280, convertidorBloqueo: true } };
const CAJA: PiezaTransmision = { papel: 'caja', entrada: 'z+', salidas: ['z-'], fabrica: { marchas: [3.6, 2.1, 1.4, 1, 0.8], reversa: 3.4, cambioMs: 250, engranes: 'helicoidales', engraneTamanoMm: 90, engraneAnchoMm: 25 } };
const CARDAN: PiezaTransmision = { papel: 'cardan', entrada: 'z+', salidas: ['z-'], fabrica: { cardanMaterial: 'acero', cardanDiametroMm: 70, cardanParedMm: 2 } };
const DIFERENCIAL: PiezaTransmision = { papel: 'diferencial', entrada: 'z+', salidas: ['x+', 'x-'], fabrica: { diferencial: 'abierto', coronaMm: 200, relacionFinal: 3.7 } };

const ALTO_MOTOR_M = 0.3;
/** El eje del motor va por debajo de su centro, para que quede a menos de `TOLERANCIA_SEMIEJE_M` del de las ruedas. */
const EJE_EN_MOTOR_M = -0.05;
const FONDO_MOTOR_M = 0.5;

/** Un motor eléctrico con brida, el acople, la caja, el cardán y el diferencial. Se suman a un catálogo que tenga «bloque» y «rueda». */
export const PIEZAS_TRANSMISION_EJEMPLO: DefinicionPieza[] = [
  conBase(
    definicion('motor-con-brida', 'Motor con brida', 40, { tipo: 'caja', medidas: [0.4, ALTO_MOTOR_M, FONDO_MOTOR_M] }, [brida('giro', [0, EJE_EN_MOTOR_M, -FONDO_MOTOR_M / 2], ATRAS)], {
      categoria: 'motor',
      accion: 'girar',
      stats: [
        { clave: 'potencia', nombre: 'Potencia', valor: 8000, unidad: 'W' },
        { clave: 'par', nombre: 'Par en rueda', valor: 400, unidad: 'N·m' },
        { clave: 'rpmMax', nombre: 'Giro máximo de rueda', valor: 1200, unidad: 'rpm' },
      ],
    }),
    -ALTO_MOTOR_M / 2,
  ),
  definicion('acople', 'Acople', 12, { tipo: 'cilindro', radio: 0.1, alto: LARGO_M.acople, eje: 'z' }, deUnaSalida(LARGO_M.acople), { piezaTransmision: ACOPLE }),
  definicion('caja-marchas', 'Caja de marchas', 45, { tipo: 'caja', medidas: [0.2, 0.2, LARGO_M.caja] }, deUnaSalida(LARGO_M.caja), { piezaTransmision: CAJA }),
  definicion('cardan', 'Cardán', 9, { tipo: 'cilindro', radio: 0.035, alto: LARGO_M.cardan, eje: 'z' }, deUnaSalida(LARGO_M.cardan), { piezaTransmision: CARDAN }),
  conBase(
    definicion(
      'diferencial',
      'Diferencial',
      30,
      { tipo: 'caja', medidas: [0.3, 0.2, LARGO_M.diferencial] },
      [brida('z+', [0, 0, LARGO_M.diferencial / 2], ADELANTE), brida('x+', [0.15, 0, 0], [1, 0, 0]), brida('x-', [-0.15, 0, 0], [-1, 0, 0])],
      { piezaTransmision: DIFERENCIAL },
    ),
    -0.1,
  ),
];

// — El carro —

/** Los uids del carro. `atrasIzq` y `atrasDer` son las ruedas motrices. */
export const UIDS_TRANSMISION = {
  chasis: 'b1',
  chasisMedio: 'b2',
  chasisAtras: 'b3',
  motor: 'm1',
  acople: 'a1',
  caja: 'c1',
  cardan: 'k1',
  diferencial: 'd1',
  frenteIzq: 'r1',
  frenteDer: 'r2',
  atrasIzq: 'r3',
  atrasDer: 'r4',
} as const satisfies Record<string, Uid>;
const U = UIDS_TRANSMISION;

const r6 = (x: number) => Math.round(x * 1e6) / 1e6;
const CHASIS_Y = 0.35;
/** La altura del giro: encima del chasis, y a 0,2 m del centro de las ruedas. */
const GIRO_Y = 0.55;

const una = (uid: Uid, tipo: string, posicion: Vec3, mas: Partial<PiezaColocada> = {}): PiezaColocada => ({ uid, tipo, posicion: posicion.map(r6) as Vec3, rotacion: [0, 0, 0], enGrilla: false, ...mas });
const fija = (uid: Uid, a: Uid, pa: string, b: Uid, pb: string): Union => ({ uid, tipo: 'fija', a: { pieza: a, punto: pa }, b: { pieza: b, punto: pb } });
const atornillada = (uid: Uid, a: Uid, pa: string, b: Uid, pb: string): Union => ({ ...fija(uid, a, pa, b, pb), conector: { a: { id: pa, clase: 'brida' }, b: { id: pb, clase: 'brida' } } });
const giro = (uid: Uid, a: Uid, pa: string, b: Uid, pb: string): Giro => ({ uid, a: { pieza: a, brida: pa }, b: { pieza: b, brida: pb } });

/**
 * El carro entero: tres tramos de chasis, cuatro ruedas y, de adelante hacia atrás, motor, acople, caja, cardán y diferencial. El acople y la caja se atornillan por sus bridas (`u4` a
 * `u6`); el otro extremo del cardán (`g1`) y los semiejes (`g2`, `g3`) son giros. `ajustes`: lo cambiado en cada pieza.
 */
export function carroConTransmision(ajustes: Partial<Record<'acople' | 'caja' | 'cardan' | 'diferencial', ConfigTransmision>> = {}): GrafoVehiculo {
  const con = (papel: keyof typeof ajustes): Partial<PiezaColocada> => (ajustes[papel] ? { transmision: ajustes[papel] } : {});
  const chasis = (uid: Uid, z: number) => una(uid, 'bloque', [0, CHASIS_Y, z], { parametros: { escala: [1, 0.4, 2], ahusado: 0, densidadKgM3: 600 } });
  const zMotor = 1 - FONDO_MOTOR_M / 2;
  const zAcople = zMotor - LARGO_M.acople;
  const zCaja = zAcople - LARGO_M.caja;
  const izquierda: Partial<PiezaColocada> = { rotacion: [0, 180, 0] };
  const rueda = (uid: Uid, chasisUid: Uid, uid2: Uid, lado: 1 | -1): Union => ({ uid: uid2, tipo: 'bisagra', a: { pieza: chasisUid, punto: lado === 1 ? 'x+' : 'x-' }, b: { pieza: uid, punto: 'eje' } });
  return {
    nombre: 'Carro con transmisión',
    piezas: [
      chasis(U.chasis, 1),
      chasis(U.chasisMedio, 0),
      chasis(U.chasisAtras, -1),
      una(U.motor, 'motor-con-brida', [0, GIRO_Y - EJE_EN_MOTOR_M, 1]),
      una(U.acople, 'acople', [0, GIRO_Y, zMotor - LARGO_M.acople / 2], con('acople')),
      una(U.caja, 'caja-marchas', [0, GIRO_Y, zAcople - LARGO_M.caja / 2], con('caja')),
      una(U.cardan, 'cardan', [0, GIRO_Y, zCaja - LARGO_M.cardan / 2], con('cardan')),
      una(U.diferencial, 'diferencial', [0, GIRO_Y, -1], con('diferencial')),
      una(U.frenteIzq, 'rueda', [0.375, CHASIS_Y, 1], izquierda),
      una(U.frenteDer, 'rueda', [-0.375, CHASIS_Y, 1]),
      una(U.atrasIzq, 'rueda', [0.375, CHASIS_Y, -1], izquierda),
      una(U.atrasDer, 'rueda', [-0.375, CHASIS_Y, -1]),
    ],
    uniones: [
      fija('u1', U.chasis, 'z-', U.chasisMedio, 'z+'),
      fija('u2', U.chasisMedio, 'z-', U.chasisAtras, 'z+'),
      fija('u3', U.chasis, 'y+', U.motor, 'base'),
      atornillada('u4', U.motor, 'giro', U.acople, 'z+'),
      atornillada('u5', U.acople, 'z-', U.caja, 'z+'),
      atornillada('u6', U.caja, 'z-', U.cardan, 'z+'),
      fija('u7', U.chasisAtras, 'y+', U.diferencial, 'base'),
      rueda(U.frenteIzq, U.chasis, 'u8', 1),
      rueda(U.frenteDer, U.chasis, 'u9', -1),
      rueda(U.atrasIzq, U.chasisAtras, 'u10', 1),
      rueda(U.atrasDer, U.chasisAtras, 'u11', -1),
    ],
    giros: [giro('g1', U.cardan, 'z-', U.diferencial, 'z+'), giro('g2', U.diferencial, 'x+', U.atrasIzq, 'eje'), giro('g3', U.diferencial, 'x-', U.atrasDer, 'eje')],
    cables: [],
    controles: [
      { pieza: U.motor, accion: 'acelerar', invertir: false },
      { pieza: U.frenteIzq, accion: 'girar', invertir: false },
      { pieza: U.frenteDer, accion: 'girar', invertir: false },
      ...[U.frenteIzq, U.frenteDer, U.atrasIzq, U.atrasDer].map((pieza) => ({ pieza, accion: 'frenar' as const, invertir: false })),
    ],
  };
}

export const CARRO_TRANSMISION_EJEMPLO: GrafoVehiculo = carroConTransmision();
/** El mismo con convertidor de par y un ajuste a mano en la caja. */
export const CARRO_CONVERTIDOR_EJEMPLO: GrafoVehiculo = carroConTransmision({ acople: { acople: 'convertidor' }, caja: { engraneTamanoMm: 120 } });

// — Un caso por cada cosa que corta el camino —

/** El carro sin esas piezas, sin esas uniones y sin esos giros. Lo que colgaba de una pieza quitada se va con ella. */
function sin(quitar: readonly Uid[]): GrafoVehiculo {
  const g = carroConTransmision();
  const queda = (x: { uid: Uid; a: { pieza: Uid }; b: { pieza: Uid } }) => ![x.uid, x.a.pieza, x.b.pieza].some((u) => quitar.includes(u));
  const giros = g.giros!.filter(queda);
  const { giros: _todos, ...resto } = g;
  return { ...resto, piezas: g.piezas.filter((p) => !quitar.includes(p.uid)), uniones: g.uniones.filter(queda), ...(giros.length ? { giros } : {}), controles: g.controles.filter((c) => !quitar.includes(c.pieza)) };
}

/** El motor atornillado a la caja: todo lo de atrás se corre lo que medía el acople, menos el diferencial, que alcanza el cardán. */
function sinAcople(): GrafoVehiculo {
  const g = sin([U.acople]);
  const piezas = g.piezas.map((p) => (p.uid === U.caja || p.uid === U.cardan ? { ...p, posicion: [p.posicion[0], p.posicion[1], r6(p.posicion[2] + LARGO_M.acople)] as Vec3 } : p));
  return { ...g, piezas, uniones: [...g.uniones, atornillada('u4', U.motor, 'giro', U.caja, 'z+')] };
}

/** Un segundo cardán que sale por un lado del diferencial y vuelve a entrar por el otro. */
function conCiclo(): GrafoVehiculo {
  const g = sin(['g2', 'g3']);
  return { ...g, piezas: [...g.piezas, una('k2', 'cardan', [0, GIRO_Y, -1.5], { rotacion: [0, 90, 0] })], giros: [...g.giros!, giro('g2', U.diferencial, 'x+', 'k2', 'z+'), giro('g3', 'k2', 'z-', U.diferencial, 'x-')] };
}

function roto(): GrafoVehiculo {
  const g = carroConTransmision();
  return { ...g, uniones: g.uniones.map((u) => (u.uid === 'u6' ? { ...u, rota: true as const } : u)) };
}

type Paso = [pieza: Uid, papel: PapelGiro, por: 'union' | 'giro', uid: Uid];
/** El camino en línea y lo que cuelga del final. */
function arbol(pasos: readonly Paso[], final: readonly Paso[], falta: FaltaGiro | null): ArbolGiro {
  const nodo = ([pieza, papel, por, uid]: Paso, salidas: NodoGiro[]): NodoGiro => ({ pieza, papel, llega: { por, uid }, salidas });
  const salidas = pasos.reduceRight<NodoGiro[]>((s, p) => [nodo(p, s)], final.map((p) => nodo(p, [])));
  const raiz: NodoGiro = { pieza: U.motor, papel: 'motor', llega: null, salidas };
  return { motor: U.motor, raiz, ruedas: falta ? [] : nodosDeGiro(raiz).flatMap((n) => (n.papel === 'rueda' ? [n.pieza] : [])), falta };
}
const P = {
  acople: [U.acople, 'acople', 'union', 'u4'],
  caja: [U.caja, 'caja', 'union', 'u5'],
  cardan: [U.cardan, 'cardan', 'union', 'u6'],
  diferencial: [U.diferencial, 'diferencial', 'giro', 'g1'],
  izq: [U.atrasIzq, 'rueda', 'giro', 'g2'],
  der: [U.atrasDer, 'rueda', 'giro', 'g3'],
} satisfies Record<string, Paso>;

/** El árbol del carro entero, con embrague o con convertidor. */
export const ARBOL_TRANSMISION_EJEMPLO: ArbolGiro = arbol([P.acople, P.caja, P.cardan, P.diferencial], [P.izq, P.der], null);

export interface CasoTransmision {
  nombre: string;
  grafo: GrafoVehiculo;
  /** Lo que tiene que dar `arbolesDeGiro` (`src/transmision/`). El giro llega hasta la última pieza buena; lo que está después del corte no sale. */
  arbol: ArbolGiro;
}

/**
 * Un caso por cada corte. Sin el acople, la caja va atornillada al motor: con la brida del motor libre no habría árbol y el motor iría por el camino de siempre (D-175). En el ciclo, la
 * pieza que se nombra es la que lo cierra.
 */
export const CASOS_TRANSMISION_EJEMPLO: CasoTransmision[] = [
  { nombre: 'sin acople', grafo: sinAcople(), arbol: arbol([], [], faltaGiro('falta-acople', U.motor, { brida: 'giro', porPoner: [{ papel: 'acople', desde: U.motor, hasta: U.caja }] })) },
  { nombre: 'sin caja', grafo: sin([U.caja]), arbol: arbol([P.acople], [], faltaGiro('falta-caja', U.acople, { brida: 'z-', porPoner: [{ papel: 'caja', desde: U.acople, hasta: U.cardan }] })) },
  { nombre: 'sin cardán', grafo: sin([U.cardan]), arbol: arbol([P.acople, P.caja], [], faltaGiro('falta-cardan', U.caja, { brida: 'z-', porPoner: [{ papel: 'cardan', desde: U.caja, hasta: U.diferencial }] })) },
  { nombre: 'sin diferencial', grafo: sin([U.diferencial]), arbol: arbol([P.acople, P.caja, P.cardan], [], faltaGiro('falta-diferencial', U.cardan, { brida: 'z-', porPoner: [{ papel: 'diferencial', desde: U.cardan, hasta: null }] })) },
  {
    nombre: 'solo el acople',
    grafo: sin([U.caja, U.cardan, U.diferencial]),
    arbol: arbol(
      [P.acople],
      [],
      faltaGiro('falta-caja', U.acople, {
        brida: 'z-',
        porPoner: [
          { papel: 'caja', desde: U.acople, hasta: null },
          { papel: 'diferencial', desde: null, hasta: null },
          { papel: 'cardan', desde: null, hasta: null },
        ],
      }),
    ),
  },
  { nombre: 'sin ruedas', grafo: sin(['g2', 'g3']), arbol: arbol([P.acople, P.caja, P.cardan, P.diferencial], [], faltaGiro('falta-rueda', U.diferencial)) },
  { nombre: 'en ciclo', grafo: conCiclo(), arbol: arbol([P.acople, P.caja, P.cardan, P.diferencial], [['k2', 'cardan', 'giro', 'g2']], faltaGiro('ciclo', 'k2', { brida: 'z-', con: U.diferencial })) },
  { nombre: 'roto', grafo: roto(), arbol: arbol([P.acople, P.caja], [], faltaGiro('rota', U.cardan)) },
];

// — La caja de dos marchas, engranaje por engranaje (D-177) —

const GRUESO_CHICO_M = 0.025;
const RADIO_EJE_CHICO_M = 0.01;
const PUNTAS_CHICAS: DefinicionPieza['puntosUnion'] = [
  { id: 'z+', posicion: [0, 0, GRUESO_CHICO_M / 2], normal: ADELANTE, tipos: ['fija', 'bisagra'] },
  { id: 'z-', posicion: [0, 0, -GRUESO_CHICO_M / 2], normal: ATRAS, tipos: ['fija', 'bisagra'] },
];
const AGUJERO_CHICO: Conector = { id: 'agujero-0', clase: 'agujero', sexo: 'hembra', posicion: [0, 0, 0], eje: ADELANTE, radioM: RADIO_EJE_CHICO_M, largoM: GRUESO_CHICO_M, punto: 'z+' };

/** El collarín y la brida chica, de prueba. Van sobre un «eje-chico» y se suman a las piezas de la mesa de F17. */
export const PIEZAS_CAJA_ARMADA_EJEMPLO: DefinicionPieza[] = [
  {
    ...definicion('collarin', 'Collarín', 0.3, { tipo: 'cilindro', radio: 0.025, alto: GRUESO_CHICO_M, eje: 'z' }, [AGUJERO_CHICO], { categoria: 'estructura', collarin: { carreraM: 0.025, parMaxNm: 5 } }),
    puntosUnion: PUNTAS_CHICAS,
  },
  {
    ...definicion('brida-chica', 'Brida chica', 0.3, { tipo: 'cilindro', radio: 0.03, alto: GRUESO_CHICO_M, eje: 'z' }, [AGUJERO_CHICO, { ...brida('brida', [0, 0, GRUESO_CHICO_M / 2], ADELANTE), radioM: 0.03, punto: 'z+' }], { categoria: 'estructura' }),
    puntosUnion: PUNTAS_CHICAS,
  },
];

/** `entrada` y `salida`: las bridas. Los engranajes sueltos son `suelto1` y `suelto2`, en el eje del collarín, que es la salida. */
export const UIDS_CAJA_ARMADA = {
  vigaFrente: 'v1',
  vigaAtras: 'v2',
  ejeEntrada: 'e1',
  ejeSalida: 'e2',
  fijo1: 'n1',
  suelto1: 'n2',
  fijo2: 'n3',
  suelto2: 'n4',
  collarin: 'o1',
  entrada: 'f1',
  salida: 'f2',
} as const satisfies Record<string, Uid>;

/**
 * Lo que se tiene que reconocer: 32 dientes movidos por 16 dan 2 a 1, y 24 por 24, 1 a 1. Sin reversa y en neutro. Lo que aguantan sus dientes sale null: lo calcula el bloque CAJA.
 */
export const CAJA_ARMADA_ESPERADA: CajaArmada = {
  entrada: 'f1',
  salida: 'f2',
  collarin: 'o1',
  marchas: [
    { marcha: 1, relacion: 2, engranaje: 'n2', aguantaNm: null, puesta: false },
    { marcha: 2, relacion: 1, engranaje: 'n4', aguantaNm: null, puesta: false },
  ],
};

/**
 * Las 11 piezas: dos vigas, dos ejes de 225 mm a 150 mm uno del otro, cuatro engranajes, un collarín y dos bridas. De adelante hacia atrás, cada 25 mm: brida de entrada, viga, 1.ª, hueco,
 * collarín, hueco, 2.ª, viga y brida de salida. El collarín está al centro: neutro.
 */
export const CAJA_ARMADA_EJEMPLO: GrafoVehiculo = (() => {
  const C = UIDS_CAJA_ARMADA;
  const Y = 0.5;
  /** El centro del lugar `n`, contado desde la viga de adelante. */
  const z = (n: number) => r6(0.075 - n * GRUESO_CHICO_M);
  const [xEntrada, xSalida] = [-0.075, 0.075];
  const eje = (uid: Uid, x: number) => una(uid, 'eje-chico', [x, Y, 0], { rotacion: [0, 90, 0], medidas: { largo: 225 } });
  const engranaje = (uid: Uid, x: number, n: number, dientes: number) => una(uid, 'engranaje-chico', [x, Y, z(n)], { medidas: { dientes } });
  /** Una pieza por su agujero con un eje: gira suelta en él, o fija a él. */
  const enEje = (uid: Uid, pieza: Uid, agujero: string, punto: string, ejeUid: Uid, ancla: Vec3 | null): Union => ({
    uid,
    tipo: ancla ? 'bisagra' : 'fija',
    a: { pieza, punto },
    b: { pieza: ejeUid, punto: 'x+' },
    ...(ancla ? { ancla, eje: ADELANTE } : {}),
    conector: { a: { id: agujero, clase: 'agujero' }, b: { id: 'eje', clase: 'eje' }, ...(ancla ? {} : { fijoAlEje: true }) },
  });
  const engranan = (uid: Uid, a: Uid, b: Uid): Union => ({ uid, tipo: 'engranaje', a: { pieza: a, punto: 'z+' }, b: { pieza: b, punto: 'z+' } });
  return {
    nombre: 'Caja de dos marchas',
    piezas: [
      una(C.vigaFrente, 'viga-chica', [0, Y, z(0)]),
      una(C.vigaAtras, 'viga-chica', [0, Y, z(6)]),
      eje(C.ejeEntrada, xEntrada),
      eje(C.ejeSalida, xSalida),
      engranaje(C.fijo1, xEntrada, 1, 16),
      engranaje(C.suelto1, xSalida, 1, 32),
      engranaje(C.fijo2, xEntrada, 5, 24),
      engranaje(C.suelto2, xSalida, 5, 24),
      una(C.collarin, 'collarin', [xSalida, Y, z(3)]),
      una(C.entrada, 'brida-chica', [xEntrada, Y, z(-1)]),
      una(C.salida, 'brida-chica', [xSalida, Y, z(7)], { rotacion: [0, 180, 0] }),
    ],
    uniones: [
      enEje('u1', C.vigaFrente, 'agujero-0', 'agujero-0+', C.ejeEntrada, [xEntrada, Y, z(0)]),
      enEje('u2', C.vigaAtras, 'agujero-0', 'agujero-0+', C.ejeEntrada, [xEntrada, Y, z(6)]),
      enEje('u3', C.vigaFrente, 'agujero-3', 'agujero-3+', C.ejeSalida, [xSalida, Y, z(0)]),
      enEje('u4', C.vigaAtras, 'agujero-3', 'agujero-3+', C.ejeSalida, [xSalida, Y, z(6)]),
      enEje('u5', C.fijo1, 'agujero-0', 'z+', C.ejeEntrada, null),
      enEje('u6', C.fijo2, 'agujero-0', 'z+', C.ejeEntrada, null),
      enEje('u7', C.suelto1, 'agujero-0', 'z+', C.ejeSalida, [xSalida, Y, z(1)]),
      enEje('u8', C.suelto2, 'agujero-0', 'z+', C.ejeSalida, [xSalida, Y, z(5)]),
      enEje('u9', C.collarin, 'agujero-0', 'z+', C.ejeSalida, null),
      enEje('u10', C.entrada, 'agujero-0', 'z+', C.ejeEntrada, null),
      enEje('u11', C.salida, 'agujero-0', 'z+', C.ejeSalida, null),
      engranan('u12', C.fijo1, C.suelto1),
      engranan('u13', C.fijo2, C.suelto2),
    ],
    cables: [],
    controles: [],
    anclaBanco: C.vigaFrente,
  };
})();

/** La misma, con un engranaje de la salida fijo a su eje, y sin la brida de salida. */
export const CASOS_CASI_CAJA_EJEMPLO: { nombre: string; grafo: GrafoVehiculo; casi: CasiCaja }[] = [
  {
    nombre: 'un engranaje fijo',
    grafo: {
      ...CAJA_ARMADA_EJEMPLO,
      uniones: CAJA_ARMADA_EJEMPLO.uniones.map((u) => {
        if (u.uid !== 'u8') return u;
        const { ancla: _ancla, eje: _eje, ...resto } = u;
        return { ...resto, tipo: 'fija', conector: { ...u.conector!, fijoAlEje: true } };
      }),
    },
    casi: { codigo: 'engranaje-fijo', pieza: 'n4', arreglo: { que: 'soltar', union: 'u8' } },
  },
  {
    nombre: 'sin la brida de salida',
    grafo: { ...CAJA_ARMADA_EJEMPLO, piezas: CAJA_ARMADA_EJEMPLO.piezas.filter((p) => p.uid !== 'f2'), uniones: CAJA_ARMADA_EJEMPLO.uniones.filter((u) => u.uid !== 'u11') },
    casi: { codigo: 'falta-brida-salida', pieza: 'e2', arreglo: { que: 'poner', tipo: 'brida-chica', eje: 'e2' } },
  },
];
