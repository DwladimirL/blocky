// Nodo `encaje-conectores` (F16, D-138 a D-140): la capa del taller que lleva la pieza en la mano. Une `ManoEncaje` (que decide dónde cae la pieza) con el dedo, el
// ratón y los mandos de la barra. Sin una pantalla enganchada (`ponerPantallaMano`) no hace nada y el taller coloca como en F10.
import { Ray, Vector3 } from 'three';
import { esChica } from '../../catalogo/chicas/comunes';
import { papelDeTransmision } from '../../catalogo/transmision-armada/piezas';
import { acotarMedida, medidasAjustablesDe, type MedidasPieza } from '../../contratos/catalogo';
import type { Uid, Vec3 } from '../../contratos/comunes';
import { papelDeTipo } from '../../contratos/motor-chico';
import { ID_PIEZA_MOTOR_PROPIO, type MotorPropio } from '../../contratos/motor-propio';
import type { EncajeEnMano, GuiaEncaje } from '../../contratos/conectores';
import { GIRO_MANO_GRADOS } from '../../contratos/conectores';
import type { SuperficieBajoPuntero } from '../../contratos/seleccion';
import type { DiferenciaStats } from '../../contratos/stats';
import type { GrafoVehiculo, PiezaColocada } from '../../contratos/vehiculo';
import type { BuscarDef } from '../../vehiculo/geometria';
import { diferenciaGrafos } from '../../stats/calculo';
import type { Engrane } from '../../vehiculo/engranar';
import { cajaPieza } from '../../vehiculo/geometria';
import type { Candidata } from '../candidata';
import { arregloEnMano } from '../motor-chico/lugar';
import { grafoConMano } from './candidatas';
import type { CandidataEncaje } from '../encaje-superficie';
import type { EjeGiro } from '../giro';
import { fantasmaGemelo } from '../simetria';
import { TallerSeleccion } from '../taller/seleccion';
import type { HojaDeAntes } from '../taller/tipos';
import { extrasDeHoja, MOVIMIENTO_TOQUE_PX } from '../taller/tipos';
import type { FormaDeEncajar, LuzConector, PunteroMano, ResultadoMano, SitioDeMano, SitioPose } from './mano';
import { ManoEncaje } from './mano';
import { esFemenino, nombreCortoDe, nombreCortoDeTipo } from './nombres';
import { conectoresPuestos, type CaraPuesta } from './puestos';
import type { EnManoTransmision } from './sitios-transmision';
import { vaAntesDe } from './textos-transmision';

/** A esta distancia de la pieza que se lleva, el dedo la toma aunque no toque ninguna otra, en px. */
const RADIO_TOMAR_PX = 48;

/** F16 (`Encajar.md`): lo que la barra de la mano muestra de la pieza que se está colocando. */
export interface VistaMano {
  /** El id de catálogo de la pieza en la mano y su nombre. */
  tipo: string;
  nombre: string;
  /** F17: la puso la guía en su lugar; espera ahí a que la dejen o la arrastren. */
  guiada?: boolean;
  /** F17: en cuántos conectores encaja a la vez (la biela que cierra el lazo, en dos). */
  conectores?: number;
  /** F17: con qué medida entraría donde ahora no entra. */
  arreglo?: ArregloEnMano | null;
  /** F17: las medidas elegidas para ella, sin las de fábrica. */
  medidas?: MedidasPieza;
  /** Viene del portapapeles: la barra dice «Pegar». */
  pegando: boolean;
  encaje: EncajeEnMano;
  /** ¿Se puede soltar ahí? */
  valida: boolean;
  /** Por qué no, cuando no lo dice `encaje.noEncaja` (superficie). */
  motivo: string | null;
  /** «Sobre Bloque · …» y otras notas de la superficie. */
  nota: string | null;
  luces: LuzConector[];
  /** F17: es una pieza del juego chico o de motor. */
  chica?: boolean;
  /** F17 (D-153): qué pasa con el engranaje que toca; ausente o null, nada. */
  engrane?: Engrane | null;
  suelto: boolean;
  eje: EjeGiro | null;
  espejo: boolean;
  /** F19 (D-174): lo de una pieza de la transmisión; `antes`, qué le hace falta si no tiene ni un sitio. */
  transmision?: (EnManoTransmision & { antes: string | null }) | null;
  /** Con el espejo, ¿sale su gemela del otro lado? (no si la pieza cruza el plano). */
  gemela: boolean;
}

