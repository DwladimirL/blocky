// Nodo `escenario-armado` (F12, BL-T12-MODO, D-105/D-110): el editor puro del modo «Escenario» (`BL/diseno/contratos/ModoEscenario.md`).
// Pone, mueve, gira, duplica, quita y ajusta los elementos que arma el jugador (`suelto`, `cinematico`, `cinta`), cada cambio comprobado con
// `elementoBienFormado`, con deshacer y rehacer por paso. No sabe de la escena ni del DOM: se prueba en Node. El modo (`src/editor/modo-escenario.ts`)
// lo ata al puntero y a la entrada, y el almacén (`./almacen.ts`) guarda lo que queda.
import { Historial, type OpcionesPaso } from '../historial/historial';
import { registrarHistorial } from '../historial/registro';
import type { Vec3 } from '../contratos/comunes';
import type { Cifra } from '../contratos/stats';
import { CELDA_M } from '../contratos/vehiculo';
import { FRICCION_MAX_ELEMENTO, elementoBienFormado, type ElementoMundo, type FormaElementoMundo } from '../contratos/mundo';
import { ELEMENTOS_ESCENARIO_MAX, type EscenarioArmadoGuardado } from '../contratos/escenario-armado';

/** Las fichas de la pestaña Objetos (`ModoEscenario.md`): caja suelta, pelota, cinta, empujador; y Quitar. */
export type FichaObjeto = 'caja' | 'pelota' | 'cinta' | 'empujador';
export type HerramientaEscenario = FichaObjeto | 'quitar' | null;
export const FICHAS_OBJETO: readonly FichaObjeto[] = ['caja', 'pelota', 'cinta', 'empujador'];
export const NOMBRE_FICHA: Record<FichaObjeto, string> = { caja: 'Caja suelta', pelota: 'Pelota', cinta: 'Cinta', empujador: 'Empujador' };

/** Paso de mover (m) y de girar (°) de un objeto elegido (D-49: una pieza gira de a 15° y se mueve de a 0,5 m). */
export const PASO_MOVER_OBJETO_M = CELDA_M;
export const PASO_GIRO_OBJETO_GRADOS = 15;
/** Rangos de los ajustes (la fricción de un elemento va de 0 a 2, `FRICCION_MAX_ELEMENTO`; el rebote de 0 a 1). */
export const RANGO_MASA_KG = { min: 0.1, max: 1000 } as const;
export const RANGO_LADO_M = { min: 0.1, max: 4 } as const;
export const RANGO_VELOCIDAD_MS = { min: 0.1, max: 10 } as const;
export const RANGO_LARGO_CINTA_M = { min: 0.5, max: 20 } as const;
/** Como mucho tantos puntos en el recorrido de un empujador (A, B, … H). */
export const PUNTOS_RECORRIDO_MAX = 8;

const r2 = (x: number, n = 3) => Math.round(x * 10 ** n) / 10 ** n;
const acotar = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const enGrilla = (x: number) => r2(Math.round(x / CELDA_M) * CELDA_M);
const norm360 = (g: number) => ((((g + 180) % 360) + 360) % 360) - 180;

/** Altura del centro de un elemento apoyado en el suelo (y = 0), según su forma y medidas. */
export function alturaApoyado(e: Pick<ElementoMundo, 'medidas' | 'forma'>): number {
  return e.forma === 'esfera' ? e.medidas[0] / 2 : e.medidas[1] / 2;
}

/** La ficha (lo que ve el jugador) de un elemento: la esfera suelta es «Pelota», el resto de sueltos «Caja suelta». */
export function fichaDe(e: ElementoMundo): FichaObjeto {
  if (e.tipo === 'cinta') return 'cinta';
  if (e.tipo === 'cinematico') return 'empujador';
  return e.forma === 'esfera' ? 'pelota' : 'caja';
}

