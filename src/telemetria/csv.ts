// Telemetría (BL-MJ-9) · la corrida en CSV para compararla en una hoja de cálculo: líneas `#` con cada columna, su unidad, qué la mueve y, si no se pudo
// medir, por qué; después el encabezado (`tiempo_s, velocidad_kmh, …`) y una fila por muestra. Lo no medible va «—», nunca 0. Puro.
import { VARIABLES, type BuferTelemetria } from './muestras';

/** Lo que va en una celda vacía (no medible). */
export const SIN_DATO = '—';

const num = (x: number, d: number) => x.toFixed(d);

/** El texto CSV de la corrida, separado por comas y con punto decimal. `bom` antepone la marca UTF-8 para que las hojas de cálculo lean «—» y los acentos. Pura. */
export function csvDeCorrida(b: BuferTelemetria, opciones: { bom?: boolean } = {}): string {
  const lineas: string[] = [];
  lineas.push('# Blocky · telemetría de la prueba, una muestra cada 0.1 s');
  lineas.push('# tiempo_s: s de prueba desde que empezó o desde el último reinicio');
  for (const v of VARIABLES) {
    const motivo = b.medible(v.clave) ? (b.motivos[v.clave] ? ` A ratos ${SIN_DATO}: ${b.motivos[v.clave]}` : '') : ` ${SIN_DATO}: ${b.motivos[v.clave] ?? 'sin muestras.'}`;
    lineas.push(`# ${v.columna}: ${v.nombre} en ${v.unidad}. ${v.queLaMueve}${motivo}`);
  }
  lineas.push(['tiempo_s', ...VARIABLES.map((v) => v.columna)].join(','));
  for (let k = 0; k < b.largo; k++) {
    const fila = [num(b.tiempo(k), 1)];
    for (const v of VARIABLES) {
      const x = b.valor(v.clave, k);
      fila.push(x === null ? SIN_DATO : num(x, v.decimales));
    }
    lineas.push(fila.join(','));
  }
  return (opciones.bom ? '\ufeff' : '') + lineas.join('\r\n') + '\r\n';
}

/** El nombre del archivo: `blocky-telemetria-AAAA-MM-DD-HHMM.csv`, en la hora local. Pura. */
export function nombreCsv(fecha: Date): string {
  const d = (n: number) => String(n).padStart(2, '0');
  return `blocky-telemetria-${fecha.getFullYear()}-${d(fecha.getMonth() + 1)}-${d(fecha.getDate())}-${d(fecha.getHours())}${d(fecha.getMinutes())}.csv`;
}
