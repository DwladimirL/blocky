// Nodo `interfaz-informacion` (BL-MJ-7): la placa «Algo falló» con «Seguir», «Recargar» y «Copiar informe».
// Es un diálogo modal (role="alertdialog"): el foco entra en «Seguir», Tab no sale de la placa, Esc es «Seguir». Botones de 44 px o más para el dedo.
import type { AvisoFallo } from '../estabilidad/vigia';
import './fallo.css';

export interface PlacaFallo {
  readonly abierta: boolean;
  /** Cambia el texto cuando el dibujo 3D vuelve con la placa abierta. */
  dibujoRecuperado(): void;
  cerrar(): void;
}

function boton(texto: string, clase: string, accion: string): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = `bl-fallo__boton ${clase}`;
  b.textContent = texto;
  b.dataset.accion = accion;
  return b;
}

/** Copia al portapapeles; si el navegador no deja (sin permiso o sin HTTPS), selecciona el texto del informe para copiarlo a mano. */
async function copiar(texto: string, area: HTMLTextAreaElement): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(texto);
      return true;
    }
  } catch {
    /* sigue con el camino viejo */
  }
  area.hidden = false;
  area.focus();
  area.select();
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  }
}

function textoQue(a: AvisoFallo): string {
  return a.fallo.tipo === 'webgl'
    ? 'El navegador soltó el dibujo 3D. Si no vuelve solo al seguir, recarga la página.'
    : 'El juego tuvo un error. Puedes seguir jugando; si algo se ve raro, recarga la página.';
}

/**
 * Abre la placa. `alSeguir` se llama al cerrarla (botón «Seguir» o Esc); `recargar` recarga la página.
 * Devuelve la placa para cambiarle el texto o cerrarla desde fuera.
 */
export function mostrarPlacaFallo(a: AvisoFallo, alSeguir: () => void, recargar: () => void = () => location.reload()): PlacaFallo {
  const previo = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const fondo = document.createElement('div');
  fondo.className = 'bl-fallo';
  fondo.dataset.testid = 'placa-fallo';

  const placa = document.createElement('div');
  placa.className = 'bl-fallo__placa';
  placa.setAttribute('role', 'alertdialog');
  placa.setAttribute('aria-modal', 'true');
  placa.setAttribute('aria-labelledby', 'bl-fallo-titulo');
  placa.setAttribute('aria-describedby', 'bl-fallo-que');

  const titulo = document.createElement('h2');
  titulo.id = 'bl-fallo-titulo';
  titulo.className = 'bl-fallo__titulo';
  titulo.textContent = 'Algo falló';

  const que = document.createElement('p');
  que.id = 'bl-fallo-que';
  que.className = 'bl-fallo__que';
  que.textContent = textoQue(a);

  const guardado = document.createElement('p');
  guardado.className = 'bl-fallo__guardado';
  guardado.textContent = a.guardado.charAt(0).toUpperCase() + a.guardado.slice(1) + '.';

  const detalle = document.createElement('p');
  detalle.className = 'bl-fallo__detalle';
  detalle.textContent = a.fallo.mensaje;

  const botones = document.createElement('div');
  botones.className = 'bl-fallo__botones';
  const bSeguir = boton('Seguir', 'bl-fallo__boton--principal', 'seguir');
  const bRecargar = boton('Recargar', '', 'recargar');
  const bCopiar = boton('Copiar informe', '', 'copiar');
  botones.append(bSeguir, bRecargar, bCopiar);

  const estado = document.createElement('p');
  estado.className = 'bl-fallo__estado';
  estado.setAttribute('role', 'status');
  estado.setAttribute('aria-live', 'polite');

  const area = document.createElement('textarea');
  area.className = 'bl-fallo__informe';
  area.readOnly = true;
  area.value = a.informe;
  area.hidden = true;
  area.setAttribute('aria-label', 'Informe del fallo');

  placa.append(titulo, que, guardado, detalle, botones, estado, area);
  fondo.append(placa);
  document.body.append(fondo);

  let abierta = true;
  const cerrar = (): void => {
    if (!abierta) return;
    abierta = false;
    fondo.remove();
    previo?.focus?.();
    alSeguir();
  };

  bSeguir.addEventListener('click', cerrar);
  bRecargar.addEventListener('click', () => recargar());
  bCopiar.addEventListener('click', () => {
    void copiar(a.informe, area).then((ok) => {
      estado.textContent = ok ? 'Informe copiado. Pégalo en un mensaje: no lleva nombres ni rutas.' : 'No se pudo copiar solo: el informe quedó elegido abajo, cópialo a mano.';
      if (!ok) area.hidden = false;
    });
  });

  // Teclado: Esc = Seguir; Tab da la vuelta dentro de la placa. Las teclas no siguen hacia el juego mientras la placa está abierta.
  placa.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') {
      ev.preventDefault();
      cerrar();
    } else if (ev.key === 'Tab') {
      const focos = [bSeguir, bRecargar, bCopiar, ...(area.hidden ? [] : [area])];
      const i = focos.indexOf(document.activeElement as HTMLButtonElement);
      const j = ev.shiftKey ? (i <= 0 ? focos.length - 1 : i - 1) : i === -1 || i === focos.length - 1 ? 0 : i + 1;
      ev.preventDefault();
      focos[j]?.focus();
    }
    ev.stopPropagation();
  });
  placa.addEventListener('keyup', (ev) => ev.stopPropagation());
  bSeguir.focus();

  return {
    get abierta() {
      return abierta;
    },
    dibujoRecuperado: () => {
      que.textContent = 'El dibujo 3D volvió. «Seguir» debería bastar; si no se ve bien, recarga.';
    },
    cerrar,
  };
}
