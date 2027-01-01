// F20, F22 y F23 · BL-T20-CONTRATOS: lo nuevo va y vuelve por archivo y por enlace; lo dañado se quita con su motivo y el vehículo abre con todas sus piezas y uniones.
import { describe, expect, it } from 'vitest';
import { cargarCatalogo, CATALOGO_F13 } from '../../../src/catalogo';
import { CARRO_EJEMPLO, CARRO_F16_EJEMPLO, CARRO_F20_EJEMPLO, DIBUJO_CON_COTAS_EJEMPLO, PASOS_HUECO_EJEMPLO, RELACIONES_EJEMPLO } from '../../../src/contratos/ejemplos';
import { leerVehiculoDePlano } from '../../../src/contratos/planos';
import { MAX_RELACIONES } from '../../../src/contratos/relaciones';
import { descartarF20MalArmado, motivoDescartesF20, vehiculoParcial, VERSION_GRAFO, type GrafoSerializado, type GrafoVehiculo, type PiezaColocada, type ResultadoLectura } from '../../../src/contratos/vehiculo';
import { crearEnlace, leerEnlace, planoDelFragmento, sinTallerTecnicoSucio } from '../../../src/planos/enlace';
import { aTexto } from '../../../src/vehiculo/serializacion';

const catalogo = cargarCatalogo(CATALOGO_F13).obtener;
const existe = (t: string) => catalogo(t) !== undefined;
type Leido = Extract<ResultadoLectura, { ok: true }>;
const LLENO = CARRO_F20_EJEMPLO;
const con = (mas: object): GrafoVehiculo => ({ ...structuredClone(LLENO), ...mas }) as GrafoVehiculo;
const conB1 = (mas: object): GrafoVehiculo => con({ piezas: LLENO.piezas.map((p) => (p.uid === 'b1' ? { ...structuredClone(p), ...mas } : p)) });
const b1 = (r: Leido): PiezaColocada => r.grafo.piezas.find((p) => p.uid === 'b1')!;
const leer = (grafo: GrafoVehiculo): Leido => {
  const r = descartarF20MalArmado({ ok: true, grafo, faltantes: [] } as unknown as ResultadoLectura);
  if (!r.ok) throw new Error(r.motivo);
  return r;
};
const porEnlace = async (g: GrafoVehiculo): Promise<Leido> => {
  const e = await crearEnlace(g, 'https://ejemplo.test/juego/', existe);
  if (!e.ok) throw new Error(e.motivo);
  const r = await leerEnlace(planoDelFragmento(new URL(e.enlace).hash)!, existe);
  if (!r.ok) throw new Error(r.motivo);
  return r.lectura as Leido;
};

