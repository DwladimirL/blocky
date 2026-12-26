// Lo puro que el taller y el arranque leen de la física, sin Rapier (D-125, BL-T14-CARGA): así el arranque no arrastra el trozo de la física (D-124).
// `simulacion.ts`, `actuadores.ts`, `objetos.ts` y `cinta.ts` lo vuelven a exportar, y quien lo importaba de allí sigue igual.
// Regla: este archivo no importa `@dimforge/rapier3d*` ni ningún módulo que lo importe (lo comprueba `tests/unit/f14/imports-taller.test.ts`).
import type { CintaPieza } from '../contratos/catalogo';
import { esUnionAcople } from '../contratos/catalogo';
import type { Uid } from '../contratos/comunes';
import type { GrafoVehiculo, PiezaColocada, Union } from '../contratos/vehiculo';
import { esUnionEnPuntoLibre } from '../contratos/vehiculo';
import type { BuscarDef } from '../vehiculo/geometria';
import { esBisagraDeRueda, esCategoriaRueda } from './ruedas';

export { esBisagraDeRueda };

/** Tolerancia con la que se da por llegado un actuador: grados en una bisagra, m en un pistón. */
export const TOLERANCIA_GRADOS = 1;
export const TOLERANCIA_M = 0.01;

/** Cuántos sueltos en la prueba hacen falta para culparlos de los FPS bajos: con menos, cuestan poco (≈ 0,1 ms por paso con 40, BL-T12-OBJETOS) y la causa es otra. */
export const SUELTOS_AVISO_FPS = 10;

/** La velocidad con que corre una cinta colocada, o el motivo por el que no se puede decir (sale «—» en pantalla, nunca 0). Pura. */
export type VelocidadCinta = { ok: true; velocidadMs: number } | { ok: false; motivo: string };

/**
 * La velocidad de la lona de una pieza colocada: la suya (`PiezaColocada.cinta.velocidadMs`, acotada al rango de su definición) o la `porDefectoMs` de su
 * definición. Si la definición no es una cinta, o la velocidad no es un número, el motivo. Pura.
 */
export function velocidadDeCinta(pieza: Pick<PiezaColocada, 'cinta'>, def: { cinta?: CintaPieza } | undefined): VelocidadCinta {
  if (!def?.cinta) return { ok: false, motivo: 'la pieza no es una cinta' };
  const propia = pieza.cinta?.velocidadMs;
  if (propia !== undefined && !(typeof propia === 'number' && Number.isFinite(propia))) return { ok: false, motivo: 'la velocidad de la cinta no es un número' };
  const v = propia ?? def.cinta.porDefectoMs;
  if (!Number.isFinite(v)) return { ok: false, motivo: 'la velocidad de la cinta no es un número' };
  const [min, max] = def.cinta.velocidadMs;
  return { ok: true, velocidadMs: Math.min(max, Math.max(min, v)) };
}

/** El texto corto de la velocidad de una cinta para la placa: «1,0 m/s ▸», «−1,0 m/s ◂ (atrás)», «0,0 m/s (quieta)», o «—» con el motivo. Pura. */
export function textoVelocidadCinta(v: VelocidadCinta): string {
  if (!v.ok) return `— (${v.motivo})`;
  const t = `${v.velocidadMs < 0 ? '−' : ''}${Math.abs(v.velocidadMs).toFixed(1).replace('.', ',')} m/s`;
  if (Math.abs(v.velocidadMs) < 0.05) return `${t} (quieta)`;
  return v.velocidadMs > 0 ? `${t} ▸` : `${t} ◂ (atrás)`;
}

/** ¿Este punto de un mecanismo es de su lado móvil? Todo punto que no es la `base` (la `salida` de la bisagra, la `punta` del pistón). */
export function esPuntoMovil(def: BuscarDef, grafo: GrafoVehiculo, pieza: Uid, punto: string): boolean {
  const p = grafo.piezas.find((x) => x.uid === pieza);
  return !!p && !!def(p.tipo)?.actuador && punto !== 'base';
}

/**
 * ¿Es una unión de mecanismo armado a mano (BL-MEC: corredera, rótula o una bisagra hecha con «Unir», que trae su `ancla`)? Esas solo se mueven en el banco:
 * en el vehículo cuentan sus cifras y la unión queda rígida, como fija (decisión de 2026-12-04, que mantiene D-47).
 * Con `grafo` y `def`, una bisagra con una rueda en un solo lado (BL-VR-7) tampoco es mecanismo: es el eje de una rueda, puesta con «Unir» en vez de en su punto,
 * y la física la arma como rueda de rayo, igual que la del catálogo. Sin ellos no se puede saber qué pieza es, y la regla queda como antes.
 */
export function esUnionDeMecanismo(u: Union, grafo?: GrafoVehiculo, def?: BuscarDef): boolean {
  // F10 (D-90): una bisagra en un punto libre la deja el encaje a la superficie para una rueda (su `ancla` es el punto de la cara, no un giro armado con «Unir»):
  // es una rueda como las de los puntos del catálogo, no un mecanismo que quede rígido fuera del banco.
  return u.tipo === 'corredera' || u.tipo === 'rotula' || esUnionAcople(u.tipo) || (u.tipo === 'bisagra' && u.ancla !== undefined && !esUnionEnPuntoLibre(u) && !esBisagraDeRueda(u, grafo, def));
}

