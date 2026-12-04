// Nodo `editor-construccion` (D-39): ajustar un actuador (bisagra con motor, pistón) en el taller. Puro: se prueba en Node.
// Grupo (ninguno o 1 a 9), alternar o mantener, y reposo y activo dentro del recorrido; cada cambio trae sus filas ▲▼ (recorrido, esfuerzo máximo, tiempo de despliegue).
import type { ActuadorPieza, DefinicionPieza } from '../contratos/catalogo';
import type { Uid } from '../contratos/comunes';
import type { CambioStat } from '../contratos/stats';
import type { ConfiguracionActuador, GrafoVehiculo, PiezaColocada } from '../contratos/vehiculo';
import { GRUPO_MAX, GRUPO_MIN } from '../contratos/vehiculo';
import { cifrasMecanismo, configuracionDeActuador } from '../stats/mecanismo';
import { actuadoresDelGrupo } from '../vehiculo/mecanismos';
import type { BuscarDef } from '../vehiculo/geometria';
import { filaDeCambio } from './motor';

export type CampoPosicion = 'reposo' | 'activo';

/** El paso del deslizador y de los botones − y +: 1° en la bisagra, 0,05 m en el pistón. */
export function pasoDeActuador(a: ActuadorPieza): number {
  return a.tipo === 'bisagra-motor' ? 1 : 0.05;
}

/** Decimales con que se muestra una posición: enteros en grados, dos en m. */
export function decimalesDeActuador(a: ActuadorPieza): number {
  return a.tipo === 'bisagra-motor' ? 0 : 2;
}

/** Unidad con que se muestra una posición del actuador. */
export function unidadPosicion(a: ActuadorPieza): '°' | 'm' {
  return a.tipo === 'bisagra-motor' ? '°' : 'm';
}

const redondear = (x: number, paso: number) => Math.round(x / paso) * paso;

/** Acota `valor` al recorrido y lo lleva al paso del deslizador. Avisa si hubo que recortar. */
export function acotarPosicion(a: ActuadorPieza, valor: number): { valor: number; recortado: boolean } {
  const [min, max] = a.recorrido;
  const paso = pasoDeActuador(a);
  const v = Number.isFinite(valor) ? valor : min;
  const dentro = Math.min(max, Math.max(min, v));
  // Un decimal de más por el redondeo binario se limpia a 4 cifras.
  const r = Math.round(redondear(dentro, paso) * 10000) / 10000;
  return { valor: Math.min(max, Math.max(min, r)), recortado: dentro !== v };
}

/** La configuración con la que arranca un actuador recién colocado: sin grupo, `alternar`, reposo en 0 (o lo más cerca que deje el recorrido) y activo en el máximo. */
export function configuracionInicial(def: DefinicionPieza): ConfiguracionActuador | null {
  const a = def.actuador;
  if (!a) return null;
  return { grupo: null, modo: 'alternar', reposo: acotarPosicion(a, 0).valor, activo: a.recorrido[1] };
}

export interface CambioActuador {
  grupo?: number | null;
  modo?: ConfiguracionActuador['modo'];
  reposo?: number;
  activo?: number;
  /** BL-MEC, solo la bisagra con motor: rpm del giro continuo (el signo es el sentido); null vuelve a ir de reposo a activo. */
  giroRpm?: number | null;
}

/** Lo más rápido que gira una bisagra con motor en giro continuo, en rpm: su velocidad máxima (°/s) ÷ 6. 0 si no es una bisagra con motor. */
export function rpmMaxDeActuador(a: ActuadorPieza): number {
  return a.tipo === 'bisagra-motor' ? Math.floor(a.velocidadMax / 6) : 0;
}

export interface ResultadoActuador {
  config: ConfiguracionActuador;
  /** Lo que se recortó o se corrigió, en una frase (vacío si nada). */
  notas: string[];
}

