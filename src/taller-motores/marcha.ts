// Taller de motores (F21) · el motor andando: arranca, sube y baja de vueltas, carga el turbo, cambia de marcha, mueve el carro (con `tren-motriz.ts`) y, si se le pide demasiado, se rompe.
// Un paso fijo de 1 ms. Sin DOM ni audio: devuelve su estado y los sucesos que oye el sonido.
import { EMBRAGUE_QUEMA_C, eficienciaTren, masaEmbragueKg, parCajaNm, parCardanNm, parDiferencialNm, parEmbragueNm, velocidadCriticaRpm, type IdEslabon } from './transmision';
import { eficienciaCaja } from './transmision/caja';
import { INTERNOS, admiteDescanso, deCarter, despiertos, esGiratoria, esOpuesto, esRotativo, llevaValvulas, type ConfigMotor } from './modelo';
import { golpesPorCiclo } from './encendido';
import { JULIOS_POR_KWH, RINDE, bateriaKg, empujaNm, llevaElectrico, parElectricoNm } from './electrico';
import { TrenMotriz } from './tren-motriz';
import { rpmFlota, sinLevas } from './valvulas';
import { TURNO_S, aguantaPuntaMs, inerciaKgM2, puntaMs } from './giratoria';
import { HP_POR_KW, calcular, compresorBar, compresorPuesto, conFlote, detonacion, empujeBar, parFrenoNm, parNm, presionBar, turboBar, velocidadPistonMs, type ResultadoMotor } from './calculo';

export type Suceso = 'arranque' | 'enciende' | 'apaga' | 'cambio-sube' | 'cambio-baja' | 'mete' | 'saca' | 'engrana' | 'holgura' | 'soplo' | 'revienta' | 'no-enciende' | 'rompe-tren';
export type EstadoMotor = 'apagado' | 'arrancando' | 'encendido' | 'roto';

export const PASO_S = 0.001;
/** Por qué se rompe cada parte de la transmisión. */
const CAUSAS_TREN: Record<IdEslabon, string> = {
  embrague: 'El embrague se quemó: patinó demasiado. Ponle más diámetro u otro disco.',
  caja: 'Se partieron los dientes de la caja: demasiado par. Ponle engranes más grandes o más anchos.',
  cardan: 'El cardán se retorció hasta partirse. Hazlo más grueso o de un material más fuerte.',
  latigo: 'El cardán giró tan rápido que latigueó y se salió. Hazlo más corto, más grueso o más ligero.',
  diferencial: 'La corona del diferencial perdió los dientes. Ponle una más grande.',
};
const AMBIENTE_C = 25;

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
/** Lo que la salida lanzada sostiene el motor antes de soltar, en segundos. */
const SOSTIENE_S = 1.8;

/** La rotura propia de una estrella giratoria: la escena suelta un cilindro entero. */
export const SE_SOLTO = 'Un cilindro se soltó y salió volando: giraba más rápido de lo que aguantan sus tornillos.';

