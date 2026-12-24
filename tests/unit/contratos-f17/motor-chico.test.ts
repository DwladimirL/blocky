// F17 · BL-T17-CONTRATOS (D-151, D-152): las seis piezas de motor, el motor de ejemplo y lo que le puede faltar.
import { afterEach, describe, expect, it } from 'vitest';
import { Quaternion, Vector3 } from 'three';
import { cargarCatalogo, CATALOGO_F13 } from '../../../src/catalogo';
import { RANGOS_MOTOR } from '../../../src/catalogo/motor/rangos';
import { definicionConMedidas, erroresDeMedidas, erroresDePieza } from '../../../src/contratos/catalogo';
import type { Uid } from '../../../src/contratos/comunes';
import {
  DIAGNOSTICO_LISTO_EJEMPLO,
  DIAGNOSTICO_SIN_BIELA_EJEMPLO,
  FALTAS_MOTOR_CHICO_EJEMPLO,
  MOTOR_CHICO_EJEMPLO,
  MOTOR_CHICO_EN_CONJUNTO_EJEMPLO,
  motorChico,
  PIEZAS_MOTOR_CHICO_EJEMPLO,
  UIDS_MOTOR_CHICO,
} from '../../../src/contratos/ejemplos';
import {
  CLASE_DE_FALTA,
  CODIGOS_FALTA,
  erroresDeDiagnostico,
  erroresDePiezaMotor,
  MEDIDAS_MOTOR,
  PAPELES_MOTOR,
  papelDeTipo,
  problemaDeFalta,
  rangoBielaMm,
  TIPO_DE_PAPEL,
  type FaltaMotor,
} from '../../../src/contratos/motor-chico';
import { camposUnionBienFormados, type GrafoVehiculo, type PiezaColocada, type Union } from '../../../src/contratos/vehiculo';
import { parejaUnidaBienFormada } from '../../../src/contratos/conectores';
import { candidataEnConector, fijarCerrarLazo, piezaEnLaMano, unionesDeConectores } from '../../../src/editor/conectores/candidatas';
import { conectoresPuestos } from '../../../src/editor/conectores/puestos';
import { motoresArmados } from '../../../src/vehiculo/reconocer-mecanismos';

const ids = new Set(PIEZAS_MOTOR_CHICO_EJEMPLO.map((p) => p.id));
const { obtener: def } = cargarCatalogo({ ...CATALOGO_F13, piezas: [...CATALOGO_F13.piezas.filter((p) => !ids.has(p.id)), ...PIEZAS_MOTOR_CHICO_EJEMPLO] });
const U = UIDS_MOTOR_CHICO;

describe('las seis piezas (D-151)', () => {
  it('cumplen el contrato, y una a la que le falta algo no', () => {
    expect(PIEZAS_MOTOR_CHICO_EJEMPLO.map((p) => papelDeTipo(p.id))).toEqual([...PAPELES_MOTOR]);
    for (const p of PIEZAS_MOTOR_CHICO_EJEMPLO) expect([p.id, ...erroresDePiezaMotor(p), ...erroresDePieza(p)]).toEqual([p.id]);
    const [bloque] = PIEZAS_MOTOR_CHICO_EJEMPLO;
    expect(erroresDePiezaMotor({ ...bloque!, medidas: [], conectores: [], cilindro: undefined })).toHaveLength(3 + 5 + 1);
    expect(papelDeTipo('motor-electrico')).toBeNull();
    expect(papelDeTipo('piston')).toBeNull();
  });
  it('sus medidas caen en los rangos del motor, y una compartida es la misma en las dos piezas', () => {
    for (const papel of PAPELES_MOTOR) expect(erroresDeMedidas(MEDIDAS_MOTOR[papel])).toEqual([]);
    const de = (papel: keyof typeof MEDIDAS_MOTOR, id: string) => MEDIDAS_MOTOR[papel].find((m) => m.id === id)!;
    expect([de('bloque', 'diametro').min, de('bloque', 'diametro').max]).toEqual(RANGOS_MOTOR.diametroMm);
    expect([de('ciguenal', 'carrera').min, de('ciguenal', 'carrera').max]).toEqual(RANGOS_MOTOR.carreraMm);
    const limites = (m: { min: number; max: number; paso: number; porDefecto: number }) => [m.min, m.max, m.paso, m.porDefecto];
    for (const papel of ['piston', 'culata'] as const) expect(limites(de(papel, 'diametro'))).toEqual(limites(de('bloque', 'diametro')));
    for (const papel of ['ciguenal', 'culata'] as const) expect(limites(de(papel, 'tramo'))).toEqual(limites(de('bloque', 'tramo')));
  });
  it('la biela va de 1,6 a 2,2 veces la carrera, y siempre hay una que sirve', () => {
    expect(rangoBielaMm(50)).toEqual([80, 110]);
    expect(rangoBielaMm(120)).toEqual([195, 260]);
    for (let c = 40; c <= 120; c += 5) expect(rangoBielaMm(c), `${c} mm`).not.toBeNull();
    for (const c of [NaN, 0, -50, 300]) expect(rangoBielaMm(c)).toBeNull();
  });
});

