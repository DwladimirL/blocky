// F12 (BL-T12-CINTA, D-106): la pieza «Cinta» del catálogo y el pedido de BL-T12-CONTRATOS: `leerVehiculoDePlano` y `leerGrafo` descartan las cintas mal armadas
// con la definición del catálogo, dicen por qué, y los planos de F10 y F11 cargan igual.
import { describe, expect, it } from 'vitest';
import { validarCatalogo } from '../../../../src/contratos/catalogo';
import { leerVehiculoDePlano, type PlanoGuardado } from '../../../../src/contratos/planos';
import { FORMATO_GRAFO, VERSION_GRAFO } from '../../../../src/contratos/vehiculo';
import { CARRO_F12_EJEMPLO, PLANO_F12_CINTA_ROTA_EJEMPLO, PLANO_F12_EJEMPLO } from '../../../../src/contratos/ejemplos/f12';
import { PLANO_F11_EJEMPLO } from '../../../../src/contratos/ejemplos/malla';
import { PLANO_EJEMPLO, PLANO_F10_EJEMPLO } from '../../../../src/contratos/ejemplos';
import { CATALOGO_BASE, CATALOGO_CON_CINTA, cargarCatalogo, cintaDeTipo, friccionLona, ID_PIEZA_CINTA, PIEZA_CINTA, PIEZAS_F17, PIEZAS_TRANSMISION_ARMADA, VELOCIDAD_CINTA } from '../../../../src/catalogo';
import { leerGrafo, motivoCintasDescartadas } from '../../../../src/vehiculo/serializacion';

const catalogo = cargarCatalogo(CATALOGO_CON_CINTA);
const existe = (t: string) => catalogo.porId.has(t);
const abrir = (p: PlanoGuardado) => JSON.parse(JSON.stringify(p)) as PlanoGuardado;
const conCinta = (velocidadMs: unknown, uid = 'k1') => ({
  ...PLANO_F12_EJEMPLO,
  vehiculo: { ...PLANO_F12_EJEMPLO.vehiculo, grafo: { ...CARRO_F12_EJEMPLO, piezas: CARRO_F12_EJEMPLO.piezas.map((p) => (p.uid === uid ? { ...p, cinta: { velocidadMs: velocidadMs as number } } : p)) } },
});

describe('la pieza «Cinta» del catálogo', () => {
  it('es válida, entra al catálogo con cinta y no a la base (la paleta la filtra el cierre con ?f12)', () => {
    expect(validarCatalogo(CATALOGO_CON_CINTA).ok).toBe(true);
    expect(catalogo.obtener(ID_PIEZA_CINTA)).toBe(PIEZA_CINTA);
    expect(CATALOGO_BASE.piezas.some((p) => p.id === ID_PIEZA_CINTA)).toBe(false);
    expect(CATALOGO_CON_CINTA.piezas).toHaveLength(CATALOGO_BASE.piezas.length + 1 + PIEZAS_TRANSMISION_ARMADA.length + PIEZAS_F17.length);
  });
  it('trae su rango de velocidad (−3 a 3 m/s, 1 m/s por defecto), stats con unidad y sin punto de unión arriba', () => {
    expect(PIEZA_CINTA.cinta).toEqual({ velocidadMs: [-3, 3], porDefectoMs: 1 });
    expect(VELOCIDAD_CINTA.porDefectoMs).toBeGreaterThanOrEqual(VELOCIDAD_CINTA.velocidadMs[0]);
    for (const s of PIEZA_CINTA.stats) expect(s.unidad).not.toBe('');
    expect(PIEZA_CINTA.puntosUnion.some((p) => p.id === 'y+')).toBe(false);
    expect(friccionLona(PIEZA_CINTA)).toBe(0.6);
    expect(cintaDeTipo('cinta')).toBe(PIEZA_CINTA.cinta);
    expect(cintaDeTipo('bloque')).toBeUndefined();
  });
});

describe('planos con cinta (pedido de BL-T12-CONTRATOS)', () => {
  it('un plano con cinta bien armada se abre tal cual', () => {
    const r = leerVehiculoDePlano(abrir(PLANO_F12_EJEMPLO), existe);
    expect(r.ok && r.grafo).toEqual(CARRO_F12_EJEMPLO);
    expect(r.ok && 'cintasDescartadas' in r).toBe(false);
    expect(motivoCintasDescartadas(r)).toBe('');
  });
  it('una cinta rota carga sin su velocidad, la pieza sigue y dice por qué', () => {
    const r = leerVehiculoDePlano(abrir(PLANO_F12_CINTA_ROTA_EJEMPLO), existe);
    if (!r.ok) throw new Error(r.motivo);
    expect(r.cintasDescartadas).toEqual(['k1']);
    const k1 = r.grafo.piezas.find((p) => p.uid === 'k1')!;
    expect(k1.tipo).toBe('cinta');
    expect('cinta' in k1).toBe(false);
    expect(motivoCintasDescartadas(r)).toMatch(/^Una cinta traía una velocidad que no es un número/);
  });
  it('fuera del rango del catálogo (5 m/s > 3 m/s), o en una pieza que no es cinta, también se descarta; el aviso cuenta cuántas', () => {
    const fuera = conCinta(5);
    fuera.vehiculo.grafo.piezas = fuera.vehiculo.grafo.piezas.map((p) => (p.uid === 'b2' ? { ...p, cinta: { velocidadMs: 1 } } : p));
    const r = leerVehiculoDePlano(abrir(fuera), existe);
    expect(r.ok && r.cintasDescartadas).toEqual(['b2', 'k1']);
    expect(motivoCintasDescartadas(r)).toMatch(/^2 cintas/);
    expect(leerVehiculoDePlano(abrir(conCinta(-3)), existe).ok && 'cintasDescartadas' in leerVehiculoDePlano(abrir(conCinta(-3)), existe)).toBe(false);
  });
  it('leerGrafo (un .json importado por otro camino) también la descarta, y acepta otra definición de cinta', () => {
    const json = JSON.stringify(abrir(conCinta('rápido')).vehiculo);
    const r = leerGrafo(json, existe);
    expect(r.ok && r.cintasDescartadas).toEqual(['k1']);
    const angosta = leerGrafo(abrir(conCinta(1.5)).vehiculo, existe, (t) => (t === 'cinta' ? { velocidadMs: [-1, 1], porDefectoMs: 0.5 } : undefined));
    expect(angosta.ok && angosta.cintasDescartadas).toEqual(['k1']);
  });
  it('planos de antes, de F10 y de F11 cargan igual que antes de F12 (sin cintasDescartadas)', () => {
    for (const plano of [PLANO_EJEMPLO, PLANO_F10_EJEMPLO, PLANO_F11_EJEMPLO]) {
      const r = leerVehiculoDePlano(abrir(plano), existe);
      expect(r.ok).toBe(true);
      expect(r.ok && 'cintasDescartadas' in r).toBe(false);
      if (r.ok) expect(r.grafo).toEqual(plano.vehiculo.grafo);
    }
  });
  it('no sube VERSION_GRAFO ni cambia el formato', () => {
    expect(VERSION_GRAFO).toBe(1);
    expect(FORMATO_GRAFO).toBe('blocky.vehiculo');
  });
});
