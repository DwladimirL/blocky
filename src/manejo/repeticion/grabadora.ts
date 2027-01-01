// Nodo `repeticion-prueba` (F15, D-129, D-130): la grabadora. Un anillo (ring buffer) con las poses de los últimos 10 s, una muestra por paso de física, en
// arreglos tipados que se reservan una vez: grabar no crea objetos (la física escribe en ellos con `escribirPoses`). Lo que no es una pose va aparte (D-131):
// los canales, en cada muestra; los sucesos, en `eventos.ts`. Sin importar la física (D-124): `FuenteFisica` es lo que se le pide.
import { sentidoDeHelice, signoGiroHelice } from '../../catalogo/helice';
import type { ConfiguracionMotorCilindros } from '../../contratos/catalogo';
import type { SesionClima } from '../../contratos/clima';
import type { Uid, Vec3 } from '../../contratos/comunes';
import type { EscenarioMundo } from '../../contratos/mundo';
import { DURACION_REPETICION_S, MINIMO_REPETICION_S, TOPE_REPETICION_BYTES, type DisponibilidadRepeticion } from '../../contratos/repeticion';
import { NEUTRO, type TelemetriaTransmision } from '../../contratos/transmision';
import type { GrafoVehiculo } from '../../contratos/vehiculo';
import type { SeccionCorte } from '../../render/motor-corte';
import { llevaCaja } from '../../transmision';
import type { BuscarDef } from '../../vehiculo/geometria';
import { Sucesos } from './eventos';

/** El paso de la física, en s (`PASO_FISICA_S` de `src/fisica/constantes.ts`). */
const PASO_S = 1 / 60;
/** Muestras que guarda el anillo a 60 por segundo: 10 s y un poco más. Par, porque a 30 por segundo se queda con una de cada dos. */
export const MUESTRAS_A_60 = DURACION_REPETICION_S * 60 + 4;
/** Lo que ocupa la pose de un cuerpo: posición en 3 `Float64` (un cohete lejos del origen no pierde precisión) y giro en 4 `Float32`. */
export const BYTES_POR_POSE = 3 * 8 + 4 * 4;
/** Tiempo (8), cuántos cuerpos hay (2) y si es un corte (1). */
const BYTES_FIJOS = 11;

/** Dos instantes a menos de esto son el mismo: sumar y restar el principio de la grabación no da el número exacto. */
const HOLGURA_TIEMPO_S = 1e-7;

export interface MedidasAnillo {
  /** Objetos del escenario (sueltos y empujadores): no cambia en la prueba. */
  objetos: number;
  /** Cuerpos del vehículo al empezar. */
  cuerpos: number;
  /** Los que puede llegar a tener si se suelta todo. */
  cuerposMax: number;
  canales: number;
  topeBytes?: number;
}

/** Cuántas poses por muestra caben en `topeBytes` con ese número de muestras y canales. Pura. */
export function ranurasQueCaben(muestras: number, canales: number, topeBytes: number = TOPE_REPETICION_BYTES): number {
  return Math.max(0, Math.floor((topeBytes / muestras - BYTES_FIJOS - canales * 8) / BYTES_POR_POSE));
}

/**
 * El anillo. Cada muestra tiene `ranuras` poses (primero los objetos, después los cuerpos del vehículo, que pueden ir a más si algo se suelta) y `canales`
 * números. Si a 60 muestras por segundo no caben en el tope baja a 30, sin reservar más; si tampoco caben, `cabe` queda en false.
 */
export class Anillo {
  readonly posiciones: Float64Array;
  readonly rotaciones: Float32Array;
  readonly canales: Float64Array;
  private readonly tiempos: Float64Array;
  private readonly cuerpos: Uint16Array;
  private readonly cortes: Uint8Array;
  readonly nObjetos: number;
  readonly nCanales: number;
  /** Muestras que caben ahora y poses por muestra. */
  private capacidad: number;
  ranuras: number;
  /** Cada cuántos pasos queda una muestra: 1 (60 por segundo) o 2 (30). */
  cadaPasos: 1 | 2;
  /** false si no cabe en el tope: no se graba. */
  cabe = true;
  /** Dónde está la última muestra. */
  private cabeza = -1;
  cuantas = 0;
  private pasos = -1;
  /** A 30 por segundo, la última muestra se reescribe una vez: así siempre es el último paso. */
  private provisional = false;
  private cortePendiente = false;

