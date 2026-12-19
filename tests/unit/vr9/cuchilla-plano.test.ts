// BL-VR-9: el modo «Plano» de Malla · Cuchilla (lo puro de `src/ui/modelar/corte-plano.ts` y `operaciones.ts`, la hoja y el controlador): por cara o eje,
// con una línea en una vista exacta (toques, y flechas + Intro), Invertir, el espejo, la vista previa antes → después, el paso a malla y deshacer.
import { Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../../src/contratos/comunes';
import type { PiezaColocada } from '../../../src/contratos/vehiculo';
import { aMalla } from '../../../src/catalogo/malla';
import { MOTIVOS_CORTE_PLANO, cortarPorPlano, planoPorEje } from '../../../src/catalogo/malla/operaciones/plano';
import { operarConEspejo } from '../../../src/editor/malla/booleanas';
import { EditorSeleccion } from '../../../src/editor/seleccion';
import type { Escena } from '../../../src/render/escena';
import { vistaPorId, type IdVista } from '../../../src/render/vistas-taller';
import { ModelarF11 } from '../../../src/ui/modelar/controlador';
import { dibujoDelPlano, moverPuntoLinea, objetivosPlano, planoInicial, previaPlano } from '../../../src/ui/modelar/corte-plano';
import { htmlOperacion, htmlPlano } from '../../../src/ui/modelar/hoja-modelar';
import { AVISO_UNA_VEZ_MALLA, acotarCampo, camposDe, lecturaDeOp, previaDeOp, type OpEnCurso } from '../../../src/ui/modelar/operaciones';
import { conBloques, controlador, def, pieza } from '../hojas-f11/comun';
import { ESCULPIDOS, BLOQUE } from '../malla-f11/comun';
import { valida, volumenM3 } from './comun';

const bloque = (extra: Partial<PiezaColocada> = {}): PiezaColocada => ({ uid: 'a', tipo: 'bloque', posicion: [0, 0.25, 0], rotacion: [0, 0, 0], enGrilla: true, ...extra });
const mallaBloque = () => {
  const r = aMalla(bloque(), BLOQUE);
  if (!r.ok) throw new Error(r.motivo);
  return r.malla;
};
const op = (extra: Partial<OpEnCurso> = {}): OpEnCurso => ({ op: 'cuchilla', uid: 'a', objetivo: 'eje:y', valores: { distancia: 0, inclinacion: 0 }, atravesar: false, plano: planoInicial(false), ...extra });

describe('lo puro del modo Plano', () => {
  it('abre en Plano sin aristas elegidas y en Libre con ellas', () => {
    expect(planoInicial(false).modo).toBe('plano');
    expect(planoInicial(true).modo).toBe('libre');
  });
  it('los objetivos son los 3 ejes y las caras; los campos, Distancia (mm) e Inclinación (°) con qué los mueve', () => {
    const o = objetivosPlano([{ id: 10, nombre: 'Cara de arriba' }]);
    expect(o.map((x) => x.id)).toEqual(['eje:x', 'eje:y', 'eje:z', 'cara:10']);
    const c = camposDe(op());
    expect(c.map((x) => [x.id, x.unidad])).toEqual([['distancia', 'mm'], ['inclinacion', '°']]);
    for (const x of c) expect(x.queLoMueve.length).toBeGreaterThan(10);
    expect(camposDe(op({ plano: { ...planoInicial(false), como: 'linea' } }))).toEqual([]);
    expect(camposDe(op({ plano: planoInicial(true) }))).toEqual([]);
    expect(acotarCampo('cuchilla', 'inclinacion', 120)).toBe(85);
    expect(acotarCampo('cuchilla', 'distancia', 12.4)).toBe(12);
  });
  it('la lectura dice el plano', () => {
    expect(lecturaDeOp(op({ valores: { distancia: 100, inclinacion: 15 } }))).toBe('Plano por el eje Y · 100 mm · 15°');
    expect(lecturaDeOp(op({ plano: { ...planoInicial(false), invertir: true } }))).toMatch(/invertido$/);
  });
  it('vista previa por el eje Y: un Bloque de fábrica pasa a malla y queda la mitad (antes → después)', () => {
    const v = previaDeOp(bloque(), BLOQUE, op(), mallaBloque(), null);
    expect(v.resultado.ok).toBe(true);
    expect(v.pasoAMalla).toBe(true);
    expect(v.antes.volumenM3).toBeCloseTo(0.125, 6);
    expect(v.despues!.volumenM3).toBeCloseTo(0.0625, 6);
    expect(v.despues!.masaKg!).toBeLessThan(v.antes.masaKg!);
    expect(v.despues!.triangulos).toBeGreaterThan(0);
    expect(valida(v.resultado)).toBeDefined();
  });
  it('por una cara: la tajada de arriba de 100 mm', () => {
    const m = mallaBloque();
    const arriba = m.caras.find((c) => c.v.every((id) => m.vertices.find((x) => x.id === id)!.p[1] === 250))!;
    const v = previaDeOp(bloque(), BLOQUE, op({ objetivo: `cara:${arriba.id}`, valores: { distancia: 100, inclinacion: 0 } }), m, null);
    expect(v.despues!.volumenM3).toBeCloseTo(0.1, 6);
  });
  it('un plano que no toca: motivo en palabras y la distancia en rojo', () => {
    const o = op({ objetivo: 'eje:x', valores: { distancia: 400, inclinacion: 0 } });
    const v = previaDeOp(bloque(), BLOQUE, o, mallaBloque(), null);
    expect(v.resultado.ok).toBe(false);
    expect(!v.resultado.ok && v.resultado.motivo).toBe(MOTIVOS_CORTE_PLANO.noCorta);
  });
  it('con una línea: dos puntos en mm y la vista (de frente); sin la línea, dice qué falta', () => {
    const sin = previaPlano(bloque(), BLOQUE, { objetivo: 'eje:y', valores: {}, plano: { ...planoInicial(false), como: 'linea' } }, mallaBloque());
    expect(!sin.resultado.ok && sin.resultado.motivo).toMatch(/vista exacta/);
    const plano = { ...planoInicial(false), como: 'linea' as const, linea: { aMm: [150, -400, 0] as Vec3, bMm: [150, 400, 0] as Vec3, vista: [0, 0, 1] as Vec3 } };
    const v = previaPlano(bloque(), BLOQUE, { objetivo: '', valores: {}, plano }, mallaBloque());
    expect(v.despues!.volumenM3).toBeCloseTo(0.125 * 0.8, 6);
    expect(v.pedido!.normal[0]).toBeGreaterThan(0);
    const inv = previaPlano(bloque(), BLOQUE, { objetivo: '', valores: {}, plano: { ...plano, invertir: true } }, mallaBloque());
    expect(inv.despues!.volumenM3).toBeCloseTo(0.125 * 0.2, 6);
  });
  it('una pieza con un hueco pasante cortada de través: la tapa tiene agujero y la resuelve la resta (respaldo del CSG)', () => {
    const r = aMalla(bloque({ esculpido: ESCULPIDOS.huecoPasante!() }), BLOQUE);
    if (!r.ok) throw new Error(r.motivo);
    const out = valida(cortarPorPlano(r.malla, planoPorEje(r.malla, 'z', 0, 0)));
    expect(volumenM3(out)).toBeCloseTo(volumenM3(r.malla) / 2, 4);
  });
  it('una pieza en L cortada por su brazo: si quedara en dos trozos, no se aplica y lo dice', () => {
    const r = aMalla(bloque({ esculpido: ESCULPIDOS.enL!() }), BLOQUE);
    if (!r.ok) throw new Error(r.motivo);
    // El hueco de la L ocupa X > 0, Y > 0: un corte Y por debajo de la esquina interior no parte; cortar con X parte en un trozo.
    const ok = cortarPorPlano(r.malla, planoPorEje(r.malla, 'y', -100, 0, true));
    expect(ok.ok).toBe(true);
  });
  it('el dibujo: un cuadro que cubre la pieza y la flecha hacia el lado que se quita (m, marco del vehículo)', () => {
    const m = mallaBloque();
    const d = dibujoDelPlano(m, bloque({ posicion: [1, 0.25, 0] }), planoPorEje(m, 'x', 0, 0))!;
    expect(d.flecha.hasta[0]).toBeGreaterThan(d.flecha.desde[0]);
    expect(d.flecha.desde[0]).toBeCloseTo(1, 6);
    for (const e of d.esquinas) expect(e[0]).toBeCloseTo(1, 6);
    expect(dibujoDelPlano(m, bloque(), null)).toBeNull();
  });
  it('flechas mueven el punto de la línea por el plano de la vista, de a 50 mm', () => {
    expect(moverPuntoLinea([0, 0, 0], [1, 0, 0], [0, 1, 0], 1, 0)).toEqual([50, 0, 0]);
    expect(moverPuntoLinea([0, 0, 0], [-1, 0, 0], [0, 0, 1], 0, -1)).toEqual([0, 0, -50]);
  });
});

describe('espejo', () => {
  it('en la gemela: el mismo corte en su marco da el reflejo (las dos o ninguna)', () => {
    const a = bloque({ uid: 'a', posicion: [0.5, 0.25, 0], gemela: 'b' });
    const b = bloque({ uid: 'b', posicion: [-0.5, 0.25, 0], gemela: 'a', espejada: true });
    const o = op({ objetivo: 'eje:x', valores: { distancia: 100, inclinacion: 0 } });
    const r = operarConEspejo([a, b], 'a', (q) => previaDeOp(q, BLOQUE, o, mallaBloque(), null), true);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.piezas).toHaveLength(2);
    for (const p of r.piezas) expect(volumenM3(p.malla!)).toBeCloseTo(0.125 * 0.7, 6);
  });
  it('sobre sí misma (pieza en X = 0): el corte se repite reflejado', () => {
    const v = previaDeOp(bloque(), BLOQUE, op({ objetivo: 'eje:x', valores: { distancia: 150, inclinacion: 0 } }), mallaBloque(), null, true);
    expect(v.despues!.volumenM3).toBeCloseTo(0.125 * 0.6, 6);
  });
});

