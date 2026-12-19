// Nodo `manejo-vehiculo`: la sesión de prueba. Arma la física desde una copia del grafo (D-11), traduce
// la entrada en órdenes, reparte energía y avanza la simulación. Al salir se descarta todo: el grafo queda intacto.
import type { Uid } from '../contratos/comunes';
import type { AccionesEntrada } from '../contratos/entrada';
import type { BalanceCombustible, BalanceEnergia, RepartoEnergia } from '../contratos/energia';
import type { OrdenesPiezas } from '../contratos/ordenes';
import type { AvisoFisica, EstadoFisico, Telemetria } from '../contratos/fisica';
import type { EstadoLogica } from '../contratos/logica';
import type { EscenarioMundo } from '../contratos/mundo';
import type { Cifra } from '../contratos/stats';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import type { SesionClima } from '../contratos/clima';
import type { AvisoVia, ConvoyEnVia, Via } from '../contratos/rieles';
import { ANCHO_VIA_M, erroresConvoy, prepararVia, TOLERANCIA_ANCHO_M } from '../contratos/rieles';
import { armarGrafoConvoy, nombreEnganche } from '../rieles/convoy';
import { masaPiezaKg } from '../fisica/ruedas';
import type { ConfiguracionMotorCilindros } from '../contratos/catalogo';
import { esMotorCilindros, litrosIniciales, repartirCombustible } from '../energia/combustible';
import { cargasIniciales, repartirEnergia } from '../energia/red';
import { datosCohete } from '../fisica/cohete';
import { SimulacionVehiculo } from '../fisica/simulacion';
import { InterpreteLogica } from '../logica/interprete';
import { condicionesEn } from '../mundo/escenarios';
import type { Escena } from '../render/escena';
import type { BuscarDef } from '../vehiculo/geometria';
import { cifrasBancoHUD, cifrasEstimadasHUD, cifrasRelojHUD } from './cifras-hud';
import { cifrasCohete } from '../stats/cohete';
import { MandoActuadores } from './actuadores';
import { generarOrdenes } from './ordenes';
import { MandoBanco } from './banco-motor';
import { calcularMotorCilindros } from '../catalogo/motor';
import { configuracionDeMotor } from '../energia/combustible';

const cifraM = (x: number) => x.toFixed(2).replace('.', ',');

/**
 * F9 (BL-T9-VIA): los avisos de la vía (`AvisoVia`) como salen en la interfaz: qué pasó, qué lo provocó y qué hacer, en una o dos frases. Las cifras salen del contrato.
 * `enganche-suelto` es el de respaldo: con el convoy de la prueba sale `textoEngancheSuelto` (nombres y cifras) seguido de `QUE_HACER_ENGANCHE`.
 */
export const TEXTO_AVISO_VIA: Record<AvisoVia, string> = {
  'fin-de-via': 'Fin de la vía: el tren frenó solo antes del final. Acelera hacia el otro lado, o alarga o cierra la vía en el modo Vía.',
  'fuera-de-via': `El tren se salió de la vía: una rueda quedó a más de ${cifraM(TOLERANCIA_ANCHO_M)} m de su riel (curva tomada muy rápido, o ruedas fuera del ancho de ${cifraM(ANCHO_VIA_M)} m). Reinicia y toma las curvas más despacio.`,
  'enganche-suelto': 'Un enganche pasó lo que aguanta y se soltó: los vagones de atrás quedan sueltos y frenan. Arranca y frena más suave, o sube la fuerza del enganche.',
};

/** F9: qué hacer después de que un enganche se suelta (va detrás de `textoEngancheSuelto`, que dice cuál y con qué cifras). */
export const QUE_HACER_ENGANCHE = 'Arranca y frena más suave, o sube la fuerza del enganche.';

