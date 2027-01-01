// Nodo `entrada-controles` · «Manejar» (F21): teclado, mando y dedos → las mismas acciones y los mismos tres ejes: gas y freno de 0 a 1, y volante de −1 (derecha) a 1 (izquierda).
// Una tecla solo sabe estar o no estar: aquí se vuelve un pie que aprieta y unas manos que giran poco a poco. Al perder el foco o levantar el dedo, todo vuelve a 0.

export type AccionManejar = 'subir' | 'bajar' | 'carroceria' | 'vista' | 'ayuda' | 'volver' | 'encender' | 'manejo' | 'ajustes';
export type EjeManejar = 'gas' | 'freno' | 'volante';
type Tecla = 'gas' | 'fondo' | 'freno' | 'mano' | 'izquierda' | 'derecha' | 'nitro';
export type Medio = 'teclas' | 'mando' | 'dedos';
/** Cómo llega al carro lo que se pide: las teclas derecho, siempre igual de rápido; filtradas según lo que hace el carro; o el volante con el ratón y la fuerza con las teclas. */
export type ModoManejo = 'directo' | 'piloto' | 'manual';
/** Lo que hace el carro, para las teclas de «Piloto»: a cuánto va, cuánto lo jala la curva y qué tan rápida es su dirección. */
export interface Siente {
  kmh: number;
  ladoG: number;
  direccion: number;
  /** Lo más que frena en seco, en g. */
  frenaG: number;
}
const PARADO: Siente = { kmh: 0, ladoG: 0, direccion: 1, frenaG: 1 };
/** La S reduce con control: esto frena, en g, sin llegar nunca a donde pulsa el antibloqueo; y lo que tarda en llegar, en segundos. Para frenar con todo está el espacio. */
const REDUCE = { g: 0.55, tope: 0.8, entraS: 0.35 };

export const TECLAS_MANEJAR: Readonly<Record<string, AccionManejar | Tecla>> = {
  KeyW: 'gas',
  ArrowUp: 'gas',
  // Solo en «Manual»: ahí la W pisa de a poco.
  ShiftLeft: 'fondo',
  ShiftRight: 'fondo',
  KeyS: 'freno',
  ArrowDown: 'freno',
  Space: 'mano',
  KeyA: 'izquierda',
  ArrowLeft: 'izquierda',
  KeyD: 'derecha',
  ArrowRight: 'derecha',
  KeyE: 'subir',
  KeyQ: 'bajar',
  KeyB: 'carroceria',
  KeyV: 'vista',
  KeyH: 'ayuda',
  KeyR: 'volver',
  KeyT: 'encender',
  KeyM: 'manejo',
  // F, como al probar en el juego; N, por la palabra.
  KeyF: 'nitro',
  KeyN: 'nitro',
  Escape: 'ajustes',
};
const MANTIENE: ReadonlySet<string> = new Set<Tecla>(['gas', 'fondo', 'freno', 'mano', 'izquierda', 'derecha', 'nitro']);
const esTecla = (a: AccionManejar | Tecla): a is Tecla => MANTIENE.has(a);

/** Los botones de un mando corriente (la disposición «standard» del navegador). */
const BOTONES: Readonly<Record<number, AccionManejar>> = { 5: 'subir', 4: 'bajar', 3: 'vista', 1: 'carroceria', 8: 'volver', 9: 'ajustes' };
const [GATILLO_FRENO, GATILLO_GAS] = [6, 7];
/** El de abajo, el del pulgar: se mantiene apretado. */
const BOTON_NITRO = 0;
/** La palanca quieta nunca marca 0 justo: esto no cuenta. */
const HOLGURA = 0.09;

/** Lo rápido que llega cada cosa a donde la piden las teclas, en recorridos por segundo: al apretar y al soltar. */
const PRISA = { gas: [6, 12], freno: [5, 14], volante: [3.4, 6.5] } as const;
/** El espacio es un pisotón: llega a fondo en menos de una décima. */
const PISOTON = 14;
/**
 * Lo mismo en «Piloto». El volante arranca despacio y se apura según gira, y va más lento cuanto más corre el carro y más lo jala la curva: un toque a 200 km/h es un toque y no un volantazo.
 * Para corregir hacia el otro lado, siempre rápido. El gas entra de golpe en la recta y de a poco en la curva, donde soltaría la cola.
 */
