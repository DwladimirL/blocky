// BL-T8-VIA (RD-30, criterio 13): la guía sale de la vía y de las piezas, no de un tren ni de una vía de ejemplo. Otra vía, otra forma de tren, otros uids,
// la vía movida y girada, y la vía libre (spline) andan igual. Y las cifras del tren en la hoja llevan unidad y qué las mueve.
import { readdirSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { CARRO_EJEMPLO, LOCOMOTORA_EJEMPLO, OVALO_EJEMPLO, TREN_ROTULA_EJEMPLO, VIA_LIBRE_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { GrafoVehiculo, Union } from '../../../src/contratos/vehiculo';
import type { Via } from '../../../src/contratos/rieles';
import { largoTramoM, PENDIENTE_MAX_PCT, TOLERANCIA_ANCHO_M } from '../../../src/contratos/rieles';
import { cifrasTrenVia, cuestaMaxPct, datosTrenVia, traccionMaxRielN } from '../../../src/stats/tren-via';
import { crucero, def, escenarioCon, iniciarRapier, Tren } from './ayudas';

beforeAll(async () => {
  await iniciarRapier();
});

/** El mismo grafo con todos los uids cambiados. */
function conOtrosUids(g: GrafoVehiculo, prefijo: string): GrafoVehiculo {
  const u = (x: string) => prefijo + x;
  const extremo = (e: Union['a']) => ({ ...e, pieza: u(e.pieza) });
  return {
    ...g,
    piezas: g.piezas.map((p) => ({ ...p, uid: u(p.uid) })),
    uniones: g.uniones.map((x) => ({ ...x, uid: u(x.uid), a: extremo(x.a), b: extremo(x.b) })),
    cables: g.cables.map((c) => ({ ...c, uid: u(c.uid), desde: u(c.desde), hasta: u(c.hasta) })),
    controles: g.controles.map((c) => ({ ...c, pieza: u(c.pieza) })),
  };
}

/** La vía movida a `d` y girada `grados` alrededor del origen (en Y, como el rumbo). */
function moverVia(v: Via, d: [number, number, number], grados: number): Via {
  const a = (grados * Math.PI) / 180;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  return {
    ...v,
    id: v.id + '-movida',
    tramos: v.tramos.map((t) => {
      const [x, y, z] = t.posicion;
      return { ...t, id: 'm-' + t.id, posicion: [x * c + z * s + d[0], y + d[1], -x * s + z * c + d[2]] as [number, number, number], rumboGrados: t.rumboGrados + grados };
    }),
  };
}

function vuelta(g: GrafoVehiculo, v: Via, aparicion: [number, number, number], rumbo: number, pasos: number, kmh: number) {
  const t = new Tren(g, escenarioCon(v, aparicion, rumbo));
  let fuera = 0;
  let desvio = 0;
  t.correr(pasos, crucero(kmh), (r) => {
    if (r.telemetria.tren!.ruedasEnVia < r.telemetria.tren!.ruedasTren) fuera++;
    desvio = Math.max(desvio, t.desvioMax);
  });
  const recorrido = Math.min(...t.guias.map((x) => x.recorridoM));
  t.liberar();
  return { fuera, desvio, recorrido };
}

describe('la guía es general', () => {
  it('el óvalo movido y girado da lo mismo que en el origen, con otros uids en el tren', () => {
    const base = vuelta(LOCOMOTORA_EJEMPLO, OVALO_EJEMPLO, [0, 0, 0], 0, 60 * 6, 20);
    const d: [number, number, number] = [37, 2, -55];
    const movida = vuelta(conOtrosUids(LOCOMOTORA_EJEMPLO, 'otra-'), moverVia(OVALO_EJEMPLO, d, 37), d, 37, 60 * 6, 20);
    expect(movida.fuera).toBe(0);
    expect(movida.recorrido).toBeGreaterThan(base.recorrido * 0.97);
    expect(movida.recorrido).toBeLessThan(base.recorrido * 1.03);
  });

  it('la vía libre (spline) guía al tren de un final al otro', () => {
    const r = vuelta(LOCOMOTORA_EJEMPLO, VIA_LIBRE_EJEMPLO, [20, 0, 0], 0, 60 * 8, 15);
    expect(r.fuera).toBe(0);
    expect(r.desvio).toBeLessThan(TOLERANCIA_ANCHO_M);
    expect(r.recorrido).toBeGreaterThan(largoTramoM(VIA_LIBRE_EJEMPLO.tramos[0]!) * 0.6);
  });

  it('otra forma de tren (dos cuerpos, ruedas de la locomotora movidas) también sigue el óvalo', () => {
    const tres = TREN_ROTULA_EJEMPLO;
    // Quita el último vagón y su enganche: un tren de dos cuerpos.
    const fuera = new Set(tres.piezas.filter((p) => p.uid.startsWith('v2') || p.uid === 'k2').map((p) => p.uid));
    const dos: GrafoVehiculo = {
      ...tres,
      nombre: 'Dos cuerpos',
      piezas: tres.piezas.filter((p) => !fuera.has(p.uid)),
      uniones: tres.uniones.filter((u) => !fuera.has(u.a.pieza) && !fuera.has(u.b.pieza)),
      cables: tres.cables.filter((c) => !fuera.has(c.desde) && !fuera.has(c.hasta)),
      controles: tres.controles.filter((c) => !fuera.has(c.pieza)),
    };
    const r = vuelta(conOtrosUids(dos, 'x'), OVALO_EJEMPLO, [0, 0, 0], 0, 60 * 10, 18);
    expect(r.fuera).toBe(0);
    expect(r.recorrido).toBeGreaterThan(OVALO_EJEMPLO.tramos.reduce((s, t) => s + largoTramoM(t), 0));
  });

  it('el código de la física y de la vía no nombra trenes, vías ni piezas de ejemplo', () => {
    const archivos = [
      ...readdirSync('src/rieles', { withFileTypes: true }).map((f) => `src/rieles/${f.name}`),
      ...readdirSync('src/fisica', { withFileTypes: true }).map((f) => `src/fisica/${f.name}`),
      'src/stats/tren-via.ts',
    ].filter((f) => f.endsWith('.ts'));
    for (const f of archivos) {
      const s = readFileSync(f, 'utf8');
      expect(s, f).not.toMatch(/contratos\/ejemplos|OVALO_EJEMPLO|LOCOMOTORA_EJEMPLO|TREN_ROTULA_EJEMPLO|ovalo-ejemplo|libre-ejemplo/);
    }
  });
});

describe('las cifras del tren en la hoja', () => {
  it('masa, tracción en el riel y cuesta máxima llevan unidad y qué las mueve', () => {
    const c = cifrasTrenVia(LOCOMOTORA_EJEMPLO, def);
    for (const x of [c.masaTren, c.traccionRiel, c.cuestaMax]) {
      expect(x.valor).not.toBeNull();
      expect(x.unidad.length).toBeGreaterThan(0);
      expect(x.queLaMueve.length).toBeGreaterThan(10);
    }
    expect(c.masaTren.unidad).toBe('kg');
    expect(c.traccionRiel.unidad).toBe('N');
    expect(c.cuestaMax.unidad).toBe('%');
    expect(c.cuestaMax.queLaMueve).toContain(String(PENDIENTE_MAX_PCT));
  });

  it('más vagones: más masa y menos cuesta máxima, con la misma tracción', () => {
    const sola = cifrasTrenVia(LOCOMOTORA_EJEMPLO, def);
    const tres = cifrasTrenVia(TREN_ROTULA_EJEMPLO, def);
    expect(tres.masaTren.valor!).toBeGreaterThan(sola.masaTren.valor!);
    expect(tres.cuestaMax.valor!).toBeLessThan(sola.cuestaMax.valor!);
    // La locomotora sola sube la cuesta máxima de la vía y el de tres cuerpos no (lo que miden las pruebas de física).
    expect(sola.cuestaMax.valor!).toBeGreaterThan(PENDIENTE_MAX_PCT);
    expect(tres.cuestaMax.valor!).toBeLessThan(PENDIENTE_MAX_PCT);
  });

  it('sin ruedas de tren o sin motrices sale «—» con su motivo, nunca 0', () => {
    const carro = cifrasTrenVia(CARRO_EJEMPLO, def);
    expect(carro.traccionRiel.valor).toBeNull();
    expect(carro.traccionRiel.motivo).toMatch(/ruedas de tren/);
    expect(carro.cuestaMax.valor).toBeNull();
    const sinMotor = { ...LOCOMOTORA_EJEMPLO, controles: [] };
    const d = datosTrenVia(sinMotor, def);
    if (d.ruedasMotrices === 0) expect(traccionMaxRielN(d).motivo).toMatch(/motriz/);
  });

  it('la cuesta máxima es la inversa de «Falta fuerza»: con la tracción justa para una cuesta, da esa cuesta', () => {
    const m = 500;
    const pct = 15;
    const th = Math.atan(pct / 100);
    const T = m * 9.81 * (Math.sin(th) + 0.015 * Math.cos(th));
    expect(cuestaMaxPct(T, m, 0.015, 9.81)).toBeCloseTo(pct, 6);
  });
});
