// BL-T11-ASAS (desvío 14 de BL-T11-ARREGLOS, BL-P9 `Pinceles.md` PI7): el Pincel entero con teclado. Espacio da un toque donde está el cursor (lo mismo que un
// toque con el dedo en ese punto, un paso de deshacer, con su reflejo si hay espejo), las flechas llevan el cursor por la superficie, [ ] el radio,
// Mayús + [ ] la fuerza y Tab sale de la escena. Ninguna tecla de antes cambia fuera de la pestaña Pincel.
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../../src/contratos/comunes';
import { BOTONES, BOTONES_F11, DESCRIPCION_ACCIONES } from '../../../src/contratos/entrada';
import { PASO_CURSOR_PINCEL_MM, TECLAS_F11, TECLAS_PINCEL_TECLADO } from '../../../src/contratos/seleccion';
import { hojaDeAtajos } from '../../../src/entrada/atajos';
import { EstadoEntrada } from '../../../src/entrada/entrada';
import { localAVehiculoMm } from '../../../src/editor/malla/pinceles';
import { puntoEnSuperficie } from '../../../src/ui/modelar/asas-operacion';
import { abierto, forma, pieza } from './comun';

/** Un Bloque subdividido una vez (vértices dentro de sus caras), con la pestaña Pincel abierta y un pincel grande. */
function conPincel(espejo = false, centrado = false) {
  const h = abierto(espejo);
  if (centrado) {
    // El Bloque sobre X = 0 del vehículo: el espejo lo refleja en sí mismo.
    const g = structuredClone(h.modelo.grafo);
    const p = g.piezas.find((x) => x.uid === h.uid)!;
    p.posicion = [0, p.posicion[1], p.posicion[2]];
    h.modelo.aplicarCambio(g);
  }
  h.c.elegirPestanaF11('malla');
  h.c.abrirOperacionF11('subdividir');
  expect(h.c.aplicarOperacionF11().ok).toBe(true);
  expect(h.c.elegirPestanaF11('pincel').ok).toBe(true);
  h.c.ajustarPincelF11(300, 0.8);
  return h;
}

/** El centro de la cara de arriba (mm, marco de la pieza) y el mismo punto en m en el marco del vehículo. */
function centroArriba(h: ReturnType<typeof conPincel>, corrido: Vec3 = [0, 0, 0]) {
  const p = pieza(h.modelo, h.uid);
  const ys = p.malla!.vertices.map((v) => v.p[1]);
  const local: Vec3 = [corrido[0], Math.max(...ys), corrido[2]];
  const veh = localAVehiculoMm(p, local);
  return { local, vehM: veh.map((x) => x / 1000) as Vec3 };
}

/** Una entrada con la pestaña Pincel abierta según el controlador, y lo elegido avisado (como hace el arranque). */
function entradaCon(h: ReturnType<typeof conPincel>) {
  const e = new EstadoEntrada();
  e.alPulsarBoton = null;
  e.fijarHaySeleccion(true);
  e.fijarConsultaPincel(() => h.c.pestanaF11 === 'pincel');
  let cuadro = 0;
  const pulsar = (codigo: string, mod = { ctrl: false, shift: false }) => {
    const usada = e.procesarTecla(codigo, true, mod);
    e.procesarTecla(codigo, false, mod);
    const a = e.leer(++cuadro);
    h.c.teclas(a);
    return { usada, a };
  };
  return { e, pulsar };
}

