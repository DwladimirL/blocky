// Taller de motores (F21) · «Manejar»: la última parte del sonido. Toma el motor ya hecho, le suma las llantas y lo lleva hasta el oído por el lugar en que va: el viaje por el aire
// (de ahí sale solo el agudo al venir y grave al irse, el efecto Doppler), los rebotes y el eco. Trabaja por bloques, sin nada del navegador. Puro.
import { Ecualizador, Limitador, Linea, SUSURRO } from '../filtros';
import { Carroceria, VIDRIO, Viento } from './adentro';
import { SeAleja, VozGolpes } from './golpes';
import { LUGARES_CAMINO, SONIDO_MS, ecoDe, type Camino, type ClaveLugar } from './lugares';
import { VozLlantas, type EstadoLlantas } from './llantas';
import { CedeSitio, RespuestaCabina } from './mezcla';
import { VozPasa, type PorPasar } from './pasa';
import { SalaEco } from './sala';
import { carroEn, directo, frenteAViga, orejaDe, rebotes, type ClaveCamara, type Llegada } from './oido';

export interface EstadoCamino {
  camara: ClaveCamara;
  /** Metros recorridos, metros a la izquierda del eje y velocidad. */
  sM: number;
  xM: number;
  velMs: number;
  /** ¿Va de reversa? */
  atras?: boolean;
  /** Cuánto resbala cada eje contra donde agarra más, y a cuántos m/s se arrastra su goma. */
  resbalaDelante: number;
  resbalaAtras: number;
  arrastraDelanteMs: number;
  arrastraAtrasMs: number;
  /** Lo rápido que se mueve el carro, vaya para donde vaya, y cuánto va de costado, de 0 a 1: así pega el viento. */
  rapidezMs?: number;
  deLado?: number;
  /** Lo que aprieta el freno, de 0 a 1, y si pulsa el antibloqueo. */
  freno?: number;
  abs?: boolean;
  /** Lo que lo jala la curva, en g, positivo a la izquierda: chillan más las llantas de afuera. */
  ladoG: number;
  /** Lo que pisan las ruedas de la orilla, y el golpe de la suspensión que llega en este aviso, de 0 a 1. */
  piso?: EstadoLlantas['piso'];
  golpe?: number;
  /** Lo que está por pasar junto al carro: cada cosa, en un solo aviso. */
  pasan?: readonly PorPasar[];
  /** Las franjas que está por pisar: en cuántos segundos cada una, en un solo aviso. */
  franjas?: readonly number[];
  /** El empujón que entró de golpe en este aviso, de 0 a 1, y lo gastado del asfalto: 1 es nuevo. */
  patada?: number;
  gastado?: number;
  /** Lo fuerte de cada parte: 1 es lo normal y 0 la apaga. */
  motor: number;
  llantas: number;
  lugar: number;
  /** El viento y la carrocería solo los oye quien va sentado. */
  viento?: number;
  carroceria?: number;
  /** Cuánto rebota el sonido adentro. Con las ventanas abajo, la mitad se sale. */
  cabina?: number;
  /** ¿Raspa la baranda? 1 con el lado izquierdo, −1 con el derecho. Y el golpe contra ella que llega en este aviso: qué tan fuerte, de 0 a 1, y de qué lado. */
  raspa?: number;
  choque?: { fuerza: number; lado: number } | null;
  /** «Moriste»: lo lejos que se oye todo, de 0 a 1, y lo que toca sonar en este aviso. Con `muere`, el golpe suena entero aunque la carrocería esté en 0. */
  lejos?: number;
  muere?: boolean;
  suena?: 'hueso' | 'titulo' | 'cuenta' | 'ya' | null;
}

export const CAMINO_QUIETO: EstadoCamino = { camara: 'atras', sM: 0, xM: 0, velMs: 0, resbalaDelante: 0, resbalaAtras: 0, arrastraDelanteMs: 0, arrastraAtrasMs: 0, ladoG: 0, motor: 1, llantas: 1, lugar: 1 };

