// BL-T17-ARREGLOS, H1, H2 y H6: quien se sale de la guía al armar un motor vuelve a ella y termina en «Listo», y «Listo» no sale sin la culata en su tapa.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CODIGOS_FALTA, CONECTORES_MOTOR as K, TIPO_DE_PAPEL, type PapelMotor } from '../../../src/contratos/motor-chico';
import type { GrafoVehiculo, PiezaColocada } from '../../../src/contratos/vehiculo';
import { FALTAS_MOTOR_CHICO_EJEMPLO } from '../../../src/contratos/ejemplos';
import { fijarCerrarLazo } from '../../../src/editor/conectores/candidatas';
import { ManoEncaje } from '../../../src/editor/conectores/mano';
import { cerrarLazoDeMotor } from '../../../src/editor/motor-chico/cerrar-lazo';
import { GUIA_SIN_BLOQUE } from '../../../src/editor/motor-chico/vista-guia';
import { aEncuadrar, caeSola } from '../../../src/editor/taller/mesa';
import { calcularHoja, MOTIVO_SIN_CULATA } from '../../../src/stats/calculo';
import { conectorEn } from '../../../src/vehiculo/guia-motor';
import { motoresArmados } from '../../../src/vehiculo/reconocer-mecanismos';
import { dedo } from '../encaje-f16/ayudas';
import { chicoEnLinea } from '../giro-armado/ayudas';
import { COSTADO, def, motorAMano, sin, UIDS as U } from '../motor-chico/ayudas';
import { enMesa, seguirGuia, tocarGuia, verGuia } from './ayudas';

beforeAll(() => fijarCerrarLazo(cerrarLazoDeMotor));
afterAll(() => fijarCerrarLazo(null));

/** El cigüeñal entra en el apoyo por la muñequilla, como quedaban con «Siguiente»; sin biela, o con ella en el muñón. */
const alReves = (...sinEstas: string[]): GrafoVehiculo => {
  const g = enMesa();
  return sin({ ...g, piezas: g.piezas.map((p) => (p.uid === U.ciguenal ? { ...p, posicion: [0, 0.58 - 0.025, 0] } : p)), uniones: g.uniones.filter((u) => u.uid !== 'u3') }, ...sinEstas);
};
/** La culata fija a un costado del bloque. */
const deLado = (g: GrafoVehiculo): GrafoVehiculo => ({
  ...g,
  piezas: g.piezas.map((p) => (p.uid === U.culata ? { ...p, posicion: [0.08, 0.62, 0], rotacion: [0, 0, -90] } : p)),
  uniones: g.uniones.map((u) => (u.uid === 'u6' ? { ...u, a: { pieza: U.bloque, punto: 'lado-1' } } : u)),
});

/** Da «Siguiente» `veces` con esa pieza en la mano y junta los sitios por donde pasa. */
function siguientes(g: GrafoVehiculo, papel: PapelMotor, punto: [number, number, number], veces = 8): string[] {
  const mano = new ManoEncaje(() => g, def);
  mano.tomar(TIPO_DE_PAPEL[papel]);
  const puntero = dedo(punto, COSTADO);
  mano.apuntar(puntero);
  const vistos: string[] = [];
  for (let i = 0; i < veces; i++) {
    mano.siguiente(1, puntero);
    const u = mano.resultado?.candidata?.uniones[0];
    if (u) vistos.push(`${u.conector?.a.id ?? u.a.punto}<${u.conector?.b.id ?? u.b.punto}`);
  }
  return [...new Set(vistos)];
}

describe('H1: el cigüeñal por la muñequilla', () => {
  it('«Siguiente» solo ofrece el muñón en el apoyo', () => {
    const g = sin(enMesa(), U.ciguenal, U.biela, U.piston, U.culata);
    const v = siguientes(g, 'ciguenal', [0, 0.58, 0]);
    expect(v.some((x) => x.includes(K.ciguenal.munon))).toBe(true);
    expect(v.filter((x) => x.includes(K.ciguenal.munequilla))).toEqual([]);
  });
  it.each([
    ['solo', [U.biela, U.piston, U.culata]],
    ['con la biela suelta y lo demás puesto', []],
    ['con pistón y culata', [U.biela]],
  ])('uno que ya está así, %s: la guía lo dice primero y su botón lo pone bien de una vez', (_n, faltan) => {
    const m = { grafo: alReves(...faltan) };
    const { vista } = verGuia(m);
    expect(vista.titulo).toBe('El cigüeñal está puesto por la muñequilla');
    expect(vista.principal).toEqual({ id: 'arreglar', texto: 'Juntarlos' });
    const n = tocarGuia(m)!;
    const c = n.grafo.piezas.find((p) => p.uid === U.ciguenal)!;
    expect(conectorEn(def(c.tipo), c, K.ciguenal.munon)!.posicion.toArray()[1]).toBeCloseTo(0.58, 4);
    const fin = seguirGuia(n);
    expect(fin.pasos.at(-1), fin.pasos.join(' → ')).toMatch(/^listo/);
    expect(motoresArmados(fin.mesa.grafo, def)).toHaveLength(1);
  });
});

