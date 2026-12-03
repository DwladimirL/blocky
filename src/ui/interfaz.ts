// Nodo `interfaz-informacion` (D-3, D-20): paneles HTML sobre el lienzo 3D. Panel fijo de stats, vista previa
// del cambio en verde o rojo, HUD de manejo, avisos y la pantalla de planos. Se adapta a teléfono, tablet y laptop.
import type { DefinicionPieza } from '../contratos/catalogo';
import type { ResumenPlano } from '../contratos/planos';
import type { Cifra, HojaStats } from '../contratos/stats';
import type { Herramienta, VistaPrevia } from '../editor/taller';
import { htmlCifra } from './cifras';
import { clavesDelPanel } from './claves-panel';
import { vigilarEspacioVista } from './espacio-vista';
import { EVENTO_CAMARA_ACTIVA, EVENTO_RESALTAR_PIEZAS, type DetalleCamaraActiva, type DetalleResaltar } from '../vehiculo/mecanismos';
import { MedidorFps } from '../rendimiento/medidor';
import { hayDatosMecanismos } from './hud-mecanismos';
import { htmlHudVuelo, sinCifrasMuertas, sinRepetirVuelo, type DatosVuelo } from './hud-vuelo';
import { htmlVistaPrevia } from './vista-previa';
import './estilos.css';


export interface AccionesInterfaz {
  elegir(h: Herramienta): void;
  probar(): void;
  volver(): void;
  reiniciar(): void;
  deshacer(): void;
  rehacer(): void;
  confirmarVistaPrevia(): void;
  cancelarVistaPrevia(): void;
  abrirPlanos(): void;
  guardarPlano(nombre: string): void;
  cargarPlano(id: string): void;
  exportarPlano(id: string): void;
  importarArchivo(archivo: File): void;
  borrarPlano(id: string): void;
}

/** El ícono de cada categoría de la paleta. El tanque y la transmisión (ejes y cajas) llevan su ícono en forma de texto (`\uFE0E`): sin ella algunos sistemas lo pintan como emoji de color. */
export const ICONOS: Record<string, string> = { estructura: '▣', rueda: '◎', motor: '⚙', bateria: '▮', tanque: '⛽\uFE0E', 'motor-cilindros': '⛭', transmision: '⛓\uFE0E', mecanismo: '⇅', camara: '◉' };

function el<T extends HTMLElement>(raiz: ParentNode, sel: string): T {
  const e = raiz.querySelector<T>(sel);
  if (!e) throw new Error(`falta ${sel}`);
  return e;
}

export class Interfaz {
  private barraModo: HTMLElement;
  private botonProbar: HTMLButtonElement;
  private paleta: HTMLElement;
  private stats: HTMLElement;
  private cuerpoStats: HTMLElement;
  private vista: HTMLElement;
  private hud: HTMLElement;
  private avisos: HTMLElement;
  private modal: HTMLElement;
  private listaPlanos: HTMLElement;
  private nombrePlano: HTMLInputElement;
  private borrando: string | null = null;
  private vuelo: HTMLElement;
  /** true si el HUD de vuelo completo está a la vista (con propulsor): entonces el de manejo no repite altitud ni energía. */
  private vueloCompleto = false;
  private firmaResaltadas = '';