/** Aplica un cambio a la configuración: el grupo solo vale de 1 a 9 (o ninguno) y reposo y activo se recortan al recorrido. */
export function cambiarActuador(def: DefinicionPieza, pieza: PiezaColocada, cambio: CambioActuador): ResultadoActuador {
  const a = def.actuador!;
  const actual = configuracionDeActuador(pieza, a);
  const config: ConfiguracionActuador = { ...actual };
  const notas: string[] = [];
  if (cambio.grupo !== undefined) {
    const g = cambio.grupo;
    config.grupo = g !== null && Number.isInteger(g) && g >= GRUPO_MIN && g <= GRUPO_MAX ? g : null;
  }
  if (cambio.modo === 'alternar' || cambio.modo === 'mantener') config.modo = cambio.modo;
  for (const campo of ['reposo', 'activo'] as const) {
    if (cambio[campo] === undefined) continue;
    const r = acotarPosicion(a, cambio[campo]!);
    config[campo] = r.valor;
    if (r.recortado) notas.push(`${campo === 'reposo' ? 'Reposo' : 'Activo'} se recortó al recorrido (${a.recorrido[0]} a ${a.recorrido[1]} ${unidadPosicion(a)}).`);
  }
  if (cambio.giroRpm !== undefined) {
    const max = rpmMaxDeActuador(a);
    if (cambio.giroRpm === null || max <= 0) delete config.giro;
    else {
      const pedido = Number.isFinite(cambio.giroRpm) ? Math.round(cambio.giroRpm) : max;
      const rpm = Math.max(-max, Math.min(max, pedido === 0 ? Math.sign(cambio.giroRpm) || 1 : pedido));
      if (rpm !== pedido) notas.push(`El giro se recortó a ${rpm} rpm (de −${max} a ${max} rpm, sin 0: para pararla, suelta su tecla).`);
      config.giro = { rpm };
    }
  }
  return { config, notas };
}

/** La pieza igual pero con otra configuración de actuador. */
export function piezaConActuador(pieza: PiezaColocada, config: ConfiguracionActuador): PiezaColocada {
  return { ...structuredClone(pieza), actuador: { ...config } };
}

/** El grafo con la configuración de un actuador cambiada (para la vista previa y para aplicar); `null` si la pieza no es un actuador. */
export function grafoConActuador(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid, config: ConfiguracionActuador): GrafoVehiculo | null {
  const p = grafo.piezas.find((x) => x.uid === uid);
  if (!p || !def(p.tipo)?.actuador) return null;
  const g = structuredClone(grafo);
  g.piezas = g.piezas.map((x) => (x.uid === uid ? piezaConActuador(x, config) : x));
  return g;
}

/** ¿Es lo mismo? (para no dejar un paso de deshacer cuando nada cambia). */
export function mismaConfiguracion(a: ConfiguracionActuador, b: ConfiguracionActuador): boolean {
  return a.grupo === b.grupo && a.modo === b.modo && a.reposo === b.reposo && a.activo === b.activo && a.giro?.rpm === b.giro?.rpm;
}

/** Antes → después del mecanismo: recorrido, esfuerzo máximo y tiempo de despliegue (este baja si reposo y activo están más cerca). */
export function filasDeActuador(def: DefinicionPieza, antes: PiezaColocada, despues: PiezaColocada): CambioStat[] {
  const a = cifrasMecanismo(antes, def);
  const d = cifrasMecanismo(despues, def);
  const claves = ['recorrido', 'esfuerzoMax', 'tiempoDespliegue'];
  const mejor = ['neutro', 'neutro', 'baja'] as const;
  return a.map((c, i) => filaDeCambio(claves[i]!, c, d[i]!, mejor[i]!));
}

/** Los otros actuadores que se mueven con el mismo grupo: «También mueve: Pistón, Bisagra con motor». Vacío sin grupo o si es el único. */
export function tambienMueve(grafo: GrafoVehiculo, def: BuscarDef, pieza: PiezaColocada, config: ConfiguracionActuador): string[] {
  if (config.grupo === null) return [];
  return actuadoresDelGrupo(grafo, def, config.grupo)
    .filter((p) => p.uid !== pieza.uid)
    .map((p) => def(p.tipo)!.nombre);
}

/** Texto de la posición con su unidad: «45 °» o «0,25 m». */
export function textoPosicion(a: ActuadorPieza, valor: number): string {
  return `${valor.toLocaleString('es-ES', { minimumFractionDigits: decimalesDeActuador(a), maximumFractionDigits: decimalesDeActuador(a) })} ${unidadPosicion(a)}`;
}
