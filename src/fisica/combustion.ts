// Nodo `simulacion-fisica`, combustión del motor armado a mano (F6 tanda 3, D-63, D-47): la fuerza de la mezcla que se quema sobre cada pistón, según el ángulo
// del cigüeñal, para que en el banco el motor armado gire solo mientras tenga combustible. Las cuentas de cuánto empuja salen de `mecanica-motor`
// (`calcularMotorCilindros`, `parACurvaNm`): el par medio de un ciclo de cuatro tiempos es el de la curva del motor paramétrico equivalente (criterio 9b).
//
// Cómo empuja (RD-7, sin termodinámica a la vista):
// - Cuatro tiempos: cada cilindro enciende una vuelta sí y una no, `avanceGrados` antes del punto muerto superior. La presión sube hasta 12° después y baja
//   mientras el pistón se aleja, como (volumen al encender ÷ volumen ahora)^1,3; el volumen sale de la compresión (`perfilPresion`).
// - Lo que empuja la presión se vuelve par con el brazo de la biela-manivela (`brazoPistonM`): cero en los puntos muertos, máximo a media carrera.
// - El empuje se escala para que, en una vuelta de 720°, el par medio sea `parACurvaNm` × acelerador: mismas fórmulas, mismas cifras.
// - A más de `GRADOS_POR_PASO_RESUELTO` por paso de física (1/60 s) el ángulo ya no se puede seguir: el empuje va como el par medio del ciclo sobre el cigüeñal.
// - Un motor de arranque lo lleva hasta `RPM_ARRANQUE`; desde `rpmCorte` (las rpm máximas, o el tope del banco) se corta el encendido.
// Sin física dentro: recibe la pose de los cuerpos y devuelve fuerzas y pares en el marco del mundo; `simulacion.ts` los aplica (parche en la entrega).
import { Quaternion, Vector3 } from 'three';
import { consumoConCargaLh } from '../catalogo/motor/calculo';
import { cifrasMotorArmado, tanquesCableados } from '../catalogo/motor/armado';
import { parACurvaNm } from '../catalogo/motor/mecanica';
import type { DefinicionPieza, MotorArmado, ResultadoMotorCilindros } from '../contratos/catalogo';
import { RPM_RALENTI } from '../contratos/catalogo';
import type { Uid, Vec3 } from '../contratos/comunes';
import type { GrafoVehiculo } from '../contratos/vehiculo';

/** Exponente de la expansión (politrópica): la presión baja como (V₀ ÷ V)^1,3 mientras el pistón se aleja. */
export const EXPONENTE_EXPANSION = 1.3;
/** Grados después del punto muerto superior donde la presión es máxima. */
export const PICO_PRESION_GRADOS = 12;
/** Hasta cuántos grados de cigüeñal por paso se sigue el ángulo: más rápido, el empuje va como par medio. */
export const GRADOS_POR_PASO_RESUELTO = 20;
/** Hasta qué giro lo lleva el motor de arranque, en rpm, y con qué par (fracción del par máximo del motor). */
export const RPM_ARRANQUE = 120;
export const FRACCION_PAR_ARRANQUE = 0.5;
/**
 * Tope de giro del motor armado cuyo mecanismo se simula (en el banco o con «Mecanismos en vivo»), en rpm: solo el que mueve algo más con su cigüeñal (engranaje,
 * correa, leva…). Uno que no mueve nada más gira por fórmula y no tiene este tope (D-150, `src/manejo/motor-armado.ts`). El lazo de biela, pistón y guía armado con piezas sueltas no se puede seguir con el paso de física de 1/60 s
 * a giros de calle. Desde aquí se corta el encendido (como un limitador). No cambia las cifras: par, potencia y curva salen de las fórmulas.
 */
export const RPM_TOPE_BANCO_ARMADO = 300;

/**
 * Cuánto puede cambiar el giro del cigüeñal en un paso por la combustión y el arranque, en rad/s (≈ 29 rpm). Un cigüeñal chico sin volante tiene tan poca inercia
 * que el par entero de un paso de 1/60 s lo lleva a miles de rpm, y el lazo de biela y pistón se desarma.
 */
export const GIRO_MAX_POR_PASO_RADS = 3;

