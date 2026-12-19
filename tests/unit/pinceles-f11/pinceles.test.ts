// F11 · BL-T11-PINCELES, criterio 17 (D-100): los pinceles puros. Empujar, tirar, suavizar y aplanar solo mueven los vértices dentro del radio, en
// decimales y sobre una copia; al soltar se redondea al mm, se parten las caras torcidas y se valida (cruzada → no se aplica, con su motivo).
import { describe, expect, it } from 'vitest';
import { aMalla } from '../../../src/catalogo/malla';
import {
  avisoTrazoDeshecho,
  ayudaPincel,
  caidaPincel,
  mallaEnTrazo,
  MOTIVO_TRAZO_CRUZADO,
  nuevaCopiaTrazo,
  partirCarasTorcidas,
  pasoPincel,
  pasoPincelVarios,
  terminarTrazo,
} from '../../../src/catalogo/malla/deformar/pinceles';
import type { CopiaTrazo, MallaPieza, PasoPincel, TerminarTrazo } from '../../../src/contratos/malla';
import { TIPOS_PINCEL, triangulosDeMalla, validarMalla, volumenMallaMm3 } from '../../../src/contratos/malla';
import { ajuste, ARRIBA, cajaFina, DEF, piezaConMalla } from './comun';

const trazar = (m: MallaPieza, aj = ajuste(), cuadros = 10, sobre = ARRIBA): CopiaTrazo => {
  const ayuda = ayudaPincel(m);
  let c = nuevaCopiaTrazo('a');
  for (let i = 0; i < cuadros; i++) c = pasoPincel(c, m, ayuda, aj, sobre);
  return c;
};
const pos = (m: MallaPieza, c: CopiaTrazo, id: number) => c.movidos.get(id) ?? m.vertices.find((v) => v.id === id)!.p;
const idEn = (m: MallaPieza, p: [number, number, number]) => m.vertices.find((v) => v.p.every((x, k) => x === p[k]))!.id;

describe('firmas del contrato', () => {
  it('pasoPincel y terminarTrazo cumplen PasoPincel y TerminarTrazo; los cuatro pinceles existen', () => {
    const p: PasoPincel = pasoPincel;
    const t: TerminarTrazo = terminarTrazo;
    expect(typeof p).toBe('function');
    expect(typeof t).toBe('function');
    expect(TIPOS_PINCEL).toEqual(['empujar', 'tirar', 'suavizar', 'aplanar']);
  });
  it('la caja fina de las pruebas es válida y tiene 1 536 triángulos', () => {
    const m = cajaFina();
    expect(validarMalla(m).ok).toBe(true);
    expect(triangulosDeMalla(m)).toBe(1536);
  });
  it('la caída va de 1 en el centro a 0 en el borde', () => {
    expect(caidaPincel(0, 100)).toBe(1);
    expect(caidaPincel(100, 100)).toBe(0);
    expect(caidaPincel(50, 100)).toBeCloseTo(0.5625);
    expect(caidaPincel(10, 0)).toBe(0);
  });
});