function prisaPiloto(eje: EjeManejar, pide: number, va: number, { kmh, ladoG, direccion }: Siente): number {
  const curva = Math.min(1, Math.abs(ladoG));
  const sube = Math.abs(pide) > Math.abs(va);
  if (eje !== 'volante') return eje === 'gas' && sube ? PRISA.gas[0] / (1 + 1.4 * curva) : PRISA[eje][sube ? 0 : 1];
  if (pide * va < 0) return 6.5 * direccion;
  if (!sube) return 4.2 * direccion;
  const corre = 1 / (1 + 0.9 * (kmh / 110) ** 1.5);
  return (1.1 + 3.2 * Math.abs(va)) * (0.35 + 0.65 * corre) * (1 - 0.35 * curva) * direccion;
}

/** En «Manual» la W pisa de a poco y el pedal vuelve solo: con toques se sostiene a medias. En recorridos por segundo, al pisar y al soltar. Mayús lo lleva a fondo. */
const PEDAL = { pisa: 1 / 0.8, suelta: 1 / 0.5 } as const;
/** Lo que corre el ratón desde el centro hasta girar todo, en puntos. */
const TIMON_PX = 900;

const limita = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
/** Cerca del centro, más fino. */
export const fino = (x: number): number => Math.sign(x) * Math.abs(x) ** 1.45;
const grueso = (x: number): number => Math.sign(x) * Math.abs(x) ** (1 / 1.45);

/** Los controles de la página que usan estas mismas teclas: ahí mandan ellos. */
function ocupada(e: KeyboardEvent): boolean {
  const t = e.target as Element | null;
  if (!t?.closest || e.code === 'Escape') return false;
  if (t.closest('input:not([type="range"]):not([type="radio"]):not([type="checkbox"]), textarea, select, [contenteditable]')) return true;
  if (t.closest('input[type="range"], input[type="radio"]') && e.code.startsWith('Arrow')) return true;
  return e.code === 'Space' && !!t.closest('button, summary, a[href], input');
}

export class EntradaManejar {
  gas = 0;
  freno = 0;
  volante = 0;
  /** El freno de mano, de 0 a 1: el espacio, o su botón en la pantalla. También frena a fondo. */
  mano = 0;
  private dedoMano = false;
  /** Óxido nitroso: solo mientras se mantiene apretado. */
  nitro = false;
  private dedoNitro = false;
  /** «Manual»: dónde está el volante del ratón, de −1 a 1. No regresa solo. */
  private timon = 0;
  /** Cuánto gira el volante con lo mismo de ratón: 1 es lo normal. */
  raton = 1;
  /** El volante lo llevan la A y la D, hasta que el ratón se mueva. */
  private conTeclas = true;
  /** Solo cambia las teclas y el ratón: los dedos y el mando ya piden de a poco. */
  modo: ModoManejo = 'directo';
  /** Con qué se está manejando: lo último que se tocó. */
  medio: Medio;
  private readonly puestas = new Set<string>();
  private readonly dedos: Record<EjeManejar, number | null> = { gas: null, freno: null, volante: null };
  private readonly apretados = new Set<number>();
  private quita: (() => void) | null = null;

  /** `alCambiar`: se pasó de teclas a dedos, por ejemplo, y los controles de la pantalla son otros. */
  constructor(private readonly accion: (a: AccionManejar) => void, private readonly alCambiar: (m: Medio) => void = () => {}, medio: Medio = 'teclas', private readonly mandos: () => readonly (Gamepad | null)[] = () => navigator.getGamepads?.() ?? []) {
    this.medio = medio;
  }

  conectar(ventana: Window = window): void {
    this.soltar();
    const baja = (e: KeyboardEvent) => {
      const a = TECLAS_MANEJAR[e.code];
      if (!a || e.ctrlKey || e.metaKey || e.altKey || ocupada(e)) return;
      e.preventDefault();
      if (e.repeat) return;
      this.usa('teclas');
      if (esTecla(a)) this.puestas.add(e.code);
      else this.accion(a);
    };
    const sube = (e: KeyboardEvent) => void this.puestas.delete(e.code);
    const suelta = () => this.calmar();
    ventana.addEventListener('keydown', baja);
    ventana.addEventListener('keyup', sube);
    ventana.addEventListener('blur', suelta);
    ventana.document.addEventListener('visibilitychange', suelta);
    this.quita = () => {
      ventana.removeEventListener('keydown', baja);
      ventana.removeEventListener('keyup', sube);
      ventana.removeEventListener('blur', suelta);
      ventana.document.removeEventListener('visibilitychange', suelta);
    };
  }

