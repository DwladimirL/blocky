// Nodo `mover-mecanismo` (F22, D-195, D-201): qué hace jalar cada pieza y el mecanismo llevado con el dedo.
import { describe, expect, it } from 'vitest';
import { ejemplosDelTaller } from '../../../src/arranque/ejemplos';
import type { Uid, Vec3 } from '../../../src/contratos/comunes';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { deslizar, puedeDeslizar, queHaceAlJalar, sesionPara, type Rayo, type SesionMover } from '../../../src/editor/mover-mecanismo';
import { KITS_DE_FABRICA } from '../../../src/primeros-pasos/kits';
import { crearRelacion } from '../../../src/relaciones/resolver';
import { conVolante, motorAMano, UIDS } from '../motor-chico/ayudas';
import { def, escalado, grafo, pieza, ref } from '../relaciones/ayudas';

const ejemplos = ejemplosDelTaller(def);
const ejemplo = (id: string): GrafoVehiculo => structuredClone((ejemplos as unknown as Record<string, () => GrafoVehiculo>)[id]!());
const hace = (g: GrafoVehiculo, uid: Uid, mesa: string | null = null) => queHaceAlJalar(sesionPara(g, def, uid, mesa), g, def, uid);
const donde = (s: SesionMover, uid: Uid): Vec3 => (s.poses.get(uid)?.posicion ?? s.parte.piezas.find((p) => p.uid === uid)!.posicion) as Vec3;
/** Desde un lado (el eje del motor va por X), un poco de sesgo, como la cámara. */
const haciaPunto = (p: Vec3, ojo: Vec3 = [3, 1.2, 1]): Rayo => {
  const d = p.map((x, i) => x - ojo[i]!);
  const l = Math.hypot(...d);
  return { origen: ojo, dir: d.map((x) => x / l) as Vec3 };
};

describe('qué hace jalar una pieza', () => {
  it('motor de un cilindro: pistón, biela y cigüeñal se mueven; el bloque dice que es la base; la culata se separa', () => {
    const g = { ...motorAMano() };
    expect([UIDS.piston, UIDS.biela, UIDS.ciguenal].map((u) => hace(g, u))).toEqual(['mueve', 'mueve', 'mueve']);
    const solo = { ...g, piezas: g.piezas.filter((p) => p.tipo.startsWith('motor-')).map((p) => ({ ...p, conjunto: 'c' })) };
    const s = sesionPara({ ...solo, uniones: g.uniones.filter((u) => [u.a.pieza, u.b.pieza].every((x) => solo.piezas.some((p) => p.uid === x))) }, def, UIDS.bloque, 'c');
    expect(queHaceAlJalar(s, solo, def, UIDS.bloque)).toBe('base');
    expect(s.motivoBase).toBe('Fijo: es la base. Jala un pistón o el cigüeñal');
    expect(queHaceAlJalar(s, solo, def, UIDS.culata)).toBe('separa');
  });

  it('los ejemplos: lo articulado se mueve y lo fijo se separa como siempre', () => {
    const r: Record<string, Record<string, string>> = {};
    for (const id of ['primera-biela', 'primer-motor', 'carro', 'brazo', 'tren', 'primer-reloj']) {
      const g = ejemplo(id);
      r[id] = Object.fromEntries(g.piezas.map((p) => [p.uid, hace(g, p.uid)]));
    }
    expect(r['primera-biela']).toMatchObject({ b1: 'base', p1: 'mueve' });
    expect(r['primer-motor']).toMatchObject({ b1: 'base', k1: 'separa', t1: 'separa', c1: 'mueve', d1: 'mueve', p1: 'mueve' });
    // El carro no tiene una base que se quede: su cuerpo se separa como antes; sus ruedas giran.
    expect(r['carro']).toMatchObject({ m1: 'separa', b1: 'separa', r1: 'mueve', r4: 'mueve' });
    expect(r['brazo']).toMatchObject({ a1: 'separa', b7: 'mueve', b9: 'mueve' });
    expect(r['primer-reloj']).toMatchObject({ b1: 'base', 'g-a': 'mueve', 'g-h': 'mueve' });
  });

  it('en la mesa, la caja se mueve respecto de la viga que sostiene sus ejes', () => {
    const g = KITS_DE_FABRICA.find((x) => x.id === 'kit-caja')!.crear();
    const mesa = g.piezas.find((p) => p.conjunto !== undefined)!.conjunto!;
    const suyas = g.piezas.filter((p) => p.conjunto === mesa);
    const hacen = suyas.map((p) => ({ tipo: p.tipo, hace: hace(g, p.uid, mesa) }));
    expect(hacen.filter((x) => x.hace === 'base').map((x) => def(x.tipo)!.categoria)).toEqual(['estructura']);
    expect(hacen.filter((x) => def(x.tipo)!.acople).every((x) => x.hace === 'mueve')).toBe(true);
  });
});

