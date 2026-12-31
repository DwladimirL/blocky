// BL-T22-ARREGLOS: armar un motor tocando (H1), «Voltear» solo cuando se pide (H2), una pieza bien puesta no vuelve a «Suelta» (H6) y «Unir aquí» dice qué resultó (H7).
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { Uid, Vec3 } from '../../../src/contratos/comunes';
import { acomodar, comoEsta, libertadDe, nombreDeReferencia, tocables, unidaEnPalabras, unirAqui, volverACumplir } from '../../../src/editor/relacionar';
import { queHaceAlJalar, sesionPara } from '../../../src/editor/mover-mecanismo';
import { referenciasDe } from '../../../src/relaciones/referencia';
import { ref } from '../relaciones/ayudas';
import { rayo } from '../relacionar/ayudas';
import { armar, def, eje, grafo, motorSuelto, ORDENES, pieza, puertaSinUnir, SUELTAS } from './ayudas';

describe('H1 · el motor se arma con cuatro «Mismo eje», en cualquier orden y con las piezas giradas', () => {
  for (const [orden, pasos] of Object.entries(ORDENES))
    for (const [como, sueltas] of Object.entries(SUELTAS))
      it(`${orden}, ${como}`, () => {
        const g = armar(motorSuelto(sueltas), pasos);
        const l = (u: Uid) => g.piezas.find((p) => p.uid === u)!.posicion;
        // Centradas a lo largo de su eje (X) y el pistón dentro de su cilindro, por encima de la biela.
        for (const u of ['m2', 'm3', 'm4']) expect(Math.abs(l(u)[0])).toBeLessThan(1e-3);
        expect(l('m2')[1]).toBeCloseTo(0.38, 3);
        expect(l('m4')[1]).toBeGreaterThan(0.44);
        expect(l('m3')[1]).toBeLessThan(l('m4')[1]);
        // Lo guardado sigue siendo «Mismo eje», y su largo queda libre.
        expect(g.relaciones!.map((r) => r.tipo)).toEqual(Array(4).fill('concentrica'));
        const u = unirAqui(g, def, 'm4');
        if (!u.ok) throw new Error(u.motivo);
        expect(u.grafo.uniones.map((x) => x.tipo).sort()).toEqual(['bisagra', 'bisagra', 'bisagra', 'corredera']);
        const s = sesionPara(u.grafo, def, 'm4', null);
        expect(['m2', 'm3', 'm4'].map((x) => queHaceAlJalar(s, u.grafo, def, x))).toEqual(['mueve', 'mueve', 'mueve']);
      });

  it('se toca a través del bloque: apuntando al cigüeñal metido adentro, sale su muñequilla', () => {
    const g = armar(motorSuelto(SUELTAS.rectas!), ORDENES['desde el cigüeñal']!.slice(0, 1));
    const m = eje(g, 'm2', 'munequilla');
    const desde: Vec3 = [m.punto.x, m.punto.y + 0.02, m.punto.z + 1];
    const r = rayo(desde, m.punto.toArray() as Vec3);
    const primera = eje(g, 'm3', 'pie');
    const alli = tocables(g, def, r, { conRedondo: primera }).map((t) => nombreDeReferencia(g, def, t.ref, t.hueco));
    expect(alli[0]).toMatch(/^Muñequilla/);
  });

  it('al empezar otra, el bulón del pistón que ya está en su cilindro también sale; sin nada pendiente, la cara de siempre', () => {
    const g = armar(motorSuelto(SUELTAS.rectas!), ORDENES['desde el cigüeñal']!.slice(0, 3));
    const m = eje(g, 'm4', 'bulon');
    const nombres = (x: typeof g) => tocables(x, def, rayo([m.punto.x, m.punto.y, m.punto.z - 1], m.punto.toArray() as Vec3)).map((t) => nombreDeReferencia(x, def, t.ref, t.hueco));
    expect(nombres(g).slice(0, 2)).toEqual([expect.stringMatching(/^Bulón/), expect.stringMatching(/^Cara de atrás · Bloque/)]);
    // La biela suelta que pasa por delante se toca ella.
    const sola = armar(motorSuelto({ ...SUELTAS.rectas!, m3: [[0, 0.45, 0.4], [0, 0, 0]] }), ORDENES['desde el pistón']!.slice(0, 1));
    const p = eje(sola, 'm4', 'bulon').punto;
    const suelta = { ...sola, piezas: sola.piezas.map((x) => (x.uid === 'm3' ? { ...x, posicion: [p.x, p.y, 0.4] as Vec3 } : x)) };
    expect(tocables(suelta, def, rayo([p.x, p.y, 1], [p.x, p.y, 0])).map((t) => nombreDeReferencia(suelta, def, t.ref, t.hueco))[0]).toMatch(/Biela$/);
    expect(nombres(armar(g, ORDENES['desde el cigüeñal']!.slice(3)))[0]).toMatch(/^Cara de atrás · Bloque/);
    expect(nombres({ ...g, relaciones: [] })[0]).toMatch(/^Cara de atrás · Bloque/);
  });

  it('el cigüeñal suelto se toca por su costado: la relación va con su eje, y queda centrado', () => {
    const g = motorSuelto(SUELTAS.giradas!);
    const costado = referenciasDe(g, def, 'm2', 'eje').find((r) => r.ref.conector === undefined)!;
    const r = acomodar(g, def, { tipo: 'concentrica', a: costado.ref, b: eje(g, 'm1', 'apoyo').ref });
    if (!r.ok) throw new Error(r.motivo);
    expect(r.relacion.a.conector).toBe('munon');
    expect(r.grafo.piezas.find((p) => p.uid === 'm2')!.posicion[0]).toBeCloseTo(0, 4);
  });
});

