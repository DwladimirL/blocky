// BL-T19-ARREGLOS · criterio 3, H3, H6, H10 y H17: «Camino» y la prueba dicen qué falta, con su botón.
import { beforeAll, describe, expect, it } from 'vitest';
import { diagnosticarTaller } from '../../../src/diagnostico/diagnostico';
import { alDiaTransmision, cadenasDe } from '../../../src/editor/conectores/cadena';
import { vistaDelCamino } from '../../../src/editor/conectores/camino';
import { unirRuedaSuelta } from '../../../src/editor/conectores/rueda-suelta';
import { faltanEn, ponerLoQueFalta, sitiosDeTransmision } from '../../../src/editor/conectores/sitios-transmision';
import { porSoltar } from '../../../src/editor/taller/vivos';
import { iniciarRapier } from '../../../src/fisica/simulacion';
import { calcularHoja } from '../../../src/stats/calculo';
import { unionesDeCajas } from '../../../src/transmision';
import { htmlCamino, htmlMarchas } from '../../../src/ui/panel-transmision';
import { cajaDe, carroConCaja } from '../caja-armada/ayudas';
import { avisoAlProbar, carroCompleto, carroConCajaPropia, conBridaSuelta, conRuedaSuelta, correr, def, faltaDe, probar, sin, uidDe } from './ayudas';

beforeAll(iniciarRapier);
const SIN_KIT = { conKit: false, freno: null };

describe('criterio 3 · quitar cada pieza del camino siempre se avisa, y se nombra', () => {
  it.each([
    ['motor-cilindros', 'Falta un motor', 'Poner un motor'],
    ['acople', 'Falta el acople', 'Poner el acople'],
    ['caja-marchas', 'Falta la caja', 'Poner la caja'],
    ['cardan', 'Falta el cardán', 'Poner el cardán'],
    ['diferencial', 'Falta el diferencial', 'Poner el diferencial'],
  ])('sin %s: «%s» en el taller y al probar', (tipo, titulo, boton) => {
    const entero = carroCompleto();
    const g = sin(entero, uidDe(entero, tipo));
    expect(vistaDelCamino(g, def)).toMatchObject({ completo: false, ahora: { titulo, boton: { texto: boton } } });
    expect(avisoAlProbar(g)).toMatchObject({ tipo: 'falta', titulo: expect.stringContaining(titulo) });
  });
  it('entero no avisa de nada', () => {
    expect(vistaDelCamino(carroCompleto(), def)!.completo).toBe(true);
    expect(avisoAlProbar(carroCompleto())).toBeNull();
  });
});

describe('H3 · la rueda motriz suelta', () => {
  const suelto = () => conRuedaSuelta(carroCompleto(), 'r3');
  it('el camino no está completo: la nombra y ofrece unirla', () => {
    const v = vistaDelCamino(suelto(), def)!;
    expect(v).toMatchObject({ completo: false, falta: 'rueda', ahora: { titulo: 'La rueda está suelta', boton: { hace: 'rueda' }, pieza: 'r3' } });
    expect(v.filas.at(-1)).toMatchObject({ papel: 'ruedas', e: 'falta', uid: 'r3' });
    expect(htmlCamino(v, SIN_KIT)).toContain('data-camino="rueda"');
  });
  it('la hoja y el consejo lo dicen, sin prometer velocidad', () => {
    const h = calcularHoja(suelto(), def);
    expect(h.velocidadMax).toMatchObject({ valor: null, motivo: 'La rueda está suelta' });
    expect(diagnosticarTaller(suelto(), def, h).causantes[0]!.motivo).toContain('está suelta');
  });
  it('al probar, el aviso también', () => {
    expect(avisoAlProbar(suelto())).toMatchObject({ tipo: 'falta', titulo: 'La rueda está suelta.' });
  });
  it('el botón la une, también si se corrió, y el carro vuelve a andar', () => {
    for (const dx of [0, 0.3]) {
      const g = suelto();
      const corrido = { ...g, piezas: g.piezas.map((p) => (p.uid === 'r3' ? { ...p, posicion: [p.posicion[0] + dx, p.posicion[1], p.posicion[2]] as [number, number, number] } : p)) };
      const listo = unirRuedaSuelta(corrido, def, 'r3')!;
      expect(vistaDelCamino(listo, def)!.completo).toBe(true);
      const antes = carroCompleto().piezas.find((p) => p.uid === 'r3')!;
      listo.piezas.find((p) => p.uid === 'r3')!.posicion.forEach((x, i) => expect(x).toBeCloseTo(antes.posicion[i]!, 3));
    }
    const s = probar(unirRuedaSuelta(suelto(), def, 'r3')!);
    correr(s, 2, 1);
    expect(s.telemetria.velocidadKmh).toBeGreaterThan(15);
  });
  it('una unión rota se repara', () => {
    const g = carroCompleto();
    const rota = { ...g, uniones: g.uniones.map((u) => (u.b.pieza === 'r3' ? { ...u, rota: true as const } : u)) };
    const listo = unirRuedaSuelta(rota, def, 'r3')!;
    expect(listo.uniones).toHaveLength(g.uniones.length);
    expect(vistaDelCamino(listo, def)!.completo).toBe(true);
  });
});

