// BL-MJ-22: la vía y el escenario sobre el historial común: cada paso con nombre, ida y vuelta, el arrastre como un paso, irA, y cargar vacía.
import { describe, expect, it } from 'vitest';
import type { Via } from '../../../src/contratos/rieles';
import { escenarioArmadoVacio } from '../../../src/contratos/escenario-armado';
import { NOMBRE_INICIO } from '../../../src/historial/historial';
import { historialDe } from '../../../src/historial/registro';
import { EditorVia, PASOS_DESHACER } from '../../../src/rieles/editor-via';
import { EditorEscenario, VENTANA_ARRASTRE_MS } from '../../../src/escenarios/editor-escenario';

const DOS_RECTOS: Via = {
  id: 'dos-rectos',
  nombre: 'Dos rectos',
  tramos: [
    { id: 'a', forma: { tipo: 'recto', largoM: 4 }, posicion: [0, 0, 0], rumboGrados: 0 },
    { id: 'b', forma: { tipo: 'recto', largoM: 4 }, posicion: [4, 0, 24], rumboGrados: 0 },
  ],
};

const nombresVia = (ed: EditorVia) => ed.historial.pasos().map((p) => p.nombre);

function idaYVuelta<T>(leer: () => T, op: () => unknown, deshacer: () => unknown, rehacer: () => unknown): void {
  const antes = JSON.stringify(leer());
  op();
  const despues = JSON.stringify(leer());
  expect(despues).not.toBe(antes);
  deshacer();
  expect(JSON.stringify(leer())).toBe(antes);
  rehacer();
  expect(JSON.stringify(leer())).toBe(despues);
}

describe('EditorVia con el historial común', () => {
  it('colocar, quitar y el trazo dejan pasos con nombre y hacen ida y vuelta', () => {
    const ed = new EditorVia(structuredClone(DOS_RECTOS));
    const v = () => ed.via;
    ed.elegir('recto');
    idaYVuelta(v, () => ed.colocar(), () => ed.deshacer(), () => ed.rehacer());
    expect(nombresVia(ed).at(-1)).toBe('Colocar recto 2 m');
    ed.elegir('curva');
    idaYVuelta(v, () => ed.colocar(), () => ed.deshacer(), () => ed.rehacer());
    expect(nombresVia(ed).at(-1)).toBe('Colocar curva 90°');
    idaYVuelta(v, () => ed.quitar('b'), () => ed.deshacer(), () => ed.rehacer());
    expect(nombresVia(ed).at(-1)).toBe('Borrar tramo');
    ed.elegir('trazo');
    ed.anadirPunto([20, 0, 20]);
    idaYVuelta(v, () => ed.anadirPunto([20, 0, 26]), () => ed.deshacer(), () => ed.rehacer());
    expect(nombresVia(ed).at(-1)).toBe('Empezar trazo');
    // Deshacer suelta el trazo activo (como siempre): se vuelve a elegir su último punto para seguirlo.
    const libre = ed.via.tramos.find((t) => t.forma.tipo === 'libre')!;
    ed.elegirPunto(libre.id, 1);
    idaYVuelta(v, () => ed.anadirPunto([22, 0, 32]), () => ed.deshacer(), () => ed.rehacer());
    expect(nombresVia(ed).at(-1)).toBe('Añadir punto');
    idaYVuelta(v, () => ed.desplazarPunto(0, 0, 1), () => ed.deshacer(), () => ed.rehacer());
    expect(nombresVia(ed).at(-1)).toBe('Subir punto');
    idaYVuelta(v, () => ed.quitarPunto(), () => ed.deshacer(), () => ed.rehacer());
    expect(nombresVia(ed).at(-1)).toBe('Quitar punto');
    for (const n of nombresVia(ed)) expect(n.length).toBeGreaterThan(0);
  });

  it('un arrastre de punto es un solo paso «Mover punto»', () => {
    const ed = new EditorVia(structuredClone(DOS_RECTOS));
    ed.elegir('trazo');
    ed.anadirPunto([20, 0, 20]);
    ed.anadirPunto([20, 0, 26]);
    const id = ed.tramoTrazo!.id;
    const largo = ed.historial.largo;
    const antes = JSON.stringify(ed.via);
    ed.empezarArrastre(id, 1);
    for (let k = 1; k <= 5; k++) ed.arrastrar([20 + k, 0, 26]);
    ed.terminarArrastre();
    expect(ed.historial.largo).toBe(largo + 1);
    expect(nombresVia(ed).at(-1)).toBe('Mover punto');
    ed.deshacer();
    expect(JSON.stringify(ed.via)).toBe(antes);
  });

  it('irA vuelve a un paso y avisa para redibujar', () => {
    let avisos = 0;
    const ed = new EditorVia(structuredClone(DOS_RECTOS), () => avisos++);
    ed.elegir('recto');
    ed.colocar();
    ed.colocar();
    ed.colocar();
    expect(ed.irA(1)).toBe(true);
    expect(ed.via.tramos).toHaveLength(3);
    expect(ed.puedeRehacer).toBe(true);
    expect(avisos).toBe(4);
    expect(historialDe('via')!.irA(0)).toBe(true);
    expect(ed.via.tramos).toHaveLength(2);
  });

  it('una vía cargada vacía su historial (como hoy) y el tope sigue en PASOS_DESHACER', () => {
    const ed = new EditorVia(structuredClone(DOS_RECTOS));
    ed.elegir('recto');
    for (let i = 0; i < PASOS_DESHACER + 20; i++) ed.colocar();
    expect(ed.historial.largo).toBe(PASOS_DESHACER + 1);
    ed.reemplazar(structuredClone(DOS_RECTOS));
    expect(ed.puedeDeshacer).toBe(false);
    expect(ed.puedeRehacer).toBe(false);
    expect(nombresVia(ed)).toEqual([NOMBRE_INICIO]);
  });

  it('el primer punto suelto de un trazo se sigue quitando con deshacer (sin ser paso)', () => {
    const ed = new EditorVia(structuredClone(DOS_RECTOS));
    ed.elegir('trazo');
    ed.anadirPunto([20, 0, 20]);
    expect(ed.pendiente).not.toBeNull();
    expect(ed.deshacer()).toBe(true);
    expect(ed.pendiente).toBeNull();
  });
});

