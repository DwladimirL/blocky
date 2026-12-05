// BL-T7-DATOS · capa de aire (criterio 4 de F7): fuerzas por pieza, centro de presión, sustentación y arrastre, en el taller (sin física) y en la prueba;
// y las líneas de aire (rejilla delante de la creación, desvío por pieza en proporción a su fuerza).
import { beforeAll, describe, expect, it } from 'vitest';
import { Quaternion, Vector3 } from 'three';
import type { EstadoFisico } from '../../../src/contratos/fisica';
import type { Vec3 } from '../../../src/contratos/comunes';
import { centroDePresion, erroresCapaAire, esFuerzaAerodinamica, LINEAS_AIRE_MIN, LINEAS_AIRE_POR_DEFECTO, PUNTOS_MAX_LINEA_AIRE } from '../../../src/contratos/vistas';
import { AVION_EJEMPLO, CAPA_AIRE_AVION_EJEMPLO, FUERZAS_AIRE_AVION_EJEMPLO, VELOCIDAD_AVION_KMH, VELOCIDAD_AVION_MS } from '../../../src/contratos/ejemplos/vistas';
import { CARRO_EJEMPLO } from '../../../src/contratos/ejemplos';
import { PASO_FISICA_S } from '../../../src/fisica/constantes';
import { calcularAire, MOTIVO_SIN_AIRE, MOTIVO_SIN_PIEZAS, MOTIVO_SIN_VIENTO } from '../../../src/vistas';
import { MOTIVO_SOLO_CUERPO } from '../../../src/vistas/aire';
import { iniciarRapier } from '../tren/ayudas';
import { cerca, def, distancia, pasoA } from './ayudas';

beforeAll(async () => {
  await iniciarRapier();
});

/** Tolerancia del centro de presión del criterio 4, en m: confirmada por estas pruebas (ver la entrega). */
const TOLERANCIA_CP_M = 0.05;

/** Un estado de prueba con un solo cuerpo, que al empezar el paso está en `pose` y va a `vel` (m/s, marco del mundo), con estas fuerzas. */
function estadoDePrueba(fuerzas: EstadoFisico['fuerzas'], vel: Vec3, rotacion: Quaternion = new Quaternion(), origen: Vec3 = [0, 0, 0]): EstadoFisico {
  // La física da la pose de después del paso: x₁ = x₀ + v·dt.
  const posicion: Vec3 = [origen[0] + vel[0] * PASO_FISICA_S, origen[1] + vel[1] * PASO_FISICA_S, origen[2] + vel[2] * PASO_FISICA_S];
  return {
    paso: 1,
    tiempoS: PASO_FISICA_S,
    cuerpos: [{ id: 0, piezas: AVION_EJEMPLO.piezas.map((p) => p.uid), posicion, rotacion: [rotacion.x, rotacion.y, rotacion.z, rotacion.w], velocidadLineal: vel, velocidadAngular: [0, 0, 0] }],
    fuerzas,
    contactos: [],
  };
}

