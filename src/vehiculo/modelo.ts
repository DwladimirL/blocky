// Estado propio del nodo `modelo-vehiculo`: el vehículo en edición y su historial de deshacer (el común de `src/historial/`, BL-MJ-22).
// Solo cambia por las operaciones de esta clase. Cada paso lleva nombre («Mover 2 piezas», «Borrar pieza»).
import type { ConfiguracionMotorCilindros, IdMaterial } from '../contratos/catalogo';
import type { Uid } from '../contratos/comunes';
import type { EtapaKit } from '../contratos/kit';
import type { BloqueLogica, LogicaVehiculo } from '../contratos/logica';
import { esSalida, LARGO_MAX_MODO, logicaBienFormada, MAX_MODOS } from '../contratos/logica';
import { nombrePiezaBienFormado, normalizarNombre } from '../contratos/nombres';
import { choqueDeGiro, configTransmisionQueVale, girosConSusPiezas, problemaDeGiro, puedeSerViva, type ConfigTransmision, type Giro, type PapelTransmision } from '../contratos/transmision';
import type { IdAcabadoPieza, IdColorPieza } from '../contratos/aspecto';
import type { MallaPieza } from '../contratos/malla';
import type { PasosPieza } from '../contratos/pasos';
import { MAX_RELACIONES, problemaDeRelacion, relacionesAlDia, relacionLimpia, type RelacionPosicion } from '../contratos/relaciones';
import type { AsignacionControl, Cable, ConfiguracionActuador, ConfiguracionRueda, GrafoVehiculo, PiezaColocada, Union } from '../contratos/vehiculo';
import { grafoVacio, nombreConjuntoBienFormado } from '../contratos/vehiculo';
import type { BuscarDef } from './geometria';
import { comprobarNombrePieza } from './nombres-pieza';
import { Historial, type OpcionesPaso } from '../historial/historial';
import { nombreCambioGrafo } from '../historial/nombres';
import { registrarHistorial } from '../historial/registro';
import type { DanoDePrueba } from '../contratos/dano';
import { ordenarConjuntos, type ConjuntoAbierto } from '../editor/mesa/conjuntos';
import { ID_PIEZA_MOTOR_PROPIO, MAX_MOTORES_PROPIOS, type MotorPropio } from '../contratos/motor-propio';
import { cabenMotores, limpiarMotorPropio } from '../motor-propio/limpiar';
import { aplicarDano, nombrePasoReparar, reparar as repararDano } from './dano';
import { piezasSinUnir } from './unido';

export function clonarGrafo(g: GrafoVehiculo): GrafoVehiculo {
  return structuredClone(g);
}

/** Las piezas sueltas, en el orden del grafo: las que no tienen camino de uniones hasta el núcleo (D-165). Sin `def` no hay masas y el núcleo es la primera parte. */
export function piezasSueltas(g: GrafoVehiculo, def: BuscarDef = () => undefined): Uid[] {
  return [...piezasSinUnir(g, def)];
}

export function nuevoUid(g: GrafoVehiculo, prefijo: string): Uid {
  const usados = new Set<string>([...g.piezas.map((p) => p.uid), ...g.uniones.map((u) => u.uid), ...g.cables.map((c) => c.uid), ...(g.giros ?? []).map((x) => x.uid)]);
  let n = 1;
  while (usados.has(`${prefijo}${n}`)) n++;
  return `${prefijo}${n}`;
}

/** ¿Es el mismo vehículo, con otras etapas? Lo es si todo lo demás es el mismo objeto (`fijarEtapas` lo comparte entre un estado y el siguiente). */
function soloCambianEtapas(a: GrafoVehiculo, b: GrafoVehiculo): boolean {
  const campos = (g: GrafoVehiculo) => Object.keys(g).filter((k) => k !== 'kit') as (keyof GrafoVehiculo)[];
  return a !== b && a.kit !== b.kit && campos(a).length === campos(b).length && campos(a).every((k) => a[k] === b[k]);
}

export type OyenteModelo = (g: GrafoVehiculo) => void;

/**
 * F10 (D-92, cierre de la tanda 5): un filtro por el que pasa cada cambio del grafo antes de guardarse (el modo espejo en vivo lo pone en `src/main.ts`
 * con `aplicarEspejo`). Recibe el grafo de antes y el de después y devuelve el que se guarda, como UN paso de deshacer; o `ok: false` con el motivo, y
 * entonces nada cambia. Cargar un plano (`reemplazar`) no pasa por él.
 */
export type FiltroCambio = (antes: GrafoVehiculo, despues: GrafoVehiculo) => { ok: true; grafo: GrafoVehiculo } | { ok: false; motivo: string };

/** Lo que se acomodó al resolver una relación, para guardarlo en su mismo paso de Deshacer. */
export interface MovidoPorRelacion {
  /** En m y en grados (Euler XYZ), como en `PiezaColocada`. */
  poses?: ReadonlyMap<Uid, Pick<PiezaColocada, 'posicion' | 'rotacion'>>;
  /** Las uniones que se movieron con ellas, enteras y con su uid de antes. */
  uniones?: readonly Union[];
}

/** La mesa abierta, como la lleva el modelo: el estado al entrar es el piso de Deshacer. */
export type MesaDelModelo = ConjuntoAbierto & { piso: GrafoVehiculo; rehacerAfuera: boolean };

