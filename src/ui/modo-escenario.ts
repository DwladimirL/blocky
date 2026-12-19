// Nodo `interfaz-informacion` (F12, BL-T12-MODO): la pantalla del modo «Escenario» — pestaña «Objetos» del taller del mundo — y la hoja «Mis escenarios»
// (`BL/diseno/contratos/ModoEscenario.md`, estados ES1–ES14). Como el modo «Vía», no es una pantalla nueva: reutiliza la barra, la paleta (`.bl-paleta` +
// `.bl-herramienta`), las hojas (`.bl-hojas`) y el panel de stats (`.bl-stats` con `htmlCifra`), y cambia el contenido.
// El HTML sale de funciones puras (`htmlHojaColocar`, `htmlHojaAjustar`, `htmlHojaEscenarios`…) que se prueban en Node; la clase solo lo pone en el DOM y
// avisa los toques. Además, la banda de avisos de F12 de la prueba (`AvisosInteraccion.md`, `.bl-aviso12`) para los avisos de los objetos.
import type { ElementoMundo } from '../contratos/mundo';
import { FRICCION_MAX_ELEMENTO } from '../contratos/mundo';
import type { ElementoDescartado } from '../contratos/escenario-armado';
import type { Cifra } from '../contratos/stats';
import {
  FICHAS_OBJETO,
  NOMBRE_FICHA,
  letraPunto,
  medidasRecorrido,
  nombreElemento,
  type CifrasEscenario,
  type EstadoEditorEscenario,
  type FichaObjeto,
  type HerramientaEscenario,
} from '../escenarios/editor-escenario';
import type { AjusteElemento } from '../escenarios/editor-escenario';
import type { AvisoBanda } from '../render/objetos-mundo';

/**
 * BL-T13-ARREGLOS (BL-F13-VIVO 2, `AvisosInteraccion.md` A8, A9, A11, A12): los avisos de F13 en la misma banda. Su `tipo` (el `data-tipo`) es suyo, por eso no
 * entran en `AvisoBanda` (de `render/objetos-mundo.ts`); `tono` dice el borde: `worse` (A8 se hunde, A9 se soltó) o `warn` (A11, A12). Los `worse` van primero.
 */
export interface AvisoBandaF13 extends Omit<AvisoBanda, 'tipo'> {
  tipo: 'se-hunde' | 'se-solto' | 'helice-fuera-del-agua' | 'helice-sin-motor';
  tono: 'worse' | 'warn';
}

/** Un aviso de la banda: de F12 (siempre `warn`) o de F13 (con su tono). */
export type AvisoDeBanda = AvisoBanda | AvisoBandaF13;

/** El tono de un aviso de la banda: el suyo en F13; `warn` en los de F12. Pura. */
export const tonoDeAviso = (a: AvisoDeBanda): 'worse' | 'warn' => ('tono' in a ? a.tono : 'warn');

/**
 * Dónde entra un aviso nuevo en la cola de la banda: un `worse` va tras los `worse` que ya esperan (antes de los `warn`, aunque uno de ellos se esté viendo:
 * «con A9 y otro a la vez, se ve A9 con «+1»»); un `warn`, al final. Pura.
 */
export function indiceEnCola(cola: readonly AvisoDeBanda[], nuevo: AvisoDeBanda): number {
  if (tonoDeAviso(nuevo) !== 'worse') return cola.length;
  const i = cola.findIndex((a) => tonoDeAviso(a) !== 'worse');
  return i < 0 ? cola.length : i;
}
import { escapar, formatear, htmlCifra } from './cifras';
import { htmlPestanasMundo, type PestanaMundo } from './modo-via';
import './modo-escenario.css';

const fmt = (x: number, d = 1) => formatear(x, d);

/** Una fila de «Mis escenarios». */
export interface FilaEscenario {
  id: string;
  nombre: string;
  objetos: number;
  /** ISO 8601. */
  actualizado: string;
}

/** La hoja «Mis escenarios» en un momento (ES8–ES13). */
export interface VistaMisEscenarios {
  estado: 'carga' | 'vacio' | 'lleno';
  /** El nombre del terreno («Pista de pruebas»). */
  terreno: string;
  filas: FilaEscenario[];
  /** El escenario abierto en el modo (en `accent`). */
  abierto: string | null;
  /** La fila elegida (la que abren «Abrir» y «Exportar .json»). */
  elegida: string | null;
  /** La fila con su menú ⋯ abierto. */
  menu: string | null;
  /** La fila que se está renombrando (campo de texto en su lugar). */
  renombrando: string | null;
  confirmarBorrar: { id: string; nombre: string } | null;
  /** Línea de aviso arriba de la lista (ES11: lo que se importó y lo que no). */
  aviso: { texto: string; clase: 'warn' | 'worse' } | null;
  sinGuardar: boolean;
  /** Para «hoy 17:20» / «ayer» / «12 dic». */
  ahoraIso: string;
}

/** Lo que la pantalla muestra del modo en un momento (una foto: el HTML sale de aquí y de nada más). */
export interface VistaModoEscenario {
  estado: EstadoEditorEscenario;
  herramienta: HerramientaEscenario;
  nombre: string;
  sinGuardar: boolean;
  /** «Abriendo…» en la barra mientras lee IndexedDB (ES10). */
  cargando: boolean;
  elegido: ElementoMundo | null;
  /** La hoja «Ajustar» del elegido está abierta. */
  ajustando: boolean;
  puntoElegido: number | null;
  fantasma: ElementoMundo | null;
  antes: CifrasEscenario;
  despues: CifrasEscenario | null;
  puedeDeshacer: boolean;
  puedeRehacer: boolean;
  /** La última entrada fue el teclado (ES14: la línea de teclas). */
  teclado: boolean;
  /** Un motivo de lo último que no se pudo hacer (tope, mal armado…), o null. */
  motivo: string | null;
  misEscenarios: VistaMisEscenarios | null;
}

// — Textos (puros) —

