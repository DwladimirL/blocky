// BL-T4-VISTA · panel de la rueda (D-43): radio y ancho dentro de `rangosRueda`, cifras con unidad y qué las mueve, y escribir por `ModeloVehiculo` con deshacer.
import { describe, expect, it } from 'vitest';
import { tipoDeAjuste } from '../../../src/editor/motor';
import { cambiarRueda, CLAVES_CIFRAS_RUEDA, cifrasDeRueda, esRuedaAjustable, filasDeRueda, grafoConRueda, mismaMedida, medidaActualDeRueda, rangoDeRueda, TEXTOS_RUEDA } from '../../../src/editor/rueda';
import { carro, def, defRenombrada, modelo, ruedasDe } from './ayudas';

const rueda = def('rueda')!;
if (!esRuedaAjustable(rueda)) throw new Error('la rueda del catálogo debe tener rangosRueda');
const pieza = () => carro().piezas.find((p) => p.tipo === 'rueda')!;

describe('radio y ancho dentro de los rangos', () => {
  it('los rangos son los de rangosRueda (0,05 a 0,8 m de radio, 0,03 a 0,6 m de ancho) y se mueven de a 1 cm; la llanta de 0 a 85 % de a 5', () => {
    expect(rangoDeRueda(rueda, 'radioM')).toEqual({ min: 0.05, max: 0.8, paso: 0.01 });
    expect(rangoDeRueda(rueda, 'anchoM')).toEqual({ min: 0.03, max: 0.6, paso: 0.01 });
    expect(rangoDeRueda(rueda, 'llantaPct')).toEqual({ min: 0, max: 85, paso: 5 });
  });

  it('sin medida elegida la rueda está en la de su collider: 0,35 m de radio y 0,25 m de ancho', () => {
    expect(medidaActualDeRueda(rueda, pieza())).toEqual({ radioM: 0.35, anchoM: 0.25, llantaPct: 60 });
  });

  it('pedir un valor lo ajusta al paso y deja el otro campo como estaba', () => {
    const r = cambiarRueda(rueda, pieza(), 'radioM', 0.524);
    expect(r.config).toEqual({ radioM: 0.52, anchoM: 0.25, llantaPct: 60 });
    expect(r.aviso).toBeUndefined();
    expect(cambiarRueda(rueda, pieza(), 'anchoM', 0.4).config).toEqual({ radioM: 0.35, anchoM: 0.4, llantaPct: 60 });
    expect(cambiarRueda(rueda, pieza(), 'llantaPct', 72).config).toEqual({ radioM: 0.35, anchoM: 0.25, llantaPct: 70 });
  });

  it('fuera de rango se recorta y avisa con el rango («El radio va de 0,05 a 0,8 m.»); un valor que no es número no cambia nada', () => {
    const alto = cambiarRueda(rueda, pieza(), 'radioM', 5);
    expect(alto.config.radioM).toBe(0.8);
    expect(alto.aviso).toBe('El radio va de 0,05 a 0,8 m.');
    expect(cambiarRueda(rueda, pieza(), 'radioM', 0.01).config.radioM).toBe(0.05);
    expect(cambiarRueda(rueda, pieza(), 'anchoM', 9).aviso).toBe('El ancho va de 0,03 a 0,6 m.');
    expect(cambiarRueda(rueda, pieza(), 'radioM', Number.NaN).config).toEqual({ radioM: 0.35, anchoM: 0.25, llantaPct: 60 });
  });

  it('cada campo dice su unidad y qué lo sube o lo baja', () => {
    for (const k of ['radioM', 'anchoM'] as const) {
      expect(TEXTOS_RUEDA[k].unidad).toBe('m');
      expect(TEXTOS_RUEDA[k].queLaMueve).toMatch(/Sube|sube/);
      expect(TEXTOS_RUEDA[k].queLaMueve).toMatch(/baja/);
    }
  });

  it('es general: una pieza con otro id y rangosRueda se ajusta igual, y el panel «rueda» sale de la categoría y los rangos, no del nombre', () => {
    const d = defRenombrada('neumatico-x')!;
    expect(d.id).toBe('neumatico-x');
    expect(esRuedaAjustable(d)).toBe(true);
    expect(tipoDeAjuste(d)).toBe('rueda');
    expect(tipoDeAjuste(def('bloque'))).toBe('material');
    expect(esRuedaAjustable(def('motor-electrico'))).toBe(false);
  });
});

