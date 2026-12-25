// Taller de motores (F21) · el motor andando: arranca, sube y baja de vueltas, carga el turbo, cambia de marcha, mueve el carro y, si se le pide demasiado, se rompe.
// Un paso fijo de 1 ms. Sin DOM ni audio: devuelve su estado y los sucesos que oye el sonido.
import { APROVECHA_AGARRE, EMBRAGUE_QUEMA_C, convertidor, eficienciaTren, masaEmbragueKg, parCajaNm, parCardanNm, parDiferencialNm, parEmbragueNm, velocidadCriticaRpm, type IdEslabon } from './transmision';
import { eficienciaCaja } from './transmision/caja';
import { INTERNOS, type ConfigMotor } from './modelo';
import { HP_POR_KW, calcular, detonacion, parFrenoNm, parNm, presionBar, velocidadPistonMs, type ResultadoMotor } from './calculo';

export type Suceso = 'arranque' | 'enciende' | 'apaga' | 'cambio-sube' | 'cambio-baja' | 'soplo' | 'revienta' | 'no-enciende' | 'rompe-tren';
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
const GRAVEDAD = 9.81;
/** Parte del peso que va en las ruedas que empujan al acelerar. Supuesto. */
const PESO_ATRAS = 0.68;
/** Media área de frente × coeficiente × densidad del aire, en kg/m, para un carro. Supuesto. */
const ARRASTRE = 0.42;

export class Marcha {
  estado: EstadoMotor = 'apagado';
  rpm = 0;
  /** Grados girados por el cigüeñal desde que se encendió. Los siguen el dibujo, el temblor y el sonido. */
  grados = 0;
  /** Pedal, de 0 a 1. */
  gas = 0;
  freno = 0;
  /** ¿Está apretado el botón del óxido nitroso? */
  nitroso = false;
  /** Lo que queda en la botella, de 0 a 1, y lo que está entrando ahora. */
  botella = 1;
  chorro = 0;
  /** 0 es punto muerto. */
  marcha = 0;
  velMs = 0;
  bar = 0;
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
  automatica = true;
  cortando = false;
  patina = false;
  cambiando = 0;
  /** Prueba de arranque: tiempo en curso y lo que tardó en llegar a 100 y a 200 km/h. */
  prueba: { t: number; a100: number | null; a200: number | null; tope: number; activa: boolean } | null = null;
  /** Par que entrega ahora, en N·m. */
  par = 0;
  /** Banco de pruebas: sostiene el motor a estas vueltas, a fondo y con carga, sin mover el carro. `null`: suelto. */
  fijo: number | null = null;
  private r: ResultadoMotor;
  private resto = 0;
  private tArranque = 0;
  haciaMarcha = 0;
  private espera = 0;
  private gasAntes = 0;
  private sinSoplo = 0;
  private pausa = 0;
  private sucesos: Suceso[] = [];
  private c: ConfigMotor;
  private topes: { embrague: number; embragueKg: number; caja: number[]; cardan: number[]; diferencial: number[]; latigo: number; eficiencia: number };
  private tabla: { par: Float64Array; bar: Float64Array; atm: Float64Array; freno: Float64Array; paso: number; tope: number };

  constructor(c: ConfigMotor) {
    this.c = c;
    this.r = calcular(c);
    this.tabla = this.tabular();
    this.topes = this.medirTren();
  }

  get resultado(): ResultadoMotor {
    return this.r;
  }

