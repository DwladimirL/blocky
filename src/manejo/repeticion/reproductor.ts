// Nodo `repeticion-prueba` (F15, D-131, D-132): el reproductor. Con la física quieta, pone la escena en cualquier instante de lo grabado: la posición se
// interpola en línea recta y el giro con slerp, y nunca a través de una reaparición. Los mandos le hablan con `OrdenRepeticion` y leen `EstadoRepeticion`
// (`src/contratos/repeticion.ts`). No importa la física (D-124) ni escribe el grafo (D-11): al volver al taller sigue funcionando.
import { Quaternion, Vector3 } from 'three';
import type { Uid, Vec3 } from '../../contratos/comunes';
import {
  mismaCamara,
  ordenRepeticionBienFormada,
  type CamaraRepeticion,
  type EstadoRepeticion,
  type MarcaRepeticion,
  type OrdenRepeticion,
  type OrigenRepeticion,
  type VelocidadRepeticion,
} from '../../contratos/repeticion';
import type { EstadoEnganche } from '../../contratos/rieles';
import type { PoseObjeto } from '../../fisica/objetos';
import { condicionesEn } from '../../mundo/escenarios';
import type { Escena } from '../../render/escena';
import { CursorSucesos } from './eventos';
import { CANAL, CANALES_POR_ENGANCHE, CANALES_POR_MOTOR_PROPIO, ESTADOS_ENGANCHE, type Grabacion } from './grabadora';

/** Lo que se usa de la escena (`src/render/escena.ts`). */
export type EscenaRepeticion = Pick<
  Escena,
  | 'abrirRepeticion'
  | 'cerrarRepeticion'
  | 'fijarTiempoRepeticion'
  | 'ponerCamaraRepeticion'
  | 'seguirRepeticion'
  | 'listaCamaras'
  | 'indiceCamara'
  | 'moverCuerpo'
  | 'moverPiezaACuerpo'
  | 'abollarPieza'
  | 'restaurarPieza'
  | 'girarHelice'
  | 'mostrarMotorCorte'
  | 'moverMotorCorte'
  | 'fijarCielo'
  | 'fijarClimaEscena'
> &
  Partial<Pick<Escena, 'mostrarMotoresArmados' | 'moverMotorArmado' | 'moverMotoresPropios'>>;

/** Dónde se dibuja: la escena y, si la prueba los tenía, los objetos del escenario (`DibujoObjetosMundo`) y los enganches (`DibujoEnganches`). */
export interface DestinoRepeticion {
  escena: EscenaRepeticion;
  objetos?: { ponerPoses(poses: readonly PoseObjeto[]): void } | null;
  enganches?: { actualizar(puntos: readonly { id: string; a: Vec3; b: Vec3; estado: EstadoEnganche }[]): void } | null;
}

const TEXTO_FALLO = 'No se pudo mostrar la repetición. La prueba sigue donde estaba. Puedes abrirla de nuevo.';
const TEXTO_FALLO_TALLER = 'No se pudo mostrar la repetición. Puedes abrirla de nuevo.';

/** A qué parte del paso entre dos muestras (0 a 1) se toma un instante por la muestra de al lado, al ir de muestra en muestra. */
const PEGADO_A_MUESTRA = 0.1;

export class ReproductorRepeticion {
  private abiertaDesde: OrigenRepeticion | null = null;
  private instanteS = 0;
  private duracionS = 0;
  private velocidad: VelocidadRepeticion = 1;
  private enMarcha = false;
  private camara: CamaraRepeticion = { tipo: 'libre' };
  private camaras: CamaraRepeticion[] = [];
  private marcas: MarcaRepeticion[] = [];
  private lectura: { velocidadKmh: number; altitudM: number } | null = null;
  private cursor: CursorSucesos | null = null;
  /** La muestra dibujada, para saber si se cruzó una reaparición. */
  private k = 0;
  private fallo: string | null = null;
  private readonly pos = new Vector3();
  private readonly posB = new Vector3();
  private readonly rot = new Quaternion();
  private readonly rotB = new Quaternion();

  constructor(
    readonly grabacion: Grabacion,
    private readonly destino: DestinoRepeticion,
  ) {}

  get abierta(): boolean {
    return this.abiertaDesde !== null;
  }

  get estado(): EstadoRepeticion {
    const abierta = this.abierta;
    return {
      disponible: this.grabacion.disponible,
      fallo: this.fallo,
      abiertaDesde: this.abiertaDesde,
      duracionS: abierta ? this.duracionS : this.grabacion.duracionS,
      muestrasPorSegundo: this.grabacion.anillo.cadaPasos === 1 ? 60 : 30,
      instanteS: this.instanteS,
      velocidad: this.velocidad,
      enMarcha: this.enMarcha,
      alFinal: abierta && this.instanteS >= this.duracionS,
      camara: this.camara,
      camaras: this.camaras,
      marcas: this.marcas,
      lectura: this.lectura,
    };
  }

