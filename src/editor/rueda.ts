// Nodo `editor-construccion` (D-43): ajustar el radio y el ancho de una rueda ya colocada. Puro: calcula la medida nueva y las cifras de antes y después;
// no toca el modelo. El taller lo usa para la vista previa ▲▼ y para aplicar (entra por `ModeloVehiculo.fijarRueda`, un solo paso de deshacer).
// Todo es general: sirve a cualquier pieza con `rangosRueda`, sea cual sea su id.
import type { DefinicionPieza, RangosRueda } from '../contratos/catalogo';
import type { Uid } from '../contratos/comunes';
import type { CambioStat, Cifra, MejorSi } from '../contratos/stats';
import type { ConfiguracionRueda, GomaRueda, GrafoVehiculo, PiezaColocada } from '../contratos/vehiculo';
import { LLANTA_DEFECTO_PCT, LLANTA_MAX_PCT } from '../contratos/vehiculo';
import { datosDeCuesta } from '../diagnostico/diagnostico';
import { medidaDeRueda } from '../fisica/ruedas';
import { calcularHoja } from '../stats/calculo';
import type { BuscarDef } from '../vehiculo/geometria';
import { filaDeCambio } from './motor';

export type CampoRueda = 'radioM' | 'anchoM' | 'llantaPct';
export const CAMPOS_RUEDA: readonly CampoRueda[] = ['radioM', 'anchoM', 'llantaPct'];

/** Medida completa de una rueda: radio, ancho y llanta; la goma, solo si es la deportiva (ausente: de serie). */
export type MedidaRueda = Required<Omit<ConfiguracionRueda, 'goma'>> & Pick<ConfiguracionRueda, 'goma'>;

/** De cuánto en cuánto se mueven el radio y el ancho con − y +, en m (BL-MOD parte 7: de a 1 cm, para ruedas chicas). */
export const PASO_RUEDA_M = 0.01;
/** De cuánto en cuánto se mueve la llanta, en % del radio. */
export const PASO_LLANTA_PCT = 5;

export interface TextoCampoRueda {
  nombre: string;
  unidad: string;
  /** Una línea: qué lo sube y qué lo baja (toda cifra lo dice, RD-10). */
  queLaMueve: string;
}

export const TEXTOS_RUEDA: Record<CampoRueda, TextoCampoRueda> = {
  radioM: {
    nombre: 'Radio',
    unidad: 'm',
    queLaMueve: 'Sube la altura del vehículo y la velocidad máxima cuando manda el giro del motor; baja la fuerza en el suelo (par ÷ radio) y la aceleración. Pesa más cuanto más grande.',
  },
  anchoM: {
    nombre: 'Ancho',
    unidad: 'm',
    queLaMueve: 'Sube el agarre (acelera, frena y gira mejor) y la masa de la rueda; baja la frecuencia de la suspensión y sube el hundimiento por el peso extra.',
  },
  llantaPct: {
    nombre: 'Llanta',
    unidad: '% del radio',
    queLaMueve: 'Solo se ve: más llanta sube el aro del centro y baja la goma a la vista; menos, al revés. No cambia la masa, el agarre ni la velocidad.',
  },
};

/** ¿Tiene esta pieza radio y ancho que ajustar? (D-43: solo una rueda con `rangosRueda`.) */
export function esRuedaAjustable(def: DefinicionPieza | undefined): def is DefinicionPieza & { rangosRueda: RangosRueda } {
  return !!def && def.categoria === 'rueda' && !!def.rangosRueda;
}

export interface RangoMedida {
  min: number;
  max: number;
  paso: number;
}

export function rangoDeRueda(def: DefinicionPieza & { rangosRueda: RangosRueda }, campo: CampoRueda): RangoMedida {
  if (campo === 'llantaPct') return { min: 0, max: LLANTA_MAX_PCT, paso: PASO_LLANTA_PCT };
  const [min, max] = campo === 'radioM' ? def.rangosRueda.radioM : def.rangosRueda.anchoM;
  return { min, max, paso: PASO_RUEDA_M };
}

/** Un número en m con dos decimales (0,35), sin los restos de la coma flotante. */
const aCm = (x: number) => Math.round(x * 100) / 100;

