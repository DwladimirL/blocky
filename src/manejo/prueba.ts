// Nodo `manejo-vehiculo`: la sesión de prueba. Arma la física desde una copia del grafo (D-11), traduce
// la entrada en órdenes, reparte energía y avanza la simulación. Al salir se descarta todo: el grafo queda intacto.
import type { EstadoMotorPropio } from '../contratos/motor-propio';
import { anotarMotoresPropios, anotarSeHunde, anotarSumergida } from '../diagnostico/diagnostico';
import { unionesRotasDelGrafo } from '../diagnostico/rotas';
import type { Uid } from '../contratos/comunes';
import type { AccionesEntrada } from '../contratos/entrada';
import type { BalanceCombustible, BalanceEnergia, RepartoEnergia } from '../contratos/energia';
import type { OrdenesPiezas } from '../contratos/ordenes';
import type { AvisoFisica, EstadoFisico, Telemetria } from '../contratos/fisica';
import type { EstadoLogica } from '../contratos/logica';
import type { EscenarioMundo } from '../contratos/mundo';
import type { Cifra } from '../contratos/stats';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import type { SesionClima } from '../contratos/clima';
import type { AvisoVia, ConvoyEnVia, Via } from '../contratos/rieles';
import { ANCHO_VIA_M, erroresConvoy, prepararVia, TOLERANCIA_ANCHO_M } from '../contratos/rieles';
import { armarGrafoConvoy, nombreEnganche } from '../rieles/convoy';
import { masaPiezaKg } from '../fisica/ruedas';
import type { ConfiguracionMotorCilindros } from '../contratos/catalogo';
import { grafoAlDia } from '../motor-propio/puerto';
import { esMotorCilindros, esTanque, litrosIniciales, motoresQueQueman, repartirCombustible } from '../energia/combustible';
import { tanquesCableados } from '../catalogo/motor/armado';
import { cargasIniciales, repartirEnergia } from '../energia/red';
import { datosCohete } from '../fisica/cohete';
import { SimulacionVehiculo } from '../fisica/simulacion';
import { InterpreteLogica } from '../logica/interprete';
import { condicionesEn } from '../mundo/escenarios';
import type { Escena } from '../render/escena';
import type { BuscarDef } from '../vehiculo/geometria';
import { cifrasBancoHUD, cifrasEstimadasHUD, cifrasRelojHUD } from './cifras-hud';
import { cifrasCohete } from '../stats/cohete';
import { MandoActuadores } from './actuadores';
import { MandoMarchas } from './marchas';
import { generarOrdenes } from './ordenes';
import { MandoBanco } from './banco-motor';
import { calcularMotorCilindros } from '../catalogo/motor';
import { configuracionDeMotor } from '../energia/combustible';
import { NOMBRE_DE_PAPEL, papelDeTipo } from '../contratos/motor-chico';
import { cinematicasDeMotores, type CinematicaMotor, type EstadoMotorArmado } from './motor-armado';
import { motoresArmados } from '../vehiculo/reconocer-mecanismos';
import type { DanoDePrueba, ResumenDano } from '../contratos/dano';
import { cerrarResumenDano, EVENTO_DANO_DE_PRUEBA, mostrarResumenDano } from '../ui/resumen-dano';
import type { AvisoBandaF13 } from '../ui/modo-escenario';
import { cifrasEnElAgua, masaVehiculoKg, rpmQueLaMueve } from '../stats/agua';
import { vehiculoUnido } from '../vehiculo/unido';
import { sentidoDeHelice, signoGiroHelice } from '../catalogo/helice';
// D-125 (BL-T14-CARGA): los textos que el arranque lee viven en `textos-prueba.ts` (sin la física); se vuelven a exportar aquí.
import { avisoDeMotores, cifraDeMotores, enteroN, MOTIVO_SIN_CARGA, type AvisoMotor, type FaltaCombustible, type LecturaAgua } from './textos-prueba';
import { GrabadoraPrueba, type Grabacion } from './repeticion/grabadora';
export { enteroN, QUE_MUEVE_PLACA_AGUA, QUE_MUEVE_PLACA_HELICE, textoPlacaAgua, textoPlacaHelicePrueba, type LecturaAgua } from './textos-prueba';

const limitar = (x: number) => Math.max(-1, Math.min(1, x));
const cifraM = (x: number) => x.toFixed(2).replace('.', ',');

/**
 * F9 (BL-T9-VIA): los avisos de la vía (`AvisoVia`) como salen en la interfaz: qué pasó, qué lo provocó y qué hacer, en una o dos frases. Las cifras salen del contrato.
 * `enganche-suelto` es el de respaldo: con el convoy de la prueba sale `textoEngancheSuelto` (nombres y cifras) seguido de `QUE_HACER_ENGANCHE`.
 */
export const TEXTO_AVISO_VIA: Record<AvisoVia, string> = {
  'fin-de-via': 'Fin de la vía: el tren frenó solo antes del final. Acelera hacia el otro lado, o alarga o cierra la vía en el modo Vía.',
  'fuera-de-via': `El tren se salió de la vía: una rueda quedó a más de ${cifraM(TOLERANCIA_ANCHO_M)} m de su riel (curva tomada muy rápido, o ruedas fuera del ancho de ${cifraM(ANCHO_VIA_M)} m). Reinicia y toma las curvas más despacio.`,
  'enganche-suelto': 'Un enganche pasó lo que aguanta y se soltó: los vagones de atrás quedan sueltos y frenan. Arranca y frena más suave, o sube la fuerza del enganche.',
};

/** F9: qué hacer después de que un enganche se suelta (va detrás de `textoEngancheSuelto`, que dice cuál y con qué cifras). */
export const QUE_HACER_ENGANCHE = 'Arranca y frena más suave, o sube la fuerza del enganche.';

const TEXTO_AVISO: Record<AvisoFisica, string> = {
  'reaparicion-explosion': 'La simulación se disparó: el vehículo volvió al inicio.',
  'reaparicion-borde': 'Saliste del mapa: el vehículo volvió al inicio.',
  'paso-lento': '',
  // El límite del tren motriz sale por `telemetria.limites`; el panel lo muestra con su cifra (BL-T3-PANEL), aquí no hay aviso de texto.
  'motor-ahogado': '',
  'rueda-patina': '',
  // F4 (D-39): los avisos de los actuadores llevan el nombre de la pieza y sus cifras: salen de `textoAvisoActuador`, no de esta tabla.
  'actuador-sin-fuerza': '',
  'objetivo-recortado': '',
  'actuador-sin-energia': '',
  // F8 (BL-T8-VIA): la vía. F9 (BL-T9-VIA): cada aviso dice qué pasó, por qué y qué hacer (`TEXTO_AVISO_VIA`).
  ...TEXTO_AVISO_VIA,
  // F13 (BL-T13-CIERRE-A, A8 y A11 de BL-P11): de respaldo; con la cifra sale `textoSeHunde` (masa contra empuje).
  'se-hunde': 'Se hunde: pesa más de lo que el agua puede sostener. Quita peso o suma piezas huecas y livianas (madera, tanques vacíos).',
  'helice-fuera-del-agua': 'La hélice no está en el agua: gira pero no empuja. Bota el barco o baja la hélice bajo la línea del agua.',
  // F13 (BL-T13-CIERRE-B, A9 de BL-P11): de respaldo; con la cifra sale `textoSeSolto` (golpe contra lo que aguanta la unión).
  'se-solto': 'Se soltó una pieza: un golpe pasó lo que aguanta su unión. Hazla más fuerte: una sección común más grande o un material más fuerte.',
};

/** F13 (A9 de BL-P11): qué hacer después de que una pieza se suelta por un golpe. */
export const QUE_HACER_SE_SOLTO = 'Hazla más fuerte: una sección común más grande o un material más fuerte.';

/**
 * F13 (A9 de BL-P11, `AvisosInteraccion.md`): el aviso «Se soltó» con su cifra: «Se soltó el Brazo: golpe de 5 200 N. La unión aguanta 4 500 N y el golpe la pasó
 * un 16 %.» y qué hacer. `nombre`: el de la pieza golpeada. Pura.
 */
export function textoSeSolto(nombre: string, fuerzaN: number, capacidadN: number): string {
  const pasa = pasoDelGolpePct(fuerzaN, capacidadN);
  if (pasa === null) return TEXTO_AVISO['se-solto'];
  return `Se soltó ${nombre}: golpe de ${enteroN(fuerzaN)} N. Su unión aguanta ${enteroN(capacidadN)} N y el golpe la pasó un ${pasa} %. ${QUE_HACER_SE_SOLTO}`;
}

/**
 * F13 (A8 de BL-P11, `Agua.md` W6): el aviso «Se hunde» con su cifra: cuántos kg le faltan de empuje (masa del vehículo − lo que el agua sostiene con todo sumergido).
 */
