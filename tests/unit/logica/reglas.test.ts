// BL-T5-LOGICA: quién manda (salida contra salida y salida contra acción directa), salidas sanas, tope por paso, seguridad, generalidad y «probar no cambia el grafo»;
// y las reglas de ejemplo (el alerón y sus modos) en el intérprete solo, con telemetría puesta a mano.
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LOGICA_DOS_MODOS_EJEMPLO, VEHICULO_CON_ALETA_EJEMPLO, VEHICULO_CON_LOGICA_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { BloqueLogica } from '../../../src/contratos/logica';
import { TOPE_BLOQUES_POR_PASO } from '../../../src/contratos/logica';
import type { OrdenPieza } from '../../../src/contratos/ordenes';
import { Banquito, logicaDe } from './ayudas';

const bl = (id: string, tipo: BloqueLogica['tipo'], parametros: Record<string, unknown>, entradas: string[] = []): BloqueLogica => ({ id, tipo, parametros, entradas }) as BloqueLogica;
const directa = (objetivo: number): OrdenPieza => ({ pieza: 'a1', tipo: 'actuador', intensidad: 1, demandaW: 5, objetivo });

describe('quién manda', () => {
  const dosSalidas = [
    bl('t1', 'tecla', { grupo: 1, modo: 'mantenida' }),
    bl('t2', 'tecla', { grupo: 2, modo: 'mantenida' }),
    bl('primera', 'mover-actuador', { pieza: 'a1', objetivo: 30 }, ['t1']),
    bl('segunda', 'mover-actuador', { pieza: 'a1', objetivo: 70 }, ['t2']),
  ];

  it('dos salidas activas sobre la misma pieza: gana la última de la lista, sale una sola orden y el estado dice a quién le ganó', () => {
    const b = new Banquito(logicaDe(dosSalidas), VEHICULO_CON_ALETA_EJEMPLO);
    b.paso({}, { mantener: [1, 2] });
    expect(b.ultimo.ordenes.filter((o) => o.pieza === 'a1')).toHaveLength(1);
    expect(b.orden('a1', 'actuador')).toMatchObject({ objetivo: 70, origen: 'logica' });
    expect(b.ultimo.estado.mandos).toEqual([{ pieza: 'a1', gana: 'segunda', pierde: 'primera' }]);
    // Con solo la primera activa, manda la primera.
    b.paso({}, { mantener: [1] });
    expect(b.orden('a1', 'actuador')!.objetivo).toBe(30);
    expect(b.ultimo.estado.mandos).toEqual([]);
    // Si se invierte el orden de la lista, gana la otra.
    const r = new Banquito(logicaDe([...dosSalidas.slice(0, 2), dosSalidas[3]!, dosSalidas[2]!]), VEHICULO_CON_ALETA_EJEMPLO);
    r.paso({}, { mantener: [1, 2] });
    expect(r.orden('a1', 'actuador')!.objetivo).toBe(30);
    expect(r.ultimo.estado.mandos).toEqual([{ pieza: 'a1', gana: 'primera', pierde: 'segunda' }]);
  });

  it('una salida activa y una acción directa sobre la misma pieza: gana la salida y la orden directa no sale; apagada, la pieza vuelve a la acción directa', () => {
    const b = new Banquito(logicaDe(dosSalidas), VEHICULO_CON_ALETA_EJEMPLO);
    // El jugador lleva el actuador a 60° con su botón de grupo (la orden directa sale cada paso).
    b.paso({}, { mantener: [1] }, [directa(60)]);
    const delActuador = b.ultimo.ordenes.filter((o) => o.pieza === 'a1');
    expect(delActuador).toHaveLength(1);
    expect(delActuador[0]).toMatchObject({ objetivo: 30, origen: 'logica' });
    expect(b.ultimo.estado.mandos).toEqual([{ pieza: 'a1', gana: 'primera', pierde: 'directa' }]);
    // La salida se apaga: sale la orden directa, tal cual.
    b.paso({}, {}, [directa(60)]);
    expect(b.ultimo.ordenes.filter((o) => o.pieza === 'a1')).toEqual([directa(60)]);
    expect(b.ultimo.estado.mandos).toEqual([]);
    // Si el jugador no mueve el actuador (su reposo) no hay a quién «ganarle».
    b.paso({}, { mantener: [1] }, [directa(0)]);
    expect(b.ultimo.estado.mandos).toEqual([]);
    expect(b.orden('a1', 'actuador')!.origen).toBe('logica');
  });

  it('las órdenes directas de otras piezas y de otras acciones de la misma pieza no se tocan', () => {
    const b = new Banquito(logicaDe([bl('t', 'tecla', { grupo: 1, modo: 'mantenida' }), bl('acelera', 'mandar-pieza', { pieza: 'r1', orden: 'acelerar', intensidad: 1 }, ['t'])]), VEHICULO_CON_ALETA_EJEMPLO);
    const directas: OrdenPieza[] = [
      { pieza: 'r1', tipo: 'acelerar', intensidad: 0.3, demandaW: 0 },
      { pieza: 'r1', tipo: 'girar', intensidad: -0.5, demandaW: 0 },
      { pieza: 'm1', tipo: 'acelerar', intensidad: 0.3, demandaW: 10 },
    ];
    b.paso({}, { mantener: [1] }, directas);
    expect(b.ultimo.ordenes).toContainEqual(directas[1]);
    expect(b.ultimo.ordenes).toContainEqual(directas[2]);
    expect(b.ultimo.ordenes).not.toContainEqual(directas[0]);
    expect(b.orden('r1', 'acelerar')).toMatchObject({ intensidad: 1, origen: 'logica' });
    expect(b.ultimo.estado.mandos).toEqual([{ pieza: 'r1', gana: 'acelera', pierde: 'directa' }]);
  });

  it('una pieza montada con el control invertido también se manda invertida desde la lógica', () => {
    const g = structuredClone(VEHICULO_CON_ALETA_EJEMPLO);
    g.controles = [{ pieza: 'r1', accion: 'acelerar', invertir: true }];
    const b = new Banquito(logicaDe([bl('t', 'tecla', { grupo: 1, modo: 'mantenida' }), bl('acelera', 'mandar-pieza', { pieza: 'r1', orden: 'acelerar', intensidad: 0.5 }, ['t'])]), g);
    b.paso({}, { mantener: [1] });
    expect(b.orden('r1', 'acelerar')!.intensidad).toBe(-0.5);
  });
});

