// Transmisión · el camino entero, del motor a las ruedas: cuánta fuerza llega, cuánta se pierde y qué pieza va más cerca de romperse. Puro y determinista.
import { EMBRAGUE_QUEMA_C, caladoRpm, convertidor, diametroConvertidorMm, diametroEmbragueMm, masaEmbragueKg, parEmbragueNm } from './acople';
import { DIENTES_PAR, dientes, eficienciaCaja, masaCajaKg, parCajaNm } from './caja';
import { EFICIENCIA_CARDAN, masaCardanKg, parCardanNm, torsionGrados, velocidadCriticaRpm } from './cardan';
import { APROVECHA_AGARRE, EFICIENCIA_DIFERENCIAL, masaDiferencialKg, parDiferencialNm, traspasoMaxNm } from './diferencial';
import { RANGOS_TRANSMISION, type ConfigTransmision } from './tipos';

export * from './tipos';
export { APROVECHA_AGARRE, DIENTES_PAR, EFICIENCIA_CARDAN, EFICIENCIA_DIFERENCIAL, EMBRAGUE_QUEMA_C, caladoRpm, convertidor, dientes, diametroConvertidorMm, diametroEmbragueMm, eficienciaCaja, masaEmbragueKg, parCajaNm, parCardanNm, parDiferencialNm, parEmbragueNm, torsionGrados, traspasoMaxNm, velocidadCriticaRpm };

export type IdEslabon = 'embrague' | 'caja' | 'cardan' | 'latigo' | 'diferencial';
export interface Eslabon {
  id: IdEslabon;
  nombre: string;
  /** Lo que le llega y lo que aguanta, en su unidad. */
  llega: number;
  aguanta: number;
  unidad: 'N·m' | 'rpm';
  /** Uno o más: se rompe (o, el embrague, patina). */
  uso: number;
}

export interface CaminoFuerza {
  parRuedasNm: number;
  rpmRuedas: number;
  rpmCardan: number;
  eficiencia: number;
  perdidasW: number;
  eslabones: Eslabon[];
  /** La pieza que va más cerca de su límite. */
  limita: Eslabon;
}

/** Eficiencia de la caja a las ruedas (sin embrague ni convertidor). */
export const eficienciaTren = (t: ConfigTransmision): number => eficienciaCaja(t) * EFICIENCIA_CARDAN * EFICIENCIA_DIFERENCIAL;

/**
 * Lo que pasa con `parNm` entrando a la caja a `rpm`, en la marcha `marcha` (desde 1). `parNm` es el de la salida del embrague o del convertidor.
 */
export function camino(t: ConfigTransmision, parNm: number, rpm: number, marcha: number): CaminoFuerza {
  const relacion = t.marchas[marcha - 1] ?? 1;
  const par = Math.abs(parNm);
  const parCardan = par * relacion * eficienciaCaja(t);
  const parRuedas = parCardan * EFICIENCIA_CARDAN * t.relacionFinal * EFICIENCIA_DIFERENCIAL;
  const rpmCardan = rpm / relacion;
  const e = (id: IdEslabon, nombre: string, llega: number, aguanta: number, unidad: Eslabon['unidad'] = 'N·m'): Eslabon => ({ id, nombre, llega, aguanta, unidad, uso: llega / aguanta });
  const eslabones = [
    ...(t.acople === 'embrague' ? [e('embrague', 'Embrague', par, parEmbragueNm(t))] : []),
    e('caja', 'Engranes', par, parCajaNm(t, relacion)),
    e('cardan', 'Cardán, al torcerse', parCardan, parCardanNm(t)),
    e('latigo', 'Cardán, al girar', rpmCardan, velocidadCriticaRpm(t), 'rpm'),
    e('diferencial', 'Diferencial', parRuedas, parDiferencialNm(t)),
  ];
  const eficiencia = eficienciaTren(t);
  return {
    parRuedasNm: parRuedas * Math.sign(parNm),
    rpmRuedas: rpmCardan / t.relacionFinal,
    rpmCardan,
    eficiencia,
    perdidasW: ((par * rpm * Math.PI) / 30) * (1 - eficiencia),
    eslabones,
    limita: eslabones.reduce((a, b) => (b.uso > a.uso ? b : a)),
  };
}

/** Lo peor que le llega a cada pieza con ese motor a fondo: el par más alto en la marcha más corta, y las vueltas del corte en la más larga. */
export function peorCaso(t: ConfigTransmision, parMaxNm: number, rpmCorte: number): Eslabon[] {
  // Parado, el convertidor multiplica el par antes de la caja.
  const entra = t.acople === 'convertidor' ? parMaxNm * convertidor(t.convertidorDiametroMm, 1000, 0).parTurbinaNm / convertidor(t.convertidorDiametroMm, 1000, 0).parBombaNm : parMaxNm;
  const corta = camino(t, entra, rpmCorte, t.marchas.indexOf(Math.max(...t.marchas)) + 1).eslabones;
  const larga = camino(t, entra, rpmCorte, t.marchas.indexOf(Math.min(...t.marchas)) + 1).eslabones;
  return corta.map((x, i) => (larga[i]!.uso > x.uso ? larga[i]! : x));
}

export const masaTransmisionKg = (t: ConfigTransmision): number =>
  (t.acople === 'embrague' ? 2 * masaEmbragueKg(t) : 14 * (t.convertidorDiametroMm / 280) ** 3) + masaCajaKg(t) + masaCardanKg(t) + masaDiferencialKg(t);

/** Las medidas que aguantan ese motor con holgura, sin tocar las marchas, el acople ni los tipos elegidos. */
export function aLaMedida<T extends ConfigTransmision>(t: T, parMaxNm: number, rpmCorte: number, holgura = 1.5): T {
  const r: ConfigTransmision = { ...t, marchas: [...t.marchas] };
  const pon = (k: keyof typeof RANGOS_TRANSMISION, v: number) => {
    const g = RANGOS_TRANSMISION[k];
    r[k] = Math.min(g.max, Math.max(g.min, Math.round((Math.ceil(v / g.paso - 1e-9) * g.paso) * 1000) / 1000));
  };
  const par = Math.max(10, parMaxNm);
  // Discos de más antes que un disco enorme.
  let discos = 1;
  while (discos < 6 && diametroEmbragueMm(par * holgura, discos) > 320) discos++;
  pon('embragueDiscos', discos);
  pon('embragueDiametroMm', diametroEmbragueMm(par * holgura, discos));
  pon('convertidorDiametroMm', diametroConvertidorMm(par, rpmCorte * 0.33));
  const uso = (id: IdEslabon) => peorCaso(r, par, rpmCorte).find((x) => x.id === id)!.uso * holgura;
  // Engranes: ancho y tamaño crecen a la par, con el ancho en un 30 % del tamaño.
  pon('engraneTamanoMm', 75);
  pon('engraneAnchoMm', 22);
  const crece = Math.cbrt(uso('caja'));
  pon('engraneTamanoMm', 75 * crece);
  pon('engraneAnchoMm', 22 * crece);
  pon('coronaMm', 160);
  pon('coronaMm', 160 * Math.cbrt(uso('diferencial')));
  // Cardán: lo más delgado que aguante la torsión, y más grueso si latiguea.
  for (let d = 40; d <= RANGOS_TRANSMISION.cardanDiametroMm.max; d += 2) {
    pon('cardanDiametroMm', d);
    pon('cardanParedMm', Math.max(1.6, d * 0.024));
    if (uso('cardan') <= 1 && (uso('latigo') / holgura) * 1.2 <= 1) break;
  }
  return r as T;
}
