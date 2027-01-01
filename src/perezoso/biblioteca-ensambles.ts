// Nodo `interfaz-informacion`, parte de `ensambles` (D-48, contrato visual BibliotecaEnsambles.md de BL-P4): lo de dentro de la hoja de guardar un ensamble, de la de montar y de la
// biblioteca. Llega al abrir la primera de las tres (F20, BL-T20-PESO); lo de fuera es `src/ui/biblioteca-ensambles.ts`.
import { CATEGORIA_MIS_PIEZAS, type EnsambleGuardado } from '../contratos/ensambles';
import { exportarArchivoEnsamble, type AlmacenEnsambles, type FichaEnsamble } from '../ensambles/almacen';
import { GLIFO_MONTAJE, NOMBRE_MONTAJE } from '../ensambles/montar';
import { etiquetaFicha, htmlMiniatura, piezasTexto, type AccionesBiblioteca, type AccionesHojaGuardar, type AccionesHojaMontar, type EstadoHojaGuardar, type EstadoHojaMontar } from '../ui/biblioteca-ensambles';
import { escapar, formatear } from '../ui/cifras';

const el = <T extends HTMLElement>(raiz: ParentNode, sel: string): T => {
  const e = raiz.querySelector<T>(sel);
  if (!e) throw new Error(`falta ${sel}`);
  return e;
};

