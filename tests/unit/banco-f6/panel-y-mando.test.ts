// BL-T6-BANCO: el mando del banco (vista, pausa, freno), la entrada nueva (P, [ ], barra del acelerador), la hoja del banco, la curva en SVG,
// «Por dentro» del motor (criterios 3, 4 y 11), el motor en corte (criterio 6), el reloj en el HUD (criterio 7) y la hoja de stats con el motor guardado en la pieza.
import { describe, expect, it } from 'vitest';
import { calcularMotorCilindros, posesMotor } from '../../../src/catalogo/motor';
import { BOTONES, EJES, accionesVacias } from '../../../src/contratos/entrada';
import type { ConfiguracionMotorCilindros } from '../../../src/contratos/catalogo';
import { MOTOR_4_CON_MECANICA_EJEMPLO, MOTOR_4_DETONA_EJEMPLO } from '../../../src/contratos/ejemplos/motor';
import { cambiarMecanica, datosPorDentro, detonacionesDeGrafo, mecanicaDe, motorEnBanco, rangoDeBarra, tieneTanqueCableado } from '../../../src/editor/motor';
import { EstadoEntrada } from '../../../src/entrada/entrada';
import { MandoBanco, PASO_PAUSA_GRADOS } from '../../../src/manejo/banco-motor';
import { cifrasRelojHUD } from '../../../src/manejo/cifras-hud';
import { generarOrdenes } from '../../../src/manejo/ordenes';
import { disposicionCorte, MotorCorte, puntosCilindro } from '../../../src/render/motor-corte';
import { cifrasMotor } from '../../../src/stats/motor';
import { htmlCurvaMotor } from '../../../src/ui/curva-motor';
import { estadoPanelBanco, lineaPausa } from '../../../src/ui/estado-banco';
import { Color } from 'three';
import { def } from './ayudas';

const r4 = calcularMotorCilindros(MOTOR_4_CON_MECANICA_EJEMPLO);
const telemetria = { velocidadKmh: 0, altitudM: 0, aceleracionG: 0, inclinacionGrados: 0, tiempoPasoMs: 0 };

describe('entrada: barra del acelerador del banco, P y [ ] (contrato entrada, aditivo)', () => {
  it('EJES y BOTONES suman al final sin mover los de antes', () => {
    expect(EJES[EJES.length - 1]).toBe('aceleradorBanco');
    expect(EJES.slice(0, 8)).toEqual(['acelerar', 'girar', 'cabeceo', 'alabeo', 'guinada', 'empuje', 'camaraX', 'camaraY']);
    // Al día con F7 (BL-T7-CONTRATOS): los botones de F7 van después; los de F6 siguen juntos, justo tras los de BL-VR-4.
    const i = BOTONES.indexOf('bancoPausa');
    expect(BOTONES.slice(i, i + 3)).toEqual(['bancoPausa', 'bancoAtras15', 'bancoAdelante15']);
    expect(BOTONES[i - 1]).toBe('frenteDerecha');
  });

  it('en manejo P, [ y ] son botones abstractos; en el taller [ y ] siguen siendo «punto anterior/siguiente»', () => {
    const e = new EstadoEntrada();
    e.cambiarPerfil({ modo: 'manejo', vehiculo: 'tierra' });
    e.procesarTecla('KeyP', true);
    e.procesarTecla('BracketRight', true);
    const a = e.leer(1);
    expect(a.pulsados.bancoPausa).toBe(true);
    expect(a.pulsados.bancoAdelante15).toBe(true);
    const t = new EstadoEntrada();
    t.procesarTecla('BracketRight', true);
    expect(t.leer(1).pulsados.siguientePunto).toBe(true);
  });

  it('la barra se suma a W/S en la orden acelerar del motor y vuelve a 0 si la pestaña pierde el foco', () => {
    const g = motorEnBanco();
    const e = new EstadoEntrada();
    e.cambiarPerfil({ modo: 'manejo', vehiculo: 'tierra' });
    e.fijarEje('aceleradorBanco', 0.6, 'toque');
    let o = generarOrdenes(e.leer(1), g, def, 0);
    expect(o.ordenes.find((x) => x.pieza === 'motor' && x.tipo === 'acelerar')!.intensidad).toBeCloseTo(0.6);
    e.procesarTecla('KeyW', true);
    o = generarOrdenes(e.leer(2), g, def, 1);
    expect(o.ordenes.find((x) => x.pieza === 'motor' && x.tipo === 'acelerar')!.intensidad).toBe(1);
    e.soltarTodo();
    expect(e.leer(3).ejes.aceleradorBanco).toBe(0);
  });
});

