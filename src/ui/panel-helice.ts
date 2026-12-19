// Nodo `interfaz-informacion` (F13, BL-VR-16): la hoja «Ajustar · Hélice» (`Helice.md` HE3 y HE4). Diámetro y paso con barras de 44 px (− / + y flechas),
// «Más (2)» con los dos en mm, la cifra «Empuje en el agua» con qué la sube o la baja y, sin motor, «—» con la línea `warn` y el botón «Unir al motor».
// Va dentro de la hoja de Ajustar (la de `panel-motor.ts`), antes de Material; la placa de lo elegido flota sobre la hélice en la escena.
// Lo que se muestra lo arma `estadoHojaHelice` (puro); el HTML, `htmlHojaHelice` (puro). Los cambios los aplica el taller (`src/editor/taller/ajustar.ts`).
import './helice.css';
import type { BuscarDef } from '../vehiculo/geometria';
import type { HelicePieza } from '../contratos/catalogo';
import type { Uid } from '../contratos/comunes';
import type { Cifra } from '../contratos/stats';
import type { GrafoVehiculo, SentidoHelice } from '../contratos/vehiculo';
import { SENTIDOS_HELICE } from '../contratos/vehiculo';
import { heliceDePieza, PASO_AJUSTE_HELICE_M, RANGOS_HELICE, sentidoDeHelice } from '../catalogo/helice';
import { cifraEmpujeEnAgua } from '../fisica/helice';
import { escapar, formatear } from './cifras';

export type CampoHelice = keyof HelicePieza;

/** Lo que muestra la hoja. */
export interface EstadoHojaHelice {
  uid: Uid;
  /** El diámetro y el paso que se ven (la vista previa mientras se arrastra, o los de la pieza). */
  helice: HelicePieza;
  rangos: typeof RANGOS_HELICE;
  /** «Empuje en el agua» con lo que se ve; `antes`, con lo aplicado, solo mientras hay vista previa. */
  empuje: Cifra;
  antes: Cifra | null;
  /** El motor que la mueve (unido a ella), o null. */
  motor: { uid: Uid; nombre: string } | null;
  /** Sin motor: el Motor eléctrico más cercano del vehículo, para «Unir al motor»; null si no hay ninguno. */
  motorParaUnir: { uid: Uid; nombre: string } | null;
  /** HE4: la línea `warn` sin motor («Ningún motor la mueve…»), o null. */
  aviso: string | null;
  /** La placa de lo elegido: «Hélice · Ø 0,30 m · paso 0,25 m», o «Hélice · sin motor · 0 N». */
  placa: string;
  /** Un recorte al aplicar («Fuera de rango: …»), o null. */
  recorte: string | null;
  /** BL-T13-ARREGLOS (resto de BL-VR-16): hacia dónde gira, mirada desde atrás (`derecha` si la pieza no trae). */
  sentido: SentidoHelice;
}

/** BL-T13-ARREGLOS: cómo se nombra cada sentido en la hoja. */
export const NOMBRE_SENTIDO: Record<SentidoHelice, string> = { derecha: '↻ Derecha', izquierda: '↺ Izquierda' };
export const QUE_MUEVE_SENTIDO = 'Hacia dónde gira, mirada desde atrás. El empuje es el mismo; con dos hélices, una a cada lado evita que el barco tuerza.';

export const TEXTO_SIN_MOTOR =
  'Ningún motor la mueve. Gira con el motor, como una rueda: conéctala al Motor eléctrico con «Unir al motor» o con Conectar. Sin eso, empuja 0 N.';
export const NOTA_HELICE = 'Empuja solo bajo el agua; fuera, 0 N. Más diámetro o más paso empujan más pero piden más par al motor.';

const TEXTOS: Record<CampoHelice, { nombre: string; queLaMueve: string }> = {
  diametroM: { nombre: 'Diámetro', queLaMueve: 'El ancho del disco de las palas. Más diámetro empuja más (a la cuarta potencia) y pide más par al motor.' },
  pasoM: { nombre: 'Paso', queLaMueve: 'Lo que avanzaría en una vuelta sin resbalar. Más paso empuja más y va más rápido, pero pide más par al motor.' },
};
const CAMPOS: CampoHelice[] = ['diametroM', 'pasoM'];