export function textoSeHunde(faltanKg: number | null): string {
  if (faltanKg === null || !Number.isFinite(faltanKg) || faltanKg <= 0) return TEXTO_AVISO['se-hunde'];
  return `Se hunde: le faltan ${enteroN(faltanKg)} kg de empuje. Quita peso o suma piezas huecas y livianas (madera, tanques vacíos).`;
}

/** BL-T13-ARREGLOS: cuánto pasó un golpe lo que aguanta su unión, en % entero («la pasó un 16 %»): (golpe ÷ capacidad − 1) × 100. null sin cifras. Pura. */
export function pasoDelGolpePct(fuerzaN: number, capacidadN: number): number | null {
  if (!(fuerzaN > 0) || !(capacidadN > 0)) return null;
  return Math.max(0, Math.round((fuerzaN / capacidadN - 1) * 100));
}

/** Qué hacer tras A9, como en la banda (`AvisosInteraccion.md`). BL-VR-19: con «Reparar» en el taller, vuelve a decir «Repárala». */
export const QUE_HACER_A9 = 'Al volver, la unión queda rota en rojo. Repárala, o hazla más fuerte: una sección común más grande o un material más fuerte.';

/**
 * BL-VR-19 (A10 de `AvisosInteraccion.md`, `Dano.md` DA8): la banda `warn` al empezar una prueba con una unión rota sin reparar: «Brazo va suelto: su unión
 * está rota.» `nombre`: el de la pieza del lado suelto. El `data-tipo` es `union-rota`. Pura.
 */
export function avisoUnionRota(union: Uid, nombre: string): AvisoBandaF13 {
  // `union-rota` todavía no está en `AvisoBandaF13['tipo']` (src/ui/modo-escenario.ts, pedido en la entrega): la banda lo pinta igual, por su `data-tipo`.
  return {
    tipo: 'union-rota' as AvisoBandaF13['tipo'],
    tono: 'warn',
    clave: `union-rota:${union}`,
    id: union,
    titulo: `${nombre} va suelto: su unión está rota.`,
    cifra: 'Se rompió en la prueba anterior y aún no la reparas.',
    queHacer: 'Vuelve al taller y toca «Reparar» en la placa del daño, o elige la pieza y toca «Reparar» en la barra.',
  };
}

/**
 * BL-T13-ARREGLOS (BL-F13-VIVO 2, A8): la banda «Se hunde» (`worse`), con cuántos kg le faltan y la masa contra el empuje. `masaKg`: la del vehículo. Pura.
 */
export function avisoSeHunde(faltanKg: number | null, masaKg: number): AvisoBandaF13 {
  const conCifra = faltanKg !== null && Number.isFinite(faltanKg) && faltanKg > 0;
  const empuje = conCifra ? Math.max(0, masaKg - faltanKg) : null;
  return {
    tipo: 'se-hunde',
    tono: 'worse',
    clave: 'se-hunde',
    titulo: conCifra ? `Se hunde: le faltan ${enteroN(faltanKg)} kg de empuje.` : 'Se hunde: pesa más de lo que el agua puede sostener.',
    cifra: empuje !== null && masaKg > 0 ? `Masa ${enteroN(masaKg)} kg contra empuje ${enteroN(empuje)} kg: el agua lo cubre entero.` : 'El agua lo cubre entero.',
    queHacer: `${conCifra ? `Quita ${enteroN(faltanKg)} kg` : 'Quita peso'} o suma volumen (un casco más grande o de Madera). En el taller, «En el agua» lo estima antes de probar.`,
  };
}

/**
 * BL-T13-ARREGLOS (BL-F13-VIVO 2 y 3, A9): la banda «Se soltó» (`worse`), con el nombre de la pieza, el golpe y lo que aguanta su unión, en la misma forma
 * que el diagnóstico (`textoSeSolto`: espacio de miles, «la pasó un N %»). Una vez por pieza y por prueba. Pura.
 */
export function avisoSeSolto(uid: Uid, nombre: string, fuerzaN: number, capacidadN: number): AvisoBandaF13 {
  const pct = pasoDelGolpePct(fuerzaN, capacidadN);
  return {
    tipo: 'se-solto',
    tono: 'worse',
    clave: `se-solto:${uid}`,
    id: uid,
    titulo: fuerzaN > 0 ? `Se soltó ${nombre}: golpe de ${enteroN(fuerzaN)} N.` : `Se soltó ${nombre}.`,
    cifra: pct !== null ? `Su unión aguanta ${enteroN(capacidadN)} N y el golpe la pasó un ${pct} %.` : 'Un golpe pasó lo que aguanta su unión.',
    queHacer: QUE_HACER_A9,
  };
}

/** BL-T13-ARREGLOS (A11): la banda «La hélice no empuja: está fuera del agua» (`warn`), con «Empuje 0 N». Pura. */
export function avisoHeliceFuera(): AvisoBandaF13 {
  return {
    tipo: 'helice-fuera-del-agua',
    tono: 'warn',
    clave: 'helice-fuera-del-agua',
    titulo: 'La hélice no empuja: está fuera del agua.',
    cifra: 'Empuje 0 N. La hélice solo empuja bajo el agua.',
    queHacer: 'Bótala en el Lago o el Mar, o bájala para que quede bajo la línea de flotación.',
  };
}

/**
 * BL-T13-REPARAR (BL-F13-VIVO pasada 2): ¿alguna hélice empuja de nuevo? Empuje distinto de 0 N y sin motivo (está bajo el agua). Con esto se quita A11
 * «La hélice no empuja: está fuera del agua», que si no seguía a la vista con el barco a flote y la hélice empujando ~975 N. Pura.
 */
export function heliceEmpujaDeNuevo(estados: readonly { empujeN: number; motivo?: string }[]): boolean {
  return estados.some((h) => h.empujeN !== 0 && !h.motivo);
}

/** BL-T13-ARREGLOS (A12, nuevo): la banda «La hélice no gira: ningún motor la mueve» (`warn`), con «Empuje 0 N». Pura. */
export function avisoHeliceSinMotor(uid: Uid): AvisoBandaF13 {
  return {
    tipo: 'helice-sin-motor',
    tono: 'warn',
    clave: `helice-sin-motor:${uid}`,
    id: uid,
    titulo: 'La hélice no gira: ningún motor la mueve.',
    cifra: 'Empuje 0 N. Gira con el motor, como una rueda.',
    queHacer: 'Conéctala al Motor eléctrico con «Unir al motor» de Ajustar · Hélice, o con Conectar.',
  };
}

/** BL-T13-ARREGLOS (A12): las hélices del grafo que ningún motor mueve (por sus uniones, como «Empuje en el agua» del taller). Pura. */
export function helicesSinMotor(grafo: GrafoVehiculo, def: BuscarDef): Uid[] {
  return grafo.piezas.filter((p) => !!(p.helice ?? def(p.tipo)?.helice) && rpmQueLaMueve(grafo, def, p.uid) === null).map((p) => p.uid);
}


/** La escora de un giro (cuaternión x, y, z, w), en grados: cuánto se ladea el eje X del vehículo (izquierda) fuera del plano horizontal. Pura. */
export function escoraDeGiro(q: { x: number; y: number; z: number; w: number }): number {
  // Componente Y del eje X local girado: 2 (xy + wz).
  const y = 2 * (q.x * q.y + q.w * q.z);
  return (Math.asin(Math.min(1, Math.abs(y))) * 180) / Math.PI;
}

/** BL-T13-ARREGLOS: cuánto sube y baja una serie de alturas (máximo − mínimo), en m; null con menos de 2 muestras. Pura. */
export function subeYBaja(alturas: readonly number[]): number | null {
  if (alturas.length < 2) return null;
  return Math.max(...alturas) - Math.min(...alturas);
}

/** Cuántas muestras de altura guarda la placa del Mar: 8 s a 10 por segundo. */
export const MUESTRAS_SUBE_BAJA = 80;

/** F8: el aviso cuando el tren se detiene antes de un tramo que no guía (por un fallo: no conecta, curva muy cerrada, pendiente excesiva). */
export const TEXTO_TRAMO_SIN_GUIA = 'El tramo siguiente no guía: el tren se detuvo antes. Toca el tramo marcado en el modo Vía para ver su motivo y arreglarlo.';

/** F8 (BL-T8-ENGANCHE): el aviso de un enganche que se soltó, con sus nombres y sus cifras (BL-P6 `TrenEnVia.md`: «El enganche Locomotora → Vagón se soltó: 5 400 de 5 000 N.»). */
export function textoEngancheSuelto(nombre: string, fuerzaN: number, fuerzaMaxN: number): string {
  const n = (x: number) => Math.round(Math.abs(x)).toLocaleString('es-ES', { useGrouping: true });
  const como = fuerzaN < 0 ? 'empujando' : 'tirando';
  return `El enganche ${nombre} se soltó ${como}: ${n(fuerzaN)} de ${n(fuerzaMaxN)} N. Los de atrás quedan sueltos; se vuelve a enganchar al tocarse.`;
}

