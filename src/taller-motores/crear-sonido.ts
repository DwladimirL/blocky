// Taller de motores (F21) · el modo «Crear sonido»: el mismo motor que se arma, a pantalla completa, para afinarlo de oído. Cinco pasos a la izquierda, las capas a la derecha, y una muestra que suena
// sola con cada cambio. Aquí no hay motor ni sonido propios: todo pasa por la `Casa`, que es la pantalla del taller.
import { AIRES, MEZCLAS, PERILLAS, mezclaDe, type IdMezcla } from './caracter';
import { CAPAS, CLAVES_CAPA, MICROFONOS, type ClaveCapa, type ClaveMicrofono, type Mesa } from './capas';
import { cilindradaCm3, fmt, type ResultadoMotor } from './calculo';
import { golpesPorCiclo } from './encendido';
import { FICHAS, type Campo, type IdFicha } from './fichas';
import { Grafica } from './grafica';
import { guardarAjustes, type AjustesSonido } from './guardados';
import type { Marcha, Suceso } from './marcha';
import { MATERIALES, TOMAS, admiteCruzado, cilindrosPosibles, esGiratoria, esRotativo, llevaCompresor, llevaTurbo, llevaValvulas, type ConfigMotor, type Disposicion, type Rango } from './modelo';
import { DURA_S, Muestra, TRAMOS, type TramoMuestra } from './muestra';
import { conTamano, copiarReceta, copiarTono, entreRecetas, mismoTono, type Receta, type Tono } from './receta';
import type { EstadoSonido } from './sintesis';
import type { Lugar, SonidoMotor } from './sonido';
import { dientes } from './transmision';
import { MANDOS } from './valvulas';

/** Lo que el modo usa de la pantalla del taller. */
export interface Casa {
  readonly raiz: HTMLElement;
  readonly m: Marcha;
  readonly sonido: SonidoMotor;
  readonly ajustes: AjustesSonido;
  readonly almacen: Storage | null;
  c(): ConfigMotor;
  r(): ResultadoMotor;
  cambiar(cambio: Partial<ConfigMotor>, repintar?: boolean): void;
  /** Pone un motor y su tono de una vez, sin contarlo como un cambio. */
  poner(r: Receta): void;
  /** Le manda al sintetizador el tono de ahora. */
  sonar(): void;
  campo(x: Campo): string;
  deslizador(id: string, nombre: string, valor: number, r: Rango, unidad: string, dec: number, nota: string): string;
  /** Al entrar esconde lo del taller; al salir lo devuelve. */
  alCambiar(abierto: boolean): void;
}

type Paso = 1 | 2 | 3 | 4 | 5;
const PASOS: Record<Paso, string> = { 1: 'Cilindros', 2: 'Escape', 3: 'Aire', 4: 'Metal', 5: 'Carácter' };
const NUMEROS = [1, 2, 3, 4, 5] as const;
const FORMAS: Partial<Record<Disposicion, string>> = { v: 'En V', linea: 'En línea', boxer: 'Bóxer', w: 'En W', radial: 'Estrella', rotativo: 'Rotativo' };
const TRAMO: Record<TramoMuestra, string> = { ralenti: 'Ralentí', sube: 'Subida a fondo', suelta: 'Soltar' };
const LUGAR: Record<Lugar, string> = { aire: 'Al aire libre', garaje: 'Garaje', tunel: 'Túnel' };
/** Lo que se mueve en cada paso; el resto del motor se arma en el taller. */
const CAMPOS: Record<2 | 3 | 4, readonly [IdFicha, readonly string[]][]> = {
  2: [['escape', ['escapeLargoM', 'escapeDiametroMm', 'silenciador', 'cruce', 'petardeo']]],
  3: [['aire', ['aspiracion', 'toma', 'compresorTipo', 'presionBar', 'turboTamano', 'antilag']]],
  4: [['bloque', ['material', 'compresion']], ['valvulas', ['valvulas']], ['levas', ['mando', 'levaDuracionGrados']], ['caja', ['engranes']]],
};
const PERILLAS_AQUI = ['grave', 'rasgado', 'restallido', 'resonancia', 'mutacion', 'espacio'] as const;
/** Entre qué tamaños de cilindro se mueve el deslizador, en cm³: va por veces, para que uno chico también se afine. */
const CM3 = { min: 25, max: 3000 };
const aCm3 = (v: number) => CM3.min * (CM3.max / CM3.min) ** (v / 100);
const deCm3 = (cm3: number) => Math.min(100, Math.max(0, (100 * Math.log(cm3 / CM3.min)) / Math.log(CM3.max / CM3.min)));
/** Lo que marca un medidor en cero, en decibeles por debajo del más fuerte que se ha oído. */
const MEDIDOR_DB = 42;

