// BL-T18-KIT (D-160): salir a medias y seguir. El kit que se arma se guarda con lo armado, en el plano y en el autoguardado, y al abrirlo la etapa y las piezas son las mismas.
import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { avisosDescartadosAlAbrir } from '../../../src/arranque/planos';
import { leerArmandoDePlano } from '../../../src/contratos/planos';
import { FORMATO_GRAFO, grafoVacio, VERSION_GRAFO, type GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { ponerPieza, resumenDeKit } from '../../../src/kits';
import { AlmacenPlanos, crearPlano } from '../../../src/planos/almacen';
import { AlmacenAutoguardado, Autoguardador, hayQueOfrecer } from '../../../src/planos/autoguardado';
import { kitDeFabrica } from '../../../src/primeros-pasos/kits';
import { leerGrafo } from '../../../src/vehiculo/serializacion';
import { abrir, bien, def } from './ayudas';

const motor = kitDeFabrica('kit-motor')!.crear();
const existe = (t: string) => !!def(t);
/** El motor con sus `n` primeras piezas. */
function aMedias(n: number): GrafoVehiculo {
  const kit = abrir(motor);
  let g: GrafoVehiculo = { ...grafoVacio(), nombre: 'Motor, a medias' };
  for (let i = 0; i < n; i++) g = bien(ponerPieza(kit.enCurso(g, null), def, kit.avance(g).sigue!.pieza)).grafo;
  return g;
}
const leido = (v: unknown): GrafoVehiculo => {
  const r = leerGrafo(structuredClone(v), existe);
  if (!r.ok) throw new Error(r.motivo);
  return r.grafo;
};

describe('un plano a medias', () => {
  it('guarda la referencia y al abrirlo sigue en la misma etapa con las mismas piezas', async () => {
    const almacen = new AlmacenPlanos(new IDBFactory());
    const g = aMedias(5);
    const antes = abrir(motor).avance(g);
    await almacen.guardar(crearPlano(g, 'Motor, a medias', null, 'p1', undefined, motor));
    const p = (await almacen.cargar('p1'))!;
    const armando = leerArmandoDePlano(p, existe);
    if (!armando?.ok) throw new Error('sin kit');
    const luego = abrir(armando.referencia).avance(leido(p.vehiculo));
    expect([luego.etapa, luego.hechas, luego.sigue?.pieza]).toEqual([1, 5, antes.sigue!.pieza]);
    expect(resumenDeKit(leido(p.vehiculo), armando.referencia, def)).toEqual({ clase: 'medias', hechas: 5, total: 7 });
  });

  it('solo se marcan los que traen kit, entero o a medias; uno normal no lleva nada de más', async () => {
    const almacen = new AlmacenPlanos(new IDBFactory());
    const normal = crearPlano(aMedias(2), 'Normal', null, 'n');
    expect('armando' in normal).toBe(false);
    await almacen.guardar(normal);
    await almacen.guardar(crearPlano(motor, 'Entero', null, 'k'));
    await almacen.guardar(crearPlano(aMedias(2), 'A medias', null, 'm', undefined, motor));
    expect((await almacen.conKit()).map((p) => p.id).sort()).toEqual(['k', 'm']);
    expect(resumenDeKit(leido((await almacen.cargar('k'))!.vehiculo), null, def)).toEqual({ clase: 'kit', piezas: 7, etapas: 2 });
  });

  it('un kit con las etapas rotas abre como vehículo normal y lo dice', () => {
    const r = leerGrafo({ formato: FORMATO_GRAFO, version: VERSION_GRAFO, grafo: { ...structuredClone(motor), kit: { etapas: 'x' } } }, existe);
    expect(r.ok && r.grafo.kit).toBeUndefined();
    expect(avisosDescartadosAlAbrir(r).join()).toMatch(/instrucciones por etapas no se pudieron leer/);
  });
});

describe('el autoguardado', () => {
  const montar = () => {
    const almacen = new AlmacenAutoguardado(new IDBFactory());
    const estado: { grafo: GrafoVehiculo; armando: GrafoVehiculo | null } = { grafo: aMedias(3), armando: null };
    const guardador = new Autoguardador(almacen, () => estado.grafo, { armando: () => estado.armando });
    const guardar = async () => {
      guardador.cambio();
      await guardador.ya();
      return almacen.leer();
    };
    return { estado, guardar };
  };

  it('abrir y cerrar el kit se guardan aunque el vehículo sea el mismo', async () => {
    const { estado, guardar } = montar();
    expect((await guardar())!.armando).toBeUndefined();
    estado.armando = motor;
    const a = await guardar();
    expect(leerArmandoDePlano(a!, existe)?.ok).toBe(true);
    estado.armando = null;
    expect((await guardar())!.armando).toBeUndefined();
  });

  it('un kit recién abierto, sin piezas, también se ofrece; un taller vacío no', async () => {
    const { estado, guardar } = montar();
    estado.grafo = grafoVacio();
    expect(hayQueOfrecer(await guardar(), aMedias(1))).toBe(false);
    estado.armando = motor;
    expect(hayQueOfrecer(await guardar(), aMedias(1))).toBe(true);
  });
});
