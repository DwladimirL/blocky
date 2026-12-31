// Nodo `presupuesto-rendimiento` (BL-MJ-6): calidad gráfica adaptativa. El juego sostiene la fluidez en el iPad de referencia sin tocar ajustes:
// con «Calidad: automática» baja la resolución del dibujo (pixel ratio) y luego las sombras y los efectos cuando los FPS caen, y los sube cuando sobran.
// Puro: quien dibuja (la escena) le pasa la hora de cada cuadro con `registrarCuadro` y aplica el escalón que devuelve. Sin DOM, sin reloj propio.
//
// Histéresis: baja un escalón si la mediana de los FPS de los últimos 2 s queda bajo 50 (dos si queda bajo 30); sube uno si la mediana de cada uno de los últimos
// 5 segundos pasa de 58. Si sube y en menos de 10 s vuelve a bajar, la próxima subida pide el doble de tiempo (hasta 60 s): no cambia a cada rato.

/** Lo que el jugador elige: la escena decide sola o se queda fija en un nivel. */
export type AjusteCalidad = 'automatica' | NivelCalidad;
export type NivelCalidad = 'alta' | 'media' | 'baja';

export const AJUSTES_CALIDAD: readonly AjusteCalidad[] = ['automatica', 'alta', 'media', 'baja'];

/** El nombre de cada ajuste para la interfaz. */
export const NOMBRE_AJUSTE_CALIDAD: Record<AjusteCalidad, string> = { automatica: 'Automática', alta: 'Alta', media: 'Media', baja: 'Baja' };

/** Un escalón de la escalera de calidad: qué se dibuja y a qué resolución. */
export interface EscalonCalidad {
  /** Posición en `ESCALONES_CALIDAD` (0 = la mejor). */
  indice: number;
  nivel: NivelCalidad;
  /** Fracción del pixel ratio más alto (`pixelRatioTope`) con que se dibuja; el resultado nunca baja de `PIXEL_RATIO_MIN`. */
  factorResolucion: number;
  /** Sombras del sol sobre el suelo y las piezas. */
  sombras: boolean;
  /** F20 (D-191): los materiales de estudio del taller. Sin ellos, el sombreado de siempre, que cuesta menos por pixel. */
  materialEstudio: boolean;
  /** Antialias del lienzo. WebGL lo fija al crear el contexto: un cambio rige desde la próxima carga. */
  antialias: boolean;
  /** Densidad de efectos (partículas de las capas, gotas, chispas), de 0 a 1: quien los dibuja multiplica su cantidad por esto. */
  densidadEfectos: number;
}

/** La escalera, de mejor a peor. Cada nivel abre en su primer escalón; los siguientes solo bajan la resolución. */
export const ESCALONES_CALIDAD: readonly EscalonCalidad[] = [
  { indice: 0, nivel: 'alta', factorResolucion: 1, sombras: true, materialEstudio: true, antialias: true, densidadEfectos: 1 },
  { indice: 1, nivel: 'alta', factorResolucion: 0.85, sombras: true, materialEstudio: true, antialias: true, densidadEfectos: 1 },
  { indice: 2, nivel: 'media', factorResolucion: 0.75, sombras: false, materialEstudio: true, antialias: true, densidadEfectos: 0.6 },
  { indice: 3, nivel: 'media', factorResolucion: 0.6, sombras: false, materialEstudio: true, antialias: true, densidadEfectos: 0.6 },
  { indice: 4, nivel: 'baja', factorResolucion: 0.5, sombras: false, materialEstudio: false, antialias: false, densidadEfectos: 0.3 },
  { indice: 5, nivel: 'baja', factorResolucion: 0.4, sombras: false, materialEstudio: false, antialias: false, densidadEfectos: 0.3 },
  { indice: 6, nivel: 'baja', factorResolucion: 0.3, sombras: false, materialEstudio: false, antialias: false, densidadEfectos: 0.3 },
];

/** El pixel ratio más bajo con que se dibuja (BL-MJ-6): por debajo el taller ya no se lee. */
export const PIXEL_RATIO_MIN = 0.6;
/** El más alto: el del aparato, con tope 2 (una pantalla de 3× cuesta más de lo que se nota). */
export const PIXEL_RATIO_MAX = 2;