/** El nombre de un elemento en la interfaz («Caja suelta», «Pelota», «Cinta», «Empujador»); un cilindro suelto es «Cilindro suelto». */
export function nombreElemento(e: ElementoMundo): string {
  if (e.tipo === 'suelto' && e.forma === 'cilindro') return 'Cilindro suelto';
  return NOMBRE_FICHA[fichaDe(e)];
}

/**
 * Un elemento nuevo de una ficha con su centro sobre `p` del suelo (la grilla de 0,5 m en X y Z; apoyado en Y). Valores de partida: caja 0,5 m y 20 kg
 * (madera, fricción 0,4, rebote 0,1); pelota 0,4 m, 2 kg y rebote 0,8 (`ModoEscenario.md` ES5); cinta 1 × 0,2 × 4 m a 1 m/s; empujador 1 × 1 × 0,4 m,
 * de A a B 4 m hacia +Z a 0,5 m/s, va y vuelve. Pura.
 */
export function elementoDeFicha(f: FichaObjeto, id: string, p: Vec3, giroYGrados = 0): ElementoMundo {
  const x = enGrilla(p[0]);
  const z = enGrilla(p[2]);
  const rot: Vec3 = [0, norm360(giroYGrados), 0];
  switch (f) {
    case 'caja':
      return { id, tipo: 'suelto', forma: 'caja', posicion: [x, 0.25, z], medidas: [0.5, 0.5, 0.5], rotacion: rot, friccion: 0.4, rebote: 0.1, masaKg: 20 };
    case 'pelota':
      return { id, tipo: 'suelto', forma: 'esfera', posicion: [x, 0.2, z], medidas: [0.4, 0.4, 0.4], rotacion: rot, friccion: 0.5, rebote: 0.8, masaKg: 2 };
    case 'cinta':
      return { id, tipo: 'cinta', posicion: [x, 0.1, z], medidas: [1, 0.2, 4], rotacion: rot, friccion: 0.8, cinta: { velocidadMs: 1 } };
    case 'empujador': {
      const a: Vec3 = [x, 0.5, z];
      const rad = (rot[1] * Math.PI) / 180;
      const b: Vec3 = [r2(x + Math.sin(rad) * 4), 0.5, r2(z + Math.cos(rad) * 4)];
      return { id, tipo: 'cinematico', posicion: a, medidas: [1, 1, 0.4], rotacion: rot, friccion: 0.5, recorrido: { puntos: [a, b], velocidadMs: 0.5, vaiven: true } };
    }
  }
}

/** Las cifras de la columna «Escenario» (`ModoEscenario.md`): Sueltos, Masa suelta, Cintas y Empujadores, cada una con qué la sube. */
export interface CifrasEscenario {
  sueltos: Cifra;
  masaSuelta: Cifra;
  cintas: Cifra;
  empujadores: Cifra;
}

/** Las cifras de un escenario. «Masa suelta» sale «—» con su motivo si no hay sueltos (nunca 0). Pura. */
export function cifrasEscenario(elementos: readonly ElementoMundo[]): CifrasEscenario {
  const sueltos = elementos.filter((e) => e.tipo === 'suelto');
  const masa = sueltos.reduce((s, e) => s + (e.masaKg ?? 0), 0);
  const n = (t: ElementoMundo['tipo']) => elementos.filter((e) => e.tipo === t).length;
  // BL-T12-ARREGLOS (BL-F12-VIVO 13): la unidad concuerda con la cifra («1 cinta», «2 cintas»).
  const u = (k: number, uno: string, varios: string) => (k === 1 ? uno : varios);
  const cintas = n('cinta');
  const empujadores = n('cinematico');
  return {
    sueltos: { nombre: 'Sueltos', valor: sueltos.length, unidad: u(sueltos.length, 'objeto', 'objetos'), estimada: false, decimales: 0, queLaMueve: 'Sube con cada caja o pelota que pones; baja al quitar una. Cada suelto suma cálculo en la prueba.' },
    masaSuelta: {
      nombre: 'Masa suelta',
      valor: sueltos.length ? masa : null,
      unidad: 'kg',
      estimada: false,
      decimales: masa >= 100 ? 0 : 1,
      queLaMueve: 'La suma de las masas de los sueltos. Sube con más objetos o más pesados; más masa cuesta más empujar.',
      ...(sueltos.length ? {} : { motivo: 'no hay objetos sueltos' }),
    },
    cintas: { nombre: 'Cintas', valor: cintas, unidad: u(cintas, 'cinta', 'cintas'), estimada: false, decimales: 0, queLaMueve: 'Sube con cada cinta que pones; cada una arrastra lo que lleva encima.' },
    empujadores: { nombre: 'Empujadores', valor: empujadores, unidad: u(empujadores, 'empujador', 'empujadores'), estimada: false, decimales: 0, queLaMueve: 'Sube con cada empujador; cada uno recorre sus puntos y empuja lo que encuentra.' },
  };
}

