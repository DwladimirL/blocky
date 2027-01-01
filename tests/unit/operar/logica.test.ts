// BL-T23-OPERAR: girar, repetir y vaciar del lado del editor (`src/editor/malla/{girar,repetir,vaciar}.ts` y `src/editor/repetir-piezas.ts`), sin pantalla.
import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import { grafoVacio, type GrafoVehiculo, type PiezaColocada } from '../../../src/contratos/vehiculo';
import type { Vec3 } from '../../../src/contratos/comunes';
import { volumenMallaMm3, type MallaPieza } from '../../../src/contratos/malla';
import { problemaDePaso } from '../../../src/contratos/pasos';
import type { PlanoCara, Rasgo } from '../../../src/contratos/rasgos';
import { carasPlanas } from '../../../src/catalogo/malla/rasgos';
import { dibujosDe, piezaConDibujos } from '../../../src/editor/dibujo/cambio';
import { acotarVuelta, ejesDeGiro, empezarGirar, enElEje, grafoConGiradaNueva, moverPuntoPerfil, pasoDeGirar, piezaGirada, type EstadoGirar } from '../../../src/editor/malla/girar';
import { cabenRasgos, cambiarRepetir, empezarRepetirRasgo, pasoDeRepetir, piezaConRasgoRepetido, saltar, type EstadoRepetir } from '../../../src/editor/malla/repetir';
import { carasPorLado, empezarVaciar, pasoDeVaciar, piezaVaciada, ponerPared, tocarCara } from '../../../src/editor/malla/vaciar';
import { avisoRepetirPiezas, cabenPiezas, empezarRepetirPiezas, repetirPiezas } from '../../../src/editor/repetir-piezas';
import { convexosDeMalla, mallaConConvexos } from '../../../src/vehiculo/colliders-malla';
import { def } from '../hojas-f11/comun';

const bloque = (uid = 'b1', posicion: Vec3 = [0, 0.25, 0], otro: Partial<PiezaColocada> = {}): PiezaColocada => ({ uid, tipo: 'bloque', posicion, rotacion: [0, 0, 0], enGrilla: true, ...otro });
const D = def('bloque')!;
/** La cara de adelante del Bloque de 0,5 m. */
const FRENTE: PlanoCara = { origenMm: [0, 0, 250], normal: [0, 0, 1], ejeU: [1, 0, 0] };
const CARA = [[[-250, -250], [250, -250], [250, 250], [-250, 250]]] as [number, number][][];
const rect = (id: string, x: number, y: number, anchoMm: number, altoMm: number): Omit<Rasgo, 'hondoMm'> => ({ id, plano: FRENTE, centroMm: [x, y], giroGrados: 0, forma: { tipo: 'rectangulo', anchoMm, altoMm } });
const hoyo = (id: string, x: number, y: number, radioMm: number): Rasgo => ({ id, plano: FRENTE, centroMm: [x, y], giroGrados: 0, forma: { tipo: 'circulo', radioMm }, hondoMm: 40 });
const conDibujos = (p: PiezaColocada, ...lista: Rasgo[]) => {
  const r = piezaConDibujos(p, D, lista);
  if (!r.ok) throw new Error(r.motivo);
  return r.pieza;
};
const bien = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error((r as unknown as { motivo: string }).motivo);
  return r as Extract<T, { ok: true }>;
};
const cerca = (v: number, esperado: number, pct = 2) => expect(Math.abs(v / esperado - 1) * 100).toBeLessThan(pct);

beforeAll(() => RAPIER.init());