/** F8: una creación del convoy de la prueba, para la pantalla (la placa del tren y el nombre de cada enganche). */
export interface CreacionConvoyPrueba {
  id: string;
  nombre: string;
  masaKg: number;
}

/** F8: el convoy de la prueba armado (PA-18): sus creaciones y sus enganches, con el nombre de cada uno («Locomotora → Vagón»). */
export interface ConvoyPrueba {
  creaciones: CreacionConvoyPrueba[];
  enganches: { id: string; nombre: string; fuerzaMaxN: number }[];
}

export class SesionPrueba {
  readonly sim: SimulacionVehiculo;
  private carga: Record<Uid, number>;
  private paso = 0;
  private acciones: AccionesEntrada | null = null;
  /** F7: estado físico, reparto y órdenes del último paso; null antes del primero. Las capas de análisis los leen. */
  estadoFisico: EstadoFisico | null = null;
  reparto: RepartoEnergia | null = null;
  ordenes: OrdenesPiezas | null = null;
  telemetria: Telemetria = { velocidadKmh: 0, altitudM: 0, aceleracionG: 0, inclinacionGrados: 0, tiempoPasoMs: 0 };
  balance: BalanceEnergia;
  /** Combustible de cada tanque (D-32), en L, y su balance: el panel y el HUD lo leen. */
  private litros: Record<Uid, number>;
  balanceCombustible: BalanceCombustible;
  /**
   * true si el vehículo tiene un motor de cilindros: el HUD suma el combustible. Uno armado a mano cuenta igual (D-154), salvo en el banco: ahí la mesa mide su mecanismo
   * y su lectura no cambia.
   */
  readonly conMotorCilindros: boolean;
  /** Los uid de los motores que queman combustible, de catálogo y armados (`motoresQueQueman`): los que piden al tanque en cada paso, también en el banco. */
  private readonly queman: Uid[];
  private primerCuadro = true;
  /** BL-T13-REPARAR: A11 «La hélice no empuja» está en la banda (para quitarlo cuando vuelve a empujar). */
  private heliceFueraEnBanda = false;
  /** F13: el ángulo dibujado de cada Hélice, en radianes (se integra con las rpm de la física en cada cuadro). */
  private readonly giroHelices = new Map<Uid, number>();
  /** F19 (D-179): el modo y la marcha que se pide a cada transmisión armada. */
  readonly marchas: MandoMarchas;
  /** Los botones de grupo 1 a 9 y el estado de cada actuador (D-39): vive en la sesión, nunca en el grafo (D-11). */
  private readonly actuadores = new MandoActuadores();
  /**
   * La lógica del jugador corriendo (D-38), o null si el vehículo no tiene (o la tiene vacía). Vive en la sesión de prueba: el modo, las teclas alternadas y los temporizadores nunca
   * se escriben en el grafo (D-11).
   */
  readonly logica: InterpreteLogica | null;
  /** Distancia de frenado y radio de giro del grafo probado: no cambian mientras se maneja, se calculan una vez. */
  private readonly cifrasEstimadas: Cifra[];
  /** true si el vehículo tiene propulsor: el HUD muestra altitud y las cifras del cohete en vez de las del carro. */
  readonly esCohete: boolean;
  /**
   * F6 (BL-T6-BANCO): el mando del banco para el motor de cilindros anclado solo (vista por dentro, pausa, freno del dinamómetro). Null fuera del banco o sin ese motor.
   * Vive en la sesión: nada se escribe en el grafo (D-11).
   */
  readonly banco: MandoBanco | null = null;
  /** F6: los motores de cilindros del banco que se dibujan en corte, con su configuración. */
  private readonly cortes: { uid: Uid; config: ConfiguracionMotorCilindros; detonacion: 'ninguna' | 'leve' | 'fuerte' }[] = [];
  /** F17: la configuración del motor medido del banco, de catálogo o armado a mano. */
  private configBanco: ConfiguracionMotorCilindros | null = null;
  /** F17 (D-150): los motores armados a mano que se mueven por fórmula (su primer cilindro). */
  private readonly armados: readonly Uid[];
  /** F17: el grafo sin los motores que se pararon porque se soltó una pieza: esos ya no gastan combustible. */
  private grafoCombustible: GrafoVehiculo;
  /** F18 (D-165): el vehículo sin lo suelto (el mismo grafo si todo está unido): lo suelto cae y se empuja, pero no recibe ni da energía. */
  readonly unido: GrafoVehiculo;
  private readonly sueltas: ReadonlySet<Uid>;
  /** F17: con qué se mide cada motor armado (sus partes y sus bloques), para saber cuál perdió una pieza. */
  private readonly cinematicas: readonly CinematicaMotor[];
  /** F17: los motores armados sin tanque cableado, y por qué. */
  private readonly sinTanque = new Map<Uid, FaltaCombustible>();
  /** F17 (R5): la pieza que paró un motor armado, con su artículo; null si ninguno se paró. */
  private sueltaDelMotor: string | null = null;
  private sueltasDelMotor: ReadonlySet<Uid> = new Set();
  /** F15 (D-129): graba los últimos 10 s de la prueba para la repetición. */
  readonly grabadora: GrabadoraPrueba;
  /** Punto más alto del centro de masa en esta prueba, en m (medido, no estimado). */
  altitudMaxM = 0;
  /** F8 (BL-T8-ENGANCHE): el convoy armado de esta prueba (null sin convoy o si tenía errores). */
  readonly convoy: ConvoyPrueba | null = null;
  /** F8: por qué no se armó el convoy del escenario (vacío si se armó o si no había): la prueba sigue con la creación sola. */
  readonly erroresConvoy: string[] = [];

