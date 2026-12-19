// Nodo `modo-tecnico` (D-91, F10 · BL-T10-TECNICO): la lógica del modo técnico, para quien quiere más detalle. Lee la posición y el tamaño de lo elegido en mm
// y su giro en décimas de grado (`ValoresTecnicos` de `src/contratos/seleccion.ts`), y aplica los números escritos con las mismas operaciones del gizmo
// (`moverGrupo`, el giro sobre el punto de unión de `girarPieza`, el de un grupo sobre su centro de `girarGrupo`, el estirón de `estirarPieza` y `escalarGrupo`),
// todo junto como UN solo paso de deshacer. Lo que sale de rango no se aplica: dice por qué y qué valor se queda (`ModoTecnico.md` T5).
// Sin DOM ni escena: se prueba en Node. La hoja (`src/ui/modo-tecnico.ts`) lo usa; el cierre lo engancha en `src/main.ts`.
import { Quaternion, Vector3 } from 'three';
import type { Uid, Vec3 } from '../contratos/comunes';
import type { Seleccion, ValoresTecnicos } from '../contratos/seleccion';
import {
  acotarValoresTecnicos,
  ESCALA_TECNICO_MAX_PCT,
  ESCALA_TECNICO_MIN_PCT,
  esEstirable,
  grafoATecnico,
  leerNumeroTecnico,
  normalizarGiroDecimas,
  piezasDe,
  POSICION_TECNICO_MAX_MM,
  seleccionValida,
  TAMANO_TECNICO_MAX_MM,
  TAMANO_TECNICO_MIN_MM,
} from '../contratos/seleccion';
import type { GrafoVehiculo, PiezaColocada } from '../contratos/vehiculo';
import { nombrePieza } from '../contratos/vehiculo';
import { medidasForma, parametrosEfectivos, rangosDe, recortarParametros, sonDeFabrica } from '../catalogo/parametricas/forma';
import type { BuscarDef } from '../vehiculo/geometria';
import { cuaternionDe, gradosDe, normalizarGrados, puntosEnVehiculo, v3 } from '../vehiculo/geometria';
import type { ModeloVehiculo } from '../vehiculo/modelo';
import { estaSoldada, miembrosDe } from '../vehiculo/soldadura';
import { chocaConAlguna } from './candidata';
import { reemplazarYAcomodar } from './forma';
import { centroDe, escalarGrupo, grupoDe, moverGrupo } from './grupo';
import type { ResultadoAccion } from './seleccion';
import { conMedida } from '../historial/nombres';

/** Lo que muestra la hoja técnica: una pieza, lo unido o varias (`.bl-tecnico[data-tipo]`). */
export type TipoTecnico = 'pieza' | 'grupo' | 'varias';
export type EjeTecnico = 'x' | 'y' | 'z';
export const EJES_TECNICO: readonly EjeTecnico[] = ['x', 'y', 'z'];
const INDICE: Record<EjeTecnico, 0 | 1 | 2> = { x: 0, y: 1, z: 2 };
const LETRA: Record<EjeTecnico, string> = { x: 'X', y: 'Y', z: 'Z' };

/** Un campo de la hoja: posición, giro y tamaño por eje, y la escala de lo unido o varias. */
export type CampoTecnico = 'posicionX' | 'posicionY' | 'posicionZ' | 'giroX' | 'giroY' | 'giroZ' | 'tamanoX' | 'tamanoY' | 'tamanoZ' | 'escala';
export const CAMPOS_PIEZA: readonly CampoTecnico[] = ['posicionX', 'posicionY', 'posicionZ', 'giroX', 'giroY', 'giroZ', 'tamanoX', 'tamanoY', 'tamanoZ'];
export const CAMPOS_GRUPO: readonly CampoTecnico[] = ['posicionX', 'posicionY', 'posicionZ', 'giroX', 'giroY', 'giroZ', 'escala'];