describe('ningún botón de la guía deja todo igual', () => {
  /** Un cubo que no es del motor. */
  const con = (g: GrafoVehiculo, posicion: [number, number, number], lado: number): GrafoVehiculo => ({ ...g, piezas: [...g.piezas, { uid: 'x1', tipo: 'bloque', posicion, rotacion: [0, 0, 0], enGrilla: false, parametros: { escala: [lado, lado, lado], ahusado: 0, densidadKgM3: 700 } }] });
  const suelta = (g: GrafoVehiculo, uid: string, x: number): GrafoVehiculo => ({ ...g, piezas: g.piezas.map((p) => (p.uid === uid ? { ...p, posicion: [p.posicion[0] + x, p.posicion[1], p.posicion[2]] } : p)), uniones: g.uniones.filter((u) => u.a.pieza !== uid && u.b.pieza !== uid) });
  const casos: [string, GrafoVehiculo][] = [
    ...CODIGOS_FALTA.filter((c) => c !== 'tanque-vacio').map((c): [string, GrafoVehiculo] => [`ejemplo ${c}`, FALTAS_MOTOR_CHICO_EJEMPLO[c].grafo]),
    ...['u2', 'u3', 'u4', 'u5', 'u6'].map((x): [string, GrafoVehiculo] => [`sin la unión ${x}`, { ...enMesa(), uniones: enMesa().uniones.filter((u) => u.uid !== x) }]),
    ...[U.ciguenal, U.biela, U.piston, U.culata].map((x): [string, GrafoVehiculo] => [`${x} suelta a 40 cm`, suelta(enMesa(), x, 0.4)]),
    ...[U.ciguenal, U.biela, U.piston, U.culata].map((x): [string, GrafoVehiculo] => [`un motor listo sin ${x}`, sin(enMesa(), x)]),
    ['un cubo donde va la biela', con(sin(enMesa(), U.biela, U.piston), [0, 0.68, 0], 0.04)],
    ['un cubo donde va la culata suelta', con(suelta(enMesa(), U.culata, 0.4), [0, 0.76, 0], 0.05)],
    ['un cubo contra el cigüeñal', con(enMesa(), [0.06, 0.58, 0], 0.1)],
    ['un cubo debajo, donde va el tanque, y a los lados', con(enMesa(), [0, 0.25, 0], 0.5)],
    ['la culata de lado', deLado(enMesa())],
    ['el cigüeñal al revés', alReves()],
    ['pistón ancho', enMesa({ diametroPiston: 60 })],
    ['tope de antes', { ...enMesa(), uniones: enMesa().uniones.map((u) => (u.uid === 'u5' ? { ...u, recorrido: [-0.01, 0.01] as [number, number] } : u)) }],
  ];
  it.each(casos)('%s', (_n, grafo) => {
    const r = seguirGuia({ grafo });
    // Sin tanque que quepa, el botón vuelve al vehículo: también lleva a otra parte.
    expect(r.pasos.at(-1), r.pasos.join(' → ')).toMatch(/^(listo|sin-tanque:Volver al vehículo)/);
  });
  it('medidas salteadas del barrido, con el botón que toque', { timeout: 60_000 }, () => {
    const mal: string[] = [];
    let i = 0;
    for (const carrera of [40, 60, 80, 100, 120]) for (const largo of [65, 95, 130, 170, 200]) for (const alto of [110, 150, 200, 260]) {
      if (i++ % 3) continue;
      const r = seguirGuia({ grafo: enMesa({ carrera, largo, alto }) });
      if (r.trabada && !r.pasos.at(-1)!.startsWith('sin-tanque:Volver')) mal.push(`${carrera}/${largo}/${alto}: ${r.pasos.join(' → ')}`);
    }
    expect(mal).toEqual([]);
  });
});

