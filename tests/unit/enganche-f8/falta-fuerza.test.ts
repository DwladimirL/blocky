// BL-T8-ENGANCHE (criterio 10b): «Falta fuerza» con la masa de todo el convoy enganchado. Una locomotora y dos vagones guardados aparte no suben el 20 %:
// el aviso pide el par para la masa de los tres (la de `Telemetria.tren.masaTotalKg`); la locomotora sola sí sube, y un vagón suelto ya no cuenta.
import { beforeAll, describe, expect, it } from 'vitest';
import { PLANOS_CONVOY_EJEMPLO } from '../../../src/contratos/ejemplos';
import { PENDIENTE_MAX_PCT, prepararVia } from '../../../src/contratos/rieles';
import { calcularFaltaFuerza, conMasaConvoy, datosCuesta, DetectorFaltaFuerza, parPedidoCuestaNm } from '../../../src/diagnostico/falta-fuerza';
import { convoyEnFila } from '../../../src/rieles/convoy';
import { calcularHoja } from '../../../src/stats/calculo';
import { filaDePlano } from '../../../src/ui/convoy';
import { Convoy, def, encadenar, escenarioCon, iniciarRapier, pendienteExacta } from './ayudas';

beforeAll(async () => {
  await iniciarRapier();
});

const p = pendienteExacta(PENDIENTE_MAX_PCT);
const cuesta = encadenar('cuesta-20', [{ tipo: 'recto', largoM: 10 }, ...Array.from({ length: Math.ceil(6 / p.largoM) }, () => ({ tipo: 'pendiente' as const, ...p })), { tipo: 'recto', largoM: 8 }]);
const [loco, vagon] = PLANOS_CONVOY_EJEMPLO.map((x) => filaDePlano(x, def));

function convoyEn(cuantosVagones: number) {
  const elegidas = [{ id: 'locomotora', plano: loco!.plano, atrasM: loco!.atrasM, adelanteM: loco!.adelanteM }];
  for (let i = 1; i <= cuantosVagones; i++) elegidas.push({ id: `vagon-${i}`, plano: vagon!.plano, atrasM: vagon!.atrasM, adelanteM: vagon!.adelanteM });
  const convoy = convoyEnFila(prepararVia(cuesta), { tramo: 't0', distanciaM: 8, sentido: 1 }, elegidas)!;
  return new Convoy({ ...escenarioCon(cuesta), convoy }, PLANOS_CONVOY_EJEMPLO);
}

/** Corre a fondo y lee el detector de «Falta fuerza» cada paso, con la masa enganchada de la telemetría. */
function aFondo(t: Convoy, segundos: number) {
  const hoja = calcularHoja(t.grafo, def);
  const detector = new DetectorFaltaFuerza(datosCuesta(t.grafo, def, hoja));
  let alt = 0;
  let aviso = null as ReturnType<DetectorFaltaFuerza['leer']>;
  let altMax = -Infinity;
  t.correr(60 * segundos, { acelerar: 1 }, (r, i) => {
    const tel = r.telemetria;
    const vVert = (tel.altitudM - alt) * 60;
    alt = tel.altitudM;
    altMax = Math.max(altMax, tel.altitudM);
    const a = detector.leer({ acelerador: 1, inclinacionGrados: tel.inclinacionGrados, velocidadKmh: tel.velocidadKmh, velocidadVerticalMs: i === 0 ? 0 : vVert, ahoraMs: (i * 1000) / 60, masaKg: tel.tren!.masaTotalKg });
    if (a) aviso = a;
  });
  return { aviso, altMax, masa: t.ultimo.telemetria.tren!.masaTotalKg };
}

describe('«Falta fuerza» cuenta la masa del convoy (10b)', () => {
  it('la locomotora con dos vagones no sube el 20 %: el aviso pide el par para la masa de los tres', () => {
    const t = convoyEn(2);
    const r = aFondo(t, 16);
    const radio = datosCuesta(t.grafo, def, calcularHoja(t.grafo, def)).radioM!;
    t.liberar();
    const masaTres = loco!.masaKg + 2 * vagon!.masaKg;
    expect(r.masa).toBeCloseTo(masaTres, 0);
    expect(r.aviso).not.toBeNull();
    expect(r.aviso!.deficit).not.toBeNull();
    const d = r.aviso!.deficit!;
    expect(d.pedido).toBeGreaterThan(d.disponible);
    // El par pedido es el de los tres en la cuesta (con la inclinación que se leyó, entre la del 20 % y el plano).
    const pedidoMax = parPedidoCuestaNm(masaTres, radio, (Math.atan(PENDIENTE_MAX_PCT / 100) * 180) / Math.PI);
    expect(d.pedido).toBeLessThanOrEqual(pedidoMax * 1.01);
    expect(d.pedido).toBeGreaterThan(parPedidoCuestaNm(loco!.masaKg, radio, (Math.atan(PENDIENTE_MAX_PCT / 100) * 180) / Math.PI));
  });

  it('la locomotora sola sí sube (con el mismo par, su masa alcanza) y no hay aviso', () => {
    const t = convoyEn(0);
    const r = aFondo(t, 12);
    t.liberar();
    expect(r.masa).toBeCloseTo(loco!.masaKg, 0);
    expect(r.aviso).toBeNull();
    expect(r.altMax).toBeGreaterThan(p.desnivelM * Math.ceil(6 / p.largoM) * 0.9);
  });

  it('la masa que cuenta es la enganchada: si llega la del convoy manda sobre la del grafo, y un vagón suelto deja de contar', () => {
    const t = convoyEn(2);
    const datos = datosCuesta(t.grafo, def, calcularHoja(t.grafo, def));
    t.liberar();
    const tres = loco!.masaKg + 2 * vagon!.masaKg;
    expect(datos.masaKg).toBeCloseTo(tres, 0);
    const conDos = conMasaConvoy(datos, loco!.masaKg + vagon!.masaKg);
    expect(conDos.masaKg).toBeCloseTo(loco!.masaKg + vagon!.masaKg, 6);
    expect(conMasaConvoy(datos, undefined)).toBe(datos);
    expect(conMasaConvoy(datos, 0)).toBe(datos);
    const grados = (Math.atan(0.15) * 180) / Math.PI;
    const r3 = calcularFaltaFuerza(datos, grados);
    const r1 = calcularFaltaFuerza(conMasaConvoy(datos, loco!.masaKg), grados);
    expect(r3.tipo).toBe('deficit');
    expect(r1.tipo).toBe('alcanza');
  });
});
