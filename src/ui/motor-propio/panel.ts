// F24 (`MotorPropio.md`, M11 a M15) · la sección «Motor» del panel derecho: las cifras del motor de este carro, «Editar motor», «Irrompible», y las cajas de «El guardado cambió» y «Motor roto».
import type { Uid } from '../../contratos/comunes';
import type { IdSeccionInspector, QueSeMira, SeccionInspector } from '../../contratos/inspector';
import type { MotorPropio } from '../../contratos/motor-propio';
import type { Cifra } from '../../contratos/stats';
import type { PiezaColocada } from '../../contratos/vehiculo';
import { HP_POR_KW } from '../../editor/conectores/camino';
import { cambioDelGuardado, huellaDeMotor } from '../../motor-propio/limpiar';
import type { CifrasMotorPropio } from '../../motor-propio/puerto';
import { escapar, formatear } from '../cifras';
import { htmlFila } from '../inspector/filas';
import { entero } from './numero';

/** F24 (D-207): el mismo interruptor, con un motor propio. */
const TEXTO_IRROMPIBLE_MOTOR = { si: 'Ni el motor ni la transmisión se rompen en este carro.', no: 'Si pasa de lo que aguanta, el motor o una pieza de la transmisión se rompe en la prueba.' } as const;

/** Lo que solo sabe el código del taller de motores (`datos.ts`). */
export interface DelTaller {
  hp: number | null;
  rpmAguanta: number;
  conValvulas: boolean;
  rotor: boolean;
}

const COMBUSTIBLE: Record<string, string> = { regular: 'Gasolina regular', premium: 'Gasolina premium', carrera: 'Gasolina de carreras', e85: 'Etanol', metanol: 'Metanol', nitro: 'Nitrometano', diesel: 'Diésel' };
const PENDIENTE = 'se está calculando';

/** Las filas de la sección. `c` null: el cálculo aún no baja; `t` null: falta lo del taller de motores. Pura. */
export function htmlCifrasDeMotor(m: MotorPropio, c: CifrasMotorPropio | null, t: DelTaller | null): string {
  const no = !c ? PENDIENTE : c.noEnciende;
  const fila = (nombre: string, valor: number | null, unidad: string, queLaMueve: string, o: { estimada?: boolean; motivo?: string; decimales?: number } = {}): string => {
    const cifra: Cifra = { nombre, valor, unidad, queLaMueve, decimales: o.decimales ?? 0, estimada: o.estimada ?? false, ...(valor === null ? { motivo: o.motivo ?? no } : {}) };
    return htmlFila(cifra, valor === null ? undefined : o.decimales ? formatear(valor, o.decimales) : entero(valor));
  };
  const anda = c && !c.noEnciende ? c : null;
  return (
    fila('Potencia', anda && Math.round(anda.potenciaKW * HP_POR_KW), 'hp', `${anda ? `A ${entero(anda.rpmPotencia)} rpm. Son ${entero(anda.potenciaKW)} kW. ` : ''}Sube con más cilindrada, aire o vueltas; baja si se le quitan.`, { estimada: true }) +
    fila('Par', anda && Math.round(anda.parMaxNm), 'N·m', `${anda ? `A ${entero(anda.rpmParMax)} rpm. ` : ''}Es la fuerza con que gira. Sube con cilindrada, compresión y turbo.`, { estimada: true }) +
    fila('Corte', c && Math.round(c.rpmCorte), 'rpm', 'Ahí deja de subir solo. Se cambia en «Editar motor».') +
    fila('Aguanta', t && Math.round(t.rpmAguanta), 'rpm', 'Si pasa de ahí, se rompe. Sube con piezas más fuertes; baja con más carrera.', { estimada: true, motivo: PENDIENTE }) +
    (t && !t.conValvulas
      ? fila('Válvulas', null, 'rpm', 'Sube con resortes más fuertes.', { motivo: t.rotor ? 'No lleva válvulas: el rotor abre y cierra las ventanas.' : 'No lleva válvulas: el pistón abre y cierra las ventanas.' })
      : '') +
    fila('Cilindrada', c && c.cilindradaCm3 / 1000, 'L', 'Sube con más cilindros, diámetro o carrera. Con ella suben la fuerza y el gasto.', { decimales: 1 }) +
    fila('Gasto a fondo', anda && Math.round(anda.gastoLh), 'L/h', `${COMBUSTIBLE[m.config.combustible] ?? 'Combustible'}. Sube con la potencia; baja al soltar el acelerador.`, { estimada: true })
  );
}

export interface FuentePanel {
  cifras(m: MotorPropio): CifrasMotorPropio | null;
  /** null: aún no baja; pedirlo la primera vez lo trae y avisa a la sección. */
  delTaller(m: MotorPropio): DelTaller | null;
  /** El guardado que se llama así ahora, o null. */
  guardado(nombre: string): MotorPropio | null;
  editar(p: PiezaColocada): void;
  actualizar(uid: Uid, guardado: MotorPropio): void;
  dejarAsi(uid: Uid, huella: string): void;
  reparar(uid: Uid): void;
  irrompible(si: boolean): void;
}

