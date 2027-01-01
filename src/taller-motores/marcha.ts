// Taller de motores (F21) · el motor andando: al motor vivo (`motor-vivo.ts`) le suma la caja, el embrague, el carro (con `tren-motriz.ts`) y el banco de pruebas.
// Un paso fijo de 1 ms. Sin DOM ni audio: devuelve su estado y los sucesos que oye el sonido.
import { EMBRAGUE_QUEMA_C, eficienciaTren, masaEmbragueKg, parCajaNm, parCardanNm, parDiferencialNm, parEmbragueNm, velocidadCriticaRpm, type IdEslabon } from './transmision';
import { eficienciaCaja } from './transmision/caja';
import { esGiratoria, relacionDe, type ConfigMotor } from './modelo';
import { bateriaKg, llevaElectrico } from './electrico';
import { TrenMotriz } from './tren-motriz';
import type { ResultadoMotor } from './calculo';
import { MotorVivo, PASO_S, SIN_CARGA, type EntradaMotor, type LecturaMotor } from './motor-vivo';

export { PASO_S, SE_SOLTO, type EstadoMotor, type Suceso } from './motor-vivo';

/** Por qué se rompe cada parte de la transmisión. */
const CAUSAS_TREN: Record<IdEslabon, string> = {
  embrague: 'El embrague se quemó: patinó demasiado. Ponle más diámetro u otro disco.',
  caja: 'Se partieron los dientes de la caja: demasiado par. Ponle engranes más grandes o más anchos.',
  cardan: 'El cardán se retorció hasta partirse. Hazlo más grueso o de un material más fuerte.',
  latigo: 'El cardán giró tan rápido que latigueó y se salió. Hazlo más corto, más grueso o más ligero.',
  diferencial: 'La corona del diferencial perdió los dientes. Ponle una más grande.',
};
const AMBIENTE_C = 25;
const RAD_S = Math.PI / 30;
const limita = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
/** Lo que la salida lanzada sostiene el motor antes de soltar, en segundos. */
const SOSTIENE_S = 1.8;
/** Con este freno, en g, la caja sola ya baja de marcha como si fueras a fondo. */
const FRENAN_G = 0.5;
/** Más rápido que esto no entra la reversa, ni se sale de ella hacia adelante. */
export const QUIETO_MS = 1.2;

/**
 * En el camino, la computadora cuida cada cambio como en un carro de verdad: abre el embrague y el empuje se pierde un momento; sin chispa, lo cierra apenas un poco más fuerte de lo que pide el pie
 * (`mas`), sin pasar de lo que agarran las llantas (`agarra`), hasta que las vueltas bajan a las de la marcha nueva (`cerca`); y ahí vuelve la fuerza. Con poco gas todo va más despacio: el cambio
 * dura más: de `base` a `base` + `calma` veces lo que dice la caja. `roza`: lo que el motor gasta en moverse, contra su par mayor. `cierraS`: lo que tarda en cerrar, a fondo y sin gas. `minimo`: lo menos que aprieta, contra el par mayor del motor. `saleS`: al salir, lo que tarda en cerrar el último resbalón, a fondo y sin gas. `convertidor`: lo que dura de más con convertidor, y cuánta fuerza deja mientras (`afloja`). Supuestos: nadie publica los suyos.
 */
const CUIDA = { base: 1.2, calma: 1.5, roza: 0.14, mas: 1.1, agarra: 0.9, cerca: 0.04, cierraS: [0.05, 0.16], minimo: 0.1, esperaS: 0.8, saleS: [0.1, 0.35], convertidor: 1.6, afloja: 0.45 } as const;

/**
 * La caja automática en el camino (shift map). Con poco gas cambia temprano y a fondo casi en el corte (`techo`); `curva`: qué tan pronto deja de ir tranquila. Al pisar a fondo baja de un salto a la
 * marcha más corta que le dure `vale` segundos antes de tener que subir otra vez (kickdown), y espera a que el pie termine de bajar (`pieS`). Con poco gas baja cuando la de abajo quedaría a menos
 * de `baja` de donde subiría. Frenando no sube, y baja antes: hasta `frena`; la primera, hasta `primera`. En una curva fuerte (`curvaG`) se queda quieta; solo a fondo baja una, si queda debajo de `doblando`. Con las ruedas patinando (`patina`) no baja. `lugar`: nunca más abajo de tantos ralentís.
 */
