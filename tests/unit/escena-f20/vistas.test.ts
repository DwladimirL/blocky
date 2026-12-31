// BL-T20-ESCENA: poses de paso (D-195), capa de «Ver» con corte (D-189, D-190) y material único (D-191), con la escena de verdad sin GPU. Que nada cambie de aspecto lo
// comprueba `tests/e2e/escena-f20.cjs`, píxel a píxel.
import { type Group, type LineSegments, type Material, type Mesh, type Object3D, Plane, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { Uid } from '../../../src/contratos/comunes';
import { CARRO_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { type CapaVista, Escena, type ModoVista, type PiezaDibujada, type PosesTaller } from '../../../src/render/escena';
import { gruposSoldados } from '../../../src/vehiculo/soldadura';
import { carroChico, carroGrande, def, lienzoFalso } from '../giro-armado/ayudas';
import { UIDS } from '../motor-chico/ayudas';

vi.mock('three', async (original) => {
  const { RendererFalso } = await import('../giro-armado/renderer-falso');
  return { ...(await original<typeof import('three')>()), WebGLRenderer: RendererFalso };
});

interface Dentro {
  mallas: Map<Uid, Mesh>;
  contornosTaller: Map<Uid, LineSegments>;
  soldadurasTaller: { uids: Uid[]; linea: LineSegments; resto: LineSegments | null; trozos: { linea: LineSegments }[] }[];
  grupoTaller: Group;
  cables: Group;
  interiorTaller: object | null;
  renderer: { localClippingEnabled?: boolean };
  sinVistas<T>(hacer: () => T): T;
  repintar(uid: Uid): void;
}
const dentro = (e: Escena) => e as unknown as Dentro;

/** Cuatro bloques en fila sobre X (los dos del medio, soldados), un motor con su batería y su cable. */
function fila(): GrafoVehiculo {
  const b = (uid: string, x: number) => ({ uid, tipo: 'bloque', posicion: [x, 0.25, 0] as [number, number, number], rotacion: [0, 0, 0] as [number, number, number], enGrilla: true });
  const g = structuredClone(CARRO_EJEMPLO);
  return {
    ...g,
    piezas: [b('a', 0), { ...b('b', 0.5), soldadura: 's1' }, { ...b('c', 1), soldadura: 's1' }, b('d', 1.5)],
    uniones: [
      { uid: 'u1', tipo: 'fija', a: { pieza: 'a', punto: 'x+' }, b: { pieza: 'b', punto: 'x-' } },
      { uid: 'u2', tipo: 'fija', a: { pieza: 'b', punto: 'x+' }, b: { pieza: 'c', punto: 'x-' } },
      { uid: 'u3', tipo: 'fija', a: { pieza: 'c', punto: 'x+' }, b: { pieza: 'd', punto: 'x-' } },
    ],
    cables: [{ uid: 'k', desde: 'a', hasta: 'd' }] as GrafoVehiculo['cables'],
  };
}

function taller(g = fila(), buscar: typeof def = def): Escena {
  const e = new Escena(lienzoFalso());
  e.construirTaller(g, buscar, {});
  return e;
}
const a = (x: number, y: number, z: number, giro: [number, number, number, number] = [0, 0, 0, 1]) => ({ posicion: [x, y, z] as [number, number, number], giro });
const pose = (...p: [Uid, ReturnType<typeof a>][]): PosesTaller => new Map(p);
const en = (e: Escena, uid: Uid) => dentro(e).mallas.get(uid)!.position.toArray();
/** Todo lo que se dibuja del taller: dónde, si se ve y con qué material. */
function retrato(e: Escena): unknown[] {
  const r: unknown[] = [];
  const ver = (o: Object3D) => {
    const m = (o as Mesh).material as Material | undefined;
    r.push([o.name, o.visible, o.layers.mask, o.position.toArray(), o.quaternion.toArray(), o.scale.toArray(), m && [m.transparent, m.opacity, m.depthWrite, m.visible, m.clippingPlanes?.length ?? 0], [...((o as Mesh).geometry?.getAttribute('position')?.array ?? [])].slice(0, 60)]);
    o.children.forEach(ver);
  };
  ver(dentro(e).grupoTaller);
  ver(dentro(e).cables);
  return JSON.parse(JSON.stringify(r)) as unknown[];
}

describe('poses de paso del taller', () => {
  it('mueve la malla, su contorno y el cable, y al soltar todo queda como estaba', () => {
    const e = taller();
    const antes = retrato(e);
    const c = e.tomarPosesTaller({ id: 'explotar' })!;
    expect(c.poner(pose(['a', a(-1, 2, 0)], ['no-existe', a(0, 0, 0)]))).toBe(true);
    expect(en(e, 'a')).toEqual([-1, 2, 0]);
    expect(en(e, 'd')).toEqual([1.5, 0.25, 0]);
    expect(dentro(e).contornosTaller.get('a')!.position.toArray()).toEqual([-1, 2, 0]);
    const cable = (dentro(e).cables.children[0] as LineSegments).geometry.getAttribute('position');
    expect([cable.getX(0), cable.getY(0)]).toEqual([-1, 2]);
    expect(e.centroPieza('a', new Vector3())!.toArray()).toEqual([-1, 2, 0]);
    // Sin ella en el mapa siguiente, vuelve.
    c.poner(pose(['d', a(3, 0.25, 0)]));
    expect(en(e, 'a')).toEqual([0, 0.25, 0]);
    c.soltar();
    expect(retrato(e)).toEqual(antes);
    expect(c.vigente).toBe(false);
    expect(c.poner(pose(['a', a(5, 5, 5)]))).toBe(false);
    expect(en(e, 'a')).toEqual([0, 0.25, 0]);
  });

  it('una soldadura que va junta mueve su contorno; si se separa, cada parte lleva el suyo', () => {
    const e = taller();
    expect([...gruposSoldados(fila()).values()].map((x) => [...x].sort())).toEqual([['b', 'c']]);
    const [s] = dentro(e).soldadurasTaller;
    const c = e.tomarPosesTaller({ id: 'mover-mecanismo' })!;
    c.poner(pose(['b', a(0.5, 1.25, 0)], ['c', a(1, 1.25, 0)]));
    expect(s!.linea.visible).toBe(true);
    expect(s!.linea.position.y).toBeCloseTo(1, 6);
    expect(s!.trozos).toHaveLength(0);
    c.poner(pose(['b', a(0.5, 1.25, 0)]));
    expect(s!.linea.visible).toBe(false);
    expect(s!.trozos).toHaveLength(2);
    const lineas = s!.trozos.map((t) => t.linea);
    c.poner(pose(['b', a(0.5, 1.5, 0)]));
    // Al arrastrar no se rehacen: solo se mueven.
    expect(s!.trozos.map((t) => t.linea)).toEqual(lineas);
    expect(lineas[0]!.position.y).toBeCloseTo(1.25, 6);
    c.soltar();
    expect(s!.linea.visible).toBe(true);
    expect(lineas[0]!.parent).toBeNull();
  });

  it('mover poses no vuelve a contar los botones; rehacer el taller, sí', () => {
    const g = carroGrande();
    let consultas = 0;
    const e = taller(g, (tipo) => (consultas++, def(tipo)));
    e.verBotones();
    const c = e.tomarPosesTaller({ id: 'mover-mecanismo' })!;
    c.poner(new Map());
    consultas = 0;
    for (let k = 1; k <= 20; k++) c.poner(new Map(g.piezas.map((p) => [p.uid, a(p.posicion[0], p.posicion[1] + k * 0.01, p.posicion[2])])));
    expect(consultas).toBeLessThan(20 * g.piezas.length * 2);
  });

  it('un solo dueño: tomarlas cierra las del otro, con sus piezas en su sitio', () => {
    const e = taller();
    const avisos: string[] = [];
    const uno = e.tomarPosesTaller({ id: 'mover-mecanismo', alCerrar: (m) => avisos.push(`${m} ${en(e, 'a')[1]}`) })!;
    uno.poner(pose(['a', a(0, 3, 0)]));
    const dos = e.tomarPosesTaller({ id: 'explotar' })!;
    expect(avisos).toEqual(['otro-dueno 0.25']);
    expect([uno.vigente, dos.vigente, e.duenoDePoses]).toEqual([false, true, 'explotar']);
    uno.soltar();
    expect(dos.vigente).toBe(true);
  });

  it('elegir otra pieza las conserva; cambiar el vehículo o probar las cierra', () => {
    const e = taller();
    const avisos: string[] = [];
    const tomar = () => e.tomarPosesTaller({ id: 'mover-mecanismo', alCerrar: (m) => avisos.push(m) })!;
    let c = tomar();
    c.poner(pose(['a', a(0, 3, 0)]));
    e.construirTaller(fila(), def, { seleccion: ['a'] });
    expect([c.vigente, en(e, 'a')[1]]).toEqual([true, 3]);
    const otro = fila();
    otro.piezas[3]!.posicion = [1.5, 0.75, 0];
    e.construirTaller(otro, def, {});
    expect([c.vigente, en(e, 'a')[1], ...avisos]).toEqual([false, 0.25, 'vehiculo']);
    c = tomar();
    c.poner(pose(['a', a(0, 3, 0)]));
    e.entrarManejo(otro, def, () => 0);
    expect([c.vigente, avisos.at(-1), e.tomarPosesTaller({ id: 'explotar' })]).toEqual([false, 'prueba', null]);
    e.salirManejo();
    expect(en(e, 'a')[1]).toBe(0.25);
  });

  it('una pose sin números válidos se rechaza entera', () => {
    const e = taller();
    const c = e.tomarPosesTaller({ id: 'mover-mecanismo' })!;
    expect(c.poner(pose(['a', a(0, 3, 0)], ['b', a(Number.NaN, 0, 0)]))).toBe(false);
    expect(c.poner(pose(['a', a(0, 3, 0, [0, 0, 0, 0])]))).toBe(false);
    expect(en(e, 'a')).toEqual([0, 0.25, 0]);
  });

  it('con el motor en corte, mover el pistón deja el corte; mover el bloque lo cierra hasta soltarlo', () => {
    const e = taller(carroChico());
    e.fijarCorteTaller(true);
    const antes = retrato(e);
    expect(dentro(e).interiorTaller).not.toBeNull();
    const c = e.tomarPosesTaller({ id: 'mover-mecanismo' })!;
    c.poner(pose([`a${UIDS.piston}`, a(0, 2, 0)]));
    expect(dentro(e).interiorTaller).not.toBeNull();
    c.poner(pose([`a${UIDS.bloque}`, a(0, 2, 0)]));
    expect(dentro(e).interiorTaller).toBeNull();
    c.soltar();
    expect(dentro(e).interiorTaller).not.toBeNull();
    expect(retrato(e).length).toBe(antes.length);
    e.fijarCorteTaller(false);
    expect(retrato(e)).toEqual(retrato(taller(carroChico())));
  });
});

describe('capa de «Ver»', () => {
  const capa = (modos: Record<Uid, ModoVista>, corte: CapaVista['corte'] = null, alAplicar?: CapaVista['alAplicar']): CapaVista => ({ modoDe: (u) => modos[u] ?? 'normal', corte, alAplicar });
  /** Un toque a lo largo de X, desde afuera, a la altura de los bloques: pasa por a, b, c y d. */
  function tocar(e: Escena, desdeX = -5) {
    const rayo = (e as unknown as { raycaster: { set(o: Vector3, d: Vector3): void; setFromCamera: unknown } }).raycaster;
    rayo.setFromCamera = () => rayo.set(new Vector3(desdeX, 0.3, 0.1), new Vector3(Math.sign(-desdeX), 0, 0));
    dentro(e).grupoTaller.updateMatrixWorld(true);
    return e.raycastPiezas(0, 0);
  }
  const material = (e: Escena, uid: Uid) => dentro(e).mallas.get(uid)!.material as Material;

  it('sin capa, el rayo toca lo más cercano; ponerla y quitarla deja todo como estaba', () => {
    const e = taller();
    const antes = retrato(e);
    expect(tocar(e)!.pieza).toBe('a');
    e.registrarCapaVista(capa({ a: 'oculta', b: 'transparente', c: 'lineas' }, { plano: new Plane(new Vector3(1, 0, 0), 0) }));
    expect(retrato(e)).not.toEqual(antes);
    e.registrarCapaVista(null);
    expect(retrato(e)).toEqual(antes);
    expect(dentro(e).renderer.localClippingEnabled).toBe(false);
  });

  it('cada modo se dibuja como dice VerYCorte.md, también tras elegir y repintar', () => {
    const e = taller();
    const modos: Record<Uid, ModoVista> = { a: 'transparente', b: 'oculta', d: 'lineas' };
    e.registrarCapaVista(capa(modos));
    expect(material(e, 'a')).toMatchObject({ transparent: true, opacity: 0.17, depthWrite: false });
    expect((dentro(e).contornosTaller.get('a')!.material as Material).opacity).toBe(0.5);
    expect(dentro(e).mallas.get('b')!.visible).toBe(false);
    expect([material(e, 'd').visible, dentro(e).contornosTaller.get('d')!.visible]).toEqual([false, true]);
    expect([material(e, 'c').transparent, material(e, 'c').visible]).toEqual([false, true]);
    e.construirTaller(fila(), def, { seleccion: ['a'] });
    expect(material(e, 'a').opacity).toBe(0.42);
    e.pintarCapa(new Map([['a', { color: (material(e, 'a') as Material & { color: never }).color, grueso: true, insignia: false, rayado: true }]]));
    expect(material(e, 'a')).toMatchObject({ transparent: true, opacity: 0.42 });
    e.pintarCapa(null);
    modos.a = 'normal';
    e.refrescarVista();
    expect(material(e, 'a')).toMatchObject({ transparent: false, opacity: 1, depthWrite: true });
  });

  it('«Sin bordes» quita el contorno de lo macizo, suelto o soldado; lo que va en líneas lo conserva', () => {
    const e = taller();
    e.registrarCapaVista({ modoDe: (uid) => (uid === 'd' ? 'lineas' : 'normal'), sinBordes: true, corte: null });
    const { contornosTaller, soldadurasTaller } = dentro(e);
    expect([contornosTaller.get('a')!.visible, contornosTaller.get('d')!.visible, soldadurasTaller[0]!.linea.visible]).toEqual([false, true, false]);
    e.registrarCapaVista(null);
    expect([contornosTaller.get('a')!.visible, soldadurasTaller[0]!.linea.visible]).toEqual([true, true]);
  });

  it('el toque pasa lo oculto y lo transparente hasta lo macizo; si no hay, es lo transparente', () => {
    const e = taller();
    const modos: Record<Uid, ModoVista> = { a: 'oculta', b: 'transparente' };
    e.registrarCapaVista(capa(modos));
    expect(tocar(e)!.pieza).toBe('c');
    expect(e.piezaBajo(0, 0)).toBe('c');
    Object.assign(modos, { c: 'lineas', d: 'oculta' });
    expect(tocar(e)!.pieza).toBe('b');
    modos.b = modos.c = 'oculta';
    expect(tocar(e)).toBeNull();
  });

  it('el corte: lo quitado no se toca, la tapa es de su pieza y «entera» no se corta', () => {
    const e = taller();
    // Queda lo que está de x = 0,6 en adelante: el plano parte a «b» (0,25 a 0,75).
    const corte: NonNullable<CapaVista['corte']> = { plano: new Plane(new Vector3(1, 0, 0), -0.6) };
    e.registrarCapaVista(capa({}, corte));
    expect(dentro(e).renderer.localClippingEnabled).toBe(true);
    expect(material(e, 'a').clippingPlanes).toEqual([corte.plano]);
    const t = tocar(e)!;
    expect(t.pieza).toBe('b');
    expect(t.punto.x).toBeCloseTo(0.6, 6);
    expect(t.normal.toArray()).toEqual([-1, -0, -0]);
    // Desde el otro lado se llega por lo que quedó.
    expect(tocar(e, 5)!.pieza).toBe('d');
    corte.entera = (u) => u === 'a';
    e.refrescarVista();
    expect(tocar(e)!.pieza).toBe('a');
    expect(material(e, 'a').clippingPlanes).toBeNull();
  });

  it('le da a la capa las mallas ya vestidas, al rehacer y al volver; vacía al probar y al quitarla. La foto sale entera', () => {
    const e = taller();
    const dadas: (readonly PiezaDibujada[])[] = [];
    const c = capa({ a: 'oculta' }, { plano: new Plane(new Vector3(1, 0, 0), 0), entera: (u) => u === 'd' }, (p) => dadas.push(p));
    e.registrarCapaVista(c);
    expect(dadas.at(-1)!.map((p) => [p.uid, p.modo, p.cortada])).toEqual([['a', 'oculta', true], ['b', 'normal', true], ['c', 'normal', true], ['d', 'normal', false]]);
    e.construirTaller(fila(), def, {});
    expect(dadas.at(-1)![0]!.malla).toBe(dentro(e).mallas.get('a'));
    dentro(e).sinVistas(() => expect(dentro(e).mallas.get('a')!.visible).toBe(true));
    expect(dentro(e).mallas.get('a')!.visible).toBe(false);
    e.entrarManejo(fila(), def, () => 0);
    expect(dadas.at(-1)).toEqual([]);
    e.salirManejo();
    expect(dadas.at(-1)).toHaveLength(4);
    e.registrarCapaVista(null);
    expect(dadas.at(-1)).toEqual([]);
  });
});
