// `src/render/escena/` · el vehículo del taller, el motor en corte de la mesa y qué pieza se toca.
import { BufferGeometry, EdgesGeometry, Float32BufferAttribute, Matrix4, Line, LineBasicMaterial, LineDashedMaterial, LineSegments, Mesh, MeshToonMaterial, Sprite, SpriteMaterial, Vector3, Box3, type Intersection, type Material, type Object3D } from 'three';
import { ANGULO_BORDE_GRADOS, bordesDePieza } from '../bordes';
import { contornoSoldadura } from '../contorno';
import { posesDeReposo } from '../../vehiculo/mecanismos';
import type { Uid, Vec3 } from '../../contratos/comunes';
import { type GrafoVehiculo, type PiezaColocada, vehiculoParcial } from '../../contratos/vehiculo';
import { type BuscarDef, cuaternionDe, esculpidaDe, matrizPieza } from '../../vehiculo/geometria';
import { piezasSueltasPorRotas } from '../../diagnostico/rotas';
import { gruposSoldados } from '../../vehiculo/soldadura';
import { CAPA_JUNTAS } from '../motor-armado';
import { detalleDePieza, formaDeBloque, MotorPorDentro } from '../motor-interior';
import { papelDeTipo } from '../../contratos/motor-chico';
import { mallaAbollada } from '../dano';
import { puntoDeUnion } from '../../vehiculo/dano';
import type { Marcas, Impacto } from './comun';
import { escalaDeDibujo } from './formas';
import { LADO_UNION_ROTA_M } from './marcas';
import { materialDeBorde, materialDePieza } from './materiales';
import { EscenaMano } from './mano';

/** El cable entre dos puntos: una curva que pasa por arriba. */
export function curvaDeCable(pa: Vector3, pb: Vector3): number[] {
  const medio = pa.clone().add(pb).multiplyScalar(0.5);
  medio.y += 0.35;
  const puntos: number[] = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    const q = pa.clone().multiplyScalar((1 - t) ** 2).add(medio.clone().multiplyScalar(2 * t * (1 - t))).add(pb.clone().multiplyScalar(t * t));
    puntos.push(q.x, q.y, q.z);
  }
  return puntos;
}

export abstract class EscenaTaller extends EscenaMano {
  /**
   * F17 (D-148): en el taller, dibuja y deja tocar solo las piezas que cumplen `ver` (con sus uniones, cables y botones); `null` vuelve a mostrar todas. Vale también para
   * las piezas que se pongan después. No toca el grafo ni la cámara (`enfocar`), y la prueba dibuja siempre el vehículo entero.
   */
  aislarPiezas(ver: ((p: PiezaColocada) => boolean) | null): void {
    if (ver === this.aislar) return;
    this.aislar = ver;
    if (this.ultimoGrafo) this.construirTaller(this.ultimoGrafo.grafo, this.ultimoGrafo.def, this.ultimoGrafo.marcas);
  }

  /** F18: varios cambios seguidos (el grafo, lo que se ve, lo elegido) rehacen el taller una sola vez, al final. */
  deUnaVez<T>(hacer: () => T): T {
    if (this.juntando) return hacer();
    this.juntando = true;
    try {
      return hacer();
    } finally {
      this.juntando = false;
      if (this.porRehacer && this.ultimoGrafo) this.construirTaller(this.ultimoGrafo.grafo, this.ultimoGrafo.def, this.ultimoGrafo.marcas);
      this.porRehacer = false;
    }
  }

