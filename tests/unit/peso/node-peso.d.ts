// Lo de Node que usan estas pruebas y que no declaran las otras (el proyecto no trae `@types/node`).
declare module 'node:child_process' {
  export function execFileSync(archivo: string, argumentos: string[], opciones: { encoding: 'utf8'; env?: Record<string, string | undefined>; maxBuffer?: number }): string;
}
