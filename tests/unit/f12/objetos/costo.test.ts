// F12 (BL-T12-OBJETOS): costo por paso con 0, 10 y 40 sueltos en un contenedor (cifra en Node; el iPad lo mide BL-F12-VIVO).
// Con COSTO_OBJETOS_SALIDA=<archivo> escribe las cifras en JSON para la entrega.
import { writeFileSync } from 'node:fs';
import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import type { ElementoMundo } from '../../../../src/contratos/mundo';
import { PASO_FISICA_S } from '../../../../src/fisica/constantes';
import { ObjetosMundo } from '../../../../src/fisica/objetos';

beforeAll(async () => {
  await RAPIER.init();
});

/** Un contenedor de 4 × 4 m con paredes de 1 m y N cajas sueltas de 0,4 m apiladas en una grilla que cae dentro. */
function contenedor(n: number): { w: RAPIER.World; o: ObjetosMundo } {
  const w = new RAPIER.World(new RAPIER.Vector3(0, -9.81, 0));
  w.timestep = PASO_FISICA_S;
  w.createCollider(RAPIER.ColliderDesc.cuboid(20, 0.5, 20).setTranslation(0, -0.5, 0));
  for (const [x, z, hx, hz] of [[2.1, 0, 0.1, 2.2], [-2.1, 0, 0.1, 2.2], [0, 2.1, 2.2, 0.1], [0, -2.1, 2.2, 0.1]] as const) {
    w.createCollider(RAPIER.ColliderDesc.cuboid(hx, 0.5, hz).setTranslation(x, 0.5, z));
  }
  const els: ElementoMundo[] = [];
  for (let i = 0; i < n; i++) {
    const x = (i % 5) * 0.7 - 1.4, z = (Math.floor(i / 5) % 5) * 0.7 - 1.4, y = 0.3 + Math.floor(i / 25) * 0.6;
    els.push({ id: `s${i}`, tipo: 'suelto', posicion: [x, y, z], medidas: [0.4, 0.4, 0.4], rotacion: [0, 15 * i, 0], friccion: 0.6, masaKg: 5 });
  }
  return { w, o: new ObjetosMundo(w, els, { limites: { radioM: 50, alturaMinM: -10 } }) };
}

const resumen = (t: number[]) => {
  const o = [...t].sort((a, b) => a - b);
  return { mediaMs: o.reduce((s, x) => s + x, 0) / o.length, p95Ms: o[Math.floor(o.length * 0.95)]! };
};

/** Ms por paso (`antesDelPaso` + `mundo.step()` + `despuesDelPaso`): el primer segundo (cayendo y chocando entre sí) y los 5 s siguientes (apoyados). */
function msPorPaso(n: number): { cayendo: ReturnType<typeof resumen>; apoyados: ReturnType<typeof resumen> } {
  const { w, o } = contenedor(n);
  const paso = () => { o.antesDelPaso(PASO_FISICA_S); w.step(); o.despuesDelPaso(); };
  const t: number[] = [];
  for (let i = 0; i < 360; i++) {
    const a = performance.now();
    paso();
    t.push(performance.now() - a);
  }
  return { cayendo: resumen(t.slice(0, 60)), apoyados: resumen(t.slice(60)) };
}

describe('costo por paso de los sueltos', () => {
  it('0, 10 y 40 sueltos en un contenedor: cabe en el paso de 16,7 ms con mucho margen', () => {
    const cifras = [0, 10, 40].map((n) => ({ sueltos: n, ...msPorPaso(n) }));
    const salida = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.COSTO_OBJETOS_SALIDA;
    if (salida) writeFileSync(salida, JSON.stringify(cifras, null, 2), 'utf8');
    // Cota holgada para el CI (máquinas lentas y compartidas): 40 sueltos por debajo de la mitad del paso fijo.
    expect(cifras[2]!.cayendo.mediaMs).toBeLessThan((PASO_FISICA_S * 1000) / 2);
    const { o } = contenedor(40);
    expect(o.enPrueba).toBe(40);
  });
});
