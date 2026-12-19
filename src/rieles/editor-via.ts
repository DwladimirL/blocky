// Nodo `rieles` (F8, BL-T8-EDITOR-VIA): el editor del modo «Vía», puro (sin DOM ni Three.js) para probarlo en Node.
// Coloca, gira, quita y deshace tramos fijos con las funciones del contrato (`unirTramo`, `quitarTramo`, `validarVia`, `extremosLibres`): no las reimplementa.
// La pantalla (`src/ui/modo-via.ts`), el dibujo (`src/render/via.ts`) y el puntero (`src/editor/modo-via.ts`) solo leen de aquí.
import { Historial } from '../historial/historial';
import { registrarHistorial } from '../historial/registro';
import type { Vec3 } from '../contratos/comunes';
import type { Cifra } from '../contratos/stats';
import {
  CELDA_VIA_M,
  extremosLibres,
  largoTramoM,
  medidasDeTramo,
  muestrearTramo,
  PASO_ANGULO_CURVA_GRADOS,
  PASO_DESNIVEL_M,
  PENDIENTE_MAX_PCT,
  quitarTramo,
  rangosQueGuian,
  RANGO_PUNTOS_LIBRE,
  RADIO_MIN_M,
  RANGO_LARGO_TRAMO_M,
  RANGO_RADIO_CURVA_M,
  rumboDe,
  TOLERANCIA_CONEXION_GRADOS,
  TOLERANCIA_CONEXION_M,
  unirTramo,
  validarVia,
  type ExtremoTramo,
  type FalloVia,
  type FormaTramo,
  type TramoVia,
  type Via,
} from '../contratos/rieles';

/** Los tramos fijos de la paleta. El trazo libre (forma `libre`, F8 tanda 4, BL-T8-TRAZO) es la herramienta «Trazo». */
export type TipoTramoFijo = 'recto' | 'curva' | 'pendiente';
export const TRAMOS_FIJOS: readonly TipoTramoFijo[] = ['recto', 'curva', 'pendiente'];
export const NOMBRE_TRAMO: Record<TipoTramoFijo, string> = { recto: 'Recto', curva: 'Curva', pendiente: 'Pendiente' };

/** Lo que el jugador tiene elegido en la paleta del modo «Vía». */
export type HerramientaVia = TipoTramoFijo | 'trazo' | 'quitar' | null;


/** Los ángulos de curva que ofrece la hoja (segmentado 15° · 45° · 90°, `ModoVia.md`). */
export const ANGULOS_CURVA_HOJA = [15, 45, 90] as const;

/**
 * Lo que la hoja deja cambiar de cada forma. Los rangos salen del contrato (`RANGO_LARGO_TRAMO_M`, `RANGO_RADIO_CURVA_M`, `PASO_DESNIVEL_M`), salvo dos a propósito:
 * el radio baja hasta 1 m y el desnivel sube hasta la mitad del avance, para que el jugador vea el fallo «curva muy cerrada» o «pendiente excesiva» con su cifra
 * (`RADIO_MIN_M`, `PENDIENTE_MAX_PCT`) en vez de un tope mudo.
 */
export interface OpcionesTramo {
  largoRectoM: number;
  radioM: number;
  anguloGrados: (typeof ANGULOS_CURVA_HOJA)[number];
  /** +1 gira a la izquierda (+X), −1 a la derecha. */
  ladoCurva: 1 | -1;
  avancePendienteM: number;
  desnivelM: number;
}

export const OPCIONES_DEFECTO: OpcionesTramo = { largoRectoM: 2, radioM: 4, anguloGrados: 90, ladoCurva: 1, avancePendienteM: 4, desnivelM: 0.5 };
export const RADIO_HOJA_M: [number, number] = [2 * CELDA_VIA_M, RANGO_RADIO_CURVA_M[1]];

/** Un fantasma se pega a un extremo libre si el puntero cae a esta distancia o menos (en m, en planta). Más lejos, va suelto en la grilla. */
export const RADIO_IMAN_M = 1.5;
/** Un tramo bajo el puntero, para quitarlo: su eje a esta distancia o menos, en m (en planta). */
export const RADIO_TOQUE_TRAMO_M = 1;
/** Deshacer guarda hasta tantas vías. */
export const PASOS_DESHACER = 100;

/** BL-MJ-22: el nombre del paso de colocar un tramo: «Colocar recto 2 m», «Colocar curva 90°», «Colocar pendiente 0,5 m». */
export function nombreColocarTramo(t: TramoVia): string {
  const f = t.forma;
  const m = (x: number) => String(Math.round(x * 100) / 100).replace('.', ',');
  switch (f.tipo) {
    case 'recto':
      return `Colocar recto ${m(f.largoM)} m`;
    case 'curva':
      return `Colocar curva ${m(Math.abs(f.anguloGrados))}°`;
    case 'pendiente':
      return `Colocar pendiente ${m(f.desnivelM)} m`;
    default:
      return 'Colocar tramo';
  }
}

export function formaDe(tipo: TipoTramoFijo, o: OpcionesTramo): FormaTramo {
  switch (tipo) {
    case 'recto':
      return { tipo: 'recto', largoM: o.largoRectoM };
    case 'curva':
      return { tipo: 'curva', radioM: o.radioM, anguloGrados: o.anguloGrados * o.ladoCurva };
    case 'pendiente':
      return { tipo: 'pendiente', largoM: o.avancePendienteM, desnivelM: o.desnivelM };
  }
}

const redondeo = (x: number, paso: number) => Math.round(x / paso) * paso;
const limitar = (x: number, [a, b]: [number, number]) => Math.min(b, Math.max(a, x));
const enPlanta = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[2] - b[2]);

/** Un punto del suelo llevado a la grilla de la vía (X y Z en pasos de `CELDA_VIA_M`, Y en 0). */
export function aGrilla(p: Vec3): Vec3 {
  return [redondeo(p[0], CELDA_VIA_M) + 0, 0, redondeo(p[2], CELDA_VIA_M) + 0];
}

/** El tramo de la vía más cercano a un punto del suelo (en planta), si su eje pasa a `RADIO_TOQUE_TRAMO_M` o menos. */
export function tramoCercano(via: Via, p: Vec3): string | null {
  let mejor: { id: string; d: number } | null = null;
  for (const t of via.tramos) {
    const L = largoTramoM(t);
    const n = Math.max(2, Math.ceil(L / 0.25));
    for (let i = 0; i <= n; i++) {
      const d = enPlanta(muestrearTramo(t, (L * i) / n).posicion, p);
      if (!mejor || d < mejor.d) mejor = { id: t.id, d };
    }
  }
  return mejor && mejor.d <= RADIO_TOQUE_TRAMO_M ? mejor.id : null;
}

/** Las cifras de la vía (Vía, Radio mín., Pendiente máx., Tramos), cada una con su unidad y qué la mueve; «—» con su motivo cuando no se puede dar. */
export interface CifrasVia {
  largo: Cifra;
  radioMin: Cifra;
  pendienteMax: Cifra;
  tramos: Cifra;
}

export function cifrasVia(via: Via): CifrasVia {
  let largo = 0;
  let radio = Infinity;
  let pendiente = 0;
  for (const t of via.tramos) {
    largo += largoTramoM(t);
    const m = medidasDeTramo(t);
    radio = Math.min(radio, m.radioMinM);
    pendiente = Math.max(pendiente, m.pendienteMaxPct);
  }
  const vacia = via.tramos.length === 0;
  return {
    largo: { nombre: 'Vía', valor: vacia ? null : largo, unidad: 'm', estimada: true, decimales: 1, queLaMueve: 'Sube con cada tramo que sumas o con tramos más largos; baja al quitar uno.', ...(vacia ? { motivo: 'no hay tramos' } : {}) },
    radioMin: {
      nombre: 'Radio mín.',
      valor: Number.isFinite(radio) ? radio : null,
      unidad: 'm',
      estimada: true,
      decimales: 1,
      queLaMueve: `La curva más cerrada. Sube con curvas de más radio; bajo ${fmtNum(RADIO_MIN_M)} m la curva no guía.`,
      ...(Number.isFinite(radio) ? {} : { motivo: vacia ? 'no hay tramos' : 'no hay curvas' }),
    },
    pendienteMax: {
      nombre: 'Pendiente máx.',
      valor: vacia ? null : Number.isFinite(pendiente) ? pendiente : null,
      unidad: '%',
      estimada: true,
      decimales: 1,
      queLaMueve: `La cuesta más fuerte. Sube con más desnivel o menos avance; sobre ${fmtNum(PENDIENTE_MAX_PCT)} % la pendiente no guía.`,
      ...(vacia ? { motivo: 'no hay tramos' } : Number.isFinite(pendiente) ? {} : { motivo: 'un tramo sube en vertical' }),
    },
    tramos: { nombre: 'Tramos', valor: via.tramos.length, unidad: 'tramos', estimada: true, decimales: 0, queLaMueve: 'Sube con cada tramo que colocas; baja al quitar uno.' },
  };
}

