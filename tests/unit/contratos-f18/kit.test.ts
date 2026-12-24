// F18 · BL-T18-CONTRATOS (D-159 a D-162): las etapas ajustadas al vehículo, el kit que viene roto o a mala fe, los ejemplos y el resultado de comparar.
import { describe, expect, it } from 'vitest';
import { cargarCatalogo, CATALOGO_F13 } from '../../../src/catalogo';
import { CASOS_KIT_EJEMPLO, KIT_A_MEDIAS_EJEMPLO, KIT_MOTOR_EJEMPLO, SITIO_PISTON_EJEMPLO } from '../../../src/contratos/ejemplos';
import {
  conjuntoDeEtapa,
  descartarF18MalArmado,
  erroresDeComparacion,
  ESTADOS_PIEZA_KIT,
  ETIQUETA_ESTADO_KIT,
  etapaActual,
  etapasDe,
  hechasDe,
  juntarIguales,
  LARGO_MAX_NOMBRE_ETAPA,
  MAX_ETAPAS_KIT,
  motivoDescartesF18,
  nombreEtapaBienFormado,
  problemaDeKit,
  problemaDeSitio,
  type EtapaKit,
  type KitVehiculo,
} from '../../../src/contratos/kit';
import type { GrafoVehiculo, PiezaColocada, ResultadoLectura } from '../../../src/contratos/vehiculo';
import { motoresArmados } from '../../../src/vehiculo/reconocer-mecanismos';
import { leerGrafo, serializarGrafo } from '../../../src/vehiculo/serializacion';

const def = cargarCatalogo(CATALOGO_F13).obtener;
const G = KIT_MOTOR_EJEMPLO;
const listas = (etapas: EtapaKit[]) => etapas.map((e) => `${e.id}: ${e.piezas.join(' ')}`);
const una = (uid: string, conjunto?: string): PiezaColocada => ({ uid, tipo: 'bloque', posicion: [9, 0.25, 0], rotacion: [0, 0, 0], enGrilla: true, ...(conjunto ? { conjunto } : {}) });
/** Un vehículo de piezas sueltas con esas etapas: `a`, `b`… son de afuera; `m1`, `m2`…, del conjunto `m`; `n1`…, del `n`. */
function con(piezas: string, etapas: Record<string, string>): GrafoVehiculo {
  const partir = (t: string) => t.split(' ').filter(Boolean);
  return {
    nombre: '',
    piezas: partir(piezas).map((u) => una(u, /^[mn]\d/.test(u) ? u[0] : undefined)),
    uniones: [],
    cables: [],
    controles: [],
    conjuntos: ['m', 'n'].map((id) => ({ id, nombre: `Motor ${id}`, posicion: [0, 0, 0], rotacion: [0, 0, 0] })),
    kit: { etapas: Object.entries(etapas).map(([id, t]) => ({ id, nombre: id.toUpperCase(), piezas: partir(t) })) },
  };
}
const ajustadas = (piezas: string, etapas: Record<string, string>) => listas(etapasDe(con(piezas, etapas)));

