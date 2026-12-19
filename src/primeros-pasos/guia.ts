// Primeros pasos · la guía corta (BL-MJ-4, coach marks): cinco pasos de cero a probar un carro. Cada paso resalta un control de la interfaz y dice qué
// hacer; pasa solo cuando se hizo (contando piezas del grafo o mirando el modo) o con «Siguiente». Se abre sola la primera vez, «Saltar» la cierra y
// no vuelve sola; se vuelve a abrir desde «Más». Puro: sin DOM (la placa y el resaltado viven en `src/ui/primeros-pasos.ts`).
import type { GrafoVehiculo } from '../contratos/vehiculo';

/** Qué hay que ver para dar un paso por hecho. */
export type CondicionPaso =
  /** Que el grafo tenga `cuantas` piezas más de esos tipos que al empezar el paso. */
  | { tipo: 'piezas'; tipos: readonly string[]; cuantas: number }
  /** Que la interfaz esté en ese modo. */
  | { tipo: 'modo'; modo: 'taller' | 'manejo' };

export interface PasoGuia {
  id: string;
  titulo: string;
  /** Qué hacer, en una o dos frases (con teclado y con dedo). */
  texto: string;
  /** Los controles a resaltar (selectores CSS, por orden de preferencia: el primero visible). */
  objetivo: readonly string[];
  cumplido: CondicionPaso;
}

export const PASOS_GUIA: readonly PasoGuia[] = [
  {
    id: 'bloque',
    titulo: 'Coloca un bloque',
    texto: 'Toma «Bloque» de la paleta y tócalo sobre el suelo (o haz clic). Es el chasis de tu carro.',
    objetivo: ['[data-prueba="pieza-bloque"]'],
    cumplido: { tipo: 'piezas', tipos: ['bloque'], cuantas: 1 },
  },
  {
    id: 'ruedas',
    titulo: 'Pon ruedas',
    texto: 'Toma «Rueda» y ponla en un lado del bloque; pon otra en el lado de enfrente. Las ruedas giran solas en su bisagra.',
    objetivo: ['[data-prueba="pieza-rueda"]'],
    cumplido: { tipo: 'piezas', tipos: ['rueda'], cuantas: 2 },
  },
  {
    id: 'motor',
    titulo: 'Pon un motor',
    texto: 'Toma «Motor eléctrico» y ponlo encima del bloque. Gira con la energía de una batería: suma una «Batería» al lado.',
    objetivo: ['[data-prueba="pieza-motor-electrico"]'],
    cumplido: { tipo: 'piezas', tipos: ['motor-electrico'], cuantas: 1 },
  },
  {
    id: 'probar',
    titulo: 'Prueba el carro',
    texto: 'Toca «Probar ▶». Avanza con W o el joystick; A y D giran. Mira los avisos si algo falta.',
    objetivo: ['[data-prueba="probar"]'],
    cumplido: { tipo: 'modo', modo: 'manejo' },
  },
  {
    id: 'volver',
    titulo: 'Vuelve al taller',
    texto: 'Toca «◀ Taller» para volver y cambiar lo que quieras: probar no cambia tu carro.',
    objetivo: ['[data-prueba="volver"]', '[data-prueba="subir-nivel"]'],
    cumplido: { tipo: 'modo', modo: 'taller' },
  },
];

/** Cuántas piezas de cada tipo hay en el grafo. */
export function contarPiezas(g: Pick<GrafoVehiculo, 'piezas'>): Record<string, number> {
  const n: Record<string, number> = {};
  for (const p of g.piezas) n[p.tipo] = (n[p.tipo] ?? 0) + 1;
  return n;
}

function sumar(conteo: Record<string, number>, tipos: readonly string[]): number {
  return tipos.reduce((s, t) => s + (conteo[t] ?? 0), 0);
}

/** Si el paso ya está hecho: con el conteo de piezas del inicio del paso, el de ahora y el modo de ahora. */
export function pasoCumplido(paso: PasoGuia, alEmpezar: Record<string, number>, ahora: Record<string, number>, modo: string): boolean {
  const c = paso.cumplido;
  if (c.tipo === 'modo') return modo === c.modo;
  return sumar(ahora, c.tipos) - sumar(alEmpezar, c.tipos) >= c.cuantas;
}

