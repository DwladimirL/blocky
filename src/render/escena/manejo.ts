// `src/render/escena/` · el vehículo en la prueba: sus cuerpos, sus cámaras y lo que se rompe o gira.
import { BoxGeometry, BufferGeometry, Group, LineBasicMaterial, Mesh, MeshToonMaterial, Quaternion, Vector3 } from 'three';
import { CAMARA, factorAlejar } from '../camara-seguimiento';
import { camaraSiguiente, CAMPO_PERSECUCION_GRADOS, encuadreDeCamara, listaDeCamaras, piezasQueEnvuelven, textoCamaraActiva, type CamaraVehiculo } from '../camaras';
import { EVENTO_CAMARA_ACTIVA, EVENTO_VEHICULO_EN_MANEJO, gruposUsados, type DetalleCamaraActiva, type DetalleVehiculoEnManejo } from '../../vehiculo/mecanismos';
import { tienePropulsor } from '../../ui/hud-vuelo';
import type { Uid, Vec3 } from '../../contratos/comunes';
import type { GrafoVehiculo } from '../../contratos/vehiculo';
import type { BuscarDef } from '../../vehiculo/geometria';
import { mallaAbollada } from '../dano';
import { FRACCION_ENCUADRE_BANCO, ID_CAMARA_MOTOR, CAMPO_CAMARA_MOTOR_GRADOS } from './comun';
import { materialDePieza } from './materiales';
import { EscenaMotores } from './motores';

const DIRECCION_ENCUADRE_BANCO = new Vector3(-0.55, 0.45, 0.7).normalize();

export abstract class EscenaManejo extends EscenaMotores {
  // ——— Manejo ———

