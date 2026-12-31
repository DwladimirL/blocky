// F19 (BL-T19-CAJA): lo que dice la pantalla de la caja, su kit «Mi primera caja» y cómo se ve cada pieza en la mesa.
import { describe, expect, it } from 'vitest';
import { CAJA_ARMADA_EJEMPLO } from '../../../src/contratos/ejemplos/transmision';
import { NEUTRO, REVERSA } from '../../../src/contratos/transmision';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { arreglarCaja, fijarAlEje, ponerMarcha, unionDeSuEje } from '../../../src/editor/mesa/caja';
import { alCambiarMarcha, enSuEje, piezasDeCajaEnPalabras, vistaDeCaja } from '../../../src/editor/mesa/vista-caja';
import { llevarCajaAlCarro } from '../../../src/editor/mesa/llevar-caja';
import { crearComparador } from '../../../src/kits';
import { KITS_DE_FABRICA, kitDeFabrica } from '../../../src/primeros-pasos/kits';
import { tintesDeCaja } from '../../../src/render/transmision';
import { leerCajaDe } from '../../../src/transmision/caja-armada';
import { htmlCaja, htmlEnSuEje } from '../../../src/ui/caja-armada';
import { cajaDe, carroConCajaAlLado, conPaso, def } from './ayudas';

const kit = (): GrafoVehiculo => kitDeFabrica('kit-caja')!.crear();
const suyo = (g: GrafoVehiculo) => g.conjuntos![0]!.id;
const soltar = (g: GrafoVehiculo, ...uids: string[]) => uids.reduce((x, u) => fijarAlEje(x, def, unionDeSuEje(x, u)!.uid, false), g);
const sin = (g: GrafoVehiculo, uid: string): GrafoVehiculo => ({ ...g, piezas: g.piezas.filter((p) => p.uid !== uid), uniones: g.uniones.filter((u) => u.a.pieza !== uid && u.b.pieza !== uid) });

describe('el kit «Mi primera caja»', () => {
  it('va segundo, con 11 piezas en 2 etapas, y es una caja de 2 : 1 y 1 : 1', () => {
    expect(KITS_DE_FABRICA[1]!.id).toBe('kit-caja');
    const g = kit();
    expect(g.piezas).toHaveLength(11);
    expect(g.kit!.etapas.map((e) => e.piezas.length)).toEqual([7, 4]);
    const d = cajaDe(g, suyo(g));
    expect(d.caja.marchas.map((m) => [m.marcha, m.relacion])).toEqual([[1, 2], [2, 1]]);
    expect(new Set(d.piezas)).toEqual(new Set(g.piezas.map((p) => p.uid)));
  });
  it('cada pieza tiene su nombre y una sola frase', () => {
    const g = kit();
    const m = piezasDeCajaEnPalabras(g, def)!;
    expect([...m.keys()].sort()).toEqual(g.piezas.map((p) => p.uid).sort());
    expect(m.get('n2')).toEqual({ nombre: 'engranaje de 32', frase: 'Gira suelto. 32 ÷ 16 = 2 : 1.' });
    expect(m.get('o1')!.nombre).toBe('collarín');
    for (const { frase } of m.values()) expect(frase).toMatch(/\.$/);
  });
  it('cambiar de marcha con el kit terminado no lo desarma', () => {
    const g = kit();
    const c = crearComparador(g, def);
    const hechas = (x: GrafoVehiculo) => c.comparar(x).comparacion.etapas.flatMap((e) => e.piezas).filter((p) => p.estado === 'hecha').length;
    for (const marcha of [1, 2, NEUTRO]) expect(hechas(ponerMarcha(g, def, cajaDe(g, suyo(g)), marcha))).toBe(11);
  });
});

