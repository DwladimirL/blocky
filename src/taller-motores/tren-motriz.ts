// Taller de motores (F21) · lo que hay entre el motor y el suelo, con su inercia y su elasticidad: el embrague o el convertidor agarran el eje de entrada de la caja, los ejes se
// tuercen como un resorte con un poco de holgura, y las llantas agarran o patinan. De aquí salen los tirones al cambiar y al soltar el gas. Puro.
//
// Va por piezas, para que un vehículo que ya tiene su propia física use solo las que le hacen falta:
//   · `EjesTren`: del motor a la corona del diferencial. No sabe de ruedas ni de carro.
//   · `LlantaMotriz`: una rueda contra el suelo. Tampoco sabe de carro: le dicen a qué velocidad pasa el suelo y cuánto agarra, y contesta con cuánta fuerza lo empuja.
//   · `TrenDosRuedas`: los ejes, el diferencial y sus dos ruedas, sin carro.
//   · `TrenMotriz`: el carro del taller, que va siempre recto: los ejes, una sola llanta que hace de las dos, y su peso.
// Todo pide pasos de 1 ms: con uno de 1/60 s la cuenta se vuelve inestable.
import { APROVECHA_AGARRE, convertidor, eficienciaTren, torsionGrados, traspasoMaxNm, type ConfigTransmision } from './transmision';

const GRAVEDAD = 9.81;
/** Parte del peso que va en las ruedas que empujan al acelerar. Supuesto. */
const PESO_ATRAS = 0.68;
/** Media área de frente × coeficiente × densidad del aire, en kg/m, para un carro. Supuesto. */
const ARRASTRE = 0.42;
const RODADURA = 0.012;
/** Resorte de los semiejes y las llantas para un carro de 1600 kg, en N·m por radián en las ruedas. Supuesto: da un vaivén de 3 a 8 veces por segundo, lo corriente. */
const RESORTE = 25000;
/** Lo que giran los dientes antes de tocarse, a cada lado, en radianes a la entrada de la caja. */
const HOLGURA = 0.035;
/** Qué tan rápido se apaga el vaivén: 1 no deja ni uno. */
const AMORTIGUA = 0.16;
/** El acople de goma de un banco lo apaga casi en el primero. */
const AMORTIGUA_BANCO = 0.75;

/** Lo que el suelo y el aire frenan a un carro que va suelto, en N. */
export const resisteN = (masaKg: number, v: number): number => masaKg * GRAVEDAD * RODADURA + ARRASTRE * v ** 2;

/** Resorte de los semiejes y las llantas de un vehículo de ese peso y esas ruedas, en N·m por radián en las ruedas. */
export const semiejesNmRad = (masaKg: number, radioM: number): number => RESORTE * (masaKg / 1600) * (radioM / 0.33) ** 2;

export interface AgarreMotor {
  /** Vueltas de entrada de la caja por cada una de las ruedas. 0 es punto muerto; negativa, reversa. */
  relacion: number;
  /** Par más grande que pasa el embrague ahora, en N·m. */
  capacidadNm: number;
  /** Diámetro del convertidor, si lo lleva. */
  convertidorMm: number | null;
}

/** Del motor a la corona: el acople y los ejes que se tuercen. Gira siempre en el sentido del motor; en reversa, lo que cambia de sentido es la salida. */
export class EjesTren {
  /** Giro del eje de entrada de la caja, en rad/s. */
  eje = 0;
  /** Lo torcido que van los ejes, en radianes a la entrada de la caja, y el par que pasa por ellos: positivo si el motor empuja. */
  torsion = 0;
  parEjeNm = 0;
  /** ¿Patina el embrague? */
  resbala = false;
  /** Velocidad del último choque de dientes al recorrer la holgura, en rad/s; quien lo lee lo pone en 0. */
  choque = 0;
  amortigua = AMORTIGUA;
  private lado = 0;
  private resorte = RESORTE;
  /** La última relación que se puso; 0 si viene de punto muerto. */
  private puesta = 0;