const TEXTO_AVISO: Record<AvisoFisica, string> = {
  'reaparicion-explosion': 'La simulación se disparó: el vehículo volvió al inicio.',
  'reaparicion-borde': 'Saliste del mapa: el vehículo volvió al inicio.',
  'paso-lento': '',
  // El límite del tren motriz sale por `telemetria.limites`; el panel lo muestra con su cifra (BL-T3-PANEL), aquí no hay aviso de texto.
  'motor-ahogado': '',
  'rueda-patina': '',
  // F4 (D-39): los avisos de los actuadores llevan el nombre de la pieza y sus cifras: salen de `textoAvisoActuador`, no de esta tabla.
  'actuador-sin-fuerza': '',
  'objetivo-recortado': '',
  'actuador-sin-energia': '',
  // F8 (BL-T8-VIA): la vía. F9 (BL-T9-VIA): cada aviso dice qué pasó, por qué y qué hacer (`TEXTO_AVISO_VIA`).
  ...TEXTO_AVISO_VIA,
  // F13 (BL-T13-CIERRE-A, A8 y A11 de BL-P11): de respaldo; con la cifra sale `textoSeHunde` (masa contra empuje).
  'se-hunde': 'Se hunde: pesa más de lo que el agua puede sostener. Quita peso o suma piezas huecas y livianas (madera, tanques vacíos).',
  'helice-fuera-del-agua': 'La hélice no está en el agua: gira pero no empuja. Bota el barco o baja la hélice bajo la línea del agua.',
};

/**
 * F13 (A8 de BL-P11, `Agua.md` W6): el aviso «Se hunde» con su cifra: cuántos kg le faltan de empuje (masa del vehículo − lo que el agua sostiene con todo sumergido).
 */
export function textoSeHunde(faltanKg: number | null): string {
  if (faltanKg === null || !Number.isFinite(faltanKg) || faltanKg <= 0) return TEXTO_AVISO['se-hunde'];
  return `Se hunde: le faltan ${Math.round(faltanKg).toLocaleString('es')} kg de empuje. Quita peso o suma piezas huecas y livianas (madera, tanques vacíos).`;
}

/** F8: el aviso cuando el tren se detiene antes de un tramo que no guía (por un fallo: no conecta, curva muy cerrada, pendiente excesiva). */
export const TEXTO_TRAMO_SIN_GUIA = 'El tramo siguiente no guía: el tren se detuvo antes. Toca el tramo marcado en el modo Vía para ver su motivo y arreglarlo.';

/** F8 (BL-T8-ENGANCHE): el aviso de un enganche que se soltó, con sus nombres y sus cifras (BL-P6 `TrenEnVia.md`: «El enganche Locomotora → Vagón se soltó: 5 400 de 5 000 N.»). */
export function textoEngancheSuelto(nombre: string, fuerzaN: number, fuerzaMaxN: number): string {
  const n = (x: number) => Math.round(Math.abs(x)).toLocaleString('es-ES', { useGrouping: true });
  const como = fuerzaN < 0 ? 'empujando' : 'tirando';
  return `El enganche ${nombre} se soltó ${como}: ${n(fuerzaN)} de ${n(fuerzaMaxN)} N. Los de atrás quedan sueltos; se vuelve a enganchar al tocarse.`;
}

/** F8: una creación del convoy de la prueba, para la pantalla (la placa del tren y el nombre de cada enganche). */
export interface CreacionConvoyPrueba {
  id: string;
  nombre: string;
  masaKg: number;
}

/** F8: el convoy de la prueba armado (PA-18): sus creaciones y sus enganches, con el nombre de cada uno («Locomotora → Vagón»). */
export interface ConvoyPrueba {
  creaciones: CreacionConvoyPrueba[];
  enganches: { id: string; nombre: string; fuerzaMaxN: number }[];
}