const m2 = (x: number) => formatear(x, 2);

/** Los motores (eléctricos, categoría `motor`) unidos a la hélice por cualquier unión: los que le dan par en la prueba (`simulacion.ts`). Pura. */
export function motoresDeHelice(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid): Uid[] {
  const r: Uid[] = [];
  for (const u of grafo.uniones) {
    const otro = u.a.pieza === uid ? u.b.pieza : u.b.pieza === uid ? u.a.pieza : null;
    const p = otro !== null ? grafo.piezas.find((x) => x.uid === otro) : undefined;
    if (p && def(p.tipo)?.categoria === 'motor' && !r.includes(p.uid)) r.push(p.uid);
  }
  return r;
}

/** El Motor eléctrico del vehículo más cerca de la hélice (para «Unir al motor»), o null. Pura. */
export function motorMasCercano(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid): Uid | null {
  const h = grafo.piezas.find((x) => x.uid === uid);
  if (!h) return null;
  let mejor: Uid | null = null;
  let dMin = Infinity;
  for (const p of grafo.piezas) {
    if (def(p.tipo)?.categoria !== 'motor') continue;
    const d = Math.hypot(p.posicion[0] - h.posicion[0], p.posicion[1] - h.posicion[1], p.posicion[2] - h.posicion[2]);
    if (d < dMin) (dMin = d), (mejor = p.uid);
  }
  return mejor;
}

/** El giro máximo del motor que la mueve, en rpm (el de su ficha), o null sin motor. Pura. */
export function rpmDeHelice(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid): number | null {
  let rpm: number | null = null;
  for (const m of motoresDeHelice(grafo, def, uid)) {
    const p = grafo.piezas.find((x) => x.uid === m)!;
    const v = def(p.tipo)?.stats.find((s) => s.clave === 'rpmMax')?.valor;
    if (typeof v === 'number' && v > 0) rpm = rpm === null ? v : Math.min(rpm, v);
  }
  return rpm;
}

/** La placa de lo elegido (HE3, HE4). Pura. */
export function textoPlacaHelice(h: HelicePieza, conMotor: boolean): string {
  return conMotor ? `Hélice · Ø ${m2(h.diametroM)} m · paso ${m2(h.pasoM)} m` : 'Hélice · sin motor · 0 N';
}

/** Lo que muestra la hoja para la hélice `uid`, con `previa` (lo que se arrastra, sin aplicar) si hay. null si `uid` no es una hélice. Pura. */
export function estadoHojaHelice(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid, previa: HelicePieza | null = null, recorte: string | null = null): EstadoHojaHelice | null {
  const p = grafo.piezas.find((x) => x.uid === uid);
  const d = p ? def(p.tipo) : undefined;
  const aplicada = p ? heliceDePieza(p, d) : undefined;
  if (!p || !d || !aplicada) return null;
  const helice = previa ?? aplicada;
  const rpm = rpmDeHelice(grafo, def, uid);
  const motores = motoresDeHelice(grafo, def, uid);
  const nombre = (u: Uid) => def(grafo.piezas.find((x) => x.uid === u)?.tipo ?? '')?.nombre ?? u;
  const motor = motores[0] ? { uid: motores[0], nombre: nombre(motores[0]) } : null;
  const cercano = motor ? null : motorMasCercano(grafo, def, uid);
  const empuje = cifraEmpujeEnAgua(helice, rpm);
  const distinta = previa !== null && (previa.diametroM !== aplicada.diametroM || previa.pasoM !== aplicada.pasoM);
  return {
    uid,
    helice,
    rangos: RANGOS_HELICE,
    empuje: motor ? { ...empuje, queLaMueve: `${empuje.queLaMueve} A ${formatear(rpm, 0)} rpm del ${motor.nombre}, con el barco quieto.` } : empuje,
    antes: distinta ? cifraEmpujeEnAgua(aplicada, rpm) : null,
    motor,
    motorParaUnir: cercano ? { uid: cercano, nombre: nombre(cercano) } : null,
    aviso: motor ? null : TEXTO_SIN_MOTOR,
    placa: textoPlacaHelice(helice, motor !== null),
    recorte,
    sentido: sentidoDeHelice(p),
  };
}

