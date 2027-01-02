// Taller de motores (F21) · la pantalla: pestañas con los controles, el motor en 3D, las cifras con su curva y los mandos. HTML y CSS sobre el lienzo (D-3).
import { conectarTeclasMotor, type AccionMotor, type EjeMotor } from '../entrada/taller-motores';
import { DE_FABRICA, MARCHAS_MAX, RANGOS, RANGO_MARCHA, admiteOrden, copiar, despiertos, esGiratoria, esOpuesto, esRotativo, esTriangulo, llevaTurbo, llevaValvulas, normalizar, type ConfigMotor, type Rango } from './modelo';
import { trompoNm } from './giratoria';
import { humoDe } from './emisiones';
import { HP_POR_KW, calcular, hpDe, fmt, presionBar, type ResultadoMotor } from './calculo';
import { Marcha, SE_SOLTO, type Suceso } from './marcha';
import { rpmFlota } from './valvulas';
import { EscenaMotor } from './escena';
import { SonidoMotor, type Lugar } from './sonido';
import { configSonido } from './a-sonido';
import { encendidos, ordenesPosibles, seguidos } from './encendido';
import { AIRES, MEZCLAS, PERILLAS, mezclaDe, type ClaveAire, type ClavePerilla, type IdMezcla } from './caracter';
import { CrearSonido } from './crear-sonido';
import type { Manejar } from './manejar/manejar';
import { TONO_NORMAL, copiarTono, type Receta, type Tono } from './receta';
import { Sensacion } from './sensacion';
import { Juez, RETOS } from './retos';
import { llevaElectrico } from './electrico';
import { MODIFICACIONES, efecto, motorAlAzar, parTopeNm, transmisionALaMedida } from './modificaciones';
import { CAJAS } from './transmision/cajas';
import { masaTransmisionKg, peorCaso, velocidadCriticaRpm } from './transmision';
import { Vibracion, sacudidaG } from './vibracion';
import { Latido } from './latido';
import { Medidor } from './medidor';
import { HTML_BANDA, HTML_COPIAR, IdaYVuelta } from './ida-y-vuelta';
import { FAMILIAS, FICHAS, texto, type Campo, type CampoNumero, type IdFicha } from './fichas';
import { conCaja, conMotor, guardarAjustes, guardarCajas, guardarMios, guardarRetos, guardarTono, guardarUltimo, leerAjustes, leerCajas, leerMios, leerRetos, leerTonos, leerUltimo, soloCaja } from './guardados';

const almacen = (() => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
})();

