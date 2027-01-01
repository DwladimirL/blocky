// F24 · BL-T24-CONTRATOS (criterio 12): el motor propio de una pieza, con su sonido, sigue entero por cada camino por el que un vehículo o una parte de él se guarda, se manda o se copia.
import { describe, expect, it } from 'vitest';
import { CARRO_MOTOR_PROPIO_EJEMPLO, MOTORES_PROPIOS_EJEMPLO, MOTOR_CON_TONO_EJEMPLO, UID_MOTOR_PROPIO_EJEMPLO } from '../../../src/contratos/ejemplos/motor-propio';
import { ID_PIEZA_MOTOR_PROPIO, motivoDescartesF24, type MotorPropio } from '../../../src/contratos/motor-propio';
import { leerVehiculoDePlano } from '../../../src/contratos/planos';
import type { ConvoyEnVia } from '../../../src/contratos/rieles';
import type { GrafoSerializado, GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { copiarGrupo, copiarPieza, pegarGrupo } from '../../../src/editor/copiar';
import { duplicarGrupo } from '../../../src/editor/grupo';
import { aplicarEspejo, duplicarVolteado } from '../../../src/editor/simetria';
import { guardarComoPieza } from '../../../src/ensambles/guardar';
import { montarEnVacio } from '../../../src/ensambles/montar';
import { crearPlano } from '../../../src/planos/almacen';
import { crearEnlace, leerEnlace, planoDelFragmento } from '../../../src/planos/enlace';
import { armarGrafoConvoy } from '../../../src/rieles/convoy';
import { puntosEnVehiculo } from '../../../src/vehiculo/geometria';
import { aTexto } from '../../../src/vehiculo/serializacion';
import { def, existe } from '../planos-f19/simular';

const CARRO = CARRO_MOTOR_PROPIO_EJEMPLO;
const M = UID_MOTOR_PROPIO_EJEMPLO;
const MOTOR = MOTOR_CON_TONO_EJEMPLO;
const motores = (g: { piezas: readonly { motorPropio?: MotorPropio }[] }) => g.piezas.flatMap((p) => (p.motorPropio ? [p.motorPropio] : []));
/** Un motor solo, a un lado del plano del espejo. */
const ALADO: GrafoVehiculo = { nombre: 'uno', piezas: [{ uid: M, tipo: ID_PIEZA_MOTOR_PROPIO, posicion: [1, 1, 0], rotacion: [0, 0, 0], enGrilla: false, motorPropio: MOTOR }], uniones: [], cables: [], controles: [] };

describe('el motor propio y su sonido siguen enteros', () => {
  it('el carro de ejemplo está bien armado: cada unión del motor junta dos puntos que están en el mismo sitio', () => {
    const punto = (uid: string, id: string) => {
      const p = CARRO.piezas.find((x) => x.uid === uid)!;
      return puntosEnVehiculo(def(p.tipo)!, p).find((x) => x.id === id)!.posicion.toArray();
    };
    const [giro, acople] = [punto(M, 'giro'), punto('a1', 'z+')];
    giro.forEach((x, i) => expect(x).toBeCloseTo(acople[i]!, 3));
    expect(punto(M, 'apoyo-1')[1]).toBeCloseTo(punto('b4', 'y+')[1], 3);
  });
  it('por un archivo', () => {
    const r = leerVehiculoDePlano({ vehiculo: JSON.parse(aTexto(CARRO)) as GrafoSerializado }, existe);
    if (!r.ok) throw new Error(r.motivo);
    expect(r.grafo).toEqual(CARRO);
    expect(r.faltantes).toEqual([]);
    expect(motivoDescartesF24(r)).toBe('');
  });
  it('por un plano guardado', () => {
    const r = leerVehiculoDePlano(JSON.parse(JSON.stringify(crearPlano(CARRO, 'x', null))) as never, existe);
    expect(r.ok && r.grafo.piezas).toEqual(CARRO.piezas);
  });
  it('por un enlace, también roto', async () => {
    const roto = { ...CARRO, piezas: CARRO.piezas.map((p) => (p.uid === M ? { ...p, motorPropioRoto: { causa: 'Se partió <una> biela & "ya".' } } : p)) };
    for (const g of [CARRO, roto]) {
      const e = await crearEnlace(g, 'https://ejemplo.test/juego/', existe);
      if (!e.ok) throw new Error(e.motivo);
      const r = await leerEnlace(planoDelFragmento(new URL(e.enlace).hash)!, existe);
      if (!r.ok) throw new Error(r.motivo);
      expect(r.lectura.grafo).toEqual(g);
      expect(r.lectura.descartesF24).toBeUndefined();
    }
  });
  it('al copiar una pieza', () => {
    const r = copiarPieza(CARRO, def, M);
    expect(r.ok && r.copia.extras).toEqual({ motorPropio: MOTOR });
  });
  it('al copiar y pegar un grupo', () => {
    const c = copiarGrupo(CARRO, def, ['b4', M]);
    if (!c.ok) throw new Error(c.motivo);
    const r = pegarGrupo(CARRO, def, c.copia, { punto: [20, 0, 0], normal: [0, 1, 0] } as never);
    expect(r.ok).toBe(true);
    expect(motores(r.grafo)).toEqual([MOTOR, MOTOR]);
  });
  it('al duplicar un grupo', () => {
    const r = duplicarGrupo(CARRO, def, CARRO.piezas.map((p) => p.uid), [10, 0, 0]);
    expect(r.ok).toBe(true);
    expect(motores(r.grafo)).toEqual([MOTOR, MOTOR]);
  });
  it('al duplicar volteado', () => {
    const r = duplicarVolteado(ALADO, def, [M]);
    expect(r.ok).toBe(true);
    expect(motores(r.grafo)).toEqual([MOTOR, MOTOR]);
  });
  it('con el espejo: al ponerla, al cambiar el motor y al quitárselo', () => {
    const vacio = { ...ALADO, piezas: [] };
    const puesta = aplicarEspejo(vacio, ALADO, def);
    expect(motores(puesta.grafo)).toEqual([MOTOR, MOTOR]);
    const con = (motor: MotorPropio | undefined) => {
      const g = structuredClone(puesta.grafo);
      const p = g.piezas.find((x) => x.uid === M)!;
      if (motor) p.motorPropio = motor;
      else delete p.motorPropio;
      return motores(aplicarEspejo(puesta.grafo, g, def).grafo);
    };
    const otro = MOTORES_PROPIOS_EJEMPLO.dosTiempos;
    expect(con(otro)).toEqual([otro, otro]);
    expect(con({ ...MOTOR, tono: undefined } as MotorPropio).map((m) => m.tono)).toEqual([undefined, undefined]);
    expect(con(undefined)).toEqual([]);
  });
  it('en un conjunto, guardado como pieza y vuelto a poner', () => {
    const g: GrafoVehiculo = { ...CARRO, conjuntos: [{ id: 'k1', nombre: 'Motor', posicion: [0, 0, 1], rotacion: [0, 0, 0] }], piezas: CARRO.piezas.map((p) => (p.uid === M || p.uid === 'b4' ? { ...p, conjunto: 'k1' } : p)) };
    const r = leerVehiculoDePlano({ vehiculo: JSON.parse(aTexto(g)) as GrafoSerializado }, existe);
    expect(r.ok && r.grafo).toEqual(g);
    const e = guardarComoPieza(g, def, ['b4', M], 'Mi motor');
    if (!e.ok) throw new Error(e.motivo);
    const puesto = montarEnVacio({ ...ALADO, piezas: [] }, def, JSON.parse(JSON.stringify(e.ensamble)));
    expect(puesto.ok && motores(puesto.grafo)).toEqual([MOTOR]);
  });
  it('en cada vagón de un tren', () => {
    const convoy = { creaciones: [{ id: 'a', plano: null }, { id: 'b', plano: 'p' }] } as unknown as ConvoyEnVia;
    const { grafo } = armarGrafoConvoy(convoy, CARRO, () => CARRO);
    expect(motores(grafo)).toEqual([MOTOR, MOTOR]);
  });
});
