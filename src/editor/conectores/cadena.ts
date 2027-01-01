// Nodo `piezas-transmision` (F19, D-173, D-174): la cadena de cada motor (acople, caja, cardán y diferencial) y dónde va cada pieza. Una brida contra otra pone al acople y a la caja en su
// sitio; el diferencial va entre dos ruedas en línea; el cardán se estira de la caja al diferencial. Lo usan la pieza en la mano, «Poner lo que falta» y el ajuste que sigue a cada
// cambio del vehículo. Puro: no cambia el grafo que recibe.
import { Matrix4, Quaternion, Vector3 } from 'three';
import { bridasDePieza } from '../../catalogo/conectores';
import { configDeCadena } from '../../catalogo/transmision-armada/a-la-medida';
import { DIAMETRO_GRANDE_MM, LADO_GRANDE_M, LADO_TRANSMISION_M, largoDeCajaM, papelDeTransmision, type ConfigConLargo } from '../../catalogo/transmision-armada/piezas';
import type { Uid, Vec3 } from '../../contratos/comunes';
import { ANGULO_CARDAN_GRADOS, LARGO_CARDAN_M, PAPELES_TRANSMISION, TOLERANCIA_SEMIEJE_M, type ConfigTransmisionCompleta, type ExtremoGiro, type Giro, type PapelTransmision } from '../../contratos/transmision';
import type { GrafoVehiculo, ParametrosForma, PiezaColocada, Union } from '../../contratos/vehiculo';
import { esCategoriaRueda } from '../../fisica/ruedas';
import { esUnionDeBridas } from '../../transmision';
import { cajasAMedias, cajasArmadas, configDeCaja, TIPO_BRIDA_CHICA, type CajaAMedias, type DatosDeCaja } from '../../transmision/caja-armada';
import { cuaternionDe, escalaDe, gradosDe, medidasLocales, colliderEscalado, puntosEnVehiculo, type BuscarDef } from '../../vehiculo/geometria';
import { nuevoUid } from '../../vehiculo/modelo';
import { llevarGiro, llevarPunto, type Rigida } from '../mesa/conjuntos';

/** Una brida puesta, en el marco del vehículo. `normal`: hacia afuera de su pieza. */
export interface BridaPuesta extends ExtremoGiro {
  punto: string;
  posicion: Vector3;
  normal: Vector3;
}

/** El conector de la brida chica por donde se une con lo de afuera. */
const BRIDA_CHICA = 'brida';

const UNO: ParametrosForma = { escala: [1, 1, 1], ahusado: 0, densidadKgM3: 7850 };
const r4 = (x: number) => Math.round(x * 1e4) / 1e4 || 0;
const vec4 = (v: Vector3): Vec3 => [r4(v.x), r4(v.y), r4(v.z)];
const vec = (v: Vec3) => new Vector3(...v);

export function bridasPuestas(def: BuscarDef, p: PiezaColocada): BridaPuesta[] {
  const d = def(p.tipo);
  if (!d) return [];
  const q = cuaternionDe(p.rotacion);
  // Una pieza espejada tiene su X local al revés.
  const s = new Vector3(p.espejada ? -1 : 1, 1, 1);
  return bridasDePieza(d, p).map((c) => ({ pieza: p.uid, brida: c.id, punto: c.punto, posicion: vec(c.posicion).multiply(s).applyQuaternion(q).add(vec(p.posicion)), normal: vec(c.eje).multiply(s).applyQuaternion(q).normalize() }));
}
export const bridaDe = (def: BuscarDef, p: PiezaColocada | undefined, id: string): BridaPuesta | null => (p ? (bridasPuestas(def, p).find((b) => b.brida === id) ?? null) : null);

/** Con qué está unida cada brida, por una unión de bridas o por un giro: `pieza/brida` → la otra. Rota también cuenta: sigue ocupada. */
export function parejasDeBridas(g: Pick<GrafoVehiculo, 'uniones' | 'giros'>): Map<string, ExtremoGiro> {
  const r = new Map<string, ExtremoGiro>();
  const une = (a: ExtremoGiro, b: ExtremoGiro) => void r.set(clave(a), b).set(clave(b), a);
  for (const u of g.uniones) if (esUnionDeBridas(u)) une({ pieza: u.a.pieza, brida: u.conector!.a.id }, { pieza: u.b.pieza, brida: u.conector!.b.id });
  for (const x of g.giros ?? []) une(x.a, x.b);
  return r;
}
const clave = (e: ExtremoGiro) => `${e.pieza}/${e.brida}`;

