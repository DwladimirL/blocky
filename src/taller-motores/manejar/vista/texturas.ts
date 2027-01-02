// Taller de motores (F21) · «Manejar»: las texturas de la pista y de la cabina, dibujadas aquí mismo con una semilla fija: salen siempre iguales y no se baja ninguna imagen.
import * as THREE from 'three';

/** Números al azar que salen siempre iguales. */
export function semilla(s: number): () => number {
  return () => {
    s = Math.imul(s ^ (s >>> 15), 2246822519) ^ Math.imul(s ^ (s >>> 13), 3266489917);
    s ^= s >>> 16;
    return (s >>> 0) / 4294967296;
  };
}

/** Ruido suave, de 0 a 1, que se repite en los bordes. */
export function ruido(w: number, h: number, celdas: number, r: () => number, octavas = 4): Float32Array {
  const o = new Float32Array(w * h);
  const suave = (t: number) => t * t * (3 - 2 * t);
  let amp = 1;
  let total = 0;
  for (let q = 0; q < octavas; q++, amp *= 0.5) {
    const cx = celdas * 2 ** q;
    const cy = Math.max(1, Math.round((cx * h) / w));
    const g = Float32Array.from({ length: cx * cy }, () => r());
    total += amp;
    for (let y = 0; y < h; y++) {
      const fy = (y / h) * cy;
      const y0 = Math.floor(fy);
      const sy = suave(fy - y0);
      const a = (y0 % cy) * cx;
      const b = ((y0 + 1) % cy) * cx;
      for (let x = 0; x < w; x++) {
        const fx = (x / w) * cx;
        const x0 = Math.floor(fx);
        const sx = suave(fx - x0);
        const x1 = (x0 + 1) % cx;
        o[y * w + x]! += amp * ((g[a + x0]! * (1 - sx) + g[a + x1]! * sx) * (1 - sy) + (g[b + x0]! * (1 - sx) + g[b + x1]! * sx) * sy);
      }
    }
  }
  for (let i = 0; i < o.length; i++) o[i]! /= total;
  return o;
}

type Lapiz = CanvasRenderingContext2D;
export function lienzo(w: number, h: number, pinta?: (x: Lapiz) => void, lee = false): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  pinta?.(c.getContext('2d', { willReadFrequently: lee })!);
  return c;
}
const puntos = (w: number, h: number, color: (i: number, d: Uint8ClampedArray, k: number) => void): HTMLCanvasElement =>
  lienzo(w, h, (x) => {
    const im = x.createImageData(w, h);
    for (let i = 0; i < w * h; i++) color(i, im.data, i * 4);
    x.putImageData(im, 0, 0);
  });

