// BL-T11-ASAS (desvío 6 de BL-T11-ARREGLOS, `Gizmo.md` v4): las asas N (Extruir, Hueco) y B (Bisel) se arrastran con el dedo y con el ratón, de a 1 mm, y
// dan la misma malla que el campo de la hoja con el mismo valor; Tab les da el foco, Esc suelta un nivel y las flechas de antes siguen moviendo el mismo campo.
import { describe, expect, it } from 'vitest';
import type { AccionesEntrada } from '../../../src/contratos/entrada';
import { ASAS_GIZMO, ASAS_OPERACION, asaPorId, asaVecina, PASO_ASA_OPERACION_MM } from '../../../src/contratos/seleccion';
import { cantidadDePuntero } from '../../../src/editor/gizmo';
import { asaEnPunto, disponerGizmo, TOQUE_ASA_PX } from '../../../src/render/gizmo';
import { avanceAsaMm } from '../../../src/ui/modelar/asas-operacion';
import { abierto, CENTRO, EJES, forma, gestoSobre, pieza, RADIO_PX } from './comun';

type Op = 'extruir' | 'hueco' | 'bisel';
const CAMPO: Record<Op, string> = { extruir: 'largo', hueco: 'hondo', bisel: 'ancho' };

function teclas(p: Partial<AccionesEntrada['pulsados']>): AccionesEntrada {
  return { pulsados: p } as unknown as AccionesEntrada;
}

function conOp(op: Op) {
  const h = abierto();
  h.c.elegirPestanaF11('malla');
  expect(h.c.abrirOperacionF11(op).ok).toBe(true);
  return h;
}

const valor = (h: ReturnType<typeof conOp>, op: Op) => h.c.estadoHojaF11()!.op!.campos.find((x) => x.id === CAMPO[op])!.valor;

/** Arrastra el asa de la operación con el gesto (dedo o ratón): baja sobre el asa, se mueve en pasos y suelta. */
function arrastrar(h: ReturnType<typeof conOp>, dx: number, dy: number, fuente: 'toque' | 'raton') {
  const { gesto, asa } = gestoSobre(h.c);
  const e = h.c.estadoGizmoAsaF11()!;
  const a = asa(e.asas[0]!);
  expect(a.visible).toBe(true);
  // El dedo baja un poco corrido del centro del asa (dentro de los 44 px); el ratón, justo encima.
  const x0 = a.x + (fuente === 'toque' ? 12 : 0);
  const y0 = a.y + (fuente === 'toque' ? -9 : 0);
  expect(gesto.bajar(1, x0, y0, 0, fuente)).toBe(true);
  for (let i = 1; i <= 4; i++) gesto.mover(1, x0 + (dx * i) / 4, y0 + (dy * i) / 4);
  expect(h.c.arrastrandoAsa).toBe(true);
  gesto.subir(1, x0 + dx, y0 + dy);
  expect(h.c.arrastrandoAsa).toBe(false);
}

describe('contrato: asaN y asaB', () => {
  it('son asas aparte del gizmo de siempre (ASAS_GIZMO sigue con sus 10) y se buscan por id', () => {
    expect(ASAS_GIZMO).toHaveLength(10);
    expect(ASAS_OPERACION.map((a) => a.id)).toEqual(['asaN', 'asaB']);
    expect(asaPorId('asaN')).toMatchObject({ clave: 'N', eje: null, modo: 'estirar' });
    expect(asaPorId('asaB').etiqueta).toBe('Ensanchar el bisel');
    expect(asaVecina(['asaN'], null, 1)).toBe('asaN');
    expect(PASO_ASA_OPERACION_MM).toBe(1);
    // El gizmo de lo elegido no mueve nada con ellas: su arrastre lo lleva Modelar.
    expect(cantidadDePuntero(asaPorId('asaN'), EJES, 40, -40)).toBe(0);
  });
});

