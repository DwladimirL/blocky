// Nodo `diagnostico-fallas` (MAPA.md, D-35, D-45): en cada paso de una prueba, y estimado en el taller, qué piezas van en amarillo o en rojo y quién es
// el causante principal con su cifra. Nada se rompe (D-17): solo se marca.
//
// Dos reglas (D-45):
// - Una pieza va en amarillo desde `UMBRAL_AMARILLO` (80 %) de lo que aguanta o de lo que necesita, y en rojo al pasarlo.
// - El causante principal es lo más pasado: una pieza sobre su capacidad, o un recurso (par, energía, combustible, fuerza de un actuador) que no
//   alcanza. Para compararlos se pasa todo a fracción de lo pedido: `1 − 1 ÷ uso` en una pieza (el 150 % deja sin pasar un tercio de lo pedido) y
//   `fraccionDeficit` en un recurso. Si dos quedan a menos de 2 puntos de distancia, van los dos; nunca se inventa un orden.
// Lo que no se puede calcular no lleva cifra: va en `sinCifra` con su motivo («—» en la pantalla), nunca como 0.
//
// Puro, salvo por una memoria por vehículo que `diagnosticarPrueba` necesita para la espera de 1 s del «Falta fuerza» (D-36): ver `memoriaDePrueba`.
import type { Causante, DeficitRecurso, Diagnostico, NivelMarca, PiezaMarcada } from '../contratos/diagnostico';
import { fraccionDeficit, nivelDeUso } from '../contratos/diagnostico';
import type { Uid } from '../contratos/comunes';
import type { EstadoActuador, SoltadaPrueba, Telemetria } from '../contratos/fisica';
import type { HojaStats } from '../contratos/stats';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { calcularTren, esMotorDeCilindros, planTren } from '../fisica/tren-motriz';
import { esCategoriaRueda, parametrosDeRueda } from '../fisica/ruedas';
import { causaDeUso, type FaltaGiro, type UsoPieza } from '../contratos/transmision';
import { SEPARADOR_CREACION } from '../rieles/convoy';
import { MOTIVO_CARGANDO, motivoSinFuerza } from '../motor-propio/puerto';
import type { EstadoMotorPropio } from '../contratos/motor-propio';
import { cifrasTransmision } from '../stats/transmision';
import { motoresConCombustible } from '../stats/tren';
import { arbolesDeGiro, cajaDePieza, cajasAMedias, grafoSinBridas, MOTIVO_RUEDA_SUELTA, motorSinRuedas, propiosSinCamino } from '../transmision';
import type { BuscarDef } from '../vehiculo/geometria';
import { vehiculoUnido } from '../vehiculo/unido';
import { motoresArmados } from '../vehiculo/reconocer-mecanismos';
import type { DatosCuesta } from './falta-fuerza';
import { calcularFaltaFuerza, datosCuesta, DetectorFaltaFuerza } from './falta-fuerza';
import type { UnionRotaDiagnostico } from './rotas';
import { cifraUnionRota, PISTA_UNION_ROTA, unionesRotasDelGrafo } from './rotas';

/** La cuesta de referencia del taller, en grados: la del escenario `carga` (`?escenario=carga`). */
export const CUESTA_REFERENCIA_GRADOS = 14;

/** Un recurso que no se pudo calcular, con su motivo: la pantalla muestra «—» y el motivo, nunca 0. */
export interface SinCifra {
  recurso: DeficitRecurso['recurso'];
  motivo: string;
}

/** El diagnóstico del contrato más lo que no se pudo calcular. Es asignable a `Diagnostico`: quien no lo mire no pierde nada. */
export interface DiagnosticoCalculado extends Diagnostico {
  sinCifra: SinCifra[];
  /**
   * F13 (D-121, BL-VR-19): las uniones rotas que trae el grafo y lo que cuelga de cada una (solo en el taller; vacío o ausente sin daño). Sus piezas van en
   * rojo en `marcadas` con «Lo rojo es una unión rota: no une en la próxima prueba».
   */
  rotas?: UnionRotaDiagnostico[];
  /** F13 (BL-VR-19): la pista del taller con una unión rota (`PISTA_UNION_ROTA`); ausente sin uniones rotas. */
  pista?: string;
}

/** Dos causas empatan si su fracción de lo pedido queda a menos de este margen (2 puntos, D-45). */
export const MARGEN_EMPATE = 0.02;

interface Candidata {
  /** Fracción de lo pedido que no pasa: 0 si todo pasa, 1 si no pasa nada. */
  puntaje: number;
  causante: Causante;
}

interface Marca {
  uso: number;
  motivo: string;
}

const formato = (n: number, decimales = 0): string => n.toLocaleString('es', { minimumFractionDigits: decimales, maximumFractionDigits: decimales });
const porcentaje = (uso: number): string => `${formato(Math.round(uso * 100))} %`;
const nombreDe = (grafo: GrafoVehiculo, def: BuscarDef, uid: Uid): string => {
  const p = grafo.piezas.find((x) => x.uid === uid);
  // En un convoy, lo de un vagón lleva delante el código de su creación: nunca se enseña.
  const deOtra = uid.includes(SEPARADOR_CREACION);
  const nombre = p ? (def(p.tipo)?.nombre ?? p.tipo) : deOtra ? 'Una pieza' : uid;
  return deOtra ? `${nombre} de otra creación` : nombre;
};

/** BL-T13-ARREGLOS (BL-F13-VIVO 3): un entero en N como la banda A9 y el resumen del daño: espacio de miles desde 5 cifras («442 690»), nunca punto. */
const enteroN = (x: number): string => {
  const t = String(Math.round(x));
  return t.length <= 4 ? t : t.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
};
/** BL-T13-ARREGLOS: el nombre de una pieza como lo dicen los avisos de la prueba: el que le puso el jugador o el de su tipo. */
const nombreParaAviso = (grafo: GrafoVehiculo, def: BuscarDef, uid: Uid): string => {
  const p = grafo.piezas.find((x) => x.uid === uid);
  return p?.nombre || nombreDe(grafo, def, uid);
};

