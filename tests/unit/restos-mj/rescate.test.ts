// BL-VR-10 (pedido de BL-MJ-7): la copia de rescate de la placa «Algo falló» se ofrece al abrir solo cuando es más nueva que lo autoguardado
// y trae otro vehículo; rota, vieja o ausente, no. La hoja de recuperar suma «Recuperar el vehículo de antes del fallo» con la hora.
import { describe, expect, it } from 'vitest';
import { CARRO_EJEMPLO, PUERTA_EJEMPLO } from '../../../src/contratos/ejemplos';
import { grafoVacio, type GrafoVehiculo } from '../../../src/contratos/vehiculo';
import {
  CLAVE_RESCATE,
  hayQueOfrecerRescate,
  leerRescate,
  RANURA_AUTOGUARDADO,
  textoRescate,
  type Autoguardado,
} from '../../../src/planos/autoguardado';
import { serializarGrafo, leerGrafo } from '../../../src/vehiculo/serializacion';
import { htmlHojaRecuperar, textoHora } from '../../../src/ui/recuperar';

const ANTES = '2026-12-18T20:00:00.000Z';
const DESPUES = '2026-12-18T20:05:00.000Z';
const inicio: GrafoVehiculo = grafoVacio();
const auto = (g: GrafoVehiculo, guardado: string): Autoguardado => ({ id: RANURA_AUTOGUARDADO, guardado, vehiculo: serializarGrafo(g), piezas: g.piezas.length });
const rescate = (g: GrafoVehiculo, guardado: string) => leerRescate(textoRescate(g, guardado));

describe('copia de rescate: leer', () => {
  it('la clave es la que escribe la placa', () => {
    expect(CLAVE_RESCATE).toBe('blocky:rescate');
  });

  it('con un kit a medio armar guarda también su referencia, fuera del vehículo (F18, D-160)', () => {
    const r = leerRescate(textoRescate(PUERTA_EJEMPLO, DESPUES, CARRO_EJEMPLO));
    expect(r).toMatchObject({ armando: serializarGrafo(CARRO_EJEMPLO), vehiculo: serializarGrafo(PUERTA_EJEMPLO) });
    expect((r as { vehiculo: object }).vehiculo).not.toHaveProperty('armando');
  });

  it('lee el vehículo y la hora; el texto lo abre leerGrafo tal cual (como un plano)', () => {
    const texto = textoRescate(CARRO_EJEMPLO, DESPUES);
    const r = leerRescate(texto);
    expect(r).not.toBe('rota');
    expect(r).not.toBeNull();
    if (!r || r === 'rota') return;
    expect(r.guardado).toBe(DESPUES);
    expect(r.piezas).toBe(CARRO_EJEMPLO.piezas.length);
    expect(r.vehiculo).toEqual(serializarGrafo(CARRO_EJEMPLO));
    const g = leerGrafo(texto, () => true);
    expect(g.ok).toBe(true);
    if (g.ok) expect(g.grafo.piezas.length).toBe(CARRO_EJEMPLO.piezas.length);
  });

  it('ausente: null', () => {
    expect(leerRescate(null)).toBeNull();
    expect(leerRescate(undefined)).toBeNull();
    expect(leerRescate('')).toBeNull();
  });

  it('rota: no es JSON, no es un vehículo, sin hora (copia de antes de BL-VR-10) o con hora inválida', () => {
    expect(leerRescate('{no es json')).toBe('rota');
    expect(leerRescate('42')).toBe('rota');
    expect(leerRescate(JSON.stringify({ guardado: DESPUES, formato: 'otra.cosa', grafo: { piezas: [] } }))).toBe('rota');
    expect(leerRescate(JSON.stringify({ guardado: DESPUES, formato: 'blocky.vehiculo', grafo: {} }))).toBe('rota');
    expect(leerRescate(JSON.stringify(serializarGrafo(CARRO_EJEMPLO)))).toBe('rota');
    expect(leerRescate(textoRescate(CARRO_EJEMPLO, 'ayer'))).toBe('rota');
  });
});

