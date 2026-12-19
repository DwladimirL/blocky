// BL-VR-16: la hoja «Ajustar · Hélice» (`Helice.md` HE3 y HE4): diámetro y paso dentro de sus rangos, «Empuje en el agua» con qué la sube o la baja, la placa y,
// sin motor, «—» con la línea `warn` y «Unir al motor». Lo que muestra es puro (`estadoHojaHelice`, `htmlHojaHelice`); el recorte, `acotarHelice`.
import { describe, expect, it } from 'vitest';
import { cargarCatalogo, CATALOGO_F13, HELICE_POR_DEFECTO, RANGOS_HELICE } from '../../../src/catalogo';
import { acotarHelice, heliceDePieza, PASO_AJUSTE_HELICE_M } from '../../../src/catalogo/helice';
import { BARCO_MADERA_EJEMPLO } from '../../../src/contratos/ejemplos/f13';
import type { GrafoVehiculo, PiezaColocada } from '../../../src/contratos/vehiculo';
import { accionesTallerPara, tieneAjuste } from '../../../src/contratos/seleccion';
import { unirHeliceAlMotor } from '../../../src/editor/taller/ajustar';
import { estadoHojaHelice, htmlHojaHelice, motoresDeHelice, NOTA_HELICE, rpmDeHelice, textoCifra, textoPlacaHelice, TEXTO_SIN_MOTOR } from '../../../src/ui/panel-helice';

const cat = cargarCatalogo(CATALOGO_F13);
const def = cat.obtener;
const pieza = (uid: string, tipo: string, posicion: [number, number, number], extra: Partial<PiezaColocada> = {}): PiezaColocada => ({ uid, tipo, posicion, rotacion: [0, 0, 0], enGrilla: false, ...extra });

function barco(conUnion: boolean, extra: Partial<PiezaColocada> = {}): GrafoVehiculo {
  const g: GrafoVehiculo = structuredClone(BARCO_MADERA_EJEMPLO);
  g.piezas.push(pieza('m1', 'motor-electrico', [0.25, 0.65, -0.75]), pieza('h1', 'helice', [0, 0.25, -1.06], extra));
  g.uniones.push({ uid: 'f1', tipo: 'fija', a: { pieza: 'c7', punto: 'y+' }, b: { pieza: 'm1', punto: 'base' } });
  g.uniones.push({ uid: 'f2', tipo: 'fija', a: { pieza: 'c7', punto: 'z-' }, b: { pieza: 'h1', punto: 'eje' } });
  if (conUnion) g.uniones.push({ uid: 'f3', tipo: 'bisagra', a: { pieza: 'h1', punto: 'eje' }, b: { pieza: 'm1', punto: 'base' } });
  return g;
}

describe('Ajustar se abre sobre una hélice (cambio aditivo de contrato: `tieneAjuste`)', () => {
  it('la hélice tiene algo que ajustar y la barra contextual ofrece Ajustar, disponible', () => {
    expect(tieneAjuste(def('helice'))).toBe(true);
    const a = accionesTallerPara({ tipo: 'pieza', pieza: 'h1' }, barco(true), def).find((x) => x.herramienta === 'ajustar');
    expect(a?.disponible).toBe(true);
    // Lo de antes no cambia: un bloque sigue sin Ajustar.
    expect(tieneAjuste(def('bloque'))).toBe(false);
  });
});

describe('acotarHelice', () => {
  it('deja los valores dentro de RANGOS_HELICE, al mm, y dice qué recortó', () => {
    expect(acotarHelice({ diametroM: 0.4, pasoM: 0.3 })).toEqual({ helice: { diametroM: 0.4, pasoM: 0.3 }, recortada: null });
    expect(acotarHelice({ diametroM: 0.12345, pasoM: 0.3 }).helice.diametroM).toBe(0.123);
    const r = acotarHelice({ diametroM: 5, pasoM: 0.01 });
    expect(r.helice).toEqual({ diametroM: RANGOS_HELICE.diametroM[1], pasoM: RANGOS_HELICE.pasoM[0] });
    expect(r.recortada).toBe('Fuera de rango: el diámetro va de 0,1 a 1,2 m; el paso va de 0,05 a 1,5 m.');
    expect(acotarHelice({ diametroM: Number.NaN }, HELICE_POR_DEFECTO).helice).toEqual(HELICE_POR_DEFECTO);
  });
});

