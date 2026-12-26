// F19 · BL-T19-CONTRATOS (D-172 a D-181): las piezas de la transmisión y sus ajustes, el árbol de giro, las marchas, lo que limita, las cifras y lo que se mueve al manejar.
import { describe, expect, it } from 'vitest';
import { cargarCatalogo, CATALOGO_F13 } from '../../../src/catalogo';
import { conectoresDePieza } from '../../../src/catalogo/conectores';
import { erroresDePieza, type DefinicionPieza } from '../../../src/contratos/catalogo';
import type { Vec3 } from '../../../src/contratos/comunes';
import { CLASES_CONECTOR, erroresDeConectores, parejaDeConectores, parejaUnidaBienFormada } from '../../../src/contratos/conectores';
import {
  ARBOL_TRANSMISION_EJEMPLO,
  CAJA_ARMADA_EJEMPLO,
  CAJA_ARMADA_ESPERADA,
  CASOS_CASI_CAJA_EJEMPLO,
  CARRO_CONVERTIDOR_EJEMPLO,
  CARRO_TRANSMISION_EJEMPLO,
  CASOS_TRANSMISION_EJEMPLO,
  PIEZAS_CAJA_ARMADA_EJEMPLO,
  PIEZAS_TRANSMISION_EJEMPLO,
  UIDS_TRANSMISION,
} from '../../../src/contratos/ejemplos';
import { hojaTransmision } from '../../../src/contratos/stats';
import {
  camposAMano,
  CAMPOS_A_LA_MEDIDA,
  CAMPOS_TRANSMISION,
  configALaMedida,
  configCompleta,
  configTransmisionQueVale,
  avisoDeAngulo,
  avisoDeLargo,
  causaDeUso,
  impideColocar,
  LARGO_CARDAN_M,
  leerMarcha,
  marchaTras,
  marchaValida,
  MAX_MARCHAS,
  MODO_MARCHA_INICIAL,
  MOTIVOS_FALTA,
  nodosDeGiro,
  nombreMarcha,
  ORDEN_DE_PONER,
  origenDeMedidas,
  PAPELES_TRANSMISION,
  pedidoMarchaBienFormado,
  piezaQueLimita,
  piezasPorPoner,
  problemasDeArbol,
  RANGOS_CONFIG_TRANSMISION,
  TOLERANCIA_SEMIEJE_M,
  valorTransmisionVale,
  type ArbolGiro,
  type AvisoAlColocar,
  type CampoTransmision,
  type UsoPieza,
} from '../../../src/contratos/transmision';
import type { GrafoVehiculo, Union } from '../../../src/contratos/vehiculo';
import { MOTIVOS_RIGIDA, razonSinViva } from '../../../src/contratos/vivos';
import { repartirVivas, vigilarVivas } from '../../../src/fisica/vivos';
import { arbolesDeGiro, crearTransmision } from '../../../src/transmision';
import { vecTransformado } from './ayudas';

const def = cargarCatalogo({ ...CATALOGO_F13, piezas: [...CATALOGO_F13.piezas, ...PIEZAS_TRANSMISION_EJEMPLO, ...PIEZAS_CAJA_ARMADA_EJEMPLO] }).obtener;
const porPapel = (papel: string): DefinicionPieza => PIEZAS_TRANSMISION_EJEMPLO.find((d) => d.piezaTransmision?.papel === papel)!;