/** Lo que se puede cambiar de un elemento en «Ajustar». Un campo que no aplica a su tipo se ignora. */
export interface AjusteElemento {
  forma?: FormaElementoMundo;
  masaKg?: number;
  /** Lado (diámetro en la esfera y el cilindro), en m: cambia las tres medidas a la vez en un suelto. */
  ladoM?: number;
  friccion?: number;
  rebote?: number;
  /** Cinta: m/s de la superficie (el signo lo da `sentido`). Empujador: m/s del recorrido. */
  velocidadMs?: number;
  /** Cinta: 1 adelante (+Z local), −1 al revés. */
  sentido?: 1 | -1;
  /** Cinta: largo (medida Z), en m. */
  largoM?: number;
  /** Empujador: va y vuelve (true) o da la vuelta (false). */
  vaiven?: boolean;
}

/** Resultado de un cambio: hecho, o por qué no (el editor no cambia nada). */
export type ResultadoEditor = { ok: true } | { ok: false; motivo: string };

/** Aplica un ajuste a una copia del elemento, con los valores acotados a sus rangos. Pura. */
export function ajustarElemento(e: ElementoMundo, a: AjusteElemento): ElementoMundo {
  const n: ElementoMundo = structuredClone(e);
  if (a.friccion !== undefined) n.friccion = r2(acotar(a.friccion, 0, FRICCION_MAX_ELEMENTO), 2);
  if (n.tipo === 'suelto') {
    if (a.rebote !== undefined) n.rebote = r2(acotar(a.rebote, 0, 1), 2);
    if (a.masaKg !== undefined) n.masaKg = r2(acotar(a.masaKg, RANGO_MASA_KG.min, RANGO_MASA_KG.max), 2);
    if (a.forma !== undefined) n.forma = a.forma;
    if (a.ladoM !== undefined) {
      const l = r2(acotar(a.ladoM, RANGO_LADO_M.min, RANGO_LADO_M.max));
      n.medidas = [l, l, l];
    }
    if (a.forma !== undefined || a.ladoM !== undefined) n.posicion = [n.posicion[0], r2(alturaApoyado(n)), n.posicion[2]];
  } else if (n.tipo === 'cinta') {
    const v = Math.abs(n.cinta?.velocidadMs ?? 1);
    const s = a.sentido ?? (Math.sign(n.cinta?.velocidadMs ?? 1) || 1);
    const nueva = a.velocidadMs !== undefined ? acotar(Math.abs(a.velocidadMs), RANGO_VELOCIDAD_MS.min, RANGO_VELOCIDAD_MS.max) : v;
    n.cinta = { velocidadMs: r2(nueva * s, 2) };
    if (a.largoM !== undefined) n.medidas = [n.medidas[0], n.medidas[1], r2(acotar(a.largoM, RANGO_LARGO_CINTA_M.min, RANGO_LARGO_CINTA_M.max), 2)];
  } else if (n.tipo === 'cinematico' && n.recorrido) {
    if (a.velocidadMs !== undefined) n.recorrido.velocidadMs = r2(acotar(a.velocidadMs, RANGO_VELOCIDAD_MS.min, RANGO_VELOCIDAD_MS.max), 2);
    if (a.vaiven !== undefined) n.recorrido.vaiven = a.vaiven;
  }
  return n;
}

