// BL-VR-2: brazo encadenado (tornamesa + bisagra + pistón, teclas 3 a 5) con pieza intermedia liviana. Antes del arreglo el servo contaba solo el cuerpo hijo y el
// cuerpo padre como inercia: con una pieza de ~2,5 kg entre las bisagras, la de arriba aceleraba sin freno, se pasaba hasta el tope y el juego decía
// «sin fuerza» en falso (la misma carga, sola sobre el chasis, se sostenía bien). Aquí el brazo llega a sus tres poses, las sostiene y vuelve, sin avisos falsos.
import { beforeAll, describe, expect, it } from 'vitest';
import { carroCon, fija, iniciarRapier, Manejo } from './ayudas';

const bloque = (densidadKgM3: number) => ({ escala: [1, 1, 1] as [number, number, number], ahusado: 0, densidadKgM3 });

/** Tornamesa (a1, eje vertical, grupo 3) → bloque → bisagra horizontal (a2, grupo 4) → bloque → pistón (p1, grupo 5) → bloque. */
function brazo(densidades: { c1: number; c2: number; c3: number }) {
  return carroCon(
    [
      { uid: 'a1', tipo: 'bisagra-motor', posicion: [-0.25, 0.625, -0.5], rotacion: [0, 0, 0], enGrilla: true, actuador: { grupo: 3, modo: 'alternar', reposo: 0, activo: 45 } },
      { uid: 'c1', tipo: 'bloque', posicion: [-0.25, 1.0, -0.5], rotacion: [0, 0, 0], enGrilla: true, parametros: bloque(densidades.c1) },
      { uid: 'a2', tipo: 'bisagra-motor', posicion: [-0.25, 1.5, -0.5], rotacion: [0, 90, -90], enGrilla: true, actuador: { grupo: 4, modo: 'alternar', reposo: 0, activo: -30 } },
      { uid: 'c2', tipo: 'bloque', posicion: [-0.25, 2.0, -0.5], rotacion: [0, 15, 0], enGrilla: false, parametros: bloque(densidades.c2) },
      { uid: 'p1', tipo: 'piston', posicion: [-0.25, 2.5, -0.5], rotacion: [0, 0, 0], enGrilla: true, actuador: { grupo: 5, modo: 'alternar', reposo: 0, activo: 0.3 } },
      { uid: 'c3', tipo: 'bloque', posicion: [-0.25, 3.0, -0.5], rotacion: [0, 0, 0], enGrilla: true, parametros: bloque(densidades.c3) },
    ],
    [fija('u1', 'b6', 'y+', 'a1', 'base'), fija('u2', 'a1', 'salida', 'c1', 'y-'), fija('u3', 'c1', 'y+', 'a2', 'base'), fija('u4', 'a2', 'salida', 'c2', 'y-'), fija('u5', 'c2', 'y+', 'p1', 'base'), fija('u6', 'p1', 'punta', 'c3', 'y-')],
    [{ uid: 'k1', desde: 'e1', hasta: 'a1' }, { uid: 'k2', desde: 'e1', hasta: 'a2' }, { uid: 'k3', desde: 'e1', hasta: 'p1' }],
  );
}

beforeAll(async () => {
  await iniciarRapier();
});

describe('brazo encadenado: tornamesa + bisagra + pistón', () => {
  for (const [nombre, dens] of [
    ['pieza intermedia liviana (2,5 kg)', { c1: 20, c2: 20, c3: 20 }],
    ['base pesada (50 kg)', { c1: 400, c2: 20, c3: 20 }],
  ] as const) {
    it(`${nombre}: llega a cada pose, la sostiene, vuelve y no dice «sin fuerza»`, () => {
      const g = brazo(dens);
      const antes = JSON.stringify(g);
      const m = new Manejo(g);
      m.esperar(60);
      // Reposo: las tres piezas quietas en su pose, sin esfuerzo de más.
      for (const u of ['a1', 'a2', 'p1']) expect(m.actuador(u).llego).toBe(true);
      expect(m.actuador('a2').esfuerzo).toBeLessThan(30);

      let minA2 = 0;
      const seguir = (cuadros: number) => {
        for (let i = 0; i < cuadros; i++) {
          m.esperar(1);
          minA2 = Math.min(minA2, m.actuador('a2').posicion);
        }
      };
      m.cuadro({ pulsar: [4] });
      seguir(120);
      expect(m.actuador('a2').posicion).toBeCloseTo(-30, 0);
      expect(m.actuador('a2').llego).toBe(true);
      expect(minA2).toBeGreaterThan(-45); // se pasa poco del objetivo (antes caía hasta el tope de −90°)
      expect(Math.abs(m.actuador('a1').posicion)).toBeLessThan(1); // la bisagra de arriba no arrastra la tornamesa
      m.cuadro({ pulsar: [3] });
      seguir(150);
      m.cuadro({ pulsar: [5] });
      seguir(120);
      expect(Math.abs(m.actuador('a1').posicion - 45)).toBeLessThan(1.5); // el pistón cambia la carga y la tornamesa termina de asentarse
      expect(Math.abs(m.actuador('a2').posicion + 30)).toBeLessThan(1.5);
      expect(m.actuador('p1').posicion).toBeCloseTo(0.3, 1);
      for (const u of ['a1', 'a2', 'p1']) expect(m.actuador(u).llego).toBe(true);
      // Vuelta al reposo con las tres teclas a la vez.
      m.cuadro({ pulsar: [3, 4, 5] });
      seguir(240);
      for (const u of ['a1', 'a2', 'p1']) {
        expect(m.actuador(u).llego).toBe(true);
        expect(Math.abs(m.actuador(u).objetivo)).toBeLessThan(1e-6);
      }
      expect(m.avisosActuador.filter((a) => a.aviso === 'actuador-sin-fuerza')).toEqual([]);
      expect(JSON.stringify(g)).toBe(antes); // probar no modifica el grafo (D-11)
      m.liberar();
    });
  }

  it('si la carga de verdad pasa del par de la bisagra (todo de 50 kg), el aviso «sin fuerza» sigue saliendo y es cierto', () => {
    const m = new Manejo(brazo({ c1: 400, c2: 400, c3: 400 }));
    m.esperar(60);
    m.cuadro({ pulsar: [4] });
    m.esperar(180);
    const a2 = m.actuador('a2');
    expect(a2.pedido).toBeGreaterThan(a2.esfuerzoMax);
    expect(m.avisosActuador.some((a) => a.aviso === 'actuador-sin-fuerza' && a.uid === 'a2')).toBe(true);
    m.liberar();
  });
});
