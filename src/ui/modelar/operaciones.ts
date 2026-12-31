// Modelar de F11 (BL-T11-HOJAS): lo puro de las pestañas Malla, Combinar, Caja y Pincel (objetivos, campos, vista previa de una operación en mm).
// Lo usa el controlador (`controlador.ts`), que engancha el taller; se prueba sin escena.
import type { Uid } from '../../contratos/comunes';
import type { AccionesEntrada } from '../../contratos/entrada';
import type { DefinicionPieza } from '../../contratos/catalogo';
import type { PiezaColocada } from '../../contratos/vehiculo';
import type { AccionSeleccion, ClaseSubelemento, PestanaModelar, PestanaModelarF11, SeleccionSubelemento, SeleccionTaller } from '../../contratos/seleccion';
import { ETIQUETAS_F11, MOTIVO_NO_MOLDEABLE, NOMBRE_SUBELEMENTO, PASO_SUBELEMENTO_M, esMoldeable, pestanasModelarF11, piezasDe } from '../../contratos/seleccion';
import type { AjustePincel, CifrasMalla, IdArista, IdCara, IdVertice, MallaPieza, VerticeMm } from '../../contratos/malla';
import { PUNTOS_CAJA_POR_DEFECTO, idArista, nombreDeCara, normalDeCara, triangulosDeMalla } from '../../contratos/malla';
import { aMalla } from '../../catalogo/malla/nucleo/convertir';
import { subdividir } from '../../catalogo/malla/operaciones/poligonal';
import { quitarConGemela } from '../../editor/simetria';
import { sinConvexos } from '../../editor/malla';
import { combinarPiezas, operarConEspejo, vistaPreviaMoldear, type VistaPreviaPieza } from '../../editor/malla/booleanas';
import { barrerPieza, extruirPieza, huecoEnPieza } from '../../editor/malla/extruir';
import { vistaPreviaPoligonal, type OperacionPoligonal } from '../../editor/malla/poligonal';
import {
  AYUDA_CAJA_FUNCIONA,
  PASO_TECLA_CAJA_MM,
  aplicarCaja,
  cambiarPuntosPorEje,
  cancelarCaja,
  cifrasCaja,
  crearCajaControl,
  desplazarPuntoCaja,
  elegirPuntoCaja,
  lecturaPuntoCaja,
  moverPuntoCaja,
  siguientePuntoCaja,
  vistaPreviaCaja,
  type CifrasCaja,
  type EstadoCaja,
  type VistaPreviaCaja,
} from '../../editor/malla/caja';
import { SUBDIVIDIR_PINCEL, afinarPieza, empezarTrazo, mallaCruzaPlanoCentral, mallasEnTrazo, moverTrazo, soltarTrazo, vehiculoALocalMm, type EstadoTrazo } from '../../editor/malla/pinceles';
import { type ResultadoAccion } from '../../editor/seleccion';
import {
  acotarCampoPlano,
  camposMalosPlano,
  camposPlano,
  lecturaPlano,
  objetivoPlanoInicial,
  objetivosPlano,
  previaPlano,
  type PlanoEnCurso,
} from './corte-plano';
import {
  FUERZA_PINCEL,
  HojaModelarF11,
  NOMBRE_OPERACION,
  OPERACIONES_HOJA,
  RADIO_PINCEL_MM,
  type CampoHoja,
  type CifrasHoja,
  type EstadoHojaModelar,
  type IdOperacionHoja,
  type PestanaHojaF11,
} from './hoja-modelar';
import { DibujoModelar } from '../../render/caja-control';
import { DibujoPincel, reflejoEnX } from '../../render/pincel';
import type { TipoBooleana, TipoPincel } from '../../contratos/malla';

import type { Vec3 } from '../../contratos/comunes';
import type { GrafoVehiculo } from '../../contratos/vehiculo';
import type { PestanaHerramienta } from '../../contratos/seleccion';
import { nombrePieza } from '../../contratos/nombres';
import type { BuscarDef } from '../../vehiculo/geometria';
import type { ModeloVehiculo } from '../../vehiculo/modelo';
import type { Escena } from '../../render/escena';
import type { EditorSeleccion } from '../../editor/seleccion';


export const AVISO_UNA_VEZ_MALLA =
  'La pieza pasa a malla. Sus puntos se vuelven vértices al milímetro y ya no se estira con los cubos. Deshacer la devuelve como estaba. Te lo decimos una vez.';

