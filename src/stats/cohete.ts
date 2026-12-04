// Nodo `calculo-stats`, parte del cohete (D-6): tiempo de empuje y altitud máxima, estimados sin simular.
// La altitud máxima integra un vuelo vertical con las mismas fórmulas que la física (empuje, ½·ρ·CdA·v², gravedad y aire por altitud),
// pero sin Rapier y sin cabeceo: es lo que subiría si el cohete se mantuviera derecho (el piloto o las aletas lo tuercen en la prueba).
// Salen como `Cifra` y no como claves de `HojaStats`: agregar claves al contrato es un cambio de contrato (ver la entrega).
import { Vector3 } from 'three';
import type { Cifra } from '../contratos/stats';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import type { FranjaAltitud } from '../contratos/mundo';
import { cdAAxialM2, datosCohete } from '../fisica/cohete';
import { PASO_ESTIMACION_S, TIEMPO_MAX_ESTIMACION_S } from '../fisica/constantes';
import { condicionesEnFranjas, FRANJAS_ESTANDAR } from '../mundo/escenarios';
import type { BuscarDef } from '../vehiculo/geometria';
import { cajaVehiculo } from '../vehiculo/geometria';
import { masaPiezaKg } from '../fisica/ruedas';

export interface EstimacionCohete {
  /** Empuje con todo a pleno y la energía que llega, en N (suma de los grupos de cables). */
  empujeN: number;
  masaKg: number;
  /** Hasta cuándo hay empuje, en s (energía ÷ consumo del grupo que más dura), o null si no se puede decir. */
  tiempoEmpujeS: number | null;
  motivoTiempo?: string;
  /** Altitud del centro de masa en el punto más alto, en m sobre la base de lanzamiento, o null si no despega o no se puede calcular. */
  altitudMaxM: number | null;
  motivoAltitud?: string;
}

interface GrupoEnergia {
  empujeN: number;
  consumoW: number;
  produccionW: number;
  capacidadWh: number;
  /** true si alguna fuente no tiene tope de energía (un generador). */
  sinTope: boolean;
}

/** Grupos de piezas unidas por cables, con lo que tienen para empujar. */
function gruposDeEnergia(grafo: GrafoVehiculo, def: BuscarDef): GrupoEnergia[] {
  const padre = new Map<string, string>(grafo.piezas.map((p) => [p.uid, p.uid]));
  const raiz = (x: string): string => {
    while (padre.get(x) !== x) x = padre.get(x)!;
    return x;
  };
  for (const c of grafo.cables) {
    if (padre.has(c.desde) && padre.has(c.hasta)) padre.set(raiz(c.desde), raiz(c.hasta));
  }
  const grupos = new Map<string, GrupoEnergia>();
  for (const p of grafo.piezas) {
    const d = def(p.tipo);
    if (!d) continue;
    const g = grupos.get(raiz(p.uid)) ?? { empujeN: 0, consumoW: 0, produccionW: 0, capacidadWh: 0, sinTope: false };
    grupos.set(raiz(p.uid), g);
    if (d.energia.produccionW > 0) {
      g.produccionW += d.energia.produccionW;
      g.capacidadWh += d.energia.capacidadWh;
      if (d.energia.capacidadWh <= 0) g.sinTope = true;
    }
    const empuje = d.categoria === 'propulsor' ? d.stats.find((s) => s.clave === 'empuje')?.valor : undefined;
    if (empuje !== undefined) {
      g.empujeN += empuje;
      g.consumoW += d.energia.consumoW;
    }
  }
  return [...grupos.values()].filter((g) => g.empujeN > 0 && g.produccionW > 0);
}

/** Empuje de todos los propulsores con energía a pleno, en N: lo que da cada grupo de cables, recortado si la salida de sus baterías no alcanza. */
export function empujeEfectivoN(grafo: GrafoVehiculo, def: BuscarDef): number {
  return gruposDeEnergia(grafo, def).reduce((s, g) => s + g.empujeN * Math.min(1, g.produccionW / g.consumoW), 0);
}

