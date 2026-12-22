// Ejemplo de F17 (D-151, D-152, BL-T17-CONTRATOS): el motor chico de un cilindro entero y uno por cada cosa que le puede faltar. Con él se prueban la guía, «Completar» y el
// banco sin esperar a las piezas de verdad: `PIEZAS_MOTOR_CHICO_EJEMPLO` cumple el contrato (`erroresDePiezaMotor`), pero su forma y su peso son de prueba; los del juego los
// pone `src/catalogo/motor-chico/`. Marco del vehículo: el cigüeñal gira sobre X, el pistón sube y baja a lo largo de Y y se arma arriba del todo.
import type { DefinicionPieza, FormaSegunMedidas, MedidasPieza } from '../catalogo';
import type { Uid, Vec3 } from '../comunes';
import { recorridoEnCamisa, type Conector } from '../conectores';
import { CONECTORES_MOTOR, ESLABONES_MOTOR, MEDIDAS_MOTOR, TIPO_DE_PAPEL, type CodigoFalta, type DiagnosticoMotor, type FaltaMotor, type PapelMotor } from '../motor-chico';
import type { GrafoVehiculo, PiezaColocada, Union } from '../vehiculo';

const K = CONECTORES_MOTOR;
const X: Vec3 = [1, 0, 0];
const Y: Vec3 = [0, 1, 0];
const ABAJO: Vec3 = [0, -1, 0];
const ATRAS_X: Vec3 = [-1, 0, 0];

// — Las piezas de prueba, en m —

/** Del eje del cigüeñal al fondo del bloque, y a donde empieza el cilindro. */
const BAJO_EJE_M = 0.05;
const ALTO_PISTON_M = 0.04;
const ALTO_CULATA_M = 0.04;
const GRUESO_VOLANTE_M = 0.025;
const RADIO_EJE_M = 0.01;
const PARED_M = 0.015;

const boton = (id: string, posicion: Vec3, eje: Vec3, sexo: Conector['sexo'] = 'macho'): Conector => ({ id, clase: 'boton', sexo, posicion, eje, radioM: 0.006, largoM: 0.004, punto: id });
const pasante = (id: string, clase: 'agujero' | 'eje', posicion: Vec3, largoM: number): Conector => ({ id, clase, sexo: clase === 'eje' ? 'macho' : 'hembra', posicion, eje: X, radioM: RADIO_EJE_M, largoM, punto: id });
/** Un punto de unión por conector, donde está él. */
const puntosDe = (conectores: Conector[]): DefinicionPieza['puntosUnion'] =>
  conectores.map((c) => ({ id: c.punto, posicion: c.posicion, normal: c.eje, tipos: [c.clase === 'boton' ? 'fija' : c.clase === 'embolo' || c.clase === 'camisa' ? 'corredera' : 'bisagra'] }));

const m = (medidas: Readonly<MedidasPieza>, id: string) => medidas[id]! / 1000;

/** Alto del cilindro por dentro y su centro, desde el eje del cigüeñal, en un bloque de ese alto. */
const cilindroDe = (altoM: number) => ({ largoM: altoM - BAJO_EJE_M, centroM: (altoM + BAJO_EJE_M) / 2 });
/** El eje del cigüeñal en el marco del bloque, cuyo origen es su centro. */
const ejeEnBloque = (altoM: number) => (BAJO_EJE_M - altoM) / 2;