/**
 * D-78 (F8): las rótulas que unen dos partes con ruedas propias. Fuera del banco y sin «Mecanismos en vivo» se simulan igual (los vagones de un tren toman las curvas);
 * todo otro mecanismo queda rígido (enmienda de D-47). Regla por forma, no por tren (RD-30): una parte es lo que queda unido sin pasar por esas rótulas, y tiene ruedas
 * si lleva alguna rueda o rueda de tren. Una rótula que no cumple cuenta rígida, y eso puede juntar partes: se repite hasta que nada cambia.
 */
export function rotulasEntreRuedas(grafo: GrafoVehiculo, def: BuscarDef): Set<Uid> {
  const vivas = new Set(grafo.uniones.filter((u) => u.tipo === 'rotula').map((u) => u.uid));
  const esRueda = (uid: Uid) => esCategoriaRueda(def(grafo.piezas.find((p) => p.uid === uid)?.tipo ?? '')?.categoria);
  for (let cambio = true; cambio && vivas.size > 0; ) {
    cambio = false;
    const padre = new Map<Uid, Uid>(grafo.piezas.map((p) => [p.uid, p.uid]));
    const raiz = (x: Uid): Uid => {
      while (padre.get(x) !== x) x = padre.get(x)!;
      return x;
    };
    for (const u of grafo.uniones) {
      if (vivas.has(u.uid) || !padre.has(u.a.pieza) || !padre.has(u.b.pieza)) continue;
      padre.set(raiz(u.a.pieza), raiz(u.b.pieza));
    }
    const conRuedas = new Set(grafo.piezas.filter((p) => esRueda(p.uid)).map((p) => raiz(p.uid)));
    for (const u of grafo.uniones) {
      if (!vivas.has(u.uid)) continue;
      const a = padre.has(u.a.pieza) ? raiz(u.a.pieza) : null;
      const b = padre.has(u.b.pieza) ? raiz(u.b.pieza) : null;
      if (a === null || b === null || a === b || !conRuedas.has(a) || !conRuedas.has(b)) {
        vivas.delete(u.uid);
        cambio = true;
      }
    }
  }
  return vivas;
}

/**
 * Agrupa piezas por uniones fijas y por soldadura (union-find): cada grupo es un solo cuerpo. La unión fija que sale del lado móvil de un
 * mecanismo no junta: lo que cuelga de ahí es otro cuerpo, unido al primero por el actuador (D-39). Lo que cuelga de varias uniones móviles
 * de un mismo mecanismo va junto.
 */
export function gruposFijos(grafo: GrafoVehiculo, def: BuscarDef, mecanismosRigidos = false, vivas: ReadonlySet<Uid> = new Set(), rigidasExtra: ReadonlySet<Uid> = new Set()): Uid[][] {
  const padre = new Map<Uid, Uid>(grafo.piezas.map((p) => [p.uid, p.uid]));
  const raiz = (x: Uid): Uid => {
    while (padre.get(x) !== x) x = padre.get(x)!;
    return x;
  };
  const primeraMovil = new Map<Uid, Uid>();
  for (const u of grafo.uniones) {
    // F13: la bisagra de una hélice la deja en el cuerpo de lo que la sostiene (su giro lo lleva `HeliceFisica`, como el de una rueda de rayo).
    if (rigidasExtra.has(u.uid)) {
      if (padre.has(u.a.pieza) && padre.has(u.b.pieza)) padre.set(raiz(u.a.pieza), raiz(u.b.pieza));
      continue;
    }
    const rigida = u.tipo === 'fija' || (mecanismosRigidos && esUnionDeMecanismo(u, grafo, def) && !vivas.has(u.uid));
    if (!rigida || !padre.has(u.a.pieza) || !padre.has(u.b.pieza)) continue;
    const movilA = esPuntoMovil(def, grafo, u.a.pieza, u.a.punto);
    const movilB = esPuntoMovil(def, grafo, u.b.pieza, u.b.punto);
    if (movilA || movilB) {
      const [mecanismo, colgada] = movilA ? [u.a.pieza, u.b.pieza] : [u.b.pieza, u.a.pieza];
      const primera = primeraMovil.get(mecanismo);
      if (primera === undefined) primeraMovil.set(mecanismo, colgada);
      else padre.set(raiz(colgada), raiz(primera));
      continue;
    }
    padre.set(raiz(u.a.pieza), raiz(u.b.pieza));
  }
  // Las piezas con el mismo `soldadura` van en un solo cuerpo aunque el plano no traiga todas sus uniones fijas (D-25).
  const primeraDeSoldadura = new Map<string, Uid>();
  for (const p of grafo.piezas) {
    if (!p.soldadura) continue;
    const primera = primeraDeSoldadura.get(p.soldadura);
    if (primera === undefined) primeraDeSoldadura.set(p.soldadura, p.uid);
    else padre.set(raiz(p.uid), raiz(primera));
  }
  const grupos = new Map<Uid, Uid[]>();
  for (const p of grafo.piezas) {
    const r = raiz(p.uid);
    grupos.set(r, [...(grupos.get(r) ?? []), p.uid]);
  }
  return [...grupos.values()];
}
