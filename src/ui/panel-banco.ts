// Nodo `interfaz-informacion` (F6; contrato visual `BancoMotor.md`, `PanelBanco.md` v2): la hoja del banco con pestañas Motor, Dinamómetro y Reloj.
// Solo salen las pestañas que aplican a lo anclado (motor de cilindros → Motor y Dinamómetro; escape → Reloj); sin ninguna, la hoja no se muestra
// y el banco queda como antes (la tabla de ejes en el HUD). Los controles se arman una vez; cada 100 ms solo cambian las cifras, la curva y las líneas.
// Todo control es un botón o un deslizador: funciona con teclado (Tab, Enter, flechas) y con toque. P y [ ] llegan por `src/entrada/`.
import type { PuntoCurvaMotor } from '../contratos/catalogo';
import type { Cifra } from '../contratos/stats';
import { escapar, formatear } from './cifras';
import { htmlCurvaMotor } from './curva-motor';
import './banco.css';

export type PestanaBanco = 'motor' | 'dino' | 'reloj';
export type VistaMotorUI = 'real' | 'lenta' | 'pausa';
export type SeccionMotorUI = 'cilindro' | 'bancada' | 'todo';
export type FrenoUI = 'libre' | 'mano' | 'barrido';

export interface EstadoPanelBanco {
  pestanas: PestanaBanco[];
  motor?: {
    vista: VistaMotorUI;
    seccion: SeccionMotorUI;
    cilindro: number;
    cilindros: number;
    bancadas: number;
    /** La barra «Acelerador», de 0 a 1. */
    acelerador: number;
    rpm: number;
    /** Línea de la pausa: «Cilindro 2 · cigüeñal 135° · pistón a 62 mm del punto muerto superior · biela a 12°». */
    lineaPausa: string | null;
    detonacion: { nivel: 'ninguna' | 'leve' | 'fuerte'; texto: string };
    /** F17: armado a mano (se ve por sus propias piezas): sin «Un cilindro / Todo el motor». */
    armado?: boolean;
    /** F17: el banco se abrió con un conjunto: probarlo no cambia el vehículo. */
    deConjunto?: boolean;
    /** F17 (B2): el tope de giro, en rpm, y por qué. Sin vista lenta ni pausa: lo mueve la física. */
    tope?: { rpm: number; porque: string };
  };
  dino?: {
    freno: FrenoUI;
    cargaNm: number;
    cargaMaxNm: number;
    cifras: Cifra[];
    curva: PuntoCurvaMotor[];
    medida: PuntoCurvaMotor[];
    rpmMax: number;
    rpmAhora: number | null;
    barriendo: null | { hechos: number; total: number };
    /** «Barrer 1 000 → 7 000 rpm» */
    textoBarrer: string;
    /** «Medida contra calculada: máx. 0,9 % a 7 000 rpm (13 puntos)», o null sin puntos. */
    comparacion: string | null;
    aviso: null | { clase: 'warn' | 'worse'; titulo: string; detalle: string };
    sinCombustible: boolean;
  };
  reloj?: { cifras: Cifra[]; linea: string };
}

export interface AccionesPanelBanco {
  fijarAcelerador(v: number, fuente: 'toque' | 'raton' | 'teclado'): void;
  fijarVista(v: VistaMotorUI): void;
  fijarSeccion(s: SeccionMotorUI): void;
  elegirCilindro(i: number): void;
  /** ◀ y ▶ de la pausa: van por la entrada como `bancoAtras15` y `bancoAdelante15`. */
  mover15(sentido: -1 | 1): void;
  fijarFreno(f: FrenoUI): void;
  fijarCarga(nm: number): void;
  barrer(): void;
  parar(): void;
  /** «Ajustar el péndulo en el taller»: vuelve al taller (probar no cambia el grafo, D-11). */
  ajustarPendulo(): void;
}

const NOMBRE_PESTANA: Record<PestanaBanco, string> = { motor: 'Motor', dino: 'Dinamómetro', reloj: 'Reloj' };

function el<T extends HTMLElement>(raiz: ParentNode, sel: string): T {
  const e = raiz.querySelector<T>(sel);
  if (!e) throw new Error(`falta ${sel}`);
  return e;
}

