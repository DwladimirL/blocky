// BL-MJ-8 · los medidores sin física: muestras a mano para lo que la física no deja forzar (reinicio de la prueba, el reloj por dientes, la frenada a medias).
import { describe, expect, it } from 'vitest';
import { crearMedidor, type DatosCreacion, type MuestraDesafio } from '../../../src/desafios';
import { marcaEscapeS } from '../../../src/desafios/retos/reloj';

const datos: DatosCreacion = { masaKg: 300, escapes: [{ uid: 'x1', dientes: 30, metaVueltaS: 60 }] };
const m = (tiempoS: number, z: number, velocidadKmh = 0, y = 0): MuestraDesafio => ({ tiempoS, posicion: [0, y, z], velocidadKmh });

describe('medidores puros', () => {
  it('si la prueba se reinicia (el tiempo baja), el intento empieza de nuevo', () => {
    const med = crearMedidor('volar-200', datos);
    med.muestra(m(0.1, 0, 0, 0));
    for (let i = 1; i <= 50; i++) med.muestra(m(0.1 + i * 0.1, 0, 0, 1 + i));
    expect(med.resultado(true).alcanzada.valor).toBeGreaterThan(40);
    med.muestra(m(0.05, 0, 0, 0));
    med.muestra(m(0.1, 0, 0, 0.5));
    expect(med.resultado(true).alcanzada.valor).toBe(0);
  });

  it('frenar: cuenta desde el último paso a 50 km/h hasta quedar quieta, y se queda con la mejor frenada', () => {
    const med = crearMedidor('frenar-50', datos);
    med.muestra(m(1, 0, 52));
    med.muestra(m(2, 10, 30));
    med.muestra(m(3, 20, 0.5)); // 20 m: falta
    expect(med.decidido).toBe(false);
    expect(med.resultado(false).alcanzada.valor).toBe(20);
    med.muestra(m(4, 30, 55));
    med.muestra(m(5, 36, 20));
    med.muestra(m(6, 42, 0)); // 12 m: logrado
    expect(med.decidido).toBe(true);
    const r = med.resultado(false);
    expect(r.estado).toBe('logrado');
    expect(r.alcanzada.valor).toBe(12);
    expect(r.motivo).toBe('te detuviste en 12,0 m, menos de 15 m.');
  });

  it('frenar: a 50 km/h y la prueba se corta rodando: «—» con su motivo', () => {
    const med = crearMedidor('frenar-50', datos);
    med.muestra(m(1, 0, 51));
    med.muestra(m(2, 10, 40));
    const r = med.resultado(true);
    expect(r.estado).toBe('falta');
    expect(r.alcanzada.valor).toBeNull();
    expect(r.alcanzada.motivo).toBe('La prueba terminó antes de que te detuvieras.');
  });

  it('reloj: con el escape andando, la marca sale del período (sin el salto de un diente); parado, de los dientes que cayeron', () => {
    expect(marcaEscapeS(60, 2, 29, 2)).toBeCloseTo(60, 9);
    expect(marcaEscapeS(60, 2.02, 29, 2)).toBeCloseTo(59.406, 3);
    // Parado con carga: solo cayeron 10 dientes en 60 s.
    expect(marcaEscapeS(60, 2, 10, 2)).toBe(20);
    const med = crearMedidor('reloj-1min', datos);
    med.muestra({ ...m(30, 0), escapes: [{ uid: 'x1', periodoS: 2, dientesAvanzados: 14 }] });
    expect(med.decidido).toBe(false);
    med.muestra({ ...m(60, 0), escapes: [{ uid: 'x1', periodoS: 2.02, dientesAvanzados: 29 }] });
    const r = med.resultado(false);
    expect(r.estado).toBe('logrado');
    expect(r.alcanzada.valor).toBeCloseTo(60 - (60 / 2.02) * 2, 6);
    expect(r.motivo).toBe('en 1 minuto marcó 59,41 s: atrasó 0,59 s, dentro de 1 s.');
  });

  it('cuesta: sin muestras, «—» con su motivo', () => {
    const r = crearMedidor('cuesta', datos).resultado(true);
    expect(r.estado).toBe('falta');
    expect(r.alcanzada.valor).toBeNull();
    expect(r.alcanzada.motivo).toBe('La prueba terminó antes de medir nada.');
  });

  it('un reto desconocido no tiene medidor', () => {
    expect(() => crearMedidor('estrellas', datos)).toThrow('Reto desconocido');
  });
});