  soltar(): void {
    this.quita?.();
    this.quita = null;
    this.calmar();
  }

  /** Todo suelto. */
  calmar(): void {
    this.puestas.clear();
    this.dedos.gas = this.dedos.freno = this.dedos.volante = null;
    this.gas = this.freno = this.volante = this.mano = this.timon = 0;
    this.nitro = this.dedoNitro = this.dedoMano = false;
  }

  private usa(m: Medio): void {
    if (m === this.medio) return;
    this.medio = m;
    this.alCambiar(m);
  }

  /** Un dedo sobre un control de la pantalla; `null` cuando se levanta. */
  tocar(eje: EjeManejar, v: number | null): void {
    if (v !== null) this.usa('dedos');
    this.dedos[eje] = v === null ? null : limita(v, eje === 'volante' ? -1 : 0, 1);
  }

  tocarNitro(si: boolean): void {
    if (si) this.usa('dedos');
    this.dedoNitro = si;
  }

  tocarMano(si: boolean): void {
    if (si) this.usa('dedos');
    this.dedoMano = si;
  }

  /** El ratón corrió tantos puntos: a la derecha, el volante a la derecha. */
  girar(px: number): void {
    this.ponerTimon((t) => t - (px * this.raton) / TIMON_PX);
  }
  /** Sin poder tomar el ratón: dónde está sobre la pista, de −1, en la orilla derecha, a 1. */
  apuntar(x: number): void {
    this.ponerTimon(() => x * 1.25 * this.raton);
  }
  private ponerTimon(hace: (t: number) => number): void {
    if (this.puesta('izquierda') || this.puesta('derecha')) return;
    this.usa('teclas');
    // Si lo llevaban las teclas, sigue desde donde quedó: sin brinco.
    if (this.conTeclas) this.timon = grueso(this.volante);
    this.conTeclas = false;
    this.timon = limita(hace(this.timon), -1, 1);
  }
  /** La rueda del ratón cambia de marcha. */
  palanca(sube: boolean): void {
    this.usa('teclas');
    this.accion(sube ? 'subir' : 'bajar');
  }

  private puesta(t: Tecla): boolean {
    return [...this.puestas].some((k) => TECLAS_MANEJAR[k] === t);
  }

  /** Una vez por cuadro: junta todo en los tres ejes, el nitro y el freno de mano. */
  leer(dt: number, carro: Siente = PARADO): void {
    const hay = (t: Tecla) => (this.puesta(t) ? 1 : 0);
    const manual = this.modo === 'manual';
    const m = this.leerMando();
    const va = (eje: EjeManejar, tecla: number, otro: number | null) => {
      if (otro !== null) return (this[eje] = otro);
      const [aprieta, suelta] = PRISA[eje];
      const paso = dt * (this.modo !== 'directo' ? prisaPiloto(eje, tecla, this[eje], carro) : Math.abs(tecla) > Math.abs(this[eje]) || tecla * this[eje] < 0 ? aprieta : suelta);
      return (this[eje] += limita(tecla - this[eje], -paso, paso));
    };
    const gas = this.dedos.gas ?? m?.gas ?? null;
    if (manual && gas === null && !hay('fondo')) this.gas += limita(hay('gas') - this.gas, -PEDAL.suelta * dt, PEDAL.pisa * dt);
    else va('gas', Math.max(hay('gas'), manual ? hay('fondo') : 0), gas);
    this.mano = this.dedoMano ? 1 : hay('mano');
    // El espacio pisa a fondo; la S llega a lo suyo y de a poco.
    const reduce = limita(REDUCE.g / carro.frenaG, 0.3, REDUCE.tope);
    if (!this.mano && hay('freno') && (this.dedos.freno ?? m?.freno ?? null) === null) this.freno += limita(reduce - this.freno, -PRISA.freno[1] * dt, (reduce / REDUCE.entraS) * dt);
    else if (this.mano) this.freno = Math.min(1, this.freno + PISOTON * dt);
    else va('freno', 0, this.dedos.freno ?? m?.freno ?? null);
    this.nitro = hay('nitro') > 0 || this.dedoNitro || (m?.nitro ?? false);
    const lado = hay('izquierda') - hay('derecha');
    if (lado) this.conTeclas = true;
    va('volante', lado, this.dedos.volante !== null ? fino(this.dedos.volante) : (m?.volante ?? (manual && !this.conTeclas ? fino(this.timon) : null)));
  }

