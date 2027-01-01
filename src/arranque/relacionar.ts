// Arranque · F22, D-187, D-193, D-194 (nodo `relaciones-posicion`, contrato visual `RelacionesPosicion.md` v1.1): engancha «Relacionar» (Mayús + X, `ctx.relacionar`) y la sección «Relaciones»
// del panel. Tres momentos: tocar la pieza que se mueve, tocar a dónde va, ver y guardar. Lo que se ve antes de guardar son poses de paso de la escena: el vehículo cambia una sola vez, al
// guardar. Las cuentas y las reglas son de `src/editor/relacionar.ts`; lo que se dibuja, de `src/ui/relacionar.ts`.
import { Quaternion, Vector3 } from 'three';
import type { Uid } from '../contratos/comunes';
import type { SeccionInspector } from '../contratos/inspector';
import { anguloMaxGrados, DISTANCIA_MAX_M, type Pose, type Referencia, type RelacionPosicion } from '../contratos/relaciones';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { modoDePieza, type DuenoPoses } from '../contratos/vista-piezas';
import { nombreCortoDe } from '../editor/conectores/nombres';
import {
  acomodar,
  comoEsta,
  cuantoSeCorresponden,
  medidaEnTexto,
  nombreDeReferencia,
  nombreDeRelacion,
  nombreDeTipo,
  PASO_ANGULO_GRADOS,
  PASO_DISTANCIA_M,
  quienSeMueve,
  relacionesDePiezas,
  relacionesRotas,
  sinUnirConLoSuyo,
  tiposQueSeOfrecen,
  tocables,
  tocablesALaVista,
  mismaReferencia,
  unidaEnPalabras,
  unirAqui,
  volverACumplir,
  type Acomodada,
  type NoSePuede,
  type OpcionesTocables,
  type PedidoDeRelacion,
  type Tocable,
} from '../editor/relacionar';
import { unirDesdeLaGuia } from '../editor/motor-chico/vista-guia';
import { DURACION_TOQUE_MS, MOVIMIENTO_TOQUE_PX } from '../editor/taller/tipos';
import { ponerReferencia } from '../relaciones/referencia';
import { mostrarEnAyuda } from '../ui/ayuda-teclas';
import { BarraRelacionar, MarcasToque, pintarSeccionRelaciones, PlacaMovida, type VistaRelacionar } from '../ui/relacionar';
import { cuaternionDe } from '../vehiculo/geometria';
import type { Contexto } from './contexto';

/** Lo que tarda la pieza en ir a su sitio. Con movimiento reducido, nada. */
const IR_MS = 400;
/** Cerca de un borde redondo se toca su eje: así de cerca, en px. */
const IMAN_PX = { dedo: 14, raton: 6 };
/** Lo que sigue funcionando con «Relacionar» abierto: la cámara y Deshacer. */
const PASAN = /^(deshacer|rehacer|enfocar|verTodo|vista\w+)$/;
/** `DuenoPoses` todavía no nombra a esta herramienta (pedido al contrato `vista-piezas.ts`); la escena solo compara el nombre. */
const DUENO = 'relacionar' as unknown as DuenoPoses;

/** Lo tocado en un momento, con lo que hay debajo del mismo punto para «Lo de atrás». */
interface Toque {
  lista: Tocable[];
  i: number;
}
const de = (t: Toque | null): Tocable | null => t?.lista[t.i] ?? null;

