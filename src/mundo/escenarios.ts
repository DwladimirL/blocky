// Nodo `mundo-pruebas`: escenarios y condiciones por altitud (D-15).
import { Color } from 'three';
import type { Oleaje } from '../contratos/clima';
import type { CondicionesAltitud, ElementoMundo, EscenarioMundo, FranjaAltitud } from '../contratos/mundo';

/** Franjas del cielo al espacio, sin órbitas. Valores simplificados. */
export const FRANJAS_ESTANDAR = [
  { desdeM: 0, gravedadMs2: 9.81, densidadAireKgM3: 1.225, colorCielo: '#a9cde6' },
  { desdeM: 2000, gravedadMs2: 9.6, densidadAireKgM3: 1.0, colorCielo: '#7fb0d9' },
  { desdeM: 10000, gravedadMs2: 8.5, densidadAireKgM3: 0.41, colorCielo: '#3f6fa8' },
  { desdeM: 30000, gravedadMs2: 6.0, densidadAireKgM3: 0.02, colorCielo: '#182b52' },
  { desdeM: 60000, gravedadMs2: 3.0, densidadAireKgM3: 0, colorCielo: '#05070f' },
];

/** Suelo plano con una rampa (sube, meseta, baja): el escenario de la rebanada de F0. */
export const SUELO_CON_RAMPA: EscenarioMundo = {
  id: 'suelo-con-rampa',
  nombre: 'Suelo plano con rampa',
  geometria: [
    { id: 'suelo', tipo: 'suelo', posicion: [0, -0.5, 0], medidas: [400, 1, 400], rotacion: [0, 0, 0], friccion: 1 },
    // Una rampa de 10° que sube 2 m, una meseta de 10 m y otra rampa que baja: sin saltos que vuelquen el carro.
    { id: 'rampa', tipo: 'rampa', posicion: [0, 0.843, 30], medidas: [8, 0.4, 12], rotacion: [-10, 0, 0], friccion: 1 },
    { id: 'meseta', tipo: 'plataforma', posicion: [0, 1.041, 40.874], medidas: [8, 2.082, 10], rotacion: [0, 0, 0], friccion: 1 },
    { id: 'bajada', tipo: 'rampa', posicion: [0, 0.843, 51.748], medidas: [8, 0.4, 12], rotacion: [10, 0, 0], friccion: 1 },
  ],
  apariciones: [{ id: 'inicio', posicion: [0, 0, 0], rumboGrados: 0 }],
  franjasAltitud: FRANJAS_ESTANDAR,
  limites: { radioM: 190, alturaMinM: -20 },
};

// — Terreno con desniveles (F1): lomas suaves y un tramo irregular, además de la rampa de F0. —

const GROSOR_LOSA_M = 0.4;
const ANCHO_PISTA_M = 10;

/**
 * Una loma de media onda (sube y baja con pendiente suave) hecha con `tramos` losas inclinadas que se solapan,
 * de `ancho` m de ancho centrada en `xCentroM`.
 */
function loma(id: string, zInicioM: number, largoM: number, altoM: number, tramos = 8, anchoM = ANCHO_PISTA_M, xCentroM = 0): ElementoMundo[] {
  const altura = (t: number) => altoM * Math.sin(Math.PI * t) ** 2;
  const losas: ElementoMundo[] = [];
  for (let i = 0; i < tramos; i++) {
    const z0 = zInicioM + (largoM * i) / tramos;
    const z1 = zInicioM + (largoM * (i + 1)) / tramos;
    const h0 = altura(i / tramos);
    const h1 = altura((i + 1) / tramos);
    const angulo = Math.atan2(h1 - h0, z1 - z0);
    const largo = Math.hypot(z1 - z0, h1 - h0);
    // El centro de la losa queda medio grosor por debajo del punto medio de su cara de arriba (hacia su normal).
    const zm = (z0 + z1) / 2 + Math.sin(angulo) * (GROSOR_LOSA_M / 2);
    const ym = (h0 + h1) / 2 - Math.cos(angulo) * (GROSOR_LOSA_M / 2);
    losas.push({
      id: `${id}-${i + 1}`,
      tipo: 'rampa',
      posicion: [round(xCentroM), round(ym), round(zm)],
      medidas: [round(anchoM), GROSOR_LOSA_M, round(largo + 0.1)],
      rotacion: [round((-angulo * 180) / Math.PI), 0, 0],
      friccion: 1,
    });
  }
  return losas;
}

function round(x: number): number {
  return Math.round(x * 1000) / 1000;
}

