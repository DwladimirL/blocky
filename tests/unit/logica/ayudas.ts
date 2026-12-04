// Ayudas de las pruebas de la lógica programable: un intérprete sin pantalla con pasos de 1/60 s, y un banco de física que lo conecta igual que la sesión de prueba
// (botones → intérprete + `MandoActuadores` → órdenes mezcladas → energía → física), con los ayudantes de `tests/unit/actuadores/`.
import { cargarCatalogo } from '../../../src/catalogo';
import type { AccionesEntrada, BotonEntrada } from '../../../src/contratos/entrada';
import { accionesVacias, BOTONES_GRUPO } from '../../../src/contratos/entrada';
import type { Telemetria } from '../../../src/contratos/fisica';
import type { BloqueLogica, EstadoLogica, LogicaVehiculo } from '../../../src/contratos/logica';
import type { OrdenPieza } from '../../../src/contratos/ordenes';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { cargasIniciales, repartirEnergia } from '../../../src/energia/red';
import type { ResultadoPaso } from '../../../src/fisica/simulacion';
import { SimulacionVehiculo } from '../../../src/fisica/simulacion';
import { InterpreteLogica } from '../../../src/logica/interprete';
import { MandoActuadores } from '../../../src/manejo/actuadores';
import { generarOrdenes } from '../../../src/manejo/ordenes';
import { carroCon, fija, suelo } from '../actuadores/ayudas';

export const catalogo = cargarCatalogo();
export const def = catalogo.obtener;
export const DT = 1 / 60;
export { carroCon, fija, suelo };

export const logicaDe = (bloques: BloqueLogica[], modos: string[] = []): LogicaVehiculo => ({ modos, bloques });

export const telemetria = (extra: Partial<Telemetria> = {}): Telemetria => ({ velocidadKmh: 0, altitudM: 0, aceleracionG: 0, inclinacionGrados: 0, tiempoPasoMs: 0, ...extra });

export interface OpcionesCuadro {
  /** Botones de grupo que bajan en este cuadro (el flanco). */
  pulsar?: number[];
  /** Botones de grupo sostenidos. */
  mantener?: number[];
  /** Botones sueltos (`modoSiguiente`, `reiniciar`…) que bajan en este cuadro. */
  botones?: BotonEntrada[];
  acelerar?: number;
}

export function acciones(o: OpcionesCuadro = {}, cuadro = 0): AccionesEntrada {
  const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' }, cuadro);
  a.ejes.acelerar = o.acelerar ?? 0;
  for (const g of o.pulsar ?? []) {
    a.pulsados[BOTONES_GRUPO[g - 1]!] = true;
    a.botones[BOTONES_GRUPO[g - 1]!] = true;
  }
  for (const g of o.mantener ?? []) a.botones[BOTONES_GRUPO[g - 1]!] = true;
  for (const b of o.botones ?? []) {
    a.pulsados[b] = true;
    a.botones[b] = true;
  }
  return a;
}

/** El intérprete solo, sin física: la telemetría y las acciones las pone la prueba. Cada `paso` es un cuadro de entrada con un paso de física. */
export class Banquito {
  readonly interprete: InterpreteLogica;
  private cuadro = 0;
  ultimo!: { ordenes: OrdenPieza[]; estado: EstadoLogica };

  constructor(
    logica: LogicaVehiculo,
    readonly grafo: GrafoVehiculo,
  ) {
    this.interprete = new InterpreteLogica(logica, grafo, def);
  }

  paso(tel: Partial<Telemetria> = {}, o: OpcionesCuadro = {}, directas: OrdenPieza[] = []) {
    this.interprete.fijarAcciones(acciones(o, this.cuadro++));
    this.ultimo = this.interprete.avanzar(telemetria(tel), directas, DT);
    return this.ultimo;
  }

  /** `n` pasos iguales. */
  pasos(n: number, tel: Partial<Telemetria> = {}, o: OpcionesCuadro = {}, directas: OrdenPieza[] = []) {
    for (let i = 0; i < n; i++) this.paso(tel, i === 0 ? o : { ...o, pulsar: [], botones: [] }, directas);
    return this.ultimo;
  }