/** La pista de arriba (ES1/ES2). */
export function textoPista(v: Pick<VistaModoEscenario, 'estado' | 'nombre' | 'elegido'>): string {
  if (v.elegido) return `${nombreElemento(v.elegido)}: muévelo con las flechas del gizmo, gíralo 15° o ajústalo.`;
  if (v.estado === 'vacio') return `Elige un objeto y tócalo en el suelo. Se guarda solo en “${v.nombre}”.`;
  if (v.estado === 'colocando') return 'Toca el suelo donde ponerlo. R lo gira 15°.';
  return 'Toca un objeto para ajustarlo, moverlo o quitarlo';
}

/** La línea de teclas (ES14). Tab y las flechas valen cuando la entrada del modo las mapea (pedido de BL-T12-MODO); ] y [ ya pasan de objeto. */
export const TEXTO_TECLAS = 'Tab o ] pasa de objeto · flechas mueven 0,5 m · R gira 15° · Supr quita · Esc suelta';

/** «hoy 17:20», «ayer 09:05» o «12 dic» (hora local). Pura con `ahoraIso`. */
export function fechaCorta(iso: string, ahoraIso: string): string {
  const d = new Date(iso);
  const a = new Date(ahoraIso);
  if (Number.isNaN(d.getTime())) return '—';
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const dia = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const dif = Math.round((dia(a) - dia(d)) / 86400000);
  if (dif === 0) return `hoy ${hm}`;
  if (dif === 1) return `ayer ${hm}`;
  return d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }).replace('.', '');
}

/** El aviso de un .json importado (ES11): «Se importó «Rampa larga» con 5 de 7 objetos. 2 venían mal armados y se dejaron fuera: una masa negativa y…». Pura. */
export function textoImportado(nombre: string, cargados: number, descartados: readonly ElementoDescartado[]): string {
  const total = cargados + descartados.length;
  const base = `Se importó «${nombre}» con ${cargados} de ${total} objeto${total === 1 ? '' : 's'}.`;
  if (!descartados.length) return base;
  const motivos = [...new Set(descartados.map((d) => d.motivo))];
  const lista = motivos.length === 1 ? motivos[0]! : `${motivos.slice(0, -1).join(', ')} y ${motivos.at(-1)!}`;
  const n = descartados.length;
  return `${base} ${n} venía${n === 1 ? '' : 'n'} mal armado${n === 1 ? '' : 's'} y se dej${n === 1 ? 'ó' : 'aron'} fuera: ${lista}.`;
}

/** El aviso de un archivo que no se pudo importar (no es `blocky.escenario`, otra versión, otro terreno…). */
export function textoNoImportado(motivo: string): string {
  return `No se importó nada: ${motivo}.`;
}

export const TEXTO_SIN_GUARDAR = 'El escenario dura hasta cerrar la pestaña. Exporta un .json para no perderlo.';

// — HTML (puro) —

const ICONO_FICHA: Record<FichaObjeto, string> = { caja: '▣', pelota: '●', cinta: '⇶', empujador: '▤' };
const TIPO_FICHA: Record<FichaObjeto, 'suelto' | 'cinta' | 'cinematico'> = { caja: 'suelto', pelota: 'suelto', cinta: 'cinta', empujador: 'cinematico' };
const AYUDA_FICHA: Record<FichaObjeto, string> = {
  caja: 'Caja suelta: elígela y tócala en el suelo; en la prueba se empuja',
  pelota: 'Pelota: una esfera suelta que rueda y rebota',
  cinta: 'Cinta: arrastra lo que lleva encima',
  empujador: 'Empujador: va de A a B y empuja lo que encuentra',
};

/** La paleta de la pestaña Objetos: pestañas, cuatro fichas, Quitar, deshacer y rehacer. */
export function htmlPaletaObjetos(): string {
  const ficha = (f: FichaObjeto) =>
    `<button type="button" class="bl-herramienta bl-pieza bl-ficha-objeto" data-objeto="${TIPO_FICHA[f]}" data-ficha="${f}" data-prueba="ficha-${f}" aria-pressed="false" title="${AYUDA_FICHA[f]}"><span class="bl-ficha-objeto__icono bl-ficha-objeto__icono--${f}" aria-hidden="true">${ICONO_FICHA[f]}</span>${NOMBRE_FICHA[f]}</button>`;
  return `${htmlPestanasMundo('objetos')}
    ${FICHAS_OBJETO.map(ficha).join('')}
    <span class="bl-paleta__sep"></span>
    <button type="button" class="bl-herramienta bl-herramienta--hundida" data-ficha="quitar" data-prueba="objeto-quitar-herr" aria-pressed="false" title="Quitar: toca un objeto para quitarlo (Supr)"><span aria-hidden="true">✕</span>Quitar</button>
    <span class="bl-paleta__sep"></span>
    <button type="button" class="bl-herramienta" data-esc="deshacer" data-prueba="esc-deshacer" title="Deshacer (Ctrl+Z) · mantén pulsado para ver el historial" aria-haspopup="listbox" aria-expanded="false"><span aria-hidden="true">↶</span>Deshacer</button>
    <button type="button" class="bl-herramienta" data-esc="rehacer" data-prueba="esc-rehacer" title="Rehacer (Ctrl+Y o Ctrl+Mayús+Z) · mantén pulsado para ver el historial" aria-haspopup="listbox" aria-expanded="false"><span aria-hidden="true">↷</span>Rehacer</button>`;
}

function filaAntesDespues(a: Cifra, d: Cifra): string {
  const igual = formatear(a.valor, a.decimales) === formatear(d.valor, d.decimales);
  const flecha = igual ? '＝' : (d.valor ?? 0) > (a.valor ?? 0) ? '▲' : '▼';
  return `<tr class="bl-vista__fila" title="${escapar(d.queLaMueve)}">
      <th scope="row">${escapar(d.nombre)}</th>
      <td class="bl-vista__antes">${formatear(a.valor, a.decimales)}</td>
      <td class="bl-vista__flecha" aria-hidden="true">${flecha}</td>
      <td class="bl-vista__despues">${formatear(d.valor, d.decimales)} <span class="bl-cifra__unidad">${escapar(d.unidad)}</span></td>
    </tr>`;
}

