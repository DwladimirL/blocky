// Nodo `manejo-vehiculo` (F17, D-150): el motor armado a mano que se mueve por fórmula, al manejar y en el banco. Del ángulo del cigüeñal sale la pose de cada parte
// (cigüeñal con su volante, bielas y pistones) en el marco del vehículo, sin cuerpos ni uniones de más: una bisagra de la física no sostiene más de ≈ 430 rpm.
// La cuenta del pistón es la de `src/fisica/combustion.ts` (`bajadaPistonM`), la misma de `posesMotor` y `cifrasBielaManivela`. Puro y sin Rapier (D-124): lo usan la
// física (el ángulo y las rpm), la prueba, la repetición y el dibujo (`src/render/motor-armado.ts`).
import { Quaternion, Vector3 } from 'three';
import type { MotorArmado } from '../contratos/catalogo';
import { esUnionAcople } from '../contratos/catalogo';
import type { Uid } from '../contratos/comunes';
import { TIPO_DE_PAPEL } from '../contratos/motor-chico';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { unionesSinRomper } from '../contratos/vehiculo';
import { bajadaPistonM } from '../fisica/combustion';
import type { BuscarDef } from '../vehiculo/geometria';
import { motoresArmados } from '../vehiculo/reconocer-mecanismos';

const A_RAD = Math.PI / 180;
/** Por debajo de estas rpm un motor armado está parado. */
const RPM_PARADO = 1;

/** Lo que se mueve junto: el cigüeñal con todo lo que lleva fijo (el volante), una biela o un pistón. */
export interface ParteMotor {
  clase: 'ciguenal' | 'biela' | 'piston';
  /** De qué cilindro es (índice en `MotorArmado.cilindros`); −1 en el cigüeñal. */
  cilindro: number;
  piezas: readonly Uid[];
}

/** De cómo se armó a cómo está ahora, en el marco del vehículo: un punto p de la parte va a `giro` · p + `posicion`. */
export interface PoseParte {
  posicion: Vector3;
  giro: Quaternion;
}

/** Un cilindro medido sin redondear, en el plano de través al eje: `u` hacia el pistón y `w` = eje × `u`. */
interface CilindroMedido {
  pasador: Vector3;
  bulon: Vector3;
  u: Vector3;
  w: Vector3;
  radioM: number;
  bielaM: number;
  /** Desfase de la guía, en m y con signo. */
  desfaseM: number;
  /** El ángulo de su pasador tal como se armó, en rad, desde `u`. */
  armadoRad: number;
}

/** Con qué se calcula la pose de un motor armado. `uid`: su primer cilindro, el que lo nombra en todo el juego. */
export interface CinematicaMotor {
  uid: Uid;
  eje: Vector3;
  ancla: Vector3;
  /** El ángulo del cigüeñal tal como se armó, en grados: 0 = el pasador del primer cilindro apunta a su pistón (punto muerto superior), como en `EjeMotorBanco` y `posesMotor`. */
  armadoGrados: number;
  cilindros: readonly CilindroMedido[];
  /** El cigüeñal, después cada biela y cada pistón. */
  partes: readonly ParteMotor[];
  /** Las piezas de la bancada: el cuerpo que no se mueve con el motor. */
  bancada: readonly Uid[];
  /** Las piezas que hacen de bloque: el cilindro de combustión de cada pistón. */
  bloques: readonly Uid[];
}

/** El grafo que se prueba: sin las uniones rotas (D-121), igual que en la física. */
const sinRotas = (g: GrafoVehiculo): GrafoVehiculo => (g.uniones.some((u) => u.rota === true) ? { ...g, uniones: unionesSinRomper(g.uniones) } : g);

