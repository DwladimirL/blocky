// BL-T13-AGUA: medidas de D-118 y D-123 para la flotación por 8 puntos (src/fisica/agua.ts), con un integrador de cuerpo rígido propio de la prueba (sin Rapier).
import { describe, expect, it } from 'vitest';
import { Quaternion, Vector3 } from 'three';
import { alturaOla, OLEAJE_CALMA, velocidadVerticalOla, type Oleaje } from '../../../src/contratos/clima';
import type { ElementoMundo } from '../../../src/contratos/mundo';
import { elementoBienFormado } from '../../../src/contratos/mundo';
import { oleajeBienFormado } from '../../../src/contratos/clima';
import { BARCO_MADERA_EJEMPLO } from '../../../src/contratos/ejemplos/f13';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { cargarCatalogo } from '../../../src/catalogo';
import { densidadMedioEn, fuerzasAgua, muestreoDePieza, puntosLocales, type MundoAgua, type MuestreoPieza, type PiezaEnAgua } from '../../../src/fisica/agua';
import { masaKg } from '../../../src/vehiculo/geometria';
import { AGUA_LAGO, AGUA_MAR, ESCENARIOS_DE_AGUA, LAGO, MAR, OLEAJE_MAR_POR_DEFECTO } from '../../../src/mundo/escenarios';

const catalogo = cargarCatalogo();
const def = (t: string) => catalogo.obtener(t);
const G = 9.81;
const DT = 1 / 60;

/** Agua de prueba: 200 × 200 m, 20 m de hondo, superficie en Y = 0. */
const aguaPrueba = (extra: Partial<ElementoMundo['agua']> = {}): ElementoMundo => ({
  id: 'agua', tipo: 'agua', posicion: [0, -10, 0], medidas: [200, 20, 200], rotacion: [0, 0, 0], friccion: 0, agua: { nivelM: 0, ...extra },
});

interface Parte { uid: string; muestreo: MuestreoPieza; offset: Vector3; masa: number; medidas: Vector3 }

/** Un cuerpo rígido hecho de las piezas de un grafo (todas unidas fijas): masa, centro de masa y tensor de inercia diagonal (cajas + Steiner). */
class Cuerpo {
  partes: Parte[] = [];
  masa = 0;
  inercia = new Vector3();
  pos = new Vector3();
  q = new Quaternion();
  v = new Vector3();
  w = new Vector3();
  constructor(grafo: GrafoVehiculo) {
    const com = new Vector3();
    const tmp: { p: (typeof grafo.piezas)[number]; m: number }[] = [];
    for (const p of grafo.piezas) {
      const d = def(p.tipo)!;
      const m = masaKg(d, p);
      tmp.push({ p, m });
      com.addScaledVector(new Vector3(...p.posicion), m);
      this.masa += m;
    }
    com.divideScalar(this.masa);
    for (const { p, m } of tmp) {
      const d = def(p.tipo)!;
      const mu = muestreoDePieza(d, p)!;
      const off = new Vector3(...p.posicion).sub(com);
      const [a, b, c] = mu.medidas;
      this.inercia.x += (m * (b * b + c * c)) / 12 + m * (off.y ** 2 + off.z ** 2);
      this.inercia.y += (m * (a * a + c * c)) / 12 + m * (off.x ** 2 + off.z ** 2);
      this.inercia.z += (m * (a * a + b * b)) / 12 + m * (off.x ** 2 + off.y ** 2);
      this.partes.push({ uid: p.uid, muestreo: mu, offset: off, masa: m, medidas: new Vector3(a, b, c) });
    }
  }
  piezasEnAgua(): PiezaEnAgua[] {
    return this.partes.map((pt) => ({
      uid: pt.uid,
      muestreo: pt.muestreo,
      posicion: pt.offset.clone().applyQuaternion(this.q).add(this.pos).toArray() as [number, number, number],
      rotacion: { x: this.q.x, y: this.q.y, z: this.q.z, w: this.q.w },
      velocidadLineal: this.v.toArray() as [number, number, number],
      velocidadAngular: this.w.toArray() as [number, number, number],
      centroCuerpo: this.pos.toArray() as [number, number, number],
    }));
  }
  /** Un paso de Euler semiimplícito con gravedad y las fuerzas del agua. Devuelve la fracción sumergida del volumen total. */
  paso(mundo: MundoAgua): number {
    const fs = fuerzasAgua(this.piezasEnAgua(), mundo);
    const F = new Vector3(0, -this.masa * G, 0);
    const T = new Vector3();
    let vSum = 0;
    let vTot = 0;
    for (const f of fs) {
      F.add(new Vector3(...f.fuerza));
      T.add(new Vector3(...f.par));
      vSum += f.volumenSumergidoM3;
    }
    for (const pt of this.partes) vTot += pt.muestreo.volumenM3;
    this.v.addScaledVector(F, DT / this.masa);
    // Par al marco del cuerpo, con el término giroscópico.
    const qi = this.q.clone().invert();
    const tb = T.applyQuaternion(qi);
    const wb = this.w.clone().applyQuaternion(qi);
    const Iw = new Vector3(this.inercia.x * wb.x, this.inercia.y * wb.y, this.inercia.z * wb.z);
    tb.sub(wb.clone().cross(Iw));
    wb.add(new Vector3(tb.x / this.inercia.x, tb.y / this.inercia.y, tb.z / this.inercia.z).multiplyScalar(DT));
    this.w.copy(wb.applyQuaternion(this.q));
    this.pos.addScaledVector(this.v, DT);
    const ang = this.w.length() * DT;
    if (ang > 0) this.q.premultiply(new Quaternion().setFromAxisAngle(this.w.clone().normalize(), ang)).normalize();
    return vSum / vTot;
  }
  /** Lo más bajo del casco (caja de cada pieza sin girar, sirve sin escora). */
  fondoY(): number {
    return Math.min(...this.partes.map((pt) => this.pos.y + pt.offset.y - pt.medidas.y / 2));
  }
  escoraGrados(): number {
    const arriba = new Vector3(0, 1, 0).applyQuaternion(this.q);
    return (Math.acos(Math.min(1, arriba.y)) * 180) / Math.PI;
  }
}

