// Nodo `calculo-stats`, parte del motor de cilindros (D-32): cilindrada, par, potencia, rpm, consumo, combustible restante y autonomía.
// Salen como `Cifra` con su clave propia y no como claves de `HojaStats`: agregar claves a ese contrato es un cambio de contrato (ver la entrega).
// Varios motores suman su par y su potencia (RD-18); las rpm son las del más lento; el consumo se suma.
import { calcularMotorCilindros } from '../catalogo/motor/calculo';
import type { ConfiguracionMotorCilindros } from '../contratos/catalogo';
import type { Uid } from '../contratos/comunes';
import type { Cifra, MejorSi, Sentido } from '../contratos/stats';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { configuracionDeMotor, esMotorCilindros, esTanque, litrosIniciales } from '../energia/combustible';
import { gruposPorCable } from '../energia/red';
import { cifrasDePieza, MOTIVO_CARGANDO, motivoSinFuerza } from '../motor-propio/puerto';
import { grafoSinBridas } from '../transmision';
import type { BuscarDef } from '../vehiculo/geometria';
import { motoresArmados } from '../vehiculo/reconocer-mecanismos';
import { esMejorDe, sentidoDe } from './calculo';

export const CLAVES_MOTOR = ['cilindrada', 'parMotor', 'potenciaMotor', 'rpmMotor', 'consumoMotor', 'combustibleRestante', 'autonomiaCombustible'] as const;
export type ClaveMotor = (typeof CLAVES_MOTOR)[number];

export interface CifraMotor extends Cifra {
  clave: ClaveMotor;
  mejorSi: MejorSi;
}
export type HojaMotor = Record<ClaveMotor, CifraMotor>;

interface Plantilla {
  nombre: string;
  unidad: string;
  queLaMueve: string;
  mejorSi: MejorSi;
  decimales: number;
}

const PLANTILLAS: Record<ClaveMotor, Plantilla> = {
  cilindrada: { nombre: 'Cilindrada', unidad: 'cm³', queLaMueve: 'Sube con más cilindros y con cilindros más anchos o de carrera más larga; baja al quitarlos o achicarlos.', mejorSi: 'neutro', decimales: 0 },
  parMotor: { nombre: 'Par máximo del motor', unidad: 'N·m', queLaMueve: 'Sube con más cilindrada, carreras largas, más compresión, mezcla algo rica y el avance cerca de 25°; baja con menos cilindros, mezcla pobre o detonación.', mejorSi: 'sube', decimales: 0 },
  potenciaMotor: { nombre: 'Potencia del motor', unidad: 'kW', queLaMueve: 'Sube con más par y con carreras cortas (más rpm); baja con carreras largas, biela larga o detonación.', mejorSi: 'sube', decimales: 0 },
  rpmMotor: { nombre: 'Giro máximo del motor', unidad: 'rpm', queLaMueve: 'Sube con carreras cortas y biela corta; baja con carreras largas y biela larga.', mejorSi: 'sube', decimales: 0 },
  consumoMotor: { nombre: 'Consumo a pleno', unidad: 'L/h', queLaMueve: 'Sube con más cilindrada, más rpm o mezcla rica (λ < 1); baja con menos cilindros o mezcla pobre.', mejorSi: 'baja', decimales: 1 },
  combustibleRestante: { nombre: 'Combustible restante', unidad: 'L', queLaMueve: 'Sube con tanques más grandes o más tanques cableados al motor; baja al gastar.', mejorSi: 'sube', decimales: 0 },
  autonomiaCombustible: { nombre: 'Autonomía del combustible', unidad: 'min', queLaMueve: 'A pleno. Sube con más combustible; baja con un motor que consume más.', mejorSi: 'sube', decimales: 0 },
};

