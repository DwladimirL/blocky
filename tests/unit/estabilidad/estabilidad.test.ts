// BL-MJ-7: registro circular, captura de fallos, vigía (guardar antes de avisar) e informe sin datos personales.
import { describe, expect, it, vi } from 'vitest';
import { RegistroCircular, CAPACIDAD_REGISTRO, argumentoATexto, LARGO_MAX_MENSAJE } from '../../../src/estabilidad/registro';
import { armarInforme, banderasDeDireccion, limpiarTexto } from '../../../src/estabilidad/informe';
import { esRuido, falloDeValor, instalarCaptura } from '../../../src/estabilidad/captura';
import { crearVigia, type AvisoFallo } from '../../../src/estabilidad/vigia';

/** Un `error` como el de `window.onerror` (Node no trae ErrorEvent). */
function eventoError(error: unknown, message: string, filename = '', lineno = 0, colno = 0): Event {
  return Object.assign(new Event('error'), { error, message, filename, lineno, colno });
}
function eventoRechazo(reason: unknown): Event {
  return Object.assign(new Event('unhandledrejection'), { reason });
}

const DATOS = () => ({ version: '0.1.0 · test', navegador: 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X)', pantalla: '1280 × 800 @2', banderas: '?f12' });

describe('registro circular', () => {
  it('guarda solo los últimos 20 mensajes, en orden', () => {
    const r = new RegistroCircular();
    for (let i = 0; i < 35; i++) r.anotar('log', `m${i}`, i);
    const m = r.mensajes();
    expect(CAPACIDAD_REGISTRO).toBe(20);
    expect(m).toHaveLength(20);
    expect(m[0]!.texto).toBe('m15');
    expect(m[19]!.texto).toBe('m34');
    expect(r.recibidos).toBe(35);
  });

  it('recorta un mensaje enorme y pasa errores y objetos a texto', () => {
    const r = new RegistroCircular();
    r.anotar('warn', 'x'.repeat(5000));
    expect(r.mensajes()[0]!.texto.length).toBe(LARGO_MAX_MENSAJE);
    expect(argumentoATexto(new TypeError('malo'))).toBe('TypeError: malo');
    expect(argumentoATexto({ a: 1 })).toBe('{"a":1}');
    const ciclo: Record<string, unknown> = {};
    ciclo.yo = ciclo;
    expect(argumentoATexto(ciclo)).toBe('[object Object]');
  });
});

describe('informe sin datos personales', () => {
  const pilaLocal = [
    'Error: Fallo de prueba',
    '    at probar (file:///C:/Users/Juana Perez/Documents/blocky/src/arranque/depuracion.ts:90:17)',
    '    at http://192.168.1.23:5173/src/main.ts?t=123:70:3',
    '    at C:\\Users\\Juana\\dev\\blocky\\src\\bucle.ts:12:4',
    '    at /home/juana/blocky/src/fisica/simulacion.ts:5:1',
    '    at /Users/juana/blocky/dist/assets/index.js:1:99',
  ].join('\n');

  it('no trae rutas locales, usuarios, correos, servidor ni nombres entre «»', () => {
    const informe = armarInforme({
      ...DATOS(),
      fallo: { tipo: 'error', mensaje: 'No se pudo abrir el plano «Carro de Juana»', pila: pilaLocal, donde: 'http://mi-pc.local:5173/src/main.ts:70:3' },
      mensajes: [
        { tMs: 1200, nivel: 'log', texto: 'escribe a juana.perez@example.com' },
        { tMs: 2500, nivel: 'error', texto: 'falló /home/juana/x.ts' },
      ],
      guardado: 'quedó en Planos → «Rescate (antes del fallo)»',
    });
    for (const prohibido of ['Juana', 'juana', 'Users', '/home/', '192.168', 'mi-pc', 'example.com', 'file://', 'C:\\', 'C:/']) {
      expect(informe, prohibido).not.toContain(prohibido);
    }
    // Lo útil sigue: versión, navegador, ruta dentro del repo y línea.
    expect(informe).toContain('Versión: 0.1.0 · test');
    expect(informe).toContain('iPad');
    expect(informe).toContain('src/arranque/depuracion.ts:90:17');
    expect(informe).toContain('src\\bucle.ts:12:4');
    expect(informe).toContain('src/fisica/simulacion.ts:5:1');
    expect(informe).toContain('Últimos 2 mensajes del registro');
    expect(informe).toContain('[1.2 s · log]');
  });

  it('limpiarTexto y banderas', () => {
    expect(limpiarTexto('en https://dwladimirl.github.io/blocky/assets/a.js:1:2')).toBe('en <origen>/blocky/assets/a.js:1:2');
    expect(limpiarTexto('D:\\proyectos\\blocky\\src\\x.ts')).toBe('<ruta>\\src\\x.ts');
    expect(limpiarTexto('en C:\\Users\\Ana\\notas.txt y /home/ana/x')).toBe('en <ruta> y <ruta>');
    expect(banderasDeDireccion('')).toBe('(ninguna)');
    expect(banderasDeDireccion('?f12&ejemplo=carro')).toBe('?f12&ejemplo=carro');
  });

  it('sin pila dice que el navegador no la dio', () => {
    const informe = armarInforme({ ...DATOS(), fallo: { tipo: 'webgl', mensaje: 'perdido' }, mensajes: [] });
    expect(informe).toContain('(el navegador no dio la pila)');
    expect(informe).toContain('WebGL');
    expect(informe).toContain('(ninguno)');
  });
});

describe('captura', () => {
  it('un error lanzado a propósito llega como fallo, con su pila', () => {
    const ventana = new EventTarget();
    const fallos: unknown[] = [];
    const reg = new RegistroCircular();
    const quitar = instalarCaptura({ ventana, registro: reg, alFallar: (f) => fallos.push(f) });
    let lanzado: Error | null = null;
    try {
      throw new Error('Fallo de prueba');
    } catch (e) {
      lanzado = e as Error;
    }
    ventana.dispatchEvent(eventoError(lanzado, 'Uncaught Error: Fallo de prueba', 'http://x/src/a.ts', 3, 4));
    expect(fallos).toHaveLength(1);
    expect(fallos[0]).toMatchObject({ tipo: 'error', mensaje: 'Error: Fallo de prueba', donde: 'http://x/src/a.ts:3:4' });
    expect((fallos[0] as { pila?: string }).pila).toContain('Fallo de prueba');
    expect(reg.mensajes().at(-1)!.texto).toContain('[fallo]');
    quitar();
    ventana.dispatchEvent(eventoError(new Error('otro'), 'otro'));
    expect(fallos).toHaveLength(1);
  });

  it('promesas rechazadas y pérdida de WebGL', () => {
    const ventana = new EventTarget();
    const lienzo = new EventTarget();
    const fallos: { tipo: string }[] = [];
    const recuperado = vi.fn();
    instalarCaptura({ ventana, lienzo, registro: new RegistroCircular(), alFallar: (f) => fallos.push(f), alRecuperarDibujo: recuperado });
    ventana.dispatchEvent(eventoRechazo('sin red'));
    lienzo.dispatchEvent(new Event('webglcontextlost'));
    lienzo.dispatchEvent(new Event('webglcontextrestored'));
    expect(fallos.map((f) => f.tipo)).toEqual(['promesa', 'webgl']);
    expect(recuperado).toHaveBeenCalledOnce();
  });

  it('el ruido del navegador no abre la placa', () => {
    expect(esRuido('ResizeObserver loop completed with undelivered notifications.', false)).toBe(true);
    expect(esRuido('Script error.', false)).toBe(true);
    expect(esRuido('Script error.', true)).toBe(false);
    const ventana = new EventTarget();
    const alFallar = vi.fn();
    instalarCaptura({ ventana, registro: new RegistroCircular(), alFallar });
    ventana.dispatchEvent(eventoError(null, 'Script error.'));
    expect(alFallar).not.toHaveBeenCalled();
    expect(falloDeValor('promesa', { codigo: 3 }).mensaje).toBe('{"codigo":3}');
  });
});

describe('vigía: guardar antes de avisar, una placa a la vez', () => {
  function armar(guardar: () => string = () => 'tu vehículo quedó guardado') {
    const orden: string[] = [];
    const avisos: AvisoFallo[] = [];
    let cerrar: () => void = () => {};
    const g = vi.fn(() => {
      orden.push('guardar');
      return guardar();
    });
    const v = crearVigia({
      guardar: g,
      mostrar: (a, c) => {
        orden.push('mostrar');
        avisos.push(a);
        cerrar = c;
      },
      datos: DATOS,
      registro: new RegistroCircular(),
    });
    return { v, orden, avisos, g, seguir: () => cerrar() };
  }

  it('un error lanzado a propósito muestra la placa, después de guardar, con el informe', () => {
    const ventana = new EventTarget();
    const { v, orden, avisos } = armar();
    instalarCaptura({ ventana, registro: new RegistroCircular(), alFallar: v.alFallar });
    ventana.dispatchEvent(eventoError(new Error('Fallo de prueba'), 'Fallo de prueba'));
    expect(v.abierta).toBe(true);
    expect(orden).toEqual(['guardar', 'mostrar']);
    expect(avisos[0]!.informe).toContain('Fallo de prueba');
    expect(avisos[0]!.informe).toContain('Vehículo: tu vehículo quedó guardado');
  });

  it('mientras está abierta no se abre otra; tras «Seguir», el mismo fallo no la reabre y uno nuevo sí', () => {
    const { v, avisos, g, seguir } = armar();
    v.alFallar({ tipo: 'error', mensaje: 'A' });
    v.alFallar({ tipo: 'error', mensaje: 'B' });
    expect(avisos).toHaveLength(1);
    seguir();
    expect(v.abierta).toBe(false);
    v.alFallar({ tipo: 'error', mensaje: 'A' });
    expect(avisos).toHaveLength(1);
    v.alFallar({ tipo: 'error', mensaje: 'B' });
    expect(avisos).toHaveLength(2);
    expect(g).toHaveBeenCalledTimes(2);
    expect(v.vecesMostrada).toBe(2);
  });

  it('si guardar falla, la placa sale igual y lo dice', () => {
    const { v, avisos } = armar(() => {
      throw new Error('QuotaExceededError');
    });
    v.alFallar({ tipo: 'webgl', mensaje: 'perdido' });
    expect(avisos[0]!.guardado).toContain('no se pudo guardar');
  });
});