  /** `semiejes`: lo que devuelve `semiejesNmRad`. */
  configurar(t: ConfigTransmision, semiejes: number): void {
    // El cardán va en serie con los semiejes: largo y delgado, se tuerce más.
    const cardan = (180 / Math.PI / torsionGrados(t, 1)) * t.relacionFinal ** 2;
    this.resorte = 1 / (1 / semiejes + 1 / cardan);
  }

  /** Entra una marcha: el eje de entrada ya gira con las ruedas y nada va torcido. */
  engranar(relacion: number, wSalida: number): void {
    this.puesta = relacion;
    this.eje = wSalida * relacion;
    this.torsion = this.parEjeNm = 0;
    this.lado = 0;
  }

  /** Nada conectado a las ruedas: el eje de entrada gira con el motor. Para volver a meter marcha hay que llamar a `engranar`. */
  soltar(wMotor: number): void {
    this.eje = wMotor;
    this.torsion = this.parEjeNm = 0;
    this.lado = 0;
    this.resbala = false;
  }

  /**
   * Un paso. `par` es el que da el motor e `inercia`, la suya; `wSalida`, el giro de la corona en rad/s (con dos ruedas, su promedio) y `jSalida`, la inercia de lo que mueve, en kg·m².
   * Devuelve el par que el tren le quita al motor; el que sale a las ruedas es `parEjeNm` × relación. Al salir de punto muerto o cambiar de sentido, la marcha entra sola con `engranar`.
   */
  paso(dt: number, wMotor: number, par: number, inercia: number, a: AgarreMotor, wSalida: number, jSalida = Infinity): number {
    if (a.relacion === 0) {
      this.soltar(wMotor);
      this.puesta = 0;
      return 0;
    }
    if (this.puesta * a.relacion <= 0) this.engranar(a.relacion, wSalida);
    this.puesta = a.relacion;
    const jEje = 0.06 * inercia + 0.003;
    // — Los ejes: un resorte con holgura —
    const wRueda = wSalida * a.relacion;
    const vuelta = this.eje - wRueda;
    this.torsion += vuelta * dt;
    // Los topes cuidan el paso fijo cuando la relación es muy larga y el resorte se ve durísimo, o cuando las ruedas pesan muy poco.
    const k = Math.min(this.resorte / a.relacion ** 2, (0.2 * jEje) / dt ** 2, (0.2 * jSalida) / (a.relacion * dt) ** 2);
    const lado = this.torsion > HOLGURA ? 1 : this.torsion < -HOLGURA ? -1 : 0;
    if (lado !== 0 && lado !== this.lado) {
      this.choque = Math.max(this.choque, Math.abs(vuelta));
      this.lado = lado;
    }
    const roza = Math.min(2 * this.amortigua * Math.sqrt(k * (inercia + jEje)), (0.4 * jEje) / dt, (0.4 * jSalida) / (a.relacion ** 2 * dt));
    this.parEjeNm = lado === 0 ? 0 : k * (this.torsion - lado * HOLGURA) + roza * vuelta;
    // — El acople: lo que haría falta para que motor y eje giren iguales, hasta donde aguante —
    const dw = wMotor - this.eje;
    const jEq = (inercia * jEje) / (inercia + jEje);
    const iguala = (gana: number) => jEq * ((gana * dw) / dt + par / inercia + this.parEjeNm / jEje);
    let quita = 0;
    let da = 0;
    if (a.convertidorMm !== null) {
      const p = convertidor(a.convertidorMm, (wMotor * 30) / Math.PI, (this.eje * 30) / Math.PI);
      const tope = iguala(0.5);
      const cabe = p.parBombaNm === 0 ? 0 : Math.min(1, Math.max(0, tope / p.parBombaNm));
      quita = p.parBombaNm * cabe;
      da = p.parTurbinaNm * cabe;
    }
    const falta = iguala(0.25) - quita;
    const pasa = Math.min(a.capacidadNm, Math.max(-a.capacidadNm, falta));
    this.resbala = Math.abs(falta) > a.capacidadNm && Math.abs(dw) > 4;
    quita += pasa;
    da += pasa;
    this.eje += ((da - this.parEjeNm) / jEje) * dt;
    return quita;
  }
}

