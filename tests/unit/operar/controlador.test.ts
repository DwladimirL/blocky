// F23 · BL-T23-OPERAR: la operación abierta en Modelar (`operar.ts`), sin escena: abrir, cambiar, aplicar en un paso, cancelar, y lo que dicen el panel y la barra.
import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Vec3 } from '../../../src/contratos/comunes';
import { volumenMallaMm3 } from '../../../src/contratos/malla';
import { problemaDePaso } from '../../../src/contratos/pasos';
import type { PlanoCara, Rasgo } from '../../../src/contratos/rasgos';
import type { DibujoVivo } from '../../../src/editor/dibujo/controlador';
import { dibujosDe, piezaConDibujos } from '../../../src/editor/dibujo/cambio';
import { listaDe } from '../../../src/editor/pasos';
import type { OperacionAplicada } from '../../../src/ui/modelar/operar';
import { avanceEnRecta, puntoGirado } from '../../../src/ui/modelar/operar';
import { htmlBarraOperar, htmlPanelOperar, textoPeso } from '../../../src/ui/modelar/operar-panel';
import { conBloques, controlador, def, pieza } from '../hojas-f11/comun';

beforeAll(() => RAPIER.init());

const FRENTE: PlanoCara = { origenMm: [0, 0, 250], normal: [0, 0, 1], ejeU: [1, 0, 0] };
const PERFIL = { id: 'r1', plano: FRENTE, centroMm: [-100, 0], giroGrados: 0, forma: { tipo: 'rectangulo', anchoMm: 100, altoMm: 60 }, hondoMm: 0 } as DibujoVivo;
const HOYO: Rasgo = { id: 'r1', plano: FRENTE, centroMm: [0, 150], giroGrados: 0, forma: { tipo: 'circulo', radioMm: 30 }, hondoMm: 40 };
/** Lo que espera la vista previa: la primera sale después de decir «Calculando…». */
const rato = () => new Promise((r) => setTimeout(r, 60));

function empezar(herramienta: 'modelar' | null = 'modelar') {
  const { modelo, uids } = conBloques();
  const t = controlador(modelo);
  const uid = uids[0]!;
  t.sel.elegir({ tipo: 'pieza', pieza: uid });
  if (herramienta) t.sel.abrirHerramienta(herramienta);
  const o = t.c.operar;
  const pasos: OperacionAplicada[] = [];
  o.alAplicar = (x) => void pasos.push(x);
  return { ...t, modelo, uid, o, pasos, ver: () => pieza(modelo, uid), pasosHechos: () => modelo.historial.indice };
}

describe('Girar', () => {
  it('abre a 250°, cambia la vuelta y Listo la deja en un solo paso', async () => {
    const t = empezar();
    const antes = t.pasosHechos();
    expect(t.o.abrirGirar(PERFIL, 'esta').ok).toBe(true);
    expect(t.o.estado()).toMatchObject({ clase: 'girar', girar: { grados: 250, queda: 'sola' } });
    await rato();
    expect(t.o.estado()!.calculando).toBe(false);
    expect(t.ver().malla).toBeUndefined();
    t.o.accion({ id: 'vuelta', dato: '360' });
    await rato();
    expect(t.o.estado()!.girar!.diametroMm).toBe(200);
    expect(t.o.listo().ok).toBe(true);
    expect(Math.abs(volumenMallaMm3(t.ver().malla!) / (Math.PI * 100 ** 2 * 60) - 1)).toBeLessThan(0.02);
    expect(t.pasosHechos()).toBe(antes + 1);
    expect(t.sel.herramienta).toBeNull();
    expect(t.pasos).toHaveLength(1);
    expect(problemaDePaso({ id: 'x', ...t.pasos[0]!.paso } as never, [])).toBeNull();
    t.modelo.deshacer();
    expect(t.ver().malla).toBeUndefined();
  });

  it('un punto que cruza el eje no se queda, y Esc deja todo como estaba', async () => {
    const t = empezar();
    const antes = JSON.stringify(t.modelo.grafo);
    t.o.abrirGirar(PERFIL, 'esta');
    await rato();
    const e = t.o.estado()!;
    // De los cuatro puntos, uno del lado de afuera: con 200 mm hacia el eje lo cruza.
    t.o.teclaAsa('punto-0', 200, 0);
    expect(t.o.estado()!.motivo).toMatchObject({ id: 'eje', texto: 'El perfil no puede cruzar el eje.' });
    expect(t.o.estado()!.girar).toEqual(e.girar);
    expect(t.o.subirNivel()).toBe(true);
    expect(t.o.abierta).toBe(false);
    expect(JSON.stringify(t.modelo.grafo)).toBe(antes);
  });

  it('elegir otra pieza deja aplicado lo que se veía', async () => {
    const t = empezar();
    t.o.abrirGirar(PERFIL, 'esta');
    await rato();
    t.sel.elegir({ tipo: 'nada' });
    t.o.sincronizar();
    await rato();
    expect(t.o.abierta).toBe(false);
    expect(t.ver().malla).toBeDefined();
    expect(t.avisos.at(-1)).toMatch(/Deshacer/);
  });
});

