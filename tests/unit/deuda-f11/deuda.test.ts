// BL-T11-DEUDA (criterios 4 y 5 de F11): la cola de F10. Caja que marca lo que toca (S12), pieza elegida tras colocar (ES3), Volteado apagado antes
// con su motivo (SM6), colocar con teclado sobre la cara (ES5), silueta de «Guardar como pieza» (S17) y costo del raycast del encaje.
import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { cargarCatalogo } from '../../../src/catalogo';
import { CARRO_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { AccionSeleccion } from '../../../src/contratos/seleccion';
import type { GrafoVehiculo, PiezaColocada } from '../../../src/contratos/vehiculo';
import { grafoVacio } from '../../../src/contratos/vehiculo';
import { candidataEnSuelo, puntosLibres } from '../../../src/editor/candidata';
import { deslizarSobreCara, encajar, mallaConEsfera, mallaDePieza, PASO_DESLIZAR_M, superficieBajoRayo, superficieDePunto, type CandidataEncaje } from '../../../src/editor/encaje-superficie';
import { apagarVolteadoSiNoSe, EditorSeleccion } from '../../../src/editor/seleccion';
import { duplicarVolteado, motivoSinVolteado } from '../../../src/editor/simetria';
import { eleccionTrasColocar } from '../../../src/editor/taller';
import { envolvente, GestoCaja, siluetaTocaRect, svgMarcasCaja, textoPlacaCaja, type EventoGestoCaja } from '../../../src/ui/caja-seleccion';
import { SILUETA_GUARDAR_PX, svgSiluetaPiezas } from '../../../src/ui/guardar-pieza';
import { ModeloVehiculo } from '../../../src/vehiculo/modelo';
import { rayosDePrueba, vehiculoDe40Esculpidas } from './vehiculo-40';

const def = cargarCatalogo().obtener;

/** Un Bloque suelto en (x, y, z). */
const bloque = (uid: string, x: number, y = 0.25, z = 0): PiezaColocada => ({ uid, tipo: 'bloque', posicion: [x, y, z], rotacion: [0, 0, 0], enGrilla: true });
const grafo = (...piezas: PiezaColocada[]): GrafoVehiculo => ({ ...grafoVacio('Prueba'), piezas });

describe('S12 · la caja marca lo que toca mientras se arrastra', () => {
  const cuadro = (x: number, y: number, l = 20): [number, number][] => [[x, y], [x + l, y], [x + l, y + l], [x, y + l]];

  it('un contorno discontinuo (polígono) por cada pieza tocada, con la envolvente de su silueta', () => {
    const svg = svgMarcasCaja([cuadro(0, 0), [...cuadro(50, 50), [60, 60]]]);
    expect(svg.match(/<polygon /g)).toHaveLength(2);
    expect(svg).toContain('class="bl-caja-sel__marca"');
    expect(svg).toContain('data-prueba="caja-marca"');
    // El punto de adentro (60, 60) no es parte de la envolvente.
    expect(svg).not.toContain('60,60');
    expect(svgMarcasCaja([])).toBe('');
  });

  it('se marca lo mismo que entra: «lo que toca» la caja, también lo que la cruza sin quedar adentro, y la placa cuenta esas', () => {
    const piezas = [cuadro(0, 0), cuadro(90, 0), cuadro(300, 300)];
    const rect = { desde: [10, 10] as [number, number], hasta: [100, 40] as [number, number] };
    const tocadas = piezas.filter((p) => siluetaTocaRect(p, rect));
    expect(tocadas).toHaveLength(2);
    expect(svgMarcasCaja(tocadas).match(/<polygon /g)).toHaveLength(2);
    expect(textoPlacaCaja(tocadas.length)).toBe('Caja · 2 piezas');
  });

  it('el gesto avisa la caja mientras se arrastra (no final) y al soltar (final): ahí se marcan y luego se eligen', () => {
    const ev: EventoGestoCaja[] = [];
    const g = new GestoCaja((e) => ev.push(e));
    g.bajar({ id: 1, x: 10, y: 10, tipo: 'mouse', boton: 0, shift: true, vacio: true, armada: false });
    g.mover(1, 60, 50);
    g.subir(1, 80, 60, 'mouse');
    const cajas = ev.filter((e): e is Extract<EventoGestoCaja, { tipo: 'caja' }> => e.tipo === 'caja');
    expect(cajas.filter((c) => !c.final).length).toBeGreaterThanOrEqual(2);
    expect(cajas.at(-1)).toMatchObject({ final: true, rect: { desde: [10, 10], hasta: [80, 60] } });
    expect(ev.at(-1)).toEqual({ tipo: 'fin' });
  });
});

describe('ES3 · la pieza recién colocada queda elegida', () => {
  it('se elige la que se puso, y deshacer quita la pieza en un solo paso (elegir no es un paso)', () => {
    const m = new ModeloVehiculo(grafoVacio('Prueba'));
    const sel = new EditorSeleccion(m, def);
    const c = candidataEnSuelo(m.grafo, def, 'bloque', new Vector3(0.5, 0, 0), [0, 0, 0])!;
    m.colocar(c.pieza, c.uniones, c.controles);
    const s = eleccionTrasColocar(m.grafo, c.pieza.uid);
    expect(s).toEqual({ tipo: 'pieza', pieza: c.pieza.uid });
    sel.elegir(s!);
    expect(sel.seleccion).toEqual({ tipo: 'pieza', pieza: c.pieza.uid });
    // La barra tiene las acciones de una pieza (Quitar, Duplicar…).
    expect(sel.acciones().some((a) => a.id === 'quitar' && a.lugar === 'barra')).toBe(true);
    m.deshacer();
    expect(m.grafo.piezas).toHaveLength(0);
    sel.validar();
    expect(sel.seleccion.tipo).toBe('nada');
  });

  it('si la pieza no quedó en el grafo (un filtro la rechazó), no se elige nada', () => {
    expect(eleccionTrasColocar(grafoVacio('Prueba'), 'b9')).toBeNull();
  });
});

describe('SM6 · «Volteado» se apaga antes, con su motivo', () => {
  it('cruza X = 0: el motivo es el de duplicarVolteado (la misma comprobación, sin repetirla)', () => {
    const g = grafo(bloque('b1', 0));
    const m = motivoSinVolteado(g, def, ['b1']);
    expect(m).toMatch(/cruza el plano X = 0/);
    expect(m).toBe(duplicarVolteado(g, def, ['b1']).motivo);
  });

  it('la copia chocaría con algo: también se apaga antes (antes avisaba al tocarlo)', () => {
    // La rueda r1 del carro: su copia del otro lado cae donde está r2.
    const m = motivoSinVolteado(CARRO_EJEMPLO, def, ['r1']);
    expect(m).toBeTruthy();
    expect(duplicarVolteado(CARRO_EJEMPLO, def, ['r1']).ok).toBe(false);
  });

  it('con lugar libre del otro lado, sigue encendido', () => {
    expect(motivoSinVolteado(grafo(bloque('b1', 1)), def, ['b1'])).toBeNull();
  });

  it('en la barra: «Volteado» con disponible = false y el motivo (title y placa); también cuando la copia chocaría', () => {
    const m = new ModeloVehiculo(grafo(bloque('b1', 0), bloque('b2', 1)));
    const sel = new EditorSeleccion(m, def, { contextoF10: () => ({ listas: ['espejo', 'duplicarVolteado'], espejo: false }), accionF10: () => ({ ok: true }) });
    sel.elegir({ tipo: 'pieza', pieza: 'b1' });
    const v = sel.acciones().find((a) => a.id === 'duplicarVolteado')!;
    expect(v).toMatchObject({ disponible: false });
    expect(v.motivo).toMatch(/cruza el plano/i);
    sel.elegir({ tipo: 'pieza', pieza: 'b2' });
    expect(sel.acciones().find((a) => a.id === 'duplicarVolteado')).toMatchObject({ disponible: true });
    // Choque: un Bloque en x = −1 ocupa el lugar de la copia de b2.
    const m2 = new ModeloVehiculo(grafo(bloque('b2', 1), bloque('b3', -1)));
    const sel2 = new EditorSeleccion(m2, def, { contextoF10: () => ({ listas: ['espejo', 'duplicarVolteado'], espejo: false }), accionF10: () => ({ ok: true }) });
    sel2.elegir({ tipo: 'pieza', pieza: 'b2' });
    const v2 = sel2.acciones().find((a) => a.id === 'duplicarVolteado')!;
    expect(v2.disponible).toBe(false);
    expect(v2.motivo).toBe(motivoSinVolteado(m2.grafo, def, ['b2']));
  });

  it('apagarVolteadoSiNoSe no pregunta si el botón no está o ya está apagado', () => {
    let preguntas = 0;
    const motivo = () => (preguntas++, 'no');
    const a: AccionSeleccion[] = [{ id: 'duplicarVolteado', disponible: false, lugar: 'barra', motivo: 'ya' } as AccionSeleccion];
    expect(apagarVolteadoSiNoSe(a, motivo)).toBe(a);
    expect(apagarVolteadoSiNoSe([], motivo)).toEqual([]);
    expect(preguntas).toBe(0);
  });
});

describe('ES5 · colocar con el teclado sobre la cara', () => {
  const m = new ModeloVehiculo(grafo(bloque('b1', 0)));
  const arriba = puntosLibres(m.grafo, def).find((p) => p.pieza === 'b1' && p.normal.y > 0.9)!;

  it('[ y ] ponen el fantasma sobre la cara del punto (superficieDePunto) con el encaje', () => {
    const sup = superficieDePunto(arriba);
    expect(sup).toMatchObject({ pieza: 'b1', normal: [0, 1, 0], aproximada: false });
    const c = encajar(m.grafo, def, 'bloque', sup) as CandidataEncaje;
    expect(c?.valida).toBe(true);
    expect(c.encaje?.superficie.pieza).toBe('b1');
  });

  it('las flechas deslizan el punto 0,125 m por la cara; R y Mayús + R giran ±15° sobre la normal', () => {
    const sup = superficieDePunto(arriba);
    const corrida = deslizarSobreCara(m.grafo, def, sup, [1, 0, 0])!;
    expect(corrida.punto[0] - sup.punto[0]).toBeCloseTo(PASO_DESLIZAR_M, 6);
    expect(corrida.normal).toEqual([0, 1, 0]);
    // Más allá del borde de la cara (0,25 m del centro): se queda (null).
    let s = sup;
    let pasos = 0;
    for (; pasos < 10; pasos++) {
      const n = deslizarSobreCara(m.grafo, def, s, [1, 0, 0]);
      if (!n) break;
      s = n;
    }
    expect(pasos).toBe(2);
    const g0 = encajar(m.grafo, def, 'aleta', corrida, 0)!.pieza.rotacion;
    const g15 = encajar(m.grafo, def, 'aleta', corrida, 15)!.pieza.rotacion;
    const gm15 = encajar(m.grafo, def, 'aleta', corrida, -15)!.pieza.rotacion;
    expect(g15).not.toEqual(g0);
    expect(gm15).not.toEqual(g15);
    expect(gm15[1]).toBeCloseTo(-g15[1], 6);
  });
});

describe('S17 · la silueta de 64 × 48 de «Guardar como pieza»', () => {
  it('escala las siluetas para caber en 64 × 48 con margen, centradas', () => {
    const svg = svgSiluetaPiezas([envolvente([[100, 100], [300, 100], [300, 200], [100, 200]])])!;
    const nums = [...svg.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
    expect(SILUETA_GUARDAR_PX).toEqual([64, 48]);
    for (const [x, y] of nums) {
      expect(x).toBeGreaterThanOrEqual(4 - 1e-9);
      expect(x).toBeLessThanOrEqual(60 + 1e-9);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(48);
    }
    // 200 × 100 px → 56 × 28: centrada en alto (10 … 38).
    expect(Math.min(...nums.map((n) => n[1]!))).toBeCloseTo(10, 6);
    expect(Math.max(...nums.map((n) => n[1]!))).toBeCloseTo(38, 6);
  });

  it('nada que dibujar (sin piezas en pantalla, o puntos no finitos): null, la hoja usa la miniatura', () => {
    expect(svgSiluetaPiezas([])).toBeNull();
    expect(svgSiluetaPiezas([[[0, 0], [NaN, 1], [2, 2]]])).toBeNull();
  });
});

describe('criterio 5 · costo del raycast del encaje con 40 piezas esculpidas', () => {
  const g = vehiculoDe40Esculpidas();
  const rayos = rayosDePrueba();

  /** El raycast de antes (sin la esfera ni la memoria): la referencia para que el resultado no cambie. */
  const raycastPlano = (r: (typeof rayos)[number]) => {
    const o = new Vector3(...r.origen);
    const d = new Vector3(...r.dir).normalize();
    let mejor: { s: number; pieza: string } | null = null;
    for (const p of g.piezas) {
      for (const t of mallaDePieza(def(p.tipo)!, p).tris) {
        if (t.normal.dot(d) >= 0) continue;
        const e1 = t.b.clone().sub(t.a);
        const e2 = t.c.clone().sub(t.a);
        const pv = d.clone().cross(e2);
        const det = e1.dot(pv);
        if (Math.abs(det) < 1e-12) continue;
        const s0 = o.clone().sub(t.a);
        const u = s0.dot(pv) / det;
        if (u < -1e-7 || u > 1 + 1e-7) continue;
        const q = s0.clone().cross(e1);
        const v = d.dot(q) / det;
        if (v < -1e-7 || u + v > 1 + 1e-7) continue;
        const s = e2.dot(q) / det;
        if (s >= 0 && (!mejor || s < mejor.s)) mejor = { s, pieza: p.uid };
      }
    }
    return mejor;
  };

  it('el vehículo de prueba es pesado: 40 piezas de cientos de triángulos', () => {
    expect(g.piezas).toHaveLength(40);
    expect(mallaDePieza(def('bloque')!, g.piezas[0]!).tris.length).toBeGreaterThan(200);
  });

  it('da lo mismo que recorrer todos los triángulos (misma pieza y punto)', () => {
    for (const r of rayos.slice(0, 60)) {
      const a = superficieBajoRayo(g, def, r);
      const b = raycastPlano(r);
      expect(a?.pieza ?? null).toBe(b?.pieza ?? null);
      if (a && b) {
        const o = new Vector3(...r.origen);
        const d = new Vector3(...r.dir).normalize();
        expect(new Vector3(...a.punto).distanceTo(o.addScaledVector(d, b.s))).toBeLessThan(1e-3);
      }
    }
  });

  it('una consulta tarda menos de 2 ms (presupuesto propuesto), con la malla de memoria', () => {
    for (const r of rayos) superficieBajoRayo(g, def, r);
    const t0 = performance.now();
    for (let k = 0; k < 3; k++) for (const r of rayos) superficieBajoRayo(g, def, r);
    const ms = (performance.now() - t0) / (3 * rayos.length);
    console.log(`encaje: ${ms.toFixed(3)} ms por consulta (40 esculpidas, Node)`);
    expect(ms).toBeLessThan(2);
  });

  it('la memoria se rehace si la pieza cambia (otra pose o escultura), aunque sea el mismo objeto', () => {
    const p = structuredClone(g.piezas[0]!);
    const a = mallaConEsfera(def('bloque')!, p);
    expect(mallaConEsfera(def('bloque')!, p)).toBe(a);
    p.posicion = [p.posicion[0] + 1, p.posicion[1], p.posicion[2]];
    const b = mallaConEsfera(def('bloque')!, p);
    expect(b).not.toBe(a);
    expect(b.centro.x - a.centro.x).toBeCloseTo(1, 6);
  });
});