export interface MedidaRueda {
  radioM: number;
  /** Con su llanta y lo que gire con ella, en kg·m². */
  inerciaKgM2: number;
}

/**
 * Una llanta contra el suelo: agarra con un poco de corrimiento y, pasada de su tope, patina y agarra menos. Como agarra corriendo, frenada en una cuesta baja muy despacio: detener del
 * todo un vehículo parado le toca a quien lleva su física.
 */
export class LlantaMotriz {
  /** Su giro en rad/s: positivo hacia adelante. */
  giro = 0;
  /** Cuánto corre de más sobre el suelo, en m/s: positivo hacia adelante. */
  deslizaMs = 0;
  /** Gira más rápido de lo que agarra, hacia adelante o en reversa. */
  patina = false;
  /** Con cuánta fuerza empuja al vehículo hacia adelante, en N. */
  fuerzaN = 0;
  radioM = 0.33;
  inerciaKgM2 = 1.5;

  configurar(m: MedidaRueda): void {
    this.radioM = m.radioM;
    this.inerciaKgM2 = m.inerciaKgM2;
  }

  /** Gira a la par de un suelo que pasa a esa velocidad. */
  rodar(velMs: number): void {
    this.giro = velMs / this.radioM;
  }

  /** `par` es el del eje; `velMs`, la del suelo bajo la rueda; `topeN`, lo más que agarra (0 en el aire), y `frenoNm`, lo que aprieta el freno, que para la rueda y no la devuelve. */
  paso(dt: number, par: number, velMs: number, topeN: number, frenoNm = 0): void {
    const { radioM: r, inerciaKgM2: j } = this;
    const s = this.giro * r - velMs;
    this.deslizaMs = s;
    const agarra = 1 + 0.06 * Math.abs(velMs);
    const tope = topeN * (1 - 0.13 * Math.min(1, Math.max(0, (Math.abs(s) - agarra) / 6)));
    const pide = ((0.35 * j) / (r * r * dt)) * s;
    const f = Math.min(tope, Math.max(-tope, pide));
    this.patina = Math.abs(pide) > tope && s * Math.sign(this.giro) > agarra * (this.patina ? 1 : 1.6);
    this.fuerzaN = f;
    this.giro += ((par - f * r) / j) * dt;
    if (frenoNm > 0) this.giro = Math.sign(this.giro) * Math.max(0, Math.abs(this.giro) - (frenoNm / j) * dt);
  }
}

export interface SueloRueda {
  /** A qué velocidad pasa el suelo bajo la rueda, en m/s: en curva, la de afuera va más rápido. Negativa si el vehículo va hacia atrás. */
  velMs: number;
  /** Lo más que agarra, en N: peso que carga × agarre. 0 si va en el aire o se soltó. */
  topeN: number;
  frenoNm?: number;
}

/** Los ejes, un diferencial y sus dos ruedas, sin carro: la fuerza de cada una contra el suelo queda en `ruedas[i].fuerzaN`. */
export class TrenDosRuedas {
  readonly ejes = new EjesTren();
  readonly ruedas: readonly [LlantaMotriz, LlantaMotriz] = [new LlantaMotriz(), new LlantaMotriz()];
  /** Par que llega a las dos ruedas juntas, ya con lo que se pierde en el camino: negativo en reversa o al frenar con el motor. */
  parRuedasNm = 0;
  /** Lo que el diferencial le quita a la primera rueda para dárselo a la segunda, en N·m. */
  traspasoNm = 0;
  private eficiencia = 0.95;
  private t: Pick<ConfigTransmision, 'diferencial' | 'coronaMm'> = { diferencial: 'abierto', coronaMm: 160 };

  /** `semiejes`: lo que devuelve `semiejesNmRad`. */
  configurar(t: ConfigTransmision, ruedas: readonly [MedidaRueda, MedidaRueda], semiejes: number): void {
    this.t = { diferencial: t.diferencial, coronaMm: t.coronaMm };
    this.eficiencia = eficienciaTren(t);
    this.ejes.configurar(t, semiejes);
    this.ruedas.forEach((x, i) => x.configurar(ruedas[i]!));
  }

