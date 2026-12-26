// Nodo `encaje-conectores` (F16, D-140): la pieza en la mano. Con cada movimiento del dedo decide qué la guía (conector, cuadrícula o superficie), y guarda lo
// que eligió el jugador: su giro, el conector de «Siguiente» y lo que corrió con las flechas. No toca la pantalla ni el modelo; se prueba en Node.
import { Quaternion, Vector3 } from 'three';
import { botonDeCara } from '../../catalogo/conectores';
import { papelDeTransmision } from '../../catalogo/transmision-armada/piezas';
import type { Uid, Vec3 } from '../../contratos/comunes';
import type { SuperficieBajoPuntero } from '../../contratos/seleccion';
import { GIRO_MANO_GRADOS, PASO_CUADRICULA_FINO_M, PASO_CUADRICULA_M, type CandidatoEncaje, type EncajeEnMano } from '../../contratos/conectores';
import { CONECTORES_MOTOR, papelDeTipo, type PapelMotor } from '../../contratos/motor-chico';
import { puedeSerViva } from '../../contratos/transmision';
import { CELDA_M, type AsignacionControl, type GrafoVehiculo, type PiezaColocada, type Union } from '../../contratos/vehiculo';
import { esUnionDeMecanismo } from '../../fisica/puras';
import type { Engrane } from '../../vehiculo/engranar';
import { gradosDe, type BuscarDef } from '../../vehiculo/geometria';
import { candidataEnSuelo, conQueChoca, controlesDe, type ExtrasPieza } from '../candidata';
import { encajar, superficieBajoRayo, type CandidataEncaje, type RayoVehiculo } from '../encaje-superficie';
import type { EjeGiro } from '../giro';
import { candidataEnCelda, candidataEnConector, caraDeLaMano, conEngranes, grafoConMano, piezaEnLaMano, recorridoM, type CandidataMano, type PiezaEnLaMano } from './candidatas';
import { celdaEnCara, conMismoPaso, giroSobreCara, caraMasChica, caraTocada, quedaLugar, tapasDe, type Celda } from './cuadricula';
import { claveDeSitio, elegirSitio, radiosParaMano, sitiosCerca, type RadiosIman, type SitioConector } from './iman';
import { conectoresPuestos, recibe, type CaraPuesta } from './puestos';
import { conArticulo, nombreCortoDe, nombreDeCara, nombreDeConector } from './nombres';
import { enSuperficie, sitiosDeTransmision, type EnManoTransmision, type SitioTransmision } from './sitios-transmision';
import { deDonde, medidaDe } from './textos-transmision';

/** Dónde apunta el dedo o el ratón: el rayo de la cámara y cuánto mide un píxel a cada fondo. */
export interface PunteroMano {
  rayo: RayoVehiculo;
  metrosPorPx: (fondoM: number) => number;
  /** ¿Con el dedo? Una pieza chica se agarra desde más lejos que con el ratón (F17). */
  tactil?: boolean;
}

/** Un conector a la vista: dónde va su aro y qué número lleva. */
export interface LuzConector {
  posicion: Vector3;
  /** El índice en `EncajeEnMano.candidatos`. */
  indice: number;
}

/** `entra`: un eje o un pasador; `recibe`: solo tiene agujeros; `botones`: sus caras agarran las de otra pieza; `brida` (F19): una pieza de la transmisión. */
export type FormaDeEncajar = 'entra' | 'recibe' | 'botones' | 'brida';

export interface ResultadoMano {
  encaje: EncajeEnMano;
  candidata: CandidataMano | CandidataEncaje | null;
  /** La cara bajo el dedo cuando manda la superficie. */
  superficie: SuperficieBajoPuntero | null;
  /** Los centros de los botones que agarra. */
  agarrados: Vector3[];
  /** De un botón agarrado al de al lado, en m: con 0,025 se dibujan chicos (F17). */
  pasoM: number;
  /** Qué pasa con el engranaje que toca (F17, D-153). */
  engrane: Engrane | null;
  luces: LuzConector[];
  /** F18 (D-165): no hay nada cerca y se ofrece el suelo: ahí queda suelta. */
  enSuelo?: boolean;
  /** F19 (D-174): lo de una pieza de la transmisión: a qué da, su aviso y sus cifras. */
  transmision?: EnManoTransmision;
}

/**
 * F18 (D-162): la pieza ya con su pose y sus uniones, sin buscar un encaje. La pone quien ya sabe dónde va (un kit). Entra tal cual, con su uid y sus uniones, si el uid está libre,
 * sus vecinas están puestas y no choca. Solo el dedo o «Siguiente» la llevan a otro lado; R y las flechas no la mueven.
 */
export interface SitioPose {
  tipo: 'pose';
  /** La pieza puesta con la que encaja, como en los otros sitios: la que se nombra al soltarla. Null si no se une a ninguna. */
  pieza: Uid | null;
  /** La de la mano, ya puesta: del mismo tipo, con su uid, su pose y sus medidas. */
  colocada: PiezaColocada;
  uniones: Union[];
  /** Ausente: los de fábrica de su categoría, como en cualquier pieza que se coloca. */
  controles?: AsignacionControl[];
  /** Piezas con las que se cruza a propósito (el pistón va dentro del bloque): no cuentan como choque. */
  ignorar?: readonly Uid[];
  /** Con la mesa abierta, la mano solo ve el conjunto: las piezas de afuera a las que esta también se une (el bloque del motor, a su chasis). */
  afuera?: readonly Uid[];
}

/** F17 (BL-T17-GUIA): un sitio exacto donde poner la pieza de la mano, sin apuntar: uno de sus conectores en uno puesto, su cara contra otra o (F18) una pose ya lista. */
export type SitioDeMano = { tipo: 'conector'; mano: string; pieza: string; conector: string } | { tipo: 'cara'; pieza: string; punto: string } | SitioPose;