/** La cadena que sale de la brida de un motor. `puestas`: las que ya cuelgan de ella y, de las sueltas, la más cercana de cada clase. */
export interface Cadena {
  /** La brida del motor por donde sale el giro. */
  motor: BridaPuesta;
  puestas: Partial<Record<PapelTransmision, Uid>>;
  /** Las que de verdad están unidas, en orden. */
  unidas: PapelTransmision[];
  /** La caja es una armada en la mesa (D-177): `puestas.caja` es su brida de entrada, y va entera. */
  armada?: DatosDeCaja;
  /** No hay caja, pero sí una propia puesta en el carro a la que le falta algo: se termina en la mesa, y no se tapa con una comprada (BL-T19-ARREGLOS, H6). */
  aMedias?: CajaAMedias;
}

/** La entrada (`z+`) o la salida (`z-`) de una pieza de la cadena. Las de una caja armada son sus dos bridas chicas. */
export function bridaDeCadena(g: Pick<GrafoVehiculo, 'piezas'>, def: BuscarDef, c: Pick<Cadena, 'puestas' | 'armada'>, papel: PapelTransmision, lado: 'z+' | 'z-'): BridaPuesta | null {
  const de = (uid: Uid | undefined, id: string) => bridaDe(def, g.piezas.find((p) => p.uid === uid), id);
  if (papel !== 'caja' || !c.armada) return de(c.puestas[papel], lado);
  return de(lado === 'z+' ? c.armada.caja.entrada : c.armada.caja.salida, BRIDA_CHICA);
}

/** Las medidas de una cadena; con una caja armada, sus relaciones son las que dan sus dientes. */
export function configDe(g: GrafoVehiculo, def: BuscarDef, motor: Uid | null, c: Pick<Cadena, 'puestas' | 'armada'>): ConfigConLargo {
  if (!c.armada) return configDeCadena(g, def, motor, c.puestas);
  const suya = configDeCaja(c.armada);
  // Sin reversa, la 1.ª ocupa su lugar en la cuenta: ya es la que más carga.
  const transmision = { ...suya, reversa: suya.reversa || suya.marchas![0]! };
  return configDeCadena({ ...g, piezas: g.piezas.map((p) => (p.uid === c.puestas.caja ? { ...p, transmision } : p)) }, def, motor, c.puestas);
}

/** Las cadenas del vehículo, una por brida de motor libre o en uso. Una brida tapada (la punta de un cigüeñal con su volante) no cuenta. */
export function cadenasDe(g: GrafoVehiculo, def: BuscarDef): Cadena[] {
  const parejas = parejasDeBridas(g);
  const porUid = new Map(g.piezas.map((p) => [p.uid, p]));
  const usados = new Set(g.uniones.flatMap((u) => [`${u.a.pieza}/${u.a.punto}`, `${u.b.pieza}/${u.b.punto}`]));
  const r: Cadena[] = [];
  const tomadas = new Set<Uid>();
  const armadas = new Map(cajasArmadas(g, def).map((c) => [c.caja.entrada, c]));
  for (const p of g.piezas) {
    if (papelDeTransmision(p.tipo) || p.tipo === TIPO_BRIDA_CHICA) continue;
    for (const motor of bridasPuestas(def, p)) {
      if ((usados.has(`${p.uid}/${motor.punto}`) && !parejas.has(clave(motor)))) continue;
      const cadena: Cadena = { motor, puestas: {}, unidas: [] };
      for (let e: ExtremoGiro | undefined = parejas.get(clave(motor)); e; ) {
        const q = porUid.get(e.pieza);
        const armada = armadas.get(e.pieza);
        const papel = armada ? 'caja' : q && papelDeTransmision(q.tipo);
        if (!papel || cadena.puestas[papel]) break;
        cadena.puestas[papel] = e.pieza;
        cadena.unidas.push(papel);
        tomadas.add(e.pieza);
        if (papel === 'diferencial') break;
        if (armada) cadena.armada = armada;
        e = parejas.get(armada ? `${armada.caja.salida}/${BRIDA_CHICA}` : `${e.pieza}/${e.brida === 'z+' ? 'z-' : 'z+'}`);
      }
      r.push(cadena);
    }
  }
  for (const c of r) {
    const cerca = (papel: PapelTransmision) => g.piezas.filter((p) => papelDeTransmision(p.tipo) === papel && !tomadas.has(p.uid)).sort((a, b) => vec(a.posicion).distanceTo(c.motor.posicion) - vec(b.posicion).distanceTo(c.motor.posicion))[0];
    for (const papel of PAPELES_TRANSMISION) {
      const p = c.puestas[papel] ? undefined : cerca(papel);
      if (!p) continue;
      c.puestas[papel] = p.uid;
      tomadas.add(p.uid);
    }
  }
  propiasSinCadena(g, def, r, [...armadas.values()], tomadas);
  return r;
}

