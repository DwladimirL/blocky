// BL-MCP: la prueba de manejo sin pantalla. Usa la misma `SesionPrueba` del juego (física Rapier, energía, combustible, actuadores y lógica)
// con una escena vacía en lugar de Three.js: lo que mide aquí es lo que mediría el jugador. Probar no cambia el grafo (D-11).
import type { BotonEntrada, EjeEntrada } from '../../src/contratos/entrada';
import { accionesVacias, BOTONES_GRUPO } from '../../src/contratos/entrada';
import type { GrafoVehiculo } from '../../src/contratos/vehiculo';
import { diagnosticarPrueba, reiniciarDiagnosticoDePrueba } from '../../src/diagnostico/diagnostico';
import { PASO_FISICA_S } from '../../src/fisica/constantes';
import { iniciarRapier } from '../../src/fisica/simulacion';
import { puedeManejarse, tipoVehiculoDe } from '../../src/manejo/ordenes';
import { SesionPrueba } from '../../src/manejo/prueba';
import { ESCENARIOS, ESCENARIOS_DE_BANCO, ESCENARIOS_DE_CARGA, ESCENARIOS_DE_VUELO } from '../../src/mundo/escenarios';
import type { Escena } from '../../src/render/escena';
import { calcularHojaCarro } from '../../src/stats/carro';
import type { BuscarDef } from '../../src/vehiculo/geometria';
import { ErrorTaller } from './taller-sin-pantalla';

/** Tope de una prueba, en s de simulación: 2 min son 7200 pasos (unos segundos de CPU). */
export const DURACION_MAX_S = 120;

export const ESCENARIOS_PRUEBA = [...ESCENARIOS, ...ESCENARIOS_DE_VUELO, ...ESCENARIOS_DE_CARGA, ...ESCENARIOS_DE_BANCO];

/** Un tramo del guion: desde `desde` s hasta `hasta` s (o hasta el tramo siguiente), los mandos que se sostienen. Los ejes van de −1 a 1. */
export interface TramoGuion {
  desde: number;
  hasta?: number;
  acelerar?: number;
  girar?: number;
  empuje?: number;
  cabeceo?: number;
  alabeo?: number;
  guinada?: number;
  frenar?: boolean;
  /** Grupos de acción (1–9) sostenidos durante el tramo. */
  mantener?: number[];
  /** Se pulsan una vez al empezar el tramo: grupos (1–9), `modoSiguiente` o `reiniciar`. */
  pulsar?: (number | 'modoSiguiente' | 'reiniciar')[];
}

export interface OpcionesPrueba {
  escenario?: string;
  duracionS: number;
  guion: TramoGuion[];
  muestraCadaS?: number;
}

const EJES_GUION: readonly EjeEntrada[] = ['acelerar', 'girar', 'empuje', 'cabeceo', 'alabeo', 'guinada'];
const r2 = (x: number) => Math.round(x * 100) / 100;

/** La escena del juego dibuja con WebGL; aquí no se dibuja nada. Solo los métodos que llama `SesionPrueba`. */
const ESCENA_VACIA = { entrarManejo() {}, salirManejo() {}, moverCuerpo() {}, seguir() {}, fijarCielo() {} } as unknown as Escena;

let rapierListo: Promise<void> | null = null;

