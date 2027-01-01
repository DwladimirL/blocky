// Nodo `interfaz-informacion` (F13, BL-T13-CIERRE-B, contrato visual `Dano.md` DA1/DA2/DA6/DA7): al volver al taller de una prueba con daño, la placa «Daño de la
// prueba» con su cuenta, «Reparar todo» y «Ver», que abre la hoja con una fila numerada por daño, su cifra (golpe contra capacidad, en N; abolladura, en %) y
// «Reparar» por fila. Sin daño (DA7) no sale nada.
// BL-T13-REPARAR (D-121, DA3/DA5): al mostrarse avisa al taller con `bl:dano-de-prueba` (el taller lo escribe en el grafo como un paso que se deshace); cada
// «Reparar» avisa con `bl:reparar` ({ piezas: uids, o null = todo}); «Deshacer» de la placa «Reparado» avisa con `bl:deshacer-reparar`. Quien escucha es
// `src/editor/taller/ajustar.ts`: esta hoja no toca el grafo.
import './resumen-dano.css';
import type { Uid } from '../contratos/comunes';
import type { DanoDePrueba, LineaResumenDano, ResumenDano } from '../contratos/dano';

/** Eventos de la hoja hacia el taller (en `window`). */
export const EVENTO_DANO_DE_PRUEBA = 'bl:dano-de-prueba';
export const EVENTO_REPARAR = 'bl:reparar';
export const EVENTO_DESHACER_REPARAR = 'bl:deshacer-reparar';
export interface DetalleReparar {
  /** Las piezas a reparar; null = todo el vehículo. */
  piezas: Uid[] | null;
}

function emitir(nombre: string, detalle: unknown): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(nombre, { detail: detalle }));
}

/** Pide reparar estas piezas (o todo con null): lo hace el taller como un paso del historial. */
export function pedirReparar(piezas: Uid[] | null): void {
  emitir(EVENTO_REPARAR, { piezas } satisfies DetalleReparar);
}

const n = (x: number): string => Math.round(x).toLocaleString('es-ES', { useGrouping: true });

/** La cuenta de la placa: «Daño de la prueba · 1 unión rota · 2 abolladas», o null si no hay daño (DA7). Pura. */
export function textoPlacaDano(dano: DanoDePrueba, resumen: ResumenDano): string | null {
  const rotas = dano.unionesRotas.length;
  const sueltas = resumen.lineas.filter((l) => l.tipo === 'suelta').length;
  const abolladas = resumen.lineas.filter((l) => l.tipo === 'abollada').length;
  const motores = dano.motoresRotos?.length ?? 0;
  if (rotas === 0 && sueltas === 0 && abolladas === 0 && motores === 0) return null;
  return cuentaDano(rotas, abolladas, motores);
}

function cuentaDano(rotas: number, abolladas: number, motores = 0): string {
  const partes: string[] = [];
  // F24: primero lo que no deja andar.
  if (motores > 0) partes.push(motores === 1 ? '1 motor roto' : `${motores} motores rotos`);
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

interface ResumenEnPantalla {
  placa: HTMLElement;
  hoja: HTMLElement;
  texto: HTMLElement;
  elegido: HTMLButtonElement;
  todo: HTMLButtonElement;
  deshacer: HTMLButtonElement;
  ver: HTMLButtonElement;
}
let actual: ResumenEnPantalla | null = null;

function boton(clase: string, texto: string, accion: string, etiqueta?: string): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = `bl-boton ${clase}`;
  b.textContent = texto;
  b.dataset.accion = accion;
  if (etiqueta) b.setAttribute('aria-label', etiqueta);
  return b;
}

/**
 * BL-T13-REPARAR (DA3): con piezas dañadas elegidas en el taller, la placa suma «Reparar lo elegido (N)»; sin ellas, lo esconde. Lo llama el taller al cambiar
 * la selección o el grafo. Sin placa a la vista no hace nada.
 */
export function ponerElegidasConDano(uids: readonly Uid[]): void {
  if (!actual) return;
  const b = actual.elegido;
  b.hidden = uids.length === 0;
  b.textContent = uids.length === 1 ? 'Reparar lo elegido' : `Reparar lo elegido (${uids.length})`;
  b.dataset.piezas = uids.join(',');
}

/**
 * BL-T13-REPARAR (DA5): tras reparar, la placa dice lo reparado («Reparado: 1 unión y 2 piezas») con «Deshacer». `quedaDano`: si aún queda daño en el grafo,
 * «Reparar todo» sigue. Las filas de las piezas reparadas se marcan. Sin placa a la vista no hace nada.
 */