/** Las cadenas sin caja, con la propia que va en el carro: una entera que se soltó de sus bridas es su caja; una a la que le falta algo queda dicha en `aMedias`. */
function propiasSinCadena(g: GrafoVehiculo, def: BuscarDef, cadenas: Cadena[], armadas: readonly DatosDeCaja[], tomadas: ReadonlySet<Uid>): void {
  const sin = cadenas.filter((c) => !c.puestas.caja);
  if (!sin.length || !g.piezas.some((p) => p.tipo === TIPO_BRIDA_CHICA || p.conjunto !== undefined)) return;
  const parejas = parejasDeBridas(g);
  const lejos = (c: Cadena, piezas: readonly Uid[]) => Math.min(...g.piezas.filter((p) => piezas.includes(p.uid)).map((p) => vec(p.posicion).distanceTo(c.motor.posicion)));
  // Primero la que va unida al acople de este motor; si ninguna, la más cercana.
  const suya = <T extends { piezas: Uid[] }>(c: Cadena, de: readonly T[]): T | undefined => {
    const tras = c.puestas.acople && parejas.get(`${c.puestas.acople}/z-`)?.pieza;
    return de.find((x) => tras !== undefined && x.piezas.includes(tras)) ?? [...de].sort((a, b) => lejos(c, a.piezas) - lejos(c, b.piezas))[0];
  };
  const enteras = armadas.filter((a) => !tomadas.has(a.caja.entrada) && vaEnElCarro(g, a.piezas));
  const medias = cajasAMedias(g, def);
  for (const c of sin) {
    const entera = suya(c, enteras);
    if (entera) {
      c.puestas.caja = entera.caja.entrada;
      c.armada = entera;
      enteras.splice(enteras.indexOf(entera), 1);
      continue;
    }
    const media = suya(c, medias);
    if (!media) continue;
    c.aMedias = media;
    medias.splice(medias.indexOf(media), 1);
  }
}

/** Dos bridas puestas una contra otra. La del cardán se inclina con él: basta con que se miren. */
const seTocan = (a: BridaPuesta | null, b: BridaPuesta | null, inclinada: boolean): boolean => !!a && !!b && a.posicion.distanceTo(b.posicion) < 1e-3 && a.normal.dot(b.normal) < (inclinada ? -0.5 : -0.999);

/** ¿Se une o se engancha alguna de esas piezas con otra de afuera? */
function vaEnElCarro(g: GrafoVehiculo, piezas: readonly Uid[]): boolean {
  const suyas = new Set(piezas);
  return [...g.uniones, ...(g.giros ?? [])].some((u) => suyas.has(u.a.pieza) !== suyas.has(u.b.pieza));
}

// — Los tamaños que cambian (D-174) —

/** La escala con que una pieza queda del tamaño que piden sus ajustes; la del cardán la da su largo. Pura. */
function escalaPedida(papel: PapelTransmision, config: ConfigTransmisionCompleta, base: Vec3): Vec3 {
  if (papel === 'caja') return [1, 1, largoDeCajaM(config.marchas.length) / base[2]];
  const diametroMm = papel === 'acople' ? (config.acople === 'convertidor' ? config.convertidorDiametroMm : config.embragueDiametroMm) : papel === 'diferencial' ? config.coronaMm : 0;
  const k = diametroMm > DIAMETRO_GRANDE_MM ? LADO_GRANDE_M / LADO_TRANSMISION_M : 1;
  return papel === 'diferencial' ? [k, k, k] : [k, k, 1];
}