/** Una cifra con unidad y su «qué la sube o la baja» (o «—» con su motivo). */
export function htmlCifraBanco(c: Cifra): string {
  const valor = c.valor === null ? '—' : formatear(c.valor, c.decimales);
  const detalle = c.valor === null ? (c.motivo ?? '') : c.queLaMueve;
  return `<div class="bl-banco6__cifra" data-mueve="${escapar(c.queLaMueve)}" title="${escapar(c.queLaMueve)}">
    <span class="bl-banco6__nombre">${escapar(c.nombre)}</span>
    <span class="bl-banco6__valor"><span class="bl-banco6__numero">${valor}</span> <span class="bl-banco6__unidad">${escapar(c.unidad)}</span></span>
    <small class="bl-banco6__mueve">${escapar(detalle)}</small></div>`;
}

const seg = (grupo: string, opciones: [string, string, string?][]) =>
  `<div class="bl-banco6__seg" role="radiogroup" data-grupo="${grupo}">${opciones
    .map(([id, texto, aria]) => `<button type="button" class="bl-boton bl-banco6__op" role="radio" aria-checked="false" data-${grupo}="${id}" data-prueba="${grupo}-${id}"${aria ? ` aria-label="${aria}"` : ''}>${texto}</button>`)
    .join('')}</div>`;

const barra = (id: string, nombre: string, unidad: string, max: number, paso: number) => `<div class="bl-forma__fila bl-banco6__barra" data-barra="${id}">
    <div class="bl-forma__linea"><span class="bl-forma__nombre">${nombre}</span><span class="bl-forma__valor"><span class="bl-forma__numero" data-campo="${id}-valor">0</span> <span class="bl-forma__unidad">${unidad}</span></span></div>
    <button type="button" class="bl-boton bl-forma__paso bl-forma__menos" data-paso-${id}="-1" aria-label="Menos ${nombre.toLowerCase()}">−</button>
    <input type="range" class="bl-forma__deslizador" data-prueba="${id}" min="0" max="${max}" step="${paso}" value="0" aria-label="${nombre} (${unidad})" />
    <button type="button" class="bl-boton bl-forma__paso bl-forma__mas" data-paso-${id}="1" aria-label="Más ${nombre.toLowerCase()}">+</button>
  </div>`;

export class PanelBanco {
  readonly caja: HTMLElement;
  private estado: EstadoPanelBanco | null = null;
  private pestana: PestanaBanco = 'motor';
  private firmaCurva = '';
  /** Lo último pedido con − y + (no se espera al próximo repintado: dos toques seguidos suman dos pasos). */
  private acelLocal = 0;
  private cargaLocal = 0;

