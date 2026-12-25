// Arranque · F18 (nodo `kit-etapas`, D-159, D-163): engancha convertir en kit lo que ya está armado y ordenar sus etapas. La pantalla es `src/ui/instrucciones.ts` y los cambios los
// calcula `src/kits/orden.ts`; aquí cada uno entra como un paso de Deshacer (`ModeloVehiculo.fijarEtapas`) y la escena muestra la etapa abierta como la verá quien arme: lo de antes
// puesto, ella en silueta y lo que sigue de puntos. El plano se guarda solo; de guardar, compartir y convertir desde Planos se encarga `planos.ts`, que se engancha con `fijarPlanos`.
import { Box3, Vector3 } from 'three';
import type { Uid, Vec3 } from '../contratos/comunes';
import { conjuntoDeEtapa, etapasDe, type EtapaKit } from '../contratos/kit';
import { nombresDePiezas } from '../contratos/nombres';
import { seleccionDeLista } from '../contratos/seleccion';
import type { GrafoVehiculo, PiezaColocada } from '../contratos/vehiculo';
import { esFemenino } from '../editor/conectores/nombres';
import type { ResultadoAccion } from '../editor/seleccion';
import { MOVIMIENTO_TOQUE_PX } from '../editor/taller/tipos';
import { conQuienSeJunta, enElAire, etapaDePieza, juntarEtapas, llevarAEtapa, nombrarEtapa, nombreEnFrase, partirEtapa, pasarDeEtapa, proponerEtapas, type CambioEtapas } from '../kits';
import type { PiezaSilueta } from '../render/silueta';
import { mostrarEnAyuda } from '../ui/ayuda-teclas';
import { EVENTO_LOGICA_ALTERNAR } from '../ui/logica/eventos';
import { Lugares } from '../ui/guia-motor';
import { PantallaInstrucciones, type AvisoInstr, type BotonPieza, type FilaInstr, type OfertaInstr, type VistaInstr } from '../ui/instrucciones';
import { enPlural } from '../ui/kit';
import { cajaOrientada, cajaPieza } from '../vehiculo/geometria';
import type { AccionesLeidas, Contexto } from './contexto';

/** Lo que hace falta para abrir la pantalla con el kit que ya está en el taller. */
export interface AbrirInstrucciones {
  /** El plano que se guarda solo; null si no hay dónde. */
  plano: string | null;
  /** El vehículo al que se vuelve al salir, si el kit es solo un conjunto suyo. */
  volverA?: GrafoVehiculo;
}

/** Lo que ponen los planos: guardar el kit, compartirlo y convertir un conjunto. */
export interface PlanosDeInstrucciones {
  guardar(plano: string, grafo: GrafoVehiculo): Promise<boolean>;
  compartir(plano: string | null): void;
  convertirConjunto(conjunto: string): ResultadoAccion;
}

/** Lo que las instrucciones comparten con los demás archivos de enganche (`ctx.instrucciones`). */
export interface InstruccionesEnJuego {
  /** ¿Está a la vista la lista de etapas para cambiarla? */
  readonly abiertas: boolean;
  /** Muestra las etapas del kit que está en el taller. */
  abrir(op: AbrirInstrucciones): void;
  /** Sale y deja el kit en el taller, guardado. */
  cerrar(): void;
  /** Un enlace o un archivo trajo un kit: armarlo o quedárselo armado. */
  ofrecerArmar(): void;
  fijarPlanos(p: PlanosDeInstrucciones): void;
}

/** Cuánto se espera desde el último cambio para guardar el plano, y cuánto queda a la vista «se partió en dos». */
const GUARDAR_MS = 800;
const AVISO_MS = 8000;
/** Con las instrucciones abiertas, del teclado y de los botones del taller solo pasan el historial y la cámara. */
const PASAN = /^(deshacer|rehacer|enfocar|verTodo|vista\w+)$/;