describe('llevar el mecanismo', () => {
  it('jalar el pistón mueve biela y cigüeñal y se queda en sus topes: 50 mm de carrera', () => {
    const g = motorAMano({ angulo: 40 });
    const s = sesionPara(g, def, UIDS.piston, null);
    const antes = JSON.stringify(g);
    const p0 = donde(s, UIDS.piston);
    expect(s.agarrar(UIDS.piston, p0)).toBe(true);
    s.llevar(haciaPunto([p0[0], p0[1] - 0.01, p0[2]]));
    expect(donde(s, UIDS.piston)[1]).toBeCloseTo(p0[1] - 0.01, 4);
    expect([...s.poses.keys()].sort()).toEqual([UIDS.biela, UIDS.ciguenal, UIDS.piston].sort());
    while (!s.medirMas(100)) continue;
    s.llevar(haciaPunto([p0[0], p0[1] - 0.5, p0[2]]));
    expect(s.texto(UIDS.piston)).toBe('Pistón · bajó 50 de 50 mm');
    s.llevar(haciaPunto([p0[0], p0[1] + 0.5, p0[2]]));
    expect(s.texto(UIDS.piston)).toBe('Pistón · bajó 0 de 50 mm');
    // Pasa la punta y vuelve a bajar: no se traba.
    s.llevar(haciaPunto([p0[0], p0[1] - 0.02, p0[2]]));
    expect(donde(s, UIDS.piston)[1]).toBeCloseTo(p0[1] - 0.02, 4);
    s.volver();
    expect(s.movido).toBe(false);
    expect(JSON.stringify(g)).toBe(antes);
  });

  it('el cigüeñal sigue al dedo en círculo y dice sus grados; por el eje, también', () => {
    const g = conVolante(motorAMano());
    const s = sesionPara(g, def, UIDS.ciguenal, null);
    const c = donde(s, UIDS.ciguenal);
    s.agarrar(UIDS.ciguenal, [c[0], c[1], c[2]]);
    for (let i = 0; i <= 30; i++) {
      const a = (i * Math.PI) / 60;
      s.llevar(haciaPunto([c[0], c[1] + 0.1 * Math.cos(a), c[2] + 0.1 * Math.sin(a)], [3, c[1], c[2]]));
    }
    expect(s.texto(UIDS.ciguenal)).toBe('Cigüeñal · 90°');
    expect(s.poses.has(UIDS.volante)).toBe(true);
  });

  it('una vuelta termina donde empezó; las flechas giran 5°', () => {
    const g = motorAMano({ angulo: 40 });
    const s = sesionPara(g, def, UIDS.piston, null);
    expect(s.paso(UIDS.piston, 1)).toBe(true);
    const p = donde(s, UIDS.piston);
    expect(s.darVuelta(UIDS.piston)).toBe(true);
    let lejos = 0;
    let n = 0;
    while (s.avanzar(1 / 30) && n++ < 1000) lejos = Math.max(lejos, Math.abs(donde(s, UIDS.piston)[1] - p[1]));
    expect(n).toBeLessThan(200);
    expect(lejos).toBeGreaterThan(0.02);
    expect(donde(s, UIDS.piston)[1]).toBeCloseTo(p[1], 5);
    expect(s.paso(UIDS.piston, -1)).toBe(true);
    s.agarrar(UIDS.ciguenal, donde(s, UIDS.ciguenal));
    expect(s.texto(UIDS.ciguenal)).toBe('Cigüeñal · 0°');
  });

  it('cada cuadro de jalar, con 100 piezas, tarda 8 ms o menos (p90)', () => {
    const m = motorAMano({ angulo: 40 });
    const mas = Array.from({ length: 100 - m.piezas.length }, (_, i) => pieza(`x${i}`, 'bloque', [-1.5 - 0.5 * (i % 10), 0.25 + 0.5 * Math.floor(i / 10), 0]));
    const unidas = mas.slice(1).map((p, i) => ({ uid: `ux${i}`, tipo: 'fija' as const, a: { pieza: mas[i]!.uid, punto: 'x+' }, b: { pieza: p.uid, punto: 'x-' } }));
    const g = { ...m, piezas: [...m.piezas, ...mas], uniones: [...m.uniones, ...unidas, { uid: 'uz', tipo: 'fija' as const, a: { pieza: UIDS.chasis, punto: 'x-' }, b: { pieza: 'x0', punto: 'x+' } }] };
    const t0 = performance.now();
    const s = sesionPara(g, def, UIDS.piston, null);
    s.mueve(UIDS.piston);
    const p0 = donde(s, UIDS.piston);
    s.agarrar(UIDS.piston, p0);
    const t1 = performance.now();
    while (!s.medirMas(1000)) continue;
    const t2 = performance.now();
    const ms: number[] = [];
    for (let i = 0; i < 300; i++) {
      const r = haciaPunto([p0[0], p0[1] + 0.05 * Math.sin(i / 9), p0[2] + 0.02]);
      const t = performance.now();
      s.llevar(r);
      ms.push(performance.now() - t);
    }
    ms.sort((a, b) => a - b);
    expect(ms[270]!).toBeLessThan(8);
  });
});

describe('deslizar una pieza suelta con relaciones', () => {
  const g0 = grafo([pieza('a', 'bloque', [0, 0.25, 0], escalado([4, 1, 4])), pieza('s', 'bloque', [0, 0.75, 0])]);
  const cara = crearRelacion(g0, def, 'rel1', 'coincidente', ref(g0, 's', 'cara', [0, -1, 0]).ref, ref(g0, 'a', 'cara', [0, 1, 0]).ref);
  const g = { ...g0, relaciones: cara.ok ? [cara.relacion] : [] };

  it('corre por la cara y no se despega; apagada la relación, se separa como siempre', () => {
    expect(cara.ok).toBe(true);
    expect(hace(g, 's')).toBe('desliza');
    const r = deslizar(g, def, 's', [0.3, 0.4, 0.1])!;
    const p = r.movido.poses!.get('s')!.posicion;
    [0.3, 0.75, 0.1].forEach((x, i) => expect(p[i]).toBeCloseTo(x, 3));
    const apagada = { ...g, relaciones: g.relaciones.map((x) => ({ ...x, apagada: true as const })) };
    expect(puedeDeslizar(apagada, def, 's')).toBe(false);
    expect(hace(apagada, 's')).toBe('separa');
  });
});