/** Junta las marcas: una pieza marcada por varias razones queda con la de más uso. */
class Marcas {
  private readonly porUid = new Map<Uid, Marca>();

  poner(uid: Uid, uso: number, motivo: string): void {
    if (!Number.isFinite(uso) || uso <= 0) return;
    const antes = this.porUid.get(uid);
    if (!antes || uso > antes.uso) this.porUid.set(uid, { uso, motivo });
  }

  lista(): PiezaMarcada[] {
    const out: PiezaMarcada[] = [];
    for (const [uid, m] of this.porUid) {
      const nivel: NivelMarca | null = nivelDeUso(m.uso);
      if (nivel) out.push({ uid, nivel, uso: m.uso, motivo: m.motivo });
    }
    // Las rojas primero y, dentro de cada nivel, la más pasada primero: así el orden de la pantalla es el de la gravedad.
    return out.sort((a, b) => (a.nivel === b.nivel ? b.uso - a.uso : a.nivel === 'rojo' ? -1 : 1));
  }
}

/** Una pieza sobre su capacidad como candidata a causante: pasa `1 ÷ uso` de lo pedido. */
function candidataDePieza(uid: Uid, uso: number, motivo: string): Candidata | null {
  return uso > 1 ? { puntaje: 1 - 1 / uso, causante: { uid, motivo } } : null;
}

function candidataDeDeficit(deficit: DeficitRecurso, motivo: string, uid?: Uid): Candidata | null {
  const puntaje = fraccionDeficit(deficit);
  return puntaje > 0 ? { puntaje, causante: { ...(uid !== undefined ? { uid } : {}), deficit, motivo } } : null;
}

/** Elige al causante principal: el de más puntaje, y el segundo si queda a menos de `MARGEN_EMPATE` (D-45). Vacío si nadie falla. */
export function elegirCausantes(candidatas: readonly (Candidata | null)[]): Causante[] {
  const orden = candidatas.filter((c): c is Candidata => c !== null && c.puntaje > 0).sort((a, b) => b.puntaje - a.puntaje);
  if (orden.length === 0) return [];
  const [primera, segunda] = orden;
  return segunda && primera!.puntaje - segunda.puntaje < MARGEN_EMPATE ? [primera!.causante, segunda.causante] : [primera!.causante];
}

// — Déficits de recurso (par, energía, combustible, fuerza de un actuador) —

/** El motor (de cilindros o eléctrico) que da el par que la cuesta pide: sus uids, para marcarlos. */
function motoresDelPar(grafo: GrafoVehiculo, def: BuscarDef): Uid[] {
  // Uno armado a mano cuenta con el uid de su primer cilindro, como en el tren motriz.
  const armados = motoresArmados(grafoSinBridas(grafo), def).map((m) => m.cilindros[0]!.cilindro);
  return grafo.piezas.filter((p) => ['motor', 'motor-cilindros', 'motor-propio'].includes(def(p.tipo)?.categoria ?? '') || armados.includes(p.uid)).map((p) => p.uid);
}

/** Qué hacer si el motor que no alcanza va por cable: así no hay reducción que multiplique su par. */
const QUE_HACER_POR_CABLE = '. El motor va por cable, sin reducción: ponle más cilindros o más diámetro, o llévalo a las ruedas con ejes y una caja de cambios';

/** El par que los motores eléctricos con energía dan a las ruedas, en N·m (el stat `par` de cada uno). */
function parElectricoNm(hoja: Pick<HojaStats, 'potencia'>, grafo: GrafoVehiculo, def: BuscarDef): number | null {
  // Sin nada que lleve su fuerza y sin ruedas que aceleren por cable, tampoco.
  if (hoja.potencia.valor === null || motorSinRuedas(grafo, def)) return null;
  // F19: el de una transmisión armada no mueve nada por cable; si llega a las ruedas, su par ya está en `parRueda`.
  const conTransmision = new Set(arbolesDeGiro(grafo, def).map((a) => a.motor));
  const par = grafo.piezas.filter((p) => def(p.tipo)?.categoria === 'motor' && !conTransmision.has(p.uid)).reduce((s, p) => s + (def(p.tipo)?.stats.find((x) => x.clave === 'par')?.valor ?? 0), 0);
  return par > 0 ? par : null;
}

/**
 * Los datos para calcular el par que pide una cuesta: los de «Falta fuerza» (`datosCuesta`), con dos ayudas para un vehículo eléctrico, que no tiene
 * `parRueda` en la hoja: el par es el de sus motores con energía y el radio, el de su rueda más chica.
 */
export function datosDeCuesta(grafo: GrafoVehiculo, def: BuscarDef, hoja: HojaStats): DatosCuesta {
  const base = datosCuesta(grafo, def, hoja);
  // F8: las ruedas de tren también cuentan (BL-T8-VIA pidió `esCategoriaRueda`).
  const ruedas = grafo.piezas.filter((p) => esCategoriaRueda(def(p.tipo)?.categoria));
  if (base.parRuedaNm !== null && base.radioM !== null) return base;
  const radios = ruedas.map((r) => parametrosDeRueda(def, grafo, r.uid)?.radioM ?? 0).filter((r) => r > 0);
  const par = base.parRuedaNm ?? parElectricoNm(hoja, grafo, def);
  return {
    ...base,
    radioM: base.radioM ?? (radios.length ? Math.min(...radios) : null),
    parRuedaNm: par,
    ruedasMotrices: base.ruedasMotrices || (par !== null ? ruedas.length : 0),
    ...(par === null ? { motivoPar: base.porMarcha ? (base.motivoPar ?? 'la transmisión no llega a las ruedas') : motorSinRuedas(grafo, def)?.motivo ?? hoja.potencia.motivo ?? hoja.parRueda.motivo ?? 'no hay motor con energía' } : {}),
  };
}

