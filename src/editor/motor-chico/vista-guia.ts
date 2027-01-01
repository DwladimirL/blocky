// Nodo `guia-motor` (F17, D-152, BL-T17-GUIA): lo que dice la guía, en palabras y cifras, desde el diagnóstico del motor. No guarda estado ni toca la pantalla: la dibuja
// `src/ui/guia-motor.ts` y sus botones los engancha `src/arranque/guia-motor.ts`. Puro.
import { calcularMotorCilindros } from '../../catalogo/motor/calculo';
import { tanquesCableados } from '../../catalogo/motor/armado';
import { medidaDe } from '../../contratos/catalogo';
import type { Uid, Vec3 } from '../../contratos/comunes';
import {
  CLASE_DE_FALTA,
  CONECTORES_MOTOR,
  MEDIDAS_MOTOR,
  NOMBRE_DE_PAPEL,
  PAPEL_QUE_FALTA,
  papelDeTipo,
  TIPO_DE_PAPEL,
  type CodigoFalta,
  type DiagnosticoMotor,
  type FaltaMotor,
  type PapelMotor,
} from '../../contratos/motor-chico';
import type { GrafoVehiculo, PiezaColocada } from '../../contratos/vehiculo';
import type { BuscarDef } from '../../vehiculo/geometria';
import { conectorEn, diagnosticarMotor, motoresDe, tramoConPieza, tramoDe, type PiezasDelTramo } from '../../vehiculo/guia-motor';
import { motoresArmados } from '../../vehiculo/reconocer-mecanismos';
import { conArticulo, nombreCortoDe } from '../conectores/nombres';
import { unirLasDosAqui } from '../relacionar';
import { estorboDeLaQueFalta, hacerAccion, TIPO_TANQUE, volanteSuelto } from './acciones';

/** El código de cada estado en la página (`MotorChico.md` v2, «Selector de listo»). */
export const CODIGO_EN_PANTALLA: Record<CodigoFalta, string> = {
  'sin-ciguenal': 'falta-ciguenal',
  'sin-biela': 'falta-biela',
  'sin-piston': 'falta-piston',
  'sin-culata': 'falta-culata',
  'sin-unir': 'unir',
  'biela-no-da-la-vuelta': 'biela-no-gira',
  'tope-corta-la-carrera': 'tope',
  'ciguenal-choca': 'choca',
  'sin-tanque': 'sin-tanque',
  'tanque-sin-cable': 'sin-cable',
  'tanque-vacio': 'vacio',
};

/** Qué hace un botón de la guía. */
export type BotonGuia =
  /** Lo que arregla la falta (`AccionDeFalta`), o poner el bloque con la mesa vacía. */
  | 'arreglar'
  /** Unir donde están dos piezas que ya están en su sitio, sin mover ninguna. */
  | 'unir-aqui'
  | 'completar'
  /** Tomar la pieza que falta cuando lo primero es quitar la que estorba. */
  | 'tomar'
  /** Elegir la pieza que no deja (`VistaGuia.sobre`). */
  | 'estorbo'
  /** Quitar esa pieza, cuando elegirla ya no cambia nada o hay que volver a ponerla. */
  | 'quitar'
  | 'volver'
  | 'mesa'
  | 'tomar-tanque'
  | 'girar'
  | 'montar'
  | 'volante'
  /** Llevar al cigüeñal el volante que se puso antes que el motor y quedó suelto. */
  | 'unir-volante'
  | 'otro-motor';

export interface AccionGuia {
  id: BotonGuia;
  texto: string;
}

/** `suelta`: está, pero sin unir donde va. */
export type EstadoCosa = 'hecho' | 'ahora' | 'revisa' | 'suelta' | 'falta';

/** Una marca en la escena: el lugar de lo que falta, o la pieza que estorba. */
export interface MarcaGuia {
  punto: Vec3;
  texto: string;
  estorba: boolean;
}

