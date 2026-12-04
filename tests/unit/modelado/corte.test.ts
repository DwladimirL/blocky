// BL-MOD parte 3: corte plano (resta de un semiespacio con el CSG propio) y cortar con una línea trazada en una vista exacta.
import { describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../../src/catalogo';
import { construirEsculpido, esculpidoInicial } from '../../../src/catalogo/parametricas/esculpido';
import type { Vec3 } from '../../../src/contratos/comunes';
import type { Esculpido, GrafoVehiculo, PiezaColocada } from '../../../src/contratos/vehiculo';
import { esculpidoBienFormado, grafoVacio, MAX_CORTES } from '../../../src/contratos/vehiculo';
import { cambiarHueco, cortarConLinea, esculpidoActual, ponerHueco } from '../../../src/editor/esculpir';
import { angulosCorte, normalCorte } from '../../../src/ui/panel-esculpir';
import { convexosDePieza } from '../../../src/vehiculo/colliders-esculpidos';
import { masaKg, puntosEnVehiculo } from '../../../src/vehiculo/geometria';

const def = cargarCatalogo().obtener;
const bloqueDef = def('bloque')!;
const bloque = (uid: string, posicion: Vec3, rotacion: Vec3 = [0, 0, 0]): PiezaColocada => ({ uid, tipo: 'bloque', posicion, rotacion, enGrilla: true });
const solo = (rot: Vec3 = [0, 0, 0]): GrafoVehiculo => ({ ...grafoVacio('solo'), piezas: [bloque('a', [0, 0.25, 0], rot)] });
const conCorte = (posicion: Vec3, normal: Vec3): Esculpido => ({ ...esculpidoInicial(bloqueDef), huecos: [{ id: 'c1', tipo: 'corte', posicion, normal }] });
const s2 = Math.SQRT1_2;

describe('modelado · corte plano', () => {
  it('un corte horizontal a media altura deja la mitad de abajo', () => {
    const p = construirEsculpido(bloqueDef, conCorte([0, 0, 0], [0, 1, 0]));
    expect(p.valido).toBe(true);
    expect(p.volumenM3).toBeCloseTo(0.0625, 6);
    // La cara de arriba se pierde: ya no ofrece su punto de unión.
    expect(p.perdidos).toContain('y+');
  });
  it('un corte en diagonal por una arista (un chaflán a 45°) quita el prisma de la esquina, exacto', () => {
    // Plano que pasa a 0,1 m de la arista de arriba a la derecha: quita un prisma de catetos 0,1 × 0,1 × 0,5 m.
    const p = construirEsculpido(bloqueDef, conCorte([0.15, 0.25, 0], [s2, s2, 0]));
    expect(p.valido).toBe(true);
    expect(p.volumenM3).toBeCloseTo(0.125 - 0.5 * 0.1 * 0.1 * 0.5, 6);
  });
  it('el choque sigue el corte: un solo convexo, exacto, sin aviso de aproximado', () => {
    const g = solo();
    g.piezas[0]!.esculpido = conCorte([0, 0, 0], [0, 1, 0]);
    const c = convexosDePieza(bloqueDef, g.piezas[0]!)!.convexos;
    expect(c).toHaveLength(1);
    const ys = c[0]!.map((v) => v[1]);
    expect(Math.max(...ys)).toBeCloseTo(0, 6);
    expect(construirEsculpido(bloqueDef, g.piezas[0]!.esculpido).colliders().aproximado).toBe(false);
  });
  it('un corte que se lleva toda la pieza se rechaza', () => {
    expect(construirEsculpido(bloqueDef, conCorte([0, -0.3, 0], [0, 1, 0])).valido).toBe(false);
  });
  it('el contrato acepta el corte con normal unitaria y nada más; hasta 6 cortes aparte de los 4 huecos', () => {
    expect(esculpidoBienFormado(conCorte([0, 0, 0], [0, 1, 0]))).toBe(true);
    expect(esculpidoBienFormado(conCorte([0, 0, 0], [0, 2, 0]))).toBe(false);
    const e = esculpidoInicial(bloqueDef);
    e.huecos = Array.from({ length: MAX_CORTES + 1 }, (_, i) => ({ id: `c${i}`, tipo: 'corte' as const, posicion: [0, 0.2, 0] as Vec3, normal: [0, 1, 0] as Vec3 }));
    expect(esculpidoBienFormado(e)).toBe(false);
  });
});

describe('modelado · corte desde el editor', () => {
  it('«Corte plano» quita la cuarta parte de arriba; se corre por su normal y se inclina de 15° en 15°', () => {
    const r = ponerHueco(solo(), def, 'a', 'corte');
    expect(r.ok).toBe(true);
    expect(r.id).toBe('c1');
    expect(masaKg(bloqueDef, r.grafo.piezas[0]!)).toBeCloseTo(25 * 0.75, 4);
    const r2 = cambiarHueco(r.grafo, def, 'a', 'c1', { normal: normalCorte(45, 90) });
    expect(r2.ok).toBe(true);
    const h = esculpidoActual(r2.grafo, def, 'a')!.huecos[0]!;
    expect(h.tipo === 'corte' && angulosCorte(h.normal)).toEqual({ inclinacion: 45, rumbo: 90 });
  });
  it('cortar con línea en la vista de frente: corta de lado a lado y quita el lado más chico', () => {
    // Mirando hacia −Z (vista de frente), una línea horizontal a 0,1 m sobre el centro del bloque: se quita la franja de arriba (0,15 m).
    const r = cortarConLinea(solo(), def, 'a', [-1, 0.35, 0], [1, 0.35, 0], [0, 0, -1]);
    expect(r.ok, r.motivo).toBe(true);
    expect(r.pieza!.volumenM3).toBeCloseTo(0.5 * 0.5 * 0.35, 6);
    const inv = cortarConLinea(solo(), def, 'a', [-1, 0.35, 0], [1, 0.35, 0], [0, 0, -1], true);
    expect(inv.pieza!.volumenM3).toBeCloseTo(0.5 * 0.5 * 0.15, 6);
  });
  it('en una pieza girada el corte sale en su marco: la línea en diagonal hace un chaflán de lado a lado', () => {
    const r = cortarConLinea(solo([0, 90, 0]), def, 'a', [0.1, 0.5, -1], [0.25, 0.35, -1], [0, 0, -1]);
    expect(r.ok, r.motivo).toBe(true);
    // Línea por (0,1; 0,25) y (0,25; 0,1) en el marco de la pieza visto de frente: chaflán de catetos 0,15.
    expect(r.pieza!.volumenM3).toBeCloseTo(0.125 - 0.5 * 0.15 * 0.15 * 0.5, 6);
  });
  it('una línea muy corta no corta nada', () => {
    expect(cortarConLinea(solo(), def, 'a', [0, 0.3, 0], [0.005, 0.3, 0], [0, 0, -1]).ok).toBe(false);
  });
  it('tras un corte que no toca la cara de abajo, la unión de abajo sigue', () => {
    const r = ponerHueco(solo(), def, 'a', 'corte');
    expect(puntosEnVehiculo(bloqueDef, r.grafo.piezas[0]!).some((x) => x.id === 'y-')).toBe(true);
  });
});
