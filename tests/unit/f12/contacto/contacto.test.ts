// F12 · contacto-materiales (D-107): fricción y rebote por material con Rapier sin pantalla, y la regla del contrato al combinar dos superficies.
import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import type { DefinicionPieza } from '../../../../src/contratos/catalogo';
import { REGLA_FRICCION, REGLA_REBOTE } from '../../../../src/contratos/catalogo';
import { material, superficieMundo } from '../../../../src/catalogo/materiales';
import {
  AGARRE_SIN_STAT,
  aplicarContacto,
  contactoDeElemento,
  contactoDePieza,
  contactoEntre,
  reglaRapier,
} from '../../../../src/fisica/contacto';
import { iniciarRapier } from '../../../../src/fisica/simulacion';
import { alturaDeRebote, G, recorridoHastaFrenar } from './ayudas';

type DefContacto = Pick<DefinicionPieza, 'categoria' | 'stats' | 'material'>;
const bloque = (m?: DefinicionPieza['material'], agarre?: number): DefContacto => ({
  categoria: 'estructura',
  stats: agarre === undefined ? [] : [{ clave: 'agarre', nombre: 'Agarre', valor: agarre, unidad: 'μ' } as DefinicionPieza['stats'][number]],
  ...(m ? { material: m } : {}),
});
const elemento = (id: 'goma' | 'hielo') => contactoDeElemento(superficieMundo(id));

beforeAll(async () => {
  await iniciarRapier();
});

describe('contactoDePieza y contactoDeElemento (puras)', () => {
  it('una pieza con material toma la fricción y el rebote de su material y las reglas del contrato', () => {
    const c = contactoDePieza(bloque('acero'));
    expect(c.friccion).toBe(material('acero')!.friccion);
    expect(c.rebote).toBe(material('acero')!.rebote);
    expect(c.sinCifra).toEqual({ friccion: false, rebote: false });
    expect(c.reglaFriccion).toBe(REGLA_FRICCION);
    expect(c.reglaRebote).toBe(REGLA_REBOTE);
  });

  it('el material elegido manda sobre el de la definición', () => {
    expect(contactoDePieza(bloque('acero'), 'madera').friccion).toBe(material('madera')!.friccion);
  });

  it('sin material: la fricción de hoy (el agarre) y rebote 0, con sinCifra para el panel', () => {
    expect(contactoDePieza(bloque(undefined, 0.9))).toMatchObject({ friccion: 0.9, rebote: 0, sinCifra: { friccion: true, rebote: true } });
    expect(contactoDePieza(bloque())).toMatchObject({ friccion: AGARRE_SIN_STAT, rebote: 0, sinCifra: { friccion: true, rebote: true } });
  });

  it('las ruedas siguen con su agarre y rebote 0 aunque tengan material', () => {
    const r = contactoDePieza({ categoria: 'rueda', stats: bloque(undefined, 1.1).stats, material: 'acero' });
    expect(r).toMatchObject({ friccion: 1.1, rebote: 0, origen: 'rueda' });
  });

  it('un elemento del mundo usa su fricción en 0–2 y su rebote en 0–1; sin rebote, 0 con sinCifra', () => {
    expect(contactoDeElemento({ friccion: 1.5 })).toMatchObject({ friccion: 1.5, rebote: 0, sinCifra: { friccion: false, rebote: true } });
    expect(contactoDeElemento({ friccion: 3, rebote: 2 })).toMatchObject({ friccion: 2, rebote: 1 });
  });

  it('las reglas de Rapier son Average para la fricción y Max para el rebote', () => {
    expect(reglaRapier(REGLA_FRICCION)).toBe(RAPIER.CoefficientCombineRule.Average);
    expect(reglaRapier(REGLA_REBOTE)).toBe(RAPIER.CoefficientCombineRule.Max);
  });

  it('aplicarContacto deja en el collider los coeficientes y las dos reglas', () => {
    const w = new RAPIER.World({ x: 0, y: -G, z: 0 });
    const col = w.createCollider(aplicarContacto(RAPIER.ColliderDesc.cuboid(1, 1, 1), contactoDePieza(bloque('madera'))));
    expect(col.friction()).toBeCloseTo(0.4, 5);
    expect(col.restitution()).toBeCloseTo(0.3, 5);
    expect(col.frictionCombineRule()).toBe(RAPIER.CoefficientCombineRule.Average);
    expect(col.restitutionCombineRule()).toBe(RAPIER.CoefficientCombineRule.Max);
    // También sobre un collider ya creado.
    aplicarContacto(col, elemento('hielo'));
    expect(col.friction()).toBeCloseTo(0.03, 5);
    w.free();
  });
});

