// BL-T5-CONTRATOS: los cambios aditivos de `entrada`, `ordenes` y `fisica`, y las firmas del lenguaje (D-37, D-38).
import { describe, expect, it } from 'vitest';
import { accionesVacias, BOTONES, botonesSueltos } from '../../../src/contratos/entrada';
import type { OrdenPieza } from '../../../src/contratos/ordenes';
import type { Telemetria } from '../../../src/contratos/fisica';
import type { BloquesATexto, ErrorTexto, LecturaEstado, ResultadoTexto, TextoABloques } from '../../../src/contratos/logica';
import { ESTADO_LOGICA_CONFLICTO_EJEMPLO, ESTADO_LOGICA_EJEMPLO, LOGICA_DOS_MODOS_EJEMPLO, ORDENES_EJEMPLO, TELEMETRIA_EJEMPLO, TELEMETRIA_SENSORES_EJEMPLO, VEHICULO_CON_ALETA_EJEMPLO } from '../../../src/contratos/ejemplos';
import { TOPE_BLOQUES_POR_PASO } from '../../../src/contratos/logica';

const DE_F4 = [
  'frenar', 'colocar', 'quitar', 'rotar', 'rotarX', 'rotarY', 'rotarZ', 'deshacer', 'rehacer', 'siguientePunto', 'anteriorPunto', 'reiniciar',
  'grupo1', 'grupo2', 'grupo3', 'grupo4', 'grupo5', 'grupo6', 'grupo7', 'grupo8', 'grupo9', 'camaraSiguiente',
];

describe('contrato entrada (F5)', () => {
  it('BOTONES suma modoSiguiente al final y no mueve ni quita ninguno de antes', () => {
    expect(BOTONES.slice(0, DE_F4.length)).toEqual(DE_F4);
    // BL-VR-4 sumó después los botones de la cámara del taller, copiar y pegar y el frente: también al final, sin mover modoSiguiente.
    expect(BOTONES.slice(DE_F4.length, DE_F4.length + 1)).toEqual(['modoSiguiente']);
    expect(BOTONES.slice(0, DE_F4.length)).toEqual(DE_F4);
  });

  it('las acciones vacías traen modoSiguiente suelto, y sin pulsar', () => {
    const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
    expect(a.botones.modoSiguiente).toBe(false);
    expect(a.pulsados.modoSiguiente).toBe(false);
    expect(Object.keys(botonesSueltos())).toHaveLength(BOTONES.length);
    expect(BOTONES.length).toBeGreaterThanOrEqual(DE_F4.length + 1);
  });
});

describe('contrato ordenes (F5)', () => {
  it('OrdenPieza lleva un origen opcional: ausente es la acción directa y las órdenes de antes siguen válidas', () => {
    const vieja: OrdenPieza = { pieza: 'm1', tipo: 'acelerar', intensidad: 1, demandaW: 8000 };
    expect(vieja.origen).toBeUndefined();
    const deRegla: OrdenPieza = { ...vieja, origen: 'logica' };
    const directa: OrdenPieza = { ...vieja, origen: 'directa' };
    expect([deRegla.origen, directa.origen]).toEqual(['logica', 'directa']);
    for (const o of ORDENES_EJEMPLO.ordenes) expect(o.origen).toBeUndefined();
  });
});

describe('contrato fisica (F5)', () => {
  it('Telemetria suma rpmMotor y energiaFraccion, opcionales: la de antes sigue válida', () => {
    const vieja: Telemetria = TELEMETRIA_EJEMPLO;
    expect(vieja.rpmMotor).toBeUndefined();
    expect(vieja.energiaFraccion).toBeUndefined();
    expect(TELEMETRIA_SENSORES_EJEMPLO.rpmMotor).toBe(5400);
    expect(TELEMETRIA_SENSORES_EJEMPLO.energiaFraccion).toBeGreaterThanOrEqual(0);
    expect(TELEMETRIA_SENSORES_EJEMPLO.energiaFraccion).toBeLessThanOrEqual(1);
  });
});

