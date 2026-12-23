// BL-T17-VISTA: el banco de un conjunto («Verlo girar», `BancoMotor.md` v4). Prueba una copia con la física de verdad y no escribe `anclaBanco` ni nada del vehículo (D-11);
// la hoja abre en Motor con el acelerador en 40 %, dice el tope cuando el cigüeñal mueve algo más y, sin carga, por qué no hay par.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { Contexto } from '../../../src/arranque/contexto';
import { conjuntoParaBanco, MOTIVO_SIN_MOTOR_ARMADO, verGirarConjunto } from '../../../src/arranque/banco';
import { ACELERADOR_AL_VER_GIRAR, conjuntoEnBanco, registrarPrueba } from '../../../src/arranque/prueba';
import { accionesVacias } from '../../../src/contratos/entrada';
import type { EscenarioMundo } from '../../../src/contratos/mundo';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { cargarFisica } from '../../../src/fisica/cargar';
import { MOTIVO_SIN_CARGA } from '../../../src/manejo/textos-prueba';
import { SesionPrueba } from '../../../src/manejo/prueba';
import { BANCO, SUELO_CON_RAMPA } from '../../../src/mundo/escenarios';
import { estadoPanelBanco } from '../../../src/ui/estado-banco';
import { carroChico, conEngranaje, def } from '../giro-armado/ayudas';
import { PASO_S } from '../hoja-armado/ayudas';
import { conVolante, motorAMano } from '../motor-chico/ayudas';
import { escenaMuda } from '../repeticion/ayudas';

vi.mock('../../../src/ui/cargando-fisica', () => ({ PlacaCargandoFisica: class { estado = null; mostrar() {} } }));

beforeAll(async () => {
  vi.stubGlobal('window', globalThis);
  await cargarFisica();
});

/** El carro con su motor hecho conjunto; `tanqueAfuera`: su tanque no es del conjunto. */
function carroConConjunto(tanqueAfuera = false): GrafoVehiculo {
  const g = carroChico(conVolante(motorAMano()));
  const de = (uid: string) => /^a(m1|c1|d1|p1|k1|v1)$/.test(uid) || (uid === 'at1' && !tanqueAfuera);
  return { ...g, piezas: g.piezas.map((p) => (de(p.uid) ? { ...p, conjunto: 'motor-1' } : p)), conjuntos: [{ id: 'motor-1', nombre: 'Podadora', posicion: [0, 0, 0], rotacion: [0, 0, 0] }] };
}

/** Un contexto con lo que la prueba usa de verdad (modelo, escena, entrada, física); lo demás no hace nada. */
function contexto(grafo: GrafoVehiculo) {
  const nada: unknown = new Proxy(() => {}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'length' ? 0 : nada), apply: () => undefined });
  const mundos: string[] = [];
  const ejes: [string, number][] = [];
  const escena = Object.assign(Object.create(escenaMuda) as typeof escenaMuda, { construirMundo: (e: EscenarioMundo) => mundos.push(e.id) });
  const elegidas: string[] = [];
  const ctx = {
    raiz: nada, lienzo: nada, escena, def, modelo: { grafo }, tactil: nada, taller: nada, ui: nada, camaraUI: nada, modoViaUI: nada, bucle: nada,
    entrada: { cambiarPerfil() {}, oirBoton() {}, fijarEje: (e: string, v: number) => ejes.push([e, v]) },
    pantallaConvoy: { elegidasAhora: [], mostrarPlaca() {}, salirPrueba() {} },
    panelBanco: { elegirPestana: (p: string) => elegidas.push(p), actualizar() {} },
    editorVia: { via: { tramos: [] } },
    escenario: SUELO_CON_RAMPA, escenarioDePrueba: () => SUELO_CON_RAMPA, convoyDePrueba: () => null, cuerposDeTren: () => 1, planosConvoy: new Map(),
    esTactil: () => false, mostrarDiag() {}, pintarSeleccion() {}, golpesUniones: new Map(), f12: true, f13: false, prueba: null, repeticion: null, modoEscenario: null, capas: null,
  } as unknown as Contexto;
  registrarPrueba(ctx);
  return { ctx, mundos, ejes, elegidas };
}

const acelerar = (s: SesionPrueba, gas: number, segundos: number) => {
  const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
  a.ejes.aceleradorBanco = gas;
  s.fijarAcciones(a);
  for (let i = 0; i < segundos / PASO_S; i++) s.avanzar(PASO_S);
};

