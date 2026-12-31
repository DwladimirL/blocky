// Nodo `vista-piezas` (F20, D-189): qué modo tiene cada pieza, qué se aisló y por dónde se corta. Es de la sesión: ni el plano ni Deshacer lo ven. Sin pantalla ni three.
import type { Uid } from '../../contratos/comunes';
import { ocultasDe, VISTA_INICIAL, type ModoVista, type PlanoCorte, type VerEnJuego, type VistaPiezas } from '../../contratos/vista-piezas';

export class EstadoVer implements VerEnJuego {
  /** El modo que se le puso a cada pieza. Lo aislado va aparte, para que al soltarlo vuelvan los de antes. */
  private propios = new Map<Uid, ModoVista>();
  private solo: Set<Uid> | null = null;
  private todo: VistaPiezas['todo'] = VISTA_INICIAL.todo;
  private bordes = VISTA_INICIAL.bordes;
  private corte: PlanoCorte | null = null;
  private piezas: Uid[] = [];
  private actual: VistaPiezas = VISTA_INICIAL;
  private readonly oyentes = new Set<(v: VistaPiezas) => void>();

  get vista(): VistaPiezas {
    return this.actual;
  }

  /** Lo que dejó «Solo esto», o null. */
  get aislado(): ReadonlySet<Uid> | null {
    return this.solo;
  }

  /** ¿Se ve todo como siempre, sin nada que aplicar? */
  get deSiempre(): boolean {
    const v = this.actual;
    return v.todo === 'normal' && v.bordes && !v.corte && v.modos.size === 0;
  }

  /** Las piezas que tiene el vehículo ahora. La que se quitó se olvida; si vuelve, vuelve maciza. La nueva se ve aunque haya algo aislado. */
  alDia(uids: readonly Uid[]): void {
    const antes = new Set(this.piezas);
    const ahora = new Set(uids);
    const quitadas = this.piezas.filter((u) => !ahora.has(u));
    const nuevas = uids.filter((u) => !antes.has(u));
    this.piezas = [...uids];
    if (!quitadas.length && !nuevas.length) return;
    if (quitadas.length && quitadas.length === antes.size) return this.reiniciar();
    for (const u of quitadas) this.propios.delete(u);
    if (this.solo) {
      for (const u of quitadas) this.solo.delete(u);
      if (!this.solo.size) this.solo = null;
      else for (const u of nuevas) this.solo.add(u);
    }
    if (!this.deSiempre) this.avisar();
  }

  /** Otro vehículo: se ve entero y sin cortar. */
  reiniciar(): void {
    const habia = !this.deSiempre;
    this.propios.clear();
    this.solo = null;
    this.corte = null;
    this.todo = VISTA_INICIAL.todo;
    this.bordes = VISTA_INICIAL.bordes;
    if (habia) this.avisar();
  }

  fijarModo(uids: readonly Uid[], modo: ModoVista): void {
    const suyas = this.delVehiculo(uids);
    if (!suyas.length) return;
    for (const u of suyas) {
      // El modo de todo es no tener uno propio.
      if (modo === this.todo) this.propios.delete(u);
      else this.propios.set(u, modo);
      // Mostrar una de las que «Solo esto» escondió la suma a lo que se ve.
      if (modo !== 'oculta') this.solo?.add(u);
    }
    this.avisar();
  }

  soloEsto(uids: readonly Uid[]): void {
    const suyas = this.delVehiculo(uids);
    if (!suyas.length) return;
    for (const u of suyas) if (this.propios.get(u) === 'oculta') this.propios.delete(u);
    this.solo = new Set(suyas);
    this.avisar();
  }

  mostrarTodo(): void {
    if (!this.propios.size && !this.solo) return;
    this.propios.clear();
    this.solo = null;
    this.avisar();
  }

  /** Vuelve de «Solo esto» con los modos que había. */
  soltarAislado(): boolean {
    if (!this.solo) return false;
    this.solo = null;
    this.avisar();
    return true;
  }

  fijarTodo(todo: VistaPiezas['todo'], bordes = true): void {
    if (todo === this.todo && bordes === this.bordes) return;
    this.todo = todo;
    this.bordes = bordes;
    for (const [u, m] of this.propios) if (m === todo) this.propios.delete(u);
    this.avisar();
  }

  fijarCorte(corte: PlanoCorte | null): void {
    if (!corte && !this.corte) return;
    this.corte = corte && { ...corte };
    this.avisar();
  }

  alCambiar(f: (v: VistaPiezas) => void): () => void {
    this.oyentes.add(f);
    return () => void this.oyentes.delete(f);
  }

  private delVehiculo(uids: readonly Uid[]): Uid[] {
    const suyas = new Set(this.piezas);
    return uids.filter((u) => suyas.has(u));
  }

  private avisar(): void {
    const modos = new Map(this.propios);
    if (this.solo) for (const u of this.piezas) if (!this.solo.has(u)) modos.set(u, 'oculta');
    this.actual = { todo: this.todo, bordes: this.bordes, modos, corte: this.corte };
    for (const f of [...this.oyentes]) f(this.actual);
  }
}

/** «Resto transparente»: lo elegido macizo y lo demás transparente. Lo que no se muestra sigue sin mostrarse. */
export function restoTransparente(ver: VerEnJuego, elegidas: readonly Uid[], piezas: readonly { uid: Uid }[]): void {
  const suyas = new Set(elegidas);
  const ocultas = new Set(ocultasDe(ver.vista, piezas));
  ver.fijarModo(piezas.map((p) => p.uid).filter((u) => !suyas.has(u) && !ocultas.has(u)), 'transparente');
  ver.fijarModo(elegidas, 'normal');
}
