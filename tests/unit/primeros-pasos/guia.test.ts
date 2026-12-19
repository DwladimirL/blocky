// BL-MJ-4 · la guía de primeros pasos: los 5 pasos, cuándo pasa sola, «Siguiente», «Saltar» y cuándo se abre sola.
import { describe, expect, it } from 'vitest';
import { CLAVE_GUIA_VISTA, contarPiezas, debeAbrirseSola, GuiaPrimerosPasos, marcarGuiaVista, PASOS_GUIA, pasoCumplido } from '../../../src/primeros-pasos/guia';

const conteo = (o: Record<string, number> = {}) => o;

function almacen(inicial: Record<string, string> = {}) {
  const m = new Map(Object.entries(inicial));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
}

describe('pasos de la guía', () => {
  it('son 5, de cero a probar un carro y volver, cada uno con su control a resaltar', () => {
    expect(PASOS_GUIA.map((p) => p.id)).toEqual(['bloque', 'ruedas', 'motor', 'probar', 'volver']);
    for (const p of PASOS_GUIA) {
      expect(p.objetivo.length).toBeGreaterThan(0);
      expect(p.texto.length).toBeGreaterThan(20);
    }
    expect(PASOS_GUIA[3]!.objetivo).toContain('[data-prueba="probar"]');
  });

  it('contarPiezas cuenta por tipo', () => {
    const g = { piezas: [{ tipo: 'bloque' }, { tipo: 'rueda' }, { tipo: 'rueda' }] } as never;
    expect(contarPiezas(g)).toEqual({ bloque: 1, rueda: 2 });
  });

  it('un paso de piezas cuenta lo puesto desde que empezó el paso, no lo que ya había', () => {
    const ruedas = PASOS_GUIA[1]!;
    expect(pasoCumplido(ruedas, conteo({ rueda: 4 }), conteo({ rueda: 5 }), 'taller')).toBe(false);
    expect(pasoCumplido(ruedas, conteo({ rueda: 4 }), conteo({ rueda: 6 }), 'taller')).toBe(true);
  });
});

describe('GuiaPrimerosPasos', () => {
  it('pasa sola al hacer cada paso y termina al volver al taller', () => {
    const g = new GuiaPrimerosPasos(conteo(), 'taller');
    expect(g.numero).toBe(1);
    expect(g.notar(conteo({ bloque: 1 }), 'taller')).toBe(true);
    expect(g.paso!.id).toBe('ruedas');
    expect(g.notar(conteo({ bloque: 1, rueda: 1 }), 'taller')).toBe(false);
    expect(g.notar(conteo({ bloque: 1, rueda: 2 }), 'taller')).toBe(true);
    expect(g.notar(conteo({ bloque: 1, rueda: 2, 'motor-electrico': 1 }), 'taller')).toBe(true);
    expect(g.paso!.id).toBe('probar');
    // Volver al taller no cuenta mientras no se haya probado (el modo no cambió).
    expect(g.notar(conteo({ bloque: 1, rueda: 2, 'motor-electrico': 1 }), 'taller')).toBe(false);
    expect(g.notar(conteo({ bloque: 1, rueda: 2, 'motor-electrico': 1 }), 'manejo')).toBe(true);
    expect(g.paso!.id).toBe('volver');
    expect(g.notar(conteo({ bloque: 1, rueda: 2, 'motor-electrico': 1 }), 'manejo')).toBe(false);
    expect(g.notar(conteo({ bloque: 1, rueda: 2, 'motor-electrico': 1 }), 'taller')).toBe(true);
    expect(g.fin).toBe('terminada');
    expect(g.paso).toBeNull();
    expect(g.numero).toBe(0);
  });

  it('«Siguiente» pasa sin hacer el paso y tras el último termina', () => {
    const g = new GuiaPrimerosPasos(conteo(), 'taller');
    for (let i = 0; i < 5; i++) g.siguiente(conteo(), 'taller');
    expect(g.fin).toBe('terminada');
  });

  it('«Saltar» la cierra como saltada y ya no cambia', () => {
    const g = new GuiaPrimerosPasos(conteo(), 'taller');
    g.saltar();
    expect(g.fin).toBe('saltada');
    expect(g.notar(conteo({ bloque: 3 }), 'taller')).toBe(false);
    g.siguiente(conteo(), 'taller');
    expect(g.fin).toBe('saltada');
  });

  it('un taller con piezas al abrirla no da el paso por hecho', () => {
    const g = new GuiaPrimerosPasos(conteo({ bloque: 6 }), 'taller');
    expect(g.notar(conteo({ bloque: 6 }), 'taller')).toBe(false);
    expect(g.notar(conteo({ bloque: 7 }), 'taller')).toBe(true);
  });
});

describe('cuándo se abre sola', () => {
  it('la primera vez sí; vista (terminada o saltada) no', () => {
    const a = almacen();
    expect(debeAbrirseSola(a, '', false)).toBe(true);
    marcarGuiaVista(a, 'saltada');
    expect(a.m.get(CLAVE_GUIA_VISTA)).toBe('saltada');
    expect(debeAbrirseSola(a, '', false)).toBe(false);
  });

  it('no con un ejemplo en la dirección ni con un programa de pruebas; `?guia=1` la fuerza y `?guia=0` la apaga', () => {
    expect(debeAbrirseSola(almacen(), '?ejemplo=carro', false)).toBe(false);
    expect(debeAbrirseSola(almacen(), '', true)).toBe(false);
    expect(debeAbrirseSola(almacen({ [CLAVE_GUIA_VISTA]: 'terminada' }), '?guia=1', true)).toBe(true);
    expect(debeAbrirseSola(almacen(), '?guia=0', false)).toBe(false);
  });

  it('sin almacenamiento (o si falla) no se abre sola ni rompe', () => {
    expect(debeAbrirseSola(null, '', false)).toBe(false);
    const roto = { getItem: () => { throw new Error('privado'); }, setItem: () => { throw new Error('privado'); } };
    expect(debeAbrirseSola(roto, '', false)).toBe(false);
    expect(() => marcarGuiaVista(roto, 'terminada')).not.toThrow();
  });
});