/** Marca los motores y nombra al causante cuando falta par en una cuesta (`par` es el déficit que dio `calcularFaltaFuerza`, con o sin falta). */
function aplicarPar(par: DeficitRecurso, falta: boolean, grafo: GrafoVehiculo, def: BuscarDef, marcas: Marcas, candidatas: (Candidata | null)[], extra = ''): void {
  const uso = par.disponible > 0 ? par.pedido / par.disponible : 99;
  const motores = motoresDelPar(grafo, def);
  const cifras = `${formato(Math.ceil(par.pedido))} N·m pide la cuesta y ${formato(Math.round(par.disponible))} N·m hay en las ruedas`;
  const motivo = falta ? `Falta fuerza: necesitas ${formato(Math.ceil(par.pedido))} N·m, tienes ${formato(Math.round(par.disponible))} N·m en las ruedas${extra}` : `Va justo en la cuesta: ${cifras} (${porcentaje(uso)})`;
  for (const uid of motores) marcas.poner(uid, uso, `${nombreDe(grafo, def, uid)}: ${motivo}`);
  // Con un solo motor, el motor es el causante (además del recurso «par»); con varios, el recurso, que es de todos.
  if (falta) candidatas.push(candidataDeDeficit(par, motivo, motores.length === 1 ? motores[0] : undefined));
}

/**
 * F13 (BL-T13-CIERRE-B, D-111, D-116): lo que se soltó por un golpe, con su cifra: el golpe contra lo que aguantaba su unión, en N. La pieza golpeada va en rojo
 * (uso = golpe ÷ capacidad, siempre más de 1) y es candidata a causante; las que colgaban de ella, en rojo con el mismo motivo.
 */
function soltadas(grafo: GrafoVehiculo, def: BuscarDef, lista: readonly SoltadaPrueba[], marcas: Marcas, candidatas: (Candidata | null)[]): void {
  for (const s of lista) {
    if (!(s.capacidadN > 0) || !(s.fuerzaN > 0)) continue;
    const uso = s.fuerzaN / s.capacidadN;
    // BL-T13-ARREGLOS (BL-F13-VIVO 3): el mismo nombre, la misma forma del % («la pasó un N %») y el mismo espacio de miles que la banda A9 (`avisoSeSolto`).
    const nombre = nombreParaAviso(grafo, def, s.pieza);
    const pasa = Math.max(0, Math.round((uso - 1) * 100));
    const motivo = `${nombre} se soltó: golpe de ${enteroN(s.fuerzaN)} N contra ${enteroN(s.capacidadN)} N que aguanta su unión; la pasó un ${pasa} %`;
    for (const uid of s.cuelga) marcas.poner(uid, uso, uid === s.pieza ? motivo : `${nombreDe(grafo, def, uid)}: suelta con ${nombre} (${motivo.slice(nombre.length + 1)})`);
    candidatas.push(candidataDePieza(s.pieza, uso, motivo));
  }
}

/** El par que pide una cuesta contra el que dan las ruedas, estimado con la hoja (taller). Sin cifra, el motivo. */
function parDeCuesta(grafo: GrafoVehiculo, def: BuscarDef, hoja: HojaStats, inclinacionGrados: number, marcas: Marcas, candidatas: (Candidata | null)[], sinCifra: SinCifra[]): void {
  const datos = datosDeCuesta(grafo, def, hoja);
  const r = calcularFaltaFuerza(datos, inclinacionGrados);
  if (r.tipo === 'sin-cifra') sinCifra.push({ recurso: 'par', motivo: r.motivo });
  else aplicarPar(r.deficit, r.tipo === 'deficit', grafo, def, marcas, candidatas, datos.porCable ? QUE_HACER_POR_CABLE : '');
}

/** La energía: lo que piden los consumidores contra lo que dan las fuentes, en W (D-7). Marca las fuentes. */
function energia(grafo: GrafoVehiculo, def: BuscarDef, hoja: HojaStats, marcas: Marcas, candidatas: (Candidata | null)[], sinCifra: SinCifra[]): void {
  if (hoja.balanceEnergia.valor === null) {
    if (grafo.piezas.some((p) => (def(p.tipo)?.energia.consumoW ?? 0) > 0)) sinCifra.push({ recurso: 'energia', motivo: hoja.balanceEnergia.motivo ?? 'no se puede calcular el balance de energía' });
    return;
  }
  let produccionW = 0;
  let consumoW = 0;
  for (const p of grafo.piezas) {
    const e = def(p.tipo)?.energia;
    if (!e) continue;
    produccionW += e.produccionW;
    consumoW += e.consumoW;
  }
  if (!(consumoW > 0)) return;
  const deficit: DeficitRecurso = { recurso: 'energia', pedido: consumoW, disponible: produccionW, unidad: 'W' };
  const uso = produccionW > 0 ? consumoW / produccionW : 99;
  const cifras = `los consumidores piden ${formato(Math.ceil(consumoW))} W y las fuentes dan ${formato(Math.round(produccionW))} W`;
  const motivo = consumoW > produccionW ? `Falta energía: ${cifras}` : `Va justo de energía (${porcentaje(uso)}): ${cifras}`;
  for (const p of grafo.piezas) if ((def(p.tipo)?.energia.produccionW ?? 0) > 0) marcas.poner(p.uid, uso, `${nombreDe(grafo, def, p.uid)}: ${motivo}`);
  if (consumoW > produccionW) {
    if (produccionW <= 0) {
      // Sin fuente no hay a quién marcar: el recurso es el causante.
      candidatas.push(candidataDeDeficit(deficit, motivo));
    } else {
      const fuentes = grafo.piezas.filter((p) => (def(p.tipo)?.energia.produccionW ?? 0) > 0);
      candidatas.push(candidataDeDeficit(deficit, motivo, fuentes.length === 1 ? fuentes[0]!.uid : undefined));
    }
  }
}

