// Nodo `render-escena` (F13, BL-T13-ARREGLOS, BL-F13-VIVO 7; `Agua.md` W4/W6, `Helice.md` HE5): la estela de la hélice y las burbujas del vehículo que se
// hunde. Puntos de `--agua-espuma` que se mueven en la CPU (pocos: como mucho `MAX_ESTELA` + `MAX_BURBUJAS`), con su cantidad por la calidad gráfica
// (`densidadEfectos` de BL-MJ-6; ninguno en el escalón más bajo). Solo dibujo: no toca la física ni el grafo (D-11).
import { BufferAttribute, BufferGeometry, Color, Group, Points, PointsMaterial } from 'three';
import type { Vec3 } from '../contratos/comunes';

/** Tope de puntos de la estela (todas las hélices juntas) y de las burbujas, con la calidad alta. */
export const MAX_ESTELA = 160;
export const MAX_BURBUJAS = 80;
/** Cuánto vive un punto de la estela, en s, y cuántos suelta una hélice por segundo a empuje pleno. */
export const VIDA_ESTELA_S = 1.6;
export const RITMO_ESTELA_POR_S = 90;
/** El empuje, en N, desde el que la estela sale entera (con menos, menos puntos). */
export const EMPUJE_ESTELA_PLENA_N = 300;
/** Burbujas por segundo con todo bajo el agua, y su subida en m/s. */
export const RITMO_BURBUJAS_POR_S = 40;
export const SUBIDA_BURBUJA_MS = 0.9;

/** Lo que la prueba pasa a los efectos en cada cuadro. */
export interface DatosEfectosAgua {
  /** La superficie del agua (calma) en m; null si el terreno no tiene agua. */
  nivelM: number | null;
  /** Cada hélice: centro en el mundo, empuje (N) y cuánto está bajo el agua (0–1). */
  helices: readonly { centro: Vec3 | null; empujeN: number; sumergida: number }[];
  /** El vehículo que se hunde: su centro y cuánto está bajo el agua; null si flota o no está en el agua. */
  hundido: { centro: Vec3; fraccion: number } | null;
}

/** Cuántos puntos caben con la densidad de la calidad (0–1): el tope por la densidad, redondeado; 0 en el escalón sin efectos. Pura. */
export function cantidadConDensidad(tope: number, densidad: number): number {
  if (!(densidad > 0)) return 0;
  return Math.max(0, Math.round(tope * Math.min(1, densidad)));
}

/** Cuántos puntos suelta en `dtS` un emisor de `ritmo` por segundo a la fracción `f` (0–1), con el resto acumulado. Pura. */
export function puntosASoltar(ritmo: number, f: number, dtS: number, resto: number): { soltar: number; resto: number } {
  const x = Math.max(0, ritmo * Math.min(1, Math.max(0, f)) * Math.max(0, dtS)) + resto;
  const soltar = Math.floor(x);
  return { soltar, resto: x - soltar };
}

/** xorshift32 con semilla fija: el mismo reparto en cada prueba. */
function azar(semilla: number): () => number {
  let s = semilla >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

/** Un conjunto de puntos con vida: posición, velocidad y edad. Se dibuja con `drawRange` (solo los vivos). */
class Nube {
  readonly puntos: Points<BufferGeometry, PointsMaterial>;
  private readonly pos: Float32Array;
  private readonly vel: Float32Array;
  private readonly edad: Float32Array;
  private readonly vida: Float32Array;
  vivos = 0;
  tope: number;

  constructor(
    readonly max: number,
    color: Color,
    tamanoM: number,
    nombre: string,
  ) {
    this.tope = max;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.edad = new Float32Array(max);
    this.vida = new Float32Array(max);
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(this.pos, 3));
    g.setDrawRange(0, 0);
    this.puntos = new Points(g, new PointsMaterial({ color, size: tamanoM, sizeAttenuation: true, transparent: true, opacity: 0.85, depthWrite: false }));
    this.puntos.name = nombre;
    this.puntos.frustumCulled = false;
    this.puntos.renderOrder = 6;
  }

  soltar(p: Vec3, v: Vec3, vidaS: number): void {
    if (this.vivos >= Math.min(this.tope, this.max)) return;
    const i = this.vivos++;
    this.pos.set(p, i * 3);
    this.vel.set(v, i * 3);
    this.edad[i] = 0;
    this.vida[i] = vidaS;
  }

  /** Mueve los vivos `dtS` y quita los que cumplieron su vida (o pasan `techoY`, la superficie). */
  avanzar(dtS: number, techoY: number | null): void {
    let i = 0;
    while (i < this.vivos) {
      this.edad[i]! += dtS;
      const b = i * 3;
      this.pos[b] = this.pos[b]! + this.vel[b]! * dtS;
      this.pos[b + 1] = this.pos[b + 1]! + this.vel[b + 1]! * dtS;
      this.pos[b + 2] = this.pos[b + 2]! + this.vel[b + 2]! * dtS;
      const fuera = this.edad[i]! >= this.vida[i]! || (techoY !== null && this.pos[b + 1]! >= techoY);
      if (fuera) {
        const u = --this.vivos;
        if (u !== i) {
          this.pos.copyWithin(b, u * 3, u * 3 + 3);
          this.vel.copyWithin(b, u * 3, u * 3 + 3);
          this.edad[i] = this.edad[u]!;
          this.vida[i] = this.vida[u]!;
        }
      } else i++;
    }
    // Con menos tope (bajó la calidad), los de más se van ya.
    if (this.vivos > this.tope) this.vivos = this.tope;
    this.puntos.geometry.setDrawRange(0, this.vivos);
    (this.puntos.geometry.getAttribute('position') as BufferAttribute).needsUpdate = true;
    this.puntos.visible = this.vivos > 0;
  }

  vaciar(): void {
    this.vivos = 0;
    this.puntos.geometry.setDrawRange(0, 0);
    this.puntos.visible = false;
  }

  /** La posición del punto `i` (para las pruebas). */
  posicion(i: number): Vec3 {
    return [this.pos[i * 3]!, this.pos[i * 3 + 1]!, this.pos[i * 3 + 2]!];
  }
}

