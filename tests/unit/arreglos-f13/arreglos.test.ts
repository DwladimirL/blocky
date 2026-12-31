// BL-T13-ARREGLOS: los 7 arreglos de BL-F13-VIVO y los restos de BL-VR-16, uno por bloque. Lo de la pantalla se prueba en sus funciones puras; el recorrido
// en Chromium está en `tests/e2e/f13.cjs` y `tests/e2e/f13-dano.cjs`.
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { cargarCatalogo, CATALOGO_F13 } from '../../../src/catalogo';
import { acotarHelice, MASA_HELICE_KG, masaHeliceKg, sentidoDeHelice, signoGiroHelice } from '../../../src/catalogo/helice';
import { BARCO_MADERA_EJEMPLO, CARRO_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { Telemetria } from '../../../src/contratos/fisica';
import type { GrafoVehiculo, PiezaColocada } from '../../../src/contratos/vehiculo';
import { sentidoHeliceValido, VERSION_GRAFO } from '../../../src/contratos/vehiculo';
import { factorDelClima } from '../../../src/clima/factores';
import { diagnosticarPrueba, reiniciarDiagnosticoDePrueba } from '../../../src/diagnostico/diagnostico';
import { quitarAvisosPasajeros, terrenosDeLaHoja } from '../../../src/arranque/prueba';
import {
  avisoHeliceFuera,
  avisoHeliceSinMotor,
  avisoSeHunde,
  avisoSeSolto,
  escoraDeGiro,
  helicesSinMotor,
  pasoDelGolpePct,
  subeYBaja,
  textoPlacaAgua,
  textoPlacaHelicePrueba,
  textoSeHunde,
  textoSeSolto,
  type LecturaAgua,
} from '../../../src/manejo/prueba';
import { PARED, terrenosDeClima } from '../../../src/mundo/escenarios';
import { cantidadConDensidad, EfectosAgua, MAX_BURBUJAS, MAX_ESTELA, puntosASoltar } from '../../../src/render/estela';
import { calcularHojaCarro } from '../../../src/stats/carro';
import { cifraMargenAFlote, cifrasEnElAgua, masaVehiculoKg } from '../../../src/stats/agua';
import { estimarFlotacion } from '../../../src/stats/flotacion';
import { htmlEnElAgua, numeroConSigno, pasoDeFlecha, siguienteIndice, siguientePorLetra, textoFactor, vecesFrenada } from '../../../src/ui/clima';
import { resumenDiagnostico, textoCausante, traePorcentaje } from '../../../src/ui/diagnostico-html';
import { htmlBandaAviso, indiceEnCola, tonoDeAviso } from '../../../src/ui/modo-escenario';
import { estadoHojaHelice, htmlHojaHelice } from '../../../src/ui/panel-helice';
import { colliderEscalado, masaKg } from '../../../src/vehiculo/geometria';
import { Color, Quaternion, Vector3 } from 'three';

const cat = cargarCatalogo(CATALOGO_F13);
const def = cat.obtener;
const raiz = new URL('../../../', import.meta.url);
const leer = (ruta: string) => readFileSync(new URL(ruta, raiz), 'utf8');
const pieza = (uid: string, tipo: string, posicion: [number, number, number], extra: Partial<PiezaColocada> = {}): PiezaColocada => ({ uid, tipo, posicion, rotacion: [0, 0, 0], enGrilla: false, ...extra });

/** El barco de madera con motor y hélice (unida al motor si `conUnion`), como en `tests/unit/vr16/hoja-helice.test.ts`. */
function barco(conUnion: boolean, extra: Partial<PiezaColocada> = {}): GrafoVehiculo {
  const g: GrafoVehiculo = structuredClone(BARCO_MADERA_EJEMPLO);
  g.piezas.push(pieza('m1', 'motor-electrico', [0.25, 0.65, -0.75]), pieza('h1', 'helice', [0, 0.25, -1.06], extra));
  g.uniones.push({ uid: 'f1', tipo: 'fija', a: { pieza: 'c7', punto: 'y+' }, b: { pieza: 'm1', punto: 'base' } });
  g.uniones.push({ uid: 'f2', tipo: 'fija', a: { pieza: 'c7', punto: 'z-' }, b: { pieza: 'h1', punto: 'eje' } });
  if (conUnion) g.uniones.push({ uid: 'f3', tipo: 'bisagra', a: { pieza: 'h1', punto: 'eje' }, b: { pieza: 'm1', punto: 'base' } });
  return g;
}

describe('1 · la hoja Clima usa su propia clase de ayuda (no `.bl-ayuda`, la hoja de atajos fija a pantalla completa)', () => {
  it('clima.ts no pone la clase `bl-ayuda` en ningún elemento; usa `bl-hoja-clima__ayuda`', () => {
    const ts = leer('src/ui/clima.ts');
    expect(ts).not.toMatch(/class="[^"]*\bbl-ayuda\b(?!-)/);
    expect(ts).not.toContain('bl-ayuda--teclas');
    expect(ts).toContain('bl-hoja-clima__ayuda');
    expect(ts).toContain('bl-hoja-clima__teclas');
  });

  it('clima.css no define `.bl-ayuda` y la ayuda de la hoja no es fija', () => {
    const css = leer('src/ui/clima.css');
    expect(css).not.toMatch(/\.bl-ayuda\s*[{,]/);
    const regla = css.match(/\.bl-hoja-clima__ayuda\s*\{[^}]*\}/)?.[0] ?? '';
    expect(regla).not.toBe('');
    expect(regla).not.toMatch(/position\s*:\s*fixed/);
  });

  it('«En el agua» (htmlEnElAgua) pone su motivo con la clase propia', () => {
    const html = htmlEnElAgua(null, [], 'sin materiales');
    expect(html).toContain('<p class="bl-hoja-clima__ayuda">sin materiales</p>');
    expect(html).not.toMatch(/class="bl-ayuda"/);
  });
});

