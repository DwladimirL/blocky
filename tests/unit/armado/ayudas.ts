// Ayudas de las pruebas del motor armado a mano (F6 tanda 3, D-63): «Mi primer motor» y variantes armadas con otras piezas, otros nombres y otra orientación
// (criterio 10: nada trata el ejemplo como caso especial), y un cigüeñal de un grado de libertad para medir la combustión sin la física.
import { Euler, Quaternion, Vector3 } from 'three';
import type { Vec3 } from '../../../src/contratos/comunes';
import type { GrafoVehiculo, PiezaColocada } from '../../../src/contratos/vehiculo';
import { primerMotor } from '../../../src/contratos/ejemplos';
import { brazoPistonM, CombustionArmada } from '../../../src/fisica/combustion';
import type { MotorArmado } from '../../../src/contratos/catalogo';
import { cuaternionDe } from '../../../src/vehiculo/geometria';
import { def } from '../actuadores/ayudas';

export { def };

/** Gira todo el armado sobre Y (grados) y lo corre; cambia los uid con un prefijo. Las uniones móviles giran su ancla y su eje igual. */
export function transformado(g: GrafoVehiculo, grados: number, corrimiento: Vec3, prefijo: string): GrafoVehiculo {
  const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), (grados * Math.PI) / 180);
  const pos = (p: Vec3): Vec3 => new Vector3(...p).applyQuaternion(q).add(new Vector3(...corrimiento)).toArray() as Vec3;
  const dir = (p: Vec3): Vec3 => new Vector3(...p).applyQuaternion(q).toArray().map((x) => Math.round(x * 1e9) / 1e9) as Vec3;
  const uid = (u: string) => `${prefijo}${u}`;
  const piezas: PiezaColocada[] = g.piezas.map((p) => {
    const euler = new Euler().setFromQuaternion(new Quaternion().multiplyQuaternions(q, cuaternionDe(p.rotacion)), 'XYZ');
    const copia: PiezaColocada = { ...structuredClone(p), uid: uid(p.uid), posicion: pos(p.posicion), rotacion: [euler.x, euler.y, euler.z].map((r) => (r * 180) / Math.PI) as Vec3 };
    if (p.nombre) copia.nombre = `${p.nombre} ${prefijo}`;
    return copia;
  });
  return {
    ...g,
    nombre: `${g.nombre} ${prefijo}`,
    piezas,
    uniones: g.uniones.map((u) => ({
      ...structuredClone(u),
      uid: uid(u.uid),
      a: { ...u.a, pieza: uid(u.a.pieza) },
      b: { ...u.b, pieza: uid(u.b.pieza) },
      ...(u.ancla ? { ancla: pos(u.ancla) } : {}),
      ...(u.eje ? { eje: dir(u.eje) } : {}),
    })),
    cables: g.cables.map((c) => ({ ...c, uid: uid(c.uid), desde: uid(c.desde), hasta: uid(c.hasta) })),
    controles: g.controles.map((c) => ({ ...c, pieza: uid(c.pieza) })),
    ...(g.anclaBanco ? { anclaBanco: uid(g.anclaBanco) } : {}),
  };
}

/**
 * Un motor de dos cilindros sobre el mismo cigüeñal: el de «Mi primer motor» más un segundo cilindro, pistón y biela del otro lado del eje (abajo, boca arriba),
 * con su pasador a 180°. Armado a mano, pieza por pieza.
 */
