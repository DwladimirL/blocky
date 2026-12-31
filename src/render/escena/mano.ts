// `src/render/escena/` · lo que ayuda a armar: fantasma, gemela, plano del espejo, apoyo, puntos, botones y lo que se lleva.
import { BackSide, BufferGeometry, CircleGeometry, RingGeometry, Color, DoubleSide, EdgesGeometry, Float32BufferAttribute, Group, Matrix4, Line, LineBasicMaterial, LineDashedMaterial, LineSegments, Mesh, Points, PointsMaterial, MeshBasicMaterial, OctahedronGeometry, MeshToonMaterial, SphereGeometry, Vector3, Box3, type Material } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { bordesDePieza } from '../bordes';
import { BotonesTaller, botonesVisibles } from '../botones';
import { posesDeReposo } from '../../vehiculo/mecanismos';
import { type DefinicionPieza, definicionConMedidas } from '../../contratos/catalogo';
import type { Uid, Vec3 } from '../../contratos/comunes';
import { type PiezaColocada, vehiculoParcial } from '../../contratos/vehiculo';
import { type BuscarDef, cajaVehiculo, cuaternionDe } from '../../vehiculo/geometria';
import { token } from './comun';
import { geometriaPieza, escalaDeDibujo, pintada } from './formas';
import { dibujoPlanoEspejo } from './plano-espejo';
import { materialDePieza } from './materiales';
import { EscenaMarcas } from './marcas';

/** Cuánto asoma el contorno de lo que se separa, en m. */
const BORDE_LLEVADA_M = 0.025;

/** De un punto al siguiente de los que marcan de dónde salió lo que se separa, en m. */
const PASO_PUNTOS_M = 0.1;

/** Puntos a lo largo de unas aristas, seguidos como una línea de puntos. */
function puntosDeBordes(bordes: BufferGeometry): number[] {
  const p = bordes.getAttribute('position');
  const [a, b] = [new Vector3(), new Vector3()];
  const r: number[] = [];
  for (let i = 0; i + 1 < p.count; i += 2) {
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, i + 1);
    const n = Math.max(1, Math.round(a.distanceTo(b) / PASO_PUNTOS_M));
    for (let k = 0; k < n; k++) r.push(...a.clone().lerp(b, k / n).toArray());
  }
  return r;
}

export abstract class EscenaMano extends EscenaMarcas {
  /** F16 (D-147): dibuja los botones de las piezas en el taller (en la prueba la pieza sale lisa). */
  verBotones(): void {
    if (this.botones) return;
    this.botones = new BotonesTaller(this.colores.acento!);
    this.scene.add(this.botones.grupo);
    this.botones.grupo.visible = this.modo === 'taller';
    this.vestirBotones();
    this.ponerBotones();
  }

  /** Cuántos botones se dibujan ahora, y si van solo los de cerca (para la barra de la mano y las pruebas). */
  get estadoBotones(): { cuantos: number; ritmoBajo: boolean; aLaVista: boolean } {
    return { cuantos: this.botones?.cuantos ?? 0, ritmoBajo: this.botones?.ritmoBajo ?? false, aLaVista: !!this.botones?.grupo.visible };
  }

  /** `corridas`: cuánto se corre cada pieza por una pose de paso; el vehículo es el mismo y no se vuelven a contar. Solo llevan botones las piezas macizas. */
  protected ponerBotones(corridas?: ReadonlyMap<Uid, Matrix4>): void {
    if (!this.botones || !this.ultimoGrafo) return;
    const { grafo, def, marcas } = this.ultimoGrafo;
    const reposo = marcas.reposo ? posesDeReposo(grafo, def) : null;
    const capa = this.capaVista;
    if (!corridas) this.botonesContados = botonesVisibles(this.aislar ? vehiculoParcial(grafo, this.aislar) : grafo, def);
    const todos = this.botonesContados;
    this.botones.poner(capa ? todos.filter((b) => capa.modoDe(b.pieza) === 'normal') : todos, (uid) => (this.mallas.get(uid)?.userData.colorBase as Color | undefined) ?? null, (uid) => {
      const [corrida, enReposo] = [corridas?.get(uid), reposo?.get(uid)];
      return corrida && enReposo ? corrida.clone().multiply(enReposo) : (corrida ?? enReposo ?? null);
    });
  }

  /** La pieza que se dibuja (y su gemela) va sin botones: taparían el contorno. Vacía los devuelve. */
  ocultarBotonesDe(piezas: readonly Uid[]): void {
    this.botones?.ocultar(piezas);
  }

  /** N17: con pocos cuadros por segundo, solo los botones cerca de `foco` (sin él, de lo que se mira). */
  fijarRitmoBotones(bajo: boolean, foco: Vector3 | null = null): void {
    this.botones?.fijarRitmo(bajo, foco ?? this.orbita.target);
  }