  /** Hace lo que pide un mando. Una orden mal armada, o que no va con la repetición cerrada, no hace nada y devuelve false. */
  ordenar(o: OrdenRepeticion): boolean {
    if (!ordenRepeticionBienFormada(o).ok) return false;
    if (o.orden === 'abrir') return this.abrir(o.desde);
    if (!this.abierta) return false;
    switch (o.orden) {
      case 'cerrar':
        this.cerrar();
        return true;
      case 'reproducir':
        if (this.instanteS >= this.duracionS) this.irA(0);
        this.enMarcha = this.abierta;
        return this.abierta;
      case 'pausar':
        this.enMarcha = false;
        return true;
      case 'ir-a':
        return this.irA(o.instanteS);
      case 'saltar':
        return this.irA(this.instanteS + o.segundos);
      case 'saltar-muestras': {
        this.enMarcha = false;
        const { anillo } = this.grabacion;
        const { k, alfa } = anillo.buscar(anillo.inicioS + this.instanteS);
        // BL-T15-ARREGLOS: al pausar, el instante cae casi siempre a una fracción de milisegundo de una muestra. Pegado a ella, cuenta como esa muestra: si no,
        // el primer «un cuadro» iba a la que ya se veía y no movía nada.
        const pegada = alfa <= PEGADO_A_MUESTRA ? k : alfa >= 1 - PEGADO_A_MUESTRA ? k + 1 : null;
        const base = pegada ?? (o.muestras < 0 ? k + 1 : k);
        const destino = Math.min(anillo.cuantas - 1, Math.max(0, base + o.muestras));
        return this.irA(anillo.tiempo(destino) - anillo.inicioS);
      }
      case 'velocidad':
        this.velocidad = o.velocidad;
        return true;
      case 'camara':
        return this.ponerCamara(o.camara);
    }
  }

  /** Un cuadro del juego con la repetición abierta (en lugar de los pasos de la física y del dibujo de la prueba). `dtS`: lo que duró el cuadro. */
  cuadro(dtS: number): void {
    if (!this.abierta) return;
    let avance = 0;
    if (this.enMarcha) {
      avance = Math.min(dtS * this.velocidad, this.duracionS - this.instanteS);
      this.instanteS += avance;
      if (this.instanteS >= this.duracionS - 1e-9) {
        this.instanteS = this.duracionS;
        this.enMarcha = false;
      }
    }
    this.sinCaerse(() => this.pintar(avance, false));
  }

  private abrir(desde: OrigenRepeticion): boolean {
    if (this.abierta || !this.grabacion.disponible.ok) return false;
    const g = this.grabacion;
    const { escena } = this.destino;
    this.fallo = null;
    this.abiertaDesde = desde;
    this.duracionS = g.duracionS;
    this.velocidad = 1;
    return this.sinCaerse(() => {
      const ultima = g.sucesos.estadoActual();
      const k = g.anillo.cuantas - 1;
      this.leerPose(g.anillo.nObjetos + g.idChasis, k, 0);
      escena.abrirRepeticion(g.anillo.canal(k, CANAL.reloj), this.pos, desde === 'taller' ? { grafo: g.grafo, def: g.def, cuerpoDe: (uid) => ultima.cuerpoDe.get(uid) } : null);
      if (desde === 'taller') {
        // La escena se arma con la copia del grafo de esa prueba, como quedó en la última muestra.
        for (const m of g.motores) escena.mostrarMotorCorte(m.uid, m.config);
        if (g.armados.length > 0) escena.mostrarMotoresArmados?.(g.armados, (uid) => g.cuerpoAlEmpezar(uid));
        for (const [uid, a] of ultima.abolladuras) escena.abollarPieza(uid, a.abolladura, a.punto);
        if (ultima.clima) escena.fijarClimaEscena(ultima.clima);
      }
      this.cursor = new CursorSucesos(g.sucesos);
      this.marcas = g.sucesos.marcas(g.anillo.inicioS, this.duracionS).map((m) => ({ ...m, nombres: m.piezas.map((uid) => this.nombrePieza(uid)) }));
      this.camaras = [{ tipo: 'libre' }, { tipo: 'persecucion' }, ...escena.listaCamaras.flatMap((c) => (c.pieza ? [{ tipo: 'pieza' as const, pieza: c.pieza.uid }] : []))];
      // Abre con la cámara que se usaba en la prueba; desde el taller, la de persecución.
      const enUso = escena.listaCamaras[escena.indiceCamara]?.pieza;
      this.camara = enUso ? { tipo: 'pieza', pieza: enUso.uid } : { tipo: 'persecucion' };
      this.instanteS = 0;
      this.pintar(0, true);
      this.enMarcha = true;
    });
  }