/** El valor de una cifra con su unidad, «≈» si es estimada, o «—» con su motivo. Pura. */
export function textoCifra(c: Cifra): string {
  if (c.valor === null) return `— (${c.motivo ?? 'sin dato'})`;
  return `${c.estimada ? '≈ ' : ''}${formatear(c.valor, c.decimales)} ${c.unidad}`;
}

/** La hoja como HTML (sin la cabecera, que es la de Ajustar). Pura: las pruebas la leen tal cual se dibuja. */
export function htmlHojaHelice(e: EstadoHojaHelice): string {
  const filas = CAMPOS.map((k) => {
    const t = TEXTOS[k];
    const [min, max] = e.rangos[k];
    return `<div class="bl-helice__barra" data-campo-helice="${k}" title="${escapar(t.queLaMueve)}">
      <label class="bl-helice__linea" for="bl-helice-${k}"><span>${t.nombre}</span><span class="bl-helice__valor" data-prueba="helice-${k}">${m2(e.helice[k])} m</span></label>
      <button type="button" class="bl-boton bl-helice__paso" data-helice-paso="-1" aria-label="Menos ${t.nombre.toLowerCase()}">−</button>
      <input id="bl-helice-${k}" type="range" class="bl-helice__deslizador" min="${min}" max="${max}" step="${PASO_AJUSTE_HELICE_M}" value="${e.helice[k]}" aria-label="${t.nombre} (m)" aria-valuetext="${m2(e.helice[k])} m" />
      <button type="button" class="bl-boton bl-helice__paso" data-helice-paso="1" aria-label="Más ${t.nombre.toLowerCase()}">+</button>
    </div>`;
  }).join('');
  const mm = CAMPOS.map((k) => {
    const [min, max] = e.rangos[k];
    return `<label class="bl-helice__mm">${TEXTOS[k].nombre} <span><input type="number" inputmode="numeric" data-helice-mm="${k}" min="${Math.round(min * 1000)}" max="${Math.round(max * 1000)}" step="1" value="${Math.round(e.helice[k] * 1000)}" aria-label="${TEXTOS[k].nombre} en mm" /> mm</span></label>`;
  }).join('');
  const c = e.empuje;
  const cifra = `<p class="bl-helice__cifra" data-prueba="helice-empuje" title="${escapar(c.queLaMueve)}"><span>${escapar(c.nombre)}</span><b>${escapar(textoCifra(c))}</b>${
    e.antes ? `<small data-prueba="helice-empuje-antes">antes ${escapar(textoCifra(e.antes))}</small>` : ''
  }<small class="bl-helice__que">${escapar(c.queLaMueve)}</small></p>`;
  const aviso = e.aviso
    ? `<p class="bl-ayuda--warn bl-helice__aviso" role="status" data-prueba="helice-sin-motor"><b>Ningún motor la mueve.</b> ${escapar(e.aviso.replace(/^Ningún motor la mueve\. /, ''))}</p>${
        e.motorParaUnir
          ? `<button type="button" class="bl-boton bl-boton--primario bl-helice__unir" data-prueba="helice-unir-motor">Unir al ${escapar(e.motorParaUnir.nombre)}</button>`
          : `<p class="bl-helice__nota">Pon un Motor eléctrico en el vehículo para moverla.</p>`
      }`
    : '';
  const sentido = `<div class="bl-helice__sentido" role="radiogroup" aria-label="Sentido de giro" title="${escapar(QUE_MUEVE_SENTIDO)}"><span>Sentido de giro</span>${SENTIDOS_HELICE.map(
    (x) => `<button type="button" role="radio" class="bl-boton bl-helice__sentido-opcion" data-helice-sentido="${x}" aria-checked="${e.sentido === x}">${NOMBRE_SENTIDO[x]}</button>`,
  ).join('')}</div>`;
  const recorte = e.recorte ? `<p class="bl-helice__recorte" role="status" data-prueba="helice-recorte">${escapar(e.recorte)}</p>` : '';
  return `<h4 class="bl-helice__titulo">Cuánto empuja en el agua</h4>${cifra}${aviso}${filas}${sentido}${recorte}<p class="bl-helice__nota">${escapar(NOTA_HELICE)}</p>
    <details class="bl-helice__mas" data-prueba="helice-mas"><summary class="bl-boton">Más (2) · en mm</summary><div class="bl-helice__mm-filas">${mm}</div></details>`;
}