const FORMAS: Record<PapelMotor, (medidas: Readonly<MedidasPieza>) => FormaSegunMedidas> = {
  bloque: (x) => {
    const [alto, tramo, diametro] = [m(x, 'alto'), m(x, 'tramo'), m(x, 'diametro')];
    const eje = ejeEnBloque(alto);
    const c = cilindroDe(alto);
    const medio = (alto + BAJO_EJE_M) / 2;
    const conectores: Conector[] = [
      pasante(K.bloque.apoyo, 'agujero', [0, eje, 0], tramo),
      { id: K.bloque.cilindro, clase: 'camisa', sexo: 'hembra', posicion: [0, eje + c.centroM, 0], eje: Y, radioM: diametro / 2, largoM: c.largoM, punto: K.bloque.cilindro },
      boton(K.bloque.tapa, [0, medio, 0], Y),
      boton(K.bloque.lado1, [-tramo / 2, 0, 0], ATRAS_X, 'hembra'),
      boton(K.bloque.lado2, [tramo / 2, 0, 0], X),
    ];
    return {
      masa: { modo: 'fija', kg: 4.5 },
      collider: { tipo: 'caja', medidas: [tramo, alto + BAJO_EJE_M, diametro + 2 * PARED_M] },
      conectores,
      puntosUnion: [...puntosDe(conectores), { id: 'base', posicion: [0, -medio, 0], normal: ABAJO, tipos: ['fija'] }],
      cilindro: { diametroMm: x.diametro!, rangoDiametroMm: [40, 120], puntoPiston: K.bloque.cilindro, ejeLocal: 'y' },
    };
  },
  ciguenal: (x) => {
    const [r, tramo, giro] = [m(x, 'carrera') / 2, m(x, 'tramo'), (x.angulo! * Math.PI) / 180];
    const conectores = [
      pasante(K.ciguenal.munon, 'eje', [0, 0, 0], tramo),
      pasante(K.ciguenal.munequilla, 'eje', [0, r * Math.cos(giro), r * Math.sin(giro)], 0.03),
      boton(K.ciguenal.punta1, [-tramo / 2, 0, 0], ATRAS_X, 'hembra'),
      boton(K.ciguenal.punta2, [tramo / 2, 0, 0], X),
    ];
    return { masa: { modo: 'fija', kg: 1.8 }, collider: { tipo: 'cilindro', radio: r + 0.015, alto: tramo, eje: 'x' }, conectores, puntosUnion: puntosDe(conectores) };
  },
  biela: (x) => {
    const largo = m(x, 'largo');
    const conectores = [pasante(K.biela.pie, 'agujero', [0, -largo / 2, 0], 0.02), pasante(K.biela.cabeza, 'agujero', [0, largo / 2, 0], 0.02)];
    return { masa: { modo: 'fija', kg: 0.3 }, collider: { tipo: 'caja', medidas: [0.02, largo + 0.03, 0.03] }, conectores, puntosUnion: puntosDe(conectores) };
  },
  piston: (x) => {
    const radio = m(x, 'diametro') / 2;
    const conectores: Conector[] = [
      pasante(K.piston.bulon, 'eje', [0, 0, 0], radio * 1.6),
      { id: K.piston.costado, clase: 'embolo', sexo: 'macho', posicion: [0, 0, 0], eje: Y, radioM: radio, largoM: ALTO_PISTON_M, punto: K.piston.costado },
    ];
    return { masa: { modo: 'fija', kg: 0.25 }, collider: { tipo: 'cilindro', radio, alto: ALTO_PISTON_M, eje: 'y' }, conectores, puntosUnion: puntosDe(conectores) };
  },
  culata: (x) => {
    const conectores = [boton(K.culata.base, [0, -ALTO_CULATA_M / 2, 0], ABAJO, 'hembra')];
    return { masa: { modo: 'fija', kg: 0.9 }, collider: { tipo: 'caja', medidas: [m(x, 'tramo'), ALTO_CULATA_M, m(x, 'diametro') + 2 * PARED_M] }, conectores, puntosUnion: puntosDe(conectores) };
  },
  volante: (x) => {
    const conectores = [boton(K.volante.cubo, [-GRUESO_VOLANTE_M / 2, 0, 0], ATRAS_X, 'hembra')];
    return { masa: { modo: 'fija', kg: 1.7 }, collider: { tipo: 'cilindro', radio: m(x, 'diametro') / 2, alto: GRUESO_VOLANTE_M, eje: 'x' }, conectores, puntosUnion: puntosDe(conectores) };
  },
};

const NOMBRES: Record<PapelMotor, string> = { bloque: 'Bloque de motor', ciguenal: 'Cigüeñal', biela: 'Biela', piston: 'Pistón de motor', culata: 'Culata', volante: 'Volante' };

const deFabrica = (papel: PapelMotor): MedidasPieza => Object.fromEntries(MEDIDAS_MOTOR[papel].map((x) => [x.id, x.porDefecto]));

function pieza(papel: PapelMotor): DefinicionPieza {
  const { masa, collider, puntosUnion, ...resto } = FORMAS[papel](deFabrica(papel));
  return {
    id: TIPO_DE_PAPEL[papel],
    nombre: NOMBRES[papel],
    descripcion: 'Pieza de motor de prueba.',
    categoria: papel === 'bloque' ? 'cilindro' : 'estructura',
    masa: masa!,
    collider: collider!,
    puntosUnion: puntosUnion!,
    stats: [],
    energia: { produccionW: 0, consumoW: 0, capacidadWh: 0 },
    accion: 'ninguna',
    material: 'acero',
    ...resto,
    medidas: [...MEDIDAS_MOTOR[papel]],
    segunMedidas: FORMAS[papel],
  };
}

