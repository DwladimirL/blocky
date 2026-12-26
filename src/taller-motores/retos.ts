// Taller de motores (F21) · retos cortos: qué piden, con qué motor empiezan y cuándo están hechos. Puro: la pantalla le pasa lo que hace el motor.
import { deCarter, despiertos, esGiratoria, esOpuesto, esRotativo, esTriangulo, llevaTurbo, type ConfigMotor } from './modelo';
import { encendidos, golpesPorCiclo, seguidos } from './encendido';
import { HP_POR_KW, presionBar, type ResultadoMotor } from './calculo';
import type { Marcha } from './marcha';
import { sacudidaG } from './vibracion';
import { llevaElectrico } from './electrico';

export interface Visto {
  c: ConfigMotor;
  r: ResultadoMotor;
  m: Marcha;
}

export interface Reto {
  id: string;
  nombre: string;
  pide: string;
  pista: string;
  /** Motor de fábrica con el que empieza, y lo que se le cambia. */
  empieza: { fabrica: string; cambios?: Partial<ConfigMotor> };
  /** Segundos seguidos que tiene que cumplirse. */
  aguanta: number;
  cumple(v: Visto): boolean;
}

const anda = (v: Visto) => v.m.estado === 'encendido';
/** Cuánto sube el par al entrar la leva brava: 1,1 es 10 % más que justo antes. */
function salto({ c, r }: Visto): number {
  const en = (rpm: number) => r.curva.reduce((a, b) => (Math.abs(b.rpm - rpm) < Math.abs(a.rpm - rpm) ? b : a)).parNm;
  return en(c.levaCambioRpm + 150) / Math.max(1, en(c.levaCambioRpm - 150));
}
/** Par del motor y su ayuda eléctrica a estas vueltas. */
function juntosA({ r }: Visto, rpm: number): number {
  const i = r.curva.findIndex((p) => p.rpm >= rpm);
  return i < 0 ? 0 : (r.juntos?.parNm[i] ?? r.curva[i]!.parNm);
}
/** Una salida a fondo que llegó a 100 km/h con estas piezas y sin trampa. */
const salio = (v: Visto, s: number) => anda(v) && !v.c.irrompible && v.m.prueba !== null && v.m.prueba.a100 !== null && v.m.prueba.a100 <= s;