  /** Pasa al modo manejo: una malla por pieza, colgada del grupo de su cuerpo físico. */
  entrarManejo(grafo: GrafoVehiculo, def: BuscarDef, cuerpoDe: (uid: Uid) => number | undefined): void {
    // F15: una prueba nueva cierra la repetición que hubiera.
    if (this.repeticion && !this.repeticion.abriendo) this.cerrarRepeticion();
    const yaEnManejo = this.modo === 'manejo';
    // F20 (D-189, D-195): la prueba empieza con el vehículo armado y entero.
    this.cerrarPoses('prueba');
    this.capaVista?.alAplicar?.([]);
    // Al probar se maneja en el mundo: se sale de la vista exacta (que esconde el terreno) y se apaga lo que es solo del taller.
    this.verVistaLibre();
    this.viaje = null;
    this.modo = 'manejo';
    this.planoEspejo.visible = false;
    this.vaciar(this.fantasmaGemela);
    this.vaciar(this.apoyo);
    this.obstaculosMundo.visible = true;
    this.flechaFrente.visible = false;
    this.rejillaVista.visible = false;
    this.grupoTaller.visible = false;
    this.silueta.grupo.visible = false;
    if (this.botones) this.botones.grupo.visible = false;
    this.cables.visible = false;
    this.rejilla.visible = false;
    this.vaciar(this.fantasma);
    this.vaciar(this.marcadores);
    this.vaciar(this.controles);
    this.vaciar(this.grupoManejo);
    this.motoresArmados = null;
    this.soltarInteriores();
    this.gruposCuerpo.clear();
    this.piezasManejo.clear();
    // Las Cintas que corren son las del vehículo de la prueba (las del taller quedan en sus mallas, sin moverse).
    this.cintas.clear();
    this.quitarCortes();
    // Al reaparecer (R) las mallas se arman de nuevo: el resaltado que seguía pedido se vuelve a pintar.
    const pedido = yaEnManejo ? [...this.resaltadas].map(([uid, nivel]) => ({ uid, nivel })) : [];
    this.resaltadas.clear();
    this.transparentes.clear();
    for (const p of grafo.piezas) {
      const id = cuerpoDe(p.uid);
      if (id === undefined) continue;
      const g = this.grupoDeCuerpo(id);
      const m = this.mallaPieza(p, def(p.tipo), {}, 'prueba');
      const contorno = this.contorno(m, 'prueba');
      g.add(m, contorno);
      this.piezasManejo.set(p.uid, { malla: m, contorno, grupo: g });
    }
    this.armarInteriores(grafo, def);
    this.seguimiento.reiniciar(tienePropulsor(grafo, def));
    this.camaraManejo.position.copy(this.seguimiento.posicion);
    this.bancoListo = false;
    // Cámaras (D-42): la de persecución y cada pieza cámara. Al reaparecer (R) se conserva la que se estaba usando; al entrar de nuevo se empieza en la de persecución.
    this.resaltarManejo(pedido);
    for (const uid of new Set([...this.marcasDiag.keys(), ...this.detonan.keys(), ...this.pinturaCapa.keys()])) this.repintar(uid);
    // F7: el chasis (el cuerpo con más piezas) lleva los dibujos de las capas.
    const cuenta = new Map<Group, number>();
    for (const e of this.piezasManejo.values()) cuenta.set(e.grupo, (cuenta.get(e.grupo) ?? 0) + 1);
    this.grupoChasis = [...cuenta].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    this.manejoGrafo = { grafo, def };
    this.camaras = listaDeCamaras(grafo, def);
    this.ponerMotoresPropios(grafo.piezas, 'prueba', true);
    this.transmision.enManejo(grafo, def, (uid) => this.piezasManejo.get(uid)?.grupo ?? null);
    // F17: la cámara «Motor», la última del ciclo. Lleva la pieza del motor: con ella la repetición la ofrece entre las de «Pieza».
    const delMotor = this.miraMotor && grafo.piezas.find((p) => p.uid === this.miraMotor!.pieza);
    if (delMotor) this.camaras.push({ id: ID_CAMARA_MOTOR, nombre: 'Motor', campoVisionGrados: CAMPO_CAMARA_MOTOR_GRADOS, pieza: delMotor });
    if (!yaEnManejo || this.camaraActiva >= this.camaras.length) this.camaraActiva = 0;
    this.aplicarCamara();
    const detalle: DetalleVehiculoEnManejo = { grupos: gruposUsados(grafo, def), camaras: this.camaras.length - 1, modos: [...(grafo.logica?.modos ?? [])] };
    if (typeof document !== 'undefined' && !this.repeticion) document.dispatchEvent(new CustomEvent(EVENTO_VEHICULO_EN_MANEJO, { detail: detalle }));
  }

  /** La cámara que se está usando en la prueba (0 = persecución). */
  get indiceCamara(): number {
    return this.camaraActiva;
  }

  get listaCamaras(): readonly CamaraVehiculo[] {
    return this.camaras;
  }

  /** F24: la cámara que había al tocar «Ver por dentro», para volver a ella; null si no la cambió. */
  private antesDelMotor: number | null = null;

  /** «Ver por dentro» (X). Con un motor propio además se acerca a él con la cámara «Motor», y al volver a tocar deja la que había, salvo que entretanto se eligiera otra. */
  alternarVerPorDentro(): void {
    this.verPorDentro = !this.verPorDentro;
    const motor = this.camaras.findIndex((c) => c.id === ID_CAMARA_MOTOR && c.pieza?.motorPropio);
    const destino = this.verPorDentro ? (motor > 0 && motor !== this.camaraActiva ? motor : null) : this.camaraActiva === motor ? this.antesDelMotor : null;
    this.antesDelMotor = this.verPorDentro && destino !== null ? this.camaraActiva : null;
    if (destino === null || this.repeticion) return;
    this.camaraActiva = destino;
    this.aplicarCamara();
  }

  /** «Cámara siguiente» (tecla C o botón): pasa a la próxima cámara de la lista y da la vuelta. */
  siguienteCamara(): void {
    // F15: en la repetición la cámara la eligen sus mandos.
    if (this.modo !== 'manejo' || this.repeticion || this.camaras.length <= 1) return;
    this.antesDelMotor = null;
    this.camaraActiva = camaraSiguiente(this.camaraActiva, this.camaras.length);
    this.aplicarCamara();
  }