export class Marcha {
  estado: EstadoMotor = 'apagado';
  rpm = 0;
  /** Grados girados por el cigüeñal desde que se encendió. Los siguen el dibujo, el temblor y el sonido. */
  grados = 0;
  /** Pedal, de 0 a 1, y la mariposa, que lo sigue con un retraso corto. */
  gas = 0;
  aire = 0;
  freno = 0;
  /** ¿Está apretado el botón del óxido nitroso? */
  nitroso = false;
  /** Lo que queda en la botella, de 0 a 1, y lo que está entrando ahora. */
  botella = 1;
  chorro = 0;
  /** 0 es punto muerto. */
  marcha = 0;
  bar = 0;
  /** Vueltas desde las que las válvulas ya no siguen a la leva. */
  flotan = 1e9;
  /** De 0 a 1: a 1 el motor se rompe. */
  dano = 0;
  causa = '';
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
  cortando = false;
  cambiando = 0;
  /** Una estrella giratoria, con la chispa quitada por el interruptor. */
  callada = false;
  private turno = 0;
  /** 1 mientras la mitad de los cilindros descansa: pide que vaya suave un momento, y despiertan todos al pisarlo. */
  descanso: 0 | 1 = 0;
  private suave = 0;
  /** Prueba de arranque: tiempo en curso y lo que tardó en llegar a 100 y a 200 km/h. */
  prueba: { t: number; a100: number | null; a200: number | null; tope: number; activa: boolean } | null = null;
  /** Par que entrega ahora, en N·m. */
  par = 0;
  /** Lo que pone el motor eléctrico, en N·m: negativo cuando frena y recarga. La batería, de 0 a 1, y lo que se ha recuperado desde la última parada, en Wh. */
  electrico = 0;
  bateria = 1;
  recuperadoWh = 0;
  /** Banco de pruebas: sostiene el motor a estas vueltas, a fondo y con carga, sin mover el carro. `null`: suelto. */
  fijo: number | null = null;
  /** Salida lanzada: lo que falta para soltar, en segundos, y a cuántas vueltas espera. */
  sostiene = 0;
  rpmSalida = 0;
  private r: ResultadoMotor;
  private resto = 0;
  private tArranque = 0;
  haciaMarcha = 0;
  private espera = 0;
  private gasAntes = 0;
  private sinSoplo = 0;
  /** Lo que sopla cada uno ahora, en bar. */
  turbo = 0;
  sopla = 0;
  /** Cuánto agarra el embrague del compresor, y cuánto trabaja el anti-lag, de 0 a 1. */
  compresor = 0;
  antilag = 0;
  /** Lo cerca que está la turbina de deshacerse con el anti-lag: pasado 1, se empieza a romper. */
  rojo = 0;
  private pausa = 0;
  private sucesos: Suceso[] = [];
  private c: ConfigMotor;
  readonly tren = new TrenMotriz();
  /**
   * ¿Van las ruedas sobre el camino? En el taller no: el motor está solo en su banco, y al meterle marcha empuja unos rodillos que pesan como el carro y no resbalan. Las llantas, y con ellas
   * los derrapes, solo cuentan en el camino y mientras dura la salida a fondo.
   */
  enCamino = false;
  /** El cambio en curso: hacia dónde va (0 si sale de punto muerto), cuánto dura y si la marcha nueva ya entró. */
  private sentido = 0;
  private cambioDura = 0.1;
  private metida = true;
  private bloqueo = 0;
  private cuelga = 0;
  /** Lo fuerte que se viene manejando: sube con el gas y baja en unos segundos. */
  private animo = 0;
  private castigo = 0;
  private topes: { embrague: number; embragueKg: number; caja: number[]; cardan: number[]; diferencial: number[]; latigo: number };
  private rpmPatada = 0;
  private tabla: { par: Float64Array; bar: Float64Array; turbo: Float64Array; compresor: Float64Array; atm: Float64Array; freno: Float64Array; paso: number; tope: number };