/** Lo que pasó con la guía: se terminó, se saltó o sigue en un paso. */
export type FinGuia = 'terminada' | 'saltada';

/**
 * La guía paso a paso. `notar` se llama con cada cambio del grafo o del modo: si el paso de ahora quedó hecho, pasa al siguiente (y un paso que
 * ya estaba hecho al llegar, como «Vuelve al taller» si nunca se salió, no se salta solo: espera a que cambie algo o a «Siguiente»).
 */
export class GuiaPrimerosPasos {
  private indice = 0;
  private alEmpezar: Record<string, number>;
  private modoAlEmpezar: string;
  fin: FinGuia | null = null;

  constructor(
    conteo: Record<string, number>,
    modo: string,
    readonly pasos: readonly PasoGuia[] = PASOS_GUIA,
  ) {
    this.alEmpezar = conteo;
    this.modoAlEmpezar = modo;
  }

  get paso(): PasoGuia | null {
    return this.fin ? null : (this.pasos[this.indice] ?? null);
  }

  /** 1 a N (el número del paso de ahora), o 0 si terminó. */
  get numero(): number {
    return this.fin ? 0 : this.indice + 1;
  }

  get total(): number {
    return this.pasos.length;
  }

  /** Pasa al siguiente paso (o termina tras el último). */
  siguiente(conteo: Record<string, number>, modo: string): void {
    if (this.fin) return;
    if (this.indice + 1 >= this.pasos.length) {
      this.fin = 'terminada';
      return;
    }
    this.indice++;
    this.alEmpezar = conteo;
    this.modoAlEmpezar = modo;
  }

  saltar(): void {
    if (!this.fin) this.fin = 'saltada';
  }

  /** Un cambio del grafo o del modo: true si con él se pasó de paso (o se terminó). */
  notar(conteo: Record<string, number>, modo: string): boolean {
    const p = this.paso;
    if (!p) return false;
    // Un paso de modo cuenta solo cuando el modo cambia hacia el pedido (no si ya estaba en él al llegar).
    if (p.cumplido.tipo === 'modo' && modo === this.modoAlEmpezar) return false;
    if (!pasoCumplido(p, this.alEmpezar, conteo, modo)) return false;
    this.siguiente(conteo, modo);
    return true;
  }
}

/** La clave de `localStorage` que anota que la guía ya se vio (terminada o saltada): con ella, no se abre sola otra vez. */
export const CLAVE_GUIA_VISTA = 'blocky.primeros-pasos.guia-vista';

/** Lo mínimo de `Storage` que se usa (para probar sin navegador). */
export type AlmacenGuia = Pick<Storage, 'getItem' | 'setItem'>;

/**
 * Si la guía se abre sola al arrancar: la primera vez (sin la marca de vista), salvo que la dirección abra algo (`?ejemplo=…`, un enlace que ya
 * sabe adónde va) o que el navegador lo maneje un programa de pruebas (`navigator.webdriver`: las pruebas de punta a punta de los otros nodos no
 * esperan la placa). Sin almacenamiento tampoco (saldría en cada visita). `?guia=1` la abre siempre; `?guia=0` nunca.
 */
export function debeAbrirseSola(almacen: AlmacenGuia | null, buscar: string, automatizado: boolean): boolean {
  const p = new URLSearchParams(buscar);
  const g = p.get('guia');
  if (g === '1') return true;
  if (g === '0') return false;
  if (p.has('ejemplo') || automatizado || !almacen) return false;
  try {
    return almacen.getItem(CLAVE_GUIA_VISTA) == null;
  } catch {
    return false;
  }
}

/** Anota que la guía ya se vio (al terminarla o saltarla). Si no se puede guardar, no pasa nada: la guía volvería a salir la próxima vez. */
export function marcarGuiaVista(almacen: AlmacenGuia | null, fin: FinGuia): void {
  try {
    almacen?.setItem(CLAVE_GUIA_VISTA, fin);
  } catch {
    /* sin almacenamiento (modo privado): sin marca */
  }
}