export type ArregloEnMano = NonNullable<ReturnType<typeof arregloEnMano>>;
/** F17 (D-152): dónde poner una pieza recién tomada y con qué medidas; null si la guía no la espera en ningún lado. */
export type BuscarLugar = (tipo: string) => { sitio: SitioDeMano; medidas: MedidasPieza } | null;

/** F16: la pantalla de la mano. Con una enganchada (`ponerPantallaMano`), la pieza encaja por conectores y cuadrícula; sin ella, coloca como en F10. */
export interface PantallaMano {
  /** La pieza en la mano cambió de sitio o de estado; null con la mano vacía. */
  alMano(v: VistaMano | null): void;
  /** La pieza se soltó y quedó unida: con quién, dónde y si fue en un conector o en la cuadrícula. */
  alEncajar(d: { pieza: Uid; con: Uid; nombreCon: string; donde: Vec3; guia: GuiaEncaje }): void;
}

/** La capa del taller con la pieza en la mano: entre elegir (`TallerSeleccion`) y colocar (`TallerColocar`). */
export abstract class TallerMano extends TallerSeleccion {
  protected abstract apuntar(x: number, y: number): void;
  abstract aplicar(fuente?: 'raton' | 'toque' | 'teclado' | 'arrastre'): void;
  protected abstract ciclarPunto(paso: number): void;

  // ——— F16: la pieza en la mano (D-138 a D-140) ———

  private pantallaMano: PantallaMano | null = null;
  protected mano: ManoEncaje | null = null;
  private sueltoFijo = false;
  protected sueltoAlt = false;
  /** El dedo que lleva la pieza por la escena. */
  private llevando: { id: number; x: number; y: number; movido: boolean } | null = null;
  /** Dónde estaba el ratón cuando el teclado movió la pieza: hasta que se aparte de ahí, el temblor de la mano no se la quita. */
  protected cursorQuieto: { x: number; y: number } | null = null;

  ponerPantallaMano(p: PantallaMano): void {
    this.pantallaMano = p;
    this.mano = new ManoEncaje(() => this.modelo.vista as GrafoVehiculo, this.def);
    const lienzo = this.escena.lienzo;
    const contenedor = lienzo.parentElement ?? lienzo;
    // En la fase de captura: antes que la cámara, como los puntos de control.
    contenedor.addEventListener('pointerdown', (e) => this.empezarALlevar(e as PointerEvent), true);
    contenedor.addEventListener('pointermove', (e) => this.llevar(e as PointerEvent), true);
    contenedor.addEventListener('pointerup', (e) => this.soltarLlevando(e as PointerEvent), true);
    contenedor.addEventListener('pointercancel', () => this.dejarDeLlevar(), true);
    // Pasar a la barra de la mano o al número de un conector no es salir de la escena: la pieza se queda donde estaba mientras se usan sus botones.
    contenedor.addEventListener(
      'pointerleave',
      (e) => {
        const a = (e as PointerEvent).relatedTarget;
        if (e.target === lienzo && a instanceof Element && a.closest('.bl-mano, .bl-mano-capa')) e.stopPropagation();
      },
      true,
    );
  }

  /** ¿Lleva la mano una pieza que se coloca con la barra de F16? */
  protected get conMano(): boolean {
    return !!this.pantallaMano && this.herramienta?.tipo === 'pieza' && !this.libre;
  }

  /** ¿La guía el encaje? El primer bloque del vehículo no tiene a qué unirse: va al suelo, como siempre. */
  protected get conEncaje(): boolean {
    return this.conMano && this.modelo.vista.piezas.length > 0;
  }

  /** Por dónde encaja la pieza en la mano: entra en un agujero, recibe un eje, va solo por sus botones, o por ninguno. */
  get formaDeEncajar(): FormaDeEncajar | null {
    return this.mano?.formaDeEncajar ?? null;
  }

  /** Dónde está la pieza en la mano, o null. */
  get posicionDeMano(): Vector3 | null {
    return this.conMano && this.candidata ? new Vector3(...this.candidata.pieza.posicion) : null;
  }

  /** Qué guía a la pieza en la mano, para las teclas (`EstadoEntrada.fijarConsultaMano`); null sin pieza. */
  get guiaMano(): GuiaEncaje | null {
    if (!this.activo || !this.conMano) return null;
    const e = this.conEncaje ? this.mano!.resultado?.encaje.estado : null;
    return e === 'conector' || e === 'cuadricula' ? e : 'superficie';
  }

