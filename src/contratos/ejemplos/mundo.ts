// Datos de ejemplo de `EscenarioMundo`: suelo plano con una rampa y dos franjas de altitud.
import type { EscenarioMundo } from '../mundo';

export const ESCENARIO_EJEMPLO: EscenarioMundo = {
  id: 'ejemplo',
  nombre: 'Suelo plano de ejemplo',
  geometria: [
    { id: 'suelo', tipo: 'suelo', posicion: [0, -0.5, 0], medidas: [200, 1, 200], rotacion: [0, 0, 0], friccion: 1 },
    { id: 'rampa', tipo: 'rampa', posicion: [0, 0.843, 30], medidas: [8, 0.4, 12], rotacion: [-10, 0, 0], friccion: 1 },
  ],
  apariciones: [{ id: 'inicio', posicion: [0, 0, 0], rumboGrados: 0 }],
  franjasAltitud: [
    { desdeM: 0, gravedadMs2: 9.81, densidadAireKgM3: 1.225, colorCielo: '#a9cde6' },
    { desdeM: 10000, gravedadMs2: 8.5, densidadAireKgM3: 0.41, colorCielo: '#3f6fa8' },
  ],
  limites: { radioM: 95, alturaMinM: -20 },
};
