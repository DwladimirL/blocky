// Nodo `manejo-vehiculo` (F19, D-179, D-185): la marcha que se pide. Aquí viven el modo (Automático o Manual) y la marcha pedida de cada transmisión armada durante una prueba; la física la pone
// cuando entra. En automático la elige `ReglaAutomatica`, que aquí además sabe si la marcha siguiente puede con la cuesta y la carga: lo mide de cómo responde el vehículo. Puro.
import type { Uid } from '../contratos/comunes';
import {
  marchaTras, MODO_MARCHA_INICIAL, NEUTRO, nodosDeGiro, REVERSA, type MarchaPedida, type ModoMarcha, type MotorDeTransmision, type PedidoMarcha, type TelemetriaTransmision,
} from '../contratos/transmision';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { masaVehiculoKg } from '../stats/agua';
import { arbolesDeGiro, cajaDePieza, estimarTransmision, llevaCaja, motorDeTransmision, type MarchaEstimada } from '../transmision';
import { ReglaAutomatica } from '../transmision/automatico';
import type { BuscarDef } from '../vehiculo/geometria';

/** Más rápido que esto, en m/s, la reversa no entra (la caja tampoco la deja: `TransmisionArmada`). */
export const PARADO_PARA_REVERSA_MS = 1;
export const MOTIVO_REVERSA = 'R pide estar parado';
/** Una caja armada en la mesa puede no tener engranaje de paso. */
export const MOTIVO_SIN_REVERSA = 'Tu caja no tiene reversa: se suma con un engranaje de paso';

/** Lo que se pierde entre la caja y las ruedas, redondeado: solo sirve para comparar una marcha con otra. */
const LLEGA = 0.9;
/** Lo que tarda en creer un cambio de cuesta o de carga, en s. */
const SUAVE_S = 0.4;
/** Para subir, la de arriba tiene que poder con esto de más; la puesta se deja cuando le falta esto. Entre los dos no se cambia, y así no va y viene. */
const SOBRA_PARA_SUBIR = 1.1;
const FALTA_PARA_BAJAR = 0.95;

const RAD_S = Math.PI / 30;

interface UnaCaja extends MarchaPedida {
  regla: ReglaAutomatica;
  motor: MotorDeTransmision;
  /** De la 1.ª en adelante. */
  marchas: MarchaEstimada[];
  /** Una caja armada sin engranaje de paso: no va hacia atrás. */
  sinReversa: boolean;
  piezas: ReadonlySet<Uid>;
  /** Lo que frena al vehículo ahora (cuesta, aire, carga), en N. */
  resisteN: number;
  /** El modo que se le fijó en el paso anterior: si la telemetría dice otro, lo cambió otro. */
  fijado: boolean;
}

/** Lo que `MandoMarchas` ve en cada paso. */
export interface PasoDeMarchas {
  dtS: number;
  /** Hacia adelante, en m/s; negativo hacia atrás. */
  avanceMs: number;
  /** Lo que pide cada motor, de −1 a 1. */
  mando: (motor: Uid) => number;
  transmisiones: readonly TelemetriaTransmision[];
}

export class MandoMarchas {
  private cajas = new Map<Uid, UnaCaja>();
  private avanceMs = 0;
  private readonly masaKg: number;

  /** `unido`: el vehículo sin lo que va suelto, que es lo que pesa. */
  constructor(private readonly grafo: GrafoVehiculo, unido: GrafoVehiculo, private readonly def: BuscarDef, private readonly fijar: (m: MarchaPedida, motor: Uid) => void) {
    this.masaKg = masaVehiculoKg(unido, def);
    this.reiniciar();
  }

  /** Como al empezar la prueba: en el modo de fábrica y en neutro. */
  reiniciar(): void {
    this.avanceMs = 0;
    // Sin una caja en el vehículo no se arma nada: todo sigue como antes de F19 (D-175).
    if (!llevaCaja(this.grafo, this.def)) return;
    this.cajas = new Map(
      arbolesDeGiro(this.grafo, this.def).map((a) => {
        const { marchas } = estimarTransmision(a, this.grafo, this.def);
        const una: UnaCaja = {
          modo: MODO_MARCHA_INICIAL,
          pedida: NEUTRO,
          regla: new ReglaAutomatica(),
          motor: motorDeTransmision(this.grafo, this.def, a.motor),
          marchas: marchas.filter((m) => m.marcha > NEUTRO),
          sinReversa: marchas.length > 0 && !marchas.some((m) => m.marcha === REVERSA),
          piezas: new Set(nodosDeGiro(a.raiz).flatMap((n) => [n.pieza, ...(n.papel === 'caja' ? (cajaDePieza(this.grafo, this.def, n.pieza)?.piezas ?? []) : [])])),
          resisteN: 0,
          fijado: false,
        };
        return [a.motor, una];
      }),
    );
  }

  /** El carro volvió solo al inicio (se salió del mapa): la caja arranca de cero, y quien iba en Manual sigue en Manual, en 1.ª. */
  reaparecer(): void {
    const enManual = [...this.cajas].flatMap(([uid, c]) => (c.modo === 'manual' ? [uid] : []));
    this.reiniciar();
    for (const uid of enManual) {
      const c = this.cajas.get(uid);
      if (c) this.poner(uid, c, 'manual', Math.min(1, c.marchas.length));
    }
  }

