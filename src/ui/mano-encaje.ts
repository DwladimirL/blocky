// Nodo `interfaz-informacion` (F16, `Encajar.md`): la barra de la mano. Reemplaza la hoja «Colocar pieza»: fija abajo al centro de la escena, dice qué va a pasar
// antes de soltar, y lleva los mandos de la pieza en la mano. También pinta el aro y el número de cada conector a la vista y el destello al encajar.
// Aquí solo se dibuja: lo que se muestra lo publica el taller (`VistaMano`) y cada mando es una acción que engancha `src/arranque/encaje.ts`.
import type { EjeGiro } from '../editor/giro';
import { conArticulo, esFemenino } from '../editor/conectores/nombres';
import type { FormaDeEncajar } from '../editor/conectores/mano';
import type { VistaMano } from '../editor/conectores/taller-mano';
import { textoDeAviso, textoDeSitio, type MotivoTransmision } from '../editor/conectores/textos-transmision';
import { formatear } from './cifras';
import type { DiferenciaStats } from '../contratos/stats';
import { nuevoHueco } from './mesa';
import './mano-encaje.css';

export type IconoPlaca = 'gira' | 'fija' | 'no' | 'mueve' | 'avisa';
export type MotivoPlaca = 'grueso' | 'corta' | 'ocupado' | 'choca' | 'pide-pasador' | MotivoTransmision;

export interface TextoPlaca {
  icono: IconoPlaca;
  texto: string;
  motivo: MotivoPlaca | null;
}

const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** Por qué no se puede soltar ahí, en palabras del jugador. Pura. */
function textoNoEncaja(v: VistaMano, nombreDe: (uid: string) => string, nombrePropio: (uid: string) => boolean): TextoPlaca | null {
  const n = v.encaje.noEncaja;
  if (!n) return null;
  const no = (motivo: MotivoPlaca | null, texto: string): TextoPlaca => ({ icono: 'no', texto, motivo });
  switch (n.codigo) {
    case 'muy-grueso':
      // F17 (`MesaDetalle.md` F4): en un agujero chico, las dos medidas y qué hacer.
      if (v.chica && n.medidasMm && !n.motivo.includes('cilindro')) return no('grueso', `No entra: mide ${n.medidasMm[0]} mm y el agujero, ${n.medidasMm[1]}${v.tipo === 'casquillo' ? '. Va sobre un Eje chico' : ''}`);
      return no('grueso', `No entra: ${n.motivo}${n.medidasMm ? ` (${n.medidasMm[0]} y ${n.medidasMm[1]} mm)` : ''}`);
    // F17: la biela y el pistón no se encuentran con esas medidas.
    case 'lazo':
      return no('corta', mayuscula(n.motivo));
    case 'ocupado': {
      const otra = n.con ? nombreDe(n.con) : 'otra pieza';
      const mismo = otra.replace(/ \d+$/, '') === v.nombre;
      return no('ocupado', `${n.motivo.includes('cilindro') ? 'Cilindro' : 'Agujero'} ocupado por ${mismo ? `${esFemenino(v.nombre) ? 'otra' : 'otro'} ${v.nombre}` : n.con && !nombrePropio(n.con) ? conArticulo(otra) : otra} · prueba con Siguiente`);
    }
    case 'choca':
      return no('choca', `No cabe aquí: chocaría con ${!n.con ? 'otra pieza' : nombrePropio(n.con) ? nombreDe(n.con) : conArticulo(nombreDe(n.con))}. Muévelo o gíralo`);
    case 'dos-agujeros':
      if (v.chica) return no('pide-pasador', `${v.nombre} · pon antes un Eje chico, y entra en él`);
      return no('pide-pasador', `${v.nombre} · pon antes una Varilla o un Eje, y entra en ${esFemenino('Varilla') ? 'ella' : 'él'}`);
    default:
      return no(null, `No encaja: ${n.motivo}`);
  }
}