  constructor(m: MedidasAnillo) {
    const tope = m.topeBytes ?? TOPE_REPETICION_BYTES;
    this.nObjetos = m.objetos;
    this.nCanales = m.canales;
    const pide = m.objetos + m.cuerpos;
    const quiere = m.objetos + Math.max(m.cuerpos, m.cuerposMax);
    const a60 = ranurasQueCaben(MUESTRAS_A_60, m.canales, tope);
    const a30 = ranurasQueCaben(MUESTRAS_A_60 / 2, m.canales, tope);
    this.cadaPasos = pide <= a60 ? 1 : 2;
    this.capacidad = MUESTRAS_A_60 / this.cadaPasos;
    this.ranuras = Math.min(quiere, this.cadaPasos === 1 ? a60 : a30);
    if (pide > a30 || this.ranuras === 0) {
      this.cabe = false;
      this.ranuras = 0;
      this.capacidad = 0;
    }
    const n = this.capacidad;
    this.posiciones = new Float64Array(n * this.ranuras * 3);
    this.rotaciones = new Float32Array(n * this.ranuras * 4);
    this.canales = new Float64Array(n * m.canales);
    this.tiempos = new Float64Array(n);
    this.cuerpos = new Uint16Array(n);
    this.cortes = new Uint8Array(n);
  }

  /** Lo que tiene reservado, en bytes. */
  get bytes(): number {
    return [this.posiciones, this.rotaciones, this.canales, this.tiempos, this.cuerpos, this.cortes].reduce((s, a) => s + a.byteLength, 0);
  }

  /**
   * Abre la muestra de este paso, con `cuerpos` cuerpos del vehículo. `corte`: el vehículo reapareció y no se interpola desde la anterior.
   * Devuelve false si ya no cabe. Después se escriben las poses desde `desdeObjetos` y `desdeCuerpos`, y los canales desde `desdeCanales`.
   */
  empezar(cuerpos: number, corte = false): boolean {
    if (!this.cabe) return false;
    this.pasos++;
    if (this.nObjetos + cuerpos > this.ranuras) {
      if (this.cadaPasos === 1 && this.nObjetos + cuerpos <= this.ranuras * 2) this.bajarA30();
      else {
        this.cabe = false;
        this.cuantas = 0;
        return false;
      }
    }
    const reescribe = this.cadaPasos === 2 && this.provisional;
    if (!reescribe) {
      this.cabeza = (this.cabeza + 1) % this.capacidad;
      this.cuantas = Math.min(this.cuantas + 1, this.capacidad);
      this.cortes[this.cabeza] = 0;
    }
    this.provisional = this.cadaPasos === 2 && !reescribe;
    this.tiempos[this.cabeza] = this.pasos * PASO_S;
    this.cuerpos[this.cabeza] = cuerpos;
    if (corte || this.cortePendiente) this.cortes[this.cabeza] = 1;
    this.cortePendiente = false;
    return true;
  }

  /**
   * Se queda con las muestras de los lugares pares y dobla las poses de cada una, en la misma memoria: la muestra del lugar 2j empieza justo donde
   * empieza la j con el doble de ranuras, así que las poses no se copian.
   */
  private bajarA30(): void {
    const n = this.capacidad;
    for (let i = 1; i < n; i += 2) {
      if (!this.cortes[i]) continue;
      // El corte de una muestra que se va pasa a la que le sigue.
      if (i === this.cabeza) this.cortePendiente = true;
      else this.cortes[(i + 1) % n] = 1;
    }
    const pares = this.cuantas === n ? n / 2 : Math.floor(this.cabeza / 2) + 1;
    for (let j = 1; j < n / 2; j++) {
      this.tiempos[j] = this.tiempos[2 * j]!;
      this.cuerpos[j] = this.cuerpos[2 * j]!;
      this.cortes[j] = this.cortes[2 * j]!;
      this.canales.copyWithin(j * this.nCanales, 2 * j * this.nCanales, (2 * j + 1) * this.nCanales);
    }
    this.capacidad = n / 2;
    this.ranuras *= 2;
    this.cadaPasos = 2;
    this.cabeza = Math.floor(this.cabeza / 2);
    this.cuantas = this.cabeza < 0 ? 0 : pares;
    this.provisional = false;
  }