export class SesionPrueba {
  readonly sim: SimulacionVehiculo;
  private carga: Record<Uid, number>;
  private paso = 0;
  private acciones: AccionesEntrada | null = null;
  /** F7: estado físico, reparto y órdenes del último paso; null antes del primero. Las capas de análisis los leen. */
  estadoFisico: EstadoFisico | null = null;
  reparto: RepartoEnergia | null = null;
  ordenes: OrdenesPiezas | null = null;
  telemetria: Telemetria = { velocidadKmh: 0, altitudM: 0, aceleracionG: 0, inclinacionGrados: 0, tiempoPasoMs: 0 };
  balance: BalanceEnergia;
  /** Combustible de cada tanque (D-32), en L, y su balance: el panel y el HUD lo leen. */
  private litros: Record<Uid, number>;
  balanceCombustible: BalanceCombustible;
  /** true si el vehículo tiene un motor de cilindros: el HUD suma el combustible. */
  readonly conMotorCilindros: boolean;
  private primerCuadro = true;
  /** Los botones de grupo 1 a 9 y el estado de cada actuador (D-39): vive en la sesión, nunca en el grafo (D-11). */
  private readonly actuadores = new MandoActuadores();
  /**
   * La lógica del jugador corriendo (D-38), o null si el vehículo no tiene (o la tiene vacía). Vive en la sesión de prueba: el modo, las teclas alternadas y los temporizadores nunca
   * se escriben en el grafo (D-11).
   */
  readonly logica: InterpreteLogica | null;
  /** Distancia de frenado y radio de giro del grafo probado: no cambian mientras se maneja, se calculan una vez. */
  private readonly cifrasEstimadas: Cifra[];
  /** true si el vehículo tiene propulsor: el HUD muestra altitud y las cifras del cohete en vez de las del carro. */
  readonly esCohete: boolean;
  /**
   * F6 (BL-T6-BANCO): el mando del banco para el motor de cilindros anclado solo (vista por dentro, pausa, freno del dinamómetro). Null fuera del banco o sin ese motor.
   * Vive en la sesión: nada se escribe en el grafo (D-11).
   */
  readonly banco: MandoBanco | null = null;
  /** F6: los motores de cilindros del banco que se dibujan en corte, con su configuración. */
  private readonly cortes: { uid: Uid; config: ConfiguracionMotorCilindros; detonacion: 'ninguna' | 'leve' | 'fuerte' }[] = [];
  /** Punto más alto del centro de masa en esta prueba, en m (medido, no estimado). */
  altitudMaxM = 0;
  /** F8 (BL-T8-ENGANCHE): el convoy armado de esta prueba (null sin convoy o si tenía errores). */
  readonly convoy: ConvoyPrueba | null = null;
  /** F8: por qué no se armó el convoy del escenario (vacío si se armó o si no había): la prueba sigue con la creación sola. */
  readonly erroresConvoy: string[] = [];