describe('MandoBanco (vista, pausa y freno; vive en la sesión, D-11)', () => {
  it('P pausa; en pausa [ y ] mueven 15°; la vista lenta avanza a 1/16 del giro', () => {
    const m = new MandoBanco('motor', r4);
    const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
    m.dibujar(100, 0, 1 / 60);
    a.pulsados.bancoPausa = true;
    m.procesar(a);
    expect(m.vista.vista).toBe('pausa');
    const b = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
    b.pulsados.bancoAdelante15 = true;
    m.procesar(b);
    expect(m.vista.anguloDibujoGrados % PASO_PAUSA_GRADOS).toBe(0);
    expect(m.vista.anguloDibujoGrados).toBe(Math.round((100 + 15) / 15) * 15);
    // Pausa: el ángulo no sigue al real.
    expect(m.dibujar(500, 3000, 1)).toBe(m.vista.anguloDibujoGrados);
    m.fijarVista('lenta');
    const antes = m.vista.anguloDibujoGrados;
    // 960 rpm durante 1 s: 16 vueltas reales; a ⅟₁₆, una vuelta (360°).
    m.dibujar(0, 960, 1);
    expect(((m.vista.anguloDibujoGrados - antes + 720) % 720)).toBeCloseTo(360, 6);
  });

  it('sin bancada aparte, «Una bancada» cae en «Todo el motor»; el cilindro da la vuelta', () => {
    const m = new MandoBanco('motor', r4);
    m.fijarSeccion('bancada');
    expect(m.vista.seccion).toBe('todo');
    m.elegirCilindro(-1);
    expect(m.vista.cilindro).toBe(3);
  });

  it('freno a mano agrega `frenar` con cargaNm al motor; barrido pone el acelerador a fondo; libre no toca las órdenes', () => {
    const m = new MandoBanco('motor', r4);
    const base = { paso: 0, ordenes: [{ pieza: 'motor', tipo: 'acelerar' as const, intensidad: 0.3, demandaW: 0 }], demandaTotalW: 0 };
    expect(m.ordenes(base, telemetria, 1 / 60)).toBe(base);
    m.fijarCargaMano(80);
    const o = m.ordenes(base, telemetria, 1 / 60);
    expect(o.ordenes.find((x) => x.tipo === 'frenar')).toMatchObject({ pieza: 'motor', cargaNm: 80 });
    expect(o.ordenes.find((x) => x.tipo === 'acelerar')!.intensidad).toBe(0.3);
    m.fijarCargaMano(1e9);
    expect(m.estadoFreno.cargaManoNm).toBe(m.cargaMaxNm);
    m.fijarFreno('barrido');
    const ob = m.ordenes(base, telemetria, 1 / 60);
    expect(ob.ordenes.filter((x) => x.tipo === 'acelerar')).toEqual([{ pieza: 'motor', tipo: 'acelerar', intensidad: 1, demandaW: 0 }]);
    expect(ob.ordenes.find((x) => x.tipo === 'frenar')!.cargaNm).toBeGreaterThanOrEqual(0);
  });
});

