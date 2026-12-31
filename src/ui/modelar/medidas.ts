// Nodo `cotas-dibujo` (F23 · BL-T23-PASOS, `DibujoConMedidas.md`): las medidas de un dibujo como se ven: lo azul que todavía se puede jalar, las placas y las señales sobre la escena, la barra con lo que
// se ofrece o la medida que se cambia, y la lista del panel. Dibuja un `EstadoMedidas`; los toques salen con `data-medida-acto` y los recibe `conectarMedidas`.
import type { AvisoMedida, EstadoMedidas, FilaMedida, MedidasDibujo } from '../../editor/dibujo/medidas';
import { escapar } from '../cifras';
import { leerNumero } from './pasos-pantalla';
import './medidas.css';

const cifra = (v: number) => String(v).replace('.', ',');
const acto = (que: string, texto: string, prueba: string, resto = '', clase = '') => `<button type="button" class="bl-boton${clase}" data-medida-acto="${que}" data-prueba="medida-${prueba}"${resto}>${texto}</button>`;

/** «Quedan 2 medidas libres» o «Todo tiene su medida». Pura. */
export const textoLibres = (n: number): string => (n === 0 ? 'Todo tiene su medida' : n === 1 ? 'Queda 1 medida libre' : `Quedan ${n} medidas libres`);

const valorDe = (f: FilaMedida) => (f.valor === null ? '' : `${f.tipo === 'radio' ? 'Ø ' : ''}${cifra(f.valor)}${f.unidad === '°' ? '°' : ` ${f.unidad}`}`);

/** La lista de medidas y relaciones de un dibujo, con quitar. Pura. */
export function htmlListaMedidas(e: { filas: readonly FilaMedida[]; libres: number; cota: string | null }): string {
  const fila = (f: FilaMedida) => {
    const v = valorDe(f);
    return `<li class="bl-medidas-fila"${f.id === e.cota ? ' aria-current="true"' : ''}${f.soloLee ? ' data-lee' : ''}><button type="button" class="bl-medidas-fila__cual" data-medida-acto="elegir" data-de="${escapar(f.id)}" data-prueba="medida-fila-${escapar(f.id)}"><span aria-hidden="true" class="bl-medidas-fila__signo">${f.signo}</span><span>${escapar(f.nombre)}</span>${v ? `<b>${f.soloLee ? `(${v})` : v}</b>` : ''}</button><button type="button" class="bl-medidas-fila__quitar" data-medida-acto="quitar" data-de="${escapar(f.id)}" data-prueba="medida-fila-${escapar(f.id)}-quitar" aria-label="Quitar ${escapar(f.nombre)}">✕</button></li>`;
  };
  return `<p class="bl-medidas-libres" data-libres="${e.libres}" data-prueba="medidas-libres">${textoLibres(e.libres)}</p>${e.filas.length ? `<ul class="bl-medidas-lista">${e.filas.map(fila).join('')}</ul>` : ''}`;
}

const htmlAviso = (a: AvisoMedida | null) => (a ? `<p class="bl-medidas__aviso" role="status" data-motivo="${a.motivo}" data-prueba="medidas-aviso">${escapar(a.texto)}</p>` : '');

/** La barra de abajo. Pura. */
export function htmlBarraMedidas(e: EstadoMedidas): string {
  const f = e.filas.find((x) => x.id === e.cota);
  const cuenta = `<small class="bl-medidas__libres">${textoLibres(e.libres)}</small>`;
  if (f) {
    const quitar = acto('quitar', 'Quitar', 'quitar', ` data-de="${escapar(f.id)}"`);
    const campo =
      f.valor === null || f.soloLee
        ? f.valor === null
          ? ''
          : `<b class="bl-medidas__leida">(${valorDe(f)})</b>`
        : `${acto('menos', '−', 'menos', ' aria-label="Menos 5 mm"')}<input type="text" inputmode="decimal" autocomplete="off" value="${cifra(f.valor)}" data-medida-campo data-prueba="medida-valor" aria-label="${escapar(f.nombre)}, en ${f.unidad === '°' ? 'grados' : 'mm'}"><span>${f.unidad}</span>${acto('mas', '＋', 'mas', ' aria-label="Más 5 mm"')}`;
    return `${htmlAviso(e.aviso)}<div class="bl-medidas__que"><strong>${f.signo} ${escapar(f.nombre)}</strong>${cuenta}</div><div class="bl-medidas__fila">${campo}${quitar}${acto('soltar', 'Listo', 'listo', '', ' bl-boton--primario')}</div>`;
  }
  if (!e.elegidos.length) return `${htmlAviso(e.aviso)}<div class="bl-medidas__que"><span>${e.filas.length ? (e.libres ? 'Lo azul todavía se jala. Toca algo para ponerle medida.' : 'Toca una medida para cambiarla.') : 'Jala un círculo, o toca algo para ponerle medida.'}</span>${cuenta}</div>`;
  const quienes = e.elegidos.map((x, i) => `<span class="bl-medidas__cosa" data-n="${i + 1}"><b>${i + 1}</b> ${escapar(x.nombre)}</span>`).join('');
  const botones = e.ofertas.map((o) => acto('poner', o.texto, `poner-${o.id}`, ` data-de="${o.id}"`)).join('');
  return `${htmlAviso(e.aviso)}<div class="bl-medidas__que">${quienes}${cuenta}</div>${e.sinOferta ? `<p class="bl-medidas__nada" data-prueba="medidas-sin-oferta">${e.sinOferta}</p>` : `<div class="bl-medidas__fila">${botones}</div>`}${e.nota ? `<p class="bl-medidas__nada" data-prueba="medidas-nota">${escapar(e.nota)}</p>` : ''}`;
}