  /** Reconstruye el vehículo del taller desde el grafo. */
  construirTaller(entero: GrafoVehiculo, def: BuscarDef, marcas: Marcas = {}): void {
    this.ultimoGrafo = { grafo: entero, def, marcas };
    if (this.juntando) return void (this.porRehacer = true);
    this.vistasAlRehacer();
    const donde = this.alArmarTaller(marcas);
    const grafo = this.aislar ? vehiculoParcial(entero, this.aislar) : entero;
    this.vaciar(this.grupoTaller);
    this.vaciar(this.cables);
    this.mallas.clear();
    this.contornosTaller.clear();
    this.soldadurasTaller = [];
    this.interiorTaller = null;
    this.cerrarCorteTaller = [];
    this.fueraDelCorte = new Set();
    this.bloquesDelCorte = [];
    this.cintas.clear();
    this.transmision.enTaller(entero, def);
    const soldadas = gruposSoldados(grafo);
    const enSoldadura = new Set([...soldadas.values()].flat());
    // El lado móvil de cada actuador se ve donde lo deja su posición de reposo (D-39); sin la opción, todo como se armó.
    const reposo = marcas.reposo ? posesDeReposo(entero, def) : new Map<Uid, Matrix4>();
    for (const p of grafo.piezas) {
      const m = this.mallaPieza(p, def(p.tipo), marcas, donde);
      const pose = reposo.get(p.uid);
      if (pose) pose.clone().multiply(matrizPieza(p)).decompose(m.position, m.quaternion, new Vector3());
      this.mallas.set(p.uid, m);
      // Las piezas soldadas se dibujan como una sola: su contorno es uno para todo el grupo.
      // El hueco de una pieza faltante ya trae su borde discontinuo.
      if (enSoldadura.has(p.uid) || m.userData.hueco) this.grupoTaller.add(m);
      else {
        const contorno = this.contorno(m, donde, bordesDePieza(def(p.tipo), p, m.geometry));
        this.contornosTaller.set(p.uid, contorno);
        this.grupoTaller.add(m, contorno);
      }
    }
    const contornoDe = (uids: readonly Uid[]): LineSegments => {
      const partes = uids.flatMap((uid) => {
        const pieza = grafo.piezas.find((x) => x.uid === uid)!;
        const d = def(pieza.tipo);
        return d ? [{ def: d, pieza }] : [];
      });
      const segmentos = contornoSoldadura(partes);
      // Una pieza esculpida dentro de una soldadura aporta sus propias aristas (no tiene las caras de la caja base).
      for (const { def: d, pieza } of partes) {
        const esculpida = esculpidaDe(d, pieza);
        if (!esculpida) continue;
        const aristas = new EdgesGeometry(esculpida.malla(), ANGULO_BORDE_GRADOS);
        const pos = aristas.getAttribute('position');
        const q = cuaternionDe(pieza.rotacion);
        const e = escalaDeDibujo(pieza);
        for (let i = 0; i < pos.count; i++) {
          const v = new Vector3(pos.getX(i), pos.getY(i), pos.getZ(i)).multiply(e).applyQuaternion(q).add(new Vector3(...pieza.posicion));
          segmentos.push(v.x, v.y, v.z);
        }
        aristas.dispose();
      }
      // Una soldadura entera del lado móvil de un actuador lleva su contorno a donde están sus piezas.
      const poseSoldadura = reposo.get(uids[0]!);
      if (poseSoldadura) {
        for (let i = 0; i + 2 < segmentos.length; i += 3) {
          const v = new Vector3(segmentos[i], segmentos[i + 1], segmentos[i + 2]).applyMatrix4(poseSoldadura);
          segmentos[i] = v.x;
          segmentos[i + 1] = v.y;
          segmentos[i + 2] = v.z;
        }
      }
      return this.contornoSoldado(segmentos, donde);
    };
    for (const uids of soldadas.values()) {
      const linea = contornoDe(uids);
      this.grupoTaller.add(linea);
      this.soldadurasTaller.push({ uids, linea, resto: null, trozos: [], de: contornoDe });
    }
    // F13 (D-121, BL-T13-REPARAR, `Dano.md` DA1): el daño que trae el grafo. Las piezas abolladas se dibujan hundidas (`mallaAbollada`, solo el dibujo) y cada
    // unión rota lleva el disco `--diag-pasado` con ✕ en su punto. Sin daño en el grafo (sin `?f13`, o reparado) no se dibuja nada de esto.
    this.rotasDibujadas = 0;
    for (const p of grafo.piezas) {
      if (!p.dano) continue;
      const m = this.mallas.get(p.uid);
      if (!m || m.userData.hueco) continue;
      const s = m.scale;
      const local: Vec3 = [p.dano.punto[0] / (s.x || 1), p.dano.punto[1] / (s.y || 1), p.dano.punto[2] / (s.z || 1)];
      m.userData.geomOriginal = m.geometry;
      m.geometry = mallaAbollada(m.geometry, p.dano.abolladura, local).geometria;
      m.userData.abolladura = p.dano.abolladura;
    }
    for (const u of grafo.uniones) {
      if (u.rota !== true) continue;
      const punto = puntoDeUnion(grafo, def, u);
      if (!punto) continue;
      const pose = reposo.get(u.a.pieza);
      const v = new Vector3(...punto);
      if (pose) v.applyMatrix4(pose);
      const disco = new Sprite(new SpriteMaterial({ map: this.texturaUnionRota(), depthTest: false, transparent: true }));
      disco.position.copy(v);
      // BL-T17-ARREGLOS (H5): a la medida de la más chica de las dos piezas, como la insignia «!»: en un motor de un palmo, 22 cm lo tapaban entero.
      this.aLaMedida(disco, Math.min(LADO_UNION_ROTA_M, ...[u.a.pieza, u.b.pieza].flatMap((uid) => {
        const m = this.mallas.get(uid);
        return m ? [this.ladoDeInsignia(m.geometry)] : [];
      })));
      disco.renderOrder = 12;
      disco.name = 'bl-union-rota';
      disco.userData.union = u.uid;
      disco.userData.pieza = u.a.pieza;
      this.grupoTaller.add(disco);
      this.rotasDibujadas++;
    }
    // BL-VR-19 (`Dano.md` DA1): la pieza que quedó suelta por una unión rota (y lo que cuelga de ella) lleva el contorno discontinuo `--diag-pasado`.
    this.sueltasDibujadas = 0;
    for (const uid of piezasSueltasPorRotas(grafo, def)) {
      const m = this.mallas.get(uid);
      if (!m || m.userData.hueco) continue;
      const borde = new LineSegments(
        new EdgesGeometry(m.geometry, 30),
        new LineDashedMaterial({ color: this.colores.diagPasado!, dashSize: 0.06, gapSize: 0.04, depthTest: false, transparent: true }),
      );
      borde.position.copy(m.position);
      borde.quaternion.copy(m.quaternion);
      borde.scale.copy(m.scale).multiplyScalar(1.03);
      borde.computeLineDistances();
      borde.renderOrder = 11;
      borde.name = 'bl-contorno-suelta';
      borde.userData.pieza = uid;
      this.grupoTaller.add(borde);
      this.sueltasDibujadas++;
    }
    this.marcarSueltas(grafo, def, marcas);
    // Cables: una línea de la fuente al consumidor, por arriba.
    for (const c of grafo.cables) {
      const a = grafo.piezas.find((p) => p.uid === c.desde);
      const b = grafo.piezas.find((p) => p.uid === c.hasta);
      if (!a || !b) continue;
      const geo = new BufferGeometry();
      geo.setAttribute('position', new Float32BufferAttribute(curvaDeCable(new Vector3(...a.posicion), new Vector3(...b.posicion)), 3));
      const linea = new Line(geo, new LineBasicMaterial({ color: this.colores.cable! }));
      linea.userData.extremos = [c.desde, c.hasta];
      this.cables.add(linea);
    }
    // Las marcas del diagnóstico (y la capa de esfuerzo, F7) siguen puestas cuando el taller se reconstruye (cualquier cambio del grafo).
    for (const uid of new Set([...this.marcasDiag.keys(), ...this.detonan.keys(), ...this.pinturaCapa.keys()])) this.repintar(uid);
    if (this.corteTaller) this.abrirCorteTaller();
    this.colocarFlechaFrente(entero, def);
    if (this.espejoEncendido) this.armarPlanoEspejo();
    this.ponerInsigniasDano();
    this.ponerBotones();
    this.vistasTrasRehacer();
  }

