// Nodo `interfaz-informacion` (F6, `BancoMotor.md`): arma lo que muestra la hoja del banco a partir de la telemetría y del mando del banco. Puro: se prueba en Node.
import { posesMotor } from '../catalogo/motor/poses';
import type { ConfiguracionMotorCilindros, ResultadoMotorCilindros } from '../contratos/catalogo';
import type { Telemetria } from '../contratos/fisica';
import type { Cifra } from '../contratos/stats';
import { compararCurvas, rpmsDelBarrido } from '../fisica/dinamometro';
import type { EstadoFreno, EstadoVistaMotor } from '../manejo/banco-motor';
import { cifrasRelojHUD } from '../manejo/cifras-hud';
import { MOTIVO_SIN_CARGA } from '../manejo/textos-prueba';
import { formatear } from './cifras';
import type { EstadoPanelBanco, PestanaBanco } from './panel-banco';

const miles = (n: number) => formatear(Math.round(n), 0);
const pct = (n: number) => n.toFixed(1).replace('.', ',');

export interface DatosBanco {
  telemetria: Telemetria;
  /** El motor medido (null si lo anclado no tiene motor de cilindros solo). */
  motor: null | {
    uid: string;
    config: ConfiguracionMotorCilindros;
    resultado: ResultadoMotorCilindros;
    vista: Readonly<EstadoVistaMotor>;
    freno: EstadoFreno;
    cargaMaxNm: number;
    bancadas: number;
    rpm: number;
    /** La barra del acelerador (0 a 1). */
    acelerador: number;
    /** F17: armado a mano: se ve por sus propias piezas, así que no hay sección que elegir. */
    armado?: boolean;
    /** F17: gira libre: su par es 0 y se dice por qué. */
    sinCarga?: boolean;
  };
  /** F17 (B2): el motor armado que mueve algo más. Lo simula la física pieza por pieza, con tope de giro y sin dinamómetro ni vista lenta. */
  conTope?: null | { rpm: number; topeRpm: number; mueve: string; acelerador: number };
  /** F17: el banco se abrió con un conjunto («Verlo girar»): se dice que el vehículo no cambia. */
  deConjunto?: boolean;
  /** Segundos de prueba (para la línea del reloj). */
  tiempoS: number;
}

/** La línea de la pausa (BM4): «Cilindro 2 · cigüeñal 135° · pistón a 62 mm del punto muerto superior · biela a 12°». */
export function lineaPausa(config: ConfiguracionMotorCilindros, cilindro: number, anguloGrados: number): string | null {
  const p = posesMotor(config, anguloGrados)[cilindro];
  if (!p) return null;
  return `Cilindro ${cilindro + 1} · cigüeñal ${Math.round(p.anguloCiguenalGrados)}° · pistón a ${Math.round(p.pistonM * 1000)} mm del punto muerto superior · biela a ${Math.round(Math.abs(p.bielaAnguloGrados))}°`;
}

/** Por qué un motor armado tiene tope en el banco (B2). `mueve`: lo que mueve su cigüeñal, con su artículo («un engranaje», «las ruedas»). Pura. */
export function porqueDelTope(mueve: string): string {
  const quita = mueve.startsWith('las ') ? 'Quítalas' : mueve.startsWith('un ') ? 'Quítalo' : 'Quítala';
  return `Tu cigüeñal mueve ${mueve}, y el banco simula ese mecanismo pieza por pieza. ${quita} para ver el motor a fondo.`;
}

