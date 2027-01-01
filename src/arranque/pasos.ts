// Arranque · F23, D-199 (nodo `pasos-pieza`): los pasos de la pieza elegida, en el árbol y en la sección «Pasos», y las medidas del dibujo abierto. Une `src/ui/modelar/pasos-*.ts` con el taller, la
// escena y el panel. `ctx.pasos.abierto`: se está viendo la pieza hasta un paso («Ver hasta»); `cerrar` vuelve a verla entera.
import { Vector3 } from 'three';
import type { Uid } from '../contratos/comunes';
import type { ModoTaller } from '../contratos/inspector';
import { nombrePieza } from '../contratos/nombres';
import type { PiezaColocada } from '../contratos/vehiculo';
import { fisicaSiEsta } from '../fisica/cargar';
import { enVehiculoM, rayoEnPieza } from '../editor/dibujo/marco';
import { listaDe } from '../editor/pasos';
import { ASAS_GIZMO } from '../contratos/seleccion';
import { MOVIMIENTO_TOQUE_PX } from '../editor/taller/tipos';
import { DibujoCara, MarcaDePaso } from '../render/dibujo-cara';
import { ControlPasos, type EstadoPasos } from '../ui/modelar/pasos-control';
import { PasosEnPantalla } from '../ui/modelar/pasos-pantalla';
import { conectarMedidas, htmlListaMedidas, MedidasEnPantalla } from '../ui/modelar/medidas';
import { estadoDeDibujo } from '../catalogo/malla/cotas';
import { filasDeMedidas } from '../editor/dibujo/medidas';
import { trasPintar } from '../ui/modelar/operar-escena';
import { alcanzables, saleDelGizmo, vecinoEnCadena } from '../ui/modelar/foco-cadena';
import type { Contexto } from './contexto';

const ORDEN_ASAS = ASAS_GIZMO.map((a) => a.id);