const PI2 = Math.PI * 2;
const aRad = (g: number) => (g * Math.PI) / 180;
const mod = (x: number, m: number) => ((x % m) + m) % m;

/**
 * Lo que bajó el pistón desde el punto muerto superior, en m, con la manivela a θ (rad): (r + L) − (r·cos θ + √(L² − r²·sen² θ)).
 * `e`: el desfase de la guía, en m y con signo, como en `cifrasBielaManivela` (la raíz pasa a √(L² − (e − r·sen θ)²)); sin él, la guía pasa por el eje.
 */
export function bajadaPistonM(r: number, L: number, theta: number, e = 0): number {
  const s = e - r * Math.sin(theta);
  return r + L - (r * Math.cos(theta) + Math.sqrt(Math.max(0, L * L - s * s)));
}

/** Brazo de la biela-manivela, en m: cuánto baja el pistón por radián de cigüeñal (d bajada ÷ dθ). Par = fuerza sobre el pistón × brazo. */
export function brazoPistonM(r: number, L: number, theta: number): number {
  const s = Math.sin(theta);
  const c = Math.cos(theta);
  return r * s + (r * r * s * c) / Math.sqrt(Math.max(1e-12, L * L - r * r * s * s));
}

/**
 * Presión en el cilindro como fracción de la máxima (0 a 1), a `psiGrados` del ciclo de 720° (0 = punto muerto superior del tiempo de explosión).
 * Enciende `avanceGrados` antes, sube hasta `PICO_PRESION_GRADOS` y baja con la expansión hasta el punto muerto inferior (180°); el resto del ciclo, 0.
 */
export function perfilPresion(psiGrados: number, avanceGrados: number, compresion: number, r: number, L: number): number {
  const psi = mod(psiGrados + 360, 720) - 360; // de −360 a 360
  const a = Math.max(0, avanceGrados);
  if (psi < -a || psi > 180) return 0;
  if (psi <= PICO_PRESION_GRADOS) {
    const t = (psi + a) / (PICO_PRESION_GRADOS + a || 1);
    return Math.sin((Math.PI / 2) * t) ** 2;
  }
  // Volumen: el de la cámara (carrera ÷ (compresión − 1)) más lo que bajó el pistón.
  const camara = (2 * r) / Math.max(1.01, compresion - 1);
  const v = (g: number) => camara + bajadaPistonM(r, L, aRad(g));
  return (v(PICO_PRESION_GRADOS) / v(psi)) ** EXPONENTE_EXPANSION;
}

/** Par medio de un ciclo de 720° por cada newton de empuje máximo, en N·m/N: (1 ÷ 4π) ∫ presión(ψ) · brazo(ψ) dψ. Con él se escala el empuje. */
export function parMedioPorNewton(avanceGrados: number, compresion: number, r: number, L: number, pasos = 1440): number {
  let suma = 0;
  const d = 720 / pasos;
  for (let i = 0; i < pasos; i++) {
    const psi = -360 + (i + 0.5) * d;
    suma += perfilPresion(psi, avanceGrados, compresion, r, L) * brazoPistonM(r, L, aRad(psi)) * aRad(d);
  }
  return suma / (4 * Math.PI);
}

/** El par a plena carga del motor a `rpm`, el de la curva (`parACurvaNm`); por debajo del ralentí, el del ralentí. */
export const parCurvaNm = (res: ResultadoMotorCilindros, rpm: number): number => parACurvaNm(res, Math.max(RPM_RALENTI, rpm));

/** La pose de un cuerpo en el mundo, como la da la física: posición, giro y velocidad angular (rad/s). */
export interface PoseCuerpo {
  posicion: Vector3;
  rotacion: Quaternion;
  velAngular: Vector3;
}

/** Lo que la combustión aplica en un paso: fuerzas (N) en un punto y pares (N·m) sobre el cuerpo de una pieza, en el marco del mundo. */
export interface EmpujeCombustion {
  /** El motor que empuja (su primer cilindro) y la pieza que recibe el empuje. */
  motor: Uid;
  pieza: Uid;
  fuerza?: Vec3;
  punto?: Vec3;
  par?: Vec3;
}