const MAPA = { techo: 0.985, curva: 1.4, vale: 0.75, pieS: 0.08, baja: 0.55, frena: 0.72, primera: 0.4, curvaG: 0.55, doblando: 0.62, patina: 1.15, lugar: 1.6 } as const;

export class Marcha extends MotorVivo implements LecturaMotor {
  /** Pedal, de 0 a 1. */
  gas = 0;
  freno = 0;
  /** ¿Está apretado el botón del óxido nitroso? */
  nitroso = false;
  /** 0 es punto muerto; −1, la reversa: solo en el camino. */
  marcha = 0;
  /** ¿Hacia atrás? El tren cuenta siempre hacia donde empuja su marcha: con esto, `velMs` es lo que retrocede. */
  atras = false;
  /** Lo que se rompió entre el motor y las ruedas, si algo. El motor sigue girando, pero no empuja. */
  trenRoto: IdEslabon | null = null;
  /** De 0 a 1, lo cerca que está de romperse la parte más castigada, y cuál es. */
  danoTren = 0;
  parteTren: IdEslabon = 'caja';
  embragueC = AMBIENTE_C;
  /** ¿Patina el embrague o el convertidor? */
  resbala = false;
  /** Lo cerrado que está el embrague, de 0 a 1. */
  embrague = 1;
  /** Qué tan distintas iban las vueltas al entrar la última marcha, y qué tan fuerte chocaron los dientes, de 0 a 1. */
  tiron = 0;
  golpeHolgura = 0;
  automatica = true;
  cambiando = 0;
  /** Prueba de arranque: tiempo en curso y lo que tardó en llegar a 100 y a 200 km/h. */
  prueba: { t: number; a100: number | null; a200: number | null; tope: number; activa: boolean } | null = null;
  /** Banco de pruebas: sostiene el motor a estas vueltas, a fondo y con carga, sin mover el carro. `null`: suelto. */
  fijo: number | null = null;
  /** Salida lanzada: lo que falta para soltar, en segundos. */
  sostiene = 0;
  private resto = 0;
  haciaMarcha = 0;
  private pausa = 0;
  /** Lo que se le dice al motor en cada paso. */
  private readonly entrada: EntradaMotor = { ...SIN_CARGA };
  readonly tren = new TrenMotriz();
  /**
   * ¿Van las ruedas sobre el camino? En el taller no: el motor está solo en su banco, y al meterle marcha empuja unos rodillos que pesan como el carro y no resbalan. Las llantas, y con ellas
   * los derrapes, solo cuentan en el camino y mientras dura la salida a fondo.
   */
  enCamino = false;
  /** El cambio en curso: hacia dónde va (0 si sale de punto muerto), cuánto dura y si la marcha nueva ya entró. */
  private sentido = 0;
  private cambioDura = 0.1;
  /** La marcha ya entró y el embrague patina hasta igualar las vueltas: 1 si subió, −1 si bajó, 0 si no. Y cuánto lleva. */
  private iguala = 0;
  private igualaS = 0;
  /** Saliendo de parado, con el embrague todavía patinando. */
  private sale = false;
  private metida = true;
  private bloqueo = 0;
  /** Lo fuerte que se viene manejando: sube con el gas y baja en unos segundos. */
  private animo = 0;
  private castigo = 0;
  private topes: { embrague: number; embragueKg: number; caja: number[]; cardan: number[]; diferencial: number[]; latigo: number };

  constructor(c: ConfigMotor) {
    super(c);
    this.topes = this.medirTren();
    this.cargarTren();
  }