describe('criterio 4 · avión de dos alas y aleta a 100 km/h', () => {
  it('en el taller (sin física): cada ala y la aleta dan las fuerzas del contrato (±1 %) y la sustentación es la suya', () => {
    const capa = calcularAire(AVION_EJEMPLO, def, null, VELOCIDAD_AVION_KMH, LINEAS_AIRE_POR_DEFECTO);
    expect(erroresCapaAire(capa)).toEqual([]);
    for (const uid of ['w1', 'w2', 'f1']) {
      const f = FUERZAS_AIRE_AVION_EJEMPLO.find((x) => x.pieza === uid)!;
      const p = capa.porPieza!.find((x) => x.uid === uid)!;
      // La sustentación de cada pieza es su fuerza en Y (viento de frente) y el arrastre, menos su fuerza en Z.
      expect(cerca(p.sustentacionN, f.fuerza[1], 0.01, 1e-3)).toBe(true);
      expect(cerca(p.arrastreN, -f.fuerza[2])).toBe(true);
    }
    expect(cerca(capa.sustentacionN, CAPA_AIRE_AVION_EJEMPLO.sustentacionN)).toBe(true);
    expect(capa.centroMasa).toBeDefined();
  });

  it('en el taller el arrastre del vehículo es el de la física (0,9 × área de frente, en el centro de masa), no los 20 N inventados del ejemplo', () => {
    const capa = calcularAire(AVION_EJEMPLO, def, null, VELOCIDAD_AVION_KMH, LINEAS_AIRE_POR_DEFECTO);
    const piezas = capa.porPieza!.filter((p) => !['w1', 'w2', 'f1'].includes(p.uid));
    expect(piezas).toHaveLength(1);
    const sumaAletas = capa.porPieza!.filter((p) => ['w1', 'w2', 'f1'].includes(p.uid)).reduce((s, p) => s + p.arrastreN, 0);
    expect(cerca(capa.arrastreN, sumaAletas + piezas[0]!.arrastreN)).toBe(true);
    // Con los 20 N del ejemplo en lugar del de la física, el centro de presión es el del contrato.
    const conEjemplo = FUERZAS_AIRE_AVION_EJEMPLO.filter((f) => f.tipo !== undefined).map((f) => ({ fuerza: f.fuerza, punto: f.punto }));
    conEjemplo.push({ fuerza: [0, 0, -20], punto: [0, 0.3, -0.4] });
    expect(distancia(centroDePresion(conEjemplo)!, CAPA_AIRE_AVION_EJEMPLO.centroPresion!)).toBeLessThan(TOLERANCIA_CP_M);
  });

  it('en la prueba, con un estado físico de prueba (las fuerzas del contrato): centro de presión a < 0,05 m, sustentación y arrastre ±1 %', () => {
    const capa = calcularAire(AVION_EJEMPLO, def, estadoDePrueba(FUERZAS_AIRE_AVION_EJEMPLO, VELOCIDAD_AVION_MS), VELOCIDAD_AVION_KMH, LINEAS_AIRE_POR_DEFECTO);
    expect(erroresCapaAire(capa)).toEqual([]);
    expect(distancia(capa.centroPresion!, CAPA_AIRE_AVION_EJEMPLO.centroPresion!)).toBeLessThan(TOLERANCIA_CP_M);
    expect(distancia(capa.centroPresion!, CAPA_AIRE_AVION_EJEMPLO.centroPresion!)).toBeLessThan(0.002);
    expect(cerca(capa.sustentacionN, CAPA_AIRE_AVION_EJEMPLO.sustentacionN)).toBe(true);
    expect(cerca(capa.arrastreN, CAPA_AIRE_AVION_EJEMPLO.arrastreN)).toBe(true);
    // Las sumas por pieza son la suma de la capa.
    expect(cerca(capa.porPieza!.reduce((s, p) => s + p.sustentacionN, 0), capa.sustentacionN)).toBe(true);
    expect(cerca(capa.porPieza!.reduce((s, p) => s + p.arrastreN, 0), capa.arrastreN)).toBe(true);
  });

  it('el mismo estado con el avión girado 90° y lejos del origen da lo mismo en el marco del vehículo (pasa del mundo al vehículo con la pose de antes del paso)', () => {
    const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2);
    const aMundo = (v: Vec3): Vec3 => {
      const r = new Vector3(...v).applyQuaternion(q);
      return [r.x, r.y, r.z];
    };
    const origen: Vec3 = [30, 5, -12];
    const fuerzas = FUERZAS_AIRE_AVION_EJEMPLO.map((f) => {
      const p = aMundo(f.punto);
      return { ...f, fuerza: aMundo(f.fuerza), punto: [p[0] + origen[0], p[1] + origen[1], p[2] + origen[2]] as Vec3 };
    });
    const capa = calcularAire(AVION_EJEMPLO, def, estadoDePrueba(fuerzas, aMundo(VELOCIDAD_AVION_MS), q, origen), VELOCIDAD_AVION_KMH, LINEAS_AIRE_POR_DEFECTO);
    expect(distancia(capa.centroPresion!, CAPA_AIRE_AVION_EJEMPLO.centroPresion!)).toBeLessThan(0.002);
    expect(cerca(capa.sustentacionN, CAPA_AIRE_AVION_EJEMPLO.sustentacionN)).toBe(true);
    expect(cerca(capa.arrastreN, CAPA_AIRE_AVION_EJEMPLO.arrastreN)).toBe(true);
  });

  it('contra la física de verdad (un paso a 100 km/h): el taller da el mismo centro de presión (< 0,05 m) y las mismas fuerzas (±1 %) que la prueba', () => {
    const r = pasoA(AVION_EJEMPLO, VELOCIDAD_AVION_MS);
    const aire = r.estado.fuerzas.filter(esFuerzaAerodinamica);
    expect(aire.length).toBe(4);
    const prueba = calcularAire(AVION_EJEMPLO, def, r.estado, r.telemetria.velocidadKmh, LINEAS_AIRE_POR_DEFECTO);
    const taller = calcularAire(AVION_EJEMPLO, def, null, VELOCIDAD_AVION_KMH, LINEAS_AIRE_POR_DEFECTO);
    expect(erroresCapaAire(prueba)).toEqual([]);
    const d = distancia(prueba.centroPresion!, taller.centroPresion!);
    expect(d).toBeLessThan(TOLERANCIA_CP_M);
    expect(cerca(prueba.sustentacionN, taller.sustentacionN, 0.01, 0.5)).toBe(true);
    expect(cerca(prueba.arrastreN, taller.arrastreN)).toBe(true);
    // El centro de presión de la prueba es Σ|F|·p ÷ Σ|F| de las fuerzas de aire de la física (pasadas al marco del vehículo).
    console.info(`[BL-T7-DATOS] criterio 4: centro de presión taller ${taller.centroPresion!.map((x) => x.toFixed(3)).join(', ')} m · prueba ${prueba.centroPresion!.map((x) => x.toFixed(3)).join(', ')} m · distancia ${(d * 1000).toFixed(1)} mm`);
  });
});