const puestos = (g: GrafoVehiculo, uid: Uid) => {
  const p = g.piezas.find((x) => x.uid === uid)!;
  return conectoresPuestos(definicionConMedidas(def(p.tipo)!, p), p).pasantes;
};

describe('el motor de ejemplo', () => {
  it('lo reconoce el juego de hoy, con las medidas de fábrica', () => {
    for (const g of [MOTOR_CHICO_EJEMPLO, MOTOR_CHICO_EN_CONJUNTO_EJEMPLO]) {
      const largo = g === MOTOR_CHICO_EJEMPLO ? 100 : 105;
      const [motor, ...mas] = motoresArmados(g, def);
      expect(mas).toEqual([]);
      expect(motor!.cilindros).toMatchObject([{ cilindro: U.bloque, carreraMm: 50, largoBielaMm: largo, desfaseMm: 0 }]);
      expect(motor!.configuracion.cilindros).toMatchObject([{ diametroMm: 50, carreraMm: 50 }]);
      expect(motor!.ciguenal).toEqual([U.ciguenal, U.volante]);
    }
  });
  it('cada unión es la que dan sus dos conectores, y están donde dice su ancla', () => {
    for (const g of [MOTOR_CHICO_EJEMPLO, motorChico({ carrera: 80, largo: 150, alto: 250 })]) {
      const conPareja = g.uniones.filter((u) => u.conector);
      expect(conPareja).toHaveLength(6);
      for (const u of conPareja) {
        expect([u.uid, parejaUnidaBienFormada(u.conector, u), camposUnionBienFormados(u)]).toEqual([u.uid, true, true]);
        if (u.tipo === 'fija') continue;
        const a = puestos(g, u.a.pieza).find((c) => c.id === u.conector!.a.id)!;
        const b = puestos(g, u.b.pieza).find((c) => c.id === u.conector!.b.id)!;
        const ancla = new Vector3(...u.ancla!);
        const recta = new Vector3(...u.eje!);
        for (const c of [a, b]) expect(c.posicion.clone().sub(ancla).cross(recta).length(), `${u.uid} ${c.id}`).toBeLessThan(1e-6);
      }
    }
  });
  it('hay uno por cada cosa que puede faltar, y señala piezas y conectores que están', () => {
    expect(Object.keys(FALTAS_MOTOR_CHICO_EJEMPLO)).toEqual([...CODIGOS_FALTA]);
    for (const [codigo, { grafo, esperada }] of Object.entries(FALTAS_MOTOR_CHICO_EJEMPLO)) {
      expect(esperada.codigo).toBe(codigo);
      expect(problemaDeFalta({ ...esperada, titulo: 'x', texto: 'x' }, grafo), codigo).toBeNull();
      const p = grafo.piezas.find((x) => x.uid === esperada.pieza)!;
      if (esperada.conector) {
        const c = definicionConMedidas(def(p.tipo)!, p).conectores!.find((x) => x.id === esperada.conector)!;
        const donde = new Vector3(...c.posicion).add(new Vector3(...p.posicion));
        expect(donde.distanceTo(new Vector3(...esperada.punto)), codigo).toBeLessThan(1e-6);
      }
      // Lo que falta de pieza o de unión rompe el lazo o destapa el cilindro; lo demás lo deja reconocido.
      const reconocido = motoresArmados(grafo, def).length;
      const abierto = ['sin-ciguenal', 'sin-biela', 'sin-piston', 'sin-culata', 'sin-unir'].includes(codigo);
      expect(reconocido, codigo).toBe(abierto ? 0 : 1);
    }
  });
  it('el tope que corta la carrera es el que dejan los conectores con esas medidas', () => {
    const u = FALTAS_MOTOR_CHICO_EJEMPLO['tope-corta-la-carrera'].grafo.uniones.find((x) => x.tipo === 'corredera')!;
    expect(u.recorrido).toEqual([-0.015, 0.045]);
    expect(MOTOR_CHICO_EJEMPLO.uniones.find((x) => x.tipo === 'corredera')!.recorrido).toEqual([-0.055, 0.005]);
  });
});

