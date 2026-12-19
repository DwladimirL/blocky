// BL-VR-16: un barco armado a mano en el taller con motor y hélice avanza en el Lago. La hélice se coloca con el encaje del taller (`encajar`, el mismo que
// usa el dedo o el ratón), se une al motor con «Unir al motor» de Ajustar · Hélice (`unirHeliceAlMotor`) y se prueba con `?f13`.
import { beforeAll, describe, expect, it } from 'vitest';
import { cargarCatalogo, CATALOGO_F13, PIEZA_HELICE } from '../../../src/catalogo';
import { accionesVacias, type AccionesEntrada } from '../../../src/contratos/entrada';
import { CARRO_EJEMPLO } from '../../../src/contratos/ejemplos';
import { BARCO_MADERA_EJEMPLO } from '../../../src/contratos/ejemplos/f13';
import type { EscenarioMundo } from '../../../src/contratos/mundo';
import type { GrafoVehiculo, PiezaColocada } from '../../../src/contratos/vehiculo';
import { unirHeliceAlMotor } from '../../../src/editor/taller/ajustar';
import { encajar } from '../../../src/editor/encaje-superficie';
import { unir } from '../../../src/editor/unir';
import { cargasIniciales, repartirEnergia } from '../../../src/energia/red';
import { iniciarRapier, SimulacionVehiculo } from '../../../src/fisica/simulacion';
import { generarOrdenes } from '../../../src/manejo/ordenes';
import { LAGO } from '../../../src/mundo/escenarios';

const cat = cargarCatalogo(CATALOGO_F13);
const def = cat.obtener;
const pieza = (uid: string, tipo: string, posicion: [number, number, number]): PiezaColocada => ({ uid, tipo, posicion, rotacion: [0, 0, 0], enGrilla: false });
const enElAgua = (e: EscenarioMundo, z = 30): EscenarioMundo => ({ ...e, apariciones: [{ id: 'agua', posicion: [0, e.geometria.find((g) => g.tipo === 'agua')!.agua!.nivelM, z], rumboGrados: 0 }] });

/** El casco de madera con un Motor eléctrico y una batería encima, cableados, y el motor en el acelerador: todo menos la hélice. */
function cascoConMotor(): GrafoVehiculo {
  return {
    ...structuredClone(BARCO_MADERA_EJEMPLO),
    nombre: 'Barco a mano',
    piezas: [...structuredClone(BARCO_MADERA_EJEMPLO.piezas), pieza('m1', 'motor-electrico', [0.25, 0.65, -0.75]), pieza('e1', 'bateria', [-0.25, 0.625, -0.75])],
    uniones: [
      ...structuredClone(BARCO_MADERA_EJEMPLO.uniones),
      { uid: 'f1', tipo: 'fija', a: { pieza: 'c7', punto: 'y+' }, b: { pieza: 'm1', punto: 'base' } },
      { uid: 'f2', tipo: 'fija', a: { pieza: 'c8', punto: 'y+' }, b: { pieza: 'e1', punto: 'base' } },
    ],
    cables: [{ uid: 'k1', desde: 'e1', hasta: 'm1' }],
    controles: [{ pieza: 'm1', accion: 'acelerar', invertir: false }],
  };
}

/** Coloca la hélice como el taller: tocando la cara de atrás (−Z) del bloque de popa `c7` en `x`. */
function colocarHelice(g: GrafoVehiculo, x: number): { grafo: GrafoVehiculo; uid: string } {
  const c = encajar(g, def, 'helice', { pieza: 'c7', punto: [x, 0.2, -1], normal: [0, 0, -1], aproximada: false });
  expect(c?.valida, c?.motivo).toBe(true);
  return { grafo: { ...g, piezas: [...g.piezas, c!.pieza], uniones: [...g.uniones, ...c!.uniones], controles: [...g.controles, ...c!.controles] }, uid: c!.pieza.uid };
}

const acelerando = (): AccionesEntrada => {
  const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
  return { ...a, ejes: { ...a.ejes, acelerar: 1 } };
};
function correr(sim: SimulacionVehiculo, g: GrafoVehiculo, pasos: number, acciones = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' })): void {
  let carga = cargasIniciales(g, def);
  for (let i = 0; i < pasos; i++) {
    const o = generarOrdenes(acciones, g, def, i);
    const r = repartirEnergia(g, def, o, carga, 1 / 60);
    carga = r.cargaWh;
    sim.avanzar(o, r.reparto);
  }
}