describe('sin centro de presión: lo dice con el motivo', () => {
  it('a 0 km/h (túnel apagado o vehículo quieto) no hay centro, fuerzas en 0 y ninguna línea', () => {
    for (const estado of [null, estadoDePrueba([], [0, 0, 0])]) {
      const capa = calcularAire(AVION_EJEMPLO, def, estado, 0, LINEAS_AIRE_POR_DEFECTO);
      expect(erroresCapaAire(capa)).toEqual([]);
      expect(capa.centroPresion).toBeNull();
      expect(capa.motivo).toBe(MOTIVO_SIN_VIENTO);
      expect([capa.sustentacionN, capa.arrastreN, capa.lineasDibujadas]).toEqual([0, 0, 0]);
    }
  });

  it('sin aire (densidad 0) tampoco, con su motivo', () => {
    const capa = calcularAire(AVION_EJEMPLO, def, null, 100, LINEAS_AIRE_POR_DEFECTO, 0);
    expect(capa.centroPresion).toBeNull();
    expect(capa.motivo).toBe(MOTIVO_SIN_AIRE);
  });

  it('en la prueba, con velocidad pero sin fuerzas de aire en el paso, no hay centro y lo dice; las líneas salen rectas', () => {
    const traccion = [{ pieza: 'b1', fuerza: [0, 0, 500] as Vec3, torque: [0, 0, 0] as Vec3, punto: [0, 0, 0] as Vec3, tipo: 'traccion' as const }];
    const capa = calcularAire(AVION_EJEMPLO, def, estadoDePrueba(traccion, VELOCIDAD_AVION_MS), VELOCIDAD_AVION_KMH, LINEAS_AIRE_POR_DEFECTO);
    expect(erroresCapaAire(capa)).toEqual([]);
    expect(capa.centroPresion).toBeNull();
    expect(capa.motivo).toBe(MOTIVO_SIN_PIEZAS);
    expect(capa.lineas.every((l) => l.desvio === 0)).toBe(true);
  });
});