  private leerMando(): { gas: number; freno: number; volante: number; nitro: boolean } | null {
    const p = [...this.mandos()].find((x) => x?.connected && x.buttons.length > 7);
    if (!p) return null;
    for (const [k, a] of Object.entries(BOTONES)) {
      const i = Number(k);
      const si = p.buttons[i]?.pressed ?? false;
      if (si && !this.apretados.has(i)) {
        this.apretados.add(i);
        this.usa('mando');
        this.accion(a);
      } else if (!si) this.apretados.delete(i);
    }
    const x = p.axes[0] ?? 0;
    const volante = Math.abs(x) < HOLGURA ? 0 : -fino((x - Math.sign(x) * HOLGURA) / (1 - HOLGURA));
    const [gas, freno] = [p.buttons[GATILLO_GAS]!.value, p.buttons[GATILLO_FRENO]!.value];
    // Conectado pero quieto no le quita el carro al teclado.
    if (volante || gas > 0.02 || freno > 0.02) this.usa('mando');
    const nitro = p.buttons[BOTON_NITRO]!.pressed;
    return this.medio === 'mando' ? { gas, freno, volante, nitro } : null;
  }

  /** El mando tiembla, si sabe: `fuerza` de 0 a 1. */
  temblar(fuerza: number, ms: number): void {
    if (this.medio !== 'mando') return;
    const p = [...this.mandos()].find((x) => x?.connected) as (Gamepad & { vibrationActuator?: { playEffect?(t: string, o: object): Promise<unknown> } }) | undefined;
    void p?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: limita(fuerza, 0, 1), weakMagnitude: limita(fuerza * 0.6, 0, 1) })?.catch(() => {});
  }
}

/** Sigue un solo dedo sobre un elemento hasta que se levanta, aunque se salga de él. */
function seguir(el: HTMLElement, mueve: (e: PointerEvent, empieza: boolean) => void, suelta: () => void): void {
  let dedo: number | null = null;
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (dedo !== null) return;
    dedo = e.pointerId;
    el.setPointerCapture(dedo);
    mueve(e, true);
  });
  el.addEventListener('pointermove', (e) => {
    if (e.pointerId === dedo) mueve(e, false);
  });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
    el.addEventListener(t, (e) => {
      if (e.pointerId !== dedo) return;
      dedo = null;
      suelta();
    });
}

/** Un pedal: cuanto más arriba el dedo, más a fondo. En medio ya es bastante; el último cuarto es a fondo. */
export function conectarPedal(el: HTMLElement, entrada: EntradaManejar, eje: 'gas' | 'freno'): void {
  seguir(
    el,
    (e) => {
      const r = el.getBoundingClientRect();
      entrada.tocar(eje, limita((r.bottom - e.clientY) / (r.height * 0.75), 0.08, 1));
    },
    () => entrada.tocar(eje, null),
  );
}

/** El nitro y el freno de mano: mientras el dedo esté encima. */
export function conectarNitro(el: HTMLElement, entrada: EntradaManejar): void {
  seguir(el, () => entrada.tocarNitro(true), () => entrada.tocarNitro(false));
}
export function conectarMano(el: HTMLElement, entrada: EntradaManejar): void {
  seguir(el, () => entrada.tocarMano(true), () => entrada.tocarMano(false));
}

/** El volante: cuenta lo que el dedo se corre desde donde tocó, así no importa dónde se pone el pulgar. Girar entero pide un tercio del ancho. */
export function conectarVolante(el: HTMLElement, entrada: EntradaManejar): void {
  let desde = 0;
  seguir(
    el,
    (e, empieza) => {
      if (empieza) desde = e.clientX;
      entrada.tocar('volante', (desde - e.clientX) / (el.clientWidth * 0.34));
    },
    () => entrada.tocar('volante', null),
  );
}