  get velMs(): number {
    return this.tren.velMs;
  }
  set velMs(v: number) {
    this.tren.rodar(v);
  }
  /** ¿Patinan las ruedas? */
  get patina(): boolean {
    return this.tren.patina;
  }

  /** Cambia las piezas sin apagarlo: sigue girando con las nuevas. */
  override configurar(c: ConfigMotor): ResultadoMotor {
    super.configurar(c);
    this.topes = this.medirTren();
    this.cargarTren();
    if (this.marcha > c.marchas.length) this.marcha = c.marchas.length;
    if (this.haciaMarcha > c.marchas.length) this.haciaMarcha = c.marchas.length;
    return this.r;
  }

  /** La batería pesa, y la carga el carro. */
  private cargarTren(): void {
    const { c } = this;
    this.tren.configurar(llevaElectrico(c) ? { ...c, masaCarroKg: c.masaCarroKg + bateriaKg(c) } : c);
  }

  /** Lo que aguanta cada parte de la transmisión, en par a la entrada de la caja y para cada marcha. */
  private medirTren() {
    const { c } = this;
    const ec = eficienciaCaja(c);
    const eficiencia = eficienciaTren(c);
    return {
      embrague: parEmbragueNm(c),
      embragueKg: masaEmbragueKg(c),
      caja: c.marchas.map((g) => parCajaNm(c, g)),
      cardan: c.marchas.map((g) => parCardanNm(c) / g / ec),
      diferencial: c.marchas.map((g) => parDiferencialNm(c) / (g * c.relacionFinal * eficiencia)),
      latigo: velocidadCriticaRpm(c),
    };
  }

  /** Fija las vueltas dentro de lo que gira este motor; con `null` lo suelta. */
  fijar(rpm: number | null): void {
    this.fijo = rpm === null ? null : Math.max(this.r.rpmRalenti, rpm);
    if (rpm === null) return;
    this.terminarPrueba();
    this.marcha = this.haciaMarcha = 0;
    this.cambiando = 0;
    this.velMs = 0;
  }

  override apagar(): void {
    this.fijo = null;
    super.apagar();
  }

  /** Cambia lo roto de la transmisión, sin tocar el motor. */
  repararTren(): void {
    this.trenRoto = null;
    this.danoTren = 0;
    this.embragueC = AMBIENTE_C;
    this.marcha = this.haciaMarcha = 0;
    this.cambiando = 0;
    this.velMs = 0;
  }

  reparar(): void {
    this.repararTren();
    this.repararMotor();
    this.fijo = null;
    this.prueba = null;
  }

  /** Pide otra marcha (0 = punto muerto). Con limitador, no deja bajar a una que pase el motor de vueltas; sin él, allá tú. */
  pedirMarcha(m: number): boolean {
    if (this.fijo !== null || m < (this.enCamino ? -1 : 0) || m > this.c.marchas.length || m === this.haciaMarcha || this.cambiando > 0) return false;
    const voltea = m !== 0 && m < 0 !== this.atras;
    // Los engranes de la reversa giran al revés: solo entra, y solo sale hacia adelante, con el carro quieto.
    if (voltea && this.velMs > QUIETO_MS) return false;
    if (m > 0 && this.rpmRueda(m) > this.c.rpmCorte * (this.c.limitador ? 1.05 : 1.6)) return false;
    if (voltea) {
      this.atras = m < 0;
      this.velMs = 0;
    }
    const antes = this.marcha > 0 && m > 0 ? this.marcha : 0;
    this.haciaMarcha = m;
    const vivo = this.estado === 'encendido';
    if (m === 0) {
      this.marcha = 0;
      this.metida = true;
      if (vivo) this.sucesos.push('saca');
      return true;
    }
    this.sentido = antes === 0 ? 0 : Math.sign(m - antes);
    // Desde punto muerto hay que parar los engranes que venían girando con el motor.
    this.cambioDura = antes === 0 ? limita((0.9 * this.c.cambioMs) / 1000, 0.16, 0.32) : Math.max(0.02, this.c.cambioMs / 1000);
    if (this.manejado && antes > 0) {
      const sobra = this.c.acople === 'convertidor' ? CUIDA.convertidor : 1;
      this.cambioDura *= sobra * (CUIDA.base + CUIDA.calma * (1 - limita(this.gas, 0, 1)));
      this.iguala = this.c.acople === 'embrague' ? this.sentido : 0;
    } else this.iguala = 0;
    this.igualaS = 0;
    this.cambiando = this.cambioDura;
    this.metida = false;
    if (vivo) this.sucesos.push(antes === 0 ? 'mete' : m > antes ? 'cambio-sube' : 'cambio-baja');
    return true;
  }