describe('contrato: las teclas del Pincel', () => {
  it('no suman botones: Espacio, [ ], Mayús + [ ] son los de F11 y las flechas los del gizmo; todos tienen descripción en la hoja «?»', () => {
    // Ningún botón nuevo en BOTONES (BL-MJ-5: no quedan huecos sin fijar): los del pincel siguen entre vistaLibre y copiar.
    // BL-T13-CIERRE-B suma uno (`abrirClima`, la tecla N del clima que pide el encargo), entre «enfocar» y «ver todo»: el pincel sigue sin sumar.
    // BL-T15-REPETICION suma los 11 de `BOTONES_REPETICION` (F15) en ese mismo hueco: el pincel sigue sin sumar.
    // BL-T16-CONTRATOS suma los 6 de encajar y dibujar de `BOTONES_F16` (uno es `encajeGirarInverso`, Mayús + R de D-140) en ese mismo hueco, y los 4 que pide el
    // diseño de BL-P13 (`dibujarCaraSiguiente`, `dibujarHondoMas`, `dibujarHondoMenos`, `dibujarInvertir`): el pincel sigue sin sumar.
    // BL-T17-CONTRATOS suma los 7 de `BOTONES_F17` (la mesa, las medidas y la guía del motor) en ese mismo hueco: el pincel sigue sin sumar.
    // BL-T17-VISTA suma uno (`verPorDentro`, la tecla X de la prueba) en ese mismo hueco: el pincel sigue sin sumar.
    // BL-T18-CONTRATOS suma los 9 de `BOTONES_F18` (el kit, separar, el buscador y las etapas) en ese mismo hueco: el pincel sigue sin sumar.
    // BL-T19-CONTRATOS suma los 7 de `BOTONES_F19` (las marchas, el camino y la caja) en ese mismo hueco: el pincel sigue sin sumar.
    // BL-T20-CONTRATOS suma los 13 de `BOTONES_F20` (árbol, ver, relacionar, mover el mecanismo, explotar, medir) después de los de F19.
    // BL-T24-CONTRATOS suma uno (`nitroso`, el óxido nitroso al manejar) después de los de F20: el pincel sigue sin sumar.
    expect(BOTONES).toHaveLength(157);
    const i = BOTONES.indexOf('subelementoVertice');
    expect(BOTONES.slice(i, i + BOTONES_F11.length)).toEqual([...BOTONES_F11]);
    for (const b of Object.keys(TECLAS_PINCEL_TECLADO)) {
      expect(BOTONES as readonly string[]).toContain(b);
      expect(DESCRIPCION_ACCIONES[b as keyof typeof DESCRIPCION_ACCIONES].texto.length).toBeGreaterThan(0);
    }
    for (const b of ['pincelToque', 'pincelRadioMenos', 'pincelRadioMas', 'pincelFuerzaMenos', 'pincelFuerzaMas'] as const) expect(TECLAS_PINCEL_TECLADO[b]).toEqual(TECLAS_F11[b]);
    expect(PASO_CURSOR_PINCEL_MM).toBe(10);
  });
  it('la hoja «?» del taller lista Espacio, Mayús + [ ] y las flechas del pincel con su contexto', () => {
    const filas = hojaDeAtajos('taller').flatMap((g) => g.filas);
    const con = (accion: string, contexto: RegExp) => filas.find((f) => f.accion === accion && contexto.test(f.contexto ?? ''));
    expect(con('pincelToque', /Pincel/)?.teclas).toContain('Espacio');
    expect(con('pincelFuerzaMas', /Pincel/)?.teclas).toContain('Mayús + ]');
    expect(con('gizmoDerecha', /pincel por la pieza/)?.teclas).toContain('→');
    expect(con('gizmoArriba', /asa N/)?.teclas).toContain('↑');
    expect(con('gizmoDerecha', /asa B/)?.teclas).toContain('→');
  });
});

describe('la entrada', () => {
  it('fuera del Pincel nada cambia: Espacio no hace nada en el taller, Mayús + ] es «punto siguiente», Tab recorre las asas; en la prueba Espacio frena', () => {
    const e = new EstadoEntrada();
    e.fijarHaySeleccion(true);
    e.fijarConsultaPincel(() => false);
    expect(e.procesarTecla('Space', true)).toBe(false);
    e.procesarTecla('BracketRight', true, { ctrl: false, shift: true });
    expect(e.leer(1).pulsados.siguientePunto).toBe(true);
    expect(e.procesarTecla('Tab', true)).toBe(true);
    expect(e.leer(2).pulsados.asaSiguiente).toBe(true);
    const m = new EstadoEntrada();
    m.fijarConsultaPincel(() => true);
    m.cambiarPerfil({ modo: 'manejo', vehiculo: 'tierra' });
    m.procesarTecla('Space', true);
    expect(m.leer(1).botones.frenar).toBe(true);
  });
  it('con el Pincel: Espacio = toque, [ ] = radio, Mayús + [ ] = fuerza, flechas = gizmoDerecha…, Tab es del navegador', () => {
    const e = new EstadoEntrada();
    e.fijarHaySeleccion(true);
    e.fijarConsultaPincel(() => true);
    const una = (codigo: string, shift = false) => {
      const usada = e.procesarTecla(codigo, true, { ctrl: false, shift });
      e.procesarTecla(codigo, false, { ctrl: false, shift });
      return { usada, p: e.leer(0).pulsados };
    };
    expect(una('Space').p.pincelToque).toBe(true);
    expect(una('BracketLeft').p.pincelRadioMenos).toBe(true);
    const f = una('BracketRight', true).p;
    expect(f.pincelFuerzaMas).toBe(true);
    expect(f.siguientePunto).toBe(false);
    expect(una('BracketLeft', true).p.pincelFuerzaMenos).toBe(true);
    expect(una('ArrowRight').p.gizmoDerecha).toBe(true);
    expect(una('Tab').usada).toBe(false);
    // La repetición del teclado (Espacio mantenido) da un toque por repetición.
    e.procesarTecla('Space', true, { ctrl: false, shift: false }, true);
    expect(e.leer(0).pulsados.pincelToque).toBe(true);
  });
});

