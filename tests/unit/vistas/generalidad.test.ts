// BL-T7-DATOS · criterios 8 y 9 de F7: las capas solo leen (el grafo es igual antes y después, D-11) y nada en src/vistas/ nombra un vehículo de ejemplo.
import { readdirSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import * as ejemplos from '../../../src/contratos/ejemplos';
import * as ejemplosVistas from '../../../src/contratos/ejemplos/vistas';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { camionDeReferencia } from '../../../src/mundo/camion-referencia';
import { aireConFluidez, calcularAire, calcularEsfuerzo, calcularFlujo, lineasSegunFluidez } from '../../../src/vistas';
import { Banco, iniciarRapier } from '../tren/ayudas';
import { carroDe60, def } from './ayudas';

beforeAll(async () => {
  await iniciarRapier();
});

/** Congela un objeto entero: si una función intenta escribirlo, falla en modo estricto. */
function congelar<T>(x: T): T {
  if (x && typeof x === 'object' && !Object.isFrozen(x)) {
    Object.freeze(x);
    for (const v of Object.values(x as object)) congelar(v);
  }
  return x;
}

describe('criterio 8 · las capas no escriben el grafo (D-11)', () => {
  const grafos: [string, GrafoVehiculo][] = [
    ['avión', ejemplosVistas.AVION_EJEMPLO],
    ['red de batería y tanque', ejemplosVistas.RED_FLUJO_EJEMPLO],
    ['carro con eje cargado', ejemplosVistas.CARRO_ESFUERZO_EJEMPLO],
    ['camión', camionDeReferencia()],
    ['carro de 60 piezas', carroDe60()],
  ];
  for (const [nombre, original] of grafos) {
    it(`${nombre}: el grafo es igual antes y después, en el taller y en la prueba, y las tres capas corren con el grafo congelado`, () => {
      const antes = JSON.stringify(original);
      const grafo = congelar(structuredClone(original));
      const nulos = { reparto: null, ordenes: null, balance: null, combustible: null };
      calcularEsfuerzo(grafo, def, null);
      calcularEsfuerzo(grafo, def, ejemplosVistas.TELEMETRIA_EJE_PASADO_EJEMPLO);
      calcularAire(grafo, def, null, 120, 24);
      aireConFluidez(lineasSegunFluidez(30), grafo, def, null, 120);
      calcularFlujo(grafo, def, nulos);
      calcularFlujo(grafo, def, { reparto: ejemplosVistas.REPARTO_FLUJO_EJEMPLO, ordenes: null, balance: ejemplosVistas.BALANCE_FLUJO_EJEMPLO, combustible: ejemplosVistas.COMBUSTIBLE_FLUJO_EJEMPLO });
      expect(JSON.stringify(grafo)).toBe(antes);
      expect(JSON.stringify(original)).toBe(antes);
    });
  }

  it('con el estado de un paso de física de verdad (camión a fondo), tampoco cambia el grafo ni el estado', () => {
    const grafo = camionDeReferencia();
    const b = new Banco(grafo);
    b.correr(60, {});
    const r = b.correr(30, { acelerar: 1 });
    const antes = JSON.stringify(grafo);
    const estado = JSON.stringify(r.estado);
    const telemetria = JSON.stringify(r.telemetria);
    calcularEsfuerzo(congelar(grafo), def, congelar(r.telemetria));
    calcularAire(grafo, def, congelar(r.estado), r.telemetria.velocidadKmh, 24);
    expect(JSON.stringify(grafo)).toBe(antes);
    expect(JSON.stringify(r.estado)).toBe(estado);
    expect(JSON.stringify(r.telemetria)).toBe(telemetria);
    b.liberar();
  });
});

describe('criterio 9 · generalidad: nada en src/vistas/ nombra un vehículo de ejemplo', () => {
  // Sin @types/node: las rutas salen de la URL de este archivo y `readdirSync` va con `withFileTypes` (declaraciones de tests/unit/reloj/node-fs.d.ts).
  const carpeta = new URL('../../../src/vistas/', import.meta.url);
  const fuentes = readdirSync(decodeURIComponent(carpeta.pathname), { withFileTypes: true })
    .filter((e) => !e.isDirectory() && e.name.endsWith('.ts'))
    .map((e) => ({ f: e.name, texto: readFileSync(new URL(e.name, carpeta), 'utf8') }));

  it('hay código que mirar', () => {
    expect(fuentes.map((x) => x.f).sort()).toEqual(['aire.ts', 'esfuerzo.ts', 'fluidez.ts', 'flujo.ts', 'index.ts', 'lineas.ts']);
  });

  it('ningún archivo importa los ejemplos ni nombra una de sus constantes', () => {
    const nombres = [...new Set([...Object.keys(ejemplos), ...Object.keys(ejemplosVistas)])].filter((n) => /^[A-Z0-9_]+$/.test(n));
    expect(nombres.length).toBeGreaterThan(20);
    for (const { f, texto } of fuentes) {
      expect(texto, f).not.toMatch(/contratos\/ejemplos/);
      for (const n of nombres) expect(texto.includes(n), `${f} nombra ${n}`).toBe(false);
    }
  });

  it('ningún archivo nombra un vehículo de ejemplo por su nombre ni por los uid de sus piezas', () => {
    const vehiculos = Object.values({ ...ejemplos, ...ejemplosVistas }).filter((x): x is GrafoVehiculo => !!x && typeof x === 'object' && 'piezas' in x && 'nombre' in x);
    expect(vehiculos.length).toBeGreaterThan(3);
    for (const { f, texto } of fuentes) {
      for (const v of vehiculos) {
        expect(texto.includes(v.nombre), `${f} nombra «${v.nombre}»`).toBe(false);
        // Un uid de pieza entre comillas ('w1', "e1") sería un caso especial.
        for (const p of v.piezas) expect(new RegExp(`['"\`]${p.uid}['"\`]`).test(texto), `${f} nombra la pieza «${p.uid}»`).toBe(false);
      }
    }
  });
});
