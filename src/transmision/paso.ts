// Nodo `transmision-armada` (F19, D-172, D-176, D-180, D-181): la fuerza de un motor, por su acople, su caja, su cardán y sus diferenciales, hasta cada rueda. En cada paso de la física
// hace `PASOS_TRANSMISION` pasos de cerca de 1 ms con las piezas de F21 y devuelve el par promedio. No sabe del vehículo: le dicen a qué velocidad pasa el suelo bajo cada rueda. Puro.
import type { Uid } from '../contratos/comunes';
import type { LecturaDeTransmision, MotorVivoPropio } from '../motor-propio/puerto';
import type { ArbolGiro, EntradaTransmision, FaltaGiro, MotorDeTransmision, NodoGiro, PapelTransmision, PasoTransmision, RoturaTransmision, TelemetriaTransmision, TransmisionEnPrueba, UsoPieza } from '../contratos/transmision';
import { faltaGiro, marchaValida, MODO_MARCHA_INICIAL, NEUTRO, nodosDeGiro, PASOS_TRANSMISION, REVERSA, ROMPE_TRAS_S } from '../contratos/transmision';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { EFICIENCIA_CARDAN, EFICIENCIA_DIFERENCIAL, eficienciaCaja, parCajaNm, parCardanNm, parDiferencialNm, parEmbragueNm, velocidadCriticaRpm } from '../taller-motores/transmision';
import { EjesTren, semiejesNmRad } from '../taller-motores/tren-motriz';
import { masaKg, type BuscarDef } from '../vehiculo/geometria';
import { medidasDeTransmision, type ConfigArmada } from './medidas';
import { DiferencialEnGiro, RuedaMotriz, type CargaEnPieza } from './reparto';

const A_RPM = 30 / Math.PI;
/** Lo que tarda el embrague en apretar del todo tras un cambio, en s. */
const APRIETA_S = 0.15;
/** Lo que tarda el convertidor en trabarse, en s. */
const TRABA_S = 0.3;
/** Una marcha que dejaría al motor pasado de su corte por más que esto no entra: espera. */
const PASA_DEL_CORTE = 1.1;
/** Más despacio que esto va casi parado y puede entrar la reversa, en m/s. */
const PARADO_MS = 1;
/** Parte de su agarre que usa una rueda frenada a fondo. */
const FRENO_SIN_TRABAR = 0.95;
/** Con menos gas que esto, el pedal va suelto. */
const SIN_GAS = 0.02;
/** F24: la holgura que se recorre más rápido que esto, en rad/s, da un golpe entero; menos de esta parte de él no se oye. Las del taller de motores. */
const GOLPE_ENTERO_RADS = 45;
const GOLPE_SE_OYE = 0.08;
/** F24: la diferencia de vueltas que da un tirón entero al entrar una marcha, como parte del corte. La del taller de motores. */
const TIRON_ENTERO = 0.35;

/** F24: el motor propio que lleva la cuenta de lo suyo, o null si es uno de los de siempre. */
const propioDe = (m: MotorDeTransmision): MotorVivoPropio | null => ('anotar' in m ? (m as MotorVivoPropio) : null);

const entre01 = (x: number): number => Math.min(1, Math.max(0, x));

/** El giro propio de un motor: con su ralentí, que lo sostiene cuando nada más lo mueve. */
export class GiroMotor {
  /** En rad/s. */
  w: number;
  /** F24: lo que un motor vivo necesita saber además del gas. Lo pone la transmisión; uno suelto va en punto muerto. */
  readonly vivo = { marcha: 0, velMs: 0, cortaChispa: false, rpmCambio: null as number | null };

  /** Uno vivo empieza parado: lo sube su arranque. */
  constructor(readonly motor: MotorDeTransmision) {
    this.w = motor.llevar ? 0 : motor.ralentiRpm / A_RPM;
  }
  get rpm(): number {
    return this.w * A_RPM;
  }
  /** El par que da con ese gas, más el que mete solo para no apagarse. Uno vivo avanza `dt` segundos: se llama una vez por paso. */
  parNm(dt: number, gas: number): number {
    const { motor, rpm } = this;
    if (motor.llevar) return motor.llevar(dt, rpm, { gas, nitroso: false, ...this.vivo });
    const sostiene = motor.ralentiRpm > 0 ? entre01(0.09 + (5 * (motor.ralentiRpm - rpm)) / motor.ralentiRpm) : 0;
    const par = motor.parNm(rpm, Math.max(gas, sostiene));
    return rpm >= motor.rpmCorte ? Math.min(0, par) : par;
  }
  girar(dt: number, netoNm: number): void {
    this.w = Math.max(0, this.w + (netoNm / this.motor.inerciaKgM2) * dt);
  }
  /** Un paso sin nada conectado. */
  suelto(dt: number, gas: number): number {
    const par = this.parNm(dt, gas);
    this.girar(dt, par);
    return par;
  }
}