describe('lo que dice la guía (D-152)', () => {
  const g = FALTAS_MOTOR_CHICO_EJEMPLO['sin-biela'].grafo;
  const falta = DIAGNOSTICO_SIN_BIELA_EJEMPLO.faltas[0]!;
  it('los de ejemplo valen', () => {
    expect(erroresDeDiagnostico(DIAGNOSTICO_SIN_BIELA_EJEMPLO, g)).toEqual([]);
    expect(erroresDeDiagnostico(DIAGNOSTICO_LISTO_EJEMPLO, MOTOR_CHICO_EJEMPLO)).toEqual([]);
    expect(Object.keys(CLASE_DE_FALTA)).toEqual([...CODIGOS_FALTA]);
  });
  it('uno que se contradice no vale', () => {
    expect(erroresDeDiagnostico({ ...DIAGNOSTICO_SIN_BIELA_EJEMPLO, listo: true }, g)).toContain('dice listo y le faltan cosas');
    expect(erroresDeDiagnostico({ ...DIAGNOSTICO_SIN_BIELA_EJEMPLO, faltas: [] }, g)).toContain('no está listo y no dice qué le falta');
    expect(erroresDeDiagnostico({ ...DIAGNOSTICO_SIN_BIELA_EJEMPLO, bloque: U.chasis }, g)).toContain('no habla de un bloque de motor');
    expect(erroresDeDiagnostico({ ...DIAGNOSTICO_LISTO_EJEMPLO, cadena: DIAGNOSTICO_SIN_BIELA_EJEMPLO.cadena }, g)).toContain('dice listo y la cadena no está hecha');
    expect(erroresDeDiagnostico({ ...DIAGNOSTICO_SIN_BIELA_EJEMPLO, cadena: [] }, g)).toHaveLength(2);
  });
  it('una falta mal armada dice qué tiene mal', () => {
    const rotas: [Partial<Record<keyof FaltaMotor, unknown>>, string][] = [
      [{ codigo: 'sin-ruedas' }, 'código desconocido'],
      [{ pieza: 'z9' }, 'pieza que no está'],
      [{ con: U.ciguenal }, 'la otra pieza'],
      [{ codigo: 'sin-unir' }, 'con qué pieza'],
      [{ conector: '<b>' }, 'conector'],
      [{ punto: [0, NaN, 0] }, 'dónde'],
      [{ texto: ' ' }, 'frase'],
      [{ accion: { tipo: 'ajustar', pieza: U.ciguenal, medida: 'largo', valor: 80 } }, 'no tiene'],
      [{ accion: { tipo: 'ajustar', pieza: U.ciguenal, medida: 'carrera', valor: 52 } }, 'no vale'],
      [{ completar: { puede: true, piezas: [] } }, 'qué pondría'],
      [{ completar: { puede: false, motivo: '', choca: null } }, 'por qué'],
    ];
    for (const [cambio, motivo] of rotas) expect(problemaDeFalta({ ...falta, ...cambio } as FaltaMotor, g), JSON.stringify(cambio)).toContain(motivo);
  });
});

describe('los enganches del encaje', () => {
  afterEach(() => fijarCerrarLazo(null));
  const pistonEn = (g: GrafoVehiculo): PiezaColocada => g.piezas.find((p) => p.uid === U.piston)!;
  const sinPiston: GrafoVehiculo = FALTAS_MOTOR_CHICO_EJEMPLO['sin-piston'].grafo;
  const biela = puestos(MOTOR_CHICO_EJEMPLO, U.biela).find((c) => c.id === 'cabeza')!;
  const mano = piezaEnLaMano(def, TIPO_DE_PAPEL.piston)!;
  const bulon = mano.pasantes.find((c) => c.id === 'bulon')!;
  const sitio: Parameters<typeof candidataEnConector>[3] = { mano: bulon, puesta: biela, distanciaM: 0, tramoM: 0, resultado: { encaja: true, union: 'bisagra', giraEn: 'puesta' } } as never;
  const op = { base: new Quaternion(), giroGrados: 0, deslizM: null, haciaCamara: new Vector3(0, 0, 1) };

  it('sin nadie que cierre lazos, encaja como siempre; con alguien, va a la pose que da y se une ahí', () => {
    const pose = new Vector3(...pistonEn(MOTOR_CHICO_EJEMPLO).posicion);
    const antes = candidataEnConector(sinPiston, def, mano, sitio, op);
    fijarCerrarLazo(() => null);
    expect(candidataEnConector(sinPiston, def, mano, sitio, op)).toEqual(antes);
    fijarCerrarLazo(() => ({ posicion: pose, giro: new Quaternion(), ignorar: [U.bloque, U.biela, U.ciguenal, U.culata] }));
    const c = candidataEnConector(sinPiston, def, mano, sitio, op);
    expect([c.valida, c.motivo]).toEqual([true, undefined]);
    expect(c.pieza.posicion).toEqual(pistonEn(MOTOR_CHICO_EJEMPLO).posicion);
    expect(c.uniones.map((u: Union) => [u.tipo, u.a.pieza])).toContainEqual(['bisagra', U.biela]);
  });
  it('si el lazo no cierra, no se puede soltar y dice por qué', () => {
    const motivo = 'la biela no llega: alárgala a 80 mm';
    fijarCerrarLazo(() => ({ encaja: false, codigo: 'lazo', motivo }));
    expect(candidataEnConector(sinPiston, def, mano, sitio, op)).toMatchObject({ valida: false, motivo, uniones: [], noEncaja: { codigo: 'lazo', motivo } });
  });
  it('un pistón dentro del cilindro se une a la biela por su bulón y al bloque por su costado (BL-T17-KIT)', () => {
    const { uniones } = unionesDeConectores(sinPiston, def, { ...pistonEn(MOTOR_CHICO_EJEMPLO), uid: 'p9' }, U.biela);
    expect(uniones.map((u) => [u.tipo, u.a.pieza])).toEqual([['bisagra', U.biela], ['corredera', U.bloque]]);
  });
});
