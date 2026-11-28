// Nodo `simulacion-fisica`: arma el mundo de Rapier desde el grafo y lo avanza paso a paso.
// Uniones fijas → un cuerpo compuesto; bisagras → uniones revolutas de Rapier (D-5). Indestructible (D-17).
// El taller y la prueba son mundos separados (D-11): esta clase nunca toca el grafo que recibe.
import RAPIER from '@dimforge/rapier3d-compat';
import { Quaternion, Vector3 } from 'three';
import type { Uid, Vec3 } from '../contratos/comunes';
import type { RepartoEnergia } from '../contratos/energia';
import type { AvisoFisica, EstadoCuerpo, EstadoFisico, FuerzaPieza, Contacto, Telemetria } from '../contratos/fisica';
import type { EscenarioMundo } from '../contratos/mundo';
import type { OrdenesPiezas } from '../contratos/ordenes';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { condicionesEn } from '../mundo/escenarios';
import type { BuscarDef } from '../vehiculo/geometria';
import { cajaVehiculo, colliderEscalado, cuaternionDe, masaKg, puntosEnVehiculo, GRAVEDAD_REF } from '../vehiculo/geometria';
import { areaFrontalM2, COEF_ARRASTRE, PASO_FISICA_S } from './constantes';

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
const AYUDA_GIRO_NM_POR_KG = 2.2;
const DIFERENCIAL_GIRO = 0.6;
const PAR_FRENO_NM = 700;

export interface Pose {
  posicion: Vector3;
  rotacion: Quaternion;
}

interface RuedaFisica {
  uid: Uid;
  cuerpo: number;
  chasis: number;
  /** Eje de giro en el marco del vehículo, con el sentido que empuja hacia +Z. */
  eje: Vector3;
  lado: number;
  radio: number;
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
}

function v(x: Vec3 | Vector3): RAPIER.Vector3 {
  return Array.isArray(x) ? new RAPIER.Vector3(x[0], x[1], x[2]) : new RAPIER.Vector3(x.x, x.y, x.z);
}

function aV3(r: { x: number; y: number; z: number }): Vec3 {
  return [r.x, r.y, r.z];
}

