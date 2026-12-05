// Nodo `render-escena` (F6, D-47; contrato visual `BancoMotor.md`, «Motor animado»): el motor de cilindros dibujado en corte en el banco.
// La carcasa queda en contorno; por cilindro, el pistón (`--piece-structure`), la biela (`--piece-mechanism`) y el cigüeñal (`--piece-wheel`) con el muñón en `--accent`.
// Las poses salen de `posesMotor` (cinemática de `cifrasBielaManivela`, D-47) y la fase de `fasesCiclo`: la chispa (punto `--accent`) o, si el motor detona, una estrella
// dentada en `--diag-cerca` (leve) o `--diag-pasado` (fuerte) en el cilindro que está en su explosión. La parte pura (`disposicionCorte`) se prueba en Node.
import { BoxGeometry, Color, CylinderGeometry, Group, Mesh, MeshBasicMaterial, OctahedronGeometry, SphereGeometry, Vector3 } from 'three';
import type { ConfiguracionMotorCilindros, PoseCilindro } from '../contratos/catalogo';
import { cilindrosQueEntran } from '../catalogo/motor/calculo';
import { fasesCiclo, type FaseCiclo } from '../catalogo/motor/ayudas-pantalla';
import { posesMotor } from '../catalogo/motor/poses';
import { mecanicaPorDefecto } from '../contratos/catalogo';
import { recortarMecanica, relacionBiela } from '../catalogo/motor/mecanica';

/** Lo que se ve de los cilindros que no se eligieron con «Un cilindro» (`BancoMotor.md`: 32 %). */
export const OPACIDAD_NO_ELEGIDO = 0.32;
/** Lo que se ve de la carcasa: casi nada, para ver adentro (el contorno de la pieza sigue). */
export const OPACIDAD_CARCASA = 0.12;
/** Medio lado de la pieza motor (0,5 m): el corte cabe adentro. */
const MEDIO_LADO_M = 0.25;

export interface CilindroCorte {
  indice: number;
  /** Dónde va su eje a lo largo del cigüeñal (Z de la pieza), en m. */
  z: number;
  /** Ángulo de su bancada alrededor del cigüeñal, en grados (0 = hacia arriba). */
  bancadaGrados: number;
  /** Manivela y biela ya escaladas para que el corte quepa en la pieza, en m. */
  manivelaM: number;
  bielaM: number;
  /** Radio del pistón, en m (escalado igual). */
  radioPistonM: number;
}

export interface DisposicionCorte {
  cilindros: CilindroCorte[];
  /** Escala aplicada a las medidas reales (1 si caben tal cual). */
  escala: number;
  /** Alto del cigüeñal en la pieza (Y), en m. */
  ejeY: number;
}

/** Cómo se acomoda el motor en corte dentro de su pieza: un cilindro por cada uno que entra, a lo largo del cigüeñal y en su bancada. Pura. */
export function disposicionCorte(config: ConfiguracionMotorCilindros): DisposicionCorte {
  const cilindros = cilindrosQueEntran(config);
  const { mecanica } = recortarMecanica(config.mecanica ?? mecanicaPorDefecto({ cilindros }), cilindros);
  const posiciones = cilindros.map((c) => c.posicionMm / 1000);
  const medio = posiciones.length ? (Math.min(...posiciones) + Math.max(...posiciones)) / 2 : 0;
  const largo = posiciones.length ? Math.max(...posiciones) - Math.min(...posiciones) : 0;
  const alto = Math.max(0.01, ...cilindros.map((c) => c.carreraMm / 2000 + (relacionBiela(mecanica.largoBielaMm, c.carreraMm) * c.carreraMm) / 1000 + 0.03));
  const ejeY = -0.08;
  const escala = Math.min(1, largo > 0 ? (2 * MEDIO_LADO_M * 0.85) / largo : 1, (MEDIO_LADO_M - ejeY) * 0.95 / alto);
  return {
    escala,
    ejeY,
    cilindros: cilindros.map((c, i) => ({
      indice: i,
      z: (posiciones[i]! - medio) * escala,
      bancadaGrados: c.anguloBancadaGrados,
      manivelaM: (c.carreraMm / 2000) * escala,
      bielaM: ((relacionBiela(mecanica.largoBielaMm, c.carreraMm) * c.carreraMm) / 1000) * escala,
      radioPistonM: (c.diametroMm / 2000) * escala,
    })),
  };
}

/** Dónde quedan el muñón y el bulón de un cilindro en su plano (x a un lado, y por el eje del cilindro), con la pose de `posesMotor`. Pura. */
export function puntosCilindro(c: CilindroCorte, pose: PoseCilindro, escala: number): { munon: [number, number]; bulon: [number, number] } {
  const t = (pose.anguloCiguenalGrados * Math.PI) / 180;
  const munon: [number, number] = [c.manivelaM * Math.sin(t), c.manivelaM * Math.cos(t)];
  // El bulón está sobre el eje del cilindro, a (r + L) − lo que bajó el pistón del eje del cigüeñal.
  const bulon: [number, number] = [0, c.manivelaM + c.bielaM - pose.pistonM * escala];
  return { munon, bulon };
}

export type SeccionCorte = 'cilindro' | 'bancada' | 'todo';

export interface EstadoCorte {
  /** Ángulo del cigüeñal que se dibuja, 0 a 720° (dos vueltas: el ciclo). */
  anguloGrados: number;
  seccion: SeccionCorte;
  cilindro: number;
  detonacion: 'ninguna' | 'leve' | 'fuerte';
}

export interface ColoresCorte {
  piston: Color;
  biela: Color;
  ciguenal: Color;
  munon: Color;
  chispa: Color;
  detonaLeve: Color;
  detonaFuerte: Color;
}