  /** Primera pose de los objetos en la muestra abierta (en poses, no en números). */
  get desdeObjetos(): number {
    return this.cabeza * this.ranuras;
  }
  get desdeCuerpos(): number {
    return this.cabeza * this.ranuras + this.nObjetos;
  }
  get desdeCanales(): number {
    return this.cabeza * this.nCanales;
  }

  // — Leer: `k` va de 0 (la muestra más vieja) a `cuantas` − 1 (la última) —

  private lugar(k: number): number {
    return (this.cabeza - this.cuantas + 1 + k + this.capacidad) % this.capacidad;
  }

  tiempo(k: number): number {
    return this.tiempos[this.lugar(k)]!;
  }
  /** Cuántos cuerpos tenía el vehículo. */
  cuerposEn(k: number): number {
    return this.cuerpos[this.lugar(k)]!;
  }
  /** ¿Reapareció el vehículo entre la muestra de antes y esta? */
  esCorte(k: number): boolean {
    return this.cortes[this.lugar(k)] === 1;
  }
  canal(k: number, c: number): number {
    return this.canales[this.lugar(k) * this.nCanales + c]!;
  }
  /** La primera pose de la muestra `k` en `posiciones` y `rotaciones` (en poses). */
  desde(k: number): number {
    return this.lugar(k) * this.ranuras;
  }

  /** De cuándo a cuándo se puede ver, en s del reloj de la grabación: como mucho `DURACION_REPETICION_S`. */
  get finS(): number {
    return this.cuantas > 0 ? this.tiempo(this.cuantas - 1) : 0;
  }
  get inicioS(): number {
    return this.cuantas > 0 ? Math.max(this.tiempo(0), this.finS - DURACION_REPETICION_S) : 0;
  }

  /** La muestra de `tS` (la última que no pasa de él) y cuánto falta para la siguiente, de 0 a 1. A través de un corte no se interpola: 0. */
  buscar(tS: number): { k: number; alfa: number } {
    let a = 0;
    let b = this.cuantas - 1;
    while (a < b) {
      const m = (a + b + 1) >> 1;
      if (this.tiempo(m) <= tS + HOLGURA_TIEMPO_S) a = m;
      else b = m - 1;
    }
    if (a >= this.cuantas - 1 || this.esCorte(a + 1)) return { k: a, alfa: 0 };
    const t0 = this.tiempo(a);
    return { k: a, alfa: Math.min(1, Math.max(0, (tS - t0) / (this.tiempo(a + 1) - t0))) };
  }
}

// — Los canales —

/** Canales de siempre: el reloj de la escena (olas, cintas y clima; no vuelve a 0 al reaparecer), la velocidad y la altitud. */
export const CANAL = { reloj: 0, velocidadKmh: 1, altitudM: 2 } as const;
const CANALES_FIJOS = 3;
/** Por enganche: sus dos extremos (6), la fuerza, la separación y el estado. */
export const CANALES_POR_ENGANCHE = 9;
/** F24: por motor propio: sus grados (no vuelven a 0), sus rpm y si está roto (0 o 1). */
export const CANALES_POR_MOTOR_PROPIO = 3;
export const ESTADOS_ENGANCHE = ['esperando', 'enganchado', 'suelto'] as const;