/** Un número con coma decimal y sin ceros de más (0,4 · 3 · 12,5). */
export function fmtNum(n: number, dec = 1): string {
  return (Math.round(n * 10 ** dec) / 10 ** dec).toString().replace('.', ',');
}

/** El texto del chip de un tramo que no guía: «No conecta · 0,4 m», «Curva muy cerrada · radio 2,5 m», «Pendiente 25 %». */
export function textoChipFallo(f: FalloVia): string {
  const c = f.cifra;
  switch (f.tipo) {
    case 'no-conecta':
      return c ? `No conecta · ${c.unidad === 'm' ? `${fmtNum(c.valor, 2)} m` : `${fmtNum(c.valor, 0)}°`}` : 'No conecta';
    case 'curva-cerrada':
      return c ? `Curva muy cerrada · radio ${fmtNum(c.valor)} m` : 'Curva muy cerrada';
    case 'pendiente-excesiva':
      return c ? (c.unidad === '%' ? `Pendiente ${fmtNum(c.valor)} %` : `Cambio de cuesta ${fmtNum(c.valor)}°`) : 'Pendiente excesiva';
    case 'forma-invalida':
      return 'Forma no válida';
  }
}

/** La pose de un tramo nuevo: dónde empieza y hacia dónde sale, y a qué extremo libre está pegado (si lo está). */
export interface PoseFantasma {
  posicion: Vec3;
  rumboGrados: number;
  /** El extremo libre al que se pega, o null si va suelto en la grilla. */
  extremo: ExtremoTramo | null;
}

/** El tramo que se colocaría: su forma y pose, si encaja, y los fallos que tendría (los de `validarVia` sobre la vía con él). */
export interface Fantasma {
  tramo: TramoVia;
  encaja: boolean;
  fallos: FalloVia[];
  /** Hueco y giro al extremo libre más cercano (para la línea de aviso: «queda a 0,4 m y 15° del extremo libre»). */
  hueco: { distanciaM: number; giroGrados: number } | null;
}

/** `trazo`: la herramienta «Trazo» con un trazo que guía (o sin puntos todavía); si el trazo no guía, el estado es `aviso` (`ModoVia.md` V4 y V5). */
export type EstadoModoVia = 'vacio' | 'colocando' | 'aviso' | 'trazo' | 'quitar' | 'abierta' | 'cerrada';

/**
 * El editor del modo «Vía». Guarda la vía, lo elegido en la paleta, las opciones de forma, el giro, el punto apuntado y el historial.
 * `alCambiar` avisa cuando la vía cambia (para guardarla y redibujarla). Nada aquí toca el grafo del vehículo (D-11).
 */
export class EditorVia {
  private _via: Via;
  herramienta: HerramientaVia = null;
  opciones: OpcionesTramo = { ...OPCIONES_DEFECTO };
  /** Giro extra del fantasma en pasos de 15° (`D-49`), sobre la dirección del extremo libre (o sobre +Z si va suelto). */
  giroGrados = 0;
  /** Dónde apunta el puntero en el suelo (null: con el teclado, el fantasma va al extremo libre elegido). */
  apuntado: Vec3 | null = null;
  /** El extremo libre elegido con [ y ] (o el último que se usó). */
  private indiceExtremo = 0;
  /** El tramo marcado para quitar (bajo el puntero, o elegido con un toque). */
  marcadoQuitar: string | null = null;
  /** El historial común (BL-MJ-22): las vías de cada paso, con su nombre («Colocar recto», «Borrar tramo», «Mover punto»). Tope `PASOS_DESHACER`. */
  readonly historial: Historial<Via>;
  private contador = 0;

  constructor(
    via: Via = { id: 'via', nombre: 'Mi vía', tramos: [] },
    private readonly alCambiar: (via: Via) => void = () => {},
  ) {
    this._via = structuredClone(via);
    this.contador = this.siguienteNumero();
    this.historial = new Historial<Via>(this._via, { documento: 'via', topePasos: PASOS_DESHACER });
    registrarHistorial(this.historial, (k) => this.irA(k));
  }

  get via(): Via {
    return this._via;
  }

  get fallos(): FalloVia[] {
    return validarVia(this._via);
  }

  get libres(): ExtremoTramo[] {
    return extremosLibres(this._via);
  }

  get puedeDeshacer(): boolean {
    return this.historial.puedeDeshacer;
  }

  get puedeRehacer(): boolean {
    return this.historial.puedeRehacer;
  }

  /** Cerrada: hay tramos, ningún extremo libre y ningún fallo (criterio de la placa «cerrada ✓»). */
  get cerrada(): boolean {
    return this._via.tramos.length > 0 && this.libres.length === 0 && this.fallos.length === 0;
  }

  get estado(): EstadoModoVia {
    if (this.herramienta === 'quitar') return 'quitar';
    if (this.herramienta === 'trazo') {
      const a = this.trazoActivo;
      return a && this.fallos.some((f) => f.tramo === a) ? 'aviso' : 'trazo';
    }
    if (this.herramienta) {
      const f = this.fantasma();
      return f && f.fallos.length > 0 ? 'aviso' : 'colocando';
    }
    if (this._via.tramos.length === 0) return 'vacio';
    return this.cerrada ? 'cerrada' : 'abierta';
  }

  /** Cambia toda la vía (cargar, ejemplo). Vacía el historial: deshacer no vuelve a la vía de antes de cargar. */
  reemplazar(via: Via): void {
    this._via = structuredClone(via);
    this.historial.vaciar(this._via);
    this.indiceExtremo = 0;
    this.marcadoQuitar = null;
    this.contador = this.siguienteNumero();
    this.listo();
    this.alCambiar(this._via);
  }

  elegir(h: HerramientaVia): void {
    if (this.arrastre) this.terminarArrastre();
    this.herramienta = h;
    this.marcadoQuitar = null;
    this.giroGrados = 0;
    if (h !== 'trazo') this.listo();
  }

  /**
   * F (teclado): recto → curva → pendiente → trazo → recto, como dice `TECLAS_VIA` (cierre de la tanda 4 de F8). Sin nada elegido, elige Recto. Pasar del trazo a
   * Recto termina el trazo en curso (como «Listo»). N también elige el trazo y ya suma su primer punto.
   */
  cambiarForma(): void {
    const ciclo: readonly (TipoTramoFijo | 'trazo')[] = [...TRAMOS_FIJOS, 'trazo'];
    const i = ciclo.indexOf(this.herramienta as TipoTramoFijo | 'trazo');
    this.elegir(ciclo[(i + 1) % ciclo.length]!);
  }

  /** Gira el fantasma 15° (positivo a la izquierda). */
  girar(sentido: 1 | -1 = 1): void {
    this.giroGrados = ((this.giroGrados + sentido * PASO_ANGULO_CURVA_GRADOS + 540) % 360) - 180;
    if (Math.abs(this.giroGrados) < 1e-9) this.giroGrados = 0;
  }

  /** [ y ]: pasa al extremo libre anterior o siguiente (el fantasma va ahí con el teclado). */
  siguienteExtremo(paso: 1 | -1): void {
    const n = this.libres.length;
    if (n === 0) return;
    this.apuntado = null;
    this.indiceExtremo = (((this.indiceExtremo + paso) % n) + n) % n;
  }

