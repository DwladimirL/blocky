// BL-T12-CIERRE: piezas puras del enganche de F12: el seguidor de «la cinta no arrastra», el aviso de banda de la cinta y Tab/flechas en «Mundo · Objetos».
import { describe, expect, it } from 'vitest';
import { eventoCintaNoArrastra, FRACCION_NO_ARRASTRA, NO_ARRASTRA_SOSTENIDO_S, SeguidorNoArrastra, type LecturaCinta } from '../../../src/fisica/cinta';
import { EstadoEntrada } from '../../../src/entrada/entrada';

const lectura = (v: number, lona = 1): LecturaCinta => ({ id: 'k1', velocidadMs: lona, llevados: [{ collider: 7, velocidadMs: v, impulsoNs: 0, patina: true }] });

describe('SeguidorNoArrastra (A1, umbral de BL-P10)', () => {
  it('avisa una vez si lo llevado va bajo el 50 % de la lona durante 1,5 s', () => {
    expect(FRACCION_NO_ARRASTRA).toBe(0.5);
    expect(NO_ARRASTRA_SOSTENIDO_S).toBe(1.5);
    const s = new SeguidorNoArrastra();
    for (let i = 0; i < 89; i++) s.seguir([lectura(0.3)], 1 / 60);
    expect(s.tomarEventos()).toEqual([]);
    s.seguir([lectura(0.3)], 1 / 60);
    const evs = s.tomarEventos();
    expect(evs).toHaveLength(1);
    expect(evs[0]!.collider).toBe(7);
    for (let i = 0; i < 200; i++) s.seguir([lectura(0.3)], 1 / 60);
    expect(s.tomarEventos()).toEqual([]);
    s.reiniciar();
    for (let i = 0; i < 90; i++) s.seguir([lectura(0.3)], 1 / 60);
    expect(s.tomarEventos()).toHaveLength(1);
  });

  it('no avisa si llega a la mitad, si la cinta está quieta, ni si el lento no es seguido', () => {
    const s = new SeguidorNoArrastra();
    for (let i = 0; i < 200; i++) s.seguir([lectura(0.6)], 1 / 60);
    for (let i = 0; i < 200; i++) s.seguir([lectura(0, 0)], 1 / 60);
    for (let i = 0; i < 200; i++) s.seguir([i % 60 === 0 ? lectura(0.9) : lectura(0.1)], 1 / 60);
    expect(s.tomarEventos()).toEqual([]);
  });

  it('con la lona al revés cuenta el avance en su sentido', () => {
    const s = new SeguidorNoArrastra();
    for (let i = 0; i < 120; i++) s.seguir([lectura(-0.8, -1)], 1 / 60);
    expect(s.tomarEventos()).toEqual([]);
    for (let i = 0; i < 120; i++) s.seguir([lectura(0.8, -1)], 1 / 60);
    expect(s.tomarEventos()).toHaveLength(1);
  });

  it('el evento trae título, cifra con unidades y «Qué hacer» (AvisosInteraccion.md A1)', () => {
    const e = eventoCintaNoArrastra('k1', 0.3, 1);
    expect(e.titulo).toBe('La cinta no arrastra: falta fricción.');
    expect(e.cifra).toBe('Lo que lleva resbala: va a 0,3 m/s y la cinta a 1,0 m/s.');
    expect(e.queHacer).toMatch(/Acero/);
  });
});

describe('Entrada en «Mundo · Objetos» (pedido de BL-T12-MODO)', () => {
  const tecla = (en: EstadoEntrada, codigo: string, shift = false) => {
    en.procesarTecla(codigo, true, { ctrl: false, shift });
    const a = en.leer(0);
    en.procesarTecla(codigo, false, { ctrl: false, shift });
    return a.pulsados;
  };

  it('Tab y Mayús + Tab pasan de objeto; las flechas mueven solo con algo elegido', () => {
    const en = new EstadoEntrada();
    en.fijarModoVia(true);
    expect(tecla(en, 'Tab').asaSiguiente).toBe(false);
    en.fijarObjetosMundo(true);
    expect(tecla(en, 'Tab').asaSiguiente).toBe(true);
    expect(tecla(en, 'Tab', true).asaAnterior).toBe(true);
    expect(tecla(en, 'ArrowRight').gizmoDerecha).toBe(false);
    en.fijarHaySeleccion(true);
    expect(tecla(en, 'ArrowRight').gizmoDerecha).toBe(true);
    en.fijarObjetosMundo(false);
    expect(tecla(en, 'ArrowRight').gizmoDerecha).toBe(false);
  });
});