describe('solo corren las salidas sanas', () => {
  it('una salida con un problema no corre y las demás sí; el problema se dice en español', () => {
    const b = new Banquito(
      logicaDe([
        bl('t', 'tecla', { grupo: 1, modo: 'mantenida' }),
        bl('rota', 'mover-actuador', { pieza: 'no-existe', objetivo: 30 }, ['t']),
        bl('afuera', 'mover-actuador', { pieza: 'a1', objetivo: 500 }, ['t']),
        bl('suelta', 'mover-actuador', { pieza: 'a1', objetivo: 20 }, ['']),
        bl('sana', 'mandar-pieza', { pieza: 'm1', orden: 'acelerar', intensidad: 0.5 }, ['t']),
      ]),
      VEHICULO_CON_ALETA_EJEMPLO,
    );
    expect(b.interprete.problemas.map((p) => p.bloque).sort()).toEqual(['afuera', 'rota', 'suelta']);
    expect(b.interprete.problemas.every((p) => p.motivo.length > 10)).toBe(true);
    expect(b.interprete.salidasSinCorrer.sort()).toEqual(['afuera', 'rota', 'suelta']);
    b.paso({}, { mantener: [1] });
    expect(b.ultimo.estado.salidas.map((s) => s.bloque)).toEqual(['sana']);
    expect(b.orden('m1', 'acelerar')).toMatchObject({ intensidad: 0.5, origen: 'logica' });
    expect(b.ultimo.ordenes.filter((o) => o.origen === 'logica')).toHaveLength(1);
  });

  it('un ciclo en la lógica no cuelga el intérprete y deja sin correr solo a lo que depende de él', () => {
    const b = new Banquito(
      logicaDe([
        bl('t', 'tecla', { grupo: 1, modo: 'mantenida' }),
        bl('a', 'y', {}, ['t', 'b']),
        bl('b', 'o', {}, ['a', 't']),
        bl('depende', 'mover-actuador', { pieza: 'a1', objetivo: 10 }, ['b']),
        bl('libre', 'mandar-pieza', { pieza: 'm1', orden: 'acelerar', intensidad: 1 }, ['t']),
      ]),
      VEHICULO_CON_ALETA_EJEMPLO,
    );
    b.paso({}, { mantener: [1] });
    expect(b.ultimo.estado.salidas.map((s) => s.bloque)).toEqual(['libre']);
  });
});

