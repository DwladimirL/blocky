// Arranque · F18 (nodo `kit-etapas`, D-159 a D-162, D-167): engancha el kit que se arma por etapas. Compara y pone `src/kits/`, dibuja `src/render/silueta.ts` y lo dice
// `src/ui/kit.ts`; aquí cada botón, tecla, toque y arrastre hace lo suyo, en un solo paso de Deshacer si cambia el vehículo. Una etapa de un conjunto se arma en la mesa, que se
// abre sola al empezar y se cierra sola al terminarla. El avance no se guarda: se vuelve a comparar con cada cambio.
import { Box3, Vector3 } from 'three';
import type { Uid } from '../contratos/comunes';
import { hechasDe, juntarIguales, type PiezaKit } from '../contratos/kit';
import { grafoVacio, type GrafoVehiculo } from '../contratos/vehiculo';
import type { Candidata } from '../editor/candidata';
import type { BuscarLugar } from '../editor/conectores/taller-mano';
import { ALTO_SOBRE_DEDO_PX, aEncuadrar, caeSola } from '../editor/taller/mesa';
import { DURACION_TOQUE_MS, MOVIMIENTO_TOQUE_PX } from '../editor/taller/tipos';
import { arreglarPieza, completarEtapa, estaMal, KitAbierto, llevarPieza, nombreEnFrase, ponerPieza, sitioDeKit, sitioDeMano, type AvanceKit, type ResultadoPoner } from '../kits';
import { vaEnLaMesa } from '../editor/mesa/montar';
import { nombreLibre } from '../planos/dibujo/importar';
import type { PiezaSilueta } from '../render/silueta';
import { mostrarEnAyuda } from '../ui/ayuda-teclas';
import { centroEn, PantallaKit, textoPista, vistaDeKit, enPlural, type BotonKit, type EscenaKit, type VistaKit } from '../ui/kit';
import { leerCajaDe } from '../transmision/caja-armada';
import { cajaPieza } from '../vehiculo/geometria';
import { conjuntoParaBanco, verGirarConjunto } from './banco';
import type { Contexto } from './contexto';
import { diagnosticarEnTaller } from './taller';

/** Lo que el kit comparte con los demás archivos de enganche (`ctx.kit`). */
export interface KitEnJuego {
  /** ¿Hay un kit a medio armar? Mientras lo haya, la guía del motor calla. */
  readonly abierto: boolean;
  /** La referencia del kit que falta terminar, para guardarla con lo armado (`PlanoGuardado.armando`); null sin kit o con uno terminado. */
  readonly armando: GrafoVehiculo | null;
  /** Empieza a armar esa referencia, con sus etapas (`GrafoVehiculo.kit`), o la sigue si `armado` trae lo que ya había. Si no se puede, no cambia nada y dice por qué. */
  abrir(referencia: GrafoVehiculo, armado?: GrafoVehiculo): { ok: true } | { ok: false; motivo: string };
  /** Sale del kit: lo armado queda como un vehículo normal. */
  cerrar(): void;
  /** Se abrió, se terminó o se cerró un kit, aunque el vehículo no haya cambiado. */
  alCambiar(oyente: () => void): void;
  /** Dónde va en la etapa la pieza que se toma de la paleta; null si no la espera. */
  buscarLugar: BuscarLugar;
}

/** Lo que se abre con Mayús + K; lo pone `registrarPrimerosPasos`, que tiene la hoja. */
export const EVENTO_ABRIR_KITS = 'bl:abrir-kits';
/** Cuánto quedan a la vista «Etapa 1 lista» y «Completé la etapa», en ms. */
const AVISO_ETAPA_MS = 6000;
/** A qué distancia de su silueta encaja la pieza que se lleva arrastrando, en px. */
const IMAN_PX = 60;
const A_MEDIAS = ', a medias';