  constructor(
    private readonly grafo: GrafoVehiculo,
    private readonly def: BuscarDef,
    private readonly escenario: EscenarioMundo,
    private readonly escena: Escena,
    private readonly avisar: (texto: string) => void,
    /**
     * BL-MEC: `mecanismosEnVivo` (ajuste de rendimiento) simula los mecanismos armados también fuera del banco.
     * F8 (BL-T8-VIA): `via`, la vía del jugador (la del almacén de vías, aparte de los planos): se copia a `EscenarioMundo.via` de esta prueba y el tren empieza sobre ella.
     */
    private readonly opciones: {
      mecanismosEnVivo?: boolean;
      via?: Via;
      planos?: (id: string) => GrafoVehiculo | null;
      /** F12 (D-108): contacto por material, cintas y objetos en la física. */
      f12?: boolean;
      /** F13 (BL-T13-CIERRE-A): agua, clima y hélice en la física, con el clima y el oleaje de la sesión (D-120). */
      f13?: boolean;
      clima?: SesionClima;
    } = {},
  ) {
    this.grafo = structuredClone(grafo);
    // La vía es una copia: probar no cambia la vía guardada, como no cambia el grafo (D-11).
    if (opciones.via) this.escenario = { ...escenario, via: structuredClone(opciones.via) };
    // F8 (BL-T8-ENGANCHE, PA-18): con un convoy, la prueba arma un solo grafo copia con todas sus creaciones (la del taller y las de sus planos, con el uid de cada
    // pieza con el prefijo de su creación) y la física engancha unas con otras. Ningún plano cambia (D-11). Si el convoy tiene errores, se prueba la creación sola.
    let creacionDe: ReadonlyMap<Uid, string> | undefined;
    const convoy = this.escenario.convoy;
    if (convoy && this.escenario.via) {
      const plano = opciones.planos ?? (() => null);
      const errores = erroresConvoy(prepararVia(this.escenario.via), convoy, (id) => plano(id) !== null);
      if (errores.length === 0) {
        const armado = armarGrafoConvoy(convoy, grafo, plano);
        this.grafo = armado.grafo;
        creacionDe = armado.creacionDe;
        this.convoy = this.infoConvoy(convoy, armado.piezasDe, grafo, plano);
      } else {
        this.erroresConvoy = errores;
        const { convoy: _sinConvoy, ...resto } = this.escenario;
        void _sinConvoy;
        this.escenario = resto;
      }
    }
    escenario = this.escenario;
    this.sim = new SimulacionVehiculo(this.grafo, def, escenario, { ...opciones, ...(creacionDe ? { creacionDe } : {}) });
    this.logica = this.grafo.logica && this.grafo.logica.bloques.length > 0 ? new InterpreteLogica(this.grafo.logica, this.grafo, def) : null;
    this.esCohete = datosCohete(this.grafo, def) !== null;
    this.cifrasEstimadas = this.esCohete ? this.cifrasDelCohete() : cifrasEstimadasHUD(this.grafo, def);
    this.carga = cargasIniciales(this.grafo, def);
    const total = Object.values(this.carga).reduce((s, x) => s + x, 0);
    this.balance = { produccionW: 0, consumoW: 0, faltanteW: 0, cargaWh: { ...this.carga }, cargaTotalWh: total, capacidadTotalWh: total };
    this.litros = litrosIniciales(this.grafo, def);
    const litrosTotal = Object.values(this.litros).reduce((s, x) => s + x, 0);
    this.balanceCombustible = { consumoLh: 0, faltanteLh: 0, litros: { ...this.litros }, litrosTotal, capacidadTotalL: litrosTotal, sinCombustible: [] };
    this.conMotorCilindros = this.grafo.piezas.some((p) => esMotorCilindros(p.tipo, def));
    if (escenario.banco) {
      for (const m of this.sim.motoresBanco()) {
        const p = this.grafo.piezas.find((x) => x.uid === m.uid);
        if (!p) continue;
        const config = configuracionDeMotor(p.tipo, def, undefined, p.uid, this.grafo);
        const r = calcularMotorCilindros(config);
        this.cortes.push({ uid: p.uid, config, detonacion: r.detonacion?.nivel ?? 'ninguna' });
        if (p.uid === this.sim.uidDinamometro) this.banco = new MandoBanco(p.uid, r);
      }
    }
    escena.entrarManejo(this.grafo, def, (uid) => this.sim.cuerpoDe(uid));
    this.armarCortes();
  }

  /** F6: el motor en corte de cada motor de cilindros del banco (se rearma al reaparecer, cuando la escena rehace las mallas). */
  private armarCortes(): void {
    // Sin motor en el banco no hay nada que dibujar (y una escena sin pantalla, la del servidor MCP, no tiene estos métodos).
    if (this.cortes.length === 0) return;
    for (const c of this.cortes) this.escena.mostrarMotorCorte?.(c.uid, c.config);
    this.escena.marcarDetonacion?.(new Map(this.cortes.filter((c) => c.detonacion !== 'ninguna').map((c) => [c.uid, c.detonacion as 'leve' | 'fuerte'])));
  }

  /** F6: empieza un barrido del dinamómetro desde cero (olvida la curva medida antes). */
  barrer(): void {
    if (!this.banco) return;
    this.sim.reiniciarDinamometro();
    this.banco.fijarFreno('barrido');
  }

  fijarAcciones(a: AccionesEntrada): void {
    this.acciones = a;
    this.actuadores.procesar(a, this.grafo, this.def);
    this.banco?.procesar(a);
    this.logica?.fijarAcciones(a);
    if (a.pulsados.reiniciar) {
      this.actuadores.reiniciar();
      this.logica?.reiniciar();
      this.estadoLogica = null;
      this.sim.reaparecer();
      // Un cohete vuelve con las baterías llenas: sin esto, tras un lanzamiento no habría con qué volver a intentarlo.
      if (this.esCohete) this.carga = cargasIniciales(this.grafo, this.def);
      // Un vehículo de combustible vuelve con los tanques llenos: sin esto, quedarse sin gasolina no tendría salida.
      this.litros = litrosIniciales(this.grafo, this.def);
      this.altitudMaxM = 0;
      this.pasosDesdeInicio = 0;
      this.escena.entrarManejo(this.grafo, this.def, (uid) => this.sim.cuerpoDe(uid));
      this.armarCortes();
      this.primerCuadro = true;
    }
  }