export async function probarVehiculo(grafo: GrafoVehiculo, def: BuscarDef, o: OpcionesPrueba) {
  const escenario = ESCENARIOS_PRUEBA.find((e) => e.id === (o.escenario ?? 'suelo-con-rampa'));
  if (!escenario) throw new ErrorTaller(`No hay escenario «${o.escenario}». Valen: ${ESCENARIOS_PRUEBA.map((e) => e.id).join(', ')}.`);
  const ok = puedeManejarse(grafo, def, escenario);
  if (!ok.ok) throw new ErrorTaller(ok.motivo);
  const duracion = Math.min(DURACION_MAX_S, Math.max(PASO_FISICA_S, o.duracionS));
  const cada = Math.max(0.1, o.muestraCadaS ?? 0.5);
  rapierListo ??= iniciarRapier();
  await rapierListo;

  const g = structuredClone(grafo);
  const avisos: { t: number; texto: string }[] = [];
  let t = 0;
  const sesion = new SesionPrueba(g, def, escenario, ESCENA_VACIA, (texto) => avisos.push({ t: r2(t), texto }));
  const hoja = calcularHojaCarro(g, def);
  reiniciarDiagnosticoDePrueba(g);
  const perfil = { modo: 'manejo' as const, vehiculo: tipoVehiculoDe(g, def) };
  const guion = [...o.guion].sort((a, b) => a.desde - b.desde);
  const inicio = sesion.sim.poseInterpolada(sesion.sim.idChasis, 1)?.posicion.clone();

  const muestras: Record<string, unknown>[] = [];
  const limites = new Map<string, { uid: string; tipo: string; desdeS: number; pasos: number; pedidoMaxNm: number; capacidadNm: number }>();
  const causantes = new Map<string, { desdeS: number; motivo: string; uid?: string; deficit?: unknown }>();
  let velMax = 0;
  let altMax = 0;
  let inclMax = 0;
  let distancia = 0;
  let previa = inicio?.clone();
  let tramoAnterior: TramoGuion | null = null;
  const pasos = Math.round(duracion / PASO_FISICA_S);
  const reloj = performance.now();
  let siguienteMuestra = 0;

  for (let n = 0; n < pasos; n++) {
    t = n * PASO_FISICA_S;
    const tramo = tramoEn(guion, t);
    const a = accionesVacias(perfil, n);
    if (tramo) {
      for (const e of EJES_GUION) a.ejes[e] = Math.max(-1, Math.min(1, (tramo[e as keyof TramoGuion] as number | undefined) ?? 0));
      if (tramo.frenar) a.botones.frenar = true;
      for (const gr of tramo.mantener ?? []) a.botones[botonGrupo(gr)] = true;
      if (tramo !== tramoAnterior) {
        for (const p of tramo.pulsar ?? []) {
          const b: BotonEntrada = typeof p === 'number' ? botonGrupo(p) : p;
          a.botones[b] = true;
          a.pulsados[b] = true;
        }
        if (tramo.frenar) a.pulsados.frenar = true;
      }
    }
    tramoAnterior = tramo;
    sesion.fijarAcciones(a);
    sesion.avanzar(PASO_FISICA_S);
    const tel = sesion.telemetria;
    const pos = sesion.sim.poseInterpolada(sesion.sim.idChasis, 1)?.posicion;
    if (pos && previa) {
      distancia += pos.distanceTo(previa);
      previa.copy(pos);
    }
    velMax = Math.max(velMax, tel.velocidadKmh);
    altMax = Math.max(altMax, tel.altitudM);
    inclMax = Math.max(inclMax, Math.abs(tel.inclinacionGrados));
    for (const l of tel.limites ?? []) {
      const k = `${l.uid}/${l.tipo}`;
      const x = limites.get(k) ?? { uid: l.uid, tipo: l.tipo, desdeS: r2(t), pasos: 0, pedidoMaxNm: 0, capacidadNm: l.capacidadNm };
      x.pasos++;
      x.pedidoMaxNm = Math.max(x.pedidoMaxNm, r2(l.pedidoNm));
      limites.set(k, x);
    }
    const diag = diagnosticarPrueba({ grafo: g, def, telemetria: tel, hoja, acelerador: a.ejes.acelerar, tiempoMs: t * 1000 });
    for (const c of diag.causantes) if (!causantes.has(c.motivo)) causantes.set(c.motivo, { desdeS: r2(t), ...c });
    if (t >= siguienteMuestra - 1e-9 || n === pasos - 1) {
      siguienteMuestra += cada;
      muestras.push({
        t: r2(t),
        velocidadKmh: r2(tel.velocidadKmh),
        posicion: pos ? [r2(pos.x), r2(pos.y), r2(pos.z)] : null,
        altitudM: r2(tel.altitudM),
        inclinacionGrados: r2(tel.inclinacionGrados),
        aceleracionG: r2(tel.aceleracionG),
        energiaWh: r2(sesion.balance.cargaTotalWh),
        ...(sesion.conMotorCilindros ? { combustibleL: r2(sesion.balanceCombustible.litrosTotal) } : {}),
        ...(tel.rpmMotor !== undefined ? { rpmMotor: Math.round(tel.rpmMotor) } : {}),
        ...(tel.actuadores?.length ? { actuadores: tel.actuadores.map((x) => ({ uid: x.uid, posicion: r2(x.posicion), objetivo: r2(x.objetivo), llego: x.llego, esfuerzo: r2(x.esfuerzo), esfuerzoMax: x.esfuerzoMax })) } : {}),
        ...(sesion.estadoLogica ? { modo: sesion.estadoLogica.modo, salidasActivas: sesion.estadoLogica.salidas.filter((s) => s.activa).map((s) => s.bloque) } : {}),
        ...(diag.causantes.length ? { causantes: diag.causantes.map((c) => c.motivo) } : {}),
      });
    }
  }

  const fin = sesion.sim.poseInterpolada(sesion.sim.idChasis, 1)?.posicion;
  const final = sesion.telemetria;
  const diagFinal = diagnosticarPrueba({ grafo: g, def, telemetria: final, hoja, acelerador: 0, tiempoMs: duracion * 1000 });
  const resumen = {
    escenario: escenario.id,
    duracionS: r2(duracion),
    pasos,
    calculoMs: Math.round(performance.now() - reloj),
    velocidadMaxKmh: r2(velMax),
    velocidadFinalKmh: r2(final.velocidadKmh),
    distanciaRecorridaM: r2(distancia),
    desplazamientoM: inicio && fin ? [r2(fin.x - inicio.x), r2(fin.y - inicio.y), r2(fin.z - inicio.z)] : null,
    altitudMaxM: r2(Math.max(altMax, sesion.altitudMaxM)),
    inclinacionMaxGrados: r2(inclMax),
    energiaWh: { inicial: r2(sesion.balance.capacidadTotalWh), final: r2(sesion.balance.cargaTotalWh) },
    ...(sesion.conMotorCilindros ? { combustibleL: { inicial: r2(sesion.balanceCombustible.capacidadTotalL), final: r2(sesion.balanceCombustible.litrosTotal) } } : {}),
    sinCombustible: final.sinCombustible ?? [],
    sinCamino: final.sinCamino ?? [],
  };
  const resultado = {
    resumen,
    limitesTrenMotriz: [...limites.values()],
    causantesVistos: [...causantes.values()],
    diagnosticoFinal: { causantes: diagFinal.causantes, marcadas: diagFinal.marcadas, sinCifra: diagFinal.sinCifra },
    usoCapacidadFinal: final.usoCapacidad ?? [],
    actuadoresFinal: final.actuadores ?? [],
    logicaFinal: sesion.estadoLogica ? { modo: sesion.estadoLogica.modo, salidas: sesion.estadoLogica.salidas, mandos: sesion.estadoLogica.mandos, cortada: sesion.estadoLogica.cortada } : null,
    avisos,
    muestras,
  };
  sesion.salir();
  reiniciarDiagnosticoDePrueba(g);
  return resultado;
}

function botonGrupo(n: number): BotonEntrada {
  const b = BOTONES_GRUPO[Math.round(n) - 1];
  if (!b) throw new ErrorTaller(`Grupo ${n} fuera de rango: van del 1 al 9.`);
  return b;
}

/** El tramo que manda en `t`: el último que empezó y aún no terminó. */
function tramoEn(guion: TramoGuion[], t: number): TramoGuion | null {
  let actual: TramoGuion | null = null;
  for (let i = 0; i < guion.length; i++) {
    const x = guion[i]!;
    if (x.desde > t + 1e-9) break;
    const fin = x.hasta ?? guion[i + 1]?.desde ?? Infinity;
    actual = t < fin - 1e-9 ? x : null;
  }
  return actual;
}