  constructor(
    private readonly grafo: GrafoVehiculo,
    private readonly def: BuscarDef,
    private readonly escenario: EscenarioMundo,
    private readonly escena: Escena,
    private readonly avisar: (texto: string) => void,
    /**
     * BL-MEC: `mecanismosEnVivo` (solo para pruebas: su ajuste se quitó en F19) simula los mecanismos armados también fuera del banco.
     * F8 (BL-T8-VIA): `via`, la vía del jugador (la del almacén de vías, aparte de los planos): se copia a `EscenarioMundo.via` de esta prueba y el tren empieza sobre ella.
     */
    private readonly opciones: {
      mecanismosEnVivo?: boolean;
      via?: Via;
      planos?: (id: string) => GrafoVehiculo | null;
      /** F12 (D-108): contacto por material, cintas y objetos en la física. */
      f12?: boolean;
      /** F13 (BL-T13-CIERRE-A): agua, clima y hélice en la física, con el clima y el oleaje de la sesión (D-120). */
      f13?: boolean;
      clima?: SesionClima;
      /**
       * BL-T13-ARREGLOS (BL-F13-VIVO 2): con `f13`, los avisos A8, A9 y A11 van a la banda de avisos bajo el HUD (`BandaAvisos12`), no al aviso pasajero.
       * Sin ella (pruebas en Node), salen como texto por `avisar`, como antes.
       */
      avisarBanda?: (a: AvisoBandaF13) => void;
      /** BL-T13-REPARAR (BL-F13-VIVO pasada 2): quita de la banda un aviso que ya no vale (A11 cuando la hélice vuelve a empujar). */
      retirarBanda?: (clave: string) => void;
      /** BL-T13-ARREGLOS (BL-F13-VIVO 7): con `f13`, la lectura del agua para la placa de la prueba, cada 100 ms del dibujo. */
      alLeerAgua?: (l: LecturaAgua | null) => void;
    } = {},
  ) {
    // F24 (D-204): los motores propios entran limpios y con lo que miden y pesan ahora.
    this.grafo = structuredClone(grafoAlDia(grafo));
    // A3 de BL-T13-BANDERA: lo que se hundía en la prueba anterior no sigue en el diagnóstico de esta.
    anotarSeHunde(null);
    anotarSumergida(0);
    anotarMotoresPropios(null);
    // F13: el resumen del daño de la prueba anterior se va al empezar otra.
    if (typeof document !== 'undefined') cerrarResumenDano();
    // La vía es una copia: probar no cambia la vía guardada, como no cambia el grafo (D-11).
    if (opciones.via) this.escenario = { ...escenario, via: structuredClone(opciones.via) };
    // F8 (BL-T8-ENGANCHE, PA-18): con un convoy, la prueba arma un solo grafo copia con todas sus creaciones (la del taller y las de sus planos, con el uid de cada
    // pieza con el prefijo de su creación) y la física engancha unas con otras. Ningún plano cambia (D-11). Si el convoy tiene errores, se prueba la creación sola.
    let creacionDe: ReadonlyMap<Uid, string> | undefined;
    const convoy = this.escenario.convoy;
    if (convoy && this.escenario.via) {
      const plano = opciones.planos ?? (() => null);
      const errores = erroresConvoy(prepararVia(this.escenario.via), convoy, (id) => plano(id) !== null);
      if (errores.length === 0) {
        const armado = armarGrafoConvoy(convoy, grafo, plano);
        this.grafo = grafoAlDia(armado.grafo);
        creacionDe = armado.creacionDe;
        this.convoy = this.infoConvoy(convoy, armado.piezasDe, grafo, plano);
      } else {
        this.erroresConvoy = errores;
        const { convoy: _sinConvoy, ...resto } = this.escenario;
        void _sinConvoy;
        this.escenario = resto;
      }
    }
    escenario = this.escenario;
    this.unido = escenario.banco ? this.grafo : vehiculoUnido(this.grafo, def, creacionDe);
    const dentro = new Set(this.unido.piezas.map((p) => p.uid));
    this.sueltas = new Set(this.grafo.piezas.filter((p) => !dentro.has(p.uid)).map((p) => p.uid));
    this.sim = new SimulacionVehiculo(this.grafo, def, escenario, { ...opciones, ...(creacionDe ? { creacionDe } : {}) });
    this.marchas = new MandoMarchas(this.grafo, this.unido, def, (m, motor) => this.sim.fijarMarcha(m, motor));
    this.logica = this.grafo.logica && this.grafo.logica.bloques.length > 0 ? new InterpreteLogica(this.grafo.logica, this.grafo, def) : null;
    this.esCohete = datosCohete(this.unido, def) !== null;
    this.cifrasEstimadas = this.esCohete ? this.cifrasDelCohete() : cifrasEstimadasHUD(this.grafo, def);
    this.carga = cargasIniciales(this.unido, def);
    const total = Object.values(this.carga).reduce((s, x) => s + x, 0);
    this.balance = { produccionW: 0, consumoW: 0, faltanteW: 0, cargaWh: { ...this.carga }, cargaTotalWh: total, capacidadTotalWh: total };
    this.litros = litrosIniciales(this.unido, def);
    const litrosTotal = Object.values(this.litros).reduce((s, x) => s + x, 0);
    this.balanceCombustible = { consumoLh: 0, faltanteLh: 0, litros: { ...this.litros }, litrosTotal, capacidadTotalL: litrosTotal, sinCombustible: [] };
    this.grafoCombustible = this.unido;
    this.armados = [...this.sim.uidsArmados];
    this.cinematicas = this.sim.motoresArmados().length > 0 ? cinematicasDeMotores(this.grafo, def) : [];
    const hayTanque = this.grafo.piezas.some((p) => esTanque(p.tipo, def));
    for (const c of this.cinematicas) {
      if (!c.bloques.some((uid) => tanquesCableados(this.grafo, (tipo) => esTanque(tipo, def), uid).length > 0)) this.sinTanque.set(c.uid, hayTanque ? 'sin-cable' : 'sin-tanque');
    }
    this.queman = motoresQueQueman(this.unido, def).map((m) => m.uid);
    this.conMotorCilindros = escenario.banco ? this.grafo.piezas.some((p) => esMotorCilindros(p.tipo, def) || p.motorPropio !== undefined) : this.queman.length > 0;
    if (escenario.banco) {
      const deArmado = new Map(motoresArmados(this.grafo, def).map((m) => [m.cilindros[0]!.cilindro, m.configuracion]));
      for (const m of this.sim.motoresBanco()) {
        const p = this.grafo.piezas.find((x) => x.uid === m.uid);
        if (!p) continue;
        // F17: uno armado a mano se ve por sus propias piezas, que se mueven: no lleva el motor en corte dentro.
        const armado = deArmado.get(p.uid);
        if (armado) {
          if (p.uid === this.sim.uidDinamometro) {
            this.banco = new MandoBanco(p.uid, calcularMotorCilindros(armado));
            this.configBanco = armado;
          }
          continue;
        }
        const config = configuracionDeMotor(p.tipo, def, undefined, p.uid, this.grafo);
        const r = calcularMotorCilindros(config);
        this.cortes.push({ uid: p.uid, config, detonacion: r.detonacion?.nivel ?? 'ninguna' });
        if (p.uid === this.sim.uidDinamometro) {
          this.banco = new MandoBanco(p.uid, r);
          this.configBanco = config;
        }
      }
    }
    // F17: en el banco, los motores armados se ven siempre en corte.
    escena.motoresEnCorte = !!escenario.banco;
    escena.entrarManejo(this.grafo, def, (uid) => this.sim.cuerpoDe(uid));
    this.armarCortes();
    this.grabadora = new GrabadoraPrueba(this.sim, {
      grafo: this.grafo,
      def,
      escenario,
      motores: this.cortes.map((c) => ({ ...c, seccion: 'todo' as const, cilindro: 0 })),
      ...(opciones.clima ? { clima: opciones.clima } : {}),
    });
    // F15: para medir lo que cuesta grabar (`tests/unit/repeticion/medir-fps.cjs`) y las e2e de la repetición.
    if (typeof window !== 'undefined') (window as unknown as { __blockyRepeticion?: object }).__blockyRepeticion = { grabadora: this.grabadora };
    // F17: para la e2e del motor por dentro (`tests/e2e/motor-dentro.cjs`): vaciar los tanques sin esperar a gastarlos y leer los motores.
    if (typeof window !== 'undefined') {
      (window as unknown as { __blockyMotor?: object }).__blockyMotor = {
        ...(window as unknown as { __blockyMotor?: object }).__blockyMotor,
        vaciar: () => {
          for (const uid of Object.keys(this.litros)) this.litros[uid] = 0;
        },
        motores: () => this.sim.motoresArmados(),
      };
    }
    // F13: para las e2e del daño (`tests/e2e/f13-dano.cjs`), leer el daño y poner un muro delante sin depender del dibujo. Solo con `?f13`.
    if (opciones.f13 && typeof window !== 'undefined') {
      (window as unknown as { __blockyDano?: object }).__blockyDano = {
        muro: (zAdelanteM: number) => {
          const c = this.sim.poseInterpolada(this.sim.idChasis, 1)?.posicion;
          if (c) this.sim.agregarMuroDePrueba([c.x, 1.5, c.z + zAdelanteM], [12, 3, 1]);
        },
        velocidad: (ms: number) => this.sim.fijarVelocidad([0, 0, ms]),
        cortes: () => this.sim.cortesDeLaPrueba.length,
        resumen: () => this.sim.resumenDano(),
        abolladas: () => this.escena.cantidadAbolladas ?? 0,
        giro: (uid: Uid) => this.escena.giroHelice?.(uid) ?? null,
        golpe: (uid: Uid) => this.sim.golpearEnPrueba(uid),
        rpm: (uid: Uid) => this.sim.estadosHelices().find((h) => h.uid === uid)?.rpm ?? null,
      };
    }
  }

  /** F6: el motor en corte de cada motor de cilindros del banco (se rearma al reaparecer, cuando la escena rehace las mallas). */
  private armarCortes(): void {
    if (this.armados.length > 0) this.escena.mostrarMotoresArmados?.(this.armados);
    // Sin motor en el banco no hay nada que dibujar (y una escena sin pantalla, la del servidor MCP, no tiene estos métodos).
    if (this.cortes.length === 0) return;
    for (const c of this.cortes) this.escena.mostrarMotorCorte?.(c.uid, c.config);
    this.escena.marcarDetonacion?.(new Map(this.cortes.filter((c) => c.detonacion !== 'ninguna').map((c) => [c.uid, c.detonacion as 'leve' | 'fuerte'])));
  }

  /** F6: empieza un barrido del dinamómetro desde cero (olvida la curva medida antes). */
  barrer(): void {
    if (!this.banco) return;
    this.sim.reiniciarDinamometro();
    this.banco.fijarFreno('barrido');
  }

  fijarAcciones(a: AccionesEntrada): void {
    this.acciones = a;
    this.actuadores.procesar(a, this.grafo, this.def);
    this.banco?.procesar(a);
    this.logica?.fijarAcciones(a);
    if (a.pulsados.reiniciar) {
      this.actuadores.reiniciar();
      this.logica?.reiniciar();
      this.estadoLogica = null;
      this.sim.reaparecer();
      this.marchas.reiniciar();
      // Un cohete vuelve con las baterías llenas: sin esto, tras un lanzamiento no habría con qué volver a intentarlo.
      if (this.esCohete) this.carga = cargasIniciales(this.unido, this.def);
      // Un vehículo de combustible vuelve con los tanques llenos: sin esto, quedarse sin gasolina no tendría salida.
      this.litros = litrosIniciales(this.unido, this.def);
      this.grafoCombustible = this.unido;
      this.sueltaDelMotor = null;
      this.sueltasDelMotor = new Set();
      this.altitudMaxM = 0;
      this.pasosDesdeInicio = 0;
      this.escena.entrarManejo(this.grafo, this.def, (uid) => this.sim.cuerpoDe(uid));
      this.armarCortes();
      this.primerCuadro = true;
      this.grabadora.paso(this.telemetria, { reaparecio: true });
    }
  }

