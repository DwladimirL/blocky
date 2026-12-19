// Nodo `catalogo-piezas` (F13, D-122): la pieza «Hélice», una hélice de barco que el motor hace girar como a una rueda y que empuja solo dentro del agua.
// Su empuje es de `src/fisica/helice.ts`. Sumarla a la lista del catálogo, al tren motriz y a la paleta (tras Cinta, con `?f13`) lo hace BL-T13-CIERRE-A.
import type { DefinicionPieza, HelicePieza } from '../contratos/catalogo';
import { HELICE_DIAMETRO_MAX_M, HELICE_PASO_MAX_M } from '../contratos/catalogo';
import type { SentidoHelice } from '../contratos/vehiculo';
import { sentidoHeliceValido } from '../contratos/vehiculo';

/** Id de la pieza en el catálogo. */
export const ID_PIEZA_HELICE = 'helice';

/**
 * Diámetro y paso por defecto, en m: una hélice de fueraborda chico (Ø 0,30 m, paso 0,25 m, P/D ≈ 0,83). Con el motor eléctrico de 1 200 rpm avanza a
 * ≈ 5 m/s sin resbalar, ≈ 4,4 m/s de verdad con un barco de 200 kg (`tests/unit/f13/helice.test.ts`).
 */
export const HELICE_POR_DEFECTO: HelicePieza = { diametroM: 0.3, pasoM: 0.25 };

/** Rangos que se pueden elegir al ajustarla, en m: de una de modelo grande a la de una lancha. Dentro de los topes del contrato (5 m y 10 m). */
export const RANGOS_HELICE = { diametroM: [0.1, 1.2] as [number, number], pasoM: [0.05, 1.5] as [number, number] };

/** Largo del cubo a lo largo del eje, en m: el alto del cilindro del collider. */
export const LARGO_CUBO_HELICE_M = 0.12;

/** Masa de la hélice por defecto, en kg: una de aluminio de Ø 0,30 m pesa ≈ 2 kg (palas finas y cubo). */
export const MASA_HELICE_KG = 2;

/** Masa de una hélice de otro diámetro, en kg: crece con el cubo del diámetro (palas semejantes) desde la de por defecto. Pura. */
export function masaHeliceKg(diametroM: number): number {
  return MASA_HELICE_KG * (diametroM / HELICE_POR_DEFECTO.diametroM) ** 3;
}

/** Inercia de giro alrededor de su eje, en kg·m²: un disco lleno de su masa y su radio (cota alta; las palas la tienen menor). Para `parAcotadoNm`. Pura. */
export function inerciaHeliceKgM2(h: HelicePieza): number {
  const r = h.diametroM / 2;
  return 0.5 * masaHeliceKg(h.diametroM) * r * r;
}

/** Comprueba que los rangos caben en los topes del contrato (se usa en las pruebas). */
export const rangosDentroDelContrato = (): boolean =>
  RANGOS_HELICE.diametroM[1] <= HELICE_DIAMETRO_MAX_M && RANGOS_HELICE.pasoM[1] <= HELICE_PASO_MAX_M;

/**
 * La pieza «Hélice». El collider es el disco de las palas (cilindro con eje Z: empuja hacia +Z local, adelante). Se une al eje del motor por su cara de
 * adelante con una bisagra, como una rueda; gira al revés en su gemela espejada (`reflejo: 'giro'`), para que las dos empujen hacia el mismo lado.
 */