export function registrarInstrucciones(ctx: Contexto): void {
  const { raiz, escena, entrada, modelo, def, taller, ui } = ctx;
  const grafo = () => modelo.vista as GrafoVehiculo;
  let planos: PlanosDeInstrucciones | null = null;
  let abierto: AbrirInstrucciones | null = null;
  /** El paso de Deshacer en que se abrió: más atrás no hay kit. */
  let inicio = 0;
  let [abierta, idAbierta] = [0, ''];
  let elegida: Uid | null = null;
  let nombrando: number | null = null;
  let partida: AvisoInstr | null = null;
  let relojPartida = 0;
  let relojGuardar = 0;
  /** Lo último que falta guardar. */
  let pendiente: GrafoVehiculo | null = null;
  let guardando: Promise<unknown> = Promise.resolve();
  /** El kit que se está probando con «Armar el kit», para volver a sus etapas. */
  let probando: { grafo: GrafoVehiculo; de: AbrirInstrucciones } | null = null;

  // — Lo que se sabe del vehículo: se calcula una vez, mientras las piezas sean las mismas —

  let de: readonly PiezaColocada[] | null = null;
  let nombres = new Map<Uid, string>();
  let propuesta: EtapaKit[] = [];
  let porUid = new Map<Uid, PiezaColocada>();
  const alDia = (): void => {
    const g = grafo();
    if (de === g.piezas) return;
    de = g.piezas;
    porUid = new Map(g.piezas.map((p) => [p.uid, p]));
    propuesta = proponerEtapas(g, def);
    const deTipo = new Map<string, number>();
    for (const p of g.piezas) deTipo.set(p.tipo, (deTipo.get(p.tipo) ?? 0) + 1);
    nombres = nombresDePiezas(g, def);
    // «Batería», no «Batería 1», si es la única.
    for (const p of g.piezas) if (deTipo.get(p.tipo) === 1) nombres.set(p.uid, nombres.get(p.uid)!.replace(/ 1$/, ''));
  };
  const etapas = (): EtapaKit[] => etapasDe(grafo());

  // — Lo que se ve en la escena: lo de antes puesto, la etapa en silueta y lo demás de puntos —

  let dibujada = '';
  let puestas = '';
  let porAislar: Set<Uid> | null = null;
  const enEscena = (lista: readonly EtapaKit[]): void => {
    const g = grafo();
    const conjunto = conjuntoDeEtapa(g, lista[abierta]!);
    // La etapa de un conjunto se arma en la mesa, donde solo está él.
    const aqui = (uid: Uid) => conjunto === null || porUid.get(uid)?.conjunto === conjunto;
    const van = lista.map((e) => e.piezas.filter(aqui));
    const clave = JSON.stringify([van[abierta], van.slice(abierta + 1)]);
    if (clave !== dibujada) {
      dibujada = clave;
      const una = (uid: Uid): PiezaSilueta[] => {
        const p = porUid.get(uid);
        const d = p && def(p.tipo);
        return d ? [{ uid, pieza: p, def: d }] : [];
      };
      escena.silueta.dibujar(van[abierta]!.flatMap(una), van.slice(abierta + 1).flat().flatMap(una));
    }
    escena.silueta.grupo.visible = true;
    const antes = van.slice(0, abierta).flat();
    const firma = [...antes].sort().join();
    if (firma === puestas) return;
    puestas = firma;
    // Volver a armar las piezas puestas es de la escena y cuesta más que todo esto: va en el cuadro siguiente, una vez.
    porAislar = new Set(antes);
  };
  const aislar = (): void => {
    const suyas = porAislar;
    porAislar = null;
    if (suyas) escena.aislarPiezas((p) => suyas.has(p.uid));
  };
  let encuadrado: string | null | undefined;
  /** El vehículo entero o, con la etapa de un conjunto, solo él. */
  const encuadrar = (): void => {
    const conjunto = conjuntoDeEtapa(grafo(), etapas()[abierta]!);
    if (conjunto === encuadrado) return;
    encuadrado = conjunto;
    const caja = new Box3();
    for (const p of grafo().piezas) {
      const d = def(p.tipo);
      if (d && (conjunto === null || p.conjunto === conjunto)) caja.union(cajaPieza(d, p));
    }
    escena.enfocar(caja, true);
  };

  const halo = new Lugares(raiz);
  const ponerHalo = (): void => {
    const p = abierto && elegida ? porUid.get(elegida) : undefined;
    const d = p && def(p.tipo);
    const c = d && cajaOrientada(d, p).centro;
    halo.poner(p ? [{ punto: c ? ([c.x, c.y, c.z] as Vec3) : p.posicion, texto: '', estorba: false }] : []);
  };

  // — En palabras —

  const enFrase = (uid: Uid): string => nombreEnFrase(def(porUid.get(uid)!.tipo), porUid.get(uid)!);
  /** «las ruedas», «el motor y la batería»: las iguales, juntas. */
  const lista = (uids: readonly Uid[]): string => {
    const grupos = new Map<string, number>();
    for (const u of uids) grupos.set(enFrase(u), (grupos.get(enFrase(u)) ?? 0) + 1);
    const t = [...grupos].map(([n, k]) => (k === 1 ? n : n.replace(/^(la|el) (.*)$/, (_, a: string, x: string) => `${a === 'la' ? 'las' : 'los'} ${enPlural(x)}`)));
    return t.length > 1 ? `${t.slice(0, -1).join(', ')} y ${t.at(-1)}` : (t[0] ?? '');
  };
  const avisoAire = (l: readonly EtapaKit[]): AvisoInstr | null => {
    const a = enElAire(grafo(), l, abierta);
    if (!a) return null;
    const n = a.piezas.length;
    const tipos = new Set(a.piezas.map((u) => porUid.get(u)!.tipo));
    const corto = tipos.size === 1 ? enFrase(a.piezas[0]!).replace(/^(la|el) /, '') : 'pieza';
    const fem = esFemenino(corto);
    const titulo = n === 1 ? `Est${fem ? 'a' : 'e'} ${corto} empieza en el aire` : `Est${fem ? 'as' : 'os'} ${n} ${enPlural(corto)} empiezan en el aire`;
    return { tipo: 'aire', titulo, texto: `Se puede armar igual: se une${n === 1 ? '' : 'n'} en la etapa ${a.seUnenEn + 1}` };
  };

  const vista = (l: EtapaKit[]): VistaInstr => {
    const g = grafo();
    const motivo = (r: CambioEtapas) => (r.ok ? null : r.motivo);
    const fila = (uid: Uid): FilaInstr => ({ uid, nombre: nombres.get(uid) ?? uid, icono: ui.iconoDePieza(porUid.get(uid)!.tipo) });
    return {
      nombre: g.nombre || 'Kit',
      piezas: g.piezas.length,
      etapas: l.map((e) => ({ nombre: e.nombre, piezas: e.piezas.length, mesa: conjuntoDeEtapa(g, e) !== null })),
      abierta,
      filas: l[abierta]!.piezas.map(fila),
      elegida: elegida === null ? null : {
        uid: elegida,
        nombre: nombres.get(elegida) ?? elegida,
        no: { anterior: motivo(pasarDeEtapa(g, l, elegida, -1)), siguiente: motivo(pasarDeEtapa(g, l, elegida, 1)), partir: motivo(partirEtapa(g, l, elegida)), juntar: motivo(juntarEtapas(g, l, abierta)) },
      },
      propuestas: JSON.stringify(l) === JSON.stringify(propuesta),
      nombrando,
      aviso: partida ?? avisoAire(l),
    };
  };

  const pintar = (): void => {
    if (!abierto) return;
    alDia();
    const l = etapas();
    if (elegida && !porUid.has(elegida)) elegida = null;
    // La pieza elegida manda; si no, la etapa que estaba abierta, aunque haya cambiado de lugar.
    const suya = elegida ? etapaDePieza(l, elegida) : l.findIndex((e) => e.id === idAbierta);
    abierta = suya >= 0 ? suya : Math.min(abierta, l.length - 1);
    idAbierta = l[abierta]!.id;
    if (nombrando !== null && !l[nombrando]) nombrando = null;
    pantalla.mostrar(vista(l));
    enEscena(l);
    encuadrar();
    ponerHalo();
  };

  // — Cambiar las etapas —

  const quitarPartida = (): void => {
    window.clearTimeout(relojPartida);
    partida = null;
  };
  const aplicar = (r: CambioEtapas): boolean => {
    if (!r.ok) return ui.aviso(r.motivo), false;
    quitarPartida();
    return modelo.fijarEtapas(r.etapas, r.nombre);
  };
  const abrirEtapa = (i: number): void => {
    [elegida, nombrando] = [null, null];
    [abierta, idAbierta] = [i, etapas()[i]!.id];
    quitarPartida();
    pintar();
  };
  const elegir = (uid: Uid | null): void => {
    elegida = uid;
    quitarPartida();
    pintar();
  };
  const conPieza = (b: BotonPieza): void => {
    const uid = elegida;
    if (!abierto || !uid) return;
    const [g, l] = [grafo(), etapas()];
    const i = etapaDePieza(l, uid);
    if (b === 'anterior' || b === 'siguiente') return void aplicar(pasarDeEtapa(g, l, uid, b === 'siguiente' ? 1 : -1));
    if (b === 'juntar') {
      const otra = conQuienSeJunta(g, l, i);
      if (otra !== null) idAbierta = l[Math.min(i, otra)]!.id;
      return void aplicar(juntarEtapas(g, l, i));
    }
    const antes = l[i]!.piezas;
    if (!aplicar(partirEtapa(g, l, uid))) return;
    const corte = antes.indexOf(uid) + 1;
    partida = { tipo: 'partida', titulo: `La etapa ${i + 1} se partió en dos`, texto: `${lista(antes.slice(0, corte))} en la ${i + 1}; ${lista(antes.slice(corte))} en la ${i + 2}` };
    relojPartida = window.setTimeout(() => (quitarPartida(), pintar()), AVISO_MS);
    pintar();
  };

  // — Guardar: solo, y ya al salir —

  const guardarYa = (): Promise<unknown> => {
    window.clearTimeout(relojGuardar);
    const [plano, g, quien] = [abierto?.plano, pendiente, planos];
    pendiente = null;
    if (!plano || !g || !quien) return guardando;
    const fallo = () => ui.aviso('No pude guardar el kit en Planos: en el taller sigue como lo dejaste.', 'mal');
    // Uno detrás de otro: el último cambio es el que queda.
    return (guardando = guardando.then(() => quien.guardar(plano, g)).then((bien) => bien || fallo(), fallo));
  };
  const porGuardar = (): void => {
    pendiente = grafo();
    window.clearTimeout(relojGuardar);
    relojGuardar = window.setTimeout(() => void guardarYa(), GUARDAR_MS);
  };
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && abierto && void guardarYa());

  // — Abrir y salir —

  const abrir = (op: AbrirInstrucciones): void => {
    if (!etapasDe(grafo()).length) return;
    cerrar();
    taller.soltarTodo();
    taller.sel.elegir({ tipo: 'nada' });
    pantalla.ofrecer(null);
    probando = null;
    abierto = op;
    inicio = modelo.historial.indice;
    [abierta, idAbierta, elegida, nombrando] = [0, etapasDe(grafo())[0]!.id, null, null];
    [dibujada, puestas, encuadrado] = ['', '?', undefined];
    pintar();
    aislar();
  };
  const cerrar = (): void => {
    if (!abierto) return;
    void guardarYa();
    abierto = null;
    quitarPartida();
    porAislar = null;
    pantalla.mostrar(null);
    halo.poner([]);
    escena.silueta.quitar();
    escena.silueta.grupo.visible = false;
    escena.aislarPiezas(null);
    ctx.pintarSeleccion();
  };
  const salir = (): void => {
    const de = abierto;
    if (!de) return;
    cerrar();
    ctx.lienzo.focus({ preventScroll: true });
    if (!de.volverA) return;
    const nombre = grafo().nombre;
    modelo.reemplazar({ kit: undefined, ...de.volverA } as GrafoVehiculo);
    escena.centrarOrbita(grafo(), def);
    if (de.plano) ui.aviso(`El kit «${nombre}» quedó en Planos.`);
  };

  const armar = (): void => {
    if (!abierto || !ctx.kit) return;
    const [g, de] = [modelo.grafo, abierto];
    cerrar();
    const r = ctx.kit.abrir(g);
    if (!r.ok) {
      abrir(de);
      return ui.aviso(`El kit no se puede armar: ${r.motivo}.`, 'mal');
    }
    probando = { grafo: g, de };
  };
  ctx.kit?.alCambiar(() => {
    if (ctx.kit!.abierto) return pantalla.ofrecer(null);
    const p = probando;
    probando = null;
    // Se cerró porque se deshizo o se abrió otra cosa: la oferta sale cuando eso haya terminado.
    if (p) setTimeout(() => !abierto && !ctx.kit!.abierto && !ctx.prueba && pantalla.ofrecer({ id: 'volver', titulo: '¿Volver a las etapas?', texto: `«${p.grafo.nombre || 'Kit'}» sigue como lo dejaste.`, principal: 'Volver a las instrucciones', otra: 'Quedarme aquí', alAceptar: () => volverA(p) }));
  });
  const volverA = (p: NonNullable<typeof probando>): void => {
    taller.soltarTodo();
    modelo.reemplazar({ kit: undefined, ...p.grafo } as GrafoVehiculo);
    abrir(p.de);
  };
  const ofrecerArmar = (): void => {
    const n = etapasDe(grafo()).length;
    if (!n || !ctx.kit || ctx.kit.abierto) return;
    const o: OfertaInstr = {
      id: 'armar',
      titulo: `«${grafo().nombre || 'Kit'}» es un kit de ${n} ${n === 1 ? 'etapa' : 'etapas'}`,
      texto: 'Ármalo pieza por pieza o quédate con él ya armado.',
      principal: 'Armar por etapas',
      otra: 'Abrir armado',
      alAceptar: () => {
        const r = ctx.kit!.abrir(modelo.grafo);
        if (!r.ok) ui.aviso(`El kit no se puede armar: ${r.motivo}.`, 'mal');
      },
    };
    pantalla.ofrecer(o);
  };

  const pantalla = new PantallaInstrucciones(raiz, {
    volver: salir,
    deshacer: () => entrada.pulsarUnaVez('deshacer', ctx.esTactil() ? 'toque' : 'raton'),
    rehacer: () => entrada.pulsarUnaVez('rehacer', ctx.esTactil() ? 'toque' : 'raton'),
    armar,
    compartir: () => void guardarYa().then(() => planos?.compartir(abierto?.plano ?? null)),
    proponer: () => {
      alDia();
      elegida = null;
      // Se vuelve a la primera: es donde se ve si algo empezaba en el aire.
      [abierta, idAbierta] = [0, propuesta[0]!.id];
      aplicar({ ok: true, etapas: propuesta, nombre: 'Volver al orden propuesto' });
    },
    abrirEtapa,
    elegir,
    pieza: conPieza,
    empezarNombre: (i) => {
      abrirEtapa(i);
      nombrando = i;
      pintar();
    },
    terminarNombre: (i, texto) => {
      if (nombrando !== i) return;
      nombrando = null;
      if (texto === null || !aplicar(nombrarEtapa(grafo(), etapas(), i, texto))) pintar();
      pantalla.enfocar(`lapiz-${i}`);
    },
    recorrer: (paso) => {
      const l = etapas();
      const todas = l.flatMap((e) => e.piezas);
      const enLaAbierta = l[abierta]!.piezas;
      const desde = elegida ? todas.indexOf(elegida) + paso : todas.indexOf(paso > 0 ? enLaAbierta[0]! : enLaAbierta.at(-1)!);
      const uid = todas[Math.min(todas.length - 1, Math.max(0, desde))]!;
      elegir(uid);
      pantalla.enfocar(`pieza-${uid}`);
    },
    puedeIr: (uid, i) => {
      const r = llevarAEtapa(grafo(), etapas(), uid, i);
      return r.ok ? null : r.motivo;
    },
    soltarEn: (uid, i) => {
      // La etapa abierta sigue abierta: así se pueden llevar varias seguidas.
      const r = llevarAEtapa(grafo(), etapas(), uid, i);
      if (r.ok) elegida = null;
      aplicar(r);
    },
  });

  // — Tocar la escena: la silueta o la pieza puesta, y se abre su etapa —

  let abajo: { id: number; x: number; y: number } | null = null;
  (escena.lienzo.parentElement ?? escena.lienzo).addEventListener('pointerdown', (e) => (abajo = abierto && e.target === escena.lienzo && e.isPrimary && e.button === 0 ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null), true);
  window.addEventListener(
    'pointerup',
    (e) => {
      const era = abajo;
      abajo = null;
      if (!era || !abierto || e.pointerId !== era.id || Math.hypot(e.clientX - era.x, e.clientY - era.y) > MOVIMIENTO_TOQUE_PX) return;
      // El toque es de aquí: para el taller y la cámara queda en nada.
      e.stopPropagation();
      escena.lienzo.dispatchEvent(new PointerEvent('pointercancel', { pointerId: e.pointerId, pointerType: e.pointerType, isPrimary: true, bubbles: true, clientX: e.clientX, clientY: e.clientY }));
      const rayo = escena.rayoPantalla(e.clientX, e.clientY);
      const s = escena.silueta.tocar(e.clientX, e.clientY, rayo, (p) => escena.aPantalla(p), null);
      const puesta = escena.raycastPiezas(e.clientX, e.clientY);
      const delante = puesta && (!s || !s.directa || puesta.punto.distanceTo(new Vector3(...rayo.origen)) < s.distanciaM - 1e-3);
      const uid = delante ? puesta.pieza : (s?.uid ?? null);
      elegir(uid === elegida ? null : uid);
    },
    true,
  );
  // Aquí no se elige con las herramientas del taller.
  taller.sel.escuchar(() => abierto && taller.sel.seleccion.tipo !== 'nada' && queueMicrotask(() => abierto && taller.sel.elegir({ tipo: 'nada' })));

  // — El vehículo —

  modelo.alCambiarEtapas(() => {
    ui.habilitarDeshacer(modelo.puedeDeshacer(), modelo.puedeRehacer());
    if (!abierto) return;
    quitarPartida();
    porGuardar();
    pintar();
  });
  modelo.alCambiar(() => {
    pantalla.ofrecer(null);
    if (!abierto || de === grafo().piezas) return;
    const deshecho = modelo.historial.indice < inicio;
    // Lo que haya ahora no es el kit: el plano se queda con lo último que se cambió aquí (`pendiente`).
    cerrar();
    ui.aviso(deshecho ? 'Saliste de las instrucciones: Deshacer volvió a lo que tenías antes.' : 'Saliste de las instrucciones: el vehículo cambió.');
  });

  // — La entrada —

  entrada.fijarConsultaF18('instrucciones', () => !!abierto && elegida !== null && !pantalla.nombrando && !pantalla.arrastrando);
  entrada.oirBoton('etapaSiguiente', () => conPieza('siguiente'));
  entrada.oirBoton('etapaAnterior', () => conPieza('anterior'));
  mostrarEnAyuda('instrucciones');

  const deAntes = ctx.procesarSeleccionAmplia;
  ctx.procesarSeleccionAmplia = (acciones) => {
    if (!abierto) return deAntes(acciones);
    if (acciones.pulsados.subirNivel) {
      if (pantalla.arrastrando) pantalla.cortarArrastre();
      else if (elegida) elegir(null);
      else salir();
    }
    const pulsados = Object.fromEntries(Object.entries(acciones.pulsados).map(([b, si]) => [b, si && PASAN.test(b)])) as AccionesLeidas['pulsados'];
    return { ...acciones, pulsados };
  };
  // La mesa y Lógica no se abren encima; probar o ir a la vía sale de aquí.
  const abrirMesa = taller.abrirMesa.bind(taller);
  taller.abrirMesa = (id) => (abierto ? { ok: false, motivo: 'Sal de las instrucciones para abrir la mesa.' } : abrirMesa(id));
  window.addEventListener(EVENTO_LOGICA_ALTERNAR, (e) => abierto && e.stopPropagation(), true);
  // Después de los que ponen esas dos funciones.
  queueMicrotask(() => {
    const { entrarPrueba, entrarVia } = ctx;
    ctx.entrarPrueba = () => (cerrar(), entrarPrueba());
    ctx.entrarVia = () => (cerrar(), entrarVia());
  });

  const cuadro = (): void => {
    requestAnimationFrame(cuadro);
    if (!abierto) return;
    if (taller.piezaDeMano) taller.tomarPieza(null);
    aislar();
    pantalla.aLaVista();
    if (elegida) halo.seguir((p) => escena.aPantalla(p));
  };
  requestAnimationFrame(cuadro);

  taller.sel.ponerOyentes({ convertirEnKit: (conjunto) => planos?.convertirConjunto(conjunto) ?? { ok: false, motivo: 'Todavía no se puede.' } });

  ctx.instrucciones = {
    get abiertas() {
      return abierto !== null;
    },
    abrir,
    cerrar,
    ofrecerArmar,
    fijarPlanos: (p) => (planos = p),
  };

  // Para las e2e (`tests/e2e/instrucciones-f18.cjs`): cómo van las etapas y dónde está cada pieza en la pantalla.
  (window as unknown as { __blockyInstr?: object }).__blockyInstr = {
    estado: () => abierto && { etapas: etapas(), abierta, elegida, plano: abierto.plano, puestas: puestas ? puestas.split(',') : [] },
    guardar: () => guardarYa(),
    abrirAqui: () => abrir({ plano: null }),
    enPantalla: (uid: Uid) => {
      const p = porUid.get(uid)!;
      return escena.aPantalla(cajaOrientada(def(p.tipo)!, p).centro);
    },
    elegirConjunto: (id: string) => taller.sel.elegir(seleccionDeLista(grafo(), grafo().piezas.filter((p) => p.conjunto === id).map((p) => p.uid))),
    /** Lo que tarda la escena en volver a armar las piezas puestas, 10 veces, en ms. */
    costoEscena: () =>
      Array.from({ length: 10 }, () => {
        const suyas = new Set(etapas().slice(0, -1).flatMap((e) => e.piezas));
        const t = performance.now();
        escena.aislarPiezas((p) => suyas.has(p.uid));
        return performance.now() - t;
      }),
    /** Lo que tarda un cambio, en ms: `propio`, lo que hace este código; `conPagina`, sumado lo que tarda el navegador en medir la página. Sin volver a armar las piezas puestas, que va en el cuadro siguiente (`aislar`). */
    medir: (hacer: () => void) => {
      const t = performance.now();
      hacer();
      const propio = performance.now() - t;
      pantalla.aLaVista();
      return { propio, conPagina: performance.now() - t };
    },
  };
}
