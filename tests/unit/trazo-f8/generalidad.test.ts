// F8 tanda 4 (BL-T8-TRAZO), criterio 13: nada trata la vía de ejemplo como caso especial. El mismo trazo, girado a cada rumbo de 15° y después de una curva
// (extremos fuera de la grilla), se une igual a los tramos fijos; y la hoja ubica un fallo siempre que el contrato lo marca, en trazos al azar.
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../../src/contratos/comunes';
import { conexionesDeVia, extremosLibres, validarVia, type TramoVia, type Via } from '../../../src/contratos/rieles';
import { analizarTrazo, EditorVia, libreDesdeMundo } from '../../../src/rieles/editor-via';

const RAD = Math.PI / 180;
/** Gira un punto del suelo alrededor del origen (el mismo sentido que el rumbo). */
const girar = (p: Vec3, g: number): Vec3 => [p[0] * Math.cos(g * RAD) + p[2] * Math.sin(g * RAD), p[1], -p[0] * Math.sin(g * RAD) + p[2] * Math.cos(g * RAD)];

describe('generalidad del trazo libre', () => {
  for (let rumbo = 0; rumbo < 360; rumbo += 15) {
    it(`a rumbo ${rumbo}°: sale de un recto, pasa por un punto y llega a otro recto, sin fallos`, () => {
      const fin = girar([4, 0, 24], rumbo);
      const via: Via = {
        id: 'g',
        nombre: 'g',
        tramos: [
          { id: 'a', forma: { tipo: 'recto', largoM: 4 }, posicion: [0, 0, 0], rumboGrados: rumbo },
          { id: 'b', forma: { tipo: 'recto', largoM: 4 }, posicion: fin, rumboGrados: rumbo },
        ],
      };
      const ed = new EditorVia(via);
      ed.elegir('trazo');
      ed.anadirPunto(girar([0.2, 0, 4.2], rumbo));
      ed.anadirPunto(girar([2, 0, 14], rumbo));
      ed.anadirPunto(girar([3.8, 0, 23.8], rumbo));
      expect(validarVia(ed.via)).toEqual([]);
      expect(conexionesDeVia(ed.via)).toHaveLength(2);
      expect(extremosLibres(ed.via)).toHaveLength(2);
    });
  }

  it('después de una curva de 15° (extremo fuera de la grilla y de los 15° del rumbo) el trazo sale de su extremo sin hueco ni giro', () => {
    for (const lado of [1, -1]) {
      const via: Via = { id: 'c', nombre: 'c', tramos: [{ id: 'c', forma: { tipo: 'curva', radioM: 5, anguloGrados: 15 * lado }, posicion: [0, 0, 0], rumboGrados: 0 }] };
      const ed = new EditorVia(via);
      const e = extremosLibres(via).find((x) => x.lado === 'fin')!;
      ed.elegir('trazo');
      ed.anadirPunto([e.posicion[0] + 0.3, 0, e.posicion[2] + 0.3]);
      ed.anadirPunto([e.posicion[0] + e.direccion[0] * 10, 0, e.posicion[2] + e.direccion[2] * 10]);
      expect(validarVia(ed.via)).toEqual([]);
      expect(conexionesDeVia(ed.via)).toHaveLength(1);
    }
  });

  it('en 300 trazos al azar, la hoja ubica al menos un segmento cada vez que el contrato marca curva cerrada o pendiente, y ninguno si no la marca', () => {
    let semilla = 7;
    const azar = () => ((semilla = (semilla * 16807) % 2147483647) - 1) / 2147483646;
    let conFallo = 0;
    for (let k = 0; k < 300; k++) {
      const n = 3 + Math.floor(azar() * 6);
      const w: Vec3[] = [[0, 0, 0]];
      for (let i = 1; i < n; i++) {
        const prev = w[i - 1]!;
        w.push([prev[0] + (azar() - 0.5) * 8, Math.round((prev[1] + (azar() - 0.5) * 1.5) * 4) / 4, prev[2] + 2 + azar() * 6]);
      }
      const t: TramoVia = libreDesdeMundo('t', w, Math.floor(azar() * 24) * 15);
      const via: Via = { id: 'r', nombre: 'r', tramos: [t] };
      const fallos = validarVia(via);
      const a = analizarTrazo(via, 't')!;
      for (const tipo of ['curva-cerrada', 'pendiente-excesiva'] as const) {
        const f = fallos.find((x) => x.tipo === tipo);
        const marcas = a.marcas.filter((m) => m.tipo === tipo);
        if (f) {
          conFallo++;
          expect(marcas.length).toBeGreaterThan(0);
          // La cifra que se ve es la del contrato en el peor tramo de puntos.
          expect(marcas.some((m) => m.valor === f.cifra!.valor)).toBe(true);
          for (const m of marcas) expect(m.mover).toBeGreaterThanOrEqual(m.desdePunto);
        } else expect(marcas).toHaveLength(0);
      }
    }
    expect(conFallo).toBeGreaterThan(30);
  });
});
