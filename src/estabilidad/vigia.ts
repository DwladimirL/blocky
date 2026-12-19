// Nodo `estabilidad` (BL-MJ-7): decide qué hacer con cada fallo: guardar el vehículo ANTES de avisar, armar el informe y abrir la placa
// una sola vez (los fallos que siguen mientras está abierta solo se anotan; uno que ya se cerró con «Seguir» no la vuelve a abrir).
// Puro: el guardado, la placa y los datos del navegador llegan de fuera.
import { armarInforme, type DatosInforme, type Fallo } from './informe';
import { registro as registroPagina, type RegistroCircular } from './registro';

/** Lo que la placa necesita para mostrarse. */
export interface AvisoFallo {
  fallo: Fallo;
  informe: string;
  /** Qué pasó con el vehículo, en una frase para quien juega. */
  guardado: string;
}

export interface OpcionesVigia {
  /** Guarda el vehículo; devuelve la frase de dónde quedó, o lanza si no se pudo. Se llama antes de abrir la placa. */
  guardar: () => string;
  /** Abre la placa; llama a `cerrar` cuando quien juega pulsa «Seguir». */
  mostrar: (a: AvisoFallo, cerrar: () => void) => void;
  /** El dibujo 3D volvió con la placa abierta. */
  avisarDibujoRecuperado?: () => void;
  /** Versión, navegador, pantalla y banderas, leídos en el momento del fallo. */
  datos: () => Omit<DatosInforme, 'fallo' | 'mensajes' | 'guardado'>;
  registro?: RegistroCircular;
}

export interface Vigia {
  alFallar: (f: Fallo) => void;
  alRecuperarDibujo: () => void;
  readonly abierta: boolean;
  /** Cuántas veces se abrió la placa. */
  readonly vecesMostrada: number;
}

/** La firma de un fallo: mismo tipo y mismo mensaje son el mismo fallo (un error que salta en cada cuadro no abre la placa 60 veces). */
export function firmaFallo(f: Fallo): string {
  return `${f.tipo}|${f.mensaje}`;
}

export function crearVigia(o: OpcionesVigia): Vigia {
  const reg = o.registro ?? registroPagina;
  const cerrados = new Set<string>();
  let abierta = false;
  let veces = 0;

  function alFallar(f: Fallo): void {
    const firma = firmaFallo(f);
    if (abierta || cerrados.has(firma)) return;
    abierta = true;
    let guardado: string;
    try {
      guardado = o.guardar();
    } catch (e) {
      guardado = `no se pudo guardar el vehículo (${e instanceof Error ? e.message : String(e)})`;
      reg.anotar('warn', `[rescate] ${guardado}`);
    }
    const informe = armarInforme({ ...o.datos(), fallo: f, mensajes: reg.mensajes(), guardado });
    veces++;
    o.mostrar({ fallo: f, informe, guardado }, () => {
      abierta = false;
      cerrados.add(firma);
    });
  }

  return {
    alFallar,
    alRecuperarDibujo: () => {
      if (abierta) o.avisarDibujoRecuperado?.();
    },
    get abierta() {
      return abierta;
    },
    get vecesMostrada() {
      return veces;
    },
  };
}