/** F19 (D-174): uno de los sitios de una pieza de la transmisión (`sitiosDeTransmision`); sin clave, el mejor. */
export interface SitioDeTransmision {
  tipo: 'transmision';
  clave: string | null;
}

/** F18 (D-165): en el suelo, o en el piso de la mesa, sin unirse a nada. */
export interface SitioSuelo {
  tipo: 'suelo';
  x: number;
  z: number;
}

type Fijado = { tipo: 'conector'; clave: string; deslizM: number | null } | { tipo: 'cara'; pieza: string; punto: string; celda: Celda | null } | SitioSuelo | SitioPose | SitioDeTransmision;

/** F19: a esta distancia de uno de sus sitios, una pieza de la transmisión salta a él, en m y en px. */
const CERCA_SITIO_M = 0.35;
const CERCA_SITIO_PX = 48;

/** «Pon antes una varilla» solo sale con el dedo casi encima del agujero: más lejos, la pieza todavía puede ir por la superficie. En m y en px. Con una pieza chica, en el
 * alcance de su imán. */
const SOBRE_AGUJERO_M = 0.06;
const SOBRE_AGUJERO_PX = 14;

/** Las piezas que van dentro del bloque de motor: buscan su conector detrás de la pared que se toca, a media anchura de un tramo. */
const DENTRO_DEL_BLOQUE: ReadonlySet<PapelMotor | null> = new Set<PapelMotor>(['ciguenal', 'biela', 'piston']);

/** Las piezas de los motores que ya tienen su bloque. Otro bloque en la mano no va en su cigüeñal ni en su pistón: va al lado. */
function motoresConBloque(g: GrafoVehiculo): Set<string> {
  const deMotor = new Set(g.piezas.filter((p) => papelDeTipo(p.tipo)).map((p) => p.uid));
  const r = new Set(g.piezas.filter((p) => papelDeTipo(p.tipo) === 'bloque').map((p) => p.uid));
  for (let antes = -1; antes !== r.size; ) {
    antes = r.size;
    for (const u of g.uniones) if (r.has(u.a.pieza) !== r.has(u.b.pieza) && deMotor.has(u.a.pieza) && deMotor.has(u.b.pieza)) r.add(u.a.pieza).add(u.b.pieza);
  }
  return r;
}

/** El vehículo como lo ve otro bloque en la mano: la punta del cigüeñal queda a ras del costado, y lo que se toca ahí es el costado. */
function sinLoDeAdentro(g: GrafoVehiculo): GrafoVehiculo {
  const armados = motoresConBloque(g);
  return armados.size ? { ...g, piezas: g.piezas.filter((p) => !armados.has(p.uid) || !DENTRO_DEL_BLOQUE.has(papelDeTipo(p.tipo))) } : g;
}

/** Por qué una pose ya no se puede poner tal cual (el vehículo cambió desde que se pidió), o null. */
function problemaDePose(g: GrafoVehiculo, s: SitioPose): string | null {
  const { uid } = s.colocada;
  const puestas = new Set(g.piezas.map((p) => p.uid));
  if (puestas.has(uid)) return 'esa pieza ya está puesta';
  for (const u of s.afuera ?? []) puestas.add(u);
  const une = (a: Uid, b: Uid) => (a === uid && puestas.has(b)) || (b === uid && puestas.has(a));
  return s.uniones.every((u) => une(u.a.pieza, u.b.pieza)) ? null : 'falta una pieza a la que se une';
}

/** Más allá, el rayo casi va paralelo al suelo y un píxel son varios metros. */
const SUELO_LEJOS_M = 60;

/** Dónde corta el rayo el suelo, o null si no lo toca o lo toca lejísimos. */
export function sueloBajoRayo(r: RayoVehiculo, alturaM: number): Pick<SitioSuelo, 'x' | 'z'> | null {
  const [o, d] = [new Vector3(...r.origen), new Vector3(...r.dir).normalize()];
  const t = d.y < -1e-3 ? (alturaM - o.y) / d.y : -1;
  if (t <= 0 || t > SUELO_LEJOS_M) return null;
  const p = o.addScaledVector(d, t);
  return { x: p.x, z: p.z };
}

const lejos = (): EncajeEnMano => ({ estado: 'lejos', candidatos: [], elegido: null, union: null, noEncaja: null });
const claveCara = (c: Pick<CaraPuesta, 'pieza' | 'cara'>) => `${c.pieza}/${c.cara.punto}`;

export class ManoEncaje {
  private mano: PiezaEnLaMano | null = null;
  private base = new Quaternion();
  private giro = 0;
  /** El eje de «Más»: null gira sobre la normal de la cara o el eje del agujero. */
  private ejeElegido: EjeGiro | null = null;
  private puntero: PunteroMano | null = null;
  private agarrado: string | null = null;
  private celda: { cara: string; celda: Celda } | null = null;
  private fijado: Fijado | null = null;
  /** «Siguiente» desde lejos recorre todos los sitios del vehículo, no solo los de alrededor del dedo. */
  private todos = false;
  /** La puso la guía en su sitio (`ponerEn`): se ofrece solo ese, aunque no encaje, para decir por qué. */
  private guiado = false;
  private ultimo: ResultadoMano | null = null;
  private sueltoAhora = false;

  constructor(
    private readonly grafo: () => GrafoVehiculo,
    private readonly def: BuscarDef,
    /** F18: a qué altura está el suelo donde se deja una pieza suelta, en m, y si ahí se va de a 25 mm (la mesa). */
    private readonly sueloM: () => number = () => 0,
    private readonly pasoFino: () => boolean = () => false,
  ) {}