  constructor(
    raiz: HTMLElement,
    private readonly acciones: AccionesPanelBanco,
  ) {
    this.caja = document.createElement('aside');
    this.caja.className = 'bl-banco6';
    this.caja.dataset.prueba = 'panel-banco-f6';
    this.caja.hidden = true;
    this.caja.setAttribute('aria-label', 'Banco de pruebas: motor, dinamómetro y reloj');
    this.caja.innerHTML = `
      <div class="bl-banco6__tabs" role="tablist" aria-label="Qué mirar en el banco">${(['motor', 'dino', 'reloj'] as PestanaBanco[])
        .map((p) => `<button type="button" class="bl-boton bl-banco6__tab" role="tab" aria-selected="false" data-tab="${p}" data-prueba="tab-${p}">${NOMBRE_PESTANA[p]}</button>`)
        .join('')}</div>
      <section class="bl-banco6__motor bl-banco__motor" data-pestana="motor" role="tabpanel" hidden>
        <p class="bl-banco6__aviso" data-campo="m-aviso" role="status"></p>
        <p class="bl-banco6__aviso" data-campo="m-tope" data-prueba="aviso-tope" data-nivel="warn" role="status" hidden></p>
        <div class="bl-banco6__fila" data-fila="seccion"><span class="bl-banco6__etq">Sección</span>${seg('seccion', [['cilindro', 'Un cilindro'], ['bancada', 'Una bancada'], ['todo', 'Todo el motor']])}</div>
        <div class="bl-banco6__fila" data-campo="m-cil"><button type="button" class="bl-boton bl-banco6__flecha" data-cil="-1" aria-label="Cilindro anterior">‹</button><span data-campo="m-cil-texto" data-prueba="cilindro-elegido">Cil. 1</span><button type="button" class="bl-boton bl-banco6__flecha" data-cil="1" aria-label="Cilindro siguiente">›</button></div>
        <div class="bl-banco6__fila" data-fila="vista"><span class="bl-banco6__etq">Vista</span>${seg('vista', [['real', 'Real'], ['lenta', '⅟₁₆', 'Vista a un dieciseisavo'], ['pausa', '❚❚', 'Pausa (P)']])}</div>
        <div class="bl-banco6__fila" data-campo="m-pausa"><button type="button" class="bl-boton bl-banco6__flecha" data-mover="-1" data-prueba="pausa-atras" aria-label="15° atrás ([)">◀ 15°</button><button type="button" class="bl-boton bl-banco6__flecha" data-mover="1" data-prueba="pausa-adelante" aria-label="15° adelante (])">15° ▶</button></div>
        <p class="bl-banco6__nota" data-campo="m-nota" data-prueba="nota-motor"></p>
        <p class="bl-banco6__nota" data-campo="m-conjunto" data-prueba="nota-conjunto" hidden>Verlo girar no cambia tu vehículo. Esc vuelve a donde estabas.</p>
        ${barra('acelerador', 'Acelerador', '%', 100, 5)}
        <small class="bl-banco6__mueve">Sube el giro y el par del motor; sin carga, el motor sube de rpm hasta su tope. W y S también aceleran.</small>
        <p class="bl-banco6__teclas" data-prueba="guia-teclas">W S Acelerador · P Pausa · [ ] ±15° · C Cámara</p>
      </section>
      <section class="bl-banco6__dino bl-banco__dino" data-pestana="dino" role="tabpanel" hidden>
        <p class="bl-banco6__aviso" data-campo="d-aviso" role="status" hidden></p>
        <div class="bl-banco6__fila"><span class="bl-banco6__etq">Freno</span>${seg('freno', [['mano', 'A mano'], ['barrido', 'Barrido']])}</div>
        <div data-campo="d-mano">${barra('carga', 'Carga', 'N·m', 400, 5)}<small class="bl-banco6__mueve">Más carga frena más: el motor baja de rpm hasta que su par la iguala.</small></div>
        <div class="bl-banco6__fila" data-campo="d-barrido"><button type="button" class="bl-boton bl-boton--primario" data-prueba="barrer" data-accion="barrer"></button><button type="button" class="bl-boton" data-prueba="parar" data-accion="parar">Parar</button></div>
        <div class="bl-banco6__cifras" data-campo="d-cifras"></div>
        <div data-campo="d-curva"></div>
        <p class="bl-banco6__nota" data-campo="d-comp" data-prueba="comparacion"></p>
      </section>
      <section class="bl-banco6__reloj bl-banco__reloj" data-pestana="reloj" role="tabpanel" hidden>
        <div class="bl-banco6__cifras" data-campo="r-cifras"></div>
        <p class="bl-banco6__nota" data-campo="r-linea" data-prueba="linea-reloj"></p>
        <button type="button" class="bl-boton" data-accion="pendulo" data-prueba="ajustar-pendulo">Ajustar el péndulo en el taller</button>
      </section>`;
    raiz.appendChild(this.caja);
    this.caja.addEventListener('click', (e) => this.alClic(e));
    this.caja.addEventListener('input', (e) => this.alDeslizar(e));
    // El teclado no se lo lleva la página: las flechas mueven el deslizador; P y [ ] los lee la entrada (no aquí).
  }

  private fuente(e: Event): 'toque' | 'raton' | 'teclado' {
    const p = e as PointerEvent;
    if (p.pointerType === 'touch') return 'toque';
    if ((e as MouseEvent).detail === 0) return 'teclado';
    return 'raton';
  }

