// Nodo `entrada-controles` · «Manejar» (F21): el mando de los gatillos con resistencia, hablado directo por WebHID. El navegador no sabe hacerlo vibrar ni ponerle duros los gatillos; y sin cable, en
// cuanto se le manda algo, el mando contesta de una manera que el navegador ya no entiende: deja de manejar hasta que se apaga. Por eso, con permiso, aquí también se lee lo que se aprieta.
// Solo en Chrome y Edge de computadora. Sin librerías. Los números de los informes son los que publica el controlador del mando en Linux (`hid-playstation.c`); aquí están escritos desde cero.
import { SUELTO, type Efecto } from './manejar-gatillos';
import type { Apretado } from './manejar-mando';

/** Lo que se usa de WebHID: los tipos del navegador no lo traen. */
export interface AparatoHid {
  readonly opened: boolean;
  readonly vendorId: number;
  readonly productId: number;
  readonly collections: readonly { readonly outputReports?: readonly { readonly reportId?: number }[] }[];
  open(): Promise<void>;
  sendReport(id: number, datos: Uint8Array<ArrayBuffer>): Promise<void>;
  addEventListener(que: 'inputreport', f: (e: { reportId: number; data: DataView }) => void): void;
}
export interface Hid {
  getDevices(): Promise<AparatoHid[]>;
  requestDevice(o: { filters: { vendorId: number; productId: number }[] }): Promise<AparatoHid[]>;
  addEventListener(que: 'connect' | 'disconnect', f: (e: { device: AparatoHid }) => void): void;
}

const PRO = 0x0df2;
const FILTROS = [0x0ce6, PRO].map((productId) => ({ vendorId: 0x054c, productId }));
const esDeEstos = (d: AparatoHid) => FILTROS.some((f) => f.vendorId === d.vendorId && f.productId === d.productId);

// — Lo que dice el mando —
/** La cruceta viene como un reloj de ocho horas, desde arriba; 8 es suelta. En el orden del navegador: arriba, abajo, izquierda, derecha. */
const CRUCETA = [[7, 0, 1], [3, 4, 5], [5, 6, 7], [1, 2, 3]] as const;
/**
 * Lo que se aprieta, en la disposición «standard» del navegador. Con cable llega el informe 0x01; sin cable, uno corto con el mismo número al prenderlo, y el 0x31 desde que se le manda algo.
 * Por el largo no se distinguen: hay sistemas que rellenan el corto con ceros. `null` si el informe es de otra cosa.
 */
export function leerInforme(sinCable: boolean, id: number, d: DataView): Pick<Apretado, 'axes' | 'buttons'> | null {
  const corto = sinCable && id === 0x01;
  const en = id === 0x31 ? 1 : 0;
  if ((id !== 0x01 && id !== 0x31) || d.byteLength < en + (corto ? 9 : 10)) return null;
  const b = (i: number) => d.getUint8(en + i);
  const [l2, r2] = corto ? [b(7), b(8)] : [b(4), b(5)];
  const [caras, hombros, centro] = corto ? [b(4), b(5), b(6)] : [b(7), b(8), b(9)];
  const si = (byte: number, bit: number) => (byte >> bit) & 1;
  const hora = caras & 15;
  const botones = [
    ...[5, 6, 4, 7].map((x) => si(caras, x)),
    si(hombros, 0), si(hombros, 1),
    l2 / 255, r2 / 255,
    ...[4, 5, 6, 7].map((x) => si(hombros, x)),
    ...CRUCETA.map((c) => +(c as readonly number[]).includes(hora)),
    si(centro, 0),
  ];
  return { axes: [0, 1, 2, 3].map((i) => Math.max(-1, (b(i) - 128) / 127)), buttons: botones.map((value, i) => ({ value, pressed: i === 6 || i === 7 ? value > 0.12 : value > 0 })) };
}

// — Lo que se le manda —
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
/** Los gatillos, y los dos motores (de 0 a 1): `fuerte`, el grave de la izquierda, y `suave`, el agudo de la derecha. */
export interface Orden {
  freno: Efecto;
  gas: Efecto;
  fuerte: number;
  suave: number;
}
const TODO_SUELTO: Orden = { freno: SUELTO, gas: SUELTO, fuerte: 0, suave: 0 };
const enTexto = (o: Orden) => `${o.freno}|${o.gas}|${o.fuerte.toFixed(2)}|${o.suave.toFixed(2)}`;
const NADA = enTexto(TODO_SUELTO);
/** Qué se toca: los dos gatillos y los motores. Las luces y el micrófono quedan como estén. El modelo caro pide la vibración en otro sitio. */
const CAMBIA = { gatillos: 0x04 | 0x08, motores: 0x02, vibra: 0x01, vibraPro: 0x04 };
const SITIO = { motores: 2, gas: 10, freno: 21, pro: 38 };
/** Con cable es el informe 0x02; sin cable, el 0x31, con su cuenta y su suma de comprobación al final. */
export function informe(sinCable: boolean, cuenta: number, o: Orden, pro = false): { id: number; datos: Uint8Array<ArrayBuffer> } {
  const estado = new Uint8Array(47);
  estado[0] = CAMBIA.gatillos | CAMBIA.motores | (pro ? 0 : CAMBIA.vibra);
  if (pro) estado[SITIO.pro] = CAMBIA.vibraPro;
  estado.set([o.suave, o.fuerte].map((x) => Math.round(255 * Math.min(1, Math.max(0, x)))), SITIO.motores);
  estado.set(o.gas, SITIO.gas);
  estado.set(o.freno, SITIO.freno);
  if (!sinCable) return { id: 0x02, datos: estado };
  const datos = new Uint8Array(77);
  datos[0] = (cuenta & 15) << 4;
  datos[1] = 0x10;
  datos.set(estado, 2);
  new DataView(datos.buffer).setUint32(73, crc32([0xa2, 0x31, ...datos.subarray(0, 73)]), true);
  return { id: 0x31, datos };
}