  /** En el camino y con alguien al volante: el banco y la salida a fondo cambian como máquina de pruebas. */
  private get manejado(): boolean {
    return this.enCamino && this.prueba?.activa !== true;
  }

  /** Vueltas a las que entra la fuerza a la caja. */
  get rpmCaja(): number {
    return this.tren.eje / RAD_S;
  }
  /** Vueltas del cardán: siguen a las ruedas. */
  get rpmCardan(): number {
    return (Math.max(0, this.tren.llanta) * this.c.relacionFinal) / RAD_S;
  }

  subir(): boolean {
    return this.pedirMarcha(this.haciaMarcha + 1);
  }

  bajar(): boolean {
    return this.pedirMarcha(this.haciaMarcha - 1);
  }

  /** Para el carro y sale a fondo, contando el tiempo. */
  salidaAFondo(): void {
    this.fijo = null;
    this.velMs = 0;
    this.cambiando = 0;
    this.marcha = this.haciaMarcha = 1;
    this.metida = true;
    this.embrague = 0;
    this.tren.engranar(this.c.marchas[0]! * this.c.relacionFinal);
    this.automatica = true;
    this.bateria = 1;
    this.prueba = { t: 0, a100: null, a200: null, tope: 0, activa: true };
    this.sostiene = this.c.salidaLanzada ? SOSTIENE_S : 0;
  }

  terminarPrueba(): void {
    if (this.prueba) this.prueba.activa = false;
    this.sostiene = 0;
  }

  rpmRueda(m: number, v = this.velMs): number {
    return m === 0 ? 0 : ((v / this.c.radioRuedaM) * relacionDe(this.c, m) * this.c.relacionFinal * 30) / Math.PI;
  }

  /** ¿Hay chispa ahora? No la hay apagado, en el corte ni en medio de un cambio hacia arriba. */
  override get chispa(): boolean {
    return this.estado === 'encendido' && !this.cortando && !(this.c.acople === 'embrague' && (this.subiendo || this.iguala > 0)) && !this.callada;
  }

  /** ¿El cambio en curso es hacia una marcha más larga? */
  get subiendo(): boolean {
    return this.cambiando > 0 && this.sentido > 0;
  }

  /** ¿El cambio en curso es hacia una marcha más corta? */
  get bajando(): boolean {
    return this.cambiando > 0 && this.sentido < 0;
  }

  /** Gas que recibe de verdad: a fondo en la prueba y en el banco. */
  get gasReal(): number {
    return this.prueba?.activa || this.fijo !== null ? 1 : this.gas;
  }

  avanzar(dtS: number): void {
    this.resto += Math.min(dtS, 0.1);
    while (this.resto >= PASO_S) {
      this.resto -= PASO_S;
      this.paso(PASO_S);
    }
  }