  apuntar(p: Vec3 | null): void {
    this.apuntado = p;
    if (this.herramienta === 'quitar') this.marcadoQuitar = p ? tramoCercano(this._via, p) : null;
  }

  /** Lo elige como `apuntar`, pero sin moverlo de sitio: para el toque que marca un tramo y espera el segundo toque (o «Quitar»). */
  marcarQuitar(id: string | null): void {
    this.marcadoQuitar = id && this._via.tramos.some((t) => t.id === id) ? id : null;
  }

  /** El extremo libre al que va el fantasma: el más cercano al puntero (dentro de `RADIO_IMAN_M`) o el elegido con el teclado. */
  extremoObjetivo(): ExtremoTramo | null {
    const libres = this.libres;
    if (libres.length === 0) return null;
    if (this.apuntado) {
      let mejor: { e: ExtremoTramo; d: number } | null = null;
      for (const e of libres) {
        const d = enPlanta(e.posicion, this.apuntado);
        if (!mejor || d < mejor.d) mejor = { e, d };
      }
      return mejor && mejor.d <= RADIO_IMAN_M ? mejor.e : null;
    }
    // Con el teclado: por defecto el fin del último tramo colocado (el sentido en que se arma), si sigue libre.
    const ultimo = this._via.tramos[this._via.tramos.length - 1];
    const porDefecto = libres.findIndex((e) => e.tramo === ultimo?.id && e.lado === 'fin');
    if (this.indiceExtremo >= libres.length) this.indiceExtremo = 0;
    return libres[this.indiceExtremo === 0 && porDefecto >= 0 ? porDefecto : this.indiceExtremo] ?? null;
  }

  pose(): PoseFantasma | null {
    if (!this.herramienta || this.herramienta === 'quitar' || this.herramienta === 'trazo') return null;
    const e = this.extremoObjetivo();
    if (e) return { posicion: [...e.posicion] as Vec3, rumboGrados: rumboDe(e.direccion) + this.giroGrados, extremo: e };
    if (this.apuntado) return { posicion: aGrilla(this.apuntado), rumboGrados: this.giroGrados, extremo: null };
    // Vía vacía y sin puntero: en el origen, hacia +Z.
    return { posicion: [0, 0, 0], rumboGrados: this.giroGrados, extremo: null };
  }

  private nuevoId(): string {
    return `t${this.contador}`;
  }

  private siguienteNumero(): number {
    let n = 0;
    for (const t of this._via.tramos) {
      const m = /^t(\d+)$/.exec(t.id);
      if (m) n = Math.max(n, Number(m[1]));
    }
    return n + 1;
  }

  /** El tramo que se colocaría ahora, con sus fallos (los de `validarVia` sobre la vía con él), o null sin tramo elegido. */
  fantasma(): Fantasma | null {
    const pose = this.pose();
    const tipo = this.herramienta;
    if (!pose || !tipo || tipo === 'quitar' || tipo === 'trazo') return null;
    const tramo: TramoVia = { id: this.nuevoId(), forma: formaDe(tipo, this.opciones), posicion: pose.posicion, rumboGrados: pose.rumboGrados };
    // Pegado y sin giro, el contrato pone la pose exacta del extremo (`unirTramo` con `en`); girado o suelto, la nuestra.
    const conEl = pose.extremo && this.giroGrados === 0 ? unirTramo(this._via, tramo, { tramo: pose.extremo.tramo, lado: pose.extremo.lado }) : unirTramo(this._via, tramo);
    const puesto = conEl.tramos[conEl.tramos.length - 1]!;
    const fallos = validarVia(conEl).filter((f) => f.tramo === puesto.id);
    let hueco: Fantasma['hueco'] = null;
    const noConecta = fallos.find((f) => f.tipo === 'no-conecta');
    if (noConecta) {
      const libres = this.libres;
      let mejor: { d: number; g: number } | null = null;
      for (const e of libres) {
        const d = enPlanta(e.posicion, puesto.posicion);
        const g = Math.abs((((rumboDe(e.direccion) - puesto.rumboGrados) % 360) + 540) % 360 - 180);
        if (!mejor || d < mejor.d) mejor = { d, g };
      }
      if (mejor) hueco = { distanciaM: mejor.d, giroGrados: mejor.g };
    }
    return { tramo: puesto, encaja: !!pose.extremo && this.giroGrados === 0 && !noConecta, fallos, hueco };
  }

  /** Coloca el fantasma (también si no guía: queda marcado, criterio 9). Devuelve el tramo puesto o null. */
  colocar(): TramoVia | null {
    const f = this.fantasma();
    if (!f) return null;
    this.cambiar(unirTramo(this._via, f.tramo), nombreColocarTramo(f.tramo));
    this.contador++;
    // El siguiente se arma en el fin del que acaba de entrar (con el dedo y con el teclado se sigue de largo; el ratón vuelve a apuntar al moverse).
    this.indiceExtremo = 0;
    this.giroGrados = 0;
    this.apuntado = null;
    return f.tramo;
  }

  /** «Encajar»: lleva el fantasma al extremo libre más cercano y le quita el giro. Devuelve si había adónde llevarlo. */
  encajar(): boolean {
    const f = this.fantasma();
    let mejor: { e: ExtremoTramo; d: number } | null = null;
    for (const e of this.libres) {
      const d = enPlanta(e.posicion, f?.tramo.posicion ?? this.apuntado ?? [0, 0, 0]);
      if (!mejor || d < mejor.d) mejor = { e, d };
    }
    if (!f || !mejor) return false;
    this.giroGrados = 0;
    // El punto apuntado pasa a ser el extremo: el fantasma queda pegado a ese y a ningún otro.
    this.apuntado = [...mejor.e.posicion] as Vec3;
    return true;
  }

  /** Quita el tramo marcado (o el que se pasa). Devuelve si quitó algo. */
  quitar(id: string | null = this.marcadoQuitar): boolean {
    if (!id || !this._via.tramos.some((t) => t.id === id)) return false;
    this.cambiar(quitarTramo(this._via, id), 'Borrar tramo');
    this.marcadoQuitar = null;
    return true;
  }

  /** Cuántos extremos libres tendría la vía sin ese tramo (para «la vía queda abierta en 2 extremos»). */
  libresSinTramo(id: string): number {
    return extremosLibres(quitarTramo(this._via, id)).length;
  }

  deshacer(): boolean {
    if (this.arrastre) this.terminarArrastre();
    const v = this.historial.deshacer();
    if (!v) {
      // Lo único que queda es el primer punto de un trazo (aún no es un tramo): deshacer lo quita.
      if (this.pendiente) {
        this.pendiente = null;
        this.puntoElegido = null;
        return true;
      }
      return false;
    }
    this._via = v;
    this.ajustarTrazoTrasCambio();
    this.alCambiar(this._via);
    return true;
  }

  rehacer(): boolean {
    if (this.arrastre) this.terminarArrastre();
    const v = this.historial.rehacer();
    if (!v) return false;
    this._via = v;
    this.ajustarTrazoTrasCambio();
    this.alCambiar(this._via);
    return true;
  }

  /** BL-MJ-22: vuelve al paso `k` del historial (0 = como estaba al abrir o cargar). Devuelve si cambió algo. */
  irA(k: number): boolean {
    if (this.arrastre) this.terminarArrastre();
    const v = this.historial.irA(k);
    if (!v) return false;
    this._via = v;
    this.ajustarTrazoTrasCambio();
    this.alCambiar(this._via);
    return true;
  }

  private cambiar(nueva: Via, nombre: string): void {
    if (nueva === this._via) return;
    this._via = nueva;
    this.historial.registrar(nueva, nombre);
    this.alCambiar(this._via);
  }

  // — Trazo libre (F8 tanda 4, BL-T8-TRAZO): sumar, mover y quitar puntos de un tramo `libre` —