const cubo = (material: 'madera' | 'acero'): GrafoVehiculo => ({
  nombre: 'Cubo',
  piezas: [{ uid: 'c', tipo: 'bloque', posicion: [0, 0, 0], rotacion: [0, 0, 0], enGrilla: false, material, parametros: { escala: [2, 2, 2], ahusado: 0, densidadKgM3: 200 } }],
  uniones: [],
  cables: [],
  controles: [],
});

const simular = (c: Cuerpo, mundo: (t: number) => MundoAgua, segundos: number, cada?: (t: number, frac: number) => void) => {
  const n = Math.round(segundos / DT);
  for (let i = 0; i < n; i++) {
    const t = i * DT;
    const fr = c.paso(mundo(t));
    cada?.(t + DT, fr);
  }
};

describe('BL-T13-AGUA · puntos de muestreo', () => {
  it('8 puntos por pieza, en los octantes de la caja encogida al volumen real', () => {
    const m: MuestreoPieza = { centroLocal: [0, 0, 0], medidas: [1, 1, 1], volumenM3: 0.125 };
    const ps = puntosLocales(m);
    expect(ps).toHaveLength(8);
    // Caja encogida a 0,5 m de lado: octantes a ±0,125 m.
    for (const p of ps) for (const c of p) expect(Math.abs(c)).toBeCloseTo(0.125, 9);
  });

  it('un cubo bajo el agua recibe ρ·g·V de empuje; fuera del agua, nada', () => {
    const m: MuestreoPieza = { centroLocal: [0, 0, 0], medidas: [1, 1, 1], volumenM3: 1 };
    const base = { uid: 'c', muestreo: m, rotacion: { x: 0, y: 0, z: 0, w: 1 }, velocidadLineal: [0, 0, 0] as [number, number, number], velocidadAngular: [0, 0, 0] as [number, number, number] };
    const mundo: MundoAgua = { aguas: [aguaPrueba()], tiempoS: 0 };
    const [hondo] = fuerzasAgua([{ ...base, posicion: [0, -5, 0] }], mundo);
    expect(hondo!.fuerza[1]).toBeCloseTo(1000 * G, 6);
    expect(hondo!.fraccionSumergida).toBe(1);
    const [fuera] = fuerzasAgua([{ ...base, posicion: [0, 5, 0] }], mundo);
    expect(fuera!.fuerza).toEqual([0, 0, 0]);
    expect(fuera!.puntos).toHaveLength(0);
    const [lejos] = fuerzasAgua([{ ...base, posicion: [500, -5, 0] }], mundo);
    expect(lejos!.densidadFluidoKgM3).toBeNull();
  });

  it('el empuje crece sin saltos al hundir el cubo (transición lineal en la celda)', () => {
    const m: MuestreoPieza = { centroLocal: [0, 0, 0], medidas: [1, 1, 1], volumenM3: 1 };
    let antes = -1;
    let saltoMax = 0;
    for (let y = 1; y >= -1; y -= 0.01) {
      const [f] = fuerzasAgua([{ uid: 'c', muestreo: m, posicion: [0, y, 0], rotacion: { x: 0, y: 0, z: 0, w: 1 }, velocidadLineal: [0, 0, 0], velocidadAngular: [0, 0, 0] }], { aguas: [aguaPrueba()], tiempoS: 0 });
      if (antes >= 0) saltoMax = Math.max(saltoMax, f!.fuerza[1] - antes);
      antes = f!.fuerza[1];
    }
    // 1 cm de más hunde 0,01 m³: ~98 N, nunca un escalón de una celda entera (1 226 N).
    expect(saltoMax).toBeLessThan(1000 * G * 0.01 * 1.01);
  });

  it('la densidad del medio en un punto: agua bajo la superficie, aire arriba (para aletas y cohete)', () => {
    const mundo: MundoAgua = { aguas: [aguaPrueba({ densidadKgM3: 1025 })], tiempoS: 0 };
    expect(densidadMedioEn([0, -1, 0], mundo, 1.225)).toBe(1025);
    expect(densidadMedioEn([0, 1, 0], mundo, 1.225)).toBe(1.225);
    expect(densidadMedioEn([500, -1, 0], mundo, 1.225)).toBe(1.225);
  });

  it('la superficie que usa la física es la de alturaOla y velocidadVerticalOla del contrato', () => {
    const o: Oleaje = { alturaM: 1, longitudM: 20, direccionGrados: 30 };
    const mundo = (t: number): MundoAgua => ({ aguas: [aguaPrueba({ conOleaje: true })], oleaje: o, tiempoS: t });
    for (const [x, z, t] of [[0, 0, 0], [3.3, -7.1, 2.4], [12, 5, 9.7]] as const) {
      const y = alturaOla(x, z, t, o);
      expect(densidadMedioEn([x, y - 1e-6, z], mundo(t), 1)).toBe(1000);
      expect(densidadMedioEn([x, y + 1e-6, z], mundo(t), 1)).toBe(1);
      // Un punto quieto bajo la superficie: el arrastre es contra la velocidad vertical de la ola.
      const m: MuestreoPieza = { centroLocal: [0, 0, 0], medidas: [0.1, 0.1, 0.1], volumenM3: 0.001 };
      const [f] = fuerzasAgua([{ uid: 'p', muestreo: m, posicion: [x, y - 2, z], rotacion: { x: 0, y: 0, z: 0, w: 1 }, velocidadLineal: [0, 0, 0], velocidadAngular: [0, 0, 0] }], mundo(t));
      const vOla = velocidadVerticalOla(x, z, t, o);
      expect(Math.sign(f!.fuerza[1] - 1000 * G * 0.001)).toBe(Math.sign(vOla));
    }
  });
});

