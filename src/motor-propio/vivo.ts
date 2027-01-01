// Nodo `motor-propio` (F24, D-204, D-207, D-208): el motor del taller de motores corriendo en una prueba. Enciende, empuja, gasta y se rompe por su cuenta; aquí se le dice si hay combustible,
// si se aprieta el óxido nitroso y si el vehículo es irrompible, y se cuenta cómo va. Solo lo usa `calculo.ts`: trae el código del taller de motores.
import type { Uid } from '../contratos/comunes';
import type { EstadoMotorPropio, MotorPropioRoto, SucesoMotorPropio } from '../contratos/motor-propio';
import type { EntradaDeMotorVivo } from '../contratos/transmision';
import { SIN_CARGA, type MotorVivo } from '../taller-motores/motor-vivo';
import { enCurva } from './curva';
import type { CifrasMotorPropio, LecturaDeTransmision, MotorVivoPropio, PasoMotorPropio } from './puerto';

const RAD_S = Math.PI / 30;
/** Sin nadie que los lea, los sucesos no se acumulan para siempre. */
const SUCESOS_MAX = 64;
const SIN_TRANSMISION: LecturaDeTransmision = { marcha: 0, haciaMarcha: 0, cambiando: 0, subiendo: false, rpmCardan: 0, porVueltas: false };
/** La holgura que se recorre más rápido que esto, en rad/s, da un golpe entero; menos de esta parte de él no se oye. Las del taller de motores. */
const GOLPE_ENTERO_RADS = 45;
const GOLPE_SE_OYE = 0.08;
/** La diferencia de vueltas que da un tirón entero al entrar una marcha, como parte del corte. La del taller de motores. */
const TIRON_ENTERO = 0.35;

function trenRoto({ rota, porVueltas }: LecturaDeTransmision): EstadoMotorPropio['trenRoto'] {
  if (rota === 'acople') return 'embrague';
  if (rota === 'cardan') return porVueltas ? 'latigo' : 'cardan';
  return rota === 'caja' || rota === 'diferencial' ? rota : null;
}

export class MotorPropioVivo implements MotorVivoPropio {
  readonly inerciaKgM2: number;
  readonly rpmCorte: number;
  readonly ralentiRpm: number;
  rotura: MotorPropioRoto | null = null;
  gastoLh = 0;
  private gas = 0;
  private gastado = 0;
  private llevadoS = 0;
  private nitroso = false;
  private freno = 0;
  private sinCombustible = '';
  /** Uno que no enciende lo intenta una vez al empezar, y no se queda dando marcha. */
  private probado = false;
  private tiron = 0;
  private golpeHolgura = 0;
  private sucesos: SucesoMotorPropio[] = [];

  constructor(
    readonly pieza: Uid,
    private readonly m: MotorVivo,
    private readonly cifras: CifrasMotorPropio,
    private readonly yaRoto: MotorPropioRoto | undefined,
    private readonly irrompible: boolean,
  ) {
    this.inerciaKgM2 = cifras.inerciaKgM2;
    this.rpmCorte = cifras.rpmCorte;
    this.ralentiRpm = cifras.rpmRalenti;
    this.reiniciar();
  }

  get anda(): boolean {
    return this.m.estado === 'encendido';
  }
  get roto(): boolean {
    return this.m.estado === 'roto';
  }
  get grados(): number {
    return this.m.grados;
  }
  get rpmAgarre(): number {
    return this.m.rpmAgarre;
  }
  get causa(): string {
    const { estado, causa } = this.m;
    if (estado === 'roto') return causa;
    return estado === 'apagado' ? this.sinCombustible || this.cifras.noEnciende : '';
  }

  reiniciar(): void {
    this.m.repararMotor();
    this.rotura = null;
    this.gastoLh = this.gastado = this.llevadoS = this.tiron = this.golpeHolgura = 0;
    this.probado = false;
    this.sinCombustible = '';
    if (!this.yaRoto) return;
    this.m.estado = 'roto';
    this.m.causa = this.yaRoto.causa;
  }

  /** A fondo, el par de la hoja; sin gas, lo que retiene. Solo para decir cuánto pide: el que empuja sale de `llevar`. */
  parNm(rpm: number, gas: number): number {
    if (!this.anda) return 0;
    const g = Math.min(1, Math.max(0, gas));
    return g * enCurva(this.cifras.curva, rpm, 'parNm') - (1 - g) * enCurva(this.cifras.curva, rpm, 'frenoNm');
  }

