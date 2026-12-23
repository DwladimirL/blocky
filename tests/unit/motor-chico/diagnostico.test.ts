// F17 (D-152): qué le falta al motor, en qué orden y de cuál habla; y que «listo» nunca salga de un lazo que no da la vuelta.
import { describe, expect, it } from 'vitest';
import type { Uid } from '../../../src/contratos/comunes';
import { DIAGNOSTICO_LISTO_EJEMPLO, DIAGNOSTICO_SIN_BIELA_EJEMPLO, FALTAS_MOTOR_CHICO_EJEMPLO, MOTOR_CHICO_EJEMPLO } from '../../../src/contratos/ejemplos';
import { CODIGOS_FALTA, erroresDeDiagnostico, type CodigoFalta } from '../../../src/contratos/motor-chico';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { diagnosticarConCompletar } from '../../../src/vehiculo/completar-motor';
import { diagnosticarMotor } from '../../../src/vehiculo/guia-motor';
import { def, defEjemplo, junto, motorAMano, sin, UIDS, type MedidasMotor } from './ayudas';

const codigos = (g: GrafoVehiculo, op?: Parameters<typeof diagnosticarMotor>[2]) => diagnosticarMotor(g, def, op)!.faltas.map((f) => f.codigo);
const mover = (g: GrafoVehiculo, uid: Uid, y: number): GrafoVehiculo => ({ ...g, piezas: g.piezas.map((p) => (p.uid === uid ? { ...p, posicion: [p.posicion[0], p.posicion[1] + y, p.posicion[2]] } : p)) });
const cubo = (g: GrafoVehiculo): GrafoVehiculo => ({
  ...g,
  piezas: [...g.piezas, { uid: 'x1', tipo: 'bloque', posicion: [0.06, 0.58, 0], rotacion: [0, 0, 0], enGrilla: false, parametros: { escala: [0.1, 0.1, 0.1], ahusado: 0, densidadKgM3: 700 } }],
});

/** Un motor con las piezas del juego para cada código, y la acción que lo arregla. */
const CASOS: Record<CodigoFalta, { grafo: GrafoVehiculo; litros?: Record<Uid, number>; accion: unknown }> = {
  'sin-ciguenal': { grafo: sin(motorAMano(), UIDS.ciguenal), accion: { tipo: 'tomar', papel: 'ciguenal' } },
  'sin-biela': { grafo: sin(motorAMano(), UIDS.biela), accion: { tipo: 'tomar', papel: 'biela' } },
  'sin-piston': { grafo: sin(motorAMano(), UIDS.piston), accion: { tipo: 'tomar', papel: 'piston' } },
  'sin-culata': { grafo: sin(motorAMano(), UIDS.culata), accion: { tipo: 'tomar', papel: 'culata' } },
  'sin-unir': { grafo: { ...motorAMano(), uniones: motorAMano().uniones.filter((u) => u.uid !== 'u4') }, accion: { tipo: 'juntar' } },
  'biela-no-da-la-vuelta': { grafo: motorAMano({ carrera: 80, largo: 100, alto: 230 }), accion: { tipo: 'ajustar', pieza: UIDS.biela, medida: 'largo', valor: 130 } },
  'tope-corta-la-carrera': { grafo: motorAMano({ largo: 110, alto: 120 }), accion: { tipo: 'ajustar', pieza: UIDS.bloque, medida: 'alto', valor: 155 } },
  'ciguenal-choca': { grafo: cubo(motorAMano()), accion: { tipo: 'elegir', pieza: 'x1' } },
  'sin-tanque': { grafo: sin(motorAMano(), UIDS.tanque), accion: { tipo: 'poner-tanque' } },
  'tanque-sin-cable': { grafo: { ...motorAMano(), cables: [] }, accion: { tipo: 'cablear' } },
  'tanque-vacio': { grafo: motorAMano(), litros: { [UIDS.tanque]: 0 }, accion: { tipo: 'llenar' } },
};

