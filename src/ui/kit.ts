// Nodo `kit-etapas` (F18, `KitEtapas.md` v2): la pantalla de un kit que se arma por etapas. El panel va en el hueco `guia` del panel derecho, el sitio de la guía del motor: una
// sola cosa por hacer con su porqué y su botón, las piezas de la etapa y «Completar la etapa». Encima de la escena, el aro de la que sigue; abajo, la pista, las teclas y la
// pregunta de salir. `vistaDeKit` pone el avance en palabras (pura) y el resto solo dibuja. Los nombres de etapas y piezas pueden venir de otra persona: salen escapados.
import type { Uid, Vec3 } from '../contratos/comunes';
import { hechasDe, juntarIguales, type EstadoPiezaKit, type PiezaKit } from '../contratos/kit';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { conArticulo, esFemenino, nombreCortoDeTipo } from '../editor/conectores/nombres';
import { marchasEnTexto, piezasDeCajaEnPalabras } from '../editor/mesa/vista-caja';
import { leerCajaDe } from '../transmision/caja-armada';
import { estaMal, llevarPieza, nombreEnFrase, type AvanceKit } from '../kits';
import { cajaOrientada, type BuscarDef } from '../vehiculo/geometria';
import { escapar } from './cifras';
import { Lugares } from './guia-motor';
import { huecosDe } from './mesa';
import './kit.css';

/** Lo que hace cada botón del panel. */
export type BotonKit = 'poner' | 'arreglar' | 'mesa' | 'girar' | 'probar' | 'otra-vez' | 'cerrar' | 'completar' | 'dejar-asi' | 'salir' | 'marcha';

export interface FilaKit {
  nombre: string;
  /** Cuántas iguales hay en la etapa. */
  cuantas: number;
  nota: string;
  estado: 'hecha' | 'falta' | 'mal';
  /** La que se toma al tocar la fila, por su uid en la referencia; null si ya están todas. */
  toma: Uid | null;
  esLaQueSigue: boolean;
}

/** El panel, en palabras. */
export interface VistaKit {
  nombre: string;
  hechas: number;
  total: number;
  /** Desde 1. Con el kit terminado, la última. */
  etapa: number;
  etapas: number;
  nombreEtapa: string;
  barra: EstadoPiezaKit[][];
  tono: 'sigue' | 'mal' | 'listo';
  titulo: string;
  texto: string;
  principal: { id: BotonKit; texto: string; tecla: string } | null;
  secundaria: { id: BotonKit; texto: string } | null;
  filas: FilaKit[];
  /** «Completar la etapa» está a la vista. */
  completar: boolean;
  /** Las que pusiste y no son del kit. */
  deMas: number;
  /** Las que el catálogo ya no tiene. */
  huecos: number;
  /** Qué problema se dice (`[data-kit-no]`), si la etapa volvió a abrirse y si hay que ir a la mesa. */
  no: 'sin-unir' | 'otra-medida' | 'fuera' | 'otra' | null;
  atras: boolean;
  mesa: 'ida' | null;
  /** De qué es, si tiene algo propio que mostrar (`[data-kit]`): una caja de cambios (F19). */
  de: 'caja' | null;
}

export interface OpcionesVista {
  /** La etapa es de un conjunto y su mesa no está abierta. */
  faltaMesa: boolean;
  /** Qué ofrece un kit terminado. */
  alListo: 'girar' | 'probar' | 'marcha';
  /** El kit se acaba de volver a abrir donde se dejó. */
  sigueDeAntes: boolean;
  /** La pieza del kit que va en la mano, por su uid en la referencia. */
  enMano: Uid | null;
}