describe('hoja del banco (estadoPanelBanco)', () => {
  const vista = { vista: 'real' as const, seccion: 'todo' as const, cilindro: 0, anguloDibujoGrados: 0 };
  const freno = { freno: 'libre' as const, cargaManoNm: 0, barrido: null };
  const motor = { uid: 'motor', config: MOTOR_4_CON_MECANICA_EJEMPLO, resultado: r4, vista, freno, cargaMaxNm: 354, bancadas: 1, rpm: 0, acelerador: 0 };

  it('sin motor ni escape no hay hoja; con motor, Motor y Dinamómetro; con escape, Reloj', () => {
    expect(estadoPanelBanco({ telemetria, motor: null, tiempoS: 0 })).toBeNull();
    expect(estadoPanelBanco({ telemetria, motor, tiempoS: 0 })!.pestanas).toEqual(['motor', 'dino']);
    const conEscape = { ...telemetria, escapesBanco: [{ uid: 'x1', periodoS: 2, dientesAvanzados: 37 }] };
    const e = estadoPanelBanco({ telemetria: conEscape, motor: null, tiempoS: 74 })!;
    expect(e.pestanas).toEqual(['reloj']);
    expect(e.reloj!.cifras.map((c) => [c.nombre, c.valor, c.unidad])).toEqual([
      ['Período', 2, 's'],
      ['Avanzó', 37, 'dientes'],
      ['Marca', 74, 's'],
    ]);
    expect(e.reloj!.linea).toContain('diferencia 0,0 %');
  });

  it('quieto: Giro, Par y Potencia con «—» y su motivo (nunca 0); con puntos medidos, la comparación punto a punto', () => {
    const e = estadoPanelBanco({ telemetria, motor, tiempoS: 0 })!;
    for (const c of e.dino!.cifras) {
      expect(c.valor).toBeNull();
      expect(c.motivo).toBeTruthy();
      expect(c.queLaMueve.length).toBeGreaterThan(10);
    }
    const medida = (r4.curva ?? []).slice(2, 5).map((p) => ({ ...p, parNm: p.parNm * 0.98 }));
    const t = { ...telemetria, dinamometro: { uid: 'motor', cargaNm: 100, rpm: 3000, parNm: 150, potenciaKW: 47, curvaMedida: medida } };
    const d = estadoPanelBanco({ telemetria: t, motor: { ...motor, rpm: 3000 }, tiempoS: 0 })!.dino!;
    expect(d.comparacion).toMatch(/^Medida contra calculada: máx\. 2,0 % a [\d.]+ rpm \(3 puntos\)$/);
    expect(d.cifras[0]!.valor).toBe(3000);
  });

  it('sin combustible: curva vacía y aviso; carga a mano que para el motor: aviso «se paró» (DN4, DN5)', () => {
    const t = { ...telemetria, sinCombustible: ['motor'] };
    const d = estadoPanelBanco({ telemetria: t, motor, tiempoS: 0 })!.dino!;
    expect(d.curva).toEqual([]);
    expect(d.aviso!.titulo).toBe('Sin combustible');
    const parado = estadoPanelBanco({ telemetria, motor: { ...motor, acelerador: 1, freno: { freno: 'mano', cargaManoNm: 300, barrido: null } }, tiempoS: 0 })!.dino!;
    expect(parado.aviso).toMatchObject({ clase: 'worse', titulo: 'El motor se paró' });
    // BL-T6-CIERRE: con el acelerador al 60 %, el par que se compara es el 60 % del de la curva, y lo dice.
    const parBajo = estadoPanelBanco({ telemetria, motor: { ...motor, acelerador: 1, freno: { freno: 'mano', cargaManoNm: 300, barrido: null } }, tiempoS: 0 })!.dino!.aviso!.detalle;
    const parcial = estadoPanelBanco({ telemetria, motor: { ...motor, acelerador: 0.6, freno: { freno: 'mano', cargaManoNm: 105, barrido: null } }, tiempoS: 0 })!.dino!.aviso!.detalle;
    const n = (t: string) => Number(/\(([\d.]+) N·m/.exec(t)![1]!.replace('.', ''));
    expect(parcial).toMatch(/con el acelerador al 60 %/);
    expect(n(parcial)).toBe(Math.round(n(parBajo) * 0.6));
  });

  it('la línea de la pausa sale de posesMotor (BM4)', () => {
    const p = posesMotor(MOTOR_4_CON_MECANICA_EJEMPLO, 90)[1]!;
    expect(lineaPausa(MOTOR_4_CON_MECANICA_EJEMPLO, 1, 90)).toBe(
      `Cilindro 2 · cigüeñal ${Math.round(p.anguloCiguenalGrados)}° · pistón a ${Math.round(p.pistonM * 1000)} mm del punto muerto superior · biela a ${Math.round(Math.abs(p.bielaAnguloGrados))}°`,
    );
  });
});

describe('curva en SVG', () => {
  it('par lleno con etiqueta, potencia con rayas, antes punteada, puntos medidos y vacía con su motivo', () => {
    const c = r4.curva!;
    const h = htmlCurvaMotor({ curva: c, antes: c, medida: c.slice(0, 3), rpmAhora: 2000, rpmMax: r4.rpmMax, etiqueta: 'x' });
    expect(h).toContain('data-curva="llena"');
    expect(h).toContain('class="bl-curva__par"');
    expect(h).toContain('class="bl-curva__pot"');
    expect(h).toContain('data-prueba="curva-antes"');
    expect(h).toContain('>par</text>');
    expect(h).toContain('>potencia</text>');
    expect(h.match(/data-prueba="punto-medido"/g)!.length).toBe(3);
    expect(h).toContain('data-puntos="3"');
    expect(h).toContain('data-prueba="rpm-ahora"');
    const v = htmlCurvaMotor({ curva: [], rpmMax: 7500, etiqueta: 'x', motivoVacia: 'Sin combustible: curva vacía' });
    expect(v).toContain('data-curva="vacia"');
    expect(v).toContain('Sin combustible: curva vacía');
  });
});

describe('«Por dentro» del motor (PanelMotor.md; criterios 3, 4 y 11)', () => {
  it('PM1: sin detonación, con margen; Par máx. y Potencia máx. son los máximos de la curva (prueba propuesta del contrato)', () => {
    const d = datosPorDentro(MOTOR_4_CON_MECANICA_EJEMPLO);
    expect(d.aviso.nivel).toBe('ninguna');
    expect(d.aviso.detalle).toMatch(/^Margen: \d+° de avance antes de detonar\.$/);
    expect(d.cifras[0]!.valor).toBe(Math.max(...d.curva.map((p) => p.parNm)));
    expect(d.cifras[1]!.valor).toBe(Math.max(...d.curva.map((p) => p.potenciaKW)));
    expect(d.cifras[2]).toMatchObject({ unidad: 'L/h', valor: d.resultado.consumoLh });
    for (const c of d.cifras) expect(c.queLaMueve).toMatch(/Sube|sube/);
  });

  it('mover Avance de 28° a 34° cambia la curva y la vista previa trae la de antes', () => {
    const a = cambiarMecanica(MOTOR_4_CON_MECANICA_EJEMPLO, 'avanceGrados', 28).config;
    const b = cambiarMecanica(a, 'avanceGrados', 34).config;
    const d = datosPorDentro(b, { antes: a });
    expect(d.curvaAntes).not.toBeNull();
    expect(d.curva.map((p) => p.parNm)).not.toEqual(d.curvaAntes!.map((p) => p.parNm));
    expect(d.cifrasAntes!.length).toBe(3);
  });

  it('PM2/PM3: detona con causa, «baja esta» en la barra de la causa y el remedio con cifra (o que ninguna barra sola alcanza)', () => {
    const leve = datosPorDentro(cambiarMecanica(MOTOR_4_CON_MECANICA_EJEMPLO, 'avanceGrados', 34).config);
    expect(leve.aviso.nivel).toBe('leve');
    expect(leve.bajaEsta).toBe('avanceGrados');
    const m = /Baja Avance a (\d+)° o menos\./.exec(leve.aviso.detalle);
    expect(m).not.toBeNull();
    // Bajar el avance a lo que dice el remedio quita la detonación.
    expect(datosPorDentro(cambiarMecanica(MOTOR_4_CON_MECANICA_EJEMPLO, 'avanceGrados', Number(m![1])).config).detonacion.nivel).toBe('ninguna');
    const fuerte = datosPorDentro(MOTOR_4_DETONA_EJEMPLO);
    expect(fuerte.aviso.nivel).toBe('fuerte');
    expect(fuerte.bajaEsta).toBe('compresion');
    expect(fuerte.aviso.detalle).toContain('Ninguna barra sola lo quita');
    expect(fuerte.tramos.find((t) => t.barra === 'compresion')!.leveDesde).not.toBeNull();
  });

  it('PM5: sin tanque cableado, curva vacía y cifras «—» con su motivo; las barras siguen', () => {
    const g = motorEnBanco();
    expect(tieneTanqueCableado(g, def, 'motor')).toBe(true);
    expect(tieneTanqueCableado({ ...g, cables: [] }, def, 'motor')).toBe(false);
    const d = datosPorDentro(MOTOR_4_CON_MECANICA_EJEMPLO, { sinCombustible: true });
    expect(d.curva).toEqual([]);
    expect(d.aviso).toMatchObject({ nivel: 'vacia', titulo: 'Curva vacía' });
    for (const c of d.cifras) expect([c.valor, c.motivo]).toEqual([null, 'sin combustible: cablea un tanque al motor']);
  });

  it('PM7: un valor fuera de rango se recorta al tope y se dice; la biela respeta biela ÷ carrera', () => {
    const c = cambiarMecanica(MOTOR_4_CON_MECANICA_EJEMPLO, 'compresion', 16);
    expect(c.config.mecanica!.compresion).toBe(14);
    expect(c.recortado).toBe('Compresión 16,0:1 pasa el máximo: se usa 14,0:1.');
    const rb = rangoDeBarra('largoBielaMm', MOTOR_4_CON_MECANICA_EJEMPLO);
    expect([rb.min, rb.max]).toEqual([128, 176]);
  });

  it('criterio 3: un motor de F5 sin mecánica muestra la mecánica de referencia y las mismas cifras de siempre (±1 %)', () => {
    const sin: ConfiguracionMotorCilindros = { ...MOTOR_4_CON_MECANICA_EJEMPLO };
    delete sin.mecanica;
    const antes = calcularMotorCilindros(sin);
    const d = datosPorDentro(sin);
    expect(mecanicaDe(sin)).toEqual(MOTOR_4_CON_MECANICA_EJEMPLO.mecanica);
    expect(Math.abs(d.resultado.parMaxNm - antes.parMaxNm) / antes.parMaxNm).toBeLessThan(0.01);
    expect(Math.abs(d.resultado.potenciaKW - antes.potenciaKW) / antes.potenciaKW).toBeLessThan(0.01);
  });

  it('D-35: solo los motores con mecánica que detonan se marcan (leve o fuerte); la vista previa cuenta', () => {
    const g = motorEnBanco(MOTOR_4_DETONA_EJEMPLO);
    expect([...detonacionesDeGrafo(g, def)]).toEqual([['motor', 'fuerte']]);
    expect([...detonacionesDeGrafo(g, def, { uid: 'motor', config: MOTOR_4_CON_MECANICA_EJEMPLO })]).toEqual([]);
  });
});

describe('motor en corte (render, criterio 6)', () => {
  it('cabe en la pieza; muñón y bulón siguen la cinemática de posesMotor; la carrera del bulón es 2r', () => {
    const d = disposicionCorte(MOTOR_4_CON_MECANICA_EJEMPLO);
    expect(d.cilindros.length).toBe(4);
    for (const c of d.cilindros) expect(Math.abs(c.z)).toBeLessThanOrEqual(0.25);
    const c0 = d.cilindros[0]!;
    const arriba = puntosCilindro(c0, posesMotor(MOTOR_4_CON_MECANICA_EJEMPLO, 0)[0]!, d.escala);
    const abajo = puntosCilindro(c0, posesMotor(MOTOR_4_CON_MECANICA_EJEMPLO, 180)[0]!, d.escala);
    expect(arriba.bulon[1] - abajo.bulon[1]).toBeCloseTo(2 * c0.manivelaM, 9);
    expect(arriba.munon[1]).toBeCloseTo(c0.manivelaM, 9);
    // La biela mide lo mismo en cualquier ángulo.
    for (const ang of [0, 37, 90, 211]) {
      const p = puntosCilindro(c0, posesMotor(MOTOR_4_CON_MECANICA_EJEMPLO, ang)[0]!, d.escala);
      expect(Math.hypot(p.bulon[0] - p.munon[0], p.bulon[1] - p.munon[1])).toBeCloseTo(c0.bielaM, 9);
    }
  });

  it('«Un cilindro» deja los demás al 32 %; la estrella sale solo si el motor detona y el cilindro explota', () => {
    const col = new Color('#fff');
    const m = new MotorCorte(MOTOR_4_CON_MECANICA_EJEMPLO, { piston: col, biela: col, ciguenal: col, munon: col, chispa: col, detonaLeve: col, detonaFuerte: col });
    m.actualizar({ anguloGrados: 361, seccion: 'cilindro', cilindro: 1, detonacion: 'fuerte' });
    const grupos = m.grupo.children;
    const opacidad = (i: number) => ((grupos[i]!.children[0] as unknown as { material: { opacity: number } }).material.opacity);
    expect(opacidad(1)).toBe(1);
    expect(opacidad(0)).toBe(0.32);
    // A 361° el cilindro 0 empieza su explosión (fasesCiclo: 360–540°): estrella, sin chispa.
    const c0 = grupos[0]!.children;
    expect(c0[5]!.visible).toBe(true);
    expect(c0[4]!.visible).toBe(false);
    m.liberar();
  });
});

describe('reloj en el HUD y hoja de stats', () => {
  it('cifrasRelojHUD: Período, Avanzó y Marca con unidad; Marca «—» hasta el primer diente (RJ1)', () => {
    expect(cifrasRelojHUD(undefined)).toEqual([]);
    const c = cifrasRelojHUD([{ uid: 'x', periodoS: 2, dientesAvanzados: 0 }]);
    expect(c.map((x) => x.unidad)).toEqual(['s', 'dientes', 's']);
    expect(c[2]).toMatchObject({ valor: null, motivo: 'todavía no avanzó un diente' });
  });

  it('cifrasMotor lee el motor guardado en la pieza aunque nadie pase configs (pedido del cierre de la tanda 2)', () => {
    const fabrica = cifrasMotor(motorEnBanco(), def).parMotor.valor!;
    const ocho = motorEnBanco({ ...MOTOR_4_CON_MECANICA_EJEMPLO, cilindros: [0, 1, 2, 3, 4, 5, 6, 7].map((i) => ({ posicionMm: 100 + i * 100, anguloBancadaGrados: 0, diametroMm: 80, carreraMm: 80 })) });
    expect(cifrasMotor(ocho, def).parMotor.valor!).toBeGreaterThan(fabrica * 1.9);
  });
});