export interface VistaGuia {
  codigo: string;
  tono: 'sigue' | 'mal' | 'listo';
  titulo: string;
  texto: string;
  /** Por qué no se puede completar, si se ofrecería y no se puede. */
  noCompleta: string | null;
  /** El botón amarillo: lo que hace Q. Nunca uno que al tocarlo deje todo igual. */
  principal: AccionGuia | null;
  secundarias: AccionGuia[];
  /** De qué pieza hablan «Elegir…» y «Quitar…». */
  sobre: Uid | null;
  /** ¿Va Mayús + Q? */
  completa: boolean;
  hechas: number;
  lista: { nombre: string; estado: EstadoCosa }[];
  /** Con más de un motor a la vista: cuál es este y cuántos hay. */
  motor: { cual: number; de: number; otro: number; bloqueDelOtro: Uid } | null;
  /** La potencia del motor listo, en kW; null hasta que gire. */
  potenciaKW: number | null;
  marcas: MarcaGuia[];
  /** La pieza que se pinta en rojo: la de la medida imposible o la que choca. */
  enRojo: Uid | null;
  /** El tipo de la pieza que sigue, para marcarla en la paleta. */
  sigue: string | null;
}

export interface OpcionesGuia {
  /** `mesa`: la mesa abierta con un conjunto suelto; `montada`: la mesa abierta con uno unido al vehículo; `vehiculo`: afuera, con algo del motor elegido. */
  donde: 'mesa' | 'montada' | 'vehiculo';
  /** ¿Hay vehículo donde montar este conjunto? */
  hayVehiculo: boolean;
  litros?: Readonly<Record<Uid, number>>;
  /** La pieza elegida: ofrecer elegirla otra vez no haría nada. */
  elegida?: Uid;
}

const mayuscula = (t: string) => (t ? t[0]!.toUpperCase() + t.slice(1) : t);
const LA = new Set<PapelMotor>(['biela', 'culata']);
const tomar = (p: PapelMotor) => `Tomar ${NOMBRE_DE_PAPEL[p]}`;

/** Las seis cosas de la lista. El pistón está hecho cuando está unido a la biela y al cilindro. */
function lista(d: DiagnosticoMotor, t: PiezasDelTramo | null): VistaGuia['lista'] {
  const revisa = d.faltas[0] && CLASE_DE_FALTA[d.faltas[0].codigo] === 'medida';
  const estado = (pieza: PiezaColocada | undefined, ...eslabones: string[]): EstadoCosa => {
    const e = d.cadena.filter((c) => eslabones.includes(c.eslabon)).map((c) => c.estado);
    return e.includes('ahora') ? (revisa ? 'revisa' : 'ahora') : e.includes('pendiente') ? (pieza ? 'suelta' : 'falta') : 'hecho';
  };
  return [
    { nombre: 'Bloque', estado: 'hecho' },
    { nombre: 'Cigüeñal', estado: estado(t?.ciguenal, 'apoyo') },
    { nombre: 'Biela', estado: estado(t?.biela, 'munequilla') },
    { nombre: 'Pistón', estado: estado(t?.piston, 'bulon', 'cilindro') },
    { nombre: 'Culata', estado: estado(t?.culata, 'culata') },
    { nombre: 'Tanque con cable', estado: estado(undefined, 'combustible') },
  ];
}

/** El porqué, sin repetir el título. */
function porque(f: FaltaMotor): string {
  const sin = f.texto.startsWith(f.titulo) ? f.texto.slice(f.titulo.length).replace(/^[:.,]?\s*/, '') : f.texto;
  return mayuscula(sin || f.texto);
}

function textoAjustar(grafo: GrafoVehiculo, a: Extract<NonNullable<FaltaMotor['accion']>, { tipo: 'ajustar' }>): string {
  const papel = papelDeTipo(grafo.piezas.find((p) => p.uid === a.pieza)?.tipo ?? '');
  if (a.medida === 'carrera') return `Poner la carrera de ${a.valor} mm`;
  if (a.medida === 'alto') return `Poner el bloque de ${a.valor} mm de alto`;
  return `${papel && LA.has(papel) ? 'Ponerla' : 'Ponerlo'} de ${a.valor} mm`;
}

