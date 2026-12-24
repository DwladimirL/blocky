// `mecanica-motor` para el motor armado a mano (F6 tanda 3, D-63): de lo que `reconocer-mecanismos` midió en el armado (diámetro de cada cilindro, carrera de su
// manivela, largo de su biela) sale una `ConfiguracionMotorCilindros` equivalente, y con ella las cifras de siempre (`calcularMotorCilindros`): par, potencia,
// curva, consumo y detonación con las mismas fórmulas que el motor por parámetros (criterio 9b). Nada aquí sabe qué ejemplo lo llama (criterio 10). Puro.
import type { CilindroMotor, ConfiguracionMotorCilindros, DefinicionPieza, IdMaterial, MecanicaMotor, ResultadoMotorCilindros } from '../../contratos/catalogo';
import { MECANICA_POR_DEFECTO, medidaDe } from '../../contratos/catalogo';
import type { Uid } from '../../contratos/comunes';
import type { GrafoVehiculo, PiezaColocada } from '../../contratos/vehiculo';
import { calcularMotorCilindros } from './calculo';
import { PARED_ENTRE_CILINDROS_MM, RANGOS_MOTOR } from './rangos';

/** Lo que el jugador ajusta en una pieza cilindro: su diámetro, la mecánica (compresión, mezcla y avance) y el material. */
export interface AjusteCilindro {
  diametroMm: number;
  mecanica: MecanicaMotor;
  material?: IdMaterial;
}

/** ¿Es una pieza cilindro de combustión? (la que declara `cilindro`). */
export const esCilindroCombustion = (d: DefinicionPieza | undefined): d is DefinicionPieza & { cilindro: NonNullable<DefinicionPieza['cilindro']> } => !!d?.cilindro;

/**
 * El ajuste de una pieza cilindro colocada: el de `PiezaColocada.motor` (su primer cilindro da el diámetro; su `mecanica`, la compresión, la mezcla y el avance)
 * o, si falta, el de fábrica. En una pieza que se ajusta por medidas (F17, D-151) el diámetro es siempre
 * su medida `diametro`: es el que tienen su forma y su pistón. El diámetro se recorta al rango de la pieza. El
 * largo de la biela de la mecánica no cuenta: lo da la biela armada.
 */
export function ajusteDeCilindro(d: DefinicionPieza, p: Pick<PiezaColocada, 'motor' | 'material' | 'medidas'>): AjusteCilindro {
  const c = d.cilindro!;
  const medida = d.medidas?.find((m) => m.id === 'diametro');
  const pedido = medida ? medidaDe(medida, p) : p.motor?.cilindros[0]?.diametroMm;
  const diametroMm = Math.min(c.rangoDiametroMm[1], Math.max(c.rangoDiametroMm[0], Number.isFinite(pedido) ? pedido! : c.diametroMm));
  const material = p.motor?.material ?? p.material ?? d.material;
  return { diametroMm, mecanica: { ...MECANICA_POR_DEFECTO, ...(p.motor?.mecanica ?? {}) }, ...(material ? { material } : {}) };
}

/** Separación entre cilindros en la configuración equivalente, en mm: la de dos del diámetro más grande con su pared, para que nunca «choquen» en la cuenta. */
const SEPARACION_EQUIVALENTE_MM = RANGOS_MOTOR.diametroMm[1] + PARED_ENTRE_CILINDROS_MM + 2;

/** Un cilindro tal como se armó: su diámetro (de la pieza), la carrera de su manivela y el largo de su biela, en mm. */
export interface MedidasCilindroArmado {
  diametroMm: number;
  carreraMm: number;
  largoBielaMm: number;
}

/**
 * La configuración paramétrica equivalente de un motor armado: un cilindro por cada uno armado, con su diámetro y su carrera, en línea y separados lo justo
 * (la posición y el ángulo de bancada no cambian el par: dónde está cada pieza ya lo decidió el armado). La biela es la del primer cilindro; compresión, mezcla
 * y avance, los del `ajuste` (el del primer cilindro). Un motor de un cilindro de 80 × 80 mm con biela de 144 mm da lo mismo que el paramétrico de esas medidas.
 */
export function configuracionEquivalente(cilindros: MedidasCilindroArmado[], ajuste: Pick<AjusteCilindro, 'mecanica' | 'material'>): ConfiguracionMotorCilindros {
  const lista: CilindroMotor[] = cilindros.map((c, i) => ({
    posicionMm: RANGOS_MOTOR.diametroMm[1] / 2 + 1 + i * SEPARACION_EQUIVALENTE_MM,
    anguloBancadaGrados: 0,
    diametroMm: c.diametroMm,
    carreraMm: c.carreraMm,
  }));
  const largoBielaMm = cilindros[0]?.largoBielaMm ?? ajuste.mecanica.largoBielaMm;
  return { cilindros: lista, ...(ajuste.material ? { material: ajuste.material } : {}), mecanica: { ...ajuste.mecanica, largoBielaMm } };
}

/** Las cifras de un motor armado: las de su configuración equivalente, con `calcularMotorCilindros` (las mismas fórmulas que el paramétrico). */
export const cifrasMotorArmado = (m: { configuracion: ConfiguracionMotorCilindros }): ResultadoMotorCilindros => calcularMotorCilindros(m.configuracion);

/** Los tanques unidos por cable (directo o a través de otras piezas cableadas) a una pieza: de ahí toma combustible el cilindro. */
export function tanquesCableados(grafo: GrafoVehiculo, esTanque: (tipo: string) => boolean, uid: Uid): Uid[] {
  const vecinos = new Map<Uid, Uid[]>();
  for (const c of grafo.cables) {
    vecinos.set(c.desde, [...(vecinos.get(c.desde) ?? []), c.hasta]);
    vecinos.set(c.hasta, [...(vecinos.get(c.hasta) ?? []), c.desde]);
  }
  const visto = new Set<Uid>([uid]);
  const cola = [uid];
  while (cola.length > 0) for (const v of vecinos.get(cola.pop()!) ?? []) if (!visto.has(v)) (visto.add(v), cola.push(v));
  return grafo.piezas.filter((p) => visto.has(p.uid) && esTanque(p.tipo)).map((p) => p.uid);
}
