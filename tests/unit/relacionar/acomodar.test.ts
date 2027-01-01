// F22 (D-187, D-193): quién se mueve, dónde queda, qué lo impide y qué se guarda.
import { describe, expect, it } from 'vitest';
import { problemaDeRelacion } from '../../../src/contratos/relaciones';
import {
  acomodar,
  comoEsta,
  estaQuieta,
  libertadDe,
  libertadEnPalabras,
  nombreDeRelacion,
  nombreDeTipo,
  quienSeMueve,
  relacionesDePiezas,
  relacionesRotas,
  sinUnirConLoSuyo,
  tiposQueSeOfrecen,
  unirAqui,
  volverACumplir,
} from '../../../src/editor/relacionar';
import { moverGrupo } from '../../../src/editor/grupo';
import { ponerReferencia } from '../../../src/relaciones/referencia';
import { estadoDeRelaciones } from '../../../src/relaciones/resolver';
import { ModeloVehiculo } from '../../../src/vehiculo/modelo';
import { acomodada, conPistonSuelto, def, eje, fija, grafo, lugar, pieza, pistonRelacionado, ref, U } from './ayudas';

const dos = () => grafo([pieza('f', 'bloque', [0, 0, 0]), pieza('m', 'bloque', [1.3, 0.7, -0.9], { rotacion: [20, 35, -50] })]);

describe('los tipos que se ofrecen', () => {
  it('con el más probable primero, como en el contrato visual', () => {
    const nombres = (a: 'cara' | 'eje', b: 'cara' | 'eje') => tiposQueSeOfrecen(a, b).map((t) => nombreDeTipo(t, a, b));
    expect(nombres('eje', 'eje')).toEqual(['Mismo eje', 'Paralelas', 'A distancia', 'En ángulo']);
    expect(nombres('cara', 'cara')).toEqual(['Pegadas', 'A distancia', 'Paralelas', 'En ángulo']);
    expect(nombres('eje', 'cara')).toEqual(['Tocando', 'Paralelas', 'En ángulo']);
  });
});

describe('quién se mueve', () => {
  it('la primera que se tocó; si ya está armada, la segunda; si las dos lo están, ninguna', () => {
    const g = conPistonSuelto();
    const [p, c, b] = [eje(g, U.piston, 'costado').ref, eje(g, U.bloque, 'cilindro').ref, eje(g, U.biela, 'cabeza').ref];
    expect(quienSeMueve(g, def, p, c)).toMatchObject({ ok: true, a: { pieza: U.piston }, b: { pieza: U.bloque } });
    expect(quienSeMueve(g, def, c, p)).toMatchObject({ ok: true, a: { pieza: U.piston }, b: { pieza: U.bloque } });
    expect(quienSeMueve(g, def, c, b)).toMatchObject({ ok: false, codigo: 'quietas', motivo: 'Las dos ya están armadas. Toca primero la pieza que quieres mover.' });
    expect(quienSeMueve(g, def, p, eje(g, U.piston, 'bulon').ref)).toMatchObject({ ok: false, codigo: 'misma-pieza' });
  });

  it('una pieza fija por sus relaciones también está armada; con todo suelto, se mueve la primera', () => {
    const r = pistonRelacionado();
    expect(estaQuieta(r.grafo, def, U.piston)).toBe(true);
    const g = dos();
    expect(quienSeMueve(g, def, ref(g, 'f', 'cara').ref, ref(g, 'm', 'cara').ref)).toMatchObject({ ok: true, a: { pieza: 'f' } });
  });
});

