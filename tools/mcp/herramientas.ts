// BL-MCP: las herramientas del servidor MCP. Cada una es una envoltura delgada de `TallerSinPantalla` o de `probarVehiculo`:
// valida la entrada con zod, llama y devuelve JSON. Un `ErrorTaller` vuelve como resultado con `isError` y su motivo, no como caída.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';
import { z } from 'zod';
import { IDS_MATERIAL } from '../../src/contratos/catalogo';
import { DURACION_MAX_S, ESCENARIOS_PRUEBA, probarVehiculo } from './prueba-sin-pantalla';
import { ErrorTaller, TallerSinPantalla } from './taller-sin-pantalla';

type Resultado = { content: { type: 'text'; text: string }[]; isError?: boolean };

const json = (x: unknown): Resultado => ({ content: [{ type: 'text', text: JSON.stringify(x, null, 1) }] });

async function intentar(f: () => unknown): Promise<Resultado> {
  try {
    return json(await f());
  } catch (e) {
    if (e instanceof ErrorTaller) return { content: [{ type: 'text', text: e.message }], isError: true };
    throw e;
  }
}

const vehiculo = z.string().optional().describe('Id del vehículo (crear_vehiculo o importar_plano lo da). Sin él, el último usado.');
const pieza = z.string().describe('La pieza: su uid (b1, r2…) o su nombre («Motor», «Bloque 3»).');
const punto = z.object({ pieza, punto: z.string().describe('Id del punto de unión: x+, x-, y+, y-, z+, z-, eje, base, salida, punta…') });
const vec3 = z.tuple([z.number(), z.number(), z.number()]);

const actuador = z.object({
  grupo: z.number().int().min(1).max(9).nullable().describe('Botón 1–9 que lo mueve; null = ninguno.'),
  modo: z.enum(['alternar', 'mantener']),
  reposo: z.number().describe('Grados en la bisagra con motor, m en el pistón.'),
  activo: z.number(),
});
const motor = z.object({
  cilindros: z.array(z.object({ posicionMm: z.number(), anguloBancadaGrados: z.number(), diametroMm: z.number(), carreraMm: z.number() })),
  material: z.enum(IDS_MATERIAL).optional(),
});
const tramo = z.object({
  desde: z.number().min(0).describe('s desde el inicio de la prueba'),
  hasta: z.number().optional().describe('s; sin él, hasta el tramo siguiente o el final'),
  acelerar: z.number().min(-1).max(1).optional(),
  girar: z.number().min(-1).max(1).optional().describe('+1 = a la derecha'),
  empuje: z.number().min(-1).max(1).optional(),
  cabeceo: z.number().min(-1).max(1).optional(),
  alabeo: z.number().min(-1).max(1).optional(),
  guinada: z.number().min(-1).max(1).optional(),
  frenar: z.boolean().optional(),
  mantener: z.array(z.number().int().min(1).max(9)).optional().describe('Grupos de acción sostenidos en el tramo'),
  pulsar: z.array(z.union([z.number().int().min(1).max(9), z.enum(['modoSiguiente', 'reiniciar'])])).optional().describe('Se pulsan una vez al empezar el tramo'),
});

function rutaAbsoluta(ruta: string): string {
  if (!isAbsolute(ruta)) throw new ErrorTaller(`Da la ruta completa del archivo (por ejemplo C:\\dev\\Blocky\\planos\\carro.json), no «${ruta}».`);
  return resolve(ruta);
}

