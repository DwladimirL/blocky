// Textos y lecturas puras de la prueba que el arranque lee sin cargar la física (D-125, BL-T14-CARGA): `src/arranque/prueba.ts` los usa para sus placas,
// y si los tomara de `prueba.ts` arrastraría `SesionPrueba` y con ella Rapier (D-124). `prueba.ts` los vuelve a exportar.
// Regla: este archivo no importa la física ni nada que la importe (lo comprueba `tests/unit/f14/imports-taller.test.ts`).

/** Un entero en N como lo escribe el resumen del daño (`fisica/dano.ts`): sin separador hasta 4 cifras, con espacio por miles desde 5 («442 691»). */
export const enteroN = (x: number): string => {
  const t = String(Math.round(x));
  return t.length <= 4 ? t : t.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
};

/**
 * BL-T13-ARREGLOS (BL-F13-VIVO 7, `Agua.md` W3–W5, `Helice.md` HE5): lo que la prueba mide del agua para su placa. Todo medido en la física salvo `caladoM`
 * (la estimación del taller en agua calma, con «≈»).
 */
export interface LecturaAgua {
  /** El id del terreno con agua (`lago`, `mar`), o null si el terreno no tiene agua (entonces solo va la línea de la hélice). */
  terreno: string | null;
  /** Hay oleaje (Mar con olas). */
  conOleaje: boolean;
  /** Fracción del volumen bajo el agua, 0–1. */
  sumergida: number;
  /** Se hunde: la estimación dice que el agua no lo sostiene (`faltaEmpujeKg`). */
  seHunde: boolean;
  velocidadKmh: number;
  /** Escora (giro de lado), en grados, medida en el chasis. */
  escoraGrados: number;
  /** Cuánto sube y baja el chasis en los últimos segundos, en m (Mar). null sin muestras suficientes. */
  subeBajaM: number | null;
  /** Calado estimado en agua calma, en m; null si se hunde o sin dato. */
  caladoM: number | null;
  /** Las hélices: rpm y empuje de la física, sumados. null sin hélices. */
  helices: { cantidad: number; rpm: number; empujeN: number } | null;
}

/** El texto de la placa del agua (W3, W4, W5 o «Se hunde»), o null si no aplica. Pura. */
export function textoPlacaAgua(l: LecturaAgua): string | null {
  if (l.terreno === null) return null;
  const coma = (x: number, d: number) => x.toFixed(d).replace('.', ',');
  const nombre = l.terreno === 'mar' ? 'Mar' : 'Lago';
  if (l.sumergida <= 0.001) return l.terreno === 'lago' ? `${nombre} · baja por la rampa a ${Math.round(l.velocidadKmh)} km/h` : `${nombre} · ve hasta el agua a ${Math.round(l.velocidadKmh)} km/h`;
  if (l.seHunde && l.sumergida > 0.5) return `Se hunde · ${Math.round(l.sumergida * 100)} % bajo el agua`;
  const escora = `escora ${Math.round(l.escoraGrados)}°`;
  if (l.conOleaje && l.subeBajaM !== null) return `A flote · sube y baja ${coma(l.subeBajaM, 1)} m · ${escora}`;
  return `A flote · ${l.caladoM !== null ? `calado ≈ ${coma(l.caladoM, 2)} m` : 'calado —'} · ${escora}`;
}

/** El texto de la placa de la hélice en la prueba (HE5): «Hélice · 1 200 rpm · empuje 380 N», o null sin hélices. Pura. */
export function textoPlacaHelicePrueba(l: Pick<LecturaAgua, 'helices'>): string | null {
  const h = l.helices;
  if (!h) return null;
  return `${h.cantidad === 1 ? 'Hélice' : `Hélices (${h.cantidad})`} · ${enteroN(Math.abs(h.rpm))} rpm · empuje ${enteroN(Math.max(0, h.empujeN))} N`;
}

/** Qué mueve cada cifra de la placa (va en su `title`). */
export const QUE_MUEVE_PLACA_AGUA =
  'Calado: baja con menos masa o más volumen. Escora: sube con el peso a un lado o con olas de costado. Sube y baja: crece con la altura de la ola.';
export const QUE_MUEVE_PLACA_HELICE = 'El empuje sube con más giro (al cuadrado), más diámetro o más paso; fuera del agua es 0 N.';