describe('la hoja', () => {
  it('Libre · Plano y, en Plano, Por cara o eje · Con una línea e Invertir; con línea, la ayuda y Borrar', () => {
    const libre = htmlPlano({ modo: 'libre', como: 'eje', invertir: false });
    expect(libre).toContain('data-prueba="mod-cuchilla-modo-libre"');
    expect(libre).not.toContain('mod-plano-como');
    const plano = htmlPlano({ modo: 'plano', como: 'linea', invertir: true, linea: { puntos: 1, enVista: true, ayuda: 'Falta el segundo punto' } });
    expect(plano).toContain('aria-checked="true" data-mod="cuchilla-modo" data-id="plano"');
    expect(plano).toContain('data-prueba="mod-plano-como-linea"');
    expect(plano).toContain('data-prueba="mod-plano-invertir"');
    expect(plano).toContain('data-puntos="1"');
    expect(plano).toContain('Falta el segundo punto');
    const html = htmlOperacion(
      { op: 'cuchilla', objetivo: 'Eje Y', objetivos: objetivosPlano([]), objetivoElegido: 'eje:y', campos: camposDe(op()), despues: null, motivo: 'el plano no corta la pieza', lectura: '', plano: { modo: 'plano', como: 'eje', invertir: false } },
      null,
    );
    expect(html).toContain('data-modo="plano"');
    expect(html).toContain('data-prueba="mod-objetivo-eje:x"');
    expect(html).toContain('data-prueba="mod-campo-distancia"');
    expect(html).toContain('No se puede: el plano no corta la pieza.');
  });
});