const mayuscula = (t: string): string => t.replace(/^\p{Ll}/u, (x) => x.toUpperCase());
const numero = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 });
const NOTA_MAL: Record<Exclude<EstadoPiezaKit, 'hecha'>, string> = { falta: 'falta', 'sin-unir': 'sin unir', 'otra-medida': 'de otra medida', 'fuera-de-lugar': 'fuera de lugar' };
const CLASE_NO = { 'sin-unir': 'sin-unir', 'otra-medida': 'otra-medida', 'fuera-de-lugar': 'fuera', falta: 'otra' } as const;
const COMPARA: Record<string, [mas: string, menos: string]> = { ancho: ['más anch', 'más angost'], alto: ['más alt', 'más baj'], largo: ['más larg', 'más cort'], diametro: ['más grande', 'más chic'] };
/** Hacia dónde tiene que ir, por el eje en que más le falta: X a la izquierda, Y arriba, Z adelante. */
const HACIA: [mas: string, menos: string][] = [['más a la izquierda', 'más a la derecha'], ['más arriba', 'más abajo'], ['más adelante', 'más atrás']];

/** El problema de una pieza que está puesta y no cuenta, en palabras: título, porqué y botón (la tabla «Una pieza que no cuenta» del contrato). Pura. */
function problema(a: AvanceKit, referencia: GrafoVehiculo, armado: GrafoVehiculo, def: BuscarDef, p: PiezaKit, iguales: number): { titulo: string; texto: string; boton: string } {
  const suya = referencia.piezas.find((x) => x.uid === p.pieza)!;
  const la = nombreEnFrase(def(suya.tipo), suya);
  const fem = la.startsWith('la ');
  const solo = la.replace(/^(la|el) /, '');
  const [o, una, esta] = fem ? ['a', 'una', 'Esta'] : ['o', 'un', 'Este'];
  const lo = fem ? 'la' : 'lo';
  const cual = iguales > 1 ? `${mayuscula(una)} ${solo}` : mayuscula(la);
  const d = p.detalle;
  if (d?.tipo === 'ocupado') {
    const otra = armado.piezas.find((x) => x.uid === d.pieza)!;
    const suNombre = nombreCortoDeTipo(def(otra.tipo)?.nombre ?? otra.tipo);
    const otraFem = esFemenino(suNombre);
    return { titulo: `Aquí va ${una} ${solo}`, texto: `Pusiste ${otraFem ? 'una' : 'un'} ${suNombre}. Puedes dejar${otraFem ? 'la' : 'lo'}: se queda en lo tuyo, pero no cuenta para el kit.`, boton: `Cambiar${otraFem ? 'la' : 'lo'} por ${la}` };
  }
  if (p.estado === 'otra-medida') {
    if (d?.tipo !== 'medida') return { titulo: `${esta} ${solo} no es como ${fem ? 'la' : 'el'} del kit`, texto: `${p.motivo} Vale para lo tuyo, pero no cuenta para el kit.`, boton: `Poner${lo} como ${fem ? 'la' : 'el'} del kit` };
    const par = COMPARA[d.medida];
    const como = par && (d.tiene > d.pide ? par[0] : par[1]);
    const unidad = d.unidad === '°' ? '°' : ` ${d.unidad}`;
    return {
      titulo: `${esta} ${solo} ${como ? `es ${como}${/[^e]$/.test(como) ? o : ''}` : 'tiene otra medida'}`,
      texto: `${como ? 'Mide' : `${d.nombre}:`} ${numero.format(d.tiene)}${unidad} y ${fem ? 'la' : 'el'} del kit, ${numero.format(d.pide)}. Vale para lo tuyo, pero no cuenta para el kit.`,
      boton: `Poner${lo} de ${numero.format(d.pide)}${unidad}`,
    };
  }
  if (p.estado === 'fuera-de-lugar') {
    const va = llevarPieza(a.marco, suya).posicion;
    const esta0 = armado.piezas.find((x) => x.uid === p.puesta)!.posicion;
    const falta = va.map((v, i) => v - esta0[i]!);
    const eje = falta.reduce((m, v, i) => (Math.abs(v) > Math.abs(falta[m]!) + 1e-6 ? i : m), 0);
    const girada = d?.tipo === 'lugar' && p.motivo!.startsWith('Está girad');
    return {
      titulo: girada ? `${esta} ${solo} está girad${o}` : `${esta} ${solo} va ${HACIA[eje]![falta[eje]! > 0 ? 0 : 1]}`,
      texto: girada ? `Le sobran ${numero.format(d.giroGrados)}° de giro.` : d?.tipo === 'lugar' ? `Está a ${numero.format(d.distanciaMm)} mm de su silueta.` : p.motivo!,
      boton: `Llevar${lo} a su lugar`,
    };
  }
  if (p.motivo!.startsWith('Falta el cable')) return { titulo: 'Falta un cable', texto: `${p.motivo} Sin él no funciona.`, boton: 'Poner el cable' };
  if (/pegad[ao] también|de otra manera/.test(p.motivo!)) return { titulo: `${cual} está mal unid${o}`, texto: p.motivo!, boton: `Unir${lo} bien` };
  return { titulo: `${cual} no está unid${o}`, texto: `${p.motivo} Al probar se caería.`, boton: `Unir${lo}` };
}