export const RETOS: readonly Reto[] = [
  { id: 'grito', nombre: 'Del ronquido al grito', pide: 'Haz que un V8 deje de roncar y chille: pásalo de 6000 rpm.', pista: 'Está en Bloque: el cigüeñal decide en qué orden salen los golpes. Compáralo con el botón A/B.', empieza: { fabrica: 'v8-cruzado' }, aguanta: 0, cumple: (v) => anda(v) && v.c.disposicion === 'v' && v.c.cilindros === 8 && v.c.ciguenal === 'normal' && v.m.rpm > 6000 },
  { id: 'gigante', nombre: 'Un solo pistón gigante', pide: 'Enciende un motor de un cilindro con un pistón de 180 mm o más.', pista: 'Si no enciende, mira los avisos. Oye qué lento golpea.', empieza: { fabrica: 'uno' }, aguanta: 2, cumple: (v) => anda(v) && v.c.cilindros === 1 && v.c.diametroMm >= 180 },
  { id: 'cojo', nombre: 'El ralentí más cojo', pide: 'Ponle levas tan bravas que tiemble parado.', pista: 'En Levas: más duración y menos separación. Quédate en ralentí y escucha cómo falla.', empieza: { fabrica: 'v8-cruzado' }, aguanta: 3, cumple: (v) => anda(v) && v.r.temblor >= 0.7 && v.m.rpm < v.r.rpmRalenti * 1.6 && v.m.gas === 0 },
  { id: 'suave', nombre: 'Suave como seda', pide: 'Con 6 cilindros o menos, baja el desbalance a 0,1 g o menos y enciéndelo.', pista: 'Prueba formas distintas: hay varias en las que cada pistón tiene quien lo compense.', empieza: { fabrica: 'l4-turbo' }, aguanta: 1, cumple: (v) => anda(v) && !esRotativo(v.c) && v.c.cilindros <= 6 && v.c.rpmCorte >= 5000 && sacudidaG(v.c, v.r.masaKg, v.c.rpmCorte) <= 0.1 },
  { id: 'sin-pistones', nombre: 'Sin un solo pistón', pide: 'Arma un motor sin pistones y pásalo de 9000 rpm sin que se rompa.', pista: 'Está en Bloque, en «Forma». Escúchalo primero en ralentí.', empieza: { fabrica: 'l4-turbo' }, aguanta: 0.2, cumple: (v) => anda(v) && !v.c.irrompible && esRotativo(v.c) && v.m.rpm > 9000 && v.m.dano < 0.05 },
  { id: 'patada', nombre: 'La patada', pide: 'Saca 50 hp o más de un dos tiempos de 250 cm³, sin turbo ni compresor, y llévalo a su banda.', pista: 'El largo del escape y los puertos deciden dónde pega. Más compresión también ayuda.', empieza: { fabrica: 'dos-tiempos' }, aguanta: 0.2, cumple: (v) => anda(v) && deCarter(v.c) && v.c.aspiracion === 'natural' && v.r.cilindradaCm3 <= 260 && v.r.potenciaKW * HP_POR_KW >= 50 && v.m.rpm > v.r.rpmPotencia * 0.92 },
  { id: 'domar', nombre: 'Doma al H16', pide: 'Este motor se sacude como loco. Bájale el desbalance a 1 g o menos sin bajarle el corte, y pásalo de 9000 rpm.', pista: 'Está en «Encendido». Cada pistón necesita que el de enfrente suba a la vez que él: que explote justo una vuelta después.', empieza: { fabrica: 'h16' }, aguanta: 0.3, cumple: (v) => anda(v) && !v.c.irrompible && v.c.disposicion === 'h' && v.c.cilindros === 16 && v.c.rpmCorte >= 10500 && sacudidaG(v.c, v.r.masaKg, v.c.rpmCorte) <= 1 && v.m.rpm > 9000 },
  { id: 'x-pareja', nombre: 'La X que cojea', pide: 'Este motor en X enciende disparejo. Emparéjalo sin corregir el cigüeñal, con sus doce cilindros, y pásalo de 6000 rpm.', pista: 'En «Bloque»: ¿cuánto tienen que abrirse los bancos para que los doce golpes queden cada 60°?', empieza: { fabrica: 'v8-plano', cambios: { disposicion: 'x', cilindros: 12, anguloV: 90 } }, aguanta: 0.3, cumple: (v) => anda(v) && v.c.disposicion === 'x' && v.c.cilindros === 12 && !v.c.munonesPartidos && v.c.ciguenal === 'normal' && v.r.parejo && v.m.rpm > 6000 },
  { id: 'sin-culata', nombre: 'Mil caballos sin culata', pide: 'Con pistones opuestos, saca 1000 hp o más y tenlo a fondo sin que se rompa.', pista: 'Ese soplador solo barre. ¿Y si de verdad apretara el aire? Mira cuánto aguantan las piezas.', empieza: { fabrica: 'opuestos' }, aguanta: 1.5, cumple: (v) => anda(v) && !v.c.irrompible && esOpuesto(v.c) && v.r.potenciaKW * HP_POR_KW >= 1000 && v.m.gas > 0.9 && v.m.rpm > v.r.rpmPotencia * 0.9 && v.m.dano < 0.05 },
  { id: 'a-compas', nombre: 'Un triángulo a compás', pide: 'Este triángulo de doce cilindros explota a tandas. Empareja sus golpes y pásalo de 7000 rpm.', pista: 'Cada fila va 40° detrás de la otra. ¿Con cuántos cilindros quedan llenos los huecos? Está en «Bloque».', empieza: { fabrica: 'triangulo-chico', cambios: { cilindros: 12 } }, aguanta: 0.2, cumple: (v) => anda(v) && !v.c.irrompible && esTriangulo(v.c) && v.r.parejo && v.m.rpm > 7000 && v.m.dano < 0.05 },
  { id: 'mil-golpes', nombre: 'Mil golpes por segundo', pide: 'Con nueve cilindros o menos, haz que explote mil veces por segundo sin romperse.', pista: 'Uno de cuatro tiempos explota una vez cada dos vueltas. ¿Cuáles lo hacen en cada una?', empieza: { fabrica: 'l4-turbo' }, aguanta: 0.2, cumple: (v) => anda(v) && !v.c.irrompible && v.c.cilindros <= 9 && !v.c.duermen.length && (golpesPorCiclo(v.c) * v.m.rpm) / 120 >= 1000 && v.m.dano < 0.05 },
  { id: 'giratoria', nombre: 'Que no salgan volando', pide: 'Con la estrella dando vueltas entera, saca 250 hp o más y tenla a fondo sin que se le suelten los cilindros.', pista: 'Batir el aire se come la fuerza, y mucho más si es grande. Más ancha y menos larga: gira más antes de soltarse. Y ayuda que aguante más compresión.', empieza: { fabrica: 'giratoria' }, aguanta: 2, cumple: (v) => anda(v) && !v.c.irrompible && esGiratoria(v.c) && v.c.nitrosoHp === 0 && v.r.potenciaKW * HP_POR_KW >= 250 && v.m.gasReal === 1 && v.m.rpm > v.r.rpmPotencia * 0.9 && v.m.dano < 0.05 },
  { id: 'despierta', nombre: 'Que despierte de golpe', pide: 'Ponle leva doble a este motor y haz que, al entrar la brava, la fuerza suba 10 % de un salto.', pista: 'Una brava de verdad y que entre más tarde. En la curva, el escalón se ve.', empieza: { fabrica: 'leva-doble', cambios: { levaDoble: false, levaAltaGrados: 262, levaAltaMm: 9, levaCambioRpm: 4000 } }, aguanta: 0.1, cumple: (v) => anda(v) && v.c.levaDoble && v.m.rpm > v.c.levaCambioRpm + 200 && salto(v) >= 1.1 },
  { id: 'sin-espera', nombre: 'Sin esperar al turbo', pide: 'Con cuatro cilindros y turbo, saca 400 hp y que a 2000 rpm ya sople 1 bar.', pista: 'Un turbo chico despierta pronto y se ahoga arriba; uno grande, al revés. ¿Y si algo empuja mientras tanto?', empieza: { fabrica: 'l4-turbo' }, aguanta: 0.2, cumple: (v) => anda(v) && v.c.cilindros <= 4 && llevaTurbo(v.c) && v.r.potenciaKW * HP_POR_KW >= 400 && presionBar(v.c, 2000) >= 1 && v.m.rpm > 2000 },
  { id: 'antilag', nombre: 'El turbo que no duerme', pide: 'Suelta el gas y que pase un segundo y medio sin que la presión baje de la mitad.', pista: 'Está en «Aire». Súbelo de vueltas antes de soltar, y no lo dejes así mucho rato.', empieza: { fabrica: 'l4-turbo' }, aguanta: 1.5, cumple: (v) => anda(v) && !v.c.irrompible && llevaTurbo(v.c) && v.m.gas === 0 && v.m.bar >= 0.5 * v.c.presionBar },
  { id: 'bache', nombre: 'Tapa el bache', pide: 'Este turbo enorme despierta tarde. Sin achicarlo ni ponerle compresor, que a 2000 rpm ya haya 450 N·m, con una batería de 1 kWh o menos.', pista: 'Está en «Eléctrico». ¿Quién da toda su fuerza desde cero vueltas?', empieza: { fabrica: 'l4-turbo', cambios: { turboTamano: 90 } }, aguanta: 0.3, cumple: (v) => anda(v) && v.c.aspiracion === 'turbo' && v.c.cilindros === 4 && v.c.turboTamano >= 90 && v.c.bateriaKwh <= 1.001 && juntosA(v, 2000) >= 450 },
  { id: 'cobra', nombre: 'Frenar también paga', pide: 'Recupera 700 Wh de una sola vez, sin detenerte.', pista: 'Ve rápido y suelta el gas. Lo que frena el pedal se va en calor: ¿puede frenar todo el eléctrico?', empieza: { fabrica: 'cuatro-electrico' }, aguanta: 0, cumple: (v) => anda(v) && llevaElectrico(v.c) && v.m.recuperadoWh >= 700 },
  { id: 'cordero', nombre: 'Lobo con piel de cordero', pide: 'Con un motor de gasolina de 500 cm³ o menos y un carro de 1000 kg o más, haz de 0 a 100 km/h en menos de 3 s.', pista: 'El de gasolina casi no cuenta. Entre el eléctrico y el suelo, ¿quién se queda corto?', empieza: { fabrica: 'uno', cambios: { masaCarroKg: 1000, agarre: 1.4 } }, aguanta: 0, cumple: (v) => v.r.cilindradaCm3 <= 500 && v.c.masaCarroKg >= 1000 && salio(v, 2.999) },
  { id: 'sin-flotar', nombre: 'Que no floten', pide: 'Con resortes de calle, llega a 10 000 rpm sin que las válvulas floten.', pista: 'En «Válvulas» se ve desde dónde flotan. Mientras menos pese cada una y menos se abra, más arriba. Con menos carrera sube con más ganas, y las bielas también tienen que aguantar.', empieza: { fabrica: 'v8-cruzado', cambios: { resortes: 'simples' } }, aguanta: 0.5, cumple: (v) => anda(v) && v.c.resortes === 'simples' && v.c.mando !== 'sueltas' && !v.c.irrompible && v.m.rpm >= 10000 && v.m.rpm < v.m.flotan },
  { id: 'mesa', nombre: 'Plano como una mesa', pide: 'Sin turbo, compresor ni motor eléctrico: 450 hp, y que a 1500 rpm ya dé el 90 % de su mejor par.', pista: 'Una leva fija respira bien en unas vueltas y regular en las demás. Busca una que se mueva, o ninguna.', empieza: { fabrica: 'v8-cruzado' }, aguanta: 0.5, cumple: (v) => anda(v) && v.c.aspiracion === 'natural' && !llevaElectrico(v.c) && v.r.potenciaKW * HP_POR_KW >= 450 && juntosA(v, 1500) >= 0.9 * v.r.parMaxNm },
  { id: 'abuelo', nombre: 'A la antigua', pide: 'Un V8 con varillas y dos válvulas por cilindro, sin turbo ni compresor: 700 hp.', pista: 'La fuerza está en las vueltas: levas largas, resortes que no dejen flotar, válvulas de titanio y piezas que lo aguanten.', empieza: { fabrica: 'dormilon', cambios: { mando: 'varillas', descansa: false } }, aguanta: 0.5, cumple: (v) => anda(v) && v.c.disposicion === 'v' && v.c.cilindros === 8 && v.c.mando === 'varillas' && v.c.valvulas === 2 && v.c.aspiracion === 'natural' && !llevaElectrico(v.c) && v.r.potenciaKW * HP_POR_KW >= 700 },
  { id: 'rafagas', nombre: 'A ráfagas', pide: 'Con dos lados y seis cilindros o más, haz que uno dispare todos sus golpes seguidos antes de que empiece el otro.', pista: 'Está en «Encendido»: toca dos cilindros para cambiarlos de lugar. Los de un lado van arriba y los del otro, abajo.', empieza: { fabrica: 'v8-cruzado' }, aguanta: 2, cumple: (v) => anda(v) && v.c.cilindros >= 6 && despiertos(v.c) === v.c.cilindros && new Set(encendidos(v.c).map((e) => e.bancada)).size === 2 && seguidos(encendidos(v.c)) >= v.c.cilindros / 2 },
  { id: 'cinco-de-ocho', nombre: 'Cojo pero rápido', pide: 'Con tres cilindros desconectados o más, haz de 0 a 100 km/h en menos de 4,5 s.', pista: 'Los que quedan tienen que trabajar por todos. Al irse tres, ¿cuáles dejan los golpes mejor repartidos?', empieza: { fabrica: 'v8-cruzado', cambios: { duermen: [2, 5, 7] } }, aguanta: 0, cumple: (v) => v.c.duermen.length >= 3 && salio(v, 4.499) },
  { id: 'ahorro', nombre: 'Fuerte y tacaño', pide: 'Saca 500 hp o más y que en carretera gaste 6 L/100 km o menos. Enciéndelo.', pista: 'El gasto sale en «Encendido». Ayudan los cilindros que descansan, el peso y la última marcha.', empieza: { fabrica: 'v8-cruzado' }, aguanta: 1, cumple: (v) => anda(v) && v.r.potenciaKW * HP_POR_KW >= 500 && v.r.carretera !== null && v.r.carretera.litros <= 6.04 },
  { id: 'cascabel', nombre: 'Cúrale el cascabeleo', pide: 'Este motor cascabelea. Quítaselo sin bajar de 14:1 de compresión y llévalo a 5000 rpm.', pista: 'El problema no es la compresión: es lo que le das de beber.', empieza: { fabrica: 'v8-cruzado', cambios: { compresion: 14, combustible: 'regular' } }, aguanta: 0.5, cumple: (v) => anda(v) && v.c.compresion >= 14 && v.c.aspiracion === 'natural' && v.c.combustible !== 'diesel' && v.r.detona <= 0.3 && v.m.rpm > 5000 },
  { id: 'quincemil', nombre: 'Quince mil vueltas', pide: 'Pasa de 15 000 rpm sin que se rompa.', pista: 'Carrera corta y las mejores piezas: a esas vueltas manda la velocidad del pistón.', empieza: { fabrica: 'v8-plano' }, aguanta: 0.15, cumple: (v) => anda(v) && !v.c.irrompible && v.m.rpm > 15000 && v.m.dano < 0.05 },
  { id: 'mil', nombre: 'Mil caballos enteros', pide: 'Pasa de 1000 hp y haz una salida a fondo sin que se rompa.', pista: 'Aire a presión, combustible que lo aguante, piezas fuertes y una transmisión a la medida. La salida, con la tecla T.', empieza: { fabrica: 'v8-cruzado' }, aguanta: 0, cumple: (v) => v.r.potenciaKW * HP_POR_KW >= 1000 && salio(v, 60) },
  { id: 'tres', nombre: 'A 100 en menos de 3 segundos', pide: 'Haz una salida a fondo de 0 a 100 km/h en menos de 3 s.', pista: 'Si patina, no es fuerza lo que falta. Mira la pestaña Caja.', empieza: { fabrica: 'v8-cruzado' }, aguanta: 0, cumple: (v) => salio(v, 2.999) },
  { id: 'velocidad', nombre: 'Trescientos cincuenta por hora', pide: 'Llega a 350 km/h.', pista: 'El aire frena cada vez más: hace falta fuerza arriba y una última marcha larga.', empieza: { fabrica: 'v8-cruzado' }, aguanta: 0, cumple: (v) => anda(v) && v.m.velMs * 3.6 >= 350 },
  { id: 'veinticuatro', nombre: 'Veinticuatro a la vez', pide: 'Arma un motor de 24 cilindros y pásalo de 9000 rpm sin que se rompa.', pista: 'En V, en X y en H caben tantos. Con pistones chicos y carrera corta gira más.', empieza: { fabrica: 'v8-plano' }, aguanta: 0.2, cumple: (v) => anda(v) && !v.c.irrompible && v.c.cilindros === 24 && v.m.rpm > 9000 && v.m.dano < 0.05 },
  { id: 'botella', nombre: 'Vacía la botella', pide: 'Ponle 300 hp o más de óxido nitroso y gasta toda la botella sin romper el motor.', pista: 'A fondo y apretando su botón (N). Piezas fuertes y combustible de carrera ayudan.', empieza: { fabrica: 'v8-cruzado' }, aguanta: 0, cumple: (v) => anda(v) && !v.c.irrompible && v.c.nitrosoHp >= 300 && v.m.trenRoto === null && v.m.botella <= 0 },
  { id: 'revienta', nombre: '¡Que vuele!', pide: 'Rompe uno a propósito.', pista: 'Súbele el corte a un motor de serie, o métele mucha presión, y no sueltes el gas.', empieza: { fabrica: 'v8-cruzado' }, aguanta: 0, cumple: (v) => v.m.estado === 'roto' },
  { id: 'cardan', nombre: 'Un cardán que latiguee', pide: 'Rompe el cardán por girar demasiado rápido, no por fuerza.', pista: 'Largo y delgado, y una última marcha larga. Está en la pestaña «A las ruedas».', empieza: { fabrica: 'v8-cruzado' }, aguanta: 0, cumple: (v) => v.m.trenRoto === 'latigo' },
];

/** Lleva la cuenta del reto elegido. */
export class Juez {
  private reto: Reto | null = null;
  private lleva = 0;
  elegir(r: Reto | null): void {
    this.reto = r;
    this.lleva = 0;
  }
  get elegido(): Reto | null {
    return this.reto;
  }
  /** Devuelve el reto una sola vez, cuando se cumple. */
  mirar(dt: number, v: Visto): Reto | null {
    const r = this.reto;
    if (!r) return null;
    this.lleva = r.cumple(v) ? this.lleva + dt : 0;
    if (this.lleva <= r.aguanta) return null;
    this.elegir(null);
    return r;
  }
}