  /** Con la mesa abierta, los motores chicos del taller van en corte y sus piezas de adentro, con detalle. No rehace el taller: cambia solo las piezas del motor. */
  fijarCorteTaller(si: boolean): void {
    if (si === this.corteTaller) return;
    this.corteTaller = si;
    this.bloquesDelCorte = [];
    if (!this.ultimoGrafo) return;
    if (si) this.abrirCorteTaller();
    else this.soltarCorteTaller();
    this.aplicarVistas();
  }

  protected soltarCorteTaller(): void {
    for (const deshacer of this.cerrarCorteTaller) deshacer();
    this.cerrarCorteTaller = [];
    this.fueraDelCorte = new Set();
    this.interiorTaller = null;
  }

  protected abrirCorteTaller(): void {
    const { grafo, def } = this.ultimoGrafo!;
    const suyas = grafo.piezas.flatMap((p) => {
      const [d, malla] = [def(p.tipo), this.mallas.get(p.uid)];
      const papel = papelDeTipo(p.tipo);
      return d && malla && papel && !malla.userData.hueco ? [{ p, d, malla, papel }] : [];
    });
    const bloques = suyas.flatMap(({ p, d, malla, papel }) => {
      const forma = papel === 'bloque' ? formaDeBloque(d, p) : null;
      return forma ? [{ uid: p.uid, malla, forma, grupo: () => this.grupoTaller }] : [];
    });
    if (bloques.length === 0) return;
    const deshacer = this.cerrarCorteTaller;
    // Los bordes de siempre de lo que cambia de forma se van: los de una pieza suelta se esconden y los de una soldadura se rehacen sin ella.
    const fuera = new Set<Uid>(bloques.map((b) => b.uid));
    for (const { p, d, malla } of suyas) {
      // Una pieza abollada conserva su forma hundida.
      const detalle = fuera.has(p.uid) || malla.userData.geomOriginal ? null : detalleDePieza(d, p);
      if (!detalle) continue;
      fuera.add(p.uid);
      const antes = malla.geometry;
      const puestos: Object3D[] = [new LineSegments(detalle.bordes, materialDeBorde(this.dondeTaller, this.colores.contorno!))];
      if (detalle.munequilla) puestos.push(new Mesh(detalle.munequilla, materialDePieza({ donde: this.dondeTaller, parte: 'detalle', color: this.colores.acento!, pieza: p, def: d })));
      malla.geometry = detalle.geometria;
      malla.userData.geomOriginal = antes;
      malla.add(...puestos);
      deshacer.push(() => {
        malla.geometry.dispose();
        malla.geometry = antes;
        delete malla.userData.geomOriginal;
        for (const o of puestos) {
          malla.remove(o);
          (o as Mesh).geometry.dispose();
          ((o as Mesh).material as Material).dispose();
        }
      });
    }
    this.fueraDelCorte = fuera;
    for (const uid of fuera) {
      const c = this.contornosTaller.get(uid);
      if (!c) continue;
      c.visible = false;
      deshacer.push(() => (c.visible = true));
    }
    for (const s of this.soldadurasTaller) {
      if (!s.uids.some((u) => fuera.has(u))) continue;
      const resto = s.de(s.uids.filter((u) => !fuera.has(u)));
      s.resto = resto;
      s.linea.visible = false;
      this.grupoTaller.add(resto);
      deshacer.push(() => {
        s.linea.visible = true;
        s.resto = null;
        this.grupoTaller.remove(resto);
        resto.geometry.dispose();
        (resto.material as Material).dispose();
      });
    }
    const interior = new MotorPorDentro('mesa', bloques, new Box3(), this.colores.contorno!);
    this.interiorTaller = interior;
    interior.actualizar(this.camaraTaller, true, 0, true);
    for (const b of bloques) b.malla.traverse((o) => o.layers.set(CAPA_JUNTAS));
    deshacer.push(() => {
      interior.quitar();
      for (const b of bloques) b.malla.traverse((o) => o.layers.set(0));
    });
  }

