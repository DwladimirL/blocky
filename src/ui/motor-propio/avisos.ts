// F24 (`MotorPropio.md`, M19 a M23) · qué dice la prueba de un motor propio: una cosa a la vez, la más urgente. Puro.
import type { EstadoMotorPropio } from '../../contratos/motor-propio';
import type { AvisoTransmision } from '../marchas';
import { entero } from './numero';

/** Desde qué parte de su límite está por romperse, y cuándo un aviso ya puesto se quita: al borde no parpadea. */
export const USO_CERCA = 0.9;
const USO_YA_NO = 0.85;
/** Rebotando en el corte, cada golpe de empuje dura un instante y el motor se repone: se avisa solo si el castigo ya se acumula hasta aquí. */
const DANO_EN_CORTE = 0.25;

export interface LoDemas {
  /** Por qué no enciende este motor, según sus cifras; «» si enciende. */
  noEnciende: string;
  rpmCorte: number;
  /** ¿Lleva un rato en el corte? */
  enCorte: boolean;
  /** La marcha que sigue («4.ª»), con la caja en manual; null si no hay una que pedir. */
  siguiente: string | null;
  irrompible: boolean;
  /** El aviso de la transmisión que tocaría si el motor no dijera nada. */
  deTransmision: AvisoTransmision | null;
  /** ¿El de por romperse ya está a la vista? */
  yaCerca: boolean;
}

/** Así empiezan las causas de la física cuando no hay tanque o no tiene cable (`src/motor-propio/en-prueba.ts`). */
const SIN_GASOLINA = 'No le llega combustible: ';
const punto = (t: string): string => (/[.!?»]$/.test(t) ? t : `${t}.`);
const frase = (t: string): string => punto(t.charAt(0).toUpperCase() + t.slice(1));
const aviso = (tipo: AvisoTransmision['tipo'], titulo: string, detalle: string, usoPct?: number): AvisoTransmision => ({ tipo, titulo, detalle, ...(usoPct === undefined ? {} : { usoPct }) });

/** El de ahora, en el orden del contrato: roto, no enciende, sin combustible, lo que le falta o se rompió a la transmisión, por romperse, en el corte. null si no hay nada que decir. */
export function avisoDelMotor(e: EstadoMotorPropio, o: LoDemas): AvisoTransmision | null {
  if (e.estado === 'roto') return aviso('rota', 'Motor roto.', `${frase(e.causa || 'se pasó de lo que aguanta')} Repáralo en el taller.`);
  if (e.causa && e.causa === o.noEnciende) return aviso('no', 'No enciende.', frase(e.causa.replace(/^No enciende: /, '')));
  if (e.causa.startsWith('Se acabó')) return aviso('gas', 'Sin combustible.', 'El motor se apagó. ⟲ empieza de nuevo con el tanque lleno.');
  if (e.causa.startsWith(SIN_GASOLINA)) return aviso('gas', 'Sin combustible.', frase(e.causa.slice(SIN_GASOLINA.length)));
  if (e.causa) return aviso('no', 'El motor se apagó.', frase(e.causa));
  const t = o.deTransmision;
  if (t && (t.tipo === 'rota' || t.tipo === 'falta')) return t;
  const { esfuerzo } = e;
  // En su corte, un motor sano pasa del 90 % en vueltas y no se rompe: eso lo dice «En el corte». Por romperse es pasarse de ahí, o cualquier otra carga.
  const deVueltas = esfuerzo?.cifras?.unidad === 'rpm' && o.rpmCorte < esfuerzo.cifras.limite && esfuerzo.cifras.valor <= o.rpmCorte * 1.01;
  const rebota = e.rpm > o.rpmCorte * 0.9 && esfuerzo?.cifras?.unidad !== 'rpm' && e.dano < DANO_EN_CORTE;
  if (esfuerzo && !deVueltas && !rebota && !o.irrompible && esfuerzo.uso >= (o.yaCerca ? USO_YA_NO : USO_CERCA)) {
    const c = esfuerzo.cifras;
    const pct = Math.round(Math.min(1, esfuerzo.uso) * 100);
    const cuanto = c ? `${c.unidad === 'rpm' ? '' : `${c.que}: `}${entero(c.valor)} de ${entero(c.limite)} ${c.unidad}` : `Va al ${pct} % de lo que aguanta`;
    return aviso('cerca', 'Por romperse.', `${cuanto}: ${!c || c.unidad === 'rpm' ? 'suelta el gas o sube la marcha.' : 'suelta el gas.'}`, pct);
  }
  if (t?.tipo === 'cerca') return t;
  if (o.enCorte) return aviso('corte', 'En el corte.', `A ${entero(o.rpmCorte)} rpm no sube más${o.siguiente ? `: pasa a ${o.siguiente}.` : ': suelta el gas.'}`);
  return t;
}