/** Largo del recorrido de un empujador (m) y cuánto tarda en ir de la primera a la última letra (s). null si no es un empujador. Pura. */
export function medidasRecorrido(e: ElementoMundo): { largoM: number; idaS: number } | null {
  const r = e.recorrido;
  if (e.tipo !== 'cinematico' || !r || r.puntos.length < 2) return null;
  let L = 0;
  for (let i = 1; i < r.puntos.length; i++) {
    const a = r.puntos[i - 1]!;
    const b = r.puntos[i]!;
    L += Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  }
  return { largoM: L, idaS: r.velocidadMs > 0 ? L / r.velocidadMs : Infinity };
}

/** La letra de un punto del recorrido: A, B, C… */
export const letraPunto = (i: number) => String.fromCharCode(65 + i);

/** Lo que el editor cuenta de sí en un momento (para la pista y el `data-state` de `ModoEscenario.md`). */
export type EstadoEditorEscenario = 'vacio' | 'lleno' | 'colocando';

/** Cuántos pasos guarda el deshacer del escenario (antes no tenía tope). */
export const PASOS_DESHACER_ESCENARIO = 200;
/** Dos movimientos de un arrastre separados por menos que esto (ms) son el mismo paso, aunque el modo no avise al soltar. */
export const VENTANA_ARRASTRE_MS = 1500;

const NOMBRE_FICHA_PASO: Record<FichaObjeto, string> = { caja: 'caja', pelota: 'pelota', cinta: 'cinta', empujador: 'empujador' };
const NOMBRE_AJUSTE_PASO: Record<string, string> = {
  forma: 'forma',
  masaKg: 'masa',
  ladoM: 'lado',
  friccion: 'fricción',
  rebote: 'rebote',
  velocidadMs: 'velocidad',
  sentido: 'sentido',
  largoM: 'largo',
  vaiven: 'vaivén',
};

/** El nombre corto de una ficha para el paso de colocarla («Colocar caja»). */
export function nombreFicha(f: FichaObjeto | 'quitar'): string {
  return NOMBRE_FICHA_PASO[f as FichaObjeto] ?? 'objeto';
}

/** El nombre del paso de un ajuste de la hoja «Ajustar» («Ajustar material», «Ajustar medidas»…). */
export function nombreAjuste(a: AjusteElemento): string {
  const k = Object.keys(a)[0];
  return k ? `Ajustar ${NOMBRE_AJUSTE_PASO[k] ?? k}` : 'Ajustar objeto';
}

/**
 * El editor del escenario abierto. Cada cambio que queda en el escenario es un paso de deshacer y llama a `alCambiar` (el modo guarda un momento después).
 * Lo elegido y la herramienta no son pasos (como en el taller).
 */
export class EditorEscenario {
  private _escenario: EscenarioArmadoGuardado;
  /** El historial común (BL-MJ-22): los elementos de cada paso, como la pila de antes, con su nombre («Colocar caja», «Mover objeto»). */
  readonly historial: Historial<ElementoMundo[]>;
  private cuenta = 0;
  herramienta: HerramientaEscenario = null;
  /** Dónde apunta el puntero en el suelo (el fantasma de la ficha va ahí). */
  apuntado: Vec3 | null = null;
  /** Giro del fantasma alrededor de Y, en grados (R lo gira 15°). */
  giroFantasmaGrados = 0;
  /** El id del elemento elegido, o null. */
  elegido: string | null = null;
  /** El punto del recorrido elegido del empujador elegido (0 = A), o null. */
  puntoElegido: number | null = null;