describe('las etapas, ajustadas al vehículo cada vez que se leen', () => {
  it('sin cambios salen como están, y no se toca el vehículo', () => {
    const antes = structuredClone(G);
    expect(etapasDe(G)).toEqual(G.kit!.etapas);
    expect(etapasDe(G).map((e) => conjuntoDeEtapa(G, e))).toEqual([null, 'motor-1', 'motor-1', 'motor-1']);
    expect(G).toEqual(antes);
    expect(etapasDe({ ...G, kit: undefined })).toEqual([]);
  });
  it('un uid que ya no está o que se repite se ignora, y una etapa vacía desaparece', () => {
    expect(ajustadas('a c d', { x: 'a b', y: 'b', z: 'c a d c' })).toEqual(['x: a', 'z: c d']);
  });
  it('una pieza nueva va a la última etapa; cambiar una medida no mueve nada', () => {
    expect(ajustadas('a b c d', { x: 'a', y: 'b' })).toEqual(['x: a', 'y: b c d']);
    // La última que queda, si la de siempre se vació: no aparece otra vez la que se fue sin piezas suyas.
    expect(ajustadas('a c', { x: 'a', y: 'b' })).toEqual(['x: a', 'y: c']);
    const medida = { ...G, piezas: G.piezas.map((p) => (p.uid === 'd1' ? { ...p, medidas: { largo: 160 } } : p)) };
    expect(etapasDe(medida)).toEqual(etapasDe(G));
  });
  it('si no queda ninguna pieza de las etapas, las que haya van juntas; sin piezas no hay etapas', () => {
    expect(ajustadas('c d', { x: 'a', y: 'b' })).toEqual(['y: c d']);
    expect(ajustadas('c d', {})).toEqual(['etapa-1: c d']);
    expect(ajustadas('', { x: 'a' })).toEqual([]);
  });
  it('un conjunto no se mezcla con piezas de afuera ni con otro: la etapa se parte y las suyas quedan seguidas', () => {
    expect(ajustadas('a m1 b m2', { x: 'a m1 b m2' })).toEqual(['x: a b', 'x-2: m1 m2']);
    expect(ajustadas('a m1 n1', { x: 'm1 a n1' })).toEqual(['x: m1', 'x-2: a', 'x-3: n1']);
    expect(ajustadas('a b m1 m2 m3', { x: 'a', y: 'm1', z: 'b', w: 'm2 m3' })).toEqual(['x: a', 'y: m1', 'w: m2 m3', 'z: b']);
    const g = con('a m1', { x: 'a m1', 'x-2': '' });
    // La parte nueva lleva el nombre del conjunto y un id que no usa nadie.
    expect(etapasDe(g).map((e) => [e.id, e.nombre])).toEqual([['x', 'X'], ['x-3', 'Motor m']]);
  });
  it('una pieza nueva de un conjunto va a la última etapa del suyo; una de afuera, tras la última, aunque sea de un conjunto', () => {
    expect(ajustadas('a m1 m2 b m3', { x: 'm1', y: 'm2', z: 'a b' })).toEqual(['x: m1', 'y: m2 m3', 'z: a b']);
    expect(ajustadas('a m1 b', { x: 'a', y: 'm1' })).toEqual(['x: a', 'y: m1', 'y-2: b']);
    expect(ajustadas('a m1 n1', { x: 'a', y: 'm1' })).toEqual(['x: a', 'y: m1', 'y-2: n1']);
  });
  it('siempre están todas las piezas una sola vez, y ajustar lo ajustado no cambia nada', () => {
    const uids = ['a', 'b', 'c', 'm1', 'm2', 'm3', 'n1', 'n2'];
    let semilla = 7;
    const azar = (n: number) => (semilla = (semilla * 16807) % 2147483647) % n;
    for (let i = 0; i < 200; i++) {
      const etapas = Object.fromEntries(Array.from({ length: 1 + azar(5) }, (_, k) => [`e${k}`, Array.from({ length: azar(6) }, () => uids[azar(uids.length)]).join(' ')]));
      const g = con(uids.filter(() => azar(4) > 0).join(' '), etapas);
      const r = etapasDe(g);
      expect(r.flatMap((e) => e.piezas).sort()).toEqual(g.piezas.map((p) => p.uid).sort());
      expect(new Set(r.map((e) => e.id)).size).toBe(r.length);
      const grupos = r.map((e) => [...new Set(e.piezas.map((u) => g.piezas.find((p) => p.uid === u)!.conjunto ?? null))]);
      expect(grupos.every((x) => x.length === 1)).toBe(true);
      for (const c of ['m', 'n']) {
        const donde = grupos.flatMap(([x], k) => (x === c ? [k] : []));
        expect(donde.every((k, j) => j === 0 || k === donde[j - 1]! + 1)).toBe(true);
      }
      expect(etapasDe({ ...g, kit: { etapas: r } })).toEqual(r);
    }
  });
});

