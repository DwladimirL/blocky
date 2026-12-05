// Nodo `rieles` (F8, BL-T8-EDITOR-VIA): el editor del modo «Vía», puro (sin DOM ni Three.js) para probarlo en Node.
// Coloca, gira, quita y deshace tramos fijos con las funciones del contrato (`unirTramo`, `quitarTramo`, `validarVia`, `extremosLibres`): no las reimplementa.
// La pantalla (`src/ui/modo-via.ts`), el dibujo (`src/render/via.ts`) y el puntero (`src/editor/modo-via.ts`) solo leen de aquí.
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

/** Los tramos fijos de la paleta (el trazo libre es de la tanda 4). */
export type TipoTramoFijo = 'recto' | 'curva' | 'pendiente';
export const TRAMOS_FIJOS: readonly TipoTramoFijo[] = ['recto', 'curva', 'pendiente'];
export const NOMBRE_TRAMO: Record<TipoTramoFijo, string> = { recto: 'Recto', curva: 'Curva', pendiente: 'Pendiente' };

/** Lo que el jugador tiene elegido en la paleta del modo «Vía». */
export type HerramientaVia = TipoTramoFijo | 'quitar' | null;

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

export type EstadoModoVia = 'vacio' | 'colocando' | 'aviso' | 'quitar' | 'abierta' | 'cerrada';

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
  private pasado: Via[] = [];
  private futuro: Via[] = [];
  private contador = 0;

  constructor(
    via: Via = { id: 'via', nombre: 'Mi vía', tramos: [] },
    private readonly alCambiar: (via: Via) => void = () => {},
  ) {
    this._via = structuredClone(via);
    this.contador = this.siguienteNumero();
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
    return this.pasado.length > 0;
  }

  get puedeRehacer(): boolean {
    return this.futuro.length > 0;
  }

  /** Cerrada: hay tramos, ningún extremo libre y ningún fallo (criterio de la placa «cerrada ✓»). */
  get cerrada(): boolean {
    return this._via.tramos.length > 0 && this.libres.length === 0 && this.fallos.length === 0;
  }

  get estado(): EstadoModoVia {
    if (this.herramienta === 'quitar') return 'quitar';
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
    this.pasado = [];
    this.futuro = [];
    this.indiceExtremo = 0;
    this.marcadoQuitar = null;
    this.contador = this.siguienteNumero();
    this.alCambiar(this._via);
  }

  elegir(h: HerramientaVia): void {
    this.herramienta = h;
    this.marcadoQuitar = null;
    this.giroGrados = 0;
  }

  /** F (teclado): recto → curva → pendiente → recto. Sin tramo elegido, elige Recto. */
  cambiarForma(): void {
    const i = TRAMOS_FIJOS.indexOf(this.herramienta as TipoTramoFijo);
    this.elegir(TRAMOS_FIJOS[(i + 1) % TRAMOS_FIJOS.length]!);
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
    if (!this.herramienta || this.herramienta === 'quitar') return null;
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
    if (!pose || !tipo || tipo === 'quitar') return null;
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
    this.cambiar(unirTramo(this._via, f.tramo));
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
    this.cambiar(quitarTramo(this._via, id));
    this.marcadoQuitar = null;
    return true;
  }

  /** Cuántos extremos libres tendría la vía sin ese tramo (para «la vía queda abierta en 2 extremos»). */
  libresSinTramo(id: string): number {
    return extremosLibres(quitarTramo(this._via, id)).length;
  }

  deshacer(): boolean {
    const v = this.pasado.pop();
    if (!v) return false;
    this.futuro.push(this._via);
    this._via = v;
    this.alCambiar(this._via);
    return true;
  }

  rehacer(): boolean {
    const v = this.futuro.pop();
    if (!v) return false;
    this.pasado.push(this._via);
    this._via = v;
    this.alCambiar(this._via);
    return true;
  }

  private cambiar(nueva: Via): void {
    if (nueva === this._via) return;
    this.pasado.push(this._via);
    if (this.pasado.length > PASOS_DESHACER) this.pasado.shift();
    this.futuro = [];
    this._via = nueva;
    this.alCambiar(this._via);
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
