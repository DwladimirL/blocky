// F17 (BL-T17-KIT): el motor chico armado solo con el encaje, con las piezas de prueba del contrato (D-151): la biela dentro de su bloque y el segundo bloque al lado.
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../../src/contratos/comunes';
import { TIPO_DE_PAPEL } from '../../../src/contratos/motor-chico';
import type { PiezaColocada } from '../../../src/contratos/vehiculo';
import { conectoresPuestos } from '../../../src/editor/conectores/puestos';
import { Banco, def, pz } from './ayudas';

const COSTADO: Vec3 = [1, 0.15, 0.2];
const ARRIBA: Vec3 = [0.15, 1, 0.25];

const donde = (p: PiezaColocada, conector: string): Vec3 => conectoresPuestos(def(p.tipo)!, p).pasantes.find((c) => c.id === conector)!.posicion.toArray();

/** Un Bloque de chasis con un bloque de motor de ese alto encima y su cigüeñal puesto. */
function conCiguenal(alto = 150) {
  const b = new Banco(pz('b1', 'bloque', [0, 0.25, 0]));
  b.tomar(TIPO_DE_PAPEL.bloque, { alto }).apuntar([0, 0.5, 0], ARRIBA);
  const bloque = b.soltar();
  b.tomar(TIPO_DE_PAPEL.ciguenal).apuntar(donde(bloque, 'apoyo'), COSTADO);
  return { b, bloque, ciguenal: b.soltar() };
}

it('la biela entra en la muñequilla, que está dentro del bloque', () => {
  const { b, bloque, ciguenal } = conCiguenal();
  expect(b.grafo.uniones.at(-1)).toMatchObject({ tipo: 'bisagra', a: { pieza: bloque.uid }, b: { pieza: ciguenal.uid } });
  const r = b.tomar(TIPO_DE_PAPEL.biela).apuntar(donde(ciguenal, 'munequilla'), COSTADO);
  // El bloque de prueba es una caja maciza y ahí dentro todo choca; con el del juego, abierto, la pone entera `tests/unit/motor-chico/armar.test.ts`.
  expect(r.encaje.estado).toBe('conector');
  expect(r.encaje.candidatos[r.encaje.elegido!]!.puesta).toEqual({ pieza: ciguenal.uid, conector: 'munequilla' });
});

describe('el segundo bloque va al lado del primero, con los ejes en línea', () => {
  it.each([[150, 150], [150, 175], [175, 145]])('altos de %i y %i mm', (alto, otro) => {
    const { b, bloque, ciguenal } = conCiguenal(alto);
    const [x, y, z] = bloque.posicion;
    const eje = donde(bloque, 'apoyo')[1];
    for (const dy of [-0.09, -0.05, 0, 0.04, 0.07]) {
      for (const dz of [-0.03, 0, 0.03]) {
        const r = b.tomar(TIPO_DE_PAPEL.bloque, { alto: otro }).apuntar([x + 0.05, y + dy, z + dz], COSTADO);
        const c = r.candidata!;
        expect(r.encaje, `${dy} ${dz}`).toMatchObject({ estado: 'cuadricula', union: 'fija', noEncaja: null });
        expect(c.valida).toBe(true);
        const apoyo = donde(c.pieza, 'apoyo');
        [x + 0.1, eje, z].forEach((v, i) => expect(apoyo[i], `${dy} ${dz}`).toBeCloseTo(v, 6));
        const con = c.uniones.map((u) => u.a.pieza);
        expect(con).toContain(bloque.uid);
        expect(con, 'fijo al cigüeñal no giraría').not.toContain(ciguenal.uid);
      }
    }
  });

  it('su cigüeñal gira en él y queda fijo al del primero', () => {
    const { b, bloque, ciguenal } = conCiguenal();
    b.tomar(TIPO_DE_PAPEL.bloque).apuntar([bloque.posicion[0] + 0.05, bloque.posicion[1], 0], COSTADO);
    const segundo = b.soltar();
    b.tomar(TIPO_DE_PAPEL.ciguenal, { angulo: 180 }).apuntar(donde(segundo, 'apoyo'), COSTADO);
    const suyo = b.soltar();
    const con = b.grafo.uniones.filter((u) => u.a.pieza === suyo.uid || u.b.pieza === suyo.uid).map((u) => [u.tipo, u.a.pieza === suyo.uid ? u.b.pieza : u.a.pieza]);
    expect(con).toEqual([['bisagra', segundo.uid], ['fija', ciguenal.uid]]);
  });

  it('con la flecha se corre a propósito', () => {
    const { b, bloque } = conCiguenal();
    const r = b.tomar(TIPO_DE_PAPEL.bloque).apuntar([bloque.posicion[0] + 0.05, bloque.posicion[1], 0], COSTADO);
    const antes = r.candidata!.pieza.posicion[2];
    expect(b.mano.mover([0, 0, 1])).toBe(true);
    expect(b.mano.resultado!.candidata!.pieza.posicion[2]).toBeCloseTo(antes + 0.025, 6);
  });
});
