// F11 · BL-T11-CONTRATOS: `PiezaColocada.malla` en el plano (D-95; un plano de F10 carga igual) y `DondeMontar.superficie` (D-103).
import { describe, expect, it } from 'vitest';
import { dondeMontarBienFormado, montaEnSuperficie } from '../../../src/contratos/ensambles';
import { leerVehiculoDePlano, piezasConMalla } from '../../../src/contratos/planos';
import type { PlanoGuardado } from '../../../src/contratos/planos';
import { VERSION_GRAFO } from '../../../src/contratos/vehiculo';
import { CARRO_F10_EJEMPLO, CATALOGO_EJEMPLO, PLANO_EJEMPLO, PLANO_F10_EJEMPLO } from '../../../src/contratos/ejemplos';
import { BLOQUE_CON_HUECO_EJEMPLO, DONDE_MONTAR_SUPERFICIE_EJEMPLO, PLANO_F11_EJEMPLO } from '../../../src/contratos/ejemplos/malla';
import { leerGrafo } from '../../../src/vehiculo/serializacion';

const existe = (t: string) => CATALOGO_EJEMPLO.piezas.some((d) => d.id === t);
/** Guardar = el plano pasa por JSON (IndexedDB o .json exportado). */
const guardarYAbrir = (p: PlanoGuardado) => JSON.parse(JSON.stringify(p)) as PlanoGuardado;

describe('malla en el plano (criterio 3)', () => {
  it('un plano de F10 carga igual: sin mallas, sin descartes y con el mismo grafo que leerGrafo', () => {
    for (const plano of [PLANO_F10_EJEMPLO, PLANO_EJEMPLO]) {
      const r = leerVehiculoDePlano(guardarYAbrir(plano), existe);
      const base = leerGrafo(guardarYAbrir(plano).vehiculo, existe);
      expect(r).toEqual(base);
      expect(r.ok && 'mallasDescartadas' in r).toBe(false);
      expect(r.ok && r.grafo.piezas.some((p) => p.malla !== undefined)).toBe(false);
    }
    expect(leerVehiculoDePlano(PLANO_F10_EJEMPLO, existe).ok && (leerVehiculoDePlano(PLANO_F10_EJEMPLO, existe) as { grafo: unknown }).grafo).toEqual(CARRO_F10_EJEMPLO);
  });
  it('la malla se guarda y se lee tal cual, sin subir VERSION_GRAFO', () => {
    expect(VERSION_GRAFO).toBe(1);
    expect(PLANO_F11_EJEMPLO.vehiculo.version).toBe(1);
    const r = leerVehiculoDePlano(guardarYAbrir(PLANO_F11_EJEMPLO), existe);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.grafo.piezas.find((p) => p.uid === 'b1')!.malla).toEqual(BLOQUE_CON_HUECO_EJEMPLO);
    expect(r.mallasDescartadas).toBeUndefined();
    expect(piezasConMalla(PLANO_F11_EJEMPLO)).toEqual(['b1']);
    expect(piezasConMalla(PLANO_F10_EJEMPLO)).toEqual([]);
  });
  it('una malla mal armada se quita: la pieza se abre sin ella y va a mallasDescartadas; lo demás no cambia', () => {
    const roto = guardarYAbrir(PLANO_F11_EJEMPLO);
    const b1 = roto.vehiculo.grafo.piezas.find((p) => p.uid === 'b1')!;
    (b1.malla as unknown as { vertices: unknown }).vertices = 'no';
    const r = leerVehiculoDePlano(roto, existe);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.mallasDescartadas).toEqual(['b1']);
    const leida = r.grafo.piezas.find((p) => p.uid === 'b1')!;
    expect(leida.malla).toBeUndefined();
    expect(leida.posicion).toEqual(b1.posicion);
    expect(r.grafo.piezas).toHaveLength(PLANO_F11_EJEMPLO.vehiculo.grafo.piezas.length);
    // La entrada no se toca.
    expect(typeof (b1.malla as unknown as { vertices: unknown }).vertices).toBe('string');
  });
  it('un plano que no es un vehículo sigue fallando igual', () => {
    const r = leerVehiculoDePlano({ vehiculo: { formato: 'otro' } as unknown as PlanoGuardado['vehiculo'] }, existe);
    expect(r.ok).toBe(false);
  });
});

describe('DondeMontar.superficie (D-103)', () => {
  it('sin superficie, el montaje de siempre; con ella, en el punto libre', () => {
    const fijo = { pieza: 'b2', punto: 3, montaje: 0 };
    expect(dondeMontarBienFormado(fijo)).toBe(true);
    expect(montaEnSuperficie(fijo)).toBe(false);
    expect(dondeMontarBienFormado(DONDE_MONTAR_SUPERFICIE_EJEMPLO)).toBe(true);
    expect(montaEnSuperficie(DONDE_MONTAR_SUPERFICIE_EJEMPLO)).toBe(true);
  });
  it('rechaza una normal que no es unitaria, una posición rota o índices negativos', () => {
    const s = DONDE_MONTAR_SUPERFICIE_EJEMPLO;
    expect(dondeMontarBienFormado({ ...s, superficie: { posicion: s.superficie!.posicion, normal: [0, 2, 0] } })).toBe(false);
    expect(dondeMontarBienFormado({ ...s, superficie: { posicion: [0, Number.NaN, 0], normal: [0, 1, 0] } })).toBe(false);
    expect(dondeMontarBienFormado({ ...s, superficie: null })).toBe(false);
    expect(dondeMontarBienFormado({ ...s, punto: -1 })).toBe(false);
    expect(dondeMontarBienFormado({ ...s, pieza: '' })).toBe(false);
  });
});
