// Nodo `guia-motor` (F17, D-152): «Completar» pone la biela y el pistón que falten, unidos y con las medidas que cierran el lazo y dan la vuelta, para un solo Deshacer.
// Va por autoavance, sin el sí del usuario: vive entero en este archivo. Para quitarlo, se borra y `src/arranque/guia-motor.ts` usa `diagnosticarMotor`. Puro.
import { Quaternion, Vector3 } from 'three';
import { medidaDe, type MedidasPieza } from '../contratos/catalogo';
import type { Uid, Vec3 } from '../contratos/comunes';
import { recorridoEnCamisa, type ClaseConector } from '../contratos/conectores';
import { CONECTORES_MOTOR, MEDIDAS_MOTOR, NOMBRE_DE_PAPEL, papelDeTipo, TIPO_DE_PAPEL, type CompletarMotor, type FaltaMotor, type PapelMotor, type ResultadoCompletar } from '../contratos/motor-chico';
import type { GrafoVehiculo, PiezaColocada, Union } from '../contratos/vehiculo';
import { cuaternionDe, gradosDe, v3, type BuscarDef } from './geometria';
import {
  bielasQueSirven,
  bulonConBiela,
  cabeLaCarrera,
  conectorEn,
  daLaVuelta,
  diagnosticadorDeMotor,
  HOLGURA_MOTOR_M,
  lazoDeMedidas,
  marcoDeMotor,
  poseDeBiela,
  poseDePiston,
  seMeten,
  tramoConPieza,
  type PiezasDelTramo,
  type PosePieza,
  type PreguntarCompletar,
} from './guia-motor';
import { nuevoUid } from './modelo';

const K = CONECTORES_MOTOR;
const r4 = (x: number) => Math.round(x * 1e4) / 1e4 || 0;
const r6 = (x: number) => Math.round(x * 1e6) / 1e6 || 0;
const no = (motivo: string, choca: Uid | null = null): ResultadoCompletar => ({ ok: false, motivo, choca });
const medida = (papel: PapelMotor, id: string) => MEDIDAS_MOTOR[papel].find((m) => m.id === id)!;

/** Los grados de un giro: en pasos de 15° si así sale exacto (D-21); si no, con tres decimales, como el encaje. */
export function grados(q: Quaternion): Vec3 {
  const enPasos = gradosDe(q);
  return Math.abs(cuaternionDe(enPasos).dot(q)) > 1 - 1e-9 ? enPasos : (gradosDe(q, 0.001).map((x) => Math.round(x * 1000) / 1000 || 0) as Vec3);
}

const seCompleta = (falta: FaltaMotor) => falta.codigo === 'sin-biela' || falta.codigo === 'sin-piston';

