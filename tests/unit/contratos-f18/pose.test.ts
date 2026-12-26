// F18 · BL-T18-CONTRATOS (D-162): la clase `pose` de la mano. La pieza queda con la pose y las uniones que trae, en un solo paso de Deshacer; nada de lo de antes cambia.
import { describe, expect, it } from 'vitest';
import { cargarCatalogo, CATALOGO_F13 } from '../../../src/catalogo';
import { KIT_MOTOR_EJEMPLO, SITIO_PISTON_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { SitioKit } from '../../../src/contratos/kit';
import { vehiculoParcial, type GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { ManoEncaje, type SitioPose } from '../../../src/editor/conectores/mano';
import { ModeloVehiculo } from '../../../src/vehiculo/modelo';
import { dedo } from '../encaje-f16/ayudas';

const def = cargarCatalogo(CATALOGO_F13).obtener;
const { armado, sitio } = SITIO_PISTON_EJEMPLO;
const pose = (s: SitioKit, pieza: string | null = s.uniones[0]?.a.pieza ?? null): SitioPose => ({ tipo: 'pose', pieza, colocada: s.pieza, uniones: s.uniones, controles: s.controles, ignorar: s.ignorar });
const LEJOS = dedo([5, 5, 5]);

function conLaMano(g: GrafoVehiculo, tipo: string, s: SitioPose, medidas?: Record<string, number>) {
  const m = new ModeloVehiculo(structuredClone(g));
  // Una pieza de un conjunto se pone con su mesa abierta: afuera, el modelo la toma por una copia y le da un conjunto nuevo.
  if (s.colocada.conjunto) m.abrirMesa({ id: s.colocada.conjunto, nombre: 'Motor' });
  const mano = new ManoEncaje(() => m.vista as GrafoVehiculo, def);
  mano.tomar(tipo, medidas ? { medidas } : undefined);
  return { m, mano, r: mano.ponerEn(s, LEJOS) };
}
const conPiston = () => conLaMano(armado, 'motor-piston', pose(sitio), { diametro: 70 });

describe('la pose de la mano', () => {
  it('pone la pieza tal cual, con sus uniones, en un paso de Deshacer', () => {
    const { m, mano, r } = conPiston();
    expect(r.candidata).toMatchObject({ valida: true, pieza: sitio.pieza, uniones: sitio.uniones, controles: [], noEncaja: null, objetivo: { pieza: 'm1', punto: 'cilindro' } });
    expect(r.encaje).toMatchObject({ estado: 'cuadricula', union: 'corredera', noEncaja: null });
    expect(mano.estaGuiada).toBe(true);
    const antes = structuredClone(m.grafo);
    const c = r.candidata!;
    m.colocar(c.pieza, c.uniones, c.controles);
    expect(m.grafo.piezas).toEqual([...antes.piezas, sitio.pieza]);
    expect(m.grafo.uniones).toEqual([...antes.uniones, ...sitio.uniones]);
    m.deshacer();
    expect(m.grafo).toEqual(antes);
  });
  it('de pieza en pieza, en el orden de las etapas, da el mismo vehículo', () => {
    const G = KIT_MOTOR_EJEMPLO;
    const m = new ModeloVehiculo({ ...G, piezas: [], uniones: [], cables: [], controles: [], conjuntos: undefined, kit: undefined, anclaBanco: undefined } as GrafoVehiculo);
    let mesa: string | undefined;
    // En la mesa la mano solo ve el conjunto, como en el juego.
    const mano = new ManoEncaje(() => (mesa ? vehiculoParcial(m.vista as GrafoVehiculo, (p) => p.conjunto === mesa) : (m.vista as GrafoVehiculo)), def);
    for (const uid of G.kit!.etapas.flatMap((e) => e.piezas)) {
      const hay = new Set(m.vista.piezas.map((p) => p.uid));
      const colocada = G.piezas.find((p) => p.uid === uid)!;
      mesa = colocada.conjunto;
      if (mesa) m.abrirMesa({ id: mesa, nombre: 'Motor' });
      const uniones = G.uniones.filter((u) => (u.a.pieza === uid && hay.has(u.b.pieza)) || (u.b.pieza === uid && hay.has(u.a.pieza)));
      mano.tomar(colocada.tipo, colocada.medidas ? { medidas: colocada.medidas } : undefined);
      const c = mano.ponerEn({ tipo: 'pose', pieza: null, colocada, uniones, ignorar: [...hay], afuera: ['b1', 't1'] }, LEJOS).candidata!;
      expect(c.valida, `${uid}: ${c.motivo}`).toBe(true);
      m.colocar(c.pieza, c.uniones, c.controles);
    }
    expect(m.grafo.piezas).toEqual(G.piezas);
    expect([...m.grafo.uniones].sort((a, b) => a.uid.localeCompare(b.uid))).toEqual(G.uniones);
    // Sin decir los controles, van los de fábrica de su categoría.
    expect(m.grafo.controles).toEqual(G.controles);
  });
  it('si choca, no vale y dice con quién; lo que se cruza a propósito se ignora', () => {
    // El tanque, corrido hasta quedar medio metido en el chasis.
    const tanque = { ...KIT_MOTOR_EJEMPLO.piezas.find((p) => p.uid === 't1')!, uid: 't9' };
    const metido: SitioPose = { tipo: 'pose', pieza: null, colocada: { ...tanque, posicion: [0.25, 0.25, 0] }, uniones: [] };
    expect(conLaMano(armado, tanque.tipo, { ...metido, ignorar: ['b1'] }).r.candidata).toMatchObject({ valida: true });
    const c = conLaMano(armado, tanque.tipo, metido).r;
    expect(c.candidata).toMatchObject({ valida: false, motivo: 'choca con otra pieza' });
    expect(c.encaje.noEncaja).toMatchObject({ codigo: 'choca', con: 'b1' });
  });
  it('si el vehículo cambió y ya no se puede tal cual, no vale y dice por qué', () => {
    const { m, mano } = conPiston();
    m.quitar('d1');
    expect(mano.recalcular().candidata).toMatchObject({ valida: false, motivo: 'falta una pieza a la que se une' });
    m.deshacer();
    expect(mano.recalcular().candidata).toMatchObject({ valida: true });
    m.colocar(sitio.pieza, sitio.uniones, []);
    expect(mano.recalcular().candidata).toMatchObject({ valida: false, motivo: 'esa pieza ya está puesta' });
  });
  it('de otro tipo que la de la mano no ofrece nada; sin uniones, se apoya donde dice', () => {
    expect(conLaMano(armado, 'motor-culata', pose(sitio)).r.candidata).toBeNull();
    const suelta = { ...sitio, pieza: { uid: 'x1', tipo: 'bloque', posicion: [3, 0.25, 0], rotacion: [0, 0, 0], enGrilla: true }, uniones: [], ignorar: [] } as SitioKit;
    const r = conLaMano(armado, 'bloque', pose(suelta)).r;
    expect(r.candidata).toMatchObject({ valida: true, uniones: [], objetivo: null });
    expect(r.encaje).toMatchObject({ estado: 'superficie', union: null });
  });
  it('R y las flechas no la mueven; el dedo, «Siguiente» u otra medida la sueltan de ahí', () => {
    const { mano } = conPiston();
    const quieta = structuredClone(mano.resultado!.candidata!.pieza);
    mano.girar(90);
    expect(mano.mover([1, 0, 0])).toBeNull();
    expect([mano.resultado!.candidata!.pieza, mano.estaGuiada]).toEqual([quieta, true]);
    for (const soltar of [(x: ManoEncaje) => x.apuntar(LEJOS), (x: ManoEncaje) => x.cambiarExtras({ medidas: { diametro: 60 } })]) {
      const otra = conPiston().mano;
      soltar(otra);
      expect([otra.estaGuiada, otra.resultado!.encaje.estado]).toEqual([false, 'lejos']);
    }
    mano.siguiente(1, LEJOS);
    expect(mano.estaGuiada).toBe(false);
    expect(mano.resultado!.candidata!.pieza.uid).not.toBe('p1');
  });
  it('no cambia lo que se le pasó', () => {
    const s = pose(structuredClone(sitio));
    const r = conLaMano(armado, 'motor-piston', s, { diametro: 70 }).r;
    r.candidata!.pieza.posicion[0] = 9;
    r.candidata!.uniones.length = 0;
    expect(s).toEqual(pose(sitio));
  });
});