  avanzar(dt: number): void {
    if (!this.acciones) return;
    this.pasosDesdeInicio++;
    this.pasoS = dt;
    const directas = generarOrdenes(this.acciones, this.grafo, this.def, this.paso++, this.actuadores);
    // Las salidas activas de la lógica mandan sobre las acciones directas de la misma pieza (D-38); apagadas, la pieza vuelve a lo que haga el jugador.
    let ordenes = directas;
    if (this.logica) {
      const r = this.logica.avanzar(this.telemetria, directas.ordenes, dt);
      this.estadoLogica = r.estado;
      ordenes = { paso: directas.paso, ordenes: r.ordenes, demandaTotalW: r.ordenes.reduce((suma, o) => suma + o.demandaW, 0) };
    }
    // F6: el freno del dinamómetro (a mano o barrido) y, en el barrido, el acelerador a fondo del motor medido.
    if (this.banco) {
      const consumo = this.def(this.grafo.piezas.find((p) => p.uid === this.banco!.uid)?.tipo ?? '')?.energia.consumoW ?? 0;
      ordenes = this.banco.ordenes(ordenes, this.telemetria, dt, consumo);
    }
    if (this.marchas.hay) ordenes = this.manejarMarchas(ordenes, dt);
    if (this.sueltas.size > 0) ordenes = { ...ordenes, ordenes: ordenes.ordenes.filter((o) => !this.sueltas.has(o.pieza)) };
    const r = repartirEnergia(this.unido, this.def, ordenes, this.carga, dt);
    for (const uid of this.sueltas) r.reparto.fracciones[uid] = 0;
    this.carga = r.cargaWh;
    this.balance = r.balance;
    // Combustible (D-32, D-154): cada motor de cilindros, de catálogo o armado a mano, pide según su acelerador; sin combustible recibe 0 y se detiene.
    const cargas: Record<Uid, number> = {};
    for (const uid of this.queman) cargas[uid] = Math.min(1, Math.abs(ordenes.ordenes.find((o) => o.pieza === uid && o.tipo === 'acelerar')?.intensidad ?? 0));
    const comb = this.queman.length > 0 ? repartirCombustible(this.grafoCombustible, this.def, this.litros, dt, { cargas, gastosLh: this.sim.gastosPropiosLh }) : null;
    if (comb) {
      this.litros = comb.litros;
      this.balanceCombustible = comb.balance;
    }
    const reparto = comb ? { ...r.reparto, fraccionesCombustible: comb.fracciones } : r.reparto;
    this.sim.nitroso = this.acciones.botones.nitroso;
    const res = this.sim.avanzar(ordenes, reparto);
    // F13 (BL-T13-CIERRE-B, D-116): lo que se soltó cuelga de su propio cuerpo; lo abollado se redibuja hundido (solo el dibujo, D-11).
    if (this.sim.cortesDelPaso.length > 0) {
      this.grafoCombustible = this.sinMotoresRotos();
      // Lo que se suelta de un motor armado queda en el ángulo que tenía al soltarse.
      for (const uid of this.armados) this.escena.moverMotorArmado?.(uid, this.sim.anguloArmado(uid, 1));
    }
    for (const c of this.sim.cortesDelPaso) for (const uid of c.cuelga) this.escena.moverPiezaACuerpo?.(uid, this.sim.cuerpoDe(uid));
    if (this.sim.cortesDelPaso.length > 0) this.marcarSueltasDelMotor();
    for (const g of this.sim.golpesDelPaso) {
      const e = this.sim.estadoDanoDe(g.pieza);
      if (e && e.abolladura > 0 && e.punto) this.escena.abollarPieza?.(g.pieza, e.abolladura, e.punto);
    }
    // F7 (capas de aire y flujo): el último paso, solo para leer (D-11).
    this.estadoFisico = res.estado;
    this.reparto = reparto;
    this.ordenes = ordenes;
    this.telemetria = res.telemetria;
    this.telemetria.energiaFraccion = this.energiaFraccion();
    this.actuadores.registrarEstado(res.telemetria.actuadores);
    // Los avisos de los actuadores ya no salen como aviso emergente (BL-T4-INTERFAZ): el HUD de mecanismos y la banda del diagnóstico los dicen, con su cifra, una sola vez.
    this.altitudMaxM = Math.max(this.altitudMaxM, res.telemetria.altitudM);
    const banda = this.opciones.f13 ? this.opciones.avisarBanda : undefined;
    // BL-T13-REPARAR (BL-F13-VIVO pasada 2): A11 se va de la banda cuando la hélice vuelve a empujar.
    if (this.heliceFueraEnBanda && heliceEmpujaDeNuevo(this.sim.estadosHelices())) {
      this.heliceFueraEnBanda = false;
      this.opciones.retirarBanda?.(avisoHeliceFuera().clave);
    }
    // BL-VR-25: con el vehículo hundido, el diagnóstico no lo tapa con «Falta fuerza».
    anotarSumergida(this.sim.fraccionSumergida);
    for (const a of res.avisos) {
      // F8: si el tren paró antes de un tramo con fallo, el aviso lo dice (BL-P6 `TrenEnVia.md`).
      if (a === 'fin-de-via' && this.sim.motivoFin === 'tramo-sin-guia') this.avisar(TEXTO_TRAMO_SIN_GUIA);
      else if (a === 'enganche-suelto' && this.convoy && this.sim.enganchesSoltados.length > 0) {
        for (const g of this.sim.enganchesSoltados) this.avisar(`${textoEngancheSuelto(this.convoy.enganches.find((x) => x.id === g.id)?.nombre ?? g.id, g.fuerzaN, g.fuerzaMaxN)} ${QUE_HACER_ENGANCHE}`);
      } else if (a === 'se-hunde') {
        // A3 de BL-T13-BANDERA (criterio 13 de F13): el diagnóstico también lo dice, con masa contra empuje.
        const faltan = this.sim.faltaEmpujeKg;
        anotarSeHunde(faltan === null ? null : { masaKg: masaVehiculoKg(this.unido, this.def), faltanKg: faltan });
        if (banda) banda(avisoSeHunde(this.sim.faltaEmpujeKg, masaVehiculoKg(this.unido, this.def)));
        else this.avisar(textoSeHunde(this.sim.faltaEmpujeKg));
      } else if (a === 'se-solto' && this.sim.cortesDelPaso.length > 0) {
        for (const c of this.sim.cortesDelPaso) {
          // F17 (R5): lo que paró a un motor armado lo dice su propio aviso; dos bandas dirían lo mismo y taparían el motor.
          if (this.sueltasDelMotor.has(c.pieza)) continue;
          if (banda) banda(avisoSeSolto(c.pieza, this.nombrePieza(c.pieza), c.fuerzaN, c.capacidadN));
          else this.avisar(textoSeSolto(this.nombrePieza(c.pieza), c.fuerzaN, c.capacidadN));
        }
      } else if (a === 'helice-fuera-del-agua' && banda) {
        banda(avisoHeliceFuera());
        this.heliceFueraEnBanda = true;
      }
      else if (TEXTO_AVISO[a]) this.avisar(TEXTO_AVISO[a]);
      if (a === 'reaparicion-explosion' || a === 'reaparicion-borde') {
        this.marchas.reiniciar();
        this.grafoCombustible = this.unido;
        this.sueltaDelMotor = null;
        this.sueltasDelMotor = new Set();
        this.escena.entrarManejo(this.grafo, this.def, (uid) => this.sim.cuerpoDe(uid));
        this.armarCortes();
        this.primerCuadro = true;
      }
    }
    this.grabadora.paso(res.telemetria, {
      reaparecio: res.avisos.includes('reaparicion-explosion') || res.avisos.includes('reaparicion-borde'),
      cortes: this.sim.cortesDelPaso,
      golpes: this.sim.golpesDelPaso,
    });
  }

  /** F19 (D-179): las marchas de este paso. Una orden de la lógica pasa a Manual como un botón, y ya no sigue a la física: la marcha se pide solo desde `MandoMarchas`. */
  private manejarMarchas(ordenes: OrdenesPiezas, dtS: number): OrdenesPiezas {
    for (const o of ordenes.ordenes) if (o.tipo === 'marcha' && o.marcha !== undefined) this.marchas.pedir(o.marcha, o.pieza);
    this.marchas.paso({
      dtS,
      avanceMs: this.avanceMs,
      mando: (motor) => limitar(ordenes.ordenes.reduce((m, o) => (o.tipo === 'acelerar' && o.pieza === motor ? o.intensidad : m), 0)),
      transmisiones: this.telemetria.transmisiones ?? [],
    });
    return { ...ordenes, ordenes: ordenes.ordenes.filter((o) => o.tipo !== 'marcha') };
  }

