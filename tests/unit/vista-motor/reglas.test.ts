// BL-T17-VISTA: las reglas puras de `MotorChico.md` v2: qué vista toca, qué mitad se quita, qué dice la prueba, la tecla X, el tope del banco y los mecanismos rígidos.
import { describe, expect, it } from 'vitest';
import { BOTONES, DESCRIPCION_ACCIONES } from '../../../src/contratos/entrada';
import { cuantosQuedanRigidos } from '../../../src/arranque/prueba';
import { hojaDeAtajos } from '../../../src/entrada/atajos';
import { EstadoEntrada } from '../../../src/entrada/entrada';
import { avisoDeMotores, cifraDeMotores } from '../../../src/manejo/textos-prueba';
import { ANGULO_CAMBIO_MITAD_GRADOS, FRACCION_ABRE, FRACCION_CIERRA, mitadQueSeQuita, vistaQueToca } from '../../../src/render/motor-interior';
import { porqueDelTope } from '../../../src/ui/estado-banco';
import { AvisoQuieto, ESPERA_QUIETO_MS } from '../../../src/ui/motor-prueba';
import { carroChico, conEngranaje, def } from '../giro-armado/ayudas';
import { motorAMano } from '../motor-chico/ayudas';

describe('qué vista toca', () => {
  it('se abre al pasar del 20 % del alto y se cierra al bajar del 16 %; entre los dos sigue como estaba', () => {
    expect([FRACCION_ABRE, FRACCION_CIERRA]).toEqual([0.2, 0.16]);
    const ida: string[] = [];
    let v: Parameters<typeof vistaQueToca>[0] = 'cerrado';
    for (const f of [0.05, 0.17, 0.199, 0.201, 0.5, 0.19, 0.161, 0.159, 0.18]) ida.push((v = vistaQueToca(v, f, false)));
    expect(ida).toEqual(['cerrado', 'cerrado', 'cerrado', 'transparente', 'transparente', 'transparente', 'transparente', 'cerrado', 'cerrado']);
  });

  it('en corte gana a cualquier distancia, y al apagarlo decide otra vez el tamaño', () => {
    for (const f of [0, 0.18, 0.9]) expect(vistaQueToca('transparente', f, true)).toBe('corte');
    expect(vistaQueToca('corte', 0.5, false)).toBe('transparente');
    expect(vistaQueToca('corte', 0.05, false)).toBe('cerrado');
  });

  it('la mitad que se quita no cambia hasta que la cámara pasa 12° del plano del corte', () => {
    const seno = (g: number) => Math.sin((g * Math.PI) / 180);
    expect(ANGULO_CAMBIO_MITAD_GRADOS).toBe(12);
    expect(mitadQueSeQuita(0, seno(3))).toBe(1);
    expect(mitadQueSeQuita(0, seno(-3))).toBe(-1);
    // Una vuelta despacio de +30° a −30° y de regreso: cambia una vez en cada sentido.
    let lado: 1 | -1 = 1;
    const cambios: number[] = [];
    for (const g of [...Array(61).keys()].map((i) => 30 - i).concat([...Array(61).keys()].map((i) => i - 30))) {
      const n = mitadQueSeQuita(lado, seno(g));
      if (n !== lado) cambios.push(g);
      lado = n;
    }
    expect(cambios).toEqual([-13, 13]);
  });
});

describe('la tecla X', () => {
  const conPerfil = (modo: 'manejo' | 'taller') => {
    const e = new EstadoEntrada();
    e.cambiarPerfil({ modo, vehiculo: 'tierra' });
    return e;
  };
  it('en la prueba es «Ver por dentro»; en el taller sigue girando la pieza', () => {
    const m = conPerfil('manejo');
    expect(m.procesarTecla('KeyX', true)).toBe(true);
    expect(m.leer(1).pulsados).toMatchObject({ verPorDentro: true, rotarX: false });
    expect(m.leer(2).pulsados.verPorDentro).toBe(false);
    const t = conPerfil('taller');
    expect(t.procesarTecla('KeyX', true)).toBe(true);
    expect(t.leer(1).pulsados).toMatchObject({ verPorDentro: false, rotarX: true });
  });
  it('Ctrl + X es del navegador', () => {
    expect(conPerfil('manejo').procesarTecla('KeyX', true, { ctrl: true, shift: false })).toBe(false);
  });
  it('tiene su línea en «?», solo en la prueba', () => {
    expect(BOTONES).toContain('verPorDentro');
    const filas = (modo: 'prueba' | 'taller') => hojaDeAtajos(modo).flatMap((g) => g.filas).filter((f) => f.accion === 'verPorDentro');
    expect(filas('prueba')).toHaveLength(1);
    expect(filas('taller')).toHaveLength(0);
    expect(DESCRIPCION_ACCIONES.verPorDentro.texto).toBe('Ver el motor por dentro');
  });
});

