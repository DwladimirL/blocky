// Arranque · F19 (nodos `transmision-armada` y `piezas-transmision`, D-173, D-174): engancha las piezas de la transmisión en el taller. Cada cambio del vehículo pasa por
// `alDiaTransmision`, que deja las piezas a la medida y el cardán estirado en el mismo paso de Deshacer; el panel dice el camino (`src/ui/panel-transmision.ts`), y Q, Mayús + Q, los
// botones y la silueta ponen lo que falta. Las teclas y la placa de las marchas las engancha el bloque MANEJO donde vive la prueba (`entrada.fijarConsultaF19`, `mostrarEnAyuda('marchas')`).
import type { Uid } from '../contratos/comunes';
import { configALaMedida, impideColocar, type ArbolGiro } from '../contratos/transmision';
import type { GrafoVehiculo, PiezaColocada } from '../contratos/vehiculo';
import { alDiaTransmision } from '../editor/conectores/cadena';
import { vistaDelCamino, type VistaCamino } from '../editor/conectores/camino';
import { codigoMotorPropio } from '../motor-propio/puerto';
import { EVENTO_ENCAJE, type DetalleEncaje } from '../editor/conectores/evento';
import { nombreCortoDe } from '../editor/conectores/nombres';
import { unirRuedaSuelta } from '../editor/conectores/rueda-suelta';
import { ponerLoQueFalta, type PuestaDeTransmision } from '../editor/conectores/sitios-transmision';
import { EL_PAPEL, textoAlUnir, textoDeAviso } from '../editor/conectores/textos-transmision';
import { DURACION_TOQUE_MS, MOVIMIENTO_TOQUE_PX } from '../editor/taller/tipos';
import { arbolesDeGiro } from '../transmision';
import { mostrarEnAyuda } from '../ui/ayuda-teclas';
import { gancho } from '../ui/motor-propio/gancho';
import { MarcasCamino, PanelCamino, type MarcaEscena } from '../ui/panel-transmision';
import { reparar } from '../vehiculo/dano';
import type { FiltroCambio } from '../vehiculo/modelo';
import type { Contexto } from './contexto';

/** Lo que la transmisión comparte con los demás archivos de enganche (`ctx.transmision`). */
export interface TransmisionEnJuego {
  /** El camino de cada motor del vehículo de ahora, con lo que le falta. Vacío sin piezas de transmisión. */
  readonly arboles: readonly ArbolGiro[];
}

/** Lo que falta se busca con el vehículo quieto este rato: probar cada sitio cuesta más que un cuadro. */
const ESPERA_SILUETAS_MS = 120;