/** La medida con que está esa rueda ahora: la elegida (recortada a sus rangos) o la de su collider. */
export function medidaActualDeRueda(def: DefinicionPieza, p: PiezaColocada): MedidaRueda {
  const l = p.rueda?.llantaPct;
  return {
    ...medidaDeRueda(def, p),
    llantaPct: typeof l === 'number' && Number.isFinite(l) ? Math.min(LLANTA_MAX_PCT, Math.max(0, l)) : LLANTA_DEFECTO_PCT,
    ...(p.rueda?.goma === 'deportiva' ? { goma: 'deportiva' as const } : {}),
  };
}

export interface CambioRueda {
  config: MedidaRueda;
  /** Si el valor pedido estaba fuera de rango y se recortó: «El radio va de 0,2 a 0,8 m.». */
  aviso?: string;
}

const coma = (x: number) => String(aCm(x)).replace('.', ',');

/** La medida que resulta de pedir `valor` para `campo`: dentro de los rangos y en pasos de 5 cm. Un valor que no es número no cambia nada. */
export function cambiarRueda(def: DefinicionPieza & { rangosRueda: RangosRueda }, p: PiezaColocada, campo: CampoRueda, valor: number): CambioRueda {
  const actual = medidaActualDeRueda(def, p);
  if (!Number.isFinite(valor)) return { config: actual };
  const r = rangoDeRueda(def, campo);
  const pasos = Math.round((valor - r.min) / r.paso);
  const ajustado = aCm(Math.min(r.max, Math.max(r.min, r.min + pasos * r.paso)));
  const fuera = valor < r.min - 1e-9 || valor > r.max + 1e-9;
  const t = TEXTOS_RUEDA[campo];
  return {
    config: { ...actual, [campo]: ajustado },
    ...(fuera ? { aviso: `${campo === 'radioM' ? 'El radio va' : campo === 'anchoM' ? 'El ancho va' : 'La llanta va'} de ${coma(r.min)} a ${coma(r.max)} ${t.unidad}.` } : {}),
  };
}

/** Las gomas que se eligen en el panel (F24, H12), con qué hace cada una. */
export const GOMAS_RUEDA: readonly { id: GomaRueda; nombre: string; queHace: string }[] = [
  { id: 'serie', nombre: 'De serie', queHace: 'La de siempre: con un motor fuerte patina al salir.' },
  { id: 'deportiva', nombre: 'Deportiva', queHace: 'Llanta deportiva: agarra un 70 % más al acelerar y al frenar, así que un motor fuerte patina menos y sale más rápido. En las curvas agarra igual.' },
];

/** La misma medida con esa goma. La de serie no se escribe: así la rueda queda como las de antes. */
export function conGoma(m: MedidaRueda, goma: GomaRueda): MedidaRueda {
  const { goma: _antes, ...sin } = m;
  return goma === 'deportiva' ? { ...sin, goma } : sin;
}

/** ¿Es la misma medida (a 1 mm) con la misma goma? */
export function mismaMedida(a: ConfiguracionRueda, b: ConfiguracionRueda): boolean {
  return Math.abs(a.radioM - b.radioM) < 1e-3 && Math.abs(a.anchoM - b.anchoM) < 1e-3 && (a.llantaPct ?? LLANTA_DEFECTO_PCT) === (b.llantaPct ?? LLANTA_DEFECTO_PCT) && (a.goma ?? 'serie') === (b.goma ?? 'serie');
}

/** El grafo con esa medida en esa rueda (`null` la devuelve a la de su collider). No toca el original. */
export function grafoConRueda(grafo: GrafoVehiculo, uid: Uid, config: ConfiguracionRueda | null): GrafoVehiculo {
  const g = structuredClone(grafo);
  const p = g.piezas.find((x) => x.uid === uid);
  if (!p) return g;
  if (config === null) delete p.rueda;
  else p.rueda = { radioM: config.radioM, anchoM: config.anchoM, ...(config.llantaPct !== undefined ? { llantaPct: config.llantaPct } : {}), ...(config.goma === 'deportiva' ? { goma: config.goma } : {}) };
  return g;
}