/** F19 (`Transmision.md`): lo que se dice de una pieza de la transmisión. null: lo de siempre. Pura. */
function textoTransmision(v: VistaMano, nombreDe: (uid: string) => string): TextoPlaca | null {
  const t = v.transmision;
  if (!t) return null;
  const aviso = textoDeAviso(t, v.valida, nombreDe);
  if (aviso) {
    const icono = aviso.impide ? 'no' : aviso.motivo === 'sin-ruedas' ? 'mueve' : 'avisa';
    return { icono, texto: aviso.motivo === 'espacio' && !aviso.impide ? `${v.nombre} · ${aviso.texto}` : aviso.texto, motivo: aviso.motivo };
  }
  if (v.encaje.estado === 'lejos' && t.antes) return { icono: 'mueve', texto: `${v.nombre} · ${t.antes}`, motivo: null };
  if (v.encaje.estado !== 'conector' || !v.valida) return null;
  const donde = v.encaje.candidatos[v.encaje.elegido ?? 0]?.nombre ?? '';
  return { icono: 'fija', texto: `${v.pegando ? 'Pegar · ' : ''}${textoDeSitio(t, v.nombre, donde)}${v.guiada ? `: ${esFemenino(v.nombre) ? 'tócala para dejarla ahí' : 'tócalo para dejarlo ahí'}` : ''}`, motivo: null };
}

const A_DONDE: Record<FormaDeEncajar, string> = { entra: 'a un agujero o a un botón', recibe: 'a una Varilla o a un Eje', botones: 'a los botones de otra pieza', brida: 'a la brida de un motor' };
const A_DONDE_CHICA: Record<FormaDeEncajar, string> = { ...A_DONDE, entra: 'a un agujero', recibe: 'a un Eje chico' };

/** Lo que dice la placa de la barra: ícono, texto y motivo. `enVivo`: si «Mecanismos en vivo» está encendido (D-47). Pura. */
export function textoPlaca(v: VistaMano, opciones: { enVivo: boolean; hayPiezas: boolean; forma: FormaDeEncajar | null; nombreDe: (uid: string) => string; /** ¿Le puso nombre quien arma? Entonces va sin artículo. */ nombrePropio?: (uid: string) => boolean; /** F17: con qué cierra la biela o el pistón y qué va a hacer («se une a la Biela · sube y baja 50 mm»). */ lazo?: string | null; /** F17: lo que pesa la pieza con la medida elegida («0,8 kg»). */ peso?: string | null; /** F17: la pieza del motor que tiene que estar antes que esta («el Bloque»); null si no falta. */ antes?: string | null }): TextoPlaca {
  const codigo = v.encaje.noEncaja?.codigo;
  if (opciones.antes && !v.guiada && (v.encaje.estado === 'lejos' || codigo === 'dos-agujeros')) return { icono: 'mueve', texto: `${v.nombre} · primero va ${opciones.antes}: tócalo en la lista`, motivo: null };
  const deTransmision = textoTransmision(v, opciones.nombreDe);
  if (deTransmision) return deTransmision;
  const no = textoNoEncaja(v, opciones.nombreDe, opciones.nombrePropio ?? (() => false));
  if (no) return no;
  const e = v.encaje;
  const quien = `${v.pegando ? 'Pegar · ' : ''}${v.nombre}${opciones.peso && !v.guiada ? ` · ${opciones.peso}` : ''}`;
  if (e.estado === 'lejos') {
    const texto = !opciones.hayPiezas ? 'toca el suelo del taller para empezar' : `${esFemenino(v.nombre) ? 'acércala' : 'acércalo'} ${opciones.forma && !v.suelto ? (v.chica ? A_DONDE_CHICA : A_DONDE)[opciones.forma] : 'a otra pieza'}`;
    return { icono: 'mueve', texto: `${quien} · ${texto}`, motivo: null };
  }
  if (!v.valida) return { icono: 'no', texto: mayuscula(v.motivo?.startsWith('no ') ? v.motivo : `no cabe aquí: ${v.motivo ?? 'hay otra pieza'}`), motivo: 'choca' };
  const espejo = v.gemela ? ' · y su gemelo del otro lado' : '';
  const nota = v.nota ? ` · ${v.nota}` : '';
  // F17 (D-153): con quién engrana, a qué relación y hacia dónde, o por qué no.
  const engrane = v.engrane ? ` · ${v.engrane.texto}` : '';
  if (e.estado === 'superficie') return { icono: 'mueve', texto: `${quien}${nota || (opciones.hayPiezas ? ' · suelta por la superficie' : ' · se apoya en el suelo')}${engrane}${espejo}`, motivo: null };
  // F17 (D-152): la guía ya la puso en su sitio; falta dejarla ahí.
  if (v.guiada) return { icono: 'fija', texto: `${quien} · ${opciones.lazo ?? 'ya está en su lugar'}: ${esFemenino(v.nombre) ? 'tócala para dejarla ahí, o arrástrala' : 'tócalo para dejarlo ahí, o arrástralo'}`, motivo: null };
  const c = e.elegido === null ? null : e.candidatos[e.elegido];
  const donde = c?.nombre ?? '';
  const gira = e.union === 'bisagra';
  const desliza = e.union === 'corredera';
  const verbo = e.estado === 'cuadricula' ? `en la ${donde}` : /^(agujero|cilindro)/.test(donde) ? `entra en el ${donde}` : `pasa por el ${donde}`;
  const queda = gira || desliza ? `va a ${gira ? 'girar' : 'deslizar'}${opciones.enVivo || v.tipo.startsWith('motor-') ? '' : ' (al probar, solo con «Mecanismos en vivo»)'}` : `queda ${esFemenino(v.nombre) ? 'fija' : 'fijo'}`;
  if (opciones.lazo) return { icono: 'mueve', texto: `${quien} · ${verbo} y ${opciones.lazo}${espejo}`, motivo: null };
  return { icono: gira ? 'gira' : desliza ? 'mueve' : 'fija', texto: `${quien} · ${verbo}${nota} · ${queda}${engrane}${espejo}`, motivo: null };
}

