// Nodo `transmision-armada` (F19, D-172, D-111, D-180): todas las transmisiones de un vehículo durante una prueba. La física le dice qué se pide y qué ve cada rueda; de aquí salen el par
// de cada rueda motriz, lo que se rompe y lo que se ve. Guarda también los motores cuyo camino no llega a las ruedas: giran solos. Puro.
import type { Uid } from '../contratos/comunes';
import type { ArbolGiro, MarchaPedida, PedidoMarcha, SalidaRueda, TelemetriaTransmision } from '../contratos/transmision';
import { MODO_MARCHA_INICIAL, NEUTRO, nodosDeGiro, PASOS_TRANSMISION, REVERSA } from '../contratos/transmision';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import type { LecturaDeTransmision, MotorVivoPropio } from '../motor-propio/puerto';
import type { BuscarDef } from '../vehiculo/geometria';
import { cajaDePieza, cajasArmadas, conCajasArmadas } from './caja-armada';
import { crearConductor, type ConductorDeMarchas, type MandoDeTransmision } from './automatico';
import { motorDeTransmision } from './motores';
import { GiroMotor, telemetriaSinCamino, TransmisionArmada } from './paso';

/** Una rueda del vehículo en este paso. `frenoNm` es el de su pedal. */
export interface RuedaEnPrueba {
  sueloMs: number;
  radioM: number;
  inerciaKgM2: number;
  cargaN: number;
  agarreMu: number;
  frenoNm: number;
}

/** Una rueda que se soltó, o que no está: su semieje gira sin nada que agarre. */
const SIN_RUEDA: RuedaEnPrueba = { sueloMs: 0, radioM: 0.3, inerciaKgM2: 0.5, cargaN: 0, agarreMu: 0, frenoNm: 0 };
const A_RPM = 30 / Math.PI;

interface UnaTransmision {
  arbol: ArbolGiro;
  piezas: ReadonlySet<Uid>;
  /** null si el camino no llega a las ruedas: entonces solo gira el motor. */
  t: TransmisionArmada | null;
  giro: GiroMotor;
  conductor: ConductorDeMarchas;
  energia: number;
  avanceMs: number;
  manda: MandoDeTransmision;
  parMotorNm: number;
  salida: ReadonlyMap<Uid, SalidaRueda>;
  telemetria: TelemetriaTransmision;
}

export class TransmisionesDePrueba {
  /** Los motores que van por aquí, y no por el tren motriz de siempre. */
  readonly motores: ReadonlySet<Uid>;
  /** Las ruedas motrices de todas. */
  readonly ruedas: ReadonlySet<Uid>;
  private todas: UnaTransmision[] = [];
  /** Las piezas de las cajas armadas engranaje por engranaje. */
  private readonly deArmada: ReadonlySet<Uid>;

  /** `propio` (F24): el motor vivo de una pieza, si lleva uno del taller de motores. Es el mismo toda la prueba: aquí no se reinicia. */
  constructor(private readonly arboles: readonly ArbolGiro[], private readonly grafo: GrafoVehiculo, private readonly def: BuscarDef, private readonly propio: (uid: Uid) => MotorVivoPropio | undefined = () => undefined) {
    this.motores = new Set(arboles.map((a) => a.motor));
    this.ruedas = new Set(arboles.flatMap((a) => a.ruedas));
    this.deArmada = new Set(cajasArmadas(grafo, def).flatMap((c) => c.piezas));
    this.reiniciar();
  }

  /** Todo entero, parado y en neutro, como al empezar. */
  reiniciar(): void {
    this.todas = this.arboles.map((arbol) => {
      const motor = this.propio(arbol.motor) ?? motorDeTransmision(this.grafo, this.def, arbol.motor, () => una.energia);
      const t = arbol.falta ? null : new TransmisionArmada(arbol, this.grafo, this.def, motor);
      const giro = t?.giro ?? new GiroMotor(motor);
      const nodos = nodosDeGiro(arbol.raiz);
      const cuentas = conCajasArmadas(this.grafo, this.def);
      const caja = cuentas.grafo.piezas.find((p) => p.uid === nodos.find((n) => n.papel === 'caja')?.pieza);
      const fabrica = cuentas.def(caja?.tipo ?? '')?.piezaTransmision;
      const marchas = t?.marchas.length ?? (caja?.transmision?.marchas ?? (fabrica?.papel === 'caja' ? fabrica.fabrica.marchas : [])).length;
      const una: UnaTransmision = {
        arbol, t, giro, energia: 1, avanceMs: 0, parMotorNm: 0, manda: { gas: 0, freno: 0, marcha: { modo: MODO_MARCHA_INICIAL, pedida: NEUTRO } },
        // De una caja armada, todas las suyas: si se va una, no pasa fuerza, y se le puede pedir la marcha a cualquiera.
        piezas: new Set(nodos.flatMap((n) => [n.pieza, ...(n.papel === 'caja' ? (cajaDePieza(this.grafo, this.def, n.pieza)?.piezas ?? []) : [])])),
        conductor: crearConductor(),
        salida: new Map(),
        telemetria: telemetriaSinCamino(arbol, giro.rpm, marchas),
      };
      return una;
    });
  }

  /** Una orden `marcha` a una pieza de la transmisión, o a su motor: pasa a Manual. */
  pedirMarcha(pieza: Uid, pedido: PedidoMarcha): void {
    for (const x of this.todas) if (x.t && x.piezas.has(pieza)) x.conductor.pedir(pedido, x.t.marchas.length);
  }
  /** El modo y la marcha de una, o de todas. */
  fijarMarcha(m: MarchaPedida, motor?: Uid): void {
    for (const x of this.todas) if (motor === undefined || x.arbol.motor === motor) x.conductor.fijar(m);
  }

