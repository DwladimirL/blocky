// Nodo `pasos-pieza` (F23, D-199): los pasos de una pieza colocada. Leer los suyos (o sus dibujos de F16), ponerle otra lista, nombrar lo que se tocó, el choque de una pieza hueca y fundirlos en la
// forma. Nada de aquí cambia la pieza: `ModeloVehiculo.fijarPasos` guarda el resultado. Puro.
import type { DefinicionPieza } from '../../../contratos/catalogo';
import type { IdArista, IdCara, MallaPieza, VerticeMm } from '../../../contratos/malla';
import { triangulosDeMalla, volumenMallaMm3 } from '../../../contratos/malla';
import type { PasoPieza, PasosPieza, ReferenciaPaso } from '../../../contratos/pasos';
import { pasosDePieza, rasgosDePasos } from '../../../contratos/pasos';
import type { RasgosPieza } from '../../../contratos/rasgos';
import { huellaDeMalla } from '../../../contratos/rasgos';
import type { PiezaColocada } from '../../../contratos/vehiculo';
import { AVISO_PASO_A_MALLA } from '../nucleo/convertir';
import { convexosDeGiro } from '../operaciones/girar';
import { convexosDeVaciado } from '../operaciones/vaciar';
import { cambiaElChoque, formaDePartida, type FallaRasgos } from '../rasgos/rehacer';
import { nombrarAristas, nombrarCaras } from './lugares';
import { correr, rehacerPasos, type EstadoPasoRehecho, type FallaPasos, type OpcionesRehacer } from './rehacer';

/** La forma de la que parten los pasos de una pieza. `guardar`: no es la de fábrica, y va en `PasosPieza.base`. Sin pasos vigentes, la malla que tenga. Pura. */
export function partidaDePasos(pieza: PiezaColocada, def: DefinicionPieza | undefined): { ok: true; base: MallaPieza; guardar: boolean } | FallaRasgos {
  const suyos = pasosDePieza(pieza);
  const { pasos: _p, rasgos: _r, ...sola } = pieza;
  return formaDePartida(suyos ? { ...sola, rasgos: { ...(suyos.base ? { base: suyos.base } : {}), lista: [], huella: suyos.huella } } : sola, def);
}

export type ResultadoAplicarPasos =
  | {
      ok: true;
      /** Lo que lleva la pieza; ausente = el campo se quita (vuelve a ser la de fábrica). */
      malla?: MallaPieza;
      /** Ausente: ya no tiene pasos. */
      pasos?: PasosPieza;
      estados: EstadoPasoRehecho[];
      volumenMm3: number;
      triangulos: number;
      avisos: string[];
      pasoAMalla?: true;
      /** Faltan los convexos: el choque se calcula aparte, primero con `convexosDePasos`. */
      faltaChoque: boolean;
    }
  | FallaPasos
  | (FallaRasgos & { paso?: undefined });

/** Le pone a una pieza otra lista de pasos y devuelve su `malla` y su `pasos` nuevos. Si uno no se puede calcular, lo nombra y no cambia nada. Pura. */
export function aplicarPasos(pieza: PiezaColocada, def: DefinicionPieza | undefined, lista: readonly PasoPieza[], opciones: Omit<OpcionesRehacer, 'hasta'> = {}): ResultadoAplicarPasos {
  const p = partidaDePasos(pieza, def);
  if (!p.ok) return p;
  if (lista.length === 0) {
    const comun = { ok: true as const, estados: [], volumenMm3: volumenMallaMm3(p.base), triangulos: triangulosDeMalla(p.base), avisos: [] };
    return p.guardar ? { ...comun, malla: structuredClone(p.base), faltaChoque: !p.base.convexos } : { ...comun, faltaChoque: false };
  }
  const r = rehacerPasos(p.base, lista, opciones);
  if (!r.ok) return r;
  const pasa = !pieza.malla;
  return {
    ok: true,
    malla: r.malla,
    pasos: { ...(p.guardar ? { base: structuredClone(p.base) } : {}), lista: structuredClone(r.lista), huella: huellaDeMalla(r.malla) },
    estados: r.estados,
    volumenMm3: r.volumenMm3,
    triangulos: r.triangulos,
    avisos: pasa ? [AVISO_PASO_A_MALLA] : [],
    ...(pasa ? { pasoAMalla: true as const } : {}),
    faltaChoque: !r.malla.convexos,
  };
}

