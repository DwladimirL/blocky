// Nodo `rieles` (D-77), la guía (F8, BL-T8-VIA): lo que mantiene una rueda de tren sobre la vía. Funciones puras sobre `Vec3`, sin Rapier:
// la física (`src/fisica/simulacion.ts`) las llama en cada paso con la pose de cada rueda y aplica lo que devuelven como fuerzas.
// Usa `avanzarEnVia` y `muestrearVia` del contrato para seguir la vía en marcha y `proyectarEnVia` solo para poner el tren al empezar (es lenta).
// General (criterio 13 de F8, RD-30): nada aquí sabe de un tren de ejemplo; todo sale de la vía, de las ruedas y de la masa.
import type { Vec3 } from '../contratos/comunes';
import type { MotivoSinGuia, MuestraVia, PosicionEnVia, ViaPreparada } from '../contratos/rieles';
import { ANCHO_VIA_M, avanzarEnVia, conexionesDeVia, muestrearVia, proyectarEnVia, TOLERANCIA_ANCHO_M } from '../contratos/rieles';

const sumar = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const restar = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const escalar = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const punto = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cruz = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unitario = (a: Vec3): Vec3 => {
  const l = Math.hypot(a[0], a[1], a[2]);
  return l > 1e-9 ? escalar(a, 1 / l) : [0, 1, 0];
};

// — Cifras de la guía (de la física, no del contrato: el contrato fija la vía, esto fija cómo la sigue una rueda) —

/** Frecuencia del resorte de la pestaña contra el riel, en Hz: lo bastante dura para que el desvío quede en centímetros, lo bastante blanda para el paso de 1/60 s. */
export const FRECUENCIA_GUIA_HZ = 4;
/** Amortiguamiento de la pestaña, fracción del crítico. */
export const AMORTIGUAMIENTO_GUIA = 0.8;
/**
 * Lo más que la pestaña empuja de lado, en múltiplos del peso que sostiene la rueda (g): pasado esto, en una curva tomada muy rápido la rueda se sale de la vía
 * (`fuera-de-via`), como un tren de verdad que descarrila; no hay una fuerza infinita que lo sostenga.
 */
export const FUERZA_GUIA_MAX_G = 6;
/** Distancia a la que el tren queda detenido antes del final de la vía (o de un tramo que no guía), en m, contada desde la rueda más adelantada. */
export const MARGEN_FIN_M = 0.5;
/** El aviso de fin de vía se vuelve a dar solo después de que el tren se aleja del final más que esto, en m. */
export const REARME_AVISO_FIN_M = 2;
/**
 * Deceleración con que se planea la frenada antes del final, en múltiplos de μ·g del riel: la mitad de lo que el agarre deja, para frenar a tiempo aunque
 * no todas las ruedas frenen igual.
 */
export const FRACCION_FRENADA_FIN = 0.5;
/** Frecuencia del tope del final de la vía (si una rueda llega a pasarse, la empuja de vuelta), en Hz. */
export const FRECUENCIA_TOPE_HZ = 2;

/**
 * Largo, en m, a cada lado de la rueda sobre el que se suaviza la altura del riel. Un quiebre entre dos tramos (de plano a cuesta, hasta 11,3°) es un ángulo vivo en la
 * geometría; la rueda lo pasa como una curva vertical de 2 m (como los rieles de verdad, que se curvan en el quiebre): sin esto, a poca velocidad el tren salta en cada quiebre.
 */
export const SUAVIZADO_VERTICAL_M = 1;

/**
 * La muestra de la vía con la altura y la inclinación suavizadas en los quiebres (`SUAVIZADO_VERTICAL_M`): la posición en planta, la izquierda y el rumbo son los
 * de la muestra exacta; la altura es la media de la de ±h y la inclinación, la de la cuerda entre ellas. En una cuesta pareja da lo mismo que la exacta.
 */