describe('acomodar', () => {
  it('un pistón suelto queda armado con dos relaciones, donde va en el motor de fábrica', () => {
    const g = conPistonSuelto();
    const uno = acomodada(g, { tipo: 'concentrica', a: eje(g, U.piston, 'costado').ref, b: eje(g, U.bloque, 'cilindro').ref });
    expect(uno.libertad).toEqual({ total: 2, giros: 1, avances: 1 });
    expect(libertadEnPalabras(uno.libertad)).toBe('Todavía se desliza en una línea y gira en un eje');
    const dosR = pistonRelacionado();
    expect(dosR.libertad.total).toBe(0);
    expect(libertadEnPalabras(dosR.libertad)).toBe('Fija: ya no se mueve');
    expect(dosR.seMeteEn).toEqual([]);
    const bulon = ponerReferencia(dosR.grafo, def, eje(g, U.piston, 'bulon').ref)!;
    const cabeza = ponerReferencia(dosR.grafo, def, eje(g, U.biela, 'cabeza').ref)!;
    expect(bulon.punto.distanceTo(cabeza.punto)).toBeLessThan(5e-4);
    expect([...estadoDeRelaciones(dosR.grafo, def, dosR.grafo.relaciones!).values()]).toEqual(['cumple', 'cumple']);
    expect(dosR.grafo.uniones).toEqual(g.uniones);
    for (const r of dosR.grafo.relaciones!) expect(problemaDeRelacion(r, () => true)).toBeNull();
  });

  it('no cambia el vehículo que recibe, y guardado es un solo paso de Deshacer que lo devuelve todo', () => {
    const g = conPistonSuelto();
    const copia = structuredClone(g);
    const r = pistonRelacionado();
    expect(g).toEqual(copia);
    const m = new ModeloVehiculo(g);
    expect(m.aplicarConNombre(r.grafo, 'Relacionar')).toBe(true);
    expect(m.grafo.relaciones).toHaveLength(2);
    m.deshacer();
    expect(m.grafo.relaciones).toBeUndefined();
    expect(lugar(m.grafo, U.piston)).toEqual(lugar(g, U.piston));
  });

  it('a distancia y en ángulo salen en pasos redondos, sin escribir nada', () => {
    const g = dos();
    const [a, b] = [ref(g, 'm', 'cara').ref, ref(g, 'f', 'cara', [0, 1, 0]).ref];
    const d = acomodada(g, { tipo: 'distancia', a, b }).relacion.distanciaM! * 1000;
    expect(Math.abs(d / 5 - Math.round(d / 5))).toBeLessThan(1e-9);
    expect(acomodada(g, { tipo: 'angulo', a, b }).relacion.anguloGrados! % 15).toBe(0);
    expect(acomodada(g, { tipo: 'distancia', a, b, distanciaM: 0.12 }).relacion.distanciaM).toBe(0.12);
  });

  it('«Voltear» da media vuelta: dos caras, dos ejes y un cilindro contra una cara', () => {
    const g = dos();
    const [a, b] = [ref(g, 'm', 'cara').ref, ref(g, 'f', 'cara', [0, 1, 0]).ref];
    const mira = (v: boolean) => ponerReferencia(acomodada(g, { tipo: 'coincidente', a, b, volteada: v }).grafo, def, a)!.direccion!.y;
    expect([mira(false), mira(true)].map(Math.round)).toEqual([-1, 1]);
    const h = conPistonSuelto();
    const [p, c] = [eje(h, U.piston, 'costado').ref, eje(h, U.bloque, 'cilindro').ref];
    const arriba = (v: boolean) => ponerReferencia(acomodada(h, { tipo: 'concentrica', a: p, b: c, volteada: v }).grafo, def, p)!.direccion!.y;
    expect(Math.round(arriba(false) * arriba(true))).toBe(-1);
    const k = grafo([pieza('f', 'bloque', [0, 0, 0]), pieza('m', 'engranaje-chico', [1, 0.7, 0], { rotacion: [0, 20, 0] })]);
    const [ea, cb] = [ref(k, 'm', 'eje').ref, ref(k, 'f', 'cara', [0, 1, 0]).ref];
    const punta = (v: boolean) => ponerReferencia(acomodada(k, { tipo: 'coincidente', a: ea, b: cb, volteada: v }).grafo, def, ea)!.direccion!;
    expect(punta(false).dot(punta(true))).toBeCloseTo(-1, 3);
  });

  it('si no se puede, no mueve nada, nombra la que lo impide, y apagándola en el mismo paso sí cabe', () => {
    const g = pistonRelacionado().grafo;
    const pedido = { tipo: 'concentrica' as const, a: eje(g, U.piston, 'costado').ref, b: eje(g, U.ciguenal, 'munon').ref };
    const r = acomodar(g, def, pedido);
    expect(r).toMatchObject({ ok: false });
    if (r.ok) return;
    expect(r.motivo).toMatch(/^No se puede: /);
    const h = { ...g, relaciones: [g.relaciones![0]!] };
    const s = acomodar(h, def, pedido);
    if (s.ok) throw new Error('debía chocar');
    expect(s.con).toBe('rel1');
    expect(s.motivo).toBe(`No se puede: no cumple a la vez con «${nombreDeRelacion(h, def, h.relaciones[0]!, U.piston)}»`);
    const t = acomodada(h, { ...pedido, apagar: ['rel1'] });
    expect(t.grafo.relaciones!.map((x) => [x.id, x.apagada])).toEqual([['rel1', true], ['rel2', undefined]]);
  });

  it('avisa en cuál se mete', () => {
    const g = grafo([pieza('f', 'bloque', [0, 0, 0]), pieza('o', 'bloque', [0, 0.5, 0]), pieza('m', 'bloque', [0, 2, 0])], [fija('u1', 'f', 'o')]);
    const r = acomodada(g, { tipo: 'coincidente', a: ref(g, 'm', 'cara', [0, -1, 0]).ref, b: ref(g, 'f', 'cara', [0, 1, 0]).ref });
    expect(r.seMeteEn).toEqual(['o']);
  });

  it('lo que va unido viaja junto, con el ancla de sus uniones', () => {
    const g = grafo([pieza('f', 'bloque', [0, 0, 0]), pieza('g', 'bloque', [0, 0, 0.5]), pieza('h', 'bloque', [0, 0, 1]), pieza('m', 'bloque', [2, 2, 0]), pieza('n', 'bloque', [2, 2.5, 0])], [
      { ...fija('u1', 'f', 'g') },
      { ...fija('u2', 'g', 'h') },
      { ...fija('u3', 'm', 'n'), ancla: [2, 2.25, 0] },
    ]);
    const r = acomodada(g, { tipo: 'coincidente', a: ref(g, 'm', 'cara', [0, -1, 0]).ref, b: ref(g, 'f', 'cara', [0, 1, 0]).ref });
    expect([...r.poses.keys()].sort()).toEqual(['m', 'n']);
    expect(lugar(r.grafo, 'n')[1] - lugar(r.grafo, 'm')[1]).toBeCloseTo(0.5, 4);
    expect(r.grafo.uniones[2]!.ancla![1]).toBeCloseTo(lugar(r.grafo, 'm')[1] + 0.25, 4);
  });
});

