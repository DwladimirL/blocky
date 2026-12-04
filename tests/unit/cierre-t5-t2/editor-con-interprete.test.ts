// BL-T5-T2-CIERRE: el editor de reglas (BL-T5-EDITOR) contra el intérprete real (BL-T5-LOGICA) y el lenguaje (BL-T5-LENGUAJE), que antes se probaron por separado.
// Las reglas se arman con `reemplazarRegla`, el mismo camino que la pantalla; el intérprete corre con telemetría puesta a mano; el monitor lee su `EstadoLogica` real.
import { describe, expect, it } from 'vitest';
import { VEHICULO_CON_ALETA_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { LogicaVehiculo } from '../../../src/contratos/logica';
import { validarLogica } from '../../../src/contratos/logica';
import type { OrdenPieza } from '../../../src/contratos/ordenes';
import type { ReglaSencilla } from '../../../src/editor/logica/regla';
import { campoDeProblema } from '../../../src/editor/logica/frases';
import { reemplazarRegla } from '../../../src/editor/logica/regla';
import { bloquesATexto, textoABloques } from '../../../src/logica/lenguaje';
import { resumenMonitor } from '../../../src/ui/logica/monitor-modelo';
import { Banquito, def } from '../logica/ayudas';

const G = VEHICULO_CON_ALETA_EJEMPLO;
const opciones = { unidadDe: (u: string) => (u === 'a1' ? ('°' as const) : ('' as const)), reposoDe: () => 0 };
const ctx = { nombre: (u: string) => (u === 'a1' ? 'Aleta' : u), unidad: (u: string) => (u === 'a1' ? ('°' as const) : ('' as const)), grupo: () => 2 };

/** Arma la lógica regla por regla, como la pantalla. */
function armar(reglas: ReglaSencilla[], modos: string[] = []): LogicaVehiculo {
  let l: LogicaVehiculo | null = modos.length ? { modos, bloques: [] } : null;
  for (const r of reglas) l = reemplazarRegla(l, null, r, opciones).logica;
  return { ...l!, modos };
}

const tecla2: ReglaSencilla = {
  cuando: { terminos: [{ entrada: { tipo: 'tecla', grupo: 2, modo: 'alternada' }, negado: false }], union: 'y', despuesS: 0 },
  entonces: { tipo: 'mover', pieza: 'a1', objetivo: 30, rampaS: 0 },
};
const freno: ReglaSencilla = {
  cuando: { terminos: [{ entrada: { tipo: 'sensor', sensor: 'velocidad', op: '>', valor: 200, apaga: 190 }, negado: false }], union: 'y', despuesS: 0 },
  entonces: { tipo: 'mover', pieza: 'a1', objetivo: 70, rampaS: 0 },
};
const objetivo = (b: Banquito) => b.orden('a1', 'actuador')?.objetivo;

describe('editor → intérprete real: el alerón de RD-20 armado con botones', () => {
  it('la lógica que arma el editor no tiene problemas y el intérprete corre sus dos reglas', () => {
    const l = armar([tecla2, freno]);
    expect(validarLogica(l, G, def)).toEqual([]);
    const b = new Banquito(l, G);
    b.paso({ velocidadKmh: 100 });
    expect(objetivo(b)).toBeUndefined();
    // Tecla 2 (alternada): a 30°.
    b.paso({ velocidadKmh: 100 }, { pulsar: [2] });
    expect(objetivo(b)).toBe(30);
    // 199 km/h: sigue a 30°; 201: freno a 70° (gana la última regla); 195, entre 190 y 200: no parpadea; 189: vuelve a 30°.
    b.paso({ velocidadKmh: 199 });
    expect(objetivo(b)).toBe(30);
    b.paso({ velocidadKmh: 201 });
    expect(objetivo(b)).toBe(70);
    b.paso({ velocidadKmh: 195 });
    expect(objetivo(b)).toBe(70);
    b.paso({ velocidadKmh: 189 });
    expect(objetivo(b)).toBe(30);
    // Tecla 2 otra vez: la regla se apaga y la pieza vuelve a la acción directa (ninguna aquí).
    b.paso({ velocidadKmh: 100 }, { pulsar: [2] });
    expect(objetivo(b)).toBeUndefined();
  });

  it('sin pulsar nada, a 201 km/h el freno se despliega solo', () => {
    const b = new Banquito(armar([tecla2, freno]), G);
    b.paso({ velocidadKmh: 201 });
    expect(objetivo(b)).toBe(70);
  });

  it('el monitor lee el estado real: regla encendida, la velocidad con unidad, y «la regla manda» cuando el jugador movía la aleta', () => {
    const l = armar([tecla2, freno]);
    const b = new Banquito(l, G);
    const directa: OrdenPieza = { pieza: 'a1', tipo: 'actuador', intensidad: 1, demandaW: 5, objetivo: 45 };
    b.paso({ velocidadKmh: 201 }, {}, [directa]);
    expect(b.ultimo.estado.mandos.some((m) => m.pierde === 'directa')).toBe(true);
    const r = resumenMonitor(l, b.ultimo.estado, ctx);
    expect(r.total).toBe(2);
    expect(r.encendidas).toBe(1);
    expect(r.filas[1]!.encendida).toBe(true);
    expect(r.filas[1]!.lecturas.join(' ')).toMatch(/201 km\/h/);
    expect(r.avisoManda).toMatch(/^La regla 2 manda en «Aleta»/);
  });
});

describe('editor → intérprete real: espera, rampa y modos', () => {
  it('«después de 0,5 s»: el temporizador se publica en `internos` con los s que faltan y el monitor dice «esperando»', () => {
    const r: ReglaSencilla = { ...tecla2, cuando: { ...tecla2.cuando, despuesS: 0.5 } };
    const l = armar([r]);
    const b = new Banquito(l, G);
    b.paso({}, { pulsar: [2] });
    expect(objetivo(b)).toBeUndefined();
    b.pasos(14);
    const t = b.ultimo.estado.internos!.find((n) => n.tipo === 'temporizador')!;
    expect(t.valor).toBe(0);
    expect(t.faltaS!).toBeCloseTo(0.5 - 15 / 60, 6);
    expect(resumenMonitor(l, b.ultimo.estado, ctx).filas[0]!.lecturas).toContain('esperando · faltan 0,3 s');
    b.pasos(15);
    expect(objetivo(b)).toBe(30);
    expect(b.ultimo.estado.internos!.find((n) => n.tipo === 'temporizador')!.faltaS).toBeUndefined();
  });

  it('una rampa de 1 s: la salida va de 0° a 30° y `internos` dice por dónde va, en °', () => {
    const r: ReglaSencilla = { ...tecla2, entonces: { tipo: 'mover', pieza: 'a1', objetivo: 30, rampaS: 1 } };
    const l = armar([r]);
    const b = new Banquito(l, G);
    b.paso();
    b.paso({}, { pulsar: [2] });
    b.pasos(29);
    const o = objetivo(b)!;
    expect(o).toBeGreaterThan(10);
    expect(o).toBeLessThan(20);
    const rampa = b.ultimo.estado.internos!.find((n) => n.tipo === 'rampa')!;
    expect(rampa).toMatchObject({ unidad: '°', haciaValor: 30 });
    expect(rampa.valor).toBeCloseTo(o, 6);
    b.pasos(40);
    expect(objetivo(b)).toBe(30);
  });

  it('modos: «en modo sport → aleta a 30°» y la tecla de modo (botón `modoSiguiente`) pasan de normal a sport', () => {
    const sport: ReglaSencilla = { cuando: { terminos: [{ entrada: { tipo: 'modo', modo: 'sport' }, negado: false }], union: 'y', despuesS: 0 }, entonces: { tipo: 'mover', pieza: 'a1', objetivo: 30, rampaS: 0 } };
    const l = armar([sport], ['normal', 'sport']);
    expect(validarLogica(l, G, def)).toEqual([]);
    const b = new Banquito(l, G);
    b.paso();
    expect(b.ultimo.estado.modo).toBe('normal');
    expect(objetivo(b)).toBeUndefined();
    b.paso({}, { botones: ['modoSiguiente'] });
    expect(b.ultimo.estado.modo).toBe('sport');
    expect(objetivo(b)).toBe(30);
  });
});

describe('editor → texto → bloques → intérprete: la misma lógica', () => {
  it('lo que arma el editor, pasado a texto y de vuelta, manda lo mismo paso a paso', () => {
    const l = armar([tecla2, freno]);
    const texto = bloquesATexto(l, G, def);
    const vuelta = textoABloques(texto, G, def);
    expect(vuelta.ok).toBe(true);
    if (!vuelta.ok) return;
    const a = new Banquito(l, G);
    const c = new Banquito(vuelta.logica, G);
    const guion: [number, number[]][] = [[100, []], [100, [2]], [199, []], [201, []], [195, []], [189, []], [100, [2]], [205, []]];
    for (const [v, pulsar] of guion) {
      a.paso({ velocidadKmh: v }, { pulsar });
      c.paso({ velocidadKmh: v }, { pulsar });
      expect(objetivo(c)).toBe(objetivo(a));
    }
  });
});

describe('`ProblemaLogica.campo` (contrato, cierre de la tanda 2)', () => {
  it('validarLogica dice qué parámetro falla y el editor marca esa ficha sin leer el motivo', () => {
    const sinPieza: ReglaSencilla = { ...tecla2, entonces: { tipo: 'mover', objetivo: 30, rampaS: 0 } };
    const fuera: ReglaSencilla = { ...tecla2, entonces: { tipo: 'mover', pieza: 'a1', objetivo: 500, rampaS: 0 } };
    for (const [regla, campo] of [[sinPieza, 'pieza'], [fuera, 'objetivo']] as const) {
      const l = armar([regla]);
      const salida = l.bloques[l.bloques.length - 1]!.id;
      const p = validarLogica(l, G, def).find((x) => x.bloque === salida)!;
      expect(p.campo).toBe(campo);
      // Aunque el motivo cambie de palabras, la ficha marcada sale del campo.
      expect(campoDeProblema(l, salida, { ...p, motivo: 'otro texto' })).toBe(campo);
    }
  });

  it('una entrada sin conectar y un modo que no existe traen `entrada` y `modo`', () => {
    const l: LogicaVehiculo = {
      modos: ['normal'],
      bloques: [
        { id: 'm', tipo: 'modo-es', parametros: { modo: 'turbo' }, entradas: [] },
        { id: 's', tipo: 'mover-actuador', parametros: { pieza: 'a1', objetivo: 10 }, entradas: [''] },
      ],
    };
    const ps = validarLogica(l, G, def);
    expect(ps.find((p) => p.bloque === 'm')!.campo).toBe('modo');
    expect(ps.find((p) => p.bloque === 's')!.campo).toBe('entrada');
  });
});
