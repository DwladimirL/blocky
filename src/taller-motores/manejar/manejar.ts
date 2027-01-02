// Taller de motores (F21) · «Manejar»: el motor que se está armando, puesto en un carro y en una pista, visto por quien maneja. Se carga aparte, la primera vez que se pide. Aquí se juntan la
// física, los controles, el dibujo y lo que se escribe encima; no hay motor ni sonido propios: todo pasa por la `Casa`, que es la pantalla del taller.
import './manejar.css';
import { RatonManejar, hayRaton, type Toma } from '../../entrada/manejar-raton';
import { EntradaManejar, conectarMano, conectarNitro, conectarPedal, conectarVolante, type AccionManejar, type Medio } from '../../entrada/manejar';
import { Gatillos } from '../../entrada/manejar-gatillos';
import { MandoHid } from '../../entrada/manejar-hid';
import type { BotonMando } from '../../entrada/manejar-mando';
import type { ResultadoMotor } from '../calculo';
import type { ClaveMicrofono } from '../capas';
import type { EscenaMotor, Prestamo } from '../escena';
import { QUIETO_MS, type Marcha, type Suceso } from '../marcha';
import type { ConfigMotor } from '../modelo';
import type { LecturaMotor } from '../motor-vivo';
import type { GolpeSonido } from '../sintesis';
import type { SonidoMotor } from '../sonido';
import { AYUDAS, COLAS, COSTADO_M, CarroEnPista, LLANTAS, type ClaveAyuda, type ClaveCola, type ClaveLlanta } from './carro';
import { CUANTO_MUEVE, guardarManejar, leerManejar, type AjustesManejar, type Almacen } from './ajustes';
import { CARROS, carroDe, type Carro, type ClaveCarro } from './carros';
import { Realizador, type Encuadre } from './camaras';
import { Cuenta } from './cuenta';
import { Desmayo, mata, vaDerechoA } from './desmayo';
import { Avisos, Despeja, diceAgarre } from './despeja';
import { Fantasma, type EnFantasma } from './fantasma';
import { Cronometro, META_M, contra, enOrden, enReloj, guardarVuelta, leerVueltas, type Vuelta } from './cronometro';
import { GUIAS, conGuia, guiaVolante, type ClaveGuia } from './guia';
import { AgarreATiempo, subeConVueltas } from './mezcla';
import { franjas, orilla } from './orilla';
import type { EstadoCamino } from './sonido-camino';
import { PisaFranjas, Vecindad } from './pasa';
import { Grabadora, type CarroVisto, type Repeticion } from './repite';
import { Cortes } from './cortes';
import { Ritmo } from './ritmo';
import { UNIDADES, leida, type Unidad } from './unidades';
import { AL_MORIR, Vibra } from './vibra';
import { MANEJOS, ORDEN_MANEJOS, acomodar, siente, type ModoManejo } from './modos';
import { seOyeDesde } from './oye';
import { Pista } from './pista';
import { fuerzaChoque } from './vista/cabeza';
import { Dibujo, NIVELES, VUELTA_VOLANTE, nivelDe, type Lado, type Modo } from './vista/dibujo';
import { Mundo } from './vista/mundo';
import { cuadroAgujas, cuadroFijo, cuadroVivo, escalaDe, type Lectura } from './vista/relojes';

export interface CasaManejar {
  readonly raiz: HTMLElement;
  readonly m: Marcha;
  readonly sonido: SonidoMotor;
  readonly escena: EscenaMotor;
  readonly almacen: Almacen | null;
  c(): ConfigMotor;
  r(): ResultadoMotor;
  /** «Menos movimiento» del sistema. */
  calma(): boolean;
  volumen(v?: number): number;
  reparar(): void;
  /** Al entrar esconde lo del taller; al salir lo devuelve. */
  alCambiar(abierto: boolean): void;
  /** Cambió desde dónde se oye. */
  sonar(): void;
}

