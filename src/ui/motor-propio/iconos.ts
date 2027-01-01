// F24 (`MotorPropio.md`, «Mis motores») · la forma de cada motor en 24 × 24, de trazo: se distingue sin color. Su nombre siempre va al lado.
export type FormaMotor = 'linea' | 'v' | 'w' | 'boxer' | 'estrella' | 'rotor' | 'dos' | 'triangulo' | 'electrico';

const DIBUJO: Record<FormaMotor, string> = {
  linea: '<path d="M3 17h18M5 17V8h3v9M10.5 17V8h3v9M16 17V8h3v9"/>',
  v: '<circle cx="12" cy="18" r="3"/><path d="m10 15.5-5-9 3.4-1.9 4 7.2 4-7.2L20 6.5l-6 9"/>',
  w: '<circle cx="12" cy="18.5" r="2.5"/><path d="M10 16 3 8l2.5-2L12 13l6.5-7L21 8l-7 8M10 11V4h4v7"/>',
  boxer: '<circle cx="12" cy="12" r="3"/><path d="M9 9.5H2v5h7M15 9.5h7v5h-7"/>',
  estrella: '<circle cx="12" cy="12" r="3.2"/><path d="M12 8.8V2.5M15 11l6-2M14 14.6l3.8 5.2M10 14.6l-3.8 5.2M9 11l-6-2"/>',
  rotor: '<path d="M7 3.5h10c3 3 3 14 0 17H7c-3-3-3-14 0-17Z"/><path d="M12 6.5c3 2 5 6 4.5 9-3 1.2-6 1.2-9 0C7 12.5 9 8.5 12 6.5Z"/>',
  dos: '<path d="M8 21V4h8v17M8 9h8M8 12h8M3.5 15H8M16 17h4.5"/>',
  triangulo: '<path d="M12 3 21 19H3Z"/><circle cx="12" cy="3.5" r="1.5"/><circle cx="20.5" cy="18.5" r="1.5"/><circle cx="3.5" cy="18.5" r="1.5"/>',
  electrico: '<path d="M3 17h10M4.5 17V9h3v8M9.5 17V9h3v8"/><path d="m19 4-4 7h5l-4 8"/>',
};

const svg = (dentro: string, lado: number) => `<svg viewBox="0 0 24 24" width="${lado}" height="${lado}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${dentro}</svg>`;
export const iconoDeForma = (f: FormaMotor): string => svg(DIBUJO[f], 28);
export const ICONO_CHASIS = svg('<path d="M3 13h18M6 10h12v3H6z"/><circle cx="6" cy="16.5" r="3"/><circle cx="18" cy="16.5" r="3"/>', 32);
export const ICONO_SOLO = svg('<path d="M4 4h16v16H4zM12 8v8M8 12h8"/>', 32);
