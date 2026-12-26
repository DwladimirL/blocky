// El árbol del lenguaje: lo que sale de leer una línea y lo que se arma desde los bloques para escribirla. Un árbol por regla; los bloques compartidos se repiten (D-38).
import type { ModoTecla, OperadorComparar, SensorLogica, UnidadLogica } from '../../contratos/logica';
import type { TipoOrden } from '../../contratos/ordenes';

export interface Pos {
  linea: number;
  columna: number;
}

/** El nombre de una pieza o de un modo. `falta` es una pieza sin elegir (se escribe `???`). */
export interface Nom {
  texto: string;
  pos?: Pos;
  falta?: boolean;
}

export type Val =
  | {
      k: 'num';
      valor: number;
      /** La unidad escrita; null si el número se escribió sin unidad. */
      unidad: UnidadLogica | null;
      pos?: Pos;
      /** Dónde habría ido la unidad (justo después del número), para «falta la unidad». */
      fin?: Pos;
    }
  | { k: 'sensor'; sensor: Exclude<SensorLogica, 'llego'>; pieza?: Nom; /** Unidad del sensor, la pone `subir` (solo para escribir). */ u?: UnidadLogica; pos?: Pos }
  | { k: 'rampa'; item: Val; dur: Val; pos?: Pos }
  | { k: 'elegir'; cuando: Cond; entonces: Val; siNo: Val; pos?: Pos }
  | { k: 'falta'; pos?: Pos };

export type Cond =
  | { k: 'tecla'; n: number; modo: ModoTecla; pos?: Pos }
  | { k: 'modo'; nombre: Nom; pos?: Pos }
  | { k: 'llego'; pieza: Nom; pos?: Pos }
  | { k: 'cmp'; op: OperadorComparar; izq: Val; der: Val; tol?: Val; pos?: Pos }
  | { k: 'umbral'; val: Val; dir: 'bajar' | 'subir'; enciende: Val; apaga: Val; pos?: Pos }
  | { k: 'y' | 'o'; items: Cond[]; pos?: Pos }
  | { k: 'no'; item: Cond; pos?: Pos }
  | { k: 'tempo'; item: Cond; enc?: Val; ap?: Val; pos?: Pos }
  | { k: 'falta'; pos?: Pos };

export type Accion =
  | { k: 'modo'; a?: Nom; pos?: Pos }
  /** F19 (D-179): sube o baja una marcha, o pone la de ese valor. Sin `pieza`, la primera caja del vehículo. */
  | { k: 'marcha'; pieza?: Nom; pedido: 'subir' | 'bajar' | Val; pos?: Pos }
  | { k: 'pieza'; pieza: Nom; orden?: Exclude<TipoOrden, 'actuador'>; valor: Val; pos?: Pos };

export interface ReglaAst {
  cond: Cond;
  accion: Accion;
  /** Los comentarios de la regla, una línea cada uno, sin el `#`. */
  notas: string[];
  pos?: Pos;
}
