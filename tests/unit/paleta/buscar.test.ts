// F18 (BL-T18-PALETA, D-166): la tabla de la paleta, la búsqueda y las favoritas y recientes.
import { describe, expect, it } from 'vitest';
import { CATALOGO_F13 } from '../../../src/catalogo';
import { esChica } from '../../../src/catalogo/chicas/comunes';
import {
  alternarFavorita,
  buscarEnPaleta,
  CLAVE_GUSTOS,
  conReciente,
  empiezaCasiPor,
  type EntradaPaleta,
  entradasDePaleta,
  type Gustos,
  ID_BOCETO,
  indiceDePaleta,
  leerGustos,
  MAX_FAVORITAS,
  MAX_RECIENTES,
  sinAcentos,
  TABLA_PALETA,
} from '../../../src/catalogo/paleta';
import { detalleDeResultado, GustosPaleta, htmlPaleta, resultadosEn } from '../../../src/ui/paleta';

const piezas = CATALOGO_F13.piezas;
const entradas = entradasDePaleta(piezas);
const indice = indiceDePaleta(entradas);
const ids = (t: string) => buscarEnPaleta(indice, t).map((r) => r.entrada.id);

describe('la tabla', () => {
  it('tiene cada pieza del catálogo y ninguna de más', () => {
    expect(Object.keys(TABLA_PALETA).sort()).toEqual([ID_BOCETO, ...piezas.map((p) => p.id)].sort());
  });
  it('las chicas, y solo ellas, son de la mesa', () => {
    for (const p of piezas) expect([p.id, TABLA_PALETA[p.id]!.grupo === 'chicas', !!TABLA_PALETA[p.id]!.mesa]).toEqual([p.id, esChica(p), esChica(p)]);
  });
  it('una pieza que aún no está en la tabla se ve igual', () => {
    const nueva = entradasDePaleta([{ id: 'nueva', nombre: 'Nueva', descripcion: '' }]);
    expect(nueva.map((e) => [e.id, e.grupo])).toEqual([[ID_BOCETO, 'bloques'], ['nueva', 'bloques']]);
  });
  it('entre la lista del taller y la de la mesa están todas', () => {
    const en = (html: string) => [...html.matchAll(/data-pieza="([^"]+)"/g)].map((m) => m[1]!);
    const icono = () => '';
    const todas = [...en(htmlPaleta(entradas, { enMesa: false, icono })), ...en(htmlPaleta(entradas.filter((e) => e.mesa), { enMesa: true, icono }))];
    expect(todas.sort()).toEqual(entradas.map((e) => e.id).sort());
  });
});

describe('buscar', () => {
  // De las 12 que probó el mapa quedaron escritas seis (`RD-79`): llanta, gasolina, pila, luz, engrane y ala. No hay ninguna pieza de luz.
  it.each([
    ['llanta', ['rueda', 'rueda-tren']],
    ['gasolina', ['motor-cilindros', 'tanque-combustible', 'cilindro-combustion']],
    ['pila', ['bateria']],
    ['ala', ['aleta']],
    ['piñón', ['engranaje-8', 'engranaje-16', 'engranaje-24', 'engranaje-40', 'engranaje-chico']],
    ['ventilador', ['helice']],
    ['marchas', ['caja-marchas']],
    ['cubo', ['bloque']],
    ['turbina', ['propulsor']],
    ['buje', ['casquillo']],
    ['dibujar', [ID_BOCETO]],
    ['luz', []],
    ['ventana', []],
  ])('«%s»', (t, salen) => expect(ids(t)).toEqual(salen));
  it('«engrane» trae los engranajes', () => expect(ids('engrane').slice(0, 5)).toEqual(['engranaje-8', 'engranaje-16', 'engranaje-24', 'engranaje-40', 'engranaje-chico']));

  it('cada pieza sale con las cuatro primeras letras de su nombre y con cada una de sus palabras', () => {
    for (const e of entradas) {
      expect(ids(e.nombre.slice(0, 4)), e.nombre).toContain(e.id);
      for (const p of e.palabras) expect(ids(p), `${e.id}: ${p}`).toContain(e.id);
    }
  });
  it('no mira acentos ni mayúsculas', () => {
    expect(sinAcentos('HÉLICE Piñón')).toBe('helice pinon');
    expect(ids('helice')).toEqual(['helice']);
    expect(ids('HÉLICE')).toEqual(['helice']);
    expect(ids('  LLANTA ')).toEqual(ids('llanta'));
    // El acento suelto que mandan algunos teclados.
    expect(ids('he\u0301lice')).toEqual(['helice']);
  });
  it('perdona una letra en palabras de cuatro o más, y solo si nada cuadra tal cual', () => {
    for (const t of ['riuda', 'ruda', 'ruueda', 'reuda']) expect(ids(t)[0], t).toBe('rueda');
    expect(ids('rueda')).not.toContain('engranaje-chico');
    expect(empiezaCasiPor('eje', 'ejo')).toBe(false);
    expect(empiezaCasiPor('rueda', 'rodea')).toBe(false);
    expect(ids('ejo')).toEqual([]);
  });
  it('va de mejor a peor: primero el nombre, después las otras palabras', () => {
    expect(ids('rueda').slice(0, 2)).toEqual(['rueda', 'rueda-tren']);
    expect(ids('eje')[0]).toBe('eje-transmision');
    expect(ids('caja')[0]).toBe('caja-marchas');
    expect(ids('caja')).toContain('bloque');
  });
  it('con varias palabras tienen que cuadrar todas; «de» no cuenta', () => {
    expect(ids('motor de gasolina')).toEqual(['motor-cilindros']);
    expect(ids('rueda dentada')).toEqual(['engranaje-8', 'engranaje-16', 'engranaje-24', 'engranaje-40']);
    expect(ids('')).toEqual([]);
    expect(ids(' ¿? ')).toEqual([]);
  });
  it('encuentra las de «Mis piezas», con cualquier nombre', () => {
    const mia: EntradaPaleta = { id: 'ensamble:1', nombre: '<img src=x> Alerón (1)', descripcion: '', grupo: 'mias', palabras: [] };
    const r = buscarEnPaleta(indiceDePaleta([...entradas, mia]), 'aleron');
    expect(r.map((x) => x.entrada.id)).toEqual(['ensamble:1']);
    expect(detalleDeResultado(r[0]!, false)).toBe('Mis piezas');
  });
  it('dice por qué palabra salió, y que una chica abre la mesa', () => {
    const [rueda] = buscarEnPaleta(indice, 'llan');
    expect(detalleDeResultado(rueda!, false)).toBe('también «llanta»');
    const [biela] = buscarEnPaleta(indice, 'biela');
    expect(detalleDeResultado(biela!, false)).toBe('Pieza chica · abre la mesa');
    expect(detalleDeResultado(biela!, true)).toBe('Motor');
  });
  it('en la mesa salen solo las chicas, y de lo demás dice que es del vehículo', () => {
    expect(resultadosEn(indice, 'engranaje', true).salen.map((r) => r.entrada.id)).toEqual(['engranaje-chico']);
    expect(resultadosEn(indice, 'rueda', true)).toMatchObject({ salen: [], afuera: { id: 'rueda' } });
    expect(resultadosEn(indice, 'ventana', true)).toEqual({ salen: [], afuera: null });
  });
  it('cada letra, con 200 piezas propias, en mucho menos de 8 ms (p90)', () => {
    const mias = Array.from({ length: 200 }, (_, i): EntradaPaleta => ({ id: `ensamble:${i}`, nombre: `Mi pieza número ${i}`, descripcion: '', grupo: 'mias', palabras: [] }));
    const grande = indiceDePaleta([...entradas, ...mias]);
    const ms = ['engranaje', 'combustion', 'zzzzzzzz'].flatMap((t) => Array.from({ length: t.length * 5 }, (_, i) => {
      const t0 = performance.now();
      buscarEnPaleta(grande, t.slice(0, (i % t.length) + 1));
      return performance.now() - t0;
    })).sort((a, b) => a - b);
    expect(ms[Math.floor(ms.length * 0.9)]).toBeLessThan(8);
  });
});

