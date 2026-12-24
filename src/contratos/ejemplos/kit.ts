// Datos de ejemplo de `src/contratos/kit.ts` (F18, D-159 a D-162): el kit del motor de un cilindro con sus etapas, armado con las piezas del juego, y el mismo a medio armar
// con una pieza en cada estado que no cuenta. Con ellos el bloque KIT compara, dibuja y pone sin esperar a que se puedan crear kits.
import type { ParejaUnida } from '../conectores';
import type { Uid, Vec3 } from '../comunes';
import type { MedidasPieza } from '../catalogo';
import type { ComparacionKit, EstadoPiezaKit, KitVehiculo, SitioKit } from '../kit';
import { CONECTORES_MOTOR as K, TIPO_DE_PAPEL } from '../motor-chico';
import type { GrafoVehiculo, PiezaColocada, Union } from '../vehiculo';

/** Los uids del kit de ejemplo. El chasis y el tanque son de afuera; las otras seis, del conjunto `motor-1`. */
export const UIDS_KIT_MOTOR = { chasis: 'b1', tanque: 't1', bloque: 'm1', ciguenal: 'c1', biela: 'd1', piston: 'p1', culata: 'k1', volante: 'v1' } as const satisfies Record<string, Uid>;
const U = UIDS_KIT_MOTOR;
const CONJUNTO = 'motor-1';
const X: Vec3 = [1, 0, 0];

const pieza = (uid: Uid, tipo: string, posicion: Vec3, mas: Partial<PiezaColocada> = {}): PiezaColocada => ({ uid, tipo, posicion, rotacion: [0, 0, 0], enGrilla: true, ...mas });
const deMotor = (uid: Uid, papel: keyof typeof TIPO_DE_PAPEL, y: number, medidas?: MedidasPieza, x = 0): PiezaColocada =>
  pieza(uid, TIPO_DE_PAPEL[papel], [x, y, 0], { conjunto: CONJUNTO, ...(medidas ? { medidas } : {}) });

type Lado = [pieza: Uid, punto: string, conector: string];
const union = (uid: Uid, tipo: Union['tipo'], [a, pa, ca]: Lado, [b, pb, cb]: Lado, clases: [ParejaUnida['a']['clase'], ParejaUnida['b']['clase']], mas: Partial<Union> = {}): Union => ({
  uid,
  tipo,
  a: { pieza: a, punto: pa },
  b: { pieza: b, punto: pb },
  conector: { a: { id: ca, clase: clases[0] }, b: { id: cb, clase: clases[1] } },
  ...mas,
});

/** Las etapas: la base, que es de afuera, y tres del motor, que se arman en la mesa. */
export const KIT_MOTOR_ETAPAS_EJEMPLO: KitVehiculo = {
  etapas: [
    { id: 'base', nombre: 'La base y el tanque', piezas: [U.chasis, U.tanque] },
    { id: 'ciguenal', nombre: 'Bloque y cigüeñal', piezas: [U.bloque, U.ciguenal] },
    { id: 'piston', nombre: 'Biela y pistón', piezas: [U.biela, U.piston] },
    { id: 'cierre', nombre: 'Culata y volante', piezas: [U.culata, U.volante] },
  ],
};

