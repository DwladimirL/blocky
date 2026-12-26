// Taller de motores (F21) · lo que hay entre el motor y el suelo, con su inercia y su elasticidad: el embrague o el convertidor agarran el eje de entrada de la caja, los ejes se
// tuercen como un resorte con un poco de holgura, y las llantas agarran o patinan. De aquí salen los tirones al cambiar y al soltar el gas. Puro.
import { APROVECHA_AGARRE, convertidor, eficienciaTren, torsionGrados } from './transmision';
import type { ConfigMotor } from './modelo';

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

/** Lo que el suelo y el aire frenan a un carro que va suelto, en N. */
export const resisteN = (masaKg: number, v: number): number => masaKg * GRAVEDAD * RODADURA + ARRASTRE * v ** 2;

export interface AgarreMotor {
  /** Vueltas de entrada de la caja por cada una de las ruedas. */
  relacion: number;
  /** Par más grande que pasa el embrague ahora, en N·m. */
  capacidadNm: number;
  /** Diámetro del convertidor, si lo lleva. */
  convertidorMm: number | null;
}

export class TrenMotriz {
  /** Giro del eje de entrada de la caja y de las ruedas que empujan, en rad/s. */
  eje = 0;
  llanta = 0;
  velMs = 0;
  /** Lo torcido que van los ejes, en radianes a la entrada de la caja, y el par que pasa por ellos. */
  torsion = 0;
  parEjeNm = 0;
  /** Cuánto corre la llanta de más sobre el suelo, en m/s. */
  deslizaMs = 0;
  patina = false;
  /** ¿Patina el embrague? */
  resbala = false;
  /** Empujón que siente el carro, en g. */
  empujeG = 0;
  /** Velocidad del último choque de dientes al recorrer la holgura, en rad/s; quien lo lee lo pone en 0. */
  choque = 0;
  private lado = 0;
  private masa = 1600;
  private radio = 0.33;
  private jRuedas = 3;
  private resorte = RESORTE;
  private topeSueloN = 1;
  private eficiencia = 0.95;

  configurar(c: ConfigMotor): void {
    this.masa = c.masaCarroKg;
    this.radio = c.radioRuedaM;
    this.jRuedas = 0.018 * this.masa * this.radio ** 2;
    this.eficiencia = eficienciaTren(c);
    // El cardán va en serie con los semiejes: largo y delgado, se tuerce más.
    const cardan = (180 / Math.PI / torsionGrados(c, 1)) * c.relacionFinal ** 2;
    const semiejes = RESORTE * (this.masa / 1600) * (this.radio / 0.33) ** 2;
    this.resorte = 1 / (1 / semiejes + 1 / cardan);
    this.topeSueloN = APROVECHA_AGARRE[c.diferencial] * c.agarre * PESO_ATRAS * this.masa * GRAVEDAD;
  }

  /** Pone el carro a rodar a esa velocidad, con las ruedas a la par. */
  rodar(v: number): void {
    this.velMs = v;
    this.llanta = v / this.radio;
    this.torsion = this.parEjeNm = 0;
  }

  /** Entra una marcha: el eje de entrada ya gira con las ruedas y nada va torcido. */
  engranar(relacion: number): void {
    this.eje = this.llanta * relacion;
    this.torsion = this.parEjeNm = 0;
    this.lado = 0;
  }

  /** Sin marcha: el eje de entrada gira con el motor y el carro rueda solo. */
  suelto(dt: number, wMotor: number, freno: number): void {
    this.eje = wMotor;
    this.torsion = this.parEjeNm = 0;
    this.lado = 0;
    this.resbala = false;
    this.rueda(dt, 0, freno);
  }

  /** Un paso con marcha puesta. `par` es el que da el motor e `inercia`, la suya. Devuelve el par que el tren le quita. */
  paso(dt: number, wMotor: number, par: number, inercia: number, a: AgarreMotor, freno: number): number {
    const jEje = 0.06 * inercia + 0.003;
    // — Los ejes: un resorte con holgura —
    const wRueda = this.llanta * a.relacion;
    const vuelta = this.eje - wRueda;
    this.torsion += vuelta * dt;
    // El tope cuida el paso fijo cuando la relación es muy larga y el resorte se ve durísimo.
    const k = Math.min(this.resorte / a.relacion ** 2, (0.2 * jEje) / dt ** 2);
    const lado = this.torsion > HOLGURA ? 1 : this.torsion < -HOLGURA ? -1 : 0;
    if (lado !== 0 && lado !== this.lado) {
      this.choque = Math.max(this.choque, Math.abs(vuelta));
      this.lado = lado;
    }
    const roza = Math.min(2 * AMORTIGUA * Math.sqrt(k * (inercia + jEje)), (0.4 * jEje) / dt);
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
    // Empujando se pierde algo en los dientes; al frenar con el motor, las ruedas ponen de más.
    this.rueda(dt, this.parEjeNm * a.relacion * (this.parEjeNm > 0 ? this.eficiencia : 1 / this.eficiencia), freno);
    return quita;
  }

  /** La llanta contra el suelo: agarra con un poco de corrimiento y, pasada de su tope, patina y agarra menos. */
  private rueda(dt: number, par: number, freno: number): void {
    const { radio: r, masa } = this;
    const s = this.llanta * r - this.velMs;
    this.deslizaMs = s;
    const agarra = 1 + 0.06 * this.velMs;
    const tope = this.topeSueloN * (1 - 0.13 * Math.min(1, Math.max(0, (Math.abs(s) - agarra) / 6)));
    const pide = ((0.35 * this.jRuedas) / (r * r * dt)) * s;
    const f = Math.min(tope, Math.max(-tope, pide));
    this.patina = pide > tope && s > agarra * (this.patina ? 1 : 1.6);
    this.llanta += ((par - f * r) / this.jRuedas) * dt;
    const resiste = resisteN(masa, this.velMs) + freno * masa * GRAVEDAD;
    const antes = this.velMs;
    this.velMs = Math.max(0, antes + ((f - resiste) / (masa * 1.02)) * dt);
    this.empujeG += ((this.velMs - antes) / dt / GRAVEDAD - this.empujeG) * Math.min(1, dt / 0.02);
  }

  /** Par a la entrada de la caja que vence la rodadura y mueve el carro muy despacio. */
  parArrastreNm(relacion: number): number {
    return (4.5 * this.masa * GRAVEDAD * RODADURA * this.radio) / relacion / this.eficiencia;
  }
}