export function muestraSuavizada(prep: ViaPreparada, pos: PosicionEnVia, m: MuestraVia, h = SUAVIZADO_VERTICAL_M): MuestraVia {
  const delante = avanzarEnVia(prep, pos, h);
  const detras = avanzarEnVia(prep, pos, -h);
  const a = muestrearVia(prep, delante.posicion)?.posicion;
  const b = muestrearVia(prep, detras.posicion)?.posicion;
  if (!a || !b) return m;
  // Cuánto avanzó de verdad a cada lado (en un final, menos que h).
  const largoA = Math.hypot(a[0] - m.posicion[0], a[2] - m.posicion[2]);
  const largoB = Math.hypot(b[0] - m.posicion[0], b[2] - m.posicion[2]);
  if (largoA + largoB < 1e-6) return m;
  // La altura en el punto, por la recta entre las dos muestras pesada por lo que avanzó cada una.
  const y = b[1] + ((a[1] - b[1]) * largoB) / (largoA + largoB);
  const pendiente = (a[1] - b[1]) / (largoA + largoB);
  const hz = Math.hypot(m.tangente[0], m.tangente[2]);
  const plano: Vec3 = hz > 1e-9 ? [m.tangente[0] / hz, 0, m.tangente[2] / hz] : [0, 0, 1];
  return { posicion: [m.posicion[0], y, m.posicion[2]], tangente: unitario([plano[0], pendiente, plano[2]]), izquierda: m.izquierda };
}

/** Normal de la vía (hacia arriba) en una muestra: tangente × izquierda. */
export function normalDeMuestra(m: MuestraVia): Vec3 {
  return unitario(cruz(m.tangente, m.izquierda));
}

/** El centro del riel de un lado (`lado` +1: el de la izquierda de la marcha; −1: el de la derecha) en una muestra, en el mundo. */
export function centroDeRiel(m: MuestraVia, lado: 1 | -1): Vec3 {
  return sumar(m.posicion, escalar(m.izquierda, (lado * ANCHO_VIA_M) / 2));
}

/** ¿El extremo de la vía en esta posición, hacia `sentidoMarcha` (+1 adelante, −1 atrás), es un final (sin tramo que siga)? */
export function esFinal(prep: ViaPreparada, pos: PosicionEnVia, sentidoMarcha: 1 | -1): boolean {
  return avanzarEnVia(prep, pos, sentidoMarcha * 1e-4).finDeVia;
}

/**
 * Sigue un punto (el centro de una rueda) sobre la vía desde la posición del paso anterior: avanza por la tangente lo que el punto se movió (dos pasadas, para las curvas).
 * `sobranteM`: lo que el punto queda más allá de la posición, a lo largo de la tangente (en un final de vía, cuánto se pasó). `avanceM`: lo que se movió sobre la vía.
 */
export function seguirEnVia(
  prep: ViaPreparada,
  desde: PosicionEnVia,
  p: Vec3,
): { posicion: PosicionEnVia; muestra: MuestraVia; sobranteM: number; avanceM: number } | null {
  let pos = desde;
  let avance = 0;
  for (let i = 0; i < 2; i++) {
    const m = muestrearVia(prep, pos);
    if (!m) return null;
    const delta = punto(restar(p, m.posicion), m.tangente);
    if (Math.abs(delta) < 1e-6) break;
    const r = avanzarEnVia(prep, pos, delta);
    if (r.finDeVia) {
      // Lo que de verdad se movió: si llegó a un final, menos que lo pedido.
      const despues = muestrearVia(prep, r.posicion)!.posicion;
      avance += Math.sign(delta) * Math.hypot(...restar(despues, m.posicion));
      pos = r.posicion;
      break;
    }
    avance += delta;
    pos = r.posicion;
  }
  const muestra = muestrearVia(prep, pos);
  if (!muestra) return null;
  return { posicion: pos, muestra, sobranteM: punto(restar(p, muestra.posicion), muestra.tangente), avanceM: avance };
}

/**
 * El contacto de una rueda con su riel: el rayo de la suspensión (desde `ancla`, hacia `abajo`, unitario) contra el plano de la vía en el riel de su lado.
 * `d`: el largo del rayo hasta el riel, en m (como el `timeOfImpact` del rayo contra el suelo); `desvioLateralM`: del plano medio de la rueda al centro del riel,
 * positivo a la izquierda de la marcha. null si el rayo va paralelo a la vía (la rueda está de costado).
 */
export function contactoConRiel(m: MuestraVia, lado: 1 | -1, ancla: Vec3, abajo: Vec3): { d: number; punto: Vec3; normal: Vec3; desvioLateralM: number } | null {
  const normal = normalDeMuestra(m);
  const riel = centroDeRiel(m, lado);
  const den = punto(abajo, normal);
  if (den > -0.2) return null;
  const d = punto(restar(riel, ancla), normal) / den;
  const enPlano = sumar(ancla, escalar(abajo, d));
  return { d, punto: enPlano, normal, desvioLateralM: punto(restar(ancla, riel), m.izquierda) };
}