export class ModeloVehiculo {
  private actual: GrafoVehiculo;
  /** El historial común (BL-MJ-22): guarda los grafos de antes, como la pila de siempre, con el nombre de cada paso. Tope 200 pasos. */
  readonly historial: Historial<GrafoVehiculo>;
  private oyentes: OyenteModelo[] = [];
  private oyentesEtapas: OyenteModelo[] = [];
  private filtro: FiltroCambio | null = null;
  private alRechazo: ((motivo: string) => void) | null = null;
  /**
   * F17 (D-148): la mesa abierta. Lo que se coloca es de su conjunto, el filtro (espejo) no actúa y no se deshace más atrás de `piso`, el estado al entrar. `rehacerAfuera`: lo
   * que se podía rehacer al entrar es de afuera, y adentro no se rehace.
   */
  private mesa: MesaDelModelo | null = null;

  constructor(inicial: GrafoVehiculo = grafoVacio()) {
    this.actual = clonarGrafo(inicial);
    this.historial = new Historial<GrafoVehiculo>(this.actual, { documento: 'vehiculo', topePasos: 200 });
    registrarHistorial(this.historial, (k) => this.irA(k));
  }

  /** Copia del grafo. Nadie fuera de este nodo lo modifica en sitio. */
  get grafo(): GrafoVehiculo {
    return clonarGrafo(this.actual);
  }

  /** Lectura sin copia; no modificar. */
  get vista(): Readonly<GrafoVehiculo> {
    return this.actual;
  }

  alCambiar(f: OyenteModelo): () => void {
    this.oyentes.push(f);
    return () => (this.oyentes = this.oyentes.filter((o) => o !== f));
  }

  /**
   * F18 (D-159): cambiaron solo las etapas del kit (`fijarEtapas`, o al deshacerlo). Las piezas son las mismas, así que esos cambios no llegan a `alCambiar`: con ellos no hay que volver
   * a dibujar el taller ni a calcular la hoja. Quien guarda el vehículo oye los dos.
   */
  alCambiarEtapas(f: OyenteModelo): () => void {
    this.oyentesEtapas.push(f);
    return () => (this.oyentesEtapas = this.oyentesEtapas.filter((o) => o !== f));
  }

  /**
   * F10: pone (o quita, con null) el filtro de cada cambio (ver `FiltroCambio`). `alRechazo` se entera del motivo cuando el filtro no deja aplicar un cambio.
   * Devuelve false si el cambio se rechazó.
   */
  ponerFiltro(filtro: FiltroCambio | null, alRechazo: ((motivo: string) => void) | null = null): void {
    this.filtro = filtro;
    this.alRechazo = alRechazo;
  }

  /** El último cambio pedido lo rechazó el filtro (el espejo: la gemela chocaría). Se borra con el siguiente cambio. */
  ultimoRechazo: string | null = null;

  /** `nombre`: el del paso; sin él (o con una función), se lee de lo que cambió (`nombreCambioGrafo`). */
  private aplicar(cambio: (g: GrafoVehiculo) => void, conFiltro = true, nombre?: string | ((antes: GrafoVehiculo, despues: GrafoVehiculo) => string), op?: OpcionesPaso): boolean {
    let nuevo = clonarGrafo(this.actual);
    cambio(nuevo);
    this.ultimoRechazo = null;
    if (conFiltro && this.filtro && !this.mesa) {
      const r = this.filtro(this.actual, nuevo);
      if (!r.ok) {
        this.ultimoRechazo = r.motivo;
        this.alRechazo?.(r.motivo);
        return false;
      }
      nuevo = clonarGrafo(r.grafo);
    }
    // F19 (D-173): un giro se va con cualquiera de sus dos piezas, la quite quien la quite.
    if (nuevo.giros) {
      nuevo.giros = girosConSusPiezas(nuevo.giros, nuevo.piezas);
      if (!nuevo.giros.length) delete nuevo.giros;
    }
    // F22 (D-193): una relación se va con cualquiera de sus dos piezas; si solo se va la unión que nombraba, deja de nombrarla.
    if (nuevo.relaciones) {
      nuevo.relaciones = relacionesAlDia(nuevo.relaciones, nuevo.piezas, nuevo.uniones);
      if (!nuevo.relaciones.length) delete nuevo.relaciones;
    }
    // Un plano o un daño que entran (`conFiltro` false) traen sus conjuntos como vienen.
    if (conFiltro) ordenarConjuntos(this.actual, nuevo, this.mesa);
    if (this.mesa) this.mesa.rehacerAfuera = false;
    const n = typeof nombre === 'string' ? nombre : (nombre ?? nombreCambioGrafo)(this.actual, nuevo);
    this.actual = nuevo;
    this.historial.registrar(nuevo, n, op);
    this.avisar();
    return true;
  }

  private avisar(antes?: GrafoVehiculo): void {
    for (const o of antes && soloCambianEtapas(antes, this.actual) ? this.oyentesEtapas : this.oyentes) o(this.actual);
  }

  colocar(pieza: PiezaColocada, uniones: Union[] = [], controles: AsignacionControl[] = []): void {
    this.aplicar((g) => {
      g.piezas.push(structuredClone(pieza));
      g.uniones.push(...structuredClone(uniones));
      g.controles.push(...structuredClone(controles));
    }, true, 'Colocar pieza');
  }

  quitar(uid: Uid): void {
    if (!this.actual.piezas.some((p) => p.uid === uid)) return;
    this.aplicar((g) => {
      g.piezas = g.piezas.filter((p) => p.uid !== uid);
      g.uniones = g.uniones.filter((u) => u.a.pieza !== uid && u.b.pieza !== uid);
      g.cables = g.cables.filter((c) => c.desde !== uid && c.hasta !== uid);
      g.controles = g.controles.filter((c) => c.pieza !== uid);
      // F10 (D-92): la gemela que queda ya no apunta a una pieza que no está.
      for (const p of g.piezas) if (p.gemela === uid) delete p.gemela;
      // La pieza anclada a la mesa del banco ya no está: el banco queda sin ancla (D-44).
      if (g.anclaBanco === uid) delete g.anclaBanco;
    }, true, 'Borrar pieza');
  }