  constructor(
    escenario: EscenarioArmadoGuardado,
    private readonly alCambiar: (e: EscenarioArmadoGuardado) => void = () => undefined,
    private readonly nuevoId: (() => string) | null = null,
  ) {
    this._escenario = structuredClone(escenario);
    this.historial = new Historial<ElementoMundo[]>(this._escenario.elementos, { documento: 'escenario', topePasos: PASOS_DESHACER_ESCENARIO });
    registrarHistorial(this.historial, (k) => this.irA(k));
  }

  get escenario(): EscenarioArmadoGuardado {
    return this._escenario;
  }

  get elementos(): readonly ElementoMundo[] {
    return this._escenario.elementos;
  }

  /** Cambia el escenario abierto (abrir otro de «Mis escenarios», uno nuevo o uno importado): borra el historial y lo elegido. No llama a `alCambiar`. */
  reemplazar(e: EscenarioArmadoGuardado): void {
    this._escenario = structuredClone(e);
    this.historial.vaciar(this._escenario.elementos);
    this.elegido = null;
    this.puntoElegido = null;
    this.apuntado = null;
  }

  /** Cambia solo el nombre (lo renombró el almacén). No es un paso de deshacer. */
  fijarNombre(nombre: string): void {
    this._escenario = { ...this._escenario, nombre };
  }

  get estado(): EstadoEditorEscenario {
    if (this.herramienta && this.herramienta !== 'quitar') return 'colocando';
    return this.elementos.length ? 'lleno' : 'vacio';
  }

  get puedeDeshacer(): boolean {
    return this.historial.puedeDeshacer;
  }

  get puedeRehacer(): boolean {
    return this.historial.puedeRehacer;
  }

  elemento(id: string | null): ElementoMundo | undefined {
    return id === null ? undefined : this.elementos.find((e) => e.id === id);
  }

  get elegidoElemento(): ElementoMundo | undefined {
    return this.elemento(this.elegido);
  }

  private idNuevo(f: FichaObjeto): string {
    if (this.nuevoId) return this.nuevoId();
    const usados = new Set(this.elementos.map((e) => e.id));
    let k = this.elementos.length + 1;
    while (usados.has(`${f}-${k}`)) k++;
    this.cuenta = Math.max(this.cuenta, k);
    return `${f}-${k}`;
  }

  /** Un paso: aplica, lo guarda en el historial con su nombre y avisa. */
  private paso(nuevos: ElementoMundo[], nombre: string, op?: OpcionesPaso): void {
    this._escenario = { ...this._escenario, elementos: nuevos };
    this.historial.registrar(nuevos, nombre, op);
    this.alCambiar(this._escenario);
  }

  /** Comprueba cada elemento con `elementoBienFormado` y el tope; si alguno falla, devuelve el motivo y no cambia nada. */
  private aplicar(nuevos: ElementoMundo[], nombre: string, op?: OpcionesPaso): ResultadoEditor {
    if (nuevos.length > ELEMENTOS_ESCENARIO_MAX) return { ok: false, motivo: `el escenario ya tiene ${ELEMENTOS_ESCENARIO_MAX} objetos, el tope` };
    for (const e of nuevos) {
      const r = elementoBienFormado(e);
      if (!r.ok) return r;
    }
    this.paso(nuevos, nombre, op);
    return { ok: true };
  }

  /** Termina el arrastre en curso: el próximo arrastre del mismo objeto o punto es otro paso (lo llama el modo al soltar el dedo o el ratón). */
  cerrarArrastre(): void {
    this.historial.cerrarGrupo();
  }

  // — Herramienta y fantasma —

  /** Elige una ficha (o Quitar); la misma otra vez la suelta. Elegir una ficha suelta lo elegido. */
  elegirHerramienta(h: HerramientaEscenario): void {
    this.herramienta = this.herramienta === h ? null : h;
    if (this.herramienta) this.soltar();
    if (!this.herramienta) this.apuntado = null;
  }