export interface AccionesMano {
  girar(): void;
  siguiente(): void;
  suelto(): void;
  colocar(): void;
  soltarPieza(): void;
  eje(e: EjeGiro): void;
  espejo(): void;
  libre(): void;
  unirAMano(): void;
  deshacer(): void;
  elegirConector(indice: number): void;
  /** F17: le da a la pieza la medida con que entra. */
  arreglar(): void;
}

const ICONOS: Record<IconoPlaca, string> = {
  gira: '⟳',
  fija: '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="7" width="10" height="7" rx="1.5" fill="currentColor"/><path d="M5 7V5a3 3 0 0 1 6 0v2"/></svg>',
  no: '✕',
  mueve: '✥',
  avisa: '⚠',
};
const QUE_ES: Record<IconoPlaca, string> = { gira: 'Va a girar', fija: 'Queda fija', no: 'No se puede', mueve: 'En la mano', avisa: 'Se puede, con un aviso' };

/** Cuánto dura a la vista «Encajó en la Viga» con su Deshacer, en ms. */
const ENCAJADA_MS = 2500;
const DESTELLO_MS = 180;
/** Dos conectores a menos de esto en pantalla no dejan sitio para tocar sus números, en px. */
const JUNTOS_PX = 64;

const RAYAS = Array.from({ length: 8 }, (_, i) => `<i style="--n:${i}"></i>`).join('');

export class BarraMano {
  readonly caja: HTMLElement;
  private readonly capa: HTMLElement;
  private vista: VistaMano | null = null;
  private placa: TextoPlaca | null = null;
  private encajada: { texto: string; hasta: number } | null = null;
  private reloj = 0;
  private masAbierta = false;
  private firma = '';
  private readonly partes: Record<'icono' | 'texto' | 'cuenta', HTMLElement>;

