// La página de `en-chromium.cjs`: los motores propios sobre un contexto de audio de verdad, con estados de ejemplo. Mide lo fuerte que sale.
import { SonidoDeMotores } from '../../../src/audio/motores';
import { Sonido } from '../../../src/audio/sonido';
import { CATALOGO_CON_CINTA, cargarCatalogo } from '../../../src/catalogo';
import type { EstadoMotorPropio } from '../../../src/contratos/motor-propio';
import { CARRO_MOTOR_PROPIO_EJEMPLO, ESTADO_EN_MARCHA_EJEMPLO, ESTADO_ROTO_EJEMPLO, MOTORES_PROPIOS_EJEMPLO } from '../../../src/contratos/ejemplos/motor-propio';

const def = cargarCatalogo(CATALOGO_CON_CINTA).obtener;
const dos = { ...CARRO_MOTOR_PROPIO_EJEMPLO, piezas: [...CARRO_MOTOR_PROPIO_EJEMPLO.piezas, { ...CARRO_MOTOR_PROPIO_EJEMPLO.piezas.find((p) => p.uid === 'm1')!, uid: 'm2', motorPropio: MOTORES_PROPIOS_EJEMPLO.v24 }] };

async function correr() {
  const ac = new AudioContext();
  await ac.resume();
  const sonido = new Sonido({ crearContexto: () => ac, almacen: { getItem: () => JSON.stringify({ volumen: 1, silencio: false }), setItem: () => undefined } });
  sonido.desbloquear();
  const oye = ac.createAnalyser();
  oye.fftSize = 8192;
  const onda = new Float32Array(oye.fftSize);
  const fuerza = () => {
    oye.getFloatTimeDomainData(onda);
    return Math.sqrt(onda.reduce((s, x) => s + x * x, 0) / onda.length);
  };
  sonido.salida!.destino.connect(oye);
  const motores = new SonidoDeMotores();
  let grados = 0;
  /** Cuadros de verdad durante `s` segundos. Devuelve lo fuerte que sonó en cada uno, pasado el arranque del analizador. */
  const andar = async (s: number, estados: (i: number) => EstadoMotorPropio[]) => {
    const r: number[] = [];
    let antes = performance.now();
    const fin = antes + s * 1000;
    for (let i = 0; performance.now() < fin; i++) {
      const t = await new Promise<number>(requestAnimationFrame);
      const dt = Math.min(0.1, Math.max(0, (t - antes) / 1000));
      antes = t;
      grados += 5200 * 6 * dt;
      motores.cuadro(dt, estados(i).map((e) => ({ ...e, grados })), sonido.salida);
      r.push(fuerza());
    }
    return r;
  };
  const medio = (v: number[]) => v.slice(v.length >> 1).reduce((a, b) => a + b, 0) / Math.max(1, v.length - (v.length >> 1));
  const uno: EstadoMotorPropio = { ...ESTADO_EN_MARCHA_EJEMPLO, sucesos: [] };
  const otro: EstadoMotorPropio = { ...uno, pieza: 'm2' };

  motores.empezar({ grafo: dos as never, def });
  const arranque = await andar(4, () => [uno]);
  const entero = medio(arranque);
  // Entra uno más fuerte: el cambio no puede dejar un hueco.
  const cambio = await andar(2.5, () => [uno, otro]);
  motores.callar();
  await new Promise((r) => setTimeout(r, 700));
  const pausa = fuerza();
  const vuelve = await andar(0.8, () => [uno, otro]);
  const roto = await andar(3, (i) => [{ ...ESTADO_ROTO_EJEMPLO, sucesos: i ? [] : ['revienta'] }, { ...otro, estado: 'roto', rpm: 2000, sucesos: i ? [] : ['revienta'] }]);
  const trasRoto = fuerza();
  for (let i = 0; i < 20; i++) {
    motores.empezar({ grafo: dos as never, def });
    await andar(0.1, () => [uno, otro]);
    motores.salir();
  }
  await new Promise((r) => setTimeout(r, 900));
  return { entero, cambioMin: Math.min(...cambio), segundo: medio(cambio), segundoMax: Math.max(...cambio), pausa, vuelveMax: Math.max(...vuelve), rotoMax: Math.max(...roto), trasRoto, trasSalir: fuerza(), primeros: arranque.slice(0, 30).map((x) => +x.toFixed(3)) };
}
(window as unknown as { correr: typeof correr }).correr = correr;
