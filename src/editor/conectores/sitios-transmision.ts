// Nodo `piezas-transmision` (F19, D-174, `Transmision.md`): dónde puede ir una pieza de la transmisión que está en la mano, del mejor sitio al peor, y qué se dice de cada uno. Cada sitio
// trae la pieza ya puesta, con sus uniones, sus giros y lo que se corre con ella: entra en un solo paso de Deshacer. Puro.
import { Vector3 } from 'three';
import { configDeCadena } from '../../catalogo/transmision-armada/a-la-medida';
import { largoDeCajaM, LARGO_ACOPLE_M, LADO_TRANSMISION_M, papelDeTransmision, TIPO_DE_TRANSMISION } from '../../catalogo/transmision-armada/piezas';
import type { Uid, Vec3 } from '../../contratos/comunes';
import type { NoEncaja } from '../../contratos/conectores';
import { avisoDeAngulo, avisoDeLargo, impideColocar, LARGO_CARDAN_M, ORDEN_DE_PONER, TOLERANCIA_SEMIEJE_M, type AvisoAlColocar, type PapelTransmision } from '../../contratos/transmision';
import { PUNTO_LIBRE, type GrafoVehiculo, type PiezaColocada, type Union } from '../../contratos/vehiculo';
import { cajaPieza, medidasLocales, colliderEscalado, type BuscarDef } from '../../vehiculo/geometria';
import { nuevoUid } from '../../vehiculo/modelo';
import { conQueChoca, type ExtrasPieza } from '../candidata';
import { grafoConMano, type CandidataMano } from './candidatas';
import { alDiaTransmision, anguloDeCardan, bridaDe, bridaDeCadena, cadenasDe, Cambio, configDe, conSuTamano, encadenar, paresDeRuedas, parejasDeBridas, ponerSemiejes, ruedasLibres, semiejesDe, type BridaPuesta, type Cadena, type ParDeRuedas } from './cadena';

/** Lo que se dice de la pieza en la mano. Además de lo del contrato: `espacio`, no hay largo entre el motor y las ruedas. */
export type AvisoTransmision = AvisoAlColocar | { codigo: 'espacio'; faltaM: number; /** Cuáles ruedas y hacia dónde mover el motor. */ ruedas: 'atrás' | 'adelante'; mover: 'adelanta' | 'atrasa' };

/** Lo de la transmisión en una pieza en la mano: sale en la barra. */
export interface EnManoTransmision {
  papel: PapelTransmision;
  aviso: AvisoTransmision | null;
  /** Con cuántas ruedas queda unido un diferencial. */
  semiejes: number;
  /** De un cardán, su largo y su ángulo. */
  largoM: number | null;
  grados: number | null;
  /** La medida que le toca, ya dicha: «240 mm, 1 disco». La pone la mano. */
  medida?: string | null;
}

export interface SitioTransmision {
  clave: string;
  /** A qué se une, o null si a nada. */
  pieza: Uid | null;
  brida: string;
  candidata: CandidataMano;
  enMano: EnManoTransmision;
  /** Por dónde se toma con el dedo. */
  centro: Vector3;
}

/** El ángulo de cardán que se busca al elegir la altura del diferencial, en grados: con sitio, uno cómodo. */
const ANGULO_COMODO = 12;
const TAN_COMODO = Math.tan((ANGULO_COMODO * Math.PI) / 180);

const suelto = (g: GrafoVehiculo, tipo: string, extras?: ExtrasPieza): PiezaColocada => ({ ...structuredClone(extras ?? {}), uid: nuevoUid(g, tipo.slice(0, 1)), tipo, posicion: [0, 0, 0], rotacion: [0, 0, 0], enGrilla: false });

const noCabe = (con: Uid): NoEncaja => ({ encaja: false, codigo: 'choca', motivo: 'choca con otra pieza', con });

