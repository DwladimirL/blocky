// F11 · BL-T11-CONTRATOS: el caso `subelemento` de la selección (D-101), las acciones de F11 por clase, sus teclas y botones, y el comentario de `sinGrilla` (D-102).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BOTONES, BOTONES_F10, BOTONES_F11, botonesSueltos } from '../../../src/contratos/entrada';
import type { ContextoAcciones, SeleccionTaller } from '../../../src/contratos/seleccion';
import {
  ACCIONES_F11,
  accionesMoldearPara,
  accionesTallerPara,
  BARRA_SUBELEMENTO,
  esAccionF11,
  esMoldeable,
  PESTANAS_MODELAR_F11,
  pestanasModelarF11,
  TECLAS_F11_DE_CONTEXTO,
  ETIQUETAS_F11,
  existeSubelemento,
  MOTIVO_LLEGA_EN_F11,
  nombreDeSeleccion,
  piezasDe,
  seleccionBienFormada,
  seleccionTallerBienFormada,
  seleccionValida,
  TECLAS_F10,
  TECLAS_F11,
  TECLAS_TALLER_F9,
} from '../../../src/contratos/seleccion';
import { TECLAS_VIA } from '../../../src/contratos/rieles';
import { TECLAS_VISTAS } from '../../../src/contratos/vistas';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { CARRO_EJEMPLO, CATALOGO_EJEMPLO } from '../../../src/contratos/ejemplos';
import { CARRO_F11_EJEMPLO, FONDO_HUECO_EJEMPLO, SELECCION_FONDO_HUECO_EJEMPLO } from '../../../src/contratos/ejemplos/malla';

const todas: ContextoAcciones = { f11: { listas: ACCIONES_F11 } };
const ids = (r: { id: string }[]) => r.map((a) => a.id);
const deF11 = <T extends { id: string }>(r: T[]) => r.filter((a) => esAccionF11(a.id as never));

describe('caso subelemento (D-101)', () => {
  it('bien formado: pieza, clase e ids de esa clase, sin repetir; no es una Seleccion de F9/F10', () => {
    expect(seleccionTallerBienFormada(SELECCION_FONDO_HUECO_EJEMPLO)).toBe(true);
    expect(seleccionTallerBienFormada({ tipo: 'subelemento', pieza: 'b1', clase: 'arista', ids: ['3-7', '0-1'] })).toBe(true);
    expect(seleccionTallerBienFormada({ tipo: 'subelemento', pieza: 'b1', clase: 'arista', ids: [3] })).toBe(false);
    expect(seleccionTallerBienFormada({ tipo: 'subelemento', pieza: 'b1', clase: 'cara', ids: ['3-7'] })).toBe(false);
    expect(seleccionTallerBienFormada({ tipo: 'subelemento', pieza: 'b1', clase: 'vertice', ids: [1, 1] })).toBe(false);
    expect(seleccionTallerBienFormada({ tipo: 'subelemento', pieza: 'b1', clase: 'cara', ids: [] })).toBe(false);
    expect(seleccionTallerBienFormada({ tipo: 'subelemento', pieza: 'b1', clase: 'borde', ids: [1] })).toBe(false);
    expect(seleccionTallerBienFormada({ tipo: 'pieza', pieza: 'b1' })).toBe(true);
    expect(seleccionBienFormada(SELECCION_FONDO_HUECO_EJEMPLO)).toBe(false);
  });
  it('seleccionValida: quedan los ids que siguen en la malla; sin ninguno o sin malla, la pieza; sin pieza, nada', () => {
    expect(seleccionValida(SELECCION_FONDO_HUECO_EJEMPLO, CARRO_F11_EJEMPLO)).toBe(SELECCION_FONDO_HUECO_EJEMPLO);
    const con: SeleccionTaller = { ...SELECCION_FONDO_HUECO_EJEMPLO, ids: [FONDO_HUECO_EJEMPLO, 999] };
    expect(seleccionValida(con, CARRO_F11_EJEMPLO)).toEqual(SELECCION_FONDO_HUECO_EJEMPLO);
    expect(seleccionValida({ ...SELECCION_FONDO_HUECO_EJEMPLO, ids: [999] }, CARRO_F11_EJEMPLO)).toEqual({ tipo: 'pieza', pieza: 'b1' });
    expect(seleccionValida(SELECCION_FONDO_HUECO_EJEMPLO, CARRO_EJEMPLO)).toEqual({ tipo: 'pieza', pieza: 'b1' });
    expect(seleccionValida({ ...SELECCION_FONDO_HUECO_EJEMPLO, pieza: 'zz' }, CARRO_F11_EJEMPLO)).toEqual({ tipo: 'nada' });
    // aristas y vértices
    const arista: SeleccionTaller = { tipo: 'subelemento', pieza: 'b1', clase: 'arista', ids: ['18-19', '0-7'] };
    expect(seleccionValida(arista, CARRO_F11_EJEMPLO)).toEqual({ ...arista, ids: ['18-19'] });
    const malla = CARRO_F11_EJEMPLO.piezas.find((p) => p.uid === 'b1')!.malla!;
    expect(existeSubelemento(malla, 'vertice', 21)).toBe(true);
    expect(existeSubelemento(malla, 'vertice', 10)).toBe(false);
    expect(existeSubelemento(malla, 'cara', 10)).toBe(false);
    expect(existeSubelemento(malla, 'cara', 30)).toBe(true);
    expect(existeSubelemento(malla, 'arista', 'x' as never)).toBe(false);
  });
  it('piezasDe y la placa', () => {
    expect(piezasDe(SELECCION_FONDO_HUECO_EJEMPLO)).toEqual(['b1']);
    expect(nombreDeSeleccion(SELECCION_FONDO_HUECO_EJEMPLO, CARRO_F11_EJEMPLO, CATALOGO_EJEMPLO)).toMatch(/^Cara · /);
    expect(nombreDeSeleccion({ tipo: 'subelemento', pieza: 'b1', clase: 'vertice', ids: [14, 15, 16] }, CARRO_F11_EJEMPLO, CATALOGO_EJEMPLO)).toMatch(/^3 vértices · /);
  });
});