  /** Giro de la corona, en rad/s: el promedio de las dos ruedas, sea cual sea el diferencial. */
  get corona(): number {
    return (this.ruedas[0].giro + this.ruedas[1].giro) / 2;
  }

  /** Un paso de 1 ms, en cualquier marcha, punto muerto o reversa. Devuelve el par que el tren le quita al motor. */
  paso(dt: number, wMotor: number, par: number, inercia: number, a: AgarreMotor, suelo: readonly [SueloRueda, SueloRueda]): number {
    const [x, y] = this.ruedas;
    const quita = this.ejes.paso(dt, wMotor, par, inercia, a, this.corona, x.inerciaKgM2 + y.inerciaKgM2);
    const { parEjeNm } = this.ejes;
    // Empujando se pierde algo en los dientes; al frenar con el motor, las ruedas ponen de más.
    this.parRuedasNm = parEjeNm * a.relacion * (parEjeNm > 0 ? this.eficiencia : 1 / this.eficiencia);
    this.ruedas.forEach((l, i) => l.paso(dt, this.parRuedasNm / 2, suelo[i]!.velMs, suelo[i]!.topeN, suelo[i]!.frenoNm));
    // El abierto da lo mismo a las dos. Los otros quitan a la rápida lo que haría falta para que giren iguales, hasta donde puedan.
    const tope = traspasoMaxNm(this.t, this.parRuedasNm);
    const falta = (x.giro - y.giro) / (dt * (1 / x.inerciaKgM2 + 1 / y.inerciaKgM2));
    this.traspasoNm = Math.min(tope, Math.max(-tope, falta));
    x.giro -= (this.traspasoNm / x.inerciaKgM2) * dt;
    y.giro += (this.traspasoNm / y.inerciaKgM2) * dt;
    return quita;
  }
}

/** Lo que hay que saber del carro del taller, además de su transmisión. */
export interface CarroRecto extends ConfigTransmision {
  masaCarroKg: number;
  radioRuedaM: number;
  /** Cuánto agarran las llantas: 1 aguanta de lado su propio peso. */
  agarre: number;
  /** Con las cuatro ruedas empujando, agarra todo el peso y no solo el de atrás. */
  traccion?: 'atras' | 'cuatro';
}

/** El carro del taller: va recto, así que sus dos ruedas motrices son una sola llanta, y el diferencial solo cambia cuánto agarre se aprovecha. */
export class TrenMotriz {
  velMs = 0;
  /** Empujón que siente el carro, en g. */
  empujeG = 0;
  /** Parte del peso del carro que aprovechan ahora las ruedas que empujan: cambia en lomas, frenadas y curvas. `null` es lo de una recta plana. */
  pisa: number | null = null;
  /** Lo que lo frenan la cuesta y la curva, en N: negativa de bajada. */
  jalaN = 0;
  /** Lo que de verdad llega a las ruedas, encima de lo que se come cada diferencial: lo pone quien conoce el carro. 1 es no perder nada más. */
  rinde = 1;
  private readonly ejes = new EjesTren();
  private readonly rueda = new LlantaMotriz();
  private masa = 1600;
  private agarraN = 1;
  private pisaPlano = PESO_ATRAS;
  private eficiencia = 0.95;
  private rodillos = false;

  /** Giro del eje de entrada de la caja y de las ruedas que empujan, en rad/s. */
  get eje(): number {
    return this.ejes.eje;
  }
  get llanta(): number {
    return this.rueda.giro;
  }
  get torsion(): number {
    return this.ejes.torsion;
  }
  get parEjeNm(): number {
    return this.ejes.parEjeNm;
  }
  get deslizaMs(): number {
    return this.rueda.deslizaMs;
  }
  get patina(): boolean {
    return this.rueda.patina;
  }
  /** Con cuánta fuerza empujan las llantas al carro, en N. */
  get empujaN(): number {
    return this.rueda.fuerzaN;
  }
  /** Las ruedas van sujetas a los rodillos de un banco, que pesan lo que el carro: giran a la par y nunca resbalan. */
  get enRodillos(): boolean {
    return this.rodillos;
  }
  set enRodillos(si: boolean) {
    this.rodillos = si;
    this.ejes.amortigua = si ? AMORTIGUA_BANCO : AMORTIGUA;
  }
  get resbala(): boolean {
    return this.ejes.resbala;
  }
  /** Velocidad del último choque de dientes, en rad/s; quien lo lee lo pone en 0. */
  get choque(): number {
    return this.ejes.choque;
  }
  set choque(v: number) {
    this.ejes.choque = v;
  }