describe('girar un perfil', () => {
  const empezar = (p = bloque(), r = rect('r1', -100, 0, 100, 60), destino?: 'nueva') => bien(empezarGirar(p, r, CARA, destino));

  it('parte del lado del dibujo que da al centro de la cara y ofrece otros ejes, sin repetir y sin cruzar el perfil', () => {
    const { estado, ejes } = empezar();
    expect(estado.eje.id).toMatch(/^dibujo-/);
    expect([estado.eje.a[0], estado.eje.b[0]]).toEqual([-50, -50]);
    expect(ejes.length).toBeGreaterThan(5);
    for (const e of ejes) for (const lado of [1, -1]) if (estado.perfilMm.some((q) => enElEje(e, q).radioMm * lado > 0.5)) expect(estado.perfilMm.every((q) => enElEje(e, q).radioMm * lado > -0.5)).toBe(true);
    // Un círculo no tiene lados rectos: sus ejes son los de la cara.
    expect(ejesDeGiro(empezar(bloque(), { ...rect('r1', 120, 0, 1, 1), forma: { tipo: 'circulo', radioMm: 40 } }).estado.perfilMm, CARA)[0]!.id).toBe('medio-v');
  });

  it('una pieza de fábrica pasa a ser lo girado, con el volumen de un cilindro (±2 %); una moldeada lo suma', () => {
    const { estado } = empezar();
    expect(estado.queda).toBe('sola');
    const r = bien(piezaGirada(bloque(), D, { ...estado, grados: 360 }));
    cerca(volumenMallaMm3(r.pieza.malla!), Math.PI * 100 ** 2 * 60);
    expect(r.pasoAMalla).toBe(true);
    const moldeada = conDibujos(bloque(), hoyo('r9', 150, 150, 20));
    const s = empezar(moldeada).estado;
    expect(s.queda).toBe('unir');
    const suma = bien(piezaGirada(moldeada, D, { ...s, grados: 360 }));
    expect(volumenMallaMm3(suma.pieza.malla!)).toBeGreaterThan(volumenMallaMm3(moldeada.malla!));
    const resta = bien(piezaGirada(moldeada, D, { ...s, grados: 360, queda: 'restar' }));
    expect(volumenMallaMm3(resta.pieza.malla!)).toBeLessThan(volumenMallaMm3(moldeada.malla!));
  });

  it('la vuelta va de a 5° y no pasa de 360', () => {
    expect([acotarVuelta(252), acotarVuelta(253), acotarVuelta(400), acotarVuelta(-20)]).toEqual([250, 255, 360, 5]);
  });

  it('un punto que haría cruzar el eje o el perfil no se mueve, y dice cuál', () => {
    const { estado } = empezar();
    const i = estado.perfilMm.findIndex((q) => q[0] === -150 && q[1] === 30);
    const bienMovido = bien(moverPuntoPerfil(estado, i, [-160.4, 40.2]));
    expect(bienMovido.estado.perfilMm[i]).toEqual([-160, 40]);
    expect(moverPuntoPerfil(estado, i, [0, 30])).toMatchObject({ ok: false, id: 'eje', texto: 'El perfil no puede cruzar el eje.' });
    expect(moverPuntoPerfil(estado, i, [-60, -200])).toMatchObject({ ok: false, id: 'cruza', texto: 'El perfil no puede cruzarse consigo mismo.' });
  });

  it('el choque de un anillo queda hueco', () => {
    const p = bloque();
    const { estado, ejes } = empezar(p);
    const medio = ejes.find((e) => e.id === 'medio-v')!;
    const m = bien(piezaGirada(p, D, { ...estado, eje: medio, grados: 360 }, true)).pieza.malla!;
    expect(m.convexos!.length).toBeGreaterThan(3);
    expect(tapado(m, [0, 0, 250])).toBe(false);
    expect(tapado(m, [100, 0, 250])).toBe(true);
  });

  it('como pieza nueva queda aparte, unida a la cara, y la de antes no cambia', () => {
    const { estado } = empezar(bloque(), undefined, 'nueva');
    const g: GrafoVehiculo = { ...grafoVacio('x'), piezas: [bloque()] };
    const r = bien(grafoConGiradaNueva(g, def, { ...estado, grados: 360 }));
    expect(r.grafo.piezas).toHaveLength(2);
    expect(r.grafo.piezas[0]).toEqual(g.piezas[0]);
    expect(r.grafo.uniones).toMatchObject([{ tipo: 'fija', a: { pieza: 'b1' }, b: { pieza: r.uid } }]);
    expect(problemaDePaso({ id: 'r1', ...r.paso }, [])).toBeNull();
  });

  it('un dibujo con agujeros no se gira', () => {
    expect(empezarGirar(bloque(), { ...rect('r1', 0, 0, 1, 1), forma: { tipo: 'sello', sello: 'letra', letra: 'O', altoMm: 80 } }, CARA).ok).toBe(false);
  });

  it('el paso vale para el contrato', () => {
    const { estado } = empezar();
    expect(problemaDePaso({ id: 'r1', ...pasoDeGirar(estado) }, [])).toBeNull();
    const con: EstadoGirar = { ...estado, queda: 'restar' };
    expect(problemaDePaso({ id: 'r2', ...pasoDeGirar(con) }, [{ id: 'r1', ...pasoDeGirar(estado) }])).toBeNull();
  });
});

/** ¿Hay choque en ese punto (mm)? */
function tapado(m: MallaPieza, p: Vec3): boolean {
  const mundo = new RAPIER.World({ x: 0, y: 0, z: 0 });
  for (const c of convexosDeMalla({ malla: m })!.convexos) mundo.createCollider(RAPIER.ColliderDesc.convexHull(new Float32Array(c.flat()))!);
  mundo.step();
  let si = false;
  mundo.intersectionsWithPoint({ x: p[0] / 1000, y: p[1] / 1000, z: p[2] / 1000 }, () => ((si = true), false));
  mundo.free();
  return si;
}