/** Mide un motor reconocido. null si a un cilindro le falta el bulón (la bisagra de la biela al pistón): sin él no hay pose que calcular. Pura. */
export function cinematicaDeMotor(grafo: GrafoVehiculo, m: MotorArmado): CinematicaMotor | null {
  const eje = new Vector3(...m.eje).normalize();
  const ancla = new Vector3(...m.ancla);
  const cilindros: CilindroMedido[] = [];
  const partes: ParteMotor[] = [{ clase: 'ciguenal', cilindro: -1, piezas: m.ciguenal }];
  for (const [i, c] of m.cilindros.entries()) {
    const [enBiela, enPiston] = [new Set(c.biela), new Set(c.piston)];
    const union = grafo.uniones.find(
      (u) => u.tipo === 'bisagra' && u.ancla && ((enBiela.has(u.a.pieza) && enPiston.has(u.b.pieza)) || (enBiela.has(u.b.pieza) && enPiston.has(u.a.pieza))),
    );
    if (!union) return null;
    const pasador = new Vector3(...c.pasador);
    const bulon = new Vector3(...union.ancla!);
    const u = new Vector3(...c.guia);
    u.addScaledVector(eje, -u.dot(eje)).normalize();
    const w = eje.clone().cross(u);
    const p = pasador.clone().sub(ancla);
    const b = bulon.clone().sub(ancla);
    cilindros.push({
      pasador,
      bulon,
      u,
      w,
      radioM: Math.hypot(p.dot(u), p.dot(w)),
      bielaM: Math.hypot(b.dot(u) - p.dot(u), b.dot(w) - p.dot(w)),
      desfaseM: b.dot(w),
      armadoRad: Math.atan2(p.dot(w), p.dot(u)),
    });
    partes.push({ clase: 'biela', cilindro: i, piezas: c.biela }, { clase: 'piston', cilindro: i, piezas: c.piston });
  }
  if (cilindros.length === 0) return null;
  return { uid: m.cilindros[0]!.cilindro, eje, ancla, armadoGrados: cilindros[0]!.armadoRad / A_RAD, cilindros, partes, bancada: m.bancada, bloques: m.cilindros.map((c) => c.cilindro) };
}

/** Los motores armados a mano de un vehículo, listos para moverse. Los que tienen una unión rota que los para no salen. */
export function cinematicasDeMotores(grafo: GrafoVehiculo, def: BuscarDef): CinematicaMotor[] {
  const g = sinRotas(grafo);
  return motoresArmados(g, def).flatMap((m) => cinematicaDeMotor(g, m) ?? []);
}

/** Poses para `posesDePartes`, sin mover. */
export const posesVacias = (c: CinematicaMotor): PoseParte[] => c.partes.map(() => ({ posicion: new Vector3(), giro: new Quaternion() }));

const auxA = new Vector3();
const auxB = new Vector3();

/** Pone en `pose` el giro `rad` alrededor de `eje` que lleva `antes` a `ahora`. */
function girarSobre(pose: PoseParte, eje: Vector3, rad: number, antes: Vector3, ahora: Vector3): void {
  pose.giro.setFromAxisAngle(eje, rad);
  pose.posicion.copy(ahora).sub(auxB.copy(antes).applyQuaternion(pose.giro));
}

/**
 * La pose de cada parte (en el orden de `partes`) con el cigüeñal a `anguloGrados`. El cigüeñal gira sobre su eje; el pistón va por su guía, donde lo pone la biela
 * (`bajadaPistonM`), y la biela va del pasador al bulón. Escribe en `salida` sin crear objetos: el dibujo la llama en cada cuadro.
 */
export function posesDePartes(c: CinematicaMotor, anguloGrados: number, salida: PoseParte[] = posesVacias(c)): PoseParte[] {
  const giro = (anguloGrados - c.armadoGrados) * A_RAD;
  girarSobre(salida[0]!, c.eje, giro, c.ancla, c.ancla);
  c.cilindros.forEach((k, i) => {
    const biela = salida[1 + 2 * i]!;
    const piston = salida[2 + 2 * i]!;
    const theta = k.armadoRad + giro;
    const sube = bajadaPistonM(k.radioM, k.bielaM, k.armadoRad, k.desfaseM) - bajadaPistonM(k.radioM, k.bielaM, theta, k.desfaseM);
    piston.giro.identity();
    piston.posicion.copy(k.u).multiplyScalar(sube);
    // Cuánto se inclina la biela respecto de la guía: su cabeza va por la guía y su pie, con el pasador.
    const inclina = (t: number) => Math.asin(Math.max(-1, Math.min(1, (k.desfaseM - k.radioM * Math.sin(t)) / k.bielaM)));
    girarSobre(biela, c.eje, inclina(theta) - inclina(k.armadoRad), k.bulon, auxA.copy(k.bulon).add(piston.posicion));
  });
  return salida;
}