/** De qué fila y eje es un campo. */
export function partesCampo(c: CampoTecnico): { fila: 'posicion' | 'giro' | 'tamano' | 'escala'; eje: EjeTecnico | null } {
  if (c === 'escala') return { fila: 'escala', eje: null };
  const fila = c.startsWith('posicion') ? 'posicion' : c.startsWith('giro') ? 'giro' : 'tamano';
  return { fila, eje: c.slice(-1).toLowerCase() as EjeTecnico };
}

/** La unidad de un campo, como se escribe en pantalla. */
export function unidadCampo(c: CampoTecnico): string {
  const f = partesCampo(c).fila;
  return f === 'giro' ? '°' : f === 'escala' ? '%' : 'mm';
}

/** Lo que el modo técnico lee de lo elegido. */
export interface LecturaTecnica {
  tipo: TipoTecnico;
  /** «Bloque», «Rueda», «Lo unido · 5 piezas», «3 piezas». */
  nombre: string;
  /** Lo que se edita: posición (centro de la pieza, o de la caja de lo unido o varias) en mm, giro en décimas, tamaño en mm (pieza estirable), escala 100 % (lo unido o varias). */
  valores: ValoresTecnicos;
  /** Pieza estirable: el tamaño mínimo y máximo de cada eje propio de la pieza, en mm. */
  rangoTamanoMm?: [Vec3, Vec3];
  /** Pieza que no se estira (rueda, motor, mecanismo, soldada o esculpida): por qué no sale la fila Tamaño (T6). */
  sinTamano?: string;
  /** Las piezas que se mueven juntas (con sus soldadas). */
  piezas: Uid[];
}

const redondear = (x: number, d = 1e4) => Math.round(x * d) / d;