describe('repetir un dibujo', () => {
  const p = conDibujos(bloque(), hoyo('r1', 0, 150, 40));
  const inicio = () => bien(empezarRepetirRasgo(p, 'r1'));

  it('abre en círculo con 6 alrededor del centro de la cara', () => {
    const { estado } = inicio();
    expect(estado).toMatchObject({ tipo: 'circulo', cantidad: 6, grados: 360, centroMm: [0, 0, 250], saltadas: [] });
    const r = bien(piezaConRasgoRepetido(p, D, 'r1', estado));
    expect(dibujosDe(r.pieza)).toHaveLength(6);
    const quitado = (q: PiezaColocada) => 125e6 - volumenMallaMm3(q.malla!);
    cerca(quitado(r.pieza), 6 * quitado(p));
  });

  it('se queda en las que caben y lo dice', () => {
    const { estado, datos } = inicio();
    const caben = cabenRasgos(datos);
    // Círculos de 80 mm a 150 mm del centro: 2·asin(40,5/150) = 31,3°, once vueltas.
    const r = cambiarRepetir(estado, { cantidad: 20 }, caben);
    expect(r).toMatchObject({ estado: { cantidad: 11 }, aviso: { id: 'no-caben', texto: 'No caben 20: caben 11.' } });
    expect(cambiarRepetir({ ...estado, cantidad: 11 }, { grados: 180 }, caben)).toMatchObject({ estado: { cantidad: 6, grados: 180 }, aviso: { texto: 'En 180° caben 6: bajé la cantidad.' } });
    expect(bien(piezaConRasgoRepetido(p, D, 'r1', r.estado)).ok).toBe(true);
  });

  it('en fila no se sale de la cara y no se monta', () => {
    const { estado, datos } = inicio();
    const caben = cabenRasgos(datos);
    const f = cambiarRepetir(estado, { tipo: 'fila' }, caben).estado;
    expect(f.direcciones[f.direccion]).toEqual([0, -1, 0]);
    expect(f.cantidad).toBeGreaterThanOrEqual(4);
    expect(cambiarRepetir(f, { cantidad: 30 }, caben).aviso?.id).toBe('no-caben');
    expect(cambiarRepetir({ ...f, cantidad: 2 }, { pasoMm: 30 }, caben)).toMatchObject({ estado: { pasoMm: f.pasoMm }, aviso: { id: 'no-caben' } });
  });

  it('una copia saltada no se hace, vuelve al tocarla, y la original no se salta', () => {
    const { estado } = inicio();
    const s = saltar(saltar(estado, 2), 0);
    expect(s.saltadas).toEqual([2]);
    expect(dibujosDe(bien(piezaConRasgoRepetido(p, D, 'r1', s)).pieza)).toHaveLength(5);
    expect(saltar(s, 2).saltadas).toEqual([]);
    const todas = [1, 2, 3, 4, 5].reduce((e: EstadoRepetir, i) => saltar(e, i), estado);
    expect(piezaConRasgoRepetido(p, D, 'r1', todas).ok).toBe(false);
  });

  it('el paso vale para el contrato, y bajar la cantidad suelta las saltadas que ya no están', () => {
    const { estado, datos } = inicio();
    const s = saltar(estado, 5);
    const antes = [{ id: 'r1', tipo: 'dibujo' as const, rasgo: dibujosDe(p)[0]! }];
    expect(problemaDePaso({ id: 'r2', ...pasoDeRepetir(s, 'r1') }, antes)).toBeNull();
    expect(problemaDePaso({ id: 'r2', ...pasoDeRepetir({ ...s, tipo: 'fila' }, 'r1') }, antes)).toBeNull();
    expect(cambiarRepetir(s, { cantidad: 4 }, cabenRasgos(datos)).estado.saltadas).toEqual([]);
  });

  it('en el centro de la cara abre en fila; un dibujo sin hondo dice qué falta', () => {
    expect(bien(empezarRepetirRasgo(conDibujos(bloque(), hoyo('r1', 0, 0, 30)), 'r1')).estado.tipo).toBe('fila');
    expect(empezarRepetirRasgo(bloque(), 'r1').ok).toBe(false);
  });
});