export function estimarCohete(grafo: GrafoVehiculo, def: BuscarDef, franjas: readonly FranjaAltitud[] = FRANJAS_ESTANDAR): EstimacionCohete {
  const datos = datosCohete(grafo, def);
  let masa = 0;
  const com = new Vector3();
  for (const p of grafo.piezas) {
    const d = def(p.tipo);
    if (!d) continue;
    const m = masaPiezaKg(d, p);
    masa += m;
    com.addScaledVector(new Vector3(...p.posicion), m);
  }
  const vacia = (motivo: string): EstimacionCohete => ({ empujeN: 0, masaKg: masa, tiempoEmpujeS: null, motivoTiempo: motivo, altitudMaxM: null, motivoAltitud: motivo });
  if (!datos) return vacia('no hay propulsores');
  const grupos = gruposDeEnergia(grafo, def);
  if (grupos.length === 0) return vacia('no hay propulsores con energía');

  // Por grupo: se reparte lo que dan las baterías entre lo que piden los propulsores; la energía dura capacidad ÷ lo que se usa.
  const tramos = grupos.map((g) => {
    const fraccion = Math.min(1, g.produccionW / g.consumoW);
    const usadoW = Math.min(g.consumoW, g.produccionW);
    return { empujeN: g.empujeN * fraccion, duracionS: g.sinTope ? Infinity : (g.capacidadWh * 3600) / usadoW };
  });
  const empujeN = tramos.reduce((s, t) => s + t.empujeN, 0);
  const duracion = Math.max(...tramos.map((t) => t.duracionS));
  const tiempoEmpujeS = Number.isFinite(duracion) ? duracion : null;
  const motivoTiempo = tiempoEmpujeS === null ? 'la energía no se agota (hay un generador)' : undefined;
  const base: EstimacionCohete = { empujeN, masaKg: masa, tiempoEmpujeS, altitudMaxM: null };
  if (motivoTiempo) base.motivoTiempo = motivoTiempo;

  if (masa <= 0) return { ...base, motivoAltitud: 'no hay masa' };
  if (datos.ejeLocal.y < 0.9) return { ...base, motivoAltitud: 'el empuje no apunta hacia arriba: solo se estima el vuelo vertical' };
  if (tiempoEmpujeS === null) return { ...base, motivoAltitud: motivoTiempo! };
  const g0 = condicionesEnFranjas(franjas, 0).gravedadMs2;
  if (empujeN <= masa * g0) {
    return { ...base, motivoAltitud: `no despega: el empuje (${Math.round(empujeN)} N) no vence al peso (${Math.round(masa * g0)} N)` };
  }

  // Vuelo vertical con paso fijo: a = (empuje − arrastre) / m − g. Parte del centro de masa en reposo sobre la base.
  const caja = cajaVehiculo(grafo, def);
  const cdA = cdAAxialM2(datos);
  let h = com.divideScalar(masa).y - caja.min.y + 0.05;
  let v = 0;
  let t = 0;
  let maxH = h;
  while (t < TIEMPO_MAX_ESTIMACION_S) {
    const c = condicionesEnFranjas(franjas, h);
    // Cada grupo empuja hasta que se le acaba la energía.
    const empuje = tramos.reduce((s, x) => s + (t < x.duracionS ? x.empujeN : 0), 0);
    const arrastre = 0.5 * c.densidadAireKgM3 * cdA * Math.abs(v) * v;
    v += ((empuje - arrastre) / masa - c.gravedadMs2) * PASO_ESTIMACION_S;
    h += v * PASO_ESTIMACION_S;
    t += PASO_ESTIMACION_S;
    if (h > maxH) maxH = h;
    if (t > duracion && v <= 0) break;
  }
  if (t >= TIEMPO_MAX_ESTIMACION_S) return { ...base, motivoAltitud: 'no llega a un punto más alto en 30 min de vuelo' };
  return { ...base, altitudMaxM: maxH };
}

/** Las dos cifras del cohete para la pantalla: tiempo de empuje y altitud máxima, con su unidad, qué las mueve y «—» con motivo si no se pueden calcular. */
export function cifrasCohete(grafo: GrafoVehiculo, def: BuscarDef, franjas: readonly FranjaAltitud[] = FRANJAS_ESTANDAR): { tiempoEmpuje: Cifra; altitudMax: Cifra } {
  const e = estimarCohete(grafo, def, franjas);
  const tiempo: Cifra = {
    nombre: 'Tiempo de empuje',
    valor: e.tiempoEmpujeS,
    unidad: 's',
    estimada: true,
    queLaMueve: 'Sube con más batería (Wh); baja con propulsores que gastan más energía (W).',
    decimales: 0,
  };
  if (tiempo.valor === null) tiempo.motivo = e.motivoTiempo ?? 'no se puede calcular';
  const altitud: Cifra = {
    // D-28: la cifra supone que el cohete sube derecho; volado a mano se inclina y llega menos arriba.
    nombre: 'Altitud máxima si vuela recto',
    valor: e.altitudMaxM,
    unidad: 'm',
    estimada: true,
    queLaMueve: 'Sube con más empuje, más energía y un cono en la punta; baja con más masa, más arrastre y más gravedad. Inclinarse la baja.',
    decimales: 0,
  };
  if (altitud.valor === null) altitud.motivo = e.motivoAltitud ?? 'no se puede calcular';
  return { tiempoEmpuje: tiempo, altitudMax: altitud };
}