describe('lo de F20, F22 y F23 en un plano', () => {
  const CON_COTAS = { ...LLENO, piezas: CARRO_F16_EJEMPLO.piezas.map((p) => (p.uid === 'b1' ? { ...p, rasgos: { ...p.rasgos!, lista: DIBUJO_CON_COTAS_EJEMPLO } } : p)) } as GrafoVehiculo;
  it.each([['pasos, aspecto y relaciones', LLENO], ['dibujos con cotas', CON_COTAS]])('%s van y vuelven por archivo y por enlace, sin subir la versión', async (_que, g) => {
    expect(VERSION_GRAFO).toBe(1);
    const porArchivo = leerVehiculoDePlano({ vehiculo: JSON.parse(aTexto(g)) as GrafoSerializado }, existe);
    if (!porArchivo.ok) throw new Error(porArchivo.motivo);
    for (const r of [porArchivo, await porEnlace(g)]) {
      expect(r.descartesF20).toBeUndefined();
      expect(r.grafo).toEqual(g);
      expect(motivoDescartesF20(r)).toBe('');
    }
  });
  it('sin nada nuevo, y con todo bueno, sale el mismo resultado; uno que no se leyó pasa como está', () => {
    for (const g of [CARRO_EJEMPLO, CARRO_F16_EJEMPLO, CON_COTAS]) {
      const r = { ok: true, grafo: g, faltantes: [] } as unknown as ResultadoLectura;
      expect(descartarF20MalArmado(r)).toBe(r);
    }
    const no = { ok: false, motivo: 'x' } as ResultadoLectura;
    expect(descartarF20MalArmado(no)).toBe(no);
    expect(motivoDescartesF20(no)).toBe('');
  });

  const r3 = RELACIONES_EJEMPLO[2]!;
  it.each<[string, unknown, string]>([
    ['nada', null, 'no se puede leer'],
    ['un id con «<»', { ...r3, id: '<b>' }, 'su id no vale'],
    ['un tipo de otro juego', { ...r3, tipo: 'soldada' }, 'es de un tipo que el juego no tiene'],
    ['una cara sin dirección', { ...r3, a: { ...r3.a, direccion: undefined } }, 'no dice bien qué se tocó'],
    ['una pieza que no está', { ...r3, b: { ...r3.b, pieza: 'zz' } }, 'nombra una pieza que no está'],
    ['una pieza consigo misma', { ...r3, b: { ...r3.b, pieza: 'b1' } }, 'es de una pieza consigo misma'],
    ['un tipo que no va entre esas dos', { ...r3, tipo: 'paralela' }, 'no se puede entre esas dos cosas'],
    ['un sentido 0', { ...r3, sentido: 0 }, 'no dice hacia dónde miran'],
    ['sin distancia', { ...r3, distanciaM: undefined }, 'necesita una distancia de 0 a 100 m'],
    ['un ángulo de más', { ...RELACIONES_EJEMPLO[4]!, anguloGrados: 120 }, 'necesita un ángulo de 0° a 90°'],
  ])('una relación con %s se quita sola', (_que, mala, motivo) => {
    const antes = con({ relaciones: [RELACIONES_EJEMPLO[0], mala] });
    const copia = structuredClone(antes);
    const r = leer(antes);
    expect(antes).toEqual(copia);
    expect(r.descartesF20).toEqual([{ que: 'relacion', motivo }]);
    expect(r.grafo).toEqual({ ...LLENO, relaciones: [RELACIONES_EJEMPLO[0]] });
    expect(motivoDescartesF20(r)).toContain(motivo);
  });
  it('la segunda con el mismo id se va; una unión que no está deja de nombrarse sin decirlo; una lista rota se quita entera', () => {
    expect(leer(con({ relaciones: [r3, { ...RELACIONES_EJEMPLO[3]!, id: 'rel3' }] })).grafo.relaciones).toEqual([r3]);
    const r = leer(con({ relaciones: [{ ...r3, union: 'zz' }] }));
    expect([r.grafo.relaciones, r.descartesF20!.map((d) => d.que), motivoDescartesF20(r)]).toEqual([[r3], ['en-relacion'], '']);
    for (const relaciones of [[], {}, 'x', null]) expect(leer(con({ relaciones })).grafo).not.toHaveProperty('relaciones');
  });
  it('una lista enorme se corta en el tope, y pronto', () => {
    const relaciones = Array.from({ length: 200_000 }, (_, i) => ({ ...r3, id: `m${i}` }));
    const antes = performance.now();
    const r = leer(con({ relaciones }));
    expect(performance.now() - antes).toBeLessThan(500);
    expect(r.grafo.relaciones).toHaveLength(MAX_RELACIONES);
  });
  it('un color o un acabado que no hay vuelven a los del material', () => {
    const r = leer(conB1({ color: 'constructor', acabado: 7 }));
    expect([b1(r).color, b1(r).acabado, 'color' in b1(r)]).toEqual([undefined, undefined, false]);
    expect(r.descartesF20!.map((d) => [d.que, d.pieza])).toEqual([['color', 'b1'], ['acabado', 'b1']]);
    expect(motivoDescartesF20(r)).toBe('Una pieza traía un color o un acabado que el juego no tiene: vuelve al de su material.');
  });
  it('unos pasos rotos, o de otra malla, se quitan enteros y la pieza conserva su forma; con `rasgos` a la vez, mandan los pasos', () => {
    for (const pasos of [null, { ...PASOS_HUECO_EJEMPLO, lista: [] }, { ...PASOS_HUECO_EJEMPLO, huella: 'otra' }, { ...PASOS_HUECO_EJEMPLO, lista: [{ id: 'x', tipo: 'fundir' }] }]) {
      const r = leer(conB1({ pasos }));
      expect('pasos' in b1(r)).toBe(false);
      expect(b1(r).malla).toEqual(b1({ grafo: LLENO } as Leido).malla);
      expect(motivoDescartesF20(r)).toMatch(/conserva su forma/);
    }
    const { rasgos } = CARRO_F16_EJEMPLO.piezas.find((p) => p.uid === 'b1')!;
    expect(leer(conB1({ rasgos })).grafo).toEqual(LLENO);
  });
  it('una cota rota se quita sola, en `rasgos` y en `pasos`', () => {
    const rasgo = { ...PASOS_HUECO_EJEMPLO.lista[0]!, rasgo: { ...DIBUJO_CON_COTAS_EJEMPLO[0]!, cotas: [DIBUJO_CON_COTAS_EJEMPLO[0]!.cotas![0]!, { id: 'k9', tipo: 'largo' }] } };
    const enPasos = leer(conB1({ pasos: { ...PASOS_HUECO_EJEMPLO, lista: [rasgo] } }));
    const enRasgos = leer(conB1({ pasos: undefined, rasgos: { lista: [rasgo.rasgo], huella: PASOS_HUECO_EJEMPLO.huella } }));
    for (const r of [enPasos, enRasgos]) expect(r.descartesF20).toEqual([{ que: 'cota', pieza: 'b1', motivo: 'no es del dibujo que la guarda' }]);
    expect((b1(enPasos).pasos!.lista[0] as { rasgo: unknown }).rasgo).toEqual(b1(enRasgos).rasgos!.lista[0]);
    expect(b1(enRasgos).rasgos!.lista[0]!.cotas).toHaveLength(1);
  });
  it('por el enlace, el texto sucio se quita de su sitio y el resto abre', () => {
    const sucio = { ...conB1({ color: '<img>', pasos: { ...PASOS_HUECO_EJEMPLO, huella: '<b>' } }), relaciones: [r3, { ...r3, id: '<script>' }] };
    const { vehiculo, descartes } = sinTallerTecnicoSucio({ grafo: sucio });
    const g = (vehiculo as { grafo: GrafoVehiculo }).grafo;
    expect(descartes.map((d) => d.que).sort()).toEqual(['color', 'pasos', 'relacion']);
    expect(g.relaciones).toEqual([r3]);
    expect(JSON.stringify(g)).not.toContain('<');
    const limpio = { grafo: LLENO };
    expect(sinTallerTecnicoSucio(limpio).vehiculo).toBe(limpio);
  });
  it('la parte que se aísla lleva solo las relaciones de sus piezas, sin la unión que se quedó fuera', () => {
    const parte = vehiculoParcial(LLENO, (p) => ['b1', 'b2'].includes(p.uid));
    expect(parte.relaciones!.map((r) => r.id)).toEqual(['rel1', 'rel3', 'rel4']);
    expect(vehiculoParcial(LLENO, (p) => p.uid === 'b1')).not.toHaveProperty('relaciones');
  });
});
