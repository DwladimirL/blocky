// Taller de motores (F21) · el motor vivo, solo: arranca, respira por la mariposa, carga el turbo, corta, recarga su batería y, si se le pide demasiado, se rompe. Sin caja, llantas ni carro: a cada
// paso le dicen a qué vueltas va y qué hace la caja, y responde con su par. `Marcha` le suma la transmisión del taller; un vehículo, la suya. Sin DOM, audio ni three.js.
import { INTERNOS, admiteDescanso, deCarter, despiertos, esGiratoria, esOpuesto, esRotativo, llevaValvulas, type ConfigMotor } from './modelo';
import { golpesPorCiclo } from './encendido';
import { JULIOS_POR_KWH, RINDE, empujaNm, llevaElectrico, parElectricoNm } from './electrico';
import { rpmFlota, sinLevas } from './valvulas';
import { TURNO_S, aguantaPuntaMs, inerciaKgM2, puntaMs } from './giratoria';
import { HP_POR_KW, calcular, compresorBar, compresorPuesto, conFlote, detonacion, empujeBar, parFrenoNm, parNm, presionBar, turboBar, velocidadPistonMs, type ResultadoMotor } from './calculo';

/** Los de la caja y el tren (`cambio-…`, `mete`, `saca`, `engrana`, `holgura`, `rompe-tren`) los da quien los lleve. */
export type Suceso = 'arranque' | 'enciende' | 'apaga' | 'cambio-sube' | 'cambio-baja' | 'mete' | 'saca' | 'engrana' | 'holgura' | 'soplo' | 'revienta' | 'no-enciende' | 'rompe-tren';
export type EstadoMotor = 'apagado' | 'arrancando' | 'encendido' | 'roto';

export const PASO_S = 0.001;

/** Lo que el motor no sabe por sí mismo y hay que decirle en cada paso. */
export interface EntradaMotor {
  /** Pedales, de 0 a 1. El freno solo cuenta para recargar la batería de un híbrido. */
  gas: number;
  freno: number;
  /** ¿Está apretado el botón del óxido nitroso? */
  nitroso: boolean;
  /** 0 es punto muerto; −1, la reversa. */
  marcha: number;
  /** ¿Hay un cambio en curso?, ¿quita la chispa mientras dura?, y las vueltas a las que va a girar con la marcha que entra, si hay que llevarlo hasta ahí con un golpe de gas. */
  cambiando: boolean;
  cortaChispa: boolean;
  rpmCambio: number | null;
  /** Lo que dura el cambio entero, en segundos. */
  cambioS: number;
  /** ¿Gira sin nada conectado? En punto muerto, con el embrague abierto o con la transmisión rota. */
  suelto: boolean;
  velMs: number;
  /** Salida lanzada: las vueltas donde rebota mientras espera. */
  topeRpm: number | null;
  /** Control de tracción: la parte de la fuerza que deja pasar, de 0 a 1. */
  deja: number;
  /** En el banco de pruebas está enchufado: no gasta su batería. */
  enBanco: boolean;
  irrompible: boolean;
}

/** Suelto, parado y sin tocar. */
export const SIN_CARGA: Readonly<EntradaMotor> = { gas: 0, freno: 0, nitroso: false, marcha: 0, cambiando: false, cortaChispa: false, rpmCambio: null, cambioS: 0.1, suelto: true, velMs: 0, topeRpm: null, deja: 1, enBanco: false, irrompible: false };

/** Lo que `Sensacion` lee para mover el sonido, el temblor y las llamas: primero lo del motor, que da `MotorVivo`; después lo de la transmisión, que da quien la lleve. */
export interface LecturaMotor {
  readonly estado: EstadoMotor;
  readonly rpm: number;
  readonly grados: number;
  readonly aire: number;
  readonly par: number;
  readonly parJunto: number;
  readonly electrico: number;
  readonly chorro: number;
  readonly bar: number;
  readonly turbo: number;
  readonly compresor: number;
  readonly antilag: number;
  readonly cortando: boolean;
  readonly callada: boolean;
  readonly descanso: 0 | 1;
  readonly flotan: number;
  readonly marcha: number;
  readonly haciaMarcha: number;
  /** Lo que le falta al cambio en curso, en segundos. */
  readonly cambiando: number;
  readonly subiendo: boolean;
  readonly tiron: number;
  readonly golpeHolgura: number;
  /** Lo que falta para soltar en una salida lanzada, en segundos. */
  readonly sostiene: number;
  readonly velMs: number;
  readonly rpmCardan: number;
  /** La parte rota de la transmisión, si hay. */
  readonly trenRoto: string | null;
}

