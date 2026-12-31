// Nodo `caja-armada` (F19, D-177, `CajaArmada.md`): la pantalla de la caja de cambios que se arma en la mesa. El panel va en el hueco `guia` del panel derecho, como la guía del motor y el
// kit: qué falta con su botón o, ya reconocida, sus marchas y lo que aguanta. También los dos mandos de la barra contextual: «Fijo al eje | Gira suelto» y «1 | N | 2». Solo dibuja.
import type { Uid } from '../contratos/comunes';
import type { BotonCaja, EnSuEje, VistaCaja } from '../editor/mesa/vista-caja';
import { escapar, htmlCifra } from './cifras';
import { huecosDe } from './mesa';
import './guia-motor.css';
import './caja-armada.css';

const boton = (id: BotonCaja, texto: string, clase: string, tecla: string) =>
  `<button type="button" class="bl-boton ${clase}" data-caja="${id}" data-prueba="caja-${id}">${escapar(texto)} <kbd>${tecla}</kbd></button>`;

/** El HTML del panel. `conKit`: el kit ya dice que está lista y ofrece cambiar de marcha; aquí van solo las marchas. Pura. */
export function htmlCaja(v: VistaCaja, conKit = false): string {
  const filas = v.filas.map(
    (f) => `<li class="bl-caja-marcha" data-marcha="${f.marcha}"${f.puesta ? ' data-ahora aria-current="true"' : ''}><b class="bl-caja-marcha__letra">${f.marcha}</b><span><b>${escapar(f.titulo)}</b><small>${escapar(f.detalle)}</small></span></li>`,
  );
  const ahora = `<section class="bl-guia-ahora" data-tono="${v.estado === 'lista' ? 'listo' : 'mal'}" aria-live="polite">
      <h3>${v.estado === 'lista' ? '<span aria-hidden="true">✓</span> ' : ''}${escapar(v.titulo)}</h3><p class="bl-guia-texto">${escapar(v.texto)}</p>${v.principal ? boton(v.principal.id, v.principal.texto, 'bl-boton--primario bl-guia-accion', 'Q') : ''}${v.estado === 'lista' ? boton('marcha', 'Cambiar de marcha', 'bl-guia-otra', '.') : ''}
    </section>`;
  return `<header class="bl-guia-cabeza"><h2>${escapar(v.cabeza)}</h2></header>
    ${conKit ? '' : ahora}
    ${filas.length ? `<ul class="bl-caja-marchas" aria-label="Las marchas de la caja">${filas.join('')}</ul>` : ''}
    ${v.notas.map((n) => `<p class="bl-caja-nota">${escapar(n)}</p>`).join('')}
    ${v.cifras.length ? `<div class="bl-guia-cifras">${v.cifras.map((c) => htmlCifra(c, { clase: 'bl-stats__fila' })).join('')}</div>` : ''}`;
}

export class PantallaCaja {
  private readonly cajas: HTMLElement[];
  private firma = '';

  constructor(
    private readonly raiz: HTMLElement,
    hacer: (b: BotonCaja) => void,
  ) {
    this.cajas = huecosDe(raiz, 'guia').map(() => {
      const caja = document.createElement('div');
      caja.className = 'bl-caja bl-guia';
      caja.dataset.prueba = 'caja';
      caja.addEventListener('click', (e) => {
        const b = (e.target as Element).closest<HTMLElement>('[data-caja]')?.dataset.caja;
        if (b) hacer(b as BotonCaja);
      });
      // Intro y Espacio pulsan el botón; no llegan al taller.
      caja.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && e.target instanceof HTMLButtonElement && e.stopPropagation());
      return caja;
    });
  }

  /** Solo en el panel de la mesa. */
  mostrar(v: VistaCaja | null, conKit: boolean): void {
    const firma = v ? JSON.stringify([v, conKit]) : '';
    if (firma === this.firma) return;
    this.firma = firma;
    for (const [i, hueco] of huecosDe(this.raiz, 'guia').entries()) {
      const caja = this.cajas[i]!;
      if (!v || !hueco.closest('.bl-mesa-panel')) {
        caja.remove();
        continue;
      }
      const conFoco = caja.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.caja : undefined;
      caja.innerHTML = htmlCaja(v, conKit);
      caja.toggleAttribute('data-lista', v.estado === 'lista');
      caja.toggleAttribute('data-casi', v.estado === 'casi');
      if (v.puesta) caja.dataset.puesta = v.puesta;
      else delete caja.dataset.puesta;
      if (!caja.isConnected) hueco.append(caja);
      if (conFoco) (caja.querySelector<HTMLElement>(`[data-caja="${conFoco}"]`) ?? caja.querySelector<HTMLElement>('.bl-guia-accion'))?.focus({ preventScroll: true });
    }
  }
}

