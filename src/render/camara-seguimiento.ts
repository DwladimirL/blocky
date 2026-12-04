// Nodo `render-escena`: la cámara que sigue al vehículo en la prueba.
// - Carro: detrás y arriba del chasis, siguiendo su rumbo (igual que en F1).
// - Con propulsor (cohete, avión): se aleja con la velocidad y la altitud y se coloca por debajo de la trayectoria, de modo que
//   mira hacia arriba al subir; siempre apunta al vehículo (con un poco de ventaja hacia arriba), así que no se pierde.
// Sin WebGL: solo usa vectores de Three.js, así se prueba en Node.
import { Quaternion, Vector3 } from 'three';

/** Saturación suave: 0 en 0, tiende a 1 sin pasarse. */
const sat = (x: number) => 1 - Math.exp(-Math.max(0, x));
const acotar = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

export const CAMARA = {
  /** Carro: distancia detrás y altura sobre el chasis. */
  carroDetrasM: 6.5,
  carroArribaM: 2.6,
  /** Vuelo: distancia mínima, lo que suma la velocidad (hasta) y lo que suma la altitud (hasta). */
  vueloDistanciaM: 7,
  vueloPorVelocidadM: 10,
  velocidadEscalaMs: 120,
  vueloPorAltitudM: 10,
  altitudEscalaM: 1500,
  /** Ángulo máximo con que la cámara mira hacia arriba (rad, ≈ 29°: el horizonte sigue cerca del borde de abajo) y hacia abajo al caer. */
  maxMirarArriba: 0.5,
  maxMirarAbajo: 0.4,
  /** Cuánto se adelanta la mira sobre el vehículo al subir (fracción de la distancia): el cohete queda un poco abajo del centro. */
  ventajaArriba: 0.14,
  /** La cámara no baja de esta altura: bajo el suelo se vería su cara de abajo. */
  alturaMinimaM: 1.2,
} as const;

export interface PoseCamara {
  posicion: Vector3;
  mira: Vector3;
}

export interface EstadoSeguimiento {
  posicion: Vector3;
  /** Velocidad del vehículo en el mundo, en m/s. */
  velocidad: Vector3;
  /** Dirección horizontal hacia la que apunta el vehículo (unitaria). */
  rumbo: Vector3;
}

/** Distancia de la cámara al vehículo en vuelo: crece con la velocidad y con la altitud. */
export function distanciaVuelo(velocidadMs: number, altitudM: number): number {
  return CAMARA.vueloDistanciaM + CAMARA.vueloPorVelocidadM * sat(velocidadMs / CAMARA.velocidadEscalaMs) + CAMARA.vueloPorAltitudM * sat(altitudM / CAMARA.altitudEscalaM);
}

/** La pose ideal de la cámara de vuelo (sin suavizar). */
export function poseVuelo(e: EstadoSeguimiento): PoseCamara {
  const velocidad = e.velocidad.length();
  const subida = velocidad > 1e-3 ? acotar(e.velocidad.y / velocidad, -1, 1) : 0;
  const enMarcha = sat(velocidad / 15);
  const theta = acotar(Math.asin(subida) * enMarcha, -CAMARA.maxMirarAbajo, CAMARA.maxMirarArriba);
  const d = distanciaVuelo(velocidad, Math.max(0, e.posicion.y));
  const ch = Math.cos(theta);
  // Hacia donde mira la cámara: el rumbo inclinado `theta` hacia arriba. La cámara está detrás de eso (y por debajo, si sube).
  const v = new Vector3(e.rumbo.x * ch, Math.sin(theta), e.rumbo.z * ch);
  const posicion = e.posicion.clone().addScaledVector(v, -d);
  posicion.y += CAMARA.carroArribaM * (1 - Math.max(0, theta) / CAMARA.maxMirarArriba);
  posicion.y = Math.max(posicion.y, CAMARA.alturaMinimaM);
  // La ventaja se mide con la distancia real (después de subir la cámara sobre el suelo), para que el desvío sea el mismo siempre.
  const mira = e.posicion.clone();
  mira.y += 0.6 + posicion.distanceTo(e.posicion) * CAMARA.ventajaArriba * Math.max(0, subida) * enMarcha;
  return { posicion, mira };
}

/** La pose ideal de la cámara del carro: la de siempre. */
export function poseCarro(posicion: Vector3, rumbo: Vector3): PoseCamara {
  return {
    posicion: posicion.clone().addScaledVector(rumbo, -CAMARA.carroDetrasM).add(new Vector3(0, CAMARA.carroArribaM, 0)),
    mira: posicion.clone().add(new Vector3(0, 0.6, 0)),
  };
}

/** Lo más que se aleja la cámara de persecución para que quepa un vehículo alto (veces la distancia de siempre). */
export const ALEJAR_MAX = 3;

/**
 * Cuánto alejar la cámara de persecución (veces la distancia de siempre, de 1 a `ALEJAR_MAX`) para que el vehículo quepa en alto dentro de la zona libre
 * (`zona-libre.ts`): en el teléfono vertical el monitor de la lógica tapa la parte de arriba de la pantalla y un vehículo alto (el brazo) se salía por arriba.
 * `bordes` son el borde de arriba y de abajo del vehículo en px de pantalla con la cámara de ahora (alejada `actual` veces); `zona`, la franja libre en px.
 * La mira cae en el centro de la zona (`camera.setViewOffset`) y lo que se ve se achica como 1 / distancia, así que basta una regla de tres.
 */