/** Lo que muestra la guía con la mesa vacía. */
export const GUIA_VACIA: VistaGuia = {
  codigo: 'empieza',
  tono: 'sigue',
  titulo: '¿Un motor? Empieza por el bloque',
  texto: 'Cae solo en el centro. Después, la guía dice qué sigue y dónde va.',
  noCompleta: null,
  principal: { id: 'arreglar', texto: 'Poner el bloque' },
  secundarias: [],
  sobre: null,
  completa: false,
  hechas: 0,
  lista: ['Bloque', 'Cigüeñal', 'Biela', 'Pistón', 'Culata', 'Tanque con cable'].map((nombre, i) => ({ nombre, estado: i === 0 ? 'ahora' : 'falta' })),
  motor: null,
  potenciaKW: null,
  marcas: [],
  enRojo: null,
  sigue: TIPO_DE_PAPEL.bloque,
};

/** Lo que muestra con piezas de motor en la mesa y sin bloque: esas se usan después. */
export const GUIA_SIN_BLOQUE: VistaGuia = {
  ...GUIA_VACIA,
  titulo: 'Empieza por el bloque',
  texto: 'Todo lo demás va dentro de él o encima. Lo que ya pusiste se queda y se usa: la guía dice dónde va.',
};

/** Lejos del eje del cilindro, en m, desde donde la biela ya cuenta como inclinada: el pistón no entra derecho. */
const INCLINADA_M = 1e-3;
/** ¿La cabeza de la biela queda fuera del eje del cilindro? */
function bielaInclinada(def: BuscarDef, t: PiezasDelTramo | null): boolean {
  if (!t?.biela) return false;
  const cabeza = conectorEn(def(t.biela.tipo), t.biela, CONECTORES_MOTOR.biela.cabeza);
  const cilindro = conectorEn(def(t.bloque.tipo), t.bloque, CONECTORES_MOTOR.bloque.cilindro);
  return !!cabeza && !!cilindro && cabeza.posicion.clone().sub(cilindro.posicion).cross(cilindro.eje).length() > INCLINADA_M;
}
const mismoSitio = (a: PiezaColocada, b: PiezaColocada | undefined): boolean => !!b && a.posicion.every((x, i) => Math.abs(x - b.posicion[i]!) < INCLINADA_M) && a.rotacion.every((x, i) => Math.abs(x - b.rotacion[i]!) < 0.1);

/**
 * «Unir aquí» de la guía: las dos piezas de la falta ya están en su sitio y se unen ahí, sin mover ninguna. null si no lo están, o si una biela suelta e inclinada se puede
 * juntar derecha: unida así, el pistón ya no entraría. Pura.
 */
export function unirDesdeLaGuia(grafo: GrafoVehiculo, def: BuscarDef, f: FaltaMotor): ReturnType<typeof unirLasDosAqui> {
  if (f.accion?.tipo !== 'juntar' || f.con === null) return null;
  const inclinada = bielaInclinada(def, tramoConPieza(grafo, def, f.pieza));
  if (inclinada && papelDeTipo(grafo.piezas.find((p) => p.uid === f.con)?.tipo ?? '') === 'biela' && hacerAccion(grafo, def, f).ok) return null;
  const r = unirLasDosAqui(grafo, def, f.con, f.pieza, inclinada);
  // Tocarse por otro lado no cuenta: unidas ahí, seguiría faltando lo mismo.
  return r && !diagnosticarMotor(r.grafo, def, { cerca: f.pieza })?.faltas.some((x) => x.codigo === f.codigo && x.pieza === f.pieza && x.con === f.con) ? r : null;
}