/** Las cifras de una malla como las dibuja la hoja (`CifrasHoja`). null sin cifras. Pura. */
export function cifrasHoja(c: CifrasMalla | null | undefined): CifrasHoja | null {
  if (!c) return null;
  const r: CifrasHoja = {
    masaKg: c.masaKg,
    volumenM3: c.volumenM3,
    triangulos: c.triangulos,
    topeTriangulos: c.topeTriangulos,
    choque: c.choque === 'aproximado' ? 'aproximado' : c.choque === 'exacto' ? 'exacto' : 'sin-dato',
    piezasChoque: c.piezasChoque,
  };
  if (c.motivoSinDato) r.motivo = c.motivoSinDato;
  return r;
}

/** Una cara de la malla con su nombre («Cara de arriba»), su normal y su centro (mm, marco de la pieza). */
export interface CaraConNombre {
  id: IdCara;
  nombre: string;
  normal: Vec3;
  centroMm: Vec3;
}

/** Las caras de una malla con nombre; las que se repiten llevan su número («Cara de arriba 2»). Pura. */
export function carasConNombre(m: Pick<MallaPieza, 'vertices' | 'caras'>): CaraConNombre[] {
  const pos = new Map(m.vertices.map((v) => [v.id, v.p]));
  const cuenta = new Map<string, number>();
  return m.caras.map((c) => {
    const base = nombreDeCara(m, c.id);
    const k = (cuenta.get(base) ?? 0) + 1;
    cuenta.set(base, k);
    const centro: Vec3 = [0, 0, 0];
    for (const v of c.v) {
      const p = pos.get(v)!;
      for (let i = 0; i < 3; i++) centro[i] = centro[i]! + p[i]! / c.v.length;
    }
    return { id: c.id, nombre: k === 1 ? base : `${base} ${k}`, normal: normalDeCara(m, c.id) ?? [0, 1, 0], centroMm: centro };
  });
}

/** La cara que más mira hacia arriba (la de la tarea I), o null si no hay caras. Pura. */
export function caraDeArriba(m: Pick<MallaPieza, 'vertices' | 'caras'>): IdCara | null {
  let mejor: CaraConNombre | null = null;
  for (const c of carasConNombre(m)) if (!mejor || c.normal[1] > mejor.normal[1] + 1e-9 || (Math.abs(c.normal[1] - mejor.normal[1]) < 1e-9 && c.centroMm[1] > mejor.centroMm[1])) mejor = c;
  return mejor?.id ?? null;
}

/** Las aristas del borde de una cara («la vuelta» de esa cara). Pura. */
export function aristasDeCara(m: Pick<MallaPieza, 'caras'>, cara: IdCara): IdArista[] {
  const c = m.caras.find((x) => x.id === cara);
  if (!c) return [];
  return c.v.map((a, i) => idArista(a, c.v[(i + 1) % c.v.length]!));
}

/** Una operación abierta en la pestaña Malla: sobre qué pieza, sobre qué (`objetivo`) y sus medidas. */
export interface OpEnCurso {
  op: IdOperacionHoja;
  uid: Uid;
  /** «cara:3», «vuelta:3» (las aristas de la cara 3), «arista:1-2», «todas» o «sel» (lo elegido en la pieza). */
  objetivo: string;
  valores: Record<string, number>;
  atravesar: boolean;
  /** Solo la Cuchilla (BL-VR-9): su modo (Libre o Plano) y lo abierto del plano. Ausente = Libre. */
  plano?: PlanoEnCurso;
}

/** ¿Está la Cuchilla en modo Plano? */
export const enModoPlano = (o: Pick<OpEnCurso, 'op' | 'plano'>): o is Pick<OpEnCurso, 'op'> & { plano: PlanoEnCurso } => o.op === 'cuchilla' && o.plano?.modo === 'plano';

/** Las medidas de partida de cada operación (BL-P9 `Malla.md` 9 y la tarea I: hueco 100 mm, bisel 50 mm). */
export const VALORES_OPERACION: Record<IdOperacionHoja, Record<string, number>> = {
  hueco: { hondo: 100, margen: 100 },
  extruir: { largo: 140, margen: 0 },
  barrer: { largo: 500, desvio: 0 },
  bisel: { ancho: 50, tramos: 1 },
  bucle: { cortes: 1, donde: 50 },
  subdividir: { veces: 1 },
  cuchilla: { distancia: 0, inclinacion: 0 },
  dibujarCara: {},
};