/** Bajo esta mediana de FPS en `VENTANA_BAJAR_MS` se baja un escalón. */
export const FPS_BAJAR = 50;
/** Sobre esta mediana, cada segundo durante `VENTANA_SUBIR_MS`, se sube un escalón. */
export const FPS_SUBIR = 58;
export const VENTANA_BAJAR_MS = 2000;
/** Bajo esta mediana el aparato va muy lejos de la meta: se baja de a dos escalones para llegar antes a lo fluido. */
export const FPS_SALTO_DOBLE = 30;
export const VENTANA_SUBIR_MS = 5000;
/** Tope de la espera para subir cuando el escalón de arriba ya falló. */
export const VENTANA_SUBIR_MAX_MS = 60000;
/** Si se baja antes de este tiempo tras subir, la subida falló: la próxima espera el doble. */
export const SUBIDA_FALLIDA_MS = 10000;
/** Un cuadro más largo que esto es una pausa (pestaña oculta, carga): las muestras se descartan en vez de contar como FPS bajos. */
export const PAUSA_MS = 250;

/** El primer escalón de un nivel. */
export function escalonDeNivel(nivel: NivelCalidad): EscalonCalidad {
  return ESCALONES_CALIDAD.find((e) => e.nivel === nivel)!;
}

/** El pixel ratio de un escalón en un aparato: de `PIXEL_RATIO_MIN` al del aparato (con tope `PIXEL_RATIO_MAX`). */
export function pixelRatioDe(escalon: EscalonCalidad, devicePixelRatio: number): number {
  const tope = Math.min(Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1, PIXEL_RATIO_MAX);
  const pr = tope * escalon.factorResolucion;
  return Math.round(Math.min(tope, Math.max(PIXEL_RATIO_MIN, pr)) * 100) / 100;
}

