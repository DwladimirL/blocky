// BL-T5-EDITOR: el modo sencillo (reglas de botones) arma y lee los mismos bloques que los ejemplos del contrato (F5, D-37, D-38).
import { describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../../src/catalogo';
import { BRAZO_EJEMPLO, CARRO_CON_NOMBRES_EJEMPLO, LOGICA_BRAZO_EJEMPLO, LOGICA_DOS_MODOS_EJEMPLO, LOGICA_MODOS_Y_ORDENES_EJEMPLO, VEHICULO_CON_ALETA_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { LogicaVehiculo } from '../../../src/contratos/logica';
import { logicaBienFormada, validarLogica } from '../../../src/contratos/logica';
import { duplicarRegla, firmaLogica, leerRegla, listarReglas, quitarRegla, reemplazarRegla, reglaNueva, type ReglaSencilla } from '../../../src/editor/logica/regla';
import { opcionesDeConstruir } from '../../../src/editor/logica/contexto';

const def = cargarCatalogo().obtener;
const o = opcionesDeConstruir(BRAZO_EJEMPLO, def);
const oAleta = opcionesDeConstruir(VEHICULO_CON_ALETA_EJEMPLO, def);

const tecla = (grupo: number, modo: 'pulsada' | 'mantenida' | 'alternada') => ({ entrada: { tipo: 'tecla' as const, grupo, modo }, negado: false });
const cuando = (terminos: ReglaSencilla['cuando']['terminos'], union: 'y' | 'o' = 'y', despuesS = 0) => ({ terminos, union, despuesS });

describe('armar a mano = los ejemplos del contrato (salvo los id)', () => {
  it('la aleta con dos modos: «tecla 2 o modo sport → aleta a 30°» y «velocidad > 200 (bajo 190) → aleta a 70°»', () => {
    let l: LogicaVehiculo | null = null;
    l = reemplazarRegla(l, null, { cuando: cuando([tecla(2, 'alternada'), { entrada: { tipo: 'modo', modo: 'sport' }, negado: false }], 'o'), entonces: { tipo: 'mover', pieza: 'a1', objetivo: 30, rampaS: 0 } }, oAleta).logica;
    l = reemplazarRegla(l, null, { cuando: cuando([{ entrada: { tipo: 'sensor', sensor: 'velocidad', op: '>', valor: 200, apaga: 190 }, negado: false }]), entonces: { tipo: 'mover', pieza: 'a1', objetivo: 70, rampaS: 0 } }, oAleta).logica;
    l.modos = ['normal', 'sport'];
    expect(firmaLogica(l)).toEqual(firmaLogica(LOGICA_DOS_MODOS_EJEMPLO));
    expect(l.bloques).toHaveLength(LOGICA_DOS_MODOS_EJEMPLO.bloques.length);
    expect(logicaBienFormada(l)).toBe(true);
    expect(validarLogica(l, VEHICULO_CON_ALETA_EJEMPLO, def)).toEqual([]);
  });

  it('el brazo en secuencia: los bloques comunes (tecla 5, «y» con «llegó») se comparten y son 7, como en el ejemplo', () => {
    let l: LogicaVehiculo | null = null;
    const t5 = tecla(5, 'alternada');
    l = reemplazarRegla(l, null, { cuando: cuando([t5]), entonces: { tipo: 'mover', pieza: 'a1', objetivo: 45, rampaS: 0 } }, o).logica;
    const base = cuando([t5, { entrada: { tipo: 'pieza-llego', pieza: 'a1' }, negado: false }]);
    l = reemplazarRegla(l, null, { cuando: base, entonces: { tipo: 'mover', pieza: 'a2', objetivo: -30, rampaS: 0 } }, o).logica;
    l = reemplazarRegla(l, null, { cuando: { ...base, despuesS: 1 }, entonces: { tipo: 'mover', pieza: 'p1', objetivo: 0.3, rampaS: 0 } }, o).logica;
    expect(firmaLogica(l)).toEqual(firmaLogica(LOGICA_BRAZO_EJEMPLO));
    expect(l.bloques).toHaveLength(LOGICA_BRAZO_EJEMPLO.bloques.length);
    expect(validarLogica(l, BRAZO_EJEMPLO, def)).toEqual([]);
  });
});

describe('leer los ejemplos como reglas', () => {
  it('las dos reglas de la aleta y las tres del brazo son sencillas y vuelven a dar los mismos bloques', () => {
    for (const [logica, grafo] of [[LOGICA_DOS_MODOS_EJEMPLO, VEHICULO_CON_ALETA_EJEMPLO], [LOGICA_BRAZO_EJEMPLO, BRAZO_EJEMPLO]] as const) {
      const items = listarReglas(logica);
      expect(items.every((i) => i.sencilla)).toBe(true);
      let l: LogicaVehiculo | null = null;
      for (const i of items) l = reemplazarRegla(l, null, i.sencilla!, opcionesDeConstruir(grafo, def)).logica;
      expect(firmaLogica(l!)).toEqual(firmaLogica(logica));
    }
  });

  it('del tercer ejemplo: cambiar de modo, bajar de 15 % de energía y frenar quieto son sencillas; la intensidad según el modo es avanzada y se conserva', () => {
    const items = listarReglas(LOGICA_MODOS_Y_ORDENES_EJEMPLO);
    expect(items.map((i) => [i.id, !!i.sencilla])).toEqual([['siguiente', true], ['a-eco', true], ['acelera', false], ['frena', true]]);
    const eco = items[1]!.sencilla!;
    expect(eco.cuando.terminos[0]!.entrada).toEqual({ tipo: 'sensor', sensor: 'energia', op: '<', valor: 15, apaga: 25 });
    const frena = items[3]!.sencilla!;
    expect(frena.cuando.terminos.map((t) => t.negado)).toEqual([false, true]);
    expect(frena.entonces).toMatchObject({ tipo: 'potencia', orden: 'frenar', intensidad: 1, pieza: 'r1' });
    // Cambiar la regla sencilla «frena» no toca la avanzada «acelera».
    const cambio = reemplazarRegla(LOGICA_MODOS_Y_ORDENES_EJEMPLO, 'frena', { ...frena, entonces: { ...frena.entonces, intensidad: 0.5 } as ReglaSencilla['entonces'] }, opcionesDeConstruir(CARRO_CON_NOMBRES_EJEMPLO, def));
    expect(firmaLogica(cambio.logica)[2]).toBe(firmaLogica(LOGICA_MODOS_Y_ORDENES_EJEMPLO)[2]);
    expect(leerRegla(cambio.logica, 'frena')!.entonces).toMatchObject({ intensidad: 0.5 });
    expect(logicaBienFormada(cambio.logica)).toBe(true);
  });
});

describe('cambiar, duplicar, quitar y ordenar', () => {
  it('cambiar el objetivo de una regla deja su id y su lugar, y se lleva solo los bloques que ella sola usaba', () => {
    const r = leerRegla(LOGICA_DOS_MODOS_EJEMPLO, 'frena')!;
    const { logica, id } = reemplazarRegla(LOGICA_DOS_MODOS_EJEMPLO, 'frena', { ...r, entonces: { tipo: 'mover', pieza: 'a1', objetivo: 80, rampaS: 0 } }, oAleta);
    expect(id).toBe('frena');
    expect(logica.bloques.filter((b) => b.tipo === 'mover-actuador').map((b) => b.id)).toEqual(['abre', 'frena']);
    expect(logica.bloques).toHaveLength(LOGICA_DOS_MODOS_EJEMPLO.bloques.length);
    expect(leerRegla(logica, 'frena')!.entonces).toMatchObject({ objetivo: 80 });
    // Deshacer por valor: la original sigue intacta.
    expect(LOGICA_DOS_MODOS_EJEMPLO.bloques.find((b) => b.id === 'frena')!.parametros).toMatchObject({ objetivo: 70 });
  });

  it('quitar una regla se lleva lo suyo y deja lo que otra usa', () => {
    const l = quitarRegla(LOGICA_BRAZO_EJEMPLO, 'extiende');
    expect(l.bloques.map((b) => b.id).sort()).toEqual(['dobla', 'gira', 'listo-gira', 'llego-gira', 'tecla5']);
    const sinSegunda = quitarRegla(LOGICA_BRAZO_EJEMPLO, 'dobla');
    expect(sinSegunda.bloques.map((b) => b.id)).toContain('listo-gira'); // lo sigue usando «espera»
    expect(sinSegunda.bloques.map((b) => b.id)).not.toContain('dobla');
  });

  it('duplicar pone la copia justo debajo y comparte la condición', () => {
    const r = duplicarRegla(LOGICA_DOS_MODOS_EJEMPLO, 'abre', oAleta)!;
    expect(listarReglas(r.logica).map((i) => i.id)).toEqual(['abre', r.id, 'frena']);
    expect(r.logica.bloques.filter((b) => b.tipo === 'o')).toHaveLength(1);
    expect(logicaBienFormada(r.logica)).toBe(true);
  });

  it('una regla nueva está bien formada y sin pieza: no corre y dice qué falta', () => {
    const l = reemplazarRegla(null, null, reglaNueva(), oAleta).logica;
    expect(logicaBienFormada(l)).toBe(true);
    const p = validarLogica(l, VEHICULO_CON_ALETA_EJEMPLO, def);
    expect(p.some((x) => /falta elegir la pieza/.test(x.motivo))).toBe(true);
  });
});

describe('retardo, rampa y «no»', () => {
  it('«después de 1,5 s» y «no» arman el temporizador y el «no», y se leen de vuelta', () => {
    const regla: ReglaSencilla = { cuando: cuando([{ entrada: { tipo: 'tecla', grupo: 3, modo: 'mantenida' }, negado: true }], 'y', 1.5), entonces: { tipo: 'potencia', pieza: 'm1', orden: 'acelerar', intensidad: 0.6, rampaS: 0 } };
    const { logica, id } = reemplazarRegla(null, null, regla, opcionesDeConstruir(CARRO_CON_NOMBRES_EJEMPLO, def));
    expect(logica.bloques.map((b) => b.tipo)).toEqual(['tecla', 'no', 'temporizador', 'mandar-pieza']);
    expect(leerRegla(logica, id)).toEqual(regla);
    expect(validarLogica(logica, CARRO_CON_NOMBRES_EJEMPLO, def)).toEqual([]);
  });

  it('la rampa lleva el objetivo como rampa(elegir(cuándo, objetivo, reposo)) y se lee de vuelta; valida en °', () => {
    const regla: ReglaSencilla = { cuando: cuando([tecla(2, 'alternada')]), entonces: { tipo: 'mover', pieza: 'a1', objetivo: 45, rampaS: 1 } };
    const { logica, id } = reemplazarRegla(null, null, regla, oAleta);
    expect(logica.bloques.map((b) => b.tipo)).toEqual(['tecla', 'numero', 'numero', 'elegir', 'rampa', 'mover-actuador']);
    expect(leerRegla(logica, id)).toEqual(regla);
    expect(validarLogica(logica, VEHICULO_CON_ALETA_EJEMPLO, def)).toEqual([]);
  });

  it('cambiar de modo («siguiente» o uno nombrado)', () => {
    const sig = reemplazarRegla(null, null, { cuando: cuando([tecla(3, 'pulsada')]), entonces: { tipo: 'modo', a: null } }, oAleta);
    expect(leerRegla(sig.logica, sig.id)!.entonces).toEqual({ tipo: 'modo', a: null });
    const nom = reemplazarRegla(sig.logica, sig.id, { cuando: cuando([tecla(3, 'pulsada')]), entonces: { tipo: 'modo', a: 'sport' } }, oAleta);
    expect(leerRegla(nom.logica, nom.id)!.entonces).toEqual({ tipo: 'modo', a: 'sport' });
  });

  it('un umbral sin histéresis hacia abajo es una comparación; con histéresis, un umbral que baja', () => {
    const a = reemplazarRegla(null, null, { cuando: cuando([{ entrada: { tipo: 'sensor', sensor: 'velocidad', op: '<', valor: 5 }, negado: false }]), entonces: { tipo: 'mover', pieza: 'a1', objetivo: 0, rampaS: 0 } }, oAleta);
    expect(a.logica.bloques.map((b) => b.tipo)).toEqual(['sensor', 'numero', 'comparar', 'mover-actuador']);
    const lee = leerRegla(a.logica, a.id)!.cuando.terminos[0]!.entrada;
    expect(lee).toEqual({ tipo: 'sensor', sensor: 'velocidad', op: '<', valor: 5 });
    const b = reemplazarRegla(null, null, { cuando: cuando([{ entrada: { tipo: 'sensor', sensor: 'energia', op: '<', valor: 15, apaga: 25 }, negado: false }]), entonces: { tipo: 'mover', pieza: 'a1', objetivo: 0, rampaS: 0 } }, oAleta);
    expect(b.logica.bloques.find((x) => x.tipo === 'umbral')!.parametros).toEqual({ enciende: 15, apaga: 25 });
  });
});
