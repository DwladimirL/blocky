// F16 · BL-T16-CONTRATOS (D-140, D-144): las acciones nuevas de la entrada y de la barra. Sin enganchar, nada cambia; enganchadas, solo en su contexto.
import { describe, expect, it } from 'vitest';
import { BOTONES, BOTONES_F16, DESCRIPCION_ACCIONES, TECLAS_F16, TECLAS_F16_DE_CONTEXTO, type BotonEntrada } from '../../../src/contratos/entrada';
import type { GuiaEncaje } from '../../../src/contratos/conectores';
import { accionesDibujarPara, accionesMoldearPara, asasDeRasgo, rasgoSigueElegible, MOTIVO_LLEGA_EN_F16, PESTANAS_MODELAR_F11, PESTANAS_MODELAR_F16, pestanasModelarF16, type SeleccionTaller } from '../../../src/contratos/seleccion';
import { BLOQUE_CON_HUECO_EJEMPLO, CARRO_F16_EJEMPLO, CATALOGO_EJEMPLO, FONDO_HUECO_EJEMPLO, FORMAS_EJEMPLO } from '../../../src/contratos/ejemplos';
import { atajosDelModo, hojaDeAtajos } from '../../../src/entrada/atajos';
import { EstadoEntrada, tablasDeTeclas } from '../../../src/entrada/entrada';

const SIN = { ctrl: false, shift: false };
const MAYUS = { ctrl: false, shift: true };
const ALT = { ctrl: false, shift: false, alt: true };
const pulsados = (e: EstadoEntrada): BotonEntrada[] => {
  const p = e.leer(1).pulsados;
  return BOTONES.filter((b) => p[b]);
};
/** Lo que pulsa una tecla que baja y sube. */
function toque(e: EstadoEntrada, codigo: string, mod: Parameters<EstadoEntrada['procesarTecla']>[2] = SIN): BotonEntrada[] {
  e.procesarTecla(codigo, true, mod);
  const r = pulsados(e);
  e.procesarTecla(codigo, false, { ...mod, alt: false } as typeof SIN);
  e.leer(2);
  return r;
}
const TOQUES: [string, typeof SIN & { alt?: boolean }, BotonEntrada, BotonEntrada][] = [
  ['BracketRight', SIN, 'siguientePunto', 'encajeSiguiente'],
  ['BracketLeft', SIN, 'anteriorPunto', 'encajeAnterior'],
  ['KeyR', SIN, 'rotar', 'encajeGirar'],
  ['KeyR', MAYUS, 'rotarInverso', 'encajeGirarInverso'],
  ['AltLeft', ALT, 'sinGrilla', 'encajeSuelto'],
];

