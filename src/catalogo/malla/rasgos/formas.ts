// Nodo `rasgos-pieza` (D-142, D-146, F16 · BL-T16-RASGOS): de la forma de un rasgo a sus contornos en el plano de la cara. Todo sale como vueltas cerradas y
// simples, con lo de adentro a la izquierda (las de afuera antihorarias, las de los agujeros horarias). Un círculo o una punta redonda es un polígono con la
// misma área que la curva, así el volumen sale exacto. Los trazos con ancho (línea y letras) juntan sus tramos con el arreglo plano. Puro.
import type { FormaRasgo, PlanoCara, PuntoCara, Rasgo } from '../../../contratos/rasgos';
import { CURVO_CHICO_MM, LADOS_CURVO, LADOS_CURVO_CHICO } from '../../../contratos/rasgos';
import type { Vec3 } from '../../../contratos/comunes';
import { radioEquivalente } from '../../parametricas/csg';
import { Reticula, celdasDe, encadenar, partirCruces, type Cadena } from './arreglo';
import { LETRAS } from './letras';

/** El grueso de los trazos de una letra, en partes de su alto. */
const GRUESO_LETRA = 0.15;
/** Una esquina de un trazo sale en punta hasta esta razón (largo de la punta entre medio ancho); más aguda, sale cortada. */
const PUNTA_MAX = 2;
/** Un punto de un contorno a menos de esto de la recta entre sus vecinos sobra (mm). */
const RECTO_MM = 0.12;

const ladosDe = (diametroMm: number) => (diametroMm < CURVO_CHICO_MM ? LADOS_CURVO_CHICO : LADOS_CURVO);

/** Un arco de `lados` lados por vuelta, de `desde` a `hasta` grados (antihorario), con las dos puntas. */
function arco(c: PuntoCara, radio: number, desde: number, hasta: number, lados: number): PuntoCara[] {
  const pasos = Math.max(1, Math.round(((hasta - desde) / 360) * lados));
  return Array.from({ length: pasos + 1 }, (_, i) => {
    const g = ((desde + ((hasta - desde) * i) / pasos) * Math.PI) / 180;
    return [c[0] + radio * Math.cos(g), c[1] + radio * Math.sin(g)];
  });
}
const circulo = (radio: number): PuntoCara[] => {
  const lados = ladosDe(radio * 2);
  return arco([0, 0], radioEquivalente(radio, lados), 0, 360, lados).slice(0, -1);
};
const caja = (w: number, h: number): PuntoCara[] => [
  [-w / 2, -h / 2],
  [w / 2, -h / 2],
  [w / 2, h / 2],
  [-w / 2, h / 2],
];

/** Rectángulo de puntas redondas de radio `r`. Quita los puntos que coinciden cuando un lado mide 0 (la ranura). */
function redondeado(w: number, h: number, r: number): PuntoCara[] {
  const lados = ladosDe(r * 2);
  const p = [
    ...arco([w / 2 - r, -h / 2 + r], r, -90, 0, lados),
    ...arco([w / 2 - r, h / 2 - r], r, 0, 90, lados),
    ...arco([-w / 2 + r, h / 2 - r], r, 90, 180, lados),
    ...arco([-w / 2 + r, -h / 2 + r], r, 180, 270, lados),
  ];
  return p.filter((q, i) => {
    const s = p[(i + 1) % p.length]!;
    return Math.hypot(q[0] - s[0], q[1] - s[1]) > 1e-6;
  });
}

/** El área con signo de una vuelta (positiva si es antihoraria). Pura. */
export function areaDeContorno(p: readonly PuntoCara[]): number {
  let s = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i]!;
    const b = p[(i + 1) % p.length]!;
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
}
const antihorario = (p: PuntoCara[]): PuntoCara[] => (areaDeContorno(p) < 0 ? [...p].reverse() : p);