export function conEscala(p: PiezaColocada, escala: Vec3): PiezaColocada {
  const e = escala.map((x) => Math.round(x * 1e6) / 1e6) as Vec3;
  if (escalaDe(p).every((x, i) => Math.abs(x - e[i]!) < 1e-6)) return p;
  const { parametros: _antes, ...resto } = p;
  return e.every((x) => x === 1) ? resto : { ...resto, parametros: { ...UNO, escala: e } };
}

/** Lo que mide una pieza sin escala, en m. */
const medidaBase = (def: BuscarDef, p: PiezaColocada): Vec3 => {
  const { parametros: _sin, ...suelta } = p;
  return medidasLocales(colliderEscalado(def(p.tipo)!, suelta));
};

/** La misma pieza con el tamaño que le toca, sin moverla. */
export function conSuTamano(def: BuscarDef, p: PiezaColocada, config: ConfigTransmisionCompleta): PiezaColocada {
  const papel = papelDeTransmision(p.tipo);
  return !papel || papel === 'cardan' ? p : conEscala(p, escalaPedida(papel, config, medidaBase(def, p)));
}

// — Las poses —

/** El giro con el eje Z local a lo largo de `z` y el Y local lo más arriba que se pueda. */
function giroCon(z: Vector3): Quaternion {
  const arriba = Math.abs(z.y) > 0.99 ? new Vector3(0, 0, 1) : new Vector3(0, 1, 0);
  const x = arriba.clone().cross(z).normalize();
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, z.clone().cross(x), z));
}
function en(p: PiezaColocada, centro: Vector3, q: Quaternion): PiezaColocada {
  const rotacion = gradosDe(q, 0.001).map((g) => Math.round(g * 1000) / 1000 || 0) as Vec3;
  return { ...p, posicion: vec4(centro), rotacion, enGrilla: false };
}

/** La pieza con su brida `z+` contra esa: un acople en su motor, una caja en su acople. */
export function contraBrida(def: BuscarDef, p: PiezaColocada, b: BridaPuesta): PiezaColocada {
  const z = b.normal.clone().negate();
  const largo = medidasLocales(colliderEscalado(def(p.tipo)!, p))[2];
  return en(p, b.posicion.clone().addScaledVector(b.normal, largo / 2), giroCon(z));
}

/** El ángulo mayor de las dos juntas de un cardán entre esas bridas, en grados. */
export function anguloDeCardan(desde: BridaPuesta, hasta: BridaPuesta): number {
  const va = hasta.posicion.clone().sub(desde.posicion);
  const grados = (n: Vector3) => (va.lengthSq() < 1e-9 ? 0 : (va.angleTo(n) * 180) / Math.PI);
  return Math.max(grados(desde.normal), grados(hasta.normal.clone().negate()));
}

/** El cardán estirado entre dos bridas. */
export function entreBridas(def: BuscarDef, p: PiezaColocada, desde: BridaPuesta, hasta: BridaPuesta): PiezaColocada {
  const z = desde.posicion.clone().sub(hasta.posicion);
  const largo = z.length();
  if (largo < 0.01) return p;
  return en(conEscala(p, [1, 1, largo / medidaBase(def, p)[2]]), desde.posicion.clone().add(hasta.posicion).multiplyScalar(0.5), giroCon(z.divideScalar(largo)));
}

// — Las ruedas —

export interface RuedaPuesta {
  pieza: Uid;
  /** Su cubo, donde llega el semieje. */
  posicion: Vector3;
  /** Hacia el centro del carro, a lo largo de su eje. */
  normal: Vector3;
}

/** Las ruedas a las que ningún giro llega todavía. `aunque`: el diferencial cuyos semiejes no cuentan. */
export function ruedasLibres(g: GrafoVehiculo, def: BuscarDef, aunque: Uid | null = null): RuedaPuesta[] {
  const movidas = new Set((g.giros ?? []).filter((x) => x.a.pieza !== aunque && x.b.pieza !== aunque).flatMap((x) => [x.a.pieza, x.b.pieza]));
  return g.piezas.flatMap((p) => {
    const d = def(p.tipo);
    if (!d || !esCategoriaRueda(d.categoria) || movidas.has(p.uid)) return [];
    const eje = puntosEnVehiculo(d, p).find((x) => x.id === 'eje');
    return eje ? [{ pieza: p.uid, posicion: eje.posicion, normal: eje.normal }] : [];
  });
}