/** La hoja de colocar (ES3): «Caja suelta · Si la colocas aquí», Sueltos y Masa suelta antes → después, −15° +15° y Colocar. */
export function htmlHojaColocar(v: Pick<VistaModoEscenario, 'herramienta' | 'fantasma' | 'antes' | 'despues' | 'motivo'>): string {
  const h = v.herramienta;
  if (!h || h === 'quitar') return '';
  if (!v.fantasma || !v.despues)
    return `<h3>${NOMBRE_FICHA[h]}</h3><p class="bl-vista__ayuda">Toca el suelo donde ponerlo${h === 'empujador' ? ': ahí queda la A y la B 4 m más allá' : ''}.</p>`;
  const claves: (keyof CifrasEscenario)[] = h === 'cinta' ? ['cintas'] : h === 'empujador' ? ['empujadores'] : ['sueltos', 'masaSuelta'];
  const filas = claves.map((k) => filaAntesDespues(v.antes[k], v.despues![k])).join('');
  return `<h3 data-prueba="hoja-objeto-titulo">${NOMBRE_FICHA[h]} · <span class="bl-via-hoja__donde">Si la colocas aquí</span> <span class="bl-vista__etiqueta">vista previa ≈</span></h3>
    ${v.motivo ? `<p class="bl-via-aviso" data-prueba="esc-motivo">${escapar(v.motivo)}</p>` : ''}
    <div class="bl-vista__cuerpo"><table><thead><tr><th></th><th>antes</th><th></th><th>después</th></tr></thead><tbody>${filas}</tbody></table></div>
    <div class="bl-vista__botones bl-via-pie">
      <button type="button" class="bl-boton" data-esc="girar-menos" title="Girar −15° (Mayús + R)">−15°</button>
      <button type="button" class="bl-boton" data-esc="girar-mas" title="Girar +15° (R)">+15°</button>
      <button type="button" class="bl-boton bl-boton--primario" data-esc="colocar" data-prueba="objeto-colocar" title="Colocar (Intro)">Colocar</button>
    </div>`;
}

function paso(campo: string, rotulo: string, valor: string, unidad: string, titulo: string): string {
  return `<div class="bl-via-paso bl-esc-paso" data-campo="${campo}" title="${escapar(titulo)}"><span class="bl-via-paso__rotulo">${rotulo}</span>
      <button type="button" class="bl-boton bl-via-paso__menos" data-esc="${campo}-menos" data-prueba="esc-${campo}-menos" aria-label="${rotulo}: menos">−</button>
      <span class="bl-via-paso__valor" data-prueba="esc-${campo}">${valor} <span class="bl-cifra__unidad">${unidad}</span></span>
      <button type="button" class="bl-boton bl-via-paso__mas" data-esc="${campo}-mas" data-prueba="esc-${campo}-mas" aria-label="${rotulo}: más">+</button></div>`;
}

function barra(campo: 'friccion' | 'rebote' | 'velocidad', rotulo: string, valor: number, min: number, max: number, pasoV: number, unidad: string, titulo: string): string {
  return `<label class="bl-esc-barra" data-campo="${campo}" title="${escapar(titulo)}"><span class="bl-via-paso__rotulo">${rotulo}</span>
      <input type="range" class="bl-esc-barra__rango" data-esc-rango="${campo}" data-prueba="esc-${campo}" min="${min}" max="${max}" step="${pasoV}" value="${valor}" aria-valuetext="${fmt(valor, 2)} ${unidad}">
      <span class="bl-esc-barra__valor">${fmt(valor, 2)}${unidad ? ` <span class="bl-cifra__unidad">${unidad}</span>` : ''}</span></label>`;
}

const TITULO_FRICCION = 'Fricción: más agarra y resbala menos (de 0 a 2).';
const TITULO_REBOTE = 'Rebote: 0 se queda, 1 rebota todo.';

/** La hoja «Ajustar» de un objeto (ES4–ES7). */
export function htmlHojaAjustar(e: ElementoMundo, puntoElegido: number | null = null): string {
  const cab = `<h3 data-prueba="hoja-ajustar-titulo">Ajustar · ${escapar(nombreElemento(e))}</h3>`;
  if (e.tipo === 'suelto') {
    const forma = e.forma ?? 'caja';
    const seg = (['caja', 'esfera', 'cilindro'] as const)
      .map((f) => `<button type="button" class="bl-boton bl-via-seg" role="radio" aria-checked="${forma === f}" data-esc="forma-${f}" data-prueba="esc-forma-${f}">${{ caja: 'Caja', esfera: 'Esfera', cilindro: 'Cilindro' }[f]}</button>`)
      .join('');
    return `${cab}
      <div class="bl-via-segmentado" role="radiogroup" aria-label="Forma">${seg}</div>
      <div class="bl-via-forma">
        ${paso('masa', 'Masa', fmt(e.masaKg ?? 0, (e.masaKg ?? 0) >= 10 ? 0 : 1), 'kg', 'Masa: más pesa, más cuesta empujarla.')}
        ${paso('lado', forma === 'caja' ? 'Lado' : 'Diámetro', formatear(Math.round(e.medidas[0] * 1000), 0), 'mm', 'Más lado, más grande; pasos de 100 mm.')}
      </div>
      ${barra('friccion', 'Fricción', e.friccion, 0, FRICCION_MAX_ELEMENTO, 0.05, '', TITULO_FRICCION)}
      ${barra('rebote', 'Rebote', e.rebote ?? 0, 0, 1, 0.05, '', TITULO_REBOTE)}
      <p class="bl-vista__ayuda bl-esc-ayuda">Fricción: más agarra y resbala menos. Rebote: 0 se queda, 1 rebota todo. Masa: más pesa, más cuesta empujarla.</p>`;
  }
  if (e.tipo === 'cinta') {
    const v = e.cinta?.velocidadMs ?? 0;
    return `${cab}
      ${barra('velocidad', 'Velocidad', Math.abs(v), 0.1, 5, 0.1, 'm/s', 'Más velocidad, más rápido lleva lo que tiene encima (si la fricción alcanza).')}
      <div class="bl-via-forma">
        <button type="button" class="bl-boton" data-esc="sentido" data-prueba="esc-sentido" title="Sentido: hacia dónde corre la lona">${v < 0 ? '◂ Atrás' : 'Adelante ▸'}</button>
        ${paso('largo', 'Largo', fmt(e.medidas[2]), 'm', 'Más largo, más camino lleva; pasos de 0,5 m.')}
      </div>
      ${barra('friccion', 'Fricción', e.friccion, 0, FRICCION_MAX_ELEMENTO, 0.05, '', 'Fricción de la lona: más fricción, menos resbala lo que lleva (de 0 a 2).')}
      <p class="bl-vista__ayuda bl-esc-ayuda">Una caja va tan rápido como la cinta si la fricción de los dos alcanza; si no, resbala.</p>`;
  }
  const r = e.recorrido!;
  const m = medidasRecorrido(e)!;
  const letras = r.puntos.map((_, i) => `<span class="bl-esc-letra${i === puntoElegido ? ' bl-esc-letra--elegida' : ''}">${letraPunto(i)}</span>`).join(' → ');
  return `${cab}
    <p class="bl-esc-recorrido" data-prueba="esc-recorrido" title="El largo sube al separar los puntos; la ida baja con más velocidad.">${letras} · Recorrido <strong>${fmt(m.largoM)} m</strong> · Ida <strong>${fmt(m.idaS)} s</strong></p>
    ${barra('velocidad', 'Velocidad', r.velocidadMs, 0.1, 3, 0.1, 'm/s', 'Más velocidad, empuja antes y más fuerte.')}
    <div class="bl-via-forma">
      <button type="button" class="bl-boton" role="switch" aria-checked="${r.vaiven}" data-esc="vaiven" data-prueba="esc-vaiven" title="Va y vuelve por el mismo camino; sin marcar, da la vuelta de la última letra a la A">Va y vuelve ${r.vaiven ? '✓' : '✗'}</button>
    </div>
    <p class="bl-vista__ayuda bl-esc-ayuda">Arrastra las letras en el suelo para mover los puntos.</p>
    <div class="bl-vista__botones bl-via-pie">
      <button type="button" class="bl-boton" data-esc="punto-mas" data-prueba="esc-punto-mas" ${r.puntos.length >= 8 ? 'disabled' : ''}>＋ Punto</button>
      <button type="button" class="bl-boton" data-esc="punto-quitar" data-prueba="esc-punto-quitar" ${r.puntos.length <= 2 ? 'disabled' : ''}>Quitar punto</button>
    </div>`;
}

