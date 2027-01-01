// BL-T24-DIBUJO (D-158, D-209, D-210): el motor propio en la escena de verdad, sin GPU: baja a pedido, cuelga de su pieza, gira con sus grados y se suelta entero.
import { type Group, InstancedMesh, type LineSegments, type Material, type Mesh, type MeshToonMaterial, type Object3D } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { PIEZA_MOTOR_PROPIO } from '../../../src/catalogo/motor-propio';
import type { Uid } from '../../../src/contratos/comunes';
import { CARRO_EJEMPLO } from '../../../src/contratos/ejemplos';
import { CARRO_MOTOR_PROPIO_EJEMPLO, ESTADO_EN_MARCHA_EJEMPLO, ESTADO_ROTO_EJEMPLO, MOTORES_PROPIOS_EJEMPLO, UID_MOTOR_PROPIO_EJEMPLO as M1 } from '../../../src/contratos/ejemplos/motor-propio';
import type { MotorPropio } from '../../../src/contratos/motor-propio';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { Escena } from '../../../src/render/escena';
import type { MotoresPropiosEnEscena } from '../../../src/render/motor-propio/en-escena';
import { def as deF13, lienzoFalso } from '../giro-armado/ayudas';
import { bultoDe, conEstilos } from './ayudas';

vi.mock('three', async (original) => {
  const { RendererFalso } = await import('../giro-armado/renderer-falso');
  return { ...(await original<typeof import('three')>()), WebGLRenderer: RendererFalso };
});

const def = (tipo: string) => (tipo === PIEZA_MOTOR_PROPIO.id ? PIEZA_MOTOR_PROPIO : deF13(tipo));

interface Dentro {
  mallas: Map<Uid, Mesh>;
  piezasManejo: Map<Uid, { malla: Mesh; contorno: LineSegments }>;
  contornosTaller: Map<Uid, LineSegments>;
  grupoTaller: Group;
  motoresPropios: MotoresPropiosEnEscena | null;
  ponerTransparente(uid: Uid, si: boolean): void;
  marcasDiag: Map<Uid, unknown>;
  repintar(uid: Uid): void;
}
const dentro = (e: Escena) => e as unknown as Dentro;
/** La escena se crea sin documento, como en las demás pruebas; el motor suelto sí pide los colores de la página. */
function escena(): Escena {
  vi.unstubAllGlobals();
  const e = new Escena(lienzoFalso());
  conEstilos();
  return e;
}

/** Espera a que el trozo baje y todos los motores estén armados. */
async function listos(e: Escena): Promise<MotoresPropiosEnEscena> {
  await vi.waitFor(() => expect(dentro(e).motoresPropios).not.toBeNull(), { timeout: 15000 });
  const m = dentro(e).motoresPropios!;
  while (m.avanzar(() => Infinity));
  return m;
}
const con = (...motores: [Uid, MotorPropio, object?][]): GrafoVehiculo => ({
  ...structuredClone(CARRO_EJEMPLO),
  uniones: [],
  cables: [],
  piezas: motores.map(([uid, motorPropio, mas], i) => ({ uid, tipo: PIEZA_MOTOR_PROPIO.id, posicion: [i * 2, 1, 0], rotacion: [0, 0, 0], enGrilla: false, motorPropio, ...mas })),
});
const { v8, rotativo } = MOTORES_PROPIOS_EJEMPLO;
const grupoDe = (malla: Mesh): Object3D | undefined => malla.children.find((o) => o.name === 'bl-motor-propio');

