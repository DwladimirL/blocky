// `src/render/escena/` · poses de paso y capa de vista del taller: mover, transparentar, esconder y cortar lo que se dibuja, sin tocar el vehículo (D-189, D-190, D-195).
import { DoubleSide, type Intersection, type LineBasicMaterial, type LineSegments, type Material, Matrix4, type Mesh, type Object3D, type Plane, Quaternion, Vector3 } from 'three';
import type { Uid } from '../../contratos/comunes';
import type { ToqueEnTapa } from './comun';
import { curvaDeCable, EscenaTaller } from './taller';
import {
  type CapaVista,
  type ControlDePoses,
  type DuenoDePoses,
  type ModoVista,
  type MotivoDeCierre,
  OPACIDAD_BORDE_TRANSPARENTE,
  OPACIDAD_TRANSPARENTE,
  OPACIDAD_TRANSPARENTE_ELEGIDA,
  type PiezaDibujada,
  type PosesTaller,
} from './vista-tipos';

const UNO = new Vector3(1, 1, 1);
const QUIETA = new Matrix4();

/** Cómo era un material antes de vestirlo. */
interface SinVestir {
  transparent: boolean;
  opacity: number;
  depthWrite: boolean;
  visible: boolean;
}

/** Cambia un material a su modo, siempre desde como era. */
function vestir(m: Material, opacidad: number | null, visible: boolean, planos: Plane[] | null): void {
  const era = (m.userData.sinVestir ??= { transparent: m.transparent, opacity: m.opacity, depthWrite: m.depthWrite, visible: m.visible }) as SinVestir;
  const transparente = era.transparent || opacidad !== null;
  // three compila distinto lo opaco y lo transparente.
  if (m.transparent !== transparente) m.needsUpdate = true;
  m.transparent = transparente;
  m.opacity = opacidad ?? era.opacity;
  m.depthWrite = era.depthWrite && opacidad === null;
  m.visible = era.visible && visible;
  m.clippingPlanes = planos;
}

const materialesDe = (o: Object3D): Material[] => {
  const m = (o as Mesh).material as Material | Material[] | undefined;
  return Array.isArray(m) ? m : m ? [m] : [];
};

/** ¿Es el mismo desplazamiento? Lo que se mueve junto llega con el redondeo de cada pieza. */
const casiIgual = (a: Matrix4, b: Matrix4): boolean => a.elements.every((x, i) => Math.abs(x - b.elements[i]!) < 1e-5);

const valida = (p: { posicion: readonly number[]; giro: readonly number[] }): boolean =>
  p.posicion.length === 3 && p.giro.length === 4 && [...p.posicion, ...p.giro].every(Number.isFinite) && Math.abs(Math.hypot(...p.giro) - 1) < 1e-3;

export abstract class EscenaVistas extends EscenaTaller {
  // ——— Poses de paso (D-195) ———

  /**
   * Toma el lugar para mover piezas en el taller sin tocar el vehículo. Si otro lo tenía, sus piezas vuelven a su sitio y se le avisa. null en la prueba o sin vehículo.
   * Cambiar el vehículo o empezar la prueba las cierra; elegir otra pieza o mover la cámara, no. El rayo toca las piezas donde se dibujan.
   */
  tomarPosesTaller(dueno: DuenoDePoses): ControlDePoses | null {
    if (this.modo !== 'taller' || !this.ultimoGrafo) return null;
    this.cerrarPoses('otro-dueno');
    // Al avisarle, el de antes pudo cambiar el vehículo o volver a tomarlas: manda quien las pide ahora.
    this.posesTaller = null;
    const mias = { dueno, mapa: new Map() as PosesTaller, vehiculo: JSON.stringify(this.ultimoGrafo.grafo) };
    this.posesTaller = mias;
    const vigente = () => this.posesTaller === mias;
    return {
      get vigente() {
        return vigente();
      },
      poner: (poses) => {
        if (!vigente() || ![...poses.values()].every(valida)) return false;
        mias.mapa = new Map(poses);
        this.aplicarVistas();
        return true;
      },
      soltar: () => {
        if (!vigente()) return;
        this.posesTaller = null;
        this.aplicarVistas();
      },
    };
  }

