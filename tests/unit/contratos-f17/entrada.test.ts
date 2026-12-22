// F17 · BL-T17-CONTRATOS (D-148, D-149, D-152): las teclas de la mesa, de las medidas y de la guía. Sin enganchar, nada cambia; enganchadas, solo en su contexto.
import { describe, expect, it } from 'vitest';
import { BOTONES, BOTONES_F17, DESCRIPCION_ACCIONES, TECLAS_F16, TECLAS_F17, TECLAS_F17_DE_CONTEXTO, type BotonEntrada, type EstadoTeclaMesa } from '../../../src/contratos/entrada';
import { MOTOR_CHICO_EJEMPLO, MOTOR_CHICO_EN_CONJUNTO_EJEMPLO } from '../../../src/contratos/ejemplos';
import { accionesConjuntoPara, conjuntoSigueElegible, gizmoEnReposo, MOTIVO_LLEGA_EN_F17, PASO_GIZMO_M, PASO_MOVER_MESA_M, piezasDeSeleccionConjunto, seleccionAlTocar } from '../../../src/contratos/seleccion';
import { nombreConjuntoBienFormado, piezasDeConjunto, vehiculoParcial } from '../../../src/contratos/vehiculo';
import { hojaDeAtajos } from '../../../src/entrada/atajos';
import { EstadoEntrada, tablasDeTeclas } from '../../../src/entrada/entrada';

const SIN = { ctrl: false, shift: false };
const MAYUS = { ctrl: false, shift: true };
type Mod = Parameters<EstadoEntrada['procesarTecla']>[2];
const deF17 = (b: string) => (BOTONES_F17 as readonly string[]).includes(b);
function toque(e: EstadoEntrada, codigo: string, mod: Mod = SIN, repetida = false): BotonEntrada[] {
  e.procesarTecla(codigo, true, mod, repetida);
  const p = e.leer(1).pulsados;
  e.procesarTecla(codigo, false, mod);
  e.leer(2);
  return BOTONES.filter((b) => p[b]);
}
/** Cada tecla de F17 con sus modificadores. */
const TECLAS = [...new Set(Object.values(TECLAS_F17).flat() as string[])].map((t) => ({ codigo: t.replace('Shift+', ''), mod: t.startsWith('Shift+') ? MAYUS : SIN }));
function enganchada(): EstadoEntrada {
  const e = new EstadoEntrada();
  e.fijarConsultaMesa(() => 'abrir');
  e.fijarConsultaMedidas(() => true);
  e.fijarConsultaGuia(() => true);
  return e;
}

describe('teclas de F17', () => {
  it('cada botón tiene tecla y descripción, y las que ya tenían uso en el taller están declaradas de contexto', () => {
    expect(Object.keys(TECLAS_F17)).toEqual([...BOTONES_F17]);
    for (const b of BOTONES_F17) expect([BOTONES.includes(b), DESCRIPCION_ACCIONES[b].texto.length > 0]).toEqual([true, true]);
    const usadas = new Set(Object.keys(tablasDeTeclas().taller));
    const todas = Object.values(TECLAS_F17).flat() as string[];
    expect([...new Set(todas.filter((t) => usadas.has(t)))].sort()).toEqual([...TECLAS_F17_DE_CONTEXTO].sort());
    // Ninguna es de las de encajar o dibujar, y entre ellas solo se repite K: abre la mesa o sale de ella.
    const deF16 = new Set(Object.values(TECLAS_F16).flat() as string[]);
    expect(todas.filter((t) => deF16.has(t))).toEqual([]);
    expect(todas.filter((t, i) => todas.indexOf(t) !== i)).toEqual(['KeyK']);
  });
  it('sin enganchar, y enganchadas con nada que hacer, cada tecla hace lo de siempre', () => {
    const e = new EstadoEntrada();
    const antes = TECLAS.map(({ codigo, mod }) => [e.procesarTecla(codigo, true, mod), e.procesarTecla(codigo, false, mod), toque(e, codigo, mod)]);
    expect(antes.flat(2).filter((b) => typeof b === 'string' && deF17(b))).toEqual([]);
    e.fijarConsultaMesa(() => null);
    e.fijarConsultaMedidas(() => false);
    e.fijarConsultaGuia(() => false);
    expect(TECLAS.map(({ codigo, mod }) => [e.procesarTecla(codigo, true, mod), e.procesarTecla(codigo, false, mod), toque(e, codigo, mod)])).toEqual(antes);
  });
  it('enganchadas, cada una pulsa la suya, y K sale si la mesa está abierta', () => {
    const e = enganchada();
    for (const b of BOTONES_F17) {
      if (b === 'mesaSalir') continue;
      for (const t of TECLAS_F17[b]) expect(toque(e, t.replace('Shift+', ''), t.startsWith('Shift+') ? MAYUS : SIN)).toEqual([b]);
    }
    let mesa: EstadoTeclaMesa | null = 'salir';
    e.fijarConsultaMesa(() => mesa);
    expect(toque(e, 'KeyK')).toEqual(['mesaSalir']);
    mesa = null;
    expect(toque(e, 'KeyK')).toEqual([]);
  });
  it('mantener repite solo − y +; con Ctrl, en la prueba y en la Vía no hay ninguna', () => {
    const e = enganchada();
    expect(toque(e, 'Equal', SIN, true)).toEqual(['medidaMas']);
    for (const c of ['KeyK', 'KeyN', 'KeyQ']) expect(toque(e, c, SIN, true)).toEqual([]);
    const algunaDeF17 = (mod: Mod = SIN) => TECLAS.flatMap(({ codigo }) => toque(e, codigo, mod)).filter(deF17);
    expect(algunaDeF17({ ctrl: true, shift: false })).toEqual([]);
    e.fijarModoVia(true);
    expect(algunaDeF17()).toEqual([]);
    e.fijarModoVia(false);
    e.cambiarPerfil({ modo: 'manejo', vehiculo: 'tierra' });
    expect(algunaDeF17()).toEqual([]);
  });
  it('con el dedo, cada una se pulsa desde su botón en pantalla', () => {
    const e = new EstadoEntrada();
    for (const b of BOTONES_F17) {
      e.pulsarUnaVez(b, 'toque');
      expect(e.leer(1).pulsados[b]).toBe(true);
    }
  });
  it('la hoja «?» no lista ninguna hasta que su frente funciona', () => {
    const acciones = (h: ReturnType<typeof hojaDeAtajos>) => h.flatMap((g) => g.filas.map((f) => f.accion)).filter(deF17);
    for (const modo of ['taller', 'prueba', 'via'] as const) expect(acciones(hojaDeAtajos(modo))).toEqual([]);
    expect(acciones(hojaDeAtajos('taller', new Set(['mesa']))).sort()).toEqual(['mesaAbrir', 'mesaSalir']);
    expect(acciones(hojaDeAtajos('taller', new Set(['mesa', 'medidas', 'guia'])))).toHaveLength(BOTONES_F17.length);
  });
});

