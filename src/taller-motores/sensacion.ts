// Taller de motores (F21) · lo que el motor hace sentir. De la marcha (vueltas, gas, par, cambios) saca las variables que mueven a la vez el sonido, el temblor del bloque y las
// llamas, y suelta los golpes a su tiempo. Un solo estado para todo: si las vueltas suben, suben para los tres. Puro.
import { deCarter, llevaTurbo, relacionDe, type ConfigMotor } from './modelo';
import { dientes, velocidadCriticaRpm } from './transmision';
import { detonacion, type ResultadoMotor } from './calculo';
import type { LecturaMotor, Suceso } from './motor-vivo';
import { EN_SILENCIO, type EstadoSonido, type GolpeSonido, type TipoGolpe } from './sintesis';

/** Lo que canta la reversa sin carga, de 0 a 1. Supuesto: a oído de muchos carros, que chilla al ir hacia atrás aunque apenas se acelere. */
const REVERSA_CANTA = 0.55;

/** Las manías de este motor, sacadas de sus piezas. */
export interface Rasgos {
  /** Fracción de cilindros que calla el corte de vueltas, y lo rápido que llega a ella (por segundo). */
  corteMax: number;
  corteRapidez: number;
  ladrido: number;
  petardos: number;
  holgura: number;
  acople: number;
  horquilla: number;
  sincro: number;
  dientes: number;
  estres: number;
  cambioS: number;
}

export function rasgosDe(c: ConfigMotor): Rasgos {
  const p = c.combustible === 'diesel' ? 0 : Math.max(c.petardeo / 100, c.llamas ? 0.7 : 0, c.antilag ? 0.85 : 0);
  // Cambios rápidos agarran de golpe; los lentos dejan que los dientes recorran su holgura.
  const lento = Math.min(1, Math.max(0, (c.cambioMs - 60) / 240));
  // Con convertidor la fuerza nunca se corta del todo: el cambio se siente como un empujón.
  const blando = c.acople === 'convertidor' ? 0.5 : 1;
  return {
    corteMax: Math.min(0.95, 0.4 + 0.8 * p),
    corteRapidez: 14 + 20 * p,
    ladrido: 0.45 + 0.75 * p,
    petardos: (c.llamas ? 4 : 3.17) * p,
    holgura: 0.5 + 0.35 * lento,
    acople: (0.85 - 0.2 * lento) * blando,
    horquilla: (0.4 + 0.35 * lento) * blando,
    // Los engranes rectos entran por garras, sin conos que igualen: golpean más.
    sincro: c.engranes === 'rectos' ? 0 : 0.35 + 0.65 * lento,
    dientes: ((c.engranes === 'rectos' ? 1.25 : 0.85) + 0.15 * lento) * blando,
    estres: { serie: 0.6, forjados: 0.45, competicion: 0.3 }[c.internos],
    cambioS: c.cambioMs / 1000,
  };
}

const DIENTES_PINON = 11;

/** Parte de los cilindros que calla un cambio hacia arriba: los demás siguen bombeando, y eso es el grito del cambio. */
const CORTE_CAMBIO = 0.72;
/** Rebotes por segundo contra el limitador, los mismos que da el motor de `motor-vivo.ts`; y lo que se espera sin corte antes de darlo por dejado. */
const REBOTE_HZ = { suelto: 9, conMarcha: 16 };
const TOPE_DURA_S = 0.14;

export class Sensacion {
  estado: EstadoSonido = { ...EN_SILENCIO };
  private cola: { en: number; golpe: GolpeSonido | 'reentra' }[] = [];
  private corte = 0;
  /** Lo que falta para dar por dejado el limitador, en segundos, y la fuerza que llevaba el motor al tocarlo. */
  private enTope = 0;
  private cargaTope = 0;
  private petardeo = 0;
  private reentrada = 0;
  private sinHolgura = 0;
  private giraba = false;
  private semilla = 7;
  /** El escape tarda unos 12 s en calentarse; frío, la gasolina no prende. */
  private calor = 0;
  private esperaPetardo = 0;
  private callaba = false;

