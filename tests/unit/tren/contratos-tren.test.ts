// Contratos del bloque: `capacidad-carga` (avisos y límites de la telemetría), las piezas nuevas del catálogo y el motor en CATALOGO_BASE.
import { describe, expect, it } from 'vitest';
import { CATALOGO_BASE, cargarCatalogo, PIEZA_MOTOR_CILINDROS, PIEZA_CAJA_CAMBIOS, PIEZA_EJE, PIEZAS_TRANSMISION, crearCajaFija } from '../../../src/catalogo';
import { erroresDePieza, MAX_STATS_POR_PIEZA, validarCatalogo } from '../../../src/contratos/catalogo';
import type { AvisoFisica, Telemetria } from '../../../src/contratos/fisica';
import { TELEMETRIA_EJEMPLO } from '../../../src/contratos/ejemplos';
import { controlesPorDefecto, puedeManejarse } from '../../../src/manejo/ordenes';
import { camionDeReferencia } from '../../../src/mundo/camion-referencia';

describe('capacidad-carga: avisos y límites en la telemetría', () => {
  it('AvisoFisica suma «motor-ahogado» y «rueda-patina»; Telemetria suma `limites` con exactamente esos nombres', () => {
    const avisos: AvisoFisica[] = ['reaparicion-explosion', 'reaparicion-borde', 'paso-lento', 'motor-ahogado', 'rueda-patina'];
    expect(avisos).toHaveLength(5);
    const t: Telemetria = {
      ...TELEMETRIA_EJEMPLO,
      limites: [
        { uid: 'eje-tras', tipo: 'motor-ahogado', pedidoNm: 500, capacidadNm: 100 },
        { uid: 'r1', tipo: 'rueda-patina', pedidoNm: 300, capacidadNm: 120 },
      ],
    };
    expect(Object.keys(t.limites![0]!).sort()).toEqual(['capacidadNm', 'pedidoNm', 'tipo', 'uid']);
    // Sigue siendo opcional: la telemetría de siempre no la trae.
    expect(TELEMETRIA_EJEMPLO.limites).toBeUndefined();
  });
});

describe('piezas del tren motriz en el catálogo (D-30)', () => {
  it('el motor de cilindros, el eje y la caja entran a CATALOGO_BASE y el catálogo sigue siendo válido', () => {
    const ids = CATALOGO_BASE.piezas.map((p) => p.id);
    expect(ids).toEqual(expect.arrayContaining([PIEZA_MOTOR_CILINDROS.id, 'eje-transmision', 'caja-cambios', 'tanque-combustible']));
    expect(validarCatalogo(CATALOGO_BASE).ok).toBe(true);
    expect(cargarCatalogo().obtener('caja-cambios')).toBeDefined();
  });

  it('cada pieza nueva declara masa, puntos de unión y como mucho 3 stats, cada uno con unidad', () => {
    for (const p of [PIEZA_MOTOR_CILINDROS, ...PIEZAS_TRANSMISION]) {
      expect(erroresDePieza(p), p.id).toEqual([]);
      expect(p.masa.modo === 'fija' ? p.masa.kg : p.masa.densidadKgM3).toBeGreaterThan(0);
      expect(p.puntosUnion.length).toBeGreaterThan(0);
      expect(p.stats.length).toBeLessThanOrEqual(MAX_STATS_POR_PIEZA);
      for (const s of p.stats) expect(s.unidad.trim(), `${p.id}.${s.clave}`).not.toBe('');
    }
  });

  it('la caja y el eje declaran su relación; una relación no positiva o un punto que no existe se rechaza con el id', () => {
    expect(PIEZA_EJE.transmision!.relacion).toBe(1);
    expect(PIEZA_CAJA_CAMBIOS.transmision).toMatchObject({ relacion: 3, entrada: 'entrada', salida: 'salida' });
    expect(erroresDePieza(crearCajaFija('mala', 'Mala', 0)).join()).toMatch(/relación/);
    expect(erroresDePieza({ ...PIEZA_CAJA_CAMBIOS, transmision: { relacion: 2, entrada: 'no-existe' } }).join()).toMatch(/no existe/);
    expect(erroresDePieza({ ...PIEZA_EJE, transmision: undefined }).join()).toMatch(/transmisión/);
    const r = validarCatalogo({ ...CATALOGO_BASE, piezas: [...CATALOGO_BASE.piezas, crearCajaFija('mala', 'Mala', -1)] });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errores.map((e) => e.piezaId)).toEqual(['mala']);
  });

  it('el motor de cilindros recibe su orden de acelerar por defecto y cuenta como pieza motriz para entrar al modo manejo', () => {
    expect(controlesPorDefecto('motor-cilindros')).toEqual(['acelerar']);
    const def = cargarCatalogo().obtener;
    expect(puedeManejarse(camionDeReferencia(), def)).toEqual({ ok: true });
  });

  it('el motor se une a un eje, una caja o una rueda por su salida, con unión fija o bisagra', () => {
    for (const id of ['z+', 'z-', 'x+', 'x-']) expect(PIEZA_MOTOR_CILINDROS.puntosUnion.find((p) => p.id === id)!.tipos).toContain('bisagra');
    expect(PIEZA_EJE.puntosUnion.find((p) => p.id === 'x+')!.tipos).toEqual(['fija', 'bisagra']);
  });
});
