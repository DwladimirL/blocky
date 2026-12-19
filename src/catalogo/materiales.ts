// Materiales y capacidad (D-31, nodo `capacidad-carga`): la tabla corta de materiales y lo que aguanta cada pieza.
// Fórmulas simplificadas (RD-7): sin diagramas de esfuerzo ni coeficientes a la vista; la pantalla solo muestra N·m y kg.
import type { CapacidadPieza, DefinicionPieza, IdMaterial, MaterialPieza, SeccionPieza, UsoCapacidad } from '../contratos/catalogo';
import { erroresDeContactoMaterial, IDS_MATERIAL } from '../contratos/catalogo';
import type { Vec3 } from '../contratos/comunes';

/**
 * La tabla de D-31: madera, aluminio, acero y fibra. Densidad en kg/m³, resistencia en MPa.
 *
 * F12 (D-107, `contacto-materiales`): fricción y rebote al chocar, de 0 a 1. Rapier usa un solo coeficiente de Coulomb por collider, así que la fricción es la
 * cinética en seco (la que manda cuando algo ya resbala) y se combina por promedio con la otra superficie (`REGLA_FRICCION`).
 * Fuente de las fricciones: Engineering ToolBox, «Friction - Coefficients for Common Materials and Surfaces»
 * (https://www.engineeringtoolbox.com/friction-coefficients-d_778.html).
 * - madera 0,40: madera sobre madera, limpia y seca, 0,25–0,5 (se toma la parte alta: las piezas no están pulidas).
 * - aluminio 0,47: aluminio sobre acero dulce, cinética 0,47 (estática 0,61). Aluminio sobre aluminio da 1,4 y pasa del tope de 1: se usa el par con acero.
 * - acero 0,57: acero dulce sobre acero dulce, cinética 0,57 (estática 0,74).
 * - fibra 0,30: estimada. La tabla no trae compuestos de fibra; los ensayos de fibra de carbono con epoxi sobre acero dan entre 0,2 y 0,4: se toma el medio.
 * Los rebotes son todos estimados: las tablas de restitución miden bolas chicas que caen (acero templado 0,6–0,9, madera 0,4–0,6), y una pieza de vehículo pierde
 * casi toda la energía del golpe al deformarse y vibrar. Con la regla del máximo (`REGLA_REBOTE`) un rebote alto haría saltar al vehículo en cualquier suelo, así que
 * se toman cifras bajas, en el orden de las tablas: madera 0,30, acero 0,25, aluminio 0,20, fibra 0,20.
 */
export const MATERIALES: readonly MaterialPieza[] = [
  { id: 'madera', nombre: 'Madera', densidadKgM3: 600, resistenciaMPa: 40, friccion: 0.4, rebote: 0.3 },
  { id: 'aluminio', nombre: 'Aluminio', densidadKgM3: 2700, resistenciaMPa: 240, friccion: 0.47, rebote: 0.2 },
  { id: 'acero', nombre: 'Acero', densidadKgM3: 7850, resistenciaMPa: 400, friccion: 0.57, rebote: 0.25 },
  { id: 'fibra', nombre: 'Fibra', densidadKgM3: 1600, resistenciaMPa: 600, friccion: 0.3, rebote: 0.2 },
];

/** F12: una superficie para los elementos del mundo (`ElementoMundo.friccion` 0–2 y `rebote` 0–1), que no son materiales de pieza (`IdMaterial` no las tiene). */
export interface SuperficieMundo {
  id: 'goma' | 'hielo';
  nombre: string;
  friccion: number;
  rebote: number;
}

/**
 * F12: superficies de fábrica para rampas, suelos y objetos sueltos del modo «Escenario».
 * - goma: fricción 0,80, goma sobre hormigón seco 0,6–0,85 (Engineering ToolBox, misma tabla; se toma la parte alta). Rebote 0,75: una pelota de tenis cae de
 *   254 cm y debe subir entre 135 y 147 cm (Reglas del Tenis de la ITF, apéndice I), restitución √(141/254) ≈ 0,75.
 * - hielo: fricción 0,03, acero sobre hielo, cinética 0,03 (Engineering ToolBox, misma tabla). Rebote 0,10: estimado, el hielo se astilla y absorbe el golpe.
 */
