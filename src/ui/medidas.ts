// Nodos `piezas-chicas` y `piezas-motor` (F17, D-149, `MesaDetalle.md` P1–P4): el paso de la medida (− valor +), primero en la barra de la pieza elegida y en la de la mano, y
// la hoja con todas las medidas de la pieza. Solo dibuja y avisa: el valor lo cambia `src/arranque/medidas.ts`.
import { escapar } from './cifras';
import { huecosDe } from './mesa';
import './medidas.css';

/** Lo que se ve de la medida que cambian − y +. */
export interface DatosMedida {
  id: string;
  nombre: string;
  valor: number;
  unidad: string;
  /** En un tope, el lado que no sigue. */
  tope: 'min' | 'max' | null;
  /** Qué hacer en el tope, o qué otras piezas cambian con ella. */
  nota: string | null;
  /** Cuántas medidas tiene la pieza. */
  cuantas: number;
  /** ¿Va el botón que abre la hoja? */
  hoja: boolean;
}

export interface FilaMedida {
  id: string;
  nombre: string;
  valor: number;
  unidad: string;
  tope: 'min' | 'max' | null;
  /** Qué pasa al subirla. */
  queCambia: string;
  /** Lo que pesa ahora la pieza y lo que pesaría con un paso más (o menos, en el máximo). */
  peso: { ahoraKg: number; conKg: number; paso: string };
  nota: string | null;
}

export interface AccionesMedidas {
  cambiar(sentido: 1 | -1): void;
  siguiente(): void;
  /** Cambia esa medida, en la hoja. */
  cambiarEsa(id: string, sentido: 1 | -1): void;
  abrirHoja(): void;
}

/** Al mantener el dedo: cuánto espera antes de repetir y cada cuánto repite, en ms. */
const ESPERA_REPETIR_MS = 400;
const REPETIR_MS = 120;

const kg = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const conUnidad = (valor: number, unidad: string) => (unidad === '°' ? `${valor}°` : `${valor} ${unidad}`);

/** Hace `paso` al apretar y lo repite mientras se mantiene; con el teclado, una vez por pulsación. Las filas pueden redibujarse mientras tanto. */
function alMantener(caja: HTMLElement, paso: (b: HTMLElement) => void): void {
  let reloj = 0;
  const parar = () => window.clearTimeout(reloj);
  const botonDe = (e: Event) => (e.target as Element).closest<HTMLElement>('[data-sentido]');
  caja.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    const b = botonDe(e);
    if (!b || e.button !== 0) return;
    parar();
    paso(b);
    const seguir = () => {
      paso(b);
      reloj = window.setTimeout(seguir, REPETIR_MS);
    };
    reloj = window.setTimeout(seguir, ESPERA_REPETIR_MS);
  });
  for (const fin of ['pointerup', 'pointercancel', 'blur'] as const) window.addEventListener(fin, parar);
  // `detail` 0: Intro o Espacio en el botón, que no trae puntero.
  caja.addEventListener('click', (e) => {
    const b = botonDe(e);
    if (b && e.detail === 0) paso(b);
  });
}

const htmlPaso = (extra = '') => `<button type="button" class="bl-paso-medida__boton" data-sentido="-1" data-prueba="medida-menos">−</button>
  <${extra ? 'button type="button"' : 'span'} class="bl-paso-medida__valor" ${extra}><b></b><small></small></${extra ? 'button' : 'span'}>
  <button type="button" class="bl-paso-medida__boton" data-sentido="1" data-prueba="medida-mas">+</button>`;

function llenarPaso(caja: HTMLElement, d: Pick<DatosMedida, 'nombre' | 'valor' | 'unidad' | 'tope'>, debajo: string): void {
  caja.dataset.tope = d.tope ?? '';
  caja.querySelector('b')!.textContent = conUnidad(d.valor, d.unidad);
  caja.querySelector('small')!.textContent = debajo;
  for (const b of caja.querySelectorAll<HTMLElement>('[data-sentido]')) {
    const mas = b.dataset.sentido === '1';
    b.setAttribute('aria-disabled', String(d.tope === (mas ? 'max' : 'min')));
    b.setAttribute('aria-label', `${mas ? 'Más' : 'Menos'} ${d.nombre.toLowerCase()}`);
    b.title = `${mas ? 'Más' : 'Menos'} ${d.nombre.toLowerCase()} (${mas ? '+' : '−'})`;
  }
}

/** El paso de la medida, en cada barra donde hay sitio para él: siempre dicen lo mismo y se ve el de la barra abierta. */
export class PasoDeMedida {
  private readonly cajas = new Map<HTMLElement, HTMLElement>();
  private firma = '';

  constructor(
    private readonly raiz: HTMLElement,
    private readonly acciones: AccionesMedidas,
  ) {}

  /** La barra contextual entra a la página con la primera pieza elegida: su hueco se llena cuando aparece. */
  private llenarHuecos(): boolean {
    const { acciones } = this;
    let nuevos = false;
    for (const hueco of huecosDe(this.raiz, 'medida')) {
      if (this.cajas.has(hueco)) continue;
      nuevos = true;
      const caja = document.createElement('div');
      caja.className = 'bl-paso-medida';
      caja.dataset.prueba = 'paso-medida';
      caja.setAttribute('role', 'group');
      caja.innerHTML = `${htmlPaso('data-medida="siguiente" data-prueba="medida-siguiente"')}<button type="button" class="bl-paso-medida__hoja" data-medida="hoja" data-prueba="medida-hoja" title="Todas sus medidas, con lo que mueve cada una"><span aria-hidden="true">⇄</span>Medidas</button><p class="bl-paso-medida__nota" role="status"></p>`;
      alMantener(caja, (b) => b.getAttribute('aria-disabled') !== 'true' && acciones.cambiar(b.dataset.sentido === '1' ? 1 : -1));
      caja.addEventListener('click', (e) => {
        const que = (e.target as Element).closest<HTMLElement>('[data-medida]')?.dataset.medida;
        if (que === 'siguiente') acciones.siguiente();
        else if (que === 'hoja') acciones.abrirHoja();
      });
      hueco.append(caja);
      this.cajas.set(hueco, caja);
    }
    return nuevos;
  }