  private paso(dt: number): void {
    // De vuelta al banco, cuando las llantas ya no resbalan, para que no dé un tirón.
    const camino = this.enCamino || this.prueba?.activa === true;
    if (camino || !this.tren.patina) this.tren.enRodillos = !camino;
    const prueba = this.prueba?.activa ? this.prueba : null;
    const fijo = this.fijo !== null && this.estado === 'encendido';
    const arranca = this.estado === 'arrancando';
    const vivo = this.estado === 'encendido';
    const { c, entrada: e } = this;
    e.gas = prueba || fijo ? 1 : this.gas;
    e.freno = this.freno;
    e.nitroso = this.nitroso;
    e.marcha = this.marcha;
    e.cambiando = this.cambiando > 0;
    e.cortaChispa = c.acople === 'embrague' && (this.subiendo || this.iguala > 0);
    // Bajar de marcha (o meterla rodando): golpe de gas hasta las vueltas de la marcha nueva.
    e.rpmCambio = (e.cambiando || this.iguala < 0) && !this.subiendo && this.velMs > 1 ? this.rpmRueda(this.haciaMarcha) : null;
    e.cambioS = this.cambioDura;
    e.suelto = this.marcha === 0 || this.trenRoto !== null || (e.cambiando && c.acople === 'embrague');
    e.velMs = this.velMs;
    e.topeRpm = this.sostiene > 0 ? this.rpmSalida : null;
    // La salida a fondo lleva control de tracción: quita gas cuando la llanta corre de más.
    e.deja = prueba ? limita(1 - (this.tren.deslizaMs - 0.9 - 0.05 * this.velMs) / 2.2, 0.05, 1) : 1;
    // Con convertidor no se corta la fuerza: la computadora la baja mientras cambia, para que el giro del motor no dé el jalón.
    if (this.manejado && c.acople === 'convertidor' && this.subiendo) e.deja = CUIDA.afloja;
    e.enBanco = this.fijo !== null;
    e.irrompible = c.irrompible;
    let par = this.empujar(dt, e);
    if (arranca) return;
    if (this.sostiene > 0) this.sostiene = Math.max(0, this.sostiene - dt);
    // — De la caja al suelo —
    par -= this.mover(dt, par, vivo);
    this.embragueC += (AMBIENTE_C - this.embragueC) * (dt / 25);
    // El freno del banco se come justo el par que sobra; nunca lo deja llegar al corte.
    if (fijo) this.rpm += (Math.min(this.fijo!, c.rpmCorte * 0.985) - this.rpm) * Math.min(1, dt * 7);
    else this.girar(dt, par);
    if (!vivo && this.rpm < 8) this.rpm = 0;
    if (vivo && this.automatica && this.cambiando === 0 && this.iguala === 0 && this.marcha > 0) this.cajaSola(esGiratoria(c) ? e.gas : this.aire, dt);
    if (prueba) this.cronometrar(prueba, dt);
    if (this.desgastar(dt, e.irrompible)) {
      this.marcha = this.haciaMarcha = 0;
      this.terminarPrueba();
    }
  }