  protected override elegir(pedida: HojaDeAntes): void {
    const lugar = pedida?.tipo === 'pieza' && !pedida.copia && this.conEncajeCon(pedida) ? (this.buscarLugar?.(pedida.id) ?? null) : null;
    const h: HojaDeAntes = lugar && pedida?.tipo === 'pieza' ? { ...pedida, medidas: lugar.medidas } : pedida;
    super.elegir(h);
    if (!this.mano) return;
    this.dejarDeLlevar();
    this.sueltoFijo = false;
    const p = this.herramienta?.tipo === 'pieza' ? this.herramienta : null;
    this.mano.tomar(p?.id ?? null, p ? extrasDeHoja(p) : undefined);
    this.mano.ponerSuelto(this.sueltoAlt);
    this.escena.ocultarPuntos(!!p && this.mano.tieneConectores);
    if (lugar && this.conEncaje) return this.mostrarMano(this.mano.ponerEn(lugar.sitio, this.punteroAhora()));
    if (this.mano.esDeTransmision && !p!.copia && this.conEncaje) {
      // F19 (D-174): sale ya en su mejor sitio; falta tocarla.
      const r = this.mano.ponerEn({ tipo: 'transmision', clave: null }, this.punteroAhora());
      if (r.candidata && r.transmision && r.encaje.estado === 'conector') return this.mostrarMano(r);
      this.mano.alejar();
    }
    this.publicarMano();
  }

  /** F19: el vehículo como queda si se suelta la pieza de la transmisión que va en la mano, y cuál es; null sin una. */
  get transmisionEnMano(): { grafo: GrafoVehiculo; pieza: Uid; dice: EnManoTransmision | null } | null {
    const c = this.conMano ? this.candidata : null;
    if (!c || !papelDeTransmision(c.pieza.tipo)) return (this.comoQuedaTransmision = null);
    // Se pregunta en cada cuadro: con la mano quieta, la candidata es la misma.
    if (this.comoQuedaTransmision?.de !== c) this.comoQuedaTransmision = { de: c, grafo: grafoConMano(this.modelo.vista as GrafoVehiculo, c), pieza: c.pieza.uid, dice: this.mano?.resultado?.transmision ?? null };
    return this.comoQuedaTransmision;
  }
  private comoQuedaTransmision: { de: Candidata; grafo: GrafoVehiculo; pieza: Uid; dice: EnManoTransmision | null } | null = null;

  /** F19: qué hacer cuando una pieza de la transmisión queda puesta. Lo engancha `src/arranque/transmision.ts`. */
  private alUnirTransmision: ((pieza: Uid, donde: Vec3) => void) | null = null;
  fijarAlUnirTransmision(f: ((pieza: Uid, donde: Vec3) => void) | null): void {
    this.alUnirTransmision = f;
  }

  // ——— F17: la pieza que falta sale ya en su lugar (D-152) y se le cambian las medidas en la mano (D-149) ———

  private buscarLugar: BuscarLugar | null = null;

  /** Quién dice dónde va una pieza recién tomada. */
  fijarBuscarLugar(f: BuscarLugar | null): void {
    this.buscarLugar = f;
  }

  // ——— F24: un motor propio en la mano (D-209) ———

  /** Lo que se le suma a un motor propio al ponerlo (`src/editor/motor-al-poner.ts`); lo da la pantalla del motor cuando baja. */
  alPonerMotor: ((g: GrafoVehiculo, motor: Uid, def: BuscarDef) => GrafoVehiculo) | null = null;

  /** El motor sale ya en ese sitio (`src/ui/motor-propio/lugar.ts`) y espera ahí; con null, el jugador lo lleva como cualquier pieza. */
  tomarMotor(motor: MotorPropio, sitio: SitioPose | null): void {
    this.elegir({ tipo: 'pieza', id: ID_PIEZA_MOTOR_PROPIO, nueva: true, copia: { tipo: ID_PIEZA_MOTOR_PROPIO, extras: { motorPropio: motor }, nombre: motor.config.nombre, rotacion: [0, 0, 0] } });
    if (sitio) this.ponerPose(sitio);
  }

  /** La pieza en la mano, en esa pose exacta. */
  ponerPose(sitio: SitioPose): void {
    if (this.conEncaje) this.mostrarMano(this.mano!.ponerEn(sitio, this.punteroAhora()));
  }