describe('las piezas de la transmisión (D-174)', () => {
  it('las cuatro, el motor con brida, el collarín y la brida chica cumplen el contrato, y no están en el juego', () => {
    expect(PIEZAS_TRANSMISION_EJEMPLO.flatMap((d) => d.piezaTransmision?.papel ?? [])).toEqual([...PAPELES_TRANSMISION]);
    for (const d of [...PIEZAS_TRANSMISION_EJEMPLO, ...PIEZAS_CAJA_ARMADA_EJEMPLO]) expect(erroresDePieza(d), d.id).toEqual([]);
    expect(CATALOGO_F13.piezas.filter((d) => d.piezaTransmision || d.collarin || d.categoria === 'transmision-armada' || d.conectores?.some((c) => c.clase === 'brida'))).toEqual([]);
  });
  it('una mal hecha dice qué tiene', () => {
    const caja = porPapel('caja');
    const con = (mas: object) => erroresDePieza({ ...caja, piezaTransmision: { ...caja.piezaTransmision, ...mas } as DefinicionPieza['piezaTransmision'] }).join(' ');
    expect(con({ papel: 'turbina' })).toMatch(/papel/);
    expect(con({ salidas: ['nada'] })).toMatch(/«nada»/);
    expect(con({ salidas: ['z+'] })).toMatch(/repite/);
    expect(con({ salidas: ['z-', 'z+'] })).toMatch(/una salida/);
    expect(con({ fabrica: { ...caja.piezaTransmision!.fabrica, marchas: [] } })).toMatch(/marchas/);
    expect(con({ fabrica: { ...caja.piezaTransmision!.fabrica, coronaMm: 200 } })).toMatch(/otra pieza/);
    expect(erroresDePieza({ ...caja, piezaTransmision: undefined }).join(' ')).toMatch(/piezaTransmision/);
    expect(erroresDePieza({ ...caja, categoria: 'estructura' }).join(' ')).toMatch(/piezaTransmision/);
    const collarin = PIEZAS_CAJA_ARMADA_EJEMPLO[0]!;
    for (const x of [0, -1, NaN, Infinity]) expect(erroresDePieza({ ...collarin, collarin: { carreraM: x, parMaxNm: 5 } }).join(' ')).toMatch(/collarín/);
  });
  it('cada campo es de una sola pieza, y los límites entran justos', () => {
    const todos = Object.values(CAMPOS_TRANSMISION).flat() as CampoTransmision[];
    expect(new Set(todos).size).toBe(todos.length);
    for (const [campo, r] of Object.entries(RANGOS_CONFIG_TRANSMISION)) {
      const vale = (x: unknown) => valorTransmisionVale(campo as CampoTransmision, x);
      expect([r.min, r.max].map(vale), campo).toEqual([true, true]);
      expect([r.min - r.paso, r.max + r.paso, NaN, Infinity, String(r.min), null].some(vale), campo).toBe(false);
    }
    expect(valorTransmisionVale('embragueDiscos', 1.5)).toBe(false);
    expect(valorTransmisionVale('marchas', Array(MAX_MARCHAS).fill(1))).toBe(true);
    for (const x of [[], Array(MAX_MARCHAS + 1).fill(1), [1, NaN], [0], '1', { length: 1, 0: 1 }]) expect(valorTransmisionVale('marchas', x)).toBe(false);
  });
  it('de lo escrito quedan solo los campos de esa pieza que valen', () => {
    expect(configTransmisionQueVale({ relacionFinal: 4.1, coronaMm: 1e9, marchas: [1], ajeno: 1 }, 'diferencial')).toEqual({ config: { relacionFinal: 4.1 }, quitados: 3 });
    // De un tipo que no está en el catálogo no se sabe el papel: se guarda lo que valga.
    expect(configTransmisionQueVale({ relacionFinal: 4.1, marchas: [1], ajeno: 1 }, undefined)).toEqual({ config: { relacionFinal: 4.1, marchas: [1] }, quitados: 1 });
    for (const x of [null, 7, 'a', [], [1]]) expect(configTransmisionQueVale(x, 'caja')).toEqual({ config: null, quitados: 1 });
    const conProto = JSON.parse('{"__proto__":{"relacionFinal":3},"constructor":1}') as unknown;
    expect(configTransmisionQueVale(conProto, undefined)).toEqual({ config: null, quitados: 2 });
  });
  it('«A la medida» quita lo puesto a mano y deja lo elegido; manda lo propio, luego el motor y al final la fábrica', () => {
    const propia = { engraneTamanoMm: 120, marchas: [3, 1] };
    expect(camposAMano(propia)).toEqual(['engraneTamanoMm']);
    expect(camposAMano(undefined)).toEqual([]);
    expect(configALaMedida(propia)).toEqual({ marchas: [3, 1] });
    expect(configALaMedida({ engraneTamanoMm: 120 })).toBeNull();
    const caja = porPapel('caja').piezaTransmision!;
    if (caja.papel !== 'caja') throw new Error('no es la caja');
    expect(configCompleta<'caja'>(caja.fabrica, { engraneTamanoMm: 120 }, { engraneTamanoMm: 100, engraneAnchoMm: 40, coronaMm: 300 })).toEqual({ ...caja.fabrica, engraneTamanoMm: 120, engraneAnchoMm: 40 });
    expect(origenDeMedidas('caja', propia)).toEqual([{ campo: 'engraneTamanoMm', origen: 'mano' }, { campo: 'engraneAnchoMm', origen: 'motor' }]);
    expect(PAPELES_TRANSMISION.flatMap((p) => origenDeMedidas(p, undefined).map((x) => x.campo)).sort()).toEqual([...CAMPOS_A_LA_MEDIDA].sort());
    for (const c of CAMPOS_A_LA_MEDIDA) expect(c in RANGOS_CONFIG_TRANSMISION).toBe(true);
  });
});