/** Los pasos como `rasgos` de F16, mientras solo haya dibujos encendidos; si no, null: esa forma no los sabe guardar. Pura. */
export function pasosARasgos(pasos: PasosPieza): RasgosPieza | null {
  if (!pasos.lista.every((p) => p.tipo === 'dibujo' && !p.apagado)) return null;
  return { ...(pasos.base ? { base: pasos.base } : {}), lista: rasgosDePasos(pasos.lista), huella: pasos.huella };
}

/** La pieza con sus pasos fundidos: su forma de ahora pasa a ser la de partida y la lista se borra. Es lo que hacen el pincel, la caja y los puntos a mano. La misma pieza si no tenía. Pura. */
export function fundirPasos(pieza: PiezaColocada): PiezaColocada {
  if (!pieza.pasos && !pieza.rasgos) return pieza;
  const { pasos: _p, rasgos: _r, ...sola } = pieza;
  return sola;
}

// — Nombrar lo que se tocó —

/** Las referencias a unas caras de la malla que dejan estos pasos, para el paso que va después de ellos (o tras `hasta`). null si alguna no está. Pura. */
export function referenciasACaras(base: MallaPieza, lista: readonly PasoPieza[], caras: readonly IdCara[], opciones: OpcionesRehacer = {}): ReferenciaPaso[] | null {
  const r = correr(base, lista, opciones);
  return r.ok ? nombrarCaras(r.estado.malla, caras, r.estado.origen, new Map(lista.map((p, i) => [p.id, i]))) : null;
}

/** Lo mismo, para unos bordes. Pura. */
export function referenciasAAristas(base: MallaPieza, lista: readonly PasoPieza[], aristas: readonly IdArista[], opciones: OpcionesRehacer = {}): ReferenciaPaso[] | null {
  const r = correr(base, lista, opciones);
  return r.ok ? nombrarAristas(r.estado.malla, aristas, r.estado.origen, new Map(lista.map((p, i) => [p.id, i]))) : null;
}

// — Choque —

/**
 * Los convexos de una pieza que quedó hueca, para que el choque no la tome por maciza: los da el último paso que le cambió la forma, si es un vaciado o el giro que la hizo. null en los demás
 * casos: entonces, los de siempre (`calcularConvexos`). Pura.
 */
export function convexosDePasos(base: MallaPieza, lista: readonly PasoPieza[], opciones: Omit<OpcionesRehacer, 'hasta'> = {}): VerticeMm[][] | null {
  const r = correr(base, lista, opciones);
  if (!r.ok) return null;
  // Lo que no cambia el choque: lo que no se hizo, los cortes de una cara y los grabados.
  const cuenta = (p: PasoPieza): boolean => {
    const que = p.tipo === 'repetir' ? lista.find((x) => x.id === p.que) : p;
    return r.estado.hechos.get(p.id)!.estado.estado === 'bien' && p.tipo !== 'bucle' && !(que?.tipo === 'dibujo' && !cambiaElChoque(que.rasgo));
  };
  const i = lista.findLastIndex(cuenta);
  const p = lista[i];
  if (!p || (p.tipo !== 'vaciar' && !(p.tipo === 'girar' && !p.como))) return null;
  const despues = correr(base, lista, { ...opciones, hasta: p.id });
  if (!despues.ok) return null;
  if (p.tipo === 'girar') return convexosDeGiro(p, despues.estado.malla);
  const antes = i === 0 ? null : correr(base, lista, { ...opciones, hasta: lista[i - 1]!.id });
  if (antes && !antes.ok) return null;
  const puesto = despues.estado.hechos.get(p.id)!.puesto as { abiertas: ReferenciaPaso[] };
  return convexosDeVaciado(antes ? antes.estado.malla : base, { abiertas: puesto.abiertas.map((x) => x.caraMalla!), espesorMm: p.espesorMm }, despues.estado.malla);
}