export function registrarKit(ctx: Contexto): void {
  const { raiz, escena, entrada, modelo, def, taller, ui } = ctx;
  const grafo = () => modelo.vista as GrafoVehiculo;
  let kit: KitAbierto | null = null;
  /** El paso de Deshacer en que empezó: si se deshace más atrás, vuelve el vehículo de antes y el kit se cierra. */
  let inicio = 0;
  /** El conjunto de la referencia y la mesa donde se arma, mientras no tenga piezas que lo digan. */
  let mesaPropia: { de: string; id: string } | null = null;
  let sigueDeAntes = false;
  /** El panel dice que el conjunto acaba de volver de la mesa. */
  let volvio = false;
  let etapaAntes: number | null = null;
  let hechasAntes = 0;
  /** «Completar» ya dijo lo suyo: no se repite «Etapa lista». */
  let callarEtapa = false;
  /** La pieza del kit que va en la mano, y lo que falta sumarle al soltarla (el cable, que no pasa por la mano). */
  let enMano: Uid | null = null;
  let pedida: Uid | null = null;
  let arrastre: { uid: Uid; sobre: Uid | null; suelta: Candidata | null } | null = null;
  let conTeclado = false;
  let marcada: Uid | null = null;
  const oyentes: (() => void)[] = [];

  const avance = (): AvanceKit | null => kit && kit.avance(grafo());
  const definida = (uid: Uid) => kit!.referencia.piezas.find((p) => p.uid === uid)!;
  const enFrase = (uid: Uid) => nombreEnFrase(def(definida(uid).tipo), definida(uid));
  const noSePuede = (motivo: string) => ui.aviso(`${motivo[0]!.toUpperCase()}${motivo.slice(1)}.`, 'mal');
  const contar = () => oyentes.forEach((f) => f());

  /** El conjunto armado que hace de `conjunto`: el de sus piezas puestas o, sin ninguna, la mesa que se abrió para él. */
  const conjuntoArmado = (a: AvanceKit, conjunto: string): string | null => {
    const g = grafo();
    for (const p of a.comparacion.etapas.flatMap((e) => e.piezas)) {
      if (p.puesta === null || definida(p.pieza).conjunto !== conjunto) continue;
      const suyo = g.piezas.find((x) => x.uid === p.puesta)?.conjunto;
      if (suyo !== undefined) return suyo;
    }
    return mesaPropia?.de === conjunto ? mesaPropia.id : null;
  };
  /** ¿Está abierta la mesa donde va lo de esta etapa? Una etapa de piezas de afuera va en el taller. */
  const enSuSitio = (a: AvanceKit): boolean => (a.conjunto === null ? taller.mesaAbierta === null : taller.mesaAbierta !== null && conjuntoArmado(a, a.conjunto) === taller.mesaAbierta);
  /** El conjunto que se ve girar al terminar, o null si el kit se maneja. */
  const queGira = (): string | null => {
    const g = grafo();
    const conjunto = g.piezas[0]?.conjunto;
    return conjunto !== undefined && g.piezas.every((p) => p.conjunto === conjunto) && conjuntoParaBanco(g, def, conjunto) ? conjunto : null;
  };

  /** Qué se hace con el kit terminado: verlo girar, cambiarle la marcha si es una caja (F19), o probarlo. */
  const alListo = (a: AvanceKit): 'girar' | 'marcha' | 'probar' => (!a.listo ? 'probar' : queGira() !== null ? 'girar' : leerCajaDe(grafo(), def, taller.mesaAbierta)?.datos ? 'marcha' : 'probar');

  const abrirSuMesa = (a: AvanceKit): boolean => {
    if (a.conjunto === null || enSuSitio(a)) return true;
    const suyo = conjuntoArmado(a, a.conjunto);
    const r = taller.abrirMesa(suyo !== null && grafo().conjuntos?.some((c) => c.id === suyo) ? suyo : null);
    if (!r.ok) return noSePuede(r.motivo.replace(/\.$/, '')), false;
    mesaPropia = { de: a.conjunto, id: taller.mesaAbierta! };
    const nombre = kit!.referencia.conjuntos?.find((c) => c.id === a.conjunto)?.nombre;
    if (nombre && !grafo().conjuntos?.some((c) => c.id === mesaPropia!.id)) taller.nombrarConjuntoAbierto(nombre);
    encuadrar(a);
    return true;
  };

  /** Encuadra lo que se arma en esta etapa, puesto o no: con el taller vacío no hay otra cosa que mirar. */
  const encuadrar = (a: AvanceKit): void => {
    const suyas = kit!.referencia.piezas.filter((p) => (p.conjunto ?? null) === a.conjunto);
    const caja = new Box3();
    for (const p of aEncuadrar(suyas, def)) {
      const d = def(p.tipo);
      if (d) caja.union(cajaPieza(d, llevarPieza(a.marco, p)));
    }
    escena.enfocar(caja, true);
  };

  /** El kit de una caja de cambios se mira de costado y desde arriba, del lado de la salida (F19): así el collarín no queda detrás de los engranajes. */
  const mirarLaCaja = (): void => {
    const d = leerCajaDe(kit!.referencia, def, kit!.referencia.piezas[0]?.conjunto ?? null)?.datos;
    if (!d || escena.vistaActual !== null) return;
    const [de, a] = [d.ejeEntrada, d.ejeSalida].map((u) => new Vector3(...definida(u).posicion)) as [Vector3, Vector3];
    const lado = a.sub(de).setY(0).normalize();
    const { object, target } = escena.orbita;
    const lejos = object.position.distanceTo(target);
    object.position.copy(target).addScaledVector(new Vector3(lado.x, 0.9, lado.z).addScaledVector(new Vector3(-lado.z, 0, lado.x), 0.45).normalize(), lejos);
  };

  // — Poner, arreglar y completar —

  const aplicar = (r: ResultadoPoner): boolean => {
    if (!r.ok) {
      noSePuede(r.motivo);
      if (r.choca) taller.sel.elegir({ tipo: 'pieza', pieza: r.choca });
      return false;
    }
    sigueDeAntes = false;
    volvio = false;
    kit!.elegir(null);
    const de = kit!.referencia.nombre;
    if (taller.piezaDeMano) taller.tomarPieza(null);
    // Terminado, el plano a medias vuelve a llamarse como el kit.
    const nombre = r.grafo.nombre === `${de}${A_MEDIAS}` && kit!.avance(r.grafo).listo ? de : r.grafo.nombre;
    if (!modelo.aplicarConNombre({ ...r.grafo, nombre }, r.nombre)) return false;
    taller.sel.elegir({ tipo: 'nada' });
    return true;
  };
  const conMesa = (): AvanceKit | null => {
    const a = avance();
    return a && abrirSuMesa(a) ? a : null;
  };
  const poner = (uid: Uid): void => {
    if (!conMesa()) return;
    aplicar(ponerPieza(kit!.enCurso(grafo(), taller.mesaAbierta), def, uid));
  };
  const arreglar = (uid: Uid): void => {
    if (conMesa()) aplicar(arreglarPieza(kit!.enCurso(grafo(), taller.mesaAbierta), def, uid));
  };
  const completar = (): void => {
    const a = conMesa();
    if (!a || a.etapa === null) return;
    const i = a.etapa;
    const faltaban = a.comparacion.etapas[i]!.piezas.filter((p) => p.estado === 'falta').map((p) => p.pieza);
    callarEtapa = true;
    const bien = aplicar(completarEtapa(kit!.enCurso(grafo(), taller.mesaAbierta), def, i));
    callarEtapa = false;
    if (!bien) return;
    ctx.mesa?.avisar({ tipo: 'completado', titulo: `Completé la etapa ${i + 1}`, texto: `Puse ${lista(faltaban)}.`, boton: 'Deshacer', alTocar: () => entrada.pulsarUnaVez('deshacer', 'toque'), duraMs: AVISO_ETAPA_MS });
    marcarAviso('completada');
  };
  /** «el cigüeñal, la biela y el pistón»; las iguales, juntas: «4 ruedas». */
  const lista = (uids: readonly Uid[]): string => {
    const grupos = new Map<string, number>();
    for (const u of uids) grupos.set(enFrase(u), (grupos.get(enFrase(u)) ?? 0) + 1);
    const t = [...grupos].map(([n, k]) => (k === 1 ? n : `${k} ${enPlural(n.replace(/^(la|el) /, ''))}`));
    return t.length > 1 ? `${t.slice(0, -1).join(', ')} y ${t.at(-1)}` : (t[0] ?? '');
  };
  let reloj = 0;
  /** Para las pruebas en el navegador: qué dice el aviso de abajo. */
  const marcarAviso = (que: string): void => {
    window.clearTimeout(reloj);
    raiz.dataset.kitAviso = que;
    reloj = window.setTimeout(() => delete raiz.dataset.kitAviso, AVISO_ETAPA_MS);
  };

  // — La pieza en la mano: sale ya en su lugar —

  /** La que espera esa pieza en la etapa de ahora: la de la fila que se tocó, la que sigue o la primera que falta. */
  const laQueEspera = (a: AvanceKit, tipo: string): PiezaKit | null => {
    if (a.etapa === null || !enSuSitio(a)) return null;
    const faltan = a.comparacion.etapas[a.etapa]!.piezas.filter((p) => p.estado === 'falta' && p.detalle?.tipo !== 'ocupado' && definida(p.pieza).tipo === tipo);
    return faltan.find((p) => p.pieza === pedida) ?? faltan.find((p) => p.pieza === a.sigue?.pieza) ?? faltan[0] ?? null;
  };
  const buscarLugar: BuscarLugar = (tipo) => {
    const a = avance();
    const p = a && laQueEspera(a, tipo);
    const s = p && sitioDeKit(kit!.enCurso(grafo(), taller.mesaAbierta), def, p.pieza);
    if (!s) return null;
    enMano = p.pieza;
    kit!.elegir(p.pieza);
    return { sitio: sitioDeMano(s, grafo()), medidas: s.pieza.medidas ?? {} };
  };
  const tomar = (uid: Uid): void => {
    const a = conMesa();
    const p = a?.comparacion.etapas.flatMap((e) => e.piezas).find((x) => x.pieza === uid);
    if (!a || !p || p.estado === 'hecha') return;
    kit!.elegir(uid);
    if (estaMal(p)) return pintar();
    const { tipo } = definida(uid);
    const alLado = taller.vistaMesa()?.piezas ?? grafo().piezas;
    // La primera no tiene a qué unirse y caería en el centro de la mesa o en el suelo, y una pieza grande (el tanque) no se toma con la mesa abierta: van directo a su lugar.
    if (!alLado.length || (taller.mesaAbierta !== null && (!vaEnLaMesa(def(tipo)) || caeSola(tipo, alLado)))) return poner(uid);
    pedida = uid;
    taller.tomarPieza(tipo);
    pedida = null;
    // Con el foco en la fila, Intro la tomaría otra vez en vez de colocarla.
    if (taller.piezaDeMano && document.activeElement instanceof HTMLElement) document.activeElement.blur();
    pintar();
  };
  /** La que entró por la mano llega sin su cable y sin las reglas del kit: se le suman en el mismo paso de Deshacer. */
  const terminarLaDeMano = (uid: Uid): void => {
    const a = avance();
    const p = a?.comparacion.etapas.flatMap((e) => e.piezas).find((x) => x.pieza === uid);
    if (!a || !p || p.puesta === null) return;
    const g = grafo();
    const antes = modelo.historial.indice;
    const r = arreglarPieza(kit!.enCurso(g, taller.mesaAbierta), def, uid);
    if (p.estado !== 'sin-unir' || !r.ok || r.grafo.cables.length === g.cables.length) return;
    modelo.deshacer();
    if (modelo.historial.indice < antes) modelo.aplicarConNombre(r.grafo, `Poner ${enFrase(uid)}`);
  };

  // — Arrastrar desde la lista —

  const llevar = (uid: Uid, x: number, y: number, dedo: boolean): void => {
    const a = avance();
    if (!a || a.etapa === null || !enSuSitio(a)) return;
    if (!arrastre) {
      if (taller.piezaDeMano) taller.tomarPieza(null);
      arrastre = { uid, sobre: null, suelta: null };
      raiz.dataset.kitLleva = uid;
    }
    const en = dedo ? y - ALTO_SOBRE_DEDO_PX : y;
    const iguales = juntarIguales(a.comparacion.etapas[a.etapa]!).find((g) => g.piezas.some((p) => p.pieza === uid))!.piezas.filter((p) => p.estado === 'falta');
    const cerca = iguales
      .map((p) => ({ uid: p.pieza, ...escena.aPantalla(centroEn(a, kit!.referencia, def, p.pieza)) }))
      .map((p) => ({ uid: p.uid, lejos: Math.hypot(p.x - x, p.y - en) }))
      .sort((p, q) => p.lejos - q.lejos)[0];
    const bajo = tocada(x, en);
    arrastre.sobre = bajo && iguales.some((p) => p.pieza === bajo.uid) ? bajo.uid : cerca && cerca.lejos <= IMAN_PX ? cerca.uid : null;
    const pieza = llevarPieza(a.marco, definida(arrastre.sobre ?? cerca?.uid ?? uid));
    const d = def(pieza.tipo);
    // Lejos de la silueta queda suelta en el suelo (D-165); sobre un panel, o donde no hay suelo, vuelve a la lista.
    arrastre.suelta = arrastre.sobre || document.elementFromPoint(x, y) !== escena.lienzo ? null : taller.sueltaEn(pieza, x, en);
    const donde = arrastre.sobre || arrastre.suelta ? null : escena.puntoEnPlanoCamara(x, en, pieza.posicion);
    escena.mostrarFantasma(arrastre.suelta?.pieza ?? (donde ? { ...pieza, posicion: donde } : pieza), d, arrastre.sobre !== null || !!arrastre.suelta?.valida);
    pintar();
  };
  const soltar = (donde: { x: number; y: number } | null): void => {
    const era = arrastre;
    arrastre = null;
    delete raiz.dataset.kitLleva;
    if (!era) return;
    escena.mostrarFantasma(null, undefined, true);
    if (donde && era.sobre) return poner(era.sobre);
    if (donde && era.suelta?.valida) {
      taller.dejarSuelta(era.suelta);
      return pintar();
    }
    if (donde && era.suelta) noSePuede(`no se puede dejar ahí: ${era.suelta.motivo}`);
    else if (donde) ui.aviso(`Suelta ${enFrase(era.uid)} sobre su silueta y se pone sola.`);
    pintar();
  };

  // — Tocar la silueta —

  const tocada = (x: number, y: number) => escena.silueta.tocar(x, y, escena.rayoPantalla(x, y), (p) => escena.aPantalla(p), avance()?.sigue?.pieza ?? null);
  /** El toque que empezó con la mano vacía. */
  let abajo: { id: number; x: number; y: number; t: number } | null = null;
  const contenedor = escena.lienzo.parentElement ?? escena.lienzo;
  contenedor.addEventListener(
    'pointerdown',
    (e) => {
      const sirve = !!kit && !ctx.prueba && !ctx.modoViaAbierto() && e.target === escena.lienzo && e.isPrimary && e.button === 0 && !e.shiftKey && !taller.hayHojaAbierta && !taller.sel.eligiendoMas;
      abajo = sirve ? { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now() } : null;
    },
    true,
  );
  const alSoltarEnLaEscena = (e: PointerEvent): void => {
    const de = abajo;
    abajo = null;
    if (!de || !kit || e.pointerId !== de.id || Math.hypot(e.clientX - de.x, e.clientY - de.y) > MOVIMIENTO_TOQUE_PX || performance.now() - de.t > DURACION_TOQUE_MS) return;
    const s = tocada(e.clientX, e.clientY);
    const a = avance();
    if (!s || !a) return;
    // Una pieza puesta delante de la silueta se elige como siempre, salvo que la silueta sea la que sigue.
    const pieza = escena.raycastPiezas(e.clientX, e.clientY);
    const origen = new Vector3(...escena.rayoPantalla(e.clientX, e.clientY).origen);
    if (pieza && s.uid !== a.sigue?.pieza && (!s.directa || pieza.punto.distanceTo(origen) < s.distanciaM - 1e-3)) return;
    // El toque es de la silueta: para el taller y la cámara queda en nada. Si no, elegirían la pieza de atrás y la vista se correría con cada una que se pone.
    e.stopPropagation();
    escena.lienzo.dispatchEvent(new PointerEvent('pointercancel', { pointerId: e.pointerId, pointerType: e.pointerType, isPrimary: true, bubbles: true, clientX: e.clientX, clientY: e.clientY }));
    if (!enSuSitio(a)) return void abrirSuMesa(a);
    const p = a.comparacion.etapas.flatMap((x) => x.piezas).find((x) => x.pieza === s.uid);
    if (p && estaMal(p)) arreglar(s.uid);
    else poner(s.uid);
  };
  window.addEventListener('pointerup', alSoltarEnLaEscena, true);

  // — Lo que se ve —

  const hacer = (b: BotonKit): void => {
    const a = avance();
    if (!kit || !a) return;
    switch (b) {
      case 'poner':
        return a.sigue ? poner(a.sigue.pieza) : undefined;
      case 'arreglar':
        return a.sigue ? arreglar(a.sigue.pieza) : undefined;
      case 'mesa':
        abrirSuMesa(a);
        return pintar();
      case 'completar':
        return completar();
      case 'dejar-asi':
        kit.dejarAsi(grafo());
        etapaAntes = avance()!.etapa;
        return pintar();
      case 'girar': {
        const conjunto = queGira();
        const r = conjunto === null ? null : verGirarConjunto(ctx, conjunto);
        return r && !r.ok ? ui.aviso(r.motivo, 'mal') : undefined;
      }
      case 'marcha':
        return entrada.pulsarUnaVez('cajaMarcha', 'toque');
      case 'probar':
        // Como «Probar ▶» de arriba: con piezas sueltas, avisa antes de entrar.
        return entrada.pulsarUnaVez('probar', 'toque');
      case 'otra-vez': {
        const r = abrir(kit.referencia);
        return r.ok ? undefined : noSePuede(r.motivo);
      }
      case 'cerrar':
        return cerrar();
      case 'salir':
        return preguntarSalir();
    }
  };
  const pantalla = new PantallaKit(raiz, { hacer, tomar, llevar, soltar });

  let dibujada = '';
  /** Se dibuja otra vez solo si cambió lo que falta, la etapa, dónde va o si se ve la mesa (D-167). */
  const dibujarSilueta = (a: AvanceKit | null): void => {
    const mesa = taller.mesaAbierta;
    // En una mesa que no es la del kit no hay nada suyo que mostrar.
    const van = a && !a.listo && (mesa === null || enSuSitio(a)) ? a : null;
    const aqui = (p: PiezaKit) => mesa === null || definida(p.pieza).conjunto === van!.conjunto;
    const ahora = van ? van.comparacion.etapas[van.etapa!]!.piezas.filter((p) => aqui(p) && (p.estado === 'falta' || p.estado === 'fuera-de-lugar')) : [];
    const luego = van
      ? van.comparacion.etapas.flatMap((e, i) => e.piezas.filter((p) => aqui(p) && (i > van.etapa! ? p.estado === 'falta' : i === van.etapa && p.estado === 'otra-medida')))
      : [];
    const clave = van ? JSON.stringify([ahora.map((p) => p.pieza), luego.map((p) => p.pieza), van.sigue?.pieza, van.marco, mesa]) : '';
    if (clave === dibujada) return;
    dibujada = clave;
    const una = (p: PiezaKit): PiezaSilueta => ({ uid: p.pieza, pieza: llevarPieza(van!.marco, definida(p.pieza)), def: def(definida(p.pieza).tipo)! });
    escena.silueta.dibujar(ahora.map(una), luego.map(una), van?.sigue?.pieza ?? null);
  };

  const loDeLaEscena = (a: AvanceKit, v: VistaKit): EscenaKit => {
    const marcas: EscenaKit['marcas'] = [];
    const s = a.sigue;
    const llevada = arrastre && (arrastre.sobre ?? arrastre.uid);
    if (llevada) marcas.push({ punto: centroEn(a, kit!.referencia, def, llevada), texto: '', estorba: false });
    else if (s && !taller.piezaDeMano) {
      const d = s.detalle;
      const texto = s.estado === 'fuera-de-lugar' ? 'Va aquí' : s.estado === 'otra-medida' && d?.tipo === 'medida' ? `${d.tiene} ${d.unidad}: ${enFrase(s.pieza).startsWith('la ') ? 'la' : 'el'} del kit mide ${d.pide}` : '';
      marcas.push({ punto: centroEn(a, kit!.referencia, def, s.pieza), texto, estorba: false });
    }
    if (a.etapa === null || v.mesa) return { marcas, pista: null };
    const e = a.comparacion.etapas[a.etapa]!;
    return { marcas, pista: textoPista(e.piezas.length - hechasDe(e), a.etapa + 1 < a.comparacion.etapas.length, conTeclado) };
  };

  /** El contorno rojo de la que no cuenta. En la mesa, donde no salen las marcas del diagnóstico, y en el taller, encima de ellas. */
  const marcarLaMala = (a: AvanceKit | null): void => {
    const p = a?.sigue && estaMal(a.sigue) && !taller.piezaDeMano ? a.sigue : null;
    const mala = p && (p.detalle?.tipo === 'ocupado' ? p.detalle.pieza : p.puesta);
    if (mala) escena.marcarPiezas({ marcadas: [{ uid: mala, nivel: 'rojo', uso: 1, motivo: p.motivo! }], causantes: [] });
    else if (marcada) taller.mesaAbierta === null ? diagnosticarEnTaller(ctx, modelo.grafo) : escena.marcarPiezas({ marcadas: [], causantes: [] });
    marcada = mala;
  };

  const pintar = (): void => {
    const a = ctx.prueba || ctx.modoViaAbierto() ? null : avance();
    escena.silueta.grupo.visible = !!a;
    if (!a || !kit) {
      if (!kit) dibujarSilueta(null);
      return pantalla.mostrar(null, false, null, { vuelta: false });
    }
    if (!taller.piezaDeMano || !taller.guiada) enMano = null;
    dibujarSilueta(a);
    const v = vistaDeKit(a, kit.referencia, grafo(), def, { faltaMesa: !a.listo && !enSuSitio(a) && a.conjunto !== null, alListo: alListo(a), sigueDeAntes, enMano });
    pantalla.mostrar(v, taller.mesaAbierta !== null, loDeLaEscena(a, v), { vuelta: volvio });
    marcarLaMala(a);
  };

  /** Se cerró una etapa: se dice, y si se armaba en la mesa y ya no queda nada ahí, el conjunto vuelve a su sitio. */
  const alTerminarEtapa = (i: number, yaSeDijo: boolean): void => {
    const a = avance();
    const e = a?.comparacion.etapas[i];
    if (!kit || !a || !e) return;
    const suMesa = definida(e.piezas[0]!.pieza).conjunto ?? null;
    const sigueAhi = a.comparacion.etapas.some((x) => x.piezas.some((p) => p.estado !== 'hecha' && definida(p.pieza).conjunto === suMesa));
    const hayAfuera = kit.referencia.piezas.some((p) => (p.conjunto ?? null) !== suMesa);
    if (suMesa !== null && taller.mesaAbierta !== null && hayAfuera && !sigueAhi) {
      taller.cerrarMesa();
      taller.sel.elegir({ tipo: 'nada' });
      volvio = true;
    }
    const fin = volvio ? 'El conjunto quedó en su sitio.' : `«${e.nombre}»: ${e.piezas.length} ${e.piezas.length === 1 ? 'pieza' : 'piezas'}.`;
    if (a.listo && !yaSeDijo) {
      // «¡Listo!» ya lo dice el panel: el aviso de la etapa anterior sobra.
      if (raiz.dataset.kitAviso) ctx.mesa?.avisar(null);
      delete raiz.dataset.kitAviso;
    } else if (!yaSeDijo) {
      ctx.mesa?.avisar({ tipo: 'completado', titulo: `Etapa ${i + 1} de ${a.comparacion.etapas.length} lista`, texto: fin, boton: 'Deshacer', alTocar: () => entrada.pulsarUnaVez('deshacer', 'toque'), duraMs: AVISO_ETAPA_MS });
      marcarAviso('etapa');
    }
    pintar();
  };

  let terminado = false;
  modelo.alCambiar(() => {
    if (!kit) return;
    if (modelo.historial.indice < inicio) {
      cerrar();
      return ui.aviso('El kit se cerró: Deshacer volvió a lo que tenías antes.');
    }
    const a = avance()!;
    const deLaMano = enMano;
    if (deLaMano && a.comparacion.etapas.some((e) => e.piezas.some((p) => p.pieza === deLaMano && p.puesta !== null))) {
      enMano = null;
      kit.elegir(null);
      // Fuera de este aviso: el paso que se acaba de dar se cambia por uno con su cable.
      queueMicrotask(() => kit && terminarLaDeMano(deLaMano));
    }
    const cerro = etapaAntes !== null && a.hechas > hechasAntes && (a.etapa === null || a.etapa > etapaAntes) ? etapaAntes : null;
    // Deshacer reabre la etapa: lo que decía de ella ya no es cierto.
    if (a.hechas < hechasAntes && raiz.dataset.kitAviso) {
      delete raiz.dataset.kitAviso;
      ctx.mesa?.avisar(null);
    }
    if (a.hechas !== hechasAntes) sigueDeAntes = false;
    etapaAntes = a.etapa;
    hechasAntes = a.hechas;
    const callada = callarEtapa;
    if (cerro !== null) queueMicrotask(() => alTerminarEtapa(cerro, callada));
    pintar();
    if (a.listo !== terminado) {
      terminado = a.listo;
      contar();
    }
  });

  // — Abrir y cerrar —

  /** Con un kit abierto no van «Mis piezas» ni cambiar el nombre de la mesa (`KitEtapas.md`, primer nivel; `Paleta.md`). */
  function loQueNoVa(abierto: boolean): void {
    ctx.paleta?.esconderMias(abierto);
    ctx.mesa?.fijarNombre(abierto);
  }

  function abrir(referencia: GrafoVehiculo, armado?: GrafoVehiculo): { ok: true } | { ok: false; motivo: string } {
    const r = KitAbierto.abrir(referencia, def);
    if (!r.ok) return r;
    if (ctx.prueba) ctx.volverAlTaller();
    if (ctx.modoViaAbierto()) ctx.salirVia();
    cerrar();
    taller.soltarTodo();
    // El espejo pondría cada pieza dos veces.
    if (ctx.espejo) ctx.ponerEspejo(false);
    // `kit: undefined`: lo armado no lleva etapas, y las del vehículo de antes no se le pegan (`ModeloVehiculo.copiarEn` no las quita).
    if (!armado) modelo.reemplazar({ ...grafoVacio(), nombre: referencia.nombre, kit: undefined } as GrafoVehiculo);
    else if (armado !== modelo.vista) modelo.reemplazar({ ...armado, kit: undefined } as GrafoVehiculo);
    kit = r.kit;
    loQueNoVa(true);
    inicio = modelo.historial.indice;
    const a = kit.avance(grafo());
    sigueDeAntes = !!armado && a.hechas > 0 && !a.listo;
    etapaAntes = a.etapa;
    hechasAntes = a.hechas;
    terminado = a.listo;
    taller.refrescar();
    mirarLaCaja();
    if (a.conjunto !== null) abrirSuMesa(a);
    encuadrar(a);
    pintar();
    contar();
    return { ok: true };
  }

  function cerrar(): void {
    if (!kit) return;
    if (enMano && taller.piezaDeMano) taller.tomarPieza(null);
    kit = null;
    loQueNoVa(false);
    [mesaPropia, enMano, etapaAntes, arrastre] = [null, null, null, null];
    [sigueDeAntes, volvio] = [false, false];
    if (raiz.dataset.kitAviso) ctx.mesa?.avisar(null);
    delete raiz.dataset.kitAviso;
    delete raiz.dataset.kitLleva;
    marcarLaMala(null);
    dibujada = '';
    escena.silueta.quitar();
    pantalla.responder(null);
    pintar();
    contar();
  }

  const preguntarSalir = (): void => {
    if (!kit) return;
    if (avance()!.listo) return cerrar();
    if (taller.piezaDeMano) taller.tomarPieza(null);
    pantalla.preguntarSalir(!!ctx.almacen && grafo().piezas.length > 0, (r) => void responder(r));
  };
  const responder = async (r: 'despues' | 'cerrar' | null): Promise<void> => {
    if (!r || !kit) return;
    if (r === 'despues') {
      const suyo = `${kit.referencia.nombre || 'Kit'}${A_MEDIAS}`;
      const ya = grafo().nombre;
      // El mismo plano si se venía de él; si no, uno nuevo sin pisar otro.
      const usados = new Set((await ctx.almacen!.listar().catch(() => [])).map((p) => p.nombre));
      await ctx.guardarPlano(ya.startsWith(suyo) ? ya : nombreLibre(suyo, usados));
    }
    cerrar();
  };

  // — La entrada —

  entrada.fijarConsultaF18('kit', (b) => {
    if (ctx.prueba || ctx.modoViaAbierto()) return false;
    if (b === 'kitAbrir') return true;
    // Terminada la caja, «.» le cambia la marcha (F19).
    if (kit && b === 'kitSiguiente' && alListo(avance()!) === 'marcha') return false;
    return !!kit && !taller.piezaDeMano && !pantalla.preguntando;
  });
  entrada.oirBoton('kitAbrir', () => document.dispatchEvent(new Event(EVENTO_ABRIR_KITS)));
  entrada.oirBoton('kitTomar', () => {
    const a = avance();
    if (!a) return;
    if (a.listo) return hacer(alListo(a));
    if (!enSuSitio(a) && a.conjunto !== null) return hacer('mesa');
    hacer(a.sigue && estaMal(a.sigue) ? 'arreglar' : 'poner');
  });
  entrada.oirBoton('kitCompletar', () => hacer('completar'));
  const pasar = (paso: 1 | -1) => () => {
    if (kit?.pasar(grafo(), paso)) pintar();
  };
  entrada.oirBoton('kitSiguiente', pasar(1));
  entrada.oirBoton('kitAnterior', pasar(-1));
  mostrarEnAyuda('kit');

  // Esc suelta un nivel, como siempre; sin nada que soltar, en vez de cerrar la mesa pregunta si se sale del kit.
  const deAntes = ctx.procesarSeleccionAmplia;
  ctx.procesarSeleccionAmplia = (acciones) => {
    const a = deAntes(acciones);
    // Con qué se va: con el teclado, la línea de abajo dice las teclas.
    if (Object.values(a.pulsados).some(Boolean)) conTeclado = a.fuente === 'teclado';
    if (!kit || !a.pulsados.subirNivel || taller.hayHojaAbierta || taller.sel.seleccion.tipo !== 'nada' || taller.sel.herramienta || taller.sel.eligiendoMas) return a;
    if (pantalla.preguntando) pantalla.responder(null);
    else preguntarSalir();
    return { ...a, pulsados: { ...a.pulsados, subirNivel: false } };
  };
  window.addEventListener('pointerdown', () => (conTeclado = false), true);

  let antes: unknown[] = [];
  const cuadro = () => {
    requestAnimationFrame(cuadro);
    if (!kit) return;
    const ahora = [modelo.vista, taller.mesaAbierta, taller.piezaDeMano?.tipo, taller.guiada, ctx.prueba, ctx.modoViaAbierto(), conTeclado, taller.sel.seleccion];
    if (ahora.some((x, i) => x !== antes[i])) pintar();
    antes = ahora;
    if (pantalla.visible) pantalla.seguir((p) => escena.aPantalla(p));
  };
  requestAnimationFrame(cuadro);
  const repintar = () => escena.silueta.repintar();
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', repintar);
  new MutationObserver(repintar).observe(document.documentElement, { attributes: true, attributeFilter: ['data-tema', 'data-contraste'] });

  // Para las e2e (`tests/e2e/kit-f18.cjs`): cómo va, dónde está cada silueta y cuánto suma al cuadro.
  (window as unknown as { __blockyKit?: object }).__blockyKit = {
    abrir: (g: GrafoVehiculo, armado?: GrafoVehiculo) => abrir(g, armado),
    estado: () => {
      const a = avance();
      return a && { etapa: a.etapa, sigue: a.sigue?.pieza ?? null, hechas: a.hechas, total: a.total, listo: a.listo, mesa: taller.mesaAbierta, piezas: a.comparacion.etapas.flatMap((e) => e.piezas).map((p) => [p.pieza, p.estado]) };
    },
    silueta: (uid: Uid) => {
      const a = avance();
      return a && escena.aPantalla(centroEn(a, kit!.referencia, def, uid));
    },
    costo: () => escena.silueta.costo,
    /** Lo que cuesta un cambio de avance, por separado: comparar un vehículo recién cambiado y volver a armar la silueta. */
    medir: () => {
      const g = structuredClone(grafo());
      const t0 = performance.now();
      const a = kit!.avance(g);
      const t1 = performance.now();
      dibujada = '';
      dibujarSilueta(a);
      return { compararMs: t1 - t0, siluetaMs: performance.now() - t1 };
    },
  };

  ctx.kit = {
    get abierto() {
      return kit !== null;
    },
    get armando() {
      return kit && !avance()!.listo ? kit.referencia : null;
    },
    abrir,
    cerrar,
    alCambiar: (f) => void oyentes.push(f),
    buscarLugar,
  };
}
