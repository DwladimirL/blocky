// BL-VR-18: el historial de Vía y Mundo. Volver a un paso desde la lista repinta la pista y la hoja sin esperar otro gesto, y dos arrastres seguidos del
// mismo punto del empujador son dos pasos. También los textos que dicen cómo ver el historial y cómo rehacer.
import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { EditorVia } from '../../../src/rieles/editor-via';
import { ModoVia, type EscenaParaVia } from '../../../src/editor/modo-via';
import { ModoEscenario, type EscenaParaEscenario } from '../../../src/editor/modo-escenario';
import { abrirAlmacenEscenarios } from '../../../src/escenarios/almacen';
import { htmlPaletaVia, type VistaModoVia } from '../../../src/ui/modo-via';
import { htmlPaletaObjetos } from '../../../src/ui/modo-escenario';
import { atajosDelModo } from '../../../src/entrada/atajos';
import { dibujarEjemplo } from '../trazo-f8/ayudas';

const microtarea = () => new Promise<void>((r) => queueMicrotask(r));

/** Un lienzo de mentira: guarda los oyentes para dispararlos a mano. */
function lienzoFalso() {
  const oyentes: Record<string, ((e: unknown) => void)[]> = {};
  const el = { addEventListener: (t: string, f: (e: unknown) => void) => (oyentes[t] ??= []).push(f), parentElement: null as unknown };
  el.parentElement = { addEventListener: (t: string, f: (e: unknown) => void) => (oyentes[`padre:${t}`] ??= []).push(f) };
  return { el, disparar: (t: string, e: object) => (oyentes[t] ?? []).forEach((f) => f({ target: el, stopPropagation() {}, preventDefault() {}, ...e })) };
}

/** Un objeto que acepta cualquier método y anota las llamadas a los que se nombran. */
function anotador<T extends string>(nombres: readonly T[]) {
  const llamadas: Record<string, unknown[][]> = {};
  const o = new Proxy({} as Record<string, unknown>, {
    get: (_t, k: string) => {
      if (k === 'cajaVia') return { isEmpty: () => true };
      return (...a: unknown[]) => {
        if ((nombres as readonly string[]).includes(k)) (llamadas[k] ??= []).push(a);
        return k === 'caja' ? { isEmpty: () => true } : undefined;
      };
    },
  });
  return { o, llamadas };
}

const escenaVia = {
  raycastSuelo: (x: number, y: number) => ({ x: x / 10, y: 0, z: y / 10 }),
  aPantalla: (p: [number, number, number]) => ({ x: p[0] * 10, y: p[2] * 10 }),
  girarOrbita() {},
  enfocar() {},
  ponerVista() {},
  verVistaLibre() {},
  camaraTaller: { position: new Vector3() },
  orbita: { target: new Vector3(), update() {} },
} as unknown as EscenaParaVia;

describe('Vía: repintar tras volver a un paso', () => {
  it('irA desde la lista repinta la hoja con la vía de ese paso, sin otro gesto', async () => {
    const ed = dibujarEjemplo();
    const ui = anotador(['pintar']);
    const dibujo = anotador(['mostrarFantasma']);
    const m = new ModoVia(ed, escenaVia, lienzoFalso().el as unknown as HTMLElement, ui.o as never, dibujo.o as never);
    m.abrir();
    await microtarea();
    const antes = ui.llamadas.pintar?.length ?? 0;
    const largoAntes = ed.historial.largo;
    expect(largoAntes).toBeGreaterThan(2);
    expect(ed.irA(1)).toBe(true);
    await microtarea();
    const pintadas = ui.llamadas.pintar!;
    expect(pintadas.length).toBe(antes + 1);
    // La hoja se pinta con el estado del paso 1 (el editor ya lo puso: la microtarea llega después).
    const v = pintadas.at(-1)![0] as VistaModoVia;
    expect(v.puedeRehacer).toBe(true);
    expect(ed.historial.indice).toBe(1);
  });

  it('varios avisos seguidos repintan una sola vez; con el modo cerrado no pinta', async () => {
    const ed = dibujarEjemplo();
    const ui = anotador(['pintar']);
    const m = new ModoVia(ed, escenaVia, lienzoFalso().el as unknown as HTMLElement, ui.o as never, anotador([]).o as never);
    m.abrir();
    await microtarea();
    const antes = ui.llamadas.pintar?.length ?? 0;
    ed.historial.irA(0);
    ed.historial.irA(2);
    await microtarea();
    expect(ui.llamadas.pintar!.length).toBe(antes + 1);
    m.cerrar();
    const cerrado = ui.llamadas.pintar!.length;
    ed.irA(1);
    await microtarea();
    expect(ui.llamadas.pintar!.length).toBe(cerrado);
  });
});

const escenaMundo: EscenaParaEscenario = {
  raycastSuelo: (x, y) => ({ x: x / 10, y: 0, z: y / 10 }),
  aPantalla: (p) => ({ x: p[0] * 10, y: p[2] * 10 }),
  girarOrbita() {},
  enfocar() {},
};