describe('con Rapier sin pantalla', () => {
  it('un bloque de acero frena antes en una rampa de goma que en una de hielo', () => {
    const acero = contactoDePieza(bloque('acero'));
    const enGoma = recorridoHastaFrenar(acero, elemento('goma'), 10, 4);
    const enHielo = recorridoHastaFrenar(acero, elemento('hielo'), 10, 4);
    // Con el promedio: goma μ = 0,685 → frena a 4,9 m/s² en 10°, ≈ 1,6 m; hielo μ = 0,30 → 1,2 m/s², ≈ 6,7 m.
    expect(enGoma).toBeGreaterThan(1.2);
    expect(enGoma).toBeLessThan(2.1);
    expect(enHielo).toBeGreaterThan(5.5);
    expect(enHielo).toBeGreaterThan(2.5 * enGoma);
  });

  it('una pelota de goma rebota más alto que una de madera', () => {
    const suelo = contactoDeElemento({ friccion: 1 });
    const goma = alturaDeRebote(elemento('goma'), suelo);
    const madera = alturaDeRebote(contactoDePieza(bloque('madera')), suelo);
    // Desde 1 m, rebote e: sube e² m. Goma 0,75 → ≈ 0,56 m; madera 0,30 → ≈ 0,09 m.
    expect(goma).toBeGreaterThan(0.4);
    expect(goma).toBeLessThan(0.7);
    expect(madera).toBeLessThan(0.2);
    expect(goma).toBeGreaterThan(3 * madera);
  });

  it('con los dos materiales, la fricción es el promedio del contrato', () => {
    const acero = contactoDePieza(bloque('acero'));
    for (const id of ['goma', 'hielo'] as const) {
      const mu = contactoEntre(acero, elemento(id)).friccion;
      expect(mu).toBeCloseTo((acero.friccion + superficieMundo(id).friccion) / 2, 10);
      // En plano: recorre v² / (2 μ g).
      const d = recorridoHastaFrenar(acero, elemento(id), 0, 3);
      expect(d / ((3 * 3) / (2 * mu * G))).toBeGreaterThan(0.85);
      expect(d / ((3 * 3) / (2 * mu * G))).toBeLessThan(1.15);
    }
  });

  it('con los dos materiales, el rebote es el mayor (contrato), sea cual sea el que lo trae', () => {
    const goma = elemento('goma');
    const sinRebote = contactoDeElemento({ friccion: 1 });
    expect(contactoEntre(goma, sinRebote).rebote).toBe(0.75);
    const pelotaGoma = alturaDeRebote(goma, sinRebote);
    const sueloGoma = alturaDeRebote(sinRebote, goma);
    expect(Math.abs(pelotaGoma - sueloGoma)).toBeLessThan(0.05);
  });

  it('un collider de hoy (sin reglas) contra uno de F12 rebota con Max: Rapier toma la regla mayor', () => {
    const w = new RAPIER.World({ x: 0, y: -G, z: 0 });
    w.timestep = 1 / 120;
    const suelo = w.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.2, 0));
    w.createCollider(RAPIER.ColliderDesc.cuboid(20, 0.2, 20).setFriction(1), suelo); // como arma hoy simulacion.ts el mundo
    const b = w.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, 1.1, 0).setCcdEnabled(true));
    w.createCollider(aplicarContacto(RAPIER.ColliderDesc.ball(0.1), elemento('goma')), b);
    let max = 0;
    let subio = false;
    for (let i = 0; i < 480; i++) {
      w.step();
      if (b.linvel().y > 0.05) subio = true;
      if (subio) max = Math.max(max, b.translation().y - 0.1);
    }
    expect(max).toBeGreaterThan(0.4); // con Average sería e = 0,375 → 0,14 m
    w.free();
  });
});