const CAMPOS: Record<IdOperacionHoja, Omit<CampoHoja, 'valor'>[]> = {
  hueco: [
    { id: 'hondo', nombre: 'Hondo', unidad: 'mm', min: 1, max: 5000, paso: 10, queLoMueve: 'Más hondo resta más: la masa baja. Si llega a la cara de enfrente, elige Atravesar.' },
    { id: 'margen', nombre: 'Margen', unidad: 'mm', min: 0, max: 2000, paso: 10, queLoMueve: 'Más margen deja más borde alrededor del hueco: resta menos y la masa baja menos.' },
  ],
  extruir: [
    { id: 'largo', nombre: 'Largo', unidad: 'mm', min: 1, max: 5000, paso: 10, queLoMueve: 'Más largo suma más volumen: la masa sube.' },
    { id: 'margen', nombre: 'Margen', unidad: 'mm', min: 0, max: 2000, paso: 10, queLoMueve: 'Con margen, sale solo el centro de la cara (deja un borde): suma menos.' },
  ],
  barrer: [
    { id: 'largo', nombre: 'Largo', unidad: 'mm', min: 10, max: 5000, paso: 50, queLoMueve: 'Un trazo más largo suma más volumen: la masa sube.' },
    { id: 'desvio', nombre: 'Desvío al final', unidad: 'mm', min: -2000, max: 2000, paso: 50, queLoMueve: 'Curva el trazo hacia un lado; no cambia mucho la masa.' },
  ],
  bisel: [
    { id: 'ancho', nombre: 'Ancho', unidad: 'mm', min: 1, max: 1000, paso: 10, queLoMueve: 'Un bisel más ancho quita más esquina: la masa baja.' },
    { id: 'tramos', nombre: 'Tramos', unidad: 'tramos', min: 1, max: 8, paso: 1, queLoMueve: 'Más tramos redondean (sube los triángulos); 1 es un chaflán.' },
  ],
  bucle: [
    { id: 'cortes', nombre: 'Cortes', unidad: 'cortes', min: 1, max: 8, paso: 1, queLoMueve: 'Más cortes, más caras para moldear (sube los triángulos); la masa no cambia.' },
    { id: 'donde', nombre: 'Dónde', unidad: '%', min: 1, max: 99, paso: 5, queLoMueve: 'Corre el corte a lo largo de la arista (con un solo corte); la masa no cambia.' },
  ],
  subdividir: [{ id: 'veces', nombre: 'Veces', unidad: 'veces', min: 1, max: 3, paso: 1, queLoMueve: 'Cada vez parte cada cara en 4: sube los triángulos; la masa no cambia.' }],
  cuchilla: [],
  dibujarCara: [],
};

/** Los campos de una operación con sus valores. Pura. */
export function camposDe(o: Pick<OpEnCurso, 'op' | 'valores' | 'plano'>, malo: readonly string[] = []): CampoHoja[] {
  if (enModoPlano(o)) return o.plano.como === 'eje' ? camposPlano(o.valores).map((c) => (malo.includes(c.id) ? { ...c, malo: true } : c)) : [];
  return CAMPOS[o.op].map((c) => ({ ...c, valor: o.valores[c.id] ?? VALORES_OPERACION[o.op][c.id] ?? c.min, ...(malo.includes(c.id) ? { malo: true } : {}) }));
}

/** Acota un valor de un campo a su rango y su paso entero (mm, %, veces). Pura. */
export function acotarCampo(op: IdOperacionHoja, id: string, valor: number): number | null {
  if (op === 'cuchilla') return acotarCampoPlano(id, valor);
  const c = CAMPOS[op].find((x) => x.id === id);
  if (!c || !Number.isFinite(valor)) return null;
  return Math.min(c.max, Math.max(c.min, Math.round(valor)));
}