  /** El motor propio de la mano, donde está ahora y con qué se une; null con otra cosa o sin sitio. */
  get motorEnMano(): { motor: MotorPropio; puesta: { pieza: PiezaColocada; con: Uid | null; choca: Uid | null } | null } | null {
    const h = this.herramienta;
    const motor = this.conMano && h?.tipo === 'pieza' ? h.copia?.extras.motorPropio : undefined;
    if (!motor) return null;
    const c = this.candidata;
    return { motor, puesta: c ? { pieza: c.pieza, con: c.objetivo?.pieza ?? null, choca: this.mano!.resultado?.encaje.noEncaja?.con ?? null } : null };
  }

  /** ¿Habrá encaje al tomar esa pieza? */
  private conEncajeCon(h: HojaDeAntes): boolean {
    return !!this.pantallaMano && this.activo && h?.tipo === 'pieza' && !this.libre && this.piezasALaVista > 0;
  }

  /** Cuántas piezas puede tocar la mano: las del vehículo o, en la mesa, las del conjunto. */
  protected get piezasALaVista(): number {
    return this.modelo.vista.piezas.length;
  }

  /** ¿Espera la pieza en el lugar donde la puso la guía? */
  get guiada(): boolean {
    return this.conMano && !!this.mano?.estaGuiada && !!this.candidata;
  }

  protected override get quietaEnSuLugar(): boolean {
    return this.guiada;
  }

  /** ¿Se puede dejar donde está? */
  get cabeEnMano(): boolean {
    return !!this.candidata?.valida;
  }

  /** ¿Cae ese punto de la pantalla en la pieza que puso la guía, o en el motor donde va? */
  protected tocaLaGuiada(x: number, y: number): boolean {
    const c = this.candidata!.pieza;
    const p = this.escena.aPantalla(c.posicion);
    if (Math.hypot(p.x - x, p.y - y) <= RADIO_TOMAR_PX) return true;
    if (papelDeTransmision(c.tipo)) return this.tocaSuVolumen(x, y);
    const toca = this.escena.raycastPiezas(x, y);
    return !!toca && papelDeTipo(c.tipo) !== null && papelDeTipo(this.modelo.vista.piezas.find((q) => q.uid === toca.pieza)?.tipo ?? '') !== null;
  }

  /** ¿Pasa el rayo por la caja de la pieza en la mano? Un cardán es largo: se toca en cualquier punto. */
  private tocaSuVolumen(x: number, y: number): boolean {
    const c = this.candidata!.pieza;
    const d = this.def(c.tipo);
    const { origen, dir } = this.escena.rayoPantalla(x, y);
    return !!d && new Ray(new Vector3(...origen), new Vector3(...dir).normalize()).intersectsBox(cajaPieza(d, c).expandByScalar(0.04));
  }

  /** La pieza en la mano con sus medidas, como si ya estuviera puesta; null con la mano vacía. */
  get piezaDeMano(): { tipo: string; medidas: MedidasPieza } | null {
    const h = this.conMano && this.activo && this.herramienta?.tipo === 'pieza' ? this.herramienta : null;
    return h && { tipo: h.id, medidas: extrasDeHoja(h)?.medidas ?? {} };
  }

  /** Cambia una medida de la pieza en la mano (llevada a su paso y a sus límites). Se queda donde está y, si no entraba, prueba otra vez. */
  medirEnMano(medida: string, valor: number): void {
    const h = this.herramienta;
    const m = h?.tipo === 'pieza' ? medidasAjustablesDe(this.def(h.id)).find((x) => x.id === medida) : undefined;
    if (h?.tipo !== 'pieza' || !m || !this.mano) return;
    const { [medida]: _antes, ...otras } = extrasDeHoja(h)?.medidas ?? {};
    const v = acotarMedida(m, valor).valor;
    this.herramienta = { ...h, medidas: v === m.porDefecto ? otras : { ...otras, [medida]: v } };
    this.mano.cambiarExtras(extrasDeHoja(this.herramienta));
    this.cursorQuieto = this.ultimoCursor;
    if (this.conEncaje && this.mano.resultado) this.mostrarMano(this.mano.resultado);
    else this.publicarMano();
  }

  protected override limpiarCandidata(): void {
    super.limpiarCandidata();
    if (!this.mano) return;
    this.mano.alejar();
    this.escena.mostrarGemela(null, undefined, false);
    this.escena.mostrarApoyo(null);
    this.publicarMano();
  }