/** Los trozos que, juntos, son una línea de ancho `ancho`: un rectángulo por tramo, una cuña por esquina y las puntas. Todos antihorarios. */
function trozosDeTrazo(entrada: readonly PuntoCara[], ancho: number, cerrado: boolean, puntas: 'redondas' | 'rectas'): PuntoCara[][] {
  const m = ancho / 2;
  const p = entrada.filter((q, i) => i === 0 || Math.hypot(q[0] - entrada[i - 1]![0], q[1] - entrada[i - 1]![1]) > 1e-6);
  const n = p.length;
  const tramos = cerrado ? n : n - 1;
  const dir: PuntoCara[] = [];
  for (let i = 0; i < tramos; i++) {
    const a = p[i]!;
    const b = p[(i + 1) % n]!;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    dir.push([(b[0] - a[0]) / l, (b[1] - a[1]) / l]);
  }
  const out: PuntoCara[][] = [];
  for (let i = 0; i < tramos; i++) {
    const d = dir[i]!;
    let a = p[i]!;
    let b = p[(i + 1) % n]!;
    if (!cerrado && puntas === 'rectas') {
      if (i === 0) a = [a[0] - d[0] * m, a[1] - d[1] * m];
      if (i === tramos - 1) b = [b[0] + d[0] * m, b[1] + d[1] * m];
    }
    const w: PuntoCara = [-d[1] * m, d[0] * m];
    out.push([
      [a[0] - w[0], a[1] - w[1]],
      [b[0] - w[0], b[1] - w[1]],
      [b[0] + w[0], b[1] + w[1]],
      [a[0] + w[0], a[1] + w[1]],
    ]);
  }
  for (let i = cerrado ? 0 : 1; i < tramos; i++) {
    const d0 = dir[(i + tramos - 1) % tramos]!;
    const d1 = dir[i]!;
    const giro = d0[0] * d1[1] - d0[1] * d1[0];
    const coseno = d0[0] * d1[0] + d0[1] * d1[1];
    if (Math.abs(giro) < 1e-6 && coseno > 0) continue;
    // El lado de afuera de la esquina: a la derecha si gira a la izquierda.
    const s = giro > 0 ? -1 : 1;
    const q = p[i]!;
    const a: PuntoCara = [q[0] - d0[1] * m * s, q[1] + d0[0] * m * s];
    const b: PuntoCara = [q[0] - d1[1] * m * s, q[1] + d1[0] * m * s];
    const razon = 1 / Math.sqrt(Math.max(1e-9, (1 + coseno) / 2));
    const cuna: PuntoCara[] = [q, a];
    if (razon <= PUNTA_MAX) {
      const medio: PuntoCara = [a[0] + b[0] - 2 * q[0], a[1] + b[1] - 2 * q[1]];
      const l = Math.hypot(...medio);
      cuna.push([q[0] + (medio[0] / l) * m * razon, q[1] + (medio[1] / l) * m * razon]);
    } else if (puntas === 'redondas') {
      const g0 = (Math.atan2(a[1] - q[1], a[0] - q[0]) * 180) / Math.PI;
      let barre = (Math.atan2(giro, coseno) * 180) / Math.PI;
      if (Math.abs(giro) < 1e-6) barre = 180;
      const pasos = Math.max(1, Math.round((Math.abs(barre) / 360) * ladosDe(ancho)));
      for (let k = 1; k < pasos; k++) {
        const g = ((g0 + (barre * k) / pasos) * Math.PI) / 180;
        cuna.push([q[0] + m * Math.cos(g), q[1] + m * Math.sin(g)]);
      }
    }
    cuna.push(b);
    out.push(antihorario(cuna));
  }
  if (!cerrado && puntas === 'redondas') {
    const lados = ladosDe(ancho);
    const g = (d: PuntoCara) => (Math.atan2(d[1], d[0]) * 180) / Math.PI;
    out.push(arco(p[0]!, m, g(dir[0]!) + 90, g(dir[0]!) + 270, lados));
    out.push(arco(p[n - 1]!, m, g(dir[tramos - 1]!) - 90, g(dir[tramos - 1]!) + 90, lados));
  }
  return out;
}