  /** Los botones que agarra la pieza en la mano, con la cara donde están; sin cara los quita. */
  mostrarAgarrados(centros: readonly Vector3[], cara: { u: Vector3; normal: Vector3 } | null): void {
    this.botones?.agarrar(centros, cara);
  }

  /** Con una pieza que encaja por conectores o botones en la mano, los puntos amarillos no se dibujan. */
  ocultarPuntos(si: boolean): void {
    this.sinPuntos = si;
    if (si) this.vaciar(this.marcadores);
  }

  /** Toma `piezas` (en su lugar de ahora) para llevarlas: se funden una sola vez y después solo se mueven (D-167). null las suelta. */
  llevarPiezas(piezas: readonly PiezaColocada[] | null, def: BuscarDef): void {
    if (this.llevadas) {
      this.vaciar(this.llevadas.grupo);
      this.scene.remove(this.llevadas.grupo, this.llevadas.puntos);
      this.llevadas.puntos.geometry.dispose();
      (this.llevadas.puntos.material as Material).dispose();
      this.llevadas = null;
    }
    if (!piezas?.length) return;
    const cuerpos: BufferGeometry[] = [];
    const bordes: BufferGeometry[] = [];
    const puntos: number[] = [];
    for (const p of piezas) {
      const d = def(p.tipo);
      const suya = d && definicionConMedidas(d, p);
      const g = geometriaPieza(suya, p);
      const pose = new Matrix4().compose(new Vector3(...p.posicion), cuaternionDe(p.rotacion), escalaDeDibujo(p));
      const b = new BufferGeometry().setAttribute('position', (suya ? bordesDePieza(suya, p, g) : new EdgesGeometry(g, 30)).getAttribute('position').clone()).applyMatrix4(pose);
      bordes.push(b);
      puntos.push(...puntosDeBordes(b));
      const suelta = g.index ? g.toNonIndexed() : g;
      const c = new BufferGeometry();
      for (const atributo of ['position', 'normal']) c.setAttribute(atributo, suelta.getAttribute(atributo).clone());
      cuerpos.push(pintada(c.applyMatrix4(pose), this.colorDePieza(suya, p, this.dondeTaller)));
      if (suelta !== g) suelta.dispose();
      g.dispose();
    }
    const malla = new Mesh(mergeGeometries(cuerpos)!, materialDePieza({ donde: this.dondeTaller, parte: 'llevada' }));
    const contorno = new LineSegments(mergeGeometries(bordes)!, new LineBasicMaterial({ color: this.colores.acento! }));
    contorno.renderOrder = 3;
    const caja = new Box3().setFromBufferAttribute(malla.geometry.getAttribute('position') as Float32BufferAttribute);
    // Las líneas son de un píxel: el contorno que se ve de lejos es la misma malla, un poco más grande y por dentro.
    const [lado, centro] = [caja.getSize(new Vector3()), caja.getCenter(new Vector3())];
    const borde = 2 * Math.min(BORDE_LLEVADA_M, 0.06 * Math.max(lado.x, lado.y, lado.z));
    const halo = new Mesh(malla.geometry, new MeshBasicMaterial({ color: this.colores.acento!, side: BackSide }));
    halo.scale.set(1 + borde / lado.x, 1 + borde / lado.y, 1 + borde / lado.z);
    halo.position.copy(centro).multiply(new Vector3(1, 1, 1).sub(halo.scale));
    const anillo = this.mallaDeAnillos([caja], caja.min.y);
    const grupo = new Group();
    grupo.add(malla, halo, contorno, anillo);
    grupo.matrixAutoUpdate = false;
    const deDonde = new Points(new BufferGeometry().setAttribute('position', new Float32BufferAttribute(puntos, 3)), new PointsMaterial({ color: this.colores.contorno!, size: 3, sizeAttenuation: false }));
    for (const g of [...cuerpos, ...bordes]) g.dispose();
    this.scene.add(grupo, deDonde);
    this.llevadas = { grupo, malla, halo, contorno, anillo, puntos: deDonde };
    this.moverLlevadas(new Matrix4(), { valida: true, enSuelo: false });
  }

  /** Lleva lo tomado con `llevarPiezas` desde donde estaba. En rojo si ahí no cabe; con su anillo si se quedaría suelto en el suelo. */
  moverLlevadas(desde: Matrix4, op: { valida: boolean; enSuelo: boolean }): void {
    const l = this.llevadas;
    if (!l) return;
    l.grupo.matrix.copy(desde);
    l.grupo.matrixWorldNeedsUpdate = true;
    l.anillo.visible = op.enSuelo && op.valida;
    for (const m of [l.contorno, l.halo]) (m.material as LineBasicMaterial | MeshBasicMaterial).color.copy(op.valida ? this.colores.acento! : this.colores.invalido!);
    (l.malla.material as MeshToonMaterial).color.copy(op.valida ? new Color('#ffffff') : this.colores.invalido!);
  }

