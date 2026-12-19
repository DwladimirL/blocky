// F13 · BL-T13-DANO: capacidad por unión, decisión por golpe y lo que cuelga de cada corte (D-111, D-116, D-118).
import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Uid, Vec3 } from '../../../src/contratos/comunes';
import { capacidadUnionBienFormada, danoDePruebaBienFormado, eventoGolpeBienFormado, resumenDanoBienFormado } from '../../../src/contratos/dano';
import { CATALOGO_EJEMPLO } from '../../../src/contratos/ejemplos/catalogo';
import type { GrafoVehiculo, PiezaColocada, Union } from '../../../src/contratos/vehiculo';
import { capacidadDeUnion, capacidadesDeUniones, FACTOR_UNION } from '../../../src/catalogo/capacidad-union';
import type { ContactoPieza } from '../../../src/fisica/dano';
import { DanoEnPrueba, fraccionAbolladura, juntarContactos, sumarAbolladura, TAU_CARGA_S } from '../../../src/fisica/dano';
import type { BuscarDef } from '../../../src/vehiculo/geometria';

const buscar: BuscarDef = (t) => CATALOGO_EJEMPLO.piezas.find((p) => p.id === t);
const DT = 1 / 60;
const bloque = (uid: Uid, x: number, material: PiezaColocada['material'], y = 0.25, z = 0): PiezaColocada => ({ uid, tipo: 'bloque', posicion: [x, y, z], rotacion: [0, 0, 0], enGrilla: true, material });
const fija = (uid: Uid, a: Uid, b: Uid, pa = 'x-', pb = 'x+'): Union => ({ uid, tipo: 'fija', a: { pieza: a, punto: pa }, b: { pieza: b, punto: pb } });

/** Núcleo de acero `n` en x = 0; `m1` de madera en x = 0,5 unido a él; `m2` de madera en x = 1 unido a `m1` (cuelga de él). */
function cadena(): GrafoVehiculo {
  return {
    nombre: 'cadena',
    piezas: [bloque('n', 0, 'acero'), bloque('m1', 0.5, 'madera'), bloque('m2', 1, 'madera')],
    uniones: [fija('u1', 'm1', 'n'), fija('u2', 'm2', 'm1')],
    cables: [],
    controles: [],
  };
}
const masas: Record<Uid, number> = { n: 980, m1: 75, m2: 75, m3: 75, r: 15 };
const masa = (uid: Uid) => masas[uid] ?? 1;
const local = (_p: Uid, x: Vec3): Vec3 => x;
const golpe = (pieza: Uid, fuerzaN: number, punto: Vec3 = [1, 0.25, 0]): ContactoPieza => ({ pieza, fuerzaN, punto });

// Madera 40 MPa × 0,25 m² (caras de 0,5 m apoyadas) × 0,012 = 120 000 N.
const CAP_MADERA = 0.25 * 40e6 * FACTOR_UNION.fija!;