const MODOS: Record<Modo, string> = { completa: 'Completa', desnuda: 'Sin carrocería', motor: 'Motor' };
/** Cómo se llama cada vista, y a cuál pasa la V. */
const LADOS: Record<Lado, string> = { adentro: 'adentro', cofre: 'cofre', atras: 'detrás' };
const SIGUE: Record<Lado, Lado> = { adentro: 'cofre', cofre: 'atras', atras: 'adentro' };
/** Desde dónde se ve la repetición: las cámaras de la orilla se turnan solas, o una fija. */
type Desde = 'orilla' | 'atras' | 'adentro';
const DESDE: Record<Desde, string> = { orilla: 'de la pista', atras: 'detrás', adentro: 'adentro' };
const OTRO_DESDE: Record<Desde, Desde> = { orilla: 'atras', atras: 'adentro', adentro: 'orilla' };
/** Lo lento de la cámara lenta; y lo que se espera, al salir, antes de soltar el carro donde iba. */
const LENTA = 0.3;
const REANUDA_S = 1.8;
const ORDEN: readonly Modo[] = ['completa', 'desnuda', 'motor'];
/** Lo que tiene su propio control de volumen en los ajustes. */
/** Lo que se ajusta de un mando, y a qué le toca en la entrada. */
const DEL_MANDO = { palanca: 'palanca', gasMando: 'gas', frenoMando: 'freno' } as const;
type Ruidos = 'llantas' | 'viento' | 'carroceria' | 'cabina';
/** Dónde espera el carro al entrar: unos metros antes de la raya. */
const SALE_M = META_M - 32;
/** La ayuda de teclas se va sola a los tantos segundos de ir andando. */
const AYUDA_S = 9;
const esc = (s: string) => s.replace(/[&<>"']/g, (x) => `&#${x.charCodeAt(0)};`);
const teclas = (...k: string[]) => `<span class="mj-t">${k.map((x) => `<kbd>${x}</kbd>`).join('')}</span>`;
const medidor = (id: string, nombre: string, clase = '') => `<div class="mj-f"><span>${nombre}</span><b id="mj-${id}">0 %</b><div class="mj-m"><i class="${clase}" id="mj-${id}-v"></i></div></div>`;

/** Qué hace cada tecla, o cada botón del mando conectado. */
const AYUDA_TECLAS: readonly (readonly [string, string, string?])[] = [
  [teclas('W', '↑'), 'Acelerar'],
  [teclas('S', '↓'), 'Reducir con control'],
  [teclas('Espacio'), 'Frenar duro y de mano'],
  [teclas('A', 'D', '←', '→'), 'Volante'],
  [teclas('Ratón'), 'Volante; su rueda, la marcha', 'mj-solo-manual'],
  [teclas('Mayús'), 'Gas a fondo', 'mj-solo-manual'],
  [teclas('Q', 'E'), 'Bajar y subir marcha'],
  [teclas('Q'), 'Parado: reversa'],
  [teclas('F', 'N'), 'Nitro: mantén', 'mj-solo-nitro'],
  [teclas('M'), 'Modo de manejo'],
  [teclas('B'), 'Carrocería'],
  [teclas('R'), 'Volver a la pista'],
  [teclas('J'), 'Repetición'],
];
const AYUDA_MANDO: readonly (readonly [readonly BotonMando[], string, string?])[] = [
  [['gas'], 'Acelerar'],
  [['freno'], 'Frenar'],
  [['mano'], 'Freno de mano: mantén'],
  [['bajar', 'subir'], 'Bajar y subir marcha'],
  [['bajar'], 'Parado: reversa'],
  [['nitro'], 'Nitro: mantén', 'mj-solo-nitro'],
  [['vista'], 'Vista'],
  [['carroceria'], 'Carrocería'],
  [['volver'], 'Volver a la pista'],
  [['manejo'], 'Modo de manejo'],
  [['repite'], 'Repetición'],
  [['ajustes'], 'Ajustes'],
];

const HTML = `
<div class="mj-cab" id="mj-cab">
  <div><button class="mj-b" data-mj="salir">← Motor</button><div class="mj-v mj-quien" id="mj-quien"></div></div>
  <div class="mj-seg" role="group" aria-label="Qué se ve">${ORDEN.map((k) => `<button class="mj-b" data-mj="modo" data-k="${k}" aria-pressed="false">${MODOS[k]}</button>`).join('')}</div>
  <div><button class="mj-b" data-mj="vista"><span><span class="mj-largo">Vista: </span><span id="mj-lado"></span></span> <kbd class="mj-pc" id="mj-kv">V</kbd></button><button class="mj-b" data-mj="ajustes" aria-expanded="false" aria-controls="mj-ajustes">Ajustes</button></div>
</div>
<div class="mj-v mj-tiempo" id="mj-tiempo" role="group" aria-label="Cronómetro de la vuelta"><b id="mj-va">0:00,0</b><span id="mj-contra"></span><div class="mj-avisos" aria-hidden="true">${[['abs', 'ABS'], ['empuje', 'Empuje'], ['suelo', '']].map(([k, t]) => `<span class="mj-v" id="mj-av-${k}" hidden>${t}</span>`).join('')}</div></div>
<button class="mj-cuenta" id="mj-cuenta" data-mj="ya" aria-label="Saltar la cuenta y salir" hidden></button>
<div class="mj-v mj-dice" id="mj-dice" role="status" hidden><span></span><button class="mj-b" data-mj="volver" hidden></button></div>
<div class="mj-v mj-teclas mj-pc" id="mj-teclas"></div>
<p class="mj-lee" id="mj-lee"></p>
<div class="mj-v mj-tapado" id="mj-tapado" aria-hidden="true" hidden><b id="mj-tm"></b><span><b id="mj-tk"></b> <span id="mj-tu">km/h</span></span></div>
<canvas class="mj-mini" id="mj-mini" width="520" height="260" aria-hidden="true" hidden></canvas>
<div class="mj-v mj-pies mj-pc" id="mj-pies">${medidor('gas', 'Gas')}${medidor('freno', '<span id="mj-trabado">Freno</span>', 'r')}${medidor('agarre', 'Agarre')}<div class="mj-solo-nitro">${medidor('oxido', 'Nitro')}</div><div class="mj-f"><span>Modo de manejo</span><b id="mj-manejo"></b></div><div class="mj-f"><span>Control de empuje</span><b id="mj-empuje"></b></div></div>
<div class="mj-volante mj-to" id="mj-volante" role="slider" aria-label="Volante: desliza el dedo a los lados" aria-valuemin="-100" aria-valuemax="100" aria-valuenow="0"><svg viewBox="0 0 300 190" fill="none" aria-hidden="true"><path class="pista" d="M28 168A122 122 0 0 1 272 168"/><path class="orilla" d="M28 168A122 122 0 0 1 272 168"/><path class="arco" id="mj-arco"/><path class="medio" d="M150 34v24"/><g id="mj-perilla"><circle r="31"/><path d="M-13 0h26M-7-6l-7 6 7 6M7-6l7 6-7 6"/></g><text x="150" y="150" text-anchor="middle">Volante</text></svg></div>
<button class="mj-c mj-to" id="mj-baja" data-mj="bajar" aria-label="Bajar marcha">−<small>marcha</small></button><button class="mj-c mj-to" id="mj-sube" data-mj="subir" aria-label="Subir marcha">+<small>marcha</small></button>
<button class="mj-c mj-to mj-solo-nitro" id="mj-nitro" aria-label="Nitro: a fondo mientras lo aprietas"><i></i><span>Nitro</span><small id="mj-nitro-s"></small></button>
<button class="mj-c mj-to" id="mj-mano" aria-label="Freno de mano: mantenlo y gira para soltar la cola">Freno<br>de mano</button>
<div class="mj-pedales mj-to"><div class="mj-p fr" id="mj-pf" role="slider" aria-label="Freno" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i></i><b>0 %</b><span>Freno</span></div><div class="mj-p gas" id="mj-pg" role="slider" aria-label="Gas" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i></i><b>0 %</b><span>Gas</span></div></div>
<div class="mj-v mj-timon mj-pc mj-solo-manual"><p id="mj-toma" role="status"></p><span aria-hidden="true">Volante</span><div class="mj-eje" aria-hidden="true"><i id="mj-eje"></i></div><span aria-hidden="true">Fuerza</span><div class="mj-eje" aria-hidden="true"><i class="lleno" id="mj-pisa"></i></div></div>
<div class="mj-v mj-repite" id="mj-repite" role="group" aria-label="Repetición" hidden><b>Repetición</b><span id="mj-rt"></span><button class="mj-b" data-mj="toma"><span>Cámara: <span id="mj-rc"></span></span> <kbd class="mj-pc">V</kbd></button><button class="mj-b" data-mj="lenta" aria-pressed="false"><span>Cámara lenta</span> <kbd class="mj-pc">Q</kbd></button><button class="mj-b" data-mj="repite"><span>Volver a manejar</span> <kbd class="mj-pc">J</kbd></button></div>
<section class="mj-v mj-ajustes" id="mj-ajustes" aria-label="Ajustes de Manejar" hidden></section>
<p class="mj-moriste" id="mj-moriste" role="status"></p>
<div class="mj-carga" id="mj-carga" role="status"><div><p>Armando la pista… <b>0 %</b></p><div class="mj-m"><i></i></div></div></div>`;

/** El mundo cuesta unos segundos de armar: se hace una vez y se queda para la próxima. */
let hecho: { pista: Pista; mundo: Mundo } | null = null;

export class Manejar {
  abierto = false;
  private modo: Modo = 'completa';
  private lado: Lado = 'adentro';
  private carro: CarroEnPista | null = null;
  private dibujo: Dibujo | null = null;
  private prestamo: Prestamo | null = null;
  private readonly ajustes: AjustesManejar;
  private readonly entrada: EntradaManejar;
  private readonly raton: RatonManejar;
  private readonly caja = document.createElement('div');
  private readonly mide: ResizeObserver;
  /** Con los ajustes abiertos el carro espera. */
  pausa = false;
  /** Mientras se arma la pista, el motor sigue solo en su banco. */
  private cargando = false;
  /** Falta meter primera, en cuanto encienda. */
  private porSalir = false;
  /** Cómo cambiaba la caja en el banco: al salir vuelve igual. */
  private delBanco = true;
  private aceiteC = 70;
  private aguaC = 60;
  private andando = 0;
  private atorado = 0;
  private reloj: Cronometro | null = null;
  private aviso = 0;
  private readonly agarre = new AgarreATiempo();
  private readonly vibra = new Vibra();
  private readonly gatillos = new Gatillos();
  private readonly directo = new MandoHid();
  /** «Moriste»: por dónde va, lo que le toca sonar y si ya se pisaba algo antes de que saliera el título. */
  private readonly ido = new Desmayo();
  private suena: EstadoCamino['suena'] = null;
  private readonly cuenta = new Cuenta();
  /** Lo que se va grabando para la repetición; la que se está viendo, quién la filma y desde dónde; y lo que falta para seguir manejando al salir de ella. */
  private readonly graba = new Grabadora();
  private repite: Repeticion | null = null;
  private filma: Realizador | null = null;
  private desde: Desde = 'orilla';
  private reanuda = 0;
  /** Lo que sonó en este cuadro de la repetición. */
  sucedio: Suceso[] = [];
  private readonly despeja = new Despeja();
  private readonly avisos = new Avisos();
  /** Ya se le contó cómo traer los botones de vuelta. */
  private yaDijo = false;
  private fantasma: Fantasma | null = null;
  /** Lo que dice el último parcial, y cuánto le queda a la vista. */
  private parcial = { dice: '', gana: false, s: 0 };
  private pisaba = true;
  /** Lo que pasa entre un cuadro y otro, en promedio, y cuánto se lleva mirando. */
  private entre = 1 / 60;
  private segundos = 0;
  private readonly ritmo = new Ritmo();
  /** Los cortes, contados: cuándo empezó este cuadro y el anterior, y lo que trabajó la página en él. */
  private readonly cortes = new Cortes();
  private empezo = 0;
  private trabajo = 0;
  private vecindad: Vecindad | null = null;
  private pisa: PisaFranjas | null = null;
  private pinta = 0;
  private antes: Record<string, string> = {};
  private fija: HTMLCanvasElement | null = null;

  constructor(private readonly casa: CasaManejar) {
    this.ajustes = leerManejar(casa.almacen);
    this.caja.id = 'mj';
    this.caja.innerHTML = HTML;
    this.caja.addEventListener('click', (e) => {
      const b = (e.target as Element).closest<HTMLElement>('[data-mj]');
      if (b) this.toca(b.dataset.mj!, b.dataset.k);
      // Un clic en la pista, o el de «Seguir», le da el ratón al volante.
      if ((!b || b.dataset.mj === 'ajustes') && (e as PointerEvent).pointerType !== 'touch') void this.raton.pedir();
    });
    this.caja.addEventListener('input', (e) => this.ajusta(e.target as HTMLInputElement));
    this.entrada = new EntradaManejar((a) => this.accion(a), (m) => this.conMedio(m), window.matchMedia('(pointer: coarse)').matches ? 'dedos' : 'teclas', () => [this.directo.lee, ...(navigator.getGamepads?.() ?? [])]);
    this.raton = new RatonManejar(this.caja, this.entrada, (t) => this.conRaton(t));
    conectarPedal(this.$('#mj-pg'), this.entrada, 'gas');
    conectarPedal(this.$('#mj-pf'), this.entrada, 'freno');
    conectarVolante(this.$('#mj-volante'), this.entrada);
    conectarNitro(this.$('#mj-nitro'), this.entrada);
    conectarMano(this.$('#mj-mano'), this.entrada);
    // Un dedo en cualquier parte trae los controles de tocar.
    this.caja.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') this.conMedio('dedos');
      this.ido.salta();
    });
    // Quien busca algo en la pantalla la trae de vuelta; el ratón que lleva el volante, no.
    this.caja.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'touch' && this.manejo !== 'manual' && Math.abs(e.movementX) + Math.abs(e.movementY) > 2) this.despeja.llama();
    });
    this.caja.addEventListener('pointerdown', (e) => {
      if (!(e.target as Element).closest('.mj-to')) this.despeja.llama();
    });
    this.caja.addEventListener('focusin', () => this.despeja.llama(8));
    this.entrada.alTeclear = () => void this.ido.salta();
    // El mando se queda con lo último que se le dijo: al irse de la página, se sueltan.
    for (const q of ['pagehide', 'visibilitychange']) (q === 'pagehide' ? window : document).addEventListener(q, () => this.directo.aflojar());
    this.mide = new ResizeObserver(() => this.medir());
  }

  private $<T extends Element = HTMLElement>(s: string): T {
    return this.caja.querySelector<T>(s)!;
  }

  /** Desde dónde se oye el motor: cambia su tono. */
  get microfono(): ClaveMicrofono {
    return this.seOye.microfono;
  }

  /** El carro y el motor que se ven y se oyen: los de ahora, o los de hace un rato. */
  private get vistos(): { k: CarroVisto; m: LecturaMotor } {
    return this.repite ? { k: this.repite.carro, m: this.repite.motor } : { k: this.carro!, m: this.casa.m };
  }
  private get seOye(): ReturnType<typeof seOyeDesde> {
    if (!this.repite) return seOyeDesde(this.ajustes.ventanas, this.modo, this.lado);
    return this.desde === 'orilla' ? { camara: this.orilla ? 'orilla' : 'atras', microfono: 'escape' } : seOyeDesde(this.ajustes.ventanas, 'completa', this.desde);
  }
  /** ¿Filma la cámara que espera junto a la pista? */
  private orilla = false;

  // — Entrar y salir —
  async entrar(): Promise<void> {
    const { casa } = this;
    this.abierto = true;
    this.antes = {};
    casa.raiz.querySelector('.tm-vista')!.append(this.caja);
    this.$('#mj-carga').hidden = false;
    this.$('#mj-ajustes').hidden = true;
    this.$('[data-mj="ajustes"]').setAttribute('aria-expanded', 'false');
    this.pausa = false;
    this.cargando = true;
    this.empezo = 0;
    this.volver();
    this.delBanco = casa.m.automatica;
    casa.m.fijar(null);
    casa.m.terminarPrueba();
    casa.m.prueba = null;
    casa.m.gas = casa.m.freno = 0;
    casa.m.nitroso = false;
    casa.m.pedirMarcha(0);
    casa.alCambiar(true);
    this.conMedio(this.entrada.medio);
    // El que ya tiene permiso se toma solo: si la última vez quedó hablando de la otra manera, el navegador ni se entera de que está ahí.
    void this.directo.conectar(false);
    this.$('#mj-quien').textContent = casa.c().nombre;
    this.caja.classList.toggle('con-nitro', casa.c().nitrosoHp > 0);
    this.prestamo = casa.escena.prestar();
    const carga = (v: number) => {
      this.$('#mj-carga b').textContent = `${Math.round(v * 100)} %`;
      this.$('#mj-carga i').style.transform = `scaleX(${v})`;
    };
    carga(0);
    if (!hecho) {
      const pista = new Pista();
      const mundo = new Mundo(pista);
      await mundo.armar(this.prestamo.renderer, (v) => carga(v * 0.7));
      hecho = { pista, mundo };
    }
    await document.fonts?.load('600 20px "Barlow Semi Condensed"').catch(() => []);
    carga(0.74);
    await new Promise((ya) => setTimeout(ya, 0));
    if (!this.abierto) return;
    const c = casa.c();
    const { m } = casa;
    if (m.estado === 'roto' || m.trenRoto) casa.reparar();
    const escala = escalaDe(c, casa.r(), this.ajustes.unidad);
    this.carro = new CarroEnPista(m, hecho.pista, c);
    this.vecindad = new Vecindad(orilla(hecho.pista), hecho.pista.largoM);
    this.pisa = new PisaFranjas(franjas(hecho.pista), hecho.pista.largoM);
    this.dibujo = new Dibujo(this.prestamo, hecho.mundo, hecho.pista, escala, c.radioRuedaM);
    this.fija = cuadroFijo(260, escala);
    hecho.mundo.senales?.enUnidad(escala.unidad);
    this.reloj = new Cronometro(hecho.pista.largoM, leerVueltas(casa.almacen).get(c.nombre) ?? null);
    this.aplicar();
    this.aLaSalida();
    this.ver('completa');
    this.medir();
    this.mide.observe(this.caja);
    // Todo lo que puede salir en la vuelta se dibuja una vez mientras carga: así nada se prepara a media recta y no hay tirón.
    const { dibujo } = this;
    await dibujo.ensayar((v) => carga(0.76 + 0.2 * v), () => this.abierto && this.dibujo === dibujo);
    if (!this.abierto || this.dibujo !== dibujo) return;
    this.escogerNivel();
    carga(1);
    this.$('#mj-carga').hidden = true;
    this.entrada.conectar();
    this.cargando = false;
    this.aplicar();
    this.andando = 0;
    this.$('#mj-teclas').hidden = false;
    this.despeja.llama(AYUDA_S);
    casa.sonar();
    if (m.estado === 'apagado') m.encender();
    if (!casa.r().enciende) this.decir('Este motor no enciende: vuelve al taller y mira sus avisos.');
  }

  salir(): void {
    if (!this.abierto) return;
    const { casa, carro } = this;
    const { m } = casa;
    this.abierto = false;
    this.volver();
    this.raton.usar(false);
    this.entrada.soltar();
    this.directo.aflojar();
    this.mide.disconnect();
    if (carro) {
      m.cambiando = 0;
      m.pedirMarcha(0);
      m.atras = m.nitroso = false;
      m.gas = m.freno = 0;
      m.enCamino = false;
      m.tren.pisa = null;
      m.tren.jalaN = 0;
      m.tren.rinde = 1;
      m.velMs = 0;
      m.automatica = this.delBanco;
    }
    this.carro = null;
    if (this.pausa) casa.sonido.dormir(false);
    casa.sonido.manejar(null);
    this.dibujo?.soltar();
    this.dibujo = null;
    casa.escena.devolver();
    this.caja.remove();
    casa.alCambiar(false);
    casa.sonar();
  }

  private poner(sM: number): void {
    const { m } = this.casa;
    this.carro!.poner(sM);
    this.carro!.raspa = 0;
    if (sM === SALE_M) this.reloj!.poner(sM);
    this.dibujo?.saltar();
    this.cuenta.quita();
    m.cambiando = 0;
    m.pedirMarcha(0);
    this.porSalir = true;
    this.atorado = 0;
  }

  /** Unos metros antes de la raya, y a contar. */
  private aLaSalida(): void {
    this.poner(SALE_M);
    if (this.ajustes.cuenta) this.cuenta.empieza();
  }

  // — Lo que se elige —
  /** El carro en que va este motor: el escogido, o el que le toca. */
  private get suCarro(): Carro {
    const { carro } = this.ajustes;
    return CARROS[carro === 'suyo' ? carroDe(this.casa.c()) : carro];
  }
  private aplicar(): void {
    const { ajustes: a, casa, carro } = this;
    if (!carro) return;
    carro.ayuda = a.ayuda;
    carro.cola = a.cola;
    const { manejo } = this;
    this.entrada.modo = manejo;
    this.entrada.raton = a.raton;
    this.entrada.sensible = { palanca: a.palanca, gas: a.gasMando, freno: a.frenoMando };
    this.caja.classList.toggle('manual', manejo === 'manual');
    this.raton.usar(manejo === 'manual' && !this.pausa && !this.cargando);
    carro.ponerCarro(this.suCarro);
    carro.agarre = a.llanta === 'suya' ? casa.c().agarre : LLANTAS[a.llanta].agarre;
    casa.m.automatica = a.automatica;
    if (this.dibujo && this.dibujo.escala.unidad !== a.unidad) {
      const escala = escalaDe(casa.c(), casa.r(), a.unidad);
      this.dibujo.conEscala(escala);
      this.fija = cuadroFijo(260, escala);
      this.antes = {};
    }
    this.$('#mj-tu').textContent = UNIDADES[a.unidad].nombre;
    this.$('#mj-empuje').textContent = AYUDAS[a.ayuda].nombre;
    this.$('#mj-manejo').textContent = MANEJOS[manejo].nombre;
  }
  /** El modo guardado, si este aparato puede con él. */
  private get manejo(): ModoManejo {
    return this.ajustes.manejo === 'manual' && !hayRaton() ? 'piloto' : this.ajustes.manejo;
  }
  private conRaton(t: Toma): void {
    this.$('#mj-toma').textContent = t === 'tomado' ? 'Esc suelta el ratón' : t === 'suelto' ? 'Gira según dónde esté el ratón' : this.raton.tuvo ? 'Ratón suelto: haz clic en la pista' : 'Haz clic en la pista para girar';
  }

  private ver(modo: Modo, lado = this.lado): void {
    this.modo = modo;
    this.lado = lado;
    for (const b of this.caja.querySelectorAll<HTMLElement>('[data-mj="modo"]')) b.setAttribute('aria-pressed', String(b.dataset.k === modo));
    this.$('#mj-lado').textContent = LADOS[lado];
    this.$('#mj-mini').hidden = !this.conMini;
    this.casa.sonar();
  }
  /** Sin el tablero a la vista, los relojes van en un recuadro. */
  private get conMini(): boolean {
    return this.modo === 'motor' || (this.modo === 'completa' && this.lado !== 'adentro');
  }

  private conMedio(m: Medio): void {
    this.caja.classList.toggle('dedos', m === 'dedos');
    if (m !== this.entrada.medio) this.entrada.medio = m;
    const mando = m === 'mando';
    const filas = mando ? [[teclas('Palanca izquierda'), 'Volante'] as const, ...AYUDA_MANDO.map(([b, d, solo]) => [teclas(...b.map((x) => this.entrada.boton(x))), d, solo] as const)] : AYUDA_TECLAS;
    this.$('#mj-teclas').innerHTML = `${filas.map(([k, d, solo = '']) => `<div class="${solo}">${k}<span>${d}</span></div>`).join('')}<p>Se esconde sola. <kbd>${mando ? this.entrada.boton('ayuda') : 'H'}</kbd> la trae.</p>`;
    this.$('#mj-kv').textContent = mando ? this.entrada.boton('vista') : 'V';
    if (mando) void this.directo.conectar(false);
    // Al tomar el mando, que se vea qué hace cada botón.
    if (mando && !this.cargando) {
      this.$('#mj-teclas').hidden = false;
      this.andando = 0;
    }
  }

  private toca(que: string, k?: string): void {
    if (que === 'salir') this.salir();
    else if (que === 'modo') this.ver(k as Modo);
    else if (que === 'reparar') this.reparar();
    else if (que === 'otra') {
      this.abrirAjustes(false);
      this.aLaSalida();
    } else if (que === 'ya') this.cuenta.quita();
    else if (que === 'toma') this.accion('vista');
    else if (que === 'lenta') this.accion('bajar');
    else this.accion(que as AccionManejar);
  }

  // — La repetición: el carro se queda donde va, y se vuelve a ver lo que hizo —
  private repetir(): void {
    const { carro } = this;
    if (!carro || this.cargando || !this.ido.maneja) return;
    const r = this.graba.repetir(carro, carro.pista);
    if (!r) return this.decir('Todavía no hay nada que repetir: maneja unos segundos.');
    if (this.pausa) this.abrirAjustes(false);
    this.decir('');
    this.repite = r;
    this.reanuda = 0;
    this.filma ??= new Realizador(carro.pista, orilla(carro.pista));
    this.filma.empieza();
    this.encuadre = null;
    this.entrada.calmar();
    this.directo.aflojar();
    this.raton.usar(false);
    this.caja.classList.add('repite');
    this.$('#mj-repite').hidden = false;
    this.pintarRepeticion();
    this.dibujo!.saltar();
    this.$('#mj-mini').hidden = true;
    this.casa.sonar();
  }
  private enRepeticion(a: AccionManejar): void {
    const r = this.repite!;
    if (a === 'repite' || a === 'ajustes' || a === 'volver') return this.dejarDeRepetir();
    if (a === 'vista' || a === 'carroceria') {
      this.desde = OTRO_DESDE[this.desde];
      this.filma!.empieza();
      this.dibujo!.saltar();
      this.casa.sonar();
    } else if (a === 'bajar' || a === 'subir') r.ritmo = a === 'subir' || r.ritmo < 1 ? 1 : LENTA;
    this.pintarRepeticion();
  }
  private dejarDeRepetir(): void {
    if (!this.repite) return;
    const quieto = this.casa.m.velMs < QUIETO_MS;
    this.repite = null;
    this.encuadre = null;
    this.orilla = false;
    this.sucedio = [];
    this.caja.classList.remove('repite');
    this.$('#mj-repite').hidden = true;
    // Iba corriendo: un respiro para volver a tomar el volante.
    this.reanuda = quieto || this.cuenta.espera ? 0 : REANUDA_S;
    this.entrada.calmar();
    this.raton.usar(this.manejo === 'manual');
    this.dibujo!.saltar();
    this.ver(this.modo);
  }
  private pintarRepeticion(): void {
    const r = this.repite!;
    this.$('#mj-rc').textContent = DESDE[this.desde];
    this.$('[data-mj="lenta"]').setAttribute('aria-pressed', String(r.ritmo < 1));
  }
  private encuadre: Encuadre | null = null;
  /** El motor que se oye mientras se ve la repetición; `null` si no se está viendo. */
  get repitiendo(): LecturaMotor | null {
    return this.repite?.motor ?? null;
  }

  private accion(a: AccionManejar): void {
    const { casa, carro } = this;
    const { m } = casa;
    // Desmayado, cualquier botón solo sirve para despertar.
    if (!this.ido.maneja) return void this.ido.salta();
    if (this.repite) return this.enRepeticion(a);
    if (a === 'repite') return this.repetir();
    if (a === 'ajustes') return this.abrirAjustes(!this.pausa);
    if (!carro || this.pausa || this.reanuda > 0) return;
    if (a === 'subir' || a === 'bajar') {
      // Meter un cambio en plena cuenta es salir ya.
      if (this.cuenta.espera) {
        this.cuenta.quita();
        if (a === 'subir') return;
      }
      // De primera para abajo, o de reversa para arriba: la caja no lo deja hasta que el carro se para.
      const voltea = a === 'bajar' ? m.haciaMarcha === 1 || m.haciaMarcha === 0 : m.haciaMarcha < 0;
      if (voltea) {
        if (m.estado !== 'encendido') return;
        this.porSalir = false;
        if (m.pedirMarcha(a === 'bajar' ? -1 : 1)) {
          this.dibujo!.cabina.cambio(a === 'subir');
          this.decir(a === 'bajar' ? 'Reversa: el gas te lleva hacia atrás. Con + vuelves a primera.' : '');
        } else if (m.velMs > QUIETO_MS) this.decir(a === 'bajar' ? 'Para primero: la reversa entra con el carro quieto.' : 'Para primero, y luego mete primera.');
        return;
      }
      if (m.haciaMarcha < 0) return;
      if (m.automatica) {
        m.automatica = this.ajustes.automatica = false;
        this.guardar();
        this.decir('Ahora los cambios los metes tú. En «Ajustes» vuelven a ser automáticos.');
      }
      if (a === 'subir' ? m.subir() : m.marcha > 1 && m.bajar()) this.dibujo!.cabina.cambio(a === 'subir');
      else if (a === 'bajar' && m.marcha > 1) this.decir('Esa marcha pasaría el motor de vueltas.');
    } else if (a === 'carroceria') this.ver(ORDEN[(ORDEN.indexOf(this.modo) + 1) % ORDEN.length]!);
    else if (a === 'vista') this.ver('completa', this.modo === 'completa' ? SIGUE[this.lado] : 'adentro');
    else if (a === 'ayuda') {
      const t = this.$('#mj-teclas');
      // Si ya se había escondido con lo demás, la tecla la trae; no la quita.
      t.hidden = !t.hidden && !this.despeja.solo;
      this.andando = t.hidden ? 1e9 : 0;
      this.despeja.llama(t.hidden ? undefined : AYUDA_S);
    } else if (a === 'volver') {
      if (m.estado === 'roto' || m.trenRoto) this.reparar();
      else this.poner(carro.sM);
      this.decir('');
    } else if (a === 'manejo') {
      const van = ORDEN_MANEJOS.filter((x) => x !== 'manual' || hayRaton());
      const k = (this.ajustes.manejo = van[(van.indexOf(this.manejo) + 1) % van.length]!);
      this.guardar();
      this.aplicar();
      this.decir(`${MANEJOS[k].nombre}. ${MANEJOS[k].nota}`, '', 'volver', 5);
    } else if (a === 'encender') {
      if (m.estado === 'apagado') {
        m.pedirMarcha(0);
        m.encender();
        this.porSalir = true;
      } else m.apagar();
    }
  }

  // — «Moriste» —
  private devuelto = false;
  private morir(): void {
    if (!this.ido.empieza()) return;
    this.devuelto = false;
    this.caja.classList.add('ido');
    this.decir('');
    this.atorado = 0;
  }
  /** Lo que toca de la secuencia en este cuadro. */
  private desmayar(dt: number): void {
    const { entrada: e, ido } = this;
    for (const s of ido.avanzar(dt)) {
      if (s === 'hueso') this.suena = s;
      else if (s === 'coloca') {
        this.levantar();
        this.devuelto = true;
      }
      else if (s === 'titulo') {
        this.suena = s;
        this.$('#mj-moriste').textContent = 'moriste';
        this.caja.classList.add('murio');
      } else if (s === 'despierta') {
        this.$('#mj-moriste').textContent = '';
        this.caja.classList.remove('murio');
      } else if (s === 'maneja') {
        this.caja.classList.remove('ido');
        this.decir('¿Cómo estuvo?', 'Ver la repetición', 'repite', 7);
      }
    }
    // Los pedales y la palanca también despiertan, si se aprietan con el título ya puesto: lo que venía pisado no cuenta.
    const pisa = e.gas > 0.3 || e.freno > 0.3 || e.nitro || Math.abs(e.volante) > 0.6;
    if (ido.titulo && pisa && !this.pisaba) ido.salta();
    this.pisaba = pisa || !ido.titulo;
  }
  /** En lo negro, el carro queda en la pista, derecho, parado, encendido y en primera. */
  private levantar(): void {
    const { m } = this.casa;
    if (m.estado === 'roto' || m.trenRoto) return this.reparar();
    this.poner(this.carro!.sM);
    if (m.estado === 'apagado') m.encender();
  }
  private volver(): void {
    this.ido.termina();
    this.suena = null;
    this.$('#mj-moriste').textContent = '';
    this.caja.classList.remove('ido', 'murio');
  }

  private reparar(): void {
    this.casa.reparar();
    this.poner(this.carro!.sM);
    this.casa.m.encender();
    this.decir('');
  }

  // — Ajustes: mientras están abiertos, todo se para —
  private abrirAjustes(si: boolean): void {
    if (!this.carro) return;
    this.pausa = si;
    const p = this.$('#mj-ajustes');
    p.hidden = !si;
    this.$('[data-mj="ajustes"]').setAttribute('aria-expanded', String(si));
    this.entrada.calmar();
    this.directo.aflojar();
    this.raton.usar(!si && this.manejo === 'manual');
    this.casa.sonido.dormir(si);
    if (si) {
      p.innerHTML = this.htmlAjustes();
      p.querySelector<HTMLElement>('[data-mj="ajustes"]')!.focus({ preventScroll: true });
    } else this.$('[data-mj="ajustes"]').blur();
  }

  private htmlAjustes(): string {
    const a = { ...this.ajustes, manejo: this.manejo, vibra: this.puesto('vibra'), gatillos: this.puesto('gatillos') };
    const grupo = (clave: keyof AjustesManejar, titulo: string, nota: string, l: readonly (readonly [string, string])[], no = '') =>
      `<fieldset><legend>${titulo}</legend><div class="mj-op">${l.map(([v, t]) => `<label><input type="radio" name="mj-${clave}" value="${v}" ${String(a[clave]) === v ? 'checked' : ''}${v === no ? ' disabled' : ''}><span>${t}</span></label>`).join('')}</div><p data-nota="${clave}">${nota}</p></fieldset>`;
    const desliza = (id: 'volumen' | 'raton' | keyof typeof DEL_MANDO | Ruidos | 'enfoque', titulo: string, v: number, nota: string, de = 0, a = 200) => `<fieldset${id === 'raton' ? ' class="mj-solo-manual"' : ''}><legend>${titulo}</legend><div class="mj-de"><input type="range" name="mj-${id}" min="${de}" max="${a}" step="5" value="${Math.round(v * 100)}" aria-label="${titulo}"><output>${Math.round(v * 100)} %</output></div>${id in DEL_MANDO ? `<div class="mj-viva" data-viva="${id}" aria-hidden="true"><i></i><b></b></div>` : ''}<p>${nota}</p></fieldset>`;
    const hayMando = this.entrada.tiembla !== null;
    return `<header><h2>Ajustes</h2><button class="mj-b" data-mj="ajustes">Seguir</button></header>
      ${grupo('manejo', 'Modo de manejo', this.nota('manejo'), ORDEN_MANEJOS.map((k) => [k, MANEJOS[k].nombre] as const), hayRaton() ? '' : 'manual')}
      ${desliza('raton', 'Cuánto gira el ratón', a.raton, 'Más alto: con menos mano gira todo. 100 % es lo normal.', 25, 300)}
      ${hayMando ? `${desliza('palanca', 'Sensibilidad de la palanca', a.palanca, 'Más baja: gira menos al principio y hay que empujar más. A fondo siempre gira todo. En la barra, arriba va lo que empujas y abajo lo que le llega al carro.', 25)}
      ${desliza('gasMando', 'Sensibilidad del gas', a.gasMando, 'Más baja: más recorrido del gatillo para lo mismo. A fondo siempre es a fondo.', 25)}
      ${desliza('frenoMando', 'Sensibilidad del freno', a.frenoMando, 'Igual, para el gatillo del freno.', 25)}` : ''}
      ${grupo('llanta', 'Llantas', this.nota('llanta'), [['suya', 'La suya'], ...(Object.keys(LLANTAS) as ClaveLlanta[]).map((k) => [k, LLANTAS[k].nombre] as const)])}
      ${grupo('carro', 'Carro', this.nota('carro'), [['suyo', 'El suyo'], ...(Object.keys(CARROS) as ClaveCarro[]).map((k) => [k, CARROS[k].nombre] as const)])}
      ${grupo('ayuda', 'Control de empuje', this.nota('ayuda'), (Object.keys(AYUDAS) as ClaveAyuda[]).map((k) => [k, AYUDAS[k].nombre] as const))}
      ${grupo('cola', 'Cola', this.nota('cola'), (Object.keys(COLAS) as ClaveCola[]).map((k) => [k, COLAS[k].nombre] as const))}
      ${grupo('guia', 'Ayuda del volante', this.nota('guia'), (Object.keys(GUIAS) as ClaveGuia[]).map((k) => [k, GUIAS[k].nombre] as const))}
      ${grupo('franjas', 'Franjas antes de las curvas', this.nota('franjas'), [['true', 'Sí'], ['false', 'No']])}
      ${grupo('unidad', 'Velocidad en', this.nota('unidad'), (Object.keys(UNIDADES) as Unidad[]).map((k) => [k, UNIDADES[k].nombre] as const))}
      ${grupo('automatica', 'Cambios', this.nota('automatica'), [['true', 'Automáticos'], ['false', 'Los metes tú']])}
      ${hayMando ? grupo('vibra', 'Vibración del mando', this.nota('vibra'), [['true', 'Sí'], ['false', 'No']], this.tiemblaPor === 'nada' ? 'true' : '') : ''}
      ${this.entrada.gatillosDuros ? grupo('gatillos', 'Gatillos con resistencia', this.nota('gatillos'), [['true', 'Sí'], ['false', 'No']], this.directo.estado === 'no-hay' || this.directo.estado === 'bloqueado' ? 'true' : '') : ''}
      ${grupo('ventanas', 'Ventanas', this.nota('ventanas'), [['abajo', 'Abajo'], ['arriba', 'Arriba']])}
      ${desliza('volumen', 'Volumen', this.casa.volumen(), 'El de todo.', 0, 100)}
      ${desliza('llantas', 'Ruido de las llantas', a.llantas, 'Lo que ruedan, crujen y chillan, contra el motor. 100 % es lo normal.')}
      ${desliza('viento', 'Ruido del viento', a.viento, 'Crece con la velocidad. Con las ventanas abajo entra de lleno; arriba, queda un soplo. 0 % lo apaga.')}
      ${desliza('carroceria', 'Ruido de la carrocería', a.carroceria, 'Retumbos del piso, crujidos en los golpes, los frenos, el empujón de cada cambio y el vidrio que vibra. 0 % lo apaga.')}
      ${desliza('cabina', 'Rebote de la cabina', a.cabina, 'Lo que el sonido rebota en los vidrios y el techo. Con las ventanas abajo, más de la mitad se sale. 0 % lo apaga.')}
      ${grupo('movimiento', 'Movimiento de la cabeza', this.nota('movimiento'), [['todo', 'Normal'], ['poco', 'Poco'], ['nada', 'Quieta']])}
      ${grupo('moriste', 'Choque muy fuerte', this.nota('moriste'), [['true', '«Moriste»'], ['false', 'Solo la sacudida']])}
      ${grupo('fantasma', 'Vuelta fantasma', this.nota('fantasma'), [['true', 'Sí'], ['false', 'No']])}
      ${grupo('colgante', 'Colgante del espejo', this.nota('colgante'), [['true', 'Sí'], ['false', 'No']])}
      ${grupo('cuenta', 'Cuenta regresiva', this.nota('cuenta'), [['true', 'Sí'], ['false', 'No']])}
      ${desliza('enfoque', 'Enfoque de la vista', a.enfoque, 'Nítido y quieto donde miras; hacia las orillas se pierde detalle y se nota más lo que tiembla el carro. Crece con la velocidad. 0 % deja todo nítido.')}
      ${grupo('calidad', 'Calidad del dibujo', this.nota('calidad'), [['auto', 'Automática'], ['alta', 'Alta'], ['media', 'Media'], ['baja', 'Baja']])}
      ${this.htmlVueltas()}
      <div class="mj-pie"><button class="mj-b" data-mj="repite"${this.graba.duraS < 2 ? ' disabled' : ''}>Ver la repetición</button><button class="mj-b" data-mj="otra">Empezar en la recta</button><button class="mj-b" data-mj="salir">Volver al motor</button></div>`;
  }

  /** Los motores, del más rápido al más lento. */
  private htmlVueltas(): string {
    const suyo = this.casa.c().nombre;
    const l = enOrden(leerVueltas(this.casa.almacen));
    const van = l.map(([n, m], i) => ({ n, m, i })).filter(({ n, i }) => i < 5 || n === suyo);
    return `<fieldset><legend>Mejores vueltas</legend>${van.length ? `<ol class="mj-vueltas">${van.map(({ n, m, i }) => `<li value="${i + 1}"${n === suyo ? ' class="suyo"' : ''}><span>${esc(n)}</span><b>${enReloj(m.s)}</b></li>`).join('')}</ol>` : ''}<p>${van.length ? 'Una por motor, guardadas en este navegador.' : 'Todavía ninguna: el tiempo corre de raya a raya, bajo el marco de cuadros.'}</p></fieldset>`;
  }

  private nota(k: keyof AjustesManejar): string {
    const a = this.ajustes;
    const g = (x: number) => `${x.toFixed(2).replace('.', ',')} g`;
    if (k === 'manejo')
      return MANEJOS[this.manejo].nota + { teclas: '', dedos: ' Con los dedos todos se sienten igual: ahí ya pides de a poco.', mando: ' Con el mando, «Directo» deja la palanca casi como viene; los otros dos la afinan para que la curva jale lo que empujas, a cualquier velocidad.' }[this.entrada.medio] + (hayRaton() ? '' : ' «Manual» no se puede aquí: pide un ratón, y este aparato no se lo presta a la página.');
    if (k === 'llanta') return a.llanta === 'suya' ? `La que lleva este motor en «Ruedas»: agarra hasta ${g(this.casa.c().agarre)}.` : `${LLANTAS[a.llanta].nota} Agarra hasta ${g(LLANTAS[a.llanta].agarre)}.`;
    if (k === 'carro') return a.carro === 'suyo' ? `${this.suCarro.nombre}. ${this.suCarro.nota}` : CARROS[a.carro].nota;
    if (k === 'ayuda') return AYUDAS[a.ayuda].nota;
    if (k === 'cola') return COLAS[a.cola].nota;
    if (k === 'guia') return GUIAS[a.guia].nota;
    if (k === 'franjas') return a.franjas ? 'A buen paso se cruzan parejas. Si se amontonan y se ponen ámbar o rojas, vienes muy rápido para esa curva.' : 'El asfalto, sin franjas. Quedan los letreros de la orilla.';
    if (k === 'unidad') return 'En los relojes y en los letreros de velocidad aconsejada. Las distancias siguen en metros.';
    if (k === 'automatica') return a.automatica ? 'La caja cambia sola.' : this.entrada.medio === 'mando' ? `Con ${this.entrada.boton('bajar')} y ${this.entrada.boton('subir')}.` : 'Con Q y E, o los botones − y +.';
    if (k === 'ventanas') return a.ventanas === 'abajo' ? 'Entra entero el sonido del escape.' : 'Los vidrios se comen los agudos: suena más grave y encerrado.';
    const { estado } = this.directo;
    const pide = estado === 'puesto' ? '' : ' Con «Sí», el navegador te pide escoger tu mando de una lista.';
    const dentro = 'Esta página va dentro de otra que no la deja hablarle a este mando. Abriendo el juego en su propia dirección, con Chrome o Edge en una computadora, sí se puede.';
    if (k === 'vibra') {
      const por = this.tiemblaPor;
      if (por === 'nada') return estado === 'bloqueado' && this.entrada.gatillosDuros ? dentro : 'Este navegador no hace temblar este mando: en iPad y en Firefox no se puede. En una computadora, con Chrome o Edge, sí.';
      return `Golpes, piano y cambios por un lado; por el otro, un cosquilleo que avisa antes de que la llanta se suelte.${por === 'directo' ? pide : ''}`;
    }
    if (k === 'gatillos') {
      if (estado === 'no-hay') return 'Este navegador no sabe hablarles: pide Chrome o Edge, en una computadora.';
      if (estado === 'bloqueado') return dentro;
      return `El del freno se pone duro al pisarlo y pulsa con el antibloqueo; el del gas tiembla si las llantas resbalan.${pide}`;
    }
    if (k === 'moriste') return a.moriste ? 'De frente o durísimo te desmayas, y despiertas en la pista. El carro no se daña y el tiempo de la vuelta sigue corriendo.' : 'La baranda solo te para, por fuerte que pegues.';
    if (k === 'fantasma') return a.fantasma ? 'El carro de tu mejor vuelta con este motor corre contigo, transparente. Sale desde la segunda vuelta.' : 'Corres solo; el tiempo contra tu mejor vuelta sigue arriba.';
    if (k === 'colgante') return a.colgante ? 'Un pistón chico que se mece con lo que jala el carro: se ven las g sin leerlas.' : 'El espejo, solo.';
    if (k === 'cuenta') return a.cuenta ? 'Antes de salir: tres, dos, uno. El motor se puede acelerar en neutral. Con R, o tocando el número, sales ya.' : 'Sales en cuanto enciende.';
    if (k === 'movimiento') return a.movimiento === 'nada' ? 'Para quien se marea: ni se mece ni corre la imagen con la velocidad.' : 'Se va para atrás al acelerar y hacia afuera en la curva.';
    const va = this.segundos > 2 ? ` Venía a ${Math.round(1 / this.entre)} cuadros por segundo.` : '';
    return (a.calidad === 'auto' ? `Si la máquina no alcanza, primero dibuja el camino con menos puntos y luego baja de escalón; cuando vuelve a alcanzar, sube sola. Ahora: escalón ${this.dibujo!.nivel + 1} de ${NIVELES.length}, donde 1 es el más alto, con ${Math.round(100 * this.ritmo.parte)} % de los puntos por lado.` : 'Fija: si va a tirones, baja un escalón.') + va + this.cortes.dice();
  }

  private ajusta(i: HTMLInputElement): void {
    const a = this.ajustes;
    const k = i.name.slice(3);
    if (i.type === 'range') {
      const v = Number(i.value) / 100;
      if (k === 'volumen') this.casa.volumen(v);
      else a[k as Ruidos | 'raton' | 'enfoque' | keyof typeof DEL_MANDO] = v;
      i.nextElementSibling!.textContent = `${i.value} %`;
    } else Object.assign(a, { [k]: k === 'automatica' || k === 'franjas' || k === 'moriste' || k === 'fantasma' || k === 'cuenta' || k === 'colgante' || k === 'vibra' || k === 'gatillos' ? i.value === 'true' : i.value });
    if (k === 'calidad') this.escogerNivel();
    if (k === 'manejo') this.decir('');
    if (k === 'vibra' || k === 'gatillos') void this.conMando(k);
    this.guardar();
    this.aplicar();
    if (k === 'ventanas') this.casa.sonar();
    const n = this.caja.querySelector(`[data-nota="${k}"]`);
    if (n) n.textContent = this.nota(k as keyof AjustesManejar);
  }

  /** Por dónde vibra el mando: el de los gatillos duros, solo hablándole directo; los demás, por el navegador. */
  private get tiemblaPor(): 'navegador' | 'directo' | 'nada' {
    const { estado } = this.directo;
    if (this.entrada.gatillosDuros && estado !== 'no-hay' && estado !== 'bloqueado') return 'directo';
    return this.entrada.tiembla ? 'navegador' : 'nada';
  }
  /** Lo que de verdad está puesto: querer no basta mientras falte el permiso. */
  private puesto(k: 'vibra' | 'gatillos'): boolean {
    const directo = this.directo.estado === 'puesto';
    return this.ajustes[k] && (k === 'gatillos' ? directo : { navegador: true, directo, nada: false }[this.tiemblaPor]);
  }
  /** Con «Sí» sale la ventana del navegador, si falta el permiso: uno solo para las dos cosas. Si no se escoge ninguno, vuelve a «No» y lo dice. */
  private async conMando(k: 'vibra' | 'gatillos'): Promise<void> {
    const a = this.ajustes;
    if (!a[k]) return this.directo.aflojar();
    if (k === 'vibra' && this.tiemblaPor === 'navegador') return;
    const puesto = (await this.directo.conectar(true)) === 'puesto';
    if (!puesto) a.gatillos = false;
    this.guardar();
    for (const q of ['vibra', 'gatillos'] as const) {
      const i = this.caja.querySelector<HTMLInputElement>(`[name="mj-${q}"][value="${this.puesto(q)}"]`);
      if (i) i.checked = true;
      const n = this.caja.querySelector(`[data-nota="${q}"]`);
      if (n) n.textContent = (q !== k ? '' : puesto ? 'Listo. ' : this.directo.estado === 'falta' ? 'No se conectó ninguno. ' : '') + this.nota(q);
    }
  }
  /** En Ajustes, lo que se empuja y lo que llega, en vivo. */
  private pintarMando(): void {
    const e = this.entrada;
    for (const el of this.caja.querySelectorAll<HTMLElement>('[data-viva]')) {
      const k = DEL_MANDO[el.dataset.viva as keyof typeof DEL_MANDO];
      const llega = e.medio !== 'mando' ? 0 : k === 'palanca' ? -e.volante : e[k];
      el.style.setProperty('--crudo', String(e.crudo[k]));
      el.style.setProperty('--llega', String(llega));
    }
  }

  private guardar(): void {
    guardarManejar(this.casa.almacen, this.ajustes);
  }

  // — La máquina: se prueba al entrar y, en automática, se baja si no alcanza —
  private medir(): void {
    this.dibujo?.medir(this.caja.clientWidth, this.caja.clientHeight);
  }

  private escogerNivel(): void {
    const d = this.dibujo;
    if (!d) return;
    const { calidad } = this.ajustes;
    const tarda = (n: number) => {
      d.ponerNivel(n);
      return d.tarda({ carro: this.carro!, lectura: this.lectura(), modo: this.modo, lado: this.lado, movimiento: 1, corrido: true, colgante: true, franjas: true, enfoque: 1 });
    };
    let cuesta: number | undefined;
    d.ponerParte(1);
    if (calidad !== 'auto') d.ponerNivel(nivelDe(calidad));
    else {
      // De la más baja hacia arriba: así una máquina lenta no paga por probar la más cara. A 60 cuadros por segundo hay 16,7 ms para todo, y el dibujo debe dejar sitio a lo demás.
      let n = NIVELES.length - 1;
      let ms = tarda(n);
      cuesta = ms;
      for (; n > 0 && ms < 8; n--) {
        ms = tarda(n - 1);
        if (ms > 11) break;
        cuesta = ms;
      }
      d.ponerNivel(n);
    }
    d.saltar();
    this.ritmo.empieza(2, cuesta ?? Infinity);
    d.ponerParte(this.ritmo.parte);
  }

  private vigilar(dt: number): void {
    this.trabajo = performance.now() - this.empezo;
    this.segundos += dt;
    this.entre += (dt - this.entre) * Math.min(1, dt / 1.5);
    if (this.ajustes.calidad !== 'auto') return;
    const d = this.dibujo!;
    const cambio = this.ritmo.avanzar(dt, d.nivel < NIVELES.length - 1, d.nivel > 0, Math.abs(this.carro!.marcha.velMs) < 1);
    if (cambio) d.ponerNivel(d.nivel + (cambio === 'baja-nivel' ? 1 : -1));
    d.ponerParte(this.ritmo.parte);
  }

  /** La primera; rodando, la que no pasa el motor de vueltas. */
  private marchaBuena(): number {
    const { m } = this.casa;
    const c = this.casa.c();
    let g = 1;
    while (g < c.marchas.length && m.rpmRueda(g) > c.rpmCorte * 0.75) g++;
    return g;
  }

  // — Cada cuadro —
  /** Mueve el carro con su motor, en vez del banco. */
  avanzar(dt: number): void {
    const { carro: k, entrada: e, ajustes: a } = this;
    const { m } = this.casa;
    if (this.cargando) return m.avanzar(dt);
    const ya = performance.now();
    if (this.empezo && !this.pausa) this.cortes.cuadro(ya - this.empezo, this.trabajo);
    this.empezo = this.pausa ? 0 : ya;
    // También en pausa: con el botón del mando se sale de ella.
    e.leer(dt, k ? siente(k) : undefined);
    if (this.pausa) this.pintarMando();
    if (this.pausa || !k) return;
    if (this.repite) {
      this.sucedio = this.repite.avanzar(dt);
      if (this.repite.acabo) return this.dejarDeRepetir();
      this.encuadre = this.desde === 'orilla' ? this.filma!.avanzar(dt, this.repite.carro) : null;
      const orilla = this.encuadre?.toma === 'orilla';
      if (orilla !== this.orilla) {
        this.orilla = orilla;
        this.casa.sonar();
      }
      return;
    }
    if (this.reanuda > 0) {
      this.reanuda = Math.max(0, this.reanuda - dt);
      return;
    }
    if (this.ido.activo) this.desmayar(dt);
    acomodar(k, e);
    const lleva = this.casa.c().nitrosoHp > 0;
    // El nitro solo entra a fondo: apretarlo también pisa el gas, y así basta un dedo.
    k.gas = lleva && e.nitro && e.freno < 0.1 ? 1 : e.gas;
    m.nitroso = lleva && e.nitro;
    k.freno = e.freno;
    k.pideVolante = conGuia(e.volante, guiaVolante(k), GUIAS[a.guia].cuanto);
    if (!this.ido.maneja) {
      // Nadie maneja: las llantas trabadas hasta donde llegue, y luego quieto.
      [k.gas, k.freno, k.mano, k.gira] = [0, 1, Number(this.ido.frena), 1];
      k.pideVolante = this.ido.frena ? k.volante : 0;
      m.nitroso = false;
    }
    // La cuenta corre con el motor ya encendido: en neutral se puede acelerar, pero el carro no se mueve.
    if (m.estado === 'encendido') this.suena = this.cuenta.avanzar(dt) ?? this.suena;
    const { espera } = this.cuenta;
    if (espera) [k.freno, k.mano] = [1, 1];
    if (this.porSalir && !espera && m.estado === 'encendido' && m.cambiando <= 0) {
      const g = this.marchaBuena();
      this.porSalir = m.haciaMarcha !== g && !m.pedirMarcha(g);
    }
    k.choque = null;
    k.avanzar(dt);
    if (k.choque && a.moriste && mata(k.choque)) this.morir();
    const vuelta = this.reloj!.avanzar(dt, k.sM, k.xM);
    if (vuelta) this.cierra(vuelta);
    const { parcial: q } = this.reloj!;
    if (q) this.parcial = { dice: `Parcial ${q.n}: ${enReloj(q.s, 1)}${q.contraS === null ? '' : ` · ${contra(q.contraS)} s`}`, gana: q.contraS !== null && q.contraS < 0, s: 5 };
    const pide = m.estado === 'encendido' ? 78 + 46 * m.gasReal * Math.min(1, m.rpm / this.casa.c().rpmCorte) : 40;
    this.aceiteC += (pide - this.aceiteC) * Math.min(1, dt / 35);
    this.aguaC += ((m.estado === 'encendido' ? 91 : 40) - this.aguaC) * Math.min(1, dt / 20);
    // Parado contra la baranda, de lado o de espaldas: se dice cómo salir.
    const mal = !this.ido.activo && ((Math.abs(k.desvia) > 1.3 && !m.atras) || (k.gas > 0.4 && m.velMs < 1.2 && m.estado === 'encendido' && !this.porSalir));
    this.atorado = mal ? this.atorado + dt : 0;
    // Ya desmayado y de vuelta en la pista no hay nada que grabar.
    if (!this.ido.activo || !this.devuelto) this.graba.avanzar(dt, k, m);
    if (this.atorado > 1.6 && m.estado !== 'roto' && !m.trenRoto) this.decir(m.atras ? '¿Atorado? Con + vuelves a primera.' : '¿Atorado? Suelta el gas y baja marcha: es la reversa.', 'Volver a la pista');
  }

  private cierra({ s, contraS }: Vuelta): void {
    const mejora = contraS === null || contraS < 0;
    if (mejora) guardarVuelta(this.casa.almacen, this.casa.c().nombre, this.reloj!.mejor!);
    this.decir(`Vuelta: ${enReloj(s)}. ${contraS === null ? 'La primera con este motor: ya tienes un tiempo que ganar.' : mejora ? `¡Tu mejor! ${contra(contraS)} s.` : `${contra(contraS)} s contra tu mejor.`}`, '', 'volver', 7);
  }

  /** Lo que pasó en el motor en este cuadro. */
  sucesos(l: readonly Suceso[]): void {
    const { m } = this.casa;
    if (this.repite) return;
    this.graba.suceso(l);
    if (l.includes('revienta')) this.decir(`¡Se rompió! ${m.causa}`, 'Reparar', 'reparar');
    else if (l.includes('rompe-tren')) this.decir(`¡Tronó la transmisión! ${m.causa}`, 'Reparar', 'reparar');
  }

  /** Por dónde iba tu mejor vuelta en este segundo. */
  private get iba(): EnFantasma | null {
    const { vaS, mejor } = this.reloj!;
    if (vaS === null || !mejor || !this.ajustes.fantasma) return null;
    if (this.fantasma?.mejor !== mejor) this.fantasma = new Fantasma(mejor, hecho!.pista.largoM);
    return this.fantasma.en(vaS);
  }

  private lectura(): Lectura {
    const { k, m } = this.vistos;
    // En cámara lenta, los relojes siguen diciendo lo que marcaban.
    const r = this.repite?.ritmo ?? 1;
    // Parado con el freno puesto, las llantas no gastan agarre aunque el freno apriete.
    const quieto = Math.abs(m.velMs) < 0.5 && k.freno > 0;
    return { rpm: m.rpm / r, kmh: (m.velMs * 3.6) / r, marcha: m.haciaMarcha < 0 ? 'R' : m.haciaMarcha ? String(m.haciaMarcha) : 'N', bar: m.bar, aceiteC: this.aceiteC, aguaC: this.aguaC, agarre: quieto ? 0 : Math.min(130, 100 * Math.max(k.usoDelante, k.usoAtras)) };
  }

  /** Lleva el sonido a la pista: dónde va el carro, qué hacen las llantas y desde dónde se oye. */
  oir(dt: number): void {
    const { carro, casa, ajustes: a, repite } = this;
    if (!carro || this.pausa || this.cargando) return;
    const { k, m } = this.vistos;
    const { ido, suena } = this;
    this.suena = null;
    // Un instante antes de un golpe que ya no se salva, las llantas rechinan.
    const patina = !repite && a.moriste && !ido.activo && vaDerechoA(carro, carro.pista.paredM(k.sM) - COSTADO_M) ? 1 : 0;
    const raspaMs = patina * Math.min(12, k.rapidezMs);
    casa.sonido.manejar({
      camara: this.seOye.camara,
      sM: k.sM,
      xM: k.xM,
      velMs: m.velMs,
      atras: k.marcha.atras,
      resbalaDelante: Math.max(k.resbalaDelante, 1.6 * patina),
      resbalaAtras: Math.max(k.resbalaAtras, 1.6 * patina),
      arrastraDelanteMs: Math.max(k.arrastraDelanteMs, raspaMs),
      arrastraAtrasMs: Math.max(k.arrastraAtrasMs, raspaMs),
      rapidezMs: k.rapidezMs,
      deLado: Math.abs(Math.sin(k.derrape)),
      freno: k.freno,
      abs: k.abs,
      ladoG: k.ladoG,
      piso: k.piso,
      golpe: k.golpe > 0.02 ? k.golpe : 0,
      pasan: ido.activo || k.marcha.atras ? [] : this.vecindad!.mira(k.sM, k.xM, m.velMs),
      franjas: a.franjas && !ido.activo && !k.marcha.atras && Math.abs(k.xM) < 4.4 ? this.pisa!.mira(k.sM, m.velMs) : [],
      patada: k.patada,
      gastado: k.punto.gastado,
      motor: subeConVueltas(m.rpm / casa.c().rpmCorte, repite ? m.aire : casa.m.gasReal),
      llantas: a.llantas,
      viento: a.viento,
      carroceria: a.carroceria,
      cabina: a.cabina,
      lugar: 1,
      raspa: k.raspa,
      choque: k.choque && { fuerza: ido.activo ? 1 : fuerzaChoque(k.choque.deltaMs), lado: k.choque.lado },
      lejos: ido.ve().lejos,
      muere: ido.activo,
      suena,
    });
    if (repite) return;
    this.directo.avanzar(dt);
    if (this.entrada.medio !== 'mando') this.directo.aflojar();
    else {
      if (a.vibra) {
        // Al morir, un golpe y ya: nada más le tiembla en las manos hasta despertar.
        const q = ido.activo ? (k.choque && ido.recien ? AL_MORIR : null) : this.vibra.avanzar(dt, { resbala: k.resbalaAtras, arrastraMs: k.arrastraAtrasMs, pesa: k.pesa, flojo: k.flojo, abs: k.abs, golpe: k.golpe, patada: k.patada, piso: k.piso, baranda: k.raspa !== 0, kmh: 3.6 * k.rapidezMs });
        if (q) (this.tiemblaPor === 'directo' ? this.directo : this.entrada).temblar(q.fuerte, q.suave, q.ms);
      }
      const resbala = Math.max(k.resbalaDelante > 1 ? k.arrastraDelanteMs : 0, k.resbalaAtras > 1 ? k.arrastraAtrasMs : 0);
      this.directo.gatillos(dt, a.gatillos ? this.gatillos.avanzar(dt, { abs: k.abs, patinaMs: resbala, gas: k.gas }) : null);
    }
    carro.golpe = carro.patada = 0;
  }

  /** Lo que se siente a lo largo, en g: echa el motor contra sus soportes. */
  get ejeG(): number {
    return this.carro?.ejeG ?? 0;
  }

  /** Los golpes del motor, con el del embrague a la vez que el empujón. */
  aTiempo(golpes: GolpeSonido[], dt: number): GolpeSonido[] {
    const suenan = this.agarre.pasa(golpes, this.carro ? this.vistos.k.patada : 0, this.vistos.m.velMs, dt);
    // La llama sale con el mismo petardo que se oye: sin el modo llamas, solo la de los más fuertes.
    const { c, m, calma } = this.casa;
    const arden = (c().llamas && c().combustible !== 'diesel') || m.antilag > 0.1;
    for (const g of suenan) if (!calma() && (g.tipo === 'petardo' || (g.tipo === 'ladrido' && arden))) this.dibujo?.llamarada(arden ? 0.45 + 0.55 * g.fuerza : g.fuerza > 0.6 ? 0.55 * g.fuerza : 0);
    return suenan;
  }

  cuadro(dt: number): void {
    const { dibujo: d, carro } = this;
    if (!d || !carro || this.cargando) return;
    const mueve = this.casa.calma() ? 0 : CUANTO_MUEVE[this.ajustes.movimiento];
    const lectura = this.lectura();
    const { repite } = this;
    if (repite) {
      // En cámara lenta, también es corto lo que tarda en cerrar el lente: nada va corrido.
      const lado = this.desde === 'adentro' ? 'adentro' : 'atras';
      d.cuadro(dt * repite.ritmo, { carro: repite.carro, lectura, modo: 'completa', lado, movimiento: mueve, corrido: mueve > 0 && repite.ritmo === 1, enfoque: this.ajustes.enfoque, colgante: this.ajustes.colgante, franjas: this.ajustes.franjas, encuadre: this.encuadre });
      this.vigilar(dt);
      return this.pon('#mj-rt', `${enReloj(repite.t, 0)} de ${enReloj(repite.duraS, 0)}`, (e) => (e.textContent = this.antes['#mj-rt']!));
    }
    d.cuadro(this.pausa || this.reanuda > 0 ? 0 : dt, { carro, lectura, modo: this.modo, lado: this.lado, movimiento: mueve, corrido: mueve > 0 && !this.pausa && !this.reanuda, enfoque: this.ajustes.enfoque, colgante: this.ajustes.colgante, franjas: this.ajustes.franjas, desmayo: this.ido.activo ? this.ido.ve() : null, fantasma: this.iba && { ...this.iba, raya: META_M } });
    if (this.pausa) return;
    this.vigilar(dt);
    this.parcial.s -= dt;
    // Con el tabulador parado en un botón, no se va.
    if (this.$('#mj-cab').contains(document.activeElement)) this.despeja.llama(1.5);
    const solo = this.despeja.avanzar(dt, carro.marcha.velMs);
    if (solo && !this.yaDijo && this.$('#mj-dice').hidden) {
      this.yaDijo = true;
      this.decir(this.caja.classList.contains('dedos') ? 'Toca la pista y vuelven los botones.' : this.manejo === 'manual' ? 'Con H vuelven los botones.' : 'Mueve el ratón o aprieta H y vuelven los botones.');
    }
    this.pon('#mj-cab', String(solo), () => this.caja.classList.toggle('solo', solo));
    if (carro.marcha.velMs > 4) this.andando += dt;
    if (this.andando > AYUDA_S && this.andando < 1e8) {
      this.andando = 1e9;
      this.$('#mj-teclas').hidden = true;
    }
    if (this.aviso > 0 && (this.aviso -= dt) <= 0) this.decir('');
    if ((this.pinta -= dt) > 0) return;
    this.pinta = 0.033;
    this.escribir(lectura);
  }

  private pon(s: string, dice: string, hace: (e: HTMLElement) => void): void {
    if (this.antes[s] === dice) return;
    this.antes[s] = dice;
    hace(this.$(s));
  }

  private escribir(l: Lectura): void {
    const { entrada: e, carro } = this;
    const pct = (v: number) => Math.round(100 * v);
    const dice = this.reanuda > 0 ? String(Math.ceil((3 * this.reanuda) / REANUDA_S)) : this.cuenta.dice;
    this.pon('#mj-cuenta', dice, (b) => {
      b.hidden = !dice;
      b.textContent = dice;
    });
    // Los avisos, solo cuando algo trabaja.
    const q = this.avisos.avanzar(0.033, { abs: carro!.abs, empuje: carro!.sujeta || carro!.deja < 0.7, agarre: l.agarre, velMs: carro!.marcha.velMs });
    for (const [s, si] of [['#mj-av-abs', q.abs], ['#mj-av-empuje', q.empuje]] as const) this.pon(s, String(si), (b) => (b.hidden = !si));
    this.pon('#mj-av-suelo', String(q.agarre), (b) => {
      b.hidden = !q.agarre;
      b.textContent = q.agarre === 'derrapa' ? 'Derrapa' : 'Al límite';
      b.classList.toggle('r', q.agarre === 'derrapa');
    });
    // Los relojes van dibujados: lo mismo, escrito, para quien usa un lector de pantalla.
    this.pon('#mj-lee', `Marcha ${l.marcha}, ${Math.round(l.rpm / 100) * 100} rpm, ${Math.round(leida(l.kmh / 3.6, this.ajustes.unidad))} ${UNIDADES[this.ajustes.unidad].nombre}`, (p) => (p.textContent = this.antes['#mj-lee']!));
    // Con el volante muy girado, sus rayos tapan los relojes: lo que más se mira sale aparte.
    const gira = Math.abs(carro!.ruedasRad * VUELTA_VOLANTE);
    const tapa = this.modo !== 'motor' && !this.conMini && gira > (this.antes['#mj-tapado'] === 'true' ? 1.25 : 1.5);
    this.pon('#mj-tapado', String(tapa), (b) => (b.hidden = !tapa));
    if (tapa) {
      this.pon('#mj-tm', l.marcha, (b) => (b.textContent = l.marcha));
      this.pon('#mj-tk', String(Math.round(leida(l.kmh / 3.6, this.ajustes.unidad))), (b) => (b.textContent = this.antes['#mj-tk']!));
    }
    if (e.medio === 'dedos') {
      for (const [s, v] of [['#mj-pg', this.carro!.gas], ['#mj-pf', e.freno]] as const)
        this.pon(s, String(pct(v)), (p) => {
          p.style.setProperty('--v', String(v));
          p.querySelector('b')!.textContent = `${pct(v)} %`;
          p.setAttribute('aria-valuenow', String(pct(v)));
        });
      this.pon('#mj-volante', String(pct(e.volante)), (p) => {
        // En la pantalla, la derecha es para donde sube el ángulo.
        const a = -Math.PI / 2 - e.volante * 1.35;
        const [x, y] = [150 + Math.cos(a) * 122, 168 + Math.sin(a) * 122];
        this.$('#mj-perilla').setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
        this.$('#mj-arco').setAttribute('d', `M150 46A122 122 0 0 ${e.volante < 0 ? 1 : 0} ${x.toFixed(1)} ${y.toFixed(1)}`);
        p.setAttribute('aria-valuenow', String(pct(-e.volante)));
      });
    } else
      for (const [s, v] of [['gas', this.carro!.gas], ['freno', e.freno], ['agarre', l.agarre / 100]] as const)
        this.pon(`#mj-${s}`, String(pct(v)), (b) => {
          b.textContent = s === 'agarre' ? { bien: 'Bien', 'al límite': 'Al límite', derrapa: 'Derrapa' }[diceAgarre(l.agarre)] : `${pct(v)} %`;
          const barra = this.$(`#mj-${s}-v`);
          barra.style.transform = `scaleX(${Math.min(1, v)})`;
          if (s === 'agarre') barra.classList.toggle('r', v > 1);
        });
    if (e.modo === 'manual') {
      this.pon('#mj-eje', e.volante.toFixed(2), (b) => (b.style.transform = `translateX(${(-48 * e.volante).toFixed(1)}%)`));
      this.pon('#mj-pisa', e.gas.toFixed(2), (b) => (b.style.transform = `scaleX(${e.gas})`));
    }
    const deMano = carro!.mano > 0 && carro!.gira > 0.25;
    this.pon('#mj-trabado', String(deMano), (b) => (b.textContent = deMano ? 'Freno de mano' : 'Freno'));
    this.pon('#mj-empuje', `${this.ajustes.ayuda} ${carro!.sujeta || carro!.deja < 0.7}`, (b) => b.classList.toggle('trabaja', carro!.sujeta || carro!.deja < 0.7));
    const { vaS, mejor, contraS } = this.reloj!;
    const { parcial } = this;
    const corte = vaS !== null && parcial.s > 0;
    this.pon('#mj-va', vaS === null ? (mejor ? enReloj(mejor.s) : '–:––,–') : enReloj(vaS, 1), (b) => (b.textContent = this.antes['#mj-va']!));
    this.pon('#mj-contra', corte ? parcial.dice : vaS === null ? (mejor ? 'tu mejor vuelta' : 'al cruzar la raya') : contraS === null ? 'primera vuelta' : `${contra(contraS)} s`, (b) => {
      b.textContent = this.antes['#mj-contra']!;
      b.classList.toggle('gana', corte ? parcial.gana : vaS !== null && contraS !== null && contraS < 0);
    });
    const { nitrosoS, botella, chorro } = this.casa.m;
    if (nitrosoS !== null)
      this.pon('#mj-nitro', `${nitrosoS.toFixed(0)} ${pct(botella)} ${chorro > 0.1}`, (b) => {
        this.$('#mj-nitro-s').textContent = this.$('#mj-oxido').textContent = `${nitrosoS.toFixed(0)} s`;
        for (const t of [b, this.$('#mj-oxido')]) t.classList.toggle('trabaja', chorro > 0.1);
        b.style.setProperty('--v', String(botella));
        this.$('#mj-oxido-v').style.transform = `scaleX(${botella})`;
      });
    if (!this.conMini) return;
    const x = this.$<HTMLCanvasElement>('#mj-mini').getContext('2d')!;
    const { escala } = this.dibujo!;
    x.drawImage(this.vivoMini(l), 0, 0);
    cuadroAgujas(x, 260, escala, l);
  }

  private mezcla: HTMLCanvasElement | null = null;
  private vivoMini(l: Lectura): HTMLCanvasElement {
    const k = (this.mezcla ??= Object.assign(document.createElement('canvas'), { width: 520, height: 260 }));
    const x = k.getContext('2d')!;
    cuadroVivo(x, 260, this.dibujo!.escala, l);
    x.globalCompositeOperation = 'destination-over';
    x.drawImage(this.fija!, 0, 0);
    x.globalCompositeOperation = 'source-over';
    return k;
  }

  private decir(t: string, boton = '', hace = 'volver', dura = 4): void {
    const d = this.$('#mj-dice');
    d.hidden = !t;
    this.aviso = t && (!boton || hace === 'repite') ? dura : 0;
    const dice = `${t}|${boton}`;
    if (d.dataset.dice === dice) return;
    d.dataset.dice = dice;
    d.querySelector('span')!.innerHTML = esc(t);
    const b = d.querySelector('button')!;
    b.hidden = !boton;
    b.dataset.mj = hace;
    b.innerHTML = `${esc(boton)} <kbd class="mj-pc">${hace === 'repite' ? 'J' : 'R'}</kbd>`;
  }

  /** Rehicieron el motor: se acomoda otra vez entre los largueros. */
  rehecho(): void {
    this.dibujo?.acomodarMotor();
  }
}