describe('acciones de F11 por clase (D-101, BL-P9 Seleccion.md v4)', () => {
  const ctx: ContextoAcciones = { f10: { listas: ['espejo', 'modoTecnico'] }, f11: { listas: ACCIONES_F11 } };
  it('cara: Espejo · Extruir · Hueco · Barrer · Bisel · Subdividir · Quitar · Elegir más · Más; Encuadrar y Modo técnico en «Más»', () => {
    const r = accionesMoldearPara(SELECCION_FONDO_HUECO_EJEMPLO, CARRO_F11_EJEMPLO, CATALOGO_EJEMPLO, ctx);
    expect(r.filter((a) => a.lugar === 'barra').map((a) => a.id)).toEqual(['espejo', 'extruir', 'hueco', 'barrer', 'bisel', 'subdividir', 'quitarSubelemento', 'elegirMas', 'mas']);
    expect(r.filter((a) => a.lugar === 'mas').map((a) => a.id)).toEqual(['encuadrar', 'modoTecnico']);
    expect(r.every((a) => a.disponible)).toBe(true);
    expect(r.find((a) => a.id === 'quitarSubelemento')).toMatchObject({ etiqueta: 'Quitar', boton: 'quitar' });
  });
  it('arista y vértice, en el orden de BL-P9; Dibujar cara con 3 o 4 vértices, Fusionar con 2 o más', () => {
    const arista = accionesMoldearPara({ tipo: 'subelemento', pieza: 'b1', clase: 'arista', ids: ['18-19'] }, CARRO_F11_EJEMPLO, CATALOGO_EJEMPLO, ctx);
    expect(ids(deF11(arista))).toEqual([...BARRA_SUBELEMENTO.arista, 'quitarSubelemento']);
    expect(BARRA_SUBELEMENTO.arista).toEqual(['bisel', 'todaLaVuelta', 'bucle', 'subdividir', 'cuchilla']);
    const uno = deF11(accionesMoldearPara({ tipo: 'subelemento', pieza: 'b1', clase: 'vertice', ids: [14] }, CARRO_F11_EJEMPLO, CATALOGO_EJEMPLO, ctx));
    expect(ids(uno)).toEqual(['dibujarCara', 'fusionar', 'bisel', 'quitarSubelemento']);
    expect(uno.find((a) => a.id === 'dibujarCara')!.disponible).toBe(false);
    expect(uno.find((a) => a.id === 'fusionar')!.disponible).toBe(false);
    const tres = deF11(accionesMoldearPara({ tipo: 'subelemento', pieza: 'b1', clase: 'vertice', ids: [14, 15, 16] }, CARRO_F11_EJEMPLO, CATALOGO_EJEMPLO, ctx));
    expect(tres.every((a) => a.disponible)).toBe(true);
  });
  it('sin el bloque encendido, apagadas con «Llega en F11.»; sin contexto.f10 no hay Espejo ni Modo técnico', () => {
    const r = accionesMoldearPara(SELECCION_FONDO_HUECO_EJEMPLO, CARRO_F11_EJEMPLO, CATALOGO_EJEMPLO, { f11: {} });
    expect(deF11(r).every((a) => !a.disponible && a.motivo === MOTIVO_LLEGA_EN_F11)).toBe(true);
    expect(ids(r)).not.toContain('espejo');
    expect(ids(accionesMoldearPara(SELECCION_FONDO_HUECO_EJEMPLO, CARRO_F11_EJEMPLO, CATALOGO_EJEMPLO)).slice(-4)).toEqual(['quitarSubelemento', 'elegirMas', 'mas', 'encuadrar']);
  });
  it('una pieza da lo mismo que accionesTallerPara (no hay «Pasar a malla»: pasa con la primera operación)', () => {
    for (const uid of ['b2', 'r1']) {
      const pieza = { tipo: 'pieza', pieza: uid } as const;
      expect(accionesMoldearPara(pieza, CARRO_EJEMPLO, CATALOGO_EJEMPLO, ctx)).toEqual(accionesTallerPara(pieza, CARRO_EJEMPLO, CATALOGO_EJEMPLO, ctx));
    }
  });
  it('Combinar con exactamente 2 piezas moldeables, en la barra', () => {
    const dos = deF11(accionesMoldearPara({ tipo: 'varias', piezas: ['b1', 'b2'] }, CARRO_EJEMPLO, CATALOGO_EJEMPLO, ctx));
    expect(dos).toMatchObject([{ id: 'combinar', etiqueta: 'Combinar', lugar: 'barra', disponible: true }]);
    const tres = deF11(accionesMoldearPara({ tipo: 'varias', piezas: ['b1', 'b2', 'b3'] }, CARRO_EJEMPLO, CATALOGO_EJEMPLO, ctx));
    expect(tres[0]!.motivo).toBe('Combinar junta exactamente 2 piezas: tienes 3.');
    const conRueda = deF11(accionesMoldearPara({ tipo: 'varias', piezas: ['b1', 'r1'] }, CARRO_EJEMPLO, CATALOGO_EJEMPLO, ctx));
    expect(conRueda[0]!.disponible).toBe(false);
    expect(deF11(accionesMoldearPara({ tipo: 'grupo', ancla: 'b1', piezas: ['b1', 'b2'] }, CARRO_EJEMPLO, CATALOGO_EJEMPLO, ctx))).toEqual([]);
  });
  it('pestañas de Modelar en F11: Forma · Malla · Pincel · Caja; una pieza que funciona no las tiene', () => {
    expect(PESTANAS_MODELAR_F11).toEqual(['forma', 'malla', 'pincel', 'caja']);
    const def = (t: string) => CATALOGO_EJEMPLO.piezas.find((d) => d.id === t);
    const b2 = CARRO_EJEMPLO.piezas.find((p) => p.uid === 'b2')!;
    const r1 = CARRO_EJEMPLO.piezas.find((p) => p.uid === 'r1')!;
    expect(esMoldeable(b2, def(b2.tipo))).toBe(true);
    expect(esMoldeable(r1, def(r1.tipo))).toBe(false);
    expect(pestanasModelarF11(b2, def(b2.tipo))).toEqual(['forma', 'malla', 'pincel', 'caja']);
    expect(pestanasModelarF11(r1, def(r1.tipo))).not.toContain('malla');
  });
  it('cada acción tiene etiqueta', () => {
    for (const id of ACCIONES_F11) expect(ETIQUETAS_F11[id].length).toBeGreaterThan(0);
  });
});

