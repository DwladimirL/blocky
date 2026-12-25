// BL-T18-INSTRUCCIONES (D-159, criterio 4 de F18): lo propio convertido en kit y armado con «Completar la etapa» da el mismo vehículo, también después de un enlace y de un archivo.
import { describe, expect, it } from 'vitest';
import { etapasDe } from '../../../src/contratos/kit';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { convertirEnKit, juntarEtapas, kitDeConjunto, nombrarEtapa, partirEtapa } from '../../../src/kits';
import { crearPlano } from '../../../src/planos/almacen';
import { leerArchivoImportado } from '../../../src/planos/dibujo/importar';
import { crearEnlace, leerEnlace, planoDelFragmento } from '../../../src/planos/enlace';
import { leerGrafo } from '../../../src/vehiculo/serializacion';
import { ordenado, porEtapas } from '../kit/ayudas';
import { carro, carroConMotor, def, enKit, motor, VEHICULOS } from './ayudas';

const existe = (t: string) => !!def(t);
/** Lo que se arma: sin contar cómo se llama el conjunto por dentro ni en qué orden entraron las piezas. */
const loMismo = (armado: GrafoVehiculo, original: GrafoVehiculo) => expect(ordenado(armado)).toEqual(ordenado(original));

async function porEnlace(g: GrafoVehiculo): Promise<GrafoVehiculo> {
  const r = await crearEnlace(g, 'https://ejemplo.test/', existe);
  if (!r.ok) throw new Error(r.motivo);
  const l = await leerEnlace(planoDelFragmento(new URL(r.enlace).hash)!, existe);
  if (!l.ok) throw new Error(l.motivo);
  return l.lectura.grafo;
}
function porArchivo(g: GrafoVehiculo): GrafoVehiculo {
  const r = leerGrafo(leerArchivoImportado(JSON.stringify(crearPlano(g, g.nombre, null))).vehiculo, existe);
  if (!r.ok) throw new Error(r.motivo);
  return r.grafo;
}

describe('convertir y armar', () => {
  it.each(VEHICULOS)('%s: sale el mismo vehículo', (_, crear) => {
    const g = crear();
    const kit = enKit(g);
    expect({ ...kit, kit: undefined }).toEqual({ ...g, kit: undefined });
    loMismo(porEtapas(kit), g);
  });

  it.each([['carro', carro], ['motor', motor], ['carro con un conjunto', carroConMotor]] as const)('%s: y también tras cambiar sus etapas y pasar por un enlace y un archivo', async (_, crear) => {
    const g = crear();
    const kit = enKit(g);
    let e = kit.kit!.etapas;
    for (const r of [nombrarEtapa(g, e, 0, '<b>El piso</b>')]) if (r.ok) e = r.etapas;
    const partida = partirEtapa(g, e, e[0]!.piezas[0]!);
    if (partida.ok) e = partida.etapas;
    const junta = juntarEtapas(g, e, e.length - 1);
    if (junta.ok) e = junta.etapas;
    kit.kit = { etapas: e };
    for (const llego of [await porEnlace(kit), porArchivo(kit)]) {
      expect(etapasDe(llego)).toEqual(e);
      loMismo(porEtapas(llego), g);
    }
  });
});

describe('qué se puede convertir', () => {
  it('sin piezas no hay kit, y lo que ya tenía etapas las conserva', () => {
    expect(convertirEnKit({ ...carro(), piezas: [], uniones: [], cables: [], controles: [] }, def)).toEqual({ ok: false, motivo: 'No tiene piezas: no hay nada que armar.' });
    const k = enKit(carro());
    k.kit!.etapas[0]!.nombre = 'El piso';
    expect(enKit(k).kit).toEqual(k.kit);
  });

  it('el kit de un conjunto lleva solo sus piezas, con sus medidas, y sale igual al armarlo', () => {
    const g = carroConMotor();
    g.piezas.find((p) => p.uid === 'xm1')!.gemela = 'b1';
    const r = kitDeConjunto(g, def, g.conjuntos![0]!.id, 'Motor de mi carro');
    if (!r.ok) throw new Error(r.motivo);
    const m = motor();
    expect(r.grafo.piezas.map((p) => p.uid)).toEqual(m.piezas.map((p) => `x${p.uid}`));
    expect(r.grafo.piezas.some((p) => p.gemela)).toBe(false);
    expect([r.grafo.uniones.length, r.grafo.cables.length, r.grafo.controles.length, r.grafo.conjuntos!.length]).toEqual([m.uniones.length, 1, 1, 1]);
    r.grafo.piezas.forEach((p, i) => p.posicion.forEach((x, k) => expect(x - r.grafo.piezas[0]!.posicion[k]!).toBeCloseTo(m.piezas[i]!.posicion[k]! - m.piezas[0]!.posicion[k]!, 9)));
    loMismo(porEtapas(r.grafo), r.grafo);
    expect(kitDeConjunto(g, def, 'otro', 'x').ok).toBe(false);
  });
});