const boton = (dato: string, texto: string, si?: boolean, clase = '') => `<button class="tm-boton ${clase}" ${dato}${si === undefined ? '' : ` aria-pressed="${si}"`}>${texto}</button>`;

const HTML = `
<header class="cs-cab">${boton('data-cs="salir" title="Volver (Esc)"', '← Motor')}<h1 class="tm-titulo">Crear sonido</h1><label class="tm-nombre"><span>Nombre</span><input id="cs-nombre" maxlength="40" autocomplete="off"></label>${boton('data-a="guardar"', 'Guardar')}</header>
<div class="cs-tabs" role="group" aria-label="Qué ajustar">${NUMEROS.map((n) => boton(`data-cs="paso" data-n="${n}"`, PASOS[n], false)).join('')}${boton('data-cs="ver-capas"', 'Capas', false)}</div>
<section class="cs-pasos" id="cs-pasos" aria-label="Los cinco pasos"></section>
<section class="cs-onda" aria-label="Lo que suena"><div class="cs-ley"><h2>Lo que suena</h2><span class="cs-raya uno">explosiones</span><span class="cs-raya dos">sus múltiplos: lo limpio</span><span class="cs-raya tres">entre golpes: lo ronco</span></div><div class="cs-cuadro" id="cs-cuadro"></div></section>
<section class="cs-capas" id="cs-capas" aria-label="Capas del sonido"></section>
<footer class="cs-toca" aria-label="Mandos">
  <button class="tm-boton tm-fuerte cs-muestra" data-cs="muestra" title="Muestra (P)">▶ Muestra</button>
  <div class="cs-tiempo"><div class="cs-tramos" id="cs-tramos">${TRAMOS.map((t) => `<span style="flex:${DURA_S[t]}" data-tramo="${t}">${TRAMO[t]}</span>`).join('')}<u hidden></u></div><label class="tm-sino"><input type="checkbox" id="x-solita"><span>Suena sola con cada cambio</span></label></div>
  <div class="cs-ab" role="group" aria-label="Comparar"><button class="tm-boton" data-cs="a" title="Como estaba al entrar o al guardar (C cambia entre A y B)">A · Antes</button><div><input type="range" id="x-mezcla" min="0" max="100" step="5" aria-label="Mezcla entre A y B"><output class="tm-nota" id="cs-mezcla" for="x-mezcla"></output></div><button class="tm-boton" data-cs="b" title="Con tus cambios (C cambia entre A y B)">B · Ahora</button></div>
  <div class="tm-pedal cs-gas" id="cs-gas" data-eje="gas" role="slider" tabindex="0" aria-label="Acelerador (flecha arriba o espacio)" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i></i><span>Gas</span></div>
</footer>`;
/** Lo que va encima del motor. */
const SOBRE = `<div class="cs-mic" role="group" aria-label="Desde dónde se oye"><span class="tm-nota">Micrófono</span>${(Object.keys(MICROFONOS) as ClaveMicrofono[]).map((k) => boton(`data-cs="mic" data-k="${k}" title="${MICROFONOS[k].nota}"`, MICROFONOS[k].nombre, k === 'escape')).join('')}</div>
<button class="tm-boton cs-ver" data-cs="grafica" title="Gráfica (H)"></button><p class="cs-rpm"><b id="cs-rpm">0</b><span>vueltas por minuto</span></p>`;

export class CrearSonido {
  abierto = false;
  private paso: Paso = 1;
  private sola: ClaveCapa | null = null;
  private microfono: ClaveMicrofono = 'escape';
  private a!: Receta;
  private b!: Receta;
  /** De A (0) a B (1). */
  private x = 1;
  private mezclando = false;
  private eraTono!: Tono;
  private estabaApagado = true;
  private readonly muestra: Muestra;
  private readonly grafica: Grafica;
  private readonly caja = document.createElement('div');
  /** Con el gas en la mano: la gráfica sigue aunque no haya muestra. */
  private suelto = 0;
  private fuerte = 1e-9;
  private tramoAntes: TramoMuestra | null = null;

