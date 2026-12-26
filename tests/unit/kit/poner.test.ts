// F18 (D-162): poner las piezas de un kit. Pieza por pieza y con «Completar» sale el mismo vehículo que la referencia, y funciona: el motor gira y el carro anda.
import { beforeAll, describe, expect, it } from 'vitest';
import { conjuntoParaBanco } from '../../../src/arranque/banco';
import { calcularMotorCilindros } from '../../../src/catalogo/motor';
import { CASOS_KIT_EJEMPLO, KIT_MOTOR_EJEMPLO, SITIO_PISTON_EJEMPLO, UIDS_KIT_MOTOR as U } from '../../../src/contratos/ejemplos/kit';
import { CARRO_EJEMPLO } from '../../../src/contratos/ejemplos';
import { problemaDeSitio } from '../../../src/contratos/kit';
import type { GrafoVehiculo, PiezaColocada } from '../../../src/contratos/vehiculo';
import { conQueChoca } from '../../../src/editor/candidata';
import { arreglarPieza, completarEtapa, ponerPieza, sitioDeKit } from '../../../src/kits';
import { BANCO } from '../../../src/mundo/escenarios';
import { kitDeFabrica } from '../../../src/primeros-pasos/kits';
import { motoresArmados } from '../../../src/vehiculo/reconocer-mecanismos';
import { Banco, iniciarRapier } from '../carro/ayudas';
import { correr } from '../hoja-armado/ayudas';
import { abrir, bien, comparar, def, ordenado, piezaPorPieza, porEtapas, sinHacer } from './ayudas';

const MOTOR = kitDeFabrica('kit-motor')!.crear();
const CARRO = kitDeFabrica('kit-carro')!.crear();
const KITS = [['motor', MOTOR], ['carro', CARRO], ['motor de ejemplo', KIT_MOTOR_EJEMPLO]] as const;
const cambiada = (g: GrafoVehiculo, uid: string, cambio: Partial<PiezaColocada>): GrafoVehiculo => ({ ...g, piezas: g.piezas.map((p) => (p.uid === uid ? { ...p, ...cambio } : p)) });
const enCurso = (ref: GrafoVehiculo, armado: GrafoVehiculo) => abrir(ref).enCurso(armado, null);

beforeAll(() => iniciarRapier());

describe('armar el kit entero', () => {
  it.each(KITS)('%s, pieza por pieza: el mismo vehículo', (_n, ref) => {
    expect(ordenado(piezaPorPieza(ref))).toEqual(ordenado(ref));
  });

  it.each(KITS)('%s, con «Completar»: el mismo vehículo', (_n, ref) => {
    expect(ordenado(porEtapas(ref))).toEqual(ordenado(ref));
  });

  it.each(KITS)('%s, en cualquier orden dentro de la etapa: el mismo vehículo', (_n, ref) => {
    const kit = abrir(ref);
    let g: GrafoVehiculo = { nombre: ref.nombre, piezas: [], uniones: [], cables: [], controles: [] };
    for (let a = kit.avance(g); a.etapa !== null; a = kit.avance(g)) {
      const ultima = a.comparacion.etapas[a.etapa]!.piezas.filter((p) => p.estado === 'falta').at(-1)!;
      const k = kit.enCurso(g, null);
      expect(problemaDeSitio(sitioDeKit(k, def, ultima.pieza)!, g)).toBeNull();
      g = bien(ponerPieza(k, def, ultima.pieza)).grafo;
    }
    const sinPuntas = (x: GrafoVehiculo) => ordenado({ ...x, uniones: x.uniones.map((u) => ({ ...u, uid: '' })), cables: x.cables.map((c) => ({ ...c, uid: '' })) });
    expect(sinPuntas(g)).toEqual(sinPuntas(ref));
  });

  it.each([['pieza por pieza', piezaPorPieza], ['con «Completar»', porEtapas]] as const)('el motor armado %s gira en el banco', (_n, armar) => {
    const g = conjuntoParaBanco(armar(MOTOR), def, 'conjunto-1')!;
    const r = correr(g, 12, { escenario: BANCO, buscar: def });
    const rpm = Math.abs(r.sesion.motorBanco?.rpm ?? r.sesion.telemetria.ejesBanco?.find((e) => e.uid === 'm1')?.rpm ?? 0);
    const rotas = r.sesion.danoFinal.dano.unionesRotas;
    r.sesion.salir();
    const { rpmMax } = calcularMotorCilindros(motoresArmados(g, def)[0]!.configuracion);
    expect(rpm).toBeGreaterThan(rpmMax * 0.9);
    expect(rotas).toEqual([]);
    expect(r.gastoL).toBeGreaterThan(0);
  });

  it('el carro armado pieza por pieza anda igual que el de ejemplo', () => {
    const andar = (g: GrafoVehiculo) => {
      const b = new Banco(g);
      b.correr(180, { acelerar: 1 });
      const r = [b.velAdelante, ...b.posicion.toArray()];
      b.liberar();
      return r;
    };
    const [mio, suyo] = [andar(piezaPorPieza(CARRO)), andar(CARRO_EJEMPLO)];
    expect(suyo[0]).toBeGreaterThan(3);
    mio.forEach((x, i) => expect(x).toBeCloseTo(suyo[i]!, 6));
  });
});

