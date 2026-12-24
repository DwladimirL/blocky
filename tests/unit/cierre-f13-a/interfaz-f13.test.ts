// BL-T13-CIERRE-A: lo puro de la hoja «Clima y terreno», «En el agua ≈», el catálogo con la Hélice y el tren motriz que la mueve.
import { describe, expect, it } from 'vitest';
import { cargarCatalogo, CATALOGO_CON_CINTA, CATALOGO_F13 } from '../../../src/catalogo';
import { reflejoPorDefecto } from '../../../src/contratos/catalogo';
import { BARCO_MADERA_EJEMPLO, CARRO_EJEMPLO } from '../../../src/contratos/ejemplos';
import { OLEAJE_CALMA } from '../../../src/contratos/clima';
import { LAGO, MAR, OLEAJE_MAR_POR_DEFECTO, SUELO_CON_RAMPA, terrenosDeClima } from '../../../src/mundo/escenarios';
import { oleajeAcotado, PREPARADOS_OLEAJE, textoBotonClima, vecesFrenada } from '../../../src/ui/clima';
import { factorDelClima } from '../../../src/clima/factores';
import { sesionAlElegirTerreno, terrenoDeLista } from '../../../src/arranque/prueba';
import { cifrasEnElAgua } from '../../../src/stats/agua';
import { esExtremoDelTren, planTren } from '../../../src/fisica/tren-motriz';
import { agarreConClima } from '../../../src/fisica/ruedas';
import { oleajeBienFormado } from '../../../src/contratos/clima';

const def = cargarCatalogo(CATALOGO_F13).obtener;

describe('catálogo con ?f13', () => {
  it('la Hélice va tras la Cinta, con categoría `helice`; sin ?f13 el catálogo es el de siempre', () => {
    const ids = CATALOGO_F13.piezas.map((p) => p.id);
    const cinta = CATALOGO_F13.piezas.findIndex((p) => !!p.cinta);
    expect(ids[cinta + 1]).toBe('helice');
    expect(def('helice')!.categoria).toBe('helice');
    expect(reflejoPorDefecto({ categoria: 'helice' })).toBe('giro');
    expect(CATALOGO_CON_CINTA.piezas.some((p) => p.id === 'helice')).toBe(false);
    expect(CATALOGO_F13.piezas.length).toBe(CATALOGO_CON_CINTA.piezas.length + 1);
  });

  it('la hélice es un extremo del tren motriz, como una rueda', () => {
    expect(esExtremoDelTren('helice')).toBe(true);
    expect(esExtremoDelTren('rueda')).toBe(true);
    expect(esExtremoDelTren('estructura')).toBe(false);
    // Un motor de cilindros unido a la hélice le da par por su camino (modo directo).
    const g = {
      ...BARCO_MADERA_EJEMPLO,
      piezas: [...BARCO_MADERA_EJEMPLO.piezas, { uid: 'm', tipo: 'motor-cilindros', posicion: [0, 0.8, 0] as [number, number, number], rotacion: [0, 0, 0] as [number, number, number], enGrilla: false }, { uid: 'h', tipo: 'helice', posicion: [0, 0.1, -1.1] as [number, number, number], rotacion: [0, 0, 0] as [number, number, number], enGrilla: false }],
      uniones: [...BARCO_MADERA_EJEMPLO.uniones, { uid: 'b', tipo: 'bisagra' as const, a: { pieza: 'h', punto: 'eje' }, b: { pieza: 'm', punto: 'salida' } }],
    };
    if (!def('motor-cilindros')) return;
    const plan = planTren(g, def);
    expect(plan.motores[0]?.ramas.map((r) => r.rueda)).toEqual(['h']);
  });
});