describe('mover a mano una pieza relacionada', () => {
  it('la relación no se borra: queda sin cumplirse, y vuelve a su sitio o se apaga', () => {
    const g = pistonRelacionado().grafo;
    const m = moverGrupo(g, def, [U.piston], [0.4, 0, 0.3]);
    expect(m.ok).toBe(true);
    expect(m.grafo.relaciones).toEqual(g.relaciones);
    expect(relacionesRotas(g, m.grafo, def).map((r) => r.id)).toEqual(['rel1', 'rel2']);
    const una = volverACumplir(m.grafo, def, 'rel1');
    if (!una.ok) throw new Error(una.motivo);
    const otra = volverACumplir(una.grafo, def, 'rel2');
    if (!otra.ok) throw new Error(otra.motivo);
    lugar(otra.grafo, U.piston).forEach((x, i) => expect(x).toBeCloseTo(lugar(g, U.piston)[i]!, 3));
    expect(otra.grafo.relaciones!.map((r) => r.id)).toEqual(['rel1', 'rel2']);
    const n = new ModeloVehiculo(m.grafo);
    n.apagarRelacion('rel1', true);
    expect(relacionesDePiezas(n.grafo, def, [U.piston]).map((x) => x.estado)).toEqual(['apagada', 'choca']);
  });

  it('nada se rompe si la pieza se mueve por donde la relación la deja', () => {
    const g = conPistonSuelto();
    const uno = acomodada(g, { tipo: 'concentrica', a: eje(g, U.piston, 'costado').ref, b: eje(g, U.bloque, 'cilindro').ref }).grafo;
    const m = { ...uno, piezas: uno.piezas.map((p) => (p.uid === U.piston ? { ...p, posicion: [p.posicion[0], p.posicion[1] + 0.05, p.posicion[2]] as [number, number, number] } : p)) };
    expect(relacionesRotas(uno, m, def)).toEqual([]);
    expect(relacionesRotas(conPistonSuelto(), m, def)).toEqual([]);
  });

  it('encender una apagada la vuelve a cumplir', () => {
    const g = pistonRelacionado().grafo;
    const lejos = moverGrupo({ ...g, relaciones: g.relaciones!.map((r) => ({ ...r, apagada: true as const })) }, def, [U.piston], [0.4, 0, 0]).grafo;
    expect(libertadDe(lejos, def, U.piston).total).toBe(6);
    const r = volverACumplir(lejos, def, 'rel1');
    if (!r.ok) throw new Error(r.motivo);
    expect(r.relacion.apagada).toBeUndefined();
    expect(r.poses.size).toBe(1);
  });
});

