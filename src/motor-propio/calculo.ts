// Nodo `motor-propio` (F24, D-204, D-210): las cuentas del motor propio, con el código del taller de motores. Este archivo y `vivo.ts` son los únicos del nodo que lo traen: bajan en su trozo
// (`src/perezoso/motor-propio.ts`) y nadie más los importa.
import type { MotorPropio } from '../contratos/motor-propio';
import { calcular, parFrenoNm } from '../taller-motores/calculo';
import { tonoDe } from '../taller-motores/guardados';
import { medidasMotorM } from '../taller-motores/medidas';
import { normalizar, type ConfigMotor } from '../taller-motores/modelo';
import { MotorVivo } from '../taller-motores/motor-vivo';
import { FRANJA_CORTE } from '../transmision/motores';
import { enCurva } from './curva';
import { configPropia } from './limpiar';
import { motivoSinFuerza, type CifrasMotorPropio, type CodigoMotorPropio } from './puerto';
import { MotorPropioVivo } from './vivo';

const RAD_S = Math.PI / 30;
/** En marcha lenta un motor aprovecha el combustible unas tres veces peor que a fondo. Supuesto. */
const DERROCHE_EN_RALENTI = 3;

const limpia = (m: MotorPropio): ConfigMotor => normalizar(m.config);
/** La primera frase de peligro dice por qué no enciende. */
const SIN_ENCENDER = 'No enciende con esa mezcla de piezas: cámbialo en el taller de motores.';

/** Qué hacer con uno sin combustible, antes de probarlo. */
const SIN_COMBUSTIBLE = 'No le llega combustible. Pon un tanque con combustible y únelo a tu motor con un cable.';

function medir(c: ConfigMotor): CifrasMotorPropio {
  const r = calcular(c);
  const vivo = new MotorVivo(c);
  const curva = r.curva.map((p, i) => ({ rpm: p.rpm, parNm: r.enciende ? (r.juntos?.parNm[i] ?? p.parNm) : 0, frenoNm: parFrenoNm(c, p.rpm) }));
  const junto = r.juntos ?? r;
  const rozaKW = (rpm: number) => (parFrenoNm(c, rpm) * rpm * RAD_S) / 1000;
  const ralenti = r.potenciaKW > 0 ? Math.min(0.3, (DERROCHE_EN_RALENTI * rozaKW(r.rpmRalenti)) / (r.potenciaKW + rozaKW(r.rpmPotencia))) : 0;
  return {
    cilindradaCm3: r.cilindradaCm3,
    parMaxNm: r.enciende ? junto.parMaxNm : 0,
    rpmParMax: junto.rpmParMax,
    potenciaKW: r.enciende ? junto.potenciaKW : 0,
    rpmPotencia: junto.rpmPotencia,
    potenciaCombustibleKW: r.potenciaKW,
    rpmCorte: c.rpmCorte,
    rpmRalenti: r.rpmRalenti,
    rpmAgarre: vivo.rpmPatada,
    masaKg: r.masaKg,
    inerciaKgM2: vivo.inercia,
    gastoLh: r.gastoLh,
    ralentiLh: r.gastoLh * ralenti,
    curva,
    noEnciende: r.enciende ? '' : (r.avisos.find((a) => a.nivel === 'peligro')?.texto ?? SIN_ENCENDER),
  };
}

/** Calcular un motor cuesta cerca de un milisegundo y la hoja lo pide en cada cambio, con copias nuevas del mismo: se recuerdan los últimos por lo que llevan dentro. */
function recordando<T>(hacer: (m: MotorPropio) => T, claveDe: (m: MotorPropio) => unknown): (m: MotorPropio) => T {
  const porObjeto = new WeakMap<MotorPropio, T>();
  const porClave = new Map<string, T>();
  return (m) => {
    let r = porObjeto.get(m);
    if (r !== undefined) return r;
    const clave = JSON.stringify(claveDe(m));
    r = porClave.get(clave) ?? hacer(m);
    porClave.delete(clave);
    porClave.set(clave, r);
    if (porClave.size > 24) porClave.delete(porClave.keys().next().value!);
    porObjeto.set(m, r);
    return r;
  };
}

const cifras = recordando((m) => medir(limpia(m)), (m) => m.config);

/** Diferencias de redondeo no cambian un vehículo. */
const igual = (a: number, b: number): boolean => Math.abs(a - b) <= 1e-3 * Math.max(1, Math.abs(b));

/** Lo que hay que cambiarle a una copia para ponerla al día; null si nada. */
const arreglo = recordando(
  (m): Partial<MotorPropio> | null => {
    const c = limpia(m);
    const { anchoM, altoM, largoM, ciguenalM } = medidasMotorM(c);
    const { masaKg } = cifras(m);
    const config = configPropia(c);
    const tono = m.tono && tonoDe(m.tono);
    const mide = igual(m.cajaM[0], anchoM) && igual(m.cajaM[1], altoM) && igual(m.cajaM[2], largoM) && igual(m.ciguenalM, ciguenalM) && igual(m.masaKg, masaKg);
    if (mide && JSON.stringify(configPropia(m.config)) === JSON.stringify(config) && JSON.stringify(m.tono) === JSON.stringify(tono)) return null;
    return { ...(mide ? {} : { cajaM: [anchoM, altoM, largoM], ciguenalM, masaKg }), config, ...(tono ? { tono } : {}) };
  },
  (m) => m,
);

const entre01 = (x: number): number => Math.min(1, Math.max(0, x));

export const CODIGO_MOTOR_PROPIO: CodigoMotorPropio = {
  cifras,
  alDia(m) {
    const cambio = arreglo(m);
    return cambio ? { ...m, ...cambio } : m;
  },
  resultado(m, motivoSinPar) {
    const c = cifras(m);
    return {
      // Los demás solo miran si hay alguno: los suyos viven en el taller de motores.
      cilindros: motivoSinPar === null ? [{ volumenCm3: c.cilindradaCm3 } as never] : [],
      avisos: [],
      cilindradaCm3: c.cilindradaCm3,
      parMaxNm: c.parMaxNm,
      potenciaKW: c.potenciaKW,
      rpmMax: c.rpmCorte,
      consumoLh: c.gastoLh,
      consumoRalentiLh: c.ralentiLh,
      masaKg: m.masaKg,
      ...(motivoSinPar === null ? {} : { motivoSinPar }),
    };
  },
  noAnda(p, m, conTanque) {
    if (m ? m.estado === 'roto' : p.motorPropioRoto) return ['está roto.', m?.causa || p.motorPropioRoto?.causa, 'En el taller, toca «Reparar».'].filter(Boolean).join(' ');
    return m ? m.causa : (motivoSinFuerza(p) ?? (conTanque ? '' : SIN_COMBUSTIBLE));
  },
  deCurva(m, energia) {
    const c = cifras(m);
    return {
      parNm: (rpm, gas) => {
        const g = entre01(gas) * entre01(energia());
        return g * enCurva(c.curva, rpm, 'parNm') * entre01((c.rpmCorte - rpm) / (FRANJA_CORTE * c.rpmCorte)) - (1 - g) * enCurva(c.curva, rpm, 'frenoNm') * entre01(rpm / 50);
      },
      inerciaKgM2: c.inerciaKgM2,
      rpmCorte: c.rpmCorte,
      ralentiRpm: c.rpmRalenti,
      rpmAgarre: c.rpmAgarre,
    };
  },
  crear: (pieza, m, roto, irrompible) => new MotorPropioVivo(pieza, new MotorVivo(limpia(m)), cifras(m), roto, irrompible),
};
