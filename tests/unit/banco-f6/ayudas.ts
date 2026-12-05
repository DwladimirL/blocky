// Ayudas de las pruebas del banco con motor (BL-T6-BANCO): la sesión de prueba sin pantalla, paso a paso, con combustible y el mando del banco.
import { cargarCatalogo } from '../../../src/catalogo';
import { accionesVacias } from '../../../src/contratos/entrada';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { litrosIniciales, repartirCombustible } from '../../../src/energia/combustible';
import { cargasIniciales, repartirEnergia } from '../../../src/energia/red';
import type { ResultadoPaso } from '../../../src/fisica/simulacion';
import { iniciarRapier, SimulacionVehiculo } from '../../../src/fisica/simulacion';
import { MandoBanco } from '../../../src/manejo/banco-motor';
import { generarOrdenes } from '../../../src/manejo/ordenes';
import { BANCO } from '../../../src/mundo/escenarios';
import type { BuscarDef } from '../../../src/vehiculo/geometria';
import { calcularMotorCilindros } from '../../../src/catalogo/motor';
import { configuracionDeMotorPieza } from '../../../src/vehiculo/geometria';

export { iniciarRapier };
export const def: BuscarDef = cargarCatalogo().obtener;
export const DT = 1 / 60;

export class BancoMotor {
  readonly sim: SimulacionVehiculo;
  readonly mando: MandoBanco;
  private carga: Record<string, number>;
  litros: Record<string, number>;
  private n = 0;
  ultimo!: ResultadoPaso;

  constructor(readonly grafo: GrafoVehiculo, opciones: { litros?: Record<string, number> } = {}) {
    this.sim = new SimulacionVehiculo(structuredClone(grafo), def, BANCO);
    this.carga = cargasIniciales(grafo, def);
    this.litros = { ...litrosIniciales(grafo, def), ...opciones.litros };
    const motor = grafo.piezas.find((p) => def(p.tipo)?.categoria === 'motor-cilindros')!;
    this.mando = new MandoBanco(motor.uid, calcularMotorCilindros(configuracionDeMotorPieza(def(motor.tipo)!, motor)));
  }

  /** `acelerador`: la barra del banco (0 a 1). */
  correr(pasos: number, acelerador = 0): ResultadoPaso {
    for (let i = 0; i < pasos; i++) {
      const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' }, this.n);
      a.ejes.aceleradorBanco = acelerador;
      const base = generarOrdenes(a, this.grafo, def, this.n++);
      const o = this.mando.ordenes(base, this.ultimo?.telemetria ?? { velocidadKmh: 0, altitudM: 0, aceleracionG: 0, inclinacionGrados: 0, tiempoPasoMs: 0 }, DT);
      const r = repartirEnergia(this.grafo, def, o, this.carga, DT);
      this.carga = r.cargaWh;
      const cargas: Record<string, number> = {};
      for (const p of this.grafo.piezas) if (def(p.tipo)?.categoria === 'motor-cilindros') cargas[p.uid] = Math.abs(o.ordenes.find((x) => x.pieza === p.uid && x.tipo === 'acelerar')?.intensidad ?? 0);
      const c = repartirCombustible(this.grafo, def, this.litros, DT, { cargas });
      this.litros = c.litros;
      this.ultimo = this.sim.avanzar(o, { ...r.reparto, fraccionesCombustible: c.fracciones });
    }
    return this.ultimo;
  }
}