describe('tope por paso', () => {
  const reglas = (n: number) => {
    const bloques: BloqueLogica[] = [];
    for (let k = 0; k < n; k++) {
      bloques.push(bl(`s${k}`, 'sensor', { sensor: 'velocidad' }), bl(`n${k}`, 'numero', { valor: 10, unidad: 'km/h' }), bl(`c${k}`, 'comparar', { operador: '>' }, [`s${k}`, `n${k}`]), bl(`o${k}`, 'mover-actuador', { pieza: 'a1', objetivo: k * 0.5 }, [`c${k}`]));
    }
    return bloques;
  };

  it('con más de TOPE_BLOQUES_POR_PASO bloques el paso se corta: salen las salidas ya calculadas completas, `cortada` es true y el juego sigue', () => {
    const b = new Banquito(logicaDe(reglas(180)), VEHICULO_CON_ALETA_EJEMPLO); // 720 bloques
    for (let i = 0; i < 5; i++) b.paso({ velocidadKmh: 50 });
    const e = b.ultimo.estado;
    expect(e.cortada).toBe(true);
    expect(e.bloquesEvaluados).toBe(TOPE_BLOQUES_POR_PASO);
    expect(e.salidas.filter((s) => s.activa)).toHaveLength(TOPE_BLOQUES_POR_PASO / 4);
    // La última regla que cupo entera es la 128.ª (la 127 desde 0): manda sobre las anteriores; las que no caben no mandan.
    expect(b.orden('a1', 'actuador')!.objetivo).toBe(127 * 0.5);
    expect(e.salidas.at(-1)!.activa).toBe(false);
  });

  it('con exactamente el tope no se corta; con 50 reglas de 4 bloques tampoco', () => {
    const justo = new Banquito(logicaDe(reglas(TOPE_BLOQUES_POR_PASO / 4)), VEHICULO_CON_ALETA_EJEMPLO);
    justo.paso({ velocidadKmh: 50 });
    expect(justo.ultimo.estado.cortada).toBe(false);
    expect(justo.ultimo.estado.bloquesEvaluados).toBe(TOPE_BLOQUES_POR_PASO);
    const cincuenta = new Banquito(logicaDe(reglas(50)), VEHICULO_CON_ALETA_EJEMPLO);
    cincuenta.paso({ velocidadKmh: 50 });
    expect(cincuenta.ultimo.estado.cortada).toBe(false);
    expect(cincuenta.ultimo.estado.bloquesEvaluados).toBe(200);
  });

  it('un bloque compartido por varias salidas se evalúa una sola vez en el paso', () => {
    const b = new Banquito(
      logicaDe([bl('s', 'sensor', { sensor: 'velocidad' }), bl('n', 'numero', { valor: 10, unidad: 'km/h' }), bl('c', 'comparar', { operador: '>' }, ['s', 'n']), bl('o1', 'mover-actuador', { pieza: 'a1', objetivo: 1 }, ['c']), bl('o2', 'mandar-pieza', { pieza: 'm1', orden: 'acelerar', intensidad: 1 }, ['c'])]),
      VEHICULO_CON_ALETA_EJEMPLO,
    );
    b.paso({ velocidadKmh: 50 });
    expect(b.ultimo.estado.bloquesEvaluados).toBe(5);
  });
});

