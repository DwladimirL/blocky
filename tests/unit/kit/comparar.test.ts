// F18 (BL-T18-KIT, D-161): comparar lo armado con la referencia. Empieza por las uniones, que nadie había probado.
import { describe, expect, it } from 'vitest';
import { CASOS_KIT_EJEMPLO, KIT_A_MEDIAS_EJEMPLO, KIT_MOTOR_EJEMPLO, UIDS_KIT_MOTOR as U } from '../../../src/contratos/ejemplos/kit';
import { hechasDe, juntarIguales } from '../../../src/contratos/kit';
import type { GrafoVehiculo, PiezaColocada, Union } from '../../../src/contratos/vehiculo';
import { crearComparador, firmaDePieza } from '../../../src/kits';
import { kitDeFabrica } from '../../../src/primeros-pasos/kits';
import { abrir, comparar, def, estados, pieza, sinHacer } from './ayudas';

const CARRO = kitDeFabrica('kit-carro')!.crear();
const MOTOR = kitDeFabrica('kit-motor')!.crear();
const sinEtapas = (g: GrafoVehiculo): GrafoVehiculo => {
  const { kit: _k, ...r } = structuredClone(g);
  return r;
};
const carro = () => sinEtapas(CARRO);
const cambiar = (g: GrafoVehiculo, uid: string, c: Partial<PiezaColocada>): GrafoVehiculo => ({ ...g, piezas: g.piezas.map((p) => (p.uid === uid ? { ...p, ...c } : p)) });
const conUnion = (g: GrafoVehiculo, uid: string, c: Partial<Union>): GrafoVehiculo => ({ ...g, uniones: g.uniones.map((u) => (u.uid === uid ? { ...u, ...c } : u)) });
const sinUnion = (g: GrafoVehiculo, ...uids: string[]): GrafoVehiculo => ({ ...g, uniones: g.uniones.filter((u) => !uids.includes(u.uid)) });
const sinPieza = (g: GrafoVehiculo, uid: string): GrafoVehiculo => ({
  ...g,
  piezas: g.piezas.filter((p) => p.uid !== uid),
  uniones: g.uniones.filter((u) => u.a.pieza !== uid && u.b.pieza !== uid),
  cables: g.cables.filter((c) => c.desde !== uid && c.hasta !== uid),
  controles: g.controles.filter((c) => c.pieza !== uid),
});
/** El mismo vehículo con otros uids, sus listas al revés y todo corrido `d` metros. */
function disfrazado(g: GrafoVehiculo, d: number): GrafoVehiculo {
  const n = new Map(g.piezas.map((p, i) => [p.uid, `q${i}`]));
  const de = (u: string) => n.get(u)!;
  return {
    ...g,
    piezas: g.piezas.map((p) => ({ ...p, uid: de(p.uid), posicion: p.posicion.map((x) => x + d) as [number, number, number] })).reverse(),
    // Cada unión, además, con sus dos extremos cambiados de lado.
    uniones: g.uniones.map((u, i) => ({ ...u, uid: `w${i}`, a: { ...u.b, pieza: de(u.b.pieza) }, b: { ...u.a, pieza: de(u.a.pieza) } })).reverse(),
    cables: g.cables.map((c, i) => ({ uid: `z${i}`, desde: de(c.desde), hasta: de(c.hasta) })),
    controles: g.controles.map((c) => ({ ...c, pieza: de(c.pieza) })),
  };
}