/** La candidata que lleva del grafo `g` al `nuevo`, que ya tiene la pieza `uid` puesta. */
function candidata(g: GrafoVehiculo, nuevo: GrafoVehiculo, def: BuscarDef, uid: Uid, objetivo: BridaPuesta | null, aviso: AvisoTransmision | null): CandidataMano {
  const pieza = nuevo.piezas.find((p) => p.uid === uid)!;
  const antes = new Set<unknown>([...g.piezas, ...g.uniones]);
  const teniaU = new Set(g.uniones.map((u) => u.uid));
  const con = conQueChoca(nuevo, def, pieza);
  const impide = !!aviso && (aviso.codigo === 'espacio' ? con !== null : impideColocar(aviso));
  return {
    pieza,
    uniones: nuevo.uniones.filter((u) => !teniaU.has(u.uid)),
    controles: [],
    valida: !con && !impide,
    ...(con || impide ? { motivo: con && !impide ? 'choca con otra pieza' : 'no se puede poner ahí' } : {}),
    objetivo: objetivo && { pieza: objetivo.pieza, punto: objetivo.punto },
    noEncaja: con && !impide ? noCabe(con) : null,
    agarrados: [],
    engrane: null,
    mueve: {
      piezas: nuevo.piezas.filter((p) => p.uid !== uid && !antes.has(p)),
      uniones: nuevo.uniones.filter((u) => teniaU.has(u.uid) && !antes.has(u)),
      sinUniones: g.uniones.filter((u) => !nuevo.uniones.some((n) => n.uid === u.uid)).map((u) => u.uid),
      giros: nuevo.giros ?? [],
    },
  };
}

// — Cuánto sitio hay —

/** A lo largo del giro del motor, cuánto hay de su brida al eje de unas ruedas y cuánto piden las piezas, en m. */
function sitioHasta(g: GrafoVehiculo, def: BuscarDef, cadena: Cadena, par: ParDeRuedas): { hayM: number; pideM: number } {
  const medio = par.a.posicion.clone().add(par.b.posicion).multiplyScalar(0.5);
  const config = configDe(g, def, cadena.motor.pieza, cadena);
  return { hayM: medio.sub(cadena.motor.posicion).dot(cadena.motor.normal), pideM: LARGO_ACOPLE_M + largoDeCajaM(config.marchas.length) + LARGO_CARDAN_M.min + LADO_TRANSMISION_M / 2 };
}

/** El par de ruedas que le toca a un motor: el más cercano donde caben las piezas o, si en ninguno, el que más sitio tiene. */
function parPara(g: GrafoVehiculo, def: BuscarDef, cadena: Cadena): (ReturnType<typeof sitioHasta> & { par: ParDeRuedas }) | null {
  // Un eje de carro va de lado a lado: su par está atravesado al giro del motor.
  const pares = paresDeRuedas(ruedasLibres(g, def, cadena.puestas.diferencial ?? null)).filter((p) => Math.abs(p.eje.dot(cadena.motor.normal)) < 0.5);
  const con = pares.map((par) => ({ par, ...sitioHasta(g, def, cadena, par) }));
  const caben = con.filter((x) => x.hayM >= x.pideM - 0.01).sort((a, b) => a.hayM - b.hayM);
  return caben[0] ?? con.sort((a, b) => b.hayM - a.hayM)[0] ?? null;
}

const centroDe = (g: GrafoVehiculo): number => g.piezas.reduce((s, p) => s + p.posicion[2], 0) / Math.max(1, g.piezas.length);

/** Falta largo entre el motor y las ruedas: cuánto, y hacia dónde mover el motor. null si cabe, o si no hay ruedas con qué medirlo. */
export function faltaEspacio(g: GrafoVehiculo, def: BuscarDef, cadena: Cadena): AvisoTransmision | null {
  const x = parPara(g, def, cadena);
  if (!x || x.hayM >= x.pideM - 0.01 || Math.abs(cadena.motor.normal.z) < 0.5) return null;
  return { codigo: 'espacio', faltaM: x.pideM - x.hayM, ruedas: x.par.a.posicion.z < centroDe(g) ? 'atrás' : 'adelante', mover: cadena.motor.normal.z < 0 ? 'adelanta' : 'atrasa' };
}

// — Los sitios de cada pieza —

/** Un acople en la brida de un motor, o una caja en la de su acople. Lo que ya estaba detrás se corre con ella. */
function sitioEnBrida(g: GrafoVehiculo, def: BuscarDef, cadena: Cadena, papel: 'acople' | 'caja', tipo: string, extras?: ExtrasPieza): SitioTransmision | null {
  const antes = papel === 'acople' ? cadena.motor : bridaDe(def, g.piezas.find((p) => p.uid === cadena.puestas.acople), 'z-');
  if (!antes) return null;
  const c = new Cambio(g);
  const p = suelto(g, tipo, extras);
  c.poner(p);
  encadenar(c, def, { ...cadena, puestas: { ...cadena.puestas, [papel]: p.uid } }, new Set(papel === 'acople' ? ['acople', 'caja', 'cardan'] : ['caja', 'cardan']));
  const aviso = faltaEspacio(g, def, cadena);
  const cand = candidata(g, c.fin(), def, p.uid, antes, aviso);
  return { clave: `${antes.pieza}/${antes.brida}`, pieza: antes.pieza, brida: antes.brida, candidata: cand, enMano: { papel, aviso, semiejes: 0, largoM: null, grados: null }, centro: new Vector3(...cand.pieza.posicion) };
}

