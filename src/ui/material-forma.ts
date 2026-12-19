// Nodo `interfaz-informacion` (F12 · BL-T12-ARREGLOS 1, contrato visual `Materiales.md`): fricción y rebote en Modelar · Forma y la hoja «Material · Bloque».
// Solo con `?f12` (el taller manda `material.contacto`); sin la bandera, Forma queda como F11 (`<select>` y «Más (2)»).
// Todo puro: `PanelForma` lo dibuja y las pruebas leen el mismo HTML. Las cifras salen de `src/catalogo/materiales.ts`; un material sin cifra sale «—» con su motivo.
import { REGLA_FRICCION, REGLA_REBOTE } from '../contratos/catalogo';
import { escapar, formatear } from './cifras';
import { htmlDelta } from './modelar/hoja-modelar';

export interface OpcionMaterialForma {
  id: string;
  nombre: string;
  densidadKgM3?: number;
  /** Fricción de 0 a 1; null = el material aún no trae la cifra. */
  friccion?: number | null;
  rebote?: number | null;
}

export interface MaterialForma {
  actual: string;
  opciones: OpcionMaterialForma[];
  /** Con `?f12`: la superficie de referencia de «Con lo que toca». Sin el dato, Forma no muestra fricción ni rebote. */
  contacto?: { suelo: { nombre: string; friccion: number; rebote: number } };
}

type Coef = 'friccion' | 'rebote';

const coma = (v: number) => formatear(v, 2);

function nombres(lista: OpcionMaterialForma[]): string {
  const n = lista.map((o) => o.nombre);
  return n.length <= 1 ? (n[0] ?? '') : `${n.slice(0, -1).join(', ')} o ${n[n.length - 1]}`;
}

/** «Sube con Acero; baja con Fibra», de la tabla real (los empates se juntan con «o»). null si menos de dos materiales traen la cifra. Pura. */
export function subeBajaCon(opciones: OpcionMaterialForma[], c: Coef): string | null {
  const con = opciones.filter((o) => typeof o[c] === 'number');
  if (con.length < 2) return null;
  const max = Math.max(...con.map((o) => o[c] as number));
  const min = Math.min(...con.map((o) => o[c] as number));
  if (max === min) return null;
  return `Sube con ${nombres(con.filter((o) => o[c] === max))}; baja con ${nombres(con.filter((o) => o[c] === min))}.`;
}

function queLaMueve(m: MaterialForma, c: Coef): string {
  const sb = subeBajaCon(m.opciones, c);
  return c === 'friccion'
    ? `Cuánto agarra al tocar otra superficie: con más fricción la cinta arrastra y nada resbala.${sb ? ` ${sb}` : ''} Al tocarse dos, cuenta el promedio.`
    : `Cuánta velocidad devuelve al chocar: 0 se queda, 1 rebota todo.${sb ? ` ${sb}` : ''} Al tocarse dos, cuenta el mayor.`;
}

function actualDe(m: MaterialForma): OpcionMaterialForma | undefined {
  return m.opciones.find((o) => o.id === m.actual);
}