describe('BL-T13-AGUA · medidas de D-118 (agua)', () => {
  it('un cubo de madera de 1 m flota con calado 0,60 m ± 5 %', () => {
    const c = new Cuerpo(cubo('madera'));
    expect(c.masa).toBeCloseTo(600, 6);
    c.pos.set(0, 0.3, 0); // suelto desde arriba del agua
    simular(c, (t) => ({ aguas: [aguaPrueba()], tiempoS: t }), 20);
    const calado = 0 - c.fondoY();
    expect(Math.abs(calado - 0.6) / 0.6).toBeLessThan(0.05);
    expect(Math.abs(c.v.y)).toBeLessThan(0.05); // quieto (el cabeceo lento que queda es de milímetros)
    console.info(`[BL-T13-AGUA] cubo de madera de 1 m: calado ${calado.toFixed(4)} m a los 20 s`);
  });

  it('un cubo de acero de 1 m se hunde', () => {
    const c = new Cuerpo(cubo('acero'));
    c.pos.set(0, 0, 0);
    let fr = 0;
    simular(c, (t) => ({ aguas: [aguaPrueba()], tiempoS: t }), 3, (_t, f) => (fr = f));
    expect(c.pos.y + 0.5).toBeLessThan(0); // la cara de arriba quedó bajo el agua
    expect(c.v.y).toBeLessThan(-0.5); // y sigue bajando
    expect(fr).toBe(1);
  });

  it('el barco de madera de 8 piezas escorado 20° vuelve a menos de 2° en 10 s', () => {
    const c = new Cuerpo(BARCO_MADERA_EJEMPLO);
    // En su línea de agua (calado 0,3 m de 0,5 m: el centro 0,05 m sobre la superficie), escorado 20° sobre su eje largo (Z).
    c.pos.set(0, 0.05, 0);
    c.q.setFromAxisAngle(new Vector3(0, 0, 1), (20 * Math.PI) / 180);
    expect(c.escoraGrados()).toBeCloseTo(20, 6);
    simular(c, (t) => ({ aguas: [aguaPrueba()], tiempoS: t }), 10);
    console.info(`[BL-T13-AGUA] barco escorado 20° → ${c.escoraGrados().toFixed(3)}° a los 10 s`);
    expect(c.escoraGrados()).toBeLessThan(2);
  });

  it('en calma el oleaje no cambia nada: Mar en calma = sin oleaje, y el Lago ignora cualquier oleaje', () => {
    const correr = (agua: ElementoMundo, oleaje?: Oleaje) => {
      const c = new Cuerpo(BARCO_MADERA_EJEMPLO);
      c.pos.set(0, 0.05, 0);
      c.q.setFromAxisAngle(new Vector3(0, 0, 1), 0.2);
      const traza: number[] = [];
      simular(c, (t) => ({ aguas: [agua], oleaje, tiempoS: t }), 5, () => traza.push(c.pos.x, c.pos.y, c.pos.z, c.q.x, c.q.y, c.q.z, c.q.w));
      return traza;
    };
    const mar = aguaPrueba({ conOleaje: true });
    const lago = aguaPrueba();
    const sin = correr(mar);
    expect(correr(mar, OLEAJE_CALMA)).toEqual(sin);
    expect(correr(lago)).toEqual(sin);
    expect(correr(lago, { alturaM: 1, longitudM: 20, direccionGrados: 0 })).toEqual(sin);
  });

  it('con oleaje de 1 m y 20 m, el barco sube y baja con las olas 60 s sin hundirse ni salir del agua', () => {
    const o: Oleaje = { alturaM: 1, longitudM: 20, direccionGrados: 0 };
    const c = new Cuerpo(BARCO_MADERA_EJEMPLO);
    c.pos.set(0, 0.05 + alturaOla(0, 0, 0, o), 0);
    let frMin = 1;
    let frMax = 0;
    const ys: number[] = [];
    const olas: number[] = [];
    simular(c, (t) => ({ aguas: [aguaPrueba({ conOleaje: true })], oleaje: o, tiempoS: t }), 60, (t, fr) => {
      frMin = Math.min(frMin, fr);
      frMax = Math.max(frMax, fr);
      ys.push(c.pos.y);
      olas.push(alturaOla(c.pos.x, c.pos.z, t, o));
    });
    // Correlación entre la altura del barco y la de la ola bajo él (después de 5 s de arranque).
    const a = ys.slice(300);
    const b = olas.slice(300);
    const media = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
    const ma = media(a);
    const mb = media(b);
    let sab = 0, saa = 0, sbb = 0;
    for (let i = 0; i < a.length; i++) {
      sab += (a[i]! - ma) * (b[i]! - mb);
      saa += (a[i]! - ma) ** 2;
      sbb += (b[i]! - mb) ** 2;
    }
    const r = sab / Math.sqrt(saa * sbb);
    const recorrido = Math.max(...a) - Math.min(...a);
    console.info(`[BL-T13-AGUA] oleaje 1 m/20 m 60 s: fracción sumergida ${frMin.toFixed(2)}–${frMax.toFixed(2)}, correlación con la ola ${r.toFixed(3)}, sube y baja ${recorrido.toFixed(2)} m, escora final ${c.escoraGrados().toFixed(1)}°`);
    expect(frMin).toBeGreaterThan(0); // nunca sale del agua
    expect(frMax).toBeLessThan(1); // nunca queda entero bajo el agua
    expect(r).toBeGreaterThan(0.9);
    expect(recorrido).toBeGreaterThan(0.5);
  });

  it('con 100 piezas un paso cuesta menos de 0,5 ms', () => {
    const m: MuestreoPieza = { centroLocal: [0, 0, 0], medidas: [0.5, 0.5, 0.5], volumenM3: 0.125 };
    const piezas: PiezaEnAgua[] = [];
    for (let i = 0; i < 100; i++) {
      piezas.push({ uid: `p${i}`, muestreo: m, posicion: [(i % 10) * 0.5, -0.1, Math.floor(i / 10) * 0.5], rotacion: { x: 0.05, y: 0.1, z: 0, w: Math.sqrt(1 - 0.0125) }, velocidadLineal: [0.3, -0.2, 1], velocidadAngular: [0.1, 0.2, 0], centroCuerpo: [2.5, 0, 2.5] });
    }
    const mundo = (t: number): MundoAgua => ({ aguas: [aguaPrueba({ conOleaje: true })], oleaje: { alturaM: 1, longitudM: 20, direccionGrados: 0 }, tiempoS: t });
    for (let i = 0; i < 200; i++) fuerzasAgua(piezas, mundo(i * DT)); // calentar
    const tandas: number[] = [];
    for (let k = 0; k < 7; k++) {
      const t0 = performance.now();
      for (let i = 0; i < 200; i++) fuerzasAgua(piezas, mundo(i * DT));
      tandas.push((performance.now() - t0) / 200);
    }
    tandas.sort((x, y) => x - y);
    const mediana = tandas[3]!;
    console.info(`[BL-T13-AGUA] 100 piezas con oleaje: ${(mediana * 1000).toFixed(1)} µs por paso (mediana de 7 tandas de 200)`);
    expect(mediana).toBeLessThan(0.5);
  });
});