/** El kit entero: un motor de 70 mm de diámetro y 80 de carrera sobre un chasis, con su tanque. Terminado, gira en el banco. */
export const KIT_MOTOR_EJEMPLO: GrafoVehiculo = {
  nombre: 'Motor de un cilindro',
  piezas: [
    pieza(U.chasis, 'bloque', [0, 0.25, 0]),
    pieza(U.tanque, 'tanque-combustible', [0, 0.25, -0.5]),
    deMotor(U.bloque, 'bloque', 0.655, { alto: 230, diametro: 70 }),
    deMotor(U.ciguenal, 'ciguenal', 0.58, { carrera: 80 }),
    deMotor(U.biela, 'biela', 0.695, { largo: 150 }),
    deMotor(U.piston, 'piston', 0.77, { diametro: 70 }),
    deMotor(U.culata, 'culata', 0.83, { diametro: 70 }),
    deMotor(U.volante, 'volante', 0.58, undefined, 0.0625),
  ],
  uniones: [
    { uid: 'u1', tipo: 'fija', a: { pieza: U.chasis, punto: 'z-' }, b: { pieza: U.tanque, punto: 'z+' } },
    union('u2', 'fija', [U.chasis, 'y+', 'boton-y+:169'], [U.bloque, 'base', 'base-base1'], ['boton', 'boton']),
    union('u3', 'bisagra', [U.bloque, K.bloque.apoyo, K.bloque.apoyo], [U.ciguenal, K.ciguenal.munon, K.ciguenal.munon], ['agujero', 'eje'], { ancla: [0, 0.58, 0], eje: X }),
    union('u4', 'bisagra', [U.ciguenal, K.ciguenal.munequilla, K.ciguenal.munequilla], [U.biela, K.biela.pie, K.biela.pie], ['eje', 'agujero'], { ancla: [0, 0.62, 0], eje: X }),
    union('u5', 'corredera', [U.bloque, K.bloque.cilindro, K.bloque.cilindro], [U.piston, K.piston.costado, K.piston.costado], ['camisa', 'embolo'], {
      ancla: [0, 0.715, 0],
      eje: [0, 1, 0],
      recorrido: [-0.13, 0.02],
    }),
    union('u6', 'bisagra', [U.biela, K.biela.cabeza, K.biela.cabeza], [U.piston, K.piston.bulon, K.piston.bulon], ['agujero', 'eje'], { ancla: [0, 0.77, 0], eje: X }),
    union('u7', 'fija', [U.bloque, K.bloque.tapa, 'boton-tapa1'], [U.culata, K.culata.base, 'base-base1'], ['boton', 'boton']),
    union('u8', 'fija', [U.ciguenal, K.ciguenal.punta2, 'boton-punta-27'], [U.volante, K.volante.cubo, 'base-cubo17'], ['boton', 'boton']),
  ],
  cables: [{ uid: 'e1', desde: U.tanque, hasta: U.bloque }],
  controles: [{ pieza: U.bloque, accion: 'acelerar', invertir: false }],
  anclaBanco: U.chasis,
  conjuntos: [{ id: CONJUNTO, nombre: 'Motor', posicion: [0, 0.655, 0], rotacion: [0, 0, 0] }],
  kit: KIT_MOTOR_ETAPAS_EJEMPLO,
};

/** Lo armado con esas piezas: un vehículo normal, sin etapas, y sin lo que tocaba a las que faltan. */
function armadoCon(uids: readonly Uid[]): GrafoVehiculo {
  const { kit: _etapas, anclaBanco: _ancla, conjuntos, ...g } = structuredClone(KIT_MOTOR_EJEMPLO);
  const hay = new Set(uids);
  const piezas = g.piezas.filter((p) => hay.has(p.uid));
  return {
    ...g,
    piezas,
    uniones: g.uniones.filter((u) => hay.has(u.a.pieza) && hay.has(u.b.pieza)),
    cables: g.cables.filter((c) => hay.has(c.desde) && hay.has(c.hasta)),
    controles: g.controles.filter((c) => hay.has(c.pieza)),
    anclaBanco: U.chasis,
    ...(piezas.some((p) => p.conjunto) ? { conjuntos } : {}),
  };
}

/** Un armado a medias donde `pieza` está en `estado`; las etapas de antes están hechas. */
export interface CasoPiezaKit {
  armado: GrafoVehiculo;
  /** El uid en la referencia, que en estos ejemplos es también el de la pieza armada. */
  pieza: Uid;
  estado: EstadoPiezaKit;
  /** El índice de su etapa, que es la de ahora. */
  etapa: number;
}