interface PartesCilindro {
  grupo: Group;
  manivela: Mesh;
  munon: Mesh;
  biela: Mesh;
  piston: Mesh;
  chispa: Mesh;
  estrella: Mesh;
  materiales: MeshBasicMaterial[];
}

const ARRIBA = new Vector3(0, 1, 0);

/** El motor en corte: un `Group` para colgar de la malla del motor en la prueba. `actualizar` lo mueve cada cuadro sin crear geometría. */
export class MotorCorte {
  readonly grupo = new Group();
  private readonly partes: PartesCilindro[] = [];
  private readonly disposicion: DisposicionCorte;
  private readonly materialEstrella: MeshBasicMaterial;

  constructor(
    private readonly config: ConfiguracionMotorCilindros,
    private readonly colores: ColoresCorte,
  ) {
    this.disposicion = disposicionCorte(config);
    this.grupo.userData.motorCorte = true;
    this.materialEstrella = new MeshBasicMaterial({ color: colores.detonaLeve, transparent: true, depthTest: false });
    for (const c of this.disposicion.cilindros) this.partes.push(this.armarCilindro(c));
  }

  private armarCilindro(c: CilindroCorte): PartesCilindro {
    const mat = (color: Color) => new MeshBasicMaterial({ color, transparent: true, opacity: 1, depthTest: false });
    const materiales = [mat(this.colores.ciguenal), mat(this.colores.munon), mat(this.colores.biela), mat(this.colores.piston), mat(this.colores.chispa)];
    const g = new Group();
    g.position.set(0, this.disposicion.ejeY, c.z);
    g.rotation.z = (-c.bancadaGrados * Math.PI) / 180;
    // El brazo del cigüeñal: un disco con el eje a lo largo de Z.
    const manivela = new Mesh(new CylinderGeometry(c.manivelaM * 1.35, c.manivelaM * 1.35, 0.018, 20), materiales[0]);
    manivela.rotation.x = Math.PI / 2;
    const munon = new Mesh(new CylinderGeometry(c.manivelaM * 0.32, c.manivelaM * 0.32, 0.03, 12), materiales[1]);
    munon.rotation.x = Math.PI / 2;
    const biela = new Mesh(new BoxGeometry(0.012, 1, 0.012), materiales[2]);
    const piston = new Mesh(new CylinderGeometry(c.radioPistonM, c.radioPistonM, c.radioPistonM * 0.9, 18), materiales[3]);
    const chispa = new Mesh(new SphereGeometry(0.012, 8, 6), materiales[4]);
    const estrella = new Mesh(new OctahedronGeometry(0.028, 0), this.materialEstrella);
    g.add(manivela, munon, biela, piston, chispa, estrella);
    for (const m of [manivela, munon, biela, piston, chispa, estrella]) m.renderOrder = 15;
    this.grupo.add(g);
    return { grupo: g, manivela, munon, biela, piston, chispa, estrella, materiales };
  }

  /** Mueve pistones, bielas y muñones al ángulo pedido; la sección elegida a pleno y las demás al 32 %; chispa o estrella en el cilindro que explota. */
  actualizar(e: EstadoCorte): void {
    const poses = posesMotor(this.config, e.anguloGrados);
    const fases: FaseCiclo[] = fasesCiclo(this.config, e.anguloGrados);
    const elegido = this.disposicion.cilindros[e.cilindro];
    this.materialEstrella.color.copy(e.detonacion === 'fuerte' ? this.colores.detonaFuerte : this.colores.detonaLeve);
    for (const p of this.partes) {
      const i = this.partes.indexOf(p);
      const c = this.disposicion.cilindros[i]!;
      const pose = poses[i];
      if (!pose) continue;
      const { munon, bulon } = puntosCilindro(c, pose, this.disposicion.escala);
      p.munon.position.set(munon[0], munon[1], 0.012);
      const a = new Vector3(munon[0], munon[1], 0.02);
      const b = new Vector3(bulon[0], bulon[1], 0.02);
      const largo = a.distanceTo(b);
      p.biela.position.copy(a).add(b).multiplyScalar(0.5);
      p.biela.scale.set(1, Math.max(0.001, largo), 1);
      p.biela.quaternion.setFromUnitVectors(ARRIBA, b.clone().sub(a).normalize());
      p.piston.position.set(0, bulon[1] + c.radioPistonM * 0.3, 0);
      const arriba = c.manivelaM + c.bielaM + c.radioPistonM * 0.9;
      // La chispa salta al empezar la explosión (cerca del punto muerto superior); la estrella la reemplaza si el motor detona.
      const explota = fases[i] === 'explosion' && pose.anguloCiguenalGrados < 60;
      p.chispa.visible = explota && e.detonacion === 'ninguna';
      p.estrella.visible = explota && e.detonacion !== 'ninguna';
      p.chispa.position.set(0, arriba, 0);
      p.estrella.position.set(0, arriba, 0);
      const visible =
        e.seccion === 'todo' || (e.seccion === 'cilindro' && i === e.cilindro) || (e.seccion === 'bancada' && elegido !== undefined && c.bancadaGrados === elegido.bancadaGrados);
      for (const m of p.materiales) m.opacity = visible ? 1 : OPACIDAD_NO_ELEGIDO;
    }
  }

  liberar(): void {
    this.grupo.traverse((o) => {
      const m = o as Mesh;
      if (m.isMesh) {
        m.geometry.dispose();
        const mat = m.material as MeshBasicMaterial;
        if (mat !== this.materialEstrella) mat.dispose();
      }
    });
    this.materialEstrella.dispose();
    this.grupo.removeFromParent();
  }
}
