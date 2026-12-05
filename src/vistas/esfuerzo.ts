// Capa de esfuerzo (F7, criterio 3; D-41, D-35, D-45): el uso de la capacidad de cada pieza entera, de azul a rojo. Puro: no cambia el grafo (D-11).
// - En la prueba manda la telemetría del paso: `Telemetria.usoCapacidad` (la misma cifra que el panel y `diagnostico-fallas`) y, en los actuadores,
//   lo que pide su carga contra lo que dan (`EstadoActuador.esfuerzoPedido ÷ esfuerzoMax`, como `diagnosticarPrueba`). Si una pieza sale por las dos, la mayor.
// - En el taller, sin física, el uso que ya estima el diagnóstico sin simular (`diagnosticarTaller`, D-6): el tren a pleno acelerador y de arranque.
// - Una pieza con capacidad que no carga en este paso lleva 0 (azul); una pieza cuya capacidad no se puede calcular, null con su motivo (gris, «—»).
import { capacidadDePieza, admiteMaterial } from '../catalogo/materiales';
import type { Uid } from '../contratos/comunes';
import type { Telemetria } from '../contratos/fisica';
import type { GrafoVehiculo, PiezaColocada } from '../contratos/vehiculo';
import type { BuscarDefinicion, CalcularEsfuerzo, EsfuerzoPieza, TokenEsfuerzo } from '../contratos/vistas';
import { colorEsfuerzo } from '../contratos/vistas';
import { calcularTren, capacidadParDePiezaNm, planTren } from '../fisica/tren-motriz';
import { motoresConCombustible } from '../stats/tren';
import { escalaDe } from '../vehiculo/geometria';

/** Textos de las piezas sin dato: una línea para la pantalla. */
export const MOTIVO_SIN_CATALOGO = 'Su tipo ya no está en el catálogo: sin material ni sección no se sabe cuánto aguanta.';
export const MOTIVO_SIN_MATERIAL = 'No tiene material: sin él no se sabe cuánto aguanta.';

/** Lo que se sabe de una pieza: su uso y, si la fuente las da, las dos cifras de las que sale. */
interface Uso {
  uso: number;
  pedido?: number;
  capacidad?: number;
  unidad?: string;
}

/** Guarda por pieza el uso más alto (una pieza que sale por dos razones queda con la de más uso, como `diagnostico-fallas`). */
function poner(usos: Map<Uid, Uso>, uid: Uid, u: Uso): void {
  if (!Number.isFinite(u.uso) || u.uso < 0) return;
  const antes = usos.get(uid);
  if (!antes || u.uso > antes.uso) usos.set(uid, u);
}

/** Las cifras de par de una pieza del camino de fuerza: el límite de este paso si lo hay; si no, su capacidad por material y lo pedido = uso × capacidad. */
function conCifrasDePar(grafo: GrafoVehiculo, def: BuscarDefinicion, uid: Uid, uso: number, limites: Telemetria['limites']): Uso {
  const l = limites?.find((x) => x.uid === uid && x.tipo === 'motor-ahogado');
  if (l) return { uso, pedido: l.pedidoNm, capacidad: l.capacidadNm, unidad: 'N·m' };
  const p = grafo.piezas.find((x) => x.uid === uid);
  // Una rueda carga por su agarre (μ × carga), no por su material: sin el límite del paso no hay cifras que dar.
  if (!p || def(p.tipo)?.categoria === 'rueda') return { uso };
  const cap = capacidadParDePiezaNm(grafo, def, uid);
  return Number.isFinite(cap) && cap > 0 ? { uso, pedido: uso * cap, capacidad: cap, unidad: 'N·m' } : { uso };
}

/** Los usos de la prueba: los de la telemetría del paso y los de los actuadores. */
function usosDePrueba(grafo: GrafoVehiculo, def: BuscarDefinicion, t: Telemetria): Map<Uid, Uso> {
  const usos = new Map<Uid, Uso>();
  for (const u of t.usoCapacidad ?? []) poner(usos, u.uid, conCifrasDePar(grafo, def, u.uid, u.uso, t.limites));
  for (const a of t.actuadores ?? []) {
    if (a.esfuerzoPedido === undefined || !(a.esfuerzoMax > 0)) continue;
    poner(usos, a.uid, { uso: a.esfuerzoPedido / a.esfuerzoMax, pedido: a.esfuerzoPedido, capacidad: a.esfuerzoMax, unidad: a.unidad === 'grados' ? 'N·m' : 'N' });
  }
  return usos;
}

