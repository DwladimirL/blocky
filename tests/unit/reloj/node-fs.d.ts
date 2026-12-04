// Lo poco de `node:fs` que usa la prueba de generalidad (el proyecto no instala @types/node): listar carpetas de código y leerlas como texto.
declare module 'node:fs' {
  export interface EntradaCarpeta {
    name: string;
    isDirectory(): boolean;
  }
  export function readdirSync(ruta: string, opciones: { withFileTypes: true }): EntradaCarpeta[];
  export function readFileSync(ruta: URL | string, codificacion: 'utf8'): string;
}
