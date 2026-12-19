// Nodo `interfaz-informacion` (F13, BL-T13-CIERRE-B, contrato visual `Dano.md` DA1/DA2/DA6/DA7): al volver al taller de una prueba con daño, la placa «Daño de la
// prueba» con su cuenta y «Ver», que abre la hoja con una fila numerada por daño y su cifra (golpe contra capacidad, en N; abolladura, en %). Solo muestra: el daño
// todavía no se escribe en el grafo (D-11; escribirlo y «Reparar» llegan con el deshacer unificado, BL-T13-REPARAR). Sin daño (DA7) no sale nada.
import './resumen-dano.css';
import type { Uid } from '../contratos/comunes';
import type { DanoDePrueba, LineaResumenDano, ResumenDano } from '../contratos/dano';

const n = (x: number): string => Math.round(x).toLocaleString('es-ES', { useGrouping: true });

/** La cuenta de la placa: «Daño de la prueba · 1 unión rota · 2 abolladas», o null si no hay daño (DA7). Pura. */
export function textoPlacaDano(dano: DanoDePrueba, resumen: ResumenDano): string | null {
  const rotas = dano.unionesRotas.length;
  const sueltas = resumen.lineas.filter((l) => l.tipo === 'suelta').length;
  const abolladas = resumen.lineas.filter((l) => l.tipo === 'abollada').length;
  if (rotas === 0 && sueltas === 0 && abolladas === 0) return null;
  const partes: string[] = [];
  if (rotas > 0) partes.push(rotas === 1 ? '1 unión rota' : `${rotas} uniones rotas`);
  if (abolladas > 0) partes.push(abolladas === 1 ? '1 abollada' : `${abolladas} abolladas`);
  return `Daño de la prueba · ${partes.join(' · ')}`;
}

/** Lo que dice una fila de la hoja: qué le pasó y su cifra, con unidad. Pura. */
export function textoFilaDano(l: LineaResumenDano, nombre: string): { titulo: string; cifra: string } {
  if (l.tipo === 'suelta') {
    // «Golpe de 5 200 N contra 4 500 N que aguanta la unión» → «rota · golpe 5 200 N > 4 500 N».
    const m = /Golpe de ([\d\s ]+) N contra ([\d\s ]+) N/.exec(l.motivo);
    return { titulo: `${nombre} · se soltó`, cifra: m ? `rota · golpe ${m[1]!.trim()} N > ${m[2]!.trim()} N` : `rota · golpe ${l.cifra.valor === null ? '—' : n(l.cifra.valor)} ${l.cifra.unidad}` };
  }
  return { titulo: `${nombre} · abollado`, cifra: `abollado · ${l.cifra.valor === null ? '—' : n(l.cifra.valor)} ${l.cifra.unidad} de su unión` };
}

let actual: { placa: HTMLElement; hoja: HTMLElement } | null = null;

/** Quita la placa y la hoja (al empezar otra prueba o al cerrarlas). */
export function cerrarResumenDano(): void {
  actual?.placa.remove();
  actual?.hoja.remove();
  actual = null;
  document.getElementById('bl-app')?.removeAttribute('data-dano');
}

/**
 * Muestra el resumen del daño de la prueba que terminó: la placa bajo la barra y, con «Ver», la hoja. Teclado: Tab llega a la placa; en la hoja ↑ ↓ recorren las
 * filas y Esc la cierra (DA6). Con el dedo: «Ver» y ✕ de 44 px. Devuelve la placa, o null si no hubo daño.
 */
