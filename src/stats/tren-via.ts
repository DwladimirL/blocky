// Nodo `calculo-stats`, parte del tren sobre la vía (F8, BL-T8-VIA): masa del tren, tracción en el riel y la cuesta más empinada que sube, estimadas sin simular (D-6),
// con las mismas fórmulas y constantes que la física (rodadura, agarre del riel) y el mismo par en las ruedas que la hoja (`cifrasTren`).
// Cada cifra lleva unidad y qué la sube o la baja; lo que no se puede calcular sale «—» con su motivo (RD-10). General: sale del grafo, no de un tren de ejemplo.
import type { Uid } from '../contratos/comunes';
import type { Cifra } from '../contratos/stats';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { ANCHO_VIA_M, PENDIENTE_MAX_PCT, TOLERANCIA_ANCHO_M } from '../contratos/rieles';
import { COEF_RODADURA } from '../fisica/constantes';
import { masaPiezaKg, parametrosDeRueda } from '../fisica/ruedas';
import { arbolesDeGiro, conMasaDeTransmision } from '../transmision';
import type { BuscarDef } from '../vehiculo/geometria';
import { GRAVEDAD_REF } from '../vehiculo/geometria';
import { planTren } from '../fisica/tren-motriz';
import { cifrasTren } from './tren';

/** Lo que el tren lleva para subir una cuesta: la forma de `DatosCuesta` de «Falta fuerza» (`src/diagnostico/falta-fuerza.ts`), con las ruedas de tren. */
export interface DatosTrenVia {
  /** Masa de todo el tren (el vehículo entero, con sus vagones unidos), en kg, o null. */
  masaKg: number | null;
  /** Radio de la rueda de tren motriz más chica, en m, o null si ninguna es motriz. */
  radioM: number | null;
  /** Par en las ruedas motrices, sumado, en N·m (`parRueda` de la hoja), o null con su motivo. */
  parRuedaNm: number | null;
  motivoPar?: string;
  ruedasMotrices: number;
  /** Cuántas ruedas de tren tiene (unidas con bisagra). */
  ruedasTren: number;
  /** El agarre más bajo de sus ruedas motrices sobre el riel (μ). */
  agarreMu: number | null;
}

/** Las ruedas de tren unidas con bisagra (las que la vía guía) y cuáles de ellas son motrices (reciben la orden de acelerar o el par de un camino de uniones). */
function ruedasDeTren(grafo: GrafoVehiculo, def: BuscarDef): { todas: Uid[]; motrices: Uid[] } {
  const bis = new Set(grafo.uniones.filter((u) => u.tipo === 'bisagra').flatMap((u) => [u.a.pieza, u.b.pieza]));
  const todas = grafo.piezas.filter((p) => def(p.tipo)?.categoria === 'rueda-tren' && bis.has(p.uid)).map((p) => p.uid);
  const conAcelerar = new Set(grafo.controles.filter((c) => c.accion === 'acelerar').map((c) => c.pieza));
  const porCamino = new Set(planTren(grafo, def).motores.flatMap((m) => m.ramas.map((r) => r.rueda)));
  const porTransmision = new Set(arbolesDeGiro(grafo, def).flatMap((a) => a.ruedas));
  return { todas, motrices: todas.filter((u) => conAcelerar.has(u) || porCamino.has(u) || porTransmision.has(u)) };
}

