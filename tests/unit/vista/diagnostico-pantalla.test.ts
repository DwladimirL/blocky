// BL-T4-VISTA · el diagnóstico en pantalla (D-35, D-45): qué piezas se marcan y cómo se dice. Con los datos de ejemplo y con el cálculo real del taller.
import { describe, expect, it } from 'vitest';
import type { Diagnostico } from '../../../src/contratos/diagnostico';
import { DIAGNOSTICO_EJEMPLO, DIAGNOSTICO_EMPATE_EJEMPLO, DIAGNOSTICO_VACIO } from '../../../src/contratos/ejemplos/diagnostico';
import { diagnosticarTaller } from '../../../src/diagnostico/diagnostico';
import { calcularHojaCarro } from '../../../src/stats/carro';
import { firmaDeMarcas, marcasDeDiagnostico, ESCALA_CONTORNO_MARCADO, ESCALA_CONTORNO_NORMAL } from '../../../src/render/marcas-diagnostico';
import { htmlDiagnostico, nivelDeAviso, resumenDiagnostico, sinAvisosDeActuador } from '../../../src/ui/diagnostico-html';
import { carro, def } from './ayudas';

describe('qué piezas se marcan (render-escena)', () => {
  it('amarillo y rojo salen de la marca de cada pieza, por uid', () => {
    const m = marcasDeDiagnostico(DIAGNOSTICO_EJEMPLO);
    expect([...m.keys()]).toEqual(['eje1']);
    expect(m.get('eje1')).toMatchObject({ nivel: 'amarillo', uso: 0.85, causante: false });
  });

  it('el causante lleva la insignia; si empatan, los dos', () => {
    const una = marcasDeDiagnostico(DIAGNOSTICO_EMPATE_EJEMPLO);
    expect(una.get('eje1')).toMatchObject({ nivel: 'rojo', causante: true });
    const dos: Diagnostico = {
      marcadas: [
        { uid: 'motor-1', nivel: 'rojo', uso: 1.04, motivo: 'Motor 1 pasa lo que aguanta' },
        { uid: 'motor-2', nivel: 'rojo', uso: 1.04, motivo: 'Motor 2 pasa lo que aguanta' },
      ],
      causantes: [
        { uid: 'motor-1', motivo: 'Motor 1' },
        { uid: 'motor-2', motivo: 'Motor 2' },
      ],
    };
    const m = marcasDeDiagnostico(dos);
    expect([...m.values()].filter((x) => x.causante).map((x) => x.uid)).toEqual(['motor-1', 'motor-2']);
  });

  it('un causante que el cálculo no listó entre las marcadas va en rojo; un déficit sin pieza no marca ninguna; null no marca nada', () => {
    const d: Diagnostico = { marcadas: [], causantes: [{ uid: 'bat1', motivo: 'La batería no da' }] };
    expect(marcasDeDiagnostico(d).get('bat1')).toMatchObject({ nivel: 'rojo', causante: true, uso: null });
    expect(marcasDeDiagnostico({ marcadas: [], causantes: [DIAGNOSTICO_EJEMPLO.causantes[0]!] }).size).toBe(0);
    expect(marcasDeDiagnostico(null).size).toBe(0);
    expect(marcasDeDiagnostico(DIAGNOSTICO_VACIO).size).toBe(0);
  });

  it('la firma solo cambia cuando cambia algo que se ve (no repinta cada cuadro)', () => {
    const a = firmaDeMarcas(marcasDeDiagnostico(DIAGNOSTICO_EMPATE_EJEMPLO));
    expect(firmaDeMarcas(marcasDeDiagnostico(structuredClone(DIAGNOSTICO_EMPATE_EJEMPLO)))).toBe(a);
    const otra = structuredClone(DIAGNOSTICO_EMPATE_EJEMPLO);
    otra.marcadas[0]!.uso = 1.7; // el mismo nivel y la misma pieza: no se ve distinto
    expect(firmaDeMarcas(marcasDeDiagnostico(otra))).toBe(a);
    otra.causantes = [];
    expect(firmaDeMarcas(marcasDeDiagnostico(otra))).not.toBe(a);
  });

  it('el contorno de una pieza marcada es más grueso que el normal', () => {
    expect(ESCALA_CONTORNO_MARCADO).toBeGreaterThan(ESCALA_CONTORNO_NORMAL);
  });
});