describe('empujar y tirar', () => {
  const m = cajaFina();
  const centro = idEn(m, [0, 200, 0]);
  it('empujar hunde el centro por la normal; solo se mueven vértices dentro del radio; la malla de entrada no cambia', () => {
    const antes = JSON.stringify(m);
    const c = trazar(m);
    expect(pos(m, c, centro)[1]).toBeLessThan(200 - 5);
    expect(Math.abs(pos(m, c, centro)[0])).toBeLessThan(1e-9);
    for (const id of c.movidos.keys()) {
      const p = m.vertices.find((v) => v.id === id)!.p;
      expect(Math.hypot(p[0], p[1] - 200, p[2])).toBeLessThan(100 + 1e-9);
    }
    expect(c.movidos.size).toBeGreaterThan(5);
    expect(c.antes.get(centro)).toEqual([0, 200, 0]);
    expect(JSON.stringify(m)).toBe(antes);
  });
  it('trabaja en decimales durante el trazo', () => {
    const c = trazar(m, ajuste({ fuerza: 0.37 }), 3);
    expect([...c.movidos.values()].some((p) => p.some((x) => !Number.isInteger(x)))).toBe(true);
  });
  it('tirar levanta el centro; más fuerza o más radio, más huella', () => {
    const t = trazar(m, ajuste({ tipo: 'tirar' }));
    expect(pos(m, t, centro)[1]).toBeGreaterThan(205);
    const flojo = pos(m, trazar(m, ajuste({ tipo: 'tirar', fuerza: 0.2 })), centro)[1];
    expect(flojo).toBeLessThan(pos(m, t, centro)[1]);
    expect(trazar(m, ajuste({ radioMm: 150 })).movidos.size).toBeGreaterThan(trazar(m).movidos.size);
  });
  it('fuerza 0, radio 0 o un punto lejos de la malla no mueven nada', () => {
    expect(trazar(m, ajuste({ fuerza: 0 })).movidos.size).toBe(0);
    expect(trazar(m, ajuste({ radioMm: 0 })).movidos.size).toBe(0);
    expect(trazar(m, ajuste(), 5, { puntoMm: [0, 900, 0], normal: [0, 1, 0] }).movidos.size).toBe(0);
  });
  it('la volumen baja al empujar y sube al tirar (al soltar)', () => {
    const v0 = volumenMallaMm3(m);
    const e = terminarTrazo(m, trazar(m));
    const t = terminarTrazo(m, trazar(m, ajuste({ tipo: 'tirar' })));
    expect(e.ok && t.ok).toBe(true);
    if (e.ok && t.ok) {
      expect(volumenMallaMm3(e.malla)).toBeLessThan(v0);
      expect(volumenMallaMm3(t.malla)).toBeGreaterThan(v0);
    }
  });
});

describe('suavizar y aplanar', () => {
  const base = cajaFina();
  const conBulto = (() => {
    const r = terminarTrazo(base, trazar(base, ajuste({ tipo: 'tirar', fuerza: 0.6 }), 15));
    if (!r.ok) throw new Error(r.motivo);
    return r.malla;
  })();
  const alturaMax = (m: MallaPieza) => Math.max(...m.vertices.map((v) => v.p[1]));
  const dispersion = (m: MallaPieza) => {
    const ys = m.vertices.filter((v) => Math.hypot(v.p[0], v.p[2]) < 80 && v.p[1] > 150).map((v) => v.p[1]);
    const media = ys.reduce((s, y) => s + y, 0) / ys.length;
    return ys.reduce((s, y) => s + (y - media) ** 2, 0) / ys.length;
  };
  it('el bulto de prueba sale del plano de arriba', () => {
    expect(alturaMax(conBulto)).toBeGreaterThan(240);
  });
  it('suavizar baja el pico del bulto', () => {
    const c = trazar(conBulto, ajuste({ tipo: 'suavizar', fuerza: 1 }), 20, { puntoMm: [0, 230, 0], normal: [0, 1, 0] });
    expect(Math.max(...mallaEnTrazo(conBulto, c).vertices.map((v) => v.p[1]))).toBeLessThan(alturaMax(conBulto) - 3);
  });
  it('aplanar deja la zona más pareja (menos dispersión de alturas)', () => {
    const c = trazar(conBulto, ajuste({ tipo: 'aplanar', fuerza: 1 }), 20, { puntoMm: [0, 230, 0], normal: [0, 1, 0] });
    expect(dispersion(mallaEnTrazo(conBulto, c))).toBeLessThan(dispersion(conBulto) / 2);
  });
  it('suavizar y aplanar sobre una zona ya plana no mueven nada visible', () => {
    for (const tipo of ['suavizar', 'aplanar'] as const) {
      const r = terminarTrazo(base, trazar(base, ajuste({ tipo, fuerza: 1 }), 10));
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.malla.vertices).toEqual(base.vertices);
    }
  });
});