  /** El cambio en curso, el embrague y el tren. Devuelve el par que le quitan al motor. */
  private mover(dt: number, par: number, vivo: boolean): number {
    const { c, r, tren } = this;
    const w = this.rpm * RAD_S;
    const vieja = this.marcha;
    if (this.cambiando > 0) {
      this.cambiando = Math.max(0, this.cambiando - dt);
      if (!this.metida && this.cambiando <= 0.4 * this.cambioDura) {
        this.metida = true;
        this.marcha = this.haciaMarcha;
        if (!this.trenRoto) {
          this.tiron = Math.min(1, Math.abs(this.rpm - this.rpmRueda(this.marcha)) / c.rpmCorte / 0.35);
          if (c.acople === 'embrague' || vieja === 0) tren.engranar(relacionDe(c, this.marcha) * c.relacionFinal);
          if (vivo) this.sucesos.push('engrana');
        }
      }
    }
    if (this.marcha === 0 || this.trenRoto || this.sostiene > 0) {
      this.embrague = this.cambiando > 0 || this.sostiene > 0 ? 0 : 1;
      this.iguala = 0;
      this.resbala = false;
      this.bloqueo = 0;
      tren.suelto(dt, w, this.sostiene > 0 ? 1 : this.freno);
      return 0;
    }
    let relacion = relacionDe(c, this.marcha) * c.relacionFinal;
    // En la salida lanzada el embrague patina lo justo para que el motor no se caiga de sus vueltas.
    const lanzada = c.salidaLanzada && this.prueba?.activa === true;
    const abre = Math.max(this.rpmAgarre, lanzada ? 0.72 * this.rpmSalida : 0);
    const wRueda = (tren.llanta * relacion) / RAD_S;
    let capacidadNm: number;
    if (c.acople === 'convertidor') {
      // Por dentro, un paquete suelta mientras otro agarra: la relación pasa de una a otra sin cortar la fuerza.
      if (this.cambiando > 0 && this.sentido !== 0) {
        const x = 1 - this.cambiando / this.cambioDura;
        const [a, b] = this.metida ? [c.marchas[this.marcha - 1 - this.sentido]!, c.marchas[this.marcha - 1]!] : [c.marchas[this.marcha - 1]!, c.marchas[this.haciaMarcha - 1]!];
        relacion = (a + (b - a) * x * x * (3 - 2 * x)) * c.relacionFinal;
      }
      // Se bloquea desde segunda, cuando motor y caja ya giran casi iguales.
      const junto = Math.abs(this.rpm / Math.max(1, this.rpmCaja) - 1) < (this.bloqueo > 0 ? 0.3 : 0.12);
      const cierra = c.convertidorBloqueo && this.marcha > 1 && this.cambiando === 0 && wRueda > abre * 1.3 && junto;
      this.bloqueo = limita(this.bloqueo + (cierra ? dt / 0.3 : -dt / 0.06), 0, 1);
      capacidadNm = this.bloqueo * 2.5 * Math.max(r.parMaxNm, Math.abs(par));
    } else {
      // Rodando, cerrado del todo; saliendo, agarra según las vueltas que le des; sin gas y casi parado, suelto.
      const muerde = !vivo ? (wRueda > 50 ? 1 : 0) : wRueda > abre ? 1 : limita((this.rpm - abre) / Math.max(500, c.rpmCorte * 0.2), 0, 1);
      // Al bajar, el motor sube solo a las vueltas de la marcha nueva y hasta entonces no se cierra: las ruedas no tienen que arrastrarlo.
      const objetivo = this.metida && this.iguala >= 0 ? muerde : 0;
      const cambioS = c.cambioMs / 1000;
      const pie = limita(this.gas, 0, 1);
      const cierraS = this.iguala !== 0 ? CUIDA.cierraS[1] + (CUIDA.cierraS[0] - CUIDA.cierraS[1]) * pie : wRueda > abre ? limita(0.5 * cambioS, 0.03, 0.25) : 0.22;
      this.embrague += limita(objetivo - this.embrague, -dt / Math.max(0.012, 0.12 * cambioS), dt / cierraS);
      capacidadNm = this.topes.embrague * this.embrague;
      // Al salir, el último resbalón se cierra de a poco: de golpe, daría un jalón justo al empezar a rodar.
      const sobra = w - tren.eje;
      if (!this.manejado || this.iguala !== 0 || sobra < CUIDA.cerca * w) this.sale = false;
      else if (!(wRueda > abre)) this.sale = true;
      if (this.sale && wRueda > abre) capacidadNm = Math.min(capacidadNm, Math.max(0, par) + (this.inercia * sobra) / (CUIDA.saleS[1] + (CUIDA.saleS[0] - CUIDA.saleS[1]) * pie));
      if (this.iguala !== 0 && this.metida) {
        this.igualaS += dt;
        const falta = (this.iguala * (this.rpm - wRueda)) / Math.max(1, wRueda);
        if (falta < CUIDA.cerca || this.igualaS > CUIDA.esperaS) this.iguala = 0;
        else capacidadNm = Math.min(capacidadNm, this.embrague * Math.max(CUIDA.minimo * r.parMaxNm, Math.min(CUIDA.mas * r.parMaxNm * ((1 + CUIDA.roza) * pie ** 0.85 - CUIDA.roza), CUIDA.agarra * tren.parQueAgarraNm(relacion))));
      }
      // La caja automática deja el embrague apenas rozando: sin gas, el carro camina solo hasta que pisas el freno.
      if (this.automatica && vivo && this.metida && this.freno < 0.05 && wRueda < r.rpmRalenti * 0.97 && this.rpm > r.rpmRalenti * 0.9) capacidadNm = Math.max(capacidadNm, tren.parArrastreNm(relacion));
    }
    const dw = w - tren.eje;
    const quita = tren.paso(dt, w, par, this.inercia, { relacion, capacidadNm, convertidorMm: c.acople === 'convertidor' ? c.convertidorDiametroMm : null }, this.freno);
    this.resbala = c.acople === 'convertidor' ? this.bloqueo < 0.9 : tren.resbala;
    if (c.acople === 'embrague') this.embragueC += (Math.abs(quita * dw) * dt) / (this.topes.embragueKg * 500);
    if (tren.choque > 0) {
      this.golpeHolgura = Math.min(1, tren.choque / 45);
      tren.choque = 0;
      if (this.golpeHolgura > 0.08) this.sucesos.push('holgura');
    }
    this.castigo += (Math.abs(tren.parEjeNm) - this.castigo) * Math.min(1, dt / 0.03);
    this.desgastarTren(dt, this.castigo);
    return quita;
  }

