// BL-T18-INSTRUCCIONES (D-163): el orden propuesto y los cambios de etapa. Ninguna pieza se pierde, ninguna etapa mezcla un conjunto y Deshacer deja el vehículo idéntico.
import { describe, expect, it, vi } from 'vitest';
import type { EtapaKit } from '../../../src/contratos/kit';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { conQuienSeJunta, enElAire, juntarEtapas, llevarAEtapa, nombrarEtapa, partirEtapa, pasarDeEtapa, piezasPorEtapa, proponerEtapas, type CambioEtapas } from '../../../src/kits';
import { ModeloVehiculo } from '../../../src/vehiculo/modelo';
import { carro, carroConMotor, def, enKit, errores, grande, locomotora, motor, sinVecinaPuesta, VEHICULOS } from './ayudas';

const bien = (r: CambioEtapas): EtapaKit[] => {
  if (!r.ok) throw new Error(r.motivo);
  return r.etapas;
};
const motivo = (r: CambioEtapas) => (r.ok ? null : r.motivo);
const deA = (g: GrafoVehiculo, ...piezas: string[][]): EtapaKit[] => piezas.map((p, i) => ({ id: `e${i}`, nombre: `Etapa ${i + 1}`, piezas: p.length ? p : g.piezas.map((x) => x.uid).filter((u) => !piezas.flat().includes(u)) }));

describe('el orden propuesto', () => {
  it.each(VEHICULOS)('%s: todas las piezas, siempre algo unido a lo ya puesto y sin mezclar conjuntos', (_, crear) => {
    const g = crear();
    const antes = JSON.stringify(g);
    const etapas = proponerEtapas(g, def);
    expect(errores(g, etapas)).toEqual([]);
    expect(sinVecinaPuesta(g, etapas)).toEqual([]);
    expect(etapas.map((_, i) => enElAire(g, etapas, i))).toEqual(etapas.map(() => null));
    expect(etapas.map((e) => e.nombre)).toEqual(etapas.map((_, i) => `Etapa ${i + 1}`));
    expect(Math.max(...etapas.map((e) => e.piezas.length))).toBeLessThanOrEqual(piezasPorEtapa(g.piezas.length));
    expect(JSON.stringify(g)).toBe(antes);
    expect(proponerEtapas(g, def)).toEqual(etapas);
  });

  it('el motor empieza por su bloque y sigue por lo que gira; el carro, por el piso', () => {
    expect(proponerEtapas(motor(), def).map((e) => e.piezas)).toEqual([['m1', 'm2', 'm3', 'm4'], ['m5', 'm6', 't1']]);
    const c = proponerEtapas(carro(), def);
    expect(c.map((e) => e.piezas.length)).toEqual([6, 6]);
    expect([...c[0]!.piezas].sort()).toEqual(['b1', 'b2', 'b3', 'b4', 'b5', 'b6']);
  });

  it('con más de 72 piezas hay unas 12 etapas', () => {
    expect([6, 72, 73, 100, 1500].map(piezasPorEtapa)).toEqual([6, 6, 7, 9, 125]);
    expect(proponerEtapas(grande(), def)).toHaveLength(12);
  });

  it('un grupo suelto empieza su propia etapa, después del vehículo', () => {
    const g = carro();
    g.piezas.push({ uid: 's1', tipo: 'bloque', posicion: [5, 0.25, 5], rotacion: [0, 0, 0], enGrilla: true }, { uid: 's2', tipo: 'bloque', posicion: [5.5, 0.25, 5], rotacion: [0, 0, 0], enGrilla: true });
    g.uniones.push({ uid: 'us', tipo: 'fija', a: { pieza: 's1', punto: 'x+' }, b: { pieza: 's2', punto: 'x-' } });
    const etapas = proponerEtapas(g, def);
    expect(etapas.at(-1)!.piezas).toEqual(['s1', 's2']);
    expect(enElAire(g, etapas, etapas.length - 1)).toBeNull();
    expect(errores(g, etapas)).toEqual([]);
  });

  it('lo que cuelga de un conjunto lo espera', () => {
    const uids = proponerEtapas(carroConMotor(), def).flatMap((e) => e.piezas);
    expect(uids.at(-1)).toBe('techo');
    expect(proponerEtapas({ ...carro(), piezas: [], uniones: [] }, def)).toEqual([]);
  });
});

