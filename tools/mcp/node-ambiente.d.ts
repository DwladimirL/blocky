// Lo poco de Node que usa el servidor MCP (el proyecto no instala @types/node): leer y escribir el archivo de un plano.
declare module 'node:fs' {
  export function readFileSync(ruta: string, codificacion: 'utf8'): string;
  export function writeFileSync(ruta: string, datos: string, codificacion: 'utf8'): void;
  export function mkdirSync(ruta: string, opciones: { recursive: true }): unknown;
}
declare module 'node:path' {
  export function dirname(ruta: string): string;
  export function isAbsolute(ruta: string): boolean;
  export function resolve(...rutas: string[]): string;
}
