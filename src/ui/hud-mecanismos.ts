// Nodo `interfaz-informacion` (D-35, D-39, D-44): lo que el HUD dice de los mecanismos y del banco de pruebas. Puro (sin DOM) para probarlo en Node.
// - Una línea por actuador con grupo: su posición en ° o m, adónde va y si llegó (el ángulo del alerón se lee aquí).
// - Los avisos «sin fuerza», «objetivo recortado» y «sin energía», cada uno con su cifra y la pieza que resaltar.
// - Las medidas del banco (rpm, N·m, kW) por eje.
// Toda cifra lleva unidad y dice qué la sube o la baja (RD-10); lo que no se puede calcular sale «—» con su motivo.
import type { Uid } from '../contratos/comunes';
import type { EstadoActuador, Telemetria } from '../contratos/fisica';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { configuracionDeActuador } from '../stats/mecanismo';
import type { BuscarDef } from '../vehiculo/geometria';
import { escapar, formatear } from './cifras';

/** Desde esta fracción de su esfuerzo máximo, un mecanismo se marca en amarillo (D-35, igual que el resto de las piezas). */
export const UMBRAL_AMARILLO_MECANISMO = 0.8;
/** Cuánto debe durar una situación (sin fuerza, sin energía) antes de avisarla: un mecanismo que arranca no está «sin fuerza». */
export const ESPERA_AVISO_MS = 400;
/** Bajo esta fracción de su velocidad máxima, un mecanismo que no llegó se considera detenido. */
const FRACCION_DETENIDO = 0.05;
/** Por debajo de esta fracción de su esfuerzo máximo, el motor del mecanismo no está empujando. */
const FRACCION_SIN_EMPUJE = 0.02;
/** Cuántas líneas de actuador caben en el HUD; el resto se cuenta en «+N». */
export const MAX_LINEAS_ACTUADOR = 3;

export interface InfoActuador {
  uid: Uid;
  /** El nombre de la pieza; con dos iguales lleva su número («Bisagra con motor 2»). */
  nombre: string;
  tipo: 'bisagra-motor' | 'piston';
  grupo: number | null;
  recorrido: [number, number];
  velocidadMax: number;
  reposo: number;
  activo: number;
  unidad: '°' | 'm';
  unidadEsfuerzo: 'N·m' | 'N';
  decimales: number;
}

/** Los actuadores del grafo con lo que el HUD necesita de cada uno. */
export function infoActuadores(grafo: GrafoVehiculo, def: BuscarDef): InfoActuador[] {
  const cuenta = new Map<string, number>();
  for (const p of grafo.piezas) if (def(p.tipo)?.actuador) cuenta.set(p.tipo, (cuenta.get(p.tipo) ?? 0) + 1);
  const visto = new Map<string, number>();
  const lista: InfoActuador[] = [];
  for (const p of grafo.piezas) {
    const d = def(p.tipo);
    const a = d?.actuador;
    if (!d || !a) continue;
    const n = (visto.get(p.tipo) ?? 0) + 1;
    visto.set(p.tipo, n);
    const c = configuracionDeActuador(p, a);
    const bisagra = a.tipo === 'bisagra-motor';
    lista.push({
      uid: p.uid,
      nombre: (cuenta.get(p.tipo) ?? 0) > 1 ? `${d.nombre} ${n}` : d.nombre,
      tipo: a.tipo,
      grupo: c.grupo,
      recorrido: [a.recorrido[0], a.recorrido[1]],
      velocidadMax: a.velocidadMax,
      reposo: c.reposo,
      activo: c.activo,
      unidad: bisagra ? '°' : 'm',
      unidadEsfuerzo: bisagra ? 'N·m' : 'N',
      decimales: bisagra ? 0 : 2,
    });
  }
  return lista;
}

export interface LineaActuador {
  uid: Uid;
  nombre: string;
  grupo: number | null;
  posicion: number | null;
  objetivo: number | null;
  unidad: '°' | 'm';
  decimales: number;
  llego: boolean;
  /** `rojo` si se queda sin llegar; `amarillo` si usa desde el 80 % de su esfuerzo máximo; vacío si va holgado. */
  nivel: 'rojo' | 'amarillo' | null;
  /** Una línea que dice por qué o qué lo mueve (title). */
  queLoMueve: string;
}

export type TipoAvisoMecanismo = 'sin-fuerza' | 'objetivo-recortado' | 'sin-energia';

export interface AvisoMecanismo {
  tipo: TipoAvisoMecanismo;
  uid: Uid;
  nombre: string;
  nivel: 'rojo' | 'amarillo';
  /** «Sin fuerza: Bisagra con motor se queda en 38 ° de 90 ° · usa 200 de 200 N·m». */
  texto: string;
  queLoMueve: string;
}

