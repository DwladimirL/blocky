// Arranque · F22, D-195, D-201 (nodo `mover-mecanismo`): jalar una pieza elegida la lleva por su movimiento y el mecanismo la sigue, sin tocar el vehículo. `abierto`: hay piezas fuera
// de su sitio; `cerrar` las devuelve. Qué se mueve y cuánto es de `src/editor/mover-mecanismo.ts`; lo que se ve, de `src/ui/mover.ts`; el gesto llega por `src/editor/taller/separar.ts`.
import type { Uid, Vec3 } from '../contratos/comunes';
import type { ModoTaller } from '../contratos/inspector';
import { papelDeTipo } from '../contratos/motor-chico';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import type { ControlDePoses } from '../render/escena/vista-tipos';
import { esFemenino } from '../editor/conectores/nombres';
import { pasoElUmbral } from '../editor/separar';
import { deslizar, nombreAlMover, queHaceAlJalar, sesionPara, type Deslizada, type SesionMover } from '../editor/mover-mecanismo';
import { mostrarEnAyuda } from '../ui/ayuda-teclas';
import { PantallaMover, type EstadoMover, type Punto } from '../ui/mover';
import { movimientoReducido } from '../ui/vista';
import type { Contexto } from './contexto';

const TEXTO_PRUEBA = 'Posición de prueba. No se guarda: tu vehículo sigue armado como estaba.';
const TEXTO_PRUEBA_MOTOR = 'Posición de prueba. No se guarda: tu motor sigue armado como estaba.';
/** La etiqueta va así de alto sobre lo que se toca, para que el dedo no la tape. */
const ETIQUETA_PX = 56;
/** Desde esta distancia entre el dedo y la pieza se dibuja la raya que los une. */
const RAYA_PX = 14;
/** Con menos movimiento, «Dar una vuelta» salta de cuarto en cuarto en vez de animarse. */
const CUARTO_MS = 500;

/** Cierra lo que tiene barra propia abajo, menos `yo`: solo uno a la vez. */
export function cerrarLosDemas(ctx: Contexto, yo: ModoTaller): void {
  for (const m of [ctx.relacionar, ctx.moverMecanismo, ctx.explotar, ctx.medir, ctx.pasos]) if (m && m !== yo && m.abierto) m.cerrar();
}

/** Guardar, probar y abrir otra cosa encuentran el vehículo armado: `cerrar` va antes. Tras los demás `registrar…`, que ponen estas funciones. */
export function cerrarAntesDeSalir(ctx: Contexto, cerrar: () => void): void {
  queueMicrotask(() => {
    const { entrarPrueba, guardarPlano, abrirPlanos, exportarPlano, entrarVia } = ctx;
    const antes = <A extends unknown[], R>(f: (...a: A) => R) => (...a: A): R => (cerrar(), f(...a));
    Object.assign(ctx, { entrarPrueba: antes(entrarPrueba), guardarPlano: antes(guardarPlano), abrirPlanos: antes(abrirPlanos), exportarPlano: antes(exportarPlano), entrarVia: antes(entrarVia) });
  });
}

/** ¿Se está haciendo otra cosa en el taller (una herramienta, la mano, la vía, la prueba)? */
export const ocupado = (ctx: Contexto): boolean => !!ctx.prueba || ctx.modoViaAbierto() || ctx.taller.conHerramienta;

interface Jalon {
  uid: Uid;
  id: number;
  x: number;
  y: number;
  dedo: boolean;
  va: boolean;
  hace: 'mueve' | 'base' | 'desliza';
  /** Lo último que pidió el dedo, para el cuadro que viene. */
  pide: Punto | null;
  /** Dónde se tocó la pieza, y dónde va ahora ese punto. */
  punto: Vec3;
  desliza: Deslizada | null;
}