  /** El tramo libre que se está dibujando (al que van los puntos nuevos), o null. */
  trazoActivo: string | null = null;
  /** El primer punto de un trazo nuevo: aún no es un tramo (un tramo libre lleva 2 puntos o más), en el mundo. */
  pendiente: Vec3 | null = null;
  /** El punto elegido del trazo activo (índice desde 0), o null. Con el primer punto pendiente, 0. */
  puntoElegido: number | null = null;
  /** Un punto que se arrastra: la vía de antes (para deshacer en un solo paso) y qué punto. */
  private arrastre: { tramo: string; indice: number; antes: Via } | null = null;
  /** Un trazo recién salido de un extremo (2 puntos: el extremo y su tramo recto): el tercer punto ajusta el largo de ese tramo recto para no hacer un rizo. */
  private salida: { tramo: string; direccion: Vec3 } | null = null;

  /** El trazo activo como tramo, si sigue en la vía. */
  get tramoTrazo(): TramoVia | null {
    const id = this.trazoActivo;
    const t = id ? this._via.tramos.find((x) => x.id === id) : undefined;
    return t && t.forma.tipo === 'libre' ? t : null;
  }

  get arrastrando(): boolean {
    return this.arrastre !== null;
  }

  /** «Listo»: el trazo activo queda como está; el próximo punto empieza un trazo nuevo. */
  listo(): void {
    if (this.arrastre) this.terminarArrastre();
    this.trazoActivo = null;
    this.pendiente = null;
    this.puntoElegido = null;
    this.salida = null;
  }

  /** Tras deshacer o rehacer: si el trazo activo ya no está, se suelta; el punto elegido no pasa del último. */
  private ajustarTrazoTrasCambio(): void {
    this.pendiente = null;
    this.salida = null;
    const t = this.tramoTrazo;
    if (!t) {
      this.trazoActivo = null;
      this.puntoElegido = null;
      return;
    }
    const n = puntosDeLibre(t).length;
    if (this.puntoElegido !== null) this.puntoElegido = Math.min(this.puntoElegido, n - 1);
  }

  /** El extremo libre de otro tramo (no del trazo activo) a `RADIO_IMAN_M` o menos de `p` en planta, para unir el trazo ahí. */
  imanTrazo(p: Vec3, excepto: string | null = this.trazoActivo): ExtremoTramo | null {
    let mejor: { e: ExtremoTramo; d: number } | null = null;
    for (const e of this.libres) {
      if (e.tramo === excepto) continue;
      const d = enPlanta(e.posicion, p);
      if (!mejor || d < mejor.d) mejor = { e, d };
    }
    return mejor && mejor.d <= RADIO_IMAN_M ? mejor.e : null;
  }

  /** Dónde iría un punto nuevo sin puntero (teclado o «+ Punto»): `PASO_TRAZO_M` más allá del último, en su dirección; o el extremo libre elegido con [ y ]. */
  private puntoPorDefecto(): Vec3 {
    const t = this.tramoTrazo;
    if (t) {
      const w = puntosDeLibre(t);
      const a = w[w.length - 2]!;
      const b = w[w.length - 1]!;
      const h = Math.hypot(b[0] - a[0], b[2] - a[2]);
      const d: Vec3 = h > 1e-6 ? [(b[0] - a[0]) / h, 0, (b[2] - a[2]) / h] : [0, 0, 1];
      return [b[0] + d[0] * PASO_TRAZO_M, b[1], b[2] + d[2] * PASO_TRAZO_M];
    }
    if (this.pendiente) return [this.pendiente[0], this.pendiente[1], this.pendiente[2] + PASO_TRAZO_M];
    const e = this.extremoObjetivo();
    return e ? ([...e.posicion] as Vec3) : [0, 0, 0];
  }

  /**
   * Suma un punto al final del trazo activo (`ModoVia.md`: tocar o hacer clic en el suelo). `p`: el punto del suelo (sin él, donde apunta el puntero o
   * `puntoPorDefecto`). Va a la grilla de `PASO_PUNTO_TRAZO_M` y a la altura del punto anterior. Si cae cerca de un extremo libre de la vía, el trazo se une ahí:
   * al empezar, sale de ese extremo (con un primer tramo recto de `LARGO_UNION_TRAZO_M` en su dirección); al llegar, entra por él (con un punto de
   * aproximación en línea). Devuelve si cambió algo.
   */
  anadirPunto(p: Vec3 | null = null): boolean {
    if (this.arrastre) this.terminarArrastre();
    const bruto = p ?? this.apuntado;
    const destino = bruto ? puntoTrazo(bruto) : this.puntoPorDefecto();
    const t = this.tramoTrazo;
    // Un trazo que ya llegó a otro tramo por su fin no sigue: el punto empieza un trazo nuevo.
    if (t && !this.libres.some((e) => e.tramo === t.id && e.lado === 'fin')) {
      this.trazoActivo = null;
      this.puntoElegido = null;
      return this.anadirPunto(destino);
    }
    if (t) {
      const w = puntosDeLibre(t);
      if (this.salida?.tramo === t.id && w.length === 2) {
        // El tramo recto de salida se acorta si el tercer punto queda cerca, en línea con el extremo.
        w[1] = sumarV(w[0]!, this.salida.direccion, largoSalida(w[0]!, this.salida.direccion, destino)).map(limpio) as Vec3;
      }
      this.salida = null;
      const ultimo = w[w.length - 1]!;
      const iman = bruto || p ? this.imanTrazo(destino) : null;
      if (iman) {
        const nuevos = sinPegados([...w, ...llegadaA(iman, ultimo)]);
        if (nuevos.length > RANGO_PUNTOS_LIBRE[1] || nuevos.length < 2) return false;
        this.cambiar(reemplazarTramo(this._via, libreDesdeMundo(t.id, nuevos, t.rumboGrados)), 'Añadir punto');
        this.puntoElegido = nuevos.length - 1;
        return true;
      }
      const q: Vec3 = [destino[0], ultimo[1], destino[2]];
      if (enPlanta(q, ultimo) < PASO_PUNTO_TRAZO_M - 1e-9 || w.length >= RANGO_PUNTOS_LIBRE[1]) return false;
      this.cambiar(reemplazarTramo(this._via, libreDesdeMundo(t.id, [...w, q], t.rumboGrados)), 'Añadir punto');
      this.puntoElegido = w.length;
      return true;
    }
    if (this.pendiente) {
      const ini = this.pendiente;
      const iman = this.imanTrazo(destino, null);
      const pts = sinPegados(iman ? [ini, ...llegadaA(iman, ini)] : [ini, [destino[0], ini[1], destino[2]] as Vec3]);
      if (pts.length < 2) return false;
      const id = this.nuevoId();
      this.contador++;
      this.cambiar(unirTramo(this._via, libreDesdeMundo(id, pts, 0)), 'Empezar trazo');
      this.pendiente = null;
      this.trazoActivo = id;
      this.puntoElegido = pts.length - 1;
      return true;
    }
    // Sin trazo: empieza uno. Cerca de un extremo libre, sale de él; si es el fin de otro trazo, sigue ese.
    const iman = this.imanTrazo(destino, null);
    if (iman) {
      const base = this._via.tramos.find((x) => x.id === iman.tramo);
      if (base?.forma.tipo === 'libre' && iman.lado === 'fin') {
        this.trazoActivo = base.id;
        this.puntoElegido = puntosDeLibre(base).length - 1;
        return true;
      }
      const rumbo = rumboDe(iman.direccion);
      const id = this.nuevoId();
      this.contador++;
      const salida: Vec3[] = [[...iman.posicion] as Vec3, sumarV(iman.posicion, enPlantaUnitario(iman.direccion), LARGO_UNION_TRAZO_M).map(limpio) as Vec3];
      // `unirTramo` con `en` pone el inicio en el extremo y el rumbo de su dirección: los puntos van en ese marco (el 2.º sobre +Z, como pide el contrato).
      this.cambiar(unirTramo(this._via, libreDesdeMundo(id, salida, rumbo), { tramo: iman.tramo, lado: iman.lado }), 'Empezar trazo');
      this.trazoActivo = id;
      this.puntoElegido = 1;
      this.salida = { tramo: id, direccion: enPlantaUnitario(iman.direccion) };
      return true;
    }
    this.pendiente = destino;
    this.puntoElegido = 0;
    return true;
  }