/** El combustible: motores de cilindros que no reciben nada. `sinCombustible` son los uids de la telemetría; sin él, se estima con los tanques con cable. */
function combustible(grafo: GrafoVehiculo, def: BuscarDef, hoja: HojaStats, sin: readonly Uid[], marcas: Marcas, candidatas: (Candidata | null)[], sinCifra: SinCifra[]): void {
  const consumo = hoja.consumoMotor;
  for (const uid of sin) {
    const nombre = nombreDe(grafo, def, uid);
    if (consumo.valor === null || !(consumo.valor > 0)) {
      sinCifra.push({ recurso: 'combustible', motivo: consumo.motivo ?? 'no se puede calcular el consumo del motor' });
      marcas.poner(uid, 1, `${nombre}: sin combustible`);
      candidatas.push(candidataDePieza(uid, 99, `${nombre}: sin combustible`));
      continue;
    }
    const deficit: DeficitRecurso = { recurso: 'combustible', pedido: consumo.valor, disponible: 0, unidad: consumo.unidad };
    const propio = grafo.piezas.some((p) => p.uid === uid && p.motorPropio);
    const motivo = `${nombre}: sin combustible, pide ${formato(consumo.valor, 1)} ${consumo.unidad} y no le llega nada${propio ? `. ${QUE_HACER_SIN_TANQUE}` : ''}`;
    marcas.poner(uid, 99, motivo);
    candidatas.push(candidataDeDeficit(deficit, motivo, uid));
  }
}

// — Uso de capacidad de las piezas del camino de fuerza —

function usoDePiezas(grafo: GrafoVehiculo, def: BuscarDef, uso: readonly { uid: string; uso: number }[], limites: Telemetria['limites'], marcas: Marcas, candidatas: (Candidata | null)[]): void {
  for (const u of uso) {
    const nombre = nombreDe(grafo, def, u.uid);
    const l = limites?.find((x) => x.uid === u.uid);
    if (l?.tipo === 'rueda-patina') {
      const patina = `${nombre} patina: le llegan ${formato(Math.round(l.pedidoNm))} N·m y el suelo solo agarra ${formato(Math.round(l.capacidadNm))} N·m`;
      marcas.poner(u.uid, u.uso, patina);
      candidatas.push(candidataDePieza(u.uid, u.uso, patina));
      continue;
    }
    const cifra = l ? ` (${formato(Math.round(l.pedidoNm))} N·m de ${formato(Math.round(l.capacidadNm))} N·m)` : '';
    const motivo = u.uso > 1 ? `${nombre} pasa lo que aguanta: usa el ${porcentaje(u.uso)}${cifra}` : `${nombre} usa el ${porcentaje(u.uso)} de lo que aguanta${cifra}`;
    marcas.poner(u.uid, u.uso, motivo);
    candidatas.push(candidataDePieza(u.uid, u.uso, motivo));
  }
}

/** F19 (D-180): lo que se le exige a cada pieza de una transmisión, con su cifra. Un cardán puede fallar por girar de más: se dice en rpm. El embrague que no alcanza patina, y también se dice. */
function usoDeTransmision(grafo: GrafoVehiculo, def: BuscarDef, usos: readonly UsoPieza[], marcas: Marcas, candidatas: (Candidata | null)[]): void {
  for (const u of usos) {
    const nombre = nombreParaAviso(grafo, def, u.pieza);
    const cifra = `${formato(Math.round(u.llega))} ${u.unidad} de ${formato(Math.round(u.aguanta))} ${u.unidad}`;
    const pasado = u.papel === 'acople' ? 'patina: no pasa todo el par del motor' : causaDeUso(u) === 'gira' ? 'gira más rápido de lo que aguanta' : 'pasa lo que aguanta';
    const motivo = u.uso > 1 ? `${nombre} ${pasado}: usa el ${porcentaje(u.uso)} (${cifra})` : `${nombre} usa el ${porcentaje(u.uso)} de lo que aguanta (${cifra})`;
    marcas.poner(u.pieza, u.uso, motivo);
    candidatas.push(candidataDePieza(u.pieza, u.uso, motivo));
  }
}

/** Lo que falta, con el nombre de quien lo echa de menos. Una pieza de la caja que armó el jugador se nombra por su caja: «Brida chica» no le dice nada (BL-T19-ARREGLOS). */
function textoDeFalta(grafo: GrafoVehiculo, def: BuscarDef, falta: FaltaGiro): string {
  if (falta.motivo === MOTIVO_RUEDA_SUELTA) return `${nombreParaAviso(grafo, def, falta.pieza)} está suelta: gira, pero no está unida al carro`;
  if (cajasAMedias(grafo, def).some((c) => c.piezas.includes(falta.pieza))) return falta.codigo === 'falta-caja' ? falta.motivo : `Tu caja de cambios: ${falta.motivo}`;
  return `${cajaDePieza(grafo, def, falta.pieza) ? 'Tu caja de cambios' : nombreParaAviso(grafo, def, falta.pieza)}: ${falta.motivo}`;
}

