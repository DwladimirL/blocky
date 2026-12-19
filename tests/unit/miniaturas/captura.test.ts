// BL-MJ-13: la foto se dibuja fuera de pantalla con su propia cámara: la del taller no se mueve y la escena queda como estaba.
import { AmbientLight, Box3, Color, Group, Mesh, PerspectiveCamera, Scene, Vector3, type Camera, type WebGLRenderTarget } from 'three';
import { describe, expect, it } from 'vitest';
import { capturarPixeles, type RenderizadorCaptura } from '../../../src/render/captura';

function escenaDePrueba() {
  const scene = new Scene();
  const fondo = new Color('#a9cde6');
  scene.background = fondo;
  const vehiculo = new Group();
  vehiculo.add(new Mesh());
  const grilla = new Group();
  const fantasma = new Group();
  const marcadores = new Group();
  const yaOculto = new Group();
  yaOculto.visible = false;
  const luz = new AmbientLight('#ffffff', 1);
  scene.add(vehiculo, grilla, fantasma, marcadores, yaOculto, luz);
  const camaraTaller = new PerspectiveCamera(50, 1.6, 0.02, 500);
  camaraTaller.position.set(3.2, 2.6, -3.6);
  camaraTaller.lookAt(0, 0.4, 0);
  camaraTaller.updateMatrixWorld(true);
  return { scene, fondo, vehiculo, grilla, fantasma, marcadores, yaOculto, luz, camaraTaller };
}

/** Un renderizador falso: anota qué se veía al dibujar y devuelve filas numeradas (de abajo arriba, como WebGL). */
function renderizadorFalso(e: ReturnType<typeof escenaDePrueba>) {
  const visto: { camara?: Camera; fondo?: unknown; visibles?: boolean[]; destino?: WebGLRenderTarget | null } = {};
  let destino: WebGLRenderTarget | null = null;
  const r: RenderizadorCaptura = {
    render: (_s, cam) => {
      visto.camara = cam;
      visto.fondo = e.scene.background;
      visto.visibles = [e.vehiculo, e.grilla, e.fantasma, e.marcadores, e.luz].map((o) => o.visible);
      visto.destino = destino;
    },
    getRenderTarget: () => destino,
    setRenderTarget: (d) => {
      destino = d as WebGLRenderTarget | null;
    },
    readRenderTargetPixels: (_d, _x, _y, ancho, alto, buf) => {
      const b = buf as Uint8Array;
      for (let y = 0; y < alto; y++) b.fill(y, y * ancho * 4, (y + 1) * ancho * 4);
    },
  };
  return { r, visto };
}

describe('captura de la foto (BL-MJ-13)', () => {
  const caja = new Box3(new Vector3(-1, 0, -2), new Vector3(1, 1, 2));

  it('dibuja solo el vehículo y las luces, sobre el fondo pedido, en un destino de 384 × 240', () => {
    const e = escenaDePrueba();
    const { r, visto } = renderizadorFalso(e);
    const superficie = new Color('#f3f5f6');
    const foto = capturarPixeles(r, e.scene, caja, { mostrar: [e.vehiculo], fondo: superficie });
    expect(foto).not.toBeNull();
    expect([foto!.ancho, foto!.alto]).toEqual([384, 240]);
    expect(visto.visibles).toEqual([true, false, false, false, true]);
    expect(visto.fondo).toBe(superficie);
    expect(visto.destino).not.toBeNull();
    expect(visto.destino!.width).toBe(384);
    expect(visto.camara).not.toBe(e.camaraTaller);
  });

  it('la cámara del taller no se mueve y la escena queda como estaba (visibles, fondo, destino)', () => {
    const e = escenaDePrueba();
    const { r } = renderizadorFalso(e);
    const pos = e.camaraTaller.position.clone();
    const giro = e.camaraTaller.quaternion.clone();
    const matriz = e.camaraTaller.matrixWorld.clone();
    const proyeccion = e.camaraTaller.projectionMatrix.clone();
    capturarPixeles(r, e.scene, caja, { mostrar: [e.vehiculo], fondo: new Color('#ffffff') });
    expect(e.camaraTaller.position.equals(pos)).toBe(true);
    expect(e.camaraTaller.quaternion.equals(giro)).toBe(true);
    expect(e.camaraTaller.matrixWorld.equals(matriz)).toBe(true);
    expect(e.camaraTaller.projectionMatrix.equals(proyeccion)).toBe(true);
    expect([e.vehiculo, e.grilla, e.fantasma, e.marcadores, e.luz].every((o) => o.visible)).toBe(true);
    expect(e.yaOculto.visible).toBe(false);
    expect(e.scene.background).toBe(e.fondo);
    expect(r.getRenderTarget()).toBeNull();
  });

  it('si dibujar falla, devuelve null y deja todo como estaba', () => {
    const e = escenaDePrueba();
    const { r } = renderizadorFalso(e);
    r.render = () => {
      throw new Error('contexto perdido');
    };
    expect(capturarPixeles(r, e.scene, caja, { mostrar: [e.vehiculo], fondo: new Color('#ffffff') })).toBeNull();
    expect(e.grilla.visible).toBe(true);
    expect(e.scene.background).toBe(e.fondo);
    expect(r.getRenderTarget()).toBeNull();
  });

  it('da vuelta las filas (WebGL lee de abajo arriba): la fila 0 es la de arriba', () => {
    const e = escenaDePrueba();
    const { r } = renderizadorFalso(e);
    const foto = capturarPixeles(r, e.scene, caja, { mostrar: [e.vehiculo], fondo: new Color('#ffffff'), anchoPx: 4, altoPx: 3, densidad: 1 })!;
    expect(foto.pixeles[0]).toBe(2);
    expect(foto.pixeles[foto.pixeles.length - 1]).toBe(0);
  });
});