  /** Los puntos del trazo activo en el mundo (o el pendiente solo). */
  puntosActivos(): Vec3[] {
    const t = this.tramoTrazo;
    if (t) return puntosDeLibre(t);
    return this.pendiente ? [this.pendiente] : [];
  }

  /** Elige un punto de un tramo libre (lo vuelve el trazo activo). */
  elegirPunto(tramo: string, indice: number): void {
    const t = this._via.tramos.find((x) => x.id === tramo);
    if (!t || t.forma.tipo !== 'libre') return;
    this.pendiente = null;
    this.trazoActivo = tramo;
    this.puntoElegido = Math.max(0, Math.min(indice, t.forma.puntos.length - 1));
  }

  /** [ y ] con «Trazo»: el punto anterior o siguiente del trazo activo (sin trazo activo, el último trazo de la vía). */
  siguientePuntoTrazo(paso: 1 | -1): void {
    let t = this.tramoTrazo;
    if (!t) {
      const libres = this._via.tramos.filter((x) => x.forma.tipo === 'libre');
      t = libres[libres.length - 1] ?? null;
      if (!t) return;
      this.trazoActivo = t.id;
      this.puntoElegido = null;
    }
    const n = puntosDeLibre(t).length;
    const i = this.puntoElegido ?? (paso === 1 ? -1 : n);
    this.puntoElegido = (((i + paso) % n) + n) % n;
  }

  /** «Quitar punto» (o Supr): quita el punto elegido, o el último. Un trazo de 2 puntos deja de ser tramo y queda su otro punto pendiente. */
  quitarPunto(): boolean {
    if (this.arrastre) this.terminarArrastre();
    const t = this.tramoTrazo;
    if (!t) {
      if (!this.pendiente) return false;
      this.pendiente = null;
      this.puntoElegido = null;
      return true;
    }
    const w = puntosDeLibre(t);
    const i = this.puntoElegido ?? w.length - 1;
    const resto = w.filter((_, k) => k !== i);
    if (resto.length < RANGO_PUNTOS_LIBRE[0]) {
      this.cambiar(quitarTramo(this._via, t.id), 'Quitar punto');
      this.trazoActivo = null;
      this.pendiente = resto[0] ?? null;
      this.puntoElegido = this.pendiente ? 0 : null;
      return true;
    }
    this.cambiar(reemplazarTramo(this._via, libreDesdeMundo(t.id, resto, t.rumboGrados)), 'Quitar punto');
    this.puntoElegido = Math.max(0, i - 1);
    return true;
  }

  /** La vía con el punto `indice` del tramo libre `tramo` en `p` (en el mundo). El primero y el último se pegan a un extremo libre cercano (el primero toma su rumbo). */
  private viaConPuntoEn(tramo: string, indice: number, p: Vec3): Via | null {
    const t = this._via.tramos.find((x) => x.id === tramo);
    if (!t || t.forma.tipo !== 'libre') return null;
    const w = puntosDeLibre(t);
    if (indice < 0 || indice >= w.length) return null;
    let q = p;
    let rumbo = t.rumboGrados;
    if (indice === 0 || indice === w.length - 1) {
      const iman = this.imanTrazo(p, t.id);
      if (iman) {
        q = [...iman.posicion] as Vec3;
        if (indice === 0) rumbo = rumboDe(iman.direccion);
      }
    }
    w[indice] = q;
    return reemplazarTramo(this._via, libreDesdeMundo(t.id, w, rumbo));
  }

  /** Mueve un punto a `p` del suelo (en la grilla del trazo, a la altura que tenía). Un paso de deshacer. */
  moverPunto(tramo: string, indice: number, p: Vec3): boolean {
    const t = this._via.tramos.find((x) => x.id === tramo);
    if (!t || t.forma.tipo !== 'libre') return false;
    const y = puntosDeLibre(t)[indice]?.[1] ?? 0;
    const q = puntoTrazo(p);
    const v = this.viaConPuntoEn(tramo, indice, [q[0], y, q[2]]);
    if (!v) return false;
    this.cambiar(v, 'Mover punto');
    this.elegirPunto(tramo, indice);
    return true;
  }

  /**
   * Mueve el punto elegido con la hoja o el teclado: `lado` a la izquierda del trazo, `avance` en su dirección (pasos de `PASO_MOVER_PUNTO_M`)
   * y `altura` en pasos de `PASO_DESNIVEL_M` (positivo sube). Es la forma de mover un punto sin arrastrar (teclado y lectores de pantalla).
   */
  desplazarPunto(lado: number, avance: number, altura: number): boolean {
    const t = this.tramoTrazo;
    const i = this.puntoElegido;
    if (!t || i === null) return false;
    const w = puntosDeLibre(t);
    const a = w[Math.max(0, i - 1)]!;
    const b = w[Math.min(w.length - 1, i + 1)]!;
    const h = Math.hypot(b[0] - a[0], b[2] - a[2]);
    const dir: Vec3 = h > 1e-6 ? [(b[0] - a[0]) / h, 0, (b[2] - a[2]) / h] : [0, 0, 1];
    const izq: Vec3 = [dir[2], 0, -dir[0]];
    const p = w[i]!;
    const q: Vec3 = [
      p[0] + (izq[0] * lado + dir[0] * avance) * PASO_MOVER_PUNTO_M,
      Math.round((p[1] + altura * PASO_DESNIVEL_M) / PASO_DESNIVEL_M) * PASO_DESNIVEL_M + 0,
      p[2] + (izq[2] * lado + dir[2] * avance) * PASO_MOVER_PUNTO_M,
    ];
    const v = this.viaConPuntoEn(t.id, i, lado || avance ? [puntoTrazo(q)[0], q[1], puntoTrazo(q)[2]] : q);
    if (!v) return false;
    this.cambiar(v, altura && !lado && !avance ? (altura > 0 ? 'Subir punto' : 'Bajar punto') : 'Mover punto');
    return true;
  }

  /** Empieza a arrastrar un punto (ratón o dedo): la vía cambia en vivo y queda un solo paso de deshacer al soltar. */
  empezarArrastre(tramo: string, indice: number): boolean {
    const t = this._via.tramos.find((x) => x.id === tramo);
    if (!t || t.forma.tipo !== 'libre') return false;
    this.arrastre = { tramo, indice, antes: this._via };
    this.elegirPunto(tramo, indice);
    return true;
  }

  /** Lleva el punto arrastrado a `p` del suelo (grilla del trazo, a la altura que tenía). */
  arrastrar(p: Vec3): void {
    const a = this.arrastre;
    if (!a) return;
    const t = this._via.tramos.find((x) => x.id === a.tramo);
    if (!t || t.forma.tipo !== 'libre') return;
    const y = puntosDeLibre(t)[a.indice]?.[1] ?? 0;
    const q = puntoTrazo(p);
    const v = this.viaConPuntoEn(a.tramo, a.indice, [q[0], y, q[2]]);
    if (!v) return;
    this._via = v;
    this.alCambiar(this._via);
  }

  /** Suelta el punto (dedo que sube o sale, pestaña sin foco): lo que se movió queda como un paso de deshacer. */
  terminarArrastre(): void {
    const a = this.arrastre;
    if (!a) return;
    this.arrastre = null;
    if (a.antes === this._via) return;
    // Durante el arrastre la vía cambió sin pasos: el de ahora del historial sigue siendo `a.antes`, y el arrastre entero queda como uno.
    this.historial.registrar(this._via, 'Mover punto');
  }

