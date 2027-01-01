// Taller de motores (F21) · qué controles hay en cada pestaña y qué dice cada uno. Solo datos: `pantalla.ts` los dibuja todos igual. Cada nota dice qué sube y qué baja.
import { HP_POR_KW, SELLO_POR_PISTON, fmt } from './calculo';
import { bateriaKg, duraS, llevaElectrico, rpmBase } from './electrico';
import { rpmSuelta } from './giratoria';
import { MATERIALES_CARDAN } from './transmision';
import { MANDOS, MATERIALES_VALVULA, RESORTES, VARIABLES, rpmFlota, sinLevas, valvulaG, valvulaMm } from './valvulas';
import { COMBUSTIBLES, COMPRESORES, INTERNOS, MATERIALES, TOMAS, admiteAntilag, admiteCruzado, admiteDescanso, admiteDosTiempos, cilindrosPosibles, deCarter, esDosTiempos, esGiratoria, esOpuesto, esRotativo, esTriangulo, llevaCompresor, llevaTurbo, llevaValvulas, type ClaveNumero, type ConfigMotor } from './modelo';

/** Un texto fijo, o el que toca según el motor: en un rotativo no hay pistones que nombrar. */
export type Texto = string | ((c: ConfigMotor) => string);
export const texto = (t: Texto, c: ConfigMotor): string => (typeof t === 'string' ? t : t(c));

export interface CampoNumero {
  tipo: 'numero';
  clave: ClaveNumero;
  nombre: Texto;
  unidad: string;
  decimales: number;
  nota: Texto;
  si?: (c: ConfigMotor) => boolean;
}
export interface CampoOpcion {
  tipo: 'opcion';
  clave: keyof ConfigMotor;
  nombre: Texto;
  opciones: (c: ConfigMotor) => { valor: string | number; texto: string }[];
  nota: (c: ConfigMotor) => string;
  si?: (c: ConfigMotor) => boolean;
}
export interface CampoSiNo {
  tipo: 'sino';
  clave: 'munonesPartidos' | 'intercooler' | 'tubosParejos' | 'irrompible' | 'convertidorBloqueo' | 'llamas' | 'limitador' | 'levaDoble' | 'antilag' | 'salidaLanzada' | 'descansa' | 'giraEntera';
  nombre: string;
  nota: Texto;
  si?: (c: ConfigMotor) => boolean;
}
export type Campo = CampoNumero | CampoOpcion | CampoSiNo;

const num = (clave: ClaveNumero, nombre: Texto, unidad: string, decimales: number, nota: Texto, si?: CampoNumero['si']): CampoNumero => ({ tipo: 'numero', clave, nombre, unidad, decimales, nota, si });
/** Una estrella giratoria no lleva escape: sus cilindros dan vueltas. */
const conTubos = (c: ConfigMotor) => !esGiratoria(c);
const conSoplo = (c: ConfigMotor) => c.aspiracion !== 'natural';
const enDosBancadas = (c: ConfigMotor) => c.disposicion === 'v' || c.disposicion === 'w';
const conAngulo = (c: ConfigMotor) => enDosBancadas(c) || c.disposicion === 'x';
const conLevas = (c: ConfigMotor) => llevaValvulas(c) && !sinLevas(c);
const conLevaDoble = (c: ConfigMotor) => conLevas(c) && c.levaDoble;

export type IdFicha = 'motores' | 'modificar' | 'retos' | 'bloque' | 'encendido' | 'levas' | 'valvulas' | 'combustible' | 'aire' | 'electrico' | 'escape' | 'caja' | 'ruedas' | 'sonido';

