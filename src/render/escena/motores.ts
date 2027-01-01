// `src/render/escena/` · los motores por dentro en la prueba y en el banco.
import { Color, Mesh, MeshToonMaterial, Ray, Vector3, Box3, Sphere } from 'three';
import type { Uid } from '../../contratos/comunes';
import type { GrafoVehiculo } from '../../contratos/vehiculo';
import type { BuscarDef } from '../../vehiculo/geometria';
import { MotorCorte, OPACIDAD_CARCASA, type EstadoCorte } from '../motor-corte';
import { CAPA_JUNTAS, DibujoMotoresArmados } from '../motor-armado';
import { cinematicasDeMotores, type CinematicaMotor } from '../../manejo/motor-armado';
import { detalleDePieza, formaDeBloque, MotorPorDentro, type VistaMotor } from '../motor-interior';
import { papelDeTipo, type PapelMotor } from '../../contratos/motor-chico';
import { esMotorCilindros } from '../../energia/combustible';
import type { ConfiguracionMotorCilindros } from '../../contratos/catalogo';
import { CAMPO_CAMARA_MOTOR_GRADOS, type MiraMotor, token } from './comun';
import { materialDePieza } from './materiales';
import { EscenaMotorPropio } from './motor-propio';

const FRACCION_CAMARA_MOTOR = 0.55;

export abstract class EscenaMotores extends EscenaMotorPropio {
  /** Cada motor armado a mano y cada motor propio de la prueba, y cómo se ve ahora; `chico`: se puede ver por dentro (armado con las piezas del motor chico, o propio). */
  get vistasDeMotores(): { uid: Uid; vista: VistaMotor; fraccion: number; chico: boolean }[] {
    return [...this.interiores.map((m) => ({ uid: m.uid, vista: m.vista, fraccion: m.fraccion, chico: this.uidsChicos.has(m.uid) })), ...(this.motoresPropios?.vistas ?? [])];
  }

  /** La caja de una pieza de la prueba, en el marco del vehículo. */
  protected cajaDePieza(uid: Uid, caja: Box3): Box3 {
    const malla = this.piezasManejo.get(uid)?.malla;
    if (!malla) return caja.makeEmpty();
    malla.updateMatrix();
    if (!malla.geometry.boundingBox) malla.geometry.computeBoundingBox();
    return caja.copy(malla.geometry.boundingBox!).applyMatrix4(malla.matrix);
  }