describe('H2: la culata tapa el cilindro o no cuenta', () => {
  it('«Siguiente» no le ofrece los costados del bloque', () => {
    const g = sin(enMesa(), U.culata);
    const mano = new ManoEncaje(() => g, def);
    mano.tomar(TIPO_DE_PAPEL.culata);
    const puntero = dedo([0, 0.73, 0], COSTADO);
    mano.apuntar(puntero);
    for (let i = 0; i < 6; i++) {
      mano.siguiente(1, puntero);
      // Sobre el bloque de 150 mm con el eje a 0,58 m: la tapa está a 0,73 m.
      expect(mano.resultado!.candidata!.pieza.posicion).toEqual([0, 0.75, 0]);
    }
  });
  it('de lado: la guía dice que no tapa y la pone; el motor no cuenta y la hoja dice por qué', () => {
    const g = deLado(motorAMano());
    const { vista } = verGuia({ grafo: g });
    expect(vista).toMatchObject({ titulo: 'La culata no tapa el cilindro', principal: { id: 'arreglar' } });
    expect(vista.codigo).not.toBe('listo');
    expect(motoresArmados(g, def)).toEqual([]);
    const h = calcularHoja(g, def);
    for (const k of ['potencia', 'potenciaMotor', 'parRueda'] as const) expect(h[k], k).toMatchObject({ valor: null, motivo: MOTIVO_SIN_CULATA });
    expect(seguirGuia({ grafo: g }).pasos.at(-1)).toMatch(/^listo/);
  });
  it('sin culata tampoco empuja; con ella, sí', () => {
    expect(motoresArmados(sin(motorAMano(), U.culata), def)).toEqual([]);
    expect(calcularHoja(motorAMano(), def).potenciaMotor.valor).toBeGreaterThan(0);
  });
  it('con dos cilindros y uno destapado, la guía y la hoja dicen lo mismo: el motor no está', () => {
    const g = chicoEnLinea(2, 180);
    expect(motoresArmados(g, def)).toHaveLength(1);
    const n = sin(g, `z1${U.culata}`);
    expect(verGuia({ grafo: n }).vista.titulo).toBe('Falta la culata');
    expect(motoresArmados(n, def)).toEqual([]);
    expect(calcularHoja(n, def).potenciaMotor.motivo).toBe(MOTIVO_SIN_CULATA);
  });
});

describe('H6 y H12: empezar por otra pieza, y qué se encuadra', () => {
  const pieza = (papel: PapelMotor): PiezaColocada => ({ uid: papel, tipo: TIPO_DE_PAPEL[papel], posicion: [0, 0, 0], rotacion: [0, 0, 0], enGrilla: false });
  it('el bloque cae solo aunque ya haya piezas del motor; lo demás se encaja', () => {
    expect(caeSola(TIPO_DE_PAPEL.biela, [])).toBe(true);
    expect(caeSola(TIPO_DE_PAPEL.bloque, [pieza('biela')])).toBe(true);
    expect(caeSola(TIPO_DE_PAPEL.bloque, [pieza('biela'), pieza('bloque')])).toBe(false);
    expect(caeSola(TIPO_DE_PAPEL.piston, [pieza('biela')])).toBe(false);
    expect(GUIA_SIN_BLOQUE).toMatchObject({ titulo: 'Empieza por el bloque', principal: { id: 'arreglar', texto: 'Poner el bloque' } });
  });
  it.each([['biela'], ['biela', 'piston'], ['ciguenal', 'biela', 'piston'], ['piston'], ['culata'], ['ciguenal']])('%s primero, unidas entre sí, y el bloque al lado: la guía las usa y termina', (...papeles) => {
    const uids = papeles.map((p) => U[p as keyof typeof U]);
    const g = enMesa();
    const otras = sin(g, ...[U.ciguenal, U.biela, U.piston, U.culata].filter((u) => !uids.includes(u)));
    const lejos = { ...otras, piezas: otras.piezas.map((p) => (p.uid === U.bloque ? { ...p, posicion: [0.35, 0.075, 0] as [number, number, number] } : p)), uniones: otras.uniones.filter((u) => u.a.pieza !== U.bloque && u.b.pieza !== U.bloque) };
    const r = seguirGuia({ grafo: lejos });
    expect(r.pasos.at(-1), r.pasos.join(' → ')).toMatch(/^listo/);
    for (const u of uids) expect(r.mesa.grafo.piezas.some((p) => p.uid === u)).toBe(true);
  });
  it('con el tanque puesto se encuadra el motor', () => {
    expect(aEncuadrar(motorAMano().piezas, def).map((p) => p.uid)).not.toContain(U.tanque);
    const solo = motorAMano().piezas.filter((p) => p.uid === U.tanque);
    expect(aEncuadrar(solo, def)).toEqual(solo);
  });
});
