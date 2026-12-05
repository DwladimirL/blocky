// Nodo `simulacion-fisica`: arma el mundo de Rapier desde el grafo y lo avanza paso a paso.
// Uniones fijas → un cuerpo compuesto; bisagras → uniones revolutas de Rapier (D-5); la cara móvil de una bisagra con motor o de un pistón
// parte el vehículo en dos cuerpos con un actuador entre ellos (D-39). Indestructible (D-17).
// El taller y la prueba son mundos separados (D-11): esta clase nunca toca el grafo que recibe.
import RAPIER from '@dimforge/rapier3d-compat';
import { Quaternion, Vector3 } from 'three';
import { FISICA_USA_CONVEXOS_ESCULPIDOS } from '../catalogo/parametricas/esculpido';
import { esParametrica, medidasForma, parametrosEfectivos, verticesTronco } from '../catalogo/parametricas/forma';
import type { DefinicionPieza } from '../contratos/catalogo';
import { esUnionAcople } from '../contratos/catalogo';
import type { Uid, Vec3 } from '../contratos/comunes';
import type { RepartoEnergia } from '../contratos/energia';
import type { AvisoFisica, EstadoCuerpo, EstadoFisico, FuerzaPieza, Contacto, Telemetria } from '../contratos/fisica';
import type { LimiteFisica } from '../contratos/fisica';
import type { EscenarioMundo } from '../contratos/mundo';
import type { OrdenesPiezas } from '../contratos/ordenes';
import type { GrafoVehiculo, PiezaColocada, Union } from '../contratos/vehiculo';
import { condicionesEn } from '../mundo/escenarios';
import { convexosDePieza } from '../vehiculo/colliders-esculpidos';
import type { BuscarDef } from '../vehiculo/geometria';
import { cajaVehiculo, colliderEscalado, cuaternionDe, puntosEnVehiculo, GRAVEDAD_REF } from '../vehiculo/geometria';
import {
  ALTURA_FUERZA_LATERAL,
  ALTURA_FUERZA_LONGITUDINAL,
  AMORTIGUAMIENTO_RELATIVO,
  cdACuerpoVehiculoM2,
  COEF_RODADURA,
  FACTOR_AGARRE_LATERAL_TRASERO,
  PAR_FRENO_NM,
  CN_CUERPO,
  PASO_FISICA_S,
  RESPUESTA_CONTROL_S,
  VELOCIDAD_EXPLOSION_COHETE_MS,
  VELOCIDAD_GIRO_CONTROL_RAD_S,
  VELOCIDAD_VOLANTE_GRADOS_S,
} from './constantes';
import type { AletaDatos, DatosCohete } from './cohete';
import { cdACuerpoM2, cdAAletaM2, cdAConoM2, datosCohete, direccionEmpuje } from './cohete';
import { amortiguamientoNsm, anguloGiroEfectivoGrados, centroDeMasa, centroDePieza, distanciaEntreEjesM, fuerzasNeumatico, fuerzaSuspensionN, masaPiezaKg, parametrosDeRueda, ruedasDelanteras } from './ruedas';
import { Actuadores } from './actuadores';
import { Acoples, entradasEscape, type EjeAcople, type EntradaAcople } from './acoples';
import { relacionAcople } from '../vehiculo/acoples';
import type { AvisoActuador, EntradaActuador, EstadoActuadorFisica, FuerzaAplicada } from './actuadores';
import { datosAletas } from './aletas';
import type { PlanTren, SalidaTren } from './tren-motriz';
import { calcularTren, planTren } from './tren-motriz';
import { Dinamometro, EjeMotorBanco } from './dinamometro';
import { CombustionArmada, type PoseCuerpo } from './combustion';
import { motoresArmados } from '../vehiculo/reconocer-mecanismos';

let listo: Promise<void> | null = null;

/** Carga el WebAssembly de Rapier una sola vez. */
export function iniciarRapier(): Promise<void> {
  if (!listo) listo = RAPIER.init();
  return listo;
}

// Grupos de colisión: el vehículo choca con el mundo, no consigo mismo.
const GRUPO_MUNDO = (0x0001 << 16) | 0xffff;
const GRUPO_VEHICULO = (0x0002 << 16) | 0x0001;

const VELOCIDAD_EXPLOSION_MS = 150;
// Sin ruedas delanteras que giren, el carro gira como un tanque: par distinto a cada lado y una ayuda de guiñada.
const AYUDA_GIRO_NM_POR_KG = 2.2;
const DIFERENCIAL_GIRO = 0.6;
const AGARRE_LATERAL_SIN_DIRECCION = 0.35;
const ARRIBA = new Vector3(0, 1, 0);
// Grupos de los rayos de las ruedas: ven solo el mundo, nunca al vehículo.
const GRUPO_RAYO = (0x0004 << 16) | 0x0001;

export interface Pose {
  posicion: Vector3;
  rotacion: Quaternion;
}

/** Fuerzas de una rueda en un paso, en N: lo que verifican las pruebas del contrato `fuerzas-de-piezas` (solo carro). */
export interface FuerzasRueda {
  pieza: Uid;
  /** true si el rayo de la rueda toca el suelo. */
  enSuelo: boolean;
  /** Carga que el resorte y el amortiguador ponen sobre el chasis, hacia arriba del vehículo. */
  suspensionN: number;
  /** Tracción a lo largo de la rueda (positiva = hacia adelante). */
  traccionN: number;
  /** Freno (opuesto a la velocidad). */
  frenoN: number;
  /** Agarre lateral del neumático (positiva = hacia la izquierda de la rueda). */
  lateralN: number;
  /** Resistencia a la rodadura (opuesta a la velocidad). No sale en `fuerzas` del estado: es de unos pocos N. */
  rodaduraN: number;
  /** Cuánto se comprime el resorte, en m (0 = extendido del todo). */
  compresionM: number;
  /** Ángulo de la rueda respecto del chasis, en grados (positivo = hacia la izquierda). */
  anguloGiroGrados: number;
  /** true si el neumático llegó a su tope de agarre. */
  derrapa: boolean;
}

/** Qué fuerza es cada entrada de `fuerzas` por rueda, en orden: suspensión, tracción, freno, lateral. */
export const ORDEN_FUERZAS_RUEDA = ['suspension', 'traccion', 'freno', 'lateral'] as const;

interface RuedaFisica {
  uid: Uid;
  /** Cuerpo de la rueda (cinemático: se coloca cada paso desde la suspensión y el giro). */
  cuerpo: number;
  /** Cuerpo al que se une la rueda y que recibe sus fuerzas. */
  chasis: number;
  /** Eje de giro en el marco del vehículo, con el sentido que empuja hacia +Z. */
  eje: Vector3;
  lado: number;
  radio: number;
  /** Centro de la rueda en el marco del vehículo (donde el taller la dibuja). */
  posLocal: Vector3;
  rigidez: number;
  recorrido: number;
  amort: number;
  mu: number;
  masaRuedaKg: number;
  /** Masa de la propia rueda (con su medida), en kg: su inercia al girar en el aire. */
  masaPropiaKg: number;
  /** Compresión del resorte con el carro quieto: la rueda está en `posLocal` cuando se comprime esto. */
  compresionReposo: number;
  delantera: boolean;
  // Estado entre pasos.
  compresion: number;
  contacto: boolean;
  volanteRad: number;
  giroRad: number;
  omega: number;
  /** Par que la rueda recibió en el último paso, en N·m (tracción por el radio en el suelo; el del motor en el aire). Lo lee el banco. */
  parNm: number;
}

interface CuerpoArmado {
  id: number;
  cuerpo: RAPIER.RigidBody;
  piezas: Uid[];
  colliders: RAPIER.Collider[];
}

export interface ResultadoPaso {
  estado: EstadoFisico;
  telemetria: Telemetria;
  avisos: AvisoFisica[];
  /** Fuerzas de cada rueda de este paso (vacío si el carro no tiene ruedas con rayo). */
  ruedas: FuerzasRueda[];
  /** Los avisos de actuador de este paso con la pieza que los causó (los mismos de `avisos`, para escribir el texto con su nombre). */
  avisosActuador: AvisoActuador[];
}

function v(x: Vec3 | Vector3): RAPIER.Vector3 {
  return Array.isArray(x) ? new RAPIER.Vector3(x[0], x[1], x[2]) : new RAPIER.Vector3(x.x, x.y, x.z);
}

function aV3(r: { x: number; y: number; z: number }): Vec3 {
  return [r.x, r.y, r.z];
}

function aVec(r: { x: number; y: number; z: number }): Vector3 {
  return new Vector3(r.x, r.y, r.z);
}

/** ¿Este punto de un mecanismo es de su lado móvil? Todo punto que no es la `base` (la `salida` de la bisagra, la `punta` del pistón). */
export function esPuntoMovil(def: BuscarDef, grafo: GrafoVehiculo, pieza: Uid, punto: string): boolean {
  const p = grafo.piezas.find((x) => x.uid === pieza);
  return !!p && !!def(p.tipo)?.actuador && punto !== 'base';
}

/**
 * Agrupa piezas por uniones fijas y por soldadura (union-find): cada grupo es un solo cuerpo. La unión fija que sale del lado móvil de un
 * mecanismo no junta: lo que cuelga de ahí es otro cuerpo, unido al primero por el actuador (D-39). Lo que cuelga de varias uniones móviles
 * de un mismo mecanismo va junto.
 */
/**
 * ¿Es una unión de mecanismo armado a mano (BL-MEC: corredera, rótula o una bisagra hecha con «Unir», que trae su `ancla`)? Esas solo se mueven en el banco:
 * en el vehículo cuentan sus cifras y la unión queda rígida, como fija (decisión de Wlady, 2026-12-04, que mantiene D-47).
 */
export function esUnionDeMecanismo(u: Union): boolean {
  return u.tipo === 'corredera' || u.tipo === 'rotula' || esUnionAcople(u.tipo) || (u.tipo === 'bisagra' && u.ancla !== undefined);
}