describe('cambiar las etapas', () => {
  const g = carroConMotor();
  const etapas = proponerEtapas(g, def);
  const delMotor = etapas.findIndex((e) => e.piezas.includes('xm1'));

  it('pasa una pieza a la etapa de al lado y conserva todas', () => {
    const u = etapas[0]!.piezas.at(-1)!;
    const r = bien(pasarDeEtapa(g, etapas, u, 1));
    expect(r[1]!.piezas[0]).toBe(u);
    expect(errores(g, r)).toEqual([]);
    expect(bien(pasarDeEtapa(g, r, u, -1))).toEqual(etapas);
    expect(motivo(pasarDeEtapa(g, etapas, u, -1))).toBe('Ya está en la primera etapa.');
  });

  it('una de afuera salta las etapas del motor; una del motor no sale de ellas', () => {
    const r = bien(pasarDeEtapa(g, etapas, 'techo', -1));
    expect(r[delMotor - 1]!.piezas.at(-1)).toBe('techo');
    expect(errores(g, r)).toEqual([]);
    expect(motivo(pasarDeEtapa(g, etapas, 'xm1', -1))).toBe('Es del motor: va en una etapa del motor.');
    expect(motivo(llevarAEtapa(g, etapas, 'xm1', 0))).toBe('Es del motor: va en una etapa del motor.');
    expect(motivo(llevarAEtapa(g, etapas, 'techo', delMotor))).toBe('Esa etapa es del motor: solo lleva sus piezas.');
    expect(errores(g, bien(pasarDeEtapa(g, etapas, 'xm1', 1)))).toEqual([]);
  });

  it('parte después de la pieza y las numeradas siguen en orden', () => {
    const u = etapas[0]!.piezas[1]!;
    const r = bien(partirEtapa(g, etapas, u));
    expect(r.slice(0, 2).map((e) => e.piezas)).toEqual([etapas[0]!.piezas.slice(0, 2), etapas[0]!.piezas.slice(2)]);
    expect(r.map((e) => e.nombre)).toEqual(r.map((_, i) => `Etapa ${i + 1}`));
    expect(errores(g, r)).toEqual([]);
    expect(partirEtapa(g, etapas, etapas[0]!.piezas.at(-1)!).ok).toBe(false);
    expect(bien(juntarEtapas(g, r, 1)).map((e) => e.piezas)).toEqual(etapas.map((e) => e.piezas));
  });

  it('junta con la anterior, la primera con la siguiente y nunca con el motor', () => {
    expect([conQuienSeJunta(g, etapas, 0), conQuienSeJunta(g, etapas, 1), conQuienSeJunta(g, etapas, delMotor)]).toEqual([1, 0, delMotor + 1]);
    expect(motivo(juntarEtapas(g, etapas, etapas.length - 1))).toBe('Una etapa del motor no se junta con piezas de afuera.');
    expect(motivo(juntarEtapas(g, deA(g, []), 0))).toBe('Solo hay una etapa.');
    const r = bien(juntarEtapas(g, etapas, 0));
    expect(errores(g, r)).toEqual([]);
    expect(r).toHaveLength(etapas.length - 1);
  });

  it('nombra, y el nombre viaja con la etapa', () => {
    const r = bien(nombrarEtapa(g, etapas, 1, '  Las   ruedas '));
    expect(r[1]!.nombre).toBe('Las ruedas');
    expect(bien(juntarEtapas(g, r, 0))[0]!.nombre).toBe('Las ruedas');
    expect(bien(nombrarEtapa(g, r, 1, ' '))[1]!.nombre).toBe('Etapa 2');
    expect(bien(nombrarEtapa(g, etapas, 0, '<b>Ruedas</b>'))[0]!.nombre).toBe('<b>Ruedas</b>');
    expect(nombrarEtapa(g, etapas, 0, 'x'.repeat(41)).ok).toBe(false);
  });

  it('una etapa que se queda sin piezas desaparece', () => {
    const r = bien(llevarAEtapa(g, etapas, 'techo', 0));
    expect(r).toHaveLength(etapas.length - 1);
    expect(errores(g, r)).toEqual([]);
  });

  it('miles de cambios seguidos conservan todas las piezas, y Deshacer deja el vehículo idéntico', () => {
    let semilla = 7;
    const azar = (n: number) => (semilla = (semilla * 16807) % 2147483647) % n;
    for (const crear of [motor, carro, locomotora, carroConMotor]) {
      const v = enKit(crear());
      const modelo = new ModeloVehiculo(v);
      const inicio = JSON.stringify(modelo.vista);
      let hechos = 0;
      for (let i = 0; i < 150; i++) {
        const e = modelo.vista.kit!.etapas;
        const u = v.piezas[azar(v.piezas.length)]!.uid;
        const r = [() => pasarDeEtapa(v, e, u, azar(2) ? 1 : -1), () => llevarAEtapa(v, e, u, azar(e.length)), () => partirEtapa(v, e, u), () => juntarEtapas(v, e, azar(e.length)), () => nombrarEtapa(v, e, azar(e.length), `Nombre ${i}`)][azar(5)]!();
        if (!r.ok) continue;
        expect(errores(v, r.etapas)).toEqual([]);
        if (modelo.fijarEtapas(r.etapas, r.nombre)) hechos++;
      }
      expect(hechos).toBeGreaterThan(20);
      expect(modelo.historial.indice).toBe(hechos);
      while (modelo.puedeDeshacer()) modelo.deshacer();
      expect(JSON.stringify(modelo.vista)).toBe(inicio);
    }
  });
});

