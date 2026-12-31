// `src/render/escena/` · la cámara del taller: tamaño, zona libre, vistas exactas, enfocar, el frente y pasar de pantalla a mundo.
import { BufferGeometry, CanvasTexture, DoubleSide, Float32BufferAttribute, Mesh, MeshBasicMaterial, MOUSE, OrthographicCamera, PerspectiveCamera, PlaneGeometry, TOUCH, Plane, Vector2, Vector3, Box3 } from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { desplazamientoDeVista, type Reserva } from '../../ui/zona-libre';
import type { Vec3 } from '../../contratos/comunes';
import type { GrafoVehiculo } from '../../contratos/vehiculo';
import { type BuscarDef, cajaVehiculo } from '../../vehiculo/geometria';
import { distanciaParaEncuadrar, EVENTO_VISTA_TALLER, medioAltoOrtografico, pasoTransicion, posicionRejilla, radioDe, vistaPorId, type DetalleVistaTaller, type IdVista } from '../vistas-taller';
import { token } from './comun';
import { EscenaBase } from './base';

export abstract class EscenaCamaraTaller extends EscenaBase {
  /** Cuánto mide un píxel a `fondoM` de la cámara del taller, en m: el imán agarra también por lo que se ve en la pantalla (D-140). */
  metrosPorPx(fondoM: number): number {
    const c = this.camaraTaller;
    const alto = Math.max(1, this.lienzo.clientHeight);
    if (c instanceof PerspectiveCamera) return (2 * Math.max(0, fondoM) * Math.tan((c.fov * Math.PI) / 360)) / c.zoom / alto;
    return (c.top - c.bottom) / c.zoom / alto;
  }

  /** Mientras el dedo lleva la pieza, la cámara no gira con él. */
  dejarGirar(si: boolean): void {
    this.orbita.enabled = si;
  }

  /** Lo que los paneles tapan en cada lado ahora, en px: el e2e y el medidor de BL-T4-INTERFAZ lo leen. */
  get zonaReservada(): Reserva {
    return { ...this.reserva };
  }

  ajustarTamano(): void {
    const w = this.lienzo.clientWidth || window.innerWidth;
    const h = this.lienzo.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    for (const c of [this.camaraPersp, this.camaraManejo]) {
      c.aspect = w / Math.max(1, h);
      c.updateProjectionMatrix();
    }
    this.ajustarOrto();
    this.aplicarReserva();
  }

  /**
   * Deja libre una franja en cada lado del lienzo (paneles que tapan): el centro de la vista se corre al centro de lo que queda visible, así el vehículo
   * no queda detrás de un panel (`Distribucion.md`, zona libre). Solo mueve la proyección (`camera.setViewOffset`): el raycast sigue exacto.
   */
  reservarEspacio(arribaPx: number, abajoPx: number, izquierdaPx = 0, derechaPx = 0): void {
    const n = (x: number) => (Number.isFinite(x) ? Math.max(0, x) : 0);
    this.reserva = { arriba: n(arribaPx), abajo: n(abajoPx), izquierda: n(izquierdaPx), derecha: n(derechaPx) };
    this.aplicarReserva();
  }

  /**
   * Mientras se arrastra un punto de control, la vista no se corre aunque aparezca la vista previa o cambie el panel: el punto que el
   * dedo lleva no debe saltar de lugar. Al soltar (`false`) se aplica lo que se acumuló.
   */
  congelarReserva(si: boolean): void {
    this.reservaCongelada = si;
    if (!si) this.aplicarReserva();
  }

  protected aplicarReserva(): void {
    if (this.reservaCongelada) return;
    const w = this.lienzo.clientWidth || window.innerWidth;
    const h = this.lienzo.clientHeight || window.innerHeight;
    const { arriba, abajo, izquierda, derecha } = this.reserva;
    for (const c of [this.camaraPersp, this.camaraOrto, this.camaraManejo]) {
      if (arriba === 0 && abajo === 0 && izquierda === 0 && derecha === 0) c.clearViewOffset();
      else {
        const d = desplazamientoDeVista(this.reserva);
        c.setViewOffset(w, h, d.x, d.y, w, h);
      }
      c.updateProjectionMatrix();
    }
  }