  constructor(private readonly casa: Casa) {
    this.caja.id = 'cs';
    this.caja.hidden = true;
    this.caja.innerHTML = HTML;
    casa.raiz.append(this.caja);
    const vista = casa.raiz.querySelector('.tm-vista')!;
    vista.insertAdjacentHTML('beforeend', `<div class="cs-sobre" hidden>${SOBRE}</div>`);
    this.grafica = new Grafica(this.$('#cs-cuadro'));
    this.muestra = new Muestra(() => ({ m: casa.m, ralenti: casa.r().rpmRalenti, corte: casa.c().rpmCorte }));
  }

  private $<T extends Element = HTMLElement>(s: string): T {
    return this.casa.raiz.querySelector<T>(s)!;
  }

  /** Lo que la mesa le hace al sonido. Fuera del modo quedan los niveles, que son parte del sonido; la que estaba sola y el micrófono, no. */
  get mesa(): Mesa {
    const { capas, apagadas } = this.casa.ajustes;
    return { nivel: capas, apagadas, sola: this.abierto ? this.sola : null, microfono: this.abierto ? this.microfono : 'escape' };
  }

  private receta(): Receta {
    return copiarReceta({ c: this.casa.c(), tono: this.casa.ajustes });
  }

  // — Entrar y salir —
  entrar(): void {
    const { casa } = this;
    this.a = this.receta();
    this.b = this.receta();
    this.x = 1;
    this.sola = null;
    this.eraTono = copiarTono(casa.ajustes);
    this.estabaApagado = casa.m.estado === 'apagado';
    this.abierto = true;
    this.mostrar(true);
    casa.m.pedirMarcha(0);
    casa.m.terminarPrueba();
    casa.alCambiar(true);
    casa.sonido.medirCapas(true);
    void casa.sonido.despertar();
    this.pintar();
    this.tocar();
    this.$<HTMLElement>('#cs-gas').focus({ preventScroll: true });
  }

  salir(): void {
    if (!this.abierto) return;
    const { casa } = this;
    this.muestra.parar();
    // Comparar con el de antes no borra lo nuevo; una mezcla a medias sí se queda, que es lo que se estaba oyendo.
    if (this.x === 0) this.mezclar(1);
    this.abierto = false;
    this.mostrar(false);
    casa.sonido.medirCapas(false);
    casa.m.gas = 0;
    if (this.estabaApagado) casa.m.apagar();
    // Este sonido es de este motor: al cargar otro vuelve el de siempre.
    if (!casa.ajustes.general && !mismoTono(this.eraTono, casa.ajustes)) casa.ajustes.general = this.eraTono;
    guardarAjustes(casa.almacen, casa.ajustes);
    casa.alCambiar(false);
  }

  private mostrar(si: boolean): void {
    this.caja.hidden = !si;
    this.$('.cs-sobre').hidden = !si;
    this.casa.raiz.classList.toggle('creando', si);
    this.casa.raiz.classList.toggle('sin-onda', si && !this.casa.ajustes.grafica);
  }

  /** Guardado: de ahí en adelante, ese es el «antes». */
  guardado(): void {
    if (!this.abierto) return;
    this.a = this.receta();
    if (this.x > 0) [this.b, this.x] = [this.receta(), 1];
    this.pintarMezcla();
  }

  // — La muestra —
  private tocar(): void {
    void this.casa.sonido.despertar();
    this.muestra.empezar();
    this.empezarTrazo();
  }

  private empezarTrazo(): void {
    this.tramoAntes = null;
    this.grafica.empezar();
  }

  /** Algo cambió. Una pieza se oye desde el principio; un ajuste del tono, sobre la marcha si ya suena. */
  hubo(pieza: boolean): void {
    if (!this.abierto) return;
    if (!this.mezclando) {
      this.b = this.receta();
      if (this.x !== 1) this.x = 1;
      this.pintarMezcla();
    }
    this.resumir();
    this.grafica.configurar(golpesPorCiclo(this.casa.c()), this.casa.c().rpmCorte);
    const d = this.muestra.donde;
    if (this.casa.ajustes.solita && (pieza || !d || d.tramo === 'suelta')) this.muestra.pedir();
  }

  // — A, B y lo de en medio —
  private mezclar(x: number): void {
    this.x = x;
    this.mezclando = true;
    this.casa.poner(entreRecetas(this.a, this.b, x));
    this.mezclando = false;
    this.pintarMezcla();
  }

