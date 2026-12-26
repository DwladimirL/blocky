// F19 (BL-T19-PIEZAS, `Transmision.md`): lo que dice el panel del camino y de las marchas, y que sus cifras son las del cálculo de la fuerza.
import { describe, expect, it } from 'vitest';
import { configDeCadena } from '../../../src/catalogo/transmision-armada/a-la-medida';
import { chasisDeEscalera } from '../../../src/catalogo/transmision-armada/ejemplo';
import { CARRO_EJEMPLO } from '../../../src/contratos/ejemplos/vehiculo';
import { CAMPOS_A_LA_MEDIDA, type RoturaTransmision } from '../../../src/contratos/transmision';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { diagnosticarTaller } from '../../../src/diagnostico/diagnostico';
import { cadenasDe } from '../../../src/editor/conectores/cadena';
import { vistaDelCamino } from '../../../src/editor/conectores/camino';
import { ponerLoQueFalta } from '../../../src/editor/conectores/sitios-transmision';
import { calcularHojaCarro } from '../../../src/stats/carro';
import { cifrasTransmision } from '../../../src/stats/transmision';
import { arbolesDeGiro, esUnionDeBridas, medidasDeTransmision } from '../../../src/transmision';
import { htmlCamino, htmlEnLasRuedas, htmlMarchas } from '../../../src/ui/panel-transmision';
import { completo, conMotorArmado, def, pieza } from './ayudas';

const ver = (g: GrafoVehiculo, elegida: string | null = null, rotas: RoturaTransmision[] = []) => vistaDelCamino(g, def, elegida, rotas);
const marcas = (g: GrafoVehiculo) => ver(g)!.filas.map((f) => `${f.papel}:${f.e}`);
const X = { conKit: false, freno: null };
const poner = (n: number) => {
  let g: GrafoVehiculo = chasisDeEscalera();
  for (let i = 0; i < n; i++) g = ponerLoQueFalta(g, def, 'm1', false).grafo;
  return g;
};

