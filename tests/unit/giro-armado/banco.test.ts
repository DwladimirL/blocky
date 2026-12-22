// D-150 en el banco: un motor armado a mano que no mueve nada más gira a las rpm de su hoja, el dinamómetro lo mide y nada se suelta, con volante o sin él. El que mueve
// otra cosa sigue en la física con su tope de 300 rpm, y se dice cuál es.
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { calcularMotorCilindros } from '../../../src/catalogo/motor';
import { primerMotor } from '../../../src/contratos/ejemplos';
import type { Vec3 } from '../../../src/contratos/comunes';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { RPM_TOPE_BANCO_ARMADO } from '../../../src/fisica/combustion';
import { compararCurvas } from '../../../src/fisica/dinamometro';
import { iniciarRapier } from '../../../src/fisica/simulacion';
import type { SesionPrueba } from '../../../src/manejo/prueba';
import { BANCO } from '../../../src/mundo/escenarios';
import { motoresArmados } from '../../../src/vehiculo/reconocer-mecanismos';
import { correr, motorEnLinea } from '../hoja-armado/ayudas';
import { conVolante, motorAMano } from '../motor-chico/ayudas';
import { chicoEnLinea, conEngranaje, def } from './ayudas';

beforeAll(async () => {
  await iniciarRapier();
});

const hojaDe = (g: GrafoVehiculo) => calcularMotorCilindros(motoresArmados(g, def)[0]!.configuracion);
const enBanco = (g: GrafoVehiculo, segundos: number, o: Parameters<typeof correr>[2] = {}) => correr(g, segundos, { escenario: BANCO, buscar: def, ...o });

describe('un motor que no mueve nada más', () => {
  it.each([
    ['un cilindro sin volante', () => motorAMano()],
    ['un cilindro con volante', () => conVolante(motorAMano())],
    ['«Mi primer motor»', () => primerMotor()],
    ['cuatro cilindros', () => chicoEnLinea(4, 180)],
    ['40 piezas', () => motorEnLinea(4, 40)],
  ] as const)('%s: 20 s a fondo, a las rpm de su hoja y entero', (nombre, hacer) => {
    const g = hacer();
    const antes = JSON.stringify(g);
    const { rpmMax } = hojaDe(g);
    let mayor = 0;
    const r = enBanco(g, 20, { cadaPaso: (s) => (mayor = Math.max(mayor, s.motoresArmados[0]!.rpm)) });
    const [m] = r.sesion.motoresArmados;
    console.log(`[giro-armado] banco, ${nombre}: ${m!.rpm.toFixed(0)} rpm (máx. ${mayor.toFixed(0)}) · hoja ${rpmMax.toFixed(0)} rpm`);
    expect(m).toMatchObject({ gira: true, porFormula: true, tope: null, roto: false });
    expect(mayor).toBeGreaterThan(RPM_TOPE_BANCO_ARMADO);
    expect(Math.abs(m!.rpm / rpmMax - 1)).toBeLessThan(0.05);
    expect(r.sesion.telemetria.rpmMotor).toBeCloseTo(m!.rpm, 6);
    expect(r.sesion.danoFinal.dano.unionesRotas).toEqual([]);
    expect(r.gastoL).toBeGreaterThan(0);
    // Un solo cuerpo: ninguna pieza del motor se simula aparte.
    expect(new Set(g.piezas.map((p) => r.sesion.sim.cuerpoDe(p.uid))).size).toBe(1);
    expect(JSON.stringify(g)).toBe(antes);
    r.sesion.salir();
  });

  it.each([
    ['el motor chico', () => motorAMano()],
    ['«Mi primer motor»', () => primerMotor()],
  ] as const)('%s: el barrido del dinamómetro da el par de la hoja, a menos de 5 % como en el de catálogo', (nombre, hacer) => {
    const g = hacer();
    const r = enBanco(g, 0);
    r.sesion.banco!.fijarFreno('barrido');
    for (let i = 0; i < 60 * 60 && r.sesion.banco!.estadoFreno.freno === 'barrido'; i++) r.sesion.avanzar(1 / 60);
    const d = r.sesion.telemetria.dinamometro!;
    const c = compararCurvas(hojaDe(g), d.curvaMedida);
    console.log(`[giro-armado] dinamómetro, ${nombre}: ${d.curvaMedida.length} puntos · diferencia máx. ${c.maxPct!.toFixed(2)} % a ${c.rpmMax} rpm`);
    expect(d.curvaMedida.length).toBeGreaterThan(8);
    expect(c.maxPct!).toBeLessThan(5);
    r.sesion.salir();
  });

  it('sin acelerador, sin tanque o con el tanque vacío no arranca', () => {
    const quieto = (r: ReturnType<typeof correr>) => {
      expect(r.sesion.motoresArmados[0]).toMatchObject({ rpm: 0, gira: false });
      r.sesion.salir();
    };
    quieto(enBanco(motorAMano(), 2, { acelerar: 0 }));
    quieto(enBanco(primerMotor({ sinTanque: true }), 2));
    // Un tanque de 0,1 mL se vacía a los pocos segundos: gira y después se para.
    const poco: typeof def = (tipo) => {
      const d = def(tipo);
      return d?.combustible ? { ...d, combustible: { ...d.combustible, capacidadL: 1e-4 } } : d;
    };
    let mayor = 0;
    quieto(enBanco(motorAMano(), 20, { buscar: poco, cadaPaso: (s) => (mayor = Math.max(mayor, s.motoresArmados[0]!.rpm)) }));
    expect(mayor).toBeGreaterThan(100);
  });
});