describe('2 · avisos de F13 en la banda (A8, A9, A11 y A12 nuevo)', () => {
  it('A8 «Se hunde» es worse, con la cifra masa contra empuje y qué hacer', () => {
    const a = avisoSeHunde(4793, 6018);
    expect(a).toMatchObject({ tipo: 'se-hunde', tono: 'worse', clave: 'se-hunde' });
    expect(a.titulo).toBe('Se hunde: le faltan 4793 kg de empuje.');
    expect(a.cifra).toBe('Masa 6018 kg contra empuje 1225 kg: el agua lo cubre entero.');
    expect(a.queHacer).toMatch(/^Quita 4793 kg o suma volumen/);
    // Sin cifra: dice qué pasa sin inventar números.
    expect(avisoSeHunde(null, 100).titulo).toBe('Se hunde: pesa más de lo que el agua puede sostener.');
  });

  it('A11 dice «Empuje 0 N» y es warn; A12 «La hélice no gira: ningún motor la mueve», warn, una por hélice', () => {
    const a11 = avisoHeliceFuera();
    expect(a11).toMatchObject({ tipo: 'helice-fuera-del-agua', tono: 'warn', titulo: 'La hélice no empuja: está fuera del agua.' });
    expect(a11.cifra).toMatch(/^Empuje 0 N\./);
    const a12 = avisoHeliceSinMotor('h1');
    expect(a12).toMatchObject({ tipo: 'helice-sin-motor', tono: 'warn', clave: 'helice-sin-motor:h1', id: 'h1', titulo: 'La hélice no gira: ningún motor la mueve.' });
    expect(a12.cifra).toMatch(/^Empuje 0 N\./);
  });

  it('A12 sale para la hélice sin bisagra con el motor, y no cuando el motor la mueve', () => {
    expect(helicesSinMotor(barco(false), def)).toEqual(['h1']);
    expect(helicesSinMotor(barco(true), def)).toEqual([]);
    expect(helicesSinMotor(structuredClone(CARRO_EJEMPLO), def)).toEqual([]);
  });

  it('la banda: los worse van primero (A9 con «+1» aunque otro llegó antes), los warn al final; el tono va en el aviso', () => {
    const fuera = avisoHeliceFuera();
    const solto = avisoSeSolto('p1', 'Frente', 150_000, 120_000);
    const hunde = avisoSeHunde(10, 100);
    const cola = [fuera];
    cola.splice(indiceEnCola(cola, solto), 0, solto);
    expect(cola.map((a) => a.tipo)).toEqual(['se-solto', 'helice-fuera-del-agua']);
    cola.splice(indiceEnCola(cola, hunde), 0, hunde);
    expect(cola.map((a) => a.tipo)).toEqual(['se-solto', 'se-hunde', 'helice-fuera-del-agua']);
    expect(indiceEnCola(cola, avisoHeliceSinMotor('h'))).toBe(3);
    expect(tonoDeAviso(solto)).toBe('worse');
    // Un aviso de F12 (sin tono) es warn, como siempre.
    expect(tonoDeAviso({ tipo: 'cinta-quieta', clave: 'c', titulo: 't', cifra: 'c', queHacer: 'q' })).toBe('warn');
    const html = htmlBandaAviso(solto, 1, true);
    expect(html).toContain('+1');
    expect(html).toContain('aria-label="Cerrar el detalle"');
    expect(html).toContain('<strong>Qué hacer:</strong>');
    expect(html).toContain('data-aviso12="cerrar"');
  });

  it('la banda pinta `data-tono` y el CSS da a worse su color de borde (nunca solo el color: el título lo dice)', () => {
    expect(leer('src/perezoso/banda-avisos.ts')).toContain('this.el.dataset.tono = tonoDeAviso(a)');
    expect(leer('src/ui/modo-escenario.css')).toMatch(/\.bl-aviso12\[data-tono="worse"\]\s*\{[^}]*--worse/);
  });
});