  /** Al armar la prueba: el detalle de las piezas de adentro y las tres vistas de cada motor armado a mano. */
  protected armarInteriores(grafo: GrafoVehiculo, def: BuscarDef): void {
    const piezas = new Map(grafo.piezas.map((p) => [p.uid, p]));
    const hayCilindros = grafo.piezas.some((p) => def(p.tipo)?.cilindro);
    const cinematicas: CinematicaMotor[] = hayCilindros ? cinematicasDeMotores(grafo, def) : [];
    const caja = new Box3();
    const esDe = (uid: Uid, papel: PapelMotor) => papelDeTipo(piezas.get(uid)?.tipo ?? '') === papel;
    const cajaDe = (uids: readonly Uid[]) => uids.reduce((c, uid) => c.union(this.cajaDePieza(uid, caja)), new Box3());
    let mira: { bloque: Uid; caja: Box3; normal: Vector3; eje: Vector3; suyas: Set<Uid> } | null = null;
    for (const c of cinematicas) {
      const bloques = c.bloques.flatMap((uid) => {
        const [p, e] = [piezas.get(uid), this.piezasManejo.get(uid)];
        const forma = p && e ? formaDeBloque(def(p.tipo), p) : null;
        return forma ? [{ uid, malla: e!.malla, forma, grupo: () => this.piezasManejo.get(uid)!.grupo, ...(forma.tipo === 'cilindro' ? { eje: c.eje } : {}) }] : [];
      });
      if (bloques.length === 0) continue;
      for (const uid of c.partes.flatMap((p) => p.piezas)) {
        const [p, e] = [piezas.get(uid), this.piezasManejo.get(uid)];
        const detalle = p && e ? detalleDePieza(def(p.tipo), p) : null;
        if (!detalle || !e) continue;
        e.malla.geometry.dispose();
        e.malla.geometry = detalle.geometria;
        e.contorno.geometry.dispose();
        e.contorno.geometry = detalle.bordes;
        if (detalle.munequilla) e.malla.add(new Mesh(detalle.munequilla, materialDePieza({ donde: 'prueba', parte: 'detalle', color: this.colores.acento! })));
      }
      const chico = bloques.some((b) => esDe(b.uid, 'bloque'));
      const cuerpo = cajaDe(bloques.map((b) => b.uid));
      if (chico) {
        const cerca = cuerpo.clone().expandByScalar(0.03);
        for (const uid of c.bancada) if (esDe(uid, 'culata') && cerca.containsPoint(this.cajaDePieza(uid, caja).getCenter(new Vector3()))) cuerpo.union(caja);
      } else cuerpo.union(cajaDe(c.partes.flatMap((p) => p.piezas)));
      const m = new MotorPorDentro(c.uid, bloques, cuerpo, this.colores.contorno!);
      this.interiores.push(m);
      if (chico) this.uidsChicos.add(c.uid);
      mira ??= { bloque: c.uid, caja: cuerpo, normal: m.normal, eje: c.eje, suyas: new Set([...c.bloques, ...c.partes.flatMap((p) => p.piezas), ...c.bancada.filter((uid) => esDe(uid, 'culata'))]) };
    }
    if (!mira) {
      // Sin ninguno armado a mano, la cámara «Motor» mira el primer motor propio; si no hay, el primer motor de cilindros de catálogo.
      const propio = grafo.piezas.find((x) => x.motorPropio && this.piezasManejo.has(x.uid));
      const p = grafo.piezas.find((x) => esMotorCilindros(x.tipo, def) && !def(x.tipo)?.cilindro && this.piezasManejo.has(x.uid));
      if (propio) {
        const giro = this.piezasManejo.get(propio.uid)!.malla.quaternion;
        mira = { bloque: propio.uid, caja: this.cajaDePieza(propio.uid, caja).clone(), normal: new Vector3(1, 0, 0).applyQuaternion(giro), eje: new Vector3(0, 0, 1).applyQuaternion(giro), suyas: new Set([propio.uid]) };
      } else if (p) mira = { bloque: p.uid, caja: this.cajaDePieza(p.uid, caja).clone(), normal: new Vector3(0, 0, 1), eje: new Vector3(1, 0, 0), suyas: new Set([p.uid]) };
    }
    if (mira) this.miraMotor = this.elegirMira(mira.bloque, mira.caja, mira.normal, mira.eje, mira.suyas);
  }

  /** Desde dónde mira la cámara «Motor»: en tres cuartos del plano del corte, del lado con menos piezas del vehículo por delante. */
  protected elegirMira(pieza: Uid, cajaMotor: Box3, normal: Vector3, eje: Vector3, suyas: ReadonlySet<Uid>): MiraMotor {
    const esfera = cajaMotor.getBoundingSphere(new Sphere());
    const otras = [...this.piezasManejo.keys()].filter((uid) => !suyas.has(uid)).map((uid) => this.cajaDePieza(uid, new Box3()));
    const lejos = this.distanciaMotor(esfera.radius, 1);
    const choca = new Vector3();
    const [rayo, hacia] = [new Ray(), new Vector3()];
    let mejor = { direccion: new Vector3(0, 1, 0), tapan: Infinity };
    for (const alto of [0.35, 0.9]) {
      for (const lado of [1, -1]) {
        for (const punta of [-1, 1]) {
          const direccion = normal.clone().multiplyScalar(0.85 * lado).addScaledVector(eje, 0.4 * punta);
          direccion.y += alto;
          direccion.normalize();
          hacia.copy(esfera.center).addScaledVector(direccion, lejos);
          let tapan = 0;
          for (const y of [cajaMotor.min.y, esfera.center.y, cajaMotor.max.y]) {
            rayo.origin.copy(hacia);
            const punto = new Vector3(esfera.center.x, y, esfera.center.z);
            rayo.direction.copy(punto).sub(hacia).normalize();
            const hasta = punto.distanceTo(hacia);
            for (const b of otras) if (b.containsPoint(hacia) || (rayo.intersectBox(b, choca) && choca.distanceTo(hacia) < hasta)) tapan++;
          }
          if (tapan < mejor.tapan) mejor = { direccion, tapan };
        }
      }
    }
    return { pieza, centro: esfera.center.clone(), radio: esfera.radius, direccion: mejor.direccion };
  }

