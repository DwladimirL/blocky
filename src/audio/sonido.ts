// Audio · el nodo `audio` (BL-MJ-3): un solo `AudioContext` para todo el juego, creado al primer gesto (política de autoplay de Safari e iOS), con
// volumen general y silencio guardados en `localStorage`. Sin el gesto, o en silencio, no se crea nada ni suena nada.
import { guardarPreferencia, leerPreferencia, acotar, type PreferenciaSonido } from './curvas';
import { clic as vozClic, golpe as vozGolpe, MotorSonoro, VozCinta, VozViento } from './voces';

/** Lo que el sonido necesita del navegador; inyectable para probar sin Web Audio. */
export interface EntornoSonido {
  crearContexto: () => AudioContext | null;
  almacen: Pick<Storage, 'getItem' | 'setItem'> | null;
}

/** El entorno real: `AudioContext` (o `webkitAudioContext` en Safari viejo) y `localStorage`; null donde no haya. */
export function entornoNavegador(): EntornoSonido {
  const w = typeof window !== 'undefined' ? (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }) : null;
  const Ctor = w?.AudioContext ?? w?.webkitAudioContext;
  let almacen: Storage | null = null;
  try {
    almacen = typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    almacen = null;
  }
  return { crearContexto: () => (Ctor ? new Ctor() : null), almacen };
}

interface Voces {
  ac: AudioContext;
  general: GainNode;
  motor: MotorSonoro;
  viento: VozViento;
  cinta: VozCinta;
}

export class Sonido {
  private pref: PreferenciaSonido;
  private voces: Voces | null = null;
  private desbloqueado = false;
  private readonly oyentes = new Set<(p: PreferenciaSonido) => void>();

  constructor(private readonly entorno: EntornoSonido = entornoNavegador()) {
    this.pref = leerPreferencia(entorno.almacen);
  }

  /** La preferencia actual (copia). */
  get preferencia(): PreferenciaSonido {
    return { ...this.pref };
  }

  /** true si el `AudioContext` ya existe (hubo gesto y no está en silencio). */
  get activo(): boolean {
    return this.voces !== null;
  }

  /** Avisa cada cambio de volumen o silencio (el botón se pone al día). Devuelve cómo dejar de oír. */
  alCambiar(f: (p: PreferenciaSonido) => void): () => void {
    this.oyentes.add(f);
    return () => this.oyentes.delete(f);
  }

  /**
   * Llamar dentro de un gesto del usuario (toque, clic, tecla): desde aquí el navegador deja sonar. Si no está en silencio, crea el contexto (o lo
   * reanuda si el navegador lo suspendió).
   */
  desbloquear(): void {
    this.desbloqueado = true;
    if (!this.pref.silencio) this.asegurar();
  }

  private asegurar(): Voces | null {
    if (!this.desbloqueado || this.pref.silencio) return null;
    if (!this.voces) {
      const ac = this.entorno.crearContexto();
      if (!ac) return null;
      const general = ac.createGain();
      general.gain.value = this.pref.volumen;
      general.connect(ac.destination);
      this.voces = { ac, general, motor: new MotorSonoro(ac, general), viento: new VozViento(ac, general), cinta: new VozCinta(ac, general) };
    }
    if (this.voces.ac.state === 'suspended') void this.voces.ac.resume().catch(() => undefined);
    return this.voces;
  }

  private cambiar(p: PreferenciaSonido): void {
    this.pref = { volumen: acotar(p.volumen, 0, 1), silencio: p.silencio };
    guardarPreferencia(this.entorno.almacen, this.pref);
    if (this.voces) {
      this.voces.general.gain.setTargetAtTime(this.pref.silencio ? 0 : this.pref.volumen, this.voces.ac.currentTime, 0.02);
      if (this.pref.silencio) void this.voces.ac.suspend().catch(() => undefined);
    }
    if (!this.pref.silencio) this.asegurar();
    for (const f of this.oyentes) f(this.preferencia);
  }

  /** Pone o quita el silencio (se guarda). Llamado desde un gesto, también desbloquea. */
  fijarSilencio(silencio: boolean, enGesto = true): void {
    if (enGesto) this.desbloqueado = true;
    this.cambiar({ ...this.pref, silencio });
  }

  alternarSilencio(enGesto = true): void {
    this.fijarSilencio(!this.pref.silencio, enGesto);
  }

  /** Volumen general, de 0 a 1 (se guarda). */
  fijarVolumen(volumen: number): void {
    this.cambiar({ ...this.pref, volumen });
  }

  /** El motor a `rpm` con `carga` (0 a 1) y `cilindros` (0 = eléctrico); `rpm` null lo calla (no hay motor). */
  motor(rpm: number | null, carga: number, cilindros: number): void {
    const v = this.voces;
    if (!v) return;
    if (rpm === null) v.motor.callar();
    else v.motor.fijar(rpm, carga, cilindros);
  }

  /** Un golpe de `impulsoNs` N·s; devuelve si sonó (por debajo del mínimo, o sin contexto, no). */
  golpe(impulsoNs: number): boolean {
    const v = this.voces;
    return v ? vozGolpe(v.ac, v.general, impulsoNs) : false;
  }

  /** La cinta más rápida que corre, en m/s de lona; 0 la calla. */
  cinta(velocidadMs: number): void {
    this.voces?.cinta.fijar(velocidadMs);
  }

  /** El viento a `velocidadMs` (por debajo de 5 m/s no suena). */
  viento(velocidadMs: number): void {
    this.voces?.viento.fijar(velocidadMs);
  }

  /** Un clic suave de la interfaz. */
  clic(): void {
    const v = this.voces;
    if (v) vozClic(v.ac, v.general);
  }

  /** Calla lo continuo (motor, viento, cinta): al salir de la prueba. */
  callarTodo(): void {
    this.motor(null, 0, 0);
    this.viento(0);
    this.cinta(0);
  }
}