  /** Cierra y deja la escena como estaba: la prueba sigue donde estaba (la última muestra es su estado), o vuelve el taller. */
  private cerrar(): void {
    const desde = this.abiertaDesde;
    this.enMarcha = false;
    this.sinCaerse(() => {
      if (desde === 'prueba') {
        this.instanteS = this.duracionS;
        this.pintar(0, true);
      }
      this.soltar();
      this.destino.escena.cerrarRepeticion();
    });
  }

  private soltar(): void {
    this.abiertaDesde = null;
    this.enMarcha = false;
    this.instanteS = 0;
    this.cursor = null;
    this.camara = { tipo: 'libre' };
    this.camaras = [];
    this.marcas = [];
    this.lectura = null;
  }

  /** Si algo falla al mostrarla, se cierra con su motivo y la prueba queda donde estaba. */
  private sinCaerse(f: () => void): boolean {
    try {
      f();
      return true;
    } catch (e) {
      console.error('[repetición]', e);
      this.fallo = this.abiertaDesde === 'taller' ? TEXTO_FALLO_TALLER : TEXTO_FALLO;
      this.soltar();
      this.destino.escena.cerrarRepeticion();
      return false;
    }
  }

  private irA(instanteS: number): boolean {
    this.instanteS = Math.min(this.duracionS, Math.max(0, instanteS));
    return this.sinCaerse(() => this.pintar(0, true));
  }

  private ponerCamara(c: CamaraRepeticion): boolean {
    if (!this.camaras.some((x) => mismaCamara(x, c))) return false;
    this.camara = { ...c };
    const { escena } = this.destino;
    return this.sinCaerse(() => {
      escena.ponerCamaraRepeticion(c.tipo === 'libre' ? 'libre' : c.tipo === 'persecucion' ? 0 : escena.listaCamaras.findIndex((x) => x.pieza?.uid === c.pieza));
      this.pintar(0, true);
    });
  }

  /** Lee en `pos` y `rot` la pose `ranura` entre la muestra `k` y la siguiente. Si en una de las dos no estaba, vale la otra. */
  private leerPose(ranura: number, k: number, alfa: number): void {
    const { anillo } = this.grabacion;
    const cuerpo = ranura - anillo.nObjetos;
    const estaba = cuerpo < 0 || cuerpo < anillo.cuerposEn(k);
    const a = anillo.desde(estaba ? k : k + 1) + ranura;
    this.pos.fromArray(anillo.posiciones, a * 3);
    this.rot.fromArray(anillo.rotaciones, a * 4);
    if (!estaba || alfa <= 0 || (cuerpo >= 0 && cuerpo >= anillo.cuerposEn(k + 1))) return;
    const b = anillo.desde(k + 1) + ranura;
    this.posB.fromArray(anillo.posiciones, b * 3);
    if (Number.isNaN(this.posB.x)) return;
    this.pos.lerp(this.posB, alfa);
    this.rot.slerp(this.rotB.fromArray(anillo.rotaciones, b * 4), alfa);
  }

