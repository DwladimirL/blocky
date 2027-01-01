// Audio · los motores propios de la prueba (F24, D-206): el de más potencia que esté encendido suena completo, como en el taller de motores, y los demás con la voz simple de siempre. Todo sale
// por el contexto, el silencio y el volumen del juego. El sintetizador baja aparte (D-210, `src/perezoso/sonido-motor.ts`); mientras tanto, o si este navegador no puede, suena la voz simple.
import type { Uid } from '../contratos/comunes';
import type { EstadoMotorPropio } from '../contratos/motor-propio';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { crearTrozoAPedido, type Trozo } from '../perezoso/cargador';
import type { BuscarDef } from '../vehiculo/geometria';
import type { SalidaSonido } from './sonido';
import { MotorSonoro } from './voces';

type Taller = typeof import('../perezoso/sonido-motor');
const sonidoDelTaller = crearTrozoAPedido('el sonido de tu motor', () => import('../perezoso/sonido-motor'));

/** Lo que tarda en entrar o salir un sonido, en s (constante de tiempo), y lo que se espera a que salga del todo. */
const FUNDE_S = 0.05;
export const SALE_S = 0.25;
/** Lo que se deja oír tras romperse o apagarse: el golpe y las últimas vueltas. Después calla, aunque el carro lo siga arrastrando. */
export const COLA_S = 1.6;
/** Lo más que dura un cuadro para el sonido, como en el taller de motores. */
const CUADRO_MAX_S = 0.1;
/** Cilindros de la voz simple de un motor del que no se sabe nada. */
const CILINDROS = 4;

/** Lo que hace falta de un vehículo para que suenen sus motores. */
export interface VehiculoQueSuena {
  grafo: GrafoVehiculo;
  def: BuscarDef;
}

interface Uno {
  /** Sus piezas ya calculadas; null mientras baja el sintetizador o si su copia no está. */
  datos: InstanceType<Taller['MotorQueSuena']> | null;
  cilindros: number;
  simple: MotorSonoro | null;
  /** Desde que dejó de andar, en s. Infinito si nunca anduvo. */
  paradoS: number;
}

interface Completo {
  sonido: ReturnType<Taller['crearSintetizador']>;
  salida: GainNode;
  listo: boolean;
  /** Para quién está puesto, y cuánto lleva saliendo para dejarle el lugar a otro. */
  uid: Uid | null;
  saleS: number;
}

const anda = (e: EstadoMotorPropio): boolean => e.estado === 'encendido' || e.estado === 'arrancando';

export class SonidoDeMotores {
  private motores = new Map<Uid, Uno>();
  private ac: BaseAudioContext | null = null;
  private simples: GainNode | null = null;
  private completo: Completo | null = null;
  private taller: Taller | null = null;
  private pedido = false;
  private vehiculo: VehiculoQueSuena | null = null;
  private callado = true;

  constructor(private readonly trozo: Pick<Trozo<Taller>, 'cargar' | 'siEsta'> = sonidoDelTaller) {}

  /** Empieza una prueba: lo de la anterior se suelta. */
  empezar(v: VehiculoQueSuena): void {
    this.salir();
    this.vehiculo = v;
  }

  /**
   * Un cuadro de la prueba. `salida` es null en silencio o antes del primer toque: los motores siguen su cuenta y no suena nada, tampoco después. `sueltas`, las piezas que ya no van en el
   * vehículo.
   */
  cuadro(dtS: number, estados: readonly EstadoMotorPropio[], salida: SalidaSonido | null, sueltas: ReadonlySet<Uid> = NINGUNA): void {
    const dt = Math.min(CUADRO_MAX_S, dtS);
    if (salida) this.preparar(salida);
    for (const e of estados) this.seguir(e, dt);
    // Uno que ya no está en la prueba no tiene quién lo calle.
    for (const [uid, m] of this.motores) if (!estados.some((e) => e.pieza === uid)) m.simple?.callar();
    const suenan = estados.filter((e) => !sueltas.has(e.pieza) && this.motores.get(e.pieza)!.paradoS < COLA_S);
    const entero = this.turnar(dt, suenan);
    for (const e of estados) {
      // El motor avanza siempre: si solo se contara al sonar, sus sucesos viejos saldrían juntos al volver el sonido.
      const golpes = this.motores.get(e.pieza)!.datos?.avanzar(dt, e);
      if (salida && golpes && e === entero) {
        for (const g of golpes) this.completo!.sonido.golpe(g);
        this.completo!.sonido.fijar(this.motores.get(e.pieza)!.datos!.estado);
      }
    }
    if (!salida) return;
    this.callado = false;
    // El que se está yendo también mueve el sintetizador hasta que sale del todo.
    this.subir(this.completo?.salida, entero && this.completo!.saleS === 0 ? 1 : 0);
    const enSimple = suenan.filter((e) => anda(e) && !(e === entero && this.completo!.saleS === 0));
    // Varios juntos no suman más volumen que uno y pico.
    this.subir(this.simples, 1 / Math.sqrt(Math.max(1, enSimple.length)));
    for (const e of estados) {
      const m = this.motores.get(e.pieza)!;
      if (enSimple.includes(e)) (m.simple ??= new MotorSonoro(this.ac!, this.simples!)).fijar(e.rpm, e.gas, m.cilindros);
      else m.simple?.callar();
    }
  }