/** La barra contextual corta de un objeto elegido: Ajustar · Duplicar · Quitar (empujador: + Punto). */
export function htmlBarraObjeto(e: ElementoMundo, ajustando: boolean): string {
  return `<button type="button" class="bl-boton${ajustando ? ' bl-boton--activo' : ''}" data-esc="ajustar" data-prueba="objeto-ajustar" aria-pressed="${ajustando}">Ajustar</button>
    <button type="button" class="bl-boton" data-esc="duplicar" data-prueba="objeto-duplicar" title="Duplicar 1 m al lado">Duplicar</button>
    ${e.tipo === 'cinematico' ? '<button type="button" class="bl-boton" data-esc="punto-mas" data-prueba="objeto-punto-mas">＋ Punto</button>' : ''}
    <button type="button" class="bl-boton bl-boton--peligro" data-esc="quitar" data-prueba="objeto-quitar" title="Quitar (Supr)">Quitar</button>`;
}

/** El cuerpo de la columna de stats «Escenario». */
export function htmlStatsEscenario(c: CifrasEscenario): string {
  return (Object.values(c) as Cifra[]).map((x) => htmlCifra(x, { clase: 'bl-stats__fila', conInfo: true })).join('');
}

/** La hoja «Mis escenarios» (ES8–ES13). */
export function htmlHojaEscenarios(m: VistaMisEscenarios): string {
  const titulo = `<h3>Mis escenarios · ${escapar(m.terreno)} <span class="bl-vista__etiqueta">${m.sinGuardar ? 'sin guardar' : 'se guardan solos'}</span></h3>`;
  const sinGuardar = m.sinGuardar ? `<p class="bl-esc-aviso bl-esc-aviso--warn" data-sin-guardar data-prueba="esc-sin-guardar"><strong>Este navegador no deja guardar.</strong> ${TEXTO_SIN_GUARDAR}</p>` : '';
  const aviso = m.aviso ? `<p class="bl-esc-aviso bl-esc-aviso--${m.aviso.clase}" role="status" data-prueba="esc-aviso">${escapar(m.aviso.texto)}</p>` : '';
  if (m.estado === 'carga') {
    const esqueleto = '<li class="bl-esc-fila bl-esc-fila--esqueleto" aria-hidden="true"></li>'.repeat(3);
    return `${titulo}<p class="bl-vista__ayuda">Abriendo tus escenarios…</p><ul class="bl-esc-lista">${esqueleto}</ul>`;
  }
  const conf = m.confirmarBorrar;
  const confirma = conf
    ? `<div class="bl-confirma" role="alertdialog" aria-labelledby="bl-confirma-texto" data-prueba="esc-confirmar">
        <p id="bl-confirma-texto">¿Borrar «${escapar(conf.nombre)}»? Se borra de este navegador. Si no lo exportaste, no vuelve.</p>
        <div class="bl-vista__botones bl-via-pie">
          <button type="button" class="bl-boton" data-esc="borrar-cancelar" data-prueba="esc-borrar-cancelar">Cancelar</button>
          <button type="button" class="bl-boton bl-boton--peligro b--peligro" data-esc="borrar-si" data-id="${escapar(conf.id)}" data-prueba="esc-borrar-si">Borrar</button>
        </div></div>`
    : '';
  const fila = (f: FilaEscenario) => {
    const abierto = f.id === m.abierto;
    const elegida = f.id === m.elegida;
    const nombre =
      f.id === m.renombrando
        ? `<input type="text" class="bl-esc-fila__campo" data-esc-renombrar="${escapar(f.id)}" data-prueba="esc-renombrar-campo" value="${escapar(f.nombre)}" maxlength="40" aria-label="Nuevo nombre">`
        : `<span class="bl-esc-fila__nombre">${escapar(f.nombre)}</span>`;
    const menu =
      f.id === m.menu
        ? `<div class="bl-esc-menu" role="menu">
            <button type="button" class="bl-boton" role="menuitem" data-esc="renombrar" data-id="${escapar(f.id)}" data-prueba="esc-renombrar">Renombrar</button>
            <button type="button" class="bl-boton" role="menuitem" data-esc="duplicar-escenario" data-id="${escapar(f.id)}" data-prueba="esc-duplicar">Duplicar</button>
            <button type="button" class="bl-boton bl-boton--peligro" role="menuitem" data-esc="borrar" data-id="${escapar(f.id)}" data-prueba="esc-borrar">Borrar</button></div>`
        : '';
    return `<li class="bl-esc-fila${abierto ? ' bl-esc-fila--abierta' : ''}${elegida ? ' bl-esc-fila--elegida' : ''}" data-id="${escapar(f.id)}">
        <button type="button" class="bl-esc-fila__boton" data-esc="elegir-escenario" data-id="${escapar(f.id)}" aria-pressed="${elegida}" aria-current="${abierto ? 'true' : 'false'}">
          ${nombre}<span class="bl-esc-fila__detalle">${f.objetos} objeto${f.objetos === 1 ? '' : 's'} · ${fechaCorta(f.actualizado, m.ahoraIso)}${abierto ? ' · abierto' : ''}</span></button>
        <button type="button" class="bl-boton bl-esc-fila__mas" data-esc="menu" data-id="${escapar(f.id)}" aria-label="Más de ${escapar(f.nombre)}" aria-expanded="${f.id === m.menu}">⋯</button>
        ${menu}</li>`;
  };
  const lista =
    m.estado === 'vacio'
      ? `<p class="bl-vista__ayuda" data-prueba="esc-vacio">Aún no hay escenarios en este terreno. Pon objetos con la pestaña Objetos y se guarda solo, o importa un .json.</p>`
      : `<ul class="bl-esc-lista">${m.filas.map(fila).join('')}</ul>`;
  const vacio = m.estado === 'vacio';
  return `${titulo}${sinGuardar}${aviso}${lista}${confirma}
    <div class="bl-esc-archivos">
      <label class="bl-boton bl-esc-importar" data-prueba="esc-importar">Importar .json<input type="file" accept=".json,application/json" data-esc-archivo hidden></label>
      <button type="button" class="bl-boton" data-esc="exportar" data-prueba="esc-exportar" ${vacio ? 'disabled' : ''}>Exportar .json</button>
    </div>
    <div class="bl-vista__botones bl-via-pie">
      <button type="button" class="bl-boton" data-esc="nuevo" data-prueba="esc-nuevo">＋ Nuevo</button>
      <button type="button" class="bl-boton bl-boton--primario" data-esc="abrir" data-prueba="esc-abrir" ${vacio || !m.elegida ? 'disabled' : ''}>Abrir</button>
    </div>`;
}