  constructor(
    readonly raiz: HTMLElement,
    piezas: DefinicionPieza[],
    private readonly acciones: AccionesInterfaz,
  ) {
    raiz.insertAdjacentHTML(
      'beforeend',
      `
      <header class="bl-barra">
        <span class="bl-marca">Blocky</span>
        <span class="bl-modo" data-prueba="modo">Taller</span>
        <span class="bl-fps" data-prueba="fps" title="Cuadros por segundo. Sube en un equipo más rápido o con menos piezas; baja con más piezas y efectos.">— <span class="bl-fps__unidad">FPS</span></span>
        <span class="bl-separador"></span>
        <button type="button" class="bl-boton" data-accion="planos" data-prueba="planos">Planos</button>
        <button type="button" class="bl-boton bl-boton--primario" data-accion="probar" data-prueba="probar">Probar ▶</button>
      </header>
      <nav class="bl-paleta" aria-label="Piezas y herramientas">
        ${piezas
          .map(
            (p) =>
              `<button type="button" class="bl-herramienta" data-pieza="${p.id}" data-prueba="pieza-${p.id}" title="${p.descripcion}"><span aria-hidden="true">${ICONOS[p.categoria] ?? '◆'}</span>${p.nombre}</button>`,
          )
          .join('')}
        <button type="button" class="bl-herramienta" data-herramienta="cable" data-prueba="herramienta-cable" title="Toca una batería y luego un consumidor"><span aria-hidden="true">〰</span>Cable</button>
        <button type="button" class="bl-herramienta" data-herramienta="quitar" data-prueba="herramienta-quitar" title="Toca una pieza para quitarla (Supr)"><span aria-hidden="true">✕</span>Quitar</button>
        <button type="button" class="bl-herramienta" data-herramienta="forma" data-prueba="herramienta-forma" title="Elige una pieza para ajustar su escala, ahusado y densidad, o girarla de 15° en 15°"><span aria-hidden="true">◪</span>Forma</button>
        <button type="button" class="bl-herramienta" data-herramienta="esculpir" data-prueba="herramienta-esculpir" title="Elige un bloque y dale forma: mueve y suma puntos de control, o ábrele huecos de caja o cilindro"><span aria-hidden="true">◈</span>Esculpir</button>
        <button type="button" class="bl-herramienta" data-herramienta="ajustar" data-prueba="herramienta-ajustar" title="Elige un motor de cilindros para armar sus cilindros, o una pieza para ver y elegir su material (madera, aluminio, acero o fibra)"><span aria-hidden="true">⚒</span>Ajustar</button>
        <button type="button" class="bl-herramienta" data-herramienta="soldar" data-prueba="herramienta-soldar" title="Elige varias piezas unidas y fúndelas en una sola"><span aria-hidden="true">⌁</span>Soldar</button>
        <span class="bl-paleta__sep"></span>
        <button type="button" class="bl-herramienta" data-accion="deshacer" data-prueba="deshacer" title="Deshacer (Ctrl+Z)"><span aria-hidden="true">↶</span>Deshacer</button>
        <button type="button" class="bl-herramienta" data-accion="rehacer" data-prueba="rehacer" title="Rehacer (Ctrl+Y)"><span aria-hidden="true">↷</span>Rehacer</button>
      </nav>
      <aside class="bl-stats" data-prueba="panel-stats" aria-label="Stats del vehículo">
        <button type="button" class="bl-stats__titulo" aria-expanded="true">Stats del vehículo <span class="bl-stats__flecha">▾</span></button>
        <div class="bl-stats__cuerpo"></div>
      </aside>
      <section class="bl-vista" data-prueba="vista-previa" hidden aria-live="polite"></section>
      <section class="bl-hud" data-prueba="hud" hidden>
        <div class="bl-hud__fila">
          <div class="bl-hud__cifras"></div>
          <button type="button" class="bl-boton bl-hud__boton" data-accion="reiniciar" data-prueba="reiniciar" title="Volver al punto de inicio (R)" aria-label="Volver al punto de inicio">⟲</button>
          <button type="button" class="bl-boton bl-hud__boton" data-accion="volver" data-prueba="volver" title="Volver al taller">◀ Taller</button>
        </div>
        <p class="bl-camara-activa" data-prueba="camara-activa" hidden aria-live="polite"></p>
        <div class="bl-vuelo" data-prueba="hud-vuelo" hidden aria-label="Vuelo"></div>
      </section>
      <div class="bl-avisos" aria-live="polite"></div>
      <div class="bl-modal" data-prueba="modal-planos" hidden>
        <div class="bl-modal__caja" role="dialog" aria-label="Planos">
          <header class="bl-modal__cabeza"><h2>Planos</h2><button type="button" class="bl-boton" data-accion="cerrar-planos" aria-label="Cerrar">✕</button></header>
          <form class="bl-planos__guardar">
            <label>Nombre <input type="text" name="nombre" maxlength="40" data-prueba="nombre-plano" /></label>
            <button type="submit" class="bl-boton bl-boton--primario" data-prueba="guardar-plano">Guardar</button>
          </form>
          <p class="bl-planos__nota">Se guardan en este navegador. El navegador puede borrarlos: <strong>Exportar</strong> deja una copia en un archivo.</p>
          <ul class="bl-planos__lista" data-prueba="lista-planos"></ul>
          <label class="bl-boton bl-planos__importar">Importar archivo… <input type="file" accept=".json,application/json" hidden /></label>
        </div>
      </div>`,
    );
    this.barraModo = el(raiz, '.bl-modo');
    this.botonProbar = el(raiz, '[data-accion="probar"]');
    this.paleta = el(raiz, '.bl-paleta');
    this.stats = el(raiz, '.bl-stats');
    this.cuerpoStats = el(raiz, '.bl-stats__cuerpo');
    this.vista = el(raiz, '.bl-vista');
    this.hud = el(raiz, '.bl-hud');
    this.vuelo = el(raiz, '.bl-vuelo');
    this.avisos = el(raiz, '.bl-avisos');
    this.modal = el(raiz, '.bl-modal');
    this.listaPlanos = el(raiz, '.bl-planos__lista');
    this.nombrePlano = el(raiz, '[name="nombre"]');

    vigilarEspacioVista(raiz, this.vista);
    this.iniciarFps();
    // La cámara activa (D-42): el dibujo avisa con un evento del documento cuando cambia de cámara.
    const rotulo = el<HTMLElement>(raiz, '.bl-camara-activa');
    document.addEventListener(EVENTO_CAMARA_ACTIVA, (e) => {
      const d = (e as CustomEvent<DetalleCamaraActiva>).detail;
      rotulo.hidden = d.texto === null;
      rotulo.textContent = d.texto ?? '';
      rotulo.dataset.indice = String(d.indice);
    });

    // En pantallas chicas, el panel de stats empieza plegado para no tapar el vehículo.
    if (window.matchMedia('(max-width: 640px)').matches) this.plegarStats(true);

    raiz.addEventListener('click', (e) => this.alClic(e));
    el<HTMLButtonElement>(raiz, '.bl-stats__titulo').addEventListener('click', () => this.plegarStats(!this.stats.classList.contains('bl-stats--plegado')));
    el<HTMLFormElement>(raiz, '.bl-planos__guardar').addEventListener('submit', (e) => {
      e.preventDefault();
      this.acciones.guardarPlano(this.nombrePlano.value.trim() || 'Vehículo sin nombre');
    });
    el<HTMLInputElement>(raiz, '.bl-planos__importar input').addEventListener('change', (e) => {
      const f = (e.target as HTMLInputElement).files?.[0];
      if (f) this.acciones.importarArchivo(f);
      (e.target as HTMLInputElement).value = '';
    });
  }