/** Agrupa piezas por uniones fijas (union-find). */
function gruposFijos(grafo: GrafoVehiculo): Uid[][] {
  const padre = new Map<Uid, Uid>(grafo.piezas.map((p) => [p.uid, p.uid]));
  const raiz = (x: Uid): Uid => {
    while (padre.get(x) !== x) x = padre.get(x)!;
    return x;
  };
  for (const u of grafo.uniones) {
    if (u.tipo !== 'fija' || !padre.has(u.a.pieza) || !padre.has(u.b.pieza)) continue;
    padre.set(raiz(u.a.pieza), raiz(u.b.pieza));
  }
  const grupos = new Map<Uid, Uid[]>();
  for (const p of grafo.piezas) {
    const r = raiz(p.uid);
    grupos.set(r, [...(grupos.get(r) ?? []), p.uid]);
  }
  return [...grupos.values()];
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
  private ruedaEnSuelo = new Map<Uid, boolean>();
  private actuales = new Map<number, Pose>();

  constructor(
    private readonly grafo: GrafoVehiculo,
    private readonly def: BuscarDef,
    private readonly escenario: EscenarioMundo,
  ) {
    const g0 = escenario.franjasAltitud[0]?.gravedadMs2 ?? GRAVEDAD_REF;
    this.mundo = new RAPIER.World(new RAPIER.Vector3(0, -g0, 0));
    this.mundo.timestep = PASO_FISICA_S;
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
  }

  private armarVehiculo(): void {
    const ap = this.escenario.apariciones[0] ?? { posicion: [0, 0, 0] as Vec3, rumboGrados: 0 };
    const caja = cajaVehiculo(this.grafo, this.def);
    const elevar = caja.isEmpty() ? 0.5 : -caja.min.y + 0.05;
    this.origen.set(ap.posicion[0], ap.posicion[1] + elevar, ap.posicion[2]);
    this.rumbo = cuaternionDe([0, ap.rumboGrados, 0]);
    this.cdA = COEF_ARRASTRE * areaFrontalM2(caja);

    const porUid = new Map(this.grafo.piezas.map((p) => [p.uid, p]));
    let id = 0;
    let masaMayor = -1;
    this.masaTotal = 0;
    for (const grupo of gruposFijos(this.grafo)) {
      const desc = RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(this.origen.x, this.origen.y, this.origen.z)
        .setRotation({ x: this.rumbo.x, y: this.rumbo.y, z: this.rumbo.z, w: this.rumbo.w })
        .setAngularDamping(0.05)
        .setLinearDamping(0)
        .setCcdEnabled(true);
      const cuerpo = this.mundo.createRigidBody(desc);
      const colliders: RAPIER.Collider[] = [];
      let masaGrupo = 0;
      for (const uid of grupo) {
        const p = porUid.get(uid)!;
        const d = this.def(p.tipo);
        if (!d) continue;
        const c = colliderEscalado(d, p);
        const qp = cuaternionDe(p.rotacion);
        let cd: RAPIER.ColliderDesc;
        if (c.tipo === 'caja') cd = RAPIER.ColliderDesc.cuboid(c.medidas[0] / 2, c.medidas[1] / 2, c.medidas[2] / 2);
        else if (c.tipo === 'esfera') cd = RAPIER.ColliderDesc.ball(c.radio);
        else {
          cd = RAPIER.ColliderDesc.roundCylinder(c.alto / 2 - 0.03, c.radio - 0.03, 0.03);
          // El cilindro de Rapier va a lo largo de Y; se gira al eje declarado.
          const ajuste = new Quaternion();
          if (c.eje === 'x') ajuste.setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2);
          if (c.eje === 'z') ajuste.setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2);
          qp.multiply(ajuste);
        }
        const m = masaKg(d, p);
        masaGrupo += m;
        const agarre = d.stats.find((s) => s.clave === 'agarre')?.valor ?? 0.6;
        cd.setTranslation(...p.posicion)
          .setRotation({ x: qp.x, y: qp.y, z: qp.z, w: qp.w })
          .setMass(m)
          .setFriction(agarre)
          .setRestitution(0)
          .setCollisionGroups(GRUPO_VEHICULO);
        colliders.push(this.mundo.createCollider(cd, cuerpo));
        this.cuerpoDePieza.set(uid, id);
      }
      this.masaTotal += masaGrupo;
      if (masaGrupo > masaMayor) {
        masaMayor = masaGrupo;
        this.chasis = id;
      }
      this.cuerpos.push({ id, cuerpo, piezas: grupo, colliders });
      id++;
    }

    // Bisagras entre cuerpos distintos.
    for (const u of this.grafo.uniones) {
      if (u.tipo !== 'bisagra') continue;
      const ca = this.cuerpoDePieza.get(u.a.pieza);
      const cb = this.cuerpoDePieza.get(u.b.pieza);
      if (ca === undefined || cb === undefined || ca === cb) continue;
      const pa = porUid.get(u.a.pieza)!;
      const da = this.def(pa.tipo);
      const punto = da && puntosEnVehiculo(da, pa).find((x) => x.id === u.a.punto);
      if (!punto) continue;
      // Todos los cuerpos nacen con el mismo origen y giro, así que el ancla local es la misma en los dos.
      const datos = RAPIER.JointData.revolute(v(punto.posicion), v(punto.posicion), v(punto.normal));
      this.mundo.createImpulseJoint(datos, this.cuerpos[ca]!.cuerpo, this.cuerpos[cb]!.cuerpo, true);
    }

    // Ruedas: su eje y su lado respecto del centro de masa.
    const centro = this.cuerpos[this.chasis]?.cuerpo.worldCom();
    const centroLocal = centro ? new Vector3(centro.x, centro.y, centro.z).sub(this.origen).applyQuaternion(this.rumbo.clone().invert()) : new Vector3();
    for (const p of this.grafo.piezas) {
      const d = this.def(p.tipo);
      if (!d || d.categoria !== 'rueda') continue;
      const cuerpo = this.cuerpoDePieza.get(p.uid);
      const u = this.grafo.uniones.find((x) => x.tipo === 'bisagra' && (x.a.pieza === p.uid || x.b.pieza === p.uid));
      if (cuerpo === undefined || !u) continue;
      const otro = u.a.pieza === p.uid ? u.b.pieza : u.a.pieza;
      const chasis = this.cuerpoDePieza.get(otro);
      if (chasis === undefined) continue;
      const pr = puntosEnVehiculo(d, p).find((x) => x.id === (u.a.pieza === p.uid ? u.a.punto : u.b.punto));
      if (!pr) continue;
      const eje = pr.normal.clone();
      // Adelante = eje × Y; si apunta hacia −Z, se invierte el eje.
      if (new Vector3().crossVectors(eje, new Vector3(0, 1, 0)).z < 0) eje.negate();
      const c = colliderEscalado(d, p);
      this.ruedas.push({
        uid: p.uid,
        cuerpo,
        chasis,
        eje,
        lado: Math.sign(p.posicion[0] - centroLocal.x) || 0,
        radio: c.tipo === 'cilindro' ? c.radio : 0.3,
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
  reaparecer(): void {
    for (const c of this.cuerpos) this.mundo.removeRigidBody(c.cuerpo);
    this.cuerpos = [];
    this.cuerpoDePieza.clear();
    this.ruedas = [];
    this.armarVehiculo();
  }

  avanzar(ordenes: OrdenesPiezas, reparto: RepartoEnergia): ResultadoPaso {
    const avisos: AvisoFisica[] = [];
    const chasis = this.cuerpos[this.chasis]?.cuerpo;
    const fuerzas: FuerzaPieza[] = [];
    const contactos: Contacto[] = [];
    if (!chasis) return { estado: this.estado(fuerzas, contactos), telemetria: this.telemetria(0), avisos };

    const com = chasis.worldCom();
    const cond = condicionesEn(this.escenario, com.y);
    this.mundo.gravity = new RAPIER.Vector3(0, -cond.gravedadMs2, 0);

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

    const rotChasis = chasis.rotation();
    const qChasis = new Quaternion(rotChasis.x, rotChasis.y, rotChasis.z, rotChasis.w);
    const motrices = this.ruedas.filter((r) => ordenesDe.get(r.uid)?.has('acelerar'));
    const n = Math.max(1, motrices.length);
    let girarTotal = 0;
    for (const r of this.ruedas) {
      const cuerpo = this.cuerpos[r.cuerpo]?.cuerpo;
      if (!cuerpo) continue;
      const o = ordenesDe.get(r.uid);
      const acel = o?.get('acelerar') ?? 0;
      const girar = o?.get('girar') ?? 0;
      const frenar = o?.get('frenar') ?? 0;
      girarTotal += girar;
      const ejeMundo = r.eje.clone().applyQuaternion(qChasis);
      const w = cuerpo.angvel();
      const wc = chasis.angvel();
      const omega = (w.x - wc.x) * ejeMundo.x + (w.y - wc.y) * ejeMundo.y + (w.z - wc.z) * ejeMundo.z;
      let mando = Math.max(-1, Math.min(1, acel + girar * DIFERENCIAL_GIRO * r.lado));
      if (Math.abs(omega) >= omegaMax && Math.sign(omega) === Math.sign(mando)) mando = 0;
      let torque = 0;
      if (mando !== 0 && potencia > 0) {
        const porRueda = Math.min(par / n, potencia / n / Math.max(Math.abs(omega), 1));
        torque = Math.sign(mando) * Math.abs(mando) * porRueda;
      }
      if (frenar > 0) torque += -Math.sign(omega) * Math.min(PAR_FRENO_NM * frenar, Math.abs(omega) * 40);
      if (torque !== 0) {
        const t = ejeMundo.clone().multiplyScalar(torque * PASO_FISICA_S);
        cuerpo.applyTorqueImpulse(v(t), true);
        // Reacción en el chasis solo en el aire: sin ella, girar las ruedas en el aire haría rotar todo el vehículo.
        // En el suelo se omite (arcade): evita caballitos que el jugador no pidió.
        if (!this.ruedaEnSuelo.get(r.uid)) this.cuerpos[r.chasis]?.cuerpo.applyTorqueImpulse(v(t.clone().negate()), true);
        const pc = cuerpo.translation();
        fuerzas.push({ pieza: r.uid, fuerza: [0, 0, 0], torque: [ejeMundo.x * torque, ejeMundo.y * torque, ejeMundo.z * torque], punto: aV3(pc) });
      }
      const antes = contactos.length;
      for (const col of this.cuerpos[r.cuerpo]!.colliders) {
        this.mundo.contactPairsWith(col, (otro) => {
          if (otro.parent() !== null) return;
          this.mundo.contactPair(col, otro, (m) => {
            if (m.numContacts() === 0) return;
            const nr = m.normal();
            const t = cuerpo.translation();
            contactos.push({ cuerpo: r.cuerpo, punto: [t.x, t.y - r.radio, t.z], normal: [nr.x, nr.y, nr.z] });
          });
        });
      }
      this.ruedaEnSuelo.set(r.uid, contactos.length > antes);
    }

    // Ayuda de giro (arcade): un torque de guiñada en el chasis, solo con alguna rueda en el suelo.
    const enSuelo = contactos.length > 0;
    if (enSuelo && girarTotal !== 0 && this.ruedas.length > 0) {
      const g = girarTotal / this.ruedas.length;
      const arriba = new Vector3(0, 1, 0).applyQuaternion(qChasis);
      const t = arriba.multiplyScalar(-g * AYUDA_GIRO_NM_POR_KG * this.masaTotal * PASO_FISICA_S);
      chasis.applyTorqueImpulse(v(t), true);
    }

    // Arrastre: ½·ρ·Cd·A·v², contra la velocidad (D-9).
    const lv = chasis.linvel();
    const vel = new Vector3(lv.x, lv.y, lv.z);
    const rapidez = vel.length();
    if (rapidez > 0.01 && this.cdA > 0) {
      const f = vel.clone().normalize().multiplyScalar(-0.5 * cond.densidadAireKgM3 * this.cdA * rapidez * rapidez);
      chasis.applyImpulse(v(f.clone().multiplyScalar(PASO_FISICA_S)), true);
      fuerzas.push({ pieza: this.cuerpos[this.chasis]!.piezas[0]!, fuerza: [f.x, f.y, f.z], torque: [0, 0, 0], punto: aV3(com) });
    }

    const t0 = performance.now();
    this.mundo.step();
    const ms = performance.now() - t0;
    this.paso++;

    // Fallos: explosión numérica o fuera del mapa → reaparece con aviso.
    const nv = chasis.linvel();
    const np = chasis.worldCom();
    const rap = Math.hypot(nv.x, nv.y, nv.z);
    if (!Number.isFinite(rap) || rap > VELOCIDAD_EXPLOSION_MS) {
      avisos.push('reaparicion-explosion');
      this.reaparecer();
    } else if (Math.hypot(np.x, np.z) > this.escenario.limites.radioM || np.y < this.escenario.limites.alturaMinM) {
      avisos.push('reaparicion-borde');
      this.reaparecer();
    }
    if (ms > PASO_FISICA_S * 1000 * 0.5) avisos.push('paso-lento');
    this.guardarPoses();
    return { estado: this.estado(fuerzas, contactos), telemetria: this.telemetria(ms), avisos };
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

  private telemetria(ms: number): Telemetria {
    const chasis = this.cuerpos[this.chasis]?.cuerpo;
    if (!chasis) return { velocidadKmh: 0, altitudM: 0, aceleracionG: 0, inclinacionGrados: 0, tiempoPasoMs: ms };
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
    };
  }

  liberar(): void {
    this.mundo.free();
  }
}