export function dosCilindros(): GrafoVehiculo {
  const g = primerMotor();
  const r = 0.05;
  const L = 0.2;
  const x = 0.32 + 0.16; // otra línea, al lado de la primera (el cigüeñal es largo en X)
  const O = 0.75;
  const pas: Vec3 = [x, O - r, 0];
  const bul: Vec3 = [x, O - r - L, 0];
  g.piezas.push(
    { uid: 'c2', tipo: 'bloque', nombre: 'Codo 2', posicion: [x, O - r / 2, 0], rotacion: [0, 0, 0], enGrilla: false, parametros: { escala: [0.1, 0.2, 0.1], ahusado: 0, densidadKgM3: 7850 } },
    { uid: 'd2', tipo: 'bloque', nombre: 'Biela 2', posicion: [x, O - r - L / 2, 0], rotacion: [0, 0, 0], enGrilla: false, parametros: { escala: [0.08, L / 0.5, 0.08], ahusado: 0, densidadKgM3: 7850 } },
    { uid: 'p2', tipo: 'bloque', nombre: 'Pistón 2', posicion: [x, bul[1] - 0.05, 0], rotacion: [0, 0, 0], enGrilla: false, parametros: { escala: [0.16, 0.2, 0.16], ahusado: 0, densidadKgM3: 2700 } },
    { uid: 'k2', tipo: 'cilindro-combustion', nombre: 'Cilindro 2', posicion: [x, bul[1] - 0.1 - 0.07 - 0.08, 0], rotacion: [0, 0, 0], enGrilla: false },
  );
  g.uniones.push(
    { uid: 'w1', tipo: 'fija', a: { pieza: 'c1', punto: 'x+' }, b: { pieza: 'c2', punto: 'x-' } },
    { uid: 'w2', tipo: 'bisagra', a: { pieza: 'c2', punto: 'y-' }, b: { pieza: 'd2', punto: 'y+' }, ancla: pas, eje: [1, 0, 0] },
    { uid: 'w3', tipo: 'bisagra', a: { pieza: 'd2', punto: 'y-' }, b: { pieza: 'p2', punto: 'y+' }, ancla: bul, eje: [1, 0, 0] },
    { uid: 'w4', tipo: 'corredera', a: { pieza: 'k2', punto: 'piston' }, b: { pieza: 'p2', punto: 'y-' }, ancla: bul, eje: [0, 1, 0], recorrido: [-0.05, 2 * r + 0.05] },
    { uid: 'w5', tipo: 'fija', a: { pieza: 'b1', punto: 'x+' }, b: { pieza: 'k2', punto: 'x-' } },
  );
  g.cables.push({ uid: 'k2c', desde: 't1', hasta: 'k2' });
  return g;
}

/**
 * Un cigüeñal de un grado de libertad (bancada quieta) con la combustión de `motor`: integra I·dω/dt = par de la combustión − carga, con un paso fino para que
 * la combustión siga el ángulo. La carga es un freno que sostiene `rpmObjetivo` (como el dinamómetro). Devuelve el par medio de la combustión en N·m.
 */
export function dinamometro1D(grafo: GrafoVehiculo, motor: MotorArmado, rpmObjetivo: number, op: { segundos?: number; dtS?: number; inercia?: number; acelerador?: number } = {}): { parMedioNm: number; rpmMedia: number } {
  const dt = op.dtS ?? 1 / 20000;
  const I = op.inercia ?? 0.5;
  const comb = new CombustionArmada(grafo, def, [motor], { activa: true, rpmTope: 1e9 });
  const n = new Vector3(...motor.eje).normalize();
  let phi = 0;
  let omega = (rpmObjetivo * 2 * Math.PI) / 60;
  const objetivo = omega;
  let suma = 0;
  let sumaRpm = 0;
  let t = 0;
  const total = op.segundos ?? 2;
  const quieto = { posicion: new Vector3(), rotacion: new Quaternion(), velAngular: new Vector3() };
  while (t < total) {
    const q = new Quaternion().setFromAxisAngle(n, phi);
    const pose = (pieza: string) => (motor.ciguenal.includes(pieza) ? { posicion: new Vector3(), rotacion: q, velAngular: n.clone().multiplyScalar(omega) } : quieto);
    let par = 0;
    for (const e of comb.paso(dt, pose, () => op.acelerador ?? 1)) {
      if (e.par && motor.ciguenal.includes(e.pieza)) par += new Vector3(...e.par).dot(n);
      if (e.fuerza) {
        // Fuerza sobre un pistón: par = empuje × brazo de su biela-manivela a su ángulo.
        const c = motor.cilindros.find((x) => x.piston.includes(e.pieza));
        if (!c) continue;
        const guia = new Vector3(...c.guia);
        const f = -new Vector3(...e.fuerza).dot(guia);
        const O = new Vector3(...motor.ancla);
        const b0 = new Vector3(...c.pasador).sub(O);
        const b = b0.clone().applyQuaternion(q);
        const th = Math.atan2(n.dot(guia.clone().cross(b)), guia.dot(b));
        par += f * brazoPistonM(c.carreraMm / 2000, c.largoBielaMm / 1000, th);
      }
    }
    // Freno del dinamómetro: lo que haga falta para volver al objetivo (proporcional, fuerte).
    const freno = 50 * I * (omega - objetivo) / (dt * 200);
    omega += ((par - freno) / I) * dt;
    phi += omega * dt;
    if (t > total / 4) {
      suma += par * dt;
      sumaRpm += ((omega * 60) / (2 * Math.PI)) * dt;
    }
    t += dt;
  }
  const medido = total - total / 4;
  return { parMedioNm: suma / medido, rpmMedia: sumaRpm / medido };
}
