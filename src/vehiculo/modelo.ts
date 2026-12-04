// Estado propio del nodo `modelo-vehiculo`: el vehículo en edición y su pila de deshacer.
// Solo cambia por las operaciones de esta clase.
import type { ConfiguracionMotorCilindros, IdMaterial } from '../contratos/catalogo';
import type { Uid } from '../contratos/comunes';
import type { AsignacionControl, Cable, ConfiguracionActuador, ConfiguracionRueda, GrafoVehiculo, PiezaColocada, Union } from '../contratos/vehiculo';
import { grafoVacio } from '../contratos/vehiculo';

export function clonarGrafo(g: GrafoVehiculo): GrafoVehiculo {
  return structuredClone(g);
}

/** Piezas sin unión con la primera pieza (marcadas como sueltas, nunca borradas). */
export function piezasSueltas(g: GrafoVehiculo): Uid[] {
  if (g.piezas.length === 0) return [];
  const vecinos = new Map<Uid, Uid[]>();
  for (const p of g.piezas) vecinos.set(p.uid, []);
  for (const u of g.uniones) {
    vecinos.get(u.a.pieza)?.push(u.b.pieza);
    vecinos.get(u.b.pieza)?.push(u.a.pieza);
  }
  const raiz = g.piezas[0]!.uid;
  const vistos = new Set<Uid>([raiz]);
  const cola = [raiz];
  while (cola.length) {
    const x = cola.pop()!;
    for (const y of vecinos.get(x) ?? []) if (!vistos.has(y)) (vistos.add(y), cola.push(y));
  }
  return g.piezas.filter((p) => !vistos.has(p.uid)).map((p) => p.uid);
}

export function nuevoUid(g: GrafoVehiculo, prefijo: string): Uid {
  const usados = new Set<string>([...g.piezas.map((p) => p.uid), ...g.uniones.map((u) => u.uid), ...g.cables.map((c) => c.uid)]);
  let n = 1;
  while (usados.has(`${prefijo}${n}`)) n++;
  return `${prefijo}${n}`;
}

export type OyenteModelo = (g: GrafoVehiculo) => void;

export class ModeloVehiculo {
  private actual: GrafoVehiculo;
  private pilaDeshacer: GrafoVehiculo[] = [];
  private pilaRehacer: GrafoVehiculo[] = [];
  private oyentes: OyenteModelo[] = [];

  constructor(inicial: GrafoVehiculo = grafoVacio()) {
    this.actual = clonarGrafo(inicial);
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

  private aplicar(cambio: (g: GrafoVehiculo) => void): void {
    this.pilaDeshacer.push(clonarGrafo(this.actual));
    if (this.pilaDeshacer.length > 200) this.pilaDeshacer.shift();
    this.pilaRehacer = [];
    cambio(this.actual);
    this.avisar();
  }

  private avisar(): void {
    for (const o of this.oyentes) o(this.actual);
  }

  colocar(pieza: PiezaColocada, uniones: Union[] = [], controles: AsignacionControl[] = []): void {
    this.aplicar((g) => {
      g.piezas.push(structuredClone(pieza));
      g.uniones.push(...structuredClone(uniones));
      g.controles.push(...structuredClone(controles));
    });
  }

  quitar(uid: Uid): void {
    if (!this.actual.piezas.some((p) => p.uid === uid)) return;
    this.aplicar((g) => {
      g.piezas = g.piezas.filter((p) => p.uid !== uid);
      g.uniones = g.uniones.filter((u) => u.a.pieza !== uid && u.b.pieza !== uid);
      g.cables = g.cables.filter((c) => c.desde !== uid && c.hasta !== uid);
      g.controles = g.controles.filter((c) => c.pieza !== uid);
      // La pieza anclada a la mesa del banco ya no está: el banco queda sin ancla (D-44).
      if (g.anclaBanco === uid) delete g.anclaBanco;
    });
  }

  rotar(uid: Uid, rotacion: [number, number, number]): void {
    this.aplicar((g) => {
      const p = g.piezas.find((x) => x.uid === uid);
      if (p) p.rotacion = rotacion;
    });
  }

  unir(u: Union): void {
    this.aplicar((g) => g.uniones.push(structuredClone(u)));
  }

  cablear(desde: Uid, hasta: Uid): Cable | null {
    if (desde === hasta) return null;
    if (this.actual.cables.some((c) => c.desde === desde && c.hasta === hasta)) return null;
    const cable: Cable = { uid: nuevoUid(this.actual, 'c'), desde, hasta };
    this.aplicar((g) => g.cables.push(cable));
    return cable;
  }

  asignarControl(a: AsignacionControl): void {
    this.aplicar((g) => {
      g.controles = g.controles.filter((c) => !(c.pieza === a.pieza && c.accion === a.accion));
      g.controles.push(structuredClone(a));
    });
  }

  renombrar(nombre: string): void {
    this.aplicar((g) => (g.nombre = nombre));
  }

  /** Reemplaza todo (al cargar un plano). Se puede deshacer. */
  reemplazar(g: GrafoVehiculo): void {
    this.aplicar((actual) => this.copiarEn(actual, g));
  }

  /** Copia `g` sobre `actual`; un campo opcional que `g` no trae (`anclaBanco`) también se quita de `actual`, no queda el de antes. */
  private copiarEn(actual: GrafoVehiculo, g: GrafoVehiculo): void {
    Object.assign(actual, clonarGrafo(g));
    if (g.anclaBanco === undefined) delete actual.anclaBanco;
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

  /** Aplica un grafo ya calculado (forma, giro, soldadura) como un solo paso de deshacer. */
  aplicarCambio(g: GrafoVehiculo): void {
    this.aplicar((actual) => this.copiarEn(actual, g));
  }

  puedeDeshacer(): boolean {
    return this.pilaDeshacer.length > 0;
  }

  puedeRehacer(): boolean {
    return this.pilaRehacer.length > 0;
  }

  deshacer(): void {
    const prev = this.pilaDeshacer.pop();
    if (!prev) return;
    this.pilaRehacer.push(this.actual);
    this.actual = prev;
    this.avisar();
  }

  rehacer(): void {
    const sig = this.pilaRehacer.pop();
    if (!sig) return;
    this.pilaDeshacer.push(this.actual);
    this.actual = sig;
    this.avisar();
  }

  sueltas(): Uid[] {
    return piezasSueltas(this.actual);
  }
}