  constructor(c: ConfigMotor) {
    this.c = c;
    this.r = calcular(c);
    this.tabla = this.tabular();
    this.topes = this.medirTren();
    this.cargarTren();
    this.rpmPatada = this.medirPatada();
    this.rpmSalida = this.medirSalida();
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

  /** Lo que le llega al embrague: el motor y su ayuda. */
  get parJunto(): number {
    return this.par + this.electrico;
  }

  get resultado(): ResultadoMotor {
    return this.r;
  }

  /** Cambia las piezas sin apagarlo: sigue girando con las nuevas. */
  configurar(c: ConfigMotor): ResultadoMotor {
    // El que entra no paga las vueltas del que estaba: un motor lento puesto en lugar de uno rápido no nace roto.
    if (c.rpmCorte !== this.c.rpmCorte) this.rpm = Math.min(this.rpm, c.rpmCorte);
    this.c = c;
    this.r = calcular(c);
    this.tabla = this.tabular();
    this.topes = this.medirTren();
    this.cargarTren();
    this.rpmPatada = this.medirPatada();
    this.rpmSalida = this.medirSalida();
    if (this.marcha > c.marchas.length) this.marcha = c.marchas.length;
    if (this.haciaMarcha > c.marchas.length) this.haciaMarcha = c.marchas.length;
    if (!this.r.enciende && this.estado === 'encendido') this.apagar();
    // Y al revés: uno rápido puesto en lugar de uno lento no se ahoga porque el otro giraba despacio, ni hereda su interruptor apretado.
    if (!esGiratoria(c)) this.callada = false;
    if (this.estado === 'encendido') this.rpm = Math.max(this.rpm, this.r.rpmRalenti * 0.7);
    return this.r;
  }

  /** La batería pesa, y la carga el carro. */
  private cargarTren(): void {
    const { c } = this;
    this.tren.configurar(llevaElectrico(c) ? { ...c, masaCarroKg: c.masaCarroKg + bateriaKg(c) } : c);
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

  encender(): void {
    if (this.estado !== 'apagado') return;
    this.estado = 'arrancando';
    this.tArranque = 0;
    this.sucesos.push('arranque');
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

  apagar(): void {
    this.fijo = null;
    if (this.estado === 'encendido' || this.estado === 'arrancando') {
      this.estado = 'apagado';
      this.sucesos.push('apaga');
    }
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
    this.botella = 1;
    this.bateria = 1;
    this.dano = 0;
    this.rojo = 0;
    this.fijo = null;
    this.causa = '';
    this.estado = 'apagado';
    this.rpm = 0;
    this.marcha = 0;
    this.haciaMarcha = 0;
    this.velMs = 0;
    this.cambiando = 0;
    this.prueba = null;
  }

  /** Pide otra marcha (0 = punto muerto). Con limitador, no deja bajar a una que pase el motor de vueltas; sin él, allá tú. */
  pedirMarcha(m: number): boolean {
    if (this.fijo !== null || m < 0 || m > this.c.marchas.length || m === this.haciaMarcha || this.cambiando > 0) return false;
    if (m > 0 && this.rpmRueda(m) > this.c.rpmCorte * (this.c.limitador ? 1.05 : 1.6)) return false;
    const antes = this.marcha;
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
    this.cambiando = this.cambioDura;
    this.metida = false;
    if (vivo) this.sucesos.push(antes === 0 ? 'mete' : m > antes ? 'cambio-sube' : 'cambio-baja');
    return true;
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
    return m > 0 ? ((v / this.c.radioRuedaM) * this.c.marchas[m - 1]! * this.c.relacionFinal * 30) / Math.PI : 0;
  }

  /** ¿Hay chispa ahora? No la hay apagado, en el corte ni en medio de un cambio hacia arriba. */
  get chispa(): boolean {
    return this.estado === 'encendido' && !this.cortando && !(this.c.acople === 'embrague' && this.subiendo) && !this.callada;
  }

  /** ¿El cambio en curso es hacia una marcha más larga? */
  get subiendo(): boolean {
    return this.cambiando > 0 && this.sentido > 0;
  }

  /** ¿El cambio en curso es hacia una marcha más corta? */
  get bajando(): boolean {
    return this.cambiando > 0 && this.sentido < 0;
  }

  /**
   * Hasta qué fracción del corte caen las vueltas antes de volver la chispa. Con marcha, apenas; en punto muerto rebota unas ocho veces por segundo, siempre dentro del rojo.
   */
  private get suelta(): number {
    if (this.marcha > 0) return 0.978;
    return this.c.combustible === 'diesel' ? 0.97 : 0.975 - 0.03 * (this.c.petardeo / 100);
  }

  /** Gas que recibe de verdad: a fondo en la prueba y en el banco. */
  get gasReal(): number {
    return this.prueba?.activa || this.fijo !== null ? 1 : this.gas;
  }

  get inercia(): number {
    if (esGiratoria(this.c)) return inerciaKgM2(this.c, this.r.masaKg);
    return 0.02 * this.c.volanteKg + 0.032 * (this.r.cilindradaCm3 / 1000) ** 1.2 + 0.006;
  }

  sacarSucesos(): Suceso[] {
    const s = this.sucesos;
    this.sucesos = [];
    return s;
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
    this.grados += this.rpm * 6 * dt;
    const { c, r } = this;
    const prueba = this.prueba?.activa ? this.prueba : null;
    const fijo = this.fijo !== null && this.estado === 'encendido';
    const pedal = prueba || fijo ? 1 : this.gas;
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
    const J = this.inercia;
    let par = 0;
    /** Control de tracción de la salida a fondo: qué parte de la fuerza deja pasar. */
    let deja = 1;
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
      return;
    }
    // En la salida lanzada el corte baja a las vueltas de espera, y ahí rebota.
    const espera = this.sostiene > 0;
    if (espera) this.sostiene = Math.max(0, this.sostiene - dt);
    const tope = espera ? this.rpmSalida : c.rpmCorte;
    const conTope = c.limitador || espera;
    if (this.cortando) this.cortando = this.rpm > tope * this.suelta;
    else if (this.rpm > tope && conTope) this.cortando = true;
    if (!conTope) this.cortando = false;
    // — Compresor: atado al motor, responde con él. Turbo: tarda en cargar y se vacía al soltar —
    const abierto = vivo ? Math.min(1, gas * 1.15) : 0;
    const despierto = vivo && c.antilag && (gas < 0.3 || this.cambiando > 0 || espera) && this.rpm > ANTILAG_DESDE * c.rpmCorte;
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
    if (!c.antilag && this.sinSoplo === 0 && this.gasAntes > 0.5 && this.turbo > 0.25 && (gas < 0.3 || this.cambiando > 0)) {
      this.sinSoplo = 0.4;
      this.sucesos.push('soplo');
    }
    if (Math.abs(gas - this.gasAntes) > 0.02) this.gasAntes += Math.sign(gas - this.gasAntes) * dt * 12;
    else this.gasAntes = gas;
    this.bar = Math.max(this.turbo, this.sopla);
    if (this.bar < 0.002) this.bar = this.turbo = this.sopla = 0;
    this.compresor = compresorPuesto(this.en(this.tabla.compresor, this.rpm), this.turbo);
    // Una vez dormidos aguantan un poco más de gas: si no, irían y vendrían a cada rato.
    const suave = vivo && c.descansa && admiteDescanso(c) && despiertos(c) > 1 && gas < (this.descanso ? 0.4 : 0.3) && this.cambiando === 0 && !espera && this.rpm > r.rpmRalenti * 1.35 && this.rpm < 0.62 * c.rpmCorte;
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
      if (this.chispa) {
        const g = gas ** 0.85;
        par = (conTurbo + freno) * g - freno;
        const minimo = Math.min(conTurbo * 0.6, freno * 2.4) * sostiene - freno;
        par = Math.max(par, minimo);
      } else par = -freno;
      if (this.cambiando > 0 && !this.subiendo && this.velMs > 1) {
        // Bajar de marcha (o meterla rodando): golpe de gas hasta las vueltas de la marcha nueva.
        const falta = limita(this.rpmRueda(this.haciaMarcha), r.rpmRalenti, c.rpmCorte * 0.98) - this.rpm;
        if (falta > 0) par = Math.min(Math.max(par, (falta * J * RAD_S) / (0.22 * this.cambioDura)), conTurbo);
      }
      // La salida a fondo lleva control de tracción: quita gas cuando la llanta corre de más.
      if (prueba) deja = limita(1 - (this.tren.deslizaMs - 0.9 - 0.05 * this.velMs) / 2.2, 0.05, 1);
      if (par > 0) par *= deja;
    } else if (this.rpm > 0) {
      // Al pararse, cada compresión lo frena a tirones: renquea el último medio giro.
      const renquea = this.rpm < 420 ? 1 + 1.6 * Math.abs(Math.sin((this.grados * golpesPorCiclo(c) * Math.PI) / 1440)) : 1;
      par = -(this.en(this.tabla.freno, this.rpm) + 3) * renquea;
    }
    // — Óxido nitroso: solo entra a fondo, ya girando y con botella —
    const abre = this.nitroso && c.nitrosoHp > 0 && this.chispa && gas > 0.6 && this.botella > 0 && this.rpm > c.rpmCorte * 0.3;
    this.chorro += ((abre ? 1 : 0) - this.chorro) * Math.min(1, dt / 0.04);
    if (this.chorro < 0.002) this.chorro = 0;
    if (abre) this.botella = Math.max(0, this.botella - (dt * NITROSO_KGS * c.nitrosoHp) / 100 / c.botellaKg);
    else if (!this.nitroso) this.botella = Math.min(1, this.botella + dt / 6); // Se rellena sola al soltarlo: aquí es gratis.
    if (this.chorro > 0 && this.chispa) par += (this.chorro * (c.nitrosoHp / HP_POR_KW) * 30000) / Math.PI / Math.max(500, this.rpm);
    this.par = par;
    if (llevaElectrico(c)) par += this.ayudar(dt, vivo && !espera ? pide : -1, deja);
    else this.electrico = 0;
    // — De la caja al suelo —
    par -= this.mover(dt, par, J, vivo);
    this.embragueC += (AMBIENTE_C - this.embragueC) * (dt / 25);
    // El freno del banco se come justo el par que sobra; nunca lo deja llegar al corte.
    if (fijo) this.rpm += (Math.min(this.fijo!, c.rpmCorte * 0.985) - this.rpm) * Math.min(1, dt * 7);
    else this.rpm = Math.max(0, this.rpm + ((par / J) * dt * 30) / Math.PI);
    if (!vivo && this.rpm < 8) this.rpm = 0;
    if (vivo && this.automatica && this.cambiando === 0 && this.marcha > 0) this.cajaSola(pide, dt);
    if (prueba) this.cronometrar(prueba, dt);
    if (vivo) this.desgastar(dt, gas);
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
  private ayudar(dt: number, gas: number, deja: number): number {
    const { c, r } = this;
    const suelto = this.marcha === 0 || this.trenRoto !== null || (this.cambiando > 0 && c.acople === 'embrague');
    let meta = 0;
    if (gas > 0.05 && !this.cortando && (this.fijo !== null || !suelto)) {
      // Casi vacía, afloja poco a poco.
      meta = empujaNm(c, this.rpm, gas, this.par, r.parMaxNm) * deja * Math.min(1, this.bateria / 0.03);
    } else if (gas >= 0 && gas <= 0.05 && !suelto && this.bateria < 1) {
      // Suelta el gas y frena el carro a través de la caja. Cerca del ralentí se retira para no ahogar el motor.
      const fuerza = c.recupera / 100;
      meta = -parElectricoNm(c, this.rpm) * (fuerza + (1 - fuerza) * this.freno) * limita((this.rpm / r.rpmRalenti - 1.25) / 0.5, 0, 1);
    }
    this.electrico += (meta - this.electrico) * Math.min(1, dt / 0.03);
    if (Math.abs(this.electrico) < 0.05) this.electrico = 0;
    const julios = this.electrico * this.rpm * RAD_S * dt;
    const parado = this.velMs < 0.5;
    if (parado) this.recuperadoWh = 0;
    // En el banco está enchufado: no se gasta.
    if (this.fijo === null) {
      if (parado && this.gasReal < 0.05) this.bateria += dt / ENCHUFADA_S;
      const sale = julios > 0 ? julios / RINDE : julios * RINDE;
      this.bateria = limita(this.bateria - sale / (c.bateriaKwh * JULIOS_POR_KWH), 0, 1);
      this.recuperadoWh -= Math.min(0, sale) / 3600;
    }
    return this.electrico;
  }

  /** El cambio en curso, el embrague y el tren. Devuelve el par que le quitan al motor. */
  private mover(dt: number, par: number, J: number, vivo: boolean): number {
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
          if (c.acople === 'embrague' || vieja === 0) tren.engranar(c.marchas[this.marcha - 1]! * c.relacionFinal);
          if (vivo) this.sucesos.push('engrana');
        }
      }
    }
    if (this.marcha === 0 || this.trenRoto || this.sostiene > 0) {
      this.embrague = this.cambiando > 0 || this.sostiene > 0 ? 0 : 1;
      this.resbala = false;
      this.bloqueo = 0;
      tren.suelto(dt, w, this.sostiene > 0 ? 1 : this.freno);
      return 0;
    }
    let relacion = c.marchas[this.marcha - 1]! * c.relacionFinal;
    // Un dos tiempos fuera de su banda no jala: con gas, el embrague patina hasta que entra la patada.
    // En la salida lanzada el embrague patina lo justo para que el motor no se caiga de sus vueltas.
    const lanzada = c.salidaLanzada && this.prueba?.activa === true;
    const abre = Math.max(r.rpmRalenti * 1.15 + (this.rpmPatada - r.rpmRalenti * 1.15) * Math.min(1, this.aire * 1.1), lanzada ? 0.72 * this.rpmSalida : 0);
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
      const objetivo = this.metida ? muerde : 0;
      const cambioS = c.cambioMs / 1000;
      const cierraS = wRueda > abre ? limita(0.5 * cambioS, 0.03, 0.25) : 0.22;
      this.embrague += limita(objetivo - this.embrague, -dt / Math.max(0.012, 0.12 * cambioS), dt / cierraS);
      capacidadNm = this.topes.embrague * this.embrague;
      // La caja automática deja el embrague apenas rozando: sin gas, el carro camina solo hasta que pisas el freno.
      if (this.automatica && vivo && this.metida && this.freno < 0.05 && wRueda < r.rpmRalenti * 0.97 && this.rpm > r.rpmRalenti * 0.9) capacidadNm = Math.max(capacidadNm, tren.parArrastreNm(relacion));
    }
    const dw = w - tren.eje;
    const quita = tren.paso(dt, w, par, J, { relacion, capacidadNm, convertidorMm: c.acople === 'convertidor' ? c.convertidorDiametroMm : null }, this.freno);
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
    const k = this.marcha - 1;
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

  private cajaSola(gas: number, dt: number): void {
    this.pausa = Math.max(0, this.pausa - dt);
    const { c, r } = this;
    // A fondo cambia cerca del corte; con poco gas, mucho antes. Al soltar de golpe se queda en la marcha y el motor frena, como en modo deportivo.
    this.animo = gas > this.animo ? gas : Math.max(gas, this.animo - dt / 3.5);
    if (this.pausa > 0) return;
    const g = this.animo;
    const sube = Math.min(c.rpmCorte * 0.985, r.rpmRalenti * 2 + (c.rpmCorte * 0.985 - r.rpmRalenti * 2) * Math.min(1, 0.12 + g * 0.95));
    // La caja mira su eje de salida: si las ruedas patinan, también sube.
    const wR = this.rpmRueda(this.marcha);
    if (this.rpm > sube && this.marcha < c.marchas.length && this.rpmRueda(this.marcha, this.tren.llanta * c.radioRuedaM) > sube * 0.9) {
      if (this.subir()) this.pausa = 0.35 + c.cambioMs / 1000;
    } else if (this.marcha > 1) {
      const abajo = this.rpmRueda(this.marcha - 1);
      if (wR < r.rpmRalenti * 1.7 + Math.max(gas, 0.7 * g) * c.rpmCorte * 0.3 && abajo < sube * 0.86 && this.bajar()) this.pausa = 0.35 + c.cambioMs / 1000;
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

  private desgastar(dt: number, gas: number): void {
    const { c } = this;
    const piezas = INTERNOS[c.internos];
    const piston = velocidadPistonMs(c, this.rpm) / piezas.pistonMs - 1.02;
    const empuje = empujeBar(c, Math.max(0, this.par), this.r.cilindradaCm3) / piezas.empujeBar - 1.02;
    const de = gas > 0.6 ? detonacion(c, this.bar, c.nitrosoHp * this.chorro) - 2.5 : 0;
    const flota = this.rpm / this.flotan - 1;
    const punta = esGiratoria(c) ? puntaMs(c, this.rpm) / aguantaPuntaMs(c) - 1.02 : 0;
    const rotor = esRotativo(c);
    const causas: [number, string][] = [
      [flota > 0 ? 0.08 + flota * 3 : 0, rotor ? 'Los sellos del rotor saltaron: a esas vueltas ya no se pegan a la carcasa. Sube el corte o vuelve a poner el limitador.' : llevaValvulas(c) ? `Las válvulas flotaron: a esas vueltas ${sinLevas(c) ? 'los actuadores no alcanzan' : 'el resorte no alcanza'} a cerrarlas y un pistón les pegó. ${this.flotan < c.rpmCorte ? (sinLevas(c) ? 'Ponlas de titanio o más chicas.' : 'Resortes más fuertes o válvulas de titanio.') : 'Sube el corte o vuelve a poner el limitador.'}` : 'El pistón se pegó al cilindro: a esas vueltas la mezcla ya no alcanza a aceitarlo. Sube el corte o vuelve a poner el limitador.'],
      [piston > 0 ? 0.15 + piston * 6 : 0, rotor ? 'Un sello del rotor se partió: giró más rápido de lo que aguantan las piezas.' : 'Una biela se partió: giró más rápido de lo que aguantan las piezas.'],
      [empuje > 0 ? 0.12 + empuje * 2.5 : 0, rotor ? 'La carcasa se rajó: demasiado empuje para estas piezas.' : esOpuesto(c) ? 'El cilindro se rajó por el medio: demasiado empuje para estas piezas.' : 'La culata voló: demasiado empuje para estas piezas.'],
      [punta > 0 ? 0.2 + punta * 6 : 0, SE_SOLTO],
      [this.rojo > 1 ? 0.22 : 0, 'La turbina se deshizo: el anti-lag la tuvo al rojo demasiado tiempo. Dale gas de vez en cuando para que se enfríe.'],
      [de > 0 ? 0.05 + de * 0.06 : 0, rotor ? 'El combustible detonaba y arrancó los sellos del rotor.' : 'Un pistón se fundió: el combustible detonaba.'],
    ];
    const peor = causas.reduce((a, b) => (b[0] > a[0] ? b : a));
    this.dano = Math.max(0, Math.min(c.irrompible ? 0.99 : 1, this.dano + (peor[0] > 0 ? peor[0] : -0.08) * dt));
    if (this.dano >= 1) {
      this.estado = 'roto';
      this.causa = peor[1];
      this.marcha = this.haciaMarcha = 0;
      this.terminarPrueba();
      this.sucesos.push('revienta');
    }
  }
}
