// Nodo `estabilidad` (BL-MJ-7): el informe en texto que copia «Copiar informe». Puro: sin DOM, para probarlo en Node.
// No lleva datos personales: se quitan rutas locales, usuarios de carpetas, correos, la dirección del servidor y los nombres entre «».
import type { MensajeRegistro } from './registro';

/** Qué falló, ya en texto (de `window.onerror`, una promesa rechazada o la pérdida del dibujo 3D). */
export interface Fallo {
  tipo: 'error' | 'promesa' | 'webgl';
  mensaje: string;
  /** La pila de llamadas, si la hay. */
  pila?: string;
  /** Archivo:línea:columna donde saltó, si el navegador lo da. */
  donde?: string;
}

export interface DatosInforme {
  fallo: Fallo;
  version: string;
  /** `navigator.userAgent`. */
  navegador: string;
  /** Ancho × alto de la ventana en px y la densidad de pantalla, p. ej. «1280 × 800 @2». */
  pantalla?: string;
  /** La bandera de la dirección (`?f12`, `?ejemplo=…`), sin el servidor. */
  banderas?: string;
  mensajes: MensajeRegistro[];
  /** Si se pudo guardar el vehículo antes de mostrar la placa. */
  guardado?: string;
}

const RE_CORREO = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
// Una carpeta del repo: desde ahí la ruta sirve para el informe y no dice nada de quién juega.
const REPO = String.raw`(?=[\\/](?:src|node_modules|dist|assets|tests)[\\/])`;
// file:///C:/Users/x/... o file:///home/x/...: todo lo que hay antes de la carpeta del repo se va; sin ella, la ruta entera.
const RE_FILE = new RegExp(String.raw`file:\/\/\/?[^\s)'"]*?` + REPO, 'gi');
const RE_FILE_RESTO = /file:\/\/\/?[^\s)'"]+/gi;
// http(s)://servidor:puerto → <origen> (IP de la casa, nombre del equipo o del sitio).
const RE_ORIGEN = /\bhttps?:\/\/[^\s/)'"]+/gi;
// C:\Users\Nombre\proyectos\blocky\src\... → <ruta>\src\...; sin carpeta del repo, la ruta entera.
const RE_WIN = new RegExp(String.raw`\b[A-Za-z]:[\\/][^\s)'"]*?` + REPO, 'g');
const RE_WIN_RESTO = /\b[A-Za-z]:[\\/][^\s)'"]*/g;
// /home/nombre/..., /Users/nombre/..., /mnt/c/Users/nombre/... igual.
const RE_UNIX = new RegExp(String.raw`\/(?:home|Users|mnt\/[a-z]\/Users)\/[^\s)'"]*?` + REPO, 'g');
const RE_UNIX_RESTO = /\/(?:home|Users|mnt\/[a-z]\/Users)\/[^\s)'"]*/g;
// Nombres que eligió quien juega (de un plano, una pieza o un escenario) van entre «»: se quitan.
const RE_COMILLAS = /«[^»]*»/g;

/** Quita de un texto todo lo que pueda decir quién juega o dónde: rutas locales, usuario de la carpeta, correos, servidor y nombres entre «». */
export function limpiarTexto(texto: string): string {
  return texto
    .replace(RE_CORREO, '<correo>')
    .replace(RE_FILE, '<ruta>')
    .replace(RE_FILE_RESTO, '<ruta>')
    .replace(RE_ORIGEN, '<origen>')
    .replace(RE_WIN, '<ruta>')
    .replace(RE_WIN_RESTO, '<ruta>')
    .replace(RE_UNIX, '<ruta>')
    .replace(RE_UNIX_RESTO, '<ruta>')
    .replace(RE_COMILLAS, '«…»');
}

/** De la dirección de la página, solo las banderas (`?f12&ejemplo=carro`), limpias; sin el servidor ni la ruta. */
export function banderasDeDireccion(search: string): string {
  if (!search || search === '?') return '(ninguna)';
  return limpiarTexto(search.length > 200 ? search.slice(0, 199) + '…' : search);
}

function etiquetaTipo(t: Fallo['tipo']): string {
  return t === 'error' ? 'error sin atrapar' : t === 'promesa' ? 'promesa rechazada sin atrapar' : 'se perdió el dibujo 3D (WebGL)';
}

/** El informe para copiar, en texto plano. Todo lo que viene de fuera pasa por `limpiarTexto`. */
export function armarInforme(d: DatosInforme): string {
  const l: string[] = [];
  l.push('Blocky · informe de fallo');
  l.push(`Versión: ${limpiarTexto(d.version)}`);
  l.push(`Navegador: ${limpiarTexto(d.navegador)}`);
  if (d.pantalla) l.push(`Pantalla: ${d.pantalla}`);
  l.push(`Banderas: ${d.banderas ?? '(ninguna)'}`);
  if (d.guardado) l.push(`Vehículo: ${limpiarTexto(d.guardado)}`);
  l.push('');
  l.push(`Qué falló (${etiquetaTipo(d.fallo.tipo)}): ${limpiarTexto(d.fallo.mensaje)}`);
  if (d.fallo.donde) l.push(`Dónde: ${limpiarTexto(d.fallo.donde)}`);
  l.push('');
  l.push('Pila:');
  const pila = d.fallo.pila?.trim();
  l.push(pila ? limpiarTexto(pila).split('\n').slice(0, 30).map((x) => '  ' + x.trim()).join('\n') : '  (el navegador no dio la pila)');
  l.push('');
  l.push(`Últimos ${d.mensajes.length} mensajes del registro:`);
  if (!d.mensajes.length) l.push('  (ninguno)');
  for (const m of d.mensajes) l.push(`  [${(m.tMs / 1000).toFixed(1)} s · ${m.nivel}] ${limpiarTexto(m.texto)}`);
  return l.join('\n');
}
