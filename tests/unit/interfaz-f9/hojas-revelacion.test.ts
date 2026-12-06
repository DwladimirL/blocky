// F9 (BL-T9-INTERFAZ): revelación progresiva de las hojas de herramienta (`Herramientas.md`): lo que se ve sin abrir «Más» y lo plegado detrás.
// Se cuenta con `contarControles` sobre el mismo HTML que dibuja cada hoja (botones, campos, listas, pestañas; nada de lo `hidden`).
import { describe, expect, it } from 'vitest';
import type { EstadoHerramientaUnir } from '../../../src/editor/herramienta-unir';
import { contarControles, fijarMasAbierto, htmlBotonMas, htmlCabezaHoja, masAbierto } from '../../../src/ui/barra-contextual';
import { cambioDeCampo, htmlForma, recorteDeCampo, type EstadoPanel } from '../../../src/ui/panel-forma';
import { htmlEsculpir, type EstadoEsculpir } from '../../../src/ui/panel-esculpir';
import { htmlUnir } from '../../../src/ui/panel-unir';

const FORMA: NonNullable<EstadoPanel['forma']> = {
  nombre: 'Bloque',
  ajustable: true,
  parametros: { escala: [1, 1, 1], ahusado: 0, densidadKgM3: 600 },
  rangos: { escala: [0.25, 4], ahusado: [0, 0.9], densidadKgM3: [50, 8000] },
  medidas: [0.5, 0.5, 0.5],
  masaKg: 75,
  volumenM3: 0.125,
  material: { actual: 'madera', opciones: [{ id: 'madera', nombre: 'Madera' }, { id: 'aluminio', nombre: 'Aluminio' }] },
};
const MODELAR: EstadoPanel = { herramienta: 'forma', libre: false, pasoLibreM: 0, eje: 'y', giro: [0, 0, 0], forma: FORMA, soldar: null, pestanasModelar: ['forma', 'puntos', 'huecos'] };

const ESC: EstadoEsculpir = {
  nombre: 'Bloque',
  esculpible: true,
  masaKg: 75,
  volumenM3: 0.125,
  antes: null,
  paso: 'grilla',
  pasoM: 0.125,
  puntos: Array.from({ length: 8 }, (_, i) => ({ id: `v${i}`, posicion: [0, 0, 0] as [number, number, number], sumado: false })),
  puntoElegido: 'v3',
  modoSumar: false,
  vecinas: 'apoyar',
  conVecinas: true,
  soldadaCon: 0,
  huecos: [],
  huecoElegido: null,
  esculpida: false,
  choque: null,
  puedeSumarPunto: true,
  puedeSumarHueco: true,
  puedeSumarCorte: true,
  modoLinea: false,
};

const UNIR: EstadoHerramientaUnir = { paso: 'listo', nombreA: 'Base', nombreB: 'Brazo', ancla: [0, 0.5, 0], enAgujero: false, tipo: 'bisagra', eje: 'y', recorrido: [0, 0.5], existente: null, ayuda: 'Listo para unir.', puede: true };

const plegado = (html: string) => contarControles(html, { sinAvanzado: true });

describe('contarControles', () => {
  it('cuenta botones, campos, listas y pestañas; no cuenta lo oculto ni (si se pide) lo plegado', () => {
    const h = '<div><button>a</button><input type="number" /><select><option>x</option></select><div hidden><button>b</button></div><div data-avanzado><button>c</button><input /></div><span role="tab">t</span></div>';
    expect(contarControles(h)).toBe(6);
    expect(contarControles(h, { sinAvanzado: true })).toBe(4);
  });
});

describe('Modelar · Forma (H1, H2): 10 a la vista, lo avanzado tras «Más»', () => {
  it('✕ · Forma · Puntos · Huecos · X · Y · Z · Ahusado · Material ▾ · Más = 10', () => {
    const h = htmlForma(MODELAR, false);
    expect(plegado(h)).toBe(10);
    expect(h).toContain('data-prueba="hoja-cerrar"');
    expect(h).toMatch(/Más \(2\) ▾/);
  });

  it('plegado: densidad a mano y restablecer; abierto: «Menos ▴» y los dos debajo del divisor', () => {
    const abierto = htmlForma(MODELAR, true);
    expect(abierto).toMatch(/aria-expanded="true">Menos ▴/);
    expect(contarControles(abierto)).toBe(12);
    expect(abierto).toMatch(/data-avanzado[\s\S]*data-campo-forma="densidadKgM3"[\s\S]*forma-restablecer/);
  });

  it('sin material que elegir, 9 (Material no sale); sin el dato de pestañas, solo Forma (sin pestañas)', () => {
    expect(plegado(htmlForma({ ...MODELAR, forma: { ...FORMA, material: null } }, false))).toBe(9);
    expect(plegado(htmlForma({ ...MODELAR, pestanasModelar: undefined }, false))).toBe(7);
  });

  it('la medida escrita en m pasa a escala; el ahusado de % a fracción; se recorta al rango', () => {
    expect(cambioDeCampo(FORMA, 'medidaX', '1')).toEqual({ escala: [2, 1, 1] });
    expect(cambioDeCampo(FORMA, 'medidaZ', '1,5')).toEqual({ escala: [1, 1, 3] });
    expect(cambioDeCampo(FORMA, 'medidaY', '10')).toEqual({ escala: [1, 4, 1] });
    expect(cambioDeCampo(FORMA, 'ahusado', '30')).toEqual({ ahusado: 0.3 });
    expect(cambioDeCampo(FORMA, 'densidadKgM3', '9000')).toEqual({ densidadKgM3: 8000 });
    expect(cambioDeCampo(FORMA, 'medidaX', 'abc')).toBeNull();
    // BL-T9-CIERRE: lo recortado se avisa, nunca en silencio.
    expect(recorteDeCampo(FORMA, 'medidaY', '10')).toMatch(/^Medida Y recortada a 2 m/);
    expect(recorteDeCampo(FORMA, 'densidadKgM3', '9000')).toMatch(/^Densidad recortada a 8000 kg\/m³/);
    expect(recorteDeCampo(FORMA, 'medidaX', '1')).toBeNull();
  });

  it('girar no está en Modelar (lo hace el gizmo); sí al colocar una pieza', () => {
    expect(htmlForma(MODELAR, true)).not.toContain('girar-mas');
    expect(htmlForma({ ...MODELAR, herramienta: 'pieza' }, false)).toContain('girar-mas');
  });
});

