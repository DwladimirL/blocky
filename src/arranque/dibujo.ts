// Arranque · F16 (nodo `dibujo-caras`, D-144): el enganche de «Dibujar» en las caras. La lógica vive en `src/editor/dibujo/controlador.ts` (`taller.dibujar`); aquí
// se une con su hoja y su capa (`src/ui/modelar/`), con lo que se dibuja en la escena (`src/render/dibujo-cara.ts`) y con las teclas de contexto de la entrada.
// El puntero del lienzo llega por `gizmo.ts`. Todo se pone al día una vez por cuadro del taller, no en cada evento.
import { Box3, Vector3 } from 'three';
import { pestanasModelarF16, type PestanaModelarF16 } from '../contratos/seleccion';
import type { PiezaColocada } from '../contratos/vehiculo';
import type { Dibujar } from '../editor/dibujo/controlador';
import { CalculoPrevia, type Obrero } from '../editor/dibujo/previa';
import { DibujoCara } from '../render/dibujo-cara';
import { mostrarEnAyuda } from '../ui/ayuda-teclas';
import { CapaDibujo } from '../ui/modelar/capa-dibujo';
import { HojaDibujar } from '../ui/modelar/hoja-dibujar';
import type { Contexto } from './contexto';

/** Lo que «Dibujar» comparte con los demás archivos de enganche (`ctx.dibujo`). */
export interface DibujoEnJuego {
  dibujar: Dibujar;
}