describe('estado de la hoja Ajustar · Hélice', () => {
  it('HE3: con motor, el empuje estimado a las rpm del motor, con unidad, «≈» y qué lo mueve; la placa con Ø y paso', () => {
    const g = barco(true);
    expect(motoresDeHelice(g, def, 'h1')).toEqual(['m1']);
    expect(rpmDeHelice(g, def, 'h1')).toBe(1200);
    const e = estadoHojaHelice(g, def, 'h1')!;
    expect(e.helice).toEqual(HELICE_POR_DEFECTO);
    expect(e.empuje.unidad).toBe('N');
    expect(e.empuje.estimada).toBe(true);
    expect(e.empuje.valor!).toBeGreaterThan(1000);
    expect(e.empuje.queLaMueve).toMatch(/Sube con más giro.*1[ .\u00a0]?200 rpm del Motor eléctrico/);
    expect(e.aviso).toBeNull();
    expect(e.placa).toBe('Hélice · Ø 0,30 m · paso 0,25 m');
    expect(e.antes).toBeNull();
  });

  it('más diámetro o más paso empujan más (vista previa con el antes); los de la pieza mandan sobre los de la definición', () => {
    const g = barco(true);
    const base = estadoHojaHelice(g, def, 'h1')!.empuje.valor!;
    const masD = estadoHojaHelice(g, def, 'h1', { diametroM: 0.4, pasoM: 0.25 })!;
    expect(masD.empuje.valor!).toBeGreaterThan(base);
    expect(masD.antes!.valor).toBeCloseTo(base, 6);
    expect(estadoHojaHelice(g, def, 'h1', { diametroM: 0.3, pasoM: 0.4 })!.empuje.valor!).toBeGreaterThan(base);
    expect(estadoHojaHelice(g, def, 'h1', HELICE_POR_DEFECTO)!.antes).toBeNull();
    const propia = barco(true, { helice: { diametroM: 0.5, pasoM: 0.4 } });
    expect(heliceDePieza(propia.piezas.find((p) => p.uid === 'h1')!, def('helice'))).toEqual({ diametroM: 0.5, pasoM: 0.4 });
    expect(estadoHojaHelice(propia, def, 'h1')!.placa).toBe('Hélice · Ø 0,50 m · paso 0,40 m');
  });

  it('HE4: sin motor, «—» con su motivo (nunca 0), la línea warn, la placa «sin motor · 0 N» y «Unir al motor» con el motor más cercano', () => {
    const g = barco(false);
    const e = estadoHojaHelice(g, def, 'h1')!;
    expect(e.empuje.valor).toBeNull();
    expect(e.empuje.motivo).toBe('ningún motor la mueve');
    expect(textoCifra(e.empuje)).toBe('— (ningún motor la mueve)');
    expect(e.aviso).toBe(TEXTO_SIN_MOTOR);
    expect(e.placa).toBe(textoPlacaHelice(HELICE_POR_DEFECTO, false));
    expect(e.placa).toBe('Hélice · sin motor · 0 N');
    expect(e.motorParaUnir).toEqual({ uid: 'm1', nombre: 'Motor eléctrico' });
    // Tras «Unir al motor», ya empuja.
    const r = unirHeliceAlMotor(g, def, 'h1');
    expect(r.ok && estadoHojaHelice(r.grafo, def, 'h1')!.empuje.valor).toBeGreaterThan(1000);
    // Sin ningún motor en el vehículo, no hay botón.
    const sinMotor = { ...g, piezas: g.piezas.filter((p) => p.uid !== 'm1'), uniones: g.uniones.filter((u) => u.b.pieza !== 'm1') };
    expect(estadoHojaHelice(sinMotor, def, 'h1')!.motorParaUnir).toBeNull();
    expect(estadoHojaHelice(g, def, 'c1')).toBeNull();
  });
});

describe('HTML de la hoja (teclado y toque)', () => {
  it('dos barras con − / + de 44 px, rango y paso de 1 cm, «Más (2)» en mm, la cifra con qué la mueve y la nota', () => {
    const html = htmlHojaHelice(estadoHojaHelice(barco(true), def, 'h1')!);
    expect(html).toContain('Cuánto empuja en el agua');
    expect(html.match(/type="range"/g)).toHaveLength(2);
    expect(html).toContain(`min="${RANGOS_HELICE.diametroM[0]}" max="${RANGOS_HELICE.diametroM[1]}" step="${PASO_AJUSTE_HELICE_M}"`);
    expect(html).toContain('aria-label="Diámetro (m)"');
    expect(html).toContain('aria-label="Paso (m)"');
    expect(html.match(/data-helice-paso="-1"/g)).toHaveLength(2);
    expect(html.match(/data-helice-paso="1"/g)).toHaveLength(2);
    expect(html).toContain('<summary class="bl-boton">Más (2) · en mm</summary>');
    expect(html).toContain('data-helice-mm="diametroM" min="100" max="1200" step="1" value="300"');
    expect(html).toContain('data-helice-mm="pasoM" min="50" max="1500" step="1" value="250"');
    expect(html).toMatch(/Empuje en el agua<\/span><b>≈ 1\.?\d{3} N<\/b>/);
    expect(html).toContain(NOTA_HELICE);
    expect(html).not.toContain('bl-ayuda--warn');
  });

  it('sin motor: la línea `.bl-ayuda--warn` (selector de HE4) y el botón «Unir al Motor eléctrico»', () => {
    const html = htmlHojaHelice(estadoHojaHelice(barco(false), def, 'h1')!);
    expect(html).toContain('class="bl-ayuda--warn bl-helice__aviso"');
    expect(html).toContain('<b>Ningún motor la mueve.</b>');
    expect(html).toContain('data-prueba="helice-unir-motor">Unir al Motor eléctrico</button>');
    expect(html).toContain('— (ningún motor la mueve)');
  });

  it('el CSS sale de los tokens: 44 px por --touch-min y el color de la pieza', async () => {
    const fs = await import('node:fs');
    const css = fs.readFileSync('src/ui/helice.css', 'utf8');
    expect(css).toContain('var(--touch-min)');
    expect(css).toContain('var(--piece-helice)');
    expect(css).not.toMatch(/#[0-9a-f]{3,6}\b/i);
  });
});