/** Fecha y hora cortas en español: «4 dic 2026, 15:40». */
export function fechaCorta(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('es-ES', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/** Una cifra del ensamble con su unidad y su nombre corto (Par máx., Potencia…); «—» con motivo si no tiene. */
export interface CifraHoja {
  nombre: string;
  valor: number | null;
  unidad: string;
  decimales: number;
  motivo?: string;
}

const NOMBRE_CIFRA: Record<string, { nombre: string; decimales: number }> = {
  parMotor: { nombre: 'Par máx.', decimales: 0 },
  potenciaMotor: { nombre: 'Potencia', decimales: 0 },
  rpmMotor: { nombre: 'Giro máx.', decimales: 0 },
  cilindrada: { nombre: 'Cilindrada', decimales: 0 },
};

/** Las tres cifras de la hoja y la tarjeta: masa, par máximo y potencia, con «—» y el motivo si el ensamble no tiene motor. */
export function cifrasHoja(masaKg: number, cifras: EnsambleGuardado['cifras']): CifraHoja[] {
  const de = (clave: string): CifraHoja => {
    const c = cifras.find((x) => x.clave === clave);
    const n = NOMBRE_CIFRA[clave]!;
    return c ? { nombre: n.nombre, valor: c.valor, unidad: c.unidad, decimales: n.decimales } : { nombre: n.nombre, valor: null, unidad: clave === 'parMotor' ? 'N·m' : 'kW', decimales: 0, motivo: 'no tiene motor de cilindros' };
  };
  return [{ nombre: 'Masa', valor: masaKg, unidad: 'kg', decimales: masaKg < 10 ? 1 : 0 }, de('parMotor'), de('potenciaMotor')];
}

const htmlCifra = (c: CifraHoja) =>
  `<div class="bl-ens__cifra"${c.motivo ? ` title="${escapar(c.motivo)}"` : ''}><span class="bl-ens__cifra-nombre">${escapar(c.nombre)}</span><span class="bl-ens__cifra-valor">${formatear(c.valor, c.decimales)} <small>${escapar(c.unidad)}</small></span>${c.motivo ? `<small class="bl-ens__motivo">${escapar(c.motivo)}</small>` : ''}</div>`;

// ——— 1. Hoja «Guardar como ensamble» (estados EG1–EG4) ———

export class HojaGuardar {
  readonly caja: HTMLElement;
  readonly franja: HTMLElement;
  private estado: EstadoHojaGuardar | null = null;

  constructor(
    raiz: HTMLElement,
    private readonly acciones: AccionesHojaGuardar,
  ) {
    this.caja = document.createElement('aside');
    this.caja.className = 'bl-forma bl-ens bl-ensamble-guardar';
    this.caja.setAttribute('role', 'dialog');
    this.caja.setAttribute('aria-label', 'Guardar como ensamble');
    this.caja.hidden = true;
    this.franja = document.createElement('div');
    this.franja.className = 'bl-franja';
    this.franja.hidden = true;
    this.franja.setAttribute('role', 'status');
    this.franja.innerHTML = `<span>Toca un punto de unión para sumarlo al ensamble</span><button type="button" class="bl-boton bl-boton--primario" data-ens="listo-punto">Listo</button>`;
    (raiz.querySelector('.bl-hojas') ?? raiz).appendChild(this.caja);
    raiz.appendChild(this.franja);
    this.franja.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('[data-ens="listo-punto"]')) this.acciones.terminarPunto();
    });
    this.caja.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
      if (!b || b.disabled) return;
      const nombre = this.nombre();
      switch (b.dataset.ens) {
        case 'guardar': return this.acciones.guardar(nombre);
        case 'reemplazar': return this.acciones.reemplazar(nombre);
        case 'cancelar': return this.acciones.cancelar();
        case 'sumar-punto': return this.acciones.sumarPunto();
        case 'quitar-punto': return this.acciones.quitarPunto(Number(b.dataset.i));
        default: return;
      }
    });
    this.caja.addEventListener('input', (e) => {
      if ((e.target as HTMLElement).matches('[data-ens="nombre"]')) this.acciones.cambiarNombre(this.nombre());
    });
    this.caja.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') (e.preventDefault(), this.acciones.cancelar());
      if (e.key === 'Enter' && (e.target as HTMLElement).matches('[data-ens="nombre"]')) {
        e.preventDefault();
        if (this.estado && this.puedeGuardar(this.estado)) this.acciones.guardar(this.nombre());
      }
    });
  }

  private nombre(): string {
    return this.caja.querySelector<HTMLInputElement>('[data-ens="nombre"]')?.value ?? '';
  }

  private puedeGuardar(e: EstadoHojaGuardar): boolean {
    return e.piezas >= 2 && e.nombre.trim().length > 0 && !e.nombreUsado && e.puntos.length > 0;
  }

  /** null cierra la hoja. */
  mostrar(e: EstadoHojaGuardar | null): void {
    const antes = this.estado;
    this.estado = e;
    this.caja.hidden = !e || e.eligiendoPunto;
    this.franja.hidden = !e || !e.eligiendoPunto;
    if (!e) return;
    const vacio = e.piezas < 2;
    const estado = vacio ? 'vacio' : e.nombreUsado ? 'error' : 'normal';
    this.caja.dataset.state = estado;
    // Mientras se escribe, solo se rehace lo que cambia: el campo no pierde el foco ni el cursor.
    const campo = this.caja.querySelector<HTMLInputElement>('[data-ens="nombre"]');
    if (antes && campo && antes.piezas === e.piezas && JSON.stringify(antes.puntos) === JSON.stringify(e.puntos) && (antes.piezas < 2) === vacio) {
      this.pintarAviso(e);
      return;
    }
    const titulo = `${piezasTexto(e.piezas)} ${e.piezas === 1 ? 'elegida' : 'elegidas'}${vacio ? '' : ` · con sus uniones${e.conLogica ? ' y su lógica' : ''}`}`;
    this.caja.innerHTML = `
      <h3 class="bl-forma__titulo">Guardar como ensamble</h3>
      <p class="bl-forma__ayuda" data-campo="titulo">${escapar(titulo)}</p>
      ${
        vacio
          ? `<p class="bl-ens__aviso bl-ens__aviso--warn" role="status"><strong>Elige 2 piezas o más</strong> · Con Mover, toca cada pieza que va en el ensamble (o «Lo unido»), y vuelve a tocar «Guardar como ensamble».</p>`
          : `<div class="bl-ens__cabeza">${htmlMiniatura(e.miniatura)}
              <label class="bl-ens__campo"><span>Nombre</span><input type="text" data-ens="nombre" maxlength="40" autocomplete="off" enterkeyhint="done" value="${escapar(e.nombre)}" aria-describedby="bl-ens-aviso" /></label></div>
            <p class="bl-ens__aviso bl-ens__aviso--worse" id="bl-ens-aviso" data-campo="aviso" role="alert" hidden></p>
            <div class="bl-ens__cifras">${cifrasHoja(e.masaKg, e.cifras).map(htmlCifra).join('')}</div>
            <section class="bl-forma__seccion">
              <div class="bl-forma__linea"><span class="bl-forma__nombre">Puntos de montaje · ${e.puntos.length}</span></div>
              <ul class="bl-ens__chips" aria-label="Puntos de montaje (toca uno para quitarlo)">
                ${e.puntos
                  .map(
                    (p, i) =>
                      `<li><button type="button" class="bl-ens__chip" data-ens="quitar-punto" data-i="${i}" data-tipo="${p.tipo}" aria-label="Quitar ${escapar(NOMBRE_MONTAJE[p.tipo])} · ${escapar(p.pieza)} · ${escapar(p.lugar)}"><span aria-hidden="true">${GLIFO_MONTAJE[p.tipo]}</span> ${escapar(NOMBRE_MONTAJE[p.tipo])} · ${escapar(p.pieza)} · ${escapar(p.lugar)} <span aria-hidden="true">✕</span></button></li>`,
                  )
                  .join('')}
                <li><button type="button" class="bl-ens__chip bl-ens__chip--mas" data-ens="sumar-punto">+ Punto</button></li>
              </ul>
              <small class="bl-ens__nota">Salen solos de las uniones con el resto y del eje de salida. Toca uno para quitarlo.</small>
            </section>
            <p class="bl-ens__nota">Se guarda aparte de los planos; lo que montes es una copia.</p>`
      }
      <div class="bl-forma__botones bl-ens__pie">
        <button type="button" class="bl-boton" data-ens="cancelar">Cancelar</button>
        <button type="button" class="bl-boton" data-ens="reemplazar" hidden>Reemplazar</button>
        <button type="button" class="bl-boton bl-boton--primario" data-ens="guardar">Guardar</button>
      </div>`;
    this.pintarAviso(e);
    if (!vacio && !antes) queueMicrotask(() => this.caja.querySelector<HTMLInputElement>('[data-ens="nombre"]')?.focus());
  }

  private pintarAviso(e: EstadoHojaGuardar): void {
    const aviso = this.caja.querySelector<HTMLElement>('[data-campo="aviso"]');
    const campo = this.caja.querySelector<HTMLInputElement>('[data-ens="nombre"]');
    if (aviso) {
      aviso.hidden = !e.nombreUsado;
      aviso.innerHTML = e.nombreUsado ? `<strong>Ya hay un ensamble «${escapar(e.nombre.trim())}»</strong> · Cambia el nombre o reemplaza el guardado (lo ya montado no cambia).` : '';
    }
    if (campo) campo.setAttribute('aria-invalid', String(e.nombreUsado));
    el<HTMLButtonElement>(this.caja, '[data-ens="guardar"]').disabled = !this.puedeGuardar(e);
    const r = el<HTMLButtonElement>(this.caja, '[data-ens="reemplazar"]');
    r.hidden = !e.nombreUsado;
    r.disabled = e.piezas < 2 || !e.puntos.length;
  }
}