/** Cuánto se le pide a la parte más castigada. */
export interface Esfuerzo {
  /** 1 es lo que aguanta: por encima se castiga, y si dura, se rompe. */
  readonly uso: number;
  /** Lo que se mide y su límite, en la misma unidad; `null` si no se dice con una cifra (la turbina al rojo, el combustible que detona). */
  readonly cifras: { readonly que: string; readonly valor: number; readonly limite: number; readonly unidad: string } | null;
}

/** Óxido nitroso que se va por segundo por cada 100 hp que suma, en kg. Regla de taller redondeada. */
const NITROSO_KGS = 0.06;
const RAD_S = Math.PI / 30;
const limita = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
/** El anti-lag trabaja desde esta parte del corte, guarda esta parte de la presión y la turbina lo aguanta estos segundos seguidos. Valores del juego. */
const ANTILAG_DESDE = 0.35;
const ANTILAG_GUARDA = 0.72;
const ANTILAG_AGUANTA_S = 12;
/** Parado, la batería se llena sola en estos segundos: aquí es gratis, como la botella. */
const ENCHUFADA_S = 12;

/** La rotura propia de una estrella giratoria: la escena suelta un cilindro entero. */
export const SE_SOLTO = 'Un cilindro se soltó y salió volando: giraba más rápido de lo que aguantan sus tornillos.';

export class MotorVivo {
  estado: EstadoMotor = 'apagado';
  rpm = 0;
  /** Grados girados por el cigüeñal desde que se encendió. Los siguen el dibujo, el temblor y el sonido. */
  grados = 0;
  /** La mariposa, de 0 a 1: sigue al pedal con un retraso corto. */
  aire = 0;
  /** Lo que queda en la botella, de 0 a 1, y lo que está entrando ahora. */
  botella = 1;
  chorro = 0;
  bar = 0;
  /** Vueltas desde las que las válvulas ya no siguen a la leva. */
  flotan = 1e9;
  /** De 0 a 1: a 1 el motor se rompe. */
  dano = 0;
  causa = '';
  cortando = false;
  /** Una estrella giratoria, con la chispa quitada por el interruptor. */
  callada = false;
  private turno = 0;
  /** 1 mientras la mitad de los cilindros descansa: pide que vaya suave un momento, y despiertan todos al pisarlo. */
  descanso: 0 | 1 = 0;
  private suave = 0;
  /** Par que entrega ahora, en N·m. */
  par = 0;
  /** Lo que pone el motor eléctrico, en N·m: negativo cuando frena y recarga. La batería, de 0 a 1, y lo que se ha recuperado desde la última parada, en Wh. */
  electrico = 0;
  bateria = 1;
  recuperadoWh = 0;
  /** Las vueltas de espera de una salida lanzada, y desde cuáles empuja en serio. */
  rpmSalida = 0;
  rpmPatada = 0;
  /** Lo que sopla cada uno ahora, en bar. */
  turbo = 0;
  sopla = 0;
  /** Cuánto agarra el embrague del compresor, y cuánto trabaja el anti-lag, de 0 a 1. */
  compresor = 0;
  antilag = 0;
  /** Lo cerca que está la turbina de deshacerse con el anti-lag: pasado 1, se empieza a romper. */
  rojo = 0;
  private tArranque = 0;
  private espera = 0;
  private gasAntes = 0;
  private sinSoplo = 0;
  private cuelga = 0;
  /** ¿Quitó la chispa el cambio en curso, en el último paso? */
  private corta = false;
  /** De todo lo que gira con el cigüeñal, en kg·m². */
  inercia = 1;
  protected sucesos: Suceso[] = [];
  protected c: ConfigMotor;
  protected r: ResultadoMotor;
  private tabla: { par: Float64Array; bar: Float64Array; turbo: Float64Array; compresor: Float64Array; atm: Float64Array; freno: Float64Array; paso: number; tope: number };