  /** Dónde cae, en el marco del vehículo, el punto de la pantalla (x, y) sobre el plano que mira a la cámara y pasa por `por`. Para arrastrar un punto. */
  puntoEnPlanoCamara(x: number, y: number, por: Vec3): Vec3 | null {
    this.raycaster.setFromCamera(this.ndc(x, y), this.camaraTaller);
    const normal = this.camaraTaller.getWorldDirection(new Vector3());
    const plano = new Plane().setFromNormalAndCoplanarPoint(normal, new Vector3(...por));
    const p = this.raycaster.ray.intersectPlane(plano, new Vector3());
    return p ? [p.x, p.y, p.z] : null;
  }

  centrarOrbita(grafo: GrafoVehiculo, def: BuscarDef): void {
    const caja = cajaVehiculo(grafo, def);
    if (caja.isEmpty()) return;
    const c = caja.getCenter(new Vector3());
    const delta = c.clone().sub(this.orbita.target);
    this.viaje = null;
    this.orbita.target.copy(c);
    this.camaraTaller.position.add(delta);
    this.orbita.update();
  }

  // ——— Cámara del taller (BL-VR-4): enfocar, vistas exactas y el frente ———

  /** La cámara del taller que se usa ahora: la ortográfica en una vista exacta, la de perspectiva en la vista libre. */
  get camaraTaller(): PerspectiveCamera | OrthographicCamera {
    return this.vista ? this.camaraOrto : this.camaraPersp;
  }

  /** La vista exacta puesta, o null en la vista libre. */
  get vistaActual(): IdVista | null {
    return this.vista;
  }

  /** El centro de la órbita (lo que la cámara mira y alrededor de lo que gira), en el marco del vehículo. */
  get centroOrbita(): Vector3 {
    return this.orbita.target.clone();
  }

  /** ¿Va la cámara de viaje (enfocando o cambiando de vista)? */
  get enViaje(): boolean {
    return this.viaje !== null;
  }

  /**
   * Lleva el centro de la órbita al centro de la caja, con un viaje corto (frame selected). Con `acercar`, también la distancia: la caja entra entera
   * en la pantalla, con aire. Sin `acercar` la cámara conserva su distancia y su ángulo: solo se corre para girar alrededor de lo elegido.
   */
  enfocar(caja: Box3, acercar: boolean, duracionMs = 280): void {
    if (caja.isEmpty()) return;
    const centro = caja.getCenter(new Vector3());
    const cam = this.camaraTaller;
    const off = cam.position.clone().sub(this.orbita.target);
    if (acercar) {
      const libre = this.libreVisible();
      if (this.vista) {
        const v = vistaPorId(this.vista);
        this.medioAltoOrto = medioAltoOrtografico(caja, v, libre.aspecto) / libre.fraccionAlto;
        this.camaraOrto.zoom = 1;
        this.ajustarOrto();
      } else {
        // El campo de visión que queda en la zona libre (sin lo que tapan los paneles) es el que tiene que alcanzar.
        const fovLibre = (2 * Math.atan(Math.tan((this.camaraPersp.fov * Math.PI) / 360) * libre.fraccionAlto) * 180) / Math.PI;
        const d = Math.min(this.orbita.maxDistance, Math.max(this.orbita.minDistance, distanciaParaEncuadrar(radioDe(caja), fovLibre, libre.aspecto)));
        off.setLength(d);
      }
    }
    this.viajar(centro, centro.clone().add(off), duracionMs);
    if (this.vista) this.colocarRejillaVista(caja);
  }

