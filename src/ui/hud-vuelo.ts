// Nodo `interfaz-informacion`: el HUD de vuelo (altitud, velocidad vertical, inclinación, empuje/peso, altitud alcanzada y estimada, energía restante)
// y los avisos de capacidad («Motor ahogado», «Rueda patina») y de diagnóstico («Falta fuerza», D-36). El de vuelo solo sale cuando el vehículo tiene un propulsor; el HUD del carro no cambia.
// Puro (sin DOM) para probarlo en Node. Toda cifra lleva unidad y dice qué la sube o la baja (RD-10); lo que no se puede calcular sale «—» con su motivo.
import type { BalanceEnergia } from '../contratos/energia';
import type { Telemetria } from '../contratos/fisica';
import type { Cifra, HojaStats } from '../contratos/stats';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { datosCuesta, DetectorFaltaFuerza, type AvisoFaltaFuerza, type DatosCuesta } from '../diagnostico/falta-fuerza';
import { esMotorCilindros } from '../energia/combustible';
import { calcularHojaCarro } from '../stats/carro';
import type { BuscarDef } from '../vehiculo/geometria';
import { anchoNumeroCh, escapar, formatear, htmlCifra, nombreCorto } from './cifras';
import { htmlMecanismos, infoActuadores, SeguidorMecanismos, textoDeAvisosFisica, type DatosMecanismos } from './hud-mecanismos';

/** Bajo esta fracción de energía el medidor pasa a color de aviso (umbral provisional, TODO(spec) en el contrato de HUD). */
export const UMBRAL_ENERGIA_BAJA = 0.1;

/** Bajo estos Wh la batería está vacía: el HUD dice «Batería vacía» y esconde lo que ya no tiene sentido (tiempo de empuje, empuje/peso). */
export const BATERIA_VACIA_WH = 0.05;

/** ¿El vehículo tiene al menos un propulsor? Con uno, la prueba muestra el HUD de vuelo y la cámara de seguimiento de vuelo. */
export function tienePropulsor(grafo: GrafoVehiculo, def: BuscarDef): boolean {
  return grafo.piezas.some((p) => def(p.tipo)?.categoria === 'propulsor');
}

/** ¿Tiene al menos un motor de cilindros? Con uno, la prueba muestra los avisos de capacidad aunque no haya HUD de vuelo. */
export function tieneMotorCilindros(grafo: GrafoVehiculo, def: BuscarDef): boolean {
  return grafo.piezas.some((p) => esMotorCilindros(p.tipo, def));
}

/**
 * Velocidad vertical en m/s, a partir de la altitud de la telemetría (el contrato `fisica` no la trae):
 * variación de altitud entre dos lecturas, suavizada para que la cifra no tiemble. Un salto imposible
 * (el vehículo reapareció en el inicio) reinicia la medida en 0.
 */
export class SeguidorVertical {
  private altitudM: number | null = null;
  private tMs = 0;
  velocidadMs = 0;
  /** true si la última lectura fue un salto imposible (el vehículo reapareció en el inicio). */
  huboSalto = false;

  constructor(
    private readonly constanteS = 0.35,
    private readonly maxMs = 2000,
  ) {}

  actualizar(altitudM: number, ahoraMs: number): number {
    this.huboSalto = false;
    if (this.altitudM === null || ahoraMs <= this.tMs) {
      this.altitudM = altitudM;
      this.tMs = ahoraMs;
      return this.velocidadMs;
    }
    const dt = (ahoraMs - this.tMs) / 1000;
    const v = (altitudM - this.altitudM) / dt;
    this.altitudM = altitudM;
    this.tMs = ahoraMs;
    if (!Number.isFinite(v) || Math.abs(v) > this.maxMs) {
      this.velocidadMs = 0;
      this.huboSalto = true;
      return 0;
    }
    const k = 1 - Math.exp(-dt / this.constanteS);
    this.velocidadMs += (v - this.velocidadMs) * k;
    return this.velocidadMs;
  }
}