export function registrarHerramientas(servidor: McpServer, taller = new TallerSinPantalla()): TallerSinPantalla {
  const t = taller;
  const reg = <S extends z.ZodRawShape>(nombre: string, descripcion: string, entrada: S, f: (a: z.infer<z.ZodObject<S>>) => unknown) =>
    servidor.registerTool(nombre, { description: descripcion, inputSchema: entrada }, ((a: z.infer<z.ZodObject<S>>) => intentar(() => f(a))) as never);

  reg('listar_piezas', 'Lista las piezas del catálogo de Blocky: tipo, nombre, categoría y descripción.', {}, () => t.listarPiezas());

  reg(
    'describir_pieza',
    'Todo de un tipo de pieza: masa, collider, puntos de unión (id, posición, normal, tipos), stats, energía, acción, materiales, rangos de rueda o de actuador.',
    { tipo: z.string() },
    (a) => t.describirPieza(a.tipo),
  );

  reg('crear_vehiculo', 'Crea un vehículo vacío en memoria y lo deja activo.', { nombre: z.string().max(60), id: z.string().optional() }, (a) => t.crearVehiculo(a.nombre, a.id));

  reg('listar_vehiculos', 'Los vehículos en memoria de esta sesión.', {}, () => t.listarVehiculos());

  reg('borrar_vehiculo', 'Quita un vehículo de la memoria del servidor (no toca archivos).', { vehiculo: z.string() }, (a) => t.borrarVehiculo(a.vehiculo));

  reg(
    'ver_vehiculo',
    'El vehículo entero: piezas (uid, nombre, tipo, posición, giro, masa, ajustes) con sus puntos de unión libres, uniones, cables, controles, piezas sueltas y resumen de la lógica.',
    { vehiculo },
    (a) => t.verVehiculo(a.vehiculo),
  );

  reg(
    'poner_pieza',
    'Coloca una pieza como en el taller. La primera va al suelo (opcional «suelo»); las demás se enganchan a un punto de unión libre («en») y se unen solas a todo punto vecino que quede de frente. Las ruedas usan bisagra: engánchalas a un lado x+/x- de un bloque. Devuelve el uid, las uniones hechas, los controles por defecto y los puntos libres de la pieza nueva.',
    {
      vehiculo,
      tipo: z.string().describe('Tipo del catálogo (listar_piezas): bloque, rueda, motor-electrico, bateria…'),
      en: punto.optional(),
      giro: z.number().optional().describe('Giro extra sobre la normal del punto, en grados (múltiplos de 15).'),
      suelo: z.object({ x: z.number().optional(), z: z.number().optional(), rotacion: vec3.optional() }).optional(),
      nombre: z.string().max(24).optional().describe('Nombre propio de la pieza; la lógica la cita por él.'),
    },
    (a) => t.ponerPieza(a.vehiculo, { tipo: a.tipo, ...(a.en ? { en: a.en } : {}), ...(a.giro !== undefined ? { giro: a.giro } : {}), ...(a.suelo ? { suelo: a.suelo as never } : {}), ...(a.nombre ? { nombre: a.nombre } : {}) }),
  );

  reg('quitar_pieza', 'Quita una pieza con sus uniones, cables y controles. Devuelve las piezas que quedaron sueltas.', { vehiculo, pieza }, (a) => t.quitarPieza(a.vehiculo, a.pieza));

  reg('unir_puntos', 'Une dos puntos libres que ya coinciden y se miran de frente (para cerrar un anillo, por ejemplo).', { vehiculo, a: punto, b: punto }, (a) => t.unirPuntos(a.vehiculo, a.a, a.b));

  reg('cablear', 'Cable de energía de una fuente (batería) a un consumidor (motor eléctrico, propulsor, actuador…).', { vehiculo, desde: pieza, hasta: pieza }, (a) => t.cablear(a.vehiculo, a.desde, a.hasta));

  reg(
    'asignar_control',
    'Asigna una acción de manejo a una pieza activa (las piezas ya traen las suyas por defecto al ponerlas).',
    { vehiculo, pieza, accion: z.enum(['acelerar', 'girar', 'frenar', 'empujar', 'cabeceo', 'alabeo', 'guinada']), invertir: z.boolean().optional() },
    (a) => t.asignarControl(a.vehiculo, a.pieza, a.accion, a.invertir ?? false),
  );

  reg(
    'ajustar_pieza',
    'Cambia material, motor de cilindros, actuador (grupo, modo, reposo, activo) o medida y goma de rueda de una pieza, validado contra su definición. null devuelve el campo al de fábrica.',
    { vehiculo, pieza, material: z.enum(IDS_MATERIAL).nullable().optional(), motor: motor.nullable().optional(), actuador: actuador.nullable().optional(), rueda: z.object({ radioM: z.number(), anchoM: z.number(), goma: z.enum(['serie', 'deportiva']).optional() }).nullable().optional() },
    (a) => t.ajustarPieza(a.vehiculo, a.pieza, { material: a.material, motor: a.motor as never, actuador: a.actuador, rueda: a.rueda }),
  );

  reg('nombrar_pieza', 'Pone nombre propio a una pieza (hasta 24 caracteres, único). null vuelve al de por defecto.', { vehiculo, pieza, nombre: z.string().max(24).nullable() }, (a) => t.nombrarPieza(a.vehiculo, a.pieza, a.nombre));

  reg('anclar_banco', 'Elige la pieza que queda fija a la mesa del escenario «banco». null la suelta.', { vehiculo, pieza: z.string().nullable() }, (a) => t.anclarBanco(a.vehiculo, a.pieza));

  reg('deshacer', 'Deshace el último cambio del vehículo.', { vehiculo }, (a) => t.deshacer(a.vehiculo));

  reg(
    'fijar_logica',
    'Reemplaza la lógica del vehículo con texto del lenguaje de Blocky (una regla por línea, en español, con unidades; ver src/logica/lenguaje/README.md). Ejemplo: «modos: normal, sport» y «cuando velocidad > 60 km/h: Freno a 1». Con errores devuelve cada uno con línea, columna y sugerencia, y no cambia nada.',
    { vehiculo, texto: z.string() },
    (a) => t.fijarLogica(a.vehiculo, a.texto),
  );

  reg('ver_logica', 'La lógica del vehículo como texto, con sus problemas de sentido.', { vehiculo }, (a) => t.verLogica(a.vehiculo));

  reg(
    'ver_stats',
    'La hoja de stats estimada (sin simular) con unidad y qué la mueve cada cifra, y el diagnóstico del taller: piezas marcadas y causante principal (par que falta en la cuesta de referencia, energía…).',
    { vehiculo },
    (a) => t.verStats(a.vehiculo),
  );

  reg(
    'probar',
    `Prueba el vehículo en la física real del juego, sin pantalla, a 60 pasos por segundo, con un guion de mandos por tramos. Devuelve resumen (velocidad máx., distancia, altitud, energía), límites del tren motriz (motor ahogado, rueda que patina, con N·m pedidos y capacidad), causantes del diagnóstico, estado final de actuadores y lógica, avisos y muestras cada «muestraCadaS». No cambia el vehículo. Escenarios: ${ESCENARIOS_PRUEBA.map((e) => e.id).join(', ')}. Máximo ${DURACION_MAX_S} s.`,
    {
      vehiculo,
      escenario: z.string().optional().describe('Por defecto suelo-con-rampa (rampa de 10° a 24 m hacia +Z).'),
      duracionS: z.number().positive().max(DURACION_MAX_S),
      guion: z.array(tramo).describe('Ejemplo: [{"desde":0,"hasta":1},{"desde":1,"acelerar":1}]'),
      muestraCadaS: z.number().min(0.1).optional(),
    },
    (a) => probarVehiculo(t.modelo(a.vehiculo).grafo, t.def, { duracionS: a.duracionS, guion: a.guion as never, ...(a.escenario ? { escenario: a.escenario } : {}), ...(a.muestraCadaS ? { muestraCadaS: a.muestraCadaS } : {}) }),
  );

  reg(
    'exportar_plano',
    'El plano del vehículo en el JSON del juego (blocky.vehiculo). Con «archivo» (ruta completa) lo escribe ahí; en el juego se abre con Planos → «Importar archivo…».',
    { vehiculo, archivo: z.string().optional() },
    (a) => {
      const texto = t.exportarPlano(a.vehiculo);
      if (!a.archivo) return { plano: JSON.parse(texto) };
      const ruta = rutaAbsoluta(a.archivo);
      mkdirSync(dirname(ruta), { recursive: true });
      writeFileSync(ruta, texto, 'utf8');
      return { escrito: ruta, bytes: texto.length };
    },
  );

  reg(
    'importar_plano',
    'Abre un plano del juego (un .json exportado desde Planos) como vehículo en memoria: desde «archivo» (ruta completa) o desde «texto».',
    { archivo: z.string().optional(), texto: z.string().optional(), id: z.string().optional() },
    (a) => {
      if (!a.archivo === !a.texto) throw new ErrorTaller('Da «archivo» o «texto», uno de los dos.');
      const texto = a.archivo ? readFileSync(rutaAbsoluta(a.archivo), 'utf8') : a.texto!;
      return t.importarPlano(texto, a.id);
    },
  );

  return t;
}
