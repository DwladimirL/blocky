// F24 (`MotorPropio.md`, M4 y M7) · las dos hojas del motor: pegar uno copiado y elegir en qué se pone. Cada una se arma al abrirla y se quita al cerrarla.
import { escapar } from '../cifras';
import { ICONO_CHASIS, ICONO_SOLO } from './iconos';

/** Pone la hoja sobre todo, con el foco adentro; Esc y el velo la cierran y el foco vuelve a donde estaba. Devuelve la hoja y cómo cerrarla. */
function abrirHoja(titulo: string, dentro: string, prueba: string): { hoja: HTMLElement; cerrar: () => void } {
  const antes = document.activeElement as HTMLElement | null;
  const velo = document.createElement('div');
  velo.className = 'bl-mot-velo';
  velo.innerHTML = `<section class="bl-mot-hoja" role="dialog" aria-modal="true" aria-labelledby="bl-mot-titulo" data-prueba="${prueba}"><h2 id="bl-mot-titulo">${titulo}</h2>${dentro}</section>`;
  const cerrar = () => {
    velo.remove();
    if (antes?.isConnected) antes.focus({ preventScroll: true });
  };
  // Lo que se toca y se teclea aquí no llega al taller.
  velo.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      return cerrar();
    }
    if (e.key !== 'Tab') return;
    const de = [...velo.querySelectorAll<HTMLElement>('button:not([disabled]), textarea')];
    const fin = e.shiftKey ? de[0] : de.at(-1);
    if (document.activeElement !== fin) return;
    e.preventDefault();
    (e.shiftKey ? de.at(-1) : de[0])?.focus();
  });
  velo.addEventListener('paste', (e) => e.stopPropagation());
  velo.addEventListener('pointerdown', (e) => e.stopPropagation());
  velo.addEventListener('click', (e) => {
    e.stopPropagation();
    if (e.target === velo || (e.target as Element).closest('[data-mot="cerrar"]')) cerrar();
  });
  document.body.append(velo);
  return { hoja: velo.firstElementChild as HTMLElement, cerrar };
}

/** `traer` devuelve null si lo trajo; si no, qué pasó. `motivo`: por qué no sirvió lo que se pegó antes de abrirla. */
export function hojaPegar(traer: (texto: string) => string | null, texto = '', motivo: string | null = null): void {
  const { hoja, cerrar } = abrirHoja(
    'Pegar motor',
    `<p>En el otro taller de motores toca «Copiar motor» y pega aquí el texto.</p>
    <textarea spellcheck="false" autocomplete="off" aria-label="El texto del motor" aria-describedby="bl-mot-mal" data-prueba="mot-texto"></textarea>
    <p class="bl-mot-mal" id="bl-mot-mal" role="alert" hidden></p>
    <div class="bl-mot-fila"><button type="button" class="bl-boton" data-mot="cerrar">Cancelar</button><button type="button" class="bl-boton bl-boton--primario" data-prueba="mot-traer">Traerlo a Mis motores</button></div>`,
    'mot-hoja-pegar',
  );
  const campo = hoja.querySelector('textarea')!;
  const mal = hoja.querySelector<HTMLElement>('.bl-mot-mal')!;
  const boton = hoja.querySelector<HTMLButtonElement>('[data-prueba="mot-traer"]')!;
  const decir = (que: string | null) => {
    mal.hidden = que === null;
    mal.textContent = que === null ? '' : `✕ ${que}`;
    campo.setAttribute('aria-invalid', String(que !== null));
    boton.disabled = que !== null || !campo.value.trim();
  };
  const probar = () => {
    const que = traer(campo.value);
    if (que === null) return cerrar();
    decir(que);
  };
  campo.value = texto.slice(0, 400);
  decir(motivo);
  campo.addEventListener('input', () => decir(null));
  campo.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.shiftKey || boton.disabled) return;
    e.preventDefault();
    probar();
  });
  boton.addEventListener('click', probar);
  campo.focus();
}

/** M7: el motor llegó del taller de motores y aquí no hay ningún vehículo. */
export function hojaDonde(nombre: string, guardado: boolean, hacer: { chasis(): void; solo(): void }): void {
  const opcion = (que: string, icono: string, titulo: string, detalle: string, primera = '') =>
    `<button type="button" class="bl-mot-opcion" data-donde="${que}" data-prueba="mot-donde-${que}"${primera}>${icono}<span><b>${titulo}</b>${detalle}</span></button>`;
  const { hoja, cerrar } = abrirHoja(
    '¿En qué lo pones?',
    `<p>Tu taller está vacío. «${escapar(nombre)}» ${guardado ? 'ya quedó guardado' : 'espera aquí'}.</p>
    ${opcion('chasis', ICONO_CHASIS, 'Un chasis con ruedas', 'Listo para manejar: solo falta la transmisión.', ' data-primera')}${opcion('solo', ICONO_SOLO, 'Solo el motor', 'El taller vacío, con el motor en la mano.')}
    <div class="bl-mot-fila"><button type="button" class="bl-boton" data-mot="cerrar">Ahora no</button></div>`,
    'mot-hoja-donde',
  );
  for (const b of hoja.querySelectorAll<HTMLElement>('[data-donde]')) {
    b.addEventListener('click', () => {
      cerrar();
      hacer[b.dataset.donde as 'chasis' | 'solo']();
    });
  }
  hoja.querySelector<HTMLElement>('[data-primera]')!.focus();
}