/** Las cifras que el HUD de vuelo ya muestra (con más detalle): el HUD de manejo no las repite cuando el de vuelo está a la vista. */
export const CIFRAS_DEL_VUELO = ['Altitud', 'Energía'];
/** La altitud estimada («Altitud máxima si vuela recto») también va en el HUD de vuelo, junto a la alcanzada (D-28). */
const PREFIJO_ALTITUD_ESTIMADA = 'Altitud máxima';

export function sinRepetirVuelo(cifras: Cifra[], vueloVisible: boolean): Cifra[] {
  return vueloVisible ? cifras.filter((c) => !CIFRAS_DEL_VUELO.includes(c.nombre) && !c.nombre.startsWith(PREFIJO_ALTITUD_ESTIMADA)) : cifras;
}

/**
 * Con la batería en 0 Wh el «tiempo de empuje» y el «empuje / peso» ya no dicen nada (el cohete no empuja): se esconden del HUD
 * en vez de mostrar «≈180 s» al lado de «0 Wh» (revisión en vivo de F2). La cifra de energía manda: si no hay una, no se esconde nada.
 */
export function sinCifrasMuertas(cifras: Cifra[]): Cifra[] {
  const energia = cifras.find((c) => c.nombre.startsWith('Energía') && c.unidad === 'Wh');
  const vacia = !!energia && energia.valor !== null && energia.valor <= BATERIA_VACIA_WH;
  return vacia ? cifras.filter((c) => !c.nombre.startsWith('Tiempo de empuje') && !c.nombre.startsWith('Empuje / peso')) : cifras;
}

/** Un límite de capacidad que publica la física (`Telemetria.limites`, de BL-T3-TREN): el par pedido contra el que aguanta la pieza. */
export interface LimiteCapacidad {
  uid: string;
  tipo: 'motor-ahogado' | 'rueda-patina';
  pedidoNm: number;
  capacidadNm: number;
}

/** Un aviso de capacidad listo para la pantalla: «Motor ahogado · pide 520 N·m · aguanta 300 N·m». */
export interface AvisoCapacidad {
  tipo: LimiteCapacidad['tipo'];
  titulo: string;
  pedidoNm: number;
  capacidadNm: number;
  /** Cuántas piezas están en ese límite (la peor sale en el texto). */
  piezas: number;
  /** Una línea: qué lo causa y qué lo arregla. */
  queLoMueve: string;
}

const TITULO_CAPACIDAD: Record<LimiteCapacidad['tipo'], string> = { 'motor-ahogado': 'Motor ahogado', 'rueda-patina': 'Rueda patina' };
const QUE_MUEVE_CAPACIDAD: Record<LimiteCapacidad['tipo'], string> = {
  'motor-ahogado': 'Sube cuando el motor pide más par del que aguanta la pieza más débil del camino; baja con un material más fuerte, más sección o menos cilindrada. Nada se rompe.',
  'rueda-patina': 'Sube cuando llega más par a la rueda del que su agarre sostiene; baja con más peso sobre la rueda, más agarre (llanta deportiva o rueda más ancha) o menos par. Nada se rompe.',
};

const esLimite = (x: unknown): x is LimiteCapacidad => {
  if (!x || typeof x !== 'object') return false;
  const l = x as Partial<LimiteCapacidad>;
  return (l.tipo === 'motor-ahogado' || l.tipo === 'rueda-patina') && typeof l.pedidoNm === 'number' && Number.isFinite(l.pedidoNm) && typeof l.capacidadNm === 'number' && Number.isFinite(l.capacidadNm) && l.capacidadNm >= 0;
};

/**
 * Los avisos de capacidad de una lectura de telemetría. `limites` lo suma BL-T3-TREN al contrato `fisica`; aquí se lee de forma opcional,
 * así que una telemetría sin él (o con datos que no son números) no da avisos y nada se rompe. Solo avisa si el pedido pasa de lo que aguanta;
 * si hay varias piezas del mismo tipo, sale la peor (la que más se pasa) y cuántas son.
 */
