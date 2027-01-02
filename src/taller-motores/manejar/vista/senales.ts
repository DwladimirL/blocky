// Taller de motores (F21) · «Manejar»: las señales de la orilla, en 3D. Postes con reflejante, letreros de frenada, flechas de curva y arcos bajos: pasan pegadas y dan la velocidad
// (near-field optic flow). Van en tres dibujos para toda la vuelta y los espejos no las pintan.
import * as THREE from 'three';
import { orilla, type EnLaOrilla } from '../orilla';
import type { Pista } from '../pista';
import { UNIDADES, aconsejada, type Unidad } from '../unidades';
import * as X from './texturas';

/** Lo que ve la cámara de quien maneja y los espejos no. */
export const CAPA_SENALES = 2;
/** Lo libre bajo un arco, y el alto de su viga, en metros. */
const ARCO = { libre: 4.9, viga: 0.55 } as const;
const LETRERO = { ancho: 1.05, alto: 0.72, pie: 1.02 } as const;
/** El de velocidad aconsejada: más grande, para leerlo a tiempo. */
const CONSEJO = { ancho: 1.25, alto: 1.25, pie: 1.15 } as const;
/** Los reflejantes de la baranda: cada cuántos metros, y su tamaño. */
const OJO = { cadaM: 8, ancho: 0.05, alto: 0.1, largo: 0.05, en: 1.06 } as const;
const FLECHA = { ancho: 1.05, alto: 1.05, pie: 1.0 } as const;
const POSTE = { ancho: 0.12, grueso: 0.05, alto: 1.3 } as const;

interface Suelo {
  orilla(sM: number, lM: number): readonly number[];
}
type Color = readonly [number, number, number];

/** Junta cajas y planos con color y dibujo en una sola geometría. */
class Montador {
  private readonly P: number[] = [];
  private readonly N: number[] = [];
  private readonly U: number[] = [];
  private readonly C: number[] = [];
  private readonly I: number[] = [];

  /** Cuatro esquinas, en el orden en que se leen de frente; `uv`: de dónde a dónde del dibujo. */
  cara(e: readonly THREE.Vector3[], n: THREE.Vector3, c: Color, uv: readonly [number, number, number, number] = [0, 0, 0, 0]): void {
    const i = this.P.length / 3;
    const [u0, v0, u1, v1] = uv;
    const dibujo = [u0, v0, u1, v0, u1, v1, u0, v1];
    e.forEach((p, k) => {
      this.P.push(p.x, p.y, p.z);
      this.N.push(n.x, n.y, n.z);
      this.U.push(dibujo[k * 2]!, dibujo[k * 2 + 1]!);
      this.C.push(...c);
    });
    this.I.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  /** Una caja sin tapa de abajo, en el marco `M`. */
  caja(M: THREE.Matrix4, w: number, d: number, y0: number, y1: number, c: Color, dx = 0, uv: readonly [number, number, number, number] = [0, 0, 0, 0]): void {
    const [a, b] = [w / 2, d / 2];
    const p = (x: number, y: number, z: number) => new THREE.Vector3(x + dx, y, z).applyMatrix4(M);
    const n = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).transformDirection(M);
    this.cara([p(a, y0, -b), p(-a, y0, -b), p(-a, y1, -b), p(a, y1, -b)], n(0, 0, -1), c, uv);
    this.cara([p(-a, y0, b), p(a, y0, b), p(a, y1, b), p(-a, y1, b)], n(0, 0, 1), c, uv);
    this.cara([p(a, y0, b), p(a, y0, -b), p(a, y1, -b), p(a, y1, b)], n(1, 0, 0), c, uv);
    this.cara([p(-a, y0, -b), p(-a, y0, b), p(-a, y1, b), p(-a, y1, -b)], n(-1, 0, 0), c, uv);
    this.cara([p(a, y1, -b), p(-a, y1, -b), p(-a, y1, b), p(a, y1, b)], n(0, 1, 0), c, uv);
  }
  geometria(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    for (const [k, l, n] of [['position', this.P, 3], ['normal', this.N, 3], ['uv', this.U, 2], ['color', this.C, 3]] as const) g.setAttribute(k, new THREE.Float32BufferAttribute(l, n));
    g.setIndex(this.I);
    g.computeBoundingSphere();
    return g;
  }
}