describe('barco armado a mano con motor y hélice (BL-VR-16)', () => {
  beforeAll(async () => {
    await iniciarRapier();
  });

  it('la hélice admite unión fija (para colocarla) y bisagra (con el motor)', () => {
    expect(PIEZA_HELICE.puntosUnion[0]!.tipos).toEqual(['bisagra', 'fija']);
  });

  it('el taller la coloca en la popa con el eje hacia adelante (+Z), unida fija al casco', () => {
    const { grafo, uid } = colocarHelice(cascoConMotor(), 0);
    const h = grafo.piezas.find((p) => p.uid === uid)!;
    expect(h.posicion[2]).toBeLessThan(-1);
    const u = grafo.uniones.filter((x) => x.a.pieza === uid || x.b.pieza === uid);
    expect(u.map((x) => x.tipo)).toEqual(['fija']);
  });

  it('«Unir» con bisagra al motor sigue sin poder (la base del motor solo es fija): por eso «Unir al motor»; con fija sí', () => {
    const { grafo, uid } = colocarHelice(cascoConMotor(), 0);
    const b = unir(grafo, def, 'm1', uid, { tipo: 'bisagra' });
    expect(b.ok).toBe(false);
    expect(unir(grafo, def, 'm1', uid, { tipo: 'fija' }).ok).toBe(true);
  });

  it('«Unir al motor» pone una bisagra hélice ↔ motor; dos veces no duplica; sin motor lo dice', () => {
    const { grafo, uid } = colocarHelice(cascoConMotor(), 0);
    const r = unirHeliceAlMotor(grafo, def, uid);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const nueva = r.grafo.uniones.at(-1)!;
    expect(nueva).toMatchObject({ tipo: 'bisagra', a: { pieza: uid, punto: 'eje' }, b: { pieza: 'm1', punto: 'base' } });
    expect(unirHeliceAlMotor(r.grafo, def, uid)).toEqual({ ok: false, motivo: 'ya está unida a un motor' });
    const sinMotor = { ...grafo, piezas: grafo.piezas.filter((p) => p.uid !== 'm1'), uniones: grafo.uniones.filter((u) => u.b.pieza !== 'm1') };
    expect(unirHeliceAlMotor(sinMotor, def, uid).ok).toBe(false);
    expect(unirHeliceAlMotor(grafo, def, 'c1').ok).toBe(false);
  });

  it('avanza en el Lago con ?f13 al acelerar; sin «Unir al motor», la hélice no empuja', () => {
    const { grafo, uid } = colocarHelice(cascoConMotor(), 0);
    const r = unirHeliceAlMotor(grafo, def, uid);
    if (!r.ok) throw new Error(r.motivo);
    const sim = new SimulacionVehiculo(r.grafo, def, enElAgua(LAGO), { f13: true });
    correr(sim, r.grafo, 120);
    const z0 = sim.poseInterpolada(sim.idChasis, 1)!.posicion.z;
    correr(sim, r.grafo, 60 * 10, acelerando());
    const h = sim.estadosHelices()[0]!;
    const avance = sim.poseInterpolada(sim.idChasis, 1)!.posicion.z - z0;
    console.info(`[BL-VR-16] barco a mano en el Lago: ${avance.toFixed(1)} m en 10 s, ${h.rpm.toFixed(0)} rpm, empuje ${h.empujeN.toFixed(0)} N, sumergida ${sim.fraccionSumergida.toFixed(2)}`);
    expect(h.empujeN).toBeGreaterThan(50);
    expect(avance).toBeGreaterThan(5);
    sim.liberar();

    const suelta = new SimulacionVehiculo(grafo, def, enElAgua(LAGO), { f13: true });
    correr(suelta, grafo, 120);
    correr(suelta, grafo, 120, acelerando());
    expect(suelta.estadosHelices()[0]!.empujeN).toBe(0);
    suelta.liberar();
  });
});

describe('carro anfibio armado a mano: botarlo por la rampa del Lago (el mismo recorrido que tests/e2e/f13-barco.cjs)', () => {
  beforeAll(async () => {
    await iniciarRapier();
  });

  it('con la hélice en la popa (b5) y «Unir al motor», baja al agua y la hélice lo empuja lago adentro', () => {
    const base: GrafoVehiculo = structuredClone(CARRO_EJEMPLO);
    const c = encajar(base, def, 'helice', { pieza: 'b5', punto: [0, 0.2, -0.75], normal: [0, 0, -1], aproximada: false });
    expect(c?.valida, c?.motivo).toBe(true);
    const conHelice: GrafoVehiculo = { ...base, piezas: [...base.piezas, c!.pieza], uniones: [...base.uniones, ...c!.uniones] };
    const r = unirHeliceAlMotor(conHelice, def, c!.pieza.uid);
    if (!r.ok) throw new Error(r.motivo);
    const sim = new SimulacionVehiculo(r.grafo, def, LAGO, { f13: true });
    let empuje = 0;
    let carga = cargasIniciales(r.grafo, def);
    for (let i = 0; i < 60 * 25; i++) {
      const o = generarOrdenes(acelerando(), r.grafo, def, i);
      const rep = repartirEnergia(r.grafo, def, o, carga, 1 / 60);
      carga = rep.cargaWh;
      sim.avanzar(o, rep.reparto);
      empuje = Math.max(empuje, sim.estadosHelices()[0]!.empujeN);
    }
    const p = sim.poseInterpolada(sim.idChasis, 1)!.posicion;
    console.info(`[BL-VR-16] carro anfibio a mano: z = ${p.z.toFixed(1)} m tras 25 s, empuje máx. ${empuje.toFixed(0)} N, sumergido ${sim.fraccionSumergida.toFixed(2)}`);
    expect(empuje).toBeGreaterThan(50);
    expect(p.z).toBeGreaterThan(10);
    sim.liberar();
  });
});