/** Sobre qué puede actuar cada operación, sin tocar la pieza: las caras por nombre, la vuelta de cada cara, sus aristas o todas. Pura. */
export function objetivosDe(op: IdOperacionHoja, m: Pick<MallaPieza, 'vertices' | 'caras'>): { id: string; nombre: string }[] {
  const caras = carasConNombre(m);
  if (op === 'hueco' || op === 'extruir' || op === 'barrer') return caras.map((c) => ({ id: `cara:${c.id}`, nombre: c.nombre }));
  if (op === 'subdividir') return [{ id: 'todas', nombre: 'Todas las caras' }, ...caras.map((c) => ({ id: `cara:${c.id}`, nombre: c.nombre }))];
  if (op === 'bisel') return caras.map((c) => ({ id: `vuelta:${c.id}`, nombre: `La vuelta de la ${c.nombre.toLowerCase()}` }));
  if (op === 'cuchilla') return objetivosPlano(caras);
  if (op === 'bucle') {
    const arriba = caraDeArriba(m);
    return arriba === null ? [] : aristasDeCara(m, arriba).map((a, i) => ({ id: `arista:${a}`, nombre: `Arista ${i + 1} de arriba` }));
  }
  return [];
}

/** El objetivo de partida: lo elegido en la pieza si sirve, si no la cara de arriba (o su vuelta, o su primera arista). Pura. */
export function objetivoInicial(op: IdOperacionHoja, m: Pick<MallaPieza, 'vertices' | 'caras'>, sub: SeleccionSubelemento | null): string {
  if (sub && claseQuePide(op) === sub.clase) return 'sel';
  if (sub && op === 'cuchilla' && sub.clase === 'vertice') return 'sel';
  if (sub && op === 'bisel' && sub.clase === 'cara') return 'sel';
  if (op === 'cuchilla') return objetivoPlanoInicial(sub?.clase === 'cara' && typeof sub.ids[0] === 'number' ? sub.ids[0] : null);
  const arriba = caraDeArriba(m);
  if (op === 'bisel') return arriba === null ? '' : `vuelta:${arriba}`;
  if (op === 'subdividir') return 'todas';
  if (op === 'bucle') return objetivosDe('bucle', m)[0]?.id ?? '';
  return arriba === null ? '' : `cara:${arriba}`;
}

/** La clase de subelemento que pide cada operación (`BARRA_SUBELEMENTO`). Pura. */
export function claseQuePide(op: IdOperacionHoja): ClaseSubelemento {
  return op === 'bisel' || op === 'bucle' || op === 'cuchilla' ? 'arista' : op === 'dibujarCara' ? 'vertice' : 'cara';
}

export function carasDeObjetivo(o: OpEnCurso, sub: SeleccionSubelemento | null): IdCara[] {
  if (o.objetivo === 'sel' && sub?.clase === 'cara') return sub.ids.filter((x): x is IdCara => typeof x === 'number');
  const m = /^cara:(\d+)$/.exec(o.objetivo);
  return m ? [Number(m[1])] : [];
}

export function aristasDeObjetivo(o: OpEnCurso, m: Pick<MallaPieza, 'caras'>, sub: SeleccionSubelemento | null): IdArista[] {
  if (o.objetivo === 'sel' && sub?.clase === 'arista') return sub.ids.filter((x): x is IdArista => typeof x === 'string');
  if (o.objetivo === 'sel' && sub?.clase === 'cara') return [...new Set(sub.ids.flatMap((c) => aristasDeCara(m, c as IdCara)))];
  const v = /^vuelta:(\d+)$/.exec(o.objetivo);
  if (v) return aristasDeCara(m, Number(v[1]));
  const a = /^arista:(\d+-\d+)$/.exec(o.objetivo);
  return a ? [a[1] as IdArista] : [];
}

/** El nombre de lo que toca la operación, para la hoja («Cara de arriba», «4 aristas · la vuelta de la cara de arriba»). Pura. */
export function nombreObjetivo(o: OpEnCurso, m: Pick<MallaPieza, 'vertices' | 'caras'>, sub: SeleccionSubelemento | null): string {
  if (enModoPlano(o)) return o.plano.como === 'linea' ? 'Línea en la vista exacta' : (objetivosDe('cuchilla', m).find((x) => x.id === o.objetivo)?.nombre ?? 'Nada elegido');
  if (o.objetivo === 'sel' && sub) {
    const [uno, varios] = NOMBRE_SUBELEMENTO[sub.clase];
    return sub.ids.length === 1 ? `${uno} elegida` : `${sub.ids.length} ${varios} elegidas`;
  }
  const lista = objetivosDe(o.op, m).find((x) => x.id === o.objetivo)?.nombre;
  if (o.op === 'bisel') return `${aristasDeObjetivo(o, m, sub).length} aristas · ${lista?.toLowerCase() ?? ''}`.trim();
  return lista ?? 'Nada elegido';
}