/** `no-hay`: el navegador no sabe; `bloqueado`: la página va dentro de otra que no lo deja; `falta`: sabe, y falta el permiso; `puesto`: ya obedece. */
export type EstadoHid = 'no-hay' | 'bloqueado' | 'falta' | 'puesto';
/** Lo mínimo entre un cambio de los gatillos y otro, en segundos. */
const CADA_S = 0.05;

export class MandoHid {
  estado: EstadoHid;
  /** Lo que se está apretando, o `null` mientras no hable. Va antes que lo que diga el navegador, que sin cable se queda con lo último que entendió. */
  lee: Apretado | null = null;
  private aparato: AparatoHid | null = null;
  private readonly oidos = new WeakSet<AparatoHid>();
  private sinCable = false;
  private cuenta = 0;
  private quiere = TODO_SUELTO;
  private antes = '';
  private yendo = false;
  private falta = 0;
  private tiembla = 0;

  constructor(private readonly hid: Hid | null = (navigator as { hid?: Hid }).hid ?? null, seDeja = () => (document as { featurePolicy?: { allowsFeature(x: string): boolean } }).featurePolicy?.allowsFeature('hid') !== false) {
    this.estado = hid ? (seDeja() ? 'falta' : 'bloqueado') : 'no-hay';
    if (this.estado !== 'falta') return;
    hid!.addEventListener('disconnect', (e) => this.sefue(e.device));
    hid!.addEventListener('connect', () => void this.conectar(false));
  }

  /** Con `pide`, sale la ventana del navegador para escoger el mando: solo desde un clic. Sin él, toma el que ya tiene permiso. */
  async conectar(pide: boolean): Promise<EstadoHid> {
    if (!this.hid || this.estado === 'bloqueado' || this.estado === 'puesto') return this.estado;
    try {
      const l = pide ? await this.hid.requestDevice({ filters: FILTROS }) : await this.hid.getDevices();
      const d = l.find(esDeEstos);
      if (!d) return this.estado;
      if (!d.opened) await d.open();
      if (!this.oidos.has(d)) d.addEventListener('inputreport', (e) => this.oye(d, e.reportId, e.data));
      this.oidos.add(d);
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
  private oye(d: AparatoHid, id: number, data: DataView): void {
    const l = d === this.aparato && leerInforme(this.sinCable, id, data);
    if (l) this.lee = { ...l, id: `054c-${d.productId.toString(16).padStart(4, '0')}-directo`, connected: true, mapping: 'standard' };
  }
  private sefue(d: AparatoHid): void {
    if (this.aparato !== d) return;
    this.aparato = this.lee = null;
    this.quiere = TODO_SUELTO;
    this.estado = 'falta';
  }

  /** Lo que hace cada gatillo; `null`, sueltos. Cambia como mucho veinte veces por segundo. */
  gatillos(dt: number, e: { freno: Efecto; gas: Efecto } | null): void {
    if ((this.falta -= dt) > 0 && e) return;
    this.falta = CADA_S;
    this.pide(e ?? { freno: SUELTO, gas: SUELTO });
  }
  /** Los dos motores, de 0 a 1, por tantos milisegundos. Una orden nueva reemplaza a la de antes. */
  temblar(fuerte: number, suave: number, ms: number): void {
    this.tiembla = ms / 1000;
    this.pide({ fuerte, suave });
  }
  /** Una vez por cuadro: el mando no sabe cuánto dura cada temblor, así que aquí se le dice cuándo callarse. */
  avanzar(dt: number): void {
    if (this.tiembla > 0 && (this.tiembla -= dt) <= 0) this.pide({ fuerte: 0, suave: 0 });
  }
  /** Todo suelto y quieto: en pausa y al salir. El mando se queda con lo último que se le dijo. */
  aflojar(): void {
    this.tiembla = this.falta = 0;
    this.pide(TODO_SUELTO);
  }

  private pide(o: Partial<Orden>): void {
    this.quiere = { ...this.quiere, ...o };
    if (!this.yendo) void this.mandar();
  }
  /** De uno en uno: lo que se pida mientras va uno sale junto en el siguiente, y no se hace fila. */
  private async mandar(): Promise<void> {
    this.yendo = true;
    for (let d = this.aparato; d && d === this.aparato; ) {
      const dice = enTexto(this.quiere);
      if (dice === this.antes) break;
      // Mientras no se le pida nada, no se le habla: así sigue entendiéndose con el navegador.
      if (!this.antes && dice === NADA) break;
      this.antes = dice;
      const { id, datos } = informe(this.sinCable, this.cuenta++, this.quiere, d.productId === PRO);
      try {
        await d.sendReport(id, datos);
      } catch {
        // No contestó. Si se fue, el navegador avisa aparte; si sigue ahí, se le dice otra vez a la próxima.
        this.antes = 'otra vez';
        break;
      }
    }
    this.yendo = false;
  }
}