/** `vacia`: lo que se lee si a este motor no le toca ningún control de la pestaña. */
export const FICHAS: { id: IdFicha; nombre: string; campos: Campo[]; vacia?: Texto }[] = [
  { id: 'motores', nombre: 'Motores', campos: [] },
  { id: 'modificar', nombre: 'Modificar', campos: [] },
  { id: 'retos', nombre: 'Retos', campos: [] },
  {
    id: 'bloque',
    nombre: 'Bloque',
    campos: [
      {
        tipo: 'opcion',
        clave: 'disposicion',
        nombre: 'Forma',
        opciones: () => [
          { valor: 'linea', texto: 'En línea' },
          { valor: 'v', texto: 'En V' },
          { valor: 'w', texto: 'En W' },
          { valor: 'x', texto: 'En X' },
          { valor: 'h', texto: 'En H' },
          { valor: 'boxer', texto: 'Bóxer' },
          { valor: 'radial', texto: 'Estrella' },
          { valor: 'opuestos', texto: 'Opuestos' },
          { valor: 'triangulo', texto: 'En triángulo' },
          { valor: 'rotativo', texto: 'Rotativo' },
        ],
        nota: (c) =>
          ({
            linea: 'Todos en fila, un solo tubo de escape.',
            v: 'Dos bancadas inclinadas, cada una con su tubo.',
            w: 'Dos V muy angostas en el mismo cigüeñal: muchos cilindros en poco largo.',
            x: 'Cuatro bancos alrededor de un solo cigüeñal: cuatro bielas en cada muñón.',
            h: 'Dos bóxer, uno sobre otro. Cada uno con su cigüeñal; unos engranes los juntan y se oyen.',
            boxer: 'Acostados, frente a frente: bajo y ancho.',
            radial: 'En círculo, como un avión viejo. Con 14 y 18, dos estrellas.',
            opuestos: 'Dos pistones en cada cilindro, uno contra otro, y la explosión en medio. Sin culata ni válvulas, y explota en cada vuelta.',
            triangulo: 'Tres filas de pistones opuestos y un cigüeñal en cada esquina. El de abajo gira al revés: si no, no cerraría. Con 9 y 18 los golpes salen parejos; con los demás, a tandas.',
            rotativo: 'Sin pistones: un rotor de tres puntas gira en una carcasa con forma de ocho. Casi no vibra y sube muchísimo de vueltas.',
          })[c.disposicion],
      },
      {
        tipo: 'opcion',
        clave: 'ciclo',
        nombre: 'Tiempos',
        opciones: () => [
          { valor: 'cuatro', texto: 'Cuatro' },
          { valor: 'dos', texto: 'Dos' },
        ],
        nota: (c) => (c.ciclo === 'dos' ? 'Cada cilindro explota en cada vuelta: el doble de golpes. Sin válvulas, quema aceite y solo empuja de verdad en su banda.' : 'Cada cilindro explota una vez cada dos vueltas: traga, aprieta, explota y saca.'),
        si: (c) => admiteDosTiempos(c.disposicion),
      },
      {
        tipo: 'opcion',
        clave: 'cilindros',
        nombre: (c) => (esRotativo(c) ? 'Rotores' : 'Cilindros'),
        opciones: (c) => cilindrosPosibles(c.disposicion, c.ciclo).map((n) => ({ valor: n, texto: String(n) })),
        nota: (c) => (esRotativo(c) ? 'Más rotores: más cilindrada y un aullido más seguido.' : 'Más cilindros: más cilindrada y un sonido más seguido.'),
      },
      {
        tipo: 'sino',
        clave: 'giraEntera',
        nombre: 'Que gire el motor entero',
        nota: (c) => (c.giraEntera ? `El cigüeñal va atornillado y todo lo demás da vueltas: se enfría solo y él mismo es el volante. No tiene acelerador, se le quita y se le pone la chispa. Los cilindros se sueltan a las ${fmt(rpmSuelta(c))} rpm: baja con el tamaño y sube con mejores piezas.` : 'Como los primeros aviones: el cigüeñal quieto y los cilindros dando vueltas. Pide pocas vueltas y no admite turbo ni compresor.'),
        si: (c) => c.disposicion === 'radial',
      },
      num('anguloV', (c) => (c.disposicion === 'w' ? 'Inclinación entre las dos V' : c.disposicion === 'x' ? 'Inclinación entre los bancos de arriba' : 'Inclinación de la V'), '°', 0, (c) => (c.disposicion === 'x' ? `La pareja es ${c.cilindros === 12 ? '60° o 120°' : '90°'}: con otra, los golpes salen disparejos y suena cojo. Pruébalo.` : 'Si no es la ideal, los golpes salen disparejos y suena cojo. Pruébalo.'), conAngulo),
      {
        tipo: 'sino',
        clave: 'munonesPartidos',
        nombre: 'Corregir el cigüeñal al ángulo',
        nota: 'Con él, el encendido queda parejo con cualquier ángulo.',
        si: conAngulo,
      },
      num('adelantoGrados', 'Adelanto del pistón del escape', '°', 0, 'El de abajo va un poco antes que el de arriba. Unos 12°: cierra el escape a tiempo y entra más aire. 0°: los dos a la par, sin temblor pero con menos fuerza. Muy adelantado: tiembla y flojea.', (c) => esOpuesto(c) && !esTriangulo(c)),
      {
        tipo: 'opcion',
        clave: 'ciguenal',
        nombre: (c) => (c.disposicion === 'h' ? 'Los dos cigüeñales' : 'Cigüeñal'),
        opciones: (c) => [
          { valor: 'normal', texto: c.disposicion === 'h' ? 'Turnados' : c.disposicion === 'v' && c.cilindros === 8 ? 'Plano' : 'Normal' },
          ...(admiteCruzado(c) ? [{ valor: 'cruzado', texto: c.disposicion === 'h' ? 'A la par' : 'Cruzado' }] : []),
          { valor: 'juntos', texto: 'Todos juntos' },
        ],
        nota: (c) => ({ normal: 'Golpes parejos: suena agudo y limpio.', cruzado: c.disposicion === 'h' ? 'Explotan de dos en dos: la mitad de golpes y el doble de fuertes. Suena a la mitad de cilindros.' : 'Golpes disparejos en cada tubo: el borboteo ronco.', juntos: 'Todos explotan casi a la vez. Una locura.' })[c.ciguenal],
        si: (c) => !esRotativo(c) && !esTriangulo(c),
      },
      num('diametroMm', (c) => (esRotativo(c) ? 'Tamaño del rotor' : 'Diámetro del pistón'), 'mm', 1, (c) => (esRotativo(c) ? 'Más grande: más cilindrada y más fuerza, pero sus puntas rozan más rápido y los sellos aguantan menos vueltas.' : esOpuesto(c) ? 'Más ancho: más cilindrada (cuentan los dos pistones), más fuerza y más gasto.' : 'Más ancho: más cilindrada, más fuerza y más gasto.')),
      num('carreraMm', (c) => (esRotativo(c) ? 'Ancho del rotor' : 'Carrera del pistón'), 'mm', 1, (c) => (esRotativo(c) ? 'Más ancho: más cilindrada sin perder vueltas.' : esOpuesto(c) ? 'Lo que recorre cada uno de los dos. Más larga: más fuerza abajo, pero aguanta menos vueltas.' : 'Más larga: más fuerza abajo, pero aguanta menos vueltas.')),
      num('compresion', 'Compresión', ':1', 1, 'Más alta: más fuerza, hasta que el combustible cascabelea.'),
      {
        tipo: 'opcion',
        clave: 'internos',
        nombre: (c) => (esRotativo(c) ? 'Rotores y sellos' : 'Pistones y bielas'),
        opciones: () => (Object.keys(INTERNOS) as (keyof typeof INTERNOS)[]).map((k) => ({ valor: k, texto: INTERNOS[k].nombre })),
        nota: (c) => `${INTERNOS[c.internos].nota} Aguantan ${esRotativo(c) ? `${Math.round(INTERNOS[c.internos].pistonMs * SELLO_POR_PISTON)} m/s en las puntas del rotor` : `${INTERNOS[c.internos].pistonMs} m/s de pistón`} y ${INTERNOS[c.internos].empujeBar} bar de empuje.`,
      },
      {
        tipo: 'opcion',
        clave: 'material',
        nombre: 'Material del bloque',
        opciones: () => (Object.keys(MATERIALES) as (keyof typeof MATERIALES)[]).map((k) => ({ valor: k, texto: MATERIALES[k].nombre })),
        nota: (c) => MATERIALES[c.material].nota,
      },
      num('rpmCorte', 'Corte de vueltas', 'rpm', 0, (c) => (llevaValvulas(c) ? 'Dónde termina el rojo. Muy alto rompe las bielas o hace flotar las válvulas.' : `Dónde termina el rojo. Aquí no hay válvulas que floten: pasado ese punto ${esRotativo(c) ? 'se gastan los sellos del rotor' : 'se rompe la biela'}.`)),
      { tipo: 'sino', clave: 'limitador', nombre: 'Limitador de vueltas', nota: 'La computadora quita la chispa en el corte. Sin él, el motor pasa del rojo hasta que las válvulas flotan o algo se rompe.' },
      num('volanteKg', 'Volante', 'kg', 1, 'Ligero: sube y baja de vueltas al instante. Pesado: suave.', (c) => !esGiratoria(c)),
      { tipo: 'sino', clave: 'irrompible', nombre: 'Irrompible', nota: 'Para probar locuras sin que vuele en pedazos.' },
    ],
  },
  {
    id: 'encendido',
    nombre: 'Encendido',
    campos: [{ tipo: 'sino', clave: 'descansa', nombre: 'La mitad descansa con poco gas', nota: 'Uno sí y uno no cierran sus válvulas cuando vas suave; los demás trabajan el doble y el motor gasta menos. Al pisarlo despiertan todos. Óyelo: súbelo de vueltas, suelta el gas y a media bajada cambia de nota.', si: admiteDescanso }],
  },
  {
    id: 'levas',
    nombre: 'Levas',
    campos: [
      {
        tipo: 'opcion',
        clave: 'mando',
        nombre: 'Dónde van las levas',
        opciones: () => (Object.keys(MANDOS) as (keyof typeof MANDOS)[]).map((k) => ({ valor: k, texto: MANDOS[k].nombre })),
        nota: (c) => MANDOS[c.mando].nota,
        si: llevaValvulas,
      },
      num(
        'levaDuracionGrados',
        (c) => (llevaValvulas(c) ? 'Duración' : 'Apertura de los puertos'),
        '°',
        0,
        (c) => (llevaValvulas(c) ? 'Más larga: fuerza arriba y ralentí tembloroso. Corta: fuerza abajo.' : esRotativo(c) ? 'Este motor no lleva levas: respira por ventanas en la carcasa. Más grandes: aúlla arriba y en ralentí hace brap, brap.' : esOpuesto(c) ? 'Este motor no lleva levas: el pistón de abajo destapa el escape y el de arriba, la entrada. Más altas: la fuerza sube de vueltas.' : 'Este motor no lleva levas: respira por ventanas que destapa el pistón. Más altas: la banda sube y pega más, pero abajo no hay nada.'),
        (c) => !sinLevas(c),
      ),
      num('levaAlzadaMm', 'Alzada', 'mm', 1, 'Cuánto abren las válvulas. Más: respira mejor a muchas vueltas, pero el resorte tiene que cerrarlas más rápido y flotan antes.', conLevas),
      num('levaSeparacionGrados', 'Separación', '°', 0, 'Más cerrada: admisión y escape se cruzan más, y borbotea en ralentí.', (c) => !esDosTiempos(c) && !sinLevas(c)),
      {
        tipo: 'opcion',
        clave: 'levaVariable',
        nombre: 'Levas variables',
        opciones: () => (Object.keys(VARIABLES) as (keyof typeof VARIABLES)[]).map((k) => ({ valor: k, texto: VARIABLES[k].nombre })),
        nota: (c) => VARIABLES[c.levaVariable].nota,
        si: conLevas,
      },
      { tipo: 'sino', clave: 'levaDoble', nombre: 'Leva doble', nota: 'Dos perfiles en el mismo árbol: uno manso para abajo y uno bravo para arriba. Al pasar las vueltas de cambio entra el bravo, y se oye.', si: conLevas },
      num('levaCambioRpm', 'Entra la leva brava', 'rpm', 0, 'Muy pronto se ahoga y pierde fuerza; muy tarde casi no la usas. El punto justo es donde se cruzan las dos curvas.', conLevaDoble),
      num('levaAltaGrados', 'Duración de la brava', '°', 0, 'Más larga: más fuerza al final y más salto al entrar.', conLevaDoble),
      num('levaAltaMm', 'Alzada de la brava', 'mm', 1, 'Cuánto abre las válvulas la leva brava. Más: respira mejor arriba.', conLevaDoble),
    ],
  },
  {
    id: 'valvulas',
    nombre: 'Válvulas',
    vacia: (c) => `Este motor no lleva válvulas: respira por ventanas que ${esRotativo(c) ? 'tapa y destapa el rotor' : 'destapa el pistón al bajar'}. Su tamaño está en la pestaña «Levas».`,
    campos: [
      {
        tipo: 'opcion',
        clave: 'valvulas',
        nombre: 'Válvulas por cilindro',
        opciones: () => [2, 3, 4, 5].map((n) => ({ valor: n, texto: String(n) })),
        nota: () => 'Más y más chicas: respira mejor a muchas vueltas y cada una pesa menos, así que flotan más arriba.',
        si: llevaValvulas,
      },
      num('valvulaPct', 'Tamaño', '%', 0, (c) => `Ahora, ${fmt(valvulaMm(c).admision)} mm las de admisión y ${fmt(valvulaMm(c).escape)} mm las de escape. Más grandes: más aire arriba y menos fuerza abajo; pesan más y flotan antes.`, llevaValvulas),
      {
        tipo: 'opcion',
        clave: 'valvulaMaterial',
        nombre: 'De qué son',
        opciones: () => (Object.keys(MATERIALES_VALVULA) as (keyof typeof MATERIALES_VALVULA)[]).map((k) => ({ valor: k, texto: MATERIALES_VALVULA[k].nombre })),
        nota: (c) => `${MATERIALES_VALVULA[c.valvulaMaterial].nota} Cada una de admisión pesa ${fmt(valvulaG(c))} g.`,
        si: llevaValvulas,
      },
      {
        tipo: 'opcion',
        clave: 'resortes',
        nombre: 'Qué las cierra',
        opciones: () => (Object.keys(RESORTES) as (keyof typeof RESORTES)[]).map((k) => ({ valor: k, texto: RESORTES[k].nombre })),
        nota: (c) => `${RESORTES[c.resortes].nota}${c.resortes === 'sin' ? '' : ` Flotan desde ${fmt(Math.round(rpmFlota(c) / 50) * 50)} rpm.`}`,
        si: conLevas,
      },
    ],
  },
  {
    id: 'combustible',
    nombre: 'Gasolina',
    campos: [
      {
        tipo: 'opcion',
        clave: 'combustible',
        nombre: 'Combustible',
        // Un diésel enciende apretando el aire: en un rotativo o uno que respira por el cárter no se puede.
        opciones: (c) => (Object.keys(COMBUSTIBLES) as (keyof typeof COMBUSTIBLES)[]).filter((k) => k !== 'diesel' || llevaValvulas(c) || esOpuesto(c)).map((k) => ({ valor: k, texto: COMBUSTIBLES[k].nombre })),
        nota: (c) => COMBUSTIBLES[c.combustible].nota,
      },
      num('mezcla', 'Mezcla (λ)', 'λ', 2, 'Menos de 1: más gasolina, más frío. Más de 1: pobre, gasta menos y detona antes.'),
    ],
  },
  {
    id: 'aire',
    nombre: 'Aire',
    campos: [
      {
        tipo: 'opcion',
        clave: 'toma',
        nombre: 'Toma de aire',
        opciones: () => (Object.keys(TOMAS) as (keyof typeof TOMAS)[]).map((k) => ({ valor: k, texto: TOMAS[k].nombre })),
        nota: (c) => (esGiratoria(c) && c.toma === 'trompetas' ? 'Una sola boca en la punta del cigüeñal, que es hueco: por ahí traga todo el motor.' : TOMAS[c.toma].nota),
      },
      {
        tipo: 'opcion',
        clave: 'aspiracion',
        nombre: 'Cómo respira',
        opciones: () => [
          { valor: 'natural', texto: 'Natural' },
          { valor: 'turbo', texto: 'Turbo' },
          { valor: 'compresor', texto: 'Compresor' },
          { valor: 'doble', texto: 'Los dos' },
        ],
        nota: (c) => ({ natural: esOpuesto(c) ? 'Lleva un soplador que barre el cilindro de punta a punta, casi sin presión: sin él no respira.' : 'Traga el aire solo: responde al instante.', turbo: 'El escape mueve una turbina que mete aire a presión. Silba y tarda en cargar.', compresor: 'Lo mueve el motor con una correa: empuja desde abajo y aúlla.', doble: 'El compresor empuja abajo mientras el turbo despierta; cuando el turbo ya sopla más, el compresor se suelta.' })[c.aspiracion],
        si: (c) => !esGiratoria(c),
      },
      {
        tipo: 'opcion',
        clave: 'compresorTipo',
        nombre: 'Tipo de compresor',
        opciones: () => (Object.keys(COMPRESORES) as (keyof typeof COMPRESORES)[]).map((k) => ({ valor: k, texto: COMPRESORES[k].nombre })),
        nota: (c) => COMPRESORES[c.compresorTipo].nota,
        si: llevaCompresor,
      },
      num('presionBar', 'Presión de más', 'bar', 1, 'Más aire y más fuerza. También más calor, y puede romperlo.', conSoplo),
      num('turbos', 'Turbos', '', 0, 'Repartir el aire entre varios los hace cargar arriba.', llevaTurbo),
      num('turboTamano', 'Tamaño del turbo', '%', 0, 'Chico: responde pronto y se ahoga arriba. Grande: tarda y empuja más.', llevaTurbo),
      { tipo: 'sino', clave: 'antilag', nombre: 'Anti-lag', nota: 'Al soltar el gas sigue quemando mezcla en el escape: la turbina no se frena y el turbo responde al instante. Truena, echa fuego y, si dura mucho, funde la turbina.', si: admiteAntilag },
      { tipo: 'sino', clave: 'intercooler', nombre: 'Enfriador de aire', nota: 'Enfría el aire comprimido: más fuerza y menos cascabeleo.', si: conSoplo },
      num('nitrosoHp', 'Óxido nitroso', 'hp', 0, 'Lo que suma de golpe mientras aprietas su botón (tecla N) a fondo. 0: sin botella. Mucho rompe piezas.'),
      num('botellaKg', 'Botella', 'kg', 1, 'Más grande: dura más. También pesa.', (c) => c.nitrosoHp > 0),
    ],
  },
  {
    id: 'electrico',
    nombre: 'Eléctrico',
    campos: [
      num('electricoKw', 'Motor eléctrico', 'kW', 0, (c) => (llevaElectrico(c) ? `Va pegado al cigüeñal. Suma hasta ${fmt(c.electricoKw * HP_POR_KW)} hp. Más: empuja más arriba, y la batería dura menos.` : 'Un motor eléctrico pegado al cigüeñal: ayuda a empujar y, al soltar el gas, frena y recarga. 0: no lleva.')),
      num('electricoNm', 'Par del eléctrico', 'N·m', 0, (c) => `Lo da entero desde cero hasta ${fmt(Math.round(rpmBase(c) / 10) * 10)} rpm; de ahí baja. Más: sale más fuerte y le pide más a la transmisión.`, llevaElectrico),
      {
        tipo: 'opcion',
        clave: 'ayuda',
        nombre: 'Cuándo empuja',
        opciones: () => [
          { valor: 'empuja', texto: 'Siempre' },
          { valor: 'rellena', texto: 'Rellena' },
        ],
        nota: (c) => ({ empuja: 'Suma todo lo que tiene mientras pises el gas.', rellena: 'Solo pone lo que le falta al motor para llegar a su mejor par: tapa el hueco mientras el turbo despierta, y gasta poca batería.' })[c.ayuda],
        si: llevaElectrico,
      },
      num('bateriaKwh', 'Batería', 'kWh', 1, (c) => `Llena, empuja a todo ${fmt(duraS(c))} s. Más grande: dura más y le pesa más al carro (${fmt(bateriaKg(c))} kg).`, llevaElectrico),
      num('recupera', 'Freno al soltar el gas', '%', 0, 'Más: al soltar frena más fuerte y recarga más. Con el pedal del freno recupera a todo. Parado, la batería se llena sola: aquí es gratis.', llevaElectrico),
    ],
  },
  {
    id: 'escape',
    nombre: 'Escape',
    campos: [
      num('silenciador', 'Silenciador', '%', 0, '0 % es escape libre. Más: más callado, más grave y algo menos de fuerza.', conTubos),
      num('escapeDiametroMm', 'Diámetro del tubo', 'mm', 0, 'Muy fino ahoga arriba; muy ancho pierde algo abajo.'),
      num('escapeLargoM', 'Largo del tubo', 'm', 1, (c) => (deCarter(c) ? 'En un dos tiempos manda: la onda rebota en la panza del escape y vuelve a meter la mezcla. Largo: la banda baja. Corto: sube.' : 'Largo suena grave; corto, agudo y crudo.'), conTubos),
      { tipo: 'sino', clave: 'tubosParejos', nombre: 'Tubos parejos', nota: 'Apagado, cada golpe llega a su tiempo: borboteo de rally.', si: conTubos },
      {
        tipo: 'opcion',
        clave: 'cruce',
        nombre: 'Unión de los dos lados',
        opciones: () => [
          { valor: 'separados', texto: 'Separados' },
          { valor: 'h', texto: 'En H' },
          { valor: 'x', texto: 'En X' },
          { valor: 'junto', texto: 'Uno solo' },
        ],
        nota: (c) => ({ separados: 'Cada lado por su cuenta: lo más crudo.', h: 'Se comunican un poco: ronco.', x: 'Se mezclan del todo: agudo y parejo.', junto: 'Un solo tubo para los dos.' })[c.cruce],
        si: (c) => conAngulo(c) || c.disposicion === 'boxer' || c.disposicion === 'h',
      },
      num('petardeo', 'Petardeo', '%', 0, 'Explosiones en el escape al soltar el gas y al cambiar.', (c) => c.combustible !== 'diesel'),
      { tipo: 'sino', clave: 'llamas', nombre: 'Modo llamas', nota: 'Chispa tardía y gasolina de más al soltar el gas y al cambiar: arde en el escape. Petardea más y calienta más los tubos.', si: (c) => c.combustible !== 'diesel' },
    ],
  },
  {
    id: 'caja',
    nombre: 'Caja',
    campos: [
      {
        tipo: 'opcion',
        clave: 'acople',
        nombre: 'Entre el motor y la caja',
        opciones: () => [
          { valor: 'embrague', texto: 'Embrague' },
          { valor: 'convertidor', texto: 'Convertidor de par' },
        ],
        nota: (c) => ({ embrague: 'Discos que se frotan hasta girar juntos. Directo; si patina mucho, se quema.', convertidor: 'Una hélice empuja aceite contra otra. Al salir multiplica la fuerza más de dos veces; a cambio, patina.' })[c.acople],
      },
      num('embragueDiametroMm', 'Diámetro del embrague', 'mm', 0, 'Más grande: pasa más fuerza sin patinar.', (c) => c.acople === 'embrague'),
      num('embragueDiscos', 'Discos', '', 0, 'Cada disco suma la misma fuerza otra vez.', (c) => c.acople === 'embrague'),
      num('convertidorDiametroMm', 'Diámetro del convertidor', 'mm', 0, 'Chico: deja subir más de vueltas antes de empujar. Grande: agarra pronto.', (c) => c.acople === 'convertidor'),
      { tipo: 'sino', clave: 'convertidorBloqueo', nombre: 'Bloqueo al rodar', nota: 'Desde segunda une motor y caja: ya no patina.', si: (c) => c.acople === 'convertidor' },
      {
        tipo: 'opcion',
        clave: 'engranes',
        nombre: 'Engranes',
        opciones: () => [
          { valor: 'helicoidales', texto: 'Inclinados' },
          { valor: 'rectos', texto: 'Rectos' },
        ],
        nota: (c) => ({ helicoidales: 'Dientes en diagonal: entran suave y casi no se oyen.', rectos: 'De carreras: aúllan en cada marcha y entran de golpe.' })[c.engranes],
      },
      num('engraneTamanoMm', 'Tamaño de los engranes', 'mm', 0, 'Distancia entre los dos ejes. Más grande: aguanta mucho más. También pesa.'),
      num('engraneAnchoMm', 'Ancho de los engranes', 'mm', 0, 'Más ancho: más diente para repartir la fuerza.'),
      { tipo: 'sino', clave: 'salidaLanzada', nombre: 'Salida lanzada', nota: 'En la salida a fondo (tecla T) sostiene el motor alto con el carro frenado, con el turbo ya cargado, y lo suelta de golpe.' },
      num('cambioMs', 'Tiempo de cambio', 'ms', 0, 'Más corto: golpe seco y menos tiempo perdido.'),
    ],
  },
  {
    id: 'ruedas',
    nombre: 'A las ruedas',
    campos: [
      {
        tipo: 'opcion',
        clave: 'cardanMaterial',
        nombre: 'Cardán',
        opciones: () => (Object.keys(MATERIALES_CARDAN) as (keyof typeof MATERIALES_CARDAN)[]).map((k) => ({ valor: k, texto: MATERIALES_CARDAN[k].nombre })),
        nota: (c) => `El tubo que lleva la fuerza de la caja al diferencial. ${MATERIALES_CARDAN[c.cardanMaterial].nota}`,
      },
      num('cardanDiametroMm', 'Diámetro del cardán', 'mm', 0, 'Más grueso: aguanta más fuerza y más vueltas.'),
      num('cardanParedMm', 'Pared del tubo', 'mm', 1, 'Más gruesa: aguanta más fuerza, pero pesa.'),
      num('cardanLargoM', 'Largo del cardán', 'm', 2, 'Más largo: latiguea a menos vueltas. El doble de largo, la cuarta parte.'),
      {
        tipo: 'opcion',
        clave: 'diferencial',
        nombre: 'Diferencial',
        opciones: () => [
          { valor: 'abierto', texto: 'Abierto' },
          { valor: 'autoblocante', texto: 'Autoblocante' },
          { valor: 'bloqueado', texto: 'Bloqueado' },
        ],
        nota: (c) => ({ abierto: 'Las dos ruedas reciben lo que aguanta la que menos agarra: patina antes.', autoblocante: 'Si una patina, le pasa fuerza a la otra.', bloqueado: 'Las dos giran juntas siempre: la mejor salida en recta.' })[c.diferencial],
      },
      num('coronaMm', 'Corona del diferencial', 'mm', 0, 'La rueda dentada grande. Más grande: aguanta más.'),
      num('relacionFinal', 'Relación final', ':1', 2, 'Más alta: más empuje y menos velocidad máxima.'),
      num('masaCarroKg', 'Peso del carro', 'kg', 0, 'Más pesado: tarda más en todo.'),
      num('radioRuedaM', 'Radio de la rueda', 'm', 3, 'Más grande: más velocidad por vuelta y menos empuje.'),
      {
        tipo: 'opcion',
        clave: 'traccion',
        nombre: 'Ruedas que empujan',
        opciones: () => [
          { valor: 'atras', texto: 'Las de atrás' },
          { valor: 'cuatro', texto: 'Las cuatro' },
        ],
        nota: (c) => ({ atras: 'Al salir a fondo, agarra solo el peso que cae atrás.', cuatro: 'Agarra con todo el peso: patina menos al salir.' })[c.traccion],
      },
      num('agarre', 'Agarre de las llantas', 'g', 2, 'Cuenta en la salida a fondo: con poco, patina. 1,2 calle · 1,7 pista · 4 dragster.'),
    ],
  },
  { id: 'sonido', nombre: 'Sonido', campos: [] },
];

/** Los motores de fábrica, por cómo están hechos. Cada uno cae en una sola familia. */
export const FAMILIAS: readonly { id: string; nombre: string; es: (c: ConfigMotor) => boolean }[] = [
  { id: 'linea', nombre: 'En línea', es: (c) => llevaValvulas(c) && c.disposicion === 'linea' },
  { id: 'v', nombre: 'En V y W', es: (c) => llevaValvulas(c) && (c.disposicion === 'v' || c.disposicion === 'w') },
  { id: 'planos', nombre: 'Bóxer, H y X', es: (c) => llevaValvulas(c) && (c.disposicion === 'boxer' || c.disposicion === 'h' || c.disposicion === 'x') },
  { id: 'estrella', nombre: 'Estrella', es: (c) => llevaValvulas(c) && c.disposicion === 'radial' },
  { id: 'sin-valvulas', nombre: 'Sin válvulas', es: (c) => !llevaValvulas(c) },
];