  private azar(): number {
    this.semilla = (Math.imul(this.semilla, 1103515245) + 12345) & 0x7fffffff;
    return this.semilla / 0x7fffffff;
  }
  private en(s: number, tipo: TipoGolpe, fuerza: number): void {
    this.cola.push({ en: s, golpe: { tipo, fuerza } });
  }
  /** Pocos y a destiempo: seguidos y parejos sonaban a cremallera. */
  private petardos(cuantos: number, desde: number, cada: number, minimo: number): void {
    let t = desde;
    for (let q = 0; q < cuantos; q++) {
      this.en(t, 'petardo', (minimo + 0.5 * this.azar()) * (q ? 0.55 + 0.4 * this.azar() : 1));
      t += cada * (0.5 + 1.6 * this.azar());
    }
  }

  /** La gasolina que quedó en el escape prende a trozos: un estallido grande de vez en cuando y, pegados a él, varios chicos. Cada uno es el mismo para el oído y para la llama. */
  private crepitar(dt: number, cuanto: number, petardos: number): void {
    if (cuanto < 0.008) {
      this.esperaPetardo = 0;
      return;
    }
    this.esperaPetardo -= dt;
    while (this.esperaPetardo <= 0) {
      const grande = this.azar() ** 2.3;
      this.en(Math.max(0, dt + this.esperaPetardo), 'petardo', Math.min(1.5, (0.3 + 1.45 * grande) * cuanto ** 0.7 * Math.sqrt(petardos / 1.9)));
      // En racimos: cuatro de cada diez llegan pegados al anterior.
      const cada = 1 / ((3 + 26 * cuanto) * Math.max(1, petardos / 1.9));
      this.esperaPetardo += this.azar() < 0.4 ? 0.012 + 0.03 * this.azar() : cada * (0.35 + 2.2 * this.azar() ** 1.6);
    }
  }