/** Los toques de la barra y de las listas, vengan de donde vengan; `enPanel`, los de la sección del panel, con «Dibujar» cerrado. */
export function conectarMedidas(raiz: HTMLElement, m: () => MedidasDibujo | null, enPanel: (acto: 'elegir' | 'quitar', id: string) => void): void {
  raiz.addEventListener('click', (ev) => {
    const t = (ev.target as Element).closest<HTMLElement>('[data-medida-acto]');
    if (!t) return;
    const { medidaActo, de } = t.dataset;
    const x = m();
    if (!x) return void ((medidaActo === 'elegir' || medidaActo === 'quitar') && de !== undefined && enPanel(medidaActo, de));
    if (medidaActo === 'poner') x.poner(de as Parameters<MedidasDibujo['poner']>[0]);
    else if (medidaActo === 'elegir') x.elegirCota(de === x.cota ? null : de!);
    else if (medidaActo === 'quitar') x.quitar(de);
    else if (medidaActo === 'soltar') (x.soltar(), x.avisarDe(null));
    else x.sumar(medidaActo === 'mas' ? 1 : -1);
  });
}

export interface Tapada {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** El lugar más cercano a ese que no pisa los puestos ni queda bajo la hoja. Pura. */
export function lugarLibre(en: { x: number; y: number }, puestos: readonly { x: number; y: number }[], hoja: Tapada | null = null): { x: number; y: number } {
  const bajoHoja = (q: { x: number; y: number }) => !!hoja && q.x > hoja.left - 44 && q.x < hoja.right + 44 && q.y > hoja.top - 24 && q.y < hoja.bottom + 24;
  const libre = (q: { x: number; y: number }) => !puestos.some((o) => Math.abs(o.x - q.x) < 52 && Math.abs(o.y - q.y) < 40) && !bajoHoja(q);
  // Bajo la hoja se empieza en su orilla más cercana, la de la izquierda o la de arriba.
  const de = hoja && bajoHoja(en) ? (en.x - hoja.left <= en.y - hoja.top ? { x: hoja.left - 46, y: en.y } : { x: en.x, y: hoja.top - 26 }) : en;
  for (let k = 0; k <= 6; k++)
    for (const [dx, dy] of k ? [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [-1, -1]] : [[0, 0]]) {
      const q = { x: de.x + dx! * k * 24, y: de.y + dy! * k * 22 };
      if (libre(q)) return q;
    }
  return { ...de };
}

export class MedidasEnPantalla {
  private readonly capa: HTMLElement;
  private readonly svg: SVGSVGElement;
  private readonly barra: HTMLElement;
  private readonly trazos = new Map<string, SVGPolylineElement>();
  private readonly placas = new Map<string, HTMLButtonElement>();
  private firmaBarra = '';
  private firmaSenales = '';

