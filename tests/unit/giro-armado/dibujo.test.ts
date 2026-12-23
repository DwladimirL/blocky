// D-150 y D-155 en el dibujo, con la escena de verdad sin GPU: cada pieza del motor sale donde dice su ángulo, las que van juntas son una sola malla con sus colores, y lo
// que se ve distinto o se suelta se dibuja aparte.
import { Color, Quaternion, Vector3, type BufferGeometry, type Mesh, type MeshToonMaterial } from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { Uid, Vec3 } from '../../../src/contratos/comunes';
import { accionesVacias } from '../../../src/contratos/entrada';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { iniciarRapier } from '../../../src/fisica/simulacion';
import { cinematicasDeMotores, posesDePartes } from '../../../src/manejo/motor-armado';
import { SesionPrueba } from '../../../src/manejo/prueba';
import { ReproductorRepeticion } from '../../../src/manejo/repeticion/reproductor';
import { SUELO_CON_RAMPA } from '../../../src/mundo/escenarios';
import { Escena } from '../../../src/render/escena';
import { conMotor, carroSinMotor, PASO_S } from '../hoja-armado/ayudas';
import { conVolante, motorAMano } from '../motor-chico/ayudas';
import { carroChico, carroGrande, chicoEnLinea, costoDeDibujo, def, golpear, interior, lienzoFalso, puntoDibujado } from './ayudas';

vi.mock('three', async (original) => {
  const { RendererFalso } = await import('./renderer-falso');
  return { ...(await original<typeof import('three')>()), WebGLRenderer: RendererFalso };
});

beforeAll(async () => {
  await iniciarRapier();
});

function probar(g: GrafoVehiculo): { s: SesionPrueba; e: Escena } {
  const e = new Escena(lienzoFalso());
  const s = new SesionPrueba(g, def, SUELO_CON_RAMPA, e, () => {}, { f12: true, f13: true });
  const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
  a.ejes.acelerar = 1;
  s.fijarAcciones(a);
  return { s, e };
}
const avanzar = (s: SesionPrueba, pasos: number) => {
  for (let i = 0; i < pasos; i++) {
    s.avanzar(PASO_S);
    s.dibujar(1, PASO_S);
  }
};
const juntas = (e: Escena): Mesh[] => {
  const r: Mesh[] = [];
  interior(e).grupoManejo.traverse((o) => o.name === 'motor-armado' && r.push(o as Mesh));
  return r;
};
/** Los triángulos que de verdad se dibujan (los de una pieza que salió de la malla quedan en un punto). */
const triangulos = (g: BufferGeometry): number => {
  const i = g.index!.array;
  let n = 0;
  for (let k = 0; k < i.length; k += 3) if (i[k] !== i[k + 1]) n++;
  return n;
};

describe('dónde queda cada pieza', () => {
  it.each([
    ['un cilindro con volante', () => carroChico(conVolante(motorAMano()))],
    ['cuatro cilindros', () => conMotor(carroSinMotor(), chicoEnLinea(4, 180))],
  ] as const)('%s: donde la fórmula dice, y lo demás no se mueve de su cuerpo', (_n, hacer) => {
    const g = hacer();
    const { s, e } = probar(g);
    const c = cinematicasDeMotores(g, def)[0]!;
    for (let k = 0; k < 12; k++) {
      avanzar(s, 10);
      const poses = posesDePartes(c, s.sim.anguloArmado(c.uid, 1));
      for (const p of g.piezas.filter((x) => x.uid.startsWith('a'))) {
        const i = c.partes.findIndex((x) => x.piezas.includes(p.uid));
        for (const d of [[0, 0, 0], [0.05, 0.02, -0.03]] as Vec3[]) {
          const armado = p.posicion.map((x, j) => x + d[j]!) as Vec3;
          const v = new Vector3(...armado);
          if (i >= 0) v.applyQuaternion(poses[i]!.giro).add(poses[i]!.posicion);
          const cuerpo = s.sim.poseInterpolada(s.sim.cuerpoDe(p.uid)!, 1)!;
          v.applyQuaternion(cuerpo.rotacion).add(cuerpo.posicion);
          expect(puntoDibujado(e, g, p.uid, armado).distanceTo(v), `${p.uid} en la vuelta ${k}`).toBeLessThan(1e-4);
        }
      }
    }
    s.salir();
  });
});