// ——— 3. Hoja de montar (EM1, EM2, EM4) ———

export class HojaMontar {
  readonly caja: HTMLElement;

  constructor(
    raiz: HTMLElement,
    private readonly acciones: AccionesHojaMontar,
  ) {
    this.caja = document.createElement('aside');
    this.caja.className = 'bl-forma bl-ens bl-hoja';
    this.caja.setAttribute('aria-label', 'Montar ensamble');
    this.caja.setAttribute('aria-live', 'polite');
    this.caja.hidden = true;
    (raiz.querySelector('.bl-hojas') ?? raiz).appendChild(this.caja);
    this.caja.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
      if (!b || b.disabled) return;
      switch (b.dataset.ens) {
        case 'menos': return this.acciones.girar(-15);
        case 'mas': return this.acciones.girar(15);
        case 'montar': return this.acciones.montar();
        case 'cancelar': return this.acciones.cancelar();
        case 'quitar-hueco': return this.acciones.quitarHueco();
        default: return;
      }
    });
  }

  mostrar(e: EstadoHojaMontar | null): void {
    this.caja.hidden = !e;
    if (!e) return;
    this.caja.classList.toggle('bl-hoja--ok', e.ok);
    this.caja.classList.toggle('bl-hoja--mal', !e.ok);
    if (e.faltantes.length) this.caja.dataset.faltantes = String(e.faltantes.length);
    else delete this.caja.dataset.faltantes;
    const por = `${NOMBRE_MONTAJE[e.por].toLowerCase()} ${GLIFO_MONTAJE[e.por]}`;
    const encajan = [...new Set(e.encajan)].map((t) => `${NOMBRE_MONTAJE[t]} ${GLIFO_MONTAJE[t]}`);
    const filas = e.cambios
      .filter((c) => c.sentido !== 'igual')
      .slice(0, 4)
      .map((c) => {
        const flecha = c.sentido === 'sube' || c.sentido === 'aparece' ? '▲' : '▼';
        const clase = c.esMejor === null ? '' : c.esMejor ? ' bl-ens__cambio--mejor' : ' bl-ens__cambio--peor';
        return `<li class="bl-ens__cambio${clase}"><span>${escapar(c.despues.nombre)}</span><span class="bl-ens__cifra-valor">${formatear(c.antes.valor, c.antes.decimales ?? 0)} → ${formatear(c.despues.valor, c.despues.decimales ?? 0)} <small>${escapar(c.despues.unidad)}</small> <span aria-label="${flecha === '▲' ? 'sube' : 'baja'}">${flecha}</span></span></li>`;
      })
      .join('');
    const faltan = e.faltantes.length
      ? `<p class="bl-ens__aviso bl-ens__aviso--warn" role="status"><strong>! ${piezasTexto(e.faltantes.length)} ${e.faltantes.length === 1 ? 'faltante' : 'faltantes'}</strong> · ${e.faltantes.map((f) => `«${escapar(f)}»`).join(', ')} ya no ${e.faltantes.length === 1 ? 'existe' : 'existen'} en el juego: quedó un hueco marcado con «?» del mismo tamaño. Quítalo o pon otra pieza.</p>
         <div class="bl-forma__botones"><button type="button" class="bl-boton" data-ens="quitar-hueco">Quitar el hueco</button></div>`
      : '';
    this.caja.innerHTML = e.ok
      ? `<h3 class="bl-forma__titulo">Montar · ${escapar(e.nombre)}</h3>
         <p class="bl-forma__ayuda">Si montas aquí · por el ${escapar(por)}</p>
         ${filas ? `<ul class="bl-ens__cambios">${filas}</ul>` : ''}
         <p class="bl-ens__nota">Encaja en ${encajan.length ? `${e.encajan.length} de ${e.total} puntos: ${encajan.join(' y ')}` : `1 de ${e.total} puntos`}. Es una copia: cambiar el guardado no cambia lo montado.</p>
         ${faltan}`
      : `<h3 class="bl-forma__titulo">No encaja · ${escapar(e.nombre)}</h3>
         <p class="bl-ens__aviso bl-ens__aviso--worse" role="alert">${escapar(mayuscula(e.motivo ?? 'no encaja aquí'))}.</p>
         <p class="bl-ens__nota">Llévalo a un punto amarillo o gíralo 15°.</p>`;
    this.caja.innerHTML += `
      <div class="bl-forma__botones bl-ens__pie">
        <button type="button" class="bl-boton" data-ens="menos" aria-label="Girar −15°">−15°</button>
        <button type="button" class="bl-boton" data-ens="mas" aria-label="Girar +15°">+15°</button>
        <button type="button" class="bl-boton" data-ens="cancelar">${e.faltantes.length && e.ok ? 'Listo' : 'Cancelar'}</button>
        <button type="button" class="bl-boton bl-boton--primario" data-ens="montar"${e.ok ? '' : ' disabled'}>Montar</button>
      </div>`;
  }
}

