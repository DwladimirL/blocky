// BL-T4-CONTRATOS: contrato `vehiculo` con actuador, rueda y anclaBanco; validadores y lectura tolerante (D-33, D-39, D-43, D-44).
import { describe, expect, it } from 'vitest';
import { actuadorBienFormado, FORMATO_GRAFO, ruedaBienFormada, VERSION_GRAFO } from '../../../src/contratos/vehiculo';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { CARRO_EJEMPLO, PUERTA_EJEMPLO, PUERTA_EJEMPLO_JSON } from '../../../src/contratos/ejemplos';
import { cargarCatalogo } from '../../../src/catalogo';
import { aTexto, leerGrafo } from '../../../src/vehiculo/serializacion';

const cat = cargarCatalogo();
const existe = (t: string) => !!cat.obtener(t);

describe('validadores puros', () => {
  it('actuadorBienFormado: grupo 1–9 o null, modo conocido, reposo y activo finitos (y dentro del recorrido si se da)', () => {
    expect(actuadorBienFormado({ grupo: 1, modo: 'alternar', reposo: 0, activo: 90 })).toBe(true);
    expect(actuadorBienFormado({ grupo: null, modo: 'mantener', reposo: 0, activo: 0.3 })).toBe(true);
    expect(actuadorBienFormado({ grupo: 0, modo: 'alternar', reposo: 0, activo: 90 })).toBe(false);
    expect(actuadorBienFormado({ grupo: 10, modo: 'alternar', reposo: 0, activo: 90 })).toBe(false);
    expect(actuadorBienFormado({ grupo: 1.5, modo: 'alternar', reposo: 0, activo: 90 })).toBe(false);
    expect(actuadorBienFormado({ grupo: 1, modo: 'pulsar', reposo: 0, activo: 90 })).toBe(false);
    expect(actuadorBienFormado({ grupo: 1, modo: 'alternar', reposo: 'cero', activo: 90 })).toBe(false);
    expect(actuadorBienFormado({ grupo: 1, modo: 'alternar', reposo: 0, activo: Number.NaN })).toBe(false);
    expect(actuadorBienFormado({ grupo: 1, modo: 'alternar', reposo: 0, activo: 120 }, [-90, 90])).toBe(false);
    expect(actuadorBienFormado({ grupo: 1, modo: 'alternar', reposo: 0, activo: 0.6 }, [0, 0.5])).toBe(false);
    expect(actuadorBienFormado(null)).toBe(false);
  });

  it('ruedaBienFormada: radio y ancho positivos (y dentro de los rangos si se dan)', () => {
    const rangos = cat.obtener('rueda')!.rangosRueda!;
    expect(ruedaBienFormada({ radioM: 0.4, anchoM: 0.25 }, rangos)).toBe(true);
    expect(ruedaBienFormada({ radioM: 0.9, anchoM: 0.25 }, rangos)).toBe(false);
    expect(ruedaBienFormada({ radioM: 0.9, anchoM: 0.25 })).toBe(true);
    expect(ruedaBienFormada({ radioM: 0, anchoM: 0.25 })).toBe(false);
    expect(ruedaBienFormada({ radioM: -1, anchoM: 0.25 })).toBe(false);
    expect(ruedaBienFormada({ radioM: 0.4 })).toBe(false);
  });
});