  avanzar(dt: number): void {
    if (!this.acciones) return;
    this.pasosDesdeInicio++;
    this.pasoS = dt;
    const directas = generarOrdenes(this.acciones, this.grafo, this.def, this.paso++, this.actuadores);
    // Las salidas activas de la lógica mandan sobre las acciones directas de la misma pieza (D-38); apagadas, la pieza vuelve a lo que haga el jugador.
    let ordenes = directas;
    if (this.logica) {
      const r = this.logica.avanzar(this.telemetria, directas.ordenes, dt);
      this.estadoLogica = r.estado;
      ordenes = { paso: directas.paso, ordenes: r.ordenes, demandaTotalW: r.ordenes.reduce((suma, o) => suma + o.demandaW, 0) };
    }
    // F6: el freno del dinamómetro (a mano o barrido) y, en el barrido, el acelerador a fondo del motor medido.
    if (this.banco) {
      const consumo = this.def(this.grafo.piezas.find((p) => p.uid === this.banco!.uid)?.tipo ?? '')?.energia.consumoW ?? 0;
      ordenes = this.banco.ordenes(ordenes, this.telemetria, dt, consumo);
    }
    const r = repartirEnergia(this.grafo, this.def, ordenes, this.carga, dt);
    this.carga = r.cargaWh;
    this.balance = r.balance;
    // Combustible (D-32): cada motor de cilindros pide según su acelerador; sin combustible recibe 0 y se detiene.
    const cargas: Record<Uid, number> = {};
    const configs: Record<Uid, ConfiguracionMotorCilindros> = {};
    for (const p of this.grafo.piezas) {
      if (!esMotorCilindros(p.tipo, this.def)) continue;
      cargas[p.uid] = Math.min(1, Math.abs(ordenes.ordenes.find((o) => o.pieza === p.uid && o.tipo === 'acelerar')?.intensidad ?? 0));
      if (p.motor) configs[p.uid] = p.motor;
    }
    const comb = this.conMotorCilindros ? repartirCombustible(this.grafo, this.def, this.litros, dt, { cargas, configs }) : null;
    if (comb) {
      this.litros = comb.litros;
      this.balanceCombustible = comb.balance;
    }
    const reparto = comb ? { ...r.reparto, fraccionesCombustible: comb.fracciones } : r.reparto;
    const res = this.sim.avanzar(ordenes, reparto);
    // F7 (capas de aire y flujo): el último paso, solo para leer (D-11).
    this.estadoFisico = res.estado;
    this.reparto = reparto;
    this.ordenes = ordenes;
    this.telemetria = res.telemetria;
    this.telemetria.energiaFraccion = this.energiaFraccion();
    this.actuadores.registrarEstado(res.telemetria.actuadores);
    // Los avisos de los actuadores ya no salen como aviso emergente (BL-T4-INTERFAZ): el HUD de mecanismos y la banda del diagnóstico los dicen, con su cifra, una sola vez.
    this.altitudMaxM = Math.max(this.altitudMaxM, res.telemetria.altitudM);
    for (const a of res.avisos) {
      // F8: si el tren paró antes de un tramo con fallo, el aviso lo dice (BL-P6 `TrenEnVia.md`).
      if (a === 'fin-de-via' && this.sim.motivoFin === 'tramo-sin-guia') this.avisar(TEXTO_TRAMO_SIN_GUIA);
      else if (a === 'enganche-suelto' && this.convoy && this.sim.enganchesSoltados.length > 0) {
        for (const g of this.sim.enganchesSoltados) this.avisar(`${textoEngancheSuelto(this.convoy.enganches.find((x) => x.id === g.id)?.nombre ?? g.id, g.fuerzaN, g.fuerzaMaxN)} ${QUE_HACER_ENGANCHE}`);
      } else if (a === 'se-hunde') this.avisar(textoSeHunde(this.sim.faltaEmpujeKg));
      else if (TEXTO_AVISO[a]) this.avisar(TEXTO_AVISO[a]);
      if (a === 'reaparicion-explosion' || a === 'reaparicion-borde') {
        this.escena.entrarManejo(this.grafo, this.def, (uid) => this.sim.cuerpoDe(uid));
        this.armarCortes();
        this.primerCuadro = true;
      }
    }
  }

