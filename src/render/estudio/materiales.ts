// Nodo `materiales-estudio` (F20, D-191): los materiales de estudio del taller (PBR). Quien los pide es `src/render/escena/materiales.ts`; aquí está cómo son.
import { Color, DoubleSide, LineBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, type Side } from 'three';
import { ACABADOS_ESTUDIO, type AcabadoDibujado } from './colores';

/** Cómo va lo elegido: el tinte y cuánto brilla por su cuenta, para que se lea también a contraluz. */
export const TINTE_ELEGIDA = 0.9;
const BRILLO_ELEGIDA = 0.22;
const OPACIDAD_BORDE = 0.85;

/** `elegida`: con el tinte de acento. `mate`: una marca (diagnóstico, esfuerzo, no cabe); sin reflejos, para que su color se lea igual en cualquier pieza. */
export type Marcada = 'elegida' | 'mate' | null;

const MARCADAS = { elegida: { metalness: 0.1, roughness: 0.5 }, mate: { metalness: 0, roughness: 0.6 } } as const;

/**
 * El entorno de estudio ya da la luz de todos lados: estos materiales no suman la del cielo y el suelo del mundo, que sigue encendida para lo que no es de estudio (botones, motor en corte,
 * cintas, vistas previas).
 */
function soloEntorno(m: MeshStandardMaterial): void {
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_begin>', '#include <lights_fragment_begin>\n#if defined( RE_IndirectDiffuse )\n\tirradiance = vec3( 0.0 );\n#endif');
  };
  m.customProgramCacheKey = () => 'bl-estudio';
}

export interface PedidoEstudio {
  acabado: AcabadoDibujado;
  /** Sin él, el color va por vértice. */
  color?: Color;
  marcada?: Marcada;
  side?: Side;
}

/** Un material nuevo de estudio; quien lo pide lo libera. Los de un mismo acabado comparten programa. */
export function materialDeEstudio({ acabado, color, marcada = null, side }: PedidoEstudio): MeshStandardMaterial {
  const a = ACABADOS_ESTUDIO[acabado];
  const m = a.clearcoat ? new MeshPhysicalMaterial({ clearcoat: a.clearcoat, clearcoatRoughness: 0.3 }) : new MeshStandardMaterial();
  m.metalness = a.metalness;
  m.roughness = a.roughness;
  if (color) m.color.copy(color);
  else m.vertexColors = true;
  if (a.opacidad !== undefined) {
    m.transparent = true;
    m.opacity = a.opacidad;
    m.depthWrite = false;
  }
  if (side !== undefined) m.side = side;
  // Los bordes van justo sobre las caras: las caras ceden.
  m.polygonOffset = true;
  m.polygonOffsetFactor = 1;
  m.polygonOffsetUnits = 1;
  soloEntorno(m);
  m.userData.estudio = { metalness: m.metalness, roughness: m.roughness, marcada };
  marcarMaterial(m, marcada);
  return m;
}

/** Pone o quita la marca de un material de estudio, con el color que lleva ahora. Uno de otra clase queda como está. */
export function marcarMaterial(m: { userData: Record<string, unknown> }, marcada: Marcada): void {
  const era = m.userData.estudio as { metalness: number; roughness: number } | undefined;
  if (!era) return;
  const s = m as MeshStandardMaterial;
  const { metalness, roughness } = marcada ? MARCADAS[marcada] : era;
  s.metalness = metalness;
  s.roughness = roughness;
  if (marcada) s.emissive.copy(s.color).multiplyScalar(BRILLO_ELEGIDA);
  else s.emissive.setScalar(0);
}

export const bordeDeEstudio = (color: Color): LineBasicMaterial => new LineBasicMaterial({ color, transparent: true, opacity: OPACIDAD_BORDE, toneMapped: false });

/** Uno de cada clase que se usa en el taller, para tener sus programas listos. */
export const muestrasDeEstudio = (): MeshStandardMaterial[] =>
  [materialDeEstudio({ acabado: 'metal', color: new Color() }), materialDeEstudio({ acabado: 'pintura', color: new Color() }), materialDeEstudio({ acabado: 'vidrio', color: new Color() })].concat(
    (['metal', 'pintura'] as const).map((acabado) => materialDeEstudio({ acabado })),
    [materialDeEstudio({ acabado: 'plastico', side: DoubleSide })],
  );
