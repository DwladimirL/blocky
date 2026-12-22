// F17 (D-151): el motor chico armado con el encaje gira en el banco con su tanque, al tope de 300 rpm de hoy, y ninguna unión se suelta; probar no cambia el grafo (D-11).
import { Vector3 } from 'three';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Uid, Vec3 } from '../../../src/contratos/comunes';
import type { GrafoVehiculo, Union } from '../../../src/contratos/vehiculo';
import { fijarCerrarLazo } from '../../../src/editor/conectores/candidatas';
import { cerrarLazoDeMotor } from '../../../src/editor/motor-chico/cerrar-lazo';
import { RPM_TOPE_BANCO_ARMADO } from '../../../src/fisica/combustion';
import { iniciarRapier } from '../../../src/fisica/simulacion';
import type { SesionPrueba } from '../../../src/manejo/prueba';
import { BANCO } from '../../../src/mundo/escenarios';
import { TIPO_DE_PAPEL, type PapelMotor } from '../../../src/contratos/motor-chico';
import { correr } from '../hoja-armado/ayudas';
import { armar, conTanque, conVolante, def, motorAMano, sin, UIDS } from './ayudas';

beforeAll(async () => {
  fijarCerrarLazo(cerrarLazoDeMotor);
  await iniciarRapier();
});
afterAll(() => fijarCerrarLazo(null));

/** Cuánto se separa cada junta del motor de donde se armó, en m: el mismo punto, visto desde los dos cuerpos que une. En la corredera, solo de través. */
function separacionM(g: GrafoVehiculo, s: SesionPrueba): number {
  // Todos los cuerpos guardan su pose en el marco del vehículo: un punto del grafo se lleva al mundo con la de cualquiera de ellos.
  const pose = (uid: Uid) => s.sim.poseInterpolada(s.sim.cuerpoDe(uid)!, 1)!;
  const llevar = (uid: Uid, v: Vec3) => new Vector3(...v).applyQuaternion(pose(uid).rotacion).add(pose(uid).posicion);
  const de = (u: Union): number => {
    const punto = u.tipo === 'corredera' ? g.piezas.find((p) => p.uid === u.b.pieza)!.posicion : u.ancla!;
    const d = llevar(u.b.pieza, punto).sub(llevar(u.a.pieza, punto));
    if (u.tipo === 'corredera') d.projectOnPlane(new Vector3(...u.eje!).applyQuaternion(pose(u.a.pieza).rotacion));
    return d.length();
  };
  return Math.max(...g.uniones.filter((u) => u.tipo !== 'fija').map(de));
}
const UIDS_DE = (g: GrafoVehiculo) => Object.fromEntries((Object.entries(TIPO_DE_PAPEL) as [PapelMotor, string][]).map(([papel, tipo]) => [papel, g.piezas.find((p) => p.tipo === tipo)?.uid])) as Record<PapelMotor, Uid>;

function enElBanco(g: GrafoVehiculo, segundos = 6) {
  const antes = JSON.stringify(g);
  const { bloque, piston } = UIDS_DE(g);
  let [peor, min, max] = [0, Infinity, -Infinity];
  const rpms: number[] = [];
  const r = correr(g, segundos, {
    escenario: BANCO,
    buscar: def,
    cadaPaso: (s, i) => {
      // El arranque da un tirón en los primeros pasos: se mide desde el primer segundo.
      if (i >= 60) peor = Math.max(peor, separacionM(g, s));
      if (i < (segundos * 60) / 2) return;
      rpms.push(s.motorBanco?.rpm ?? s.telemetria.ejesBanco?.find((e) => e.uid === bloque)?.rpm ?? 0);
      const y = s.sim.poseInterpolada(s.sim.cuerpoDe(piston)!, 1)!.posicion.y - s.sim.poseInterpolada(s.sim.cuerpoDe(bloque)!, 1)!.posicion.y;
      [min, max] = [Math.min(min, y), Math.max(max, y)];
    },
  });
  expect(JSON.stringify(g)).toBe(antes);
  const media = rpms.reduce((a, b) => a + Math.abs(b), 0) / rpms.length;
  const rotas = r.sesion.danoFinal.dano.unionesRotas;
  r.sesion.salir();
  return { ...r, media, carreraM: max - min, peorM: peor, rotas };
}

describe('el motor chico en el banco', () => {
  it.each([
    ['armado con el encaje, con su volante', () => conVolante(conTanque(armar(['bloque', 'ciguenal', 'biela', 'piston', 'culata']).grafo)), 0.05],
    ['con carrera de 80 y volante de 200', () => conVolante(motorAMano({ carrera: 80, largo: 150, alto: 230, diametro: 70 }), 200), 0.08],
    ['con carrera de 120 y volante de 250', () => conVolante(motorAMano({ carrera: 120, largo: 220, alto: 330, diametro: 120 }), 250), 0.12],
  ] as const)('%s: gira, recorre su carrera y no se suelta', (nombre, hacer, carreraM) => {
    const r = enElBanco(hacer());
    console.log(`[motor-chico] banco, ${nombre}: ${r.media.toFixed(0)} rpm · carrera ${(r.carreraM * 1000).toFixed(1)} mm · junta más separada ${(r.peorM * 1000).toFixed(2)} mm · gasto ${r.gastoL.toFixed(4)} L`);
    expect(r.media).toBeGreaterThan(250);
    expect(r.media).toBeLessThan(RPM_TOPE_BANCO_ARMADO * 1.3);
    expect(Math.abs(r.carreraM - carreraM)).toBeLessThan(0.1 * carreraM);
    expect(r.rotas).toEqual([]);
    expect(r.gastoL).toBeGreaterThan(0);
    expect(r.peorM).toBeLessThan(0.01);
  });

  // Sin volante el cigüeñal casi no tiene inercia: el par de un solo paso de 1/60 s lo lleva a miles de rpm y el lazo se desarma. Lo arregla `src/fisica/combustion.ts`
  // (parche medido en la entrega BL-T17-MOTOR) o la animación por fórmula de `D-150`.
  it.todo('sin volante: gira sin que el lazo se desarme');

  it('sin tanque no gira', () => {
    const r = enElBanco(sin(motorAMano(), UIDS.tanque), 2);
    expect(r.carreraM).toBeLessThan(0.005);
  });
});