  /**
   * Lo que se soltó del vehículo: `queda` dice si una pieza sigue en él. Una rueda suelta deja su semieje sin agarre (D-111); si es otra pieza la que se fue, o si se cortó una unión por la
   * que pasa el giro, ya no pasa fuerza.
   */
  revisarCortes(queda: (pieza: Uid) => boolean, cortadas: ReadonlySet<Uid>): void {
    for (const { t, arbol, piezas } of this.todas) {
      if (!t?.entera) continue;
      const conMotor = queda(arbol.motor);
      const cortado = nodosDeGiro(arbol.raiz).find((n) => n.papel !== 'rueda' && (queda(n.pieza) !== conMotor || (n.papel === 'caja' && [...piezas].some((p) => this.deArmada.has(p) && queda(p) !== conMotor)) || (n.llega !== null && cortadas.has(n.llega.uid))));
      if (cortado) t.cortar(cortado.pieza);
    }
  }

  /**
   * Lo que decide el conductor de cada una con lo que pide su motor (de −1 a 1) y la energía que le llega. Va antes de `paso`. Devuelve el freno que pide la marcha, de 0 a 1: pedir atrás
   * en una hacia adelante frena.
   */
  decidir(dtS: number, pide: (motor: Uid) => { mando: number; energia: number }, rueda: (uid: Uid) => RuedaEnPrueba | undefined): number {
    let freno = 0;
    for (const x of this.todas) {
      const { mando, energia } = pide(x.arbol.motor);
      x.energia = energia;
      const { t } = x;
      if (!t) {
        x.manda = { gas: Math.min(1, Math.abs(mando)), freno: 0, marcha: { modo: x.telemetria.modo, pedida: 0 } };
        continue;
      }
      const enSuelo = x.arbol.ruedas.flatMap((u) => rueda(u) ?? []).filter((r) => r.cargaN > 0);
      // En el aire no se sabe a cuánto va: vale lo último.
      if (enSuelo.length) x.avanceMs = enSuelo.reduce((s, r) => s + r.sueloMs, 0) / enSuelo.length;
      const { rpmCorte, ralentiRpm } = t.giro.motor;
      x.manda = x.conductor.decidir({ dtS, mando, avanceMs: x.avanceMs, puesta: t.marchaPuesta, cambiando: t.cambiando, marchas: t.marchas.length, rpmCorte, ralentiRpm, rpmEn: (m) => t.rpmRodando(m) });
      // Sin reversa armada no hay con qué ir hacia atrás: pedirlo frena, y la caja queda en neutro.
      if (!t.relacionReversa && x.manda.marcha.pedida === REVERSA) x.manda = { gas: 0, freno: Math.max(x.manda.gas, x.manda.freno), marcha: { ...x.manda.marcha, pedida: NEUTRO } };
      freno = Math.max(freno, x.manda.freno);
    }
    return freno;
  }

  /** Un paso de la física. `rueda` da lo que ve cada rueda; undefined si ya no está en el vehículo. */
  paso(dtS: number, rueda: (uid: Uid) => RuedaEnPrueba | undefined): void {
    for (const x of this.todas) {
      const { gas, marcha } = x.manda;
      if (!x.t) {
        const dt = dtS / PASOS_TRANSMISION;
        x.parMotorNm = 0;
        for (let i = 0; i < PASOS_TRANSMISION; i++) x.parMotorNm += x.giro.suelto(dt, gas) / PASOS_TRANSMISION;
        x.telemetria = { ...x.telemetria, rpmMotor: x.giro.rpm };
        continue;
      }
      const r = x.t.paso({ dtS, gas, marcha, ruedas: x.arbol.ruedas.map((pieza) => ({ pieza, ...(rueda(pieza) ?? SIN_RUEDA) })) });
      x.parMotorNm = x.t.parMotorNm;
      x.salida = new Map(r.ruedas.map((s) => [s.pieza, s]));
      x.telemetria = r.telemetria;
    }
  }

  /** El par con que esa rueda empuja el suelo, el que le pide el motor, y su giro, en rad/s; null si no es motriz. */
  salidaDe(rueda: Uid): { parNm: number; giro: number; patina: boolean; pideNm: number } | null {
    for (const { t, arbol, salida } of this.todas) {
      const s = salida.get(rueda);
      if (s && t) return { parNm: s.parNm, giro: s.rpm / A_RPM, patina: t.patinaRueda(arbol.ruedas.indexOf(rueda)), pideNm: t.pideEnRuedaNm(arbol.ruedas.indexOf(rueda)) };
    }
    return null;
  }

  get telemetria(): TelemetriaTransmision[] {
    return this.todas.map((x) => x.telemetria);
  }
  /** Las vueltas de un motor, o null si no va por aquí. */
  rpmDe(motor: Uid): number | null {
    return this.todas.find((x) => x.arbol.motor === motor)?.giro.rpm ?? null;
  }
  /** F24: lo que el motor propio cuenta de su transmisión; null si no llega a las ruedas o si no va por aquí. */
  lecturaDe(motor: Uid): LecturaDeTransmision | null {
    return this.todas.find((x) => x.arbol.motor === motor)?.t?.lectura ?? null;
  }
  /** Lo que dan todos los motores, en W. */
  get potenciaW(): number {
    return this.todas.reduce((s, x) => s + Math.max(0, x.parMotorNm * x.giro.w), 0);
  }
  /** Los uids de las uniones y los giros que se cortaron por romperse una pieza: entran al taller como daño. */
  get tramosRotos(): Uid[] {
    return this.todas.flatMap((x) => x.telemetria.rotas.map((r) => r.tramo.uid));
  }
}