  protected punteroEn(x: number, y: number): PunteroMano {
    return { rayo: this.escena.rayoPantalla(x, y), metrosPorPx: (f) => this.escena.metrosPorPx(f), tactil: this.ultimoTipoPuntero === 'touch' };
  }

  /** El puntero de ahora; sin ratón (teclado o dedo que aún no tocó), el centro de lo que se ve. */
  private punteroAhora(): PunteroMano {
    if (this.ultimoCursor) return this.punteroEn(this.ultimoCursor.x, this.ultimoCursor.y);
    const r = this.escena.lienzo.getBoundingClientRect();
    const z = this.escena.zonaReservada;
    return this.punteroEn((r.left + z.izquierda + r.right - z.derecha) / 2, (r.top + z.arriba + r.bottom - z.abajo) / 2);
  }

  protected mostrarMano(r: ResultadoMano | null): void {
    if (!r) return;
    this.superficie = r.superficie;
    this.giroNormal = this.mano!.giroGrados;
    this.fijarCandidata(r.candidata);
  }

  protected publicarMano(): void {
    const h = this.herramienta;
    if (!this.pantallaMano) return;
    const c = this.candidata;
    const r = this.conEncaje ? this.mano!.resultado : null;
    const cara = r?.agarrados.length && c?.objetivo ? this.caraDe(c.objetivo.pieza, c.objetivo.punto) : null;
    // El paso viaja con la cara: `BotonesTaller.agarrar` dibuja chicos los de 25 mm (F17).
    const conPaso = cara && { ...cara, pasoM: r!.pasoM };
    this.escena.mostrarAgarrados(r?.agarrados ?? [], conPaso);
    if (h?.tipo !== 'pieza' || !this.activo || this.libre) return this.pantallaMano.alMano(null);
    const enSuelo: EncajeEnMano = { estado: c ? 'superficie' : 'lejos', candidatos: [], elegido: null, union: null, noEncaja: null };
    const d = this.def(h.id);
    this.pantallaMano.alMano({
      tipo: h.id,
      nombre: h.copia?.nombre ?? nombreCortoDeTipo(d?.nombre ?? h.id),
      pegando: !!h.copia && !h.nueva && !this.llevaPuestas,
      guiada: this.guiada,
      conectores: r?.luces.filter((l) => l.indice === r.encaje.elegido).length ?? 0,
      arreglo: r ? arregloEnMano(this.modelo.vista as GrafoVehiculo, this.def, h.id, r.encaje.noEncaja, r.encaje.candidatos[r.encaje.elegido ?? 0]?.puesta.pieza ?? null) : null,
      medidas: extrasDeHoja(h)?.medidas ?? {},
      encaje: r?.encaje ?? enSuelo,
      valida: !!c?.valida,
      motivo: c && !c.valida ? (c.motivo ?? 'ahí no cabe') : null,
      nota: r?.enSuelo ? this.notaDelSuelo() : c ? this.notaDe(c, true) : null,
      luces: r?.luces ?? [],
      chica: !!d && esChica(d),
      engrane: r?.engrane ?? null,
      transmision: this.deTransmision(r),
      suelto: this.mano!.suelto,
      eje: this.mano!.eje,
      espejo: this.espejo,
      gemela: this.espejo && !this.llevaPuestas && !!c && !!fantasmaGemelo(this.modelo.vista as GrafoVehiculo, this.def, c.pieza),
    });
  }

  private deTransmision(r: ResultadoMano | null): VistaMano['transmision'] {
    const papel = this.mano!.esDeTransmision ? papelDeTransmision((this.herramienta as { id: string }).id) : null;
    if (!papel) return null;
    if (r?.transmision) return { ...r.transmision, antes: null };
    return { papel, aviso: null, semiejes: 0, largoM: null, grados: null, antes: vaAntesDe(this.modelo.vista as GrafoVehiculo, this.def, papel) };
  }

  /** F18 (D-165): qué pasa si se deja en el suelo. */
  protected notaDelSuelo(): string {
    const h = this.herramienta;
    const fem = h?.tipo === 'pieza' && esFemenino(h.copia?.nombre ?? nombreCortoDeTipo(this.def(h.id)?.nombre ?? h.id));
    return `en el suelo, ${fem ? 'suelta' : 'suelto'} · ${fem ? 'acércala' : 'acércalo'} al carro para ${fem ? 'unirla' : 'unirlo'}`;
  }

