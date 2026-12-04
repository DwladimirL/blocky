// El brazo de tres actuadores de los ejemplos, con piezas livianas, para las pruebas de física de la lógica.
import type { LogicaVehiculo } from '../../../src/contratos/logica';
import { carroCon, fija } from './ayudas';

/** Tornamesa (a1, eje vertical) → bloque → bisagra horizontal (a2) → bloque → pistón (p1) → bloque; livianos (2,5 kg, lo que arregló BL-VR-2) y sin botón de grupo: solo la lógica los mueve. */
export function brazoLiviano(logica?: LogicaVehiculo) {
  const bloque = { escala: [1, 1, 1] as [number, number, number], ahusado: 0, densidadKgM3: 20 };
  const sinGrupo = (reposo: number, activo: number) => ({ grupo: null, modo: 'alternar' as const, reposo, activo });
  const g = carroCon(
    [
      { uid: 'a1', tipo: 'bisagra-motor', posicion: [-0.25, 0.625, -0.5], rotacion: [0, 0, 0], enGrilla: true, nombre: 'Tornamesa', actuador: sinGrupo(0, 45) },
      { uid: 'c1', tipo: 'bloque', posicion: [-0.25, 1.0, -0.5], rotacion: [0, 0, 0], enGrilla: true, parametros: bloque },
      { uid: 'a2', tipo: 'bisagra-motor', posicion: [-0.25, 1.5, -0.5], rotacion: [0, 90, -90], enGrilla: true, nombre: 'Codo', actuador: sinGrupo(0, -30) },
      { uid: 'c2', tipo: 'bloque', posicion: [-0.25, 2.0, -0.5], rotacion: [0, 15, 0], enGrilla: false, parametros: bloque },
      { uid: 'p1', tipo: 'piston', posicion: [-0.25, 2.5, -0.5], rotacion: [0, 0, 0], enGrilla: true, nombre: 'Extensión', actuador: sinGrupo(0, 0.3) },
      { uid: 'c3', tipo: 'bloque', posicion: [-0.25, 3.0, -0.5], rotacion: [0, 0, 0], enGrilla: true, parametros: bloque },
    ],
    [fija('u1', 'b6', 'y+', 'a1', 'base'), fija('u2', 'a1', 'salida', 'c1', 'y-'), fija('u3', 'c1', 'y+', 'a2', 'base'), fija('u4', 'a2', 'salida', 'c2', 'y-'), fija('u5', 'c2', 'y+', 'p1', 'base'), fija('u6', 'p1', 'punta', 'c3', 'y-')],
    [{ uid: 'k1', desde: 'e1', hasta: 'a1' }, { uid: 'k2', desde: 'e1', hasta: 'a2' }, { uid: 'k3', desde: 'e1', hasta: 'p1' }],
  );
  if (logica) g.logica = logica;
  return g;
}