  /** Toma otra pieza (o ninguna): el giro y lo elegido vuelven a cero. */
  tomar(tipo: string | null, extras?: ExtrasPieza): void {
    this.mano = tipo ? piezaEnLaMano(this.def, tipo, extras) : null;
    this.base = new Quaternion();
    this.giro = 0;
    this.ejeElegido = null;
    this.puntero = null;
    this.soltarSitio();
  }

  private soltarSitio(): void {
    this.agarrado = null;
    this.celda = null;
    this.fijado = null;
    this.todos = false;
    this.guiado = false;
    this.ultimo = null;
  }

  /** F17: pone la pieza en ese sitio sin que nadie lo toque. Se queda ahí hasta que el dedo, «Siguiente» o las flechas la lleven a otro. */
  ponerEn(s: SitioDeMano | SitioSuelo | SitioDeTransmision, puntero: PunteroMano): ResultadoMano {
    this.soltarSitio();
    this.puntero = puntero;
    this.guiado = this.todos = s.tipo !== 'suelo';
    if (s.tipo === 'pose' || s.tipo === 'suelo' || s.tipo === 'transmision') this.fijado = s;
    else this.fijado = s.tipo === 'cara' ? { tipo: 'cara', pieza: s.pieza, punto: s.punto, celda: null } : { tipo: 'conector', clave: `${s.mano}>${s.pieza}/${s.conector}`, deslizM: null };
    return this.recalcular();
  }

  private soltarPose(): void {
    this.fijado = null;
    this.todos = this.guiado = false;
  }

  /** F17: la misma pieza en el mismo sitio con otra medida. En una pose (F18) ya no es la pieza que iba ahí: vuelve a mandar el dedo. */
  cambiarExtras(extras: ExtrasPieza | undefined): void {
    if (!this.mano) return;
    if (this.fijado?.tipo === 'pose') this.soltarPose();
    this.mano = piezaEnLaMano(this.def, this.mano.tipo, extras);
    if (this.puntero) this.recalcular();
  }

  /** ¿Sigue donde la puso la guía? */
  get estaGuiada(): boolean {
    return this.guiado;
  }

  get resultado(): ResultadoMano | null {
    return this.ultimo;
  }

  get eje(): EjeGiro | null {
    return this.ejeElegido;
  }

  /** «Suelto»: sin conector ni cuadrícula, manda la superficie. */
  get suelto(): boolean {
    return this.sueltoAhora;
  }
  ponerSuelto(si: boolean): void {
    if (si === this.sueltoAhora) return;
    this.sueltoAhora = si;
    this.fijado = null;
    this.todos = this.guiado = false;
    this.recalcular();
  }

  /** El giro sobre la normal, en grados. En un conector o en la cuadrícula vale el cuarto de vuelta más cercano. */
  get giroGrados(): number {
    return this.giro;
  }
  private get cuartos(): number {
    return Math.round(this.giro / GIRO_MANO_GRADOS.conector) * GIRO_MANO_GRADOS.conector;
  }

  /** ¿Tiene esta pieza algún conector o cara con botones? Sin nada de eso, siempre va por la superficie. */
  get tieneConectores(): boolean {
    return !!this.mano && (this.mano.pasantes.length > 0 || this.mano.caras.length > 0 || this.esDeTransmision);
  }

  /** F19: ¿es una de las cuatro piezas de la transmisión? Va en sus propios sitios (`sitiosDeTransmision`). */
  get esDeTransmision(): boolean {
    return !!this.mano && papelDeTransmision(this.mano.tipo) !== null;
  }

  get formaDeEncajar(): FormaDeEncajar | null {
    if (this.esDeTransmision) return 'brida';
    const p = this.mano?.pasantes ?? [];
    if (p.some((c) => c.sexo === 'macho')) return 'entra';
    if (p.length) return this.mano!.caras.length ? 'botones' : 'recibe';
    return this.mano?.caras.length ? 'botones' : null;
  }

  /** El dedo se movió: vuelve a mandar él, no lo elegido con «Siguiente» ni con las flechas. */
  apuntar(p: PunteroMano): ResultadoMano {
    if (this.fijado?.tipo === 'conector') this.agarrado = this.fijado.clave;
    this.fijado = null;
    this.todos = this.guiado = false;
    this.puntero = p;
    return this.recalcular();
  }

  /** La pieza salió de la escena. */
  alejar(): void {
    this.soltarSitio();
  }

  /** Vuelve a calcular con lo último que se apuntó o eligió (cambió el giro o el vehículo). */
  recalcular(): ResultadoMano {
    this.ultimo = this.conVivas(this.calcular());
    return this.ultimo;
  }

  /** F19 (D-178): lo que se encaja desde ahora se mueve al manejar. Una pose ya lista (un kit) trae las suyas. */
  private conVivas(r: ResultadoMano): ResultadoMano {
    const c = r.candidata;
    if (!c || this.fijado?.tipo === 'pose' || !c.uniones.some(puedeSerViva)) return r;
    const g = this.grafo();
    const con = { ...g, piezas: [...g.piezas, c.pieza] };
    return { ...r, candidata: { ...c, uniones: c.uniones.map((u) => (puedeSerViva(u) && esUnionDeMecanismo(u, con, this.def) ? { ...u, viva: true as const } : u)) } };
  }

