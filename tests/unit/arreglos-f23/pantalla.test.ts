// BL-T23-ARREGLOS · H4, H6, H11 y H14, del lado de la pantalla: por dónde sigue Tab, cuántas copias caben de verdad y qué se dice.
import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import { TOPE_TRIANGULOS_MALLA } from '../../../src/catalogo/malla/nucleo/topes';
import type { PlanoCara, Rasgo } from '../../../src/contratos/rasgos';
import { triangulosDeMalla } from '../../../src/contratos/malla';
import { piezaConDibujos } from '../../../src/editor/dibujo/cambio';
import type { DibujoVivo } from '../../../src/editor/dibujo/controlador';
import { empezarRepetirRasgo } from '../../../src/editor/malla/repetir';
import { saleDelGizmo, vecinoEnCadena } from '../../../src/ui/modelar/foco-cadena';
import { camposMalos, motivoDeOp } from '../../../src/ui/modelar/operaciones';
import { htmlBarraOperar } from '../../../src/ui/modelar/operar-panel';
import { conBloques, controlador, def, pieza } from '../hojas-f11/comun';

beforeAll(() => RAPIER.init());

const FRENTE: PlanoCara = { origenMm: [0, 0, 250], normal: [0, 0, 1], ejeU: [1, 0, 0] };
const redondo = (id: string, radioMm: number, centroMm: [number, number]): Rasgo => ({ id, plano: FRENTE, centroMm, giroGrados: 0, forma: { tipo: 'circulo', radioMm }, hondoMm: 20 });

describe('H4 · Tab pasa de las asas a la hoja, y vuelve', () => {
  const cadena = [['asa1', 'asa2'], [], ['cerrar', 'girar', 'listo']];
  it('de la última asa a la hoja, y de su primer control de vuelta', () => {
    expect(vecinoEnCadena(cadena, 'asa2', false)).toBe('cerrar');
    expect(vecinoEnCadena(cadena, 'cerrar', true)).toBe('asa2');
  });
  it('en medio de un grupo, y en las puntas, el Tab es el del navegador', () => {
    for (const [x, atras] of [['asa1', false], ['girar', false], ['girar', true], ['asa1', true], ['listo', false], ['otro', false]] as const) expect(vecinoEnCadena(cadena, x, atras)).toBeNull();
  });
  it('el gizmo suelta el Tab al pasar la última asa, y hacia atrás al pasar la primera', () => {
    const asas = ['x', 'y', 'z'];
    expect([null, 'x', 'y', 'z'].map((f) => saleDelGizmo(asas, f, false))).toEqual([false, false, false, true]);
    expect([null, 'z', 'x'].map((f) => saleDelGizmo(asas, f, true))).toEqual([false, false, true]);
  });
});

describe('H6 · Repetir dice cuántas caben cuando lo que no alcanza son los triángulos', () => {
  const espera = async (listo: () => boolean) => {
    for (let i = 0; i < 400 && !listo(); i++) await new Promise((r) => setTimeout(r, 10));
  };

  it('«caben N», se queda en N, y N + 1 ya no', async () => {
    const { modelo, uids } = conBloques();
    const t = controlador(modelo);
    t.sel.elegir({ tipo: 'pieza', pieza: uids[0]! });
    t.sel.abrirHerramienta('modelar');
    // Una fila de agujeros que deja la pieza cerca del tope.
    const llenos = [200].flatMap((y, f) => Array.from({ length: 14 }, (_, i) => redondo(`r${f * 14 + i + 2}`, 10, [-210 + i * 30, y])));
    const r = piezaConDibujos(pieza(modelo, uids[0]!), def('bloque'), [redondo('r1', 12, [-200, -150]), ...llenos]);
    if (!r.ok) throw new Error(r.motivo);
    modelo.aplicarConNombre({ ...structuredClone(modelo.grafo), piezas: [r.pieza] } as never, 'filas');
    const o = t.c.operar;
    expect(o.abrirRepetirDibujo(redondo('r1', 12, [-200, -150]) as DibujoVivo).ok).toBe(true);
    o.accion({ id: 'tipo', dato: 'fila' });
    await espera(() => !o.estado()!.calculando);
    o.escribir('paso', 28);
    o.escribir('cantidad', 15);
    await espera(() => !o.estado()!.calculando);
    const e = o.estado()!;
    expect(e.motivo).toMatchObject({ id: 'no-caben' });
    const n = e.repetir!.cantidad;
    expect(n).toBeGreaterThanOrEqual(2);
    expect(n).toBeLessThan(15);
    expect(e.motivo!.texto).toBe(`No caben 15: caben ${n}. Con más, la pieza pasa del tope de triángulos.`);
    expect(e.noVale).toBeNull();
    expect(triangulosDeMalla(o.mallaPrevia!)).toBeLessThanOrEqual(TOPE_TRIANGULOS_MALLA);
    o.escribir('cantidad', n + 1);
    await espera(() => !o.estado()!.calculando);
    expect(o.estado()!.repetir!.cantidad).toBe(n);
    expect(o.listo().ok).toBe(true);
  });

  it('mientras el resultado no vale, «Listo» está apagado y dice por qué', () => {
    const base = { clase: 'repetir' as const, nombre: 'Bloque', pestanas: [], calculando: true, motivo: null, avisoMalla: null, pesoKg: null, pesoAntesKg: null, repetir: { tipo: 'fila' as const, cantidad: 9, grados: 360, pasoMm: 30, puestas: 9, saltadas: 0, otroEje: false, otraDireccion: true, que: 'hueco' } };
    const listo = (noVale: string | null) => /<button[^>]*data-operar="listo"[^>]*>/.exec(htmlBarraOperar({ ...base, noVale }))![0];
    expect(listo('Pasa del tope')).toMatch(/aria-disabled="true".*title="Pasa del tope"/);
    expect(listo(null)).not.toContain('aria-disabled');
  });
});

it('H11 · una letra con isla (la A) en la esquina se repite: la cara es la que la rodea, no la isla', () => {
  const { modelo, uids } = conBloques();
  for (const letra of ['A', 'O'] as const) {
    const r = piezaConDibujos(pieza(modelo, uids[0]!), def('bloque'), [{ ...redondo('r1', 1, [-150, 150]), forma: { tipo: 'sello', sello: 'letra', letra, altoMm: 150 } } as Rasgo]);
    if (!r.ok) throw new Error(r.motivo);
    expect(empezarRepetirRasgo(r.pieza, 'r1').ok).toBe(true);
  }
});

it('H14 · un bisel que topa con otra forma lo dice así, y señala el ancho', () => {
  const m = motivoDeOp('bisel', 'la malla se cruza consigo misma');
  expect(m).toMatch(/no cabe junto a la forma de al lado/);
  expect(camposMalos({ op: 'bisel' } as never, m)).toEqual(['ancho']);
  expect(motivoDeOp('extruir', 'la malla se cruza consigo misma')).toBe('la malla se cruza consigo misma');
});
