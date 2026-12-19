// Nodo `interfaz-informacion` (F14, D-127): el editor de lógica y su monitor van en su propio trozo. Aquí vive el único `import()` de los dos (una sola
// promesa; si falla, la siguiente llamada reintenta) y los dos sustitutos livianos que el taller y la interfaz crean al arrancar: `EditorLogicaPerezoso`
// y `MonitorLogicaPerezoso`. Este archivo no importa `editor-logica.ts` ni `monitor-logica.ts` de forma estática (lo comprueba `tests/unit/f14/logica-imports.test.ts`).
//
// Al abrir «Lógica» sin el trozo, el panel sale enseguida con «Cargando la lógica…»; si la red falla, «No se pudo abrir la lógica. Revisa la conexión y
// vuelve a intentarlo.», con «Reintentar» y «◀ Taller»: nunca una hoja vacía. Todo con teclado (Esc y la tecla de Lógica lo cierran) y con toque.
// La hoja de estilos del editor se queda en el trozo inicial: sus clases compartidas (`bl-segmento`, `bl-chip`, `bl-actuador__*`, el botón «Lógica»)
// las usan también el panel del motor, el convoy y el modo Escenario.
import type { Uid } from '../../contratos/comunes';
import type { EstadoLogica } from '../../contratos/logica';
import type { GrafoVehiculo } from '../../contratos/vehiculo';
import { piezasCitables } from '../../editor/logica/contexto';
import type { BuscarDef } from '../../vehiculo/geometria';
import type { ModeloVehiculo } from '../../vehiculo/modelo';
import { escapar } from '../cifras';
import { contextoLogica } from './contexto-logica';
import type { EditorLogica, GanchosEditorLogica } from './editor-logica';
import { EVENTO_LOGICA_ALTERNAR, EVENTO_LOGICA_ESTADO, type DetalleLogicaEstado } from './eventos';
import type { MonitorLogica } from './monitor-logica';
import './logica.css';

/** Los textos de `D-127` (nodo `estilo-visual`): se nombran aquí y los leen las pruebas. */
export const TEXTO_CARGANDO_LOGICA = 'Cargando la lógica…';
export const TEXTO_FALLO_LOGICA = 'No se pudo abrir la lógica. Revisa la conexión y vuelve a intentarlo.';

export interface TrozoLogica {
  EditorLogica: typeof EditorLogica;
  MonitorLogica: typeof MonitorLogica;
}

let promesa: Promise<TrozoLogica> | null = null;
let cargado: TrozoLogica | null = null;

/** Carga el trozo del editor y del monitor. Una sola promesa a la vez; si falla, se olvida y la próxima llamada vuelve a pedirlo. */
export function cargarEditorLogica(): Promise<TrozoLogica> {
  if (cargado) return Promise.resolve(cargado);
  if (!promesa) {
    promesa = Promise.all([import('./editor-logica'), import('./monitor-logica')]).then(
      ([e, m]) => (cargado = { EditorLogica: e.EditorLogica, MonitorLogica: m.MonitorLogica }),
      (err: unknown) => {
        promesa = null;
        throw err;
      },
    );
  }
  return promesa;
}

/** El trozo, si ya llegó (sin pedirlo). */
export function logicaSiEsta(): TrozoLogica | null {
  return cargado;
}

/**
 * Lo que el taller usa del editor de lógica, sin cargarlo: abrir y cerrar (evento `EVENTO_LOGICA_ALTERNAR`), `estaAbierto`, `cerrar`, `alCargarPlano`
 * y `reglaConPieza`. El editor real se crea la primera vez que se abre; desde ahí atiende él el evento y este solo le pasa las llamadas.
 */
export class EditorLogicaPerezoso {
  private real: EditorLogica | null = null;
  private placa: HTMLElement | null = null;
  /** Lo que se hará con el editor cuando llegue (abrir, o abrir con una regla nueva), o null si se cerró mientras cargaba. */
  private pendiente: ((ed: EditorLogica) => void) | null = null;
  private fallo = false;

  constructor(
    private readonly raiz: HTMLElement,
    private readonly modelo: ModeloVehiculo,
    private readonly def: BuscarDef,
    private readonly ganchos: GanchosEditorLogica,
  ) {
    // Antes de que exista el real; después, el real oye el mismo evento y este se aparta.
    document.addEventListener(EVENTO_LOGICA_ALTERNAR, () => {
      if (this.real) return;
      if (this.placa) this.cerrar();
      else this.pedir((ed) => ed.abrir());
    });
  }

  /** El editor real, si ya se creó (para las pruebas). */
  get editor(): EditorLogica | null {
    return this.real;
  }

  get estaAbierto(): boolean {
    return this.real ? this.real.estaAbierto : this.placa !== null;
  }

  cerrar(): void {
    if (this.real) return this.real.cerrar();
    if (!this.placa) return;
    this.pendiente = null;
    this.placa.remove();
    this.placa = null;
    delete this.raiz.dataset.logica;
    this.avisar(false);
  }

  alCargarPlano(): void {
    // Sin el editor real no hay nada a medio editar del plano anterior.
    this.real?.alCargarPlano();
  }

  /** «＋ Regla con esta pieza»: false (sin abrir) si la pieza no recibe órdenes, como el editor real. */
  reglaConPieza(uid: Uid): boolean {
    if (this.real) return this.real.reglaConPieza(uid);
    if (!piezasCitables(this.modelo.vista as GrafoVehiculo, this.def).some((p) => p.uid === uid)) return false;
    this.pedir((ed) => {
      if (!ed.reglaConPieza(uid)) ed.abrir();
    });
    return true;
  }

