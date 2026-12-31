// Arranque · F22, D-195, D-196 (nodo `vista-explotada`): la vista explotada. `abierto`: su barra está a la vista; `cerrar` devuelve las piezas y la cámara. El orden, la dirección y la
// distancia son de `src/editor/explotar.ts`; la barra y las líneas, de `src/ui/explotar.ts`. Se abre con Mayús + E o desde la hoja «Vistas».
import { Box3, Vector3 } from 'three';
import type { ModoTaller } from '../contratos/inspector';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { avanceDePaso, explotar, pasoEn, posesEn, type Explosion } from '../editor/explotar';
import { soloPiezas } from '../editor/mover-mecanismo';
import type { ControlDePoses } from '../render/escena/vista-tipos';
import { mostrarEnAyuda } from '../ui/ayuda-teclas';
import { PantallaExplotar } from '../ui/explotar';
import { enPlural } from '../ui/kit';
import { movimientoReducido } from '../ui/vista';
import { cajaPieza } from '../vehiculo/geometria';
import type { Contexto } from './contexto';
import { cerrarAntesDeSalir, cerrarLosDemas, ocupado } from './mover-mecanismo';

/** Lo que tarda en salir cada paso al separar solo: menos si son muchos. */
const PASO_S = 0.8;
const TODO_S = 7;
/** Lo que se aleja la cámara, en ms. */
const CAMARA_MS = 420;
const HACEN_FALTA = 'Hacen falta dos piezas o más';

