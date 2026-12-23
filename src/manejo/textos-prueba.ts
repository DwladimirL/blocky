// Textos y lecturas puras de la prueba que el arranque lee sin cargar la física (D-125, BL-T14-CARGA): `src/arranque/prueba.ts` los usa para sus placas,
// y si los tomara de `prueba.ts` arrastraría `SesionPrueba` y con ella Rapier (D-124). `prueba.ts` los vuelve a exportar.
// Regla: este archivo no importa la física ni nada que la importe (lo comprueba `tests/unit/f14/imports-taller.test.ts`).
import type { Cifra } from '../contratos/stats';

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

/** F17 (`MotorChico.md` R3 a R5): el aviso de los motores armados a mano que la prueba pone bajo sus cifras. */
export interface AvisoMotor {
  aviso: 'motor-suelto' | 'sin-combustible' | 'motor-quieto';
  tono: 'worse' | 'warn' | 'info';
  titulo: string;
  detalle: string;
}

/** Por qué un motor armado no recibe combustible: su tanque se vació, hay un tanque sin cable a él o no hay ninguno. */
export type FaltaCombustible = 'vacio' | 'sin-cable' | 'sin-tanque';

const AVISO_SIN_COMBUSTIBLE: Record<FaltaCombustible, Pick<AvisoMotor, 'titulo' | 'detalle'>> = {
  vacio: { titulo: 'Se acabó el combustible.', detalle: 'El motor dejó de empujar y de girar. En el taller, llena el tanque o pon uno más grande.' },
  'sin-cable': { titulo: 'El tanque no tiene cable.', detalle: 'Sin combustible, el motor no gira. En el taller, cablea el tanque al motor.' },
  'sin-tanque': { titulo: 'Falta el tanque.', detalle: 'Sin combustible, el motor no gira. En el taller, pon un tanque y cabléalo al motor.' },
};

/**
 * El aviso que toca, uno a la vez: la pieza suelta manda sobre el combustible, y el combustible sobre el motor quieto. `suelta`: la pieza que lo paró, con su artículo
 * («la biela»), o null; `quieto`: todos parados y aún no se dijo. null si no hay nada que decir. Pura.
 */
export function avisoDeMotores(e: { suelta: string | null; combustible: FaltaCombustible | null; quieto: boolean }): AvisoMotor | null {
  if (e.suelta !== null) {
    const la = /^el /i.test(e.suelta) ? 'lo' : 'la';
    return {
      aviso: 'motor-suelto',
      tono: 'worse',
      titulo: `Se soltó ${e.suelta}.`,
      detalle: `El motor paró y quedó como estaba. En el taller, «Reparar» ${la} vuelve a unir.`,
    };
  }
  if (e.combustible) return { aviso: 'sin-combustible', tono: 'warn', ...AVISO_SIN_COMBUSTIBLE[e.combustible] };
  if (e.quieto) return { aviso: 'motor-quieto', tono: 'info', titulo: 'Motor quieto.', detalle: 'Gira cuando el vehículo avanza: acelera con el joystick o con W.' };
  return null;
}

/** Por qué un motor que gira libre en el banco no tiene par ni potencia (F17). */
export const MOTIVO_SIN_CARGA = 'gira libre en su giro máximo, sin carga que mover: pon freno en Dinamómetro para medirlo';

/** El giro de cada motor de la prueba y su nombre: el del conjunto al que pertenece, si tiene. */
export interface GiroDeMotor {
  rpm: number;
  nombre?: string;
}

/** La cifra «Motor» del HUD (`PantallaManejo.md` v8): el que más gira y, si hay varios, cuál es. null sin motores. Pura. */
export function cifraDeMotores(motores: readonly GiroDeMotor[]): Cifra | null {
  if (motores.length === 0) return null;
  let i = 0;
  motores.forEach((m, k) => {
    if (m.rpm > motores[i]!.rpm) i = k;
  });
  const m = motores[i]!;
  const varios = motores.length > 1;
  const cual = m.nombre ? `«${m.nombre}» (motor ${i + 1} de ${motores.length})` : `el motor ${i + 1} de ${motores.length}`;
  return {
    nombre: varios ? `Motor ${i + 1} de ${motores.length}` : 'Motor',
    valor: m.rpm,
    unidad: 'rpm',
    estimada: false,
    decimales: 0,
    queLaMueve: `${varios ? `El que más gira: ${cual}. ` : ''}Sube con la velocidad y con más reducción hasta las ruedas; con el vehículo quieto o sin combustible, 0.`,
  };
}