/** Los letreros en un solo dibujo de 4 × 2 casillas: 150, 100, 50 y liso; flecha a la izquierda, a la derecha, franjas y liso. */
const CASILLA = { 150: [0, 1], 100: [1, 1], 50: [2, 1], liso: [3, 1], izq: [0, 0], der: [1, 0], franjas: [2, 0] } as const;
const casilla = (k: keyof typeof CASILLA): [number, number, number, number] => {
  const [i, j] = CASILLA[k];
  return [(i + 0.01) / 4, (j + 0.01) / 2, (i + 0.99) / 4, (j + 0.99) / 2];
};
function dibujo(): THREE.Texture {
  const L = 192;
  return X.tex(
    X.lienzo(L * 4, L * 2, (x) => {
      const en = (k: keyof typeof CASILLA, pinta: () => void) => {
        x.save();
        x.translate(CASILLA[k][0] * L, (1 - CASILLA[k][1]) * L);
        x.beginPath();
        x.rect(0, 0, L, L);
        x.clip();
        pinta();
        x.restore();
      };
      x.fillStyle = '#ffffff';
      x.fillRect(0, 0, L * 4, L * 2);
      for (const n of [150, 100, 50] as const)
        en(n, () => {
          x.fillStyle = '#f4f2ea';
          x.fillRect(0, 0, L, L);
          x.fillStyle = '#16171a';
          x.fillRect(0, 0, L, 9);
          x.fillRect(0, L - 9, L, 9);
          x.font = '700 104px "Barlow Semi Condensed", "Arial Narrow", sans-serif';
          x.textAlign = 'center';
          x.textBaseline = 'middle';
          x.fillText(String(n), L / 2, L / 2 - 20);
          // Una franja por cada 50 m: de lejos se cuentan antes de leerse.
          x.fillStyle = '#c8281e';
          for (let i = 0; i < n / 50; i++) x.fillRect(L / 2 + (i - (n / 50 - 1) / 2) * 44 - 15, L - 62, 30, 38);
        });
      for (const [k, s] of [['izq', -1], ['der', 1]] as const)
        en(k, () => {
          x.fillStyle = '#f4f2ea';
          x.fillRect(0, 0, L, L);
          x.fillStyle = '#c8281e';
          x.translate(L / 2, 0);
          x.scale(s, 1);
          x.beginPath();
          for (const [i, [a, b]] of ([[-60, 0], [4, 0], [66, L / 2], [4, L], [-60, L], [2, L / 2]] as const).entries()) i ? x.lineTo(a, b) : x.moveTo(a, b);
          x.fill();
        });
      en('franjas', () => {
        x.fillStyle = '#e8b21c';
        x.fillRect(0, 0, L, L);
        x.fillStyle = '#17181a';
        for (let i = -2; i < 5; i++) {
          x.beginPath();
          x.moveTo(i * 64, L);
          x.lineTo(i * 64 + 32, L);
          x.lineTo(i * 64 + 32 + L, 0);
          x.lineTo(i * 64 + L, 0);
          x.fill();
        }
      });
    }),
    true,
    false,
  );
}

/** Los números aconsejados, uno por casilla de una lámina de 4 por lado: negro sobre ámbar, y se vuelven a pintar si cambia la unidad. */
const LADO = 4;
function pintarConsejos(x: CanvasRenderingContext2D, velMs: readonly number[], u: Unidad): void {
  const L = x.canvas.width / LADO;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  velMs.forEach((v, i) => {
    x.save();
    x.translate((i % LADO) * L, Math.floor(i / LADO) * L);
    x.fillStyle = '#17181a';
    x.fillRect(0, 0, L, L);
    x.fillStyle = '#f2b41a';
    x.fillRect(L * 0.045, L * 0.045, L * 0.91, L * 0.91);
    x.fillStyle = '#17181a';
    x.font = `700 ${L * 0.56}px "Barlow Semi Condensed", "Arial Narrow", sans-serif`;
    x.fillText(String(aconsejada(v, u)), L / 2, L * 0.43);
    x.font = `600 ${L * 0.19}px "Barlow Semi Condensed", "Arial Narrow", sans-serif`;
    x.fillText(UNIDADES[u].nombre, L / 2, L * 0.79);
    x.restore();
  });
}