  /** ¿Se ve ahora algo que se está separando? (para las pruebas) */
  get hayLlevadas(): boolean {
    return this.llevadas !== null;
  }

  // ——— Simetría (F10, D-92) ———

  /** Enciende o apaga el plano X = 0 del modo espejo (BL-P8 SM2): franja `eje-x` al 16 %, borde discontinuo y el rótulo «X = 0». Solo se ve en el taller. */
  mostrarPlanoEspejo(encendido: boolean): void {
    this.espejoEncendido = encendido;
    if (!encendido) {
      this.vaciar(this.planoEspejo);
      this.vaciar(this.fantasmaGemela);
      return;
    }
    this.armarPlanoEspejo();
  }

  /** ¿Está el plano del espejo a la vista? (para las pruebas). */
  get planoEspejoVisible(): boolean {
    return this.espejoEncendido && this.planoEspejo.visible && this.planoEspejo.children.length > 0;
  }

  protected armarPlanoEspejo(): void {
    this.vaciar(this.planoEspejo);
    const caja = this.ultimoGrafo ? cajaVehiculo(this.ultimoGrafo.grafo, this.ultimoGrafo.def) : null;
    this.planoEspejo.add(dibujoPlanoEspejo(caja && !caja.isEmpty() ? caja : null, this.colores.ejeX!));
    this.planoEspejo.visible = this.modo === 'taller';
  }