/** Lo que la grabadora le pide a la física (`SimulacionVehiculo`). Las escrituras van a los arreglos que se le pasan, sin crear objetos. */
export interface FuenteFisica {
  readonly tiempoS: number;
  readonly idChasis: number;
  readonly cantidadCuerpos: number;
  cuerpoDe(pieza: Uid): number | undefined;
  /** Escribe la pose de cada cuerpo, por su id, desde la pose `desde`. */
  escribirPoses(posiciones: Float64Array, rotaciones: Float32Array, desde: number): void;
  /** Las rpm de cada hélice, en el orden de `uidsHelices`. */
  escribirRpmHelices(salida: Float64Array, desde: number): void;
  readonly uidsHelices: readonly Uid[];
  /** `CANALES_POR_ENGANCHE` números por enganche, en el orden de `estadosEnganches()`. */
  escribirEnganches(salida: Float64Array, desde: number): void;
  estadosEnganches(): { id: string; fuerzaMaxN: number }[];
  motoresBanco(): { uid: Uid; rpm: number; anguloGrados: number }[];
  /** F17 (D-150): los motores armados a mano que se mueven por fórmula y el ángulo de cada uno, en grados y sin dar la vuelta, en ese orden. Ausentes: ninguno. */
  readonly uidsArmados?: readonly Uid[];
  escribirAngulosArmados?(salida: Float64Array, desde: number): void;
  /** F24: los motores propios y, por cada uno, `CANALES_POR_MOTOR_PROPIO` números en ese orden. Ausentes: ninguno. */
  readonly uidsPropios?: readonly Uid[];
  escribirMotoresPropios?(salida: Float64Array, desde: number): void;
  estadoDanoDe(pieza: Uid): { abolladura: number; punto?: Vec3 } | null;
  readonly objetos: {
    readonly identidades: readonly { id: string; tipo: 'suelto' | 'cinematico' }[];
    /** Escribe la pose de cada objeto, en el orden de `identidades`; el que no está (cayó fuera), con la posición en NaN. */
    escribirPoses(posiciones: Float64Array, rotaciones: Float32Array, desde: number): void;
  } | null;
}

/** Un motor de cilindros que se ve en corte (banco). */
export interface CorteGrabado {
  uid: Uid;
  config: ConfiguracionMotorCilindros;
  detonacion: 'ninguna' | 'leve' | 'fuerte';
  /** Lo que se miraba de él: el último que eligió el jugador. */
  seccion: SeccionCorte;
  cilindro: number;
}

/** Lo grabado, sin nada de la física: sigue valiendo al volver al taller, con la física ya liberada. Empezar otra prueba crea otra. */
export class Grabacion {
  readonly sucesos: Sucesos;
  readonly anillo: Anillo;

  constructor(
    /** La copia del grafo de esta prueba (D-11): no es la del taller. */
    readonly grafo: Readonly<GrafoVehiculo>,
    readonly def: BuscarDef,
    readonly escenario: EscenarioMundo,
    readonly idChasis: number,
    readonly objetos: readonly { id: string; tipo: 'suelto' | 'cinematico' }[],
    readonly helices: readonly Uid[],
    readonly motores: readonly CorteGrabado[],
    readonly enganches: readonly { id: string; fuerzaMaxN: number }[],
    medidas: Omit<MedidasAnillo, 'canales' | 'objetos'>,
    private readonly inicio: { cuerpoDe: ReadonlyMap<Uid, number>; clima: SesionClima | null },
    /** F17: los motores armados a mano que se mueven por fórmula: un canal por motor, con su ángulo (8 bytes por muestra). Vacío en una grabación sin ellos. */
    readonly armados: readonly Uid[] = [],
    /** F19: lleva una caja de marchas: un canal más, con la puesta. */
    readonly conMarcha = false,
    /** F24: los motores propios. Vacío en una grabación sin ellos. */
    readonly propios: readonly Uid[] = [],
  ) {
    this.sucesos = new Sucesos(inicio.cuerpoDe, inicio.clima);
    this.anillo = new Anillo({ ...medidas, objetos: objetos.length, canales: CANALES_FIJOS + helices.length + motores.length + enganches.length * CANALES_POR_ENGANCHE + armados.length + (conMarcha ? 1 : 0) + propios.length * CANALES_POR_MOTOR_PROPIO });
  }

  get canalHelices(): number {
    return CANALES_FIJOS;
  }
  get canalMotores(): number {
    return CANALES_FIJOS + this.helices.length;
  }
  get canalEnganches(): number {
    return CANALES_FIJOS + this.helices.length + this.motores.length;
  }

  get canalArmados(): number {
    return this.canalEnganches + this.enganches.length * CANALES_POR_ENGANCHE;
  }

  get canalMarcha(): number {
    return this.canalArmados + this.armados.length;
  }
  get canalPropios(): number {
    return this.canalMarcha + (this.conMarcha ? 1 : 0);
  }
  /** F19: la marcha del instante que enseña la repetición (`REVERSA`, `NEUTRO`, 1…); null sin una caja, o cerrada. La pone `ReproductorRepeticion`. */
  marchaVista: number | null = null;