describe('soltar el trazo', () => {
  const m = cajaFina();
  it('redondea al mm, valida y quita los convexos viejos', () => {
    const conConvexos: MallaPieza = { ...m, convexos: [m.vertices.slice(0, 4).map((v) => v.p)], choqueAproximado: true };
    const r = terminarTrazo(conConvexos, trazar(m));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.malla.vertices.every((v) => v.p.every((x) => Number.isInteger(x)))).toBe(true);
    expect(validarMalla(r.malla).ok).toBe(true);
    expect(r.malla.convexos).toBeUndefined();
    expect(r.malla.choqueAproximado).toBeUndefined();
    expect(triangulosDeMalla(r.malla)).toBe(1536);
  });
  it('un trazo que no movió nada devuelve la misma malla', () => {
    const r = terminarTrazo(m, nuevaCopiaTrazo('a'));
    expect(r.ok && r.malla.vertices).toEqual(m.vertices);
  });
  it('si deja caras cruzadas no se aplica: motivo «dejaba caras cruzadas» y código caras-cruzadas', () => {
    const c = nuevaCopiaTrazo('a');
    const id = idEn(m, [0, 200, 0]);
    c.movidos.set(id, [0, -300, 0]);
    c.antes.set(id, [0, 200, 0]);
    const r = terminarTrazo(m, c);
    expect(r).toMatchObject({ ok: false, motivo: MOTIVO_TRAZO_CRUZADO, problema: 'cruzada', codigo: 'caras-cruzadas' });
    expect(avisoTrazoDeshecho(4, MOTIVO_TRAZO_CRUZADO)).toBe('Se deshizo el trazo 4: dejaba caras cruzadas. Pasa más suave (menos fuerza) o usa «Afinar» antes.');
  });
  it('un punto llevado fuera de ±100 m no se aplica', () => {
    const c = nuevaCopiaTrazo('a');
    c.movidos.set(0, [0, 2e5, 0]);
    expect(terminarTrazo(m, c).ok).toBe(false);
  });
  it('en un Bloque de caras de cuatro lados, la cara torcida se parte en triángulos (sin vértices nuevos ni triángulos de más)', () => {
    const r0 = aMalla(piezaConMalla('a', m, { malla: undefined }), DEF('bloque'));
    if (!r0.ok) throw new Error(r0.motivo);
    const bloque = r0.malla;
    expect(bloque.caras.some((c) => c.v.length === 4)).toBe(true);
    const esquina = bloque.vertices.find((v) => v.p.every((x) => x > 0))!;
    const c = trazar(bloque, ajuste({ tipo: 'tirar', radioMm: 150, fuerza: 1 }), 10, { puntoMm: esquina.p, normal: [1, 1, 1] });
    expect(c.movidos.has(esquina.id)).toBe(true);
    const r = terminarTrazo(bloque, c);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.malla.vertices.length).toBe(bloque.vertices.length);
    expect(triangulosDeMalla(r.malla)).toBe(triangulosDeMalla(bloque));
    expect(r.malla.caras.length).toBeGreaterThan(bloque.caras.length);
    expect(validarMalla(r.malla).ok).toBe(true);
    // Las caras que siguen planas no se tocan; la primera parte conserva el id de la cara.
    expect(new Set(r.malla.caras.map((x) => x.id))).toEqual(new Set([...bloque.caras.map((x) => x.id), ...Array.from({ length: r.malla.caras.length - bloque.caras.length }, (_, k) => bloque.siguienteId + k)]));
    expect(partirCarasTorcidas(bloque)).toBe(bloque);
  });
});

describe('varios pinceles en el mismo paso (el reflejo sobre la misma pieza)', () => {
  it('con el pincel y su reflejo en X = 0, la huella sale simétrica', () => {
    const m = cajaFina();
    const ayuda = ayudaPincel(m);
    let c = nuevaCopiaTrazo('a');
    for (let i = 0; i < 8; i++)
      c = pasoPincelVarios(c, m, ayuda, ajuste({ radioMm: 120 }), [
        { puntoMm: [60, 200, 30], normal: [0, 1, 0] },
        { puntoMm: [-60, 200, 30], normal: [0, 1, 0] },
      ]);
    const r = terminarTrazo(m, c);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const porPos = new Map(m.vertices.map((v) => [v.p.join(','), v.id]));
    const final = new Map(r.malla.vertices.map((v) => [v.id, v.p]));
    for (const v of m.vertices) {
      const gem = porPos.get([-v.p[0], v.p[1], v.p[2]].join(','))!;
      const a = final.get(v.id)!;
      const b = final.get(gem)!;
      expect(Math.abs(a[0] + b[0])).toBeLessThanOrEqual(1);
      expect(Math.abs(a[1] - b[1])).toBeLessThanOrEqual(1);
      expect(Math.abs(a[2] - b[2])).toBeLessThanOrEqual(1);
    }
  });
});
