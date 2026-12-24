// BL-T17-GUIA (D-152): cada código de falta con su botón, lo que deja en el vehículo y que se deshace en un paso; y el lugar exacto de la pieza que falta.
import { beforeAll, describe, expect, it } from 'vitest';
import type { CodigoFalta, FaltaMotor, PapelMotor } from '../../../src/contratos/motor-chico';
import { CODIGOS_FALTA, erroresDeDiagnostico, problemaDeFalta } from '../../../src/contratos/motor-chico';
import { grafoVacio, type GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { conQueChoca } from '../../../src/editor/candidata';
import { fijarCerrarLazo, grafoConMano } from '../../../src/editor/conectores/candidatas';
import { ManoEncaje } from '../../../src/editor/conectores/mano';
import { hacerAccion, TIPO_TANQUE } from '../../../src/editor/motor-chico/acciones';
import { cerrarLazoDeMotor } from '../../../src/editor/motor-chico/cerrar-lazo';
import { arregloEnMano, lugarDePapel } from '../../../src/editor/motor-chico/lugar';
import { cambiarMedida } from '../../../src/editor/motor-chico/medidas';
import { completarMotor, diagnosticarConCompletar } from '../../../src/vehiculo/completar-motor';
import { motoresArmados } from '../../../src/vehiculo/reconocer-mecanismos';
import { ModeloVehiculo } from '../../../src/vehiculo/modelo';
import { leerGrafo, serializarGrafo } from '../../../src/vehiculo/serializacion';
import { dedo } from '../encaje-f16/ayudas';
import { armar, catalogo, conTanque, conVolante, def, junto, motorAMano, sin, UIDS } from '../motor-chico/ayudas';
import { conMotorMontado, conMotorSuelto, ID, ORDEN } from '../mesa/ayudas';

beforeAll(() => fijarCerrarLazo(cerrarLazoDeMotor));

const dice = (g: GrafoVehiculo, litros?: Record<string, number>) => {
  const d = diagnosticarConCompletar(g, def, litros ? { litros } : {})!;
  expect(erroresDeDiagnostico(d, g)).toEqual([]);
  return d;
};
const falta = (g: GrafoVehiculo, codigo: CodigoFalta): FaltaMotor => dice(g).faltas.find((f) => f.codigo === codigo)!;
/** Pone la pieza que falta donde dice la guía, como lo hace la mano. */
function tomarYSoltar(g: GrafoVehiculo, papel: PapelMotor): GrafoVehiculo {
  const l = lugarDePapel(g, def, papel)!;
  const mano = new ManoEncaje(() => g, def);
  mano.tomar(`motor-${papel}`, Object.keys(l.medidas).length ? { medidas: l.medidas } : undefined);
  const c = mano.ponerEn(l.sitio, dedo(l.punto, [1, 0.5, 1])).candidata!;
  expect(c.valida, `${papel}: ${c.motivo}`).toBe(true);
  return grafoConMano(g, c);
}
const unaVez = (g: GrafoVehiculo, f: FaltaMotor) => {
  const m = new ModeloVehiculo(structuredClone(g));
  // Un conjunto se cambia en su mesa: ahí lo nuevo es de él.
  if (g.conjuntos) m.abrirMesa(g.conjuntos[0]!);
  const antes = structuredClone(m.grafo);
  const r = hacerAccion(m.grafo, def, f);
  if (!r.ok) throw new Error(r.motivo);
  expect(m.aplicarConNombre(r.grafo, r.nombre)).toBe(true);
  const despues = structuredClone(m.grafo);
  m.deshacer();
  expect(m.grafo, `${f.codigo}: un solo Deshacer`).toEqual(antes);
  expect(leerGrafo(serializarGrafo(despues), (t) => !!def(t))).toMatchObject({ ok: true });
  expect(r.grafo.piezas.some((p) => p.uid === r.pieza)).toBe(true);
  return despues;
};
const soloMotor = (g: GrafoVehiculo) => ({ ...sin(g, 'b1'), anclaBanco: undefined }) as GrafoVehiculo;

describe('tomar la que falta', () => {
  it('desde un bloque solo, las cuatro en su lugar y con el tanque: gira', () => {
    let g = soloMotor(armar(['bloque']).grafo);
    for (const [papel, codigo] of [['ciguenal', 'sin-ciguenal'], ['biela', 'sin-biela'], ['piston', 'sin-piston'], ['culata', 'sin-culata']] as const) {
      const f = dice(g).faltas[0]!;
      expect(f.codigo).toBe(codigo);
      expect(f.accion).toEqual({ tipo: 'tomar', papel });
      g = tomarYSoltar(g, papel);
    }
    expect(dice(g).faltas.map((f) => f.codigo)).toEqual(['sin-tanque']);
    g = unaVez(g, falta(g, 'sin-tanque'));
    expect(dice(g).listo).toBe(true);
    expect(motoresArmados(g, def)).toHaveLength(1);
  });

  it('con otras medidas en el bloque, las piezas salen con las que caben', () => {
    let g = soloMotor(armar(['bloque'], { bloque: { diametro: 70, tramo: 125, alto: 200 } }).grafo);
    for (const papel of ['ciguenal', 'biela', 'piston', 'culata', 'volante'] as const) g = tomarYSoltar(g, papel);
    expect(g.piezas.slice(1).map((p) => p.medidas)).toEqual([{ tramo: 125 }, undefined, { diametro: 70 }, { diametro: 70, tramo: 125 }, undefined]);
    expect(dice(g).faltas.map((f) => f.codigo)).toEqual(['sin-tanque']);
  });

  it('el pistón antes que la biela (A2): baja hasta donde llega la biela, en el mismo paso, con dos aros', () => {
    const g = tomarYSoltar(tomarYSoltar(soloMotor(armar(['bloque']).grafo), 'ciguenal'), 'piston');
    const l = lugarDePapel(g, def, 'biela')!;
    const mano = new ManoEncaje(() => g, def);
    mano.tomar('motor-biela', { medidas: { largo: 90 } });
    const r = mano.ponerEn(l.sitio, dedo(l.punto, [1, 0.5, 1]));
    const c = r.candidata as Parameters<typeof grafoConMano>[1] & { mueve?: unknown };
    expect(c.valida).toBe(true);
    expect(c.mueve).toBeTruthy();
    expect(r.luces).toHaveLength(2);
    const n = grafoConMano(g, c);
    expect(n.piezas.find((p) => p.tipo === 'motor-piston')!.posicion[1]).toBeCloseTo(g.piezas.find((p) => p.tipo === 'motor-piston')!.posicion[1] - 0.01, 4);
    expect(dice(tomarYSoltar(n, 'culata')).faltas.map((f) => f.codigo)).toEqual(['sin-tanque']);
  });

  it('en la mano con una medida que no entra, dice cuál la arregla (A3 y A4)', () => {
    const g = tomarYSoltar(soloMotor(armar(['bloque']).grafo), 'ciguenal');
    const probar = (x: GrafoVehiculo, papel: 'piston' | 'biela', medidas: Record<string, number>) => {
      const l = lugarDePapel(x, def, papel)!;
      const mano = new ManoEncaje(() => x, def);
      mano.tomar(`motor-${papel}`, { medidas });
      const r = mano.ponerEn(l.sitio, dedo(l.punto, [1, 0.5, 1]));
      return { no: r.encaje.noEncaja, arreglo: arregloEnMano(x, def, `motor-${papel}`, r.encaje.noEncaja, l.sitio.pieza) };
    };
    const ancho = probar(g, 'piston', { diametro: 60 });
    expect(ancho.no).toMatchObject({ encaja: false, codigo: 'muy-grueso' });
    expect(ancho.arreglo).toEqual({ medida: 'diametro', valor: 50, texto: 'Ponerlo de 50 mm' });
    const corta = probar(tomarYSoltar(g, 'piston'), 'biela', { largo: 75 });
    expect(corta.no).toMatchObject({ encaja: false, codigo: 'lazo', motivo: 'a la biela le faltan 25 mm para llegar al pistón: ponla de 100 mm' });
    expect(corta.arreglo).toEqual({ medida: 'largo', valor: 100, texto: 'Ponerla de 100 mm' });
  });
});

describe('los demás botones', () => {
  const armado = () => conTanque(armar(ORDEN).grafo);
  const uid = (g: GrafoVehiculo, papel: PapelMotor) => g.piezas.find((p) => p.tipo === `motor-${papel}`)!.uid;
  const suelta = (g: GrafoVehiculo, papel: PapelMotor): GrafoVehiculo => {
    const u = uid(g, papel);
    return { ...g, uniones: g.uniones.filter((x) => x.a.pieza !== u && x.b.pieza !== u), piezas: g.piezas.map((p) => (p.uid === u ? { ...p, nombre: 'La mía', posicion: [p.posicion[0] + 0.4, p.posicion[1], p.posicion[2]] } : p)) };
  };

  it.each(['ciguenal', 'biela', 'piston', 'culata'] as const)('juntar: %s, que estaba a 40 cm, vuelve a su lugar con su nombre', (papel) => {
    const g = suelta(armado(), papel);
    const f = falta(g, 'sin-unir');
    expect(f.accion).toEqual({ tipo: 'juntar' });
    const n = unaVez(g, f);
    expect(dice(n).listo).toBe(true);
    expect(n.piezas.map((p) => p.uid)).toEqual(g.piezas.map((p) => p.uid));
    expect(n.piezas.find((p) => p.uid === uid(g, papel))!.nombre).toBe('La mía');
  });

  it('juntar el cigüeñal se lleva su volante', () => {
    const g0 = conVolante(motorAMano());
    const van = new Set<string>([UIDS.ciguenal, UIDS.volante]);
    const g = { ...g0, piezas: g0.piezas.map((p) => (van.has(p.uid) ? { ...p, posicion: [p.posicion[0] + 0.5, p.posicion[1], p.posicion[2]] as [number, number, number] } : p)), uniones: g0.uniones.filter((u) => u.uid !== 'u2' && u.uid !== 'u3') };
    const n = unaVez(g, falta(g, 'sin-unir'));
    expect(n.piezas.find((p) => p.uid === UIDS.volante)!.posicion).toEqual(g0.piezas.find((p) => p.uid === UIDS.volante)!.posicion);
    expect(n.uniones.some((u) => u.uid === 'uv')).toBe(true);
  });

  it('ajustar: la biela corta y el pistón ancho', () => {
    const corta = motorAMano({ largo: 75 });
    const f = falta(corta, 'biela-no-da-la-vuelta');
    expect(f.accion).toMatchObject({ tipo: 'ajustar', medida: 'largo' });
    expect(dice(unaVez(corta, f)).listo).toBe(true);
    const ancho = { ...armado() };
    const g = { ...suelta(ancho, 'piston') };
    g.piezas = g.piezas.map((p) => (p.tipo === 'motor-piston' ? { ...p, medidas: { diametro: 60 } } : p));
    const f2 = dice(g).faltas.find((x) => x.accion?.tipo === 'ajustar')!;
    expect(f2.accion).toEqual({ tipo: 'ajustar', pieza: uid(g, 'piston'), medida: 'diametro', valor: 50 });
    expect(unaVez(g, f2).piezas.find((p) => p.tipo === 'motor-piston')!.medidas).toBeUndefined();
  });

  it('el pistón que pega con el tope se arregla con una medida', () => {
    const g = motorAMano({ carrera: 70, largo: 115 });
    const f = dice(g).faltas[0]!;
    expect(f.codigo).toBe('tope-corta-la-carrera');
    expect(dice(unaVez(g, f)).listo).toBe(true);
  });

  it('cablear: el tanque que ya está', () => {
    const g = { ...armado(), cables: [] };
    const f = falta(g, 'tanque-sin-cable');
    const n = unaVez(g, f);
    expect(n.cables).toMatchObject([{ desde: 'tq', hasta: uid(g, 'bloque') }]);
    expect(dice(n).listo).toBe(true);
  });

  it('poner tanque: en el conjunto, pegado, con cable, sin chocar y sin moverlo si ya está montado', () => {
    const suelto = conMotorSuelto();
    const solo = { ...sin(suelto, 'b1'), anclaBanco: undefined } as GrafoVehiculo;
    for (const g of [suelto, solo]) {
      const n = unaVez(g, falta(g, 'sin-tanque'));
      const t = n.piezas.find((p) => p.tipo === TIPO_TANQUE)!;
      expect(t.conjunto).toBe(ID);
      expect(conQueChoca(n, def, t)).toBeNull();
      expect(n.uniones.some((u) => u.a.pieza === t.uid && u.b.pieza === uid(g, 'bloque'))).toBe(true);
      // Apoya donde apoyaba el motor.
      expect(t.posicion[1] - 0.15).toBeCloseTo(0, 3);
      expect(dice(n).listo).toBe(true);
    }
    const montado = conMotorMontado();
    const r = hacerAccion(montado, def, falta(montado, 'sin-tanque'));
    if (r.ok) expect(r.grafo.piezas.filter((p) => p.tipo.startsWith('motor-'))).toEqual(montado.piezas.filter((p) => p.tipo.startsWith('motor-')));
  });

  it('el que estorba al cigüeñal se ofrece para elegirlo', () => {
    const g = motorAMano();
    g.piezas.push({ uid: 'v9', tipo: 'viga-chica', posicion: [0, 0.58, 0.03], rotacion: [0, 0, 0], enGrilla: false });
    const f = falta(g, 'ciguenal-choca');
    expect(f.accion).toEqual({ tipo: 'elegir', pieza: 'v9' });
    expect(problemaDeFalta({ ...f, accion: { tipo: 'elegir', pieza: 'no' } }, g)).toMatch(/no está/);
    expect(hacerAccion(g, def, f).ok).toBe(false);
  });

  it('todos los códigos tienen botón', () => {
    const vistos = new Map<CodigoFalta, FaltaMotor>();
    const corta = motorAMano({ largo: 75 });
    const choca = motorAMano();
    choca.piezas.push({ uid: 'v9', tipo: 'viga-chica', posicion: [0, 0.58, 0.03], rotacion: [0, 0, 0], enGrilla: false });
    const a = motorAMano();
    for (const g of [sin(a, UIDS.ciguenal), sin(a, UIDS.biela), sin(a, UIDS.piston), sin(a, UIDS.culata), suelta(armado(), 'biela'), corta, motorAMano({ carrera: 70, largo: 115 }), choca, sin(a, UIDS.tanque), { ...a, cables: [] }])
      for (const f of dice(g).faltas) vistos.set(f.codigo, f);
    vistos.set('tanque-vacio', dice(a, { [UIDS.tanque]: 0 }).faltas[0]!);
    expect([...vistos.keys()].sort()).toEqual([...CODIGOS_FALTA].sort());
    for (const [codigo, f] of vistos) expect(f.accion, codigo).toBeTruthy();
  });
});

describe('nunca «Listo» de más', () => {
  it('sin combustible, con el tanque vacío o sin que el juego lo reconozca, no', () => {
    const g = motorAMano();
    expect(dice(g).listo).toBe(true);
    expect(dice(g, { [UIDS.tanque]: 0 }).listo).toBe(false);
    expect(dice(sin(g, UIDS.tanque)).listo).toBe(false);
    for (const u of g.uniones.filter((x) => ['u2', 'u3', 'u4', 'u5', 'u6'].includes(x.uid))) {
      const roto = { ...g, uniones: g.uniones.filter((x) => x !== u) };
      expect(dice(roto).listo, u.uid).toBe(false);
    }
    for (const corrido of [UIDS.biela, UIDS.piston, UIDS.ciguenal]) {
      const m = { ...g, piezas: g.piezas.map((p) => (p.uid === corrido ? { ...p, posicion: [p.posicion[0], p.posicion[1] + 0.03, p.posicion[2]] as [number, number, number] } : p)) };
      if (!motoresArmados(m, def).length) expect(dice(m).listo, corrido).toBe(false);
    }
  });

  it('con dos motores, uno listo y otro no, habla del que falta', () => {
    const g = junto(motorAMano(), sin(motorAMano(), UIDS.biela), 'z', [3, 0, 0]);
    const d = dice(g);
    expect([d.listo, d.aMedias, d.faltas[0]!.codigo]).toEqual([false, 1, 'sin-biela']);
  });

  it('«Completar» y una medida que arrastra piezas entran en un paso cada una', () => {
    const g = sin(motorAMano(), UIDS.biela, UIDS.piston);
    const m = new ModeloVehiculo(structuredClone(g));
    const r = completarMotor(m.grafo, def, falta(m.grafo, 'sin-biela'));
    if (!r.ok) throw new Error(r.motivo);
    m.aplicarConNombre(r.grafo, r.nombre);
    expect(dice(m.grafo).listo).toBe(true);
    const c = cambiarMedida(m.grafo, def, UIDS.bloque, 'diametro', 60);
    if (!c.ok) throw new Error(c.motivo);
    m.aplicarConNombre(c.grafo, c.nombre);
    expect(dice(m.grafo).listo).toBe(true);
    m.deshacer();
    m.deshacer();
    expect(m.grafo.piezas).toEqual(g.piezas);
  });

  it('un vehículo sin bloque de motor no tiene guía', () => {
    expect(diagnosticarConCompletar(grafoVacio(), def)).toBeNull();
    expect(catalogo.datos.piezas.length).toBeGreaterThan(0);
  });
});