/** Las dos tarjetas «Fricción» y «Rebote» (M1) o «—» con su motivo y la línea de aviso (M4). Pura. */
export function htmlCifrasContacto(m: MaterialForma): string {
  const o = actualDe(m);
  const nombre = o?.nombre ?? 'material';
  const tarjeta = (c: Coef, titulo: string) => {
    const v = o?.[c];
    const mueve = queLaMueve(m, c);
    if (typeof v !== 'number') {
      const motivo = `Sin dato: el ${nombre} aún no trae ${c === 'friccion' ? 'fricción' : 'rebote'}. Choca como antes de F12 (${c === 'friccion' ? 'con el agarre de siempre' : 'sin rebote'}).`;
      return `<div class="bl-cifra bl-cifra--contacto bl-cifra--sin" data-cifra="${c}" data-prueba="forma-${c}" title="${escapar(mueve)}"><span class="bl-cifra__nombre">${titulo}</span> <span class="bl-forma__valor">—</span><span class="bl-cifra__motivo">${escapar(motivo)}</span><small class="bl-cifra__mueve">${escapar(mueve)}</small></div>`;
    }
    return `<div class="bl-cifra bl-cifra--contacto" data-cifra="${c}" data-prueba="forma-${c}" title="${escapar(mueve)}"><span class="bl-cifra__nombre">${titulo}</span> <span class="bl-forma__valor">${coma(v)}</span> <span class="bl-cifra__unidad">de 0 a 1</span><small class="bl-cifra__mueve">${escapar(mueve)}</small></div>`;
  };
  const sinF = typeof o?.friccion !== 'number';
  const sinR = typeof o?.rebote !== 'number';
  const falta = sinF && sinR ? 'fricción ni rebote' : sinF ? 'fricción' : sinR ? 'rebote' : '';
  const aviso = falta
    ? `<p class="bl-forma__aviso-material" data-prueba="forma-material-sin"><strong>El ${escapar(nombre)} aún no trae ${falta}.</strong> Choca como antes. Elige otro material si quieres que agarre o rebote distinto.</p>`
    : '';
  return `<div class="bl-forma__cifras bl-forma__contacto">${tarjeta('friccion', 'Fricción')}${tarjeta('rebote', 'Rebote')}</div>${aviso}`;
}

/** «Con lo que toca» (M3, dentro de «Más»): la regla de D-107 con la superficie de referencia, sin fórmulas, y un botón a la lista de materiales. Pura. */
export function htmlConLoQueToca(m: MaterialForma): string {
  const s = m.contacto?.suelo;
  const o = actualDe(m);
  if (!s) return '';
  const f = typeof o?.friccion === 'number' ? o.friccion : null;
  const r = typeof o?.rebote === 'number' ? o.rebote : null;
  const reglaF = REGLA_FRICCION === 'promedio' ? 'el promedio de las dos' : 'según la regla del contacto';
  const reglaR = REGLA_REBOTE === 'maximo' ? 'el mayor de los dos' : 'según la regla del contacto';
  const agarra = f === null ? '— (este material aún no trae fricción)' : `<strong>${coma((f + s.friccion) / 2)}</strong> (${reglaF})`;
  const rebota = r === null ? '— (este material aún no trae rebote)' : `<strong>${coma(Math.max(r, s.rebote))}</strong> (${reglaR})`;
  return `<p class="bl-forma__toca" data-prueba="forma-con-lo-que-toca"><strong>Con lo que toca:</strong> sobre ${escapar(s.nombre)} (fricción ${coma(s.friccion)}, rebote ${coma(s.rebote)}) esta pieza agarra ${agarra} y rebota ${rebota}.</p>` +
    `<button type="button" class="bl-boton" data-material-abrir data-prueba="forma-comparar-materiales">Comparar materiales</button>`;
}

/** El botón «Material: Madera ▾» que abre la hoja (reemplaza al `<select>` con `?f12`). Pura. */
export function htmlBotonMaterial(m: MaterialForma): string {
  const o = actualDe(m);
  return `<div class="bl-campo-fila" data-prueba="forma-material-fila"><span class="bl-campo-fila__nombre">Material</span><button type="button" class="bl-boton bl-forma__material" data-material-abrir data-prueba="forma-material" aria-haspopup="listbox" aria-label="Material: ${escapar(o?.nombre ?? '—')}. Elegir otro" title="Abre la lista de materiales con su densidad, fricción y rebote">${escapar(o?.nombre ?? '—')} ▾</button></div>`;
}

/**
 * La hoja «Material · Bloque» (M2, M5): vista previa ▲▼ (masa, fricción, rebote), una fila por material y el pie «Cancelar · Usar X». `elegido` es la fila
 * marcada (todavía sin usar); `masaKg` da la masa antes → después (en la razón de las densidades; `volumenM3` queda por si la forma no trae masa). Pura.
 */