describe('copia de rescate: cuándo se ofrece', () => {
  it('más nueva que lo autoguardado y con otro vehículo: sí', () => {
    expect(hayQueOfrecerRescate(rescate(CARRO_EJEMPLO, DESPUES), auto(PUERTA_EJEMPLO, ANTES), inicio)).toBe(true);
  });

  it('sin autoguardado: sí (es lo único que hay)', () => {
    expect(hayQueOfrecerRescate(rescate(CARRO_EJEMPLO, DESPUES), undefined, inicio)).toBe(true);
  });

  it('más vieja que lo autoguardado: no', () => {
    expect(hayQueOfrecerRescate(rescate(CARRO_EJEMPLO, ANTES), auto(PUERTA_EJEMPLO, DESPUES), inicio)).toBe(false);
  });

  it('de la misma hora: no (no es más nueva)', () => {
    expect(hayQueOfrecerRescate(rescate(CARRO_EJEMPLO, ANTES), auto(PUERTA_EJEMPLO, ANTES), inicio)).toBe(false);
  });

  it('más nueva pero con el mismo vehículo que lo autoguardado: no («Seguir» da lo mismo)', () => {
    expect(hayQueOfrecerRescate(rescate(CARRO_EJEMPLO, DESPUES), auto(CARRO_EJEMPLO, ANTES), inicio)).toBe(false);
  });

  it('igual al vehículo de inicio o sin piezas: no', () => {
    expect(hayQueOfrecerRescate(rescate(CARRO_EJEMPLO, DESPUES), undefined, CARRO_EJEMPLO)).toBe(false);
    expect(hayQueOfrecerRescate(rescate(grafoVacio(), DESPUES), undefined, CARRO_EJEMPLO)).toBe(false);
  });

  it('ausente o rota: no', () => {
    expect(hayQueOfrecerRescate(null, auto(PUERTA_EJEMPLO, ANTES), inicio)).toBe(false);
    expect(hayQueOfrecerRescate('rota', undefined, inicio)).toBe(false);
  });
});

describe('hoja de recuperar con rescate', () => {
  const ahora = new Date('2026-12-18T20:06:00.000Z');
  const botones = (html: string) => [...html.matchAll(/data-accion="([^"]+)"/g)].map((m) => m[1]);

  it('sin rescate: «Seguir» (primario) y «Empezar de cero», como en BL-MJ-2', () => {
    const html = htmlHojaRecuperar({ piezas: 3, guardado: ANTES }, ahora);
    expect(botones(html)).toEqual(['recuperar-seguir', 'recuperar-cero']);
    expect(html).toContain('bl-boton--primario" data-accion="recuperar-seguir"');
    expect(html).not.toContain('fallo');
  });

  it('con rescate: «Recuperar el vehículo de antes del fallo (hora)» primero y primario, además de «Seguir» y «Empezar de cero»', () => {
    const html = htmlHojaRecuperar({ piezas: 3, guardado: ANTES, rescate: { piezas: 7, guardado: DESPUES } }, ahora);
    expect(botones(html)).toEqual(['recuperar-rescate', 'recuperar-seguir', 'recuperar-cero']);
    expect(html).toContain(`Recuperar el vehículo de antes del fallo (${textoHora(DESPUES)})`);
    expect(html).toContain('bl-boton--primario" data-accion="recuperar-rescate"');
    expect(html).not.toContain('bl-boton--primario" data-accion="recuperar-seguir"');
    expect(html).toContain('7 piezas');
    expect(html).toContain('hace 1 min');
  });

  it('solo rescate (sin autoguardado que ofrecer): sin «Seguir»', () => {
    const html = htmlHojaRecuperar({ piezas: 0, guardado: '', seguir: false, rescate: { piezas: 7, guardado: DESPUES, nombre: 'Mi <carro>' } }, ahora);
    expect(botones(html)).toEqual(['recuperar-rescate', 'recuperar-cero']);
    expect(html).toContain('«Mi &lt;carro&gt;»');
  });

  it('la hora es la del reloj (HH:MM) y una fecha rota no rompe', () => {
    expect(textoHora(DESPUES)).toMatch(/^\d\d:\d\d$/);
    expect(textoHora('ayer')).toBe('sin hora');
  });
});
