// BL-MCP: el servidor MCP de punta a punta con un cliente MCP en memoria (el mismo protocolo que usa Claude Code por stdio).
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { registrarHerramientas } from '../../../tools/mcp/herramientas';

let cliente: Client;

async function llamar(name: string, args: Record<string, unknown> = {}) {
  const r = (await cliente.callTool({ name, arguments: args })) as { content: { text: string }[]; isError?: boolean };
  return { error: r.isError === true, texto: r.content[0]!.text, datos: r.isError ? null : JSON.parse(r.content[0]!.text) };
}

describe('servidor MCP de Blocky (BL-MCP)', () => {
  beforeAll(async () => {
    const servidor = new McpServer({ name: 'blocky', version: 'prueba' });
    registrarHerramientas(servidor);
    const [a, b] = InMemoryTransport.createLinkedPair();
    cliente = new Client({ name: 'prueba', version: '0' });
    await Promise.all([servidor.connect(a), cliente.connect(b)]);
  });

  it('publica las herramientas de armar, probar y planos', async () => {
    const { tools } = await cliente.listTools();
    const nombres = tools.map((t) => t.name);
    for (const n of ['listar_piezas', 'crear_vehiculo', 'poner_pieza', 'cablear', 'fijar_logica', 'ver_stats', 'probar', 'exportar_plano', 'importar_plano']) expect(nombres).toContain(n);
  });

  it('arma un carro, lo prueba y exporta el plano por el protocolo', async () => {
    await llamar('crear_vehiculo', { nombre: 'Carro por MCP' });
    const b1 = (await llamar('poner_pieza', { tipo: 'bloque' })).datos.uid;
    const b2 = (await llamar('poner_pieza', { tipo: 'bloque', en: { pieza: b1, punto: 'x-' } })).datos.uid;
    const b3 = (await llamar('poner_pieza', { tipo: 'bloque', en: { pieza: b1, punto: 'z-' } })).datos.uid;
    const b4 = (await llamar('poner_pieza', { tipo: 'bloque', en: { pieza: b2, punto: 'z-' } })).datos.uid;
    // Dos ruedas en bloques vecinos (0,5 m) se chocan: el taller lo dice con su motivo.
    expect((await llamar('poner_pieza', { tipo: 'rueda', en: { pieza: b1, punto: 'x+' } })).error).toBe(false);
    expect((await llamar('poner_pieza', { tipo: 'rueda', en: { pieza: b3, punto: 'x+' } })).texto).toMatch(/choca/);
    const b5 = (await llamar('poner_pieza', { tipo: 'bloque', en: { pieza: b3, punto: 'z-' } })).datos.uid;
    const b6 = (await llamar('poner_pieza', { tipo: 'bloque', en: { pieza: b4, punto: 'z-' } })).datos.uid;
    for (const [pieza, punto] of [[b2, 'x-'], [b5, 'x+'], [b6, 'x-']]) expect((await llamar('poner_pieza', { tipo: 'rueda', en: { pieza, punto } })).error).toBe(false);
    await llamar('poner_pieza', { tipo: 'motor-electrico', en: { pieza: b4, punto: 'y+' }, nombre: 'Motor' });
    await llamar('poner_pieza', { tipo: 'bateria', en: { pieza: b3, punto: 'y+' }, nombre: 'Pila' });
    expect((await llamar('cablear', { desde: 'Pila', hasta: 'Motor' })).error).toBe(false);

    const r = await llamar('probar', { duracionS: 4, guion: [{ desde: 0, hasta: 0.5 }, { desde: 0.5, acelerar: 1 }], muestraCadaS: 1 });
    expect(r.error).toBe(false);
    expect(r.datos.resumen.velocidadMaxKmh).toBeGreaterThan(15);

    const plano = await llamar('exportar_plano');
    expect(plano.datos.plano.formato).toBe('blocky.vehiculo');
    expect(plano.datos.plano.grafo.piezas).toHaveLength(12);
  });

  it('un error vuelve como resultado con su motivo, no como caída', async () => {
    const r = await llamar('poner_pieza', { tipo: 'bloque', en: { pieza: 'no-existe', punto: 'x+' } });
    expect(r.error).toBe(true);
    expect(r.texto).toMatch(/No hay pieza/);
    expect((await llamar('exportar_plano', { archivo: 'relativo.json' })).texto).toMatch(/ruta completa/);
  });
});