  /** Lo que anda el vehículo hacia adelante en el último paso, en m/s; negativo hacia atrás. */
  private get avanceMs(): number {
    const [antes, ahora] = [this.sim.poseInterpolada(this.sim.idChasis, 0), this.sim.poseInterpolada(this.sim.idChasis, 1)];
    if (!antes || !ahora) return 0;
    return ahora.posicion.clone().sub(antes.posicion).applyQuaternion(ahora.rotacion.clone().invert()).z / this.pasoS;
  }

  /** F24 (D-204): cómo está cada motor propio en este cuadro, para el sonido y el dibujo. Se pide una vez por cuadro: cada suceso sale una sola vez. */
  tomarMotoresPropios(quieto = false): readonly EstadoMotorPropio[] {
    if (!quieto) {
      this.motoresPropios = this.sim.tomarMotoresPropios();
      if (this.motoresPropios.length) anotarMotoresPropios(this.motoresPropios);
    } else if (this.motoresPropios.some((e) => e.sucesos.length > 0)) {
      // En pausa o en la repetición siguen como estaban, y lo que pasó ya se oyó.
      this.motoresPropios = this.motoresPropios.map((e) => ({ ...e, sucesos: [] }));
    }
    return this.motoresPropios;
  }
  private motoresPropios: readonly EstadoMotorPropio[] = [];

  /** F15: lo grabado de esta prueba, para la repetición (`ReproductorRepeticion`). Sigue valiendo después de `salir()`. */
  get grabacion(): Grabacion {
    return this.grabadora.grabacion;
  }

  /** F13 (D-120): cambia el clima o el oleaje con la prueba en marcha (la física; la escena la pone `arranque/clima.ts`). No toca el grafo (D-11). */
  fijarClima(s: SesionClima): void {
    this.sim.fijarSesionClima(s);
    this.grabadora.clima(s);
  }

  dibujar(alfa: number, dt: number): void {
    // F13: el agua dibujada y la física con el mismo tiempo de la ola (`alturaOla`).
    this.escena.fijarTiempoPrueba?.(this.sim.tiempoS);
    const ids = new Set<number>();
    for (const p of this.grafo.piezas) {
      const id = this.sim.cuerpoDe(p.uid);
      if (id !== undefined) ids.add(id);
    }
    for (const id of ids) {
      const pose = this.sim.poseInterpolada(id, alfa);
      if (pose) this.escena.moverCuerpo(id, pose.posicion, pose.rotacion);
    }
    const chasis = this.sim.poseInterpolada(this.sim.idChasis, alfa);
    if (chasis) {
      this.escena.seguir(chasis.posicion, chasis.rotacion, dt, this.primerCuadro);
      this.primerCuadro = false;
    }
    this.escena.fijarCielo(condicionesEn(this.escenario, this.telemetria.altitudM).colorCielo);
    // F6: el motor por dentro, al ángulo de la física (o al de la vista lenta o la pausa en el motor medido).
    if (this.cortes.length > 0) {
      const motores = new Map(this.sim.motoresBanco().map((m) => [m.uid, m]));
      for (const c of this.cortes) {
        const m = motores.get(c.uid);
        if (!m) continue;
        const v = this.banco && this.banco.uid === c.uid ? this.banco.vista : null;
        const angulo = v ? this.banco!.dibujar(m.anguloGrados, m.rpm, dt) : m.anguloGrados;
        if (v) this.grabadora.vistaMotor(c.uid, v.seccion, v.cilindro);
        this.escena.moverMotorCorte?.(c.uid, { anguloGrados: angulo, seccion: v?.seccion ?? 'todo', cilindro: v?.cilindro ?? 0, detonacion: c.detonacion });
      }
    }
    // F17 (D-150): los motores armados, a su ángulo; el que mide el banco, al de la vista elegida (real, ⅟₁₆ o en pausa).
    for (const uid of this.armados) {
      const real = this.sim.anguloArmado(uid, alfa);
      const medido = this.banco?.uid === uid ? this.motorBanco : null;
      this.escena.moverMotorArmado?.(uid, medido ? this.banco!.dibujar(real, medido.rpm, dt) : real);
    }
    // F13: cada Hélice gira en el dibujo a las rpm de la física (dt del cuadro; en pausa dt es 0 y queda quieta).
    // BL-T13-ARREGLOS (resto de BL-VR-16): en el sentido elegido en Ajustar · Hélice (a la izquierda, al revés).
    for (const h of this.sim.estadosHelices()) {
      const signo = signoGiroHelice(sentidoDeHelice(this.grafo.piezas.find((x) => x.uid === h.uid) ?? {}));
      const giro = ((this.giroHelices.get(h.uid) ?? 0) + (signo * h.rpm * 2 * Math.PI * dt) / 60) % (2 * Math.PI);
      this.giroHelices.set(h.uid, giro);
      this.escena.girarHelice?.(h.uid, giro);
    }
    if (this.opciones.f13) this.dibujarAgua(dt);
  }

  private relojPlacaS = 0;

  /** BL-T13-ARREGLOS (BL-F13-VIVO 7): la estela, las burbujas (cada cuadro) y la placa del agua (cada 100 ms). Solo dibujo (D-11). */
  private dibujarAgua(dt: number): void {
    const agua = this.escenario.geometria.find((g) => g.tipo === 'agua')?.agua;
    const helices = this.sim.estadosHelices();
    if (agua || helices.length > 0) {
      const chasis = this.sim.poseInterpolada(this.sim.idChasis, 1)?.posicion;
      const hundiendo = !!agua && this.sim.faltaEmpujeKg !== null && this.sim.faltaEmpujeKg > 0 && this.sim.fraccionSumergida > 0.2;
      this.escena.actualizarEfectosAgua?.(dt, {
        nivelM: agua ? agua.nivelM : null,
        helices: helices.map((h) => ({ centro: h.centro, empujeN: h.empujeN, sumergida: h.sumergida })),
        hundido: hundiendo && chasis ? { centro: [chasis.x, chasis.y, chasis.z], fraccion: this.sim.fraccionSumergida } : null,
      });
    }
    this.relojPlacaS += dt;
    if (this.relojPlacaS < 0.1) return;
    this.relojPlacaS = 0;
    this.opciones.alLeerAgua?.(this.lecturaAgua());
  }

  /**
   * F8 (D-78): true si algún mecanismo armado a mano quedó rígido en esta prueba fuera del banco (D-178). La pantalla lo avisa;
   * las rótulas entre partes con ruedas propias (los vagones) se simulan siempre y no cuentan.
   */
  get mecanismosQuedanRigidos(): boolean {
    return this.sim.mecanismosQuedanRigidos;
  }

  /** F8: el convoy de la prueba con sus nombres (el de cada plano) y masas, en kg. */
  private infoConvoy(convoy: ConvoyEnVia, piezasDe: Map<string, Uid[]>, taller: GrafoVehiculo, plano: (id: string) => GrafoVehiculo | null): ConvoyPrueba {
    const porUid = new Map(this.grafo.piezas.map((p) => [p.uid, p]));
    const creaciones = convoy.creaciones.map((c) => {
      const masaKg = (piezasDe.get(c.id) ?? []).reduce((s, uid) => {
        const p = porUid.get(uid);
        const d = p && this.def(p.tipo);
        return s + (p && d ? masaPiezaKg(d, p) : 0);
      }, 0);
      return { id: c.id, nombre: (c.plano === null ? taller : plano(c.plano))?.nombre || c.id, masaKg };
    });
    const nombre = (id: string) => creaciones.find((c) => c.id === id)?.nombre ?? id;
    return { creaciones, enganches: convoy.enganches.map((g) => ({ id: g.id, nombre: nombreEnganche(g, nombre), fuerzaMaxN: g.fuerzaMaxN })) };
  }

  /** F8: true si el vehículo anda sobre una vía (tiene ruedas de tren y la prueba trae vía): el HUD muestra las cifras del tren. */
  get enVia(): boolean {
    return this.telemetria.tren !== undefined;
  }

  /** F6: segundos simulados desde que empezó la prueba (o desde el último reinicio). */
  get tiempoS(): number {
    return this.pasosDesdeInicio * this.pasoS;
  }
  private pasosDesdeInicio = 0;
  private pasoS = 1 / 60;

  /** F6: la configuración del motor medido del banco (para la línea de la pausa), o null. */
  get configMotorBanco(): ConfiguracionMotorCilindros | null {
    return this.configBanco;
  }

  /**
   * F17 (D-150): los motores armados a mano de la prueba, cada uno con el ángulo de su cigüeñal, sus rpm y si gira; y, si su mecanismo lo lleva la física, el tope de
   * giro que tiene y qué mueve que lo obliga a ella. Vacío sin ninguno.
   */
  get motoresArmados(): EstadoMotorArmado[] {
    return this.sim.motoresArmados();
  }