/** Los datos del tren para estimar sus cifras y para «Falta fuerza» (D-36) con la masa de todo el tren. */
export function datosTrenVia(completo: GrafoVehiculo, deCatalogo: BuscarDef): DatosTrenVia {
  // F19: con la masa de su transmisión armada, si tiene.
  const { grafo, def } = conMasaDeTransmision(completo, deCatalogo);
  const { todas, motrices } = ruedasDeTren(grafo, def);
  const masa = grafo.piezas.reduce((s, p) => s + (def(p.tipo) ? masaPiezaKg(def(p.tipo)!, p) : 0), 0);
  const par = cifrasTren(grafo, def).parRueda;
  const radios = motrices.map((u) => parametrosDeRueda(def, grafo, u)?.radioM ?? 0).filter((r) => r > 0);
  const mus = motrices.map((u) => parametrosDeRueda(def, grafo, u)?.agarreMu ?? 0).filter((m) => m > 0);
  return {
    masaKg: masa > 0 ? masa : null,
    radioM: radios.length > 0 ? Math.min(...radios) : null,
    parRuedaNm: par.valor !== null && Number.isFinite(par.valor) ? par.valor : null,
    ...(par.valor === null && par.motivo ? { motivoPar: par.motivo } : {}),
    ruedasMotrices: motrices.length,
    ruedasTren: todas.length,
    agarreMu: mus.length > 0 ? Math.min(...mus) : null,
  };
}

/**
 * La fuerza que el tren puede hacer sobre el riel, en N: el par de las ruedas motrices sobre su radio, sin pasar de lo que deja el agarre del acero
 * (μ × el peso que cargan las ruedas motrices, repartido por igual entre todas las ruedas de tren). null con su motivo si no se puede calcular.
 */
export function traccionMaxRielN(d: DatosTrenVia, g = GRAVEDAD_REF): { valor: number | null; motivo?: string } {
  if (d.ruedasTren === 0) return { valor: null, motivo: 'no tiene ruedas de tren' };
  if (d.ruedasMotrices === 0 || d.radioM === null) return { valor: null, motivo: 'ninguna rueda de tren es motriz (ninguna recibe la orden de acelerar)' };
  if (d.masaKg === null) return { valor: null, motivo: 'no se puede calcular la masa' };
  if (d.parRuedaNm === null) return { valor: null, motivo: d.motivoPar ?? 'no hay motor con energía' };
  const porPar = d.parRuedaNm / d.radioM;
  const porAgarre = (d.agarreMu ?? 0) * d.masaKg * g * (d.ruedasMotrices / d.ruedasTren);
  return { valor: Math.min(porPar, porAgarre) };
}

/**
 * La cuesta más empinada que el tren sube a paso lento, en %: donde la tracción iguala al peso por la cuesta más la rodadura, `m·g·(sen θ + Crr·cos θ)`
 * (la misma fórmula de «Falta fuerza», con `COEF_RODADURA` de la física). Puede pasar de `PENDIENTE_MAX_PCT`: la vía no deja cuestas más empinadas que eso.
 */
export function cuestaMaxPct(traccionN: number, masaKg: number, crr = COEF_RODADURA, g = GRAVEDAD_REF): number {
  const r = traccionN / (masaKg * g);
  const k = Math.hypot(1, crr);
  if (r / k >= 1) return Infinity;
  const theta = Math.asin(r / k) - Math.atan(crr);
  return theta <= 0 ? 0 : Math.tan(theta) * 100;
}

/** Las cifras del tren para la hoja del taller y la prueba: masa del tren, tracción en el riel y cuesta máxima, con unidad y qué las mueve. */
export function cifrasTrenVia(grafo: GrafoVehiculo, def: BuscarDef): { masaTren: Cifra; traccionRiel: Cifra; cuestaMax: Cifra } {
  const d = datosTrenVia(grafo, def);
  const t = traccionMaxRielN(d);
  const cuesta = t.valor !== null && d.masaKg !== null ? cuestaMaxPct(t.valor, d.masaKg) : null;
  const conMotivo = (c: Cifra, motivo?: string): Cifra => (c.valor === null ? { ...c, motivo: motivo ?? 'no se puede calcular' } : c);
  return {
    masaTren: conMotivo(
      {
        nombre: 'Masa del tren',
        valor: d.masaKg,
        unidad: 'kg',
        estimada: true,
        decimales: 0,
        queLaMueve: 'Sube con cada vagón y cada pieza; con más masa la cuesta pide más par y el tren tarda más en frenar.',
      },
      'no tiene piezas',
    ),
    traccionRiel: conMotivo(
      {
        nombre: 'Tracción en el riel',
        valor: t.valor,
        unidad: 'N',
        estimada: true,
        decimales: 0,
        queLaMueve: 'Sube con más par en las ruedas motrices y con más ruedas motrices (más peso sobre ellas agarra más); el acero sobre el riel patina antes que un neumático.',
      },
      t.motivo,
    ),
    cuestaMax: conMotivo(
      {
        nombre: 'Cuesta máxima que sube',
        valor: cuesta === null ? null : Number.isFinite(cuesta) ? cuesta : 100,
        unidad: '%',
        estimada: true,
        decimales: 1,
        queLaMueve: `Sube con más tracción en el riel; baja con más masa (cada vagón suma). La vía no deja cuestas de más de ${PENDIENTE_MAX_PCT} %.`,
      },
      t.motivo,
    ),
  };
}

