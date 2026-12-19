// F12 (BL-T12-MODO, `ModoEscenario.md`): el editor puro del modo «Escenario»: poner, mover, girar, quitar, duplicar, ajustar, puntos del empujador y deshacer.
import { describe, expect, it } from 'vitest';
import { escenarioArmadoVacio, ELEMENTOS_ESCENARIO_MAX, leerEscenarioArmado } from '../../../../src/contratos/escenario-armado';
import { elementoBienFormado, type ElementoMundo } from '../../../../src/contratos/mundo';
import {
  ajustarElemento,
  cifrasEscenario,
  EditorEscenario,
  elementoDeFicha,
  FICHAS_OBJETO,
  medidasRecorrido,
  nombreElemento,
} from '../../../../src/escenarios/editor-escenario';

const nuevo = () => {
  const cambios: number[] = [];
  const ed = new EditorEscenario(escenarioArmadoVacio('e1', 'suelo', 'Rampa con cajas', '2026-12-18T10:00:00.000Z'), (e) => cambios.push(e.elementos.length));
  return { ed, cambios };
};

describe('fichas', () => {
  it('cada ficha da un elemento bien armado y armable, apoyado en el suelo y en la grilla de 0,5 m', () => {
    for (const f of FICHAS_OBJETO) {
      const e = elementoDeFicha(f, 'x', [1.2, 7, -0.7]);
      expect(elementoBienFormado(e)).toEqual({ ok: true });
      expect(e.posicion[0]).toBe(1);
      expect(e.posicion[2]).toBe(-0.5);
      expect(e.posicion[1]).toBeLessThan(1);
    }
    const p = elementoDeFicha('pelota', 'p', [0, 0, 0]);
    expect(p.forma).toBe('esfera');
    expect(p.rebote).toBe(0.8);
    expect(nombreElemento(p)).toBe('Pelota');
    const emp = elementoDeFicha('empujador', 'm', [0, 0, 0]);
    expect(medidasRecorrido(emp)!.largoM).toBeCloseTo(4);
    expect(medidasRecorrido(emp)!.idaS).toBeCloseTo(8);
  });
});

describe('colocar, mover, girar, quitar', () => {
  it('coloca con la ficha y deja un paso de deshacer por cambio', () => {
    const { ed, cambios } = nuevo();
    expect(ed.estado).toBe('vacio');
    ed.elegirHerramienta('caja');
    expect(ed.estado).toBe('colocando');
    ed.apuntar([0, 0, 0]);
    expect(ed.fantasma()?.tipo).toBe('suelto');
    expect(ed.colocar()).toEqual({ ok: true });
    expect(ed.colocar([2, 0, 0])).toEqual({ ok: true });
    expect(ed.elementos).toHaveLength(2);
    expect(new Set(ed.elementos.map((e) => e.id)).size).toBe(2);
    expect(cambios).toEqual([1, 2]);
    ed.elegirHerramienta('caja');
    expect(ed.estado).toBe('lleno');
    expect(ed.deshacer()).toBe(true);
    expect(ed.elementos).toHaveLength(1);
    expect(ed.rehacer()).toBe(true);
    expect(ed.elementos).toHaveLength(2);
  });

  it('sin ficha o sin punto no coloca y dice por qué', () => {
    const { ed } = nuevo();
    expect(ed.colocar([0, 0, 0])).toMatchObject({ ok: false });
    ed.elegirHerramienta('cinta');
    expect(ed.colocar(null)).toMatchObject({ ok: false, motivo: expect.stringContaining('suelo') });
  });

  it('mueve de a 0,5 m (un empujador mueve su recorrido), gira de a 15° y no baja del suelo', () => {
    const { ed } = nuevo();
    ed.elegirHerramienta('empujador');
    ed.colocar([0, 0, 0]);
    ed.elegirHerramienta(null);
    ed.siguiente();
    const id = ed.elegido!;
    ed.mover([0.5, 0, 0]);
    expect(ed.elemento(id)!.posicion[0]).toBe(0.5);
    expect(ed.elemento(id)!.recorrido!.puntos[1]![0]).toBe(0.5);
    ed.mover([0, -3, 0]);
    expect(ed.elemento(id)!.posicion[1]).toBe(0.5);
    ed.girar(1);
    ed.girar(1);
    expect(ed.elemento(id)!.rotacion[1]).toBe(30);
    ed.girar(-1);
    expect(ed.elemento(id)!.rotacion[1]).toBe(15);
    expect(ed.quitar()).toEqual({ ok: true });
    expect(ed.elegido).toBeNull();
    expect(ed.elementos).toHaveLength(0);
  });

  it('R con una ficha gira el fantasma, no lo colocado', () => {
    const { ed } = nuevo();
    ed.elegirHerramienta('caja');
    ed.apuntar([0, 0, 0]);
    ed.girar(1);
    expect(ed.fantasma()!.rotacion[1]).toBe(15);
  });

  it('duplica al lado con id nuevo y la copia queda elegida', () => {
    const { ed } = nuevo();
    ed.elegirHerramienta('caja');
    ed.colocar([0, 0, 0]);
    ed.elegirHerramienta(null);
    ed.siguiente();
    const a = ed.elegido;
    ed.duplicar();
    expect(ed.elementos).toHaveLength(2);
    expect(ed.elegido).not.toBe(a);
    expect(ed.elegidoElemento!.posicion[0]).toBeLessThan(0);
  });

  it('respeta el tope de elementos del contrato', () => {
    const ed = new EditorEscenario({
      ...escenarioArmadoVacio('e', 'suelo', 'Lleno', 'x'),
      elementos: Array.from({ length: ELEMENTOS_ESCENARIO_MAX }, (_, i) => elementoDeFicha('caja', `c${i}`, [i, 0, 0])),
    });
    ed.elegirHerramienta('caja');
    expect(ed.colocar([0, 0, 50])).toMatchObject({ ok: false, motivo: expect.stringContaining(String(ELEMENTOS_ESCENARIO_MAX)) });
  });

  it('lo que queda se lee con leerEscenarioArmado sin descartes', () => {
    const { ed } = nuevo();
    for (const f of FICHAS_OBJETO) {
      ed.elegirHerramienta(f);
      ed.colocar([FICHAS_OBJETO.indexOf(f) * 3, 0, 0]);
    }
    const r = leerEscenarioArmado(JSON.parse(JSON.stringify(ed.escenario)));
    expect(r.ok && r.descartados).toEqual([]);
  });
});

