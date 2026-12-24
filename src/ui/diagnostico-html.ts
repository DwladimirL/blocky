// Nodo `interfaz-informacion` (D-35, D-45, D-36): cómo se dice un diagnóstico en la pantalla. Puro (sin DOM) para probarlo en Node.
// El aviso nunca depende solo del color: lleva el texto con su cifra y unidad, la insignia «!» del causante y, en el taller, «≈» y «estimado sin simular».
import type { Causante, Diagnostico, NivelMarca, PiezaMarcada } from '../contratos/diagnostico';
import { escapar } from './cifras';

/** Lo que el cálculo no pudo dar (`DiagnosticoCalculado.sinCifra`): se muestra «—» con su motivo, nunca 0. */
export interface DiagnosticoConSinCifra extends Diagnostico {
  sinCifra?: { recurso: string; motivo: string }[];
}

/**
 * Evento del documento para mostrar un diagnóstico sin pasar por `src/main.ts`: lo escuchan la interfaz (`mostrarDiagnostico`) y la escena (`marcarPiezas`).
 * Sirve a las pruebas de punta a punta mientras el cálculo no esté enganchado; `detail.diagnostico` es un `Diagnostico` o `null`.
 */
export const EVENTO_DIAGNOSTICO = 'bl:diagnostico';
export interface DetalleDiagnostico {
  diagnostico: Diagnostico | null;
}

export type NivelAviso = 'cerca' | 'pasado';

export const QUE_MUEVE_DIAGNOSTICO =
  'Sube cuando una pieza pasa del 80 % de lo que aguanta (amarillo) o de lo que se le pide (rojo); baja con un material más fuerte, más piezas que repartan la carga o menos carga. Nada se rompe: lo que falla limita.';

const porcentaje = (uso: number) => `${Math.round(uso * 100)} %`;
/** BL-T13-ARREGLOS: el motivo ya dice su porcentaje en la forma de los golpes («la pasó un 269 %», de lo que se soltó con `?f13`). Los demás no cambian. Pura. */
export const traePorcentaje = (motivo: string): boolean => /la pasó un \d+ %/.test(motivo);

/** La marca de una pieza por uid (la de nivel más alto si, por error, viniera dos veces). */
function marcaDe(d: Diagnostico, uid: string | undefined): PiezaMarcada | undefined {
  return uid === undefined ? undefined : d.marcadas.find((m) => m.uid === uid);
}

/**
 * El diagnóstico sin lo que ya dice el HUD de mecanismos (F4, BL-T4-VISTA: una sola vez). En la prueba, un actuador que no levanta su carga (`fuerza-actuador`) ya sale
 * en el HUD con su cifra, tomada de la física; aquí no se repite como causante ni como pieza marcada. La pieza sigue pintada en la escena (eso no es un aviso).
 */
export function sinAvisosDeActuador<T extends Diagnostico>(d: T): T {
  const causaDeActuador = d.causantes.filter((c) => c.deficit?.recurso === 'fuerza-actuador');
  if (causaDeActuador.length === 0) return d;
  const uids = new Set(causaDeActuador.flatMap((c) => (c.uid === undefined ? [] : [c.uid])));
  return { ...d, causantes: d.causantes.filter((c) => !causaDeActuador.includes(c)), marcadas: d.marcadas.filter((m) => !uids.has(m.uid)) };
}

/** El nivel del aviso: `pasado` si hay una pieza en rojo o un causante, `cerca` si solo hay amarillos, null si no hay nada que decir. */
export function nivelDeAviso(d: Diagnostico | null): NivelAviso | null {
  if (!d) return null;
  if (d.causantes.length > 0 || d.marcadas.some((m) => m.nivel === 'rojo')) return 'pasado';
  return d.marcadas.length > 0 ? 'cerca' : null;
}

/** El uso que pone el cálculo cuando no llega nada (`src/diagnostico/diagnostico.ts`): sirve para ordenar, no es una cifra. */
const USO_SIN_NADA = 99;
/** ¿Va el motivo sin su %? Porque ya lo trae, o porque no llega nada y no hay con qué comparar (BL-VR-30: «≈ 9900 %»). */
const sinPorcentaje = (uso: number, motivo: string): boolean => uso === USO_SIN_NADA || traePorcentaje(motivo);

/**
 * La línea de un causante, con su cifra: «Falta fuerza: necesitas 838 N·m, tienes 531 N·m». Si es una pieza con su uso, suma «(137 %)»; en el taller el uso va con «≈».
 * El texto de la cifra es el que escribió el cálculo (`Causante.motivo`): no se rehace aquí.
 */