const motorDe = (q: QueSeMira): PiezaColocada | null => (q.elegidas.length === 1 ? (q.grafo.piezas.find((p) => p.uid === q.elegidas[0] && p.motorPropio) ?? null) : null);

/** «El guardado cambió»: null si no salió de uno guardado, si sigue igual, si ya se dijo que se deje así o si ya no está. */
function guardadoNuevo(m: MotorPropio, f: FuentePanel): MotorPropio | null {
  const g = m.origen ? f.guardado(m.origen.nombre) : null;
  return g && cambioDelGuardado(m, g) ? g : null;
}

const caja = (titulo: string, cuerpo: string, botones: string, atributos = ''): string =>
  `<section class="bl-mot-cambio" role="status"${atributos}><h3>${titulo}</h3><p>${cuerpo}</p><div class="bl-mot-dos">${botones}</div></section>`;
const boton = (hace: string, texto: string, primario = false): string => `<button type="button" class="bl-boton${primario ? ' bl-boton--primario' : ''}" data-mot="${hace}" data-prueba="mot-${hace}">${texto}</button>`;

function htmlCajas(p: PiezaColocada, f: FuentePanel): string {
  const m = p.motorPropio!;
  const roto = p.motorPropioRoto ? caja('✕ Motor roto', escapar(p.motorPropioRoto.causa), boton('reparar', 'Reparar', true), ' data-roto data-prueba="mot-roto"') : '';
  const g = guardadoNuevo(m, f);
  if (!g) return roto;
  const [antes, ahora] = [f.delTaller(m)?.hp ?? null, f.delTaller(g)?.hp ?? null];
  const hp = (n: number | null) => (n === null ? '<b>no enciende</b>' : `<b>${entero(n)} hp</b>`);
  const d = antes === null || ahora === null ? 0 : ahora - antes;
  const cuanto = d ? `: ${d > 0 ? '+' : '−'}${entero(Math.abs(d))} hp` : '';
  const dice = d || antes === null !== (ahora === null) ? `«${escapar(m.origen!.nombre)}» ${ahora === null ? 'ahora' : 'tiene ahora'} ${hp(ahora)}. El de este carro ${antes === null ? '' : 'sigue con '}${hp(antes)}.` : `«${escapar(m.origen!.nombre)}» ya no es igual al de este carro; la potencia es la misma.`;
  return roto + caja('⟳ El guardado cambió', dice, boton('actualizar', `Actualizar${cuanto}`, true) + boton('dejar', 'Dejarlo así'), ' data-prueba="mot-cambio"');
}

export function seccionMotor(f: FuentePanel): SeccionInspector {
  return {
    // Pedido al contrato: sumar `motor` a `SECCIONES_INSPECTOR`, de primera. Sin estar en la lista también sale de primera (`ordenDeSecciones`).
    id: 'motor' as IdSeccionInspector,
    titulo: 'Motor',
    abierta: true,
    estado(q) {
      const p = motorDe(q);
      if (!p) return { tipo: 'no-va' };
      if (p.motorPropioRoto) return { tipo: 'lista', resumen: 'Roto' };
      const c = f.cifras(p.motorPropio!);
      return { tipo: 'lista', resumen: !c ? '…' : c.noEnciende ? 'No enciende' : `${entero(c.potenciaKW * HP_POR_KW)} hp` };
    },
    pintar(cuerpo, q) {
      const p = motorDe(q)!;
      const m = p.motorPropio!;
      const si = q.grafo.irrompible === true;
      cuerpo.innerHTML = `${htmlCajas(p, f)}${htmlCifrasDeMotor(m, f.cifras(m), f.delTaller(m))}
        <button type="button" class="bl-boton bl-boton--primario bl-mot-editar" data-mot="editar" data-prueba="mot-editar">Editar motor <kbd data-tecla>Mayús + T</kbd></button>
        <p class="bl-mot-nota">Aquí mandan la caja, el acople y las llantas que pongas. Las del taller de motores no cuentan.</p>
        <section class="bl-irrompible bl-mot-irr" data-irrompible="${si}"><button type="button" role="switch" class="bl-boton bl-interruptor" aria-checked="${si}" data-mot="irrompible" data-prueba="mot-irrompible"><span>Irrompible</span><span class="bl-interruptor__pista" aria-hidden="true"></span></button><p>${TEXTO_IRROMPIBLE_MOTOR[si ? 'si' : 'no']}</p></section>`;
      const tocar = (e: Event) => {
        const hace = (e.target as Element).closest<HTMLElement>('[data-mot]')?.dataset.mot;
        if (hace === 'editar') return f.editar(p);
        if (hace === 'irrompible') return f.irrompible(!si);
        if (hace === 'reparar') return f.reparar(p.uid);
        const g = hace === 'actualizar' || hace === 'dejar' ? guardadoNuevo(m, f) : null;
        if (!g) return;
        if (hace === 'actualizar') f.actualizar(p.uid, g);
        else f.dejarAsi(p.uid, huellaDeMotor(g));
      };
      cuerpo.addEventListener('click', tocar);
      return () => cuerpo.removeEventListener('click', tocar);
    },
  };
}