  /** F17 (R5): las piezas que pararon a cada motor roto quedan marcadas en la escena, y la primera da nombre al aviso. */
  private marcarSueltasDelMotor(): void {
    const rotos = new Set(this.sim.motoresArmados().filter((m) => m.roto).map((m) => m.uid));
    if (rotos.size === 0) return;
    const sueltas = new Set(this.sim.cortesDeLaPrueba.flatMap((c) => [c.pieza, ...c.cuelga]));
    const tipoDe = new Map(this.grafo.piezas.map((p) => [p.uid, p.tipo]));
    const marcadas: Uid[] = [];
    const nombrar = (uid: Uid, clase?: 'ciguenal' | 'biela' | 'piston') => {
      if (!sueltas.has(uid)) return;
      marcadas.push(uid);
      const papel = papelDeTipo(tipoDe.get(uid) ?? '') ?? clase;
      this.sueltaDelMotor ??= papel ? NOMBRE_DE_PAPEL[papel] : this.nombrePieza(uid);
    };
    for (const c of this.cinematicas) {
      if (!rotos.has(c.uid)) continue;
      for (const p of c.partes) for (const uid of p.piezas) nombrar(uid, p.clase);
      for (const uid of c.bloques) nombrar(uid);
      for (const uid of c.bancada) if (papelDeTipo(tipoDe.get(uid) ?? '') === 'culata') nombrar(uid);
    }
    this.sueltaDelMotor ??= 'una pieza del motor';
    this.sueltasDelMotor = new Set(marcadas);
    this.escena.marcarSueltasDelMotor?.(marcadas);
  }

  /** F17: true si la prueba es en el banco (D-44). */
  get enBanco(): boolean {
    return !!this.escenario.banco;
  }

  /** F17: hay motores armados a mano y todos están parados (menos de 1 rpm). false sin ninguno. */
  get motorQuieto(): boolean {
    const m = this.sim.motoresArmados();
    return m.length > 0 && m.every((x) => !x.gira);
  }

  /** F17 (R3 a R5): lo que hay que decir ahora de los motores armados. `quieto`: si toca explicar por qué está parado. null en el banco, que lleva sus propios avisos. */
  avisoMotor(quieto: boolean): AvisoMotor | null {
    if (this.enBanco || this.cinematicas.length === 0) return null;
    const secos = new Set(this.balanceCombustible.sinCombustible);
    const seco = this.cinematicas.find((c) => secos.has(c.uid));
    return avisoDeMotores({ suelta: this.sueltaDelMotor, combustible: seco ? (this.sinTanque.get(seco.uid) ?? 'vacio') : null, quieto: quieto && this.motorQuieto });
  }

  /** F17 (B2): en el banco, el motor armado que mueve algo más y por eso va con el tope de la física; null si ninguno. */
  get motorConTope(): EstadoMotorArmado | null {
    return this.enBanco ? (this.sim.motoresArmados().find((m) => m.tope !== null) ?? null) : null;
  }

  /** F17: el motor que mide el banco está armado a mano. */
  get bancoArmado(): boolean {
    return !!this.banco && this.armados.includes(this.banco.uid);
  }

  /** Lo que mide la mesa. F17: un motor armado que gira libre no hace par; se dice por qué en vez de «0,0 N·m · 0,00 kW». */
  private cifrasDeLaMesa(): Cifra[] {
    const cifras = cifrasBancoHUD(this.telemetria.ejesBanco);
    if (!this.giraSinCarga) return cifras;
    return cifras.map((c) => (c.unidad === 'rpm' || c.valor === null ? c : { ...c, valor: null, motivo: MOTIVO_SIN_CARGA }));
  }

  /** F17: el motor armado del banco gira sin nada que mover: su par es 0. */
  get giraSinCarga(): boolean {
    const d = this.telemetria.dinamometro;
    const [rpm, parNm] = d ? [d.rpm, d.parNm] : [this.motorBanco?.rpm ?? 0, this.telemetria.ejesBanco?.reduce((m, e) => Math.max(m, Math.abs(e.parNm)), 0) ?? 0];
    return this.bancoArmado && this.banco!.estadoFreno.freno === 'libre' && rpm >= 30 && Math.abs(parNm) < 0.05;
  }

  /** La cifra «Motor» del HUD, o nada sin motor de cilindros. */
  private cifrasMotor(): Cifra[] {
    if (!this.conMotorCilindros) return [];
    const nombreDe = (uid: Uid) => {
      const id = this.grafo.piezas.find((p) => p.uid === uid)?.conjunto;
      return id === undefined ? undefined : this.grafo.conjuntos?.find((c) => c.id === id)?.nombre;
    };
    const c = cifraDeMotores(this.sim.girosDeMotores().map((m) => ({ rpm: m.rpm, ...(nombreDe(m.uid) ? { nombre: nombreDe(m.uid)! } : {}) })));
    return c ? [c] : [];
  }

  /** El grafo sin las uniones que hacen girar a los motores que se pararon: `repartirCombustible` ya no los cuenta. */
  private sinMotoresRotos(): GrafoVehiculo {
    const rotos = new Set(this.sim.motoresArmados().filter((m) => m.roto).map((m) => m.uid));
    if (rotos.size === 0) return this.unido;
    const pistones = new Set(motoresArmados(this.grafo, this.def).filter((m) => rotos.has(m.cilindros[0]!.cilindro)).flatMap((m) => m.cilindros.flatMap((c) => c.piston)));
    return { ...this.unido, uniones: this.unido.uniones.filter((u) => u.tipo === 'fija' || (!pistones.has(u.a.pieza) && !pistones.has(u.b.pieza))) };
  }

  /** F6: giro (rpm) y ángulo del cigüeñal del motor medido del banco, o null. */
  get motorBanco(): { uid: Uid; rpm: number; anguloGrados: number } | null {
    if (!this.banco) return null;
    return this.sim.motoresBanco().find((m) => m.uid === this.banco!.uid) ?? null;
  }

  /** Lo último que publicó la lógica (sensores leídos, salidas activas, quién ganó a quién): el monitor y el HUD lo leen. null si el vehículo no tiene lógica o aún no corrió ningún paso. */
  estadoLogica: EstadoLogica | null = null;

  /**
   * Lo que queda de la energía del vehículo, de 0 a 1 (sensor `energia` de la lógica): la carga de las baterías sobre su capacidad y, en un motor de cilindros, los litros sobre la capacidad de los tanques.
   * Con las dos, la que está más baja (lo primero que se acaba). undefined sin batería ni tanque.
   */
  private energiaFraccion(): number | undefined {
    const fracciones: number[] = [];
    if (this.balance.capacidadTotalWh > 0) fracciones.push(this.balance.cargaTotalWh / this.balance.capacidadTotalWh);
    if (this.balanceCombustible.capacidadTotalL > 0) fracciones.push(this.balanceCombustible.litrosTotal / this.balanceCombustible.capacidadTotalL);
    return fracciones.length > 0 ? Math.max(0, Math.min(1, Math.min(...fracciones))) : undefined;
  }

  /** Tiempo de empuje y altitud máxima del cohete, estimados sobre el grafo de la prueba (no cambian mientras se vuela). */
  private cifrasDelCohete(): Cifra[] {
    const c = cifrasCohete(this.unido, this.def, this.escenario.franjasAltitud);
    return [c.tiempoEmpuje, c.altitudMax];
  }