export interface AccionesPanelHelice {
  previsualizar(campo: CampoHelice, valor: number): void;
  aplicar(campo: CampoHelice, valor: number): void;
  unirAlMotor(): void;
  /** BL-T13-ARREGLOS: elegir el sentido de giro (un paso de deshacer). */
  sentido?(s: SentidoHelice): void;
}

/**
 * La sección de la hélice dentro de la hoja de Ajustar y la placa sobre la hélice. `actualizar(null)` la esconde. `posicionPlaca` da dónde dibujar la placa
 * (en px del lienzo) o null.
 */
export class PanelHelice {
  private readonly seccion: HTMLElement;
  private readonly placa: HTMLElement;
  private estado: EstadoHojaHelice | null = null;
  private arrastrando = false;
  private cuadro = 0;

  constructor(
    private readonly raiz: HTMLElement,
    private readonly acciones: AccionesPanelHelice,
    private readonly posicionPlaca: (uid: Uid) => { x: number; y: number } | null,
  ) {
    this.seccion = document.createElement('section');
    this.seccion.className = 'bl-forma__seccion bl-helice';
    this.seccion.dataset.prueba = 'seccion-helice';
    this.seccion.dataset.seccion = 'helice';
    this.seccion.setAttribute('aria-label', 'Ajustar · Hélice');
    this.seccion.hidden = true;
    this.placa = document.createElement('div');
    this.placa.className = 'bl-helice__placa';
    this.placa.dataset.prueba = 'placa-helice';
    this.placa.setAttribute('aria-hidden', 'true');
    this.placa.hidden = true;
    raiz.appendChild(this.placa);
    this.seccion.addEventListener('input', (ev) => {
      const t = ev.target as HTMLInputElement;
      const k = t.closest<HTMLElement>('[data-campo-helice]')?.dataset.campoHelice as CampoHelice | undefined;
      if (k && t.type === 'range') {
        this.arrastrando = true;
        this.acciones.previsualizar(k, Number(t.value));
      }
    });
    this.seccion.addEventListener('change', (ev) => {
      const t = ev.target as HTMLInputElement;
      const k = t.closest<HTMLElement>('[data-campo-helice]')?.dataset.campoHelice as CampoHelice | undefined;
      if (k && t.type === 'range') {
        this.arrastrando = false;
        this.acciones.aplicar(k, Number(t.value));
      }
      const mm = t.dataset.heliceMm as CampoHelice | undefined;
      if (mm && t.value !== '') this.acciones.aplicar(mm, Number(t.value) / 1000);
    });
    this.seccion.addEventListener('click', (ev) => {
      const b = (ev.target as HTMLElement).closest<HTMLElement>('button');
      if (!b || !this.estado) return;
      if (b.dataset.prueba === 'helice-unir-motor') return this.acciones.unirAlMotor();
      if (b.dataset.heliceSentido) return this.acciones.sentido?.(b.dataset.heliceSentido === 'izquierda' ? 'izquierda' : 'derecha');
      const k = b.closest<HTMLElement>('[data-campo-helice]')?.dataset.campoHelice as CampoHelice | undefined;
      if (k && b.dataset.helicePaso) this.acciones.aplicar(k, this.estado.helice[k] + Number(b.dataset.helicePaso) * PASO_AJUSTE_HELICE_M);
    });
    // Al soltar la barra sin cambiar el valor (o con el dedo que sale), la vista previa se va.
    this.seccion.addEventListener('pointercancel', () => this.soltar());
    window.addEventListener('blur', () => this.soltar());
  }

