// Nodo `dibujo-motor` (F24, D-209, D-210): los motores propios de la escena. Arma los moldes en los momentos libres, los cuelga de sus piezas cuando están y los suelta cuando nadie los usa.
// Mientras tanto (y si un motor no se pudo armar) se ve la caja de la pieza, a tamaño real. Baja a pedido: nada de la carga inicial lo importa (`src/perezoso/dibujo-motor.ts`).
import { type Box3, type Camera, type Color, EdgesGeometry, type Group, type LineBasicMaterial, LineSegments, type Material, Matrix4, type Mesh, Vector4 } from 'three';
import type { Uid } from '../../contratos/comunes';
import type { EstadoMotorPropio, MotorPropio } from '../../contratos/motor-propio';
import type { PiezaColocada } from '../../contratos/vehiculo';
import type { MotorDibujado } from '../../taller-motores/armado';
import { type DondeSeDibuja, materialDeBorde, materialDePieza } from '../escena/materiales';
import { colorDePaleta, colorElegido } from '../estudio/colores';
import { marcarMaterial } from '../estudio/materiales';
import { CAMBIO_VISTA_S, OPACIDAD_PAREDES, type VistaMotor, vistaQueToca } from '../motor-interior';
import { cajaDeChoqueM } from '../../catalogo/motor-propio';
import { DibujoMotorPropio } from './dibujo';
import { armarMolde, type Molde } from './molde';

/** Cuánto se ve el bloque con «Ver por dentro», en el banco o roto: lo mismo que abierto en el taller de motores. */
const OPACIDAD_ABIERTO = 0.16;
/** Sin `requestIdleCallback` (Safari): cada cuánto se trabaja y cuánto, en ms. */
const PAUSA_MS = 16;
const TRABAJO_MS = 6;
/** Con `requestIdleCallback`, lo más que se espera un rato libre. */
const ESPERA_LIBRE_MS = 100;

/** Un motor que hay que dibujar en lugar de la caja de su pieza. */
/** Lo que el dibujo usa de un motor en marcha: lo da la prueba y también la repetición. */
export type MotorEnMarcha = Pick<EstadoMotorPropio, 'pieza' | 'estado' | 'grados' | 'rpm'>;

export interface PedidoDeMotor {
  pieza: PiezaColocada & { motorPropio: MotorPropio };
  /** La malla de la pieza: su caja. Se sigue tocando con el dedo aunque no se vea. */
  malla: Mesh;
  /** El contorno de la caja, si va aparte. */
  contorno: LineSegments | null;
  donde: DondeSeDibuja;
  manejando: boolean;
}

/** Cómo va marcada la pieza. `tinte`: entera de ese color; `marco`: con las aristas de su caja. */
export interface MarcaDeMotor {
  tinte: Color | null;
  marco: Color | null;
}

/** Lo que cambia de un cuadro a otro. */
export interface CuadroDeMotores {
  camara: Camera;
  dtS: number;
  /** «Ver por dentro» o el banco. */
  abiertos: boolean;
  /** Las vistas cambian de golpe, y el humo no se mueve. */
  deGolpe: boolean;
}

interface EnMolde {
  clave: string;
  pasos: Generator<void, Molde> | null;
  molde: Molde | null;
  usan: number;
}

interface Registro extends PedidoDeMotor {
  de: EnMolde;
  dibujo: DibujoMotorPropio | null;
  marco: LineSegments | null;
  marca: MarcaDeMotor;
  grados: number;
  rpm: number;
  roto: boolean;
  vista: VistaMotor;
  fraccion: number;
  opacidad: number;
  adentro: boolean;
}

const mA = new Matrix4();
const v4 = new Vector4();

/** Cuánto del alto de la pantalla ocupa una caja. Con la cámara metida entre sus esquinas, toda. */
function altoEnPantalla(caja: Box3, mundo: Matrix4, camara: Camera): number {
  mA.multiplyMatrices(camara.projectionMatrix, camara.matrixWorldInverse).multiply(mundo);
  let [abajo, arriba, detras] = [Infinity, -Infinity, 0];
  const { min, max } = caja;
  for (let i = 0; i < 8; i++) {
    v4.set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z, 1).applyMatrix4(mA);
    if (v4.w <= 0) detras++;
    else {
      abajo = Math.min(abajo, v4.y / v4.w);
      arriba = Math.max(arriba, v4.y / v4.w);
    }
  }
  return detras === 8 ? 0 : detras > 0 ? 1 : (arriba - abajo) / 2;
}

/** Muestra o esconde un material aunque la capa de vista lo haya vestido: ella parte de como era. */
function verMaterial(m: Material, si: boolean): void {
  m.visible = si;
  const era = m.userData.sinVestir as { visible: boolean } | undefined;
  if (era) era.visible = si;
}