describe('verGirarConjunto', () => {
  it('prueba una copia en el banco, en Motor, al 40 % y a ⅟₁₆; al volver, el vehículo y el terreno son los de antes', () => {
    const g = carroConConjunto();
    const antes = JSON.stringify(g);
    const { ctx, mundos, ejes, elegidas } = contexto(g);
    expect(verGirarConjunto(ctx, 'motor-1')).toEqual({ ok: true });
    const s = ctx.prueba!;
    expect(conjuntoEnBanco()).toBe('motor-1');
    expect(s.enBanco).toBe(true);
    expect(mundos).toEqual([BANCO.id]);
    expect(elegidas).toEqual(['motor']);
    expect(ACELERADOR_AL_VER_GIRAR).toBe(0.4);
    expect(ejes).toContainEqual(['aceleradorBanco', 0.4]);
    expect(s.banco!.vista.vista).toBe('lenta');
    expect(s.bancoArmado).toBe(true);
    acelerar(s, 0.4, 3);
    // Por fórmula, sin el tope de 300 rpm.
    expect(s.motorBanco!.rpm).toBeGreaterThan(300);
    expect(ctx.pruebaGrafo!.piezas.every((p) => p.conjunto === 'motor-1')).toBe(true);
    ctx.volverAlTaller();
    expect(ctx.prueba).toBeNull();
    expect(conjuntoEnBanco()).toBeNull();
    expect(mundos).toEqual([BANCO.id, SUELO_CON_RAMPA.id]);
    expect(ejes.at(-1)).toEqual(['aceleradorBanco', 0]);
    expect(JSON.stringify(g)).toBe(antes);
    expect(g.anclaBanco).toBeUndefined();
    // «Probar ▶» después es la prueba de siempre, con el vehículo entero.
    ctx.entrarPrueba();
    expect(ctx.prueba!.enBanco).toBe(false);
    expect(ctx.pruebaGrafo).toBe(g);
    ctx.volverAlTaller();
  });

  it('sin un motor completo en el conjunto, dice por qué y no entra', () => {
    const g = carroConConjunto();
    const sinBiela = { ...g, piezas: g.piezas.filter((p) => p.uid !== 'ad1'), uniones: g.uniones.filter((u) => u.a.pieza !== 'ad1' && u.b.pieza !== 'ad1') };
    const { ctx } = contexto(sinBiela);
    expect(verGirarConjunto(ctx, 'motor-1')).toEqual({ ok: false, motivo: MOTIVO_SIN_MOTOR_ARMADO });
    expect(verGirarConjunto(ctx, 'no-existe')).toEqual({ ok: false, motivo: MOTIVO_SIN_MOTOR_ARMADO });
    expect(ctx.prueba).toBeNull();
    expect(conjuntoEnBanco()).toBeNull();
  });

  it('un tanque de afuera, cableado al motor, entra en la copia y lo hace girar', () => {
    const g = carroConConjunto(true);
    const copia = conjuntoParaBanco(g, def, 'motor-1')!;
    expect(copia.piezas.map((p) => p.uid).sort()).toEqual(['ac1', 'ad1', 'ak1', 'am1', 'ap1', 'at1', 'av1']);
    expect(copia.anclaBanco).toBe('am1');
    const s = new SesionPrueba(copia, def, BANCO, escenaMuda, () => {}, { f12: true });
    acelerar(s, 0.4, 3);
    expect(s.motorBanco!.rpm).toBeGreaterThan(300);
    s.salir();
  });
});

describe('la hoja del banco con un motor armado', () => {
  const hoja = (s: SesionPrueba, gas: number) => {
    const [b, mb, t] = [s.banco, s.motorBanco, s.motorConTope];
    return estadoPanelBanco({
      telemetria: s.telemetria,
      tiempoS: s.tiempoS,
      motor: b && mb ? { uid: b.uid, config: s.configMotorBanco!, resultado: b.resultado, vista: b.vista, freno: b.estadoFreno, cargaMaxNm: b.cargaMaxNm, bancadas: b.bancadas, rpm: mb.rpm, acelerador: gas, armado: s.bancoArmado, sinCarga: s.giraSinCarga } : null,
      conTope: t ? { rpm: t.rpm, topeRpm: t.tope!.rpm, mueve: t.tope!.mueve, acelerador: gas } : null,
    });
  };

  it('suelto: sin sección que elegir y, a fondo sin carga, «—» con su porqué en vez de 0,0 N·m', () => {
    const s = new SesionPrueba(conVolante(motorAMano()), def, BANCO, escenaMuda, () => {}, { f12: true });
    acelerar(s, 1, 20);
    const e = hoja(s, 1)!;
    expect(e.pestanas).toEqual(['motor', 'dino']);
    expect(e.motor).toMatchObject({ armado: true });
    expect(e.motor!.tope).toBeUndefined();
    const de = (cifras: { nombre: string }[], n: string) => cifras.find((c) => c.nombre.startsWith(n));
    expect(de(e.dino!.cifras, 'Par')).toMatchObject({ valor: null, motivo: MOTIVO_SIN_CARGA });
    expect(de(s.cifrasHUD(60), 'Par')).toMatchObject({ valor: null, motivo: MOTIVO_SIN_CARGA });
    expect(de(s.cifrasHUD(60), 'Potencia')).toMatchObject({ valor: null, motivo: MOTIVO_SIN_CARGA });
    // Con freno sí hay par que medir.
    s.banco!.fijarCargaMano(1);
    acelerar(s, 1, 3);
    expect(s.giraSinCarga).toBe(false);
    s.salir();
  });

  it('con un engranaje colgado: solo la pestaña Motor, con el tope de 300 rpm y su porqué', () => {
    const s = new SesionPrueba(conEngranaje(motorAMano()), def, BANCO, escenaMuda, () => {}, { f12: true });
    acelerar(s, 0.4, 2);
    const e = hoja(s, 0.4)!;
    expect(s.banco).toBeNull();
    expect(e.pestanas).toEqual(['motor']);
    expect(e.motor!.tope).toMatchObject({ rpm: 300 });
    expect(e.motor!.tope!.porque).toContain('un engranaje');
    expect(e.motor!.acelerador).toBe(0.4);
    s.salir();
  });
});