export function avisosDeCapacidad(telemetria: unknown): AvisoCapacidad[] {
  const lista = (telemetria as { limites?: unknown } | null | undefined)?.limites;
  if (!Array.isArray(lista)) return [];
  const peor = new Map<LimiteCapacidad['tipo'], { l: LimiteCapacidad; n: number }>();
  for (const l of lista) {
    if (!esLimite(l) || !(l.pedidoNm > l.capacidadNm)) continue;
    const previo = peor.get(l.tipo);
    const exceso = (x: LimiteCapacidad) => (x.capacidadNm > 0 ? x.pedidoNm / x.capacidadNm : Infinity);
    peor.set(l.tipo, { l: !previo || exceso(l) > exceso(previo.l) ? l : previo.l, n: (previo?.n ?? 0) + 1 });
  }
  return (['motor-ahogado', 'rueda-patina'] as const).flatMap((tipo) => {
    const e = peor.get(tipo);
    return e ? [{ tipo, titulo: TITULO_CAPACIDAD[tipo], pedidoNm: e.l.pedidoNm, capacidadNm: e.l.capacidadNm, piezas: e.n, queLoMueve: QUE_MUEVE_CAPACIDAD[tipo] }] : [];
  });
}

/** Un aviso del tren motriz que no es de capacidad: motores de cilindros sin combustible o sin camino hasta las ruedas (`Telemetria.sinCombustible` y `sinCamino`). */
export interface AvisoTren {
  tipo: 'sin-combustible' | 'sin-camino';
  titulo: string;
  /** Cuántos motores de cilindros están en ese caso. */
  motores: number;
  /** Una línea: qué lo causa y qué lo arregla. */
  queLoMueve: string;
}

const TITULO_TREN: Record<AvisoTren['tipo'], string> = { 'sin-combustible': 'Sin combustible', 'sin-camino': 'Motor sin camino a las ruedas' };
const QUE_MUEVE_TREN: Record<AvisoTren['tipo'], string> = {
  'sin-combustible': 'Sube cuando el tanque cableado al motor se vacía; baja al reiniciar (R) o volver al taller con el tanque lleno, o con un tanque más grande. El motor se detiene y da 0 de par.',
  'sin-camino': 'Sube cuando ninguna cadena de uniones, ejes o cajas lleva el giro del motor a una rueda; baja al unir el motor a una rueda en el taller. El motor no mueve el vehículo.',
};

const listaDeUids = (x: unknown): number => (Array.isArray(x) ? new Set(x.filter((u) => typeof u === 'string')).size : 0);

/**
 * Los avisos de combustible y de camino de una lectura de telemetría. Como `avisosDeCapacidad`, lee los campos de forma opcional:
 * sin ellos, o con listas vacías o mal formadas, no hay avisos.
 */
export function avisosDeTren(telemetria: unknown): AvisoTren[] {
  const t = telemetria as { sinCombustible?: unknown; sinCamino?: unknown } | null | undefined;
  const cuentas: [AvisoTren['tipo'], number][] = [
    ['sin-combustible', listaDeUids(t?.sinCombustible)],
    ['sin-camino', listaDeUids(t?.sinCamino)],
  ];
  return cuentas.filter(([, n]) => n > 0).map(([tipo, motores]) => ({ tipo, titulo: TITULO_TREN[tipo], motores, queLoMueve: QUE_MUEVE_TREN[tipo] }));
}

/** El texto de un aviso del tren: «Sin combustible: 2 motores detenidos». */
export function textoAvisoTren(a: AvisoTren): string {
  const motores = a.motores === 1 ? '1 motor' : `${a.motores} motores`;
  return a.tipo === 'sin-combustible' ? `${a.titulo}: ${motores} ${a.motores === 1 ? 'detenido' : 'detenidos'}` : `${a.titulo}: ${motores} sin mover el vehículo`;
}

/** El texto de un aviso de capacidad: el par pedido y el que aguanta, en N·m. */
export function textoAvisoCapacidad(a: AvisoCapacidad): string {
  const mas = a.piezas > 1 ? ` (+${a.piezas - 1} más)` : '';
  return `${a.titulo}${mas}: pide ${formatear(a.pedidoNm, 0)} N·m · aguanta ${formatear(a.capacidadNm, 0)} N·m`;
}

/** El texto del aviso «Falta fuerza» (D-36): «Falta fuerza: necesitas 838 N·m, tienes 531 N·m». La pedida se redondea hacia arriba (con ella, sube)
 * y la disponible como en el panel de stats; sin cifra, «—» con su motivo (RD-10). */
