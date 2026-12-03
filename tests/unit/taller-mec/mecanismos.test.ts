// BL-T4-TALLER (d): los dos lados de un actuador, los grupos usados y la pose de reposo que dibuja el taller.
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { actuadoresDelGrupo, gruposUsados, ladosDeActuador, mueveAlgo, posesDeReposo, transformacionDeActuador } from '../../../src/vehiculo/mecanismos';
import { def, puerta, puertaCon } from './ayudas';

const donde = (m: import('three').Matrix4, p: [number, number, number]) => new Vector3(...p).applyMatrix4(m);

describe('ladosDeActuador', () => {
  it('la puerta cuelga de la salida y el carro se queda con la base', () => {
    const l = ladosDeActuador(puerta(), def, 'a1');
    expect([...l.movil]).toEqual(['b7']);
    expect(l.base.has('b6')).toBe(true);
    expect(l.base.has('b7')).toBe(false);
    expect(l.cerrado).toBe(false);
    expect(mueveAlgo(l)).toBe(true);
  });

  it('una pieza que no es actuador, o un uid que no existe, no mueve nada', () => {
    for (const uid of ['b7', 'no-existe']) {
      const l = ladosDeActuador(puerta(), def, uid);
      expect(l.movil.size + l.base.size).toBe(0);
      expect(mueveAlgo(l)).toBe(false);
    }
  });

  it('con un anillo (la puerta unida también al carro) el actuador queda rígido y no mueve nada', () => {
    const g = puerta();
    g.uniones.push({ uid: 'u99', a: { pieza: 'b7', punto: 'x+' }, b: { pieza: 'b6', punto: 'x-' }, tipo: 'fija' } as never);
    const l = ladosDeActuador(g, def, 'a1');
    expect(l.cerrado).toBe(true);
    expect(mueveAlgo(l)).toBe(false);
    expect(posesDeReposo(puertaConAnillo(g), def).size).toBe(0);
  });
});

function puertaConAnillo(g: ReturnType<typeof puerta>) {
  g.piezas.find((p) => p.uid === 'a1')!.actuador = { grupo: 1, modo: 'alternar', reposo: 45, activo: 90 };
  return g;
}

describe('grupos', () => {
  it('gruposUsados lista cada grupo una vez, de menor a mayor, y se ignoran los actuadores sin grupo', () => {
    expect(gruposUsados(puerta(), def)).toEqual([1]);
    expect(gruposUsados(puertaCon({ grupo: null }), def)).toEqual([]);
    const g = puertaCon({ grupo: 7 });
    expect(gruposUsados(g, def)).toEqual([7]);
    expect(actuadoresDelGrupo(g, def, 7).map((p) => p.uid)).toEqual(['a1']);
    expect(actuadoresDelGrupo(g, def, 1)).toEqual([]);
  });
});

describe('posesDeReposo (la puerta se ve en su reposo en el taller)', () => {
  it('con reposo en 0° nada se mueve', () => {
    expect(posesDeReposo(puerta(), def).size).toBe(0);
  });

  it('con reposo en 45° la puerta gira alrededor del pasador y el carro no se mueve', () => {
    const poses = posesDeReposo(puertaCon({ reposo: 45 }), def);
    expect([...poses.keys()]).toEqual(['b7']);
    const centroPasador = [-0.25, 0.625, -0.5] as const;
    const antes = new Vector3(-0.25, 1, -0.5);
    const despues = donde(poses.get('b7')!, [antes.x, antes.y, antes.z]);
    // El radio al pasador se conserva y el pasador (eje X) no se mueve.
    expect(despues.distanceTo(new Vector3(...centroPasador))).toBeCloseTo(antes.distanceTo(new Vector3(...centroPasador)), 6);
    expect(despues.x).toBeCloseTo(-0.25, 6);
    expect(despues.y).toBeCloseTo(0.625 + 0.375 * Math.cos(Math.PI / 4), 6);
    expect(donde(poses.get('b7')!, [...centroPasador])).toEqual(new Vector3(...centroPasador));
  });

  it('un valor por actuador distinto (el de la prueba) manda sobre el reposo', () => {
    const poses = posesDeReposo(puertaCon({ reposo: 45 }), def, () => 90);
    const despues = donde(poses.get('b7')!, [-0.25, 1, -0.5]);
    expect(despues.y).toBeCloseTo(0.625, 6);
    expect(despues.z).toBeCloseTo(-0.5 + 0.375, 6);
  });

  it('transformacionDeActuador: el pistón desplaza a lo largo de su eje local Y, girado con la pieza', () => {
    const p = { uid: 'p1', tipo: 'piston', posicion: [0, 0, 0] as [number, number, number], rotacion: [0, 0, 90] as [number, number, number], enGrilla: true };
    const v = donde(transformacionDeActuador(p, 'piston', 0.5), [0, 0, 0]);
    expect(v.length()).toBeCloseTo(0.5, 6);
    expect(Math.abs(v.y)).toBeLessThan(1e-6);
  });
});