/** Una transmisión completa durante una prueba. Empieza parada, en neutro y con el motor en ralentí. */
export class TransmisionArmada implements TransmisionEnPrueba {
  readonly giro: GiroMotor;
  /** Las de la caja, sin la reversa. */
  readonly marchas: readonly number[];
  readonly relacionReversa: number;
  /** El par que dio el motor en el último paso, en N·m, promediado. */
  parMotorNm = 0;
  private readonly t: ConfigArmada;
  private readonly ejes = new EjesTren();
  private readonly tren: DiferencialEnGiro;
  private readonly ruedas: RuedaMotriz[];
  private readonly cargas: CargaEnPieza[] = [];
  private readonly camino: NodoGiro[];
  private readonly irrompible: boolean;
  private readonly conCardan: boolean;
  /** Qué parte del par de la primera corona le toca a cada rueda, con lo que multiplican los diferenciales de más abajo. */
  private readonly parteDeRueda: number[];
  private gas = 0;
  private parEjeMedioNm = 0;
  private puesta = NEUTRO;
  private cambio: { de: number; a: number } | null = null;
  private restaCambioS = 0;
  private aprieta = 0;
  private traba = 0;
  private empezo = false;
  private pasadaS = new Map<Uid, number>();
  private rotas: RoturaTransmision[] = [];
  private falta: FaltaGiro | null = null;
  private readonly propio: MotorVivoPropio | null;
  private tiron = 0;
  private golpeHolgura = 0;

  constructor(readonly arbol: ArbolGiro, grafo: GrafoVehiculo, def: BuscarDef, motor: MotorDeTransmision) {
    const medidas = medidasDeTransmision(arbol, grafo, def);
    const nodos = nodosDeGiro(arbol.raiz);
    this.camino = nodos.filter((n) => n.papel !== 'motor' && n.papel !== 'rueda');
    const caja = nodos.find((n) => n.papel === 'caja')!;
    const sigue = caja.salidas[0]!;
    this.t = medidas.get(caja.pieza)!;
    this.marchas = this.t.marchas;
    this.relacionReversa = this.t.reversa;
    this.conCardan = sigue.papel === 'cardan';
    this.irrompible = grafo.irrompible === true;
    this.giro = new GiroMotor(motor);
    this.propio = propioDe(motor);
    const deUid = new Map(arbol.ruedas.map((u) => [u, new RuedaMotriz()]));
    this.ruedas = [...deUid.values()];
    this.tren = new DiferencialEnGiro(sigue, this.t, medidas, (u) => deUid.get(u)!, this.cargas);
    const partes = new Map<Uid, number>();
    const partir = (n: NodoGiro, parte: number, primero: boolean): void => {
      if (n.papel === 'rueda') partes.set(n.pieza, parte);
      else if (n.papel === 'diferencial') for (const s of n.salidas) partir(s, (parte * (primero ? 1 : medidas.get(n.pieza)!.relacionFinal * EFICIENCIA_DIFERENCIAL)) / n.salidas.length, false);
      else for (const s of n.salidas) partir(s, parte * (primero ? 1 : EFICIENCIA_CARDAN), primero);
    };
    partir(sigue, 1, true);
    this.parteDeRueda = arbol.ruedas.map((u) => partes.get(u) ?? 0);
    const masa = grafo.piezas.reduce((s, p) => s + (def(p.tipo) ? masaKg(def(p.tipo)!, p) : 0), 0);
    // Sin cardán, la caja va pegada al diferencial: el eje que se tuerce es el más corto que admite F21.
    this.ejes.configurar(this.conCardan ? this.t : { ...this.t, cardanLargoM: 0.2 }, semiejesNmRad(masa, this.ruedas[0]!.llanta.radioM));
  }