  /** F13 (D-120): cambia el clima o el oleaje con la prueba en marcha (la física; la escena la pone `arranque/clima.ts`). No toca el grafo (D-11). */
  fijarClima(s: SesionClima): void {
    this.sim.fijarSesionClima(s);
  }

  dibujar(alfa: number, dt: number): void {
    // F13: el agua dibujada y la física con el mismo tiempo de la ola (`alturaOla`).
    this.escena.fijarTiempoPrueba?.(this.sim.tiempoS);
    const ids = new Set<number>();
    for (const p of this.grafo.piezas) {
      const id = this.sim.cuerpoDe(p.uid);
      if (id !== undefined) ids.add(id);
    }
    for (const id of ids) {
      const pose = this.sim.poseInterpolada(id, alfa);
      if (pose) this.escena.moverCuerpo(id, pose.posicion, pose.rotacion);
    }
    const chasis = this.sim.poseInterpolada(this.sim.idChasis, alfa);
    if (chasis) {
      this.escena.seguir(chasis.posicion, chasis.rotacion, dt, this.primerCuadro);
      this.primerCuadro = false;
    }
    this.escena.fijarCielo(condicionesEn(this.escenario, this.telemetria.altitudM).colorCielo);
    // F6: el motor por dentro, al ángulo de la física (o al de la vista lenta o la pausa en el motor medido).
    if (this.cortes.length > 0) {
      const motores = new Map(this.sim.motoresBanco().map((m) => [m.uid, m]));
      for (const c of this.cortes) {
        const m = motores.get(c.uid);
        if (!m) continue;
        const v = this.banco && this.banco.uid === c.uid ? this.banco.vista : null;
        const angulo = v ? this.banco!.dibujar(m.anguloGrados, m.rpm, dt) : m.anguloGrados;
        this.escena.moverMotorCorte?.(c.uid, { anguloGrados: angulo, seccion: v?.seccion ?? 'todo', cilindro: v?.cilindro ?? 0, detonacion: c.detonacion });
      }
    }
  }

  /**
   * F8 (D-78): true si algún mecanismo armado a mano quedó rígido en esta prueba por tener «Mecanismos en vivo» apagado (fuera del banco). La pantalla lo avisa;
   * las rótulas entre partes con ruedas propias (los vagones) se simulan siempre y no cuentan.
   */
  get mecanismosQuedanRigidos(): boolean {
    return this.sim.mecanismosQuedanRigidos;
  }

  /** F8: el convoy de la prueba con sus nombres (el de cada plano) y masas, en kg. */
  private infoConvoy(convoy: ConvoyEnVia, piezasDe: Map<string, Uid[]>, taller: GrafoVehiculo, plano: (id: string) => GrafoVehiculo | null): ConvoyPrueba {
    const porUid = new Map(this.grafo.piezas.map((p) => [p.uid, p]));
    const creaciones = convoy.creaciones.map((c) => {
      const masaKg = (piezasDe.get(c.id) ?? []).reduce((s, uid) => {
        const p = porUid.get(uid);
        const d = p && this.def(p.tipo);
        return s + (p && d ? masaPiezaKg(d, p) : 0);
      }, 0);
      return { id: c.id, nombre: (c.plano === null ? taller : plano(c.plano))?.nombre || c.id, masaKg };
    });
    const nombre = (id: string) => creaciones.find((c) => c.id === id)?.nombre ?? id;
    return { creaciones, enganches: convoy.enganches.map((g) => ({ id: g.id, nombre: nombreEnganche(g, nombre), fuerzaMaxN: g.fuerzaMaxN })) };
  }

  /** F8: true si el vehículo anda sobre una vía (tiene ruedas de tren y la prueba trae vía): el HUD muestra las cifras del tren. */
  get enVia(): boolean {
    return this.telemetria.tren !== undefined;
  }

