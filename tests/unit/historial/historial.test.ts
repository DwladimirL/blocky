// BL-MJ-22: el historial común (puro): pasos con nombre, deshacer/rehacer, irA, agrupar un arrastre, topes de pasos y de memoria.
import { describe, expect, it } from 'vitest';
import { Historial, NOMBRE_INICIO, nombreValido, tamanoAproxBytes } from '../../../src/historial/historial';
import { historialDe, registrarHistorial } from '../../../src/historial/registro';

const reloj = () => {
  let t = 0;
  return { ahora: () => t, pasar: (ms: number) => (t += ms) };
};

describe('Historial', () => {
  it('empieza en el inicio, sin nada que deshacer', () => {
    const h = new Historial(0, { documento: 'vehiculo' });
    expect(h.actual).toBe(0);
    expect(h.puedeDeshacer).toBe(false);
    expect(h.puedeRehacer).toBe(false);
    expect(h.pasos()).toEqual([{ indice: 0, nombre: NOMBRE_INICIO, actual: true }]);
  });

  it('ida y vuelta: deshacer y rehacer devuelven cada estado con su nombre', () => {
    const h = new Historial('a', { documento: 'via' });
    h.registrar('b', 'Colocar recto 2 m');
    h.registrar('c', 'Borrar tramo');
    expect(h.siguienteDeshacer).toBe('Borrar tramo');
    expect(h.deshacer()).toBe('b');
    expect(h.siguienteRehacer).toBe('Borrar tramo');
    expect(h.deshacer()).toBe('a');
    expect(h.deshacer()).toBeNull();
    expect(h.rehacer()).toBe('b');
    expect(h.rehacer()).toBe('c');
    expect(h.rehacer()).toBeNull();
    expect(h.pasos().map((p) => p.nombre)).toEqual([NOMBRE_INICIO, 'Colocar recto 2 m', 'Borrar tramo']);
  });

  it('un paso nuevo tras deshacer tira lo rehacible', () => {
    const h = new Historial(0, { documento: 'escenario' });
    h.registrar(1, 'uno');
    h.registrar(2, 'dos');
    h.deshacer();
    h.registrar(3, 'tres');
    expect(h.puedeRehacer).toBe(false);
    expect(h.pasos().map((p) => p.nombre)).toEqual([NOMBRE_INICIO, 'uno', 'tres']);
  });

  it('irA salta a cualquier paso, atrás y adelante, y marca el de ahora', () => {
    const h = new Historial(0, { documento: 'vehiculo' });
    for (let i = 1; i <= 5; i++) h.registrar(i, `paso ${i}`);
    expect(h.irA(2)).toBe(2);
    expect(h.pasos().find((p) => p.actual)!.indice).toBe(2);
    expect(h.puedeRehacer).toBe(true);
    expect(h.irA(5)).toBe(5);
    expect(h.irA(0)).toBe(0);
    expect(h.irA(0)).toBeNull();
    expect(h.irA(9)).toBeNull();
    expect(h.irA(-1)).toBeNull();
    expect(h.irA(1.5)).toBeNull();
    expect(h.largo).toBe(6);
  });

  it('agrupa un arrastre: pasos seguidos del mismo grupo dentro de la ventana son uno', () => {
    const r = reloj();
    const h = new Historial(0, { documento: 'escenario', reloj: r.ahora });
    h.registrar(1, 'Mover objeto', { grupo: 'objeto:a' });
    r.pasar(100);
    h.registrar(2, 'Mover objeto', { grupo: 'objeto:a' });
    r.pasar(100);
    h.registrar(3, 'Mover objeto', { grupo: 'objeto:a' });
    expect(h.largo).toBe(2);
    expect(h.actual).toBe(3);
    expect(h.deshacer()).toBe(0);
  });

  it('no agrupa con otro grupo, con una pausa larga, tras cerrar el grupo ni tras deshacer', () => {
    const r = reloj();
    const h = new Historial(0, { documento: 'escenario', reloj: r.ahora });
    h.registrar(1, 'a', { grupo: 'g' });
    h.registrar(2, 'b', { grupo: 'otro' });
    expect(h.largo).toBe(3);
    r.pasar(5000);
    h.registrar(3, 'b', { grupo: 'otro' });
    expect(h.largo).toBe(4);
    h.cerrarGrupo();
    h.registrar(4, 'b', { grupo: 'otro' });
    expect(h.largo).toBe(5);
    h.deshacer();
    h.registrar(5, 'b', { grupo: 'otro' });
    expect(h.pasos().map((p) => p.nombre)).toEqual([NOMBRE_INICIO, 'a', 'b', 'b', 'b']);
    expect(h.actual).toBe(5);
    // Un paso sin grupo cierra el grupo de antes.
    h.registrar(6, 'c');
    h.registrar(7, 'b', { grupo: 'otro' });
    expect(h.largo).toBe(7);
  });

  it('tope de pasos: salen los más viejos y el primero que queda se llama Inicio', () => {
    const h = new Historial(0, { documento: 'via', topePasos: 3 });
    for (let i = 1; i <= 6; i++) h.registrar(i, `paso ${i}`);
    expect(h.largo).toBe(4);
    expect(h.pasos().map((p) => p.nombre)).toEqual([NOMBRE_INICIO, 'paso 4', 'paso 5', 'paso 6']);
    expect(h.deshacer()).toBe(5);
    expect(h.deshacer()).toBe(4);
    expect(h.deshacer()).toBe(3);
    expect(h.deshacer()).toBeNull();
  });

  it('tope de memoria: saca los viejos hasta caber, nunca el estado de ahora', () => {
    const h = new Historial<string>('', { documento: 'vehiculo', topeBytes: 100, medir: (s) => s.length });
    h.registrar('x'.repeat(40), 'a');
    h.registrar('x'.repeat(40), 'b');
    expect(h.bytesUsados).toBe(80);
    h.registrar('x'.repeat(40), 'c');
    expect(h.bytesUsados).toBeLessThanOrEqual(100);
    expect(h.largo).toBe(2);
    h.registrar('x'.repeat(500), 'd');
    expect(h.actual.length).toBe(500);
    expect(h.largo).toBe(1);
    expect(h.puedeDeshacer).toBe(false);
  });

  it('vaciar empieza de nuevo (abrir otro documento)', () => {
    const h = new Historial(0, { documento: 'via' });
    h.registrar(1, 'a');
    h.deshacer();
    h.vaciar(9);
    expect(h.actual).toBe(9);
    expect(h.puedeDeshacer).toBe(false);
    expect(h.puedeRehacer).toBe(false);
    expect(h.largo).toBe(1);
  });

  it('avisa a sus oyentes en cada cambio de la lista', () => {
    const h = new Historial(0, { documento: 'via' });
    let n = 0;
    const soltar = h.alCambiar(() => n++);
    h.registrar(1, 'a');
    h.deshacer();
    h.rehacer();
    h.irA(0);
    h.vaciar(0);
    expect(n).toBe(5);
    soltar();
    h.registrar(2, 'b');
    expect(n).toBe(5);
  });

  it('un nombre nunca queda vacío ni largo', () => {
    expect(nombreValido('   ')).toBe('Cambio');
    expect(nombreValido(' Mover\n2  piezas ')).toBe('Mover 2 piezas');
    expect(nombreValido('x'.repeat(80)).length).toBe(48);
    const h = new Historial(0, { documento: 'vehiculo' });
    h.registrar(1, '');
    expect(h.pasos()[1]!.nombre).toBe('Cambio');
  });

  it('tamanoAproxBytes crece con el contenido y cuenta los arreglos tipados', () => {
    expect(tamanoAproxBytes({ a: [1, 2, 3] })).toBeGreaterThan(tamanoAproxBytes({ a: [1] }));
    expect(tamanoAproxBytes(new Float32Array(1000))).toBe(4000);
  });

  it('el registro guarda el último historial de cada documento', () => {
    const h = new Historial(0, { documento: 'escenario' });
    const quitar = registrarHistorial(h);
    h.registrar(1, 'a');
    const f = historialDe('escenario')!;
    expect(f.pasos()).toHaveLength(2);
    expect(f.irA(0)).toBe(true);
    expect(h.actual).toBe(0);
    quitar();
    expect(historialDe('escenario')).toBeNull();
  });
});