export function registrarExplotar(ctx: Contexto): void {
  const { raiz, escena, entrada, modelo, def, taller } = ctx;
  let control: ControlDePoses | null = null;
  let e: Explosion | null = null;
  let grafo: GrafoVehiculo | null = null;
  let mesa: string | null = null;
  let abierto = false;
  let avance = 0;
  /** Hacia dónde va solo; 0, quieto. */
  let solo: 1 | -1 | 0 = 0;
  /** A dónde llega un paso de ◀ ▶. */
  let meta: number | null = null;
  let camara: { posicion: Vector3; centro: Vector3 } | null = null;
  let vuelve: { desde: { posicion: Vector3; centro: Vector3 }; hacia: { posicion: Vector3; centro: Vector3 }; t0: number } | null = null;
  let volverFoco: HTMLElement | null = null;

  const pintar = (): void => {
    if (!abierto || !e) return pantalla.mostrar(null);
    const n = e.pasos.length;
    const i = pasoEn(e, avance);
    const p = e.pasos[i - 1];
    const titulo = !n ? HACEN_FALTA : !p ? 'Todo junto' : `Paso ${i} de ${n}: ${p.cuantas > 1 ? enPlural(p.nombre) : p.nombre}`;
    pantalla.mostrar({ avance, titulo, nota: p?.nota ?? '', solo: solo ? 'Parar' : avance >= 1 ? 'Armar solo' : 'Separar solo', una: !n });
  };
  const poner = (a: number): void => {
    avance = Math.min(1, Math.max(0, a));
    if (e && grafo) control?.poner(posesEn(e, grafo, avance));
    pintar();
  };
  const irA = (a: number): void => {
    if (movimientoReducido()) return poner(a);
    meta = a;
  };
  const arrancar = (sentido: 1 | -1): void => {
    meta = null;
    if (movimientoReducido()) return poner(sentido > 0 ? 1 : 0);
    solo = sentido;
    pintar();
  };

  const pantalla = new PantallaExplotar(raiz, {
    irA: (a) => ([solo, meta] = [0, null], poner(a)),
    paso: (s) => paso(s),
    solo: () => {
      if (solo) return [solo] = [0], pintar();
      arrancar(avance >= 1 ? -1 : 1);
    },
    listo: () => cerrar(),
  });
  const paso = (s: 1 | -1): void => {
    if (!e) return;
    solo = 0;
    irA(avanceDePaso(e, meta ?? avance, s));
    pintar();
  };

  function abrir(): void {
    if (abierto || ctx.prueba || ctx.modoViaAbierto()) return;
    cerrarLosDemas(ctx, modo);
    taller.soltarMano();
    mesa = taller.mesaAbierta;
    grafo = modelo.vista as GrafoVehiculo;
    e = explotar(grafo, def, mesa);
    volverFoco = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    abierto = true;
    vuelve = null;
    [avance, solo, meta] = [0, 0, null];
    if (e.pasos.length) {
      control = escena.tomarPosesTaller({ id: 'explotar', alCerrar: olvidar });
      camara = { posicion: escena.camaraTaller.position.clone(), centro: escena.centroOrbita };
      escena.enfocar(e.caja.clone().union(cajaDe()), true, movimientoReducido() ? 0 : CAMARA_MS);
      poner(0);
      arrancar(1);
    } else pintar();
    taller.sel.repintar();
    pantalla.enfocar();
    ctx.entradasVista.avisar();
  }
  const cajaDe = (): Box3 => {
    const g = mesa === null ? grafo! : soloPiezas(grafo!, grafo!.piezas.filter((p) => p.conjunto === mesa).map((p) => p.uid));
    return g.piezas.reduce((b, p) => (def(p.tipo) ? b.union(cajaPieza(def(p.tipo)!, p)) : b), new Box3());
  };
  /** Lo cerró otro (el vehículo cambió, empezó la prueba): todo está ya en su sitio. */
  function olvidar(): void {
    abierto = false;
    [control, e, grafo, camara, solo, meta] = [null, null, null, null, 0, null];
    pintar();
    ctx.entradasVista.avisar();
  }
  function cerrar(): void {
    if (!abierto) return;
    const [c, antes, exacta] = [control, camara, escena.vistaActual];
    const teniaFoco = raiz.querySelector('.bl-explotar')?.contains(document.activeElement);
    const armado = cajaDe();
    olvidar();
    c?.soltar();
    taller.sel.repintar();
    // La cámara vuelve a donde estaba; en una vista exacta, encuadra lo armado.
    if (antes && exacta) escena.enfocar(armado, true, movimientoReducido() ? 0 : CAMARA_MS);
    else if (antes) vuelve = { desde: { posicion: escena.camaraTaller.position.clone(), centro: escena.centroOrbita }, hacia: antes, t0: performance.now() };
    if (teniaFoco) (volverFoco?.isConnected && volverFoco !== document.body ? volverFoco : ctx.lienzo).focus({ preventScroll: true });
  }

  const modo: ModoTaller = {
    get abierto() {
      return abierto;
    },
    abrir,
    cerrar,
  };
  ctx.explotar = modo;

  ctx.entradasVista.registrar({
    id: 'explotar',
    grupo: 'mirar-por-dentro',
    orden: 20,
    titulo: 'Explotar',
    icono: '⇲',
    encendida: () => abierto,
    // Con una sola pieza se puede tocar: la barra dice qué falta.
    impedida: () => (ctx.prueba ? 'En la prueba no se separan las piezas' : null),
    tocar: () => (abierto ? cerrar() : abrir()),
  });

  entrada.fijarConsultaF20('explotar', () => !ctx.prueba && !ctx.modoViaAbierto());
  entrada.oirBoton('explotar', () => (abierto ? cerrar() : abrir()));
  // La barra con el foco ya se mueve sola con las flechas.
  const conFoco = () => document.activeElement instanceof HTMLInputElement;
  entrada.oirBoton('mecanismoMas', () => abierto && !conFoco() && paso(1));
  entrada.oirBoton('mecanismoMenos', () => abierto && !conFoco() && paso(-1));
  mostrarEnAyuda('explotar');
  // Esc cierra lo de más arriba: antes que soltar lo elegido.
  const subirNivel = taller.subirNivel.bind(taller);
  taller.subirNivel = () => (abierto ? (cerrar(), true) : subirNivel());

  let antes = performance.now();
  const cuadro = (ahora: number): void => {
    requestAnimationFrame(cuadro);
    const s = Math.min(0.05, Math.max(0, (ahora - antes) / 1000));
    antes = ahora;
    if (vuelve) {
      const t = movimientoReducido() ? 1 : Math.min(1, (ahora - vuelve.t0) / CAMARA_MS);
      const k = t * t * (3 - 2 * t);
      // Si alguien ya la mueve, es suya.
      if (escena.enViaje || escena.vistaActual) vuelve = null;
      else {
        escena.orbita.target.lerpVectors(vuelve.desde.centro, vuelve.hacia.centro, k);
        escena.camaraTaller.position.lerpVectors(vuelve.desde.posicion, vuelve.hacia.posicion, k);
        escena.orbita.update();
        if (t >= 1) vuelve = null;
      }
    }
    if (!abierto) return;
    if (ocupado(ctx) || taller.mesaAbierta !== mesa) return cerrar();
    if (!e?.pasos.length) return;
    const porS = 1 / Math.min(PASO_S * e.pasos.length, TODO_S);
    if (solo) {
      poner(avance + solo * porS * s);
      if (avance === (solo > 0 ? 1 : 0)) (solo = 0), pintar();
    } else if (meta !== null) {
      const d = meta - avance;
      const da = Math.sign(d) * Math.min(Math.abs(d), (1.6 / e.pasos.length) * s);
      if (Math.abs(d) < 1e-6) meta = null;
      else poner(avance + da);
    }
    guiar();
  };
  requestAnimationFrame(cuadro);

  /** Una línea por cada pieza que salió, de su centro a donde se arma. */
  function guiar(): void {
    if (!e || !grafo) return;
    const poses = posesEn(e, grafo, avance);
    const caja = (uid: string) => (centros.get(uid) ?? ponerCentro(uid));
    pantalla.guiar(
      [...poses].map(([uid, pose]) => {
        const p = grafo!.piezas.find((x) => x.uid === uid)!;
        const sitio = caja(uid);
        const ahora = sitio.clone().add(new Vector3(...pose.posicion)).sub(new Vector3(...p.posicion));
        return [escena.aPantalla(ahora), escena.aPantalla(sitio)];
      }),
    );
  }
  const centros = new Map<string, Vector3>();
  let centrosDe: unknown = null;
  function ponerCentro(uid: string): Vector3 {
    const p = grafo!.piezas.find((x) => x.uid === uid)!;
    const c = def(p.tipo) ? cajaPieza(def(p.tipo)!, p).getCenter(new Vector3()) : new Vector3(...p.posicion);
    centros.set(uid, c);
    return c;
  }
  modelo.alCambiar(() => {
    if (centrosDe !== modelo.vista) centros.clear();
    centrosDe = modelo.vista;
  });
  cerrarAntesDeSalir(ctx, cerrar);
}