describe('las mallas juntas', () => {
  it('llevan cada triángulo de sus piezas, en su sitio y con su color', () => {
    const { s, e } = probar(carroChico());
    avanzar(s, 30);
    e.dibujar();
    const { piezasManejo } = interior(e);
    // El cigüeñal, la biela, el pistón y lo quieto.
    expect(juntas(e)).toHaveLength(4);
    const colores = new Set(juntas(e).flatMap((m) => {
      const c = m.geometry.getAttribute('color');
      return Array.from({ length: c.count }, (_, i) => new Color().fromBufferAttribute(c, i).getHexString());
    }));
    let suma = 0;
    for (const [uid, { malla }] of piezasManejo) {
      // Las ruedas giran por su cuenta.
      if (/^r\d$/.test(uid)) continue;
      expect(malla.layers.mask).toBe(2);
      malla.traverse((o) => {
        const m = o as Mesh;
        if (!m.isMesh) return;
        suma += (m.geometry.index?.count ?? m.geometry.getAttribute('position').count) / 3;
      });
      const mat = malla.material as MeshToonMaterial;
      if (!mat.vertexColors) expect(colores).toContain(mat.color.getHexString());
    }
    expect(juntas(e).reduce((n, m) => n + m.geometry.index!.count / 3, 0)).toBe(suma);
    // El pistón: el centro de su malla junta es el de su malla, en el mundo.
    const suya = piezasManejo.get('ap1')!.malla;
    const deJunta = juntas(e).find((m) => m.parent === suya.parent)!;
    deJunta.geometry.computeBoundingBox();
    suya.geometry.computeBoundingBox();
    const centro = (m: Mesh) => m.geometry.boundingBox!.getCenter(new Vector3()).applyMatrix4(m.matrixWorld);
    interior(e).grupoManejo.updateWorldMatrix(true, true);
    expect(centro(deJunta).distanceTo(centro(suya))).toBeLessThan(1e-3);
    s.salir();
  });

  it('una pieza pintada por el diagnóstico sale de su malla, y vuelve al quitarle el color', () => {
    const { s, e } = probar(carroChico());
    avanzar(s, 2);
    e.dibujar();
    const mallas = () => juntas(e).reduce((n, m) => n + triangulos(m.geometry), 0);
    const [todos, { malla }] = [mallas(), interior(e).piezasManejo.get('ad1')!];
    e.resaltarManejo([{ uid: 'ad1', nivel: 'rojo' }]);
    e.dibujar();
    expect(malla.layers.mask).toBe(1);
    expect(mallas()).toBeLessThan(todos);
    e.resaltarManejo([]);
    e.dibujar();
    expect(malla.layers.mask).toBe(2);
    expect(mallas()).toBe(todos);
    s.salir();
  });

  it('al salir de la prueba se sueltan todas las geometrías y los materiales', () => {
    const { s, e } = probar(carroChico());
    avanzar(s, 2);
    let sueltos = 0;
    const mias = juntas(e);
    for (const m of mias) for (const x of [m.geometry, m.material as MeshToonMaterial]) x.addEventListener('dispose', () => sueltos++);
    s.salir();
    expect(sueltos).toBe(mias.length * 2);
    expect(juntas(e)).toEqual([]);
  });
});

