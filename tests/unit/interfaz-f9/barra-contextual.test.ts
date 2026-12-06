// F9 (BL-T9-INTERFAZ): la barra contextual de `Seleccion.md` S2–S8 dibujada desde el contrato (`accionesPara`, `nombreDeSeleccion`), la placa y dónde va.
import { describe, expect, it } from 'vitest';
import { accionesPara, nombreDeSeleccion } from '../../../src/contratos/seleccion';
import {
  CARRO_ESFUERZO_EJEMPLO,
  SELECCION_BIELA_BISAGRA,
  SELECCION_BIELA_BLOQUE,
  SELECCION_BIELA_PUNTO,
  SELECCION_BIELA_VARIAS_SOLDAR,
  SELECCION_BIELA_VARIAS_UNIR,
  SELECCION_CARRO_GRUPO,
  SELECCION_CARRO_TRES,
  SELECCION_NADA,
} from '../../../src/contratos/ejemplos';
import { bielaManivela } from '../../../src/editor/ejemplos-mecanismos';
import {
  contarControles,
  datosDeBarra,
  htmlBarraContextual,
  htmlMenuMas,
  htmlPlaca,
  ICONO_ACCION,
  LARGO_NOMBRE_MAX,
  limpiarNombre,
  lugarBarra,
  SEPARACION_BARRA_PX,
  TEXTO_PISTA,
  type EntradaLugarBarra,
} from '../../../src/ui/barra-contextual';
import { def } from '../actuadores/ayudas';

const BIELA = bielaManivela(def);
const CARRO = CARRO_ESFUERZO_EJEMPLO;

/** Los botones de la barra como «id» o «id (apagado)», en orden, leídos del HTML que se dibuja. */
function botones(html: string): string[] {
  return [...html.matchAll(/<button[^>]*data-accion="([^"]+)"([^>]*)>/g)].map(([, id, resto]) => (/aria-disabled="true"/.test(resto!) ? `${id} (apagado)` : id!));
}