/** Un motor que no mueve ninguna rueda porque nada lleva su fuerza: no pasa nada de lo pedido, y se dice qué falta (BL-T19-ARREGLOS, H2). */
function motorSinCamino(grafo: GrafoVehiculo, def: BuscarDef, marcas: Marcas, candidatas: (Candidata | null)[]): boolean {
  const s = motorSinRuedas(grafo, def);
  if (!s) return false;
  const motivo = `${nombreParaAviso(grafo, def, s.motor)}: ${s.motivo}`;
  marcas.poner(s.motor, 99, motivo);
  candidatas.push({ puntaje: 1, causante: { uid: s.motor, motivo } });
  return true;
}

/** Qué hacer con un motor propio sin combustible. */
const QUE_HACER_SIN_TANQUE = 'Pon un tanque con combustible y únelo a tu motor con un cable.';

/** F24 (D-205, D-207): los motores del taller de motores que no andan, con qué hacer: el roto, el que no enciende y el que no da a ninguna transmisión. Devuelve los que no encienden, que ya no piden combustible. */
function motoresPropios(grafo: GrafoVehiculo, def: BuscarDef, marcas: Marcas, candidatas: (Candidata | null)[], dePrueba: readonly MotorPropioDePrueba[] | null): Set<Uid> {
  const dichos = new Set<Uid>();
  const decir = (uid: Uid, motivo: string) => {
    const texto = `${nombreParaAviso(grafo, def, uid)}: ${motivo}`;
    marcas.poner(uid, 99, texto);
    candidatas.push({ puntaje: 1, causante: { uid, motivo: texto } });
  };
  for (const p of grafo.piezas) {
    if (!p.motorPropio) continue;
    const m = dePrueba?.find((x) => x.pieza === p.uid);
    const sin = motivoSinFuerza(p);
    const roto = m ? m.roto : p.motorPropioRoto !== undefined;
    if (roto) decir(p.uid, `está roto. ${m?.causa || p.motorPropioRoto?.causa || ''} En el taller, toca «Reparar».`.replace(/ {2,}/g, ' '));
    else if (m?.causa) decir(p.uid, m.causa);
    else if (!m && sin && sin !== MOTIVO_CARGANDO) decir(p.uid, sin);
    else continue;
    dichos.add(p.uid);
  }
  const principal = motorSinRuedas(grafo, def)?.motor;
  for (const s of propiosSinCamino(grafo, def)) if (s.motor !== principal && !dichos.has(s.motor)) decir(s.motor, s.motivo);
  return dichos;
}

/** F19: la transmisión no llega a las ruedas: no pasa nada de lo pedido, y se nombra la pieza y lo que falta. */
function faltaEnTransmision(grafo: GrafoVehiculo, def: BuscarDef, falta: FaltaGiro, marcas: Marcas, candidatas: (Candidata | null)[]): void {
  const motivo = textoDeFalta(grafo, def, falta);
  marcas.poner(falta.pieza, 99, motivo);
  candidatas.push({ puntaje: 1, causante: { uid: falta.pieza, motivo } });
}

/** Un actuador que no levanta su carga: `fuerza-actuador`, con lo que pide la carga y lo que da el actuador. */
function usoDeActuadores(grafo: GrafoVehiculo, def: BuscarDef, actuadores: readonly EstadoActuador[], marcas: Marcas, candidatas: (Candidata | null)[]): void {
  for (const a of actuadores) {
    if (a.esfuerzoPedido === undefined || !(a.esfuerzoMax > 0)) continue;
    const unidad = a.unidad === 'grados' ? 'N·m' : 'N';
    const uso = a.esfuerzoPedido / a.esfuerzoMax;
    const nombre = nombreDe(grafo, def, a.uid);
    const motivo = `${nombre}: necesita ${formato(Math.ceil(a.esfuerzoPedido))} ${unidad} y da ${formato(Math.round(a.esfuerzoMax))} ${unidad}`;
    marcas.poner(a.uid, uso, motivo);
    if (uso > 1) candidatas.push(candidataDeDeficit({ recurso: 'fuerza-actuador', pedido: a.esfuerzoPedido, disponible: a.esfuerzoMax, unidad }, motivo, a.uid));
  }
}

function armar(marcas: Marcas, candidatas: (Candidata | null)[], sinCifra: SinCifra[]): DiagnosticoCalculado {
  return { marcadas: marcas.lista(), causantes: elegirCausantes(candidatas), sinCifra };
}

// — En el taller —

/**
 * Lo que el taller puede decir sin simular (D-35, D-6): con la hoja y el grafo, ¿alcanza el par para la cuesta de referencia de 14°?, ¿aguantan las
 * piezas del camino de fuerza a pleno acelerador?, ¿alcanza la energía?, ¿hay combustible al motor? Marca las piezas y nombra al causante.
 * No puede estimar un actuador (su carga sale de la física): para eso hay que probar.
 */
