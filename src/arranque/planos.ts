// Arranque · guardado-planos: abrir, guardar, cargar, exportar, importar y borrar planos (IndexedDB y archivo `.blocky.json`).
// BL-MJ-2: el autoguardado del taller (2 s después de cada cambio, una ranura) y, al abrir, la hoja «Seguir con lo de la última vez · Empezar de cero».
// BL-VR-10: si la placa «Algo falló» dejó una copia de rescate más nueva, la hoja ofrece además «Recuperar el vehículo de antes del fallo».
// Sin IndexedDB todo cae a la memoria de la pestaña y se avisa una vez («no se guarda al cerrar»).
// BL-T15-ENLACE (D-13): «Copiar enlace» (el plano comprimido en la dirección, `planos/enlace.ts` + `ui/compartir.ts`) y abrir uno al llegar o al pegarlo.
// BL-MJ-15: «Plano con cotas…» en el panel de Planos (hoja A4 con vistas y cotas, `planos/dibujo/` + `ui/dibujo-tecnico.ts`), e importar guarda en «Planos».
// F19 (D-178): un plano de antes pregunta si se sueltan sus mecanismos; «Dejar igual» queda en él. Aquí se engancha su pantalla (`editor/taller/vivos-pantalla.ts`).
// F18 (D-160): con un kit a medio armar se guarda también su referencia (`armando`), en el plano y en el autoguardado; al abrirlo el kit sigue donde iba.
import { etapasDe, motivoDescartesF18 } from '../contratos/kit';
import { leerArmandoDePlano, type PlanoGuardado } from '../contratos/planos';
import { motivoDescartesF19 } from '../contratos/transmision';
import { motivoDescartesF20, type GrafoVehiculo } from '../contratos/vehiculo';
import type { ResultadoAccion } from '../editor/seleccion';
import { PantallaVivos } from '../editor/taller/vivos-pantalla';
import { convertirEnKit, kitDeConjunto, resumenDeKit } from '../kits';
import { recortarMecanicaDeGrafo } from '../editor/motor';
import { guardarImportado, leerArchivoImportado, nombreLibre } from '../planos/dibujo/importar';
import { crearEnlace, direccionSinPlano, leerEnlace, planoDelFragmento } from '../planos/enlace';
import { calcularHoja } from '../stats/calculo';
import { abrirTrozo, crearTrozo } from '../perezoso/cargador';
import '../ui/compartir.css';
import '../ui/dibujo-tecnico.css';
import type { HojaCompartir } from '../ui/compartir';
import type { HojaDibujoTecnico } from '../ui/dibujo-tecnico';
import { completarMiniatura, crearPlano, exportarArchivo } from '../planos/almacen';
import { AlmacenAutoguardado, Autoguardador, CLAVE_RESCATE, hayQueOfrecer, hayQueOfrecerRescate, leerRescate } from '../planos/autoguardado';
import { AVISO_SIN_GUARDAR } from '../planos/tienda';
import { HojaRecuperar } from '../ui/recuperar';
import { motivoDescartesF24 } from '../contratos/motor-propio';
import { sinOrigenDeMotores } from '../motor-propio/limpiar';
import { sesionDelNavegador, seVuelve } from '../ui/motor-propio/vuelta';
import { recibirMotor } from './motor-propio';
import { motivoDescartesF17, motivoRasgosDescartados } from '../contratos/vehiculo';
import { aTexto, leerGrafo, motivoCintasDescartadas, motivoDanosDescartados, serializarGrafo } from '../vehiculo/serializacion';

/** Lo que da `leerGrafo` (el tipo no se exporta). */
type ResultadoLectura = ReturnType<typeof leerGrafo>;
import type { Contexto } from './contexto';

// F20 (BL-T20-PESO): las dos hojas llegan al abrirlas.
const trozoDibujo = crearTrozo('el plano con cotas', () => import('../perezoso/plano-con-cotas'));
const trozoCompartir = crearTrozo('la hoja de compartir', () => import('../ui/compartir'));

/** Un vehículo guardado, con el kit que se arma sobre él si lo hay. */
type Guardado = { vehiculo: unknown; armando?: PlanoGuardado['armando'] };

