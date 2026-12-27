// F19 (BL-T19-PIEZAS, criterios 2 y 6): dónde se ponen las cuatro piezas, a la medida de qué, y qué se dice cuando no encajan.
import { describe, expect, it } from 'vitest';
import { chasisDeEscalera } from '../../../src/catalogo/transmision-armada/ejemplo';
import { papelDeTransmision } from '../../../src/catalogo/transmision-armada/piezas';
import { CARRO_EJEMPLO } from '../../../src/contratos/ejemplos/vehiculo';
import { ORDEN_DE_PONER } from '../../../src/contratos/transmision';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { conQueChoca } from '../../../src/editor/candidata';
import { cadenasDe } from '../../../src/editor/conectores/cadena';
import { grafoConMano } from '../../../src/editor/conectores/candidatas';
import { ManoEncaje } from '../../../src/editor/conectores/mano';
import { ponerLoQueFalta, sitiosDeTransmision } from '../../../src/editor/conectores/sitios-transmision';
import { medidaDe, textoAlUnir, textoDeAviso } from '../../../src/editor/conectores/textos-transmision';
import { arbolesDeGiro } from '../../../src/transmision';
import { completo, conMotorArmado, def, girosDichos, llega, modeloCon, pieza } from './ayudas';

const mover = (g: GrafoVehiculo, uid: string, d: [number, number, number]): GrafoVehiculo => ({ ...g, piezas: g.piezas.map((p) => (p.uid === uid ? { ...p, posicion: p.posicion.map((x, i) => x + d[i]!) as [number, number, number] } : p)) });
const aviso = (g: GrafoVehiculo, tipo: string) => {
  const s = sitiosDeTransmision(g, def, tipo)[0]!;
  return { s, t: textoDeAviso(s.enMano, s.candidata.valida, (u) => def(g.piezas.find((p) => p.uid === u)!.tipo)!.nombre) };
};

describe('las cuatro, en su sitio', () => {
  for (const [nombre, base] of [
    ['de cilindros', chasisDeEscalera()],
    ['eléctrico', chasisDeEscalera('motor-electrico')],
    ['armado a mano, por su volante', conMotorArmado()],
  ] as const)
    it(`con un motor ${nombre}: el giro llega a las dos ruedas de atrás`, () => {
      const m = modeloCon(base);
      for (const papel of ORDEN_DE_PONER) {
        const s = sitiosDeTransmision(m.grafo, def, papel === 'caja' ? 'caja-marchas' : papel)[0]!;
        expect([papel, s.candidata.valida, s.enMano.aviso]).toEqual([papel, true, null]);
        m.aplicarConNombre(grafoConMano(m.grafo, s.candidata), 'Colocar pieza');
      }
      const [a] = arbolesDeGiro(m.grafo, def);
      expect([a!.falta, a!.ruedas]).toEqual([null, ['r3', 'r4']]);
      expect(girosDichos(m.grafo)).toEqual(['cardan.z- – diferencial.z+', 'diferencial.x+ – rueda.eje', 'diferencial.x- – rueda.eje']);
      expect(m.grafo.piezas.filter((p) => papelDeTransmision(p.tipo) && conQueChoca(m.grafo, def, p))).toEqual([]);
      // Las ruedas y el motor no se movieron.
      for (const p of base.piezas) expect(m.grafo.piezas.find((q) => q.uid === p.uid)).toEqual(p);
      // Un Deshacer por pieza, con su giro.
      for (let i = 0; i < 4; i++) m.deshacer();
      expect(m.grafo).toEqual(base);
    });

  it('todas de una vez es lo mismo que una por una', () => {
    const g = completo();
    expect(llega(g)).toBe(true);
    let h: GrafoVehiculo = chasisDeEscalera();
    for (let i = 0; i < 4; i++) h = ponerLoQueFalta(h, def, 'm1', false).grafo;
    expect(h).toEqual(g);
  });

  it('en otro orden también: el cardán antes que el diferencial se estira al llegar este', () => {
    const m = modeloCon(chasisDeEscalera());
    for (const t of ['acople', 'caja-marchas', 'cardan', 'diferencial']) m.aplicarConNombre(grafoConMano(m.grafo, sitiosDeTransmision(m.grafo, def, t)[0]!.candidata), 'Colocar pieza');
    expect(llega(m.grafo)).toBe(true);
    expect(textoAlUnir(m.grafo, def, pieza(m.grafo, 'diferencial').uid)).toBe('Diferencial entre las ruedas de atrás · Camino completo');
  });

  it('dice lo que quedó unido, con su medida', () => {
    const g = completo();
    expect(textoAlUnir(g, def, pieza(g, 'acople').uid)).toMatch(/^Acople unido al motor · a la medida: \d+ mm, \d discos?/);
    expect(textoAlUnir(g, def, pieza(g, 'caja-marchas').uid)).toMatch(/^Caja unida al acople · dientes de \d+ mm/);
    expect(medidaDe(g, def, pieza(g, 'cardan').uid)).toBe('0,51 m de largo');
  });

  it('un acople que faltaba en medio corre la caja y vuelve a estirar el cardán', () => {
    const m = modeloCon(completo());
    const antes = m.grafo;
    m.quitar(pieza(antes, 'acople').uid);
    expect(llega(m.grafo)).toBe(false);
    m.aplicarConNombre(ponerLoQueFalta(m.grafo, def, 'm1', false).grafo, 'Poner el acople');
    expect(llega(m.grafo)).toBe(true);
    expect(pieza(m.grafo, 'caja-marchas').posicion).toEqual(pieza(antes, 'caja-marchas').posicion);
  });
});

