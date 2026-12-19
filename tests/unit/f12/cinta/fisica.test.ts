// F12 (BL-T12-CINTA, D-96/D-106): la física de la cinta más allá de la medida: el impulso puro, lo que no hace (costados, sin nada encima, sin ?f12),
// el elemento `cinta` del mundo y la cinta montada en un cuerpo que se mueve (pieza del vehículo).
import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import { CintasFisica, crearCintaDeElemento, friccionDelPar, girar, impulsoDeCinta, textoVelocidadCinta, velocidadDeCinta } from '../../../../src/fisica/cinta';
import { PASO_FISICA_S } from '../../../../src/fisica/constantes';
import { PIEZA_CINTA } from '../../../../src/catalogo';
import type { ElementoMundo } from '../../../../src/contratos/mundo';

beforeAll(async () => {
  await RAPIER.init();
});

describe('cuentas puras', () => {
  it('impulsoDeCinta: contra la diferencia, acotado por μ·N y por m·|Δv|; cero sin contacto, sin masa o sin diferencia', () => {
    expect(impulsoDeCinta([0, 0, -1], 10, 0.5, 1)).toEqual([0, 0, 0.5]);
    expect(impulsoDeCinta([0, 0, -0.01], 10, 0.5, 1)[2]).toBeCloseTo(0.1, 12);
    expect(impulsoDeCinta([0.3, 0, 0.4], 1, 1, 100)).toEqual([-0.3, 0, -0.4]);
    expect(impulsoDeCinta([0, 0, -1], 10, 0.5, 0)).toEqual([0, 0, 0]);
    expect(impulsoDeCinta([0, 0, -1], 0, 0.5, 1)).toEqual([0, 0, 0]);
    expect(impulsoDeCinta([0, 0, 0], 10, 0.5, 1)).toEqual([0, 0, 0]);
    expect(impulsoDeCinta([0, 0, -1], 10, Number.NaN, 1)).toEqual([0, 0, 0]);
  });
  it('friccionDelPar: promedio de lona y cuerpo (D-107), lo no numérico cuenta 0', () => {
    expect(friccionDelPar(0.5, 0.5)).toBe(0.5);
    expect(friccionDelPar(0.8, 0.4)).toBeCloseTo(0.6, 12);
    expect(friccionDelPar(Number.NaN, 0.4)).toBeCloseTo(0.2, 12);
  });
  it('girar: un cuarto de vuelta en Y lleva +Z a +X', () => {
    const s = Math.SQRT1_2;
    const v = girar({ x: 0, y: 0, z: 1 }, { x: 0, y: s, z: 0, w: s });
    expect(v.x).toBeCloseTo(1, 6);
    expect(v.z).toBeCloseTo(0, 6);
  });
  it('velocidadDeCinta: la propia acotada al rango, la de la definición si no trae, «—» con motivo si no es número o no es cinta', () => {
    expect(velocidadDeCinta({ cinta: { velocidadMs: -1.5 } }, PIEZA_CINTA)).toEqual({ ok: true, velocidadMs: -1.5 });
    expect(velocidadDeCinta({ cinta: { velocidadMs: 9 } }, PIEZA_CINTA)).toEqual({ ok: true, velocidadMs: 3 });
    expect(velocidadDeCinta({}, PIEZA_CINTA)).toEqual({ ok: true, velocidadMs: 1 });
    expect(velocidadDeCinta({ cinta: { velocidadMs: Number.NaN } }, PIEZA_CINTA)).toEqual({ ok: false, motivo: 'la velocidad de la cinta no es un número' });
    expect(velocidadDeCinta({}, { })).toEqual({ ok: false, motivo: 'la pieza no es una cinta' });
  });
  it('textoVelocidadCinta: con unidad y sentido, «—» con motivo, nunca 0 sin explicar', () => {
    expect(textoVelocidadCinta({ ok: true, velocidadMs: 1 })).toBe('1,0 m/s ▸');
    expect(textoVelocidadCinta({ ok: true, velocidadMs: -1 })).toBe('−1,0 m/s ◂ (atrás)');
    expect(textoVelocidadCinta({ ok: true, velocidadMs: 0 })).toBe('0,0 m/s (quieta)');
    expect(textoVelocidadCinta({ ok: false, motivo: 'la pieza no es una cinta' })).toBe('— (la pieza no es una cinta)');
  });
});