  /**
   * Cifras del HUD, cada una con unidad y qué la mueve: velocidad, energía y fluidez se miden; frenado y giro son estimadas (≈).
   * Un cohete cambia las dos estimadas por su altitud medida, el tiempo de empuje y la altitud máxima estimada.
   */
  cifrasHUD(fps: number): Cifra[] {
    // En el banco (D-44) el vehículo está anclado: la velocidad es 0 y frenado y giro de carro no dicen nada; se muestra lo que mide la mesa.
    if (this.escenario.banco) {
      return [
        { nombre: 'Energía', valor: this.balance.cargaTotalWh, unidad: 'Wh', estimada: false, decimales: 1, queLaMueve: 'Baja mientras los motores y actuadores trabajan; sube con más capacidad de batería.' },
        ...this.cifrasCombustible(),
        // F6: con un escape y sin motor de cilindros, el HUD dice el reloj (Período · Avanzó · Marca); con motor, el período va al lado de lo que mide la mesa.
        ...(this.telemetria.escapesBanco?.length && !this.conMotorCilindros ? [] : this.cifrasDeLaMesa()),
        ...(this.conMotorCilindros ? cifrasRelojHUD(this.telemetria.escapesBanco).slice(0, 1) : cifrasRelojHUD(this.telemetria.escapesBanco)),
        { nombre: 'Fluidez', valor: fps, unidad: 'FPS', estimada: false, decimales: 0, queLaMueve: 'Baja con más piezas y efectos; sube en un equipo más rápido.' },
      ];
    }
    // F8 (BL-P6 `TrenEnVia.md`): en la vía, Altitud pasa a Pendiente y se suma Tracción. Frenado y giro estimados no dicen nada de un tren (la curva la da la vía).
    const tren = this.telemetria.tren;
    if (tren && !this.esCohete) {
      return [
        { nombre: 'Velocidad', valor: this.telemetria.velocidadKmh, unidad: 'km/h', estimada: false, decimales: 0, queLaMueve: 'Sube al acelerar y con más potencia; baja con la masa de todo el tren, la cuesta y el freno.' },
        {
          nombre: 'Tracción',
          valor: tren.traccionN,
          unidad: 'N',
          estimada: false,
          decimales: 0,
          queLaMueve: 'La fuerza que empujan ahora las ruedas motrices sobre el riel: sube con más par y más ruedas motrices; el agarre del acero la limita (negativa: frena).',
        },
        { nombre: 'Pendiente', valor: tren.pendientePct, unidad: '%', estimada: false, decimales: 1, queLaMueve: 'La del tramo bajo el centro del tren (la misma del chip del tramo en el modo Vía), en su marcha: positiva sube y pide más tracción; negativa baja.' },
        { nombre: 'Energía', valor: this.balance.cargaTotalWh, unidad: 'Wh', estimada: false, decimales: 1, queLaMueve: 'Baja al acelerar (el motor consume); sube con más capacidad de batería.' },
        ...this.cifrasMotor(),
        ...this.cifrasCombustible(),
        { nombre: 'Fluidez', valor: fps, unidad: 'FPS', estimada: false, decimales: 0, queLaMueve: 'Baja con más piezas y efectos; sube en un equipo más rápido.' },
      ];
    }
    if (this.esCohete) {
      return [
        { nombre: 'Altitud', valor: this.telemetria.altitudM, unidad: 'm', estimada: false, decimales: 0, queLaMueve: 'Sube mientras el empuje venza al peso; baja al quedarse sin energía.' },
        { nombre: 'Velocidad', valor: this.telemetria.velocidadKmh, unidad: 'km/h', estimada: false, decimales: 0, queLaMueve: 'Sube con el empuje; baja con la masa, el arrastre del aire y la gravedad.' },
        { nombre: 'Energía', valor: this.balance.cargaTotalWh, unidad: 'Wh', estimada: false, decimales: 1, queLaMueve: 'Baja mientras el propulsor empuja; sube con más capacidad de batería.' },
        ...this.cifrasEstimadas,
        { nombre: 'Fluidez', valor: fps, unidad: 'FPS', estimada: false, decimales: 0, queLaMueve: 'Baja con más piezas y efectos; sube en un equipo más rápido.' },
      ];
    }
    return [
      { nombre: 'Velocidad', valor: this.telemetria.velocidadKmh, unidad: 'km/h', estimada: false, decimales: 0, queLaMueve: 'Sube al acelerar y con más potencia; baja con masa, arrastre, cuesta y freno.' },
      // F17 (`PantallaManejo.md` v8): con motor de cilindros, sus rpm y su combustible van tras la velocidad.
      ...this.cifrasMotor(),
      ...this.cifrasCombustible(),
      { nombre: 'Energía', valor: this.balance.cargaTotalWh, unidad: 'Wh', estimada: false, decimales: 1, queLaMueve: 'Baja al acelerar (el motor consume); sube con más capacidad de batería.' },
      { nombre: 'Fluidez', valor: fps, unidad: 'FPS', estimada: false, decimales: 0, queLaMueve: 'Baja con más piezas y efectos; sube en un equipo más rápido.' },
      ...this.cifrasEstimadas,
    ];
  }

  /** El combustible que queda, medido (L), si el vehículo tiene un motor de cilindros; sin tanque cableado el motor da 0 y sale «—» con su motivo. */
  private cifrasCombustible(): Cifra[] {
    if (!this.conMotorCilindros) return [];
    const sinTanque = this.balanceCombustible.capacidadTotalL <= 0;
    const c: Cifra = {
      nombre: 'Combustible',
      valor: sinTanque ? null : this.balanceCombustible.litrosTotal,
      unidad: 'L',
      estimada: false,
      decimales: 1,
      queLaMueve: 'Baja mientras el motor de cilindros gira (más cuanto más aceleras); sube con tanques más grandes. Con 0 L el motor se detiene.',
    };
    if (sinTanque) c.motivo = 'el vehículo no tiene tanque de combustible';
    return [c];
  }

  /** BL-T13-ARREGLOS (W5): las alturas del chasis de las últimas muestras, para «sube y baja». */
  private alturasChasis: number[] = [];
  private ultimaMuestraS = -1;
  private caladoEstimadoM: number | null | undefined = undefined;

  /**
   * BL-T13-ARREGLOS (BL-F13-VIVO 7): lo que la placa del agua y la de la hélice dicen ahora (`textoPlacaAgua`, `textoPlacaHelicePrueba`). null sin `f13` o si el
   * terreno no tiene agua y el vehículo no lleva hélices. Lee la física; no la cambia (D-11).
   */
  lecturaAgua(): LecturaAgua | null {
    if (!this.opciones.f13) return null;
    const agua = this.escenario.geometria.find((g) => g.tipo === 'agua')?.agua;
    const estados = this.sim.estadosHelices();
    if (!agua && estados.length === 0) return null;
    const chasis = this.sim.poseInterpolada(this.sim.idChasis, 1);
    if (chasis && this.sim.tiempoS - this.ultimaMuestraS >= 0.1) {
      this.ultimaMuestraS = this.sim.tiempoS;
      this.alturasChasis.push(chasis.posicion.y);
      if (this.alturasChasis.length > MUESTRAS_SUBE_BAJA) this.alturasChasis.shift();
    }
    if (this.caladoEstimadoM === undefined) this.caladoEstimadoM = cifrasEnElAgua(this.grafo, this.def)?.cifras.find((c) => c.nombre === 'Calado')?.valor ?? null;
    const sumergida = this.sim.fraccionSumergida;
    // Fuera del agua (la rampa, la orilla) la altura no es vaivén: se empieza a contar al entrar.
    if (sumergida <= 0.001) this.alturasChasis = [];
    return {
      terreno: agua ? this.escenario.id : null,
      conOleaje: !!agua?.conOleaje && this.sim.clima.oleaje.alturaM > 0,
      sumergida: agua ? sumergida : 0,
      seHunde: this.sim.faltaEmpujeKg !== null && this.sim.faltaEmpujeKg > 0,
      velocidadKmh: this.telemetria.velocidadKmh,
      escoraGrados: chasis ? escoraDeGiro(chasis.rotacion) : 0,
      subeBajaM: subeYBaja(this.alturasChasis),
      caladoM: this.caladoEstimadoM,
      helices:
        estados.length > 0
          ? { cantidad: estados.length, rpm: estados.reduce((m, h) => Math.max(m, Math.abs(h.rpm)), 0), empujeN: estados.reduce((t, h) => t + h.empujeN, 0) }
          : null,
    };
  }

  /** BL-T13-ARREGLOS (A12): los avisos que la banda dice al empezar la prueba (hoy, las hélices que ningún motor mueve). Vacío sin `f13`. */
  avisosAlEmpezar(): AvisoBandaF13[] {
    if (!this.opciones.f13) return [];
    // BL-VR-19 (A10, DA8): una por unión rota que trae el grafo, con el nombre de la pieza que va suelta.
    const rotas = unionesRotasDelGrafo(this.grafo, this.def).map((r) => avisoUnionRota(r.union, this.nombrePieza(r.pieza)));
    return [...rotas, ...helicesSinMotor(this.grafo, this.def).map(avisoHeliceSinMotor)];
  }

  /** F13: el nombre de una pieza para los avisos: el que le puso el jugador o el de su tipo. */
  nombrePieza(uid: Uid): string {
    const p = this.grafo.piezas.find((x) => x.uid === uid);
    return p?.nombre || (p ? (this.def(p.tipo)?.nombre ?? p.tipo) : uid);
  }

  /**
   * F13 (BL-T13-CIERRE-B, D-121): el daño de esta prueba y su resumen, para el taller. Se lee antes de `salir()` (que libera la física). El grafo no cambia (D-11):
   * escribir el daño en el plano es de BL-T13-REPARAR.
   */
  get danoFinal(): { dano: DanoDePrueba; resumen: ResumenDano } {
    return { dano: this.sim.danoDePrueba(), resumen: this.sim.resumenDano() };
  }

  salir(): void {
    // F13: al volver al taller con daño, su resumen (`Dano.md`); sin `?f13` no hay daño y no sale nada.
    if (this.opciones.f13 && typeof document !== 'undefined') {
      const { dano, resumen } = this.danoFinal;
      const placa = mostrarResumenDano(dano, resumen, (uid) => this.nombrePieza(uid));
      // F24 (D-207): con solo un motor roto no sale esa placa, que es la que le manda el daño al taller: se manda aquí.
      if (!placa && dano.motoresRotos?.length) window.dispatchEvent(new CustomEvent(EVENTO_DANO_DE_PRUEBA, { detail: dano }));
    }
    this.sim.liberar();
    this.escena.salirManejo();
  }
}
