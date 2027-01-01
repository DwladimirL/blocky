// Nodo `entrada-controles` · «Manejar» (F21): los gatillos con resistencia del mando que los trae, por WebHID: el del freno se pone duro al pisarlo y pulsa con el antibloqueo; el del gas tiembla si
// las ruedas patinan. Solo en Chrome y Edge de computadora, con permiso de quien juega. Sin librerías.
// Los números de los informes son los que publica el controlador del mando en Linux (`hid-playstation.c`) y los de los efectos, los de la tabla de Nielk1 (MIT); aquí están escritos desde cero.

/** Lo que se usa de WebHID: los tipos del navegador no lo traen. */
export interface AparatoHid {
  readonly opened: boolean;
  readonly vendorId: number;
  readonly productId: number;
  readonly collections: readonly { readonly outputReports?: readonly { readonly reportId?: number }[] }[];
  open(): Promise<void>;
  close(): Promise<void>;
  sendReport(id: number, datos: Uint8Array<ArrayBuffer>): Promise<void>;
}
export interface Hid {
  getDevices(): Promise<AparatoHid[]>;
  requestDevice(o: { filters: { vendorId: number; productId: number }[] }): Promise<AparatoHid[]>;
}

const FILTROS = [0x0ce6, 0x0df2].map((productId) => ({ vendorId: 0x054c, productId }));
const esDeEstos = (d: AparatoHid) => FILTROS.some((f) => f.vendorId === d.vendorId && f.productId === d.productId);

// — Los efectos: once números por gatillo. El recorrido va en diez tramos, de suelto a fondo, y cada uno lleva una fuerza de 0 a 8 —
export type Efecto = readonly number[];
export const SUELTO: Efecto = [0x05, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
function porTramos(tipo: number, fuerzas: readonly number[], hz = 0): Efecto {
  let [tramos, bits] = [0, 0];
  fuerzas.forEach((f, i) => {
    const q = Math.min(8, Math.max(0, Math.round(f)));
    if (!q) return;
    tramos |= 1 << i;
    bits += (q - 1) * 8 ** i;
  });
  if (!tramos) return SUELTO;
  return [tipo, tramos & 255, tramos >> 8, bits % 256, Math.floor(bits / 256) % 256, Math.floor(bits / 65536) % 256, Math.floor(bits / 16777216) % 256, 0, 0, hz, 0];
}
/** Empuja contra el dedo. */
export const duro = (fuerzas: readonly number[]): Efecto => porTramos(0x21, fuerzas);
/** Tiembla desde ese tramo hasta el fondo, tantas veces por segundo. */
export const tiembla = (desde: number, fuerza: number, hz: number): Efecto => (hz > 0 ? porTramos(0x26, Array.from({ length: 10 }, (_, i) => (i < desde ? 0 : fuerza)), Math.round(hz)) : SUELTO);

/** Qué tan duro está cada tramo. Supuesto: sin probar en la mano. */
const FRENO = [0, 0, 1, 1, 2, 3, 4, 5, 6, 7];
const GAS = [0, 0, 0, 1, 1, 1, 1, 2, 2, 2];
const ABS_HZ = 11;
const PATINA_HZ = 38;

export interface LoQueSienten {
  abs: boolean;
  /** Lo rápido que patinan las ruedas que empujan, en m/s, y si van pisadas. */
  patinaMs: number;
  gas: number;
}
/** Qué hace cada gatillo ahora. */
export function efectos(e: LoQueSienten): { freno: Efecto; gas: Efecto } {
  const patina = e.gas > 0.15 && e.patinaMs > 1 ? Math.min(6, 2 + Math.floor(e.patinaMs / 2)) : 0;
  return { freno: e.abs ? tiembla(3, 6, ABS_HZ) : duro(FRENO), gas: patina ? tiembla(2, patina, PATINA_HZ) : duro(GAS) };
}

// — El informe que se le manda —
const TABLA = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let i = 0; i < 8; i++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  return c;
});
export const crc32 = (l: Iterable<number>): number => {
  let c = 0xffffffff;
  for (const b of l) c = (c >>> 8) ^ TABLA[(c ^ b) & 255]!;
  return ~c >>> 0;
};
/** Solo se tocan los gatillos: las luces, el micrófono y los motores quedan como estén. */
const CAMBIA_GATILLOS = 0x04 | 0x08;
const [SITIO_GAS, SITIO_FRENO] = [10, 21];
/** Con cable es el informe 0x02; sin cable, el 0x31, con su cuenta y su suma de comprobación al final. */
export function informe(sinCable: boolean, cuenta: number, freno: Efecto, gas: Efecto): { id: number; datos: Uint8Array<ArrayBuffer> } {
  const estado = new Uint8Array(47);
  estado[0] = CAMBIA_GATILLOS;
  estado.set(gas, SITIO_GAS);
  estado.set(freno, SITIO_FRENO);
  if (!sinCable) return { id: 0x02, datos: estado };
  const datos = new Uint8Array(77);
  datos[0] = (cuenta & 15) << 4;
  datos[1] = 0x10;
  datos.set(estado, 2);
  new DataView(datos.buffer).setUint32(73, crc32([0xa2, 0x31, ...datos.subarray(0, 73)]), true);
  return { id: 0x31, datos };
}