/**
 * BL-T8-CIERRE (BL-F8-VIVO pregunta 1, opción a): las dos cifras del tren en las stats «Vía y tren» del modo Vía (`TrenEnVia.md` T8): «Masa del tren» (la creación
 * del taller más lo enganchado detrás) y «Sube hasta» (la cuesta más empinada que sube con todo eso, con la tracción de sus ruedas de tren motrices). Vacío si la
 * creación no tiene ruedas de tren: entonces no es un tren y la hoja de la vía no las muestra.
 */
export function cifrasTrenEnVia(grafo: GrafoVehiculo, def: BuscarDef, arrastradas: { creaciones: number; masaKg: number } = { creaciones: 0, masaKg: 0 }): Cifra[] {
  const d = datosTrenVia(grafo, def);
  if (d.ruedasTren === 0) return [];
  const masa = d.masaKg === null ? null : d.masaKg + arrastradas.masaKg;
  const t = traccionMaxRielN(d);
  const cuesta = t.valor !== null && masa !== null ? cuestaMaxPct(t.valor, masa) : null;
  const con = arrastradas.creaciones > 0 ? ` con ${arrastradas.creaciones === 1 ? 'la creación enganchada' : `las ${arrastradas.creaciones} creaciones enganchadas`}` : '';
  const masaTren: Cifra = {
    nombre: 'Masa del tren',
    valor: masa,
    unidad: 'kg',
    estimada: true,
    decimales: 0,
    queLaMueve: `Tu creación${con}. Sube con cada vagón y cada pieza; con más masa la cuesta pide más fuerza y el tren tarda más en frenar.`,
  };
  if (masa === null) masaTren.motivo = 'no tiene piezas';
  const subeHasta: Cifra = {
    nombre: 'Sube hasta',
    valor: cuesta === null ? null : Number.isFinite(cuesta) ? Math.min(cuesta, 100) : 100,
    unidad: '%',
    estimada: true,
    decimales: 1,
    queLaMueve: `La cuesta más empinada que sube a paso lento${con}. Sube con más par en las ruedas de tren motrices y más peso sobre ellas; baja con cada vagón. La vía no deja cuestas de más de ${PENDIENTE_MAX_PCT} %.`,
  };
  if (subeHasta.valor === null) subeHasta.motivo = t.motivo ?? 'no se puede calcular la masa';
  return [masaTren, subeHasta, ...cifrasRuedasTren(grafo, def)];
}

const fmtM = (x: number) => x.toFixed(2).replace('.', ',');

/** Las ruedas de tren de la creación con su desvío lateral, en m, desde el eje del tren (el centro entre todas, en X: la izquierda del vehículo). */
function ladosDeRuedas(grafo: GrafoVehiculo, def: BuscarDef): { uid: Uid; desdeCentroM: number }[] {
  const { todas } = ruedasDeTren(grafo, def);
  if (todas.length === 0) return [];
  const xs = todas.map((u) => grafo.piezas.find((p) => p.uid === u)!.posicion[0]);
  const centro = xs.reduce((s, x) => s + x, 0) / xs.length;
  return todas.map((uid, i) => ({ uid, desdeCentroM: xs[i]! - centro }));
}