describe('repetir piezas enteras', () => {
  /** Una placa de 2 × 0,5 × 2 m con un Bloque chico (0,1 m) encima, unido a ella. */
  const chico = (uid: string, x: number, z: number): PiezaColocada => bloque(uid, [x, 0.55, z], { enGrilla: false, parametros: { escala: [0.2, 0.2, 0.2], ahusado: 0, densidadKgM3: 2700 } });
  const grafo = (): GrafoVehiculo => ({
    ...grafoVacio('x'),
    piezas: [bloque('placa', [0, 0.25, 0], { parametros: { escala: [4, 1, 4], ahusado: 0, densidadKgM3: 2700 } }), chico('t1', 0.6, 0)],
    uniones: [{ uid: 'u1', tipo: 'fija', a: { pieza: 'placa', punto: 'libre', normal: [0, 1, 0] }, b: { pieza: 't1', punto: 'y-' }, ancla: [0.6, 0.5, 0] }],
  });

  it('va en círculo alrededor de la pieza que la sostiene; cada copia queda unida, y todo cabe en un grafo', () => {
    const g = grafo();
    const { estado } = bien(empezarRepetirPiezas(g, def, ['t1']));
    expect(estado).toMatchObject({ tipo: 'circulo', cantidad: 6, centroMm: [0, 250, 0] });
    expect(estado.ejes[estado.eje]).toEqual([0, 1, 0]);
    const r = bien(repetirPiezas(g, def, ['t1'], estado));
    expect(r).toMatchObject({ puestas: 6, noVan: [], sueltas: 0 });
    expect(r.grafo.piezas).toHaveLength(7);
    for (const u of r.nuevas) expect(r.grafo.uniones.some((x) => (x.a.pieza === u && x.b.pieza === 'placa') || (x.b.pieza === u && x.a.pieza === 'placa'))).toBe(true);
    expect(new Set([...r.grafo.piezas, ...r.grafo.uniones].map((x) => x.uid)).size).toBe(r.grafo.piezas.length + r.grafo.uniones.length);
    expect(g).toEqual(grafo());
  });

  it('dos piezas unidas se copian con su unión, girada con ellas', () => {
    const g = grafo();
    g.piezas.push({ ...chico('t2', 0.6, 0), posicion: [0.6, 0.65, 0] });
    g.uniones.push({ uid: 'u2', tipo: 'bisagra', a: { pieza: 't1', punto: 'y+' }, b: { pieza: 't2', punto: 'y-' }, ancla: [0.6, 0.6, 0], eje: [1, 0, 0] });
    const { estado } = bien(empezarRepetirPiezas(g, def, ['t1', 't2']));
    const r = bien(repetirPiezas(g, def, ['t1', 't2'], { ...estado, cantidad: 4 }));
    expect(r.puestas).toBe(4);
    const bisagras = r.grafo.uniones.filter((u) => u.tipo === 'bisagra');
    expect(bisagras).toHaveLength(4);
    expect(bisagras[1]!.ancla!.map((x) => Math.abs(x))).toEqual([0, 0.6, 0.6]);
    expect(bisagras[1]!.eje!.map((x) => Math.abs(x))).toEqual([0, 0, 1]);
  });

  it('la que choca no se pone y se dice; una saltada tampoco va', () => {
    const g = grafo();
    g.piezas.push(bloque('muro', [-0.6, 0.75, 0], { nombre: 'Muro' }));
    const { estado } = bien(empezarRepetirPiezas(g, def, ['t1']));
    const r = bien(repetirPiezas(g, def, ['t1'], { ...estado, cantidad: 4, saltadas: [1] }));
    expect(r).toMatchObject({ puestas: 2, noVan: [{ numero: 3, con: 'Muro' }] });
    expect(avisoRepetirPiezas(r)).toBe('No se puso la 3: chocaría con Muro.');
  });

  it('se queda en las que caben sin meterse una en otra', () => {
    const g = grafo();
    const { estado, piezas } = bien(empezarRepetirPiezas(g, def, ['t1']));
    const r = cambiarRepetir(estado, { cantidad: 64 }, cabenPiezas(piezas, def));
    expect(r.aviso?.id).toBe('no-caben');
    // Cubos de 0,1 m a 0,6 m del centro: entre 26 (diagonal con diagonal) y 37 (lado con lado).
    expect(r.estado.cantidad).toBeGreaterThan(25);
    expect(r.estado.cantidad).toBeLessThanOrEqual(38);
  });

  it('una copia en el aire se cuenta como suelta', () => {
    const g = grafo();
    const { estado } = bien(empezarRepetirPiezas(g, def, ['t1']));
    const r = bien(repetirPiezas(g, def, ['t1'], { ...estado, tipo: 'fila', cantidad: 2, pasoMm: 3000 }));
    expect(r.sueltas).toBe(1);
    expect(avisoRepetirPiezas(r)).toMatch(/quedó suelta/);
  });
});