describe('una falta de cada una', () => {
  it.each(CODIGOS_FALTA.map((c) => [c]))('%s, con las piezas del juego', (codigo) => {
    const { grafo, litros, accion } = CASOS[codigo];
    const antes = JSON.stringify(grafo);
    const d = diagnosticarMotor(grafo, def, litros ? { litros } : {})!;
    expect(erroresDeDiagnostico(d, grafo)).toEqual([]);
    expect(d.faltas[0]!.codigo).toBe(codigo);
    expect(d.faltas).toHaveLength(1);
    expect(d.listo).toBe(false);
    if (codigo !== 'tope-corta-la-carrera') expect(d.faltas[0]!.accion).toEqual(accion);
    else expect(d.faltas[0]!.accion).toMatchObject({ tipo: 'ajustar' });
    expect(JSON.stringify(grafo)).toBe(antes);
  });

  it.each(CODIGOS_FALTA.map((c) => [c]))('%s, con el ejemplo del contrato: la misma pieza, conector y punto', (codigo) => {
    const { grafo, esperada, litros } = FALTAS_MOTOR_CHICO_EJEMPLO[codigo];
    const d = diagnosticarMotor(grafo, defEjemplo, litros ? { litros } : {})!;
    expect(erroresDeDiagnostico(d, grafo)).toEqual([]);
    const { codigo: c, pieza, con, conector, punto } = d.faltas[0]!;
    expect({ codigo: c, pieza, con, conector }).toEqual({ codigo: esperada.codigo, pieza: esperada.pieza, con: esperada.con, conector: esperada.conector });
    punto.forEach((x, i) => expect(x).toBeCloseTo(esperada.punto[i]!, 4));
  });

  it('el diagnóstico entero del contrato, listo y sin biela', () => {
    expect(diagnosticarConCompletar(MOTOR_CHICO_EJEMPLO, defEjemplo)).toEqual(DIAGNOSTICO_LISTO_EJEMPLO);
    expect(diagnosticarConCompletar(FALTAS_MOTOR_CHICO_EJEMPLO['sin-biela'].grafo, defEjemplo)).toEqual(DIAGNOSTICO_SIN_BIELA_EJEMPLO);
  });

  it('lo que propone cambiar lo arregla de verdad', () => {
    for (const codigo of ['biela-no-da-la-vuelta', 'tope-corta-la-carrera'] as const) {
      const casos: MedidasMotor[] = codigo === 'biela-no-da-la-vuelta' ? [{ carrera: 80, largo: 100, alto: 230 }, { carrera: 120, largo: 150, alto: 350 }] : [{ largo: 110, alto: 120 }, { carrera: 40, largo: 65, alto: 200 }, { carrera: 80, largo: 175, alto: 200 }];
      for (const op of casos) {
        const f = diagnosticarMotor(motorAMano(op), def)!.faltas[0]!;
        expect(f.codigo, JSON.stringify(op)).toBe(codigo);
        const a = f.accion!;
        if (a.tipo !== 'ajustar') throw new Error('no propone una medida');
        expect(codigos(motorAMano({ ...op, [a.medida]: a.valor })), `${JSON.stringify(op)} → ${a.medida} ${a.valor}`).toEqual([]);
        expect(f.texto).toContain(`${a.valor} mm`);
      }
    }
  });
});