/** Las seis piezas de motor, de prueba. Se suman a un catálogo que tenga «bloque» y «tanque-combustible». */
export const PIEZAS_MOTOR_CHICO_EJEMPLO: DefinicionPieza[] = (Object.keys(FORMAS) as PapelMotor[]).map(pieza);

// — El motor entero —

/** Los uids del ejemplo. `chasis` y `tanque` son piezas de siempre. */
export const UIDS_MOTOR_CHICO = { chasis: 'b1', tanque: 't1', bloque: 'm1', ciguenal: 'c1', biela: 'd1', piston: 'p1', culata: 'k1', volante: 'v1' } as const satisfies Record<PapelMotor | 'chasis' | 'tanque', Uid>;
const U = UIDS_MOTOR_CHICO;

/** Las medidas que cambian el armado, en mm. */
export interface MedidasMotorChico {
  carrera?: number;
  largo?: number;
  alto?: number;
}

const r6 = (x: number) => Math.round(x * 1e6) / 1e6;

/** Dónde queda cada cosa del ejemplo con esas medidas, en m en el marco del vehículo: el eje, la muñequilla, el bulón, el centro del cilindro y la tapa. */
export function puntosMotorChico(op: MedidasMotorChico = {}): Record<'eje' | 'munequilla' | 'bulon' | 'cilindro' | 'tapa', Vec3> {
  const [r, largo, alto] = [(op.carrera ?? 50) / 2000, (op.largo ?? 100) / 1000, (op.alto ?? 150) / 1000];
  const y = 0.5 + BAJO_EJE_M;
  const en = (dy: number): Vec3 => [0, r6(y + dy), 0];
  return { eje: en(0), munequilla: en(r), bulon: en(r + largo), cilindro: en(cilindroDe(alto).centroM), tapa: en(alto) };
}

/**
 * El motor chico de un cilindro, con las piezas y las uniones que dejan los conectores: chasis `b1`, bloque `m1`, cigüeñal `c1`, biela `d1`, pistón `p1`, culata `k1`, volante
 * `v1` y tanque `t1` con su cable. De fábrica: 50 mm de diámetro y de carrera, biela de 100 mm y tramo de 100 mm.
 */
