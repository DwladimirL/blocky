// BL-T8-CONTRATOS: el contrato de F8 es aditivo (D-33, D-57): un plano de F7 se lee igual, la vía se guarda aparte y hace ida y vuelta, y los botones del modo «Vía» van al final.
import { describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../../src/catalogo';
import { BOTONES, botonesSueltos } from '../../../src/contratos/entrada';
import { bancoBienFormado } from '../../../src/contratos/mundo';
import { FORMATO_VIA, leerVia, serializarVia, TECLAS_VIA, VERSION_VIA } from '../../../src/contratos/rieles';
import { VERSION_GRAFO } from '../../../src/contratos/vehiculo';
import { aTexto, leerGrafo } from '../../../src/vehiculo/serializacion';
import {
  AVION_EJEMPLO,
  CARRO_EJEMPLO_JSON,
  CARRO_ESFUERZO_EJEMPLO,
  ESCENARIO_EJEMPLO,
  ESCENARIO_VIA_EJEMPLO,
  OVALO_EJEMPLO,
  PLANO_EJEMPLO,
  PUERTA_EJEMPLO_JSON,
  RED_FLUJO_EJEMPLO,
  VEHICULO_MOTOR_Y_ESCAPE_JSON,
  VIA_LIBRE_EJEMPLO,
} from '../../../src/contratos/ejemplos';

describe('planos de F7 con el contrato de F8', () => {
  it('VERSION_GRAFO sigue en 1', () => {
    expect(VERSION_GRAFO).toBe(1);
  });

  it('los planos de F7 y de antes hacen ida y vuelta sin cambios, sin descartes ni migración', () => {
    for (const s of [VEHICULO_MOTOR_Y_ESCAPE_JSON, PUERTA_EJEMPLO_JSON, CARRO_EJEMPLO_JSON, PLANO_EJEMPLO.vehiculo]) {
      const r = leerGrafo(JSON.parse(JSON.stringify(s)), () => true);
      expect(r.ok).toBe(true);
      if (!r.ok) continue;
      expect(r.grafo).toEqual(s.grafo);
      expect(r.camposDescartados).toBeUndefined();
      expect(r.migrado).toBe(false);
      expect(aTexto(r.grafo)).toBe(aTexto(s.grafo));
    }
    const cat = cargarCatalogo();
    for (const g of [AVION_EJEMPLO, RED_FLUJO_EJEMPLO, CARRO_ESFUERZO_EJEMPLO]) {
      const r = leerGrafo(aTexto(g), (t) => cat.obtener(t) !== undefined);
      expect(r.ok && r.grafo).toEqual(g);
    }
  });

  it('un escenario sin vía sigue igual; con vía, sigue bien formado', () => {
    expect(ESCENARIO_EJEMPLO.via).toBeUndefined();
    expect(ESCENARIO_EJEMPLO.convoy).toBeUndefined();
    expect(bancoBienFormado(ESCENARIO_VIA_EJEMPLO)).toBe(true);
  });
});

describe('la vía se guarda aparte de los planos', () => {
  it('ida y vuelta: el óvalo y la vía libre se leen iguales, y escribirlos de nuevo da el mismo texto', () => {
    for (const v of [OVALO_EJEMPLO, VIA_LIBRE_EJEMPLO]) {
      const texto = JSON.stringify(serializarVia(v));
      const r = leerVia(texto);
      expect(r.ok).toBe(true);
      if (!r.ok) continue;
      expect(r.via).toEqual(v);
      expect(JSON.stringify(serializarVia(r.via))).toBe(texto);
    }
  });

  it('rechaza con su motivo un archivo que no es JSON, que no es una vía o que es de una versión más nueva', () => {
    expect(leerVia('{')).toEqual({ ok: false, motivo: 'el archivo no es JSON' });
    expect(leerVia(CARRO_EJEMPLO_JSON)).toEqual({ ok: false, motivo: 'el archivo no es una vía de Blocky' });
    expect(leerVia({ formato: FORMATO_VIA, version: VERSION_VIA + 1, via: OVALO_EJEMPLO })).toEqual({ ok: false, motivo: 'la vía es de una versión más nueva (2) que la del juego (1)' });
    expect(leerVia({ formato: FORMATO_VIA, version: 1, via: { id: 'x' } })).toEqual({ ok: false, motivo: 'la vía está mal formada' });
  });
});

describe('entrada: botones del modo «Vía»', () => {
  const nuevos = ['viaColocarTramo', 'viaGirar', 'viaQuitar', 'viaCambiarForma', 'viaAnadirPunto', 'modoVia'];

  it('van juntos después de los de F7, sin mover ninguno de antes', () => {
    // F9 (BL-T9-CONTRATOS) suma botones del taller después de `modoSiguiente`: la vía ya no es lo último, se busca por su primer botón.
    const i = BOTONES.indexOf('viaColocarTramo');
    expect(i).toBeGreaterThan(0);
    expect(BOTONES.slice(i, i + nuevos.length)).toEqual(nuevos);
    expect(BOTONES[i - 1]).toBe('vientoBajar');
    expect(Object.keys(botonesSueltos())).toHaveLength(BOTONES.length);
  });

  it('cada botón nuevo tiene teclas propuestas y no hay teclas repetidas entre ellos', () => {
    expect(Object.keys(TECLAS_VIA).sort()).toEqual([...nuevos].sort());
    const teclas = Object.values(TECLAS_VIA).flat();
    expect(new Set(teclas).size).toBe(teclas.length);
  });
});
