// F24 (D-210) · lo que la paleta y el panel sacan del taller de motores: los guardados, los de fábrica y sus cifras. Es el único módulo de la pantalla que lo importa y baja solo cuando hace falta
// (`trozoDatos` de `enganche.ts`): ni el juego al abrir ni un vehículo sin motor propio lo traen. Nada de aquí toca el vehículo.
import type { MotorPropio } from '../../contratos/motor-propio';
import { leerTextoDeMotor } from '../../motor-propio/limpiar';
import { calcular, hpDe } from '../../taller-motores/calculo';
import { copiaDeGuardado, copiaDeMotor, mismoMotor, motorDeCopia, nombreLibre, tonoDeCopia } from '../../taller-motores/copia';
import { conMotor, guardarMios, guardarTono, leerMios, leerTonos } from '../../taller-motores/guardados';
import { DE_FABRICA, esDosTiempos, esRotativo, llevaValvulas, type ConfigMotor } from '../../taller-motores/modelo';
import type { FormaMotor } from './iconos';

export type FamiliaMotor = 'linea' | 'v' | 'boxer' | 'estrella' | 'sin-valvulas';
/** Los filtros de «Todos los motores», en su orden. */
export const FAMILIAS: Readonly<Record<FamiliaMotor, string>> = { linea: 'En línea', v: 'En V y W', boxer: 'Bóxer, H y X', estrella: 'Estrella', 'sin-valvulas': 'Sin válvulas' };

export interface MotorDeLista {
  /** `mio:<nombre>` o `fabrica:<id>`. */
  id: string;
  /** Lo escribió una persona: siempre escapado. */
  nombre: string;
  forma: FormaMotor;
  familia: FamiliaMotor;
  /** null: no enciende. */
  hp: number | null;
  kg: number;
}

type Almacen = Pick<Storage, 'getItem' | 'setItem'>;

export function formaDe(c: Pick<ConfigMotor, 'disposicion' | 'ciclo' | 'electricoKw'>): FormaMotor {
  if (c.disposicion === 'triangulo') return 'triangulo';
  if (esRotativo(c)) return 'rotor';
  if (esDosTiempos(c)) return 'dos';
  if (c.electricoKw > 0) return 'electrico';
  if (c.disposicion === 'radial') return 'estrella';
  if (c.disposicion === 'linea' || c.disposicion === 'v' || c.disposicion === 'w') return c.disposicion;
  return 'boxer';
}
export function familiaDe(c: Pick<ConfigMotor, 'disposicion' | 'ciclo'>): FamiliaMotor {
  if (!llevaValvulas(c)) return 'sin-valvulas';
  if (c.disposicion === 'linea') return 'linea';
  if (c.disposicion === 'v' || c.disposicion === 'w') return 'v';
  return c.disposicion === 'radial' ? 'estrella' : 'boxer';
}

function enLista(id: string, c: ConfigMotor): MotorDeLista {
  const r = calcular(c);
  return { id, nombre: c.nombre, forma: formaDe(c), familia: familiaDe(c), hp: r.enciende ? Math.round(hpDe(r)) : null, kg: Math.round(r.masaKg) };
}

let fabrica: readonly MotorDeLista[] | null = null;
export const deFabrica = (): readonly MotorDeLista[] => (fabrica ??= DE_FABRICA.map((f) => enLista(`fabrica:${f.id}`, f.config)));

/** Los guardados en este navegador, el último primero. */
export const misMotores = (a: Almacen | null): MotorDeLista[] =>
  leerMios(a)
    .map((c) => enLista(`mio:${c.nombre}`, c))
    .reverse();

/** La copia que va en la pieza; null si ya no está. Uno de fábrica no lleva `origen`: nadie lo cambia. */
export function copiaDe(a: Almacen | null, id: string): MotorPropio | null {
  const corte = id.indexOf(':');
  const cual = id.slice(corte + 1);
  if (id.startsWith('mio:')) return guardadoDe(a, cual);
  const f = DE_FABRICA.find((x) => x.id === cual);
  return f ? copiaDeMotor(f.config) : null;
}

/** El guardado que hoy se llama así, con su `origen`; null si no hay. */
export function guardadoDe(a: Almacen | null, nombre: string): MotorPropio | null {
  const c = leerMios(a).find((x) => x.nombre === nombre);
  return c ? copiaDeGuardado(c, leerTonos(a)[nombre] ?? null) : null;
}

export type Traido = { ok: true; motor: MotorPropio; /** El id en la lista; null si este navegador no deja guardarlo. */ id: string | null; yaEstaba: boolean; sinTono: string | null } | { ok: false; motivo: string };

/** Lee un motor pegado y lo suma a «Mis motores»; uno igual no se repite. */
export function traer(a: Almacen | null, texto: string): Traido {
  const r = leerTextoDeMotor(texto);
  if (!r.ok) return r;
  const tono = r.motor.tono ? tonoDeCopia(r.motor) : null;
  const c = motorDeCopia(r.motor);
  const mios = leerMios(a);
  const tonos = leerTonos(a);
  const ya = mios.find((x) => mismoMotor(copiaDeMotor(x, tonos[x.nombre] ?? null), copiaDeMotor(c, tono)));
  const sinTono = r.sinTono ?? null;
  if (ya) return { ok: true, motor: copiaDeGuardado(ya, tonos[ya.nombre] ?? null), id: `mio:${ya.nombre}`, yaEstaba: true, sinTono };
  c.nombre = nombreLibre(c.nombre, mios.map((x) => x.nombre));
  const guardado = guardarMios(a, conMotor(mios, c));
  if (guardado && tono) guardarTono(a, c.nombre, tono);
  return { ok: true, motor: guardado ? copiaDeGuardado(c, tono) : copiaDeMotor(c, tono), id: guardado ? `mio:${c.nombre}` : null, yaEstaba: false, sinTono };
}

/** Las potencias y lo que aguanta, para el panel y las placas. */
export function cifrasDe(m: MotorPropio): { hp: number | null; rpmAguanta: number; conValvulas: boolean; rotor: boolean; forma: FormaMotor } {
  const c = motorDeCopia(m);
  const r = calcular(c);
  return { hp: r.enciende ? Math.round(hpDe(r)) : null, rpmAguanta: r.rpmAguanta, conValvulas: llevaValvulas(c), rotor: esRotativo(c), forma: formaDe(c) };
}

/** Los de la lista, los guardados y los de fábrica solo si se piden. */
export const listas = (a: Almacen | null, conFabrica: boolean) => ({ mios: misMotores(a), fabrica: conFabrica ? deFabrica() : null, familias: FAMILIAS });