export interface FilaBanco {
  uid: Uid;
  nombre: string;
  rpm: number;
  parNm: number;
  potenciaKW: number;
}

export interface DatosMecanismos {
  lineas: LineaActuador[];
  avisos: AvisoMecanismo[];
  banco: FilaBanco[] | null;
  /** Las piezas a resaltar en el visor mientras dure cada aviso o límite. */
  resaltadas: { uid: Uid; nivel: 'rojo' | 'amarillo' }[];
}

export const QUE_MUEVE_MECANISMO: Record<TipoAvisoMecanismo, string> = {
  'sin-fuerza':
    'Sube cuando la carga (una puerta pesada, un brazo largo) pide más esfuerzo del que da el mecanismo; baja con una carga más liviana o un mecanismo más fuerte. El mecanismo se queda donde llega; nada se rompe.',
  'objetivo-recortado': 'Sube cuando reposo o activo piden más que el recorrido de la pieza; baja al elegir un valor dentro del recorrido en «Ajustar». El mecanismo va al límite.',
  'sin-energia': 'Sube cuando al mecanismo no le llega energía (sin cable a una batería, o la batería vacía); baja al cablearlo a una batería con carga. Queda quieto.',
};

const QUE_MUEVE_POSICION =
  'Sube hacia el objetivo mientras el mecanismo tenga fuerza y energía; vuelve a reposo al soltar (modo mantener) o con otra pulsación (modo alternar).';
const QUE_MUEVE_RPM = 'Sube con más par del motor y menos freno en el eje; baja al frenar el eje o soltar el acelerador.';
const QUE_MUEVE_PAR = 'Sube cuando el freno del banco aguanta más el giro; baja al aflojarlo o con un motor más débil.';
const QUE_MUEVE_POTENCIA = 'Es par × rpm ÷ 9.549: sube con cualquiera de los dos y baja si uno cae.';

const redondeo = (x: number, d: number) => Math.round(x * 10 ** d) / 10 ** d;
const dentro = (v: number, [min, max]: [number, number]) => Math.min(max, Math.max(min, v));

function textoPos(info: InfoActuador, valor: number): string {
  return `${formatear(valor, info.decimales)} ${info.unidad}`;
}

/**
 * Sigue los mecanismos de una prueba. Guarda cuánto lleva cada actuador sin llegar (con el tiempo que le da el HUD) para no avisar «sin fuerza» a un mecanismo que apenas arranca.
 * La telemetría de actuadores y de banco es opcional (`Telemetria.actuadores`, `Telemetria.ejesBanco`): sin ella no hay líneas ni filas.
 */
export class SeguidorMecanismos {
  private readonly desde = new Map<string, { tipo: TipoAvisoMecanismo; ms: number }>();
  private readonly porUid: Map<Uid, InfoActuador>;

  constructor(
    private readonly info: InfoActuador[],
    /** Nombre de cada pieza del vehículo por uid (para las filas del banco). */
    private readonly nombres: Map<Uid, string> = new Map(),
  ) {
    this.porUid = new Map(info.map((i) => [i.uid, i]));
  }

  /** ¿Hay algo que mostrar en este vehículo? (actuadores con grupo). */
  get hayActuadores(): boolean {
    return this.info.length > 0;
  }

  reiniciar(): void {
    this.desde.clear();
  }

  leer(telemetria: Pick<Telemetria, 'actuadores' | 'ejesBanco'> | null | undefined, ahoraMs: number): DatosMecanismos {
    const estados = telemetria?.actuadores ?? [];
    const lineas: LineaActuador[] = [];
    const avisos: AvisoMecanismo[] = [];
    for (const e of estados) {
      const info = this.porUid.get(e.uid);
      if (!info) continue;
      const linea = this.lineaDe(info, e);
      const aviso = this.avisoDe(info, e, ahoraMs);
      if (aviso) {
        avisos.push(aviso);
        linea.nivel = aviso.nivel === 'rojo' ? 'rojo' : (linea.nivel ?? 'amarillo');
      }
      // Un actuador con el objetivo recortado también lleva su aviso, aunque llegue.
      const recorte = this.recorteDe(info, e);
      if (recorte) {
        avisos.push(recorte);
        linea.nivel ??= 'amarillo';
      }
      if (info.grupo !== null) lineas.push(linea);
      else if (linea.nivel === 'rojo' || aviso || recorte) lineas.push(linea);
    }
    const banco = telemetria?.ejesBanco ? telemetria.ejesBanco.map((f) => ({ uid: f.uid, nombre: this.nombres.get(f.uid) ?? f.uid, rpm: f.rpm, parNm: f.parNm, potenciaKW: f.potenciaKW })) : null;
    const resaltadas = [
      ...avisos.map((a) => ({ uid: a.uid, nivel: a.nivel })),
      ...lineas.filter((l) => l.nivel && !avisos.some((a) => a.uid === l.uid)).map((l) => ({ uid: l.uid, nivel: l.nivel! })),
    ];
    return { lineas, avisos, banco, resaltadas };
  }

