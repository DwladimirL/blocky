// Nodo `operaciones-cad` (F23 · BL-T23-OPERAR, `GirarRepetirVaciar.md`): el panel y la barra de Girar, Repetir y Vaciar, como HTML. No sabe del grafo ni de la escena:
// dibuja un `EstadoPanelOperar`. Cada campo lleva su unidad y qué lo mueve. Puro.
import type { PestanaModelarF16 } from '../../contratos/seleccion';
import type { QuedaGirar } from '../../editor/malla/girar';
import { escapar, formatear } from '../cifras';
import { htmlCabezaHoja } from '../barra-contextual';

export type ClaseOperar = 'girar' | 'repetir' | 'vaciar';
export type CampoOperar = 'vuelta' | 'cantidad' | 'grados' | 'paso' | 'pared';

export interface EstadoPanelOperar {
  clase: ClaseOperar;
  nombre: string;
  /** Las pestañas de Modelar; vacías al repetir piezas enteras, que no es de Modelar. */
  pestanas: readonly PestanaModelarF16[];
  calculando: boolean;
  motivo: { id: string; texto: string } | null;
  /** Por qué no se puede aplicar; «Listo» queda apagado y lo dice. */
  noVale?: string | null;
  /** «Esta pieza pasa a malla…», la primera vez. */
  avisoMalla: string | null;
  pesoKg: number | null;
  pesoAntesKg: number | null;
  girar?: { grados: number; diametroMm: number; eje: string; ejes: number; queda: QuedaGirar; quedas: readonly QuedaGirar[] };
  repetir?: { tipo: 'circulo' | 'fila'; cantidad: number; grados: number; pasoMm: number; puestas: number; saltadas: number; otroEje: boolean; otraDireccion: boolean; que: string };
  vaciar?: { espesorMm: number; maximoMm: number; lados: readonly { id: string; nombre: string; cara: number | null; abierta: boolean }[] };
}

export const NOMBRE_OPERAR: Record<ClaseOperar, string> = { girar: 'Girar perfil', repetir: 'Repetir', vaciar: 'Vaciar' };
const NOMBRE_QUEDA: Record<QuedaGirar, readonly [string, string]> = {
  sola: ['Solo lo girado', 'La pieza pasa a ser lo que sale de girar el dibujo'],
  unir: ['Sumar', 'Lo girado se suma a la pieza'],
  restar: ['Quitar', 'Lo girado se quita de la pieza'],
  nueva: ['Pieza nueva', 'Lo girado sale como otra pieza, unida a la cara'],
};

/** Cuánto suman ＋ y −, y las flechas. */
export const PASO_CAMPO: Record<CampoOperar, number> = { vuelta: 5, cantidad: 1, grados: 15, paso: 5, pared: 1 };

/** El peso, con dos decimales si es poco. Pura. */
export const textoPeso = (kg: number | null) => (kg === null ? '—' : `${formatear(kg, kg < 10 ? 2 : 1)} kg`);

const campo = (id: CampoOperar, nombre: string, valor: number, unidad: string, mueve: string) =>
  `<div class="bl-operar__campo" title="${escapar(mueve)}"><span class="bl-operar__nombre" id="bl-operar-${id}">${nombre}</span><button type="button" class="bl-boton" data-operar="menos" data-campo="${id}" data-prueba="operar-${id}-menos" aria-label="${nombre}: menos">−</button><input type="number" inputmode="numeric" value="${valor}" data-operar-campo="${id}" data-prueba="operar-${id}" aria-labelledby="bl-operar-${id}"${unidad ? ` aria-description="${unidad === '°' ? 'grados' : unidad}"` : ''}><span class="bl-forma__unidad">${unidad}</span><button type="button" class="bl-boton" data-operar="mas" data-campo="${id}" data-prueba="operar-${id}-mas" aria-label="${nombre}: más">＋</button></div>`;
