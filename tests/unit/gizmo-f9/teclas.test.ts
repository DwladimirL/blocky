// BL-T9-GIZMO: las teclas del taller unificado (TECLAS_TALLER_F9) llegan como acciones abstractas; las flechas son de lo elegido solo con algo elegido.
import { describe, expect, it } from 'vitest';
import { BOTONES_TALLER_F9, TECLAS_TALLER_F9 } from '../../../src/contratos/seleccion';
import { claveDeTecla, EstadoEntrada, type Modificadores } from '../../../src/entrada/entrada';

function mods(tecla: string): { codigo: string; mod: Modificadores } {
  const partes = tecla.split('+');
  const codigo = partes.pop()!;
  return { codigo, mod: { ctrl: false, shift: partes.includes('Shift'), alt: partes.includes('Alt') } };
}

function nuevo(seleccion: boolean): EstadoEntrada {
  const e = new EstadoEntrada();
  e.alPulsarBoton = null;
  e.fijarHaySeleccion(seleccion);
  return e;
}

describe('teclas del taller F9 con algo elegido', () => {
  for (const b of BOTONES_TALLER_F9) {
    for (const t of TECLAS_TALLER_F9[b]) {
      it(`${t} → ${b}`, () => {
        const e = nuevo(true);
        const { codigo, mod } = mods(t);
        expect(claveDeTecla(codigo, mod)).toBe(t);
        expect(e.procesarTecla(codigo, true, mod)).toBe(true);
        const a = e.leer(1);
        expect(a.pulsados[b]).toBe(true);
        // Solo ese botón del taller F9, y ni la cámara ni girar +15°.
        for (const otro of BOTONES_TALLER_F9) if (otro !== b) expect(a.pulsados[otro], otro).toBe(false);
        expect(a.ejes.camaraX).toBe(0);
        expect(a.ejes.camaraY).toBe(0);
        expect(a.pulsados.rotar).toBe(false);
        e.procesarTecla(codigo, false, mod);
        expect(e.leer(2).botones[b]).toBe(false);
      });
    }
  }
});

describe('sin nada elegido', () => {
  it('las flechas siguen siendo la cámara y Tab es del navegador', () => {
    const e = nuevo(false);
    e.procesarTecla('ArrowRight', true, { ctrl: false, shift: false });
    let a = e.leer(1);
    expect(a.ejes.camaraX).toBe(1);
    expect(a.pulsados.gizmoDerecha).toBe(false);
    e.procesarTecla('ArrowRight', false);
    expect(e.procesarTecla('Tab', true, { ctrl: false, shift: false })).toBe(false);
    a = e.leer(2);
    expect(a.pulsados.asaSiguiente).toBe(false);
    expect(a.ejes.camaraX).toBe(0);
  });
  it('Esc (subirNivel) y Mayús + R (rotarInverso) valen igual; R sola sigue siendo rotar', () => {
    const e = nuevo(false);
    e.procesarTecla('Escape', true, { ctrl: false, shift: false });
    expect(e.leer(1).pulsados.subirNivel).toBe(true);
    e.procesarTecla('Escape', false);
    e.procesarTecla('KeyR', true, { ctrl: false, shift: true });
    let a = e.leer(2);
    expect(a.pulsados.rotarInverso).toBe(true);
    expect(a.pulsados.rotar).toBe(false);
    e.procesarTecla('KeyR', false);
    e.leer(3);
    e.procesarTecla('KeyR', true, { ctrl: false, shift: false });
    a = e.leer(4);
    expect(a.pulsados.rotar).toBe(true);
    expect(a.pulsados.rotarInverso).toBe(false);
  });
});

describe('Esc en la prueba y en el modo «Vía»', () => {
  it('sube un nivel en manejo y en la vía; las flechas allí siguen su tabla', () => {
    const e = nuevo(true);
    e.cambiarPerfil({ modo: 'manejo', vehiculo: 'tierra' });
    e.procesarTecla('Escape', true, { ctrl: false, shift: false });
    let a = e.leer(1);
    expect(a.pulsados.subirNivel).toBe(true);
    e.procesarTecla('Escape', false);
    e.procesarTecla('ArrowUp', true, { ctrl: false, shift: false });
    a = e.leer(2);
    expect(a.ejes.acelerar).toBe(1);
    expect(a.pulsados.gizmoArriba).toBe(false);
    e.cambiarPerfil({ modo: 'taller', vehiculo: 'tierra' });
    e.fijarModoVia(true);
    e.procesarTecla('Escape', true, { ctrl: false, shift: false });
    expect(e.leer(3).pulsados.subirNivel).toBe(true);
    e.procesarTecla('Escape', false);
    e.procesarTecla('ArrowLeft', true, { ctrl: false, shift: false, alt: true });
    a = e.leer(4);
    expect(a.ejes.camaraX).toBe(-1);
    expect(a.pulsados.gizmoEncogerAncho).toBe(false);
  });
});

describe('detalles del teclado', () => {
  it('con Ctrl no hay gizmo (Ctrl + flechas, Ctrl + Mayús + R son del navegador o de otra acción)', () => {
    const e = nuevo(true);
    e.procesarTecla('ArrowRight', true, { ctrl: true, shift: false });
    expect(e.leer(1).pulsados.gizmoDerecha).toBe(false);
  });
  it('mantener una flecha del gizmo repite un paso por repetición del teclado; R mantenida no repite', () => {
    const e = nuevo(true);
    const m = { ctrl: false, shift: false };
    e.procesarTecla('ArrowRight', true, m);
    expect(e.leer(1).pulsados.gizmoDerecha).toBe(true);
    expect(e.leer(2).pulsados.gizmoDerecha).toBe(false);
    e.procesarTecla('ArrowRight', true, m, true);
    expect(e.leer(3).pulsados.gizmoDerecha).toBe(true);
    e.procesarTecla('KeyR', true, { ctrl: false, shift: true });
    e.leer(4);
    e.procesarTecla('KeyR', true, { ctrl: false, shift: true }, true);
    expect(e.leer(5).pulsados.rotarInverso).toBe(false);
  });
  it('al elegir o soltar la selección, la flecha apretada se suelta (no sigue moviendo la cámara)', () => {
    const e = nuevo(false);
    e.procesarTecla('ArrowUp', true, { ctrl: false, shift: false });
    expect(e.leer(1).ejes.camaraY).toBe(1);
    e.fijarHaySeleccion(true);
    expect(e.leer(2).ejes.camaraY).toBe(0);
    expect(e.haySeleccion).toBe(true);
  });
  it('Tab y Esc se sueltan al subir aunque no estén en la tabla de siempre', () => {
    const e = nuevo(true);
    e.procesarTecla('Tab', true, { ctrl: false, shift: false });
    expect(e.leer(1).botones.asaSiguiente).toBe(true);
    expect(e.procesarTecla('Tab', false)).toBe(true);
    expect(e.leer(2).botones.asaSiguiente).toBe(false);
  });
  it('ningún sistema fuera de src/entrada/ escucha keydown del teclado del taller para el gizmo (las teclas pasan por la entrada)', async () => {
    const { readFileSync } = await import('node:fs');
    const { fuenteDe } = await import('../partir/fuente');
    for (const texto of [readFileSync('src/render/gizmo.ts', 'utf8'), fuenteDe('src/render/escena.ts')]) expect(texto).not.toMatch(/keydown|keyup/);
  });
});