export function mostrarReparado(texto: string, piezas: readonly Uid[] | null, quedaDano: boolean, cuentaTras = 0): void {
  if (!actual) return;
  actual.placa.dataset.cuentaTras = String(cuentaTras);
  // BL-VR-57: al reparar todo, el cambio del grafo llega antes que este aviso y `alCambiarDano` ya escondió la placa: sin esto no se ve «Reparado» ni su «Deshacer».
  actual.placa.hidden = false;
  actual.texto.textContent = texto;
  actual.placa.dataset.estado = 'reparado';
  actual.deshacer.hidden = false;
  actual.todo.hidden = !quedaDano;
  actual.elegido.hidden = true;
  for (const f of actual.hoja.querySelectorAll<HTMLElement>('.bl-dano-fila')) {
    if (piezas === null || piezas.includes(f.dataset.pieza ?? '')) {
      f.dataset.reparada = '';
      const b = f.querySelector<HTMLButtonElement>('[data-accion="reparar"]');
      if (b) {
        b.disabled = true;
        b.textContent = 'Reparada';
      }
    }
  }
}

/**
 * BL-T13-REPARAR: el grafo cambió y ahora tiene `cuenta` daños (piezas abolladas + uniones rotas). Si la placa decía «Reparado» y el daño volvió (Ctrl + Z, o el
 * historial), vuelve a contarlo y a ofrecer «Reparar». Si se arregló de otra forma («Juntarlos» en la guía del motor), la placa baja su cuenta y sin daño se va; con Deshacer
 * vuelve.
 */
export function alCambiarDano(dano: { rotas: number; abolladas: number; motores?: number }): void {
  if (!actual) return;
  const { placa, hoja, texto } = actual;
  const cuenta = dano.rotas + dano.abolladas + (dano.motores ?? 0);
  if (placa.dataset.estado === 'reparado') {
    if (cuenta > Number(placa.dataset.cuentaTras ?? 0)) restaurarPlacaDano();
    return;
  }
  // Antes de que el taller escriba el daño en el grafo no hay nada que comparar.
  const deLaPrueba = Number(placa.dataset.cuenta ?? 0);
  if (cuenta > deLaPrueba) placa.dataset.cuenta = String(cuenta);
  if (deLaPrueba === 0) return;
  const queda = textoDanoQueQueda(dano, deLaPrueba, placa.dataset.textoDano ?? '');
  placa.hidden = queda === null;
  if (queda === null) hoja.hidden = true;
  else texto.textContent = queda;
}

/** Lo que dice la placa con el daño que queda en el grafo: null si ya no queda nada, y el texto de la prueba si sigue entero. Pura. */
export function textoDanoQueQueda(dano: { rotas: number; abolladas: number; motores?: number }, deLaPrueba: number, textoDano: string): string | null {
  const cuenta = dano.rotas + dano.abolladas + (dano.motores ?? 0);
  if (cuenta === 0) return null;
  return cuenta >= deLaPrueba ? textoDano : cuentaDano(dano.rotas, dano.abolladas, dano.motores);
}

/** BL-T13-REPARAR: el texto de la placa ahora (para las pruebas), o null sin placa. */
export function textoPlacaActual(): string | null {
  return actual?.texto.textContent ?? null;
}

/** Quita la placa y la hoja (al empezar otra prueba o al cerrarlas). */
export function cerrarResumenDano(): void {
  actual?.placa.remove();
  actual?.hoja.remove();
  actual = null;
  document.getElementById('bl-app')?.removeAttribute('data-dano');
}

/** Oculta la placa y la hoja sin olvidar el daño (✕ de la placa): el daño sigue en el grafo y se repara eligiendo la pieza. */
function ocultarResumenDano(): void {
  cerrarResumenDano();
}

/** BL-T13-REPARAR: tras deshacer lo reparado, la placa vuelve a contar el daño y las filas vuelven a ofrecer «Reparar». Sin placa no hace nada. */
export function restaurarPlacaDano(): void {
  if (!actual) return;
  actual.texto.textContent = actual.placa.dataset.textoDano ?? actual.texto.textContent;
  delete actual.placa.dataset.estado;
  actual.deshacer.hidden = true;
  actual.todo.hidden = false;
  for (const f of actual.hoja.querySelectorAll<HTMLElement>('.bl-dano-fila[data-reparada]')) {
    delete f.dataset.reparada;
    const b = f.querySelector<HTMLButtonElement>('[data-accion="reparar"]');
    if (b) {
      b.disabled = false;
      b.textContent = 'Reparar';
    }
  }
}

/**
 * Muestra el resumen del daño de la prueba que terminó: la placa bajo la barra y, con «Ver», la hoja. Teclado: Tab llega a la placa; en la hoja ↑ ↓ recorren las
 * filas y Esc la cierra (DA6). Con el dedo: «Ver» y ✕ de 44 px. Devuelve la placa, o null si no hubo daño.
 */