  apuntar(p: Vec3 | null): void {
    this.apuntado = p;
  }

  /** El elemento que se pondría con la ficha elegida donde apunta el puntero (sin id definitivo), o null. */
  fantasma(): ElementoMundo | null {
    const h = this.herramienta;
    if (!h || h === 'quitar' || !this.apuntado) return null;
    return elementoDeFicha(h, 'fantasma', this.apuntado, this.giroFantasmaGrados);
  }

  /** Gira 15° el fantasma (con una ficha) o lo elegido. */
  girar(signo: 1 | -1 = 1): ResultadoEditor {
    if (this.herramienta && this.herramienta !== 'quitar') {
      this.giroFantasmaGrados = norm360(this.giroFantasmaGrados + signo * PASO_GIRO_OBJETO_GRADOS);
      return { ok: true };
    }
    const e = this.elegidoElemento;
    if (!e) return { ok: false, motivo: 'no hay nada elegido' };
    return this.cambiarElemento(e.id, (n) => {
      n.rotacion = [n.rotacion[0], norm360(n.rotacion[1] + signo * PASO_GIRO_OBJETO_GRADOS), n.rotacion[2]];
    }, `Girar ${signo > 0 ? '' : '−'}${PASO_GIRO_OBJETO_GRADOS}°`);
  }

  /** Pone la ficha elegida en `p` (o donde apunta). Con ratón, el clic en el suelo coloca; con el dedo, «Colocar» de la hoja. */
  colocar(p: Vec3 | null = this.apuntado): ResultadoEditor {
    const h = this.herramienta;
    if (!h || h === 'quitar') return { ok: false, motivo: 'elige un objeto de la paleta' };
    if (!p) return { ok: false, motivo: 'toca el suelo donde ponerlo' };
    const e = elementoDeFicha(h, this.idNuevo(h), p, this.giroFantasmaGrados);
    const r = this.aplicar([...this.elementos, e], `Colocar ${nombreFicha(h)}`);
    if (r.ok) {
      this.apuntado = p;
    }
    return r;
  }

  // — Elegir —

  elegir(id: string | null): void {
    this.elegido = id && this.elemento(id) ? id : null;
    this.puntoElegido = null;
  }

  soltar(): void {
    this.elegido = null;
    this.puntoElegido = null;
  }

  /** Pasa al objeto siguiente (o anterior) en el orden en que se pusieron (Tab o ] del teclado). */
  siguiente(dir: 1 | -1 = 1): void {
    const l = this.elementos;
    if (!l.length) return;
    const i = l.findIndex((e) => e.id === this.elegido);
    const j = i < 0 ? (dir > 0 ? 0 : l.length - 1) : (i + dir + l.length) % l.length;
    this.herramienta = null;
    this.elegir(l[j]!.id);
  }

  // — Cambios sobre lo elegido —

  private cambiarElemento(id: string, f: (e: ElementoMundo) => void, nombre: string, op?: OpcionesPaso): ResultadoEditor {
    const i = this.elementos.findIndex((e) => e.id === id);
    if (i < 0) return { ok: false, motivo: 'ese objeto ya no está' };
    const n = structuredClone(this.elementos[i]!);
    f(n);
    const l = [...this.elementos];
    l[i] = n;
    return this.aplicar(l, nombre, op);
  }

