// Arranque · desafios (BL-MJ-8): la hoja «Desafíos» (en el menú «Más» de la barra), el reto activo y su medida en la prueba.
// «Intentar» pone el terreno del reto (sin recargar: el escenario de la prueba se toma del reto mientras está activo) y abre la prueba.
// Cada cuadro de la prueba pasa una muestra al medidor (tiempo, telemetría y la pose del chasis: lo que la prueba ya exporta, sin tocar la física).
// Cuando el intento se decide (o se vuelve al taller), sale la placa «Logrado» o «Falta» con la cifra, y el progreso se guarda en `localStorage`.
import type { Desafio, ResultadoIntento } from '../contratos/desafios';
import type { EscenarioMundo } from '../contratos/mundo';
import { DESAFIOS, crearMedidor, datosDeCreacion, desafioPorId, guardarProgreso, leerProgreso, progresoDe, sumarIntento, type Medidor, type MuestraDesafio } from '../desafios';
import { escenarioPorId } from '../mundo/escenarios';
import { FranjaDesafio, HojaDesafios, PlacaResultado } from '../ui/desafios';
import type { SesionPrueba } from '../manejo/prueba';
import type { Contexto } from './contexto';
import { cargarFisica, estadoFisica, type EstadoCargaFisica } from '../fisica/cargar';

/** Lo que el arranque deja a las pruebas de punta a punta (`window.__blocky.desafios`). */
export interface ApiDesafios {
  abrir: () => void;
  intentar: (id: string) => void;
  dejar: () => void;
  activo: () => string | null;
  ultimo: () => ResultadoIntento | null;
}

/** La muestra del reto en este cuadro, de lo que exporta la prueba. null si la física todavía no dio el chasis. */
export function muestraDePrueba(p: SesionPrueba): MuestraDesafio | null {
  const pose = p.sim.poseInterpolada(p.sim.idChasis, 1);
  if (!pose) return null;
  const t = p.telemetria;
  return {
    tiempoS: p.tiempoS,
    posicion: [pose.posicion.x, pose.posicion.y, pose.posicion.z],
    velocidadKmh: t.velocidadKmh,
    ...(t.escapesBanco ? { escapes: t.escapesBanco } : {}),
  };
}

/** Lo que la franja necesita saber de la carga de la física (en la app, `src/fisica/cargar.ts`; las pruebas pasan un cargador falso). */
export interface CargaFisicaFranja {
  estado: () => EstadoCargaFisica;
  /** La misma promesa que espera «Probar ▶»: mientras carga, no pide otra carga. */
  cargar: () => Promise<unknown>;
}

/**
 * Pinta la franja justo después de `ctx.entrarPrueba()` (BL-VR-21). Con la física ya cargada, la prueba abrió (o no) en el acto: la franja queda
 * «con prueba» o «sin prueba» enseguida, como antes de F14. Si la física aún carga (D-124), la prueba entra cuando termina: la franja se vuelve a
 * pintar entonces, después de que «Probar ▶» entró (la promesa es la misma y su `then` se pidió antes), salvo que el reto ya no sea el activo.
 * Mientras espera, `mostrar` recibe `cargando` (BL-VR-22). Si la carga se cancela o falla, la franja se queda «sin prueba». Devuelve la espera, o null
 * si no hubo que esperar.
 */
export function pintarFranjaTrasEntrar(
  mostrar: (enPrueba: boolean, cargando?: boolean) => void,
  hayPrueba: () => boolean,
  sigueActivo: () => boolean,
  fisica: CargaFisicaFranja = { estado: estadoFisica, cargar: cargarFisica },
): Promise<void> | null {
  // BL-VR-22: mientras la física carga, la franja dice «Cargando la física…» en vez de «Pulsa «Probar ▶»» (la prueba ya se pidió).
  const espera = !hayPrueba() && fisica.estado() === 'cargando';
  mostrar(hayPrueba(), espera);
  if (!espera) return null;
  const repintar = (): void => {
    if (sigueActivo()) mostrar(hayPrueba());
  };
  return fisica.cargar().then(repintar, repintar);
}