  /** A qué distancia el motor llena `FRACCION_CAMARA_MOTOR` del alto libre. */
  protected distanciaMotor(radio: number, fraccionLibre: number): number {
    const tan = Math.tan((CAMPO_CAMARA_MOTOR_GRADOS * Math.PI) / 360);
    return Math.max(radio, 0.05) / tan / (FRACCION_CAMARA_MOTOR * Math.max(0.4, fraccionLibre) * Math.min(1, (this.camaraManejo.aspect || 1) * 1.3));
  }

  /** La cámara «Motor»: va con el cuerpo del motor, sin ladearse con él. */
  protected seguirMotor(mira: MiraMotor): void {
    const grupo = this.piezasManejo.get(mira.pieza)?.grupo;
    if (!grupo) return;
    grupo.updateWorldMatrix(true, false);
    this.miraBanco.copy(mira.centro).applyMatrix4(grupo.matrixWorld);
    this.camaraManejo.position
      .copy(mira.direccion)
      .multiplyScalar(this.distanciaMotor(mira.radio, this.libreVisible().fraccionAlto))
      .add(mira.centro)
      .applyMatrix4(grupo.matrixWorld);
    this.camaraManejo.position.y = Math.max(this.camaraManejo.position.y, 0.12);
    this.camaraManejo.lookAt(this.miraBanco);
  }

  protected soltarInteriores(): void {
    // Sus mallas cuelgan de `grupoManejo`: ya se soltaron con él.
    this.interiores = [];
    this.uidsChicos.clear();
    this.sueltasMotor.clear();
    this.miraMotor = null;
  }

  /** La cámara saltó: cada motor en corte elige otra vez la mitad que quita. */
  protected soltarMitades(): void {
    for (const m of this.interiores) m.soltarMitad();
  }

  /** Antes de dibujar: la vista de cada motor y qué piezas dibuja ella en lugar de su malla. */
  protected actualizarInteriores(dtS: number): void {
    if (this.modo === 'taller') {
      this.interiorTaller?.actualizar(this.camaraTaller, true, 0, true);
      return;
    }
    const deGolpe = this.sinTransiciones || this.motoresEnCorte || !!this.menosMovimiento?.matches;
    this.motoresPropios?.cuadro({ camara: this.camaraManejo, dtS, abiertos: this.verPorDentro || this.motoresEnCorte, deGolpe });
    for (const m of this.interiores) {
      m.actualizar(this.camaraManejo, this.verPorDentro || this.motoresEnCorte, dtS, deGolpe);
      // Los bloques que no van en una malla junta (el motor que mueve la física, uno pintado) se esconden aquí.
      for (const b of m.bloques) {
        const capa = m.tapa(b.uid) ? CAPA_JUNTAS : 0;
        if (!this.motoresArmados?.lleva(b.uid)) {
          b.malla.layers.set(capa);
          this.piezasManejo.get(b.uid)?.contorno.layers.set(capa);
        }
        // El casco oscuro de una pieza marcada se vería detrás del bloque transparente; su insignia «!» se queda.
        for (const h of b.malla.children) h.layers.set(h.userData.insignia ? 0 : capa);
      }
    }
  }