/** El HTML de la banda de avisos de F12 (`AvisosInteraccion.md`): uno a la vez, «+N» con los demás, ⌄ abre «Qué hacer», ✕ cierra. */
export function htmlBandaAviso(a: AvisoDeBanda, mas: number, abierta: boolean): string {
  return `<div class="bl-aviso12__fila"><strong class="bl-aviso12__titulo">${escapar(a.titulo)}</strong> <span class="bl-aviso12__cifra">${escapar(a.cifra)}</span>
      ${mas > 0 ? `<button type="button" class="bl-boton bl-aviso12__mas" data-aviso12="mas" aria-label="Ver ${mas} aviso${mas === 1 ? '' : 's'} más">+${mas}</button>` : ''}
      <button type="button" class="bl-boton bl-aviso12__abrir" data-aviso12="abrir" aria-expanded="${abierta}" aria-label="${abierta ? 'Cerrar el detalle' : 'Qué hacer'}">${abierta ? '⌃' : '⌄'}</button>
      <button type="button" class="bl-boton bl-aviso12__cerrar" data-aviso12="cerrar" aria-label="Cerrar el aviso">✕</button></div>
    ${abierta ? `<p class="bl-aviso12__que"><strong>Qué hacer:</strong> ${escapar(a.queHacer)}</p>` : ''}`;
}

// — DOM —

/** Lo que la pantalla avisa al modo. */
export interface AccionesModoEscenario {
  /** Un botón de la paleta, la hoja o la barra del objeto, por su `data-esc` (`elegir-caja`, `colocar`, `masa-mas`, `nuevo`, `abrir`…), con su `data-id` si lo trae. */
  boton(nombre: string, id?: string): void;
  /** Una barra (Fricción, Rebote, Velocidad) que se movió. */
  ajuste(a: AjusteElemento): void;
  /** El nombre del escenario en la barra (abre o cierra «Mis escenarios»). */
  escenarios(): void;
  /** Un .json elegido en «Importar .json». */
  importar(texto: string, archivo: string): void;
  /** Intro o salir del campo al renombrar. */
  renombrar(id: string, nombre: string): void;
  probar(): void;
  pestana(p: PestanaMundo): void;
}

/** La pantalla del modo «Escenario» en el DOM. Se monta una vez; `mostrar` la abre o la cierra y `pintar` cambia el contenido. */
export class ModoEscenarioUI {
  readonly paleta: HTMLElement;
  readonly hoja: HTMLElement;
  readonly hojaEscenarios: HTMLElement;
  readonly stats: HTMLElement;
  private readonly barraObjeto: HTMLElement;
  private readonly pista: HTMLElement;
  private readonly teclas: HTMLElement;
  private readonly botonNombre: HTMLButtonElement;
  private readonly chipSinGuardar: HTMLElement;
  private readonly botonProbar: HTMLButtonElement;
  private readonly puntos: HTMLElement;
  private firmas = { hoja: '', escenarios: '', barra: '' };
  private puntosActuales: [number, number, number][] = [];
  /** El id del objeto cuya hoja «Ajustar» está puesta (para no rehacerla bajo una barra en uso). */
  private idHoja: string | null = null;
  abierto = false;