  /** En qué cuerpo iba cada pieza al empezar la prueba, con el vehículo entero. */
  cuerpoAlEmpezar(uid: Uid): number | undefined {
    return this.inicio.cuerpoDe.get(uid);
  }

  get duracionS(): number {
    return this.anillo.finS - this.anillo.inicioS;
  }

  /** ¿Se puede ver? Si no, por qué, con su cifra. */
  get disponible(): DisponibilidadRepeticion {
    if (!this.anillo.cabe) {
      return { ok: false, motivo: 'no-cabe', texto: `Esta prueba no se graba. Tiene demasiadas piezas y objetos sueltos para ${TOPE_REPETICION_BYTES / 1e6} MB. Quita objetos en «Mundo» y prueba de nuevo.` };
    }
    // Con la mitad de un paso de holgura: 60 pasos de 1/60 s no suman 1 s exacto.
    if (this.duracionS < MINIMO_REPETICION_S - PASO_S / 2) {
      const grabadoS = this.duracionS;
      const texto = `Aún no hay repetición. Necesita ${MINIMO_REPETICION_S} s grabado y lleva ${grabadoS.toFixed(1).replace('.', ',')} s.`;
      return { ok: false, motivo: 'poca-grabacion', texto, grabadoS };
    }
    return { ok: true };
  }
}

/** El ángulo de ahora sin dar la vuelta: `previo` más lo que giró, a sabiendas de que giraba a unos `esperado` grados por paso (un motor a 6 000 rpm da más de una vuelta). Pura. */
export function desenrollar(previo: number, esperado: number, ahora: number, vuelta: number): number {
  const pronostico = previo + esperado;
  return pronostico + ((((ahora - pronostico) % vuelta) + 1.5 * vuelta) % vuelta) - vuelta / 2;
}

/** Lo que se graba de `Telemetria`. */
export interface LecturaGrabada {
  velocidadKmh: number;
  altitudM: number;
  transmisiones?: readonly Pick<TelemetriaTransmision, 'marchas' | 'puesta'>[];
}

/** Graba una prueba: `paso` tras cada paso de la física. */
export class GrabadoraPrueba {
  readonly grabacion: Grabacion;
  /** En false no graba (solo para medir lo que cuesta: deja un hueco en la grabación). */
  encendida = true;
  private readonly signos: number[];
  private readonly giros: Float64Array;
  private readonly rpm: Float64Array;
  private readonly angulos: number[];

  constructor(
    private readonly sim: FuenteFisica,
    o: { grafo: GrafoVehiculo; def: BuscarDef; escenario: EscenarioMundo; motores?: CorteGrabado[]; clima?: SesionClima; topeBytes?: number },
  ) {
    const cuerpoDe = new Map<Uid, number>();
    for (const p of o.grafo.piezas) {
      const id = sim.cuerpoDe(p.uid);
      if (id !== undefined) cuerpoDe.set(p.uid, id);
    }
    const helices = [...sim.uidsHelices];
    const motores = o.motores ?? [];
    this.grabacion = new Grabacion(
      o.grafo,
      o.def,
      o.escenario,
      sim.idChasis,
      sim.objetos?.identidades ?? [],
      helices,
      motores,
      sim.estadosEnganches().map((e) => ({ id: e.id, fuerzaMaxN: e.fuerzaMaxN })),
      // Cada cuerpo lleva al menos una pieza: con todo suelto hay tantos como piezas.
      { cuerpos: sim.cantidadCuerpos, cuerposMax: o.grafo.piezas.length, ...(o.topeBytes !== undefined ? { topeBytes: o.topeBytes } : {}) },
      { cuerpoDe, clima: o.clima ?? null },
      [...(sim.uidsArmados ?? [])],
      llevaCaja(o.grafo, o.def),
      [...(sim.uidsPropios ?? [])],
    );
    this.signos = helices.map((uid) => signoGiroHelice(sentidoDeHelice(o.grafo.piezas.find((p) => p.uid === uid) ?? {})));
    this.giros = new Float64Array(helices.length);
    this.rpm = new Float64Array(helices.length);
    this.angulos = motores.map(() => 0);
    this.paso({ velocidadKmh: 0, altitudM: 0 });
  }