const TRAMO = 128;
/** Lo que golpea una franja de pintura, contra una junta del piso. */
const PINTURA = 0.42;
/** Entrando a un lugar con eco, el sonido todavía se escapa por la boca: hasta estos metros adentro no suena entero. */
const BOCA_M = 14;
/** Lo que queda de la cabina con las ventanas abajo: casi todo lo que rebota se sale. */
const ABIERTA = 0.45;
/** Con qué asfalto retumba lo corriente. */
const GASTADO = 1.9;
/** Cómo oye cada cámara: `todo` sube el conjunto; las llantas y el eco llegan apagados adentro. */
const OYE: Record<ClaveCamara, { todo: number; llantas: number; eco: number; claroHz: number }> = {
  atras: { todo: 1, llantas: 1, eco: 1, claroHz: 16000 },
  motor: { todo: 1, llantas: 0.55, eco: 0.7, claroHz: 16000 },
  cabina: { todo: 1, llantas: 0.8, eco: 0.4, claroHz: 1500 },
  // El micrófono de la orilla va más abierto, para que al pasar suene tan fuerte como desde el carro.
  orilla: { todo: 1.6, llantas: 1.25, eco: 1, claroHz: 16000 },
};
const NADA = 1e-5;
/** Cuánto se abre hacia un lado lo que pasa: entero, el otro oído se quedaría callado. */
const ABRE = 0.6;

const porTramo = (hz: number, fs: number): number => 1 - Math.exp((-2 * Math.PI * hz) / fs);

/** Un camino por el que llega el sonido. Si su largo cambia de golpe, se calla, salta y vuelve: corrido de golpe sonaría a cinta acelerada. */
class Viaje {
  d = 0;
  g = 0;
  paso = 0;
  pasoG = 0;
  izq = 1;
  der = 1;
  private bi = 0;
  private bd = 0;
  /** En `n` muestras llega a ese largo y se arrima a esa fuerza. `salto`: lo más que puede cambiar su largo en ese rato, en muestras. */
  apunta(meta: number, fuerza: number, salto: number, calla: number, n: number): void {
    if (this.g <= NADA) this.d = meta;
    const brinca = Math.abs(meta - this.d) > salto;
    this.paso = brinca ? 0 : (meta - this.d) / n;
    this.pasoG = ((brinca ? 0 : fuerza) - this.g) * (calla / n);
  }
  suma(a: Linea, b: Linea, junta: number, claro: number, sale: Float64Array): void {
    this.d += this.paso;
    this.g += this.pasoG;
    if (this.g <= NADA) return;
    const x = a.lee(this.d + 1);
    const y = b.lee(this.d + 1);
    const m = (x + y) * 0.5 * junta;
    this.bi += (x * (1 - junta) + m - this.bi) * claro;
    this.bd += (y * (1 - junta) + m - this.bd) * claro;
    sale[0]! += this.bi * this.g * this.izq;
    sale[1]! += this.bd * this.g * this.der;
  }
  /** Reparte entre los dos oídos sin que suene más fuerte en medio. `k`: cuánto se arrima ahora a ese lado. */
  lado(l: number, k: number): void {
    const a = ((Math.min(1, Math.max(-1, l)) + 1) * Math.PI) / 4;
    this.izq += (Math.SQRT2 * Math.cos(a) - this.izq) * k;
    this.der += (Math.SQRT2 * Math.sin(a) - this.der) * k;
  }
}

export class SonidoCamino {
  readonly tope: Limitador;
  private readonly llantas: VozLlantas;
  private readonly viento: Viento;
  private readonly carroceria: Carroceria;
  private readonly vidrio: readonly [Ecualizador, Ecualizador];
  /** Lo que el motor cede a la llanta, y los rebotes de adentro, con cuánto suenan y por cuánto baja el conjunto. */
  private readonly sitio: CedeSitio;
  private readonly cuarto: RespuestaCabina;
  private rebota = 0;
  private parejo = 1;
  /** Cuánto hay de vidrio entre el oído y lo de afuera, y lo fuerte del viento y de la carrocería. */
  private cierra = 0;
  private sopla = 0;
  private cruje = 0;
  private readonly golpes: VozGolpes;
  private readonly aleja: SeAleja;
  private readonly pasa: VozPasa;
  private lugar: ClaveLugar | null = null;
  /** Cuánto falta para pisar cada franja, en segundos. */
  private franjas: number[] = [];
  private pega = 0;
  /** Lo que jalaba la curva hace un aviso. */
  private ladoAntes = 0;
  private readonly a: Linea;
  private readonly b: Linea;
  private readonly viajes = [new Viaje(), new Viaje(), new Viaje(), new Viaje()] as const;
  private readonly eco: SalaEco;
  private readonly sale = new Float64Array(2);
  private meta: EstadoCamino = { ...CAMINO_QUIETO };
  private s = 0;
  private x = 0;
  private v = 0;
  private nuevo = true;
  private motor = 1;
  private rueda = 1;
  private envia = 0;
  private suelta = 0;
  private apaga = { i: 0, d: 0 };
  private claro = 1;
  /** El lugar y su largo de los que se calculó el eco, y lo fuerte que suena ahí. */
  private sala = '';
  private fuerzaEco = 0;

