// Taller de motores (F21) · del motor (sus piezas) a lo que necesita el sintetizador. Lo que cambia mientras anda sale de `sensacion.ts`. Puro.
import type { ConfigMotor } from './modelo';
import type { ResultadoMotor } from './calculo';
import { cojeraDe, pulsos } from './encendido';
import { caracterDe, conPerillas, mezclaDe, tamanoCilindro, type IdMezcla, type Perillas } from './caracter';
import type { ConfigSonido } from './sintesis';

export function configSonido(c: ConfigMotor, r: ResultadoMotor, perillas: Perillas, mezcla: IdMezcla | 'auto' = 'auto'): ConfigSonido {
  return {
    cilindros: pulsos(c).map((e) => ({ enciende: e.enciende, bancada: e.bancada })),
    rpmCorte: c.rpmCorte,
    caracter: conPerillas(caracterDe(c, mezcla === 'auto' ? mezclaDe(c) : mezcla), perillas),
    temblor: r.temblor,
    cojera: cojeraDe(c),
    tubosParejos: c.tubosParejos,
    tamano: tamanoCilindro(c),
    rectos: c.engranes === 'rectos',
    cambioLento: Math.min(1, Math.max(0, (c.cambioMs - 60) / 240)),
    diesel: c.combustible === 'diesel',
    soplador: c.aspiracion === 'turbo' ? 1 : c.aspiracion === 'compresor' ? 2 : 0,
    nivelSoplador: perillas.soplador,
    turboTamano: c.turboTamano,
    arranqueHz: Math.min(2200, Math.max(700, 1240 / tamanoCilindro(c) ** 0.25)),
  };
}
