// Audio · registro en el arranque (BL-MJ-3; vive aquí y no en src/arranque/ porque `tests/unit/partir` pide que main.ts llame a cada `registrar…` de esa carpeta): crea el `Sonido`, el botón de silencio y volumen, el desbloqueo al primer gesto y los
// clics de la interfaz, y devuelve lo que el bucle llama cada cuadro para que el motor, el viento, la cinta y los golpes sigan a la telemetría.
import './sonido.css';
import { SeguidorSonido, Sonido, type PreferenciaSonido } from './index';
import { SonidoDeMotores } from './motores';
import { masaPiezaKg } from '../fisica/ruedas';
import type { Uid } from '../contratos/comunes';
import type { EstadoMotorPropio } from '../contratos/motor-propio';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import type { DefinicionPieza } from '../contratos/catalogo';
import type { Contexto } from '../arranque/contexto';
import { EVENTO_ZONA_LIBRE, type Reserva } from '../ui/zona-libre';
import { EVENTO_ALTERNAR_SILENCIO } from '../entrada/entrada';
import { motoresArmados } from '../vehiculo/reconocer-mecanismos';

/**
 * BL-MJ-5: Mayús + M (la acción `silencio` de la entrada) llega como `EVENTO_ALTERNAR_SILENCIO`; el audio lo atiende y lo marca con `preventDefault()`
 * para que la entrada sepa que alguien lo hizo. Devuelve la función que deja de oír.
 */
export function oirAtajoSilencio(destino: EventTarget, sonido: Pick<Sonido, 'alternarSilencio'>): () => void {
  const oyente = (e: Event) => {
    e.preventDefault();
    sonido.alternarSilencio();
  };
  destino.addEventListener(EVENTO_ALTERNAR_SILENCIO, oyente);
  return () => destino.removeEventListener(EVENTO_ALTERNAR_SILENCIO, oyente);
}

/** Cilindros con que suena el motor del vehículo: los del motor de cilindros con más; 4 si tiene uno sin configurar; 0 (eléctrico) si no tiene. Pura. */
export function cilindrosDelVehiculo(grafo: GrafoVehiculo, def: (tipo: string) => DefinicionPieza | undefined): number {
  let n = 0;
  let hay = false;
  for (const p of grafo.piezas) {
    if (def(p.tipo)?.categoria !== 'motor-cilindros') continue;
    hay = true;
    n = Math.max(n, p.motor?.cilindros.length ?? 0);
  }
  return hay ? n || 4 : 0;
}

/** ¿Lleva algún motor que no sea propio (de catálogo o armado a mano)? Ese sigue con la voz de siempre. Pura. */
export function llevaOtroMotor(grafo: GrafoVehiculo, def: (tipo: string) => DefinicionPieza | undefined): boolean {
  return grafo.piezas.some((p) => ['motor', 'motor-cilindros'].includes(def(p.tipo)?.categoria ?? '')) || motoresArmados(grafo, def).length > 0;
}

/**
 * Las vueltas de la voz de siempre. Sin motores propios, las de la telemetría, tal cual. Con ellos, ninguna si no hay otro motor; si lo hay, las de la telemetría, salvo que sean las de un
 * motor propio, que ya suena aparte. Pura.
 */
export function rpmDeSiempre(rpmMotor: number | undefined, propios: readonly Pick<EstadoMotorPropio, 'rpm'>[], hayOtro: boolean): number | undefined {
  if (!propios.length || rpmMotor === undefined) return rpmMotor;
  return hayOtro && !propios.some((e) => Math.abs(e.rpm - rpmMotor) < 1) ? rpmMotor : undefined;
}

/** Masa del vehículo en kg (suma de sus piezas). Pura. */
export function masaDelVehiculo(grafo: GrafoVehiculo, def: (tipo: string) => DefinicionPieza | undefined): number {
  let m = 0;
  for (const p of grafo.piezas) {
    const d = def(p.tipo);
    if (d) m += masaPiezaKg(d, p);
  }
  return m;
}