describe('un kit que viene de un archivo', () => {
  const leer = (kit: unknown, g: GrafoVehiculo = G): Extract<ResultadoLectura, { ok: true }> => {
    const r = leerGrafo(JSON.stringify(serializarGrafo({ ...g, kit: kit as KitVehiculo })), (t) => !!def(t));
    if (!r.ok) throw new Error(r.motivo);
    return r;
  };
  const { kit: _etapas, ...SIN_KIT } = G;
  const etapa = (mas: object = {}) => ({ id: 'e1', nombre: 'Una', piezas: ['b1'], ...mas });

  it('uno bueno se lee igual, sin avisos', () => {
    const r = leer(G.kit);
    expect(r.grafo).toEqual(G);
    expect(r).not.toHaveProperty('descartesF18');
    expect(motivoDescartesF18(r)).toBe('');
    expect(problemaDeKit(G.kit)).toBeNull();
  });
  it.each<[string, unknown, RegExp]>([
    ['no es un objeto', 7, /no trae sus etapas/],
    ['es null', null, /no trae sus etapas/],
    ['sin lista de etapas', { etapas: { 0: etapa() } }, /no trae sus etapas/],
    ['sin ninguna etapa', { etapas: [] }, /ninguna etapa/],
    ['demasiadas etapas', { etapas: Array.from({ length: MAX_ETAPAS_KIT + 1 }, (_, i) => etapa({ id: `e${i}` })) }, /más de 300/],
    ['una etapa que no es un objeto', { etapas: [etapa(), null] }, /no se puede leer/],
    ['un id que no es texto', { etapas: [etapa({ id: 4 })] }, /id que valga/],
    ['un id con HTML', { etapas: [etapa({ id: '<img src=x onerror=alert(1)>' })] }, /id que valga/],
    ['dos ids iguales', { etapas: [etapa(), etapa({ piezas: ['t1'] })] }, /el mismo id/],
    ['piezas que no son una lista', { etapas: [etapa({ piezas: 'b1' })] }, /lista de piezas/],
    ['un uid que no es texto', { etapas: [etapa({ piezas: ['b1', { toString: 'x' }] })] }, /lista de piezas/],
    ['ninguna pieza del vehículo', { etapas: [etapa({ piezas: ['zz', '__proto__'] })] }, /ninguna pieza/],
  ])('roto: %s. Se quita entero y el vehículo abre', (_que, kit, motivo) => {
    const r = leer(kit);
    expect(r.grafo).toEqual(SIN_KIT);
    expect(r.descartesF18).toEqual([{ que: 'kit', motivo: expect.stringMatching(motivo) }]);
    expect(motivoDescartesF18(r)).toMatch(/^Las instrucciones por etapas no se pudieron leer \(.*\): el vehículo abre sin ellas\.$/);
    expect(motivoDescartesF18(r)).not.toContain('onerror');
  });
  it('el tope de etapas entra justo', () => {
    const g = { ...SIN_KIT, piezas: [...G.piezas, ...Array.from({ length: MAX_ETAPAS_KIT }, (_, i) => una(`q${i}`))] };
    expect(leer({ etapas: Array.from({ length: MAX_ETAPAS_KIT }, (_, i) => etapa({ id: `e${i}`, piezas: [`q${i}`] })) }, g)).not.toHaveProperty('descartesF18');
  });
  it('un nombre que no vale pasa a «Etapa n» y el kit sigue; uno con signos de HTML es solo texto', () => {
    const malos = ['', '   ', 'x'.repeat(LARGO_MAX_NOMBRE_ETAPA + 1), 'a\u0000b', 'a\u202eb', 'a\u200bb', 7, null, {}];
    for (const mal of malos) expect(nombreEtapaBienFormado(mal), JSON.stringify(mal)).toBe(false);
    for (const bien of ['Biela y pistón', '<b>', 'x'.repeat(LARGO_MAX_NOMBRE_ETAPA)]) expect(nombreEtapaBienFormado(bien)).toBe(true);
    const r = leer({ etapas: [etapa({ nombre: '<b>Base</b>' }), etapa({ id: 'e2', nombre: 'a\u202eb', piezas: ['t1'] })] });
    expect(r.grafo.kit!.etapas.map((e) => e.nombre)).toEqual(['<b>Base</b>', 'Etapa 2']);
    expect(r.descartesF18).toHaveLength(1);
    expect(motivoDescartesF18(r)).toBe('El nombre de una etapa no se podía usar: ahora lleva su número.');
  });
  it('de uno bueno quedan solo sus campos y los uids que existen, sin repetir', () => {
    const r = leer({ etapas: [etapa({ piezas: ['b1', 'b1', 'zz', 't1'], extra: '<script>' }), etapa({ id: 'e2', piezas: ['b1', 'm1'] })], autor: 'x' });
    expect(r.grafo.kit).toEqual({ etapas: [etapa({ piezas: ['b1', 't1'] }), etapa({ id: 'e2', piezas: ['m1'] })] });
    expect(r).not.toHaveProperty('descartesF18');
  });
  it('un vehículo sin kit pasa intacto, y uno que no se leyó también', () => {
    const r: ResultadoLectura = { ok: true, grafo: SIN_KIT, faltantes: [], migrado: false, soloLectura: false };
    expect(descartarF18MalArmado(r)).toBe(r);
    const no: ResultadoLectura = { ok: false, motivo: 'x' };
    expect(descartarF18MalArmado(no)).toBe(no);
  });
});