describe('favoritas y recientes', () => {
  const existe = (id: string) => !id.startsWith('vieja');
  const doce = Array.from({ length: MAX_FAVORITAS }, (_, i) => `p${i}`);

  it('lee lo guardado y no se rompe con lo que no entiende', () => {
    expect(leerGustos('{"favoritas":["a","b","a",3],"recientes":["b","c"]}')).toEqual({ favoritas: ['a', 'b'], recientes: ['c'] });
    for (const t of [null, '', '{', '7', 'null', '{"favoritas":"a"}']) expect(leerGustos(t)).toEqual({ favoritas: [], recientes: [] });
  });
  it('con 12 favoritas no entra otra, pero se puede quitar', () => {
    const llena: Gustos = { favoritas: doce, recientes: [] };
    expect(alternarFavorita(llena, 'otra', existe)).toBeNull();
    expect(alternarFavorita(llena, 'p3', existe)!.favoritas).toHaveLength(MAX_FAVORITAS - 1);
  });
  it('una que ya no existe no ocupa sitio', () => {
    const g = alternarFavorita({ favoritas: ['vieja', ...doce.slice(1)], recientes: [] }, 'otra', existe)!;
    expect(g.favoritas).toEqual([...doce.slice(1), 'otra']);
    expect(conReciente({ favoritas: [], recientes: ['vieja', 'a'] }, 'b', existe).recientes).toEqual(['b', 'a']);
  });
  it('las recientes son seis, la última primero, y sin las favoritas', () => {
    let g: Gustos = { favoritas: ['f'], recientes: [] };
    for (const id of ['a', 'b', 'c', 'd', 'e', 'g', 'h', 'f', 'b']) g = conReciente(g, id, existe);
    expect(g.recientes).toEqual(['b', 'h', 'g', 'e', 'd', 'c']);
    expect(g.recientes).toHaveLength(MAX_RECIENTES);
    expect(alternarFavorita(g, 'h', existe)!.recientes).not.toContain('h');
  });
  it('se guardan en el navegador; sin él, duran la sesión', () => {
    const cajon = new Map<string, string>();
    const almacen = { getItem: (k: string) => cajon.get(k) ?? null, setItem: (k: string, v: string) => void cajon.set(k, v) };
    const a = new GustosPaleta(almacen);
    a.alternar('helice');
    a.usar('rueda');
    expect(JSON.parse(cajon.get(CLAVE_GUSTOS)!)).toEqual({ favoritas: ['helice'], recientes: ['rueda'] });
    expect(new GustosPaleta(almacen).favoritas).toEqual(['helice']);
    const roto = { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('no'); } };
    for (const sin of [null, roto]) {
      const g = new GustosPaleta(sin);
      let avisos = 0;
      g.alCambiar(() => avisos++);
      expect(g.alternar('helice')).toBe(true);
      expect([g.esFavorita('helice'), avisos]).toEqual([true, 1]);
    }
  });
});