/** Lo que el botón muestra y dice, según la preferencia. Pura. */
export function rotuloSonido(p: PreferenciaSonido): { icono: string; etiqueta: string } {
  return p.silencio
    ? { icono: '🔇', etiqueta: 'Sonido apagado: tócalo para encenderlo' }
    : { icono: '🔊', etiqueta: `Sonido encendido, volumen ${Math.round(p.volumen * 100)} %: tócalo para apagarlo` };
}

/** Lo que dice el botón del viento. Pura. */
export const rotuloViento = (p: PreferenciaSonido): string => (p.viento ? 'Viento al manejar encendido: tócalo para apagarlo' : 'Viento al manejar apagado: tócalo para oírlo desde 18 km/h');

/** Aire entre el botón y el borde de la zona libre, en px (`--space-2`). */
const AIRE_PX = 8;

/**
 * Dónde va el botón de sonido, en px desde los bordes de la ventana. En el taller, abajo a la izquierda de la zona libre (la escena que no tapa ningún
 * panel), lejos de la columna de la cámara de arriba; en la prueba, arriba a la derecha de la zona libre, bajo el HUD, porque abajo están el joystick y el
 * freno. En la prueba la zona libre no descuenta el HUD (la cámara lo deja encima a propósito): `bajoHudPx` es el borde de abajo de la barra, el HUD y la
 * banda de avisos. Pura.
 */
export function lugarSonido(r: Reserva, enPrueba: boolean, bajoHudPx = 0): { izquierda?: number; abajo?: number; derecha?: number; arriba?: number } {
  return enPrueba
    ? { derecha: Math.round(r.derecha + AIRE_PX), arriba: Math.round(Math.max(r.arriba, bajoHudPx) + AIRE_PX) }
    : { izquierda: Math.round(r.izquierda + AIRE_PX), abajo: Math.round(r.abajo + AIRE_PX) };
}

const px = (n: number | undefined) => (n === undefined ? 'auto' : `${n}px`);

/** El borde de abajo, en px, de lo que la prueba pone arriba (barra, HUD, banda de avisos de F12). */
function bajoDelHud(): number {
  let abajo = 0;
  for (const e of document.querySelectorAll<HTMLElement>('.bl-barra, .bl-hud, .bl-aviso12')) {
    if (e.hidden || e.closest('[hidden]')) continue;
    const r = e.getBoundingClientRect();
    if (r.height > 0) abajo = Math.max(abajo, r.bottom);
  }
  return abajo;
}

/** Un rectángulo en px de la ventana (esquina de arriba a la izquierda y tamaño). */
export interface RectSonido {
  x: number;
  y: number;
  ancho: number;
  alto: number;
}

/** ¿Se pisan dos rectángulos? (tocarse por el borde no cuenta). Pura. */
export function sePisan(a: RectSonido, b: RectSonido): boolean {
  return a.x < b.x + b.ancho && b.x < a.x + a.ancho && a.y < b.y + b.alto && b.y < a.y + a.alto;
}

/**
 * BL-VR-14: dónde poner el botón de sonido sin tapar ningún botón ni hoja (`obstaculos`). Empieza en `base` (el sitio de `lugarSonido`); si pisa algo, busca
 * en filas de `paso` px: en la prueba hacia la izquierda y luego hacia abajo (arriba a la derecha están los botones de acción del teléfono); en el taller
 * hacia la derecha y luego hacia arriba. Siempre dentro de la ventana con `AIRE_PX` de margen. null si no queda ningún sitio libre (entonces se esconde).
 * Pura.
 */
