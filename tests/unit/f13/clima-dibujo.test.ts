// F13 · BL-T13-CLIMA: las partículas bajan con el escalón de calidad (BL-MJ-6) y el agua dibujada coincide con `alturaOla` (D-123).
import { ShaderLib } from 'three';
import { describe, expect, it } from 'vitest';
import { OLEAJE_CALMA, superficieAgua, type Oleaje } from '../../../src/contratos/clima';
import { AGUA_LAGO_EJEMPLO, AGUA_MAR_EJEMPLO, OLEAJE_1M_20M_EJEMPLO } from '../../../src/contratos/ejemplos/f13';
import { ESCALONES_CALIDAD, EVENTO_CALIDAD_CAMBIO } from '../../../src/rendimiento/calidad';
import { AguaDibujo, alturaDibujada, alturaDibujadaFloat32, DIBUJO_AGUA, segmentosAgua, uniformesOla } from '../../../src/render/agua';
import { cantidadParticulas, DIBUJO_CLIMA, ParticulasClima, posicionParticula, semillasParticulas } from '../../../src/render/clima';

describe('partículas del clima', () => {
  it('lluvia 1,0 en calidad alta = 10 000 gotas; proporcional a la intensidad; seco = 0', () => {
    const alta = ESCALONES_CALIDAD[0]!;
    expect(cantidadParticulas({ tipo: 'lluvia', intensidad: 1 }, alta)).toEqual({ gotas: DIBUJO_CLIMA.maxGotas, copos: 0 });
    expect(DIBUJO_CLIMA.maxGotas).toBe(10000);
    expect(cantidadParticulas({ tipo: 'lluvia', intensidad: 0.5 }, alta).gotas).toBe(5000);
    expect(cantidadParticulas({ tipo: 'nieve', intensidad: 1 }, alta)).toEqual({ gotas: 0, copos: DIBUJO_CLIMA.maxCopos });
    expect(cantidadParticulas({ tipo: 'seco', intensidad: 1 }, alta)).toEqual({ gotas: 0, copos: 0 });
  });

  it('bajan con el escalón de calidad y no hay ninguna en el más bajo', () => {
    for (const tipo of ['lluvia', 'nieve'] as const) {
      const n = ESCALONES_CALIDAD.map((e) => {
        const c = cantidadParticulas({ tipo, intensidad: 1 }, e);
        return c.gotas + c.copos;
      });
      for (let i = 1; i < n.length; i++) expect(n[i]!, `${tipo} escalón ${i}`).toBeLessThanOrEqual(n[i - 1]!);
      expect(n[n.length - 1]).toBe(0);
      // Media (0,6) y baja (0,3) dibujan menos que alta.
      expect(n[2]!).toBeLessThan(n[0]!);
      expect(n[4]!).toBeLessThan(n[2]!);
      expect(n[4]!).toBeGreaterThan(0);
    }
  });

  it('ParticulasClima aplica el clima y el escalón, también por el evento bl:calidad-cambio; un solo objeto (draw call) por tipo', () => {
    const p = new ParticulasClima();
    expect(p.grupo.children).toHaveLength(2);
    expect(p.lluvia.geometry.getAttribute('aSemilla').count).toBe(DIBUJO_CLIMA.maxGotas);
    p.fijarClima({ tipo: 'lluvia', intensidad: 1 });
    expect(p.cantidad).toEqual({ gotas: 10000, copos: 0 });
    expect(p.lluvia.visible).toBe(true);
    expect(p.nieve.visible).toBe(false);
    const destino = new EventTarget();
    const dejar = p.escucharCalidad(destino);
    destino.dispatchEvent(new CustomEvent(EVENTO_CALIDAD_CAMBIO, { detail: { ajuste: 'automatica', escalon: ESCALONES_CALIDAD[4], pixelRatio: 1, motivo: 'prueba' } }));
    expect(p.cantidad.gotas).toBe(3000);
    destino.dispatchEvent(new CustomEvent(EVENTO_CALIDAD_CAMBIO, { detail: { ajuste: 'automatica', escalon: ESCALONES_CALIDAD[6], pixelRatio: 1, motivo: 'prueba' } }));
    expect(p.cantidad.gotas).toBe(0);
    expect(p.lluvia.visible).toBe(false);
    dejar();
    destino.dispatchEvent(new CustomEvent(EVENTO_CALIDAD_CAMBIO, { detail: { ajuste: 'automatica', escalon: ESCALONES_CALIDAD[0], pixelRatio: 1, motivo: 'prueba' } }));
    expect(p.cantidad.gotas).toBe(0);
    p.fijarEscalon(ESCALONES_CALIDAD[0]!);
    p.fijarClima({ tipo: 'nieve', intensidad: 0.8 });
    expect(p.cantidad).toEqual({ gotas: 0, copos: Math.round(DIBUJO_CLIMA.maxCopos * 0.8) });
    p.dispose();
  });

  it('cada partícula queda dentro de la caja que sigue a la cámara y está fija en el mundo', () => {
    const caja = DIBUJO_CLIMA.cajaM;
    const vel: [number, number, number] = [DIBUJO_CLIMA.vientoLluviaMs, -DIBUJO_CLIMA.caidaLluviaMs, 0];
    const s = semillasParticulas(200, 3);
    for (const t of [0, 1.7, 63.2, 3600]) {
      for (const cam of [[0, 2, 0], [130, 5, -48], [-7.3, 1, 999]] as [number, number, number][]) {
        for (let i = 0; i < 200; i++) {
          const p = posicionParticula([s[i * 3]!, s[i * 3 + 1]!, s[i * 3 + 2]!], t, cam, caja, vel);
          for (let k = 0; k < 3; k++) {
            expect(p[k]!).toBeGreaterThanOrEqual(cam[k]! - caja[k]! / 2 - 1e-6);
            expect(p[k]!).toBeLessThanOrEqual(cam[k]! + caja[k]! / 2 + 1e-6);
          }
        }
      }
    }
    // Si la cámara se mueve poco, una gota en medio de la caja no se mueve con ella (no arrastra la lluvia).
    const semilla: [number, number, number] = [0.02, 0.3, 0.98];
    const a = posicionParticula(semilla, 0, [0, 0, 0], caja, vel);
    const b = posicionParticula(semilla, 0, [1, 0, 1], caja, vel);
    expect(b).toEqual(a);
  });

  it('costo de CPU por cuadro con 10 000 gotas: solo uniformes (D-118)', () => {
    const p = new ParticulasClima();
    p.fijarClima({ tipo: 'lluvia', intensidad: 1 });
    expect(p.cantidad.gotas).toBe(10000);
    const n = 20000;
    const t0 = performance.now();
    for (let i = 0; i < n; i++) p.actualizar(i / 60, [i * 0.01, 2, 0]);
    const msPorCuadro = (performance.now() - t0) / n;
    // Medido en el contenedor: ≈ 0,0002 ms. El tope de la prueba es holgado para cualquier máquina del CI.
    expect(msPorCuadro).toBeLessThan(0.05);
    console.info(`[BL-T13-CLIMA] actualizar() con 10 000 gotas: ${(msPorCuadro * 1000).toFixed(2)} µs por cuadro (CPU)`);
    p.dispose();
  });
});