export function diagnosticarTaller(completo: GrafoVehiculo, def: BuscarDef, hoja: HojaStats, golpes?: ReadonlyMap<Uid, number>): DiagnosticoCalculado {
  const marcas = new Marcas();
  const candidatas: (Candidata | null)[] = [];
  const sinCifra: SinCifra[] = [];
  // El daño se busca en el grafo entero: lo que cuelga de una unión rota está suelto. Lo demás, como la hoja, sin lo suelto (F18, D-165).
  const rotas = unionesRotas(completo, def, golpes, marcas, candidatas);
  const grafo = vehiculoUnido(completo, def);

  // Piezas del camino de fuerza: el par que les toca a pleno acelerador, de arranque (las ruedas aún no giran).
  const plan = planTren(grafo, def);
  const transmisiones = cifrasTransmision(completo, def);
  if (transmisiones.length > 0) plan.motores = plan.motores.filter((m) => !transmisiones.some((t) => t.motor === m.uid));
  if (plan.motores.length > 0) {
    const conComb = motoresConCombustible(grafo, def);
    const acelerador: Record<Uid, number> = {};
    const combustibleMotor: Record<Uid, number> = {};
    for (const m of plan.motores) {
      acelerador[m.uid] = 1;
      combustibleMotor[m.uid] = conComb.has(m.uid) ? 1 : 0;
    }
    const salida = calcularTren(plan, { acelerador, combustible: combustibleMotor });
    usoDePiezas(grafo, def, salida.usoCapacidad, salida.limites.map((l) => ({ uid: l.uid, tipo: 'motor-ahogado' as const, pedidoNm: l.pedidoNm, capacidadNm: l.capacidadNm })), marcas, candidatas);
    combustible(grafo, def, hoja, salida.sinCombustible, marcas, candidatas, sinCifra);
  }
  // F19 (D-180): la transmisión armada: lo que le falta para llegar a las ruedas, o cuánto se le exige a cada pieza en lo peor que le toca.
  const quema = transmisiones.length > 0 ? motoresConCombustible(grafo, def) : null;
  for (const t of transmisiones) {
    // Una unión rota ya quedó dicha arriba, con su cifra.
    if (t.falta && rotas.some((r) => r.pieza === t.falta!.pieza)) continue;
    if (t.falta) faltaEnTransmision(completo, def, t.falta, marcas, candidatas);
    else usoDeTransmision(grafo, def, t.usos, marcas, candidatas);
    if (esMotorDeCilindros(grafo, def, t.motor) && !quema!.has(t.motor)) combustible(grafo, def, hoja, [t.motor], marcas, candidatas, sinCifra);
  }

  const noAndan = motoresPropios(grafo, def, marcas, candidatas, null);
  const propios = grafo.piezas.filter((p) => p.motorPropio && !noAndan.has(p.uid));
  if (propios.length) {
    const conComb = motoresConCombustible(grafo, def);
    combustible(grafo, def, hoja, propios.flatMap((p) => (conComb.has(p.uid) ? [] : [p.uid])), marcas, candidatas, sinCifra);
  }
  if (!motorSinCamino(grafo, def, marcas, candidatas)) parDeCuesta(grafo, def, hoja, CUESTA_REFERENCIA_GRADOS, marcas, candidatas, sinCifra);
  energia(grafo, def, hoja, marcas, candidatas, sinCifra);
  const d = armar(marcas, candidatas, sinCifra);
  return rotas.length > 0 ? { ...d, rotas, pista: PISTA_UNION_ROTA } : d;
}

/**
 * F13 (D-121, BL-VR-19, `Dano.md` DA1): cada unión rota del grafo marca en rojo su pieza suelta y todo lo que cuelga de ella, con la cifra del golpe contra lo
 * que aguanta si se sabe («Brazo: unión rota · golpe 5 200 N > 4 500 N. Lo rojo es una unión rota: no une en la próxima prueba.»). Una unión rota no pasa
 * nada de lo pedido: es causante con todo el puntaje (empata con otra unión rota o un recurso en cero, D-45).
 */
function unionesRotas(grafo: GrafoVehiculo, def: BuscarDef, golpes: ReadonlyMap<Uid, number> | undefined, marcas: Marcas, candidatas: (Candidata | null)[]): UnionRotaDiagnostico[] {
  const rotas = unionesRotasDelGrafo(grafo, def, golpes);
  for (const r of rotas) {
    const nombre = nombreParaAviso(grafo, def, r.pieza);
    // Sin golpe, una pieza de la transmisión se rompió por torsión: los N que aguanta su unión no son la causa. La cifra buena, en N·m, la da su panel.
    const u = grafo.uniones.find((x) => x.uid === r.union)!;
    const porTorsion = r.golpeN === null && [u.a.pieza, u.b.pieza].some((uid) => def(grafo.piezas.find((p) => p.uid === uid)?.tipo ?? '')?.piezaTransmision);
    const cifra = porTorsion ? null : cifraUnionRota(r);
    const uso = r.golpeN !== null && r.capacidadN !== null && r.capacidadN > 0 ? Math.max(1, r.golpeN / r.capacidadN) : 1;
    const motivo = `${nombre}: unión rota${cifra ? ` · ${cifra}` : ''}. ${PISTA_UNION_ROTA}.`;
    marcas.poner(r.pieza, uso, motivo);
    for (const uid of r.cuelga) if (uid !== r.pieza) marcas.poner(uid, uso, `${nombreParaAviso(grafo, def, uid)}: cuelga de la unión rota de ${nombre}. ${PISTA_UNION_ROTA}.`);
    candidatas.push({ puntaje: 1, causante: { uid: r.pieza, motivo } });
  }
  return rotas;
}

// — En una prueba —

/** Lo que `diagnosticarPrueba` recuerda de un vehículo entre un paso y el siguiente: la espera de 1 s del «Falta fuerza» (D-36) y la subida. */
interface MemoriaPrueba {
  detector: DetectorFaltaFuerza;
  ultimoMs: number;
  ultimaAltitudM: number;
  velocidadVerticalMs: number;
}

const memorias = new WeakMap<GrafoVehiculo, MemoriaPrueba>();

/**
 * La memoria de un vehículo en prueba. Se crea con el primer paso y se reinicia cuando el tiempo retrocede (una prueba nueva del mismo vehículo) o
 * cuando la altitud da un salto imposible (el vehículo reapareció): así el cierre solo llama a la función, sin guardar nada.
 */
