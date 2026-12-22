// F16 · BL-T16-DIBUJAR: cuando no se puede, sale el motivo con su salida y la pieza queda como estaba.
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../../src/contratos/comunes';
import type { PuntoCara } from '../../../src/contratos/rasgos';
import { MAX_RASGOS_POR_PIEZA } from '../../../src/contratos/rasgos';
import { dibujosDe } from '../../../src/editor/dibujo/cambio';
import { errorDe } from '../../../src/editor/dibujo/textos';
import { camposDe, htmlHojaDibujar } from '../../../src/ui/modelar/hoja-dibujar';
import { grafoDe, montar, pieza } from './ayuda';

const FRENTE: Vec3 = [0, 0, 1];

describe('los trazos que no sirven', () => {
  const conMano = () => {
    const t = montar(grafoDe(pieza('a')), [0, 0.25, 1.4]);
    t.abrir('a');
    t.d.elegirHerramienta('mano');
    const c = t.cara('a', FRENTE);
    return { t, trazo: (qs: PuntoCara[]) => t.arrastrar(...qs.map((q) => c.px(q))) };
  };
  it('abierto: dice cuánto falta; Unir puntas lo cierra', () => {
    const { t, trazo } = conMano();
    trazo([[-100, -100], [100, -100], [100, 100], [0, 100]]);
    const e = t.d.estado()!;
    expect(e.error?.motivo).toBe('abierto');
    expect(e.error?.texto).toMatch(/a \d+ mm/);
    t.d.unirPuntas();
    expect(t.d.estado()!).toMatchObject({ error: null, etapa: 'contorno' });
  });
  it('se cruza: marca dónde; se puede dejar como línea', () => {
    const { t, trazo } = conMano();
    trazo([[-100, -100], [100, 100], [100, -100], [-100, 100], [-100, -100]]);
    expect(t.d.estado()!.error?.motivo).toBe('cruza');
    const m = t.d.escenaDibujo().marca!;
    expect(Math.hypot(m[0], m[1])).toBeLessThan(15);
    t.d.dejarComoLinea();
    expect(t.d.estado()!.dibujo?.forma.tipo).toBe('trazo');
  });
});

describe('las caras y las piezas que no sirven', () => {
  it('una cara curva lo dice y ofrece las planas', () => {
    // Un cilindro levantado que ya se fundió con la forma: su costado es curvo y no es de ningún dibujo.
    const u = montar(grafoDe(pieza('a')));
    u.abrir('a');
    const c = u.cara('a', FRENTE);
    u.arrastrar(c.px([0, 0]), c.px([100, 0]));
    u.d.ponerHondo(-150);
    const { rasgos: _r, ...fundida } = structuredClone(u.p('a'));
    const antes = JSON.stringify(fundida);
    const t = montar(grafoDe(fundida), [2, 0.25, 0.6]);
    t.abrir('a');
    t.tocar(t.px('a', [100, 0, 325]));
    const e = t.d.estado()!;
    expect(e.error?.motivo).toBe('curva');
    expect(t.d.escenaDibujo().carasPlanas.length).toBeGreaterThan(0);
    expect(JSON.stringify(t.p('a'))).toBe(antes);
    // Arrastrar en ella tampoco dibuja.
    t.arrastrar(t.px('a', [100, 0, 300]), t.px('a', [100, 60, 350]));
    expect(t.d.estado()!).toMatchObject({ etapa: 'elegir', error: { motivo: 'curva' } });
  });
  it('una pieza que funciona no ofrece «Dibujar»', () => {
    const t = montar(grafoDe(pieza('m', 'motor-electrico')));
    t.sel.elegir({ tipo: 'pieza', pieza: 'm' });
    expect(t.d.puedeAbrir).toBe(false);
    t.d.abrir();
    const e = t.d.estado();
    if (e) {
      expect(e.error?.motivo).toBe('funciona');
      const html = htmlHojaDibujar(e, [], false, null);
      expect(html).toContain('data-motivo="funciona"');
      expect(html).not.toContain('data-dib="forma"');
    }
  });
});