  /** De quién son las poses puestas ahora, o null. */
  get duenoDePoses(): string | null {
    return this.posesTaller?.dueno.id ?? null;
  }

  protected cerrarPoses(motivo: MotivoDeCierre): void {
    const p = this.posesTaller;
    if (!p) return;
    this.posesTaller = null;
    this.aplicarVistas();
    p.dueno.alCerrar?.(motivo);
  }

  // ——— La capa de «Ver» (D-189, D-190) ———

  /** Pone la capa que dice cómo se ve cada pieza; null la quita y todo vuelve a verse. */
  registrarCapaVista(capa: CapaVista | null): void {
    if (this.capaVista !== capa) this.capaVista?.alAplicar?.([]);
    this.capaVista = capa;
    this.aplicarVistas();
  }

  /** La capa cambió (un modo, el plano): se aplica sin rehacer el taller. */
  refrescarVista(): void {
    if (this.capaVista) this.aplicarVistas();
  }

  /** Lo que se guarda o se fotografía es el vehículo armado y entero: hace algo sin poses ni capa y las devuelve. */
  protected sinVistas<T>(hacer: () => T): T {
    return this.conLuzDelTaller(() => this.armadoYEntero(hacer));
  }

  private armadoYEntero<T>(hacer: () => T): T {
    if (!this.vistasPuestas) return hacer();
    const { posesTaller, capaVista } = this;
    this.posesTaller = null;
    this.capaVista = null;
    this.aplicarVistas();
    try {
      return hacer();
    } finally {
      this.posesTaller = posesTaller;
      this.capaVista = capaVista;
      this.aplicarVistas();
    }
  }

  // ——— Aplicarlas ———

  protected vistasAlRehacer(): void {
    this.sitiosTaller.clear();
    this.vistasPuestas = false;
    const p = this.posesTaller;
    if (!p || p.vehiculo === JSON.stringify(this.ultimoGrafo!.grafo)) return;
    this.posesTaller = null;
    this.porAvisar.push(() => p.dueno.alCerrar?.('vehiculo'));
  }

  protected vistasTrasRehacer(): void {
    this.aplicarVistas();
    // Al final, con el taller ya armado: quien cierra puede pedirle cosas a la escena.
    for (const avisar of this.porAvisar.splice(0)) avisar();
  }

  protected aplicarVistas(): void {
    const poses = this.posesTaller?.mapa.size ? this.posesTaller.mapa : null;
    const capa = this.capaVista;
    if (!poses && !capa && !this.vistasPuestas) return;
    this.vistasPuestas = !!poses || !!capa;
    this.renderer.localClippingEnabled = !!capa?.corte;
    if (this.sitiosTaller.size === 0) for (const [uid, m] of this.mallas) this.sitiosTaller.set(uid, { posicion: m.position.clone(), giro: m.quaternion.clone() });

    // Cuánto se corre cada pieza desde donde la dejó `construirTaller`.
    const corridas = new Map<Uid, Matrix4>();
    for (const [uid, pose] of poses ?? []) {
      const sitio = this.sitiosTaller.get(uid);
      if (!sitio) continue;
      const armada = new Matrix4().compose(sitio.posicion, sitio.giro, UNO);
      const corrida = new Matrix4().compose(new Vector3(...pose.posicion), new Quaternion(...pose.giro), UNO).multiply(armada.invert());
      if (!casiIgual(corrida, QUIETA)) corridas.set(uid, corrida);
    }
    for (const [uid, m] of this.mallas) this.colocar(uid, m, corridas.get(uid));
    this.cuidarCorteDelMotor(corridas);
    for (const uid of this.mallas.keys()) this.vestirPieza(uid);
    this.partirSoldaduras(corridas);
    this.moverAdornos(corridas);
    if (this.modo === 'taller') capa?.alAplicar?.([...this.mallas].map(([uid, malla]) => ({ uid, malla, modo: capa.modoDe(uid), cortada: this.cortada(uid) }) satisfies PiezaDibujada));
  }