export function lugarSinTapar(base: RectSonido, obstaculos: readonly RectSonido[], ventana: { ancho: number; alto: number }, enPrueba: boolean, paso = AIRE_PX): { x: number; y: number } | null {
  const libre = (x: number, y: number) => !obstaculos.some((o) => sePisan({ x, y, ancho: base.ancho, alto: base.alto }, o));
  const minX = AIRE_PX;
  const maxX = ventana.ancho - base.ancho - AIRE_PX;
  const minY = AIRE_PX;
  const maxY = ventana.alto - base.alto - AIRE_PX;
  if (maxX < minX || maxY < minY) return null;
  const x0 = Math.min(Math.max(base.x, minX), maxX);
  const y0 = Math.min(Math.max(base.y, minY), maxY);
  if (libre(x0, y0)) return { x: x0, y: y0 };
  const dy = enPrueba ? paso : -paso;
  const dx = enPrueba ? -paso : paso;
  for (let y = y0; y >= minY && y <= maxY; y += dy) {
    for (let x = x0; x >= minX && x <= maxX; x += dx) if (libre(x, y)) return { x, y };
  }
  // Ni en la dirección de siempre: se prueba el resto de la ventana, de arriba abajo y de izquierda a derecha.
  for (let y = minY; y <= maxY; y += paso) for (let x = minX; x <= maxX; x += paso) if (libre(x, y)) return { x, y };
  return null;
}

/**
 * Lo que el botón de sonido no puede tapar (BL-VR-14): cualquier control a la vista (botones, campos, deslizadores, el joystick) y las hojas y diálogos
 * abiertos. El editor de lógica («+ Regla» en su pie), las hojas «Vista» y «?», los botones de acción de la prueba y el panel de Planos caen aquí.
 */
export const SELECTOR_OBSTACULOS_SONIDO = [
  'button',
  'input',
  'select',
  'textarea',
  'a[href]',
  '[role="button"]',
  '[role="slider"]',
  '[role="dialog"]',
  '.bl-joystick',
  '.bl-hoja--herr',
  '.bl-forma',
  '.bl-logica',
  '.bl-recuperar',
  '.bl-modal__caja',
  // Los fondos de los diálogos (Planos, Vista, Atajos) cubren la ventana entera: con uno abierto no queda hueco y el botón se esconde.
  '.bl-modal',
  '.bl-vista-fondo',
  '.bl-ayuda',
].join(', ');