/** Dos ruedas en línea: se miran, y sus cubos están sobre el mismo eje. */
export interface ParDeRuedas {
  a: RuedaPuesta;
  b: RuedaPuesta;
  /** De `a` a `b`, unitario. */
  eje: Vector3;
  anchoM: number;
}
export function paresDeRuedas(ruedas: readonly RuedaPuesta[]): ParDeRuedas[] {
  const r: ParDeRuedas[] = [];
  ruedas.forEach((a, i) => {
    for (const b of ruedas.slice(i + 1)) {
      const va = b.posicion.clone().sub(a.posicion);
      const anchoM = va.length();
      if (anchoM < 0.05) continue;
      const eje = va.divideScalar(anchoM);
      if (eje.dot(a.normal) > 0.98 && eje.dot(b.normal) < -0.98) r.push({ a, b, eje, anchoM });
    }
  });
  return r;
}

const SALIDAS_DIFERENCIAL = ['x+', 'x-'] as const;

/** La rueda en línea con cada lado del diferencial: la más cercana dentro de `TOLERANCIA_SEMIEJE_M` en alto y en largo. */
export function semiejesDe(g: GrafoVehiculo, def: BuscarDef, dif: PiezaColocada): { brida: string; rueda: Uid }[] {
  const q = cuaternionDe(dif.rotacion).invert();
  const libres = ruedasLibres(g, def, dif.uid);
  return bridasPuestas(def, dif).flatMap((b) => {
    if (!(SALIDAS_DIFERENCIAL as readonly string[]).includes(b.brida)) return [];
    const n = b.normal.clone().applyQuaternion(q);
    const buenas = libres
      .filter((w) => w.normal.dot(b.normal) < -0.98)
      .map((w) => ({ w, va: w.posicion.clone().sub(b.posicion).applyQuaternion(q) }))
      .filter(({ va }) => va.x * n.x > -0.02 && Math.abs(va.y) <= TOLERANCIA_SEMIEJE_M + 1e-4 && Math.abs(va.z) <= TOLERANCIA_SEMIEJE_M + 1e-4)
      .sort((x, y) => Math.abs(x.va.x) - Math.abs(y.va.x));
    return buenas[0] ? [{ brida: b.brida, rueda: buenas[0].w.pieza }] : [];
  });
}

// — Cambiar el grafo —

/** Un grafo a medio cambiar: copia lo que toca y nada más. */
export class Cambio {
  readonly grafo: GrafoVehiculo;
  constructor(g: GrafoVehiculo) {
    this.grafo = { ...g, piezas: [...g.piezas], uniones: [...g.uniones], giros: [...(g.giros ?? [])] };
  }

  pieza(uid: Uid | undefined): PiezaColocada | undefined {
    return uid === undefined ? undefined : this.grafo.piezas.find((p) => p.uid === uid);
  }
  poner(p: PiezaColocada): void {
    const i = this.grafo.piezas.findIndex((x) => x.uid === p.uid);
    if (i < 0) this.grafo.piezas.push(p);
    else if (this.grafo.piezas[i] !== p) this.grafo.piezas[i] = p;
  }

  /** Quita lo que lleva esa brida. */
  soltar(e: ExtremoGiro): void {
    const es = (x: ExtremoGiro) => x.pieza === e.pieza && x.brida === e.brida;
    const g = this.grafo;
    g.uniones = g.uniones.filter((u) => !esUnionDeBridas(u) || !(es({ pieza: u.a.pieza, brida: u.conector!.a.id }) || es({ pieza: u.b.pieza, brida: u.conector!.b.id })));
    g.giros = g.giros!.filter((x) => !es(x.a) && !es(x.b));
  }

  /** Atornilla dos bridas. Si ya lo estaban, no cambia nada. */
  atornillar(a: BridaPuesta, b: BridaPuesta): void {
    if (this.juntas(a, b)) return;
    this.soltar(a);
    this.soltar(b);
    const u: Union = { uid: nuevoUid(this.grafo, 'u'), tipo: 'fija', a: { pieza: a.pieza, punto: a.punto }, b: { pieza: b.pieza, punto: b.punto }, conector: { a: { id: a.brida, clase: 'brida' }, b: { id: b.brida, clase: 'brida' } } };
    this.grafo.uniones.push(u);
  }