describe('EditorEscenario con el historial común', () => {
  const nuevo = () => new EditorEscenario(escenarioArmadoVacio('e1', 'suelo', 'Prueba', '2026-12-18T10:00:00.000Z'));
  const nombres = (ed: EditorEscenario) => ed.historial.pasos().map((p) => p.nombre);
  const el = (ed: EditorEscenario) => ed.elementos;

  it('cada paso tiene nombre y hace ida y vuelta', () => {
    const ed = nuevo();
    ed.elegirHerramienta('caja');
    idaYVuelta(() => el(ed), () => ed.colocar([0, 0, 0]), () => ed.deshacer(), () => ed.rehacer());
    expect(nombres(ed).at(-1)).toBe('Colocar caja');
    ed.elegirHerramienta('caja');
    ed.elegir(ed.elementos[0]!.id);
    idaYVuelta(() => el(ed), () => ed.mover([1, 0, 0]), () => ed.deshacer(), () => ed.rehacer());
    expect(nombres(ed).at(-1)).toBe('Mover objeto');
    ed.elegir(ed.elementos[0]!.id);
    idaYVuelta(() => el(ed), () => ed.girar(1), () => ed.deshacer(), () => ed.rehacer());
    expect(nombres(ed).at(-1)).toBe('Girar 15°');
    ed.elegir(ed.elementos[0]!.id);
    idaYVuelta(() => el(ed), () => ed.ajustar({ masaKg: 30 }), () => ed.deshacer(), () => ed.rehacer());
    expect(nombres(ed).at(-1)).toBe('Ajustar masa');
    ed.elegir(ed.elementos[0]!.id);
    idaYVuelta(() => el(ed), () => ed.duplicar(), () => ed.deshacer(), () => ed.rehacer());
    expect(nombres(ed).at(-1)).toBe('Duplicar objeto');
    ed.elegir(ed.elementos[0]!.id);
    idaYVuelta(() => el(ed), () => ed.quitar(), () => ed.deshacer(), () => ed.rehacer());
    expect(nombres(ed).at(-1)).toBe('Borrar objeto');
  });

  it('los puntos del empujador: añadir, quitar y mover (arrastre = un paso)', () => {
    const ed = nuevo();
    ed.elegirHerramienta('empujador');
    ed.colocar([0, 0, 0]);
    ed.elegir(ed.elementos[0]!.id);
    idaYVuelta(() => el(ed), () => ed.anadirPunto(), () => ed.deshacer(), () => ed.rehacer());
    expect(nombres(ed).at(-1)).toBe('Añadir punto');
    ed.elegir(ed.elementos[0]!.id);
    const largo = ed.historial.largo;
    ed.moverPunto(1, [3, 0, 0]);
    ed.moverPunto(1, [3.5, 0, 0]);
    ed.moverPunto(1, [4, 0, 0]);
    expect(ed.historial.largo).toBe(largo + 1);
    expect(nombres(ed).at(-1)).toBe('Mover punto B');
    ed.cerrarArrastre();
    ed.moverPunto(1, [5, 0, 0]);
    expect(ed.historial.largo).toBe(largo + 2);
    idaYVuelta(() => el(ed), () => ed.quitarPunto(), () => ed.deshacer(), () => ed.rehacer());
    expect(nombres(ed).at(-1)).toBe('Quitar punto');
    expect(VENTANA_ARRASTRE_MS).toBeGreaterThan(0);
  });

  it('una barra arrastrada (ajustes seguidos del mismo campo) es un paso', () => {
    const ed = nuevo();
    ed.elegirHerramienta('caja');
    ed.colocar([0, 0, 0]);
    ed.elegir(ed.elementos[0]!.id);
    const largo = ed.historial.largo;
    for (const m of [10, 20, 30, 40]) ed.ajustar({ masaKg: m });
    expect(ed.historial.largo).toBe(largo + 1);
    ed.ajustar({ friccion: 0.2 });
    expect(ed.historial.largo).toBe(largo + 2);
  });

  it('irA, el registro y abrir otro escenario vacía el historial (como hoy)', () => {
    const ed = nuevo();
    ed.elegirHerramienta('caja');
    ed.colocar([0, 0, 0]);
    ed.colocar([2, 0, 0]);
    expect(ed.irA(1)).toBe(true);
    expect(ed.elementos).toHaveLength(1);
    expect(historialDe('escenario')!.irA(0)).toBe(true);
    expect(ed.elementos).toHaveLength(0);
    ed.reemplazar(escenarioArmadoVacio('e2', 'suelo', 'Otro', '2026-12-18T10:00:00.000Z'));
    expect(ed.puedeDeshacer).toBe(false);
    expect(ed.puedeRehacer).toBe(false);
    expect(nombres(ed)).toEqual([NOMBRE_INICIO]);
  });

  it('renombrar el escenario no es un paso', () => {
    const ed = nuevo();
    ed.fijarNombre('Otro');
    expect(ed.puedeDeshacer).toBe(false);
  });
});