export function tex(c: HTMLCanvasElement, srgb = true, repite = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  if (repite) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** De alturas a hacia dónde mira cada punto (normal map). */
function relieve(alto: Float32Array, w: number, h: number, fuerza: number): HTMLCanvasElement {
  return puntos(w, h, (i, d, k) => {
    const x = i % w;
    const y = (i - x) / w;
    const dx = (alto[y * w + ((x + 1) % w)]! - alto[y * w + ((x + w - 1) % w)]!) * fuerza;
    const dy = (alto[((y + 1) % h) * w + x]! - alto[((y + h - 1) % h) * w + x]!) * fuerza;
    const l = 1 / Math.hypot(dx, dy, 1);
    d[k] = 127.5 - 127.5 * dx * l;
    // En la imagen la Y va hacia abajo.
    d[k + 1] = 127.5 + 127.5 * dy * l;
    d[k + 2] = 127.5 + 127.5 * l;
    d[k + 3] = 255;
  });
}

/** El grano del asfalto, de cerca: piedra de varios tamaños metida en brea. Cubre `GRANO_M` metros. */
export const GRANO_M = 2.25;
export function grano(): { mapa: THREE.Texture; normal: THREE.Texture } {
  const W = 512;
  const r = semilla(41);
  const alto = new Float32Array(W * W);
  const tono = new Float32Array(W * W);
  const nube = ruido(W, W, 9, r, 3);
  // Piedras de 4 a 14 mm, cada una con su color y redondeada.
  for (let n = 0; n < 15000; n++) {
    const a = r() * W;
    const b = r() * W;
    const q = 0.9 + 1.7 * r() ** 2;
    const t = (r() - 0.45) * 0.9;
    const t2 = Math.ceil(q);
    for (let j = -t2; j <= t2; j++)
      for (let i = -t2; i <= t2; i++) {
        const k = 1 - (i * i + j * j) / (q * q);
        if (k <= 0) continue;
        const p = ((Math.floor(b) + j + W) % W) * W + ((Math.floor(a) + i + W) % W);
        if (k * q < alto[p]!) continue;
        alto[p] = k * q;
        tono[p] = t;
      }
  }
  const mapa = puntos(W, W, (i, d, k) => {
    const v = 128 * (0.78 + 0.1 * alto[i]! + 0.36 * tono[i]! + 0.34 * (nube[i]! - 0.5) + 0.1 * (r() - 0.5));
    d[k] = v;
    d[k + 1] = v * 0.995;
    d[k + 2] = v * 0.98;
    d[k + 3] = 255;
  });
  return { mapa: tex(mapa), normal: tex(relieve(alto, W, W, 0.55), false) };
}

const grieta = (x: Lapiz, r: () => number, a: number, b: number, pasos: number, largo: number) => {
  const hacia = r() * 6.28;
  x.beginPath();
  x.moveTo(a, b);
  for (let j = 0; j < pasos; j++) {
    a += Math.cos(hacia) * largo + (r() - 0.5) * largo * 1.5;
    b += Math.sin(hacia) * largo + (r() - 0.5) * largo * 1.5;
    x.lineTo(a, b);
  }
  x.stroke();
};

/** Lo que le ha pasado al asfalto en `MANCHAS_M` metros: remiendos de otra mezcla, junta del centro, grietas selladas con brea y marcas de frenada. Gris medio es asfalto sin nada. */
export const MANCHAS_M = 72;
export function manchas(): THREE.Texture {
  const W = 512;
  const H = 2048;
  const r = semilla(73);
  const n = ruido(W, H, 3, r, 5);
  const c = puntos(W, H, (i, d, k) => {
    const u = (i % W) / W;
    const pasa = Math.exp(-(((u - 0.3) / 0.1) ** 2)) + Math.exp(-(((u - 0.7) / 0.1) ** 2));
    d[k] = d[k + 1] = d[k + 2] = 132 + 62 * (n[i]! - 0.5) - 10 * pasa + 3 * (r() - 0.5);
    d[k + 3] = 255;
  });
  const x = c.getContext('2d')!;
  const porM = H / MANCHAS_M;
  const ancho = W / 9;
  for (let q = 0; q < 11; q++) {
    const w = (1.1 + r() * 3.2) * ancho;
    const h = (1.5 + r() * 9) * porM;
    const a = r() > 0.5 ? W * 0.5 - w * (r() > 0.5 ? 1 : 0) : r() * (W - w);
    const b = r() * (H - h);
    x.fillStyle = r() > 0.35 ? `rgba(38,39,42,${0.22 + 0.34 * r()})` : `rgba(188,186,180,${0.1 + 0.16 * r()})`;
    x.fillRect(a, b, w, h);
    x.strokeStyle = 'rgba(22,22,24,.66)';
    x.lineWidth = 2.2;
    x.strokeRect(a, b, w, h);
  }
  x.strokeStyle = 'rgba(20,20,22,.72)';
  x.lineWidth = 2.6;
  x.beginPath();
  for (let y = 0; y <= H; y += 16) x.lineTo(W / 2 + Math.sin((y / H) * 12.566) * 1.6, y);
  x.stroke();
  x.lineCap = 'round';
  for (let k = 0; k < 34; k++) {
    x.strokeStyle = `rgba(18,18,20,${0.4 + r() * 0.4})`;
    x.lineWidth = 1 + r() * 2;
    grieta(x, r, r() * W, r() * H, 10, 9);
  }
  // Frenadas: dos huellas paralelas que aparecen, se marcan y se pierden.
  for (let k = 0; k < 9; k++) {
    const a = W * (0.12 + 0.55 * r());
    const b = r() * H * 0.8;
    const l = (9 + 20 * r()) * porM;
    const g = x.createLinearGradient(0, b, 0, b + l);
    const f = 0.14 + 0.28 * r();
    g.addColorStop(0, 'rgba(12,12,14,0)');
    g.addColorStop(0.3, `rgba(12,12,14,${f})`);
    g.addColorStop(0.8, `rgba(12,12,14,${f})`);
    g.addColorStop(1, 'rgba(12,12,14,0)');
    x.strokeStyle = g;
    x.lineWidth = 0.23 * ancho;
    const dobla = (r() - 0.5) * 50;
    for (const q of [0, 1.6 * ancho]) {
      x.beginPath();
      x.moveTo(a + q, b);
      x.quadraticCurveTo(a + q + dobla, b + l / 2, a + q + dobla * 0.4, b + l);
      x.stroke();
    }
  }
  return tex(c, false);
}

/** Losas de concreto: dos de ancho por una de largo, con su junta de brea. Cubre 9 por `LOSA_M` metros. */
export const LOSA_M = 6;
export function losas(): THREE.Texture {
  const W = 1024;
  const H = 682;
  const r = semilla(29);
  const n = ruido(W, H, 4, r, 5);
  const c = puntos(W, H, (i, d, k) => {
    const v = 130 + 50 * (n[i]! - 0.5) + 12 * (r() - 0.5);
    d[k] = v;
    d[k + 1] = v * 0.985;
    d[k + 2] = v * 0.94;
    d[k + 3] = 255;
  });
  const x = c.getContext('2d')!;
  x.fillStyle = 'rgba(28,27,26,.9)';
  x.fillRect(0, 0, W, 9);
  for (const a of [0.33, 0.66]) x.fillRect(W * a - 3, 0, 6, H);
  for (let k = 0; k < 15; k++) {
    x.strokeStyle = `rgba(40,38,36,${0.25 + r() * 0.35})`;
    x.lineWidth = 1 + r() * 2.5;
    grieta(x, r, r() * W, r() * H, 9, 17);
  }
  return tex(c);
}

/** Pintura blanca gastada: donde se fue, se ve el asfalto. */
export function pintura(): THREE.Texture {
  const W = 64;
  const H = 1024;
  const r = semilla(3);
  const n = ruido(W, H, 5, r, 4);
  return tex(
    puntos(W, H, (i, d, k) => {
      const v = 214 + (r() - 0.5) * 26;
      d[k] = d[k + 1] = v;
      d[k + 2] = v - 6;
      d[k + 3] = n[i]! + (r() - 0.5) * 0.34 > 0.27 ? 255 : 0;
    }),
  );
}

/** La raya de salida: cuadros de medio metro, con la pintura gastada por las llantas. */
export function cuadros(): THREE.Texture {
  const r = semilla(8);
  return tex(
    lienzo(1152, 128, (x) => {
      for (let i = 0; i < 18; i++)
        for (let j = 0; j < 2; j++) {
          x.fillStyle = (i + j) % 2 ? '#dddad2' : '#1c1c1d';
          x.fillRect(i * 64, j * 64, 64, 64);
        }
      for (let i = 0; i < 900; i++) {
        x.fillStyle = `rgba(70,70,70,${(0.1 + 0.25 * r()).toFixed(2)})`;
        x.fillRect(r() * 1152, r() * 128, 1 + 3 * r(), 4 + 16 * r());
      }
    }),
  );
}

/** El piano: rojo y blanco, con sus raspones de goma. */
export const PIANO_LARGO_M = 2.4;
export function piano(): THREE.Texture {
  const r = semilla(5);
  return tex(
    lienzo(64, 512, (x) => {
      x.fillStyle = '#d9d6cd';
      x.fillRect(0, 0, 64, 512);
      x.fillStyle = '#a92a20';
      x.fillRect(0, 0, 64, 256);
      for (let i = 0; i < 1500; i++) {
        x.fillStyle = `rgba(${r() > 0.5 ? '30,28,26' : '240,236,226'},${r() * 0.24})`;
        x.fillRect(r() * 64, r() * 512, 1 + r() * 8, 1 + r() * 20);
      }
    }),
  );
}

export function pasto(): THREE.Texture {
  const W = 512;
  const r = semilla(7);
  const n = ruido(W, W, 5, r, 4);
  const c = puntos(W, W, (i, d, k) => {
    const v = 0.72 + (n[i]! - 0.5) * 0.9 + (r() - 0.5) * 0.2;
    d[k] = 84 * v + 14 * n[i]!;
    d[k + 1] = 104 * v;
    d[k + 2] = 44 * v;
    d[k + 3] = 255;
  });
  const x = c.getContext('2d')!;
  for (let i = 0; i < 9000; i++) {
    const a = r() * W;
    const b = r() * W;
    x.strokeStyle = `hsla(${70 + r() * 32},${28 + r() * 26}%,${16 + r() * 26}%,.55)`;
    x.lineWidth = 0.8 + r();
    x.beginPath();
    x.moveTo(a, b);
    x.lineTo(a + (r() - 0.5) * 6, b - 4 - r() * 9);
    x.stroke();
  }
  return tex(c);
}

/** Lo recortado (hojas, pasto) con el color corrido hacia lo transparente: de lejos no le sale una orilla negra. */
function recortada(c: HTMLCanvasElement): THREE.DataTexture {
  const { width: w, height: h } = c;
  const { data } = c.getContext('2d')!.getImageData(0, 0, w, h);
  const medio = [0, 0, 0, 0];
  for (let i = 0; i < data.length; i += 4) if (data[i + 3]! > 200) for (let k = 0; k < 4; k++) medio[k]! += k === 3 ? 1 : data[i + k]!;
  for (let i = 0; i < data.length; i += 4) if (data[i + 3]! < 8) for (let k = 0; k < 3; k++) data[i + k] = medio[k]! / Math.max(1, medio[3]!);
  const t = new THREE.DataTexture(new Uint8Array(data.buffer), w, h);
  t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.flipY = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

export function mata(): THREE.Texture {
  const W = 128;
  const r = semilla(19);
  return recortada(
    lienzo(W, W, (x) => {
      for (let i = 0; i < 70; i++) {
        const a = 14 + r() * 100;
        const l = 40 + r() * 76;
        x.strokeStyle = `hsl(${68 + r() * 34},${30 + r() * 24}%,${20 + r() * 24}%)`;
        x.lineWidth = 1.6 + r() * 2;
        x.beginPath();
        x.moveTo(a, W);
        x.quadraticCurveTo(a + (r() - 0.5) * 14, W - l * 0.6, a + (r() - 0.5) * 46, W - l);
        x.stroke();
      }
    }, true),
  );
}

/** Un pino visto de lado, rama por rama. */
export function pino(s: number): THREE.Texture {
  const W = 512;
  const H = 1024;
  const r = semilla(s);
  return recortada(
    lienzo(W, H, (x) => {
      x.strokeStyle = '#2c231b';
      x.lineWidth = 15;
      x.beginPath();
      x.moveTo(W / 2, H);
      x.lineTo(W / 2, 90);
      x.stroke();
      // Lo tupido de adentro: pegado al tronco no se ve el cielo entre rama y rama.
      x.fillStyle = 'hsl(104,24%,8%)';
      x.beginPath();
      x.moveTo(W / 2, 84);
      for (const l of [1, -1])
        for (let i = 0; i <= 20; i++) {
          const f = l > 0 ? i / 20 : 1 - i / 20;
          x.lineTo(W / 2 + l * (4 + 92 * f ** 0.82), 84 + (H - 84 - 46) * f);
        }
      x.fill();
      const raya = (x0: number, y0: number, cx: number, cy: number, x1: number, y1: number) => {
        x.beginPath();
        x.moveTo(x0, y0);
        x.quadraticCurveTo(cx, cy, x1, y1);
        x.stroke();
      };
      for (let y = 70; y < H - 60; y += 6.5) {
        const f = (y - 60) / (H - 60);
        const w = (22 + 208 * f ** 0.82) * (0.74 + r() * 0.4);
        for (const l of [-1, 1])
          for (let q = 0; q < 2; q++) {
            const cae = 20 + 52 * f + r() * 26;
            const tono = 92 + r() * 40;
            const luz = 9 + r() * 11 + (l > 0 ? 5 : 0);
            x.strokeStyle = `hsl(${tono},${22 + r() * 16}%,${luz}%)`;
            x.lineWidth = 2 + r() * 2.4;
            const x1 = W / 2 + l * w * (0.75 + r() * 0.3);
            raya(W / 2, y, W / 2 + l * w * 0.5, y + cae * 0.3, x1, y + cae);
            const m = 5 + Math.floor(f * 13);
            for (let k = 0; k < m; k++) {
              const t = 0.2 + 0.8 * (k / m);
              const a = W / 2 + (x1 - W / 2) * t;
              const b = y + cae * t * (0.3 + 0.7 * t);
              x.lineWidth = 1.5 + r() * 1.6;
              x.strokeStyle = `hsl(${tono - 8 + r() * 16},${20 + r() * 20}%,${luz + (r() - 0.35) * 9}%)`;
              x.beginPath();
              x.moveTo(a, b);
              x.lineTo(a + l * (3 + r() * 15), b + 9 + r() * 24);
              x.stroke();
            }
          }
      }
    }, true),
  );
}

/** Un árbol de hoja ancha. */
export function haya(s: number, tono = 82): THREE.Texture {
  const W = 512;
  const H = 768;
  const r = semilla(s);
  return recortada(
    lienzo(W, H, (x) => {
      x.strokeStyle = '#3b3329';
      x.lineCap = 'round';
      x.lineWidth = 20;
      x.beginPath();
      x.moveTo(W / 2, H);
      x.lineTo(W / 2 + 8, H * 0.45);
      x.stroke();
      for (let i = 0; i < 9; i++) {
        x.lineWidth = 8 - i * 0.6;
        x.beginPath();
        x.moveTo(W / 2, H * (0.72 - i * 0.05));
        x.lineTo(W / 2 + (i % 2 ? 1 : -1) * (60 + r() * 110), H * (0.5 - i * 0.035));
        x.stroke();
      }
      const bolas = Array.from({ length: 26 }, () => {
        const a = r() * 6.28;
        const q = r() ** 0.6;
        return [W / 2 + Math.cos(a) * q * 170, H * 0.36 + Math.sin(a) * q * 200, 46 + r() * 52] as const;
      }).sort((a, b) => b[1] - a[1]);
      for (const [a, b, q] of bolas)
        for (let i = 0; i < 420; i++) {
          const an = r() * 6.28;
          const k = Math.sqrt(r()) * q;
          const py = b + Math.sin(an) * k;
          const luz = 14 + 17 * (1 - (py - b + q) / (2 * q)) + 8 * (1 - py / H) + r() * 8;
          x.fillStyle = `hsl(${tono + (r() - 0.5) * 26},${30 + r() * 20}%,${luz}%)`;
          x.beginPath();
          x.ellipse(a + Math.cos(an) * k, py, 2.4 + r() * 4, 1.6 + r() * 2.4, r() * 3, 0, 6.3);
          x.fill();
        }
    }, true),
  );
}

/** Cielo de tarde con nubes delgadas, en proyección equirectangular. El sol va en (0,615 · 0,385) de la imagen. */
export const SOL_EN = [0.615, 0.385] as const;
export function cielo(): THREE.Texture {
  const W = 1024;
  const H = 512;
  const r = semilla(88);
  const n = ruido(W, H, 6, r, 6);
  const n2 = ruido(W, H, 16, r, 5);
  const chico = puntos(W, H, (i, d, k) => {
    const x = i % W;
    const y = (i - x) / W;
    const e = 0.5 - y / H;
    const t = Math.max(0, e * 2);
    const s = Math.exp(-(((x / W - SOL_EN[0]) * 2) ** 2 + (y / H - SOL_EN[1]) ** 2) * 34);
    const h = Math.exp(-t * 5);
    const c = [122 + 106 * h + 74 * s, 162 + 62 * h + 40 * s, 208 + 22 * h + 8 * s];
    const est = Math.max(0, Math.min(1, (n[i]! * 0.72 + n2[i]! * 0.34 - 0.5) * 4.4)) * Math.min(1, t * 6) * 0.86;
    const nube = 214 + 34 * s + 48 * (n2[i]! - 0.5);
    const suelo = e < 0 ? Math.min(1, -e * 14) : 0;
    for (let q = 0; q < 3; q++) {
      const v = c[q]! + (nube + [6, 0, 2][q]! - c[q]!) * est;
      d[k + q] = v + ([66, 74, 54][q]! - v) * suelo;
    }
    d[k + 3] = 255;
  });
  const t = tex(
    lienzo(W * 2, H * 2, (x) => {
      x.imageSmoothingQuality = 'high';
      x.drawImage(chico, 0, 0, W * 2, H * 2);
      const [a, b] = [SOL_EN[0] * W * 2, SOL_EN[1] * H * 2];
      const g = x.createRadialGradient(a, b, 0, a, b, 90);
      g.addColorStop(0, 'rgba(255,252,240,1)');
      g.addColorStop(0.12, 'rgba(255,246,220,.95)');
      g.addColorStop(1, 'rgba(255,236,190,0)');
      x.fillStyle = g;
      x.fillRect(0, 0, W * 2, H * 2);
    }),
  );
  t.mapping = THREE.EquirectangularReflectionMapping;
  return t;
}

// — Cabina —
export function cuero(): THREE.Texture {
  const W = 512;
  const r = semilla(5);
  return tex(
    lienzo(W, W, (x) => {
      x.fillStyle = '#808080';
      x.fillRect(0, 0, W, W);
      for (let i = 0; i < 5200; i++) {
        const a = r() * W;
        const b = r() * W;
        const q = 3 + r() * 5;
        const g = x.createRadialGradient(a, b, 0, a, b, q);
        g.addColorStop(0, 'rgba(190,190,190,.5)');
        g.addColorStop(1, 'rgba(70,70,70,0)');
        x.fillStyle = g;
        x.fillRect(a - q, b - q, q * 2, q * 2);
      }
    }),
    false,
  );
}

export function carbono(): THREE.Texture {
  return tex(
    lienzo(64, 64, (x) => {
      for (let i = 0; i < 4; i++)
        for (let j = 0; j < 4; j++) {
          const v = (i + j) % 4 < 2;
          const g = v ? x.createLinearGradient(i * 16, 0, i * 16 + 16, 0) : x.createLinearGradient(0, j * 16, 0, j * 16 + 16);
          g.addColorStop(0, '#0c0d0f');
          g.addColorStop(0.5, v ? '#34383d' : '#202327');
          g.addColorStop(1, '#0c0d0f');
          x.fillStyle = g;
          x.fillRect(i * 16, j * 16, 16, 16);
        }
    }),
  );
}

/** Dónde va cada parte del guante en su lámina: desde dónde y cuánto mide, a lo ancho y a lo alto. */
export const GUANTE = { dorso: [0, 0, 0.5, 0.5], dedo: [0.5, 0, 0.5, 0.5], pulgar: [0, 0.5, 0.5, 0.5], puno: [0.5, 0.5, 0.25, 0.5], liso: [0.75, 0.5, 0.25, 0.5] } as const;
/** El guante: el lomo de tela clara, la palma de ante oscuro, sus costuras, los pliegues de cada nudillo y la sombra donde dos dedos se juntan. `hilo`: el color de las puntadas. */
export function guante(hilo: string): { mapa: THREE.Texture; normal: THREE.Texture } {
  const W = 512;
  const mota = ruido(W, W, 64, semilla(29), 2);
  const alto = new Float32Array(W * W);
  const c = new THREE.Color(hilo).lerp(new THREE.Color('#9aa0a8'), 0.35);
  const PUNTADA = [c.r, c.g, c.b].map((v) => 255 * v ** (1 / 2.2));
  const loma = (x: number, en: number, w: number) => Math.max(0, 1 - ((x - en) / w) ** 2);
  const entre = (a: number, b: number, x: number) => Math.min(1, Math.max(0, (x - a) / (b - a)));
  /** Una costura a `d` del centro, a lo largo de `l`: se hunde, y encima lleva sus puntadas. */
  const cose = (d: number, l: number, cada: number): [number, number] => [-0.9 * loma(d, 0, 0.022), Math.abs(d) < 0.012 && (l * cada) % 1 < 0.58 ? 1 : 0];
  const mapa = puntos(W, W, (i, d, k) => {
    const u = ((i % W) + 0.5) / W;
    const v = 1 - (Math.floor(i / W) + 0.5) / W;
    const parte = v < 0.5 ? (u < 0.5 ? 'dorso' : 'dedo') : u < 0.5 ? 'pulgar' : u < 0.75 ? 'puno' : 'liso';
    const [x0, y0, w, h] = GUANTE[parte];
    const [a, b] = [(u - x0) / w, (v - y0) / h];
    // De 0, en medio del lomo, a 1, en medio de la palma.
    const palma = 2 * Math.abs(((a - { dorso: 0, dedo: 0.5, pulgar: 0.75, puno: 0, liso: 0 }[parte] + 1.5) % 1) - 0.5);
    const tejido = 0.16 * Math.sin(u * W * 0.9) * Math.sin(v * W * 0.9) + 0.35 * (mota[i]! - 0.5);
    let [z, hila, claro, sombra] = [tejido, 0, 1 - entre(0.5, 0.52, palma), 1];
    const suma = ([s, t]: [number, number]) => {
      z += s;
      hila = Math.max(hila, t);
    };
    if (parte === 'dedo' || parte === 'pulgar') {
      suma(cose(palma - 0.5, b, parte === 'dedo' ? 34 : 26));
      // Los pliegues de los dos nudillos, solo en el lomo; y la yema, reforzada.
      for (const en of parte === 'dedo' ? [0.36, 0.66] : [0.56]) for (const s of [-0.028, 0, 0.028]) z -= 0.9 * loma(b, en + s, 0.011) * (1 - entre(0.3, 0.46, palma));
      const yema = parte === 'dedo' ? 0.84 : 0.8;
      if (claro) suma(cose((b - yema - 0.05 * palma) * 1.4, a, 22));
      claro *= 1 - entre(yema, yema + 0.01, b - 0.05 * palma);
      // Pegado a la palma y donde un dedo toca al otro entra menos luz.
      sombra = (0.5 + 0.5 * entre(0, parte === 'dedo' ? 0.14 : 0.25, b)) * (parte === 'dedo' ? 1 - 0.45 * loma(palma, 0.5, 0.24) : 1 - 0.3 * entre(0.35, 0.8, palma));
    } else if (parte === 'dorso') {
      suma(cose(palma - 0.56, b, 30));
      claro = 1 - entre(0.56, 0.58, palma);
      // Tres costuras que bajan de entre los dedos y se juntan hacia la muñeca; el lomo, acolchado entre ellas.
      const ancho = Math.sin(a * 2 * Math.PI);
      if (palma < 0.5) for (const s of [-0.5, 0, 0.5]) if (b > 0.3) suma(cose((ancho - s * (1.15 - 0.55 * b)) * 0.5, b, 30));
      z += 0.5 * claro * Math.cos(ancho * (1 + 0.9 * b) * 2 * Math.PI) ** 2;
      // Los pliegues de la muñeca.
      for (const en of [0.86, 0.91, 0.96]) z -= 0.8 * loma(b, en + 0.012 * Math.sin(a * 19), 0.016);
      sombra = (1 - 0.35 * entre(0.4, 0.9, palma)) * (1 - 0.25 * entre(0.8, 1, b));
    } else if (parte === 'puno') {
      // El resorte del puño, en canales; y su dobladillo.
      z += b < 0.82 ? 0.7 * Math.abs(Math.sin(a * 46 * Math.PI)) : 0;
      if (b > 0.8) suma(cose(b - 0.84, a, 60));
      claro = b < 0.82 ? 0.45 : 0.8;
      sombra = 0.7 + 0.3 * entre(0, 0.25, b);
    } else claro = 1;
    alto[i] = z;
    const t = (1 + 0.22 * (mota[i]! - 0.5) + 0.2 * Math.min(0, z)) * sombra;
    const suyo = [50 + 74 * claro, 52 + 77 * claro, 57 + 80 * claro];
    for (let q = 0; q < 3; q++) d[k + q] = hila ? PUNTADA[q]! * sombra : suyo[q]! * t;
    d[k + 3] = 255;
  });
  return { mapa: tex(mapa, true, false), normal: tex(relieve(alto, W, W, 0.9), false, false) };
}