export const PIEZA_HELICE: DefinicionPieza = {
  id: ID_PIEZA_HELICE,
  nombre: 'Hélice',
  descripcion:
    'Hélice de barco. Gira con el motor, como una rueda, y empuja solo bajo el agua; fuera, 0 N. Más diámetro o más paso empujan más pero piden más par al motor.',
  // TODO(contrato): D-122 pide una categoría nueva; hasta que `CategoriaPieza` la tenga, se reconoce por el campo `helice`. Ver la entrega.
  categoria: 'estructura',
  reflejo: 'giro',
  masa: { modo: 'fija', kg: MASA_HELICE_KG },
  collider: { tipo: 'cilindro', radio: HELICE_POR_DEFECTO.diametroM / 2, alto: LARGO_CUBO_HELICE_M, eje: 'z' },
  // BL-VR-16: también `fija`, para que el taller la pueda colocar (`tipoUnionPara` da `fija` a todo lo que no es rueda) apoyada en la popa con su eje mirando
  // hacia adelante; la bisagra con el motor la pone «Unir al motor» de Ajustar · Hélice (`unirHeliceAlMotor`), como la de los planos de prueba.
  puntosUnion: [{ id: 'eje', posicion: [0, 0, LARGO_CUBO_HELICE_M / 2], normal: [0, 0, 1], tipos: ['bisagra', 'fija'] }],
  stats: [
    { clave: 'diametro', nombre: 'Diámetro', valor: HELICE_POR_DEFECTO.diametroM, unidad: 'm' },
    { clave: 'paso', nombre: 'Paso', valor: HELICE_POR_DEFECTO.pasoM, unidad: 'm' },
  ],
  energia: { produccionW: 0, consumoW: 0, capacidadWh: 0 },
  accion: 'girar',
  material: 'aluminio',
  helice: HELICE_POR_DEFECTO,
};

/** BL-VR-16: el paso de las barras de Ajustar · Hélice (−/+ y flechas), en m: 1 cm. «Más (2)» los da en mm. */
export const PASO_AJUSTE_HELICE_M = 0.01;

/** El diámetro y el paso de una hélice colocada: los suyos (`PiezaColocada.helice`) o los de su definición. Pura. */
export function heliceDePieza(p: { helice?: HelicePieza & { sentido?: SentidoHelice } }, d: DefinicionPieza | undefined): (HelicePieza & { sentido?: SentidoHelice }) | undefined {
  return p.helice ?? d?.helice;
}

/** BL-T13-ARREGLOS: el sentido de giro de una hélice colocada (`derecha` si no trae). Pura. */
export function sentidoDeHelice(p: { helice?: { sentido?: unknown } }): SentidoHelice {
  return sentidoHeliceValido(p.helice?.sentido);
}

/** BL-T13-ARREGLOS: el signo con que gira en el dibujo, mirada desde atrás: +1 a la derecha (la de siempre), −1 a la izquierda. Pura. */
export const signoGiroHelice = (s: SentidoHelice): 1 | -1 => (s === 'izquierda' ? -1 : 1);

/**
 * BL-VR-16 (HE3): lleva un diámetro y un paso a sus rangos (`RANGOS_HELICE`), al mm. `recortada` dice qué se recortó, para avisarlo; un valor que no es un
 * número se queda con el de `base`. Pura.
 */
export function acotarHelice(
  h: Partial<HelicePieza> & { sentido?: SentidoHelice },
  base: HelicePieza & { sentido?: SentidoHelice } = HELICE_POR_DEFECTO,
): { helice: HelicePieza & { sentido?: SentidoHelice }; recortada: string | null } {
  const recortes: string[] = [];
  const uno = (v: number | undefined, def: number, [min, max]: [number, number], nombre: string): number => {
    const x = typeof v === 'number' && Number.isFinite(v) ? v : def;
    const r = Math.round(Math.min(max, Math.max(min, x)) * 1000) / 1000;
    if (Math.abs(r - x) > 0.0005) recortes.push(`${nombre} de ${String(min).replace('.', ',')} a ${String(max).replace('.', ',')} m`);
    return r;
  };
  // BL-T13-ARREGLOS: el sentido de giro se queda (el de `h` o el de `base`); sin sentido, no se escribe (la de siempre, `derecha`).
  const sentido = h.sentido ?? base.sentido;
  const helice = {
    diametroM: uno(h.diametroM, base.diametroM, RANGOS_HELICE.diametroM, 'el diámetro va'),
    pasoM: uno(h.pasoM, base.pasoM, RANGOS_HELICE.pasoM, 'el paso va'),
    ...(sentido ? { sentido: sentidoHeliceValido(sentido) } : {}),
  };
  return { helice, recortada: recortes.length ? `Fuera de rango: ${recortes.join('; ')}.` : null };
}

/** Las piezas de F13. Hoy, solo la hélice. */
export const PIEZAS_F13: DefinicionPieza[] = [PIEZA_HELICE];