describe('H6 y H10 · la caja propia a la que le falta algo', () => {
  it.each([
    ['o1', 'Falta el collarín', 'A tu caja le falta el collarín'],
    ['f1', 'Falta la brida de entrada', 'A tu caja le falta la brida de entrada'],
    ['f2', 'Falta la brida de salida', 'A tu caja le falta la brida de salida'],
    ['e1', 'Aún no hay marchas', 'caja'],
  ])('sin %s: «%s · Abrir en la mesa», y nadie ofrece una comprada', (uid, titulo, motivo) => {
    const g = sin(carroConCaja(), uid);
    const v = vistaDelCamino(g, def)!;
    expect(v).toMatchObject({ completo: false, propia: true, mesa: 'conjunto-1', faltan: [], ahora: { titulo, boton: { hace: 'mesa', texto: 'Abrir en la mesa' } } });
    expect(v.filas.find((f) => f.papel === 'caja')!.detalle).toContain('casi una caja');
    expect(htmlCamino(v, SIN_KIT)).toMatch(/data-pieza="caja"[^>]*data-armada/);
    const motor = cadenasDe(g, def)[0]!.motor.pieza;
    expect(faltanEn(g, def, motor)).toEqual([]);
    expect(ponerLoQueFalta(g, def, motor, true)).toMatchObject({ grafo: g, puestas: [] });
    expect(sitiosDeTransmision(g, def, 'caja-marchas')).toEqual([]);
    expect(avisoAlProbar(g)!.titulo).toContain(motivo);
  });
  it('una brida puesta sin fijar a su eje: «La brida está suelta»', () => {
    const floja = conBridaSuelta(carroConCaja(), 'f1');
    expect(vistaDelCamino(floja, def)!.ahora!.titulo).toBe('La brida está suelta');
    expect(faltaDe(floja)!.motivo).toBe('Una brida de tu caja está suelta');
  });
  it('al devolverle lo que le faltaba vuelve a ser su caja, unida por las dos bridas', () => {
    const entero = carroConCajaPropia();
    const caja = cajaDe(entero, 'conjunto-7');
    for (const uid of [caja.caja.entrada, caja.caja.salida, uidDe(entero, 'collarin')]) {
      const g = sin(entero, uid);
      expect(vistaDelCamino(g, def)!, uid).toMatchObject({ completo: false, mesa: 'conjunto-7' });
      // Como la pone la mesa: unida a su eje, sin saber nada del acople ni del cardán.
      const suyas = entero.uniones.filter((u) => [u.a.pieza, u.b.pieza].includes(uid) && u.conector?.a.clase !== 'brida');
      const otraVez = alDiaTransmision({ ...g, piezas: [...g.piezas, entero.piezas.find((p) => p.uid === uid)!], uniones: [...g.uniones, ...suyas] }, def);
      expect(vistaDelCamino(otraVez, def), uid).toMatchObject({ completo: true, propia: true });
    }
  });
  it('sus uniones van por cálculo aunque le falte algo: no se dice que «el plano es de antes»', () => {
    const g = sin(carroConCaja(), 'o1');
    expect(unionesDeCajas(g, def).length).toBeGreaterThan(5);
    expect(porSoltar(g, def)).toEqual([]);
  });
  it('una pieza de la caja entera se nombra por su caja: «Tu caja de cambios», no «Brida chica»', () => {
    const g0 = carroConCaja();
    const g = sin(g0, uidDe(g0, 'cardan'));
    const h = calcularHoja(g, def);
    const dice = diagnosticarTaller(g, def, h).causantes.map((c) => c.motivo).join(' ');
    expect(dice).toContain('Tu caja de cambios');
    expect(dice).not.toContain('Brida chica');
  });
});

describe('«Marchas» · hasta dónde llega cada una', () => {
  it('la que no llega a las vueltas del motor lo dice', () => {
    const v = vistaDelCamino(carroCompleto(), def)!;
    expect(v.marchas!.map((m) => m.topa)).toEqual(['vueltas', 'vueltas', 'agarre', 'agarre', 'agarre', 'vueltas']);
    const html = htmlMarchas(v);
    expect(html).toContain('las ruedas patinan antes de llegar a las vueltas del motor.');
    expect(html).toContain('5.ª');
  });
});