  /** Vueltas del motor por cada vuelta de la corona en esa marcha; negativa en reversa, 0 en neutro. */
  private relacion(marcha: number): number {
    return (marcha === NEUTRO ? 0 : marcha === REVERSA ? -this.relacionReversa : (this.marchas[marcha - 1] ?? 0)) * this.t.relacionFinal;
  }
  /** Las vueltas a las que iría el motor en esa marcha con las ruedas rodando sin patinar; negativas si va hacia el otro lado. */
  rpmRodando(marcha: number): number {
    return this.tren.coronaRodando * this.relacion(marcha) * A_RPM;
  }
  get marchaPuesta(): number {
    return this.puesta;
  }
  get cambiando(): boolean {
    return this.cambio !== null;
  }
  get entera(): boolean {
    return this.falta === null;
  }
  /** ¿Gira esa rueda más rápido de lo que agarra? En el orden de `arbol.ruedas`. */
  patinaRueda(i: number): boolean {
    return this.ruedas[i]!.llanta.patina;
  }

  /**
   * El par que el motor le pide a esa rueda con la marcha puesta, en N·m, agarre o no: el de su curva a estas vueltas (en el corte, el que da justo antes), o el que ya pasa por el eje si es
   * más (un convertidor lo multiplica). Con la rueda patinando es más que el que llega al suelo. Solo para decirlo: no mueve nada.
   */
  pideEnRuedaNm(i: number): number {
    if (!this.entera || this.cambio) return 0;
    const { motor, rpm } = this.giro;
    const delMotor = motor.parNm(Math.min(rpm, 0.97 * motor.rpmCorte), this.gas);
    const enEje = Math.max(this.parEjeMedioNm, this.t.acople === 'embrague' ? Math.min(delMotor, parEmbragueNm(this.t)) : delMotor);
    return enEje * Math.abs(this.relacion(this.puesta)) * eficienciaCaja(this.t) * EFICIENCIA_DIFERENCIAL * (this.conCardan ? EFICIENCIA_CARDAN : 1) * this.parteDeRueda[i]!;
  }

  /** Algo de afuera cortó el camino en esa pieza (un golpe la soltó): no pasa más fuerza. */
  cortar(pieza: Uid): void {
    if (this.falta) return;
    this.falta = faltaGiro('rota', pieza);
    this.propio?.anotar('rompe-tren');
  }

  /** F24: lo que el motor propio cuenta de su transmisión, para el sonido y el dibujo. */
  get lectura(): LecturaDeTransmision {
    const cardan = this.cargas.find((c) => c.papel === 'cardan');
    const rota = this.rotas[0];
    const papel = this.falta?.codigo === 'rota' ? this.camino.find((n) => n.pieza === this.falta!.pieza)?.papel : undefined;
    const roto = papel === 'acople' ? 'embrague' : papel === 'cardan' ? (rota?.unidad === 'rpm' ? 'latigo' : 'cardan') : papel === 'caja' || papel === 'diferencial' ? papel : null;
    return {
      marcha: this.puesta,
      haciaMarcha: this.cambio ? this.cambio.a : this.puesta,
      cambiando: this.cambio ? Math.max(0, this.restaCambioS) : 0,
      subiendo: this.sube,
      tiron: this.tiron,
      golpeHolgura: this.golpeHolgura,
      rpmCardan: Math.abs(cardan ? cardan.giro : this.tren.corona * this.t.relacionFinal) * A_RPM,
      trenRoto: roto,
    };
  }
  /** ¿Va el cambio en curso hacia una marcha más larga? */
  private get sube(): boolean {
    return this.cambio !== null && this.cambio.de !== NEUTRO && this.cambio.a > this.cambio.de;
  }

  /** ¿Se puede meter esa marcha ahora? Ninguna que pase al motor de su corte, y la reversa solo casi parado. */
  private entra(marcha: number): boolean {
    if (marcha === NEUTRO) return true;
    const rpm = this.rpmRodando(marcha);
    if (rpm > PASA_DEL_CORTE * this.giro.motor.rpmCorte) return false;
    const radio = this.ruedas[0]!.llanta.radioM;
    return marcha !== REVERSA || Math.abs(this.tren.coronaRodando) * radio < PARADO_MS;
  }