describe('las uniones', () => {
  it.each([['carro', CARRO], ['motor', MOTOR], ['motor de ejemplo', KIT_MOTOR_EJEMPLO]] as const)('%s: quitar cualquiera deja sin unir a la pieza que entró después, y solo a ella', (_n, ref) => {
    const orden = comparar(ref, sinEtapas(ref)).etapas.flatMap((e) => e.piezas.map((p) => p.pieza));
    for (const u of ref.uniones) {
      const c = comparar(ref, sinUnion(sinEtapas(ref), u.uid));
      const despues = orden.indexOf(u.a.pieza) > orden.indexOf(u.b.pieza) ? u.a.pieza : u.b.pieza;
      expect(sinHacer(c)).toEqual([despues]);
      expect(pieza(c, despues)).toMatchObject({ estado: 'sin-unir', puesta: despues });
      expect(pieza(c, despues).motivo).toMatch(/no está unid[oa] (al|a la) /);
    }
  });

  it('unida a la vecina equivocada no cuenta', () => {
    // La rueda r1 va al bloque b1; aquí cuelga de b3, el de al lado.
    const c = comparar(CARRO, conUnion(carro(), 'u8', { a: { pieza: 'b3', punto: 'x+' } }));
    expect(sinHacer(c)).toEqual(['r1']);
    expect(pieza(c, 'r1')).toMatchObject({ estado: 'sin-unir', motivo: 'La rueda no está unida al bloque.' });
  });

  it('unida con otro movimiento no cuenta: una rueda pegada no gira', () => {
    const c = comparar(CARRO, conUnion(carro(), 'u8', { tipo: 'fija' }));
    expect(pieza(c, 'r1')).toMatchObject({ estado: 'sin-unir', motivo: 'La rueda está unida al bloque de otra manera: así no se mueve como en el kit.' });
  });

  it('una unión rota no une', () => {
    expect(sinHacer(comparar(CARRO, conUnion(carro(), 'u8', { rota: true })))).toEqual(['r1']);
  });

  it('una unión de más que traba la mecánica no cuenta; una entre piezas que ya van juntas da igual', () => {
    const pegar = (g: GrafoVehiculo, a: string, b: string): GrafoVehiculo => ({ ...g, uniones: [...g.uniones, { uid: 'x', tipo: 'fija', a: { pieza: a, punto: 'libre' }, b: { pieza: b, punto: 'libre' }, ancla: [0, 0.38, 0] }] });
    const c = comparar(MOTOR, pegar(sinEtapas(MOTOR), 'm1', 'm6'));
    expect(sinHacer(c)).toEqual(['m6']);
    expect(pieza(c, 'm6').motivo).toMatch(/pegado también al bloque/);
    expect(sinHacer(comparar(CARRO, pegar(carro(), 'b1', 'b4')))).toEqual([]);
  });

  it('el mismo sitio por otra cara, con la vecina que es, cuenta', () => {
    // Un cubo girado un cuarto de vuelta usa otra cara para la misma unión.
    const c = comparar(CARRO, conUnion(cambiar(carro(), 'b1', { rotacion: [0, 90, 0] }), 'u1', { a: { pieza: 'b1', punto: 'z-' } }));
    expect(sinHacer(c)).toEqual([]);
  });

  it('sin su cable, la que entró después no cuenta', () => {
    const c = comparar(CARRO, { ...carro(), cables: [] });
    expect(pieza(c, 'e1')).toMatchObject({ estado: 'sin-unir', motivo: 'Falta el cable de la batería al motor eléctrico.' });
  });
});