describe('teclas', () => {
  it('cada botón tiene tecla y descripción, y las que ya tenían uso están declaradas de contexto', () => {
    expect(Object.keys(TECLAS_F16).sort()).toEqual([...BOTONES_F16].sort());
    for (const b of BOTONES_F16) expect(BOTONES).toContain(b);
    const { taller } = tablasDeTeclas();
    // Mayús + R es del gizmo (F9) y C elige caras con la malla abierta (F11): no están en la tabla de siempre.
    const usadas = new Set([...Object.keys(taller), 'Shift+KeyR', 'KeyC']);
    const deF16 = Object.values(TECLAS_F16).flat() as string[];
    expect([...new Set(deF16.filter((t) => usadas.has(t)))].sort()).toEqual([...TECLAS_F16_DE_CONTEXTO].sort());
    // Solo [ ] se repiten: conector con una pieza en la mano, hondo con «Dibujar» abierto.
    expect(deF16.filter((t, i) => deF16.indexOf(t) !== i).sort()).toEqual(['BracketLeft', 'BracketRight']);
  });
  it('sin enganchar, cada tecla hace lo de siempre y E nada', () => {
    const e = new EstadoEntrada();
    for (const [c, m, siempre] of TOQUES) expect(toque(e, c, m)).toEqual([siempre]);
    expect(e.procesarTecla('KeyE', true, SIN)).toBe(false);
    e.fijarConsultaMano(() => null);
    for (const [c, m, siempre] of TOQUES) expect(toque(e, c, m)).toEqual([siempre]);
  });
  it('con una pieza en la mano guiada por un conector o la cuadrícula, son del encaje', () => {
    const e = new EstadoEntrada();
    for (const guia of ['conector', 'cuadricula'] as GuiaEncaje[]) {
      e.fijarConsultaMano(() => guia);
      for (const [c, m, , nueva] of TOQUES) expect(toque(e, c, m)).toEqual([nueva]);
    }
  });
  it('en superficie suelta, R sigue girando 15° y lo demás es del encaje', () => {
    const e = new EstadoEntrada();
    e.fijarConsultaMano(() => 'superficie');
    for (const [c, m, siempre, nueva] of TOQUES) expect(toque(e, c, m)).toEqual([c === 'KeyR' ? siempre : nueva]);
  });
  it('«Suelto» dura mientras se mantiene Alt, también si la mano pasa a superficie, y se suelta al subir', () => {
    const e = new EstadoEntrada();
    let guia: GuiaEncaje = 'conector';
    e.fijarConsultaMano(() => guia);
    e.procesarTecla('AltLeft', true, ALT);
    expect(e.leer(1).botones.encajeSuelto).toBe(true);
    guia = 'superficie';
    e.procesarTecla('AltLeft', true, ALT, true);
    const a = e.leer(2);
    expect([a.botones.encajeSuelto, a.botones.sinGrilla]).toEqual([true, false]);
    e.procesarTecla('AltLeft', false, SIN);
    expect(e.leer(3).botones.encajeSuelto).toBe(false);
  });
  it('mantener la tecla no repite; con Ctrl, en la prueba y en la Vía no hay encaje ni dibujo', () => {
    const e = new EstadoEntrada();
    e.fijarConsultaMano(() => 'conector');
    e.fijarConsultaDibujar(() => true);
    e.procesarTecla('BracketRight', true, SIN, true);
    expect(pulsados(e)).toEqual([]);
    const nuevos = (bs: BotonEntrada[]) => bs.filter((b) => (BOTONES_F16 as readonly string[]).includes(b));
    for (const c of ['KeyE', 'KeyR', 'BracketRight']) expect(nuevos(toque(e, c, { ctrl: true, shift: false }))).toEqual([]);
    e.fijarModoVia(true);
    for (const c of ['KeyE', 'KeyR', 'BracketRight', 'AltLeft']) expect(nuevos(toque(e, c))).toEqual([]);
    e.fijarModoVia(false);
    e.cambiarPerfil({ modo: 'manejo', vehiculo: 'tierra' });
    for (const c of ['KeyE', 'KeyR', 'BracketRight', 'AltLeft']) expect(nuevos(toque(e, c))).toEqual([]);
  });
  it('E dibuja solo si se puede dibujar en lo elegido', () => {
    const e = new EstadoEntrada();
    e.fijarConsultaDibujar(() => false);
    expect(toque(e, 'KeyE')).toEqual([]);
    e.fijarConsultaDibujar(() => true);
    expect(toque(e, 'KeyE')).toEqual(['dibujar']);
  });
  it('con «Dibujar» abierto, C, [ ] e I son suyas; cerrado, no', () => {
    const e = new EstadoEntrada();
    let abierto = true;
    e.fijarConsultaDibujoAbierto(() => abierto);
    e.fijarModelarMalla(true);
    const todas = () => ['KeyC', 'BracketRight', 'BracketLeft', 'KeyI'].map((c) => toque(e, c));
    expect(todas()).toEqual([['dibujarCaraSiguiente'], ['dibujarHondoMas'], ['dibujarHondoMenos'], ['dibujarInvertir']]);
    e.procesarTecla('BracketRight', true, SIN, true);
    expect(pulsados(e)).toEqual(['dibujarHondoMas']);
    abierto = false;
    expect(todas()).toEqual([['subelementoCara'], ['siguientePunto'], ['anteriorPunto'], []]);
  });
  it('las de «Dibujar» no pisan las del Pincel, ni las de copiar, ni las de la prueba o la Vía', () => {
    const e = new EstadoEntrada();
    let pestana: 'dibujar' | 'pincel' = 'pincel';
    e.fijarConsultaPincel(() => pestana === 'pincel');
    e.fijarConsultaDibujoAbierto(() => pestana === 'dibujar');
    const deDibujar = () =>
      [SIN, MAYUS, { ctrl: true, shift: false }, ALT].flatMap((m) => ['KeyC', 'BracketRight', 'BracketLeft', 'KeyI'].flatMap((c) => toque(e, c, m))).filter((b) => b.startsWith('dibujar'));
    expect([toque(e, 'BracketRight'), toque(e, 'BracketRight', MAYUS), toque(e, 'BracketLeft'), toque(e, 'BracketLeft', MAYUS)]).toEqual([['pincelRadioMas'], ['pincelFuerzaMas'], ['pincelRadioMenos'], ['pincelFuerzaMenos']]);
    expect(deDibujar()).toEqual([]);
    pestana = 'dibujar';
    // Abierto, solo las teclas sin modificadores: Mayús + [ ], Ctrl + C y Alt siguen con lo suyo.
    expect(deDibujar()).toEqual(['dibujarCaraSiguiente', 'dibujarHondoMas', 'dibujarHondoMenos', 'dibujarInvertir']);
    expect(toque(e, 'KeyC', { ctrl: true, shift: false })).toEqual(['copiar']);
    e.fijarModoVia(true);
    expect(deDibujar()).toEqual([]);
    e.fijarModoVia(false);
    e.cambiarPerfil({ modo: 'manejo', vehiculo: 'tierra' });
    expect(deDibujar()).toEqual([]);
  });
  it('con toque: cada una se pulsa una vez y «Suelto» se mantiene', () => {
    const e = new EstadoEntrada();
    for (const b of BOTONES_F16) {
      e.pulsarUnaVez(b);
      expect(pulsados(e)).toEqual([b]);
    }
    e.botonTactil('encajeSuelto', true);
    e.leer(1);
    expect(e.leer(2).botones.encajeSuelto).toBe(true);
    e.botonTactil('encajeSuelto', false);
    expect(e.leer(3).botones.encajeSuelto).toBe(false);
  });
});