function cifra(clave: ClaveMotor, valor: number | null, motivo?: string): CifraMotor {
  const p = PLANTILLAS[clave];
  const c: CifraMotor = { clave, nombre: p.nombre, valor, unidad: p.unidad, estimada: true, queLaMueve: p.queLaMueve, mejorSi: p.mejorSi, decimales: p.decimales };
  if (valor === null) c.motivo = motivo ?? 'no se puede calcular';
  return c;
}

function hojaSin(motivo: string): HojaMotor {
  return Object.fromEntries(CLAVES_MOTOR.map((k) => [k, cifra(k, null, motivo)])) as HojaMotor;
}

export interface OpcionesCifrasMotor {
  /** Configuración de cada motor por uid (la pieza colocada todavía no la guarda); si falta, la de su definición. */
  configs?: Record<Uid, ConfiguracionMotorCilindros>;
  /** Combustible de cada tanque, en L; si falta, lleno. */
  litros?: Record<Uid, number>;
}

/**
 * Las siete cifras del motor de cilindros del vehículo. Sin motor de cilindros salen «—» con su motivo; sin tanque cableado,
 * el combustible y la autonomía salen «—» (el motor da 0 sin combustible).
 */
export function cifrasMotor(grafo: GrafoVehiculo, def: BuscarDef, opciones: OpcionesCifrasMotor = {}): HojaMotor {
  const motores = grafo.piezas.filter((p) => esMotorCilindros(p.tipo, def));
  // F6 (D-47, D-63): cada motor armado a mano cuenta como un motor más, con las cifras de su configuración equivalente (uid: su primer cilindro).
  const armados = motoresArmados(grafoSinBridas(grafo), def).filter((m) => m.cilindros.length > 0);
  // F24: el del taller de motores, con las cifras de allá; con ayuda eléctrica, las de los dos juntos.
  const propios = grafo.piezas.filter((p) => p.motorPropio && def(p.tipo)?.categoria === 'motor-propio');
  if (motores.length === 0 && armados.length === 0 && propios.length === 0) return hojaSin('no hay motor de cilindros');

  let cilindrada = 0;
  let par = 0;
  let potencia = 0;
  let rpm = Infinity;
  let consumo = 0;
  let hayCilindros = false;
  const porMotor = new Map<Uid, number>();
  for (const m of motores) {
    const r = calcularMotorCilindros(configuracionDeMotor(m.tipo, def, opciones.configs, m.uid, grafo));
    if (r.cilindros.length === 0) continue;
    hayCilindros = true;
    cilindrada += r.cilindradaCm3;
    par += r.parMaxNm;
    potencia += r.potenciaKW;
    rpm = Math.min(rpm, r.rpmMax);
    consumo += r.consumoLh;
    porMotor.set(m.uid, r.consumoLh);
  }
  for (const m of armados) {
    const r = calcularMotorCilindros(m.configuracion);
    if (r.cilindros.length === 0) continue;
    hayCilindros = true;
    cilindrada += r.cilindradaCm3;
    par += r.parMaxNm;
    potencia += r.potenciaKW;
    rpm = Math.min(rpm, r.rpmMax);
    consumo += r.consumoLh;
    porMotor.set(m.cilindros[0]!.cilindro, r.consumoLh);
  }
  for (const p of propios) {
    const c = cifrasDePieza(p);
    if (!c || motivoSinFuerza(p) !== null) continue;
    hayCilindros = true;
    cilindrada += c.cilindradaCm3;
    par += c.parMaxNm;
    potencia += c.potenciaKW;
    rpm = Math.min(rpm, c.rpmCorte);
    consumo += c.gastoLh;
    porMotor.set(p.uid, c.gastoLh);
  }
  // Una suma a la que le falta un motor sería otra cifra: mientras su código baja, no hay ninguna.
  if (propios.some((p) => motivoSinFuerza(p) === MOTIVO_CARGANDO)) return hojaSin(MOTIVO_CARGANDO);
  if (!hayCilindros) return hojaSin(propios.length ? motivoSinFuerza(propios[0]!)! : 'el motor no tiene cilindros');

  const litros = opciones.litros ?? litrosIniciales(grafo, def);
  const grupo = gruposPorCable(grafo);
  const gruposConMotor = new Set<number>();
  for (const uid of porMotor.keys()) gruposConMotor.add(grupo.get(uid)!);
  // Combustible de los tanques con cable a algún motor, y gasto de cada grupo.
  const litrosPorGrupo = new Map<number, number>();
  const consumoPorGrupo = new Map<number, number>();
  for (const p of grafo.piezas) {
    const g = grupo.get(p.uid)!;
    if (!gruposConMotor.has(g)) continue;
    if (esTanque(p.tipo, def)) litrosPorGrupo.set(g, (litrosPorGrupo.get(g) ?? 0) + Math.max(0, litros[p.uid] ?? 0));
    if (porMotor.has(p.uid)) consumoPorGrupo.set(g, (consumoPorGrupo.get(g) ?? 0) + porMotor.get(p.uid)!);
  }
  const hayTanque = grafo.piezas.some((p) => esTanque(p.tipo, def) && gruposConMotor.has(grupo.get(p.uid)!));
  const sinTanque = [...gruposConMotor].some((g) => !grafo.piezas.some((p) => esTanque(p.tipo, def) && grupo.get(p.uid) === g));

  const soloPropios = motores.length === 0 && armados.length === 0;
  const motivoCombustible = soloPropios ? 'ningún tanque tiene cable a tu motor: sin combustible no enciende' : 'ningún tanque tiene cable a un motor de cilindros: sin combustible el motor da 0';
  const restante = hayTanque ? [...litrosPorGrupo.values()].reduce((s, l) => s + l, 0) : null;
  let autonomia: number | null = null;
  let motivoAutonomia = motivoCombustible;
  if (hayTanque) {
    if (sinTanque) motivoAutonomia = 'un motor no tiene tanque cableado: sin combustible da 0';
    else {
      autonomia = Math.min(...[...gruposConMotor].map((g) => ((litrosPorGrupo.get(g) ?? 0) / (consumoPorGrupo.get(g) ?? 1)) * 60));
    }
  }

  const hoja: HojaMotor = {
    cilindrada: cifra('cilindrada', cilindrada),
    parMotor: cifra('parMotor', par),
    potenciaMotor: cifra('potenciaMotor', potencia),
    rpmMotor: cifra('rpmMotor', rpm),
    consumoMotor: cifra('consumoMotor', consumo),
    combustibleRestante: restante === null ? cifra('combustibleRestante', null, motivoCombustible) : cifra('combustibleRestante', restante),
    autonomiaCombustible: autonomia === null ? cifra('autonomiaCombustible', null, motivoAutonomia) : cifra('autonomiaCombustible', autonomia),
  };
  if (soloPropios) for (const k of ['cilindrada', 'parMotor', 'potenciaMotor', 'rpmMotor', 'consumoMotor'] as const) hoja[k].queLaMueve += ' Tu motor se cambia en el taller de motores.';
  return hoja;
}

/** Un cambio entre dos hojas del motor, para la vista previa ▲▼ (misma forma que `CambioStat`). */
export interface CambioMotor {
  clave: ClaveMotor;
  antes: CifraMotor;
  despues: CifraMotor;
  delta: number | null;
  sentido: Sentido;
  /** true = verde, false = rojo, null = sin color. */
  esMejor: boolean | null;
}

/** La vista previa ▲▼ de una modificación del motor: qué cifras suben, bajan, aparecen o desaparecen, y si es mejor o peor. */
export function diferenciaMotor(antes: HojaMotor, despues: HojaMotor): CambioMotor[] {
  return CLAVES_MOTOR.map((clave) => {
    const a = antes[clave];
    const b = despues[clave];
    const sentido = sentidoDe(a.valor, b.valor);
    return { clave, antes: a, despues: b, delta: a.valor !== null && b.valor !== null ? b.valor - a.valor : null, sentido, esMejor: esMejorDe(sentido, a.mejorSi, undefined) };
  });
}