describe('dónde sale el asa', () => {
  it('con Extruir, N nace en la cara de arriba y apunta por su normal (+Y); con Hueco, igual; con Bisel, B en su vuelta hacia afuera', () => {
    for (const op of ['extruir', 'hueco'] as const) {
      const h = conOp(op);
      const e = h.c.estadoGizmoAsaF11()!;
      expect(e.asas).toEqual(['asaN']);
      expect(e.direccionAsa![1]).toBeCloseTo(1, 6);
      const p = pieza(h.modelo, h.uid);
      expect(e.pivote.posicion[1]).toBeGreaterThan(p.posicion[1]);
    }
    const b = conOp('bisel');
    const e = b.c.estadoGizmoAsaF11()!;
    expect(e.asas).toEqual(['asaB']);
    expect(e.direccionAsa![1]).toBeGreaterThan(0.9);
  });
  it('sin operación con asa (Subdividir, Bucle) o fuera de Malla no hay asa', () => {
    const h = abierto();
    h.c.elegirPestanaF11('malla');
    h.c.abrirOperacionF11('subdividir');
    expect(h.c.estadoGizmoAsaF11()).toBeNull();
    h.c.abrirOperacionF11('extruir');
    expect(h.c.estadoGizmoAsaF11()).not.toBeNull();
    h.c.elegirPestanaF11('pincel');
    expect(h.c.estadoGizmoAsaF11()).toBeNull();
  });
  it('se dibuja a R px del centro, por la dirección en pantalla, con zona de toque de 44 px; si la normal mira a la cámara se esconde', () => {
    const h = conOp('extruir');
    const e = h.c.estadoGizmoAsaF11()!;
    const d = disponerGizmo(e, EJES, CENTRO, RADIO_PX);
    const a = d.asas.find((x) => x.id === 'asaN')!;
    expect(a.forma).toBe('operacion');
    expect(a.clave).toBe('N');
    expect(Math.hypot(a.x - CENTRO.x, a.y - CENTRO.y)).toBeCloseTo(RADIO_PX, 6);
    expect(a.y).toBeLessThan(CENTRO.y); // +Y se ve hacia arriba
    expect(asaEnPunto(d, a.x + TOQUE_ASA_PX / 2 - 1, a.y)).toBe('asaN');
    expect(asaEnPunto(d, a.x + TOQUE_ASA_PX / 2 + 2, a.y)).toBeNull();
    // Vista de arriba: +Y mira a la cámara.
    const arriba = { ...EJES, y: { pantalla: [0, 2] as [number, number], profundidad: 1 } };
    const oculta = disponerGizmo(e, arriba, CENTRO, RADIO_PX).asas.find((x) => x.id === 'asaN')!;
    expect(oculta.visible).toBe(false);
    expect(oculta.motivoOculta).toBe('mira-camara');
  });
});

describe('arrastrar N y B con el dedo y con el ratón da la misma malla que el campo', () => {
  // +Y se ve a 90 px por m hacia arriba: 9 px arriba son 100 mm hacia afuera.
  const casos: { op: Op; dy: number; esperado: number }[] = [
    { op: 'extruir', dy: -9, esperado: 140 + 100 },
    { op: 'hueco', dy: 9, esperado: 100 + 100 }, // hacia adentro: más hondo
    { op: 'bisel', dy: -9, esperado: 50 + 100 },
  ];
  for (const { op, dy, esperado } of casos) {
    for (const fuente of ['toque', 'raton'] as const) {
      it(`${op} con ${fuente === 'toque' ? 'el dedo' : 'el ratón'}: el campo queda en ${esperado} mm y Aplicar da la malla del campo`, () => {
        const a = conOp(op);
        arrastrar(a, 0, dy, fuente);
        expect(valor(a, op)).toBe(esperado);
        expect(a.c.aplicarOperacionF11().ok).toBe(true);

        const b = conOp(op);
        b.c.campoOperacionF11(CAMPO[op], esperado);
        expect(b.c.aplicarOperacionF11().ok).toBe(true);
        expect(forma(pieza(a.modelo, a.uid).malla)).toEqual(forma(pieza(b.modelo, b.uid).malla));
        expect(forma(pieza(a.modelo, a.uid).malla)).not.toBeNull();
      });
    }
  }
  it('el paso es de 1 mm: 0,9 px a 90 px/m son 10 mm, y un arrastre de lado (sin componente en la normal) no cambia nada', () => {
    expect(avanceAsaMm([0, 1, 0], EJES, 0, -0.9)).toBe(10);
    expect(avanceAsaMm([0, 1, 0], EJES, 0, -0.0123)).toBe(0);
    expect(avanceAsaMm([0, 1, 0], EJES, 30, 0)).toBe(0);
  });
  it('mientras se arrastra, la hoja y la lectura del gizmo siguen al campo (vista previa) y el asa está activa', () => {
    const h = conOp('extruir');
    const { gesto, asa } = gestoSobre(h.c);
    const a = asa('asaN');
    gesto.bajar(1, a.x, a.y, 0, 'toque');
    gesto.mover(1, a.x, a.y - 18);
    expect(valor(h, 'extruir')).toBe(340);
    const e = h.c.estadoGizmoAsaF11()!;
    expect(e.activa).toBe('asaN');
    expect(e.lectura).toBe('Largo 340 mm (+200 mm)');
    expect(h.c.estadoHojaF11()!.cifras).toBeTruthy();
    gesto.subir(1, a.x, a.y - 18);
  });
});