/** Un diferencial entre dos ruedas: a su altura o algo más cerca de la del giro, para que el cardán vaya más derecho, y con su entrada hacia el motor. */
function sitioEntreRuedas(g: GrafoVehiculo, def: BuscarDef, cadena: Cadena | null, par: ParDeRuedas, tipo: string, extras?: ExtrasPieza): SitioTransmision | null {
  const c = new Cambio(g);
  const uid = nuevoUid(g, tipo.slice(0, 1));
  const puestas = { ...cadena?.puestas, diferencial: uid };
  let p: PiezaColocada = { ...suelto(g, tipo, extras), uid };
  c.poner(p);
  p = conSuTamano(def, p, configDe(c.grafo, def, cadena?.motor.pieza ?? null, { ...cadena, puestas }));
  const medio = par.a.posicion.clone().add(par.b.posicion).multiplyScalar(0.5);
  const desde = cadena && (bridaDeCadena(g, def, cadena, 'caja', 'z-') ?? bridaDeCadena(g, def, cadena, 'acople', 'z-') ?? cadena.motor);
  // Hacia el motor, en llano y atravesado a las ruedas.
  const lado = new Vector3(0, 1, 0).cross(par.eje);
  if (lado.lengthSq() < 0.5) return null;
  lado.normalize();
  if (lado.dot(desde ? desde.posicion.clone().sub(medio) : new Vector3(0, 0, 1)) < 0) lado.negate();
  const medidas = medidasLocales(colliderEscalado(def(tipo)!, p));
  if (desde) {
    const va = desde.posicion.clone().sub(medio);
    const deLado = Math.max(0, (par.anchoM - medidas[0]) / 2);
    medio.addScaledVector(par.eje, Math.max(-deLado, Math.min(deLado, va.dot(par.eje))));
    // Lo que queda de cardán, contando la caja que aún no está.
    const falta = (cadena!.puestas.caja ? 0 : largoDeCajaM(configDeCadena(g, def, cadena!.motor.pieza, cadena!.puestas).marchas.length)) + (cadena!.puestas.acople ? 0 : LARGO_ACOPLE_M);
    const largo = Math.max(LARGO_CARDAN_M.min, va.dot(lado) - medidas[2] / 2 - falta);
    const alto = va.y;
    const sube = Math.max(0, Math.abs(alto) - largo * TAN_COMODO);
    medio.y += Math.sign(alto) * Math.min(sube, TOLERANCIA_SEMIEJE_M);
  }
  const yaw = (Math.atan2(lado.x, lado.z) * 180) / Math.PI;
  p = { ...p, posicion: [medio.x, medio.y, medio.z].map((x) => Math.round(x * 1e4) / 1e4 || 0) as Vec3, rotacion: [0, Math.round(yaw * 1000) / 1000 || 0, 0] };
  c.poner(p);
  const sosten = quienSostiene(g, def, par, p);
  if (sosten) c.grafo.uniones.push({ ...sosten, uid: nuevoUid(c.grafo, 'u') });
  const semiejes = ponerSemiejes(c, def, uid);
  if (cadena) encadenar(c, def, { ...cadena, puestas }, new Set(['cardan']));
  const espacio = cadena && faltaEspacio(g, def, cadena);
  const aviso: AvisoTransmision | null = semiejes < 2 ? { codigo: 'sin-ruedas', faltaM: null } : espacio;
  return {
    clave: `${par.a.pieza}+${par.b.pieza}`,
    pieza: par.a.pieza,
    brida: 'eje',
    candidata: candidata(g, c.fin(), def, uid, { ...par.a, brida: 'eje', punto: 'eje' }, aviso),
    enMano: { papel: 'diferencial', aviso, semiejes, largoM: null, grados: null },
    centro: new Vector3(...p.posicion),
  };
}