  /** El trazo con el punto siguiente bajo el puntero (el fantasma de `ModoVia.md` V4), o null. */
  fantasmaTrazo(): TramoVia | null {
    if (this.herramienta !== 'trazo' || !this.apuntado || this.arrastre) return null;
    const t = this.tramoTrazo;
    const destino = puntoTrazo(this.apuntado);
    if (t) {
      if (!this.libres.some((e) => e.tramo === t.id && e.lado === 'fin')) return null;
      const w = puntosDeLibre(t);
      const ultimo = w[w.length - 1]!;
      const iman = this.imanTrazo(destino);
      const nuevos = sinPegados(iman ? [...w, ...llegadaA(iman, ultimo)] : [...w, [destino[0], ultimo[1], destino[2]] as Vec3]);
      if (nuevos.length <= w.length && !iman) return null;
      return libreDesdeMundo(t.id, nuevos, t.rumboGrados);
    }
    if (this.pendiente) {
      const q: Vec3 = [destino[0], this.pendiente[1], destino[2]];
      if (enPlanta(q, this.pendiente) < PASO_PUNTO_TRAZO_M - 1e-9) return null;
      return libreDesdeMundo('fantasma', [this.pendiente, q], 0);
    }
    return null;
  }

  /** Los puntos que se ven con «Trazo»: los de cada tramo libre de la vía y el pendiente, numerados desde 1. */
  puntosVisibles(): PuntoTrazo[] {
    const r: PuntoTrazo[] = [];
    for (const t of this._via.tramos) {
      if (t.forma.tipo !== 'libre') continue;
      const activo = t.id === this.trazoActivo;
      puntosDeLibre(t).forEach((p, i) => r.push({ tramo: t.id, indice: i, numero: i + 1, posicion: p, activo, elegido: activo && this.puntoElegido === i }));
    }
    if (this.pendiente) r.push({ tramo: null, indice: 0, numero: 1, posicion: this.pendiente, activo: true, elegido: true });
    return r;
  }

  // — Opciones de forma (la hoja) —

  fijarAngulo(a: (typeof ANGULOS_CURVA_HOJA)[number]): void {
    this.opciones.anguloGrados = a;
  }

  alternarLado(): void {
    this.opciones.ladoCurva = this.opciones.ladoCurva === 1 ? -1 : 1;
  }

  /** Más o menos largo del tramo elegido (recto o avance de la pendiente), en pasos de una celda. */
  cambiarLargo(paso: 1 | -1): void {
    if (this.herramienta === 'recto') this.opciones.largoRectoM = limitar(this.opciones.largoRectoM + paso * CELDA_VIA_M, RANGO_LARGO_TRAMO_M);
    if (this.herramienta === 'pendiente') {
      this.opciones.avancePendienteM = limitar(this.opciones.avancePendienteM + paso * CELDA_VIA_M, RANGO_LARGO_TRAMO_M);
      this.opciones.desnivelM = this.limitarDesnivel(this.opciones.desnivelM);
    }
  }

  cambiarRadio(paso: 1 | -1): void {
    this.opciones.radioM = limitar(this.opciones.radioM + paso * CELDA_VIA_M, RADIO_HOJA_M);
  }

  /** Sube o baja el desnivel en pasos de `PASO_DESNIVEL_M` (sin pasar por 0: una pendiente sin desnivel es un recto). */
  cambiarDesnivel(paso: 1 | -1): void {
    let d = redondeo(this.opciones.desnivelM + paso * PASO_DESNIVEL_M, PASO_DESNIVEL_M);
    if (Math.abs(d) < 1e-9) d = paso * PASO_DESNIVEL_M;
    this.opciones.desnivelM = this.limitarDesnivel(d);
  }

  private limitarDesnivel(d: number): number {
    const max = redondeo(this.opciones.avancePendienteM / 2, PASO_DESNIVEL_M);
    return limitar(d, [-max, max]);
  }
}

/** Para la línea de aviso de la hoja: «queda a 0,4 m y 15° del extremo libre». Vacío si el hueco está dentro de la tolerancia en las dos cosas. */
export function textoHueco(h: { distanciaM: number; giroGrados: number }): string {
  const partes: string[] = [];
  if (h.distanciaM > TOLERANCIA_CONEXION_M) partes.push(`${fmtNum(h.distanciaM, 2)} m`);
  if (h.giroGrados > TOLERANCIA_CONEXION_GRADOS) partes.push(`${fmtNum(h.giroGrados, 0)}°`);
  return partes.length ? `queda a ${partes.join(' y ')} del extremo libre` : '';
}

// ———————————————————————— Trazo libre (F8 tanda 4, BL-T8-TRAZO) ————————————————————————
// El trazo es un tramo `libre` del contrato (Catmull-Rom centrípeta). Aquí solo se pasan sus puntos entre el mundo y el marco del tramo y se ubica
// en qué segmento está cada fallo; la curva, su largo, sus extremos y sus fallos salen del contrato (`muestrearTramo`, `largoTramoM`, `validarVia`).

/** Los puntos nuevos van a esta grilla en X y Z, en m (media celda, la misma que el paso de altura). */
export const PASO_PUNTO_TRAZO_M = PASO_DESNIVEL_M;
/** Sin puntero, un punto nuevo va a esta distancia del último, en su dirección (teclado, «+ Punto»), en m. */
export const PASO_TRAZO_M = 4;
/** Un trazo que sale de un extremo libre (o llega a él) empieza (o termina) con un tramo recto de este largo en la dirección del extremo, en m. */
export const LARGO_UNION_TRAZO_M = 2;
/** Mover el punto elegido con la hoja o el teclado: pasos de este largo, en m. */
export const PASO_MOVER_PUNTO_M = CELDA_VIA_M;
/** Un punto se toca o se arrastra si el dedo o el cursor cae a esta distancia o menos de su centro, en px: la mitad de `--touch-min` (44 px, `ModoVia.md`). */
export const RADIO_TOQUE_PUNTO_PX = 22;

/** Un punto del trazo en pantalla: de qué tramo (null: el primero de un trazo que aún no es tramo), su número desde 1 y si es el elegido. */
export interface PuntoTrazo {
  tramo: string | null;
  indice: number;
  numero: number;
  posicion: Vec3;
  activo: boolean;
  elegido: boolean;
}

const RAD_T = Math.PI / 180;
/** Gira un vector alrededor de Y (el mismo giro del rumbo que usa el contrato: 90° lleva +Z hacia +X). */
function girarYV(v: Vec3, grados: number): Vec3 {
  const c = Math.cos(grados * RAD_T);
  const s = Math.sin(grados * RAD_T);
  return [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c];
}
const limpio = (x: number) => (Math.abs(x) < 1e-9 ? 0 : Math.round(x * 1e9) / 1e9);
function sumarV(a: Vec3, d: Vec3, k: number): Vec3 {
  return [a[0] + d[0] * k, a[1] + d[1] * k, a[2] + d[2] * k];
}

/** Un punto del suelo llevado a la grilla del trazo (X y Z en pasos de `PASO_PUNTO_TRAZO_M`; Y como viene). */
export function puntoTrazo(p: Vec3): Vec3 {
  return [redondeo(p[0], PASO_PUNTO_TRAZO_M) + 0, p[1], redondeo(p[2], PASO_PUNTO_TRAZO_M) + 0];
}

/** Los puntos de un tramo libre en el mundo (vacío si no es libre). */
export function puntosDeLibre(t: TramoVia): Vec3[] {
  if (t.forma.tipo !== 'libre') return [];
  return t.forma.puntos.map((p) => {
    const g = girarYV(p, t.rumboGrados);
    return [limpio(t.posicion[0] + g[0]), limpio(t.posicion[1] + g[1]), limpio(t.posicion[2] + g[2])] as Vec3;
  });
}

/** Un tramo libre a partir de sus puntos en el mundo: empieza en el primero, con ese rumbo, y los puntos van en su marco (el primero, [0, 0, 0]). */
export function libreDesdeMundo(id: string, mundo: readonly Vec3[], rumboGrados: number): TramoVia {
  const o = mundo[0]!;
  const puntos = mundo.map((w, i) => (i === 0 ? ([0, 0, 0] as Vec3) : (girarYV([w[0] - o[0], w[1] - o[1], w[2] - o[2]], -rumboGrados).map(limpio) as Vec3)));
  return { id, forma: { tipo: 'libre', puntos }, posicion: [o[0], o[1], o[2]], rumboGrados };
}

