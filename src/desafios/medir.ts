// Nodo `desafios` · lo común a los medidores: la muestra que llega de la prueba, los datos de la creación y cómo se arma un resultado.
// Puro (sin DOM ni física): la prueba (o las pruebas unitarias) pasa una muestra por paso y el medidor dice «Logrado» o «Falta» con su cifra.
import type { BuscarDef } from '../vehiculo/geometria';
import { masaKg } from '../vehiculo/geometria';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import type { Cifra } from '../contratos/stats';
import { cumple, type CondicionDesafio, type Desafio, type ResultadoIntento } from '../contratos/desafios';
import { META_VUELTA_POR_DEFECTO_S } from '../contratos/catalogo';
import { formatear } from '../ui/cifras';

/** Lo que el medidor lee de la prueba en cada paso. Sale de `SesionPrueba` (tiempo, telemetría) y de la pose del chasis; no toca la física. */
export interface MuestraDesafio {
  /** Segundos de prueba desde que empezó o desde el último reinicio (si baja, la prueba se reinició y el intento empieza de nuevo). */
  tiempoS: number;
  /** Posición del chasis en el mundo, en m (X izquierda, Y arriba, Z adelante). */
  posicion: readonly [number, number, number];
  velocidadKmh: number;
  /** Solo en el banco: lo que la telemetría dice de cada escape (`Telemetria.escapesBanco`). */
  escapes?: readonly { uid: string; periodoS: number; dientesAvanzados: number }[];
}

/** Lo que el medidor necesita saber de la creación al empezar (se lee del grafo, sin cambiarlo). */
export interface DatosCreacion {
  masaKg: number;
  /** Cada escape de la creación: dientes de su rueda y la vuelta que debería dar, en s (el minutero: 60 s). */
  escapes: { uid: string; dientes: number; metaVueltaS: number }[];
}

/** Lee de la creación lo que piden los medidores. */
export function datosDeCreacion(g: GrafoVehiculo, def: BuscarDef): DatosCreacion {
  let masa = 0;
  const escapes: DatosCreacion['escapes'] = [];
  for (const p of g.piezas) {
    const d = def(p.tipo);
    if (!d) continue;
    masa += masaKg(d, p);
    const e = p.escape ?? d.acople?.escape;
    if (e) escapes.push({ uid: p.uid, dientes: e.dientes, metaVueltaS: e.metaVueltaS ?? META_VUELTA_POR_DEFECTO_S });
  }
  return { masaKg: masa, escapes };
}

export interface Medidor {
  /** Suma una muestra de la prueba. */
  muestra(m: MuestraDesafio): void;
  /** true en cuanto el intento quedó decidido («Logrado», o el reloj ya midió su minuto): la placa puede salir sin esperar a que se salga de la prueba. */
  readonly decidido: boolean;
  /** El resultado ahora. `cortada`: la prueba terminó (se volvió al taller) antes de decidirse. */
  resultado(cortada: boolean): ResultadoIntento;
}

/** Texto de una cifra con su unidad: «143 m», «—». */
export function conUnidad(valor: number | null, unidad: string, decimales: number): string {
  return valor === null ? '—' : `${formatear(valor, decimales)} ${unidad}`;
}

/** La cifra alcanzada de una condición (medida, no estimada). */
export function cifraDe(c: CondicionDesafio, valor: number | null, motivo?: string): Cifra {
  const nombre = c.magnitud.charAt(0).toUpperCase() + c.magnitud.slice(1);
  return { nombre, valor, unidad: c.unidad, estimada: false, queLaMueve: c.queLaMueve, decimales: c.decimales, ...(valor === null ? { motivo: motivo ?? 'La prueba no llegó a medirla.' } : {}) };
}

/** La meta de una condición como cifra. */
export function metaDe(c: CondicionDesafio): Cifra {
  return { nombre: 'Meta', valor: c.meta, unidad: c.unidad, estimada: false, queLaMueve: c.queLaMueve, decimales: c.decimales };
}

/** El texto corto de un resultado: «Logrado: subiste 7,3 m de 7,3 m», «Falta: llegaste a 143 m de 200 m». */
export function textoCorto(r: ResultadoIntento): string {
  return `${r.estado === 'logrado' ? 'Logrado' : 'Falta'}: ${r.motivo}`;
}

/** Arma el resultado de una condición con el valor medido: «Logrado» si lo cumple. `frase` dice qué se logró o qué faltó. */
export function resultado(d: Desafio, c: CondicionDesafio, valor: number | null, duracionS: number, frase: string, motivoSinValor?: string): ResultadoIntento {
  return {
    desafio: d.id,
    estado: cumple(c, valor) ? 'logrado' : 'falta',
    alcanzada: cifraDe(c, valor, motivoSinValor),
    meta: metaDe(c),
    motivo: frase,
    duracionS,
  };
}

/** Distancia horizontal entre dos posiciones (X y Z), en m. */
export function distanciaHorizontalM(a: readonly [number, number, number], b: readonly [number, number, number]): number {
  return Math.hypot(a[0] - b[0], a[2] - b[2]);
}

/** Distancia entre dos posiciones, en m. */
export function distanciaM(a: readonly [number, number, number], b: readonly [number, number, number]): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/** Lo que todos los medidores hacen igual: detectar el reinicio de la prueba y llevar la duración. */
export abstract class MedidorBase implements Medidor {
  protected duracionS = 0;
  protected n = 0;
  constructor(protected readonly d: Desafio) {}

  muestra(m: MuestraDesafio): void {
    if (!Number.isFinite(m.tiempoS) || !m.posicion.every(Number.isFinite)) return;
    if (this.n > 0 && m.tiempoS + 1e-9 < this.duracionS) {
      this.n = 0;
      this.reiniciar();
    }
    this.duracionS = m.tiempoS;
    this.n++;
    this.medir(m);
  }

  abstract readonly decidido: boolean;
  protected abstract medir(m: MuestraDesafio): void;
  /** Vuelve a empezar (la prueba se reinició). */
  protected abstract reiniciar(): void;
  abstract resultado(cortada: boolean): ResultadoIntento;

  /** El resultado de una prueba que no midió nada. */
  protected sinMuestras(c: CondicionDesafio): ResultadoIntento {
    return resultado(this.d, c, null, 0, 'la prueba terminó antes de medir nada.', 'La prueba terminó antes de medir nada.');
  }
}
