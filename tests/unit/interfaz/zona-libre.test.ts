// BL-T4-INTERFAZ · render-escena e interfaz-informacion: la zona libre (`Escena.reservarEspacio` en los cuatro lados) y la regla del 55 % de BL-P2.
import { describe, expect, it } from 'vitest';
import { desplazamientoDeVista, fraccionLibreAlto, reservaDe, SIN_RESERVA, zonaLibre, type Caja, type EntradaReserva } from '../../../src/ui/zona-libre';

const caja = (izquierda: number, arriba: number, derecha: number, abajo: number): Caja => ({ izquierda, arriba, derecha, abajo });
const base = (o: Partial<EntradaReserva>): EntradaReserva => ({ clase: 'A', modo: 'taller', ancho: 1280, alto: 800, barra: null, paleta: null, hojas: null, stats: null, lateral: null, ...o });

describe('reservaDe: cuánto tapan los paneles en cada lado', () => {
  it('CV (390 × 844): barra arriba y la hoja o la paleta abajo', () => {
    const r = reservaDe(base({ clase: 'CV', ancho: 390, alto: 844, barra: caja(0, 0, 390, 52), paleta: caja(0, 780, 390, 844), hojas: caja(8, 600, 382, 780) }));
    expect(r).toEqual({ arriba: 52, abajo: 244, izquierda: 0, derecha: 0 });
  });

  it('CV sin hoja abierta: solo la paleta tapa abajo', () => {
    const r = reservaDe(base({ clase: 'CV', ancho: 390, alto: 844, barra: caja(0, 0, 390, 52), paleta: caja(0, 780, 390, 844) }));
    expect(r.abajo).toBe(64);
  });

  it('CH (844 × 390): riel a la izquierda y panel lateral a la derecha, nada abajo', () => {
    const r = reservaDe(base({ clase: 'CH', ancho: 844, alto: 390, barra: caja(0, 0, 844, 52), paleta: caja(0, 52, 127, 390), hojas: caja(548, 56, 836, 380) }));
    expect(r).toEqual({ arriba: 52, abajo: 0, izquierda: 127, derecha: 296 });
  });

  it('M (810 × 1080): la tira de abajo; las tarjetas flotantes no mueven la cámara', () => {
    const r = reservaDe(base({ clase: 'M', ancho: 810, alto: 1080, barra: caja(0, 0, 810, 52), paleta: caja(0, 996, 810, 1080), hojas: caja(12, 600, 372, 984) }));
    expect(r).toEqual({ arriba: 52, abajo: 84, izquierda: 0, derecha: 0 });
  });

  it('A (laptop): la columna de la paleta a la izquierda y la de stats a la derecha', () => {
    const r = reservaDe(base({ paleta: caja(12, 64, 244, 800), stats: caja(968, 64, 1268, 500) }));
    expect(r).toEqual({ arriba: 0, abajo: 0, izquierda: 244, derecha: 312 });
  });

  it('A con un panel de esculpir abierto junto a la paleta: la escena libre empieza después del panel', () => {
    const r = reservaDe(base({ paleta: caja(12, 64, 244, 800), stats: caja(968, 64, 1268, 500), flotantes: [caja(256, 64, 560, 700)] }));
    expect(r).toEqual({ arriba: 0, abajo: 0, izquierda: 568, derecha: 312 });
  });

  it('un panel que crece con más filas NO cambia la reserva (sería un salto de cámara a media prueba)', () => {
    const corto = reservaDe(base({ stats: caja(968, 64, 1268, 200) }));
    const largo = reservaDe(base({ stats: caja(968, 64, 1268, 780) }));
    expect(largo).toEqual(corto);
  });

  it('sin paneles a la vista no se reserva nada', () => {
    expect(reservaDe(base({ clase: 'CV' }))).toEqual(SIN_RESERVA);
  });

  describe('en la prueba', () => {
    it('CV, M y A no reservan nada: la cámara de seguimiento ya centra el vehículo', () => {
      for (const clase of ['CV', 'M', 'A'] as const) expect(reservaDe(base({ clase, modo: 'manejo', lateral: caja(500, 60, 800, 300) }))).toEqual(SIN_RESERVA);
    });

    it('CH con panel lateral: el vehículo queda a la izquierda del panel', () => {
      const r = reservaDe(base({ clase: 'CH', modo: 'manejo', ancho: 844, alto: 390, lateral: caja(501, 60, 797, 300) }));
      expect(r.derecha).toBe(343);
      expect(r.izquierda).toBe(0);
    });

    it('CH con toque: el vehículo se centra entre el joystick (izquierda) y el freno (derecha), no detrás de un pulgar', () => {
      const r = reservaDe(base({ clase: 'CH', modo: 'manejo', ancho: 844, alto: 390, controles: [caja(47, 233, 167, 353), caja(717, 273, 797, 353)] }));
      expect(r.izquierda).toBe(175);
      expect(r.derecha).toBe(844 - 717 + 8);
    });
  });
});

describe('zonaLibre y desplazamiento de la cámara', () => {
  it('la zona libre es lo que no tapa ningún panel', () => {
    expect(zonaLibre(844, 390, { arriba: 52, abajo: 0, izquierda: 127, derecha: 296 })).toEqual({ izquierda: 127, arriba: 52, derecha: 548, abajo: 390 });
  });

  it('el centro de la imagen cae en el centro de la zona libre: paneles abajo suben el vehículo, paneles a la derecha lo llevan a la izquierda', () => {
    expect(desplazamientoDeVista({ arriba: 52, abajo: 244, izquierda: 0, derecha: 0 })).toEqual({ x: 0, y: 96 });
    expect(desplazamientoDeVista({ arriba: 52, abajo: 0, izquierda: 127, derecha: 296 })).toEqual({ x: 84.5, y: -26 });
    expect(desplazamientoDeVista(SIN_RESERVA)).toEqual({ x: 0, y: 0 });
  });
});

describe('la regla del 55 % (BL-P2): la escena libre en el teléfono vertical con la hoja abierta', () => {
  // `Distribucion.md`: la hoja mide como mucho 44 % del alto − barra − paleta − áreas seguras; con eso la escena libre queda en 56 %.
  const medidas = [
    { nombre: '390 × 844 como app', w: 390, h: 844, saT: 47, saB: 34 },
    { nombre: '430 × 932 como app', w: 430, h: 932, saT: 59, saB: 34 },
    { nombre: '390 × 705 en Safari', w: 390, h: 705, saT: 0, saB: 0 },
    { nombre: '430 × 778 en Safari', w: 430, h: 778, saT: 0, saB: 0 },
  ];
  for (const m of medidas) {
    it(`${m.nombre}: ≥ 55 % libre con la hoja en su tope`, () => {
      const barra = 52 + m.saT;
      const paleta = 64 + m.saB;
      const tope = 0.44 * m.h - barra - paleta;
      const r = reservaDe(base({ clase: 'CV', ancho: m.w, alto: m.h, barra: caja(0, 0, m.w, barra), paleta: caja(0, m.h - paleta, m.w, m.h), hojas: caja(8, m.h - paleta - tope, m.w - 8, m.h - paleta) }));
      expect(fraccionLibreAlto(m.h, r)).toBeGreaterThanOrEqual(0.55);
    });
  }
});