export const SUPERFICIES_MUNDO: readonly SuperficieMundo[] = [
  { id: 'goma', nombre: 'Goma', friccion: 0.8, rebote: 0.75 },
  { id: 'hielo', nombre: 'Hielo', friccion: 0.03, rebote: 0.1 },
];

export function superficieMundo(id: SuperficieMundo['id']): SuperficieMundo {
  const s = SUPERFICIES_MUNDO.find((x) => x.id === id);
  if (!s) throw new Error(`superficie desconocida «${id}»`);
  return s;
}

export const MATERIAL_POR_DEFECTO: IdMaterial = 'aluminio';

/** Un coeficiente por encima de lo que aguanta el material en el laboratorio: lo que se declara es lo que aguanta «con holgura». */
export const FACTOR_SEGURIDAD = 4;
/** Fracción de la resistencia a tracción que el material aguanta al cortarse (torsión). */
const FRACCION_CORTE = 0.58;
const GRAVEDAD_MS2 = 9.80665;

const POR_ID = new Map<string, MaterialPieza>(MATERIALES.map((m) => [m.id, m]));

export function material(id: string): MaterialPieza | undefined {
  return POR_ID.get(id);
}

export function esIdMaterial(x: unknown): x is IdMaterial {
  return typeof x === 'string' && (IDS_MATERIAL as readonly string[]).includes(x);
}

/** Errores de la tabla de materiales (vacío si es válida): ids únicos, densidad y resistencia positivas. */
export function erroresDeMateriales(tabla: readonly MaterialPieza[] = MATERIALES): string[] {
  const errores: string[] = [];
  const vistos = new Set<string>();
  for (const m of tabla) {
    if (vistos.has(m.id)) errores.push(`material «${m.id}» repetido`);
    vistos.add(m.id);
    if (!(m.densidadKgM3 > 0)) errores.push(`«${m.id}»: densidad no positiva`);
    if (!(m.resistenciaMPa > 0)) errores.push(`«${m.id}»: resistencia no positiva`);
    for (const e of erroresDeContactoMaterial(m)) errores.push(`«${m.id}»: ${e}`);
  }
  for (const id of IDS_MATERIAL) if (!vistos.has(id)) errores.push(`falta el material «${id}»`);
  return errores;
}

/** Masa de un volumen del material, en kg: volumen × densidad (D-31). */
export function masaDeVolumen(volumenM3: number, id: IdMaterial): number {
  return volumenM3 * (material(id)?.densidadKgM3 ?? 0);
}

/** Las dos escalas perpendiculares al eje de un cilindro y, al final, la del eje. */
function escalasDeCilindro(eje: 'x' | 'y' | 'z', [x, y, z]: Vec3): [number, number, number] {
  return eje === 'x' ? [y, z, x] : eje === 'y' ? [x, z, y] : [x, y, z];
}

/** Volumen de una pieza de estructura con su escala, en m³ (el de su collider de caja, o el de su cilindro o esfera). */
export function volumenDePiezaM3(def: DefinicionPieza, escala: Vec3 = [1, 1, 1]): number {
  const c = def.collider;
  if (c.tipo === 'caja') return c.medidas[0] * escala[0] * c.medidas[1] * escala[1] * c.medidas[2] * escala[2];
  if (c.tipo === 'cilindro') {
    // El eje del cilindro estira su largo; las otras dos escalas estiran su radio.
    const [a, b, largo] = escalasDeCilindro(c.eje, escala);
    return Math.PI * c.radio * c.radio * a * b * c.alto * largo;
  }
  return (4 / 3) * Math.PI * c.radio ** 3 * escala[0] * escala[1] * escala[2];
}

/** La masa de una pieza de estructura cuando elige este material: volumen × densidad. Una pieza sin material por defecto ni elegido no se puede calcular. */
export function masaConMaterialKg(def: DefinicionPieza, idMaterial: IdMaterial | undefined = def.material, escala: Vec3 = [1, 1, 1]): number | null {
  if (!idMaterial || !material(idMaterial)) return null;
  return masaDeVolumen(volumenDePiezaM3(def, escala), idMaterial);
}

/** Si la pieza admite ese material: el suyo por defecto o uno de los permitidos. */
export function admiteMaterial(def: DefinicionPieza, id: IdMaterial): boolean {
  return def.material === id || (def.materialesPermitidos ?? []).includes(id);
}