  private caraDe(uid: Uid, punto: string): { u: Vector3; normal: Vector3 } | null {
    const p = this.modelo.vista.piezas.find((x) => x.uid === uid);
    const d = p && this.def(p.tipo);
    return p && d ? (conectoresPuestos(d, p).caras.find((x) => x.cara.punto === punto) ?? null) : null;
  }

  // El dedo (o el botón del ratón) que empieza sobre una pieza o sobre la que se lleva en la mano la lleva; en el vacío, gira la cámara.

  private empezarALlevar(e: PointerEvent): void {
    if (this.llevando) return this.dejarDeLlevar();
    if (e.target !== this.escena.lienzo || e.button !== 0 || !this.activo || !this.conEncaje || this.montando || this.punteros.size > 0) return;
    const sobre = this.escena.raycastPiezas(e.clientX, e.clientY);
    const c = this.candidata && this.escena.aPantalla(this.candidata.pieza.posicion);
    if (!sobre && (!c || Math.hypot(c.x - e.clientX, c.y - e.clientY) > RADIO_TOMAR_PX)) return;
    this.llevando = { id: e.pointerId, x: e.clientX, y: e.clientY, movido: false };
    this.escena.dejarGirar(false);
  }

  private llevar(e: PointerEvent): void {
    const l = this.llevando;
    if (!l || l.id !== e.pointerId) return;
    if (!l.movido && Math.hypot(e.clientX - l.x, e.clientY - l.y) <= MOVIMIENTO_TOQUE_PX) return;
    l.movido = true;
    this.ultimoTipoPuntero = e.pointerType;
    if (e.pointerType === 'mouse') this.ultimoCursor = { x: e.clientX, y: e.clientY };
    this.cursorQuieto = null;
    this.apuntar(e.clientX, e.clientY);
  }

  private soltarLlevando(e: PointerEvent): void {
    const l = this.llevando;
    if (!l || l.id !== e.pointerId) return;
    this.dejarDeLlevar();
    if (!l.movido) return;
    // Con el imán puesto, soltar encaja; por la superficie se queda ahí hasta «Colocar».
    const guia = this.guiaMano;
    if ((guia === 'conector' || guia === 'cuadricula') && this.candidata?.valida) this.aplicar('arrastre');
  }

  private dejarDeLlevar(): void {
    if (!this.llevando) return;
    this.llevando = null;
    this.escena.dejarGirar(true);
  }

  // ——— Los mandos de la barra (los mismos que las teclas) ———

  /** «Siguiente»: el otro conector que sirve; una pieza sin conectores sigue los puntos de siempre. */
  siguienteEncaje(paso: 1 | -1): void {
    if (!this.conMano) return;
    this.cursorQuieto = this.ultimoCursor;
    if (this.conEncaje && this.mano!.siguiente(paso, this.punteroAhora())) return this.mostrarMano(this.mano!.resultado);
    this.ciclarPunto(paso);
    if (this.conEncaje && this.superficie) this.seguirSuperficie(this.superficie);
  }

  /** Toca el número de un conector a la vista. */
  elegirEncaje(indice: number): void {
    if (this.conEncaje && this.mano!.elegir(indice)) this.mostrarMano(this.mano!.resultado);
  }

  /** «Girar»: 90° en un conector o en la cuadrícula, 15° por la superficie. */
  girarEnMano(sentido: 1 | -1): void {
    if (!this.conEncaje) return this.girarPor(sentido);
    const estado = this.mano!.resultado?.encaje.estado;
    this.girarMano(sentido * GIRO_MANO_GRADOS[estado === 'superficie' ? 'superficie' : 'conector']);
  }

  protected girarMano(grados: number): void {
    this.cursorQuieto = this.ultimoCursor;
    this.mano!.girar(grados);
    this.mostrarMano(this.mano!.resultado);
  }

  elegirEjeMano(e: EjeGiro): void {
    if (!this.conEncaje) return this.elegirEje(e);
    this.mano!.elegirEje(e);
    this.publicarMano();
  }

  /** «Suelto» del botón: queda puesto hasta tocarlo otra vez o soltar la pieza. */
  alternarSuelto(): void {
    this.sueltoFijo = !this.sueltoFijo;
    this.ponerSuelto();
  }