  /**
   * Pone una vista exacta (ortográfica): Frente, Atrás, Izquierda, Derecha, Arriba o Abajo, centrada en `caja` (lo elegido o todo el vehículo).
   * En estas vistas no se gira: arrastrar desplaza y la rueda o el pellizco acercan. El terreno se esconde para que nada tape el vehículo (también desde abajo).
   */
  ponerVista(id: IdVista, caja: Box3): void {
    const v = vistaPorId(id);
    const centro = caja.isEmpty() ? this.orbita.target.clone() : caja.getCenter(new Vector3());
    this.viaje = null;
    this.vista = id;
    this.orbita.object = this.camaraOrto;
    this.orbita.enableRotate = false;
    this.orbita.mouseButtons = { LEFT: MOUSE.PAN, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.PAN };
    this.orbita.touches = { ONE: TOUCH.PAN, TWO: TOUCH.DOLLY_PAN };
    this.orbita.maxPolarAngle = Math.PI;
    const libre = this.libreVisible();
    this.medioAltoOrto = medioAltoOrtografico(caja, v, libre.aspecto) / libre.fraccionAlto;
    this.camaraOrto.zoom = 1;
    this.orbita.target.copy(centro);
    this.camaraOrto.position.copy(centro).addScaledVector(v.direccion, 30);
    this.camaraOrto.lookAt(centro);
    this.ajustarOrto();
    this.aplicarReserva();
    this.mundo.visible = false;
    this.colocarRejillaVista(caja);
    this.orbita.update();
    this.avisarVista();
  }

  protected avisarVista(): void {
    if (typeof document !== 'undefined') document.dispatchEvent(new CustomEvent(EVENTO_VISTA_TALLER, { detail: { vista: this.vista } satisfies DetalleVistaTaller }));
  }

  /** Vuelve a la vista libre en perspectiva, mirando desde donde miraba la vista exacta (un poco levantada, para que se note el volumen). */
  verVistaLibre(): void {
    if (!this.vista) return;
    const v = vistaPorId(this.vista);
    const dist = Math.min(this.orbita.maxDistance, Math.max(this.orbita.minDistance, (this.medioAltoOrto / this.camaraOrto.zoom) / Math.tan((this.camaraPersp.fov * Math.PI) / 360)));
    const dir = v.direccion.clone();
    // Arriba y abajo no se pueden ver en la órbita libre (no pasa bajo el suelo): se vuelve desde atrás y arriba.
    if (Math.abs(dir.y) > 0.5) dir.set(0.55, 0.6, -0.6);
    else dir.y += 0.35;
    dir.normalize();
    this.vista = null;
    this.orbita.object = this.camaraPersp;
    this.orbita.enableRotate = true;
    this.orbita.mouseButtons = { LEFT: MOUSE.ROTATE, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.PAN };
    this.orbita.touches = { ONE: TOUCH.ROTATE, TWO: TOUCH.DOLLY_PAN };
    this.orbita.maxPolarAngle = Math.PI * 0.49;
    this.camaraPersp.position.copy(this.orbita.target).addScaledVector(dir, dist);
    this.mundo.visible = true;
    this.rejillaVista.visible = false;
    this.aplicarReserva();
    this.orbita.update();
    this.avisarVista();
  }

