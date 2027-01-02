// Taller de motores (F21) · «Manejar»: lo que cuelga del espejo: un pistón chico con su biela, en un hilo. Se mueve como cuelga de verdad (`pendulo.ts`).
import * as THREE from 'three';
import { HILO_M, Pendulo } from '../pendulo';
import { V3, armador, extruir, fundirPorMaterial, tubo } from './formas';
import type { Materiales } from './cabina';

const ABAJO = new THREE.Vector3(0, -1, 0);

export class Colgante {
  readonly grupo = new THREE.Group();
  private readonly pieza = new THREE.Group();
  private readonly pendulo = new Pendulo();
  private readonly q = new THREE.Quaternion();
  private readonly d = new THREE.Vector3();

  constructor(M: Materiales) {
    const { pieza } = this;
    const { pon } = armador(pieza);
    // Todo cuelga hacia abajo del nudo, que está en el origen. La biela va arriba, con el hilo por su ojo, y el pistón abajo, de cabeza.
    const ojo = -HILO_M + 0.02;
    pon(tubo([V3(0.0006, 0, 0), V3(-0.0004, ojo * 0.5, 0.0005), V3(0.0004, ojo + 0.0045, 0)], 0.0007, 10, 5), M.hilo);
    pon(new THREE.TorusGeometry(0.0052, 0.0017, 8, 22), M.aluOscuro).position.y = ojo;
    const biela = new THREE.Shape();
    biela.moveTo(-0.0032, 0.0);
    biela.lineTo(0.0032, 0.0);
    biela.lineTo(0.0022, -0.019);
    biela.lineTo(-0.0022, -0.019);
    biela.closePath();
    pon(extruir(biela, 0.0018, 0.0004, 1), M.aluOscuro).position.y = ojo - 0.0055;
    const y = ojo - 0.0235;
    // La falda, con su hueco para el perno; las tres ranuras de los anillos; y la corona, apenas abombada.
    const perfil = [[0.0085, 0.0075], [0.0098, 0.0072], [0.0098, -0.0015], [0.0092, -0.0017], [0.0092, -0.0026], [0.0099, -0.0028], [0.0099, -0.0038], [0.0092, -0.004], [0.0092, -0.0049], [0.0099, -0.0051], [0.0099, -0.0061], [0.0092, -0.0063], [0.0092, -0.007], [0.0099, -0.0072], [0.0099, -0.0092], [0.0093, -0.0098], [0.005, -0.0101], [0.0001, -0.0103]] as const;
    pon(new THREE.LatheGeometry(perfil.map(([r, h]) => new THREE.Vector2(r, h)), 26), M.aluminio).position.y = y;
    pon(new THREE.CylinderGeometry(0.0026, 0.0026, 0.0201, 12).rotateX(Math.PI / 2), M.aluOscuro).position.y = y + 0.003;
    fundirPorMaterial(pieza);
    this.grupo.add(pieza);
  }

  cuadro(dt: number, q: Parameters<Pendulo['avanzar']>[1], cuanto: number): void {
    const { pendulo: p, pieza } = this;
    if (cuanto > 0) p.avanzar(dt, q);
    else p.quieto();
    pieza.quaternion.setFromUnitVectors(ABAJO, this.d.set(...p.en)).multiply(this.q.setFromAxisAngle(ABAJO, 0.7 + p.tuerce));
  }
}