  alternar(): void {
    if (mismaReceta(this.a, this.b)) return;
    this.mezclar(this.x < 0.5 ? 1 : 0);
    this.pintar();
    if (this.casa.ajustes.solita) this.tocar();
  }

  private pintarMezcla(): void {
    const iguales = mismaReceta(this.a, this.b);
    const p = Math.round(this.x * 100);
    for (const [k, si] of [['a', this.x === 0], ['b', this.x === 1]] as const) {
      const e = this.$<HTMLButtonElement>(`[data-cs="${k}"]`);
      e.setAttribute('aria-pressed', String(si && !iguales));
      e.disabled = iguales;
    }
    const d = this.$<HTMLInputElement>('#x-mezcla');
    d.disabled = iguales;
    if (Number(d.value) !== p || !d.style.length) d.value = String(p);
    this.$('#cs-mezcla').textContent = iguales ? 'Cambia algo y compáralo' : p === 0 ? 'Suena A' : p === 100 ? 'Suena B' : `Mezcla: ${p} % de B`;
  }

  // — Toques —
  toca(que: string, b: HTMLElement): void {
    const { casa } = this;
    const k = b.dataset.k as ClaveCapa;
    if (que === 'entrar') this.entrar();
    else if (que === 'salir') this.salir();
    else if (que === 'muestra') {
      if (this.muestra.t === null) this.tocar();
      else this.muestra.parar();
    } else if (que === 'a' || que === 'b') {
      if (this.x !== (que === 'a' ? 0 : 1)) this.mezclar(que === 'a' ? 0 : 1);
      this.pintar();
      if (casa.ajustes.solita) this.tocar();
    } else if (que === 'grafica') this.verGrafica();
    else if (que === 'paso') {
      const n = Number(b.dataset.n) as Paso;
      const deCapas = this.caja.dataset.ver === 'capas';
      this.caja.dataset.ver = '';
      // Tocar el que está abierto lo cierra, menos en un teléfono: ahí son pestañas.
      this.paso = n === this.paso && !deCapas && !b.closest('.cs-tabs') ? (0 as Paso) : n;
      this.pintar();
    } else if (que === 'ver-capas') {
      this.caja.dataset.ver = 'capas';
      this.pintarPestanas();
    } else if (que === 'mic') {
      this.microfono = b.dataset.k as ClaveMicrofono;
      for (const e of casa.raiz.querySelectorAll<HTMLElement>('[data-cs="mic"]')) e.setAttribute('aria-pressed', String(e.dataset.k === this.microfono));
      this.escuchar();
    } else if (que === 'sola') {
      this.sola = this.sola === k ? null : k;
      this.escuchar();
      this.pintarCapas();
    } else if (que === 'apagar') {
      this.apagar(k);
      casa.sonar();
      guardarAjustes(casa.almacen, casa.ajustes);
      this.pintarCapas();
    } else if (que === 'cilindros') {
      const c = casa.c();
      const l = cilindrosPosibles(c.disposicion, c.ciclo);
      const n = l[l.indexOf(c.cilindros) + Number(b.dataset.n)];
      if (n) casa.cambiar({ cilindros: n }, true);
    } else if (que === 'golpes') casa.cambiar(golpes(casa.c(), b.dataset.n === '1'), true);
  }

  verGrafica(): void {
    const { ajustes, almacen, raiz } = this.casa;
    ajustes.grafica = !ajustes.grafica;
    guardarAjustes(almacen, ajustes);
    raiz.classList.toggle('sin-onda', !ajustes.grafica);
    this.pintarVer();
  }

  /** Cambió desde dónde se oye, no el sonido: no cuenta para A y B. */
  private escuchar(): void {
    this.mezclando = true;
    this.casa.sonar();
    this.mezclando = false;
  }

  private apagada(k: ClaveCapa): boolean {
    const { aires, apagadas } = this.casa.ajustes;
    return k === 'aspiracion' ? !aires.admision : k === 'viento' ? !aires.escape : apagadas.includes(k);
  }

  /** La aspiración y el viento del escape son los mismos interruptores que en la ficha «Sonido». */
  private apagar(k: ClaveCapa): void {
    const { ajustes } = this.casa;
    if (k === 'aspiracion') ajustes.aires.admision = !ajustes.aires.admision;
    else if (k === 'viento') ajustes.aires.escape = !ajustes.aires.escape;
    else ajustes.apagadas = ajustes.apagadas.includes(k) ? ajustes.apagadas.filter((x) => x !== k) : [...ajustes.apagadas, k];
  }