/** Lo mismo que un `Storage`, o null si el navegador no deja usarlo. */
function almacenLocal(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function registrarDesafios(ctx: Contexto): ApiDesafios {
  const { raiz, escena, modelo, def, ui } = ctx;
  const almacen = almacenLocal();
  let progreso = leerProgreso(almacen);
  let activo: Desafio | null = null;
  /** El intento en curso: su medidor y la prueba que mide (una prueba nueva, un intento nuevo). */
  let intento: { medidor: Medidor; prueba: SesionPrueba; mostrado: boolean } | null = null;
  let ultimo: ResultadoIntento | null = null;

  // El escenario de la prueba sale del reto mientras hay uno activo (la vía del modo «Vía», si la hay, se queda).
  const escenarioBase = ctx.escenarioDePrueba;
  ctx.escenarioDePrueba = (): EscenarioMundo => {
    const e = escenarioBase();
    if (!activo) return e;
    const t = escenarioPorId(activo.terreno);
    return e.via ? { ...t, via: e.via } : t;
  };

  const hoja = new HojaDesafios(raiz, { intentar: (d) => intentar(d.id) });
  const franja = new FranjaDesafio(raiz, { dejar: () => dejar() });
  const placa = new PlacaResultado(raiz, {
    otraVez: () => activo && intentar(activo.id),
    lista: () => abrir(),
    cerrar: () => undefined,
  });

  function abrir(): void {
    hoja.abrir(DESAFIOS, (d) => progresoDe(progreso, d), activo?.id ?? null);
  }

  function ponerTerreno(e: EscenarioMundo): void {
    escena.construirMundo(e);
  }

  function intentar(id: string): void {
    const d = desafioPorId(id);
    if (!d) return;
    placa.cerrar(false);
    if (ctx.prueba) ctx.volverAlTaller();
    const cambia = activo?.terreno !== d.terreno;
    activo = d;
    if (cambia) ponerTerreno(escenarioPorId(d.terreno));
    franja.mostrar(d, false);
    ctx.entrarPrueba();
    // Si la prueba no abrió (la creación no se puede manejar: el aviso ya lo dijo), el reto queda activo para «Probar ▶».
    // Si la física aún carga, la franja se vuelve a pintar cuando la prueba entra de verdad (BL-VR-21).
    void pintarFranjaTrasEntrar(
      (enPrueba, cargando) => franja.mostrar(d, enPrueba, cargando),
      () => !!ctx.prueba,
      () => activo === d,
    );
  }

  function dejar(): void {
    if (!activo) return;
    if (intento && !intento.mostrado) cerrarIntento(true, false);
    if (ctx.prueba) ctx.volverAlTaller();
    intento = null;
    activo = null;
    franja.mostrar(null, false);
    ponerTerreno(ctx.escenario);
    ui.aviso('Dejaste el reto: el terreno vuelve a ser el de siempre.');
  }

  /** Cierra el intento: suma el resultado al progreso y, si `placa`, lo muestra. */
  function cerrarIntento(cortada: boolean, conPlaca: boolean): void {
    if (!intento || intento.mostrado || !activo) return;
    intento.mostrado = true;
    const r = intento.medidor.resultado(cortada);
    ultimo = r;
    progreso = sumarIntento(progreso, activo, r);
    if (!guardarProgreso(almacen, progreso)) ui.aviso('El navegador no deja guardar el progreso de los desafíos: queda solo en esta visita.', 'mal');
    if (conPlaca) placa.mostrar(activo, r);
  }

  // Cada cuadro: con un reto activo y una prueba abierta, el medidor recibe su muestra.
  const cuadro = (): void => {
    const p = ctx.prueba;
    if (activo && p) {
      if (!intento || intento.prueba !== p) {
        intento = { medidor: crearMedidor(activo.id, datosDeCreacion(ctx.pruebaGrafo ?? modelo.grafo, def)), prueba: p, mostrado: false };
        franja.mostrar(activo, true);
      }
      const m = muestraDePrueba(p);
      if (m && m.tiempoS > 0) intento.medidor.muestra(m);
      if (intento.medidor.decidido) cerrarIntento(false, true);
    } else if (intento) {
      // Se volvió al taller: si no estaba decidido, el resultado es el de la prueba cortada.
      cerrarIntento(true, true);
      intento = null;
      if (activo) franja.mostrar(activo, false);
    }
    requestAnimationFrame(cuadro);
  };
  requestAnimationFrame(cuadro);

  sumarAlMenu(abrir);

  return {
    abrir,
    intentar,
    dejar,
    activo: () => activo?.id ?? null,
    ultimo: () => ultimo,
  };
}

/**
 * «Desafíos» en el menú «Más» de la barra (BL-MJ-4), debajo de «Ejemplos». El menú es de primeros pasos: aquí solo se suma un elemento y se cierra
 * igual que los suyos. Sin el menú (otra barra), un botón propio antes de «Probar ▶».
 */
function sumarAlMenu(abrir: () => void): void {
  const menu = document.querySelector<HTMLElement>('[data-prueba="menu-mas"]');
  const item = document.createElement('button');
  item.type = 'button';
  item.dataset.prueba = 'abrir-desafios';
  item.textContent = 'Desafíos';
  if (menu) {
    item.className = 'bl-pp-mas__item';
    item.setAttribute('role', 'menuitem');
    menu.append(item);
    const boton = menu.parentElement?.querySelector<HTMLElement>('[data-prueba="primeros-mas"]');
    item.addEventListener('click', () => {
      menu.hidden = true;
      boton?.setAttribute('aria-expanded', 'false');
      abrir();
    });
    return;
  }
  const probar = document.querySelector('[data-accion="probar"]');
  if (!probar?.parentElement) return;
  item.className = 'bl-boton bl-boton--planos';
  item.addEventListener('click', abrir);
  probar.parentElement.insertBefore(item, probar);
}