/** La fuerza de la pestaña contra el riel, en N, a lo largo de la izquierda de la vía: resorte y amortiguador sobre el desvío, con su tope (`FUERZA_GUIA_MAX_G`). */
export function fuerzaGuiaN(desvioLateralM: number, vLateralMs: number, masaRuedaKg: number, gravedadMs2 = 9.81): { fuerzaN: number; alTope: boolean } {
  const m = Math.max(masaRuedaKg, 1);
  const w = 2 * Math.PI * FRECUENCIA_GUIA_HZ;
  const k = m * w * w;
  const c = 2 * AMORTIGUAMIENTO_GUIA * m * w;
  const f = -(k * desvioLateralM + c * vLateralMs);
  const tope = FUERZA_GUIA_MAX_G * m * gravedadMs2;
  return Math.abs(f) > tope ? { fuerzaN: Math.sign(f) * tope, alTope: true } : { fuerzaN: f, alTope: false };
}

/** La fuerza del tope del final de la vía sobre una rueda que se pasó `sobranteM` m (> 0), en N, hacia atrás: resorte y amortiguador; nunca jala. */
export function fuerzaTopeN(sobranteM: number, vHaciaAfueraMs: number, masaRuedaKg: number): number {
  if (sobranteM <= 0) return 0;
  const m = Math.max(masaRuedaKg, 1);
  const w = 2 * Math.PI * FRECUENCIA_TOPE_HZ;
  return Math.max(0, m * w * w * sobranteM + 2 * m * w * vHaciaAfueraMs);
}

/** Distancia que hay que mirar hacia adelante para parar antes del final, en m: v² / (2·a) con a = `FRACCION_FRENADA_FIN`·μ·g, más `MARGEN_FIN_M`. */
export function distanciaParaFrenarM(rapidezMs: number, mu: number, gravedadMs2 = 9.81): number {
  const a = Math.max(0.2, FRACCION_FRENADA_FIN * mu * gravedadMs2);
  return (rapidezMs * rapidezMs) / (2 * a) + MARGEN_FIN_M;
}

const largoTotal = new WeakMap<ViaPreparada, number>();
/** Lo que miden juntos los tramos que guían, en m (una vez por vía preparada). */
function largoQueGuia(prep: ViaPreparada): number {
  let l = largoTotal.get(prep);
  if (l === undefined) {
    l = [...prep.largos.values()].reduce((s, x) => s + x, 0);
    largoTotal.set(prep, l);
  }
  return l;
}

/**
 * El final de vía a `distanciaM` m o menos desde `pos`, hacia `sentidoMarcha` (su posición, en el extremo), o null si no hay. Se camina en trozos de media vía como mucho: `avanzarEnVia` da «fin» si cruza más tramos
 * de los que la vía tiene (su resguardo contra un lazo), y en un óvalo una frenada larga daría la vuelta entera. Más allá del largo de la vía no hay final que buscar.
 */
export function finDentroDe(prep: ViaPreparada, pos: PosicionEnVia, sentidoMarcha: 1 | -1, distanciaM: number): PosicionEnVia | null {
  const total = largoQueGuia(prep);
  let resto = Math.min(distanciaM, total);
  const trozo = Math.max(total / 2, 1e-3);
  let p = pos;
  while (resto > 1e-9) {
    const paso = Math.min(resto, trozo);
    const r = avanzarEnVia(prep, p, sentidoMarcha * paso);
    if (r.finDeVia) return r.posicion;
    p = r.posicion;
    resto -= paso;
  }
  return null;
}

/**
 * Los extremos de tramos que guían que sí se unen con otro tramo en la vía entera, pero ese otro no guía (tiene un fallo): donde el tren se para antes de un tramo sin guía.
 * Clave `tramo\0lado`.
 */