  constructor(
    private readonly raiz: HTMLElement,
    private readonly m: MedidasDibujo,
  ) {
    this.capa = document.createElement('div');
    this.capa.className = 'bl-medidas-capa';
    this.capa.hidden = true;
    this.capa.innerHTML = '<svg><g class="bl-medidas-capa__trazos"></g><g class="bl-medidas-capa__lineas"></g></svg><div class="bl-medidas-capa__senales"></div>';
    this.svg = this.capa.querySelector('svg')!;
    // Debajo de las asas de «Dibujar».
    const asas = raiz.querySelector('.bl-dibujar-capa');
    if (asas) asas.before(this.capa);
    else raiz.append(this.capa);
    this.barra = document.createElement('section');
    this.barra.className = 'bl-medidas';
    this.barra.hidden = true;
    this.barra.dataset.prueba = 'medidas';
    this.barra.setAttribute('aria-label', 'Medidas del dibujo');
    const pie = asas?.querySelector('.bl-dibujar-pie');
    if (pie) pie.insertBefore(this.barra, pie.querySelector('.bl-dibujar-teclas'));
    else raiz.append(this.barra);
    this.barra.addEventListener('pointerdown', (ev) => ev.stopPropagation());
    this.barra.addEventListener('focusin', (ev) => ev.target instanceof HTMLInputElement && ev.target.select());
    this.barra.addEventListener('change', (ev) => ev.target instanceof HTMLInputElement && this.escribir(ev.target));
    this.barra.addEventListener('keydown', (ev) => {
      const i = ev.target;
      if (!(i instanceof HTMLInputElement)) return void ((ev.key === 'Enter' || ev.key === ' ') && ev.stopPropagation());
      ev.stopPropagation();
      if (ev.key === 'Enter') (ev.preventDefault(), this.escribir(i));
      else if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') (ev.preventDefault(), m.sumar(ev.key === 'ArrowUp' ? 1 : -1));
      else if (ev.key === 'Escape') (ev.preventDefault(), (i.value = i.defaultValue), i.blur(), m.subirNivel());
    });
  }

  private escribir(i: HTMLInputElement): void {
    if (i.value === i.defaultValue) return;
    const v = leerNumero(i.value);
    if (!this.m.escribir(v)) i.value = i.defaultValue;
  }

  /** La medida recién puesta: el campo, listo para escribir (sin abrir el teclado de la pantalla). */
  private pintarBarra(e: EstadoMedidas | null): void {
    this.barra.hidden = !e;
    if (!e) return void (this.firmaBarra = '');
    const html = htmlBarraMedidas(e);
    const d = this.barra.dataset;
    d.elegidos = String(e.elegidos.length);
    d.libres = String(e.libres);
    if (e.aviso) d.motivo = e.aviso.motivo;
    else delete d.motivo;
    if (html === this.firmaBarra) return;
    this.firmaBarra = html;
    const foco = this.barra.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.prueba : undefined;
    this.barra.innerHTML = html;
    if (foco === undefined) return;
    // Con el teclado, el foco sigue donde estaba, o pasa a lo que quedó: la medida nueva o el primer botón.
    const queda = this.barra.querySelector<HTMLElement>(`[data-prueba="${foco}"]`) ?? this.barra.querySelector<HTMLElement>('[data-prueba="medida-mas"], button');
    if (queda) queda.focus({ preventScroll: true });
    else document.getElementById('bl-lienzo')?.focus({ preventScroll: true });
  }