describe('capacidad por unión', () => {
  it('sección común de dos caras apoyadas × material más débil × factor fija', () => {
    const g = cadena();
    const c = capacidadDeUnion(g.uniones[0]!, g, buscar);
    expect(c.origenSeccion).toBe('caras-en-contacto');
    expect(c.seccionComunM2).toBeCloseTo(0.25, 6);
    expect(c.materialMasDebil).toBe('madera');
    expect(c.capacidadN).toBeCloseTo(CAP_MADERA, 0);
    expect(capacidadUnionBienFormada(c).ok).toBe(true);
  });

  it('el material más fuerte en las dos sube la capacidad; media cara apoyada la baja a la mitad', () => {
    const g = cadena();
    g.piezas[1]!.material = 'acero';
    expect(capacidadDeUnion(g.uniones[0]!, g, buscar).capacidadN).toBeCloseTo(0.25 * 400e6 * 0.012, 0);
    const corrida = cadena();
    corrida.piezas[1]!.posicion = [0.5, 0.5, 0];
    const c = capacidadDeUnion(corrida.uniones[0]!, corrida, buscar);
    expect(c.seccionComunM2).toBeCloseTo(0.125, 6);
    expect(c.capacidadN).toBeCloseTo(CAP_MADERA / 2, 0);
  });

  it('una bisagra es la mitad de una fija; sin cara común usa la sección menor', () => {
    const g: GrafoVehiculo = {
      nombre: 'rueda',
      piezas: [bloque('n', 0, 'acero'), { uid: 'r', tipo: 'rueda', posicion: [0.9, 0.35, 0], rotacion: [0, 0, 0], enGrilla: true, material: 'aluminio' }],
      uniones: [{ uid: 'b', tipo: 'bisagra', a: { pieza: 'r', punto: 'eje' }, b: { pieza: 'n', punto: 'x+' } }],
      cables: [],
      controles: [],
    };
    const c = capacidadDeUnion(g.uniones[0]!, g, buscar);
    expect(c.origenSeccion).toBe('seccion-menor');
    expect(c.materialMasDebil).toBe('aluminio');
    // La menor: la cara del bloque, 0,25 m² (la de la rueda es su disco de 0,7 m, 0,385 m²).
    expect(c.capacidadN).toBeCloseTo(0.25 * 240e6 * FACTOR_UNION.bisagra!, 0);
    expect(FACTOR_UNION.bisagra! * 2).toBeCloseTo(FACTOR_UNION.fija!, 9);
  });

  it('sin material, un acople o una pieza que falta: «—» con motivo, nunca 0', () => {
    const g = cadena();
    g.piezas[1]!.material = undefined;
    const sin = capacidadDeUnion(g.uniones[0]!, g, buscar);
    expect(sin.capacidadN).toBeNull();
    expect(sin.motivo).toMatch(/no tiene material/);
    const acople = capacidadDeUnion({ ...cadena().uniones[0]!, tipo: 'engranaje' }, cadena(), buscar);
    expect(acople.capacidadN).toBeNull();
    const falta = capacidadDeUnion(fija('x', 'nadie', 'n'), cadena(), buscar);
    expect(falta.capacidadN).toBeNull();
    for (const c of [sin, acople, falta]) expect(capacidadUnionBienFormada(c).ok).toBe(true);
  });
});