  /**
   * La gemela que el espejo va a poner del otro lado (BL-P8 SM3): la misma pieza reflejada, al 50 % con contorno de puntos. `null` la quita.
   * La pieza ya viene reflejada (`fantasmaGemelo` de `src/editor/simetria.ts`).
   */
  mostrarGemela(p: PiezaColocada | null, def: DefinicionPieza | undefined, valida: boolean): void {
    this.vaciar(this.fantasmaGemela);
    if (!p || !def) return;
    const color = valida ? this.colores.valido! : this.colores.invalido!;
    const m = new Mesh(geometriaPieza(def, p), new MeshBasicMaterial({ color, transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    m.position.set(...p.posicion);
    m.quaternion.copy(cuaternionDe(p.rotacion));
    m.scale.copy(escalaDeDibujo(p));
    m.name = 'bl-gemela';
    const borde = new LineSegments(new EdgesGeometry(m.geometry, 30), new LineDashedMaterial({ color: this.colores.contorno!, dashSize: 0.02, gapSize: 0.02, transparent: true, opacity: 0.8 }));
    borde.computeLineDistances();
    borde.position.copy(m.position);
    borde.quaternion.copy(m.quaternion);
    borde.scale.copy(m.scale);
    this.fantasmaGemela.add(m, borde);
  }

  /**
   * F10 (D-90, `EncajeSuperficie.md` ES2): el disco de apoyo (radio 0,12 m, `accent` al 35 %) en el punto de la cara y la línea de su normal (0,3 m, `accent`).
   * null los quita (colocar en la grilla, nada en la mano).
   */
  mostrarApoyo(a: { punto: Vec3; normal: Vec3 } | null): void {
    this.vaciar(this.apoyo);
    if (!a) return;
    const n = new Vector3(...a.normal).normalize();
    const p = new Vector3(...a.punto).addScaledVector(n, 0.004);
    const color = this.colores.acento ?? new Color(token('--accent', '#f2b705'));
    const disco = new Mesh(new CircleGeometry(0.12, 32), new MeshBasicMaterial({ color, transparent: true, opacity: 0.35, depthWrite: false, side: DoubleSide }));
    disco.position.copy(p);
    disco.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), n);
    disco.name = 'bl-fantasma__disco';
    const linea = new Line(new BufferGeometry().setFromPoints([p, p.clone().addScaledVector(n, 0.3)]), new LineBasicMaterial({ color }));
    linea.name = 'bl-fantasma__normal';
    // BL-T11-DEUDA (ES2/ES5): el anillo «⟲N» del fantasma: un aro `accent` alrededor de la normal con una punta que dice hacia dónde gira R (+15°).
    // Mayús + R gira al revés. Se dibuja sobre la cara (no tapa la pieza) y no toma el puntero.
    const anillo = new Mesh(new RingGeometry(0.17, 0.195, 48, 1, 0, Math.PI * 1.7), new MeshBasicMaterial({ color, depthWrite: false, depthTest: false, side: DoubleSide }));
    anillo.position.copy(p).addScaledVector(n, 0.002);
    anillo.quaternion.copy(disco.quaternion);
    anillo.renderOrder = 3;
    anillo.name = 'bl-fantasma__anillo-normal';
    const punta = new Mesh(
      new BufferGeometry().setFromPoints([new Vector3(0.15, 0, 0), new Vector3(0.215, 0, 0), new Vector3(0.1825, 0.05, 0)]),
      new MeshBasicMaterial({ color, depthWrite: false, depthTest: false, side: DoubleSide }),
    );
    // La punta al final del arco (1,7 π): en el sentido en que gira R.
    punta.rotation.z = Math.PI * 1.7;
    anillo.add(punta);
    this.apoyo.add(disco, linea, anillo);
  }

  /** ¿Se ve el anillo «⟲N» del fantasma? (para las pruebas). */
  get anilloNormalVisible(): boolean {
    return this.apoyo.children.some((o) => o.name === 'bl-fantasma__anillo-normal');
  }

  /** ¿Se ve el disco de apoyo? (para las pruebas). */
  get apoyoVisible(): boolean {
    return this.apoyo.children.length > 0;
  }

  /** Muestra la pieza candidata como fantasma verde (válida) o rojo (inválida). */
  mostrarFantasma(p: PiezaColocada | null, def: DefinicionPieza | undefined, valida: boolean): void {
    this.vaciar(this.fantasma);
    if (!p || !def) return;
    const color = valida ? this.colores.valido! : this.colores.invalido!;
    const m = new Mesh(geometriaPieza(def, p), new MeshBasicMaterial({ color, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    m.position.set(...p.posicion);
    m.quaternion.copy(cuaternionDe(p.rotacion));
    m.scale.copy(escalaDeDibujo(p));
    this.fantasma.add(m, this.contorno(m, this.dondeTaller));
  }

  /**
   * Varias piezas como un solo fantasma (montar un ensamble, F6): verde si encaja, rojo si no. Una pieza sin definición (faltante) va como
   * hueco de una celda. `null` lo quita.
   */
  mostrarFantasmaGrupo(piezas: readonly PiezaColocada[] | null, def: BuscarDef, valida: boolean): void {
    this.vaciar(this.fantasma);
    if (!piezas) return;
    const color = valida ? this.colores.valido! : this.colores.invalido!;
    for (const p of piezas) {
      const m = new Mesh(geometriaPieza(def(p.tipo), p), new MeshBasicMaterial({ color, transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
      m.position.set(...p.posicion);
      m.quaternion.copy(cuaternionDe(p.rotacion));
      m.scale.copy(escalaDeDibujo(p));
      this.fantasma.add(m, this.contorno(m, this.dondeTaller));
    }
  }

  /** Puntitos en los puntos de unión libres; el elegido, más grande. */
  mostrarPuntos(puntos: { posicion: Vector3 }[], elegido: Vector3 | null): void {
    this.vaciar(this.marcadores);
    if (this.sinPuntos) return;
    for (const p of puntos) {
      const m = new Mesh(new SphereGeometry(0.035, 8, 6), new MeshBasicMaterial({ color: this.colores.cable! }));
      m.position.copy(p.posicion);
      this.marcadores.add(m);
    }
    if (elegido) {
      const m = new Mesh(new SphereGeometry(0.07, 12, 8), new MeshBasicMaterial({ color: this.colores.valido! }));
      m.position.copy(elegido);
      this.marcadores.add(m);
    }
  }

  /**
   * Los puntos de control de la pieza que se esculpe (esferas; el elegido, más grande y blanco), las marcas del medio de cada arista
   * (cuando se está sumando un punto) y el hueco elegido como cuadrícula de alambre. Todo en el marco del vehículo; `null` lo quita.
   * Se dibujan por encima de la malla para que se puedan tocar desde cualquier lado.
   */
  mostrarControles(c: { puntos: { posicion: Vec3; elegido: boolean }[]; marcas: Vec3[]; hueco: number[] | null } | null): void {
    this.vaciar(this.controles);
    if (!c) return;
    const poner = (m: Mesh | LineSegments) => {
      m.renderOrder = 10;
      this.controles.add(m);
    };
    for (const p of c.puntos) {
      const m = new Mesh(new SphereGeometry(p.elegido ? 0.07 : 0.045, 14, 10), new MeshBasicMaterial({ color: p.elegido ? new Color('#ffffff') : this.colores.contorno!, depthTest: false }));
      m.position.set(...p.posicion);
      m.userData.control = true;
      poner(m);
    }
    for (const q of c.marcas) {
      const m = new Mesh(new OctahedronGeometry(0.05), new MeshBasicMaterial({ color: this.colores.bateria!, depthTest: false }));
      m.position.set(...q);
      poner(m);
    }
    if (c.hueco && c.hueco.length) {
      const geo = new BufferGeometry();
      geo.setAttribute('position', new Float32BufferAttribute(c.hueco, 3));
      poner(new LineSegments(geo, new LineBasicMaterial({ color: this.colores.bateria!, depthTest: false })));
    }
  }
}
