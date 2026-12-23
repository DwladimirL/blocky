// BL-VR-30: la insignia «!» va a la medida de su pieza, y lo que no recibe nada no lleva un % inventado.
import { Sprite, Vector3, type PerspectiveCamera } from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { Diagnostico } from '../../../src/contratos/diagnostico';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { Escena } from '../../../src/render/escena';
import { htmlDiagnostico } from '../../../src/ui/diagnostico-html';
import { carroChico, def, lienzoFalso } from '../giro-armado/ayudas';

vi.mock('three', async (original) => {
  const { RendererFalso } = await import('../giro-armado/renderer-falso');
  return { ...(await original<typeof import('three')>()), WebGLRenderer: RendererFalso };
});

/** Lo que mide la insignia de `uid` en el mundo, vista desde `lejosM`. */
function lado(g: GrafoVehiculo, uid: string, lejosM: number): number {
  const e = new Escena(lienzoFalso());
  e.construirTaller(g, def);
  e.marcarDetonacion(new Map([[uid, 'fuerte']]));
  let s: Sprite | null = null;
  e.scene.traverse((o) => o.userData.insignia && (s = o as Sprite));
  const insignia = s! as Sprite;
  insignia.updateWorldMatrix(true, false);
  const camara = e.camaraActual as PerspectiveCamera;
  camara.position.setFromMatrixPosition(insignia.matrixWorld).add(new Vector3(0, 0, lejosM));
  insignia.onBeforeRender(null as never, null as never, camara, null as never, null as never, null as never);
  return new Vector3().setFromMatrixScale(insignia.matrixWorld).x;
}

describe('la insignia «!»', () => {
  const g = carroChico();
  const grande = g.piezas.find((p) => p.tipo === 'bloque')!.uid;
  it('en un bloque de 0,5 m mide lo de siempre', () => expect(lado(g, grande, 8)).toBeCloseTo(0.34, 3));
  it('en una pieza chica no la tapa entera', () => expect(lado(g, 'am1', 3)).toBeLessThan(0.12));
  it('de lejos se sigue viendo: el 2,2 % del alto de la pantalla', () => expect(lado(g, 'am1', 20)).toBeGreaterThan(lado(g, 'am1', 3) * 2));
});

describe('el % del diagnóstico', () => {
  const con = (uso: number, motivo: string): Diagnostico => ({ causantes: [{ tipo: 'deficit', uid: 'm', motivo }], marcadas: [{ uid: 'm', nivel: 'rojo', uso, motivo }] }) as unknown as Diagnostico;
  it('sin combustible no dice 9900 %', () => {
    const html = htmlDiagnostico(con(99, 'Motor: sin combustible, pide 3,1 L/h y no le llega nada'), true);
    expect(html).toContain('no le llega nada');
    expect(html).not.toMatch(/9900|%<\/b>/);
  });
  it('una sobrecarga de verdad sí lleva su %', () => expect(htmlDiagnostico(con(1.37, 'Falta fuerza'), true)).toContain('137 %'));
});