describe('el camino', () => {
  it('sin piezas de transmisión no hay nada que ver: el panel queda como siempre', () => {
    expect([ver(CARRO_EJEMPLO), ver(chasisDeEscalera())]).toEqual([null, null]);
  });

  it('con el acople solo: dice la primera que falta, dónde va, y ofrece ponerla o ponerlas todas', () => {
    const v = ver(poner(1))!;
    expect(marcas(poner(1))).toEqual(['motor:ok', 'acople:ok', 'caja:falta', 'cardan:falta', 'diferencial:falta', 'ruedas:sin']);
    expect([v.falta, v.faltan, v.ahora!.titulo, v.ahora!.boton, v.ahora!.todas]).toEqual(['caja', ['caja', 'diferencial', 'cardan'], 'Falta la caja', { hace: 'poner', texto: 'Poner la caja' }, true]);
    const html = htmlCamino(v, X);
    expect(html).toContain('data-falta="caja"');
    expect(html).toContain('data-camino="completar"');
    expect(html).toContain('data-camino-teclas');
    // Con un kit abierto, Q es del kit.
    expect(htmlCamino(v, { conKit: true, freno: null })).not.toContain('data-camino="poner"');
    // Sin sitio, en vez del botón va el porqué.
    const sin = htmlCamino(v, { conKit: false, freno: 'Falta 1,25 m' });
    expect(sin).toContain('No cabe todavía. Falta 1,25 m.');
    expect(sin).not.toContain('data-camino="poner"');
  });

  it('sin el diferencial, primero va él; sin el cardán, el diferencial está puesto y sin fuerza', () => {
    expect(ver(poner(2))!.ahora!.texto).toContain('Primero el diferencial');
    const v = ver(poner(3))!;
    expect(v.filas.map((f) => f.e)).toEqual(['ok', 'ok', 'ok', 'falta', 'sin', 'sin']);
    expect([v.falta, v.ahora!.todas, v.sinCifras, v.marchas]).toEqual(['cardan', false, 'Sin cifras: falta el cardán', null]);
    const html = htmlMarchas(v);
    expect(html).toContain('data-sin');
    // «—» en todas, nunca 0.
    expect([...html.matchAll(/<td>(.*?)<\/td>/g)].map((m) => m[1])).toEqual(Array(12).fill('—'));
    expect(htmlEnLasRuedas(v)).toContain('Sin cifras: falta el cardán');
  });

  it('completo: seis ✓, «Irrompible» y lo que limita', () => {
    const v = ver(completo())!;
    expect(v.filas.map((f) => f.e)).toEqual(Array(6).fill('ok'));
    expect([v.completo, v.falta, v.ahora, v.irrompible]).toEqual([true, null, null, false]);
    expect(htmlCamino(v, X)).toContain('data-irrompible="false"');
    expect(htmlCamino(ver({ ...completo(), irrompible: true })!, X)).toContain('Nada de la transmisión se rompe en este carro.');
    expect(v.limita!.uso).toBeLessThan(0.85);
    expect(htmlMarchas(v)).toContain(`Lo que limita: ${v.limita!.parte}`);
  });

  it('una pieza débil puesta a mano avisa desde el 85 %', () => {
    const g = completo();
    const flaco = { ...g, piezas: g.piezas.map((p) => (p.tipo === 'cardan' ? { ...p, transmision: { cardanDiametroMm: 40, cardanParedMm: 1 } } : p)) };
    const v = ver(flaco)!;
    expect(v.filas.find((f) => f.papel === 'cardan')!.e).toBe('avisa');
    expect(v.limita!.papel).toBe('cardan');
  });

  it('rota sin golpe: el diagnóstico no da los newtons de la unión, que no son la causa; con golpe, sí', () => {
    const g = completo();
    const cardan = pieza(g, 'cardan').uid;
    const tramo = g.uniones.find((u) => esUnionDeBridas(u) && [u.a.pieza, u.b.pieza].includes(cardan))!;
    const rota = { ...g, uniones: g.uniones.map((u) => (u === tramo ? { ...u, rota: true as const } : u)) };
    const motivoDe = (golpes?: Map<string, number>) => {
      const d = diagnosticarTaller(rota, def, calcularHojaCarro(rota, def), golpes);
      return d.marcadas.find((m) => m.uid === d.rotas![0]!.pieza)!.motivo;
    };
    expect(motivoDe()).toMatch(/: unión rota\. /);
    expect(motivoDe(new Map([[tramo.uid, 99999]]))).toContain('unión rota · golpe 99 999 N');
  });
  it('rota: cuál, con lo que le llegó y lo que aguantaba, y qué hacer', () => {
    const g = completo();
    const cardan = pieza(g, 'cardan').uid;
    const tramo = g.uniones.find((u) => [u.a.pieza, u.b.pieza].includes(cardan))!;
    const rota = { ...g, uniones: g.uniones.map((u) => (u === tramo ? { ...u, rota: true as const } : u)) };
    const v = ver(rota, null, [{ pieza: cardan, papel: 'cardan', llega: 7300, aguanta: 6980, unidad: 'rpm', uso: 7300 / 6980, tramo: { por: 'union', uid: tramo.uid } }])!;
    expect(v.filas.map((f) => f.e)).toEqual(['ok', 'ok', 'ok', 'rota', 'sin', 'sin']);
    expect([v.ahora!.titulo, v.ahora!.texto, v.ahora!.boton]).toEqual(['El cardán volvió roto', 'Giró a 7.300 rpm y aguanta 6.980. Las ruedas no reciben fuerza.', { hace: 'reparar', texto: 'Reparar el cardán' }]);
    // Al abrir el plano otro día no hay prueba que contar: se dice lo que le puede llegar.
    expect(ver(rota)!.ahora!.texto).toMatch(/^(Le pueden llegar|Puede girar a) [\d.]+ (N·m|rpm) y aguanta [\d.]+\./);
    // A mano, ofrece volver a la medida.
    const aMano = { ...rota, piezas: rota.piezas.map((p) => (p.uid === cardan ? { ...p, transmision: { cardanDiametroMm: 40 } } : p)) };
    expect([v.ahora!.aLaMedida, ver(aMano)!.ahora!.aLaMedida]).toEqual([null, 'Hacerlo a la medida']);
  });

  it('piezas sin motor: lo que falta es el motor', () => {
    const g = completo();
    const sin = { ...g, piezas: g.piezas.filter((p) => p.uid !== 'm1'), uniones: g.uniones.filter((u) => u.a.pieza !== 'm1' && u.b.pieza !== 'm1'), cables: [], controles: [] };
    expect([ver(sin)!.falta, ver(sin)!.ahora!.titulo]).toEqual(['motor', 'Falta un motor']);
  });
});

describe('las cifras son las de la fuerza', () => {
  for (const [nombre, g] of [
    ['de cilindros', completo()],
    ['eléctrico', completo(chasisDeEscalera('motor-electrico'))],
    ['armado a mano', completo(conMotorArmado(), cadenasDe(conMotorArmado(), def)[0]!.motor.pieza)],
  ] as const)
    it(`con un motor ${nombre}: las mismas marchas, el mismo límite y las mismas medidas`, () => {
      const v = ver(g)!;
      const [hoja] = cifrasTransmision(g, def);
      const suyas = hoja!.hoja.marchas.map((m) => [m.relacion, m.parRuedas.valor, m.velocidad.valor]);
      // Allá la reversa va primero; en la tabla, al final.
      expect(v.marchas!.map((m) => [m.relacion, m.parRuedasNm, m.kmh])).toEqual([...suyas.slice(1), suyas[0]]);
      expect(v.limita).toMatchObject(hoja!.limita!);
      const [arbol] = arbolesDeGiro(g, def);
      const c = cadenasDe(g, def)[0]!;
      const mia = configDeCadena(g, def, c.motor.pieza, c.puestas);
      const medidas = medidasDeTransmision(arbol!, g, def);
      for (const campo of [...CAMPOS_A_LA_MEDIDA, 'cardanLargoM', 'relacionFinal', 'reversa'] as const) expect([campo, medidas.get(c.puestas.cardan!)![campo]]).toEqual([campo, mia[campo]]);
    });
});