export function mostrarResumenDano(dano: DanoDePrueba, resumen: ResumenDano, nombreDe: (uid: Uid) => string, raiz: HTMLElement | null = document.getElementById('bl-app')): HTMLElement | null {
  cerrarResumenDano();
  const texto = textoPlacaDano(dano, resumen);
  if (!texto) return null;
  // D-121: el taller escribe este daño en el grafo como el paso «Daño de la prueba» (se deshace con Ctrl+Z).
  emitir(EVENTO_DANO_DE_PRUEBA, dano);
  const donde = raiz ?? document.body;
  donde.setAttribute('data-dano', '');

  const placa = document.createElement('div');
  placa.className = 'bl-placa-dano';
  placa.setAttribute('role', 'status');
  placa.dataset.prueba = 'placa-dano';
  const etiqueta = document.createElement('span');
  etiqueta.className = 'bl-placa-dano__texto';
  etiqueta.textContent = texto;
  placa.dataset.textoDano = texto;
  const elegido = boton('bl-placa-dano__elegido', 'Reparar lo elegido', 'reparar-elegido');
  elegido.hidden = true;
  const todo = boton('bl-boton--primario bl-placa-dano__todo', 'Reparar todo', 'reparar-todo');
  const deshacer = boton('bl-placa-dano__deshacer', 'Deshacer', 'deshacer-reparar', 'Deshacer lo reparado (Ctrl + Z)');
  deshacer.hidden = true;
  const ver = boton('bl-placa-dano__ver', 'Ver', 'ver-dano');
  ver.setAttribute('aria-expanded', 'false');
  const cerrar = boton('bl-placa-dano__cerrar', '✕', 'ocultar-dano', 'Ocultar el daño de la prueba');
  placa.append(etiqueta, elegido, todo, deshacer, ver, cerrar);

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
  sub.textContent = 'Lo que se soltó y lo que se abolló al chocar · Ctrl + Z lo deshace.';
  const cerrarHoja = document.createElement('button');
  cerrarHoja.type = 'button';
  cerrarHoja.className = 'bl-boton bl-hoja-dano__cerrar';
  cerrarHoja.textContent = '✕';
  cerrarHoja.setAttribute('aria-label', 'Cerrar');
  cabeza.append(titulo, cerrarHoja, sub);
  const lista = document.createElement('ol');
  lista.className = 'bl-hoja-dano__lista';
  const filas = [
    // F24: los motores rotos primero, con su causa en vez de una cifra.
    ...(dano.motoresRotos ?? []).map((m) => ({ tipo: 'rota', pieza: m.pieza, titulo: `${nombreDe(m.pieza)} · motor roto`, cifra: m.causa, que: 'Con «Irrompible» en el panel del motor, no se rompe.' })),
    ...resumen.lineas.map((l) => ({ tipo: l.tipo === 'suelta' ? 'rota' : 'abolla', pieza: l.pieza, ...textoFilaDano(l, nombreDe(l.pieza)), que: l.cifra.queLaMueve })),
  ];
  filas.forEach((f, i) => {
    const li = document.createElement('li');
    li.className = 'bl-dano-fila';
    li.dataset.tipo = f.tipo;
    li.dataset.pieza = f.pieza;
    li.tabIndex = 0;
    li.title = f.que;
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
    q.textContent = f.que;
    cuerpo.append(t, c, q);
    const rep = boton('bl-dano-fila__reparar', 'Reparar', 'reparar', `Reparar ${nombreDe(f.pieza)}`);
    rep.tabIndex = -1;
    rep.addEventListener('click', () => pedirReparar([f.pieza]));
    li.append(num, cuerpo, rep);
    lista.appendChild(li);
  });
  const pie = document.createElement('p');
  pie.className = 'bl-hoja-dano__pie';
  pie.textContent = 'Una unión rota no une en la próxima prueba: lo que cuelga va suelto. Abollar solo se ve: no cambia ninguna cifra.';
  const todoHoja = boton('bl-boton--primario bl-hoja-dano__todo', 'Reparar todo', 'reparar-todo');
  todoHoja.addEventListener('click', () => pedirReparar(null));
  const teclas = document.createElement('p');
  teclas.className = 'bl-hoja-dano__teclas';
  teclas.textContent = '↑ ↓ recorren · R repara la fila · Mayús + R repara todo · Ctrl + Z deshace · Esc cierra';
  hoja.append(cabeza, lista, pie, todoHoja, teclas);

  const abrir = (si: boolean) => {
    hoja.hidden = !si;
    ver.setAttribute('aria-expanded', String(si));
    if (si) lista.querySelector<HTMLElement>('.bl-dano-fila')?.focus();
  };
  ver.addEventListener('click', () => abrir(hoja.hidden === true));
  cerrar.addEventListener('click', () => ocultarResumenDano());
  todo.addEventListener('click', () => pedirReparar(null));
  elegido.addEventListener('click', () => pedirReparar((elegido.dataset.piezas ?? '').split(',').filter(Boolean)));
  deshacer.addEventListener('click', () => emitir(EVENTO_DESHACER_REPARAR, null));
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
    // R repara la fila con el foco; Mayús + R, todo (dentro de la hoja R no gira: el foco está aquí, no en la escena).
    if (e.code === 'KeyR' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      e.stopPropagation();
      if (e.shiftKey) return pedirReparar(null);
      const f = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('.bl-dano-fila');
      if (f?.dataset.pieza && !('reparada' in f.dataset)) pedirReparar([f.dataset.pieza]);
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
  actual = { placa, hoja, texto: etiqueta, elegido, todo, deshacer, ver };
  return placa;
}