async function modoMundo() {
  const l = lienzoFalso();
  const ui = anotador(['pintar']);
  const dibujo = anotador(['dibujar']);
  let t = 0;
  const m = new ModoEscenario(escenaMundo, l.el as unknown as HTMLElement, ui.o as never, dibujo.o as never, {
    base: 'pista',
    nombreTerreno: 'Pista',
    almacen: abrirAlmacenEscenarios(null),
    claves: null,
    ahora: () => new Date(Date.UTC(2026, 11, 19, 0, 0, t++)).toISOString(),
  });
  await m.listo;
  m.abrir();
  return { m, l, ui, dibujo };
}

describe('Mundo: repintar tras volver a un paso', () => {
  it('irA desde la lista repinta la hoja y el dibujo de los objetos', async () => {
    const { m, ui } = await modoMundo();
    const ed = m.editor;
    ed.elegirHerramienta('caja');
    expect(ed.colocar([0, 0, 0]).ok).toBe(true);
    expect(ed.colocar([2, 0, 0]).ok).toBe(true);
    await microtarea();
    const antes = ui.llamadas.pintar!.length;
    expect(ed.irA(1)).toBe(true);
    await microtarea();
    expect(ui.llamadas.pintar!.length).toBe(antes + 1);
    expect(ed.elementos).toHaveLength(1);
  });
});

describe('Mundo: dos arrastres seguidos del mismo punto son dos pasos', () => {
  it('soltar el punto cierra el arrastre aunque el segundo llegue enseguida', async () => {
    const { m, l } = await modoMundo();
    const ed = m.editor;
    ed.elegirHerramienta('empujador');
    expect(ed.colocar([0, 0, 0]).ok).toBe(true);
    ed.elegirHerramienta(null);
    const id = ed.elementos[0]!.id;
    ed.elegir(id);
    const puntos = ed.elegidoElemento!.recorrido!.puntos;
    const b = puntos[1]!;
    const pasos0 = ed.historial.largo;
    // Arrastre 1: bajar sobre B, mover 1 m en X, soltar.
    const arrastrar = (desde: [number, number, number], dx: number) => {
      l.disparar('padre:pointerdown', { clientX: desde[0] * 10, clientY: desde[2] * 10, pointerId: 7, pointerType: 'touch' });
      (m as unknown as { alMoverPunto(e: unknown): void }).alMoverPunto({ pointerId: 7, clientX: (desde[0] + dx) * 10, clientY: desde[2] * 10 });
      m.soltarPunto();
    };
    arrastrar(b, 1);
    expect(ed.historial.largo).toBe(pasos0 + 1);
    const b2 = ed.elegidoElemento!.recorrido!.puntos[1]!;
    expect(b2[0]).toBeCloseTo(b[0] + 1, 6);
    // Arrastre 2, enseguida (dentro de la ventana de 1,5 s): otro paso, no se funde con el primero.
    arrastrar(b2, 1);
    expect(ed.historial.largo).toBe(pasos0 + 2);
    expect(ed.historial.pasos().slice(-2).map((p) => p.nombre)).toEqual(['Mover punto B', 'Mover punto B']);
    ed.deshacer();
    expect(ed.elegidoElemento!.recorrido!.puntos[1]![0]).toBeCloseTo(b[0] + 1, 6);
  });
});

describe('Descubrir el historial en Vía y Mundo', () => {
  for (const [nombre, html, pre] of [
    ['Vía', htmlPaletaVia(), 'via'],
    ['Mundo · Objetos', htmlPaletaObjetos(), 'esc'],
  ] as const) {
    it(`${nombre}: ↶ ↷ dicen «mantén pulsado para ver el historial», abren una lista y ↷ nombra Ctrl+Mayús+Z`, () => {
      const doc = new DOMParserLite(html);
      const d = doc.boton(`${pre}-deshacer`);
      const r = doc.boton(`${pre}-rehacer`);
      expect(d).toContain('title="Deshacer (Ctrl+Z) · mantén pulsado para ver el historial"');
      expect(r).toContain('title="Rehacer (Ctrl+Y o Ctrl+Mayús+Z) · mantén pulsado para ver el historial"');
      for (const b of [d, r]) {
        expect(b).toContain('aria-haspopup="listbox"');
        expect(b).toContain('aria-expanded="false"');
      }
    });
  }

  for (const modo of ['via', 'mundo'] as const) {
    it(`la hoja «?» de ${modo} dice Ctrl + Mayús + Z para rehacer`, () => {
      const rehacer = atajosDelModo(modo).find((f) => f.accion === 'rehacer')!;
      expect(rehacer.teclas).toEqual(['Ctrl + Y', 'Ctrl + Mayús + Z']);
      expect(atajosDelModo(modo).find((f) => f.accion === 'deshacer')!.teclas).toEqual(['Ctrl + Z']);
    });
  }
});

/** Lo justo para sacar el HTML de un botón por su `data-prueba` sin DOM. */
class DOMParserLite {
  constructor(private readonly html: string) {}
  boton(prueba: string): string {
    const m = new RegExp(`<button[^>]*data-prueba="${prueba}"[^>]*>`).exec(this.html);
    if (!m) throw new Error(`no está ${prueba}`);
    return m[0];
  }
}