describe('lectura tolerante del plano', () => {
  it('ida y vuelta de un plano con actuador, rueda y anclaBanco: llega igual, sin descartes ni migración', () => {
    const r = leerGrafo(aTexto(PUERTA_EJEMPLO), existe);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.grafo).toEqual(PUERTA_EJEMPLO);
    expect(r.camposDescartados).toBeUndefined();
    expect(r.faltantes).toEqual([]);
    expect(r.migrado).toBe(false);
    expect(r.soloLectura).toBe(false);
    expect(r.grafo.anclaBanco).toBe('b3');
    expect(r.grafo.piezas.find((p) => p.uid === 'a1')!.actuador).toEqual({ grupo: 1, modo: 'alternar', reposo: 0, activo: 90 });
    expect(r.grafo.piezas.find((p) => p.uid === 'r1')!.rueda).toEqual({ radioM: 0.4, anchoM: 0.25 });
    expect(PUERTA_EJEMPLO_JSON.version).toBe(1);
  });

  it('VERSION_GRAFO no sube (D-33: los campos son añadidos y opcionales)', () => {
    expect(VERSION_GRAFO).toBe(1);
  });

  it('un actuador o una rueda mal armados se descartan y su pieza va a camposDescartados; el resto se abre', () => {
    const g = structuredClone(PUERTA_EJEMPLO) as GrafoVehiculo;
    (g.piezas.find((p) => p.uid === 'a1') as unknown as Record<string, unknown>).actuador = { grupo: 12, modo: 'alternar', reposo: 0, activo: 90 };
    (g.piezas.find((p) => p.uid === 'r2') as unknown as Record<string, unknown>).rueda = { radioM: 'grande', anchoM: 0.25 };
    const r = leerGrafo({ formato: FORMATO_GRAFO, version: 1, grafo: g }, existe);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.camposDescartados).toEqual(['r2', 'a1']);
    expect(r.grafo.piezas.find((p) => p.uid === 'a1')!.actuador).toBeUndefined();
    expect(r.grafo.piezas.find((p) => p.uid === 'r2')!.rueda).toBeUndefined();
    expect(r.grafo.piezas.find((p) => p.uid === 'r1')!.rueda).toEqual({ radioM: 0.4, anchoM: 0.25 });
    expect(r.grafo.piezas).toHaveLength(PUERTA_EJEMPLO.piezas.length);
  });

  it('un anclaBanco que no es una pieza del vehículo se descarta y el vehículo queda suelto', () => {
    for (const ancla of ['no-existe', 7, '']) {
      const g = { ...structuredClone(PUERTA_EJEMPLO), anclaBanco: ancla } as unknown as GrafoVehiculo;
      const r = leerGrafo({ formato: FORMATO_GRAFO, version: 1, grafo: g }, existe);
      expect(r.ok && r.grafo.anclaBanco === undefined, String(ancla)).toBe(true);
    }
  });

  it('un plano de F3 (material, motor de cilindros, soldadura, esculpido) carga igual que antes, sin los campos nuevos', () => {
    // Plano escrito a mano con la forma que guardaba F3 (develop 393e765): ningún campo de F4.
    const f3 = {
      formato: 'blocky.vehiculo',
      version: 1,
      grafo: {
        nombre: 'Camión de F3',
        piezas: [
          { uid: 'b1', tipo: 'bloque', posicion: [0, 0.25, 0], rotacion: [0, 0, 0], enGrilla: true, material: 'acero', soldadura: 's1' },
          { uid: 'b2', tipo: 'bloque', posicion: [0, 0.25, 0.5], rotacion: [0, 0, 0], enGrilla: true, material: 'aluminio', soldadura: 's1' },
          {
            uid: 'mc',
            tipo: 'motor-cilindros',
            posicion: [0, 0.7, 0],
            rotacion: [0, 0, 0],
            enGrilla: true,
            motor: { cilindros: [{ posicionMm: 60, anguloBancadaGrados: 0, diametroMm: 80, carreraMm: 80 }], material: 'aluminio' },
          },
          { uid: 'r1', tipo: 'rueda', posicion: [0.375, 0.25, 0], rotacion: [0, 180, 0], enGrilla: true },
        ],
        uniones: [{ uid: 'u1', tipo: 'fija', a: { pieza: 'b1', punto: 'z+' }, b: { pieza: 'b2', punto: 'z-' } }],
        cables: [],
        controles: [{ pieza: 'mc', accion: 'acelerar', invertir: false }],
      },
    };
    const r = leerGrafo(JSON.stringify(f3), existe);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.grafo).toEqual(f3.grafo);
    expect(r.camposDescartados).toBeUndefined();
    expect(r.migrado).toBe(false);
    expect(r.grafo.anclaBanco).toBeUndefined();
    for (const p of r.grafo.piezas) {
      expect(p.actuador).toBeUndefined();
      expect(p.rueda).toBeUndefined();
    }
  });

  it('el carro de ejemplo de siempre tampoco cambia al ir y volver', () => {
    const r = leerGrafo(aTexto(CARRO_EJEMPLO), existe);
    expect(r.ok && r.grafo).toEqual(CARRO_EJEMPLO);
  });
});