  private plegarStats(plegar: boolean): void {
    this.stats.classList.toggle('bl-stats--plegado', plegar);
    el(this.stats, '.bl-stats__titulo').setAttribute('aria-expanded', String(!plegar));
  }

  private alClic(e: Event): void {
    const t = (e.target as HTMLElement).closest<HTMLElement>('button, [data-accion]');
    if (!t) return;
    const pieza = t.dataset.pieza;
    const herr = t.dataset.herramienta;
    if (pieza) return this.alternar({ tipo: 'pieza', id: pieza }, t);
    if (herr === 'cable' || herr === 'quitar' || herr === 'forma' || herr === 'esculpir' || herr === 'soldar' || herr === 'ajustar') return this.alternar({ tipo: herr }, t);
    switch (t.dataset.accion) {
      case 'probar':
        return this.acciones.probar();
      case 'volver':
        return this.acciones.volver();
      case 'reiniciar':
        return this.acciones.reiniciar();
      case 'deshacer':
        return this.acciones.deshacer();
      case 'rehacer':
        return this.acciones.rehacer();
      case 'confirmar':
        return this.acciones.confirmarVistaPrevia();
      case 'cancelar':
        return this.acciones.cancelarVistaPrevia();
      case 'planos':
        return this.acciones.abrirPlanos();
      case 'cerrar-planos':
        this.modal.hidden = true;
        return;
      case 'cargar':
        this.modal.hidden = true;
        return this.acciones.cargarPlano(t.dataset.id!);
      case 'exportar':
        return this.acciones.exportarPlano(t.dataset.id!);
      case 'borrar': {
        const id = t.dataset.id!;
        if (this.borrando !== id) {
          this.borrando = id;
          t.textContent = '¿Seguro?';
          return;
        }
        this.borrando = null;
        return this.acciones.borrarPlano(id);
      }
      default:
        return;
    }
  }