/** Lo que mide el banco de cada motor armado en el paso. `uid`: la primera pieza cilindro. */
export interface LecturaMotorArmado {
  uid: Uid;
  rpm: number;
  /** Par medio de la combustión sobre el cigüeñal en los últimos ≈ 0,5 s (`TAU_PAR_LEIDO_S`), en N·m (sin el arranque). */
  parNm: number;
  potenciaKW: number;
  /** true mientras el motor de arranque empuja. */
  arranque: boolean;
  /** Combustible que le queda, en L (la suma de sus tanques). */
  litros: number;
  /** El ángulo del cigüeñal en el ciclo de 720° del primer cilindro (0 = explosión). */
  cicloGrados: number;
  /** El ángulo acumulado del cigüeñal, en grados (0 = el pasador del primer cilindro hacia su pistón): no da la vuelta a 720. */
  anguloGrados: number;
}

interface CilindroFisico {
  cilindro: Uid;
  piston: Uid;
  r: number;
  L: number;
  /** Dirección de la guía y vector del eje al pasador como se armó, en el marco del vehículo. */
  guia: Vector3;
  brazo0: Vector3;
  /** Cuántos grados después del primero llega este a su explosión. */
  desfaseGrados: number;
  /** Empuje máximo por N·m de par medio pedido. */
  newtonPorNm: number;
}

interface MotorFisico {
  motor: MotorArmado;
  res: ResultadoMotorCilindros;
  n: Vector3;
  cilindros: CilindroFisico[];
  tanques: Uid[];
  /** Ángulo acumulado del cigüeñal del primer cilindro, en grados (sin dar la vuelta a 360). */
  angulo: number | null;
  /** Par medio de la combustión de los últimos ≈ `TAU_PAR_LEIDO_S`, en N·m (lo que lee el banco). */
  parLeido: number;
}

/**
 * Constante de tiempo del par que lee el banco, en s (BL-T6-CIERRE, BL-F6-VIVO hallazgo 3). Cerca del tope de rpm del banco el motor enciende a ratos:
 * el par de un solo paso salta entre 0 y el de la curva y el HUD mostraba 0,0 N·m girando. El banco lee la media de los últimos ≈ 0,5 s, como un dinamómetro.
 */
export const TAU_PAR_LEIDO_S = 0.5;

/**
 * La combustión de los motores armados de un vehículo. `activa` es false fuera del banco sin «Mecanismos en vivo» (D-47): ahí el mecanismo es rígido y el
 * motor cuenta solo con sus cifras. Guarda el combustible de los tanques cableados a sus cilindros (empiezan llenos).
 */
export class CombustionArmada {
  private motores: MotorFisico[] = [];
  private litros = new Map<Uid, number>();
  private ultimas: LecturaMotorArmado[] = [];

  constructor(
    grafo: GrafoVehiculo,
    def: (tipo: string) => DefinicionPieza | undefined,
    motores: MotorArmado[],
    private readonly opciones: { activa: boolean; rpmTope?: number } = { activa: true },
  ) {
    const esTanque = (t: string) => (def(t)?.combustible?.capacidadL ?? 0) > 0;
    for (const m of motores) {
      const res = cifrasMotorArmado(m);
      if (res.cilindros.length === 0) continue;
      const mec = m.configuracion.mecanica!;
      const n = new Vector3(...m.eje).normalize();
      const O = new Vector3(...m.ancla);
      const nCil = m.cilindros.length;
      const geo = m.cilindros.map((c) => {
        const brazo0 = new Vector3(...c.pasador).sub(O);
        brazo0.addScaledVector(n, -brazo0.dot(n));
        return { c, guia: new Vector3(...c.guia).normalize(), brazo0 };
      });
      const theta0 = (g: { guia: Vector3; brazo0: Vector3 }) => (Math.atan2(n.dot(g.guia.clone().cross(g.brazo0)), g.guia.dot(g.brazo0)) * 180) / Math.PI;
      const cilindros: CilindroFisico[] = geo.map((g, i) => {
        const r = g.c.carreraMm / 2000;
        const L = g.c.largoBielaMm / 1000;
        // Cuándo llega este cilindro a su punto muerto superior, en grados de cigüeñal después del primero; de las dos vueltas, la más cerca del encendido parejo.
        const geom = mod(theta0(geo[0]!) - theta0(g), 360);
        const parejo = (720 / nCil) * i;
        const desfaseGrados = Math.abs(geom - parejo) <= Math.abs(geom + 360 - parejo) ? geom : geom + 360;
        const k = parMedioPorNewton(mec.avanceGrados, mec.compresion, r, L);
        return { cilindro: g.c.cilindro, piston: g.c.piston[0]!, r, L, guia: g.guia, brazo0: g.brazo0, desfaseGrados, newtonPorNm: k > 0 ? 1 / (k * nCil) : 0 };
      });
      const tanques = [...new Set(m.cilindros.flatMap((c) => tanquesCableados(grafo, esTanque, c.cilindro)))];
      for (const t of tanques) if (!this.litros.has(t)) this.litros.set(t, def(grafo.piezas.find((p) => p.uid === t)!.tipo)?.combustible?.capacidadL ?? 0);
      this.motores.push({ motor: m, res, n, cilindros, tanques, angulo: null, parLeido: 0 });
    }
  }

