// Datos de ejemplo de `PlanoGuardado`: el carro de ejemplo guardado sin miniatura.
import type { PlanoGuardado } from '../planos';
import { CARRO_EJEMPLO_JSON } from './vehiculo';

export const PLANO_EJEMPLO: PlanoGuardado = {
  id: 'plano-ejemplo',
  nombre: 'Carro de ejemplo',
  creado: '2026-11-28T15:00:00.000-08:00',
  actualizado: '2026-11-28T15:00:00.000-08:00',
  miniatura: null,
  vehiculo: CARRO_EJEMPLO_JSON,
};