describe('en el taller', () => {
  it('sin motor propio no baja ni crea nada', async () => {
    const e = escena();
    e.construirTaller(CARRO_EJEMPLO, def, {});
    e.entrarManejo(CARRO_EJEMPLO, def, () => 0);
    e.dibujar();
    e.moverMotoresPropios([ESTADO_EN_MARCHA_EJEMPLO]);
    await new Promise((r) => setTimeout(r, 30));
    expect(dentro(e).motoresPropios).toBeNull();
    expect(e.vistasDeMotores).toEqual([]);
  });

  it('se ve la caja mientras tanto; después, el motor apoyado en el fondo de su caja, y se sigue tocando igual', async () => {
    const e = escena();
    e.construirTaller(CARRO_MOTOR_PROPIO_EJEMPLO, def, {});
    const malla = dentro(e).mallas.get(M1)!;
    expect((malla.material as Material).visible).toBe(true);
    const m = await listos(e);
    expect(m.cuenta).toEqual({ moldes: 1, piezas: 1, faltan: 0 });
    expect((malla.material as Material).visible).toBe(false);
    expect((dentro(e).contornosTaller.get(M1)!.material as Material).visible).toBe(false);
    malla.geometry.computeBoundingBox();
    const suelo = malla.geometry.boundingBox!.min.y + malla.position.y;
    expect(Math.abs(bultoDe(grupoDe(malla)!).caja.min.y - suelo)).toBeLessThan(0.03);
    e.camaraTaller.position.set(malla.position.x, malla.position.y + 3, malla.position.z + 0.01);
    e.camaraTaller.lookAt(malla.position);
    e.camaraTaller.updateMatrixWorld();
    expect(e.raycastPiezas(640, 400)?.pieza).toBe(M1);
  });

  it('elegido lleva el marco y no se tiñe; señalado para quitar, se tiñe entero; en transparente y oculto responde como las demás', async () => {
    const e = escena();
    e.construirTaller(con(['a', v8]), def, { seleccion: ['a'] });
    await listos(e);
    const malla = () => dentro(e).mallas.get('a')!;
    const mat = () => (grupoDe(malla())!.children[0] as Mesh).material as MeshToonMaterial;
    const marcos = () => malla().children.filter((o) => (o as LineSegments).isLineSegments).length;
    expect(marcos()).toBe(1);
    expect(mat().color.getHex()).toBe(0xffffff);
    e.construirTaller(con(['a', v8]), def, { aQuitar: 'a' });
    expect(mat().color.getHex()).not.toBe(0xffffff);
    e.construirTaller(con(['a', v8]), def, {});
    expect(marcos()).toBe(0);
    let modo: 'normal' | 'transparente' | 'oculta' = 'transparente';
    e.registrarCapaVista({ modoDe: () => modo } as never);
    expect(mat().opacity).toBeLessThan(0.5);
    expect((malla().material as Material).visible).toBe(false);
    modo = 'oculta';
    e.refrescarVista();
    expect(malla().visible).toBe(false);
    e.registrarCapaVista(null);
    expect(malla().visible).toBe(true);
    expect(mat().opacity).toBe(1);
    expect((malla().material as Material).visible).toBe(false);
  });

  it('el mismo motor dos veces comparte las formas, y uno espejado se refleja con su pieza', async () => {
    const e = escena();
    e.construirTaller(con(['a', v8], ['b', structuredClone(v8), { espejada: true }], ['c', rotativo]), def, {});
    const m = await listos(e);
    expect(m.cuenta).toEqual({ moldes: 2, piezas: 3, faltan: 0 });
    const [a, b] = ['a', 'b'].map((u) => grupoDe(dentro(e).mallas.get(u)!)!) as [Object3D, Object3D];
    a.children.forEach((o, i) => expect((o as Mesh).geometry).toBe((b.children[i] as Mesh).geometry));
    const [x, y] = [bultoDe(a), bultoDe(b)];
    expect(b.matrixWorld.determinant()).toBeLessThan(0);
    expect(x.centro.x).toBeCloseTo(-(y.centro.x - 2), 5);
  });

  it('roto desde antes: en pedazos y con el bloque abierto, sin humo', async () => {
    const e = escena();
    e.construirTaller(con(['a', v8], ['b', v8, { motorPropioRoto: { causa: '<b>x</b>' } }]), def, {});
    const m = await listos(e);
    const [sano, roto] = [m.de('a', false)!.dibujo, m.de('b', false)!.dibujo];
    expect(bultoDe(roto.grupo).reparto.y - bultoDe(sano.grupo).reparto.y).not.toBeCloseTo(0, 4);
    expect(((roto.grupo.children.at(-1) as Mesh).material as Material).opacity).toBe(0.16);
    e.dibujar();
    expect(roto.humeando).toBe(false);
  });

  it('poner y quitar 50 veces no deja formas ni materiales vivos', async () => {
    const e = escena();
    e.construirTaller(con(['a', rotativo]), def, {});
    const m = await listos(e);
    e.construirTaller(con(), def, {});
    e.dibujar();
    const vivos = new Set<object>();
    let vistos = 0;
    for (let i = 0; i < 50; i++) {
      e.construirTaller(con(['a', i % 2 ? v8 : rotativo]), def, { seleccion: i % 3 ? ['a'] : [] });
      while (m.avanzar(() => Infinity));
      dentro(e).grupoTaller.traverse((o) => {
        const x = o as Mesh;
        for (const y of [x.geometry, x.material as Material, ...(x instanceof InstancedMesh ? [x] : [])]) {
          if (!y || vivos.has(y)) continue;
          vistos++;
          vivos.add(y);
          (y as Material).addEventListener('dispose', () => vivos.delete(y));
        }
      });
      e.dibujar();
      e.construirTaller(con(), def, {});
      e.dibujar();
      expect(m.cuenta).toEqual({ moldes: 0, piezas: 0, faltan: 0 });
    }
    expect(vistos).toBeGreaterThan(50 * 8);
    expect(vivos.size).toBe(0);
  });

  it('H1 de la revisión en vivo: sin ratos libres, al vencer la espera trabaja un rato y no da un solo paso', async () => {
    const e = escena();
    const espera: IdleRequestCallback[] = [];
    vi.stubGlobal('requestIdleCallback', (f: IdleRequestCallback) => espera.push(f));
    e.construirTaller(con([M1, v8]), def, {});
    await vi.waitFor(() => expect(espera.length).toBe(1), { timeout: 15000 });
    const quedan: number[] = [];
    vi.spyOn(dentro(e).motoresPropios!, 'avanzar').mockImplementation((quedaMs) => quedan.push(quedaMs()) < 2);
    espera.shift()!({ didTimeout: true, timeRemaining: () => 0 });
    espera.shift()!({ didTimeout: false, timeRemaining: () => 40 });
    expect(quedan[0]).toBeGreaterThan(1);
    expect(quedan[1]).toBe(40);
  });

  it('quitarlo a medio armar lo deshace', async () => {
    const e = escena();
    e.construirTaller(con(['a', rotativo]), def, {});
    const m = await listos(e);
    e.construirTaller(con(['a', v8]), def, {});
    m.avanzar(() => 0);
    expect(m.cuenta.faltan).toBe(1);
    e.construirTaller(con(), def, {});
    e.dibujar();
    expect(m.cuenta).toEqual({ moldes: 0, piezas: 0, faltan: 0 });
  });

  it('uno que no se puede armar se queda con su caja, y los demás se arman', async () => {
    const e = escena();
    e.construirTaller(con(['a', rotativo]), def, {});
    const m = await listos(e);
    vi.stubGlobal('getComputedStyle', () => {
      throw new Error('no');
    });
    e.construirTaller(con(['a', rotativo], ['b', v8]), def, {});
    while (m.avanzar(() => Infinity));
    expect(m.cuenta).toEqual({ moldes: 1, piezas: 1, faltan: 0 });
    expect((dentro(e).mallas.get('b')!.material as Material).visible).toBe(true);
  });
});

