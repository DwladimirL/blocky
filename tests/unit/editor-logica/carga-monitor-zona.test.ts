// BL-T5-EDITOR: los avisos E3 y E4 del actuador, el resumen del monitor y la reserva de la zona libre con el editor y el monitor abiertos.
import { describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../../src/catalogo';
import { ESTADO_LOGICA_CONFLICTO_EJEMPLO, ESTADO_LOGICA_EJEMPLO, PUERTA_EJEMPLO, VEHICULO_CON_LOGICA_EJEMPLO } from '../../../src/contratos/ejemplos';
import { nombresDePiezas } from '../../../src/contratos/nombres';
import { avisoDeActuador, estimarCargaActuador, faltaFuerza } from '../../../src/editor/carga-actuador';
import { resumenMonitor, textoPlacaLogica, type ContextoMonitor } from '../../../src/ui/logica/monitor-modelo';
import { reservaDe, SIN_RESERVA, type EntradaReserva } from '../../../src/ui/zona-libre';

const def = cargarCatalogo().obtener;

describe('avisos del actuador (E3, E4)', () => {
  it('con cable y sin carga que levantar, no hay aviso', () => {
    expect(avisoDeActuador(PUERTA_EJEMPLO, def, 'a1')).toBeNull();
  });
  it('E4: sin cable a una fuente dice «Sin energía» y manda sobre E3', () => {
    const g = structuredClone(PUERTA_EJEMPLO);
    g.cables = g.cables.filter((c) => c.hasta !== 'a1');
    const a = avisoDeActuador(g, def, 'a1');
    expect(a?.clase).toBe('sin-energia');
    expect(a?.titulo).toBe('Sin energía: cablea una batería.');
  });
  it('E3: con un eje horizontal y un bloque de acero pide más de lo que da, con «≈» y sin simular', () => {
    const g = structuredClone(PUERTA_EJEMPLO);
    g.piezas.find((p) => p.uid === 'a1')!.rotacion = [0, 0, -90];
    g.piezas.find((p) => p.uid === 'b7')!.material = 'acero';
    const c = estimarCargaActuador(g, def, 'a1')!;
    expect(faltaFuerza(c)).toBe(true);
    expect(c.pedido).toBeGreaterThan(c.maximo);
    const a = avisoDeActuador(g, def, 'a1')!;
    expect(a.clase).toBe('falta-fuerza');
    expect(a.titulo).toMatch(/^Falta fuerza: necesitas ≈ .* N·m, tienes 200 N·m\. Se queda donde llega\.$/);
    expect(a.detalle).toContain('sin simular');
  });
  it('una pieza que no es actuador no tiene aviso', () => {
    expect(avisoDeActuador(PUERTA_EJEMPLO, def, 'b7')).toBeNull();
  });
});

describe('resumen del monitor', () => {
  const g = VEHICULO_CON_LOGICA_EJEMPLO;
  const nombres = nombresDePiezas(g, def);
  const ctx: ContextoMonitor = { nombre: (u) => nombres.get(u), unidad: () => '°', grupo: () => 2 };

  it('antes del primer paso: «Lógica — de 2» (nunca 0) y el modo de arranque', () => {
    const r = resumenMonitor(g.logica!, null, ctx);
    expect(r.total).toBe(2);
    expect(r.modo).toBe('normal');
    expect(textoPlacaLogica(r, false)).toBe('Lógica — de 2');
  });
  it('a 201 km/h en modo normal: la regla de velocidad está encendida con su lectura y unidad', () => {
    const r = resumenMonitor(g.logica!, ESTADO_LOGICA_EJEMPLO, ctx);
    expect(r.encendidas).toBe(1);
    expect(r.filas[0]!.encendida).toBe(false);
    expect(r.filas[1]!.encendida).toBe(true);
    expect(r.filas[1]!.lecturas).toEqual(['velocidad 201 km/h']);
    expect(r.avisoManda).toBeNull();
    expect(textoPlacaLogica(r, true)).toBe('Lógica 1 de 2');
  });
  it('dos reglas sobre la misma pieza: una gana, la otra «pierde con la 2»', () => {
    const r = resumenMonitor(g.logica!, ESTADO_LOGICA_CONFLICTO_EJEMPLO, ctx);
    expect(r.filas.map((f) => f.etiqueta)).toEqual(['pierde con la 2', 'gana']);
    expect(r.filas[1]!.gana).toBe(true);
    expect(r.pie).toContain('manda la regla 2');
  });
  it('«la regla manda»: cuando la acción directa pierde, nombra la tecla', () => {
    const e = { ...ESTADO_LOGICA_CONFLICTO_EJEMPLO, mandos: [{ pieza: 'a1', gana: 'frena', pierde: 'directa' }] };
    const r = resumenMonitor(g.logica!, e, ctx);
    expect(r.avisoManda).toBe(`La regla 2 manda en «${nombres.get('a1')}»: la tecla 2 no la mueve ahora.`);
  });
  it('lógica cortada: el aviso dice el tope y cuánto se evaluó', () => {
    const r = resumenMonitor(g.logica!, { ...ESTADO_LOGICA_EJEMPLO, cortada: true, bloquesEvaluados: 512 }, ctx);
    expect(r.avisoCorte).toBe('Lógica cortada en este paso: pasó el tope de 512 bloques (512 de 512). El vehículo sigue; simplifica las reglas.');
  });
  it('un sensor sin dato sale «—» con su motivo, nunca 0', () => {
    const e = { ...ESTADO_LOGICA_EJEMPLO, lecturas: [{ bloque: 'veloz', valor: null, unidad: 'km/h' as const, motivo: 'sin telemetría' }] };
    expect(resumenMonitor(g.logica!, e, ctx).filas[1]!.lecturas).toEqual(['velocidad — (sin telemetría)']);
  });
  it('sin lógica no hay nada que mostrar', () => {
    expect(resumenMonitor(null, null, ctx).total).toBe(0);
  });
});

describe('zona libre con el editor y el monitor', () => {
  const base = (c: EntradaReserva['clase'], ancho: number, alto: number): EntradaReserva => ({ clase: c, modo: 'taller', ancho, alto, barra: { izquierda: 0, arriba: 0, derecha: ancho, abajo: 52 }, paleta: null, hojas: null, stats: null, lateral: null });
  it('A, M y CH: la columna del editor se reserva a la derecha', () => {
    for (const [c, w, h, ancho] of [['A', 1280, 800, 400], ['M', 810, 1080, 400], ['CH', 844, 390, 440]] as const) {
      const r = reservaDe({ ...base(c, w, h), editor: { izquierda: w - ancho, arriba: 52, derecha: w, abajo: h } });
      expect(r.derecha).toBe(ancho);
    }
  });
  it('CV: el editor a pantalla entera no reserva; la franja de elegir pieza reserva su alto abajo', () => {
    expect(reservaDe({ ...base('CV', 390, 844), editor: { izquierda: 0, arriba: 0, derecha: 390, abajo: 844 } }).abajo).toBe(0);
    expect(reservaDe({ ...base('CV', 390, 844), editor: { izquierda: 0, arriba: 760, derecha: 390, abajo: 844 } }).abajo).toBe(84);
  });
  it('sin editor ni monitor, nada cambia', () => {
    expect(reservaDe({ ...base('A', 1280, 800), editor: null })).toEqual(reservaDe(base('A', 1280, 800)));
  });
  it('en la prueba, el monitor abierto reserva su sitio: abajo del HUD en CV, a la derecha en las demás', () => {
    const p = (c: EntradaReserva['clase'], w: number, h: number): EntradaReserva => ({ ...base(c, w, h), modo: 'manejo' });
    expect(reservaDe(p('CV', 390, 844))).toEqual(SIN_RESERVA);
    expect(reservaDe({ ...p('CV', 390, 844), monitor: { izquierda: 8, arriba: 300, derecha: 300, abajo: 520 } }).arriba).toBe(520);
    expect(reservaDe({ ...p('A', 1280, 800), monitor: { izquierda: 900, arriba: 200, derecha: 1270, abajo: 440 } }).derecha).toBe(380);
  });
});