describe('cómo se dice (interfaz-informacion)', () => {
  it('E2 cerca: solo amarillos → nivel «cerca», con la cifra y la unidad de la pieza', () => {
    const d: Diagnostico = { marcadas: [{ uid: 'bat1', nivel: 'amarillo', uso: 0.86, motivo: 'Batería 1 al 86 % de su corriente.' }], causantes: [] };
    expect(nivelDeAviso(d)).toBe('cerca');
    const html = htmlDiagnostico(d, false);
    expect(html).toContain('bl-diag--cerca');
    expect(html).toContain('Batería 1 al 86 % de su corriente');
    expect(html).not.toContain('data-estimado');
  });

  it('E3 pasado: el aviso dice «Falta fuerza: necesitas … N·m, tienes … N·m» y el causante lleva la insignia «!»', () => {
    const d: Diagnostico = {
      marcadas: [{ uid: 'motor-a', nivel: 'rojo', uso: 1.58, motivo: 'Motor eléctrico: Falta fuerza: necesitas 838 N·m, tienes 531 N·m' }],
      causantes: [{ uid: 'motor-a', deficit: { recurso: 'par', pedido: 838, disponible: 531, unidad: 'N·m' }, motivo: 'Falta fuerza: necesitas 838 N·m, tienes 531 N·m' }],
    };
    expect(nivelDeAviso(d)).toBe('pasado');
    expect(resumenDiagnostico(d, false)).toBe('Falta fuerza: necesitas 838 N·m, tienes 531 N·m (158 %)');
    const html = htmlDiagnostico(d, false);
    expect(html).toContain('bl-diag--pasado');
    expect(html).toContain('bl-diag__insignia');
    expect(html).toContain('data-causante');
    expect(html).toMatch(/data-mueve="[^"]+/); // qué lo sube o lo baja
  });

  it('E4 empate: nombra a los dos causantes', () => {
    const t = resumenDiagnostico(DIAGNOSTICO_EMPATE_EJEMPLO, false);
    expect(t.startsWith('Causantes: ')).toBe(true);
    expect(t).toContain('El eje recorta el par');
    expect(t).toContain('La batería da 8000 W');
  });

  it('E5 taller: va con «≈» y la nota «estimado sin simular»', () => {
    const html = htmlDiagnostico(DIAGNOSTICO_EMPATE_EJEMPLO, true);
    expect(html).toContain('data-estimado');
    expect(html).toContain('estimado sin simular');
    expect(html).toContain('≈ 150 %');
  });

  it('sin nada que decir no hay aviso; lo que no se pudo calcular sale «—» con su motivo, nunca 0', () => {
    expect(htmlDiagnostico(DIAGNOSTICO_VACIO, false)).toBe('');
    expect(htmlDiagnostico(null, false)).toBe('');
    const html = htmlDiagnostico({ ...DIAGNOSTICO_EJEMPLO, sinCifra: [{ recurso: 'energia', motivo: 'no hay batería: no se sabe cuánta energía hay' }] }, true);
    expect(html).toContain('— no hay batería');
  });

  it('en la prueba, el actuador sin fuerza ya está en el HUD: no se repite como causante ni como pieza', () => {
    const d: Diagnostico = {
      marcadas: [
        { uid: 'a1', nivel: 'rojo', uso: 1.24, motivo: 'Bisagra con motor: necesita 248 N·m y da 200 N·m' },
        { uid: 'eje1', nivel: 'amarillo', uso: 0.85, motivo: 'El eje lleva 510 de sus 600 N·m (85 %).' },
      ],
      causantes: [{ uid: 'a1', deficit: { recurso: 'fuerza-actuador', pedido: 248, disponible: 200, unidad: 'N·m' }, motivo: 'Bisagra con motor: necesita 248 N·m y da 200 N·m' }],
    };
    const limpio = sinAvisosDeActuador(d);
    expect(limpio.causantes).toEqual([]);
    expect(limpio.marcadas.map((m) => m.uid)).toEqual(['eje1']);
    // La escena sí sigue pintando la pieza (eso no es un aviso).
    expect(marcasDeDiagnostico(d).get('a1')).toMatchObject({ nivel: 'rojo', causante: true });
    expect(sinAvisosDeActuador(DIAGNOSTICO_EJEMPLO)).toBe(DIAGNOSTICO_EJEMPLO);
  });
});

describe('con el cálculo real del taller, las marcas caen sobre piezas que existen', () => {
  it('cada uid marcado o causante es una pieza del grafo (se busca por uid, sin suponer un solo cuerpo)', () => {
    const g = carro();
    const d = diagnosticarTaller(g, def, calcularHojaCarro(g, def));
    const uids = new Set(g.piezas.map((p) => p.uid));
    const m = marcasDeDiagnostico(d);
    expect(m.size).toBeGreaterThan(0); // el carro de ejemplo sale con la batería al 80 % en el taller
    for (const uid of m.keys()) expect(uids.has(uid)).toBe(true);
    const html = htmlDiagnostico(d, true);
    expect(html).toContain('data-estimado');
  });
});