export class MotoresPropiosEnEscena {
  private readonly moldes = new Map<string, EnMolde>();
  private readonly registros = new Map<Mesh, Registro>();
  /** Lo que se dejó de usar en este cuadro: se suelta después de dibujar, para que lo nuevo aproveche los programas ya compilados. */
  private porSoltar: (() => void)[] = [];
  private agendado = false;

  /** `alListo`: un motor ya está en su pieza; la escena le pone su marca y su vista. */
  constructor(
    private readonly dibujar: (m: MotorPropio) => MotorDibujado,
    private readonly alListo: (uid: Uid, malla: Mesh) => void,
  ) {}

  poner(p: PedidoDeMotor): void {
    if (this.registros.has(p.malla)) return;
    const clave = JSON.stringify(p.pieza.motorPropio.config);
    let de = this.moldes.get(clave);
    if (!de) this.moldes.set(clave, (de = { clave, pasos: armarMolde(() => this.dibujar(p.pieza.motorPropio)), molde: null, usan: 0 }));
    de.usan++;
    const roto = !!p.pieza.motorPropioRoto;
    const r: Registro = { ...p, de, dibujo: null, marco: null, marca: { tinte: null, marco: null }, grados: 0, rpm: 0, roto, vista: 'cerrado', fraccion: 0, opacidad: 1, adentro: false };
    this.registros.set(p.malla, r);
    if (de.molde) this.colgar(r);
    else this.agendar();
  }

  /** Lo que cuelga de ese grupo se va a vaciar. */
  soltar(g: Group): void {
    for (const [malla, r] of this.registros) {
      let x: { parent: unknown } | null = malla;
      while (x && x !== g) x = x.parent as { parent: unknown } | null;
      if (!x) continue;
      this.registros.delete(malla);
      r.de.usan--;
      const d = r.dibujo;
      d?.grupo.removeFromParent();
      if (d) this.porSoltar.push(() => d.liberar());
    }
  }

  /** Después de dibujar el cuadro: suelta lo que ya nadie usa. */
  barrer(): void {
    for (const soltar of this.porSoltar.splice(0)) soltar();
    for (const [clave, m] of this.moldes) {
      if (m.usan > 0) continue;
      this.moldes.delete(clave);
      m.molde?.liberar();
      // Uno a medio armar: soltar el hilo lo deshace.
      m.pasos?.return(undefined as never);
    }
  }

  // — Armar en los momentos libres —

  private agendar(): void {
    if (this.agendado) return;
    this.agendado = true;
    const seguir = (quedaMs: () => number): void => {
      this.agendado = false;
      if (this.avanzar(quedaMs)) this.agendar();
    };
    const unRato = (): void => {
      const hasta = performance.now() + TRABAJO_MS;
      seguir(() => hasta - performance.now());
    };
    // Con el equipo ocupado no hay ratos libres y `timeRemaining` da 0: un paso cada medio segundo dejaba un W16 minutos como una caja.
    if (typeof requestIdleCallback === 'function') requestIdleCallback((d) => (d.didTimeout ? unRato() : seguir(() => d.timeRemaining())), { timeout: ESPERA_LIBRE_MS });
    else setTimeout(unRato, PAUSA_MS);
  }

  /** Da al menos un paso y sigue mientras quede tiempo. ¿Falta algo? */
  avanzar(quedaMs: () => number): boolean {
    for (const m of this.moldes.values()) {
      while (m.pasos) {
        try {
          const r = m.pasos.next();
          if (r.done) {
            m.pasos = null;
            m.molde = r.value;
            for (const x of this.registros.values()) if (x.de === m) this.colgar(x);
          }
        } catch {
          // No se pudo armar: se queda la caja de la pieza.
          m.pasos = null;
        }
        if (quedaMs() <= 1) return [...this.moldes.values()].some((x) => x.pasos);
      }
    }
    return false;
  }

  private colgar(r: Registro): void {
    const { pieza, malla, donde } = r;
    const d = new DibujoMotorPropio(r.de.molde!, () => materialDePieza({ donde, parte: 'motor' }));
    // La caja de choque es un poco más alta que el motor: se apoya en el fondo, y así el cigüeñal queda a la altura de su brida.
    d.grupo.position.y = (pieza.motorPropio.cajaM[1] - cajaDeChoqueM(pieza.motorPropio.cajaM)[1]) / 2;
    const elegido = colorElegido(pieza);
    if (elegido) d.colorDelBloque(colorDePaleta(elegido));
    malla.add(d.grupo);
    malla.userData.conMotorPropio = true;
    r.dibujo = d;
    r.opacidad = r.roto ? OPACIDAD_ABIERTO : 1;
    d.opacidadDelBloque(r.opacidad);
    d.poner(r.grados, r.rpm, r.roto);
    this.marcar(malla, r.marca);
    this.alListo(pieza.uid, malla);
  }

