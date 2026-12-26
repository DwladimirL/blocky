// F19 · BL-T19-CONTRATOS (criterio 10): los giros, los ajustes, `viva` e `irrompible` van y vuelven por archivo y por enlace; lo dañado se quita con su motivo y el vehículo abre.
import { describe, expect, it } from 'vitest';
import { cargarCatalogo, CATALOGO_F13 } from '../../../src/catalogo';
import { CARRO_CONVERTIDOR_EJEMPLO, CARRO_TRANSMISION_EJEMPLO } from '../../../src/contratos/ejemplos';
import { descartarF19MalArmado, MAX_GIROS, motivoDescartesF19, type DescarteF19, type PapelTransmision } from '../../../src/contratos/transmision';
import { VERSION_GRAFO, vehiculoParcial, type GrafoSerializado, type GrafoVehiculo, type ResultadoLectura } from '../../../src/contratos/vehiculo';
import { leerVehiculoDePlano } from '../../../src/contratos/planos';
import { crearEnlace, leerEnlace, planoDelFragmento } from '../../../src/planos/enlace';
import { aTexto, leerGrafo } from '../../../src/vehiculo/serializacion';

const PAPELES: Record<string, PapelTransmision> = { acople: 'acople', 'caja-marchas': 'caja', cardan: 'cardan', diferencial: 'diferencial' };
const catalogo = cargarCatalogo(CATALOGO_F13).obtener;
/** Como será cuando las piezas estén en el catálogo. */
const existe = (t: string) => catalogo(t) !== undefined || t in PAPELES || t === 'motor-con-brida';
const papelDe = (t: string) => PAPELES[t] ?? (existe(t) ? null : undefined);

type Leido = Extract<ResultadoLectura, { ok: true }>;
const BASE = CARRO_CONVERTIDOR_EJEMPLO;
const con = (mas: object): GrafoVehiculo => ({ ...structuredClone(BASE), ...mas }) as GrafoVehiculo;
const leer = (grafo: GrafoVehiculo): Leido => {
  const r = descartarF19MalArmado({ ok: true, grafo, faltantes: [] } as unknown as ResultadoLectura, papelDe);
  if (!r.ok) throw new Error(r.motivo);
  return r;
};
const LLENO: GrafoVehiculo = (() => {
  const g = con({ irrompible: true, vivasDecididas: true });
  g.giros![0]!.rota = true;
  g.uniones.find((u) => u.uid === 'u8')!.viva = true;
  return g;
})();
const sinDescartes = (r: Leido) => expect(r.descartesF19).toBeUndefined();

