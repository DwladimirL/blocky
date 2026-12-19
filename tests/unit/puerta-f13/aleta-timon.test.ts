// BL-T13-BANDERA (A2 de la puerta de F13, criterio 10, D-114): una aleta bajo el agua es un timón. El barco de madera armado a mano (motor, batería y hélice
// unida al motor, como BL-VR-16) avanza en el Lago con una aleta bajo la popa girada ±15° respecto del avance: cambia de rumbo hacia lados opuestos. Con la aleta
// recta (0°) o fuera del agua (encima del casco), el rumbo cambia mucho menos. La física no cambia: se mide la de `aplicarAletasTierra` con `densidadMedioEn`.
// Sin aleta, este barco ya deriva unos 13° en 12 s (motor y batería a los lados, par de la hélice): cada giro se mide contra el mismo barco sin aleta.
import { beforeAll, describe, expect, it } from 'vitest';
import { Quaternion, Vector3 } from 'three';
import { cargarCatalogo, CATALOGO_F13 } from '../../../src/catalogo';
import { accionesVacias, type AccionesEntrada } from '../../../src/contratos/entrada';
import { BARCO_MADERA_EJEMPLO } from '../../../src/contratos/ejemplos/f13';
import type { EscenarioMundo } from '../../../src/contratos/mundo';
import type { GrafoVehiculo, PiezaColocada } from '../../../src/contratos/vehiculo';
import { unirHeliceAlMotor } from '../../../src/editor/taller/ajustar';
import { encajar } from '../../../src/editor/encaje-superficie';
import { cargasIniciales, repartirEnergia } from '../../../src/energia/red';
import { iniciarRapier, SimulacionVehiculo } from '../../../src/fisica/simulacion';
import { generarOrdenes } from '../../../src/manejo/ordenes';
import { LAGO } from '../../../src/mundo/escenarios';

const cat = cargarCatalogo(CATALOGO_F13);
const def = cat.obtener;
const pieza = (uid: string, tipo: string, posicion: [number, number, number], rotacion: [number, number, number] = [0, 0, 0]): PiezaColocada => ({
  uid,
  tipo,
  posicion,
  rotacion,
  enGrilla: false,
});
const enElAgua = (e: EscenarioMundo, z = 30): EscenarioMundo => ({
  ...e,
  apariciones: [{ id: 'agua', posicion: [0, e.geometria.find((g) => g.tipo === 'agua')!.agua!.nivelM, z], rumboGrados: 0 }],
});

/** El barco de BL-VR-16 (casco de madera, motor eléctrico, batería, hélice en la popa unida al motor), sin aleta. */
function barcoConHelice(): GrafoVehiculo {
  const base: GrafoVehiculo = {
    ...structuredClone(BARCO_MADERA_EJEMPLO),
    nombre: 'Barco con timón',
    piezas: [...structuredClone(BARCO_MADERA_EJEMPLO.piezas), pieza('m1', 'motor-electrico', [0.25, 0.65, -0.75]), pieza('e1', 'bateria', [-0.25, 0.625, -0.75])],
    uniones: [
      ...structuredClone(BARCO_MADERA_EJEMPLO.uniones),
      { uid: 'f1', tipo: 'fija', a: { pieza: 'c7', punto: 'y+' }, b: { pieza: 'm1', punto: 'base' } },
      { uid: 'f2', tipo: 'fija', a: { pieza: 'c8', punto: 'y+' }, b: { pieza: 'e1', punto: 'base' } },
    ],
    cables: [{ uid: 'k1', desde: 'e1', hasta: 'm1' }],
    controles: [{ pieza: 'm1', accion: 'acelerar', invertir: false }],
  };
  const c = encajar(base, def, 'helice', { pieza: 'c7', punto: [0, 0.2, -1], normal: [0, 0, -1], aproximada: false });
  if (!c?.valida) throw new Error(c?.motivo ?? 'sin encaje');
  const conHelice = { ...base, piezas: [...base.piezas, c.pieza], uniones: [...base.uniones, ...c.uniones], controles: [...base.controles, ...c.controles] };
  const r = unirHeliceAlMotor(conHelice, def, c.pieza.uid);
  if (!r.ok) throw new Error(r.motivo);
  return r.grafo;
}

/**
 * Suma una aleta de timón (placa de 0,5 × 0,5 m) unida fija al bloque de popa `c8`, en la línea de crujía (x = 0). A 90° en Y su cara mira a los lados (normal
 * en X): girada `anguloGrados` más, desvía el agua como un timón. `y` = −0,25 m la deja bajo el casco (en el agua); y = 1 m, encima (en el aire).
 */
