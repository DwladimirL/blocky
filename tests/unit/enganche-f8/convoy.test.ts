// BL-T8-ENGANCHE: el convoy como un solo grafo copia (PA-18) y el enganche como máquina de estados. Puro: sin Rapier.
import { describe, expect, it } from 'vitest';
import { CONVOY_EJEMPLO, LOCOMOTORA_EJEMPLO, OVALO_EJEMPLO, PLANOS_CONVOY_EJEMPLO, TREN_ROTULA_EJEMPLO } from '../../../src/contratos/ejemplos';
import { DISTANCIA_ENGANCHE_M, erroresConvoy, FUERZA_ENGANCHE_DEFECTO_N, muestrearVia, prepararVia } from '../../../src/contratos/rieles';
import { armarGrafoConvoy, cadenaEnganchada, convoyEnFila, grafoConPrefijo, HUECO_FILA_M, nombreEnganche, prefijoCreacion } from '../../../src/rieles/convoy';
import { EnganchePrueba, fuerzaResorteEngancheN, usoEnganche } from '../../../src/rieles/enganche';
import { buscarPlano } from './ayudas';

const vacio = { nombre: 'vacío', piezas: [], uniones: [], cables: [], controles: [] };

describe('el grafo del convoy (PA-18)', () => {
  it('junta las creaciones con el prefijo de cada una (la primera sin prefijo) y sin ninguna unión entre ellas', () => {
    const a = armarGrafoConvoy(CONVOY_EJEMPLO, vacio, buscarPlano(PLANOS_CONVOY_EJEMPLO));
    const n = LOCOMOTORA_EJEMPLO.piezas.length;
    expect(a.grafo.piezas).toHaveLength(n + 2 * PLANOS_CONVOY_EJEMPLO[1]!.vehiculo.grafo.piezas.length);
    expect(new Set(a.grafo.piezas.map((p) => p.uid)).size).toBe(a.grafo.piezas.length);
    // La locomotora (la que se maneja) conserva sus uid: su lógica y su HUD citan las piezas igual que con ella sola.
    expect(a.piezasDe.get('locomotora')).toEqual(LOCOMOTORA_EJEMPLO.piezas.map((p) => p.uid));
    expect(a.piezasDe.get('vagon-2')!.every((u) => u.startsWith('vagon-2/'))).toBe(true);
    for (const u of a.grafo.uniones) expect(a.creacionDe.get(u.a.pieza)).toBe(a.creacionDe.get(u.b.pieza));
    for (const c of a.grafo.cables) expect(a.creacionDe.get(c.desde)).toBe(a.creacionDe.get(c.hasta));
    for (const c of a.grafo.controles) expect(a.creacionDe.has(c.pieza)).toBe(true);
    expect(prefijoCreacion(CONVOY_EJEMPLO, 'locomotora')).toBe('');
  });

  it('una creación `plano: null` es la del taller; ni el taller ni ningún plano cambian (D-11)', () => {
    const planos = structuredClone(PLANOS_CONVOY_EJEMPLO);
    const taller = structuredClone(TREN_ROTULA_EJEMPLO);
    const antes = JSON.stringify([planos, taller]);
    const convoy = { ...CONVOY_EJEMPLO, creaciones: CONVOY_EJEMPLO.creaciones.map((c, i) => (i === 0 ? { ...c, plano: null } : c)) };
    const a = armarGrafoConvoy(convoy, taller, buscarPlano(planos));
    expect(a.piezasDe.get('locomotora')).toHaveLength(TREN_ROTULA_EJEMPLO.piezas.length);
    a.grafo.piezas[0]!.posicion[0] = 99;
    a.grafo.piezas[a.grafo.piezas.length - 1]!.uid = 'cambiado';
    expect(JSON.stringify([planos, taller])).toBe(antes);
  });

  it('las soldaduras y los nombres también llevan el prefijo (dos vagones iguales no quedan soldados entre sí) y la lógica va solo en la primera', () => {
    const conSoldadura = { ...structuredClone(LOCOMOTORA_EJEMPLO), logica: { bloques: [] } as never };
    conSoldadura.piezas[0]!.soldadura = 's1';
    conSoldadura.piezas[0]!.nombre = 'Frente';
    const g = grafoConPrefijo(conSoldadura, 'v/');
    expect(g.piezas[0]!.soldadura).toBe('v/s1');
    expect(g.piezas[0]!.nombre).toBe('v/Frente');
    expect(g.logica).toBeUndefined();
    expect(grafoConPrefijo(conSoldadura, '').logica).toBeDefined();
  });

  it('un plano que no existe no arma el convoy, y `erroresConvoy` lo dice antes', () => {
    expect(() => armarGrafoConvoy(CONVOY_EJEMPLO, vacio, () => null)).toThrow(/no existe/);
    expect(erroresConvoy(prepararVia(OVALO_EJEMPLO), CONVOY_EJEMPLO, () => false).some((e) => /no existe/.test(e))).toBe(true);
    expect(erroresConvoy(prepararVia(OVALO_EJEMPLO), CONVOY_EJEMPLO)).toEqual([]);
  });
});

