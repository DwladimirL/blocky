// BL-T8-ENGANCHE: generalidad (criterio 13, RD-30). Nada trata un tren de ejemplo como caso especial: el convoy funciona con la vía movida y girada, con otros ids,
// con una creación del taller de varios cuerpos (el tren de 3 cuerpos con rótula) al frente y otra locomotora detrás, y con un vagón puesto al revés.
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { CONVOY_EJEMPLO, LOCOMOTORA_EJEMPLO, OVALO_EJEMPLO, PLANOS_CONVOY_EJEMPLO, TREN_ROTULA_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { ConvoyEnVia, Via } from '../../../src/contratos/rieles';
import { erroresConvoy, largoTramoM, prepararVia, TOLERANCIA_ANCHO_M } from '../../../src/contratos/rieles';
import { Convoy, crucero, escenarioCon, iniciarRapier } from './ayudas';

beforeAll(async () => {
  await iniciarRapier();
});

const largoVia = (v: Via) => v.tramos.reduce((s, t) => s + largoTramoM(t), 0);

/** El óvalo de ejemplo girado `grados` alrededor del origen y movido, con otros ids de tramo. */
function ovaloMovido(grados: number, dx: number, dz: number): Via {
  const r = (grados * Math.PI) / 180;
  const [c, s] = [Math.cos(r), Math.sin(r)];
  return {
    id: 'otra',
    nombre: 'otra',
    tramos: OVALO_EJEMPLO.tramos.map((t) => ({
      ...t,
      id: `x-${t.id}`,
      posicion: [t.posicion[0] * c + t.posicion[2] * s + dx, t.posicion[1], -t.posicion[0] * s + t.posicion[2] * c + dz] as [number, number, number],
      rumboGrados: t.rumboGrados + grados,
    })),
  };
}

function recorrer(t: Convoy, segundos: number, kmh: number) {
  let fuera = 0;
  let desvio = 0;
  t.correr(60 * segundos, crucero(kmh), (r) => {
    const e = r.telemetria.tren!;
    if (e.ruedasEnVia < e.ruedasTren) fuera++;
    desvio = Math.max(desvio, ...r.telemetria.ruedasTren!.map((g) => Math.abs(g.desvioLateralM)));
  });
  return { fuera, desvio, guias: t.ultimo.telemetria.ruedasTren!, enganches: t.enganches };
}

describe('el convoy no sabe de ejemplos', () => {
  it('el mismo convoy, con otros ids, en el óvalo girado 37° y movido, da la vuelta igual', () => {
    const via = ovaloMovido(37, 40, -25);
    const ids: Record<string, string> = { locomotora: 'A', 'vagon-1': 'B', 'vagon-2': 'C' };
    const convoy: ConvoyEnVia = {
      creaciones: CONVOY_EJEMPLO.creaciones.map((c) => ({ ...c, id: ids[c.id]!, inicio: { ...c.inicio, tramo: `x-${c.inicio.tramo}` } })),
      enganches: CONVOY_EJEMPLO.enganches.map((g) => ({ ...g, id: `e-${g.id}`, a: { ...g.a, creacion: ids[g.a.creacion]! }, b: { ...g.b, creacion: ids[g.b.creacion]! } })),
    };
    expect(erroresConvoy(prepararVia(via), convoy)).toEqual([]);
    const t = new Convoy({ ...escenarioCon(via, [40, 0, -25]), convoy }, PLANOS_CONVOY_EJEMPLO);
    const r = recorrer(t, 20, 15);
    t.liberar();
    expect(r.fuera).toBe(0);
    expect(r.desvio).toBeLessThan(TOLERANCIA_ANCHO_M);
    expect(r.enganches.every((e) => e.estado === 'enganchado')).toBe(true);
    expect(Math.min(...r.guias.filter((g) => g.creacion === 'C').map((g) => g.recorridoM))).toBeGreaterThan(largoVia(via));
  });

  it('al frente, la creación del taller de tres cuerpos con rótula (4a); detrás, otra locomotora guardada: las dos tiran y siguen la vía', () => {
    const convoy: ConvoyEnVia = {
      creaciones: [
        { id: 'taller', plano: null, inicio: { tramo: 'c', distanciaM: 1, sentido: 1 } },
        // El tren de 4a ocupa de +0,8 a −4,8 m de su origen (1 m en la curva «c», 2 m del recto «b» y el resto en la cuesta «a»); la locomotora (±0,8 m) va 0,15 m detrás.
        { id: 'empuja', plano: 'plano-locomotora', inicio: { tramo: 'a', distanciaM: Math.hypot(4, 0.5) - (4.8 - 1 - 2) - 0.15 - 0.8, sentido: 1 } },
      ],
      enganches: [{ id: 'k', a: { creacion: 'taller', lado: 'atras' }, b: { creacion: 'empuja', lado: 'delante' }, fuerzaMaxN: 50000 }],
    };
    expect(erroresConvoy(prepararVia(OVALO_EJEMPLO), convoy)).toEqual([]);
    const t = new Convoy({ ...escenarioCon(OVALO_EJEMPLO), convoy }, PLANOS_CONVOY_EJEMPLO, structuredClone(TREN_ROTULA_EJEMPLO));
    const r = recorrer(t, 20, 15);
    const masa = t.ultimo.telemetria.tren!.masaTotalKg;
    t.liberar();
    expect(r.fuera).toBe(0);
    expect(r.enganches[0]!.estado).toBe('enganchado');
    expect(masa).toBeGreaterThan(1300);
    expect(Math.min(...r.guias.filter((g) => g.creacion === 'empuja').map((g) => g.recorridoM))).toBeGreaterThan(largoVia(OVALO_EJEMPLO));
  });

  it('un vagón puesto al revés (sentido −1) se engancha por su lado de atrás, que mira a la locomotora', () => {
    const [l, v1] = CONVOY_EJEMPLO.creaciones;
    const convoy: ConvoyEnVia = {
      creaciones: [l!, { ...v1!, inicio: { ...v1!.inicio, sentido: -1 } }],
      enganches: [{ id: 'g', a: { creacion: l!.id, lado: 'atras' }, b: { creacion: v1!.id, lado: 'atras' }, fuerzaMaxN: 50000 }],
    };
    const t = new Convoy({ ...escenarioCon(OVALO_EJEMPLO), convoy }, PLANOS_CONVOY_EJEMPLO);
    const r = recorrer(t, 20, 15);
    t.liberar();
    expect(r.fuera).toBe(0);
    expect(r.enganches[0]!.estado).toBe('enganchado');
    expect(Math.min(...r.guias.filter((g) => g.creacion === v1!.id).map((g) => g.recorridoM))).toBeGreaterThan(largoVia(OVALO_EJEMPLO));
  });

  it('el código del convoy y del enganche no nombra trenes de ejemplo', () => {
    for (const f of ['src/rieles/convoy.ts', 'src/rieles/enganche.ts', 'src/render/enganche.ts', 'src/ui/convoy.ts', 'src/fisica/simulacion.ts']) {
      // Sin comentarios: el texto puede explicar con un ejemplo; el código no.
      const texto = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      expect(texto).not.toMatch(/EJEMPLO|locomotora|vagon-|plano-vagon|plano-locomotora/);
    }
    expect(LOCOMOTORA_EJEMPLO.piezas.length).toBeGreaterThan(0);
  });
});