describe('el pincel con teclado', () => {
  it('Espacio da el mismo resultado que un toque con el dedo en el mismo punto, y cada toque es un paso de deshacer', () => {
    // Con el dedo: el raycast de la escena da el centro de la cara de arriba.
    const dedo = conPincel();
    const pd = centroArriba(dedo);
    Object.assign(dedo.toque, { uid: dedo.uid, punto: pd.vehM, normal: [0, 1, 0] });
    const antes = forma(pieza(dedo.modelo, dedo.uid).malla);
    expect(dedo.c.punteroF11('bajar', 300, 200, true)).toBe(true);
    expect(dedo.c.punteroF11('subir', 300, 200)).toBe(true);
    const conDedo = forma(pieza(dedo.modelo, dedo.uid).malla);
    expect(conDedo).not.toEqual(antes);

    // Con el teclado: el cursor en ese punto y Espacio por la entrada de verdad.
    const tec = conPincel();
    const pt = centroArriba(tec);
    tec.c.ponerCursorPincelF11(pt.local);
    const { pulsar } = entradaCon(tec);
    expect(pulsar('Space').usada).toBe(true);
    expect(forma(pieza(tec.modelo, tec.uid).malla)).toEqual(conDedo);
    // Un paso de deshacer por toque.
    tec.modelo.deshacer();
    expect(forma(pieza(tec.modelo, tec.uid).malla)).toEqual(antes);
  });
  it('con espejo, el toque con teclado se refleja en X = 0 igual que el del dedo', () => {
    const dedo = conPincel(true, true);
    const pd = centroArriba(dedo, [200, 0, 150]);
    Object.assign(dedo.toque, { uid: dedo.uid, punto: pd.vehM, normal: [0, 1, 0] });
    dedo.c.punteroF11('bajar', 300, 200, true);
    dedo.c.punteroF11('subir', 300, 200);
    const tec = conPincel(true, true);
    tec.c.ponerCursorPincelF11(centroArriba(tec, [200, 0, 150]).local);
    expect(tec.c.toquePincelF11().ok).toBe(true);
    const m = forma(pieza(tec.modelo, tec.uid).malla)!;
    expect(m).toEqual(forma(pieza(dedo.modelo, dedo.uid).malla));
    // Sin espejo el mismo toque da otra malla, y con espejo la malla queda simétrica en X.
    const sin = conPincel(false, true);
    sin.c.ponerCursorPincelF11(centroArriba(sin, [200, 0, 150]).local);
    sin.c.toquePincelF11();
    expect(forma(pieza(sin.modelo, sin.uid).malla)).not.toEqual(m);
    const clave = (p: readonly number[]) => p.join(',');
    const puntos = new Set(m.vertices.map((v) => clave(v.p)));
    for (const v of m.vertices) expect(puntos.has(clave([-v.p[0], v.p[1], v.p[2]])), clave(v.p)).toBe(true);
  });
  it('el cursor arranca en la cara que mira a la cámara y las flechas lo llevan por la superficie (10 mm o al vértice cercano)', () => {
    const h = conPincel();
    const c0 = h.c.cursorPincelF11()!;
    const p = pieza(h.modelo, h.uid);
    expect(c0.normal[1]).toBeCloseTo(1, 6);
    const { pulsar } = entradaCon(h);
    pulsar('ArrowRight');
    const c1 = h.c.cursorPincelF11()!;
    const d = Math.hypot(c1.puntoMm[0] - c0.puntoMm[0], c1.puntoMm[1] - c0.puntoMm[1], c1.puntoMm[2] - c0.puntoMm[2]);
    expect(d).toBeGreaterThan(0.5);
    expect(d).toBeLessThanOrEqual(PASO_CURSOR_PINCEL_MM * 1.5 + 1e-6);
    // Sigue sobre la superficie.
    const s = puntoEnSuperficie(p.malla!, c1.puntoMm)!;
    expect(Math.hypot(...([0, 1, 2].map((i) => s.puntoMm[i]! - c1.puntoMm[i]!) as Vec3))).toBeLessThan(1e-6);
    // Muchas flechas hacia arriba de la pantalla: el cursor da la vuelta al borde y sigue pegado a la pieza.
    for (let i = 0; i < 80; i++) pulsar('ArrowUp');
    const c2 = h.c.cursorPincelF11()!;
    const s2 = puntoEnSuperficie(p.malla!, c2.puntoMm)!;
    expect(Math.hypot(...([0, 1, 2].map((i) => s2.puntoMm[i]! - c2.puntoMm[i]!) as Vec3))).toBeLessThan(1e-6);
  });
  it('[ ] cambian el radio y Mayús + [ ] la fuerza, de a 10 mm y 10 %', () => {
    const h = conPincel();
    const { pulsar } = entradaCon(h);
    pulsar('BracketRight');
    expect(h.c.estadoHojaF11()!.pincel!.radioMm).toBe(310);
    pulsar('BracketLeft', { ctrl: false, shift: true });
    expect(h.c.estadoHojaF11()!.pincel!.fuerza).toBeCloseTo(0.7, 6);
    pulsar('BracketRight', { ctrl: false, shift: true });
    pulsar('BracketRight', { ctrl: false, shift: true });
    expect(h.c.estadoHojaF11()!.pincel!.fuerza).toBeCloseTo(0.9, 6);
  });
});