  /** Mueve lo elegido `d` m (por defecto, de a 0,5 m por la grilla). Un empujador mueve también su recorrido. No baja del suelo. */
  mover(d: Vec3, id: string | null = this.elegido, op?: OpcionesPaso): ResultadoEditor {
    if (!id) return { ok: false, motivo: 'no hay nada elegido' };
    return this.cambiarElemento(id, (n) => {
      const base = alturaApoyado(n);
      const dy = Math.max(base - n.posicion[1], d[1]);
      const real: Vec3 = [d[0], dy, d[2]];
      n.posicion = [r2(n.posicion[0] + real[0]), r2(n.posicion[1] + real[1]), r2(n.posicion[2] + real[2])];
      if (n.recorrido) n.recorrido.puntos = n.recorrido.puntos.map((p) => [r2(p[0] + real[0]), r2(p[1] + real[1]), r2(p[2] + real[2])] as Vec3);
    }, 'Mover objeto', op);
  }

  /** Lleva lo elegido a `p` del suelo (arrastre con el gizmo): a la grilla, apoyado. */
  moverA(p: Vec3, id: string | null = this.elegido): ResultadoEditor {
    const e = this.elemento(id);
    if (!e) return { ok: false, motivo: 'no hay nada elegido' };
    // Un arrastre es un paso (BL-MJ-22): los movimientos seguidos del mismo objeto se funden hasta `cerrarArrastre` o una pausa larga.
    return this.mover([enGrilla(p[0]) - e.posicion[0], 0, enGrilla(p[2]) - e.posicion[2]], e.id, { grupo: `objeto:${e.id}`, ventanaMs: VENTANA_ARRASTRE_MS });
  }

  /** Quita lo elegido (o el id dado). */
  quitar(id: string | null = this.elegido): ResultadoEditor {
    if (!id || !this.elemento(id)) return { ok: false, motivo: 'no hay nada elegido' };
    const r = this.aplicar(this.elementos.filter((e) => e.id !== id), 'Borrar objeto');
    if (r.ok && this.elegido === id) this.soltar();
    return r;
  }

  /** Duplica lo elegido 1 m a su derecha (−X); la copia queda elegida. */
  duplicar(id: string | null = this.elegido): ResultadoEditor {
    const e = this.elemento(id);
    if (!e) return { ok: false, motivo: 'no hay nada elegido' };
    const n = structuredClone(e);
    n.id = this.idNuevo(fichaDe(e));
    const dx = -Math.max(1, Math.ceil((e.medidas[0] + 0.5) / CELDA_M) * CELDA_M);
    n.posicion = [r2(n.posicion[0] + dx), n.posicion[1], n.posicion[2]];
    if (n.recorrido) n.recorrido.puntos = n.recorrido.puntos.map((p) => [r2(p[0] + dx), p[1], p[2]] as Vec3);
    const r = this.aplicar([...this.elementos, n], 'Duplicar objeto');
    if (r.ok) this.elegir(n.id);
    return r;
  }

  /** Cambia un ajuste de lo elegido (hoja «Ajustar»). */
  ajustar(a: AjusteElemento, id: string | null = this.elegido): ResultadoEditor {
    const e = this.elemento(id);
    if (!e) return { ok: false, motivo: 'no hay nada elegido' };
    const n = ajustarElemento(e, a);
    if (JSON.stringify(n) === JSON.stringify(e)) return { ok: true };
    // Una barra que se arrastra manda un ajuste por cuadro: los seguidos del mismo campo y objeto son un paso.
    return this.cambiarElemento(e.id, (x) => Object.assign(x, n), nombreAjuste(a), { grupo: `ajuste:${e.id}:${Object.keys(a).join(',')}` });
  }

  // — Puntos del recorrido del empujador —

  /** Suma un punto al final del recorrido del empujador elegido: 2 m más allá del último en la misma dirección (o en `p`). */
  anadirPunto(p?: Vec3): ResultadoEditor {
    const e = this.elegidoElemento;
    if (!e?.recorrido) return { ok: false, motivo: 'elige un empujador' };
    if (e.recorrido.puntos.length >= PUNTOS_RECORRIDO_MAX) return { ok: false, motivo: `un recorrido tiene como mucho ${PUNTOS_RECORRIDO_MAX} puntos` };
    const ps = e.recorrido.puntos;
    const u = ps[ps.length - 1]!;
    const a = ps[ps.length - 2]!;
    const largo = Math.hypot(u[0] - a[0], u[2] - a[2]) || 1;
    const nuevo: Vec3 = p ? [enGrilla(p[0]), u[1], enGrilla(p[2])] : [r2(u[0] + ((u[0] - a[0]) / largo) * 2), u[1], r2(u[2] + ((u[2] - a[2]) / largo) * 2)];
    const r = this.cambiarElemento(e.id, (n) => n.recorrido!.puntos.push(nuevo), 'Añadir punto');
    if (r.ok) this.puntoElegido = ps.length;
    return r;
  }