  constructor(c: ConfigMotor) {
    this.c = c;
    this.r = calcular(c);
    this.tabla = this.tabular();
    this.inercia = this.medirInercia();
    this.rpmPatada = this.medirPatada();
    this.rpmSalida = this.medirSalida();
  }

  get resultado(): ResultadoMotor {
    return this.r;
  }

  /** Lo que entrega el motor con su ayuda eléctrica. */
  get parJunto(): number {
    return this.par + this.electrico;
  }

  private medirInercia(): number {
    if (esGiratoria(this.c)) return inerciaKgM2(this.c, this.r.masaKg);
    return 0.02 * this.c.volanteKg + 0.032 * (this.r.cilindradaCm3 / 1000) ** 1.2 + 0.006;
  }

  /** ¿Hay chispa ahora? No la hay apagado, en el corte ni en medio de un cambio hacia arriba. */
  get chispa(): boolean {
    return this.estado === 'encendido' && !this.cortando && !this.corta && !this.callada;
  }

  /** Desde qué vueltas le conviene que el embrague agarre, con el gas que trae: un dos tiempos fuera de su banda no jala, y patina hasta que entra la patada. */
  get rpmAgarre(): number {
    const sale = this.r.rpmRalenti * 1.15;
    return sale + (this.rpmPatada - sale) * Math.min(1, this.aire * 1.1);
  }

  /** Cambia las piezas sin apagarlo: sigue girando con las nuevas. */
  configurar(c: ConfigMotor): ResultadoMotor {
    // El que entra no paga las vueltas del que estaba: un motor lento puesto en lugar de uno rápido no nace roto.
    if (c.rpmCorte !== this.c.rpmCorte) this.rpm = Math.min(this.rpm, c.rpmCorte);
    this.c = c;
    this.r = calcular(c);
    this.tabla = this.tabular();
    this.inercia = this.medirInercia();
    this.rpmPatada = this.medirPatada();
    this.rpmSalida = this.medirSalida();
    if (!this.r.enciende && this.estado === 'encendido') this.apagar();
    // Y al revés: uno rápido puesto en lugar de uno lento no se ahoga porque el otro giraba despacio, ni hereda su interruptor apretado.
    if (!esGiratoria(c)) this.callada = false;
    if (this.estado === 'encendido') this.rpm = Math.max(this.rpm, this.r.rpmRalenti * 0.7);
    return this.r;
  }

  /** Desde dónde empuja en serio: en un dos tiempos de cárter, donde llega a siete décimas de su par; en los demás, desde el ralentí. */
  private medirPatada(): number {
    const { r } = this;
    if (!deCarter(this.c)) return r.rpmRalenti * 1.15;
    return Math.max(r.rpmRalenti * 1.15, 0.94 * (r.curva.find((p) => p.parNm >= 0.7 * r.parMaxNm)?.rpm ?? 0));
  }

  /** Las vueltas de espera de la salida lanzada: las primeras con casi todo el par y casi toda la presión. */
  private medirSalida(): number {
    const { c, r } = this;
    const lleno = Math.max(...r.curva.map((p) => p.presionBar));
    const p = r.curva.find((x) => x.parNm >= 0.85 * r.parMaxNm && x.presionBar >= 0.8 * lleno);
    return Math.round(limita(p?.rpm ?? 0, 0.42 * c.rpmCorte, 0.8 * c.rpmCorte) / 100) * 100;
  }

  /** Las curvas ya calculadas cada 1 % del giro: el paso de 1 ms solo interpola. */
  private tabular() {
    this.flotan = rpmFlota(this.c);
    const n = 100;
    const tope = this.c.rpmCorte * 1.6;
    const paso = tope / n;
    const t = { par: new Float64Array(n + 2), bar: new Float64Array(n + 2), turbo: new Float64Array(n + 2), compresor: new Float64Array(n + 2), atm: new Float64Array(n + 2), freno: new Float64Array(n + 2), paso, tope };
    for (let i = 0; i < n + 2; i++) {
      const rpm = i * paso;
      t.bar[i] = presionBar(this.c, rpm);
      t.turbo[i] = turboBar(this.c, rpm);
      t.compresor[i] = compresorBar(this.c, rpm);
      t.par[i] = conFlote(this.c, rpm, parNm(this.c, rpm, t.bar[i]!));
      t.atm[i] = conFlote(this.c, rpm, parNm(this.c, rpm, 0));
      t.freno[i] = parFrenoNm(this.c, rpm);
    }
    return t;
  }