  /** Los controles propios de este modo: sus `id` empiezan con `x-`. */
  entrada(t: HTMLInputElement): void {
    const { casa } = this;
    const { ajustes } = casa;
    const v = Number(t.value);
    const [, que, k] = t.id.split('-');
    const dice = document.getElementById(`${t.id}-v`);
    if (que === 'solita') {
      ajustes.solita = t.checked;
      guardarAjustes(casa.almacen, ajustes);
    } else if (que === 'mezcla') {
      this.mezclar(v / 100);
      this.resumir();
    } else if (que === 'cm3') {
      const c = casa.c();
      casa.cambiar(conTamano(c, (aCm3(v) * c.cilindros) / cilindradaCm3(c)));
      if (dice) dice.textContent = tamano(casa.c());
    } else {
      if (que === 'nivel') ajustes.capas[k as ClaveCapa] = v / 100;
      else if (que === 'toque') ajustes.toque = t.value ? { voz: t.value as IdMezcla, cuanto: ajustes.toque?.cuanto || 0.3 } : null;
      else if (que === 'cuanto' && ajustes.toque) ajustes.toque.cuanto = v / 100;
      if (dice) dice.textContent = `${fmt(v)} %`;
      casa.sonar();
      guardarAjustes(casa.almacen, ajustes);
      if (que === 'toque') this.pintarPasos();
    }
  }

  // — Lo que se ve —
  pintar(): void {
    this.$<HTMLInputElement>('#cs-nombre').value = this.casa.c().nombre;
    this.$<HTMLInputElement>('#x-solita').checked = this.casa.ajustes.solita;
    this.grafica.configurar(golpesPorCiclo(this.casa.c()), this.casa.c().rpmCorte);
    this.pintarPasos();
    this.pintarCapas();
    this.pintarMezcla();
    this.pintarVer();
  }

  private pintarVer(): void {
    const { grafica } = this.casa.ajustes;
    const b = this.$('[data-cs="grafica"]');
    b.textContent = grafica ? 'Ocultar gráfica' : 'Ver gráfica';
  }

  private pintarPestanas(): void {
    const capas = this.caja.dataset.ver === 'capas';
    for (const e of this.caja.querySelectorAll<HTMLElement>('.cs-tabs button')) e.setAttribute('aria-pressed', String(e.dataset.n ? !capas && Number(e.dataset.n) === this.paso : capas));
  }

  private pintarPasos(): void {
    const caja = this.$('#cs-pasos');
    const foco = (document.activeElement as HTMLElement | null)?.id;
    caja.innerHTML = NUMEROS.map((n) => {
      const si = n === this.paso;
      return `<section class="cs-paso${si ? ' ya' : ''}"><h2><button id="cs-paso-${n}" data-cs="paso" data-n="${n}" aria-expanded="${si}"><i>${n}</i><span>${PASOS[n]}<small id="cs-dice-${n}"></small></span></button></h2>${si ? `<div class="cs-den">${this.htmlPaso(n)}</div>` : ''}</section>`;
    }).join('');
    this.resumir();
    this.pintarPestanas();
    if (foco && caja.querySelector(`#${CSS.escape(foco)}`)) document.getElementById(foco)?.focus({ preventScroll: true });
  }