/** Cuánto se separan las dos piezas de cada bisagra del motor en su ancla, en m, en la física. */
function separacionM(g: GrafoVehiculo, s: SesionPrueba): number {
  const llevar = (uid: string, v: Vec3) => {
    const p = s.sim.poseInterpolada(s.sim.cuerpoDe(uid)!, 1)!;
    return new Vector3(...v).applyQuaternion(p.rotacion).add(p.posicion);
  };
  return Math.max(...g.uniones.filter((u) => u.tipo === 'bisagra' && u.ancla).map((u) => llevar(u.a.pieza, u.ancla!).distanceTo(llevar(u.b.pieza, u.ancla!))));
}

describe('un motor que mueve otra cosa', () => {
  it.each([
    ['sin volante', () => conEngranaje(motorAMano())],
    ['con volante', () => conEngranaje(conVolante(motorAMano()))],
  ] as const)('un engranaje, %s: sigue en la física, con su tope, dice por qué y no se desarma en 20 s', (nombre, hacer) => {
    const g = hacer();
    let [peor, mayor] = [0, 0];
    const r = enBanco(g, 20, {
      cadaPaso: (s, i) => {
        peor = Math.max(peor, separacionM(g, s));
        if (i > 60) mayor = Math.max(mayor, s.motoresArmados[0]!.rpm);
      },
    });
    const m = r.sesion.motoresArmados[0]!;
    console.log(`[giro-armado] con engranaje, ${nombre}: ${m.rpm.toFixed(0)} rpm (máx. ${mayor.toFixed(0)}) · junta más separada ${(peor * 1000).toFixed(1)} mm`);
    expect(m).toMatchObject({ porFormula: false, tope: { rpm: RPM_TOPE_BANCO_ARMADO, mueve: 'un engranaje' } });
    expect(mayor).toBeGreaterThan(100);
    expect(peor).toBeLessThan(0.02);
    expect(r.sesion.danoFinal.dano.unionesRotas).toEqual([]);
    r.sesion.salir();
  });

  it('sin combustible tampoco enciende', () => {
    const g = conEngranaje(motorAMano());
    const r = enBanco({ ...g, cables: [] }, 3);
    expect(r.sesion.motoresArmados[0]!.rpm).toBeLessThan(30);
    r.sesion.salir();
  });
});
