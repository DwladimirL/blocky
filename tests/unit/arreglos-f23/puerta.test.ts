// BL-VR-52 · los dos ajustes de la puerta de F23: «Repetir» dice qué valor sirve (criterio 4) y la Caja avisa en su hoja, sin un toque de más (criterio 12).
import { describe, expect, it } from 'vitest';
import type { GrafoVehiculo, PiezaColocada } from '../../../src/contratos/vehiculo';
import type { PlanoCara, PuntoCara, Rasgo } from '../../../src/contratos/rasgos';
import { piezaConDibujos } from '../../../src/editor/dibujo/cambio';
import { empezarGirar, piezaGirada, type EstadoGirar } from '../../../src/editor/malla/girar';
import { cabenRasgos, cambiarRepetir, empezarRepetirRasgo, type EstadoRepetir } from '../../../src/editor/malla/repetir';
import { listaDe } from '../../../src/editor/pasos';
import { htmlHojaModelar } from '../../../src/ui/modelar/hoja-modelar';
import { conBloques, controlador, def } from '../hojas-f11/comun';

const D = def('bloque')!;
const FRENTE: PlanoCara = { origenMm: [0, 0, 250], normal: [0, 0, 1], ejeU: [1, 0, 0] };
const bloque: PiezaColocada = { uid: 'b1', tipo: 'bloque', posicion: [0, 0.25, 0], rotacion: [0, 0, 0], enGrilla: true };
const hoyo = (x: number, y: number, radioMm: number): Rasgo => ({ id: 'r1', plano: FRENTE, centroMm: [x, y], giroGrados: 0, forma: { tipo: 'circulo', radioMm }, hondoMm: 40 });
const conHoyo = (h: Rasgo): PiezaColocada => {
  const r = piezaConDibujos(bloque, D, [h]);
  if (!r.ok) throw new Error(r.motivo);
  return r.pieza;
};
const empezar = (h: Rasgo) => {
  const r = empezarRepetirRasgo(conHoyo(h), 'r1');
  if (!r.ok) throw new Error(r.motivo);
  return { e: r.estado, caben: cabenRasgos(r.datos) };
};

describe('A1 · «Repetir» dice qué valor sirve', () => {
  /** El valor que ofrece el aviso, probado: con él queda, y con uno menos (o más) no. */
  const probar = (e: EstadoRepetir, clave: 'pasoMm' | 'grados', v: number, caben: ReturnType<typeof empezar>['caben']) => {
    const r = cambiarRepetir(e, { [clave]: v }, caben);
    expect(r.estado).toBe(e);
    const m = /sirve (desde|hasta) (\d+)( mm|°)\. Quedó como estaba\.$/.exec(r.aviso!.texto);
    expect(m, r.aviso!.texto).not.toBeNull();
    const sirve = Number(m![2]);
    expect(cambiarRepetir(e, { [clave]: sirve }, caben).estado[clave]).toBe(sirve);
    expect(cambiarRepetir(e, { [clave]: sirve + (m![1] === 'desde' ? -1 : 1) }, caben).estado).toBe(e);
    return m![1];
  };
  it('en fila, muy juntas y muy lejos', () => {
    const { e, caben } = empezar(hoyo(0, 150, 25));
    const fila = cambiarRepetir(e, { tipo: 'fila' }, caben).estado;
    expect(probar(fila, 'pasoMm', 5, caben)).toBe('desde');
    expect(probar(fila, 'pasoMm', 400, caben)).toBe('hasta');
  });
  it('en círculo, repartidas en 15°', () => {
    const { e, caben } = empezar(hoyo(0, 150, 40));
    expect(probar(e, 'grados', 15, caben)).toBe('desde');
  });
  it('hacia donde no cabe con ninguna distancia, lo dice', () => {
    const { e, caben } = empezar(hoyo(0, 200, 40));
    const fila = cambiarRepetir(e, { tipo: 'fila' }, caben).estado;
    const arriba = fila.direcciones.findIndex((d) => d[1] === 1);
    expect(cambiarRepetir(fila, { direccion: arriba }, caben)).toMatchObject({ estado: fila, aviso: { texto: expect.stringContaining('elige otro lado') } });
  });
});

describe('A1 · una rosca que se cruza al redondear dice con qué vuelta sale', () => {
  const CARA: PuntoCara[][] = [[[-250, -250], [250, -250], [250, 250], [-250, 250]]];
  const { hondoMm: _h, ...circulo } = hoyo(23, 0, 10);
  const r0 = empezarGirar(bloque, circulo, CARA);
  if (!r0.ok) throw new Error(r0.motivo);
  const rosca = (grados: number): EstadoGirar => ({ ...r0.estado, eje: r0.ejes.find((x) => x.id === 'medio-v')!, grados });
  it('la de radio 10 a 23 mm del eje', () => {
    const niega = [];
    for (let g = 5; g <= 360; g += 5) {
      const r = piezaGirada(bloque, D, rosca(g));
      if (r.ok) continue;
      niega.push(g);
      const otra = /prueba con (\d+)°/.exec(r.motivo);
      expect(otra, `${g}°: ${r.motivo}`).not.toBeNull();
      expect(piezaGirada(bloque, D, rosca(Number(otra![1]))).ok).toBe(true);
    }
    expect(niega).toContain(250);
  });
});

describe('A2 · la Caja avisa en su hoja y no pregunta', () => {
  it('«Juntar y aplicar» con su aviso; sin pasos, «Aplicar»', () => {
    const { modelo, uids } = conBloques();
    const { c, sel } = controlador(modelo);
    sel.elegir({ tipo: 'pieza', pieza: uids[0]! });
    sel.abrirHerramienta('modelar');
    c.elegirPestanaF11('caja');
    expect(htmlHojaModelar(c.estadoHojaF11()!)).not.toContain('Juntar');
    const g: GrafoVehiculo = { ...modelo.grafo, piezas: modelo.grafo.piezas.map((p) => (p.uid === uids[0] ? { ...conHoyo(hoyo(0, 0, 40)), uid: p.uid, posicion: p.posicion } : p)) };
    modelo.aplicarConNombre(g, 'Agujero');
    let preguntas = 0;
    c.alJuntar = () => void preguntas++;
    c.elegirPestanaF11('forma');
    c.elegirPestanaF11('caja');
    expect(preguntas).toBe(0);
    const html = htmlHojaModelar(c.estadoHojaF11()!);
    expect(html).toContain('Al aplicar se junta el paso de «');
    expect(html).toContain('>Juntar y aplicar<');
    expect(listaDe(modelo.grafo.piezas[0]!)).toHaveLength(1);
    c.elegirPuntoCajaF11(26);
    c.moverPuntoCajaF11(1, 100);
    expect(c.aplicarCajaF11()).toEqual({ ok: true });
    expect(preguntas).toBe(0);
    expect(listaDe(modelo.grafo.piezas[0]!)).toHaveLength(0);
    expect(htmlHojaModelar(c.estadoHojaF11()!)).not.toContain('Juntar');
    // El Pincel esculpe desde el primer trazo: sigue preguntando antes de abrirse.
    modelo.deshacer();
    c.elegirPestanaF11('pincel');
    expect(preguntas).toBe(1);
  });
});