export function registrarPasos(ctx: Contexto): void {
  const { raiz, escena, modelo, def, taller, lienzo, secciones } = ctx;
  const enTaller = () => !ctx.prueba && !ctx.modoViaAbierto();
  const { dibujar, modelarF11 } = taller;

  const control = new ControlPasos({ modelo, def, aplicar: (g, piezas, nombre) => dibujar.aplicarPiezas(g, piezas, nombre), conChoque: (m) => fisicaSiEsta()?.mallaConConvexos(m) ?? null, despues: trasPintar });
  const marca = new MarcaDePaso(escena.scene);
  // La pieza cortada se ve en la de verdad, con su material: solo cambia su geometría mientras tanto.
  const vistas = [new DibujoCara(escena.scene), new DibujoCara(escena.scene)];
  const pantalla = new PasosEnPantalla(raiz, {
    elegir: (id) => control.elegir(id),
    sumar: (m, s) => control.sumar(m, s),
    escribir: (m, v) => control.escribir(m, v),
    apagar: (id, si) => control.apagar(id, si),
    quitar: (id) => control.quitar(id),
    dibujar: (id) => {
      control.verHasta(null);
      const r = dibujar.abrir({ id });
      if (!r.ok) ctx.ui.aviso(r.motivo);
    },
    verHasta: (n) => (n === null ? cerrar() : abrirHasta(n)),
  });

  const abrirHasta = (n: number) => {
    if (!control.viendoHasta) {
      for (const otro of [ctx.relacionar, ctx.moverMecanismo, ctx.explotar, ctx.medir]) if (otro?.abierto) otro.cerrar();
      if (taller.sel.herramienta) taller.sel.cerrarHerramienta();
    }
    control.verHasta(n);
  };
  const cerrar = () => control.viendoHasta && control.verHasta(null);

  // — Qué se mira —

  /** La pieza elegida y su gemela, que siempre van iguales. */
  const conGemela = (p: PiezaColocada): PiezaColocada[] => {
    const g = p.gemela ? modelo.vista.piezas.find((x) => x.uid === p.gemela && x.gemela === p.uid) : undefined;
    return g ? [p, g as PiezaColocada] : [p];
  };
  let sucia = true;
  let porPintar = true;
  const cambio = () => {
    sucia = true;
    secciones.avisar();
  };
  control.alCambiar = cambio;
  const deLaSeleccion = (): Uid | null => {
    const s = taller.sel.seleccion;
    return enTaller() && 'pieza' in s ? s.pieza : null;
  };
  let estado: { de: unknown; e: EstadoPasos | null } | null = null;
  let mirada: Uid | null = null;
  /** El estado, calculado una vez por cambio. */
  const ver = (): EstadoPasos | null => {
    const uid = deLaSeleccion();
    if (uid !== mirada) ((mirada = uid), (sucia = true), control.mirar(uid));
    if (estado?.de !== modelo.vista) control.alCambiarModelo();
    if (estado?.de !== modelo.vista || sucia) (estado = { de: modelo.vista, e: control.estado() }), (sucia = false), (porPintar = true);
    return estado.e;
  };

  taller.sel.escuchar(() => {
    // Abrir una herramienta es pasar a cambiarla: se ve entera.
    if (taller.sel.herramienta) cerrar();
    sucia = true;
  });
  modelo.alCambiar(() => (sucia = true));

  let abre = false;
  secciones.registrar({
    id: 'pasos',
    titulo: 'Pasos',
    /** Sin pasos sale plegada. */
    get abierta() {
      return abre;
    },
    estado: () => {
      const e = ver();
      if (!e) return { tipo: 'no-va' };
      const n = e.filas.length;
      abre = n > 0;
      return { tipo: 'lista', resumen: n ? `${n} ${n === 1 ? 'paso' : 'pasos'}` : 'Sin pasos todavía' };
    },
    pintar: (cuerpo) => {
      const e = ver();
      if (e) pantalla.pintarSeccion(cuerpo, e);
    },
  });

  // — Las medidas del dibujo —

  const medidas = new MedidasEnPantalla(raiz, dibujar.medidas);
  conectarMedidas(raiz, () => (dibujar.abierta ? dibujar.medidas : null), (acto, id) => dibujar.medidaDesdePanel(acto, id));
  let medidasDe: { de: unknown; filas: ReturnType<typeof filasDeMedidas>; libres: number } | null = null;
  const verMedidas = () => {
    const uid = deLaSeleccion();
    const p = uid === null ? undefined : (modelo.vista.piezas.find((x) => x.uid === uid) as PiezaColocada | undefined);
    if (medidasDe?.de !== (p ?? null)) {
      const ds = p ? dibujar.dibujosConMedidas(p) : [];
      medidasDe = { de: p ?? null, filas: ds.flatMap(filasDeMedidas), libres: ds.reduce((n, d) => n + estadoDeDibujo(d).libertad, 0) };
    }
    return medidasDe!;
  };
  secciones.registrar({
    id: 'medidas',
    titulo: 'Medidas',
    abierta: true,
    // Un dibujo sin medidas sirve igual: no se dice nada de él.
    estado: () => {
      const n = verMedidas().filas.length;
      return n ? { tipo: 'lista', resumen: `${n} ${n === 1 ? 'medida' : 'medidas'}` } : { tipo: 'no-va' };
    },
    pintar: (cuerpo) => {
      const { filas, libres } = verMedidas();
      const caja = document.createElement('div');
      caja.dataset.prueba = 'panel-medidas';
      caja.innerHTML = htmlListaMedidas({ filas, libres, cota: null });
      cuerpo.append(caja);
    },
  });

  // — Cada operación que termina —

  modelarF11.operar.alAplicar = (o) => {
    // El contorno que se giró ya es parte del paso: deja de esperar su hondo.
    if (o.paso.tipo === 'girar' && o.dibujo !== undefined) dibujar.quitarContorno(o.desde ?? o.uid, o.dibujo);
  };

  // — Juntar, con un sí antes —

  modelarF11.alJuntar = (uids, seguir) => {
    const p = modelo.vista.piezas.find((x) => uids.includes(x.uid)) as PiezaColocada | undefined;
    if (p) pantalla.preguntar(listaDe(p).length, nombrePieza(modelo.vista, p.uid, def), seguir);
  };
  // Mover o girar un vértice, una arista o una cara, con el gizmo, las flechas o un número.
  taller.gizmo.ponerOpciones({
    aplicarMalla: (g, piezas, nombre) => {
      const aplicar = () => dibujar.aplicarPiezas(g, piezas, nombre ?? 'Moldear pieza');
      if (modelarF11.puedeJuntar(piezas, aplicar)) aplicar();
    },
  });

  // — Tocar en la pieza lo que hizo un paso —

  // El primer toque elige su paso (contrato PasosPieza) y el segundo abre el dibujo con sus asas (contrato DibujarEnCara).
  dibujar.alTocarHecho = (id) => {
    const paso = listaDe(control.pieza).find((x) => x.id === control.elegido);
    return !!paso && (paso.id === id || (paso.tipo === 'repetir' && paso.que === id));
  };
  let bajo: { id: number; x: number; y: number; pieza: Uid } | null = null;
  const dedos = new Set<number>();
  const libre = () => enTaller() && !taller.sel.herramienta && !taller.piezaDeMano && !taller.sel.eligiendoMas && !ctx.medir?.abierto && !ctx.relacionar?.abierto && !ctx.moverMecanismo?.abierto && !ctx.explotar?.abierto;
  lienzo.addEventListener(
    'pointerdown',
    (e) => {
      dedos.add(e.pointerId);
      const s = taller.sel.seleccion;
      const sola = s.tipo === 'pieza' && dedos.size === 1 && e.button === 0 && !e.shiftKey && !e.ctrlKey && !e.metaKey && libre();
      bajo = sola && listaDe(control.pieza).length ? { id: e.pointerId, x: e.clientX, y: e.clientY, pieza: s.pieza } : null;
    },
    true,
  );
  window.addEventListener('pointercancel', (e) => (dedos.delete(e.pointerId), (bajo = null)));
  window.addEventListener('pointerup', (e) => {
    dedos.delete(e.pointerId);
    const era = bajo;
    bajo = null;
    if (!era || era.id !== e.pointerId || !libre() || Math.hypot(e.clientX - era.x, e.clientY - era.y) > MOVIMIENTO_TOQUE_PX) return;
    const rayo = escena.rayoPantalla(e.clientX, e.clientY);
    const p = modelo.vista.piezas.find((x) => x.uid === era.pieza) as PiezaColocada | undefined;
    if (!p) return;
    const visto = escena.raycastPiezas(e.clientX, e.clientY);
    if (visto && visto.pieza !== p.uid) {
      // Otra pieza delante es otra pieza; una que se ve por el agujero, no.
      const s = taller.sel.seleccion;
      if ('pieza' in s && s.pieza !== p.uid) return;
    }
    const id = control.pasoBajo(p, rayoEnPieza(p, rayo));
    // Por en medio de un agujero el taller no tocó nada y la soltó: sigue elegida.
    if (deLaSeleccion() !== p.uid) {
      if (id === null) return;
      taller.sel.elegir({ tipo: 'pieza', pieza: p.uid });
      ver();
    }
    if (id !== control.elegido) control.elegir(id);
  });

  // — La entrada —

  queueMicrotask(() => {
    const { entrarPrueba, entrarVia } = ctx;
    ctx.entrarPrueba = () => (cerrar(), entrarPrueba());
    ctx.entrarVia = () => (cerrar(), entrarVia());
  });
  const deAntes = ctx.procesarSeleccionAmplia;
  ctx.procesarSeleccionAmplia = (acciones) => {
    // Esc suelta un nivel: primero la vista, después el paso, después la pieza.
    if (acciones.pulsados.subirNivel && libre() && (control.viendoHasta || control.elegido !== null)) {
      if (control.viendoHasta) cerrar();
      else control.elegir(null);
      return deAntes({ ...acciones, pulsados: { ...acciones.pulsados, subirNivel: false } });
    }
    return deAntes(acciones);
  };

  // — Tab, sin ratón (H4) —

  // Dibujando: asas, hoja y las cosas del dibujo. Con una pieza elegida: asas del gizmo, su barra y sus pasos (o la hoja «Forma»). En la captura: decide antes que el gizmo, que si no daría vueltas por sus asas.
  const gruposDelDibujo = () => [alcanzables(raiz.querySelector('.bl-dibujar-capa')).filter((x) => x.dataset.asa), alcanzables(raiz.querySelector('.bl-dibujar')), [...raiz.querySelectorAll<HTMLElement>('.bl-medible[tabindex="0"]')]];
  const gruposDeSiempre = () => [alcanzables(raiz.querySelector('.bl-ctx-caja')), alcanzables(raiz.querySelector('.bl-insp [data-sec="pasos"]'))];
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Tab' || e.ctrlKey || e.altKey || e.metaKey || !enTaller() || document.querySelector('dialog[open]')) return;
      const f = document.activeElement as HTMLElement | null;
      const ir = (x: HTMLElement) => (e.preventDefault(), e.stopImmediatePropagation(), x.focus());
      if (dibujar.abierta) {
        const x = f && vecinoEnCadena(gruposDelDibujo(), f, e.shiftKey);
        return void (x && ir(x));
      }
      // Con «Forma» abierta, al terminar las asas sigue su hoja, que tiene «Vaciar». En las otras pestañas el Tab ya tiene dueño: los puntos de la caja y las asas de la malla.
      const forma = taller.sel.herramienta === 'modelar' ? [...raiz.querySelectorAll('.bl-forma [data-hoja-pestana="forma"][aria-selected="true"]')].map((x) => x.closest<HTMLElement>('.bl-forma')!).find((x) => x.checkVisibility()) : undefined;
      if ((!libre() && !forma) || deLaSeleccion() === null) return;
      const gruposDeLaPieza = () => (forma ? [alcanzables(forma)] : gruposDeSiempre());
      const enEscena = !f || f === document.body || f === lienzo;
      const asas = taller.gizmo.estado()?.asas ?? [];
      const orden = ORDEN_ASAS.filter((a) => asas.includes(a));
      if (enEscena) {
        // Al abrir «Forma» desde la barra, el foco se queda en la página: de ahí se va derecho a la hoja.
        if (!(forma && f !== lienzo && !e.shiftKey) && !saleDelGizmo(orden, taller.gizmo.estado()?.foco ?? null, e.shiftKey)) return;
        const primero = e.shiftKey ? undefined : gruposDeLaPieza().find((g) => g.length)?.[0];
        taller.gizmo.soltarFoco();
        if (primero) return ir(primero);
        // Hacia atrás desde la primera (o sin nada a donde ir), el Tab es el del navegador.
        return void e.stopImmediatePropagation();
      }
      const grupos = gruposDeLaPieza();
      const x = vecinoEnCadena(grupos, f, e.shiftKey);
      if (x) return ir(x);
      if (e.shiftKey && orden.length && f === grupos.find((g) => g.length)?.[0]) {
        // De vuelta a la última asa.
        ir(lienzo);
        taller.gizmo.soltarFoco();
        taller.gizmo.moverFoco(-1);
      }
    },
    true,
  );

  // — Cada cuadro —

  let centro: Vector3 | null = null;
  const pintar = () => {
    const e = ver();
    porPintar = false;
    pantalla.mostrar(e);
    const p = e && control.pieza;
    const q = p && control.aLaVista();
    const senalar = !!q && libre();
    const caras = senalar ? control.carasElegidas() : new Set<number>();
    const todas = p ? conGemela(p) : [];
    const puestas = todas.map((x) => {
      const { malla: _m, ...resto } = x;
      return { ...resto, ...(q!.malla ? { malla: q!.malla } : {}) } as PiezaColocada;
    });
    marca.mostrar(puestas, caras);
    vistas.forEach((v, i) => v.ponerPrevia(control.viendoHasta && puestas[i]?.malla ? { pieza: puestas[i]!, molde: null, hondoMm: 0, dibujada: null } : null));
    centro = null;
    if (caras.size && q?.malla) {
      const vs = new Set(q.malla.caras.filter((c) => caras.has(c.id)).flatMap((c) => c.v));
      const ps = q.malla.vertices.filter((v) => vs.has(v.id)).map((v) => v.p);
      const medio = [0, 1, 2].map((k) => (Math.min(...ps.map((x) => x[k]!)) + Math.max(...ps.map((x) => x[k]!))) / 2) as [number, number, number];
      centro = new Vector3(...enVehiculoM(p!, medio));
    }
  };
  let estaba = true;
  let limpio = '';
  const antes = ctx.cuadroGizmo;
  ctx.cuadroGizmo = () => {
    antes();
    const ahora = `${enTaller()}|${libre()}`;
    if (ahora !== limpio) ((limpio = ahora), (sucia = true));
    if (enTaller() !== estaba) ((estaba = enTaller()), secciones.avisar());
    if (sucia || porPintar) pintar();
    pantalla.ponerBarra();
    const dibujando = enTaller() && dibujar.abierta;
    medidas.cuadro(dibujando, dibujando && !dibujar.enGesto, dibujando ? Object.values(dibujar.enPantallaAhora()?.asas ?? {}) : []);
    const en = centro && escena.mundoAPantalla(centro);
    pantalla.etiquetar(en ? { x: en.x, y: en.y } : null);
  };
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => (sucia = true));
  new MutationObserver(() => (sucia = true)).observe(document.documentElement, { attributes: true, attributeFilter: ['data-tema', 'data-contraste'] });

  ctx.pasos = {
    get abierto() {
      return control.viendoHasta;
    },
    abrir: () => {
      if (listaDe(control.pieza).length) abrirHasta(1);
    },
    cerrar,
  } satisfies ModoTaller;
}