  constructor(
    private readonly raiz: HTMLElement,
    private readonly acciones: AccionesModoEscenario,
  ) {
    const barra = raiz.querySelector<HTMLElement>('.bl-barra')!;
    const modo = barra.querySelector<HTMLElement>('.bl-modo');
    (modo ?? barra.firstElementChild)!.insertAdjacentHTML(
      'afterend',
      `<button type="button" class="bl-boton bl-modo-escenario b-esc" data-esc-barra="escenarios" data-prueba="esc-nombre" aria-haspopup="dialog" aria-expanded="false" title="Mis escenarios de este terreno" hidden><span class="bl-modo-escenario__nombre"></span> ▾</button>
       <span class="bl-chip-sin-guardar sin-g" data-sin-guardar data-prueba="chip-sin-guardar" hidden>sin guardar</span>`,
    );
    const probarTaller = barra.querySelector('[data-accion="probar"]');
    const html = `<button type="button" class="bl-boton bl-boton--primario bl-esc-probar" data-esc-barra="probar" data-prueba="esc-probar" hidden title="Probar con los objetos de este escenario">Probar ▶</button>`;
    if (probarTaller) probarTaller.insertAdjacentHTML('afterend', html);
    else barra.insertAdjacentHTML('beforeend', html);
    this.botonNombre = barra.querySelector('[data-esc-barra="escenarios"]')!;
    this.chipSinGuardar = barra.querySelector('.bl-chip-sin-guardar')!;
    this.botonProbar = barra.querySelector('[data-esc-barra="probar"]')!;
    barra.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-esc-barra]');
      if (!b) return;
      if (b.dataset.escBarra === 'escenarios') this.acciones.escenarios();
      else if (b.dataset.escBarra === 'probar') this.acciones.probar();
    });

    const paletaTaller = raiz.querySelector<HTMLElement>('.bl-paleta')!;
    paletaTaller.insertAdjacentHTML('afterend', `<nav class="bl-paleta bl-paleta--objetos" data-prueba="paleta-objetos" aria-label="Objetos del escenario" hidden>${htmlPaletaObjetos()}</nav>`);
    this.paleta = raiz.querySelector('.bl-paleta--objetos')!;
    const hojas = raiz.querySelector<HTMLElement>('.bl-hojas')!;
    hojas.insertAdjacentHTML(
      'afterbegin',
      `<section class="bl-vista bl-hoja bl-hoja--objetos" data-prueba="hoja-objetos" hidden aria-live="polite"></section>
       <section class="bl-vista bl-hoja bl-hoja--escenarios" data-herr="escenarios" data-prueba="hoja-escenarios" role="dialog" aria-label="Mis escenarios" hidden></section>
       <aside class="bl-stats bl-stats--escenario" data-prueba="stats-escenario" aria-label="Stats del escenario" hidden>
         <button type="button" class="bl-stats__titulo" aria-expanded="true"><span class="bl-stats__nombre">Escenario</span><span class="bl-stats__corto">Escenario</span> <span class="bl-stats__flecha">▾</span></button>
         <div class="bl-stats__cuerpo"></div>
       </aside>`,
    );
    this.hoja = raiz.querySelector('.bl-hoja--objetos')!;
    this.hojaEscenarios = raiz.querySelector('.bl-hoja--escenarios')!;
    this.stats = raiz.querySelector('.bl-stats--escenario')!;
    this.stats.querySelector('.bl-stats__titulo')!.addEventListener('click', () => {
      const plegado = this.stats.classList.toggle('bl-stats--plegado');
      this.stats.querySelector('.bl-stats__titulo')!.setAttribute('aria-expanded', String(!plegado));
    });
    raiz.insertAdjacentHTML(
      'beforeend',
      `<p class="bl-pista-escenario" data-prueba="esc-pista" role="status" hidden></p>
       <div class="bl-barra-objeto" data-prueba="barra-objeto" role="toolbar" aria-label="Objeto elegido" hidden></div>
       <p class="bl-lectura bl-lectura--teclas" data-prueba="esc-teclas" hidden>${TEXTO_TECLAS}</p>
       <div class="bl-esc-puntos" data-prueba="esc-puntos" aria-hidden="true" hidden></div>`,
    );
    this.pista = raiz.querySelector('.bl-pista-escenario')!;
    this.barraObjeto = raiz.querySelector('.bl-barra-objeto')!;
    this.teclas = raiz.querySelector('.bl-lectura--teclas')!;
    this.puntos = raiz.querySelector('.bl-esc-puntos')!;

    const alClic = (e: Event) => {
      const t = e.target as HTMLElement;
      const pest = t.closest<HTMLElement>('[data-pestana-mundo]');
      if (pest) {
        if (pest.dataset.pestanaMundo !== 'objetos') this.acciones.pestana(pest.dataset.pestanaMundo as PestanaMundo);
        return;
      }
      const b = t.closest<HTMLButtonElement>('button');
      if (!b || b.disabled) return;
      const nombre = b.dataset.esc ?? (b.dataset.ficha ? `elegir-${b.dataset.ficha}` : '');
      if (nombre) this.acciones.boton(nombre, b.dataset.id);
    };
    for (const el of [this.paleta, this.hoja, this.hojaEscenarios, this.barraObjeto]) {
      el.addEventListener('click', alClic);
      // Tocar la paleta o una hoja no gira la cámara ni coloca nada debajo.
      el.addEventListener('pointerdown', (ev) => ev.stopPropagation());
    }
    this.stats.addEventListener('pointerdown', (ev) => ev.stopPropagation());
    this.hoja.addEventListener('input', (e) => {
      const r = e.target as HTMLInputElement;
      const campo = r.dataset.escRango;
      if (!campo) return;
      const v = Number(r.value);
      if (campo === 'friccion') this.acciones.ajuste({ friccion: v });
      else if (campo === 'rebote') this.acciones.ajuste({ rebote: v });
      else if (campo === 'velocidad') this.acciones.ajuste({ velocidadMs: v });
    });
    this.hojaEscenarios.addEventListener('change', (e) => {
      const input = e.target as HTMLInputElement;
      if (input.dataset.escArchivo === undefined || !input.files?.[0]) return;
      const f = input.files[0];
      void f.text().then((texto) => this.acciones.importar(texto, f.name));
      input.value = '';
    });
    this.hojaEscenarios.addEventListener('keydown', (e) => {
      const input = e.target as HTMLInputElement;
      const id = input.dataset.escRenombrar;
      if (!id) return;
      // El campo de texto es del DOM (como el nombre de un plano): Intro confirma y Esc cancela sin pasar a la entrada del juego.
      if (e.key === 'Enter') {
        e.preventDefault();
        this.acciones.renombrar(id, input.value);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        this.acciones.boton('renombrar-cancelar');
      }
      e.stopPropagation();
    });
    this.hojaEscenarios.addEventListener('focusout', (e) => {
      const input = e.target as HTMLInputElement;
      if (input.dataset.escRenombrar) this.acciones.renombrar(input.dataset.escRenombrar, input.value);
    });
  }

  /** Abre o cierra la pestaña Objetos: esconde lo del taller y muestra lo del escenario. */
  mostrar(si: boolean): void {
    this.abierto = si;
    const b = document.body.dataset;
    if (si) {
      b.modo = 'mundo';
      b.pestana = 'objetos';
    } else if (b.modo === 'mundo') {
      delete b.modo;
      delete b.pestana;
      delete b.state;
    }
    for (const el of [this.paleta, this.stats, this.botonNombre, this.botonProbar]) el.hidden = !si;
    if (!si) {
      this.hoja.hidden = true;
      this.hojaEscenarios.hidden = true;
      this.barraObjeto.hidden = true;
      this.teclas.hidden = true;
      this.pista.hidden = true;
      this.puntos.hidden = true;
      this.chipSinGuardar.hidden = true;
      this.firmas = { hoja: '', escenarios: '', barra: '' };
    }
    const modo = this.raiz.querySelector<HTMLElement>('.bl-barra .bl-modo');
    if (modo) {
      modo.classList.toggle('bl-modo--via', si);
      modo.classList.toggle('bl-modo--mundo', si);
      if (si) modo.textContent = 'Mundo';
    }
    for (const sel of ['.bl-paleta:not(.bl-paleta--objetos)', '.bl-stats:not(.bl-stats--escenario)', '[data-accion="probar"]', '[data-accion="logica"]', '[data-accion="planos"]', '[data-via-barra="entrar"]', '[data-via-barra="probar"]', '[data-via-barra="tren"]']) {
      for (const e of this.raiz.querySelectorAll<HTMLElement>(sel)) if (si) e.hidden = true;
    }
    if (si) for (const v of this.raiz.querySelectorAll<HTMLElement>('.bl-vista:not(.bl-hoja--objetos):not(.bl-hoja--escenarios)')) v.hidden = true;
  }

  /** Pinta la paleta, la hoja, la barra del objeto, los stats y «Mis escenarios» a partir de la foto del modo. */
  pintar(v: VistaModoEscenario): void {
    if (!this.abierto) return;
    const b = document.body.dataset;
    b.state = v.estado;
    // La barra
    this.botonNombre.querySelector('.bl-modo-escenario__nombre')!.textContent = v.cargando ? 'Abriendo…' : v.nombre;
    this.botonNombre.setAttribute('aria-expanded', String(!!v.misEscenarios));
    this.chipSinGuardar.hidden = !v.sinGuardar;
    // La paleta
    for (const el of this.paleta.querySelectorAll<HTMLElement>('[data-ficha]')) {
      const activa = el.dataset.ficha === v.herramienta;
      el.setAttribute('aria-pressed', String(activa));
      el.classList.toggle('bl-herramienta--activa', activa);
    }
    this.paleta.querySelector<HTMLButtonElement>('[data-esc="deshacer"]')!.disabled = !v.puedeDeshacer;
    this.paleta.querySelector<HTMLButtonElement>('[data-esc="rehacer"]')!.disabled = !v.puedeRehacer;
    // La pista
    this.pista.textContent = textoPista(v);
    this.pista.hidden = !!v.misEscenarios || (!!v.elegido && v.ajustando);
    // La hoja: colocar o ajustar
    const e = v.elegido;
    const html = e && v.ajustando ? htmlHojaAjustar(e, v.puntoElegido) : htmlHojaColocar(v);
    const hoja = this.hoja;
    if (html !== this.firmas.hoja) {
      // Una barra que se está arrastrando no se reemplaza a mitad del gesto: solo se cambia su valor.
      const activo = document.activeElement as HTMLInputElement | null;
      const campo = activo?.dataset?.escRango;
      if (campo && hoja.contains(activo) && e && v.ajustando && this.idHoja === e.id) {
        const lbl = activo.closest('.bl-esc-barra')?.querySelector('.bl-esc-barra__valor');
        if (lbl) lbl.innerHTML = `${fmt(Number(activo.value), 2)}${campo === 'velocidad' ? ' <span class="bl-cifra__unidad">m/s</span>' : ''}`;
        // Lo demás de la hoja (recorrido, ida) sí cambia: se rehace todo menos la barra en uso.
        for (const otro of hoja.querySelectorAll<HTMLElement>('.bl-esc-recorrido')) {
          const tmp = document.createElement('div');
          tmp.innerHTML = html;
          const nuevo = tmp.querySelector('.bl-esc-recorrido');
          if (nuevo) otro.innerHTML = nuevo.innerHTML;
        }
      } else {
        hoja.innerHTML = html;
        this.idHoja = e && v.ajustando ? e.id : null;
      }
      this.firmas.hoja = html;
    }
    hoja.hidden = !html || !!v.misEscenarios;
    hoja.classList.toggle('bl-hoja--herr', !!(e && v.ajustando));
    if (e && v.ajustando) {
      hoja.dataset.herr = 'ajustar';
      hoja.dataset.objeto = e.tipo;
      hoja.dataset.forma = e.forma ?? 'caja';
    } else if (v.herramienta && v.herramienta !== 'quitar') {
      delete hoja.dataset.herr;
      hoja.dataset.objeto = TIPO_FICHA[v.herramienta];
      delete hoja.dataset.forma;
    } else {
      delete hoja.dataset.herr;
      delete hoja.dataset.objeto;
      delete hoja.dataset.forma;
    }
    // La barra del objeto elegido
    const barraHtml = e ? htmlBarraObjeto(e, v.ajustando) : '';
    if (barraHtml !== this.firmas.barra) {
      this.barraObjeto.innerHTML = barraHtml;
      this.firmas.barra = barraHtml;
    }
    this.barraObjeto.hidden = !e || !!v.misEscenarios;
    this.teclas.hidden = !(e && v.teclado) || !!v.misEscenarios;
    // Los stats
    this.stats.querySelector('.bl-stats__cuerpo')!.innerHTML = htmlStatsEscenario(v.antes);
    // Mis escenarios
    const m = v.misEscenarios;
    if (m) {
      const h = htmlHojaEscenarios(m);
      if (h !== this.firmas.escenarios) {
        this.hojaEscenarios.innerHTML = h;
        this.firmas.escenarios = h;
        this.hojaEscenarios.querySelector<HTMLInputElement>('[data-esc-renombrar]')?.select();
      }
      this.hojaEscenarios.dataset.state = m.estado;
      this.hojaEscenarios.setAttribute('aria-busy', String(m.estado === 'carga'));
      this.hojaEscenarios.classList.toggle('bl-hoja--aviso', !!m.aviso && m.aviso.clase === 'warn');
    }
    this.hojaEscenarios.hidden = !m;
  }

  /** Los discos A, B… del recorrido del empujador elegido, sobre la escena (zona de toque de 44 px; el arrastre lo ve el modo por distancia). */
  fijarPuntos(puntos: readonly [number, number, number][], elegido: number | null): void {
    this.puntosActuales = [...puntos];
    this.puntos.hidden = puntos.length === 0;
    this.puntos.innerHTML = puntos
      .map((_, i) => `<span class="bl-esc-punto${i === elegido ? ' bl-esc-punto--elegido' : ''}" data-prueba="esc-punto" data-letra="${letraPunto(i)}">${letraPunto(i)}</span>`)
      .join('');
  }

  /** Cada cuadro: los discos siguen a la cámara. `aPantalla` da px del documento. */
  moverPuntos(aPantalla: (p: [number, number, number]) => { x: number; y: number }): void {
    if (!this.abierto || !this.puntosActuales.length) return;
    const r = this.raiz.getBoundingClientRect();
    const els = this.puntos.children;
    this.puntosActuales.forEach((p, i) => {
      const el = els[i] as HTMLElement | undefined;
      if (!el) return;
      const s = aPantalla(p);
      el.style.transform = `translate(${Math.round(s.x - r.left)}px, ${Math.round(s.y - r.top)}px) translate(-50%, -50%)`;
    });
  }
}