/** De qué se sostiene un diferencial: de la pieza que lleva sus ruedas. Queda fijo a ella en un punto libre de su cara de arriba. */
function quienSostiene(g: GrafoVehiculo, def: BuscarDef, par: ParDeRuedas, p: PiezaColocada): Omit<Union, 'uid'> | null {
  const ruedas = new Set([par.a.pieza, par.b.pieza]);
  const lleva = g.uniones.flatMap((u) => (ruedas.has(u.a.pieza) ? [u.b.pieza] : ruedas.has(u.b.pieza) ? [u.a.pieza] : []));
  const cerca = (q: PiezaColocada) => new Vector3(...q.posicion).distanceTo(new Vector3(...p.posicion));
  const estructura = g.piezas.filter((q) => def(q.tipo)?.categoria === 'estructura');
  const q = estructura.filter((x) => lleva.includes(x.uid)).sort((a, b) => cerca(a) - cerca(b))[0] ?? estructura.sort((a, b) => cerca(a) - cerca(b))[0];
  if (!q) return null;
  const caja = cajaPieza(def(q.tipo)!, q);
  const en = (i: 0 | 2) => Math.max(caja.min.getComponent(i), Math.min(caja.max.getComponent(i), p.posicion[i]));
  const ancla = [en(0), caja.max.y, en(2)].map((x) => Math.round(x * 1e4) / 1e4 || 0) as Vec3;
  return { tipo: 'fija', a: { pieza: q.uid, punto: PUNTO_LIBRE, normal: [0, 1, 0] }, b: { pieza: p.uid, punto: 'base' }, ancla };
}

/** Un cardán de la caja al diferencial. Sin diferencial todavía, sale recto de la caja. */
function sitioDeCardan(g: GrafoVehiculo, def: BuscarDef, cadena: Cadena, tipo: string, extras?: ExtrasPieza): SitioTransmision | null {
  const [desde, hasta] = [bridaDeCadena(g, def, cadena, 'caja', 'z-'), bridaDeCadena(g, def, cadena, 'diferencial', 'z+')];
  if (!desde) return null;
  const c = new Cambio(g);
  const p = suelto(g, tipo, extras);
  c.poner(p);
  encadenar(c, def, { ...cadena, puestas: { ...cadena.puestas, cardan: p.uid } }, new Set(['cardan']), true);
  const largoM = hasta ? desde.posicion.distanceTo(hasta.posicion) : null;
  const grados = hasta ? anguloDeCardan(desde, hasta) : null;
  const parejas = parejasDeBridas(g);
  const yaMueve = hasta && cadena.puestas.cardan && parejas.has(`${desde.pieza}/${desde.brida}`) && parejas.has(`${hasta.pieza}/${hasta.brida}`);
  const aviso: AvisoTransmision | null = yaMueve
    ? { codigo: 'ciclo', piezas: [desde.pieza, hasta.pieza] }
    : largoM === null
      ? null
      : ((avisoDeLargo(Math.round(largoM * 1e4) / 1e4) && (faltaEspacio(g, def, cadena) ?? avisoDeLargo(largoM))) ?? avisoDeAngulo(Math.round(grados! * 1e4) / 1e4));
  const cand = candidata(g, c.fin(), def, p.uid, desde, aviso);
  if (aviso?.codigo === 'espacio') Object.assign(cand, { valida: false, motivo: 'no se puede poner ahí', noEncaja: null });
  return { clave: `${desde.pieza}/${desde.brida}`, pieza: desde.pieza, brida: desde.brida, candidata: cand, enMano: { papel: 'cardan', aviso, semiejes: 0, largoM, grados }, centro: new Vector3(...cand.pieza.posicion) };
}