describe('H2 · la pieza conserva hacia dónde mira', () => {
  const g = grafo([pieza('b', 'bloque', [0, 0.25, 0]), pieza('a', 'bloque', [1, 0.3, 0.2])]);
  const giro = (x: ReturnType<typeof acomodar>) => {
    if (!x.ok) throw new Error(x.motivo);
    return x.grafo.piezas.find((p) => p.uid === 'a')!;
  };
  const arribas = { a: ref(g, 'a', 'cara', [0, 1, 0]).ref, b: ref(g, 'b', 'cara', [0, 1, 0]).ref };
  it('«Paralelas» y «A distancia» entre dos caras que miran igual no la voltean', () => {
    expect(giro(acomodar(g, def, { tipo: 'paralela', ...arribas }))).toMatchObject({ rotacion: [0, 0, 0], posicion: [1, 0.3, 0.2] });
    expect(giro(acomodar(g, def, { tipo: 'distancia', ...arribas })).rotacion).toEqual([0, 0, 0]);
  });
  it('mirando para el mismo lado están a 0°', () => expect(giro(acomodar(g, def, { tipo: 'angulo', anguloGrados: 0, ...arribas })).rotacion).toEqual([0, 0, 0]));
  it('«Pegadas» sí las enfrenta', () => {
    const p = giro(acomodar(g, def, { tipo: 'coincidente', ...arribas }));
    expect(p.posicion[1]).toBeCloseTo(0.75, 4);
  });
  it('un plano con relaciones guardadas se queda donde está al volver a cumplirlas', () => {
    const r = acomodar(g, def, { tipo: 'distancia', ...arribas });
    if (!r.ok) throw new Error(r.motivo);
    const otra = volverACumplir(r.grafo, def, r.relacion.id);
    if (!otra.ok) throw new Error(otra.motivo);
    expect(new Vector3(...otra.grafo.piezas[1]!.posicion).distanceTo(new Vector3(...r.grafo.piezas[1]!.posicion))).toBeLessThan(1e-4);
  });
});

it('H6 · otra pieza que no cierra por una décima no la vuelve «Suelta»', () => {
  let g = armar(motorSuelto(SUELTAS.rectas!), ORDENES['desde el cigüeñal']!.slice(0, 1));
  const lado = (u: Uid) => ref(g, u, 'cara', [1, 0, 0]).ref;
  const ajuste = acomodar(g, def, { tipo: 'distancia', distanciaM: 0.02, a: lado('m2'), b: lado('m1') });
  if (!ajuste.ok) throw new Error(ajuste.motivo);
  g = ajuste.grafo;
  const sola = libertadDe(g, def, 'm2');
  expect(sola).toMatchObject({ avances: 0 });
  g = armar(g, [['m3', 'pie', 'm2', 'munequilla']]);
  // Las posiciones se guardan redondeadas: la biela queda a una fracción de décima, y aun así cumple.
  g = { ...g, piezas: g.piezas.map((p) => (p.uid === 'm3' ? { ...p, posicion: [p.posicion[0], p.posicion[1] + 0.00004, p.posicion[2] + 0.00003], rotacion: [p.rotacion[0], 0.003, 0.003] } : p)) };
  expect(libertadDe(g, def, 'm2').total).toBeLessThanOrEqual(sola.total);
  expect(comoEsta(g, def, 'm2').texto).not.toMatch(/Suelta/);
});

describe('H7 · «Unir aquí» dice qué resultó', () => {
  it('todas las que ya están en su sitio, en un solo toque', () => {
    const u = unirAqui(armar(motorSuelto(SUELTAS.rectas!), ORDENES['desde el cigüeñal']!), def, 'm4');
    if (!u.ok) throw new Error(u.motivo);
    const dicho = unidaEnPalabras(u.grafo, def, u.piezas);
    expect(dicho).toMatch(/Pistón de motor: unida, se desliza\./);
    expect(dicho).toMatch(/Biela: unida, gira\./);
    expect(dicho).toMatch(/Cigüeñal: unida, gira\./);
    // Una unión de hoy no es «de antes»: lo que se mueve sale vivo.
    expect(u.grafo.uniones.filter((x) => x.tipo !== 'fija').every((x) => x.viva)).toBe(true);
  });
  const pegar = (g: ReturnType<typeof grafo>, a: Uid, da: Vec3, b: Uid, db: Vec3) => {
    const r = acomodar(g, def, { tipo: 'coincidente', a: ref(g, a, 'cara', da).ref, b: ref(g, b, 'cara', db).ref });
    if (!r.ok) throw new Error(r.motivo);
    const u = unirAqui(r.grafo, def, a);
    if (!u.ok) throw new Error(u.motivo);
    return unidaEnPalabras(u.grafo, def, u.piezas);
  };
  it('dos bloques: «Unida, fija»', () => expect(pegar(grafo([pieza('b', 'bloque', [0, 0.25, 0]), pieza('a', 'bloque', [0.1, 0.9, 0])]), 'a', [0, -1, 0], 'b', [0, 1, 0])).toMatch(/^Unida, fija\. Con /));
  it('la puerta en la salida de la bisagra: «Unida, gira»', () => expect(pegar(puertaSinUnir([0.3, 1, 0]), 'p', [0, -1, 0], 'h', [0, 1, 0])).toMatch(/^Unida, gira\. Con /));
  it('la puerta en el lado quieto: dice cuál gira', () => {
    const g = puertaSinUnir([0.6, 0.6, 0]);
    expect(pegar({ ...g, uniones: [], piezas: g.piezas.filter((p) => p.uid !== 'b') }, 'p', [-1, 0, 0], 'h', [1, 0, 0])).toMatch(/fija\..* Toca el lado quieto de .*: lo que gira es su cara de arriba\./);
  });
});
