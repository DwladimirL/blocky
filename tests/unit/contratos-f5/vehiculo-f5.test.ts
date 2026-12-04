// BL-T5-CONTRATOS: contrato `vehiculo` con nombre de pieza y lógica; lectura tolerante, ida y vuelta y planos de F4 (D-33, D-38).
import { describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../../src/catalogo';
import {
  CARRO_CON_NOMBRES_EJEMPLO,
  CARRO_EJEMPLO,
  PUERTA_EJEMPLO,
  PUERTA_EJEMPLO_JSON,
  CARRO_EJEMPLO_JSON,
  VEHICULO_CON_LOGICA_EJEMPLO,
  LOGICA_DOS_MODOS_EJEMPLO,
  EJEMPLOS_LOGICA,
  PLANO_EJEMPLO,
} from '../../../src/contratos/ejemplos';
import type { LogicaVehiculo } from '../../../src/contratos/logica';
import { logicaBienFormada as logicaBienFormadaLogica } from '../../../src/contratos/logica';
import {
  logicaBienFormada,
  nombrePieza,
  nombrePiezaBienFormado,
  nombresDePiezas,
  normalizarNombre,
  uidDePiezaPorNombre,
  UID_LOGICA_DESCARTADA,
  VERSION_GRAFO,
} from '../../../src/contratos/vehiculo';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { aTexto, leerGrafo } from '../../../src/vehiculo/serializacion';

const cat = cargarCatalogo();
const def = cat.obtener;
const existe = (t: string) => !!cat.obtener(t);

describe('nombrePieza', () => {
  it('da el nombre del jugador si lo hay y, si no, «<nombre del tipo> <n>» según el lugar entre las piezas de su tipo', () => {
    const g = CARRO_CON_NOMBRES_EJEMPLO;
    expect(nombrePieza(g, 'm1', def)).toBe('Motor');
    expect(nombrePieza(g, 'e1', def)).toBe('Batería');
    expect(nombrePieza(g, 'r1', def)).toBe('Rueda 1');
    expect(nombrePieza(g, 'r4', def)).toBe('Rueda 4');
    expect(nombrePieza(g, 'b1', def)).toBe('Bloque 1');
    expect(nombrePieza(g, 'b6', def)).toBe('Bloque 6');
  });

  it('es estable: darle nombre a una pieza no renombra a las demás, y la misma entrada da siempre lo mismo', () => {
    const antes = nombresDePiezas(CARRO_EJEMPLO, def);
    const g: GrafoVehiculo = { ...CARRO_EJEMPLO, piezas: CARRO_EJEMPLO.piezas.map((p) => (p.uid === 'r2' ? { ...p, nombre: 'Delantera izquierda' } : p)) };
    const despues = nombresDePiezas(g, def);
    expect(despues.get('r2')).toBe('Delantera izquierda');
    for (const [uid, n] of antes) if (uid !== 'r2') expect(despues.get(uid)).toBe(n);
    expect(nombresDePiezas(g, def)).toEqual(despues);
  });

  it('nunca repite un nombre: el por defecto salta el que otra pieza ya tomó, y gana la primera de dos nombres iguales', () => {
    const g: GrafoVehiculo = {
      ...CARRO_EJEMPLO,
      piezas: CARRO_EJEMPLO.piezas.map((p) => (p.uid === 'b1' ? { ...p, nombre: 'rueda 1' } : p.uid === 'b2' ? { ...p, nombre: 'Rueda  1' } : p)),
    };
    const n = nombresDePiezas(g, def);
    expect(n.get('b1')).toBe('rueda 1');
    expect(n.get('r1')).toBe('Rueda 2');
    expect(new Set([...n.values()].map(normalizarNombre)).size).toBe(g.piezas.length);
  });

  it('un tipo que ya no existe usa el id del tipo, y un uid desconocido devuelve el uid', () => {
    const g: GrafoVehiculo = { ...CARRO_EJEMPLO, piezas: [...CARRO_EJEMPLO.piezas, { uid: 'x1', tipo: 'inventada', posicion: [0, 0, 0], rotacion: [0, 0, 0], enGrilla: true }] };
    expect(nombrePieza(g, 'x1', def)).toBe('inventada 1');
    expect(nombrePieza(g, 'nada', def)).toBe('nada');
  });

  it('uidDePiezaPorNombre encuentra la pieza por su nombre sin importar mayúsculas ni espacios de más', () => {
    expect(uidDePiezaPorNombre(CARRO_CON_NOMBRES_EJEMPLO, '  motor ', def)).toBe('m1');
    expect(uidDePiezaPorNombre(CARRO_CON_NOMBRES_EJEMPLO, 'RUEDA  3', def)).toBe('r3');
    expect(uidDePiezaPorNombre(CARRO_CON_NOMBRES_EJEMPLO, 'Rueda 9', def)).toBeUndefined();
  });

  it('nombrePiezaBienFormado: texto de 1 a 24 caracteres sin controles', () => {
    expect(nombrePiezaBienFormado('Aleta')).toBe(true);
    expect(nombrePiezaBienFormado('  Aleta trasera ')).toBe(true);
    expect(nombrePiezaBienFormado('')).toBe(false);
    expect(nombrePiezaBienFormado('   ')).toBe(false);
    expect(nombrePiezaBienFormado('x'.repeat(25))).toBe(false);
    expect(nombrePiezaBienFormado('a\nb')).toBe(false);
    expect(nombrePiezaBienFormado(7)).toBe(false);
  });
});

describe('logicaBienFormada se ofrece también desde el contrato vehiculo', () => {
  it('es la misma función', () => {
    expect(logicaBienFormada).toBe(logicaBienFormadaLogica);
  });
});

describe('lectura tolerante del plano', () => {
  it('un plano de F4 (con y sin actuadores) se lee igual que antes: sin lógica, sin descartes, sin migración', () => {
    for (const g of [CARRO_EJEMPLO, PUERTA_EJEMPLO]) {
      const r = leerGrafo(aTexto(g), existe);
      expect(r.ok).toBe(true);
      if (!r.ok) continue;
      expect(r.grafo).toEqual(g);
      expect(r.grafo.logica).toBeUndefined();
      expect(r.camposDescartados).toBeUndefined();
      expect(r.logicaDescartada).toBeUndefined();
      expect(r.faltantes).toEqual([]);
      expect(r.migrado).toBe(false);
      expect(r.soloLectura).toBe(false);
    }
    // Los planos guardados como objeto (formato blocky.vehiculo, versión 1) también.
    for (const j of [CARRO_EJEMPLO_JSON, PUERTA_EJEMPLO_JSON, PLANO_EJEMPLO.vehiculo]) {
      const r = leerGrafo(j, existe);
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.camposDescartados).toBeUndefined();
    }
  });

  it('VERSION_GRAFO no sube (D-33: los campos son añadidos y opcionales)', () => {
    expect(VERSION_GRAFO).toBe(1);
  });

  it('un plano con lógica y nombres se escribe y se lee igual (ida y vuelta), para cada ejemplo', () => {
    for (const e of [{ id: 'guardado', grafo: VEHICULO_CON_LOGICA_EJEMPLO }, ...EJEMPLOS_LOGICA.map((x) => ({ id: x.id, grafo: { ...x.grafo, logica: x.logica } }))]) {
      const r = leerGrafo(aTexto(e.grafo), existe);
      expect(r.ok, e.id).toBe(true);
      if (!r.ok) continue;
      expect(r.grafo, e.id).toEqual(e.grafo);
      expect(r.camposDescartados, e.id).toBeUndefined();
      expect(r.logicaDescartada, e.id).toBeUndefined();
      expect(r.grafo.logica, e.id).toEqual(e.grafo.logica);
    }
  });

  it('una lógica mal armada se descarta entera: el plano abre sin ella y lo dice (camposDescartados y logicaDescartada)', () => {
    const rota = structuredClone(VEHICULO_CON_LOGICA_EJEMPLO) as unknown as { logica: { bloques: Record<string, unknown>[] } };
    rota.logica.bloques[0]!.tipo = 'volar';
    const r = leerGrafo(aTexto(rota as unknown as GrafoVehiculo), existe);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.grafo.logica).toBeUndefined();
    expect(r.logicaDescartada).toBe(true);
    expect(r.camposDescartados).toEqual([UID_LOGICA_DESCARTADA]);
    // El resto del plano se abre igual.
    const { logica: _l, ...sinLogica } = VEHICULO_CON_LOGICA_EJEMPLO;
    expect(r.grafo).toEqual(sinLogica);
    expect(r.soloLectura).toBe(false);
  });

  it('otras lógicas rotas: no es un objeto, listas que no son listas, número que no es finito', () => {
    const base = structuredClone(VEHICULO_CON_LOGICA_EJEMPLO) as unknown as Record<string, unknown>;
    const casos: unknown[] = ['texto', 7, [], { modos: 'normal', bloques: [] }, { modos: [], bloques: 'x' }, null];
    for (const logica of casos) {
      const r = leerGrafo(JSON.stringify({ formato: 'blocky.vehiculo', version: 1, grafo: { ...base, logica } }), existe);
      expect(r.ok).toBe(true);
      if (!r.ok) continue;
      expect(r.grafo.logica, JSON.stringify(logica)).toBeUndefined();
      expect(r.logicaDescartada, JSON.stringify(logica)).toBe(true);
    }
    const infinito = JSON.stringify({ formato: 'blocky.vehiculo', version: 1, grafo: { ...base, logica: { ...LOGICA_DOS_MODOS_EJEMPLO, bloques: [{ id: 'n', tipo: 'numero', parametros: { valor: 1e400, unidad: '' }, entradas: [] }] } } });
    const r = leerGrafo(infinito, existe);
    expect(r.ok && r.logicaDescartada).toBe(true);
  });

  it('una lógica con sentido roto pero forma correcta se conserva (la valida el intérprete, no la lectura)', () => {
    const g = structuredClone(VEHICULO_CON_LOGICA_EJEMPLO);
    const logica = g.logica!;
    logica.bloques = logica.bloques.map((b) => (b.id === 'abre' ? { ...b, parametros: { pieza: 'ya-no-existe', objetivo: 30 } } : b)) as LogicaVehiculo['bloques'];
    const r = leerGrafo(aTexto(g), existe);
    expect(r.ok && r.logicaDescartada).toBeFalsy();
    expect(r.ok && r.grafo.logica).toEqual(g.logica);
  });

  it('un nombre repetido, vacío o mal armado se descarta en esa pieza y la pieza va a camposDescartados; el resto se abre', () => {
    const g = structuredClone(CARRO_EJEMPLO) as unknown as { piezas: Record<string, unknown>[] };
    const por = (uid: string) => g.piezas.find((p) => p.uid === uid)!;
    por('r1').nombre = 'Delantera';
    por('r2').nombre = ' delantera ';
    por('r3').nombre = '';
    por('r4').nombre = 42;
    por('m1').nombre = 'Motor';
    const r = leerGrafo(JSON.stringify({ formato: 'blocky.vehiculo', version: 1, grafo: g }), existe);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const nombre = (uid: string) => r.grafo.piezas.find((p) => p.uid === uid)!.nombre;
    expect(nombre('r1')).toBe('Delantera');
    expect(nombre('r2')).toBeUndefined();
    expect(nombre('r3')).toBeUndefined();
    expect(nombre('r4')).toBeUndefined();
    expect(nombre('m1')).toBe('Motor');
    expect(r.camposDescartados?.sort()).toEqual(['r2', 'r3', 'r4']);
    expect(r.logicaDescartada).toBeUndefined();
    // Después de leer, los nombres de todas las piezas son únicos.
    const todos = [...nombresDePiezas(r.grafo, def).values()].map(normalizarNombre);
    expect(new Set(todos).size).toBe(todos.length);
  });

  it('un nombre en una pieza ya descartada por otro campo no se pierde ni se duplica en camposDescartados', () => {
    const g = structuredClone(PUERTA_EJEMPLO) as unknown as { piezas: Record<string, unknown>[] };
    const a1 = g.piezas.find((p) => p.uid === 'a1')!;
    a1.nombre = 'Puerta';
    a1.actuador = { grupo: 12, modo: 'alternar', reposo: 0, activo: 90 };
    const r = leerGrafo(JSON.stringify({ formato: 'blocky.vehiculo', version: 1, grafo: g }), existe);
    expect(r.ok && r.camposDescartados).toEqual(['a1']);
    expect(r.ok && r.grafo.piezas.find((p) => p.uid === 'a1')!.nombre).toBe('Puerta');
  });

  it('un plano con lógica y un tipo de pieza que ya no existe sigue abriendo, con la pieza faltante y la lógica intactas', () => {
    const g = structuredClone(VEHICULO_CON_LOGICA_EJEMPLO);
    g.piezas.push({ uid: 'x1', tipo: 'inventada', posicion: [3, 0, 0], rotacion: [0, 0, 0], enGrilla: true });
    const r = leerGrafo(aTexto(g), existe);
    expect(r.ok && r.faltantes).toEqual(['x1']);
    expect(r.ok && r.grafo.logica).toEqual(g.logica);
  });
});