  // — Lo que pide la escena —

  lleva(malla: Mesh): boolean {
    return !!this.registros.get(malla)?.dibujo;
  }

  /** Con la pieza recién pintada: esconde su caja, y pasa su marca al motor. */
  marcar(malla: Mesh, marca: MarcaDeMotor): void {
    const r = this.registros.get(malla);
    if (!r) return;
    r.marca = marca;
    if (!r.dibujo) return;
    verMaterial(malla.material as Material, false);
    if (r.contorno) verMaterial(r.contorno.material as Material, false);
    // El casco de una marca es el de la caja: taparía el motor. Lo dicen el tinte y el marco.
    for (const h of malla.children) if (h.userData.diagnostico) h.visible = false;
    r.dibujo.tenir(marca.tinte, (m) => marcarMaterial(m, marca.tinte ? 'mate' : null));
    if (!marca.marco) {
      if (r.marco) {
        r.marco.removeFromParent();
        r.marco.geometry.dispose();
        (r.marco.material as Material).dispose();
        r.marco = null;
      }
      return;
    }
    if (!r.marco) {
      r.marco = new LineSegments(new EdgesGeometry(malla.geometry), materialDeBorde(r.donde, marca.marco));
      r.marco.raycast = () => {};
      malla.add(r.marco);
    }
    (r.marco.material as LineBasicMaterial).color.copy(marca.marco);
  }

  /** La cámara va adentro de este motor. */
  transparentar(malla: Mesh, si: boolean): void {
    const r = this.registros.get(malla);
    if (!r) return;
    r.adentro = si;
    r.dibujo?.transparentar(si, OPACIDAD_ABIERTO);
  }

  /** Cómo va cada motor de la prueba: su ángulo y si se rompió. */
  mover(estados: readonly MotorEnMarcha[]): void {
    for (const r of this.registros.values()) {
      const e = r.manejando && estados.find((x) => x.pieza === r.pieza.uid);
      if (!e) continue;
      const roto = e.estado === 'roto';
      // Roto, se queda como estaba al romperse.
      if (!(roto && r.roto) && Number.isFinite(e.grados)) {
        r.grados = e.grados;
        r.rpm = Number.isFinite(e.rpm) ? e.rpm : 0;
      }
      r.roto = roto;
      r.dibujo?.poner(r.grados, r.rpm, r.roto);
    }
  }

  /** Antes de dibujar la prueba: la vista que toca a cada motor, y su humo. */
  cuadro({ camara, dtS, abiertos, deGolpe }: CuadroDeMotores): void {
    for (const r of this.registros.values()) {
      if (!r.manejando || !r.dibujo) continue;
      r.malla.updateWorldMatrix(true, false);
      camara.updateMatrixWorld();
      r.fraccion = altoEnPantalla(r.de.molde!.caja, r.malla.matrixWorld, camara);
      r.vista = vistaQueToca(r.vista, r.fraccion, abiertos || r.roto);
      const destino = r.adentro || r.vista === 'corte' ? OPACIDAD_ABIERTO : r.vista === 'transparente' ? OPACIDAD_PAREDES : 1;
      if (r.opacidad !== destino) {
        const paso = deGolpe ? 1 : dtS / CAMBIO_VISTA_S;
        r.opacidad = Math.abs(destino - r.opacidad) <= paso ? destino : r.opacidad + Math.sign(destino - r.opacidad) * paso;
        r.dibujo.opacidadDelBloque(r.opacidad);
      }
      r.dibujo.humear(r.roto, dtS, deGolpe);
    }
  }

  /** Cómo se ve cada motor de la prueba. */
  get vistas(): { uid: Uid; vista: VistaMotor; fraccion: number; chico: true }[] {
    return [...this.registros.values()].filter((r) => r.manejando && r.dibujo).map((r) => ({ uid: r.pieza.uid, vista: r.vista, fraccion: r.fraccion, chico: true }));
  }

  /** Lo que hay ahora, para las pruebas: moldes armados, piezas que los llevan y lo que falta. */
  get cuenta(): { moldes: number; piezas: number; faltan: number } {
    return { moldes: [...this.moldes.values()].filter((m) => m.molde).length, piezas: [...this.registros.values()].filter((r) => r.dibujo).length, faltan: [...this.moldes.values()].filter((m) => m.pasos).length };
  }

  /** El molde y el dibujo de una pieza, para medirlos en las pruebas. */
  de(uid: Uid, manejando: boolean): { molde: Molde; dibujo: DibujoMotorPropio } | null {
    const r = [...this.registros.values()].find((x) => x.pieza.uid === uid && x.manejando === manejando);
    return r?.dibujo ? { molde: r.de.molde!, dibujo: r.dibujo } : null;
  }
}
