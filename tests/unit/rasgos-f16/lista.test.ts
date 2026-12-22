// BL-T16-RASGOS · criterios 8, 9 y 10 de F16: la receta de dibujos de una pieza (poner, cambiar, borrar), lo que no cabe con su motivo, y los tiempos.
import { describe, expect, it } from 'vitest';
import {
  aplicarRasgos,
  borrarRasgo,
  cambiaElChoque,
  cambiarRasgo,
  caraTocada,
  carasPlanas,
  hondoMaximo,
  idLibre,
  rasgoEnPunto,
  rasgosVigentes,
  rehacerRasgos,
} from '../../../src/catalogo/malla/rasgos';
import { operarBooleana } from '../../../src/catalogo/malla/operaciones/booleanas';
import { mallaDeTriangulos } from '../../../src/catalogo/malla/nucleo/convertir';
import { MOTIVOS_BOOLEANA, booleana, solidoCaja, solidoCilindro, triangulos } from '../../../src/catalogo/parametricas/csg';
import { validarMalla, volumenMallaMm3 } from '../../../src/contratos/malla';
import type { FormaRasgo, Rasgo } from '../../../src/contratos/rasgos';
import { huellaDeMalla } from '../../../src/contratos/rasgos';
import type { PiezaColocada } from '../../../src/contratos/vehiculo';
import { azar, BLOQUE, caraHacia, CATALOGO, cunaDe, formasDe, pieza, rasgo } from './comun';

const circulo = (radioMm: number): FormaRasgo => ({ tipo: 'circulo', radioMm });
const ARRIBA = caraHacia(BLOQUE, [0, 1, 0]);
const DEF = CATALOGO.obtener('bloque');

/** Aplica una lista a la pieza y devuelve la pieza nueva, como hará el taller. */
function con(p: PiezaColocada, lista: Rasgo[]): PiezaColocada {
  const r = aplicarRasgos(p, DEF, lista);
  if (!r.ok) throw new Error(r.motivo);
  const { malla: _m, rasgos: _r, ...resto } = p;
  return { ...resto, ...(r.malla ? { malla: r.malla } : {}), ...(r.rasgos ? { rasgos: r.rasgos } : {}) };
}

describe('la receta', () => {
  const lista = [
    rasgo(ARRIBA, 'r1', circulo(60), 30, [-100, 0]),
    rasgo(ARRIBA, 'r2', { tipo: 'rectangulo', anchoMm: 120, altoMm: 60 }, -20, [100, 50]),
    rasgo(caraHacia(BLOQUE, [1, 0, 0]), 'r3', { tipo: 'sello', sello: 'tornillo', altoMm: 80 }, 15),
  ];

  it('una pieza sin malla no guarda `base`; una ya moldeada, sí', () => {
    const p = con(pieza('bloque'), lista);
    expect(p.rasgos!.base).toBeUndefined();
    expect(p.rasgos!.huella).toBe(huellaDeMalla(p.malla!));
    expect(rasgosVigentes(p)?.lista).toEqual(lista);
    const moldeada = con(pieza('bloque', { malla: cunaDe(30).malla }), [rasgo(cunaDe(30).cara, 'r1', circulo(50), 20)]);
    expect(moldeada.rasgos!.base).toEqual(cunaDe(30).malla);
  });

  it('mover, agrandar, girar, cambiar el hondo o borrar da la misma malla que dibujarlo así desde el comienzo', () => {
    let p = con(pieza('bloque'), lista);
    const cambios = [{ centroMm: [-80, 20] as [number, number] }, { forma: circulo(75) }, { giroGrados: 30 }, { hondoMm: 55 }, { hondoMm: -12 }, { atravesar: true, hondoMm: 20 }];
    let esperada = lista;
    for (const c of cambios) {
      esperada = cambiarRasgo(esperada, 'r1', c);
      p = con(p, cambiarRasgo(p.rasgos!.lista, 'r1', c));
      const nueva = con(pieza('bloque'), esperada);
      expect(p.malla).toEqual(nueva.malla);
      expect(p.rasgos).toEqual(nueva.rasgos);
    }
    p = con(p, borrarRasgo(p.rasgos!.lista, 'r1'));
    expect(p.malla).toEqual(con(pieza('bloque'), lista.slice(1)).malla);
  });

  it('borrar todos devuelve la forma de partida', () => {
    expect(con(con(pieza('bloque'), lista), [])).toEqual(pieza('bloque'));
    const { malla, cara } = cunaDe(30);
    const p = con(pieza('bloque', { malla }), [rasgo(cara, 'r1', circulo(50), 20)]);
    expect(con(p, [])).toEqual(pieza('bloque', { malla }));
  });

  it('lo dibujado en el fondo de otro se va con él, y si se borra queda en la cara', () => {
    const r = rehacerRasgos(BLOQUE, [lista[0]!]);
    if (!r.ok) throw new Error(r.motivo);
    const piso = carasPlanas(r.malla).find((c) => c.plano.normal[1] > 0.99 && Math.abs(c.plano.origenMm[1] - 220) < 1)!;
    const dos = [lista[0]!, rasgo(piso, 'r2', circulo(20), 10)];
    const v = (l: Rasgo[]) => {
      const q = rehacerRasgos(BLOQUE, l);
      return q.ok ? volumenMallaMm3(BLOQUE) - q.volumenMm3 : q.motivo;
    };
    const chico = (v(dos) as number) - (v([dos[0]!]) as number);
    const movido = cambiarRasgo(dos, 'r1', { centroMm: [50, 50], hondoMm: 60, giroGrados: 45 });
    expect(movido[1]!.plano.origenMm[1]).toBeCloseTo(190, 5);
    expect((v(movido) as number) - (v([movido[0]!]) as number)).toBeGreaterThan(chico * 0.9);
    expect(v(borrarRasgo(dos, 'r1'))).toBeGreaterThan(chico * 0.9);
  });

  it('ids libres, el dibujo bajo un punto, hasta dónde se puede jalar y cuándo cambia el choque', () => {
    expect(idLibre([])).toBe('r1');
    expect(idLibre(lista)).toBe('r4');
    const { origenMm, ejeU } = ARRIBA.plano;
    const en = (u: number, y: number): [number, number, number] => [origenMm[0] + ejeU[0] * u, y, origenMm[2] + ejeU[2] * u];
    expect(rasgoEnPunto(lista, en(-100, 220))).toBe('r1');
    expect(rasgoEnPunto(lista, en(-40, 235))).toBe('r1');
    expect(rasgoEnPunto(lista, en(0, 250))).toBeNull();
    expect(hondoMaximo(BLOQUE, lista[0]!)).toEqual({ hundirMm: 499, levantarMm: Infinity });
    expect([{ hondoMm: 10 }, { hondoMm: -10 }, { hondoMm: 11 }, { hondoMm: 5, atravesar: true as const }].map(cambiaElChoque)).toEqual([false, false, true, true]);
  });
});