  private en(v: Float64Array, rpm: number): number {
    const x = Math.min(this.tabla.tope, Math.max(0, rpm)) / this.tabla.paso;
    const i = Math.floor(x);
    return v[i]! + ((v[i + 1] ?? v[i]!) - v[i]!) * (x - i);
  }

  /** Con el motor de arranque: tarda casi un segundo. */
  encender(): void {
    if (this.estado !== 'apagado') return;
    this.estado = 'arrancando';
    this.tArranque = 0;
    this.sucesos.push('arranque');
  }

  /** Ya girando en ralentí, sin esperar al motor de arranque. Devuelve si pudo encender. */
  encenderYa(): boolean {
    if (this.estado !== 'apagado' || !this.r.enciende) return false;
    this.estado = 'encendido';
    this.rpm = this.r.rpmRalenti;
    return true;
  }

  apagar(): void {
    if (this.estado !== 'encendido' && this.estado !== 'arrancando') return;
    this.estado = 'apagado';
    this.sucesos.push('apaga');
  }

  /** Como nuevo y apagado, con la botella y la batería llenas. */
  repararMotor(): void {
    this.botella = 1;
    this.bateria = 1;
    this.dano = 0;
    this.rojo = 0;
    this.causa = '';
    this.estado = 'apagado';
    this.rpm = 0;
  }

  sacarSucesos(): Suceso[] {
    const s = this.sucesos;
    this.sucesos = [];
    return s;
  }

  /**
   * Para quien ya lleva la cuenta de las vueltas, como la transmisión de un vehículo: le dice a cuántas va y recibe el par medio de ese rato, en N·m y con la ayuda eléctrica. Quien llama suma ese par a
   * su inercia; aquí no se integra nada. Mientras arranca, devuelve el par del motor de arranque.
   */
  llevar(dtS: number, rpm: number, e: Readonly<EntradaMotor>): number {
    if (!(dtS > 0)) return this.parJunto;
    const pasos = Math.max(1, Math.round(dtS / PASO_S));
    const dt = dtS / pasos;
    let suma = 0;
    for (let i = 0; i < pasos; i++) {
      this.rpm = rpm;
      suma += this.empujar(dt, e) + ((this.rpm - rpm) * RAD_S * this.inercia) / dt;
      this.rpm = rpm;
      this.desgastar(dt, e.irrompible);
    }
    return suma / pasos;
  }

  /** Lo que cambian sus vueltas con ese par neto: el que da menos el que le quitan. */
  protected girar(dt: number, netoNm: number): void {
    this.rpm = Math.max(0, this.rpm + ((netoNm / this.inercia) * dt * 30) / Math.PI);
  }

