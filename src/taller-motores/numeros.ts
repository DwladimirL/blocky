// Taller de motores (F21) · el número de cada cilindro flotando sobre el motor en 3D: brilla cuando enciende y se apaga si duerme. Sale con la pestaña «Encendido».
import * as THREE from 'three';

const PUNTOS = 128;

export class Numeros {
  readonly grupo = new THREE.Group();
  /** Se guardan entre un motor y otro: hacerlas de nuevo obligaría a compilar. */
  private placas: THREE.Sprite[] = [];
  private readonly texturas = new Map<number, THREE.CanvasTexture>();
  private readonly token = (t: string) => getComputedStyle(document.documentElement).getPropertyValue(t).trim() || 'gray';
  private readonly despierto = new THREE.Color(this.token('--surface-raised'));
  private readonly enciende = new THREE.Color(this.token('--accent'));
  private readonly dormido = new THREE.Color(this.token('--line-strong'));
  private mide = 1;

  constructor() {
    this.grupo.visible = false;
  }

  armar(sitios: readonly { numero: number; p: THREE.Vector3 }[], mide: number): void {
    this.mide = mide;
    while (this.placas.length < sitios.length) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false, map: this.textura(1) }));
      s.renderOrder = 10;
      this.placas.push(s);
      this.grupo.add(s);
    }
    this.placas.forEach((s, i) => {
      const x = sitios[i];
      s.visible = x !== undefined;
      if (!x) return;
      s.position.copy(x.p);
      s.material.map = this.textura(x.numero);
      this.pintar(i, 0, false);
    });
  }

  /** `brillo`: de 0 a 1, lo cerca que está de su explosión. */
  pintar(i: number, brillo: number, duerme: boolean): void {
    const s = this.placas[i];
    if (!s) return;
    if (duerme) s.material.color.copy(this.dormido);
    else s.material.color.lerpColors(this.despierto, this.enciende, brillo);
    s.material.opacity = duerme ? 0.7 : 1;
    s.scale.setScalar(this.mide * (duerme ? 0.78 : 1 + 0.25 * brillo));
  }

  /** Un disco blanco con el número: el color se lo da el material, que cambia sin compilar nada. */
  private textura(n: number): THREE.CanvasTexture {
    const ya = this.texturas.get(n);
    if (ya) return ya;
    const l = document.createElement('canvas');
    l.width = l.height = PUNTOS;
    const g = l.getContext('2d')!;
    const m = PUNTOS / 2;
    g.fillStyle = 'white';
    g.strokeStyle = this.token('--ink');
    g.lineWidth = 7;
    g.beginPath();
    g.arc(m, m, m - 6, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.fillStyle = this.token('--ink');
    g.font = `700 ${n > 9 ? 66 : 80}px ${this.token('--font-data')}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(String(n), m, m + 5);
    const t = new THREE.CanvasTexture(l);
    t.colorSpace = THREE.SRGBColorSpace;
    this.texturas.set(n, t);
    return t;
  }
}