/** Un entero en mm o en décimas con el separador de miles de la hoja (espacio fino) y el signo menos tipográfico: «−1 250», «7,5». Pura. */
export function textoNumero(n: number, decimales = 0): string {
  const neg = n < 0;
  const a = Math.abs(n);
  const [ent, dec] = a.toFixed(decimales).split('.');
  const miles = ent!.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${neg && a.toFixed(decimales) !== (0).toFixed(decimales) ? '−' : ''}${miles}${dec ? ',' + dec : ''}`;
}

/** El valor de un campo en la unidad que se escribe: mm y % enteros, giro en grados con una décima. */
export function valorDeCampo(v: ValoresTecnicos, c: CampoTecnico): number | null {
  const { fila, eje } = partesCampo(c);
  if (fila === 'escala') return v.escalaPct ?? null;
  const i = INDICE[eje!];
  if (fila === 'posicion') return v.posicionMm[i]!;
  if (fila === 'giro') return v.giroDecimas[i]! / 10;
  return v.tamanoMm ? v.tamanoMm[i]! : null;
}

/** El texto que muestra un campo en reposo (sin unidad, va al lado): «−250», «15,0», «100». */
export function textoDeCampo(v: ValoresTecnicos, c: CampoTecnico): string {
  const n = valorDeCampo(v, c);
  if (n === null) return '';
  return textoNumero(n, partesCampo(c).fila === 'giro' ? 1 : 0);
}

/** Los valores con un campo cambiado (`valor` en la unidad del campo: mm, grados, %). No acota. Pura. */
export function conCampo(v: ValoresTecnicos, c: CampoTecnico, valor: number): ValoresTecnicos {
  const r: ValoresTecnicos = structuredClone(v);
  const { fila, eje } = partesCampo(c);
  if (fila === 'escala') r.escalaPct = Math.round(valor);
  else if (fila === 'posicion') r.posicionMm[INDICE[eje!]] = Math.round(valor);
  else if (fila === 'giro') r.giroDecimas[INDICE[eje!]] = Math.round(valor * 10);
  else if (r.tamanoMm) r.tamanoMm[INDICE[eje!]] = Math.round(valor);
  return r;
}

/**
 * Lee lo que se escribió en un campo: coma o punto decimal, espacios de miles y el signo − tipográfico. Posición, tamaño y escala a entero; el giro a una
 * décima de grado. null si no es un número (no cambia nada). Pura.
 */
export function leerCampo(c: CampoTecnico, escrito: string): number | null {
  const limpio = escrito.replace(/[\s  ]/g, '').replace(/−/g, '-');
  if (limpio === '' || limpio === '-' || limpio === ',' || limpio === '.') return null;
  if (partesCampo(c).fila === 'giro') {
    const d = leerNumeroTecnico(Number(limpio.replace(',', '.')) * 10);
    return d === null || !Number.isFinite(Number(limpio.replace(',', '.'))) ? null : d / 10;
  }
  return leerNumeroTecnico(limpio);
}

/** Lo que pasa con un valor escrito: vale (quizás llevado a su forma corta, como 370° → 10°) o no se aplica y dice por qué, con el valor que se queda. */
export type ComprobacionCampo = { ok: true; valor: number; aviso?: string } | { ok: false; texto: string };

/** Comprueba un valor escrito contra el acotado del contrato (`acotarValoresTecnicos`) y los rangos de la pieza. Pura. */
export function comprobarCampo(l: LecturaTecnica, c: CampoTecnico, valor: number): ComprobacionCampo {
  const { fila, eje } = partesCampo(c);
  const E = eje ? LETRA[eje] : '';
  const antes = valorDeCampo(l.valores, c);
  const queda = antes === null ? '' : ` Se queda ${textoNumero(antes, fila === 'giro' ? 1 : 0)} ${unidadCampo(c)}.`;
  if (fila === 'posicion') {
    const { cambiados } = acotarValoresTecnicos(conCampo(l.valores, c, valor));
    if (cambiados.includes('posicionMm')) return { ok: false, texto: `${E}: ${textoNumero(valor)} mm está fuera del taller. El máximo es ±${textoNumero(POSICION_TECNICO_MAX_MM)} mm desde el centro.${queda}` };
    return { ok: true, valor: Math.round(valor) };
  }
  if (fila === 'giro') {
    const d = normalizarGiroDecimas(Math.round(valor * 10));
    const corto = d / 10;
    if (Math.abs(corto - valor) > 1e-9) return { ok: true, valor: corto, aviso: `Giro ${E}: ${textoNumero(valor, 1)}° es lo mismo que ${textoNumero(corto, 1)}° (de −180,0 a 180,0°).` };
    return { ok: true, valor: corto };
  }
  if (fila === 'escala') {
    const { cambiados } = acotarValoresTecnicos({ ...l.valores, escalaPct: valor });
    if (cambiados.includes('escalaPct')) return { ok: false, texto: `Escala: ${textoNumero(valor)} % no se puede. Va de ${ESCALA_TECNICO_MIN_PCT} a ${ESCALA_TECNICO_MAX_PCT} % (×½ a ×2).${queda}` };
    return { ok: true, valor: Math.round(valor) };
  }
  if (!l.valores.tamanoMm || !l.rangoTamanoMm) return { ok: false, texto: l.sinTamano ?? 'Lo elegido no cambia de tamaño aquí.' };
  const i = INDICE[eje!];
  const min = l.rangoTamanoMm[0][i]!;
  const max = l.rangoTamanoMm[1][i]!;
  const { cambiados } = acotarValoresTecnicos(conCampo(l.valores, c, valor), { tamanoMm: [min, max] });
  if (cambiados.includes('tamanoMm')) return { ok: false, texto: `Tamaño ${E}: ${textoNumero(valor)} mm no cabe. Esta pieza va de ${textoNumero(min)} a ${textoNumero(max)} mm.${queda}` };
  return { ok: true, valor: Math.round(valor) };
}

/** La placa del gizmo mientras se escribe: «Z: 1 000 → 1 250 mm», «Giro Y: 15,0 → 22,5°», «Tamaño X: 500 → 750 mm», «Escala: 100 → 150 %». Pura. */
export function placaCambio(c: CampoTecnico, antes: number, despues: number): string {
  const { fila, eje } = partesCampo(c);
  const E = eje ? LETRA[eje] : '';
  const d = fila === 'giro' ? 1 : 0;
  const u = unidadCampo(c);
  const pre = fila === 'posicion' ? `${E}` : fila === 'giro' ? `Giro ${E}` : fila === 'tamano' ? `Tamaño ${E}` : 'Escala';
  return `${pre}: ${textoNumero(antes, d)} → ${textoNumero(despues, d)}${u === '°' ? '°' : ` ${u}`}`;
}

/**
 * BL-VR-18: el nombre de un campo cambiado para el historial, con su medida: «Mover X 100 mm» (lo que se movió, con signo), «Girar Y 15°»,
 * «Tamaño Z 750 mm», «Escala 150 %». Pura.
 */
export function nombreCampoPaso(c: CampoTecnico, antes: number, despues: number): string {
  const { fila, eje } = partesCampo(c);
  const E = eje ? LETRA[eje] : '';
  if (fila === 'posicion') return conMedida(`Mover ${E}`, despues - antes, 'mm');
  if (fila === 'giro') return conMedida(`Girar ${E}`, Math.round((despues - antes) * 10) / 10, '°').replace(/ °$/, '°');
  if (fila === 'tamano') return conMedida(`Tamaño ${E}`, despues, 'mm');
  return conMedida('Escala', despues, '%');
}

/** BL-VR-18: el nombre del paso del modo técnico: los campos cambiados, unidos con « · » (el historial lo recorta a 48 caracteres). Pura. */
export function nombrePasoTecnico(partes: readonly string[]): string {
  return partes.length ? partes.join(' · ') : 'Modo técnico';
}

/** La pieza de referencia del giro de un conjunto: el ancla de lo unido, la primera de varias. */
function referenciaGiro(s: Seleccion, piezas: Uid[]): Uid | null {
  if (s.tipo === 'grupo') return s.ancla;
  return piezas[0] ?? null;
}

/**
 * Lee lo elegido (null con nada o un punto: un punto se mueve con el gizmo, F11). Pieza: posición de su centro, su giro y, si se estira (G1), las medidas de
 * su caja en sus ejes propios. Lo unido o varias: el centro de su caja, el giro de su pieza de referencia (el ancla de lo unido o la primera de varias; girar
 * el conjunto la gira con él) y la escala 100 % (cada cambio de escala es relativo). Pura.
 */
export function leerTecnico(grafo: GrafoVehiculo, def: BuscarDef, seleccion: Seleccion): LecturaTecnica | null {
  const s = seleccionValida(seleccion, grafo);
  if (s.tipo === 'nada' || s.tipo === 'punto') return null;
  if (s.tipo === 'pieza') {
    const p = grafo.piezas.find((x) => x.uid === s.pieza);
    const d = p && def(p.tipo);
    if (!p || !d) return null;
    const l: LecturaTecnica = { tipo: 'pieza', nombre: nombrePieza(grafo, p.uid, def), valores: grafoATecnico({ posicion: p.posicion, rotacion: p.rotacion }), piezas: grupoDe(grafo, [p.uid]) };
    const rangos = rangosDe(d);
    if (!esEstirable(d) || !rangos) l.sinTamano = `${d.nombre} no se estira: solo las piezas de estructura con forma ajustable.`;
    else if (estaSoldada(grafo, p.uid)) l.sinTamano = 'Está soldada: sepárala para cambiar su tamaño.';
    else if (p.esculpido) l.sinTamano = 'Está esculpida: cambia su forma en Modelar · Puntos.';
    else {
      const par = parametrosEfectivos(d, p.parametros);
      const medidas = medidasForma(d, par);
      const base = medidas.map((m, i) => m / par.escala[i]!);
      const mm = (x: number) => Math.round(x * 1000);
      l.valores.tamanoMm = medidas.map(mm) as Vec3;
      l.rangoTamanoMm = [
        base.map((b) => Math.max(TAMANO_TECNICO_MIN_MM, Math.ceil(b * rangos.escala[0] * 1000 - 1e-6))) as Vec3,
        base.map((b) => Math.min(TAMANO_TECNICO_MAX_MM, Math.floor(b * rangos.escala[1] * 1000 + 1e-6))) as Vec3,
      ];
    }
    return l;
  }
  const piezas = grupoDe(grafo, piezasDe(s));
  if (!piezas.length) return null;
  const c = centroDe(grafo, def, piezas);
  const ref = referenciaGiro(s, piezas);
  const pr = grafo.piezas.find((x) => x.uid === ref);
  const valores = grafoATecnico({ posicion: [c.x, c.y, c.z], rotacion: pr?.rotacion ?? [0, 0, 0] });
  valores.escalaPct = 100;
  const nombre = s.tipo === 'grupo' ? `Lo unido · ${piezas.length} piezas` : `${piezas.length} piezas`;
  return { tipo: s.tipo, nombre, valores, piezas };
}

/** Lo que pide aplicar el modo técnico, calculado sobre una copia del grafo. */
export interface ResultadoTecnico {
  ok: boolean;
  grafo: GrafoVehiculo;
  /** Por qué no se aplica, en una frase. */
  motivo?: string;
  /** Qué cambió, para la placa al aplicar: «X: 625 → 812 mm». */
  cambios: string[];
  avisos: string[];
  piezas: Uid[];
  /** BL-VR-18: el nombre del paso en el historial, con su medida («Mover X 100 mm», «Girar Y 15°», «Tamaño Z 750 mm»). Solo si algo cambió. */
  nombre?: string;
}

/**
 * Gira una pieza (con sus soldadas) a la rotación `destino` (grados, Euler XYZ), como el anillo del gizmo (`girarPieza`): sobre su punto de unión con el
 * resto si tiene uno, si no sobre su centro; con dos o más uniones hacia afuera no gira (las rompería). Exacta a la décima de grado. Pura.
 */
export function girarPiezaA(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid, destino: Vec3): ResultadoTecnico {
  const falla = (motivo: string): ResultadoTecnico => ({ ok: false, grafo, motivo, cambios: [], avisos: [], piezas: [uid] });
  const elegida = grafo.piezas.find((p) => p.uid === uid);
  if (!elegida) return falla('Esa pieza ya no está.');
  const miembros = new Set(miembrosDe(grafo, uid));
  const externas = grafo.uniones.filter((u) => miembros.has(u.a.pieza) !== miembros.has(u.b.pieza));
  if (externas.length > 1) return falla(`Tiene ${externas.length} uniones con otras piezas y girarla las rompería: gira la pieza que cuelga del extremo, o elige lo unido.`);
  const pivote = new Vector3();
  if (externas.length === 1) {
    const u = externas[0]!;
    const mio = miembros.has(u.a.pieza) ? u.a : u.b;
    const p = grafo.piezas.find((x) => x.uid === mio.pieza)!;
    const d = def(p.tipo);
    const pt = d && puntosEnVehiculo(d, p).find((x) => x.id === mio.punto);
    // Un extremo en un punto libre (D-90) gira sobre su ancla.
    if (pt) pivote.copy(pt.posicion);
    else if (u.ancla) pivote.set(...u.ancla);
    else return falla('No encuentro el punto de unión.');
  } else {
    for (const m of miembros) pivote.add(new Vector3(...grafo.piezas.find((x) => x.uid === m)!.posicion));
    pivote.divideScalar(miembros.size);
  }
  const nueva = destino.map((x) => normalizarGrados(redondear(x, 10))) as Vec3;
  const delta = cuaternionDe(nueva).multiply(cuaternionDe(elegida.rotacion).invert());
  const g = structuredClone(grafo);
  for (const p of g.piezas) {
    if (!miembros.has(p.uid)) continue;
    p.posicion = v3(new Vector3(...p.posicion).sub(pivote).applyQuaternion(delta).add(pivote)).map((x) => redondear(x)) as Vec3;
    p.rotacion = p.uid === uid ? nueva : (gradosDe(delta.clone().multiply(cuaternionDe(p.rotacion)), 0.001).map((x) => normalizarGrados(redondear(x, 1000))) as Vec3);
    p.enGrilla = false;
  }
  for (const p of g.piezas) if (miembros.has(p.uid) && chocaConAlguna(g, def, p, miembros)) return { ...falla('Al girar choca con otra pieza.'), grafo: g };
  return { ok: true, grafo: g, cambios: [], avisos: [], piezas: [...miembros] };
}

/**
 * Gira un conjunto alrededor del centro de su caja de modo que su pieza de referencia quede en `destino` (como el anillo del gizmo con lo unido,
 * `girarGrupo`, pero con cualquier eje): las uniones hacia afuera se rehacen por contacto, como al moverlo. Pura.
 */
export function girarConjuntoA(grafo: GrafoVehiculo, def: BuscarDef, uids: readonly Uid[], ref: Uid, destino: Vec3): ResultadoTecnico {
  const grupo = new Set(grupoDe(grafo, uids));
  const pr = grafo.piezas.find((p) => p.uid === ref);
  if (!grupo.size || !pr) return { ok: false, grafo, motivo: 'Elige una o más piezas.', cambios: [], avisos: [], piezas: [] };
  const pivote = centroDe(grafo, def, grupo);
  const nueva = destino.map((x) => normalizarGrados(redondear(x, 10))) as Vec3;
  const q: Quaternion = cuaternionDe(nueva).multiply(cuaternionDe(pr.rotacion).invert());
  const g = structuredClone(grafo);
  for (const p of g.piezas) {
    if (!grupo.has(p.uid)) continue;
    p.posicion = v3(new Vector3(...p.posicion).sub(pivote).applyQuaternion(q).add(pivote)).map((x) => redondear(x)) as Vec3;
    p.rotacion = p.uid === ref ? nueva : (gradosDe(q.clone().multiply(cuaternionDe(p.rotacion)), 0.001).map((x) => normalizarGrados(redondear(x, 1000))) as Vec3);
    p.enGrilla = false;
  }
  for (const u of g.uniones) if (u.ancla && grupo.has(u.a.pieza) && grupo.has(u.b.pieza)) u.ancla = v3(new Vector3(...u.ancla).sub(pivote).applyQuaternion(q).add(pivote)).map((x) => redondear(x)) as Vec3;
  // Cerrar como un movimiento: rehace las uniones de contacto hacia afuera y comprueba choques (`moverGrupo` con delta 0).
  const r = moverGrupo(g, def, [...grupo], [0, 0, 0]);
  if (!r.ok) return { ok: false, grafo: r.grafo, motivo: 'Al girar choca con otra pieza.', cambios: [], avisos: [], piezas: [...grupo] };
  return { ok: true, grafo: r.grafo, cambios: [], avisos: r.avisos, piezas: [...grupo] };
}

/** Cambia el tamaño de una pieza estirable a `tamanoMm` (en sus ejes propios) con el centro quieto, como Modelar · Forma; las que cuelgan se acomodan. Pura. */
export function tamanoPiezaA(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid, tamanoMm: Vec3): ResultadoTecnico {
  const falla = (motivo: string): ResultadoTecnico => ({ ok: false, grafo, motivo, cambios: [], avisos: [], piezas: [uid] });
  const p = grafo.piezas.find((x) => x.uid === uid);
  const d = p && def(p.tipo);
  if (!p || !d) return falla('Esa pieza ya no está en el catálogo.');
  if (!esEstirable(d)) return falla(`${d.nombre} no se estira: solo las piezas de estructura con forma ajustable.`);
  if (estaSoldada(grafo, uid)) return falla('Está soldada: sepárala para cambiar su tamaño.');
  if (p.esculpido) return falla('Está esculpida: cambia su forma en Modelar · Puntos.');
  const par = parametrosEfectivos(d, p.parametros);
  const medidas = medidasForma(d, par);
  const escala = medidas.map((m, i) => (tamanoMm[i]! / 1000) * (par.escala[i]! / m)) as Vec3;
  const r = recortarParametros(d, { escala: escala.map((x) => redondear(x, 1e6)) as Vec3 }, p.parametros);
  if (r.recortes.length) return falla(`Ese tamaño pasa el ${r.recortes[0]!.limite === 'minimo' ? 'mínimo' : 'máximo'} de la pieza.`);
  const nueva: PiezaColocada = structuredClone(p);
  if (sonDeFabrica(d, r.parametros)) delete nueva.parametros;
  else nueva.parametros = r.parametros;
  nueva.enGrilla = false;
  const a = reemplazarYAcomodar(grafo, def, p, nueva);
  if (!a.ok) return { ...falla(a.motivo ? a.motivo.charAt(0).toUpperCase() + a.motivo.slice(1) + '.' : 'Choca con otra pieza.'), grafo: a.grafo };
  return { ok: true, grafo: a.grafo, cambios: [], avisos: a.estiradas ? [`${a.estiradas} unión(es) quedan separadas.`] : [], piezas: [uid, ...a.desplazadas] };
}

const igual = (a: readonly number[] | undefined, b: readonly number[] | undefined) => !!a && !!b && a.length === b.length && a.every((x, i) => x === b[i]);

/**
 * Lo que queda al aplicar `nuevos` a lo elegido, sobre una copia (pura): solo cambia lo que difiere de lo leído, en este orden: tamaño (o escala), giro y
 * posición; así la posición escrita queda exacta aunque el giro corra la pieza (el giro de una pieza es sobre su punto de unión, como el gizmo). Lo que sale
 * de rango no se aplica (`ok: false`). Sin cambios, `ok` con el mismo grafo.
 */
export function calcularTecnico(grafo: GrafoVehiculo, def: BuscarDef, seleccion: Seleccion, nuevos: ValoresTecnicos): ResultadoTecnico {
  const l = leerTecnico(grafo, def, seleccion);
  if (!l) return { ok: false, grafo, motivo: 'No hay nada elegido.', cambios: [], avisos: [], piezas: [] };
  const campos = l.tipo === 'pieza' ? CAMPOS_PIEZA : CAMPOS_GRUPO;
  for (const c of campos) {
    const v = valorDeCampo(nuevos, c);
    if (v === null || v === valorDeCampo(l.valores, c)) continue;
    const k = comprobarCampo(l, c, v);
    if (!k.ok) return { ok: false, grafo, motivo: k.texto, cambios: [], avisos: [], piezas: l.piezas };
  }
  const { valores } = acotarValoresTecnicos(nuevos, l.rangoTamanoMm ? { tamanoMm: [Math.min(...l.rangoTamanoMm[0]), Math.max(...l.rangoTamanoMm[1])] } : {});
  const cambios: string[] = [];
  const partes: string[] = [];
  for (const c of campos) {
    const a = valorDeCampo(l.valores, c);
    const b = valorDeCampo(valores, c);
    if (a !== null && b !== null && a !== b) {
      cambios.push(placaCambio(c, a, b));
      partes.push(nombreCampoPaso(c, a, b));
    }
  }
  let g = grafo;
  const avisos: string[] = [];
  const piezas = new Set<Uid>(l.piezas);
  const paso = (r: ResultadoTecnico): ResultadoTecnico | null => {
    if (!r.ok) return { ...r, cambios: [], grafo };
    g = r.grafo;
    avisos.push(...r.avisos);
    for (const u of r.piezas) piezas.add(u);
    return null;
  };
  const uids = l.piezas;
  // 1. Tamaño (pieza) o escala (lo unido o varias).
  if (l.tipo === 'pieza' && valores.tamanoMm && !igual(valores.tamanoMm, l.valores.tamanoMm)) {
    const f = paso(tamanoPiezaA(g, def, uids[0]!, valores.tamanoMm));
    if (f) return f;
  }
  if (l.tipo !== 'pieza' && valores.escalaPct !== undefined && valores.escalaPct !== 100) {
    const r = escalarGrupo(g, def, uids, valores.escalaPct / 100);
    const f = paso({ ok: r.ok, grafo: r.grafo, ...(r.motivo ? { motivo: r.motivo.charAt(0).toUpperCase() + r.motivo.slice(1) + '.' } : {}), cambios: [], avisos: r.avisos, piezas: r.piezas });
    if (f) return f;
  }
  // 2. Giro.
  if (!igual(valores.giroDecimas, l.valores.giroDecimas)) {
    const destino = valores.giroDecimas.map((d) => d / 10) as Vec3;
    const s = seleccionValida(seleccion, grafo);
    const f =
      l.tipo === 'pieza'
        ? paso(girarPiezaA(g, def, (s as { pieza: Uid }).pieza, destino))
        : paso(girarConjuntoA(g, def, uids, referenciaGiro(s, uids)!, destino));
    if (f) return f;
  }
  // 3. Posición: el centro (pieza o caja) va exacto adonde se escribió, desde donde quedó tras el tamaño y el giro.
  const ahora = leerTecnico(g, def, seleccion);
  if (ahora && !igual(valores.posicionMm, ahora.valores.posicionMm)) {
    const centro: Vec3 = l.tipo === 'pieza' ? (g.piezas.find((p) => p.uid === uids[0])!.posicion as Vec3) : (() => { const c = centroDe(g, def, uids); return [c.x, c.y, c.z] as Vec3; })();
    const delta = valores.posicionMm.map((mm, i) => redondear(mm / 1000 - centro[i]!)) as Vec3;
    if (delta.some((x) => x !== 0)) {
      const r = moverGrupo(g, def, uids, delta);
      const f = paso({ ok: r.ok, grafo: r.grafo, ...(r.ok ? {} : { motivo: 'Ahí choca con otra pieza: vuelve a donde estaba.' }), cambios: [], avisos: r.avisos, piezas: r.piezas });
      if (f) return f;
    }
  }
  return { ok: true, grafo: g, cambios, avisos, piezas: [...piezas], ...(partes.length ? { nombre: nombrePasoTecnico(partes) } : {}) };
}

/** Lo que el editor técnico necesita de la selección del taller (`EditorSeleccion` lo cumple). */
export interface FuenteSeleccion {
  readonly seleccion: Seleccion;
}

/**
 * El modo técnico del taller: lee lo elegido del modelo, calcula la vista previa (sin tocar el modelo) y aplica como UN solo paso de deshacer
 * (`ModeloVehiculo.aplicarConNombre`, con la medida en el nombre). Deshacer es el de siempre (Ctrl + Z o el botón).
 */
export class EditorTecnico {
  constructor(
    private readonly modelo: ModeloVehiculo,
    private readonly def: BuscarDef,
    private readonly sel: FuenteSeleccion,
  ) {}

  private get grafo(): GrafoVehiculo {
    return this.modelo.vista as GrafoVehiculo;
  }

  /** Lo que muestra la hoja ahora (null: no hay hoja, T7). */
  lectura(): LecturaTecnica | null {
    return leerTecnico(this.grafo, this.def, this.sel.seleccion);
  }

  /** La vista previa de `nuevos`: el grafo como quedaría y si vale. No cambia el modelo. */
  previa(nuevos: ValoresTecnicos): ResultadoTecnico {
    return calcularTecnico(this.grafo, this.def, this.sel.seleccion, nuevos);
  }

  /** Aplica `nuevos` como un solo paso de deshacer; si no vale, nada cambia y dice por qué. */
  aplicar(nuevos: ValoresTecnicos): ResultadoAccion {
    const r = calcularTecnico(this.modelo.grafo, this.def, this.sel.seleccion, nuevos);
    if (!r.ok) return { ok: false, motivo: r.motivo ?? 'No se puede.' };
    if (!r.cambios.length) return { ok: true };
    // BL-VR-18: el paso dice su medida en el historial («Mover X 100 mm»), no solo «Mover pieza».
    this.modelo.aplicarConNombre(r.grafo, r.nombre ?? nombrePasoTecnico([]));
    return { ok: true, aviso: [...r.cambios, ...r.avisos].join('. ') };
  }
}