export function registrarTransmision(ctx: Contexto): void {
  const { raiz, escena, entrada, modelo, def, taller, ui } = ctx;
  const grafo = () => modelo.vista as GrafoVehiculo;

  // — Cada cambio, al día: el filtro del espejo, si lo hay, va primero —
  const ponerFiltro = modelo.ponerFiltro.bind(modelo);
  modelo.ponerFiltro = (filtro: FiltroCambio | null, alRechazo = null) =>
    ponerFiltro((antes, despues) => {
      const r = filtro ? filtro(antes, despues) : { ok: true as const, grafo: despues };
      return r.ok ? { ok: true, grafo: alDiaTransmision(r.grafo, def) } : r;
    }, alRechazo);
  modelo.ponerFiltro(null);

  // — El árbol y el camino, una vez por vehículo —
  let arbolesDe: { g: GrafoVehiculo; arboles: ArbolGiro[] } | null = null;
  const arboles = (): readonly ArbolGiro[] => {
    if (arbolesDe?.g !== grafo()) arbolesDe = { g: grafo(), arboles: arbolesDeGiro(grafo(), def) };
    return arbolesDe.arboles;
  };
  ctx.transmision = {
    get arboles() {
      return arboles();
    },
  };

  let vista: VistaCamino | null = null;
  /** Lo que había en el cuadro de antes: el vehículo, la mesa, la vía, el kit y lo elegido. */
  let antes: unknown[] = [];
  /** El motor cuyo camino se mira, elegido con «ver el otro»; null: el de la pieza elegida o el primero. */
  let mirado: Uid | null = null;
  let loQueFalta: (PuestaDeTransmision & { de: GrafoVehiculo }) | null = null;
  const enTaller = () => !ctx.prueba && !ctx.modoViaAbierto() && taller.mesaAbierta === null;
  const conKit = () => ctx.kit?.abierto === true;
  const elegida = (): Uid | null => (taller.sel.seleccion.tipo === 'pieza' ? taller.sel.seleccion.pieza : null);
  const nombreDe = (uid: Uid) => nombreCortoDe(grafo(), def, uid);
  const textoDelFreno = (p: PuestaDeTransmision): string | null => {
    const m = p.freno?.enMano;
    return m?.aviso ? textoDeAviso(m, false, nombreDe)!.texto : p.freno ? (p.freno.candidata.motivo ?? 'No hay sitio') : null;
  };

  const avisarUnida = (uid: Uid): void => {
    const t = textoAlUnir(grafo(), def, uid);
    if (t) ui.aviso(t);
    document.dispatchEvent(new CustomEvent<DetalleEncaje>(EVENTO_ENCAJE, { detail: { tipo: 'encaja' } }));
  };
  taller.fijarAlUnirTransmision(avisarUnida);

  const poner = (todas: boolean): void => {
    if (!vista?.motor || !vista.faltan.length || conKit()) return;
    if (taller.piezaDeMano) taller.tomarPieza(null);
    const estaban = new Set(grafo().piezas.map((p) => p.uid));
    const r = ponerLoQueFalta(grafo(), def, vista.motor, todas);
    const freno = textoDelFreno(r);
    if (!r.puestas.length) return ui.aviso(freno ? `No cabe todavía. ${freno}.` : 'No hay dónde ponerla todavía.', 'mal');
    const una = r.puestas.length === 1 ? r.puestas[0]! : null;
    if (!modelo.aplicarConNombre(r.grafo, una ? `Poner ${EL_PAPEL[una]}` : 'Poner lo que falta')) return;
    avisarUnida(grafo().piezas.filter((p) => !estaban.has(p.uid)).at(-1)!.uid);
    if (freno) ui.aviso(`Lo demás no cabe todavía. ${freno}.`, 'mal');
  };

  /** Lo que el camino pide y no es poner una pieza de la transmisión. */
  const remediar = (que: 'mesa' | 'rueda' | 'motor'): void => {
    if (que === 'motor') return taller.tomarPieza('motor-cilindros');
    if (que === 'mesa') {
      const r = vista?.mesa ? taller.abrirMesa(vista.mesa) : null;
      if (r && !r.ok) ui.aviso(r.motivo, 'mal');
      return;
    }
    const rueda = vista?.ahora?.pieza;
    const g = rueda ? unirRuedaSuelta(grafo(), def, rueda) : null;
    if (!g) return ui.aviso('No hay dónde unirla cerca. Arrástrala hasta el chasis.', 'mal');
    if (modelo.aplicarConNombre(g, 'Unir la rueda')) ui.aviso('Rueda unida: la fuerza ya llega');
  };
  /** Q: lo único que hay por hacer. */
  const seguir = (): void => {
    const hace = vista?.ahora?.boton?.hace;
    if (hace === 'mesa' || hace === 'rueda' || hace === 'motor') {
      if (!conKit()) remediar(hace);
    } else poner(false);
  };

  // — El panel —
  const panel = new PanelCamino(raiz.querySelector<HTMLElement>('[data-prueba="panel-stats"]')!, {
    elegir: (uid) => {
      taller.sel.elegir({ tipo: 'pieza', pieza: uid });
    },
    poner,
    reparar: (uid) => {
      // Mi caja se repara entera: su fila es de todas sus piezas.
      taller.repararDano(vista?.armada?.includes(uid) ? [...vista.armada] : [uid]);
    },
    aLaMedida: (uid) => {
      const g = reparar(modelo.grafo, [uid]).grafo;
      const piezas = g.piezas.map((p) => {
        if (p.uid !== uid) return p;
        const { transmision, ...resto } = p;
        const config = configALaMedida(transmision);
        return config ? { ...resto, transmision: config } : resto;
      });
      if (modelo.aplicarConNombre({ ...g, piezas }, 'Reparar y a la medida')) ui.aviso(textoAlUnir(grafo(), def, uid) ?? 'Reparada, a la medida del motor');
    },
    remediar,
    irrompible: (si) => {
      modelo.fijarIrrompible(si);
    },
    otro: () => {
      const cual = vista?.otro ?? null;
      taller.sel.elegir({ tipo: 'nada' });
      antes[4] = null;
      mirado = cual;
      pintar();
    },
  });
  const marcas = new MarcasCamino(raiz);

  // — La silueta de lo que falta —
  let reloj = 0;
  const buscarLoQueFalta = (): void => {
    window.clearTimeout(reloj);
    const g = grafo();
    if (loQueFalta?.de === g) return;
    loQueFalta = null;
    if (!vista?.motor || !vista.faltan.length || !enTaller()) return;
    const motor = vista.motor;
    reloj = window.setTimeout(() => {
      if (g !== grafo() || !enTaller()) return;
      loQueFalta = { ...ponerLoQueFalta(g, def, motor, true), de: g };
      pintar();
    }, ESPERA_SILUETAS_MS);
  };

  let firmaDibujo = '';
  let porPoner: readonly PiezaColocada[] = [];
  const dibujar = (): void => {
    const g = grafo();
    const enMano = enTaller() ? taller.transmisionEnMano : null;
    const hay = new Set(g.piezas.map((p) => p.uid));
    const nuevas = vista && !enMano && !conKit() && enTaller() && loQueFalta?.de === g ? loQueFalta.grafo.piezas.filter((p) => !hay.has(p.uid)) : [];
    porPoner = nuevas;
    const suya = elegida();
    const atraves = enMano ? [enMano.pieza] : suya && vista?.filas.some((f) => f.uid === suya && f.papel !== 'motor' && f.papel !== 'ruedas') ? [suya] : [];
    const puestas = atraves.map((u) => (enMano?.grafo ?? g).piezas.find((p) => p.uid === u));
    const firma = JSON.stringify([puestas, enMano?.grafo.giros, nuevas]);
    if (firma !== firmaDibujo) {
      firmaDibujo = firma;
      escena.transmision.verAtraves(enMano?.grafo ?? g, atraves, def);
      const una = (p: (typeof nuevas)[number]) => ({ uid: p.uid, pieza: p, def: def(p.tipo)! });
      escena.transmision.faltan(nuevas.slice(0, 1).map(una), nuevas.slice(1).map(una));
    }
    const aviso = enMano?.dice?.aviso;
    const enEscena: MarcaEscena[] = enTaller()
      ? [
          ...nuevas.map((p) => ({ e: 'falta' as const, punto: p.posicion, falta: p })),
          ...(aviso?.codigo === 'angulo' ? puestas.flatMap((p) => (p ? [{ e: impideColocar(aviso) ? ('rota' as const) : ('avisa' as const), punto: p.posicion, cifra: `${Math.round(aviso.grados)}°` }] : [])) : []),
          ...(vista?.filas ?? []).flatMap((f) => {
            const p = f.e === 'avisa' || f.e === 'rota' ? g.piezas.find((x) => x.uid === f.uid) : undefined;
            return p ? [{ e: f.e as 'avisa' | 'rota', punto: p.posicion }] : [];
          }),
        ]
      : [];
    marcas.poner(enEscena);
  };

  const pintar = (): void => {
    const deAntes = vista;
    vista = vistaDelCamino(grafo(), def, elegida() ?? mirado, escena.transmision.rotas);
    buscarLoQueFalta();
    // Con la primera pieza puesta, el panel pasa solo a decir qué sigue; y si volvió algo roto, también.
    if (vista && (!deAntes || (vista.filas.some((f) => f.e === 'rota') && !deAntes.filas.some((f) => f.e === 'rota')))) panel.ver('camino');
    if (!vista && deAntes) panel.ver('vehiculo');
    const freno = loQueFalta?.de === grafo() && !loQueFalta.puestas.length ? textoDelFreno(loQueFalta) : null;
    panel.mostrar(vista, { conKit: conKit(), freno });
    dibujar();
  };

  // Tocar la silueta pone la que sigue. El toque es de ella: para el taller y la cámara queda en nada.
  let abajo: { id: number; x: number; y: number; t: number } | null = null;
  const contenedor = escena.lienzo.parentElement ?? escena.lienzo;
  contenedor.addEventListener(
    'pointerdown',
    (e) => {
      const sirve = !!vista?.faltan.length && !conKit() && enTaller() && !taller.piezaDeMano && e.target === escena.lienzo && e.isPrimary && e.button === 0 && !e.shiftKey && !taller.hayHojaAbierta && !taller.sel.eligiendoMas;
      abajo = sirve ? { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now() } : null;
    },
    true,
  );
  window.addEventListener(
    'pointerup',
    (e) => {
      const de = abajo;
      abajo = null;
      if (!de || e.pointerId !== de.id || Math.hypot(e.clientX - de.x, e.clientY - de.y) > MOVIMIENTO_TOQUE_PX || performance.now() - de.t > DURACION_TOQUE_MS) return;
      if (!escena.transmision.silueta.tocar(e.clientX, e.clientY, escena.rayoPantalla(e.clientX, e.clientY), (p) => escena.aPantalla(p), null)?.directa) return;
      // Sobre el motor, el toque es suyo y lo elige: para poner lo que falta, ahí está el «+».
      if (vista?.motor && gancho.de?.marca.toca(vista.motor, porPoner, e.clientX, e.clientY)) return;
      e.stopPropagation();
      escena.lienzo.dispatchEvent(new PointerEvent('pointercancel', { pointerId: e.pointerId, pointerType: e.pointerType, isPrimary: true, bubbles: true, clientX: e.clientX, clientY: e.clientY }));
      poner(false);
    },
    true,
  );

  // — Las teclas: con un kit abierto, Q es del kit —
  entrada.fijarConsultaF19('camino', (boton) => enTaller() && !conKit() && !!vista && (vista.faltan.length > 0 || (boton === 'caminoPoner' && !!vista.ahora?.boton && vista.ahora.boton.hace !== 'reparar')));
  entrada.oirBoton('caminoPoner', seguir);
  entrada.oirBoton('caminoCompletar', () => poner(true));
  mostrarEnAyuda('camino');

  let mano: unknown = null;
  const cuadro = () => {
    requestAnimationFrame(cuadro);
    if (ctx.prueba) {
      // Con sus vueltas giran el cardán y los semiejes, y lo que se rompió se recuerda para decir la causa al volver.
      escena.transmision.poner(ctx.prueba.telemetria.transmisiones ?? []);
      return void (antes = []);
    }
    // F24: también cuando baja el código de tu motor, que trae sus cifras.
    const ahora = [modelo.vista, taller.mesaAbierta, ctx.modoViaAbierto(), conKit(), elegida(), codigoMotorPropio()];
    if (ahora.some((x, i) => x !== antes[i]) || !antes.length) {
      if (ahora[4] !== antes[4]) {
        mirado = null;
        // F24 (M11): tocar tu motor enseña sus cifras, no el camino.
        if (antes.length && grafo().piezas.some((p) => p.uid === ahora[4] && p.motorPropio)) panel.ver('vehiculo');
      }
      antes = ahora;
      pintar();
    }
    if (!vista && !taller.piezaDeMano && mano === null) return;
    // La pieza en la mano se mueve con cada cuadro, sin que cambie el vehículo.
    const m = taller.transmisionEnMano;
    const firma = m && JSON.stringify([m.grafo.piezas.find((p) => p.uid === m.pieza), m.grafo.giros]);
    if (firma !== mano) {
      mano = firma;
      dibujar();
    }
    const [motor, marca] = [vista?.motor, gancho.de?.marca];
    marcas.seguir((p) => escena.aPantalla(p), raiz.clientWidth - escena.zonaReservada.derecha, motor && marca ? (p) => marca.lugar(motor, p) : undefined);
  };
  requestAnimationFrame(cuadro);
  const repintar = () => {
    escena.transmision.silueta.repintar();
    firmaDibujo = '';
    dibujar();
  };
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', repintar);
  new MutationObserver(repintar).observe(document.documentElement, { attributes: true, attributeFilter: ['data-tema', 'data-contraste'] });

  // Para las e2e (`tests/e2e/transmision-f19.cjs`): qué dice el camino, dónde está la silueta que sigue y cuánto suma al cuadro.
  (window as unknown as { __blockyTransmision?: object }).__blockyTransmision = {
    camino: () => vista,
    silueta: () => {
      const hay = new Set(grafo().piezas.map((p) => p.uid));
      const p = loQueFalta?.grafo.piezas.find((x) => !hay.has(x.uid));
      return p ? escena.aPantalla(p.posicion) : null;
    },
    llamadas: () => escena.transmision.llamadas,
  };
}