  constructor(
    private readonly raiz: HTMLElement,
    private readonly acciones: AccionesMano,
  ) {
    this.capa = document.createElement('div');
    this.capa.className = 'bl-mano-capa';
    this.caja = document.createElement('section');
    this.caja.className = 'bl-mano';
    this.caja.dataset.prueba = 'mano';
    this.caja.setAttribute('aria-label', 'Pieza en la mano');
    this.caja.hidden = true;
    this.caja.innerHTML = `
      <p class="bl-mano-teclas" data-prueba="mano-teclas"><kbd>flechas</kbd> mueven <kbd>]</kbd> siguiente <kbd>R</kbd> gira <kbd>Alt</kbd> suelto <kbd>Intro</kbd> coloca <kbd>Esc</kbd> suelta la pieza</p>
      <div class="bl-mano-placa" data-prueba="mano-placa">
        <span class="bl-mano-icono" role="img"></span>
        <span class="bl-mano-texto" role="status"></span>
        <button type="button" class="bl-mano-deshacer" data-mano="arreglar" data-prueba="mano-arreglar" hidden></button>
        <button type="button" class="bl-mano-deshacer" data-mano="deshacer" data-prueba="mano-deshacer">Deshacer</button>
        <button type="button" class="bl-mano-soltar" data-mano="soltar" data-prueba="mano-soltar" data-accion="cancelar" aria-label="Soltar la pieza sin ponerla" title="Soltar la pieza (Esc)">✕</button>
      </div>
      <div class="bl-mano-mas" data-prueba="mano-mas" hidden>
        <span class="bl-mano-rotulo" id="bl-mano-eje">Girar sobre</span>
        <span class="bl-mano-ejes" role="group" aria-labelledby="bl-mano-eje">${(['x', 'y', 'z'] as const).map((e) => `<button type="button" class="bl-boton" data-mano-eje="${e}" data-prueba="eje-${e}" aria-pressed="false" title="Girar sobre el eje ${e.toUpperCase()} (tecla ${e.toUpperCase()})">Eje ${e.toUpperCase()}</button>`).join('')}</span>
        <button type="button" class="bl-boton" data-mano="espejo" data-prueba="colocar-espejo" aria-pressed="false" title="Repite del otro lado lo que pongas (M)">⇋ Espejo</button>
        <button type="button" class="bl-boton" data-mano="libre" data-prueba="mano-libre" title="Sin unir a nada, donde toques: abre la hoja con el paso y los giros de 15°">Colocar libre</button>
        <button type="button" class="bl-boton" data-mano="unir" data-prueba="mano-unir" title="Suelta la pieza y abre Conectar · Unir">Unir a mano</button>
      </div>
      <div class="bl-mano-fila" role="toolbar" aria-label="Mandos de la pieza en la mano">
        ${this.mando('girar', '⟳', 'Girar 90°', 'girar-mas', 'Gira la pieza (R; con Mayús, al revés)')}
        ${this.mando('siguiente', '⇥', 'Siguiente', 'mano-siguiente', 'Pasa al otro conector que sirve (])')}
        ${this.mando('suelto', '◌', 'Suelto', 'mano-suelto', 'Apaga conectores y cuadrícula: manda la superficie (mantener Alt)')}
        ${this.mando('mas', '⋯', 'Más', 'mano-mas-boton', 'Eje de giro, espejo y unir a mano')}
        <button type="button" class="bl-mano-colocar" data-mano="colocar" data-accion="confirmar" data-prueba="confirmar" title="Deja la pieza ahí (Intro)">Colocar</button>
      </div>`;
    // Lo llena el paso de la medida (`src/ui/medidas.ts`).
    this.caja.querySelector('.bl-mano-fila')!.prepend(nuevoHueco('medida'));
    raiz.append(this.capa, this.caja);
    const parte = (c: string) => this.caja.querySelector<HTMLElement>(c)!;
    this.partes = { icono: parte('.bl-mano-icono'), texto: parte('.bl-mano-texto'), cuenta: parte('[data-mano="siguiente"] .bl-mano-nombre') };
    this.caja.addEventListener('click', (e) => this.alTocar(e));
    this.capa.addEventListener('click', (e) => {
      const b = (e.target as Element).closest<HTMLElement>('.bl-conector-num');
      if (b) this.acciones.elegirConector(Number(b.dataset.indice));
    });
  }