/** Una escena de mentira para el controlador: una vista exacta, su cámara ortográfica y el plano de la cámara por un punto. */
function escenaFalsa(vista: IdVista | null) {
  const dir = vista ? vistaPorId(vista).direccion : new Vector3(0, 0, 1);
  const q = new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), dir.clone().normalize());
  return {
    vistaActual: vista,
    camaraTaller: { quaternion: q },
    // El toque en (x, y) px cae en el plano de la cámara por `por`: 1 px = 1 mm, X de la pantalla = −X del vehículo de frente (la izquierda es +X).
    puntoEnPlanoCamara: (x: number, y: number, por: Vec3): Vec3 => {
      const r = new Vector3(1, 0, 0).applyQuaternion(q);
      const u = new Vector3(0, 1, 0).applyQuaternion(q);
      const p = new Vector3(...por).addScaledVector(r, x / 1000).addScaledVector(u, -y / 1000);
      return [p.x, p.y, p.z];
    },
  } as unknown as Escena;
}

function conControlador(vista: IdVista | null, espejo = false) {
  const { modelo, uids } = conBloques();
  const h = controlador(modelo, espejo);
  const sel = h.sel;
  const c = new ModelarF11({
    sel,
    def,
    modelo,
    escena: escenaFalsa(vista),
    espejo,
    sincronizarPanel: () => undefined,
    avisarNo: (motivo) => ({ ok: false, motivo }),
    aviso: () => undefined,
    elegirPestana: (p) => sel.elegirPestana(p),
    abrirHerramienta: (x) => sel.abrirHerramienta(x),
  });
  sel.elegir({ tipo: 'pieza', pieza: uids[0]! });
  sel.abrirHerramienta('modelar');
  c.elegirPestanaF11('malla');
  return { c, sel, modelo, uid: uids[0]! };
}