export function registrarRelacionar(ctx: Contexto): void {
  const { raiz, escena, entrada, modelo, def, taller, ui } = ctx;
  const grafo = () => modelo.vista as GrafoVehiculo;
  const enTaller = () => !ctx.prueba && !ctx.modoViaAbierto() && taller.mesaAbierta === null;

  let abierto = false;
  let primera: Toque | null = null;
  let segunda: Toque | null = null;
  /** Lo que Tab tiene pintado sin elegir. */
  let recorrido: Toque | null = null;
  /** Lo que se tocaría donde está el ratón. */
  let senalado: Tocable | null = null;
  let raton: { x: number; y: number } | null = null;
  let pedido: PedidoDeRelacion | null = null;
  let previa: Acomodada | NoSePuede | null = null;
  let motivo: VistaRelacionar['motivo'] = null;
  /** Con «Tocar otra»: la relación perdida y cuál de sus dos lados sigue en su sitio. */
  let arregla: RelacionPosicion | null = null;
  /** Mientras se guarda, el cambio del vehículo es de aquí. */
  let guardando = false;
  /** Quién abrió con el teclado sigue en los mandos. */
  let conTeclado = false;

  // — La pieza va a su sitio —

  let poses: ReturnType<typeof escena.tomarPosesTaller> = null;
  let viaje: { desde: Map<Uid, Pose>; hasta: Map<Uid, Pose>; t0: number; ms: number } | null = null;
  /** Dónde se dibuja ahora cada pieza que no está en su sitio. */
  let puestas = new Map<Uid, Pose>();
  const poseDe = (uid: Uid): Pose => {
    const p = grafo().piezas.find((x) => x.uid === uid)!;
    const q = cuaternionDe(p.rotacion);
    return { posicion: [...p.posicion], giro: [q.x, q.y, q.z, q.w] };
  };
  const quieto = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const irA = (destino: ReadonlyMap<Uid, Pose>): void => {
    const uids = new Set([...puestas.keys(), ...destino.keys()]);
    viaje = {
      desde: new Map([...uids].map((u) => [u, puestas.get(u) ?? poseDe(u)])),
      hasta: new Map([...uids].map((u) => [u, destino.get(u) ?? poseDe(u)])),
      t0: performance.now(),
      ms: quieto() ? 0 : IR_MS,
    };
    avanzar();
  };
  const avanzar = (): void => {
    if (!viaje) return;
    const t = viaje.ms ? Math.min(1, (performance.now() - viaje.t0) / viaje.ms) : 1;
    // Sale y llega despacio.
    const s = t * t * (3 - 2 * t);
    puestas = new Map(
      [...viaje.hasta].map(([u, b]) => {
        const a = viaje!.desde.get(u)!;
        const p = new Vector3(...a.posicion).lerp(new Vector3(...b.posicion), s);
        const q = new Quaternion(...a.giro).slerp(new Quaternion(...b.giro), s);
        return [u, { posicion: [p.x, p.y, p.z], giro: [q.x, q.y, q.z, q.w] }];
      }),
    );
    if (!poses?.vigente) poses = escena.tomarPosesTaller({ id: DUENO, alCerrar: () => (poses = null) });
    poses?.poner(puestas);
    if (t < 1) return;
    viaje = null;
    if (!previa?.ok) soltarPoses();
  };
  const soltarPoses = (): void => {
    viaje = null;
    puestas.clear();
    const p = poses;
    poses = null;
    p?.soltar();
  };

  // — Las marcas —

  const marcas = new MarcasToque(escena.scene, raiz);
  let pintadas: (Tocable | null)[] = [null, null];
  const pintarMarcas = (): void => {
    const tentativo = de(recorrido) ?? senalado;
    const ahora = [de(primera) ?? tentativo, de(segunda) ?? (primera ? tentativo : null)];
    ahora.forEach((t, i) => {
      if (pintadas[i] === t) return;
      marcas.poner((i + 1) as 1 | 2, t, t !== null && t === tentativo);
    });
    pintadas = ahora;
    llevarMarcas();
  };
  /** La marca de la pieza que se mueve va con ella. */
  const llevarMarcas = (): void => {
    pintadas.forEach((t, i) => {
      if (!t) return;
      const ahora = puestas.get(t.ref.pieza);
      const [giro, corre] = [new Quaternion(), new Vector3()];
      if (ahora) {
        const antes = poseDe(t.ref.pieza);
        giro.set(...ahora.giro).multiply(new Quaternion(...antes.giro).invert());
        corre.set(...ahora.posicion).sub(new Vector3(...antes.posicion).applyQuaternion(giro));
      }
      marcas.mover((i + 1) as 1 | 2, giro, corre);
    });
  };

  // — La barra —

  const barra = new BarraRelacionar(raiz, {
    tipo: (t) => cambiar({ tipo: t }),
    medida: (v) => cambiar(pedido!.tipo === 'distancia' ? { distanciaM: v / 1000 } : { anguloGrados: v }),
    voltear: () => cambiar({ volteada: !pedido!.volteada }),
    atras: () => loDeAtras(),
    apagarOtra: () => previa && !previa.ok && previa.con && cambiar({ apagar: [...(pedido!.apagar ?? []), previa.con] }),
    cancelar: () => cancelar(),
    guardar: () => guardar(),
    listo: () => cerrar(),
  });
  const enPalabras = (t: Tocable | null): string | null => t && nombreDeReferencia(grafo(), def, t.ref, t.hueco);
  const pintar = (): void => {
    pintarMarcas();
    if (!abierto) return barra.mostrar(null);
    const [a, b] = [de(primera), de(segunda)];
    const r = previa?.ok ? previa.relacion : null;
    const mete = previa?.ok ? previa.seMeteEn : [];
    const toque = segunda ?? primera;
    barra.mostrar({
      paso: segunda ? 'ver' : primera ? 2 : 1,
      primera: enPalabras(a) ?? (!primera ? enPalabras(de(recorrido)) : null),
      segunda: enPalabras(b) ?? (primera ? enPalabras(de(recorrido)) : null),
      arregla: arregla && nombreDeRelacion(grafo(), def, arregla),
      tipos: pedido ? tiposQueSeOfrecen(pedido.a.clase, pedido.b.clase).map((tipo) => ({ tipo, nombre: nombreDeTipo(tipo, pedido!.a.clase, pedido!.b.clase) })) : [],
      tipo: pedido?.tipo ?? null,
      medida:
        r?.tipo === 'distancia'
          ? { valor: r.distanciaM! * 1000, unidad: 'mm', paso: PASO_DISTANCIA_M * 1000, max: DISTANCIA_MAX_M * 1000 }
          : r?.tipo === 'angulo'
            ? { valor: r.anguloGrados!, unidad: '°', paso: PASO_ANGULO_GRADOS, max: anguloMaxGrados(r.a.clase, r.b.clase) }
            : null,
      nota: !previa?.ok
        ? null
        : mete.length
          ? { texto: `Se mete en ${mete.slice(0, 2).map((u) => nombreCortoDe(grafo(), def, u)).join(' y ')}${mete.length > 2 ? ` y ${mete.length - 2} más` : ''}`, mal: true }
          : previa.aviso
            ? { texto: previa.aviso, mal: true }
            : { texto: previa.noVoltea ? 'Sus otras relaciones no la dejan voltearse' : comoEsta(previa.grafo, def, previa.relacion.a.pieza).texto, mal: previa.noVoltea },
      motivo,
      hayAtras: !recorrido && (toque?.lista.length ?? 0) > 1,
      puedeGuardar: previa?.ok === true,
    });
  };

  // — Tocar —

  const comoSeVe = (): OpcionesTocables => {
    const vista = ctx.ver?.vista;
    if (!vista) return {};
    const { corte } = vista;
    return {
      oculta: (u) => modoDePieza(vista, u) === 'oculta',
      transparente: (u) => modoDePieza(vista, u) !== 'normal',
      ...(corte ? { cortado: (p) => (p[corte.eje] - corte.sitioM) * corte.lado < 0 } : {}),
    };
  };
  const debajo = (x: number, y: number, dedo: boolean): Tocable[] => {
    const rayo = escena.rayoPantalla(x, y);
    // Cuánto miden esos píxeles a la distancia de lo que se mira.
    const lejos = new Vector3(...rayo.origen).distanceTo(escena.orbita.target);
    const alLado = escena.rayoPantalla(x + (dedo ? IMAN_PX.dedo : IMAN_PX.raton), y);
    const punta = (r: typeof rayo) => new Vector3(...r.origen).addScaledVector(new Vector3(...r.dir), lejos);
    return tocables(grafo(), def, rayo, { ...comoSeVe(), imanM: punta(rayo).distanceTo(punta(alLado)), conRedondo: segunda ? null : de(primera) });
  };

  /** Pinta lo que se tocaría ahí: también lo que está adentro de algo macizo. */
  const senalar = (t: Tocable | null): void => {
    if (t && senalado && mismaReferencia(t, senalado)) return;
    if (!t && !senalado) return;
    senalado = t;
    pintarMarcas();
  };
  const elegir = (t: Toque): void => {
    motivo = null;
    recorrido = null;
    senalado = null;
    if (!de(t)) return;
    // Con otra pareja ya a la vista, este toque empieza la siguiente: lo que cabe se guarda.
    if (segunda) {
      if (previa?.ok) {
        if (!guardar()) return;
      } else cancelar();
    }
    if (!abierto) return;
    // Otra cosa de la misma pieza: se corrige el primer toque.
    if (!primera || (!arregla && de(primera)!.ref.pieza === de(t)!.ref.pieza)) primera = t;
    else return emparejar(t);
    pintar();
  };
  const emparejar = (t: Toque): void => {
    const q = quienSeMueve(grafo(), def, de(primera)!.ref, de(t)!.ref);
    if (!q.ok) {
      motivo = { cual: q.codigo === 'quietas' ? 'quietas' : 'unidas', texto: q.motivo, apagar: false };
      if (!arregla) primera = null;
      segunda = null;
      return pintar();
    }
    segunda = t;
    const tipos = tiposQueSeOfrecen(q.a.clase, q.b.clase);
    const era = arregla && tipos.includes(arregla.tipo) ? arregla : null;
    pedido = {
      tipo: era?.tipo ?? tipos[0]!,
      a: q.a,
      b: q.b,
      ...(arregla ? { cambia: arregla.id } : {}),
      ...(era?.distanciaM !== undefined ? { distanciaM: era.distanciaM } : {}),
      ...(era?.anguloGrados !== undefined ? { anguloGrados: era.anguloGrados } : {}),
    };
    acomodarAhora();
    if (conTeclado) barra.enfocarTipo();
  };
  const loDeAtras = (): void => {
    const t = segunda ?? primera;
    if (!t) return;
    const otro = { lista: t.lista, i: (t.i + 1) % t.lista.length };
    if (!segunda) {
      primera = otro;
      return pintar();
    }
    segunda = null;
    motivo = null;
    emparejar(otro);
  };

  const cambiar = (c: Partial<PedidoDeRelacion>): void => {
    if (!pedido) return;
    // Otro tipo empieza sin medida: toma la de ahora, en pasos redondos.
    pedido = c.tipo && c.tipo !== pedido.tipo ? { ...pedido, distanciaM: undefined, anguloGrados: undefined, ...c } : { ...pedido, ...c };
    acomodarAhora();
  };
  const acomodarAhora = (): void => {
    previa = acomodar(grafo(), def, pedido!);
    motivo = previa.ok ? null : { cual: 'choca', texto: previa.motivo, apagar: previa.con !== undefined };
    irA(previa.ok ? previa.poses : new Map());
    pintar();
  };

  const olvidar = (): void => {
    primera = segunda = recorrido = null;
    senalado = raton = null;
    pedido = null;
    previa = null;
    motivo = null;
    arregla = null;
  };
  /** La pieza vuelve a donde estaba y se empieza de nuevo. */
  const cancelar = (): void => {
    const lejos = puestas.size > 0;
    olvidar();
    if (lejos) irA(new Map());
    pintar();
  };
  const guardar = (): boolean => {
    if (!previa?.ok) return false;
    const { grafo: g, relacion, aviso, seMeteEn } = previa;
    const nombre = nombreDeRelacion(grafo(), def, relacion);
    const cambia = pedido?.cambia !== undefined;
    guardando = true;
    soltarPoses();
    const si = modelo.aplicarConNombre(g, cambia ? 'Cambiar la relación' : 'Relacionar');
    guardando = false;
    if (!si) {
      // El espejo no la dejó: ya dijo por qué.
      cancelar();
      return false;
    }
    olvidar();
    ui.aviso(`Relación guardada: ${nombre}. ${seMeteEn.length ? `Se mete en ${nombreCortoDe(grafo(), def, seMeteEn[0]!)}` : (aviso ?? comoEsta(grafo(), def, relacion.a.pieza).texto)}.`);
    taller.sel.elegir({ tipo: 'pieza', pieza: relacion.a.pieza });
    pintar();
    if (barra.el.contains(document.activeElement)) ctx.lienzo.focus({ preventScroll: true });
    return true;
  };

  // — Abrir y cerrar —

  const impedida = (): string | null => (!enTaller() ? 'Relacionar es del taller' : grafo().piezas.length < 2 ? 'Hacen falta dos piezas' : null);
  const abrir = (): void => {
    if (abierto) return;
    const no = impedida();
    if (no) return ui.aviso(no);
    for (const otro of [ctx.moverMecanismo, ctx.explotar, ctx.medir]) if (otro?.abierto) otro.cerrar();
    if (taller.piezaDeMano) taller.tomarPieza(null);
    taller.sel.cerrarHerramienta();
    taller.sel.elegir({ tipo: 'nada' });
    abierto = true;
    raiz.dataset.relacionar = '';
    placa.mostrar(null);
    ctx.lienzo.focus({ preventScroll: true });
    pintar();
  };
  const cerrar = (): void => {
    if (!abierto) return;
    abierto = false;
    delete raiz.dataset.relacionar;
    olvidar();
    soltarPoses();
    const teniaElFoco = barra.el.contains(document.activeElement);
    pintar();
    if (teniaElFoco) ctx.lienzo.focus({ preventScroll: true });
    ctx.secciones.avisar();
  };
  ctx.relacionar = {
    get abierto() {
      return abierto;
    },
    abrir,
    cerrar,
  };

  // Con el gizmo escondido, sus asas no se tocan.
  const asaBajo = escena.asaBajo.bind(escena);
  escena.asaBajo = (x, y) => (abierto ? null : asaBajo(x, y));

  let abajo: { id: number; x: number; y: number; t: number } | null = null;
  window.addEventListener(
    'pointermove',
    (e) => {
      if (!abierto || e.pointerType !== 'mouse') return;
      // Arrastrando se mueve la cámara; fuera de la escena no se señala nada.
      raton = e.buttons === 0 && e.target === escena.lienzo ? { x: e.clientX, y: e.clientY } : null;
      if (!raton) senalar(null);
    },
    true,
  );
  window.addEventListener(
    'pointerdown',
    (e) => {
      abajo = null;
      if (!abierto || e.target !== escena.lienzo) return;
      // Un segundo dedo mueve la cámara.
      if (!e.isPrimary || e.button !== 0) return;
      conTeclado = false;
      // Con una pieza elegida, arrastrarla la separaría: aquí arrastrar es mirar.
      if (taller.sel.seleccion.tipo !== 'nada') taller.sel.elegir({ tipo: 'nada' });
      abajo = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now() };
    },
    true,
  );
  window.addEventListener(
    'pointerup',
    (e) => {
      const d = abajo;
      abajo = null;
      if (!abierto || !d || e.pointerId !== d.id || Math.hypot(e.clientX - d.x, e.clientY - d.y) > MOVIMIENTO_TOQUE_PX || performance.now() - d.t > DURACION_TOQUE_MS) return;
      // El toque es de aquí: para el taller y la cámara queda en nada.
      e.stopPropagation();
      escena.lienzo.dispatchEvent(new PointerEvent('pointercancel', { pointerId: e.pointerId, pointerType: e.pointerType, isPrimary: true, bubbles: true, clientX: e.clientX, clientY: e.clientY }));
      elegir({ lista: debajo(e.clientX, e.clientY, e.pointerType !== 'mouse'), i: 0 });
    },
    true,
  );

  // — Teclado: Tab recorre lo que se puede tocar, Intro elige o guarda, Esc cancela y cierra. Son mandos de esta barra, como los de cualquier lista: solo con ella abierta —

  const recorrer = (hacia: 1 | -1): void => {
    motivo = null;
    senalado = raton = null;
    if (!recorrido) {
      const r = escena.lienzo.getBoundingClientRect();
      const lista = tocablesALaVista(
        grafo(),
        def,
        escena.camaraTaller.position,
        (p) => {
          const { x, y } = escena.aPantalla(p);
          return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
        },
        comoSeVe(),
      ).filter((t) => t.ref.pieza !== de(primera)?.ref.pieza);
      // Primero lo que le corresponde a lo ya tocado, aunque esté adentro de algo.
      const con = de(primera);
      if (con) lista.sort((a, b) => cuantoSeCorresponden(grafo(), con, b) - cuantoSeCorresponden(grafo(), con, a));
      if (!lista.length) return ui.aviso('Aquí no se ve nada que tocar. Mueve la cámara.');
      recorrido = { lista, i: hacia > 0 ? 0 : lista.length - 1 };
    } else recorrido = { lista: recorrido.lista, i: (recorrido.i + hacia + recorrido.lista.length) % recorrido.lista.length };
    pintar();
  };
  window.addEventListener(
    'keydown',
    (e) => {
      if (!abierto || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const foco = document.activeElement;
      const enBarra = barra.el.contains(foco);
      if (!enBarra && foco && foco !== document.body && foco !== ctx.lienzo) return;
      const mio = (): void => {
        e.preventDefault();
        e.stopImmediatePropagation();
        conTeclado = true;
      };
      if (e.key === 'Escape') {
        mio();
        if (primera || recorrido) cancelar();
        else cerrar();
        if (enBarra) ctx.lienzo.focus({ preventScroll: true });
      } else if (e.key === 'Tab' && !segunda) {
        mio();
        recorrer(e.shiftKey ? -1 : 1);
        if (enBarra) ctx.lienzo.focus({ preventScroll: true });
      } else if (e.key === 'Enter' && !e.repeat) {
        if (recorrido) {
          mio();
          // Lo elegido con Tab es eso y nada más: no hay «Lo de atrás».
          elegir({ lista: [de(recorrido)!], i: 0 });
        } else if (previa?.ok && (!enBarra || foco?.getAttribute('role') === 'radio')) {
          mio();
          guardar();
        }
      } else if (/^Arrow/.test(e.key)) {
        const vecino = barra.tipoVecino(e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1);
        if (!vecino) return;
        mio();
        cambiar({ tipo: vecino });
        barra.enfocarTipo();
      }
    },
    true,
  );
  const deAntes = ctx.procesarSeleccionAmplia;
  ctx.procesarSeleccionAmplia = (acciones) => {
    if (!abierto) return deAntes(acciones);
    const pulsados = Object.fromEntries(Object.entries(acciones.pulsados).map(([b, si]) => [b, si && PASAN.test(b)])) as typeof acciones.pulsados;
    return { ...acciones, pulsados };
  };
  entrada.fijarConsultaF20('relacionar', () => enTaller() && taller.piezaDeMano === null);
  entrada.oirBoton('relacionar', () => {
    if (abierto) return cerrar();
    conTeclado = true;
    abrir();
  });
  mostrarEnAyuda('relacionar');

  // — Mover a mano una pieza relacionada —

  let movidas: string[] = [];
  /** Vuelve a cumplir unas relaciones, una tras otra, en un solo paso. false si alguna no se puede. */
  const volver = (ids: readonly string[], nombre: string): boolean => {
    let g = grafo();
    for (const id of ids) {
      const r = volverACumplir(g, def, id);
      if (!r.ok) {
        ui.aviso(r.motivo, 'mal');
        return false;
      }
      g = r.grafo;
    }
    guardando = true;
    const si = modelo.aplicarConNombre(g, nombre);
    guardando = false;
    return si;
  };
  const placa = new PlacaMovida(raiz, {
    volver: () => volver(movidas, 'Volver a su sitio') && (olvidarMovidas(), ctx.secciones.avisar()),
    apagar: () => {
      const son = new Set(movidas);
      guardando = true;
      modelo.aplicarConNombre({ ...grafo(), relaciones: grafo().relaciones?.map((r) => (son.has(r.id) ? { ...r, apagada: true as const } : r)) }, son.size > 1 ? 'Apagar las relaciones' : 'Apagar la relación');
      guardando = false;
      olvidarMovidas();
    },
    dejar: () => olvidarMovidas(),
  });
  const olvidarMovidas = (): void => {
    movidas = [];
    placa.mostrar(null);
  };
  const mostrarMovidas = (): void => {
    const rs = grafo().relaciones?.filter((r) => movidas.includes(r.id)) ?? [];
    if (!rs.length) return olvidarMovidas();
    const quien = nombreCortoDe(grafo(), def, rs[0]!.a.pieza);
    placa.mostrar(rs.length === 1 ? `${quien} ya no cumple «${nombreDeRelacion(grafo(), def, rs[0]!)}»` : `${quien} ya no cumple ${rs.length} relaciones`, rs.length > 1);
  };

  /** El vehículo cambió en este mismo instante. */
  let recienCambio = false;
  let antes = structuredClone(grafo());
  modelo.alCambiar(() => {
    recienCambio = true;
    queueMicrotask(() => (recienCambio = false));
    const ahora = grafo();
    const deAntes = antes;
    // El modelo cambia el grafo por otro: guardar el de antes no cuesta una copia.
    antes = ahora;
    if (abierto && !guardando) {
      // Deshacer, o el árbol: lo tocado puede ya no estar.
      soltarPoses();
      olvidar();
      if (!enTaller() || ahora.piezas.length < 2) return cerrar();
      pintar();
    }
    if (guardando) return;
    const quedan = ahora.relaciones?.filter((r) => movidas.includes(r.id)) ?? [];
    const siguen = relacionesDePiezas(ahora, def, quedan.map((r) => r.a.pieza)).filter((x) => x.estado === 'choca').map((x) => x.r.id);
    const rotas = relacionesRotas(deAntes, ahora, def).map((r) => r.id);
    movidas = [...new Set([...movidas.filter((id) => siguen.includes(id)), ...rotas])];
    mostrarMovidas();
  });

  // — La sección del panel —

  const tocarOtra = (id: string): void => {
    const r = grafo().relaciones?.find((x) => x.id === id);
    if (!r) return;
    abrir();
    if (!abierto) return;
    const [a, b] = [r.a, r.b].map((x) => ponerReferencia(grafo(), def, x));
    const queda = a ?? b;
    arregla = r;
    primera = queda ? { lista: [{ ...queda, atras: false }], i: 0 } : null;
    pintar();
  };
  const avisar = (r: { ok: true } | { ok: false; motivo: string }): void => {
    if (!r.ok) ui.aviso(r.motivo, 'mal');
  };
  const tocada = (r: Referencia): string => {
    const p = ponerReferencia(grafo(), def, r);
    return nombreDeReferencia(grafo(), def, r, p?.hueco);
  };
  /** Une donde están, en un paso, y dice cómo quedó cada una y cuál quedó fuera. */
  const guardarUnidas = (r: Pick<Extract<ReturnType<typeof unirAqui>, { ok: true }>, 'grafo' | 'piezas' | 'fuera'>): void => {
    guardando = true;
    const listo = modelo.aplicarConNombre(r.grafo, 'Unir aquí');
    guardando = false;
    if (listo) ui.aviso(unidaEnPalabras(grafo(), def, r.piezas, r.fuera), r.fuera.length ? 'mal' : undefined);
  };
  // «Unir aquí» de la guía del motor: el mismo botón amarillo, con el dedo o con Q.
  const unirLoDeLaGuia = (): void => {
    const f = ctx.guiaMotor?.vista?.principal?.id === 'unir-aqui' ? ctx.guiaMotor.diagnostico?.faltas[0] : null;
    const r = f ? unirDesdeLaGuia(grafo(), def, f) : null;
    if (r) guardarUnidas(r);
  };
  raiz.addEventListener('click', (e) => (e.target as Element).closest?.('[data-guia="unir-aqui"]') && unirLoDeLaGuia());
  // La guía oye Q antes: si ya hizo lo suyo con esta tecla, lo que muestra ahora es el paso que sigue.
  entrada.oirBoton('guiaIr', () => !recienCambio && unirLoDeLaGuia());

  const seccion: SeccionInspector = {
    id: 'relaciones',
    titulo: 'Relaciones',
    abierta: true,
    estado: ({ grafo: g, elegidas }) => {
      if (!elegidas.length || g.piezas.length < 2 || taller.mesaAbierta !== null) return { tipo: 'no-va' };
      const son = new Set(elegidas);
      const n = g.relaciones?.filter((r) => son.has(r.a.pieza) || son.has(r.b.pieza)).length ?? 0;
      return { tipo: 'lista', resumen: n ? String(n) : 'ninguna' };
    },
    pintar: (cuerpo, { grafo: mirado, elegidas }) => {
      const g = mirado as GrafoVehiculo;
      const una = elegidas.length === 1 ? elegidas[0]! : null;
      const filas = relacionesDePiezas(g, def, elegidas).map(({ r, estado }) => ({
        id: r.id,
        tipo: r.tipo,
        estado,
        nombre: [nombreDeTipo(r.tipo, r.a.clase, r.b.clase), medidaEnTexto(r)].filter(Boolean).join(' · '),
        tocadas: `${tocada(r.a)} con ${tocada(r.b)}`,
      }));
      pintarSeccionRelaciones(
        cuerpo,
        { libertad: una ? comoEsta(g, def, una) : null, filas, impedida: impedida(), unir: una !== null && sinUnirConLoSuyo(g, def, una).length > 0 },
        {
          relacionar: () => {
            conTeclado = false;
            abrir();
          },
          encender: (id, si) => (si ? volver([id], 'Encender la relación') : avisar(modelo.apagarRelacion(id, true))),
          quitar: (id) => modelo.quitarRelacion(id),
          tocarOtra,
          volver: (id) => volver([id], 'Volver a su sitio'),
          unirAqui: () => {
            const r = unirAqui(grafo(), def, una!);
            if (!r.ok) return avisar(r);
            guardarUnidas(r);
          },
        },
      );
    },
  };
  ctx.secciones.registrar(seccion);

  // Probar, la vía y la mesa la cierran. Después de los que ponen esas funciones.
  queueMicrotask(() => {
    const { entrarPrueba, entrarVia } = ctx;
    ctx.entrarPrueba = () => (cerrar(), entrarPrueba());
    ctx.entrarVia = () => (cerrar(), entrarVia());
  });
  const abrirMesa = taller.abrirMesa.bind(taller);
  taller.abrirMesa = (id) => (cerrar(), abrirMesa(id));

  const cuadro = (): void => {
    requestAnimationFrame(cuadro);
    if (!abierto && !viaje) return;
    if (viaje) {
      avanzar();
      llevarMarcas();
    }
    if (raton) {
      const { x, y } = raton;
      raton = null;
      if (!segunda && !recorrido) senalar(debajo(x, y, false)[0] ?? null);
    }
    if (abierto) marcas.cuadro((p) => escena.aPantalla(p));
  };
  requestAnimationFrame(cuadro);
}