  /** Cada parte de la transmisión contra lo que aguanta. Pasada de su límite, se castiga; si dura, se parte. */
  private desgastarTren(dt: number, pasa: number): void {
    const { c, topes } = this;
    const k = Math.max(0, this.marcha - 1);
    const usos: [IdEslabon, number][] = [
      ['caja', pasa / topes.caja[k]!],
      ['cardan', pasa / topes.cardan[k]!],
      ['diferencial', pasa / topes.diferencial[k]!],
      ['latigo', this.rpmCardan / topes.latigo],
      ['embrague', c.acople === 'embrague' ? this.embragueC / EMBRAGUE_QUEMA_C : 0],
    ];
    const [id, uso] = usos.reduce((a, b) => (b[1] > a[1] ? b : a));
    if (uso > 1) this.parteTren = id;
    this.danoTren = Math.max(0, Math.min(c.irrompible ? 0.99 : 1, this.danoTren + (uso > 1 ? 0.35 + (uso - 1) * 5 : -0.25) * dt));
    if (this.danoTren >= 1) {
      this.trenRoto = this.parteTren;
      this.causa = CAUSAS_TREN[this.parteTren];
      this.terminarPrueba();
      this.sucesos.push('rompe-tren');
    }
  }

  /** Cuántos g jala la curva, sin signo: lo dice el carro. */
  curvaG = 0;
  /** Lo que de verdad pisa quien maneja, de 0 a 1, si la computadora del carro recorta el gas; lo dice el carro. `null`: el mismo `gas`. */
  pisa: number | null = null;
  /** El pie, con un poco de retraso: mientras va bajando, la caja no decide. */
  private pie = 0;
  private cajaCamino(dt: number): void {
    const { c, r, marcha } = this;
    const gas = this.pisa ?? this.gas;
    this.pausa = Math.max(0, this.pausa - dt);
    this.pie += (gas - this.pie) * Math.min(1, dt / MAPA.pieS);
    this.animo = gas > this.animo ? gas : Math.max(gas, this.animo - dt / 3.5);
    if (this.pausa > 0) return;
    const frenan = Math.min(1, this.freno / FRENAN_G);
    const frena = frenan > 0.1;
    const techo = c.rpmCorte * MAPA.techo;
    const piso = Math.min(0.8 * techo, Math.max(r.rpmRalenti * 2.2, 1.25 * this.rpmAgarre));
    const sube = frena ? techo : piso + (techo - piso) * this.animo ** MAPA.curva;
    const quieta = this.curvaG > MAPA.curvaG;
    const cambia = (m: number) => {
      if (this.pedirMarcha(m)) this.pausa = 0.35 + this.cambioDura;
    };
    // La caja mira su eje de salida: si las ruedas patinan, también sube.
    if (this.rpm > (quieta ? techo : sube) && marcha < c.marchas.length && this.rpmRueda(marcha, this.tren.llanta * c.radioRuedaM) > sube * 0.9) return cambia(marcha + 1);
    const patina = this.tren.llanta * c.radioRuedaM > MAPA.patina * Math.max(3, this.velMs);
    if (marcha < 2 || patina || gas - this.pie > 0.08) return;
    if (quieta && !frena) {
      if (this.pie > 0.85 && this.rpmRueda(marcha - 1) < MAPA.doblando * techo) cambia(marcha - 1);
      return;
    }
    /** Hasta qué vueltas vale la pena meter esa marcha. */
    const cabe = (m: number): number => {
      const ms2 = Math.min(0.7 * 9.81, (r.parMaxNm * c.marchas[m - 1]! * c.relacionFinal) / c.radioRuedaM / c.masaCarroKg);
      const aFondo = techo - this.rpmRueda(m, MAPA.vale * ms2);
      const tranquila = MAPA.baja * sube;
      if (frena) return m === 1 ? MAPA.primera * techo : (MAPA.baja + (MAPA.frena - MAPA.baja) * frenan) * techo;
      const hasta = tranquila + (aFondo - tranquila) * this.animo ** 2;
      return m === 1 ? Math.min(hasta, MAPA.primera * techo) : hasta;
    };
    let m = marcha;
    // Frenando, de una en una: cada bajada ayuda a frenar. De golpe, hasta dos, para no llegar despacio en una marcha larga.
    while (m > (frena ? marcha - (frenan > 0.6 ? 2 : 1) : 1) && m > 1 && this.rpmRueda(m - 1) < cabe(m - 1)) m--;
    if (m === marcha && this.rpmRueda(m) < r.rpmRalenti * MAPA.lugar && this.rpmRueda(m - 1) < 0.9 * sube) m--;
    if (m < marcha) cambia(m);
  }

