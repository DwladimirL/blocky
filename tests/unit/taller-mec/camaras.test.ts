// BL-T4-TALLER (c): cámaras del vehículo (D-42): la lista, el ciclo, el texto del HUD, el encuadre y las piezas que envuelven la cámara.
import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { camaraSiguiente, CAMPO_PERSECUCION_GRADOS, encuadreDeCamara, listaDeCamaras, piezasQueEnvuelven, textoCamaraActiva } from '../../../src/render/camaras';
import { def, puerta } from './ayudas';

const conSegundaCamara = () => {
  const g = puerta();
  g.piezas.push({ uid: 'k2', tipo: 'camara', posicion: [0, 1.5, 0.5], rotacion: [0, 90, 0], enGrilla: false });
  return g;
};

describe('lista y ciclo', () => {
  it('sin piezas cámara solo hay la de persecución y el HUD no dice nada', () => {
    const g = puerta();
    g.piezas = g.piezas.filter((p) => p.tipo !== 'camara');
    const l = listaDeCamaras(g, def);
    expect(l.map((c) => c.id)).toEqual(['persecucion']);
    expect(l[0]!.campoVisionGrados).toBe(CAMPO_PERSECUCION_GRADOS);
    expect(textoCamaraActiva(l, 0)).toBeNull();
    expect(camaraSiguiente(0, 1)).toBe(0);
  });

  it('persecución primero y luego cada cámara con su campo de visión; C da la vuelta', () => {
    const l = listaDeCamaras(conSegundaCamara(), def);
    expect(l.map((c) => c.id)).toEqual(['persecucion', 'k1', 'k2']);
    expect(l.map((c) => c.nombre)).toEqual(['Persecución', 'Cámara 1', 'Cámara 2']);
    expect(l[1]!.campoVisionGrados).toBe(70);
    let i = 0;
    const vistas = [0, 1, 2, 0].map(() => {
      const v = i;
      i = camaraSiguiente(i, l.length);
      return v;
    });
    expect(vistas).toEqual([0, 1, 2, 0]);
    expect(i).toBe(1);
  });

  it('el HUD dice cuál es la activa y cuántas hay', () => {
    const l = listaDeCamaras(conSegundaCamara(), def);
    expect(textoCamaraActiva(l, 0)).toBe('Cámara: Persecución (1 de 3)');
    expect(textoCamaraActiva(l, 2)).toBe('Cámara: Cámara 2 (3 de 3)');
    expect(textoCamaraActiva(l, 99)).toBe('Cámara: Cámara 2 (3 de 3)');
  });
});

describe('encuadre', () => {
  it('mira hacia el +Z de la pieza (Three.js mira por −Z: media vuelta sobre Y) desde su posición', () => {
    const k1 = puerta().piezas.find((p) => p.uid === 'k1')!;
    const e = encuadreDeCamara(k1, new Matrix4());
    expect(e.posicion.toArray()).toEqual([0.25, 0.6, -0.5]);
    const mira = new Vector3(0, 0, -1).applyQuaternion(e.rotacion);
    expect(mira.x).toBeCloseTo(0, 6);
    expect(mira.z).toBeCloseTo(1, 6);
  });

  it('va donde la lleve su cuerpo y gira con él', () => {
    const k1 = puerta().piezas.find((p) => p.uid === 'k1')!;
    const cuerpo = new Matrix4().makeRotationY(Math.PI / 2).setPosition(10, 0, 0);
    const e = encuadreDeCamara(k1, cuerpo);
    expect(e.posicion.x).toBeCloseTo(10 + -0.5, 6);
    const mira = new Vector3(0, 0, -1).applyQuaternion(e.rotacion);
    expect(mira.x).toBeCloseTo(1, 6);
    expect(mira.z).toBeCloseTo(0, 6);
  });

  it('una cámara de piezas con rotación mira por su propio +Z', () => {
    const k2 = conSegundaCamara().piezas.find((p) => p.uid === 'k2')!;
    const mira = new Vector3(0, 0, -1).applyQuaternion(encuadreDeCamara(k2, new Matrix4()).rotacion);
    expect(Math.abs(mira.x)).toBeCloseTo(1, 6);
  });
});

describe('piezasQueEnvuelven', () => {
  it('una cámara metida dentro de un bloque lo trae en la lista (se dibuja transparente); la cámara en un borde, no', () => {
    const g = puerta();
    const k1 = g.piezas.find((p) => p.uid === 'k1')!;
    const bloque = g.piezas.find((p) => p.tipo === 'bloque')!;
    k1.posicion = [...bloque.posicion];
    expect(piezasQueEnvuelven(g, def, 'k1')).toContain(bloque.uid);
    k1.posicion = [bloque.posicion[0] + 50, bloque.posicion[1], bloque.posicion[2]];
    expect(piezasQueEnvuelven(g, def, 'k1')).toEqual([]);
  });

  it('no cuenta a otras cámaras ni a la propia, y un uid que no existe da lista vacía', () => {
    const g = conSegundaCamara();
    g.piezas.find((p) => p.uid === 'k2')!.posicion = [...g.piezas.find((p) => p.uid === 'k1')!.posicion];
    expect(piezasQueEnvuelven(g, def, 'k1')).not.toContain('k2');
    expect(piezasQueEnvuelven(g, def, 'k1')).not.toContain('k1');
    expect(piezasQueEnvuelven(g, def, 'nada')).toEqual([]);
  });
});
