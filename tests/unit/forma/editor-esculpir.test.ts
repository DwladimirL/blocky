// Nodo `editor-construccion` + `modelo-vehiculo` con `esculpido-piezas` (D-29): mover y sumar puntos, huecos, uniones que siguen,
// deshacer y rehacer (un paso por gesto), planos con la forma esculpida y planos de antes (F2) que siguen cargando.
import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../../src/catalogo';
import { construirEsculpido, enHueco, esculpidoInicial } from '../../../src/catalogo/parametricas/esculpido';
import { CARRO_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { Vec3 } from '../../../src/contratos/comunes';
import type { GrafoVehiculo, PiezaColocada } from '../../../src/contratos/vehiculo';
import { grafoVacio } from '../../../src/contratos/vehiculo';
import { cambiarHueco, esculpidoActual, motivoNoEsculpible, moverPunto, ponerHueco, quitarHueco, quitarPunto, restablecerEsculpido, sumarPunto, aristasConCentro } from '../../../src/editor/esculpir';
import { cambiarForma } from '../../../src/editor/forma';
import { AlmacenPlanos, crearPlano } from '../../../src/planos/almacen';
import { colliderEscalado, masaKg, puntosEnVehiculo, volumenM3 } from '../../../src/vehiculo/geometria';
import { convexosDePieza } from '../../../src/vehiculo/colliders-esculpidos';
import { ModeloVehiculo } from '../../../src/vehiculo/modelo';
import { aTexto, leerGrafo, serializarGrafo } from '../../../src/vehiculo/serializacion';

const def = cargarCatalogo().obtener;
const existe = (t: string) => !!def(t);

const bloque = (uid: string, posicion: Vec3): PiezaColocada => ({ uid, tipo: 'bloque', posicion, rotacion: [0, 0, 0], enGrilla: true });
/** Un bloque y otro encima, unidos por la cara de arriba del primero. */
const torre = (): GrafoVehiculo => ({
  ...grafoVacio('torre'),
  piezas: [bloque('a', [0, 0.25, 0]), bloque('b', [0, 0.75, 0])],
  uniones: [{ uid: 'u1', tipo: 'fija', a: { pieza: 'a', punto: 'y+' }, b: { pieza: 'b', punto: 'y-' } }],
});
const solo = (): GrafoVehiculo => ({ ...grafoVacio('solo'), piezas: [bloque('a', [0, 0.25, 0])] });
const pieza = (g: GrafoVehiculo, uid: string) => g.piezas.find((p) => p.uid === uid)!;
const centroUnion = (g: GrafoVehiculo, uid: string, id: string) => {
  const p = pieza(g, uid);
  return puntosEnVehiculo(def(p.tipo)!, p).find((x) => x.id === id)!.posicion;
};

describe('editor · mover, sumar y quitar puntos de control', () => {
  it('mover un punto deja la pieza esculpida, con la masa que dice su volumen × densidad (la escala y el ahusado quedan horneados)', () => {
    const r = moverPunto(solo(), def, 'a', 'v7', [0.25, 0.375, 0.25]);
    expect(r.ok).toBe(true);
    const p = pieza(r.grafo, 'a');
    expect(p.esculpido?.puntos).toHaveLength(8);
    expect(p.parametros).toBeUndefined(); // densidad de fábrica, escala 1, ahusado 0: no hace falta guardarlos
    const d = def('bloque')!;
    expect(volumenM3(d, p)).toBeCloseTo(0.125 + (0.25 * 0.125) / 4, 9);
    expect(masaKg(d, p)).toBeCloseTo(volumenM3(d, p) * 200, 9);
    // El grafo de partida no se tocó.
    expect(pieza(solo(), 'a').esculpido).toBeUndefined();
  });

  it('una pieza con escala y densidad propias las conserva al esculpirse: la escala queda en los puntos, la densidad en `parametros`', () => {
    const g = solo();
    pieza(g, 'a').parametros = { escala: [2, 1, 1], ahusado: 0, densidadKgM3: 500 };
    const antes = volumenM3(def('bloque')!, pieza(g, 'a'));
    const r = moverPunto(g, def, 'a', 'v7', [0.5, 0.25, 0.25]); // v7 ya estaba en x = 0,5 (ancho 1 m): se queda igual
    expect(r.ok).toBe(true);
    const p = pieza(r.grafo, 'a');
    expect(p.parametros).toEqual({ escala: [1, 1, 1], ahusado: 0, densidadKgM3: 500 });
    expect(volumenM3(def('bloque')!, p)).toBeCloseTo(antes, 9);
  });

  it('cada punto tiene un tope (2,5 m del centro): más allá se recorta y se avisa', () => {
    const r = moverPunto(solo(), def, 'a', 'v7', [9, 0.25, 0.25]);
    expect(r.avisos.join(' ')).toMatch(/recort/);
    expect(pieza(r.grafo, 'a').esculpido!.puntos.find((p) => p.id === 'v7')!.posicion[0]).toBe(2.5);
  });

  it('una cara que da la vuelta no se aplica y dice por qué; el grafo vuelve igual', () => {
    const g = solo();
    const r = moverPunto(g, def, 'a', 'v7', [0.25, -0.5, 0.25]);
    expect(r.ok).toBe(false);
    expect(r.motivo).toBeTruthy();
    expect(r.grafo).toEqual(g);
  });

  it('un punto que no existe se rechaza', () => {
    expect(moverPunto(solo(), def, 'a', 'zz', [0, 0, 0]).ok).toBe(false);
  });

  it('sumar un punto en una arista (el medio) no cambia el volumen; quitarlo vuelve a 8 puntos; las esquinas no se quitan', () => {
    const g0 = solo();
    const aristas = aristasConCentro(esculpidoActual(g0, def, 'a')!);
    expect(aristas).toHaveLength(12);
    const s = sumarPunto(g0, def, 'a', ['v4', 'v5']);
    expect(s.ok).toBe(true);
    expect(s.id).toBe('p1');
    expect(volumenM3(def('bloque')!, pieza(s.grafo, 'a'))).toBeCloseTo(0.125, 9);
    expect(pieza(s.grafo, 'a').esculpido!.puntos).toHaveLength(9);
    const q = quitarPunto(s.grafo, def, 'a', 'p1');
    expect(q.ok).toBe(true);
    expect(pieza(q.grafo, 'a').esculpido!.puntos).toHaveLength(8);
    expect(quitarPunto(s.grafo, def, 'a', 'v3').ok).toBe(false);
    expect(sumarPunto(g0, def, 'a', ['v0', 'v7']).ok).toBe(false);
  });

  it('no se pueden pasar de 24 puntos de control', () => {
    let g = solo();
    const aristas: [string, string][] = [['v0', 'v1'], ['v1', 'v3'], ['v3', 'v2'], ['v2', 'v0'], ['v4', 'v5'], ['v5', 'v7'], ['v7', 'v6'], ['v6', 'v4'], ['v0', 'v4'], ['v1', 'v5'], ['v3', 'v7'], ['v2', 'v6']];
    for (const a of aristas) g = sumarPunto(g, def, 'a', a).grafo;
    expect(pieza(g, 'a').esculpido!.puntos).toHaveLength(20);
    for (const a of [['v0', 'p1'], ['v1', 'p2'], ['v3', 'p3'], ['v2', 'p4']] as [string, string][]) g = sumarPunto(g, def, 'a', a).grafo;
    expect(pieza(g, 'a').esculpido!.puntos).toHaveLength(24);
    const r = sumarPunto(g, def, 'a', ['v4', 'p5']);
    expect(r.ok).toBe(false);
    expect(r.motivo).toMatch(/24/);
  });

  it('«Forma de fábrica» vuelve al bloque (con su densidad) y a sus caras', () => {
    const g = moverPunto(solo(), def, 'a', 'v7', [0.25, 0.375, 0.25]).grafo;
    const r = restablecerEsculpido(g, def, 'a');
    expect(r.ok).toBe(true);
    expect(pieza(r.grafo, 'a').esculpido).toBeUndefined();
    expect(volumenM3(def('bloque')!, pieza(r.grafo, 'a'))).toBeCloseTo(0.125, 9);
    expect(restablecerEsculpido(solo(), def, 'a').ok).toBe(false);
  });
});

describe('editor · huecos de caja y de cilindro', () => {
  it('sumar un hueco de cilindro baja la masa en ρ·π·r²·largo; cambiar su radio la baja más; quitarlo la devuelve', () => {
    const d = def('bloque')!;
    const r1 = ponerHueco(solo(), def, 'a', 'cilindro', 'z');
    expect(r1.ok).toBe(true);
    expect(r1.id).toBe('h1');
    const m1 = masaKg(d, pieza(r1.grafo, 'a'));
    expect(m1).toBeLessThan(25);
    const radio = 0.08;
    expect(m1).toBeCloseTo((0.125 - Math.PI * radio * radio * 0.5) * 200, 6);
    const r2 = cambiarHueco(r1.grafo, def, 'a', 'h1', { radio: 0.12 });
    expect(masaKg(d, pieza(r2.grafo, 'a'))).toBeLessThan(m1);
    const r3 = quitarHueco(r2.grafo, def, 'a', 'h1');
    expect(masaKg(d, pieza(r3.grafo, 'a'))).toBeCloseTo(25, 9);
  });

  it('un hueco que sale por un lado quita menos: la masa sube al sacarlo', () => {
    const d = def('bloque')!;
    const g = ponerHueco(solo(), def, 'a', 'caja', 'z').grafo;
    const adentro = masaKg(d, pieza(g, 'a'));
    const afuera = cambiarHueco(g, def, 'a', 'h1', { posicion: [0.25, 0, 0] });
    expect(afuera.ok).toBe(true);
    expect(masaKg(d, pieza(afuera.grafo, 'a'))).toBeGreaterThan(adentro);
  });

  it('un hueco con medida fuera de rango se recorta y se avisa; hay un tope de 4 huecos', () => {
    const g1 = ponerHueco(solo(), def, 'a', 'cilindro', 'z').grafo;
    const r = cambiarHueco(g1, def, 'a', 'h1', { radio: 0.001 });
    expect(r.avisos.join(' ')).toMatch(/recort/);
    let g = solo();
    for (let i = 0; i < 4; i++) {
      g = ponerHueco(g, def, 'a', 'cilindro', 'z').grafo;
      g = cambiarHueco(g, def, 'a', `h${i + 1}`, { posicion: [[-0.15, -0.15, 0][i % 3]!, [0.15, -0.15, 0.15][i % 3]!, 0] as Vec3, radio: 0.03 }).grafo;
    }
    expect(pieza(g, 'a').esculpido!.huecos).toHaveLength(4);
    expect(ponerHueco(g, def, 'a', 'caja').ok).toBe(false);
  });

  it('un hueco que parte la pieza en dos no se aplica', () => {
    const g = ponerHueco(solo(), def, 'a', 'caja', 'x').grafo;
    const r = cambiarHueco(g, def, 'a', 'h1', { medidas: [0.6, 0.1, 0.6] });
    expect(r.ok).toBe(false);
    expect(r.motivo).toBeTruthy();
  });
});

describe('editor · las uniones siguen la forma', () => {
  it('al mover una esquina de arriba de lado, la pieza pegada a esa cara no se mueve: el pivote queda fijo (BL-VR-3)', () => {
    const g = torre();
    const r = moverPunto(g, def, 'a', 'v7', [0.375, 0.25, 0.25]);
    expect(r.ok).toBe(true);
    expect(r.desplazadas).toEqual([]);
    expect(r.estiradas).toBe(0);
    expect(r.avisos.join(' ')).not.toMatch(/se corren/);
    expect(pieza(r.grafo, 'b').posicion).toEqual([0, 0.75, 0]);
    expect(pieza(r.grafo, 'a').posicion).toEqual([0, 0.25, 0]);
    expect(r.grafo.uniones).toHaveLength(1);
  });

  it('al subir una esquina de la cara unida, la vecina solo sube hasta apoyarse en esa esquina, sin correrse de lado (BL-VR-3)', () => {
    const r = moverPunto(torre(), def, 'a', 'v7', [0.25, 0.375, 0.25]);
    expect(r.ok).toBe(true);
    const b = pieza(r.grafo, 'b').posicion;
    expect(b[0]).toBe(0);
    expect(b[2]).toBe(0);
    expect(b[1]).toBeCloseTo(0.75 + 0.125, 4); // la esquina subida es lo más alto debajo de la vecina: ahí se apoya, sin meterse
    expect(r.estiradas).toBe(0);
  });

  it('subir las cuatro esquinas de arriba, una por una, lleva la vecina arriba con la cara entera y sigue pegada', () => {
    let g = torre();
    const arriba = esculpidoActual(g, def, 'a')!.puntos.filter((p) => p.posicion[1] > 0);
    expect(arriba).toHaveLength(4);
    for (const p of arriba) {
      const r = moverPunto(g, def, 'a', p.id, [p.posicion[0], p.posicion[1] + 0.25, p.posicion[2]]);
      expect(r.ok).toBe(true);
      g = r.grafo;
    }
    expect(pieza(g, 'b').posicion[0]).toBeCloseTo(0, 6);
    expect(pieza(g, 'b').posicion[1]).toBeCloseTo(1, 4);
    expect(pieza(g, 'b').posicion[2]).toBeCloseTo(0, 6);
    expect(centroUnion(g, 'a', 'y+').distanceTo(centroUnion(g, 'b', 'y-'))).toBeLessThan(0.02);
  });

  it('esculpir una esquina del chasis no corre el resto del vehículo (lo que cuelga de otras caras se queda en su lugar)', () => {
    // Chasis «a» con un bloque arriba, uno a cada lado y uno adelante; se baja una esquina de abajo (antes la envolvente centrada crecía
    // también hacia arriba y chocaba con «b», o el centro de las caras corría a todos).
    const g: GrafoVehiculo = {
      ...grafoVacio('chasis'),
      piezas: [bloque('a', [0, 0.25, 0]), bloque('b', [0, 0.75, 0]), bloque('c', [0.5, 0.25, 0]), bloque('d', [-0.5, 0.25, 0]), bloque('e', [0, 0.25, 0.5])],
      uniones: [
        { uid: 'u1', tipo: 'fija', a: { pieza: 'a', punto: 'y+' }, b: { pieza: 'b', punto: 'y-' } },
        { uid: 'u2', tipo: 'fija', a: { pieza: 'a', punto: 'x+' }, b: { pieza: 'c', punto: 'x-' } },
        { uid: 'u3', tipo: 'fija', a: { pieza: 'a', punto: 'x-' }, b: { pieza: 'd', punto: 'x+' } },
        { uid: 'u4', tipo: 'fija', a: { pieza: 'a', punto: 'z+' }, b: { pieza: 'e', punto: 'z-' } },
      ],
    };
    const abajo = esculpidoActual(g, def, 'a')!.puntos.find((p) => p.posicion[1] < 0 && p.posicion[0] < 0 && p.posicion[2] < 0)!;
    let h = g;
    for (const paso of [0.125, 0.25]) {
      const r = moverPunto(h, def, 'a', abajo.id, [abajo.posicion[0], abajo.posicion[1] - paso, abajo.posicion[2]]);
      expect(r.motivo).toBeUndefined();
      expect(r.desplazadas).toEqual([]);
      h = r.grafo;
    }
    for (const uid of ['a', 'b', 'c', 'd', 'e']) expect(pieza(h, uid).posicion).toEqual(pieza(g, uid).posicion);
  });

  it('un hueco que se come la cara de una unión se rechaza y dice con qué pieza está unida', () => {
    const g = torre();
    // Con la cara de arriba de «a» unida a «b», un hueco de caja que casi la vacía.
    const e = esculpidoActual(g, def, 'a')!;
    expect(e.huecos).toHaveLength(0);
    const con = ponerHueco(g, def, 'a', 'caja', 'y');
    expect(con.ok).toBe(true); // el hueco que atraviesa de arriba a abajo deja el centro de la cara: el punto se corre y la unión sigue
    const grande = cambiarHueco(con.grafo, def, 'a', 'h1', { medidas: [0.48, 0.2, 0.48], posicion: [0, 0.25, 0] });
    expect(grande.ok).toBe(false);
    expect(grande.motivo).toMatch(/unida/);
  });

  it('un hueco en el centro de una cara unida corre el punto de unión a un lugar libre y la pieza vecina lo sigue', () => {
    const g = torre();
    const r = ponerHueco(g, def, 'a', 'cilindro', 'y');
    expect(r.ok).toBe(true);
    const a = pieza(r.grafo, 'a');
    const p = construirEsculpido(def('bloque')!, a.esculpido!).puntosUnion.find((u) => u.id === 'y+')!;
    const h = a.esculpido!.huecos[0]!;
    expect(enHueco(h, [p.posicion[0], 0, p.posicion[2]])).toBe(false);
    expect(centroUnion(r.grafo, 'a', 'y+').distanceTo(centroUnion(r.grafo, 'b', 'y-'))).toBeLessThan(0.02);
  });

  it('una pieza soldada se esculpe (BL-MOD parte 2: en conjunto con su grupo); las que no son bloques de estructura no', () => {
    const g = torre();
    pieza(g, 'a').soldadura = 's1';
    pieza(g, 'b').soldadura = 's1';
    expect(motivoNoEsculpible(g, def, 'a')).toBeNull();
    const c = { ...grafoVacio('c'), piezas: [{ uid: 'r', tipo: 'rueda', posicion: [0, 0.35, 0] as Vec3, rotacion: [0, 0, 0] as Vec3, enGrilla: true }] };
    expect(motivoNoEsculpible(c, def, 'r')).toMatch(/no se puede esculpir/);
    expect(motivoNoEsculpible(solo(), def, 'a')).toBeNull();
  });

  it('en una pieza esculpida, la escala y el ahusado no se cambian por fuera (ya están en los puntos); la densidad sí', () => {
    const g = moverPunto(solo(), def, 'a', 'v7', [0.25, 0.375, 0.25]).grafo;
    expect(cambiarForma(g, def, 'a', { escala: [2, 1, 1] }).ok).toBe(false);
    expect(cambiarForma(g, def, 'a', { ahusado: 0.3 }).ok).toBe(false);
    const d = cambiarForma(g, def, 'a', { densidadKgM3: 400 });
    expect(d.ok).toBe(true);
    expect(masaKg(def('bloque')!, pieza(d.grafo, 'a'))).toBeCloseTo(volumenM3(def('bloque')!, pieza(g, 'a')) * 400, 9);
  });
});

describe('modelo · deshacer y rehacer con la forma esculpida', () => {
  it('cada gesto es un paso: mover, sumar, hueco… y deshacer/rehacer devuelven exactamente cada forma', () => {
    const m = new ModeloVehiculo(solo());
    const pasos: GrafoVehiculo[] = [m.grafo];
    const aplicar = (r: { ok: boolean; grafo: GrafoVehiculo }) => {
      expect(r.ok).toBe(true);
      m.aplicarCambio(r.grafo);
      pasos.push(m.grafo);
    };
    aplicar(moverPunto(m.grafo, def, 'a', 'v7', [0.25, 0.375, 0.25]));
    aplicar(sumarPunto(m.grafo, def, 'a', ['v4', 'v5']));
    aplicar(ponerHueco(m.grafo, def, 'a', 'cilindro', 'z'));
    for (let i = pasos.length - 1; i > 0; i--) {
      expect(m.grafo).toEqual(pasos[i]);
      m.deshacer();
    }
    expect(m.grafo).toEqual(pasos[0]);
    expect(m.puedeDeshacer()).toBe(false);
    for (let i = 1; i < pasos.length; i++) {
      m.rehacer();
      expect(m.grafo).toEqual(pasos[i]);
    }
    expect(m.puedeRehacer()).toBe(false);
  });
});

describe('guardado-planos · la forma esculpida en el plano', () => {
  const esculpido = (): GrafoVehiculo => {
    let g = torre();
    g = moverPunto(g, def, 'a', 'v7', [0.25, 0.375, 0.25]).grafo;
    g = sumarPunto(g, def, 'b', ['v4', 'v5']).grafo;
    g = ponerHueco(g, def, 'b', 'cilindro', 'z').grafo;
    return g;
  };

  it('ida y vuelta por JSON: la forma, los huecos y la masa vuelven iguales', () => {
    const g = esculpido();
    const r = leerGrafo(aTexto(g), existe);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.grafo).toEqual(g);
    expect(r.esculpidosDescartados).toBeUndefined();
    const d = def('bloque')!;
    expect(masaKg(d, pieza(r.grafo, 'b'))).toBeCloseTo(masaKg(d, pieza(g, 'b')), 12);
  });

  it('guardar en el almacén de planos y volver a cargar conserva la forma esculpida', async () => {
    const almacen = new AlmacenPlanos(indexedDB);
    const g = esculpido();
    const plano = crearPlano(g, 'Esculpido', null);
    await almacen.guardar(plano);
    const leido = await almacen.cargar(plano.id);
    const r = leerGrafo(leido!.vehiculo, existe);
    expect(r.ok && r.grafo.piezas).toEqual(g.piezas);
  });

  it('un plano F2 (sin `esculpido`) sigue cargando tal cual', () => {
    const viejo = serializarGrafo(CARRO_EJEMPLO);
    expect(JSON.stringify(viejo)).not.toContain('esculpido');
    const r = leerGrafo(JSON.parse(JSON.stringify(viejo)), existe);
    expect(r.ok && r.grafo.piezas).toEqual(CARRO_EJEMPLO.piezas);
    expect(r.ok && r.esculpidosDescartados).toBeFalsy();
  });

  it('un `esculpido` mal armado se descarta: la pieza se abre sin esculpir y se avisa cuál', () => {
    const s = JSON.parse(aTexto(esculpido()));
    s.grafo.piezas[0].esculpido = { puntos: [{ id: 'v0', posicion: ['x', 0, 0] }], huecos: [] };
    s.grafo.piezas[1].esculpido.huecos[0].radio = -1;
    const r = leerGrafo(s, existe);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.esculpidosDescartados).toEqual(['a', 'b']);
    expect(r.grafo.piezas.every((p) => p.esculpido === undefined)).toBe(true);
    expect(r.grafo.piezas).toHaveLength(2);
  });
});