  girar(a: ExtremoGiro, b: ExtremoGiro): void {
    if (this.juntas(a, b)) return;
    this.soltar(a);
    this.soltar(b);
    this.grafo.giros!.push({ uid: nuevoUid(this.grafo, 'g'), a: { pieza: a.pieza, brida: a.brida }, b: { pieza: b.pieza, brida: b.brida } });
  }
  quitarGiro(uid: Uid): void {
    this.grafo.giros = this.grafo.giros!.filter((x) => x.uid !== uid);
  }

  juntas(a: ExtremoGiro, b: ExtremoGiro): boolean {
    const o = parejasDeBridas(this.grafo).get(clave(a));
    return !!o && clave(o) === clave(b);
  }

  /** El grafo terminado: sin `giros` si no queda ninguno. */
  fin(): GrafoVehiculo {
    const { giros, ...resto } = this.grafo;
    return giros?.length ? this.grafo : resto;
  }
}

/** Pone los semiejes del diferencial con las ruedas que tiene en línea, y quita los que ya no llegan. */
export function ponerSemiejes(c: Cambio, def: BuscarDef, uid: Uid): number {
  const dif = c.pieza(uid);
  if (!dif) return 0;
  const buenos = semiejesDe(c.grafo, def, dif);
  const tiene = (x: Giro, s: { brida: string; rueda: Uid }) => [x.a, x.b].some((e) => e.pieza === uid && e.brida === s.brida) && [x.a, x.b].some((e) => e.pieza === s.rueda);
  for (const x of c.grafo.giros!) {
    const mia = [x.a, x.b].find((e) => e.pieza === uid && (SALIDAS_DIFERENCIAL as readonly string[]).includes(e.brida));
    const otra = mia === x.a ? x.b : x.a;
    if (mia && esCategoriaRueda(def(c.pieza(otra.pieza)?.tipo ?? '')?.categoria) && !buenos.some((s) => tiene(x, s))) c.quitarGiro(x.uid);
  }
  for (const s of buenos) c.girar({ pieza: uid, brida: s.brida }, { pieza: s.rueda, brida: 'eje' });
  return buenos.length;
}

/** ¿Se puede estirar un cardán así? El ángulo y el largo, en sus límites (D-174). */
export const cardanCabe = (largoM: number, grados: number): boolean => largoM >= LARGO_CARDAN_M.min - 1e-4 && largoM <= LARGO_CARDAN_M.max + 1e-4 && grados <= ANGULO_CARDAN_GRADOS.max + 1e-4;

/** Lleva una caja armada entera, sin moverle nada por dentro, hasta que su brida de entrada quede contra esa. `giroGrados`: lo que gira además sobre el eje de la brida. */
export function cajaContra(c: Cambio, entrada: BridaPuesta, desde: BridaPuesta, giroGrados = 0): void {
  const contra = desde.normal.clone().negate();
  const q = new Quaternion().setFromAxisAngle(contra, (giroGrados * Math.PI) / 180).multiply(new Quaternion().setFromUnitVectors(entrada.normal, contra));
  const m: Rigida = { q, t: desde.posicion.clone().sub(entrada.posicion.clone().applyQuaternion(q)) };
  if (m.t.length() < 1e-5 && 1 - Math.abs(q.w) < 1e-9) return;
  const g = c.grafo;
  const conjunto = c.pieza(entrada.pieza)!.conjunto;
  const suyas = new Set(g.piezas.filter((p) => p.uid === entrada.pieza || (conjunto !== undefined && p.conjunto === conjunto)).map((p) => p.uid));
  const girar = (v: Vec3) => vec(v).applyQuaternion(q).toArray().map((x) => Math.round(x * 1e6) / 1e6 || 0) as Vec3;
  g.piezas = g.piezas.map((p) => (suyas.has(p.uid) ? { ...p, posicion: llevarPunto(m, p.posicion), rotacion: llevarGiro(m, p.rotacion), enGrilla: false } : p));
  g.uniones = g.uniones.map((u) =>
    suyas.has(u.a.pieza) && suyas.has(u.b.pieza) ? { ...u, ...(u.ancla ? { ancla: llevarPunto(m, u.ancla) } : {}), ...(u.eje ? { eje: girar(u.eje) } : {}), a: u.a.normal ? { ...u.a, normal: girar(u.a.normal) } : u.a, b: u.b.normal ? { ...u.b, normal: girar(u.b.normal) } : u.b } : u,
  );
}

