// Taller de motores (F21) · del motor (sus medidas y lo que hace ahora) a lo que necesita el sintetizador. Puro.
import type { ConfigMotor } from './modelo';
import { cilindradaCm3, detonacion, type ResultadoMotor } from './calculo';
import { encendidos } from './encendido';
import type { Marcha } from './marcha';
import type { ConfigSonido, EstadoSonido, MezclaSonido } from './sintesis';

export function configSonido(c: ConfigMotor, r: ResultadoMotor, mezcla: MezclaSonido): ConfigSonido {
  return {
    cilindros: encendidos(c).map((e) => ({ enciende: e.enciende, bancada: e.bancada })),
    cilindroCm3: cilindradaCm3(c) / c.cilindros,
    rpmCorte: c.rpmCorte,
    largoM: c.escapeLargoM,
    diametroMm: c.escapeDiametroMm,
    silenciador: c.silenciador,
    tubosParejos: c.tubosParejos,
    cruce: c.cruce,
    duracionLeva: c.levaDuracionGrados,
    temblor: r.temblor,
    petardeo: c.combustible === 'diesel' ? 0 : c.petardeo,
    diesel: c.combustible === 'diesel',
    soplador: c.aspiracion === 'turbo' ? 1 : c.aspiracion === 'compresor' ? 2 : 0,
    presionBar: c.presionBar,
    turboTamano: c.turboTamano,
    mezcla,
  };
}

export function estadoSonido(m: Marcha, c: ConfigMotor): EstadoSonido {
  const gas = m.prueba?.activa ? 1 : m.gas;
  return {
    rpm: m.rpm,
    gas: m.estado === 'encendido' ? gas : 0,
    chispa: m.chispa,
    bar: m.bar,
    arrancando: m.estado === 'arrancando',
    detona: m.estado === 'encendido' ? Math.max(0, detonacion(c, m.bar)) : 0,
  };
}