/** Une unas vueltas antihorarias encimadas en sus contornos (con agujeros), por el arreglo plano sobre una retícula fina. */
function unirVueltas(vueltas: readonly PuntoCara[][]): PuntoCara[][] {
  let max = 1;
  for (const v of vueltas) for (const p of v) max = Math.max(max, Math.abs(p[0]), Math.abs(p[1]));
  // Hasta 2^21 por coordenada: los productos de la orientación siguen siendo enteros exactos.
  const k = Math.min(1000, 2 ** 21 / max);
  const r = new Reticula();
  const cadenas: Cadena[] = vueltas.map((v) => {
    const ids = v.map((p) => r.punto(Math.round(p[0] * k) || 0, Math.round(p[1] * k) || 0));
    return { fuente: 0, v: [...ids, ids[0]!] };
  });
  const celdas = partirCruces(r, cadenas) ? celdasDe(r, cadenas) : null;
  if (!celdas) return [];
  const { t, deTri } = celdas;
  const dentro = (x: number) => x >= 0 && (celdas.vueltas[deTri[x]!]!.get(0) ?? 0) > 0;
  const lados: [number, number][] = [];
  for (let x = 0; x < deTri.length; x++)
    if (dentro(x)) for (let i = 0; i < 3; i++) if (!dentro(t.vecino[3 * x + i]!)) lados.push([t.v[3 * x + i]!, t.v[3 * x + ((i + 1) % 3)]!]);
  return encadenar(lados, r.xs, r.ys)
    .map((v) => sinSobrantes(v.map((i): PuntoCara => [r.xs[i]! / k, r.ys[i]! / k])))
    .filter((v) => v.length >= 3 && Math.abs(areaDeContorno(v)) > 0.05);
}

/** Quita los puntos que están casi en la recta entre sus vecinos (*collinear vertex removal*). */
function sinSobrantes(v: PuntoCara[]): PuntoCara[] {
  const p = [...v];
  for (let i = 0; i < p.length && p.length > 3; ) {
    const a = p[(i + p.length - 1) % p.length]!;
    const q = p[i]!;
    const b = p[(i + 1) % p.length]!;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const d = l < 1e-9 ? 0 : Math.abs((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0])) / l;
    const t = l < 1e-9 ? 0.5 : ((q[0] - a[0]) * (b[0] - a[0]) + (q[1] - a[1]) * (b[1] - a[1])) / (l * l);
    if (d < RECTO_MM && t > 0 && t < 1) p.splice(i, 1);
    else i++;
  }
  return p;
}

function letra(cual: string, alto: number): PuntoCara[][] {
  const trazos = LETRAS[cual];
  if (!trazos) return [];
  const k = 100;
  const vueltas = unirVueltas(trazos.flatMap((t) => trozosDeTrazo(t.p.map((p): PuntoCara => [p[0] * k, p[1] * k]), GRUESO_LETRA * 10 * k, t.cerrado === true, 'rectas')));
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const v of vueltas) for (const [x, y] of v) (x0 = Math.min(x0, x)), (x1 = Math.max(x1, x)), (y0 = Math.min(y0, y)), (y1 = Math.max(y1, y));
  const e = alto / (y1 - y0);
  return vueltas.map((v) => sinSobrantes(v.map(([x, y]): PuntoCara => [(x - (x0 + x1) / 2) * e, (y - (y0 + y1) / 2) * e])));
}

/**
 * Los contornos de una forma, en mm, alrededor de su centro y sin girar: vueltas simples con lo de adentro a la izquierda. La primera es de afuera. Vacía si la
 * forma no encierra nada. La forma debe pasar `problemaDeForma`. Pura.
 */
export function contornosDeForma(f: FormaRasgo): PuntoCara[][] {
  switch (f.tipo) {
    case 'circulo':
      return [circulo(f.radioMm)];
    case 'rectangulo':
      return [caja(f.anchoMm, f.altoMm)];
    case 'esquinaRedonda':
      return [redondeado(f.anchoMm, f.altoMm, f.radioMm)];
    case 'ranura':
      return [redondeado(f.largoMm, f.anchoMm, f.anchoMm / 2)];
    case 'contorno':
      return [antihorario(f.puntosMm.map((p): PuntoCara => [p[0], p[1]]))];
    case 'trazo':
      return unirVueltas(trozosDeTrazo(f.puntosMm, f.anchoMm, false, 'redondas'));
    case 'sello':
      if (f.sello === 'letra') return letra(f.letra, f.altoMm);
      if (f.sello === 'tornillo') {
        // La cabeza con su cruz: la cruz queda al nivel de la cara.
        const [l, m] = [f.altoMm * 0.31, f.altoMm * 0.085];
        const cruz: PuntoCara[] = [[l, -m], [l, m], [m, m], [m, l], [-m, l], [-m, m], [-l, m], [-l, -m], [-m, -m], [-m, -l], [m, -l], [m, -m]];
        return [circulo(f.altoMm / 2), cruz.reverse()];
      }
      {
        // Ranuras a lo largo de `u`, tan separadas como gruesas.
        const g = f.altoMm / (2 * f.barras - 1);
        const barra = f.anchoMm > g ? redondeado(f.anchoMm, g, g / 2) : caja(f.anchoMm, g);
        return Array.from({ length: f.barras }, (_, i) => barra.map((p): PuntoCara => [p[0], p[1] - f.altoMm / 2 + g / 2 + 2 * g * i]));
      }
  }
}

