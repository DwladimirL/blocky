// BL-MCP: el servidor MCP de Blocky por stdio. Claude Code lo arranca como proceso hijo y le habla por stdin/stdout.
// stdout es solo del protocolo: todo `console.log` del juego (pruebas de física, avisos) se desvía a stderr.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { registrarHerramientas } from './herramientas';

console.log = console.error;
console.info = console.error;
console.debug = console.error;

const servidor = new McpServer(
  { name: 'blocky', version: '0.1.0' },
  {
    instructions:
      'Blocky: arma vehículos pieza a pieza y pruébalos en la física real del juego, sin pantalla. Flujo: listar_piezas → crear_vehiculo → poner_pieza (la primera al suelo; las demás en un punto libre) → cablear batería a motores → ver_stats → probar con un guion → exportar_plano a un .json que el juego importa. Ejes: X a la izquierda, Y arriba, Z adelante; grilla de 0,5 m.',
  },
);
registrarHerramientas(servidor);
await servidor.connect(new StdioServerTransport());
console.error('Blocky MCP listo (stdio).');
