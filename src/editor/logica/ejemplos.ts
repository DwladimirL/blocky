// Nodo `editor-construccion` (F5): las plantillas de «Ejemplos» del modo Botones. Cada una arma una o dos reglas con las piezas del vehículo del jugador
// (la primera que sirve), nunca con un objeto fijo: sin la pieza que pide, la deja «sin elegir» y la regla dice qué falta. Puro: se prueba en Node.
import type { ContextoCambios } from './cambios';
import type { ReglaSencilla, TerminoRegla } from './regla';

export interface PlantillaRegla {
  id: 'tecla' | 'cifra' | 'secuencia' | 'modo';
  titulo: string;
  /** Una frase de qué hace, para el jugador. */
  texto: string;
}

export const PLANTILLAS: PlantillaRegla[] = [
  { id: 'tecla', titulo: 'Una tecla mueve una pieza', texto: 'Cada pulsación de la tecla 1 lleva la pieza a su posición activa, y la siguiente la devuelve.' },
  { id: 'cifra', titulo: 'Sola al pasar una cifra', texto: 'Cuando la velocidad pasa de 100 km/h, la pieza se mueve; vuelve cuando baja de 90 km/h.' },
  { id: 'secuencia', titulo: 'Una cosa después de otra', texto: 'La tecla 1 mueve la primera pieza; cuando esta llegó, se mueve la segunda.' },
  { id: 'modo', titulo: 'Una tecla cambia de modo', texto: 'La tecla 2 pasa al modo siguiente. Si el vehículo no tiene modos, crea «normal» y «sport».' },
];

const tecla = (grupo: number): TerminoRegla => ({ entrada: { tipo: 'tecla', grupo, modo: 'alternada' }, negado: false });

/** Las reglas (y los modos que faltan) de una plantilla, con las piezas de este vehículo. */
export function reglasDePlantilla(id: PlantillaRegla['id'], c: ContextoCambios): { reglas: ReglaSencilla[]; modos: string[] } {
  const actuadores = c.piezas.filter((p) => p.actuador);
  const salidaA = (i: number): ReglaSencilla['entonces'] => {
    const p = actuadores[i];
    const a = p ? c.actuador(p.uid) : null;
    if (p && a) return { tipo: 'mover', pieza: p.uid, objetivo: a.activo, rampaS: 0 };
    const otra = c.piezas.find((x) => x.ordenes.length > 0);
    return otra && i === 0 ? { tipo: 'potencia', pieza: otra.uid, orden: otra.ordenes[0]!, intensidad: 1, rampaS: 0 } : { tipo: 'mover', objetivo: 0, rampaS: 0 };
  };
  switch (id) {
    case 'tecla':
      return { reglas: [{ cuando: { terminos: [tecla(1)], union: 'y', despuesS: 0 }, entonces: salidaA(0) }], modos: [] };
    case 'cifra':
      return { reglas: [{ cuando: { terminos: [{ entrada: { tipo: 'sensor', sensor: 'velocidad', op: '>', valor: 100, apaga: 90 }, negado: false }], union: 'y', despuesS: 0 }, entonces: salidaA(0) }], modos: [] };
    case 'secuencia': {
      const primera = actuadores[0];
      return {
        reglas: [
          { cuando: { terminos: [tecla(1)], union: 'y', despuesS: 0 }, entonces: salidaA(0) },
          { cuando: { terminos: [tecla(1), { entrada: { tipo: 'pieza-llego', ...(primera ? { pieza: primera.uid } : {}) }, negado: false }], union: 'y', despuesS: 0 }, entonces: salidaA(1) },
        ],
        modos: [],
      };
    }
    case 'modo':
      return { reglas: [{ cuando: { terminos: [tecla(2)], union: 'y', despuesS: 0 }, entonces: { tipo: 'modo', a: null } }], modos: c.modos.length ? [] : ['normal', 'sport'] };
  }
}