describe('lo que dice la prueba', () => {
  it('uno a la vez: la pieza suelta, después el combustible y al final el motor quieto', () => {
    expect(avisoDeMotores({ suelta: 'la biela', combustible: 'vacio', quieto: true })).toMatchObject({ aviso: 'motor-suelto', titulo: 'Se soltó la biela.' });
    expect(avisoDeMotores({ suelta: 'la biela', combustible: null, quieto: false })!.detalle).toContain('«Reparar» la vuelve a unir');
    expect(avisoDeMotores({ suelta: 'el pistón', combustible: null, quieto: false })!.detalle).toContain('«Reparar» lo vuelve a unir');
    expect(avisoDeMotores({ suelta: null, combustible: 'vacio', quieto: true })).toMatchObject({ aviso: 'sin-combustible', titulo: 'Se acabó el combustible.' });
    expect(avisoDeMotores({ suelta: null, combustible: 'sin-tanque', quieto: true })!.titulo).toBe('Falta el tanque.');
    expect(avisoDeMotores({ suelta: null, combustible: 'sin-cable', quieto: true })!.titulo).toBe('El tanque no tiene cable.');
    expect(avisoDeMotores({ suelta: null, combustible: null, quieto: true })!.detalle).toMatch(/^Gira cuando el vehículo avanza/);
    expect(avisoDeMotores({ suelta: null, combustible: null, quieto: false })).toBeNull();
  });

  it('el motor quieto se explica una vez: tras 1 s parado, y no vuelve después de girar', () => {
    const q = new AvisoQuieto();
    expect(q.toca(true, 0)).toBe(false);
    expect(q.toca(true, ESPERA_QUIETO_MS - 1)).toBe(false);
    // Arrancó antes de que saliera: todavía no se dijo.
    expect(q.toca(false, 1100)).toBe(false);
    expect(q.toca(true, 2000)).toBe(false);
    expect(q.toca(true, 2000 + ESPERA_QUIETO_MS)).toBe(true);
    expect(q.toca(true, 9000)).toBe(true);
    // Sin motor (otro vehículo) no cuenta como dicho por girar.
    expect(q.toca(null, 9100)).toBe(false);
    expect(q.toca(true, 9200)).toBe(false);
    expect(q.toca(true, 10300)).toBe(true);
    expect(q.toca(false, 10400)).toBe(false);
    expect(q.toca(true, 20000)).toBe(false);
    expect(q.toca(true, 30000)).toBe(false);
  });

  it('la cifra «Motor»: el que más gira y, con varios, cuál es', () => {
    expect(cifraDeMotores([])).toBeNull();
    expect(cifraDeMotores([{ rpm: 0 }])).toMatchObject({ nombre: 'Motor', valor: 0, unidad: 'rpm' });
    const c = cifraDeMotores([{ rpm: 300 }, { rpm: 1200, nombre: 'Podadora' }, { rpm: 900 }])!;
    expect(c).toMatchObject({ nombre: 'Motor 2 de 3', valor: 1200 });
    expect(c.queLaMueve).toContain('«Podadora» (motor 2 de 3)');
  });
});

it('el tope del banco dice qué mueve el cigüeñal y qué quitar', () => {
  expect(porqueDelTope('un engranaje')).toBe('Tu cigüeñal mueve un engranaje, y el banco simula ese mecanismo pieza por pieza. Quítalo para ver el motor a fondo.');
  expect(porqueDelTope('una correa')).toContain('Quítala para');
  expect(porqueDelTope('las ruedas')).toContain('Quítalas para');
});

it('«N mecanismos quedan rígidos» no cuenta el motor armado, y sí lo que cuelga de él', () => {
  expect(cuantosQuedanRigidos(carroChico(), def)).toBe(0);
  expect(cuantosQuedanRigidos(motorAMano(), def)).toBe(0);
  expect(cuantosQuedanRigidos(conEngranaje(motorAMano()), def)).toBeGreaterThan(0);
});
