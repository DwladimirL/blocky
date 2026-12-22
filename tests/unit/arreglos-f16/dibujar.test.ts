// F16 · BL-T16-ARREGLOS: lo que arregló la revisión en vivo en «Dibujar»: los botones de la pieza que se dibuja (H1), los avisos que se borraban al terminar el
// choque (H3), la vista previa del hondo por el molde (H4), la pieza que no se moldea (H6), la línea de teclas (H7), el rechazo por otro dibujo (H8) y las medidas
// imposibles.
import { BufferGeometry, Color, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { MallaPieza } from '../../../src/contratos/malla';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { cambiarRasgo, moldeDeHondo, mallaDelMolde, rehacerRasgos } from '../../../src/catalogo/malla/rasgos';
import { dibujosDe } from '../../../src/editor/dibujo/cambio';
import { BotonesTaller, botonesVisibles } from '../../../src/render/botones';
import { geometriaDeMalla } from '../../../src/render/caja-control';
import { calcoDe, correrPiso } from '../../../src/render/dibujo-cara';
import { htmlTeclas } from '../../../src/ui/modelar/capa-dibujo';
import { htmlHojaDibujar } from '../../../src/ui/modelar/hoja-dibujar';
import { def, grafoDe, montar, pieza } from '../dibujo-f16/ayuda';
import { BLOQUE, caraHacia, rasgo } from '../rasgos-f16/comun';

const FRENTE = [0, 0, 1] as [number, number, number];

/** Un bloque con un círculo de 200 mm a 50 mm de hondo, elegido. */
function conCirculo(mas: Parameters<typeof pieza>[3] = {}) {
  const t = montar(grafoDe(pieza('a', 'bloque', [0, 0.25, 0], mas)));
  t.abrir('a');
  const c = t.cara('a', FRENTE);
  t.arrastrar(c.px([0, 0]), c.px([100, 0]));
  t.d.ponerHondo(50);
  return { t, c };
}
/** Lo que hace el taller al terminar el choque (`completarMallaAhora`): deshace el paso y lo aplica otra vez, con los convexos. */
function terminarChoque(t: ReturnType<typeof montar>) {
  const g = structuredClone(t.modelo.grafo) as GrafoVehiculo;
  const nombre = t.modelo.historial.siguienteDeshacer!;
  for (const p of g.piezas) if (p.malla) p.malla.convexos = [[[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]]] as unknown as NonNullable<MallaPieza['convexos']>;
  t.modelo.deshacer();
  t.modelo.aplicarConNombre(g, nombre);
}

describe('H1: los botones de la pieza que se dibuja', () => {
  it('se esconden solo los suyos y vuelven', () => {
    const g = grafoDe(pieza('a'), pieza('b', 'bloque', [2, 0.25, 0]));
    const visibles = botonesVisibles(g, def);
    const de = (uid: string) => visibles.filter((x) => x.pieza === uid).length;
    const b = new BotonesTaller(new Color());
    b.poner(visibles, () => new Color(), () => null);
    expect(b.cuantos).toBe(visibles.length);
    b.ocultar(['a']);
    expect(b.cuantos).toBe(de('b'));
    // Al rehacerse el taller con «Dibujar» abierto siguen escondidos.
    b.poner(visibles, () => new Color(), () => null);
    expect(b.cuantos).toBe(de('b'));
    b.ocultar([]);
    expect(b.cuantos).toBe(visibles.length);
  });
});

describe('H3: los avisos siguen cuando termina el choque', () => {
  it('«Hasta aquí…» de la pared, con su botón', async () => {
    const { t, c } = conCirculo();
    await Promise.resolve();
    t.jalar('hondo', c.px([0, 0], -50), c.px([0, 0], -900));
    t.d.soltarAsa();
    expect(t.d.estado()!.nota?.motivo).toBe('pared');
    await Promise.resolve();
    terminarChoque(t);
    const e = t.d.estado()!;
    expect(e.nota?.motivo).toBe('pared');
    expect(e.dibujo?.hondoMm).toBe(490);
    // Se va con ✕…
    expect(htmlHojaDibujar(e, [], false, null)).toContain('data-dib="quitar-nota"');
    t.d.descartar();
    expect(t.d.estado()!.nota).toBeNull();
  });
  it('«Se sale de la cara…», y se va con el gesto siguiente', async () => {
    const { t, c } = conCirculo();
    t.jalar('mover', c.px([0, 0]), c.px([200, 0]));
    t.d.soltarAsa();
    await Promise.resolve();
    terminarChoque(t);
    expect(t.d.estado()!.nota?.motivo).toBe('borde');
    t.jalar('mover', c.px([200, 0]), c.px([0, 0]));
    t.d.soltarAsa();
    expect(t.d.estado()!.nota).toBeNull();
  });
  it('lo que se está jalando no se suelta', async () => {
    const { t, c } = conCirculo();
    t.jalar('hondo', c.px([0, 0], -50), c.px([0, 0], -100));
    await Promise.resolve();
    terminarChoque(t);
    expect(t.d.enGesto).toBe(true);
    expect(t.d.estado()!.vivo?.hondoMm).toBe(100);
    t.d.soltarAsa();
    expect(dibujosDe(t.p('a'))[0]!.hondoMm).toBe(100);
  });
  it('deshacer a mano sí los quita', async () => {
    const { t, c } = conCirculo();
    t.jalar('hondo', c.px([0, 0], -50), c.px([0, 0], -900));
    t.d.soltarAsa();
    await Promise.resolve();
    t.modelo.deshacer();
    await Promise.resolve();
    expect(t.d.estado()!.nota).toBeNull();
    t.modelo.rehacer();
    expect(t.d.estado()!.nota).toBeNull();
  });
});

describe('H4: jalar el hondo corre solo el piso', () => {
  it('la vista previa sale del molde y es la malla que queda al soltar', () => {
    const { t, c } = conCirculo();
    t.d.empezarAsa('hondo', c.px([0, 0], -50).x, c.px([0, 0], -50).y);
    const moldes = new Set<unknown>();
    let previa: MallaPieza | undefined;
    for (let h = 60; h <= 160; h += 10) {
      const q = c.px([0, 0], -h);
      t.d.moverAsa(q.x, q.y);
      expect(t.d.cuadro()).toBe(true);
      const v = t.d.previaAhora!;
      moldes.add(v.molde);
      expect(v.hondoMm).toBe(h);
      previa = v.pieza.malla;
    }
    // Un solo molde, el de la malla que la pieza ya tenía: ningún cuadro la rehízo entera.
    expect(moldes.size).toBe(1);
    t.d.soltarAsa();
    const queda = t.p('a').malla!;
    expect(previa!.vertices.map((v) => v.p.join()).sort()).toEqual(queda.vertices.map((v) => v.p.join()).sort());
    expect(previa!.caras.length).toBe(queda.caras.length);
  });
  it('la geometría corrida es la de la malla rehecha, punto por punto', () => {
    const cara = caraHacia(BLOQUE, FRENTE);
    for (const [radioMm, centro] of [[100, [0, 0]], [126, [-150, 100]]] as [number, [number, number]][]) {
      const lista = [rasgo(cara, 'r1', { tipo: 'circulo', radioMm }, 40, centro)];
      const r = rehacerRasgos(BLOQUE, lista);
      if (!r.ok) throw new Error(r.motivo);
      const m = moldeDeHondo(r.malla, BLOQUE, lista, 'r1')!;
      const geo = geometriaDeMalla(m.malla);
      const calco = calcoDe(m, [geo]);
      const puntos = (g: BufferGeometry) => [...new Set(Array.from({ length: g.getAttribute('position').count }, (_, i) => new Vector3().fromBufferAttribute(g.getAttribute('position') as never, i).multiplyScalar(1000).round().toArray().join()))].sort();
      for (const h of [120, 15, 260]) {
        correrPiso(calco, h);
        const entera = rehacerRasgos(BLOQUE, cambiarRasgo(lista, 'r1', { hondoMm: h }));
        if (!entera.ok) throw new Error(entera.motivo);
        expect(puntos(geo)).toEqual(puntos(geometriaDeMalla(entera.malla)));
        expect(mallaDelMolde(m, h)!.caras).toEqual(m.malla.caras);
      }
    }
  });
});

describe('H6: una pieza que no se moldea dice por qué', () => {
  it('E la nombra y da la salida; no abre nada', () => {
    const t = montar(grafoDe(pieza('m', 'motor-electrico')));
    t.sel.elegir({ tipo: 'pieza', pieza: 'm' });
    expect(t.d.hayPieza).toBe(true);
    expect(t.d.teclas({ pulsados: { dibujar: true } } as unknown as Parameters<typeof t.d.teclas>[0])).toBe(true);
    expect(t.avisos.at(-1)).toMatch(/^En «.+» no se dibuja: es una pieza que funciona .+ Dibuja en un bloque y únelo a ella\.$/);
    expect(t.d.abierta).toBe(false);
    expect(t.sel.herramienta).toBeNull();
  });
});

describe('H7: la línea de teclas', () => {
  it('dice las del momento', () => {
    const { t } = conCirculo();
    expect(htmlTeclas(t.d.estado()!)).toMatch(/\[ \].*hondo.*Supr.*borra.*Esc/);
    t.d.elegirHerramienta('ranura');
    expect(htmlTeclas(t.d.estado()!)).toMatch(/forma.*Intro.*centro/);
  });
});

describe('H8: el rechazo nombra al dibujo que no cabe', () => {
  it('un círculo en el piso de otro, al achicar el de abajo', () => {
    const { t } = conCirculo();
    // Encima del piso del Círculo 1, otro de 100 mm.
    const piso = t.cara('a', FRENTE);
    t.d.elegirHerramienta('circulo');
    t.arrastrar(piso.px([0, 0], -50), piso.px([50, 0], -50));
    expect(t.d.ponerHondo(30)).toBe(true);
    const [r1] = dibujosDe(t.p('a'));
    expect(dibujosDe(t.p('a')).length).toBe(2);
    const antes = JSON.stringify(t.p('a'));
    // Se vuelve al primero y se achica: el que no cabe es el segundo.
    (t.d as unknown as { elegir(id: string): void }).elegir(r1!.id);
    expect(t.d.campo('ancho', 60)).toBe(false);
    const e = t.d.estado()!.error!;
    expect(e.texto).toContain('«Círculo 2»');
    expect(e.texto).toContain('100 mm');
    expect(JSON.stringify(t.p('a'))).toBe(antes);
  });
});

describe('medidas imposibles', () => {
  it('0 en un diámetro no lo deja en 2 mm: lo rechaza y dice lo más cerca', () => {
    const { t } = conCirculo();
    const antes = JSON.stringify(t.p('a'));
    for (const n of [0, 1, -40]) {
      expect(t.d.campo('ancho', n)).toBe(false);
      expect(t.d.estado()!.error?.texto).toMatch(/mm no se puede: lo más cerca es 2 mm/);
      expect(JSON.stringify(t.p('a'))).toBe(antes);
    }
    expect(t.d.campo('ancho', 150)).toBe(true);
    expect(t.d.estado()!.error).toBeNull();
  });
  it('un hondo negativo levanta, y lo dice; con otro menos, vuelve a hundir', () => {
    const { t } = conCirculo();
    expect(t.d.ponerHondo(-30)).toBe(true);
    expect(dibujosDe(t.p('a'))[0]!.hondoMm).toBe(-30);
    expect(t.d.estado()!.nota).toMatchObject({ motivo: 'signo', texto: expect.stringContaining('ahora levanta 30 mm') });
    expect(t.d.ponerHondo(-20)).toBe(true);
    expect(dibujosDe(t.p('a'))[0]!.hondoMm).toBe(20);
    expect(t.d.estado()!.nota?.texto).toContain('ahora hunde 20 mm');
    expect(t.d.ponerHondo(40)).toBe(true);
    expect(t.d.estado()!.nota).toBeNull();
  });
});