  paso(e: EntradaTransmision): PasoTransmision {
    const dt = e.dtS / PASOS_TRANSMISION;
    this.ruedas.forEach((r, i) => {
      const x = e.ruedas[i]!;
      r.llanta.configurar(x);
      r.velMs = x.sueloMs;
      r.topeN = Math.max(0, x.cargaN * x.agarreMu);
      // Rodando, el freno aprieta hasta justo antes de trabar la rueda, como el de siempre; casi parado, todo lo que se le pide.
      r.frenoNm = Math.abs(x.sueloMs) > PARADO_MS ? Math.min(x.frenoNm, FRENO_SIN_TRABAR * r.topeN * x.radioM) : x.frenoNm;
      r.sumaFuerzaN = 0;
      if (!this.empezo) r.llanta.rodar(x.sueloMs);
    });
    this.empezo = true;
    for (const c of this.cargas) c.sumaParNm = 0;
    if (!this.cambio && marchaValida(e.marcha.pedida, this.marchas.length) && e.marcha.pedida !== this.puesta && this.entera && this.entra(e.marcha.pedida)) {
      this.cambio = { de: this.puesta, a: e.marcha.pedida };
      this.restaCambioS = this.t.cambioMs / 1000;
      if (this.propio?.anda) this.propio.anotar(this.cambio.a === NEUTRO ? 'saca' : this.cambio.de === NEUTRO ? 'mete' : this.sube ? 'cambio-sube' : 'cambio-baja');
    }
    const avanceMs = e.ruedas.length ? e.ruedas.reduce((s, x) => s + x.sueloMs, 0) / e.ruedas.length : 0;

    const gas = (this.gas = entre01(e.gas));
    let sumaMotor = 0;
    let sumaAcople = 0;
    let sumaEje = 0;
    for (let i = 0; i < PASOS_TRANSMISION; i++) {
      if (this.propio) this.contarAlMotor(avanceMs);
      if (!this.entera) {
        sumaMotor += this.giro.suelto(dt, gas);
        this.tren.repartir(dt, 0);
        continue;
      }
      if (this.cambio) {
        sumaMotor += this.pasoCambiando(dt, gas);
        this.tren.repartir(dt, 0);
        continue;
      }
      const par = this.giro.parNm(dt, gas);
      const agarre = this.acople(dt, gas);
      const quita = this.ejes.paso(dt, this.giro.w, par, this.giro.motor.inerciaKgM2, agarre, this.tren.corona, this.tren.inerciaCorona);
      this.giro.girar(dt, par - quita);
      const { parEjeNm } = this.ejes;
      const eficiencia = eficienciaCaja(this.t) * EFICIENCIA_DIFERENCIAL * (this.conCardan ? EFICIENCIA_CARDAN : 1);
      // Empujando se pierde algo en los dientes; al frenar con el motor, las ruedas ponen de más.
      this.tren.repartir(dt, parEjeNm * agarre.relacion * (parEjeNm > 0 ? eficiencia : 1 / eficiencia));
      sumaMotor += par;
      sumaAcople += Math.abs(quita);
      sumaEje += Math.abs(parEjeNm);
    }
    if (this.ejes.choque > 0) {
      this.golpeHolgura = Math.min(1, this.ejes.choque / GOLPE_ENTERO_RADS);
      if (this.golpeHolgura > GOLPE_SE_OYE) this.propio?.anotar('holgura');
    }
    this.ejes.choque = 0;
    this.tren.anotarGiros();
    this.parMotorNm = sumaMotor / PASOS_TRANSMISION;
    this.parEjeMedioNm = sumaEje / PASOS_TRANSMISION;
    if (!this.finita()) this.detener();

    const usos = this.usos(sumaAcople / PASOS_TRANSMISION, sumaEje / PASOS_TRANSMISION);
    this.revisarRotura(usos, e.dtS);
    return {
      ruedas: this.ruedas.map((r, i) => ({ pieza: this.arbol.ruedas[i]!, parNm: (r.sumaFuerzaN / PASOS_TRANSMISION) * r.llanta.radioM, rpm: r.llanta.giro * A_RPM })),
      telemetria: this.telemetria(e, usos, gas),
    };
  }

  /** F24: en qué marcha va, a cuánto y qué se le pide en el cambio, para un motor vivo. */
  private contarAlMotor(velMs: number): void {
    const { vivo } = this.giro;
    vivo.velMs = Math.abs(velMs);
    vivo.marcha = this.entera && !this.cambio ? this.puesta : NEUTRO;
    // Al subir quita la chispa; al bajar rodando, un golpe de gas lo lleva a las vueltas de la marcha que entra.
    vivo.cortaChispa = this.sube;
    vivo.rpmCambio = this.cambio && !this.sube && this.cambio.a !== NEUTRO && vivo.velMs > PARADO_MS ? Math.abs(this.rpmRodando(this.cambio.a)) : null;
  }

