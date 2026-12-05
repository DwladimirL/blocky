// BL-T8-ENGANCHE: el convoy en la física. Una locomotora y dos vagones guardados aparte (4b) se ponen en la misma vía, se enganchan y la locomotora los arrastra;
// la fuerza del enganche es la masa de lo que arrastra por su aceleración (más su rodadura); pasado `fuerzaMaxN` se suelta con aviso y se vuelve a enganchar al tocarse;
// y ningún plano cambia (D-11). Las vías salen de las constantes del contrato.
import { beforeAll, describe, expect, it } from 'vitest';
import { ESCENARIO_CONVOY_EJEMPLO, OVALO_EJEMPLO, PLANOS_CONVOY_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { EscenarioMundo } from '../../../src/contratos/mundo';
import type { ConvoyEnVia, Via } from '../../../src/contratos/rieles';
import { DISTANCIA_ENGANCHE_M, largoTramoM, PENDIENTE_MAX_PCT, prepararVia, RANGO_FUERZA_ENGANCHE_N, TOLERANCIA_ANCHO_M } from '../../../src/contratos/rieles';
import { convoyEnFila } from '../../../src/rieles/convoy';
import { filaDePlano } from '../../../src/ui/convoy';
import { Convoy, crucero, def, encadenar, escenarioCon, iniciarRapier, pendienteExacta } from './ayudas';

beforeAll(async () => {
  await iniciarRapier();
});

const largoVia = (v: Via) => v.tramos.reduce((s, t) => s + largoTramoM(t), 0);
type ConConvoy = EscenarioMundo & { convoy: ConvoyEnVia };

/** La locomotora y dos vagones de los planos de ejemplo, en fila al principio de `via` (tramo t0), con `fuerzaMaxN` en sus enganches. */
function enFila(via: Via, fuerzaMaxN?: number, distanciaM = 6): ConConvoy {
  const [loco, vagon] = PLANOS_CONVOY_EJEMPLO.map((p) => filaDePlano(p, def));
  const convoy = convoyEnFila(
    prepararVia(via),
    { tramo: 't0', distanciaM, sentido: 1 },
    [
      { id: 'locomotora', plano: loco!.plano, atrasM: loco!.atrasM, adelanteM: loco!.adelanteM },
      { id: 'vagon-1', plano: vagon!.plano, atrasM: vagon!.atrasM, adelanteM: vagon!.adelanteM },
      { id: 'vagon-2', plano: vagon!.plano, atrasM: vagon!.atrasM, adelanteM: vagon!.adelanteM },
    ],
    fuerzaMaxN,
  )!;
  return { ...escenarioCon(via), convoy };
}

describe('la locomotora arrastra los vagones enganchados (4b)', () => {
  it('el convoy de ejemplo da una vuelta entera al óvalo: los enganches no se sueltan y ninguna rueda sale de su riel', () => {
    const t = new Convoy(ESCENARIO_CONVOY_EJEMPLO as ConConvoy, PLANOS_CONVOY_EJEMPLO);
    let fuera = 0;
    let desvio = 0;
    const estados = new Set<string>();
    t.correr(60 * 20, crucero(15), (r) => {
      const e = r.telemetria.tren!;
      if (e.ruedasEnVia < e.ruedasTren) fuera++;
      desvio = Math.max(desvio, ...r.telemetria.ruedasTren!.map((g) => Math.abs(g.desvioLateralM)));
      for (const g of t.enganches) estados.add(g.estado);
    });
    const guias = t.ultimo.telemetria.ruedasTren!;
    t.liberar();
    // 12 ruedas de tren: 4 de la locomotora (sin `creacion`) y 4 de cada vagón (con su creación).
    expect(guias).toHaveLength(12);
    expect(guias.filter((g) => g.creacion === 'vagon-2')).toHaveLength(4);
    expect(fuera).toBe(0);
    expect(desvio).toBeLessThan(TOLERANCIA_ANCHO_M);
    expect([...estados]).toEqual(['enganchado']);
    // El vagón de más atrás también da la vuelta entera: lo arrastró la locomotora.
    const recorridoCola = Math.min(...guias.filter((g) => g.creacion === 'vagon-2').map((g) => g.recorridoM));
    expect(recorridoCola).toBeGreaterThan(largoVia(OVALO_EJEMPLO));
    expect(t.avisos).not.toContain('enganche-suelto');
    expect(t.avisos).not.toContain('fuera-de-via');
  });

  it('la telemetría da cada enganche con su fuerza y su máximo en N, su separación y la masa de todo el convoy', () => {
    const t = new Convoy(ESCENARIO_CONVOY_EJEMPLO as ConConvoy, PLANOS_CONVOY_EJEMPLO);
    t.correr(60, { acelerar: 1 });
    const e = t.enganches;
    const masa = t.ultimo.telemetria.tren!.masaTotalKg;
    t.liberar();
    expect(e.map((x) => x.id)).toEqual(['g1', 'g2']);
    for (const x of e) {
      expect(x.estado).toBe('enganchado');
      expect(x.fuerzaN).toBeGreaterThan(0);
      expect(x.fuerzaMaxN).toBe(ESCENARIO_CONVOY_EJEMPLO.convoy!.enganches.find((g) => g.id === x.id)!.fuerzaMaxN);
      expect(x.separacionM).toBeGreaterThanOrEqual(0);
      expect(x.separacionM).toBeLessThanOrEqual(DISTANCIA_ENGANCHE_M);
    }
    // El primero arrastra dos vagones; el segundo, uno: tira más.
    expect(e[0]!.fuerzaN).toBeGreaterThan(e[1]!.fuerzaN);
    const masas = PLANOS_CONVOY_EJEMPLO.map((p) => filaDePlano(p, def).masaKg);
    expect(masa).toBeCloseTo(masas[0]! + 2 * masas[1]!, 0);
  });

  it('la fuerza del enganche es la masa de lo que arrastra por su aceleración (± 5 %), más lo que frena su rodadura', () => {
    const via = encadenar('recta', [{ tipo: 'recto', largoM: 20 }, { tipo: 'recto', largoM: 20 }]);
    const t = new Convoy(enFila(via), PLANOS_CONVOY_EJEMPLO);
    const masaVagon = filaDePlano(PLANOS_CONVOY_EJEMPLO[1]!, def).masaKg;
    const muestras: { f1: number; f2: number; ma1: number; ma2: number }[] = [];
    let vAntes = 0;
    t.correr(60 * 3, { acelerar: 1 }, (r, i) => {
      const v1 = t.rapidez('vagon-1');
      const v2 = t.rapidez('vagon-2');
      const a = (((v1 + v2) / 2 - vAntes) * 60);
      vAntes = (v1 + v2) / 2;
      if (i < 60) return;
      const rod = (c: string) => r.ruedas.filter((x) => x.pieza.startsWith(`${c}/`)).reduce((s, x) => s + Math.abs(x.rodaduraN), 0);
      const [g1, g2] = t.enganches;
      muestras.push({ f1: g1!.fuerzaN, f2: g2!.fuerzaN, ma1: 2 * masaVagon * a + rod('vagon-1') + rod('vagon-2'), ma2: masaVagon * a + rod('vagon-2') });
    });
    t.liberar();
    const media = (k: keyof (typeof muestras)[number]) => muestras.reduce((s, m) => s + m[k], 0) / muestras.length;
    expect(media('f1')).toBeGreaterThan(300);
    expect(Math.abs(media('f1') - media('ma1')) / media('ma1')).toBeLessThan(0.05);
    expect(Math.abs(media('f2') - media('ma2')) / media('ma2')).toBeLessThan(0.05);
  });
});

describe('el enganche se suelta y se vuelve a enganchar (D-17: nada se rompe)', () => {
  it('subiendo la cuesta más empinada con un enganche que aguanta poco, se suelta con aviso; marcha atrás, se toca y se engancha de nuevo', () => {
    const p = pendienteExacta(PENDIENTE_MAX_PCT);
    const via = encadenar('cuesta', [{ tipo: 'recto', largoM: 20 }, { tipo: 'recto', largoM: 10 }, ...Array.from({ length: Math.ceil(5 / p.largoM) }, () => ({ tipo: 'pendiente' as const, ...p })), { tipo: 'recto', largoM: 8 }]);
    const [fmin] = RANGO_FUERZA_ENGANCHE_N;
    const t = new Convoy(enFila(via, fmin, 18), PLANOS_CONVOY_EJEMPLO);
    const vistos: string[] = [];
    let maxSuelto = 0;
    t.correr(60 * 14, { acelerar: 1 }, () => {
      const g1 = t.enganches[0]!;
      if (vistos[vistos.length - 1] !== g1.estado) vistos.push(g1.estado);
      if (g1.estado === 'suelto') maxSuelto = Math.max(maxSuelto, g1.separacionM);
    });
    expect(t.avisos).toContain('enganche-suelto');
    expect(t.sim.enganchesSoltados).toEqual([]);
    expect(vistos).toContain('suelto');
    // Los vagones sueltos no cuentan en la masa del tren.
    expect(t.ultimo.telemetria.tren!.masaTotalKg).toBeCloseTo(filaDePlano(PLANOS_CONVOY_EJEMPLO[0]!, def).masaKg, 0);
    expect(maxSuelto).toBeGreaterThan(DISTANCIA_ENGANCHE_M);
    // Marcha atrás hasta tocar los vagones, más despacio cuanto más cerca: al tocarse a 0,24 m/s, el amortiguador ya pasaría los 1000 N que aguanta este enganche
    // (c·v ≈ 8,6 kN·s/m × 0,24 m/s) y se volvería a soltar; a paso de hombre se engancha de nuevo.
    t.correr(60 * 30, () => {
      const g = t.enganches[0]!;
      if (g.estado === 'enganchado') return { frenar: true };
      const vObj = -Math.min(2, Math.max(0.03, 0.5 * (g.separacionM - 0.25)));
      const v = t.cuerpoDe('locomotora').velocidadLineal[2];
      return { acelerar: Math.max(-1, Math.min(1, 2 * (vObj - v))), frenar: v < vObj - 0.3 };
    });
    const final = t.enganches[0]!;
    const sigueEnVia = t.ultimo.telemetria.tren!;
    t.liberar();
    expect(final.estado).toBe('enganchado');
    expect(sigueEnVia.ruedasEnVia).toBe(sigueEnVia.ruedasTren);
  });

  it('el aviso dice cuánto tiró y cuánto aguanta (la física guarda la fuerza que lo soltó)', () => {
    const p = pendienteExacta(PENDIENTE_MAX_PCT);
    const via = encadenar('cuesta', [{ tipo: 'recto', largoM: 20 }, { tipo: 'recto', largoM: 10 }, ...Array.from({ length: Math.ceil(5 / p.largoM) }, () => ({ tipo: 'pendiente' as const, ...p })), { tipo: 'recto', largoM: 8 }]);
    const [fmin] = RANGO_FUERZA_ENGANCHE_N;
    const t = new Convoy(enFila(via, fmin, 18), PLANOS_CONVOY_EJEMPLO);
    let soltado: { id: string; fuerzaN: number; fuerzaMaxN: number } | null = null;
    t.correr(60 * 14, { acelerar: 1 }, () => {
      soltado ??= t.sim.enganchesSoltados[0] ?? null;
    });
    t.liberar();
    expect(soltado).not.toBeNull();
    expect(Math.abs(soltado!.fuerzaN)).toBeGreaterThan(soltado!.fuerzaMaxN);
    expect(soltado!.fuerzaMaxN).toBe(fmin);
  });
});

describe('ningún plano cambia (D-11)', () => {
  it('después de una prueba con el convoy, los planos y el grafo del taller quedan iguales', () => {
    const planos = structuredClone(PLANOS_CONVOY_EJEMPLO);
    const antes = JSON.stringify(planos);
    const t = new Convoy(ESCENARIO_CONVOY_EJEMPLO as ConConvoy, planos);
    t.correr(60 * 4, { acelerar: 1 });
    t.liberar();
    expect(JSON.stringify(planos)).toBe(antes);
  });
});
