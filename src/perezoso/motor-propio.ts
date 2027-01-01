// F24 (D-210): el código del motor propio, que trae el del taller de motores. Se pide al abrir un vehículo que lleve uno; con él ya abajo, la hoja, la transmisión y la prueba lo usan por
// `src/motor-propio/puerto.ts`.
import { usarCodigoMotorPropio } from '../motor-propio/puerto';
import { crearTrozoAPedido } from './cargador';

export const trozoMotorPropio = crearTrozoAPedido('tu motor', () =>
  import('../motor-propio/calculo').then((m) => {
    usarCodigoMotorPropio(m.CODIGO_MOTOR_PROPIO);
    return m;
  }),
);