  private lineaDe(info: InfoActuador, e: EstadoActuador): LineaActuador {
    const fraccion = e.esfuerzoMax > 0 ? Math.abs(e.esfuerzo) / e.esfuerzoMax : 0;
    return {
      uid: info.uid,
      nombre: info.nombre,
      grupo: info.grupo,
      posicion: Number.isFinite(e.posicion) ? e.posicion : null,
      objetivo: Number.isFinite(e.objetivo) ? e.objetivo : null,
      unidad: info.unidad,
      decimales: info.decimales,
      llego: e.llego,
      nivel: fraccion >= UMBRAL_AMARILLO_MECANISMO ? 'amarillo' : null,
      queLoMueve: QUE_MUEVE_POSICION,
    };
  }

  /** `sin-fuerza` y `sin-energia` solo avisan cuando llevan `ESPERA_AVISO_MS` sin cambiar. */
  private avisoDe(info: InfoActuador, e: EstadoActuador, ahoraMs: number): AvisoMecanismo | null {
    const detenido = !e.llego && Math.abs(e.velocidad) <= info.velocidadMax * FRACCION_DETENIDO;
    const sinEmpuje = Math.abs(e.esfuerzo) <= e.esfuerzoMax * FRACCION_SIN_EMPUJE;
    const tipo: TipoAvisoMecanismo | null = !detenido ? null : sinEmpuje ? 'sin-energia' : Math.abs(e.esfuerzo) >= e.esfuerzoMax * 0.95 ? 'sin-fuerza' : null;
    const previo = this.desde.get(e.uid);
    if (!tipo) {
      this.desde.delete(e.uid);
      return null;
    }
    const desde = previo && previo.tipo === tipo ? previo.ms : ahoraMs;
    this.desde.set(e.uid, { tipo, ms: desde });
    if (ahoraMs - desde < ESPERA_AVISO_MS) return null;
    if (tipo === 'sin-fuerza') {
      return {
        tipo,
        uid: info.uid,
        nombre: info.nombre,
        nivel: 'rojo',
        texto: `Sin fuerza: ${info.nombre} se queda en ${textoPos(info, e.posicion)} de ${textoPos(info, e.objetivo)} · usa ${formatear(Math.abs(e.esfuerzo), 0)} de ${formatear(e.esfuerzoMax, 0)} ${info.unidadEsfuerzo}`,
        queLoMueve: QUE_MUEVE_MECANISMO[tipo],
      };
    }
    return {
      tipo,
      uid: info.uid,
      nombre: info.nombre,
      nivel: 'amarillo',
      texto: `Sin energía: ${info.nombre} queda quieto en ${textoPos(info, e.posicion)}`,
      queLoMueve: QUE_MUEVE_MECANISMO[tipo],
    };
  }

  /** Reposo o activo que piden más que el recorrido: la física los recorta, y el objetivo de ahora es el límite. */
  private recorteDe(info: InfoActuador, e: EstadoActuador): AvisoMecanismo | null {
    for (const pedido of [info.activo, info.reposo]) {
      if (pedido >= info.recorrido[0] && pedido <= info.recorrido[1]) continue;
      const limite = dentro(pedido, info.recorrido);
      if (Math.abs(e.objetivo - limite) > 1e-6) continue;
      return {
        tipo: 'objetivo-recortado',
        uid: info.uid,
        nombre: info.nombre,
        nivel: 'amarillo',
        texto: `Objetivo recortado: ${info.nombre} pedía ${textoPos(info, pedido)} y va a ${textoPos(info, limite)}`,
        queLoMueve: QUE_MUEVE_MECANISMO['objetivo-recortado'],
      };
    }
    return null;
  }
}

// ——— HTML ———