describe('ajustar', () => {
  const caja = elementoDeFicha('caja', 'c', [0, 0, 0]);
  it('acota fricción a 0–2, rebote a 0–1 y masa positiva; el lado cambia las tres medidas y lo apoya', () => {
    const a = ajustarElemento(caja, { friccion: 5, rebote: -1, masaKg: -3, ladoM: 1 });
    expect(a.friccion).toBe(2);
    expect(a.rebote).toBe(0);
    expect(a.masaKg).toBeGreaterThan(0);
    expect(a.medidas).toEqual([1, 1, 1]);
    expect(a.posicion[1]).toBe(0.5);
    expect(elementoBienFormado(a)).toEqual({ ok: true });
    const esfera = ajustarElemento(caja, { forma: 'esfera' });
    expect(esfera.forma).toBe('esfera');
    expect(caja.forma).toBe('caja');
  });
  it('cinta: velocidad, sentido y largo; empujador: velocidad y vaivén', () => {
    const c = ajustarElemento(elementoDeFicha('cinta', 'k', [0, 0, 0]), { velocidadMs: 2, sentido: -1, largoM: 6 });
    expect(c.cinta!.velocidadMs).toBe(-2);
    expect(c.medidas[2]).toBe(6);
    const m = ajustarElemento(elementoDeFicha('empujador', 'm', [0, 0, 0]), { velocidadMs: 1, vaiven: false });
    expect(m.recorrido).toMatchObject({ velocidadMs: 1, vaiven: false });
  });
  it('un ajuste igual no suma un paso de deshacer', () => {
    const { ed } = nuevo();
    ed.elegirHerramienta('caja');
    ed.colocar([0, 0, 0]);
    ed.elegirHerramienta(null);
    ed.siguiente();
    ed.ajustar({ friccion: 0.4 });
    ed.deshacer();
    expect(ed.elementos).toHaveLength(0);
  });
});

describe('puntos del empujador', () => {
  it('suma, mueve (mover A mueve el empujador) y quita puntos, con al menos dos', () => {
    const { ed } = nuevo();
    ed.elegirHerramienta('empujador');
    ed.colocar([0, 0, 0]);
    ed.elegirHerramienta(null);
    ed.siguiente();
    expect(ed.quitarPunto()).toMatchObject({ ok: false });
    ed.anadirPunto();
    expect(ed.elegidoElemento!.recorrido!.puntos).toHaveLength(3);
    expect(ed.elegidoElemento!.recorrido!.puntos[2]).toEqual([0, 0.5, 6]);
    ed.moverPunto(0, [1.1, 0, -1.2]);
    expect(ed.elegidoElemento!.posicion).toEqual([1, 0.5, -1]);
    ed.elegirPunto(1);
    expect(ed.quitarPunto()).toEqual({ ok: true });
    expect(ed.elegidoElemento!.recorrido!.puntos).toHaveLength(2);
  });
});

describe('cifras de Escenario', () => {
  it('Masa suelta sale «—» con motivo sin sueltos, nunca 0; cada cifra con unidad y qué la mueve', () => {
    const c = cifrasEscenario([]);
    expect(c.masaSuelta.valor).toBeNull();
    expect(c.masaSuelta.motivo).toBeTruthy();
    for (const x of Object.values(c)) {
      expect(x.unidad).toBeTruthy();
      expect(x.queLaMueve).toBeTruthy();
    }
    const l: ElementoMundo[] = [elementoDeFicha('caja', 'a', [0, 0, 0]), elementoDeFicha('pelota', 'b', [1, 0, 0]), elementoDeFicha('cinta', 'k', [3, 0, 0])];
    const d = cifrasEscenario(l);
    expect(d.sueltos.valor).toBe(2);
    expect(d.masaSuelta.valor).toBe(22);
    expect(d.cintas.valor).toBe(1);
    expect(d.empujadores.valor).toBe(0);
  });
  it('la hoja de colocar compara antes y después', () => {
    const { ed } = nuevo();
    ed.elegirHerramienta('caja');
    ed.apuntar([0, 0, 0]);
    const c = ed.cifras();
    expect(c.antes.sueltos.valor).toBe(0);
    expect(c.despues!.sueltos.valor).toBe(1);
    expect(c.despues!.masaSuelta.valor).toBe(20);
  });
  it('elementosParaPrueba es una copia (D-11)', () => {
    const { ed } = nuevo();
    ed.elegirHerramienta('caja');
    ed.colocar([0, 0, 0]);
    const copia = ed.elementosParaPrueba();
    copia[0]!.posicion[1] = 99;
    expect(ed.elementos[0]!.posicion[1]).toBe(0.25);
  });
});
