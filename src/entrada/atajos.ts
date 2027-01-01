// Nodo `entrada-controles` · BL-MJ-5 (H5, H12 del inventario de F9): la hoja «?» de atajos, armada desde las tablas de teclas de verdad
// (`tablasDeTeclas`) y las descripciones del contrato (`DESCRIPCION_ACCIONES`). Nada se escribe a mano: una tecla nueva en una tabla sale sola en la hoja. Pura.
import {
  BOTONES,
  DESCRIPCION_ACCIONES,
  EJES,
  GRUPOS_ATAJO,
  TECLAS_ATAJOS,
  TECLAS_F16,
  TECLAS_F17,
  TECLAS_F18,
  TECLAS_F19,
  FRENTE_DE_BOTON_F19,
  TECLAS_F20,
  FRENTE_DE_BOTON_F20,
  FRENTE_DE_BOTON_F18,
  TECLAS_REPETICION,
  TITULO_GRUPO_ATAJO,
  type BotonEntrada,
  type EjeEntrada,
  type FrenteF16,
  type FrenteF17,
  type FrenteF19,
  type FrenteConTeclas,
  type BotonF18,
  type BotonF19,
  type BotonF20,
  type GrupoAtajo,
  type ModoAyuda,
} from '../contratos/entrada';
import { TECLAS_F10, TECLAS_F11, TECLAS_PINCEL_TECLADO, TECLAS_TALLER_F9, type BotonTallerF9 } from '../contratos/seleccion';
import { tablasDeTeclas, type Mapeo } from './entrada';

/** Una fila de la hoja: qué hace, con qué teclas (ya legibles: «Ctrl + Z», «↑») y, si hace falta, en qué contexto vale o con qué botón en pantalla se hace. */
export interface FilaAtajo {
  accion: BotonEntrada | EjeEntrada;
  /** En un eje: +1 o −1 (el sentido); en un botón, 0. */
  signo: 1 | -1 | 0;
  texto: string;
  teclas: string[];
  contexto?: string;
  /** La acción no tiene tecla: el botón en pantalla que la hace. */
  soloPantalla?: string;
  /** F16 a F20: la fila es de un frente que quizá aún no funciona; la hoja la muestra solo si el frente está listo (`hojaDeAtajos`). */
  requiere?: FrenteConTeclas;
}

export interface GrupoHojaAtajos {
  grupo: GrupoAtajo;
  titulo: string;
  filas: FilaAtajo[];
}

const NOMBRE_CODIGO: Record<string, string> = {
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  Space: 'Espacio',
  Enter: 'Intro',
  NumpadEnter: 'Intro (num.)',
  Delete: 'Supr',
  Backspace: '⌫',
  BracketLeft: '[',
  BracketRight: ']',
  Home: 'Inicio',
  Minus: '−',
  Equal: '+',
  NumpadSubtract: '− (num.)',
  NumpadAdd: '+ (num.)',
  Escape: 'Esc',
  Tab: 'Tab',
  ContextMenu: 'Menú',
  AltLeft: 'Alt',
  AltRight: 'Alt',
  Slash: '/',
  Comma: ',',
  Period: '.',
};
const NOMBRE_MODIFICADOR: Record<string, string> = { Ctrl: 'Ctrl', Shift: 'Mayús', Alt: 'Alt' };

/** Una tecla del formato de las tablas («KeyW», «Alt+Shift+ArrowUp», «Ctrl+KeyO», «Shift+Slash») como se lee en la hoja: «W», «Alt + Mayús + ↑», «Ctrl + O», «?». */
export function etiquetaTecla(clave: string): string {
  if (clave === 'Shift+Slash') return '?';
  const partes = clave.split('+');
  const codigo = partes.pop()!;
  let nombre = NOMBRE_CODIGO[codigo];
  if (!nombre) {
    if (codigo.startsWith('Key')) nombre = codigo.slice(3);
    else if (codigo.startsWith('Digit')) nombre = codigo.slice(5);
    else if (codigo.startsWith('Numpad')) nombre = `${codigo.slice(6)} (num.)`;
    else nombre = codigo;
  }
  return [...partes.map((m) => NOMBRE_MODIFICADOR[m] ?? m), nombre].join(' + ');
}

/** Junta las filas: misma acción, mismo sentido y mismo contexto → una fila con todas sus teclas (sin repetir «Alt» izquierda y derecha). */
class Juntador {
  private filas = new Map<string, FilaAtajo>();