describe('«Unir aquí»', () => {
  it('el pistón queda unido a su cilindro y a su biela, sin moverse, y cada relación nombra su unión', () => {
    const g = pistonRelacionado().grafo;
    expect(sinUnirConLoSuyo(g, def, U.piston).sort()).toEqual([U.biela, U.bloque].sort());
    const r = unirAqui(g, def, U.piston);
    if (!r.ok) throw new Error(r.motivo);
    expect(r.con.sort()).toEqual([U.biela, U.bloque].sort());
    expect(r.grafo.piezas).toEqual(g.piezas);
    const nuevas = r.grafo.uniones.slice(g.uniones.length);
    expect(nuevas.map((u) => u.tipo).sort()).toEqual(['bisagra', 'corredera']);
    expect(r.grafo.relaciones!.every((x) => nuevas.some((u) => u.uid === x.union))).toBe(true);
    expect(sinUnirConLoSuyo(r.grafo, def, U.piston)).toEqual([]);
    expect(comoEsta(r.grafo, def, U.piston)).toEqual({ nivel: 'bien', texto: 'Armada: se mueve con lo que la sostiene' });
  });

  it('dos caras pegadas quedan fijas; una rueda, con bisagra; lo que no toca nada lo dice', () => {
    const g = dos();
    const r = acomodada(g, { tipo: 'coincidente', a: ref(g, 'm', 'cara').ref, b: ref(g, 'f', 'cara', [0, 1, 0]).ref }).grafo;
    const cerca = { ...r, piezas: r.piezas.map((p) => (p.uid === 'm' ? { ...p, posicion: [0.1, p.posicion[1], 0.1] as [number, number, number] } : p)) };
    const u = unirAqui(cerca, def, 'm');
    expect(u.ok && u.grafo.uniones.map((x) => x.tipo)).toEqual(['fija']);
    expect(unirAqui({ ...cerca, piezas: cerca.piezas.map((p) => (p.uid === 'm' ? { ...p, posicion: [5, 5, 5] } : p)) }, def, 'm')).toMatchObject({ ok: false });
    const h = grafo([pieza('f', 'bloque', [0, 0, 0]), pieza('r', 'rueda', [2, 1, 0], { rotacion: [0, 90, 0] })]);
    const cara = ref(h, 'r', 'cara');
    const s = acomodada(h, { tipo: 'coincidente', a: cara.ref, b: ref(h, 'f', 'cara', [1, 0, 0]).ref }).grafo;
    const cerquita = { ...s, piezas: s.piezas.map((p) => (p.uid === 'r' ? { ...p, posicion: [p.posicion[0], 0, 0] as [number, number, number] } : p)) };
    const v = unirAqui(cerquita, def, 'r');
    expect(v.ok && v.grafo.uniones.map((x) => x.tipo)).toEqual(['bisagra']);
  });
});