describe('en fila sobre la vía', () => {
  it('pone cada creación detrás de la anterior con un hueco menor que la distancia de enganche, y las engancha en orden', () => {
    const prep = prepararVia(OVALO_EJEMPLO);
    const c = convoyEnFila(prep, { tramo: 'b', distanciaM: 1, sentido: 1 }, [
      { id: 'l', plano: 'pl', atrasM: 0.8, adelanteM: 0.8 },
      { id: 'v1', plano: 'pv', atrasM: 0.8, adelanteM: 0.8 },
      { id: 'v2', plano: 'pv', atrasM: 0.8, adelanteM: 0.8 },
    ])!;
    expect(c.enganches.map((g) => [g.a.creacion, g.a.lado, g.b.creacion, g.b.lado])).toEqual([
      ['l', 'atras', 'v1', 'delante'],
      ['v1', 'atras', 'v2', 'delante'],
    ]);
    expect(c.enganches.every((g) => g.fuerzaMaxN === FUERZA_ENGANCHE_DEFECTO_N)).toBe(true);
    expect(HUECO_FILA_M).toBeLessThan(DISTANCIA_ENGANCHE_M);
    // De centro a centro, a lo largo de la vía: largo de la creación + hueco.
    const p = c.creaciones.map((x) => muestrearVia(prep, x.inicio)!.posicion);
    expect(Math.hypot(p[0]![0] - p[1]![0], p[0]![2] - p[1]![2])).toBeCloseTo(1.6 + HUECO_FILA_M, 1);
    expect(erroresConvoy(prep, c)).toEqual([]);
  });

  it('si el tren no cabe en la vía, no hay convoy', () => {
    const prep = prepararVia(OVALO_EJEMPLO);
    const muchas = Array.from({ length: 40 }, (_, i) => ({ id: `c${i}`, plano: 'p', atrasM: 1, adelanteM: 1 }));
    expect(convoyEnFila(prep, { tramo: 'a', distanciaM: 1, sentido: 1 }, muchas)).toBeNull();
  });

  it('la cadena enganchada sigue los enganches por los dos lados y se corta en uno suelto', () => {
    expect([...cadenaEnganchada(CONVOY_EJEMPLO, 'locomotora', () => true)].sort()).toEqual(['locomotora', 'vagon-1', 'vagon-2']);
    expect([...cadenaEnganchada(CONVOY_EJEMPLO, 'locomotora', (id) => id !== 'g2')].sort()).toEqual(['locomotora', 'vagon-1']);
    expect([...cadenaEnganchada(CONVOY_EJEMPLO, 'vagon-2', (id) => id !== 'g1')].sort()).toEqual(['vagon-1', 'vagon-2']);
    expect(nombreEnganche(CONVOY_EJEMPLO.enganches[0]!, (c) => c.toUpperCase())).toBe('LOCOMOTORA → VAGON-1');
  });
});

describe('el enganche: se engancha al tocarse, se suelta al pasar lo que aguanta (D-17) y vuelve a engancharse', () => {
  const g = { id: 'g', a: { creacion: 'a', lado: 'atras' as const }, b: { creacion: 'b', lado: 'delante' as const }, fuerzaMaxN: 1000 };
  const paso = (e: EnganchePrueba, separacionM: number, ritmoMs = 0) => e.paso({ separacionM, ritmoMs, masaAKg: 400, masaBKg: 300, dt: 1 / 60 });

  it('esperando, se engancha cuando los extremos quedan a la distancia de enganche o menos; tira estirado y empuja encimado', () => {
    const e = new EnganchePrueba(g);
    expect(paso(e, DISTANCIA_ENGANCHE_M + 0.1).fuerzaN).toBe(0);
    expect(e.estado).toBe('esperando');
    expect(paso(e, 0.2).seEngancho).toBe(true);
    expect(e.estado).toBe('enganchado');
    expect(paso(e, 0.201).fuerzaN).toBeGreaterThan(0);
    expect(paso(e, 0.199).fuerzaN).toBeLessThan(0);
    expect(e.leer()).toMatchObject({ id: 'g', estado: 'enganchado', fuerzaMaxN: 1000 });
  });

  it('pasado `fuerzaMaxN` se suelta (una vez), no se vuelve a enganchar hasta alejarse y tocarse de nuevo; los topes empujan si se enciman', () => {
    const e = new EnganchePrueba(g);
    paso(e, 0.2);
    // Un estiramiento que pide más de 1000 N.
    const estirar = 1001 / fuerzaResorteEngancheN(1, 0, 400, 300);
    const r = paso(e, 0.2 + estirar * 1.01);
    expect(r.seSolto).toBe(true);
    expect(e.estado).toBe('suelto');
    expect(Math.abs(e.fuerzaAlSoltarN!)).toBeGreaterThan(1000);
    // Todavía cerca: no se engancha (no se suelta y engancha en cada paso).
    expect(paso(e, 0.25).seEngancho).toBe(false);
    // Encimados y sueltos: los topes los separan, pero no es fuerza del enganche.
    const tope = paso(e, -0.05);
    expect(tope.fuerzaN).toBe(0);
    expect(tope.topeN!).toBeLessThan(0);
    // Se aleja y vuelve: se engancha.
    paso(e, 1);
    expect(paso(e, 0.2).seEngancho).toBe(true);
    expect(usoEnganche({ fuerzaN: -500, fuerzaMaxN: 1000 })).toBe(0.5);
    e.reiniciar();
    expect(e.estado).toBe('esperando');
    expect(e.fuerzaAlSoltarN).toBeNull();
  });
});