function gruposFijos(grafo: GrafoVehiculo, def: BuscarDef, mecanismosRigidos = false): Uid[][] {
  const padre = new Map<Uid, Uid>(grafo.piezas.map((p) => [p.uid, p.uid]));
  const raiz = (x: Uid): Uid => {
    while (padre.get(x) !== x) x = padre.get(x)!;
    return x;
  };
  const primeraMovil = new Map<Uid, Uid>();
  for (const u of grafo.uniones) {
    const rigida = u.tipo === 'fija' || (mecanismosRigidos && esUnionDeMecanismo(u));
    if (!rigida || !padre.has(u.a.pieza) || !padre.has(u.b.pieza)) continue;
    const movilA = esPuntoMovil(def, grafo, u.a.pieza, u.a.punto);
    const movilB = esPuntoMovil(def, grafo, u.b.pieza, u.b.punto);
    if (movilA || movilB) {
      const [mecanismo, colgada] = movilA ? [u.a.pieza, u.b.pieza] : [u.b.pieza, u.a.pieza];
      const primera = primeraMovil.get(mecanismo);
      if (primera === undefined) primeraMovil.set(mecanismo, colgada);
      else padre.set(raiz(colgada), raiz(primera));
      continue;
    }
    padre.set(raiz(u.a.pieza), raiz(u.b.pieza));
  }
  // Las piezas con el mismo `soldadura` van en un solo cuerpo aunque el plano no traiga todas sus uniones fijas (D-25).
  const primeraDeSoldadura = new Map<string, Uid>();
  for (const p of grafo.piezas) {
    if (!p.soldadura) continue;
    const primera = primeraDeSoldadura.get(p.soldadura);
    if (primera === undefined) primeraDeSoldadura.set(p.soldadura, p.uid);
    else padre.set(raiz(p.uid), raiz(primera));
  }
  const grupos = new Map<Uid, Uid[]>();
  for (const p of grafo.piezas) {
    const r = raiz(p.uid);
    grupos.set(r, [...(grupos.get(r) ?? []), p.uid]);
  }
  return [...grupos.values()];
}

/**
 * El collider de una pieza con forma de caja. Con ahusado es el casco convexo del tronco (`verticesTronco`), no el cubo que
 * lo envuelve: así una pieza apoyada sobre su punta cae y no queda flotando sobre un cubo invisible (D-25). La escala ya viene
 * en `medidas`. Si el casco no se puede armar, cae al cubo.
 */
function colliderDeCaja(d: DefinicionPieza, p: PiezaColocada, medidas: Vec3): RAPIER.ColliderDesc {
  const cubo = () => RAPIER.ColliderDesc.cuboid(medidas[0] / 2, medidas[1] / 2, medidas[2] / 2);
  if (!esParametrica(d)) return cubo();
  const par = parametrosEfectivos(d, p.parametros);
  if (par.ahusado <= 0) return cubo();
  const vertices = verticesTronco(medidasForma(d, par), par.ahusado);
  return RAPIER.ColliderDesc.convexHull(new Float32Array(vertices.flat())) ?? cubo();
}

/** Una junta que gira o desliza entre dos cuerpos (por índice), con su eje y ancla en el marco del vehículo (BL-MEC parte 2: para los acoples). */
interface JuntaAnotada {
  ca: number;
  cb: number;
  eje: Vector3;
  ancla: Vector3;
  desliza: boolean;
}

export class SimulacionVehiculo {
  readonly mundo: RAPIER.World;
  private cuerpos: CuerpoArmado[] = [];
  private cuerpoDePieza = new Map<Uid, number>();
  private ruedas: RuedaFisica[] = [];
  private chasis = 0;
  private masaTotal = 0;
  private cdA = 0;
  private paso = 0;
  private velAnterior = new Vector3();
  private aceleracionG = 0;
  private origen = new Vector3();
  private rumbo = new Quaternion();
  private previas = new Map<number, Pose>();
  private actuales = new Map<number, Pose>();
  /** true si alguna rueda delantera tiene orden de girar: entonces se gira con la dirección y no como tanque. */
  private conDireccion = false;
  /** Distancia entre ejes y agarre más bajo de las ruedas: topan el ángulo del volante a velocidad. */
  private distanciaEjesM: number | null = null;
  private agarreMinimo = 1;
  /** Los propulsores, aletas y conos del vehículo, o null si no hay propulsor (un carro, por ejemplo). */
  private cohete: DatosCohete | null = null;
  /** Inercia del vehículo al girar sobre su eje de cabeceo (X) y de guiñada, en kg·m² (masas puntuales alrededor del centro de masa). */
  private inerciaCabeceo = 1;
  private inerciaGuinada = 1;
  /** Los caminos de fuerza de los motores de cilindros (D-30), o null si el vehículo no tiene ninguno. */
  private plan: PlanTren | null = null;
  /** Lo que limitó al tren en el último paso y lo que ya se avisó (un aviso sale cuando el límite empieza, no en cada paso). */
  private limitesPaso: LimiteFisica[] = [];
  /** Uso de capacidad de cada pieza del camino de fuerza en el último paso (el mayor de lo que dan el tren y el agarre de la rueda). */
  private usoPaso = new Map<Uid, number>();
  private limitesAvisados = new Set<string>();
  private sinCombustiblePaso: Uid[] = [];
  private sinCaminoPaso: Uid[] = [];
  /** Los actuadores del vehículo (bisagras con motor y pistones, D-39), o null si no hay ninguno. */
  private actuadores: Actuadores | null = null;
  /** BL-MEC parte 2: engranajes, correas y cremalleras acoplados (null si no hay o si los mecanismos van rígidos). */
  private acoples: Acoples | null = null;
  /** Las aletas de un vehículo de tierra (en un cohete las lleva `cohete`): el aire las empuja según la orientación real de su cuerpo. */
  private aletasTierra: AletaDatos[] = [];
  /** Fuerzas del aire de este paso sobre cada cuerpo: el servo de un actuador las cuenta como carga de lo que mueve. */
  private aire: FuerzaAplicada[] = [];
  /** true si el vehículo está anclado a la mesa del banco (D-44): su cuerpo no se mueve y las ruedas giran en el aire. */
  private anclado = false;
  /** F6 tanda 3 (D-63): la combustión de los motores armados a mano. Solo empuja donde el mecanismo se mueve (banco o «Mecanismos en vivo», D-47). */
  private combustion: CombustionArmada | null = null;
  /** Ruedas que recibieron orden de acelerar en el último paso (las motrices del banco). */
  private motrizPaso = new Set<Uid>();
  /** true si el vehículo tiene algún motor (eléctrico o de cilindros): sin él, el sensor `rpm` de la lógica no tiene dato. Se calcula una vez. */
  private readonly conMotor: boolean;
  /**
   * F6 (BL-T6-BANCO): en el banco, el cigüeñal de cada motor de cilindros sin camino a las ruedas (anclado solo) gira con su propia inercia (`EjeMotorBanco`);
   * el primero lleva el dinamómetro. Vacío fuera del banco: fuera de él el motor por dentro no se simula (criterio 6).
   */
  private ejesMotor: EjeMotorBanco[] = [];
  private dino: Dinamometro | null = null;
  /** true desde que llegó una orden con `cargaNm` (el jugador abrió el dinamómetro), o si el escenario lo trae encendido. */
  private dinoActivo = false;
  /** Ángulo del cigüeñal (0 a 720°) de los motores del banco con camino a las ruedas: sale del giro de sus ruedas. */
  private angulosMotor = new Map<Uid, number>();

  constructor(
    private readonly grafo: GrafoVehiculo,
    private readonly def: BuscarDef,
    private readonly escenario: EscenarioMundo,
    /**
     * BL-MEC (enmienda a D-47): `mecanismosEnVivo` simula los mecanismos armados a mano también fuera del banco (ajuste de rendimiento para computadoras potentes,
     * `src/rendimiento/ajustes.ts`). Sin él, fuera del banco quedan rígidos.
     */
    private readonly opciones: { mecanismosEnVivo?: boolean } = {},
  ) {
    const g0 = escenario.franjasAltitud[0]?.gravedadMs2 ?? GRAVEDAD_REF;
    this.mundo = new RAPIER.World(new RAPIER.Vector3(0, -g0, 0));
    this.mundo.timestep = PASO_FISICA_S;
    const plan = planTren(grafo, def);
    this.plan = plan.motores.length > 0 ? plan : null;
    if (escenario.banco && this.plan) {
      this.ejesMotor = this.plan.motores.filter((m) => !m.armado && m.ramas.length === 0 && m.resultado.cilindros.length > 0).map((m) => new EjeMotorBanco(m.uid, m.resultado));
      this.dino = this.ejesMotor[0] ? new Dinamometro(this.ejesMotor[0]) : null;
      this.dinoActivo = !!escenario.banco.dinamometro;
    }
    this.conMotor = grafo.piezas.some((p) => {
      const c = def(p.tipo)?.categoria;
      return c === 'motor' || c === 'motor-cilindros' || c === 'cilindro';
    });
    for (const e of escenario.geometria) {
      const q = cuaternionDe(e.rotacion);
      const desc = RAPIER.ColliderDesc.cuboid(e.medidas[0] / 2, e.medidas[1] / 2, e.medidas[2] / 2)
        .setTranslation(...e.posicion)
        .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
        .setFriction(e.friccion)
        .setCollisionGroups(GRUPO_MUNDO);
      this.mundo.createCollider(desc);
    }
    this.armarVehiculo();
    const armados = motoresArmados(grafo, def);
    if (armados.length > 0) this.combustion = new CombustionArmada(grafo, def, armados, { activa: !!escenario.banco || !!opciones.mecanismosEnVivo });
  }