  configurar(c: CarroRecto): void {
    this.masa = c.masaCarroKg;
    this.rueda.configurar({ radioM: c.radioRuedaM, inerciaKgM2: 0.018 * this.masa * c.radioRuedaM ** 2 });
    this.eficiencia = eficienciaTren(c);
    this.ejes.configurar(c, semiejesNmRad(this.masa, c.radioRuedaM));
    this.agarraN = APROVECHA_AGARRE[c.diferencial] * c.agarre * this.masa * GRAVEDAD;
    this.pisaPlano = c.traccion === 'cuatro' ? 1 : PESO_ATRAS;
  }

  /** Pone el carro a rodar a esa velocidad, con las ruedas a la par. */
  rodar(v: number): void {
    this.velMs = v;
    this.rueda.rodar(v);
    this.ejes.torsion = this.ejes.parEjeNm = 0;
  }

  /** Entra una marcha: el eje de entrada ya gira con las ruedas y nada va torcido. */
  engranar(relacion: number): void {
    this.ejes.engranar(relacion, this.rueda.giro);
  }

  /** Sin marcha: el eje de entrada gira con el motor y el carro rueda solo. */
  suelto(dt: number, wMotor: number, freno: number): void {
    this.ejes.soltar(wMotor);
    this.mueve(dt, 0, freno);
  }

  /** Un paso con marcha puesta. `par` es el que da el motor e `inercia`, la suya. Devuelve el par que el tren le quita. */
  paso(dt: number, wMotor: number, par: number, inercia: number, a: AgarreMotor, freno: number): number {
    const quita = this.ejes.paso(dt, wMotor, par, inercia, a, this.rueda.giro);
    // Empujando se pierde algo en los dientes; al frenar con el motor, las ruedas ponen de más.
    this.mueve(dt, this.parEjeNm * a.relacion * (this.parEjeNm > 0 ? this.eficiencia * this.rinde : 1 / this.eficiencia), freno);
    return quita;
  }

  /** El carro: lo empuja la llanta y lo frenan el aire, la rodadura y el freno. No va hacia atrás. */
  private mueve(dt: number, par: number, freno: number): void {
    const { masa } = this;
    const resiste = resisteN(masa, this.velMs) + freno * masa * GRAVEDAD + this.jalaN;
    const antes = this.velMs;
    if (this.rodillos) {
      const { radioM: r, inerciaKgM2: j } = this.rueda;
      this.velMs = Math.max(0, antes + ((par / r - resiste) / (masa * 1.02 + j / r ** 2)) * dt);
      this.rueda.rodar(this.velMs);
      this.rueda.deslizaMs = 0;
      this.rueda.patina = false;
      this.empujeG += ((this.velMs - antes) / dt / GRAVEDAD - this.empujeG) * Math.min(1, dt / 0.02);
      return;
    }
    this.rueda.paso(dt, par, this.velMs, this.agarraN * (this.pisa ?? this.pisaPlano));
    this.velMs = Math.max(0, antes + ((this.rueda.fuerzaN - resiste) / (masa * 1.02)) * dt);
    this.empujeG += ((this.velMs - antes) / dt / GRAVEDAD - this.empujeG) * Math.min(1, dt / 0.02);
  }

  /** Par a la entrada de la caja que aguantan las llantas antes de patinar. */
  parQueAgarraNm(relacion: number): number {
    return (this.agarraN * (this.pisa ?? this.pisaPlano) * this.rueda.radioM) / relacion / (this.eficiencia * this.rinde);
  }

  /** Par a la entrada de la caja que vence la rodadura y mueve el carro muy despacio. */
  parArrastreNm(relacion: number): number {
    return (4.5 * this.masa * GRAVEDAD * RODADURA * this.rueda.radioM) / relacion / this.eficiencia;
  }
}