function obstaculosSonido(caja: HTMLElement): RectSonido[] {
  const r: RectSonido[] = [];
  for (const e of document.querySelectorAll<HTMLElement>(SELECTOR_OBSTACULOS_SONIDO)) {
    if (caja.contains(e) || e.closest('[hidden]')) continue;
    const b = e.getBoundingClientRect();
    if (b.width < 1 || b.height < 1) continue;
    const cs = getComputedStyle(e);
    if (cs.visibility === 'hidden' || cs.display === 'none') continue;
    if (typeof e.checkVisibility === 'function' && !e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
    r.push({ x: b.left, y: b.top, ancho: b.width, alto: b.height });
  }
  return r;
}

function colocarSonido(caja: HTMLElement, r: Reserva, enPrueba: boolean): void {
  const l = lugarSonido(r, enPrueba, enPrueba ? bajoDelHud() : 0);
  caja.style.left = px(l.izquierda);
  caja.style.bottom = px(l.abajo);
  caja.style.right = px(l.derecha);
  caja.style.top = px(l.arriba);
  // En la prueba, el sonido y el viento (el volumen se elige en el taller): ocupa lo mínimo sobre la escena.
  caja.classList.toggle('bl-sonido--prueba', enPrueba);
  apartarSonido(caja, enPrueba);
}

/** BL-VR-14: si en su sitio pisa un botón o una hoja, se corre al primer hueco libre; si no hay ninguno, se esconde hasta que lo haya. */
function apartarSonido(caja: HTMLElement, enPrueba: boolean): void {
  caja.classList.remove('bl-sonido--tapado');
  const b = caja.getBoundingClientRect();
  // Escondido («Sonido y volumen» apagado en «Más»): nada que apartar.
  if (b.width < 1 || b.height < 1) return;
  const base = { x: b.left, y: b.top, ancho: b.width, alto: b.height };
  const sitio = lugarSinTapar(base, obstaculosSonido(caja), { ancho: window.innerWidth, alto: window.innerHeight }, enPrueba);
  if (!sitio) {
    caja.classList.add('bl-sonido--tapado');
    return;
  }
  if (Math.abs(sitio.x - base.x) < 0.5 && Math.abs(sitio.y - base.y) < 0.5) return;
  caja.style.left = `${Math.round(sitio.x)}px`;
  caja.style.top = `${Math.round(sitio.y)}px`;
  caja.style.right = 'auto';
  caja.style.bottom = 'auto';
}

function crearBoton(sonido: Sonido): HTMLElement {
  const caja = document.createElement('div');
  caja.className = 'bl-sonido';
  caja.dataset.blSonido = '';
  const boton = document.createElement('button');
  boton.type = 'button';
  boton.className = 'bl-sonido__boton';
  const vol = document.createElement('input');
  vol.type = 'range';
  vol.min = '0';
  vol.max = '100';
  vol.step = '5';
  vol.className = 'bl-sonido__volumen';
  const viento = document.createElement('button');
  viento.type = 'button';
  viento.className = 'bl-sonido__boton bl-sonido__viento';
  viento.textContent = '💨';
  const pintar = (p: PreferenciaSonido) => {
    const r = rotuloSonido(p);
    boton.textContent = r.icono;
    boton.setAttribute('aria-label', r.etiqueta);
    boton.title = r.etiqueta;
    boton.setAttribute('aria-pressed', String(!p.silencio));
    caja.classList.toggle('bl-sonido--silencio', p.silencio);
    vol.value = String(Math.round(p.volumen * 100));
    const texto = `Volumen ${vol.value} %: sube hacia la derecha, baja hacia la izquierda`;
    vol.setAttribute('aria-label', texto);
    vol.title = texto;
    viento.title = rotuloViento(p);
    viento.setAttribute('aria-label', viento.title);
    viento.setAttribute('aria-pressed', String(p.viento));
  };
  boton.addEventListener('click', () => sonido.alternarSilencio());
  vol.addEventListener('input', () => sonido.fijarVolumen(Number(vol.value) / 100));
  viento.addEventListener('click', () => sonido.alternarViento());
  // Que los botones y el deslizador no se lleven el foco de las teclas del juego después de usarlos con el dedo o el ratón.
  for (const el of [boton, vol, viento]) el.addEventListener('pointerup', () => el.blur());
  sonido.alCambiar(pintar);
  pintar(sonido.preferencia);
  caja.append(boton, viento, vol);
  // Que tocarlo no gire la cámara ni elija piezas debajo.
  caja.addEventListener('pointerdown', (e) => e.stopPropagation());
  return caja;
}

/** Lo que el bucle llama en cada cuadro de dibujo: `dtS` del cuadro y el acelerador pedido (−1 a 1). */
export type CuadroAudio = (dtS: number, acelerador: number) => void;

export function registrarAudio(ctx: Contexto): CuadroAudio {
  const sonido = new Sonido();
  const seguidor = new SeguidorSonido(sonido);
  const motores = new SonidoDeMotores();
  let colocarAhora = () => {};
  if (typeof document !== 'undefined') {
    // Política de autoplay (Safari, iOS, Chrome): el contexto solo puede nacer o reanudarse dentro de un gesto.
    const gesto = () => sonido.desbloquear();
    document.addEventListener('pointerdown', gesto, { capture: true });
    document.addEventListener('keydown', gesto, { capture: true });
    // Clic suave en cada botón de la interfaz (también con Enter o Espacio, que disparan `click`).
    document.addEventListener(
      'click',
      (e) => {
        const t = e.target as Element | null;
        if (t?.closest?.('button, [role="button"], [role="tab"], [role="menuitem"], summary')) sonido.clic();
      },
      { capture: true },
    );
    oirAtajoSilencio(document, sonido);
    // F24: con la pestaña oculta no hay cuadros que muevan el motor propio, y se quedaría sonando fijo.
    document.addEventListener('visibilitychange', () => document.hidden && motores.callar());
    const caja = crearBoton(sonido);
    document.body.append(caja);
    // Se coloca en la zona libre (no tapa paleta, hojas, stats, HUD ni controles) cada vez que cambia y al entrar o salir de la prueba.
    let reserva: Reserva | null = null;
    // La zona ya medida antes de crear el botón queda en `data-zona-libre` («arriba,abajo,izquierda,derecha»).
    const ya = document.querySelector<HTMLElement>('[data-zona-libre]')?.dataset.zonaLibre?.split(',').map(Number);
    if (ya && ya.length === 4 && ya.every(Number.isFinite)) reserva = { arriba: ya[0]!, abajo: ya[1]!, izquierda: ya[2]!, derecha: ya[3]! };
    const recolocar = () => {
      if (reserva) colocarSonido(caja, reserva, !!ctx.prueba);
    };
    document.addEventListener(EVENTO_ZONA_LIBRE, (e) => {
      reserva = (e as CustomEvent<Reserva>).detail;
      recolocar();
    });
    recolocar();
    colocarAhora = recolocar;
  }
  let estabaEnPrueba = false;
  let desdeColocarS = 0;
  let grafo: GrafoVehiculo | null = null;
  let masaKg = 0;
  let cilindros = 0;
  let prueba: unknown = null;
  // F24: los motores propios sobreviven a la pausa de la repetición, así que llevan su propia cuenta de qué prueba es.
  let pruebaMotores: unknown = null;
  let otroMotor = false;
  let cortes = 0;
  let sueltas: ReadonlySet<Uid> = new Set();
  return (dtS, acelerador) => {
    const p = ctx.prueba;
    if (!!p !== estabaEnPrueba) {
      estabaEnPrueba = !!p;
      colocarAhora();
    }
    // El HUD cambia de alto con sus avisos, y las hojas se abren y cierran: cada 250 ms se vuelve a colocar el botón (BL-VR-14: también en el taller,
    // para apartarse de una hoja o un botón que apareció debajo).
    desdeColocarS += dtS;
    if (desdeColocarS >= 0.25) {
      desdeColocarS = 0;
      colocarAhora();
    }
    // F15: la repetición no suena, y tampoco la prueba en pausa al volver de ella.
    if (!p || ctx.repeticion?.detenida) {
      prueba = null;
      if (p) motores.callar();
      else if (pruebaMotores) {
        pruebaMotores = null;
        motores.salir();
      }
      return seguidor.fuera();
    }
    if (p !== prueba) {
      prueba = p;
      seguidor.olvidar();
    }
    if (ctx.pruebaGrafo && ctx.pruebaGrafo !== grafo) {
      grafo = ctx.pruebaGrafo;
      masaKg = masaDelVehiculo(grafo, ctx.def);
      cilindros = cilindrosDelVehiculo(grafo, ctx.def);
    }
    const propios = ctx.motorPropio?.estados ?? [];
    if (propios.length) {
      if (p !== pruebaMotores && grafo) {
        pruebaMotores = p;
        motores.empezar({ grafo, def: ctx.def });
        otroMotor = llevaOtroMotor(grafo, ctx.def);
        cortes = -1;
      }
      const lista = p.sim.cortesDeLaPrueba;
      if (lista.length !== cortes) {
        cortes = lista.length;
        sueltas = new Set(lista.flatMap((c) => c.cuelga));
      }
      motores.cuadro(dtS, propios, sonido.salida, sueltas);
    } else if (pruebaMotores) {
      pruebaMotores = null;
      motores.salir();
    }
    let cintaMs = 0;
    for (const l of p.sim.cintas?.lecturas() ?? []) cintaMs = Math.max(cintaMs, Math.abs(l.velocidadMs));
    seguidor.cuadro({ rpmMotor: rpmDeSiempre(p.telemetria.rpmMotor, propios, otroMotor), acelerador, velocidadMs: Math.abs(p.telemetria.velocidadKmh) / 3.6, cintaMs, masaKg, cilindros, dtS });
  };
}