export function motorChico(op: MedidasMotorChico = {}): GrafoVehiculo {
  const p = puntosMotorChico(op);
  const altoM = (op.alto ?? 150) / 1000;
  const medidas = (x: MedidasPieza) => (Object.keys(x).length ? { medidas: x } : {});
  const una = (uid: Uid, tipo: string, posicion: Vec3, x: MedidasPieza = {}): PiezaColocada => ({ uid, tipo, posicion: posicion.map(r6) as Vec3, rotacion: [0, 0, 0], enGrilla: false, ...medidas(x) });
  const piezas: PiezaColocada[] = [
    { ...una(U.chasis, 'bloque', [0, 0.25, 0]), enGrilla: true },
    una(U.bloque, TIPO_DE_PAPEL.bloque, [0, p.eje[1] - ejeEnBloque(altoM), 0], op.alto === undefined ? {} : { alto: op.alto }),
    una(U.ciguenal, TIPO_DE_PAPEL.ciguenal, p.eje, op.carrera === undefined ? {} : { carrera: op.carrera }),
    una(U.biela, TIPO_DE_PAPEL.biela, [0, (p.munequilla[1] + p.bulon[1]) / 2, 0], op.largo === undefined ? {} : { largo: op.largo }),
    una(U.piston, TIPO_DE_PAPEL.piston, p.bulon),
    una(U.culata, TIPO_DE_PAPEL.culata, [0, p.tapa[1] + ALTO_CULATA_M / 2, 0]),
    una(U.volante, TIPO_DE_PAPEL.volante, [0.05 + GRUESO_VOLANTE_M / 2, p.eje[1], 0]),
    una(U.tanque, 'tanque-combustible', [0, 0.25, -0.5]),
  ];
  const fija = (uid: Uid, a: Uid, pa: string, b: Uid, pb: string, botones = true): Union => ({
    uid,
    tipo: 'fija',
    a: { pieza: a, punto: pa },
    b: { pieza: b, punto: pb },
    ...(botones ? { conector: { a: { id: pa, clase: 'boton' }, b: { id: pb, clase: 'boton' } } } : {}),
  });
  const gira = (uid: Uid, a: Uid, pa: string, ca: 'agujero' | 'eje', b: Uid, pb: string, ancla: Vec3): Union => ({
    uid,
    tipo: 'bisagra',
    a: { pieza: a, punto: pa },
    b: { pieza: b, punto: pb },
    ancla,
    eje: X,
    conector: { a: { id: pa, clase: ca }, b: { id: pb, clase: ca === 'eje' ? 'agujero' : 'eje' } },
  });
  const recorrido = recorridoEnCamisa(cilindroDe(altoM).largoM, ALTO_PISTON_M, p.bulon[1] - p.cilindro[1], 'b');
  const uniones: Union[] = [
    fija('u1', U.chasis, 'y+', U.bloque, 'base', false),
    gira('u2', U.bloque, K.bloque.apoyo, 'agujero', U.ciguenal, K.ciguenal.munon, p.eje),
    gira('u3', U.ciguenal, K.ciguenal.munequilla, 'eje', U.biela, K.biela.pie, p.munequilla),
    gira('u4', U.biela, K.biela.cabeza, 'agujero', U.piston, K.piston.bulon, p.bulon),
    {
      uid: 'u5',
      tipo: 'corredera',
      a: { pieza: U.bloque, punto: K.bloque.cilindro },
      b: { pieza: U.piston, punto: K.piston.costado },
      ancla: p.cilindro,
      eje: Y,
      ...(recorrido ? { recorrido } : {}),
      conector: { a: { id: K.bloque.cilindro, clase: 'camisa' }, b: { id: K.piston.costado, clase: 'embolo' } },
    },
    fija('u6', U.bloque, K.bloque.tapa, U.culata, K.culata.base),
    fija('u7', U.ciguenal, K.ciguenal.punta2, U.volante, K.volante.cubo),
    fija('u8', U.chasis, 'z-', U.tanque, 'z+', false),
  ];
  return {
    nombre: 'Motor chico',
    piezas,
    uniones,
    cables: [{ uid: 'e1', desde: U.tanque, hasta: U.bloque }],
    controles: [{ pieza: U.bloque, accion: 'acelerar', invertir: false }],
    anclaBanco: U.chasis,
  };
}

export const MOTOR_CHICO_EJEMPLO: GrafoVehiculo = motorChico();

/** El mismo motor con sus seis piezas en un conjunto y una medida elegida (D-148, D-156). */
export const MOTOR_CHICO_EN_CONJUNTO_EJEMPLO: GrafoVehiculo = (() => {
  const g = motorChico({ largo: 105 });
  const fuera: Uid[] = [U.chasis, U.tanque];
  return { ...g, piezas: g.piezas.map((p) => (fuera.includes(p.uid) ? p : { ...p, conjunto: 'motor-1' })), conjuntos: [{ id: 'motor-1', nombre: 'Motor chico', posicion: puntosMotorChico().eje, rotacion: [0, 0, 0] }] };
})();

// — Uno por cada cosa que puede faltar —

/** Lo que la guía tiene que decir primero de cada ejemplo. */
export type FaltaEsperada = Pick<FaltaMotor, 'codigo' | 'pieza' | 'con' | 'conector' | 'punto'>;
export interface CasoFaltaMotor {
  grafo: GrafoVehiculo;
  esperada: FaltaEsperada;
  /** Litros de cada tanque, solo donde importan. */
  litros?: Record<Uid, number>;
}

/** El vehículo sin esas piezas y sin lo que las tocaba. */
function sin(g: GrafoVehiculo, ...uids: Uid[]): GrafoVehiculo {
  const fuera = new Set<Uid>(uids);
  return {
    ...g,
    piezas: g.piezas.filter((p) => !fuera.has(p.uid)),
    uniones: g.uniones.filter((u) => !fuera.has(u.a.pieza) && !fuera.has(u.b.pieza)),
    cables: g.cables.filter((c) => !fuera.has(c.desde) && !fuera.has(c.hasta)),
    controles: g.controles.filter((c) => !fuera.has(c.pieza)),
  };
}

const falta = (codigo: CodigoFalta, uid: Uid, con: Uid | null, conector: string | null, punto: Vec3): FaltaEsperada => ({ codigo, pieza: uid, con, conector, punto });