describe('los ejemplos y el resultado de comparar', () => {
  it('el kit del motor abre con las piezas del juego y es un motor armado', () => {
    const r = leerGrafo(serializarGrafo(G), (t) => !!def(t));
    expect(r).toMatchObject({ ok: true, faltantes: [], grafo: G });
    expect(Object.keys(r).filter((k) => /descart/i.test(k))).toEqual([]);
    expect(motoresArmados(G, def)).toHaveLength(1);
  });
  it('hay un caso por cada estado que no cuenta, y en cada uno la pieza está o falta como dice', () => {
    expect(Object.keys(CASOS_KIT_EJEMPLO)).toEqual(ESTADOS_PIEZA_KIT.filter((e) => e !== 'hecha'));
    expect(Object.keys(ETIQUETA_ESTADO_KIT)).toEqual([...ESTADOS_PIEZA_KIT]);
    for (const [estado, c] of Object.entries(CASOS_KIT_EJEMPLO)) {
      expect(c.estado).toBe(estado);
      expect(c.armado).not.toHaveProperty('kit');
      expect(c.armado.piezas.some((p) => p.uid === c.pieza), estado).toBe(estado !== 'falta');
      expect(etapasDe(G)[c.etapa]!.piezas).toContain(c.pieza);
      expect(leerGrafo(serializarGrafo(c.armado), (t) => !!def(t))).toMatchObject({ ok: true, grafo: c.armado });
    }
  });
  it('la comparación de ejemplo cuadra, y cada cosa que no cuadra se dice', () => {
    const { armado, comparacion: c } = KIT_A_MEDIAS_EJEMPLO;
    expect(erroresDeComparacion(c, G, armado)).toEqual([]);
    expect([c.etapas.map(hechasDe), etapaActual(c.etapas), etapaActual(c.etapas.slice(0, 2))]).toEqual([[2, 2, 0, 0], 2, null]);
    const mal = (cambio: (x: typeof c) => void) => {
      const x = structuredClone(c);
      cambio(x);
      return erroresDeComparacion(x, G, armado).join(' · ');
    };
    expect(mal((x) => x.etapas.reverse())).toMatch(/en su orden/);
    expect(mal((x) => (x.actual = 3))).toMatch(/etapa actual/);
    expect(mal((x) => (x.etapas[0]!.piezas[0]!.motivo = 'no'))).toMatch(/hecha y trae un motivo/);
    expect(mal((x) => (x.etapas[2]!.piezas[0]!.motivo = null))).toMatch(/no dice por qué/);
    expect(mal((x) => (x.etapas[2]!.piezas[0]!.puesta = 'x1'))).toMatch(/falta y dice cuál es/);
    expect(mal((x) => (x.etapas[0]!.piezas[0]!.puesta = 't1'))).toMatch(/ya cuenta por otra/);
    expect(mal((x) => (x.etapas[0]!.piezas[0]!.puesta = 'zz'))).toMatch(/no está armada/);
    expect(mal((x) => (x.deMas = []))).toMatch(/de más/);
    expect(mal((x) => (x.etapas[2]!.piezas[0]!.detalle = { tipo: 'lugar', distanciaMm: 25, giroGrados: 0 }))).toMatch(/no es de su estado/);
    expect(mal((x) => (x.etapas[2]!.piezas[0]!.detalle = { tipo: 'ocupado', pieza: 'b1' }))).toMatch(/no es de las de más/);
    expect(mal((x) => (x.etapas[2]!.piezas[0]!.detalle = { tipo: 'ocupado', pieza: 'x1' }))).toBe('');
    expect(mal((x) => (x.etapas[2]!.piezas[0]!.firma = 'p1'))).toMatch(/otro tipo/);
    // Una pieza que el juego ya no tiene es un hueco: no se pide.
    expect(mal((x) => (x.huecos.push('v1'), x.etapas[3]!.piezas.pop()))).toBe('');
  });
  it('las iguales se juntan en la lista, con cuántas quedan por hacer', () => {
    const rueda = (pieza: string, estado: 'hecha' | 'falta') => ({ pieza, estado, puesta: estado === 'hecha' ? pieza : null, motivo: estado === 'hecha' ? null : 'Falta.', firma: 'rueda' });
    const eje = { ...rueda('e', 'falta'), firma: 'eje' };
    const r = juntarIguales({ id: 'x', nombre: 'X', piezas: [rueda('a', 'hecha'), eje, rueda('b', 'falta'), rueda('c', 'falta'), rueda('d', 'falta')] });
    expect(r.map((g) => [g.firma, g.piezas.map((p) => p.pieza).join(''), g.sinHacer])).toEqual([['rueda', 'abcd', 3], ['eje', 'e', 1]]);
  });
  it('el sitio del pistón se puede aplicar, y uno que ya no vale dice por qué', () => {
    const { armado, sitio } = SITIO_PISTON_EJEMPLO;
    expect(sitio.uniones).toHaveLength(2);
    expect(problemaDeSitio(sitio, armado)).toBeNull();
    expect(problemaDeSitio(sitio, G)).toMatch(/uid ya lo usa/);
    expect(problemaDeSitio({ ...sitio, uniones: [G.uniones.find((u) => u.uid === 'u7')!] }, armado)).toMatch(/una unión no va/);
    expect(problemaDeSitio({ ...sitio, uniones: [{ ...sitio.uniones[0]!, uid: 'u3' }] }, armado)).toMatch(/ya está usado/);
    expect(problemaDeSitio({ ...sitio, cables: [{ uid: 'e9', desde: 't1', hasta: 'm1' }] }, armado)).toMatch(/un cable/);
    expect(problemaDeSitio({ ...sitio, controles: [{ pieza: 'm1', accion: 'acelerar', invertir: false }] }, armado)).toMatch(/un control/);
  });
});