  /** La parte de la pantalla que no tapan los paneles: qué fracción del alto es y su ancho entre su alto. El encuadre se hace para que todo entre ahí. */
  protected libreVisible(): { fraccionAlto: number; aspecto: number } {
    const w = this.lienzo.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 1);
    const h = this.lienzo.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 1);
    const r = this.reserva;
    const altoLibre = Math.max(h * 0.25, h - r.arriba - r.abajo);
    const anchoLibre = Math.max(w * 0.25, w - r.izquierda - r.derecha);
    return { fraccionAlto: altoLibre / Math.max(1, h), aspecto: anchoLibre / Math.max(1, altoLibre) };
  }

  protected aspecto(): number {
    const w = this.lienzo.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 1);
    const h = this.lienzo.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 1);
    return w / Math.max(1, h);
  }

  protected ajustarOrto(): void {
    const a = this.aspecto();
    const h = this.medioAltoOrto;
    this.camaraOrto.left = -h * a;
    this.camaraOrto.right = h * a;
    this.camaraOrto.top = h;
    this.camaraOrto.bottom = -h;
    this.camaraOrto.updateProjectionMatrix();
  }

  /** La rejilla de 0,5 m en el plano de la vista, detrás del vehículo: así una forma se calca contra cuadros de la misma medida que la grilla. */
  protected colocarRejillaVista(caja: Box3): void {
    const v = this.vista ? vistaPorId(this.vista) : null;
    const pos = v ? posicionRejilla(caja, v) : null;
    if (!v || !pos) {
      this.rejillaVista.visible = false;
      return;
    }
    this.rejillaVista.position.copy(pos);
    this.rejillaVista.rotation.set(0, 0, 0);
    // GridHelper está en el plano XZ: se para de frente (plano XY) o de lado (plano ZY).
    if (v.ejeRejilla === 'z') this.rejillaVista.rotation.x = Math.PI / 2;
    else this.rejillaVista.rotation.z = Math.PI / 2;
    // Que el borde de abajo quede en el suelo: la rejilla mide 20 m, su centro va a 10 m de alto.
    this.rejillaVista.position.y = 10;
    this.rejillaVista.visible = this.modo === 'taller';
  }

  protected viajar(haciaCentro: Vector3, haciaPos: Vector3, duracionMs: number): void {
    const cam = this.camaraTaller;
    this.viaje = { desdeCentro: this.orbita.target.clone(), haciaCentro, desdePos: cam.position.clone(), haciaPos, inicioMs: performance.now(), duracionMs };
    if (duracionMs <= 0) this.avanzarViaje(performance.now());
  }

  protected avanzarViaje(ahora: number): void {
    const v = this.viaje;
    if (!v) return;
    const t = pasoTransicion(ahora - v.inicioMs, v.duracionMs);
    this.orbita.target.lerpVectors(v.desdeCentro, v.haciaCentro, t);
    this.camaraTaller.position.lerpVectors(v.desdePos, v.haciaPos, t);
    if (t >= 1) this.viaje = null;
  }

  /** La flecha del frente: un chevrón de acento en el suelo, delante del vehículo (+Z), con la palabra «FRENTE». */
  protected armarFlechaFrente(): void {
    const forma = new BufferGeometry();
    // Un chevrón plano de 0,6 m de ancho que apunta a +Z: dos triángulos, uno por ala.
    forma.setAttribute('position', new Float32BufferAttribute([-0.3, 0, 0, 0, 0, 0.32, 0, 0, 0.14, 0.3, 0, 0, 0, 0, 0.14, 0, 0, 0.32], 3));
    const mat = new MeshBasicMaterial({ color: this.colores.seleccion!, side: DoubleSide, transparent: true, opacity: 0.9, depthWrite: false });
    const punta = new Mesh(forma, mat);
    punta.position.y = 0.004;
    punta.renderOrder = 1;
    this.flechaFrente.add(punta);
    if (typeof document !== 'undefined') {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 64;
      const ctx = c.getContext('2d');
      if (ctx) {
        ctx.font = '700 40px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = token('--ink', '#1a2026');
        ctx.fillText('FRENTE', 128, 34);
        const tex = new CanvasTexture(c);
        const rotulo = new Mesh(new PlaneGeometry(0.8, 0.2), new MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: DoubleSide }));
        // Acostado en el suelo, legible desde atrás del vehículo (como se mira al armar).
        rotulo.rotation.x = -Math.PI / 2;
        rotulo.rotation.z = Math.PI;
        rotulo.position.set(0, 0.005, 0.48);
        this.flechaFrente.add(rotulo);
      }
    }
    this.flechaFrente.userData.flecha = true;
  }

  /** Pone la flecha del frente delante del vehículo (o en el origen si está vacío). Se ve solo en el taller. */
  protected colocarFlechaFrente(grafo: GrafoVehiculo, def: BuscarDef): void {
    const caja = cajaVehiculo(grafo, def);
    const c = caja.isEmpty() ? new Vector3() : caja.getCenter(new Vector3());
    this.flechaFrente.position.set(c.x, 0, caja.isEmpty() ? 0.6 : caja.max.z + 0.25);
    this.flechaFrente.visible = this.modo === 'taller' && grafo.piezas.length > 0;
  }

  /** Gira la cámara del taller con el teclado (ejes de -1 a 1). */
  girarOrbita(dx: number, dy: number, dt: number): void {
    if (dx === 0 && dy === 0) return;
    // En una vista exacta no se gira: girar con el teclado vuelve a la vista libre desde ahí.
    if (this.vista) this.verVistaLibre();
    this.viaje = null;
    this.girarAlrededor(this.camaraTaller, this.orbita, dx, dy, dt);
  }

  protected girarAlrededor(camara: PerspectiveCamera | OrthographicCamera, orbita: OrbitControls, dx: number, dy: number, dt: number): void {
    const off = camara.position.clone().sub(orbita.target);
    off.applyAxisAngle(new Vector3(0, 1, 0), -dx * dt * 1.8);
    const lado = new Vector3().crossVectors(off, new Vector3(0, 1, 0)).normalize();
    const nuevo = off.clone().applyAxisAngle(lado, dy * dt * 1.2);
    const polar = nuevo.angleTo(new Vector3(0, 1, 0));
    if (polar > 0.15 && polar < Math.PI * 0.49) off.copy(nuevo);
    camara.position.copy(orbita.target).add(off);
    orbita.update();
  }

  protected ndc(x: number, y: number): Vector2 {
    const r = this.lienzo.getBoundingClientRect();
    return new Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
  }

  /** BL-MOD: el rayo de la cámara del taller que pasa por un punto de la pantalla (origen y dirección unitaria, marco del vehículo). */
  rayoPantalla(x: number, y: number): { origen: Vec3; dir: Vec3 } {
    this.raycaster.setFromCamera(this.ndc(x, y), this.camaraTaller);
    const { origin: o, direction: d } = this.raycaster.ray;
    return { origen: [o.x, o.y, o.z], dir: [d.x, d.y, d.z] };
  }

  raycastSuelo(x: number, y: number): Vector3 | null {
    this.raycaster.setFromCamera(this.ndc(x, y), this.camaraTaller);
    return this.raycaster.ray.intersectPlane(this.planoSuelo, new Vector3());
  }

  /** Posición en pantalla (px del documento) de un punto del vehículo en el taller. */
  aPantalla(p: Vec3 | Vector3): { x: number; y: number } {
    const v = Array.isArray(p) ? new Vector3(...p) : p.clone();
    v.project(this.camaraTaller);
    const r = this.lienzo.getBoundingClientRect();
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
  }

  /** La cámara con que se dibuja ahora (la del taller o la de la prueba). */
  get camaraActual(): PerspectiveCamera | OrthographicCamera {
    return this.modo === 'taller' ? this.camaraTaller : this.camaraManejo;
  }

  /** El modo de la escena: el taller o la prueba. */
  get modoEscena(): 'taller' | 'manejo' {
    return this.modo;
  }

  /** F7: posición en pantalla (px del documento) de un punto del mundo con la cámara de ahora; null si queda detrás de la cámara. */
  mundoAPantalla(p: Vector3): { x: number; y: number } | null {
    const v = p.clone().project(this.camaraActual);
    if (v.z > 1 || v.z < -1) return null;
    const r = this.lienzo.getBoundingClientRect();
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
  }

  /** Guarda la cámara del taller (también una vista exacta, que `entrarManejo` quita) y devuelve cómo ponerla otra vez. */
  protected guardarVistaTaller(): () => void {
    const vista = this.vista;
    const centro = this.orbita.target.clone();
    const libre = this.camaraPersp.position.clone();
    const orto = { posicion: this.camaraOrto.position.clone(), zoom: this.camaraOrto.zoom, medioAlto: this.medioAltoOrto };
    const rejilla = { posicion: this.rejillaVista.position.clone(), giro: this.rejillaVista.rotation.clone(), visible: this.rejillaVista.visible };
    return () => {
      if (vista) {
        this.ponerVista(vista, new Box3());
        this.camaraOrto.position.copy(orto.posicion);
        this.camaraOrto.zoom = orto.zoom;
        this.medioAltoOrto = orto.medioAlto;
        this.ajustarOrto();
        this.rejillaVista.position.copy(rejilla.posicion);
        this.rejillaVista.rotation.copy(rejilla.giro);
        this.rejillaVista.visible = rejilla.visible;
      }
      this.camaraPersp.position.copy(libre);
      this.orbita.target.copy(centro);
      this.orbita.update();
    };
  }
}