/** La copia de rescate en `localStorage` (Safari privado puede tirar al leer o escribir: entonces no hay copia). */
function leerCopiaRescate(): string | null {
  try {
    return localStorage.getItem(CLAVE_RESCATE);
  } catch {
    return null;
  }
}
function borrarCopiaRescate(): void {
  try {
    localStorage.removeItem(CLAVE_RESCATE);
  } catch {
    /* sin localStorage no hay copia que borrar */
  }
}

export function registrarPlanos(ctx: Contexto): void {
  const { escena, modelo, def, almacen, ui, taller } = ctx;
  const vivos = new PantallaVivos({
    raiz: ctx.raiz,
    escena,
    modelo,
    def,
    taller,
    enTaller: () => !ctx.prueba && !ctx.modoViaAbierto(),
    prueba: () => (ctx.prueba && ctx.pruebaGrafo ? { sesion: ctx.prueba, grafo: ctx.pruebaGrafo, rigidas: ctx.prueba.telemetria.articulacionesRigidas ?? [] } : null),
    volverAlTaller: () => ctx.volverAlTaller(),
    deshacer: () => modelo.deshacer(),
    alDejarIgual: () => void recordarDejarIgual().catch(() => undefined),
  });
  const mostrarSeleccion = ui.mostrarSeleccion.bind(ui);
  ui.mostrarSeleccion = (datos) => mostrarSeleccion(vivos.conRigidez(datos));
  ctx.pintarSeleccion();
  /** El plano guardado del vehículo por el que se pregunta; null si no está en Planos. */
  let planoAbierto: string | null = null;
  /** «Dejar igual» se recuerda en el plano guardado: solo se le suma la marca. */
  async function recordarDejarIgual(): Promise<void> {
    const p = planoAbierto ? await almacen?.cargar(planoAbierto) : null;
    if (p) await almacen!.guardar({ ...p, vehiculo: { ...p.vehiculo, grafo: { ...p.vehiculo.grafo, vivasDecididas: true } } });
  }

  async function abrirPlanos(): Promise<void> {
    if (!almacen) return ui.aviso('Este navegador no deja guardar planos (IndexedDB).', 'mal');
    // F18: de las instrucciones se sale con el kit ya guardado; su foto y su lista son las del vehículo entero.
    ctx.instrucciones?.cerrar();
    ui.abrirPlanos(modelo.vista.nombre, await almacen.listar());
  }

  /** F17 (D-148): la foto es del vehículo entero también con la mesa abierta. */
  const foto = () => taller.conTodoALaVista(() => escena.miniatura());

  // — BL-MJ-15: plano con cotas —
  const masa = () => calcularHoja(modelo.grafo, def).masa;
  let dibujo: HojaDibujoTecnico | null = null;
  function abrirDibujo(): void {
    abrirTrozo(trozoDibujo, (m) => {
      dibujo ??= new m.HojaDibujoTecnico({
        dibujar: (ocultas) => m.dibujarHoja(modelo.grafo, def, { ocultas, masa: masa() }),
        nombreArchivo: () => m.nombreArchivoSvg(modelo.vista.nombre),
        masa,
      });
      dibujo.abrir();
    });
  }
  // BL-VR-13: el botón «Plano con cotas» viene en el HTML del panel de Planos (`ui/interfaz.ts`, debajo de «Guardar»); aquí solo se conecta.
  ctx.raiz.querySelector('[data-prueba="abrir-dibujo"]')?.addEventListener('click', abrirDibujo);

  async function guardarPlano(nombre: string): Promise<void> {
    if (!almacen) return;
    modelo.renombrar(nombre);
    const previo = await almacen.porNombre(nombre);
    const plano = crearPlano(modelo.grafo, nombre, foto(), previo?.id, previo?.creado, ctx.kit?.armando);
    await almacen.guardar(plano);
    planoAbierto = plano.id;
    ui.mostrarPlanos(await almacen.listar());
    if (await almacen.listo()) ui.aviso(`Plano «${nombre}» guardado en este navegador. Exportar deja una copia en archivo.`);
    else ui.aviso(`Plano «${nombre}» guardado solo en esta pestaña: no se guarda al cerrar (el navegador no deja guardar). Exportar deja una copia en archivo.`, 'mal');
  }

  async function cargarPlano(id: string): Promise<void> {
    if (!almacen) return;
    const p = await almacen.cargar(id);
    if (!p) return ui.aviso('No encontré ese plano.', 'mal');
    soltarHoja();
    if (abrirGrafo(p.vehiculo, p.nombre, undefined, p.armando, p.id) && !p.miniatura) fotoQueFalta(p.id);
  }

  /**
   * BL-MJ-13: un plano sin foto (viejo, de rescate o importado y guardado antes de que hubiera foto) la gana al abrirse. Va después de la apertura
   * (el taller ya está dibujado con el vehículo nuevo) y sin esperarla: abrir no se demora. La lista de planos se refresca (abierta o no) para que la muestre.
   */
  function fotoQueFalta(id: string): void {
    if (!almacen) return;
    setTimeout(() => {
      void completarMiniatura(almacen, id, foto).then(async (puesta) => {
        if (puesta) ui.mostrarPlanos(await almacen.listar());
      });
    }, 0);
  }

  /** Sigue el kit que venía a medio armar. Si su referencia no sirve, lo armado queda como un vehículo normal y se dice. */
  function seguirKit(armando: PlanoGuardado['armando']): void {
    const r = leerArmandoDePlano({ armando }, (t) => !!def(t));
    if (!r || !ctx.kit) return;
    const abierto = r.ok ? ctx.kit.abrir(r.referencia, modelo.vista as typeof modelo.grafo) : r;
    if (!abierto.ok) ui.aviso(`El kit no se puede seguir (${abierto.motivo.replace(/\.$/, '')}): lo armado queda como un vehículo normal.`, 'mal');
  }

  /** Abre el vehículo, y el kit que se armaba sobre él si viene; true si se abrió. `ajeno`: viene de un archivo. */
  function abrirGrafo(datos: unknown, nombre: string, avisoBien: string | null = `Plano «${nombre}» cargado.`, armando?: PlanoGuardado['armando'], id?: string, ajeno = false): boolean {
    const r = leerGrafo(datos, (t) => !!def(t));
    // F24 (D-203): el «guardado» de un motor que viene en un archivo no es el de este navegador.
    if (r.ok && ajeno) r.grafo = sinOrigenDeMotores(r.grafo);
    if (!r.ok) {
      ui.aviso(`No se pudo abrir: ${r.motivo}.`, 'mal');
      return false;
    }
    // Criterio 4 de F6: la mecánica de un motor fuera de rango se recorta al abrir y se avisa (no queda guardada fuera de rango).
    const rec = recortarMecanicaDeGrafo(r.grafo, def);
    // F17: la mesa se cierra antes de cambiar de vehículo.
    ctx.kit?.cerrar();
    taller.soltarTodo();
    // `kit` se dice aunque no venga: si no, quedarían las etapas del vehículo de antes (`ModeloVehiculo.reemplazar`).
    modelo.reemplazar({ kit: undefined, ...rec.grafo } as typeof rec.grafo);
    taller.alCargarPlano(rec.recortes);
    if (rec.recortes.size) ui.aviso(`Motor con valores fuera de rango: ${[...rec.recortes.values()][0]} Ajustar → motor → Por dentro lo muestra.`, 'mal');
    escena.centrarOrbita(r.grafo, def);
    if (r.faltantes.length) ui.aviso(`${r.faltantes.length} pieza(s) faltante(s) en el catálogo: se ven como un hueco «?».`, 'mal');
    // BL-T12-ARREGLOS (pedido de BL-T12-CIERRE, criterio 11): una cinta con la velocidad mal armada se abre con la de su pieza, y se dice.
    // BL-VR-16 (pedido de BL-T13-CIERRE-B): también el daño mal armado que se quitó al leerlo (`motivoDanosDescartados`), igual que las cintas.
    for (const t of avisosDescartadosAlAbrir(r)) ui.aviso(t, 'mal');
    if (r.soloLectura) ui.aviso(`Abierto en solo lectura: ${r.motivo}.`, 'mal');
    else if (avisoBien !== null) ui.aviso(avisoBien);
    if (armando) seguirKit(armando);
    planoAbierto = id ?? null;
    vivos.alAbrir();
    return true;
  }

  async function exportarPlano(id: string): Promise<void> {
    const p = await almacen?.cargar(id);
    if (p) exportarArchivo(p);
  }

  // — BL-T15-ENLACE: compartir por enlace —
  let compartir: HojaCompartir | null = null;
  /** Abre la hoja con el enlace del plano guardado `id`; sin `id`, el del vehículo del taller. */
  async function compartirPlano(id?: string): Promise<void> {
    const guardado = id ? await almacen?.cargar(id) : undefined;
    if (id && !guardado) return ui.aviso('No encontré ese plano.', 'mal');
    const plano: PlanoGuardado = guardado ?? crearPlano(modelo.grafo, modelo.vista.nombre, null);
    abrirTrozo(trozoCompartir, (m) => {
      compartir ??= new m.HojaCompartir();
      void compartir.abrir({
        nombre: plano.nombre,
        etapas: etapasDe(plano.vehiculo.grafo).length,
        crear: () => crearEnlace({ ...plano.vehiculo.grafo, nombre: plano.nombre }, location.origin + location.pathname, (t) => !!def(t)),
        exportar: () => exportarArchivo(plano),
      });
    });
  }
  ctx.raiz.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-accion="enlace"]');
    if (b) void compartirPlano(b.dataset.id);
  });

  /**
   * Antes de abrir un enlace encima, lo de la última vez que aún no se eligió (autoguardado o rescate) se guarda en «Planos», sin pisar ninguno, y pasa por
   * el taller para que Deshacer también vuelva a ello. Si ya hay un plano igual con ese nombre, no se repite. Devuelve los nombres con que quedaron.
   */
  async function conservarAnteriores(vehiculos: Guardado[]): Promise<string[]> {
    const nombres: string[] = [];
    if (vehiculos.length) {
      ctx.kit?.cerrar();
      taller.soltarTodo();
    }
    for (const { vehiculo, armando } of vehiculos) {
      const r = leerGrafo(vehiculo, (t) => !!def(t));
      if (!r.ok) continue;
      modelo.reemplazar({ kit: undefined, ...r.grafo } as typeof r.grafo);
      const nombre = r.grafo.nombre || 'Vehículo sin nombre';
      try {
        const igual = await almacen?.porNombre(nombre);
        const esIgual = !!igual && aTexto(igual.vehiculo.grafo) === aTexto({ ...r.grafo, nombre });
        const plano = esIgual ? igual : almacen && (await guardarImportado(almacen, r.grafo, nombre)).plano;
        if (!plano) continue;
        if (armando) await almacen?.guardar({ ...plano, armando });
        nombres.push(plano.nombre);
      } catch {
        /* sin sitio donde guardar queda Deshacer */
      }
    }
    return nombres;
  }

  /** Abre el plano de un enlace. Un enlace roto avisa y deja el taller como está: false. */
  async function abrirEnlace(datos: string, anteriores: Guardado[]): Promise<boolean> {
    history.replaceState(history.state, '', direccionSinPlano(location.pathname, location.search));
    const r = await leerEnlace(datos, (t) => !!def(t));
    if (!r.ok) {
      ui.aviso(`No se pudo abrir el enlace: ${r.motivo}.`, 'mal');
      return false;
    }
    // Con la repetición abierta desde el taller, el vehículo cambiaba debajo y su aviso no se veía.
    ctx.repeticion?.cerrar();
    if (ctx.prueba) ctx.volverAlTaller();
    if (ctx.modoViaAbierto()) ctx.salirVia();
    ui.cerrarPlanos();
    const conservados = await conservarAnteriores(anteriores);
    // Con otro nombre si ya hay un plano que se llama igual: así «Guardar» no pisa el que estaba.
    const usados = new Set(((await almacen?.listar().catch(() => [])) ?? []).map((p) => p.nombre));
    const nombre = nombreLibre(r.lectura.grafo.nombre || 'Vehículo compartido', usados);
    abrirGrafo(serializarGrafo({ ...r.lectura.grafo, nombre }), nombre, `«${nombre}» abierto desde un enlace. Para quedártelo, guárdalo en Planos.`);
    if (r.lectura.mallasDescartadas?.length) ui.aviso(`${r.lectura.mallasDescartadas.length} pieza(s) traían una forma moldeada que no se puede leer: se abren con la de fábrica.`, 'mal');
    // F16: el enlace se abre ya limpio (`serializarGrafo`), así que lo que se quitó se dice desde su propia lectura.
    for (const t of [motivoRasgosDescartados(r.lectura), motivoDescartesF17(r.lectura), motivoDescartesF18(r.lectura), motivoDescartesF19(r.lectura), motivoDescartesF20(r.lectura), motivoDescartesF24(r.lectura)]) if (t) ui.aviso(t, 'mal');
    ctx.instrucciones?.ofrecerArmar();
    if (conservados.length) ui.aviso(`Lo que tenías de la última vez quedó en Planos como ${conservados.map((n) => `«${n}»`).join(' y ')}.`);
    return true;
  }

  /**
   * BL-MJ-15: importar abre el archivo y lo guarda en «Planos» al instante (sin foto: la gana enseguida, con el taller ya dibujado, como en BL-MJ-13).
   * Si ya hay uno con ese id o ese nombre, va como copia («… (2)») y el vehículo abierto toma ese nombre.
   */
  async function importar(f: File): Promise<void> {
    soltarHoja();
    const archivo = leerArchivoImportado(await f.text());
    const delGrafo = (archivo.vehiculo as { grafo?: { nombre?: unknown } } | null)?.grafo?.nombre;
    const nombre = archivo.nombre ?? (typeof delGrafo === 'string' && delGrafo ? delGrafo : f.name.replace(/\.blocky\.json$|\.json$/, ''));
    const abierto = abrirGrafo(archivo.vehiculo, nombre, undefined, archivo.armando, undefined, true);
    ui.cerrarPlanos();
    if (!abierto) return;
    // El nombre definitivo llega al guardarlo: la oferta de armarlo sale después.
    if (!almacen) return ctx.instrucciones?.ofrecerArmar();
    try {
      const { plano, copia } = await guardarImportado(almacen, modelo.grafo, nombre, archivo.id, null, ctx.kit?.armando ?? null);
      planoAbierto = plano.id;
      if (plano.nombre !== modelo.grafo.nombre) modelo.renombrar(plano.nombre);
      ui.aviso(copia ? `Guardado en Planos como «${plano.nombre}» (ya había uno igual).` : `Guardado en Planos como «${plano.nombre}».`);
      ui.mostrarPlanos(await almacen.listar());
      fotoQueFalta(plano.id);
    } catch {
      ui.aviso('Se abrió, pero no se pudo guardar en Planos. Guárdalo con «Guardar».', 'mal');
    }
    ctx.instrucciones?.ofrecerArmar();
  }

  async function borrarPlano(id: string): Promise<void> {
    if (!almacen) return;
    await almacen.borrar(id);
    ui.mostrarPlanos(await almacen.listar());
  }

  // — F18 (D-159): convertir en kit y cambiar las etapas —

  /** Pone el plano al día con las etapas de ahora, con la foto que tenía. false si ya no está. */
  async function guardarKit(id: string, grafo: GrafoVehiculo): Promise<boolean> {
    const p = await almacen?.cargar(id);
    if (!p) return false;
    await almacen!.guardar(crearPlano(grafo, p.nombre, p.miniatura, p.id, p.creado));
    return true;
  }
  /** Las etapas de un plano: las que tiene o, si todavía no es un kit, las que propone el juego. Lo que había en el taller vuelve con Deshacer. */
  async function verEtapas(id: string): Promise<void> {
    const p = await almacen?.cargar(id);
    if (!p) return ui.aviso('No encontré ese plano.', 'mal');
    const leido = leerGrafo(structuredClone(p.vehiculo), (t) => !!def(t));
    const kit = leido.ok ? convertirEnKit({ ...leido.grafo, nombre: p.nombre }, def) : leido;
    if (!kit.ok) return ui.aviso(`No se puede convertir en kit: ${kit.motivo}`, 'mal');
    const eraKit = leido.ok && etapasDe(leido.grafo).length > 0;
    soltarHoja();
    // Con lo que haya que avisar al abrirlo (piezas que ya no están…), pero sin «cargado»: lo que se ve son sus etapas.
    if (!abrirGrafo({ ...p.vehiculo, grafo: kit.grafo }, p.nombre, null)) return;
    ui.cerrarPlanos();
    if (!eraKit || !p.miniatura) await almacen!.guardar(crearPlano(modelo.grafo, p.nombre, p.miniatura ?? foto(), p.id, p.creado));
    ctx.instrucciones?.abrir({ plano: p.id });
  }
  /** El kit de un conjunto del vehículo va en un plano nuevo; al salir se vuelve al vehículo. */
  function convertirConjunto(conjunto: string): ResultadoAccion {
    const entero = modelo.vista as GrafoVehiculo;
    const suyo = entero.conjuntos?.find((c) => c.id === conjunto)?.nombre ?? 'Conjunto';
    const r = kitDeConjunto(modelo.grafo, def, conjunto, suyo);
    if (!r.ok) return r;
    void (async () => {
      const usados = new Set(((await almacen?.listar().catch(() => [])) ?? []).map((p) => p.nombre));
      const nombre = nombreLibre(suyo, usados);
      ctx.kit?.cerrar();
      taller.soltarTodo();
      modelo.reemplazar({ ...r.grafo, nombre });
      escena.centrarOrbita(modelo.grafo, def);
      const plano = almacen && crearPlano(modelo.grafo, nombre, foto());
      const bien = plano && (await almacen.guardar(plano).then(() => true, () => false));
      if (!bien) ui.aviso('No pude guardar el kit en Planos: se queda en el taller.', 'mal');
      ctx.instrucciones?.abrir({ plano: bien ? plano.id : null, ...(bien ? { volverA: entero } : {}) });
    })();
    return { ok: true };
  }
  ctx.instrucciones?.fijarPlanos({ guardar: guardarKit, compartir: (id) => void compartirPlano(id ?? undefined), convertirConjunto });
  ctx.raiz.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('.bl-planos [data-accion="convertirEnKit"], [data-kit-etapas]');
    if (b) void verEtapas(b.dataset.id!);
  });

  // — F18: los kits en la lista de Planos —
  const listaPlanos = ctx.raiz.querySelector<HTMLElement>('.bl-planos__lista');
  /** Marca cada tarjeta que trae un kit: «Kit», con «Armar por etapas», o «Kit a medias», con cuántas piezas lleva y «Seguir armando». */
  async function marcarKits(): Promise<void> {
    for (const p of (await almacen?.conKit().catch(() => [])) ?? []) {
      const cargar = listaPlanos?.querySelector<HTMLElement>(`[data-accion="cargar"][data-id="${CSS.escape(p.id)}"]`);
      const tarjeta = cargar?.closest<HTMLElement>('.bl-plano');
      const vehiculo = leerGrafo(structuredClone(p.vehiculo), (t) => !!def(t));
      const armando = leerArmandoDePlano(p, (t) => !!def(t));
      if (!cargar || !tarjeta || tarjeta.dataset.kit || !vehiculo.ok) continue;
      const k = resumenDeKit(vehiculo.grafo, armando?.ok ? armando.referencia : null, def);
      if (!k) continue;
      tarjeta.dataset.kit = k.clase;
      const marca = document.createElement('span');
      marca.className = 'bl-plano-kit';
      marca.textContent = k.clase === 'medias' ? `Kit a medias · ${k.hechas} de ${k.total} piezas` : `Kit · ${k.piezas} piezas · ${k.etapas} ${k.etapas === 1 ? 'etapa' : 'etapas'}`;
      tarjeta.querySelector('.bl-plano__datos')?.append(marca);
      if (k.clase === 'medias') {
        cargar.textContent = 'Seguir armando';
        cargar.setAttribute('aria-label', `Seguir armando ${p.nombre}`);
        continue;
      }
      const armar = document.createElement('button');
      armar.type = 'button';
      armar.className = 'bl-boton';
      armar.dataset.kitPlano = p.id;
      armar.textContent = 'Armar por etapas';
      armar.setAttribute('aria-label', `Armar por etapas ${p.nombre}`);
      armar.addEventListener('click', () => {
        const r = ctx.kit?.abrir(vehiculo.grafo);
        if (r && !r.ok) return ui.aviso(`El kit no se puede armar: ${r.motivo}.`, 'mal');
        soltarHoja();
        ui.cerrarPlanos();
        ui.aviso(`Kit «${p.nombre}» abierto. Lo que había en el taller vuelve con Deshacer.`);
      });
      const ver = document.createElement('button');
      ver.type = 'button';
      ver.className = 'bl-boton';
      ver.dataset.kitEtapas = '';
      ver.dataset.id = p.id;
      ver.textContent = 'Etapas';
      ver.title = 'Ver sus etapas y cambiarlas';
      ver.setAttribute('aria-label', `Ver las etapas de ${p.nombre}`);
      cargar.after(armar, ver);
    }
  }
  if (listaPlanos) new MutationObserver(() => void marcarKits()).observe(listaPlanos, { childList: true });

  // — BL-MJ-2: autoguardado y hoja de recuperar —
  const inicio = modelo.grafo;
  const auto = new AlmacenAutoguardado();
  const guardador = new Autoguardador(auto, () => modelo.grafo, {
    armando: () => ctx.kit?.armando ?? null,
    alFallar: () => ui.aviso('No se pudo guardar solo lo que armaste (almacenamiento del navegador). Guarda un plano o expórtalo.', 'mal'),
  });
  // Hasta saber si hay algo que ofrecer, no se escribe: así un cambio temprano no pisa lo de la última vez.
  guardador.pausar();
  modelo.alCambiar(() => guardador.cambio());
  modelo.alCambiarEtapas(() => guardador.cambio());
  ctx.kit?.alCambiar(() => guardador.cambio());
  let hoja: HojaRecuperar | null = null;
  /** Lo que ofrece la hoja mientras está abierta: si llega un enlace antes de elegir, se conserva. */
  let ofrecidos: Guardado[] = [];
  /** El jugador abrió otro plano antes de responder: la hoja se va y el autoguardado sigue con lo que abrió. */
  function soltarHoja(): void {
    if (!hoja?.abierta) return;
    hoja.cerrar();
    hoja = null;
    borrarCopiaRescate();
    guardador.reanudar();
  }
  // Al ocultar o cerrar la pestaña, se escribe ya lo pendiente (sin esperar los 2 s).
  const escribirYa = () => void guardador.ya();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') escribirYa();
  });
  window.addEventListener('pagehide', escribirYa);
  // Una dirección que pide un vehículo (`?ejemplo=…`) manda: no se ofrece lo de la última vez.
  const pideVehiculo = new URLSearchParams(location.search).has('ejemplo');
  // BL-T15-ENLACE: el plano que trae la dirección (`#plano=…`) manda sobre todo, pero no se pierde lo de la última vez (`conservarAnteriores`).
  const enlace = planoDelFragmento(location.hash);
  // Un enlace pegado en una pestaña que ya tiene el juego abierto no recarga la página: llega por aquí.
  window.addEventListener('hashchange', () => {
    const datos = planoDelFragmento(location.hash);
    if (datos === null) return;
    const pendientes = hoja?.abierta ? ofrecidos : [];
    void abrirEnlace(datos, pendientes).then((bien) => bien && soltarHoja());
  });
  void (async () => {
    const persistente = await auto.listo();
    if (!persistente) ui.aviso(AVISO_SIN_GUARDAR, 'mal');
    const guardado = pideVehiculo && enlace === null ? undefined : await auto.leer().catch(() => undefined);
    // La copia de rescate se mira solo si nadie pidió un vehículo por la dirección; rota o sin nada nuevo que ofrecer, se borra.
    const rescateLeido = pideVehiculo && enlace === null ? null : leerRescate(leerCopiaRescate());
    const rescate = hayQueOfrecerRescate(rescateLeido, guardado, inicio) ? rescateLeido : null;
    if (!rescate && rescateLeido) borrarCopiaRescate();
    const seguir = hayQueOfrecer(guardado, inicio);
    const vuelve = seVuelve(sesionDelNavegador());
    ofrecidos = [...(seguir && guardado ? [guardado] : []), ...(rescate ? [rescate] : [])];
    if (enlace !== null && (await abrirEnlace(enlace, ofrecidos))) {
      // Sin dónde guardar de verdad, la copia de rescate se queda para la próxima vez.
      if (await almacen?.listo()) borrarCopiaRescate();
      guardador.reanudar();
      return;
    }
    if (!seguir && !rescate && !vuelve) {
      guardador.reanudar();
      return;
    }
    // F24 (M7, M16): se vuelve del taller de motores. El carro se abre como estaba, sin preguntar, y toma el motor que venga.
    if (vuelve) {
      if (guardado && seguir) abrirGrafo(guardado.vehiculo, guardado.vehiculo.grafo.nombre, null, guardado.armando);
      guardador.reanudar();
      return recibirMotor(ctx);
    }
    const nombre = guardado?.vehiculo.grafo.nombre;
    const nombreRescate = rescate?.vehiculo.grafo.nombre;
    hoja = new HojaRecuperar(
      ctx.raiz,
      {
        piezas: guardado?.piezas ?? 0,
        guardado: guardado?.guardado ?? '',
        nombre: nombre || undefined,
        seguir,
        rescate: rescate ? { piezas: rescate.piezas, guardado: rescate.guardado, nombre: nombreRescate || undefined } : undefined,
      },
      (e) => {
        hoja = null;
        // Usada o descartada, la copia de rescate se borra.
        borrarCopiaRescate();
        if (e === 'rescate' && rescate) abrirGrafo(rescate.vehiculo, nombreRescate ?? '', 'Recuperamos el vehículo de antes del fallo.', rescate.armando);
        else if (e === 'seguir' && guardado) abrirGrafo(guardado.vehiculo, nombre ?? '', 'Seguimos con lo de la última vez.', guardado.armando);
        else void auto.descartar().catch(() => undefined);
        guardador.reanudar();
      },
    );
  })();

  /** BL-VR-10 (pedido de BL-MJ-2): el autoguardado para las e2e (`window.__blocky.autoguardado`, `depuracion.ts`): la ranura y escribir ya. */
  ctx.autoguardado = { leer: () => auto.leer(), ya: () => guardador.ya(), enPausa: () => guardador.enPausa };

  ctx.abrirPlanos = abrirPlanos;
  ctx.guardarPlano = guardarPlano;
  ctx.cargarPlano = cargarPlano;
  ctx.exportarPlano = exportarPlano;
  ctx.importar = importar;
  ctx.borrarPlano = borrarPlano;
}

/**
 * BL-VR-16: los avisos de lo que `leerGrafo` quitó por venir mal armado, en el orden en que salen al abrir un plano: la velocidad de las cintas (F12) y el daño
 * (F13, `motivoDanosDescartados`); y los dibujos que ya no eran los de su pieza (F16, `motivoRasgosDescartados`), los conjuntos y medidas de las piezas chicas (F17, `motivoDescartesF17`), y el kit o los nombres de etapa que no valían (F18, `motivoDescartesF18`), y los giros, ajustes o interruptores de la transmisión (F19, `motivoDescartesF19`), las relaciones, el aspecto y los pasos (F20, F22 y F23, `motivoDescartesF20`), y los motores propios (F24, `motivoDescartesF24`). Vacío si no se quitó nada. Pura.
 */
export function avisosDescartadosAlAbrir(r: ResultadoLectura): string[] {
  return [motivoCintasDescartadas(r), motivoDanosDescartados(r), motivoRasgosDescartados(r), motivoDescartesF17(r), motivoDescartesF18(r), motivoDescartesF19(r), motivoDescartesF20(r), motivoDescartesF24(r)].filter((t) => t !== '');
}