  private mando(id: string, icono: string, nombre: string, prueba: string, ayuda: string): string {
    const estado = id === 'suelto' ? 'aria-pressed="false"' : id === 'mas' ? 'aria-expanded="false"' : '';
    return `<button type="button" class="bl-mano-mando" data-mano="${id}" data-prueba="${prueba}" ${estado} title="${ayuda}"><span class="bl-mano-dibujo" aria-hidden="true">${icono}</span><span class="bl-mano-nombre">${nombre}</span></button>`;
  }

  private alTocar(e: Event): void {
    const b = (e.target as Element).closest<HTMLButtonElement>('button');
    if (!b || b.getAttribute('aria-disabled') === 'true') return;
    if (b.dataset.manoEje) return this.acciones.eje(b.dataset.manoEje as EjeGiro);
    switch (b.dataset.mano) {
      case 'girar': return this.acciones.girar();
      case 'siguiente': return this.acciones.siguiente();
      case 'suelto': return this.acciones.suelto();
      case 'colocar': return this.acciones.colocar();
      case 'soltar': return this.vista ? this.acciones.soltarPieza() : this.terminarEncajada();
      case 'arreglar': return this.acciones.arreglar();
      case 'espejo': return this.acciones.espejo();
      case 'libre': return this.acciones.libre();
      case 'unir': return this.acciones.unirAMano();
      case 'deshacer':
        this.terminarEncajada();
        return this.acciones.deshacer();
      case 'mas':
        this.masAbierta = !this.masAbierta;
        return this.pintar();
    }
  }

  mostrar(v: VistaMano | null, placa: TextoPlaca | null): void {
    // Otra pieza en la mano, o la misma ya con sitio, manda sobre «Encajó en…».
    if (v && (v.encaje.estado !== 'lejos' || v.tipo !== this.vista?.tipo)) this.encajada = null;
    if (!v) this.masAbierta = false;
    this.vista = v;
    this.placa = placa;
    this.pintar();
  }

  mostrarEncajada(texto: string): void {
    this.encajada = { texto, hasta: performance.now() + ENCAJADA_MS };
    window.clearTimeout(this.reloj);
    this.reloj = window.setTimeout(() => this.terminarEncajada(), ENCAJADA_MS);
    this.pintar();
  }

  private terminarEncajada(): void {
    window.clearTimeout(this.reloj);
    this.encajada = null;
    this.pintar();
  }

  /** Ocho rayas y un aro donde encajó, 180 ms; con «Menos movimiento», el aro quieto. */
  destello(x: number, y: number): void {
    const d = document.createElement('div');
    d.className = 'bl-destello';
    d.style.left = `${x}px`;
    d.style.top = `${y}px`;
    d.innerHTML = RAYAS;
    this.capa.append(d);
    window.setTimeout(() => d.remove(), DESTELLO_MS);
  }

  /** Con la pieza tomada desde el teclado, el foco pasa a «Colocar»: en la paleta, Intro volvería a tocar la misma pieza en vez de colocarla. */
  tomarFoco(): void {
    if (document.activeElement?.matches('.bl-paleta :focus-visible')) this.caja.querySelector<HTMLElement>('[data-mano="colocar"]')!.focus({ preventScroll: true });
  }

  fijarRitmo(bajo: boolean): void {
    if (bajo) this.caja.dataset.ritmo = 'bajo';
    else delete this.caja.dataset.ritmo;
  }

