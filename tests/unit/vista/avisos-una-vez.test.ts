// BL-T4-VISTA · los avisos de mecanismos salen una sola vez y de una sola fuente (la física): el HUD los muestra con su cifra, sin deducirlos aparte.
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { textoAvisoActuador } from '../../../src/manejo/avisos-actuador';
import { clavesDelPanel } from '../../../src/ui/claves-panel';
import { claveDeAviso, ESPERA_AVISO_REPETIDO_MS } from '../../../src/ui/interfaz';
import { htmlMecanismos } from '../../../src/ui/hud-mecanismos';
import { seguidorDeMecanismos } from '../../../src/ui/hud-vuelo';
import { calcularHojaCarro } from '../../../src/stats/carro';
import { carroConBrazo, def, iniciarRapier, Mesa } from '../actuadores/ayudas';
import { carro } from './ayudas';

describe('«sin fuerza»: la física avisa y el HUD dice lo mismo, una sola vez', () => {
  beforeAll(async () => {
    await iniciarRapier();
  });

  it('con una carga que la bisagra no levanta (75 kg a 0,5 m, 200 N·m): un aviso de la física y UN aviso en el HUD, con el mismo texto y la misma cifra', () => {
    const g = carroConBrazo({ material: 'madera' });
    const m = new Mesa(g);
    const seguidor = seguidorDeMecanismos(g, def);
    m.correr(60, {});
    m.correr(240, { a1: 60 });
    // La física: un solo aviso `actuador-sin-fuerza` del actuador.
    const deLaFisica = m.avisosActuador.filter((a) => a.aviso === 'actuador-sin-fuerza');
    expect(deLaFisica).toHaveLength(1);
    // El HUD, leyendo la telemetría de la física en cada paso: nunca más de un aviso por actuador y tipo.
    let visto = 0;
    let texto = '';
    for (let i = 0; i < 30; i++) {
      m.paso({ a1: 60 });
      const d = seguidor.leer(m.ultimo.telemetria, i * 16);
      const sinFuerza = d.avisos.filter((a) => a.tipo === 'sin-fuerza' && a.uid === 'a1');
      expect(sinFuerza.length).toBeLessThanOrEqual(1);
      if (sinFuerza.length === 1) {
        visto++;
        texto = sinFuerza[0]!.texto;
        expect(htmlMecanismos(d).match(/data-tipo="sin-fuerza"/g)).toHaveLength(1);
      }
    }
    expect(visto).toBe(30);
    // El texto es el de la física (`textoAvisoActuador`): nombre de la pieza y las dos cifras con su unidad.
    const esperado = textoAvisoActuador({ aviso: 'actuador-sin-fuerza', uid: 'a1' }, g, def, m.ultimo.telemetria.actuadores);
    expect(texto).toBe(esperado);
    expect(texto).toMatch(/Falta fuerza en Bisagra con motor: necesitas \d+ N·m, tienes 200 N·m/);
    m.liberar();
  });

  it('con una carga que sí alcanza (25 kg) ni la física ni el HUD avisan', () => {
    const g = carroConBrazo();
    const m = new Mesa(g);
    const seguidor = seguidorDeMecanismos(g, def);
    m.correr(60, {});
    m.correr(150, { a1: 60 });
    expect(m.avisosActuador.filter((a) => a.aviso === 'actuador-sin-fuerza')).toHaveLength(0);
    expect(seguidor.leer(m.ultimo.telemetria, 5000).avisos.filter((a) => a.tipo === 'sin-fuerza')).toEqual([]);
    m.liberar();
  });

  it('el HUD ya no escribe sus propios textos de aviso: usa los de la física', () => {
    const fuente = readFileSync('src/ui/hud-mecanismos.ts', 'utf8');
    expect(fuente).not.toMatch(/Sin fuerza:/);
    expect(fuente).not.toMatch(/Objetivo recortado:/);
    expect(fuente).not.toMatch(/Sin energía:/);
    expect(fuente).toContain('textoAvisoActuador');
  });
});

describe('el aviso emergente de la física no repite al del HUD', () => {
  it('se comparan sin sus números: el emergente trae la cifra del instante en que empezó y el HUD la de ahora', () => {
    const emergente = 'Falta fuerza en Bisagra con motor: necesitas 251 N·m, tienes 200 N·m. Se queda donde llega.';
    const hud = 'Falta fuerza en Bisagra con motor: necesitas 248 N·m, tienes 200 N·m. Se queda donde llega.';
    expect(claveDeAviso(emergente)).toBe(claveDeAviso(hud));
    expect(claveDeAviso('Bisagra con motor: el objetivo está fuera de su recorrido (de -90° a 90°); va hasta el límite.')).toContain('#°');
    // Otro actuador u otro aviso no se confunden.
    expect(claveDeAviso(emergente)).not.toBe(claveDeAviso('Falta fuerza en Pistón: necesitas 251 N, tienes 200 N. Se queda donde llega.'));
    expect(ESPERA_AVISO_REPETIDO_MS).toBeGreaterThan(100); // más que el cuadro del HUD
  });
});

describe('el panel de stats recibe la hoja (pedido del cierre de la tanda 2)', () => {
  it('`mostrarHoja` pasa la hoja a clavesDelPanel', () => {
    // F20 (D-192): el cuerpo lo arma el panel por contexto, con las mismas claves.
    expect(readFileSync('src/ui/interfaz.ts', 'utf8')).toMatch(/this\.inspector\.mostrarHoja\(hoja, extra\)/);
    expect(readFileSync('src/ui/inspector/panel.ts', 'utf8')).toMatch(/conPropulsor: extra\.conPropulsor \?\? false, conMotor: extra\.conMotor \?\? false/);
    expect(readFileSync('src/ui/inspector/resumen.ts', 'utf8')).toMatch(/clavesDelPanel\(conPropulsor, conMotor, hoja\)/);
  });

  it('con la hoja del carro, la frecuencia y el hundimiento de la suspensión salen en el panel; sin hoja, no', () => {
    const g = carro();
    const hoja = calcularHojaCarro(g, def);
    expect(hoja.frecuenciaSuspension.valor).not.toBeNull();
    const con = clavesDelPanel(false, false, hoja);
    expect(con).toContain('frecuenciaSuspension');
    expect(con).toContain('hundimientoSuspension');
    expect(clavesDelPanel(false, false)).not.toContain('frecuenciaSuspension');
  });
});

describe('ningún sistema lee teclas fuera de src/entrada/', () => {
  it('los archivos nuevos de la vista no escuchan teclado', () => {
    for (const f of ['src/editor/rueda.ts', 'src/render/marcas-diagnostico.ts', 'src/render/rueda-dibujo.ts', 'src/ui/diagnostico-html.ts', 'src/ui/panel-motor.ts', 'src/ui/interfaz.ts', 'src/ui/hud-mecanismos.ts']) {
      const t = readFileSync(f, 'utf8');
      expect(t, f).not.toMatch(/keydown|keyup|KeyboardEvent|event\.key|\.code\s*===/);
    }
  });
});
