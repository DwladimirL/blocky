// `src/render/escena/` · el dibujo del plano X = 0 del modo espejo.
import { BufferGeometry, CanvasTexture, Color, DoubleSide, Float32BufferAttribute, Group, Line, LineDashedMaterial, Mesh, MeshBasicMaterial, PlaneGeometry, Sprite, SpriteMaterial, Box3 } from 'three';

/** Margen del plano del espejo alrededor del vehículo, en m. */
export const MARGEN_PLANO_ESPEJO_M = 0.3;

/**
 * El dibujo del plano X = 0 del modo espejo (BL-P8 `Simetria.md`, `.bl-plano-espejo`): una franja del color del eje X al 16 % y su borde discontinuo
 * (6 · 4), del tamaño del vehículo más un margen (sin vehículo, 2 × 1,5 m sobre el suelo), y el rótulo «X = 0» arriba. Puro salvo el rótulo, que
 * necesita un lienzo (sin `document` no se pone).
 */
export function dibujoPlanoEspejo(caja: Box3 | null, color: Color): Group {
  const g = new Group();
  g.name = 'bl-plano-espejo';
  const yMin = 0;
  const yMax = caja ? Math.max(caja.max.y + MARGEN_PLANO_ESPEJO_M, 0.5) : 1.5;
  const zMin = caja ? caja.min.z - MARGEN_PLANO_ESPEJO_M : -1;
  const zMax = caja ? caja.max.z + MARGEN_PLANO_ESPEJO_M : 1;
  const alto = yMax - yMin;
  const largo = zMax - zMin;
  const franja = new Mesh(new PlaneGeometry(largo, alto), new MeshBasicMaterial({ color, transparent: true, opacity: 0.16, side: DoubleSide, depthWrite: false }));
  franja.name = 'bl-plano-espejo-franja';
  // El plano de la geometría es XY: se gira para que quede en YZ (perpendicular al eje X).
  franja.rotation.y = Math.PI / 2;
  franja.position.set(0, (yMin + yMax) / 2, (zMin + zMax) / 2);
  franja.renderOrder = 2;
  const esquinas = [
    [0, yMin, zMin],
    [0, yMax, zMin],
    [0, yMax, zMax],
    [0, yMin, zMax],
    [0, yMin, zMin],
  ];
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(esquinas.flat(), 3));
  const borde = new Line(geo, new LineDashedMaterial({ color, dashSize: 0.06, gapSize: 0.04 }));
  borde.computeLineDistances();
  borde.name = 'bl-plano-espejo-borde';
  g.add(franja, borde);
  if (typeof document !== 'undefined') {
    const lienzo = document.createElement('canvas');
    lienzo.width = 128;
    lienzo.height = 48;
    const ctx = lienzo.getContext('2d');
    if (ctx) {
      ctx.fillStyle = `#${color.getHexString()}`;
      ctx.font = '600 28px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('X = 0', 64, 24);
      const rotulo = new Sprite(new SpriteMaterial({ map: new CanvasTexture(lienzo), depthTest: false, transparent: true }));
      rotulo.scale.set(0.4, 0.15, 1);
      rotulo.position.set(0, yMax + 0.1, zMax);
      rotulo.name = 'bl-plano-espejo-rotulo';
      g.add(rotulo);
    }
  }
  return g;
}
