// Transmisión · las cajas de fábrica. Se llaman por lo que son. Sus medidas aguantan el par que dice cada una; con «A la medida» se ajustan al motor.
import { aLaMedida, type ConfigTransmision } from './index';

/** Doble embrague de siete marchas para un V8 de calle: la del motor de referencia. */
export const TRANSMISION_BASE: ConfigTransmision = aLaMedida(
  {
    nombreCaja: 'Siete marchas de doble embrague', acople: 'embrague', embragueDiametroMm: 240, embragueDiscos: 1, convertidorDiametroMm: 280, convertidorBloqueo: true,
    marchas: [4.38, 2.86, 1.92, 1.37, 1, 0.82, 0.73], cambioMs: 100, engranes: 'helicoidales', engraneTamanoMm: 75, engraneAnchoMm: 22,
    cardanMaterial: 'acero', cardanDiametroMm: 76, cardanParedMm: 2, cardanLargoM: 1.1, diferencial: 'autoblocante', coronaMm: 160, relacionFinal: 2.82,
  },
  620,
  7200,
);

export interface CajaDeFabrica {
  id: string;
  resumen: string;
  config: ConfigTransmision;
}
const de = (id: string, resumen: string, parNm: number, rpm: number, cambios: Partial<ConfigTransmision>): CajaDeFabrica => ({ id, resumen, config: aLaMedida({ ...TRANSMISION_BASE, ...cambios }, parNm, rpm) });

export const CAJAS: readonly CajaDeFabrica[] = [
  { id: 'doble', resumen: 'Rápida y suave: 100 ms por cambio.', config: TRANSMISION_BASE },
  de('manual', 'Embrague de pie y palanca: cambios lentos, con golpe de engranes.', 350, 7000, { nombreCaja: 'Manual de seis', marchas: [3.8, 2.2, 1.52, 1.15, 0.92, 0.75], relacionFinal: 3.6, cambioMs: 320, diferencial: 'abierto' }),
  de('secuencial', 'De carreras: engranes rectos que aúllan y cambios de 50 ms.', 700, 9500, { nombreCaja: 'Secuencial de carreras', marchas: [2.9, 2.15, 1.7, 1.4, 1.18, 1], relacionFinal: 4, cambioMs: 50, engranes: 'rectos', cardanMaterial: 'carbono', diferencial: 'bloqueado' }),
  de('vieja', 'Tres marchas y un convertidor que patina siempre: el motor sube antes que el carro.', 600, 6000, { nombreCaja: 'Automática vieja de tres', acople: 'convertidor', convertidorBloqueo: false, marchas: [2.48, 1.48, 1], relacionFinal: 3.4, cambioMs: 450, diferencial: 'abierto' }),
  de('automatica', 'Convertidor que empuja al salir y se bloquea al rodar.', 900, 6500, { nombreCaja: 'Automática de ocho', acople: 'convertidor', convertidorBloqueo: true, marchas: [4.71, 3.14, 2.1, 1.67, 1.29, 1, 0.84, 0.67], relacionFinal: 2.62, cambioMs: 200 }),
  de('dragster', 'Dos marchas, enorme y bloqueada. Para salir como un cañón.', 4000, 9000, { nombreCaja: 'De dragster, dos marchas', marchas: [1.8, 1], relacionFinal: 3.6, cambioMs: 60, engranes: 'rectos', cardanLargoM: 0.8, diferencial: 'bloqueado' }),
  de('camion', 'Nueve marchas cortísimas para mover toneladas despacio.', 4500, 2600, { nombreCaja: 'De camión, nueve marchas', marchas: [8, 5.9, 4.4, 3.3, 2.45, 1.8, 1.35, 1, 0.78], relacionFinal: 3.4, cambioMs: 600, cardanLargoM: 1.3 }),
];