  private calcular(): ResultadoMano {
    const nada: ResultadoMano = { encaje: lejos(), candidata: null, superficie: null, agarrados: [], pasoM: PASO_CUADRICULA_M, engrane: null, luces: [] };
    const { mano, puntero } = this;
    if (!mano || !puntero) return nada;
    const g = this.grafo();
    if (this.fijado?.tipo === 'pose') return this.fijado.colocada.tipo === mano.tipo ? { ...nada, ...this.enPose(g, mano, this.fijado) } : nada;
    if (this.fijado?.tipo === 'cara') {
      const cara = this.buscarCara(this.fijado.pieza, this.fijado.punto);
      const r = cara && this.enCara(g, mano, cara, null, this.fijado.celda);
      return r ?? nada;
    }
    if (this.fijado?.tipo === 'suelo') return this.enElSuelo(g, mano, this.fijado) ?? nada;
    const deTransmision = this.esDeTransmision && !this.sueltoAhora ? this.enTransmision(g, mano, puntero) : null;
    if (deTransmision) return deTransmision;
    const visible = papelDeTipo(mano.tipo) === 'bloque' ? sinLoDeAdentro(g) : g;
    const sup = superficieBajoRayo(visible, this.def, puntero.rayo);
    const fondo = sup ? new Vector3(...sup.punto).distanceTo(new Vector3(...puntero.rayo.origen)) : null;
    const conector = this.sueltoAhora ? null : this.enConector(g, mano, puntero, fondo);
    if (conector) return conector;
    this.agarrado = null;
    if (!sup) return this.enElSuelo(g, mano, sueloBajoRayo(puntero.rayo, this.sueloM())) ?? nada;
    const n = new Vector3(...sup.normal);
    const punto = new Vector3(...sup.punto);
    const tocada = mano.caras.length && !this.sueltoAhora ? caraTocada(visible, this.def, sup.pieza, punto, n) : null;
    const cara = tocada && mano.ladoCortoM !== null ? caraMasChica(visible, this.def, tocada, punto) : tocada;
    const enCuadricula = cara && this.enCara(g, mano, cara, punto, null);
    if (enCuadricula?.candidata?.valida) return enCuadricula;
    const enSup = encajar(g, this.def, mano.tipo, sup, this.giro, mano.extras);
    const c = enSup?.valida ? conEngranes(g, this.def, enSup) : enSup && { ...enSup, engrane: null };
    // Donde la cuadrícula choca y la superficie no (un motor de lado impar entre dos ruedas, que solo cabe centrado), manda la superficie: el dedo pide ese sitio.
    if (enCuadricula && !c?.valida) return enCuadricula;
    this.celda = null;
    const t = c && this.esDeTransmision ? enSuperficie(g, this.def, { ...c, noEncaja: null, agarrados: [] }, sup.pieza) : null;
    if (t) return { ...nada, superficie: sup, candidata: t.candidata, encaje: { ...lejos(), estado: 'superficie', union: t.candidata.valida ? 'fija' : null }, transmision: t.enMano };
    return { ...nada, superficie: sup, candidata: c, engrane: c?.engrane ?? null, encaje: { ...lejos(), estado: 'superficie', union: c?.valida ? (c.uniones[0]?.tipo === 'bisagra' ? 'bisagra' : 'fija') : null } };
  }

  // ——— F19: los sitios de una pieza de la transmisión ———

  private guardados: { grafo: GrafoVehiculo; mano: PiezaEnLaMano; sitios: SitioTransmision[] } | null = null;

  /** Los sitios de la pieza en la mano. Se guardan: no dependen del dedo, y con cien piezas calcularlos en cada movimiento costaría de más. */
  private sitiosSuyos(g: GrafoVehiculo, mano: PiezaEnLaMano): SitioTransmision[] {
    if (this.guardados?.grafo !== g || this.guardados.mano !== mano) this.guardados = { grafo: g, mano, sitios: sitiosDeTransmision(g, this.def, mano.tipo, mano.extras) };
    return this.guardados.sitios;
  }

  /** El sitio elegido o, sin elegir, el que queda cerca del dedo; null si ninguno. */
  private enTransmision(g: GrafoVehiculo, mano: PiezaEnLaMano, p: PunteroMano): ResultadoMano | null {
    const sitios = this.sitiosSuyos(g, mano);
    const f = this.fijado?.tipo === 'transmision' ? this.fijado : null;
    let i = f ? Math.max(0, f.clave === null ? 0 : sitios.findIndex((s) => s.clave === f.clave)) : -1;
    if (!f) {
      const [o, dir] = [new Vector3(...p.rayo.origen), new Vector3(...p.rayo.dir).normalize()];
      let cerca = Infinity;
      sitios.forEach((s, k) => {
        const va = s.centro.clone().sub(o);
        const fondo = Math.max(0, va.dot(dir));
        const d = va.addScaledVector(dir, -fondo).length();
        if (d < cerca && d <= Math.max(CERCA_SITIO_M, CERCA_SITIO_PX * p.metrosPorPx(fondo))) [cerca, i] = [d, k];
      });
    }
    const s = sitios[i];
    if (!s) return null;
    const c = s.candidata;
    const candidatos: CandidatoEncaje[] = sitios.map((x) => ({
      mano: 'z+',
      puesta: { pieza: x.pieza ?? '', conector: x.brida },
      nombre: x.enMano.papel === 'diferencial' ? `entre las ruedas ${deDonde(g, this.def, x.clave.split('+'))}` : `en la brida ${conArticulo(nombreCortoDe(g, this.def, x.pieza!), true)}`,
      distanciaM: 0,
      resultado: x.candidata.noEncaja ?? { encaja: true, union: 'fija' },
    }));
    const medida = c.valida ? medidaDe(grafoConMano(g, c), this.def, c.pieza.uid) : null;
    return {
      encaje: { estado: 'conector', candidatos, elegido: i, union: c.valida ? 'fija' : null, noEncaja: c.noEncaja },
      candidata: c,
      superficie: null,
      agarrados: [],
      pasoM: PASO_CUADRICULA_M,
      engrane: null,
      luces: sitios.map((x, indice) => ({ indice, posicion: x.centro })),
      transmision: { ...s.enMano, medida },
    };
  }