export function estadoPanelBanco(d: DatosBanco): EstadoPanelBanco | null {
  const pestanas: PestanaBanco[] = [];
  const t = d.telemetria;
  const e: EstadoPanelBanco = { pestanas };
  const m = d.motor;
  if (m) {
    pestanas.push('motor', 'dino');
    const det = m.resultado.detonacion ?? { nivel: 'ninguna' as const, mensaje: '' };
    e.motor = {
      vista: m.vista.vista,
      seccion: m.vista.seccion,
      cilindro: m.vista.cilindro,
      cilindros: m.resultado.cilindros.length,
      bancadas: m.bancadas,
      acelerador: m.acelerador,
      rpm: m.rpm,
      ...(m.armado ? { armado: true } : {}),
      ...(d.deConjunto ? { deConjunto: true } : {}),
      lineaPausa: m.vista.vista === 'pausa' ? lineaPausa(m.config, m.vista.cilindro, m.vista.anguloDibujoGrados) : null,
      detonacion: {
        nivel: det.nivel,
        texto: det.nivel === 'ninguna' ? '✓ Sin detonación: la mezcla se quema pareja.' : `! Detona ${det.nivel} · ${det.mensaje} Se ajusta en el taller: Ajustar → motor → Por dentro.`,
      },
    };
    const dn = t.dinamometro && t.dinamometro.uid === m.uid ? t.dinamometro : null;
    const sinCombustible = !!t.sinCombustible?.includes(m.uid);
    const rpmAhora = dn?.rpm ?? m.rpm;
    const curva = sinCombustible ? [] : (m.resultado.curva ?? []);
    const medida = dn?.curvaMedida ?? [];
    const comp = compararCurvas(m.resultado, medida);
    const rpms = rpmsDelBarrido(m.resultado);
    const sinMotivo = (c: Cifra, hay: boolean, motivo: string): Cifra => (hay ? c : { ...c, valor: null, motivo });
    const gira = rpmAhora >= 30;
    const libre = !!m.sinCarga && gira && !sinCombustible;
    const motivo = libre ? MOTIVO_SIN_CARGA : sinCombustible ? 'sin combustible: el motor no arranca' : 'el motor está quieto';
    const cifras: Cifra[] = [
      sinMotivo({ nombre: 'Giro', valor: rpmAhora, unidad: 'rpm', estimada: false, decimales: 0, queLaMueve: 'Sube con más acelerador; baja con más carga del freno.' }, gira, motivo),
      sinMotivo({ nombre: 'Par', valor: dn?.parNm ?? 0, unidad: 'N·m', estimada: false, decimales: 1, queLaMueve: 'El que da el motor a este giro: sigue su curva. Sube con más acelerador; con mecánica, cambia en Por dentro.' }, gira && !!dn && !libre, motivo),
      sinMotivo({ nombre: 'Potencia', valor: dn?.potenciaKW ?? 0, unidad: 'kW', estimada: false, decimales: 1, queLaMueve: 'Par por giro. Sube con más giro o más par; baja al frenar.' }, gira && !!dn && !libre, motivo),
    ];
    // DN4: con carga a mano, el motor se paró porque la carga pasa su par.
    const parado = m.freno.freno === 'mano' && !gira && m.freno.cargaManoNm > 0 && m.acelerador > 0 && !sinCombustible;
    const parBajo = m.resultado.curva?.[0];
    let aviso: NonNullable<EstadoPanelBanco['dino']>['aviso'] = null;
    if (sinCombustible) aviso = { clase: 'warn', titulo: 'Sin combustible', detalle: 'El motor no arranca: cablea un tanque con combustible. Sin él, la curva queda vacía.' };
    else if (parado)
      aviso = {
        clase: 'worse',
        titulo: 'El motor se paró',
        // BL-T6-CIERRE (BL-F6-VIVO hallazgo 9): el par que se compara es el del acelerador de ahora (con 60 % decía «105 N·m pasa su par (133 N·m)»).
        detalle: `La carga de ${miles(m.freno.cargaManoNm)} N·m pasa su par${parBajo ? ` a ${miles(parBajo.rpm)} rpm (${miles(Math.round(parBajo.parNm * m.acelerador))} N·m${m.acelerador < 1 ? ` con el acelerador al ${Math.round(m.acelerador * 100)} %` : ''})` : ''}. Baja la carga, sube el acelerador o usa el barrido.`,
      };
    const b = m.freno.barrido;
    e.dino = {
      freno: m.freno.freno,
      cargaNm: m.freno.cargaManoNm,
      cargaMaxNm: m.cargaMaxNm,
      cifras,
      curva,
      medida,
      rpmMax: m.resultado.rpmMax,
      rpmAhora: b && !b.terminado ? rpmAhora : null,
      barriendo: b && !b.terminado && m.freno.freno === 'barrido' ? { hechos: medida.length, total: b.total } : null,
      textoBarrer: rpms.length ? `Barrer ${miles(rpms[0]!)} → ${miles(rpms[rpms.length - 1]!)} rpm` : 'Barrer',
      comparacion:
        comp.maxPct === null
          ? null
          : `Medida contra calculada: máx. ${pct(comp.maxPct)} % a ${miles(comp.rpmMax!)} rpm (${medida.length} ${medida.length === 1 ? 'punto' : 'puntos'})`,
      aviso,
      sinCombustible,
    };
  }
  const tope = d.conTope;
  if (!m && tope) {
    pestanas.push('motor');
    e.motor = {
      vista: 'real',
      seccion: 'todo',
      cilindro: 0,
      cilindros: 1,
      bancadas: 1,
      acelerador: tope.acelerador,
      rpm: tope.rpm,
      armado: true,
      ...(d.deConjunto ? { deConjunto: true } : {}),
      tope: { rpm: tope.topeRpm, porque: porqueDelTope(tope.mueve) },
      lineaPausa: null,
      detonacion: { nivel: 'ninguna', texto: '' },
    };
  }
  const reloj = cifrasRelojHUD(t.escapesBanco);
  if (reloj.length) {
    pestanas.push('reloj');
    const esc = t.escapesBanco![0]!;
    const marca = esc.dientesAvanzados * esc.periodoS;
    const diferencia = d.tiempoS > 0 && esc.dientesAvanzados > 0 ? (Math.abs(marca - d.tiempoS) / d.tiempoS) * 100 : null;
    e.reloj = {
      cifras: reloj,
      linea: `Tiempo de la prueba: ${pct(d.tiempoS)} s${diferencia !== null ? ` · diferencia ${pct(diferencia)} % (el reloj marca por dientes enteros)` : ''}.`,
    };
  }
  return pestanas.length ? e : null;
}