  private htmlPaso(n: Paso): string {
    const { casa } = this;
    const c = casa.c();
    if (n === 1) {
      const rotor = esRotativo(c);
      const l = cilindrosPosibles(c.disposicion, c.ciclo);
      const formas = { ...FORMAS, ...(c.disposicion in FORMAS ? null : { [c.disposicion]: 'La tuya' }) } as Record<string, string>;
      const campo = FICHAS.find((f) => f.id === 'bloque')!.campos.find((x) => x.clave === 'rpmCorte')!;
      const g = golpes(c, true);
      const disparejo = Object.entries(g).every(([k, v]) => c[k as keyof ConfigMotor] === v);
      return `<div class="cs-cuantos">${boton(`data-cs="cilindros" data-n="-1" aria-label="Menos ${rotor ? 'rotores' : 'cilindros'}"${c.cilindros === l[0] ? ' disabled' : ''}`, '−')}<output aria-label="${rotor ? 'Rotores' : 'Cilindros'}">${c.cilindros}</output>${boton(`data-cs="cilindros" data-n="1" aria-label="Más ${rotor ? 'rotores' : 'cilindros'}"${c.cilindros === l.at(-1) ? ' disabled' : ''}`, '+')}</div>
        <div class="tm-opciones cs-tres">${Object.entries(formas).map(([k, t]) => `<label><input type="radio" name="c-disposicion" id="c-disposicion-${k}" value="${k}" ${k === c.disposicion ? 'checked' : ''}><span>${t}</span></label>`).join('')}</div>
        <div class="tm-campo"><label for="x-cm3">Tamaño de cada uno</label><output id="x-cm3-v">${tamano(c)}</output><div class="tm-desliza">${boton(`data-paso="-1" data-de="x-cm3" aria-label="Más chico"`, '−')}<input type="range" id="x-cm3" min="0" max="100" step="1" value="${Math.round(deCm3(cilindradaCm3(c) / c.cilindros))}">${boton(`data-paso="1" data-de="x-cm3" aria-label="Más grande"`, '+')}</div><p class="tm-nota">Más grande: golpe más hondo y lento.</p></div>
        <div class="tm-campo"><b>Los golpes</b><div class="cs-dos">${boton('data-cs="golpes" data-n="1"', 'Disparejos, ronco', disparejo)}${boton('data-cs="golpes" data-n="0"', 'Parejos, limpio', !disparejo)}</div></div>
        ${casa.campo(campo)}`;
    }
    if (n === 5) {
      const { ajustes } = casa;
      const base = ajustes.mezcla === 'auto' ? mezclaDe(c) : ajustes.mezcla;
      const ids = Object.keys(MEZCLAS) as IdMezcla[];
      const radio = (nombre: string, v: string, t: string, si: boolean) => `<label><input type="radio" name="${nombre}" id="${nombre}-${v}" value="${v}" ${si ? 'checked' : ''}><span>${t}</span></label>`;
      const toque = ajustes.toque && ajustes.toque.voz !== base ? ajustes.toque : null;
      const r = { min: 0, max: 200, paso: 5 };
      return `<fieldset class="tm-campo"><legend>Suena a</legend><div class="tm-opciones">${radio('s-mezcla', 'auto', 'El suyo', ajustes.mezcla === 'auto')}${ids.map((k) => radio('s-mezcla', k, MEZCLAS[k].nombre, ajustes.mezcla === k)).join('')}</div><p class="tm-nota">${ajustes.mezcla === 'auto' ? `A este motor le toca «${MEZCLAS[base].nombre}». ` : ''}${MEZCLAS[base].nota}</p></fieldset>
        <fieldset class="tm-campo"><legend>Con un toque de</legend><div class="tm-opciones">${`<label><input type="radio" name="x-toque" id="x-toque-nada" value="" ${toque ? '' : 'checked'}><span>Nada</span></label>`}${ids.filter((k) => k !== base).map((k) => radio('x-toque', k, MEZCLAS[k].nombre, toque?.voz === k)).join('')}</div></fieldset>
        ${toque ? casa.deslizador('x-cuanto', `Cuánto de «${MEZCLAS[toque.voz].nombre}»`, Math.round(toque.cuanto * 100), { min: 5, max: 95, paso: 5 }, '%', 0, 'Más: se parece más a ese. Menos: al de arriba.') : ''}
        ${PERILLAS_AQUI.map((k) => PERILLAS.find((x) => x.clave === k)!).map((x) => casa.deslizador(`m-${x.clave}`, x.nombre, Math.round(ajustes.perillas[x.clave] * 100), r, '%', 0, x.nota)).join('')}
        <fieldset class="tm-campo"><legend>Dónde suena</legend><div class="tm-opciones">${(Object.keys(LUGAR) as Lugar[]).map((k) => radio('s-lugar', k, LUGAR[k], ajustes.lugar === k)).join('')}</div></fieldset>
        ${casa.deslizador('s-volumen', 'Volumen', Math.round(ajustes.volumen * 100), { min: 0, max: 100, paso: 5 }, '%', 0, '')}
        <button class="tm-boton" data-a="mezcla-normal">Volver al sonido normal</button>`;
    }
    const campos = CAMPOS[n].flatMap(([ficha, claves]) => claves.map((k) => FICHAS.find((f) => f.id === ficha)!.campos.find((x) => x.clave === k)!)).filter((x) => !x.si || x.si(c));
    const aires = n === 3 ? AIRES.filter((x) => x.clave !== 'admision' && x.clave !== 'escape' && x.lleva(c)) : [];
    return `${campos.map((x) => casa.campo(x)).join('')}${aires.map((x) => `<div class="tm-campo"><label class="tm-sino"><input type="checkbox" id="a-${x.clave}" ${casa.ajustes.aires[x.clave] ? 'checked' : ''}><span>${x.nombre}</span></label><p class="tm-nota">${x.nota}</p></div>`).join('')}`;
  }