function areaM2(s: SeccionPieza): number {
  return s.forma === 'redonda' ? (Math.PI * s.diametroM ** 2) / 4 : s.anchoM * s.altoM;
}

/** Módulo resistente a la torsión de la sección, en m³: lo que convierte «esfuerzo de corte» en «par». */
function moduloTorsionM3(s: SeccionPieza): number {
  if (s.forma === 'redonda') return (Math.PI * s.diametroM ** 3) / 16;
  const b = Math.max(s.anchoM, s.altoM);
  const h = Math.min(s.anchoM, s.altoM);
  // Aproximación del rectángulo macizo: un cuadrado de lado a da 0,208·a³.
  return (b * h * h) / (3 + 1.8 * (h / b));
}

/**
 * Cuánto par (N·m) y cuánta carga (kg) aguanta una pieza de este material y esta sección.
 * Carga: resistencia × área ÷ seguridad ÷ g. Par: resistencia al corte × módulo de torsión ÷ seguridad.
 * Más sección o un material más fuerte, más capacidad; una sección de 0 aguanta 0.
 */
export function capacidadDeSeccion(id: IdMaterial, seccion: SeccionPieza): CapacidadPieza {
  const m = material(id);
  const area = Math.max(0, areaM2(seccion));
  if (!m || area <= 0) return { parMaxNm: 0, cargaMaxKg: 0, areaM2: area };
  const sigmaPa = m.resistenciaMPa * 1e6;
  return {
    parMaxNm: (FRACCION_CORTE * sigmaPa * Math.max(0, moduloTorsionM3(seccion))) / FACTOR_SEGURIDAD,
    cargaMaxKg: (sigmaPa * area) / FACTOR_SEGURIDAD / GRAVEDAD_MS2,
    areaM2: area,
  };
}

/** La sección de una pieza (con su escala): la cara perpendicular a su dimensión más larga, que es por donde pasa el par o la carga. */
export function seccionDePieza(def: DefinicionPieza, escala: Vec3 = [1, 1, 1]): SeccionPieza {
  const c = def.collider;
  if (c.tipo === 'esfera') return { forma: 'redonda', diametroM: 2 * c.radio * Math.min(...escala) };
  if (c.tipo === 'cilindro') {
    const [a, b] = escalasDeCilindro(c.eje, escala);
    return { forma: 'redonda', diametroM: 2 * c.radio * Math.min(a, b) };
  }
  // La dimensión más larga es el eje; la sección son las otras dos.
  const dims = [c.medidas[0] * escala[0], c.medidas[1] * escala[1], c.medidas[2] * escala[2]].sort((p, q) => q - p);
  return { forma: 'rectangular', anchoM: dims[1] ?? 0, altoM: dims[2] ?? 0 };
}

/** Capacidad de una pieza con su material (el elegido o el suyo por defecto), o null si no tiene material: sin él no se puede calcular. */
export function capacidadDePieza(def: DefinicionPieza, idMaterial: IdMaterial | undefined = def.material, escala: Vec3 = [1, 1, 1]): CapacidadPieza | null {
  if (!idMaterial || !material(idMaterial)) return null;
  return capacidadDeSeccion(idMaterial, seccionDePieza(def, escala));
}

/**
 * Cuánto de una capacidad se usa y cuánto deja pasar la pieza: una pieza de 100 N·m frente a un pedido de 500 N·m
 * queda al 100 % y limita a 100. Sirve igual para par (N·m) y para carga (kg). Nada se rompe (D-17).
 */
export function usoDeCapacidad(limite: number, pedido: number): UsoCapacidad {
  const p = Math.abs(pedido);
  const l = Math.max(0, limite);
  const limitada = p > l;
  return {
    pedido: p,
    limite: l,
    transmitido: Math.min(p, l),
    uso: l <= 0 ? (p > 0 ? 1 : 0) : Math.min(1, p / l),
    limitada,
    exceso: l <= 0 ? null : p / l,
  };
}

/**
 * La capacidad de un camino de piezas en serie (por ejemplo motor → eje → rueda): la de la más débil,
 * que es la que limita (`D-17`: limita, no rompe). Una lista vacía no limita (Infinity).
 */
export function limiteDeCamino(limites: readonly number[]): number {
  return limites.length === 0 ? Infinity : Math.min(...limites);
}