  /** F6: segundos simulados desde que empezó la prueba (o desde el último reinicio). */
  get tiempoS(): number {
    return this.pasosDesdeInicio * this.pasoS;
  }
  private pasosDesdeInicio = 0;
  private pasoS = 1 / 60;

  /** F6: la configuración del motor medido del banco (para la línea de la pausa), o null. */
  get configMotorBanco(): ConfiguracionMotorCilindros | null {
    return this.cortes.find((c) => c.uid === this.banco?.uid)?.config ?? null;
  }

  /** F6: giro (rpm) y ángulo del cigüeñal del motor medido del banco, o null. */
  get motorBanco(): { uid: Uid; rpm: number; anguloGrados: number } | null {
    if (!this.banco) return null;
    return this.sim.motoresBanco().find((m) => m.uid === this.banco!.uid) ?? null;
  }

  /** Lo último que publicó la lógica (sensores leídos, salidas activas, quién ganó a quién): el monitor y el HUD lo leen. null si el vehículo no tiene lógica o aún no corrió ningún paso. */
  estadoLogica: EstadoLogica | null = null;

  /**
   * Lo que queda de la energía del vehículo, de 0 a 1 (sensor `energia` de la lógica): la carga de las baterías sobre su capacidad y, en un motor de cilindros, los litros sobre la capacidad de los tanques.
   * Con las dos, la que está más baja (lo primero que se acaba). undefined sin batería ni tanque.
   */
  private energiaFraccion(): number | undefined {
    const fracciones: number[] = [];
    if (this.balance.capacidadTotalWh > 0) fracciones.push(this.balance.cargaTotalWh / this.balance.capacidadTotalWh);
    if (this.balanceCombustible.capacidadTotalL > 0) fracciones.push(this.balanceCombustible.litrosTotal / this.balanceCombustible.capacidadTotalL);
    return fracciones.length > 0 ? Math.max(0, Math.min(1, Math.min(...fracciones))) : undefined;
  }

  /** Tiempo de empuje y altitud máxima del cohete, estimados sobre el grafo de la prueba (no cambian mientras se vuela). */
  private cifrasDelCohete(): Cifra[] {
    const c = cifrasCohete(this.grafo, this.def, this.escenario.franjasAltitud);
    return [c.tiempoEmpuje, c.altitudMax];
  }