describe('seguro y general (D-38)', () => {
  const archivos = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? archivos(`${dir}/${e.name}`) : e.name.endsWith('.ts') ? [`${dir}/${e.name}`] : []));

  it('ni eval ni new Function ni nada que ejecute texto en el intérprete ni en el manejo', () => {
    for (const f of [...archivos('src/logica'), ...archivos('src/manejo')]) {
      const texto = readFileSync(f, 'utf8');
      expect(texto, f).not.toMatch(/\beval\s*\(/);
      expect(texto, f).not.toMatch(/new\s+Function\b/);
      expect(texto, f).not.toMatch(/\bFunction\s*\(/);
      expect(texto, f).not.toMatch(/setTimeout\s*\(\s*['"`]/);
    }
  });

  it('sin casos especiales: «puerta», «aleron», «alerón» y «spoiler» no aparecen en src/logica ni en src/manejo', () => {
    for (const f of [...archivos('src/logica'), ...archivos('src/manejo')]) expect(readFileSync(f, 'utf8'), f).not.toMatch(/puerta|aler[oó]n|spoiler/i);
  });

  it('un texto de bloque que parece código es solo una nota o un nombre: el intérprete no lo ejecuta', () => {
    const marca = globalThis as unknown as { __ejecutado?: boolean };
    marca.__ejecutado = false;
    const b = new Banquito(
      logicaDe([{ ...bl('t', 'tecla', { grupo: 1, modo: 'mantenida' }), nota: 'globalThis.__ejecutado = true' }, bl('m', 'modo-es', { modo: '(()=>{globalThis.__ejecutado = true})()' }), bl('o', 'mover-actuador', { pieza: 'a1', objetivo: 30 }, ['t'])], ['(()=>{globalThis.__ejecutado = true})()']),
      VEHICULO_CON_ALETA_EJEMPLO,
    );
    b.pasos(3, {}, { mantener: [1] });
    expect(marca.__ejecutado).toBe(false);
  });

  it('probar no cambia el grafo ni su lógica (D-11)', () => {
    const grafo = structuredClone(VEHICULO_CON_LOGICA_EJEMPLO);
    const antes = JSON.stringify(grafo);
    const congelado = (x: unknown): unknown => {
      if (x && typeof x === 'object') {
        Object.values(x).forEach(congelado);
        Object.freeze(x);
      }
      return x;
    };
    congelado(grafo); // cualquier escritura en el grafo o en su lógica lanza
    const b = new Banquito(grafo.logica!, grafo);
    b.paso({ velocidadKmh: 150 }, { pulsar: [2] });
    b.paso({ velocidadKmh: 205 }, { botones: ['modoSiguiente'] });
    b.pasos(30, { velocidadKmh: 195 });
    b.interprete.reiniciar();
    b.pasos(5, { velocidadKmh: 10 }, { pulsar: [2] });
    expect(JSON.stringify(grafo)).toBe(antes);
    expect(grafo.logica).toEqual(LOGICA_DOS_MODOS_EJEMPLO);
  });
});

describe('el alerón de RD-20 con el intérprete solo (ejemplo del contrato)', () => {
  const nuevo = () => new Banquito(LOGICA_DOS_MODOS_EJEMPLO, VEHICULO_CON_ALETA_EJEMPLO);
  const objetivoA1 = (b: Banquito) => b.orden('a1', 'actuador')?.objetivo;

  it('a 199 km/h no se despliega solo, a 201 sí (70°), y de vuelta a 195 sigue desplegado: la histéresis no deja que parpadee', () => {
    const b = nuevo();
    b.paso({ velocidadKmh: 199 });
    expect(objetivoA1(b)).toBeUndefined();
    b.paso({ velocidadKmh: 201 });
    expect(objetivoA1(b)).toBe(70);
    expect(b.ultimo.estado.lecturas[0]).toMatchObject({ bloque: 'veloz', valor: 201, unidad: 'km/h' });
    expect(b.salida('frena')).toMatchObject({ activa: true, valor: 70, decididaPor: ['veloz'] });
    b.paso({ velocidadKmh: 195 });
    expect(objetivoA1(b)).toBe(70);
    // Una vuelta de ida y vuelta entre 191 y 199 nunca la apaga ni la enciende.
    for (const v of [191, 199, 192, 198]) {
      b.paso({ velocidadKmh: v });
      expect(objetivoA1(b)).toBe(70);
    }
    b.paso({ velocidadKmh: 189 });
    expect(objetivoA1(b)).toBeUndefined();
    b.paso({ velocidadKmh: 195 });
    expect(objetivoA1(b)).toBeUndefined();
  });

  it('la tecla 2 (alternada) lo despliega a 30° y volver a pulsarla lo suelta', () => {
    const b = nuevo();
    b.paso({ velocidadKmh: 50 }, { pulsar: [2] });
    expect(objetivoA1(b)).toBe(30);
    b.paso({ velocidadKmh: 50 });
    expect(objetivoA1(b)).toBe(30);
    b.paso({ velocidadKmh: 50 }, { pulsar: [2] });
    expect(objetivoA1(b)).toBeUndefined();
  });

  it('el modo sport lo despliega a 30° y volver al modo normal lo suelta', () => {
    const b = nuevo();
    b.paso({ velocidadKmh: 50 });
    expect(b.ultimo.estado.modo).toBe('normal');
    expect(objetivoA1(b)).toBeUndefined();
    b.paso({ velocidadKmh: 50 }, { botones: ['modoSiguiente'] });
    expect(b.ultimo.estado.modo).toBe('sport');
    expect(objetivoA1(b)).toBe(30);
    b.paso({ velocidadKmh: 50 }, { botones: ['modoSiguiente'] });
    expect(objetivoA1(b)).toBeUndefined();
  });

  it('en sport y a más de 200 km/h manda la regla de velocidad (la última de la lista): 70° y el estado lo dice', () => {
    const b = nuevo();
    b.paso({ velocidadKmh: 50 }, { botones: ['modoSiguiente'] });
    b.paso({ velocidadKmh: 215 });
    expect(objetivoA1(b)).toBe(70);
    expect(b.ultimo.estado.mandos).toEqual([{ pieza: 'a1', gana: 'frena', pierde: 'abre' }]);
    expect(b.salida('abre').activa).toBe(true);
    b.paso({ velocidadKmh: 150 });
    expect(objetivoA1(b)).toBe(30); // la de 30° vuelve a mandar sin que nadie la toque
  });

  it('la demanda de energía de la orden es el consumo del actuador mientras se mueve, y cero cuando ya llegó', () => {
    const b = nuevo();
    b.paso({ velocidadKmh: 215 });
    const consumo = b.orden('a1', 'actuador')!.demandaW;
    expect(consumo).toBeGreaterThan(0);
    b.paso({ velocidadKmh: 215, actuadores: [{ uid: 'a1', unidad: 'grados', posicion: 70, objetivo: 70, velocidad: 0, esfuerzo: 5, esfuerzoMax: 200, llego: true }] });
    expect(b.orden('a1', 'actuador')!.demandaW).toBe(0);
  });
});