/** Lo que se ve de un motor a medio armar o listo. Pura. */
export function vistaDeGuia(grafo: GrafoVehiculo, def: BuscarDef, d: DiagnosticoMotor, op: OpcionesGuia): VistaGuia {
  const motores = motoresDe(grafo, def);
  const cual = motores.findIndex((m) => m.includes(d.bloque));
  const otro = motores.length > 1 ? (cual + 1) % motores.length : -1;
  const tramo = tramoDe(grafo, def, d.bloque);
  const cosas = lista(d, tramo);
  const base = {
    noCompleta: null,
    completa: false,
    hechas: cosas.filter((c) => c.estado === 'hecho').length,
    lista: cosas,
    motor: otro < 0 ? null : { cual: cual + 1, de: motores.length, otro: otro + 1, bloqueDelOtro: motores[otro]![0]! },
    potenciaKW: null,
    enRojo: null,
    sigue: null,
    sobre: null,
  } satisfies Partial<VistaGuia>;

  const f = d.faltas[0];
  if (!f) {
    const motor = motoresArmados(grafo, def).find((m) => m.cilindros.some((c) => c.cilindro === d.bloque));
    const capacidad = (uid: Uid) => def(grafo.piezas.find((p) => p.uid === uid)?.tipo ?? '')?.combustible?.capacidadL ?? 0;
    const tanques = [...new Set((motor?.cilindros ?? []).flatMap((c) => tanquesCableados(grafo, (t) => (def(t)?.combustible?.capacidadL ?? 0) > 0, c.cilindro)))];
    const litros = Math.round(tanques.reduce((s, t) => s + (op.litros?.[t] ?? capacidad(t)), 0));
    const conVolante = grafo.piezas.some((p) => papelDeTipo(p.tipo) === 'volante' && grafo.uniones.some((u) => (u.a.pieza === p.uid && motor?.ciguenal.includes(u.b.pieza)) || (u.b.pieza === p.uid && motor?.ciguenal.includes(u.a.pieza))));
    return {
      ...base,
      codigo: 'listo',
      tono: 'listo',
      titulo: 'Listo: gira',
      texto: `Da la vuelta entera y ${tanques.length > 1 ? 'sus tanques tienen' : 'su tanque tiene'} ${litros}\u00a0L.`,
      principal: op.donde === 'vehiculo' ? null : { id: 'girar', texto: 'Verlo girar ▶' },
      secundarias: [...(op.donde === 'mesa' && op.hayVehiculo ? [{ id: 'montar', texto: 'Montar en el vehículo' } as const] : []), ...(op.donde === 'vehiculo' || conVolante ? [] : [volanteSuelto(grafo, d.bloque) ? ({ id: 'unir-volante', texto: 'Unir el volante al cigüeñal' } as const) : ({ id: 'volante', texto: 'Volante (opcional): suaviza el giro' } as const)])],
      potenciaKW: motor ? calcularMotorCilindros(motor.configuracion).potenciaKW : null,
      marcas: [],
    };
  }

  const papel = PAPEL_QUE_FALTA[f.codigo];
  const piezaDe = (uid: Uid | null | undefined) => grafo.piezas.find((p) => p.uid === uid);
  // Con el nombre que le puso quien arma, sin artículo.
  const nombre = (uid: Uid) => (piezaDe(uid)!.nombre ? nombreCortoDe(grafo, def, uid) : conArticulo(nombreCortoDe(grafo, def, uid)));
  const donde = (uid: Uid): Vec3 => [...piezaDe(uid)!.posicion];
  const a = f.accion;
  const v: VistaGuia = {
    ...base,
    codigo: CODIGO_EN_PANTALLA[f.codigo],
    tono: CLASE_DE_FALTA[f.codigo] === 'medida' ? 'mal' : 'sigue',
    titulo: f.titulo,
    texto: porque(f),
    principal: null,
    secundarias: [],
    marcas: [],
    sigue: papel ? TIPO_DE_PAPEL[papel] : null,
  };
  const enMotor = (uid: Uid) => piezaDe(uid)?.conjunto === piezaDe(d.bloque)!.conjunto;
  /** El botón para una pieza que no deja: elegirla o, si ya lo está, quitarla. De una de afuera del conjunto no se ofrece quitarla: se mueve. */
  const elegirO = (uid: Uid): AccionGuia | null => {
    v.sobre = uid;
    if (op.elegida !== uid) return { id: 'estorbo', texto: `Elegir ${nombre(uid)}` };
    if (enMotor(uid)) return { id: 'quitar', texto: `Quitar ${nombre(uid)}` };
    v.texto = `${v.texto} Ya está elegida: muévela.`;
    return null;
  };
  const quitar = (uid: Uid): AccionGuia => ((v.sobre = uid), { id: 'quitar', texto: `Quitar ${nombre(uid)}` });
  /** Si lo que arregla la falta no se puede hacer con el motor como está, dice por qué y ofrece lo que sí lo destraba. `otra`: la pieza que se quita para volver a ponerla. */
  const siNoSePuede = (otra: Uid) => {
    const r = hacerAccion(grafo, def, f);
    // Puede moverse algo y seguir faltando lo mismo (una biela que no cabe en ese bloque): tampoco sirve.
    const sigue = r.ok && diagnosticarMotor(r.grafo, def, { cerca: f.pieza })?.faltas[0];
    if (r.ok && !(sigue && sigue.codigo === f.codigo && sigue.pieza === f.pieza && sigue.con === f.con && JSON.stringify(sigue.accion) === JSON.stringify(a))) return;
    v.texto = `${v.texto} No se arregla solo: ${r.ok ? 'con estas medidas no cierra' : r.motivo}.`;
    if (r.ok) return void (v.principal = quitar(tramo?.biela?.uid ?? otra));
    const papelQue = r.choca !== null && piezaDe(r.choca) ? papelDeTipo(piezaDe(r.choca)!.tipo) : 'bloque';
    v.principal = papelQue === null || papelQue === 'volante' ? elegirO(r.choca!) : quitar(otra);
  };
  const marcar = (texto: string, punto = f.punto, estorba = false) => v.marcas.push({ punto, texto, estorba });

  /** Lo que no deja es la biela, que ya está unida e inclinada: se arregla ella, no se quita el pistón. */
  const porLaBiela = (): void => {
    const b = tramo?.munequilla ? tramo.biela!.uid : null;
    if (b === null || tramo!.bulon || !bielaInclinada(def, tramo)) return;
    v.texto = `${porque(f)} ${mayuscula(nombre(b))} ya está unida y quedó inclinada, y así el pistón no llega a su sitio: enderézala, o suéltala y vuelve a ponerla.${op.elegida === b ? ' Ya está elegida: gírala.' : ''}`;
    v.marcas = [];
    marcar('Inclinada', donde(b), true);
    v.principal = op.elegida === b ? null : ((v.sobre = b), { id: 'estorbo', texto: `Elegir ${nombre(b)}` });
  };

  switch (a?.tipo) {
    case 'tomar': {
      v.principal = { id: 'arreglar', texto: tomar(a.papel) };
      marcar(`Aquí va ${NOMBRE_DE_PAPEL[a.papel]}`);
      const o = f.completar;
      if (o?.puede) {
        v.completa = true;
        v.secundarias.push({ id: 'completar', texto: `Completar: ${o.piezas.map((p) => NOMBRE_DE_PAPEL[p].replace(/^(el|la) /, '')).join(' y ')}` });
      } else if (o && piezaDe(o.choca)) {
        v.noCompleta = `${mayuscula(o.motivo)}.`;
        // Si lo que estorba no es del motor, quitarlo va primero; si es una pieza suya, lo dice y se puede tomar igual la que falta.
        if (papelDeTipo(piezaDe(o.choca)!.tipo) === null) {
          v.marcas = [];
          marcar('Estorba', donde(o.choca!), true);
          v.secundarias.push({ id: 'tomar', texto: v.principal.texto });
          v.principal = elegirO(o.choca!);
          break;
        }
      }
      // Tomarla para ver que choca no lleva a nada: primero sale lo que no la deja entrar.
      const choca = o?.puede ? null : estorboDeLaQueFalta(grafo, def, a.papel, d.bloque);
      if (choca && piezaDe(choca) && choca !== d.bloque) {
        v.texto = `${v.texto} Así no entra: no deja ${nombre(choca)}.`;
        v.principal = papelDeTipo(piezaDe(choca)!.tipo) === null ? elegirO(choca) : quitar(choca);
        if (choca === tramo?.piston?.uid) porLaBiela();
      }
      break;
    }
    case 'juntar': {
      const con = piezaDe(f.con)!;
      const masc = !LA.has(papelDeTipo(con.tipo)!) || !LA.has(papelDeTipo(piezaDe(f.pieza)!.tipo)!);
      v.principal = { id: 'arreglar', texto: masc ? 'Juntarlos' : 'Juntarlas' };
      marcar(`Aquí va ${NOMBRE_DE_PAPEL[papelDeTipo(con.tipo)!]}`);
      const papelCon = papelDeTipo(con.tipo);
      const r = hacerAccion(grafo, def, f);
      if (unirDesdeLaGuia(grafo, def, f)) {
        const quietas = r.ok && !grafo.relaciones?.length && grafo.piezas.every((p) => mismoSitio(p, r.grafo.piezas.find((x) => x.uid === p.uid)));
        v.principal = { id: quietas ? 'arreglar' : 'unir-aqui', texto: 'Unir aquí' };
        break;
      }
      siNoSePuede(con.uid);
      if (papelCon === 'piston' && v.principal?.id === 'quitar') porLaBiela();
      break;
    }
    case 'ajustar': {
      v.principal = { id: 'arreglar', texto: textoAjustar(grafo, a) };
      const mala = f.codigo === 'biela-no-da-la-vuelta' ? f.pieza : a.pieza;
      v.enRojo = f.codigo === 'sin-unir' ? null : mala;
      const p = piezaDe(mala)!;
      const m = MEDIDAS_MOTOR[papelDeTipo(p.tipo)!].find((x) => x.id === a.medida)!;
      const ahora = medidaDe(m, p);
      marcar(`${ahora} mm: ${a.medida === 'largo' ? (ahora < a.valor ? 'muy corta' : 'muy larga') : a.medida === 'diametro' ? 'muy ancho' : ahora < a.valor ? 'le falta' : 'le sobra'}`, f.codigo === 'biela-no-da-la-vuelta' ? donde(mala) : f.punto);
      // Con otro bloque no se arregla: lo que se vuelve a poner con su medida es la biela.
      siNoSePuede(papelDeTipo(p.tipo) === 'bloque' ? (tramo?.biela?.uid ?? mala) : mala);
      break;
    }
    case 'elegir':
      v.principal = op.elegida === a.pieza ? elegirO(a.pieza) : { id: 'arreglar', texto: `Elegir ${nombre(a.pieza)}` };
      v.enRojo = a.pieza;
      marcar('Choca aquí', donde(a.pieza), true);
      break;
    case 'poner-tanque':
      v.principal = { id: 'arreglar', texto: 'Poner tanque con cable' };
      marcar('Falta el tanque');
      if (op.donde === 'mesa') {
        const r = hacerAccion(grafo, def, f);
        if (!r.ok) [v.texto, v.principal] = [`${mayuscula(r.motivo)}.`, { id: 'volver', texto: 'Volver al vehículo' }];
      }
      break;
    case 'cablear': {
      const l = def(piezaDe(f.con)!.tipo)?.combustible?.capacidadL ?? 0;
      v.texto = `Hay un tanque de ${l} L, pero no llega combustible al motor.`;
      v.principal = { id: 'arreglar', texto: 'Cablear al tanque' };
      marcar('Falta el cable');
      break;
    }
    case 'llenar':
      v.principal = { id: 'arreglar', texto: `Llenarlo: ${def(piezaDe(f.pieza)!.tipo)?.combustible?.capacidadL ?? 0} L` };
      marcar('Vacío');
      break;
    default:
      // Sin una sola medida que lo arregle, se vuelve a poner una pieza: el pistón si el tope quedó de antes; si no, la biela, que entra con la que sirve.
      if (f.codigo === 'tope-corta-la-carrera' || f.codigo === 'biela-no-da-la-vuelta') v.principal = quitar(f.texto.includes('Quita el pistón') ? f.con! : (tramo?.biela?.uid ?? f.pieza));
  }

  // Fuera de la mesa, o con el conjunto ya montado, el tanque va en el vehículo; y las piezas chicas se arreglan en la mesa.
  if (f.codigo === 'sin-tanque' && op.donde !== 'mesa') {
    v.texto = 'El conjunto ya está montado: pon un Tanque en el vehículo, y la guía lo cablea.';
    v.principal = op.donde === 'montada' ? { id: 'volver', texto: 'Volver al vehículo' } : { id: 'tomar-tanque', texto: 'Tomar el tanque' };
    v.sigue = op.donde === 'montada' ? null : TIPO_TANQUE;
  } else if (op.donde === 'vehiculo' && CLASE_DE_FALTA[f.codigo] !== 'combustible' && piezaDe(d.bloque)!.conjunto) {
    v.principal = { id: 'mesa', texto: 'Abrir en la mesa' };
    v.secundarias = [];
    v.completa = false;
    v.noCompleta = null;
  }
  return v;
}