describe('Modelar · Puntos (9) y Huecos (8)', () => {
  it('Puntos: ✕ · 3 pestañas · Grilla · Libre · ＋ Sumar punto · Quitar punto · Más = 9; chips y X Y Z a mano plegados', () => {
    const h = htmlEsculpir(ESC, 'puntos', false);
    expect(plegado(h)).toBe(9);
    expect(h).toMatch(/data-avanzado[\s\S]*data-prueba="punto-v0"/);
    expect(h).toContain('Punto v3 · X 0,00');
  });

  it('Huecos: ✕ · 3 pestañas · ＋ Caja · ＋ Cilindro · ✂ Cortar con línea · Más = 8; ＋ Corte plano plegado', () => {
    const h = htmlEsculpir(ESC, 'huecos', false);
    expect(plegado(h)).toBe(8);
    expect(h).toMatch(/data-avanzado[\s\S]*data-prueba="hueco-corte"/);
  });

  it('la pestaña activa se marca; la otra sección no se dibuja a la vista', () => {
    const h = htmlEsculpir(ESC, 'huecos', true);
    expect(h).toContain('aria-selected="true" data-hoja-pestana="huecos"');
    expect(h).toContain('aria-selected="false" data-hoja-pestana="puntos"');
    expect(h).toMatch(/data-seccion="puntos" data-activa="false" hidden/);
  });
});

describe('Conectar · Unir: 10 a la vista con Unir y Soldar, «Unir» siempre a la vista', () => {
  it('✕ · Unir · Soldar · Bisagra · Corredera · Fija · Otra ▾ · Eje ▾ · Unir · Más = 10', () => {
    const h = htmlUnir(UNIR, { pestanas: ['unir', 'soldar'], abierto: false });
    expect(plegado(h)).toBe(10);
    expect(h).toMatch(/data-prueba="unir-confirmar"/);
    expect(h.indexOf('unir-confirmar')).toBeLessThan(h.indexOf('data-avanzado'));
  });

  it('con una sola pestaña (no son de estructura) no hay pestañas: 8; con Cable, 11', () => {
    expect(plegado(htmlUnir(UNIR, { pestanas: ['unir'], abierto: false }))).toBe(8);
    expect(plegado(htmlUnir(UNIR, { pestanas: ['unir', 'soldar', 'cable'], abierto: false }))).toBe(11);
  });

  it('Rótula, Engranaje, Correa y Leva van en «Otra ▾»; con una de ellas elegida, la lista la muestra y no hay eje', () => {
    const h = htmlUnir({ ...UNIR, tipo: 'engranaje' }, { abierto: false });
    expect(h).toMatch(/<option value="engranaje" selected>/);
    expect(h).not.toContain('data-unir-eje');
  });

  it('plegado: «Lo que armaste», Quitar unión, De nuevo, Mecanismos en vivo y la guía', () => {
    const h = htmlUnir(UNIR, { abierto: false });
    const n = contarControles(h) - plegado(h);
    expect(n).toBe(5);
    expect(h).toMatch(/Más \(5\) ▾/);
  });
});

describe('«Más» se recuerda por herramienta', () => {
  it('abrir Más en Modelar no lo abre en Conectar', () => {
    fijarMasAbierto('modelar', true);
    expect(masAbierto('modelar')).toBe(true);
    expect(masAbierto('conectar')).toBe(false);
    fijarMasAbierto('modelar', false);
  });

  it('sin nada plegado no hay botón; la cabecera trae ✕ y las pestañas solo si hay más de una', () => {
    expect(htmlBotonMas(0, false)).toBe('');
    expect(contarControles(htmlCabezaHoja({ herramienta: 'ajustar' }))).toBe(1);
    expect(contarControles(htmlCabezaHoja({ herramienta: 'conectar', pestanas: ['unir', 'soldar', 'cable'], activa: 'unir' }))).toBe(4);
  });
});