  private pintar(): void {
    const v = this.vista;
    const encajada = this.encajada;
    this.caja.hidden = !v && !encajada;
    const estado = encajada ? 'encajada' : (v?.encaje.estado ?? '');
    if (v) this.raiz.dataset.mano = estado;
    else delete this.raiz.dataset.mano;
    if (this.caja.hidden) return;
    const p: TextoPlaca | null = encajada ? { icono: 'fija', texto: encajada.texto, motivo: null } : this.placa;
    const e = v?.encaje;
    const cuantos = e?.estado === 'conector' ? e.candidatos.length : 0;
    const lejos = !e || e.estado === 'lejos';
    const firma = JSON.stringify([estado, p, !!v, cuantos, e?.elegido, v?.suelto, v?.eje, v?.espejo, v?.valida, v?.pegando, v?.conectores, v?.arreglo?.texto, v?.transmision?.semiejes, this.masAbierta]);
    if (firma === this.firma) return;
    this.firma = firma;
    const d = this.caja.dataset;
    d.estado = estado;
    d.vacia = v ? 'no' : 'si';
    d.espejo = String(!!v?.espejo);
    // F19 (`Transmision.md`): qué pieza de la transmisión es y con cuántos ejes queda.
    const t = encajada ? null : v?.transmision;
    if (t) [d.pieza, d.mano] = [t.papel, estado];
    else {
      delete d.pieza;
      delete d.mano;
    }
    if (t?.semiejes) d.semiejes = String(t.semiejes);
    else delete d.semiejes;
    if (p?.motivo && !t?.aviso) d.motivo = p.motivo;
    else delete d.motivo;
    if (p?.motivo && t?.aviso) d.manoMotivo = p.motivo;
    else delete d.manoMotivo;
    if (p) {
      this.partes.icono.innerHTML = encajada ? '✓' : ICONOS[p.icono];
      this.partes.icono.dataset.icono = p.icono;
      this.partes.icono.setAttribute('aria-label', encajada ? 'Listo' : QUE_ES[p.icono]);
      this.partes.texto.textContent = p.texto;
    }
    const boton = (id: string) => this.caja.querySelector<HTMLButtonElement>(`[data-mano="${id}"]`)!;
    const apagar = (id: string, si: boolean) => boton(id).setAttribute('aria-disabled', String(si));
    boton('deshacer').hidden = !encajada;
    const arreglo = encajada ? null : v?.arreglo;
    boton('arreglar').hidden = !arreglo;
    if (arreglo) boton('arreglar').textContent = arreglo.texto;
    if ((v?.conectores ?? 0) > 1) d.conectores = String(v!.conectores);
    else delete d.conectores;
    boton('soltar').setAttribute('aria-label', v ? 'Soltar la pieza sin ponerla' : 'Cerrar');
    this.partes.cuenta.textContent = cuantos > 1 ? `Siguiente ${(e!.elegido ?? 0) + 1} de ${cuantos}` : 'Siguiente';
    boton('girar').querySelector('.bl-mano-nombre')!.textContent = e?.estado === 'superficie' || v?.suelto ? 'Girar 15°' : 'Girar 90°';
    apagar('girar', lejos);
    apagar('siguiente', !!v?.suelto);
    apagar('colocar', lejos || !v?.valida);
    boton('colocar').textContent = v?.pegando ? 'Pegar aquí' : 'Colocar';
    boton('suelto').setAttribute('aria-pressed', String(!!v?.suelto));
    boton('mas').setAttribute('aria-expanded', String(this.masAbierta));
    boton('espejo').setAttribute('aria-pressed', String(!!v?.espejo));
    this.caja.querySelector<HTMLElement>('.bl-mano-mas')!.hidden = !this.masAbierta || !v;
    for (const b of this.caja.querySelectorAll<HTMLElement>('[data-mano-eje]')) b.setAttribute('aria-pressed', String(b.dataset.manoEje === v?.eje));
  }

