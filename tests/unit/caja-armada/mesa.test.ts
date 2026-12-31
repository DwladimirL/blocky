// F19 (BL-T19-CAJA, D-177): lo que se hace con la caja en la mesa: fijar y soltar, el collarín, los arreglos de «Casi una caja» y llevarla al carro.
import { Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { chasisDeEscalera } from '../../../src/catalogo/transmision-armada/ejemplo';
import { CAJA_ARMADA_EJEMPLO } from '../../../src/contratos/ejemplos/transmision';
import { REVERSA } from '../../../src/contratos/transmision';
import type { GrafoVehiculo, PiezaColocada } from '../../../src/contratos/vehiculo';
import { conQueChoca } from '../../../src/editor/candidata';
import { candidataEnConector, piezaEnLaMano, unionesDeConectores } from '../../../src/editor/conectores/candidatas';
import { alDiaTransmision, cadenasDe } from '../../../src/editor/conectores/cadena';
import { vistaDelCamino } from '../../../src/editor/conectores/camino';
import { ponerLoQueFalta } from '../../../src/editor/conectores/sitios-transmision';
import { arreglarCaja, fijarAlEje, girosDeCaja, marchaPuesta, marchaQueSigue, ponerMarcha, unionDeSuEje } from '../../../src/editor/mesa/caja';
import { llevarCajaAlCarro } from '../../../src/editor/mesa/llevar-caja';
import { conectoresPuestos } from '../../../src/editor/conectores/puestos';
import { parejaDeConectores } from '../../../src/contratos/conectores';
import { arbolesDeGiro, estimarTransmision } from '../../../src/transmision';
import { leerCajaDe } from '../../../src/transmision/caja-armada';
import { cuaternionDe } from '../../../src/vehiculo/geometria';
import { cajaDe, conPaso, def } from './ayudas';

const caja = (): GrafoVehiculo => structuredClone(CAJA_ARMADA_EJEMPLO);
/** Hacia dónde mira la brida: su Z. */
const haciaDonde = (p: Pick<PiezaColocada, 'rotacion'>) => new Vector3(0, 0, 1).applyQuaternion(cuaternionDe(p.rotacion));
const sin = (g: GrafoVehiculo, uid: string): GrafoVehiculo => ({ ...g, piezas: g.piezas.filter((p) => p.uid !== uid), uniones: g.uniones.filter((u) => u.a.pieza !== uid && u.b.pieza !== uid) });

describe('fijo al eje o suelto', () => {
  it('soltar y volver a fijar deja la unión como estaba', () => {
    const g = caja();
    const u = unionDeSuEje(g, 'n1')!;
    expect(u).toMatchObject({ tipo: 'fija', conector: { fijoAlEje: true } });
    const suelto = fijarAlEje(g, def, u.uid, false);
    const s = unionDeSuEje(suelto, 'n1')!;
    expect(s).toMatchObject({ tipo: 'bisagra', viva: true });
    expect(s.conector!.fijoAlEje).toBeUndefined();
    expect(Math.abs(s.eje![2])).toBeCloseTo(1);
    expect(fijarAlEje(suelto, def, u.uid, true)).toEqual(g);
    expect(fijarAlEje(g, def, u.uid, true)).toBe(g);
  });
  it('un engranaje fijo que debía girar suelto deja de ser la marcha, y un toque lo arregla', () => {
    const g = caja();
    const n4 = cajaDe(g).caja.marchas[1]!.engranaje;
    const mal = fijarAlEje(g, def, unionDeSuEje(g, n4)!.uid, true);
    const casi = leerCajaDe(mal, def, null)!.casi!;
    expect(casi).toMatchObject({ codigo: 'engranaje-fijo', pieza: n4 });
    expect(cajaDe(arreglarCaja(mal, def, casi.arreglo!)!).caja.marchas).toHaveLength(2);
  });
});

describe('el collarín', () => {
  it('va a cada marcha y al neutro, corrido 25 mm, y «Cambiar de marcha» da la vuelta', () => {
    let g = caja();
    const van: number[] = [];
    const z = () => g.piezas.find((p) => p.tipo === 'collarin')!.posicion[2];
    const n = z();
    for (let i = 0; i < 4; i++) {
      g = ponerMarcha(g, def, cajaDe(g), marchaQueSigue(cajaDe(g)));
      van.push(marchaPuesta(cajaDe(g)));
      if (van.at(-1) !== 0) expect(Math.abs(z() - n)).toBeCloseTo(0.025, 4);
      expect(conQueChoca(g, def, g.piezas.find((p) => p.tipo === 'collarin')!)).toBeNull();
    }
    expect(van).toEqual([1, 2, 0, 1]);
  });
  it('con reversa armada pasa también por ella', () => {
    let g = conPaso();
    const van = [1, 2, 3].map(() => marchaPuesta(cajaDe((g = ponerMarcha(g, def, cajaDe(g), marchaQueSigue(cajaDe(g)))))));
    expect(van).toEqual([1, REVERSA, 0]);
  });
  it('en 1.ª la salida gira a la mitad y al revés que la entrada; en neutro no gira', () => {
    const g = caja();
    const d = cajaDe(g);
    const vueltas = (marcha: number) => girosDeCaja(ponerMarcha(g, def, d, marcha), def, 360).get(d.ejeSalida)?.grados ?? 0;
    expect([1, 2, 0].map(vueltas)).toEqual([-180, -360, 0]);
    // Los sueltos giran siempre, movidos por la entrada.
    expect(girosDeCaja(g, def, 360).get(d.caja.marchas[0]!.engranaje)!.grados).toBeCloseTo(-180);
  });
});

describe('poner lo que falta con un toque', () => {
  it.each(['collarin', 'brida-chica'])('%s', (tipo) => {
    const g = caja();
    for (const p of g.piezas.filter((x) => x.tipo === tipo)) {
      const falta = sin(g, p.uid);
      const casi = leerCajaDe(falta, def, null)!.casi!;
      expect(casi.arreglo).toMatchObject({ que: 'poner', tipo });
      const lista = arreglarCaja(falta, def, casi.arreglo!)!;
      expect(cajaDe(lista).caja.marchas.map((m) => m.relacion)).toEqual([2, 1]);
      const nueva = lista.piezas.at(-1)!;
      expect(conQueChoca(lista, def, nueva)).toBeNull();
      if (tipo === 'collarin') continue;
      // Mira hacia afuera: lejos del medio de la caja.
      const eje = lista.piezas.find((x) => x.uid === (casi.arreglo as { eje: string }).eje)!;
      const z = haciaDonde(nueva);
      expect(z.dot(new Vector3(...nueva.posicion).sub(new Vector3(...eje.posicion)))).toBeGreaterThan(0);
    }
  });
});

describe('puestas a mano', () => {
  it('nacen fijas al eje el collarín y la brida; el engranaje, suelto; y ninguna se pega a su vecina', () => {
    const g = caja();
    for (const p of g.piezas.filter((x) => ['collarin', 'brida-chica', 'engranaje-chico'].includes(x.tipo))) {
      const { uniones } = unionesDeConectores(sin(g, p.uid), def, p, 'e1');
      expect(uniones, p.uid).toHaveLength(1);
      expect(uniones[0]!.tipo, p.uid).toBe(p.tipo === 'engranaje-chico' ? 'bisagra' : 'fija');
      expect(uniones[0]!.conector!.fijoAlEje === true, p.uid).toBe(p.tipo !== 'engranaje-chico');
    }
  });
  it('la brida sale mirando hacia afuera en las dos puntas', () => {
    const g = sin(sin(caja(), 'f1'), 'f2');
    const mano = piezaEnLaMano(def, 'brida-chica')!;
    const eje = g.piezas.find((p) => p.uid === 'e1')!;
    const puesta = conectoresPuestos(def(eje.tipo)!, eje).pasantes.find((c) => c.clase === 'eje')!;
    const mio = mano.pasantes.find((c) => c.clase === 'agujero')!;
    const s = { mano: mio, puesta, distanciaM: 0, tramoM: 0, fondoM: 0, resultado: parejaDeConectores(mio, puesta) };
    for (const t of [-1, 1]) {
      const c = candidataEnConector(g, def, mano, s, { base: new Quaternion(), giroGrados: 0, deslizM: t, haciaCamara: new Vector3(0, 0, 1) });
      const z = haciaDonde(c.pieza);
      expect(z.dot(new Vector3(...c.pieza.posicion).sub(puesta.posicion)), `${t}`).toBeGreaterThan(0.05);
    }
  });
});

describe('llevarla al carro', () => {
  const enElTaller = (g: GrafoVehiculo): GrafoVehiculo => ({
    ...g,
    piezas: [...g.piezas, ...caja().piezas.map((p) => ({ ...p, uid: `k${p.uid}`, conjunto: 'conjunto-9', posicion: [p.posicion[0] + 3, p.posicion[1], p.posicion[2]] as [number, number, number] }))],
    uniones: [...g.uniones, ...caja().uniones.map((u) => ({ ...u, uid: `k${u.uid}`, a: { ...u.a, pieza: `k${u.a.pieza}` }, b: { ...u.b, pieza: `k${u.b.pieza}` }, ...(u.ancla ? { ancla: [u.ancla[0] + 3, u.ancla[1], u.ancla[2]] as [number, number, number] } : {}) }))],
    conjuntos: [{ id: 'conjunto-9', nombre: 'Mi caja', posicion: [0, 0, 0], rotacion: [0, 0, 0] }],
  });
  const motor = () => cadenasDe(chasisDeEscalera(), def)[0]!.motor.pieza;

  it('ocupa el lugar de la comprada, con el camino completo y sus dos marchas', () => {
    const con = ponerLoQueFalta(chasisDeEscalera(), def, motor(), true);
    expect(con.freno).toBeNull();
    const r = llevarCajaAlCarro(enElTaller(con.grafo), def, 'conjunto-9');
    if (!r.ok) throw new Error(r.motivo);
    expect(r).toMatchObject({ reemplaza: true, conCardan: true });
    expect(r.grafo.piezas.some((p) => p.tipo === 'caja-marchas')).toBe(false);
    const v = vistaDelCamino(r.grafo, def)!;
    expect(v.completo, JSON.stringify(v.ahora)).toBe(true);
    expect(v.filas.find((f) => f.papel === 'caja')).toMatchObject({ nombre: 'Mi caja', detalle: expect.stringContaining('2 marchas, sin reversa'), e: 'ok' });
    expect(v.marchas!.map((m) => m.nombre)).toEqual(['1.ª', '2.ª']);
    expect(v.relaciones.map((m) => m.relacion)).toEqual([2, 1]);
    // Se queda quieta: otro cambio del vehículo no la mueve.
    expect(alDiaTransmision(r.grafo, def)).toBe(r.grafo);
    const arbol = arbolesDeGiro(r.grafo, def).find((a) => !a.falta)!;
    expect(estimarTransmision(arbol, r.grafo, def)!.marchas.map((m) => m.relacion)).toEqual([2, 1]);
    expect(llevarCajaAlCarro(r.grafo, def, 'conjunto-9')).toEqual({ ok: false, motivo: 'Ya está en su sitio.' });
  });
  it('sin motor ni acople dice qué va primero', () => {
    expect(llevarCajaAlCarro(enElTaller({ ...chasisDeEscalera(), piezas: [], uniones: [] }), def, 'conjunto-9')).toMatchObject({ ok: false, motivo: expect.stringContaining('motor') });
    expect(llevarCajaAlCarro(enElTaller(chasisDeEscalera()), def, 'conjunto-9')).toMatchObject({ ok: false, motivo: expect.stringContaining('acople') });
  });
  it('lo que falta después se sigue poniendo solo: con el acople puesto y la caja armada, siguen el diferencial y el cardán', () => {
    const acople = ponerLoQueFalta(chasisDeEscalera(), def, motor(), false).grafo;
    const r = llevarCajaAlCarro(enElTaller(acople), def, 'conjunto-9');
    if (!r.ok) throw new Error(r.motivo);
    const todo = ponerLoQueFalta(r.grafo, def, motor(), true);
    expect(todo.puestas).toEqual(['diferencial', 'cardan']);
    expect(vistaDelCamino(todo.grafo, def)!.completo).toBe(true);
  });
});