describe('vaciar', () => {
  const inicio = (p = bloque()) => bien(empezarVaciar(p, D)).estado;

  it('abre la cara de arriba con la pared en la décima parte del lado más chico', () => {
    const e = inicio();
    expect(e.espesorMm).toBe(50);
    expect(e.abiertas).toEqual([carasPorLado(bloque(), e.caras).arriba]);
    cerca(volumenMallaMm3(bien(piezaVaciada(bloque(), D, e)).pieza.malla!), 125e6 - 400 * 400 * 450, 0.1);
    // Con la pieza acostada, arriba es la cara que mira arriba.
    const acostada = bloque('b1', [0, 0.25, 0], { rotacion: [90, 0, 0] });
    const a = inicio(acostada);
    expect(a.caras[a.abiertas[0]!]!.plano.normal).toEqual([0, 0, -1]);
  });

  it('la pared no pasa de su tope ni baja de 2 mm, y lo dice', () => {
    const e = inicio();
    expect(ponerPared(e, 900)).toMatchObject({ estado: { espesorMm: e.maximoMm }, aviso: `Con estas caras, la pared llega hasta ${e.maximoMm} mm.` });
    expect(ponerPared(e, 0).estado.espesorMm).toBe(2);
    expect(piezaVaciada(bloque(), D, ponerPared(e, 900).estado).ok).toBe(true);
  });

  it('se abren cinco caras y no la última; tampoco se cierran todas', () => {
    let e = inicio();
    for (const i of e.caras.map((_, k) => k).filter((k) => !e.abiertas.includes(k) && k !== carasPorLado(bloque(), e.caras).abajo)) e = bien(tocarCara(e, i)).estado;
    expect(e.abiertas).toHaveLength(5);
    expect(tocarCara(e, [0, 1, 2, 3, 4, 5].find((k) => !e.abiertas.includes(k))!)).toMatchObject({ ok: false, id: 'ultima', motivo: 'Deja al menos una cara cerrada.' });
    const uno = inicio();
    expect(tocarCara(uno, uno.abiertas[0]!)).toMatchObject({ ok: false, id: 'abierta' });
  });

  it('el choque queda hueco: en una caja vaciada cabe otra pieza; con el choque de siempre, no', () => {
    const m = bien(piezaVaciada(bloque(), D, inicio(), true)).pieza.malla!;
    expect(m.convexos).toHaveLength(5);
    expect(tapado(m, [0, 0, 0])).toBe(false);
    expect(tapado(m, [0, -240, 0])).toBe(true);
    expect(mallaConConvexos({ ...m, convexos: undefined } as unknown as MallaPieza).convexos!.length).toBeGreaterThan(0);
  });

  it('el paso nombra cada cara abierta por su centro, hacia dónde mira y su id', () => {
    const paso = pasoDeVaciar(inicio());
    expect(problemaDePaso({ id: 'r1', ...paso }, [])).toBeNull();
    expect(paso.abiertas).toMatchObject([{ clase: 'cara', puntoMm: [0, 250, 0], direccion: [0, 1, 0] }]);
  });
});

describe('un rin con cinco agujeros, solo con lo que da la pantalla', () => {
  it('girar, un agujero, repetirlo por cinco y saltar uno', () => {
    // El perfil: un disco de 200 mm de radio y 60 de ancho, girado alrededor del lado derecho del dibujo.
    const p = bloque();
    const { estado } = bien(empezarGirar(p, rect('r1', -100, 0, 200, 60), CARA));
    const rin = bien(piezaGirada(p, D, { ...estado, grados: 360 })).pieza;
    const tapa = carasPlanas(rin.malla!).find((c) => c.plano.normal[1] > 0.99)!;
    const con = conDibujos(rin, { id: 'r1', plano: tapa.plano, centroMm: [120, 0], giroGrados: 0, forma: { tipo: 'circulo', radioMm: 30 }, hondoMm: 60, atravesar: true });
    const { estado: e, datos } = bien(empezarRepetirRasgo(con, 'r1'));
    expect(e.centroMm.map((x) => Math.round(x))).toEqual([0, 30, 250]);
    const cinco = cambiarRepetir(e, { cantidad: 5 }, cabenRasgos(datos)).estado;
    const final = bien(piezaConRasgoRepetido(con, D, 'r1', cinco)).pieza;
    cerca(volumenMallaMm3(final.malla!), Math.PI * 200 ** 2 * 60 - 5 * Math.PI * 30 ** 2 * 60);
  });
});
