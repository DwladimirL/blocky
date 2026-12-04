// Lo poco de Node que usan estas pruebas (el proyecto no instala @types/node): listar carpetas de código, y dar la máquina donde se midió el costo.
declare module 'node:fs' {
  export interface EntradaCarpeta {
    name: string;
    isDirectory(): boolean;
  }
  export function readdirSync(ruta: string, opciones: { withFileTypes: true }): EntradaCarpeta[];
}
declare module 'node:os' {
  export function cpus(): { model: string }[];
}
declare const process: { version: string };