/** El segundo eje del plano: `normal × ejeU`. Pura. */
export function ejeVDe(p: Pick<PlanoCara, 'normal' | 'ejeU'>): Vec3 {
  const [n, u] = [p.normal, p.ejeU];
  return [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
}

/** Un punto del plano de la cara (a `alturaMm` sobre ella) en el marco de la pieza, en mm con decimales. Pura. */
export function puntoDeCara(p: PlanoCara, [u, v]: PuntoCara, alturaMm = 0): Vec3 {
  const w = ejeVDe(p);
  return [0, 1, 2].map((i) => p.origenMm[i]! + p.ejeU[i]! * u + w[i]! * v + p.normal[i]! * alturaMm) as Vec3;
}

/** Un punto de la pieza en el plano de la cara, y su altura sobre ella. Pura. */
export function puntoEnCara(p: PlanoCara, q: Vec3): { uv: PuntoCara; alturaMm: number } {
  const w = ejeVDe(p);
  const d = [q[0] - p.origenMm[0], q[1] - p.origenMm[1], q[2] - p.origenMm[2]];
  const e = (a: Vec3) => d[0]! * a[0] + d[1]! * a[1] + d[2]! * a[2];
  return { uv: [e(p.ejeU), e(w)], alturaMm: e(p.normal) };
}

/** Los contornos de un dibujo (con hondo o recién soltado) en el plano de su cara, ya girados y en su lugar. Pura. */
export function contornosDeRasgo(r: Pick<Rasgo, 'forma' | 'centroMm' | 'giroGrados'>): PuntoCara[][] {
  const g = (r.giroGrados * Math.PI) / 180;
  // Los cuartos de vuelta, exactos: un cuadrado girado 90° es el mismo cuadrado.
  const [c, s] = r.giroGrados % 90 === 0 ? [Math.round(Math.cos(g)), Math.round(Math.sin(g))] : [Math.cos(g), Math.sin(g)];
  return contornosDeForma(r.forma).map((v) => v.map(([x, y]): PuntoCara => [r.centroMm[0] + x * c - y * s, r.centroMm[1] + x * s + y * c]));
}

/** Lo que mide un dibujo sin girar: ancho (a lo largo de `u`) y alto, en mm. Pura. */
export function medidasDeForma(f: FormaRasgo): { anchoMm: number; altoMm: number } {
  if (f.tipo === 'circulo') return { anchoMm: 2 * f.radioMm, altoMm: 2 * f.radioMm };
  if (f.tipo === 'ranura') return { anchoMm: f.largoMm, altoMm: f.anchoMm };
  if (f.tipo === 'rectangulo' || f.tipo === 'esquinaRedonda' || (f.tipo === 'sello' && f.sello === 'rejilla')) return { anchoMm: f.anchoMm, altoMm: f.altoMm };
  if (f.tipo === 'sello' && f.sello === 'tornillo') return { anchoMm: f.altoMm, altoMm: f.altoMm };
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const v of contornosDeForma(f)) for (const [x, y] of v) (x0 = Math.min(x0, x)), (x1 = Math.max(x1, x)), (y0 = Math.min(y0, y)), (y1 = Math.max(y1, y));
  return x1 > x0 ? { anchoMm: x1 - x0, altoMm: y1 - y0 } : { anchoMm: 0, altoMm: 0 };
}