describe('Repetir', () => {
  const conHoyo = () => {
    const t = empezar();
    const r = piezaConDibujos(t.ver(), def('bloque'), [HOYO]);
    if (!r.ok) throw new Error(r.motivo);
    t.modelo.aplicarConNombre({ ...structuredClone(t.modelo.grafo), piezas: [r.pieza] } as never, 'hoyo');
    return t;
  };

  it('cinco agujeros sin escribir un número, y uno saltado', async () => {
    const t = conHoyo();
    expect(t.o.abrirRepetirDibujo({ ...HOYO } as DibujoVivo).ok).toBe(true);
    expect(t.o.estado()!.repetir).toMatchObject({ tipo: 'circulo', cantidad: 6 });
    t.o.accion({ id: 'menos', campo: 'cantidad' });
    t.o.saltarCopia(2);
    await rato();
    expect(t.o.estado()!.repetir).toMatchObject({ cantidad: 5, saltadas: 1, puestas: 4 });
    t.o.saltarCopia(0);
    expect(t.o.estado()!.motivo?.id).toBe('original');
    t.o.saltarCopia(2);
    expect(t.o.listo().ok).toBe(true);
    // Desde BL-T23-PASOS las copias no son dibujos sueltos: es un paso que nombra el dibujo, y guarda las copias.
    expect(dibujosDe(t.ver())).toHaveLength(1);
    expect(listaDe(t.ver()).at(-1)).toMatchObject({ tipo: 'repetir', que: 'r1', patron: { clase: 'circulo', cantidad: 5 } });
  });

  it('se queda en las que caben y lo dice', async () => {
    const t = conHoyo();
    t.o.abrirRepetirDibujo({ ...HOYO } as DibujoVivo);
    await rato();
    t.o.escribir('cantidad', 64);
    expect(t.o.estado()!.motivo).toMatchObject({ id: 'no-caben' });
    expect(t.o.estado()!.motivo!.texto).toMatch(/^No caben 64: caben \d+\.$/);
  });

  it('una pieza elegida ofrece Repetir en «Más»', () => {
    expect(empezar(null).o.accionesBarra()).toMatchObject([{ id: 'repetir', lugar: 'mas' }]);
  });
});

describe('Vaciar', () => {
  it('abre arriba, dice cuánto baja, no abre la última y se vuelve a abrir desde la maciza', async () => {
    const t = empezar();
    expect(t.o.abrirVaciar().ok).toBe(true);
    await rato();
    const e = t.o.estado()!;
    expect(e.vaciar!.lados.filter((l) => l.abierta).map((l) => l.id)).toEqual(['arriba']);
    expect(e.pesoKg!).toBeLessThan(e.pesoAntesKg!);
    for (const dato of ['abajo', 'derecha', 'frente', 'atras', 'izquierda']) (t.o.accion({ id: 'cara', dato }), await rato());
    expect(t.o.estado()!.motivo).toMatchObject({ id: 'ultima', texto: 'Deja al menos una cara cerrada.' });
    t.o.cancelar();
    t.o.abrirVaciar();
    await rato();
    expect(t.o.listo().ok).toBe(true);
    expect(t.ver().malla!.convexos).toHaveLength(5);
    // Otra vez: parte de la maciza, con la misma pared, y puede volver a serlo.
    t.sel.elegir({ tipo: 'pieza', pieza: t.uid });
    t.sel.abrirHerramienta('modelar');
    t.o.abrirVaciar();
    await rato();
    expect(t.o.estado()!.pesoAntesKg).toBeCloseTo(e.pesoAntesKg!, 5);
    t.o.accion({ id: 'maciza' });
    expect(t.ver().malla).toBeUndefined();
  });

  it('sin nada elegido no abre', () => {
    const { modelo } = conBloques();
    expect(controlador(modelo).c.operar.abrirVaciar().ok).toBe(false);
  });
});

describe('lo que se ve', () => {
  it('cada número lleva su unidad y qué lo mueve; al pasar de 360 el botón principal es Listo', async () => {
    const t = empezar();
    t.o.abrirGirar(PERFIL, 'esta');
    await rato();
    const barra = htmlBarraOperar(t.o.estado()!);
    expect(barra).toMatch(/bl-boton--primario" data-operar="vuelta" data-dato="360"/);
    expect(barra).toContain('aria-description="grados"');
    expect(htmlPanelOperar(t.o.estado()!)).toContain('El peso sube con la vuelta');
    t.o.accion({ id: 'vuelta', dato: '360' });
    await rato();
    expect(htmlBarraOperar(t.o.estado()!)).toMatch(/bl-boton--primario" data-operar="listo"/);
    expect(textoPeso(null)).toBe('—');
  });

  it('un punto del perfil da la vuelta alrededor del eje, y un asa avanza por su recta', () => {
    const e = { plano: FRENTE, eje: { id: 'e', nombre: 'e', a: [0, 0], b: [0, 100] }, perfilMm: [[50, 0], [50, 50], [20, 50]] } as never;
    const cerca = (a: Vec3, b: Vec3) => a.forEach((x, i) => expect(x).toBeCloseTo(b[i]!, 5));
    cerca(puntoGirado(e, [50, 20], 0), [50, 20, 250]);
    cerca(puntoGirado(e, [50, 20], 180), [-50, 20, 250]);
    expect(avanceEnRecta({ origen: [30, 0, 100], dir: [0, 0, -1] }, [0, 0, 0], [1, 0, 0])).toBeCloseTo(30, 5);
    expect(avanceEnRecta({ origen: [30, 0, 100], dir: [1, 0, 0] }, [0, 0, 0], [1, 0, 0])).toBeNull();
  });
});