describe('se escribe por ModeloVehiculo y deshacer lo cubre', () => {
  it('fijarRueda guarda la medida como UN paso de deshacer; deshacer la quita; la misma medida no deja paso', () => {
    const m = modelo();
    const uid = ruedasDe(m.grafo)[0]!;
    expect(m.fijarRueda(uid, { radioM: 0.6, anchoM: 0.3 })).toBe(true);
    expect(m.grafo.piezas.find((p) => p.uid === uid)!.rueda).toEqual({ radioM: 0.6, anchoM: 0.3 });
    expect(m.fijarRueda(uid, { radioM: 0.6, anchoM: 0.3 })).toBe(false);
    expect(m.puedeDeshacer()).toBe(true);
    m.deshacer();
    expect(m.grafo.piezas.find((p) => p.uid === uid)!.rueda).toBeUndefined();
    m.rehacer();
    expect(m.grafo.piezas.find((p) => p.uid === uid)!.rueda).toEqual({ radioM: 0.6, anchoM: 0.3 });
    expect(m.fijarRueda('no-existe', { radioM: 0.4, anchoM: 0.2 })).toBe(false);
    expect(m.fijarRueda(uid, null)).toBe(true);
    expect(m.grafo.piezas.find((p) => p.uid === uid)!.rueda).toBeUndefined();
  });

  it('cambiar la rueda no toca las demás piezas ni el grafo de origen', () => {
    const g = carro();
    const copia = structuredClone(g);
    const uid = ruedasDe(g)[0]!;
    const nuevo = grafoConRueda(g, uid, { radioM: 0.7, anchoM: 0.5 });
    expect(g).toEqual(copia);
    expect(nuevo.piezas.filter((p) => p.rueda).map((p) => p.uid)).toEqual([uid]);
    expect(mismaMedida({ radioM: 0.35, anchoM: 0.25 }, { radioM: 0.3504, anchoM: 0.25 })).toBe(true);
    expect(mismaMedida({ radioM: 0.35, anchoM: 0.25 }, { radioM: 0.4, anchoM: 0.25 })).toBe(false);
  });
});

describe('las cifras del panel: unidad, qué las mueve, «—» con motivo', () => {
  const uid = ruedasDe(carro())[0]!;
  const con = (radioM: number, anchoM = 0.25) => cifrasDeRueda(grafoConRueda(carro(), uid, { radioM, anchoM }), def, uid);

  it('trae las seis cifras, cada una con su unidad y su línea de qué la sube o la baja', () => {
    const c = con(0.35);
    expect(Object.keys(c)).toEqual([...CLAVES_CIFRAS_RUEDA]);
    for (const k of CLAVES_CIFRAS_RUEDA) {
      expect(c[k].unidad.length).toBeGreaterThan(0);
      expect(c[k].queLaMueve.length).toBeGreaterThan(10);
    }
    expect(c.parEje.unidad).toBe('N·m');
    expect(c.fuerzaSuelo.unidad).toBe('N');
    expect(c.frecuenciaSuspension.unidad).toBe('Hz');
    expect(c.hundimientoSuspension.unidad).toBe('cm');
  });

  it('más radio NO baja el par en el eje: baja la fuerza en el suelo (par ÷ radio)', () => {
    const chico = con(0.35);
    const grande = con(0.7);
    expect(chico.parEje.valor).not.toBeNull();
    expect(grande.parEje.valor).toBeCloseTo(chico.parEje.valor!, 6);
    expect(grande.fuerzaSuelo.valor!).toBeCloseTo(chico.fuerzaSuelo.valor! / 2, 6);
    expect(grande.fuerzaSuelo.valor!).toBeLessThan(chico.fuerzaSuelo.valor!);
  });

  it('una rueda más grande y ancha pesa más: la suspensión baja de frecuencia y se hunde más', () => {
    const base = con(0.35, 0.25);
    const grande = con(0.7, 0.55);
    expect(grande.frecuenciaSuspension.valor!).toBeLessThan(base.frecuenciaSuspension.valor!);
    expect(grande.hundimientoSuspension.valor!).toBeGreaterThan(base.hundimientoSuspension.valor!);
  });

  it('sin motor las cifras de fuerza salen «—» con su motivo, nunca 0', () => {
    const g = carro();
    g.piezas = g.piezas.filter((p) => def(p.tipo)?.categoria !== 'motor');
    g.cables = [];
    g.controles = g.controles.filter((c) => g.piezas.some((p) => p.uid === c.pieza));
    const c = cifrasDeRueda(g, def, uid);
    for (const k of ['parEje', 'fuerzaSuelo'] as const) {
      expect(c[k].valor).toBeNull();
      expect(c[k].motivo).toBeTruthy();
    }
  });

  it('la vista previa ▲▼ trae una fila por cifra, con el antes y el después, y marca lo que mejora o empeora', () => {
    const filas = filasDeRueda(carro(), def, uid, { radioM: 0.35, anchoM: 0.25 }, { radioM: 0.7, anchoM: 0.25 });
    expect(filas.map((f) => f.clave)).toEqual([...CLAVES_CIFRAS_RUEDA]);
    const fuerza = filas.find((f) => f.clave === ('fuerzaSuelo' as never))!;
    expect(fuerza.sentido).toBe('baja');
    expect(fuerza.esMejor).toBe(false);
    const par = filas.find((f) => f.clave === ('parEje' as never))!;
    expect(par.sentido).toBe('igual');
    for (const f of filas) expect(f.antes.queLaMueve).toBeTruthy();
  });
});