  /** F18 (D-165): la pieza apoyada en el suelo, sin uniones, en la cuadrícula de 0,5 m (de 25 mm si es chica). Con el vehículo vacío no se ofrece: la primera cae como siempre. */
  private enElSuelo(g: GrafoVehiculo, mano: PiezaEnLaMano, donde: Pick<SitioSuelo, 'x' | 'z'> | null): ResultadoMano | null {
    if (!donde || !g.piezas.length) return null;
    const giro = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), (this.giro * Math.PI) / 180).multiply(this.base);
    const c = candidataEnSuelo(g, this.def, mano.tipo, new Vector3(donde.x, 0, donde.z), gradosDe(giro), mano.extras, { alturaM: this.sueloM(), ...(mano.ladoCortoM !== null || this.pasoFino() ? { pasoM: PASO_CUADRICULA_FINO_M } : {}) });
    if (!c) return null;
    const con = c.valida ? null : conQueChoca(g, this.def, c.pieza);
    const noEncaja = con ? { encaja: false as const, codigo: 'choca' as const, motivo: c.motivo!, con } : null;
    return { encaje: { ...lejos(), estado: 'superficie', noEncaja }, candidata: { ...c, agarrados: [], engrane: null, noEncaja }, superficie: null, agarrados: [], pasoM: PASO_CUADRICULA_M, engrane: null, luces: [], enSuelo: true };
  }

  /** F18 (D-162): la candidata de una pose ya lista. No se buscan conectores: las uniones son las que trae. */
  private enPose(g: GrafoVehiculo, mano: PiezaEnLaMano, s: SitioPose): Pick<ResultadoMano, 'candidata' | 'encaje'> {
    const pieza = structuredClone(s.colocada);
    const uniones = structuredClone(s.uniones);
    const controles = s.controles ? structuredClone(s.controles) : controlesDe(pieza, mano.def.categoria);
    const primera = uniones.find((u) => u.a.pieza === s.pieza || u.b.pieza === s.pieza) ?? uniones[0];
    const objetivo = primera ? (primera.a.pieza === pieza.uid ? primera.b : primera.a) : null;
    const base = { pieza, uniones, controles, objetivo: objetivo && { pieza: objetivo.pieza, punto: objetivo.punto }, agarrados: [], engrane: null };
    // Sin uniones se apoya donde dice; con ellas queda encajada, como en la cuadrícula.
    const estado = primera ? 'cuadricula' : 'superficie';
    const motivo = problemaDePose(g, s);
    const con = motivo ? null : conQueChoca(g, this.def, pieza, new Set(s.ignorar));
    if (motivo || con) {
      const choca = 'choca con otra pieza';
      const noEncaja = con ? { encaja: false as const, codigo: 'choca' as const, motivo: choca, con } : null;
      return { candidata: { ...base, valida: false, motivo: motivo ?? choca, noEncaja }, encaje: { ...lejos(), estado, noEncaja } };
    }
    const tipo = primera?.tipo;
    return { candidata: { ...base, valida: true, noEncaja: null }, encaje: { ...lejos(), estado, union: tipo === undefined ? null : tipo === 'bisagra' || tipo === 'corredera' ? tipo : 'fija' } };
  }

  /** El alcance del imán a ese fondo, según lo que se lleva y con qué se apunta. */
  private radios(p: PunteroMano): (fondoM: number) => RadiosIman {
    const lado = this.mano?.ladoCortoM ?? null;
    return (f) => radiosParaMano(lado, p.metrosPorPx(f), !!p.tactil);
  }

  private sitios(g: GrafoVehiculo, mano: PiezaEnLaMano, p: PunteroMano, fondo: number | null): SitioConector[] {
    const papel = papelDeTipo(mano.tipo);
    const op = { chica: mano.ladoCortoM !== null && !DENTRO_DEL_BLOQUE.has(papel), tuboM: mano.tuboM, ...(papel === 'bloque' ? { ignorar: motoresConBloque(g) } : {}) };
    if (this.todos) return sitiosCerca(g, this.def, mano.pasantes, p.rayo, () => Infinity, null, op);
    const radios = this.radios(p);
    return sitiosCerca(g, this.def, mano.pasantes, p.rayo, (f) => radios(f).sueltaM, fondo, op);
  }

  private enConector(g: GrafoVehiculo, mano: PiezaEnLaMano, p: PunteroMano, fondo: number | null): ResultadoMano | null {
    if (!mano.pasantes.length) return null;
    const sitios = this.sitios(g, mano, p, fondo);
    const buenos = sitios.filter((s) => s.resultado.encaja);
    const fijado = this.fijado?.tipo === 'conector' ? this.fijado : null;
    let elegido = fijado ? (buenos.find((s) => claveDeSitio(s) === fijado.clave) ?? (this.guiado ? sitios.find((s) => claveDeSitio(s) === fijado.clave) : null) ?? null) : elegirSitio(buenos, this.agarrado, this.radios(p));
    // F17: con un pistón que no cabe en el cilindro que se toca, lo útil es decirlo, y no saltar a otro agujero del mismo bloque que queda detrás.
    const [e, enBoca] = [elegido, sitios.find((s) => s.puesta.clase === 'camisa')];
    if (e && !fijado && enBoca && !enBoca.resultado.encaja && enBoca.puesta.pieza === e.puesta.pieza && enBoca.distanciaM <= e.distanciaM && enBoca.fondoM < e.fondoM) elegido = enBoca;
    if (!elegido) elegido = this.sitioQueNoVale(sitios, p);
    if (!elegido) return null;
    this.agarrado = elegido.resultado.encaja ? claveDeSitio(elegido) : null;
    // Lo que se ofrece en «Siguiente»: lo que está al alcance del imán y, siempre, lo elegido.
    const lista = elegido.resultado.encaja && !this.guiado ? buenos.filter((s) => s === elegido || this.todos || s.distanciaM <= this.radios(p)(s.fondoM).agarraM) : [elegido];
    const c = candidataEnConector(g, this.def, mano, elegido, { base: this.base, giroGrados: this.cuartos, deslizM: fijado?.deslizM ?? null, haciaCamara: new Vector3(...p.rayo.dir).negate() });
    const indice = lista.indexOf(elegido);
    const candidatos: CandidatoEncaje[] = lista.map((s) => ({
      mano: s.mano.id,
      puesta: { pieza: s.puesta.pieza, conector: s.puesta.id },
      nombre: nombreDeConector(g, this.def, s.puesta),
      distanciaM: s.distanciaM,
      resultado: s === elegido && c.noEncaja ? c.noEncaja : s.resultado,
    }));
    const vistos = new Set<string>();
    const luces: LuzConector[] = [];
    [indice, ...lista.keys()].forEach((i) => {
      const s = lista[i]!;
      const donde = `${s.puesta.pieza}/${s.puesta.id}`;
      if (vistos.has(donde)) return;
      vistos.add(donde);
      luces.push({ indice: i, posicion: this.luzDe(s, p, i === indice ? c : null) });
    });
    // F17: una biela que se une por las dos puntas a la vez lleva un aro en cada una.
    for (const u of c.valida && papelDeTipo(mano.tipo) === 'biela' ? c.uniones.slice(1) : []) if (u.ancla) luces.push({ indice, posicion: new Vector3(...u.ancla) });
    const union = c.noEncaja ? null : elegido.resultado.encaja ? elegido.resultado.union : null;
    return { encaje: { estado: 'conector', candidatos, elegido: indice, union, noEncaja: c.noEncaja }, candidata: c, superficie: null, agarrados: [], pasoM: PASO_CUADRICULA_M, engrane: c.engrane, luces };
  }

  /** Dónde va el aro: en la boca del agujero que mira a la cámara, o en el tramo del eje donde queda la pieza. */
  private luzDe(s: SitioConector, p: PunteroMano, c: CandidataMano | null): Vector3 {
    if (!recibe(s.puesta)) {
      const t = c ? new Vector3(...c.pieza.posicion).sub(s.puesta.posicion).dot(s.puesta.eje) : s.tramoM;
      return s.puesta.posicion.clone().addScaledVector(s.puesta.eje, Math.max(-s.puesta.largoM / 2, Math.min(s.puesta.largoM / 2, t)));
    }
    const lado = s.puesta.eje.dot(new Vector3(...p.rayo.dir)) < 0 ? 1 : -1;
    return s.puesta.posicion.clone().addScaledVector(s.puesta.eje, (lado * s.puesta.largoM) / 2);
  }

  /** Sin nada que encaje cerca: el conector que el jugador parece buscar y por qué no se puede. */
  private sitioQueNoVale(sitios: readonly SitioConector[], p: PunteroMano): SitioConector | null {
    return (
      sitios.find((s) => {
        if (s.resultado.encaja) return false;
        if (s.resultado.codigo === 'dos-agujeros' && this.mano?.ladoCortoM == null) return s.distanciaM <= Math.max(SOBRE_AGUJERO_M, SOBRE_AGUJERO_PX * p.metrosPorPx(s.fondoM));
        return s.distanciaM <= this.radios(p)(s.fondoM).agarraM;
      }) ?? null
    );
  }

  private buscarCara(pieza: string, punto: string): CaraPuesta | null {
    const p = this.grafo().piezas.find((x) => x.uid === pieza);
    const d = p && this.def(p.tipo);
    return p && d ? (conectoresPuestos(d, p).caras.find((c) => c.cara.punto === punto) ?? null) : null;
  }

  private enCara(g: GrafoVehiculo, mano: PiezaEnLaMano, puesta: CaraPuesta, punto: Vector3 | null, celdaFija: Celda | null): ResultadoMano | null {
    const suya = caraDeLaMano(mano, puesta.normal, this.base);
    if (!suya) return null;
    const { mia, cara } = conMismoPaso(suya, puesta);
    const clave = claveCara(cara);
    const previa = this.celda?.cara === clave ? this.celda.celda : null;
    // Dos caras por las que sale un eje de giro se juntan con los ejes en línea: dos bloques de motor, dos cigüeñales. Las flechas la corren.
    const alineada: Celda | null = mia.enEje && cara.cara.enEje ? [0, 0] : null;
    const celda = celdaFija ?? alineada ?? celdaEnCara(mia, giroSobreCara(mia, cara, this.base, this.cuartos), cara, punto ?? cara.centro, previa);
    const c = candidataEnCelda(g, this.def, mano, mia, cara, celda, this.base, this.cuartos);
    if (!c) return null;
    this.celda = { cara: clave, celda };
    if (this.fijado?.tipo === 'cara') this.fijado = { ...this.fijado, celda };
    const u = c.uniones.find((x) => x.a.pieza === cara.pieza)!;
    const candidato: CandidatoEncaje = {
      mano: u.conector?.b.id ?? botonDeCara(mia, mia.lugares[0]!).id,
      puesta: { pieza: cara.pieza, conector: u.conector?.a.id ?? botonDeCara(cara.cara, cara.cara.lugares[0]!).id },
      nombre: nombreDeCara(g, this.def, cara),
      distanciaM: 0,
      resultado: c.noEncaja ?? { encaja: true, union: 'fija' },
    };
    return { encaje: { estado: 'cuadricula', candidatos: [candidato], elegido: 0, union: c.valida ? 'fija' : null, noEncaja: c.noEncaja }, candidata: c, superficie: null, agarrados: c.agarrados, pasoM: mia.pasoM, engrane: c.engrane, luces: [] };
  }

  // ——— Siguiente, girar y las flechas ———

  /**
   * Las caras con botones a la vista de todo el vehículo, de la más cercana al dedo a la más lejana: por donde pasa «Siguiente» con una pieza sin ejes ni agujeros. De un
   * motor, a la culata solo se le ofrece la tapa del bloque: en un costado, o en la punta del cigüeñal que asoma por él, no tapa nada.
   */
  private carasLibres(): CaraPuesta[] {
    const g = this.grafo();
    const r = this.puntero!.rayo;
    const [o, dir] = [new Vector3(...r.origen), new Vector3(...r.dir).normalize()];
    const esCulata = papelDeTipo(this.mano?.tipo ?? '') === 'culata';
    const caras = g.piezas.flatMap((p) => {
      const d = this.def(p.tipo);
      const suyas = d ? conectoresPuestos(d, p).caras : [];
      return esCulata && papelDeTipo(p.tipo) !== null ? suyas.filter((c) => papelDeTipo(p.tipo) === 'bloque' && c.cara.punto === CONECTORES_MOTOR.bloque.tapa) : suyas;
    });
    const lejosDe = (c: CaraPuesta) => {
      const w = c.centro.clone().sub(o);
      const f = Math.max(0, w.dot(dir));
      // Una cara que no mira a la cámara va después de todas las que sí.
      return w.addScaledVector(dir, -f).length() + (c.normal.dot(dir) < 0 ? 0 : 1000);
    };
    const tapas = tapasDe(g, this.def);
    return caras
      .filter((c) => quedaLugar(g, this.def, c, this.mano?.ladoCortoM != null, tapas))
      .map((c) => ({ c, d: lejosDe(c) }))
      .sort((a, b) => a.d - b.d)
      .map((x) => x.c);
  }

  /**
   * «Siguiente» (] y [): pasa a otro conector que sirve, por distancia. Con uno solo cerca, o con la pieza lejos de todo, recorre los de todo el vehículo empezando
   * por el más cercano. Devuelve false si la pieza no tiene por dónde encajar (sigue los puntos de siempre).
   */
  siguiente(paso: 1 | -1, puntero: PunteroMano): boolean {
    const mano = this.mano;
    if (!mano || !this.tieneConectores || this.sueltoAhora) return false;
    this.puntero ??= puntero;
    if (this.fijado?.tipo === 'pose') this.soltarPose();
    this.guiado = false;
    if (this.esDeTransmision) {
      const sitios = this.sitiosSuyos(this.grafo(), mano);
      if (!sitios.length) return false;
      const de = this.ultimo?.transmision && this.ultimo.encaje.estado === 'conector' ? this.ultimo.encaje.elegido! : -1;
      this.fijado = { tipo: 'transmision', clave: sitios[de < 0 ? (paso > 0 ? 0 : sitios.length - 1) : (de + paso + sitios.length) % sitios.length]!.clave };
      this.recalcular();
      return true;
    }
    if (mano.pasantes.length) {
      const antes = this.ultimo?.encaje;
      const conUno = antes?.estado === 'conector' && !antes.noEncaja;
      if (!conUno || antes.candidatos.length < 2) this.todos = true;
      const g = this.grafo();
      const lista = this.sitios(g, mano, this.puntero, null).filter((s) => s.resultado.encaja && (this.todos || s.distanciaM <= this.radios(this.puntero!)(s.fondoM).agarraM || claveDeSitio(s) === this.agarrado));
      if (lista.length) {
        const i = this.agarrado ? lista.findIndex((s) => claveDeSitio(s) === this.agarrado) : -1;
        const j = i < 0 ? (paso > 0 ? 0 : lista.length - 1) : (i + paso + lista.length) % lista.length;
        this.fijado = { tipo: 'conector', clave: claveDeSitio(lista[j]!), deslizM: null };
        this.recalcular();
        return true;
      }
      this.todos = false;
    }
    if (!mano.caras.length) return false;
    const caras = this.carasLibres();
    // Una culata sin más tapas se queda donde está: los puntos de siempre la llevarían a un costado del bloque.
    if (!caras.length) return papelDeTipo(mano.tipo) === 'culata' && this.grafo().piezas.some((p) => papelDeTipo(p.tipo) === 'bloque');
    let i = this.celda ? caras.findIndex((c) => claveCara(c) === this.celda!.cara) : -1;
    if (i < 0 && paso < 0) i = 0;
    for (let k = 0; k < caras.length; k++) {
      i = (i + paso + caras.length) % caras.length;
      this.celda = null;
      this.fijado = { tipo: 'cara', pieza: caras[i]!.pieza, punto: caras[i]!.cara.punto, celda: null };
      const r = this.recalcular();
      if (r.candidata?.valida) return true;
    }
    return !!this.ultimo?.candidata;
  }

  /** Elige un conector de la lista a la vista (tocar su número). */
  elegir(indice: number): boolean {
    const c = this.ultimo?.encaje.candidatos[indice];
    if (!c || this.ultimo!.encaje.estado !== 'conector') return false;
    if (this.ultimo!.transmision) this.fijado = { tipo: 'transmision', clave: this.sitiosSuyos(this.grafo(), this.mano!)[indice]!.clave };
    else this.fijado = { tipo: 'conector', clave: `${c.mano}>${c.puesta.pieza}/${c.puesta.conector}`, deslizM: null };
    this.recalcular();
    return true;
  }

  /** El eje de «Más»; elegir el mismo lo suelta. */
  elegirEje(e: EjeGiro | null): void {
    this.ejeElegido = this.ejeElegido === e ? null : e;
  }

  /** Gira la pieza en la mano: sobre la normal o el eje del conector, o sobre el eje elegido en «Más». En la superficie, siempre sobre la normal de la cara. */
  girar(grados: number, eje: EjeGiro | null = this.ejeElegido): void {
    if (this.fijado?.tipo === 'pose' || (this.ultimo?.transmision && this.ultimo.encaje.estado === 'conector')) return;
    if (!eje || this.ultimo?.encaje.estado === 'superficie') this.giro = (((this.giro + grados) % 360) + 360) % 360;
    else {
      const v = new Vector3(eje === 'x' ? 1 : 0, eje === 'y' ? 1 : 0, eje === 'z' ? 1 : 0);
      this.base = new Quaternion().setFromAxisAngle(v, (grados * Math.PI) / 180).multiply(this.base);
    }
    this.celda = null;
    if (this.fijado?.tipo === 'cara') this.fijado = { ...this.fijado, celda: null };
    this.recalcular();
  }

  /**
   * Una flecha: en la cuadrícula mueve un botón; en un conector, a lo largo de su eje corre la pieza, y de lado pasa al conector que sigue hacia allá. `dir`, en el
   * marco del vehículo. Devuelve false si por ahí no hay más, y null si la pieza no está ni en uno ni en otra.
   */
  mover(dir: Vec3): boolean | null {
    const r = this.ultimo;
    const mano = this.mano;
    if (!r || !mano || !this.puntero || this.fijado?.tipo === 'pose') return null;
    this.guiado = false;
    const d = new Vector3(...dir).normalize();
    if (r.encaje.estado === 'cuadricula' && this.celda) {
      const [pieza, punto] = this.celda.cara.split('/') as [string, string];
      const puesta = this.buscarCara(pieza, punto);
      const suya = puesta && caraDeLaMano(mano, puesta.normal, this.base);
      if (!puesta || !suya) return null;
      const { mia, cara } = conMismoPaso(suya, puesta);
      const [du, dv] = [d.dot(cara.u), d.dot(cara.v)];
      const k = Math.abs(du) >= Math.abs(dv) ? 0 : 1;
      const s = Math.sign(k ? dv : du);
      const antes = this.celda.celda;
      const quiero: Celda = [antes[0], antes[1]];
      quiero[k] += s * mia.pasoM;
      const punteado = cara.centro.clone().addScaledVector(cara.u, quiero[0]).addScaledVector(cara.v, quiero[1]);
      const celda = celdaEnCara(mia, giroSobreCara(mia, cara, this.base, this.cuartos), cara, punteado);
      if (Math.abs(celda[k] - antes[k]) < 1e-6) return false;
      this.fijado = { tipo: 'cara', pieza, punto, celda };
      if (this.recalcular().candidata) return true;
      this.fijado = { tipo: 'cara', pieza, punto, celda: antes };
      this.recalcular();
      return false;
    }
    if (r.enSuelo && r.candidata) return this.moverPorElSuelo(d, r.candidata.pieza.posicion);
    if (r.encaje.estado !== 'conector' || !this.agarrado || !r.candidata) return null;
    const sitios = sitiosCerca(this.grafo(), this.def, mano.pasantes, this.puntero.rayo, () => Infinity, null).filter((s) => s.resultado.encaja);
    const aqui = sitios.find((s) => claveDeSitio(s) === this.agarrado);
    if (!aqui) return null;
    const alLargo = d.dot(aqui.puesta.eje);
    if (Math.abs(alLargo) > 0.7) {
      const paso = recibe(aqui.mano) || mano.ladoCortoM !== null ? PASO_CUADRICULA_FINO_M : PASO_CUADRICULA_M;
      const q = r.candidata.pieza;
      const mio = conectoresPuestos(mano.def, q).pasantes.find((x) => x.id === aqui.mano.id)!;
      const t = mio.posicion.clone().sub(aqui.puesta.posicion).dot(aqui.puesta.eje);
      const tope = recorridoM(aqui);
      const nuevo = Math.min(tope, Math.max(-tope, t + Math.sign(alLargo) * paso));
      if (Math.abs(nuevo - t) < 1e-6) return false;
      this.fijarConector(aqui, nuevo);
      return true;
    }
    let mejor: SitioConector | null = null;
    let cerca = Infinity;
    for (const s of sitios) {
      if (s.mano.id !== aqui.mano.id || s.puesta === aqui.puesta) continue;
      const v = s.puesta.posicion.clone().sub(aqui.puesta.posicion);
      const largo = v.length();
      if (largo < 1e-6 || v.dot(d) / largo < 0.6 || largo >= cerca) continue;
      [mejor, cerca] = [s, largo];
    }
    if (!mejor) return false;
    this.fijarConector(mejor, null);
    return true;
  }

  /** Una flecha en el suelo: un paso por el eje del vehículo que más se parece a ella. */
  private moverPorElSuelo(d: Vector3, [x, , z]: Vec3): boolean {
    const paso = this.mano!.ladoCortoM !== null || this.pasoFino() ? PASO_CUADRICULA_FINO_M : CELDA_M;
    const porX = Math.abs(d.x) >= Math.abs(d.z);
    this.fijado = { tipo: 'suelo', x: x + (porX ? Math.sign(d.x) * paso : 0), z: z + (porX ? 0 : Math.sign(d.z) * paso) };
    this.recalcular();
    return true;
  }

  private fijarConector(s: SitioConector, deslizM: number | null): void {
    this.fijado = { tipo: 'conector', clave: claveDeSitio(s), deslizM };
    this.todos = true;
    this.recalcular();
  }
}
