// Nodo `desafios` · la lista de retos y el medidor de cada uno (BL-MJ-8).
import type { Desafio } from '../contratos/desafios';
import type { DatosCreacion, Medidor } from './medir';
import { CUESTA, MedidorCuesta } from './retos/cuesta';
import { CARGA_500, MedidorCarga } from './retos/carga';
import { MedidorVolar, VOLAR_200 } from './retos/volar';
import { FRENAR_50, MedidorFrenar } from './retos/frenar';
import { MedidorReloj, RELOJ_1MIN } from './retos/reloj';

/** Los cinco retos, en el orden de la lista. */
export const DESAFIOS: readonly Desafio[] = [CUESTA, CARGA_500, VOLAR_200, FRENAR_50, RELOJ_1MIN];

export function desafioPorId(id: string | null | undefined): Desafio | undefined {
  return DESAFIOS.find((d) => d.id === id);
}

/** Un medidor nuevo para un intento del reto con esa creación. */
export function crearMedidor(id: string, datos: DatosCreacion): Medidor {
  switch (id) {
    case CUESTA.id:
      return new MedidorCuesta();
    case CARGA_500.id:
      return new MedidorCarga(datos);
    case VOLAR_200.id:
      return new MedidorVolar();
    case FRENAR_50.id:
      return new MedidorFrenar();
    case RELOJ_1MIN.id:
      return new MedidorReloj(datos);
    default:
      throw new Error(`Reto desconocido: ${id}`);
  }
}