/** La vía con un tramo cambiado por otro del mismo id, en su mismo lugar de la lista (el orden decide las conexiones). */
export function reemplazarTramo(via: Via, t: TramoVia): Via {
  return { ...via, tramos: via.tramos.map((x) => (x.id === t.id ? t : x)) };
}

/** Los dos últimos puntos de un trazo que llega a un extremo libre: uno en línea con su dirección y el extremo mismo, para que se unan sin quiebre. */
function llegadaA(e: ExtremoTramo, desde: Vec3): Vec3[] {
  // El punto de aproximación va entre el último punto y el extremo, nunca detrás del último (haría un rizo): a la mitad de lo que falta en la dirección del extremo, hasta `LARGO_UNION_TRAZO_M`.
  const d = enPlantaUnitario(e.direccion);
  const falta = (desde[0] - e.posicion[0]) * d[0] + (desde[2] - e.posicion[2]) * d[2];
  const largo = Math.min(LARGO_UNION_TRAZO_M, falta / 2);
  if (largo < PASO_PUNTO_TRAZO_M) return [[...e.posicion] as Vec3];
  return [sumarV(e.posicion, d, largo).map(limpio) as Vec3, [...e.posicion] as Vec3];
}

/** El largo del primer tramo recto de un trazo que sale de un extremo, ya sabiendo su tercer punto: a la mitad de lo que avanza ese punto, hasta `LARGO_UNION_TRAZO_M`. */
function largoSalida(inicio: Vec3, d: Vec3, tercero: Vec3): number {
  const avance = (tercero[0] - inicio[0]) * d[0] + (tercero[2] - inicio[2]) * d[2];
  return Math.max(PASO_PUNTO_TRAZO_M, Math.min(LARGO_UNION_TRAZO_M, avance / 2));
}

/** La dirección de un extremo en planta (sin inclinación): el trazo sale y llega a nivel, y el cambio de cuesta de la unión lo mide el contrato. */
function enPlantaUnitario(d: Vec3): Vec3 {
  const h = Math.hypot(d[0], d[2]);
  return h > 1e-9 ? [d[0] / h, 0, d[2] / h] : [0, 0, 1];
}

/**
 * Quita los puntos que quedan a menos de `PASO_PUNTO_TRAZO_M` del anterior (el contrato no acepta dos puntos a menos de 0,1 m). El último se queda siempre
 * (es el extremo al que llega el trazo): si choca con el anterior, reemplaza a ese, salvo que sea el primero.
 */
function sinPegados(pts: readonly Vec3[]): Vec3[] {
  const r: Vec3[] = [];
  pts.forEach((p, i) => {
    const prev = r[r.length - 1];
    if (!prev || enPlanta(p, prev) >= PASO_PUNTO_TRAZO_M - 1e-9 || Math.abs(p[1] - prev[1]) >= PASO_PUNTO_TRAZO_M - 1e-9) {
      r.push(p);
      return;
    }
    if (i === pts.length - 1 && r.length > 1) r[r.length - 1] = p;
  });
  return r;
}

/** Un segmento del trazo (entre dos puntos seguidos): dónde empieza y termina sobre el tramo (m), su curva más cerrada y su cuesta más fuerte. */
export interface SegmentoTrazo {
  /** Índices de sus dos puntos (desde 0). */
  desde: number;
  hasta: number;
  desdeM: number;
  hastaM: number;
  radioMinM: number;
  /** Dónde está su curva más cerrada, en m sobre el tramo. */
  radioEnM: number;
  pendienteMaxPct: number;
}

/** Un tramo de puntos seguidos que no guía, para el chip y la hoja: «Curva muy cerrada entre los puntos 2 y 4 (radio 2,5 m): separa el punto 3». Números desde 1. */
export interface MarcaTrazo {
  tipo: 'curva-cerrada' | 'pendiente-excesiva';
  desdePunto: number;
  hastaPunto: number;
  /** El punto que conviene mover (desde 1). */
  mover: number;
  /** La cifra: radio en m o pendiente en %. */
  valor: number;
  limite: number;
  desdeM: number;
  hastaM: number;
}

export interface AnalisisTrazo {
  tramo: string;
  puntos: number;
  segmentos: SegmentoTrazo[];
  /** Los fallos del tramo según `validarVia` (el contrato manda: si no hay fallo, nada se marca). */
  fallos: FalloVia[];
  marcas: MarcaTrazo[];
  /** F9 (BL-T9-VIA, guía por segmento): el trazo falla solo por radio o pendiente en algunos segmentos y los demás guían (`ViaPreparada.rangosGuia`). */
  guiaEnParte?: boolean;
}

/** Dónde pasa la curva por cada punto, en m desde su inicio: la curva pasa por todos, así que se busca la muestra más cercana, en orden, y se afina. */
function distanciasDePuntos(t: TramoVia, mundo: readonly Vec3[]): number[] {
  const L = largoTramoM(t);
  const paso = Math.max(Math.min(0.05, L / 400), 1e-4);
  const n = Math.ceil(L / paso);
  const muestras = Array.from({ length: n + 1 }, (_, j) => muestrearTramo(t, Math.min(j * paso, L)));
  const r: number[] = [0];
  let j0 = 0;
  for (let k = 1; k < mundo.length - 1; k++) {
    const w = mundo[k]!;
    let mejor = { j: j0, d: Infinity };
    for (let j = j0; j <= n; j++) {
      const d = Math.hypot(...([0, 1, 2].map((c) => muestras[j]!.posicion[c]! - w[c]!) as [number, number, number]));
      if (d < mejor.d) mejor = { j, d };
      // La primera vez que pasa cerca, el mínimo local es el punto (una curva que vuelve sobre sí misma no lo confunde).
      if (mejor.d < paso && d > mejor.d + paso) break;
    }
    const m = muestras[mejor.j]!;
    const s = Math.min(Math.max(mejor.j * paso + ((w[0] - m.posicion[0]) * m.tangente[0] + (w[1] - m.posicion[1]) * m.tangente[1] + (w[2] - m.posicion[2]) * m.tangente[2]), r[k - 1]!), L);
    r.push(s);
    j0 = mejor.j;
  }
  r.push(L);
  return r;
}

const radioPorTres = (a: Vec3, b: Vec3, c: Vec3): number => {
  const u: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const v: Vec3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const cruz = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]);
  if (cruz < 1e-9) return Infinity;
  return (Math.hypot(...u) * Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]) * Math.hypot(...v)) / (2 * cruz);
};

/** Cada segmento del trazo con su radio mínimo y su pendiente máxima, medidos sobre la curva del contrato (`muestrearTramo`), 16 muestras por segmento. */
export function segmentosTrazo(t: TramoVia): SegmentoTrazo[] {
  const w = puntosDeLibre(t);
  if (w.length < 2) return [];
  const s = distanciasDePuntos(t, w);
  const L = largoTramoM(t);
  const segs: SegmentoTrazo[] = [];
  for (let i = 0; i + 1 < w.length; i++) {
    const a = s[i]!;
    const b = s[i + 1]!;
    const h = (b - a) / MUESTRAS_SEG_TRAZO;
    let radioMinM = Infinity;
    let radioEnM = (a + b) / 2;
    let pendienteMaxPct = 0;
    if (h > 1e-9) {
      const p = (x: number) => muestrearTramo(t, Math.min(Math.max(x, 0), L)).posicion;
      for (let j = 0; j <= MUESTRAS_SEG_TRAZO; j++) {
        const x = a + j * h;
        if (x - h >= -1e-9 && x + h <= L + 1e-9) {
          const r = radioPorTres(p(x - h), p(x), p(x + h));
          if (r < radioMinM) {
            radioMinM = r;
            radioEnM = x;
          }
        }
        if (j < MUESTRAS_SEG_TRAZO) {
          const q0 = p(x);
          const q1 = p(x + h);
          const dh = Math.hypot(q1[0] - q0[0], q1[2] - q0[2]);
          const dy = Math.abs(q1[1] - q0[1]);
          pendienteMaxPct = Math.max(pendienteMaxPct, dh > 1e-9 ? (dy / dh) * 100 : dy > 1e-9 ? Infinity : 0);
        }
      }
    }
    segs.push({ desde: i, hasta: i + 1, desdeM: a, hastaM: b, radioMinM, radioEnM, pendienteMaxPct });
  }
  return segs;
}
const MUESTRAS_SEG_TRAZO = 16;