/** Pone lo que le falta a un tramo, en un grafo nuevo que comparte con `entrada` las piezas que no cambian. */
function completarTramo(entrada: GrafoVehiculo, def: BuscarDef, t: PiezasDelTramo): ResultadoCompletar {
  if (!t.ciguenal || !t.apoyo) return no(t.ciguenal ? 'une antes el cigüeñal al bloque' : 'pon antes el cigüeñal');
  if (t.biela && t.piston) return no('la biela y el pistón ya están puestos');
  const marco = marcoDeMotor(def, t.bloque, t.ciguenal);
  const [dBiela, dPiston] = [def(TIPO_DE_PAPEL.biela), def(TIPO_DE_PAPEL.piston)];
  if (!marco?.munequilla || !dBiela || !dPiston) return no('este motor no tiene las piezas para completarse');
  const diametro = medidaDe(medida('bloque', 'diametro'), t.bloque);
  const medidas = { bloque: t.bloque.medidas, ciguenal: t.ciguenal.medidas, piston: t.piston?.medidas ?? { diametro } };

  // 1. La biela: la que está, si sirve; o la que cierra más cerca de donde ya está el pistón; o la de fábrica, si sirve con esta carrera y este bloque.
  let largo: number;
  if (t.biela) {
    if (!t.munequilla) return no('une antes la biela al cigüeñal');
    largo = medidaDe(medida('biela', 'largo'), t.biela);
    const lazo = lazoDeMedidas(def, { ...medidas, biela: t.biela.medidas });
    if (!lazo || !daLaVuelta(lazo) || !cabeLaCarrera(lazo)) return no(`la biela de ${largo} mm no deja dar la vuelta: cámbiala de largo`, t.biela.uid);
  } else {
    if (t.piston && !t.cilindro) return no('une antes el pistón al cilindro');
    if (t.piston && medidaDe(medida('piston', 'diametro'), t.piston) > diametro) return no(`el pistón es más ancho que el cilindro: ponlo de ${diametro} mm`, t.piston.uid);
    const cerca = t.piston && conectorEn(def(t.piston.tipo), t.piston, K.piston.bulon)!.posicion.distanceTo(marco.munequilla.posicion) * 1000;
    const sirve = bielasQueSirven(def, medidas, cerca ?? medida('biela', 'largo').porDefecto)[0];
    if (sirve === undefined) return no('con esta carrera, ninguna biela cabe en el bloque: sube su alto', t.bloque.uid);
    largo = sirve;
  }
  const bulon = bulonConBiela(marco, largo / 1000);
  if (!bulon) return no('la biela no llega al cilindro', t.biela?.uid ?? null);
  if (t.biela && conectorEn(def(t.biela.tipo), t.biela, K.biela.cabeza)!.posicion.sub(bulon).projectOnPlane(marco.n).length() > 2 * HOLGURA_MOTOR_M) {
    return no('la biela no apunta al cilindro: quítala y vuelve a completar', t.biela.uid);
  }

  // 2. Las piezas nuevas y, si el pistón ya estaba, corrido por su cilindro hasta donde llega la biela.
  const grafo: GrafoVehiculo = { ...entrada, piezas: [...entrada.piezas], uniones: [...entrada.uniones] };
  const nuevas: PiezaColocada[] = [];
  const poner = (papel: 'biela' | 'piston', pose: PosePieza, elegidas: MedidasPieza): PiezaColocada => {
    const distintas = Object.fromEntries(Object.entries(elegidas).filter(([id, v]) => v !== medida(papel, id).porDefecto));
    const p: PiezaColocada = {
      uid: nuevoUid(grafo, 'm'),
      tipo: TIPO_DE_PAPEL[papel],
      posicion: v3(pose.posicion).map(r4) as Vec3,
      rotacion: grados(pose.giro),
      enGrilla: false,
      ...(Object.keys(distintas).length ? { medidas: distintas } : {}),
      ...(t.bloque.conjunto ? { conjunto: t.bloque.conjunto } : {}),
    };
    grafo.piezas.push(p);
    nuevas.push(p);
    return p;
  };
  const deBiela = poseDeBiela(dBiela, { largo }, marco, marco.munequilla.posicion, bulon);
  const dePiston = poseDePiston(dPiston, medidas.piston, marco, bulon);
  if (!deBiela || !dePiston) return no('este motor no tiene las piezas para completarse');
  const biela = t.biela ?? poner('biela', deBiela, { largo });
  let piston = t.piston;
  if (!piston) piston = poner('piston', dePiston, { diametro });
  else {
    const uid = piston.uid;
    const corrido = r4(bulon.clone().sub(conectorEn(def(piston.tipo), piston, K.piston.bulon)!.posicion).dot(marco.u));
    if (corrido !== 0) {
      const atado = entrada.uniones.find((u) => u.uid !== t.cilindro!.uid && (u.a.pieza === uid || u.b.pieza === uid));
      if (atado) return no('el pistón está unido a otra pieza y no llega hasta la biela: suéltalo antes', atado.a.pieza === uid ? atado.b.pieza : atado.a.pieza);
      const mio: PiezaColocada = { ...piston, posicion: piston.posicion.map((x, i) => r4(x + corrido * marco.u.getComponent(i))) as Vec3 };
      grafo.piezas = grafo.piezas.map((p) => (p.uid === uid ? mio : p));
      piston = mio;
    }
  }

  // 3. Que nada estorbe: la biela donde queda, y el pistón a lo largo de toda su carrera.
  const delMotor = new Set([t.bloque, t.ciguenal, biela, piston, t.culata].flatMap((p) => (p ? [p.uid] : [])));
  const lazo = lazoDeMedidas(def, { ...medidas, biela: { largo } })!;
  const [bajo, alto] = [lazo.largoM - lazo.radioM, lazo.largoM + lazo.radioM];
  const medio: PiezaColocada = { ...piston, posicion: v3(marco.centro.clone().addScaledVector(marco.u, (bajo + alto) / 2)) };
  const recorre: typeof dPiston = { ...dPiston, medidas: undefined, segunMedidas: undefined, collider: { tipo: 'cilindro', radio: diametro / 2000, alto: alto - bajo + 0.04, eje: 'y' } };
  for (const p of grafo.piezas) {
    const d = delMotor.has(p.uid) ? undefined : def(p.tipo);
    if (d && (seMeten(dBiela, biela, d, p) || seMeten(recorre, medio, d, p))) return no(`${p.nombre ?? d.nombre} está en el paso de la biela y el pistón: muévela`, p.uid);
  }

  // 4. Las uniones, como las deja el encaje: el ancla y el eje, los del agujero o del cilindro.
  const extremo = (p: PiezaColocada, id: string) => ({ pieza: p.uid, punto: id });
  const unir = (tipo: 'bisagra' | 'corredera', a: PiezaColocada, ca: string, claseA: ClaseConector, b: PiezaColocada, cb: string, claseB: ClaseConector, recorrido?: [number, number] | null) => {
    const [x, y] = [conectorEn(def(a.tipo), a, ca)!, conectorEn(def(b.tipo), b, cb)!];
    const recibe = claseA === 'agujero' || claseA === 'camisa' ? x : y;
    const u: Union = {
      uid: nuevoUid(grafo, 'u'),
      tipo,
      a: extremo(a, ca),
      b: extremo(b, cb),
      ancla: v3(recibe.posicion).map(r4) as Vec3,
      eje: v3(recibe.eje).map(r6) as Vec3,
      ...(recorrido ? { recorrido } : {}),
      conector: { a: { id: ca, clase: claseA }, b: { id: cb, clase: claseB } },
    };
    grafo.uniones.push(u);
  };
  if (!t.munequilla) unir('bisagra', t.ciguenal, K.ciguenal.munequilla, 'eje', biela, K.biela.pie, 'agujero');
  unir('bisagra', biela, K.biela.cabeza, 'agujero', piston, K.piston.bulon, 'eje');
  const costado = conectorEn(def(piston.tipo), piston, K.piston.costado)!;
  const camisa = marco.camisa;
  const corrido = new Vector3().subVectors(costado.posicion, camisa.posicion).dot(camisa.eje);
  if (t.cilindro) grafo.uniones = grafo.uniones.filter((u) => u.uid !== t.cilindro!.uid);
  unir('corredera', t.bloque, K.bloque.cilindro, 'camisa', piston, K.piston.costado, 'embolo', recorridoEnCamisa(camisa.largoM, costado.largoM, corrido, 'b'));

  const puestas = nuevas.map((p) => NOMBRE_DE_PAPEL[p.uid === biela.uid ? 'biela' : 'piston'].split(' ')[1]!);
  return { ok: true, grafo, nombre: `Completar: ${puestas.join(' y ')}`, piezas: nuevas.map((p) => p.uid) };
}