  mostrar(d: DatosMedida | null): void {
    const firma = JSON.stringify(d);
    if (!this.llenarHuecos() && firma === this.firma) return;
    this.firma = firma;
    for (const caja of this.cajas.values()) {
      caja.hidden = !d;
      if (!d) continue;
      const varias = d.cuantas > 1;
      caja.setAttribute('aria-label', `Medida: ${d.nombre}`);
      caja.dataset.id = d.id;
      llenarPaso(caja, d, `${d.nombre}${varias ? ' ▾' : ''}`);
      const cual = caja.querySelector<HTMLElement>('[data-medida="siguiente"]')!;
      cual.setAttribute('aria-disabled', String(!varias));
      cual.title = varias ? 'Pasa a otra medida (N)' : d.nombre;
      caja.querySelector<HTMLElement>('[data-medida="hoja"]')!.hidden = !d.hoja;
      const nota = caja.querySelector<HTMLElement>('.bl-paso-medida__nota')!;
      nota.textContent = d.nota ?? '';
      nota.hidden = !d.nota;
    }
  }
}

/** La hoja con una fila por medida: el paso, qué mueve y lo que pesa antes y después. */
export class HojaMedidas {
  private readonly hoja: HTMLElement;
  private readonly filas: HTMLElement;
  private firma = '';

  constructor(raiz: HTMLElement, acciones: AccionesMedidas & { cerrar(): void }) {
    this.hoja = document.createElement('aside');
    this.hoja.className = 'bl-forma bl-hoja--herr bl-hoja-medidas';
    this.hoja.dataset.prueba = 'hoja-medidas';
    this.hoja.setAttribute('aria-label', 'Medidas');
    this.hoja.hidden = true;
    this.hoja.innerHTML = `<div class="bl-hoja__cabeza"><h3 class="bl-forma__titulo bl-hoja__titulo"></h3><button type="button" class="bl-boton bl-hoja__cerrar" data-prueba="medidas-cerrar" aria-label="Cerrar «Medidas»" title="Cerrar (Esc)">✕</button></div><div class="bl-hoja-medidas__filas"></div>`;
    this.filas = this.hoja.querySelector('.bl-hoja-medidas__filas')!;
    this.hoja.querySelector('.bl-hoja__cerrar')!.addEventListener('click', () => acciones.cerrar());
    alMantener(this.hoja, (b) => b.getAttribute('aria-disabled') !== 'true' && acciones.cambiarEsa(b.closest<HTMLElement>('[data-fila]')!.dataset.fila!, b.dataset.sentido === '1' ? 1 : -1));
    (raiz.querySelector('.bl-hojas') ?? raiz).append(this.hoja);
    // Esc cierra la hoja sin soltar la pieza, como en los demás diálogos.
    window.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || this.hoja.hidden) return;
      e.preventDefault();
      acciones.cerrar();
    }, true);
  }

  mostrar(d: { nombre: string; filas: FilaMedida[] } | null): void {
    const firma = JSON.stringify(d);
    if (firma === this.firma) return;
    this.firma = firma;
    this.hoja.hidden = !d;
    if (!d) return;
    this.hoja.querySelector('h3')!.textContent = `Medidas · ${d.nombre}`;
    // Las filas se crean una vez por pieza: mientras se mantiene el dedo, el botón sigue siendo el mismo.
    const ids = d.filas.map((f) => f.id).join();
    if (this.filas.dataset.ids !== ids) {
      this.filas.dataset.ids = ids;
      this.filas.innerHTML = d.filas.map((f) => `<section class="bl-hoja-medidas__fila" data-fila="${escapar(f.id)}"><h4>${escapar(f.nombre)}</h4><div class="bl-paso-medida" role="group" aria-label="${escapar(f.nombre)}">${htmlPaso()}</div><p class="bl-hoja-medidas__mueve"></p><p class="bl-hoja-medidas__peso"></p><p class="bl-hoja-medidas__nota"></p></section>`).join('');
    }
    d.filas.forEach((f, i) => {
      const fila = this.filas.children[i] as HTMLElement;
      const parte = (c: string) => fila.querySelector<HTMLElement>(`.bl-hoja-medidas__${c}`)!;
      llenarPaso(fila.querySelector('.bl-paso-medida')!, f, '');
      parte('mueve').textContent = f.queCambia;
      const sube = f.peso.conKg > f.peso.ahoraKg;
      parte('peso').innerHTML = `Peso <b>${kg.format(f.peso.ahoraKg)} kg</b> · con ${escapar(f.peso.paso)}, <b>${kg.format(f.peso.conKg)} kg</b> ${f.peso.conKg === f.peso.ahoraKg ? '' : sube ? '▲' : '▼'}`;
      parte('nota').textContent = f.nota ?? '';
      parte('nota').hidden = !f.nota;
    });
  }
}