  tecla(accion: BotonEntrada | EjeEntrada, signo: 1 | -1 | 0, clave: string, contexto?: string, requiere?: FrenteConTeclas): void {
    const d = DESCRIPCION_ACCIONES[accion];
    const texto = signo === -1 ? (d.menos ?? `${d.texto} (−)`) : d.texto;
    const id = `${accion}|${signo}|${contexto ?? ''}`;
    let f = this.filas.get(id);
    if (!f) this.filas.set(id, (f = { accion, signo, texto, teclas: [], ...(contexto ? { contexto } : {}), ...(requiere ? { requiere } : {}) }));
    const e = etiquetaTecla(clave);
    if (!f.teclas.includes(e)) f.teclas.push(e);
  }

  mapeo(codigo: string, m: Mapeo, contexto?: string): void {
    if ('eje' in m) this.tecla(m.eje, m.valor > 0 ? 1 : -1, codigo, contexto);
    else this.tecla(m.boton, 0, codigo, contexto);
  }

  pantalla(accion: BotonEntrada | EjeEntrada, boton: string): void {
    const id = `${accion}|pantalla`;
    if (!this.filas.has(id)) this.filas.set(id, { accion, signo: 0, texto: DESCRIPCION_ACCIONES[accion].texto, teclas: [], soloPantalla: boton });
  }

  todas(): FilaAtajo[] {
    return [...this.filas.values()];
  }
}

const SOLO_CON_SELECCION_F9 = (b: BotonTallerF9) => b !== 'subirNivel' && b !== 'rotarInverso';
const OBJETOS_MUNDO_F9: readonly BotonTallerF9[] = ['asaSiguiente', 'asaAnterior', 'rotarInverso', 'gizmoDerecha', 'gizmoIzquierda', 'gizmoArriba', 'gizmoAbajo'];
const SUBELEMENTOS = ['subelementoVertice', 'subelementoArista', 'subelementoCara'] as const;
const PINCEL = ['pincelRadioMenos', 'pincelRadioMas', 'pincelFuerzaMenos', 'pincelFuerzaMas', 'pincelToque', 'pincelInvertir'] as const;
const TECNICO = [
  'tecnicoCampoSiguiente',
  'tecnicoCampoAnterior',
  'tecnicoAplicar',
  'tecnicoSubir',
  'tecnicoBajar',
  'tecnicoSubir10',
  'tecnicoBajar10',
] as const;
const HERRAMIENTAS = new Set<BotonEntrada>(['herramientaModelar', 'herramientaConectar', 'herramientaAjustar']);

const CON_SELECCION = 'con algo elegido';
const SIN_SELECCION = 'sin nada elegido';
/** F16: en qué contexto vale cada tecla de `TECLAS_F16` y de qué frente es. */
const F16: Record<keyof typeof TECLAS_F16, { contexto: string; requiere: FrenteF16 }> = {
  encajeSiguiente: { contexto: 'con una pieza en la mano', requiere: 'encajar' },
  encajeAnterior: { contexto: 'con una pieza en la mano', requiere: 'encajar' },
  encajeGirar: { contexto: 'con una pieza en la mano, sobre un conector o la cuadrícula', requiere: 'encajar' },
  encajeGirarInverso: { contexto: 'con una pieza en la mano, sobre un conector o la cuadrícula', requiere: 'encajar' },
  encajeSuelto: { contexto: 'con una pieza en la mano', requiere: 'encajar' },
  dibujar: { contexto: CON_SELECCION, requiere: 'dibujar' },
  dibujarCaraSiguiente: { contexto: 'con Dibujar abierto', requiere: 'dibujar' },
  dibujarHondoMas: { contexto: 'con Dibujar abierto', requiere: 'dibujar' },
  dibujarHondoMenos: { contexto: 'con Dibujar abierto', requiere: 'dibujar' },
  dibujarInvertir: { contexto: 'con Dibujar abierto', requiere: 'dibujar' },
};
/** F17: lo mismo para `TECLAS_F17`. */
const F17: Record<keyof typeof TECLAS_F17, { contexto: string; requiere: FrenteF17 }> = {
  mesaAbrir: { contexto: 'con un conjunto elegido', requiere: 'mesa' },
  mesaSalir: { contexto: 'con la mesa abierta', requiere: 'mesa' },
  medidaMas: { contexto: 'con una pieza de medidas ajustables elegida', requiere: 'medidas' },
  medidaMenos: { contexto: 'con una pieza de medidas ajustables elegida', requiere: 'medidas' },
  medidaSiguiente: { contexto: 'con una pieza de medidas ajustables elegida', requiere: 'medidas' },
  guiaIr: { contexto: 'con la guía del motor a la vista', requiere: 'guia' },
  guiaCompletar: { contexto: 'con la guía del motor a la vista', requiere: 'guia' },
};
/** F18: en qué contexto vale cada tecla de `TECLAS_F18`; su frente sale de `FRENTE_DE_BOTON_F18`. «Abrir los kits» y «Buscar una pieza» valen siempre. */
const CONTEXTO_F18: Record<BotonF18, string | undefined> = {
  kitAbrir: undefined,
  kitTomar: 'con un kit abierto',
  kitCompletar: 'con un kit abierto',
  kitSiguiente: 'con un kit abierto',
  kitAnterior: 'con un kit abierto',
  separar: CON_SELECCION,
  paletaBuscar: undefined,
  etapaSiguiente: 'con las instrucciones abiertas y una pieza elegida',
  etapaAnterior: 'con las instrucciones abiertas y una pieza elegida',
};
/** F19: en qué contexto vale cada tecla de `TECLAS_F19`; su frente sale de `FRENTE_DE_BOTON_F19`. */
const CONTEXTO_F19: Record<FrenteF19, string> = { marchas: 'con una caja de marchas', camino: 'si a la transmisión le falta una pieza', caja: 'con una caja armada en la mesa' };
/** F20 y F22: en qué contexto vale cada tecla de `TECLAS_F20`; su frente sale de `FRENTE_DE_BOTON_F20`. Sin contexto, vale siempre en el taller. */
const CONTEXTO_F20: Partial<Record<BotonF20, string>> = {
  verModo: CON_SELECCION,
  verSoloEsto: CON_SELECCION,
  verMostrarTodo: 'con alguna pieza sin mostrar',
  verVoltearCorte: 'con el corte puesto',
  relacionar: CON_SELECCION,
  mecanismoMas: 'con una pieza móvil elegida',
  mecanismoMenos: 'con una pieza móvil elegida',
};
const FLECHAS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

