// `mecanica-motor` (D-47): la cinemática de cada cilindro, la que anima el banco (BL-T6-BANCO) y usará el motor armado a mano (D-63).
import type { ConfiguracionMotorCilindros, PoseCilindro, PosesMotor } from '../../contratos/catalogo';
import { desfaseCilindroGrados, mecanicaPorDefecto } from '../../contratos/catalogo';
import { cilindrosQueEntran } from './calculo';
import { recortarMecanica, relacionBiela } from './mecanica';

/**
 * Pose de cada cilindro con el cigüeñal en `anguloCiguenalGrados` (cumple `PosesMotor`). Con r = carrera ÷ 2, L = biela y θ = ángulo del cilindro
 * (el del cigüeñal menos su desfase de encendido, `desfaseCilindroGrados`): el bulón queda a x = r·cos θ + √(L² − r²·sen² θ) del eje, la misma cuenta de
 * `cifrasBielaManivela` sin desfase de guía; el pistón bajó (r + L) − x y la biela se inclina asin(r·sen θ ÷ L).
 * Los cilindros son los que entran al motor (como en `calcularMotorCilindros`) y la biela es la recortada; sin `mecanica`, la de `mecanicaPorDefecto`.
 */
export const posesMotor: PosesMotor = (config: ConfiguracionMotorCilindros, anguloCiguenalGrados: number): PoseCilindro[] => {
  const cilindros = cilindrosQueEntran(config);
  const n = cilindros.length;
  const { mecanica } = recortarMecanica(config.mecanica ?? mecanicaPorDefecto({ cilindros }), cilindros);
  const giro = Number.isFinite(anguloCiguenalGrados) ? anguloCiguenalGrados : 0;
  return cilindros.map((c, i) => {
    const theta = (((giro - desfaseCilindroGrados(i, n)) % 360) + 360) % 360;
    const t = (theta * Math.PI) / 180;
    const r = c.carreraMm / 2000;
    // La biela de este cilindro: la del motor, llevada a lo que cumple biela ÷ carrera con él (siempre más larga que la manivela: da la vuelta).
    const L = (relacionBiela(mecanica.largoBielaMm, c.carreraMm) * c.carreraMm) / 1000;
    const s = r * Math.sin(t);
    const x = r * Math.cos(t) + Math.sqrt(L * L - s * s);
    return { cilindro: i, anguloCiguenalGrados: theta, pistonM: r + L - x, bielaAnguloGrados: (Math.asin(s / L) * 180) / Math.PI };
  });
};