  /** Una vez por cuadro. `ver`: «Dibujar» está abierto; `barra`: no se está jalando ni trazando. */
  cuadro(ver: boolean, barra: boolean, asas: readonly { x: number; y: number }[] = []): void {
    const e = ver ? this.m.estado() : null;
    this.pintarBarra(barra ? e : null);
    const p = e && this.m.enPantalla();
    this.capa.hidden = !p;
    if (!p || !e) return;
    const n = (x: number) => x.toFixed(1);
    const sobran = new Set(this.trazos.keys());
    const grupo = this.svg.querySelector('.bl-medidas-capa__trazos')!;
    p.trazos.forEach((t, k) => {
      const clave = `${t.clave}#${p.trazos.slice(0, k).filter((x) => x.clave === t.clave).length}`;
      sobran.delete(clave);
      let x = this.trazos.get(clave);
      if (!x) {
        x = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
        x.setAttribute('class', 'bl-medible');
        // Con el teclado también se tocan: Tab pasa de una cosa a otra e Intro la elige.
        if (clave.endsWith('#0')) {
          x.setAttribute('tabindex', '0');
          x.setAttribute('role', 'button');
          const { parte } = t;
          x.addEventListener('keydown', (ev) => {
            // No es un `HTMLElement`: la entrada la toma por el fondo y mandaría el Tab al asa. Aquí el Tab es el del navegador.
            if (ev.key === 'Tab') ev.stopPropagation();
            if (ev.key !== 'Enter' && ev.key !== ' ') return;
            ev.preventDefault();
            ev.stopPropagation();
            this.m.tocar(parte);
          });
        }
        this.trazos.set(clave, x);
        grupo.append(x);
      }
      const pon = (a: string, v: string) => x.getAttribute(a) !== v && x.setAttribute(a, v);
      pon('points', [...t.px, ...(t.cerrado ? [t.px[0]!] : [])].map((q) => `${n(q.x)},${n(q.y)}`).join(' '));
      pon('data-que', t.deCara ? 'cara' : t.suelta ? 'suelto' : 'fijo');
      pon('data-tocada', String(t.tocada));
      pon('aria-label', `${t.nombre}${t.deCara ? '' : t.suelta ? ': se puede jalar' : ': ya tiene su medida'}`);
      pon('aria-pressed', String(t.tocada > 0));
    });
    for (const c of sobran) (this.trazos.get(c)!.remove(), this.trazos.delete(c));

    this.svg.querySelector('.bl-medidas-capa__lineas')!.innerHTML = p.marcas.map((m) => `${m.lineas.map(([a, b]) => `<line x1="${n(a.x)}" y1="${n(a.y)}" x2="${n(b.x)}" y2="${n(b.y)}"/>`).join('')}`).join('');
    const quedan = new Set(this.placas.keys());
    // Dos placas no se tapan, y las asas del dibujo elegido tampoco las tapan: se corre a donde quepa.
    const puestas: { x: number; y: number }[] = [...asas];
    const r = p.marcas.length ? this.raiz.querySelector('.bl-dibujar')?.getBoundingClientRect() : undefined;
    const hoja = r && r.width > 0 ? r : null;
    for (const m of p.marcas) {
      quedan.delete(m.id);
      let b = this.placas.get(m.id);
      if (!b) {
        b = document.createElement('button');
        b.type = 'button';
        b.className = 'bl-cota';
        b.dataset.medidaActo = 'elegir';
        b.dataset.de = m.id;
        b.dataset.prueba = `cota-${m.id}`;
        b.append(document.createElement('span'));
        b.addEventListener('pointerdown', (ev) => ev.stopPropagation());
        this.placas.set(m.id, b);
        this.capa.append(b);
      }
      const texto = b.firstElementChild!;
      if (texto.textContent !== m.texto) texto.textContent = m.texto;
      b.toggleAttribute('data-lee', m.soloLee);
      const f = e.filas.find((x) => x.id === m.id)!;
      const nombre = `${f.nombre}, ${cifra(f.valor!)} ${f.unidad}${m.soloLee ? ', solo para leer' : ''}`;
      if (b.getAttribute('aria-label') !== nombre) b.setAttribute('aria-label', nombre);
      if (e.cota === m.id) b.setAttribute('aria-current', 'true');
      else b.removeAttribute('aria-current');
      const q = lugarLibre(m.en, puestas, hoja);
      puestas.push(q);
      b.style.transform = `translate(${n(q.x)}px, ${n(q.y)}px) translate(-50%, -50%)`;
    }
    for (const id of quedan) (this.placas.get(id)!.remove(), this.placas.delete(id));

    // El número de lo tocado, junto a su trazo: no depende del color.
    const numeros = p.trazos.filter((t, k) => t.tocada && p.trazos.findIndex((x) => x.clave === t.clave) === k).map((t) => ({ n: t.tocada, en: t.px[t.cerrado ? Math.floor(t.px.length / 2) : 0]!, fin: t.px[t.cerrado ? Math.floor(t.px.length / 2) : 1]! }));
    const lugares: { x: number; y: number }[] = [];
    const deNumeros = numeros.map((x) => `<span class="bl-medible-num" data-n="${x.n}" aria-hidden="true" style="transform:translate(${n((x.en.x + x.fin.x) / 2)}px, ${n((x.en.y + x.fin.y) / 2)}px) translate(-50%, -50%)">${x.n}</span>`).join('');
    const senales = deNumeros + p.senales
      .map((s) => {
        const q = { x: s.en.x + 14, y: s.en.y - 14 };
        while (lugares.some((o) => Math.abs(o.x - q.x) < 24 && Math.abs(o.y - q.y) < 24)) q.x += 26;
        lugares.push(q);
        return `<span class="bl-senal-rel" aria-hidden="true" data-prueba="senal-${escapar(s.id)}" style="transform:translate(${n(q.x)}px, ${n(q.y)}px) translate(-50%, -50%)">${s.signo}</span>`;
      })
      .join('');
    if (senales !== this.firmaSenales) this.capa.querySelector('.bl-medidas-capa__senales')!.innerHTML = this.firmaSenales = senales;
  }
}