/** Las teclas de F19 de la prueba (`marchas`) o las del taller. */
function ponerF19(j: Juntador, enPrueba: boolean): void {
  for (const [b, teclas] of Object.entries(TECLAS_F19) as [BotonF19, readonly string[]][]) {
    const frente = FRENTE_DE_BOTON_F19[b];
    if ((frente === 'marchas') === enPrueba) for (const c of teclas) j.tecla(b, 0, c, CONTEXTO_F19[frente], frente);
  }
}

/** Las filas de la hoja «?» en un modo, también las de un frente de F16 a F20 que aún no funciona (`requiere`), leídas de las tablas de teclas de `src/entrada/entrada.ts` y de los contratos (F9, F10, F11, BL-MJ-5). */
export function atajosDelModo(modo: ModoAyuda): FilaAtajo[] {
  const t = tablasDeTeclas();
  const j = new Juntador();
  if (modo === 'repeticion') {
    for (const [c, m] of Object.entries(t.repeticion)) j.mapeo(c, m);
  } else if (modo === 'prueba') {
    for (const [c, m] of Object.entries(t.manejo)) j.mapeo(c, m, 'boton' in m && m.boton === 'nitroso' ? 'con un motor tuyo que lo lleve; mantén la tecla' : undefined);
    for (const c of TECLAS_REPETICION.repeticion) j.tecla('repeticion', 0, c);
    for (const c of TECLAS_REPETICION.seguirPrueba) j.tecla('seguirPrueba', 0, c, 'en pausa, al volver de la repetición');
    ponerF19(j, true);
  } else if (modo === 'via' || modo === 'mundo') {
    for (const [c, m] of Object.entries(t.via)) j.mapeo(c, m, modo === 'mundo' && FLECHAS.has(c) ? SIN_SELECCION : undefined);
    j.tecla('deshacer', 0, 'Ctrl+KeyZ');
    j.tecla('rehacer', 0, 'Ctrl+KeyY');
    // BL-VR-18: Ctrl + Mayús + Z también rehace en la Vía y en el Mundo (la misma rama de teclas del taller).
    j.tecla('rehacer', 0, 'Ctrl+Shift+KeyZ');
    if (modo === 'mundo') {
      for (const b of OBJETOS_MUNDO_F9) {
        for (const c of TECLAS_TALLER_F9[b]) j.tecla(b, 0, c, b.startsWith('gizmo') ? 'con un objeto elegido' : undefined);
      }
    }
  } else {
    for (const [c, m] of Object.entries(t.taller)) {
      const contexto = FLECHAS.has(c) ? SIN_SELECCION : 'boton' in m && HERRAMIENTAS.has(m.boton) ? CON_SELECCION : undefined;
      j.mapeo(c, m, contexto);
    }
    for (const [c, b] of Object.entries(t.tallerCtrl)) j.tecla(b, 0, `Ctrl+${c}`);
    j.tecla('deshacer', 0, 'Ctrl+KeyZ');
    j.tecla('rehacer', 0, 'Ctrl+KeyY');
    j.tecla('rehacer', 0, 'Ctrl+Shift+KeyZ');
    for (const c of TECLAS_REPETICION.repeticion) j.tecla('repeticion', 0, c);
    for (const c of TECLAS_F10.duplicarVolteado) j.tecla('duplicarVolteado', 0, c);
    for (const c of TECLAS_F10.menuVacio) j.tecla('menuVacio', 0, c);
    for (const [b, teclas] of Object.entries(TECLAS_TALLER_F9) as [BotonTallerF9, readonly string[]][]) {
      for (const c of teclas) j.tecla(b, 0, c, SOLO_CON_SELECCION_F9(b) ? CON_SELECCION : undefined);
    }
    for (const b of SUBELEMENTOS) for (const c of TECLAS_F11[b]) j.tecla(b, 0, c, 'con Modelar · Malla abierta');
    for (const b of PINCEL) for (const c of TECLAS_F11[b]) j.tecla(b, 0, c, 'con el Pincel abierto');
    // BL-T11-ASAS: las flechas llevan el cursor del pincel por la pieza; con Extruir o Hueco llevan la cara (asa N) y con Bisel lo ensanchan (asa B).
    for (const b of ['gizmoDerecha', 'gizmoIzquierda', 'gizmoArriba', 'gizmoAbajo'] as const) {
      for (const c of TECLAS_PINCEL_TECLADO[b]) j.tecla(b, 0, c, 'con el Pincel abierto: llevan el pincel por la pieza');
    }
    for (const b of ['gizmoArriba', 'gizmoAbajo'] as const) for (const c of TECLAS_TALLER_F9[b]) j.tecla(b, 0, c, 'con Extruir o Hueco: llevan la cara 10 mm (asa N)');
    for (const b of ['gizmoDerecha', 'gizmoIzquierda'] as const) for (const c of TECLAS_TALLER_F9[b]) j.tecla(b, 0, c, 'con Bisel: ensanchan o angostan 10 mm (asa B)');
    for (const b of TECNICO) for (const c of TECLAS_F10[b]) j.tecla(b, 0, c, 'con un campo del modo técnico en foco');
    for (const [b, d] of Object.entries(F16) as [keyof typeof F16, (typeof F16)[keyof typeof F16]][]) {
      for (const c of TECLAS_F16[b]) j.tecla(b, 0, c, d.contexto, d.requiere);
    }
    for (const [b, d] of Object.entries(F17) as [keyof typeof F17, (typeof F17)[keyof typeof F17]][]) {
      for (const c of TECLAS_F17[b]) j.tecla(b, 0, c, d.contexto, d.requiere);
    }
    ponerF19(j, false);
    for (const [b, teclas] of Object.entries(TECLAS_F18) as [BotonF18, readonly string[]][]) {
      for (const c of teclas) j.tecla(b, 0, c, CONTEXTO_F18[b], FRENTE_DE_BOTON_F18[b]);
    }
    for (const [b, teclas] of Object.entries(TECLAS_F20) as [BotonF20, readonly string[]][]) {
      for (const c of teclas) j.tecla(b, 0, c, CONTEXTO_F20[b], FRENTE_DE_BOTON_F20[b]);
    }
  }
  // Esc, «?» y el silencio valen en todos los modos.
  for (const c of TECLAS_TALLER_F9.subirNivel) j.tecla('subirNivel', 0, c, modo === 'repeticion' ? 'cierra la repetición' : undefined);
  for (const c of TECLAS_ATAJOS.ayudaTeclas) j.tecla('ayudaTeclas', 0, c);
  for (const c of TECLAS_ATAJOS.silencio) j.tecla('silencio', 0, c);
  // Las acciones sin tecla, con el botón en pantalla que las hace.
  for (const a of [...EJES, ...BOTONES]) {
    const p = DESCRIPCION_ACCIONES[a].soloPantalla;
    if (p && p.modos.includes(modo)) j.pantalla(a, p.boton);
  }
  return j.todas();
}

/** La hoja «?» de un modo, agrupada en el orden de `GRUPOS_ATAJO` (los grupos vacíos no salen). `listos`: los frentes de F16 a F20 que ya funcionan; las filas de los demás no salen. */
export function hojaDeAtajos(modo: ModoAyuda, listos: ReadonlySet<FrenteConTeclas> = new Set()): GrupoHojaAtajos[] {
  const filas = atajosDelModo(modo).filter((f) => !f.requiere || listos.has(f.requiere));
  return GRUPOS_ATAJO.map((g) => ({ grupo: g, titulo: TITULO_GRUPO_ATAJO[g], filas: filas.filter((f) => DESCRIPCION_ACCIONES[f.accion].grupo === g) })).filter(
    (g) => g.filas.length > 0,
  );
}

export const TITULO_MODO_AYUDA: Record<ModoAyuda, string> = { taller: 'Taller', prueba: 'Prueba', via: 'Vía', mundo: 'Mundo · Objetos', repeticion: 'Repetición' };