describe('decisión por golpe (D-118)', () => {
  it('bajo la mitad de la capacidad, nada', () => {
    const d = new DanoEnPrueba(cadena(), buscar, { masaPiezaKg: masa });
    const r = d.paso([golpe('m1', 0.49 * CAP_MADERA)], local, DT);
    expect(r.golpes).toHaveLength(0);
    expect(d.estadoDe('m1').abolladura).toBe(0);
  });

  it('entre la mitad y la capacidad abolla, y más fuerte abolla más', () => {
    const d = new DanoEnPrueba(cadena(), buscar, { masaPiezaKg: masa });
    const r = d.paso([golpe('m2', 0.6 * CAP_MADERA)], local, DT);
    expect(r.cortes).toHaveLength(0);
    expect(r.golpes).toHaveLength(1);
    expect(eventoGolpeBienFormado(r.golpes[0]).ok).toBe(true);
    const a1 = d.estadoDe('m2').abolladura;
    expect(a1).toBeGreaterThan(0);
    expect(fraccionAbolladura(0.9, 0.5, 1)).toBeGreaterThan(fraccionAbolladura(0.6, 0.5, 1));
    expect(sumarAbolladura(0.5, 0.5)).toBeCloseTo(0.75, 9);
    expect(sumarAbolladura(0.9, 1)).toBe(1);
  });

  it('suelta solo al pasar la capacidad: 90 % no, 110 % sí (± 10 %)', () => {
    const casi = new DanoEnPrueba(cadena(), buscar, { masaPiezaKg: masa });
    expect(casi.paso([golpe('m1', 0.9 * CAP_MADERA)], local, DT).cortes).toHaveLength(0);
    expect(casi.sueltas()).toEqual([]);
    const pasa = new DanoEnPrueba(cadena(), buscar, { masaPiezaKg: masa });
    const r = pasa.paso([golpe('m1', 1.1 * CAP_MADERA)], local, DT);
    expect(r.cortes).toHaveLength(1);
    expect(r.cortes[0]!.uniones).toEqual(['u1']);
  });

  it('lo que cuelga se lista entero: cortar m1 del núcleo suelta m1 y m2', () => {
    const d = new DanoEnPrueba(cadena(), buscar, { masaPiezaKg: masa });
    const r = d.paso([golpe('m1', 1.1 * CAP_MADERA)], local, DT);
    expect(new Set(r.cortes[0]!.cuelga)).toEqual(new Set(['m1', 'm2']));
    expect(d.estadoDe('m2').suelta).toBe(true);
    expect(d.estadoDe('n').suelta).toBe(false);
    // Un golpe en una pieza ya suelta no corta nada más (su unión con m1 no lleva al núcleo).
    const otro = d.paso([golpe('m2', 5 * CAP_MADERA)], local, 2 * TAU_CARGA_S);
    expect(otro.cortes).toHaveLength(0);
    expect(d.estaRota('u2')).toBe(false);
  });

  it('cortar la pieza de la punta suelta solo esa', () => {
    const d = new DanoEnPrueba(cadena(), buscar, { masaPiezaKg: masa });
    const r = d.paso([golpe('m2', 1.1 * CAP_MADERA)], local, DT);
    expect(r.cortes[0]!.cuelga).toEqual(['m2']);
    expect(r.cortes[0]!.uniones).toEqual(['u2']);
  });

  it('junta varios golpes del mismo paso: dos de 60 % sueltan', () => {
    expect(juntarContactos([golpe('m2', 3, [0, 0, 0]), golpe('m2', 1, [4, 0, 0])]).get('m2')).toEqual({ fuerzaN: 4, punto: [1, 0, 0] });
    const d = new DanoEnPrueba(cadena(), buscar, { masaPiezaKg: masa });
    const r = d.paso([golpe('m2', 0.6 * CAP_MADERA), golpe('m2', 0.6 * CAP_MADERA)], local, DT);
    expect(r.cortes).toHaveLength(1);
  });

  it('uniones en paralelo hacia el núcleo suman su capacidad', () => {
    const g = cadena();
    // m3 apoyado sobre n y sobre m1 a la vez (arriba de los dos), unido a ambos.
    g.piezas.push(bloque('m3', 0.25, 'madera', 0.75));
    g.uniones.push(fija('u3', 'm3', 'n', 'y-', 'y+'), fija('u4', 'm3', 'm1', 'y-', 'y+'));
    const d = new DanoEnPrueba(g, buscar, { masaPiezaKg: masa });
    expect(new Set(d.unionesHaciaNucleo('m3'))).toEqual(new Set(['u3', 'u4']));
    const cap = (d.capacidad('u3') ?? 0) + (d.capacidad('u4') ?? 0);
    expect(d.paso([golpe('m3', 0.9 * cap)], local, DT).cortes).toHaveLength(0);
    const r = d.paso([golpe('m3', 1.1 * cap)], local, 2 * TAU_CARGA_S);
    expect(new Set(r.cortes[0]!.uniones)).toEqual(new Set(['u3', 'u4']));
  });

  it('el núcleo solo se abolla; una unión sin cifra en paralelo no se corta', () => {
    const d = new DanoEnPrueba(cadena(), buscar, { masaPiezaKg: masa });
    const r = d.paso([golpe('n', 1e9)], local, DT);
    expect(r.cortes).toHaveLength(0);
    expect(r.golpes[0]!.union).toBeNull();
    expect(d.estadoDe('n').abolladura).toBe(1);
    const g = cadena();
    g.piezas[0]!.material = undefined;
    const sinCifra = new DanoEnPrueba(g, buscar, { masaPiezaKg: masa });
    expect(sinCifra.paso([golpe('m1', 1e9)], local, DT).cortes).toHaveLength(0);
  });

  it('la carga sostenida y el par nunca cortan: una fuerza que sube despacio hasta 3 veces la capacidad no suelta nada', () => {
    const d = new DanoEnPrueba(cadena(), buscar, { masaPiezaKg: masa });
    let cortes = 0;
    let golpes = 0;
    for (let i = 0; i <= 600; i++) {
      const r = d.paso([golpe('m1', (3 * CAP_MADERA * i) / 600)], local, DT);
      cortes += r.cortes.length;
      golpes += r.golpes.length;
    }
    expect(cortes).toBe(0);
    expect(golpes).toBe(0);
    // Sin contactos (solo par del motor) no hay nada que juntar.
    expect(new DanoEnPrueba(cadena(), buscar, { masaPiezaKg: masa }).paso([], local, DT)).toEqual({ golpes: [], cortes: [] });
  });

  it('al final, DanoDePrueba y el resumen son datos válidos; el grafo no cambia (D-11)', () => {
    const g = cadena();
    const antes = JSON.stringify(g);
    const d = new DanoEnPrueba(g, buscar, { masaPiezaKg: masa });
    d.paso([golpe('m2', 0.7 * CAP_MADERA, [1.1, 0.3, 0])], (_p, x) => [x[0] - 1, x[1] - 0.25, x[2]], DT);
    d.paso([golpe('m1', 1.2 * CAP_MADERA)], local, 2 * TAU_CARGA_S);
    const dano = d.danoDePrueba();
    expect(danoDePruebaBienFormado(JSON.parse(JSON.stringify(dano))).ok).toBe(true);
    expect(dano.unionesRotas).toEqual(['u1']);
    expect(dano.abolladuras.find((a) => a.pieza === 'm2')!.punto[0]).toBeCloseTo(0.1, 6);
    const res = d.resumen();
    expect(resumenDanoBienFormado(res).ok).toBe(true);
    expect(res.lineas[0]).toMatchObject({ tipo: 'suelta', pieza: 'm1', union: 'u1' });
    expect(res.lineas[0]!.motivo).toMatch(/Golpe de 144 000 N contra 120 000 N/);
    expect(JSON.stringify(g)).toBe(antes);
  });

  it('una unión que ya venía rota no sostiene ni vuelve en DanoDePrueba', () => {
    const g = cadena();
    g.uniones[1]!.rota = true;
    const d = new DanoEnPrueba(g, buscar, { masaPiezaKg: masa });
    expect(d.sueltas()).toEqual(['m2']);
    expect(d.danoDePrueba().unionesRotas).toEqual([]);
  });

  it('capacidadesDeUniones da una por unión y elige el núcleo por masa del catálogo si no se pasa', () => {
    const g = cadena();
    expect(capacidadesDeUniones(g, buscar).size).toBe(2);
    expect(new DanoEnPrueba(g, buscar).nucleo).not.toBeNull();
  });
});