describe('lo que se dice al colocar', () => {
  it('el cardán avisa pasados 20° y no se pone pasados 30°, ni fuera de su largo', () => {
    const angulo = (g: number) => (avisoDeAngulo(g) ? impideColocar(avisoDeAngulo(g)!) : null);
    expect([0, 20, 20.1, 30, 30.1, NaN].map(angulo)).toEqual([null, null, false, false, true, true]);
    const largo = (m: number) => (avisoDeLargo(m) ? impideColocar(avisoDeLargo(m)!) : null);
    expect([0.24, 0.25, 3, 3.1, NaN].map(largo)).toEqual([true, null, null, true, true]);
  });
  it('un diferencial sin ruedas se puede poner; cerrar un círculo o usar una pieza simple, no', () => {
    const avisos: AvisoAlColocar[] = [{ codigo: 'sin-ruedas', faltaM: -0.7 }, { codigo: 'ciclo', piezas: ['c1', 'd1'] }, { codigo: 'brida', pieza: 'x1' }];
    expect(avisos.map(impideColocar)).toEqual([false, true, true]);
  });
});

describe('la brida y el eje fijo (D-173, D-177)', () => {
  const c = (clase: (typeof CLASES_CONECTOR)[number], radioM = 0.01) => ({ clase, radioM });
  it('una brida se atornilla a otra brida, de cualquier tamaño, y a nada más', () => {
    expect(parejaDeConectores(c('brida', 0.03), c('brida', 0.05))).toEqual({ encaja: true, union: 'fija' });
    for (const otra of CLASES_CONECTOR.filter((x) => x !== 'brida')) {
      expect(parejaDeConectores(c('brida'), c(otra))).toMatchObject({ encaja: false, codigo: 'brida-y-otro' });
      expect(parejaDeConectores(c(otra), c('brida'))).toMatchObject({ encaja: false, codigo: 'brida-y-otro' });
    }
  });
  it('«Fijo al eje» cambia solo el eje en su agujero, y sigue pidiendo que quepa', () => {
    for (const a of CLASES_CONECTOR)
      for (const b of CLASES_CONECTOR) {
        const [normal, fijo] = [parejaDeConectores(c(a), c(b)), parejaDeConectores(c(a), c(b), { fijoAlEje: true })];
        if ([a, b].includes('eje') && [a, b].includes('agujero')) expect([normal.encaja && normal.union, fijo]).toEqual(['bisagra', { encaja: true, union: 'fija' }]);
        else expect(fijo).toEqual(normal);
      }
    expect(parejaDeConectores(c('eje', 0.02), c('agujero'), { fijoAlEje: true })).toMatchObject({ encaja: false, codigo: 'muy-grueso' });
  });
  it('en un plano, el eje en su agujero vale suelto o fijo; lo demás, solo con su unión', () => {
    const vale = (a: string, b: string, tipo: Union['tipo'], fijoAlEje?: unknown) => parejaUnidaBienFormada({ a: { id: 'x', clase: a }, b: { id: 'y', clase: b }, ...(fijoAlEje === undefined ? {} : { fijoAlEje }) }, { tipo, a: { pieza: 'p', punto: 'x' }, b: { pieza: 'q', punto: 'y' } });
    expect([vale('agujero', 'eje', 'fija', true), vale('eje', 'agujero', 'fija', true), vale('eje', 'agujero', 'bisagra'), vale('brida', 'brida', 'fija')]).toEqual([true, true, true, true]);
    // La marca tiene que estar, valer true y ser de un eje en su agujero.
    expect([vale('agujero', 'eje', 'fija'), vale('agujero', 'eje', 'fija', 1), vale('agujero', 'eje', 'bisagra', true), vale('brida', 'brida', 'fija', true), vale('pasador', 'agujero', 'fija', true)]).toEqual([false, false, false, false, false]);
    expect([vale('agujero', 'eje', 'corredera'), vale('brida', 'brida', 'bisagra'), vale('brida', 'eje', 'fija'), vale('pasador', 'agujero', 'bisagra')]).toEqual([false, false, false, false]);
  });
});