describe('lo de F19 en un plano', () => {
  it('va y vuelve por archivo y por enlace, sin subir la versión', async () => {
    expect(VERSION_GRAFO).toBe(1);
    const porArchivo = leerVehiculoDePlano({ vehiculo: JSON.parse(aTexto(LLENO)) as GrafoSerializado }, existe);
    if (!porArchivo.ok) throw new Error(porArchivo.motivo);
    const e = await crearEnlace(LLENO, 'https://ejemplo.test/juego/', existe);
    if (!e.ok) throw new Error(e.motivo);
    const porEnlace = await leerEnlace(planoDelFragmento(new URL(e.enlace).hash)!, existe);
    if (!porEnlace.ok) throw new Error(porEnlace.motivo);
    for (const r of [porArchivo, porEnlace.lectura]) {
      sinDescartes(r);
      expect(r.grafo).toEqual(LLENO);
      expect(motivoDescartesF19(r)).toBe('');
    }
  });
  it('sin nada de F19, y con todo bueno, sale el mismo resultado, intacto', () => {
    const { giros: _giros, ...sin } = structuredClone(CARRO_TRANSMISION_EJEMPLO);
    for (const g of [sin as GrafoVehiculo, LLENO]) {
      const r = { ok: true, grafo: g, faltantes: [] } as unknown as ResultadoLectura;
      expect(descartarF19MalArmado(r, papelDe)).toBe(r);
    }
  });

  const g1 = BASE.giros![0]!;
  it.each<[string, unknown, string, number]>([
    ['una lista que no es lista', { 0: g1 }, 'la lista de giros está vacía o no se puede leer', 0],
    ['una lista vacía', [], 'la lista de giros está vacía o no se puede leer', 0],
    ['null', null, 'la lista de giros está vacía o no se puede leer', 0],
    ['un texto', '<script>', 'la lista de giros está vacía o no se puede leer', 0],
    ['un giro nulo', [null], 'no se puede leer', 0],
    ['un giro sin extremos', [{ uid: 'g1' }], 'no dice bien qué piezas une', 0],
    ['un id con «<»', [{ ...g1, uid: '<b>' }], 'no dice bien qué piezas une', 0],
    ['una brida que es un objeto', [{ ...g1, a: { pieza: 'k1', brida: {} } }], 'no dice bien qué piezas une', 0],
    ['una pieza que no está', [{ ...g1, b: { pieza: 'zz', brida: 'z+' } }], 'une una pieza que no está', 0],
    ['una pieza de nombre heredado', [{ ...g1, b: { pieza: 'constructor', brida: 'z+' } }], 'une una pieza que no está', 0],
    ['una pieza consigo misma', [{ ...g1, b: { pieza: 'k1', brida: 'z+' } }], 'une una pieza consigo misma', 0],
    ['dos con el mismo id', [g1, { ...BASE.giros![1], uid: 'g1' }], 'repite el id o la brida de otro', 1],
    ['dos en la misma brida', [g1, { ...BASE.giros![1], a: g1.b }], 'repite el id o la brida de otro', 1],
    ['el id de una unión', [{ ...g1, uid: 'u1' }], 'repite el id o la brida de otro', 0],
    ['un «rota» que no es true', [{ ...g1, rota: 'sí' }], 'no se entiende si está roto: se abre entero', 1],
  ])('giros con %s: se quita solo lo que no vale y lo dice', (_que, giros, motivo, quedan) => {
    const antes = con({ giros });
    const copia = structuredClone(antes);
    const r = leer(antes);
    expect(antes).toEqual(copia);
    expect(r.descartesF19).toEqual([{ que: 'giro', motivo } satisfies DescarteF19]);
    expect(r.grafo.giros?.length ?? 0).toBe(quedan);
    expect(r.grafo.piezas).toEqual(BASE.piezas);
    expect(r.grafo.uniones).toEqual(BASE.uniones);
    expect(motivoDescartesF19(r)).toContain(motivo);
    if (quedan) expect(r.grafo.giros![0]).toEqual(g1);
    else expect(r.grafo).not.toHaveProperty('giros');
  });
  it('de un giro bueno quedan solo sus campos', () => {
    const giros = [{ ...g1, a: { ...g1.a, mas: 1 }, mas: { x: 1 } }, { ...BASE.giros![1], uid: '<' }];
    expect(leer(con({ giros })).grafo.giros).toEqual([g1]);
  });
  it('una lista enorme se corta en el tope, y pronto', () => {
    const giros = Array.from({ length: 200_000 }, (_, i) => ({ uid: `g${i}`, a: { pieza: 'k1', brida: `x${i}` }, b: { pieza: 'd1', brida: `y${i}` } }));
    const antes = performance.now();
    const r = leer(con({ giros }));
    expect(performance.now() - antes).toBeLessThan(500);
    expect(r.grafo.giros).toHaveLength(MAX_GIROS);
    expect(r.descartesF19).toEqual([{ que: 'giro', motivo: `hay más de ${MAX_GIROS}` }]);
  });
  it('un ajuste que no vale se quita solo; en una pieza que no es de la transmisión, todos', () => {
    const conAjuste = (uid: string, transmision: unknown) => con({ piezas: BASE.piezas.map((p) => (p.uid === uid ? { ...p, transmision } : p)) });
    const de = (r: Leido, uid: string) => r.grafo.piezas.find((p) => p.uid === uid)!;
    const parte = leer(conAjuste('d1', { relacionFinal: 4, coronaMm: -5, marchas: [1] }));
    expect(de(parte, 'd1').transmision).toEqual({ relacionFinal: 4 });
    expect(parte.descartesF19).toEqual([{ que: 'transmision', uid: 'd1', motivo: 'tiene un ajuste que no vale' }]);
    for (const [uid, x] of [['d1', 7], ['d1', null], ['d1', {}], ['b1', { relacionFinal: 4 }]] as const) {
      const r = leer(conAjuste(uid, x));
      expect(de(r, uid)).not.toHaveProperty('transmision');
      expect(r.grafo.piezas).toHaveLength(BASE.piezas.length);
      expect(motivoDescartesF19(r)).toMatch(/vuelven a los de fábrica/);
    }
  });
  it('`viva` solo vale true y en una articulación; `irrompible`, solo true', () => {
    const r = leer(con({ irrompible: 'sí', vivasDecididas: 1, uniones: BASE.uniones.map((u) => (u.uid === 'u1' ? { ...u, viva: true } : u.uid === 'u8' ? { ...u, viva: 1 } : u)) }));
    expect(r.grafo).toEqual(BASE);
    expect(r.descartesF19!.map((d) => [d.que, d.uid])).toEqual([['viva', 'u1'], ['viva', 'u8'], ['irrompible', undefined], ['vivasDecididas', undefined]]);
    expect(motivoDescartesF19(r)).toBe('2 uniones quedan rígidas al manejar. El vehículo se puede romper: su interruptor «Irrompible» no se pudo leer.');
  });
  it('un vehículo que no se leyó pasa como está', () => {
    const r = { ok: false, motivo: 'x' } as ResultadoLectura;
    expect(descartarF19MalArmado(r, papelDe)).toBe(r);
    expect(motivoDescartesF19(r)).toBe('');
  });
  it('por el enlace, uno limpio pero mal armado también se quita y dice por qué; el lector del juego usa el catálogo', async () => {
    const malo = con({ giros: [{ ...g1, b: { pieza: 'zz', brida: 'z+' } }], irrompible: 1 });
    malo.piezas[0]!.transmision = { relacionFinal: 4 };
    const e = await crearEnlace(malo, 'https://ejemplo.test/juego/', existe);
    if (!e.ok) throw new Error(e.motivo);
    const r = await leerEnlace(planoDelFragmento(new URL(e.enlace).hash)!, existe);
    if (!r.ok) throw new Error(r.motivo);
    const { giros: _giros, ...sinGiros } = BASE;
    expect(r.lectura.grafo).toEqual(sinGiros);
    expect(r.lectura.descartesF19!.map((d) => d.que)).toEqual(['giro', 'transmision', 'irrompible']);
  });
  it('la parte de un vehículo que se aísla lleva los giros de sus piezas y nada más', () => {
    const parte = vehiculoParcial(LLENO, (p) => ['k1', 'd1', 'r3'].includes(p.uid));
    expect(parte.giros!.map((g) => g.uid)).toEqual(['g1', 'g2']);
    expect(vehiculoParcial(LLENO, (p) => p.uid === 'b1')).not.toHaveProperty('giros');
  });
  it('un plano viejo no gana ningún campo', () => {
    const { giros: _giros, ...viejo } = structuredClone(CARRO_TRANSMISION_EJEMPLO);
    const r = leerGrafo(JSON.parse(aTexto(viejo as GrafoVehiculo)), existe);
    if (!r.ok) throw new Error(r.motivo);
    expect(r.grafo).toEqual(viejo);
  });
});
