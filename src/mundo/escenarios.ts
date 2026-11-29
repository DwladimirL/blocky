// Nodo `mundo-pruebas`: escenarios y condiciones por altitud (D-15).
import { Color } from 'three';
import type { CondicionesAltitud, EscenarioMundo } from '../contratos/mundo';

/** Franjas del cielo al espacio, sin órbitas. Valores simplificados. */
export const FRANJAS_ESTANDAR = [
  { desdeM: 0, gravedadMs2: 9.81, densidadAireKgM3: 1.225, colorCielo: '#a9cde6' },
  { desdeM: 2000, gravedadMs2: 9.6, densidadAireKgM3: 1.0, colorCielo: '#7fb0d9' },
  { desdeM: 10000, gravedadMs2: 8.5, densidadAireKgM3: 0.41, colorCielo: '#3f6fa8' },
  { desdeM: 30000, gravedadMs2: 6.0, densidadAireKgM3: 0.02, colorCielo: '#182b52' },
  { desdeM: 60000, gravedadMs2: 3.0, densidadAireKgM3: 0, colorCielo: '#05070f' },
];

/** Suelo plano con una rampa (sube, meseta, baja): el escenario de la rebanada de F0. */
export const SUELO_CON_RAMPA: EscenarioMundo = {
  id: 'suelo-con-rampa',
  nombre: 'Suelo plano con rampa',
  geometria: [
    { id: 'suelo', tipo: 'suelo', posicion: [0, -0.5, 0], medidas: [400, 1, 400], rotacion: [0, 0, 0], friccion: 1 },
    // Una rampa de 10° que sube 2 m, una meseta de 10 m y otra rampa que baja: sin saltos que vuelquen el carro.
    { id: 'rampa', tipo: 'rampa', posicion: [0, 0.843, 30], medidas: [8, 0.4, 12], rotacion: [-10, 0, 0], friccion: 1 },
    { id: 'meseta', tipo: 'plataforma', posicion: [0, 1.041, 40.874], medidas: [8, 2.082, 10], rotacion: [0, 0, 0], friccion: 1 },
    { id: 'bajada', tipo: 'rampa', posicion: [0, 0.843, 51.748], medidas: [8, 0.4, 12], rotacion: [10, 0, 0], friccion: 1 },
  ],
  apariciones: [{ id: 'inicio', posicion: [0, 0, 0], rumboGrados: 0 }],
  franjasAltitud: FRANJAS_ESTANDAR,
  limites: { radioM: 190, alturaMinM: -20 },
};

const suave = (t: number) => t * t * (3 - 2 * t);

/** Gravedad, aire y cielo a una altitud: interpolación suave entre franjas, nunca a saltos. */
export function condicionesEn(escenario: EscenarioMundo, altitudM: number): CondicionesAltitud {
  const f = escenario.franjasAltitud;
  const primera = f[0]!;
  if (altitudM <= primera.desdeM || f.length === 1) {
    return { gravedadMs2: primera.gravedadMs2, densidadAireKgM3: primera.densidadAireKgM3, colorCielo: primera.colorCielo };
  }
  for (let i = 0; i < f.length - 1; i++) {
    const a = f[i]!;
    const b = f[i + 1]!;
    if (altitudM < b.desdeM) {
      const t = suave((altitudM - a.desdeM) / (b.desdeM - a.desdeM));
      const color = new Color(a.colorCielo).lerp(new Color(b.colorCielo), t);
      return {
        gravedadMs2: a.gravedadMs2 + (b.gravedadMs2 - a.gravedadMs2) * t,
        densidadAireKgM3: a.densidadAireKgM3 + (b.densidadAireKgM3 - a.densidadAireKgM3) * t,
        colorCielo: '#' + color.getHexString(),
      };
    }
  }
  const u = f[f.length - 1]!;
  return { gravedadMs2: u.gravedadMs2, densidadAireKgM3: u.densidadAireKgM3, colorCielo: u.colorCielo };
}