describe('los ejemplos', () => {
  const casos: { nombre: string; grafo: GrafoVehiculo; arbol?: ArbolGiro }[] = [
    { nombre: 'entero', grafo: CARRO_TRANSMISION_EJEMPLO, arbol: ARBOL_TRANSMISION_EJEMPLO },
    { nombre: 'convertidor', grafo: CARRO_CONVERTIDOR_EJEMPLO, arbol: ARBOL_TRANSMISION_EJEMPLO },
    ...CASOS_TRANSMISION_EJEMPLO,
    { nombre: 'caja armada', grafo: CAJA_ARMADA_EJEMPLO },
    ...CASOS_CASI_CAJA_EJEMPLO.map(({ nombre, grafo }) => ({ nombre, grafo })),
  ];
  /** Un punto o un conector de una pieza, en el marco del vehículo. */
  const sitio = (g: GrafoVehiculo, uid: string, id: string): { posicion: Vec3; eje: Vec3 } => {
    const p = g.piezas.find((x) => x.uid === uid)!;
    const d = def(p.tipo)!;
    const c = conectoresDePieza(d, p).find((x) => x.id === id) ?? d.puntosUnion.filter((x) => x.id === id).map((x) => ({ posicion: x.posicion, eje: x.normal }))[0];
    if (!c) throw new Error(`${uid} no tiene ${id}`);
    return vecTransformado(p, c.posicion, c.eje);
  };
  const lejos = (a: Vec3, b: Vec3) => Math.hypot(...a.map((x, i) => x - b[i]!));

  it.each(casos)('$nombre: sus piezas existen, no repite ids y sus bridas atornilladas están en el mismo punto, cara a cara', ({ grafo }) => {
    const ids = [...grafo.piezas, ...grafo.uniones, ...(grafo.giros ?? [])].map((x) => x.uid);
    expect(new Set(ids).size).toBe(ids.length);
    for (const p of grafo.piezas) {
      expect(def(p.tipo), p.tipo).toBeDefined();
      expect(erroresDeConectores(conectoresDePieza(def(p.tipo)!, p)), p.uid).toEqual([]);
    }
    for (const u of grafo.uniones.filter((x) => x.conector?.a.clase === 'brida')) {
      const [a, b] = [sitio(grafo, u.a.pieza, u.conector!.a.id), sitio(grafo, u.b.pieza, u.conector!.b.id)];
      expect(lejos(a.posicion, b.posicion), u.uid).toBeLessThan(1e-6);
      expect(a.eje.reduce((s, x, i) => s + x * b.eje[i]!, 0), u.uid).toBeCloseTo(-1);
    }
  });
  it('en el carro entero, el cardán y los semiejes caben en sus límites', () => {
    const g = CARRO_TRANSMISION_EJEMPLO;
    const U = UIDS_TRANSMISION;
    const cardan = lejos(sitio(g, U.cardan, 'z+').posicion, sitio(g, U.diferencial, 'z+').posicion);
    expect(cardan).toBeGreaterThanOrEqual(LARGO_CARDAN_M.min);
    expect(cardan).toBeLessThanOrEqual(LARGO_CARDAN_M.max);
    for (const x of g.giros!.slice(1)) {
      const [a, b] = [sitio(g, x.a.pieza, x.a.brida).posicion, sitio(g, x.b.pieza, x.b.brida).posicion];
      expect([Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2])].every((d) => d <= TOLERANCIA_SEMIEJE_M), x.uid).toBe(true);
    }
  });
  it.each(casos.filter((c) => c.arbol))('$nombre: el árbol esperado vale, y cada tramo y cada pieza que nombra están en el vehículo', ({ grafo, arbol }) => {
    expect(problemasDeArbol(arbol!)).toEqual([]);
    const hay = (uid: string) => grafo.piezas.some((p) => p.uid === uid);
    for (const n of nodosDeGiro(arbol!.raiz)) {
      expect(hay(n.pieza)).toBe(true);
      for (const s of n.salidas) {
        const tramo = (s.llega!.por === 'union' ? grafo.uniones : grafo.giros!).find((x) => x.uid === s.llega!.uid)!;
        expect([tramo.a.pieza, tramo.b.pieza].sort(), s.llega!.uid).toEqual([n.pieza, s.pieza].sort());
      }
    }
    if (arbol!.falta) expect([hay(arbol!.falta.pieza), arbol!.falta.motivo]).toEqual([true, MOTIVOS_FALTA[arbol!.falta.codigo]]);
  });
  it('hay un caso por cada pieza que falta, el ciclo y la rota', () => {
    expect(CASOS_TRANSMISION_EJEMPLO.map((c) => c.arbol.falta!.codigo)).toEqual(['falta-acople', 'falta-caja', 'falta-cardan', 'falta-diferencial', 'falta-caja', 'falta-rueda', 'ciclo', 'rota']);
  });
  it('la caja armada son 11 piezas en ejes a 150 mm, y sus dientes dan 2 a 1 y 1 a 1', () => {
    const g = CAJA_ARMADA_EJEMPLO;
    expect(g.piezas).toHaveLength(11);
    const cuantas = Object.fromEntries([...new Set(g.piezas.map((p) => p.tipo))].map((t) => [t, g.piezas.filter((p) => p.tipo === t).length]));
    expect(cuantas).toEqual({ 'viga-chica': 2, 'eje-chico': 2, 'engranaje-chico': 4, collarin: 1, 'brida-chica': 2 });
    for (const u of g.uniones.filter((x) => x.conector)) {
      // Cada agujero está sobre la línea de su eje.
      const [a, b] = [sitio(g, u.a.pieza, u.conector!.a.id), sitio(g, u.b.pieza, 'eje')];
      expect(Math.hypot(a.posicion[0] - b.posicion[0], a.posicion[1] - b.posicion[1]), u.uid).toBeLessThan(1e-6);
      expect(Math.abs(a.eje[2] * b.eje[2])).toBeCloseTo(1);
      expect(parejaUnidaBienFormada(u.conector, u)).toBe(true);
    }
    const pares = g.uniones.filter((u) => u.tipo === 'engranaje').map((u) => [u.a.pieza, u.b.pieza].map((uid) => g.piezas.find((p) => p.uid === uid)!.medidas!.dientes!));
    expect(pares.map(([mueve, movido]) => movido! / mueve!)).toEqual(CAJA_ARMADA_ESPERADA.marchas.map((m) => m.relacion));
    for (const [a, b] of pares) expect(((a! + b!) * 6.25) / 2).toBe(150);
  });
  it('en cada «casi una caja», lo que se marca y lo que lo arregla están en el vehículo', () => {
    for (const { nombre, grafo, casi } of CASOS_CASI_CAJA_EJEMPLO) {
      const hay = (uid: string) => [...grafo.piezas, ...grafo.uniones].some((x) => x.uid === uid);
      const a = casi.arreglo!;
      expect([hay(casi.pieza), a.que === 'poner' ? hay(a.eje) && def(a.tipo) !== undefined : hay(a.union)], nombre).toEqual([true, true]);
    }
  });
  it('lo que falta en cada caso es lo que no está, en el orden de ponerlo', () => {
    for (const { nombre, grafo, arbol } of CASOS_TRANSMISION_EJEMPLO.filter((c) => c.arbol.falta!.porPoner)) {
      const puestas = Object.fromEntries(PAPELES_TRANSMISION.flatMap((papel) => grafo.piezas.filter((p) => def(p.tipo)!.piezaTransmision?.papel === papel).map((p) => [papel, p.uid])));
      expect(arbol.falta!.porPoner, nombre).toEqual(piezasPorPoner(arbol.motor, puestas));
    }
    expect(piezasPorPoner('m', {}).map((x) => x.papel)).toEqual([...ORDEN_DE_PONER]);
    expect(piezasPorPoner('m', { acople: 'a', caja: 'c', cardan: 'k', diferencial: 'd' })).toEqual([]);
  });
});