describe('lo que se suelta', () => {
  const pose = (e: Escena, uid: Uid) => {
    const { malla } = interior(e).piezasManejo.get(uid)!;
    malla.updateWorldMatrix(true, false);
    return { posicion: new Vector3().setFromMatrixPosition(malla.matrixWorld), giro: new Quaternion().setFromRotationMatrix(malla.matrixWorld) };
  };

  it('la biela rota: se queda en su última pose dentro del cilindro, aunque su cuerpo caiga; la repetición la muestra igual', () => {
    const g = carroChico();
    const { s, e } = probar(g);
    avanzar(s, 90);
    const antes = pose(e, 'ad1');
    golpear(s, 'ad1');
    avanzar(s, 1);
    const roto = s.motoresArmados[0]!.anguloGrados;
    // Un paso de 1/60 s: lo que se mueve el carro, y nada más.
    expect(pose(e, 'ad1').posicion.distanceTo(antes.posicion)).toBeLessThan(0.05);
    avanzar(s, 40);
    expect(s.motoresArmados[0]!.anguloGrados).toBe(roto);
    const fin = ['ac1', 'ad1', 'ap1', 'am1'].map((uid) => pose(e, uid));
    expect(s.sim.cuerpoDe('ad1')).not.toBe(s.sim.cuerpoDe('am1'));
    const cuerpo = s.sim.poseInterpolada(s.sim.cuerpoDe('am1')!, 1)!;
    const c = cinematicasDeMotores(g, def)[0]!;
    const p = posesDePartes(c, roto)[1]!;
    const donde = new Vector3(...g.piezas.find((x) => x.uid === 'ad1')!.posicion).applyQuaternion(p.giro).add(p.posicion).applyQuaternion(cuerpo.rotacion).add(cuerpo.posicion);
    expect(fin[1]!.posicion.distanceTo(donde)).toBeLessThan(1e-3);

    // Desde el taller, con la física ya liberada: atrás (entero) y otra vez al final.
    s.salir();
    const r = new ReproductorRepeticion(s.grabacion, { escena: e });
    expect(r.ordenar({ orden: 'abrir', desde: 'taller' })).toBe(true);
    for (const t of [99, 0.5, 99]) r.ordenar({ orden: 'ir-a', instanteS: t });
    ['ac1', 'ad1', 'ap1', 'am1'].forEach((uid, i) => {
      expect(pose(e, uid).posicion.distanceTo(fin[i]!.posicion), uid).toBeLessThan(1e-3);
      expect(pose(e, uid).giro.angleTo(fin[i]!.giro), uid).toBeLessThan(1e-2);
    });
    r.ordenar({ orden: 'cerrar' });
  });

  it('el cilindro: se lleva a su biela y a su pistón', () => {
    const g = carroChico();
    const { s, e } = probar(g);
    avanzar(s, 90);
    golpear(s, 'am1');
    avanzar(s, 40);
    expect(s.sim.cuerpoDe('am1')).not.toBe(s.sim.cuerpoDe('ch'));
    const cuerpo = s.sim.poseInterpolada(s.sim.cuerpoDe('am1')!, 1)!;
    const poses = posesDePartes(cinematicasDeMotores(g, def)[0]!, s.motoresArmados[0]!.anguloGrados);
    for (const [uid, i] of [['ad1', 1], ['ap1', 2]] as const) {
      const donde = new Vector3(...g.piezas.find((x) => x.uid === uid)!.posicion).applyQuaternion(poses[i]!.giro).add(poses[i]!.posicion);
      expect(pose(e, uid).posicion.distanceTo(donde.applyQuaternion(cuerpo.rotacion).add(cuerpo.posicion)), uid).toBeLessThan(1e-3);
    }
    s.salir();
  });
});

it('un motor de 40 piezas en un vehículo de 100: a lo más 30 llamadas y 12 000 triángulos sobre el mismo sin motor (D-155)', () => {
  const costo = (g: GrafoVehiculo) => {
    const { s, e } = probar(g);
    avanzar(s, 2);
    const r = costoDeDibujo(e);
    s.salir();
    return r;
  };
  const [con, sin] = [costo(carroGrande()), costo(carroGrande(false))];
  console.log(`[giro-armado] dibujo: ${con.llamadas} llamadas y ${con.triangulos} triángulos con el motor · ${sin.llamadas} y ${sin.triangulos} sin él`);
  expect(con.llamadas - sin.llamadas).toBeLessThanOrEqual(30);
  expect(con.triangulos - sin.triangulos).toBeLessThanOrEqual(12_000);
});
