// Taller de motores (F21) · «Manejar»: el ensayo general (shader warm-up). Lo que la tarjeta de video ve por primera vez a media vuelta lo prepara ahí mismo, y el cuadro se atora: compila el programa del
// material y sube la geometría del tramo. Mientras carga se dibuja todo una vez, lo escondido también, en un punto de la pantalla; después nada es nuevo.
import * as THREE from 'three';

/** Lo más que se espera a que la tarjeta termine de compilar: si tarda más, ya lo hará sola. */
const ESPERA_MS = 12000;

/** Destapa todo lo que cuelga de ahí, y hace que se dibuje aunque quede fuera de cuadro o esté vacío. Devuelve cómo dejarlo igual que estaba. */
export function destapar(raiz: THREE.Object3D): () => void {
  const vuelve: (() => void)[] = [];
  const vistas = new Set<THREE.BufferGeometry>();
  raiz.traverse((o) => {
    const { visible, frustumCulled } = o;
    o.visible = true;
    o.frustumCulled = false;
    let cuantas = -1;
    if (o instanceof THREE.InstancedMesh && o.count === 0) o.count = 1 + (cuantas = 0);
    vuelve.push(() => {
      o.visible = visible;
      o.frustumCulled = frustumCulled;
      if (cuantas === 0) (o as THREE.InstancedMesh).count = 0;
    });
    const g = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
    if (!g || vistas.has(g)) return;
    vistas.add(g);
    const { start, count } = g.drawRange;
    if (count === 0) {
      g.setDrawRange(start, 3);
      vuelve.push(() => g.setDrawRange(start, 0));
    }
    if (g instanceof THREE.InstancedBufferGeometry && g.instanceCount === 0) {
      g.instanceCount = 1;
      vuelve.push(() => (g.instanceCount = 0));
    }
  });
  return () => vuelve.forEach((f) => f());
}

/**
 * Para las sombras, todo lo macizo comparte un solo material de profundidad, que cambia de programa según lo que dibuje en ese momento: suelto o repetido, de qué lado, con textura o sin ella. Cuál toca primero
 * depende de qué haya cerca, así que aquí van todas las mezclas que tiene esa escena, una detrás de otra. Se cuelga de la escena mientras dura el ensayo.
 */
export function mezclasDeSombra(raiz: THREE.Object3D): THREE.Group {
  const lados = new Map<string, { side: THREE.Side; map: THREE.Texture | null }>();
  let tenidas = false;
  raiz.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || !o.castShadow) return;
    tenidas ||= o instanceof THREE.InstancedMesh && o.instanceColor !== null;
    for (const m of [o.material].flat() as THREE.MeshStandardMaterial[]) if (!(m.alphaTest > 0)) lados.set(`${m.shadowSide ?? m.side}${!!m.map}`, { side: m.shadowSide ?? m.side, map: m.map ?? null });
  });
  const grupo = new THREE.Group();
  const forma = new THREE.PlaneGeometry(1e-3, 1e-3);
  for (const { side, map } of lados.values()) {
    const nada = new THREE.ShaderMaterial({ side, vertexShader: 'void main(){ gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); }', fragmentShader: 'void main(){ gl_FragColor = vec4( 0.0 ); }' });
    (nada as unknown as { map: THREE.Texture | null }).map = map;
    // Solo al pasar de suelto a repetido, y al revés, se fija qué programa toca: por eso van intercalados.
    for (const como of tenidas ? [0, 1, 2] : [0, 1]) {
      const o = como ? new THREE.InstancedMesh(forma, nada, 1) : new THREE.Mesh(forma, nada);
      if (como === 2) (o as THREE.InstancedMesh).setColorAt(0, new THREE.Color());
      o.castShadow = true;
      grupo.add(o);
    }
  }
  return grupo;
}

/** Pide todos los programas de una vez, que la tarjeta los compila a la par, y espera sin trabar la página. `a`: a dónde se va a dibujar, que también cambia el programa. */
export async function compilar(r: THREE.WebGLRenderer, escena: THREE.Object3D, camara: THREE.Camera, a: THREE.WebGLRenderTarget | null): Promise<void> {
  const antes = r.getRenderTarget();
  r.setRenderTarget(a);
  const ya = r.compileAsync(escena, camara).catch(() => undefined);
  r.setRenderTarget(antes);
  await Promise.race([ya, new Promise((f) => setTimeout(f, ESPERA_MS))]);
}
