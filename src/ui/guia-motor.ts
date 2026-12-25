// Nodo `guia-motor` (F17, D-152, `MotorChico.md` v2): la pantalla de la guía. Va en el hueco `guia` del panel derecho, con un problema, su porqué y su botón, la lista de las seis
// cosas y dos cifras; y sobre la escena, el aro del lugar donde va lo que falta. Solo dibuja la `VistaGuia` que le dan: no guarda nada del motor.
import type { BotonGuia, EstadoCosa, MarcaGuia, VistaGuia } from '../editor/motor-chico/vista-guia';
import type { Vec3 } from '../contratos/comunes';
import type { Cifra } from '../contratos/stats';
import { escapar, htmlCifra } from './cifras';
import { huecosDe } from './mesa';
import './guia-motor.css';

export interface DatosGuia {
  vista: VistaGuia;
  /** La masa del conjunto, en kg; null si no hay piezas. */
  masaKg: number | null;
  /** La pieza que la guía puso en la mano («la biela») y si entra con la medida que tiene; null con la mano vacía. */
  enMano: { nombre: string; entra: boolean } | null;
}

const MARCA: Record<EstadoCosa, string> = { hecho: '✓', ahora: '●', revisa: '●', suelta: '', falta: '' };
const DICE: Record<EstadoCosa, string> = { hecho: '', ahora: 'ahora', revisa: 'revisa', suelta: 'sin unir', falta: 'falta' };

const boton = (id: BotonGuia, texto: string, clase: string, tecla?: string) =>
  `<button type="button" class="bl-boton ${clase}" data-guia="${id}" data-prueba="guia-${id}">${escapar(texto)}${tecla ? ` <kbd>${tecla}</kbd>` : ''}</button>`;

/** El HTML de la guía. Los nombres que escribe quien arma llegan sin escapar y salen escapados. Pura. */
export function htmlGuia(d: DatosGuia): string {
  const { vista: v, enMano } = d;
  const m = v.motor;
  const esLa = enMano?.nombre.startsWith('la ');
  const texto = enMano
    ? !enMano.entra ? `<p class="bl-guia-texto">Así no entra. Cambia su medida con − y +, o arrástra${esLa ? 'la' : 'lo'} a otro lado.</p>` : `<p class="bl-guia-texto">${escapar(enMano.nombre[0]!.toUpperCase() + enMano.nombre.slice(1))} ya está en su lugar. Tóca${esLa ? 'la' : 'lo'} para dejar${esLa ? 'la' : 'lo'} ahí, o arrástra${esLa ? 'la' : 'lo'}.</p>`
    : `<p class="bl-guia-texto">${v.noCompleta ? `<b>No la puedo completar.</b> ${escapar(v.noCompleta)}` : escapar(v.texto)}</p>`;
  const botones = enMano
    ? ''
    : `${v.principal ? boton(v.principal.id, v.principal.texto, 'bl-boton--primario bl-guia-accion', 'Q') : ''}${v.secundarias.map((s) => boton(s.id, s.texto, s.id === 'volante' ? 'bl-guia-otra bl-guia-otra--suave' : 'bl-guia-otra', s.id === 'completar' ? 'Mayús Q' : undefined)).join('')}`;
  const potencia = {
    nombre: 'Potencia',
    valor: v.potenciaKW,
    unidad: 'kW',
    decimales: 1,
    estimada: false,
    queLaMueve: v.potenciaKW === null ? 'Sube con más diámetro y más carrera.' : 'Sube con más diámetro, más carrera o más cilindros.',
    ...(v.potenciaKW === null ? { motivo: 'sale cuando el motor gire' } : {}),
  } as Cifra;
  const masa = { nombre: 'Masa del conjunto', valor: d.masaKg, unidad: 'kg', decimales: 1, estimada: false, queLaMueve: 'Sube con cada pieza y con medidas más grandes.', ...(d.masaKg === null ? { motivo: 'todavía no hay piezas' } : {}) } as Cifra;
  return `<header class="bl-guia-cabeza"><h2>Guía del motor</h2><span class="bl-guia-cuenta">${m ? `Motor ${m.cual} de ${m.de} · ` : ''}${v.hechas} de 6</span></header>
    <section class="bl-guia-ahora" data-tono="${v.tono}" aria-live="polite">
      <h3>${v.tono === 'listo' ? '<span aria-hidden="true">✓</span> ' : ''}${escapar(v.titulo)}</h3>${texto}${botones}
    </section>
    ${m ? boton('otro-motor', `Ver el motor ${m.otro}`, 'bl-guia-otra') : ''}
    <ul class="bl-guia-lista" aria-label="Las seis cosas del motor">${v.lista.map((c) => `<li data-estado="${c.estado}"><span class="bl-guia-marca" aria-hidden="true">${MARCA[c.estado]}</span>${c.nombre}<small>${DICE[c.estado] || '<span class="bl-solo-lector">hecho</span>'}</small></li>`).join('')}</ul>
    <div class="bl-guia-cifras">${htmlCifra(masa, { clase: 'bl-stats__fila' })}${htmlCifra(potencia, { clase: 'bl-stats__fila' })}</div>`;
}