  /** Antes del paso de la física: elige la marcha de las que van en automático. */
  paso(p: PasoDeMarchas): void {
    const aceleraMs2 = (p.avanceMs - this.avanceMs) / p.dtS;
    this.avanceMs = p.avanceMs;
    for (const t of p.transmisiones) {
      const c = this.cajas.get(t.motor);
      if (!c) continue;
      // La física también acepta una marcha sin pasar por aquí: entonces vale la suya.
      if (c.fijado && t.modo !== c.modo) [c.modo, c.pedida] = [t.modo, t.cambio?.a ?? t.puesta];
      c.fijado = true;
      const mando = p.mando(t.motor);
      if (mando > 0) this.medirResistencia(c, t, aceleraMs2, p.dtS);
      if (c.modo !== 'automatico') continue;
      const rpmEn = (m: number) => Math.abs(this.rpmEn(c, m));
      const puede = (m: number) => {
        if (mando <= 0) return true;
        return this.fuerzaN(c, m, c.motor.parNm(rpmEn(m), mando)) >= c.resisteN * (m > t.puesta ? SOBRA_PARA_SUBIR : FALTA_PARA_BAJAR);
      };
      const { rpmCorte, ralentiRpm } = c.motor;
      const elegida = c.regla.elegir(c.pedida, { dtS: p.dtS, mando, avanceMs: p.avanceMs, puesta: t.puesta, cambiando: t.cambio !== null, marchas: t.marchas, rpmCorte, ralentiRpm, rpmEn, puede });
      const pedida = elegida === REVERSA && c.sinReversa ? NEUTRO : elegida;
      if (pedida !== c.pedida) this.poner(t.motor, c, 'automatico', pedida);
    }
  }

  /** Subir, bajar o poner una marcha: pasa a Manual (D-179). Con `pieza`, solo la transmisión de esa pieza. Devuelve por qué no se puede, o null. */
  pedir(pedido: PedidoMarcha, pieza?: Uid): string | null {
    let motivo: string | null = null;
    for (const [uid, c] of this.cajas) {
      if (pieza !== undefined && !c.piezas.has(pieza)) continue;
      const pedida = marchaTras(c.pedida, pedido, c.marchas.length);
      if (pedida === REVERSA && c.sinReversa) motivo = MOTIVO_SIN_REVERSA;
      else if (pedida === REVERSA && c.pedida !== REVERSA && Math.abs(this.avanceMs) > PARADO_PARA_REVERSA_MS) motivo = MOTIVO_REVERSA;
      else this.poner(uid, c, 'manual', pedida);
    }
    return motivo;
  }

  /** Pasar a Manual deja la marcha que va; a Automático, sigue desde ella. */
  fijarModo(modo: ModoMarcha): void {
    for (const [uid, c] of this.cajas) this.poner(uid, c, modo, c.pedida);
  }

  get hay(): boolean {
    return this.cajas.size > 0;
  }
  /** El modo y la marcha que se pide a la transmisión de ese motor; null si no tiene caja. */
  pedidaDe(motor: Uid): MarchaPedida | null {
    const c = this.cajas.get(motor);
    return c ? { modo: c.modo, pedida: c.pedida } : null;
  }

  /** ¿Va sin reversa la caja de ese motor? */
  sinReversaDe(motor: Uid): boolean {
    return this.cajas.get(motor)?.sinReversa === true;
  }

  /** Las vueltas del corte de ese motor, en rpm; null si no tiene caja. */
  rpmCorteDe(motor: Uid): number | null {
    return this.cajas.get(motor)?.motor.rpmCorte ?? null;
  }
  /** ¿Va tan despacio que entra la reversa? */
  get parado(): boolean {
    return Math.abs(this.avanceMs) <= PARADO_PARA_REVERSA_MS;
  }

  private poner(motor: Uid, c: UnaCaja, modo: ModoMarcha, pedida: number): void {
    [c.modo, c.pedida, c.fijado] = [modo, pedida, false];
    this.fijar({ modo, pedida }, motor);
  }

  /** Las vueltas del motor en esa marcha a la velocidad de ahora, sin patinar. */
  private rpmEn(c: UnaCaja, marcha: number): number {
    const tope = c.marchas[marcha - 1]?.velocidadMs;
    return tope ? (c.motor.rpmCorte * this.avanceMs) / tope : 0;
  }
  /** Lo que empuja en las ruedas ese par a la entrada de la caja. */
  private fuerzaN(c: UnaCaja, marcha: number, parNm: number): number {
    const tope = c.marchas[marcha - 1]?.velocidadMs;
    return tope ? (parNm * LLEGA * c.motor.rpmCorte * RAD_S) / tope : 0;
  }
  private medirResistencia(c: UnaCaja, t: TelemetriaTransmision, aceleraMs2: number, dtS: number): void {
    const llega = t.cambio ? 0 : (t.usos.find((u) => u.papel === 'caja')?.llega ?? 0);
    const resiste = this.fuerzaN(c, t.puesta, llega) - this.masaKg * aceleraMs2;
    c.resisteN += (resiste - c.resisteN) * Math.min(1, dtS / SUAVE_S);
  }
}