/** «Completar» desde una falta: la biela y el pistón que le falten a ese tramo. No cambia el grafo que recibe, y el que da no comparte nada con él. */
export const completarMotor: CompletarMotor = (entrada, def, falta) => {
  if (!seCompleta(falta)) return no('eso no se completa solo: solo la biela y el pistón');
  const t = tramoConPieza(entrada, def, falta.pieza);
  const r = t ? completarTramo(entrada, def, t) : no('ese motor ya no está');
  return r.ok ? { ...r, grafo: structuredClone(r.grafo) } : r;
};

/** Lo que «Completar» ofrece junto a una falta: las piezas que pondría, o por qué no puede. Sin cigüeñal no hay de dónde colgarla: la guía ya lo pide primero. */
const ofrecer: PreguntarCompletar = (grafo, def, falta, t) => {
  if (!seCompleta(falta) || !t.ciguenal) return undefined;
  const r = completarTramo(grafo, def, t);
  if (!r.ok) return { puede: false, motivo: r.motivo, choca: r.choca };
  return { puede: true, piezas: r.piezas.map((uid) => papelDeTipo(r.grafo.piezas.find((p) => p.uid === uid)!.tipo)!) };
};

/** El diagnóstico que ofrece «Completar»: el que usa la guía del taller. */
export const diagnosticarConCompletar = diagnosticadorDeMotor(ofrecer);