describe('3 · un solo texto al soltarse: nombre de la pieza, la misma forma del % y espacio de miles', () => {
  const telemetria = (pieza: string, cuelga: string[]): Telemetria => ({
    velocidadKmh: 0,
    altitudM: 0,
    aceleracionG: 0,
    inclinacionGrados: 0,
    tiempoPasoMs: 1,
    soltadas: [{ pieza, uniones: ['u'], fuerzaN: 442_690, capacidadN: 120_000, cuelga }],
  });

  it('la banda y el diagnóstico dicen «Frente», «442 690 N», «120 000 N» y «la pasó un 269 %»; el diagnóstico no suma «(369 %)»', () => {
    const g: GrafoVehiculo = structuredClone(CARRO_EJEMPLO);
    const a = g.piezas[0]!;
    a.nombre = 'Frente';
    reiniciarDiagnosticoDePrueba(g);
    const d = diagnosticarPrueba({ grafo: g, def, telemetria: telemetria(a.uid, [a.uid]), hoja: calcularHojaCarro(g, def), acelerador: 0, tiempoMs: 0 });
    const causante = d.causantes.find((c) => c.uid === a.uid)!;
    expect(causante.motivo).toBe('Frente se soltó: golpe de 442 690 N contra 120 000 N que aguanta su unión; la pasó un 269 %');
    const linea = textoCausante(causante, d, false);
    expect(linea).not.toContain('369');
    expect(resumenDiagnostico(d, false)).toContain('la pasó un 269 %');
    const banda = avisoSeSolto(a.uid, 'Frente', 442_690, 120_000);
    expect(banda.titulo).toBe('Se soltó Frente: golpe de 442 690 N.');
    expect(banda.cifra).toBe('Su unión aguanta 120 000 N y el golpe la pasó un 269 %.');
    expect(textoSeSolto('Frente', 442_690, 120_000)).toContain('la pasó un 269 %');
    expect(pasoDelGolpePct(442_690, 120_000)).toBe(269);
    // Ninguno lleva el punto de miles («442.690»).
    for (const t of [causante.motivo, linea, banda.titulo, banda.cifra]) expect(t).not.toMatch(/\d\.\d{3}/);
  });

  it('los demás motivos (sin «la pasó un N %») siguen con su «(N %)», como antes', () => {
    expect(traePorcentaje('Bloque pasa lo que aguanta: usa el 137 %')).toBe(false);
    expect(traePorcentaje('Frente se soltó: golpe de 1 N contra 1 N que aguanta su unión; la pasó un 0 %')).toBe(true);
  });
});