/** Un motor a medio armar por cada `CodigoFalta`. */
export const FALTAS_MOTOR_CHICO_EJEMPLO: Record<CodigoFalta, CasoFaltaMotor> = (() => {
  const g = MOTOR_CHICO_EJEMPLO;
  const p = puntosMotorChico();
  // Biela de 100 mm con carrera de 80: es menos de 1,6 veces, y el pistón pegaría con el cigüeñal al bajar. La arregla una de 130 a 175 mm.
  const corta = { carrera: 80, largo: 100, alto: 200 };
  // Carrera de 40 y biela de 65: la relación vale, pero el pistón queda tan abajo que se sale del cilindro.
  const bajo = { carrera: 40, largo: 65 };
  const cubo: PiezaColocada = { uid: 'x1', tipo: 'bloque', posicion: [0.06, p.eje[1], 0], rotacion: [0, 0, 0], enGrilla: false, parametros: { escala: [0.1, 0.1, 0.1], ahusado: 0, densidadKgM3: 700 } };
  const sinVolante = sin(g, U.volante);
  return {
    'sin-ciguenal': { grafo: sin(g, U.ciguenal, U.volante), esperada: falta('sin-ciguenal', U.bloque, null, K.bloque.apoyo, p.eje) },
    'sin-biela': { grafo: sin(g, U.biela), esperada: falta('sin-biela', U.ciguenal, null, K.ciguenal.munequilla, p.munequilla) },
    'sin-piston': { grafo: sin(g, U.piston), esperada: falta('sin-piston', U.biela, null, K.biela.cabeza, p.bulon) },
    'sin-culata': { grafo: sin(g, U.culata), esperada: falta('sin-culata', U.bloque, null, K.bloque.tapa, p.tapa) },
    'sin-unir': { grafo: { ...g, uniones: g.uniones.filter((u) => u.uid !== 'u4') }, esperada: falta('sin-unir', U.biela, U.piston, K.biela.cabeza, p.bulon) },
    'biela-no-da-la-vuelta': { grafo: motorChico(corta), esperada: falta('biela-no-da-la-vuelta', U.biela, U.ciguenal, K.biela.pie, puntosMotorChico(corta).munequilla) },
    'tope-corta-la-carrera': { grafo: motorChico(bajo), esperada: falta('tope-corta-la-carrera', U.bloque, U.piston, K.bloque.cilindro, puntosMotorChico(bajo).cilindro) },
    'ciguenal-choca': { grafo: { ...sinVolante, piezas: [...sinVolante.piezas, cubo] }, esperada: falta('ciguenal-choca', U.ciguenal, 'x1', null, p.eje) },
    'sin-tanque': { grafo: sin(g, U.tanque), esperada: falta('sin-tanque', U.bloque, null, null, p.eje) },
    'tanque-sin-cable': { grafo: { ...g, cables: [] }, esperada: falta('tanque-sin-cable', U.bloque, U.tanque, null, p.eje) },
    'tanque-vacio': { grafo: g, esperada: falta('tanque-vacio', U.tanque, U.bloque, null, [0, 0.25, -0.5]), litros: { [U.tanque]: 0 } },
  };
})();

/** Lo que diría la guía del motor sin biela y del motor entero. */
export const DIAGNOSTICO_SIN_BIELA_EJEMPLO: DiagnosticoMotor = {
  bloque: U.bloque,
  faltas: [
    {
      ...FALTAS_MOTOR_CHICO_EJEMPLO['sin-biela'].esperada,
      titulo: 'Falta la biela',
      texto: 'Falta la biela: va entre el cigüeñal y el pistón. Con esta carrera, de 80 a 110 mm.',
      accion: { tipo: 'tomar', papel: 'biela' },
      completar: { puede: true, piezas: ['biela'] },
    },
  ],
  cadena: ESLABONES_MOTOR.map((eslabon) => ({ eslabon, estado: eslabon === 'munequilla' ? 'ahora' : eslabon === 'bulon' ? 'pendiente' : 'hecho' })),
  listo: false,
  aMedias: 1,
};
export const DIAGNOSTICO_LISTO_EJEMPLO: DiagnosticoMotor = { bloque: U.bloque, faltas: [], cadena: ESLABONES_MOTOR.map((eslabon) => ({ eslabon, estado: 'hecho' })), listo: true, aMedias: 0 };
