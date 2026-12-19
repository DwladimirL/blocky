// BL-MJ-9: una prueba falsa con lo que el registro lee (`FuenteTelemetria`), para probar sin física.
import type { FuenteTelemetria } from '../../../src/telemetria/muestras';
import type { Telemetria } from '../../../src/contratos/fisica';
import type { BalanceCombustible, BalanceEnergia } from '../../../src/contratos/energia';

export class PruebaFalsa implements FuenteTelemetria {
  tiempoS = 0;
  telemetria: Telemetria = { velocidadKmh: 0, altitudM: 0, aceleracionG: 0, inclinacionGrados: 0, tiempoPasoMs: 0 };
  balance: BalanceEnergia = { produccionW: 0, consumoW: 0, faltanteW: 0, cargaWh: {}, cargaTotalWh: 0, capacidadTotalWh: 0 };
  balanceCombustible: BalanceCombustible = { consumoLh: 0, faltanteLh: 0, litros: {}, litrosTotal: 0, capacidadTotalL: 0, sinCombustible: [] };
  conMotorCilindros = false;

  /** Un carro eléctrico: batería de 500 Wh llena y un motor. */
  static electrico(): PruebaFalsa {
    const p = new PruebaFalsa();
    p.balance = { ...p.balance, cargaTotalWh: 500, capacidadTotalWh: 500 };
    p.telemetria.rpmMotor = 0;
    return p;
  }

  /** Avanza `s` segundos de prueba (pasos de 1/60 s, como la física) y llama `alPaso` en cada uno. */
  avanzar(s: number, alPaso?: (p: PruebaFalsa) => void): void {
    const pasos = Math.round(s * 60);
    for (let i = 0; i < pasos; i++) {
      this.tiempoS += 1 / 60;
      alPaso?.(this);
    }
  }
}
