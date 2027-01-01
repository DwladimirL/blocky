// El sonido completo de un motor propio (F24, D-206, D-210): el mismo sintetizador y la misma `Sensacion` del taller de motores, con el motor y la transmisión del vehículo. Trae código de
// `src/taller-motores/`, así que baja aparte, solo cuando una prueba con un motor propio va a sonar: lo pide `src/audio/motores.ts`.
import type { Uid } from '../contratos/comunes';
import type { EstadoMotorPropio, MotorPropio } from '../contratos/motor-propio';
import { MAX_MARCHAS, nodosDeGiro } from '../contratos/transmision';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { parametrosDeRueda } from '../fisica/ruedas';
import { configSonido } from '../taller-motores/a-sonido';
import { MESA_NORMAL } from '../taller-motores/capas';
import { calcular, type ResultadoMotor } from '../taller-motores/calculo';
import { tonoDe } from '../taller-motores/guardados';
import { normalizar, type ConfigMotor } from '../taller-motores/modelo';
import type { LecturaMotor } from '../taller-motores/motor-vivo';
import { Sensacion } from '../taller-motores/sensacion';
import type { ConfigSonido, EstadoSonido, GolpeSonido } from '../taller-motores/sintesis';
import { SonidoMotor } from '../taller-motores/sonido';
import type { ConfigTransmision } from '../taller-motores/transmision';
import { arbolesDeGiro, medidasDeTransmision } from '../transmision';
import type { BuscarDef } from '../vehiculo/geometria';

/** Lo del vehículo que también se oye: su caja, su cardán, su diferencial y sus llantas. */
export type DelVehiculo = Partial<ConfigTransmision & Pick<ConfigMotor, 'radioRuedaM'>>;

/** La transmisión que mueve ese motor, con las mismas claves del taller de motores. Vacío si no lleva: entonces no hay marchas que oír. Pura. */
export function transmisionQueSuena(grafo: GrafoVehiculo, def: BuscarDef, motor: Uid): DelVehiculo {
  const arbol = arbolesDeGiro(grafo, def).find((a) => a.motor === motor);
  if (!arbol) return {};
  const medidas = medidasDeTransmision(arbol, grafo, def);
  const nodos = nodosDeGiro(arbol.raiz);
  // La caja dice los cambios; el diferencial, que va después, la relación final y el cardán.
  const de = (papel: 'caja' | 'diferencial') => medidas.get(nodos.find((n) => n.papel === papel)?.pieza ?? '');
  const t = de('diferencial') ?? de('caja');
  if (!t) return {};
  const { reversa: _aparte, ...claves } = t;
  const radioRuedaM = arbol.ruedas[0] === undefined ? undefined : parametrosDeRueda(def, grafo, arbol.ruedas[0])?.radioM;
  return { ...claves, ...(radioRuedaM ? { radioRuedaM } : {}) };
}

/** Una marcha que la configuración no conoce no puede dejar al sintetizador sin número: se repite la última. */
const conTodasLasMarchas = (c: ConfigMotor): ConfigMotor => ({ ...c, marchas: Array.from({ length: Math.max(MAX_MARCHAS, c.marchas.length) }, (_, i) => c.marchas[i] ?? c.marchas.at(-1)!) });

/**
 * Lo que `Sensacion` lee. El taller de motores no tiene reversa ni pasa de una marcha a neutro con un cambio en curso; el vehículo sí: ahí suena la marcha que sale, y lo que gira hacia atrás
 * suena igual que hacia adelante. Pura.
 */
export function lecturaDe(e: EstadoMotorPropio): LecturaMotor {
  const haciaMarcha = e.haciaMarcha < 1 ? e.marcha : e.haciaMarcha;
  if (haciaMarcha === e.haciaMarcha && e.velMs >= 0 && e.rpmCardan >= 0) return e;
  return { ...e, haciaMarcha, velMs: Math.abs(e.velMs), rpmCardan: Math.abs(e.rpmCardan) };
}

/** Un motor del vehículo listo para sonar. Lleva su propia `Sensacion`: aunque ahora suene otro, su escape se sigue calentando y no guarda sucesos viejos. */
export class MotorQueSuena {
  readonly config: ConfigSonido;
  /** Lo que da como mucho, con su parte eléctrica, en kW: suena completo el que más da. */
  readonly potenciaKW: number;
  private readonly c: ConfigMotor;
  private readonly r: ResultadoMotor;
  private readonly sensacion = new Sensacion();

  constructor(motor: MotorPropio, delVehiculo: DelVehiculo = {}) {
    const c: ConfigMotor = { ...normalizar(motor.config), ...delVehiculo };
    const t = tonoDe(motor.tono);
    this.r = calcular(c);
    this.c = conTodasLasMarchas(c);
    this.config = configSonido(c, this.r, t.perillas, t.mezcla, t.aires, { ...MESA_NORMAL, nivel: t.capas, apagadas: t.apagadas }, t.toque);
    this.potenciaKW = this.r.juntos?.potenciaKW ?? this.r.potenciaKW;
  }

  /** Un cuadro, con lo que pasó en él. Devuelve los golpes que tocan ahora. */
  avanzar(dtS: number, e: EstadoMotorPropio): GolpeSonido[] {
    return this.sensacion.avanzar(dtS, lecturaDe(e), this.c, this.r, e.sucesos);
  }
  get estado(): EstadoSonido {
    return this.sensacion.estado;
  }
}

/** El sintetizador: uno por prueba. */
export const crearSintetizador = (): Pick<SonidoMotor, 'montar' | 'desmontar' | 'configurar' | 'fijar' | 'golpe'> => new SonidoMotor();