describe('EstadoLogica', () => {
  const ids = new Set(LOGICA_DOS_MODOS_EJEMPLO.bloques.map((b) => b.id));

  it('lleva qué salida está activa, qué sensores la decidieron con su unidad, si se cortó y quién ganó a quién', () => {
    const e = ESTADO_LOGICA_EJEMPLO;
    expect(e.modo).toBe('normal');
    expect(e.salidas.filter((s) => s.activa).map((s) => s.bloque)).toEqual(['frena']);
    const decisora = e.lecturas.find((l) => l.bloque === e.salidas.find((s) => s.bloque === 'frena')!.decididaPor[0]);
    expect(decisora).toEqual({ bloque: 'veloz', valor: 201, unidad: 'km/h' });
    expect(e.cortada).toBe(false);
    expect(e.bloquesEvaluados).toBeLessThanOrEqual(TOPE_BLOQUES_POR_PASO);
    const c = ESTADO_LOGICA_CONFLICTO_EJEMPLO;
    expect(c.mandos).toEqual([{ pieza: 'a1', gana: 'frena', pierde: 'abre' }]);
  });

  it('los ejemplos de estado citan solo bloques y piezas que existen en su lógica y su vehículo', () => {
    const piezas = new Set(VEHICULO_CON_ALETA_EJEMPLO.piezas.map((p) => p.uid));
    for (const e of [ESTADO_LOGICA_EJEMPLO, ESTADO_LOGICA_CONFLICTO_EJEMPLO]) {
      for (const s of e.salidas) {
        expect(ids.has(s.bloque)).toBe(true);
        if (s.pieza) expect(piezas.has(s.pieza)).toBe(true);
        for (const d of s.decididaPor) expect(e.lecturas.some((l) => l.bloque === d)).toBe(true);
      }
      for (const m of e.mandos) {
        expect(piezas.has(m.pieza)).toBe(true);
        expect(ids.has(m.gana)).toBe(true);
        expect(ids.has(m.pierde) || m.pierde === 'directa').toBe(true);
      }
    }
  });

  it('una lectura sin dato lleva valor null y su motivo, nunca 0', () => {
    const sinMotor: LecturaEstado = { bloque: 'rpm', valor: null, unidad: 'rpm', motivo: 'este vehículo no tiene motor' };
    expect(sinMotor.valor).toBeNull();
    expect(sinMotor.motivo).toMatch(/motor/);
  });
});

describe('firmas del lenguaje (solo tipos; las implementa BL-T5-LENGUAJE)', () => {
  it('ErrorTexto, ResultadoTexto, TextoABloques y BloquesATexto se pueden implementar con estas formas', () => {
    const error: ErrorTexto = { linea: 2, columna: 5, mensaje: 'No existe la pieza «Aletta».', sugerencia: '¿Quisiste decir «Aleta»?' };
    const mal: ResultadoTexto = { ok: false, errores: [error] };
    const bien: ResultadoTexto = { ok: true, logica: LOGICA_DOS_MODOS_EJEMPLO };
    const aBloques: TextoABloques = (texto) => (texto.trim() === '' ? bien : mal);
    const aTexto: BloquesATexto = (logica) => `${logica.bloques.length} bloques`;
    expect(aBloques('', VEHICULO_CON_ALETA_EJEMPLO, () => undefined)).toEqual(bien);
    expect(aBloques('x', VEHICULO_CON_ALETA_EJEMPLO, () => undefined)).toEqual(mal);
    // `BloquesATexto` admite llamarse con dos argumentos (el contrato del encargo) o con el tercero opcional (`def`).
    expect(aTexto(LOGICA_DOS_MODOS_EJEMPLO, VEHICULO_CON_ALETA_EJEMPLO)).toBe('7 bloques');
    expect(aTexto(LOGICA_DOS_MODOS_EJEMPLO, VEHICULO_CON_ALETA_EJEMPLO, () => undefined)).toBe('7 bloques');
  });
});