  rotar(uid: Uid, rotacion: [number, number, number]): void {
    this.aplicar((g) => {
      const p = g.piezas.find((x) => x.uid === uid);
      if (p) p.rotacion = rotacion;
    });
  }

  unir(u: Union): void {
    this.aplicar((g) => g.uniones.push(structuredClone(u)), true, u.tipo === 'fija' ? 'Unir' : `Unir con ${u.tipo}`);
  }

  cablear(desde: Uid, hasta: Uid): Cable | null {
    if (desde === hasta) return null;
    if (this.actual.cables.some((c) => c.desde === desde && c.hasta === hasta)) return null;
    const cable: Cable = { uid: nuevoUid(this.actual, 'c'), desde, hasta };
    this.aplicar((g) => g.cables.push(cable), true, 'Cablear');
    return cable;
  }

  asignarControl(a: AsignacionControl): void {
    this.aplicar((g) => {
      g.controles = g.controles.filter((c) => !(c.pieza === a.pieza && c.accion === a.accion));
      g.controles.push(structuredClone(a));
    });
  }

  renombrar(nombre: string): void {
    this.aplicar((g) => (g.nombre = nombre), true, 'Renombrar vehículo');
  }

  /**
   * F18 (D-159): las etapas del kit, como UN paso de Deshacer. Quien llama las trae ya ajustadas al vehículo (`src/kits/orden.ts`). No hace nada, ni deja paso, si son las que
   * había. Lo demás del grafo es el mismo objeto de antes, y no pasa por el filtro del espejo: ninguna pieza cambia.
   */
  fijarEtapas(etapas: readonly EtapaKit[], nombre: string): boolean {
    if (JSON.stringify(etapas) === JSON.stringify(this.actual.kit?.etapas)) return false;
    const antes = this.actual;
    this.actual = { ...antes, kit: { etapas: structuredClone(etapas) as EtapaKit[] } };
    this.historial.registrar(this.actual, nombre);
    this.avisar(antes);
    return true;
  }

  /** Reemplaza todo (al cargar un plano). Se puede deshacer. */
  reemplazar(g: GrafoVehiculo): void {
    this.aplicar((actual) => this.copiarEn(actual, g), false, 'Abrir plano');
  }

  /** Copia `g` sobre `actual`; un campo opcional que `g` no trae (`anclaBanco`) también se quita de `actual`, no queda el de antes. */
  private copiarEn(actual: GrafoVehiculo, g: GrafoVehiculo): void {
    Object.assign(actual, clonarGrafo(g));
    if (g.anclaBanco === undefined) delete actual.anclaBanco;
    if (g.logica === undefined) delete actual.logica;
    if (g.conjuntos === undefined) delete actual.conjuntos;
    if (g.kit === undefined) delete actual.kit;
    if (g.giros === undefined) delete actual.giros;
    if (g.irrompible === undefined) delete actual.irrompible;
    if (g.vivasDecididas === undefined) delete actual.vivasDecididas;
    if (g.relaciones === undefined) delete actual.relaciones;
  }

  /**
   * Cambia el material, el motor, el actuador y/o la rueda de una pieza como UN solo paso de deshacer (D-31, D-32, D-33, D-39, D-43). `null` quita el campo (la pieza vuelve al de su definición);
   * un campo que no se nombra no se toca. No hace nada, ni deja paso de deshacer, si la pieza no existe o el cambio no cambia nada.
   * Quien llama valida antes (material permitido, motor y actuador dentro de los rangos): aquí solo se guarda.
   */
  ajustarPieza(uid: Uid, cambios: { material?: IdMaterial | null; motor?: ConfiguracionMotorCilindros | null; actuador?: ConfiguracionActuador | null; rueda?: ConfiguracionRueda | null }): boolean {
    const p = this.actual.piezas.find((x) => x.uid === uid);
    if (!p) return false;
    const mismoMaterial = cambios.material === undefined || (cambios.material ?? undefined) === p.material;
    const mismoMotor = cambios.motor === undefined || JSON.stringify(cambios.motor ?? undefined) === JSON.stringify(p.motor);
    const mismoActuador = cambios.actuador === undefined || JSON.stringify(cambios.actuador ?? undefined) === JSON.stringify(p.actuador);
    const mismaRueda = cambios.rueda === undefined || JSON.stringify(cambios.rueda ?? undefined) === JSON.stringify(p.rueda);
    if (mismoMaterial && mismoMotor && mismoActuador && mismaRueda) return false;
    this.aplicar((g) => {
      const q = g.piezas.find((x) => x.uid === uid)!;
      if (cambios.material !== undefined) {
        if (cambios.material === null) delete q.material;
        else q.material = cambios.material;
      }
      if (cambios.motor !== undefined) {
        if (cambios.motor === null) delete q.motor;
        else q.motor = structuredClone(cambios.motor);
      }
      if (cambios.actuador !== undefined) {
        if (cambios.actuador === null) delete q.actuador;
        else q.actuador = { ...cambios.actuador };
      }
      if (cambios.rueda !== undefined) {
        if (cambios.rueda === null) delete q.rueda;
        else q.rueda = { ...cambios.rueda };
      }
    });
    return true;
  }

  /** El material de una pieza (D-31). `null` la devuelve al de su definición. Un solo paso de deshacer. */
  fijarMaterial(uid: Uid, material: IdMaterial | null): boolean {
    return this.ajustarPieza(uid, { material });
  }

