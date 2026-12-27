// BL-MJ-4 · la galería «Ejemplos»: cada ejemplo se abre con su id, el cohete es el de referencia de las pruebas de vuelo, los grafos están bien
// armados y el escenario con cinta pasa la lectura del contrato de F12.
import { describe, expect, it } from 'vitest';
import { ejemplosDelTaller, escenarioCintaDeEjemplo } from '../../../src/arranque/ejemplos';
import { leerEscenarioArmado } from '../../../src/contratos/escenario-armado';
import { coheteGaleria, direccionParaEjemplo, EJEMPLOS_GALERIA, ejemploGaleria, ID_EJEMPLO_ESCENARIO_CINTA } from '../../../src/primeros-pasos/galeria';
import { cohete, def } from '../cohete/ayudas';

describe('galería «Ejemplos»', () => {
  const grafos = ejemplosDelTaller(def);

  it('tiene los 7 del encargo, cada uno con miniatura de texto y una línea de qué enseña', () => {
    expect(EJEMPLOS_GALERIA.map((e) => e.nombre)).toEqual(['Carro', 'Cohete', 'Tren', 'Motor armado', 'Reloj', 'Brazo', 'Escenario con cinta', 'Chasis de escalera']);
    for (const e of EJEMPLOS_GALERIA) {
      expect(e.miniatura.trim().length).toBeGreaterThan(0);
      expect(e.ensena.length).toBeGreaterThan(20);
      expect(e.ensena.length).toBeLessThan(120);
    }
    expect(new Set(EJEMPLOS_GALERIA.map((e) => e.id)).size).toBe(EJEMPLOS_GALERIA.length);
  });

  it('cada ejemplo abre un grafo bien armado (uids únicos, uniones y cables entre piezas que existen, piezas del catálogo)', () => {
    for (const e of EJEMPLOS_GALERIA) {
      const crear = grafos[e.id];
      expect(crear, e.id).toBeTypeOf('function');
      const g = crear!();
      expect(g.piezas.length, e.id).toBeGreaterThan(0);
      const uids = new Set(g.piezas.map((p) => p.uid));
      expect(uids.size, e.id).toBe(g.piezas.length);
      for (const p of g.piezas) expect(def(p.tipo), `${e.id}: ${p.tipo}`).toBeTruthy();
      for (const u of g.uniones) {
        expect(uids.has(u.a.pieza), `${e.id}: ${u.uid}`).toBe(true);
        expect(uids.has(u.b.pieza), `${e.id}: ${u.uid}`).toBe(true);
      }
      for (const c of g.cables) expect(uids.has(c.desde) && uids.has(c.hasta), `${e.id}: ${c.uid}`).toBe(true);
    }
  });

  it('cada llamada da una copia nueva (abrir un ejemplo y cambiarlo no toca el de la galería)', () => {
    const a = grafos.carro!();
    a.piezas.pop();
    expect(grafos.carro!().piezas.length).toBe(a.piezas.length + 1);
  });

  it('el cohete es el de referencia de las pruebas de vuelo (empuje/peso ≈ 1,6)', () => {
    const ref = cohete();
    const g = coheteGaleria();
    expect(g.piezas).toEqual(ref.piezas);
    expect(g.uniones).toEqual(ref.uniones);
    expect(g.cables).toEqual(ref.cables);
    expect(g.controles).toEqual(ref.controles);
  });

  it('el brazo trae su regla de Lógica', () => {
    expect(grafos.brazo!().logica?.bloques.length).toBeGreaterThan(0);
  });

  it('el escenario con cinta pasa la lectura del contrato de F12, con caja, empujador y cinta sobre el terreno pedido', () => {
    const esc = escenarioCintaDeEjemplo('plano', '2026-12-18T20:00:00.000Z');
    const r = leerEscenarioArmado(JSON.parse(JSON.stringify(esc)), 'plano');
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.escenario.elementos.map((x) => x.tipo).sort()).toEqual(['cinematico', 'cinta', 'suelto']);
  });

  it('sin `?f12`, el escenario con cinta se abre recargando con la bandera (sin forzar la guía); con ella, sin recargar', () => {
    const e = ejemploGaleria(ID_EJEMPLO_ESCENARIO_CINTA)!;
    expect(direccionParaEjemplo(e, '?guia=1&via=ovalo', false)).toBe('?f12&via=ovalo&ejemplo=escenario-cinta');
    expect(direccionParaEjemplo(e, '', true)).toBeNull();
    expect(direccionParaEjemplo(ejemploGaleria('carro')!, '', false)).toBeNull();
  });
});