const HASTA_PISTON: readonly Uid[] = [U.chasis, U.tanque, U.bloque, U.ciguenal, U.biela, U.piston];
const cambiada = (g: GrafoVehiculo, uid: Uid, cambio: Partial<PiezaColocada>): GrafoVehiculo => ({ ...g, piezas: g.piezas.map((p) => (p.uid === uid ? { ...p, ...cambio } : p)) });

/** Un caso por cada estado que no cuenta. */
export const CASOS_KIT_EJEMPLO: Record<Exclude<EstadoPiezaKit, 'hecha'>, CasoPiezaKit> = (() => {
  const conCulata = armadoCon([...HASTA_PISTON, U.culata]);
  return {
    falta: { armado: armadoCon(HASTA_PISTON), pieza: U.culata, estado: 'falta', etapa: 3 },
    // En su lugar y apoyada, pero nada la sostiene.
    'sin-unir': { armado: { ...conCulata, uniones: conCulata.uniones.filter((u) => u.uid !== 'u7') }, pieza: U.culata, estado: 'sin-unir', etapa: 3 },
    'otra-medida': { armado: cambiada(conCulata, U.culata, { medidas: { diametro: 50 } }), pieza: U.culata, estado: 'otra-medida', etapa: 3 },
    // Unida, pero corrida 25 mm (un botón de la cuadrícula fina).
    'fuera-de-lugar': { armado: cambiada(conCulata, U.culata, { posicion: [0.025, 0.83, 0] }), pieza: U.culata, estado: 'fuera-de-lugar', etapa: 3 },
  };
})();

/** El kit con las dos primeras etapas hechas y una pieza de más, y lo que da compararlo. */
export const KIT_A_MEDIAS_EJEMPLO: { armado: GrafoVehiculo; comparacion: ComparacionKit } = (() => {
  const armado = armadoCon([U.chasis, U.tanque, U.bloque, U.ciguenal]);
  armado.piezas.push(pieza('x1', 'bloque', [2, 0.25, 0]));
  // Las ocho piezas son distintas: cada una con su firma. La de verdad la calcula quien compara.
  const hecha = (uid: Uid) => ({ pieza: uid, estado: 'hecha' as const, puesta: uid, motivo: null, firma: uid });
  const falta = (uid: Uid, nombre: string) => ({ pieza: uid, estado: 'falta' as const, puesta: null, motivo: `Falta ${nombre}.`, firma: uid });
  const [base, ciguenal, piston, cierre] = KIT_MOTOR_ETAPAS_EJEMPLO.etapas.map(({ id, nombre }) => ({ id, nombre })) as [{ id: string; nombre: string }, { id: string; nombre: string }, { id: string; nombre: string }, { id: string; nombre: string }];
  return {
    armado,
    comparacion: {
      etapas: [
        { ...base, piezas: [hecha(U.chasis), hecha(U.tanque)] },
        { ...ciguenal, piezas: [hecha(U.bloque), hecha(U.ciguenal)] },
        { ...piston, piezas: [falta(U.biela, 'la biela'), falta(U.piston, 'el pistón')] },
        { ...cierre, piezas: [falta(U.culata, 'la culata'), falta(U.volante, 'el volante')] },
      ],
      actual: 2,
      huecos: [],
      deMas: ['x1'],
    },
  };
})();

/** El sitio del pistón con todo lo de antes puesto: se une al bloque y a la biela, y se cruza con el bloque, el cigüeñal y la biela, que en la referencia también lo hacen. */
export const SITIO_PISTON_EJEMPLO: { armado: GrafoVehiculo; sitio: SitioKit } = {
  armado: armadoCon([U.chasis, U.tanque, U.bloque, U.ciguenal, U.biela]),
  sitio: {
    pieza: KIT_MOTOR_EJEMPLO.piezas.find((p) => p.uid === U.piston)!,
    uniones: KIT_MOTOR_EJEMPLO.uniones.filter((u) => u.b.pieza === U.piston),
    controles: [],
    cables: [],
    ignorar: [U.bloque, U.ciguenal, U.biela],
  },
};