  /**
   * F6 (BL-T6-BANCO): dibuja un motor de cilindros en corte dentro de su pieza (solo en la prueba; el banco lo pide). La carcasa queda casi transparente con su contorno.
   * `null` lo quita y devuelve la carcasa. Llamar otra vez con la misma pieza no rearma nada.
   */
  mostrarMotorCorte(uid: Uid, config: ConfiguracionMotorCilindros | null): void {
    const pieza = this.piezasManejo.get(uid);
    const previo = this.cortes.get(uid);
    if (!config || !pieza) {
      if (previo) {
        previo.liberar();
        this.cortes.delete(uid);
      }
      if (pieza) this.carcasa(pieza.malla, false);
      return;
    }
    if (previo) return;
    const corte = new MotorCorte(config, {
      piston: new Color(token('--piece-structure', '#d8cfc0')),
      biela: new Color(token('--piece-mechanism', '#5b4fc4')),
      ciguenal: new Color(token('--piece-wheel', '#3a4046')),
      munon: new Color(token('--accent', '#f2b705')),
      chispa: new Color(token('--accent', '#f2b705')),
      detonaLeve: this.colores.diagCerca!,
      detonaFuerte: this.colores.diagPasado!,
    });
    pieza.malla.add(corte.grupo);
    this.carcasa(pieza.malla, true);
    this.cortes.set(uid, corte);
  }

  /** Mueve el motor en corte de esa pieza (ángulo, sección, cilindro elegido y detonación). */
  moverMotorCorte(uid: Uid, e: EstadoCorte): void {
    this.cortes.get(uid)?.actualizar(e);
  }

  /** ¿Hay un motor en corte en esta pieza? (pruebas y depuración). */
  tieneMotorCorte(uid: Uid): boolean {
    return this.cortes.has(uid);
  }

  /**
   * F17 (D-150): los motores armados a mano de la prueba que se mueven por fórmula (`uids`: el primer cilindro de cada uno). Sus piezas se dibujan por partes y
   * `moverMotorArmado` las pone. `cuerpoAlEmpezar`: el cuerpo de cada pieza con el vehículo entero, si no es el de ahora (la repetición abierta desde el taller).
   */
  mostrarMotoresArmados(uids: readonly Uid[], cuerpoAlEmpezar?: (uid: Uid) => number | undefined): void {
    if (this.motoresArmados || !this.manejoGrafo) return;
    const cinematicas = cinematicasDeMotores(this.manejoGrafo.grafo, this.manejoGrafo.def).filter((c) => uids.includes(c.uid));
    if (cinematicas.length === 0) return;
    const idDe = new Map([...this.gruposCuerpo].map(([id, g]) => [g, id]));
    this.motoresArmados = new DibujoMotoresArmados(cinematicas, {
      piezas: this.piezasManejo,
      cuerpoDe: (uid) => idDe.get(this.piezasManejo.get(uid)!.grupo),
      cuerpoAlEmpezar,
      grupo: (id) => this.grupoDeCuerpo(id),
    });
    // Las piezas que dibuja la malla junta se siguen pudiendo tocar.
    this.raycaster.layers.enable(CAPA_JUNTAS);
  }

  /** F17: pone un motor armado a mano con su cigüeñal a ese ángulo, en grados. */
  moverMotorArmado(uid: Uid, anguloGrados: number): void {
    this.motoresArmados?.mover(uid, anguloGrados);
  }

  protected carcasa(malla: Mesh, abierta: boolean): void {
    const mat = malla.material as MeshToonMaterial;
    mat.transparent = abierta;
    mat.opacity = abierta ? OPACIDAD_CARCASA : 1;
    mat.depthWrite = !abierta;
    mat.needsUpdate = true;
  }

  protected quitarCortes(): void {
    for (const c of this.cortes.values()) c.liberar();
    this.cortes.clear();
  }
}