describe('los cinco estados', () => {
  it.each(Object.values(CASOS_KIT_EJEMPLO))('$estado', ({ armado, pieza: uid, estado, etapa }) => {
    const c = comparar(KIT_MOTOR_EJEMPLO, armado);
    expect(c.actual).toBe(etapa);
    expect(pieza(c, uid).estado).toBe(estado);
    expect(sinHacer(c)).toEqual([uid, U.volante]);
  });

  it('cada uno dice cuánto', () => {
    const de = (k: keyof typeof CASOS_KIT_EJEMPLO) => pieza(comparar(KIT_MOTOR_EJEMPLO, CASOS_KIT_EJEMPLO[k].armado), U.culata);
    expect(de('otra-medida').detalle).toEqual({ tipo: 'medida', medida: 'diametro', nombre: 'Diámetro', unidad: 'mm', pide: 70, tiene: 50 });
    expect(de('fuera-de-lugar').detalle).toEqual({ tipo: 'lugar', distanciaMm: 25, giroGrados: 0 });
    expect(de('falta')).toMatchObject({ puesta: null, motivo: 'Falta la culata.' });
  });

  it('el armado a medias da lo que dice el contrato', () => {
    const { armado, comparacion } = KIT_A_MEDIAS_EJEMPLO;
    const c = comparar(KIT_MOTOR_EJEMPLO, armado);
    expect(c).toMatchObject({ actual: comparacion.actual, deMas: comparacion.deMas, huecos: [] });
    expect(estados(c)).toEqual(estados(comparacion));
  });

  it('una rueda más ancha: las dos medidas', () => {
    const c = comparar(CARRO, cambiar(carro(), 'r1', { rueda: { radioM: 0.25, anchoM: 0.4 }, posicion: [0.7, 0.25, 0.5] }));
    expect(pieza(c, 'r1')).toMatchObject({ estado: 'otra-medida', puesta: 'r1', detalle: { medida: 'ancho', unidad: 'mm', tiene: 400 } });
  });

  it('un bloque en el sitio de una rueda: falta, y dice cuál estorba', () => {
    const g = sinPieza(carro(), 'r1');
    g.piezas.push({ uid: 'z9', tipo: 'bloque', posicion: [0.75, 0.25, 0.5], rotacion: [0, 0, 0], enGrilla: true });
    const c = comparar(CARRO, g);
    expect(pieza(c, 'r1')).toMatchObject({ estado: 'falta', detalle: { tipo: 'ocupado', pieza: 'z9' }, motivo: 'Aquí va la rueda, y está el bloque.' });
    expect(c.deMas).toEqual(['z9']);
  });
});