function conAleta(g: GrafoVehiculo, anguloGrados: number, y: number): GrafoVehiculo {
  return {
    ...g,
    piezas: [...g.piezas, pieza('t1', 'aleta', [0, y, -0.5], [0, 90 + anguloGrados, 0])],
    uniones: [...g.uniones, { uid: 'ft', tipo: 'fija', a: { pieza: 'c8', punto: y < 0 ? 'y-' : 'y+' }, b: { pieza: 't1', punto: 'x-' } }],
  };
}

const acelerando = (): AccionesEntrada => {
  const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
  return { ...a, ejes: { ...a.ejes, acelerar: 1 } };
};

/** Rumbo del casco en grados (0 = +Z; positivo hacia +X), del giro del chasis. */
function rumboGrados(sim: SimulacionVehiculo): number {
  const r = sim.poseInterpolada(sim.idChasis, 1)!.rotacion;
  const q = new Quaternion(r.x, r.y, r.z, r.w);
  const f = new Vector3(0, 0, 1).applyQuaternion(q);
  return (Math.atan2(f.x, f.z) * 180) / Math.PI;
}

const SEGUNDOS = 12;
interface Medida {
  rumbo: number;
  avance: number;
  sumergida: number;
}

/** Suelta el barco en el Lago con `?f13`, lo deja asentarse 2 s y acelera `SEGUNDOS` s; devuelve el cambio de rumbo (°) y lo recorrido (m). */
function medir(g: GrafoVehiculo): Medida {
  const sim = new SimulacionVehiculo(g, def, enElAgua(LAGO), { f13: true });
  let carga = cargasIniciales(g, def);
  const paso = (i: number, acc: AccionesEntrada) => {
    const o = generarOrdenes(acc, g, def, i);
    const rep = repartirEnergia(g, def, o, carga, 1 / 60);
    carga = rep.cargaWh;
    sim.avanzar(o, rep.reparto);
  };
  for (let i = 0; i < 120; i++) paso(i, accionesVacias({ modo: 'manejo', vehiculo: 'tierra' }));
  const r0 = rumboGrados(sim);
  const p0 = sim.poseInterpolada(sim.idChasis, 1)!.posicion;
  for (let i = 0; i < 60 * SEGUNDOS; i++) paso(120 + i, acelerando());
  const p1 = sim.poseInterpolada(sim.idChasis, 1)!.posicion;
  let d = rumboGrados(sim) - r0;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  const m = { rumbo: d, avance: Math.hypot(p1.x - p0.x, p1.z - p0.z), sumergida: sim.fraccionSumergida };
  sim.liberar();
  return m;
}

describe('aleta sumergida = timón (BL-T13-BANDERA, criterio 10 de F13, D-114)', () => {
  let mas: Medida, menos: Medida, recta: Medida, fuera: Medida, sinAleta: Medida;
  beforeAll(async () => {
    await iniciarRapier();
    const g = barcoConHelice();
    mas = medir(conAleta(g, 15, -0.25));
    menos = medir(conAleta(g, -15, -0.25));
    recta = medir(conAleta(g, 0, -0.25));
    fuera = medir(conAleta(g, 15, 1));
    sinAleta = medir(g);
    const f = (m: Medida) => `${(m.rumbo - sinAleta.rumbo).toFixed(1)}° (${m.avance.toFixed(1)} m)`;
    console.info(
      `[BL-T13-BANDERA] giro contra el barco sin aleta a los ${SEGUNDOS} s acelerando en el Lago: aleta +15° bajo el agua ${f(mas)}, −15° ${f(menos)}, recta ${f(recta)}, +15° fuera del agua ${f(fuera)}; sin aleta deriva ${sinAleta.rumbo.toFixed(1)}° (${sinAleta.avance.toFixed(1)} m)`,
    );
  }, 60_000);

  it('el barco avanza (la hélice empuja) en las cinco pruebas', () => {
    for (const m of [mas, menos, recta, fuera, sinAleta]) expect(m.avance).toBeGreaterThan(3);
  });

  /** Giro que pone la aleta: el rumbo con ella menos el del mismo barco sin ella, en grados. */
  const giro = (m: Medida) => m.rumbo - sinAleta.rumbo;

  it('a +15° y a −15° bajo el agua gira hacia lados opuestos, más de 8°', () => {
    expect(Math.sign(giro(mas))).toBe(-Math.sign(giro(menos)));
    expect(Math.abs(giro(mas))).toBeGreaterThan(8);
    expect(Math.abs(giro(menos))).toBeGreaterThan(8);
  });

  it('recta (0°) o fuera del agua, el rumbo cambia mucho menos (menos de un tercio)', () => {
    const minimo = Math.min(Math.abs(giro(mas)), Math.abs(giro(menos)));
    expect(Math.abs(giro(recta))).toBeLessThan(minimo / 3);
    expect(Math.abs(giro(fuera))).toBeLessThan(minimo / 3);
  });
});