  /**
   * Cifras del HUD, cada una con unidad y qué la mueve: velocidad, energía y fluidez se miden; frenado y giro son estimadas (≈).
   * Un cohete cambia las dos estimadas por su altitud medida, el tiempo de empuje y la altitud máxima estimada.
   */
  cifrasHUD(fps: number): Cifra[] {
    // En el banco (D-44) el vehículo está anclado: la velocidad es 0 y frenado y giro de carro no dicen nada; se muestra lo que mide la mesa.
    if (this.escenario.banco) {
      return [
        { nombre: 'Energía', valor: this.balance.cargaTotalWh, unidad: 'Wh', estimada: false, decimales: 1, queLaMueve: 'Baja mientras los motores y actuadores trabajan; sube con más capacidad de batería.' },
        ...this.cifrasCombustible(),
        // F6: con un escape y sin motor de cilindros, el HUD dice el reloj (Período · Avanzó · Marca); con motor, el período va al lado de lo que mide la mesa.
        ...(this.telemetria.escapesBanco?.length && !this.conMotorCilindros ? [] : cifrasBancoHUD(this.telemetria.ejesBanco)),
        ...(this.conMotorCilindros ? cifrasRelojHUD(this.telemetria.escapesBanco).slice(0, 1) : cifrasRelojHUD(this.telemetria.escapesBanco)),
        { nombre: 'Fluidez', valor: fps, unidad: 'FPS', estimada: false, decimales: 0, queLaMueve: 'Baja con más piezas y efectos; sube en un equipo más rápido.' },
      ];
    }
    // F8 (BL-P6 `TrenEnVia.md`): en la vía, Altitud pasa a Pendiente y se suma Tracción. Frenado y giro estimados no dicen nada de un tren (la curva la da la vía).
    const tren = this.telemetria.tren;
    if (tren && !this.esCohete) {
      return [
        { nombre: 'Velocidad', valor: this.telemetria.velocidadKmh, unidad: 'km/h', estimada: false, decimales: 0, queLaMueve: 'Sube al acelerar y con más potencia; baja con la masa de todo el tren, la cuesta y el freno.' },
        {
          nombre: 'Tracción',
          valor: tren.traccionN,
          unidad: 'N',
          estimada: false,
          decimales: 0,
          queLaMueve: 'La fuerza que empujan ahora las ruedas motrices sobre el riel: sube con más par y más ruedas motrices; el agarre del acero la limita (negativa: frena).',
        },
        { nombre: 'Pendiente', valor: tren.pendientePct, unidad: '%', estimada: false, decimales: 1, queLaMueve: 'La del tramo bajo el centro del tren (la misma del chip del tramo en el modo Vía), en su marcha: positiva sube y pide más tracción; negativa baja.' },
        { nombre: 'Energía', valor: this.balance.cargaTotalWh, unidad: 'Wh', estimada: false, decimales: 1, queLaMueve: 'Baja al acelerar (el motor consume); sube con más capacidad de batería.' },
        ...this.cifrasCombustible(),
        { nombre: 'Fluidez', valor: fps, unidad: 'FPS', estimada: false, decimales: 0, queLaMueve: 'Baja con más piezas y efectos; sube en un equipo más rápido.' },
      ];
    }
    if (this.esCohete) {
      return [
        { nombre: 'Altitud', valor: this.telemetria.altitudM, unidad: 'm', estimada: false, decimales: 0, queLaMueve: 'Sube mientras el empuje venza al peso; baja al quedarse sin energía.' },
        { nombre: 'Velocidad', valor: this.telemetria.velocidadKmh, unidad: 'km/h', estimada: false, decimales: 0, queLaMueve: 'Sube con el empuje; baja con la masa, el arrastre del aire y la gravedad.' },
        { nombre: 'Energía', valor: this.balance.cargaTotalWh, unidad: 'Wh', estimada: false, decimales: 1, queLaMueve: 'Baja mientras el propulsor empuja; sube con más capacidad de batería.' },
        ...this.cifrasEstimadas,
        { nombre: 'Fluidez', valor: fps, unidad: 'FPS', estimada: false, decimales: 0, queLaMueve: 'Baja con más piezas y efectos; sube en un equipo más rápido.' },
      ];
    }
    return [
      { nombre: 'Velocidad', valor: this.telemetria.velocidadKmh, unidad: 'km/h', estimada: false, decimales: 0, queLaMueve: 'Sube al acelerar y con más potencia; baja con masa, arrastre, cuesta y freno.' },
      { nombre: 'Energía', valor: this.balance.cargaTotalWh, unidad: 'Wh', estimada: false, decimales: 1, queLaMueve: 'Baja al acelerar (el motor consume); sube con más capacidad de batería.' },
      ...this.cifrasCombustible(),
      { nombre: 'Fluidez', valor: fps, unidad: 'FPS', estimada: false, decimales: 0, queLaMueve: 'Baja con más piezas y efectos; sube en un equipo más rápido.' },
      ...this.cifrasEstimadas,
    ];
  }

  /** El combustible que queda, medido (L), si el vehículo tiene un motor de cilindros; sin tanque cableado el motor da 0 y sale «—» con su motivo. */
  private cifrasCombustible(): Cifra[] {
    if (!this.conMotorCilindros) return [];
    const sinTanque = this.balanceCombustible.capacidadTotalL <= 0;
    const c: Cifra = {
      nombre: 'Combustible',
      valor: sinTanque ? null : this.balanceCombustible.litrosTotal,
      unidad: 'L',
      estimada: false,
      decimales: 1,
      queLaMueve: 'Baja mientras el motor de cilindros gira (más cuanto más aceleras); sube con tanques más grandes. Con 0 L el motor se detiene.',
    };
    if (sinTanque) c.motivo = 'el vehículo no tiene tanque de combustible';
    return [c];
  }

  salir(): void {
    this.sim.liberar();
    this.escena.salirManejo();
  }
}
