// Taller de motores (F21) · del motor (sus piezas) a lo que necesita el sintetizador. Lo que cambia mientras anda sale de `sensacion.ts`. Puro.
import { dosCiguenales, esOpuesto, llevaCompresor, llevaTurbo, type ConfigMotor, type TipoCompresor } from './modelo';
import type { ResultadoMotor } from './calculo';
import { cojeraDe, encendidos, pulsos, seguidos } from './encendido';
import { caracterDe, conPerillas, mezclaDe, tamanoCilindro, type IdMezcla, type Perillas } from './caracter';
import type { ConfigSonido, VozCompresor } from './sintesis';
import { llevaElectrico } from './electrico';

/** La nota de cada compresor. Los de lóbulos sueltan bocanadas y rugen grave; los tornillos cantan más arriba y más limpio; el centrífugo silba como un turbo atado a las vueltas. A oído, sin medir en uno real. */
const VOCES: Record<TipoCompresor, VozCompresor> = {
  lobulos: { porVuelta: 6.4, peso: [0.42, 0.5, 0.3, 0.2], crece: 0, aire: 0.07, late: 0.9 },
  tornillo: { porVuelta: 9.2, peso: [0.6, 0.35, 0.15, 0], crece: 0, aire: 0, late: 0 },
  centrifugo: { porVuelta: 31, peso: [0.42, 0.1, 0, 0], crece: 1, aire: 0.05, late: 0 },
};

/** Los engranes que unen dos cigüeñales. Los de pistones opuestos son más grandes, porque tienen que alcanzar de una punta a la otra; los de una H giran mucho más. Dientes supuestos; nivel, medido contra el escape. */
export const CADENA = { h: { dientes: 19, nivel: 0.09 }, opuestos: { dientes: 36, nivel: 0.024 } };

/** Tirones por vuelta de un motor de ocho polos; los hechos para girar mucho llevan la mitad. Más par, más fuerte. Nivel, medido contra el escape. */
const vozElectrica = (c: ConfigMotor) => (llevaElectrico(c) ? { porVuelta: c.rpmCorte > 9000 ? 12 : 24, nivel: 0.05 + 0.08 * Math.min(1, c.electricoNm / 500) } : null);

export function configSonido(c: ConfigMotor, r: ResultadoMotor, perillas: Perillas, mezcla: IdMezcla | 'auto' = 'auto'): ConfigSonido {
  const es = encendidos(c);
  return {
    cilindros: pulsos(c).map((e) => ({ enciende: e.enciende, bancada: e.bancada, duerme: e.duerme })),
    rpmCorte: c.rpmCorte,
    caracter: conPerillas(caracterDe(c, mezcla === 'auto' ? mezclaDe(c) : mezcla), perillas),
    temblor: r.temblor,
    cojera: cojeraDe(c),
    tubosParejos: c.tubosParejos,
    // Con uno o dos golpes seguidos por lado (todos los de fábrica) queda como se afinó.
    cercania: es.some((e) => e.bancada) ? Math.min(0.4, 0.12 * Math.max(0, seguidos(es) - 2)) : 0,
    tamano: tamanoCilindro(c),
    rectos: c.engranes === 'rectos',
    cadena: !dosCiguenales(c) ? null : esOpuesto(c) ? CADENA.opuestos : CADENA.h,
    electrico: vozElectrica(c),
    cambioLento: Math.min(1, Math.max(0, (c.cambioMs - 60) / 240)),
    diesel: c.combustible === 'diesel',
    turbo: llevaTurbo(c),
    compresor: llevaCompresor(c) ? VOCES[c.compresorTipo] : null,
    nivelSoplador: perillas.soplador,
    turboTamano: c.turboTamano,
    arranqueHz: Math.min(2200, Math.max(700, 1240 / tamanoCilindro(c) ** 0.25)),
  };
}