  protected modoDe(uid: Uid): ModoVista {
    return this.capaVista?.modoDe(uid) ?? 'normal';
  }

  private cortada(uid: Uid): boolean {
    const corte = this.capaVista?.corte;
    return !!corte && !corte.entera?.(uid);
  }

  /** El motor en corte de la mesa sale de sus bloques donde se armaron: si uno se mueve, se transparenta o lo corta el plano, los bloques van enteros mientras tanto. */
  private cuidarCorteDelMotor(corridas: ReadonlyMap<Uid, Matrix4>): void {
    if (!this.corteTaller) return;
    const tocado = (uid: Uid) => corridas.has(uid) || this.modoDe(uid) !== 'normal' || this.cortada(uid);
    if (this.interiorTaller?.bloques.some((b) => tocado(b.uid))) {
      this.bloquesDelCorte = this.interiorTaller.bloques.map((b) => b.uid);
      this.soltarCorteTaller();
    } else if (!this.interiorTaller && this.bloquesDelCorte.length && !this.bloquesDelCorte.some(tocado)) {
      this.bloquesDelCorte = [];
      this.abrirCorteTaller();
    }
  }

  private colocar(uid: Uid, malla: Mesh, corrida: Matrix4 | undefined): void {
    const sitio = this.sitiosTaller.get(uid)!;
    malla.position.copy(sitio.posicion);
    malla.quaternion.copy(sitio.giro);
    if (corrida) {
      malla.position.applyMatrix4(corrida);
      malla.quaternion.premultiply(new Quaternion().setFromRotationMatrix(corrida));
    }
    malla.updateMatrixWorld(true);
    const contorno = this.contornosTaller.get(uid);
    contorno?.position.copy(malla.position);
    contorno?.quaternion.copy(malla.quaternion);
  }

  /** Una pieza con su modo y su corte. También al repintarla: las marcas le cambian el material. */
  protected vestirPieza(uid: Uid): void {
    const malla = this.mallas.get(uid);
    if (!malla || (!this.vistasPuestas && !malla.userData.vestida)) return;
    malla.userData.vestida = this.vistasPuestas;
    const modo = this.modoDe(uid);
    const planos = this.cortada(uid) ? [this.capaVista!.corte!.plano] : null;
    const elegida = this.ultimoGrafo?.marcas.seleccion?.includes(uid);
    const opacidad = modo === 'transparente' ? (elegida ? OPACIDAD_TRANSPARENTE_ELEGIDA : OPACIDAD_TRANSPARENTE) : null;
    malla.visible = modo !== 'oculta';
    malla.traverse((o) => {
      // El contorno grueso de lo elegido se ve en todos los modos: solo lo corta el plano.
      if (o.userData.contornoElegida) return void materialesDe(o).forEach((m) => (m.clippingPlanes = planos));
      const linea = (o as LineSegments).isLine;
      // Solo líneas: quedan las aristas; la insignia de una marca (un sprite) también.
      for (const m of materialesDe(o)) vestir(m, (o as Mesh).isMesh ? opacidad : linea && modo === 'transparente' ? OPACIDAD_BORDE_TRANSPARENTE : null, modo !== 'lineas' || !(o as Mesh).isMesh, planos);
    });
    const contorno = this.contornosTaller.get(uid);
    if (!contorno) return;
    contorno.visible = this.conBorde(modo) && !this.fueraDelCorte.has(uid);
    this.vestirBorde(contorno, modo, planos);
  }

  private conBorde(modo: ModoVista): boolean {
    return modo !== 'oculta' && !(modo === 'normal' && this.capaVista?.sinBordes);
  }

  private vestirBorde(linea: LineSegments, modo: ModoVista, planos: Plane[] | null): void {
    vestir(linea.material as LineBasicMaterial, modo === 'transparente' ? OPACIDAD_BORDE_TRANSPARENTE : null, true, planos);
  }