describe('la firma, el lugar y el pareo', () => {
  it.each([['carro', CARRO], ['motor', MOTOR], ['motor de ejemplo', KIT_MOTOR_EJEMPLO]] as const)('%s con uids cambiados, el orden revuelto y todo corrido 4 mm: todas hechas', (_n, ref) => {
    const c = comparar(ref, disfrazado(sinEtapas(ref), 0.004 / Math.sqrt(3)));
    expect(sinHacer(c)).toEqual([]);
    expect(c.actual).toBeNull();
    expect(c.deMas).toEqual([]);
  });

  it('llevado entero a otro lado sigue siendo el mismo, y la silueta va con él', () => {
    const lejos = disfrazado(carro(), 3);
    expect(sinHacer(comparar(CARRO, lejos))).toEqual([]);
    const kit = abrir(CARRO);
    kit.avance(carro());
    expect(kit.avance(lejos).marco.t.toArray().map((x) => Math.round(x))).toEqual([3, 3, 3]);
  });

  it('dos ruedas iguales cambiadas de sitio son las mismas', () => {
    const cambio: Record<string, string> = { r1: 'r3', r3: 'r1' };
    const de = (u: string) => cambio[u] ?? u;
    const g = carro();
    const c = comparar(CARRO, { ...g, piezas: g.piezas.map((p) => ({ ...p, uid: de(p.uid) })), uniones: g.uniones.map((u) => ({ ...u, b: { ...u.b, pieza: de(u.b.pieza) } })) });
    expect(sinHacer(c)).toEqual([]);
    expect(pieza(c, 'r1').puesta).toBe('r3');
  });

  it('un cubo girado un cuarto de vuelta es el mismo; un motor girado, no', () => {
    expect(sinHacer(comparar(CARRO, cambiar(carro(), 'b1', { rotacion: [0, 90, 0] })))).toEqual([]);
    expect(pieza(comparar(CARRO, cambiar(carro(), 'm1', { rotacion: [90, 0, 0] })), 'm1')).toMatchObject({ estado: 'fuera-de-lugar', motivo: 'Está girado 90°.' });
  });

  it('una rueda girada sobre su eje es la misma; mirando al otro lado, no', () => {
    expect(sinHacer(comparar(CARRO, cambiar(carro(), 'r2', { rotacion: [35, 0, 0] })))).toEqual([]);
    expect(pieza(comparar(CARRO, cambiar(carro(), 'r2', { rotacion: [0, 180, 0] })), 'r2').estado).toBe('fuera-de-lugar');
  });

  it('el nombre, el material y su color no son un error', () => {
    const p = CARRO.piezas[0]!;
    expect(firmaDePieza(def(p.tipo), { ...p, uid: 'z', nombre: 'Piso', material: 'acero' })).toBe(firmaDePieza(def(p.tipo), p));
    expect(firmaDePieza(def(p.tipo), { ...p, parametros: { escala: [2, 1, 1], ahusado: 0, densidadKgM3: 500 } })).not.toBe(firmaDePieza(def(p.tipo), p));
    expect(sinHacer(comparar(CARRO, cambiar(carro(), 'b1', { nombre: 'Piso', material: 'acero' })))).toEqual([]);
  });

  it('las iguales se juntan en la lista', () => {
    const c = comparar(CARRO, sinPieza(sinPieza(sinPieza(carro(), 'r1'), 'r2'), 'r3'));
    expect(juntarIguales(c.etapas[1]!).map((x) => [x.piezas.length, x.sinHacer])).toEqual([[4, 3], [1, 0], [1, 0]]);
  });

  it('sin la pieza base la silueta queda donde estaba', () => {
    const kit = abrir(CARRO);
    const lejos = disfrazado(carro(), 3);
    kit.avance(lejos);
    const base = kit.avance(lejos).comparacion.etapas[0]!.piezas[0]!.puesta!;
    const a = kit.avance(sinPieza(lejos, base));
    expect(a.marco.t.toArray().map((x) => Math.round(x))).toEqual([3, 3, 3]);
    expect(a.sigue).toMatchObject({ pieza: 'b1', estado: 'falta' });
  });
});

describe('las etapas', () => {
  it('quitar una pieza de una etapa hecha la vuelve a abrir, y lo de después sigue contado', () => {
    expect(comparar(CARRO, carro()).actual).toBeNull();
    const kit = abrir(CARRO);
    expect(kit.avance(carro()).listo).toBe(true);
    const a = kit.avance(sinPieza(carro(), 'b5'));
    expect(a).toMatchObject({ etapa: 0, volvioAtras: true, listo: false, sigue: { pieza: 'b5' } });
    expect(hechasDe(a.comparacion.etapas[1]!)).toBe(6);
  });

  it('«Dejarlo así» pasa a la siguiente, no llega a listo, y al final vuelve a lo dejado', () => {
    const g = sinPieza(sinPieza(carro(), 'b5'), 'r1');
    const kit = abrir(CARRO);
    kit.dejarAsi(g);
    expect(kit.avance(g)).toMatchObject({ etapa: 1, listo: false, sigue: { pieza: 'r1' } });
    expect(kit.avance(sinPieza(carro(), 'b5'))).toMatchObject({ etapa: 0, listo: false, sigue: { pieza: 'b5' } });
  });

  it('una pieza que ya no está en el catálogo es un hueco: no se pide', () => {
    const ref = structuredClone(CARRO);
    ref.piezas.find((p) => p.uid === 'e1')!.tipo = 'ya-no-existe';
    const c = comparar(ref, sinEtapas(ref));
    expect(c.huecos).toEqual(['e1']);
    expect(c.actual).toBeNull();
  });

  it('comparar no cambia nada de lo que recibe', () => {
    const [ref, g] = [structuredClone(CARRO), carro()];
    crearComparador(ref, def).comparar(g);
    expect([ref, g]).toEqual([CARRO, carro()]);
  });
});