  /** Quita el punto elegido (o el último). Quedan al menos dos. Si quita A, el empujador empieza en el nuevo A. */
  quitarPunto(): ResultadoEditor {
    const e = this.elegidoElemento;
    if (!e?.recorrido) return { ok: false, motivo: 'elige un empujador' };
    if (e.recorrido.puntos.length <= 2) return { ok: false, motivo: 'el recorrido necesita al menos dos puntos' };
    const i = this.puntoElegido ?? e.recorrido.puntos.length - 1;
    const r = this.cambiarElemento(e.id, (n) => {
      n.recorrido!.puntos.splice(i, 1);
      n.posicion = [...n.recorrido!.puntos[0]!];
    }, 'Quitar punto');
    if (r.ok) this.puntoElegido = null;
    return r;
  }

  /** Lleva el punto `i` del recorrido del empujador elegido a `p` del suelo (grilla de 0,5 m, a su altura). Mover A mueve el empujador. */
  moverPunto(i: number, p: Vec3): ResultadoEditor {
    const e = this.elegidoElemento;
    if (!e?.recorrido || !e.recorrido.puntos[i]) return { ok: false, motivo: 'ese punto no existe' };
    const y = e.recorrido.puntos[i]![1];
    const r = this.cambiarElemento(e.id, (n) => {
      n.recorrido!.puntos[i] = [enGrilla(p[0]), y, enGrilla(p[2])];
      if (i === 0) n.posicion = [...n.recorrido!.puntos[0]!];
    }, `Mover punto ${letraPunto(i)}`, { grupo: `punto:${e.id}:${i}`, ventanaMs: VENTANA_ARRASTRE_MS });
    if (r.ok) this.puntoElegido = i;
    return r;
  }

  elegirPunto(i: number | null): void {
    const e = this.elegidoElemento;
    this.puntoElegido = e?.recorrido && i !== null && i >= 0 && i < e.recorrido.puntos.length ? i : null;
  }

  // — Deshacer —

  deshacer(): boolean {
    return this.ponerElementos(this.historial.deshacer());
  }

  rehacer(): boolean {
    return this.ponerElementos(this.historial.rehacer());
  }

  /** BL-MJ-22: vuelve al paso `k` del historial (0 = como estaba al abrir). Devuelve si cambió algo. */
  irA(k: number): boolean {
    return this.ponerElementos(this.historial.irA(k));
  }

  private ponerElementos(l: ElementoMundo[] | null): boolean {
    if (!l) return false;
    this._escenario = { ...this._escenario, elementos: l };
    if (!this.elemento(this.elegido)) this.soltar();
    this.alCambiar(this._escenario);
    return true;
  }

  /** Las cifras de «Escenario» de ahora y las de después de colocar el fantasma (para «Sueltos 4 → 5 ▲»). */
  cifras(): { antes: CifrasEscenario; despues: CifrasEscenario | null } {
    const f = this.fantasma();
    return { antes: cifrasEscenario(this.elementos), despues: f ? cifrasEscenario([...this.elementos, f]) : null };
  }

  /** Una copia de los elementos para la prueba (D-11: la prueba no cambia el escenario). */
  elementosParaPrueba(): ElementoMundo[] {
    return structuredClone(this.elementos) as ElementoMundo[];
  }
}