describe('líneas de aire', () => {
  const capa = calcularAire(AVION_EJEMPLO, def, null, VELOCIDAD_AVION_KMH, LINEAS_AIRE_POR_DEFECTO);

  it('salen las pedidas, con 2 a 64 puntos, desvío de 0 a 1, del frente hacia atrás (de +Z a −Z con el viento de frente)', () => {
    expect(capa.lineasDibujadas).toBe(LINEAS_AIRE_POR_DEFECTO);
    for (const l of capa.lineas) {
      expect(l.puntos.length).toBeGreaterThanOrEqual(2);
      expect(l.puntos.length).toBeLessThanOrEqual(PUNTOS_MAX_LINEA_AIRE);
      expect(l.desvio).toBeGreaterThanOrEqual(0);
      expect(l.desvio).toBeLessThanOrEqual(1);
      expect(l.puntos[0]![2]).toBeGreaterThan(l.puntos[l.puntos.length - 1]![2]);
      // Nacen delante de la creación.
      expect(l.puntos[0]![2]).toBeGreaterThan(0.75);
    }
  });

  it('se desvían cerca de las alas (las que más fuerza dan) y casi nada lejos; las del ala bajan detrás de ella (el aire que la sostiene baja)', () => {
    const cercaDeAla = (l: (typeof capa.lineas)[number]) => Math.min(...l.puntos.map((p) => Math.min(distancia(p, [0.5, 0.25, 0.5]), distancia(p, [-0.5, 0.25, 0.5]))));
    const ordenadas = [...capa.lineas].sort((a, b) => cercaDeAla(a) - cercaDeAla(b));
    const cercanas = ordenadas.slice(0, 4);
    const lejanas = ordenadas.slice(-4);
    const media = (xs: typeof ordenadas) => xs.reduce((s, l) => s + l.desvio, 0) / xs.length;
    expect(media(cercanas)).toBeGreaterThan(media(lejanas) * 2);
    for (const l of cercanas) expect(l.puntos[l.puntos.length - 1]![1]).toBeLessThan(l.puntos[0]![1]);
  });

  it('más viento, más fuerza y más desvío (en proporción a la fuerza)', () => {
    const lenta = calcularAire(AVION_EJEMPLO, def, null, 40, LINEAS_AIRE_POR_DEFECTO);
    const rapida = calcularAire(AVION_EJEMPLO, def, null, 250, LINEAS_AIRE_POR_DEFECTO);
    const max = (c: typeof capa) => Math.max(...c.lineas.map((l) => l.desvio));
    expect(max(lenta)).toBeLessThan(max(capa));
    expect(max(capa)).toBeLessThan(max(rapida));
  });

  it('bajo el mínimo de líneas la capa no dibuja ninguna y lo dice; por encima del tope dibuja el tope y lo dice', () => {
    const pocas = calcularAire(AVION_EJEMPLO, def, null, 100, LINEAS_AIRE_MIN - 1);
    expect(pocas.lineasDibujadas).toBe(0);
    expect(pocas.motivoLineas).toBeTruthy();
    expect(erroresCapaAire(pocas)).toEqual([]);
    const muchas = calcularAire(AVION_EJEMPLO, def, null, 100, LINEAS_AIRE_POR_DEFECTO + 10);
    expect(muchas.lineasDibujadas).toBe(LINEAS_AIRE_POR_DEFECTO);
    expect(muchas.motivoLineas).toBeTruthy();
    expect(erroresCapaAire(muchas)).toEqual([]);
  });

  it('un carro de tierra sin aletas arrastra pero no tiene centro de presión, con su motivo (criterio 4, BL-F7-VIVO hallazgo 2)', () => {
    const c = calcularAire(CARRO_EJEMPLO, def, null, 100, LINEAS_AIRE_POR_DEFECTO);
    expect(erroresCapaAire(c)).toEqual([]);
    expect(c.arrastreN).toBeGreaterThan(0);
    expect(Math.abs(c.sustentacionN)).toBeLessThan(1e-6);
    expect(c.centroPresion).toBeNull();
    expect(c.motivo).toBe(MOTIVO_SOLO_CUERPO);
  });
});