  constructor(private readonly fs: number, private readonly camino: Camino) {
    this.tope = new Limitador(fs);
    this.llantas = new VozLlantas(fs);
    this.viento = new Viento(fs);
    this.carroceria = new Carroceria(fs);
    this.vidrio = [new Ecualizador(fs, VIDRIO), new Ecualizador(fs, VIDRIO)];
    this.sitio = new CedeSitio(fs);
    this.cuarto = new RespuestaCabina(fs);
    this.eco = new SalaEco(fs);
    this.golpes = new VozGolpes(fs);
    this.aleja = new SeAleja(fs);
    this.pasa = new VozPasa(fs);
    const n = 2 ** Math.ceil(Math.log2(fs * 1.2));
    this.a = new Linea(n);
    this.b = new Linea(n);
  }

  fijar(e: EstadoCamino): void {
    // Entre un aviso y el siguiente el carro sigue andando por su cuenta; solo un salto de verdad lo mueve de golpe.
    if (Math.abs(e.sM - this.s) > 25) this.s = e.sM;
    if (this.nuevo) {
      this.nuevo = false;
      [this.s, this.x, this.v, this.motor, this.rueda] = [e.sM, e.xM, e.velMs, e.motor, e.llantas * OYE[e.camara].llantas];
    }
    this.meta = e;
    const sitio = this.camino.en(e.sM).lugar;
    this.llantas.fijar({ velMs: e.velMs, resbalaDelante: e.resbalaDelante, resbalaAtras: e.resbalaAtras, arrastraDelanteMs: e.arrastraDelanteMs, arrastraAtrasMs: e.arrastraAtrasMs, abs: e.abs, carga: Math.min(1, Math.max(-1, e.ladoG)), hueco: sitio === 'puente' ? 1 : 0, piso: e.piso, pisoLado: -Math.sign(e.xM) });
    const golpe = (e.golpe ?? 0) * Math.min(1, e.velMs / 15);
    if (golpe) this.llantas.bache(golpe);
    const adentro = { velMs: e.rapidezMs ?? e.velMs, deLado: e.deLado ?? 0, cierra: e.camara === 'cabina' ? 1 : 0, freno: e.freno ?? 0, abs: e.abs ?? false, aspero: 2 ** (0.8 * ((e.gastado ?? GASTADO) - GASTADO)) };
    this.viento.fijar(adentro);
    this.carroceria.fijar(adentro);
    // También cruje cuando la curva la tuerce de golpe.
    this.carroceria.cruje(Math.max(golpe, 1.6 * (Math.abs(e.ladoG - this.ladoAntes) - 0.12)));
    this.ladoAntes = e.ladoG;
    this.carroceria.patada(e.patada ?? 0);
    this.pasa.fijar(e.velMs, e.piso === 'pasto', Math.sign(e.xM), e.camara === 'orilla' ? [] : (e.pasan ?? []));
    for (const s of e.franjas ?? []) this.franjas.push(s);
    this.golpes.raspa(e.raspa ?? 0, e.velMs, sitio === 'tunel' ? 1 : 0);
    if (e.choque) this.golpes.pega(e.choque.fuerza, e.choque.lado);
    if (e.suena === 'hueso') this.golpes.cruje();
    else if (e.suena === 'titulo') this.golpes.anuncia();
    else if (e.suena) this.golpes.pita(e.suena === 'ya');
  }