  private alternar(h: NonNullable<Herramienta>, boton: HTMLElement): void {
    const activa = boton.classList.contains('bl-herramienta--activa');
    this.acciones.elegir(activa ? null : h);
  }

  marcarHerramienta(h: Herramienta): void {
    for (const b of this.paleta.querySelectorAll<HTMLElement>('.bl-herramienta')) {
      const activa = h !== null && ((h.tipo === 'pieza' && b.dataset.pieza === h.id) || (h.tipo !== 'pieza' && b.dataset.herramienta === h.tipo));
      b.classList.toggle('bl-herramienta--activa', activa);
      b.setAttribute('aria-pressed', String(activa));
    }
  }

  fijarModo(modo: 'taller' | 'manejo'): void {
    this.raiz.dataset.modo = modo;
    this.barraModo.textContent = modo === 'taller' ? 'Taller' : 'Prueba';
    this.botonProbar.hidden = modo !== 'taller';
    this.paleta.hidden = modo !== 'taller';
    this.stats.hidden = modo !== 'taller';
    this.hud.hidden = modo !== 'manejo';
    if (modo !== 'manejo') this.mostrarHUDVuelo(null);
    if (modo !== 'taller') this.mostrarVistaPrevia(null);
  }

  /** Un medidor de cuadros por segundo propio (cuenta los cuadros del navegador, también en el taller): se ve siempre en la barra (F4, criterio 12c). */
  private iniciarFps(): void {
    const chip = el<HTMLElement>(this.raiz, '.bl-fps');
    const medidor = new MedidorFps();
    let ultimoTexto = 0;
    const cuadro = (ahora: number) => {
      medidor.marcar(ahora);
      if (ahora - ultimoTexto > 500) {
        ultimoTexto = ahora;
        const n = Math.round(medidor.fps);
        chip.dataset.fps = String(n);
        chip.innerHTML = `${n > 0 ? n : '—'} <span class="bl-fps__unidad">FPS</span>`;
      }
      requestAnimationFrame(cuadro);
    };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(cuadro);
  }

  habilitarDeshacer(deshacer: boolean, rehacer: boolean): void {
    el<HTMLButtonElement>(this.paleta, '[data-accion="deshacer"]').disabled = !deshacer;
    el<HTMLButtonElement>(this.paleta, '[data-accion="rehacer"]').disabled = !rehacer;
  }

  /** Panel fijo de stats. */
  mostrarHoja(hoja: HojaStats, extra: { piezas: number; sinEnergia: number; sueltas: number; conPropulsor?: boolean; conMotor?: boolean }): void {
    const avisos: string[] = [];
    if (extra.sinEnergia > 0) avisos.push(`<p class="bl-aviso-linea bl-aviso-linea--mal">${extra.sinEnergia} pieza(s) sin energía: cablea una batería.</p>`);
    if (extra.sueltas > 0) avisos.push(`<p class="bl-aviso-linea">${extra.sueltas} pieza(s) suelta(s), sin unión con el resto.</p>`);
    this.cuerpoStats.innerHTML =
      `<p class="bl-stats__piezas">${extra.piezas} pieza(s) · ≈ estimado sin simular</p>` +
      avisos.join('') +
      clavesDelPanel(extra.conPropulsor ?? false, extra.conMotor ?? false, hoja)
        .map((k) => htmlCifra(hoja[k], { clase: 'bl-stats__fila' }))
        .join('');
  }

  /** Vista previa del cambio: antes y después, en verde si mejora y en rojo si empeora (sin color si se ven iguales). */
  mostrarVistaPrevia(v: VistaPrevia | null): void {
    if (!v) {
      this.vista.hidden = true;
      this.vista.innerHTML = '';
      return;
    }
    this.vista.hidden = false;
    this.vista.classList.toggle('bl-vista--invalida', !v.valida);
    this.vista.innerHTML = htmlVistaPrevia(v);
  }