/** Lo que muestra el panel. Pura. */
export function vistaDeKit(a: AvanceKit, referencia: GrafoVehiculo, armado: GrafoVehiculo, def: BuscarDef, op: OpcionesVista): VistaKit {
  const { etapas } = a.comparacion;
  const i = a.etapa ?? etapas.length - 1;
  const e = etapas[i]!;
  const laOcupa = new Set(etapas.flatMap((x) => x.piezas).flatMap((p) => (p.detalle?.tipo === 'ocupado' ? [p.detalle.pieza] : [])));
  // El kit de una caja de cambios llama a cada pieza por lo que hace en ella, y dice para qué sirve (F19, `CajaArmada.md`).
  const deCaja = piezasDeCajaEnPalabras(referencia, def);
  const enFrase = (p: GrafoVehiculo['piezas'][number]): string => {
    const suyo = deCaja?.get(p.uid)?.nombre;
    return suyo ? conArticulo(suyo) : nombreEnFrase(def(p.tipo), p);
  };
  const base: VistaKit = {
    nombre: referencia.nombre || 'Kit',
    hechas: a.hechas,
    total: a.total,
    etapa: i + 1,
    etapas: etapas.length,
    nombreEtapa: a.listo ? 'Terminado' : e.nombre,
    barra: etapas.map((x) => x.piezas.map((p) => (p.detalle?.tipo === 'ocupado' ? 'fuera-de-lugar' : p.estado))),
    tono: 'sigue',
    titulo: '',
    texto: '',
    principal: null,
    secundaria: null,
    filas: [],
    completar: false,
    deMas: a.comparacion.deMas.filter((u) => !laOcupa.has(u)).length,
    huecos: a.comparacion.huecos.length,
    no: null,
    atras: false,
    mesa: null,
    de: deCaja ? 'caja' : null,
  };
  if (a.listo || !a.sigue) {
    const caja = op.alListo === 'marcha' ? leerCajaDe(armado, def, armado.piezas[0]?.conjunto ?? null)?.datos : null;
    if (caja) return { ...base, tono: 'listo', titulo: 'Es una caja de cambios', texto: `${marchasEnTexto(caja)}. Cambia de marcha y mira cómo gira la salida.`, principal: { id: 'marcha', texto: 'Cambiar de marcha', tecla: '.' } };
    const gira = op.alListo === 'girar';
    return {
      ...base,
      tono: 'listo',
      titulo: gira ? '¡Listo! Ahora hazlo girar' : '¡Listo! Ahora pruébalo',
      texto: gira ? 'Da la vuelta entera y ya tiene su combustible.' : 'Las piezas del kit están en su sitio, unidas como en él.',
      principal: gira ? { id: 'girar', texto: 'Verlo girar ▶', tecla: 'Q' } : { id: 'probar', texto: 'Probar ▶', tecla: 'Q' },
    };
  }

  const cable = new Set(referencia.cables.flatMap((c) => [c.desde, c.hasta]));
  const nombreDe = (uid: Uid) => {
    const p = referencia.piezas.find((x) => x.uid === uid)!;
    const suyo = deCaja?.get(uid)?.nombre;
    return suyo ? mayuscula(suyo) : nombreCortoDeTipo(def(p.tipo)?.nombre ?? p.tipo);
  };
  // El cable entra con la que tiene la energía: es la que se anuncia con él.
  const conCable = (uid: Uid) => {
    const d = def(referencia.piezas.find((x) => x.uid === uid)!.tipo);
    return cable.has(uid) && (!!d?.combustible || d?.categoria === 'bateria') ? ' con cable' : '';
  };
  const sigue = a.sigue;
  // Dos iguales que hacen cosas distintas van cada una en su fila: el eje de entrada y el de salida.
  const grupos = juntarIguales(e).flatMap((g) => {
    const nombres = [...new Set(g.piezas.map((p) => deCaja?.get(p.pieza)?.nombre))];
    return nombres.length < 2 ? [g] : nombres.map((n) => g.piezas.filter((p) => deCaja!.get(p.pieza)!.nombre === n)).map((piezas) => ({ ...g, piezas, sinHacer: piezas.filter((p) => p.estado !== 'hecha').length }));
  });
  const suGrupo = grupos.find((g) => g.piezas.some((p) => p.pieza === sigue.pieza))!;
  const filas = grupos.map((g): FilaKit => {
    const mal = g.piezas.filter(estaMal);
    const primera = g.piezas.find((p) => p.pieza === sigue.pieza) ?? mal[0] ?? g.piezas.find((p) => p.estado !== 'hecha');
    const n = g.piezas.length;
    const uid = g.piezas[0]!.pieza;
    const nombre = nombreDe(uid) + conCable(uid);
    const malNota = mal[0]?.detalle?.tipo === 'ocupado' ? 'hay otra pieza' : mal[0] ? `${n > 1 ? `${mal.length} ` : ''}${NOTA_MAL[mal[0].estado as Exclude<EstadoPiezaKit, 'hecha'>]}` : '';
    const nota = mal.length ? malNota : !g.sinHacer ? `${esFemenino(nombre) || n > 1 ? 'puesta' : 'puesto'}${n > 1 ? 's' : ''}` : n > 1 ? `falta${g.sinHacer > 1 ? 'n' : ''} ${g.sinHacer}` : 'falta';
    return { nombre, cuantas: n, nota, estado: mal.length ? 'mal' : g.sinHacer ? 'falta' : 'hecha', toma: primera?.pieza ?? null, esLaQueSigue: g === suGrupo };
  });

  if (op.faltaMesa) {
    const n = e.piezas.length - hechasDe(e);
    return {
      ...base,
      titulo: 'Esta etapa se arma en la mesa',
      texto: `${n === 1 ? 'Falta 1 pieza chica' : `Son ${n} piezas chicas`}. Al terminar, el conjunto vuelve solo a su sitio.`,
      principal: { id: 'mesa', texto: 'Abrir la mesa', tecla: 'Q' },
      completar: true,
      mesa: 'ida',
    };
  }

  const pieza = referencia.piezas.find((x) => x.uid === sigue.pieza)!;
  const la = enFrase(pieza);
  const fem = la.startsWith('la ');
  const lo = fem ? 'la' : 'lo';
  const una = `${fem ? 'una' : 'un'} ${la.replace(/^(la|el) /, '')}`;
  const cuantasFaltan = suGrupo.piezas.filter((p) => p.estado === 'falta').length;
  const mal = estaMal(sigue);
  const suyo = mal ? problema(a, referencia, armado, def, sigue, suGrupo.piezas.length) : null;
  const que = suGrupo.piezas.length > 1 ? una : la;
  const recien = i > 0 && !hechasDe(e) && !a.volvioAtras;
  const texto = deCaja ? deCaja.get(sigue.pieza)!.frase : cuantasFaltan > 1 ? `Toca cualquiera de las ${cuantasFaltan} siluetas y se pone.` : `Toca su silueta y se pone. O arrástra${lo} desde la lista.`;
  const v: VistaKit = {
    ...base,
    filas,
    completar: true,
    tono: mal ? 'mal' : 'sigue',
    titulo: suyo?.titulo ?? (op.sigueDeAntes ? 'Sigues donde lo dejaste' : recien ? `Etapa ${i} lista. Sigue ${que}` : `Sigue ${que}`),
    texto: suyo?.texto ?? (op.sigueDeAntes ? `Van ${a.hechas} de ${a.total}. Ahora toca ${que}.` : texto),
    principal: suyo ? { id: 'arreglar', texto: suyo.boton, tecla: 'Q' } : { id: 'poner', texto: `Poner ${que}`, tecla: 'Q' },
    no: mal ? CLASE_NO[sigue.estado as keyof typeof CLASE_NO] : null,
  };
  if (op.enMano) {
    const m = referencia.piezas.find((x) => x.uid === op.enMano)!;
    const suNombre = enFrase(m);
    const f = suNombre.startsWith('la ') ? 'la' : 'lo';
    return { ...v, tono: 'sigue', no: null, titulo: `${mayuscula(suNombre)} ya está en su lugar`, texto: `Colóca${f}, o lléva${f} a otro sitio.`, principal: null };
  }
  if (!a.volvioAtras) return v;
  const hasta = etapas.findLastIndex((x) => x.piezas.some((p) => p.puesta !== null)) + 1;
  // Con todo lo de después hecho no hay a dónde seguir: solo queda arreglar esta.
  const otra = etapas.findIndex((x, j) => j > i && x.piezas.some((p) => p.estado !== 'hecha'));
  return { ...v, atras: true, titulo: `La etapa ${i + 1} volvió a abrirse`, texto: `${suyo ? `${suyo.titulo}. ${suyo.texto}` : `Falta ${que}.`} Lo de la etapa ${hasta} sigue contado.`, secundaria: otra < 0 ? null : { id: 'dejar-asi', texto: `Dejarlo así y seguir en la etapa ${otra + 1}` } };
}

