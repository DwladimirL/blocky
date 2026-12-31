// Nodo `editor-dibujo` (BL-T23-ARREGLOS, H4): por dónde sigue Tab al salir de lo que hay en la escena. El orden del documento no sirve: la hoja y el panel se dibujan antes que las asas, y desde la
// última asa el navegador se iba lejos de ellos. Aquí se dice en qué orden van los grupos; dentro de cada uno, el Tab es el del navegador.

/** Lo que Tab alcanza dentro de una caja, en su orden. */
export function alcanzables(caja: ParentNode | null): HTMLElement[] {
  if (!caja) return [];
  return [...caja.querySelectorAll<HTMLElement>('button, input, select, textarea, summary, a[href], [tabindex]')].filter((x) => x.tabIndex >= 0 && !(x as HTMLButtonElement).disabled && x.checkVisibility());
}

/**
 * A quién le toca el foco al pulsar Tab en `actual`: el primero del grupo siguiente si está en el último del suyo, el último del anterior si va al revés desde el primero, y null si le toca al
 * navegador (en medio de un grupo, o fuera de todos). Los grupos vacíos se saltan. Pura.
 */
export function vecinoEnCadena<T>(grupos: readonly (readonly T[])[], actual: T, atras: boolean): T | null {
  const llenos = grupos.filter((g) => g.length > 0);
  const i = llenos.findIndex((g) => g.includes(actual));
  if (i < 0) return null;
  const suyo = llenos[i]!;
  if (atras ? suyo[0] !== actual : suyo[suyo.length - 1] !== actual) return null;
  return (atras ? llenos[i - 1]?.at(-1) : llenos[i + 1]?.[0]) ?? null;
}

/** El asa con foco es la última (o, hacia atrás, la primera): el Tab ya no es del gizmo. `sinFoco`: ninguna la tiene todavía. Pura. */
export function saleDelGizmo<T>(asas: readonly T[], foco: T | null, atras: boolean): boolean {
  if (!asas.length) return true;
  return foco !== null && foco === (atras ? asas[0] : asas[asas.length - 1]);
}