export function registrarDibujo(ctx: Contexto): void {
  const { raiz, taller, escena, modelo, entrada } = ctx;
  const dibujar = taller.dibujar;
  ctx.dibujo = { dibujar };
  // La vista previa que no sale del molde se rehace en su propio hilo; arranca al abrir «Dibujar».
  dibujar.calculo = new CalculoPrevia(() => new Worker(new URL('../editor/dibujo/previa.worker.ts', import.meta.url), { type: 'module' }) as unknown as Obrero);
  entrada.fijarConsultaDibujar(() => dibujar.hayPieza);
  entrada.fijarConsultaDibujoAbierto(() => dibujar.abierta);
  mostrarEnAyuda('dibujar');

  const enEscena = new DibujoCara(escena.scene);
  const hoja: HojaDibujar = new HojaDibujar(raiz, {
    elegirHerramienta: (h) => dibujar.elegirHerramienta(h),
    hundir: () => dibujar.hundir(),
    levantar: () => dibujar.levantar(),
    ponerHondo: (mm) => dibujar.ponerHondo(mm),
    atravesar: (si) => dibujar.atravesar(si),
    centrar: () => dibujar.centrar(),
    ponerIman: (mm) => dibujar.ponerIman(mm),
    ponerDestino: (d) => dibujar.ponerDestino(d),
    campo: (id, v) => dibujar.campo(id, v),
    borrar: () => dibujar.borrar(),
    terminar: () => dibujar.terminar(),
    quitarNota: () => dibujar.descartar(),
    flecha: (dx, dy, largo) => dibujar.flecha(dx, dy, largo),
    bocetoEnVista: () => taller.bocetoEnVista(),
    enfocarAsa: () => (ponerAlDia(), capa.enfocarAsa()),
  });
  const capa: CapaDibujo = new CapaDibujo(raiz, {
    dibujar,
    deFrente,
    deshacer: () => entrada.pulsarUnaVez('deshacer'),
    enfocarHondo: (t) => (ponerAlDia(), hoja.enfocarHondo(t)),
  });

  const enTaller = () => !ctx.prueba && !ctx.modoViaAbierto();
  let sucia = true;
  let pedido: 'asa' | 'hondo' | null = null;
  dibujar.escuchar(() => (sucia = true));
  dibujar.alEnfocar = (donde) => ((pedido = donde), (sucia = true));
  dibujar.alBorrar = (nombre) => capa.avisar('bl-dibujar-borrado', `Borraste ${nombre}.`);
  dibujar.alFundir = (texto) => capa.avisar('bl-aviso-fundir', texto);

  function ponerAlDia(): void {
    if (!sucia) return;
    sucia = false;
    const visible = enTaller();
    const e = visible ? dibujar.estado() : null;
    const s = taller.sel.seleccion;
    const p = e && 'pieza' in s ? (modelo.vista.piezas.find((x) => x.uid === s.pieza) as PiezaColocada | undefined) : undefined;
    const pestanas: PestanaModelarF16[] = p ? pestanasModelarF16(p, ctx.def(p.tipo)) : [];
    hoja.actualizar(e, pestanas);
    raiz.toggleAttribute('data-dibujando', e !== null);
    escena.ocultarBotonesDe(p ? [p.uid, ...(p.gemela ? [p.gemela] : [])] : []);
    enEscena.mostrar(visible ? dibujar.escenaDibujo() : null);
    if (dibujar.hayContornoParaDeshacer) ctx.ui.habilitarDeshacer(true, modelo.puedeRehacer());
    else ctx.ui.habilitarDeshacer(modelo.puedeDeshacer(), modelo.puedeRehacer());
  }
  modelo.alCambiar(() => (sucia = true));

  let estaba = true;
  let choque = false;
  const antes = ctx.cuadroGizmo;
  ctx.cuadroGizmo = () => {
    antes();
    const visible = enTaller();
    if (visible !== estaba) ((estaba = visible), (sucia = true));
    if (taller.esperandoConvexos !== choque) ((choque = !choque), (sucia = true));
    if (visible && dibujar.cuadro()) {
      const t0 = performance.now();
      enEscena.ponerPrevia(dibujar.previaAhora);
      dibujar.sumarCosto(performance.now() - t0);
      sucia = true;
    } else if (!dibujar.enGesto) enEscena.ponerPrevia(null);
    ponerAlDia();
    const e = visible ? dibujar.estado() : null;
    capa.cuadro(e, e ? dibujar.enPantallaAhora() : null, e !== null && dibujar.convieneDeFrente);
    if (pedido && e?.dibujo) {
      if (pedido === 'asa') capa.enfocarAsa();
      else hoja.enfocarHondo();
    }
    pedido = null;
    if (e || capa.conAviso) ponerPie();
  };

  /** La placa y los avisos van al centro de lo que dejan libre la paleta y las hojas, y encima de la barra de lo elegido si queda debajo (H5). */
  function ponerPie(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const cajas = (s: string) => [...raiz.querySelectorAll<HTMLElement>(s)].map((x) => x.getBoundingClientRect()).filter((c) => c.width > 0 && c.height > 0);
    const [paleta] = cajas('.bl-paleta');
    const hojas = cajas('.bl-hojas > :not([hidden])');
    const abajo = [...(paleta ? [paleta] : []), ...hojas].filter((c) => c.width > w * 0.7).map((c) => h - c.top);
    const izq = paleta && paleta.width < w * 0.5 ? paleta.right : 0;
    const der = Math.max(0, ...hojas.filter((c) => c.width < w * 0.7).map((c) => w - c.left));
    if (capa.conAviso) {
      const alto = capa.altoPie + 24;
      // De abajo hacia arriba: cada barra que caiga donde va el aviso lo sube.
      for (const c of cajas('.bl-ctx-caja, .bl-mano').sort((a, b) => b.bottom - a.bottom)) {
        const suelo = Math.max(0, ...abajo);
        if (c.bottom > h - suelo - alto && c.top < h - suelo && c.left < w - der && c.right > izq && c.top > alto) abajo.push(h - c.top);
      }
    }
    const e = raiz.style;
    e.setProperty('--dib-izq', `${Math.round(izq)}px`);
    e.setProperty('--dib-der', `${Math.round(der)}px`);
    e.setProperty('--dib-abajo', `${Math.round(Math.max(0, ...abajo))}px`);
  }

  // El botón ↶ de la barra también quita primero el contorno que no está en el historial (la tecla lo hace en `Taller.procesar`).
  raiz.addEventListener(
    'click',
    (ev) => {
      if (!(ev.target as HTMLElement).closest('.bl-barra [data-accion="deshacer"]') || !enTaller() || !dibujar.deshacerContorno()) return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
    },
    true,
  );

  function deFrente(): void {
    const f = dibujar.frenteDeCara();
    if (!f) return;
    const centro = new Vector3(...f.centro);
    const n = new Vector3(...f.normal).normalize();
    // La vista libre no pasa bajo el suelo: una cara que mira hacia abajo se ve en la vista exacta «Abajo».
    if (n.y < -0.3) return escena.ponerVista('abajo', new Box3().setFromCenterAndSize(centro, new Vector3(1, 1, 1).multiplyScalar(f.ladoM * 1.6)));
    escena.verVistaLibre();
    const dist = Math.max(0.6, Math.min(escena.orbita.maxDistance, f.ladoM * 2.4));
    // Mirando recto hacia abajo la órbita se queda sin rumbo: un poco inclinada.
    if (n.y > 0.98) n.set(0, 1, -0.12).normalize();
    escena.orbita.target.copy(centro);
    escena.orbita.object.position.copy(centro).addScaledVector(n, dist);
    escena.orbita.update();
    dibujar.sincronizar();
  }
}