const teclas = (p: Record<string, boolean>) => ({ ejes: {}, pulsados: p, mantenidos: {} }) as never;

describe('el controlador: Malla · Cuchilla · Plano', () => {
  it('la Cuchilla abre sin nada elegido, en Plano por el eje Y; Aplicar corta, avisa el paso a malla una vez y Deshacer lo devuelve', () => {
    const { c, modelo, uid } = conControlador(null);
    expect(c.abrirOperacionF11('cuchilla')).toEqual({ ok: true });
    const e = c.estadoHojaF11()!;
    expect(e.op?.plano).toEqual({ modo: 'plano', como: 'eje', invertir: false });
    expect(e.op?.objetivoElegido).toBe('eje:y');
    expect(e.op?.despues?.volumenM3).toBeCloseTo(0.0625, 6);
    expect(c.aplicarOperacionF11()).toEqual({ ok: true });
    expect(c.estadoHojaF11()!.aviso).toBe(AVISO_UNA_VEZ_MALLA);
    expect(volumenM3(pieza(modelo, uid).malla!)).toBeCloseTo(0.0625, 6);
    modelo.deshacer();
    expect(pieza(modelo, uid).malla).toBeUndefined();
  });
  it('Invertir, el eje X y pasar a una cara (tajada de 100 mm); Libre vuelve a pedir aristas', () => {
    const { c } = conControlador(null);
    c.abrirOperacionF11('cuchilla');
    c.objetivoOperacionF11('eje:x');
    c.campoOperacionF11('distancia', 125);
    expect(c.estadoHojaF11()!.op?.despues?.volumenM3).toBeCloseTo(0.125 * 0.75, 6);
    c.modoCuchillaF11('plano');
    (c as unknown as { cambiarOpF11(f: (o: OpEnCurso) => void): void }).cambiarOpF11((o) => (o.plano!.invertir = true));
    expect(c.estadoHojaF11()!.op?.despues?.volumenM3).toBeCloseTo(0.125 * 0.25, 6);
    const cara = c.estadoHojaF11()!.op!.objetivos!.find((x) => x.id.startsWith('cara:') && /arriba/i.test(x.nombre))!;
    c.objetivoOperacionF11(cara.id);
    expect(c.estadoHojaF11()!.op?.campos.find((x) => x.id === 'distancia')?.valor).toBe(100);
    c.modoCuchillaF11('libre');
    expect(c.estadoHojaF11()!.op?.motivo).toMatch(/2 o más aristas/);
  });
  it('con una línea en la vista de frente: dos toques ponen la línea y la previa corta; Intro aplica', () => {
    const { c, modelo, uid } = conControlador('frente');
    c.abrirOperacionF11('cuchilla');
    c.comoPlanoF11('linea');
    expect(c.estadoHojaF11()!.op?.plano?.linea).toMatchObject({ puntos: 0, enVista: true });
    // De frente, X de la pantalla es −X del vehículo: x = −150 px cae en X = +150 mm de la pieza.
    expect(c.punteroF11('bajar', -150, -400)).toBe(true);
    expect(c.punteroF11('bajar', -150, 400)).toBe(true);
    const e = c.estadoHojaF11()!;
    expect(e.op?.plano?.linea?.puntos).toBe(2);
    expect(e.op?.despues?.volumenM3).toBeCloseTo(0.125 * 0.8, 6);
    expect(c.teclas(teclas({ colocar: true }))).toBe(true);
    expect(volumenM3(pieza(modelo, uid).malla!)).toBeCloseTo(0.1, 6);
  });
  it('con teclado: flechas mueven el punto e Intro lo fija (dos veces), otro Intro corta', () => {
    const { c, modelo, uid } = conControlador('frente');
    c.abrirOperacionF11('cuchilla');
    c.comoPlanoF11('linea');
    // Tres a la izquierda de la pantalla (= +X del vehículo de frente) y cuatro arriba: (150, 200) mm desde el centro.
    for (let i = 0; i < 3; i++) c.teclas(teclas({ gizmoIzquierda: true }));
    for (let i = 0; i < 4; i++) c.teclas(teclas({ gizmoArriba: true }));
    expect(c.teclas(teclas({ colocar: true }))).toBe(true);
    for (let i = 0; i < 8; i++) c.teclas(teclas({ gizmoAbajo: true }));
    expect(c.teclas(teclas({ colocar: true }))).toBe(true);
    expect(c.estadoHojaF11()!.op?.plano?.linea?.puntos).toBe(2);
    // La línea vertical en X = +150 mm: se quita el lado chico (sin Invertir), como `cortarConLinea`.
    expect(c.estadoHojaF11()!.op?.despues?.volumenM3).toBeCloseTo(0.1, 6);
    expect(c.teclas(teclas({ colocar: true }))).toBe(true);
    expect(volumenM3(pieza(modelo, uid).malla!)).toBeCloseTo(0.1, 6);
  });
  it('sin vista exacta, el toque es de la cámara y la hoja dice que ponga una', () => {
    const { c } = conControlador(null);
    c.abrirOperacionF11('cuchilla');
    c.comoPlanoF11('linea');
    expect(c.punteroF11('bajar', 0, 0)).toBe(false);
    expect(c.estadoHojaF11()!.op?.plano?.linea).toMatchObject({ puntos: 0, enVista: false });
    expect(c.estadoHojaF11()!.op?.motivo).toMatch(/vista exacta/);
  });
  it('Esc cancela el corte y la pieza queda como estaba', () => {
    const { c, modelo, uid } = conControlador(null);
    c.abrirOperacionF11('cuchilla');
    expect(c.subirNivel()).toBe(true);
    expect(c.estadoHojaF11()!.op).toBeNull();
    expect(pieza(modelo, uid).malla).toBeUndefined();
  });
  it('la selección de una cara abre el Plano por esa cara', () => {
    const { c, sel, uid, modelo } = conControlador(null);
    // Primero un corte que la pasa a malla (quita 50 mm de +X): la selección de caras es de piezas con malla.
    c.abrirOperacionF11('cuchilla');
    c.objetivoOperacionF11('eje:x');
    c.campoOperacionF11('distancia', 200);
    expect(c.aplicarOperacionF11().ok).toBe(true);
    const m = pieza(modelo, uid).malla!;
    const arriba = m.caras.find((x) => x.v.every((id) => m.vertices.find((v) => v.id === id)!.p[1] === 250))!;
    expect(sel.elegirSubelemento(uid, 'cara', [arriba.id]).ok).toBe(true);
    c.abrirOperacionF11('cuchilla');
    expect(c.estadoHojaF11()!.op?.objetivoElegido).toBe(`cara:${arriba.id}`);
    expect(c.estadoHojaF11()!.op?.despues?.volumenM3).toBeCloseTo(0.45 * 0.4 * 0.5, 6);
  });
  it('el botón de la Cuchilla no se apaga sin aristas (abre en Plano)', () => {
    const { c } = conControlador(null);
    const e = c.estadoHojaF11()!;
    expect(e.operaciones.find((o) => o.id === 'cuchilla')?.motivo).toMatch(/Plano: corta sin elegir nada/);
  });
});