  /** Una soldadura lleva un solo contorno mientras sus piezas van juntas y se ven igual; si no, uno por cada parte. */
  private partirSoldaduras(corridas: ReadonlyMap<Uid, Matrix4>): void {
    for (const s of this.soldadurasTaller) {
      const partes: { uids: Uid[]; corrida: Matrix4; modo: ModoVista; cortada: boolean }[] = [];
      for (const uid of s.uids) {
        if (this.fueraDelCorte.has(uid)) continue;
        const [corrida, modo, cortada] = [corridas.get(uid) ?? QUIETA, this.modoDe(uid), this.cortada(uid)];
        const con = partes.find((p) => p.modo === modo && p.cortada === cortada && casiIgual(p.corrida, corrida));
        if (con) con.uids.push(uid);
        else partes.push({ uids: [uid], corrida, modo, cortada });
      }
      const entera = partes.length <= 1;
      const firma = entera ? [] : partes.map((p) => p.uids.join());
      if (firma.join('|') !== s.trozos.map((t) => t.firma).join('|')) {
        for (const { linea } of s.trozos) {
          linea.removeFromParent();
          linea.geometry.dispose();
          (linea.material as Material).dispose();
        }
        s.trozos = firma.map((f, i) => ({ firma: f, linea: s.de(partes[i]!.uids) }));
        for (const { linea } of s.trozos) this.grupoTaller.add(linea);
      }
      s.linea.visible = entera && !s.resto;
      if (s.resto) s.resto.visible = entera;
      const lineas = entera ? [s.resto ?? s.linea] : s.trozos.map((t) => t.linea);
      partes.forEach((p, i) => {
        const l = lineas[i]!;
        p.corrida.decompose(l.position, l.quaternion, l.scale);
        l.visible = this.conBorde(p.modo);
        this.vestirBorde(l, p.modo, p.cortada ? [this.capaVista!.corte!.plano] : null);
      });
    }
  }

  /** Lo que va con las piezas sin ser de su malla: marcas del daño y de lo suelto, cables, botones, insignias y el dibujo de la transmisión. */
  private moverAdornos(corridas: ReadonlyMap<Uid, Matrix4>): void {
    const oculta = (uid: Uid) => this.modoDe(uid) === 'oculta';
    const sueltas = (this.ultimoGrafo?.marcas.sueltas ?? []).flat();
    for (const o of this.grupoTaller.children) {
      const uid = o.userData.pieza as Uid | undefined;
      if (o.name === 'bl-contorno-suelta') {
        const malla = this.mallas.get(uid!)!;
        o.position.copy(malla.position);
        o.quaternion.copy(malla.quaternion);
        o.visible = !oculta(uid!);
      } else if (o.name === 'bl-union-rota') {
        const sitio = (o.userData.sitio ??= o.position.clone()) as Vector3;
        o.position.copy(sitio).applyMatrix4(corridas.get(uid!) ?? QUIETA);
        o.visible = !oculta(uid!);
      } else if (o.name === 'bl-anillos-sueltas' || o.name === 'bl-placas-sueltas') o.visible = !sueltas.some((u) => corridas.has(u) || oculta(u));
    }
    const grafo = this.ultimoGrafo?.grafo;
    const punta = (uid: Uid): Vector3 => {
      if (corridas.has(uid)) return this.mallas.get(uid)!.position;
      return new Vector3(...(grafo?.piezas.find((p) => p.uid === uid)?.posicion ?? [0, 0, 0]));
    };
    for (const c of this.cables.children) {
      const [desde, hasta] = c.userData.extremos as [Uid, Uid];
      c.visible = !oculta(desde) && !oculta(hasta);
      const corrido = corridas.has(desde) || corridas.has(hasta);
      if (!corrido && !c.userData.corrido) continue;
      c.userData.corrido = corrido;
      const g = (c as LineSegments).geometry;
      const pos = g.getAttribute('position');
      curvaDeCable(punta(desde), punta(hasta)).forEach((x, i) => (pos.array[i] = x));
      pos.needsUpdate = true;
      g.computeBoundingSphere();
    }
    this.ponerBotones(corridas);
    const planos = this.capaVista?.corte ? [this.capaVista.corte.plano] : null;
    for (const grupo of [this.botones?.grupo, this.transmision.grupo]) grupo?.traverse((o) => materialesDe(o).forEach((m) => (m.clippingPlanes = planos)));
    if (this.insigniasDano.children.length > 0 || this.filasDano) this.ponerInsigniasDano();
    // Los semiejes y el camino marcado salen del vehículo armado: con algo corrido, o sin el diferencial a la vista, no estarían en su sitio.
    const sinDiferencial = grafo?.piezas.some((p) => oculta(p.uid) && this.ultimoGrafo!.def(p.tipo)?.piezaTransmision?.papel === 'diferencial');
    if (this.modo === 'taller') this.transmision.grupo.visible = corridas.size === 0 && !sinDiferencial;
  }