  /** La configuración del motor de cilindros de una pieza (D-32). `null` la devuelve a la de su definición. Un solo paso de deshacer. */
  fijarMotor(uid: Uid, motor: ConfiguracionMotorCilindros | null): boolean {
    return this.ajustarPieza(uid, { motor });
  }

  /** La configuración de un actuador (grupo, modo, reposo y activo; D-39). `null` la devuelve a la de su definición. Un solo paso de deshacer. */
  fijarActuador(uid: Uid, actuador: ConfiguracionActuador | null): boolean {
    return this.ajustarPieza(uid, { actuador });
  }

  /** La medida de una rueda, radio y ancho en m (D-43). `null` la devuelve a la de su collider. Un solo paso de deshacer; quien llama valida que esté dentro de `rangosRueda`. */
  fijarRueda(uid: Uid, rueda: ConfiguracionRueda | null): boolean {
    return this.ajustarPieza(uid, { rueda });
  }

  /**
   * La pieza que queda fija a la mesa del banco de pruebas (D-44). `null` la suelta. Un solo paso de deshacer; no hace nada si la pieza no existe o ya es la anclada.
   */
  fijarAnclaBanco(uid: Uid | null): boolean {
    if (uid !== null && !this.actual.piezas.some((p) => p.uid === uid)) return false;
    if ((uid ?? undefined) === this.actual.anclaBanco) return false;
    this.aplicar((g) => {
      if (uid === null) delete g.anclaBanco;
      else g.anclaBanco = uid;
    });
    return true;
  }

  // — F19 (D-173, D-174, D-178, D-180): los giros, los ajustes de la transmisión, lo que se mueve al manejar e «Irrompible». Cada operación es un paso de Deshacer —

  /** Une el giro de dos piezas por sus bridas. Devuelve el giro puesto, o por qué no: una pieza que no está, la misma dos veces o una brida ocupada. */
  ponerGiro(a: Giro['a'], b: Giro['b']): { ok: true; giro: Giro } | { ok: false; motivo: string } {
    const giro: Giro = { uid: nuevoUid(this.actual, 'g'), a: { ...a }, b: { ...b } };
    return this.guardarGiro(giro, this.actual.giros ?? [], 'Unir el giro');
  }

  /** Cambia un extremo de un giro, o los dos. Con otro extremo deja de estar roto: es otro eje. */
  cambiarGiro(uid: Uid, cambios: Partial<Pick<Giro, 'a' | 'b'>>): { ok: true; giro: Giro } | { ok: false; motivo: string } {
    const antes = this.actual.giros?.find((g) => g.uid === uid);
    if (!antes) return { ok: false, motivo: 'ese giro no está' };
    const giro: Giro = { uid, a: { ...(cambios.a ?? antes.a) }, b: { ...(cambios.b ?? antes.b) } };
    if (JSON.stringify([giro.a, giro.b]) === JSON.stringify([antes.a, antes.b])) return { ok: false, motivo: 'ya estaba así' };
    return this.guardarGiro(giro, this.actual.giros!.filter((g) => g.uid !== uid), 'Cambiar el giro');
  }

  private guardarGiro(giro: Giro, otros: readonly Giro[], nombre: string): { ok: true; giro: Giro } | { ok: false; motivo: string } {
    const motivo = problemaDeGiro(giro, (u) => this.actual.piezas.some((p) => p.uid === u)) ?? choqueDeGiro(giro, otros);
    if (motivo !== null) return { ok: false, motivo };
    const puesto = this.aplicar(
      (g) => {
        const lugar = g.giros?.findIndex((x) => x.uid === giro.uid) ?? -1;
        if (lugar >= 0) g.giros![lugar] = structuredClone(giro);
        else (g.giros ??= []).push(structuredClone(giro));
      },
      true,
      nombre,
    );
    return puesto ? { ok: true, giro } : { ok: false, motivo: this.ultimoRechazo ?? 'no se pudo' };
  }

  quitarGiro(uid: Uid): boolean {
    if (!this.actual.giros?.some((g) => g.uid === uid)) return false;
    return this.aplicar((g) => (g.giros = g.giros!.filter((x) => x.uid !== uid)), true, 'Quitar el giro');
  }

  /**
   * Los ajustes de un acople, una caja, un cardán o un diferencial (`PiezaColocada.transmision`), enteros. null, o ninguno, la deja a la medida y de fábrica. No hace nada, y devuelve
   * false, si la pieza no está, si no cambia nada o si algún ajuste no vale para ese `papel`.
   */
  fijarTransmision(uid: Uid, papel: PapelTransmision, config: ConfigTransmision | null): boolean {
    const p = this.actual.piezas.find((x) => x.uid === uid);
    if (!p) return false;
    const { config: nueva, quitados } = configTransmisionQueVale(config ?? {}, papel);
    if (quitados || JSON.stringify(nueva ?? undefined) === JSON.stringify(p.transmision)) return false;
    return this.aplicar(
      (g) => {
        const q = g.piezas.find((x) => x.uid === uid)!;
        if (nueva) q.transmision = structuredClone(nueva);
        else delete q.transmision;
      },
      true,
      'Ajustar la transmisión',
    );
  }