const boton = (id: BotonKit, texto: string, clase: string, tecla?: string) =>
  `<button type="button" class="bl-boton ${clase}" data-kit-boton="${id}" data-prueba="kit-${id}">${escapar(texto)}${tecla ? ` <kbd>${tecla}</kbd>` : ''}</button>`;
const MARCA = { hecha: '✓', falta: '', mal: '!' } as const;

/** El HTML del panel. Pura. */
export function htmlKit(v: VistaKit): string {
  const fila = (f: FilaKit) => {
    const dentro = `<span class="bl-guia-marca" aria-hidden="true">${f.estado === 'falta' && f.esLaQueSigue ? '●' : MARCA[f.estado]}</span><span class="bl-kit-fila__nombre">${escapar(f.nombre)}${f.cuantas > 1 ? ` ×${f.cuantas}` : ''}</span><small>${escapar(f.nota)}</small>`;
    return `<li>${f.toma === null || f.estado === 'hecha' ? `<span class="bl-kit-fila" data-estado="${f.estado}">${dentro}</span>` : `<button type="button" class="bl-kit-fila" data-estado="${f.estado}" data-kit-pieza="${escapar(f.toma)}"${f.esLaQueSigue ? ' data-sigue' : ''} title="Tócala para tomarla ya en su lugar, o arrástrala a su silueta">${dentro}</button>`}</li>`;
  };
  const casilla = (e: EstadoPiezaKit) => `<i data-estado="${e === 'hecha' ? 'hecha' : e === 'falta' ? 'falta' : 'mal'}"></i>`;
  const n = v.deMas;
  return `<header class="bl-kit-cabeza"><h2>${escapar(v.nombre)}</h2><span class="bl-guia-cuenta">${v.hechas} de ${v.total}</span><button type="button" class="bl-kit-salir" data-kit-boton="salir" data-prueba="kit-salir" aria-label="Salir del kit" title="Salir del kit (Esc)">✕</button></header>
    <p class="bl-kit-etapa"><b>Etapa ${v.etapa} de ${v.etapas}</b> <span>${escapar(v.nombreEtapa)}</span></p>
    <div class="bl-kit-barra" role="img" aria-label="${v.hechas} de ${v.total} piezas puestas">${v.barra.map((e, i) => `<span${i + 1 === v.etapa && v.tono !== 'listo' ? ' data-ahora' : ''}>${e.map(casilla).join('')}</span>`).join('')}</div>
    <section class="bl-guia-ahora bl-kit-ahora" data-tono="${v.tono}" aria-live="polite"${v.no ? ` data-kit-no="${v.no}"` : ''}${v.atras ? ' data-kit-atras' : ''}${v.mesa ? ` data-kit-mesa="${v.mesa}"` : ''}>
      <h3>${v.tono === 'listo' ? '<span aria-hidden="true">✓</span> ' : ''}${escapar(v.titulo)}</h3><p class="bl-guia-texto">${escapar(v.texto)}</p>${v.principal ? boton(v.principal.id, v.principal.texto, 'bl-boton--primario bl-guia-accion', v.principal.tecla) : ''}${v.secundaria ? boton(v.secundaria.id, v.secundaria.texto, 'bl-guia-otra') : ''}
    </section>
    ${v.tono === 'listo' ? `${boton('otra-vez', 'Armarlo otra vez', 'bl-guia-otra')}${boton('cerrar', 'Cerrar el kit y seguir libre', 'bl-guia-otra')}` : ''}
    ${v.filas.length ? `<ul class="bl-kit-filas" aria-label="Las piezas de la etapa">${v.filas.map(fila).join('')}</ul>` : ''}
    ${v.completar ? boton('completar', 'Completar la etapa', 'bl-guia-otra', 'Mayús Q') : ''}
    ${n ? `<p class="bl-kit-nota" data-kit-demas><b>${n} ${n === 1 ? 'pieza tuya' : 'piezas tuyas'} de más.</b> No estorba${n === 1 ? '' : 'n'}: el kit no la${n === 1 ? '' : 's'} cuenta.</p>` : ''}
    ${v.huecos ? `<p class="bl-kit-nota" data-kit-huecos><b>${v.huecos === 1 ? '1 pieza del kit ya no existe' : `${v.huecos} piezas del kit ya no existen`} en el juego.</b> No se pide${v.huecos === 1 ? '' : 'n'}.</p>` : ''}`;
}