export function textoCausante(c: Causante, d: Diagnostico, estimado: boolean): string {
  const marca = marcaDe(d, c.uid);
  // BL-T13-ARREGLOS (BL-F13-VIVO 3): si el motivo ya trae su % («la pasó un 269 %»), no se le suma otro.
  const uso = marca && marca.uso > 1 && !sinPorcentaje(marca.uso, c.motivo) ? ` (${estimado ? '≈ ' : ''}${porcentaje(marca.uso)})` : '';
  const motivo = c.motivo.replace(/\.$/, '');
  return `${motivo}${uso}`;
}

/** El resumen de una línea del aviso: los causantes (uno o dos, si empatan) o, sin causante, la pieza más cargada, y cuántas más hay. */
export function resumenDiagnostico(d: Diagnostico, estimado: boolean): string {
  if (d.causantes.length > 0) {
    const textos = d.causantes.map((c) => textoCausante(c, d, estimado));
    return textos.length === 1 ? textos[0]! : `Causantes: ${textos.join(' · ')}`;
  }
  const peor = [...d.marcadas].sort((x, y) => y.uso - x.uso)[0];
  if (!peor) return '';
  const mas = d.marcadas.length - 1;
  return `${peor.motivo.replace(/\.$/, '')}${mas > 0 ? ` · y ${mas} pieza${mas === 1 ? '' : 's'} más` : ''}`;
}

const NIVEL_TEXTO: Record<NivelMarca, string> = { amarillo: 'cerca del límite', rojo: 'pasada de su límite' };

/** El HTML del aviso de diagnóstico (E2 a E5 del contrato visual), o '' si no hay nada que decir. `estimado` es true en el taller (sin simular). */
export function htmlDiagnostico(d: DiagnosticoConSinCifra | null, estimado: boolean, abierto = false, queMueveExtra = ''): string {
  const nivel = nivelDeAviso(d);
  if (!d || !nivel) return '';
  const resumen = resumenDiagnostico(d, estimado);
  const filas = [...d.marcadas]
    .sort((a, b) => b.uso - a.uso)
    .map((m) => {
      const causa = d.causantes.some((c) => c.uid === m.uid);
      return `<li class="bl-diag__pieza bl-diag__pieza--${m.nivel}" data-uid="${escapar(m.uid)}" data-nivel="${m.nivel}"${causa ? ' data-causante' : ''}>${causa ? '<span class="bl-diag__insignia" aria-hidden="true">!</span>' : ''}<span>${escapar(m.motivo)}${sinPorcentaje(m.uso, m.motivo) ? '' : ` <b>${estimado ? '≈ ' : ''}${porcentaje(m.uso)}</b>`} <small>${NIVEL_TEXTO[m.nivel]}</small></span></li>`;
    });
  const sinCifra = (d.sinCifra ?? []).map((s) => `<li class="bl-diag__sin" data-recurso="${escapar(s.recurso)}">— ${escapar(s.motivo)}</li>`);
  const lista = [...filas, ...sinCifra].join('');
  const estimadoNota = estimado ? '<p class="bl-diag__estimado">estimado sin simular</p>' : '';
  // «Qué la sube o la baja» de «Falta fuerza» (D-36): lo dice el seguidor del HUD y ya no sale en un aviso aparte, así que va aquí, a la vista cuando la banda se abre
  // (en el teléfono no hay tooltip) y en el `title`/`data-mueve` de siempre.
  const mueveTexto = queMueveExtra ? `${queMueveExtra} ${QUE_MUEVE_DIAGNOSTICO}` : QUE_MUEVE_DIAGNOSTICO;
  const mueve = queMueveExtra ? `<p class="bl-diag__mueve" data-prueba="diag-mueve">${escapar(queMueveExtra)}</p>` : '';
  return `<div class="bl-diag bl-diag--${nivel}${abierto ? ' bl-diag--abierto' : ''}" role="status" data-prueba="diagnostico" data-mueve="${escapar(mueveTexto)}" title="${escapar(mueveTexto)}"${estimado ? ' data-estimado' : ''}>
    <button type="button" class="bl-diag__cabeza" aria-expanded="${abierto}" aria-label="Diagnóstico: tocar para ver todas las piezas">
      <span class="bl-diag__insignia" aria-hidden="true">${nivel === 'pasado' ? '!' : '≈'}</span>
      <span class="bl-diag__texto" data-campo="resumen">${escapar(resumen)}</span>
    </button>
    ${estimadoNota}
    <ul class="bl-diag__lista" aria-label="Piezas marcadas">${lista}</ul>
    ${mueve}
  </div>`;
}