describe('simulacion-fisica · el choque de una pieza esculpida', () => {
  it('sin esculpir no hay convexos propios; esculpida, los convexos salen de la forma', () => {
    const d = def('bloque')!;
    expect(convexosDePieza(d, pieza(solo(), 'a'))).toBeNull();
    const g = ponerHueco(solo(), def, 'a', 'cilindro', 'z').grafo;
    const c = convexosDePieza(d, pieza(g, 'a'))!;
    expect(c.modo).toBe('convexos');
    expect(c.convexos.length).toBeGreaterThan(1);
    expect(c.convexos.every((v) => v.length >= 4)).toBe(true);
    expect(c.aproximado).toBe(true);
    expect(c.aviso).toMatch(/aproximado/);
  });

  it('mientras la física use la caja, el collider de una pieza esculpida es la caja que envuelve, centrada', () => {
    const d = def('bloque')!;
    const g = moverPunto(solo(), def, 'a', 'v7', [0.375, 0.375, 0.25]).grafo;
    const c = colliderEscalado(d, pieza(g, 'a'));
    expect(c.tipo).toBe('caja');
    if (c.tipo !== 'caja') return;
    // Simétrica alrededor del origen: 2 · el mayor |coordenada| de cada eje.
    expect(c.medidas[0]).toBeCloseTo(0.75, 3);
    expect(c.medidas[1]).toBeCloseTo(0.75, 3);
    expect(c.medidas[2]).toBeCloseTo(0.5, 3);
  });

  it('una pieza nunca esculpida mantiene su caja de siempre', () => {
    const c = colliderEscalado(def('bloque')!, pieza(solo(), 'a'));
    expect(c).toEqual({ tipo: 'caja', medidas: [0.5, 0.5, 0.5] });
  });
});

describe('esculpido-piezas · una forma esculpida inicial es la de fábrica', () => {
  it('esculpidoInicial(bloque) y sus 8 esquinas coinciden con las esquinas del cubo de 0,5 m', () => {
    const e = esculpidoInicial(def('bloque')!);
    const mapa = new Map(e.puntos.map((p) => [p.id, p.posicion]));
    expect(mapa.get('v0')).toEqual([-0.25, -0.25, -0.25]);
    expect(mapa.get('v7')).toEqual([0.25, 0.25, 0.25]);
    expect(mapa.get('v3')).toEqual([0.25, -0.25, 0.25]);
  });
});