export function textoFaltaFuerza(a: AvisoFaltaFuerza): string {
  if (!a.deficit) return `${a.titulo}: — (${a.motivo ?? 'no se puede calcular'})`;
  const d = a.deficit;
  const base = `${a.titulo}: necesitas ${formatear(Math.ceil(d.pedido), 0)} ${d.unidad}, tienes ${formatear(Math.round(d.disponible), 0)} ${d.unidad}`;
  // BL-T9-CIERRE (respuesta 1a de la revisión de F9): a medio acelerador se dice con cuánto acelerador y si a fondo sube.
  if (a.acelerador === undefined) return base;
  const pct = `${formatear(Math.round(a.acelerador * 100), 0)} %`;
  const fondo = a.aFondoSube ? 'a fondo sí sube' : `a fondo tampoco (${formatear(Math.round(a.disponibleAFondo ?? 0), 0)} ${d.unidad})`;
  return `${base} con el acelerador al ${pct}; ${fondo}`;
}

/** El aviso de la barra de energía: «Quedan N min» mientras hay carga, «Batería vacía» en 0 Wh. */
export interface AvisoEnergia {
  tipo: 'quedan' | 'vacia';
  texto: string;
  /** Segundos de empuje a pleno que quedan (null si vacía). */
  segundos: number | null;
}

export interface DatosVuelo {
  /** false en un vehículo sin propulsor (un carro con motor de cilindros): el HUD de vuelo solo lleva los avisos de capacidad. */
  conVuelo: boolean;
  altitud: Cifra;
  velocidadVertical: Cifra;
  /** Grados que el vehículo está inclinado respecto a la vertical (0° es derecho). */
  inclinacion: Cifra;
  empujePeso: Cifra;
  /** La altitud más alta de esta prueba, medida (D-28). */
  alcanzada: Cifra;
  /** La altitud máxima estimada «si vuela recto» (D-28): la de la hoja, para ponerla junto a la alcanzada. */
  estimada: Cifra;
  energia: {
    cifra: Cifra;
    /** De 0 a 1, o null si el vehículo no tiene capacidad de batería. */
    fraccion: number | null;
    baja: boolean;
    /** true con la batería en 0 Wh: el HUD esconde el empuje/peso. */
    vacia: boolean;
    aviso: AvisoEnergia | null;
  };
  /** «Motor ahogado» y «Rueda patina», con el par pedido y el que aguanta. */
  capacidad: AvisoCapacidad[];
  /** «Sin combustible» y «Motor sin camino a las ruedas», con cuántos motores. */
  tren: AvisoTren[];
  /** «Falta fuerza: necesitas X N·m, tienes Y N·m» (D-36), o null si no hay atasco en una cuesta. Ausente en lecturas sin seguidor. */
  faltaFuerza?: AvisoFaltaFuerza | null;
  /** Los mecanismos y el banco (F4): una línea por actuador con grupo, sus avisos y las medidas del banco. Ausente si el vehículo no tiene actuadores ni banco. */
  mecanismos?: DatosMecanismos;
}

export interface EntradaVuelo {
  telemetria: Pick<Telemetria, 'altitudM'> & Partial<Pick<Telemetria, 'inclinacionGrados'>>;
  velocidadVerticalMs: number;
  /** La altitud más alta de la prueba, en m (si falta, la de ahora). */
  altitudMaxM?: number;
  balance: Pick<BalanceEnergia, 'cargaTotalWh' | 'capacidadTotalWh'>;
  /** `tiempoEmpuje` y `altitudMax` son opcionales: sin ellos no hay «Quedan N min» ni altitud estimada. */
  hoja: Pick<HojaStats, 'empujePeso'> & Partial<Pick<HojaStats, 'tiempoEmpuje' | 'altitudMax'>>;
  conVuelo?: boolean;
  /** El aviso «Falta fuerza» de esta lectura (lo calcula el seguidor, que lleva el tiempo atascado). */
  faltaFuerza?: AvisoFaltaFuerza | null;
}