  /**
   * Mientras dura el cambio no pasa fuerza: el motor se lleva a las vueltas de la marcha que entra, para que el embrague no dé un golpe. Uno vivo va por su cuenta, con la chispa cortada o con su
   * golpe de gas. Devuelve el par que dio.
   */
  private pasoCambiando(dt: number, gas: number): number {
    const { motor } = this.giro;
    let par = 0;
    // Con el acople suelto, el gas solo lo lleva hasta donde hace falta: si no, se iría al corte en medio del cambio.
    const { rpmCambio, cortaChispa } = this.giro.vivo;
    if (this.propio) par = this.giro.suelto(dt, cortaChispa || (rpmCambio !== null && this.giro.rpm < rpmCambio) ? gas : 0);
    else {
      const meta = Math.min(0.98 * motor.rpmCorte, Math.max(motor.ralentiRpm, this.rpmRodando(this.cambio!.a))) / A_RPM;
      this.giro.w += (meta - this.giro.w) * Math.min(1, (3.2 * dt) / (this.t.cambioMs / 1000));
    }
    this.ejes.paso(dt, this.giro.w, 0, motor.inerciaKgM2, { relacion: 0, capacidadNm: 0, convertidorMm: null }, 0);
    this.restaCambioS -= dt;
    if (this.restaCambioS > 0) return par;
    this.puesta = this.cambio!.a;
    this.cambio = null;
    this.aprieta = this.traba = 0;
    if (this.propio && this.puesta !== NEUTRO) {
      this.tiron = entre01(Math.abs(this.giro.rpm - Math.abs(this.rpmRodando(this.puesta))) / motor.rpmCorte / TIRON_ENTERO);
      if (this.propio.anda) this.propio.anotar('engrana');
    }
    return par;
  }

  /** Cuánto agarra el acople ahora. */
  private acople(dt: number, gas: number): { relacion: number; capacidadNm: number; convertidorMm: number | null } {
    const { t, giro } = this;
    const { ralentiRpm, rpmCorte } = giro.motor;
    const relacion = this.relacion(this.puesta);
    // F24: con el motor propio apagado o roto, el acople va suelto y el vehículo rueda libre.
    if (relacion === 0 || (this.propio && !this.propio.anda)) return { relacion: 0, capacidadNm: 0, convertidorMm: null };
    const rpmEje = this.tren.corona * relacion * A_RPM;
    this.aprieta = Math.min(1, this.aprieta + dt / APRIETA_S);
    const tope = parEmbragueNm(t);
    if (t.acople === 'embrague') {
      // Suelta cerca del ralentí, para que el motor no se apague ni el vehículo se vaya solo; muerde al subir las vueltas. Uno eléctrico arranca desde cero y no lo necesita.
      const { rpmAgarre } = giro.motor;
      if (rpmAgarre !== undefined) {
        // F24: uno que solo jala arriba patina hasta llegar a sus vueltas buenas, como en el taller de motores.
        // Sin gas y casi parado va suelto: las vueltas de más al encender no mueven el vehículo.
        const muerde = rpmEje > rpmAgarre ? 1 : gas < SIN_GAS && rpmEje < ralentiRpm ? 0 : entre01((giro.rpm - rpmAgarre) / Math.max(500, 0.2 * rpmCorte));
        return { relacion, capacidadNm: tope * muerde * this.aprieta, convertidorMm: null };
      }
      const abre = 1.1 * ralentiRpm;
      const muerde = ralentiRpm > 0 ? entre01((Math.max(giro.rpm, rpmEje) - abre) / Math.max(300, 0.2 * (rpmCorte - ralentiRpm))) : 1;
      return { relacion, capacidadNm: tope * muerde * this.aprieta, convertidorMm: null };
    }
    // Sin gas y por debajo del ralentí el convertidor empujaría al vehículo solo: se suelta, como en una automática de hoy.
    if (gas < SIN_GAS && rpmEje < ralentiRpm) return { relacion: 0, capacidadNm: 0, convertidorMm: null };
    const juntos = this.traba > 0 ? rpmEje > 1.3 * ralentiRpm : rpmEje > 1.5 * ralentiRpm && rpmEje > 0.88 * giro.rpm;
    this.traba = t.convertidorBloqueo && juntos ? Math.min(1, this.traba + dt / TRABA_S) : 0;
    return { relacion, capacidadNm: tope * this.traba, convertidorMm: t.convertidorDiametroMm };
  }