  // ——— Tocar lo que se ve ———

  /**
   * El primer toque del rayo. Sin capa, el más cercano, como siempre. Con ella: lo oculto y lo que quitó el corte no se tocan, la tapa del corte es de su pieza, y lo
   * transparente o en líneas deja pasar hasta lo primero macizo; si detrás no hay nada macizo, es lo que se toca.
   */
  protected primerToque(): Intersection | ToqueEnTapa | null {
    const mallas = this.tocables();
    const toques = this.raycaster.intersectObjects(mallas, false);
    if (!this.capaVista || this.modo !== 'taller') return toques[0] ?? null;
    const plano = this.capaVista.corte?.plano;
    const vistos: { distance: number; maciza: boolean; toque: Intersection | ToqueEnTapa }[] = [];
    for (const t of toques) {
      const uid = this.piezaTocada(t);
      if (!uid) continue;
      const modo = this.modoDe(uid);
      if (modo === 'oculta' || (plano && this.cortada(uid) && plano.distanceToPoint(t.point) < 0)) continue;
      vistos.push({ distance: t.distance, maciza: modo === 'normal', toque: t });
    }
    const tapa = plano ? this.toqueEnTapa(plano, mallas) : null;
    if (tapa) vistos.push({ distance: tapa.distance, maciza: true, toque: tapa });
    vistos.sort((a, b) => a.distance - b.distance);
    return (vistos.find((v) => v.maciza) ?? vistos[0])?.toque ?? null;
  }

  /** La pieza maciza cuya tapa cruza el rayo, si entra por el lado que quitó el corte: aquella que tiene dentro el punto donde el rayo pasa el plano. */
  private toqueEnTapa(plano: Plane, mallas: readonly Mesh[]): ToqueEnTapa | null {
    const { ray } = this.raycaster;
    if (plano.distanceToPoint(ray.origin) >= 0) return null;
    const punto = ray.intersectPlane(plano, new Vector3());
    if (!punto) return null;
    const { origin, direction } = ray.clone();
    this.raycaster.set(punto, direction);
    try {
      for (const m of mallas) {
        const uid = m.userData.uid as Uid | undefined;
        if (!uid || this.modoDe(uid) !== 'normal' || !this.cortada(uid)) continue;
        const material = m.material as Material;
        const lado = material.side;
        material.side = DoubleSide;
        const sale = this.raycaster.intersectObject(m, false)[0];
        material.side = lado;
        // Adentro: lo primero que encuentra es la cara por donde sale.
        const normal = sale?.face?.normal.clone().multiply(m.scale).applyQuaternion(m.quaternion);
        if (normal && normal.dot(direction) > 0) return { enTapa: uid, point: punto, normal: plano.normal.clone().negate(), distance: punto.distanceTo(origin) };
      }
      return null;
    } finally {
      this.raycaster.set(origin, direction);
    }
  }

  /** F20: corta los cables como las piezas (un cable no es de ninguna y quedaría en el aire). null los deja enteros. */
  cortarCables(planos: Plane[] | null): void {
    this.cables.traverse((o) => {
      const m = (o as Mesh).material as Material | undefined;
      if (m) m.clippingPlanes = planos;
    });
  }

  /** F20: «Solo esto» se mira sin la flecha del frente. */
  mostrarFlechaFrente(si: boolean): void {
    this.flechaFrente.visible = si;
  }
}