/** Mediana de una lista (vacía: NaN). */
export function mediana(v: readonly number[]): number {
  if (v.length === 0) return NaN;
  const s = [...v].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

export interface CambioCalidad {
  desde: EscalonCalidad;
  hacia: EscalonCalidad;
  /** Por qué cambió, con la cifra que lo decidió. */
  motivo: string;
}

interface Muestra {
  t: number;
  fps: number;
}

export class ControlCalidad {
  private ajusteActual: AjusteCalidad;
  private actual: EscalonCalidad;
  /** Escalón al que llegó el modo automático (se recuerda aunque el jugador fije un nivel a mano). */
  private escalonAuto: EscalonCalidad;
  private muestras: Muestra[] = [];
  private ultimoMs: number | null = null;
  /** Desde cuándo valen las muestras para decidir (tras un cambio o una pausa se empieza de nuevo). */
  private desdeMs: number | null = null;
  private esperaSubirMs = VENTANA_SUBIR_MS;
  private ultimaSubidaMs: number | null = null;

  constructor(ajuste: AjusteCalidad = 'automatica', escalonInicialAuto = 0) {
    this.ajusteActual = ajuste;
    const i = Math.min(ESCALONES_CALIDAD.length - 1, Math.max(0, Math.trunc(Number.isFinite(escalonInicialAuto) ? escalonInicialAuto : 0)));
    this.escalonAuto = ESCALONES_CALIDAD[i]!;
    this.actual = ajuste === 'automatica' ? this.escalonAuto : escalonDeNivel(ajuste);
  }

  get ajuste(): AjusteCalidad {
    return this.ajusteActual;
  }

  get escalon(): EscalonCalidad {
    return this.actual;
  }

  /** Cuánto pide hoy sostener FPS altos para subir un escalón, en ms. */
  get esperaParaSubirMs(): number {
    return this.esperaSubirMs;
  }

  /** La mediana de FPS de los últimos `ms` (NaN sin muestras). Para el HUD y las pruebas. */
  medianaFps(ms = VENTANA_BAJAR_MS): number {
    const fin = this.ultimoMs ?? 0;
    return mediana(this.muestras.filter((m) => m.t > fin - ms).map((m) => m.fps));
  }

  /** Cambia el ajuste. Devuelve el cambio de escalón, si lo hay. */
  fijarAjuste(ajuste: AjusteCalidad): CambioCalidad | null {
    this.ajusteActual = ajuste;
    this.reiniciarMuestras();
    const hacia = ajuste === 'automatica' ? this.escalonAuto : escalonDeNivel(ajuste);
    return this.cambiarA(hacia, ajuste === 'automatica' ? 'calidad automática' : `calidad fija: ${NOMBRE_AJUSTE_CALIDAD[ajuste].toLowerCase()}`);
  }

  /** Llamar una vez por cuadro con la hora (ms, `performance.now()`). Devuelve el cambio de escalón cuando lo hay. */
  registrarCuadro(ahoraMs: number): CambioCalidad | null {
    const previo = this.ultimoMs;
    this.ultimoMs = ahoraMs;
    if (previo === null || this.desdeMs === null) {
      this.desdeMs = ahoraMs;
      return null;
    }
    const dt = ahoraMs - previo;
    if (!(dt > 0)) return null;
    if (dt > PAUSA_MS) {
      // Pausa o tirón aislado: no es fluidez baja sostenida. Se vuelve a medir desde aquí.
      this.muestras = [];
      this.desdeMs = ahoraMs;
      return null;
    }
    this.muestras.push({ t: ahoraMs, fps: 1000 / dt });
    const limite = ahoraMs - Math.max(VENTANA_SUBIR_MAX_MS, VENTANA_BAJAR_MS) - 1000;
    while (this.muestras.length && this.muestras[0]!.t < limite) this.muestras.shift();
    if (this.ajusteActual !== 'automatica') return null;

    const medido = ahoraMs - this.desdeMs;
    if (medido >= VENTANA_BAJAR_MS) {
      const m = this.medianaFps(VENTANA_BAJAR_MS);
      if (m < FPS_BAJAR && this.actual.indice < ESCALONES_CALIDAD.length - 1) {
        if (this.ultimaSubidaMs !== null && ahoraMs - this.ultimaSubidaMs < SUBIDA_FALLIDA_MS) {
          this.esperaSubirMs = Math.min(VENTANA_SUBIR_MAX_MS, this.esperaSubirMs * 2);
        }
        this.ultimaSubidaMs = null;
        const salto = m < FPS_SALTO_DOBLE ? 2 : 1;
        return this.pasoAuto(Math.min(ESCALONES_CALIDAD.length - 1, this.actual.indice + salto), `${Math.round(m)} FPS de mediana en 2 s (menos de ${FPS_BAJAR})`);
      }
    }
    if (this.ultimaSubidaMs !== null && ahoraMs - this.ultimaSubidaMs >= SUBIDA_FALLIDA_MS * 3) {
      // El escalón de arriba se sostuvo: la espera vuelve a la normal.
      this.esperaSubirMs = VENTANA_SUBIR_MS;
      this.ultimaSubidaMs = null;
    }
    if (medido >= this.esperaSubirMs && this.actual.indice > 0 && this.sostieneAlto(ahoraMs)) {
      const subida = this.pasoAuto(this.actual.indice - 1, `más de ${FPS_SUBIR} FPS durante ${Math.round(this.esperaSubirMs / 1000)} s`);
      this.ultimaSubidaMs = ahoraMs;
      return subida;
    }
    return null;
  }

  /** ¿La mediana de cada segundo de la espera pasa de `FPS_SUBIR`? */
  private sostieneAlto(ahoraMs: number): boolean {
    const segundos = Math.round(this.esperaSubirMs / 1000);
    for (let s = 0; s < segundos; s++) {
      const fin = ahoraMs - s * 1000;
      const tramo = this.muestras.filter((m) => m.t > fin - 1000 && m.t <= fin).map((m) => m.fps);
      if (tramo.length === 0 || !(mediana(tramo) > FPS_SUBIR)) return false;
    }
    return true;
  }

  private pasoAuto(indice: number, motivo: string): CambioCalidad | null {
    this.escalonAuto = ESCALONES_CALIDAD[indice]!;
    this.reiniciarMuestras();
    return this.cambiarA(this.escalonAuto, motivo);
  }

  private reiniciarMuestras(): void {
    this.muestras = [];
    this.desdeMs = this.ultimoMs;
  }

  private cambiarA(hacia: EscalonCalidad, motivo: string): CambioCalidad | null {
    const desde = this.actual;
    this.actual = hacia;
    return desde.indice === hacia.indice ? null : { desde, hacia, motivo };
  }
}

/** Evento del documento para cambiar el ajuste desde la interfaz: `detail` es un `AjusteCalidad`. La escena lo escucha y lo guarda. */
export const EVENTO_FIJAR_CALIDAD = 'bl:fijar-calidad';
/** Evento que la escena emite al cambiar de escalón: `detail` es `DetalleCalidad`. */
export const EVENTO_CALIDAD_CAMBIO = 'bl:calidad-cambio';

export interface DetalleCalidad {
  ajuste: AjusteCalidad;
  escalon: EscalonCalidad;
  pixelRatio: number;
  motivo: string;
}