const boton = (accion: string, texto: string, o: { dato?: string; primario?: boolean; puesto?: boolean; titulo?: string; apagado?: boolean } = {}) =>
  `<button type="button" class="bl-boton${o.primario ? ' bl-boton--primario' : ''}${o.puesto ? ' bl-herramienta--activa' : ''}" data-operar="${accion}"${o.dato ? ` data-dato="${o.dato}"` : ''}${o.puesto === undefined ? '' : ` aria-pressed="${o.puesto}"`}${o.apagado ? ' aria-disabled="true"' : ''} data-prueba="operar-${accion}${o.dato ? `-${o.dato}` : ''}"${o.titulo ? ` title="${escapar(o.titulo)}"` : ''}>${texto}</button>`;
const cifra = (nombre: string, valor: string, prueba: string, clase = '') => `<dt>${nombre}</dt><dd data-prueba="${prueba}"${clase ? ` class="${clase}"` : ''}>${valor}</dd>`;

/** El panel: qué se está haciendo y cuánto pesa. */
export function htmlPanelOperar(e: EstadoPanelOperar): string {
  const cabeza = e.pestanas.length
    ? htmlCabezaHoja({ herramienta: 'modelar', detalle: `${NOMBRE_OPERAR[e.clase]} · ${e.nombre}`, pestanas: e.pestanas, activa: null })
    : `<header class="bl-hoja__cabeza"><h3 class="bl-forma__titulo bl-hoja__titulo">${NOMBRE_OPERAR[e.clase]} · ${escapar(e.nombre)}</h3><button type="button" class="bl-boton bl-hoja__cerrar" data-operar="cancelar" data-prueba="hoja-cerrar" aria-label="Cancelar" title="Cancelar (Esc)">✕</button></header>`;
  const baja = e.pesoKg !== null && e.pesoAntesKg !== null && e.pesoKg < e.pesoAntesKg;
  let cifras = '';
  let mueve = '';
  let resto = '';
  if (e.girar) {
    const g = e.girar;
    cifras = cifra('Peso', textoPeso(e.pesoKg), 'operar-peso') + cifra('Diámetro', `${formatear(g.diametroMm, 0)} mm`, 'operar-diametro') + cifra('Eje', escapar(g.eje), 'operar-eje');
    mueve = 'El peso sube con la vuelta y con el perfil más ancho.';
    resto = `<div class="bl-operar__fila" role="group" aria-label="Qué queda">${g.quedas.map((q) => boton('queda', NOMBRE_QUEDA[q][0], { dato: q, puesto: q === g.queda, titulo: NOMBRE_QUEDA[q][1] })).join('')}</div>`;
  } else if (e.repetir) {
    const r = e.repetir;
    cifras = cifra('Copias puestas', String(r.puestas), 'operar-puestas') + cifra('Saltadas', String(r.saltadas), 'operar-saltadas') + (e.pesoKg === null ? '' : cifra('Peso', textoPeso(e.pesoKg), 'operar-peso'));
    mueve = `El 1 es el original. Toca otro número para saltarlo, y otra vez para devolverlo.`;
  } else if (e.vaciar) {
    const v = e.vaciar;
    cifras = cifra('Peso', `${baja ? '▼ ' : ''}${textoPeso(e.pesoKg)}`, 'operar-peso', baja ? 'bl-mejor' : '') + cifra('Maciza', textoPeso(e.pesoAntesKg), 'operar-maciza') + cifra('Pared, hasta', `${v.maximoMm} mm`, 'operar-maximo');
    mueve = 'El peso baja con la pared más delgada y con más caras abiertas.';
    resto = `<h4 class="bl-operar__titulo">Caras abiertas</h4><div class="bl-operar__fila bl-operar__caras" role="group" aria-label="Caras abiertas">${v.lados
      .map((l) => `<button type="button" class="bl-boton${l.abierta ? ' bl-herramienta--activa' : ''}" data-operar="cara" data-dato="${l.id}" data-prueba="operar-cara-${l.id}" aria-pressed="${l.abierta}"${l.cara === null ? ' aria-disabled="true" title="De ese lado no hay una cara plana"' : ''}>${l.nombre}</button>`)
      .join('')}</div>`;
  }
  const malla = e.avisoMalla ? `<p class="bl-malla__aviso" role="status" data-prueba="operar-malla">${escapar(e.avisoMalla)}</p>` : '';
  return `${cabeza}<dl class="bl-operar__cifras">${cifras}</dl><p class="bl-forma__ayuda bl-operar__mueve">${mueve}</p>${resto}${malla}`;
}

