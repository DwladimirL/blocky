// F8 tanda 4 (BL-T8-TRAZO): la pantalla del trazo (`ModoVia.md` V4 y V5) en HTML puro, los chips y el toque sobre los puntos.
import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { RADIO_MIN_M } from '../../../src/contratos/rieles';
import { EditorVia, RADIO_TOQUE_PUNTO_PX } from '../../../src/rieles/editor-via';
import { chipsDe, marcasDeTrazos, ModoVia, type EscenaParaVia } from '../../../src/editor/modo-via';
import { htmlHojaVia, htmlPaletaVia, vistaDe } from '../../../src/ui/modo-via';
import { dibujarEjemplo } from './ayudas';

describe('hoja «Trazo libre · N puntos»', () => {
  it('la paleta tiene «Trazo» entre los tramos fijos y «Quitar»; la hoja vacía lo nombra', () => {
    const p = htmlPaletaVia();
    expect(p).toContain('data-tramo="trazo"');
    expect(p.indexOf('data-tramo="pendiente"')).toBeLessThan(p.indexOf('data-tramo="trazo"'));
    expect(p.indexOf('data-tramo="trazo"')).toBeLessThan(p.indexOf('data-tramo="quitar"'));
    expect(htmlHojaVia(vistaDe(new EditorVia()))).toContain('O dibújala con <strong>Trazo</strong>');
  });

  it('V4: título con los puntos, ayuda, Vía · Puntos · Radio mín. · Pendiente máx. con su unidad, el punto elegido y el pie', () => {
    const ed = dibujarEjemplo();
    const v = vistaDe(ed);
    expect(v.estado).toBe('trazo');
    const h = htmlHojaVia(v);
    for (const t of ['Trazo libre · 5 puntos', 'Toca el suelo para sumar un punto; arrastra uno para moverlo.', '>Vía<', '>Puntos<', '>Radio mín.<', '>Pendiente máx.<', '>%<', '>puntos<', 'Punto 5', 'data-via="punto-altura-mas"', 'data-via="punto-mas"', 'data-via="punto-quitar"', 'data-via="trazo-listo"']) expect(h).toContain(t);
    expect(h).not.toContain('via-aviso');
    expect(h).not.toContain('bl-peor');
  });

  it('con un solo punto, las cifras que aún no existen salen «—» con su motivo, nunca 0', () => {
    const ed = new EditorVia();
    ed.elegir('trazo');
    ed.anadirPunto([0, 0, 0]);
    const h = htmlHojaVia(vistaDe(ed));
    expect(h).toContain('Trazo libre · 1 punto');
    expect(h).toContain('falta el 2.º punto');
    expect(h).toContain('—');
  });

  it('V5: con la curva cerrada, aviso con cuántos segmentos y qué punto mover, Radio mín. en rojo y chip con la cifra', () => {
    const ed = dibujarEjemplo();
    ed.moverPunto(ed.trazoActivo!, 2, [26, 0, 10]);
    const v = vistaDe(ed);
    expect(v.estado).toBe('aviso');
    const h = htmlHojaVia(v);
    expect(h).toContain('<strong>El trazo no guía</strong>');
    expect(h).toMatch(/segmentos? fuera de medida/);
    expect(h).toContain('separa el punto 3');
    expect(h).toContain(`mínimo <strong>${RADIO_MIN_M} m</strong>`);
    expect(h).toMatch(/bl-stats__fila bl-peor[^>]*>[\s\S]*Radio mín\./);
    const chips = chipsDe(ed, null);
    expect(chips.filter((c) => c.clase === 'no-guia').map((c) => c.texto)).toEqual([expect.stringMatching(/^Curva muy cerrada · radio [\d,]+ m$/)]);
    expect(marcasDeTrazos(ed)).toHaveLength(1);
  });
});

