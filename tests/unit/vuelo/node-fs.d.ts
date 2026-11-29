// Solo lo que usan estas pruebas de `node:fs` (el proyecto no instala @types/node): leer el CSS y los tokens como texto.
declare module 'node:fs' {
  export function readFileSync(ruta: URL | string, codificacion: 'utf8'): string;
}
