// F17 (D-149, BL-T17-KIT): una medida elegida cambia el choque, los puntos, los agujeros, los conectores y el peso, y no solo el dibujo.
import { describe, expect, it } from 'vitest';
import { CATALOGO_F13 } from '../../../src/catalogo';
import { conectoresDePieza } from '../../../src/catalogo/conectores';
import { MOTOR_CHICO_EJEMPLO, PIEZAS_MOTOR_CHICO_EJEMPLO, UIDS_MOTOR_CHICO as U } from '../../../src/contratos/ejemplos/motor-chico';
import { chocanPiezas } from '../../../src/editor/candidata';
import { conectoresPuestos } from '../../../src/editor/conectores/puestos';
import { extrasDe } from '../../../src/editor/copiar';
import { colliderEscalado, defAjustada, masaKg, puntosEnVehiculo, volumenM3 } from '../../../src/vehiculo/geometria';
import { pz } from './ayudas';

const deMotor = (id: string) => PIEZAS_MOTOR_CHICO_EJEMPLO.find((d) => d.id === id)!;
const pieza = (uid: string) => MOTOR_CHICO_EJEMPLO.piezas.find((p) => p.uid === uid)!;
const biela = deMotor(pieza(U.biela).tipo);

describe('las medidas llegan a todo', () => {
  it('una biela más larga tiene más choque y sus dos agujeros más lejos', () => {
    const corta = pz('d', biela.id, [0, 0, 0]);
    const larga = pz('d', biela.id, [0, 0, 0], [0, 0, 0], { medidas: { largo: 150 } });
    expect(colliderEscalado(biela, corta)).toMatchObject({ medidas: [0.02, 0.13, 0.03] });
    expect((colliderEscalado(biela, larga) as { medidas: number[] }).medidas[1]).toBeCloseTo(0.18, 9);
    expect(volumenM3(biela, larga)).toBeGreaterThan(volumenM3(biela, corta));
    const alturas = (p: typeof corta) => puntosEnVehiculo(biela, p).map((x) => x.posicion.y).sort((a, b) => a - b);
    expect(alturas(corta)).toEqual([-0.05, 0.05]);
    expect(alturas(larga)).toEqual([-0.075, 0.075]);
    expect(conectoresDePieza(biela, larga).map((c) => c.posicion[1])).toEqual([-0.075, 0.075]);
  });

  it('el encaje no se queda con la medida anterior al cambiarla en la misma pieza', () => {
    const p = pz('d', biela.id, [0, 1, 0]);
    expect(conectoresPuestos(biela, p).pasantes[1]!.posicion.y).toBeCloseTo(1.05, 9);
    p.medidas = { largo: 150 };
    expect(conectoresPuestos(biela, p).pasantes[1]!.posicion.y).toBeCloseTo(1.075, 9);
  });

  it('una medida que no vale da la de fábrica, y una pieza sin medidas sigue con su misma definición', () => {
    expect(colliderEscalado(biela, pz('d', biela.id, [0, 0, 0], [0, 0, 0], { medidas: { largo: 151 } }))).toEqual(colliderEscalado(biela, pz('d', biela.id, [0, 0, 0])));
    const larga = { medidas: { largo: 150 } };
    expect(defAjustada(biela, larga)).toBe(defAjustada(biela, { medidas: { largo: 150 } }));
    expect(defAjustada(defAjustada(biela, larga), larga)).toBe(defAjustada(biela, larga));
    for (const d of CATALOGO_F13.piezas.filter((x) => !x.segunMedidas)) expect(defAjustada(d, larga), d.id).toBe(d);
  });

  it('una copia sale con la medida elegida, y una sin medidas no trae el campo', () => {
    expect(extrasDe(pz('d', biela.id, [0, 0, 0], [0, 0, 0], { medidas: { largo: 150 } }))).toEqual({ medidas: { largo: 150 } });
    expect(extrasDe(pz('d', biela.id, [0, 0, 0]))).toEqual({});
  });
});

describe('el pistón dentro de su cilindro no choca con el bloque (D-151)', () => {
  const [bloque, piston] = [pieza(U.bloque), pieza(U.piston)];
  const choca = (p: typeof piston) => chocanPiezas(deMotor(p.tipo), p, deMotor(bloque.tipo), bloque);
  it('en su eje, no; corrido 5 mm, girado o más ancho que el cilindro, sí', () => {
    expect(choca(piston)).toBe(false);
    const [x, y, z] = piston.posicion;
    expect(choca({ ...piston, posicion: [x + 0.005, y, z] })).toBe(true);
    expect(choca({ ...piston, rotacion: [0, 0, 90] })).toBe(true);
    expect(choca({ ...piston, medidas: { diametro: 60 } })).toBe(true);
  });
  it('y otra pieza dentro del cilindro sigue chocando', () => {
    const culata = { ...pieza(U.culata), posicion: piston.posicion };
    expect(choca(culata)).toBe(true);
  });
});

it('los números de las piezas de antes no dependen de `medidas`', () => {
  for (const d of CATALOGO_F13.piezas.filter((x) => !x.segunMedidas)) {
    const [a, b] = [pz('p', d.id, [0, 0, 0]), pz('p', d.id, [0, 0, 0], [0, 0, 0], { medidas: { largo: 150 } })];
    expect([colliderEscalado(d, a), masaKg(d, a), volumenM3(d, a)], d.id).toEqual([colliderEscalado(d, b), masaKg(d, b), volumenM3(d, b)]);
  }
});