export function extremosHaciaSinGuia(prep: ViaPreparada): Set<string> {
  const unidosGuia = new Set(prep.conexiones.flatMap((c) => [`${c.a.tramo}\u0000${c.a.lado}`, `${c.b.tramo}\u0000${c.b.lado}`]));
  const r = new Set<string>();
  for (const c of conexionesDeVia(prep.via)) {
    for (const [e, otro] of [
      [c.a, c.b],
      [c.b, c.a],
    ] as const) {
      // F9 (guía por segmento): también cuando el otro tramo guía en parte pero su extremo cae en un segmento que no guía (`prepararVia` no los une).
      if (prep.guian.has(e.tramo) && !unidosGuia.has(`${e.tramo}\u0000${e.lado}`) && (!prep.guian.has(otro.tramo) || prep.rangosGuia?.has(otro.tramo))) r.add(`${e.tramo}\u0000${e.lado}`);
    }
  }
  return r;
}

/** Por qué una rueda quedó en un final: `tramo-sin-guia` si el final es el borde de un tramo con fallo (F9: o de un segmento de un trazo que no guía); si no, `fin-de-via`. */
export function motivoDeFinal(prep: ViaPreparada, pos: PosicionEnVia, haciaSinGuia: Set<string>): MotivoSinGuia {
  const L = prep.largos.get(pos.tramo) ?? 0;
  // F9 (guía por segmento): un final dentro de un trazo es el borde de un segmento que no guía.
  if (prep.rangosGuia?.has(pos.tramo) && pos.distanciaM > 1e-6 && pos.distanciaM < L - 1e-6) return 'tramo-sin-guia';
  const lado = pos.distanciaM >= L / 2 ? 'fin' : 'inicio';
  return haciaSinGuia.has(`${pos.tramo}\u0000${lado}`) ? 'tramo-sin-guia' : 'fin-de-via';
}

/** ¿La rueda está en su riel? Su plano medio a `TOLERANCIA_ANCHO_M` o menos del centro del riel, y no más alta que su pestaña sobre él. */
export function ruedaEnRiel(desvioLateralM: number, alturaSobreRielM: number, alturaPestanaM: number): boolean {
  return Math.abs(desvioLateralM) <= TOLERANCIA_ANCHO_M && alturaSobreRielM <= alturaPestanaM;
}

/** Pendiente de una tangente en %, con signo (positiva sube en el sentido de la tangente). */
export function pendientePct(t: Vec3): number {
  const h = Math.hypot(t[0], t[2]);
  return h > 1e-9 ? (t[1] / h) * 100 : t[1] >= 0 ? Infinity : -Infinity;
}

/**
 * Dónde poner una creación sobre la vía al empezar la prueba. `cerca`: el punto de aparición del escenario (se proyecta a la vía y el sentido sigue `rumboGrados`),
 * o `inicio`, una posición ya sobre la vía (la del convoy, `CreacionEnVia.inicio`). `atrasM` y `adelanteM`: lo que la creación ocupa detrás y delante de su origen,
 * en m: si no cabe antes de un final, se corre hasta que cabe (con `MARGEN_FIN_M`). null si nada guía.
 */
export function posicionInicial(
  prep: ViaPreparada,
  donde: { cerca: Vec3; rumboGrados: number } | { inicio: PosicionEnVia },
  atrasM: number,
  adelanteM: number,
): PosicionEnVia | null {
  let pos: PosicionEnVia;
  if ('inicio' in donde) {
    if (!prep.guian.has(donde.inicio.tramo)) return null;
    pos = { ...donde.inicio };
  } else {
    const p = proyectarEnVia(prep, donde.cerca);
    if (!p) return null;
    const m = muestrearVia(prep, p.posicion)!;
    const r = (donde.rumboGrados * Math.PI) / 180;
    const dir: Vec3 = [Math.sin(r), 0, Math.cos(r)];
    pos = { ...p.posicion, sentido: punto(m.tangente, dir) >= 0 ? 1 : -1 };
  }
  const atras = Math.max(0, atrasM) + MARGEN_FIN_M;
  const adelante = Math.max(0, adelanteM) + MARGEN_FIN_M;
  const haciaAtras = avanzarEnVia(prep, pos, -atras);
  if (haciaAtras.finDeVia) pos = avanzarEnVia(prep, haciaAtras.posicion, atras).posicion;
  const haciaAdelante = avanzarEnVia(prep, pos, adelante);
  if (haciaAdelante.finDeVia) {
    const corrida = avanzarEnVia(prep, haciaAdelante.posicion, -adelante).posicion;
    // Si tampoco cabe así (vía más corta que la creación), queda centrada lo mejor posible: atrás manda.
    if (!avanzarEnVia(prep, corrida, -atras).finDeVia) pos = corrida;
  }
  return pos;
}