/** «Quedan 3 min» o, bajo el minuto, «Quedan 40 s»: el tiempo de empuje a pleno que queda, redondeado como se lee. */
export function textoQuedan(segundos: number): string {
  return segundos >= 60 ? `Quedan ${Math.max(1, Math.round(segundos / 60))} min` : `Quedan ${Math.max(1, Math.round(segundos))} s`;
}

/** Las cifras del HUD de vuelo para un instante. */
export function datosVuelo(e: EntradaVuelo): DatosVuelo {
  const capacidad = e.balance.capacidadTotalWh;
  const fraccion = capacidad > 0 ? Math.max(0, Math.min(1, e.balance.cargaTotalWh / capacidad)) : null;
  const vacia = capacidad > 0 && e.balance.cargaTotalWh <= BATERIA_VACIA_WH;
  const ep = e.hoja.empujePeso;
  // -0,0 m/s no se muestra: un temblor de menos de 0,05 m/s es 0.
  const vv = Math.abs(e.velocidadVerticalMs) < 0.05 ? 0 : e.velocidadVerticalMs;
  const incl = e.telemetria.inclinacionGrados;
  const tiempoTotalS = e.hoja.tiempoEmpuje?.valor ?? null;
  const est = e.hoja.altitudMax;
  let aviso: AvisoEnergia | null = null;
  if (vacia) aviso = { tipo: 'vacia', texto: 'Batería vacía', segundos: null };
  else if (capacidad > 0 && fraccion !== null && tiempoTotalS !== null && Number.isFinite(tiempoTotalS)) {
    const segundos = tiempoTotalS * fraccion;
    aviso = { tipo: 'quedan', texto: textoQuedan(segundos), segundos };
  }
  return {
    conVuelo: e.conVuelo ?? true,
    altitud: {
      nombre: 'Altitud',
      valor: e.telemetria.altitudM,
      unidad: 'm',
      estimada: false,
      decimales: 0,
      queLaMueve: 'Sube mientras el empuje supera al peso; baja si el empuje cae o se acaba la energía.',
    },
    velocidadVertical: {
      nombre: 'Velocidad vertical',
      valor: vv,
      unidad: 'm/s',
      estimada: false,
      decimales: 1,
      queLaMueve: 'Sube con más empuje que peso; es negativa cuando el vehículo cae y se frena con el arrastre del aire.',
    },
    inclinacion: {
      nombre: 'Inclinación',
      valor: incl === undefined || !Number.isFinite(incl) ? null : incl,
      unidad: '°',
      estimada: false,
      decimales: 0,
      queLaMueve: 'Sube al cabecear o guiñar el empuje; baja al enderezar con el cabeceo contrario o con aletas más grandes. Inclinado, la altitud que alcanzas es menor.',
      ...(incl === undefined || !Number.isFinite(incl) ? { motivo: 'sin lectura de inclinación' } : {}),
    },
    empujePeso: {
      nombre: 'Empuje / peso',
      valor: ep.valor,
      unidad: ep.unidad,
      estimada: true,
      decimales: ep.decimales,
      queLaMueve: ep.queLaMueve,
      ...(ep.valor === null ? { motivo: ep.motivo ?? 'no hay empuje' } : {}),
    },
    alcanzada: {
      nombre: 'Altitud alcanzada',
      valor: Math.max(e.altitudMaxM ?? 0, e.telemetria.altitudM),
      unidad: 'm',
      estimada: false,
      decimales: 0,
      queLaMueve: 'Sube cuando pasas tu punto más alto de esta prueba; no baja hasta que reinicias. Inclinarte la deja por debajo de la estimada.',
    },
    estimada: {
      nombre: est?.nombre ?? 'Altitud máxima si vuela recto',
      valor: est?.valor ?? null,
      unidad: est?.unidad ?? 'm',
      estimada: true,
      decimales: est?.decimales ?? 0,
      queLaMueve: est?.queLaMueve ?? 'Supone que el cohete sube derecho: inclinarse la baja.',
      ...(est?.valor === null || est === undefined ? { motivo: est?.motivo ?? 'sin estimación' } : {}),
    },
    energia: {
      cifra: {
        nombre: 'Energía restante',
        valor: capacidad > 0 ? e.balance.cargaTotalWh : null,
        unidad: 'Wh',
        estimada: false,
        decimales: 0,
        queLaMueve: 'Baja con el empuje que gasta cada propulsor; sube con baterías de más capacidad.',
        ...(capacidad > 0 ? {} : { motivo: 'no hay baterías' }),
      },
      fraccion,
      baja: fraccion !== null && fraccion <= UMBRAL_ENERGIA_BAJA,
      vacia,
      aviso,
    },
    capacidad: avisosDeCapacidad(e.telemetria),
    tren: avisosDeTren(e.telemetria),
    faltaFuerza: e.faltaFuerza ?? null,
  };
}