/** Los usos del taller: los mismos que `diagnosticarTaller` (src/diagnostico/diagnostico.ts) para el camino de fuerza, a pleno acelerador y de arranque. */
function usosDeTaller(grafo: GrafoVehiculo, def: BuscarDefinicion): Map<Uid, Uso> {
  const usos = new Map<Uid, Uso>();
  const plan = planTren(grafo, def);
  if (plan.motores.length === 0) return usos;
  const conComb = motoresConCombustible(grafo, def);
  const acelerador: Record<Uid, number> = {};
  const combustible: Record<Uid, number> = {};
  for (const m of plan.motores) {
    acelerador[m.uid] = 1;
    combustible[m.uid] = conComb.has(m.uid) ? 1 : 0;
  }
  const salida = calcularTren(plan, { acelerador, combustible });
  for (const u of salida.usoCapacidad) poner(usos, u.uid, conCifrasDePar(grafo, def, u.uid, u.uso, salida.limites));
  return usos;
}

/** Lo que dice la leyenda del taller cuando hay motores eléctricos: el taller solo estima el tren de los motores de cilindros (hallazgo 3 de BL-F7-VIVO). */
export const AVISO_ELECTRICO_TALLER = '≈ En el taller no hay estimación para motores eléctricos: pruébalo para ver su carga.';

/** El aviso de la leyenda de esfuerzo en el taller, o null: hay un motor eléctrico, cuyo par el taller no reparte por las piezas. Puro. */
export function avisoEsfuerzoTaller(grafo: GrafoVehiculo, def: BuscarDefinicion): string | null {
  return grafo.piezas.some((p) => def(p.tipo)?.categoria === 'motor') ? AVISO_ELECTRICO_TALLER : null;
}

/** El motivo si la capacidad de la pieza no se puede calcular; undefined si se puede. */
export function motivoSinCapacidad(p: PiezaColocada, def: BuscarDefinicion): string | undefined {
  const d = def(p.tipo);
  if (!d) return MOTIVO_SIN_CATALOGO;
  const material = p.material && admiteMaterial(d, p.material) ? p.material : d.material;
  return capacidadDePieza(d, material, escalaDe(p)) ? undefined : MOTIVO_SIN_MATERIAL;
}

/**
 * Esfuerzo de cada pieza, una entrada por pieza y en el orden del grafo (contrato `CalcularEsfuerzo`). En la prueba, `telemetria` es la del paso; en el
 * taller, null. Una pieza con uso de la telemetría lo lleva aunque su capacidad por material no se pueda calcular (la rueda carga por su agarre).
 */
export const calcularEsfuerzo: CalcularEsfuerzo = (grafo, def, telemetria) => {
  const usos = telemetria ? usosDePrueba(grafo, def, telemetria) : usosDeTaller(grafo, def);
  return grafo.piezas.map((p): EsfuerzoPieza => {
    const u = usos.get(p.uid);
    if (u) return { uid: p.uid, ...u };
    const motivo = motivoSinCapacidad(p, def);
    return motivo ? { uid: p.uid, uso: null, motivo } : { uid: p.uid, uso: 0 };
  });
};

/** Ancho de cada tramo de la rampa de esfuerzo por debajo del amarillo (`CapasAnalisis.md`: tramos de 20 %). */
export const TRAMO_RAMPA_ESFUERZO = 0.2;

const TRAMOS_BAJOS: readonly TokenEsfuerzo[] = ['esfuerzo-bajo', 'esfuerzo-1', 'esfuerzo-2', 'esfuerzo-3'];

/**
 * El token del tramo de la rampa por tramos de 20 % (`CapasAnalisis.md`): `esfuerzo-bajo` de 0 a 20 %, `esfuerzo-1` a 40, `esfuerzo-2` a 60, `esfuerzo-3`
 * a 80; desde ahí los del diagnóstico, con el mismo nivel que `colorEsfuerzo` (`nivelDeUso`): `diag-cerca` desde el amarillo y `diag-pasado` desde 1.
 * Sin dato (null, NaN o negativo): `esfuerzo-sin-dato`.
 */
export function tramoEsfuerzo(uso: number | null): TokenEsfuerzo {
  const c = colorEsfuerzo(uso);
  if (c.nivel === 'rojo') return 'diag-pasado';
  if (c.nivel === 'amarillo') return 'diag-cerca';
  if (c.desde === 'esfuerzo-sin-dato') return 'esfuerzo-sin-dato';
  const i = Math.floor((uso as number) / TRAMO_RAMPA_ESFUERZO + 1e-9);
  return TRAMOS_BAJOS[Math.min(TRAMOS_BAJOS.length - 1, Math.max(0, i))]!;
}