  /** Abre el panel con «Cargando la lógica…» y pide el trozo; al llegar crea el editor y hace `accion`. */
  private pedir(accion: (ed: EditorLogica) => void): void {
    const ya = logicaSiEsta();
    if (ya) return accion(this.crear(ya));
    this.pendiente = accion;
    this.fallo = false;
    this.mostrarPlaca();
    cargarEditorLogica().then(
      (t) => {
        const hacer = this.pendiente;
        this.pendiente = null;
        if (!hacer) return; // Se cerró mientras cargaba: el trozo queda listo para la próxima vez.
        this.quitarPlaca();
        hacer(this.crear(t));
      },
      () => {
        if (!this.pendiente || !this.placa) return;
        this.fallo = true;
        this.pintarPlaca();
        this.placa.querySelector<HTMLElement>('[data-a="reintentar"]')?.focus({ preventScroll: true });
      },
    );
  }

  private crear(t: TrozoLogica): EditorLogica {
    if (!this.real) this.real = new t.EditorLogica(this.raiz, this.modelo, this.def, this.ganchos);
    return this.real;
  }

  private mostrarPlaca(): void {
    if (!this.placa) {
      this.ganchos.alAbrir();
      this.placa = document.createElement('section');
      this.placa.className = 'bl-logica bl-logica--carga';
      this.placa.dataset.prueba = 'logica-carga';
      this.placa.setAttribute('aria-label', 'Editor de lógica');
      this.placa.addEventListener('click', (e) => {
        const a = (e.target as HTMLElement).closest<HTMLElement>('[data-a]')?.dataset.a;
        if (a === 'cerrar') this.cerrar();
        else if (a === 'reintentar' && this.pendiente) this.pedir(this.pendiente);
      });
      this.raiz.append(this.placa);
      this.raiz.dataset.logica = 'abierta';
      this.avisar(true);
    }
    this.pintarPlaca();
  }

  private pintarPlaca(): void {
    if (!this.placa) return;
    this.placa.dataset.estado = this.fallo ? 'fallo' : 'cargando';
    const cuerpo = this.fallo
      ? `<p class="bl-logica__carga-texto bl-logica__carga-texto--fallo" role="alert" data-prueba="logica-carga-texto">${escapar(TEXTO_FALLO_LOGICA)}</p>
         <button type="button" class="bl-boton bl-boton--primario" data-a="reintentar" data-prueba="logica-reintentar">Reintentar</button>`
      : `<p class="bl-logica__carga-texto" role="status" aria-live="polite" data-prueba="logica-carga-texto">${escapar(TEXTO_CARGANDO_LOGICA)}</p>`;
    this.placa.setAttribute('aria-busy', String(!this.fallo));
    this.placa.innerHTML = `<header class="bl-logica__cab">
        <button type="button" class="bl-boton bl-logica__volver" data-a="cerrar" data-prueba="logica-cerrar" title="Volver al taller">◀ Taller</button>
        <h2 class="bl-logica__titulo">Lógica</h2>
      </header>
      <div class="bl-logica__cuerpo bl-logica__carga">${cuerpo}</div>`;
  }

  private quitarPlaca(): void {
    this.placa?.remove();
    this.placa = null;
    delete this.raiz.dataset.logica;
  }

  private avisar(abierto: boolean): void {
    document.dispatchEvent(new CustomEvent<DetalleLogicaEstado>(EVENTO_LOGICA_ESTADO, { detail: { abierto, conProblemas: false } }));
  }
}

/**
 * Lo que la interfaz usa del monitor de la prueba (`reiniciar` y `mostrar`), sin cargarlo. Sin reglas el monitor no se ve, así que el trozo se pide solo
 * al entrar a una prueba con reglas (o al abrir Lógica). Hasta que llega, guarda el último estado y se lo da al monitor real al crearlo.
 * El monitor real se pone en el HUD donde estaba el sustituto (un comentario marca el lugar: el orden del HUD no cambia).
 */
export class MonitorLogicaPerezoso {
  private real: MonitorLogica | null = null;
  private ultimo: EstadoLogica | null = null;
  private pidiendo = false;
  private readonly lugar: Comment;

  constructor(private readonly hud: HTMLElement) {
    this.lugar = document.createComment('monitor de la lógica');
    hud.append(this.lugar);
  }

  /** El monitor real, si ya se creó (para las pruebas). */
  get monitor(): MonitorLogica | null {
    return this.real;
  }

  /** Cada prueba empieza plegada. `enPrueba`: si se entra a una prueba (con reglas, el trozo se pide ya); en el taller no se pide. */
  reiniciar(enPrueba = false): void {
    this.ultimo = null;
    if (this.real) return this.real.reiniciar();
    if (enPrueba) this.pedirSiHayReglas();
  }

  /** El estado del último paso del intérprete; el primero que no es `null` pide el trozo si aún no está. */
  mostrar(estado: EstadoLogica | null): void {
    this.ultimo = estado;
    if (this.real) return this.real.mostrar(estado);
    if (estado !== null) this.pedirSiHayReglas();
  }

  private pedirSiHayReglas(): void {
    const ya = logicaSiEsta();
    if (ya) return this.crear(ya);
    if (this.pidiendo || !(contextoLogica()?.logica?.bloques.length ?? 0)) return;
    this.pidiendo = true;
    cargarEditorLogica().then(
      (t) => this.crear(t),
      () => {
        // Sin red y sin caché: la prueba sigue sin monitor; se vuelve a pedir en el próximo paso con reglas.
        this.pidiendo = false;
      },
    );
  }

  private crear(t: TrozoLogica): void {
    if (this.real) return;
    this.real = new t.MonitorLogica(this.hud, this.lugar);
    this.real.mostrar(this.ultimo);
  }
}