  /**
   * F24 (D-202, D-203): pone un motor del taller de motores en una pieza `motor-propio`, o cambia el que lleva, como UN paso de Deshacer («Poner motor», «Cambiar motor»). Pasa por la misma
   * limpieza que uno de un enlace; el motor nuevo llega entero, aunque el de antes estuviera roto. `cambio` false: ya era ese, sin paso. `sinTono`: llegó sin su sonido, y por qué. Si no se
   * puede, el motivo, y el vehículo no cambia.
   */
  fijarMotorPropio(uid: Uid, motor: MotorPropio): { ok: true; cambio: boolean; sinTono?: string } | { ok: false; motivo: string } {
    const p = this.actual.piezas.find((x) => x.uid === uid);
    if (!p) return { ok: false, motivo: 'esa pieza ya no está' };
    if (p.tipo !== ID_PIEZA_MOTOR_PROPIO) return { ok: false, motivo: 'esa pieza no lleva un motor propio' };
    if (!p.motorPropio && !cabenMotores(this.actual)) return { ok: false, motivo: `un vehículo lleva hasta ${MAX_MOTORES_PROPIOS} motores propios` };
    const r = limpiarMotorPropio(motor);
    if (!r.ok) return r;
    const aviso = r.sinTono ? { sinTono: r.sinTono } : {};
    if (!p.motorPropioRoto && JSON.stringify(r.motor) === JSON.stringify(p.motorPropio)) return { ok: true, cambio: false, ...aviso };
    const puesto = this.aplicar(
      (g) => {
        const q = g.piezas.find((x) => x.uid === uid)!;
        q.motorPropio = r.motor;
        delete q.motorPropioRoto;
      },
      true,
      p.motorPropio ? 'Cambiar motor' : 'Poner motor',
    );
    return puesto ? { ok: true, cambio: true, ...aviso } : { ok: false, motivo: this.ultimoRechazo ?? 'no se puede poner ahí' };
  }

  /**
   * F24: «Dejarlo así»: no vuelve a avisar de este cambio del guardado del que salió el motor (`OrigenMotor.dejado`). `huella`: la del guardado de ahora (`huellaDeMotor`). Un paso de Deshacer;
   * el motor no cambia, tampoco si está roto. false si el motor no salió de un guardado o ya estaba dejado.
   */
  dejarMotorAsi(uid: Uid, huella: string): boolean {
    const origen = this.actual.piezas.find((x) => x.uid === uid)?.motorPropio?.origen;
    if (!origen || origen.dejado === huella) return false;
    return this.aplicar((g) => void (g.piezas.find((x) => x.uid === uid)!.motorPropio!.origen!.dejado = huella), true, 'Dejar el motor así');
  }

  /** Que estas articulaciones se muevan al manejar, o que queden rígidas («Rígida al manejar», «Soltar los mecanismos»). Dejar alguna rígida cuenta como decidir (`vivasDecididas`). Las que no son
   * articulaciones se saltan. false si no cambia ninguna. */
  fijarVivas(uids: readonly Uid[], vivas: boolean): boolean {
    const cambian = new Set(this.actual.uniones.filter((u) => uids.includes(u.uid) && puedeSerViva(u) && (u.viva === true) !== vivas).map((u) => u.uid));
    if (!cambian.size) return false;
    return this.aplicar(
      (g) => {
        for (const u of g.uniones) {
          if (!cambian.has(u.uid)) continue;
          if (vivas) u.viva = true;
          else delete u.viva;
        }
        if (!vivas) g.vivasDecididas = true;
      },
      true,
      vivas ? 'Soltar al manejar' : 'Rígida al manejar',
    );
  }

  /** «Dejar igual» en un plano de antes: sus articulaciones siguen rígidas y no se vuelve a preguntar. false si ya estaba decidido. */
  dejarVivasIgual(): boolean {
    if (this.actual.vivasDecididas) return false;
    return this.aplicar((g) => (g.vivasDecididas = true), true, 'Dejar igual los mecanismos');
  }

  /** «Irrompible» del vehículo (D-180). false si ya estaba así. */
  fijarIrrompible(si: boolean): boolean {
    if ((this.actual.irrompible === true) === si) return false;
    return this.aplicar(
      (g) => {
        if (si) g.irrompible = true;
        else delete g.irrompible;
      },
      true,
      si ? 'Irrompible' : 'Se puede romper',
    );
  }

  // — F20 y F22 (D-189, D-193): el color y el acabado de las piezas y sus relaciones de posición. Cada operación es un paso de Deshacer —

  /** El color o el acabado de unas piezas, o los dos; null los devuelve a los de su material. false, y sin paso, si no cambia ninguna. */
  fijarAspecto(uids: readonly Uid[], cambios: { color?: IdColorPieza | null; acabado?: IdAcabadoPieza | null }): boolean {
    const quiere = (p: PiezaColocada, k: 'color' | 'acabado') => cambios[k] !== undefined && (cambios[k] ?? undefined) !== p[k];
    const cambian = new Set(this.actual.piezas.filter((p) => uids.includes(p.uid) && (quiere(p, 'color') || quiere(p, 'acabado'))).map((p) => p.uid));
    if (!cambian.size) return false;
    return this.aplicar(
      (g) => {
        for (const p of g.piezas) {
          if (!cambian.has(p.uid)) continue;
          if (cambios.color === null) delete p.color;
          else if (cambios.color !== undefined) p.color = cambios.color;
          if (cambios.acabado === null) delete p.acabado;
          else if (cambios.acabado !== undefined) p.acabado = cambios.acabado;
        }
      },
      true,
      cambios.color !== undefined ? 'Cambiar el color' : 'Cambiar el acabado',
    );
  }

  /**
   * F23 (D-199): deja una pieza con estos pasos y la forma que dieron (rehecha por quien llama, con la huella al día); quita sus `rasgos`, que ya van dentro. Con `pasos` null, solo la forma:
   * los pasos se juntan. `nombre`, el del paso de Deshacer.
   */
  fijarPasos(uid: Uid, malla: MallaPieza, pasos: PasosPieza | null, nombre: string): boolean {
    if (!this.actual.piezas.some((p) => p.uid === uid)) return false;
    return this.aplicar(
      (g) => {
        const p = g.piezas.find((x) => x.uid === uid)!;
        delete p.rasgos;
        delete p.pasos;
        p.malla = structuredClone(malla);
        if (pasos) p.pasos = structuredClone(pasos);
      },
      true,
      nombre,
    );
  }