/** Un lienzo de mentira: guarda los oyentes para dispararlos a mano. */
function lienzoFalso() {
  const oyentes: Record<string, ((e: unknown) => void)[]> = {};
  const el = {
    addEventListener: (t: string, f: (e: unknown) => void) => (oyentes[t] ??= []).push(f),
    parentElement: null as unknown,
  };
  const padre = { addEventListener: (t: string, f: (e: unknown) => void) => (oyentes[`padre:${t}`] ??= []).push(f) };
  el.parentElement = padre;
  return { el, disparar: (t: string, e: object) => (oyentes[t] ?? []).forEach((f) => f({ target: el, stopPropagation() {}, preventDefault() {}, ...e })) };
}

describe('tocar y arrastrar los puntos del trazo', () => {
  // La pantalla de mentira: 1 m = 10 px, X del mundo → x de la pantalla, Z → y.
  const escena = {
    raycastSuelo: (x: number, y: number) => ({ x: x / 10, y: 0, z: y / 10 }),
    aPantalla: (p: [number, number, number]) => ({ x: p[0] * 10, y: p[2] * 10 }),
    girarOrbita() {},
    enfocar() {},
    ponerVista() {},
    verVistaLibre() {},
    camaraTaller: { position: new Vector3() },
    orbita: { target: new Vector3(), update() {} },
  } as unknown as EscenaParaVia;
  const ui = { mostrar() {}, pintar() {}, fijarChips() {}, fijarPuntos() {}, moverChips() {} };
  const dibujo = { mostrarEditor() {}, mostrarFantasma() {}, mostrarExtremos() {}, marcarQuitar() {}, marcarSegmentos() {}, cajaVia: { isEmpty: () => true } };

  it(`un toque a ${RADIO_TOQUE_PUNTO_PX} px o menos de un punto lo elige sin sumar otro; más lejos, suma uno al final`, () => {
    const ed = dibujarEjemplo();
    const l = lienzoFalso();
    const m = new ModoVia(ed, escena, l.el as unknown as HTMLElement, ui as never, dibujo as never);
    m.abrir();
    expect(m.puntoEn(220 + 15, 100)).toMatchObject({ numero: 3 });
    expect(m.puntoEn(220 + 30, 100)).toBeNull();
    l.disparar('padre:pointerdown', { clientX: 225, clientY: 102, pointerId: 1, pointerType: 'touch' });
    m.soltarPunto();
    expect(ed.puntoElegido).toBe(2);
    expect((ed.via.tramos[0]!.forma as { puntos: unknown[] }).puntos).toHaveLength(5);
    m.tocar([20, 0, 26], true);
    expect((ed.via.tramos[0]!.forma as { puntos: unknown[] }).puntos).toHaveLength(6);
  });

  it('arrastrar el punto 3 lo mueve y suelta en un paso de deshacer; soltar (dedo fuera, foco perdido) deja el punto donde quedó', () => {
    const ed = dibujarEjemplo();
    const l = lienzoFalso();
    const m = new ModoVia(ed, escena, l.el as unknown as HTMLElement, ui as never, dibujo as never);
    m.abrir();
    l.disparar('padre:pointerdown', { clientX: 220, clientY: 100, pointerId: 7, pointerType: 'touch' });
    const mover = (m as unknown as { alMoverPunto(e: object): void }).alMoverPunto.bind(m);
    for (let x = 220; x <= 260; x += 10) mover({ clientX: x, clientY: 100, pointerId: 7 });
    m.soltarPunto();
    expect(ed.via.tramos[0]!.forma).toMatchObject({ tipo: 'libre' });
    expect(ed.arrastrando).toBe(false);
    const p3 = (ed.via.tramos[0]!.forma as { puntos: number[][] }).puntos[2]!;
    expect(p3[0]! + 20).toBe(26);
    ed.deshacer();
    expect((ed.via.tramos[0]!.forma as { puntos: number[][] }).puntos[2]![0]! + 20).toBe(22);
  });
});
