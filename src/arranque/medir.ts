// Arranque · F22, D-197 (nodo `medir-revisar`): Medir (Mayús + N) y Revisar choques (Mayús + C). Llena `ctx.medir`, da de alta sus dos entradas de «Vistas» y suma el centro de masa a la
// sección «Pieza». Las cuentas son de `src/medir/`; lo que se ve, de `src/ui/medir.ts` y `src/ui/choques.ts`. Nada de esto cambia el vehículo, salvo el arreglo que se acepta.
import { Box3, Vector3, type Vector3Tuple } from 'three';
import type { Uid } from '../contratos/comunes';
import type { ModoTaller } from '../contratos/inspector';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { modoDePieza } from '../contratos/vista-piezas';
import { MOVIMIENTO_TOQUE_PX } from '../editor/taller/tipos';
import { medir, type Medida } from '../medir/medir';
import { formaDePieza } from '../relaciones/forma';
import { referenciasDe, tocar, type ReferenciaPuesta } from '../relaciones/referencia';
import { mostrarEnAyuda } from '../ui/ayuda-teclas';
import { BarraChoques, buscarArreglo, firmaDeRevision, RECORRIDO, revisarTodo, textoArreglo, textoChoque, textoJusto, textoMm, type Arreglo, type AvanceRevision, type Revision } from '../ui/choques';
import { BarraMedir, CapaMedidas, conCentroDeMasa, dichoDeDos, dichoDeUna, ManchasEnEscena, nombreDeReferencia, trazoDe, vector, type EtiquetaEnEscena, type TrazoMedir } from '../ui/medir';
import { cuaternionDe } from '../vehiculo/geometria';
import type { AccionesLeidas, Contexto } from './contexto';

/** A cuántos píxeles de un borde o de una esquina se toca eso y no la cara. */
const IMAN_PX = { dedo: 14, raton: 7 };
/** Cuánto se trabaja en cada cuadro mientras se revisa: deja sitio para dibujar. */
const TRABAJO_MS = 30;
/** Lo que del teclado sigue valiendo mientras se mide: mirar y deshacer. */
const PASAN = /^(deshacer|rehacer|enfocar|verTodo|vista\w+)$/;

