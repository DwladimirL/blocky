// Taller de motores (F21) · del motor (sus piezas) a lo que necesita el sintetizador. Lo que cambia mientras anda sale de `sensacion.ts`. Puro.
import { dosCiguenales, esGiratoria, esOpuesto, esTriangulo, llevaCompresor, llevaTurbo, llevaValvulas, type ConfigMotor, type TipoCompresor } from './modelo';
import type { ResultadoMotor } from './calculo';
import { cojeraDe, encendidos, pulsos, seguidos } from './encendido';
import { AIRES_NORMALES, conAires, conPerillas, conToque, mezclaDe, tamanoCilindro, type Aires, type IdMezcla, type Perillas, type Toque } from './caracter';
import type { ConfigSonido, VozCompresor } from './sintesis';
import { MESA_NORMAL, acercaSola, conMicrofono, mezclaCapas, type Mesa } from './capas';
import { llevaElectrico } from './electrico';
import { puntaMs } from './giratoria';
import { valvulaMm } from './valvulas';

/** La nota de cada compresor. Los de lóbulos sueltan bocanadas y rugen grave; los tornillos cantan más arriba y más limpio; el centrífugo silba como un turbo atado a las vueltas. A oído, sin medir en uno real. */
const VOCES: Record<TipoCompresor, VozCompresor> = {
  lobulos: { porVuelta: 6.4, peso: [0.42, 0.5, 0.3, 0.2], crece: 0, aire: 0.07, late: 0.9 },
  tornillo: { porVuelta: 9.2, peso: [0.6, 0.35, 0.15, 0], crece: 0, aire: 0, late: 0 },
  centrifugo: { porVuelta: 31, peso: [0.42, 0.1, 0, 0], crece: 1, aire: 0.05, late: 0 },
};

/** Los engranes que unen dos cigüeñales. Los de pistones opuestos son más grandes, porque tienen que alcanzar de una punta a la otra; los de una H giran mucho más; los de un triángulo son nueve. Dientes supuestos; nivel, medido contra el escape. */
export const CADENA = { h: { dientes: 19, nivel: 0.09 }, opuestos: { dientes: 36, nivel: 0.024 }, triangulo: { dientes: 41, nivel: 0.03 } };

/** Tirones por vuelta de un motor de ocho polos; los hechos para girar mucho llevan la mitad. Más par, más fuerte. Nivel, medido contra el escape. */
const vozElectrica = (c: ConfigMotor) => (llevaElectrico(c) ? { porVuelta: c.rpmCorte > 9000 ? 12 : 24, nivel: 0.05 + 0.08 * Math.min(1, c.electricoNm / 500) } : null);

/** Los golpecitos de las válvulas al cerrar. Las varillas y balancines tienen juego y suenan huecos; la leva que cierra a la fuerza, seco y metálico; el actuador, a aire que se suelta. Niveles medidos contra el escape. */
function vozValvulas(c: ConfigMotor): ConfigSonido['valvulas'] {
  if (!llevaValvulas(c)) return null;
  const grande = Math.min(1.6, Math.max(0.6, valvulaMm(c).admision / 40));
  if (c.mando === 'sueltas') return { nivel: 0.05, hz: 4200, duraS: 0.0035 };
  if (c.resortes === 'sin') return { nivel: 0.052 * grande, hz: 3100 / grande ** 0.5, duraS: 0.0028 };
  return c.mando === 'varillas' ? { nivel: 0.055 * grande, hz: 2100 / grande ** 0.5, duraS: 0.0022 } : null;
}

export function configSonido(c: ConfigMotor, r: ResultadoMotor, perillas: Perillas, mezcla: IdMezcla | 'auto' = 'auto', aires: Aires = AIRES_NORMALES, mesa: Mesa = MESA_NORMAL, toque: Toque | null = null): ConfigSonido {
  const es = encendidos(c);
  const suyo = conToque(c, mezcla === 'auto' ? mezclaDe(c) : mezcla, toque);
  // La que está sola se oye aunque su aire esté apagado.
  const deAire = mesa.sola === 'viento' ? { ...aires, escape: true } : mesa.sola === 'aspiracion' ? { ...aires, admision: true } : aires;
  return {
    cilindros: pulsos(c).map((e) => ({ enciende: e.enciende, bancada: e.bancada, duerme: e.duerme })),
    rpmCorte: c.rpmCorte,
    caracter: conMicrofono(conAires(conPerillas(suyo, perillas), deAire), mesa.microfono),
    capas: mezclaCapas(mesa, suyo.aspiracion),
    sola: acercaSola(mesa),
    temblor: r.temblor,
    cojera: cojeraDe(c),
    tubosParejos: c.tubosParejos,
    // Con uno o dos golpes seguidos por lado (todos los de fábrica) queda como se afinó.
    cercania: es.some((e) => e.bancada) ? Math.min(0.4, 0.12 * Math.max(0, seguidos(es) - 2)) : 0,
    tamano: tamanoCilindro(c),
    rectos: c.engranes === 'rectos',
    cadena: !dosCiguenales(c) ? null : esTriangulo(c) ? CADENA.triangulo : esOpuesto(c) ? CADENA.opuestos : CADENA.h,
    electrico: vozElectrica(c),
    valvulas: vozValvulas(c),
    // Una hélice de cilindros: el ruido crece mucho más rápido que las vueltas.
    aspas: esGiratoria(c) && aires.helice ? { cuantas: c.cilindros, nivel: Math.min(0.5, 0.17 * (puntaMs(c, c.rpmCorte) / 74) ** 2.5) } : null,
    cambioLento: Math.min(1, Math.max(0, (c.cambioMs - 60) / 240)),
    diesel: c.combustible === 'diesel',
    turbo: llevaTurbo(c),
    compresor: llevaCompresor(c) ? VOCES[c.compresorTipo] : null,
    nivelSoplador: perillas.soplador,
    siseo: aires.soplador ? 1 : 0,
    soplo: aires.soplo ? 1 : 0,
    turboTamano: c.turboTamano,
    arranqueHz: Math.min(2200, Math.max(700, 1240 / tamanoCilindro(c) ** 0.25)),
  };
}