export function htmlHojaMaterial(m: MaterialForma, pieza: string, elegido: string, masaKg: number, volumenM3: number): string {
  const antes = actualDe(m);
  const ahora = m.opciones.find((o) => o.id === elegido) ?? antes;
  // La masa cambia en la razón de las densidades (la forma no cambia): así cuadra con la masa que da el taller, también con huecos o malla.
  const masaDespues = ahora?.densidadKgM3 && antes?.densidadKgM3 ? (masaKg * ahora.densidadKgM3) / antes.densidadKgM3 : null;
  void volumenM3;
  const num = (v: number | null | undefined) => (typeof v === 'number' ? v : null);
  const previa = `<div class="bl-mod__deltas" data-prueba="material-previa">
      <span class="bl-material__previa"><span>Masa</span>${htmlDelta(masaKg, ahora?.id === antes?.id ? masaKg : masaDespues, 1, 'kg', true, 'material-delta-masa')}</span>
      <span class="bl-material__previa"><span>Fricción</span>${htmlDelta(num(antes?.friccion), num(ahora?.friccion), 2, '', false, 'material-delta-friccion')}</span>
      <span class="bl-material__previa"><span>Rebote</span>${htmlDelta(num(antes?.rebote), num(ahora?.rebote), 2, '', null, 'material-delta-rebote')}</span>
    </div>`;
  const filas = m.opciones
    .map((o) => {
      const si = o.id === ahora?.id;
      const c = (v: number | null | undefined, n: string) => (typeof v === 'number' ? `${n} ${coma(v)}` : `${n} —`);
      return `<li role="option" id="bl-material-${escapar(o.id)}" class="bl-material${si ? ' bl-material--elegido' : ''}" aria-selected="${si}" data-material="${escapar(o.id)}" data-prueba="material-${escapar(o.id)}">
        <span class="bl-material__nombre">${escapar(o.nombre)}${o.id === antes?.id ? ' <small>(ahora)</small>' : ''}</span>
        <span class="bl-material__datos">${o.densidadKgM3 ? `${formatear(o.densidadKgM3, 0)} kg/m³` : '—'} · ${c(o.friccion, 'fricción')} · ${c(o.rebote, 'rebote')}</span></li>`;
    })
    .join('');
  const conSin = m.opciones.some((o) => typeof o.friccion !== 'number' || typeof o.rebote !== 'number');
  return `<div class="bl-hoja bl-hoja-material" data-herr="material" data-prueba="hoja-material">
    <div class="bl-forma__linea"><h3 class="bl-forma__titulo" data-campo="titulo">Material · ${escapar(pieza)}</h3></div>
    ${previa}
    <ul class="bl-material__lista" role="listbox" tabindex="0" aria-label="Materiales" aria-activedescendant="bl-material-${escapar(ahora?.id ?? '')}" data-prueba="material-lista">${filas}</ul>
    ${conSin ? '<small class="bl-forma__mueve">«—»: ese material aún no trae la cifra y choca como antes.</small>' : ''}
    <small class="bl-forma__mueve">↑ ↓ eligen · Intro usa · Esc vuelve a Forma. La masa cambia con la densidad del material.</small>
    <div class="bl-forma__botones">
      <button type="button" class="bl-boton" data-material-cancelar data-prueba="material-cancelar">Cancelar</button>
      <button type="button" class="bl-boton bl-boton--primario" data-material-usar="${escapar(ahora?.id ?? '')}" data-prueba="material-usar">Usar ${escapar(ahora?.nombre ?? '')}</button>
    </div>
  </div>`;
}

/** La fila siguiente (↓, +1) o anterior (↑, −1) de la lista, sin dar la vuelta. Pura. */
export function materialVecino(m: MaterialForma, elegido: string, paso: 1 | -1): string {
  const i = Math.max(0, m.opciones.findIndex((o) => o.id === elegido));
  return m.opciones[Math.min(m.opciones.length - 1, Math.max(0, i + paso))]?.id ?? elegido;
}