  /** Llamar tras cada paso del motor. Devuelve los golpes que tocan ahora. */
  avanzar(dt: number, m: LecturaMotor, c: ConfigMotor, r: ResultadoMotor, sucesos: readonly Suceso[]): GolpeSonido[] {
    const g = rasgosDe(c);
    const vivo = m.estado === 'encendido';
    const gas = vivo ? m.aire : 0;
    const quema = Math.min(1, g.petardos * 2);
    for (const s of sucesos) {
      if (s === 'cambio-sube') {
        this.en(0, 'bufido', 0.45 * (0.55 + 0.45 * gas));
        this.en(g.cambioS * 0.14, 'ladrido', g.ladrido * (0.75 + 0.55 * gas));
        this.petardos(Math.round((1 + 1.1 * g.petardos) * quema), g.cambioS * 0.14 + 0.03, 0.075, 0.55);
        this.petardeo = Math.max(this.petardeo, 0.3 * g.petardos);
      } else if (s === 'cambio-baja') {
        this.en(0, 'ladrido', g.ladrido * 0.85);
        this.petardos(Math.round((1 + 1.6 * g.petardos) * quema), 0.05, 0.085, 0.5);
        this.petardeo = Math.max(this.petardeo, 0.65 * g.petardos);
      }
      if (s === 'cambio-sube' || s === 'cambio-baja') {
        // La caja, en orden: la horquilla saca un engrane y los conos igualan las vueltas. Los dientes entran cuando la marcha lo dice.
        this.en(0, 'horquilla', g.horquilla);
        if (g.cambioS > 0.07) this.en(g.cambioS * 0.25, 'sincro', g.sincro);
        this.cola.push({ en: g.cambioS, golpe: 'reentra' });
      } else if (s === 'mete') {
        this.en(0, 'horquilla', 0.8 * g.horquilla);
        this.en(0.05, 'sincro', 0.25 + 0.5 * g.sincro);
      } else if (s === 'saca') this.en(0, 'horquilla', 0.7 * g.horquilla);
      else if (s === 'engrana') {
        // Entran los dientes y el embrague agarra: cuanto más distintas iban las vueltas, más fuerte.
        this.en(0, 'dientes', g.dientes * Math.min(1.1, 0.42 + 0.33 * gas + 0.4 * m.tiron));
        this.en(0.014, 'acople', g.acople * Math.min(1.1, 0.25 + 0.35 * gas + 0.55 * m.tiron));
      } else if (s === 'holgura') {
        // Los dientes recorren su holgura y chocan del otro lado.
        const f = Math.min(1, 1.3 * m.golpeHolgura) * g.holgura;
        if (f > 0.1 && this.sinHolgura <= 0) {
          this.en(0, 'holgura', f);
          this.sinHolgura = 0.12;
        }
      } else if (s === 'enciende') {
        this.en(0, 'ladrido', 0.7 + 0.5 * g.ladrido * 0.6);
        this.en(0, 'acople', 0.55);
        this.petardos(Math.round(2.1 * g.petardos), 0.035, 0.068, 0.35);
      } else if (s === 'soplo') this.en(0, 'soplo', 0.45 + 0.55 * this.estado.soplo);
      else if (s === 'rompe-tren') {
        // Se parte: un golpe enorme y los pedazos dando vueltas en el cárter.
        this.en(0, 'dientes', 1.7);
        this.en(0, 'acople', 1);
        for (const [t, f] of [[0.05, 1.2], [0.13, 1], [0.18, 0.8], [0.31, 0.9], [0.42, 0.5], [0.61, 0.4], [0.9, 0.25]] as const) this.en(t, t > 0.3 ? 'holgura' : 'dientes', f);
      } else if (s === 'revienta') {
        this.cola = [];
        this.en(0, 'revienta', 1);
      }
    }
    // — Corte —
    if (m.cortando && vivo) this.corte = Math.min(g.corteMax, this.corte + dt * g.corteRapidez);
    else this.corte = Math.max(0, this.corte - dt * g.corteRapidez * 0.7);
    const sube = vivo && c.acople === 'embrague' && m.subiendo;
    // — Contra el limitador: el motor rebota muchas veces por segundo, más seguido con marcha puesta que suelto —
    this.enTope = m.cortando && vivo && gas > 0.2 ? TOPE_DURA_S : Math.max(0, this.enTope - dt);
    const tope = vivo && !sube && this.enTope > 0;
    const carga = vivo ? Math.min(1 + 0.25 * m.chorro, Math.max(0, m.par / Math.max(1, r.parMaxNm))) : 0;
    this.cargaTope = tope ? Math.max(this.cargaTope, carga) : carga;
    // — Gasolina que se quema en el escape al soltar el gas —
    const alto = m.rpm / c.rpmCorte;
    const suelta = vivo && gas < 0.05 && alto > 0.5 ? Math.min(1, (alto - 0.5) / 0.42) : 0;
    // Con anti-lag la mezcla arde en el escape todo el tiempo que está suelto: una ráfaga, no unos cuantos tronidos.
    this.petardeo = Math.max(this.petardeo * 0.92 ** (dt * 240), suelta * 0.5 * Math.min(1, g.petardos / 1.9), 0.85 * m.antilag, m.sostiene > 0 && m.cortando ? 0.5 * Math.min(1, g.petardos / 1.9) : 0);
    const pide = vivo ? Math.min(1, (0.18 + 0.52 * gas + 0.34 * Math.max(0, m.par / Math.max(1, r.parMaxNm))) * (0.35 + 0.65 * Math.min(1, alto / 0.78))) : 0;
    this.calor += (pide - this.calor) * Math.min(1, dt / (pide > this.calor ? 12.3 : 45));
    this.crepitar(dt, this.petardeo * Math.min(1, Math.max(c.llamas || c.antilag ? 0.35 : 0, (this.calor - 0.3) / 0.3)), g.petardos);
    this.reentrada = Math.max(0, this.reentrada - dt * 7);
    if (this.callaba && !m.callada && vivo) {
      // Vuelve la chispa a una estrella giratoria: la mezcla que siguió pasando sin quemarse prende con el primer golpe.
      this.reentrada = 0.8;
      if (this.azar() < 0.6) this.petardos(1, 0.02, 0, 0.35);
    }
    this.callaba = m.callada;
    this.sinHolgura -= dt;
    // — El último giro al apagarse —
    if (this.giraba && m.rpm === 0 && m.estado === 'apagado') {
      this.en(0, 'acople', 0.5);
      this.en(0.01, 'holgura', 0.35);
    }
    this.giraba = m.rpm > 0;
    const salen: GolpeSonido[] = [];
    this.cola = this.cola.filter((x) => {
      // Los petardos se avisan con lo que falta: así caen en su instante y no al compás de los cuadros.
      const falta = x.en;
      if ((x.en -= dt) > 0) return true;
      if (x.golpe === 'reentra') this.reentrada = 1;
      else salen.push(x.golpe.tipo === 'petardo' ? { ...x.golpe, en: Math.max(0, falta) } : x.golpe);
      return false;
    });
    this.estado = {
      rpm: m.rpm,
      grados: m.grados,
      gas,
      carga,
      // El escape no alcanza a cerrarse entre un rebote y otro: la nota sigue abierta. Solo lo que se oye: el que no quema, no calienta.
      cargaOida: this.cargaTope,
      corte: Math.max(sube ? CORTE_CAMBIO : 0, this.corte, vivo && m.callada ? 1 : 0),
      limite: tope ? (m.marcha === 0 ? REBOTE_HZ.suelto : REBOTE_HZ.conMarcha) : 0,
      descanso: vivo ? m.descanso : 0,
      encendido: vivo,
      arrancando: m.estado === 'arrancando',
      petardeo: this.petardeo,
      reentrada: this.reentrada,
      estres: vivo && alto > 0.9 ? Math.min(1, (alto - 0.9) / 0.13) * g.estres : 0,
      flota: vivo ? Math.min(1, Math.max(0, m.rpm / m.flotan - 0.995) / 0.06) : 0,
      soplo: llevaTurbo(c) ? Math.min(1.2, m.turbo / Math.max(0.1, c.presionBar)) : 0,
      compresor: vivo ? m.compresor : 0,
      dientes: m.marcha !== 0 ? dientes(relacionDe(c, (m.cambiando > 0 ? m.haciaMarcha : m.marcha) || m.marcha)).entra : 0,
      pinionHz: (m.velMs / (2 * Math.PI * c.radioRuedaM)) * c.relacionFinal * DIENTES_PINON,
      // La reversa lleva dientes rectos en todas las cajas, aun en las que los demás van inclinados: por eso chilla.
      parCaja: m.marcha !== 0 ? Math.max(m.marcha < 0 ? REVERSA_CANTA * Math.min(1, m.velMs / 2) : 0, Math.min(1, Math.abs(m.parJunto) / Math.max(20, r.parMaxNm))) * (m.cambiando > 0 ? 0.25 : 1) : 0,
      cardanHz: m.rpmCardan / 60,
      latigo: m.trenRoto ? 0 : Math.min(1, Math.max(0, (m.rpmCardan / velocidadCriticaRpm(c) - 0.85) / 0.15)),
      despierta: !vivo ? 0 : c.levaDoble ? (m.rpm >= c.levaCambioRpm ? 1 : 0) : deCarter(c) ? Math.min(1, Math.max(0, m.par / Math.max(1, r.parMaxNm) - 0.55) / 0.3) * gas : 0,
      nitroso: m.chorro,
      electrico: c.electricoKw > 0 ? m.electrico / c.electricoNm : 0,
      detona: vivo ? Math.max(0, detonacion(c, m.bar, c.nitrosoHp * m.chorro)) : 0,
    };
    return salen;
  }
}
