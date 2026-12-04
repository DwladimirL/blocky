// BL-T5-CONTRATOS: el contrato `logica` (D-37, D-38): ejemplos válidos, un problema por cada motivo, ciclos y forma del dato.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../../src/catalogo';
import {
  ARIDAD_ENTRADAS,
  bloquesQueAlimentan,
  ETIQUETAS_BLOQUE,
  logicaBienFormada,
  MAX_BLOQUES_ARCHIVO,
  ordenesQueAcepta,
  RANURAS_BLOQUE,
  salidasEjecutables,
  TIPOS_BLOQUE,
  TOPE_BLOQUES_POR_PASO,
  validarLogica,
  VERSION_LOGICA,
} from '../../../src/contratos/logica';
import type { BloqueLogica, LogicaVehiculo, ProblemaLogica } from '../../../src/contratos/logica';
import { BRAZO_EJEMPLO, CARRO_CON_NOMBRES_EJEMPLO, EJEMPLOS_LOGICA, LOGICA_BRAZO_EJEMPLO, LOGICA_DOS_MODOS_EJEMPLO, VEHICULO_CON_ALETA_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';

const cat = cargarCatalogo();
const def = cat.obtener;

const con = (logica: LogicaVehiculo, bloques: BloqueLogica[], modos = logica.modos): LogicaVehiculo => ({ modos, bloques });
const motivos = (ps: ProblemaLogica[]) => ps.map((p) => p.motivo);
const hay = (ps: ProblemaLogica[], bloque: string, texto: RegExp) => ps.some((p) => p.bloque === bloque && texto.test(p.motivo));

describe('los ejemplos', () => {
  it.each(EJEMPLOS_LOGICA.map((e) => [e.id, e] as const))('«%s» pasa logicaBienFormada y validarLogica sin problemas', (_id, e) => {
    expect(logicaBienFormada(e.logica)).toBe(true);
    expect(validarLogica(e.logica, e.grafo, def)).toEqual([]);
  });

  it('entre los tres ejemplos aparecen los quince tipos de bloque', () => {
    const vistos = new Set(EJEMPLOS_LOGICA.flatMap((e) => e.logica.bloques.map((b) => b.tipo)));
    expect([...vistos].sort()).toEqual([...TIPOS_BLOQUE].sort());
    expect(TIPOS_BLOQUE).toHaveLength(15);
  });

  it('el alerón: dos modos, dos reglas sobre la misma pieza y la de velocidad va última (gana)', () => {
    const l = LOGICA_DOS_MODOS_EJEMPLO;
    expect(l.modos).toEqual(['normal', 'sport']);
    const salidas = l.bloques.filter((b) => b.tipo === 'mover-actuador');
    expect(salidas.map((b) => (b.tipo === 'mover-actuador' ? [b.parametros.pieza, b.parametros.objetivo] : null))).toEqual([['a1', 30], ['a1', 70]]);
    const umbral = l.bloques.find((b) => b.tipo === 'umbral');
    expect(umbral?.tipo === 'umbral' && [umbral.parametros.enciende, umbral.parametros.apaga]).toEqual([200, 190]);
  });

  it('la secuencia del brazo: 45°, al llegar −30°, 1 s después 0,3 m, por pieza y no por tipo', () => {
    const l = LOGICA_BRAZO_EJEMPLO;
    const objetivos = l.bloques.flatMap((b) => (b.tipo === 'mover-actuador' ? [[b.parametros.pieza, b.parametros.objetivo]] : []));
    expect(objetivos).toEqual([['a1', 45], ['a2', -30], ['p1', 0.3]]);
    const t = l.bloques.find((b) => b.tipo === 'temporizador');
    expect(t?.tipo === 'temporizador' && t.parametros.retardoEncendidoS).toBe(1);
    expect(l.bloques.some((b) => b.tipo === 'sensor' && b.parametros.sensor === 'llego' && b.parametros.pieza === 'a1')).toBe(true);
  });

  it('un ejemplo con mandar-pieza y cambiar-modo, con una orden fija y otra con valor conectado', () => {
    const l = EJEMPLOS_LOGICA.find((e) => e.id === 'modos-y-ordenes')!.logica;
    const mandos = l.bloques.filter((b) => b.tipo === 'mandar-pieza');
    expect(mandos).toHaveLength(2);
    expect(mandos.map((b) => b.entradas.length)).toEqual([2, 1]);
    expect(l.bloques.filter((b) => b.tipo === 'cambiar-modo')).toHaveLength(2);
  });

  it('los ejemplos no nombran ningún objeto en los tipos ni en los parámetros (son datos)', () => {
    const texto = JSON.stringify(EJEMPLOS_LOGICA.map((e) => e.logica)) + JSON.stringify(TIPOS_BLOQUE) + JSON.stringify(ETIQUETAS_BLOQUE);
    expect(texto).not.toMatch(/puerta|aler[oó]n|spoiler/i);
  });
});

describe('generalidad (principio de Wlady)', () => {
  it('el código de los contratos de la lógica no nombra ningún objeto (puerta, alerón, spoiler): solo los ejemplos y sus textos lo hacen', () => {
    for (const f of ['src/contratos/logica.ts', 'src/contratos/nombres.ts']) {
      expect(readFileSync(f, 'utf8'), f).not.toMatch(/puerta|aler[oó]n|spoiler/i);
    }
  });

  it('no hay ejecución de texto como código en los contratos ni en la lectura de planos (D-38)', () => {
    for (const f of ['src/contratos/logica.ts', 'src/contratos/nombres.ts', 'src/vehiculo/serializacion.ts']) {
      expect(readFileSync(f, 'utf8'), f).not.toMatch(/\beval\s*\(|new\s+Function\b/);
    }
  });
});

describe('constantes', () => {
  it('versión y tope por paso', () => {
    expect(VERSION_LOGICA).toBe(1);
    expect(TOPE_BLOQUES_POR_PASO).toBe(512);
    expect(MAX_BLOQUES_ARCHIVO).toBeGreaterThan(TOPE_BLOQUES_POR_PASO);
  });

  it('cada tipo tiene etiqueta, aridad y ranuras coherentes', () => {
    for (const t of TIPOS_BLOQUE) {
      expect(ETIQUETAS_BLOQUE[t].length).toBeGreaterThan(0);
      const { min, max } = ARIDAD_ENTRADAS[t];
      expect(min).toBeLessThanOrEqual(max);
      expect(RANURAS_BLOQUE[t].length).toBeGreaterThanOrEqual(min);
    }
  });
});

describe('validarLogica: un motivo por cada problema', () => {
  const base = LOGICA_DOS_MODOS_EJEMPLO;
  const g = VEHICULO_CON_ALETA_EJEMPLO;
  const salida = (parametros: Record<string, unknown>, entradas = ['tecla2']): BloqueLogica => ({ id: 's', tipo: 'mover-actuador', parametros, entradas } as BloqueLogica);
  const tecla: BloqueLogica = { id: 'tecla2', tipo: 'tecla', parametros: { grupo: 2, modo: 'pulsada' }, entradas: [] };

  it('salida sin pieza', () => {
    const ps = validarLogica(con(base, [tecla, salida({ objetivo: 30 })]), g, def);
    expect(hay(ps, 's', /falta elegir la pieza/)).toBe(true);
  });

  it('pieza que ya no está en el vehículo', () => {
    const ps = validarLogica(con(base, [tecla, salida({ pieza: 'zzz', objetivo: 30 })]), g, def);
    expect(hay(ps, 's', /«zzz» ya no está en el vehículo/)).toBe(true);
  });

  it('pieza que no es actuador en mover-actuador, con el nombre de la pieza', () => {
    const ps = validarLogica(con(base, [tecla, salida({ pieza: 'm1', objetivo: 30 })]), CARRO_CON_NOMBRES_EJEMPLO, def);
    expect(hay(ps, 's', /«Motor» no es un actuador/)).toBe(true);
  });

  it('objetivo fuera del recorrido, con su unidad y el recorrido', () => {
    const ps = validarLogica(con(base, [tecla, salida({ pieza: 'a1', objetivo: 120 })]), g, def);
    expect(hay(ps, 's', /objetivo 120 ° queda fuera del recorrido de «Aleta» \(de -90 a 90 °\)/)).toBe(true);
    const pistonFuera = validarLogica(con(LOGICA_BRAZO_EJEMPLO, [{ ...LOGICA_BRAZO_EJEMPLO.bloques[1]!, parametros: { pieza: 'p1', objetivo: 2 } } as BloqueLogica, LOGICA_BRAZO_EJEMPLO.bloques[0]!]), BRAZO_EJEMPLO, def);
    expect(hay(pistonFuera, 'gira', /fuera del recorrido de «Extensión» \(de 0 a 0.5 m\)/)).toBe(true);
  });

  it('salida sin objetivo y salida con objetivo de dos orígenes', () => {
    expect(hay(validarLogica(con(base, [tecla, salida({ pieza: 'a1' })]), g, def), 's', /falta el objetivo/)).toBe(true);
    const dos: BloqueLogica[] = [tecla, { id: 'n', tipo: 'numero', parametros: { valor: 10, unidad: '°' }, entradas: [] }, salida({ pieza: 'a1', objetivo: 30 }, ['tecla2', 'n'])];
    expect(hay(validarLogica(con(base, dos), g, def), 's', /objetivo fijo y también uno/)).toBe(true);
  });

  it('entrada que falta (ranura vacía o ausente) y entrada que cita un bloque que no existe', () => {
    expect(hay(validarLogica(con(base, [salida({ pieza: 'a1', objetivo: 30 }, [])]), g, def), 's', /falta conectar la entrada «cuándo»/)).toBe(true);
    expect(hay(validarLogica(con(base, [salida({ pieza: 'a1', objetivo: 30 }, [''])]), g, def), 's', /falta conectar la entrada «cuándo»/)).toBe(true);
    expect(hay(validarLogica(con(base, [salida({ pieza: 'a1', objetivo: 30 }, ['nada'])]), g, def), 's', /viene de un bloque que ya no existe/)).toBe(true);
    const y: BloqueLogica = { id: 'y', tipo: 'y', parametros: {}, entradas: ['tecla2'] };
    expect(hay(validarLogica(con(base, [tecla, y]), g, def), 'y', /falta conectar la entrada «condición»/)).toBe(true);
  });

  it('ciclo: todos los bloques del círculo, y un bloque que se alimenta a sí mismo', () => {
    const o1: BloqueLogica = { id: 'o1', tipo: 'o', parametros: {}, entradas: ['tecla2', 'y1'] };
    const y1: BloqueLogica = { id: 'y1', tipo: 'y', parametros: {}, entradas: ['o1', 'tecla2'] };
    const s = salida({ pieza: 'a1', objetivo: 30 }, ['y1']);
    const ps = validarLogica(con(base, [tecla, o1, y1, s]), g, def);
    expect(ps.filter((p) => /ciclo/.test(p.motivo)).map((p) => p.bloque).sort()).toEqual(['o1', 'y1']);
    const solo = validarLogica(con(base, [tecla, { id: 'n', tipo: 'no', parametros: {}, entradas: ['n'] }]), g, def);
    expect(hay(solo, 'n', /ciclo/)).toBe(true);
    // Sin ciclo no se avisa de uno.
    expect(validarLogica(base, g, def).some((p) => /ciclo/.test(p.motivo))).toBe(false);
  });

  it('modo que no existe: en modo-es y en cambiar-modo (y cambiar al siguiente sin modos)', () => {
    const m: BloqueLogica = { id: 'm', tipo: 'modo-es', parametros: { modo: 'turbo' }, entradas: [] };
    expect(hay(validarLogica(con(base, [m]), g, def), 'm', /el modo «turbo» no existe; los modos son: normal, sport/)).toBe(true);
    const c: BloqueLogica = { id: 'c', tipo: 'cambiar-modo', parametros: { a: 'turbo' }, entradas: ['tecla2'] };
    expect(hay(validarLogica(con(base, [tecla, c]), g, def), 'c', /el modo «turbo» no existe/)).toBe(true);
    const sig: BloqueLogica = { id: 'c', tipo: 'cambiar-modo', parametros: {}, entradas: ['tecla2'] };
    expect(hay(validarLogica(con(base, [tecla, sig], []), g, def), 'c', /no hay modos/)).toBe(true);
    expect(validarLogica(con(base, [tecla, { ...sig, parametros: { a: 'SPORT' } } as BloqueLogica]), g, def)).toEqual([]);
  });

  it('tipo de unidad que no casa: sí/no donde va un número y al revés, y unidades distintas', () => {
    const v: BloqueLogica = { id: 'v', tipo: 'sensor', parametros: { sensor: 'velocidad' }, entradas: [] };
    const alt: BloqueLogica = { id: 'alt', tipo: 'sensor', parametros: { sensor: 'altitud' }, entradas: [] };
    const cmp: BloqueLogica = { id: 'cmp', tipo: 'comparar', parametros: { operador: '>' }, entradas: ['v', 'alt'] };
    expect(hay(validarLogica(con(base, [v, alt, cmp]), g, def), 'cmp', /compara km\/h con m/)).toBe(true);
    const numeroDondeVaSiNo: BloqueLogica = { id: 'no1', tipo: 'no', parametros: {}, entradas: ['v'] };
    expect(hay(validarLogica(con(base, [v, numeroDondeVaSiNo]), g, def), 'no1', /espera un sí\/no y recibe un número en km\/h/)).toBe(true);
    const siNoDondeVaNumero: BloqueLogica = { id: 'u', tipo: 'umbral', parametros: { enciende: 1, apaga: 0 }, entradas: ['tecla2'] };
    expect(hay(validarLogica(con(base, [tecla, siNoDondeVaNumero]), g, def), 'u', /espera un número y recibe un sí\/no/)).toBe(true);
    // El valor conectado a un actuador va en la unidad del actuador: km/h a una bisagra no casa.
    const s = salida({ pieza: 'a1' }, ['tecla2', 'v']);
    expect(hay(validarLogica(con(base, [tecla, v, s]), g, def), 's', /se mueve en ° y el valor conectado está en km\/h/)).toBe(true);
    const el: BloqueLogica = { id: 'el', tipo: 'elegir', parametros: {}, entradas: ['tecla2', 'v', 'alt'] };
    expect(hay(validarLogica(con(base, [tecla, v, alt, el]), g, def), 'el', /tienen que estar en la misma unidad/)).toBe(true);
  });

  it('mandar-pieza: orden que la pieza no recibe, actuador por la vía equivocada, frenar negativo', () => {
    const g2 = CARRO_CON_NOMBRES_EJEMPLO;
    const m = (parametros: Record<string, unknown>): BloqueLogica => ({ id: 'mp', tipo: 'mandar-pieza', parametros, entradas: ['tecla2'] } as BloqueLogica);
    expect(hay(validarLogica(con(base, [tecla, m({ pieza: 'm1', orden: 'empujar', intensidad: 1 })]), g2, def), 'mp', /«Motor» no recibe la orden «empujar»; acepta: acelerar/)).toBe(true);
    expect(hay(validarLogica(con(base, [tecla, m({ pieza: 'b1', orden: 'acelerar', intensidad: 1 })]), g2, def), 'mp', /«Bloque 1» no recibe órdenes/)).toBe(true);
    expect(hay(validarLogica(con(base, [tecla, m({ pieza: 'm1', orden: 'actuador', intensidad: 1 })]), g2, def), 'mp', /usa «Mover actuador»/)).toBe(true);
    expect(hay(validarLogica(con(base, [tecla, m({ pieza: 'r1', orden: 'frenar', intensidad: -0.5 })]), g2, def), 'mp', /frenar va de 0 a 1/)).toBe(true);
    expect(validarLogica(con(base, [tecla, m({ pieza: 'r1', orden: 'girar', intensidad: -0.5 })]), g2, def)).toEqual([]);
  });

  it('sensor posicion o llego: sin pieza o sobre una pieza que no es actuador', () => {
    const s: BloqueLogica = { id: 'p', tipo: 'sensor', parametros: { sensor: 'posicion' }, entradas: [] };
    expect(hay(validarLogica(con(base, [s]), g, def), 'p', /falta elegir la pieza/)).toBe(true);
    const sm: BloqueLogica = { id: 'p', tipo: 'sensor', parametros: { sensor: 'llego', pieza: 'm1' }, entradas: [] };
    expect(hay(validarLogica(con(base, [sm]), CARRO_CON_NOMBRES_EJEMPLO, def), 'p', /«Motor» no es un actuador: solo una bisagra con motor o un pistón tiene posición/)).toBe(true);
  });

  it('la posición de un actuador entrega la unidad del actuador (° en la bisagra, m en el pistón)', () => {
    const l = (pieza: string, objetivo: number): LogicaVehiculo =>
      con(base, [
        { id: 'p', tipo: 'sensor', parametros: { sensor: 'posicion', pieza }, entradas: [] },
        { id: 'n', tipo: 'numero', parametros: { valor: objetivo, unidad: pieza === 'p1' ? 'm' : '°' }, entradas: [] },
        { id: 'c', tipo: 'comparar', parametros: { operador: '>=' }, entradas: ['p', 'n'] },
      ]);
    expect(validarLogica(l('a1', 40), BRAZO_EJEMPLO, def)).toEqual([]);
    expect(validarLogica(l('p1', 0.2), BRAZO_EJEMPLO, def)).toEqual([]);
    const mal = con(base, [
      { id: 'p', tipo: 'sensor', parametros: { sensor: 'posicion', pieza: 'p1' }, entradas: [] },
      { id: 'n', tipo: 'numero', parametros: { valor: 40, unidad: '°' }, entradas: [] },
      { id: 'c', tipo: 'comparar', parametros: { operador: '>=' }, entradas: ['p', 'n'] },
    ]);
    expect(hay(validarLogica(mal, BRAZO_EJEMPLO, def), 'c', /compara m con °/)).toBe(true);
  });

  it('un id repetido se avisa y una entrada que viene de una salida también', () => {
    const rep = validarLogica(con(base, [tecla, { ...tecla }]), g, def);
    expect(hay(rep, 'tecla2', /mismo identificador/)).toBe(true);
    const s = salida({ pieza: 'a1', objetivo: 30 });
    const no1: BloqueLogica = { id: 'no1', tipo: 'no', parametros: {}, entradas: ['s'] };
    expect(hay(validarLogica(con(base, [tecla, s, no1]), g, def), 'no1', /no puede venir de una salida/)).toBe(true);
  });

  it('todo motivo es texto en español para el jugador: no vacío y sin ids técnicos de tipo en inglés', () => {
    const rota = con(base, [salida({ objetivo: 999 }, ['nada', 'tampoco', 'otro'])]);
    for (const m of motivos(validarLogica(rota, g, def))) expect(m.length).toBeGreaterThan(10);
  });
});

describe('una lógica con problemas no es inválida entera', () => {
  it('salidasEjecutables deja solo las salidas sin problema ni aguas arriba ni en ellas', () => {
    const base = LOGICA_DOS_MODOS_EJEMPLO;
    // Se rompe la regla de velocidad (el sensor ya no apunta a nada que exista) y la del modo sigue corriendo.
    const rota = con(base, base.bloques.map((b) => (b.id === 'rapido' ? ({ ...b, entradas: ['inexistente'] } as BloqueLogica) : b)));
    const ps = validarLogica(rota, VEHICULO_CON_ALETA_EJEMPLO, def);
    expect(ps.length).toBeGreaterThan(0);
    expect(salidasEjecutables(rota, ps).map((b) => b.id)).toEqual(['abre']);
    expect(salidasEjecutables(base, validarLogica(base, VEHICULO_CON_ALETA_EJEMPLO, def)).map((b) => b.id)).toEqual(['abre', 'frena']);
  });

  it('una salida que depende de un ciclo no corre y las demás sí; nada se cuelga', () => {
    const base = LOGICA_BRAZO_EJEMPLO;
    const cicla = con(base, [...base.bloques, { id: 'a', tipo: 'no', parametros: {}, entradas: ['b'] }, { id: 'b', tipo: 'no', parametros: {}, entradas: ['a'] }, { id: 'sc', tipo: 'cambiar-modo', parametros: { a: 'x' }, entradas: ['a'] }], ['x']);
    const ps = validarLogica(cicla, BRAZO_EJEMPLO, def);
    expect(ps.filter((p) => /ciclo/.test(p.motivo)).map((p) => p.bloque).sort()).toEqual(['a', 'b']);
    expect(salidasEjecutables(cicla, ps).map((b) => b.id)).toEqual(['gira', 'dobla', 'extiende']);
    expect(bloquesQueAlimentan(cicla, 'sc').sort()).toEqual(['a', 'b']);
  });

  it('bloquesQueAlimentan: todo lo que decide una salida, sin repetir', () => {
    expect(bloquesQueAlimentan(LOGICA_DOS_MODOS_EJEMPLO, 'frena').sort()).toEqual(['rapido', 'veloz']);
    expect(bloquesQueAlimentan(LOGICA_DOS_MODOS_EJEMPLO, 'abre').sort()).toEqual(['es-sport', 'o1', 'tecla2']);
    expect(bloquesQueAlimentan(LOGICA_BRAZO_EJEMPLO, 'extiende').sort()).toEqual(['espera', 'listo-gira', 'llego-gira', 'tecla5']);
  });
});

describe('ordenesQueAcepta: lo que cada pieza recibe, por su categoría', () => {
  it('ruedas, motores, propulsores y actuadores; una pieza sin acción no recibe nada', () => {
    expect(ordenesQueAcepta(def('rueda')!)).toEqual(['acelerar', 'girar', 'frenar']);
    expect(ordenesQueAcepta(def('motor-electrico')!)).toEqual(['acelerar']);
    expect(ordenesQueAcepta(def('propulsor')!)).toEqual(['empujar', 'cabeceo', 'guinada']);
    expect(ordenesQueAcepta(def('bisagra-motor')!)).toEqual(['actuador']);
    expect(ordenesQueAcepta(def('bloque')!)).toEqual([]);
  });
});

describe('logicaBienFormada: la forma del dato', () => {
  const buena = (): LogicaVehiculo => structuredClone(LOGICA_DOS_MODOS_EJEMPLO);
  const rota = (cambio: (l: Record<string, unknown>) => void): boolean => {
    const l = buena() as unknown as Record<string, unknown>;
    cambio(l);
    return logicaBienFormada(l);
  };
  const bloque = (l: Record<string, unknown>, i: number) => (l.bloques as Record<string, unknown>[])[i]!;

  it('acepta una lógica vacía, una sin modos y la de ejemplo', () => {
    expect(logicaBienFormada({ modos: [], bloques: [] })).toBe(true);
    expect(logicaBienFormada(buena())).toBe(true);
    expect(logicaBienFormada({ ...buena(), version: 1 })).toBe(true);
  });

  it('rechaza lo que no es una lógica', () => {
    for (const x of [null, undefined, 3, 'texto', [], {}, { modos: [] }, { bloques: [] }, { modos: 'a', bloques: [] }]) expect(logicaBienFormada(x)).toBe(false);
  });

  it('rechaza modos mal armados, repetidos o de más', () => {
    expect(rota((l) => (l.modos = ['normal', 'NORMAL']))).toBe(false);
    expect(rota((l) => (l.modos = ['']))).toBe(false);
    expect(rota((l) => (l.modos = [3]))).toBe(false);
    expect(rota((l) => (l.modos = Array.from({ length: 9 }, (_, i) => `m${i}`)))).toBe(false);
    expect(rota((l) => (l.modos = ['x'.repeat(25)]))).toBe(false);
  });

  it('rechaza ids repetidos, mal escritos o ausentes y tipos desconocidos', () => {
    expect(rota((l) => (bloque(l, 1).id = 'tecla2'))).toBe(false);
    expect(rota((l) => (bloque(l, 0).id = 'con espacio'))).toBe(false);
    expect(rota((l) => delete bloque(l, 0).id)).toBe(false);
    expect(rota((l) => (bloque(l, 0).tipo = 'puerta'))).toBe(false);
  });

  it('rechaza parámetros que no son del tipo, números no finitos y valores fuera de rango', () => {
    expect(rota((l) => (bloque(l, 0).parametros = { grupo: 10, modo: 'pulsada' }))).toBe(false);
    expect(rota((l) => (bloque(l, 0).parametros = { grupo: 2, modo: 'doble' }))).toBe(false);
    expect(rota((l) => (bloque(l, 0).parametros = { grupo: 1.5, modo: 'pulsada' }))).toBe(false);
    expect(rota((l) => (bloque(l, 5).parametros = { enciende: Number.NaN, apaga: 190 }))).toBe(false);
    expect(rota((l) => (bloque(l, 5).parametros = { enciende: 200, apaga: '190' }))).toBe(false);
    expect(rota((l) => (bloque(l, 3).parametros = { pieza: 'a1', objetivo: Infinity }))).toBe(false);
    expect(rota((l) => (bloque(l, 3).parametros = { pieza: 3, objetivo: 30 }))).toBe(false);
    expect(rota((l) => (bloque(l, 0).parametros = null))).toBe(false);
    expect(rota((l) => (bloque(l, 0).parametros = undefined))).toBe(false);
    const mandar = (p: Record<string, unknown>) => rota((l) => ((l.bloques as unknown[]).push({ id: 'mp', tipo: 'mandar-pieza', parametros: p, entradas: ['tecla2'] })));
    expect(mandar({ pieza: 'm1', orden: 'acelerar', intensidad: 1 })).toBe(true);
    expect(mandar({ pieza: 'm1', orden: 'acelerar', intensidad: 2 })).toBe(false);
    expect(mandar({ pieza: 'm1', orden: 'volar', intensidad: 1 })).toBe(false);
    const temp = (p: Record<string, unknown>) => rota((l) => ((l.bloques as unknown[]).push({ id: 't', tipo: 'temporizador', parametros: p, entradas: ['tecla2'] })));
    expect(temp({ retardoEncendidoS: 1, retardoApagadoS: 0 })).toBe(true);
    expect(temp({ retardoEncendidoS: -1, retardoApagadoS: 0 })).toBe(false);
    const num = (p: Record<string, unknown>) => rota((l) => ((l.bloques as unknown[]).push({ id: 'n', tipo: 'numero', parametros: p, entradas: [] })));
    expect(num({ valor: 5, unidad: 'km/h' })).toBe(true);
    expect(num({ valor: 5, unidad: 'parsecs' })).toBe(false);
  });

  it('rechaza entradas que no son una lista de ids, de más, o notas demasiado largas', () => {
    expect(rota((l) => (bloque(l, 2).entradas = 'tecla2'))).toBe(false);
    expect(rota((l) => (bloque(l, 2).entradas = [3]))).toBe(false);
    expect(rota((l) => (bloque(l, 2).entradas = Array.from({ length: 9 }, () => 'tecla2')))).toBe(false);
    expect(rota((l) => (bloque(l, 3).nota = 'x'.repeat(201)))).toBe(false);
    expect(rota((l) => (bloque(l, 3).nota = 7))).toBe(false);
    // Una ranura vacía es una regla a medias: la forma la acepta, el sentido (validarLogica) la señala.
    expect(rota((l) => (bloque(l, 2).entradas = ['tecla2', '']))).toBe(true);
    // Una entrada que cita un bloque que no existe es cuestión de sentido, no de forma.
    expect(rota((l) => (bloque(l, 2).entradas = ['tecla2', 'noexiste']))).toBe(true);
  });

  it('rechaza una versión más nueva que la que entiende el juego y un tamaño absurdo', () => {
    expect(logicaBienFormada({ ...buena(), version: 2 })).toBe(false);
    expect(logicaBienFormada({ ...buena(), version: 0 })).toBe(false);
    const enorme = { modos: [], bloques: Array.from({ length: MAX_BLOQUES_ARCHIVO + 1 }, (_, i) => ({ id: `n${i}`, tipo: 'numero', parametros: { valor: 1, unidad: '' }, entradas: [] })) };
    expect(logicaBienFormada(enorme)).toBe(false);
    expect(logicaBienFormada({ ...enorme, bloques: enorme.bloques.slice(0, MAX_BLOQUES_ARCHIVO) })).toBe(true);
  });

  it('una lógica más grande que el tope por paso se lee bien (el intérprete la corta, no el archivo)', () => {
    const bloques = Array.from({ length: TOPE_BLOQUES_POR_PASO * 2 }, (_, i) => ({ id: `n${i}`, tipo: 'numero', parametros: { valor: 1, unidad: '' }, entradas: [] }));
    expect(logicaBienFormada({ modos: [], bloques })).toBe(true);
  });
});

describe('el contrato entrega el grafo sin cambiarlo', () => {
  it('validarLogica no modifica ni la lógica ni el vehículo (D-11)', () => {
    const grafo = structuredClone(VEHICULO_CON_ALETA_EJEMPLO) as GrafoVehiculo;
    const logica = structuredClone(LOGICA_DOS_MODOS_EJEMPLO);
    validarLogica(logica, grafo, def);
    salidasEjecutables(logica, []);
    expect(grafo).toEqual(VEHICULO_CON_ALETA_EJEMPLO);
    expect(logica).toEqual(LOGICA_DOS_MODOS_EJEMPLO);
  });
});