describe('el panel', () => {
  it('lista: las marchas en orden, el neutro en medio y la reversa que falta', () => {
    const g = kit();
    const v = vistaDeCaja(g, def, suyo(g))!;
    expect(v).toMatchObject({ estado: 'lista', puesta: 'N', cabeza: 'Caja de 2 marchas · 11 piezas' });
    expect(v.filas.map((f) => f.marcha)).toEqual(['1', 'N', '2', 'R']);
    expect(v.filas[3]!.titulo).toMatch(/no tiene reversa/);
    for (const c of v.cifras) expect(c.unidad && c.queLaMueve).toBeTruthy();
    const html = htmlCaja(v);
    for (const t of ['Llevarla al carro', 'Cambiar de marcha', '2 : 1', '1 : 1']) expect(html).toContain(t);
  });
  it('recién armada a mano, con todos los engranajes sueltos: dice cuál fijar, y dos toques la terminan', () => {
    let g = soltar(kit(), 'n1', 'n3');
    for (const n of [16, 24]) {
      const v = vistaDeCaja(g, def, suyo(g))!;
      expect(v).toMatchObject({ estado: 'casi', titulo: `El engranaje de ${n} está suelto`, principal: { id: 'arreglar', texto: 'Fijarlo al eje' } });
      g = arreglarCaja(g, def, leerCajaDe(g, def, suyo(g))!.casi!.arreglo!)!;
    }
    expect(vistaDeCaja(g, def, suyo(g))!.estado).toBe('lista');
  });
  it('con reversa: pide fijar el de la entrada, no el de paso', () => {
    const g = conPaso();
    const suelta = soltar(g, 'n3');
    expect(leerCajaDe(suelta, def, null)!.casi).toMatchObject({ codigo: 'sin-marchas', pieza: 'n3', arreglo: { que: 'fijar' } });
    // También sin la brida que dice cuál es la entrada.
    expect(leerCajaDe(sin(suelta, 'f1'), def, null)!.casi).toMatchObject({ pieza: 'n3' });
  });
  it('sin nada que engrane, lo dice y no ofrece botón', () => {
    const g = sin(sin(kit(), 'n1'), 'n3');
    expect(vistaDeCaja(g, def, suyo(g))).toMatchObject({ titulo: 'Aún no hay marchas', principal: null });
  });
  it('dice qué hace cada marcha', () => {
    const d = cajaDe(conPaso());
    expect(alCambiarMarcha(d, 1)).toBe('1.ª: la salida gira a la mitad y con el doble de fuerza.');
    expect(alCambiarMarcha(d, REVERSA)).toMatch(/^Reversa: .*hacia atrás/);
    expect(alCambiarMarcha(d, NEUTRO)).toMatch(/^Neutro/);
  });
});

describe('la barra: «Fijo al eje | Gira suelto»', () => {
  it('sale en engranajes, brida y collarín; no en la viga ni en el eje', () => {
    const g = kit();
    expect(enSuEje(g, def, 'n1')).toMatchObject({ fijo: true, collarin: null });
    expect(enSuEje(g, def, 'n2')).toMatchObject({ fijo: false });
    expect(enSuEje(g, def, 'f1')).toMatchObject({ fijo: true });
    expect(enSuEje(g, def, 'v1')).toBeNull();
    expect(enSuEje(g, def, 'e1')).toBeNull();
    const c = enSuEje(g, def, 'o1')!;
    expect(c.collarin!.map((x) => x.letra)).toEqual(['1', 'N', '2']);
    const html = htmlEnSuEje(enSuEje(g, def, 'n2')!);
    expect(html).toContain('Fijo al eje');
    expect(html).toContain('Gira suelto');
  });
});

describe('cómo se ve', () => {
  it('fijo y suelto no se distinguen solo por el color', () => {
    const t = tintesDeCaja({ ...CAJA_ARMADA_EJEMPLO });
    expect(t.get('n1')).toBeDefined();
    expect(t.get('n1')).not.toEqual(t.get('n2'));
    expect(t.get('n1')).toEqual(t.get('n3'));
  });
});

describe('«Llevarla al carro» desde la mesa', () => {
  it('la del kit terminada, al lado del carro, queda puesta y es la misma caja', () => {
    const g = carroConCajaAlLado();
    const r = llevarCajaAlCarro(g, def, 'conjunto-7');
    expect(r.ok).toBe(true);
    const relaciones = (x: GrafoVehiculo) => cajaDe(x, 'conjunto-7').caja.marchas.map((m) => [m.marcha, m.relacion, m.engranaje, Math.round(m.aguantaNm! / 10)]);
    if (r.ok) expect(relaciones(r.grafo)).toEqual(relaciones(g));
  });
});

describe('BL-VR-49: la brida puesta pero suelta', () => {
  it('dice que está suelta y ofrece fijarla; si no está, dice que falta', () => {
    const g = kit();
    const suelta = vistaDeCaja(soltar(g, 'f1'), def, suyo(g))!;
    expect(suelta).toMatchObject({ estado: 'casi', titulo: 'La brida está suelta', principal: { id: 'arreglar', texto: 'Fijarla al eje' } });
    expect(vistaDeCaja(sin(g, 'f1'), def, suyo(g))).toMatchObject({ titulo: expect.stringMatching(/^Falta la brida/), principal: { texto: 'Poner la brida' } });
  });
});
