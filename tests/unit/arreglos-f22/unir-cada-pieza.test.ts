// BL-VR-54 (puerta de F22, D2): unir cada pieza en cuanto se pone. La última relación terminaba siempre en «No se puede»; ahora mueve el mecanismo ya unido, que sigue unido.
import { describe, expect, it } from 'vitest';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { acomodar, comoEsta, quienSeMueve, sinUnirConLoSuyo, unirAqui } from '../../../src/editor/relacionar';
import { diagnosticarMotor } from '../../../src/vehiculo/guia-motor';
import { ORDENES_24, PAREJAS, POSTURAS } from './barrido';
import { def, eje, motorSuelto } from './ayudas';

const parejas = (g: GrafoVehiculo) => g.uniones.map((u) => [u.a.pieza, u.b.pieza].sort().join('-')).sort();
const poner = (g: GrafoVehiculo, k: string) => {
  const [a, ca, b, cb] = PAREJAS[k]!;
  const q = quienSeMueve(g, def, eje(g, a, ca).ref, eje(g, b, cb).ref);
  if (!q.ok) throw new Error(q.motivo);
  return acomodar(g, def, { tipo: 'concentrica', a: q.a, b: q.b });
};
const unir = (g: GrafoVehiculo, k: string): GrafoVehiculo => {
  const u = unirAqui(g, def, PAREJAS[k]![0]);
  return u.ok ? u.grafo : g;
};
const hasta = (orden: string, postura: string): GrafoVehiculo =>
  [...orden].reduce((g, k) => {
    const r = poner(g, k);
    if (!r.ok) throw new Error(r.motivo);
    return unir(r.grafo, k);
  }, motorSuelto(POSTURAS[postura]!));

describe('unir cada pieza en cuanto se pone', () => {
  it.each(Object.keys(POSTURAS))('24 órdenes (%s): cuatro uniones en su sitio y todas «Armada»', (postura) => {
    const mal: string[] = [];
    for (const orden of ORDENES_24) {
      try {
        const g = hasta(orden, postura);
        const dicen = ['m2', 'm3', 'm4'].filter((u) => !/^Armada/.test(comoEsta(g, def, u).texto) || sinUnirConLoSuyo(g, def, u).length);
        const lejos = [['m1', 'apoyo', 'm2', 'munon'], ['m2', 'munequilla', 'm3', 'pie'], ['m3', 'cabeza', 'm4', 'bulon']].filter(([a, ca, b, cb]) => eje(g, a!, ca!).punto.distanceTo(eje(g, b!, cb!).punto) > 1e-3);
        const fuera = g.uniones.filter((u) => u.recorrido && (u.recorrido[0] > 0 || u.recorrido[1] < 0));
        if (parejas(g).join() !== 'm1-m2,m1-m4,m2-m3,m3-m4' || dicen.length || lejos.length || fuera.length) mal.push(`${orden}: ${parejas(g).join(' ')} · ${dicen.join()} · ${lejos.length} lejos`);
      } catch (e) {
        mal.push(`${orden}: ${(e as Error).message}`);
      }
    }
    expect(mal).toEqual([]);
  });

  it('las uniones que se corren guardan su nombre, y cada ancla queda en su agujero; el bloque no se mueve', () => {
    const antes = hasta('CBP', 'revueltas');
    const r = poner(antes, 'V');
    if (!r.ok) throw new Error(r.motivo);
    const de = (g: GrafoVehiculo, u: string) => g.piezas.find((p) => p.uid === u);
    expect(de(r.grafo, 'm1')).toEqual(de(antes, 'm1'));
    expect(de(r.grafo, 'm3')).not.toEqual(de(antes, 'm3'));
    expect(r.grafo.uniones.map((u) => [u.uid, u.tipo, u.viva])).toEqual(antes.uniones.map((u) => [u.uid, u.tipo, u.viva]));
    const biela = r.grafo.uniones.find((u) => [u.a.pieza, u.b.pieza].sort().join() === 'm2,m3')!;
    expect(eje(r.grafo, 'm3', 'pie').punto.toArray().every((x, i) => Math.abs(x - biela.ancla![i]!) < 1e-3)).toBe(true);
  });

  it('lo que va fijo no se afloja: el cigüeñal pegado al bloque queda quieto, y solo gira la biela', () => {
    const g = hasta('CBP', 'revueltas');
    const fija = { ...g, uniones: g.uniones.map((u) => ([u.a.pieza, u.b.pieza].sort().join() === 'm1,m2' ? { ...u, tipo: 'fija' as const } : u)) };
    const r = poner(fija, 'V');
    if (!r.ok) throw new Error(r.motivo);
    for (const u of ['m1', 'm2']) expect(r.grafo.piezas.find((p) => p.uid === u)).toEqual(fija.piezas.find((p) => p.uid === u));
    expect(r.grafo.uniones[0]).toEqual(fija.uniones[0]);
  });

  it('la guía pide unir lo que ya está en su sitio antes que la culata; lo que está lejos, después', () => {
    const g = ['C', 'B', 'P', 'V'].reduce((x, k) => {
      const r = poner(x, k);
      if (!r.ok) throw new Error(r.motivo);
      return r.grafo;
    }, motorSuelto(POSTURAS.giradas!));
    const primera = (x: GrafoVehiculo) => diagnosticarMotor(x, def, { cerca: 'm1' })!.faltas[0]!;
    const conCiguenal = { ...g, uniones: hasta('C', 'giradas').uniones };
    expect(primera(conCiguenal)).toMatchObject({ codigo: 'sin-unir' });
    expect(primera(conCiguenal)).not.toHaveProperty('enSuSitio');
    const lejos = { ...conCiguenal, piezas: conCiguenal.piezas.map((p) => (p.uid === 'm3' || p.uid === 'm4' ? { ...p, posicion: [p.posicion[0] + 0.4, p.posicion[1], p.posicion[2]] as [number, number, number] } : p)) };
    expect(primera({ ...lejos, piezas: lejos.piezas.map((p) => (p.uid === 'm4' ? { ...p, posicion: [p.posicion[0], p.posicion[1] + 0.3, p.posicion[2]] as [number, number, number] } : p)) })).toMatchObject({ codigo: 'sin-culata' });
  });
});