describe('BL-T13-AGUA · terrenos Lago y Mar (D-119)', () => {
  it('cada terreno trae su agua como ElementoMundo de tipo agua, bien formada, con orilla y rampa para botar', () => {
    expect(ESCENARIOS_DE_AGUA.map((e) => e.id)).toEqual(['lago', 'mar']);
    for (const e of [LAGO, MAR]) {
      for (const g of e.geometria) expect(elementoBienFormado(g)).toEqual({ ok: true });
      const aguas = e.geometria.filter((g) => g.tipo === 'agua');
      expect(aguas).toHaveLength(1);
      expect(e.geometria.some((g) => g.id === 'rampa-botar')).toBe(true);
      // La aparición queda en tierra, fuera del agua.
      const ap = e.apariciones[0]!.posicion;
      expect(densidadMedioEn([ap[0], ap[1] + 0.5, ap[2]], { aguas, tiempoS: 0 }, 1.225)).toBe(1.225);
    }
    expect(AGUA_LAGO.agua?.conOleaje).toBeFalsy();
    expect(AGUA_MAR.agua?.conOleaje).toBe(true);
    expect(oleajeBienFormado(OLEAJE_MAR_POR_DEFECTO)).toEqual({ ok: true });
  });

  it('la rampa de botar baja de la orilla (y = 0) hasta bajo la superficie del agua', () => {
    for (const e of [LAGO, MAR]) {
      const r = e.geometria.find((g) => g.id === 'rampa-botar')!;
      const a = (r.rotacion[0] * Math.PI) / 180;
      const normal = new Vector3(0, Math.cos(a), Math.sin(a));
      const dir = new Vector3(0, -Math.sin(a), Math.cos(a));
      const arribaCentro = new Vector3(...r.posicion).addScaledVector(normal, r.medidas[1] / 2);
      const inicio = arribaCentro.clone().addScaledVector(dir, -r.medidas[2] / 2);
      const fin = arribaCentro.clone().addScaledVector(dir, r.medidas[2] / 2);
      expect(inicio.y).toBeCloseTo(0, 2);
      expect(inicio.z).toBeCloseTo(0, 2);
      const agua = e.geometria.find((g) => g.tipo === 'agua')!;
      expect(fin.y).toBeLessThan(agua.agua!.nivelM - 1);
    }
  });

  it('el barco de madera flota quieto en el Lago y en el Mar en calma', () => {
    for (const agua of [AGUA_LAGO, AGUA_MAR]) {
      const c = new Cuerpo(BARCO_MADERA_EJEMPLO);
      c.pos.set(0, agua.agua!.nivelM + 0.1, 30);
      simular(c, (t) => ({ aguas: [agua], tiempoS: t }), 15);
      const calado = agua.agua!.nivelM - c.fondoY();
      // Madera 600 kg/m³ en 0,5 m de alto: 0,30 m en agua dulce, 0,293 m en la de mar.
      expect(calado).toBeCloseTo((0.5 * 600) / (agua.agua!.densidadKgM3 ?? 1000), 2);
    }
  });
});