  salida(id: string) {
    return this.ultimo.estado.salidas.find((s) => s.bloque === id)!;
  }

  orden(pieza: string, tipo: string) {
    return this.ultimo.ordenes.find((o) => o.pieza === pieza && o.tipo === tipo);
  }
}

/** Como la sesión de prueba, sin pantalla: la física real con la lógica puesta. Un «cuadro» es una lectura de la entrada y varios pasos de física. */
export class ManejoConLogica {
  readonly sim: SimulacionVehiculo;
  readonly mando = new MandoActuadores();
  readonly interprete: InterpreteLogica | null;
  private carga: Record<string, number>;
  private capacidadWh: number;
  private n = 0;
  private cuadroN = 0;
  ultimo!: ResultadoPaso;
  telemetria: Telemetria = telemetria();
  estado: EstadoLogica | null = null;
  ordenes: OrdenPieza[] = [];
  avisos: string[] = [];

  constructor(
    readonly grafo: GrafoVehiculo,
    readonly escenario = suelo(),
    conLogica = true,
  ) {
    this.sim = new SimulacionVehiculo(grafo, def, escenario);
    this.carga = cargasIniciales(grafo, def);
    this.capacidadWh = Object.values(this.carga).reduce((s, x) => s + x, 0);
    this.interprete = conLogica && grafo.logica ? new InterpreteLogica(grafo.logica, grafo, def) : null;
  }

  cuadro(o: OpcionesCuadro = {}, pasos = 1): ResultadoPaso {
    const a = acciones(o, this.cuadroN++);
    this.mando.procesar(a, this.grafo, def);
    this.interprete?.fijarAcciones(a);
    for (let i = 0; i < pasos; i++) {
      const directas = generarOrdenes(a, this.grafo, def, this.n++, this.mando);
      let ordenes = directas;
      if (this.interprete) {
        const r = this.interprete.avanzar(this.telemetria, directas.ordenes, DT);
        this.estado = r.estado;
        ordenes = { paso: directas.paso, ordenes: r.ordenes, demandaTotalW: r.ordenes.reduce((s, x) => s + x.demandaW, 0) };
      }
      this.ordenes = ordenes.ordenes;
      const r = repartirEnergia(this.grafo, def, ordenes, this.carga, DT);
      this.carga = r.cargaWh;
      this.ultimo = this.sim.avanzar(ordenes, r.reparto);
      this.telemetria = this.ultimo.telemetria;
      if (this.capacidadWh > 0) this.telemetria.energiaFraccion = Object.values(this.carga).reduce((s, x) => s + x, 0) / this.capacidadWh;
      this.mando.registrarEstado(this.ultimo.telemetria.actuadores);
      this.avisos.push(...this.ultimo.avisos);
    }
    return this.ultimo;
  }

  esperar(pasos: number, o: Omit<OpcionesCuadro, 'pulsar' | 'botones'> = {}): ResultadoPaso {
    return this.cuadro(o, pasos);
  }

  actuador(uid: string) {
    return this.ultimo.telemetria.actuadores!.find((a) => a.uid === uid)!;
  }

  liberar(): void {
    this.sim.liberar();
  }
}

/** El carro de referencia con un alerón: una aleta de 0,5 × 0,5 m detrás de una bisagra con motor de eje X; plegada (0°) queda de canto al aire, desplegada (80°) de cara. */
export function carroConAleron(logica?: LogicaVehiculo): GrafoVehiculo {
  const g = carroCon(
    [
      { uid: 'a1', tipo: 'bisagra-motor', posicion: [-0.25, 0.625, -0.5], rotacion: [0, 0, -90], enGrilla: true, nombre: 'Alerón', actuador: { grupo: null, modo: 'alternar', reposo: 0, activo: 80 } },
      { uid: 'f1', tipo: 'aleta', posicion: [-0.25, 0.625, -0.875], rotacion: [90, 0, 90], enGrilla: true },
    ],
    [fija('ua1', 'b6', 'y+', 'a1', 'base'), fija('ua2', 'a1', 'salida', 'f1', 'x-')],
    [{ uid: 'cb1', desde: 'e1', hasta: 'a1' }],
  );
  if (logica) g.logica = logica;
  return g;
}