/** Vuelve a poner en su sitio las piezas `cuales` de una cadena, en orden: el acople contra el motor, la caja contra el acople y el cardán entre la caja y el diferencial. `aunqueNoQuepa`: para enseñar un cardán que no se puede poner. */
export function encadenar(c: Cambio, def: BuscarDef, cadena: Pick<Cadena, 'motor' | 'puestas' | 'armada'>, cuales: ReadonlySet<PapelTransmision>, aunqueNoQuepa = false): void {
  const { puestas } = cadena;
  const config = () => configDe(c.grafo, def, cadena.motor.pieza, cadena);
  const lado = (papel: PapelTransmision, brida: 'z+' | 'z-') => bridaDeCadena(c.grafo, def, cadena, papel, brida);
  let desde: BridaPuesta | null = bridaDe(def, c.pieza(cadena.motor.pieza), cadena.motor.brida);
  for (const papel of ['acople', 'caja'] as const) {
    const p = c.pieza(puestas[papel]);
    if (!p) {
      desde = null;
      continue;
    }
    if (cuales.has(papel) && desde) {
      if (papel === 'caja' && cadena.armada) cajaContra(c, lado('caja', 'z+')!, desde);
      else c.poner(contraBrida(def, conSuTamano(def, p, config()), desde));
      c.atornillar(desde, lado(papel, 'z+')!);
    }
    desde = lado(papel, 'z-');
  }
  const dif = c.pieza(puestas.diferencial);
  if (dif && cuales.has('diferencial')) {
    c.poner(conSuTamano(def, dif, config()));
    ponerSemiejes(c, def, dif.uid);
  }
  const cardan = c.pieza(puestas.cardan);
  if (!cardan || !cuales.has('cardan') || !desde) return;
  const hasta = lado('diferencial', 'z+');
  if (!hasta) {
    c.poner(contraBrida(def, conEscala(cardan, [1, 1, 1]), desde));
    c.atornillar(desde, lado('cardan', 'z+')!);
    return;
  }
  const cabe = llega(desde, hasta);
  // Uno que no llega se queda en la caja, como estaba, y suelta el diferencial.
  c.poner(cabe || aunqueNoQuepa ? entreBridas(def, cardan, desde, hasta) : contraBrida(def, cardan, desde));
  c.atornillar(desde, lado('cardan', 'z+')!);
  const punta = { pieza: cardan.uid, brida: 'z-' };
  if (cabe || aunqueNoQuepa) c.girar(punta, hasta);
  else c.soltar(punta);
}

const llega = (desde: BridaPuesta, hasta: BridaPuesta): boolean => cardanCabe(desde.posicion.distanceTo(hasta.posicion), anguloDeCardan(desde, hasta));

/**
 * Lo que sigue a cada cambio del vehículo: cada pieza de la transmisión con su tamaño, el cardán estirado entre sus dos bridas y los semiejes que tocan. Va en el mismo paso de Deshacer que
 * el cambio. Un vehículo sin estas piezas vuelve tal cual, el mismo objeto. Un cardán que ya no llega se queda sin su giro: el camino dice que falta.
 */