  /** Entra el motor y sale lo que se oye, sobre las mismas muestras. */
  procesar(izq: Float32Array, der: Float32Array): void {
    for (let a = 0; a < izq.length; a += TRAMO) {
      const n = Math.min(izq.length, a + TRAMO);
      this.apunta(n - a);
      this.tramo(izq, der, a, n);
    }
  }

  private apunta(n: number): void {
    const { fs, meta: m } = this;
    const dt = n / fs;
    this.v += ((m.atras ? -m.velMs : m.velMs) - this.v) * Math.min(1, dt * 25);
    const antes = this.s;
    this.s += this.v * dt + (m.sM - this.s) * Math.min(1, dt * 3);
    this.x += (m.xM - this.x) * Math.min(1, dt * 10);
    const sitio = this.camino.en(this.s);
    const l = LUGARES_CAMINO[sitio.lugar];
    if (sitio.lugar !== this.lugar) {
      // Solo cuenta quien la cruza andando: a media sala lo pusieron ahí.
      if (this.lugar && sitio.dentroM < 6 && (sitio.lugar === 'tunel') !== (this.lugar === 'tunel')) this.pasa.boca(this.v, sitio.lugar === 'tunel');
      this.lugar = sitio.lugar;
    }
    if (l.juntaCadaM !== null) {
      const junta = (s: number) => Math.floor((s - sitio.desdeM) / l.juntaCadaM!);
      if (junta(this.s) !== junta(antes)) this.llantas.junta();
    }
    if (this.franjas.length) {
      for (let i = 0; i < this.franjas.length; i++) this.franjas[i]! -= dt;
      if (this.franjas[0]! <= 0) {
        this.franjas.shift();
        this.llantas.junta(PINTURA);
      }
    }
    const carro = carroEn(this.s, this.x);
    const oreja = orejaDe(m.camara, carro);
    const d = directo(m.camara, carro, oreja, this.v);
    // Las cámaras que van con el carro no esperan el sonido directo: lo que cuenta es cuánto más tarda cada rebote.
    const base = m.camara === 'orilla' ? 0 : d.recorreM;
    const muestras = fs / SONIDO_MS;
    // A 150 m/s de acercamiento ya no es un carro: es que la oreja cambió de sitio.
    const salto = 150 * dt * muestras;
    const calla = Math.min(1, dt * 90);
    const gira = Math.min(1, dt * 60);
    const { todo, eco } = OYE[m.camara];
    const [recto, ...ecos] = this.viajes;
    recto.apunta((d.recorreM - base) * muestras, d.fuerza * todo, salto, calla, n);
    recto.lado(d.lado * ABRE, gira);
    rebotes(m.camara, carro, oreja, l, this.v).forEach((r: Llegada | null, i) => {
      const v = ecos[i]!;
      if (!r) return v.apunta(v.d, 0, salto, calla, n);
      const viga = l.vigaCadaM === null ? 1 : frenteAViga(this.s - sitio.desdeM, l.vigaCadaM);
      v.apunta((r.recorreM - base) * muestras, r.fuerza * todo * viga * m.lugar * eco, salto, calla, n);
      v.lado(r.lado * (m.camara === 'orilla' ? ABRE : 1), gira);
    });
    this.ponerSala(sitio.lugar, sitio.largoM, l.brilloHz);
    const dentro = Math.min(1, Math.max(0, sitio.dentroM / BOCA_M));
    const k = Math.min(1, dt * 8);
    this.envia += (this.fuerzaEco * dentro - this.envia) * k;
    this.suelta += (m.lugar * eco - this.suelta) * k;
    this.motor += (m.motor - this.motor) * k;
    this.rueda += (m.llantas * OYE[m.camara].llantas - this.rueda) * k;
    const sentado = m.camara === 'orilla' ? 0 : m.camara === 'motor' ? 0.5 : 1;
    this.cierra += ((m.camara === 'cabina' ? 1 : 0) - this.cierra) * k;
    this.sopla += ((m.viento ?? 0) * sentado - this.sopla) * k;
    this.cruje += ((m.carroceria ?? 0) * sentado - this.cruje) * k;
    this.pega = Math.max(this.cruje, m.muere ? 1 : 0);
    this.rebota += ((m.cabina ?? 0) * (m.camara === 'cabina' ? 1 : m.camara === 'atras' ? ABIERTA : 0) - this.rebota) * k;
    this.parejo = this.cuarto.parejo(this.rebota);
    // El aire se come los agudos de lo que viene de lejos.
    this.claro = porTramo(Math.min(OYE[m.camara].claroHz, 700000 / Math.max(1, d.recorreM)), fs);
  }