export function registrarMoverMecanismo(ctx: Contexto): void {
  const { raiz, escena, entrada, modelo, def, taller, ui } = ctx;
  let sesion: { grafo: unknown; mesa: string | null; s: SesionMover } | null = null;
  let control: ControlDePoses | null = null;
  let jalon: Jalon | null = null;
  /** El motivo que se lee tras jalar la base, y lo elegido entonces. */
  let fija: { texto: string; clave: string } | null = null;
  let cuarto = 0;

  const vista = () => modelo.vista as GrafoVehiculo;
  /** La sesión del mecanismo de esa pieza: la misma mientras no cambien el vehículo ni la mesa. */
  const sesionDe = (uid: Uid): SesionMover => {
    const [grafo, mesa] = [vista(), taller.mesaAbierta];
    if (!sesion || sesion.grafo !== grafo || sesion.mesa !== mesa || !sesion.s.tiene(uid)) sesion = { grafo, mesa, s: sesionPara(grafo, def, uid, mesa) };
    return sesion.s;
  };
  /** De lo elegido, la pieza que se movería con las flechas o «Dar una vuelta»: en un motor entero, un pistón. */
  let movil: { grafo: unknown; clave: string; uid: Uid | null } | null = null;
  const movilElegida = (): Uid | null => {
    const uids = taller.elegidoParaMover;
    if (!uids.length || ocupado(ctx)) return null;
    const clave = `${uids.join()}|${taller.mesaAbierta ?? ''}`;
    if (movil?.grafo !== modelo.vista || movil.clave !== clave) {
      const s = sesionDe(uids[0]!);
      const cuales = uids.filter((u) => s.tiene(u) && s.mueve(u));
      const esPiston = (u: Uid) => papelDeTipo(vista().piezas.find((p) => p.uid === u)!.tipo) === 'piston';
      movil = { grafo: modelo.vista, clave, uid: cuales.find(esPiston) ?? cuales[0] ?? null };
    }
    return movil.uid;
  };

  // ——— Poner y quitar las poses ———

  const tomar = (): boolean => {
    if (control?.vigente) return true;
    cerrarLosDemas(ctx, modo);
    control = escena.tomarPosesTaller({ id: 'mover-mecanismo', alCerrar: olvidar });
    if (control) taller.sel.repintar();
    return control !== null;
  };
  /** Lo cerró otro: el vehículo cambió, empezó la prueba o se abrió la vista explotada. */
  function olvidar(): void {
    if (jalon?.va) escena.dejarGirar(true);
    if (jalon?.hace !== 'base') jalon = null;
    control = null;
    sesion = null;
    movil = null;
    pintar();
    pantalla.marcar(null);
  }
  const ponerPoses = (): void => {
    if (sesion && tomar()) control!.poner(sesion.s.poses);
  };
  function cerrar(): void {
    if (!control && !jalon) return;
    soltarDedo();
    const c = control;
    sesion?.s.volver();
    olvidar();
    c?.soltar();
    taller.sel.repintar();
  }

  const modo: ModoTaller = {
    get abierto() {
      return control !== null;
    },
    abrir() {
      const uid = movilElegida();
      if (uid !== null && tomar()) pintar();
    },
    cerrar,
  };
  ctx.moverMecanismo = modo;

  // ——— La barra ———

  const pantalla = new PantallaMover(raiz, {
    relacionar: () => ctx.relacionar?.abrir(),
    vuelta: () => {
      if (sesion?.s.dandoVuelta) sesion.s.parar();
      else {
        const uid = movilElegida() ?? ultima;
        if (uid !== null && sesionDe(uid).darVuelta(uid)) {
          ultima = uid;
          cuarto = 0;
          tomar();
        }
      }
      pintar();
    },
    separar: () => {
      const r = taller.separar();
      if (!r.ok) ui.aviso(r.motivo);
    },
    volver: () => {
      cerrar();
      ctx.lienzo.focus({ preventScroll: true });
    },
    cerrar: () => {
      cerrar();
      fija = null;
      if (taller.sel.seleccion.tipo !== 'nada') entrada.pulsarUnaVez('subirNivel', ctx.esTactil() ? 'toque' : 'raton');
      pintar();
    },
  });
  /** La última que se movió: «Dar una vuelta» sigue con ella aunque ya no esté elegida. */
  let ultima: Uid | null = null;

  function pintar(): void {
    const enTaller = !ctx.prueba && !ctx.modoViaAbierto();
    const uid = enTaller ? movilElegida() : null;
    if (fija && fija.clave !== taller.elegidoParaMover.join()) fija = null;
    let estado: EstadoMover | null = null;
    if (jalon?.va && jalon.hace !== 'base') estado = 'jalando';
    else if (control) estado = 'prueba';
    else if (fija && enTaller) estado = 'fija';
    else if (uid !== null && !ctx.explotar?.abierto && !jalon?.va && !taller.jalando) estado = 'elegida';
    if (!estado) return pantalla.mostrar(null);
    const deMotor = !!sesion?.s.parte.piezas.some((p) => papelDeTipo(p.tipo) === 'bloque');
    const texto = {
      elegida: () => {
        const nombre = nombreAlMover(vista(), def, uid!);
        return `${mayuscula(nombre)}: ${esFemenino(nombre) ? 'jálala' : 'jálalo'} y se mueve`;
      },
      jalando: () => (jalon!.hace === 'desliza' ? 'Se desliza por donde le dejan sus relaciones' : 'Suelta y se queda ahí, de prueba'),
      prueba: () => (deMotor ? TEXTO_PRUEBA_MOTOR : TEXTO_PRUEBA),
      fija: () => fija!.texto,
    }[estado]();
    pantalla.mostrar({ estado, texto, vuelta: !!sesion?.s.dandoVuelta, conPieza: uid !== null || (estado === 'prueba' && ultima !== null), conRelacionar: ctx.relacionar !== null && taller.mesaAbierta === null });
  }

  // ——— El dedo ———

  function soltarDedo(): void {
    if (!jalon) return;
    escena.dejarGirar(true);
    jalon = null;
    sesion?.s.soltar();
    pantalla.marcar(null);
  }

  taller.ponerMover({
    alJalar(pieza, e) {
      const s = sesionDe(pieza);
      const hace = queHaceAlJalar(s, vista(), def, pieza);
      const toque = escena.raycastPiezas(e.clientX, e.clientY);
      if (hace === 'separa' || !toque) return false;
      s.parar();
      jalon = { uid: pieza, id: e.pointerId, x: e.clientX, y: e.clientY, dedo: e.pointerType !== 'mouse', va: false, hace, pide: null, punto: toque.punto.toArray() as Vec3, desliza: null };
      escena.dejarGirar(false);
      return true;
    },
    nota() {
      const uids = taller.elegidoParaMover;
      if (!uids.length) return null;
      if (movilElegida() !== null) return uids.length === 1 ? 'al jalar se mueve' : null;
      if (uids.length > 1) return null;
      const h = queHaceAlJalar(sesionDe(uids[0]!), vista(), def, uids[0]!);
      return h === 'base' ? 'fija: es la base' : h === 'desliza' ? 'al jalar se desliza' : null;
    },
    subirNivel() {
      if (jalon?.va && jalon.hace === 'mueve') return soltarDedo(), pintar(), true;
      if (!control && !jalon) return false;
      cerrar();
      return true;
    },
    cerrar,
  });

  const mover = (e: PointerEvent): void => {
    const j = jalon;
    if (!j || j.id !== e.pointerId) return;
    if (!j.va) {
      if (!pasoElUmbral(e.clientX - j.x, e.clientY - j.y, j.dedo)) return;
      j.va = true;
      ultima = j.uid;
      if (j.hace === 'base') {
        fija = { texto: sesionDe(j.uid).motivoBase, clave: taller.elegidoParaMover.join() };
        return pintar();
      }
      if (j.hace === 'mueve' && !sesionDe(j.uid).agarrar(j.uid, j.punto)) return soltarDedo();
      if (!tomar()) return soltarDedo();
      // Lo justo para que un motor tenga su recorrido desde el primer cuadro; lo largo se sigue midiendo mientras se jala.
      sesion?.s.medirMas(12);
      fija = null;
      pintar();
    }
    if (j.hace === 'base') return;
    // Fuera de la escena se queda donde iba.
    const bajo = document.elementFromPoint(e.clientX, e.clientY);
    if (bajo !== escena.lienzo) return terminar();
    j.pide = { x: e.clientX, y: e.clientY };
  };
  /** Suelta el dedo donde va: lo que se movía queda de prueba; lo que se deslizaba, cambiado. */
  const terminar = (): void => {
    const j = jalon;
    if (!j) return;
    if (j.va && j.pide) seguir(j);
    const d = j.va && j.hace === 'desliza' ? j.desliza : null;
    soltarDedo();
    if (d) {
      const r = vista().relaciones!.find((x) => !x.apagada && d.poses.has(x.a.pieza) !== d.poses.has(x.b.pieza))!;
      const nombre = nombreAlMover(vista(), def, j.uid);
      cerrar();
      const ok = modelo.cambiarRelacion(r.id, {}, d.movido, `Deslizar ${nombre}`);
      if (!ok.ok) ui.aviso(`No se deslizó: ${ok.motivo}`, 'mal');
    } else if (j.hace === 'desliza') cerrar();
    taller.sel.repintar();
    pintar();
  };
  window.addEventListener('pointermove', mover, true);
  window.addEventListener('pointerup', (e) => jalon?.id === e.pointerId && terminar(), true);
  window.addEventListener('pointercancel', () => jalon && terminar(), true);
  window.addEventListener('blur', () => {
    sesion?.s.parar();
    if (jalon) terminar();
    pintar();
  });
  // Un segundo dedo es de la cámara: lo que se movía se queda donde iba.
  window.addEventListener('pointerdown', (e) => jalon && jalon.id !== e.pointerId && terminar(), true);

  function seguir(j: Jalon): void {
    const p = j.pide!;
    j.pide = null;
    const { origen, dir } = escena.rayoPantalla(p.x, p.y);
    const s = sesion?.s;
    let donde: Vec3 | null = null;
    if (j.hace === 'mueve' && s) {
      donde = s.llevar({ origen, dir });
      ponerPoses();
      s.medirMas(3);
    } else if (j.hace === 'desliza') {
      // Del punto tocado al rayo, por lo más corto; la relación lo devuelve a donde puede ir. Unas pasadas bastan.
      donde = j.desliza ? corrido(j) : j.punto;
      for (let i = 0; i < 3; i++) {
        const t = dir.reduce((n, d, k) => n + d * (donde![k]! - origen[k]!), 0);
        const d = deslizar(vista(), def, j.uid, origen.map((o, k) => o + t * dir[k]! - j.punto[k]!) as Vec3);
        if (!d) break;
        j.desliza = d;
        donde = corrido(j);
      }
      if (j.desliza) control?.poner(j.desliza.poses);
    }
    if (donde) marcar(j, p, donde);
  }
  /** Dónde va el punto tocado de la que se desliza. */
  const corrido = (j: Jalon): Vec3 => {
    const [antes, ahora] = [vista().piezas.find((p) => p.uid === j.uid)!.posicion, j.desliza!.poses.get(j.uid)!.posicion];
    return j.punto.map((x, i) => x + ahora[i]! - antes[i]!) as Vec3;
  };

  function marcar(j: Jalon, dedo: Punto, donde: Vec3): void {
    const s = sesion?.s;
    const pieza = escena.aPantalla(donde);
    const r = j.hace === 'mueve' ? s?.recorrido : null;
    const lejos = Math.hypot(pieza.x - dedo.x, pieza.y - dedo.y) > RAYA_PX;
    pantalla.marcar({
      recorrido: r ? r.puntos.map((p) => escena.aPantalla(p)) : null,
      cerrado: r?.cerrado ?? false,
      raya: lejos ? [pieza, dedo] : null,
      etiqueta: { x: pieza.x, y: Math.min(pieza.y, dedo.y) - ETIQUETA_PX, texto: j.hace === 'mueve' && s ? s.texto(j.uid) : nombreAlMover(vista(), def, j.uid) },
    });
  }

  // ——— Las flechas ———

  const conFlechas = (): Uid | null => {
    if (ctx.explotar?.abierto || jalon) return null;
    const foco = document.activeElement;
    // Con un asa del gizmo enfocada, las flechas son de ella.
    return (foco === null || foco === document.body || foco === ctx.lienzo) && !taller.estadoGizmo()?.foco ? movilElegida() : null;
  };
  entrada.fijarConsultaF20('mover', () => !!ctx.explotar?.abierto || conFlechas() !== null);
  const flecha = (sentido: 1 | -1) => () => {
    const uid = conFlechas();
    if (uid === null) return;
    ultima = uid;
    if (sesionDe(uid).paso(uid, sentido)) ponerPoses();
    pintar();
  };
  entrada.oirBoton('mecanismoMas', flecha(1));
  entrada.oirBoton('mecanismoMenos', flecha(-1));
  mostrarEnAyuda('mover');

  // ——— En cada cuadro ———

  let antes = performance.now();
  const cuadro = (ahora: number): void => {
    requestAnimationFrame(cuadro);
    const s = Math.min(0.05, Math.max(0, (ahora - antes) / 1000));
    antes = ahora;
    if (control && (ocupado(ctx) || sesion?.mesa !== taller.mesaAbierta)) cerrar();
    if (jalon?.va && jalon.pide) seguir(jalon);
    if (control && sesion?.s.dandoVuelta) {
      const quieto = movimientoReducido();
      if (!quieto || (cuarto += s * 1000) >= CUARTO_MS) {
        for (let i = 0; i < (quieto ? 27 : 1) && sesion.s.dandoVuelta; i++) sesion.s.avanzar(quieto ? 1 / 30 : s);
        cuarto = 0;
        ponerPoses();
      }
    }
    pintar();
  };
  requestAnimationFrame(cuadro);
  cerrarAntesDeSalir(ctx, cerrar);
}

const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