/** `no-hay`: el navegador no sabe; `bloqueado`: la página va dentro de otra que no lo deja; `falta`: sabe, y falta el permiso; `puesto`: ya obedecen. */
export type EstadoGatillos = 'no-hay' | 'bloqueado' | 'falta' | 'puesto';
/** Lo mínimo entre una orden y otra, y lo que aguanta un aviso ya ido, en segundos: así no salta de uno a otro en cada cuadro. */
const CADA_S = 0.05;
const AGUANTA_S = 0.15;

export class Gatillos {
  estado: EstadoGatillos;
  private aparato: AparatoHid | null = null;
  private sinCable = false;
  private cuenta = 0;
  private antes = '';
  private falta = 0;
  private abs = 0;
  private patina = 0;
  private patinaMs = 0;

  constructor(private readonly hid: Hid | null = (navigator as { hid?: Hid }).hid ?? null, private readonly seDeja = () => (document as { featurePolicy?: { allowsFeature(x: string): boolean } }).featurePolicy?.allowsFeature('hid') !== false) {
    this.estado = hid ? (seDeja() ? 'falta' : 'bloqueado') : 'no-hay';
  }

  /** Con `pide`, sale la ventana del navegador para escoger el mando: solo desde un clic. Sin él, toma el que ya tiene permiso. */
  async conectar(pide: boolean): Promise<EstadoGatillos> {
    if (!this.hid || this.estado === 'bloqueado' || this.estado === 'puesto') return this.estado;
    try {
      const l = pide ? await this.hid.requestDevice({ filters: FILTROS }) : await this.hid.getDevices();
      const d = l.find(esDeEstos);
      if (!d) return this.estado;
      if (!d.opened) await d.open();
      this.aparato = d;
      this.sinCable = d.collections.some((c) => c.outputReports?.some((r) => r.reportId === 0x31));
      this.antes = '';
      this.estado = 'puesto';
    } catch (e) {
      // Sin permiso para la página entera, el navegador lo dice así; lo demás es el mando, y se puede volver a intentar.
      this.estado = (e as Error)?.name === 'SecurityError' ? 'bloqueado' : 'falta';
    }
    return this.estado;
  }

  avanzar(dt: number, e: LoQueSienten): void {
    this.abs = e.abs ? AGUANTA_S : this.abs - dt;
    this.patina = e.patinaMs > 1 ? AGUANTA_S : this.patina - dt;
    if (e.patinaMs > 1 || this.patina <= 0) this.patinaMs = e.patinaMs;
    if ((this.falta -= dt) > 0 || !this.aparato) return;
    this.falta = CADA_S;
    const { freno, gas } = efectos({ abs: this.abs > 0, patinaMs: this.patinaMs, gas: e.gas });
    this.mandar(freno, gas);
  }
  private mandar(freno: Efecto, gas: Efecto): void {
    const d = this.aparato;
    const dice = `${freno}|${gas}`;
    if (!d || dice === this.antes) return;
    this.antes = dice;
    const { id, datos } = informe(this.sinCable, this.cuenta++, freno, gas);
    // Si se desconectó, se pide otra vez: no hay a quién mandarle.
    d.sendReport(id, datos).catch(() => {
      if (this.aparato !== d) return;
      this.aparato = null;
      this.estado = 'falta';
    });
  }
  /** Los dos sueltos: en pausa, al salir y al apagar el ajuste. */
  aflojar(): void {
    this.mandar(SUELTO, SUELTO);
  }
}