describe('agua dibujada (D-123)', () => {
  const tiempos = [0, 0.37, 4.2, 61.5, 600];

  it('los uniformes son las tres componentes del contrato; en el Lago, amplitud 0', () => {
    const u = uniformesOla(OLEAJE_1M_20M_EJEMPLO, true);
    expect(u.ondas).toHaveLength(3);
    expect(u.ondas.reduce((s, o) => s + o[0], 0)).toBeCloseTo(OLEAJE_1M_20M_EJEMPLO.alturaM / 2, 10);
    expect(uniformesOla(OLEAJE_1M_20M_EJEMPLO, false).ondas.every((o) => o[0] === 0)).toBe(true);
  });

  it('en el Mar, la altura de cada vértice de muestra es la de superficieAgua / alturaOla', () => {
    for (const oleaje of [OLEAJE_1M_20M_EJEMPLO, { alturaM: 3, longitudM: 60, direccionGrados: 135 }, { alturaM: 0.7, longitudM: 5, direccionGrados: -30 }] as Oleaje[]) {
      const a = new AguaDibujo(AGUA_MAR_EJEMPLO, oleaje);
      const vs = a.verticesMundoXZ();
      for (const t of tiempos) {
        a.actualizar(t);
        for (let i = 0; i < vs.length; i += 997) {
          const [x, z] = vs[i]!;
          expect(Math.abs(a.alturaEn(x, z) - superficieAgua(AGUA_MAR_EJEMPLO, x, z, t, oleaje))).toBeLessThan(1e-9);
        }
      }
      a.dispose();
    }
  });

  it('en precisión simple (la GPU) se aparta menos de 1 mm', () => {
    const u = uniformesOla(OLEAJE_1M_20M_EJEMPLO, true);
    let peor = 0;
    for (const t of [...tiempos, 3600]) {
      for (let x = -200; x <= 200; x += 13.7) {
        for (let z = -200; z <= 200; z += 17.3) peor = Math.max(peor, Math.abs(alturaDibujadaFloat32(x, z, t, u) - alturaDibujada(x, z, t, u)));
      }
    }
    expect(peor).toBeLessThan(0.001);
  });

  it('el Lago y el Mar en calma son planos al nivel del agua', () => {
    const lago = new AguaDibujo(AGUA_LAGO_EJEMPLO, OLEAJE_1M_20M_EJEMPLO);
    expect(lago.segmentos).toEqual([1, 1]);
    const calma = new AguaDibujo(AGUA_MAR_EJEMPLO, OLEAJE_CALMA);
    for (const t of tiempos) {
      for (const [x, z] of [[0, 0], [3.3, -9.1], [150, 120]] as [number, number][]) {
        expect(lago.alturaEn(x, z, t)).toBe(AGUA_LAGO_EJEMPLO.agua!.nivelM);
        expect(calma.alturaEn(x, z, t)).toBe(AGUA_MAR_EJEMPLO.agua!.nivelM);
      }
    }
  });

  it('«Menos movimiento» apaga el rizo de detalle pero no cambia la altura', () => {
    const a = new AguaDibujo(AGUA_MAR_EJEMPLO, OLEAJE_1M_20M_EJEMPLO);
    a.actualizar(12.5);
    const antes = a.alturaEn(7, -3);
    expect(a.uniformes.blDetalle.value).toBe(1);
    a.fijarMenosMovimiento(true);
    expect(a.uniformes.blDetalle.value).toBe(0);
    expect(a.alturaEn(7, -3)).toBe(antes);
    const destino = new EventTarget();
    a.escucharVista(destino);
    destino.dispatchEvent(new CustomEvent('bl:vista-cambio', { detail: { movimientoReducido: false } }));
    expect(a.uniformes.blDetalle.value).toBe(1);
  });

  it('el sombreador desplaza con la misma cuenta: los trozos de three se reemplazan', () => {
    const a = new AguaDibujo(AGUA_MAR_EJEMPLO, OLEAJE_1M_20M_EJEMPLO);
    const shader = { uniforms: {} as Record<string, unknown>, vertexShader: ShaderLib.toon!.vertexShader, fragmentShader: ShaderLib.toon!.fragmentShader };
    a.superficie.material.onBeforeCompile(shader as never, undefined as never);
    expect(shader.vertexShader).toContain('transformed.y += blH');
    expect(shader.vertexShader).toContain('blOndas[i].x * sin(blOndas[i].y * dot(blDirOla[i], xz) - blOndas[i].z * blTiempo + blOndas[i].w)');
    expect(shader.vertexShader).not.toContain('#include <beginnormal_vertex>');
    expect(shader.fragmentShader).toContain('blEspuma');
    expect(shader.uniforms.blOndas).toBe(a.uniformes.blOndas);
    const borde = { uniforms: {} as Record<string, unknown>, vertexShader: ShaderLib.basic!.vertexShader, fragmentShader: ShaderLib.basic!.fragmentShader };
    a.borde.material.onBeforeCompile(borde as never, undefined as never);
    expect(borde.vertexShader).toContain('transformed.y += blAltura(');
  });

  it('la malla tiene vértices suficientes para la onda más corta (con tope) y se rehace al cambiar el largo de ola', () => {
    expect(segmentosAgua([40, 10, 40], { alturaM: 1, longitudM: 20, direccionGrados: 0 }, true)).toEqual([33, 33]);
    expect(segmentosAgua([400, 10, 400], { alturaM: 0.5, longitudM: 5, direccionGrados: 0 }, true)).toEqual([DIBUJO_AGUA.segmentosMax, DIBUJO_AGUA.segmentosMax]);
    const a = new AguaDibujo({ ...AGUA_MAR_EJEMPLO, medidas: [40, 10, 40], posicion: [0, -5, 0] }, OLEAJE_1M_20M_EJEMPLO);
    expect(a.segmentos).toEqual([33, 33]);
    a.fijarOleaje({ alturaM: 2, longitudM: 40, direccionGrados: 0 });
    expect(a.segmentos).toEqual([17, 17]);
    expect(a.verticesMundoXZ()).toHaveLength(18 * 18);
  });
});