/** Generador fijo (siempre sale el mismo terreno): números pseudoaleatorios sin depender de Math.random. */
function semilla(valor: number): () => number {
  let s = valor >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Un tramo irregular: muchas lomitas de 3 a 7 cm, de 1 a 3 m de largo y ancho, repartidas por la pista para sacudir cada rueda distinto. */
function tramoIrregular(zInicioM: number, largoM: number): ElementoMundo[] {
  const azar = semilla(20261128);
  const bultos: ElementoMundo[] = [];
  const cantidad = Math.round(largoM * 1.4);
  for (let i = 0; i < cantidad; i++) {
    const largo = 1.2 + azar() * 1.6;
    const alto = 0.03 + azar() * 0.04;
    const ancho = 1.2 + azar() * 2;
    const x = (azar() - 0.5) * (ANCHO_PISTA_M - ancho);
    const z = zInicioM + azar() * (largoM - largo);
    bultos.push(...loma(`bulto-${i + 1}`, z, largo, alto, 4, ancho, x));
  }
  return bultos;
}

/**
 * Terreno de F1: la rampa de F0, cuatro lomas suaves de 14 m y 0,7 m de alto, y un tramo irregular de 30 m.
 * Todo en el eje Z, de 24 m a 190 m; el punto de aparición es el mismo que en F0.
 */
export const LOMAS_Y_TRAMO: EscenarioMundo = {
  id: 'lomas-y-tramo',
  nombre: 'Lomas y tramo irregular',
  geometria: [
    ...SUELO_CON_RAMPA.geometria,
    ...[0, 1, 2, 3].flatMap((i) => loma(`loma-${i + 1}`, 72 + i * 18, 14, 0.7)),
    ...tramoIrregular(150, 30),
  ],
  apariciones: [{ id: 'inicio', posicion: [0, 0, 0], rumboGrados: 0 }],
  franjasAltitud: FRANJAS_ESTANDAR,
  limites: { radioM: 190, alturaMinM: -20 },
};

/**
 * Plataforma de lanzamiento (F2): una base plana de 14 m de lado a 0,5 m sobre un suelo enorme, sin rampas.
 * Los límites dejan subir: sin techo, y un radio horizontal de 500 km para que un cohete que se tuerce no «salga del mapa» a los pocos segundos.
 * El vehículo aparece en el centro de la base, con su fondo apoyado en ella (la cara de arriba de la base está a y = 0).
 */
export const PLATAFORMA_LANZAMIENTO: EscenarioMundo = {
  id: 'plataforma-lanzamiento',
  nombre: 'Plataforma de lanzamiento',
  geometria: [
    { id: 'suelo', tipo: 'suelo', posicion: [0, -1, 0], medidas: [4000, 1, 4000], rotacion: [0, 0, 0], friccion: 1 },
    { id: 'base', tipo: 'plataforma', posicion: [0, -0.25, 0], medidas: [14, 0.5, 14], rotacion: [0, 0, 0], friccion: 1 },
  ],
  apariciones: [{ id: 'inicio', posicion: [0, 0, 0], rumboGrados: 0 }],
  franjasAltitud: FRANJAS_ESTANDAR,
  limites: { radioM: 500000, alturaMinM: -20 },
};

/**
 * Una rampa de `anguloGrados` y `largoM` de largo, de ancho `anchoM`: su cara de arriba empieza en el suelo (y = 0) a `zInicioM` y sube hacia +Z.
 * La losa queda medio grosor por debajo de su cara de arriba.
 */
function cuesta(id: string, zInicioM: number, largoM: number, anguloGrados: number, anchoM = 8): ElementoMundo {
  const a = (anguloGrados * Math.PI) / 180;
  const zc = zInicioM + (largoM / 2) * Math.cos(a) + (GROSOR_LOSA_M / 2) * Math.sin(a);
  const yc = (largoM / 2) * Math.sin(a) - (GROSOR_LOSA_M / 2) * Math.cos(a);
  return { id, tipo: 'rampa', posicion: [0, round(yc), round(zc)], medidas: [anchoM, GROSOR_LOSA_M, largoM], rotacion: [-anguloGrados, 0, 0], friccion: 1 };
}

/**
 * Escenario de carga (F3, BL-T3-TREN, `?escenario=carga`): suelo plano de 10 m para arrancar, una cuesta de 14° (25 % de pendiente) y 30 m, y una meseta arriba.
 * Sirve para ver cuánto empuja el tren motriz: el camión de referencia con un motor no la sube; con dos, sí.
 */
export const CARGA: EscenarioMundo = (() => {
  const angulo = 14;
  const largo = 30;
  const alza = largo * Math.sin((angulo * Math.PI) / 180);
  const fin = 10 + largo * Math.cos((angulo * Math.PI) / 180);
  return {
    id: 'carga',
    nombre: 'Cuesta de carga',
    geometria: [
      { id: 'suelo', tipo: 'suelo', posicion: [0, -0.5, 0], medidas: [400, 1, 400], rotacion: [0, 0, 0], friccion: 1 },
      cuesta('cuesta', 10, largo, angulo),
      { id: 'meseta', tipo: 'plataforma', posicion: [0, round(alza / 2), round(fin + 20)], medidas: [8, round(alza), 40], rotacion: [0, 0, 0], friccion: 1 },
    ],
    apariciones: [{ id: 'inicio', posicion: [0, 0, 0], rumboGrados: 0 }],
    franjasAltitud: FRANJAS_ESTANDAR,
    limites: { radioM: 190, alturaMinM: -20 },
  };
})();

/**
 * Banco de pruebas (F4, D-44, `?escenario=banco`): una mesa maciza de 4 × 0,8 × 3 m con una caja de 0,5 m al alcance, sobre un suelo grande.
 * La creación aparece sobre la mesa, con la pieza `anclaBanco` fija a ella: lo demás (la puerta, el pistón, las ruedas) se mueve y se mide.
 * La caja es del mundo: no se mueve, pero la puerta o el pistón chocan con ella.
 */
export const BANCO: EscenarioMundo = {
  id: 'banco',
  nombre: 'Banco de pruebas',
  geometria: [
    { id: 'suelo', tipo: 'suelo', posicion: [0, -0.5, 0], medidas: [400, 1, 400], rotacion: [0, 0, 0], friccion: 1 },
    { id: 'mesa', tipo: 'mesa', posicion: [0, 0.4, 0], medidas: [4, 0.8, 3], rotacion: [0, 0, 0], friccion: 1 },
    { id: 'caja', tipo: 'caja', posicion: [1.3, 1.05, 0], medidas: [0.5, 0.5, 0.5], rotacion: [0, 0, 0], friccion: 1 },
  ],
  apariciones: [{ id: 'inicio', posicion: [0, 0.8, 0], rumboGrados: 0 }],
  franjasAltitud: FRANJAS_ESTANDAR,
  limites: { radioM: 190, alturaMinM: -20 },
  banco: { mesa: 'mesa' },
};

// — Agua (F13, D-119): «Lago» y «Mar». La orilla en −Z, una rampa para botar que baja al agua y el agua delante, en +Z. —

/**
 * Una rampa que baja hacia +Z: su cara de arriba empieza en el suelo (y = 0) a `zInicioM` y baja `anguloGrados` hasta `profundidadM` m bajo el suelo.
 * Sirve para botar: el vehículo baja de la orilla al agua.
 */
function rampaBotar(id: string, zInicioM: number, profundidadM: number, anguloGrados: number, anchoM = 8): ElementoMundo {
  const a = (anguloGrados * Math.PI) / 180;
  const largo = profundidadM / Math.sin(a);
  const zc = zInicioM + (largo / 2) * Math.cos(a) - (GROSOR_LOSA_M / 2) * Math.sin(a);
  const yc = -(largo / 2) * Math.sin(a) - (GROSOR_LOSA_M / 2) * Math.cos(a);
  return { id, tipo: 'rampa', posicion: [0, round(yc), round(zc)], medidas: [anchoM, GROSOR_LOSA_M, round(largo)], rotacion: [anguloGrados, 0, 0], friccion: 1 };
}

/** Lago: agua dulce y calma, de 3 m de hondo y 120 × 120 m, con la superficie 0,3 m bajo la orilla. */
export const AGUA_LAGO: ElementoMundo = {
  id: 'agua-lago',
  tipo: 'agua',
  posicion: [0, -1.5, 60],
  medidas: [120, 3, 120],
  rotacion: [0, 0, 0],
  friccion: 0,
  agua: { nivelM: -0.3 },
};

/**
 * Terreno «Lago» (D-119, `?escenario=lago` cuando el cierre lo enganche): orilla de 120 × 60 m, rampa de 10° para botar que entra 2,5 m en el agua, fondo a 3 m
 * y el agua calma (siempre plana, aunque la sesión tenga oleaje).
 */
export const LAGO: EscenarioMundo = {
  id: 'lago',
  nombre: 'Lago',
  geometria: [
    { id: 'orilla', tipo: 'suelo', posicion: [0, -0.5, -30], medidas: [120, 1, 60], rotacion: [0, 0, 0], friccion: 1 },
    rampaBotar('rampa-botar', 0, 2.5, 10),
    { id: 'fondo', tipo: 'suelo', posicion: [0, -3.5, 60], medidas: [120, 1, 120], rotacion: [0, 0, 0], friccion: 1 },
    AGUA_LAGO,
  ],
  apariciones: [{ id: 'orilla', posicion: [0, 0, -8], rumboGrados: 0 }],
  franjasAltitud: FRANJAS_ESTANDAR,
  limites: { radioM: 120, alturaMinM: -20 },
};

/** Mar: agua de mar (1 025 kg/m³) con oleaje, de 12 m de hondo y 400 × 400 m, con la superficie en calma 0,3 m bajo la playa. */
export const AGUA_MAR: ElementoMundo = {
  id: 'agua-mar',
  tipo: 'agua',
  posicion: [0, -6, 200],
  medidas: [400, 12, 400],
  rotacion: [0, 0, 0],
  friccion: 0,
  agua: { nivelM: -0.3, densidadKgM3: 1025, conOleaje: true },
};

/**
 * Terreno «Mar» (D-119, `?escenario=mar` cuando el cierre lo enganche): playa de 200 × 60 m, rampa de 10° para botar que entra 3 m en el agua, fondo a 12 m y
 * el agua con oleaje (`OLEAJE_MAR_POR_DEFECTO` al elegirlo, D-120).
 */
export const MAR: EscenarioMundo = {
  id: 'mar',
  nombre: 'Mar',
  geometria: [
    { id: 'playa', tipo: 'suelo', posicion: [0, -0.5, -30], medidas: [400, 1, 60], rotacion: [0, 0, 0], friccion: 1 },
    rampaBotar('rampa-botar', 0, 3, 10),
    { id: 'fondo', tipo: 'suelo', posicion: [0, -12.5, 200], medidas: [400, 1, 400], rotacion: [0, 0, 0], friccion: 1 },
    AGUA_MAR,
  ],
  apariciones: [{ id: 'playa', posicion: [0, 0, -8], rumboGrados: 0 }],
  franjasAltitud: FRANJAS_ESTANDAR,
  limites: { radioM: 400, alturaMinM: -30 },
};

/**
 * El oleaje con que abre el «Mar» (D-119: moderado): olas de 0,8 m de alto y 25 m de largo, de frente a la playa. Bien formado (`oleajeBienFormado`: 0,8 ≤ 25 / 7).
 * El «Lago» abre en calma (`OLEAJE_CALMA`). El jugador lo cambia en la hoja Clima (D-120, BL-P11).
 */
export const OLEAJE_MAR_POR_DEFECTO: Oleaje = { alturaM: 0.8, longitudM: 25, direccionGrados: 0 };

/**
 * Los terrenos con agua (F13, D-119): aparte; `escenarioPorId` los da solo con `?f13` (BL-T13-CIERRE-A), que es cuando la física no le pone choque al agua.
 */
export const ESCENARIOS_DE_AGUA: readonly EscenarioMundo[] = [LAGO, MAR];

/**
 * BL-VR-16 (pedido de BL-T13-CIERRE-B): terreno «Pared» para probar choques sin ganchos de depuración: suelo plano y, 60 m adelante, una pared fija de
 * 20 m de ancho, 3 m de alto y 1 m de grueso (fija; sin rebote). El carro de ejemplo, a fondo, llega a ≈ 15 m/s y, con `?f13`, el golpe suelta
 * piezas («Se soltó»). Se elige con `?escenario=pared`.
 */
export const PARED: EscenarioMundo = {
  id: 'pared',
  nombre: 'Pared',
  geometria: [
    { id: 'suelo', tipo: 'suelo', posicion: [0, -0.5, 0], medidas: [200, 1, 200], rotacion: [0, 0, 0], friccion: 1 },
    { id: 'pared', tipo: 'plataforma', posicion: [0, 1.5, 60.5], medidas: [20, 3, 1], rotacion: [0, 0, 0], friccion: 1 },
  ],
  apariciones: [{ id: 'inicio', posicion: [0, 0, 0], rumboGrados: 0 }],
  franjasAltitud: FRANJAS_ESTANDAR,
  limites: { radioM: 95, alturaMinM: -20 },
};

/** Los terrenos para probar choques (BL-VR-16): aparte, como los de vuelo y carga, para no cambiar la lista del carro. */
export const ESCENARIOS_DE_CHOQUE: readonly EscenarioMundo[] = [PARED];

/** Los escenarios de tierra para probar un carro. El primero es el de F0. */
export const ESCENARIOS: readonly EscenarioMundo[] = [SUELO_CON_RAMPA, LOMAS_Y_TRAMO];

/** Los escenarios de vuelo (F2): se eligen igual, con `?escenario=<id>`. Van aparte para no cambiar la lista del carro. */
export const ESCENARIOS_DE_VUELO: readonly EscenarioMundo[] = [PLATAFORMA_LANZAMIENTO];

/** Los escenarios de carga (F3): también con `?escenario=<id>`; aparte para no cambiar la lista del carro. */
export const ESCENARIOS_DE_CARGA: readonly EscenarioMundo[] = [CARGA];

/**
 * F13 (`Clima.md`, pestaña Terreno): los terrenos que se eligen en la hoja «Clima y terreno», en su orden: los de tierra, el de vuelo, el de carga, Lago y Mar.
 * Son los 7 de la lámina: los 5 de antes (con el banco) y los 2 con agua.
 */
export function terrenosDeClima(): readonly EscenarioMundo[] {
  return [...ESCENARIOS, ...ESCENARIOS_DE_VUELO, ...ESCENARIOS_DE_CARGA, ...ESCENARIOS_DE_BANCO, ...ESCENARIOS_DE_AGUA];
}

/** Los escenarios del banco (F4): también con `?escenario=<id>`. */
export const ESCENARIOS_DE_BANCO: readonly EscenarioMundo[] = [BANCO];

/**
 * El escenario con ese id (de tierra, de vuelo, de carga o de banco), o el primero de tierra si no existe. F13 (BL-T13-CIERRE-A): con `opciones.f13`, también
 * los terrenos con agua (`ESCENARIOS_DE_AGUA`, D-119): la física ya no le pone choque al agua con la bandera. Sin ella, `lago` y `mar` dan el de F0, como antes.
 */
export function escenarioPorId(id: string | null | undefined, opciones: { f13?: boolean } = {}): EscenarioMundo {
  if (opciones.f13) {
    const agua = ESCENARIOS_DE_AGUA.find((e) => e.id === id);
    if (agua) return agua;
  }
  return ESCENARIOS.find((e) => e.id === id) ?? ESCENARIOS_DE_VUELO.find((e) => e.id === id) ?? ESCENARIOS_DE_CARGA.find((e) => e.id === id) ?? ESCENARIOS_DE_BANCO.find((e) => e.id === id) ?? ESCENARIOS_DE_CHOQUE.find((e) => e.id === id) ?? ESCENARIOS[0]!;
}

const suave = (t: number) => t * t * (3 - 2 * t);

/** Gravedad, aire y cielo a una altitud: interpolación suave entre franjas, nunca a saltos. */
export function condicionesEn(escenario: EscenarioMundo, altitudM: number): CondicionesAltitud {
  return condicionesEnFranjas(escenario.franjasAltitud, altitudM);
}

/** Lo mismo con las franjas sueltas (las estimaciones de `calculo-stats` no tienen un escenario entero). */
export function condicionesEnFranjas(f: readonly FranjaAltitud[], altitudM: number): CondicionesAltitud {
  const primera = f[0]!;
  if (altitudM <= primera.desdeM || f.length === 1) {
    return { gravedadMs2: primera.gravedadMs2, densidadAireKgM3: primera.densidadAireKgM3, colorCielo: primera.colorCielo };
  }
  for (let i = 0; i < f.length - 1; i++) {
    const a = f[i]!;
    const b = f[i + 1]!;
    if (altitudM < b.desdeM) {
      const t = suave((altitudM - a.desdeM) / (b.desdeM - a.desdeM));
      const color = new Color(a.colorCielo).lerp(new Color(b.colorCielo), t);
      return {
        gravedadMs2: a.gravedadMs2 + (b.gravedadMs2 - a.gravedadMs2) * t,
        densidadAireKgM3: a.densidadAireKgM3 + (b.densidadAireKgM3 - a.densidadAireKgM3) * t,
        colorCielo: '#' + color.getHexString(),
      };
    }
  }
  const u = f[f.length - 1]!;
  return { gravedadMs2: u.gravedadMs2, densidadAireKgM3: u.densidadAireKgM3, colorCielo: u.colorCielo };
}