/** La barra de abajo: los campos y los botones de lo que se está haciendo. */
export function htmlBarraOperar(e: EstadoPanelOperar): string {
  let campos = '';
  let botones = '';
  if (e.girar) {
    const g = e.girar.grados;
    campos = campo('vuelta', 'Vuelta', g, '°', 'Cuánto da la vuelta el dibujo. Más vuelta, más material y más peso.');
    botones = [90, 180, 360].map((v, i) => `<button type="button" class="bl-boton${v === 360 && g !== 360 ? ' bl-boton--primario' : ''}" data-operar="vuelta" data-dato="${v}" aria-pressed="${g === v}" data-prueba="operar-vuelta-${v}">${['Un cuarto', 'Media', 'Vuelta completa'][i]}</button>`).join('') + (e.girar.ejes > 1 ? boton('eje', 'Otro eje', { titulo: 'El eje siguiente. También puedes tocar una de las líneas a rayas.' }) : '');
  } else if (e.repetir) {
    const r = e.repetir;
    botones = boton('tipo', 'En círculo', { dato: 'circulo', puesto: r.tipo === 'circulo' }) + boton('tipo', 'En fila', { dato: 'fila', puesto: r.tipo === 'fila' }) + (r.tipo === 'circulo' ? (r.otroEje ? boton('eje', 'Otro eje', { titulo: 'Alrededor de qué se reparten' }) : '') : r.otraDireccion ? boton('direccion', 'Otra dirección', { titulo: 'Hacia dónde va la fila' }) : '');
    campos =
      campo('cantidad', 'Cuántos', r.cantidad, '', `Cuántos quedan contando el original. ${r.que === 'hueco' ? 'Más copias quitan más material y bajan el peso.' : 'Más copias suman peso.'}`) +
      (r.tipo === 'circulo' ? campo('grados', 'Repartidos en', r.grados, '°', 'En qué parte de la vuelta se reparten. No cambia el peso.') : campo('paso', 'Cada', r.pasoMm, 'mm', 'De una copia a la siguiente. No cambia el peso.'));
  } else if (e.vaciar) {
    campos = campo('pared', 'Pared', e.vaciar.espesorMm, 'mm', 'El grueso de la pared. Más delgada, menos peso.');
    botones = boton('maciza', 'Volver a maciza', { titulo: 'Quita el vaciado' });
  }
  const mal = e.motivo ? `<p class="bl-mod__alerta bl-operar__mal" role="alert" data-prueba="operar-motivo">${escapar(e.motivo.texto)}</p>` : '';
  const calcula = `<p class="bl-operar__calcula" role="status" data-prueba="operar-calculando"${e.calculando ? '' : ' hidden'}>Calculando…</p>`;
  const fin = boton('cancelar', 'Cancelar', { titulo: 'Esc' }) + boton('listo', 'Listo', { primario: !e.girar || e.girar.grados === 360, titulo: e.noVale ?? 'Intro', apagado: !!e.noVale });
  // Los botones que eligen la forma del reparto van antes que sus campos.
  const cuerpo = e.repetir ? `<div class="bl-operar__fila">${botones}</div>${campos}` : `${campos}<div class="bl-operar__fila">${botones}</div>`;
  return `${mal}<div class="bl-operar__cuerpo">${cuerpo}<div class="bl-operar__fila bl-operar__fin">${fin}</div></div>${calcula}`;
}