  /**
   * HUD de manejo. En el teléfono los nombres largos se acortan («Frenado», «Giro»); el nombre completo queda en el `title`.
   * Con el HUD de vuelo a la vista, Altitud y Energía salen solo en él (con su barra), sin repetirse aquí; con la batería en 0 Wh se esconden
   * el tiempo de empuje y el empuje/peso, que ya no dicen nada.
   */
  mostrarHUD(cifras: Cifra[]): void {
    el(this.hud, '.bl-hud__cifras').innerHTML = sinRepetirVuelo(sinCifrasMuertas(cifras), this.vueloCompleto).map((c) => htmlCifra(c, { conDetalle: false, clase: 'bl-hud__cifra', nombreCorto: true })).join('');
  }

  /**
   * HUD de vuelo, debajo del HUD de manejo: altitud, velocidad vertical, inclinación, empuje/peso, altitud alcanzada y estimada, energía, y los avisos
   * de capacidad. `null` lo oculta (vehículo sin propulsor ni motor de cilindros). Un vehículo sin propulsor solo lo muestra si hay un aviso de capacidad o del tren motriz.
   */
  mostrarHUDVuelo(datos: DatosVuelo | null): void {
    this.vueloCompleto = !!datos?.conVuelo;
    if (!datos || (!datos.conVuelo && datos.capacidad.length === 0 && datos.tren.length === 0 && !datos.faltaFuerza && !hayDatosMecanismos(datos.mecanismos))) {
      this.vuelo.hidden = true;
      this.vuelo.innerHTML = '';
      this.resaltar([]);
      return;
    }
    this.vuelo.hidden = false;
    this.vuelo.innerHTML = htmlHudVuelo(datos);
    this.resaltar(datos.mecanismos?.resaltadas ?? []);
  }

  /** Pide al dibujo resaltar las piezas de los avisos de mecanismo; solo avisa cuando la lista cambia. */
  private resaltar(piezas: { uid: string; nivel: 'rojo' | 'amarillo' }[]): void {
    const firma = piezas.map((p) => `${p.uid}:${p.nivel}`).sort().join(',');
    if (firma === this.firmaResaltadas) return;
    this.firmaResaltadas = firma;
    document.dispatchEvent(new CustomEvent<DetalleResaltar>(EVENTO_RESALTAR_PIEZAS, { detail: { piezas: piezas.map((p) => ({ uid: p.uid, nivel: p.nivel === 'rojo' ? 'rojo' : 'amarillo' })) } }));
  }

  aviso(texto: string, tipo: 'info' | 'mal' = 'info'): void {
    const p = document.createElement('p');
    p.className = `bl-aviso bl-aviso--${tipo}`;
    p.textContent = texto;
    this.avisos.appendChild(p);
    setTimeout(() => p.remove(), 3500);
    while (this.avisos.children.length > 3) this.avisos.firstElementChild?.remove();
  }

  abrirPlanos(nombre: string, lista: ResumenPlano[]): void {
    this.nombrePlano.value = nombre;
    this.mostrarPlanos(lista);
    this.modal.hidden = false;
  }

  mostrarPlanos(lista: ResumenPlano[]): void {
    this.borrando = null;
    this.listaPlanos.innerHTML = lista.length
      ? lista
          .map(
            (p) => `<li class="bl-plano" data-prueba="plano">
          ${p.miniatura ? `<img src="${p.miniatura}" alt="" width="96" height="60" />` : '<span class="bl-plano__sin">sin imagen</span>'}
          <div class="bl-plano__datos"><strong>${p.nombre.replace(/</g, '&lt;')}</strong><small>${new Date(p.actualizado).toLocaleString('es-ES')} · ${p.piezas} pieza(s)</small></div>
          <div class="bl-plano__botones">
            <button type="button" class="bl-boton" data-accion="cargar" data-id="${p.id}" data-prueba="cargar-plano">Cargar</button>
            <button type="button" class="bl-boton" data-accion="exportar" data-id="${p.id}">Exportar</button>
            <button type="button" class="bl-boton" data-accion="borrar" data-id="${p.id}">Borrar</button>
          </div></li>`,
          )
          .join('')
      : '<li class="bl-planos__vacio">Todavía no hay planos guardados.</li>';
  }

  cerrarPlanos(): void {
    this.modal.hidden = true;
  }
}
