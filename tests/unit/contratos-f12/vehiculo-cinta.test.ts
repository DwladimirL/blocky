// F12 · BL-T12-CONTRATOS: `PiezaColocada.cinta` en el plano y su lectura que descarta lo mal armado, sin tocar la malla de F11 (D-106). Planos de F10 y F11 cargan igual.
import { describe, expect, it } from 'vitest';
import { leerVehiculoDePlano } from '../../../src/contratos/planos';
import type { PlanoGuardado } from '../../../src/contratos/planos';
import { cintaBienFormada, descartarCintasMalArmadas, VERSION_GRAFO } from '../../../src/contratos/vehiculo';
import { CATALOGO_F12_EJEMPLO, CARRO_F12_EJEMPLO, CINTA_PIEZA_EJEMPLO, PLANO_F12_CINTA_ROTA_EJEMPLO, PLANO_F12_EJEMPLO } from '../../../src/contratos/ejemplos/f12';
import { PLANO_F11_EJEMPLO } from '../../../src/contratos/ejemplos/malla';
import { PLANO_EJEMPLO, PLANO_F10_EJEMPLO } from '../../../src/contratos/ejemplos';

const existe = (t: string) => CATALOGO_F12_EJEMPLO.piezas.some((d) => d.id === t);
const definicion = (t: string) => CATALOGO_F12_EJEMPLO.piezas.find((d) => d.id === t);
const esCinta = (t: string) => definicion(t)?.cinta !== undefined;
const rangoDe = (t: string) => definicion(t)?.cinta?.velocidadMs;
const guardarYAbrir = (p: PlanoGuardado) => JSON.parse(JSON.stringify(p)) as PlanoGuardado;
const leer = (p: PlanoGuardado) => descartarCintasMalArmadas(leerVehiculoDePlano(guardarYAbrir(p), existe), esCinta, rangoDe);

describe('cinta en la pieza colocada (D-106)', () => {
  it('cintaBienFormada: velocidad numérica y, con rango, dentro', () => {
    expect(cintaBienFormada({ velocidadMs: -0.5 })).toBe(true);
    expect(cintaBienFormada({ velocidadMs: -0.5 }, CINTA_PIEZA_EJEMPLO.cinta!.velocidadMs)).toBe(true);
    expect(cintaBienFormada({ velocidadMs: 3 }, [-2, 2])).toBe(false);
    expect(cintaBienFormada({ velocidadMs: 'rápido' })).toBe(false);
    expect(cintaBienFormada({ velocidadMs: null })).toBe(false);
    expect(cintaBienFormada(undefined)).toBe(false);
  });
  it('un plano con cinta se guarda y se lee tal cual, sin subir VERSION_GRAFO y con la malla de F11', () => {
    expect(VERSION_GRAFO).toBe(1);
    const r = leer(PLANO_F12_EJEMPLO);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.grafo).toEqual(CARRO_F12_EJEMPLO);
    expect('cintasDescartadas' in r).toBe(false);
    expect(r.grafo.piezas.find((p) => p.uid === 'b1')!.malla).toBeDefined();
  });
  it('una cinta mal armada se quita y va a cintasDescartadas; la pieza y su malla siguen', () => {
    const r = leer(PLANO_F12_CINTA_ROTA_EJEMPLO);
    if (!r.ok) throw new Error(r.motivo);
    expect(r.cintasDescartadas).toEqual(['k1']);
    const k1 = r.grafo.piezas.find((p) => p.uid === 'k1')!;
    expect(k1).toBeDefined();
    expect('cinta' in k1).toBe(false);
    expect(r.grafo.piezas.find((p) => p.uid === 'b1')!.malla).toEqual(CARRO_F12_EJEMPLO.piezas.find((p) => p.uid === 'b1')!.malla);
    expect(r.mallasDescartadas).toBeUndefined();
  });
  it('fuera del rango de su definición, o en una pieza que no es cinta, también se descarta', () => {
    const fuera = { ...PLANO_F12_EJEMPLO, vehiculo: { ...PLANO_F12_EJEMPLO.vehiculo, grafo: { ...CARRO_F12_EJEMPLO, piezas: CARRO_F12_EJEMPLO.piezas.map((p) => (p.uid === 'k1' ? { ...p, cinta: { velocidadMs: 5 } } : p.uid === 'b2' ? { ...p, cinta: { velocidadMs: 1 } } : p)) } } };
    const r = leer(fuera);
    expect(r.ok && r.cintasDescartadas).toEqual(['b2', 'k1']);
  });
  it('es pura: no cambia el resultado que recibe', () => {
    const base = leerVehiculoDePlano(guardarYAbrir(PLANO_F12_CINTA_ROTA_EJEMPLO), existe);
    const copia = structuredClone(base);
    descartarCintasMalArmadas(base, esCinta, rangoDe);
    expect(base).toEqual(copia);
  });
  it('planos de F10, de F11 y de antes cargan igual: el mismo resultado que sin la lectura de cintas', () => {
    for (const plano of [PLANO_EJEMPLO, PLANO_F10_EJEMPLO, PLANO_F11_EJEMPLO]) {
      const sin = leerVehiculoDePlano(guardarYAbrir(plano), existe);
      expect(leer(plano)).toEqual(sin);
      expect(sin.ok).toBe(true);
    }
  });
  it('un resultado que no cargó pasa tal cual', () => {
    const malo = { ok: false as const, motivo: 'x' };
    expect(descartarCintasMalArmadas(malo, esCinta)).toBe(malo);
  });
});
