// F24 (D-210) · el hueco por donde la pantalla del motor propio se engancha a la de siempre. Lo que va en la carga inicial pregunta aquí; lo llena `enganche.ts` cuando baja, y mientras tanto el
// taller y la prueba son los de antes.
import type { VistaMano } from '../../editor/conectores/taller-mano';
import type { EstadoMotorPropio } from '../../contratos/motor-propio';
import type { SesionPrueba } from '../../manejo/prueba';
import type { TextoPlaca } from '../mano-encaje';
import type { AvisoTransmision } from '../marchas';
import type { MarcaJuntoAlMotor } from './marca';

export interface GanchoMotor {
  /** El «+» de lo que falta, sin taparle el motor al dedo. */
  marca: MarcaJuntoAlMotor;
  /** Pone en la mano un motor de la lista (`mio:…` o `fabrica:…`). */
  tomar(id: string): void;
  /** La placa de la mano con un motor en ella, y lo que dice el botón que lo arregla; null si la mano lleva otra cosa. */
  placa(v: VistaMano): { placa: TextoPlaca; arreglo: string | null } | null;
  /** El botón que lo arregla («Subirlo 25 cm»). */
  arreglar(): void;
  /** Bajó el código que calcula los motores: las cifras del panel ya salen. */
  alTraerCodigo(): void;
  /** El vehículo de la última vez ya está puesto: toma el motor que dejó el taller de motores, si dejó uno (M7, M16). */
  recibir(): void;
  /** Mayús + T: lleva el motor elegido al taller de motores. false: no hay uno elegido. */
  editar(): boolean;
  /** El aviso al manejar: el del motor o el de la transmisión, uno solo y en el orden del contrato. */
  aviso(prueba: SesionPrueba, motores: readonly EstadoMotorPropio[], deTransmision: AvisoTransmision | null): AvisoTransmision | null;
  /** Después de cada pintada del HUD: la barra de vueltas y el botón Nitro. null al salir de la prueba. */
  hud(prueba: SesionPrueba | null, motores: readonly EstadoMotorPropio[]): void;
}

export const gancho: { de: GanchoMotor | null } = { de: null };