  /** Lleva a la pantalla la cámara activa: la pieza cámara no se dibuja (sería lo primero que se ve), lo que la envuelve se ve transparente y el campo de visión es el suyo. */
  protected aplicarCamara(): void {
    for (const e of this.piezasManejo.values()) {
      e.malla.visible = true;
      e.contorno.visible = true;
    }
    for (const uid of this.transparentes) this.ponerTransparente(uid, false);
    this.transparentes.clear();
    this.soltarMitades();
    const c = this.camaras[this.camaraActiva];
    if (c?.pieza && c.id !== ID_CAMARA_MOTOR && this.manejoGrafo) {
      const propia = this.piezasManejo.get(c.pieza.uid);
      if (propia) {
        propia.malla.visible = false;
        propia.contorno.visible = false;
      }
      for (const uid of piezasQueEnvuelven(this.manejoGrafo.grafo, this.manejoGrafo.def, c.pieza.uid)) {
        this.transparentes.add(uid);
        this.ponerTransparente(uid, true);
      }
    }
    this.fijarCampoVision(c?.campoVisionGrados ?? CAMPO_PERSECUCION_GRADOS);
    if (typeof document !== 'undefined' && !this.repeticion) {
      const detalle: DetalleCamaraActiva = { texto: textoCamaraActiva(this.camaras, this.camaraActiva), indice: this.camaraActiva, total: this.camaras.length };
      document.dispatchEvent(new CustomEvent(EVENTO_CAMARA_ACTIVA, { detail: detalle }));
    }
  }

  protected fijarCampoVision(grados: number): void {
    if (grados === this.campoVisionActual && this.camaraManejo.fov === grados) return;
    this.campoVisionActual = grados;
    this.camaraManejo.fov = grados;
    this.camaraManejo.updateProjectionMatrix();
  }

  /** Una pieza que envuelve a la cámara activa se ve casi invisible (sin escribir en el z-buffer); al cambiar de cámara vuelve como era. */
  protected ponerTransparente(uid: Uid, si: boolean): void {
    const e = this.piezasManejo.get(uid);
    if (!e) return;
    const mat = e.malla.material as MeshToonMaterial;
    mat.transparent = si;
    mat.opacity = si ? 0.16 : 1;
    mat.depthWrite = !si;
    mat.needsUpdate = true;
    const lin = e.contorno.material as LineBasicMaterial;
    lin.opacity = si ? 0.12 : 0.55;
    this.motoresPropios?.transparentar(e.malla, si);
  }

  protected grupoDeCuerpo(id: number): Group {
    let g = this.gruposCuerpo.get(id);
    if (!g) {
      g = new Group();
      this.gruposCuerpo.set(id, g);
      this.grupoManejo.add(g);
    }
    return g;
  }

  /**
   * F13 (BL-T13-CIERRE-B, D-116): dibuja una pieza de la prueba abollada (`mallaAbollada` de `render/dano.ts`) con `abolladura` de 0 a 1 y `punto` en el marco local
   * de la pieza. La copia hundida reemplaza a la de antes (que se libera); la geometría original se guarda para liberarla al salir. Solo el dibujo (D-11).
   */
  abollarPieza(uid: Uid, abolladura: number, punto: Vec3): void {
    const e = this.piezasManejo.get(uid);
    if (!e || !(abolladura > 0)) return;
    const m = e.malla;
    const original = (m.userData.geomOriginal as BufferGeometry | undefined) ?? m.geometry;
    if (!m.userData.geomOriginal) m.userData.geomOriginal = original;
    else m.geometry.dispose();
    // El punto llega sin la escala del dibujo: la geometría está antes de la escala de la malla.
    const s = m.scale;
    const local: Vec3 = [punto[0] / (s.x || 1), punto[1] / (s.y || 1), punto[2] / (s.z || 1)];
    m.geometry = mallaAbollada(original, abolladura, local).geometria;
    m.userData.abolladura = abolladura;
  }