  get cuantos(): number {
    return this.motores.length;
  }

  /** Lo que midió el último paso, un elemento por motor armado. */
  lecturas(): LecturaMotorArmado[] {
    return this.ultimas.map((l) => ({ ...l }));
  }

  /**
   * Por cuánto multiplicar lo que `paso` pide para un motor (`uid`, su primer cilindro) para que su cigüeñal no gane más de `GIRO_MAX_POR_PASO_RADS` en un paso:
   * 1 si no hace falta. `inercia`: la del cuerpo de esa pieza alrededor de ese eje del mundo, en kg·m².
   */
  freno(uid: Uid, empujes: readonly EmpujeCombustion[], pose: (pieza: Uid) => PoseCuerpo | undefined, inercia: (pieza: Uid, eje: Vector3) => number, dtS: number): number {
    const m = this.motores.find((x) => x.cilindros[0]!.cilindro === uid);
    const pb = m && pose(m.motor.bancada[0]!);
    if (!m || !pb) return 1;
    const cig = m.motor.ciguenal[0]!;
    let par = 0;
    for (const e of empujes) {
      if (e.motor !== uid) continue;
      if (e.pieza === cig && e.par) par += Math.hypot(...e.par);
      const c = e.fuerza && m.cilindros.find((x) => x.piston === e.pieza);
      if (c) par += Math.hypot(...e.fuerza!) * c.r;
    }
    if (!(par > 0)) return 1;
    return Math.min(1, (inercia(cig, m.n.clone().applyQuaternion(pb.rotacion)) * GIRO_MAX_POR_PASO_RADS) / (par * dtS));
  }