describe('lo que no cabe: su motivo, y la pieza queda como estaba', () => {
  const bueno = rasgo(ARRIBA, 'r1', circulo(50), 20);
  const p = con(pieza('bloque'), [bueno]);
  const antes = structuredClone(p);
  const falla = (r: Rasgo) => {
    const x = aplicarRasgos(p, DEF, [bueno, r]);
    expect(p).toEqual(antes);
    if (x.ok) throw new Error('cupo');
    expect(x.rasgo).toBe('r2');
    expect(x.motivo.length).toBeGreaterThan(20);
    return x;
  };
  it('muy hondo, más grande que la cara, fuera de la cara, contorno cruzado', () => {
    expect(falla({ ...bueno, id: 'r2', hondoMm: 500 }).rechazo).toEqual({ codigo: 'pared', quedanMm: 0 });
    expect(falla({ ...bueno, id: 'r2', forma: circulo(400) }).rechazo).toEqual({ codigo: 'no-cabe', medidaMm: 800, maximaMm: 500 });
    expect(falla({ ...bueno, id: 'r2', centroMm: [400, 0] }).motivo).toContain('ya no está sobre una cara');
    const ocho: [number, number][] = [[-50, -50], [50, 70], [50, -50], [-50, 50]];
    expect(falla({ ...bueno, id: 'r2', forma: { tipo: 'contorno', puntosMm: ocho } }).motivo).toContain('cruza');
  });
  it('pasar el tope de 3 072 triángulos', () => {
    const muchos = Array.from({ length: 30 }, (_, k) => rasgo(ARRIBA, `r${k + 1}`, { tipo: 'sello', sello: 'rejilla', anchoMm: 60, altoMm: 60, barras: 8 }, 10, [(k % 6) * 75 - 188, Math.floor(k / 6) * 75 - 150]));
    const r = aplicarRasgos(p, DEF, muchos);
    if (r.ok) throw new Error('cupo');
    expect(r.rechazo?.codigo).toBe('tope');
    expect(r.motivo).toContain('3072');
    // Nombra el primero que ya no entra: con los anteriores sí sale.
    const k = muchos.findIndex((x) => x.id === r.rasgo);
    expect(rehacerRasgos(BLOQUE, muchos.slice(0, k)).ok).toBe(true);
    expect(p).toEqual(antes);
  });
  it('una cara curva y una pieza que funciona', () => {
    const cil = mallaDeTriangulos(triangulos(solidoCilindro([0, 0, 0], 0.2, 0.4, 'y')));
    if (!cil.ok) throw new Error(cil.motivo);
    const curva = cil.malla.caras.map((c) => caraTocada(cil.malla, c.id)).filter((c) => !c.ok);
    expect(curva.length).toBeGreaterThanOrEqual(24);
    expect(curva.every((c) => !c.ok && c.rechazo?.codigo === 'cara-curva')).toBe(true);
    expect(carasPlanas(cil.malla)).toHaveLength(2);
    const motor = aplicarRasgos(pieza('motor-electrico'), CATALOGO.obtener('motor-electrico'), [bueno]);
    expect(!motor.ok && motor.rechazo?.codigo).toBe('no-moldeable');
  });
});