  /** Pone la escena en `instanteS`. `dtS`: lo que avanzó la repetición (para la cámara). `alinear`: es un salto, la cámara no lo sigue con suavidad. */
  private pintar(dtS: number, alinear: boolean): void {
    const g = this.grabacion;
    const { anillo } = g;
    const { escena } = this.destino;
    const tS = anillo.inicioS + this.instanteS;
    const { k, alfa } = anillo.buscar(tS);
    const canal = (c: number) => {
      const a = anillo.canal(k, c);
      return alfa > 0 ? a + (anillo.canal(k + 1, c) - a) * alfa : a;
    };
    let salto = alinear;
    for (let i = Math.min(this.k, k) + 1; i <= Math.max(this.k, k) && !salto; i++) salto = anillo.esCorte(i);
    this.k = k;

    const cambios = this.cursor!.irA(Math.max(tS, anillo.tiempo(k)));
    // Lo que se soltó de un motor armado queda en el ángulo que tenía al soltarse: el motor va antes a ese instante.
    let puestos: number | null = null;
    for (const [uid, id] of cambios.cuerpos) {
      const llego = g.armados.length > 0 ? this.cursor!.llegoS(uid) : null;
      if (llego !== null && llego !== puestos) {
        const m = anillo.buscar(Math.max(llego, anillo.inicioS));
        this.moverArmados((c) => anillo.canal(m.k, c));
        puestos = llego;
      }
      escena.moverPiezaACuerpo(uid, id);
    }
    for (const [uid, n] of cambios.abolladuras) {
      if (n) escena.abollarPieza(uid, n.abolladura, n.punto);
      else escena.restaurarPieza(uid);
    }
    if (cambios.clima) escena.fijarClimaEscena(cambios.clima);

    const cuerpos = Math.max(anillo.cuerposEn(k), alfa > 0 ? anillo.cuerposEn(k + 1) : 0);
    for (let id = 0; id < cuerpos; id++) {
      this.leerPose(anillo.nObjetos + id, k, alfa);
      escena.moverCuerpo(id, this.pos, this.rot);
    }
    this.pintarObjetos(k, alfa);
    g.helices.forEach((uid, i) => escena.girarHelice(uid, canal(g.canalHelices + i)));
    g.motores.forEach((m, i) =>
      escena.moverMotorCorte(m.uid, { anguloGrados: ((canal(g.canalMotores + i) % 720) + 720) % 720, seccion: m.seccion, cilindro: m.cilindro, detonacion: m.detonacion }),
    );
    this.moverArmados(canal);
    this.pintarEnganches(k, canal);
    if (g.propios.length > 0) {
      escena.moverMotoresPropios?.(
        g.propios.map((pieza, i) => {
          const c = g.canalPropios + i * CANALES_POR_MOTOR_PROPIO;
          // Roto no se interpola: vale el de la muestra.
          return { pieza, grados: canal(c), rpm: canal(c + 1), estado: anillo.canal(k, c + 2) === 1 ? 'roto' : 'encendido' };
        }),
      );
    }

    g.marchaVista = g.conMarcha ? anillo.canal(k, g.canalMarcha) : null;
    this.lectura = { velocidadKmh: canal(CANAL.velocidadKmh), altitudM: canal(CANAL.altitudM) };
    escena.fijarTiempoRepeticion(canal(CANAL.reloj));
    escena.fijarCielo(condicionesEn(g.escenario, this.lectura.altitudM).colorCielo, salto);
    this.leerPose(anillo.nObjetos + g.idChasis, k, alfa);
    escena.seguirRepeticion(this.pos, this.rot, dtS, salto);
  }

  private moverArmados(canal: (c: number) => number): void {
    const g = this.grabacion;
    g.armados.forEach((uid, i) => this.destino.escena.moverMotorArmado?.(uid, canal(g.canalArmados + i)));
  }

  private pintarObjetos(k: number, alfa: number): void {
    const { objetos } = this.destino;
    const g = this.grabacion;
    if (!objetos || g.objetos.length === 0) return;
    const poses: PoseObjeto[] = [];
    g.objetos.forEach((o, i) => {
      this.leerPose(i, k, alfa);
      // El que no estaba en esa muestra (cayó fuera) no se dibuja.
      if (Number.isNaN(this.pos.x)) return;
      const { x, y, z, w } = this.rot;
      poses.push({ id: o.id, tipo: o.tipo, posicion: [this.pos.x, this.pos.y, this.pos.z], cuaternion: { x, y, z, w }, velocidadMs: [0, 0, 0], rapidezMs: 0 });
    });
    objetos.ponerPoses(poses);
  }

  private pintarEnganches(k: number, canal: (c: number) => number): void {
    const { enganches } = this.destino;
    const g = this.grabacion;
    if (!enganches || g.enganches.length === 0) return;
    enganches.actualizar(
      g.enganches.map((e, i) => {
        const c = g.canalEnganches + i * CANALES_POR_ENGANCHE;
        const v = (n: number) => canal(c + n);
        // El estado no se interpola: vale el de la muestra.
        const estado = ESTADOS_ENGANCHE[g.anillo.canal(k, c + 8)] ?? 'esperando';
        return { id: e.id, a: [v(0), v(1), v(2)] as Vec3, b: [v(3), v(4), v(5)] as Vec3, estado: { id: e.id, estado, fuerzaN: v(6), fuerzaMaxN: e.fuerzaMaxN, separacionM: v(7) } };
      }),
    );
  }

  /** El nombre de una pieza para los mandos: el que le puso el jugador o el del catálogo. */
  private nombrePieza(uid: Uid): string {
    const p = this.grabacion.grafo.piezas.find((x) => x.uid === uid);
    return p ? p.nombre || (this.grabacion.def(p.tipo)?.nombre ?? p.tipo) : uid;
  }
}
