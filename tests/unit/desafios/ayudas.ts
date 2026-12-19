// BL-MJ-8 · ayudas de las pruebas de los retos: corre una creación en la física de paso fijo (como la prueba) y pasa cada paso al medidor del reto.
// Usa la misma cadena que `SesionPrueba`: acciones → órdenes → reparto de energía → `SimulacionVehiculo.avanzar`. No cambia nada de la física.
import { cargarCatalogo } from '../../../src/catalogo';
import { accionesVacias } from '../../../src/contratos/entrada';
import type { EscenarioMundo } from '../../../src/contratos/mundo';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import type { ResultadoIntento } from '../../../src/contratos/desafios';
import { cargasIniciales, repartirEnergia } from '../../../src/energia/red';
import { iniciarRapier, SimulacionVehiculo, type ResultadoPaso } from '../../../src/fisica/simulacion';
import { generarOrdenes } from '../../../src/manejo/ordenes';
import { escenarioPorId } from '../../../src/mundo/escenarios';
import { crearMedidor, datosDeCreacion, desafioPorId, type Medidor, type MuestraDesafio } from '../../../src/desafios';

export const def = cargarCatalogo().obtener;
export { iniciarRapier };

export const PASO_S = 1 / 60;

/** Lo que se manda en cada paso: ejes de manejo (o de vuelo con `cohete`) y el freno. */
export interface Mando {
  acelerar?: number;
  girar?: number;
  frenar?: boolean;
  cabeceo?: number;
  guinada?: number;
}

/** El estado que ve el piloto de la prueba en cada paso. */
export interface Vista {
  paso: number;
  muestra: MuestraDesafio | null;
  ultimo: ResultadoPaso | undefined;
}

/** La muestra del reto en un paso: tiempo, posición del chasis, velocidad y escapes del banco (lo mismo que lee `src/arranque/desafios.ts`). */
export function muestraDePaso(sim: SimulacionVehiculo, r: ResultadoPaso, tiempoS: number): MuestraDesafio {
  const c = r.estado.cuerpos.find((x) => x.id === sim.idChasis)!;
  return { tiempoS, posicion: c.posicion, velocidadKmh: r.telemetria.velocidadKmh, ...(r.telemetria.escapesBanco ? { escapes: r.telemetria.escapesBanco } : {}) };
}

export interface Intento {
  resultado: ResultadoIntento;
  medidor: Medidor;
  /** Pasos corridos. */
  pasos: number;
}

/**
 * Intenta el reto `id` con la creación `g` en el terreno del reto: corre hasta `maxS` s o hasta que se decide, con el piloto `piloto`.
 * `cortarEnS` corta la prueba antes (como volver al taller a mitad).
 */
export function intentar(id: string, g: GrafoVehiculo, piloto: (v: Vista) => Mando, o: { maxS: number; cortarEnS?: number; escenario?: EscenarioMundo; cohete?: boolean }): Intento {
  const d = desafioPorId(id)!;
  const escenario = o.escenario ?? escenarioPorId(d.terreno);
  const sim = new SimulacionVehiculo(g, def, escenario);
  const medidor = crearMedidor(id, datosDeCreacion(g, def));
  let carga = cargasIniciales(g, def);
  let ultimo: ResultadoPaso | undefined;
  let muestra: MuestraDesafio | null = null;
  const hasta = Math.round((o.cortarEnS ?? o.maxS) / PASO_S);
  let n = 0;
  try {
    for (; n < hasta; n++) {
      const m = piloto({ paso: n, muestra, ultimo });
      const a = accionesVacias({ modo: 'manejo', vehiculo: o.cohete ? 'cohete' : 'tierra' }, n);
      a.ejes.acelerar = m.acelerar ?? 0;
      a.ejes.girar = m.girar ?? 0;
      a.ejes.cabeceo = m.cabeceo ?? 0;
      a.ejes.guinada = m.guinada ?? 0;
      a.botones.frenar = m.frenar ?? false;
      const ordenes = generarOrdenes(a, g, def, n);
      const rep = repartirEnergia(g, def, ordenes, carga, PASO_S);
      carga = rep.cargaWh;
      ultimo = sim.avanzar(ordenes, rep.reparto);
      muestra = muestraDePaso(sim, ultimo, (n + 1) * PASO_S);
      medidor.muestra(muestra);
      if (medidor.decidido && o.cortarEnS === undefined) {
        n++;
        break;
      }
    }
  } finally {
    sim.liberar();
  }
  return { resultado: medidor.resultado(!medidor.decidido), medidor, pasos: n };
}
