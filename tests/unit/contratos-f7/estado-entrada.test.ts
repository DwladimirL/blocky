// BL-T7-CONTRATOS: estado de las capas, túnel de viento, aviso de aproximación y acciones abstractas (aditivas) de F7.
import { describe, expect, it } from 'vitest';
import { accionesVacias, BOTONES, botonesSueltos } from '../../../src/contratos/entrada';
import type { FuerzaPieza } from '../../../src/contratos/fisica';
import {
  alternarCapa,
  AVISO_APROXIMACION,
  BOTON_CAPA,
  CAPAS_VISTA,
  cambiarViento,
  erroresEstadoVistas,
  esFuerzaAerodinamica,
  estadoVistasInicial,
  PASO_VIENTO_KMH,
  RANGO_VIENTO_KMH,
  TECLAS_VISTAS,
  VIENTO_POR_DEFECTO_KMH,
} from '../../../src/contratos/vistas';
import { VISTAS_PRUEBA_EJEMPLO, VISTAS_TALLER_EJEMPLO } from '../../../src/contratos/ejemplos';

const NUEVOS = ['alternarCapaEsfuerzo', 'alternarCapaAire', 'alternarCapaFlujo', 'vientoSubir', 'vientoBajar'] as const;
/** Lo último de F6: los botones nuevos van después y nada de antes se mueve. */
const ULTIMOS_F6 = ['bancoPausa', 'bancoAtras15', 'bancoAdelante15'];
/** Las teclas (`KeyboardEvent.code`) que usaba `src/entrada/entrada.ts` al abrir F7 (develop 54205cb), en el taller o en el manejo. */
const TECLAS_F6 = [
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyR', 'KeyI', 'KeyK', 'KeyE', 'KeyQ', 'KeyC', 'KeyM', 'KeyP',
  'BracketLeft', 'BracketRight', 'Enter', 'NumpadEnter', 'Delete', 'Backspace', 'KeyX', 'KeyY', 'KeyZ', 'KeyF', 'Home', 'KeyV',
  ...Array.from({ length: 10 }, (_, n) => `Digit${n}`), ...Array.from({ length: 10 }, (_, n) => `Numpad${n}`),
];

describe('estado de las capas (Wlady 1a y 2a)', () => {
  it('los ejemplos pasan su validador', () => {
    expect(erroresEstadoVistas(VISTAS_TALLER_EJEMPLO)).toEqual([]);
    expect(erroresEstadoVistas(VISTAS_PRUEBA_EJEMPLO)).toEqual([]);
  });

  it('arranca todo apagado; el túnel solo existe en el taller, a la velocidad por defecto', () => {
    expect(estadoVistasInicial('taller')).toEqual({ encendidas: [], vientoKmh: VIENTO_POR_DEFECTO_KMH, origen: 'taller' });
    expect(estadoVistasInicial('prueba')).toEqual({ encendidas: [], origen: 'prueba' });
    expect(erroresEstadoVistas(estadoVistasInicial('taller'))).toEqual([]);
    expect(erroresEstadoVistas(estadoVistasInicial('prueba'))).toEqual([]);
  });

  it('cada capa se enciende y se apaga por separado, sin tocar las otras', () => {
    let e = estadoVistasInicial('prueba');
    for (const c of CAPAS_VISTA) e = alternarCapa(e, c);
    expect([...e.encendidas].sort()).toEqual([...CAPAS_VISTA].sort());
    e = alternarCapa(e, 'aire');
    expect(e.encendidas).toEqual(['esfuerzo', 'flujo']);
    e = alternarCapa(alternarCapa(e, 'esfuerzo'), 'flujo');
    expect(e.encendidas).toEqual([]);
  });

  it('el túnel sube y baja de a PASO_VIENTO_KMH, recortado al rango; en la prueba no hay túnel', () => {
    const t = estadoVistasInicial('taller');
    expect(cambiarViento(t, 1).vientoKmh).toBe(VIENTO_POR_DEFECTO_KMH + PASO_VIENTO_KMH);
    expect(cambiarViento(t, -1000).vientoKmh).toBe(RANGO_VIENTO_KMH[0]);
    expect(cambiarViento(t, 1000).vientoKmh).toBe(RANGO_VIENTO_KMH[1]);
    expect(cambiarViento(estadoVistasInicial('prueba'), 3)).toEqual(estadoVistasInicial('prueba'));
    expect(RANGO_VIENTO_KMH[0]).toBeLessThanOrEqual(VIENTO_POR_DEFECTO_KMH);
    expect(VIENTO_POR_DEFECTO_KMH).toBeLessThanOrEqual(RANGO_VIENTO_KMH[1]);
  });

  it('el validador marca capas repetidas o desconocidas, un túnel fuera de rango y un túnel en la prueba', () => {
    expect(erroresEstadoVistas({ encendidas: ['aire', 'aire'], origen: 'prueba' })).toHaveLength(1);
    expect(erroresEstadoVistas({ encendidas: ['humo' as never], origen: 'prueba' })).toHaveLength(1);
    expect(erroresEstadoVistas({ encendidas: [], vientoKmh: 900, origen: 'taller' })).toHaveLength(1);
    expect(erroresEstadoVistas({ encendidas: [], origen: 'taller' })).toHaveLength(1);
    expect(erroresEstadoVistas({ encendidas: [], vientoKmh: 50, origen: 'prueba' })).toHaveLength(1);
  });
});

