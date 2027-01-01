// El trozo que dibuja los motores propios (F24, D-210): el armado del taller de motores y lo que lo deja en pocas mallas. Lo pide `src/render/escena/motor-propio.ts` cuando el vehículo lleva
// uno; un vehículo sin motor propio nunca lo baja.
import type { Mesh } from 'three';
import type { Uid } from '../contratos/comunes';
import { MotoresPropiosEnEscena } from '../render/motor-propio/en-escena';
import { dibujarMotor } from '../taller-motores/armado';
import { normalizar } from '../taller-motores/modelo';

export const crearMotoresPropios = (alListo: (uid: Uid, malla: Mesh) => void): MotoresPropiosEnEscena => new MotoresPropiosEnEscena((m) => dibujarMotor(normalizar(m.config)), alListo);