  private usos(parAcopleNm: number, parEjeNm: number): UsoPieza[] {
    const { t } = this;
    const uso = (pieza: Uid, papel: PapelTransmision, llega: number, aguanta: number, unidad: UsoPieza['unidad'] = 'N·m'): UsoPieza => ({ pieza, papel, llega, aguanta, unidad, uso: llega / aguanta });
    return this.camino.flatMap((n): UsoPieza[] => {
      // El convertidor no tiene un par que lo parta: patina más.
      if (n.papel === 'acople') return t.acople === 'embrague' ? [uso(n.pieza, 'acople', parAcopleNm, parEmbragueNm(t))] : [];
      if (n.papel === 'caja') return [uso(n.pieza, 'caja', parEjeNm, parCajaNm(t, Math.abs(this.relacion(this.puesta)) / t.relacionFinal))];
      const c = this.cargas.find((x) => x.pieza === n.pieza)!;
      const par = c.sumaParNm / PASOS_TRANSMISION;
      if (c.papel === 'diferencial') return [uso(n.pieza, 'diferencial', par, parDiferencialNm(c.config))];
      const tuerce = uso(n.pieza, 'cardan', par, parCardanNm(c.config));
      const gira = uso(n.pieza, 'cardan', Math.abs(c.giro) * A_RPM, velocidadCriticaRpm(c.config), 'rpm');
      return [gira.uso > tuerce.uso ? gira : tuerce];
    });
  }

  /** D-180: pasada de su límite un rato seguido, la pieza se parte y corta el camino. El embrague patina y no se parte. */
  private revisarRotura(usos: readonly UsoPieza[], dtS: number): void {
    if (this.irrompible || !this.entera) return;
    for (const u of usos) {
      const lleva = u.uso > 1 && u.papel !== 'acople' ? (this.pasadaS.get(u.pieza) ?? 0) + dtS : 0;
      this.pasadaS.set(u.pieza, lleva);
      // El margen es el de sumar pasos de 1/60 s: 15 son 0,25 s justos.
      if (lleva < ROMPE_TRAS_S - 1e-6 || !this.entera) continue;
      this.rotas.push({ ...u, tramo: { ...this.camino.find((n) => n.pieza === u.pieza)!.llega! } });
      this.falta = faltaGiro('rota', u.pieza);
      this.propio?.anotar('rompe-tren');
    }
  }

  private finita(): boolean {
    return Number.isFinite(this.giro.w) && Number.isFinite(this.ejes.eje) && this.ruedas.every((r) => Number.isFinite(r.llanta.giro) && Number.isFinite(r.sumaFuerzaN));
  }
  /** Una cifra se salió de cuenta: se para todo, y se dice. */
  private detener(): void {
    this.falta ??= faltaGiro('no-finita', this.camino.find((n) => n.papel === 'caja')!.pieza);
    this.giro.w = 0;
    this.parMotorNm = 0;
    this.ejes.soltar(0);
    for (const c of this.cargas) c.sumaParNm = c.giro = 0;
    for (const r of this.ruedas) r.llanta.giro = r.sumaFuerzaN = 0;
  }

  private telemetria(e: EntradaTransmision, usos: UsoPieza[], gas: number): TelemetriaTransmision {
    const pasa = this.entera && !this.cambio && this.puesta !== NEUTRO && gas >= SIN_GAS && this.giro.w > 1;
    const patina = pasa && (this.t.acople === 'convertidor' || this.ejes.resbala) ? entre01(1 - this.ejes.eje / this.giro.w) : 0;
    const cardan = this.cargas.find((c) => c.papel === 'cardan');
    return {
      motor: this.arbol.motor,
      modo: e.marcha.modo,
      marchas: this.marchas.length,
      puesta: this.puesta,
      cambio: this.cambio && { ...this.cambio },
      rpmMotor: this.giro.rpm,
      rpmCardan: cardan ? Math.abs(cardan.giro) * A_RPM : null,
      patina: patina < 0.02 ? 0 : patina,
      usos: this.entera ? usos : [],
      rotas: this.rotas.map((r) => ({ ...r, tramo: { ...r.tramo } })),
      falta: this.falta && { ...this.falta },
    };
  }
}

/** Lo que se ve de un motor cuyo camino no llega a las ruedas: él gira solo y la fuerza se corta donde falta algo. */
export function telemetriaSinCamino(arbol: ArbolGiro, rpmMotor: number, marchas: number): TelemetriaTransmision {
  return { motor: arbol.motor, modo: MODO_MARCHA_INICIAL, marchas, puesta: NEUTRO, cambio: null, rpmMotor, rpmCardan: null, patina: 0, usos: [], rotas: [], falta: arbol.falta };
}