describe('aviso de aproximación (D-41)', () => {
  it('cada capa tiene su texto corto y dice que es una aproximación, no una simulación', () => {
    for (const c of CAPAS_VISTA) {
      expect(AVISO_APROXIMACION[c]).toMatch(/^Aproximación/);
      expect(AVISO_APROXIMACION[c]).toMatch(/no una simulación/);
      expect(AVISO_APROXIMACION[c].length).toBeLessThan(140);
    }
  });
});

describe('entrada: acciones abstractas de F7 (aditivas)', () => {
  it('BOTONES suma las cinco acciones al final y no mueve ninguna de antes', () => {
    const i = BOTONES.indexOf('bancoAdelante15');
    expect(BOTONES.slice(i - 2, i + 1)).toEqual(ULTIMOS_F6);
    expect(BOTONES.slice(i + 1, i + 1 + NUEVOS.length)).toEqual([...NUEVOS]);
    expect(Object.keys(botonesSueltos())).toHaveLength(BOTONES.length);
    const a = accionesVacias({ modo: 'taller', vehiculo: 'tierra' });
    for (const b of NUEVOS) expect(a.botones[b]).toBe(false);
  });

  it('cada capa tiene su botón y cada botón de F7 su tecla propuesta, sin chocar con las de F6 ni entre sí', () => {
    expect(Object.values(BOTON_CAPA).sort()).toEqual(['alternarCapaAire', 'alternarCapaEsfuerzo', 'alternarCapaFlujo']);
    const teclas = Object.values(TECLAS_VISTAS).flat();
    expect(Object.keys(TECLAS_VISTAS).sort()).toEqual([...NUEVOS].sort());
    expect(new Set(teclas).size).toBe(teclas.length);
    for (const t of teclas) expect(TECLAS_F6).not.toContain(t);
  });
});

describe('fisica: tipo sustentacion (aditivo)', () => {
  it('una fuerza de sustentación es una fuerza de aire; las de rueda y el empuje no', () => {
    const f = (tipo?: FuerzaPieza['tipo']): Pick<FuerzaPieza, 'tipo'> => ({ tipo });
    expect(esFuerzaAerodinamica(f('sustentacion'))).toBe(true);
    expect(esFuerzaAerodinamica(f('arrastre'))).toBe(true);
    expect(esFuerzaAerodinamica(f())).toBe(true);
    for (const t of ['suspension', 'traccion', 'freno', 'lateral', 'empuje'] as const) expect(esFuerzaAerodinamica(f(t))).toBe(false);
  });
});