/** Un mundo con suelo fijo a y = 0 y una caja de 0,4 m. */
function mundoCon(): { mundo: RAPIER.World; cintas: CintasFisica } {
  const mundo = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  mundo.timestep = PASO_FISICA_S;
  return { mundo, cintas: new CintasFisica(mundo) };
}
function correr(mundo: RAPIER.World, cintas: CintasFisica | null, s: number): void {
  for (let i = 0; i < Math.round(s / PASO_FISICA_S); i++) (cintas?.antesDelPaso(), mundo.step());
}
function caja(mundo: RAPIER.World, p: [number, number, number], masaKg = 10, mu = 0.5): RAPIER.RigidBody {
  const b = mundo.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(...p));
  mundo.createCollider(RAPIER.ColliderDesc.cuboid(0.2, 0.2, 0.2).setMass(masaKg).setFriction(mu), b);
  return b;
}

describe('en el mundo de Rapier', () => {
  it('sin ?f12 (no se crea CintasFisica) la caja se queda quieta sobre la cinta: pesa y choca como una pieza más', () => {
    const { mundo } = mundoCon();
    const b = mundo.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, 0.1, 0));
    mundo.createCollider(RAPIER.ColliderDesc.cuboid(0.5, 0.1, 2).setFriction(0.5), b);
    const c = caja(mundo, [0, 0.4, 0]);
    correr(mundo, null, 1);
    expect(Math.abs(c.translation().z)).toBeLessThan(0.001);
    mundo.free();
  });

  it('lo que toca un costado no corre; sin nada encima no hace nada y no lee nada', () => {
    const { mundo, cintas } = mundoCon();
    mundo.createCollider(RAPIER.ColliderDesc.cuboid(10, 0.05, 10).setTranslation(0, -0.05, 0).setFriction(0.5));
    const b = mundo.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, 0.5, 0));
    const col = mundo.createCollider(RAPIER.ColliderDesc.cuboid(0.25, 0.5, 2), b);
    cintas.agregar('c', col, 1, 0.5);
    correr(mundo, cintas, 0.5);
    expect(cintas.lecturas()[0]!.llevados).toEqual([]);
    // Una caja apoyada en el suelo y pegada al costado (+X) de la cinta: la toca, pero no por arriba.
    const c = caja(mundo, [0.45, 0.2, 0]);
    correr(mundo, cintas, 1);
    expect(Math.abs(c.linvel().z)).toBeLessThan(0.01);
    expect(Math.abs(c.translation().z)).toBeLessThan(0.01);
    mundo.free();
  });

  it('la caja se lee en la placa: va a la velocidad de la lona y no patina una vez que llegó', () => {
    const { mundo, cintas } = mundoCon();
    const b = mundo.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, 0.1, 0));
    cintas.agregar('c', mundo.createCollider(RAPIER.ColliderDesc.cuboid(0.5, 0.1, 2), b), 1, 0.5);
    const c = caja(mundo, [0, 0.4, -1.5]);
    correr(mundo, cintas, 1);
    const l = cintas.lecturas()[0]!.llevados;
    expect(l).toHaveLength(1);
    expect(l[0]!.velocidadMs).toBeCloseTo(1, 2);
    expect(l[0]!.patina).toBe(false);
    cintas.cambiarVelocidad('c', -0.5);
    correr(mundo, cintas, 1);
    expect(c.linvel().z).toBeCloseTo(-0.5, 2);
    cintas.quitar('c');
    expect(cintas.cantidad).toBe(0);
    mundo.free();
  });

  it('con poca fricción la caja patina: acelera a μ·g y la placa lo dice', () => {
    const { mundo, cintas } = mundoCon();
    const b = mundo.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, 0.1, 0));
    cintas.agregar('c', mundo.createCollider(RAPIER.ColliderDesc.cuboid(0.5, 0.1, 2), b), 1, 0.05);
    const c = caja(mundo, [0, 0.4, -1.5], 10, 0.05);
    correr(mundo, cintas, 0.5);
    // μ 0,05 · 9,81 m/s² · 0,5 s ≈ 0,245 m/s (un paso de más o de menos al empezar).
    expect(c.linvel().z).toBeGreaterThan(0.2);
    expect(c.linvel().z).toBeLessThan(0.26);
    expect(cintas.lecturas()[0]!.llevados[0]!.patina).toBe(true);
    mundo.free();
  });

  it('elemento `cinta` del mundo girado 90° en Y: lleva la caja hacia +X; uno mal armado o de otro tipo no se crea', () => {
    const { mundo, cintas } = mundoCon();
    const e: ElementoMundo = { id: 'cm', tipo: 'cinta', posicion: [0, 0.1, 0], medidas: [1, 0.2, 4], rotacion: [0, 90, 0], friccion: 0.5, cinta: { velocidadMs: 1 } };
    const r = crearCintaDeElemento(mundo, cintas, e);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.collider.friction()).toBe(0);
    const c = caja(mundo, [-1.5, 0.4, 0]);
    correr(mundo, cintas, 1);
    expect(c.linvel().x).toBeCloseTo(1, 2);
    expect(Math.abs(c.translation().z)).toBeLessThan(0.01);
    expect(crearCintaDeElemento(mundo, cintas, { ...e, id: 'x', cinta: undefined })).toEqual({ ok: false, motivo: 'velocidad de la cinta no numérica' });
    expect(crearCintaDeElemento(mundo, cintas, { ...e, id: 'y', tipo: 'caja' }).ok).toBe(false);
    expect(cintas.cantidad).toBe(1);
    mundo.free();
  });

  it('cinta en un cuerpo que se mueve (pieza del vehículo): la caja va a la velocidad del cuerpo más la de la lona, y la lona empuja al cuerpo al revés', () => {
    const { mundo, cintas } = mundoCon();
    // Una plataforma cinemática que avanza a 2 m/s en +Z: la caja debe ir a 2 + 1 = 3 m/s.
    const plat = mundo.createRigidBody(RAPIER.RigidBodyDesc.kinematicVelocityBased().setTranslation(0, 0.1, 0).setLinvel(0, 0, 2));
    cintas.agregar('c', mundo.createCollider(RAPIER.ColliderDesc.cuboid(0.5, 0.1, 4), plat), 1, 0.5);
    const c = caja(mundo, [0, 0.4, -2]);
    c.setLinvel({ x: 0, y: 0, z: 2 }, true);
    correr(mundo, cintas, 1);
    expect(c.linvel().z).toBeCloseTo(3, 2);
    mundo.free();

    // Un carro dinámico sin fricción con el suelo y una caja encima: la cinta empuja la caja hacia +Z y el carro hacia −Z (se conserva el momento).
    const m2 = mundoCon();
    m2.mundo.createCollider(RAPIER.ColliderDesc.cuboid(20, 0.05, 20).setTranslation(0, -0.05, 0).setFriction(0));
    const carro = m2.mundo.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, 0.1, 0).lockRotations());
    m2.cintas.agregar('c', m2.mundo.createCollider(RAPIER.ColliderDesc.cuboid(0.5, 0.1, 2).setMass(40), carro), 1, 0.5);
    const c2 = caja(m2.mundo, [0, 0.4, -1], 10);
    correr(m2.mundo, m2.cintas, 1.5);
    const momento = carro.mass() * carro.linvel().z + c2.mass() * c2.linvel().z;
    expect(c2.linvel().z - carro.linvel().z).toBeCloseTo(1, 1);
    expect(carro.linvel().z).toBeLessThan(-0.1);
    expect(Math.abs(momento)).toBeLessThan(0.5);
    m2.mundo.free();
  });
});