/** Los aros sobre la escena: dónde va lo que falta y qué estorba. Los usa también el kit (`kit.ts`). */
export class Lugares {
  private readonly capa = document.createElement('div');
  private marcas: MarcaGuia[] = [];

  constructor(raiz: HTMLElement) {
    this.capa.className = 'bl-lugares';
    this.capa.setAttribute('aria-hidden', 'true');
    raiz.append(this.capa);
  }

  poner(marcas: MarcaGuia[]): void {
    this.marcas = marcas;
    this.capa.innerHTML = marcas.map((m) => `<div class="bl-lugar${m.estorba ? ' bl-lugar--estorba' : ''}"><span class="bl-lugar-aro">${m.estorba ? '✕' : ''}</span><span class="bl-lugar-texto">${escapar(m.texto)}</span></div>`).join('');
  }

  seguir(aPantalla: (p: Vec3) => { x: number; y: number }): void {
    this.marcas.forEach((m, i) => {
      const { x, y } = aPantalla(m.punto);
      (this.capa.children[i] as HTMLElement).style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    });
  }
}

export class PantallaGuia {
  private readonly cajas: HTMLElement[];
  private readonly lugares: Lugares;
  private firma = '';

  constructor(
    private readonly raiz: HTMLElement,
    hacer: (b: BotonGuia) => void,
  ) {
    this.lugares = new Lugares(raiz);
    this.cajas = huecosDe(raiz, 'guia').map((hueco) => {
      const caja = document.createElement('div');
      caja.className = 'bl-guia';
      caja.dataset.prueba = 'guia-motor';
      caja.addEventListener('click', (e) => {
        const b = (e.target as Element).closest<HTMLElement>('[data-guia]');
        if (b) hacer(b.dataset.guia as BotonGuia);
      });
      hueco.addEventListener('pointerdown', (e) => e.stopPropagation());
      return caja;
    });
  }

  /** ¿Está la guía en la página? */
  get visible(): boolean {
    return this.firma !== '';
  }

  mostrar(d: DatosGuia | null, enMesa = false): void {
    const firma = d ? JSON.stringify([d, enMesa]) : '';
    if (firma === this.firma) return;
    this.firma = firma;
    const huecos = huecosDe(this.raiz, 'guia');
    for (const [i, caja] of this.cajas.entries()) {
      const hueco = huecos[i]!;
      const aqui = !!d && !!hueco.closest('.bl-mesa-panel') === enMesa;
      if (!aqui) {
        caja.remove();
        continue;
      }
      const conFoco = caja.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.guia : undefined;
      caja.innerHTML = htmlGuia(d);
      caja.dataset.codigo = d.vista.codigo;
      caja.dataset.completar = d.vista.noCompleta ? 'no' : d.vista.completa ? 'si' : '';
      caja.dataset.motor = String(d.vista.motor?.cual ?? 1);
      if (!caja.isConnected) hueco.append(caja);
      // Quien va con el teclado sigue en el botón que manda.
      if (conFoco) caja.querySelector<HTMLElement>('.bl-guia-accion')?.focus({ preventScroll: true });
    }
    const v = d?.vista;
    this.lugares.poner(v && !d.enMano ? v.marcas : []);
    for (const b of this.raiz.querySelectorAll<HTMLElement>('.bl-paleta [data-pieza]')) b.classList.toggle('bl-herramienta--sigue', !!v?.sigue && b.dataset.pieza === v.sigue);
  }

  seguir(aPantalla: (p: Vec3) => { x: number; y: number }): void {
    this.lugares.seguir(aPantalla);
  }
}