const esc = (s: string) => s.replace(/[&<>"']/g, (x) => `&#${x.charCodeAt(0)};`);
const $ = <T extends Element = HTMLElement>(s: string, en: ParentNode = document) => en.querySelector<T>(s)!;

const HTML = `
<header class="tm-cab">
  ${HTML_BANDA}
  <a class="tm-boton" id="tm-blocky" href="./index.html" aria-label="Volver al taller de Blocky">← Blocky</a>
  <h1 class="tm-titulo">Taller de motores</h1>
  <button class="tm-boton tm-fuerte" data-a="manejar">Manejar</button>
  <button class="tm-boton" data-cs="entrar">Crear sonido</button>
  <label class="tm-nombre"><span>Nombre</span><input id="tm-nombre" maxlength="40" autocomplete="off"></label>
  <button class="tm-boton" data-a="guardar">Guardar</button>
  <button class="tm-boton tm-fuerte" data-a="carro" title="Guarda este motor y abre Blocky con él en la mano (V)"><span class="largo">Ponlo en un carro</span><span class="corto" aria-hidden="true">Al carro</span></button>
</header>
<span class="tm-dicho" role="status" id="tm-dicho"></span>
<section class="tm-panel" aria-label="Piezas del motor">
  <div class="tm-tabs" role="tablist" aria-label="Partes del motor">${FICHAS.map((f) => `<button role="tab" id="tab-${f.id}" aria-controls="tm-ficha" data-ficha="${f.id}">${f.nombre}</button>`).join('')}</div>
  <div class="tm-ficha" id="tm-ficha" role="tabpanel" tabindex="-1"></div>
</section>
<section class="tm-vista" aria-label="El motor en 3D">
  <canvas id="tm-lienzo" aria-label="Motor en 3D: arrastra para girarlo, pellizca o usa la rueda para acercarlo"></canvas>
  <div class="tm-sobre">
    <button class="tm-boton" data-a="cerrado" aria-pressed="false">Ver cerrado</button>
    <button class="tm-boton" data-a="lento" aria-pressed="false" title="Cámara lenta (L)">Cámara lenta</button>
    <button class="tm-boton" data-a="comparar" aria-pressed="false" title="Comparar con el de antes (C)" disabled>A/B</button>
    <button class="tm-boton" data-a="fijar" aria-pressed="false" title="Fijar las vueltas (F)">Fijar vueltas</button>
    <button class="tm-boton" data-a="llamas" aria-pressed="false" title="Modo llamas (G)">Modo llamas</button>
    <button class="tm-boton" data-a="limite" aria-pressed="false" title="Quitar o poner el limitador de vueltas (X)">Sin límite</button>
    <span id="tm-lento" class="tm-nota"></span>
    <p id="tm-reto" class="tm-reto" hidden></p>
  </div>
  <button class="tm-nitro tm-pedal" id="tm-nitro" data-eje="nitroso" hidden aria-label="Óxido nitroso: mantén apretado (tecla N)" aria-pressed="false"><i></i><span>Nitro</span></button>
  <div class="tm-bateria" id="tm-bateria" hidden><span>Batería <b id="tm-carga">100</b> %</span><meter id="tm-celdas" min="0" max="1" low="0.2" optimum="1" value="1" aria-label="Carga de la batería"></meter><span id="tm-ayuda"></span></div>
  <div class="tm-roto" id="tm-roto" hidden role="alert"><strong id="tm-que">¡Se rompió!</strong><p id="tm-causa"></p><button class="tm-boton tm-fuerte" data-a="reparar">Reparar</button></div>
</section>
<section class="tm-cifras" aria-label="Lo que da este motor">
  <ul id="tm-avisos"></ul>
  <figure class="tm-curva"><figcaption><b class="par">Par</b> y <b class="pot">potencia</b> según las vueltas <span id="tm-solo" hidden>· finas, sin la ayuda eléctrica</span> <span id="tm-antes" hidden>· a rayas, antes del cambio</span></figcaption><svg id="tm-curva" role="img" aria-label="Curva de par y potencia"></svg></figure>
  <dl id="tm-cifras"></dl>
</section>
<section class="tm-mandos" aria-label="Mandos">
  <div class="tm-llave"><button class="tm-encender" data-a="encender">Encender</button><span class="tm-nota">Tecla R</span></div>
  <svg class="tm-reloj" id="tm-reloj" viewBox="0 0 220 176" role="img" aria-label="Cuentavueltas"></svg>
  <div class="tm-lecturas">
    <p><b id="tm-kmh">0</b> <span>km/h</span></p>
    <p id="tm-lbar" hidden><b id="tm-bar">0,0</b> <span>bar de presión</span></p>
    <p class="tm-dano" id="tm-ldano" hidden><span>Castigo</span><meter id="tm-dano" min="0" max="1" high="0.6" optimum="0" value="0"></meter></p>
    <p id="tm-prueba" class="tm-nota"></p>
  </div>
  <div class="tm-caja">
    <div class="tm-cambios"><button class="tm-boton" data-a="bajar" aria-label="Bajar marcha (flecha izquierda)">−</button><output id="tm-marcha" aria-label="Marcha">N</output><button class="tm-boton" data-a="subir" aria-label="Subir marcha (flecha derecha)">+</button></div>
    <button class="tm-boton" data-a="auto" aria-pressed="true">Caja automática</button>
    <button class="tm-boton" data-a="salida" title="Tecla T">Salida a fondo</button>
  </div>
  <div class="tm-pedales">
    <div class="tm-pedal tm-freno" data-eje="freno" role="slider" tabindex="0" aria-label="Freno (flecha abajo)" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i></i><span>Freno</span></div>
    <div class="tm-pedal" data-eje="gas" role="slider" tabindex="0" aria-label="Acelerador (flecha arriba o espacio)" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i></i><span>Gas</span></div>
  </div>
</section>`;

/** Cómo se le dice a cada suceso al medir los cortes. */
const AL_MEDIR: Partial<Record<Suceso, string>> = { arranque: 'girar la llave', enciende: 'encender', mete: 'meter la marcha', saca: 'poner punto muerto', 'cambio-sube': 'subir de marcha', 'cambio-baja': 'bajar de marcha', revienta: 'romperse', 'rompe-tren': 'romperse la transmisión' };

export class Pantalla {
  private c: ConfigMotor = leerUltimo(almacen);
  private r: ResultadoMotor;
  private antes: ResultadoMotor | null = null;
  private antesHasta = 0;
  /** Sacudida del bloque, en g: la de ahora y la de antes del cambio. */
  private gAhora = 0;
  private gAntes: number | undefined;
  private readonly m: Marcha;
  private readonly escena: EscenaMotor;
  private readonly sonido = new SonidoMotor();
  /** Un solo estado para lo que se oye, lo que tiembla y lo que se ve. */
  private readonly sensacion = new Sensacion();
  private readonly vibracion = new Vibracion();
  private readonly medidor = new Medidor();
  private readonly latido = new Latido();
  private medida = '';
  private readonly calma = window.matchMedia('(prefers-reduced-motion: reduce)');
  private readonly ajustes = leerAjustes(almacen);
  private ficha: IdFicha = 'motores';
  /** Qué motores de fábrica se ven en la lista; vacía, todos. */
  private familia = '';
  /** Los motores de antes de cada cambio, para deshacer. */
  private pila: ConfigMotor[] = [];
  private mios = leerMios(almacen);
  private cajas = leerCajas(almacen);
  private rehacer = false;
  /** El motor que viene es otro: su escape está frío. */
  private otroMotor = false;
  private readonly juez = new Juez();
  private hechos = leerRetos(almacen);
  /** A: el motor como se cargó. `tuyo` guarda el cambiado mientras se oye el A. */
  private original: ConfigMotor = copiar(this.c);
  private tuyo: ConfigMotor | null = null;
  private cuadroPrevio = 0;
  private medirVista = (): void => {};
  private marchaPintada = '';
  private readonly raiz: HTMLElement;
  private readonly crear: CrearSonido;
  /** Copiar, pegar y llevar el motor a un vehículo. */
  private readonly ida: IdaYVuelta;
  /** El simulador: se baja aparte, la primera vez que se pide. */
  private manejar: Manejar | null = null;

  constructor(raiz: HTMLElement) {
    this.raiz = raiz;
    raiz.innerHTML = HTML;
    this.r = calcular(this.c);
    this.m = new Marcha(this.c);
    this.crear = this.armarCrear();
    this.ida = this.armarIda();
    const lienzo = $<HTMLCanvasElement>('#tm-lienzo');
    this.escena = new EscenaMotor(lienzo);
    const caja = $('.tm-vista');
    /** Hasta dónde bajan los botones de encima, con sitio para el renglón de las vueltas. En «Crear sonido» van en las esquinas, donde el motor no llega. */
    const tapa = () => Math.max(0, ...[...caja.querySelectorAll<HTMLElement>('.tm-sobre > button, .cs-mic > button')].map((b) => (!b.offsetHeight ? 0 : b.closest('.cs-mic') ? b.offsetTop : b.offsetTop + b.offsetHeight + 34)));
    this.medirVista = () => this.escena.medir(caja.clientWidth, caja.clientHeight, tapa());
    const mide = new ResizeObserver(() => {
      if (this.manejar?.abierto) return;
      this.medirVista();
      this.pintarCurva();
    });
    mide.observe(caja);
    mide.observe($('#tm-curva'));
    this.medirVista();
    this.sonido.ponerVolumen(this.ajustes.volumen);
    this.sonido.ponerLugar(this.ajustes.lugar);
    $<HTMLInputElement>('#tm-nombre').value = this.c.nombre;
    this.conectar();
    this.abrir('motores');
    this.aplicar(true);
    this.ida.empezar();
    requestAnimationFrame((t) => this.cuadro(t));
    // El sonido se arma cuando la pantalla ya se ve, antes de que haga falta.
    window.setTimeout(() => this.sonido.preparar(), 250);
  }

  /** «Crear sonido» usa este mismo motor, su sonido y su dibujo. */
  private armarCrear(): CrearSonido {
    return new CrearSonido({
      raiz: this.raiz,
      m: this.m,
      sonido: this.sonido,
      ajustes: this.ajustes,
      almacen,
      c: () => this.c,
      r: () => this.r,
      cambiar: (cambio, repintar) => this.cambiar(cambio, repintar),
      poner: (r) => this.ponerReceta(r),
      sonar: () => this.sonar(),
      campo: (x) => this.htmlCampo(x),
      deslizador: (...x) => this.deslizador(...x),
      alCambiar: (abierto) => {
        // Las fichas repiten los mismos controles: mientras tanto se quitan.
        if (abierto) $('#tm-ficha').innerHTML = '';
        this.m.fijar(null);
        this.pintarFijo();
        this.escena.verTren(false);
        this.escena.verNumeros(false);
        this.aplicar(false);
        if (abierto) return;
        $<HTMLInputElement>('#tm-nombre').value = this.c.nombre;
        this.pintarComparar();
        this.abrir(this.ficha);
      },
    });
  }

  private armarIda(): IdaYVuelta {
    return new IdaYVuelta({
      raiz: this.raiz,
      c: () => this.c,
      tono: () => copiarTono(this.ajustes),
      mios: () => {
        const tonos = leerTonos(almacen);
        return this.mios.map((c) => ({ c, tono: tonos[c.nombre] ?? null }));
      },
      guardar: () => this.guardar(),
      poner: (c, tono) => this.cargar(c, tono ?? undefined),
      traer: (c, tono) => {
        this.mios = conMotor(this.mios, c);
        const listo = guardarMios(almacen, this.mios) && guardarTono(almacen, c.nombre, copiarTono(tono ?? TONO_NORMAL));
        this.cargar(c, tono ?? undefined);
        return listo;
      },
      decir: (t) => this.decir(t),
    });
  }

  // — Manejar —
  private async irAManejar(b: HTMLButtonElement): Promise<void> {
    b.disabled = true;
    // Antes de bajar nada: el navegador solo deja sonar si se pide en el mismo toque.
    void this.sonido.despertar();
    try {
      if (!this.manejar) {
        const { Manejar } = await import('./manejar/manejar');
        this.manejar = new Manejar({
          raiz: this.raiz,
          m: this.m,
          sonido: this.sonido,
          escena: this.escena,
          almacen,
          c: () => this.c,
          r: () => this.r,
          calma: () => this.calma.matches,
          volumen: (v) => {
            if (v !== undefined) {
              this.ajustes.volumen = v;
              this.sonido.ponerVolumen(v);
              guardarAjustes(almacen, this.ajustes);
            }
            return this.ajustes.volumen;
          },
          reparar: () => this.reparar(),
          sonar: () => this.sonar(),
          alCambiar: (abierto) => this.alManejar(abierto),
        });
      }
      await this.manejar.entrar();
    } catch (e) {
      console.error(e);
      this.manejar?.salir();
      this.decir('No se pudo abrir la pista. Revisa la conexión y prueba otra vez.');
    } finally {
      b.disabled = false;
    }
  }

  private alManejar(abierto: boolean): void {
    this.raiz.classList.toggle('manejando', abierto);
    this.saleEn = 0;
    this.pintarFijo();
    if (abierto) return;
    this.cuadroPrevio = 0;
    this.medirVista();
    this.pintarFicha();
    $('[data-a="manejar"]').focus({ preventScroll: true });
  }

  private ponerReceta({ c, tono }: Receta): void {
    const igual = JSON.stringify(c) === JSON.stringify(this.c);
    Object.assign(this.ajustes, copiarTono(tono));
    if (igual) return this.sonar();
    this.tuyo = null;
    this.c = copiar(c);
    this.aplicar(false);
  }

  // — Cambios del motor —
  /** Recuerda cómo era antes de tocar, para decir cuánto ganó o perdió. Un arrastre entero cuenta como un solo cambio. */
  private recordar(): void {
    const ya = performance.now();
    if (ya > this.antesHasta) {
      [this.antes, this.gAntes] = [this.r, this.gAhora];
      this.pila = [...this.pila.slice(-29), copiar(this.c)];
    }
    this.antesHasta = ya + 1500;
  }

  private cambiar(cambio: Partial<ConfigMotor>, repintar = false): void {
    this.recordar();
    // Tocar una pieza mientras suena el A empieza una versión nueva desde ahí.
    this.tuyo = null;
    // Otro bloque u otro cigüeñal trae su propio orden.
    const otro = !cambio.orden && (['disposicion', 'cilindros', 'ciclo', 'ciguenal'] as const).some((k) => cambio[k] !== undefined && cambio[k] !== this.c[k]);
    this.c = normalizar({ ...this.c, ...(otro ? { orden: [] } : null), ...cambio });
    this.aplicar(false);
    this.pintarComparar();
    if (repintar) this.pintarFicha();
  }

  private cargar(c: ConfigMotor, tono?: Tono): void {
    // Uno guardado con su sonido lo trae puesto; con los demás vuelve el de siempre.
    if (tono) this.ajustes.general ??= copiarTono(this.ajustes);
    const pon = tono ?? this.ajustes.general;
    if (!tono) this.ajustes.general = null;
    if (pon) {
      Object.assign(this.ajustes, copiarTono(pon));
      guardarAjustes(almacen, this.ajustes);
    }
    this.otroMotor = true;
    this.antes = null;
    this.gAntes = undefined;
    this.antesHasta = 0;
    this.c = copiar(normalizar(c));
    this.original = copiar(this.c);
    this.tuyo = null;
    this.pila = [];
    this.juez.elegir(null);
    this.pintarReto();
    this.pintarComparar();
    $<HTMLInputElement>('#tm-nombre').value = this.c.nombre;
    if (this.m.estado === 'roto' || this.m.trenRoto) this.reparar();
    this.m.fijar(null);
    this.pintarFijo();
    this.m.pedirMarcha(0);
    // El tiempo de la salida era del motor de antes.
    this.m.terminarPrueba();
    this.m.prueba = null;
    this.aplicar(true);
  }

  // — Comparar: el mismo motor antes y después, a las mismas vueltas —
  private comparar(): void {
    if (this.tuyo) [this.c, this.tuyo] = [this.tuyo, null];
    else if (this.distinto()) [this.tuyo, this.c] = [this.c, copiar(this.original)];
    else return this.decir('Cambia una pieza y podrás compararlo con el de antes.');
    this.antes = null;
    this.gAntes = undefined;
    this.antesHasta = 0;
    this.aplicar(true);
    this.pintarComparar();
    this.decir(this.tuyo ? 'Suena A: como estaba.' : 'Suena B: con tus cambios.');
  }

  private distinto(): boolean {
    const sinNombre = (c: ConfigMotor) => JSON.stringify({ ...c, nombre: '' });
    return sinNombre(this.original) !== sinNombre(this.c);
  }

  private pintarComparar(): void {
    const b = $<HTMLButtonElement>('[data-a="comparar"]');
    b.disabled = !this.tuyo && !this.distinto();
    b.setAttribute('aria-pressed', String(this.tuyo !== null));
    b.textContent = this.tuyo ? 'A: el de antes' : b.disabled ? 'A/B' : 'B: el tuyo';
  }

  private fijar(): void {
    const { m } = this;
    if (m.fijo !== null) m.fijar(null);
    else if (m.estado === 'encendido') m.fijar(m.rpm > this.r.rpmRalenti * 1.5 ? Math.round(m.rpm / 100) * 100 : Math.round((this.c.rpmCorte * 0.6) / 100) * 100);
    else return this.decir('Enciéndelo primero.');
    this.pintarFijo();
  }

  private pintarModos(): void {
    $('[data-a="limite"]').setAttribute('aria-pressed', String(!this.c.limitador));
    $('[data-a="llamas"]').setAttribute('aria-pressed', String(this.c.llamas && this.c.combustible !== 'diesel'));
  }

  private pintarFijo(): void {
    const b = $('[data-a="fijar"]');
    b.setAttribute('aria-pressed', String(this.m.fijo !== null));
    b.textContent = this.m.fijo !== null ? 'Soltar' : 'Fijar vueltas';
  }

  // — Modificar de un toque —
  private htmlModificar(): string {
    return `<div class="tm-fila"><button class="tm-boton tm-fuerte" data-a="azar">Sorpréndeme</button><button class="tm-boton" data-a="deshacer" ${this.pila.length ? '' : 'disabled'}>Deshacer</button></div>
      <p class="tm-nota">Toca una y óyela. Se pueden repetir. «Sorpréndeme» inventa un motor entero.</p>
      <ul class="tm-lista">${MODIFICACIONES.map((m) => {
        const e = efecto(this.c, m);
        const hp = !e ? '' : m.id === 'nitroso' ? 'con el botón Nitro' : Math.abs(e.hp) < 1 ? 'misma fuerza' : `<i class="${e.hp > 0 ? 'mejor' : 'peor'}">${e.hp > 0 ? '+' : ''}${fmt(e.hp)} hp</i>`;
        return `<li><button class="tm-motor" id="mod-${m.id}" data-mod="${m.id}" ${e ? '' : 'disabled'}><b>${texto(m.nombre, this.c)}</b><small>${texto(m.dice, this.c)}${e ? ` · ${hp}${e.peligro ? ' · <i class="peor">se puede romper</i>' : ''}` : ' · ya no se puede más'}</small></button></li>`;
      }).join('')}</ul>`;
  }

  private modificar(id: string): void {
    const cambio = MODIFICACIONES.find((m) => m.id === id)!.hace(this.c);
    if (!cambio) return;
    // Cada toque es un cambio aparte, aunque vengan seguidos.
    this.antesHasta = 0;
    this.cambiar(cambio, true);
  }

  private deshacer(): void {
    const c = this.pila.pop();
    if (!c) return;
    this.antes = null;
    this.gAntes = undefined;
    this.antesHasta = 0;
    this.tuyo = null;
    this.c = c;
    this.aplicar(true);
    this.pintarComparar();
  }

  // — Retos —
  private htmlRetos(): string {
    const n = RETOS.filter((r) => this.hechos.includes(r.id)).length;
    return `<h2>Retos: ${n} de ${RETOS.length}</h2><p class="tm-nota">Toca uno: carga su motor y tú lo cambias hasta lograrlo.</p>
      <ul class="tm-lista">${RETOS.map((r) => {
        const va = this.juez.elegido === r;
        return `<li><button class="tm-motor" data-reto="${r.id}" aria-pressed="${va}"><b>${this.hechos.includes(r.id) ? '✓ ' : ''}${r.nombre}</b><small>${r.pide}${va ? `<br>Pista: ${r.pista}` : ''}</small></button></li>`;
      }).join('')}</ul>`;
  }

  private elegirReto(id: string): void {
    const r = RETOS.find((x) => x.id === id)!;
    if (this.juez.elegido === r) this.juez.elegir(null);
    else {
      this.cargar({ ...DE_FABRICA.find((f) => f.id === r.empieza.fabrica)!.config, ...r.empieza.cambios });
      this.juez.elegir(r);
    }
    this.pintarReto();
    this.pintarFicha();
  }

  private pintarReto(): void {
    const r = this.juez.elegido;
    const p = $('#tm-reto');
    p.hidden = !r;
    p.textContent = r ? `Reto: ${r.pide}` : '';
  }

  private lograr(id: string): void {
    const r = RETOS.find((x) => x.id === id)!;
    if (!this.hechos.includes(id)) this.hechos = [...this.hechos, id];
    guardarRetos(almacen, this.hechos);
    this.pintarReto();
    if (this.ficha === 'retos') this.pintarFicha();
    this.decir(`¡Reto logrado! ${r.nombre}.`);
  }

  private criticaRpm = 1e9;
  /** El de siempre, para la próxima vez. El de un vehículo que se está cambiando no lo reemplaza. */
  private recordarUltimo(): void {
    if (!this.ida.editando) guardarUltimo(almacen, this.c);
  }

  private aplicar(todo: boolean): void {
    this.criticaRpm = velocidadCriticaRpm(this.c);
    this.pintarModos();
    // Afinando el sonido no se rompe nada.
    this.r = this.m.configurar(this.crear.abierto ? { ...this.c, irrompible: true } : this.c);
    this.vibracion.configurar(this.c, this.r);
    this.sonar(true);
    this.rehacer = true;
    this.recordarUltimo();
    this.pintarCifras();
    this.pintarCurva();
    this.pintarReloj();
    this.pintarAguante();
    if (todo) this.pintarFicha();
  }

  /** `pieza`: cambió el motor, no solo cómo se oye. */
  private sonar(pieza = false): void {
    const a = this.ajustes;
    this.sonido.configurar(configSonido(this.c, this.r, a.perillas, a.mezcla, a.aires, this.manejar?.abierto ? { ...this.crear.mesa, microfono: this.manejar.microfono } : this.crear.mesa, a.toque));
    this.crear.hubo(pieza);
  }

  // — Fichas —
  private abrir(id: IdFicha): void {
    this.ficha = id;
    for (const b of this.raiz.querySelectorAll<HTMLElement>('[data-ficha]')) {
      const si = b.dataset.ficha === id;
      b.setAttribute('aria-selected', String(si));
      b.tabIndex = si ? 0 : -1;
    }
    $('#tm-ficha').setAttribute('aria-labelledby', `tab-${id}`);
    $('#tm-ficha').scrollTop = 0;
    this.pintarFicha();
    this.escena.verTren(id === 'caja' || id === 'ruedas');
    this.escena.verNumeros(id === 'encendido');
    this.elegido = null;
  }

  private htmlCampos(): string {
    const f = FICHAS.find((x) => x.id === this.ficha)!;
    const html = f.campos.filter((x) => !x.si || x.si(this.c)).map((x) => this.htmlCampo(x)).join('');
    return html || (f.vacia ? `<p class="tm-nota">${esc(texto(f.vacia, this.c))}</p>` : '');
  }

  private pintarFicha(): void {
    if (this.crear.abierto) return this.crear.pintar();
    const caja = $('#tm-ficha');
    const foco = (document.activeElement as HTMLElement | null)?.id;
    if (this.ficha === 'motores') caja.innerHTML = this.htmlMotores();
    else if (this.ficha === 'modificar') caja.innerHTML = this.htmlModificar();
    else if (this.ficha === 'retos') caja.innerHTML = this.htmlRetos();
    else if (this.ficha === 'sonido') caja.innerHTML = this.htmlSonido();
    else caja.innerHTML = (this.ficha === 'caja' ? this.htmlCajas() : this.ficha === 'encendido' ? this.htmlEncendido() : this.ficha === 'ruedas' ? '<div id="tm-aguante"></div>' : '') + this.htmlCampos() + (this.ficha === 'caja' ? this.htmlMarchas() : '');
    this.pintarAguante();
    if (foco && foco !== 'tm-ficha') document.getElementById(foco)?.focus({ preventScroll: true });
  }

  private htmlMotores(): string {
    const tarjeta = (c: ConfigMotor, resumen: string, dato: string, borrar = '') =>
      `<li><button class="tm-motor" ${dato} aria-pressed="${c.nombre === this.c.nombre}"><b>${esc(c.nombre)}</b><small>${esc(resumen)}</small></button>${borrar}</li>`;
    const tonos = leerTonos(almacen);
    const mios = this.mios.map((c, i) => {
      const r = calcular(c);
      return tarjeta(c, `${fmt(r.cilindradaCm3 / 1000, 1)} L · ${fmt(hpDe(r))} hp${c.nombre in tonos ? ' · con su sonido' : ''}`, `data-mio="${i}"`, `<button class="tm-boton tm-quitar" data-quitar="${i}" aria-label="Quitar ${esc(c.nombre)}">✕</button>`);
    });
    return `<h2>Mis motores</h2>${mios.length ? `<ul class="tm-lista">${mios.join('')}</ul>` : '<p class="tm-nota">Cambia lo que quieras, ponle nombre y toca «Guardar».</p>'}${HTML_COPIAR}
      <h2>Para empezar</h2>
      <div class="tm-fila tm-familias">${[{ id: '', nombre: 'Todos', es: () => true }, ...FAMILIAS].map((x) => `<button class="tm-boton" id="familia-${x.id}" data-familia="${x.id}" aria-pressed="${x.id === this.familia}">${x.nombre} <small>${DE_FABRICA.filter((f) => x.es(f.config)).length}</small></button>`).join('')}</div>
      <ul class="tm-lista">${DE_FABRICA.map((f, i) => (!this.familia || FAMILIAS.find((x) => x.id === this.familia)!.es(f.config) ? tarjeta(f.config, f.resumen, `data-fabrica="${i}"`) : '')).join('')}</ul>`;
  }

  private deslizador(id: string, nombre: string, valor: number, r: Rango, unidad: string, dec: number, nota: string): string {
    return `<div class="tm-campo"><label for="${id}">${nombre}</label><output id="${id}-v">${fmt(valor, dec)} ${unidad}</output>
      <div class="tm-desliza"><button class="tm-boton" data-paso="-1" data-de="${id}" aria-label="Bajar ${nombre}">−</button><input type="range" id="${id}" min="${r.min}" max="${r.max}" step="${r.paso}" value="${valor}"><button class="tm-boton" data-paso="1" data-de="${id}" aria-label="Subir ${nombre}">+</button></div>
      <p class="tm-nota">${nota}</p></div>`;
  }

  private htmlCampo(x: Campo): string {
    if (x.tipo === 'numero') return this.deslizador(`c-${x.clave}`, texto(x.nombre, this.c), this.c[x.clave], RANGOS[x.clave], x.unidad, x.decimales, texto(x.nota, this.c));
    if (x.tipo === 'sino') return `<div class="tm-campo"><label class="tm-sino"><input type="checkbox" id="c-${x.clave}" ${this.c[x.clave] ? 'checked' : ''}><span>${x.nombre}</span></label><p class="tm-nota">${texto(x.nota, this.c)}</p></div>`;
    const v = this.c[x.clave];
    return `<fieldset class="tm-campo"><legend>${texto(x.nombre, this.c)}</legend><div class="tm-opciones">${x.opciones(this.c).map((o) => `<label><input type="radio" name="c-${x.clave}" id="c-${x.clave}-${o.valor}" value="${o.valor}" ${o.valor === v ? 'checked' : ''}><span>${o.texto}</span></label>`).join('')}</div><p class="tm-nota">${x.nota(this.c)}</p></fieldset>`;
  }

  // — En qué orden encienden y cuáles duermen —
  /** El lugar tocado del orden: el siguiente que se toque cambia con él. */
  private elegido: number | null = null;

  private htmlEncendido(): string {
    const { c, r } = this;
    const es = encendidos(c);
    const rotor = esRotativo(c);
    const [uno, varios] = rotor ? ['rotor', 'rotores'] : ['cilindro', 'cilindros'];
    const dos = es.some((e) => e.bancada);
    const enH = c.disposicion === 'h';
    const lado = (b: 0 | 1) => (enH ? (b ? 'de abajo' : 'de arriba') : b ? 'derecho' : 'izquierdo');
    const van = despiertos(c);
    const posibles = ordenesPosibles(c);
    const suyo = encendidos({ ...c, orden: [] });
    const este = posibles.find((o) => (o.orden.length ? o.orden : suyo.map((e) => e.numero)).join() === es.map((e) => e.numero).join());
    const corre = seguidos(es);
    const orden = !admiteOrden(c)
      ? `<h2>Orden de encendido</h2><p class="tm-nota">${c.ciguenal === 'juntos' ? 'Con el cigüeñal «Todos juntos» no hay orden: explotan a la vez.' : c.disposicion === 'radial' ? `En una estrella todos cuelgan del mismo muñón: enciende uno sí y uno no, y no se puede cambiar.${esGiratoria(c) ? ' Como el muñón no se mueve, todas las explosiones pasan arriba, en el mismo lugar.' : ''}` : esTriangulo(c) ? 'Cada muñón mueve pistones de dos filas: el orden sale de cómo cierran los tres cigüeñales, y no se puede cambiar.' : `Con menos de tres ${varios} no hay qué ordenar.`}</p>`
      : `<h2>Orden de encendido</h2><p class="tm-nota">Toca dos para cambiarlos de lugar. El cigüeñal se forja otra vez para ese orden, así que también cambia cuánto se sacude.</p>
      <div class="tm-orden" role="group" aria-label="Orden de encendido">${es.map((e, i) => `<button class="tm-boton${e.bancada ? ' der' : ''}${e.duerme === 'siempre' ? ' duerme' : ''}" id="o-${i}" data-lugar="${i}" aria-pressed="${this.elegido === i}" aria-label="Lugar ${i + 1}: ${uno} ${e.numero}${dos ? `, lado ${lado(e.bancada)}` : ''}">${e.numero}</button>`).join('')}</div>
      <p class="tm-nota">${dos ? `${enH ? 'Los del cigüeñal de arriba van arriba; los del otro, abajo.' : 'Arriba, el lado izquierdo; abajo, el derecho.'} ${corre > 1 ? `Hasta ${corre} golpes seguidos por el mismo lado: ${corre > 2 ? 'ráfagas' : 'ronquea'}.` : 'Un golpe por lado: suena parejo.'} ` : ''}Desbalance: <b>${fmt(sacudidaG(c, r.masaKg, c.rpmCorte), 1)} g</b> en el corte.</p>
      <div class="tm-fila" role="group" aria-label="Órdenes con nombre">${posibles.map((o) => `<button class="tm-boton" id="orden-${o.id}" data-orden="${o.id}" aria-pressed="${este === o}">${o.nombre}</button>`).join('')}<button class="tm-boton" id="orden-azar" data-orden="azar">Al azar</button></div>
      <p class="tm-nota">${este ? este.nota : 'Orden tuyo.'}</p>`;
    const quien = [...es].sort((a, b) => a.numero - b.numero);
    const carretera = r.carretera;
    return `${orden}
      <h2>${rotor ? 'Rotores' : 'Cilindros'} despiertos: ${van} de ${c.cilindros}</h2><p class="tm-nota">Toca uno para desconectarlo: deja de quemar, pero sube y baja igual. Pierde fuerza y cojea.</p>
      <div class="tm-orden parejo" role="group" aria-label="Despiertos">${quien.map((e) => `<button class="tm-boton${e.duerme === 'siempre' ? ' duerme' : ''}" id="d-${e.numero}" data-dormir="${e.numero}" aria-pressed="${e.duerme !== 'siempre'}" aria-label="${uno} ${e.numero}: ${e.duerme === 'siempre' ? 'desconectado' : 'despierto'}" ${van === 1 && e.duerme !== 'siempre' ? 'disabled' : ''}>${e.numero}</button>`).join('')}</div>
      ${c.duermen.length ? '<button class="tm-boton" data-a="despertar">Despertar a todos</button>' : ''}
      <h2>En carretera</h2><p class="tm-nota">${carretera ? `A 100 km/h, en ${carretera.marcha}.ª y a ${fmt(carretera.rpm)} rpm: <b>${fmt(carretera.litros, 1)} L/100 km</b>${carretera.litros < carretera.sinDescanso - 0.05 ? `. Sin descanso serían ${fmt(carretera.sinDescanso, 1)}` : ''}. Estimado. Baja con menos cilindrada, menos peso y una última marcha más larga.` : 'No llega a sostener 100 km/h.'}</p>`;
  }

  private tocarLugar(i: number): void {
    if (this.elegido === null || this.elegido === i) {
      this.elegido = this.elegido === i ? null : i;
      return this.pintarFicha();
    }
    const orden = encendidos(this.c).map((e) => e.numero);
    [orden[i], orden[this.elegido]] = [orden[this.elegido]!, orden[i]!];
    this.elegido = null;
    this.antesHasta = 0;
    this.cambiar({ orden }, true);
  }

  private ponerOrden(id: string): void {
    this.elegido = null;
    this.antesHasta = 0;
    if (id === 'azar') {
      const orden = encendidos(this.c).map((e) => e.numero);
      for (let i = orden.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [orden[i], orden[j]] = [orden[j]!, orden[i]!];
      }
      return this.cambiar({ orden }, true);
    }
    this.cambiar({ orden: ordenesPosibles(this.c).find((o) => o.id === id)!.orden }, true);
  }

  private dormir(n: number): void {
    const { duermen } = this.c;
    this.antesHasta = 0;
    this.cambiar({ duermen: duermen.includes(n) ? duermen.filter((x) => x !== n) : [...duermen, n] }, true);
  }

  // — La caja, pieza aparte —
  private htmlCajas(): string {
    const c = this.c;
    const tarjeta = (nombre: string, resumen: string, dato: string, borrar = '') => `<li><button class="tm-motor" ${dato} aria-pressed="${nombre === c.nombreCaja}"><b>${esc(nombre)}</b><small>${esc(resumen)}</small></button>${borrar}</li>`;
    const mias = this.cajas.map((t, i) => tarjeta(t.nombreCaja, `${t.marchas.length} marchas · ${t.acople === 'embrague' ? 'embrague' : 'convertidor de par'}`, `data-caja-mia="${i}"`, `<button class="tm-boton tm-quitar" data-quitar-caja="${i}" aria-label="Quitar ${esc(t.nombreCaja)}">✕</button>`));
    return `<div class="tm-campo"><label for="k-nombre">Esta caja</label><input class="tm-texto" id="k-nombre" maxlength="40" autocomplete="off" value="${esc(c.nombreCaja)}"></div>
      <div class="tm-fila"><button class="tm-boton" data-a="guardar-caja">Guardar caja</button><button class="tm-boton" data-a="medida">A la medida del motor</button></div>
      <div id="tm-aguante"></div>
      <details class="tm-cajas"><summary>Ponerle otra caja</summary>${mias.length ? `<h2>Mis cajas</h2><ul class="tm-lista">${mias.join('')}</ul>` : ''}<h2>De fábrica</h2><ul class="tm-lista">${CAJAS.map((k, i) => tarjeta(k.config.nombreCaja, k.resumen, `data-caja="${i}"`)).join('')}</ul></details>`;
  }

  /** Cada pieza de la transmisión contra lo peor que le puede mandar este motor. */
  private pintarAguante(): void {
    const caja = document.getElementById('tm-aguante');
    if (!caja) return;
    const l = peorCaso(this.c, parTopeNm(this.c), this.c.rpmCorte);
    caja.innerHTML = `<h2>¿Aguanta este motor?</h2><ul class="tm-aguante">${l.map((e) => `<li class="${e.uso > 1 ? 'mal' : e.uso > 0.85 ? 'justo' : ''}"><b>${e.nombre}</b><span>${e.uso > 1 ? (e.id === 'embrague' ? 'patina' : 'se rompe') : e.uso > 0.85 ? 'justo' : 'aguanta'}</span><meter min="0" max="1.5" low="0.85" high="1" optimum="0" value="${Math.min(1.5, e.uso)}"></meter><small>le llegan ${fmt(e.llega)} de ${fmt(e.aguanta)} ${e.unidad}</small></li>`).join('')}</ul>
      <p class="tm-nota">Lo peor que le puede pasar: a fondo en la marcha más corta, y al corte en la más larga. Toda la transmisión pesa unos ${fmt(masaTransmisionKg(this.c))} kg (estimado). Sube con el tamaño de cada pieza.</p>`;
  }

  private ponerCaja(t: ReturnType<typeof soloCaja>): void {
    this.antesHasta = 0;
    this.cambiar({ ...t, marchas: [...t.marchas] }, true);
    this.m.pedirMarcha(0);
    this.decir(`Puesta: ${t.nombreCaja}.`);
  }

  private quitarCaja(i: number): void {
    const t = this.cajas[i];
    if (!t) return;
    const pon = (l: typeof this.cajas) => {
      this.cajas = l;
      guardarCajas(almacen, l);
      this.pintarFicha();
      $<HTMLDetailsElement>('.tm-cajas').open = true;
    };
    pon(this.cajas.filter((_, j) => j !== i));
    this.decir(`«${t.nombreCaja}» quitada.`, 'Deshacer', () => pon([...this.cajas.slice(0, i), t, ...this.cajas.slice(i)]));
  }

  private htmlMarchas(): string {
    const { marchas } = this.c;
    return `<h2>Marchas</h2><p class="tm-nota">Número alto: más empuje y menos velocidad. Al lado, hasta cuánto llega cada una en el corte.</p>${marchas.map((x, i) => this.deslizador(`g-${i}`, `${i + 1}.ª`, x, RANGO_MARCHA, `:1 · ${fmt(this.topeMarcha(i))} km/h`, 2, '')).join('')}
      <div class="tm-fila"><button class="tm-boton" data-a="mas-marcha" ${marchas.length >= MARCHAS_MAX ? 'disabled' : ''}>+ Marcha</button><button class="tm-boton" data-a="menos-marcha" ${marchas.length <= 1 ? 'disabled' : ''}>− Marcha</button></div>`;
  }

  private topeMarcha(i: number): number {
    return ((this.c.rpmCorte * Math.PI) / 30 / (this.c.marchas[i]! * this.c.relacionFinal)) * this.c.radioRuedaM * 3.6;
  }

  private htmlSonido(): string {
    const l: [Lugar, string][] = [['aire', 'Al aire libre'], ['garaje', 'Garaje'], ['tunel', 'Túnel']];
    const r = { min: 0, max: 200, paso: 5 };
    const m: [IdMezcla | 'auto', string][] = [['auto', 'El de este motor'], ...(Object.keys(MEZCLAS) as IdMezcla[]).map((k): [IdMezcla, string] => [k, MEZCLAS[k].nombre])];
    return `<button class="tm-boton tm-fuerte" data-cs="entrar">Crear sonido: afínalo capa por capa</button>
      ${this.deslizador('s-volumen', 'Volumen', Math.round(this.ajustes.volumen * 100), { min: 0, max: 100, paso: 5 }, '%', 0, '')}
      <fieldset class="tm-campo"><legend>Dónde suena</legend><div class="tm-opciones">${l.map(([v, t]) => `<label><input type="radio" name="s-lugar" id="s-lugar-${v}" value="${v}" ${v === this.ajustes.lugar ? 'checked' : ''}><span>${t}</span></label>`).join('')}</div></fieldset>
      <fieldset class="tm-campo"><legend>Carácter</legend><div class="tm-opciones">${m.map(([v, t]) => `<label><input type="radio" name="s-mezcla" id="s-mezcla-${v}" value="${v}" ${v === this.ajustes.mezcla ? 'checked' : ''}><span>${t}</span></label>`).join('')}</div>
        <p class="tm-nota">${this.ajustes.mezcla === 'auto' ? `A este motor le toca «${MEZCLAS[mezclaDe(this.c)].nombre}». ` : ''}${MEZCLAS[this.ajustes.mezcla === 'auto' ? mezclaDe(this.c) : this.ajustes.mezcla].nota} Las piezas lo mueven desde ahí.</p></fieldset>
      <h2>Capas de aire</h2><p class="tm-nota">Prende y apaga cada una, también con el motor andando.</p>${AIRES.filter((x) => x.lleva(this.c)).map((x) => `<div class="tm-campo"><label class="tm-sino"><input type="checkbox" id="a-${x.clave}" ${this.ajustes.aires[x.clave] ? 'checked' : ''}><span>${x.nombre}</span></label><p class="tm-nota">${x.nota}</p></div>`).join('')}
      <h2>Afínalo a tu oído</h2><p class="tm-nota">100 % es lo que dan las piezas de este motor.</p>${PERILLAS.map((x) => this.deslizador(`m-${x.clave}`, x.nombre, Math.round(this.ajustes.perillas[x.clave] * 100), r, '%', 0, x.nota)).join('')}
      <button class="tm-boton" data-a="mezcla-normal">Volver al sonido normal</button>
      <h2>¿Se traba?</h2><p class="tm-nota">Toca «Medir» y juega 20 segundos: enciende, mete primera, acelera y suelta. Al final dice cuántos cortes hubo y de dónde salen.</p>
      <div class="tm-fila"><button class="tm-boton" data-a="medir" id="tm-medir">Medir 20 segundos</button><button class="tm-boton" data-a="copiar-medida" ${this.medida ? '' : 'hidden'}>Copiar</button></div>
      <pre class="tm-medida" id="tm-medida" ${this.medida ? '' : 'hidden'}>${esc(this.medida)}</pre>`;
  }

  private cargarMio(c: ConfigMotor): void {
    this.cargar(c, leerTonos(almacen)[c.nombre]);
  }

  private entradaFicha(t: HTMLInputElement): void {
    if (/^x-/.test(t.id)) return this.crear.entrada(t);
    const v = Number(t.value);
    const [grupo, ...resto] = t.id.split('-');
    const clave = resto.join('-');
    if (t.type === 'radio') {
      if (t.name === 's-lugar') {
        this.ajustes.lugar = t.value as Lugar;
        this.sonido.ponerLugar(this.ajustes.lugar);
        guardarAjustes(almacen, this.ajustes);
        return;
      }
      if (t.name === 's-mezcla') {
        this.ajustes.mezcla = t.value as IdMezcla | 'auto';
        this.sonar();
        guardarAjustes(almacen, this.ajustes);
        return this.pintarFicha();
      }
      const k = t.name.slice(2);
      this.cambiar({ [k]: k === 'cilindros' || k === 'valvulas' ? v : t.value }, true);
      return;
    }
    if (t.type === 'checkbox' && grupo === 'a') {
      this.ajustes.aires[clave as ClaveAire] = t.checked;
      this.sonar();
      return void guardarAjustes(almacen, this.ajustes);
    }
    if (t.type === 'checkbox') return this.cambiar({ [clave]: t.checked }, clave === 'descansa' || clave === 'giraEntera');
    const dice = document.getElementById(`${t.id}-v`);
    if (grupo === 'c') {
      this.cambiar({ [clave]: v });
      const campo = FICHAS.flatMap((f) => f.campos).find((x): x is CampoNumero => x.tipo === 'numero' && x.clave === clave)!;
      if (dice) dice.textContent = `${fmt(this.c[campo.clave], campo.decimales)} ${campo.unidad}`;
      if (this.ficha === 'caja') this.c.marchas.forEach((_, i) => this.decirMarcha(i));
    } else if (grupo === 'g') {
      const marchas = [...this.c.marchas];
      marchas[Number(clave)] = v;
      this.cambiar({ marchas });
      this.decirMarcha(Number(clave));
    } else {
      if (grupo === 'm') {
        this.ajustes.perillas[clave as ClavePerilla] = v / 100;
        this.sonar();
      } else {
        this.ajustes.volumen = v / 100;
        this.sonido.ponerVolumen(this.ajustes.volumen);
      }
      if (dice) dice.textContent = `${fmt(v)} %`;
      guardarAjustes(almacen, this.ajustes);
    }
  }

  private decirMarcha(i: number): void {
    const o = document.getElementById(`g-${i}-v`);
    if (o) o.textContent = `${fmt(this.c.marchas[i]!, 2)} :1 · ${fmt(this.topeMarcha(i))} km/h`;
  }

  // — Conexiones —
  private conectar(): void {
    const { raiz } = this;
    raiz.addEventListener('input', (e) => {
      const t = e.target as HTMLInputElement;
      if (t.id === 'tm-nombre' || t.id === 'cs-nombre') {
        this.c.nombre = t.value.trim() || 'Mi motor';
        this.recordarUltimo();
      } else if (t.id === 'k-nombre') {
        this.c.nombreCaja = t.value.trim() || 'Mi caja';
        this.recordarUltimo();
      } else if (t.closest('#tm-ficha, #cs')) this.entradaFicha(t);
    });
    raiz.addEventListener('click', (e) => {
      const b = (e.target as Element).closest<HTMLElement>('button');
      if (!b) return;
      const d = b.dataset;
      if (d.cs) this.crear.toca(d.cs, b);
      else if (d.ficha) this.abrir(d.ficha as IdFicha);
      else if (d.familia !== undefined) {
        this.familia = d.familia;
        this.pintarFicha();
      } else if (d.fabrica) this.cargar(DE_FABRICA[Number(d.fabrica)]!.config);
      else if (d.mio) this.cargarMio(this.mios[Number(d.mio)]!);
      else if (d.caja) this.ponerCaja(CAJAS[Number(d.caja)]!.config);
      else if (d.cajaMia) this.ponerCaja(this.cajas[Number(d.cajaMia)]!);
      else if (d.quitarCaja) this.quitarCaja(Number(d.quitarCaja));
      else if (d.mod) this.modificar(d.mod);
      else if (d.reto) this.elegirReto(d.reto);
      else if (d.quitar) this.quitar(Number(d.quitar));
      else if (d.lugar) this.tocarLugar(Number(d.lugar));
      else if (d.orden) this.ponerOrden(d.orden);
      else if (d.dormir) this.dormir(Number(d.dormir));
      else if (d.paso) {
        const t = document.getElementById(d.de!) as HTMLInputElement;
        if (d.paso === '1') t.stepUp();
        else t.stepDown();
        this.entradaFicha(t);
      } else if (d.a) this.boton(d.a, b);
    });
    $('.tm-tabs').addEventListener('keydown', (e) => {
      const k = (e as KeyboardEvent).key;
      const salto = k === 'ArrowRight' || k === 'ArrowDown' ? 1 : k === 'ArrowLeft' || k === 'ArrowUp' ? -1 : 0;
      if (!salto) return;
      e.preventDefault();
      const i = FICHAS.findIndex((f) => f.id === this.ficha);
      const f = FICHAS[(i + salto + FICHAS.length) % FICHAS.length]!;
      this.abrir(f.id);
      $(`#tab-${f.id}`).focus();
    });
    // Tras tocar un control con el dedo o el ratón, las flechas vuelven a ser gas, freno y marchas. Con Tab, el foco se queda donde está.
    raiz.addEventListener('pointerup', () => {
      requestAnimationFrame(() => {
        const f = document.activeElement as HTMLInputElement | null;
        if (f && raiz.contains(f) && f.type !== 'text') f.blur();
      });
    });
    for (const p of raiz.querySelectorAll<HTMLElement>('.tm-pedal')) this.conectarPedal(p);
    conectarTeclasMotor({
      accion: (a) => this.accion(a),
      eje: (k, v) => this.eje(k, v),
      pegar: (t) => {
        if (!this.manejar?.abierto && !this.crear.abierto && !this.ida.abierta) this.ida.pegado(t);
      },
    });
    document.addEventListener('visibilitychange', () => this.sonido.dormir(document.hidden || !!this.manejar?.pausa));
  }

  private conectarPedal(p: HTMLElement): void {
    const cual = p.dataset.eje as EjeMotor;
    let dedo: number | null = null;
    const lee = (e: PointerEvent) => {
      const r = p.getBoundingClientRect();
      // Un toque en medio ya es bastante gas: el último cuarto de arriba es a fondo.
      this.eje(cual, Math.min(1, Math.max(0.05, (r.bottom - e.clientY) / (r.height * 0.75))));
    };
    p.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      dedo = e.pointerId;
      p.setPointerCapture(e.pointerId);
      void this.sonido.despertar();
      lee(e);
    });
    p.addEventListener('pointermove', (e) => {
      if (e.pointerId === dedo) lee(e);
    });
    const suelta = (e: PointerEvent) => {
      if (e.pointerId !== dedo) return;
      dedo = null;
      this.eje(cual, 0);
    };
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) p.addEventListener(t, suelta);
  }

  private eje(cual: EjeMotor, v: number): void {
    if (this.manejar?.abierto || (v > 0 && this.ida.abierta)) return;
    if (this.crear.abierto) {
      if (cual !== 'gas') return;
      this.crear.pisa(v);
    }
    if (cual === 'nitroso') {
      this.m.nitroso = v > 0;
      if (v > 0 && this.c.nitrosoHp <= 0) this.decir('Este motor no lleva óxido nitroso: ponlo en «Aire» o en «Modificar».');
      else if (v > 0 && (this.m.gasReal < 0.6 || this.m.estado !== 'encendido')) this.decir('El óxido nitroso entra con el motor a fondo.');
      return;
    }
    if (cual === 'gas' && v > 0 && this.m.prueba?.activa) this.m.terminarPrueba();
    if (v > 0 && this.m.fijo !== null) {
      this.m.fijar(null);
      this.pintarFijo();
    }
    if (cual === 'gas' && (v === 0) !== (this.m.gas === 0)) this.medidor.marcar(performance.now(), v ? 'acelerar' : 'soltar el gas');
    this.m[cual] = v;
    if (cual === 'freno' && v > 0) this.m.terminarPrueba();
  }

  private accion(a: AccionMotor): void {
    if (this.manejar?.abierto) return;
    if (this.ida.abierta) return a === 'salir' ? this.ida.cerrar() : undefined;
    if (this.crear.abierto) return this.accionCrear(a);
    if (a === 'muestra' || a === 'grafica' || a === 'salir') return;
    if (a === 'camara-lenta') this.boton('lento');
    else this.boton(a);
  }

  /** En «Crear sonido» no hay marchas ni pruebas: solo lo que sirve para oír. */
  private accionCrear(a: AccionMotor): void {
    if (a === 'comparar') this.crear.alternar();
    else if (a === 'grafica') this.crear.verGrafica();
    else if (a === 'salir' || a === 'muestra') this.crear.toca(a, this.raiz);
    else if (a === 'camara-lenta') this.boton('lento');
    else if (a === 'encender') this.boton(a);
  }

  private boton(a: string, b?: HTMLElement): void {
    const { m } = this;
    if (a === 'manejar') void this.irAManejar(b as HTMLButtonElement);
    else if (a === 'carro') this.ida.alCarro();
    else if (a === 'copiar-motor') void this.ida.copiar();
    else if (a === 'pegar-motor') this.ida.pegar();
    else if (a === 'encender') {
      void this.sonido.despertar();
      if (m.estado === 'roto' || m.trenRoto) return this.reparar();
      if (m.estado === 'apagado') m.encender();
      else m.apagar();
      this.pintarFijo();
    } else if ((a === 'subir' || a === 'bajar') && m.fijo !== null) m.fijar(Math.min(this.c.rpmCorte * 0.98, m.fijo + (a === 'subir' ? 500 : -500)));
    else if (a === 'comparar') this.comparar();
    else if (a === 'fijar') this.fijar();
    else if (a === 'azar') {
      this.cargar(motorAlAzar());
      this.decir(`«${this.c.nombre}»: enciéndelo.`);
    } else if (a === 'deshacer') this.deshacer();
    else if (a === 'subir' || a === 'bajar') {
      const llega = a === 'subir' ? m.subir() : m.bajar();
      if (!llega && a === 'bajar' && m.marcha > 1) this.decir('Esa marcha pasaría el motor de vueltas.');
      if (m.automatica && m.marcha > 0 && a === 'subir' && this.c.marchas.length > 1 && m.velMs > 1) this.ponerAuto(false);
    } else if (a === 'auto') this.ponerAuto(!m.automatica);
    else if (a === 'salida') {
      void this.sonido.despertar();
      if (m.prueba?.activa) return m.terminarPrueba();
      if (m.estado === 'roto') this.reparar();
      if (m.estado === 'apagado') m.encender();
      this.ponerAuto(true);
      m.fijar(null);
      this.pintarFijo();
      this.saleEn = m.estado === 'encendido' ? 0.6 : 2;
    } else if (a === 'guardar-caja') {
      this.cajas = conCaja(this.cajas, soloCaja(this.c));
      this.decir(guardarCajas(almacen, this.cajas) ? `«${this.c.nombreCaja}» guardada: ya se la puedes poner a cualquier motor.` : 'Este navegador no deja guardar.');
      this.pintarFicha();
    } else if (a === 'medida') {
      const t = transmisionALaMedida(this.c);
      if (!t) return this.decir('Ya está a la medida de este motor.');
      this.antesHasta = 0;
      this.cambiar(t, true);
      this.decir('Embrague, engranes, cardán y diferencial ajustados a este motor.');
    } else if (a === 'medir') {
      this.medida = '';
      this.medidor.empezar(performance.now(), this.sonido.huecos);
      this.latido.empezar();
      this.pintarFicha();
      this.decir('Midiendo: enciende, mete primera, acelera y suelta.');
    } else if (a === 'copiar-medida') void this.copiar();
    else if (a === 'reparar') this.reparar();
    else if (a === 'despertar') this.cambiar({ duermen: [] }, true);
    else if (a === 'llamas') {
      if (this.c.combustible === 'diesel') return this.decir('El diésel no echa llamas: su gas sale con aire de sobra y más frío.');
      // Solo cambia lo que arde en el escape: no hay que armar el motor otra vez.
      this.c.llamas = !this.c.llamas;
      this.recordarUltimo();
      this.pintarModos();
      this.escena.verLlamas(this.c.llamas);
      if (this.ficha === 'escape') this.pintarFicha();
      this.decir(this.c.llamas ? 'Modo llamas: acelera a fondo y suelta de golpe.' : 'Modo llamas apagado.');
    } else if (a === 'limite') {
      this.c.limitador = !this.c.limitador;
      this.recordarUltimo();
      this.pintarModos();
      this.pintarReloj();
      if (this.ficha === 'bloque') this.pintarFicha();
      this.decir(this.c.limitador ? 'Limitador puesto: corta la chispa al final del rojo.' : `Sin limitador: pasa del rojo. ${rpmFlota(this.c) < 2 * this.c.rpmCorte ? `Desde ${fmt(Math.round(rpmFlota(this.c)))} rpm ${llevaValvulas(this.c) ? 'las válvulas flotan y ' : ''}se puede romper.` : 'Las válvulas no flotan: lo primero que se rompe es una biela.'}`);
    } else if (a === 'lento') {
      this.escena.lento = !this.escena.lento;
      $('[data-a="lento"]').setAttribute('aria-pressed', String(this.escena.lento));
    } else if (a === 'cerrado') {
      const si = b?.getAttribute('aria-pressed') !== 'true';
      b?.setAttribute('aria-pressed', String(si));
      this.escena.verCerrado(si);
    } else if (a === 'guardar') {
      const listo = this.guardar();
      this.decir(listo ? `«${this.c.nombre}» guardado en Mis motores${this.crear.abierto ? ', con su sonido' : ''}.` : 'Este navegador no deja guardar.');
      if (this.ficha === 'motores') this.pintarFicha();
    } else if (a === 'mas-marcha') this.cambiar({ marchas: [...this.c.marchas, Math.max(RANGO_MARCHA.min, this.c.marchas.at(-1)! * 0.82)] }, true);
    else if (a === 'menos-marcha') this.cambiar({ marchas: this.c.marchas.slice(0, -1) }, true);
    else if (a === 'mezcla-normal') {
      Object.assign(this.ajustes, copiarTono(TONO_NORMAL));
      guardarAjustes(almacen, this.ajustes);
      this.sonar();
      this.pintarFicha();
    }
  }

  private guardar(): boolean {
    this.mios = conMotor(this.mios, this.c);
    this.original = copiar(this.c);
    this.tuyo = null;
    this.pintarComparar();
    this.crear.guardado();
    return guardarMios(almacen, this.mios) && guardarTono(almacen, this.c.nombre, copiarTono(this.ajustes));
  }

  private async copiar(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.medida);
      this.decir('Copiado.');
    } catch {
      // Dentro de un marco el navegador puede no dejar: queda marcado para copiarlo a mano.
      const p = document.getElementById('tm-medida');
      if (p) window.getSelection()?.selectAllChildren(p);
      this.decir('Ya está marcado: cópialo con Ctrl + C.');
    }
  }

  private saleEn = 0;

  private ponerAuto(si: boolean): void {
    this.m.automatica = si;
    const b = $('[data-a="auto"]');
    b.setAttribute('aria-pressed', String(si));
    b.textContent = si ? 'Caja automática' : 'Caja manual';
  }

  private reparar(): void {
    if (this.m.estado === 'roto') this.m.reparar();
    else this.m.repararTren();
    this.rehacer = true;
    $('#tm-roto').hidden = true;
  }

  private quitado: { c: ConfigMotor; i: number } | null = null;
  private quitar(i: number): void {
    const c = this.mios[i];
    if (!c) return;
    this.quitado = { c, i };
    this.mios = this.mios.filter((_, j) => j !== i);
    guardarMios(almacen, this.mios);
    this.pintarFicha();
    this.decir(`«${c.nombre}» quitado.`, 'Deshacer', () => {
      if (!this.quitado) return;
      this.mios = [...this.mios.slice(0, this.quitado.i), this.quitado.c, ...this.mios.slice(this.quitado.i)];
      this.quitado = null;
      guardarMios(almacen, this.mios);
      this.pintarFicha();
    });
  }

  private dichoFin = 0;
  private decir(t: string, boton?: string, hace?: () => void): void {
    const d = $('#tm-dicho');
    d.textContent = t;
    if (boton && hace) {
      const b = document.createElement('button');
      b.className = 'tm-boton';
      b.textContent = boton;
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        d.textContent = '';
        hace();
      });
      d.append(' ', b);
    }
    this.dichoFin = performance.now() + (boton ? 8000 : 3500);
  }

  // — Cifras —
  private pintarCifras(): void {
    const { r, antes, c } = this;
    const cambio = (v: number, a: number | undefined, dec: number, subeEsBueno: boolean | null) => {
      if (a === undefined) return '';
      const d = v - a;
      if (Math.abs(d) < 0.5 / 10 ** dec) return '';
      const clase = subeEsBueno === null ? '' : d > 0 === subeEsBueno ? 'mejor' : 'peor';
      return ` <i class="${clase}">${d > 0 ? '▲ +' : '▼ '}${fmt(d, dec)}</i>`;
    };
    const fila = (n: string, v: string, u: string, ayuda: string, d = '') => `<div><dt>${n}</dt><dd><b>${v}</b> ${u}${d}<small>${ayuda}</small></dd></div>`;
    const hp = r.potenciaKW * HP_POR_KW;
    const no = r.enciende ? null : '—';
    const g = sacudidaG(c, r.masaKg, c.rpmCorte);
    this.gAhora = g;
    const rotor = esRotativo(c);
    const gira = esGiratoria(c);
    $('#tm-cifras').innerHTML =
      fila('Potencia', no ?? fmt(hp), 'hp', r.enciende ? `a ${fmt(r.rpmPotencia)} rpm. Sube con más vueltas, aire y cilindrada` : 'no enciende', cambio(hp, antes ? antes.potenciaKW * HP_POR_KW : undefined, 0, true)) +
      fila('Par', no ?? fmt(r.parMaxNm), 'N·m', r.enciende ? `a ${fmt(r.rpmParMax)} rpm. Sube con cilindrada, compresión y turbo` : 'no enciende', cambio(r.parMaxNm, antes?.parMaxNm, 0, true)) +
      (r.juntos ? fila('Con el eléctrico', fmt(r.juntos.potenciaKW * HP_POR_KW), 'hp', `y ${fmt(r.juntos.parMaxNm)} N·m, a ${fmt(r.juntos.rpmParMax)} rpm. Sube con más kW y más par; se acaba con la batería`, cambio(r.juntos.potenciaKW * HP_POR_KW, antes?.juntos ? antes.juntos.potenciaKW * HP_POR_KW : undefined, 0, true)) : '') +
      fila('Cilindrada', fmt(r.cilindradaCm3 / 1000, r.cilindradaCm3 < 1000 ? 2 : 1), 'L', rotor ? 'Sube con el tamaño, el ancho y los rotores' : 'Sube con diámetro, carrera y cilindros', cambio(r.cilindradaCm3 / 1000, antes ? antes.cilindradaCm3 / 1000 : undefined, 1, null)) +
      fila('Aguanta', fmt(r.rpmAguanta), 'rpm', rotor ? 'Baja con el tamaño del rotor; sube con mejores sellos' : gira ? 'Ahí se sueltan los cilindros. Baja con el tamaño; sube con mejores piezas' : 'Baja con la carrera; sube con mejores piezas', cambio(r.rpmAguanta, antes?.rpmAguanta, 0, true)) +
      (r.rpmFlota === null ? '' : fila('Válvulas', r.rpmFlota > 25000 ? '—' : fmt(Math.round(r.rpmFlota / 50) * 50), 'rpm', r.rpmFlota > 25000 ? 'no flotan a las vueltas que alcanza un motor así' : 'De ahí en adelante flotan. Sube con resortes más fuertes, menos peso y menos alzada', cambio(r.rpmFlota, antes?.rpmFlota ?? undefined, 0, true))) +
      fila('Desbalance', fmt(g, 1), 'g', rotor ? 'los rotores giran, no suben y bajan: el contrapeso lo anula' : gira ? 'nada sube y baja: vistos desde fuera, los pistones también dan vueltas en círculo' : esOpuesto(c) ? 'cada pistón compensa al que tiene enfrente. Sube si uno se adelanta más y con las vueltas' : 'lo que los pistones no compensan entre sí, en el corte. Sube con vueltas y pistones grandes; 0 es equilibrado', cambio(g, this.gAntes, 1, false)) +
      (gira ? fila('Trompo', fmt(trompoNm(c, r.masaKg, c.rpmCorte)), 'N·m', 'Lo que empuja la trompa hacia arriba o hacia abajo al doblar una esquina en 3 s. Sube con las vueltas, el peso y el tamaño') : '') +
      fila('Peso', fmt(r.masaKg), 'kg', 'Estimado. Sube con la cilindrada y los turbos', cambio(r.masaKg, antes?.masaKg, 0, false)) +
      fila('En carretera', r.carretera ? fmt(r.carretera.litros, 1) : '—', 'L/100 km', r.carretera ? 'A 100 km/h, estimado. Baja con menos peso, marchas largas y cilindros que descansan' : r.enciende ? 'no llega a sostener 100 km/h' : 'no enciende', r.carretera && antes?.carretera ? cambio(r.carretera.litros, antes.carretera.litros, 1, false) : '') +
      fila('Gasto a fondo', no ?? fmt(r.gastoLh), 'L/h', `Baja con mezcla pobre. Ralentí a ${fmt(r.rpmRalenti)} rpm`, cambio(r.gastoLh, antes?.gastoLh, 0, false));
    const avisos = [...r.avisos];
    if (!r.parejo && c.ciguenal !== 'juntos') avisos.push({ nivel: 'aviso', texto: 'Enciende disparejo: los golpes no llegan a compás.' });
    $('#tm-avisos').innerHTML = avisos.map((a) => `<li class="${a.nivel}">${esc(a.texto)}</li>`).join('');
  }

  private escala = { x: (_: number) => 0 };
  private pintarCurva(): void {
    const svg = $<SVGSVGElement>('#tm-curva');
    const w = svg.clientWidth || 280;
    const h = svg.clientHeight || 150;
    const { r, antes } = this;
    const m = { i: 36, d: 38, a: 8, b: 20 };
    const rpmMax = Math.max(r.curva.at(-1)!.rpm, antes?.curva.at(-1)!.rpm ?? 0);
    // Con ayuda eléctrica, la línea gruesa es lo que dan los dos; la fina, el motor solo.
    const [de, ante] = [r.juntos ?? r, antes && (antes.juntos ?? antes)];
    const parMax = Math.max(de.parMaxNm, ante?.parMaxNm ?? 0, 1) * 1.08;
    const hpMax = Math.max(de.potenciaKW, ante?.potenciaKW ?? 0, 0.5) * HP_POR_KW * 1.08;
    const x = (v: number) => m.i + (v / rpmMax) * (w - m.i - m.d);
    const y = (f: number) => h - m.b - f * (h - m.a - m.b);
    this.escala = { x };
    const linea = (q: ResultadoMotor, que: 'par' | 'pot', junto = q.juntos) =>
      q.curva
        .map((p, i) => {
          const par = junto ? junto.parNm[i]! : p.parNm;
          return `${i ? 'L' : 'M'}${x(p.rpm).toFixed(1)} ${y(que === 'par' ? par / parMax : (((par * p.rpm * Math.PI) / 30000) * HP_POR_KW) / hpMax).toFixed(1)}`;
        })
        .join('');
    const paso = rpmMax > 16000 ? 5000 : rpmMax > 9000 ? 3000 : rpmMax > 5000 ? 2000 : rpmMax > 2500 ? 1000 : 500;
    let marcas = '';
    for (let v = paso; v <= rpmMax; v += paso) marcas += `<line x1="${x(v)}" x2="${x(v)}" y1="${m.a}" y2="${h - m.b}"/><text x="${x(v)}" y="${h - 5}" text-anchor="middle">${fmt(v)}</text>`;
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    svg.innerHTML = `<g class="rejilla">${marcas}<line x1="${m.i}" x2="${w - m.d}" y1="${h - m.b}" y2="${h - m.b}"/></g>
      ${antes ? `<path class="vieja" d="${linea(antes, 'par')}"/><path class="vieja" d="${linea(antes, 'pot')}"/>` : ''}
      ${r.juntos ? `<path class="par sola" d="${linea(r, 'par', null)}"/><path class="pot sola" d="${linea(r, 'pot', null)}"/>` : ''}
      <path class="par" d="${linea(r, 'par')}"/><path class="pot" d="${linea(r, 'pot')}"/>
      <text class="par" x="${m.i - 4}" y="${y(de.parMaxNm / parMax) + 4}" text-anchor="end">${fmt(de.parMaxNm)}</text><text class="par" x="${m.i - 4}" y="${h - m.b}" text-anchor="end">N·m</text>
      <text class="pot" x="${w - m.d + 4}" y="${y((de.potenciaKW * HP_POR_KW) / hpMax) + 4}">${fmt(de.potenciaKW * HP_POR_KW)}</text><text class="pot" x="${w - m.d + 4}" y="${h - m.b}">hp</text>
      <line class="ahora" id="tm-ahora" y1="${m.a}" y2="${h - m.b}" x1="0" x2="0" visibility="hidden"/>`;
    $('#tm-antes').hidden = !antes;
    $('#tm-solo').hidden = !r.juntos;
  }

  private topeReloj = 8000;
  private pintarReloj(): void {
    const { c } = this;
    const paso = c.rpmCorte > 10000 ? 2000 : c.rpmCorte > 3500 ? 1000 : 500;
    // Sin limitador, la esfera deja ver lo que pasa más allá del rojo.
    this.topeReloj = Math.ceil((c.rpmCorte * (c.limitador ? 1.08 : 1.28)) / paso) * paso;
    const p = (v: number, r: number) => {
      const a = ((-215 + (250 * v) / this.topeReloj) * Math.PI) / 180;
      return [110 + r * Math.cos(a), 104 + r * Math.sin(a)] as const;
    };
    const arco = (a: number, b: number, r: number) => {
      const [x1, y1] = p(a, r);
      const [x2, y2] = p(b, r);
      return `M${x1} ${y1}A${r} ${r} 0 ${((b - a) / this.topeReloj) * 250 > 180 ? 1 : 0} 1 ${x2} ${y2}`;
    };
    let t = '';
    for (let v = 0; v <= this.topeReloj; v += paso) {
      const [x1, y1] = p(v, 92);
      const [x2, y2] = p(v, 82);
      const [x3, y3] = p(v, 69);
      t += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/><text x="${x3}" y="${y3 + 5}" text-anchor="middle">${fmt(v / 1000, paso === 500 && v % 1000 ? 1 : 0)}</text>`;
    }
    $('#tm-reloj').innerHTML = `<path class="fondo" d="${arco(0, this.topeReloj, 92)}"/><path class="rojo" d="${arco(c.rpmCorte * 0.93, this.topeReloj, 92)}"/><g class="marcas">${t}</g>
      <g id="tm-aguja"><path d="M110 104m-4 0L110 22L114 104z"/><circle cx="110" cy="104" r="9"/></g>
      <text class="rpm" id="tm-rpm" x="110" y="148" text-anchor="middle">0</text><text class="uni" x="110" y="166" text-anchor="middle">rpm · la esfera, en miles</text>`;
  }

  private avisarRoto(que: string): void {
    $('#tm-que').textContent = que;
    $('#tm-causa').textContent = this.m.causa;
    $('#tm-roto').hidden = false;
  }

  // — Cada cuadro —
  private cuadro(t: number): void {
    requestAnimationFrame((x) => this.cuadro(x));
    const empieza = performance.now();
    const entre = t - (this.cuadroPrevio || t);
    const dt = Math.min(0.1, (t - (this.cuadroPrevio || t)) / 1000);
    this.cuadroPrevio = t;
    const { m } = this;
    if (this.saleEn > 0) {
      this.saleEn -= dt;
      if (this.saleEn <= 0 && m.estado === 'encendido') m.salidaAFondo();
    }
    const extra = this.crear.antes(dt);
    const manejar = this.manejar?.abierto ? this.manejar : null;
    if (manejar) manejar.avanzar(dt);
    else m.avanzar(dt);
    // En la repetición, el motor que se oye es el de hace un rato.
    const sucesos = manejar?.repitiendo ? manejar.sucedio : [...m.sacarSucesos(), ...extra];
    manejar?.sucesos(sucesos);
    for (const s of sucesos) {
      if (AL_MEDIR[s]) this.medidor.marcar(t, AL_MEDIR[s]);
      if (s === 'revienta') {
        this.escena.reventar(m.causa === SE_SOLTO);
        this.avisarRoto('¡Se rompió!');
      } else if (s === 'rompe-tren') {
        this.avisarRoto('¡Tronó la transmisión!');
      } else if (s === 'no-enciende') this.decir('Gira pero no enciende: mira los avisos.');
    }
    const suenan = this.sensacion.avanzar(dt, manejar?.repitiendo ?? m, this.c, this.r, sucesos);
    const golpes = manejar ? manejar.aTiempo(suenan, dt) : suenan;
    const e = this.sensacion.estado;
    // El anti-lag quema mezcla en el escape: mientras trabaja, sale fuego aunque el modo llamas esté apagado.
    const conLlamas = (this.c.llamas && this.c.combustible !== 'diesel') || m.antilag > 0.1;
    const calma = this.calma.matches;
    for (const g of golpes) {
      this.sonido.golpe(g);
      // La llama sale con el mismo petardo que se oye.
      // Sin el modo llamas, solo asoma una punta en los más fuertes; lo demás es humo.
      if (g.tipo === 'petardo' || (g.tipo === 'ladrido' && conLlamas)) this.escena.petardo(g.fuerza, calma ? 0 : conLlamas ? 0.25 + 0.6 * g.fuerza : g.fuerza > 0.75 ? 0.28 * g.fuerza : 0);
    }
    this.sonido.fijar(this.crear.engrana(e));
    manejar?.oir(dt);
    if (this.rehacer) {
      this.rehacer = false;
      this.escena.construir(this.c, this.otroMotor);
      this.otroMotor = false;
      manejar?.rehecho();
    }
    const logrado = this.tuyo || this.crear.abierto || manejar ? null : this.juez.mirar(dt, { c: this.c, r: this.r, m });
    if (logrado) this.lograr(logrado.id);
    if (sucesos.includes('revienta')) this.pintarFijo();
    const gas = m.gasReal;
    const giro = m.rpm / this.c.rpmCorte;
    const encendido = m.estado === 'encendido';
    const calor = { encendido, giro, carga: Math.max(e.carga, 0.5 * m.antilag), corte: e.corte, petardeo: e.petardeo * (conLlamas ? 1.4 : 1), nitroso: e.nitroso, diesel: this.c.combustible === 'diesel', mezcla: this.c.mezcla };
    const humo = humoDe(this.c, this.r.gastoLh, { encendido, giro, carga: e.carga, gas, bar: m.bar, barPide: llevaTurbo(this.c) ? presionBar(this.c, m.rpm) * gas : 0, dano: m.dano, puntaC: this.escena.calor.puntaC() });
    const meneo = this.vibracion.avanzar(dt, e, (0.6 * m.parJunto + 0.5 * m.tren.parEjeNm) / Math.max(1, this.r.parMaxNm), golpes, calma ? 0 : 1, manejar ? manejar.ejeG : m.tren.empujeG);
    this.escena.cuadro(dt, { rpm: m.rpm, grados: m.grados, temblor: this.r.temblor, meneo, calma, gas, chispa: m.chispa, descanso: m.descanso === 1, turbo: m.turbo, compresor: m.compresor, roto: m.estado === 'roto', calor, humo, fuego: conLlamas && !calma ? e.nitroso : 0, electrico: e.electrico, bateria: m.bateria, tren: { rpmEntra: m.rpmCaja, rpmSale: m.rpmCardan, marcha: m.haciaMarcha, roto: m.trenRoto, latigo: Math.max(0, (m.rpmCardan / this.criticaRpm - 0.8) * 3) } });
    if (manejar) manejar.cuadro(dt);
    else this.pintarMandos(gas, t);
    this.crear.cuadro(dt, gas);
    this.medir(t, entre, performance.now() - empieza);
  }

  private medir(t: number, entre: number, cuentas: number): void {
    if (!this.medidor.activo) return;
    const listo = this.medidor.cuadro({ t, entre, cuentas }, () => this.sonido.huecos, () => `${this.c.nombre} · ${this.escena.equipo()}`, () => this.latido.huecos());
    if (listo) this.latido.parar();
    const b = document.getElementById('tm-medir');
    const dice = listo ? 'Medir 20 segundos' : `Midiendo… ${fmt(Math.ceil(this.medidor.falta(t)))} s`;
    if (b && b.textContent !== dice) b.textContent = dice;
    if (!listo) return;
    this.medida = listo;
    if (this.ficha === 'sonido') this.pintarFicha();
    this.decir('Listo: la medida está en «Sonido».');
  }

  private pintarMandos(gas: number, t: number): void {
    const { m } = this;
    const pon = (id: string, v: string) => {
      const e = document.getElementById(id)!;
      if (e.textContent !== v) e.textContent = v;
    };
    document.getElementById('tm-aguja')!.setAttribute('transform', `rotate(${-125 + (250 * Math.min(this.topeReloj, m.rpm)) / this.topeReloj} 110 104)`);
    pon('tm-rpm', fmt(Math.round(m.rpm / 10) * 10));
    pon('tm-kmh', fmt(m.velMs * 3.6));
    pon('tm-bar', fmt(m.bar, 1));
    $('#tm-lbar').hidden = this.c.aspiracion === 'natural';
    const nitro = $('#tm-nitro');
    nitro.hidden = this.c.nitrosoHp <= 0;
    nitro.style.setProperty('--v', m.botella.toFixed(2));
    nitro.setAttribute('aria-pressed', String(m.chorro > 0.5));
    const conBateria = llevaElectrico(this.c);
    $('#tm-bateria').hidden = !conBateria;
    if (conBateria) {
      $<HTMLMeterElement>('#tm-celdas').value = m.bateria;
      pon('tm-carga', fmt(m.bateria * 100));
      const kw = Math.round((m.electrico * m.rpm * Math.PI) / 30000);
      pon('tm-ayuda', m.bateria <= 0.001 && gas > 0.05 ? 'vacía: suelta el gas o frena' : kw > 0 ? `empuja ${fmt(kw)} kW` : kw < 0 ? `recarga ${fmt(-kw)} kW` : 'lista');
    }
    const dano = Math.max(m.dano, m.danoTren);
    $('#tm-ldano').hidden = dano < 0.02;
    $<HTMLMeterElement>('#tm-dano').value = dano;
    const g = m.marcha ? String(m.marcha) : 'N';
    if (g !== this.marchaPintada) {
      this.marchaPintada = g;
      pon('tm-marcha', g);
    }
    const llave = $('[data-a="encender"]');
    const dice = m.estado === 'apagado' ? 'Encender' : m.estado === 'roto' ? 'Reparar' : 'Apagar';
    if (llave.textContent !== dice) llave.textContent = dice;
    llave.classList.toggle('vivo', m.estado === 'encendido');
    for (const [eje, v] of [['gas', gas], ['freno', m.freno]] as const) {
      const p = $(`[data-eje="${eje}"]`);
      p.style.setProperty('--v', v.toFixed(2));
      p.setAttribute('aria-valuenow', String(Math.round(v * 100)));
    }
    const p = m.prueba;
    pon('tm-prueba', m.fijo !== null ? `Fijo a ${fmt(Math.min(m.fijo, this.c.rpmCorte * 0.985))} rpm y a fondo. − y + lo mueven de 500 en 500.` : m.sostiene > 0 ? `Espera a ${fmt(m.rpmSalida)} rpm… suelta en ${fmt(m.sostiene, 1)} s` : m.descanso && !p?.activa ? `Vas suave: queman ${Math.ceil(despiertos(this.c) / 2)} de ${this.c.cilindros} cilindros` : p?.activa || p?.a100 ? `${p.a100 !== null ? `0 a 100 km/h en ${fmt(p.a100, 1)} s` : `${fmt(p.t, 1)} s`}${p.a200 !== null ? ` · a 200 en ${fmt(p.a200, 1)} s` : ''}${m.patina ? ' · patina' : ''}` : m.marcha === 0 && m.estado === 'encendido' ? 'El motor va solo en su banco. Sube una marcha y empujará los rodillos.' : m.trenRoto ? 'Sin transmisión: el motor gira pero no empuja.' : m.patina ? 'Patinan las ruedas' : m.resbala && m.marcha ? (this.c.acople === 'convertidor' ? 'El convertidor patina: multiplica la fuerza' : m.embragueC > 150 ? `Patina el embrague: ${fmt(m.embragueC)} °C` : '') : m.marcha && m.estado === 'encendido' ? 'Sobre rodillos: aquí las ruedas no resbalan. En la salida a fondo, sí.' : '');
    const salida = $('[data-a="salida"]');
    const ds = p?.activa ? 'Parar la prueba' : 'Salida a fondo';
    if (salida.textContent !== ds) salida.textContent = ds;
    const f = this.escena.factor;
    pon('tm-lento', m.rpm < 30 || m.estado === 'roto' ? '' : f > 0.99 ? `${fmt(m.rpm / 60)} vueltas por segundo, a velocidad real. Escape a ${fmt(Math.round(this.escena.calor.peorC / 10) * 10)} °C` : `Dibujo ${fmt(1 / f)} veces más lento`);
    const l = document.getElementById('tm-ahora');
    if (l) {
      const x = String(this.escala.x(Math.min(m.rpm, this.r.curva.at(-1)!.rpm)));
      l.setAttribute('x1', x);
      l.setAttribute('x2', x);
      l.setAttribute('visibility', m.rpm > this.r.rpmRalenti * 0.8 ? 'visible' : 'hidden');
    }
    if (this.dichoFin && t > this.dichoFin) {
      this.dichoFin = 0;
      $('#tm-dicho').textContent = '';
    }
  }
}