/** Lo que va encima y debajo de la escena. */
export interface EscenaKit {
  /** El aro de la que sigue y lo que se dice de la que no cuenta. */
  marcas: { punto: Vec3; texto: string; estorba: boolean }[];
  /** «Faltan 3 en esta etapa…», o las teclas si se va con el teclado; null no dice nada. */
  pista: { texto: string; teclas: boolean } | null;
}

export interface AccionesPantallaKit {
  hacer(b: BotonKit): void;
  /** Tocar la fila de una pieza. */
  tomar(uid: Uid): void;
  /** Arrastrarla: `mover` en cada punto, `soltar` al final; `null` si se cortó. */
  llevar(uid: Uid, x: number, y: number, dedo: boolean): void;
  soltar(donde: { x: number; y: number } | null): void;
}

const ARRASTRE_PX = 8;
const TECLAS = 'Q pone la pieza que sigue · coma y punto pasan a otra · Mayús + Q completa la etapa · Tab recorre la lista · Ctrl + Z la quita · Esc sale';
export const textoPista = (faltan: number, hayDespues: boolean, conTeclado: boolean): { texto: string; teclas: boolean } =>
  conTeclado ? { texto: TECLAS, teclas: true } : { texto: `${faltan === 1 ? 'Falta 1' : `Faltan ${faltan}`} en esta etapa${hayDespues ? ' · lo de puntos va después' : ''}`, teclas: false };