  /** Cambia las piezas sin apagarlo: sigue girando con las nuevas. */
  configurar(c: ConfigMotor): ResultadoMotor {
    this.c = c;
    this.r = calcular(c);
    this.tabla = this.tabular();
    this.topes = this.medirTren();
    if (this.marcha > c.marchas.length) this.marcha = c.marchas.length;
    if (this.haciaMarcha > c.marchas.length) this.haciaMarcha = c.marchas.length;
    if (!this.r.enciende && this.estado === 'encendido') this.apagar();
    return this.r;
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
      eficiencia,
    };
  }

  /** Las curvas ya calculadas cada 1 % del giro: el paso de 1 ms solo interpola. */
  private tabular() {
    const n = 100;
    const tope = this.c.rpmCorte * 1.6;
    const paso = tope / n;
    const t = { par: new Float64Array(n + 2), bar: new Float64Array(n + 2), atm: new Float64Array(n + 2), freno: new Float64Array(n + 2), paso, tope };
    for (let i = 0; i < n + 2; i++) {
      const rpm = i * paso;
      t.bar[i] = presionBar(this.c, rpm);
      t.par[i] = parNm(this.c, rpm, t.bar[i]!);
      t.atm[i] = parNm(this.c, rpm, 0);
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
    this.dano = 0;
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

  /** Pide otra marcha (0 = punto muerto). No deja bajar a una que pase el motor de vueltas. */
  pedirMarcha(m: number): boolean {
    if (this.fijo !== null || m < 0 || m > this.c.marchas.length || m === this.haciaMarcha || this.cambiando > 0) return false;
    if (m > 0 && this.rpmRueda(m) > this.c.rpmCorte * 1.05) return false;
    const antes = this.marcha;
    this.haciaMarcha = m;
    if (m === 0 || antes === 0) {
      this.marcha = m;
      return true;
    }
    this.cambiando = this.c.cambioMs / 1000;
    if (this.estado === 'encendido') this.sucesos.push(m > antes ? 'cambio-sube' : 'cambio-baja');
    return true;
  }

  /** Vueltas a las que entra la fuerza a la caja. */
  get rpmCaja(): number {
    return this.marcha > 0 && this.cambiando === 0 ? this.rpmRueda(this.marcha) : this.rpm;
  }
  /** Vueltas del cardán: siguen a las ruedas. */
  get rpmCardan(): number {
    return ((this.velMs / this.c.radioRuedaM) * this.c.relacionFinal * 30) / Math.PI;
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
    this.automatica = true;
    this.prueba = { t: 0, a100: null, a200: null, tope: 0, activa: true };
  }

  terminarPrueba(): void {
    if (this.prueba) this.prueba.activa = false;
  }

  rpmRueda(m: number, v = this.velMs): number {
    return m > 0 ? ((v / this.c.radioRuedaM) * this.c.marchas[m - 1]! * this.c.relacionFinal * 30) / Math.PI : 0;
  }

  /** ¿Hay chispa ahora? No la hay apagado, en el corte ni en medio de un cambio hacia arriba. */
  get chispa(): boolean {
    return this.estado === 'encendido' && !this.cortando && !(this.c.acople === 'embrague' && this.cambiando > 0 && this.haciaMarcha > this.marcha);
  }

  /** ¿El cambio en curso es hacia una marcha más corta? */
  get bajando(): boolean {
    return this.haciaMarcha < this.marcha;
  }

  /**
   * Hasta qué fracción del corte caen las vueltas antes de volver la chispa. Con marcha, apenas; en punto muerto caen más cuanto más petardea, y el motor rebota contra el corte.
   */
  private get suelta(): number {
    if (this.marcha > 0) return 0.978;
    return this.c.combustible === 'diesel' ? 0.97 : Math.max(0.7, 0.97 - 0.32 * (this.c.petardeo / 100));
  }

  /** Gas que recibe de verdad: a fondo en la prueba y en el banco. */
  get gasReal(): number {
    return this.prueba?.activa || this.fijo !== null ? 1 : this.gas;
  }

  get inercia(): number {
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
    this.grados += this.rpm * 6 * dt;
    const { c, r } = this;
    const prueba = this.prueba?.activa ? this.prueba : null;
    const fijo = this.fijo !== null && this.estado === 'encendido';
    const gas = prueba || fijo ? 1 : this.gas;
    const vivo = this.estado === 'encendido';
    const J = this.inercia;
    let par = 0;
    // — Vueltas propias del motor —
    if (this.estado === 'arrancando') {
      this.tArranque += dt;
      // El motor de arranque se atora en cada compresión y se suelta tras ella.
      const objetivo = 230 + 55 * Math.sin((this.grados * this.c.cilindros * Math.PI) / 360);
      this.rpm += (objetivo - this.rpm) * Math.min(1, dt * 14);
      if (this.tArranque > 0.75) {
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
    if (this.cortando) this.cortando = this.rpm > c.rpmCorte * this.suelta;
    else if (this.rpm > c.rpmCorte) this.cortando = true;
    // — Turbo: tarda en cargar y se vacía al soltar —
    const meta = vivo ? this.en(this.tabla.bar, this.rpm) * Math.min(1, gas * 1.15) : 0;
    const tau = c.aspiracion === 'turbo' ? (meta > this.bar ? 0.12 + 0.55 * (c.turboTamano / 100) : 0.18) : 0.04;
    this.sinSoplo = Math.max(0, this.sinSoplo - dt);
    if (c.aspiracion === 'turbo' && this.sinSoplo === 0 && this.gasAntes > 0.5 && this.bar > 0.25 && (gas < 0.3 || this.cambiando > 0)) {
      this.sinSoplo = 0.4;
      this.sucesos.push('soplo');
    }
    if (Math.abs(gas - this.gasAntes) > 0.02) this.gasAntes += Math.sign(gas - this.gasAntes) * dt * 12;
    else this.gasAntes = gas;
    this.bar += (meta - this.bar) * Math.min(1, dt / tau);
    if (this.bar < 0.002) this.bar = 0;
    if (vivo) {
      const lleno = this.en(this.tabla.bar, this.rpm);
      const atm = this.en(this.tabla.atm, this.rpm);
      const conTurbo = lleno > 0.01 ? atm + (this.en(this.tabla.par, this.rpm) - atm) * Math.min(1, this.bar / lleno) : atm;
      const freno = this.en(this.tabla.freno, this.rpm);
      // En ralentí, el control mete justo el gas que hace falta; al encender, un poco de más (el salto de vueltas del arranque).
      this.espera = Math.max(0, this.espera - dt);
      const objetivo = r.rpmRalenti * (this.espera > 0 ? 1.9 : 1);
      const sostiene = Math.min(1, Math.max(0, (objetivo - this.rpm) / (0.12 * r.rpmRalenti) + 0.5));
      if (this.chispa) {
        const g = gas ** 0.85;
        par = (conTurbo + freno) * g - freno;
        const minimo = Math.min(conTurbo * 0.6, freno * 2.4) * sostiene - freno;
        par = Math.max(par, minimo);
      } else par = -freno;
      if (this.cambiando > 0 && this.haciaMarcha < this.marcha) {
        // Bajar de marcha: golpe de gas hasta las vueltas de la marcha nueva.
        const falta = Math.min(c.rpmCorte * 0.98, Math.max(r.rpmRalenti, this.rpmRueda(this.haciaMarcha))) - this.rpm;
        par = Math.min(Math.max(par, falta * 0.5), conTurbo);
      }
    } else if (this.rpm > 0) {
      // Al pararse, cada compresión lo frena a tirones: renquea el último medio giro.
      const renquea = this.rpm < 420 ? 1 + 1.6 * Math.abs(Math.sin((this.grados * c.cilindros * Math.PI) / 1440)) : 1;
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
    // — Caja: el cambio, el embrague y el carro —
    let parRueda = 0;
    if (this.cambiando > 0) {
      this.cambiando -= dt;
      if (this.haciaMarcha > this.marcha) {
        // Hacia arriba, el embrague doble lleva el motor a las vueltas de la marcha siguiente.
        const meta2 = Math.max(r.rpmRalenti, this.rpmRueda(this.haciaMarcha));
        this.rpm += (meta2 - this.rpm) * Math.min(1, (dt * 3.2) / Math.max(0.02, c.cambioMs / 1000));
      }
      if (this.cambiando <= 0) {
        this.cambiando = 0;
        this.marcha = this.haciaMarcha;
      }
    } else if (this.marcha > 0 && !this.trenRoto) {
      const rel = c.marchas[this.marcha - 1]! * c.relacionFinal;
      const wRueda = this.rpmRueda(this.marcha);
      const abre = r.rpmRalenti * 1.15;
      const muerde = wRueda > abre ? 1 : Math.min(1, Math.max(0, (this.rpm - abre) / Math.max(500, c.rpmCorte * 0.2)));
      const dw = ((this.rpm - wRueda) * Math.PI) / 30;
      const jCarro = (c.masaCarroKg * c.radioRuedaM ** 2) / (rel * rel);
      const jEq = 1 / (1 / J + 1 / jCarro);
      const topeSuelo = (APROVECHA_AGARRE[c.diferencial] * c.agarre * PESO_ATRAS * c.masaCarroKg * GRAVEDAD * c.radioRuedaM) / rel;
      const rigido = (0.25 * jEq * dw) / dt;
      let pasa: number;
      let quita: number;
      // El convertidor se bloquea desde segunda, cuando motor y caja ya giran casi iguales.
      const bloqueado = c.acople === 'convertidor' && c.convertidorBloqueo && this.marcha > 1 && wRueda > abre * 1.3 && Math.abs(this.rpm / wRueda - 1) < (this.resbala ? 0.12 : 0.3);
      if (c.acople === 'convertidor' && !bloqueado) {
        const p = convertidor(c.convertidorDiametroMm, this.rpm, wRueda);
        const cabe = Math.abs(p.parBombaNm) > Math.abs(rigido) ? Math.abs(rigido / p.parBombaNm) : 1;
        pasa = p.parTurbinaNm * cabe;
        quita = p.parBombaNm * cabe;
        this.resbala = true;
      } else {
        const tope = c.acople === 'convertidor' ? 1e9 : this.topes.embrague * (vivo ? muerde : wRueda > 50 ? 1 : 0);
        pasa = quita = Math.min(tope, Math.max(-tope, rigido));
        // Si el suelo cede antes, patinan las ruedas y no el embrague.
        this.resbala = Math.abs(rigido) > tope && Math.abs(dw) > 4 && tope < topeSuelo;
        if (c.acople === 'embrague' && tope < topeSuelo) this.embragueC += (Math.abs(pasa * dw) * dt) / (this.topes.embragueKg * 500);
      }
      this.patina = pasa > topeSuelo;
      if (this.patina && pasa === quita) quita = topeSuelo;
      pasa = Math.min(topeSuelo, Math.max(-topeSuelo, pasa));
      par -= quita;
      parRueda = pasa * rel * this.topes.eficiencia;
      this.desgastarTren(dt, Math.abs(pasa), wRueda);
    } else this.patina = this.resbala = false;
    this.embragueC += (AMBIENTE_C - this.embragueC) * (dt / 25);
    // El freno del banco se come justo el par que sobra; nunca lo deja llegar al corte.
    if (fijo) this.rpm += (Math.min(this.fijo!, c.rpmCorte * 0.985) - this.rpm) * Math.min(1, dt * 7);
    else this.rpm = Math.max(0, this.rpm + ((par / J) * dt * 30) / Math.PI);
    if (!vivo && this.rpm < 8) this.rpm = 0;
    const resiste = this.velMs > 0.01 ? c.masaCarroKg * GRAVEDAD * 0.012 + ARRASTRE * this.velMs ** 2 + this.freno * c.masaCarroKg * GRAVEDAD : 0;
    this.velMs = Math.max(0, this.velMs + ((parRueda / c.radioRuedaM - resiste) / (c.masaCarroKg * 1.04)) * dt);
    if (vivo && this.automatica && this.cambiando === 0 && this.marcha > 0) this.cajaSola(gas, dt);
    if (prueba) this.cronometrar(prueba, dt);
    if (vivo) this.desgastar(dt, gas);
  }

  /** Cada parte de la transmisión contra lo que aguanta. Pasada de su límite, se castiga; si dura, se parte. */
  private desgastarTren(dt: number, pasa: number, rpmCaja: number): void {
    const { c, topes } = this;
    const k = this.marcha - 1;
    const usos: [IdEslabon, number][] = [
      ['caja', pasa / topes.caja[k]!],
      ['cardan', pasa / topes.cardan[k]!],
      ['diferencial', pasa / topes.diferencial[k]!],
      ['latigo', rpmCaja / c.marchas[k]! / topes.latigo],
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
    if (this.pausa > 0) return;
    const { c, r } = this;
    // A fondo cambia cerca del corte; con poco gas, mucho antes.
    const sube = Math.min(c.rpmCorte * 0.985, r.rpmRalenti * 2 + (c.rpmCorte * 0.985 - r.rpmRalenti * 2) * Math.min(1, 0.12 + gas * 0.95));
    const wR = this.rpmRueda(this.marcha);
    if (this.rpm > sube && this.marcha < c.marchas.length && wR > sube * 0.9) {
      if (this.subir()) this.pausa = 0.35 + c.cambioMs / 1000;
    } else if (this.marcha > 1) {
      const abajo = this.rpmRueda(this.marcha - 1);
      if (wR < r.rpmRalenti * 1.7 + gas * c.rpmCorte * 0.3 && abajo < sube * 0.86 && this.bajar()) this.pausa = 0.35 + c.cambioMs / 1000;
    }
  }

  private cronometrar(p: NonNullable<Marcha['prueba']>, dt: number): void {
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
    const piston = velocidadPistonMs(c.carreraMm, this.rpm) / piezas.pistonMs - 1.02;
    const empuje = (Math.max(0, this.par) * 4 * Math.PI) / (this.r.cilindradaCm3 / 1e6) / 1e5 / piezas.empujeBar - 1.02;
    const de = gas > 0.6 ? detonacion(c, this.bar, c.nitrosoHp * this.chorro) - 2.5 : 0;
    const causas: [number, string][] = [
      [piston > 0 ? 0.15 + piston * 6 : 0, 'Una biela se partió: giró más rápido de lo que aguantan las piezas.'],
      [empuje > 0 ? 0.12 + empuje * 2.5 : 0, 'La culata voló: demasiado empuje para estas piezas.'],
      [de > 0 ? 0.05 + de * 0.06 : 0, 'Un pistón se fundió: el combustible detonaba.'],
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