  /**
   * Un paso de `dtS` segundos. `pose(pieza)` da la pose del cuerpo de esa pieza (undefined si no está). `acelerador(uidCilindro)`, de 0 a 1: cuánto se pide al motor
   * (el del primer cilindro). `combustible(uidCilindro)`, de 0 a 1: la fracción que le tocó en el reparto de la prueba (D-154); si la da, manda sobre los litros de
   * aquí, que son de quien usa esta clase sin reparto. Devuelve lo que hay que aplicar; la reacción va sobre la bancada (el empuje de los gases empuja también la culata).
   */
  paso(dtS: number, pose: (pieza: Uid) => PoseCuerpo | undefined, acelerador: (uidCilindro: Uid) => number, combustible?: (uidCilindro: Uid) => number | undefined): EmpujeCombustion[] {
    const salida: EmpujeCombustion[] = [];
    this.ultimas = [];
    if (!this.opciones.activa) return salida;
    for (const m of this.motores) {
      const pb = pose(m.motor.bancada[0]!);
      const pc = pose(m.motor.ciguenal[0]!);
      if (!pb || !pc) continue;
      const qRel = pb.rotacion.clone().invert().multiply(pc.rotacion);
      const nMundo = m.n.clone().applyQuaternion(pb.rotacion);
      const omega = nMundo.dot(pc.velAngular.clone().sub(pb.velAngular));
      const rpm = (omega * 60) / PI2;
      // Ángulo del primer cilindro desde su punto muerto superior, sentido de la mano derecha sobre el eje; acumulado para seguir el ciclo de 720°.
      const c0 = m.cilindros[0]!;
      const brazo = c0.brazo0.clone().applyQuaternion(qRel);
      const theta = (Math.atan2(m.n.dot(c0.guia.clone().cross(brazo)), c0.guia.dot(brazo)) * 180) / Math.PI;
      if (m.angulo === null) m.angulo = theta;
      else m.angulo += mod(theta - m.angulo + 180, 360) - 180;
      const fraccion = combustible?.(c0.cilindro);
      const pedido = Math.min(1, Math.max(0, acelerador(c0.cilindro) || 0)) * (fraccion === undefined ? 1 : Math.min(1, Math.max(0, fraccion)));
      const disponibles = m.tanques.reduce((s, t) => s + Math.max(0, this.litros.get(t) ?? 0), 0);
      const conCombustible = fraccion === undefined ? disponibles > 0 : fraccion > 0;
      const rpmCorte = Math.min(m.res.rpmMax, this.opciones.rpmTope ?? RPM_TOPE_BANCO_ARMADO);
      const enciende = pedido > 0 && conCombustible && rpm < rpmCorte;
      const parMedio = enciende ? parCurvaNm(m.res, Math.abs(rpm)) * pedido : 0;
      m.parLeido += (parMedio - m.parLeido) * Math.min(1, dtS / TAU_PAR_LEIDO_S);
      const arranque = pedido > 0 && conCombustible && rpm < RPM_ARRANQUE;
      const resuelto = (Math.abs(omega) * dtS * 180) / Math.PI <= GRADOS_POR_PASO_RESUELTO;
      if (parMedio > 0 && resuelto) {
        for (const c of m.cilindros) {
          const psi = m.angulo - c.desfaseGrados;
          const mec = m.motor.configuracion.mecanica!;
          const f = parMedio * c.newtonPorNm * perfilPresion(psi, mec.avanceGrados, mec.compresion, c.r, c.L);
          if (f <= 0) continue;
          const pp = pose(c.piston);
          if (!pp) continue;
          // Los gases empujan el pistón hacia el cigüeñal y la culata (la bancada) hacia el otro lado.
          const dir = c.guia.clone().applyQuaternion(pb.rotacion).multiplyScalar(-f);
          salida.push({ motor: c0.cilindro, pieza: c.piston, fuerza: [dir.x, dir.y, dir.z], punto: [pp.posicion.x, pp.posicion.y, pp.posicion.z] });
          salida.push({ motor: c0.cilindro, pieza: m.motor.bancada[0]!, fuerza: [-dir.x, -dir.y, -dir.z], punto: [pp.posicion.x, pp.posicion.y, pp.posicion.z] });
        }
      } else if (parMedio > 0) {
        const t = nMundo.clone().multiplyScalar(parMedio);
        salida.push({ motor: c0.cilindro, pieza: m.motor.ciguenal[0]!, par: [t.x, t.y, t.z] }, { motor: c0.cilindro, pieza: m.motor.bancada[0]!, par: [-t.x, -t.y, -t.z] });
      }
      if (arranque) {
        const t = nMundo.clone().multiplyScalar(m.res.parMaxNm * FRACCION_PAR_ARRANQUE);
        salida.push({ motor: c0.cilindro, pieza: m.motor.ciguenal[0]!, par: [t.x, t.y, t.z] }, { motor: c0.cilindro, pieza: m.motor.bancada[0]!, par: [-t.x, -t.y, -t.z] });
      }
      // Combustible: el del motor con esta carga mientras gira (al ralentí si no se pide nada); los tanques bajan en proporción a lo que tenían.
      const gira = Math.abs(rpm) > 30;
      const gastoL = gira && conCombustible ? (consumoConCargaLh(m.res, enciende ? pedido : 0) * dtS) / 3600 : 0;
      for (const t of m.tanques) {
        const l = Math.max(0, this.litros.get(t) ?? 0);
        this.litros.set(t, Math.max(0, l - (disponibles > 0 ? (gastoL * l) / disponibles : 0)));
      }
      this.ultimas.push({
        uid: c0.cilindro,
        rpm: Math.abs(rpm),
        parNm: m.parLeido,
        potenciaKW: (m.parLeido * Math.abs(omega)) / 1000,
        arranque,
        litros: m.tanques.reduce((s, t) => s + (this.litros.get(t) ?? 0), 0),
        cicloGrados: mod(m.angulo, 720),
        anguloGrados: m.angulo,
      });
    }
    return salida;
  }
}
