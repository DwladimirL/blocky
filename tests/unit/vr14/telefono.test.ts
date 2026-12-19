// BL-VR-14: tres defectos de toque del teléfono vertical (390 × 844), también en 1024 × 1366: el botón de sonido que tapaba botones y hojas, soltar lo
// elegido con el dedo con la hoja de abajo abierta, y la hoja de recuperar que tapaba «Cargar» de Planos. Lo puro en Node; el recorrido real lo hacen
// tests/e2e/editor-logica.cjs y tests/e2e/taller-f9.cjs.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { lugarSinTapar, sePisan, SELECTOR_OBSTACULOS_SONIDO } from '../../../src/audio/registro';
import { abajoPlacaSobreHoja, htmlPlaca, SEPARACION_BARRA_PX } from '../../../src/ui/barra-contextual';
import { apartarHojaRecuperar, SELECTOR_DIALOGOS_ENCIMA } from '../../../src/ui/recuperar';

const leer = (r: string) => readFileSync(r, 'utf8');
const TEL = { ancho: 390, alto: 844 };
const IPAD = { ancho: 1024, alto: 1366 };

describe('botón de sonido: no tapa botones ni hojas', () => {
  it('sePisan: tocarse por el borde no cuenta', () => {
    const a = { x: 0, y: 0, ancho: 50, alto: 50 };
    expect(sePisan(a, { x: 49, y: 10, ancho: 10, alto: 10 })).toBe(true);
    expect(sePisan(a, { x: 50, y: 10, ancho: 10, alto: 10 })).toBe(false);
  });

  it('libre en su sitio: no se mueve', () => {
    expect(lugarSinTapar({ x: 8, y: 600, ancho: 50, alto: 50 }, [], TEL, false)).toEqual({ x: 8, y: 600 });
  });

  it('en la prueba del teléfono se corre a la izquierda de la columna de botones (el botón de modo ya no queda debajo)', () => {
    // Medido en develop: sonido en 332,273 (50 × 50); «normal» (accion-modo) en 322–382 × 295–347; «Gráficas» en 8–105 × 273–317.
    const modo = { x: 322, y: 295, ancho: 60, alto: 412 };
    const graficas = { x: 8, y: 273, ancho: 97, alto: 44 };
    const l = lugarSinTapar({ x: 332, y: 273, ancho: 50, alto: 50 }, [modo, graficas], TEL, true)!;
    expect(l.y).toBe(273);
    expect(l.x + 50).toBeLessThanOrEqual(322);
    expect(sePisan({ ...l, ancho: 50, alto: 50 }, modo) || sePisan({ ...l, ancho: 50, alto: 50 }, graficas)).toBe(false);
  });

  it('en el taller sube por encima de un pie de hoja (+ Regla) que lo pisa', () => {
    const pie = { x: 0, y: 770, ancho: 390, alto: 74 };
    const l = lugarSinTapar({ x: 8, y: 786, ancho: 50, alto: 50 }, [pie], TEL, false)!;
    expect(l.y + 50).toBeLessThanOrEqual(770);
    expect(l.x).toBe(8);
  });

  it('con una hoja o un fondo de diálogo a pantalla entera no hay sitio: null (se esconde)', () => {
    expect(lugarSinTapar({ x: 8, y: 786, ancho: 50, alto: 50 }, [{ x: 0, y: 0, ...{ ancho: TEL.ancho, alto: TEL.alto } }], TEL, false)).toBeNull();
    expect(lugarSinTapar({ x: 8, y: 1300, ancho: 50, alto: 50 }, [{ x: 0, y: 0, ancho: IPAD.ancho, alto: IPAD.alto }], IPAD, true)).toBeNull();
  });

  it('siempre dentro de la ventana, también en 1024 × 1366', () => {
    const l = lugarSinTapar({ x: 2000, y: 2000, ancho: 50, alto: 50 }, [], IPAD, false)!;
    expect(l.x).toBeLessThanOrEqual(IPAD.ancho - 50 - 8);
    expect(l.y).toBeLessThanOrEqual(IPAD.alto - 50 - 8);
  });

  it('cuenta como obstáculo los botones, las hojas, el editor de lógica y los fondos de diálogo', () => {
    for (const s of ['button', '[role="dialog"]', '.bl-logica', '.bl-forma', '.bl-modal', '.bl-vista-fondo', '.bl-ayuda', '.bl-recuperar']) expect(SELECTOR_OBSTACULOS_SONIDO).toContain(s);
  });

  it('z-index por debajo de las hojas y clase para esconderse', () => {
    const css = leer('src/audio/sonido.css');
    const z = /\.bl-sonido \{[^}]*z-index: ([^;]+);/.exec(css)?.[1] ?? '';
    expect(z).not.toContain('z-sheet) +');
    expect(['var(--z-hud)', 'calc(var(--z-sheet) - 1)']).toContain(z.trim());
    expect(css).toMatch(/\.bl-sonido--tapado \{\s*visibility: hidden;/);
  });
});

describe('soltar con el dedo', () => {
  it('la placa trae ✕ con nombre accesible y ayuda que nombra Esc', () => {
    const h = htmlPlaca('Bloque', '25 kg', true);
    expect(h).toContain('data-ctx="soltar"');
    expect(h).toContain('aria-label="Soltar la selección"');
    expect(h).toContain('data-ayuda="Soltar la selección (Esc)"');
  });

  it('teléfono con la hoja de abajo abierta: la placa va justo encima de la hoja', () => {
    expect(abajoPlacaSobreHoja('CV', true, 844, 542)).toBe(844 - 542 + SEPARACION_BARRA_PX);
  });

  it('sin hoja, o en otra clase de tamaño, la placa va en su sitio de siempre', () => {
    expect(abajoPlacaSobreHoja('CV', false, 844, 542)).toBeNull();
    expect(abajoPlacaSobreHoja('CV', true, 844, null)).toBeNull();
    for (const c of ['CH', 'M', 'A'] as const) expect(abajoPlacaSobreHoja(c, true, 1366, 900)).toBeNull();
  });

  it('el CSS esconde solo la barra (no la placa) con la hoja abierta en el teléfono', () => {
    const css = leer('src/ui/barra-contextual.css');
    expect(css).not.toMatch(/body\[data-clase="CV"\] \.bl-con-forma \.bl-ctx-caja \{ display: none; \}/);
    expect(css).toContain('body[data-clase="CV"] .bl-con-forma .bl-ctx { display: none; }');
    expect(css).toContain('.bl-ctx-caja:not(.bl-ctx-caja--sobre-hoja) { display: none; }');
  });
});

describe('hoja de recuperar: no tapa Planos', () => {
  it('se aparta mientras un diálogo está a la vista y vuelve al cerrarlo', () => {
    expect(apartarHojaRecuperar([])).toBe(false);
    expect(apartarHojaRecuperar([{ visible: false }])).toBe(false);
    expect(apartarHojaRecuperar([{ visible: false }, { visible: true }])).toBe(true);
  });

  it('mira Planos, Vista y Atajos', () => {
    expect(SELECTOR_DIALOGOS_ENCIMA).toContain('.bl-modal:not([hidden])');
    expect(SELECTOR_DIALOGOS_ENCIMA).toContain('.bl-vista-fondo');
    expect(SELECTOR_DIALOGOS_ENCIMA).toContain('.bl-ayuda');
  });
});