/** Dónde queda y hacia dónde mira: su Z va con la pista. */
function marco(pista: Pista, suelo: Suelo, o: EnLaOrilla, gira = 0): THREE.Matrix4 {
  const [x, y, z] = suelo.orilla(o.sM, o.xM) as [number, number, number];
  return new THREE.Matrix4().makeRotationY(pista.punto(o.sM).rumbo + gira).setPosition(x, y, z);
}

export class Senales {
  readonly grupo = new THREE.Group();
  readonly cosas: readonly EnLaOrilla[];
  private readonly suelta: { dispose(): void }[] = [];
  private readonly consejos: readonly EnLaOrilla[];
  private readonly lamina = X.lienzo(LADO * 192, LADO * 192);
  private readonly tLamina = X.tex(this.lamina, true, false);
  private unidad: Unidad | null = null;

  constructor(pista: Pista, suelo: Suelo, sobre: (sM: number, lM: number) => readonly number[]) {
    this.cosas = orilla(pista);
    const t = dibujo();
    const m = new THREE.MeshStandardMaterial({ map: t, vertexColors: true, roughness: 0.55, envMapIntensity: 0.8 });
    this.suelta.push(t, m);
    const BLANCO: Color = [0.86, 0.86, 0.84];
    const GRIS: Color = [0.34, 0.36, 0.37];
    const LISO = casilla('liso');

    // — Un poste, repetido —
    const uno = new Montador();
    const I = new THREE.Matrix4();
    uno.caja(I, POSTE.ancho, POSTE.grueso, -0.3, POSTE.alto, BLANCO, 0, LISO);
    uno.caja(I, POSTE.ancho + 0.006, POSTE.grueso + 0.006, POSTE.alto - 0.3, POSTE.alto - 0.07, [0.03, 0.03, 0.035], 0, LISO);
    uno.caja(I, POSTE.ancho * 0.62, POSTE.grueso + 0.014, POSTE.alto - 0.25, POSTE.alto - 0.12, [2.1, 0.62, 0.06], 0, LISO);
    const postes = this.cosas.filter((o) => o.clase === 'poste');
    const p = new THREE.InstancedMesh(uno.geometria(), m, postes.length);
    postes.forEach((o, i) => p.setMatrixAt(i, marco(pista, suelo, o)));
    p.computeBoundingSphere();
    this.suelta.push(p, p.geometry);

    // — Letreros y flechas en una malla, y los arcos en otra: dan sombra en el asfalto y también se ven por los espejos —
    const g = new Montador();
    const arcos = new Montador();
    for (const o of this.cosas) {
      if (o.clase === 'letrero' || o.clase === 'flecha') {
        const d = o.clase === 'letrero' ? LETRERO : FLECHA;
        // Mira a quien viene, un poco hacia el asfalto.
        const M = marco(pista, suelo, o, Math.sign(o.xM) * 0.22);
        const cual = o.clase === 'letrero' ? casilla(o.dice as 150 | 100 | 50) : casilla(o.dice > 0 ? 'izq' : 'der');
        for (const q of o.clase === 'letrero' ? [-1, 1] : [0]) g.caja(M, 0.06, 0.05, -0.4, d.pie, GRIS, q * 0.36, LISO);
        const [a, y0, y1] = [d.ancho / 2, d.pie, d.pie + d.alto];
        const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyMatrix4(M);
        g.cara([v(a, y0, -0.03), v(-a, y0, -0.03), v(-a, y1, -0.03), v(a, y1, -0.03)], new THREE.Vector3(0, 0, -1).transformDirection(M), [0.92, 0.92, 0.92], cual);
        g.cara([v(-a, y0, -0.02), v(a, y0, -0.02), v(a, y1, -0.02), v(-a, y1, -0.02)], new THREE.Vector3(0, 0, 1).transformDirection(M), GRIS, LISO);
      } else if (o.clase === 'arco') {
        const M = new THREE.Matrix4().makeRotationY(pista.punto(o.sM).rumbo).setPosition(...(sobre(o.sM, 0) as [number, number, number]));
        const fuera = pista.paredM(o.sM) + 0.75;
        for (const q of [-1, 1]) arcos.caja(M, 0.26, 0.26, -1.4, ARCO.libre + ARCO.viga, GRIS, q * fuera, LISO);
        arcos.caja(M, 2 * fuera, 0.3, ARCO.libre, ARCO.libre + ARCO.viga, [0.9, 0.9, 0.9], 0, casilla('franjas'));
      }
    }
    // — Las velocidades aconsejadas, con su propia lámina —
    this.consejos = this.cosas.filter((o) => o.clase === 'consejo').slice(0, LADO * LADO);
    const c = new Montador();
    this.consejos.forEach((o, i) => {
      const M = marco(pista, suelo, o, Math.sign(o.xM) * 0.2);
      const [a, y0, y1] = [CONSEJO.ancho / 2, CONSEJO.pie, CONSEJO.pie + CONSEJO.alto];
      for (const q of [-1, 1]) g.caja(M, 0.07, 0.06, -0.4, y1 - 0.05, GRIS, q * 0.42, LISO);
      const v = (x: number, y: number) => new THREE.Vector3(x, y, -0.045).applyMatrix4(M);
      const [u, w] = [(i % LADO) / LADO, 1 - (Math.floor(i / LADO) + 1) / LADO];
      c.cara([v(a, y0), v(-a, y0), v(-a, y1), v(a, y1)], new THREE.Vector3(0, 0, -1).transformDirection(M), [1, 1, 1], [u + 0.002, w + 0.002, u + 1 / LADO - 0.002, w + 1 / LADO - 0.002]);
    });
    const mc = new THREE.MeshStandardMaterial({ map: this.tLamina, vertexColors: true, roughness: 0.5, envMapIntensity: 0.8 });
    const aviso = new THREE.Mesh(c.geometria(), mc);
    this.suelta.push(aviso.geometry, mc, this.tLamina);
    this.enUnidad('kmh');

    // — Los ojos de la baranda: un punto claro a la altura de la vista cada 8 m, que es lo que más cuenta la velocidad de reojo —
    const ojo = new Montador();
    ojo.caja(I, OJO.ancho, OJO.largo, 0, OJO.alto, [1, 1, 1], 0, LISO);
    const van: [number, number][] = [];
    for (let s = 0; s + OJO.cadaM / 2 < pista.largoM; s += OJO.cadaM) if (!['tunel', 'puente'].includes(pista.en(s).lugar)) for (const q of [1, -1]) van.push([s, q]);
    const ojos = new THREE.InstancedMesh(ojo.geometria(), m, van.length);
    const pone = new THREE.Color();
    van.forEach(([s, q], i) => {
      const D = pista.paredM(s);
      const [x, , z] = sobre(s, (D - 0.03) * q) as [number, number, number];
      ojos.setMatrixAt(i, new THREE.Matrix4().makeRotationY(pista.punto(s).rumbo).setPosition(x, suelo.orilla(s, D * q)[1]! + OJO.en, z));
      // Ámbar a la izquierda y blanco a la derecha.
      ojos.setColorAt(i, q > 0 ? pone.setRGB(2.1, 0.75, 0.08) : pone.setRGB(1.7, 1.7, 1.6));
    });
    ojos.computeBoundingSphere();
    this.suelta.push(ojos, ojos.geometry);

    const s = new THREE.Mesh(g.geometria(), m);
    const altos = new THREE.Mesh(arcos.geometria(), m);
    altos.castShadow = true;
    this.suelta.push(s.geometry, altos.geometry);
    for (const o of [p, s, aviso, ojos]) o.layers.set(CAPA_SENALES);
    for (const o of [p, s, aviso, ojos, altos]) {
      o.receiveShadow = true;
      this.grupo.add(o);
    }
  }

  /** Vuelve a pintar los números aconsejados, si se leen en otra unidad. */
  enUnidad(u: Unidad): void {
    if (u === this.unidad) return;
    this.unidad = u;
    pintarConsejos(this.lamina.getContext('2d')!, this.consejos.map((o) => o.dice), u);
    this.tLamina.needsUpdate = true;
  }

  soltar(): void {
    this.grupo.removeFromParent();
    for (const x of this.suelta) x.dispose();
  }
}
