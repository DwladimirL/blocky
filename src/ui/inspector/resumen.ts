// Nodo `inspector-contexto` (F20, D-192, contrato visual `Inspector.md`): qué cifras del vehículo van arriba, cuáles plegadas y cuáles todavía no aplican. Puro: las cifras son las que ya
// calcula `src/stats/`, y ninguna de las que daba «Stats del vehículo» se pierde.
import type { Cifra, ClaveStat, HojaStats } from '../../contratos/stats';
import type { GrafoVehiculo } from '../../contratos/vehiculo';
import { centroDePieza, masaPiezaKg } from '../../fisica/ruedas';
import { cifrasEnElAgua } from '../../stats/agua';
import { cifrasTrenVia } from '../../stats/tren-via';
import { conMasaDeTransmision } from '../../transmision';
import type { BuscarDef } from '../../vehiculo/geometria';
import { vehiculoUnido } from '../../vehiculo/unido';
import { clavesDelPanel } from '../claves-panel';

export type TipoVehiculo = 'tren' | 'barco' | 'avion' | 'cohete' | 'carro';
export const DEL_TIPO: Record<TipoVehiculo, string> = { tren: 'del tren', barco: 'del barco', avion: 'del avión', cohete: 'del cohete', carro: 'del carro' };

const esRueda = (categoria?: string): boolean => categoria === 'rueda' || categoria === 'rueda-tren';

/** Qué es el vehículo: la primera que se cumpla. Un alerón empuja hacia abajo (sustentación negativa) y no hace avión a un carro. */
export function tipoDeVehiculo(grafo: Readonly<GrafoVehiculo>, def: BuscarDef, hoja: HojaStats): TipoVehiculo {
  const hay = (f: (p: GrafoVehiculo['piezas'][number]) => boolean) => grafo.piezas.some(f);
  if (hay((p) => def(p.tipo)?.categoria === 'rueda-tren')) return 'tren';
  if (hay((p) => !!(p.helice ?? def(p.tipo)?.helice))) return 'barco';
  const s = hoja.sustentacion;
  if (s.valor !== null && Number(s.valor.toFixed(s.decimales)) > 0) return 'avion';
  if ((hoja.empuje.valor ?? 0) > 0 && !hay((p) => esRueda(def(p.tipo)?.categoria))) return 'cohete';
  return 'carro';
}

/** Cuánto del peso cargan las ruedas de atrás: por dónde cae el centro de masa entre el eje de atrás y el de adelante. */
export function cifraPesoAtras(completo: Readonly<GrafoVehiculo>, deCatalogo: BuscarDef): Cifra {
  const { grafo, def } = conMasaDeTransmision(vehiculoUnido(completo as GrafoVehiculo, deCatalogo), deCatalogo);
  let masa = 0;
  let momento = 0;
  const ejes: number[] = [];
  for (const p of grafo.piezas) {
    const d = def(p.tipo);
    if (!d) continue;
    const m = masaPiezaKg(d, p);
    masa += m;
    momento += m * centroDePieza(d, p).z;
    if (esRueda(d.categoria)) ejes.push(p.posicion[2]);
  }
  const [atras, adelante] = [Math.min(...ejes), Math.max(...ejes)];
  const largo = ejes.length ? adelante - atras : 0;
  const valor = largo > 0.05 && masa > 0 ? ((adelante - momento / masa) / largo) * 100 : null;
  return {
    nombre: 'Peso atrás',
    valor,
    unidad: '%',
    estimada: true,
    decimales: 0,
    queLaMueve: 'Lo que cargan las ruedas de atrás, quieto. Sube si mueves lo pesado (motor, batería) hacia atrás; baja si lo mueves hacia adelante.',
    ...(valor === null ? { motivo: ejes.length ? 'necesita ruedas adelante y atrás' : 'no hay ruedas' } : {}),
  };
}

export interface GruposDeCifras {
  tipo: TipoVehiculo;
  /** «Lo principal», ya sin las que salen «—». */
  principal: Cifra[];
  /** La segunda sección: «Frenar y girar» si solo trae esas, «Más cifras» si trae más. */
  mas: Cifra[];
  tituloMas: string;
  /** Las que hoy salen «—», con su motivo. */
  noAplican: Cifra[];
}

export interface DatosDeResumen {
  hoja: HojaStats;
  grafo: Readonly<GrafoVehiculo>;
  def: BuscarDef;
  conPropulsor: boolean;
  conMotor: boolean;
}

const DE_FRENAR_Y_GIRAR: ReadonlySet<string> = new Set<ClaveStat>(['distanciaFrenado', 'radioGiro']);

export function gruposDeCifras({ hoja, grafo, def, conPropulsor, conMotor }: DatosDeResumen): GruposDeCifras {
  const tipo = tipoDeVehiculo(grafo, def, hoja);
  // Un vehículo de gasolina no tiene potencia eléctrica: arriba va la de su motor.
  const potencia: ClaveStat = hoja.potencia.valor === null && hoja.potenciaMotor.valor !== null ? 'potenciaMotor' : 'potencia';
  const deLaHoja: Record<TipoVehiculo, ClaveStat[]> = {
    tren: [potencia, 'velocidadMax'],
    barco: ['masa', potencia, 'centroMasaAltura'],
    avion: ['masa', 'sustentacion', conPropulsor ? 'empujePeso' : potencia, 'velocidadMax', 'centroMasaAltura'],
    cohete: ['masa', 'empuje', 'empujePeso', 'tiempoEmpuje', 'altitudMax'],
    carro: ['masa', potencia, 'velocidadMax', 'aceleracion', 'centroMasaAltura'],
  };
  const claves = deLaHoja[tipo];
  let arriba: Cifra[] = claves.map((k) => hoja[k]);
  if (tipo === 'tren') {
    const t = cifrasTrenVia(grafo as GrafoVehiculo, def);
    arriba = [t.masaTren, t.traccionRiel, t.cuestaMax, ...arriba];
  } else if (tipo === 'barco') {
    const [aFlote, calado] = cifrasEnElAgua(grafo as GrafoVehiculo, def)?.cifras ?? [];
    arriba.splice(1, 0, ...[aFlote, calado].filter((c): c is Cifra => !!c));
  }
  const yaVan = new Set<ClaveStat>(claves);
  const resto = clavesDelPanel(conPropulsor, conMotor, hoja).filter((k) => !yaVan.has(k));
  const pesoAtras = tipo === 'carro' ? [cifraPesoAtras(grafo, def)] : [];
  const conValor = (c: Cifra) => c.valor !== null;
  const mas = [...resto.map((k) => hoja[k]), ...pesoAtras].filter(conValor);
  const soloFrenarYGirar = resto.every((k) => hoja[k].valor === null || DE_FRENAR_Y_GIRAR.has(k));
  return {
    tipo,
    principal: arriba.filter(conValor),
    mas,
    tituloMas: soloFrenarYGirar ? 'Frenar y girar' : 'Más cifras',
    noAplican: [...arriba, ...resto.map((k) => hoja[k]), ...pesoAtras].filter((c) => !conValor(c)),
  };
}
