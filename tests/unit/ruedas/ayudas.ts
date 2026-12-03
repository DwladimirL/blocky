// Ayudas de las pruebas de BL-T4-RUEDAS: el carro de ejemplo con otra medida de rueda y un catálogo con un motor eléctrico de mucha potencia.
import { cargarCatalogo } from '../../../src/catalogo';
import { CARRO_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { DefinicionPieza } from '../../../src/contratos/catalogo';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import type { BuscarDef } from '../../../src/vehiculo/geometria';

export const def: BuscarDef = cargarCatalogo().obtener;
export { CARRO_EJEMPLO };

/** Copia del grafo con todas las ruedas con esta medida (D-43). Sin medida, deja la del catálogo. */
export function conRuedas(g: GrafoVehiculo, radioM?: number, anchoM = 0.25): GrafoVehiculo {
  const c = structuredClone(g);
  if (radioM === undefined) return c;
  for (const p of c.piezas) if (p.tipo === 'rueda') p.rueda = { radioM, anchoM };
  return c;
}

/**
 * El mismo catálogo, con un motor eléctrico de 40 kW que gira como mucho a 400 rpm y una batería grande: con esa potencia el carro ya no se frena por
 * falta de potencia a unos 76 km/h, sino por el giro máximo del motor (400 rpm × el radio de la rueda: 53 km/h con 0,35 m, 91 km/h con 0,6 m, ambos
 * dentro de lo que el carro sin dirección sostiene recto). Es donde el radio cambia la velocidad máxima.
 */
export const defPotente: BuscarDef = (tipo) => {
  const d = def(tipo);
  if (!d) return d;
  if (tipo === 'motor-electrico') {
    return {
      ...d,
      stats: d.stats.map((s) => (s.clave === 'potencia' ? { ...s, valor: 40000 } : s.clave === 'rpmMax' ? { ...s, valor: 400 } : s)),
      energia: { ...d.energia, consumoW: 40000 },
    } as DefinicionPieza;
  }
  if (tipo === 'bateria') return { ...d, energia: { ...d.energia, produccionW: 50000, capacidadWh: 1000000 }, stats: d.stats.map((s) => (s.clave === 'salidaMax' ? { ...s, valor: 50000 } : s)) } as DefinicionPieza;
  return d;
};

// — Un banco de paso fijo con el catálogo que se le dé —
import { Quaternion, Vector3 } from 'three';
import { accionesVacias } from '../../../src/contratos/entrada';
import type { EscenarioMundo } from '../../../src/contratos/mundo';
import { cargasIniciales, repartirEnergia } from '../../../src/energia/red';
import type { ResultadoPaso } from '../../../src/fisica/simulacion';
import { iniciarRapier, SimulacionVehiculo } from '../../../src/fisica/simulacion';
import { generarOrdenes } from '../../../src/manejo/ordenes';
import { SUELO_CON_RAMPA } from '../../../src/mundo/escenarios';

export { iniciarRapier };

export const ESCENARIO_PLANO: EscenarioMundo = {
  id: 'plano-ruedas',
  nombre: 'Suelo plano de prueba',
  geometria: [{ id: 'suelo', tipo: 'suelo', posicion: [0, -0.5, 0], medidas: [6000, 1, 6000], rotacion: [0, 0, 0], friccion: 1 }],
  apariciones: [{ id: 'inicio', posicion: [0, 0, 0], rumboGrados: 0 }],
  franjasAltitud: SUELO_CON_RAMPA.franjasAltitud,
  limites: { radioM: 2900, alturaMinM: -20 },
};

export class BancoRuedas {
  readonly sim: SimulacionVehiculo;
  private carga: Record<string, number>;
  private n = 0;
  ultimo!: ResultadoPaso;

  constructor(
    readonly grafo: GrafoVehiculo,
    readonly buscar: BuscarDef = def,
    readonly escenario: EscenarioMundo = ESCENARIO_PLANO,
  ) {
    this.sim = new SimulacionVehiculo(grafo, buscar, escenario);
    this.carga = cargasIniciales(grafo, buscar);
  }

  correr(pasos: number, mando: { acelerar?: number; frenar?: boolean } | ((i: number) => { acelerar?: number; frenar?: boolean }), alPaso?: (r: ResultadoPaso, i: number) => void): ResultadoPaso {
    for (let i = 0; i < pasos; i++) {
      const m = typeof mando === 'function' ? mando(i) : mando;
      const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' }, this.n);
      a.ejes.acelerar = m.acelerar ?? 0;
      a.botones.frenar = m.frenar ?? false;
      const o = generarOrdenes(a, this.grafo, this.buscar, this.n++);
      const r = repartirEnergia(this.grafo, this.buscar, o, this.carga, 1 / 60);
      this.carga = r.cargaWh;
      this.ultimo = this.sim.avanzar(o, r.reparto);
      alPaso?.(this.ultimo, i);
    }
    return this.ultimo;
  }

  private get chasis() {
    return this.ultimo.estado.cuerpos.find((c) => c.id === this.sim.idChasis)!;
  }

  get velAdelante(): number {
    return new Vector3(...this.chasis.velocidadLineal).dot(new Vector3(0, 0, 1).applyQuaternion(new Quaternion(...this.chasis.rotacion)));
  }

  get posicion(): Vector3 {
    return new Vector3(...this.chasis.posicion);
  }

  liberar(): void {
    this.sim.liberar();
  }
}
