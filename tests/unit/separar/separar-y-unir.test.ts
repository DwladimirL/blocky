// BL-T18-SEPARAR (D-164, D-165): «Separar» deja lo elegido en el suelo con un solo Deshacer, «Solo esta» saca una y deja las otras, y «Unir» lo devuelve.
import { describe, expect, it } from 'vitest';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { poner, taller as tallerF9 } from '../taller-f9/ayuda';
import { huella, tallerFalso } from './taller-falso';

/** Cinco bloques en fila a lo largo de Z: p0…p4. */
function cadena(n = 5): { grafo: GrafoVehiculo; p: string[] } {
  const t = tallerF9();
  const p = [poner(t.modelo, 'bloque')];
  while (p.length < n) p.push(poner(t.modelo, 'bloque', { pieza: p.at(-1)!, punto: 'z+' }));
  return { grafo: t.modelo.grafo, p };
}
/** `uid` sin uniones y corrida hacia adelante. */
const lejos = (g: GrafoVehiculo, uid: string, z: number): GrafoVehiculo => ({ ...g, uniones: g.uniones.filter((u) => u.a.pieza !== uid && u.b.pieza !== uid), piezas: g.piezas.map((x) => (x.uid === uid ? { ...x, posicion: [x.posicion[0], x.posicion[1], x.posicion[2] + z] } : x)) });
const elegir = (t: ReturnType<typeof tallerFalso>, uid: string) => t.taller.sel.elegir({ tipo: 'pieza', pieza: uid });

describe('separar y volver a unir', () => {
  it('Separar la deja en la mano, en el suelo libre de al lado; Intro la suelta y un Deshacer deja el grafo idéntico', () => {
    const { grafo, p } = cadena();
    const t = tallerFalso(grafo);
    const antes = JSON.stringify(t.modelo.grafo);
    elegir(t, p[4]!);
    const pasos = t.modelo.historial.indice;
    expect(t.taller.separar()).toEqual({ ok: true });
    expect(JSON.stringify(t.modelo.grafo)).toBe(antes);
    t.taller.aplicar('teclado');
    expect(t.modelo.historial.indice).toBe(pasos + 1);
    expect(t.modelo.vista.uniones.some((u) => u.a.pieza === p[4] || u.b.pieza === p[4])).toBe(false);
    expect(t.taller.sueltasALaVista().uids).toEqual([p[4]]);
    expect(t.dicho.at(-1)).toMatch(/queda suelto en el suelo/);
    t.modelo.deshacer();
    expect(JSON.stringify(t.modelo.grafo)).toBe(antes);
  });

  it('Esc la devuelve sin sumar un paso y con lo elegido como estaba', () => {
    const { grafo, p } = cadena();
    const t = tallerFalso(grafo);
    elegir(t, p[4]!);
    const pasos = t.modelo.historial.indice;
    t.taller.separar();
    expect(t.taller.subirNivel()).toBe(true);
    expect(t.modelo.historial.indice).toBe(pasos);
    expect(t.taller.sel.seleccion).toEqual({ tipo: 'pieza', pieza: p[4] });
    expect(t.dicho.at(-1)).toBe('cancelada');
  });

  it('la del medio se lleva el tramo; con «Solo esta» sale una y las de la punta quedan sueltas donde están', () => {
    const { grafo, p } = cadena();
    const t = tallerFalso(grafo);
    elegir(t, p[2]!);
    expect(t.taller.loQueSeIria()!.van).toHaveLength(3);
    expect(t.taller.notaDeElegida).toBe('al jalar se van 3 piezas');
    expect(t.taller.aplicarAccion('soloEsta' as never).ok).toBe(true);
    expect(t.taller.notaDeElegida).toBe('al jalar sale sola');
    const donde = t.modelo.grafo.piezas.filter((x) => x.uid === p[3] || x.uid === p[4]);
    const pasos = t.modelo.historial.indice;
    t.taller.separar();
    t.taller.aplicar('teclado');
    expect(t.modelo.historial.indice).toBe(pasos + 1);
    expect(t.modelo.grafo.piezas.filter((x) => x.uid === p[3] || x.uid === p[4])).toEqual(donde);
    expect(t.taller.sueltasALaVista().uids).toHaveLength(3);
    // p3 y p4 siguen unidas entre sí: son un grupo; la que salió, otro.
    expect(t.taller.sueltasALaVista().grupos).toHaveLength(2);
    t.modelo.deshacer();
    expect(huella(t.modelo.grafo)).toEqual(huella(grafo));
  });

  it('«Solo esta» se apaga al elegir otra pieza', () => {
    const { grafo, p } = cadena();
    const t = tallerFalso(grafo);
    elegir(t, p[2]!);
    t.taller.aplicarAccion('soloEsta' as never);
    elegir(t, p[3]!);
    elegir(t, p[2]!);
    expect(t.taller.loQueSeIria()!.van).toHaveLength(3);
  });

  it('sin nada que la una, Separar dice por qué y no cambia nada', () => {
    const { grafo, p } = cadena(1);
    const t = tallerFalso(grafo);
    elegir(t, p[0]!);
    expect(t.taller.separar()).toEqual({ ok: false, motivo: 'No está unida a nada más.' });
  });

  it('separada y unida otra vez en el mismo sitio, las mismas uniones', () => {
    // Se arma con el encaje de siempre, se aparta medio metro y «Unir» la devuelve a donde estaba.
    const { grafo, p } = cadena(2);
    const t = tallerFalso(lejos(grafo, p[1]!, 1.5));
    elegir(t, p[1]!);
    expect(t.taller.unirSuelta()).toEqual({ ok: true });
    const armado = t.modelo.grafo;
    const otra = tallerFalso(lejos(armado, p[1]!, 1.5));
    elegir(otra, p[1]!);
    expect(otra.taller.unirSuelta()).toEqual({ ok: true });
    expect(huella(otra.modelo.grafo)).toEqual(huella(armado));
    expect(otra.modelo.vista.piezas.find((x) => x.uid === p[1])!.posicion).toEqual(grafo.piezas.find((x) => x.uid === p[1])!.posicion);
  });

  it('«Unir» lleva la suelta a un sitio libre en un solo paso', () => {
    const { grafo, p } = cadena(3);
    const suelto: GrafoVehiculo = { ...grafo, uniones: grafo.uniones.filter((u) => u.a.pieza !== p[2] && u.b.pieza !== p[2]), piezas: grafo.piezas.map((x) => (x.uid === p[2] ? { ...x, posicion: [2.25, 0.25, 0.25] } : x)) };
    const t = tallerFalso(suelto);
    expect(t.taller.sueltasALaVista()).toMatchObject({ uids: [p[2]], kg: 25 });
    t.taller.verSueltas();
    const pasos = t.modelo.historial.indice;
    expect(t.taller.unirSuelta()).toEqual({ ok: true });
    expect(t.modelo.historial.indice).toBe(pasos + 1);
    expect(t.taller.sueltasALaVista().uids).toEqual([]);
  });
});