  /** Las mallas que se tocan ahora: en lugar de un bloque en corte, la mitad que se ve, para llegar a lo de adentro. */
  protected tocables(): Mesh[] {
    const [mallas, interiores] = this.modo === 'manejo' ? [[...this.piezasManejo.values()].map((e) => e.malla), this.interiores] : [[...this.mallas.values()], this.interiorTaller ? [this.interiorTaller] : []];
    const abiertos = interiores.filter((m) => m.vista === 'corte');
    if (abiertos.length === 0) return mallas;
    return [...mallas.filter((x) => !abiertos.some((m) => m.tapa(x.userData.uid as Uid))), ...abiertos.flatMap((m) => m.mallasTocables())];
  }

  protected piezaTocada(h: Intersection): Uid | null {
    const propia = h.object.userData.uid as Uid | undefined;
    if (propia) return propia;
    for (const m of [...this.interiores, ...(this.interiorTaller ? [this.interiorTaller] : [])]) {
      const uid = m.bloqueDe(h.object, h.faceIndex ?? 0);
      if (uid) return uid;
    }
    return null;
  }

  /** F13 (BL-T13-REPARAR): cuántas piezas del taller se dibujan abolladas ahora (para las e2e). */
  get abolladasTaller(): number {
    let n = 0;
    for (const m of this.mallas.values()) if (m.userData.geomOriginal) n++;
    return n;
  }