  /** Lo que miraba el jugador del motor en corte. */
  vistaMotor(uid: Uid, seccion: SeccionCorte, cilindro: number): void {
    const m = this.grabacion.motores.find((x) => x.uid === uid);
    if (m) Object.assign(m, { seccion, cilindro });
  }

  /** El jugador cambió el clima o el oleaje con la prueba en marcha. */
  clima(s: SesionClima): void {
    if (this.grabacion.anillo.cabe) this.grabacion.sucesos.clima(this.grabacion.anillo.finS, s);
  }

  /**
   * Graba el paso que acaba de dar la física. `reaparecio`: el vehículo volvió al inicio (Reiniciar, explosión o borde del mapa). `cortes` y `golpes`: lo que se
   * soltó y lo que se abolló en él.
   */
  paso(
    lectura: LecturaGrabada,
    que: { reaparecio?: boolean; cortes?: readonly { cuelga: readonly Uid[] }[]; golpes?: readonly { pieza: Uid }[] } = {},
  ): void {
    if (!this.encendida) return;
    const { sim, grabacion } = this;
    const { anillo, sucesos } = grabacion;
    if (!anillo.empezar(sim.cantidadCuerpos, que.reaparecio)) return;
    sim.escribirPoses(anillo.posiciones, anillo.rotaciones, anillo.desdeCuerpos);
    sim.objetos?.escribirPoses(anillo.posiciones, anillo.rotaciones, anillo.desdeObjetos);
    this.escribirCanales(lectura);

    const tS = anillo.finS;
    if (que.reaparecio) sucesos.reaparicion(tS, (uid) => sim.cuerpoDe(uid));
    if (que.cortes) {
      for (const c of que.cortes) {
        for (const uid of c.cuelga) {
          const id = sim.cuerpoDe(uid);
          if (id !== undefined) sucesos.cuerpo(tS, uid, id);
        }
        sucesos.seSolto(tS, c.cuelga);
      }
    }
    if (que.golpes) {
      for (const g of que.golpes) {
        const e = sim.estadoDanoDe(g.pieza);
        if (e && e.abolladura > 0 && e.punto) sucesos.abolladura(tS, g.pieza, e.abolladura, e.punto);
      }
    }
    sucesos.podar(anillo.inicioS);
  }

  private escribirCanales(lectura: LecturaGrabada): void {
    const { sim, grabacion } = this;
    const c = grabacion.anillo.canales;
    const o = grabacion.anillo.desdeCanales;
    c[o + CANAL.reloj] = sim.tiempoS;
    c[o + CANAL.velocidadKmh] = lectura.velocidadKmh;
    c[o + CANAL.altitudM] = lectura.altitudM;
    if (this.giros.length > 0) {
      sim.escribirRpmHelices(this.rpm, 0);
      for (let i = 0; i < this.giros.length; i++) {
        this.giros[i]! += (this.signos[i]! * this.rpm[i]! * 2 * Math.PI * PASO_S) / 60;
        c[o + grabacion.canalHelices + i] = this.giros[i]!;
      }
    }
    if (grabacion.motores.length > 0) {
      for (const m of sim.motoresBanco()) {
        const i = grabacion.motores.findIndex((x) => x.uid === m.uid);
        if (i >= 0) this.angulos[i] = desenrollar(this.angulos[i]!, m.rpm * 6 * PASO_S, m.anguloGrados, 720);
      }
      for (let i = 0; i < this.angulos.length; i++) c[o + grabacion.canalMotores + i] = this.angulos[i]!;
    }
    if (grabacion.enganches.length > 0) sim.escribirEnganches(c, o + grabacion.canalEnganches);
    if (grabacion.armados.length > 0) sim.escribirAngulosArmados?.(c, o + grabacion.canalArmados);
    if (grabacion.conMarcha) c[o + grabacion.canalMarcha] = lectura.transmisiones?.find((t) => t.marchas > 0)?.puesta ?? NEUTRO;
    if (grabacion.propios.length > 0) sim.escribirMotoresPropios?.(c, o + grabacion.canalPropios);
  }
}