/** La lectura de la medida («Hondo −100 mm», «Largo +140 mm», «Ancho 50 mm · chaflán»). Pura. */
export function lecturaDeOp(o: Pick<OpEnCurso, 'op' | 'valores' | 'atravesar' | 'plano'> & { objetivo?: string }): string {
  if (enModoPlano(o)) {
    const obj = o.objetivo ?? '';
    const nombre = /^eje:/.test(obj) ? `Eje ${obj.slice(4).toUpperCase()}` : 'cara';
    return lecturaPlano({ objetivo: obj, valores: o.valores, plano: o.plano }, nombre);
  }
  const v = (k: string) => o.valores[k] ?? VALORES_OPERACION[o.op][k] ?? 0;
  switch (o.op) {
    case 'hueco':
      return o.atravesar ? 'Hueco de lado a lado' : `Hondo −${v('hondo')} mm`;
    case 'extruir':
      return `Largo +${v('largo')} mm`;
    case 'barrer':
      return `Trazo ${v('largo')} mm${v('desvio') ? ` · desvío ${v('desvio')} mm` : ''}`;
    case 'bisel':
      return `Ancho ${v('ancho')} mm · ${v('tramos') > 1 ? `redondeo de ${v('tramos')} tramos` : 'chaflán'}`;
    case 'bucle':
      return v('cortes') > 1 ? `${v('cortes')} cortes parejos` : `Bucle al ${v('donde')} %`;
    case 'subdividir':
      return `${v('veces')} ${v('veces') === 1 ? 'vez' : 'veces'}`;
    default:
      return '';
  }
}

/** Una vista previa vacía con su motivo (no se aplica). */
function sinAplicar(motivo: string, antes: CifrasMalla): VistaPreviaPieza {
  return { resultado: { ok: false, motivo }, antes, pasoAMalla: false };
}

const cifrasVacias = (motivo: string): CifrasMalla => ({ masaKg: null, volumenM3: null, triangulos: 0, topeTriangulos: null, choque: 'sin-dato', piezasChoque: 0, motivoSinDato: motivo });

/** Una operación poligonal (OPS-B) con la forma de vista previa de OPS-A. Pura. */
function previaPoligonal(p: PiezaColocada, d: DefinicionPieza | undefined, op: OperacionPoligonal, espejoEnSi: boolean): VistaPreviaPieza {
  const v = vistaPreviaPoligonal(p, d, op, { espejo: espejoEnSi });
  const antes = v.antes?.cifras ?? cifrasVacias('la pieza no pasa a malla');
  if (!v.resultado.ok) return { resultado: v.resultado, antes, pasoAMalla: false };
  const r = v.resultado;
  const out: VistaPreviaPieza = { resultado: { ok: true, malla: r.pieza.malla!, ...(r.avisos.length ? { avisos: r.avisos } : {}) }, antes, pieza: r.pieza, pasoAMalla: r.pasoAMalla };
  if (v.despues) out.despues = v.despues.cifras;
  return out;
}

/**
 * La vista previa de una operación de la pestaña Malla sobre una pieza (la pieza nueva y las cifras antes → después, o el motivo). `malla` es la de la pieza
 * (o la que tendrá al pasar a malla), para leer el objetivo; `sub`, lo elegido en la pieza. Pura.
 */