  /** Qué pieza hay bajo el cursor o el dedo (raycast de selección). */
  raycastPiezas(x: number, y: number): Impacto | null {
    this.raycaster.setFromCamera(this.ndc(x, y), this.camaraTaller);
    const h = this.primerToque();
    if (h && 'enTapa' in h) return { pieza: h.enTapa, punto: h.point, normal: h.normal };
    const pieza = h ? this.piezaTocada(h) : null;
    if (!h || !h.face || !pieza) return null;
    const m = h.object as Mesh;
    // Una pieza espejada (escala −1 en X local): la normal de la cara se refleja igual que la malla.
    const normal = h.face.normal.clone().multiply(m.scale).applyQuaternion(m.quaternion).normalize();
    return { pieza, punto: h.point.clone(), normal };
  }

  /**
   * F7: la matriz que lleva el marco del vehículo (X izquierda, Y arriba, Z adelante) al mundo: la identidad en el taller; en la prueba, la del cuerpo
   * con más piezas (el chasis). Las capas cuelgan sus dibujos de un grupo con esta matriz.
   */
  matrizVehiculo(out: Matrix4): Matrix4 {
    if (this.modo === 'taller' || !this.grupoChasis) return out.copy(this.grupoTaller.matrixWorld);
    this.grupoChasis.updateMatrixWorld();
    return out.copy(this.grupoChasis.matrixWorld);
  }

  /** F7: dónde está ahora en el mundo el centro de la malla de una pieza (taller o prueba), o null si no se dibuja. */
  centroPieza(uid: Uid, out: Vector3): Vector3 | null {
    const malla = this.modo === 'manejo' ? this.piezasManejo.get(uid)?.malla : this.mallas.get(uid);
    if (!malla) return null;
    malla.updateWorldMatrix(true, false);
    if (!malla.geometry.boundingBox) malla.geometry.computeBoundingBox();
    malla.geometry.boundingBox!.getCenter(out);
    return out.applyMatrix4(malla.matrixWorld);
  }

  /** F7: la pieza bajo un punto de la pantalla con la cámara de ahora (taller o prueba), o null. */
  piezaBajo(x: number, y: number): Uid | null {
    this.raycaster.setFromCamera(this.ndc(x, y), this.camaraActual);
    const h = this.primerToque();
    if (h && 'enTapa' in h) return h.enTapa;
    return h ? this.piezaTocada(h) : null;
  }
}