describe('botones y teclas de F11', () => {
  it('BOTONES_F11 son botones de entrada, seguidos, entre vistaLibre y copiar; nada de antes se movió', () => {
    const i = BOTONES.indexOf('subelementoVertice');
    expect(BOTONES[i - 1]).toBe('vistaLibre');
    expect(BOTONES[i + BOTONES_F11.length]).toBe('copiar');
    expect(BOTONES.slice(i, i + BOTONES_F11.length)).toEqual([...BOTONES_F11]);
    expect(BOTONES.at(-1)).toBe('modoVia');
    expect(BOTONES.indexOf('espejo')).toBe(BOTONES.indexOf('duplicar') + 1);
    expect(BOTONES_F10.every((b) => BOTONES.includes(b))).toBe(true);
    expect(Object.keys(botonesSueltos())).toEqual(expect.arrayContaining([...BOTONES_F11]));
    expect(new Set(BOTONES).size).toBe(BOTONES.length);
  });
  it('TECLAS_F11 cubre BOTONES_F11; solo chocan con el taller las teclas de contexto declaradas', () => {
    expect(Object.keys(TECLAS_F11).sort()).toEqual([...BOTONES_F11].sort());
    const tomadas = new Set<string>([
      ...['KeyR', 'KeyX', 'KeyY', 'KeyZ', 'BracketLeft', 'BracketRight', 'KeyA', 'KeyD', 'KeyW', 'KeyS', 'KeyF', 'Home', 'Enter', 'NumpadEnter', 'Delete', 'Backspace'],
      ...['Digit0', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Numpad0', 'Numpad1', 'Numpad2', 'Numpad3', 'Numpad4', 'Numpad5', 'Numpad6'],
      ...['Ctrl+KeyC', 'Ctrl+KeyV', 'Ctrl+KeyD', 'Ctrl+KeyZ', 'Ctrl+KeyY'],
      ...Object.values(TECLAS_TALLER_F9).flat(),
      ...Object.values(TECLAS_F10).flat(),
      ...Object.values(TECLAS_VISTAS).flat(),
      ...Object.values(TECLAS_VIA).flat(),
    ]);
    const nuevas = Object.values(TECLAS_F11).flat();
    const choques = nuevas.filter((t) => tomadas.has(t));
    expect(choques.every((t) => (TECLAS_F11_DE_CONTEXTO as readonly string[]).includes(t))).toBe(true);
    expect(nuevas).toContain('Space');
    expect(tomadas.has('Space')).toBe(false);
    expect(new Set(nuevas).size).toBe(nuevas.length);
  });
  it('D-102: el contrato documenta que sinGrilla invierte el modo de colocar mientras se mantiene', () => {
    for (const f of ['src/contratos/entrada.ts', 'src/contratos/seleccion.ts']) expect(readFileSync(f, 'utf8')).toContain('invierte el modo de');
  });
});

describe('generalidad', () => {
  it('nada trata un vehículo de ejemplo como caso especial: otro grafo con la misma malla da lo mismo', () => {
    const otro: GrafoVehiculo = { ...CARRO_F11_EJEMPLO, nombre: 'Otro', piezas: CARRO_F11_EJEMPLO.piezas.map((p) => (p.uid === 'b1' ? { ...p, uid: 'casco' } : p)) };
    const s: SeleccionTaller = { ...SELECCION_FONDO_HUECO_EJEMPLO, pieza: 'casco' };
    expect(ids(accionesMoldearPara(s, otro, CATALOGO_EJEMPLO, todas))).toEqual(ids(accionesMoldearPara(SELECCION_FONDO_HUECO_EJEMPLO, CARRO_F11_EJEMPLO, CATALOGO_EJEMPLO, todas)));
  });
});