  private alClic(e: Event): void {
    const t = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!t || !this.estado) return;
    const d = t.dataset;
    if (d.tab) return this.elegirPestana(d.tab as PestanaBanco);
    if (d.seccion) return this.acciones.fijarSeccion(d.seccion as SeccionMotorUI);
    if (d.vista) return this.acciones.fijarVista(d.vista as VistaMotorUI);
    if (d.cil && this.estado.motor) return this.acciones.elegirCilindro(this.estado.motor.cilindro + Number(d.cil));
    if (d.mover) return this.acciones.mover15(Number(d.mover) as -1 | 1);
    if (d.freno) return this.acciones.fijarFreno(d.freno as FrenoUI);
    if (d.accion === 'barrer') return this.acciones.barrer();
    if (d.accion === 'parar') return this.acciones.parar();
    if (d.accion === 'pendulo') return this.acciones.ajustarPendulo();
    if (d.pasoAcelerador && this.estado.motor) {
      this.acelLocal = Math.min(1, Math.max(0, Math.round((this.acelLocal + Number(d.pasoAcelerador) * 0.05) * 20) / 20));
      return this.acciones.fijarAcelerador(this.acelLocal, this.fuente(e));
    }
    if (d.pasoCarga && this.estado.dino) {
      this.cargaLocal = Math.max(0, this.cargaLocal + Number(d.pasoCarga) * 5);
      return this.acciones.fijarCarga(this.cargaLocal);
    }
  }

  private alDeslizar(e: Event): void {
    const t = e.target as HTMLInputElement;
    if (t.dataset.prueba === 'acelerador') this.acciones.fijarAcelerador((this.acelLocal = Number(t.value) / 100), 'toque');
    if (t.dataset.prueba === 'carga') this.acciones.fijarCarga((this.cargaLocal = Number(t.value)));
  }

  elegirPestana(p: PestanaBanco): void {
    this.pestana = p;
    if (this.estado) this.actualizar(this.estado);
  }

  get pestanaActual(): PestanaBanco {
    return this.pestana;
  }

  /** `null` esconde la hoja (fuera del banco o sin motor ni escape). */
  actualizar(e: EstadoPanelBanco | null): void {
    this.estado = e;
    const ver = !!e && e.pestanas.length > 0;
    this.caja.hidden = !ver;
    document.body.classList.toggle('bl-con-banco6', ver);
    if (!e || !ver) return;
    if (!e.pestanas.includes(this.pestana)) this.pestana = e.pestanas[0]!;
    for (const b of this.caja.querySelectorAll<HTMLElement>('[data-tab]')) {
      const id = b.dataset.tab as PestanaBanco;
      b.hidden = !e.pestanas.includes(id);
      b.setAttribute('aria-selected', String(id === this.pestana));
    }
    for (const s of this.caja.querySelectorAll<HTMLElement>('section[data-pestana]')) s.hidden = s.dataset.pestana !== this.pestana;
    if (this.pestana === 'motor' && e.motor) this.pintarMotor(e.motor);
    if (this.pestana === 'dino' && e.dino) this.pintarDino(e.dino);
    if (this.pestana === 'reloj' && e.reloj) this.pintarReloj(e.reloj);
  }

  private marcar(grupo: string, valor: string): void {
    for (const b of this.caja.querySelectorAll<HTMLElement>(`[data-${grupo}]`)) if (b.getAttribute('role') === 'radio') b.setAttribute('aria-checked', String(b.dataset[grupo] === valor));
  }

  private fijarBarra(id: string, valor: number, texto: string, max?: number): void {
    const r = el<HTMLInputElement>(this.caja, `input[data-prueba="${id}"]`);
    if (max !== undefined) r.max = String(max);
    if (document.activeElement !== r) r.value = String(valor);
    el(this.caja, `[data-campo="${id}-valor"]`).textContent = texto;
  }

  private pintarMotor(m: NonNullable<EstadoPanelBanco['motor']>): void {
    const s = el(this.caja, '[data-pestana="motor"]');
    s.dataset.vista = m.vista;
    s.dataset.seccionMotor = m.seccion;
    s.dataset.detonacion = m.detonacion.nivel;
    const quieto = m.rpm < 30;
    s.toggleAttribute('data-quieto', quieto);
    s.toggleAttribute('data-marcha', !quieto);
    this.marcar('seccion', m.seccion);
    this.marcar('vista', m.vista);
    el(this.caja, '[data-seccion="bancada"]').hidden = m.bancadas <= 1;
    el(this.caja, '[data-fila="seccion"]').hidden = !!m.armado;
    el(this.caja, '[data-fila="vista"]').hidden = !!m.tope;
    el(this.caja, '[data-campo="m-conjunto"]').hidden = !m.deConjunto;
    const tope = el(this.caja, '[data-campo="m-tope"]');
    tope.hidden = !m.tope;
    if (m.tope) {
      tope.dataset.topeRpm = String(m.tope.rpm);
      const texto = `<strong>Tope de ${formatear(m.tope.rpm, 0)} rpm</strong> · ${escapar(m.tope.porque)}`;
      if (tope.innerHTML !== texto) tope.innerHTML = texto;
    } else delete tope.dataset.topeRpm;
    el(this.caja, '[data-prueba="guia-teclas"]').textContent = m.tope ? 'W S Acelerador · C Cámara' : 'W S Acelerador · P Pausa · [ ] ±15° · C Cámara';
    el(this.caja, '[data-campo="m-cil"]').hidden = !!m.armado || m.seccion !== 'cilindro';
    el(this.caja, '[data-campo="m-cil-texto"]').textContent = `Cil. ${m.cilindro + 1} de ${m.cilindros}`;
    el(this.caja, '[data-campo="m-pausa"]').hidden = m.vista !== 'pausa';
    const aviso = el(this.caja, '[data-campo="m-aviso"]');
    aviso.hidden = !m.detonacion.texto;
    aviso.textContent = m.detonacion.texto;
    aviso.dataset.nivel = m.detonacion.nivel;
    const rpm = formatear(Math.round(m.rpm), 0);
    el(this.caja, '[data-campo="m-nota"]').textContent =
      m.vista === 'pausa' && m.lineaPausa
        ? m.lineaPausa
        : quieto
          ? 'Quieto. Sube el acelerador (o mantén W) para encenderlo.'
          : m.tope
            ? `Gira a ${rpm} rpm.`
            : m.vista === 'lenta' && m.armado
              ? `A ${rpm} rpm el ojo no sigue el pistón: se ve a ⅟₁₆. Las cifras van en tiempo real.`
          : m.vista === 'lenta'
            ? `Vista a ⅟₁₆: ${rpm} rpm reales se ven a ${formatear(Math.round(m.rpm / 16), 0)} rpm. Las cifras siguen en tiempo real.`
            : m.rpm > 600
              ? `A ${rpm} rpm el ojo no sigue el pistón: usa ⅟₁₆ o pausa.`
              : `Gira a ${rpm} rpm.`;
    this.acelLocal = m.acelerador;
    this.fijarBarra('acelerador', Math.round(m.acelerador * 100), formatear(Math.round(m.acelerador * 100), 0));
  }

  private pintarDino(d: NonNullable<EstadoPanelBanco['dino']>): void {
    const s = el(this.caja, '[data-pestana="dino"]');
    s.dataset.freno = d.freno;
    s.toggleAttribute('data-barriendo', !!d.barriendo);
    if (d.aviso?.clase === 'worse') s.dataset.state = 'error';
    else delete s.dataset.state;
    this.marcar('freno', d.freno === 'libre' ? '' : d.freno);
    el(this.caja, '[data-campo="d-mano"]').hidden = d.freno !== 'mano';
    el(this.caja, '[data-campo="d-barrido"]').hidden = d.freno === 'mano';
    const barrer = el<HTMLButtonElement>(this.caja, '[data-accion="barrer"]');
    barrer.textContent = d.textoBarrer;
    barrer.hidden = !!d.barriendo;
    barrer.disabled = d.sinCombustible;
    el(this.caja, '[data-accion="parar"]').hidden = !d.barriendo;
    this.cargaLocal = d.cargaNm;
    this.fijarBarra('carga', Math.round(d.cargaNm), formatear(Math.round(d.cargaNm), 0), d.cargaMaxNm);
    const aviso = el(this.caja, '[data-campo="d-aviso"]');
    aviso.hidden = !d.aviso;
    aviso.dataset.nivel = d.aviso?.clase ?? '';
    aviso.innerHTML = d.aviso ? `<strong>! ${escapar(d.aviso.titulo)}</strong> · ${escapar(d.aviso.detalle)}` : '';
    el(this.caja, '[data-campo="d-cifras"]').innerHTML = d.cifras.map(htmlCifraBanco).join('');
    // La curva se rehace solo si cambió (puntos nuevos o la rpm de ahora mientras barre).
    const firma = `${d.curva.length}:${d.medida.length}:${d.barriendo ? Math.round((d.rpmAhora ?? 0) / 50) : 'x'}:${d.sinCombustible}`;
    if (firma !== this.firmaCurva) {
      this.firmaCurva = firma;
      el(this.caja, '[data-campo="d-curva"]').innerHTML = htmlCurvaMotor({
        curva: d.curva,
        medida: d.medida,
        rpmMax: d.rpmMax,
        rpmAhora: d.barriendo ? d.rpmAhora : null,
        etiqueta: d.barriendo ? `Barriendo · ${d.barriendo.hechos} de ${d.barriendo.total} puntos` : 'Curva calculada y medida',
        ...(d.sinCombustible ? { motivoVacia: 'Sin combustible: curva vacía' } : {}),
      });
    }
    el(this.caja, '[data-campo="d-comp"]').textContent = d.comparacion ?? (d.sinCombustible ? '' : 'Sin puntos medidos todavía: barre o pon carga a mano.');
  }

  private pintarReloj(r: NonNullable<EstadoPanelBanco['reloj']>): void {
    const s = el(this.caja, '[data-pestana="reloj"]');
    s.toggleAttribute('data-marcha', (r.cifras[1]?.valor ?? 0) > 0);
    el(this.caja, '[data-campo="r-cifras"]').innerHTML = r.cifras.map(htmlCifraBanco).join('');
    el(this.caja, '[data-campo="r-linea"]').textContent = r.linea;
  }
}
