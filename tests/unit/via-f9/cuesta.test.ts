// BL-T9-VIA (criterio 5 de F9): `?via=cuesta`, una vía de ejemplo con una cuesta larga bajo el máximo del contrato, para ver «Falta fuerza» en vivo:
// la locomotora de ejemplo sola la sube; con dos vagones (`?convoy=2`) no, y sale «Falta fuerza: necesitas X N·m».
import { readFileSync } from 'node:fs';
import { fuenteDe } from '../partir/fuente';
import { beforeAll, describe, expect, it } from 'vitest';
import { LOCOMOTORA_EJEMPLO, PLANOS_CONVOY_EJEMPLO } from '../../../src/contratos/ejemplos';
import { CUESTA_EJEMPLO } from '../../../src/contratos/ejemplos/rieles';
import { posicionInicial } from '../../../src/rieles';
import { medidasDeTramo, PENDIENTE_MAX_PCT, prepararVia, validarVia } from '../../../src/contratos/rieles';
import { datosCuesta, DetectorFaltaFuerza } from '../../../src/diagnostico/falta-fuerza';
import { convoyEnFila } from '../../../src/rieles/convoy';
import { calcularHoja } from '../../../src/stats/calculo';
import { cifrasTrenEnVia } from '../../../src/stats/tren-via';
import { filaDePlano } from '../../../src/ui/convoy';
import { Convoy, def, escenarioCon, iniciarRapier } from '../enganche-f8/ayudas';

beforeAll(async () => {
  await iniciarRapier();
});

const prep = prepararVia(CUESTA_EJEMPLO);
const desnivel = CUESTA_EJEMPLO.tramos.reduce((s, t) => s + (t.forma.tipo === 'pendiente' ? t.forma.desnivelM : 0), 0);
const [loco, vagon] = PLANOS_CONVOY_EJEMPLO.map((x) => filaDePlano(x, def));

/** La locomotora y `n` vagones en fila desde la aparición del escenario (como `convoyDePrueba` de main.ts), a fondo. */
function aFondo(n: number, segundos: number) {
  const filas = [{ id: 'locomotora', plano: loco!.plano, atrasM: loco!.atrasM, adelanteM: loco!.adelanteM }];
  for (let i = 1; i <= n; i++) filas.push({ id: `vagon-${i}`, plano: vagon!.plano, atrasM: vagon!.atrasM, adelanteM: vagon!.adelanteM });
  const largoAtras = filas.reduce((s, f, i) => s + (i === 0 ? f.atrasM : f.adelanteM + f.atrasM + 0.15), 0);
  const inicio = posicionInicial(prep, { cerca: [0, 0, 0], rumboGrados: 0 }, largoAtras, loco!.adelanteM)!;
  const t = new Convoy({ ...escenarioCon(CUESTA_EJEMPLO), convoy: convoyEnFila(prep, inicio, filas)! }, PLANOS_CONVOY_EJEMPLO);
  const detector = new DetectorFaltaFuerza(datosCuesta(t.grafo, def, calcularHoja(t.grafo, def)));
  let alt = 0;
  let altMax = -Infinity;
  let aviso = null as ReturnType<DetectorFaltaFuerza['leer']>;
  t.correr(60 * segundos, { acelerar: 1 }, (r, i) => {
    const tel = r.telemetria;
    const vVert = (tel.altitudM - alt) * 60;
    alt = tel.altitudM;
    altMax = Math.max(altMax, tel.altitudM);
    const a = detector.leer({ acelerador: 1, inclinacionGrados: tel.inclinacionGrados, velocidadKmh: tel.velocidadKmh, velocidadVerticalMs: i === 0 ? 0 : vVert, ahoraMs: (i * 1000) / 60, masaKg: tel.tren!.masaTotalKg });
    if (a) aviso = a;
  });
  const fuera = t.ultimo.telemetria.tren!.ruedasTren - t.ultimo.telemetria.tren!.ruedasEnVia;
  t.liberar();
  return { altMax, aviso, fuera };
}

describe('la vía de ejemplo con cuesta (`?via=cuesta`)', () => {
  it('es válida, larga (20 m de cuesta) y no pasa del máximo del contrato', () => {
    expect(validarVia(CUESTA_EJEMPLO)).toEqual([]);
    const pendientes = CUESTA_EJEMPLO.tramos.filter((t) => t.forma.tipo === 'pendiente');
    expect(pendientes.length * 4).toBeGreaterThanOrEqual(20);
    for (const t of pendientes) expect(medidasDeTramo(t).pendienteMaxPct).toBeLessThanOrEqual(PENDIENTE_MAX_PCT);
    expect(desnivel).toBeCloseTo(3.75, 6);
  });

  it('las stats lo anticipan: la locomotora sola «sube hasta» más que la cuesta; con dos vagones, menos', () => {
    const pct = medidasDeTramo(CUESTA_EJEMPLO.tramos[1]!).pendienteMaxPct;
    const sola = cifrasTrenEnVia(LOCOMOTORA_EJEMPLO, def).find((c) => c.nombre === 'Sube hasta')!.valor!;
    const conDos = cifrasTrenEnVia(LOCOMOTORA_EJEMPLO, def, { creaciones: 2, masaKg: 2 * vagon!.masaKg }).find((c) => c.nombre === 'Sube hasta')!.valor!;
    expect(sola).toBeGreaterThan(pct);
    expect(conDos).toBeLessThan(pct);
  });

  it('la locomotora sola llega arriba sin aviso', () => {
    const r = aFondo(0, 14);
    expect(r.altMax).toBeGreaterThan(desnivel * 0.95);
    expect(r.aviso).toBeNull();
    expect(r.fuera).toBe(0);
  });

  it('con dos vagones se queda en la cuesta y sale «Falta fuerza» con la cifra que necesita', () => {
    const r = aFondo(2, 16);
    expect(r.altMax).toBeLessThan(desnivel * 0.8);
    expect(r.aviso).not.toBeNull();
    expect(r.aviso!.deficit!.pedido).toBeGreaterThan(r.aviso!.deficit!.disponible);
    expect(r.fuera).toBe(0);
  });

  it('`?via=cuesta` la abre en la app (main.ts), como `?via=ovalo`', () => {
    const main = fuenteDe('src/main.ts') + readFileSync('src/perezoso/via.ts', 'utf8');
    expect(main).toMatch(/\{ ovalo: OVALO_EJEMPLO, cuesta: CUESTA_EJEMPLO \}/);
  });
});