/** La línea de un actuador: «[1] Bisagra con motor · 37 ° → 90 ° · en camino». */
export function htmlLineaActuador(l: LineaActuador): string {
  const pos = l.posicion === null ? '—' : `${formatear(redondeo(l.posicion, l.decimales), l.decimales)}`;
  const obj = l.objetivo === null ? '—' : `${formatear(redondeo(l.objetivo, l.decimales), l.decimales)}`;
  const estado = l.llego ? 'llegó' : 'en camino';
  const nivel = l.nivel ? ` bl-mec__linea--${l.nivel}` : '';
  return `<p class="bl-mec__linea${nivel}" data-prueba="linea-actuador" data-uid="${escapar(l.uid)}" data-grupo="${l.grupo ?? ''}" data-llego="${l.llego}" data-mueve="${escapar(l.queLoMueve)}" title="${escapar(l.nombre + '. ' + l.queLoMueve)}">
    <span class="bl-mec__grupo" aria-label="Grupo ${l.grupo ?? 'ninguno'}">${l.grupo ?? '—'}</span>
    <span class="bl-mec__nombre">${escapar(l.nombre)}</span>
    <span class="bl-mec__valor"><span class="bl-cifra__numero">${pos}</span> <span class="bl-cifra__unidad">${l.unidad}</span> → <span class="bl-cifra__numero">${obj}</span> <span class="bl-cifra__unidad">${l.unidad}</span></span>
    <span class="bl-mec__estado">${estado}</span></p>`;
}

export function htmlAvisoMecanismo(a: AvisoMecanismo): string {
  return `<p class="bl-alerta bl-alerta--mecanismo bl-alerta--${a.nivel}" role="status" data-prueba="aviso-mecanismo" data-tipo="${a.tipo}" data-uid="${escapar(a.uid)}" data-mueve="${escapar(a.queLoMueve)}" title="${escapar(a.queLoMueve)}">${escapar(a.texto)}</p>`;
}

/** Las medidas del banco: una fila por eje con rpm, N·m y kW. */
export function htmlBanco(filas: FilaBanco[]): string {
  const cuerpo = filas.length
    ? filas
        .map(
          (f) => `<tr data-prueba="banco-fila" data-uid="${escapar(f.uid)}">
        <th scope="row">${escapar(f.nombre)}</th>
        <td data-mueve="${escapar(QUE_MUEVE_RPM)}" title="${escapar(QUE_MUEVE_RPM)}"><span class="bl-cifra__numero" data-campo="rpm">${formatear(f.rpm, 0)}</span> <span class="bl-cifra__unidad">rpm</span></td>
        <td data-mueve="${escapar(QUE_MUEVE_PAR)}" title="${escapar(QUE_MUEVE_PAR)}"><span class="bl-cifra__numero" data-campo="par">${formatear(f.parNm, 1)}</span> <span class="bl-cifra__unidad">N·m</span></td>
        <td data-mueve="${escapar(QUE_MUEVE_POTENCIA)}" title="${escapar(QUE_MUEVE_POTENCIA)}"><span class="bl-cifra__numero" data-campo="potencia">${formatear(f.potenciaKW, 2)}</span> <span class="bl-cifra__unidad">kW</span></td></tr>`,
        )
        .join('')
    : `<tr><td colspan="4" class="bl-cifra__motivo">— sin ejes que medir: el banco mide un motor o un actuador conectado a la pieza anclada</td></tr>`;
  return `<div class="bl-banco" data-prueba="panel-banco" aria-label="Medidas del banco de pruebas"><table><thead><tr><th>Eje</th><th>Giro</th><th>Par</th><th>Potencia</th></tr></thead><tbody>${cuerpo}</tbody></table></div>`;
}

/** Todo lo de mecanismos y banco para el HUD: avisos (arriba), líneas de actuador y panel del banco. Vacío si no hay nada. */
export function htmlMecanismos(d: DatosMecanismos): string {
  const visibles = d.lineas.slice(0, MAX_LINEAS_ACTUADOR);
  const mas = d.lineas.length - visibles.length;
  const lineas = visibles.length
    ? `<div class="bl-mec" data-prueba="mecanismos-hud">${visibles.map(htmlLineaActuador).join('')}${mas > 0 ? `<p class="bl-mec__mas" data-prueba="mecanismos-mas">+${mas} más</p>` : ''}</div>`
    : '';
  const avisos = d.avisos.length ? `<div class="bl-vuelo__alertas bl-mec__avisos" data-prueba="avisos-mecanismo">${d.avisos.map(htmlAvisoMecanismo).join('')}</div>` : '';
  const banco = d.banco ? htmlBanco(d.banco) : '';
  return `${avisos}${lineas}${banco}`;
}

/** ¿Hay algo que mostrar? (para que el HUD de vuelo no se quede oculto cuando solo hay mecanismos o banco). */
export function hayDatosMecanismos(d: DatosMecanismos | undefined): boolean {
  return !!d && (d.lineas.length > 0 || d.avisos.length > 0 || d.banco !== null);
}