  /** Un renglón debajo de cada paso, para saber cómo va sin abrirlo. */
  private resumir(): void {
    const c = this.casa.c();
    const { ajustes } = this.casa;
    const base = ajustes.mezcla === 'auto' ? mezclaDe(c) : ajustes.mezcla;
    const cruce = { separados: 'dos tubos sueltos', h: 'unión en H', x: 'unión en X', junto: 'un tubo' }[c.cruce];
    const toque = ajustes.toque && ajustes.toque.voz !== base ? ` con ${fmt(ajustes.toque.cuanto * 100)} % de «${MEZCLAS[ajustes.toque.voz].nombre}»` : '';
    const dice: Record<Paso, string> = {
      1: `${c.cilindros} de ${tamano(c)} · hasta ${fmt(c.rpmCorte)} rpm`,
      2: esGiratoria(c) ? 'No lleva: cada cilindro sopla por su boca' : `${fmt(c.escapeLargoM, 1)} m · ${cruce} · silenciador al ${fmt(c.silenciador)} %`,
      3: `${llevaTurbo(c) && llevaCompresor(c) ? 'Turbo y compresor' : llevaTurbo(c) ? 'Turbo' : llevaCompresor(c) ? 'Compresor' : 'Sin turbo'} · ${c.toma === 'serie' ? 'toma de serie' : TOMAS[c.toma].nombre.toLowerCase()}`,
      4: `${MATERIALES[c.material].nombre}${llevaValvulas(c) ? ` · ${c.mando === 'sueltas' ? '' : 'levas '}${MANDOS[c.mando].nombre.toLowerCase()}` : ''}`,
      5: `${MEZCLAS[base].nombre}${toque}`,
    };
    for (const n of NUMEROS) {
      const e = document.getElementById(`cs-dice-${n}`);
      if (e && e.textContent !== dice[n]) e.textContent = dice[n];
    }
  }

  private pintarCapas(): void {
    const c = this.casa.c();
    const { capas } = this.casa.ajustes;
    const foco = (document.activeElement as HTMLElement | null)?.id;
    this.$('#cs-capas').innerHTML = `<h2>Capas</h2>${CLAVES_CAPA.filter((k) => CAPAS[k].lleva?.(c) ?? true).map((k) => {
      const no = this.apagada(k);
      const nombre = k === 'soplador' && !(llevaTurbo(c) && llevaCompresor(c)) ? (llevaTurbo(c) ? 'Turbo' : 'Compresor') : CAPAS[k].nombre;
      const nivel = Math.round(capas[k] * 100);
      return `<div class="cs-capa${(no && this.sola !== k) || (this.sola && this.sola !== k) ? ' no' : ''}" data-capa="${k}"><label for="x-nivel-${k}" title="${CAPAS[k].nota}">${nombre}</label>${boton(`id="cs-sola-${k}" data-cs="sola" data-k="${k}" aria-label="${nombre}: oírla sola"`, 'Sola', this.sola === k)}${boton(`id="cs-no-${k}" data-cs="apagar" data-k="${k}" aria-label="${nombre}: apagarla"`, no ? 'Apagada' : 'Apagar', no, 'cs-no')}<input type="range" id="x-nivel-${k}" min="0" max="200" step="5" value="${nivel}"><output id="x-nivel-${k}-v" for="x-nivel-${k}">${nivel} %</output><i class="cs-me"><i></i></i></div>`;
    }).join('')}<p class="tm-nota">100 % es como sale del motor.</p>`;
    if (foco?.startsWith('cs-') || foco?.startsWith('x-nivel')) document.getElementById(foco)?.focus({ preventScroll: true });
  }