describe('empezar en el aire', () => {
  const g = carro();
  const ruedas = ['r1', 'r2', 'r3', 'r4'];

  it('las ruedas primero: se dicen las cuatro y dónde se unen', () => {
    const e = deA(g, ruedas, [], ['m1', 'e1']);
    expect(enElAire(g, e, 0)).toEqual({ piezas: ruedas, seUnenEn: 1 });
    expect([enElAire(g, e, 1), enElAire(g, e, 2)]).toEqual([null, null]);
  });

  it('el trozo más grande de la etapa hace de base', () => {
    const e = deA(g, ['b1', 'b2', 'r4'], []);
    const aire = enElAire(g, e, 0);
    expect(aire === null || !aire.piezas.includes('b1')).toBe(true);
  });
});

describe('el modelo', () => {
  it('un cambio de etapas es un paso y no pide volver a dibujar el vehículo', () => {
    const v = enKit(carro());
    const m = new ModeloVehiculo(v);
    const [todo, etapas] = [vi.fn(), vi.fn()];
    m.alCambiar(todo);
    m.alCambiarEtapas(etapas);
    const e = bien(juntarEtapas(v, m.vista.kit!.etapas, 0));
    expect(m.fijarEtapas(e, 'Juntar etapas')).toBe(true);
    expect(m.fijarEtapas(e, 'Juntar etapas')).toBe(false);
    m.deshacer();
    m.rehacer();
    expect([todo.mock.calls.length, etapas.mock.calls.length]).toEqual([0, 3]);
    m.quitar('e1');
    m.deshacer();
    expect(todo).toHaveBeenCalledTimes(2);
    // Abrir otro plano igual con otras etapas sí es otro vehículo.
    m.reemplazar(v);
    expect(todo).toHaveBeenCalledTimes(3);
  });
});