export function factorAlejar(actual: number, bordes: { arriba: number; abajo: number }, zona: { arriba: number; abajo: number }, margenPx: number): number {
  const centro = (zona.arriba + zona.abajo) / 2;
  const medioLibre = (zona.abajo - zona.arriba) / 2 - margenPx;
  const medioVehiculo = Math.max(centro - bordes.arriba, bordes.abajo - centro);
  if (!(medioLibre > 1) || !Number.isFinite(medioVehiculo)) return acotar(actual, 1, ALEJAR_MAX);
  return acotar((actual * medioVehiculo) / medioLibre, 1, ALEJAR_MAX);
}

/** Rumbo horizontal del chasis a partir de su giro (si apunta recto arriba o abajo, el de siempre: +Z). */
export function rumboDeChasis(rotacion: Quaternion): Vector3 {
  const adelante = new Vector3(0, 0, 1).applyQuaternion(rotacion);
  adelante.y = 0;
  if (adelante.lengthSq() < 1e-4) adelante.set(0, 0, 1);
  return adelante.normalize();
}

/** Cámara con memoria: suaviza la pose y estima la velocidad del vehículo con la diferencia de posición entre cuadros. */
export class CamaraSeguimiento {
  readonly posicion = new Vector3(0, 3, -7);
  readonly mira = new Vector3();
  /** true con un vehículo con propulsor: cámara de vuelo. Se fija al entrar a la prueba. */
  vuelo = false;
  /** Veces la distancia de siempre (1 = la de siempre): la fija `Escena` para que un vehículo alto quepa en la zona libre (`factorAlejar`). */
  alejar = 1;
  /** Cuánto se sube la mira (y la cámara con ella), en m, cuando el centro del vehículo queda más alto que la mira de siempre (un brazo levantado). */
  elevarMiraM = 0;
  private previa: Vector3 | null = null;
  private readonly velocidad = new Vector3();
  private readonly rumbo = new Vector3(0, 0, 1);

  /** Al entrar a la prueba o al reaparecer: sin memoria. */
  reiniciar(vuelo: boolean): void {
    this.vuelo = vuelo;
    this.previa = null;
    this.velocidad.set(0, 0, 0);
    this.posicion.set(0, 3, -7);
    this.alejar = 1;
    this.elevarMiraM = 0;
  }

  /** La pose con la mira subida `elevarMiraM` y la cámara alejada `alejar` veces de la mira, en la misma dirección. */
  private ajustar(pose: PoseCamara): PoseCamara {
    if (this.alejar === 1 && this.elevarMiraM === 0) return pose;
    const mira = pose.mira.clone();
    mira.y += this.elevarMiraM;
    const posicion = pose.posicion.clone();
    posicion.y += this.elevarMiraM;
    posicion.sub(mira).multiplyScalar(this.alejar).add(mira);
    posicion.y = Math.max(posicion.y, CAMARA.alturaMinimaM);
    return { posicion, mira };
  }

  actualizar(posicion: Vector3, rotacion: Quaternion, dt: number, alinear = false): void {
    const rumboChasis = rumboDeChasis(rotacion);
    if (!this.vuelo) {
      const pose = this.ajustar(poseCarro(posicion, rumboChasis));
      const k = alinear ? 1 : 1 - Math.exp(-dt * 4);
      this.posicion.lerp(pose.posicion, k);
      this.mira.copy(pose.mira);
      return;
    }
    // Velocidad estimada con la posición (el contrato de física no la entrega al render).
    if (alinear || !this.previa || dt <= 0) this.velocidad.set(0, 0, 0);
    else {
      const salto = posicion.distanceTo(this.previa);
      if (salto > 200 * Math.max(dt, 1 / 60)) this.velocidad.set(0, 0, 0);
      else this.velocidad.lerp(posicion.clone().sub(this.previa).divideScalar(dt), 1 - Math.exp(-dt * 8));
    }
    this.previa = (this.previa ?? new Vector3()).copy(posicion);
    // Rumbo: hacia donde va si se mueve en horizontal; si no, el del chasis.
    const horizontal = Math.hypot(this.velocidad.x, this.velocidad.z);
    const objetivo = horizontal > 3 ? new Vector3(this.velocidad.x / horizontal, 0, this.velocidad.z / horizontal) : rumboChasis;
    this.rumbo.lerp(objetivo, alinear ? 1 : 1 - Math.exp(-dt * 3));
    if (this.rumbo.lengthSq() < 1e-6) this.rumbo.copy(rumboChasis);
    this.rumbo.normalize();
    const pose = this.ajustar(poseVuelo({ posicion, velocidad: this.velocidad, rumbo: this.rumbo }));
    const k = alinear ? 1 : 1 - Math.exp(-dt * (4 + this.velocidad.length() * 0.04));
    this.posicion.lerp(pose.posicion, k);
    this.mira.copy(pose.mira);
  }
}