/** Qué más mueve un motor, en palabras para el jugador. */
const ACOPLES = { engranaje: 'un engranaje', correa: 'una correa', leva: 'una leva' } as const;

/**
 * Qué más mueve el cigüeñal además de sus bielas y pistones (un engranaje, una correa, una rueda…), o null si nada: entonces en el banco gira por fórmula y sin tope
 * (D-150). Si mueve algo, su mecanismo lo lleva la física, con su tope de giro. `conRuedas`: el tren motriz halló un camino de su cigüeñal a las ruedas.
 */
export function queMueve(grafo: GrafoVehiculo, def: BuscarDef, m: MotorArmado, conRuedas: boolean): string | null {
  if (conRuedas) return 'las ruedas';
  const mueve = new Set<Uid>([...m.ciguenal, ...m.cilindros.flatMap((c) => [...c.biela, ...c.piston])]);
  const bancada = new Set(m.bancada);
  if (grafo.piezas.some((p) => mueve.has(p.uid) && !!(p.helice ?? def(p.tipo)?.helice))) return 'una hélice';
  for (const u of grafo.uniones) {
    const [a, b] = [mueve.has(u.a.pieza), mueve.has(u.b.pieza)];
    if (!a && !b) continue;
    if (esUnionAcople(u.tipo)) return ACOPLES[u.tipo];
    // Una unión fija entre lo que gira y la bancada es la cara móvil de un actuador: el cigüeñal lo mueve él.
    if (u.tipo === 'fija' && a !== b) return 'un actuador';
    if ((!a && !bancada.has(u.a.pieza)) || (!b && !bancada.has(u.b.pieza))) return 'otra pieza unida';
  }
  return null;
}

/** Las uniones entre las partes de un motor y con su bancada: con el motor por fórmula van rígidas y todo él es un solo cuerpo con la bancada. */
export function unionesDelMotor(grafo: GrafoVehiculo, m: MotorArmado): Uid[] {
  const mueve = new Set<Uid>([...m.ciguenal, ...m.cilindros.flatMap((c) => [...c.biela, ...c.piston])]);
  const suyas = new Set<Uid>([...mueve, ...m.bancada]);
  return grafo.uniones
    .filter((u) => u.tipo !== 'fija' && !esUnionAcople(u.tipo) && (mueve.has(u.a.pieza) || mueve.has(u.b.pieza)) && suyas.has(u.a.pieza) && suyas.has(u.b.pieza))
    .map((u) => u.uid);
}

/** Cómo está un motor armado en la prueba (lo que leen el dibujo, la repetición y los avisos). */
export interface EstadoMotorArmado {
  uid: Uid;
  /** El ángulo del cigüeñal, en grados, sin dar la vuelta; en 0 el primer cilindro está en su punto muerto superior. */
  anguloGrados: number;
  rpm: number;
  gira: boolean;
  /** true si se mueve por fórmula; false si su mecanismo lo lleva la física (mueve algo más, en el banco o con «Mecanismos en vivo»). */
  porFormula: boolean;
  /** El tope de giro que le pone la física, en rpm, y qué mueve que lo obliga a ella; null si va por fórmula. */
  tope: { rpm: number; mueve: string } | null;
  /** true si una de sus piezas se soltó en esta prueba: ni empuja ni gira. */
  roto: boolean;
}

