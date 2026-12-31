// Arranque · desafios (BL-MJ-8): «Desafíos» en el menú «Más» de la barra. La hoja, el reto activo y su medida en la prueba están en `src/perezoso/desafios.ts` (F20, BL-T20-PESO) y
// llegan la primera vez que se abre: hasta entonces no hay reto, y la prueba usa el terreno de siempre.
import type { ResultadoIntento } from '../contratos/desafios';
import { abrirTrozo, crearTrozo } from '../perezoso/cargador';
import { guardarLugar, guardarTurno } from '../perezoso/lugar';
import '../ui/desafios.css';
import type { Contexto } from './contexto';

/** Lo que el arranque deja a las pruebas de punta a punta (`window.__blocky.desafios`). */
export interface ApiDesafios {
  abrir: () => void;
  intentar: (id: string) => void;
  dejar: () => void;
  activo: () => string | null;
  ultimo: () => ResultadoIntento | null;
}

const trozoDesafios = crearTrozo('los desafíos', () => import('../perezoso/desafios'));

export function registrarDesafios(ctx: Contexto): ApiDesafios {
  const terreno = guardarTurno(ctx, 'escenarioDePrueba');
  const enSuLugar = guardarLugar(ctx.raiz);
  let real: ApiDesafios | null = null;
  const con = (hacer: (d: ApiDesafios) => void): void => abrirTrozo(trozoDesafios, (m) => hacer((real ??= enSuLugar(() => m.crearDesafios(ctx, terreno)))));
  const abrir = (): void => con((d) => d.abrir());
  sumarAlMenu(abrir);
  return {
    abrir,
    intentar: (id) => con((d) => d.intentar(id)),
    dejar: () => real?.dejar(),
    activo: () => real?.activo() ?? null,
    ultimo: () => real?.ultimo() ?? null,
  };
}

/**
 * «Desafíos» en el menú «Más» de la barra (BL-MJ-4), debajo de «Ejemplos». El menú es de primeros pasos: aquí solo se suma un elemento y se cierra
 * igual que los suyos. Sin el menú (otra barra), un botón propio antes de «Probar ▶».
 */
function sumarAlMenu(abrir: () => void): void {
  const menu = document.querySelector<HTMLElement>('[data-prueba="menu-mas"]');
  const item = document.createElement('button');
  item.type = 'button';
  item.dataset.prueba = 'abrir-desafios';
  item.textContent = 'Desafíos';
  if (menu) {
    item.className = 'bl-pp-mas__item';
    item.setAttribute('role', 'menuitem');
    menu.append(item);
    const boton = menu.parentElement?.querySelector<HTMLElement>('[data-prueba="primeros-mas"]');
    item.addEventListener('click', () => {
      menu.hidden = true;
      boton?.setAttribute('aria-expanded', 'false');
      abrir();
    });
    return;
  }
  const probar = document.querySelector('[data-accion="probar"]');
  if (!probar?.parentElement) return;
  item.className = 'bl-boton bl-boton--planos';
  item.addEventListener('click', abrir);
  probar.parentElement.insertBefore(item, probar);
}