/**
 * La estela y las burbujas. La escena pone `grupo` en la escena de la prueba, llama `fijarDensidad` con la calidad y `actualizar` en cada cuadro con los datos
 * de la prueba; `vaciar` al volver al taller.
 */
export class EfectosAgua {
  readonly grupo = new Group();
  readonly estela: Nube;
  readonly burbujas: Nube;
  private restoEstela = 0;
  private restoBurbujas = 0;
  private readonly r = azar(29);

  constructor(colorEspuma: Color) {
    this.estela = new Nube(MAX_ESTELA, colorEspuma, 0.12, 'estela-helice');
    this.burbujas = new Nube(MAX_BURBUJAS, colorEspuma, 0.16, 'burbujas');
    this.grupo.name = 'efectos-agua';
    this.grupo.add(this.estela.puntos, this.burbujas.puntos);
  }

  /** La densidad de efectos del escalón de calidad (0–1). */
  fijarDensidad(densidad: number): void {
    this.estela.tope = cantidadConDensidad(MAX_ESTELA, densidad);
    this.burbujas.tope = cantidadConDensidad(MAX_BURBUJAS, densidad);
  }

  /** Cuántos puntos se ven ahora (para las e2e y las pruebas). */
  get cantidad(): { estela: number; burbujas: number } {
    return { estela: this.estela.vivos, burbujas: this.burbujas.vivos };
  }

  actualizar(dtS: number, d: DatosEfectosAgua): void {
    const dt = Math.min(0.1, Math.max(0, dtS));
    const jit = (m: number) => (this.r() - 0.5) * 2 * m;
    // La estela: cada hélice bajo el agua que empuja suelta puntos en su centro; se abren un poco y suben despacio hasta la superficie.
    for (const h of d.helices) {
      if (!h.centro || !(h.sumergida > 0.05) || !(Math.abs(h.empujeN) > 1)) continue;
      const f = Math.min(1, Math.abs(h.empujeN) / EMPUJE_ESTELA_PLENA_N);
      const s = puntosASoltar(RITMO_ESTELA_POR_S, f, dt, this.restoEstela);
      this.restoEstela = s.resto;
      for (let k = 0; k < s.soltar; k++) {
        this.estela.soltar([h.centro[0] + jit(0.08), h.centro[1] + jit(0.08), h.centro[2] + jit(0.08)], [jit(0.35), 0.15 + this.r() * 0.2, jit(0.35)], VIDA_ESTELA_S);
      }
    }
    // Las burbujas: con el vehículo hundiéndose, suben desde alrededor de su centro hasta la superficie.
    if (d.hundido && d.hundido.fraccion > 0.2 && d.nivelM !== null) {
      const s = puntosASoltar(RITMO_BURBUJAS_POR_S, d.hundido.fraccion, dt, this.restoBurbujas);
      this.restoBurbujas = s.resto;
      const c = d.hundido.centro;
      for (let k = 0; k < s.soltar; k++) {
        this.burbujas.soltar([c[0] + jit(0.9), c[1] + jit(0.4), c[2] + jit(1.2)], [jit(0.05), SUBIDA_BURBUJA_MS * (0.7 + this.r() * 0.6), jit(0.05)], 8);
      }
    }
    this.estela.avanzar(dt, d.nivelM);
    this.burbujas.avanzar(dt, d.nivelM);
  }

  vaciar(): void {
    this.estela.vaciar();
    this.burbujas.vaciar();
    this.restoEstela = 0;
    this.restoBurbujas = 0;
  }
}