function memoriaDePrueba(grafo: GrafoVehiculo, def: BuscarDef, hoja: HojaStats, t: Telemetria, tiempoMs: number): MemoriaPrueba {
  let m = memorias.get(grafo);
  const salto = m !== undefined && Math.abs(t.altitudM - m.ultimaAltitudM) > 20;
  if (!m || tiempoMs < m.ultimoMs || salto) {
    m = { detector: new DetectorFaltaFuerza(datosDeCuesta(grafo, def, hoja)), ultimoMs: tiempoMs, ultimaAltitudM: t.altitudM, velocidadVerticalMs: 0 };
    memorias.set(grafo, m);
    return m;
  }
  const dt = (tiempoMs - m.ultimoMs) / 1000;
  // La velocidad vertical se suaviza (la altitud viene del centro de masa y tiembla con la suspensión): sin suavizar, un camión que sube parece quieto.
  if (dt > 0) m.velocidadVerticalMs = 0.8 * m.velocidadVerticalMs + 0.2 * ((t.altitudM - m.ultimaAltitudM) / dt);
  m.ultimoMs = tiempoMs;
  m.ultimaAltitudM = t.altitudM;
  return m;
}

/** Olvida lo que `diagnosticarPrueba` recuerda de un vehículo (al empezar una prueba nueva con el mismo grafo), también si se hundía. */
export function reiniciarDiagnosticoDePrueba(grafo: GrafoVehiculo): void {
  memorias.delete(grafo);
  seHundeDePrueba = null;
  sumergidaDePrueba = 0;
  propiosDePrueba = null;
}

/** F24: un motor propio de la prueba en curso: por qué no anda («» si anda) y si es porque se rompió. */
interface MotorPropioDePrueba {
  pieza: Uid;
  causa: string;
  roto: boolean;
}
let propiosDePrueba: readonly MotorPropioDePrueba[] | null = null;

/** F24: cómo están los motores propios de la prueba en curso (lo llama `src/manejo/prueba.ts`); null al empezar otra. Como `anotarSeHunde`. */
export function anotarMotoresPropios(estados: readonly EstadoMotorPropio[] | null): void {
  propiosDePrueba = estados && estados.map(({ pieza, causa, estado }) => ({ pieza, causa, roto: estado === 'roto' }));
}

// — Se hunde (F13, A3 de la puerta de F13, criterio 13) —

/** Lo que dice «Se hunde» en el diagnóstico: la masa del vehículo y cuántos kg de empuje le faltan (masa − lo que el agua sostiene con todo sumergido). */
export interface SeHundeDiagnostico {
  masaKg: number;
  faltanKg: number;
}

/**
 * Lo que la prueba en curso anotó al hundirse (`anotarSeHunde`, lo llama `src/manejo/prueba.ts` con el aviso `se-hunde`). Una sola prueba corre a la vez; se
 * borra al empezar otra o al reiniciar (`reiniciarDiagnosticoDePrueba`) y al crear la prueba (`anotarSeHunde(null)`).
 */
let seHundeDePrueba: SeHundeDiagnostico | null = null;

/** La prueba en curso se hunde (o, con null, ya no): `diagnosticarPrueba` lo dice con su cifra mientras dure la prueba. */
export function anotarSeHunde(cifra: SeHundeDiagnostico | null): void {
  seHundeDePrueba = cifra && Number.isFinite(cifra.masaKg) && Number.isFinite(cifra.faltanKg) && cifra.masaKg > 0 && cifra.faltanKg > 0 ? { ...cifra } : null;
}

/** Parte del vehículo bajo el agua (0 a 1) desde la que hundirse manda sobre «Falta fuerza»: la misma mitad con la que la física avisa `se-hunde`. */
export const SUMERGIDA_SIN_CUESTA = 0.5;

/** Cuánto del volumen del vehículo está bajo el agua en este paso de la prueba, de 0 a 1 (`anotarSumergida`, lo llama `src/manejo/prueba.ts` en cada paso). */
let sumergidaDePrueba = 0;

/** BL-VR-25: la parte del vehículo bajo el agua en este paso, de 0 a 1. Sin cifra válida, 0 (en seco). */
export function anotarSumergida(fraccion: number): void {
  sumergidaDePrueba = Number.isFinite(fraccion) ? Math.min(1, Math.max(0, fraccion)) : 0;
}

/** La línea del diagnóstico: «Se hunde: masa 16 018 kg contra 1225 kg de empuje; le faltan 14 793 kg» (miles como `enteroN`). Sube con la masa; baja con más volumen o Madera. Pura. */
export function textoSeHundeDiagnostico(c: SeHundeDiagnostico): string {
  const empuje = Math.max(0, c.masaKg - c.faltanKg);
  return `Se hunde: masa ${enteroN(c.masaKg)} kg contra ${enteroN(empuje)} kg de empuje; le faltan ${enteroN(c.faltanKg)} kg`;
}

/**
 * «Se hunde» como causante, sin pieza ni recurso del contrato (no hay recurso «empuje» en `DeficitRecurso`): su puntaje es la fracción de la masa que el agua
 * no sostiene (`faltan ÷ masa`), como `fraccionDeficit` de un recurso. null si no se hunde o sin cifra.
 */
function candidataSeHunde(c: SeHundeDiagnostico | null | undefined): Candidata | null {
  if (!c || !(c.masaKg > 0) || !(c.faltanKg > 0)) return null;
  return { puntaje: Math.min(1, c.faltanKg / c.masaKg), causante: { motivo: textoSeHundeDiagnostico(c) } };
}

