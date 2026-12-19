// Nodo `guardado-planos` · plano de ingeniería (BL-MJ-15): las medidas que se acotan, en mm, como `Cifra` (unidad, qué la sube o la baja, «—» con motivo).
// Largo (Z), ancho (X) y alto (Y) de la caja exacta del vehículo; distancia entre ejes (de la primera a la última fila de ruedas, en Z) y altura al suelo
// (de lo más bajo de las ruedas a lo más bajo de lo demás). Puro.
import type { Cifra } from '../../contratos/stats';
import { esRueda, type FormaDibujo } from './geometria';

/** Dos ruedas cuyo centro está a menos de esto en Z van en la misma fila (el mismo eje), en m. */
export const MISMO_EJE_M = 0.1;

export type ClaveMedida = 'largo' | 'ancho' | 'alto' | 'entreEjes' | 'alturaSuelo';

export interface MedidasDibujo {
  cifras: Record<ClaveMedida, Cifra>;
  /** Caja del vehículo en mm (marco del vehículo). */
  min: [number, number, number];
  max: [number, number, number];
  /** Z en mm de cada fila de ruedas (eje), de atrás hacia adelante. */
  ejesZMm: number[];
  /** Y en mm del suelo (lo más bajo de las ruedas) y de lo más bajo de lo demás, si los hay. */
  sueloYMm: number | null;
  bajoCuerpoYMm: number | null;
}

const mm = (m: number) => Math.round(m * 10000) / 10;

function cifra(nombre: string, valorMm: number | null, queLaMueve: string, motivo?: string): Cifra {
  return { nombre, valor: valorMm, unidad: 'mm', estimada: true, queLaMueve, decimales: 0, ...(valorMm === null && motivo ? { motivo } : {}) };
}

/** Las medidas del vehículo. Sin piezas, todas salen «—» con su motivo. Pura. */
export function medirVehiculo(formas: readonly FormaDibujo[]): MedidasDibujo {
  const vacio = formas.length === 0;
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (const f of formas) {
    min[0] = Math.min(min[0], f.min.x);
    min[1] = Math.min(min[1], f.min.y);
    min[2] = Math.min(min[2], f.min.z);
    max[0] = Math.max(max[0], f.max.x);
    max[1] = Math.max(max[1], f.max.y);
    max[2] = Math.max(max[2], f.max.z);
  }
  const sinPiezas = 'no hay piezas';
  const largo = vacio ? null : mm(max[2] - min[2]);
  const ancho = vacio ? null : mm(max[0] - min[0]);
  const alto = vacio ? null : mm(max[1] - min[1]);

  const ruedas = formas.filter(esRueda);
  const resto = formas.filter((f) => !esRueda(f));
  const zs = ruedas.map((r) => r.centro.z).sort((a, b) => a - b);
  const ejes: number[][] = [];
  for (const z of zs) {
    const ultimo = ejes[ejes.length - 1];
    if (ultimo && z - ultimo[ultimo.length - 1]! < MISMO_EJE_M) ultimo.push(z);
    else ejes.push([z]);
  }
  const ejesZ = ejes.map((e) => e.reduce((s, z) => s + z, 0) / e.length);
  const entreEjes =
    ejesZ.length >= 2 ? mm(ejesZ[ejesZ.length - 1]! - ejesZ[0]!) : null;
  const motivoEjes = vacio ? sinPiezas : ruedas.length === 0 ? 'no tiene ruedas' : 'tiene una sola fila de ruedas';

  const suelo = ruedas.length ? Math.min(...ruedas.map((r) => r.min.y)) : null;
  const bajo = resto.length ? Math.min(...resto.map((f) => f.min.y)) : null;
  const alturaSuelo = suelo !== null && bajo !== null ? mm(bajo - suelo) : null;
  const motivoSuelo = vacio ? sinPiezas : ruedas.length === 0 ? 'no tiene ruedas que lo apoyen en el suelo' : 'solo tiene ruedas';

  return {
    cifras: {
      largo: cifra('Largo', largo, 'Sube al poner piezas más adelante o más atrás; baja al acortarlo.', sinPiezas),
      ancho: cifra('Ancho', ancho, 'Sube al poner piezas más a los lados (ruedas, alas); baja al juntarlas.', sinPiezas),
      alto: cifra('Alto', alto, 'Sube con piezas más arriba o ruedas más grandes; baja al bajarlas.', sinPiezas),
      entreEjes: cifra('Distancia entre ejes', entreEjes, 'Sube al separar las ruedas de adelante y de atrás (más estable, gira más abierto); baja al juntarlas.', motivoEjes),
      alturaSuelo: cifra(
        'Altura al suelo',
        alturaSuelo,
        'Sube con ruedas más grandes o el chasis más arriba (pasa obstáculos); baja al bajar el chasis (más estable).',
        motivoSuelo,
      ),
    },
    min: vacio ? [0, 0, 0] : [mm(min[0]), mm(min[1]), mm(min[2])],
    max: vacio ? [0, 0, 0] : [mm(max[0]), mm(max[1]), mm(max[2])],
    ejesZMm: ejesZ.map(mm),
    sueloYMm: suelo === null ? null : mm(suelo),
    bajoCuerpoYMm: bajo === null ? null : mm(bajo),
  };
}

/** «1000 mm» o «— (motivo)», para la hoja y la lista. */
export function textoCifra(c: Cifra): string {
  return c.valor === null ? `— (${c.motivo ?? 'sin dato'})` : `${c.valor.toFixed(c.decimales)} ${c.unidad}`;
}
