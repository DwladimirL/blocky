// Palabras del lenguaje de texto de la lógica (D-37): las palabras reservadas, los sensores y las unidades, con y sin tilde.
// Ninguna palabra nombra un objeto concreto: las piezas se citan por el nombre que les da el jugador.
import { PALABRAS_MARCHA, type SensorLogica, type UnidadLogica } from '../../contratos/logica';

/** Minúsculas y sin tilde: así se comparan las palabras («Energía» = «energia»). */
export function sinAcentos(s: string): string {
  return s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

/** Una tabla sin prototipo: buscar «constructor» o «__proto__» (que pueden ser nombres de pieza) no encuentra nada que no esté escrito aquí. */
const tabla = <T extends object>(t: T): T => Object.assign(Object.create(null) as object, t) as T;

/** Sensor que se escribe como una sola palabra (sin tilde → sensor) y su forma canónica con tilde. */
export const SENSOR_POR_PALABRA: Record<string, Exclude<SensorLogica, 'llego' | 'posicion'>> = tabla({
  velocidad: 'velocidad',
  altitud: 'altitud',
  inclinacion: 'inclinacion',
  aceleracion: 'aceleracion',
  rpm: 'rpm',
  marcha: 'marcha',
  energia: 'energia',
  tiempo: 'tiempo',
});
export const PALABRA_DE_SENSOR: Record<Exclude<SensorLogica, 'llego' | 'posicion'>, string> = {
  velocidad: 'velocidad',
  altitud: 'altitud',
  inclinacion: 'inclinación',
  aceleracion: 'aceleración',
  rpm: 'rpm',
  marcha: PALABRAS_MARCHA.nombre,
  energia: 'energía',
  tiempo: 'tiempo',
};

/** Las órdenes que se escriben con verbo después de la pieza; la primera que acepta la pieza se puede omitir. */
export const ORDEN_POR_PALABRA = tabla({ acelerar: 'acelerar', frenar: 'frenar', girar: 'girar', empujar: 'empujar', cabeceo: 'cabeceo', guinada: 'guinada' } as const);

/** Palabra de cada unidad al escribirla (sin tilde → unidad). `°` y `%` son símbolos. */
export const UNIDAD_POR_PALABRA: Record<string, UnidadLogica> = tabla({ 'km/h': 'km/h', m: 'm', g: 'g', rpm: 'rpm', s: 's', grados: '°', grado: '°' });
export const LISTA_UNIDADES = 'km/h, m, ° (o grados), g, rpm, % y s';

/** Palabras que no sirven como nombre sin comillas (en minúsculas y sin tilde). Un nombre que choque con una va entre comillas. */
export const RESERVADAS: ReadonlySet<string> = new Set([
  'cuando', 'mientras', 'tecla', 'pulsada', 'modo', 'modos', 'siguiente', 'y', 'o', 'no', 'llego', 'hasta', 'bajar', 'subir', 'de', 'despues', 'apagar', 'tras', 'a', 'en', 'si', 'entonces', 'posicion',
  ...Object.keys(SENSOR_POR_PALABRA), ...Object.keys(ORDEN_POR_PALABRA), ...Object.keys(UNIDAD_POR_PALABRA),
]);

export const esReservada = (palabraNormalizada: string): boolean => RESERVADAS.has(palabraNormalizada);

/** Las comillas que se aceptan al escribir (el teclado del teléfono las cambia solo): cualquiera abre y cualquiera cierra. */
export const COMILLAS = '"“”«»„‟';