export interface EntradaDiagnosticoPrueba {
  grafo: GrafoVehiculo;
  /** F18 (D-165): el vehículo sin lo suelto, como lo ve la prueba (`SesionPrueba.unido`): lo suelto no da ni pide energía. Sin él se calcula aquí. */
  unido?: GrafoVehiculo;
  def: BuscarDef;
  telemetria: Telemetria;
  hoja: HojaStats;
  /** Fracción del eje `acelerar` de la entrada, de −1 a 1. */
  acelerador: number;
  /** Tiempo de la prueba, en ms: sirve para la espera de 1 s del «Falta fuerza» y para saber cuánto sube el vehículo. */
  tiempoMs: number;
  /** F13: se hunde, con su cifra. Sin este campo, lo que anotó la prueba en curso (`anotarSeHunde`); con null, no se hunde. */
  seHunde?: SeHundeDiagnostico | null;
  /** F13: parte del vehículo bajo el agua, de 0 a 1. Sin este campo, la que anotó la prueba en curso (`anotarSumergida`). */
  sumergida?: number;
}

/**
 * El diagnóstico de un paso de la prueba (D-35, D-45): las piezas del camino de fuerza por su uso de capacidad (`Telemetria.usoCapacidad`), los
 * actuadores por lo que pide su carga (`esfuerzoPedido`), los motores sin combustible, la energía por la hoja y «Falta fuerza» (D-36) como el déficit
 * de `par`, con su espera de 1 s a fondo en la cuesta.
 */
export function diagnosticarPrueba(e: EntradaDiagnosticoPrueba): DiagnosticoCalculado {
  const { grafo, def, telemetria: t, hoja } = e;
  // BL-VR-39: en un convoy, `unido` trae también las piezas de los vagones y la hoja es solo la de esta creación: se cuentan las suyas. Los avisos sí nombran las de todos.
  const propias = new Set(grafo.piezas.map((p) => p.uid));
  const unido = e.unido ?? vehiculoUnido(grafo, def);
  const ajenas = unido.piezas.filter((p) => !propias.has(p.uid));
  const todos = ajenas.length ? { ...grafo, piezas: [...grafo.piezas, ...ajenas] } : grafo;
  const marcas = new Marcas();
  const candidatas: (Candidata | null)[] = [];
  const sinCifra: SinCifra[] = [];

  // F19: las piezas de una transmisión armada van aparte, con su cifra; si algo cortó el camino, manda eso.
  const deTransmision = new Set((t.transmisiones ?? []).flatMap((x) => x.usos.map((u) => u.pieza)));
  usoDePiezas(todos, def, (t.usoCapacidad ?? []).filter((u) => !deTransmision.has(u.uid)), t.limites, marcas, candidatas);
  for (const x of t.transmisiones ?? []) {
    // En la prueba el embrague patina en cada arranque: es lo suyo, y no se marca.
    usoDeTransmision(todos, def, x.usos.filter((u) => u.papel !== 'acople'), marcas, candidatas);
    for (const r of x.rotas) {
      const motivo = `${nombreParaAviso(todos, def, r.pieza)} se rompió: le llegaron ${formato(Math.round(r.llega))} ${r.unidad} y aguanta ${formato(Math.round(r.aguanta))} ${r.unidad}`;
      marcas.poner(r.pieza, 99, motivo);
      candidatas.push({ puntaje: 1, causante: { uid: r.pieza, motivo } });
    }
    if (x.falta && !x.rotas.length) faltaEnTransmision(grafo, def, x.falta, marcas, candidatas);
  }
  usoDeActuadores(todos, def, t.actuadores ?? [], marcas, candidatas);
  const noAndan = motoresPropios(todos, def, marcas, candidatas, propiosDePrueba);
  combustible(todos, def, hoja, (t.sinCombustible ?? []).filter((uid) => !noAndan.has(uid)), marcas, candidatas, sinCifra);
  energia({ ...unido, piezas: unido.piezas.filter((p) => propias.has(p.uid)) }, def, hoja, marcas, candidatas, sinCifra);
  soltadas(todos, def, t.soltadas ?? [], marcas, candidatas);
  const hunde = candidataSeHunde(e.seHunde === undefined ? seHundeDePrueba : e.seHunde);
  candidatas.push(hunde);
  // BL-VR-25: hundido, «Falta fuerza» no aplica: su cuenta usa todo el peso sobre las ruedas, sin lo que sostiene el agua, y tapaba «Se hunde» unos 10 s
  // mientras el vehículo bajaba por la rampa del lago. Sin acelerador, el detector tampoco acumula su espera de 1 s bajo el agua.
  const hundido = hunde !== null && (e.sumergida ?? sumergidaDePrueba) > SUMERGIDA_SIN_CUESTA;

  const sinCamino = motorSinCamino(unido, def, marcas, candidatas);
  const m = memoriaDePrueba(grafo, def, hoja, t, e.tiempoMs);
  const aviso = m.detector.leer({ acelerador: hundido ? 0 : e.acelerador, inclinacionGrados: t.inclinacionGrados, velocidadKmh: t.velocidadKmh, velocidadVerticalMs: m.velocidadVerticalMs, ahoraMs: e.tiempoMs, ...(t.tren ? { masaKg: t.tren.masaTotalKg } : {}), ...(t.transmisiones ? { transmisiones: t.transmisiones } : {}) });
  if (aviso && !sinCamino) {
    // BL-T9-CIERRE (respuesta 1a de la revisión de F9): a medio acelerador, con cuánto y si a fondo sube.
    const extra =
      aviso.acelerador === undefined
        ? ''
        : ` con el acelerador al ${Math.round(aviso.acelerador * 100)} %; ${aviso.aFondoSube ? 'a fondo sí sube' : `a fondo tampoco (${formato(Math.round(aviso.disponibleAFondo ?? 0))} N·m)`}`;
    if (aviso.deficit) aplicarPar(aviso.deficit, true, grafo, def, marcas, candidatas, `${extra}${m.detector.datos.porCable ? QUE_HACER_POR_CABLE : ''}`);
    else sinCifra.push({ recurso: 'par', motivo: aviso.motivo ?? 'no se puede calcular el par que pide la cuesta' });
  }
  return armar(marcas, candidatas, sinCifra);
}
