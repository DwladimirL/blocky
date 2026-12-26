// Nodo `piezas-transmision` (F19, D-174): las cuatro piezas que llevan la fuerza del motor a las ruedas: acople, caja de cambios, cardán y diferencial. Aquí van su caja de choque, sus
// bridas y su configuración de fábrica; el dibujo va aparte (`src/render/transmision.ts`, D-181) y la fuerza la calcula `src/transmision/`. Marco local: el giro entra por `z+` y sale por
// `z-`; en el diferencial sale por los dos lados.
import type { DefinicionPieza } from '../../contratos/catalogo';
import type { Vec3 } from '../../contratos/comunes';
import type { Conector } from '../../contratos/conectores';
import { CAMPOS_TRANSMISION, type ConfigDePapel, type ConfigTransmisionCompleta, type PapelTransmision, type PiezaTransmision } from '../../contratos/transmision';
import { aLaMedida, masaEmbragueKg, parCardanNm, parDiferencialNm, parEmbragueNm, type ConfigTransmision as ConfigF21 } from '../../taller-motores/transmision';
import { masaCajaKg } from '../../taller-motores/transmision/caja';
import { masaCardanKg } from '../../taller-motores/transmision/cardan';
import { masaDiferencialKg } from '../../taller-motores/transmision/diferencial';

/** El id de cada pieza en el catálogo. */
export const TIPO_DE_TRANSMISION = { acople: 'acople', caja: 'caja-marchas', cardan: 'cardan', diferencial: 'diferencial' } as const satisfies Record<PapelTransmision, string>;

/** El lado de las piezas y lo que miden a lo largo del giro, en m (D-174). El cardán, el de una sin estirar. */
export const LADO_TRANSMISION_M = 0.5;
export const LARGO_ACOPLE_M = 0.25;
export const LARGO_CARDAN_SUELTO_M = 1;
const GRUESO_CARDAN_M = 0.125;

/** Lo que mide la caja a lo largo según sus marchas: más engranes piden más sitio (D-174). Pura. */
export const largoDeCajaM = (marchas: number): number => (marchas >= 7 ? 1 : marchas >= 5 ? 0.75 : 0.5);

/** Desde este diámetro el acople y el diferencial no caben en 0,5 m, y su caja de choque crece (D-174). */
export const DIAMETRO_GRANDE_MM = 450;
export const LADO_GRANDE_M = 0.75;

/** El motor para el que vienen medidas de fábrica: el de un carro común. Al unirse a otro quedan a la medida de ese. */
const MOTOR_DE_FABRICA = { parMaxNm: 240, rpmCorte: 6500 } as const;

/** Lo que las fórmulas de F21 llevan y las piezas no: el nombre de la caja y el largo del cardán. */
export type ConfigConLargo = ConfigTransmisionCompleta & Pick<ConfigF21, 'nombreCaja' | 'cardanLargoM'>;

/** La transmisión entera como viene de fábrica. */
export const TRANSMISION_DE_FABRICA: ConfigConLargo = aLaMedida<ConfigConLargo>(
  {
    nombreCaja: 'Caja de cambios',
    acople: 'embrague',
    embragueDiametroMm: 240,
    embragueDiscos: 1,
    convertidorDiametroMm: 280,
    convertidorBloqueo: true,
    marchas: [3.6, 2.1, 1.4, 1, 0.8],
    reversa: 3.4,
    cambioMs: 250,
    engranes: 'helicoidales',
    engraneTamanoMm: 90,
    engraneAnchoMm: 25,
    cardanMaterial: 'acero',
    cardanDiametroMm: 70,
    cardanParedMm: 2,
    cardanLargoM: LARGO_CARDAN_SUELTO_M,
    diferencial: 'abierto',
    coronaMm: 200,
    relacionFinal: 3.7,
  },
  MOTOR_DE_FABRICA.parMaxNm,
  MOTOR_DE_FABRICA.rpmCorte,
);

/** Los campos de una pieza, de una configuración entera. Pura. */
export function camposDe<P extends PapelTransmision>(papel: P, config: ConfigTransmisionCompleta): ConfigDePapel<P> {
  return Object.fromEntries(CAMPOS_TRANSMISION[papel].map((c) => [c, config[c]])) as unknown as ConfigDePapel<P>;
}

const RADIO_BRIDA_M = 0.06;
const GRUESO_BRIDA_M = 0.02;
const ADELANTE: Vec3 = [0, 0, 1];
const ATRAS: Vec3 = [0, 0, -1];

/** Una brida: la cara redonda con tornillos por donde pasa el giro. `punto`: el de unión con que se guarda, si no es el suyo propio. */
export const brida = (id: string, posicion: Vec3, eje: Vec3, punto: string = id, radioM: number = RADIO_BRIDA_M): Conector => ({ id, clase: 'brida', sexo: 'macho', posicion, eje, radioM, largoM: Math.min(GRUESO_BRIDA_M, radioM), punto });

const deUnaSalida = (largoM: number): Conector[] => [brida('z+', [0, 0, largoM / 2], ADELANTE), brida('z-', [0, 0, -largoM / 2], ATRAS)];