  /**
   * Guarda una relación nueva y, en el mismo paso, deja las piezas donde quedaron al resolverla. Lo que se movió lo trae
   * `movido`, ya calculado. No crea ninguna unión.
   */
  ponerRelacion(r: Omit<RelacionPosicion, 'id'>, movido: MovidoPorRelacion = {}): { ok: true; relacion: RelacionPosicion } | { ok: false; motivo: string } {
    if ((this.actual.relaciones?.length ?? 0) >= MAX_RELACIONES) return { ok: false, motivo: `hay más de ${MAX_RELACIONES}` };
    const usados = new Set(this.actual.relaciones?.map((x) => x.id));
    let n = 1;
    while (usados.has(`rel${n}`)) n++;
    return this.guardarRelacion({ ...r, id: `rel${n}` }, movido, 'Relacionar');
  }

  /** Cambia una relación (su tipo, lo que se tocó, el sentido, la medida, la unión que nombra); `undefined` quita un dato. */
  cambiarRelacion(id: string, cambios: Partial<Omit<RelacionPosicion, 'id'>>, movido: MovidoPorRelacion = {}, nombre = 'Cambiar la relación'): { ok: true; relacion: RelacionPosicion } | { ok: false; motivo: string } {
    const antes = this.actual.relaciones?.find((x) => x.id === id);
    if (!antes) return { ok: false, motivo: 'esa relación no está' };
    return this.guardarRelacion({ ...antes, ...cambios, id }, movido, nombre);
  }

  /** Apaga o enciende una relación. Al encenderla, `movido` trae a dónde van las piezas para volver a cumplirla. */
  apagarRelacion(id: string, si: boolean, movido: MovidoPorRelacion = {}): { ok: true; relacion: RelacionPosicion } | { ok: false; motivo: string } {
    return this.cambiarRelacion(id, { apagada: si ? true : undefined }, movido, si ? 'Apagar la relación' : 'Encender la relación');
  }

  private guardarRelacion(cruda: RelacionPosicion, movido: MovidoPorRelacion, nombre: string): { ok: true; relacion: RelacionPosicion } | { ok: false; motivo: string } {
    const motivo = problemaDeRelacion(cruda, (u) => this.actual.piezas.some((p) => p.uid === u)) ?? (cruda.union !== undefined && !this.actual.uniones.some((u) => u.uid === cruda.union) ? 'la unión que nombra no está' : null);
    if (motivo !== null) return { ok: false, motivo };
    const relacion = relacionLimpia(cruda);
    const antes = this.actual.relaciones?.find((x) => x.id === relacion.id);
    const mueve = (movido.poses?.size ?? 0) > 0 || (movido.uniones?.length ?? 0) > 0;
    if (antes && !mueve && JSON.stringify(relacionLimpia(antes)) === JSON.stringify(relacion)) return { ok: false, motivo: 'ya estaba así' };
    const puesta = this.aplicar(
      (g) => {
        const lugar = g.relaciones?.findIndex((x) => x.id === relacion.id) ?? -1;
        if (lugar >= 0) g.relaciones![lugar] = structuredClone(relacion);
        else (g.relaciones ??= []).push(structuredClone(relacion));
        for (const p of g.piezas) {
          const pose = movido.poses?.get(p.uid);
          if (pose) Object.assign(p, { posicion: [...pose.posicion], rotacion: [...pose.rotacion], enGrilla: false });
        }
        for (const u of movido.uniones ?? []) {
          const i = g.uniones.findIndex((x) => x.uid === u.uid);
          if (i >= 0) g.uniones[i] = structuredClone(u);
        }
      },
      true,
      nombre,
    );
    return puesta ? { ok: true, relacion } : { ok: false, motivo: this.ultimoRechazo ?? 'no se pudo' };
  }

  /** Quita una relación. Las piezas se quedan donde están, y la unión que nombraba, también. */
  quitarRelacion(id: string): boolean {
    if (!this.actual.relaciones?.some((r) => r.id === id)) return false;
    return this.aplicar((g) => (g.relaciones = g.relaciones!.filter((r) => r.id !== id)), true, 'Quitar la relación');
  }

  // — Lógica programable (F5, D-38) y nombres de pieza: nadie más cambia `grafo.logica` ni `PiezaColocada.nombre` —

  /** Una copia de la lógica del vehículo (`null` si no tiene). */
  get logica(): LogicaVehiculo | null {
    return this.actual.logica ? structuredClone(this.actual.logica) : null;
  }

  /**
   * Reemplaza la lógica entera como UN solo paso de deshacer. `null`, o una lógica sin modos ni bloques, la quita (un vehículo sin reglas no guarda el campo).
   * Rechaza (devuelve false, sin paso de deshacer) una lógica mal armada (`logicaBienFormada`) o igual a la que ya hay. Quien llama puede dejarla con problemas de sentido: eso lo dice `validarLogica`, no se impide.
   */
  fijarLogica(logica: LogicaVehiculo | null, nombre = 'Cambiar reglas'): boolean {
    const vacia = logica === null || (logica.modos.length === 0 && logica.bloques.length === 0);
    if (!vacia && !logicaBienFormada(logica)) return false;
    const nueva = vacia ? undefined : structuredClone(logica!);
    if (JSON.stringify(nueva) === JSON.stringify(this.actual.logica)) return false;
    this.aplicar((g) => {
      if (nueva === undefined) delete g.logica;
      else g.logica = nueva;
    }, true, nombre);
    return true;
  }

