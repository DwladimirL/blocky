// BL-T18-KIT (D-167): la silueta: lo que suma al dibujo, qué se toca, y lo que cuesta un cambio de avance con 100 piezas y 40 en silueta.
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../../src/contratos/comunes';
import { TOPE_SILUETA } from '../../../src/contratos/kit';
import { crearComparador, llevarPieza } from '../../../src/kits';
import { KITS_DE_FABRICA } from '../../../src/primeros-pasos/kits';
import { dentroDelTope, Silueta, siluetaTocada, type PiezaSilueta } from '../../../src/render/silueta';
import { abrir, def, kitGrande } from './ayudas';

const enSilueta = (piezas: readonly { uid: string; tipo: string }[]): PiezaSilueta[] => piezas.map((p) => ({ uid: p.uid, pieza: p as PiezaSilueta['pieza'], def: def(p.tipo)! }));
const p90 = (x: number[]) => [...x].sort((a, b) => a - b)[Math.floor(x.length * 0.9)]!;

/** Una cámara plana que mira hacia −Z: 100 px por metro. */
const aPantalla = (p: Vector3) => ({ x: p.x * 100, y: -p.y * 100 });
const rayo = (x: number, y: number): { origen: Vec3; dir: Vec3 } => ({ origen: [x / 100, -y / 100, 10], dir: [0, 0, -1] });
const caja = (uid: string, lado: number, [x, y, z]: Vec3) => ({ uid, caja: { centro: new Vector3(x, y, z), ejes: [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)] as [Vector3, Vector3, Vector3], mitad: [lado / 2, lado / 2, lado / 2] as Vec3 } });
const tocar = (cajas: ReturnType<typeof caja>[], x: number, y: number, sigue: string | null = null) => siluetaTocada(cajas, { x, y }, rayo(x, y), aPantalla, sigue);

describe('lo que suma al dibujo', () => {
  it.each(KITS_DE_FABRICA.map((k) => [k.nombre, k] as const))('%s: tres llamadas o menos, con línea y relleno en la etapa y solo puntos en el resto', (_, k) => {
    const g = k.crear();
    const primera = new Set(g.kit!.etapas[0]!.piezas);
    const s = new Silueta();
    s.dibujar(enSilueta(g.piezas.filter((p) => primera.has(p.uid))), enSilueta(g.piezas.filter((p) => !primera.has(p.uid))));
    expect(s.costo.llamadas).toBe(3);
    expect(s.costo.triangulos).toBeGreaterThan(0);
    expect(s.costo.triangulos).toBeLessThanOrEqual(TOPE_SILUETA.triangulos);
    s.quitar();
    expect(s.costo).toEqual({ llamadas: 0, triangulos: 0 });
  });

  it('un kit de piezas caras no pasa del tope: las que más cuestan se dibujan como cajas', () => {
    const rueda = kitGrande().referencia.piezas.find((p) => p.tipo === 'rueda')!;
    const muchas = Array.from({ length: 400 }, (_, i) => ({ ...rueda, uid: `x${i}` }));
    const s = new Silueta();
    s.dibujar(enSilueta(muchas.slice(0, 200)), enSilueta(muchas.slice(200)));
    expect(s.costo.triangulos).toBeLessThanOrEqual(TOPE_SILUETA.triangulos);
    expect(s.costo.llamadas).toBeLessThanOrEqual(TOPE_SILUETA.llamadas);
  });

  it('dentroDelTope cambia primero la más cara y solo después deja afuera las últimas', () => {
    const [costo, enCaja] = [(x: number) => x, (x: number) => Math.min(x, 10)];
    expect(dentroDelTope([5, 100, 50], costo, enCaja, 200)).toEqual([5, 100, 50]);
    expect(dentroDelTope([5, 100, 50], costo, enCaja, 70)).toEqual([5, 10, 50]);
    expect(dentroDelTope([5, 100, 50], costo, enCaja, 16)).toEqual([5, 10]);
  });
});

describe('qué se toca', () => {
  it('la más cercana a la cámara, y la que sigue aunque esté detrás', () => {
    const dos = [caja('lejos', 1, [0, 0, 0]), caja('cerca', 1, [0, 0, 3])];
    expect(tocar(dos, 0, 0)).toMatchObject({ uid: 'cerca', directa: true });
    expect(tocar(dos, 0, 0, 'lejos')).toMatchObject({ uid: 'lejos', directa: true });
    expect(tocar(dos, 80, 0)).toBeNull();
  });

  it('una chica se toca en 44 px; una grande, solo en ella', () => {
    const chica = [caja('chica', 0.1, [0, 0, 0])];
    expect(tocar(chica, 20, 20)).toMatchObject({ uid: 'chica', directa: false });
    expect(tocar(chica, 24, 0)).toBeNull();
    expect(tocar([caja('grande', 1, [0, 0, 0])], 52, 0)).toBeNull();
  });
});

describe('ritmo', () => {
  // Holgura del CI, como en `motor-chico/ritmo`: la cifra que vale la da `tests/e2e/kit-f18.cjs` en el navegador.
  const TOPE_MS = 8 * ((globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env.CI ? 3 : 1);
  it('100 piezas y 40 en silueta: comparar y volver a armar la silueta, p90 de 8 ms o menos cada uno', () => {
    const { referencia, armado } = kitGrande();
    const c = crearComparador(referencia, def);
    const avance = abrir(referencia).avance(armado);
    expect([avance.total, avance.total - avance.hechas, avance.etapa]).toEqual([100, 40, 1]);
    const faltan = enSilueta(referencia.piezas.filter((p) => referencia.kit!.etapas[1]!.piezas.includes(p.uid)).map((p) => llevarPieza(avance.marco, p)));
    const s = new Silueta();
    const [comparar, silueta]: [number[], number[]] = [[], []];
    for (let i = 0; i < 60; i++) {
      const otro = structuredClone(armado);
      const t0 = performance.now();
      c.comparar(otro);
      const t1 = performance.now();
      s.dibujar(faltan, []);
      comparar.push(t1 - t0);
      silueta.push(performance.now() - t1);
    }
    console.log(`[kit] comparar p90 ${p90(comparar).toFixed(2)} ms · silueta p90 ${p90(silueta).toFixed(2)} ms · ${s.costo.triangulos} triángulos`);
    expect(p90(comparar)).toBeLessThanOrEqual(TOPE_MS);
    expect(p90(silueta)).toBeLessThanOrEqual(TOPE_MS);
  });
});