export class PantallaKit {
  private readonly cajas: HTMLElement[];
  private readonly lugares: Lugares;
  private readonly pista = document.createElement('p');
  private readonly pregunta = document.createElement('div');
  private firma = '';
  private marcas = '';
  private alResponder: ((r: 'despues' | 'cerrar' | null) => void) | null = null;
  private volverFoco: HTMLElement | null = null;

  constructor(
    private readonly raiz: HTMLElement,
    private readonly acciones: AccionesPantallaKit,
  ) {
    this.lugares = new Lugares(raiz);
    this.cajas = huecosDe(raiz, 'guia').map((hueco) => {
      const caja = document.createElement('div');
      caja.className = 'bl-kit bl-guia';
      caja.dataset.prueba = 'kit';
      this.oir(caja);
      hueco.addEventListener('pointerdown', (e) => e.stopPropagation());
      return caja;
    });
    this.pista.className = 'bl-pista bl-kit-pista';
    this.pista.hidden = true;
    this.pregunta.className = 'bl-mesa-aviso bl-kit-pregunta';
    this.pregunta.setAttribute('role', 'alertdialog');
    this.pregunta.setAttribute('aria-label', '¿Salir del kit?');
    this.pregunta.hidden = true;
    this.pregunta.addEventListener('click', (e) => {
      const r = (e.target as Element).closest<HTMLElement>('[data-responde]')?.dataset.responde;
      if (r) this.responder(r === 'no' ? null : (r as 'despues' | 'cerrar'));
    });
    this.pregunta.addEventListener('keydown', (e) => {
      // Intro y Espacio pulsan el botón; no llegan al taller.
      if (e.key !== 'Escape') return e.key === 'Enter' || e.key === ' ' ? e.stopPropagation() : undefined;
      e.preventDefault();
      e.stopPropagation();
      this.responder(null);
    });
    raiz.append(this.pista, this.pregunta);
  }