  private cambiarLogica(cambio: (l: LogicaVehiculo) => boolean | void, nombre: string): boolean {
    const base: LogicaVehiculo = this.logica ?? { modos: [], bloques: [] };
    if (cambio(base) === false) return false;
    return this.fijarLogica(base, nombre);
  }

  /** Añade un bloque al final de la lista, o justo antes de `antesDe`. Falla (false) si su `id` ya existe. */
  anadirBloque(bloque: BloqueLogica, antesDe?: string): boolean {
    return this.cambiarLogica((l) => {
      if (l.bloques.some((b) => b.id === bloque.id)) return false;
      const i = antesDe === undefined ? -1 : l.bloques.findIndex((b) => b.id === antesDe);
      l.bloques.splice(i < 0 ? l.bloques.length : i, 0, structuredClone(bloque));
    }, 'Añadir bloque');
  }

  /** Cambia parámetros, entradas o nota de un bloque (`nota: null` la quita). Un parámetro `undefined` se quita. */
  cambiarBloque(id: string, cambios: { parametros?: Record<string, unknown>; entradas?: string[]; nota?: string | null }): boolean {
    return this.cambiarLogica((l) => {
      const b = l.bloques.find((x) => x.id === id);
      if (!b) return false;
      if (cambios.parametros) {
        const p = b.parametros as Record<string, unknown>;
        for (const [k, v] of Object.entries(cambios.parametros)) {
          if (v === undefined) delete p[k];
          else p[k] = v;
        }
      }
      if (cambios.entradas) b.entradas = [...cambios.entradas];
      if (cambios.nota !== undefined) {
        if (cambios.nota === null || cambios.nota === '') delete b.nota;
        else b.nota = cambios.nota;
      }
    }, 'Cambiar bloque');
  }

  /** Quita un bloque; los que lo citaban quedan con la ranura sin conectar (`''`), que `validarLogica` dice. */
  quitarBloque(id: string): boolean {
    return this.cambiarLogica((l) => {
      if (!l.bloques.some((b) => b.id === id)) return false;
      l.bloques = l.bloques.filter((b) => b.id !== id);
      for (const b of l.bloques) b.entradas = b.entradas.map((e) => (e === id ? '' : e));
    }, 'Quitar bloque');
  }

  /** Mueve una salida a otro lugar entre las salidas (`lugar` desde 0): el orden de las salidas es su prioridad (la de más abajo gana). */
  reordenarSalida(id: string, lugar: number): boolean {
    return this.cambiarLogica((l) => {
      const salidas = l.bloques.filter(esSalida);
      const de = salidas.findIndex((b) => b.id === id);
      if (de < 0) return false;
      const a = Math.max(0, Math.min(salidas.length - 1, Math.round(lugar)));
      if (a === de) return false;
      const [s] = salidas.splice(de, 1);
      salidas.splice(a, 0, s!);
      let k = 0;
      l.bloques = l.bloques.map((b) => (esSalida(b) ? salidas[k++]! : b));
    }, 'Ordenar salidas');
  }

  /** Cambia la lista de modos (el primero es con el que arranca la prueba). Falla si pasa de `MAX_MODOS`, hay uno vacío o largo, o dos iguales ignorando mayúsculas. */
  definirModos(modos: string[]): boolean {
    const limpios = modos.map((m) => m.trim());
    const vistos = new Set(limpios.map(normalizarNombre));
    if (limpios.length > MAX_MODOS || vistos.size !== limpios.length || limpios.some((m) => m.length === 0 || m.length > LARGO_MAX_MODO)) return false;
    return this.cambiarLogica((l) => {
      l.modos = limpios;
    }, 'Cambiar modos');
  }

  /** Renombra un modo y las reglas que lo citan (`modo-es`, `cambiar-modo`) lo siguen. Falla si el nombre nuevo ya existe en otro modo o no es válido. */
  renombrarModo(de: string, a: string): boolean {
    const nuevo = a.trim();
    const objetivo = normalizarNombre(de);
    return this.cambiarLogica((l) => {
      const i = l.modos.findIndex((m) => normalizarNombre(m) === objetivo);
      if (i < 0 || nuevo.length === 0 || nuevo.length > LARGO_MAX_MODO) return false;
      if (l.modos.some((m, j) => j !== i && normalizarNombre(m) === normalizarNombre(nuevo))) return false;
      l.modos[i] = nuevo;
      for (const b of l.bloques) {
        if (b.tipo === 'modo-es' && normalizarNombre(b.parametros.modo) === objetivo) b.parametros.modo = nuevo;
        if (b.tipo === 'cambiar-modo' && b.parametros.a !== undefined && normalizarNombre(b.parametros.a) === objetivo) b.parametros.a = nuevo;
      }
    }, 'Renombrar modo');
  }

  /** El nombre de una pieza (`null` la devuelve al de por defecto), como UN paso de deshacer. Con `def` también rechaza el nombre por defecto de otra pieza; sin él, solo los nombres propios. */
  nombrarPieza(uid: Uid, nombre: string | null, def?: BuscarDef): boolean {
    const p = this.actual.piezas.find((x) => x.uid === uid);
    if (!p) return false;
    if (nombre === null) {
      if (p.nombre === undefined) return false;
      this.aplicar((g) => delete g.piezas.find((x) => x.uid === uid)!.nombre);
      return true;
    }
    const r = def ? comprobarNombrePieza(this.actual, uid, nombre, def) : null;
    if (r ? !r.ok : !nombrePiezaBienFormado(nombre)) return false;
    const limpio = r && r.ok ? r.nombre : nombre.trim();
    if (!def && this.actual.piezas.some((x) => x.uid !== uid && x.nombre !== undefined && normalizarNombre(x.nombre) === normalizarNombre(limpio))) return false;
    if (p.nombre === limpio) return false;
    this.aplicar((g) => {
      g.piezas.find((x) => x.uid === uid)!.nombre = limpio;
    });
    return true;
  }