export function previaDeOp(p: PiezaColocada, d: DefinicionPieza | undefined, o: OpEnCurso, malla: MallaPieza, sub: SeleccionSubelemento | null, espejoEnSi = false): VistaPreviaPieza {
  const v = (k: string) => o.valores[k] ?? VALORES_OPERACION[o.op][k] ?? 0;
  const antesBase = (): CifrasMalla => vistaPreviaMoldear(p, d, (m) => ({ ok: true, malla: m })).antes;
  const caras = carasDeObjetivo(o, sub);
  switch (o.op) {
    case 'hueco':
      if (!caras.length) return sinAplicar('elige una cara para el hueco', antesBase());
      return huecoEnPieza(p, d, { caras, hondoMm: v('hondo'), margenMm: v('margen'), atravesar: o.atravesar });
    case 'extruir':
      if (!caras.length) return sinAplicar('elige una cara para extruir', antesBase());
      return extruirPieza(p, d, { caras, distanciaMm: v('largo'), ...(v('margen') > 0 ? { margenMm: v('margen') } : {}) });
    case 'barrer': {
      if (caras.length !== 1) return sinAplicar('elige una sola cara para barrer', antesBase());
      const c = carasConNombre(malla).find((x) => x.id === caras[0]);
      if (!c) return sinAplicar('esa cara ya no está', antesBase());
      const n = c.normal;
      // Un eje de costado para el desvío: el que menos se parece a la normal.
      const ref: Vec3 = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      const u: Vec3 = [n[1] * ref[2] - n[2] * ref[1], n[2] * ref[0] - n[0] * ref[2], n[0] * ref[1] - n[1] * ref[0]];
      const ul = Math.hypot(...u) || 1;
      const L = v('largo');
      const dv = v('desvio');
      const punto = (t: number, s: number): VerticeMm => [0, 1, 2].map((i) => Math.round(c.centroMm[i]! + n[i]! * L * t + (u[i]! / ul) * dv * s)) as VerticeMm;
      return barrerPieza(p, d, { caras, trazoMm: [punto(0, 0), punto(0.5, 0.25), punto(1, 1)] });
    }
    case 'bisel': {
      const aristas = aristasDeObjetivo(o, malla, sub);
      if (!aristas.length) return sinAplicar('elige las aristas del bisel', antesBase());
      return previaPoligonal(p, d, { tipo: 'biselar', pedido: { aristas, anchoMm: v('ancho'), segmentos: v('tramos') } }, espejoEnSi);
    }
    case 'bucle': {
      const [arista] = aristasDeObjetivo(o, malla, sub);
      if (!arista) return sinAplicar('elige una arista para el bucle', antesBase());
      return previaPoligonal(p, d, { tipo: 'cortarBucle', pedido: { arista, cortes: v('cortes'), dondePct: v('donde') } }, espejoEnSi);
    }
    case 'subdividir': {
      const pedido = o.objetivo === 'todas' ? { veces: v('veces') } : { veces: v('veces'), caras };
      return previaPoligonal(p, d, { tipo: 'subdividir', pedido }, espejoEnSi);
    }
    case 'dibujarCara': {
      const vs = o.objetivo === 'sel' && sub?.clase === 'vertice' ? sub.ids.filter((x): x is IdVertice => typeof x === 'number') : [];
      if (vs.length < 3 || vs.length > 4) return sinAplicar('elige en la pieza 3 o 4 vértices que rodean un hueco abierto', antesBase());
      return previaPoligonal(p, d, { tipo: 'caraNueva', pedido: { vertices: vs } }, espejoEnSi);
    }
    case 'cuchilla': {
      if (enModoPlano(o)) return previaPlano(p, d, { objetivo: o.objetivo, valores: o.valores, plano: o.plano }, malla, espejoEnSi);
      const r = o.objetivo === 'sel' ? puntosDeCuchilla(malla, sub) : { motivo: 'elige en la pieza 2 o más aristas (o vértices) por donde pasa el corte' };
      if ('motivo' in r) return sinAplicar(r.motivo, antesBase());
      return previaPoligonal(p, d, { tipo: 'cuchilla', pedido: { puntos: r.puntos } }, espejoEnSi);
    }
  }
}

/** El motivo como se le dice a quien juega: un bisel que topa con otra forma no es «la malla se cruza consigo misma». Pura. */
export const motivoDeOp = (op: OpEnCurso['op'], motivo: string): string => (op === 'bisel' && /cruza consigo misma/.test(motivo) ? 'no cabe junto a la forma de al lado: hazlo más angosto o aleja esa forma' : motivo);

/** ¿Qué campo está mal según el motivo? (`Malla.md` MH2: Hondo en `worse` si atravesaría; MO4: Ancho si el bisel no cabe). Pura. */
export function camposMalos(o: Pick<OpEnCurso, 'op' | 'plano'>, motivo: string | null): string[] {
  if (!motivo) return [];
  if (enModoPlano(o)) return o.plano.como === 'eje' ? camposMalosPlano(motivo) : [];
  if (o.op === 'hueco' && /atraves/i.test(motivo)) return ['hondo'];
  if (o.op === 'bisel' && /(cabe|ancho)/i.test(motivo)) return ['ancho'];
  return [];
}