  empezarPaso(p: PasoMotorPropio): void {
    const { m } = this;
    this.nitroso = p.nitroso;
    this.freno = Math.min(1, Math.max(0, p.freno));
    this.sinCombustible = p.sinCombustible;
    this.gastado = this.llevadoS = 0;
    if (p.sinCombustible) return m.apagar();
    if (m.estado !== 'apagado' || (this.cifras.noEnciende && this.probado)) return;
    this.probado = true;
    m.encender();
  }

  llevar(dtS: number, rpm: number, e: Readonly<EntradaDeMotorVivo>): number {
    const { m, cifras } = this;
    this.gas = e.gas;
    const antes = m.estado;
    const par = m.llevar(dtS, rpm, {
      ...SIN_CARGA,
      gas: e.gas,
      marcha: e.marcha,
      cortaChispa: e.cortaChispa,
      rpmCambio: e.rpmCambio,
      velMs: e.velMs,
      nitroso: e.nitroso || this.nitroso,
      freno: this.freno,
      cambiando: e.cortaChispa || e.rpmCambio !== null,
      suelto: e.marcha === 0,
      irrompible: this.irrompible,
    });
    if (m.estado === 'roto' && antes !== 'roto') this.rotura = { causa: m.causa };
    // De lo que gasta en marcha lenta a lo que gasta a fondo, según la potencia que sale del combustible en este instante.
    if (this.anda) this.gastado += dtS * (cifras.ralentiLh + Math.max(0, cifras.gastoLh - cifras.ralentiLh) * Math.max(0, (m.par * rpm * RAD_S) / Math.max(1, 1000 * cifras.potenciaCombustibleKW)));
    this.llevadoS += dtS;
    return par;
  }

  terminarPaso(): void {
    this.gastoLh = this.llevadoS > 0 ? this.gastado / this.llevadoS : 0;
  }

  /** Los del motor que ya pasaron van antes. */
  anotar(...s: SucesoMotorPropio[]): void {
    this.sucesos.push(...this.m.sacarSucesos(), ...s);
    if (this.sucesos.length > SUCESOS_MAX) this.sucesos.splice(0, this.sucesos.length - SUCESOS_MAX);
  }

  alEngranar(rpm: number): void {
    this.tiron = Math.min(1, rpm / this.rpmCorte / TIRON_ENTERO);
    if (this.anda) this.anotar('engrana');
  }

  alChocar(radS: number): void {
    this.golpeHolgura = Math.min(1, radS / GOLPE_ENTERO_RADS);
    if (this.golpeHolgura > GOLPE_SE_OYE) this.anotar('holgura');
  }

  estado(t: LecturaDeTransmision | null, rpm: number, velMs: number): EstadoMotorPropio {
    const { m } = this;
    const { marcha, haciaMarcha, cambiando, subiendo, rpmCardan } = t ?? SIN_TRANSMISION;
    this.anotar();
    const { sucesos } = this;
    this.sucesos = [];
    const parMaxNm = m.resultado.parMaxNm;
    return {
      pieza: this.pieza,
      estado: m.estado,
      causa: this.causa,
      rpm,
      grados: m.grados,
      gas: this.gas,
      aire: m.aire,
      par: m.par,
      parJunto: m.parJunto,
      parMaxNm,
      carga: this.anda ? Math.min(1, Math.max(0, m.par / Math.max(1, parMaxNm))) : 0,
      chispa: m.chispa,
      cortando: m.cortando,
      bar: m.bar,
      turbo: m.turbo,
      compresor: m.compresor,
      antilag: m.antilag,
      chorro: m.chorro,
      botella: m.botella,
      nitrosoS: m.nitrosoS,
      electrico: m.electrico,
      bateria: m.bateria,
      descanso: m.descanso,
      callada: m.callada,
      flotan: m.flotan,
      dano: m.dano,
      esfuerzo: m.esfuerzo,
      gastoLh: this.gastoLh,
      marcha,
      haciaMarcha,
      cambiando,
      subiendo,
      rpmCardan,
      tiron: this.tiron,
      golpeHolgura: this.golpeHolgura,
      trenRoto: trenRoto(t ?? SIN_TRANSMISION),
      velMs,
      sostiene: 0,
      sucesos,
    };
  }
}