// — Los dos mandos de la barra contextual —

/** Se tocó «Fijo al eje» o «Gira suelto». */
export const EVENTO_FIJO_AL_EJE = 'bl:fijo-al-eje';
export interface DetalleFijoAlEje {
  union: Uid;
  fijo: boolean;
}
/** Se tocó 1, N, 2 o R en la barra del collarín. */
export const EVENTO_COLLARIN = 'bl:collarin';
export interface DetalleCollarin {
  marcha: number;
}

/** Los mandos de una pieza en su eje: una elección entre pocas, con la puesta marcada. Se entra con Tab y se cambia con las flechas. Pura. */
export function htmlEnSuEje(e: EnSuEje): string {
  const opcion = (dato: string, texto: string, puesta: boolean, pista: string, nombre: string) =>
    `<button type="button" role="radio" class="bl-eje__opcion" aria-checked="${puesta}" tabindex="${puesta ? 0 : -1}" ${dato} title="${pista}" aria-label="${nombre}">${texto}</button>`;
  const grupo = (que: string, nombre: string, dentro: string) => `<div class="bl-eje" role="radiogroup" data-eje="${que}" aria-label="${nombre}">${dentro}</div>`;
  if (e.collarin) {
    const nombre = (l: string) => (l === 'N' ? 'Neutro' : l === 'R' ? 'Reversa' : `${l}.ª marcha`);
    return grupo('collarin', 'En qué marcha está el collarín', e.collarin.map((s) => opcion(`data-collarin="${s.letra}" data-marcha="${s.marcha}" data-prueba="collarin-${s.letra}"`, s.letra, s.puesta, s.letra === 'N' ? 'Al centro: no pasa fuerza' : 'Corre el collarín contra su engranaje', nombre(s.letra))).join(''));
  }
  const union = `data-union="${escapar(e.union)}"`;
  return grupo(
    'union',
    'Cómo va en su eje',
    opcion(`data-union-eje="fijo" ${union} data-prueba="eje-fijo"`, '<span class="bl-eje__marca" data-marca="fijo" aria-hidden="true"></span>Fijo al eje', e.fijo, 'Gira junto con el eje', 'Fijo al eje') +
      opcion(`data-union-eje="suelto" ${union} data-prueba="eje-suelto"`, '<span class="bl-eje__marca" data-marca="suelto" aria-hidden="true"></span>Gira suelto', !e.fijo, 'Da vueltas sobre el eje sin moverlo', 'Gira suelto'),
  );
}

/** Oye los dos mandos en la barra: un toque, o las flechas con el foco en ellos. */
export function oirEnSuEje(barra: HTMLElement): void {
  const elegir = (b: HTMLElement) => {
    if (b.getAttribute('aria-checked') === 'true') return;
    if (b.dataset.unionEje) document.dispatchEvent(new CustomEvent<DetalleFijoAlEje>(EVENTO_FIJO_AL_EJE, { detail: { union: b.dataset.union!, fijo: b.dataset.unionEje === 'fijo' } }));
    else document.dispatchEvent(new CustomEvent<DetalleCollarin>(EVENTO_COLLARIN, { detail: { marcha: Number(b.dataset.marcha) } }));
  };
  barra.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('.bl-eje__opcion');
    if (!b) return;
    // Con el dedo o el ratón el foco no se queda aquí: las flechas siguen moviendo la pieza.
    if (e.detail > 0) b.blur();
    elegir(b);
  });
  barra.addEventListener('keydown', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('.bl-eje__opcion');
    if (!b) return;
    if (e.key === 'Enter' || e.key === ' ') return e.stopPropagation();
    const paso = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!paso) return;
    // Las flechas son del mando: no mueven la pieza.
    e.preventDefault();
    e.stopPropagation();
    const todas = [...b.parentElement!.querySelectorAll<HTMLElement>('.bl-eje__opcion')];
    const otra = todas[(todas.indexOf(b) + paso + todas.length) % todas.length]!;
    otra.focus({ preventScroll: true });
    elegir(otra);
  });
}