describe('cancelar, Esc, Tab y las flechas de antes', () => {
  it('el dedo que sale del marco o la pestaña que pierde el foco devuelven el campo a su valor de antes', () => {
    const h = conOp('hueco');
    const { gesto, asa } = gestoSobre(h.c);
    const a = asa('asaN');
    gesto.bajar(1, a.x, a.y, 0, 'toque');
    gesto.mover(1, a.x, a.y + 27);
    expect(valor(h, 'hueco')).toBe(400);
    gesto.mover(1, a.x, a.y + 30, false);
    expect(valor(h, 'hueco')).toBe(100);
    expect(h.c.arrastrandoAsa).toBe(false);
  });
  it('Esc durante el arrastre lo suelta sin cambiar; otro Esc cierra la operación', () => {
    const h = conOp('bisel');
    expect(h.c.empezarAsaF11('asaB')).toBe(true);
    h.c.arrastrarAsaF11(0, -9, EJES);
    expect(valor(h, 'bisel')).toBe(150);
    expect(h.c.subirNivel()).toBe(true);
    expect(valor(h, 'bisel')).toBe(50);
    expect(h.c.subirNivel()).toBe(true);
    expect(h.c.estadoHojaF11()?.op ?? null).toBeNull();
  });
  it('un asa que no es la de la operación no empieza (N con Bisel)', () => {
    const h = conOp('bisel');
    expect(h.c.empezarAsaF11('asaN')).toBe(false);
  });
  it('Tab da el foco al asa (anillo de foco y lectura del teclado); Esc lo quita primero', () => {
    const h = conOp('extruir');
    expect(h.c.teclas(teclas({ asaSiguiente: true }))).toBe(true);
    const e = h.c.estadoGizmoAsaF11()!;
    expect(e.foco).toBe('asaN');
    expect(e.lectura).toMatch(/Asa N · Largo 140 mm · ↑ ↓ de a 10 mm/);
    expect(disponerGizmo(e, EJES, CENTRO, RADIO_PX).asas[0]!.foco).toBe(true);
    expect(h.c.subirNivel()).toBe(true);
    expect(h.c.estadoGizmoAsaF11()!.foco).toBeNull();
    expect(h.c.estadoHojaF11()!.op).not.toBeNull();
  });
  it('las flechas de BL-T11-ARREGLOS y el campo de la hoja siguen igual y mueven el mismo valor que el asa', () => {
    const h = conOp('extruir');
    h.c.teclas(teclas({ gizmoArriba: true }));
    expect(valor(h, 'extruir')).toBe(150);
    expect(h.c.empezarAsaF11('asaN')).toBe(true);
    h.c.arrastrarAsaF11(0, -0.45, EJES);
    h.c.soltarAsaF11();
    expect(valor(h, 'extruir')).toBe(155);
    h.c.campoOperacionF11('largo', 200);
    h.c.teclas(teclas({ gizmoAbajo: true }));
    expect(valor(h, 'extruir')).toBe(190);
  });
});