/** Las seis cifras del panel de la rueda. Las cuatro primeras dependen de ESTA rueda; todas salen «—» con su motivo si no se pueden calcular. */
export const CLAVES_CIFRAS_RUEDA = ['parEje', 'fuerzaSuelo', 'aceleracion', 'velocidadMax', 'frecuenciaSuspension', 'hundimientoSuspension'] as const;
export type ClaveCifraRueda = (typeof CLAVES_CIFRAS_RUEDA)[number];

const MEJOR_SI_RUEDA: Record<ClaveCifraRueda, MejorSi> = {
  parEje: 'sube',
  fuerzaSuelo: 'sube',
  aceleracion: 'baja',
  velocidadMax: 'sube',
  frecuenciaSuspension: 'neutro',
  hundimientoSuspension: 'baja',
};

/**
 * Las cifras de una rueda dentro de su vehículo. El par que llega al eje no depende del radio; lo que el radio cambia es la fuerza con que la rueda empuja el suelo
 * (par ÷ radio) y con ella la aceleración. El par de ESTA rueda es el de las ruedas motrices repartido entre ellas.
 */
export function cifrasDeRueda(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid): Record<ClaveCifraRueda, Cifra> {
  const hoja = calcularHoja(grafo, def);
  const pieza = grafo.piezas.find((p) => p.uid === uid);
  const d = pieza && def(pieza.tipo);
  const medida = pieza && d ? medidaDeRueda(d, pieza) : null;
  const cuesta = datosDeCuesta(grafo, def, hoja);
  const parRueda = cuesta.parRuedaNm !== null && cuesta.ruedasMotrices > 0 ? cuesta.parRuedaNm / cuesta.ruedasMotrices : null;
  const motivoPar = cuesta.motivoPar ?? hoja.parRueda.motivo ?? hoja.potencia.motivo ?? 'el vehículo no tiene motor que mueva las ruedas';
  const sinPar = (nombre: string, unidad: string, queLaMueve: string, decimales: number): Cifra => ({ nombre, valor: null, unidad, estimada: true, queLaMueve, motivo: motivoPar, decimales });
  const parEje: Cifra =
    parRueda !== null
      ? {
          nombre: 'Par en esta rueda',
          valor: parRueda,
          unidad: 'N·m',
          estimada: true,
          decimales: 0,
          queLaMueve: 'Sube con más motores o más relación de transmisión; baja si hay más ruedas motrices entre las que repartirlo. No cambia con el radio: el radio cambia la fuerza en el suelo.',
        }
      : sinPar('Par en esta rueda', 'N·m', 'Sube con más motores; baja con más ruedas motrices. No cambia con el radio.', 0);
  const fuerza: Cifra =
    parRueda !== null && medida
      ? {
          nombre: 'Fuerza en el suelo',
          valor: parRueda / medida.radioM,
          unidad: 'N',
          estimada: true,
          decimales: 0,
          queLaMueve: 'Es el par de esta rueda ÷ su radio: sube con más par o un radio más chico; baja con un radio más grande. Más fuerza acelera mejor y sube cuestas.',
        }
      : sinPar('Fuerza en el suelo', 'N', 'Sube con más par o un radio más chico; baja con un radio más grande.', 0);
  const de = (k: 'aceleracion' | 'velocidadMax' | 'frecuenciaSuspension' | 'hundimientoSuspension'): Cifra => {
    const { clave: _clave, mejorSi: _mejorSi, ...cifra } = hoja[k];
    return cifra;
  };
  return {
    parEje,
    fuerzaSuelo: fuerza,
    aceleracion: de('aceleracion'),
    velocidadMax: de('velocidadMax'),
    frecuenciaSuspension: de('frecuenciaSuspension'),
    hundimientoSuspension: de('hundimientoSuspension'),
  };
}

/** Antes → después de la medida de una rueda: seis filas ▲▼ con su unidad y qué las mueve. */
export function filasDeRueda(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid, antes: ConfiguracionRueda | null, despues: ConfiguracionRueda | null): CambioStat[] {
  const a = cifrasDeRueda(grafoConRueda(grafo, uid, antes), def, uid);
  const d = cifrasDeRueda(grafoConRueda(grafo, uid, despues), def, uid);
  return CLAVES_CIFRAS_RUEDA.map((k) => filaDeCambio(k, a[k], d[k], MEJOR_SI_RUEDA[k]));
}