describe('Rapier 0.21: la fuerza de contacto de un collider dentro de un cuerpo compuesto es la de esa pieza', () => {
  beforeAll(async () => {
    await RAPIER.init();
  });

  it('un evento por par de colliders; en reposo, la suma por pieza da el peso y cada pieza el suyo', () => {
    const w = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    w.timestep = DT;
    const q = new RAPIER.EventQueue(true);
    w.createCollider(RAPIER.ColliderDesc.cuboid(50, 0.5, 50).setTranslation(0, -0.5, 0));
    const cuerpo = w.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, 0.25, 0).setCanSleep(false));
    // Dos piezas apoyadas (100 y 300 kg) y una arriba de la de 300 kg que no toca el suelo.
    const ev = RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS;
    const a = w.createCollider(RAPIER.ColliderDesc.cuboid(0.25, 0.25, 0.25).setTranslation(-0.5, 0, 0).setMass(100).setActiveEvents(ev), cuerpo);
    const b = w.createCollider(RAPIER.ColliderDesc.cuboid(0.25, 0.25, 0.25).setTranslation(0.5, 0, 0).setMass(300).setActiveEvents(ev), cuerpo);
    const c = w.createCollider(RAPIER.ColliderDesc.cuboid(0.25, 0.25, 0.25).setTranslation(0.5, 0.5, 0).setMass(50).setActiveEvents(ev), cuerpo);
    let fa = 0;
    let fb = 0;
    let fc = 0;
    for (let i = 0; i < 120; i++) {
      fa = fb = fc = 0;
      w.step(q);
      q.drainContactForceEvents((e) => {
        const h = [e.collider1(), e.collider2()];
        if (h.includes(a.handle)) fa += e.totalForceMagnitude();
        if (h.includes(b.handle)) fb += e.totalForceMagnitude();
        if (h.includes(c.handle)) fc += e.totalForceMagnitude();
      });
    }
    // Un solo cuerpo rígido: el reparto entre las piezas apoyadas sigue el centro de masa, no la masa de cada una. La suma es el peso.
    expect(Math.abs(fa + fb - 450 * 9.81) / (450 * 9.81)).toBeLessThan(0.01);
    expect(fa).toBeGreaterThan(0);
    expect(fb).toBeGreaterThan(fa);
    // La que no toca nada no recibe eventos: los colliders del mismo cuerpo no chocan entre sí.
    expect(fc).toBe(0);
    w.free();
  });
});