describe('lo que se sale de la cara va al CSG', () => {
  it('hundir pasado el borde, en una cara recta y en una inclinada', () => {
    for (const [grados, rumbo] of [[0, 0], [15, 0], [30, 0], [45, 0], [30, 37]] as const) {
      const { malla, cara } = cunaDe(grados, rumbo);
      const r = rehacerRasgos(malla, [rasgo(cara, 'r1', circulo(60), 30, [250, 0]), rasgo(cara, 'r2', circulo(40), 20, [0, 0])]);
      expect(r.ok ? 'ok' : r.motivo).toBe('ok');
      if (!r.ok) continue;
      expect(r.porCsg).toEqual(['r1']);
      expect(validarMalla(r.malla).ok).toBe(true);
    }
  });
  it('levantar en el borde no lo necesita: se recorta ahí', () => {
    const r = rehacerRasgos(BLOQUE, [rasgo(ARRIBA, 'r1', circulo(60), -30, [250, 0])]);
    expect(r.ok && r.porCsg).toEqual([]);
    expect(r.ok && r.volumenMm3 - volumenMallaMm3(BLOQUE)).toBeCloseTo((Math.PI * 3600 * 30) / 2, -4);
  });
  it('Combinar una pieza con varios dibujos ya no revienta la pila: sale o dice por qué', () => {
    for (let s = 0; s < 3; s++) {
      const al = azar(s);
      const l = [0, 1, 2].map((k) => rasgo(ARRIBA, `r${k}`, circulo(40 + al() * 40), 20 + 10 * k, [(al() - 0.5) * 250, (al() - 0.5) * 250]));
      const d = rehacerRasgos(BLOQUE, l);
      if (!d.ok) throw new Error(d.motivo);
      const otra = { ...BLOQUE, vertices: BLOQUE.vertices.map((v) => ({ ...v, p: v.p.map((x, i) => Math.round(x / 2 + [43, 200, 31][i]!)) as [number, number, number] })) };
      for (const tipo of ['unir', 'restar', 'intersecar'] as const) {
        const r = operarBooleana(d.malla, { tipo, otra });
        if (!r.ok) expect(r.motivo.length).toBeGreaterThan(10);
      }
    }
  });
  it('si el árbol de cortes no cabe en la pila, `booleana` da su motivo en vez de lanzar', () => {
    const caja = solidoCaja([0, 0, 0], [1, 1, 1]);
    // Una cadena de planos (cada uno baja un nivel del árbol) y casi toda la pila ya ocupada: se sube desde el fondo hasta que la llamada entra.
    const n = 800;
    const muro = Array.from({ length: n }, (_, i) => ({ vertices: [[-9, i / n, -9], [-9, i / n, 9], [9, i / n, 9]] as [number, number, number][], n: [0, 1, 0] as [number, number, number], w: i / n }));
    const desde = (nivel: number): ReturnType<typeof booleana> => (nivel > 0 ? desde(nivel - 1) : booleana('restar', caja, muro));
    let r: ReturnType<typeof booleana> | null = null;
    for (let nivel = 1 << 17; !r && nivel > 0; nivel = Math.floor(nivel * 0.98)) {
      try {
        r = desde(nivel);
      } catch (e) {
        expect(e).toBeInstanceOf(RangeError);
      }
    }
    if (!r) throw new Error('nunca entró');
    expect(!r.ok && r.motivo).toBe(MOTIVOS_BOOLEANA.muyCargada);
  });
});

describe('tiempos en Node (el iPad, sin medir)', () => {
  const mediana = (f: () => void, n = 9) => {
    const t = Array.from({ length: n }, () => {
      const t0 = performance.now();
      f();
      return performance.now() - t0;
    }).sort((a, b) => a - b);
    return t[n >> 1]!;
  };
  // Medido aparte: 1 a 5 ms y 60 a 75 ms. Aquí con holgura, porque el CI corre varias pruebas a la vez.
  it('marcar un dibujo y rehacer una pieza cerca del tope', () => {
    const { malla, cara } = cunaDe(30);
    const uno = [rasgo(cara, 'r1', circulo(60), 20)];
    const marcar = mediana(() => rehacerRasgos(malla, uno));
    const al = azar(4);
    const lista: Rasgo[] = [];
    for (let k = 0; k < 13; k++) lista.push(rasgo(ARRIBA, `r${k + 1}`, formasDe(65, al)[[6, 4, 0, 5][k % 4]!]!, 10 + k, [(k % 6) * 78 - 195, Math.floor(k / 6) * 90 - 135]));
    const r = rehacerRasgos(BLOQUE, lista);
    if (!r.ok) throw new Error(r.motivo);
    expect(r.triangulos).toBeGreaterThan(2400);
    const rehacer = mediana(() => rehacerRasgos(BLOQUE, lista));
    console.info(`marcar ${marcar.toFixed(1)} ms · rehacer ${lista.length} dibujos (${r.triangulos} triángulos) ${rehacer.toFixed(1)} ms`);
    expect(marcar).toBeLessThan(8 * 5);
    expect(rehacer).toBeLessThan(100 * 5);
  });
});