/**
 * F9 (BL-T9-VIA, `TrenEnVia.md` D19): las tres cifras del tren que F8 dejó para F9, en la hoja «Vía y tren». Siempre las tres: sin ruedas de tren salen «—» con su motivo.
 * - «Tracción máx.»: la fuerza más grande que el tren hace sobre el riel, en N (`traccionMaxRielN`: par de las ruedas motrices sobre su radio, topado por el agarre del acero).
 * - «Ruedas de tren»: cuántas caben en la vía, de cuántas tiene: su plano medio a `ANCHO_VIA_M` / 2 ± `TOLERANCIA_ANCHO_M` del eje del tren (las demás no las guía).
 * - «Ancho de vía»: la distancia entre las ruedas de tren de un lado y las del otro, en m (de plano medio a plano medio); la vía pide `ANCHO_VIA_M`.
 * General: sale de las posiciones de las ruedas del grafo, no de un tren de ejemplo.
 */
export function cifrasRuedasTren(grafo: GrafoVehiculo, def: BuscarDef): Cifra[] {
  const d = datosTrenVia(grafo, def);
  const t = d.ruedasTren > 0 ? traccionMaxRielN(d) : { valor: null, motivo: 'no tiene ruedas de tren' };
  const lados = ladosDeRuedas(grafo, def);
  const izq = lados.filter((l) => l.desdeCentroM > 1e-6);
  const der = lados.filter((l) => l.desdeCentroM < -1e-6);
  const media = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
  const ancho = izq.length > 0 && der.length > 0 ? media(izq.map((l) => l.desdeCentroM)) - media(der.map((l) => l.desdeCentroM)) : null;
  const caben = lados.filter((l) => Math.abs(Math.abs(l.desdeCentroM) - ANCHO_VIA_M / 2) <= TOLERANCIA_ANCHO_M + 1e-9).length;
  const traccion: Cifra = {
    nombre: 'Tracción máx.',
    valor: t.valor,
    unidad: 'N',
    estimada: true,
    decimales: 0,
    queLaMueve: 'La fuerza más grande que tus ruedas de tren motrices hacen sobre el riel. Sube con más par en ellas y con más peso encima (el acero agarra poco); baja con ruedas más grandes.',
  };
  if (traccion.valor === null) traccion.motivo = t.motivo ?? 'no se puede calcular';
  const ruedas: Cifra = {
    nombre: 'Ruedas de tren',
    valor: lados.length > 0 ? caben : null,
    unidad: `de ${lados.length}`,
    estimada: false,
    decimales: 0,
    queLaMueve: `Cuántas caben en la vía de las que tiene: su centro a ${fmtM(ANCHO_VIA_M / 2)} m (± ${fmtM(TOLERANCIA_ANCHO_M)}) del eje del tren. Sube poniendo las que quedan fuera a esa distancia; baja si corres alguna más de eso: a esa no la guía la vía.`,
  };
  if (ruedas.valor === null) ruedas.motivo = 'no tiene ruedas de tren';
  const anchoVia: Cifra = {
    nombre: 'Ancho de vía',
    valor: ancho,
    unidad: 'm',
    estimada: false,
    decimales: 2,
    queLaMueve: `De las ruedas de tren de un lado a las del otro. La vía mide ${fmtM(ANCHO_VIA_M)} m: sube separando las ruedas, baja juntándolas; a más de ${fmtM(TOLERANCIA_ANCHO_M)} m de diferencia no la guía.`,
  };
  if (anchoVia.valor === null) anchoVia.motivo = lados.length === 0 ? 'no tiene ruedas de tren' : 'sus ruedas de tren están de un solo lado';
  return [traccion, ruedas, anchoVia];
}
