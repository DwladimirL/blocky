// BL-T4-INTERFAZ · «Falta fuerza» sale una vez en la prueba: la banda del diagnóstico se queda y el aviso del HUD sobra si dice lo mismo.
import { describe, expect, it } from 'vitest';
import type { Diagnostico } from '../../../src/contratos/diagnostico';
import { diagnosticoDiceFaltaFuerza, sinFaltaFuerzaRepetida } from '../../../src/ui/un-aviso';
import { clavesCompactas, htmlVistaPrevia, resumenSinCalculo } from '../../../src/ui/vista-previa';
import { diferenciaGrafos } from '../../../src/stats/calculo';
import { carroDeFilas, def } from '../carro/ayudas';

const conPar: Diagnostico = {
  marcadas: [{ uid: 'motor-a', nivel: 'rojo', uso: 1.58, motivo: 'Motor: Falta fuerza' }],
  causantes: [{ uid: 'motor-a', deficit: { recurso: 'par', pedido: 838, disponible: 531, unidad: 'N·m' }, motivo: 'Falta fuerza: necesitas 838 N·m, tienes 531 N·m en las ruedas' }],
};
const conEnergia: Diagnostico = { marcadas: [], causantes: [{ deficit: { recurso: 'energia', pedido: 10, disponible: 8, unidad: 'kW' }, motivo: 'Falta energía' }] };
const datos = { faltaFuerza: { titulo: 'Falta fuerza' }, capacidad: [{ tipo: 'motor-ahogado' }], conVuelo: false };

describe('un solo «Falta fuerza»', () => {
  it('el diagnóstico lo dice cuando un causante es un déficit de par', () => {
    expect(diagnosticoDiceFaltaFuerza(conPar)).toBe(true);
    expect(diagnosticoDiceFaltaFuerza(conEnergia)).toBe(false);
    expect(diagnosticoDiceFaltaFuerza(null)).toBe(false);
    expect(diagnosticoDiceFaltaFuerza({ marcadas: [], causantes: [] })).toBe(false);
  });

  it('si la banda ya lo dice, el HUD no lo repite; lo demás del HUD no se toca', () => {
    const r = sinFaltaFuerzaRepetida(datos, conPar);
    expect(r.faltaFuerza).toBeNull();
    expect(r.capacidad).toEqual(datos.capacidad);
    expect(datos.faltaFuerza).not.toBeNull();
  });

  it('si la banda no lo dice (otro causante, o ninguno), el aviso del HUD se queda', () => {
    expect(sinFaltaFuerzaRepetida(datos, conEnergia)).toBe(datos);
    expect(sinFaltaFuerzaRepetida(datos, null)).toBe(datos);
  });

  it('sin aviso en el HUD no hay nada que quitar (mismo objeto)', () => {
    const sin = { faltaFuerza: null, capacidad: [] };
    expect(sinFaltaFuerzaRepetida(sin, conPar)).toBe(sin);
  });
});

describe('la hoja de colocar del teléfono: máximo 4 filas y una línea para lo que no se calcula', () => {
  const antes = carroDeFilas(3);
  const despues = carroDeFilas(5);
  const dif = diferenciaGrafos(antes, despues, def);

  it('muestra como mucho 4 filas, las que cambian primero', () => {
    const claves = clavesCompactas(dif.cambios);
    expect(claves.size).toBeLessThanOrEqual(4);
    const cambian = dif.cambios.filter((c) => c.sentido !== 'igual' && c.antes.valor !== null && c.despues.valor !== null).map((c) => c.clave);
    for (const k of cambian.slice(0, 4)) expect(claves.has(k)).toBe(true);
  });

  it('agrupa los «—» por su motivo en una sola línea', () => {
    const [a, b] = dif.cambios;
    const sin = (c: typeof a, nombre: string) => ({ ...c!, antes: { ...c!.antes, nombre, valor: null, motivo: 'no hay motor' }, despues: { ...c!.despues, nombre, valor: null, motivo: 'no hay motor' } });
    expect(resumenSinCalculo([sin(a, 'Potencia'), sin(b, 'Vel. máx.')])).toBe('— Potencia, Vel. máx.: no hay motor');
    expect(resumenSinCalculo([])).toBe('');
  });

  it('el HTML lleva las filas marcadas `data-compacta` y la línea de lo que no se calcula', () => {
    const html = htmlVistaPrevia({ titulo: 'Colocar Bloque', diferencia: dif, valida: true, pideConfirmar: true });
    expect(html).toContain('data-compacta="si"');
    expect(html).toContain('bl-vista__cuerpo');
    expect(html).toContain('data-accion="confirmar"');
  });
});