describe('un conjunto elegido (D-148)', () => {
  const g = MOTOR_CHICO_EN_CONJUNTO_EJEMPLO;
  const conjunto = { tipo: 'conjunto', conjunto: 'motor-1' } as const;
  it('desde afuera se elige entero; dentro de la mesa, solo sus piezas y de a una', () => {
    expect(seleccionAlTocar(g, 'd1')).toEqual(conjunto);
    expect(seleccionAlTocar(g, 'b1')).toEqual({ tipo: 'pieza', pieza: 'b1' });
    expect(seleccionAlTocar(g, 'd1', 'motor-1')).toEqual({ tipo: 'pieza', pieza: 'd1' });
    expect(seleccionAlTocar(g, 'b1', 'motor-1')).toEqual({ tipo: 'nada' });
    expect(seleccionAlTocar(g, 'z9')).toEqual({ tipo: 'nada' });
    // Una pieza que nombra un conjunto que no está se elige sola.
    expect(seleccionAlTocar({ ...g, conjuntos: [] }, 'd1')).toEqual({ tipo: 'pieza', pieza: 'd1' });
    expect(piezasDeSeleccionConjunto(conjunto, g)).toEqual(['m1', 'c1', 'd1', 'p1', 'k1', 'v1']);
    expect(piezasDeConjunto(g, 'motor-1')).toHaveLength(6);
  });
  it('su barra: «Abrir en la mesa» apagada hasta que exista, y nada si el conjunto ya no está', () => {
    expect(accionesConjuntoPara(conjunto, g).map((a) => [a.id, a.disponible])).toEqual([['mesa', false], ['duplicar', true], ['quitar', true], ['encuadrar', true]]);
    expect(accionesConjuntoPara(conjunto, g)[0]!.motivo).toBe(MOTIVO_LLEGA_EN_F17);
    expect(accionesConjuntoPara(conjunto, g, { f17: { listas: ['mesa'] } })[0]).toMatchObject({ disponible: true, boton: 'mesaAbrir' });
    expect(conjuntoSigueElegible(conjunto, MOTOR_CHICO_EJEMPLO)).toBe(false);
    expect(accionesConjuntoPara(conjunto, MOTOR_CHICO_EJEMPLO)).toEqual([]);
  });
  it('dentro de la mesa una pieza se mueve de a 25 mm; afuera, de a 0,5 m como siempre', () => {
    const reposo = (op?: { pasoPiezaM: number }) => gizmoEnReposo({ tipo: 'pieza', pieza: 'b1' }, g, () => undefined, { posicion: [0, 0, 0], orientacionGrados: [0, 0, 0] }, op)?.pasoM;
    expect([reposo(), reposo({ pasoPiezaM: PASO_MOVER_MESA_M })]).toEqual([PASO_GIZMO_M, 0.025]);
  });
  it('se ve solo lo de adentro, con las uniones que quedan entero dentro', () => {
    const v = vehiculoParcial(g, (p) => p.conjunto === 'motor-1');
    expect(v.piezas).toHaveLength(6);
    expect(v.uniones.map((u) => u.uid)).toEqual(['u2', 'u3', 'u4', 'u5', 'u6', 'u7']);
    expect([v.cables, v.controles.length]).toEqual([[], 1]);
    expect(vehiculoParcial(g, () => true)).toEqual(g);
  });
  it('su nombre es texto de otra persona: sin controles ni caracteres invisibles, y corto', () => {
    for (const bien of ['Motor chico', 'Motor de Ana 2', '4×4 ñandú']) expect(nombreConjuntoBienFormado(bien)).toBe(true);
    for (const mal of ['', '   ', 'x'.repeat(25), 'a\u0000b', 'a\u202eb', 'a\u2066b', 'a\u200bb', '\ufeffa', 7, null, {}]) expect(nombreConjuntoBienFormado(mal), JSON.stringify(mal)).toBe(false);
  });
});