describe('4 · los avisos pasajeros de la prueba se van al volver al taller', () => {
  it('quitarAvisosPasajeros vacía `.bl-avisos`', () => {
    const vaciar = vi.fn();
    const raiz = { querySelector: (s: string) => (s === '.bl-avisos' ? { replaceChildren: vaciar } : null) } as unknown as ParentNode;
    quitarAvisosPasajeros(raiz);
    expect(vaciar).toHaveBeenCalledTimes(1);
  });

  it('volverAlTaller los quita con ?f13, tras mostrar el resumen del daño (`prueba.salir()` va antes)', () => {
    const ts = leer('src/arranque/prueba.ts');
    const volver = ts.slice(ts.indexOf('function volverAlTaller'));
    expect(volver.indexOf('prueba.salir()')).toBeLessThan(volver.indexOf('quitarAvisosPasajeros(ctx.raiz)'));
    expect(volver).toMatch(/if \(ctx\.f13\) \{\s*quitarAvisosPasajeros/);
  });
});

describe('5 · «Masa a flote» es el margen con signo (decisión a del central)', () => {
  it('un casco de acero: negativa, con «Le faltan N kg…», igual al aviso A8', () => {
    const g: GrafoVehiculo = { ...structuredClone(CARRO_EJEMPLO), piezas: [0, 1, 2, 3].map((i) => pieza(`a${i}`, 'bloque', [0, 0.25, i * 0.5], { material: 'acero' })), uniones: [0, 1, 2].map((i) => ({ uid: `u${i}`, tipo: 'fija' as const, a: { pieza: `a${i}`, punto: 'z+' }, b: { pieza: `a${i + 1}`, punto: 'z-' } })) };
    const r = cifrasEnElAgua(g, def)!;
    const masa = r.cifras.find((c) => c.nombre === 'Masa a flote')!;
    const est = estimarFlotacion(g, def).vehiculo;
    expect(r.flota).toBe(false);
    expect(masa.valor).not.toBeNull();
    expect(masa.valor!).toBeLessThan(0);
    expect(masa.valor!).toBeCloseTo(est.masaAFlote.valor! - masaVehiculoKg(g, def), 6);
    const faltan = -masa.valor!;
    expect(masa.queLaMueve).toMatch(new RegExp(`^Le faltan ${numeroConSigno(faltan).replace(/ /g, ' ')} kg de empuje`));
    // El aviso A8 de la prueba dice lo mismo con la misma cuenta (masa − ρ·V).
    expect(textoSeHunde(faltan)).toContain(`le faltan ${numeroConSigno(faltan)} kg`);
    // El significado de `masaAFlote` del contrato no cambia: sigue siendo ρ·V (positiva).
    expect(est.masaAFlote.valor!).toBeGreaterThan(0);
    const html = htmlEnElAgua(r.flota, r.cifras);
    expect(html).toContain(`≈ −${numeroConSigno(faltan)} kg`);
  });

  it('el barco que flota: positiva, lo que aún lleva sin hundirse', () => {
    const g = barco(true);
    const r = cifrasEnElAgua(g, def)!;
    const masa = r.cifras.find((c) => c.nombre === 'Masa a flote')!;
    expect(r.flota).toBe(true);
    expect(masa.valor!).toBeGreaterThan(0);
    expect(masa.queLaMueve).toMatch(/^Lo que aún puede llevar sin hundirse/);
  });

  it('sin cifra en el contrato, «—» con su motivo (nunca 0)', () => {
    const c = cifraMargenAFlote({ nombre: 'Masa a flote', valor: null, unidad: 'kg', estimada: true, queLaMueve: 'x', decimales: 0, motivo: 'sin materiales' }, 10);
    expect(c.valor).toBeNull();
    expect(c.motivo).toBe('sin materiales');
  });

  it('numeroConSigno: signo menos tipográfico, coma decimal, espacio de miles desde 5 cifras', () => {
    expect(numeroConSigno(-4793)).toBe('−4793');
    expect(numeroConSigno(-14793.4)).toBe('−14 793');
    expect(numeroConSigno(0.315, 2)).toBe('0,32');
    expect(numeroConSigno(-0.001, 0)).toBe('0');
  });
});

describe('6 · flechas en la hoja Clima: ↑ ↓ recorren Terreno, ← → pasan de pestaña', () => {
  it('pasoDeFlecha y siguienteIndice', () => {
    expect(pasoDeFlecha('ArrowDown', 'vertical')).toBe(1);
    expect(pasoDeFlecha('ArrowUp', 'vertical')).toBe(-1);
    expect(pasoDeFlecha('ArrowLeft', 'vertical')).toBe(0);
    expect(pasoDeFlecha('ArrowRight', 'horizontal')).toBe(1);
    expect(pasoDeFlecha('ArrowDown', 'horizontal')).toBe(0);
    expect(pasoDeFlecha('ArrowDown', null)).toBe(0);
    expect(siguienteIndice(0, 1, 8)).toBe(1);
    expect(siguienteIndice(7, 1, 8)).toBe(7);
    expect(siguienteIndice(0, -1, 8)).toBe(0);
    expect(siguienteIndice(-1, 1, 8)).toBe(0);
    expect(siguienteIndice(0, 1, 0)).toBe(-1);
  });

  it('una letra salta al terreno siguiente que empieza con ella (sin tildes ni mayúsculas, dando la vuelta)', () => {
    const n = ['Suelo con rampa', 'Lomas', 'Pared', 'Lago', 'Mar'];
    expect(siguientePorLetra(n, 0, 'l')).toBe(1);
    expect(siguientePorLetra(n, 1, 'L')).toBe(3);
    expect(siguientePorLetra(n, 3, 'l')).toBe(1);
    expect(siguientePorLetra(['Ñandú', 'Ébano'], 0, 'e')).toBe(1);
    expect(siguientePorLetra(n, 0, 'z')).toBe(-1);
  });
});

describe('7 · placas del agua, estela y burbujas', () => {
  const base: LecturaAgua = {
    terreno: 'lago',
    conOleaje: false,
    sumergida: 0.23,
    seHunde: false,
    velocidadKmh: 6.2,
    escoraGrados: 2.4,
    subeBajaM: 0.05,
    caladoM: 0.316,
    helices: { cantidad: 1, rpm: 1180.4, empujeN: 977.6 },
  };

  it('W3, W4, W5, se hunde y HE5', () => {
    expect(textoPlacaAgua({ ...base, sumergida: 0 })).toBe('Lago · baja por la rampa a 6 km/h');
    // En un terreno sin agua no hay línea del agua (solo la de la hélice).
    expect(textoPlacaAgua({ ...base, terreno: null, sumergida: 0 })).toBeNull();
    expect(textoPlacaAgua({ ...base, terreno: 'mar', sumergida: 0 })).toBe('Mar · ve hasta el agua a 6 km/h');
    expect(textoPlacaAgua(base)).toBe('A flote · calado ≈ 0,32 m · escora 2°');
    expect(textoPlacaAgua({ ...base, terreno: 'mar', conOleaje: true, subeBajaM: 0.88 })).toBe('A flote · sube y baja 0,9 m · escora 2°');
    expect(textoPlacaAgua({ ...base, seHunde: true, sumergida: 0.86 })).toBe('Se hunde · 86 % bajo el agua');
    expect(textoPlacaHelicePrueba(base)).toBe('Hélice · 1180 rpm · empuje 978 N');
    expect(textoPlacaHelicePrueba({ helices: { cantidad: 2, rpm: 1200, empujeN: 12_345 } })).toBe('Hélices (2) · 1200 rpm · empuje 12 345 N');
    expect(textoPlacaHelicePrueba({ helices: null })).toBeNull();
  });

  it('escora del chasis y sube y baja', () => {
    expect(escoraDeGiro(new Quaternion())).toBeCloseTo(0, 9);
    expect(escoraDeGiro(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), (8 * Math.PI) / 180))).toBeCloseTo(8, 6);
    // Cabecear (giro alrededor de X) no es escora.
    expect(escoraDeGiro(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), 0.3))).toBeCloseTo(0, 9);
    expect(subeYBaja([0.1, 0.9, 0.4])).toBeCloseTo(0.8, 9);
    expect(subeYBaja([1])).toBeNull();
  });

  it('la cantidad baja con la calidad (0 en el escalón sin efectos)', () => {
    expect(cantidadConDensidad(MAX_ESTELA, 1)).toBe(MAX_ESTELA);
    expect(cantidadConDensidad(MAX_ESTELA, 0.5)).toBe(MAX_ESTELA / 2);
    expect(cantidadConDensidad(MAX_BURBUJAS, 0)).toBe(0);
    expect(puntosASoltar(90, 1, 0.5, 0.4)).toEqual({ soltar: 45, resto: expect.closeTo(0.4, 9) });
  });

  it('la estela sale de la hélice que empuja bajo el agua; las burbujas suben del que se hunde hasta la superficie', () => {
    const e = new EfectosAgua(new Color('#eaf5fb'));
    e.fijarDensidad(1);
    for (let i = 0; i < 10; i++) e.actualizar(0.05, { nivelM: 0, helices: [{ centro: [0, -0.4, -1], empujeN: 400, sumergida: 1 }], hundido: { centro: [0, -1, 0], fraccion: 0.9 } });
    expect(e.cantidad.estela).toBeGreaterThan(20);
    expect(e.cantidad.burbujas).toBeGreaterThan(10);
    for (let i = 0; i < e.cantidad.burbujas; i++) expect(e.burbujas.posicion(i)[1]).toBeLessThan(0);
    // Fuera del agua o sin empuje: nada nuevo; al volver al taller, se vacía.
    const f = new EfectosAgua(new Color('#fff'));
    f.actualizar(0.5, { nivelM: 0, helices: [{ centro: [0, 1, 0], empujeN: 0, sumergida: 0 }], hundido: null });
    expect(f.cantidad).toEqual({ estela: 0, burbujas: 0 });
    // Con la calidad más baja no hay ninguno.
    const g = new EfectosAgua(new Color('#fff'));
    g.fijarDensidad(0);
    g.actualizar(0.1, { nivelM: 0, helices: [{ centro: [0, -0.4, 0], empujeN: 400, sumergida: 1 }], hundido: { centro: [0, -1, 0], fraccion: 1 } });
    expect(g.cantidad).toEqual({ estela: 0, burbujas: 0 });
    e.vaciar();
    expect(e.cantidad).toEqual({ estela: 0, burbujas: 0 });
  });
});