  /** Un toque en una fila la toma; llevarla más de 8 px la arrastra. */
  private oir(caja: HTMLElement): void {
    let a: { uid: Uid; id: number; x: number; y: number; lleva: boolean } | null = null;
    let callar = false;
    caja.addEventListener('click', (e) => {
      if (callar) return void (callar = false);
      const t = e.target as Element;
      const uid = t.closest<HTMLElement>('[data-kit-pieza]')?.dataset.kitPieza;
      if (uid !== undefined) return this.acciones.tomar(uid);
      const b = t.closest<HTMLElement>('[data-kit-boton]')?.dataset.kitBoton;
      if (b) this.acciones.hacer(b as BotonKit);
    });
    caja.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && e.target instanceof HTMLButtonElement) e.stopPropagation();
    });
    caja.addEventListener('pointerdown', (e) => {
      callar = false;
      const f = (e.target as Element).closest<HTMLElement>('[data-kit-pieza]');
      if (f && e.isPrimary && e.button === 0) a = { uid: f.dataset.kitPieza!, id: e.pointerId, x: e.clientX, y: e.clientY, lleva: false };
    });
    // En la ventana: la fila se vuelve a dibujar mientras se arrastra y el puntero se va del panel.
    window.addEventListener('pointermove', (e) => {
      if (!a || e.pointerId !== a.id) return;
      if (!a.lleva && Math.hypot(e.clientX - a.x, e.clientY - a.y) < ARRASTRE_PX) return;
      a.lleva = true;
      this.acciones.llevar(a.uid, e.clientX, e.clientY, e.pointerType !== 'mouse');
    });
    const fin = (e: PointerEvent, corte: boolean) => {
      if (!a || e.pointerId !== a.id) return;
      const llevaba = a.lleva;
      a = null;
      if (!llevaba) return;
      callar = !corte && caja.contains(e.target as Node);
      this.acciones.soltar(corte ? null : { x: e.clientX, y: e.clientY });
    };
    window.addEventListener('pointerup', (e) => fin(e, false));
    window.addEventListener('pointercancel', (e) => fin(e, true));
  }

  get visible(): boolean {
    return this.firma !== '';
  }

  mostrar(v: VistaKit | null, enMesa: boolean, escena: EscenaKit | null, marca: { vuelta: boolean }): void {
    const firma = v ? JSON.stringify([v, enMesa, marca]) : '';
    if (firma !== this.firma) {
      this.firma = firma;
      const huecos = huecosDe(this.raiz, 'guia');
      for (const [i, caja] of this.cajas.entries()) {
        const hueco = huecos[i]!;
        if (!v || !!hueco.closest('.bl-mesa-panel') !== enMesa) {
          caja.remove();
          continue;
        }
        // Quien va con el teclado sigue en la misma fila o en el botón que manda, aunque el panel cambie de la mesa al taller.
        const activo = this.cajas.some((c) => c.contains(document.activeElement)) ? (document.activeElement as HTMLElement).dataset : null;
        caja.innerHTML = htmlKit(v);
        caja.dataset.etapa = String(v.etapa);
        caja.dataset.hechas = String(v.hechas);
        caja.toggleAttribute('data-listo', v.tono === 'listo');
        if (v.de) caja.dataset.kit = v.de;
        else delete caja.dataset.kit;
        if (marca.vuelta) caja.dataset.kitMesa = 'vuelta';
        else delete caja.dataset.kitMesa;
        if (!caja.isConnected) hueco.append(caja);
        if (activo) {
          const igual = [...caja.querySelectorAll<HTMLElement>('button')].find((b) => (activo.kitPieza !== undefined ? b.dataset.kitPieza === activo.kitPieza : b.dataset.kitBoton === activo.kitBoton));
          (igual ?? caja.querySelector<HTMLElement>('.bl-guia-accion'))?.focus({ preventScroll: true });
        }
      }
      if (v) this.raiz.dataset.kit = v.tono === 'listo' ? 'listo' : 'armando';
      else delete this.raiz.dataset.kit;
    }
    const marcas = JSON.stringify(escena);
    if (marcas === this.marcas) return;
    this.marcas = marcas;
    this.lugares.poner((escena?.marcas ?? []).map((m) => ({ ...m })));
    this.pista.hidden = !escena?.pista;
    this.pista.textContent = escena?.pista?.texto ?? '';
    this.pista.toggleAttribute('data-kit-teclas', !!escena?.pista?.teclas);
  }

  seguir(aPantalla: (p: Vec3) => { x: number; y: number }): void {
    this.lugares.seguir(aPantalla);
  }

  // — ¿Salir del kit? —

  get preguntando(): boolean {
    return !this.pregunta.hidden;
  }

  preguntarSalir(conPlanos: boolean, alResponder: (r: 'despues' | 'cerrar' | null) => void): void {
    this.alResponder = alResponder;
    this.volverFoco = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.pregunta.innerHTML = `<div class="bl-mesa-aviso__placa" data-kit-pregunta="salir"><span class="bl-mesa-aviso__texto"><b>¿Salir del kit?</b> <small>${conPlanos ? 'Lo armado se queda. En Planos podrás seguirlo.' : 'Lo armado se queda en el taller.'}</small></span>${conPlanos ? '<button type="button" class="bl-boton" data-responde="despues" data-prueba="kit-seguir-despues">Seguir después</button>' : ''}<button type="button" class="bl-boton" data-responde="cerrar" data-prueba="kit-cerrar-si">Cerrar el kit</button><button type="button" class="bl-mesa-aviso__cerrar" data-responde="no" data-prueba="kit-no-salir" aria-label="No salir: seguir armando" title="No salir: seguir armando (Esc)">✕</button></div>`;
    this.pregunta.hidden = false;
    this.pregunta.querySelector('button')!.focus({ preventScroll: true });
  }

  responder(r: 'despues' | 'cerrar' | null): void {
    if (this.pregunta.hidden) return;
    this.pregunta.hidden = true;
    this.pregunta.replaceChildren();
    if (this.volverFoco?.isConnected) this.volverFoco.focus({ preventScroll: true });
    this.volverFoco = null;
    const f = this.alResponder;
    this.alResponder = null;
    f?.(r);
  }
}

/** «motor eléctrico» → «motores eléctricos»; de «tanque de combustible» solo cambia lo que va antes del «de». Pura. */
export function enPlural(nombre: string): string {
  const [, cabeza, resto] = /^(.*?)( (?:de|con) .*)?$/.exec(nombre)!;
  return cabeza!.split(' ').map((x) => (/[aeiouáéó]$/.test(x) ? `${x}s` : /s$/.test(x) ? x : `${x.replace(/ón$/, 'on')}es`)).join(' ') + (resto ?? '');
}

/** El centro de una pieza del kit donde va en lo armado, para el aro. Pura. */
export function centroEn(a: AvanceKit, referencia: GrafoVehiculo, def: BuscarDef, uid: Uid): Vec3 {
  const p = llevarPieza(a.marco, referencia.piezas.find((x) => x.uid === uid)!);
  const d = def(p.tipo);
  const c = d && cajaOrientada(d, p).centro;
  return c ? [c.x, c.y, c.z] : p.posicion;
}