/** Los sitios de una pieza de la transmisión, del mejor al peor: primero donde hace falta y cabe. `cuales`: solo los de ese motor. */
export function sitiosDeTransmision(g: GrafoVehiculo, def: BuscarDef, tipo: string, extras?: ExtrasPieza, motor: Uid | null = null): SitioTransmision[] {
  const papel = papelDeTransmision(tipo);
  if (!papel) return [];
  const cadenas = cadenasDe(g, def).filter((c) => motor === null || c.motor.pieza === motor);
  const r: { s: SitioTransmision; peor: number }[] = [];
  const suma = (s: SitioTransmision | null, falta: boolean) => {
    if (s && !r.some((x) => x.s.clave === s.clave)) r.push({ s, peor: (falta ? 0 : 4) + (s.candidata.valida ? 0 : 2) + (s.enMano.aviso ? 1 : 0) });
  };
  if (papel === 'acople' || papel === 'caja') for (const c of cadenas) if (!c.unidas.includes(papel) && !(papel === 'caja' && c.aMedias)) suma(sitioEnBrida(g, def, c, papel, tipo, extras), true);
  if (papel === 'cardan') for (const c of cadenas) suma(sitioDeCardan(g, def, c, tipo, extras), !c.puestas.cardan);
  if (papel === 'diferencial') {
    for (const c of cadenas) {
      const mejor = c.unidas.includes('diferencial') ? null : parPara(g, def, c);
      if (mejor) suma(sitioEntreRuedas(g, def, c, mejor.par, tipo, extras), true);
    }
    const suCadena = cadenas.find((c) => !c.unidas.includes('diferencial')) ?? null;
    for (const par of paresDeRuedas(ruedasLibres(g, def))) suma(sitioEntreRuedas(g, def, suCadena, par, tipo, extras), false);
  }
  return r.sort((a, b) => a.peor - b.peor).map((x) => x.s);
}

/** Una pieza de la transmisión apoyada en una cara: le salen los semiejes que alcance, y se dice qué le falta. `sobre`: la pieza tocada. */
export function enSuperficie(g: GrafoVehiculo, def: BuscarDef, c: CandidataMano, sobre: Uid | null): { candidata: CandidataMano; enMano: EnManoTransmision } | null {
  const papel = papelDeTransmision(c.pieza.tipo);
  if (!papel) return null;
  const debajo = g.piezas.find((p) => p.uid === sobre);
  const enMano: EnManoTransmision = { papel, aviso: null, semiejes: 0, largoM: null, grados: null };
  if (debajo && def(debajo.tipo)?.categoria === 'transmision') {
    enMano.aviso = { codigo: 'brida', pieza: debajo.uid };
    return { candidata: { ...c, valida: false, motivo: 'no se puede poner ahí', noEncaja: null }, enMano };
  }
  if (papel !== 'diferencial') return { candidata: c, enMano };
  const suyos = semiejesDe(g, def, c.pieza);
  enMano.semiejes = suyos.length;
  if (suyos.length < 2) {
    const lejos = (p: ParDeRuedas) => (p.a.posicion.z + p.b.posicion.z) / 2 - c.pieza.posicion[2];
    const cerca = paresDeRuedas(ruedasLibres(g, def)).map(lejos).sort((a, b) => Math.abs(a) - Math.abs(b))[0];
    enMano.aviso = { codigo: 'sin-ruedas', faltaM: cerca ?? null };
  }
  if (!suyos.length || !c.valida) return { candidata: c, enMano };
  const cambio = new Cambio(grafoConMano(g, c));
  ponerSemiejes(cambio, def, c.pieza.uid);
  return { candidata: { ...c, mueve: { piezas: [], uniones: [], ...c.mueve, giros: cambio.grafo.giros! } }, enMano };
}

// — Poner lo que falta —

export interface PuestaDeTransmision {
  grafo: GrafoVehiculo;
  puestas: PapelTransmision[];
  /** Por qué se detuvo antes de terminar, o null. */
  freno: SitioTransmision | null;
}

/** Qué falta por poner en la cadena de un motor, en su orden. Con una caja propia a medias no se ofrece una comprada, y lo de detrás espera a que esté (BL-T19-ARREGLOS, H6). */
export function faltanEn(g: GrafoVehiculo, def: BuscarDef, motor: Uid): PapelTransmision[] {
  const c = cadenasDe(g, def).find((x) => x.motor.pieza === motor);
  return c ? ORDEN_DE_PONER.filter((papel) => !c.puestas[papel] && (!c.aMedias || papel === 'acople')) : [];
}

/** Pone en su mejor sitio la primera que falta, o todas. Es la misma cuenta que hace la mano, sin tocar nada. Pura. */
export function ponerLoQueFalta(g: GrafoVehiculo, def: BuscarDef, motor: Uid, todas: boolean): PuestaDeTransmision {
  let grafo = g;
  const puestas: PapelTransmision[] = [];
  for (const papel of faltanEn(g, def, motor)) {
    const s = sitiosDeTransmision(grafo, def, TIPO_DE_TRANSMISION[papel], undefined, motor)[0];
    if (!s?.candidata.valida) return { grafo, puestas, freno: s ?? null };
    grafo = alDiaTransmision(grafoConMano(grafo, s.candidata), def);
    puestas.push(papel);
    if (!todas) break;
  }
  return { grafo, puestas, freno: null };
}