describe('barra contextual: lo que dibuja para cada selección (S2–S5)', () => {
  it('S1 nada: sin acciones, no hay barra; la pista lo dice', () => {
    expect(htmlBarraContextual(accionesPara(SELECCION_NADA, BIELA, def))).toBe('');
    expect(datosDeBarra(SELECCION_NADA, BIELA, def).acciones).toEqual([]);
    expect(TEXTO_PISTA).toBe('Toca una pieza para moverla, modelarla o conectarla');
  });

  it('S2 un bloque: Modelar · Conectar · Duplicar · Quitar · Elegir más · Más, con data-accion = id', () => {
    const html = htmlBarraContextual(accionesPara(SELECCION_BIELA_BLOQUE, BIELA, def));
    expect(botones(html)).toEqual(['modelar', 'conectar', 'duplicar', 'quitar', 'elegirMas', 'mas']);
    expect(html).toContain('data-prueba="ctx-modelar"');
    expect(html).toMatch(/data-accion="mas"[^>]*aria-haspopup="menu" aria-expanded="false"/);
  });

  it('S2 una bisagra con motor: Ajustar primero, sin Modelar', () => {
    expect(botones(htmlBarraContextual(accionesPara(SELECCION_BIELA_BISAGRA, BIELA, def)))).toEqual(['ajustar', 'conectar', 'duplicar', 'quitar', 'elegirMas', 'mas']);
  });

  it('S3 un punto: Quitar punto (apagado en una esquina, con su motivo) · Sumar punto · Más', () => {
    const html = htmlBarraContextual(accionesPara(SELECCION_BIELA_PUNTO, BIELA, def));
    expect(botones(html)).toEqual(['quitarPunto (apagado)', 'sumarPunto', 'mas']);
    expect(html).toMatch(/data-accion="quitarPunto"[^>]*data-motivo="Las ocho esquinas no se quitan/);
  });

  it('S4 lo unido: Soldar · Guardar · Duplicar · Quitar · Elegir más · Más', () => {
    const ids = botones(htmlBarraContextual(accionesPara(SELECCION_CARRO_GRUPO, CARRO, def))).map((b) => b.replace(' (apagado)', ''));
    expect(ids).toEqual(['soldar', 'guardar', 'duplicar', 'quitar', 'elegirMas', 'mas']);
  });

  it('S5 varias: con 2 que no se tocan, Unir; con 2 que se tocan, Soldar; con 3, Unir apagado y Soldar', () => {
    expect(botones(htmlBarraContextual(accionesPara(SELECCION_BIELA_VARIAS_UNIR, BIELA, def)))[0]).toBe('unir');
    expect(botones(htmlBarraContextual(accionesPara(SELECCION_BIELA_VARIAS_SOLDAR, BIELA, def)))[0]).toMatch(/^soldar/);
    const tres = botones(htmlBarraContextual(accionesPara(SELECCION_CARRO_TRES, CARRO, def)));
    expect(tres.slice(0, 2)).toEqual(['unir (apagado)', expect.stringMatching(/^soldar/)]);
  });

  it('S6 y S7: Elegir más encendido y la herramienta abierta salen con aria-pressed="true"', () => {
    const html = htmlBarraContextual(accionesPara(SELECCION_BIELA_BLOQUE, BIELA, def, { eligiendoMas: true, herramientaAbierta: 'modelar' }));
    expect(html).toMatch(/data-accion="elegirMas"[^>]*aria-pressed="true"/);
    expect(html).toMatch(/data-accion="modelar"[^>]*aria-pressed="true"/);
    expect(html).toMatch(/data-accion="conectar"[^>]*aria-pressed="false"/);
  });

  it('S8 menú «Más»: Copiar · Pegar · Elegir lo unido · Encuadrar · Guardar como ensamble · Anclar al banco, como filas de menú', () => {
    const html = htmlMenuMas(accionesPara(SELECCION_BIELA_BLOQUE, BIELA, def));
    expect(botones(html).map((b) => b.replace(' (apagado)', ''))).toEqual(['copiar', 'pegar', 'elegirLoUnido', 'encuadrar', 'guardar', 'anclarBanco']);
    expect(html.match(/role="menuitem"/g)).toHaveLength(6);
    // Sin copia, Pegar sale apagado con su motivo en el title.
    expect(html).toMatch(/data-accion="pegar"[^>]*aria-disabled="true"[^>]*title="Pegar \(Ctrl\+V\): No hay nada copiado/);
  });

  it('cada acción tiene ícono y la barra no lee nada de `Taller`: todo sale del contrato', () => {
    for (const id of Object.keys(ICONO_ACCION)) expect(ICONO_ACCION[id as keyof typeof ICONO_ACCION].length).toBeGreaterThan(0);
    const d = datosDeBarra(SELECCION_BIELA_BLOQUE, BIELA, def, {}, { detalle: '20 kg' });
    expect(d.acciones).toEqual(accionesPara(SELECCION_BIELA_BLOQUE, BIELA, def));
    expect(d.nombre).toBe(nombreDeSeleccion(SELECCION_BIELA_BLOQUE, BIELA, def));
    expect(d.detalle).toBe('20 kg');
  });
});

describe('placa de lo elegido y renombrar', () => {
  it('en una pieza el nombre es un botón que abre el campo; en los demás casos, texto', () => {
    expect(htmlPlaca('Bloque', '20 kg', true)).toMatch(/<button[^>]*data-ctx="renombrar"/);
    expect(htmlPlaca('Lo unido · 3 piezas', '59 kg', false)).not.toMatch(/data-ctx="renombrar"/);
    expect(htmlPlaca('Bloque', '', true)).toMatch(/data-ctx="soltar"[^>]*aria-label="Soltar la selección"/);
  });

  it('editando: un campo de texto con el nombre de ahora y el largo máximo', () => {
    const h = htmlPlaca('Mi <brazo>', '', true, true);
    expect(h).toMatch(/<input type="text"[^>]*value="Mi &lt;brazo&gt;"[^>]*maxlength="40"/);
    expect(contarControles(h)).toBe(2);
  });

  it('el nombre que se emite va sin espacios de más y cortado a 40', () => {
    expect(limpiarNombre('  Brazo   largo ')).toBe('Brazo largo');
    expect(limpiarNombre('x'.repeat(60))).toHaveLength(LARGO_NOMBRE_MAX);
    expect(limpiarNombre('   ')).toBe('');
  });
});

describe('dónde va la barra (`lugarBarra`)', () => {
  const base: EntradaLugarBarra = {
    clase: 'A',
    ancla: { x: 640, y: 300, radioPx: 112 },
    ancho: 400,
    alto: 110,
    ventana: { ancho: 1280, alto: 800 },
    reserva: { arriba: 60, abajo: 0, izquierda: 256, derecha: 316 },
  };

  it('M y A: centrada en lo elegido, 8 px debajo de las asas del gizmo', () => {
    const l = lugarBarra(base);
    expect(l).toEqual({ modo: 'flota', lado: 'debajo', x: 440, y: 300 + 112 + SEPARACION_BARRA_PX });
  });

  it('si no cabe debajo, encima; si tampoco, al pie de la zona libre', () => {
    expect(lugarBarra({ ...base, ancla: { x: 640, y: 650, radioPx: 112 } })).toMatchObject({ lado: 'encima', y: 650 - 112 - 8 - 110 });
    expect(lugarBarra({ ...base, ancla: { x: 640, y: 400, radioPx: 300 } })).toMatchObject({ lado: 'pie', y: 800 - 8 - 110 });
  });

  it('nunca dentro de la caja de las asas del gizmo', () => {
    for (const y of [150, 300, 420, 600, 700]) {
      const l = lugarBarra({ ...base, ancla: { x: 640, y, radioPx: 112 } });
      if (l.modo !== 'flota' || l.lado === 'pie') continue;
      const arriba = l.y;
      const abajo = l.y + base.alto;
      expect(abajo <= y - 112 || arriba >= y + 112).toBe(true);
    }
  });

  it('no se sale de la zona libre por los lados', () => {
    const izq = lugarBarra({ ...base, ancla: { x: 270, y: 300, radioPx: 112 } });
    const der = lugarBarra({ ...base, ancla: { x: 960, y: 300, radioPx: 112 } });
    expect(izq).toMatchObject({ x: 256 + 8 });
    expect(der).toMatchObject({ x: 1280 - 316 - 8 - 400 });
  });

  it('sin ancla, al pie; en CV acoplada abajo y en CH en el riel', () => {
    expect(lugarBarra({ ...base, ancla: null })).toMatchObject({ modo: 'flota', lado: 'pie' });
    expect(lugarBarra({ ...base, clase: 'CV' })).toEqual({ modo: 'acoplada' });
    expect(lugarBarra({ ...base, clase: 'CH' })).toEqual({ modo: 'riel' });
  });

  it('iPad Air 13" vertical (M, 1024 × 1366, gizmo táctil de 128 px) también flota', () => {
    expect(lugarBarra({ ...base, clase: 'M', ventana: { ancho: 1024, alto: 1366 }, reserva: { arriba: 60, abajo: 84, izquierda: 0, derecha: 0 }, ancla: { x: 512, y: 600, radioPx: 128 } })).toMatchObject({
      modo: 'flota',
      lado: 'debajo',
      y: 600 + 128 + 8,
    });
  });
});

describe('BL-T9-CIERRE: menú «Más» de lo unido y de varias (Gizmo.md G2)', () => {
  it('trae «Tamaño ×½ … ×2» y el paso de giro 1–90° con el elegido marcado', async () => {
    const { htmlMenuGrupo, TAMANOS_GRUPO, PASOS_GIRO_MENU } = await import('../../../src/ui/barra-contextual');
    const { FACTORES_ESCALA, PASOS_GIRO_GRUPO } = await import('../../../src/editor/grupo');
    expect([...TAMANOS_GRUPO]).toEqual([...FACTORES_ESCALA]);
    expect([...PASOS_GIRO_MENU]).toEqual([...PASOS_GIRO_GRUPO]);
    const h = htmlMenuGrupo(5);
    for (const f of FACTORES_ESCALA) expect(h).toContain(`data-prueba="ctx-tamano-${f}"`);
    expect(h).toContain('×½');
    expect(h).toMatch(/data-prueba="ctx-paso-giro-5" aria-pressed="true"/);
    expect(h).toMatch(/data-prueba="ctx-paso-giro-15" aria-pressed="false"/);
  });
});