export function alDiaTransmision(g: GrafoVehiculo, def: BuscarDef): GrafoVehiculo {
  if (!g.piezas.some((p) => papelDeTransmision(p.tipo))) return g;
  const c = new Cambio(conBridasJuntas(g, def));
  const vistas = new Set<Uid>();
  for (const cadena of cadenasDe(g, def)) {
    volverAUnirCaja(c, def, cadena);
    const { puestas, unidas } = cadena;
    const config = configDe(c.grafo, def, cadena.motor.pieza, cadena);
    const cambian = new Set<PapelTransmision>();
    for (const papel of unidas) {
      const p = c.pieza(puestas[papel])!;
      vistas.add(p.uid);
      if (conSuTamano(def, p, config) !== p) cambian.add(papel);
    }
    // Con otro largo, lo que va detrás se corre.
    if (cambian.has('acople') && unidas.includes('caja')) cambian.add('caja');
    const cardan = c.pieza(puestas.cardan);
    if (cardan && unidas.includes('cardan') && (cambian.size || !cardanEnSuSitio(c.grafo, def, cardan) || puedeLlegar(c.grafo, def, cadena))) cambian.add('cardan');
    if (cambian.size) encadenar(c, def, cadena, cambian);
  }
  for (const p of c.grafo.piezas) {
    const papel = papelDeTransmision(p.tipo);
    if (papel === 'diferencial') ponerSemiejes(c, def, p.uid);
    // Una suelta no sigue a ningún motor: su tamaño es el de sus propios ajustes.
    if (papel && !vistas.has(p.uid)) c.poner(conSuTamano(def, p, configDeCadena(c.grafo, def, null, { [papel]: p.uid })));
  }
  const iguales = <T>(a: readonly T[], b: readonly T[]) => a.length === b.length && a.every((x, i) => x === b[i]);
  const n = c.grafo;
  return iguales(n.piezas, g.piezas) && iguales(n.uniones, g.uniones) && iguales(n.giros!, g.giros ?? []) ? g : c.fin();
}

/** Una caja propia que volvió a estar entera, con sus bridas donde estaban: se atornillan otra vez a las del acople y el cardán que las tocan (BL-T19-ARREGLOS, H6). */
function volverAUnirCaja(c: Cambio, def: BuscarDef, cadena: Cadena): void {
  if (!cadena.armada) return;
  for (const [antes, despues] of [['acople', 'caja'], ['caja', 'cardan']] as const) {
    const [a, b] = [bridaDeCadena(c.grafo, def, cadena, antes, 'z-'), bridaDeCadena(c.grafo, def, cadena, despues, 'z+')];
    if (seTocan(a, b, despues === 'cardan') && !c.juntas(a!, b!)) c.atornillar(a!, b!);
  }
}

/** Dos bridas una contra otra que quedaron fijas por tocarse (al mover, al pegar): también se pasan el giro. El mismo grafo si no hay ninguna así. */
function conBridasJuntas(g: GrafoVehiculo, def: BuscarDef): GrafoVehiculo {
  const pieza = new Map(g.piezas.map((p) => [p.uid, p]));
  const deTransmision = (uid: Uid) => papelDeTransmision(pieza.get(uid)?.tipo ?? '') !== null;
  let cambia = false;
  const uniones = g.uniones.map((u) => {
    if (u.tipo !== 'fija' || u.conector || (!deTransmision(u.a.pieza) && !deTransmision(u.b.pieza))) return u;
    const de = (e: Union['a']) => {
      const p = pieza.get(e.pieza);
      return p && bridasPuestas(def, p).find((b) => b.punto === e.punto);
    };
    const [a, b] = [de(u.a), de(u.b)];
    if (!a || !b || a.posicion.distanceTo(b.posicion) > 1e-3 || a.normal.dot(b.normal) > -0.999) return u;
    cambia = true;
    return { ...u, conector: { a: { id: a.brida, clase: 'brida' as const }, b: { id: b.brida, clase: 'brida' as const } } };
  });
  return cambia ? { ...g, uniones } : g;
}

/** ¿Sigue el cardán entre las dos bridas a las que se unió? */
function cardanEnSuSitio(g: GrafoVehiculo, def: BuscarDef, cardan: PiezaColocada): boolean {
  const parejas = parejasDeBridas(g);
  return bridasPuestas(def, cardan).every((b) => {
    const o = parejas.get(clave(b));
    const otra = o && bridaDe(def, g.piezas.find((p) => p.uid === o.pieza), o.brida);
    return !otra || otra.posicion.distanceTo(b.posicion) < 1e-3;
  });
}

/** ¿Hay un diferencial sin mover al alcance de un cardán con su otra punta suelta? */
function puedeLlegar(g: GrafoVehiculo, def: BuscarDef, c: Cadena): boolean {
  const [desde, punta, hasta] = [bridaDeCadena(g, def, c, 'caja', 'z-'), bridaDeCadena(g, def, c, 'cardan', 'z-'), bridaDeCadena(g, def, c, 'diferencial', 'z+')];
  if (!desde || !punta || !hasta) return false;
  const parejas = parejasDeBridas(g);
  return !parejas.has(clave(punta)) && !parejas.has(clave(hasta)) && llega(desde, hasta);
}
