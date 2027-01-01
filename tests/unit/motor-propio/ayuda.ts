// Para probar el motor propio sin navegador: el carro de ejemplo con cualquier motor de fábrica y su transmisión, y una recta donde correrlo.
import { cargarCatalogo, CATALOGO_F13 } from '../../../src/catalogo';
import { CARRO_MOTOR_PROPIO_EJEMPLO, UID_MOTOR_PROPIO_EJEMPLO } from '../../../src/contratos/ejemplos/motor-propio';
import type { MotorPropio } from '../../../src/contratos/motor-propio';
import type { GrafoVehiculo, PiezaColocada } from '../../../src/contratos/vehiculo';
import { CODIGO_MOTOR_PROPIO } from '../../../src/motor-propio/calculo';
import { MotoresPropiosEnPrueba } from '../../../src/motor-propio/en-prueba';
import { configPropia } from '../../../src/motor-propio/limpiar';
import { usarCodigoMotorPropio } from '../../../src/motor-propio/puerto';
import { Marcha } from '../../../src/taller-motores/marcha';
import { DE_FABRICA, normalizar, type ConfigMotor } from '../../../src/taller-motores/modelo';
import { resisteN } from '../../../src/taller-motores/tren-motriz';
import { APROVECHA_AGARRE } from '../../../src/taller-motores/transmision';
import { arbolesDeGiro, TransmisionesDePrueba, type RuedaEnPrueba } from '../../../src/transmision';
import type { BuscarDef } from '../../../src/vehiculo/geometria';

export const UID = UID_MOTOR_PROPIO_EJEMPLO;
export const def: BuscarDef = cargarCatalogo(CATALOGO_F13).obtener;
/** Como al bajar el trozo. */
export const conCodigo = (): void => usarCodigoMotorPropio(CODIGO_MOTOR_PROPIO);

export const fabrica = (id: string): ConfigMotor => normalizar(DE_FABRICA.find((m) => m.id === id)!.config);
export const copiaDe = (c: ConfigMotor): MotorPropio => CODIGO_MOTOR_PROPIO.alDia({ config: configPropia(c), cajaM: [1, 1, 1], ciguenalM: 0.2, masaKg: 1 });

/** El carro de ejemplo con ese motor. `cambia` toca cada pieza. */
export function carroCon(m: MotorPropio, cambia: (p: PiezaColocada) => PiezaColocada = (p) => p): GrafoVehiculo {
  return { ...CARRO_MOTOR_PROPIO_EJEMPLO, piezas: CARRO_MOTOR_PROPIO_EJEMPLO.piezas.map((p) => cambia(p.uid === UID ? { ...p, motorPropio: m } : p)) };
}

/** El mismo carro con la transmisión del taller de motores puesta a mano en cada pieza. */
export function carroDelTaller(c: ConfigMotor): GrafoVehiculo {
  const de = <K extends keyof ConfigMotor>(...claves: K[]) => Object.fromEntries(claves.map((k) => [k, c[k]])) as Pick<ConfigMotor, K>;
  return carroCon(copiaDe(c), (p) => {
    if (p.uid === 'a1') return { ...p, transmision: de('acople', 'embragueDiametroMm', 'embragueDiscos', 'convertidorDiametroMm', 'convertidorBloqueo') };
    if (p.uid === 'c2') return { ...p, transmision: de('marchas', 'cambioMs', 'engranes', 'engraneTamanoMm', 'engraneAnchoMm') };
    if (p.uid === 'c3') return { ...p, transmision: de('cardanMaterial', 'cardanDiametroMm', 'cardanParedMm') };
    if (p.uid === 'd1') return { ...p, transmision: de('diferencial', 'coronaMm', 'relacionFinal') };
    return p;
  });
}

/** Lo que tarda el taller de motores de 0 a 100 km/h, en s. */
export function cienDelTaller(c: ConfigMotor): number | null {
  const m = new Marcha(c);
  m.encenderYa();
  m.enCamino = true;
  m.gas = 1;
  m.salidaAFondo();
  for (let t = 0; t < 30 && m.prueba!.a100 === null; t += 1 / 60) m.avanzar(1 / 60);
  return m.prueba!.a100;
}

const PASO_S = 1 / 60;
/** Una recta: la masa, las llantas y el agarre del carro del taller de motores, con la transmisión y los motores de la prueba de verdad. */
export class Recta {
  v = 0;
  readonly propios: MotoresPropiosEnPrueba;
  readonly t: TransmisionesDePrueba;
  combustible = 1;
  nitroso = false;

  constructor(private readonly c: ConfigMotor, readonly grafo = carroDelTaller(c), private readonly masaRuedaKg = 0.018 * c.masaCarroKg) {
    const arboles = arbolesDeGiro(grafo, def);
    this.propios = new MotoresPropiosEnPrueba(grafo, def, new Set(arboles.map((a) => a.motor)));
    this.t = new TransmisionesDePrueba(arboles, grafo, def, (uid) => this.propios.motor(uid));
  }
  get rpm(): number {
    return this.t.rpmDe(UID)!;
  }
  paso(mando: number): void {
    const { c, t } = this;
    const pisa = (c.traccion === 'cuatro' ? 1 : 0.68) * c.masaCarroKg * 9.81;
    const r = c.radioRuedaM;
    const rueda: RuedaEnPrueba = { sueloMs: this.v, radioM: r, inerciaKgM2: 0.5 * this.masaRuedaKg * r * r, cargaN: pisa / 2, agarreMu: APROVECHA_AGARRE[c.diferencial] * c.agarre, frenoNm: 0 };
    this.propios.empezarPaso(() => this.combustible, this.nitroso, 0);
    const freno = t.decidir(PASO_S, () => ({ mando, energia: 1 }), () => rueda);
    t.paso(PASO_S, () => rueda);
    this.propios.terminarPaso(PASO_S, () => mando, this.v);
    const empuja = [...t.ruedas].reduce((s, u) => s + t.salidaDe(u)!.parNm / r, 0) - freno * c.masaCarroKg * 9.81 * Math.sign(this.v);
    this.v = Math.max(0, this.v + ((empuja - (this.v > 0 || empuja > 0 ? resisteN(c.masaCarroKg, this.v) : 0)) / c.masaCarroKg) * PASO_S);
  }
  estado() {
    return this.propios.tomarEstados((uid) => ({ rpm: t0(this.t.rpmDe(uid)), lectura: this.t.lecturaDe(uid) }), this.v)[0]!;
  }
  /** Enciende, mete primera sin gas y corre a fondo: segundos de 0 a 100 km/h. */
  cien(): number | null {
    for (let i = 0; i < 120; i++) this.paso(0);
    let s = 0;
    for (; s < 30; s += PASO_S) {
      this.paso(1);
      if (this.v >= 100 / 3.6) return s + PASO_S;
    }
    return null;
  }
}
const t0 = (x: number | null): number => x ?? 0;