describe('lo que no cabe', () => {
  const conCirculo = () => {
    const t = montar(grafoDe(pieza('a')));
    t.abrir('a');
    const c = t.cara('a', FRENTE);
    t.arrastrar(c.px([0, 0]), c.px([100, 0]));
    t.d.ponerHondo(50);
    return { t, c, antes: JSON.stringify(t.p('a')) };
  };
  it('un hondo que dejaría la pared en nada', () => {
    const { t, antes } = conCirculo();
    expect(t.d.ponerHondo(500)).toBe(false);
    expect(t.d.estado()!.error?.motivo).toBe('pared');
    expect(JSON.stringify(t.p('a'))).toBe(antes);
    t.d.atravesar(true);
    expect(dibujosDe(t.p('a'))[0]!.atravesar).toBe(true);
  });
  it('0 mm no borra el dibujo', () => {
    const { t, antes } = conCirculo();
    expect(t.d.ponerHondo(0)).toBe(false);
    expect(t.d.estado()!.error?.texto).toContain('Borrar dibujo');
    expect(JSON.stringify(t.p('a'))).toBe(antes);
  });
  it('salirse de la cara solo avisa', () => {
    const { t, c } = conCirculo();
    t.jalar('mover', c.px([0, 0]), c.px([200, 0]));
    t.d.soltarAsa();
    expect(dibujosDe(t.p('a'))[0]!.centroMm).toEqual([200, 0]);
    expect(t.d.estado()!.nota?.motivo).toBe('borde');
  });
  it('hasta ese número de dibujos por pieza', () => {
    const t = montar(grafoDe(pieza('a')));
    t.abrir('a');
    const c = t.cara('a', FRENTE);
    for (let i = 0; i < MAX_RASGOS_POR_PIEZA + 1; i++) {
      t.d.elegirHerramienta('tornillo');
      t.tocar(c.px([-200 + (i % 8) * 50, -200 + Math.floor(i / 8) * 50]));
    }
    expect(t.avisos.some((a) => a.includes(`hasta ${MAX_RASGOS_POR_PIEZA} dibujos`))).toBe(true);
  });
  it('cada código tiene su texto con medida y salida', () => {
    const f = (rechazo: Parameters<typeof errorDe>[0]['rechazo']) => errorDe({ motivo: 'x', rechazo }, 'Motor');
    expect(f({ codigo: 'tope', triangulos: 4000 } as never)).toMatchObject({ motivo: 'tope', texto: expect.stringContaining('4000') });
    expect(f({ codigo: 'no-cabe', medidaMm: 600, maximaMm: 500 } as never).texto).toContain('600 mm no caben');
    expect(f({ codigo: 'pared', quedanMm: 0 } as never).texto).toContain('Atravesar');
    expect(errorDe({ motivo: 'la pieza saldría deformada' })).toMatchObject({ motivo: 'otro', texto: expect.stringContaining('quedó como estaba') });
  });
});

describe('la hoja', () => {
  it('cada forma lleva sus medidas', () => {
    const n = (f: Parameters<typeof camposDe>[0], a: number | null = null) => camposDe(f, 0, a).map((c) => c.nombre);
    expect(n({ tipo: 'circulo', radioMm: 10 })).toEqual(['Diámetro', 'Giro']);
    expect(n({ tipo: 'esquinaRedonda', anchoMm: 20, altoMm: 10, radioMm: 2 })).toEqual(['Ancho', 'Alto', 'Esquina', 'Giro']);
    expect(n({ tipo: 'ranura', largoMm: 20, anchoMm: 5 })).toEqual(['Largo', 'Ancho', 'Giro']);
    expect(n({ tipo: 'trazo', puntosMm: [[0, 0], [9, 0]], anchoMm: 3 }, 0.5)).toEqual(['Ancho', 'Alisado']);
    expect(n({ tipo: 'sello', sello: 'rejilla', anchoMm: 20, altoMm: 10, barras: 3 })).toEqual(['Ancho', 'Alto', 'Barras', 'Giro']);
  });
  it('solo contorno: 0 mm, ni Hundir ni Levantar elegidos, sin Atravesar', () => {
    const t = montar(grafoDe(pieza('a')));
    t.abrir('a');
    const c = t.cara('a', FRENTE);
    t.arrastrar(c.px([0, 0]), c.px([100, 0]));
    const html = htmlHojaDibujar(t.d.estado()!, ['dibujar', 'forma'], false, null);
    expect(html).toContain('Modelar · Círculo 1');
    expect(html).toMatch(/value="0" data-dib-campo="hondo"/);
    expect(html).not.toContain('aria-checked="true" data-dib="hundir"');
    expect(html).not.toContain('data-dib="atravesar"');
  });
});