  protected ponerSuelto(): void {
    if (!this.mano) return;
    const si = this.sueltoFijo || this.sueltoAlt;
    if (si === this.mano.suelto) return;
    this.mano.ponerSuelto(si);
    if (this.conEncaje) this.mostrarMano(this.mano.resultado);
  }

  /** «Unir a mano» de Más: suelta la pieza y abre Conectar · Unir. */
  unirAMano(): void {
    this.elegir(null);
    this.sel.abrirHerramienta('conectar', 'unir');
  }

  /** El vehículo con la pieza en la mano puesta, para las cifras de antes y después; null si no hay pieza que quepa. */
  get diferenciaDeMano(): DiferenciaStats | null {
    const g = this.modelo.vista as GrafoVehiculo;
    return this.conMano && this.candidata?.valida ? diferenciaGrafos(g, grafoConMano(g, this.candidata), this.def) : null;
  }

  /** La mano sigue a un punto de una cara elegido con el teclado, como si el dedo lo tocara de frente. */
  protected seguirSuperficie(s: SuperficieBajoPuntero): void {
    const n = new Vector3(...s.normal).normalize();
    const origen = new Vector3(...s.punto).addScaledVector(n, 0.5);
    this.mostrarMano(this.mano!.apuntar({ rayo: { origen: [origen.x, origen.y, origen.z], dir: [-n.x, -n.y, -n.z] }, metrosPorPx: () => 0 }));
  }

  /** Sobre qué se apoya la pieza y, en una Cinta, a qué velocidad va su lona. `corta`: sin decir que un costado derecho está a 90°. */
  protected notaDe(c: Candidata, corta = false): string | null {
    const g = this.modelo.vista;
    const notas: string[] = [];
    const enc = (c as CandidataEncaje).encaje;
    if (enc) {
      const sobre = g.piezas.find((x) => x.uid === enc.superficie.pieza);
      const nombre = sobre?.nombre ?? (sobre ? (this.def(sobre.tipo)?.nombre ?? sobre.tipo) : '');
      // BL-T10-CIERRE (BL-F10-VIVO 6): el ángulo es el de la cara con el suelo (el de su normal con la vertical), dicho así para que no se lea al revés.
      const inclinada = enc.inclinacionGrados > 0.5 && enc.inclinacionGrados < 179.5 && !(corta && Math.abs(enc.inclinacionGrados - 90) < 0.5) ? ` · inclinada como la cara: ${String(enc.inclinacionGrados).replace('.', ',')}° sobre el suelo` : '';
      notas.push(`Sobre ${nombre}${enc.esculpida ? ' (esculpida)' : ''} · ${enc.libre ? 'unida en un punto libre' : 'en su punto fijo'}${inclinada}`);
    }
    // F12 (BL-T12-ARREGLOS, `Cinta.md` C2): se dice la velocidad de la lona de la Cinta.
    const dc = this.def(c.pieza.tipo)?.cinta;
    if (dc) {
      const vl = c.pieza.cinta?.velocidadMs ?? dc.porDefectoMs;
      notas.push(`Velocidad de la lona ${Number.isFinite(vl) ? `${vl.toFixed(1).replace('.', ',')} m/s` : '— (la velocidad no es un número)'}`);
    }
    return notas.length ? notas.join(' · ') : null;
  }

  /** Tras poner una pieza que sigue en la mano: la próxima empieza sin sitio, con el mismo giro. */
  protected volverALaMano(): void {
    this.mano?.alejar();
    this.cursorQuieto = null;
    this.escena.mostrarGemela(null, undefined, false);
    this.escena.mostrarApoyo(null);
    this.publicarMano();
  }

  protected avisarEncaje(c: Candidata, guia: GuiaEncaje): void {
    if (papelDeTransmision(c.pieza.tipo) && this.alUnirTransmision) return this.alUnirTransmision(c.pieza.uid, c.pieza.posicion);
    const u = c.uniones[0];
    const agarre = this.caraDe(c.objetivo!.pieza, c.objetivo!.punto);
    const cara = agarre as CaraPuesta | null;
    const donde: Vec3 = u?.ancla ?? (cara ? [cara.centro.x, cara.centro.y, cara.centro.z] : c.pieza.posicion);
    this.pantallaMano?.alEncajar({ pieza: c.pieza.uid, con: c.objetivo!.pieza, nombreCon: nombreCortoDe(this.modelo.vista as GrafoVehiculo, this.def, c.objetivo!.pieza), donde, guia });
  }
}