  private armarVehiculo(): void {
    const ap = this.escenario.apariciones[0] ?? { posicion: [0, 0, 0] as Vec3, rumboGrados: 0 };
    const caja = cajaVehiculo(this.grafo, this.def);
    // En el banco (D-44) la pieza ancla queda fija a la mesa: el vehículo se apoya en ella sin holgura.
    const ancla = this.escenario.banco ? this.grafo.anclaBanco : undefined;
    this.anclado = ancla !== undefined && this.grafo.piezas.some((p) => p.uid === ancla);
    const elevar = caja.isEmpty() ? 0.5 : -caja.min.y + (this.anclado ? 0 : 0.05);
    this.origen.set(ap.posicion[0], ap.posicion[1] + elevar, ap.posicion[2]);
    this.rumbo = cuaternionDe([0, ap.rumboGrados, 0]);
    // Arrastre del cuerpo (BL-T8-AIRE): sin las aletas ni las alas, que llevan el suyo (`aplicarAletasTierra`).
    this.cdA = cdACuerpoVehiculoM2(this.grafo, this.def);
    this.cohete = datosCohete(this.grafo, this.def);
    if (this.cohete) this.calcularInerciaDeControl(this.cohete);
    this.aletasTierra = this.cohete ? [] : datosAletas(this.grafo, this.def);
    this.actuadores = null;

    const porUid = new Map(this.grafo.piezas.map((p) => [p.uid, p]));
    // BL-MEC: los mecanismos armados a mano se mueven en el banco; fuera de él sus uniones son rígidas, salvo con el ajuste «Mecanismos en vivo».
    const mecanismosRigidos = !this.escenario.banco && !this.opciones.mecanismosEnVivo;
    const grupos = gruposFijos(this.grafo, this.def, mecanismosRigidos);
    const grupoDe = new Map<Uid, number>();
    grupos.forEach((g, i) => g.forEach((uid) => grupoDe.set(uid, i)));

    // Una rueda sola, unida con bisagra a otro cuerpo, no es un cuerpo con collider: es una rueda de rayo (suspensión y agarre).
    // Una rueda suelta, sin unión, queda como cualquier otra pieza.
    const ruedaDeRayo = new Set<Uid>();
    for (const g of grupos) {
      const uid = g[0]!;
      if (g.length !== 1 || this.def(porUid.get(uid)!.tipo)?.categoria !== 'rueda') continue;
      const u = this.grafo.uniones.find((x) => x.tipo === 'bisagra' && (x.a.pieza === uid || x.b.pieza === uid));
      const otro = u && (u.a.pieza === uid ? u.b.pieza : u.a.pieza);
      if (otro !== undefined && grupoDe.has(otro) && grupoDe.get(otro) !== grupoDe.get(uid)) ruedaDeRayo.add(uid);
    }

    let id = 0;
    let masaMayor = -1;
    this.masaTotal = 0;
    for (const grupo of grupos) {
      const esRayo = grupo.length === 1 && ruedaDeRayo.has(grupo[0]!);
      const anclaAqui = this.anclado && grupo.includes(this.grafo.anclaBanco!);
      const desc = (esRayo ? RAPIER.RigidBodyDesc.kinematicPositionBased() : anclaAqui ? RAPIER.RigidBodyDesc.fixed() : RAPIER.RigidBodyDesc.dynamic())
        .setTranslation(this.origen.x, this.origen.y, this.origen.z)
        .setRotation({ x: this.rumbo.x, y: this.rumbo.y, z: this.rumbo.z, w: this.rumbo.w })
        .setAngularDamping(0.05)
        .setLinearDamping(0)
        .setCcdEnabled(!esRayo);
      const cuerpo = this.mundo.createRigidBody(desc);
      const colliders: RAPIER.Collider[] = [];
      let masaGrupo = 0;
      for (const uid of grupo) {
        const p = porUid.get(uid)!;
        const d = this.def(p.tipo);
        if (!d) continue;
        this.cuerpoDePieza.set(uid, id);
        if (esRayo) continue;
        const c = colliderEscalado(d, p);
        const qp = cuaternionDe(p.rotacion);
        const m = masaPiezaKg(d, p);
        const agarre = d.stats.find((s) => s.clave === 'agarre')?.valor ?? 0.6;
        // Pieza esculpida: los colliders salen de sus convexos (BL-T3-FORMA, `convexosDePieza`), no de la caja que la envuelve. La masa de la pieza
        // se reparte entre ellos según su volumen (Rapier lo calcula con densidad 1).
        const convexos = FISICA_USA_CONVEXOS_ESCULPIDOS ? convexosDePieza(d, p) : null;
        const descConvexos = (convexos?.convexos ?? []).map((vs) => RAPIER.ColliderDesc.convexHull(new Float32Array(vs.flat()))).filter((x): x is RAPIER.ColliderDesc => x !== null);
        if (convexos && descConvexos.length > 0) {
          masaGrupo += m;
          const creados = descConvexos.map((cd2) =>
            this.mundo.createCollider(
              cd2.setDensity(1).setTranslation(...p.posicion).setRotation({ x: qp.x, y: qp.y, z: qp.z, w: qp.w }).setFriction(agarre).setRestitution(0).setCollisionGroups(GRUPO_VEHICULO),
              cuerpo,
            ),
          );
          const total = creados.reduce((sum, col) => sum + col.mass(), 0);
          for (const col of creados) col.setMass(total > 0 ? (m * col.mass()) / total : m / creados.length);
          colliders.push(...creados);
          continue;
        }
        let cd: RAPIER.ColliderDesc;
        if (c.tipo === 'caja') cd = colliderDeCaja(d, p, c.medidas);
        else if (c.tipo === 'esfera') cd = RAPIER.ColliderDesc.ball(c.radio);
        else {
          cd = RAPIER.ColliderDesc.roundCylinder(c.alto / 2 - 0.03, c.radio - 0.03, 0.03);
          // El cilindro de Rapier va a lo largo de Y; se gira al eje declarado.
          const ajuste = new Quaternion();
          if (c.eje === 'x') ajuste.setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2);
          if (c.eje === 'z') ajuste.setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2);
          qp.multiply(ajuste);
        }
        masaGrupo += m;
        cd.setTranslation(...p.posicion)
          .setRotation({ x: qp.x, y: qp.y, z: qp.z, w: qp.w })
          .setMass(m)
          .setFriction(agarre)
          .setRestitution(0)
          .setCollisionGroups(GRUPO_VEHICULO);
        colliders.push(this.mundo.createCollider(cd, cuerpo));
      }
      this.masaTotal += masaGrupo;
      if (masaGrupo > masaMayor) {
        masaMayor = masaGrupo;
        this.chasis = id;
      }
      this.cuerpos.push({ id, cuerpo, piezas: grupo, colliders });
      id++;
    }

    // Uniones móviles entre cuerpos distintos (las ruedas de rayo no llevan: su giro lo da el modelo de rueda). Bisagra → revoluta; BL-MEC: corredera →
    // prismática con su recorrido como topes; rótula → esférica. El ancla y el eje salen de la unión (herramienta «Unir») o, si no los trae, del punto `a`.
    // Un lazo cerrado (biela → pistón → guía) es solo una unión más entre cuerpos que ya estaban unidos por otro camino: Rapier lo resuelve igual.
    // BL-MEC parte 2: cada junta que gira o desliza queda anotada, para que un acople (engranaje, correa, cremallera) encuentre el eje de sus piezas.
    const juntas: JuntaAnotada[] = [];
    for (const u of this.grafo.uniones) {
      if (u.tipo === 'fija' || esUnionAcople(u.tipo) || (mecanismosRigidos && esUnionDeMecanismo(u)) || ruedaDeRayo.has(u.a.pieza) || ruedaDeRayo.has(u.b.pieza)) continue;
      const ca = this.cuerpoDePieza.get(u.a.pieza);
      const cb = this.cuerpoDePieza.get(u.b.pieza);
      if (ca === undefined || cb === undefined || ca === cb) continue;
      const pa = porUid.get(u.a.pieza)!;
      const da = this.def(pa.tipo);
      const punto = da && puntosEnVehiculo(da, pa).find((x) => x.id === u.a.punto);
      if (!punto && (!u.ancla || (!u.eje && u.tipo !== 'rotula'))) continue;
      // Todos los cuerpos nacen con el mismo origen y giro, así que el ancla local es la misma en los dos.
      const ancla = u.ancla ? new Vector3(...u.ancla) : punto!.posicion;
      const eje = u.eje ? new Vector3(...u.eje).normalize() : punto!.normal;
      const datos =
        u.tipo === 'rotula'
          ? RAPIER.JointData.spherical(v(ancla), v(ancla))
          : u.tipo === 'corredera'
            ? RAPIER.JointData.prismatic(v(ancla), v(ancla), v(eje))
            : RAPIER.JointData.revolute(v(ancla), v(ancla), v(eje));
      const junta = this.mundo.createImpulseJoint(datos, this.cuerpos[ca]!.cuerpo, this.cuerpos[cb]!.cuerpo, true);
      if (u.tipo !== 'rotula') juntas.push({ ca, cb, eje: eje.clone().normalize(), ancla: ancla.clone(), desliza: u.tipo === 'corredera' });
      if (u.tipo === 'corredera') {
        const [min, max] = u.recorrido ?? [0, 0.5];
        (junta as RAPIER.UnitImpulseJoint).setLimits(min, max);
      }
    }

    // Actuadores (D-39): entre el cuerpo de la cara base y el de la cara móvil va una unión revoluta (bisagra con motor) o prismática (pistón).
    const entradas: EntradaActuador[] = [];
    for (const p of this.grafo.piezas) {
      const d = this.def(p.tipo);
      const a = d?.actuador;
      if (!d || !a) continue;
      const union = this.grafo.uniones.find((x) => x.tipo === 'fija' && ((x.a.pieza === p.uid && x.a.punto !== 'base') || (x.b.pieza === p.uid && x.b.punto !== 'base')));
      if (!union) continue;
      const [punto, colgada] = union.a.pieza === p.uid ? [union.a.punto, union.b.pieza] : [union.b.punto, union.a.pieza];
      const base = this.cuerpoDePieza.get(p.uid);
      const movil = this.cuerpoDePieza.get(colgada);
      const pu = puntosEnVehiculo(d, p).find((x) => x.id === punto);
      if (base === undefined || movil === undefined || base === movil || !pu) continue;
      juntas.push({ ca: base, cb: movil, eje: pu.normal.clone().normalize(), ancla: new Vector3(...p.posicion), desliza: a.tipo === 'piston' });
      entradas.push({
        uid: p.uid,
        tipo: a.tipo,
        padre: this.cuerpos[base]!.cuerpo,
        hijo: this.cuerpos[movil]!.cuerpo,
        ancla: new Vector3(...p.posicion),
        eje: pu.normal.clone(),
        recorrido: [a.recorrido[0], a.recorrido[1]],
        esfuerzoMax: a.esfuerzoMax,
        velocidadMax: a.velocidadMax,
        // BL-MEC: la bisagra con motor en giro continuo (sin topes).
        ...(a.tipo === 'bisagra-motor' && p.actuador?.giro ? { giroRpm: p.actuador.giro.rpm } : {}),
      });
    }
    if (entradas.length > 0) this.actuadores = new Actuadores(this.mundo, entradas);
    this.acoples = mecanismosRigidos ? null : this.armarAcoples(juntas);

    // Ruedas de rayo: la masa de cada una se suma al cuerpo donde se apoya (su collider no choca con nada).
    const apoyoDe = (uid: Uid): { otro: Uid; punto: string } => {
      const u = this.grafo.uniones.find((x) => x.tipo === 'bisagra' && (x.a.pieza === uid || x.b.pieza === uid))!;
      return u.a.pieza === uid ? { otro: u.b.pieza, punto: u.a.punto } : { otro: u.a.pieza, punto: u.b.punto };
    };
    for (const p of this.grafo.piezas) {
      if (!ruedaDeRayo.has(p.uid)) continue;
      const mRueda = masaPiezaKg(this.def(p.tipo)!, p);
      this.mundo.createCollider(
        RAPIER.ColliderDesc.ball(0.01).setTranslation(...p.posicion).setMass(mRueda).setCollisionGroups(0),
        this.cuerpos[this.cuerpoDePieza.get(apoyoDe(p.uid).otro)!]!.cuerpo,
      );
      this.masaTotal += mRueda;
    }

    // Parámetros de cada rueda: eje, lado, suspensión y agarre.
    const centro = centroDeMasa(this.grafo, this.def);
    const delanteras = new Set(ruedasDelanteras(this.grafo, this.def));
    this.conDireccion = delanteras.size > 0;
    this.distanciaEjesM = distanciaEntreEjesM(this.grafo, this.def);
    this.agarreMinimo = Math.min(1e9, ...[...ruedaDeRayo].map((u) => parametrosDeRueda(this.def, this.grafo, u)?.agarreMu ?? 1));
    const nRuedas = Math.max(1, ruedaDeRayo.size);
    const masaPorRueda = this.masaTotal / nRuedas;
    for (const p of this.grafo.piezas) {
      if (!ruedaDeRayo.has(p.uid)) continue;
      const d = this.def(p.tipo)!;
      const par = parametrosDeRueda(this.def, this.grafo, p.uid)!;
      const { otro, punto } = apoyoDe(p.uid);
      const pr = puntosEnVehiculo(d, p).find((x) => x.id === punto);
      if (!pr) continue;
      const eje = pr.normal.clone();
      // Adelante = eje × Y; si apunta hacia −Z, se invierte el eje.
      if (new Vector3().crossVectors(eje, ARRIBA).z < 0) eje.negate();
      const reposo = Math.min(Math.max((masaPorRueda * GRAVEDAD_REF) / par.rigidezNm, 0.1 * par.recorridoM), 0.85 * par.recorridoM);
      this.ruedas.push({
        uid: p.uid,
        cuerpo: this.cuerpoDePieza.get(p.uid)!,
        chasis: this.cuerpoDePieza.get(otro)!,
        eje,
        lado: Math.sign(p.posicion[0] - centro.x) || 0,
        radio: par.radioM,
        posLocal: new Vector3(...p.posicion),
        rigidez: par.rigidezNm,
        recorrido: par.recorridoM,
        amort: amortiguamientoNsm(par.rigidezNm, masaPorRueda, AMORTIGUAMIENTO_RELATIVO),
        mu: par.agarreMu,
        masaRuedaKg: masaPorRueda,
        masaPropiaKg: par.masaKg,
        compresionReposo: reposo,
        delantera: delanteras.has(p.uid),
        compresion: reposo,
        contacto: false,
        volanteRad: 0,
        giroRad: 0,
        omega: 0,
        parNm: 0,
      });
    }
    this.guardarPoses(true);
  }

  private guardarPoses(inicial = false): void {
    for (const c of this.cuerpos) {
      const t = c.cuerpo.translation();
      const r = c.cuerpo.rotation();
      const pose: Pose = { posicion: new Vector3(t.x, t.y, t.z), rotacion: new Quaternion(r.x, r.y, r.z, r.w) };
      if (!inicial) this.previas.set(c.id, this.actuales.get(c.id) ?? pose);
      else this.previas.set(c.id, pose);
      this.actuales.set(c.id, pose);
    }
  }

  /** Pose interpolada de cada cuerpo entre los dos últimos pasos (alfa de 0 a 1). */
  poseInterpolada(cuerpo: number, alfa: number): Pose | undefined {
    const a = this.previas.get(cuerpo);
    const b = this.actuales.get(cuerpo);
    if (!a || !b) return b;
    return { posicion: a.posicion.clone().lerp(b.posicion, alfa), rotacion: a.rotacion.clone().slerp(b.rotacion, alfa) };
  }

  cuerpoDe(pieza: Uid): number | undefined {
    return this.cuerpoDePieza.get(pieza);
  }

  get idChasis(): number {
    return this.chasis;
  }

  /** Vuelve a poner el vehículo en el punto de aparición. */
  /**
   * BL-MEC parte 2 (D-40): los acoples del grafo (engranaje, correa) con el eje de cada pieza: la junta que la deja girar (o deslizar, una cremallera) respecto de
   * otro cuerpo, paralela a su propio eje. Una pieza sin esa junta no se acopla (el taller ya lo avisó al unir).
   */
  private armarAcoples(juntas: JuntaAnotada[]): Acoples | null {
    const entradas: EntradaAcople[] = [];
    const ejeDe = (uid: Uid, ejePieza: Vector3, desliza: boolean): EjeAcople | null => {
      const c = this.cuerpoDePieza.get(uid);
      const p = this.grafo.piezas.find((x) => x.uid === uid);
      if (c === undefined || !p) return null;
      const centro = new Vector3(...p.posicion);
      let mejor: { j: JuntaAnotada; d: number } | null = null;
      for (const j of juntas) {
        if ((j.ca !== c && j.cb !== c) || j.ca === j.cb || j.desliza !== desliza || Math.abs(j.eje.dot(ejePieza)) < 0.99) continue;
        const fuera = centro.clone().sub(j.ancla);
        fuera.addScaledVector(j.eje, -fuera.dot(j.eje));
        const d = desliza ? 0 : fuera.length();
        if (!mejor || d < mejor.d) mejor = { j, d };
      }
      if (!mejor) return null;
      const otro = mejor.j.ca === c ? mejor.j.cb : mejor.j.ca;
      // El eje de la junta, con el sentido del eje de la pieza (la relación se mide sobre ese).
      const eje = mejor.j.eje.clone().multiplyScalar(Math.sign(mejor.j.eje.dot(ejePieza)));
      return { cuerpo: this.cuerpos[c]!.cuerpo, otro: this.cuerpos[otro]!.cuerpo, eje, ancla: mejor.j.ancla.clone(), desliza };
    };
    for (const u of this.grafo.uniones) {
      if (!esUnionAcople(u.tipo)) continue;
      const r = relacionAcople(this.grafo, this.def, u.a.pieza, u.b.pieza, u.tipo);
      if (!r.ok) continue;
      const a = ejeDe(u.a.pieza, r.ejeA, r.deslizaA);
      const b = ejeDe(u.b.pieza, r.ejeB, r.deslizaB);
      if (!a || !b) continue;
      // Con leva, la fuerza sobre el seguidor la limita el par de la leva sobre su excentricidad.
      const esfuerzoMaxB = r.perfil ? r.parMaxA / Math.max(0.01, Math.abs(r.perfil.amplitudM)) : Math.min(r.parMaxB, r.parMaxA / Math.abs(r.relacion));
      entradas.push({ uid: u.uid, a, b, relacion: r.relacion, esfuerzoMaxB, ...(r.perfil ? { perfil: r.perfil } : {}) });
    }
    // F6 (D-64): los escapes regulan el eje de su pieza; con la misma junta que buscaría un acople.
    const { escapes } = entradasEscape(this.grafo, this.def, (uid, eje) => ejeDe(uid, eje, false));
    return entradas.length > 0 || escapes.length > 0 ? new Acoples(entradas, escapes) : null;
  }

  /** Para pruebas y el banco: cuánto giró (o avanzó) cada lado de cada acople y su desfase. */
  estadosAcoples(): ReturnType<Acoples['estados']> {
    return this.acoples ? this.acoples.estados() : [];
  }

  /** F6, para pruebas: el giro, el desfase y si está parado cada escape. */
  estadosEscapes(): ReturnType<Acoples['estadosEscapes']> {
    return this.acoples ? this.acoples.estadosEscapes() : [];
  }

  reaparecer(): void {
    for (const c of this.cuerpos) this.mundo.removeRigidBody(c.cuerpo);
    this.cuerpos = [];
    this.cuerpoDePieza.clear();
    this.ruedas = [];
    this.velAnterior.set(0, 0, 0);
    this.aceleracionG = 0;
    this.limitesPaso = [];
    this.usoPaso = new Map();
    this.limitesAvisados = new Set();
    this.aire = [];
    for (const e of this.ejesMotor) e.reiniciar();
    this.dino?.olvidar();
    this.angulosMotor.clear();
    this.armarVehiculo();
  }

  /**
   * F6: los motores de cilindros del banco, con su giro (rpm) y el ángulo de su cigüeñal (0 a 720°), para dibujarlos por dentro. Vacío fuera del banco.
   * Un motor anclado solo gira con su eje propio; uno con camino a las ruedas, con el giro de ellas por lo que multiplica el camino.
   */
  /** F6: el motor anclado solo que mide el dinamómetro, o null si en el banco no hay ninguno. */
  get uidDinamometro(): Uid | null {
    return this.dino?.eje.uid ?? null;
  }

  /** F6: olvida la curva medida por el dinamómetro (al empezar un barrido nuevo). */
  reiniciarDinamometro(): void {
    this.dino?.olvidar();
  }

  motoresBanco(): { uid: Uid; rpm: number; anguloGrados: number }[] {
    if (!this.escenario.banco || !this.plan) return [];
    const res = this.ejesMotor.map((e) => ({ uid: e.uid, rpm: e.rpm, anguloGrados: e.anguloGrados }));
    for (const m of this.plan.motores) {
      if (m.ramas.length === 0) continue;
      res.push({ uid: m.uid, rpm: this.rpmDeMotorConRuedas(m), anguloGrados: this.angulosMotor.get(m.uid) ?? 0 });
    }
    return res;
  }

  private rpmDeMotorConRuedas(m: PlanTren['motores'][number]): number {
    const omegaDe = new Map(this.ruedas.map((r) => [r.uid, r.omega]));
    const omega = m.ramas.reduce((suma, r) => suma + Math.abs(omegaDe.get(r.rueda) ?? 0) * r.ganancia, 0) / m.ramas.length;
    return (omega * 60) / (2 * Math.PI);
  }

  /** Un rayo hacia abajo del vehículo desde el anclaje de la rueda: distancia, normal y fricción del suelo. */
  private rayoDeRueda(r: RuedaFisica, origen: Vector3, abajo: Vector3): { d: number; normal: Vector3; friccion: number } | null {
    // Anclado a la mesa del banco (D-44), las ruedas no tocan el suelo: giran libres y se miden.
    if (this.anclado) return null;
    const rayo = new RAPIER.Ray(v(origen), v(abajo));
    const golpe = this.mundo.castRayAndGetNormal(rayo, r.recorrido + r.radio, true, undefined, GRUPO_RAYO);
    if (!golpe) return null;
    return { d: golpe.timeOfImpact, normal: aVec(golpe.normal), friccion: golpe.collider.friction() };
  }

  /**
   * Un paso de física. Las órdenes de cabeceo y guiñada viajan en `ordenes` como las demás (D-27); sin ellas, el empuje sale recto.
   */
  avanzar(ordenes: OrdenesPiezas, reparto: RepartoEnergia): ResultadoPaso {
    const avisos: AvisoFisica[] = [];
    const chasis = this.cuerpos[this.chasis]?.cuerpo;
    const fuerzas: FuerzaPieza[] = [];
    const contactos: Contacto[] = [];
    const salidaRuedas: FuerzasRueda[] = [];
    if (!chasis) return { estado: this.estado(fuerzas, contactos), telemetria: this.telemetria(0), avisos, ruedas: salidaRuedas, avisosActuador: [] };

    const com = chasis.worldCom();
    const cond = condicionesEn(this.escenario, com.y);
    this.mundo.gravity = new RAPIER.Vector3(0, -cond.gravedadMs2, 0);
    const dt = PASO_FISICA_S;
    this.aire = [];

    // Potencia y par disponibles: suma de motores, según lo que pidieron y lo que les dio la red.
    let potencia = 0;
    let par = 0;
    let omegaMax = Infinity;
    const ordenesDe = new Map<Uid, Map<string, number>>();
    for (const o of ordenes.ordenes) {
      if (!ordenesDe.has(o.pieza)) ordenesDe.set(o.pieza, new Map());
      ordenesDe.get(o.pieza)!.set(o.tipo, o.intensidad);
      if (o.tipo !== 'acelerar') continue;
      const p = this.grafo.piezas.find((x) => x.uid === o.pieza);
      const d = p && this.def(p.tipo);
      if (!d || d.categoria !== 'motor') continue;
      const frac = (reparto.fracciones[o.pieza] ?? 0) * (d.energia.consumoW > 0 ? Math.min(1, o.demandaW / d.energia.consumoW) : 0);
      potencia += (d.stats.find((s) => s.clave === 'potencia')?.valor ?? 0) * frac;
      par += (d.stats.find((s) => s.clave === 'par')?.valor ?? 0) * frac;
      const rpm = d.stats.find((s) => s.clave === 'rpmMax')?.valor;
      if (rpm) omegaMax = Math.min(omegaMax, (rpm * 2 * Math.PI) / 60);
    }

    // Tren motriz (D-30): el par de los motores de cilindros, por el camino que los une a las ruedas o, sin caminos, en el montón común de arriba.
    let tren: SalidaTren | null = null;
    if (this.plan) {
      const acelerador: Record<Uid, number> = {};
      for (const m of this.plan.motores) acelerador[m.uid] = ordenesDe.get(m.uid)?.get('acelerar') ?? 0;
      const omegaRueda = new Map(this.ruedas.map((r) => [r.uid, r.omega]));
      tren = calcularTren(this.plan, { acelerador, combustible: reparto.fraccionesCombustible, omegaRueda });
      par += tren.implicito.parNm;
      potencia += tren.implicito.potenciaW;
      omegaMax = Math.min(omegaMax, tren.implicito.omegaMaxRadS);
    }
    const parTrenDe = (uid: Uid) => tren?.parRuedaNm.get(uid) ?? 0;

    // F6 (BL-T6-BANCO): el cigüeñal de cada motor anclado solo, con el freno del dinamómetro si se lo pide (`OrdenPieza.cargaNm` en una orden `frenar` al motor).
    for (const e of this.ejesMotor) {
      const carga = ordenes.ordenes.find((o) => o.pieza === e.uid && o.tipo === 'frenar' && o.cargaNm !== undefined)?.cargaNm;
      if (carga !== undefined && e === this.dino?.eje) this.dinoActivo = true;
      const combustible = reparto.fraccionesCombustible?.[e.uid] ?? 1;
      e.avanzar(dt, { acelerador: ordenesDe.get(e.uid)?.get('acelerar') ?? 0, combustible, ...(carga !== undefined ? { cargaNm: carga } : {}) });
      if (e === this.dino?.eje) this.dino.registrar(dt, combustible);
    }
    if (this.escenario.banco && this.plan) {
      for (const m of this.plan.motores) {
        if (m.ramas.length === 0) continue;
        const grados = (this.rpmDeMotorConRuedas(m) * 360 * dt) / 60;
        this.angulosMotor.set(m.uid, ((this.angulosMotor.get(m.uid) ?? 0) + grados) % 720);
      }
    }
    const patinan: LimiteFisica[] = [];
    const uso = new Map<Uid, number>();
    const sumarUso = (uid: Uid, x: number) => {
      if (Number.isFinite(x) && x > 0) uso.set(uid, Math.max(uso.get(uid) ?? 0, x));
    };
    for (const u of tren?.usoCapacidad ?? []) sumarUso(u.uid, u.uso);

    const velChasis = aVec(chasis.linvel());
    const rapidezChasis = velChasis.length();
    const motrices = this.ruedas.filter((r) => ordenesDe.get(r.uid)?.has('acelerar'));
    this.motrizPaso = new Set(motrices.map((r) => r.uid));
    const n = Math.max(1, motrices.length);
    const paso = (VELOCIDAD_VOLANTE_GRADOS_S * Math.PI) / 180 * dt;
    let girarTotal = 0;
    let algunaEnSuelo = false;
    const impulsos: { cuerpo: RAPIER.RigidBody; impulso: Vector3; punto: Vector3 }[] = [];

    // Pasada 1: dirección, rayo y carga de cada rueda, con la velocidad del inicio del paso.
    interface Contacto1 {
      r: RuedaFisica;
      cuerpoApoyo: RAPIER.RigidBody;
      salida: FuerzasRueda;
      arriba: Vector3;
      punto: Vector3;
      normal: Vector3;
      friccion: number;
      adelante: Vector3;
      izquierda: Vector3;
      vAdelante: number;
      vLateral: number;
      carga: number;
      frenar: number;
      girar: number;
      mando: number;
    }
    const enContacto: Contacto1[] = [];
    for (const r of this.ruedas) {
      const cuerpoApoyo = this.cuerpos[r.chasis]?.cuerpo;
      if (!cuerpoApoyo) continue;
      const o = ordenesDe.get(r.uid);
      const acel = o?.get('acelerar') ?? 0;
      const girar = o?.get('girar') ?? 0;
      const frenar = o?.get('frenar') ?? 0;
      girarTotal += girar;

      // Dirección: las ruedas delanteras giran hasta un ángulo que baja con la velocidad.
      const objetivo = this.conDireccion && r.delantera ? (-girar * anguloGiroEfectivoGrados(rapidezChasis, this.distanciaEjesM, this.agarreMinimo) * Math.PI) / 180 : 0;
      r.volanteRad += Math.max(-paso, Math.min(paso, objetivo - r.volanteRad));

      const t = aVec(cuerpoApoyo.translation());
      const qr = cuerpoApoyo.rotation();
      const q = new Quaternion(qr.x, qr.y, qr.z, qr.w);
      const arriba = ARRIBA.clone().applyQuaternion(q);
      // El anclaje está arriba del recorrido: con la compresión de reposo, la rueda queda donde el taller la dibuja.
      const ancla = r.posLocal.clone().addScaledVector(ARRIBA, r.recorrido - r.compresionReposo).applyQuaternion(q).add(t);
      const golpe = this.rayoDeRueda(r, ancla, arriba.clone().negate());
      const compresion = golpe ? r.recorrido + r.radio - golpe.d : 0;
      const contacto = !!golpe && compresion > 0;
      const velCompresion = contacto && r.contacto ? Math.max(-3, Math.min(3, (compresion - r.compresion) / dt)) : 0;

      const salida: FuerzasRueda = {
        pieza: r.uid,
        enSuelo: contacto,
        suspensionN: 0,
        traccionN: 0,
        frenoN: 0,
        lateralN: 0,
        rodaduraN: 0,
        compresionM: Math.max(0, Math.min(r.recorrido, contacto ? compresion : 0)),
        anguloGiroGrados: (r.volanteRad * 180) / Math.PI,
        derrapa: false,
      };
      salidaRuedas.push(salida);

      if (contacto && golpe) {
        algunaEnSuelo = true;
        const punto = ancla.clone().addScaledVector(arriba, -golpe.d);
        const carga = fuerzaSuspensionN(compresion, velCompresion, r.recorrido, r.rigidez, r.amort);
        salida.suspensionN = carga;

        // Direcciones en el plano del suelo: adelante (con el giro de la rueda) y a la izquierda.
        const adelanteChasis = new Vector3(0, 0, 1).applyAxisAngle(ARRIBA, r.volanteRad).applyQuaternion(q);
        const adelante = adelanteChasis.clone().addScaledVector(golpe.normal, -adelanteChasis.dot(golpe.normal));
        if (adelante.lengthSq() < 1e-6) adelante.set(0, 0, 1).applyQuaternion(q);
        adelante.normalize();
        const izquierda = new Vector3().crossVectors(golpe.normal, adelante).normalize();
        const vPunto = aVec(cuerpoApoyo.velocityAtPoint(v(punto)));
        const vAdelante = vPunto.dot(adelante);
        r.omega = vAdelante / r.radio;
        let mando = Math.max(-1, Math.min(1, acel + (this.conDireccion ? 0 : girar * DIFERENCIAL_GIRO * r.lado)));
        if (Math.abs(r.omega) >= omegaMax && Math.sign(r.omega) === Math.sign(mando)) mando = 0;
        enContacto.push({ r, cuerpoApoyo, salida, arriba, punto, normal: golpe.normal, friccion: golpe.friccion, adelante, izquierda, vAdelante, vLateral: vPunto.dot(izquierda), carga, frenar, girar, mando });
        contactos.push({ cuerpo: r.cuerpo, punto: aV3(punto), normal: [golpe.normal.x, golpe.normal.y, golpe.normal.z] });
        r.compresion = compresion;
      } else {
        // En el aire la rueda gira con el motor y se frena sola; el resorte se estira.
        const inercia = 0.5 * r.masaPropiaKg * r.radio * r.radio;
        const mando = Math.max(-1, Math.min(1, acel));
        const parMotor = mando !== 0 && potencia > 0 && Math.abs(r.omega) < omegaMax ? Math.abs(mando) * Math.min(par / n, 1e9) : 0;
        if (parMotor > 0) r.omega += ((Math.sign(mando) * parMotor) / inercia) * dt;
        r.omega += (parTrenDe(r.uid) / inercia) * dt;
        r.parNm = parMotor + Math.abs(parTrenDe(r.uid));
        r.omega *= 1 - Math.min(1, (0.5 + 8 * Math.max(0, frenar)) * dt);
        r.compresion = 0;
        for (const tipo of ORDEN_FUERZAS_RUEDA) fuerzas.push({ pieza: r.uid, fuerza: [0, 0, 0], torque: [0, 0, 0], punto: aV3(ancla), tipo });
      }
      r.contacto = contacto;
      if (contacto) r.parNm = 0;
      r.giroRad += r.omega * dt;
    }

    // Tracción: lo que pide el motor a cada rueda (par y potencia repartidos en partes iguales)...
    const pedida = new Map<Uid, number>();
    let pedidaTotal = 0;
    let cargaMotriz = 0;
    for (const c of enContacto) {
      let f = 0;
      if (c.mando !== 0 && potencia > 0) {
        const porRueda = Math.min(par / n, potencia / n / Math.max(Math.abs(c.r.omega), 1));
        f = (Math.sign(c.mando) * Math.abs(c.mando) * porRueda) / c.r.radio;
      }
      pedida.set(c.r.uid, f);
      pedidaTotal += f;
      if (f !== 0) cargaMotriz += c.carga;
    }
    // El par que llega por un camino de uniones no se reparte según la carga: es el de esa rueda (un eje rígido).

    // Pasada 2: fuerzas del neumático. Con dirección, la tracción total se reparte según la carga de cada rueda (así un carro
    // con el peso descentrado no se va de lado al acelerar); como tanque, cada rueda recibe lo suyo (par distinto a cada lado).
    for (const c of enContacto) {
      const { r, cuerpoApoyo, salida, arriba, punto, adelante, izquierda } = c;
      const propia = pedida.get(r.uid) ?? 0;
      const porCable = this.conDireccion && cargaMotriz > 0 && propia !== 0 ? (pedidaTotal * c.carga) / cargaMotriz : propia;
      const traccionPedida = porCable + parTrenDe(r.uid) / r.radio;
      const f = fuerzasNeumatico({
        vAdelanteMs: c.vAdelante,
        vLateralMs: c.vLateral,
        cargaN: c.carga,
        mu: r.mu * c.friccion,
        factorLateral: this.conDireccion && !r.delantera ? FACTOR_AGARRE_LATERAL_TRASERO : 1,
        traccionPedidaN: traccionPedida,
        frenoPedidoN: (PAR_FRENO_NM / r.radio) * Math.max(0, Math.min(1, c.frenar)),
        masaRuedaKg: r.masaRuedaKg,
        dt,
        rodadura: COEF_RODADURA,
      });
      // Uso del agarre de esta rueda: lo que pide el motor sobre lo que deja μ × carga (D-35). Pasa de 1 si patina.
      if (Math.abs(traccionPedida) > 1 && c.carga > 0) sumarUso(r.uid, Math.abs(traccionPedida) / (r.mu * c.friccion * c.carga));
      salida.traccionN = f.traccionN;
      r.parNm = Math.abs(f.traccionN) * r.radio;
      salida.frenoN = f.frenoN;
      salida.rodaduraN = f.rodaduraN;
      salida.lateralN = f.lateralN * (this.conDireccion || c.girar === 0 ? 1 : AGARRE_LATERAL_SIN_DIRECCION);
      salida.derrapa = f.derrapa;
      // La rueda patina si el agarre (μ × carga) no deja pasar lo que pide el motor: se publica con su cifra, sin frenar y sin romper (D-17).
      if (this.plan && c.frenar <= 0 && Math.abs(traccionPedida) > 1 && Math.abs(f.traccionN) < Math.abs(traccionPedida) * 0.999) {
        patinan.push({ uid: r.uid, tipo: 'rueda-patina', pedidoNm: Math.abs(traccionPedida) * r.radio, capacidadNm: Math.abs(f.traccionN + f.frenoN + f.rodaduraN) * r.radio });
      }

      // Las fuerzas del neumático actúan a la altura del centro de masa (un poco menos las laterales): sin cabeceo exagerado.
      const cm = aVec(cuerpoApoyo.worldCom());
      const altura = Math.max(0, cm.clone().sub(punto).dot(arriba));
      const puntoLong = punto.clone().addScaledVector(arriba, altura * ALTURA_FUERZA_LONGITUDINAL);
      const puntoLat = punto.clone().addScaledVector(arriba, altura * ALTURA_FUERZA_LATERAL);
      const fLong = adelante.clone().multiplyScalar(f.traccionN + f.frenoN + f.rodaduraN);
      const fLat = izquierda.clone().multiplyScalar(salida.lateralN);
      const fSusp = arriba.clone().multiplyScalar(c.carga);
      // Los impulsos se aplican al terminar con todas las ruedas: cada una ve la velocidad del inicio del paso, no la que dejó la anterior.
      impulsos.push(
        { cuerpo: cuerpoApoyo, impulso: fSusp.clone().multiplyScalar(dt), punto },
        { cuerpo: cuerpoApoyo, impulso: fLong.clone().multiplyScalar(dt), punto: puntoLong },
        { cuerpo: cuerpoApoyo, impulso: fLat.clone().multiplyScalar(dt), punto: puntoLat },
      );
      const en = (vec: Vector3, tipo: NonNullable<FuerzaPieza['tipo']>): FuerzaPieza => ({ pieza: r.uid, fuerza: [vec.x, vec.y, vec.z], torque: [0, 0, 0], punto: aV3(punto), tipo });
      fuerzas.push(en(fSusp, 'suspension'), en(adelante.clone().multiplyScalar(f.traccionN), 'traccion'), en(adelante.clone().multiplyScalar(f.frenoN), 'freno'), en(fLat, 'lateral'));
    }

    for (const i of impulsos) i.cuerpo.applyImpulseAtPoint(v(i.impulso), v(i.punto), true);

    // Telemetría del tren: lo que limita y lo que se detuvo. Un aviso sale una vez, cuando el límite empieza.
    this.limitesPaso = [...(tren?.limites ?? []), ...patinan];
    this.usoPaso = uso;
    this.sinCombustiblePaso = tren?.sinCombustible ?? [];
    this.sinCaminoPaso = tren?.sinCamino ?? [];
    const claves = new Set(this.limitesPaso.map((l) => `${l.tipo}:${l.uid}`));
    const nuevos = new Set<AvisoFisica>();
    for (const l of this.limitesPaso) if (!this.limitesAvisados.has(`${l.tipo}:${l.uid}`)) nuevos.add(l.tipo);
    avisos.push(...nuevos);
    this.limitesAvisados = claves;

    // Sin ruedas delanteras que giren, el carro gira como un tanque: un torque de guiñada ayuda al par distinto de cada lado.
    if (!this.conDireccion && algunaEnSuelo && girarTotal !== 0 && this.ruedas.length > 0) {
      const g = girarTotal / this.ruedas.length;
      const rot = chasis.rotation();
      const arriba = ARRIBA.clone().applyQuaternion(new Quaternion(rot.x, rot.y, rot.z, rot.w));
      chasis.applyTorqueImpulse(v(arriba.multiplyScalar(-g * AYUDA_GIRO_NM_POR_KG * this.masaTotal * dt)), true);
    }

    // Cohete: empuje de cada propulsor con energía, y el aire sobre el cuerpo, los conos y las aletas.
    if (this.cohete) this.aplicarCohete(ordenes, reparto, cond.densidadAireKgM3, fuerzas);

    // Arrastre: ½·ρ·Cd·A·v², contra la velocidad (D-9). Un cohete lo calcula aparte, por pieza (arriba).
    const vel = velChasis;
    const rapidez = rapidezChasis;
    if (!this.cohete && rapidez > 0.01 && this.cdA > 0) {
      const f = vel.clone().normalize().multiplyScalar(-0.5 * cond.densidadAireKgM3 * this.cdA * rapidez * rapidez);
      chasis.applyImpulse(v(f.clone().multiplyScalar(dt)), true);
      fuerzas.push({ pieza: this.cuerpos[this.chasis]!.piezas[0]!, fuerza: [f.x, f.y, f.z], torque: [0, 0, 0], punto: aV3(com) });
    }

    // Aletas de un vehículo de tierra y actuadores (D-39): el aire sobre cada aleta usa la orientación real de su cuerpo en este paso,
    // y los actuadores llevan lo que mueven al objetivo con la carga (peso y aire) ya conocida.
    if (this.aletasTierra.length > 0) this.aplicarAletasTierra(cond.densidadAireKgM3, fuerzas);
    const avisosActuador = this.actuadores ? this.actuadores.avanzar(ordenes, reparto, this.aire, cond.gravedadMs2, dt) : [];
    for (const a of avisosActuador) if (!avisos.includes(a.aviso)) avisos.push(a.aviso);

    if (this.acoples) this.acoples.aplicar(dt, cond.gravedadMs2);
    if (this.combustion) this.aplicarCombustion(dt, ordenesDe);
    const t0 = performance.now();
    this.mundo.step();
    const ms = performance.now() - t0;
    this.paso++;

    // Fallos: explosión numérica o fuera del mapa → reaparece con aviso.
    const nv = chasis.linvel();
    const np = chasis.worldCom();
    const rap = Math.hypot(nv.x, nv.y, nv.z);
    if (!Number.isFinite(rap) || rap > (this.cohete ? VELOCIDAD_EXPLOSION_COHETE_MS : VELOCIDAD_EXPLOSION_MS)) {
      avisos.push('reaparicion-explosion');
      this.reaparecer();
    } else if (Math.hypot(np.x, np.z) > this.escenario.limites.radioM || np.y < this.escenario.limites.alturaMinM) {
      avisos.push('reaparicion-borde');
      this.reaparecer();
    } else {
      this.colocarRuedas();
    }
    if (ms > PASO_FISICA_S * 1000 * 0.5) avisos.push('paso-lento');
    this.guardarPoses();
    return { estado: this.estado(fuerzas, contactos), telemetria: this.telemetria(ms), avisos, ruedas: salidaRuedas, avisosActuador };
  }


  /**
   * El aire sobre las aletas de un vehículo de tierra (el alerón de `RD-20`): la fuerza lateral contra la parte de la velocidad que cruza la placa
   * (½·ρ·CN·A·|v|·v_n) y, de canto, un arrastre contra la velocidad. La normal sale del cuerpo en que va la aleta, girado como esté en ESTE paso:
   * una aleta sobre una bisagra con motor, plegada casi no frena y desplegada sí. Cada fuerza se aplica en el punto de la aleta y queda anotada
   * como carga del actuador que la mueve.
   */
  private aplicarAletasTierra(rho: number, fuerzas: FuerzaPieza[]): void {
    if (rho <= 0) return;
    const dt = PASO_FISICA_S;
    for (const a of this.aletasTierra) {
      const id = this.cuerpoDePieza.get(a.uid);
      const cuerpo = id === undefined ? undefined : this.cuerpos[id]?.cuerpo;
      if (!cuerpo) continue;
      const qr = cuerpo.rotation();
      const q = new Quaternion(qr.x, qr.y, qr.z, qr.w);
      const punto = a.posLocal.clone().applyQuaternion(q).add(aVec(cuerpo.translation()));
      const normal = a.normalLocal.clone().applyQuaternion(q).normalize();
      const vp = aVec(cuerpo.velocityAtPoint(v(punto)));
      const rapidez = vp.length();
      if (rapidez < 0.01) continue;
      const lateral = normal.clone().multiplyScalar(-0.5 * rho * a.cn * a.areaM2 * rapidez * vp.dot(normal));
      const canto = vp.clone().multiplyScalar(-0.5 * rho * a.cdCanto * a.areaM2 * rapidez);
      const f = lateral.add(canto);
      // Un impulso nunca quita más cantidad de movimiento de la que lleva el cuerpo.
      const tope = (cuerpo.mass() * rapidez) / dt;
      if (f.length() > tope && tope > 0) f.multiplyScalar(tope / f.length());
      cuerpo.applyImpulseAtPoint(v(f.clone().multiplyScalar(dt)), v(punto), true);
      this.aire.push({ cuerpo: cuerpo.handle, fuerza: f.clone(), punto });
      fuerzas.push({ pieza: a.uid, fuerza: [f.x, f.y, f.z], torque: [0, 0, 0], punto: aV3(punto), tipo: 'arrastre' });
    }
  }

  /** Pone el vehículo en marcha a esta velocidad (todos sus cuerpos, en m/s, marco del mundo): para pruebas y para el banco. */
  fijarVelocidad(vel: Vec3): void {
    for (const c of this.cuerpos) if (c.cuerpo.isDynamic()) c.cuerpo.setLinvel(v(vel), true);
    this.velAnterior.set(vel[0], vel[1], vel[2]);
  }

  /** Inercia de cabeceo y de guiñada con las piezas como masas puntuales alrededor del centro de masa (lo justo para el control arcade). */
  private calcularInerciaDeControl(dc: DatosCohete): void {
    const piezas = this.grafo.piezas.flatMap((p) => {
      const d = this.def(p.tipo);
      return d ? [{ m: masaPiezaKg(d, p), r: centroDePieza(d, p) }] : [];
    });
    const masa = piezas.reduce((s, x) => s + x.m, 0);
    if (masa <= 0) return;
    const centro = piezas.reduce((c, x) => c.addScaledVector(x.r, x.m), new Vector3()).divideScalar(masa);
    const alrededor = (eje: Vector3) => piezas.reduce((s, x) => {
      const r = x.r.clone().sub(centro);
      return s + x.m * (r.lengthSq() - r.dot(eje) ** 2);
    }, 0);
    const guinada = new Vector3().crossVectors(new Vector3(1, 0, 0), dc.ejeLocal);
    if (guinada.lengthSq() < 1e-6) guinada.set(0, 0, 1);
    this.inerciaCabeceo = Math.max(1, alrededor(new Vector3(1, 0, 0)));
    this.inerciaGuinada = Math.max(1, alrededor(guinada.normalize()));
  }

  /**
   * Fuerzas del cohete en un paso (contrato `fuerzas-de-piezas`):
   * - por propulsor: empuje en N a lo largo de su eje (girado por cabeceo y guiñada), solo con energía; `tipo: 'empuje'`;
   * - por cono, aleta y cuerpo: arrastre del aire (½·ρ·CdA·v²) y, en las aletas y el cuerpo, la fuerza lateral que alinea el cohete
   *   con su velocidad; `tipo: 'arrastre'`. El torque de cada fuerza sale de su brazo respecto del centro de masa.
   * Todo se aplica como impulso en el punto de la pieza: el torque que estabiliza (o desestabiliza) sale de la física, no de un truco.
   */
  private aplicarCohete(ordenes: OrdenesPiezas, reparto: RepartoEnergia, rho: number, fuerzas: FuerzaPieza[]): void {
    const dc = this.cohete!;
    const dt = PASO_FISICA_S;
    const principal = this.cuerpos[this.chasis];
    if (!principal) return;
    const com = aVec(principal.cuerpo.worldCom());
    const cuerpoDe = (uid: Uid) => this.cuerpos[this.cuerpoDePieza.get(uid) ?? -1]?.cuerpo;
    const registrar = (pieza: Uid, f: Vector3, punto: Vector3, tipo: 'empuje' | 'arrastre') => {
      const torque = new Vector3().crossVectors(punto.clone().sub(com), f);
      fuerzas.push({ pieza, fuerza: [f.x, f.y, f.z], torque: [torque.x, torque.y, torque.z], punto: aV3(punto), tipo });
    };
    const mundoDe = (cuerpo: RAPIER.RigidBody, local: Vector3) => {
      const qr = cuerpo.rotation();
      return local.clone().applyQuaternion(new Quaternion(qr.x, qr.y, qr.z, qr.w)).add(aVec(cuerpo.translation()));
    };
    const rotarA = (cuerpo: RAPIER.RigidBody, local: Vector3) => {
      const qr = cuerpo.rotation();
      return local.clone().applyQuaternion(new Quaternion(qr.x, qr.y, qr.z, qr.w));
    };

    // Empuje de cada propulsor: lo mandado (0 a 1), sin pasarse de lo que se pidió a la red, por la fracción que la red repartió: sin energía, 0.
    const mando = new Map<Uid, { cabeceo: number | null; guinada: number | null }>();
    for (const o of ordenes.ordenes) {
      if (o.tipo !== 'cabeceo' && o.tipo !== 'guinada') continue;
      const m = mando.get(o.pieza) ?? { cabeceo: null, guinada: null };
      const i = Math.max(-1, Math.min(1, o.intensidad));
      if (o.tipo === 'cabeceo') m.cabeceo = i;
      else m.guinada = i;
      mando.set(o.pieza, m);
    }
    const empujes = dc.propulsores.map((pr) => {
      const orden = ordenes.ordenes.find((o) => o.pieza === pr.uid && o.tipo === 'empujar');
      const nivel = orden ? Math.min(Math.max(0, orden.intensidad), pr.consumoW > 0 ? Math.max(0, orden.demandaW) / pr.consumoW : 0) : 0;
      return pr.empujeN * nivel * Math.max(0, Math.min(1, reparto.fracciones[pr.uid] ?? 0));
    });

    // Control (cabeceo y guiñada), arcade: el mando pide una velocidad de giro y el empuje se orienta (hasta el tope del cardán de cada
    // propulsor) para llevar el giro hasta ella; con el mando suelto, frena el giro. Sin empuje no hay control: el torque sale del empuje.
    const qPrincipal = principal.cuerpo.rotation();
    const rotacion = new Quaternion(qPrincipal.x, qPrincipal.y, qPrincipal.z, qPrincipal.w);
    const omega = aVec(principal.cuerpo.angvel());
    const ejeCabeceo = new Vector3(1, 0, 0).applyQuaternion(rotacion);
    const ejeGuinada = new Vector3().crossVectors(new Vector3(1, 0, 0), dc.ejeLocal);
    if (ejeGuinada.lengthSq() < 1e-6) ejeGuinada.set(0, 0, 1);
    ejeGuinada.normalize().applyQuaternion(rotacion);
    const brazos = dc.propulsores.map((pr, i) => {
      const cuerpo = cuerpoDe(pr.uid);
      if (!cuerpo) return 0;
      const dir = rotarA(cuerpo, pr.dirLocal);
      return mundoDe(cuerpo, pr.posLocal).sub(com).dot(dir); // distancia a lo largo del eje desde el centro de masa; negativa si el propulsor va detrás
    });
    const giro = (tipo: 'cabeceo' | 'guinada', eje: Vector3, inercia: number): number => {
      let topeNm = 0;
      let pedido = 0;
      let n = 0;
      dc.propulsores.forEach((pr, i) => {
        const c = mando.get(pr.uid)?.[tipo];
        if (c === null || c === undefined) return;
        topeNm += empujes[i]! * Math.abs(brazos[i]!) * Math.sin(pr.cardanRad);
        pedido += c;
        n++;
      });
      if (n === 0 || topeNm <= 0) return 0;
      const deseada = (pedido / n) * VELOCIDAD_GIRO_CONTROL_RAD_S;
      const necesario = (inercia * (deseada - omega.dot(eje))) / RESPUESTA_CONTROL_S;
      return Math.max(-1, Math.min(1, necesario / topeNm));
    };
    const fCabeceo = giro('cabeceo', ejeCabeceo, this.inerciaCabeceo);
    const fGuinada = giro('guinada', ejeGuinada, this.inerciaGuinada);

    dc.propulsores.forEach((pr, i) => {
      const cuerpo = cuerpoDe(pr.uid);
      if (!cuerpo) return;
      const m = mando.get(pr.uid);
      // Un propulsor detrás del centro de masa gira la nariz hacia donde empuja hacia el lado contrario; delante, al revés.
      const signo = (brazos[i] ?? 0) <= 0 ? 1 : -1;
      const cabeceo = m?.cabeceo === null || m?.cabeceo === undefined ? 0 : fCabeceo * signo;
      const guinada = m?.guinada === null || m?.guinada === undefined ? 0 : fGuinada * signo;
      const dir = rotarA(cuerpo, direccionEmpuje(pr.dirLocal, cabeceo, guinada, pr.cardanRad));
      const f = dir.multiplyScalar(empujes[i]!);
      const punto = mundoDe(cuerpo, pr.posLocal);
      if (empujes[i]! > 0) cuerpo.applyImpulseAtPoint(v(f.clone().multiplyScalar(dt)), v(punto), true);
      registrar(pr.uid, f, punto, 'empuje');
    });
    if (rho <= 0) return;

    // Aire: contra la velocidad del punto de cada pieza. Un impulso nunca quita más cantidad de movimiento de la que lleva la velocidad.
    const masa = this.masaTotal;
    const aplicar = (cuerpo: RAPIER.RigidBody, pieza: Uid, f: Vector3, punto: Vector3, vRef: number) => {
      const tope = (masa * Math.abs(vRef)) / dt;
      if (f.length() > tope && tope > 0) f.multiplyScalar(tope / f.length());
      cuerpo.applyImpulseAtPoint(v(f.clone().multiplyScalar(dt)), v(punto), true);
      registrar(pieza, f, punto, 'arrastre');
    };
    const principalCuerpo = principal.cuerpo;
    const eje = rotarA(principalCuerpo, dc.ejeLocal).normalize();
    const velEnEje = (cuerpo: RAPIER.RigidBody, punto: Vector3) => {
      const vp = aVec(cuerpo.velocityAtPoint(v(punto)));
      return { vp, ax: vp.dot(eje) };
    };

    // Cuerpo: arrastre de frente en el centro de masa y fuerza lateral en el centro de presión (la caja del cuerpo, sin aletas).
    const piezaCuerpo = principal.piezas[0]!;
    {
      const { vp, ax } = velEnEje(principalCuerpo, com);
      const fAx = eje.clone().multiplyScalar(-0.5 * rho * cdACuerpoM2(dc) * Math.abs(ax) * ax);
      if (cdACuerpoM2(dc) > 0) aplicar(principalCuerpo, piezaCuerpo, fAx, com, ax);
      const cp = mundoDe(principalCuerpo, dc.cpLocal);
      const v2 = velEnEje(principalCuerpo, cp);
      const lat = v2.vp.clone().addScaledVector(eje, -v2.ax);
      const vl = lat.length();
      if (vl > 1e-3 && dc.areaLateralM2 > 0) aplicar(principalCuerpo, piezaCuerpo, lat.multiplyScalar(-0.5 * rho * CN_CUERPO * dc.areaLateralM2 * vl), cp, vl);
      void vp;
    }
    for (const c of dc.conos) {
      const cuerpo = cuerpoDe(c.uid);
      if (!cuerpo) continue;
      const punto = mundoDe(cuerpo, c.posLocal);
      const { ax } = velEnEje(cuerpo, punto);
      aplicar(cuerpo, c.uid, eje.clone().multiplyScalar(-0.5 * rho * cdAConoM2(c) * Math.abs(ax) * ax), punto, ax);
    }
    for (const a of dc.aletas) {
      const cuerpo = cuerpoDe(a.uid);
      if (!cuerpo) continue;
      const punto = mundoDe(cuerpo, a.posLocal);
      const normal = rotarA(cuerpo, a.normalLocal).normalize();
      const { vp, ax } = velEnEje(cuerpo, punto);
      // Fuerza lateral: contra la parte de la velocidad que cruza la placa, y proporcional al ángulo (como una aleta de verdad:
      // ½·ρ·CN·A·|v|·v_n). Así, con el cohete apenas torcido, ya empuja de vuelta. Arrastre de canto: contra la parte a lo largo del eje.
      const vn = vp.dot(normal);
      const lateral = normal.clone().multiplyScalar(-0.5 * rho * a.cn * a.areaM2 * vp.length() * vn);
      const canto = eje.clone().multiplyScalar(-0.5 * rho * cdAAletaM2(a) * Math.abs(ax) * ax);
      aplicar(cuerpo, a.uid, lateral.add(canto), punto, vp.length());
    }
  }

  /** Pone cada rueda de rayo donde la dejan la suspensión, la dirección y su giro (el dibujo lee estos cuerpos). */
  private colocarRuedas(): void {
    for (const r of this.ruedas) {
      const apoyo = this.cuerpos[r.chasis]?.cuerpo;
      const rueda = this.cuerpos[r.cuerpo]?.cuerpo;
      if (!apoyo || !rueda) continue;
      const t = aVec(apoyo.translation());
      const qr = apoyo.rotation();
      const qApoyo = new Quaternion(qr.x, qr.y, qr.z, qr.w);
      const centro = r.posLocal.clone().addScaledVector(ARRIBA, r.compresion - r.compresionReposo).applyQuaternion(qApoyo).add(t);
      const qRueda = qApoyo
        .clone()
        .multiply(new Quaternion().setFromAxisAngle(ARRIBA, r.volanteRad))
        .multiply(new Quaternion().setFromAxisAngle(r.eje, r.giroRad));
      const origen = centro.sub(r.posLocal.clone().applyQuaternion(qRueda));
      rueda.setTranslation(v(origen), false);
      rueda.setRotation({ x: qRueda.x, y: qRueda.y, z: qRueda.z, w: qRueda.w }, false);
    }
  }

  private estado(fuerzas: FuerzaPieza[], contactos: Contacto[]): EstadoFisico {
    const cuerpos: EstadoCuerpo[] = this.cuerpos.map((c) => {
      const t = c.cuerpo.translation();
      const r = c.cuerpo.rotation();
      return {
        id: c.id,
        piezas: c.piezas,
        posicion: aV3(t),
        rotacion: [r.x, r.y, r.z, r.w],
        velocidadLineal: aV3(c.cuerpo.linvel()),
        velocidadAngular: aV3(c.cuerpo.angvel()),
      };
    });
    return { paso: this.paso, tiempoS: this.paso * PASO_FISICA_S, cuerpos, fuerzas, contactos };
  }

  /** F6 tanda 3 (D-63): aplica el empuje de la combustión de los motores armados (fuerza sobre cada pistón, o par medio sobre el cigüeñal a mucho giro). */
  private aplicarCombustion(dt: number, ordenesDe: Map<Uid, Map<string, number>>): void {
    const cuerpo = (pieza: Uid) => {
      const i = this.cuerpoDePieza.get(pieza);
      return i === undefined ? undefined : this.cuerpos[i]?.cuerpo;
    };
    const pose = (pieza: Uid): PoseCuerpo | undefined => {
      const c = cuerpo(pieza);
      if (!c) return undefined;
      const t = c.translation();
      const r = c.rotation();
      const w = c.angvel();
      return { posicion: new Vector3(t.x, t.y, t.z), rotacion: new Quaternion(r.x, r.y, r.z, r.w), velAngular: new Vector3(w.x, w.y, w.z) };
    };
    for (const e of this.combustion!.paso(dt, pose, (uid) => Math.max(0, ordenesDe.get(uid)?.get('acelerar') ?? 0))) {
      const c = cuerpo(e.pieza);
      if (!c) continue;
      if (e.fuerza && e.punto) c.applyImpulseAtPoint(v(new Vector3(...e.fuerza).multiplyScalar(dt)), v(e.punto), true);
      if (e.par) c.applyTorqueImpulse(v(new Vector3(...e.par).multiplyScalar(dt)), true);
    }
  }

  /** Lo que mide el banco (D-44): rpm, par en N·m y potencia en kW de cada actuador y de cada rueda motriz (la que recibe la orden de acelerar). */
  private ejesBanco(): NonNullable<Telemetria['ejesBanco']> {
    const ejes = this.actuadores ? this.actuadores.ejesBanco(PASO_FISICA_S) : [];
    for (const l of this.combustion?.lecturas() ?? []) ejes.push({ uid: l.uid, rpm: l.rpm, parNm: l.parNm, potenciaKW: l.potenciaKW });
    for (const r of this.ruedas) {
      if (!this.motrizPaso.has(r.uid)) continue;
      const omega = Math.abs(r.omega);
      ejes.push({ uid: r.uid, rpm: (omega * 60) / (2 * Math.PI), parNm: r.parNm, potenciaKW: (r.parNm * omega) / 1000 });
    }
    // F6: el cigüeñal de cada motor anclado solo, con el par que da el motor en este paso.
    for (const e of this.ejesMotor) ejes.push({ uid: e.uid, rpm: e.rpm, parNm: e.parMotorNm, potenciaKW: (e.parMotorNm * e.omegaRadS) / 1000 });
    return ejes;
  }

  /**
   * Las rpm del motor que más gira, en rpm (F5, sensor `rpm` de la lógica). Es una estimación desde el giro de las ruedas, que es lo que la física calcula:
   * un motor de cilindros con camino a las ruedas gira lo que su rueda por lo que multiplica el camino (`ganancia`); cualquier otro motor, lo que gira su rueda motriz (la que recibió la orden de acelerar).
   * Un motor que no mueve ninguna rueda da 0.
   */
  private rpmMotor(): number {
    const aRpm = (omega: number) => (Math.abs(omega) * 60) / (2 * Math.PI);
    const omegaDe = new Map(this.ruedas.map((r) => [r.uid, r.omega]));
    let mayor = 0;
    for (const r of this.ruedas) if (this.motrizPaso.has(r.uid)) mayor = Math.max(mayor, aRpm(r.omega));
    for (const e of this.ejesMotor) mayor = Math.max(mayor, e.rpm);
    // F6 (D-63): el cigüeñal de un motor armado que gira en el banco o con «Mecanismos en vivo».
    for (const l of this.combustion?.lecturas() ?? []) mayor = Math.max(mayor, l.rpm);
    for (const m of this.plan?.motores ?? []) {
      if (m.ramas.length === 0) continue;
      const omega = m.ramas.reduce((suma, r) => suma + Math.abs(omegaDe.get(r.rueda) ?? 0) * r.ganancia, 0) / m.ramas.length;
      mayor = Math.max(mayor, aRpm(omega));
    }
    return mayor;
  }

  private telemetria(ms: number): Telemetria {
    const chasis = this.cuerpos[this.chasis]?.cuerpo;
    if (!chasis) return { velocidadKmh: 0, altitudM: 0, aceleracionG: 0, inclinacionGrados: 0, tiempoPasoMs: ms };
    const tren: Pick<Telemetria, 'limites' | 'usoCapacidad' | 'sinCombustible' | 'sinCamino' | 'actuadores' | 'ejesBanco' | 'escapesBanco' | 'rpmMotor' | 'dinamometro'> = {};
    if (this.actuadores) tren.actuadores = this.actuadores.estados(PASO_FISICA_S);
    if (this.escenario.banco) tren.ejesBanco = this.ejesBanco();
    if (this.escenario.banco && this.acoples && this.acoples.cuantosEscapes > 0) tren.escapesBanco = this.acoples.escapesBanco();
    if (this.dino && this.dinoActivo) {
      const e = this.dino.eje;
      tren.dinamometro = { uid: e.uid, cargaNm: e.cargaPedidaNm, rpm: e.rpm, parNm: e.parMotorNm, potenciaKW: (e.parMotorNm * e.omegaRadS) / 1000, curvaMedida: this.dino.curvaMedida() };
    }
    if (this.limitesPaso.length > 0) tren.limites = this.limitesPaso.map((l) => ({ ...l }));
    if (this.usoPaso.size > 0) tren.usoCapacidad = [...this.usoPaso].map(([uid, uso]) => ({ uid, uso }));
    if (this.plan) {
      tren.sinCombustible = [...this.sinCombustiblePaso];
      tren.sinCamino = [...this.sinCaminoPaso];
    }
    if (this.conMotor) tren.rpmMotor = this.rpmMotor();
    const lv = chasis.linvel();
    const vel = new Vector3(lv.x, lv.y, lv.z);
    const a = vel.clone().sub(this.velAnterior).length() / PASO_FISICA_S / GRAVEDAD_REF;
    this.aceleracionG = this.aceleracionG * 0.85 + a * 0.15;
    this.velAnterior.copy(vel);
    const r = chasis.rotation();
    const arriba = new Vector3(0, 1, 0).applyQuaternion(new Quaternion(r.x, r.y, r.z, r.w));
    return {
      velocidadKmh: vel.length() * 3.6,
      altitudM: chasis.worldCom().y,
      aceleracionG: this.aceleracionG,
      inclinacionGrados: (Math.acos(Math.max(-1, Math.min(1, arriba.y))) * 180) / Math.PI,
      tiempoPasoMs: ms,
      ...tren,
    };
  }

  liberar(): void {
    this.mundo.free();
  }
}