/**
 * La banda de avisos de F12 en la prueba (`AvisosInteraccion.md`, `.bl-aviso12[data-tipo]`): uno a la vez con «+N»; ⌄ suma «Qué hacer»; ✕ lo cierra.
 * Un mismo aviso (por `clave`) sale una vez por prueba; `vaciar` al reiniciar o al volver al taller. La monta el cierre de F12 bajo el HUD.
 */
export class BandaAvisos12 {
  readonly el: HTMLElement;
  private cola: AvisoDeBanda[] = [];
  private vistos = new Set<string>();
  private abierta = false;

  constructor(padre: HTMLElement) {
    padre.insertAdjacentHTML('beforeend', '<div class="bl-aviso12 aviso12--warn" role="status" data-prueba="aviso12" hidden></div>');
    this.el = padre.lastElementChild as HTMLElement;
    this.el.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.el.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-aviso12]');
      if (!b) return;
      const a = b.dataset.aviso12;
      if (a === 'abrir') this.abierta = !this.abierta;
      else if (a === 'cerrar' || a === 'mas') {
        this.cola.shift();
        this.abierta = false;
      }
      this.pintar();
    });
  }

  /** Suma un aviso (si no salió ya en esta prueba). */
  avisar(a: AvisoDeBanda): void {
    if (this.vistos.has(a.clave)) return;
    this.vistos.add(a.clave);
    this.cola.splice(indiceEnCola(this.cola, a), 0, a);
    this.pintar();
  }

  /**
   * BL-T13-REPARAR (BL-F13-VIVO pasada 2): quita un aviso que ya no vale (la hélice vuelve a empujar) de la cola y lo olvida, para que pueda volver a salir si
   * vuelve a pasar. Sin ese aviso no hace nada.
   */
  quitar(clave: string): void {
    this.vistos.delete(clave);
    const i = this.cola.findIndex((a) => a.clave === clave);
    if (i < 0) return;
    this.cola.splice(i, 1);
    if (i === 0) this.abierta = false;
    this.pintar();
  }

  /** Los avisos que esperan (el primero es el que se ve). */
  get pendientes(): readonly AvisoDeBanda[] {
    return this.cola;
  }

  vaciar(): void {
    this.cola = [];
    this.vistos.clear();
    this.abierta = false;
    this.pintar();
  }

  /**
   * BL-T12-ARREGLOS (BL-F12-VIVO 2): la banda va bajo el HUD de la prueba (`AvisosInteraccion.md`, «Regla»), no encima de sus cifras. El alto del HUD cambia
   * con la clase y con sus avisos, así que se mide: lo llama `pintar` y el bucle cada vez que pone al día el HUD (cada 100 ms). Sin HUD a la vista queda en su sitio del CSS.
   */
  colocar(): void {
    if (this.el.hidden) return;
    const hud = this.el.parentElement?.querySelector<HTMLElement>('[data-prueba="hud"]');
    const padre = this.el.offsetParent as HTMLElement | null;
    if (!hud || hud.hidden || !padre) {
      this.el.style.removeProperty('top');
      return;
    }
    const r = hud.getBoundingClientRect();
    if (r.height <= 0) {
      this.el.style.removeProperty('top');
      return;
    }
    const arriba = Math.round(r.bottom - padre.getBoundingClientRect().top + 8);
    if (this.el.style.top !== `${arriba}px`) this.el.style.top = `${arriba}px`;
  }

  private pintar(): void {
    const a = this.cola[0];
    this.el.hidden = !a;
    if (!a) {
      this.el.innerHTML = '';
      delete this.el.dataset.tipo;
      delete this.el.dataset.tono;
      return;
    }
    this.el.dataset.tipo = a.tipo;
    this.el.dataset.tono = tonoDeAviso(a);
    this.el.classList.toggle('bl-aviso12--abierto', this.abierta);
    this.el.innerHTML = htmlBandaAviso(a, this.cola.length - 1, this.abierta);
    this.colocar();
  }
}
