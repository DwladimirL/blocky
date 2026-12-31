// Nodo `materiales-estudio` (F20, D-191, `AspectoEstudio.md`): la sección «Aspecto» del panel derecho: el acabado y el color de lo elegido. Se toca y ya: nada que escribir.
import { ACABADOS_PIEZA, COLORES_PIEZA, type IdAcabadoPieza, type IdColorPieza, NOMBRE_ACABADO, NOMBRE_COLOR } from '../contratos/aspecto';
import type { Uid } from '../contratos/comunes';
import type { SeccionInspector } from '../contratos/inspector';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { acabadoDePieza, colorDePiezaEnEstudio, tokenDeColor } from '../render/estudio/colores';
import type { BuscarDef } from '../vehiculo/geometria';
import './aspecto.css';

export const NOTA_ASPECTO = 'El color no cambia el peso: eso lo hace el material.';

/** El acabado y el color que se ven ahora. `varios`: lo elegido no coincide. `fabrica`: el color de su papel, que no está en la paleta. */
export interface AspectoElegido {
  acabado: IdAcabadoPieza | 'varios';
  color: IdColorPieza | 'fabrica' | 'varios';
}

/** null sin nada elegido, o si nada de lo elegido está en el catálogo. Pura. */
export function aspectoDe(grafo: Readonly<GrafoVehiculo>, def: BuscarDef, elegidas: readonly Uid[]): AspectoElegido | null {
  const son = new Set(elegidas);
  const piezas = grafo.piezas.flatMap((p) => {
    const d = son.has(p.uid) ? def(p.tipo) : undefined;
    return d ? [{ acabado: acabadoDePieza(d, p), color: colorDePiezaEnEstudio(d, p) ?? ('fabrica' as const) }] : [];
  });
  const [una] = piezas;
  if (!una) return null;
  return {
    acabado: piezas.every((p) => p.acabado === una.acabado) ? una.acabado : 'varios',
    color: piezas.every((p) => p.color === una.color) ? una.color : 'varios',
  };
}

const nombreDeColor = (c: AspectoElegido['color']): string => (c === 'varios' ? 'Varios' : c === 'fabrica' ? 'De fábrica' : NOMBRE_COLOR[c]);
const nombreDeAcabado = (a: AspectoElegido['acabado']): string => (a === 'varios' ? 'Varios' : NOMBRE_ACABADO[a]);

/** `pintada`: alguna lleva un color puesto a mano, y hay de qué volver. */
const html = (a: AspectoElegido, pintada: boolean): string => `<div class="bl-aspecto">
  <div class="bl-aspecto-rotulo" id="bl-aspecto-acabado">Acabado</div>
  <div class="bl-aspecto-acabados" role="group" aria-labelledby="bl-aspecto-acabado">${ACABADOS_PIEZA.map((id) => `<button type="button" class="bl-aspecto-acabado" data-acabado="${id}" data-prueba="acabado-${id}" aria-pressed="${a.acabado === id}">${NOMBRE_ACABADO[id]}</button>`).join('')}</div>
  <div class="bl-aspecto-rotulo" id="bl-aspecto-color">Color <b data-prueba="aspecto-nombre-color">${nombreDeColor(a.color)}</b></div>
  <div class="bl-aspecto-colores" role="group" aria-labelledby="bl-aspecto-color">${COLORES_PIEZA.map((id) => `<button type="button" class="bl-aspecto-color" data-color="${id}" data-prueba="color-${id}" aria-pressed="${a.color === id}" aria-label="${NOMBRE_COLOR[id]}" title="${NOMBRE_COLOR[id]}"><i style="background:var(${tokenDeColor(id)})"></i></button>`).join('')}</div>
  <button type="button" class="bl-boton bl-aspecto-fabrica" data-prueba="color-fabrica" title="Quita el color puesto a mano"${pintada ? '' : ' disabled'}>Color de fábrica</button>
  <p class="bl-aspecto-nota">${NOTA_ASPECTO}</p>
</div>`;

/** `cambiar`: le pone eso a esas piezas, en un paso de Deshacer. `color` null: el de fábrica. */
export function seccionAspecto(def: BuscarDef, cambiar: (uids: readonly Uid[], cambios: { color?: IdColorPieza | null; acabado?: IdAcabadoPieza }) => void): SeccionInspector {
  return {
    id: 'aspecto',
    titulo: 'Aspecto',
    abierta: true,
    estado({ grafo, elegidas }) {
      const a = aspectoDe(grafo, def, elegidas);
      return a ? { tipo: 'lista', resumen: nombreDeAcabado(a.acabado) } : { tipo: 'no-va' };
    },
    pintar(cuerpo, { grafo, elegidas }) {
      cuerpo.innerHTML = html(aspectoDe(grafo, def, elegidas)!, grafo.piezas.some((p) => p.color !== undefined && elegidas.includes(p.uid)));
      cuerpo.querySelector('.bl-aspecto')!.addEventListener('click', (e) => {
        const { color, acabado, prueba } = (e.target as Element).closest<HTMLElement>('button')?.dataset ?? {};
        if (prueba === 'color-fabrica') cambiar(elegidas, { color: null });
        else if (color) cambiar(elegidas, { color: color as IdColorPieza });
        else if (acabado) cambiar(elegidas, { acabado: acabado as IdAcabadoPieza });
      });
    },
  };
}