  // — Cada cuadro —
  /** Antes de avanzar el motor. Dice qué le pasó de más: al soltar, la muestra saca la marcha y se oye la caja. */
  antes(dt: number): Suceso[] {
    if (!this.abierto) return [];
    const era = this.muestra.t;
    this.muestra.avanzar(dt);
    if (this.muestra.t !== null && (era === null || this.muestra.t < era)) this.empezarTrazo();
    const tramo = this.muestra.donde?.tramo ?? null;
    const suelta = tramo === 'suelta' && this.tramoAntes === 'sube';
    this.tramoAntes = tramo;
    return suelta ? ['saca'] : [];
  }

  /** La subida de la muestra va en marcha, como en un banco de rodillos: por eso cantan los engranes. */
  engrana(e: EstadoSonido): EstadoSonido {
    if (!this.abierto || this.muestra.donde?.tramo !== 'sube') return e;
    const { marchas } = this.casa.c();
    if (esGiratoria(this.casa.c())) return e;
    return { ...e, dientes: dientes(marchas[Math.min(2, marchas.length - 1)]!).entra, parCaja: e.carga };
  }

  /** El pie manda sobre la muestra. */
  pisa(v: number): void {
    if (!this.abierto || v <= 0) return;
    if (this.muestra.t !== null) this.muestra.parar();
    if (this.suelto <= 0) this.empezarTrazo();
    this.suelto = 2.5;
    if (this.casa.m.estado === 'apagado') this.casa.m.encender();
  }

  cuadro(dt: number, gas: number): void {
    if (!this.abierto) return;
    const { m, sonido, ajustes } = this.casa;
    if (gas > 0 && this.muestra.t === null) this.suelto = 2.5;
    else this.suelto -= dt;
    if (ajustes.grafica) this.grafica.avanzar(dt, m.rpm, m.estado === 'encendido' && ((this.muestra.t ?? 0) > 0 || this.suelto > 0), sonido);
    const pon = (s: string, v: string) => {
      const e = this.$(s);
      if (e.textContent !== v) e.textContent = v;
    };
    pon('#cs-rpm', fmt(Math.round(m.rpm / 10) * 10));
    pon('.cs-muestra', this.muestra.t === null ? '▶ Muestra' : '■ Parar');
    const u = this.$('#cs-tramos u');
    const d = this.muestra.donde;
    u.hidden = !d;
    let pasado = !!d;
    for (const e of this.caja.querySelectorAll<HTMLElement>('[data-tramo]')) {
      e.classList.toggle('ya', pasado);
      if (d?.tramo !== e.dataset.tramo) continue;
      pasado = false;
      u.style.left = `${e.offsetLeft + e.offsetWidth * d!.parte}px`;
    }
    const pedal = this.$('#cs-gas');
    pedal.style.setProperty('--v', gas.toFixed(2));
    pedal.setAttribute('aria-valuenow', String(Math.round(gas * 100)));
    // Contra la capa más fuerte de los últimos segundos: así se ve cuánto pone cada una.
    const v = sonido.capas;
    this.fuerte = Math.max(this.fuerte * 0.5 ** (dt / 1.5), 1e-9, ...v);
    for (const e of this.caja.querySelectorAll<HTMLElement>('[data-capa]')) {
      const x = v[CLAVES_CAPA.indexOf(e.dataset.capa as ClaveCapa)] ?? 0;
      const n = m.rpm < 30 ? 0 : Math.max(0, 1 + (10 * Math.log10(Math.max(1e-12, x) / this.fuerte)) / MEDIDOR_DB);
      e.querySelector<HTMLElement>('.cs-me > i')!.style.transform = `scaleX(${n.toFixed(3)})`;
    }
  }
}

const mismaReceta = (a: Receta, b: Receta): boolean => mismoTono(a.tono, b.tono) && JSON.stringify({ ...a.c, nombre: '' }) === JSON.stringify({ ...b.c, nombre: '' });
const tamano = (c: ConfigMotor): string => `${fmt(cilindradaCm3(c) / c.cilindros)} cm³`;

/** Lo que hace disparejos, o parejos, los golpes de este motor: el cigüeñal donde cabe uno cruzado; en los demás, tubos de distinto largo. */
function golpes(c: ConfigMotor, disparejos: boolean): Partial<ConfigMotor> {
  if (admiteCruzado(c) && llevaValvulas(c)) return { ciguenal: disparejos ? 'cruzado' : 'normal' };
  return { tubosParejos: !disparejos };
}
