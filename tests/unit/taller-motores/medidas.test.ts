// BL-T24-F21 · `medidasMotorM` contra el dibujo de verdad, y el motor como grupo suelto de three.js.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { dibujarMotor } from '../../../src/taller-motores/armado';
import { medidasMotorM } from '../../../src/taller-motores/medidas';
import { DE_FABRICA, normalizar, type ConfigMotor } from '../../../src/taller-motores/modelo';

beforeAll(() => {
  vi.stubGlobal('document', { documentElement: {} });
  vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => 'gray' }));
});
afterAll(() => vi.unstubAllGlobals());

const mallas = (o: THREE.Object3D) => {
  const l: THREE.Mesh[] = [];
  o.traverse((x) => void ((x as THREE.Mesh).isMesh && l.push(x as THREE.Mesh)));
  return l;
};

/** Cuánto se sale el dibujo de su caja y cuánto de ella usa, en metros, con el motor en dos ángulos. */
function compara(c: ConfigMotor): { sale: number; usa: number } {
  const k = medidasMotorM(c);
  const m = dibujarMotor(c);
  const b = new THREE.Box3();
  for (const g of [0, 250]) {
    m.poner(g);
    m.grupo.updateMatrixWorld(true);
    // La malla de los resortes va por copias: quedan dentro de las culatas.
    for (const o of mallas(m.grupo)) if (o.visible && !(o instanceof THREE.InstancedMesh)) b.union(new THREE.Box3().setFromObject(o, true));
  }
  m.liberar();
  const lados: [number, number][] = [[Math.max(-b.min.x, b.max.x), k.anchoM / 2], [-b.min.y, k.altoM / 2], [b.max.y, k.altoM / 2], [-b.min.z, k.largoM / 2], [b.max.z, k.largoM / 2]];
  return { sale: Math.max(...lados.map(([a, t]) => a - t)), usa: Math.min(...lados.map(([a, t]) => a / t)) };
}

describe('lo que ocupa un motor', () => {
  it.each(DE_FABRICA.map((f) => f.id))('%s: el dibujo cabe en su caja y la llena', (id) => {
    const r = compara(normalizar(DE_FABRICA.find((f) => f.id === id)!.config));
    expect(r.sale).toBeLessThan(0.02);
    expect(r.usa).toBeGreaterThan(0.85);
  });

  const OTROS: [string, string, Partial<ConfigMotor>][] = [
    ['un V8 con compresor de lóbulos', 'v8-cruzado', { aspiracion: 'compresor', compresorTipo: 'lobulos', presionBar: 2 }],
    ['cuatro en línea con cuatro turbos', 'leva-doble', { aspiracion: 'turbo', turbos: 4, presionBar: 2.5, turboTamano: 60 }],
    ['un bóxer con trompetas', 'boxer', { aspiracion: 'natural', toma: 'trompetas' }],
    ['una V muy cerrada con compresor centrífugo', 'v10', { anguloV: 30, aspiracion: 'compresor', compresorTipo: 'centrifugo' }],
    ['uno de carrera larga con varillas', 'uno', { diametroMm: 60, carreraMm: 120, mando: 'varillas', levaAlzadaMm: 15 }],
    ['una H con motor eléctrico', 'h16', { electricoKw: 200, electricoNm: 600 }],
  ];
  it.each(OTROS)('también con otras piezas: %s', (_, id, mas) => {
    const r = compara(normalizar({ ...DE_FABRICA.find((f) => f.id === id)!.config, ...mas }));
    expect(r.sale).toBeLessThan(0.02);
    expect(r.usa).toBeGreaterThan(0.85);
  });

  it('va en metros, con el cigüeñal dentro de la caja, y crece con el motor', () => {
    const c = normalizar(DE_FABRICA.find((f) => f.id === 'v8-cruzado')!.config);
    const m = medidasMotorM(c);
    expect(m.anchoM).toBeGreaterThan(0.4);
    expect(m.anchoM).toBeLessThan(0.9);
    expect(m.ciguenalM).toBeGreaterThan(0.05);
    expect(m.ciguenalM).toBeLessThan(m.altoM);
    const g = medidasMotorM({ ...c, diametroMm: c.diametroMm * 1.3, carreraMm: c.carreraMm * 1.3 });
    for (const k of ['anchoM', 'altoM', 'largoM'] as const) expect(g[k]).toBeGreaterThan(m[k]);
  });
});

describe('el motor fuera de su taller', () => {
  it('es un grupo sin luces ni cámara que se mueve con el ángulo y se suelta entero', () => {
    const c = normalizar(DE_FABRICA.find((f) => f.id === 'v8-compresor')!.config);
    const m = dibujarMotor(c);
    const casa = new THREE.Group();
    casa.add(m.grupo);
    const todas = mallas(m.grupo);
    expect(todas.length).toBeGreaterThan(10);
    m.grupo.traverse((o) => expect(o instanceof THREE.Light || o instanceof THREE.Camera).toBe(false));
    // Nada de estelas ni de la cola: eso es del taller.
    const foto = () => {
      m.grupo.updateMatrixWorld(true);
      return todas.map((o) => o.matrixWorld.elements.map((x) => x.toFixed(5)).join());
    };
    m.poner(0);
    const antes = foto();
    m.poner(90);
    expect(foto().filter((x, i) => x !== antes[i]).length).toBeGreaterThan(10);
    let sueltas = 0;
    for (const o of todas) o.geometry.addEventListener('dispose', () => sueltas++);
    const geometrias = new Set(todas.map((o) => o.geometry)).size;
    m.liberar();
    expect(casa.children).toHaveLength(0);
    expect(m.grupo.children[0]!.children).toHaveLength(0);
    expect(sueltas).toBeGreaterThanOrEqual(geometrias);
  });

  it('macizo o transparente, como en el taller', () => {
    const c = normalizar(DE_FABRICA.find((f) => f.id === 'uno')!.config);
    const claros = (m: ReturnType<typeof dibujarMotor>) => mallas(m.grupo).filter((o) => (o.material as THREE.Material).opacity < 0.5).length;
    const m = dibujarMotor(c);
    const abierto = claros(m);
    m.verCerrado(true);
    expect(claros(m)).toBeLessThan(abierto);
    m.liberar();
  });
});