describe('el orden y de quién habla', () => {
  it('sin nada más que el bloque, dice las piezas en el orden en que se arman y la cadena empieza en el cigüeñal', () => {
    const g = sin(motorAMano(), UIDS.ciguenal, UIDS.biela, UIDS.piston, UIDS.culata, UIDS.tanque);
    const d = diagnosticarMotor(g, def)!;
    expect(d.faltas.map((f) => f.codigo)).toEqual(['sin-ciguenal', 'sin-biela', 'sin-piston', 'sin-culata', 'sin-tanque']);
    expect(d.cadena.map((c) => c.estado)).toEqual(['ahora', 'pendiente', 'pendiente', 'pendiente', 'pendiente', 'pendiente']);
    expect(erroresDeDiagnostico(d, g)).toEqual([]);
  });

  it('el choque del cigüeñal va antes que el tanque', () => {
    expect(codigos(cubo(sin(motorAMano(), UIDS.tanque)))).toEqual(['ciguenal-choca', 'sin-tanque']);
  });

  it('sin bloque de motor no dice nada, y una unión rota cuenta como que falta', () => {
    expect(diagnosticarMotor(sin(motorAMano(), UIDS.bloque), def)).toBeNull();
    const g = motorAMano();
    const rota = { ...g, uniones: g.uniones.map((u) => (u.uid === 'u3' ? { ...u, rota: true as never } : u)) };
    expect(codigos(rota)[0]).toBe('sin-unir');
  });

  it('una pieza suelta del mismo motor es «falta unir», con los milímetros que las separan', () => {
    const g = motorAMano();
    const suelta = mover({ ...g, uniones: g.uniones.filter((u) => u.uid !== 'u2' && u.uid !== 'u3') }, UIDS.ciguenal, -0.02);
    const f = diagnosticarMotor(suelta, def)!.faltas;
    expect(f.map((x) => [x.codigo, x.pieza, x.con])).toEqual([['sin-unir', 'm1', 'c1'], ['sin-unir', 'c1', 'd1']]);
    expect(f[0]!.texto).toContain('20 mm');
  });

  it('con dos motores a medias habla del que está cerca, y cuenta los dos', () => {
    const g = junto(sin(motorAMano(), UIDS.biela), sin(motorAMano(), UIDS.culata), 'z', [1, 0, 0]);
    expect(diagnosticarMotor(g, def, { cerca: 'c1' })).toMatchObject({ bloque: 'm1', aMedias: 2, faltas: [{ codigo: 'sin-biela' }] });
    expect(diagnosticarMotor(g, def, { cerca: 'zp1' })).toMatchObject({ bloque: 'zm1', aMedias: 2, faltas: [{ codigo: 'sin-culata' }] });
    // El tanque no es del motor: vale la distancia.
    expect(diagnosticarMotor(g, def, { cerca: 'zt1' })!.bloque).toBe('zm1');
    for (const cerca of [...g.piezas.map((p) => p.uid), 'no-esta']) expect(erroresDeDiagnostico(diagnosticarMotor(g, def, { cerca })!, g), cerca).toEqual([]);
  });

  it('con uno listo y otro a medias, habla del que está a medias', () => {
    const g = junto(motorAMano(), sin(motorAMano(), UIDS.piston), 'z', [1, 0, 0]);
    expect(diagnosticarMotor(g, def)).toMatchObject({ bloque: 'zm1', listo: false, aMedias: 1 });
    expect(diagnosticarMotor(g, def, { cerca: 'd1' })).toMatchObject({ bloque: 'm1', listo: true, aMedias: 1 });
  });

  it('quitar cualquier pieza o cualquier unión de un motor listo deja de decir listo', () => {
    const g = motorAMano();
    expect(diagnosticarMotor(g, def)!.listo).toBe(true);
    for (const uid of Object.values(UIDS).filter((u) => ![UIDS.chasis, UIDS.bloque, UIDS.volante].includes(u as never))) {
      const d = diagnosticarMotor(sin(g, uid), def)!;
      expect(d.listo, uid).toBe(false);
      expect(erroresDeDiagnostico(d, sin(g, uid)), uid).toEqual([]);
    }
    for (const u of g.uniones.filter((x) => !['u1', 'u7'].includes(x.uid))) expect(diagnosticarMotor({ ...g, uniones: g.uniones.filter((x) => x !== u) }, def)!.listo, u.uid).toBe(false);
  });
});