  private cajaSola(gas: number, dt: number): void {
    if (this.manejado) return this.cajaCamino(dt);
    this.pausa = Math.max(0, this.pausa - dt);
    const { c, r } = this;
    // A fondo cambia cerca del corte; con poco gas, mucho antes. Al soltar de golpe se queda en la marcha y el motor frena, como en modo deportivo.
    this.animo = gas > this.animo ? gas : Math.max(gas, this.animo - dt / 3.5);
    if (this.pausa > 0) return;
    const g = this.animo;
    // Frenando no sube aunque le hayan soltado el gas: baja, y el motor ayuda a frenar.
    const frenan = Math.min(1, this.freno / FRENAN_G);
    const sube = Math.min(c.rpmCorte * 0.985, r.rpmRalenti * 2 + (c.rpmCorte * 0.985 - r.rpmRalenti * 2) * Math.min(1, 0.12 + g * 0.95 + (frenan > 0.1 ? 1 : 0)));
    // La caja mira su eje de salida: si las ruedas patinan, también sube.
    const wR = this.rpmRueda(this.marcha);
    if (this.rpm > sube && this.marcha < c.marchas.length && this.rpmRueda(this.marcha, this.tren.llanta * c.radioRuedaM) > sube * 0.9) {
      if (this.subir()) this.pausa = 0.35 + c.cambioMs / 1000;
    } else if (this.marcha > 1) {
      const abajo = this.rpmRueda(this.marcha - 1);
      if (wR < r.rpmRalenti * 1.7 + Math.max(gas, 0.7 * g, 0.9 * frenan) * c.rpmCorte * 0.3 && abajo < sube * 0.86 && this.bajar()) this.pausa = 0.35 + c.cambioMs / 1000;
    }
  }

  private cronometrar(p: NonNullable<Marcha['prueba']>, dt: number): void {
    if (this.sostiene > 0) return;
    p.t += dt;
    const kmh = this.velMs * 3.6;
    p.tope = Math.max(p.tope, kmh);
    if (p.a100 === null && kmh >= 100) p.a100 = p.t;
    if (p.a200 === null && kmh >= 200) {
      p.a200 = p.t;
      p.activa = false;
    }
    if (p.t > 45) p.activa = false;
  }
}