describe('la hoja «?»', () => {
  const acciones = (h: ReturnType<typeof hojaDeAtajos>) => h.flatMap((g) => g.filas.map((f) => f.accion)).filter((a) => (BOTONES_F16 as readonly string[]).includes(a));
  it('no lista las teclas de un frente que aún no funciona, y sí al encenderlo', () => {
    expect(acciones(hojaDeAtajos('taller'))).toEqual([]);
    expect(acciones(hojaDeAtajos('taller', new Set(['dibujar']))).sort()).toEqual(BOTONES_F16.filter((b) => b.startsWith('dibujar')).sort());
    expect(acciones(hojaDeAtajos('taller', new Set(['encajar']))).sort()).toEqual(BOTONES_F16.filter((b) => b.startsWith('encaje')).sort());
    expect(atajosDelModo('taller').find((f) => f.accion === 'encajeSuelto')?.teclas).toEqual(['Alt']);
    expect(DESCRIPCION_ACCIONES.encajeGirar.texto).toContain('90°');
  });
});

describe('«Dibujar» en la barra y en Modelar', () => {
  const g = CARRO_F16_EJEMPLO;
  const para = (s: SeleccionTaller, f16?: { listas?: readonly ['dibujar'] }) => accionesDibujarPara(s, g, CATALOGO_EJEMPLO, { f11: {}, ...(f16 ? { f16 } : {}) });
  const pieza = (uid: string): SeleccionTaller => ({ tipo: 'pieza', pieza: uid });
  const caras = (ids: number[]): SeleccionTaller => ({ tipo: 'subelemento', pieza: 'b1', clase: 'cara', ids });
  const LISTA = { listas: ['dibujar'] as const };
  it('sin el contexto de F16, las mismas acciones de siempre', () => {
    for (const s of [pieza('b2'), pieza('r1'), caras([FONDO_HUECO_EJEMPLO]), { tipo: 'nada' } as const]) expect(para(s)).toEqual(accionesMoldearPara(s, g, CATALOGO_EJEMPLO, { f11: {} }));
  });
  it('en una pieza que admite malla va antes de Modelar; en una rueda no sale', () => {
    const ids = para(pieza('b2'), LISTA).map((a) => a.id);
    expect(ids[ids.indexOf('modelar') - 1]).toBe('dibujar');
    expect(para(pieza('b2'), LISTA).find((a) => a.id === 'dibujar')).toMatchObject({ disponible: true, etiqueta: 'Dibujar', boton: 'dibujar' });
    expect(para(pieza('b2'), {}).find((a) => a.id === 'dibujar')).toMatchObject({ disponible: false, motivo: MOTIVO_LLEGA_EN_F16 });
    expect(para(pieza('r1'), LISTA).some((a) => a.id === 'dibujar')).toBe(false);
  });
  it('con una cara elegida sale; con dos, apagada con su motivo', () => {
    expect(para(caras([FONDO_HUECO_EJEMPLO]), LISTA).find((a) => a.id === 'dibujar')?.disponible).toBe(true);
    const dos = BLOQUE_CON_HUECO_EJEMPLO.caras.slice(0, 2).map((c) => c.id);
    expect(para(caras(dos), LISTA).find((a) => a.id === 'dibujar')?.motivo).toBe('Elige una sola cara para dibujar en ella.');
  });
  it('un dibujo elegido: existe mientras esté en su pieza, no tiene barra y sus asas dependen de la forma', () => {
    const s = { tipo: 'rasgo', pieza: 'b1', rasgo: 'r1' } as const;
    expect(rasgoSigueElegible(s, g)).toBe(true);
    expect(rasgoSigueElegible({ ...s, rasgo: 'r2' }, g)).toBe(false);
    expect(rasgoSigueElegible({ ...s, pieza: 'b2' }, g)).toBe(false);
    expect(accionesDibujarPara(s, g, CATALOGO_EJEMPLO, { f16: LISTA })).toEqual([]);
    expect(FORMAS_EJEMPLO.filter((f) => !asasDeRasgo(f).includes('alto')).map((f) => (f.tipo === 'sello' ? f.sello : f.tipo))).toEqual(['circulo', 'tornillo', 'letra']);
  });
  it('la pestaña Dibujar va primera y solo en piezas que admiten malla; las de hoy no cambian', () => {
    expect(PESTANAS_MODELAR_F16).toEqual(['dibujar', 'forma', 'malla', 'pincel', 'caja']);
    expect(PESTANAS_MODELAR_F11).toEqual(['forma', 'malla', 'pincel', 'caja']);
    const de = (uid: string) => {
      const p = g.piezas.find((x) => x.uid === uid)!;
      return pestanasModelarF16(p, CATALOGO_EJEMPLO.piezas.find((d) => d.id === p.tipo));
    };
    expect(de('b2')[0]).toBe('dibujar');
    expect(de('r1')).not.toContain('dibujar');
  });
});