describe('el árbol de giro (D-173)', () => {
  const con = (cambiar: (a: ArbolGiro) => void): string => {
    const a = structuredClone(ARBOL_TRANSMISION_EJEMPLO);
    cambiar(a);
    return problemasDeArbol(a).join(' ');
  };
  it('los nodos salen de la pieza de antes a la de después', () => {
    expect(nodosDeGiro(ARBOL_TRANSMISION_EJEMPLO.raiz).map((n) => n.pieza)).toEqual(['m1', 'a1', 'c1', 'k1', 'd1', 'r3', 'r4']);
  });
  it('uno mal armado dice qué tiene', () => {
    expect(con((a) => (a.motor = 'otro'))).toMatch(/su motor/);
    expect(con((a) => (a.raiz.salidas[0]!.papel = 'caja'))).toMatch(/caja no va después de motor/);
    expect(con((a) => a.raiz.salidas.push(structuredClone(a.raiz.salidas[0]!)))).toMatch(/dos veces.*más de una salida/);
    expect(con((a) => (a.raiz.salidas[0]!.llega = null))).toMatch(/por dónde/);
    expect(con((a) => a.ruedas.pop())).toMatch(/sus ruedas/);
    expect(con((a) => (a.falta = CASOS_TRANSMISION_EJEMPLO[0]!.arbol.falta))).toMatch(/sus ruedas/);
    const sinNada = structuredClone(CASOS_TRANSMISION_EJEMPLO[1]!.arbol);
    sinNada.falta = null;
    expect(problemasDeArbol(sinNada)).toEqual(['no mueve ruedas y no dice qué falta']);
  });
});