/** La hoja que el seguidor guarda: lo que no cambia mientras se vuela. */
export type HojaVuelo = Pick<HojaStats, 'empujePeso' | 'tiempoEmpuje' | 'altitudMax'>;

/**
 * Sigue una prueba: guarda la hoja del vehículo (empuje/peso, tiempo de empuje y altitud estimada no cambian al volar), la velocidad vertical y
 * la altitud más alta alcanzada (D-28). La altitud alcanzada se reinicia cuando el vehículo reaparece en el inicio: se nota por un salto imposible
 * de altitud o porque la energía vuelve a subir (un cohete que reaparece trae las baterías llenas).
 */
export class SeguidorVuelo {
  private readonly vertical = new SeguidorVertical();
  private altitudMaxM = 0;
  private cargaWh: number | null = null;
  private readonly faltaFuerza: DetectorFaltaFuerza | null;

  constructor(
    private readonly hoja: HojaVuelo,
    /** false: sin propulsor (solo avisos de capacidad). */
    readonly conVuelo = true,
    /** Masa, radio y par en las ruedas del vehículo para el aviso «Falta fuerza» (D-36); sin ellos no hay aviso. */
    cuesta?: DatosCuesta,
    /** Los mecanismos del vehículo y su banco (F4): sin él no hay líneas de actuador ni avisos de mecanismo. */
    private readonly mecanismos: SeguidorMecanismos | null = null,
  ) {
    this.faltaFuerza = cuesta ? new DetectorFaltaFuerza(cuesta) : null;
  }

  /**
   * Una lectura del HUD. `acelerador` es la fracción del eje `acelerar` de la entrada (de -1 a 1), que llega como dato: sin él (o en 0) no hay
   * aviso «Falta fuerza», que solo sale a fondo.
   */
  leer(
    telemetria: Pick<Telemetria, 'altitudM'> & Partial<Pick<Telemetria, 'inclinacionGrados' | 'velocidadKmh' | 'actuadores' | 'ejesBanco' | 'transmisiones'>>,
    balance: Pick<BalanceEnergia, 'cargaTotalWh' | 'capacidadTotalWh'>,
    ahoraMs: number,
    acelerador = 0,
  ): DatosVuelo {
    const v = this.vertical.actualizar(telemetria.altitudM, ahoraMs);
    const recargo = this.cargaWh !== null && balance.cargaTotalWh > this.cargaWh + 1;
    const reaparecio = this.vertical.huboSalto || recargo;
    this.altitudMaxM = reaparecio ? telemetria.altitudM : Math.max(this.altitudMaxM, telemetria.altitudM);
    this.cargaWh = balance.cargaTotalWh;
    if (reaparecio) {
      this.faltaFuerza?.reiniciar();
      this.mecanismos?.reiniciar();
    }
    const faltaFuerza =
      this.faltaFuerza?.leer({ acelerador, inclinacionGrados: telemetria.inclinacionGrados ?? NaN, velocidadKmh: telemetria.velocidadKmh ?? NaN, velocidadVerticalMs: v, ahoraMs, ...(telemetria.transmisiones ? { transmisiones: telemetria.transmisiones } : {}) }) ?? null;
    const datos = datosVuelo({ telemetria, velocidadVerticalMs: v, altitudMaxM: this.altitudMaxM, balance, hoja: this.hoja, conVuelo: this.conVuelo, faltaFuerza });
    if (this.mecanismos) datos.mecanismos = this.mecanismos.leer(telemetria, ahoraMs);
    return datos;
  }
}