describe('lo que no encaja', () => {
  const sinCardan = ponerLoQueFalta(ponerLoQueFalta(ponerLoQueFalta(chasisDeEscalera(), def, 'm1', false).grafo, def, 'm1', false).grafo, def, 'm1', false).grafo;
  const dif = pieza(sinCardan, 'diferencial').uid;

  it('a más de 20° avisa y deja; a más de 30°, no', () => {
    const suave = aviso(mover(sinCardan, dif, [0, -0.1, 0]), 'cardan');
    expect([suave.s.candidata.valida, suave.t]).toEqual([true, { texto: '22° de inclinación: sirve, pero tiembla más. Mejor menos de 20°', motivo: 'angulo-avisa', impide: false }]);
    const mucho = aviso(mover(sinCardan, dif, [0, -0.25, 0]), 'cardan');
    expect([mucho.s.candidata.valida, mucho.t!.motivo, mucho.t!.texto]).toEqual([false, 'angulo-no', '35°: el tope es 30°. Baja la caja o aleja el diferencial']);
  });

  it('un segundo cardán cerraría un círculo', () => {
    const { s, t } = aviso(completo(), 'cardan');
    expect([s.candidata.valida, t!.motivo, t!.texto]).toEqual([false, 'ciclo', 'La fuerza daría vueltas en círculo: la Caja de cambios ya mueve este Diferencial']);
  });

  it('en el carro de ejemplo no hay largo: dice cuánto falta y qué mover', () => {
    const { s, t } = aviso(CARRO_EJEMPLO, 'acople');
    expect([s.candidata.valida, t!.motivo, t!.texto]).toEqual([true, 'espacio', 'Falta 1,25 m entre el motor y las ruedas de atrás: adelanta el motor']);
    const r = ponerLoQueFalta(CARRO_EJEMPLO, def, 'm1', true);
    expect([r.puestas, r.freno!.enMano.aviso!.codigo]).toEqual([['acople', 'caja'], 'espacio']);
  });

  it('un diferencial lejos de las ruedas dice hacia dónde llevarlo; sobre la reductora, el acople no entra', () => {
    const g: GrafoVehiculo = { ...chasisDeEscalera() };
    const mano = new ManoEncaje(() => g, def);
    const desde = (z: number) => ({ rayo: { origen: [0, 3, z] as [number, number, number], dir: [0, -1, 0] as [number, number, number] }, metrosPorPx: () => 0.001 });
    mano.tomar('diferencial');
    const lejos = mano.apuntar(desde(-0.3));
    expect(textoDeAviso(lejos.transmision!, true, () => '')!.texto).toBe('No hay ruedas en línea aquí · llévalo 0,7 m hacia atrás');
    // Cerca de las ruedas salta a su sitio, con sus dos ejes.
    const cerca = mano.apuntar(desde(-0.9));
    expect([cerca.encaje.estado, cerca.transmision!.semiejes]).toEqual(['conector', 2]);
    g.piezas = [...g.piezas, { uid: 'x1', tipo: 'caja-cambios', posicion: [0, 0.7, -1], rotacion: [0, 0, 0], enGrilla: false }];
    mano.tomar('acople');
    const r = mano.apuntar(desde(-1));
    expect([r.candidata!.valida, textoDeAviso(r.transmision!, false, () => 'Reductora 3 : 1')!.texto]).toEqual([false, 'Su brida no entra en la «Reductora 3 : 1», que es una pieza simple. Usa la Caja de cambios']);
  });
});

describe('la pieza en la mano', () => {
  it('sale en su mejor sitio, y «Siguiente» pasa al otro', () => {
    const g = chasisDeEscalera('motor-electrico');
    const mano = new ManoEncaje(() => g, def);
    mano.tomar('diferencial');
    const puntero = { rayo: { origen: [0, 3, 3] as [number, number, number], dir: [0, 0, 1] as [number, number, number] }, metrosPorPx: () => 0.001 };
    const r = mano.ponerEn({ tipo: 'transmision', clave: null }, puntero);
    expect([mano.estaGuiada, r.candidata!.valida, r.candidata!.pieza.posicion[2]]).toEqual([true, true, -1]);
    expect(mano.siguiente(1, puntero)).toBe(true);
    expect(mano.resultado!.candidata!.pieza.posicion[2]).toBe(1);
    expect(mano.resultado!.candidata!.valida).toBe(false);
  });
  it('con todo puesto, cada motor tiene su cadena entera', () => {
    expect(cadenasDe(completo(), def).map((c) => c.unidas)).toEqual([['acople', 'caja', 'cardan', 'diferencial']]);
  });
});
