// Nodo `motor-propio` (F24, D-204, D-205, D-207, D-208): los motores del taller de motores de un vehículo durante una prueba. El que tiene su árbol de giro lo lleva la transmisión; el que no,
// enciende y gira suelto aquí. Cada uno es el mismo de principio a fin, también al reaparecer: así sus grados nunca vuelven a 0. Sin el código del taller de motores abajo no hay ninguno. Puro.
import { tanquesCableados } from '../catalogo/motor/armado';
import type { Uid } from '../contratos/comunes';
import type { EstadoMotorPropio, RoturaMotorPropio } from '../contratos/motor-propio';
import { PASOS_TRANSMISION } from '../contratos/transmision';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { esTanque } from '../energia/combustible';
import { GiroMotor } from '../transmision/paso';
import type { BuscarDef } from '../vehiculo/geometria';
import { codigoMotorPropio, type LecturaDeTransmision, type MotorVivoPropio } from './puerto';

const CAUSA = {
  'sin-tanque': 'No le llega combustible: falta un tanque. Ponlo y únelo a tu motor con un cable.',
  'sin-cable': 'No le llega combustible: el tanque no tiene cable. Une el tanque a tu motor con un cable.',
  vacio: 'Se acabó el combustible. Vuelve a empezar la prueba para llenar el tanque, o pon uno más grande.',
  suelto: 'Tu motor se soltó del vehículo. Vuelve a unirlo en el taller.',
} as const;

interface Uno {
  motor: MotorVivoPropio;
  /** El giro del que no va en una transmisión; null si va en una. */
  giro: GiroMotor | null;
  sinCombustible: string;
}
/** Lo que le llega a un motor: la parte del combustible que pide, de 0 a 1, o que ya no va en el vehículo. */
export type Llega = number | 'suelto';

/** De la transmisión: sus vueltas y lo que cuenta; null si ese motor no va por ella. */
export type MiraTransmision = (uid: Uid) => { rpm: number; lectura: LecturaDeTransmision | null } | null;

export class MotoresPropiosEnPrueba {
  private readonly todos = new Map<Uid, Uno>();

  constructor(grafo: GrafoVehiculo, def: BuscarDef, conArbol: ReadonlySet<Uid>) {
    const codigo = codigoMotorPropio();
    if (!codigo) return;
    const tanque = (tipo: string) => esTanque(tipo, def);
    const hayTanque = grafo.piezas.some((p) => tanque(p.tipo));
    for (const p of grafo.piezas) {
      if (!p.motorPropio || def(p.tipo)?.categoria !== 'motor-propio') continue;
      const motor = codigo.crear(p.uid, p.motorPropio, p.motorPropioRoto, grafo.irrompible === true);
      const falta = tanquesCableados(grafo, tanque, p.uid).length > 0 ? 'vacio' : hayTanque ? 'sin-cable' : 'sin-tanque';
      this.todos.set(p.uid, { motor, giro: conArbol.has(p.uid) ? null : new GiroMotor(motor), sinCombustible: CAUSA[falta] });
    }
  }

  get hay(): boolean {
    return this.todos.size > 0;
  }
  motor(uid: Uid): MotorVivoPropio | undefined {
    return this.todos.get(uid)?.motor;
  }
  get uids(): Uid[] {
    return [...this.todos.keys()];
  }
  /** Para la repetición (`CANALES_POR_MOTOR_PROPIO`): grados, vueltas y si está roto, uno tras otro en el orden de `uids`, sin crear objetos. `rpmDe`: las de la transmisión, si va por ella. */
  escribir(salida: Float64Array, desde: number, rpmDe: (uid: Uid) => number | null | undefined): void {
    let i = desde;
    for (const [uid, { motor, giro }] of this.todos) {
      salida[i++] = motor.grados;
      salida[i++] = rpmDe(uid) ?? giro?.rpm ?? 0;
      salida[i++] = motor.roto ? 1 : 0;
    }
  }
  /** Las vueltas de los que giran sueltos. */
  get sueltos(): { uid: Uid; rpm: number }[] {
    return [...this.todos].flatMap(([uid, { giro }]) => (giro ? [{ uid, rpm: giro.rpm }] : []));
  }

  /** Todo entero y parado, como al empezar. */
  reiniciar(): void {
    for (const u of this.todos.values()) {
      u.motor.reiniciar();
      if (u.giro) u.giro.w = 0;
    }
  }

  /** Antes de cada paso de la física. */
  empezarPaso(combustible: (uid: Uid) => Llega, nitroso: boolean, freno: number): void {
    for (const [uid, u] of this.todos) {
      const llega = combustible(uid);
      u.motor.empezarPaso({ sinCombustible: llega === 'suelto' ? CAUSA.suelto : llega > 0 ? '' : u.sinCombustible, nitroso, freno });
    }
  }
  /** Después de la transmisión: giran los sueltos y se cierra la cuenta del gasto. `gas`, de −1 a 1. */
  terminarPaso(dtS: number, gas: (uid: Uid) => number, velMs: number): void {
    for (const [uid, { motor, giro }] of this.todos) {
      if (giro) {
        giro.vivo.velMs = velMs;
        const g = Math.min(1, Math.max(0, gas(uid)));
        for (let i = 0; i < PASOS_TRANSMISION; i++) giro.suelto(dtS / PASOS_TRANSMISION, g);
      }
      motor.terminarPaso();
    }
  }

  /** Lo que gastó cada uno en el último paso, en L/h. */
  get gastosLh(): Record<Uid, number> {
    return Object.fromEntries([...this.todos].map(([uid, u]) => [uid, u.motor.gastoLh]));
  }
  /** Los que se rompieron en esta prueba; el que ya venía roto no cuenta. */
  get rotos(): RoturaMotorPropio[] {
    return [...this.todos].flatMap(([pieza, { motor }]) => (motor.rotura ? [{ pieza, causa: motor.rotura.causa }] : []));
  }

  /** Cómo está cada uno ahora, en el orden de las piezas. Se lleva los sucesos: se llama una vez por cuadro. */
  tomarEstados(mira: MiraTransmision, velMs: number): EstadoMotorPropio[] {
    return [...this.todos].map(([uid, { motor, giro }]) => {
      const t = mira(uid);
      return motor.estado(t?.lectura ?? null, t?.rpm ?? giro?.rpm ?? 0, velMs);
    });
  }
}