  /** Aplica un grafo ya calculado (forma, giro, soldadura) como un solo paso de deshacer. Su nombre sale de lo que cambió (`nombreCambioGrafo`). */
  aplicarCambio(g: GrafoVehiculo): void {
    this.aplicar((actual) => this.copiarEn(actual, g));
  }

  /**
   * BL-MJ-22: como `aplicarCambio`, con el nombre del paso que se ve en el historial («Extruir 100 mm», «Daño», «Reparar»). Un nombre vacío queda «Cambio».
   * Con `op.grupo`, los pasos seguidos del mismo grupo se funden en uno (un arrastre = un paso). Devuelve false si el filtro (espejo) lo rechazó.
   */
  aplicarConNombre(g: GrafoVehiculo, nombre: string, op?: OpcionesPaso): boolean {
    return this.aplicar((actual) => this.copiarEn(actual, g), true, nombre, op);
  }

  /**
   * F13 (D-121, BL-T13-REPARAR): escribe el daño de la prueba que terminó (`aplicarDano`) como UN paso «Daño de la prueba» del historial, que se deshace.
   * Sin daño, o si no cambia nada, no deja paso y devuelve false. No pasa por el filtro del espejo: el daño es de cada pieza, no se refleja en su gemela.
   */
  aplicarDanoDePrueba(dano: DanoDePrueba): boolean {
    const g = aplicarDano(this.actual, dano);
    if (g === this.actual) return false;
    return this.aplicar((actual) => this.copiarEn(actual, g), false, 'Daño de la prueba');
  }

  /**
   * F13 (D-121): «Reparar» las piezas nombradas (su abolladura, su motor propio roto y las uniones rotas que las tocan) o, con `null`, todo; UN paso del historial
   * («Reparar», «Reparar lo elegido» o «Reparar todo»). Devuelve cuánto reparó, o null si no había nada (sin paso).
   */
  reparar(piezas: readonly Uid[] | null = null): { uniones: number; piezas: number; motores?: number } | null {
    const r = repararDano(this.actual, piezas);
    if (r.grafo === this.actual) return null;
    this.aplicar((actual) => this.copiarEn(actual, r.grafo), false, nombrePasoReparar(piezas));
    return { uniones: r.uniones, piezas: r.piezas, ...(r.motores ? { motores: r.motores } : {}) };
  }

  /** F17 (D-148): abre la mesa con ese conjunto (existe o no) y fija ahí el piso de Deshacer. No cambia el vehículo. */
  abrirMesa(c: ConjuntoAbierto): void {
    this.mesa = { id: c.id, nombre: c.nombre, piso: this.historial.actual, rehacerAfuera: this.historial.puedeRehacer };
  }

  /** Cierra la mesa: Deshacer vuelve a pasar por todos los pasos. Devuelve cómo estaba, para `reanudarMesa`. */
  cerrarMesa(): MesaDelModelo | null {
    const m = this.mesa;
    this.mesa = null;
    return m;
  }

  /** La abre como estaba, con el mismo piso de Deshacer: al volver de verla girar en el banco, que no cambia el vehículo. */
  reanudarMesa(m: MesaDelModelo): void {
    this.mesa = m;
  }

  /** El nombre de un conjunto, como un paso de Deshacer. El de la mesa vacía todavía no está en el vehículo: se guarda para cuando tenga su primera pieza. */
  nombrarConjunto(id: string, nombre: string): boolean {
    const limpio = nombre.replace(/\s+/g, ' ').trim();
    if (!nombreConjuntoBienFormado(limpio)) return false;
    const c = this.actual.conjuntos?.find((x) => x.id === id);
    if (!c) {
      if (this.mesa?.id !== id) return false;
      this.mesa.nombre = limpio;
      return true;
    }
    if (c.nombre === limpio) return true;
    return this.aplicar((g) => (g.conjuntos!.find((x) => x.id === id)!.nombre = limpio), true, 'Renombrar conjunto');
  }

  /** ¿Está el historial en el estado con que se entró a la mesa? */
  private get enElPiso(): boolean {
    return this.mesa !== null && this.historial.actual === this.mesa.piso;
  }

  puedeDeshacer(): boolean {
    return this.historial.puedeDeshacer && !this.enElPiso;
  }

  puedeRehacer(): boolean {
    return this.historial.puedeRehacer && !this.mesa?.rehacerAfuera;
  }

  deshacer(): void {
    if (this.puedeDeshacer()) this.poner(this.historial.deshacer());
  }

  rehacer(): void {
    if (this.puedeRehacer()) this.poner(this.historial.rehacer());
  }

  private poner(g: GrafoVehiculo | null): boolean {
    if (!g) return false;
    const antes = this.actual;
    this.actual = g;
    this.avisar(antes);
    return true;
  }

  /** BL-MJ-22: vuelve al paso `k` del historial (0 = como estaba al empezar). Devuelve si cambió algo. */
  irA(k: number): boolean {
    if (!this.mesa) return this.poner(this.historial.irA(k));
    // Adentro de la mesa, el salto se detiene en el paso con que se entró.
    let g: GrafoVehiculo | null = null;
    while (this.historial.indice > k && this.puedeDeshacer()) g = this.historial.deshacer();
    while (this.historial.indice < k && this.puedeRehacer()) g = this.historial.rehacer();
    return this.poner(g);
  }

  sueltas(def?: BuscarDef): Uid[] {
    return piezasSueltas(this.actual, def);
  }
}