  /** Fuera de un lugar con eco se queda la última sala: su cola termina de apagarse atrás. */
  private ponerSala(k: ClaveLugar, largoM: number, brilloHz: number): void {
    const cual = `${k} ${largoM}`;
    if (cual === this.sala) return;
    this.sala = cual;
    const e = ecoDe(LUGARES_CAMINO[k], largoM);
    this.fuerzaEco = e.fuerza;
    if (e.segundos > 0) this.eco.fijar(e.segundos, brilloHz);
  }

  private tramo(izq: Float32Array, der: Float32Array, desde: number, hasta: number): void {
    const { llantas, a, b, viajes, sale, eco, apaga, viento, carroceria, vidrio, sitio, cuarto, golpes, aleja, pasa } = this;
    const lejos = this.meta.lejos ?? 0;
    const orilla = this.meta.camara === 'orilla';
    const kRueda = porTramo(this.meta.camara === 'cabina' ? 1600 : 16000, this.fs);
    const oye = (this.sopla > 1e-3 || this.cruje > 1e-3) && pasa.suena;
    for (let i = desde; i < hasta; i++) {
      llantas.paso();
      apaga.i += (llantas.izq * this.rueda - apaga.i) * kRueda;
      apaga.d += (llantas.der * this.rueda - apaga.d) * kRueda;
      sitio.paso(izq[i]! * this.motor, der[i]! * this.motor, llantas.grita * Math.min(1, this.rueda));
      const x = sitio.izq + apaga.i;
      const y = sitio.der + apaga.d;
      a.mete(x);
      b.mete(y);
      sale[0] = sale[1] = 0;
      // Lo que llega de lejos o rebota es un solo punto; el carro oído de cerca conserva sus dos lados.
      viajes[0].suma(a, b, orilla ? 1 : 0, orilla ? this.claro : 1, sale);
      for (let j = 1; j < 4; j++) viajes[j]!.suma(a, b, 1, Math.min(0.55, this.claro), sale);
      eco.paso(x * this.envia, y * this.envia);
      let oi = sale[0]! + eco.izq * this.suelta;
      let od = sale[1]! + eco.der * this.suelta;
      if (oye) {
        pasa.paso();
        oi += pasa.afuera[0]! * this.sopla;
        od += pasa.afuera[1]! * this.sopla;
      }
      if (this.cierra > 1e-3) {
        oi += (vidrio[0].paso(oi + SUSURRO) - oi) * this.cierra;
        od += (vidrio[1].paso(od + SUSURRO) - od) * this.cierra;
      }
      if (this.sopla > 1e-3) {
        viento.paso();
        oi += viento.izq * this.sopla;
        od += viento.der * this.sopla;
      }
      if (this.cruje > 1e-3) {
        carroceria.paso(0.5 * (x + y));
        oi += carroceria.izq * this.cruje;
        od += carroceria.der * this.cruje;
      }
      if (oye) {
        oi = pasa.tapados(oi + pasa.grava[0]! * this.cruje, 0) + pasa.presion * this.sopla;
        od = pasa.tapados(od + pasa.grava[1]! * this.cruje, 1) + pasa.presion * this.sopla;
      }
      if (this.rebota > 1e-3) {
        cuarto.paso(oi, od);
        oi = (oi + cuarto.izq * this.rebota) * this.parejo;
        od = (od + cuarto.der * this.rebota) * this.parejo;
      }
      golpes.paso();
      const calla = 1 - 0.7 * golpes.tapa * this.pega;
      aleja.paso(oi * calla + golpes.izq * this.pega, od * calla + golpes.der * this.pega, lejos);
      izq[i] = 0.8 * (aleja.izq + golpes.dentroIzq);
      der[i] = 0.8 * (aleja.der + golpes.dentroDer);
      this.tope.paso(izq, der, i);
    }
  }
}