export function mostrarResumenDano(dano: DanoDePrueba, resumen: ResumenDano, nombreDe: (uid: Uid) => string, raiz: HTMLElement | null = document.getElementById('bl-app')): HTMLElement | null {
  cerrarResumenDano();
  const texto = textoPlacaDano(dano, resumen);
  if (!texto) return null;
  const donde = raiz ?? document.body;
  donde.setAttribute('data-dano', '');

  const placa = document.createElement('div');
  placa.className = 'bl-placa-dano';
  placa.setAttribute('role', 'status');
  placa.dataset.prueba = 'placa-dano';
  const etiqueta = document.createElement('span');
  etiqueta.className = 'bl-placa-dano__texto';
  etiqueta.textContent = texto;
  const ver = document.createElement('button');
  ver.type = 'button';
  ver.className = 'bl-boton bl-placa-dano__ver';
  ver.textContent = 'Ver';
  ver.dataset.accion = 'ver-dano';
  ver.setAttribute('aria-expanded', 'false');
  const cerrar = document.createElement('button');
  cerrar.type = 'button';
  cerrar.className = 'bl-boton bl-placa-dano__cerrar';
  cerrar.textContent = '✕';
  cerrar.setAttribute('aria-label', 'Ocultar el daño de la prueba');
  placa.append(etiqueta, ver, cerrar);

  const hoja = document.createElement('section');
  hoja.className = 'bl-hoja-dano';
  hoja.setAttribute('role', 'dialog');
  hoja.setAttribute('aria-label', 'Daño de la prueba');
  hoja.dataset.prueba = 'hoja-dano';
  hoja.hidden = true;
  const cabeza = document.createElement('div');
  cabeza.className = 'bl-hoja-dano__cabeza';
  const titulo = document.createElement('h2');
  titulo.className = 'bl-hoja-dano__titulo';
  titulo.textContent = 'Daño de la prueba';
  const sub = document.createElement('p');
  sub.className = 'bl-hoja-dano__sub';
  sub.textContent = 'Lo que se soltó y lo que se abolló al chocar.';
  const cerrarHoja = document.createElement('button');
  cerrarHoja.type = 'button';
  cerrarHoja.className = 'bl-boton bl-hoja-dano__cerrar';
  cerrarHoja.textContent = '✕';
  cerrarHoja.setAttribute('aria-label', 'Cerrar');
  cabeza.append(titulo, cerrarHoja, sub);
  const lista = document.createElement('ol');
  lista.className = 'bl-hoja-dano__lista';
  resumen.lineas.forEach((l, i) => {
    const f = textoFilaDano(l, nombreDe(l.pieza));
    const li = document.createElement('li');
    li.className = 'bl-dano-fila';
    li.dataset.tipo = l.tipo === 'suelta' ? 'rota' : 'abolla';
    li.dataset.pieza = l.pieza;
    li.tabIndex = 0;
    li.title = l.cifra.queLaMueve;
    const num = document.createElement('span');
    num.className = 'bl-dano-n';
    num.textContent = String(i + 1);
    const cuerpo = document.createElement('span');
    cuerpo.className = 'bl-dano-fila__cuerpo';
    const t = document.createElement('strong');
    t.textContent = f.titulo;
    const c = document.createElement('span');
    c.className = 'bl-dano-fila__cifra';
    c.textContent = f.cifra;
    const q = document.createElement('span');
    q.className = 'bl-dano-fila__que';
    q.textContent = l.cifra.queLaMueve;
    cuerpo.append(t, c, q);
    li.append(num, cuerpo);
    lista.appendChild(li);
  });
  const pie = document.createElement('p');
  pie.className = 'bl-hoja-dano__pie';
  pie.textContent = 'Este daño es de la prueba: el vehículo del taller sigue entero. Abollar solo se ve: no cambia ninguna cifra.';
  const teclas = document.createElement('p');
  teclas.className = 'bl-hoja-dano__teclas';
  teclas.textContent = '↑ ↓ recorren · Esc cierra';
  hoja.append(cabeza, lista, pie, teclas);

  const abrir = (si: boolean) => {
    hoja.hidden = !si;
    ver.setAttribute('aria-expanded', String(si));
    if (si) lista.querySelector<HTMLElement>('.bl-dano-fila')?.focus();
  };
  ver.addEventListener('click', () => abrir(hoja.hidden === true));
  cerrar.addEventListener('click', () => cerrarResumenDano());
  cerrarHoja.addEventListener('click', () => {
    abrir(false);
    ver.focus();
  });
  hoja.addEventListener('keydown', (e) => {
    // La hoja se maneja con sus teclas: no llegan al taller (R gira, flechas mueven).
    if (e.key === 'Escape') {
      e.stopPropagation();
      abrir(false);
      ver.focus();
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      const filas = [...lista.querySelectorAll<HTMLElement>('.bl-dano-fila')];
      const i = filas.indexOf(document.activeElement as HTMLElement);
      const j = Math.min(filas.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1)));
      filas[j]?.focus();
    }
  });
  donde.append(placa, hoja);
  actual = { placa, hoja };
  return placa;
}