describe('las marchas (D-179)', () => {
  it('van en el orden R, N, 1, 2… sin pasarse', () => {
    const subir = [-1, 0, 1, 2, 3].map((m) => marchaTras(m, 'subir', 3));
    const bajar = [-1, 0, 1, 2, 3].map((m) => marchaTras(m, 'bajar', 3));
    expect([subir, bajar]).toEqual([[0, 1, 2, 3, 3], [-1, -1, 0, 1, 2]]);
    expect([marchaTras(1, 3, 3), marchaTras(1, 4, 3), marchaTras(1, NaN, 3), marchaTras(1, -2, 3)]).toEqual([3, 1, 1, 1]);
    expect([-1, 0, 1, 7].map(nombreMarcha)).toEqual(['R', 'N', '1', '7']);
    for (let m = -1; m <= MAX_MARCHAS; m++) expect(leerMarcha(nombreMarcha(m))).toBe(m);
    expect([leerMarcha(' r '), leerMarcha('n'), ...['', '0', '-1', '10', '1.5', 'x', '1e0'].map(leerMarcha)]).toEqual([-1, 0, null, null, null, null, null, null, null]);
  });
  it('el carro empieza en automático (D-185)', () => {
    expect(MODO_MARCHA_INICIAL).toBe('automatico');
  });
  it('una marcha es un entero de la caja', () => {
    expect([-1, 0, MAX_MARCHAS, 'subir', 'bajar'].every(pedidoMarchaBienFormado)).toBe(true);
    for (const x of [-2, MAX_MARCHAS + 1, 1.5, NaN, Infinity, '1', null, undefined, {}, [1]]) expect(pedidoMarchaBienFormado(x), String(x)).toBe(false);
    expect([marchaValida(3, 2), marchaValida(2, 2)]).toEqual([false, true]);
  });
});