  /** Pausa, repetición o pestaña oculta: calla y queda listo para seguir donde iba. */
  callar(): void {
    if (this.callado) return;
    this.callado = true;
    this.subir(this.completo?.salida, 0);
    for (const m of this.motores.values()) m.simple?.callar();
  }

  /** Sale de la prueba: calla y suelta todo lo que armó. */
  salir(): void {
    this.callar();
    const { completo, simples } = this;
    const voces = [...this.motores.values()].flatMap((m) => m.simple ?? []);
    const soltar = () => {
      for (const v of voces) v.parar();
      simples?.disconnect();
      completo?.sonido.desmontar();
      completo?.salida.disconnect();
    };
    // Primero se apaga, para que no truene. Lo suelto ya no es de esta prueba.
    if (completo || simples) setTimeout(soltar, SALE_S * 1000);
    this.motores = new Map();
    this.vehiculo = this.ac = this.simples = this.completo = null;
    this.pedido = false;
  }

  /** La primera vez que hay salida: la voz simple ya puede sonar, y se pide el sintetizador. */
  private preparar(s: SalidaSonido): void {
    if (!this.ac) {
      this.ac = s.ac;
      this.simples = s.ac.createGain();
      this.simples.connect(s.destino);
    }
    this.taller ??= this.trozo.siEsta();
    if (!this.taller) {
      // Una sola vez por prueba: sin red, no se insiste en cada cuadro.
      if (!this.pedido) this.trozo.cargar().catch(() => undefined);
      this.pedido = true;
      return;
    }
    if (this.completo) return;
    const salida = s.ac.createGain();
    salida.gain.value = 0;
    salida.connect(s.destino);
    const c: Completo = (this.completo = { sonido: this.taller.crearSintetizador(), salida, listo: false, uid: null, saleS: 0 });
    c.sonido.montar(s.ac, salida).then(
      () => (c.listo = true),
      // Sin sintetizador queda la voz simple.
      () => undefined,
    );
  }

  /** Pone al día lo que se sabe de un motor. */
  private seguir(e: EstadoMotorPropio, dt: number): void {
    const copia = () => this.vehiculo?.grafo.piezas.find((p) => p.uid === e.pieza)?.motorPropio;
    let m = this.motores.get(e.pieza);
    if (!m) this.motores.set(e.pieza, (m = { datos: null, cilindros: copia()?.config.cilindros ?? CILINDROS, simple: null, paradoS: Infinity }));
    m.paradoS = anda(e) ? 0 : m.paradoS + dt;
    if (m.datos || !this.taller) return;
    const motor = copia();
    if (motor) m.datos = new this.taller.MotorQueSuena(motor, this.taller.transmisionQueSuena(this.vehiculo!.grafo, this.vehiculo!.def, e.pieza));
  }

  /** Cuál suena completo en este cuadro; null si ninguno o si el sintetizador no está listo. Para cambiar de motor, primero sale el de antes. */
  private turnar(dt: number, suenan: readonly EstadoMotorPropio[]): EstadoMotorPropio | null {
    const c = this.completo;
    if (!c?.listo) return null;
    const puesto = suenan.find((e) => e.pieza === c.uid) ?? null;
    const debe = this.elegir(suenan, puesto);
    // Sin otro que poner, el que ya calló se queda puesto: si vuelve a andar, sigue él.
    if (!debe) return null;
    if (c.uid !== null && debe.pieza !== c.uid && c.saleS < SALE_S) {
      c.saleS += dt;
      return puesto;
    }
    c.saleS = 0;
    if (debe.pieza !== c.uid) {
      c.uid = debe.pieza;
      c.sonido.configurar(this.motores.get(debe.pieza)!.datos!.config);
    }
    return debe;
  }

  private elegir(suenan: readonly EstadoMotorPropio[], puesto: EstadoMotorPropio | null): EstadoMotorPropio | null {
    // El que se acaba de romper o apagar termina de sonar antes de dejar su lugar.
    if (puesto && !anda(puesto)) return puesto;
    const kW = (e: EstadoMotorPropio) => this.motores.get(e.pieza)!.datos?.potenciaKW ?? -1;
    const mejor = (l: readonly EstadoMotorPropio[]) => l.reduce<EstadoMotorPropio | null>((a, b) => (kW(b) < 0 ? a : !a || kW(b) > kW(a) || (kW(b) === kW(a) && b === puesto) ? b : a), null);
    return mejor(suenan.filter((e) => e.estado === 'encendido')) ?? mejor(suenan.filter((e) => e.estado === 'arrancando'));
  }

  private subir(g: GainNode | null | undefined, v: number): void {
    if (g && this.ac) g.gain.setTargetAtTime(v, this.ac.currentTime, FUNDE_S);
  }
}

const NINGUNA: ReadonlySet<Uid> = new Set();
