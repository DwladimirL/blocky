// Datos de ejemplo de `HojaStats`: valores redondos para probar la interfaz sin el nodo `calculo-stats`.
import type { ClaveStat, CifraStat, HojaStats } from '../stats';

const c = (clave: ClaveStat, nombre: string, valor: number | null, unidad: string, mejorSi: CifraStat['mejorSi'], motivo?: string): CifraStat => ({
  clave,
  nombre,
  valor,
  unidad,
  estimada: true,
  queLaMueve: `Sube o baja con las piezas que cambian ${nombre.toLowerCase()}.`,
  mejorSi,
  decimales: 0,
  ...(motivo ? { motivo } : {}),
});

export const HOJA_EJEMPLO: HojaStats = {
  masa: c('masa', 'Masa', 280, 'kg', 'baja'),
  centroMasaAltura: c('centroMasaAltura', 'Centro de masa (altura)', 0.4, 'm', 'baja'),
  potencia: c('potencia', 'Potencia', 8000, 'W', 'sube'),
  empuje: c('empuje', 'Empuje', null, 'N', 'sube', 'no hay propulsores con energía'),
  empujePeso: c('empujePeso', 'Empuje / peso', null, '×', 'sube', 'no hay empuje'),
  balanceEnergia: c('balanceEnergia', 'Balance de energía', 2000, 'W', 'sube'),
  autonomia: c('autonomia', 'Autonomía de la batería', 3.8, 'min', 'sube'),
  velocidadMax: c('velocidadMax', 'Velocidad máxima', 90, 'km/h', 'sube'),
  sustentacion: c('sustentacion', 'Sustentación a 100 km/h', null, 'N', 'sube', 'no hay alas'),
  distanciaFrenado: c('distanciaFrenado', 'Distancia de frenado desde 60 km/h', 24, 'm', 'baja'),
  radioGiro: c('radioGiro', 'Radio de giro con el volante a tope a 10 km/h', null, 'm', 'baja', 'ninguna rueda delantera gira'),
  tiempoEmpuje: c('tiempoEmpuje', 'Tiempo de empuje', null, 's', 'sube', 'no hay propulsores'),
  altitudMax: c('altitudMax', 'Altitud máxima si vuela recto', null, 'm', 'sube', 'no hay propulsores'),
  cilindrada: c('cilindrada', 'Cilindrada', null, 'cm³', 'neutro', 'no hay motor de cilindros'),
  parMotor: c('parMotor', 'Par máximo del motor', null, 'N·m', 'sube', 'no hay motor de cilindros'),
  potenciaMotor: c('potenciaMotor', 'Potencia del motor', null, 'kW', 'sube', 'no hay motor de cilindros'),
  rpmMotor: c('rpmMotor', 'Giro máximo del motor', null, 'rpm', 'sube', 'no hay motor de cilindros'),
  consumoMotor: c('consumoMotor', 'Consumo a pleno', null, 'L/h', 'baja', 'no hay motor de cilindros'),
  combustibleRestante: c('combustibleRestante', 'Combustible restante', null, 'L', 'sube', 'no hay motor de cilindros'),
  autonomiaCombustible: c('autonomiaCombustible', 'Autonomía del combustible', null, 'min', 'sube', 'no hay motor de cilindros'),
  parRueda: c('parRueda', 'Par en las ruedas motrices', null, 'N·m', 'sube', 'no hay motor de cilindros'),
  aceleracion: c('aceleracion', 'Tiempo de 0 a 30 km/h', null, 's', 'baja', 'no hay motor de cilindros'),
  tiempoDespliegue: c('tiempoDespliegue', 'Tiempo de despliegue', null, 's', 'baja', 'no hay mecanismos'),
  frecuenciaSuspension: c('frecuenciaSuspension', 'Frecuencia de la suspensión', null, 'Hz', 'neutro', 'llega con las ruedas técnicas'),
  hundimientoSuspension: c('hundimientoSuspension', 'Hundimiento en reposo', null, 'cm', 'baja', 'llega con las ruedas técnicas'),
};

/** La misma hoja con un mecanismo (D-39): la puerta de `PUERTA_EJEMPLO` tarda 1 s en abrir. */
export const HOJA_MECANISMO_EJEMPLO: HojaStats = {
  ...HOJA_EJEMPLO,
  tiempoDespliegue: c('tiempoDespliegue', 'Tiempo de despliegue', 1, 's', 'baja'),
};