  /** Un paso del motor a las vueltas que trae: mueve todo lo suyo y devuelve su par, en N·m y con la ayuda eléctrica. No cambia las vueltas, salvo mientras arranca. */
  protected empujar(dt: number, e: Readonly<EntradaMotor>): number {
    this.grados += this.rpm * 6 * dt;
    const { c, r } = this;
    const pedal = e.gas;
    // La mariposa abre en unas décimas y al soltar cierra un poco más despacio: por eso el par no se corta de golpe.
    const giratoria = esGiratoria(c);
    if (giratoria) this.interruptor(dt, pedal);
    const traga = giratoria ? (this.estado === 'encendido' && !this.callada ? 1 : 0) : pedal;
    this.aire += (traga - this.aire) * Math.min(1, dt / (giratoria ? 0.015 : traga > this.aire ? 0.035 : 0.06));
    if (Math.abs(traga - this.aire) < 0.002) this.aire = traga;
    const gas = this.aire;
    /** Lo que pide el pie: con el interruptor no es lo mismo que lo que traga. */
    const pide = giratoria ? pedal : gas;
    const vivo = this.estado === 'encendido';
    let par = 0;
    // — Vueltas propias del motor —
    if (this.estado === 'arrancando') {
      this.tArranque += dt;
      // El motor de arranque se atora en cada compresión y se suelta tras ella.
      const mudo = llevaElectrico(c);
      const objetivo = mudo ? r.rpmRalenti : 230 + 55 * Math.sin((this.grados * golpesPorCiclo(this.c) * Math.PI) / 360);
      this.rpm += (objetivo - this.rpm) * Math.min(1, dt * 14);
      // El eléctrico lo lleva de un tirón, y callado, hasta las vueltas de ralentí.
      if (this.tArranque > (mudo ? 0.3 : 0.75)) {
        if (r.enciende) {
          this.estado = 'encendido';
          this.rpm = Math.max(this.rpm, r.rpmRalenti * 0.7);
          this.espera = 0.35;
          this.sucesos.push('enciende');
        } else if (this.tArranque > 1.8) {
          this.estado = 'apagado';
          this.sucesos.push('no-enciende');
        }
      }
      return 0;
    }
    // En la salida lanzada el corte baja a las vueltas de espera, y ahí rebota.
    const espera = e.topeRpm !== null;
    const tope = e.topeRpm ?? c.rpmCorte;
    const conTope = c.limitador || espera;
    if (this.cortando) this.cortando = this.rpm > tope * this.suelta(e.marcha);
    else if (this.rpm > tope && conTope) this.cortando = true;
    if (!conTope) this.cortando = false;
    this.corta = e.cortaChispa;
    const chispa = vivo && !this.cortando && !this.corta && !this.callada;
    // — Compresor: atado al motor, responde con él. Turbo: tarda en cargar y se vacía al soltar —
    const abierto = vivo ? Math.min(1, gas * 1.15) : 0;
    const despierto = vivo && c.antilag && (gas < 0.3 || e.cambiando || espera) && this.rpm > ANTILAG_DESDE * c.rpmCorte;
    this.antilag += ((despierto ? 1 : 0) - this.antilag) * Math.min(1, dt / 0.05);
    if (this.antilag < 0.002) this.antilag = 0;
    // La turbina aguanta un rato al rojo; después se empieza a deshacer.
    this.rojo = Math.max(0, this.rojo + (this.antilag > 0.5 ? dt / ANTILAG_AGUANTA_S : -dt / 14));
    let meta = this.en(this.tabla.turbo, this.rpm) * abierto;
    if (despierto) meta = Math.max(meta, ANTILAG_GUARDA * this.en(this.tabla.turbo, Math.max(this.rpm, 0.75 * c.rpmCorte)));
    this.turbo += (meta - this.turbo) * Math.min(1, dt / (meta > this.turbo ? 0.12 + 0.55 * (c.turboTamano / 100) : 0.18));
    this.sopla += (this.en(this.tabla.compresor, this.rpm) * abierto - this.sopla) * Math.min(1, dt / 0.04);
    this.sinSoplo = Math.max(0, this.sinSoplo - dt);
    // Con anti-lag la válvula no abre: el aire sigue pasando y se quema en el escape.
    if (!c.antilag && this.sinSoplo === 0 && this.gasAntes > 0.5 && this.turbo > 0.25 && (gas < 0.3 || e.cambiando)) {
      this.sinSoplo = 0.4;
      this.sucesos.push('soplo');
    }
    if (Math.abs(gas - this.gasAntes) > 0.02) this.gasAntes += Math.sign(gas - this.gasAntes) * dt * 12;
    else this.gasAntes = gas;
    this.bar = Math.max(this.turbo, this.sopla);
    if (this.bar < 0.002) this.bar = this.turbo = this.sopla = 0;
    this.compresor = compresorPuesto(this.en(this.tabla.compresor, this.rpm), this.turbo);
    // Una vez dormidos aguantan un poco más de gas: si no, irían y vendrían a cada rato.
    const suave = vivo && c.descansa && admiteDescanso(c) && despiertos(c) > 1 && gas < (this.descanso ? 0.4 : 0.3) && !e.cambiando && !espera && this.rpm > r.rpmRalenti * 1.35 && this.rpm < 0.62 * c.rpmCorte;
    this.suave = suave ? this.suave + dt : 0;
    this.descanso = this.suave > 0.35 ? 1 : 0;
    if (vivo) {
      const lleno = this.en(this.tabla.bar, this.rpm);
      const atm = this.en(this.tabla.atm, this.rpm);
      const conTurbo = lleno > 0.01 ? atm + (this.en(this.tabla.par, this.rpm) - atm) * Math.min(1, this.bar / lleno) : atm;
      // El anti-lag deja la mariposa entreabierta y los que descansan no bombean aire: el motor frena menos.
      const freno = this.en(this.tabla.freno, this.rpm) * (1 - 0.35 * this.antilag) * (1 - 0.25 * this.descanso);
      // En ralentí, el control mete justo el gas que hace falta; al encender, un poco de más (el salto de vueltas del arranque).
      this.espera = Math.max(0, this.espera - dt);
      // Al volver de arriba se queda un momento alto y se asienta.
      if (gas > 0.08) this.cuelga = 1;
      else if (this.rpm < r.rpmRalenti * 2.2) this.cuelga = Math.max(0, this.cuelga - dt / 1.1);
      const objetivo = r.rpmRalenti * (this.espera > 0 ? 1.9 : 1 + 0.2 * this.cuelga);
      const sostiene = Math.min(1, Math.max(0, (objetivo - this.rpm) / (0.12 * r.rpmRalenti) + 0.5));
      if (chispa) {
        const g = gas ** 0.85;
        par = (conTurbo + freno) * g - freno;
        const minimo = Math.min(conTurbo * 0.6, freno * 2.4) * sostiene - freno;
        par = Math.max(par, minimo);
      } else par = -freno;
      if (e.rpmCambio !== null) {
        // Bajar de marcha (o meterla rodando): golpe de gas hasta las vueltas de la marcha nueva.
        const falta = limita(e.rpmCambio, r.rpmRalenti, c.rpmCorte * 0.98) - this.rpm;
        if (falta > 0) par = Math.min(Math.max(par, (falta * this.inercia * RAD_S) / (0.22 * e.cambioS)), conTurbo);
      }
      if (par > 0) par *= e.deja;
    } else if (this.rpm > 0) {
      // Al pararse, cada compresión lo frena a tirones: renquea el último medio giro.
      const renquea = this.rpm < 420 ? 1 + 1.6 * Math.abs(Math.sin((this.grados * golpesPorCiclo(c) * Math.PI) / 1440)) : 1;
      par = -(this.en(this.tabla.freno, this.rpm) + 3) * renquea;
    }
    // — Óxido nitroso: solo entra a fondo, ya girando y con botella —
    const abre = e.nitroso && c.nitrosoHp > 0 && chispa && gas > 0.6 && this.botella > 0 && this.rpm > c.rpmCorte * 0.3;
    this.chorro += ((abre ? 1 : 0) - this.chorro) * Math.min(1, dt / 0.04);
    if (this.chorro < 0.002) this.chorro = 0;
    if (abre) this.botella = Math.max(0, this.botella - (dt * NITROSO_KGS * c.nitrosoHp) / 100 / c.botellaKg);
    else if (!e.nitroso) this.botella = Math.min(1, this.botella + dt / 6); // Se rellena sola al soltarlo: aquí es gratis.
    if (this.chorro > 0 && chispa) par += (this.chorro * (c.nitrosoHp / HP_POR_KW) * 30000) / Math.PI / Math.max(500, this.rpm);
    this.par = par;
    if (llevaElectrico(c)) par += this.ayudar(dt, vivo && !espera ? pide : -1, e);
    else this.electrico = 0;
    return par;
  }