  /** Pone los aros y los números de los conectores a la vista donde se ven ahora (llamar en cada cuadro). */
  seguir(aPantalla: (p: VistaMano['luces'][number]['posicion']) => { x: number; y: number }): void {
    const v = this.vista;
    const luces = v?.luces ?? [];
    const no = !!v?.encaje.noEncaja;
    const n = v?.encaje.candidatos.length ?? 0;
    const pares = [...this.capa.querySelectorAll<HTMLElement>('.bl-conector')];
    const lugares = luces.map((l) => aPantalla(l.posicion));
    luces.forEach((l, i) => {
      let e = pares[i];
      if (!e) {
        e = document.createElement('div');
        e.className = 'bl-conector';
        e.innerHTML = '<span class="bl-halo"></span><button type="button" class="bl-conector-num"></button>';
        this.capa.append(e);
      }
      const elegido = l.indice === v!.encaje.elegido;
      const { x, y } = lugares[i]!;
      // Con los agujeros tan juntos que un número cae sobre el de al lado, el toque es para el agujero: se pasa de uno a otro con «Siguiente».
      e.classList.toggle('bl-conector--junto', lugares.some((o, j) => j !== i && Math.hypot(o.x - x, o.y - y) < JUNTOS_PX));
      e.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      const halo = e.firstElementChild as HTMLElement;
      halo.className = `bl-halo${elegido ? ' bl-halo--elegido' : ''}${elegido && no ? ' bl-halo--no' : ''}`;
      const num = e.lastElementChild as HTMLElement;
      num.hidden = n < 2;
      const texto = String(l.indice + 1);
      if (num.textContent !== texto) num.textContent = texto;
      num.dataset.indice = String(l.indice);
      num.dataset.conector = texto;
      num.setAttribute('aria-current', String(elegido));
      num.setAttribute('aria-label', `Conector ${texto}: ${v!.encaje.candidatos[l.indice]?.nombre ?? ''}`);
    });
    for (const e of pares.slice(luces.length)) e.remove();
  }
}

/** «Encajó en la Viga», con el nombre de la pieza a la que se unió. */
export const textoEncajada = (con: string): string => mayuscula(`encajó en ${conArticulo(con)}`);

/**
 * Las cifras de antes y después en el panel Vehículo mientras la pieza está en la mano: «320 kg ▲ · antes 292 kg». Solo decora lo que el panel ya muestra;
 * null lo deja como estaba.
 */
export class CifrasDeMano {
  private puestas: { cifra: HTMLElement; numero: HTMLElement; antes: string; nota: HTMLElement }[] = [];

  constructor(private readonly panel: () => HTMLElement | null) {}

  mostrar(d: DiferenciaStats | null): void {
    for (const p of this.puestas) {
      p.nota.remove();
      p.numero.textContent = p.antes;
      p.cifra.classList.remove('bl-cifra--mano');
    }
    this.puestas = [];
    const panel = this.panel();
    if (!d || !panel) return;
    const filas = new Map([...panel.querySelectorAll<HTMLElement>('.bl-cifra[data-nombre]')].map((e) => [e.dataset.nombre!, e]));
    for (const c of d.cambios) {
      if (c.sentido === 'igual') continue;
      const cifra = filas.get(c.antes.nombre);
      const numero = cifra?.querySelector<HTMLElement>('.bl-cifra__numero');
      const texto = formatear(c.despues.valor, c.despues.decimales);
      const viejo = formatear(c.antes.valor, c.antes.decimales);
      if (!cifra || !numero || texto === viejo) continue;
      const nota = document.createElement('small');
      nota.className = `bl-cifra__antes${c.esMejor === null ? '' : c.esMejor ? ' bl-cifra__antes--mejor' : ' bl-cifra__antes--peor'}`;
      const flecha = c.sentido === 'sube' ? '▲ · ' : c.sentido === 'baja' ? '▼ · ' : '';
      nota.textContent = `${flecha}antes ${viejo}${c.antes.valor === null ? '' : ` ${c.antes.unidad}`}${c.despues.valor === null && c.despues.motivo ? ` · ${c.despues.motivo}` : ''}`;
      numero.closest('.bl-cifra__valor')!.after(nota);
      this.puestas.push({ cifra, numero, antes: numero.textContent ?? '', nota });
      numero.textContent = texto;
      cifra.classList.add('bl-cifra--mano');
    }
  }
}