/** Un paso del pincel en la pestaña Pincel (radio en mm, fuerza 0–1), acotado. Pura. */
export function ajustePincelAcotado(radioMm: number, fuerza: number): { radioMm: number; fuerza: number } {
  const r = Math.min(RADIO_PINCEL_MM.max, Math.max(RADIO_PINCEL_MM.min, Math.round(radioMm / RADIO_PINCEL_MM.paso) * RADIO_PINCEL_MM.paso));
  const f = Math.min(FUERZA_PINCEL.max, Math.max(FUERZA_PINCEL.min, Math.round(fuerza * 10) / 10));
  return { radioMm: r, fuerza: f };
}

/** ¿Es gruesa la malla para la caja (`HOJA-DESARROLLO.md`, decisión del central del 18-dic)? Sí si no tiene vértices dentro de sus caras (un Bloque de 8 esquinas). Pura. */
export function mallaGruesaParaCaja(m: Pick<MallaPieza, 'vertices'>): boolean {
  return m.vertices.length <= 8;
}

/** Paso del arrastre de un punto de la caja, en m (como los botones − y + de la hoja). */
export const PASO_ARRASTRE_CAJA_M = 0.01;

/**
 * Arrastrar un punto de la caja lo sube o lo baja por su vertical (Y del vehículo, la flecha Y de `CajaControl.md`): la Y del punto de esa vertical más
 * cercano al rayo del puntero, de a 10 mm. X y Z se mueven con los botones de la hoja o las flechas. null si el rayo va paralelo a la vertical. Pura.
 */
export function yDeArrastreCaja(rayo: { origen: Vec3; dir: Vec3 }, punto: Vec3, pasoM = PASO_ARRASTRE_CAJA_M): number | null {
  const [ox, oy, oz] = rayo.origen;
  const [dx, dy, dz] = rayo.dir;
  // Recta L: (px, t, pz); rayo R: O + s·D. Mínimo de |L − R|² en t y s.
  const wx = punto[0] - ox;
  const wz = punto[2] - oz;
  const dd = dx * dx + dy * dy + dz * dz;
  const den = dd - dy * dy;
  if (den < 1e-9) return null;
  const s = (dx * wx + dz * wz) / den;
  const t = oy + s * dy;
  return Math.round(t / pasoM) * pasoM;
}

/**
 * Los puntos de la Cuchilla desde lo elegido en la pieza (BL-P9 `Malla.md`, Cuchilla): con aristas, el medio de cada una; con vértices, cada vértice. Cada
 * punto va con una cara que comparte con el siguiente (el último, con el anterior): el corte cruza esa cara. Pura.
 */
export function puntosDeCuchilla(
  m: Pick<MallaPieza, 'vertices' | 'caras'>,
  sub: SeleccionSubelemento | null,
): { puntos: { cara: IdCara; pMm: Vec3 }[] } | { motivo: string } {
  if (!sub || (sub.clase !== 'arista' && sub.clase !== 'vertice') || sub.ids.length < 2) return { motivo: 'elige en la pieza 2 o más aristas (o vértices) por donde pasa el corte' };
  const pos = new Map(m.vertices.map((v) => [v.id, v.p]));
  const tramos: { vs: IdVertice[]; p: Vec3 }[] = [];
  for (const id of sub.ids) {
    const vs = sub.clase === 'arista' ? String(id).split('-').map(Number) : [Number(id)];
    const ps = vs.map((v) => pos.get(v));
    if (ps.some((x) => !x)) return { motivo: 'lo elegido ya no está en la malla' };
    tramos.push({ vs, p: [0, 1, 2].map((k) => ps.reduce((a, q) => a + q![k]!, 0) / ps.length) as Vec3 });
  }
  const caraEntre = (a: IdVertice[], b: IdVertice[]) => m.caras.find((c) => a.every((v) => c.v.includes(v)) && b.every((v) => c.v.includes(v)))?.id;
  const puntos: { cara: IdCara; pMm: Vec3 }[] = [];
  for (let i = 0; i < tramos.length; i++) {
    const t = tramos[i]!;
    const otro = tramos[i + 1] ?? tramos[i - 1]!;
    const cara = caraEntre(t.vs, otro.vs);
    if (cara === undefined) return { motivo: 'dos puntos seguidos del corte no comparten una cara: elígelos en orden, sobre la misma cara' };
    puntos.push({ cara, pMm: t.p });
  }
  return { puntos };
}