  /**
   * Hasta qué fracción del corte caen las vueltas antes de volver la chispa. Con marcha, apenas; en punto muerto rebota unas ocho veces por segundo, siempre dentro del rojo.
   */
  private suelta(marcha: number): number {
    if (marcha !== 0) return 0.978;
    return this.c.combustible === 'diesel' ? 0.97 : 0.975 - 0.03 * (this.c.petardeo / 100);
  }

  /** Una estrella giratoria siempre traga igual: va a fondo o sin chispa. El pedal dice qué parte del tiempo la lleva; suelto, la quita y la pone para sostener el ralentí. */
  private interruptor(dt: number, pedal: number): void {
    const { rpm } = this;
    const { rpmRalenti } = this.r;
    this.turno = (this.turno + dt / TURNO_S) % 1;
    if (this.estado !== 'encendido' || pedal > 0.97) this.callada = false;
    else if (pedal < 0.04) this.callada = rpm > rpmRalenti * (this.callada ? 0.95 : 1.4);
    else this.callada = this.turno > 0.15 + 0.85 * pedal && rpm > rpmRalenti;
  }

  /** El motor eléctrico en este milisegundo. `gas` menor que 0: ni empuja ni frena. Devuelve su par. */
  private ayudar(dt: number, gas: number, e: Readonly<EntradaMotor>): number {
    const { c, r } = this;
    let meta = 0;
    if (gas > 0.05 && !this.cortando && (e.enBanco || !e.suelto)) {
      // Casi vacía, afloja poco a poco.
      meta = empujaNm(c, this.rpm, gas, this.par, r.parMaxNm) * e.deja * Math.min(1, this.bateria / 0.03);
    } else if (gas >= 0 && gas <= 0.05 && !e.suelto && this.bateria < 1) {
      // Suelta el gas y frena el carro a través de la caja. Cerca del ralentí se retira para no ahogar el motor.
      const fuerza = c.recupera / 100;
      meta = -parElectricoNm(c, this.rpm) * (fuerza + (1 - fuerza) * e.freno) * limita((this.rpm / r.rpmRalenti - 1.25) / 0.5, 0, 1);
    }
    this.electrico += (meta - this.electrico) * Math.min(1, dt / 0.03);
    if (Math.abs(this.electrico) < 0.05) this.electrico = 0;
    const julios = this.electrico * this.rpm * RAD_S * dt;
    const parado = e.velMs < 0.5;
    if (parado) this.recuperadoWh = 0;
    // En el banco está enchufado: no se gasta.
    if (!e.enBanco) {
      if (parado && e.gas < 0.05) this.bateria += dt / ENCHUFADA_S;
      const sale = julios > 0 ? julios / RINDE : julios * RINDE;
      this.bateria = limita(this.bateria - sale / (c.bateriaKwh * JULIOS_POR_KWH), 0, 1);
      this.recuperadoWh -= Math.min(0, sale) / 3600;
    }
    return this.electrico;
  }