/**
 * El seguidor de la prueba: con un propulsor lleva el HUD de vuelo completo; con un motor de cilindros (y sin propulsor) solo los avisos de capacidad
 * («Motor ahogado», «Rueda patina»); sin ninguno de los dos, null (el HUD del carro eléctrico no cambia).
 */
export function crearSeguidorVuelo(grafo: GrafoVehiculo, def: BuscarDef): SeguidorVuelo | null {
  const vuelo = tienePropulsor(grafo, def);
  if (!vuelo && !tieneMotorCilindros(grafo, def)) return null;
  const hoja = calcularHojaCarro(grafo, def);
  return new SeguidorVuelo(hoja, vuelo, datosCuesta(grafo, def, hoja), seguidorDeMecanismos(grafo, def));
}

/**
 * El seguidor de los avisos para un vehículo que no tiene HUD de vuelo (`crearSeguidorVuelo` da `null`: un carro eléctrico): solo lleva los avisos
 * de la física («Motor ahogado», «Rueda patina», «Sin combustible», «Motor sin camino a las ruedas»), así salen en el HUD de manejo de todo vehículo.
 */
export function crearSeguidorAvisos(grafo: GrafoVehiculo, def: BuscarDef): SeguidorVuelo {
  const hoja = calcularHojaCarro(grafo, def);
  return new SeguidorVuelo(hoja, false, datosCuesta(grafo, def, hoja), seguidorDeMecanismos(grafo, def));
}

/** El seguidor de los mecanismos y del banco de un vehículo (D-39, D-44): con los nombres de sus piezas para las filas del banco. */
export function seguidorDeMecanismos(grafo: GrafoVehiculo, def: BuscarDef): SeguidorMecanismos {
  const nombres = new Map(grafo.piezas.map((p) => [p.uid, def(p.tipo)?.nombre ?? p.tipo] as const));
  return new SeguidorMecanismos(infoActuadores(grafo, def), nombres, textoDeAvisosFisica(grafo, def));
}

/** El HTML de los avisos de capacidad, del tren y «Falta fuerza» (vacío si no hay ninguno). */
export function htmlAvisosCapacidad(avisos: AvisoCapacidad[], tren: AvisoTren[] = [], faltaFuerza: AvisoFaltaFuerza | null = null): string {
  if (avisos.length === 0 && tren.length === 0 && !faltaFuerza) return '';
  const falta = faltaFuerza
    ? [
        `<p class="bl-alerta bl-alerta--falta-fuerza" role="status" data-prueba="aviso-falta-fuerza" data-tipo="falta-fuerza"${
          faltaFuerza.deficit ? ` data-pedido-nm="${Math.ceil(faltaFuerza.deficit.pedido)}" data-disponible-nm="${Math.round(faltaFuerza.deficit.disponible)}"` : ''
        } data-mueve="${escapar(faltaFuerza.queLoMueve)}" title="${escapar(faltaFuerza.titulo + '. ' + faltaFuerza.queLoMueve)}">${escapar(textoFaltaFuerza(faltaFuerza))}</p>`,
      ]
    : [];
  const capacidad = avisos.map(
    (a) => `<p class="bl-alerta bl-alerta--${a.tipo}" role="status" data-prueba="aviso-capacidad" data-tipo="${a.tipo}" data-mueve="${escapar(a.queLoMueve)}" title="${escapar(a.titulo + '. ' + a.queLoMueve)}">${escapar(textoAvisoCapacidad(a))}</p>`,
  );
  const delTren = tren.map(
    (a) => `<p class="bl-alerta bl-alerta--${a.tipo}" role="status" data-prueba="aviso-tren" data-tipo="${a.tipo}" data-mueve="${escapar(a.queLoMueve)}" title="${escapar(a.titulo + '. ' + a.queLoMueve)}">${escapar(textoAvisoTren(a))}</p>`,
  );
  return `<div class="bl-vuelo__alertas" data-prueba="avisos-capacidad">${[...falta, ...capacidad, ...delTren].join('')}</div>`;
}