export function registrarMedir(ctx: Contexto): void {
  const { raiz, escena, entrada, modelo, def, taller, ui, lienzo } = ctx;
  const enTaller = () => !ctx.prueba && !ctx.modoViaAbierto();
  const capa = new CapaMedidas(raiz);
  const manchas = new ManchasEnEscena(escena.scene);

  /** Lo que se mira: con la mesa abierta, solo lo que está en ella. */
  const grafoALaVista = (): GrafoVehiculo => {
    const g = modelo.vista as GrafoVehiculo;
    const mesa = taller.mesaAbierta;
    if (mesa === null) return g;
    const piezas = g.piezas.filter((p) => p.conjunto === mesa);
    const son = new Set(piezas.map((p) => p.uid));
    return { ...g, piezas, uniones: g.uniones.filter((u) => son.has(u.a.pieza) && son.has(u.b.pieza)) };
  };
  const impedida = (): string | null => {
    if (!enTaller()) return 'Vuelve al taller';
    if (ctx.instrucciones?.abiertas) return 'Sal de las instrucciones';
    return modelo.vista.piezas.length ? null : 'Todavía no hay piezas';
  };
  /** Deja la escena sola: nada elegido, sin herramienta ni pieza en la mano, y sin otro modo abierto. */
  const despejar = () => {
    for (const otro of [ctx.relacionar, ctx.moverMecanismo, ctx.explotar, ctx.pasos]) if (otro?.abierto) otro.cerrar();
    if (taller.piezaDeMano) taller.tomarPieza(null);
    if (taller.sel.herramienta) taller.sel.cerrarHerramienta();
    taller.sel.elegir({ tipo: 'nada' });
  };

  // — Medir —

  const toque = document.createElement('div');
  toque.className = 'bl-medir-toque';
  toque.hidden = true;
  lienzo.insertAdjacentElement('afterend', toque);
  const barra = new BarraMedir(raiz, { otra: () => (empezar(), lienzo.focus({ preventScroll: true })), listo: () => cerrarMedir() });
  let midiendo = false;
  let tocadas: ReferenciaPuesta[] = [];
  let medida: Medida | null = null;
  let candidata: ReferenciaPuesta | null = null;

  const TOKEN = ['--accent', '--forma-herramienta'] as const;
  const pintarMedir = () => {
    const g = modelo.vista as GrafoVehiculo;
    manchas.vaciar();
    if (!midiendo) return void (barra.mostrar(null), capa.poner([], []));
    const trazos: TrazoMedir[] = [];
    const etiquetas: EtiquetaEnEscena[] = [];
    tocadas.forEach((r, i) => {
      manchas.referencia(r, TOKEN[i]!);
      const t = trazoDe(r, i ? 'dos' : 'uno');
      if (t) trazos.push(t);
      etiquetas.push({ punto: r.toque ?? r.punto, texto: String(i + 1), clase: i ? 'dos' : 'uno' });
    });
    if (candidata) {
      manchas.referencia(candidata, '--hud-ink', 0.35);
      const t = trazoDe(candidata, 'candidata');
      if (t) trazos.push(t);
    }
    const dice = medida ? dichoDeDos(medida) : tocadas[0] ? dichoDeUna(tocadas[0]) : null;
    if (medida) {
      const [a, b] = [vector(medida.desde), vector(medida.hasta)];
      trazos.push({ a, b, clase: 'raya' });
      etiquetas.push({ punto: a.clone().add(b).multiplyScalar(0.5), texto: dice!.grande.split(' · ')[0]!, clase: 'medida' });
    } else if (dice?.grande) etiquetas.push({ punto: tocadas[0]!.toque ?? tocadas[0]!.punto, texto: dice.grande, clase: 'medida' });
    capa.poner(trazos, etiquetas);
    const aproximado = tocadas.some((r) => {
      const p = g.piezas.find((x) => x.uid === r.ref.pieza);
      return !!p && r.ref.conector === undefined && formaDePieza(def(p.tipo)!, p).aproximada;
    });
    barra.mostrar({ tocadas: tocadas.map((r) => nombreDeReferencia(g, def, r)), dice, aproximado, candidata: candidata && nombreDeReferencia(g, def, candidata) });
  };
  const empezar = () => {
    tocadas = [];
    medida = null;
    candidata = null;
    porRecorrer = null;
    pintarMedir();
  };
  const elegir = (r: ReferenciaPuesta) => {
    // La tercera empieza de nuevo.
    if (tocadas.length === 2) tocadas = [];
    tocadas.push(r);
    medida = tocadas.length === 2 ? medir(tocadas[0]!, tocadas[1]!) : null;
    pintarMedir();
  };

  /** Lo que hay bajo el dedo o el ratón, en lo que se ve. */
  const referenciaEn = (x: number, y: number, dedo: boolean): ReferenciaPuesta | null => {
    const g = grafoALaVista();
    const rayo = escena.rayoPantalla(x, y);
    const seVe = (uid: Uid) => !ctx.ver || /normal|lineas/.test(modoDePieza(ctx.ver.vista, uid));
    const visto = escena.raycastPiezas(x, y);
    // Por un agujero el rayo pasa de largo, y es justo lo que se quiere tocar: gana salvo que tenga dentro la pieza que se ve.
    const redondo = tocar({ piezas: g.piezas.filter((p) => seVe(p.uid)) }, def, rayo, { clases: ['eje'] });
    if (redondo?.hueco && redondo.ref.pieza !== visto?.pieza) {
      const lejos = visto ? visto.punto.distanceTo(redondo.toque!) : Infinity;
      if (lejos > redondo.largoM!) return redondo;
    }
    const pieza = visto && g.piezas.find((p) => p.uid === visto.pieza);
    if (!pieza) return null;
    const sola = { piezas: [pieza] };
    const cara = tocar(sola, def, rayo, { clases: ['cara'] });
    const imanM = escena.metrosPorPx(visto.punto.distanceTo(new Vector3(...rayo.origen))) * (dedo ? IMAN_PX.dedo : IMAN_PX.raton);
    // En una cara chica, el centro sigue siendo la cara y no sus bordes.
    const cerca = cara ? Math.min(imanM, 0.2 * Math.sqrt(cara.areaM2!)) : imanM;
    return tocar(sola, def, rayo, { clases: ['eje'], imanM: cerca }) ?? tocar(sola, def, rayo, { imanM: cerca });
  };

  // Un toque corto elige; arrastrar y pellizcar siguen siendo de la cámara, que mientras se mide escucha aquí.
  let abajo: { id: number; x: number; y: number } | null = null;
  const dedos = new Set<number>();
  toque.addEventListener('pointerdown', (e) => {
    dedos.add(e.pointerId);
    abajo = dedos.size === 1 && e.button === 0 ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null;
  });
  const soltar = (e: PointerEvent, vale: boolean) => {
    dedos.delete(e.pointerId);
    const era = abajo;
    if (era?.id === e.pointerId) abajo = null;
    if (!vale || !era || era.id !== e.pointerId || Math.hypot(e.clientX - era.x, e.clientY - era.y) > MOVIMIENTO_TOQUE_PX) return;
    const r = referenciaEn(e.clientX, e.clientY, e.pointerType !== 'mouse');
    candidata = null;
    if (r) elegir(r);
    else pintarMedir();
  };
  toque.addEventListener('pointerup', (e) => soltar(e, true));
  toque.addEventListener('pointercancel', (e) => soltar(e, false));
  toque.addEventListener('contextmenu', (e) => e.preventDefault());

  // Con el teclado: Tab pasa por las caras y los ejes a la vista, de lo más cercano a lo más lejano, e Intro elige.
  let porRecorrer: { camara: string; lista: ReferenciaPuesta[]; i: number } | null = null;
  const camara = () => escena.camaraTaller.matrixWorld.elements.map((x) => x.toFixed(3)).join() + escena.camaraTaller.zoom;
  const aLaVista = (r: ReferenciaPuesta): boolean => {
    const medio = r.direccion && r.clase === 'eje' ? r.direccion.clone().multiplyScalar(r.largoM! / 2) : null;
    const puntos = medio ? [r.punto, r.punto.clone().add(medio), r.punto.clone().sub(medio)] : [r.punto, ...(r.tris ?? []).slice(0, 2).map((t) => t.a.clone().add(t.b).add(t.c).divideScalar(3))];
    return puntos.some((p) => {
      const q = escena.mundoAPantalla(p);
      if (!q || document.elementFromPoint(q.x, q.y) !== toque) return false;
      if (r.hueco) return referenciaEn(q.x, q.y, false)?.ref.pieza === r.ref.pieza;
      return escena.raycastPiezas(q.x, q.y)?.pieza === r.ref.pieza;
    });
  };
  const recorrer = (paso: 1 | -1) => {
    const c = camara();
    if (porRecorrer?.camara !== c) {
      const g = grafoALaVista();
      const ojo = escena.camaraTaller.position;
      const lista = g.piezas
        .flatMap((p) => [...referenciasDe(g, def, p.uid, 'cara').filter((r) => r.direccion!.dot(ojo.clone().sub(r.punto)) > 0), ...referenciasDe(g, def, p.uid, 'eje')])
        .map((r) => ({ r, d: r.punto.distanceTo(ojo) }))
        .sort((a, b) => a.d - b.d)
        .map((x) => x.r);
      // Si la cámara se movió, se sigue desde la que estaba propuesta.
      const iba = candidata && JSON.stringify(candidata.ref);
      const i = iba ? lista.findIndex((r) => JSON.stringify(r.ref) === iba) : -1;
      porRecorrer = { camara: c, lista, i: i < 0 && paso < 0 ? 0 : i };
    }
    const { lista } = porRecorrer;
    for (let n = 0; n < lista.length; n++) {
      porRecorrer.i = (porRecorrer.i + paso + lista.length) % lista.length;
      const r = lista[porRecorrer.i]!;
      if (!aLaVista(r)) continue;
      candidata = r;
      return pintarMedir();
    }
    ui.aviso('Desde aquí no se ve ninguna cara ni eje. Gira la cámara.');
  };

  const abrirMedir = () => {
    const no = impedida();
    if (no) return ui.aviso(no);
    if (midiendo) return;
    cerrarChoques();
    despejar();
    midiendo = true;
    raiz.dataset.medir = '';
    toque.hidden = false;
    dedos.clear();
    escena.orbita.disconnect();
    escena.orbita.connect(toque);
    lienzo.focus({ preventScroll: true });
    empezar();
    ctx.entradasVista.avisar();
  };
  const cerrarMedir = () => {
    if (!midiendo) return;
    midiendo = false;
    delete raiz.dataset.medir;
    toque.hidden = true;
    escena.orbita.disconnect();
    escena.orbita.connect(lienzo);
    empezar();
    // Las flechas y Tab vuelven a ser de quien eran.
    ctx.pintarSeleccion();
    lienzo.focus({ preventScroll: true });
    ctx.entradasVista.avisar();
  };

  // — Revisar choques —

  const barraChoques = new BarraChoques(raiz, {
    cancelar: () => cerrarChoques(),
    listo: () => cerrarChoques(),
    otraVez: () => revisar(),
    elegir: (i) => elegirChoque(i),
    arreglar: () => arreglar(),
    verDeCerca: () => verDeCerca(),
  });
  interface Ronda {
    grafo: GrafoVehiculo;
    firma: string;
    mesa: string | null;
    pasos: Generator<AvanceRevision, Revision, void> | null;
    avance: AvanceRevision;
    revision: Revision | null;
    elegido: number;
    busca: Generator<void, Arreglo | null, void> | null;
    arreglo: Arreglo | null;
    vieja: boolean;
  }
  let ronda: Ronda | null = null;

  const pintarChoques = () => {
    if (!ronda) return void barraChoques.mostrar(null);
    const { revision: r, grafo } = ronda;
    if (!r && !ronda.vieja) return barraChoques.mostrar({ estado: 'revisando', avance: ronda.avance });
    barraChoques.mostrar({
      estado: ronda.vieja ? 'vieja' : 'lista',
      choques: (r?.choques ?? []).map((c) => textoChoque(grafo, def, c)),
      elegido: ronda.elegido,
      arreglo: ronda.arreglo && textoArreglo(grafo, def, ronda.arreglo),
      justo: r ? textoJusto(grafo, def, r.justo) : '',
      recorrido: r ? RECORRIDO[r.recorrido] : '',
    });
  };
  const senalar = () => {
    if (midiendo) return;
    manchas.vaciar();
    const c = ronda && !ronda.vieja ? ronda.revision?.choques[ronda.elegido] : undefined;
    if (!c) return capa.poner([], []);
    const d = def(c.cual.tipo)!;
    // Donde estaba al chocar: a mitad de la vuelta no es donde está armada.
    const puesta = new Vector3(...c.cual.posicion);
    const giro = cuaternionDe(c.cual.rotacion);
    const en = (v: Vector3) => v.clone().applyQuaternion(giro).add(puesta);
    manchas.triangulos(formaDePieza(d, c.cual).tris.map((t) => ({ a: en(t.a), b: en(t.b), c: en(t.c), normal: t.normal })), '--ghost-invalid', 0.6);
    capa.poner([], [{ punto: vector(c.centro), texto: `✕ ${textoMm(c.seMeteM)}`, clase: 'choque' }]);
  };
  const elegirChoque = (i: number) => {
    if (!ronda?.revision) return;
    ronda.elegido = i;
    ronda.arreglo = null;
    const c = ronda.revision.choques[i];
    ronda.busca = c ? buscarArreglo(ronda.grafo, def, c) : null;
    pintarChoques();
    senalar();
  };
  const verDeCerca = () => {
    const c = ronda?.revision?.choques[ronda.elegido];
    if (!c) return;
    const caja = new Box3(new Vector3(...(c.min as Vector3Tuple)), new Vector3(...(c.max as Vector3Tuple)));
    // Con algo de lo que lo rodea, para saber dónde se está mirando.
    escena.enfocar(caja.expandByScalar(Math.max(0.05, 0.5 * caja.getSize(new Vector3()).length())), true);
  };
  const arreglar = () => {
    const a = ronda?.arreglo;
    if (!a || ronda!.vieja) return;
    // Con la mesa abierta se revisó solo lo suyo: el cambio va en el vehículo entero.
    const nuevas = new Map(a.grafo.piezas.map((p) => [p.uid, p]));
    const g = modelo.grafo;
    modelo.aplicarConNombre({ ...g, piezas: g.piezas.map((p) => (p.uid === a.pieza ? nuevas.get(p.uid)! : p)) }, a.nombre);
    revisar();
  };
  const revisar = () => {
    const grafo = structuredClone(grafoALaVista());
    ronda = { grafo, firma: firmaDeRevision(grafo), mesa: taller.mesaAbierta, pasos: revisarTodo(grafo, def), avance: { parte: 0, choques: 0 }, revision: null, elegido: 0, busca: null, arreglo: null, vieja: false };
    pintarChoques();
    senalar();
  };
  const abrirChoques = () => {
    const no = impedida();
    if (no) return ui.aviso(no);
    cerrarMedir();
    despejar();
    raiz.dataset.choques = '';
    revisar();
    ctx.entradasVista.avisar();
  };
  const cerrarChoques = () => {
    if (!ronda) return;
    ronda = null;
    delete raiz.dataset.choques;
    barraChoques.mostrar(null);
    manchas.vaciar();
    capa.poner([], []);
    ctx.entradasVista.avisar();
  };
  /** ¿Lo que se revisó sigue siendo lo que hay? Deshacer hasta ahí lo vuelve a poner al día. */
  const ponerAlDia = () => {
    if (!ronda) return;
    const vieja = ronda.mesa !== taller.mesaAbierta || firmaDeRevision(grafoALaVista()) !== ronda.firma;
    if (vieja === ronda.vieja) return;
    ronda.vieja = vieja;
    // A medias ya no sirve terminarla.
    if (vieja && !ronda.revision) ronda.pasos = null;
    else if (!vieja && !ronda.revision) return revisar();
    pintarChoques();
    senalar();
  };
  const trabajar = () => {
    if (!ronda || ronda.vieja) return;
    const hasta = performance.now() + TRABAJO_MS;
    if (ronda.pasos) {
      do {
        const x = ronda.pasos.next();
        if (!x.done) {
          ronda.avance = x.value;
          continue;
        }
        ronda.pasos = null;
        ronda.revision = x.value;
        return elegirChoque(0);
      } while (performance.now() < hasta);
      return pintarChoques();
    }
    while (ronda.busca && performance.now() < hasta) {
      const x = ronda.busca.next();
      if (!x.done) continue;
      ronda.busca = null;
      ronda.arreglo = x.value;
      if (x.value) pintarChoques();
    }
  };

  // — Lo que los dos comparten: el vehículo, la entrada y cada cuadro —

  modelo.alCambiar(() => {
    if (midiendo) empezar();
    ponerAlDia();
  });
  // Elegir una pieza (en el árbol) o abrir una herramienta es pasar a otra cosa.
  taller.sel.escuchar(() => {
    if (midiendo && (taller.sel.seleccion.tipo !== 'nada' || taller.sel.herramienta)) queueMicrotask(cerrarMedir);
  });
  queueMicrotask(() => {
    const { entrarPrueba, entrarVia } = ctx;
    const cerrar = () => (cerrarMedir(), cerrarChoques());
    ctx.entrarPrueba = () => (cerrar(), entrarPrueba());
    ctx.entrarVia = () => (cerrar(), entrarVia());
  });

  entrada.fijarConsultaF20('medir', (b) => enTaller() && (b === 'medir' || !entrada.modelandoMalla));
  entrada.oirBoton('medir', () => (midiendo ? cerrarMedir() : abrirMedir()));
  entrada.oirBoton('choques', () => (ronda && !ronda.vieja ? cerrarChoques() : abrirChoques()));
  mostrarEnAyuda('medir');

  const deAntes = ctx.procesarSeleccionAmplia;
  ctx.procesarSeleccionAmplia = (acciones) => {
    if (midiendo) {
      const p = acciones.pulsados;
      if (p.asaSiguiente) recorrer(1);
      if (p.asaAnterior) recorrer(-1);
      if (p.colocar && candidata) elegir(candidata);
      if (p.subirNivel) cerrarMedir();
      return { ...acciones, pulsados: Object.fromEntries(Object.entries(p).map(([b, si]) => [b, si && PASAN.test(b)])) as AccionesLeidas['pulsados'] };
    }
    // Con los choques a la vista el taller sigue: Esc los cierra cuando no hay nada más que soltar.
    if (ronda && acciones.pulsados.subirNivel && taller.sel.seleccion.tipo === 'nada' && !taller.piezaDeMano && !taller.sel.herramienta) {
      cerrarChoques();
      return deAntes({ ...acciones, pulsados: { ...acciones.pulsados, subirNivel: false } });
    }
    return deAntes(acciones);
  };

  // En el iPad vertical el árbol abierto tapa la escena sin correrla: la barra se centra en lo que de verdad queda libre.
  let sitio = '';
  const centrar = () => {
    const [r, z] = [lienzo.getBoundingClientRect(), escena.zonaReservada];
    const arbol = document.body.dataset.clase === 'M' ? raiz.querySelector('.bl-izq-arbol')?.getBoundingClientRect() : undefined;
    const izquierda = Math.max(z.izquierda, arbol?.width ? arbol.right - r.left : 0);
    const ancho = r.width - izquierda - z.derecha;
    const ahora = `${Math.round(izquierda + ancho / 2)}|${Math.round(ancho - 16)}`;
    if (ahora === sitio) return;
    sitio = ahora;
    const [centro, cabe] = ahora.split('|');
    for (const b of [barra.caja, barraChoques.caja]) {
      b.style.setProperty('--medir-centro', `${centro}px`);
      b.style.setProperty('--medir-ancho', `${cabe}px`);
    }
  };
  const cuadro = () => {
    requestAnimationFrame(cuadro);
    if (!midiendo && !ronda) return;
    centrar();
    if (midiendo) {
      if (taller.piezaDeMano) return cerrarMedir();
      // Con esto Tab llega aquí y no al navegador.
      if (!entrada.haySeleccion) entrada.fijarHaySeleccion(true);
    } else if (ronda!.mesa !== taller.mesaAbierta) ponerAlDia();
    trabajar();
    capa.seguir((p) => escena.mundoAPantalla(p));
  };
  requestAnimationFrame(cuadro);
  // Los colores de lo pintado salen otra vez de los tokens al cambiar de tema.
  const alTema = () => (midiendo ? pintarMedir() : senalar());
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', alTema);
  new MutationObserver(alTema).observe(document.documentElement, { attributes: true, attributeFilter: ['data-tema', 'data-contraste'] });

  // — Lo que ven los demás —

  ctx.medir = {
    get abierto() {
      return midiendo || ronda !== null;
    },
    abrir: abrirMedir,
    cerrar: () => (cerrarMedir(), cerrarChoques()),
  } satisfies ModoTaller;
  const entradaVista = (id: string, orden: number, titulo: string, icono: string, encendida: () => boolean, cambiar: () => void) => ctx.entradasVista.registrar({ id, grupo: 'mirar-por-dentro', orden, titulo, icono, encendida, impedida, tocar: cambiar });
  entradaVista('medir', 30, 'Medir', '↔', () => midiendo, () => (midiendo ? cerrarMedir() : abrirMedir()));
  entradaVista('choques', 40, 'Revisar choques', '✕', () => ronda !== null, () => (ronda ? cerrarChoques() : abrirChoques()));
  const pieza = ctx.secciones.lista.find((s) => s.id === 'pieza');
  if (pieza) ctx.secciones.registrar(conCentroDeMasa(pieza, def, () => ui.inspector.delVehiculo));
}