  /** Los segundos de óxido nitroso que quedan con el botón apretado; `null` si no lleva. */
  get nitrosoS(): number | null {
    const { c } = this;
    return c.nitrosoHp > 0 ? (this.botella * c.botellaKg * 100) / (NITROSO_KGS * c.nitrosoHp) : null;
  }

  private rompio: Esfuerzo | null = null;
  /** Lo que más se le exige ahora; roto, lo que lo rompió; apagado, `null`. */
  get esfuerzo(): Esfuerzo | null {
    if (this.estado === 'roto') return this.rompio;
    return this.estado === 'encendido' ? this.exige() : null;
  }
  /** Las mismas partes que castiga `desgastar`, cada una contra el límite que dicen los paneles («Aguanta 7611 rpm»). El castigo empieza un 2 % más arriba. */
  private exige(): Esfuerzo {
    const { c, rpm } = this;
    const piezas = INTERNOS[c.internos];
    const vueltas = (limite: number): Esfuerzo => ({ uso: rpm / limite, cifras: { que: 'vueltas', valor: rpm, limite, unidad: 'rpm' } });
    const empuje = empujeBar(c, Math.max(0, this.par), this.r.cilindradaCm3);
    const aguanta = piezas.empujeBar;
    const l: Esfuerzo[] = [
      vueltas(this.flotan),
      // Todo lo que crece con las vueltas se dice en vueltas.
      vueltas((piezas.pistonMs * 1000) / velocidadPistonMs(c, 1000)),
      { uso: empuje / aguanta, cifras: { que: 'empuje en los pistones', valor: empuje, limite: aguanta, unidad: 'bar' } },
      { uso: this.rojo, cifras: null },
      { uso: this.aire > 0.6 ? Math.max(0, detonacion(c, this.bar, c.nitrosoHp * this.chorro)) / 2.5 : 0, cifras: null },
    ];
    // La punta de la estrella crece con las vueltas, así que basta mirarla a 1000.
    if (esGiratoria(c)) l.push(vueltas((aguantaPuntaMs(c) * 1000) / puntaMs(c, 1000)));
    return l.reduce((a, b) => (b.uso > a.uso ? b : a));
  }