export interface MotorEnPrueba {
  readonly motor: MotorArmado;
  readonly cinematica: CinematicaMotor;
  readonly mueve: string | null;
  /** Las culatas que tapan sus cilindros: si una se suelta, el motor se para. */
  readonly culatas: readonly Uid[];
  anguloGrados: number;
  /** El ángulo un paso antes, para dibujar entre los dos. */
  previoGrados: number;
  rpm: number;
  roto: boolean;
}

/** El giro de los motores armados de una prueba, uno por motor: su ángulo sale de sumar en cada paso las rpm que da la física. */
export class GiroMotoresArmados {
  readonly motores: readonly MotorEnPrueba[];

  constructor(
    private readonly grafo: GrafoVehiculo,
    private readonly def: BuscarDef,
    conRuedas: (uid: Uid) => boolean,
  ) {
    this.motores = motoresArmados(grafo, def).flatMap((motor) => {
      const cinematica = cinematicaDeMotor(grafo, motor);
      if (!cinematica) return [];
      // Las que van unidas a uno de sus cilindros: en la bancada puede estar también la de otro motor.
      const suyos = new Set(motor.cilindros.map((c) => c.cilindro));
      const unida = (uid: Uid) => grafo.uniones.some((u) => (u.a.pieza === uid && suyos.has(u.b.pieza)) || (u.b.pieza === uid && suyos.has(u.a.pieza)));
      const culatas = grafo.piezas.filter((p) => p.tipo === TIPO_DE_PAPEL.culata && unida(p.uid)).map((p) => p.uid);
      const a = cinematica.armadoGrados;
      return [{ motor, cinematica, mueve: queMueve(grafo, def, motor, conRuedas(cinematica.uid)), culatas, anguloGrados: a, previoGrados: a, rpm: 0, roto: false }];
    });
  }

  de(uid: Uid): MotorEnPrueba | undefined {
    return this.motores.find((m) => m.cinematica.uid === uid);
  }

  /** El vehículo vuelve entero al inicio: cada motor, sano, quieto y como se armó. */
  reiniciar(): void {
    for (const m of this.motores) {
      m.anguloGrados = m.previoGrados = m.cinematica.armadoGrados;
      m.rpm = 0;
      m.roto = false;
    }
  }

  /** Un paso: el motor giró a `rpm`. Uno roto no gira, y por debajo de 1 rpm está parado (el roce solo frena cada vez menos y no llega a 0). */
  girar(m: MotorEnPrueba, rpm: number, dtS: number): void {
    m.previoGrados = m.anguloGrados;
    m.rpm = m.roto || !(rpm >= RPM_PARADO) || !Number.isFinite(rpm) ? 0 : rpm;
    m.anguloGrados += m.rpm * 6 * dtS;
  }

  /**
   * Tras soltarse algo: un motor sigue si ninguna de sus piezas se soltó del vehículo y, sin las uniones cortadas, se reconoce con los mismos cilindros. Que se suelte
   * el volante no lo para. `cortadas` y `sueltas`: todas las de esta prueba.
   */
  revisar(cortadas: ReadonlySet<Uid>, sueltas: ReadonlySet<Uid>): void {
    if (cortadas.size === 0 || this.motores.every((m) => m.roto)) return;
    const quedan = motoresArmados({ ...this.grafo, uniones: this.grafo.uniones.filter((u) => !cortadas.has(u.uid)) }, this.def);
    for (const m of this.motores) {
      if (m.roto) continue;
      const suyo = quedan.find((q) => q.cilindros.some((c) => c.cilindro === m.cinematica.uid));
      const igual =
        !!suyo &&
        suyo.cilindros.length === m.motor.cilindros.length &&
        m.motor.cilindros.every((c) => suyo.cilindros.some((x) => x.cilindro === c.cilindro)) &&
        ![...m.culatas, ...m.motor.cilindros.flatMap((c) => [c.cilindro, ...c.biela, ...c.piston])].some((uid) => sueltas.has(uid));
      if (igual) continue;
      m.roto = true;
      m.rpm = 0;
    }
  }
}