describe('el sitio de una pieza', () => {
  it('el del pistón es el del contrato', () => {
    const { armado, sitio } = SITIO_PISTON_EJEMPLO;
    const s = sitioDeKit(enCurso(KIT_MOTOR_EJEMPLO, armado), def, U.piston)!;
    // El choque ya perdona lo que va dentro de su agujero: aquí solo se nombran las que de verdad chocarían.
    expect({ ...s, ignorar: [] }).toEqual({ ...sitio, ignorar: [] });
    expect(sitio.ignorar).toEqual(expect.arrayContaining(s.ignorar));
    expect(conQueChoca(armado, def, s.pieza, new Set(s.ignorar))).toBeNull();
  });

  it('con su uid ocupado por una de más, toma otro y nada queda apuntando mal', () => {
    const armado: GrafoVehiculo = { nombre: 'x', piezas: [{ uid: 'r1', tipo: 'tanque-combustible', posicion: [6, 0.25, 0], rotacion: [0, 0, 0], enGrilla: true }], uniones: [], cables: [], controles: [] };
    const kit = abrir(CARRO);
    let g = armado;
    for (let a = kit.avance(g); a.sigue; a = kit.avance(g)) {
      const k = kit.enCurso(g, null);
      expect(problemaDeSitio(sitioDeKit(k, def, a.sigue.pieza)!, g)).toBeNull();
      g = bien(ponerPieza(k, def, a.sigue.pieza)).grafo;
    }
    expect(new Set(g.piezas.map((p) => p.uid)).size).toBe(CARRO.piezas.length + 1);
    expect(g.uniones).toHaveLength(CARRO.uniones.length);
    expect(g.controles).toHaveLength(CARRO.controles.length);
    expect(g.piezas.find((p) => p.uid === 'r1')!.tipo).toBe('tanque-combustible');
  });

  it('si choca no la pone, y dice con qué', () => {
    const antes = porEtapas({ ...CARRO, kit: { etapas: [CARRO.kit!.etapas[0]!] } });
    // Un bloque de más donde va el asiento de la primera rueda, un poco corrido: no es su sitio exacto.
    const r1 = CARRO.piezas.find((p) => p.uid === 'r1')!;
    const estorbo: PiezaColocada = { uid: 'x9', tipo: 'bloque', posicion: [r1.posicion[0] + Math.sign(r1.posicion[0]) * 0.2, r1.posicion[1], r1.posicion[2]], rotacion: [0, 0, 0], enGrilla: false };
    const piso = { ...antes, piezas: [...antes.piezas.filter((p) => CARRO.kit!.etapas[0]!.piezas.includes(p.uid)), estorbo] };
    piso.uniones = piso.uniones.filter((u) => [u.a.pieza, u.b.pieza].every((x) => piso.piezas.some((p) => p.uid === x)));
    piso.cables = [];
    piso.controles = [];
    const r = ponerPieza(enCurso(CARRO, piso), def, 'r1');
    expect(r).toMatchObject({ ok: false, choca: 'x9' });
    if (!r.ok) expect(r.motivo).toMatch(/chocaría con .*bloque.*: muévela o quítala/i);
  });

  it('poner la que ya está, o una que no es del kit, no hace nada', () => {
    expect(ponerPieza(enCurso(CARRO, CARRO), def, 'b1').ok).toBe(false);
    expect(ponerPieza(enCurso(CARRO, CARRO), def, 'nada').ok).toBe(false);
  });
});

describe('arreglar y completar', () => {
  it.each(Object.values(CASOS_KIT_EJEMPLO))('$estado: un toque la deja hecha y el resto igual', ({ armado, pieza, estado }) => {
    const antes = JSON.stringify(armado);
    const r = bien(arreglarPieza(enCurso(KIT_MOTOR_EJEMPLO, armado), def, pieza));
    expect(sinHacer(comparar(KIT_MOTOR_EJEMPLO, r.grafo))).not.toContain(pieza);
    if (estado !== 'falta') expect(r.grafo.piezas.map((p) => p.uid)).toEqual(armado.piezas.map((p) => p.uid));
    expect(JSON.stringify(armado)).toBe(antes);
  });

  it('otra en su sitio: la cambia', () => {
    const armado = cambiada(CARRO, 'r2', { tipo: 'bloque' });
    expect(sinHacer(comparar(CARRO, bien(arreglarPieza(enCurso(CARRO, armado), def, 'r2')).grafo))).toEqual([]);
  });

  it('«Completar» con algo mal puesto no pone nada y dice qué arreglar', () => {
    const { armado, etapa } = CASOS_KIT_EJEMPLO['sin-unir'];
    const r = completarEtapa(enCurso(KIT_MOTOR_EJEMPLO, armado), def, etapa);
    expect(r).toMatchObject({ ok: false, choca: U.culata });
    if (!r.ok) expect(r.motivo).toMatch(/^arregla antes la culata: /i);
  });

  it('una pieza de más que no estorba se queda', () => {
    const extra: PiezaColocada = { uid: 'x9', tipo: 'tanque-combustible', posicion: [6, 0.25, 0], rotacion: [0, 0, 0], enGrilla: true };
    const r = bien(completarEtapa(enCurso(CARRO, { nombre: 'x', piezas: [extra], uniones: [], cables: [], controles: [] }), def, 0));
    expect(r.grafo.piezas).toHaveLength(7);
  });
});
