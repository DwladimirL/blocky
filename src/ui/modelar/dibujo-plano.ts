// Modelar de F11 (BL-VR-9): el dibujo del modo Plano de la Cuchilla en la escena del taller: el plano de corte (un cuadro translúcido con borde), la flecha
// del lado que se quita, y los puntos y la línea que se trazan en la vista exacta (con el cursor del teclado). Lee la geometría ya calculada en
// `corte-plano.ts` (m, marco del vehículo); los colores salen de los tokens (`src/estilo/tokens.css`). No toca el grafo.
import { BufferGeometry, Color, ConeGeometry, DoubleSide, Float32BufferAttribute, Group, Line, LineBasicMaterial, LineLoop, Mesh, MeshBasicMaterial, Quaternion, SphereGeometry, Vector3, type Scene } from 'three';
import type { Vec3 } from '../../contratos/comunes';
import type { DibujoPlanoM } from './corte-plano';

function token(nombre: string, respaldo: string): Color {
  try {
    const v = typeof document !== 'undefined' ? getComputedStyle(document.documentElement).getPropertyValue(nombre).trim() : '';
    return new Color(v || respaldo);
  } catch {
    return new Color(respaldo);
  }
}

/** Lo que se dibuja: el plano (o null), los puntos fijados de la línea y el cursor del teclado (m, marco del vehículo). */
export interface EstadoDibujoPlano {
  plano: DibujoPlanoM | null;
  puntos: Vec3[];
  cursor: Vec3 | null;
}

export class DibujoPlano {
  private readonly grupo = new Group();

  constructor(private readonly escena: { scene: Scene }) {
    this.grupo.name = 'bl-corte-plano';
    this.grupo.renderOrder = 20;
    escena.scene.add(this.grupo);
  }

  private vaciar(): void {
    for (const h of [...this.grupo.children]) {
      this.grupo.remove(h);
      h.traverse((o) => {
        const m = o as Mesh;
        m.geometry?.dispose?.();
        (m.material as { dispose?: () => void } | undefined)?.dispose?.();
      });
    }
  }

  mostrar(e: EstadoDibujoPlano | null): void {
    this.vaciar();
    if (!e) return;
    const corte = token('--ghost-invalid', '#d04040');
    const acento = token('--accent', '#1f6feb');
    if (e.plano) {
      const [a, b, c, d] = e.plano.esquinas;
      const g = new BufferGeometry();
      g.setAttribute('position', new Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3));
      const cara = new Mesh(g, new MeshBasicMaterial({ color: corte, transparent: true, opacity: 0.18, side: DoubleSide, depthWrite: false }));
      const borde = new LineLoop(new BufferGeometry().setAttribute('position', new Float32BufferAttribute([...a, ...b, ...c, ...d], 3)), new LineBasicMaterial({ color: corte, depthTest: false, transparent: true }));
      const { desde, hasta } = e.plano.flecha;
      const v0 = new Vector3(...desde);
      const v1 = new Vector3(...hasta);
      const dir = v1.clone().sub(v0);
      const largo = dir.length();
      const tallo = new Line(new BufferGeometry().setAttribute('position', new Float32BufferAttribute([...desde, ...hasta], 3)), new LineBasicMaterial({ color: corte, depthTest: false, transparent: true }));
      const punta = new Mesh(new ConeGeometry(Math.max(0.01, largo * 0.12), Math.max(0.02, largo * 0.3), 16), new MeshBasicMaterial({ color: corte, depthTest: false, transparent: true }));
      punta.position.copy(v1);
      if (largo > 1e-9) punta.quaternion.copy(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), dir.normalize()));
      for (const o of [cara, borde, tallo, punta]) (o.renderOrder = 20), this.grupo.add(o);
    }
    const bola = (p: Vec3, color: Color, r: number) => {
      const m = new Mesh(new SphereGeometry(r, 12, 8), new MeshBasicMaterial({ color, depthTest: false, transparent: true }));
      m.position.set(...p);
      m.renderOrder = 21;
      this.grupo.add(m);
    };
    for (const p of e.puntos) bola(p, acento, 0.02);
    if (e.puntos.length === 2) {
      const l = new Line(new BufferGeometry().setAttribute('position', new Float32BufferAttribute([...e.puntos[0]!, ...e.puntos[1]!], 3)), new LineBasicMaterial({ color: acento, depthTest: false, transparent: true }));
      l.renderOrder = 21;
      this.grupo.add(l);
    }
    if (e.cursor) bola(e.cursor, corte, 0.015);
  }

  limpiar(): void {
    this.vaciar();
  }
}