/**
 * Dónde no guía un trazo y qué punto mover (`ModoVia.md` V5). El contrato decide si el tramo falla (`validarVia`); aquí solo se ubica: los segmentos que pasan
 * el límite, y al menos el peor si el contrato marca el tramo (las dos medidas pueden diferir unas centésimas en el borde). La cifra del peor es la del contrato.
 */
export function analizarTrazo(via: Via, id: string): AnalisisTrazo | null {
  const t = via.tramos.find((x) => x.id === id);
  if (!t || t.forma.tipo !== 'libre') return null;
  const n = t.forma.puntos.length;
  const fallos = validarVia(via).filter((f) => f.tramo === id);
  const forma = fallos.some((f) => f.tipo === 'forma-invalida');
  const segmentos = forma ? [] : segmentosTrazo(t);
  const marcas: MarcaTrazo[] = [];
  const s = distanciasSeguras(segmentos);
  for (const tipo of ['curva-cerrada', 'pendiente-excesiva'] as const) {
    const fallo = fallos.find((f) => f.tipo === tipo && f.cifra?.unidad !== '°');
    if (!fallo || segmentos.length === 0) continue;
    const valor = (g: SegmentoTrazo) => (tipo === 'curva-cerrada' ? g.radioMinM : g.pendienteMaxPct);
    const pasa = (g: SegmentoTrazo) => (tipo === 'curva-cerrada' ? valor(g) < RADIO_MIN_M - 1e-3 : valor(g) > PENDIENTE_MAX_PCT + 1e-3);
    const peor = segmentos.reduce((m, g) => ((tipo === 'curva-cerrada' ? valor(g) < valor(m) : valor(g) > valor(m)) ? g : m));
    const marcados = new Set(segmentos.filter(pasa).map((g) => g.desde));
    marcados.add(peor.desde);
    // Segmentos seguidos van juntos: «entre los puntos 2 y 4».
    let i = 0;
    while (i < segmentos.length) {
      if (!marcados.has(i)) {
        i++;
        continue;
      }
      let j = i;
      while (j + 1 < segmentos.length && marcados.has(j + 1)) j++;
      const grupo = segmentos.slice(i, j + 1);
      const malo = grupo.reduce((m, g) => ((tipo === 'curva-cerrada' ? valor(g) < valor(m) : valor(g) > valor(m)) ? g : m));
      let mover: number;
      if (tipo === 'curva-cerrada') {
        // El punto más cerca (sobre la vía) de donde la curva es más cerrada; si hay uno de por medio, mejor ese que un extremo.
        const candidatos = grupo.length > 1 ? Array.from({ length: j - i }, (_, k) => i + 1 + k) : [i, i + 1];
        mover = candidatos.reduce((m, k) => (Math.abs(s[k]! - malo.radioEnM) < Math.abs(s[m]! - malo.radioEnM) ? k : m));
      } else {
        const w = puntosDeLibre(t);
        mover = w[malo.desde]![1] > w[malo.hasta]![1] ? malo.desde : malo.hasta;
      }
      marcas.push({
        tipo,
        desdePunto: i + 1,
        hastaPunto: j + 2,
        mover: mover + 1,
        valor: malo === peor && fallo.cifra ? fallo.cifra.valor : valor(malo),
        limite: tipo === 'curva-cerrada' ? RADIO_MIN_M : PENDIENTE_MAX_PCT,
        desdeM: grupo[0]!.desdeM,
        hastaM: grupo[grupo.length - 1]!.hastaM,
      });
      i = j + 1;
    }
  }
  const soloMedida = fallos.length > 0 && fallos.every((f) => (f.tipo === 'curva-cerrada' || f.tipo === 'pendiente-excesiva') && f.cifra?.unidad !== '°');
  const rangos = soloMedida ? rangosQueGuian(t) : null;
  return { tramo: id, puntos: n, segmentos, fallos, marcas, ...(rangos && rangos.length > 0 ? { guiaEnParte: true } : {}) };
}

/** Dónde pasa la curva por cada punto (de los segmentos ya medidos). */
function distanciasSeguras(segs: readonly SegmentoTrazo[]): number[] {
  if (segs.length === 0) return [];
  return [segs[0]!.desdeM, ...segs.map((g) => g.hastaM)];
}

/** El texto del chip de una marca del trazo: «Curva muy cerrada · radio 2,5 m» o «Pendiente 25 %». */
export function textoChipMarca(m: MarcaTrazo): string {
  return m.tipo === 'curva-cerrada' ? `Curva muy cerrada · radio ${fmtNum(m.valor)} m` : Number.isFinite(m.valor) ? `Pendiente ${fmtNum(m.valor)} %` : 'Pendiente vertical';
}

/** Lo que dice la hoja de una marca, con qué punto mover. HTML con <strong> para las cifras. */
export function textoMarca(m: MarcaTrazo): string {
  const tramo = `entre los puntos ${m.desdePunto} y ${m.hastaPunto}`;
  if (m.tipo === 'curva-cerrada') return `Curva muy cerrada ${tramo} (radio <strong>${fmtNum(m.valor)} m</strong>, mínimo <strong>${fmtNum(m.limite)} m</strong>): separa el punto ${m.mover}.`;
  const cifra = Number.isFinite(m.valor) ? `<strong>${fmtNum(m.valor)} %</strong>` : '<strong>vertical</strong>';
  return `Pendiente de ${cifra} ${tramo} (máximo <strong>${fmtNum(m.limite)} %</strong>): baja el punto ${m.mover}.`;
}

/** Las cifras del trazo activo para su hoja (Vía, Puntos, Radio mín., Pendiente máx.), cada una con unidad y qué la mueve. */
export function cifrasTrazo(t: TramoVia | null, pendiente: boolean): { largo: Cifra; puntos: Cifra; radioMin: Cifra; pendienteMax: Cifra } {
  const n = t && t.forma.tipo === 'libre' ? t.forma.puntos.length : pendiente ? 1 : 0;
  const sinTramo = !t ? (n === 1 ? 'falta el 2.º punto' : 'sin puntos') : undefined;
  const m = t ? medidasDeTramo(t) : null;
  const largo = t ? largoTramoM(t) : null;
  return {
    largo: { nombre: 'Vía', valor: largo, unidad: 'm', estimada: true, decimales: 1, queLaMueve: 'El largo del trazo. Sube con cada punto o al separarlos; baja al quitar uno.', ...(sinTramo ? { motivo: sinTramo } : {}) },
    puntos: { nombre: 'Puntos', valor: n, unidad: 'puntos', estimada: true, decimales: 0, queLaMueve: `Sube con cada toque en el suelo («+ Punto», N); baja con «Quitar punto». De ${RANGO_PUNTOS_LIBRE[0]} a ${RANGO_PUNTOS_LIBRE[1]}.` },
    radioMin: {
      nombre: 'Radio mín.',
      valor: m && Number.isFinite(m.radioMinM) ? m.radioMinM : null,
      unidad: 'm',
      estimada: true,
      decimales: 1,
      queLaMueve: `La curva más cerrada. Sube al separar los puntos de una curva; bajo ${fmtNum(RADIO_MIN_M)} m el trazo no guía.`,
      ...(m && Number.isFinite(m.radioMinM) ? {} : { motivo: sinTramo ?? 'el trazo va recto' }),
    },
    pendienteMax: {
      nombre: 'Pendiente máx.',
      valor: m && Number.isFinite(m.pendienteMaxPct) ? m.pendienteMaxPct : null,
      unidad: '%',
      estimada: true,
      decimales: 1,
      queLaMueve: `La cuesta más fuerte. Sube con más altura entre dos puntos o al acercarlos; sobre ${fmtNum(PENDIENTE_MAX_PCT)} % el trazo no guía.`,
      ...(m ? (Number.isFinite(m.pendienteMaxPct) ? {} : { motivo: 'sube en vertical' }) : { motivo: sinTramo! }),
    },
  };
}