describe('hoja «Clima y terreno»', () => {
  it('el botón dice clima y factor de agarre; en el Mar suma la ola', () => {
    expect(textoBotonClima({ clima: { tipo: 'seco', intensidad: 0 }, oleaje: OLEAJE_CALMA }, false)).toBe('☀ Seco ×1,0');
    const lluvia = { clima: { tipo: 'lluvia' as const, intensidad: 1 }, oleaje: OLEAJE_MAR_POR_DEFECTO };
    const k = factorDelClima(lluvia.clima).agarre.valor!;
    expect(textoBotonClima(lluvia, false)).toBe(`☂ Lluvia ×${k.toFixed(2).replace('.', ',')}`);
    expect(textoBotonClima(lluvia, true)).toMatch(/· ola 0,8 m$/);
    // Desvío registrado (Clima.md): nieve al 80 % da ×0,39 con la tabla, no ×0,3.
    expect(textoBotonClima({ clima: { tipo: 'nieve', intensidad: 0.8 }, oleaje: OLEAJE_CALMA }, false)).toBe('❄ Nieve ×0,39');
  });

  it('el oleaje se recorta a largo ÷ 7 con aviso; los preparados están bien formados', () => {
    const r = oleajeAcotado({ alturaM: 3, longitudM: 10, direccionGrados: 370 });
    expect(r.recortada).toBe(true);
    expect(r.oleaje.alturaM).toBeCloseTo(1.43, 2);
    expect(r.oleaje.direccionGrados).toBe(10);
    expect(oleajeAcotado(OLEAJE_MAR_POR_DEFECTO).recortada).toBe(false);
    for (const p of PREPARADOS_OLEAJE) expect(oleajeBienFormado(p.oleaje)).toEqual({ ok: true });
  });

  it('la frenada se alarga 1 ÷ agarre; el agarre de la rueda sigue al clima', () => {
    const f = factorDelClima({ tipo: 'lluvia', intensidad: 1 });
    expect(vecesFrenada(f.agarre)).toBeCloseTo(1 / f.agarre.valor!, 6);
    expect(agarreConClima(1.1, { tipo: 'seco', intensidad: 0 })).toBe(1.1);
    expect(agarreConClima(1.1, { tipo: 'lluvia', intensidad: 1 })).toBeCloseTo(1.1 * f.agarre.valor!, 6);
  });

  it('los 7 terrenos, con Lago calmo y Mar con oleaje; el Mar abre con su oleaje', () => {
    const t = terrenosDeClima().map(terrenoDeLista);
    expect(t).toHaveLength(7);
    expect(t.find((x) => x.id === 'lago')!.agua).toBe('calmo');
    expect(t.find((x) => x.id === 'mar')!.agua).toBe('oleaje');
    expect(terrenoDeLista(SUELO_CON_RAMPA).agua).toBeNull();
    const s = { clima: { tipo: 'seco' as const, intensidad: 0 }, oleaje: OLEAJE_CALMA };
    expect(sesionAlElegirTerreno(s, MAR.id).oleaje).toEqual(OLEAJE_MAR_POR_DEFECTO);
    expect(sesionAlElegirTerreno(s, LAGO.id)).toBe(s);
  });
});

describe('«En el agua ≈» del taller', () => {
  it('el barco de madera flota; el carro de ejemplo da su cifra; sin piezas no se muestra', () => {
    const b = cifrasEnElAgua(BARCO_MADERA_EJEMPLO, def)!;
    expect(b.flota).toBe(true);
    expect(b.cifras.map((c) => c.nombre)).toEqual(['Masa a flote', 'Calado']);
    for (const c of b.cifras) expect(c.unidad.length).toBeGreaterThan(0);
    expect(cifrasEnElAgua({ ...CARRO_EJEMPLO, piezas: [] }, def)).toBeNull();
    const c = cifrasEnElAgua(CARRO_EJEMPLO, def)!;
    expect(c.flota === true || c.flota === false).toBe(true);
  });

  it('con una hélice suma «Empuje en el agua» (con el giro del motor que la mueve, o «—» con motivo)', () => {
    const con = (unida: boolean) => ({
      ...BARCO_MADERA_EJEMPLO,
      piezas: [...BARCO_MADERA_EJEMPLO.piezas, { uid: 'm1', tipo: 'motor-electrico', posicion: [0.25, 0.65, -0.75] as [number, number, number], rotacion: [0, 0, 0] as [number, number, number], enGrilla: false }, { uid: 'h1', tipo: 'helice', posicion: [0, 0.12, -1.1] as [number, number, number], rotacion: [0, 0, 0] as [number, number, number], enGrilla: false }],
      uniones: [
        ...BARCO_MADERA_EJEMPLO.uniones,
        { uid: 'm', tipo: 'fija' as const, a: { pieza: 'c1', punto: 'y+' }, b: { pieza: 'm1', punto: 'base' } },
        // La hélice va siempre en el barco (suelta no contaría, D-165): unida al motor o al casco.
        unida ? { uid: 'b', tipo: 'bisagra' as const, a: { pieza: 'h1', punto: 'eje' }, b: { pieza: 'm1', punto: 'base' } } : { uid: 'b', tipo: 'fija' as const, a: { pieza: 'c1', punto: 'z-' }, b: { pieza: 'h1', punto: 'eje' } },
      ],
    });
    const e = cifrasEnElAgua(con(true), def)!.cifras.find((c) => c.nombre === 'Empuje en el agua')!;
    expect(e.unidad).toBe('N');
    expect(e.valor).toBeGreaterThan(1000);
    const sin = cifrasEnElAgua(con(false), def)!.cifras.find((c) => c.nombre === 'Empuje en el agua')!;
    expect(sin.valor).toBeNull();
    expect(sin.motivo).toBe('ningún motor la mueve');
  });
});
