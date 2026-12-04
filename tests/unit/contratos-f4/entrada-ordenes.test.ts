// BL-T4-CONTRATOS: los botones de grupo y de cámara (contrato `entrada`) y la orden de actuador (contrato `ordenes`), todo aditivo.
import { describe, expect, it } from 'vitest';
import { accionesVacias, BOTONES, BOTONES_GRUPO, botonesSueltos } from '../../../src/contratos/entrada';
import type { OrdenPieza, TipoOrden } from '../../../src/contratos/ordenes';
import { ORDENES_ACTUADOR_EJEMPLO, PULSAR_GRUPO_1 } from '../../../src/contratos/ejemplos';

const DE_ANTES = ['frenar', 'colocar', 'quitar', 'rotar', 'rotarX', 'rotarY', 'rotarZ', 'deshacer', 'rehacer', 'siguientePunto', 'anteriorPunto', 'reiniciar'];

describe('contrato entrada (F4)', () => {
  it('BOTONES suma grupo1 a grupo9 y camaraSiguiente sin mover ni quitar los de antes', () => {
    expect(BOTONES.slice(0, DE_ANTES.length)).toEqual(DE_ANTES);
    // F5 (BL-T5-CONTRATOS) añade `modoSiguiente` al final: lo de F4 sigue en su sitio y en su orden.
    expect(BOTONES.slice(DE_ANTES.length, DE_ANTES.length + 10)).toEqual(['grupo1', 'grupo2', 'grupo3', 'grupo4', 'grupo5', 'grupo6', 'grupo7', 'grupo8', 'grupo9', 'camaraSiguiente']);
    expect(BOTONES_GRUPO.map((b, i) => [b, i + 1])).toEqual(Array.from({ length: 9 }, (_, i) => [`grupo${i + 1}`, i + 1]));
  });

  it('las acciones vacías traen los botones nuevos sueltos, y el ejemplo pulsa el grupo 1', () => {
    const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
    for (const b of [...BOTONES_GRUPO, 'camaraSiguiente'] as const) {
      expect(a.botones[b]).toBe(false);
      expect(a.pulsados[b]).toBe(false);
    }
    expect(Object.keys(botonesSueltos())).toHaveLength(BOTONES.length);
    expect(PULSAR_GRUPO_1.pulsados.grupo1).toBe(true);
    expect(PULSAR_GRUPO_1.pulsados.grupo2).toBe(false);
  });
});

describe('contrato ordenes (F4)', () => {
  it('TipoOrden suma actuador y OrdenPieza lleva un objetivo opcional', () => {
    const tipo: TipoOrden = 'actuador';
    const o: OrdenPieza = ORDENES_ACTUADOR_EJEMPLO.ordenes[0]!;
    expect(o.tipo).toBe(tipo);
    expect(o.objetivo).toBe(90);
    expect(ORDENES_ACTUADOR_EJEMPLO.demandaTotalW).toBe(o.demandaW);
    // Una orden de antes, sin objetivo, sigue siendo válida.
    const vieja: OrdenPieza = { pieza: 'm1', tipo: 'acelerar', intensidad: 1, demandaW: 8000 };
    expect(vieja.objetivo).toBeUndefined();
  });
});