const mayuscula = (t: string) => (t ? t[0]!.toLocaleUpperCase('es') + t.slice(1) : t);

// ——— 4. Biblioteca (Planos, pestaña «Ensambles»: EB1–EB5) ———

/**
 * La biblioteca de ensambles: «Importar archivo», cuántos hay, una tarjeta por ensamble (miniatura, nombre, fecha, cifras, puntos de montaje;
 * Montar, Exportar y ⋯ con Renombrar, Duplicar y Borrar…) y la nota de Safari y la app. Se pinta dentro de `raiz`
 * (la pestaña «Ensambles» de Planos: `[data-pestana="ensambles"]`).
 */
export class Biblioteca {
  private fichas: FichaEnsamble[] = [];
  private menuAbierto: string | null = null;
  private renombrando: string | null = null;
  private borrando: string | null = null;
  private error: string | null = null;

  constructor(
    private readonly raiz: HTMLElement,
    private readonly almacen: AlmacenEnsambles,
    private readonly acciones: AccionesBiblioteca,
  ) {
    this.raiz.addEventListener('click', (e) => void this.alTocar(e));
    this.raiz.addEventListener('change', (e) => void this.alElegirArchivo(e));
    this.raiz.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && (this.menuAbierto || this.renombrando || this.borrando)) {
        e.preventDefault();
        this.menuAbierto = this.renombrando = this.borrando = null;
        this.pintar();
      }
      if (e.key === 'Enter' && (e.target as HTMLElement).matches('[data-ens="nombre-nuevo"]')) {
        e.preventDefault();
        void this.confirmarRenombre();
      }
    });
  }

  /** Lee la biblioteca y la pinta (con el esqueleto de carga mientras lee: EB5). */
  async cargar(): Promise<void> {
    this.raiz.setAttribute('aria-busy', 'true');
    this.raiz.dataset.state = 'carga';
    this.raiz.innerHTML = `<p class="bl-ens-biblio__leyendo">Leyendo…</p><div class="bl-ens-biblio__tarjetas">${'<div class="bl-ens-tarjeta bl-ens-tarjeta--esqueleto" aria-hidden="true"></div>'.repeat(3)}</div>`;
    try {
      this.fichas = await this.almacen.listar();
    } catch (err) {
      this.fichas = [];
      this.error = `No se pudo leer la biblioteca · ${err instanceof Error ? err.message : String(err)}`;
    }
    this.raiz.removeAttribute('aria-busy');
    this.pintar();
  }

  private pintar(): void {
    const n = this.fichas.length;
    this.raiz.dataset.state = this.error ? 'error' : n ? 'normal' : 'vacio';
    const importar = `<label class="bl-boton bl-ens-biblio__importar">Importar archivo <input type="file" accept=".json,application/json" data-ens="archivo" /></label>`;
    const error = this.error ? `<p class="bl-ens__aviso bl-ens__aviso--worse" role="alert">${this.error}</p>` : '';
    const nota = `<p class="bl-ens__nota">Lo guardado en Safari no aparece en la app de inicio ni al revés: pásalo con <strong>Exportar</strong> e <strong>Importar</strong>.</p>`;
    if (!n) {
      this.raiz.innerHTML = `<div class="bl-ens-biblio__cabeza">${importar}</div>${error}
        <div class="bl-ens-biblio__vacio"><h3>Todavía no hay nada en ${CATEGORIA_MIS_PIEZAS}</h3><p>En el taller, elige lo que quieras guardar y toca <strong>Guardar</strong> en la barra. Aparece aquí y en la pestaña «${CATEGORIA_MIS_PIEZAS}» de la paleta, para ponerlo en otra creación.</p></div>${nota}`;
      return;
    }
    this.raiz.innerHTML = `<div class="bl-ens-biblio__cabeza">${importar}<span class="bl-ens-biblio__cuenta">${n} en ${CATEGORIA_MIS_PIEZAS} · aparte de los planos</span></div>${error}
      <ul class="bl-ens-biblio__tarjetas">${this.fichas.map((f) => this.tarjeta(f)).join('')}</ul>${nota}`;
    if (this.renombrando) this.raiz.querySelector<HTMLInputElement>('[data-ens="nombre-nuevo"]')?.focus();
    else if (this.menuAbierto) this.raiz.querySelector<HTMLButtonElement>('[role=menu] button')?.focus();
  }

  private tarjeta(f: FichaEnsamble): string {
    const id = escapar(f.id);
    const falta = f.faltantes.length ? `<p class="bl-ens__falta">! ${piezasTexto(f.faltantes.length)} ${f.faltantes.length === 1 ? 'faltante' : 'faltantes'}: ${f.faltantes.map((t) => `«${escapar(t)}»`).join(', ')}</p>` : '';
    const nombre =
      this.renombrando === f.id
        ? `<label class="bl-ens__campo"><span>Nombre nuevo</span><input type="text" data-ens="nombre-nuevo" maxlength="40" value="${escapar(f.nombre)}" /></label>
           <div class="bl-forma__botones"><button type="button" class="bl-boton" data-ens="cancelar-renombre">Cancelar</button><button type="button" class="bl-boton bl-boton--primario" data-ens="confirmar-renombre">Renombrar</button></div>`
        : `<h3 class="bl-ens-tarjeta__nombre">${escapar(f.nombre)} <span class="bl-ens-etiqueta bl-ens-etiqueta--${f.clase ?? 'ensamble'}">${escapar(etiquetaFicha(f))}</span></h3>`;
    const borrar =
      this.borrando === f.id
        ? `<div class="bl-ens__aviso bl-ens__aviso--worse" role="alertdialog" aria-label="Confirmar borrar"><span>¿Borrar «${escapar(f.nombre)}» de la biblioteca? Lo ya montado en tus creaciones no cambia.</span>
             <div class="bl-forma__botones"><button type="button" class="bl-boton" data-ens="cancelar-borrar">Cancelar</button><button type="button" class="bl-boton bl-ens__boton-peor" data-ens="confirmar-borrar">Borrar</button></div></div>`
        : '';
    const menu =
      this.menuAbierto === f.id
        ? `<div class="bl-ens-menu" role="menu" aria-label="Más acciones de ${escapar(f.nombre)}">
             <button type="button" role="menuitem" data-ens="renombrar" data-id="${id}">Renombrar</button>
             <button type="button" role="menuitem" data-ens="duplicar" data-id="${id}">Duplicar</button>
             <button type="button" role="menuitem" class="bl-ens-menu__peor" data-ens="borrar" data-id="${id}">Borrar…</button></div>`
        : '';
    return `<li class="bl-ens-tarjeta${f.faltantes.length ? ' bl-ens-tarjeta--falta' : ''}" data-ensamble="${id}">
      ${htmlMiniatura(f.miniatura, 'bl-ens-tarjeta__mini')}
      <div class="bl-ens-tarjeta__datos">${nombre}
        <small>${escapar(fechaCorta(f.actualizado))} · ${piezasTexto(f.piezas)} · ${f.puntosMontaje} ${f.puntosMontaje === 1 ? 'punto' : 'puntos'} de montaje</small>
        <div class="bl-ens__cifras">${cifrasHoja(f.masaKg, f.cifras).map(htmlCifra).join('')}</div>${falta}</div>
      ${borrar}
      <div class="bl-ens-tarjeta__botones">
        <button type="button" class="bl-boton bl-boton--primario" data-ens="montar" data-id="${id}">Montar</button>
        <button type="button" class="bl-boton" data-ens="exportar" data-id="${id}">Exportar</button>
        <button type="button" class="bl-boton bl-ens-tarjeta__mas" data-ens="menu" data-id="${id}" aria-haspopup="menu" aria-expanded="${this.menuAbierto === f.id}" aria-label="Más acciones de ${escapar(f.nombre)}">⋯</button>
        ${menu}
      </div></li>`;
  }

  private async alTocar(e: Event): Promise<void> {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!b || b.disabled) return;
    const id = b.dataset.id ?? b.closest<HTMLElement>('[data-ensamble]')?.dataset.ensamble ?? '';
    switch (b.dataset.ens) {
      case 'montar':
        return this.acciones.montar(id);
      case 'exportar': {
        const c = await this.almacen.cargar(id);
        if (c) (exportarArchivoEnsamble(c.ensamble), this.acciones.avisar(`Exportado «${c.ensamble.nombre}».`));
        return;
      }
      case 'menu':
        this.menuAbierto = this.menuAbierto === id ? null : id;
        return this.pintar();
      case 'renombrar':
        (this.menuAbierto = null), (this.renombrando = id);
        return this.pintar();
      case 'cancelar-renombre':
        this.renombrando = null;
        return this.pintar();
      case 'confirmar-renombre':
        return this.confirmarRenombre();
      case 'duplicar': {
        this.menuAbierto = null;
        const d = await this.almacen.duplicar(id);
        if (d) this.acciones.avisar(`Duplicado como «${d.nombre}».`);
        return this.cargar();
      }
      case 'borrar':
        (this.menuAbierto = null), (this.borrando = id);
        return this.pintar();
      case 'cancelar-borrar':
        this.borrando = null;
        return this.pintar();
      case 'confirmar-borrar': {
        const f = this.fichas.find((x) => x.id === id);
        this.borrando = null;
        await this.almacen.borrar(id);
        if (f) this.acciones.avisar(`Borrado «${f.nombre}» de la biblioteca.`);
        return this.cargar();
      }
      default:
        return;
    }
  }

  private async confirmarRenombre(): Promise<void> {
    const id = this.renombrando;
    const input = this.raiz.querySelector<HTMLInputElement>('[data-ens="nombre-nuevo"]');
    if (!id || !input) return;
    const r = await this.almacen.renombrar(id, input.value);
    if (!r.ok) {
      this.error = `<strong>No se pudo renombrar</strong> · ${escapar(mayuscula(r.motivo))}.`;
      return this.pintar();
    }
    this.renombrando = null;
    this.error = null;
    return this.cargar();
  }

  private async alElegirArchivo(e: Event): Promise<void> {
    const input = e.target as HTMLInputElement;
    if (input.dataset.ens !== 'archivo' || !input.files?.length) return;
    const archivo = input.files[0]!;
    await this.importarTexto(archivo.name, await archivo.text());
    input.value = '';
  }

  /** Importa el texto de un archivo (EB3 si no es un ensamble: nada cambia en la biblioteca). */
  async importarTexto(nombreArchivo: string, texto: string): Promise<void> {
    const r = await this.almacen.importar(texto);
    if (!r.ok) {
      this.error = `<strong>! No se pudo importar «${escapar(nombreArchivo)}»</strong> · ${escapar(mayuscula(r.motivo))}. Nada cambió en tu biblioteca.`;
      return this.pintar();
    }
    this.error = null;
    this.acciones.avisar(`Importado «${r.ensamble.nombre}»${r.faltantes.length ? ` (con ${piezasTexto(r.faltantes.length)} que ya no existe${r.faltantes.length === 1 ? '' : 'n'})` : ''}.`);
    return this.cargar();
  }
}