/** El HTML de una altitud en la línea de apogeo: nombre corto, valor con su unidad y «≈» si es estimada; «—» con su motivo. */
function htmlAltitudLinea(c: Cifra, corto: string, clase: string): string {
  const valor = c.valor === null ? '—' : `${c.estimada ? '<span class="bl-cifra__estimada" title="Estimada con fórmulas, sin simular">≈</span>' : ''}<span class="bl-cifra__numero">${formatear(c.valor, c.decimales)}</span> <span class="bl-cifra__unidad">${escapar(c.unidad)}</span>`;
  const motivo = c.valor === null && c.motivo ? ` <span class="bl-cifra__motivo">${escapar(c.motivo)}</span>` : '';
  return `<span class="bl-vuelo__linea ${clase}" data-mueve="${escapar(c.queLaMueve)}" title="${escapar(c.nombre + '. ' + c.queLaMueve)}"><span class="bl-cifra__nombre">${escapar(corto)}</span> <span class="bl-cifra__valor">${valor}</span>${motivo}</span>`;
}

/** El HTML del HUD de vuelo: cuatro cifras, la altitud alcanzada junto a la estimada, la barra de energía con su aviso y los avisos de capacidad. */
export function htmlHudVuelo(d: DatosVuelo): string {
  const alertas = htmlAvisosCapacidad(d.capacidad, d.tren, d.faltaFuerza ?? null) + (d.mecanismos ? htmlMecanismos(d.mecanismos) : '');
  if (!d.conVuelo) return alertas;
  const cifra = (c: Cifra) => htmlCifra(c, { conDetalle: false, clase: 'bl-hud__cifra', nombreCorto: true, anchoNumero: anchoNumeroCh(c) });
  const e = d.energia;
  const pct = e.fraccion === null ? null : Math.round(e.fraccion * 100);
  const valor = e.cifra.valor === null ? '—' : `${formatear(e.cifra.valor, 0)} <span class="bl-cifra__unidad">Wh</span> · ${pct} <span class="bl-cifra__unidad">%</span>`;
  const motivo = e.cifra.valor === null && e.cifra.motivo ? `<span class="bl-cifra__motivo">${escapar(e.cifra.motivo)}</span>` : '';
  // Con la batería en 0 Wh el empuje/peso ya no dice nada: se esconde (el dato sigue en `d.empujePeso`).
  const cifras = [d.altitud, d.velocidadVertical, d.inclinacion, ...(e.vacia ? [] : [d.empujePeso])].map(cifra).join('');
  const aviso = e.aviso
    ? `<span class="bl-vuelo__aviso bl-vuelo__aviso--${e.aviso.tipo}" role="status" data-prueba="aviso-energia" data-tipo="${e.aviso.tipo}" title="${escapar(e.aviso.tipo === 'vacia' ? 'Sin energía el propulsor no empuja. Reinicia (R) o vuelve al taller para cargar la batería.' : 'Cuánto empuje a pleno te queda con la energía de ahora; baja al empujar, sube con baterías más grandes.')}">${escapar(e.aviso.texto)}</span>`
    : '';
  return `<div class="bl-vuelo__cifras" data-prueba="cifras-vuelo">${cifras}</div>
    <div class="bl-vuelo__apogeo" data-prueba="apogeo-vuelo">${htmlAltitudLinea(d.alcanzada, 'Alcanzada', 'bl-vuelo__alcanzada')}${htmlAltitudLinea(d.estimada, 'Si vuela recto', 'bl-vuelo__estimada')}</div>
    <div class="bl-vuelo__energia${e.baja || e.vacia ? ' bl-vuelo__energia--baja' : ''}" data-prueba="energia-vuelo" data-mueve="${escapar(e.cifra.queLaMueve)}" title="${escapar(e.cifra.nombre + '. ' + e.cifra.queLaMueve)}">
      <span class="bl-cifra__nombre bl-cifra__nombre--largo">${escapar(e.cifra.nombre)}</span><span class="bl-cifra__nombre bl-cifra__nombre--corto" aria-hidden="true">${escapar(nombreCorto(e.cifra.nombre))}</span>
      <span class="bl-vuelo__medidor" role="meter" aria-label="${escapar(e.cifra.nombre)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct ?? 0}"><span class="bl-vuelo__relleno" style="width:${pct ?? 0}%"></span></span>
      <span class="bl-cifra__valor">${valor}</span>
      ${aviso}${motivo}
    </div>${alertas}`;
}