describe('al manejar', () => {
  async function manejando(grafo = CARRO_MOTOR_PROPIO_EJEMPLO) {
    const e = escena();
    e.construirTaller(grafo, def, {});
    e.entrarManejo(grafo, def, () => 0);
    e.sinTransiciones = true;
    const m = await listos(e);
    return { e, m, d: () => m.de(M1, true)!.dibujo };
  }
  const gira = (grados: number) => [{ ...ESTADO_EN_MARCHA_EJEMPLO, pieza: M1, grados }];

  it('sigue los grados, no el tiempo; el del taller se queda quieto', async () => {
    const { e, m, d } = await manejando();
    const quieto = bultoDe(m.de(M1, false)!.dibujo.grupo);
    const cero = bultoDe(d().grupo);
    for (let i = 0; i < 20; i++) e.dibujar();
    expect(bultoDe(d().grupo).reparto.distanceTo(cero.reparto)).toBe(0);
    e.moverMotoresPropios(gira(1e6 + 130));
    const a = bultoDe(d().grupo);
    expect(a.reparto.distanceTo(cero.reparto)).toBeGreaterThan(1e-5);
    // 720° después, todo está en el mismo sitio.
    e.moverMotoresPropios(gira(1e6 + 850));
    expect(bultoDe(d().grupo).reparto.distanceTo(a.reparto)).toBeLessThan(1e-6);
    expect(bultoDe(m.de(M1, false)!.dibujo.grupo)).toEqual(quieto);
  });

  it('cerrado de lejos, transparente de cerca y abierto con «Ver por dentro»; hay cámara «Motor»', async () => {
    const { e, d } = await manejando();
    const centro = dentro(e).piezasManejo.get(M1)!.malla.position;
    const mirar = (lejos: number) => {
      e.camaraManejo.position.set(centro.x + lejos, centro.y, centro.z);
      e.camaraManejo.lookAt(centro);
      e.dibujar();
      return [e.vistasDeMotores[0]!.vista, ((d().grupo.children.at(-1) as Mesh).material as Material).opacity];
    };
    expect(mirar(12)).toEqual(['cerrado', 1]);
    expect(mirar(1)).toEqual(['transparente', 0.22]);
    e.verPorDentro = true;
    expect(mirar(12)).toEqual(['corte', 0.16]);
    e.verPorDentro = false;
    expect(mirar(12)).toEqual(['cerrado', 1]);
    expect(e.vistasDeMotores[0]).toMatchObject({ uid: M1, chico: true });
    expect(e.listaCamaras.map((c) => c.nombre)).toContain('Motor');
  });

  it('«Ver por dentro» se acerca con la cámara «Motor» y al cerrarlo vuelve a la de antes; una elegida a mano se queda', async () => {
    const { e } = await manejando();
    const camara = () => e.listaCamaras[e.indiceCamara]!.nombre;
    const antes = camara();
    expect(antes).not.toBe('Motor');
    e.alternarVerPorDentro();
    expect([e.verPorDentro, camara()]).toEqual([true, 'Motor']);
    e.alternarVerPorDentro();
    expect([e.verPorDentro, camara()]).toEqual([false, antes]);
    while (camara() !== 'Motor') e.siguienteCamara();
    e.alternarVerPorDentro();
    e.alternarVerPorDentro();
    expect(camara()).toBe('Motor');
  });

  it('roto: en pedazos, quieto y con humo; sano otra vez, entero', async () => {
    const { e, d } = await manejando();
    e.moverMotoresPropios(gira(90));
    const sano = bultoDe(d().grupo);
    const romper = (grados: number) => e.moverMotoresPropios([{ ...ESTADO_ROTO_EJEMPLO, pieza: M1, grados }]);
    romper(90);
    const roto = bultoDe(d().grupo);
    expect(roto.reparto.distanceTo(sano.reparto)).toBeGreaterThan(1e-4);
    romper(200);
    expect(bultoDe(d().grupo)).toEqual(roto);
    e.dibujar();
    expect(d().humeando).toBe(true);
    e.moverMotoresPropios(gira(90));
    e.dibujar();
    expect(d().humeando).toBe(false);
    expect(bultoDe(d().grupo).reparto.distanceTo(sano.reparto)).toBeLessThan(1e-9);
  });

  it('separado del vehículo va con su cuerpo nuevo, y volver al taller suelta el de la prueba', async () => {
    const { e, m } = await manejando();
    e.moverPiezaACuerpo(M1, 7);
    const malla = dentro(e).piezasManejo.get(M1)!.malla;
    e.moverCuerpo(7, malla.position.clone().set(0, 50, 0), malla.quaternion.clone());
    expect(bultoDe(grupoDe(malla)!).centro.y).toBeGreaterThan(49);
    e.salirManejo();
    e.dibujar();
    expect(m.cuenta).toEqual({ moldes: 1, piezas: 1, faltan: 0 });
  });

  it('con la cámara adentro se ve casi invisible, y vuelve', async () => {
    const { e, d } = await manejando();
    const mat = () => (d().grupo.children[0] as Mesh).material as Material;
    dentro(e).ponerTransparente(M1, true);
    expect(mat().opacity).toBe(0.16);
    dentro(e).ponerTransparente(M1, false);
    expect([mat().opacity, mat().transparent, mat().depthWrite]).toEqual([1, false, true]);
  });

  it('una marca del diagnóstico lo tiñe y le pone marco, y al quitarla vuelve a sus colores', async () => {
    const { e, d } = await manejando();
    const mat = () => (d().grupo.children[0] as Mesh).material as MeshToonMaterial;
    dentro(e).marcasDiag.set(M1, { uid: M1, nivel: 'rojo', uso: null, causante: false });
    dentro(e).repintar(M1);
    expect(mat().color.getHex()).not.toBe(0xffffff);
    dentro(e).marcasDiag.clear();
    dentro(e).repintar(M1);
    expect(mat().color.getHex()).toBe(0xffffff);
  });
});