  /** F15 (D-131): devuelve a una pieza abollada de la prueba su forma de siempre. Sin abolladura, nada. */
  restaurarPieza(uid: Uid): void {
    const m = this.piezasManejo.get(uid)?.malla;
    const original = m?.userData.geomOriginal as BufferGeometry | undefined;
    if (!m || !original) return;
    m.geometry.dispose();
    m.geometry = original;
    delete m.userData.geomOriginal;
    delete m.userData.abolladura;
  }

  /**
   * F13 (resto de BL-T13-CIERRE-A, en BL-T13-CIERRE-B): gira la Hélice de la prueba alrededor de su eje (Z local, el del collider) al ángulo dado, en radianes.
   * La primera vez le pone una pala de lado a lado (el disco solo no deja ver que gira). La pose base se guarda; el contorno gira con la malla.
   */
  girarHelice(uid: Uid, anguloRad: number): void {
    const e = this.piezasManejo.get(uid);
    if (!e || !Number.isFinite(anguloRad)) return;
    const m = e.malla;
    if (!m.userData.giroBase) {
      m.userData.giroBase = m.quaternion.clone();
      m.geometry.computeBoundingBox();
      const caja = m.geometry.boundingBox;
      if (caja) {
        const ancho = caja.max.x - caja.min.x;
        const largo = caja.max.z - caja.min.z;
        const base = (m.material as MeshToonMaterial).color ?? this.colores.helice!;
        const pala = new Mesh(new BoxGeometry(ancho * 0.96, ancho * 0.1, largo * 1.25), materialDePieza({ donde: 'prueba', parte: 'detalle', color: base.clone().multiplyScalar(0.6) }));
        pala.name = 'pala-helice';
        m.add(pala);
      }
    }
    const q = (m.userData.giroBase as Quaternion).clone().multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), anguloRad));
    m.quaternion.copy(q);
    e.contorno.quaternion.copy(q);
    m.userData.giroRad = anguloRad;
  }

  /** F13: el ángulo de giro dibujado de una Hélice de la prueba, en radianes (null si no giró nunca). Para las e2e. */
  giroHelice(uid: Uid): number | null {
    const g = this.piezasManejo.get(uid)?.malla.userData.giroRad;
    return typeof g === 'number' ? g : null;
  }

  /** F13: cuántas piezas de la prueba se dibujan abolladas ahora (para las e2e). */
  get cantidadAbolladas(): number {
    let n = 0;
    for (const e of this.piezasManejo.values()) if (e.malla.userData.geomOriginal) n++;
    return n;
  }

  /** F13 (BL-T13-CIERRE-B): una pieza que se soltó pasa al grupo de su cuerpo nuevo (el mismo marco: no se mueve en la pantalla al partir). */
  moverPiezaACuerpo(uid: Uid, id: number | undefined): void {
    const e = this.piezasManejo.get(uid);
    if (!e || id === undefined) return;
    let g = this.gruposCuerpo.get(id);
    if (g === e.grupo) return;
    if (!g) {
      g = new Group();
      g.position.copy(e.grupo.position);
      g.quaternion.copy(e.grupo.quaternion);
      this.gruposCuerpo.set(id, g);
      this.grupoManejo.add(g);
    }
    if (!this.motoresArmados?.moverPieza(uid, id)) g.add(e.malla, e.contorno);
    e.grupo = g;
  }

  moverCuerpo(id: number, posicion: Vector3, rotacion: Quaternion): void {
    const g = this.gruposCuerpo.get(id);
    if (!g) return;
    g.position.copy(posicion);
    g.quaternion.copy(rotacion);
  }

  /**
   * Cámara de persecución. Carro: detrás y arriba del chasis, siguiendo su rumbo. Con propulsor: se aleja con la velocidad y la
   * altitud y mira hacia arriba al subir, sin perder el vehículo (`camara-seguimiento.ts`).
   */
  seguir(posicion: Vector3, rotacion: Quaternion, dt: number, alinear = false): void {
    const activa = this.camaras[this.camaraActiva];
    if (!activa?.pieza) this.encuadrarAlto(posicion, dt, alinear);
    this.seguimiento.actualizar(posicion, rotacion, dt, alinear);
    if (activa?.id === ID_CAMARA_MOTOR && this.miraMotor) return this.seguirMotor(this.miraMotor);
    const grupo = activa?.pieza ? this.piezasManejo.get(activa.pieza.uid)?.grupo : undefined;
    if (activa?.pieza && grupo) {
      // Una pieza cámara va donde la lleve su cuerpo y mira hacia su cara delantera (D-42).
      grupo.updateMatrixWorld(true);
      const e = encuadreDeCamara(activa.pieza, grupo.matrixWorld);
      this.camaraManejo.position.copy(e.posicion);
      this.camaraManejo.quaternion.copy(e.rotacion);
      return;
    }
    if (this.manejoGrafo?.grafo.anclaBanco && this.encuadrarBanco(dt, alinear)) return;
    this.camaraManejo.position.copy(this.seguimiento.posicion);
    this.camaraManejo.lookAt(this.seguimiento.mira);
  }

  /**
   * BL-T6-CIERRE (BL-F6-VIVO hallazgo 5, criterio 6): en el banco el vehículo no anda y la cámara de persecución (6,5 m atrás) dejaba el motor en ≈ 30 × 50 px.
   * Encuadra lo que el banco enseña: el motor en corte si hay uno (el pistón, la biela y la chispa se distinguen), si no el vehículo entero, para que ocupe
   * `FRACCION_ENCUADRE_BANCO` del alto libre. Mira en tres cuartos desde adelante y arriba. Devuelve false si no hay nada que encuadrar.
   */
  protected encuadrarBanco(dt: number, alinear: boolean): boolean {
    const corte = this.cortes.keys().next();
    // F17: con un motor armado con piezas chicas se encuadra él: el vehículo entero lo dejaría en unos pocos píxeles.
    const chico = this.interiores.find((m) => this.uidsChicos.has(m.uid));
    const objeto = corte.done ? this.grupoManejo : this.piezasManejo.get(corte.value)?.malla;
    if (!objeto) return false;
    const caja = chico?.cuerpo ? this.cajaVehiculo.copy(chico.caja).applyMatrix4(chico.cuerpo.matrixWorld) : this.cajaVehiculo.setFromObject(objeto);
    if (caja.isEmpty()) return false;
    caja.getBoundingSphere(this.esferaBanco);
    const libre = this.libreVisible();
    const medioFov = (this.camaraManejo.fov * Math.PI) / 360;
    const radio = Math.max(this.esferaBanco.radius, chico ? 0.05 : 0.2);
    // Que quepa a lo alto (la fracción del alto libre) y a lo ancho (70 % del ancho, para el teléfono vertical).
    const tanV = Math.tan(medioFov);
    const aspecto = this.camaraManejo.aspect || 1;
    const dist = Math.max(radio / tanV / Math.max(0.2, FRACCION_ENCUADRE_BANCO * libre.fraccionAlto), radio / (tanV * aspecto * 0.7));
    this.posBanco.copy(this.esferaBanco.center).addScaledVector(DIRECCION_ENCUADRE_BANCO, dist);
    this.posBanco.y = Math.max(this.posBanco.y, CAMARA.alturaMinimaM);
    const primera = !this.bancoListo || alinear;
    const k = primera ? 1 : 1 - Math.exp(-Math.max(dt, 1 / 60) * 6);
    if (primera) this.miraBanco.copy(this.esferaBanco.center);
    else this.miraBanco.lerp(this.esferaBanco.center, k);
    this.camaraManejo.position.lerp(this.posBanco, k);
    this.camaraManejo.lookAt(this.miraBanco);
    this.bancoListo = true;
    return true;
  }

  /**
   * Que un vehículo alto quepa en la zona libre (defecto 2 de la revisión en vivo de F5: en el teléfono vertical el monitor tapaba la punta del brazo).
   * Cada pocos cuadros mide la caja del vehículo: sube la mira a su centro si queda más alto que la de siempre y aleja la cámara lo justo (`factorAlejar`).
   * Un vehículo que ya cabía no cambia: la mira no baja de la de siempre y la cámara no se acerca más que la de siempre.
   */
  protected encuadrarAlto(posicion: Vector3, dt: number, alinear: boolean): void {
    if (!alinear && this.cuadrosEncuadre++ % 4 !== 0) return;
    if (this.grupoManejo.children.length === 0) return;
    const caja = this.cajaVehiculo.setFromObject(this.grupoManejo);
    if (caja.isEmpty()) return;
    const k = alinear ? 1 : 1 - Math.exp(-Math.max(dt, 1 / 60) * 4 * 3);
    const elevar = Math.max(0, (caja.min.y + caja.max.y) / 2 - posicion.y - 0.6);
    this.seguimiento.elevarMiraM += (elevar - this.seguimiento.elevarMiraM) * k;
    const h = this.lienzo.clientHeight || window.innerHeight;
    const cam = this.camaraManejo;
    cam.updateMatrixWorld();
    let arriba = Infinity;
    let abajo = -Infinity;
    for (let i = 0; i < 8; i++) {
      this.esquina.set(i & 1 ? caja.max.x : caja.min.x, i & 2 ? caja.max.y : caja.min.y, i & 4 ? caja.max.z : caja.min.z).project(cam);
      // Una esquina detrás de la cámara no cuenta (su proyección se da vuelta).
      if (this.esquina.z > 1) continue;
      const y = ((1 - this.esquina.y) / 2) * h;
      arriba = Math.min(arriba, y);
      abajo = Math.max(abajo, y);
    }
    if (!Number.isFinite(arriba)) return;
    const zona = { arriba: this.reserva.arriba, abajo: h - this.reserva.abajo };
    const objetivo = factorAlejar(this.seguimiento.alejar, { arriba, abajo }, zona, Math.round(h * 0.03));
    this.seguimiento.alejar += (objetivo - this.seguimiento.alejar) * k;
  }

  salirManejo(): void {
    if (this.repeticion) {
      // Abierta desde el taller, al cerrarla ya vuelve él con su vista.
      const alTaller = this.repeticion.vistaTaller !== null;
      this.cerrarRepeticion();
      if (alTaller) return;
    }
    this.modo = 'taller';
    this.efectosAgua?.vaciar();
    this.planoEspejo.visible = true;
    this.transmision.alTaller();
    this.obstaculosMundo.visible = false;
    this.quitarCortes();
    this.vaciar(this.grupoManejo);
    this.motoresArmados = null;
    this.soltarInteriores();
    this.verPorDentro = false;
    this.antesDelMotor = null;
    this.motoresEnCorte = false;
    this.gruposCuerpo.clear();
    this.piezasManejo.clear();
    this.cintas.clear();
    this.resaltadas.clear();
    this.transparentes.clear();
    this.camaras = [];
    this.camaraActiva = 0;
    this.manejoGrafo = null;
    this.grupoChasis = null;
    this.fijarCampoVision(CAMPO_PERSECUCION_GRADOS);
    if (typeof document !== 'undefined') {
      document.dispatchEvent(new CustomEvent(EVENTO_VEHICULO_EN_MANEJO, { detail: { grupos: [], camaras: 0 } satisfies DetalleVehiculoEnManejo }));
      document.dispatchEvent(new CustomEvent(EVENTO_CAMARA_ACTIVA, { detail: { texto: null, indice: 0, total: 1 } satisfies DetalleCamaraActiva }));
    }
    this.grupoTaller.visible = true;
    this.silueta.grupo.visible = true;
    if (this.botones) this.botones.grupo.visible = true;
    this.cables.visible = true;
    this.rejilla.visible = true;
    // Durante la prueba las marcas del diagnóstico se pintan solo en sus mallas: las del taller se ponen al día al volver, aunque el diagnóstico sea el mismo.
    for (const uid of this.mallas.keys()) this.repintar(uid);
    if (this.ultimoGrafo) this.colocarFlechaFrente(this.ultimoGrafo.grafo, this.ultimoGrafo.def);
    this.aplicarVistas();
  }
}