describe('lo que limita y las cifras', () => {
  const uso = (pieza: string, x: number): UsoPieza => ({ pieza, papel: 'caja', llega: x * 100, aguanta: 100, unidad: 'N·m', uso: x });
  it('limita la de más uso; empatadas, la de antes; una cifra rota no cuenta', () => {
    expect(piezaQueLimita([uso('a', 0.2), uso('b', 0.9), uso('c', 0.9), uso('d', NaN), uso('e', Infinity)])?.pieza).toBe('b');
    expect(piezaQueLimita([])).toBeNull();
    expect([causaDeUso({ unidad: 'rpm' }), causaDeUso({ unidad: 'N·m' })]).toEqual(['gira', 'tuerce']);
  });
  it('cada cifra lleva unidad y dice qué la mueve; lo que no se puede calcular sale sin valor y con su motivo', () => {
    const falta = CASOS_TRANSMISION_EJEMPLO[1]!.arbol.falta!.motivo;
    const h = hojaTransmision(
      [
        { marcha: -1, relacion: 3.4, parRuedasNm: null, kmh: 20 },
        { marcha: 1, relacion: 3.6, parRuedasNm: NaN, kmh: Infinity },
        { marcha: 2, relacion: 2, parRuedasNm: 0, kmh: 0 },
      ],
      falta,
    );
    expect(h.marchas.map((m) => [m.marcha, m.relacion, m.velocidad.nombre, m.velocidad.valor, m.velocidad.unidad, m.velocidad.motivo, m.parRuedas.valor, m.parRuedas.motivo])).toEqual([
      [-1, 3.4, 'Velocidad en R', 20, 'km/h', undefined, null, falta],
      [1, 3.6, 'Velocidad en 1', null, 'km/h', falta, null, falta],
      [2, 2, 'Velocidad en 2', 0, 'km/h', undefined, 0, undefined],
    ]);
    expect(h.parRuedas).toMatchObject({ valor: 0, unidad: 'N·m' });
    expect(hojaTransmision([], falta).parRuedas).toMatchObject({ valor: null, motivo: falta });
    expect(hojaTransmision([1, 2].map((marcha) => ({ marcha, relacion: 1, parRuedasNm: marcha * 100, kmh: 1 }))).parRuedas.valor).toBe(200);
    for (const c of [h.parRuedas, ...h.marchas.flatMap((m) => [m.parRuedas, m.velocidad])]) expect(c.queLaMueve).toMatch(/[Ss]ube.*baja/);
  });
});

describe('los enganches nacen vacíos: nada cambia hasta que su bloque los llene', () => {
  it('ningún motor va por la transmisión armada y ninguna articulación se mueve al manejar', () => {
    const g = CARRO_TRANSMISION_EJEMPLO;
    expect(arbolesDeGiro(g, def)).toEqual([]);
    expect(crearTransmision(ARBOL_TRANSMISION_EJEMPLO, g, def, () => ({ parNm: () => 100, inerciaKgM2: 0.1, rpmCorte: 6000, ralentiRpm: 800 }))).toBeNull();
    const viva = { ...g, uniones: g.uniones.map((u) => (u.tipo === 'bisagra' ? { ...u, viva: true as const } : u)) };
    expect(repartirVivas(viva, def, new Set())).toEqual({ vivas: new Set(), rigidas: [] });
    expect(vigilarVivas(new Set(['u8'])).paso(new Map([['u8', 1e6]]), 10)).toEqual([]);
    expect([razonSinViva({}), razonSinViva({ vivasDecididas: true })]).toEqual(['de-antes', 'elegida']);
    for (const m of Object.values(MOTIVOS_RIGIDA)) expect(m).toMatch(/^[A-ZÁÉÍÓÚ].*\.$/);
  });
});