const LADO = LADO_TRANSMISION_M;
const F = TRANSMISION_DE_FABRICA;

function pieza(papel: PapelTransmision, d: Pick<DefinicionPieza, 'nombre' | 'descripcion' | 'stats'> & { kg: number; medidas: Vec3; bridas: Conector[]; salidas?: string[] }): DefinicionPieza {
  return {
    id: TIPO_DE_TRANSMISION[papel],
    nombre: d.nombre,
    descripcion: d.descripcion,
    categoria: 'transmision-armada',
    masa: { modo: 'fija', kg: Math.round(d.kg * 10) / 10 },
    collider: { tipo: 'caja', medidas: d.medidas },
    conectores: d.bridas,
    // `base`: por donde se sostiene de la estructura.
    puntosUnion: [...d.bridas.map((c) => ({ id: c.punto, posicion: c.posicion, normal: c.eje, tipos: ['fija' as const] })), { id: 'base', posicion: [0, -d.medidas[1] / 2, 0], normal: [0, -1, 0], tipos: ['fija'] }],
    stats: d.stats,
    energia: { produccionW: 0, consumoW: 0, capacidadWh: 0 },
    accion: 'ninguna',
    material: 'acero',
    piezaTransmision: { papel, entrada: 'z+', salidas: d.salidas ?? ['z-'], fabrica: camposDe(papel, F) } as PiezaTransmision,
  };
}

export const PIEZAS_TRANSMISION_ARMADA: DefinicionPieza[] = [
  pieza('acople', {
    nombre: 'Acople',
    descripcion: 'Va pegado al motor y lo suelta de la caja para arrancar y cambiar de marcha. Embrague: un disco que se frota. Convertidor: aceite que empuja y multiplica la fuerza al salir. Queda a la medida de tu motor.',
    // Con su volante y su campana.
    kg: 2 * masaEmbragueKg(F),
    medidas: [LADO, LADO, LARGO_ACOPLE_M],
    bridas: deUnaSalida(LARGO_ACOPLE_M),
    stats: [{ clave: 'parAcople', nombre: 'Par que pasa', valor: Math.round(parEmbragueNm(F)), unidad: 'N·m' }],
  }),
  pieza('caja', {
    nombre: 'Caja de cambios',
    descripcion: 'Va después del acople. Una marcha corta empuja más fuerte y corre menos; una larga, al revés. De 1 a 9 marchas y reversa: con más, la caja es más larga y pesa más.',
    kg: masaCajaKg(F),
    medidas: [LADO, LADO, largoDeCajaM(F.marchas.length)],
    bridas: deUnaSalida(largoDeCajaM(F.marchas.length)),
    stats: [
      { clave: 'marchas', nombre: 'Marchas', valor: F.marchas.length, unidad: 'marchas' },
      { clave: 'relacionCorta', nombre: 'Fuerza en 1.ª', valor: F.marchas[0]!, unidad: '×' },
    ],
  }),
  pieza('cardan', {
    nombre: 'Cardán',
    descripcion: 'El tubo que lleva el giro de la caja al diferencial. Su largo sale solo: se estira entre las dos bridas. Más largo aguanta menos vueltas; más grueso, más fuerza.',
    kg: masaCardanKg(F),
    medidas: [GRUESO_CARDAN_M, GRUESO_CARDAN_M, LARGO_CARDAN_SUELTO_M],
    bridas: deUnaSalida(LARGO_CARDAN_SUELTO_M),
    stats: [{ clave: 'parCardan', nombre: 'Par que aguanta', valor: Math.round(parCardanNm(F)), unidad: 'N·m' }],
  }),
  pieza('diferencial', {
    nombre: 'Diferencial',
    descripcion: 'Va entre dos ruedas en línea y sus dos ejes salen solos. Reparte el giro para que cada rueda vaya a su paso en una curva. Una relación final más alta empuja más y corre menos.',
    kg: masaDiferencialKg(F),
    medidas: [LADO, LADO, LADO],
    bridas: [brida('z+', [0, 0, LADO / 2], ADELANTE), brida('x+', [LADO / 2, 0, 0], [1, 0, 0]), brida('x-', [-LADO / 2, 0, 0], [-1, 0, 0])],
    salidas: ['x+', 'x-'],
    stats: [
      { clave: 'relacionFinal', nombre: 'Relación final', valor: F.relacionFinal, unidad: '×' },
      { clave: 'parDiferencial', nombre: 'Par que aguanta', valor: Math.round(parDiferencialNm(F)), unidad: 'N·m' },
    ],
  }),
];

const PAPEL_DE_TIPO = new Map<string, PapelTransmision>(Object.entries(TIPO_DE_TRANSMISION).map(([papel, tipo]) => [tipo, papel as PapelTransmision]));
/** Qué pieza de la transmisión es un tipo del catálogo, o null. Pura. */
export const papelDeTransmision = (tipo: string): PapelTransmision | null => PAPEL_DE_TIPO.get(tipo) ?? null;