  private soltar(): void {
    if (!this.arrastrando || !this.estado) return;
    this.arrastrando = false;
    const k = this.seccion.querySelector<HTMLElement>('[data-campo-helice] input:focus')?.closest<HTMLElement>('[data-campo-helice]')?.dataset.campoHelice as CampoHelice | undefined;
    if (k) this.acciones.aplicar(k, this.estado.helice[k]);
  }

  /** La hoja donde va: la de Ajustar (antes de Material), o la raíz si aún no está. */
  private montar(): void {
    const hoja = this.raiz.querySelector<HTMLElement>('[data-prueba="panel-motor"]');
    const antes = hoja?.querySelector<HTMLElement>('[data-seccion="material"]');
    if (antes && this.seccion.nextElementSibling !== antes) antes.before(this.seccion);
    else if (!hoja && !this.seccion.isConnected) this.raiz.appendChild(this.seccion);
  }

  actualizar(e: EstadoHojaHelice | null): void {
    this.estado = e;
    if (!e) {
      this.seccion.hidden = true;
      this.placa.hidden = true;
      cancelAnimationFrame(this.cuadro);
      return;
    }
    this.montar();
    const foco = document.activeElement instanceof HTMLElement && this.seccion.contains(document.activeElement) ? document.activeElement : null;
    const clave = foco ? (foco.closest<HTMLElement>('[data-campo-helice]')?.dataset.campoHelice ?? foco.dataset.heliceMm ?? foco.dataset.prueba ?? null) : null;
    const sentidoFoco = foco?.dataset.heliceSentido ? (foco.getAttribute('aria-checked') === 'true' ? e.sentido : foco.dataset.heliceSentido) : null;
    const paso = foco?.dataset.helicePaso ?? null;
    const abierto = this.seccion.querySelector('details')?.open ?? false;
    if (this.arrastrando && foco instanceof HTMLInputElement && foco.type === 'range') {
      // Mientras se arrastra no se rehace la barra (se perdería el dedo): solo las cifras.
      const nueva = document.createElement('div');
      nueva.innerHTML = htmlHojaHelice(e);
      for (const sel of ['[data-prueba="helice-empuje"]', '[data-prueba="helice-diametroM"]', '[data-prueba="helice-pasoM"]']) {
        const a = this.seccion.querySelector(sel);
        const b = nueva.querySelector(sel);
        if (a && b) a.replaceWith(b);
      }
    } else {
      this.seccion.innerHTML = htmlHojaHelice(e);
      const d = this.seccion.querySelector('details');
      if (d) d.open = abierto;
      if (sentidoFoco) this.seccion.querySelector<HTMLElement>(`[data-helice-sentido="${sentidoFoco}"]`)?.focus();
      else if (clave) {
        const vuelta = paso
          ? this.seccion.querySelector<HTMLElement>(`[data-campo-helice="${clave}"] [data-helice-paso="${paso}"]`)
          : (this.seccion.querySelector<HTMLElement>(`[data-campo-helice="${clave}"] input`) ??
            this.seccion.querySelector<HTMLElement>(`[data-helice-mm="${clave}"]`) ??
            this.seccion.querySelector<HTMLElement>(`[data-prueba="${clave}"]`));
        vuelta?.focus();
      }
    }
    this.seccion.hidden = false;
    this.placa.textContent = e.placa;
    this.placa.classList.toggle('bl-helice__placa--sin-motor', e.motor === null);
    this.seguirPlaca();
  }

  /** La placa sigue a la hélice mientras la hoja está abierta (la cámara se mueve). */
  private seguirPlaca(): void {
    cancelAnimationFrame(this.cuadro);
    const paso = () => {
      if (!this.estado) return;
      const p = this.posicionPlaca(this.estado.uid);
      this.placa.hidden = !p;
      if (p) this.placa.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px) translate(-50%, calc(-100% - 28px))`;
      this.cuadro = requestAnimationFrame(paso);
    };
    paso();
  }
}