  /** Cada pieza contra lo que aguanta. Pasada de su límite se castiga; si dura, se rompe. Devuelve si acaba de romperse. */
  protected desgastar(dt: number, irrompible: boolean): boolean {
    if (this.estado !== 'encendido') return false;
    const { c } = this;
    const piezas = INTERNOS[c.internos];
    const piston = velocidadPistonMs(c, this.rpm) / piezas.pistonMs - 1.02;
    const empuje = empujeBar(c, Math.max(0, this.par), this.r.cilindradaCm3) / piezas.empujeBar - 1.02;
    const de = this.aire > 0.6 ? detonacion(c, this.bar, c.nitrosoHp * this.chorro) - 2.5 : 0;
    const flota = this.rpm / this.flotan - 1;
    const punta = esGiratoria(c) ? puntaMs(c, this.rpm) / aguantaPuntaMs(c) - 1.02 : 0;
    const penas = [
      flota > 0 ? 0.08 + flota * 3 : 0,
      piston > 0 ? 0.15 + piston * 6 : 0,
      empuje > 0 ? 0.12 + empuje * 2.5 : 0,
      punta > 0 ? 0.2 + punta * 6 : 0,
      this.rojo > 1 ? 0.22 : 0,
      de > 0 ? 0.05 + de * 0.06 : 0,
    ];
    let peor = 0;
    for (let i = 1; i < penas.length; i++) if (penas[i]! > penas[peor]!) peor = i;
    const pena = penas[peor]!;
    this.dano = Math.max(0, Math.min(irrompible ? 0.99 : 1, this.dano + (pena > 0 ? pena : -0.08) * dt));
    if (this.dano < 1) return false;
    this.rompio = this.exige();
    this.estado = 'roto';
    this.causa = this.porQue(peor);
    this.sucesos.push('revienta');
    return true;
  }

  /** En el orden de las penas de `desgastar`. */
  private porQue(pena: number): string {
    const { c } = this;
    const rotor = esRotativo(c);
    return [
      rotor ? 'Los sellos del rotor saltaron: a esas vueltas ya no se pegan a la carcasa. Sube el corte o vuelve a poner el limitador.' : llevaValvulas(c) ? `Las válvulas flotaron: a esas vueltas ${sinLevas(c) ? 'los actuadores no alcanzan' : 'el resorte no alcanza'} a cerrarlas y un pistón les pegó. ${this.flotan < c.rpmCorte ? (sinLevas(c) ? 'Ponlas de titanio o más chicas.' : 'Resortes más fuertes o válvulas de titanio.') : 'Sube el corte o vuelve a poner el limitador.'}` : 'El pistón se pegó al cilindro: a esas vueltas la mezcla ya no alcanza a aceitarlo. Sube el corte o vuelve a poner el limitador.',
      rotor ? 'Un sello del rotor se partió: giró más rápido de lo que aguantan las piezas.' : 'Una biela se partió: giró más rápido de lo que aguantan las piezas.',
      rotor ? 'La carcasa se rajó: demasiado empuje para estas piezas.' : esOpuesto(c) ? 'El cilindro se rajó por el medio: demasiado empuje para estas piezas.' : 'La culata voló: demasiado empuje para estas piezas.',
      SE_SOLTO,
      'La turbina se deshizo: el anti-lag la tuvo al rojo demasiado tiempo. Dale gas de vez en cuando para que se enfríe.',
      rotor ? 'El combustible detonaba y arrancó los sellos del rotor.' : 'Un pistón se fundió: el combustible detonaba.',
    ][pena]!;
  }
}