describe('8 · restos de BL-VR-16', () => {
  it('«Pared» está en la hoja «Clima y terreno», tras los secos y antes del Lago', () => {
    const lista = terrenosDeLaHoja(terrenosDeClima());
    expect(lista).toHaveLength(terrenosDeClima().length + 1);
    const ids = lista.map((e) => e.id);
    expect(ids.indexOf(PARED.id)).toBe(ids.indexOf('lago') - 1);
    expect(terrenosDeLaHoja(lista)).toHaveLength(lista.length);
  });

  it('el diámetro elegido cambia el disco (dibujo y choque) y la masa de la hélice', () => {
    const d = def('helice')!;
    const p = pieza('h1', 'helice', [0, 0, 0], { helice: { diametroM: 0.6, pasoM: 0.25 } });
    const c = colliderEscalado(d, p);
    expect(c.tipo === 'cilindro' && c.radio).toBeCloseTo(0.3, 9);
    expect(masaKg(d, p)).toBeCloseTo(masaHeliceKg(0.6), 9);
    expect(masaKg(d, p)).toBeCloseTo(MASA_HELICE_KG * 8, 9);
    // Sin diámetro propio: la de siempre.
    const q = pieza('h2', 'helice', [0, 0, 0]);
    expect(colliderEscalado(d, q)).toEqual(d.collider);
    expect(masaKg(d, q)).toBe(MASA_HELICE_KG);
  });

  it('las piezas sin `helice` en su definición quedan igual en masa y collider aunque traigan el campo', () => {
    for (const d of CATALOGO_F13.piezas) {
      if (d.helice) continue;
      const p = pieza('x', d.id, [0, 0, 0]);
      const conCampo = { ...p, helice: { diametroM: 1, pasoM: 1 } };
      expect(colliderEscalado(d, conCampo)).toEqual(colliderEscalado(d, p));
      expect(masaKg(d, conCampo)).toBe(masaKg(d, p));
    }
  });

  it('sentido de giro: campo aditivo (VERSION_GRAFO sigue en 1), se queda al cambiar diámetro o paso, y gira al revés a la izquierda', () => {
    expect(VERSION_GRAFO).toBe(1);
    expect(sentidoHeliceValido(undefined)).toBe('derecha');
    expect(sentidoHeliceValido('izquierda')).toBe('izquierda');
    expect(sentidoHeliceValido('arriba')).toBe('derecha');
    expect(acotarHelice({ diametroM: 0.5 }, { diametroM: 0.3, pasoM: 0.25, sentido: 'izquierda' }).helice).toEqual({ diametroM: 0.5, pasoM: 0.25, sentido: 'izquierda' });
    expect(acotarHelice({ diametroM: 0.4, pasoM: 0.3 }).helice).toEqual({ diametroM: 0.4, pasoM: 0.3 });
    expect(sentidoDeHelice({ helice: { sentido: 'izquierda' } })).toBe('izquierda');
    expect(sentidoDeHelice({})).toBe('derecha');
    expect(signoGiroHelice('izquierda')).toBe(-1);
    expect(signoGiroHelice('derecha')).toBe(1);
  });

  it('Ajustar · Hélice muestra el sentido elegido (dos botones de radio, el elegido marcado)', () => {
    const g = barco(true, { helice: { diametroM: 0.3, pasoM: 0.25, sentido: 'izquierda' } });
    const e = estadoHojaHelice(g, def, 'h1')!;
    expect(e.sentido).toBe('izquierda');
    const html = htmlHojaHelice(e);
    expect(html).toContain('role="radiogroup" aria-label="Sentido de giro"');
    expect(html).toContain('data-helice-sentido="izquierda" aria-checked="true"');
    expect(html).toContain('data-helice-sentido="derecha" aria-checked="false"');
    expect(estadoHojaHelice(barco(true), def, 'h1')!.sentido).toBe('derecha');
  });

  it('el taller lo aplica como un paso con nombre del historial («Sentido de la hélice»)', () => {
    expect(leer('src/editor/taller/ajustar.ts')).toContain("'Sentido de la hélice'");
  });
});

describe('9 · desvío declarado: lluvia al 60 % da agarre ×0,83 (tabla con fuente), frenada ≈ 1,2 veces', () => {
  it('la hoja muestra la cifra de la tabla', () => {
    const f = factorDelClima({ tipo: 'lluvia', intensidad: 0.6 });
    expect(textoFactor(f.agarre)).toBe('×0,83');
    expect(vecesFrenada(f.agarre)!).toBeCloseTo(1.2, 1);
  });
});
