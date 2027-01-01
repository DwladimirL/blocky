// «Manejar» (F21): el ojo mira un punto de la pista. Ahí, nítido y quieto; hacia las orillas, menos detalle y más temblor, según la velocidad y lo que se elija en Ajustes.
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { AJUSTES_NORMALES, CLAVE_MANEJAR, leerManejar } from '../../../src/taller-motores/manejar/ajustes';
import { VISTAZO, Vistazo } from '../../../src/taller-motores/manejar/vista/vistazo';

/** Un dibujante de mentira que solo cuenta. */
const dibujante = () => {
  const n = { fotos: 0, cuadros: 0 };
  return { n, r: { copyFramebufferToTexture: () => n.fotos++, render: () => n.cuadros++ } as unknown as THREE.WebGLRenderer };
};
const QUIETO = { y: 0, ladea: 0 };
const suelto = (v: Vistazo) => (v as unknown as { paso: THREE.ShaderMaterial }).paso.uniforms;

describe('el vistazo', () => {
  it('se borra más cuanto más corre, y nada parado ni con el enfoque en 0', () => {
    const v = new Vistazo();
    const borra = (enfoque: number, ms: number) => {
      v.cuanto(enfoque, ms, QUIETO);
      return suelto(v).borra!.value as number;
    };
    const l = [0, 10, 30, 60].map((ms) => borra(1, ms));
    expect(l[0]).toBe(0);
    for (let i = 1; i < l.length; i++) expect(l[i]!).toBeGreaterThan(l[i - 1]!);
    // Nunca pasa de un poco: menos del 1 % del alto de la pantalla, y con 200 % el doble.
    expect(borra(1, 200)).toBeCloseTo(VISTAZO.borra, 6);
    expect(VISTAZO.borra).toBeLessThan(0.01);
    expect(borra(2, 200)).toBeCloseTo(2 * VISTAZO.borra, 6);
    expect(borra(0, 200)).toBe(0);
  });
  it('no cuesta nada cuando no hace falta: parado, apagado o con el dibujo en lo más bajo', () => {
    const v = new Vistazo();
    const { n, r } = dibujante();
    v.medir(1280, 800, 8);
    v.cuanto(1, 0, QUIETO);
    v.dibujar(r);
    v.cuanto(0, 60, { y: 0.002, ladea: 0.002 });
    v.dibujar(r);
    v.medir(1280, 800, 0);
    v.cuanto(1, 60, QUIETO);
    v.dibujar(r);
    expect(n).toEqual({ fotos: 0, cuadros: 0 });
    v.medir(1280, 800, 8);
    v.dibujar(r);
    expect(n).toEqual({ fotos: 1, cuadros: 1 });
  });
  it('los ojos llegan de a poco a donde va la pista y nunca se van a una esquina', () => {
    const v = new Vistazo();
    const { foco } = v.foco;
    v.mirar(1 / 60, new THREE.Vector3(0, 0.1, 0), null);
    expect(foco.value.x).toBeCloseTo(0.5, 6);
    v.mirar(1 / 60, new THREE.Vector3(0.9, 0.1, 0), null);
    expect(foco.value.x).toBeLessThan(0.53);
    for (let i = 0; i < 300; i++) v.mirar(1 / 60, new THREE.Vector3(5, -5, 0), null);
    expect(foco.value.x).toBeCloseTo(0.7, 3);
    expect(foco.value.y).toBeCloseTo(0.3, 3);
  });
});

describe('en Ajustes', () => {
  const con = (v: unknown) => leerManejar({ getItem: (k) => (k === CLAVE_MANEJAR ? JSON.stringify(v) : null), setItem: () => {} });
  it('el enfoque se guarda de 0 a 200 %, y lo que venga mal queda en lo normal', () => {
    expect(AJUSTES_NORMALES.enfoque).toBe(1);
    expect(con({}).enfoque).toBe(1);
    expect(con({ enfoque: 0 }).enfoque).toBe(0);
    expect(con({ enfoque: 9 }).enfoque).toBe(2);
    expect(con({ enfoque: 'mucho' }).enfoque).toBe(1);
  });
});
